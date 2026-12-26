import { VoucherSale } from "@/components/VoucherSale";
import { VoucherCancel } from "@/components/VoucherCancel";
import { requireUser } from "@/lib/auth";
import { prisma } from "@/lib/db";
import { appUrl } from "@/lib/notify";
import { can } from "@/lib/roles";
import { fmtDay, zl } from "@/lib/time";
import { voucherTitle } from "@/lib/vouchers";

const ST: Record<string, string> = { PENDING: "czeka na płatność", ACTIVE: "aktywny", USED: "wykorzystany", CANCELLED: "anulowany" };

export default async function Page(props: { searchParams: Promise<{ q?: string }> }) {
  const searchParams = await props.searchParams;
  const u = await requireUser("vouchers");
  const b = u.business;
  const q = (searchParams.q ?? "").trim().toUpperCase();
  const [list, services] = await Promise.all([
    prisma.voucher.findMany({
      where: { businessId: b.id, ...(q ? { OR: [{ code: { contains: q } }, { buyerName: { contains: q, mode: "insensitive" } }, { recipient: { contains: q, mode: "insensitive" } }] } : { status: { not: "PENDING" } }) },
      include: { service: true },
      orderBy: { createdAt: "desc" },
      take: 200,
    }),
    prisma.service.findMany({ where: { businessId: b.id, active: true, price: { gt: 0 } }, orderBy: { sort: "asc" }, select: { id: true, name: true, price: true } }),
  ]);
  const active = list.filter((v) => v.status === "ACTIVE");
  return (
    <>
      <h1 className="page">Bony podarunkowe</h1>
      <p className="lead">Sprzedaj bon na miejscu albo podeślij link do zakupu online: <a href={`${appUrl()}/r/${b.slug}/bon`} target="_blank" rel="noreferrer">{appUrl().replace(/^https?:\/\//, "")}/r/{b.slug}/bon</a>. Kod klient wpisuje przy rezerwacji.</p>
      <div className="kpi" style={{ marginBottom: 32 }}>
        <div><b>{active.length}</b><span>aktywnych bonów</span></div>
        <div><b>{zl(active.reduce((s, v) => s + v.balance, 0))}</b><span>do wykorzystania</span></div>
        <div><b>{list.filter((v) => v.status === "USED").length}</b><span>wykorzystanych</span></div>
        <div><b>{zl(list.filter((v) => v.paidAt).reduce((s, v) => s + v.price, 0))}</b><span>sprzedaż (na liście)</span></div>
      </div>
      <VoucherSale services={services} />
      <section className="sec">
        <h2>Lista</h2>
        <form style={{ display: "flex", gap: 8, margin: "12px 0 20px" }}>
          <input className="input" name="q" defaultValue={searchParams.q ?? ""} placeholder="Kod albo nazwisko" style={{ maxWidth: 320 }} />
          <button className="btn ghost">Szukaj</button>
        </form>
        {list.length === 0 ? <p className="mute">Brak bonów.</p> : (
          <div style={{ overflowX: "auto" }}>
            <table className="t">
              <thead><tr><th>Kod</th><th>Bon</th><th>Saldo</th><th>Kupił / dla</th><th>Ważny do</th><th></th></tr></thead>
              <tbody>
                {list.map((v) => (
                  <tr key={v.id}>
                    <td style={{ letterSpacing: ".06em" }}><strong>{v.code}</strong><div className="mute" style={{ fontSize: 13 }}>{ST[v.status]} · {v.source === "PANEL" ? "na miejscu" : "online"}</div></td>
                    <td>{voucherTitle(v)}<div className="mute" style={{ fontSize: 13 }}>zapłacono {zl(v.price)}</div></td>
                    <td>{zl(v.balance)}</td>
                    <td>{v.buyerName}{v.recipient && <div className="mute" style={{ fontSize: 13 }}>dla: {v.recipient}</div>}</td>
                    <td>{fmtDay(v.validUntil, b.timezone, { day: "numeric", month: "short", year: "numeric" })}</td>
                    <td style={{ textAlign: "right" }}>{can(u.role, "codes") && v.status === "ACTIVE" && <VoucherCancel id={v.id} />}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </>
  );
}
