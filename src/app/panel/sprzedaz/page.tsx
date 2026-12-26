import { SaleForm, SaleDelete } from "@/components/SaleForm";
import { requireUser } from "@/lib/auth";
import { prisma } from "@/lib/db";
import { at, addDays, fmtTime, today, zl } from "@/lib/time";

const M: Record<string, string> = { CASH: "gotówka", CARD: "karta", BLIK: "BLIK", TRANSFER: "przelew" };

export default async function Page() {
  const u = await requireUser("sales");
  const b = u.business;
  const t = today(b.timezone);
  const [list, recent] = await Promise.all([
    prisma.sale.findMany({ where: { businessId: b.id, createdAt: { gte: at(t, "00:00", b.timezone), lt: at(addDays(t, 1), "00:00", b.timezone) } }, orderBy: { createdAt: "desc" } }),
    prisma.sale.findMany({ where: { businessId: b.id }, distinct: ["product"], orderBy: { createdAt: "desc" }, take: 12, select: { product: true, amount: true, qty: true } }),
  ]);
  const sum = (m?: string) => list.filter((x) => !m || x.method === m).reduce((s, x) => s + x.amount, 0);
  return (
    <div style={{ maxWidth: 820 }}>
      <h1 className="page">Sprzedaż na miejscu</h1>
      <p className="lead">Napoje, gadżety, karnety, cokolwiek sprzedajesz przy ladzie. Trafia do finansów i rozliczeń razem z rezerwacjami.</p>
      <SaleForm quick={recent.map((r) => ({ product: r.product, unit: Math.round(r.amount / r.qty) }))} />
      <section className="sec">
        <h2>Dziś</h2>
        <div className="kpi" style={{ margin: "12px 0 20px" }}>
          <div><b>{zl(sum())}</b><span>razem</span></div>
          <div><b>{zl(sum("CASH"))}</b><span>gotówka</span></div>
          <div><b>{zl(sum("CARD"))}</b><span>karta</span></div>
          <div><b>{zl(sum("BLIK") + sum("TRANSFER"))}</b><span>BLIK i przelew</span></div>
        </div>
        {list.length === 0 ? <p className="mute">Jeszcze nic dziś.</p> : (
          <table className="t"><tbody>
            {list.map((x) => <tr key={x.id}><td className="mute">{fmtTime(x.createdAt, b.timezone)}</td><td>{x.qty > 1 ? `${x.qty}× ` : ""}{x.product}</td><td>{zl(x.amount)}</td><td className="mute">{M[x.method]}</td><td className="mute" style={{ fontSize: 13 }}>{x.createdBy}</td><td style={{ textAlign: "right" }}><SaleDelete id={x.id} /></td></tr>)}
          </tbody></table>
        )}
      </section>
    </div>
  );
}
