import Link from "next/link";
import { ActionButton } from "@/components/ActionButton";
import { requireUser } from "@/lib/auth";
import { prisma } from "@/lib/db";
import { moneyIn, type Totals } from "@/lib/finance";
import { fmtLong, zl } from "@/lib/time";

export default async function Page() {
  const u = await requireUser("finance");
  const b = u.business;
  const list = await prisma.settlement.findMany({ where: { businessId: b.id }, orderBy: { to: "desc" }, take: 60 });
  const from = list[0]?.to ?? b.createdAt;
  const open = await moneyIn(b, from, new Date());
  return (
    <div style={{ maxWidth: 900 }}>
      <p className="eyebrow">Rozliczenia</p>
      <h1 className="page">Rozliczenia okresów</h1>
      <p className="lead">Każde rozliczenie zaczyna się tam, gdzie skończyło się poprzednie, więc nic nie ginie i nic się nie dubluje. Pierwszego dnia miesiąca system sam zamyka poprzedni miesiąc.</p>
      <div className="box" style={{ margin: "20px 0 28px", display: "flex", gap: 24, alignItems: "center", flexWrap: "wrap" }}>
        <div style={{ flex: 1 }}><span className="mute" style={{ fontSize: 13 }}>Otwarty okres od {fmtLong(from, b.timezone)}</span><div style={{ fontSize: 28, fontWeight: 500 }}>{zl(open.totals.total)}</div><span className="mute" style={{ fontSize: 13 }}>{open.items.length} wpływów · gotówka w kasie {zl(open.totals.cash)}</span></div>
        <ActionButton url="/api/panel/rozliczenia" method="POST" label="Rozlicz do teraz" confirm="Zamknąć okres i utworzyć rozliczenie?" redirectKey="id" redirectTo="/panel/rozliczenia/" />
      </div>
      {list.length === 0 ? <p className="mute">Jeszcze nie ma rozliczeń.</p> : (
        <table className="t"><thead><tr><th>Numer</th><th>Okres</th><th>Razem</th><th>Gotówka</th><th /></tr></thead><tbody>
          {list.map((s) => { const t = s.totals as Totals; return (
            <tr key={s.id}><td><Link href={`/panel/rozliczenia/${s.id}`}><b>{s.number}</b></Link></td><td className="mute">{fmtLong(s.from, b.timezone)} – {fmtLong(s.to, b.timezone)}</td><td>{zl(t.total)}</td><td>{zl(t.cash ?? 0)}</td><td className="mute" style={{ fontSize: 13 }}>{s.auto ? "automatycznie" : s.createdBy}</td></tr>
          ); })}
        </tbody></table>
      )}
    </div>
  );
}
