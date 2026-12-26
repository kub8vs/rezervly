import { notFound } from "next/navigation";
import { prisma } from "@/lib/db";
import { syncVoucher, voucherTitle } from "@/lib/vouchers";
import { zl } from "@/lib/time";

export const dynamic = "force-dynamic";

/** Powrót z płatności za bon. Kod pokazujemy tylko po opłaceniu (i wysyłamy mailem). */
export default async function Page(
  props: { params: Promise<{ slug: string; id: string }>; searchParams: Promise<{ anulowano?: string }> }
) {
  const searchParams = await props.searchParams;
  const params = await props.params;
  const first = await prisma.voucher.findFirst({ where: { id: params.id, business: { slug: params.slug } }, include: { business: true } });
  if (!first) notFound();
  await syncVoucher(first);
  const v = await prisma.voucher.findUniqueOrThrow({ where: { id: first.id }, include: { business: true, service: true } });
  const paid = v.status === "ACTIVE" || v.status === "USED";
  return (
    <main className="bf" style={{ ["--accent" as string]: v.business.accent }}>
      <p className="eyebrow">Bon podarunkowy · {v.business.name}</p>
      {paid ? (
        <>
          <h1 style={{ fontSize: 40, margin: "8px 0 24px" }}>Gotowe. <em>Dziękujemy!</em></h1>
          <div className="rows">
            <div className="row"><span className="grow mute">Bon</span><strong>{voucherTitle(v)}</strong></div>
            <div className="row"><span className="grow mute">Kod</span><strong style={{ letterSpacing: ".08em", fontSize: 22 }}>{v.code}</strong></div>
            <div className="row"><span className="grow mute">Zapłacono</span><strong>{zl(v.price)}</strong></div>
          </div>
          <p className="mute" style={{ marginTop: 16 }}>Kod wysłaliśmy też na {v.buyerEmail}.</p>
        </>
      ) : (
        <>
          <h1 style={{ fontSize: 40, margin: "8px 0 24px" }}>{searchParams.anulowano ? <>Płatność <em>przerwana.</em></> : <>Czekamy na <em>płatność…</em></>}</h1>
          <p className="mute">{searchParams.anulowano ? "Bon nie został kupiony. Możesz spróbować jeszcze raz." : "Jeśli już zapłaciłeś, odśwież stronę za chwilę. Kod przyjdzie też mailem."}</p>
          <a className="btn wide" href={`/r/${v.business.slug}/bon`} style={{ marginTop: 20 }}>Wróć do zakupu bonu</a>
        </>
      )}
      <p className="foot-brand">Rezerwacje: Rezervly</p>
    </main>
  );
}
