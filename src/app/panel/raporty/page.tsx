import Link from "next/link";
import { requireUser } from "@/lib/auth";
import { monthRange, reportData } from "@/lib/report";
import { today, zl, cap } from "@/lib/time";

const MONTHS = ["styczeń", "luty", "marzec", "kwiecień", "maj", "czerwiec", "lipiec", "sierpień", "wrzesień", "październik", "listopad", "grudzień"];
const shift = (ym: string, n: number) => {
  const [y, m] = ym.split("-").map(Number);
  const d = new Date(Date.UTC(y, m - 1 + n, 1));
  return d.toISOString().slice(0, 7);
};

export default async function Page(props: { searchParams: Promise<{ miesiac?: string }> }) {
  const searchParams = await props.searchParams;
  const u = await requireUser("reports");
  const b = u.business;
  const cur = today(b.timezone).slice(0, 7);
  const ym = /^\d{4}-\d{2}$/.test(searchParams.miesiac ?? "") ? searchParams.miesiac! : cur;
  const d = await reportData(b, monthRange(ym));
  const name = `${MONTHS[+ym.slice(5) - 1]} ${ym.slice(0, 4)}`;
  const maxS = Math.max(1, ...d.byService.map((x) => x.gross));
  return (
    <>
      <p className="eyebrow">Raport miesięczny</p>
      <h1 className="page">{cap(name)}</h1>
      <div className="daynav" style={{ margin: "16px 0 28px" }}>
        <Link className="btn ghost small" href={`/panel/raporty?miesiac=${shift(ym, -1)}`}>← Poprzedni</Link>
        {ym !== cur && <Link className="btn ghost small" href="/panel/raporty">Ten miesiąc</Link>}
        <Link className="btn ghost small" href={`/panel/raporty?miesiac=${shift(ym, 1)}`}>Następny →</Link>
        <a className="btn small" href={`/api/panel/raport?miesiac=${ym}`}>Pobierz Excel</a>
      </div>
      <div className="kpi">
        <div><b>{zl(d.totalGross)}</b><span>przychód brutto</span></div>
        <div><b>{d.counted}</b><span>wizyt ({d.online} online)</span></div>
        <div><b>{d.customers}</b><span>klientów ({d.newCustomers} nowych)</span></div>
        <div><b>{zl(d.vouchersGross)}</b><span>sprzedane bony ({d.vouchersSold})</span></div>
      </div>
      <div className="kpi" style={{ borderTop: 0 }}>
        <div><b>{zl(d.net)}</b><span>netto (VAT {b.vatRate}%)</span></div>
        <div><b>{zl(d.discounts)}</b><span>rabaty</span></div>
        <div><b>{d.noShow}</b><span>nieobecności</span></div>
        <div><b>{d.cancelled}</b><span>odwołane</span></div>
      </div>
      <div className="grid2" style={{ gap: 48, marginTop: 8 }}>
        <section className="sec">
          <h2 style={{ fontSize: 24 }}>Usługi</h2>
          {d.byService.length === 0 ? <p className="mute">Brak wizyt.</p> : d.byService.map((x) => (
            <div key={x.name} style={{ padding: "12px 0", borderBottom: "1px solid var(--line)" }}>
              <div style={{ display: "flex", justifyContent: "space-between" }}><span>{x.name} <span className="mute">· {x.count}</span></span><strong>{zl(x.gross)}</strong></div>
              <div className="bar" style={{ marginTop: 6 }}><i style={{ width: `${(x.gross / maxS) * 100}%` }} /></div>
            </div>
          ))}
        </section>
        <section className="sec">
          <h2 style={{ fontSize: 24 }}>Obłożenie: {b.resourceLabel.toLowerCase()}</h2>
          {d.occupancy.map((x) => (
            <div key={x.name} style={{ padding: "12px 0", borderBottom: "1px solid var(--line)" }}>
              <div style={{ display: "flex", justifyContent: "space-between" }}><span>{x.name} <span className="mute">· {x.visits} wizyt</span></span><strong>{Math.round(x.pct * 100)}%</strong></div>
              <div className="bar" style={{ marginTop: 6 }}><i style={{ width: `${Math.min(100, x.pct * 100)}%` }} /></div>
            </div>
          ))}
        </section>
      </div>
      <section className="sec">
        <h2 style={{ fontSize: 24 }}>Sposób płatności</h2>
        <table className="t" style={{ marginTop: 12, maxWidth: 640 }}>
          <tbody>{d.byMethod.map((x) => <tr key={x.name}><td>{x.name}</td><td className="mute">{x.count}</td><td style={{ textAlign: "right" }}><strong>{zl(x.gross)}</strong></td></tr>)}</tbody>
        </table>
      </section>
    </>
  );
}
