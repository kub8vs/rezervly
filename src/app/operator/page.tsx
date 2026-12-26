import QRCode from "qrcode";
import { redirect } from "next/navigation";
import { Logo } from "@/components/Logo";
import { LaunchControls, LeadControls, OfferForm, OrderControls, TaskCheck } from "@/components/Orders";
import { currentUser } from "@/lib/auth";
import { prisma } from "@/lib/db";
import { appUrl } from "@/lib/notify";
import { isOperator, LAUNCH, ordersEnabled, STAGES } from "@/lib/orders";
import { fmtDay, zl } from "@/lib/time";
import { getConfig, METRICS, seatCounts } from "@/lib/launch";
import { LEAD_LABEL, LEAD_STATUSES } from "@/lib/leads";

export const metadata = { title: "Operator · Rezervly", robots: { index: false } };
export const dynamic = "force-dynamic";

const PAY: Record<string, string> = { AWAITING_PAYMENT: "czeka na płatność", PAID: "opłacone", FAILED: "płatność nieudana", CANCELLED: "anulowane", REFUNDED: "zwrócone" };

export default async function Page(props: { searchParams: Promise<{ status?: string; rodzaj?: string }> }) {
  const sp = await props.searchParams;
  const u = await currentUser();
  if (!u) redirect("/logowanie");
  if (u.demo || !isOperator(u.email)) return <main className="narrow" style={{ padding: 40 }}>To miejsce jest tylko dla zespołu Rezervly.</main>;
  const [offers, orders, leads] = await Promise.all([
    prisma.offer.findMany({ where: { order: null }, orderBy: { createdAt: "desc" }, take: 30 }),
    prisma.order.findMany({ include: { offer: true }, orderBy: { createdAt: "desc" }, take: 50 }),
    prisma.lead.findMany({ where: { ...(sp.status ? { status: sp.status } : {}), ...(sp.rodzaj ? { kind: sp.rodzaj } : {}) }, orderBy: [{ nextActionAt: { sort: "asc", nulls: "last" } }, { createdAt: "desc" }], take: 100 }),
  ]);
  const since = new Date(Date.now() - 30 * 864e5).toISOString().slice(0, 10);
  const [cfg, seats, byStatus, metrics, changes, tasks] = await Promise.all([
    getConfig(), seatCounts(),
    prisma.lead.groupBy({ by: ["status"], _count: true }),
    prisma.metricDaily.groupBy({ by: ["event"], where: { day: { gte: since } }, _sum: { count: true } }),
    prisma.launchChange.findMany({ orderBy: { at: "desc" }, take: 8 }),
    prisma.onboardingTask.findMany({ where: { doneAt: null }, orderBy: { dueAt: "asc" }, take: 30 }),
  ]);
  const evs = await prisma.leadEvent.findMany({ where: { leadId: { in: leads.map((l) => l.id) } }, orderBy: { at: "desc" } });
  const taskOrders = new Map((await prisma.order.findMany({ where: { id: { in: tasks.map((t) => t.orderId) } }, include: { offer: true } })).map((o) => [o.id, o.offer.company]));
  const terms = cfg.terms as { approved: boolean; items: string[] } | null;
  const site = process.env.SITE_URL ?? "https://rezervly-strona.vercel.app";
  const slugs = new Map((await prisma.business.findMany({ where: { id: { in: orders.map((o) => o.businessId!).filter(Boolean) } }, select: { id: true, slug: true } })).map((b) => [b.id, b.slug]));
  const qr = new Map(await Promise.all([...slugs.entries()].map(async ([id, slug]) => [id, await QRCode.toString(`${appUrl()}/r/${slug}`, { type: "svg", margin: 1, width: 120 })] as const)));
  return (
    <main className="wrap stack op" style={{ padding: "24px 20px 80px" }}>
      <Logo />
      <h1>Zamówienia i wdrożenia</h1>
      {!ordersEnabled() && <p className="err">Sprzedaż wyłączona (brak ORDERS_ENABLED=1). Oferty można tworzyć, ale klient nie zaakceptuje ich online.</p>}
      <h2>Premiera</h2>
      <div className="box stack" style={{ gap: 6 }}>
        <strong>Founding Partners: {seats.taken} z {cfg.seatsTotal} przyjętych · {seats.held} w finalizacji · {Math.max(0, cfg.seatsTotal - seats.taken - seats.held)} wolnych</strong>
        <span className="mute" style={{ fontSize: 13 }}>Miejsce zajmuje dopiero przyjęta oferta programu z potwierdzoną wpłatą za wdrożenie. Zgłoszenie i wysłana oferta nie zajmują miejsca. 2Real jest poza limitem.</span>
      </div>
      <LaunchControls mode={cfg.mode} seatsTotal={cfg.seatsTotal} holdHours={cfg.holdHours} formOpen={cfg.formOpen} terms={terms} siteUrl={site} />
      {changes.length > 0 && <details><summary>Historia zmian trybu</summary><ul>{changes.map((c) => <li key={c.id} style={{ fontSize: 13 }}>{fmtDay(c.at, "Europe/Warsaw")} · {c.actor} · {c.field}: {c.before ?? "-"} → {c.after ?? "-"}</li>)}</ul></details>}
      <h2>Liczby (ostatnie 30 dni, tylko prawdziwe dane)</h2>
      <div style={{ overflowX: "auto" }}><table className="t"><tbody>
        {METRICS.map(([k, l]) => <tr key={k}><td>{l}</td><td>{metrics.find((m) => m.event === k)?._sum.count ?? 0}</td></tr>)}
        {LEAD_STATUSES.map(([k, l]) => <tr key={k}><td>Zgłoszenia: {l}</td><td>{byStatus.find((b) => b.status === k)?._count ?? 0}</td></tr>)}
      </tbody></table></div>
      {tasks.length > 0 && <><h2>Zadania po starcie</h2><div className="box stack" style={{ gap: 6 }}>{tasks.map((t) => <TaskCheck key={t.id} id={t.id} done={false} title={`${taskOrders.get(t.orderId) ?? "?"}: dzień ${t.day}, ${t.title}`} due={fmtDay(t.dueAt, "Europe/Warsaw")} />)}</div></>}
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
      <h2>Zgłoszenia</h2>
      <form className="row" style={{ gap: 8, flexWrap: "wrap" }}>
        <select name="rodzaj" defaultValue={sp.rodzaj ?? ""}><option value="">Wszystkie rodzaje</option><option value="FOUNDING">Founding Partners</option><option value="WAITLIST">Lista oczekujących</option><option value="CONTACT">Kontakt</option></select>
        <select name="status" defaultValue={sp.status ?? ""} style={{ maxWidth: "100%" }}><option value="">Wszystkie statusy</option>{LEAD_STATUSES.map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select>
        <button className="btn small ghost">Pokaż</button>
      </form>
      {leads.length === 0 && <p className="mute">Brak zgłoszeń.</p>}
      {leads.map((l) => (
        <div key={l.id} className="box stack" style={{ gap: 6, overflowWrap: "anywhere" }}>
          <div className="row" style={{ justifyContent: "space-between", flexWrap: "wrap" }}>
            <strong>{l.company || l.name} · {LEAD_LABEL[l.status] ?? l.status}</strong>
            <span className="mute" style={{ fontSize: 13 }}>{l.kind === "FOUNDING" ? "Founding Partners" : l.kind === "WAITLIST" ? "Lista oczekujących" : "Kontakt"} · {fmtDay(l.createdAt, "Europe/Warsaw")}{l.source ? ` · źródło: ${l.source}` : ""}</span>
          </div>
          <div style={{ fontSize: 14 }}>{l.name}, {l.email}{l.phone ? `, ${l.phone}` : ""} · {l.noWebsite ? "brak strony" : l.website ?? "-"}{l.industry ? ` · ${l.industry}` : ""}{l.scale ? ` · ${l.scale}` : ""}</div>
          {(l.intake || l.problem || l.note || l.desiredDate) && <div className="mute" style={{ fontSize: 14 }}>{[l.intake && `Zapisy dziś: ${l.intake}`, l.problem && `Problem: ${l.problem}`, l.desiredDate && `Termin: ${l.desiredDate}`, l.interviews && "zgoda na rozmowy po wdrożeniu", l.note].filter(Boolean).join(" · ")}</div>}
          <LeadControls id={l.id} status={l.status} owner={l.owner} notes={l.notes} next={l.nextActionAt ? l.nextActionAt.toISOString().slice(0, 10) : null} statuses={LEAD_STATUSES.map(([k, v]) => [k, v])} />
          {evs.some((e) => e.leadId === l.id) && <details><summary style={{ fontSize: 13 }}>Historia</summary><ul>{evs.filter((e) => e.leadId === l.id).slice(0, 8).map((e) => <li key={e.id} style={{ fontSize: 13 }}>{fmtDay(e.at, "Europe/Warsaw")} · {e.actor} · {e.action}{e.details ? `: ${e.details}` : ""}</li>)}</ul></details>}
        </div>
      ))}
    </main>
  );
}
