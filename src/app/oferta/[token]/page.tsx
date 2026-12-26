import { notFound } from "next/navigation";
import { Logo } from "@/components/Logo";
import { OfferAccept } from "@/components/Orders";
import { prisma } from "@/lib/db";
import { ordersEnabled, testPaymentsForOrders, type Version } from "@/lib/orders";
import { fmtDay } from "@/lib/time";

export const metadata = { title: "Oferta · Rezervly", robots: { index: false, follow: false } };
export const dynamic = "force-dynamic";

export default async function Page(props: { params: Promise<{ token: string }> }) {
  const { token } = await props.params;
  const o = await prisma.offer.findUnique({ where: { token }, include: { order: true } });
  if (!o) notFound();
  const expired = o.status === "SENT" && o.expiresAt < new Date();
  return (
    <main className="narrow" style={{ padding: "28px 20px 80px", maxWidth: 860 }}>
      <Logo />
      <p className="eyebrow" style={{ marginTop: 40 }}>Oferta dla</p>
      <h1 style={{ margin: "4px 0 8px" }}>{o.company}</h1>
      <p className="mute">Przygotowana dla: {o.contact}. Ważna do {fmtDay(o.expiresAt, "Europe/Warsaw")}.</p>
      {o.note && <p style={{ whiteSpace: "pre-wrap" }}>{o.note}</p>}
      {!ordersEnabled() ? <div className="box">Akceptacja online jest jeszcze wyłączona. Odpowiedz na maila z ofertą.</div>
        : o.status === "CANCELLED" ? <div className="box">Ta oferta została wycofana.</div>
        : expired && !o.order ? <div className="box">Ta oferta wygasła. Napisz do nas, przygotujemy nową.</div>
        : <OfferAccept token={token} versions={o.versions as Version[]} order={o.order ? { id: o.order.id, payStatus: o.order.payStatus, setup: o.order.setup, version: o.order.version } : null} testPay={testPaymentsForOrders()} />}
      <p className="mute" style={{ marginTop: 40, fontSize: 13 }}>Rezervly by The Domain</p>
    </main>
  );
}
