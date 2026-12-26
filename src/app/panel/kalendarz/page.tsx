import Link from "next/link";
import { requireUser } from "@/lib/auth";
import { dayPlan } from "@/lib/closures";
import { prisma } from "@/lib/db";
import { addDays, at, fmtDay, fmtTime, MIN, today, cap } from "@/lib/time";

const PX = 1.6; // pikseli na minutę

export default async function Page(props: { searchParams: Promise<{ dzien?: string }> }) {
  const searchParams = await props.searchParams;
  const u = await requireUser("bookings");
  const b = u.business;
  const tz = b.timezone;
  const t = today(tz);
  const day = /^\d{4}-\d{2}-\d{2}$/.test(searchParams.dzien ?? "") ? searchParams.dzien! : t;
  const plan = await dayPlan(b, day);
  const base = plan.open && plan.close ? plan : { ...plan, open: "08:00", close: "22:00" };
  const from = at(day, base.open!, tz);
  const to = at(day, base.close!, tz);
  const [resources, list, blocks] = await Promise.all([
    prisma.resource.findMany({ where: { businessId: b.id, active: true }, orderBy: { sort: "asc" } }),
    prisma.booking.findMany({ where: { businessId: b.id, status: { notIn: ["EXPIRED", "CANCELLED"] }, start: { lt: to }, end: { gt: from } }, include: { service: true }, orderBy: { start: "asc" } }),
    prisma.resourceBlock.findMany({ where: { businessId: b.id, start: { lt: to }, end: { gt: from } } }),
  ]);
  const total = (to.getTime() - from.getTime()) / MIN;
  const y = (d: Date) => Math.max(0, Math.min(total, (d.getTime() - from.getTime()) / MIN)) * PX;
  const hours: Date[] = [];
  for (let x = from.getTime(); x < to.getTime(); x += 30 * MIN) hours.push(new Date(x));
  const now = new Date();
  const colW = `minmax(150px, 1fr)`;
  const head = 44;
  return (
    <>
      <p className="eyebrow">Kalendarz</p>
      <h1 className="page">{cap(fmtDay(new Date(day + "T12:00:00Z"), "UTC"))}</h1>
      <div className="daynav no-print" style={{ marginBottom: 16, display: "flex", gap: 8, flexWrap: "wrap", alignItems: "center" }}>
        <Link className="btn ghost small" href={`/panel/kalendarz?dzien=${addDays(day, -1)}`}>← Poprzedni</Link>
        {day !== t && <Link className="btn ghost small" href="/panel/kalendarz">Dziś</Link>}
        <Link className="btn ghost small" href={`/panel/kalendarz?dzien=${addDays(day, 1)}`}>Następny →</Link>
        <form style={{ display: "inline-flex", gap: 6 }}><input className="input" type="date" name="dzien" defaultValue={day} style={{ minHeight: 40, width: 170 }} /><button className="btn ghost small">Idź</button></form>
        <Link className="btn ghost small" href={`/panel?dzien=${day}`}>Recepcja tego dnia</Link>
      </div>
      {plan.closed && <p className="pill warn" style={{ marginBottom: 12 }}>Ten dzień jest zamknięty{plan.note ? `: ${plan.note}` : ""}.</p>}
      {plan.message && <p className="mute">Komunikat dla klientów: „{plan.message}”</p>}
      <div className="cal" style={{ gridTemplateColumns: `56px repeat(${resources.length}, ${colW})`, gridTemplateRows: `${head}px ${total * PX}px` }}>
        <div className="cal-head" style={{ borderLeft: 0 }} />
        {resources.map((r) => <div key={r.id} className="cal-head">{r.name}{r.serviceNote ? <span className="pill bad" style={{ marginLeft: 6 }}>serwis</span> : null}</div>)}
        <div style={{ position: "relative" }}>
          {hours.map((h) => <div key={h.getTime()} className="cal-time" style={{ position: "absolute", top: y(h), right: 0, left: 0, height: 30 * PX, borderTopStyle: fmtTime(h, tz).endsWith("30") ? "dashed" : "solid" }}>{fmtTime(h, tz).endsWith("00") ? fmtTime(h, tz) : ""}</div>)}
        </div>
        {resources.map((r) => (
          <div key={r.id} style={{ position: "relative", borderLeft: "1px solid var(--line)" }}>
            {hours.map((h) => <div key={h.getTime()} className={`cal-cell ${fmtTime(h, tz).endsWith("30") ? "half" : ""}`} style={{ position: "absolute", top: y(h), left: 0, right: 0, height: 30 * PX, borderLeft: 0 }} />)}
            {plan.breaks.map((br, i) => { const s = at(day, br.from, tz); const e = at(day, br.to, tz); return <div key={"b" + i} className="cal-ev block" style={{ top: y(s), height: y(e) - y(s), left: 2, right: 2 }}>Przerwa{br.note ? `: ${br.note}` : ""}</div>; })}
            {blocks.filter((x) => !x.resourceId || x.resourceId === r.id).map((x) => <div key={x.id} className="cal-ev block" style={{ top: y(x.start), height: Math.max(18, y(x.end) - y(x.start)), left: 2, right: 2 }}>Blokada{x.note ? `: ${x.note}` : ""}</div>)}
            {list.filter((x) => x.resourceId === r.id).map((x) => (
              <Link key={x.id} href={`/panel/rezerwacje/${x.id}`} className={`cal-ev ${x.status}`} style={{ top: y(x.start), height: Math.max(20, y(x.end) - y(x.start) - 2), left: 3, right: 3 }} title={`${x.name} · ${x.phone}`}>
                <b>{fmtTime(x.start, tz)} {x.name}</b><br />{x.service.name}{x.groupId ? " · grupa" : ""}{x.checkedInAt ? " · ✓" : ""}
              </Link>
            ))}
            {day === t && now > from && now < to && <div className="cal-now" style={{ top: y(now) }} />}
          </div>
        ))}
      </div>
      <p className="mute" style={{ fontSize: 13, marginTop: 10 }}>Zielone: opłacone albo przyjęte · żółte: czeka na płatność · czerwone: nie przyszedł · w paski: blokada lub przerwa. Kliknij rezerwację, żeby ją zmienić.</p>
    </>
  );
}
