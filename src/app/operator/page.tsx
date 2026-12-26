import QRCode from "qrcode";
import { redirect } from "next/navigation";
import { Logo } from "@/components/Logo";
import { OfferForm, OrderControls } from "@/components/Orders";
import { currentUser } from "@/lib/auth";
import { prisma } from "@/lib/db";
import { appUrl } from "@/lib/notify";
import { isOperator, LAUNCH, ordersEnabled, STAGES } from "@/lib/orders";
import { fmtDay, zl } from "@/lib/time";

export const metadata = { title: "Operator · Rezervly", robots: { index: false } };
export const dynamic = "force-dynamic";

const PAY: Record<string, string> = { AWAITING_PAYMENT: "czeka na płatność", PAID: "opłacone", FAILED: "płatność nieudana", CANCELLED: "anulowane", REFUNDED: "zwrócone" };

export default async function Page() {
  const u = await currentUser();
  if (!u) redirect("/logowanie");
  if (!isOperator(u.email)) return <main className="narrow" style={{ padding: 40 }}>To miejsce jest tylko dla zespołu Rezervly.</main>;
  const [offers, orders, leads] = await Promise.all([
    prisma.offer.findMany({ where: { order: null }, orderBy: { createdAt: "desc" }, take: 30 }),
    prisma.order.findMany({ include: { offer: true }, orderBy: { createdAt: "desc" }, take: 50 }),
    prisma.lead.findMany({ orderBy: { createdAt: "desc" }, take: 20 }),
  ]);
  const slugs = new Map((await prisma.business.findMany({ where: { id: { in: orders.map((o) => o.businessId!).filter(Boolean) } }, select: { id: true, slug: true } })).map((b) => [b.id, b.slug]));
  const qr = new Map(await Promise.all([...slugs.entries()].map(async ([id, slug]) => [id, await QRCode.toString(`${appUrl()}/r/${slug}`, { type: "svg", margin: 1, width: 120 })] as const)));
  return (
    <main className="wrap stack" style={{ padding: "24px 20px 80px" }}>
      <Logo />
      <h1>Zamówienia i wdrożenia</h1>
      {!ordersEnabled() && <p className="err">Sprzedaż wyłączona (brak ORDERS_ENABLED=1). Oferty można tworzyć, ale klient nie zaakceptuje ich online.</p>}
      <OfferForm />
      <h2>Kolejka wdrożeń</h2>
      {orders.length === 0 && <p className="mute">Brak zamówień.</p>}
      {orders.map((o) => {
        const slug = o.businessId ? slugs.get(o.businessId) : null;
        return (
          <div key={o.id} className="box stack" style={{ gap: 8 }}>
            <div className="row" style={{ justifyContent: "space-between", flexWrap: "wrap" }}>
              <strong>{o.offer.company} · {o.version}</strong>
              <span>{zl(o.setup)} wdrożenie · {zl(o.monthly)}/mies. · {PAY[o.payStatus] ?? o.payStatus}</span>
            </div>
            <div className="mute" style={{ fontSize: 13 }}>{o.offer.contact}, {o.offer.email} · przyjęta {o.offer.acceptedAt ? fmtDay(o.offer.acceptedAt, "Europe/Warsaw") : "-"} przez {o.offer.acceptedBy}{o.owner ? ` · prowadzi ${o.owner}` : ""}</div>
            {slug && (
              <div className="row" style={{ gap: 16, alignItems: "flex-start", flexWrap: "wrap" }}>
                <div dangerouslySetInnerHTML={{ __html: qr.get(o.businessId!) ?? "" }} />
                <div className="stack" style={{ gap: 4, fontSize: 14, minWidth: 0, flex: 1, overflowWrap: "anywhere" }}>
                  <span>Link: <code>{appUrl()}/r/{slug}</code></span>
                  <span>Przycisk na stronę: <code>{`<script src="${appUrl()}/widget.js" data-firma="${slug}" async></script>`}</code></span>
                </div>
              </div>
            )}
            <OrderControls id={o.id} stage={o.stage} stages={STAGES.map(([k, l]) => [k, l])} checklist={(o.checklist ?? {}) as Record<string, boolean>} launch={LAUNCH.map(([k, l]) => [k, l])} hasBusiness={!!o.businessId} />
          </div>
        );
      })}
      <h2>Wysłane oferty</h2>
      <div style={{ overflowX: "auto" }}><table className="t"><thead><tr><th>Firma</th><th>Status</th><th>Ważna do</th><th>Link</th></tr></thead><tbody>
        {offers.map((o) => <tr key={o.id}><td>{o.company}</td><td>{o.expiresAt < new Date() && o.status === "SENT" ? "wygasła" : o.status === "SENT" ? "wysłana" : o.status}</td><td>{fmtDay(o.expiresAt, "Europe/Warsaw")}</td><td><code>/oferta/{o.token.slice(0, 6)}…</code></td></tr>)}
      </tbody></table></div>
      <h2>Zapytania ze strony</h2>
      <div style={{ overflowX: "auto" }}><table className="t"><thead><tr><th>Kiedy</th><th>Kto</th><th>Wersja</th><th>Strona</th><th>Wiadomość</th></tr></thead><tbody>
        {leads.map((l) => <tr key={l.id}><td>{fmtDay(l.createdAt, "Europe/Warsaw")}</td><td>{l.name}<br /><span className="mute">{l.email}</span></td><td>{l.plan ?? "-"} {l.billing ?? ""} {l.setup ?? ""}</td><td>{l.noWebsite ? "brak strony" : l.website}</td><td>{l.note}</td></tr>)}
      </tbody></table></div>
    </main>
  );
}
