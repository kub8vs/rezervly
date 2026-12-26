import { notFound } from "next/navigation";
import { CancelButton } from "@/components/CancelButton";
import { RescheduleButton } from "@/components/RescheduleButton";
import { expireHolds, syncBooking } from "@/lib/bookings";
import { prisma } from "@/lib/db";
import { addDays, fmtLong, MIN, today, zl } from "@/lib/time";

export const dynamic = "force-dynamic";

const LABEL: Record<string, string> = { PENDING: "Czeka na płatność", CONFIRMED: "Potwierdzona", PAID: "Opłacona", CANCELLED: "Odwołana", COMPLETED: "Zakończona", NO_SHOW: "Nieobecność", EXPIRED: "Wygasła (brak płatności)" };

export default async function Page(
  props: { params: Promise<{ slug: string; code: string }>; searchParams: Promise<{ t?: string; anulowano?: string }> }
) {
  const searchParams = await props.searchParams;
  const params = await props.params;
  const where = { code: params.code, token: searchParams.t ?? "-", business: { slug: params.slug } };
  const first = await prisma.booking.findFirst({ where, include: { business: true } });
  if (!first) notFound();
  // klient wrócił z Tpay: sprawdzamy płatność od razu
  await syncBooking(first);
  await expireHolds(first.businessId);
  const b = await prisma.booking.findFirstOrThrow({ where, include: { business: true, service: true, resource: true } });
  const tz = b.business.timezone;
  const active = ["CONFIRMED", "PAID"].includes(b.status);
  const canCancel = (active && b.start.getTime() - Date.now() >= b.business.cancelHours * 60 * MIN) || b.status === "PENDING";
  const canMove = active && b.start.getTime() - Date.now() >= b.business.cancelHours * 60 * MIN;
  const group = b.groupId ? await prisma.booking.findMany({ where: { groupId: b.groupId, status: { in: ["CONFIRMED", "PAID", "PENDING"] } }, include: { resource: true } }) : [];
  const t0 = today(tz);
  const left = b.holdExpiresAt ? Math.max(0, Math.ceil((b.holdExpiresAt.getTime() - Date.now()) / MIN)) : 0;
  const title =
    b.status === "PENDING" ? <>Zostało <em>zapłacić.</em></> :
    b.status === "EXPIRED" ? <>Termin <em>wygasł.</em></> :
    b.status === "CANCELLED" ? <em>Odwołana.</em> :
    <>Do zobaczenia, <em>{b.name.split(" ")[0]}</em>.</>;
  return (
    <main className="bf" style={{ ["--accent" as string]: b.business.accent }}>
      <p className="eyebrow">Twoja rezerwacja · {b.business.name}</p>
      <h1 style={{ fontSize: 40, margin: "8px 0 24px" }}>{title}</h1>
      {b.status === "PENDING" && (
        <div className="stack" style={{ marginBottom: 24 }}>
          {searchParams.anulowano && <p className="err">Płatność nie doszła do skutku. Możesz spróbować jeszcze raz.</p>}
          <p>Termin czeka na Ciebie jeszcze <strong>{left} min</strong>. Bez płatności wróci do wolnych.</p>
          {b.paymentUrl && <a className="btn wide" href={b.paymentUrl}>Zapłać {zl(b.price)}</a>}
        </div>
      )}
      {b.status === "EXPIRED" && <p style={{ marginBottom: 24 }}>Płatność nie dotarła na czas, więc termin wrócił do wolnych. Jeśli pieniądze zeszły z konta, napisz do nas – oddamy je albo potwierdzimy termin.</p>}
      <div className="rows">
        <div className="row"><span className="grow mute">Kiedy</span><strong>{fmtLong(b.start, tz)}</strong></div>
        <div className="row"><span className="grow mute">Usługa</span><strong>{b.service.name}</strong></div>
        <div className="row"><span className="grow mute">{b.business.resourceLabel}</span><strong>{group.length > 1 ? group.map((x) => x.resource.name).join(", ") : b.resource.name}</strong></div>
        {b.discountAmount > 0 && <div className="row"><span className="grow mute">Rabat ({b.discountCode})</span><strong>−{zl(b.discountAmount)}</strong></div>}
        {b.voucherAmount > 0 && <div className="row"><span className="grow mute">Bon {b.voucherCode}</span><strong>−{zl(b.voucherAmount)}</strong></div>}
        <div className="row"><span className="grow mute">{b.status === "PAID" ? "Zapłacono" : "Do zapłaty"}</span><strong>{b.price ? zl(b.price) : "0 zł"}{b.status === "CONFIRMED" && b.price ? " na miejscu" : ""}</strong></div>
        {b.refundAmount > 0 && <div className="row"><span className="grow mute">Zwrot</span><strong>{zl(b.refundAmount)}</strong></div>}
        {b.business.address && <div className="row"><span className="grow mute">Adres</span><strong>{b.business.address}</strong></div>}
        <div className="row"><span className="grow mute">Status</span><strong>{LABEL[b.status] ?? b.status}</strong></div>
        <div className="row"><span className="grow mute">Kod</span><strong style={{ letterSpacing: ".1em" }}>{b.code}</strong></div>
      </div>
      <div className="stack" style={{ marginTop: 28 }}>
        {canMove && <RescheduleButton slug={b.business.slug} code={b.code} token={b.token} serviceId={b.serviceId} need={Math.max(1, group.length)} minDate={t0} maxDate={addDays(t0, b.business.maxDaysAhead)} />}
        {canCancel && <CancelButton slug={b.business.slug} code={b.code} token={b.token} paid={b.status === "PAID"} />}
        {active && !canCancel && b.start > new Date() && (
          <p className="mute">Na zmianę terminu i odwołanie online jest już za późno ({b.business.cancelHours} h przed wizytą). {b.business.phone ? `Zadzwoń: ${b.business.phone}` : ""}</p>
        )}
        <a className="btn ghost wide" href={`/r/${b.business.slug}`}>Zarezerwuj {b.status === "EXPIRED" ? "jeszcze raz" : "kolejny termin"}</a>
      </div>
      <p className="foot-brand">Rezerwacje: Rezervly</p>
    </main>
  );
}
