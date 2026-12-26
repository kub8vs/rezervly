import Link from "next/link";
import { notFound } from "next/navigation";
import { BookingCard } from "@/components/BookingCard";
import { requireUser } from "@/lib/auth";
import { prisma } from "@/lib/db";
import { invoicePdfUrl, invoicesLive } from "@/lib/invoices";
import { STATUS_LABEL } from "@/lib/report";
import { can } from "@/lib/roles";
import { fmtLong, fmtTime, zl, cap } from "@/lib/time";

const PAY: Record<string, string> = { CASH: "gotówka", CARD: "karta", BLIK: "BLIK", TRANSFER: "przelew", blik: "BLIK", card: "karta", gpay: "Google Pay", apay: "Apple Pay" };

export default async function Page(props: { params: Promise<{ id: string }> }) {
  const params = await props.params;
  const u = await requireUser("bookings");
  const biz = u.business;
  const tz = biz.timezone;
  const b = await prisma.booking.findFirst({ where: { id: params.id, businessId: biz.id }, include: { service: true, resource: true, customer: true } });
  if (!b) notFound();
  const [group, log, notes, resources] = await Promise.all([
    b.groupId ? prisma.booking.findMany({ where: { groupId: b.groupId }, include: { resource: true }, orderBy: { createdAt: "asc" } }) : Promise.resolve([]),
    prisma.auditLog.findMany({ where: { businessId: biz.id, OR: [{ bookingId: b.id }, ...(b.groupId ? [{ details: { contains: b.groupId } }] : [])] }, orderBy: { createdAt: "desc" }, take: 30 }),
    prisma.notificationLog.findMany({ where: { businessId: biz.id, bookingId: b.id }, orderBy: { createdAt: "desc" }, take: 20 }),
    prisma.resource.findMany({ where: { businessId: biz.id, active: true }, orderBy: { sort: "asc" }, select: { id: true, name: true } }),
  ]);
  const toPay = b.price + b.priceAdjust;
  const paidHow = b.paidAt ? (b.paymentProvider === "onsite" ? `na miejscu (${PAY[b.paymentMethod ?? ""] ?? b.paymentMethod})` : b.paymentProvider === "voucher" ? "bonem" : `online${b.paymentMethod ? ` (${PAY[b.paymentMethod] ?? b.paymentMethod})` : ""}`) : null;
  const buyer = b.invoiceBuyer as { company?: string; nip?: string } | null;
  return (
    <div style={{ maxWidth: 900 }}>
      <p className="eyebrow"><Link href={`/panel?dzien=${b.start.toISOString().slice(0, 10)}`}>← Dzień</Link> · Rezerwacja {b.code}</p>
      <h1 className="page" style={{ marginBottom: 6 }}>{b.name}</h1>
      <p className="lead" style={{ marginBottom: 24 }}>
        <span className={`pill ${["PAID", "COMPLETED"].includes(b.status) ? "ok" : ["CANCELLED", "NO_SHOW"].includes(b.status) ? "bad" : b.status === "PENDING" ? "warn" : "sky"}`}>{STATUS_LABEL[b.status] ?? b.status}</span>{" "}
        {b.checkedInAt && <span className="mute">przyszedł {fmtTime(b.checkedInAt, tz)}{b.checkedInBy ? ` (${b.checkedInBy})` : ""}</span>}
      </p>
      <dl className="kv">
        <dt>Kiedy</dt><dd>{cap(fmtLong(b.start, tz))}–{fmtTime(b.end, tz)}</dd>
        <dt>Usługa</dt><dd>{b.service.name}</dd>
        <dt>{biz.resourceLabel}</dt><dd>{group.length > 1 ? group.map((x) => `${x.resource.name} (${x.code})`).join(", ") : b.resource.name}</dd>
        <dt>Telefon</dt><dd><a href={`tel:${b.phone.replace(/\s/g, "")}`}>{b.phone}</a></dd>
        {b.email && <><dt>E-mail</dt><dd><a href={`mailto:${b.email}`}>{b.email}</a></dd></>}
        {b.customer && <><dt>Karta klienta</dt><dd><Link href={`/panel/klienci/${b.customer.id}`}>Historia wizyt →</Link>{b.customer.note ? <span className="mute"> · „{b.customer.note}”</span> : null}</dd></>}
        <dt>Cena</dt>
        <dd>
          {zl(b.listPrice)}{b.discountAmount ? ` − rabat ${zl(b.discountAmount)}${b.discountCode ? ` (${b.discountCode})` : ""}` : ""}{b.voucherAmount ? ` − bon ${zl(b.voucherAmount)}` : ""}
          {b.priceAdjust ? <> {b.priceAdjust > 0 ? "+" : "−"} korekta {zl(Math.abs(b.priceAdjust))} <span className="mute">({b.priceAdjustNote})</span></> : null}
          {" = "}<strong>{zl(toPay)}</strong>
        </dd>
        <dt>Płatność</dt><dd>{paidHow ? `zapłacone ${paidHow}` : b.status === "PENDING" ? "czeka na płatność online" : toPay ? "do zapłaty na miejscu" : "nic do zapłaty"}{b.refundAmount ? ` · zwrot ${zl(b.refundAmount)}` : ""}</dd>
        {(buyer || b.invoiceNumber) && <><dt>Faktura</dt><dd>{b.invoiceNumber ? <>{b.invoiceNumber}{b.invoiceToken && invoicesLive(biz) ? <> · <a href={invoicePdfUrl(biz, b.invoiceToken)} target="_blank" rel="noreferrer">PDF</a></> : null}</> : `do wystawienia: ${buyer?.company} (NIP ${buyer?.nip})`}{b.invoiceError ? <div className="err" style={{ fontSize: 13 }}>{b.invoiceError}</div> : null}</dd></>}
        <dt>Źródło</dt><dd>{b.source === "ONLINE" ? "strona (online)" : `panel${b.createdBy ? `, ${b.createdBy}` : ""}`}</dd>
      </dl>

      <BookingCard
        b={{ id: b.id, status: b.status, price: b.price, toPay, paid: !!b.paidAt, onsite: b.paymentProvider === "onsite", paidOnline: !!b.paidAt && b.paymentProvider !== "onsite" && b.paymentProvider !== "voucher", note: b.note ?? "", start: b.start.toISOString(), resourceId: b.resourceId, group: group.length, hasInvoice: !!b.invoiceNumber, buyer: b.invoiceBuyer as Record<string, string> | null, pending: b.status === "PENDING" && !!b.paymentUrl }}
        resources={resources}
        label={biz.resourceLabel}
        tz={tz}
        canRefund={can(u.role, "refunds")}
        canInvoice={can(u.role, "finance")}
        past={b.start < new Date()}
      />

      <section className="sec">
        <h2>Historia</h2>
        {log.length === 0 && notes.length === 0 ? <p className="mute">Brak zmian.</p> : (
          <table className="t" style={{ marginTop: 12 }}>
            <tbody>
              {[...log.map((l) => ({ at: l.createdAt, who: l.actor, what: `${l.action}${l.details ? `: ${l.details}` : ""}` })), ...notes.map((n) => ({ at: n.createdAt, who: n.channel === "SMS" ? "SMS" : "E-mail", what: `${n.subject ?? n.body.slice(0, 90)} → ${n.to}${n.status === "DEV" ? " (tryb testowy)" : n.status === "FAILED" ? " (nie wyszło)" : ""}` }))]
                .sort((x, y) => y.at.getTime() - x.at.getTime())
                .map((x, i) => <tr key={i}><td className="mute" style={{ whiteSpace: "nowrap" }}>{x.at.toLocaleString("pl-PL", { timeZone: tz, dateStyle: "short", timeStyle: "short" })}</td><td>{x.what}</td><td className="mute">{x.who}</td></tr>)}
            </tbody>
          </table>
        )}
      </section>
    </div>
  );
}
