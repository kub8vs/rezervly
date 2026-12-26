import Link from "next/link";
import { requireUser } from "@/lib/auth";
import { prisma } from "@/lib/db";
import { daily, heatmap, moneyIn, totalsOf } from "@/lib/finance";
import { reportData } from "@/lib/report";
import { addDays, at, dowOf, fmtDay, today, zl } from "@/lib/time";

const PERIODS = [["dzis", "Dziś"], ["tydzien", "Ten tydzień"], ["miesiac", "Ten miesiąc"], ["30", "30 dni"], ["poprzedni", "Poprzedni miesiąc"]] as const;
const DAYS = ["Nd", "Pn", "Wt", "Śr", "Cz", "Pt", "So"];
const isDate = (s?: string) => /^\d{4}-\d{2}-\d{2}$/.test(s ?? "");

function range(p: string, t: string, from?: string, to?: string) {
  if (isDate(from) && isDate(to) && from! <= to!) return { from: from!, to: to!, label: "Wybrany okres" };
  const m1 = `${t.slice(0, 7)}-01`;
  switch (p) {
    case "dzis": return { from: t, to: t, label: "Dziś" };
    case "tydzien": return { from: addDays(t, -((dowOf(t) + 6) % 7)), to: t, label: "Ten tydzień" };
    case "30": return { from: addDays(t, -29), to: t, label: "Ostatnie 30 dni" };
    case "poprzedni": { const end = addDays(m1, -1); return { from: `${end.slice(0, 7)}-01`, to: end, label: "Poprzedni miesiąc" }; }
    default: return { from: m1, to: t, label: "Ten miesiąc" };
  }
}
const diff = (a: string, c: string) => Math.round((Date.parse(c) - Date.parse(a)) / 864e5);

export default async function Page(
  props: { searchParams: Promise<{ okres?: string; od?: string; do?: string }> }
) {
  const searchParams = await props.searchParams;
  const u = await requireUser("finance");
  const b = u.business;
  const t = today(b.timezone);
  const p = searchParams.okres ?? "miesiac";
  const r = range(p, t, searchParams.od, searchParams.do);
  const len = diff(r.from, r.to) + 1;
  const prev = { from: addDays(r.from, -len), to: addDays(r.from, -1) };
  const start = at(r.from, "00:00", b.timezone), end = at(addDays(r.to, 1), "00:00", b.timezone);
  const [cur, before, rep, starts] = await Promise.all([
    moneyIn(b, start, end),
    moneyIn(b, at(prev.from, "00:00", b.timezone), start),
    reportData(b, { from: r.from, to: r.to }),
    prisma.booking.findMany({ where: { businessId: b.id, start: { gte: start, lt: end }, status: { in: ["CONFIRMED", "PAID", "COMPLETED"] } }, select: { start: true } }),
  ]);
  const T = cur.totals, P = totalsOf(b, before.items);
  const days = Array.from({ length: len }, (_, i) => addDays(r.from, i));
  const series = daily(b, cur.items, days);
  const maxDay = Math.max(1, ...series.map((x) => x.gross));
  const heat = heatmap(b, starts.map((s) => s.start));
  const trend = P.total ? Math.round(((T.total - P.total) / Math.abs(P.total)) * 100) : null;
  const avg = rep.counted ? Math.round(rep.visitsGross / rep.counted) : 0;
  const occ = rep.occupancy.length ? Math.round((rep.occupancy.reduce((s, x) => s + x.pct, 0) / rep.occupancy.length) * 100) : 0;
  const Bars = ({ rows }: { rows: { name: string; count: number; gross: number }[] }) => {
    const mx = Math.max(1, ...rows.map((x) => Math.abs(x.gross)));
    return rows.length === 0 ? <p className="mute">Brak danych.</p> : (
      <table className="t"><tbody>{rows.map((x) => (
        <tr key={x.name}><td style={{ width: "40%" }}>{x.name}</td><td className="mute" style={{ width: 60 }}>{x.count}×</td>
          <td><div style={{ height: 8, borderRadius: 4, background: "var(--sky)", width: `${Math.max(2, (Math.abs(x.gross) / mx) * 100)}%` }} /></td>
          <td style={{ textAlign: "right", whiteSpace: "nowrap" }}>{zl(x.gross)}</td></tr>
      ))}</tbody></table>
    );
  };
  return (
    <>
      <p className="eyebrow">Finanse</p>
      <h1 className="page">{r.label}: {zl(T.total)}</h1>
      <p className="lead">
        {fmtDay(start, b.timezone, { day: "numeric", month: "long" })} – {fmtDay(addDays(r.to, 0) === r.from ? start : new Date(end.getTime() - 1), b.timezone, { day: "numeric", month: "long", year: "numeric" })}
        {trend !== null && <> · <span className={`trend ${trend >= 0 ? "up" : "down"}`}>{trend >= 0 ? "▲" : "▼"} {Math.abs(trend)}%</span> wobec poprzednich {len} dni ({zl(P.total)})</>}
      </p>
      <div className="chips no-print" style={{ margin: "16px 0" }}>
        {PERIODS.map(([k, l]) => <Link key={k} className={`chip ${!searchParams.od && p === k ? "on" : ""}`} href={`/panel/finanse?okres=${k}`}>{l}</Link>)}
        <form style={{ display: "inline-flex", gap: 6, alignItems: "center" }}>
          <input className="input" type="date" name="od" defaultValue={r.from} style={{ width: 150 }} />–<input className="input" type="date" name="do" defaultValue={r.to} style={{ width: 150 }} />
          <button className="btn ghost small">Pokaż</button>
        </form>
      </div>
      <div className="kpi">
        <div><b>{zl(T.total)}</b><span>wpływy razem (netto {zl(T.net)})</span></div>
        <div><b>{rep.counted}</b><span>wizyt · średnio {zl(avg)}</span></div>
        <div><b>{occ}%</b><span>obłożenie stanowisk</span></div>
        <div><b>{rep.noShow}</b><span>nieobecności · {rep.cancelled} odwołań</span></div>
      </div>
      <div className="kpi" style={{ borderTop: 0 }}>
        <div><b>{zl(T.bookings + T.adjust)}</b><span>rezerwacje (w tym korekty {zl(T.adjust)})</span></div>
        <div><b>{zl(T.vouchers)}</b><span>bony podarunkowe</span></div>
        <div><b>{zl(T.sales)}</b><span>sprzedaż na miejscu</span></div>
        <div><b>{zl(T.refunds)}</b><span>zwroty</span></div>
      </div>

      {len > 1 && <section className="sec"><h2>Dzień po dniu</h2>
        <div className="bars" style={{ marginTop: 16 }}>{series.map((x) => <div key={x.date} title={`${x.date}: ${zl(x.gross)}`} style={{ height: `${Math.max(0, x.gross / maxDay) * 100}%` }} />)}</div>
        <div style={{ display: "flex", justifyContent: "space-between", fontSize: 12 }} className="mute"><span>{r.from}</span><span>{r.to}</span></div>
      </section>}

      <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(340px, 1fr))", gap: 32 }}>
        <section className="sec"><h2>Jak płacą</h2><Bars rows={T.byMethod} /><p className="mute" style={{ fontSize: 13 }}>W kasie (gotówka): <b>{zl(T.cash)}</b> · z fakturą: {zl(T.invoiced)}</p></section>
        <section className="sec"><h2>Usługi</h2><Bars rows={T.byService} /></section>
        <section className="sec"><h2>Stanowiska</h2><Bars rows={T.byResource} /></section>
        <section className="sec"><h2>Obłożenie</h2>
          <table className="t"><tbody>{rep.occupancy.map((x) => <tr key={x.name}><td>{x.name}</td><td><div style={{ height: 8, borderRadius: 4, background: "var(--sky)", width: `${Math.max(2, x.pct * 100)}%` }} /></td><td style={{ textAlign: "right" }}>{Math.round(x.pct * 100)}%</td></tr>)}</tbody></table>
        </section>
      </div>

      {heat.hours.length > 0 && <section className="sec"><h2>Kiedy przychodzą</h2>
        <div style={{ overflowX: "auto" }}><table className="heat"><thead><tr><th />{heat.hours.map((h) => <th key={h} className="mute" style={{ fontWeight: 400 }}>{h}</th>)}</tr></thead>
          <tbody>{[1, 2, 3, 4, 5, 6, 0].map((d) => <tr key={d}><td className="mute">{DAYS[d]}</td>{heat.hours.map((h) => { const n = heat.grid[d][h]; return <td key={h} title={`${n}`} style={{ background: n ? `rgba(53,75,96,${0.12 + (n / heat.max) * 0.78})` : "var(--ice)", color: n / heat.max > 0.5 ? "#fff" : "inherit" }}>{n || ""}</td>; })}</tr>)}</tbody></table></div>
      </section>}

      <section className="sec"><h2>Wszystkie wpływy ({cur.items.length})</h2>
        {cur.items.length === 0 ? <p className="mute">Brak wpływów w tym okresie.</p> : (
          <table className="t"><tbody>{cur.items.slice(-200).reverse().map((x, i) => (
            <tr key={i}><td className="mute" style={{ whiteSpace: "nowrap" }}>{fmtDay(x.at, b.timezone, { day: "numeric", month: "short" })}</td><td>{x.label}</td><td className="mute">{x.invoice ?? ""}</td><td style={{ textAlign: "right", whiteSpace: "nowrap", color: x.gross < 0 ? "var(--bad)" : undefined }}>{zl(x.gross)}</td></tr>
          ))}</tbody></table>
        )}
        <p className="no-print" style={{ marginTop: 16 }}><Link className="btn ghost small" href="/panel/rozliczenia">Rozliczenia okresów →</Link> <a className="btn ghost small" href={`/api/panel/raport?miesiac=${r.from.slice(0, 7)}`}>Excel za miesiąc</a></p>
      </section>
    </>
  );
}
