"use client";

import Link from "next/link";
import { usePathname, useSearchParams } from "next/navigation";
import { useEffect, useMemo, useRef, useState, type CSSProperties } from "react";
import { fmtTime } from "@/lib/time";
import { DayList, type Off } from "./DayList";
import { Icon } from "./icons";
import { OpenBooking } from "./OpenBooking";
import { openNew, usePanelUrl } from "./url";
import { due, payTag, visitTag, type Visit } from "./visits";

const MIN = 60_000;
type Res = { id: string; name: string; service: string | null };
type Props = { day: string; isToday: boolean; tz: string; from: string; to: string; openFrom: string; openTo: string; closed: boolean; now: string; step: number; resources: Res[]; visits: Visit[]; offs: Off[]; label: string };

/** Kalendarz dnia: siatka (godziny × stanowiska) i lista godzin. Na telefonie domyślnie lista, na komputerze siatka. */
export function DayCalendar(p: Props) {
  const params = useSearchParams();
  const path = usePathname();
  const view = params.get("widok") === "lista" ? "lista" : params.get("widok") === "siatka" ? "siatka" : "auto";
  const pick = p.resources.some((r) => r.id === params.get("stan")) ? params.get("stan")! : "";
  const [now, setNow] = useState(() => Date.parse(p.now));
  useEffect(() => { setNow(Date.now()); const t = setInterval(() => setNow(Date.now()), 30_000); return () => clearInterval(t); }, []);
  const set = (k: string, v: string) => { const q = new URLSearchParams(location.search); if (v) q.set(k, v); else q.delete(k); history.replaceState(null, "", path + (q.size ? `?${q}` : "")); };
  const resources = pick ? p.resources.filter((r) => r.id === pick) : p.resources;
  const visits = pick ? p.visits.filter((x) => x.resourceId === pick) : p.visits;
  const offs = pick ? p.offs.filter((x) => !x.resourceId || x.resourceId === pick) : p.offs;
  return (
    <div className="dc" data-view={view}>
      <div className="dc-bar">
        {p.resources.length > 1 && <label className="dc-filter"><span>{p.label}</span><select value={pick} onChange={(e) => set("stan", e.target.value)}><option value="">wszystkie</option>{p.resources.map((r) => <option key={r.id} value={r.id}>{r.name}</option>)}</select></label>}
        <div className="dc-switch" role="group" aria-label="Widok">
          <button className="is-grid" aria-pressed={view === "auto" ? undefined : view === "siatka"} onClick={() => set("widok", "siatka")}>Siatka</button>
          <button className="is-list" aria-pressed={view === "auto" ? undefined : view === "lista"} onClick={() => set("widok", "lista")}>Lista</button>
        </div>
        <ul className="dc-key" aria-label="Kolory"><li className="ok">opłacone</li><li className="sky">płatność na miejscu</li><li className="warn">czeka na wpłatę online</li><li className="bad">nie przyszedł</li><li className="off">przerwa, serwis</li></ul>
        <Link className="dc-print" href={`/panel/wydruk?dzien=${p.day}`}><Icon name="print" size={18} /> Drukuj</Link>
      </div>
      <Grid {...p} resources={resources} visits={visits} offs={offs} now={now} />
      <div className="dc-list"><DayList visits={visits} offs={offs} tz={p.tz} now={now} day={p.day} fold={p.isToday} empty={p.closed ? "Ten dzień jest zamknięty." : "Brak rezerwacji tego dnia."} /></div>
    </div>
  );
}

function Grid({ day, isToday, tz, from, to, openFrom, openTo, closed, now, step, resources, visits, offs }: Omit<Props, "now"> & { now: number }) {
  const u = usePanelUrl();
  const box = useRef<HTMLDivElement>(null);
  const a = Date.parse(from), z = Date.parse(to), total = (z - a) / MIN;
  // krótkie wizyty (np. 10 minut) muszą zmieścić jedną linię tekstu
  const shortest = Math.min(60, ...visits.map((x) => (Date.parse(x.end) - Date.parse(x.start)) / MIN));
  const px = Math.min(2.2, Math.max(1.35, 22 / shortest));
  const y = (iso: string | number) => Math.max(0, Math.min(total, ((typeof iso === "number" ? iso : Date.parse(iso)) - a) / MIN)) * px;
  const rows = useMemo(() => Array.from({ length: Math.ceil(total / 30) }, (_, i) => { const t = a + i * 30 * MIN; return { t, label: fmtTime(new Date(t), tz) }; }), [a, total, tz]);
  const [cur, setCur] = useState({ c: 0, r: 0 });
  const [shown, setShown] = useState(false); // na telefonie siatka jest ukryta, dopóki ktoś jej nie wybierze
  useEffect(() => { const el = box.current; if (!el) return; const o = new ResizeObserver(() => setShown(el.clientHeight > 0)); o.observe(el); return () => o.disconnect(); }, []);
  const head = 44;

  // Na starcie widać bieżącą godzinę; przy innym dniu pierwszą rezerwację. Późniejsze odświeżenia nie ruszają przewinięcia.
  useEffect(() => {
    const el = box.current;
    if (!el || !shown) return;
    const sel = u.id && visits.find((x) => x.id === u.id);
    const goal = sel ? Date.parse(sel.start) : isToday ? Date.now() : visits.length ? Date.parse(visits[0].start) : a;
    el.scrollTop = Math.max(0, y(goal) - (sel || isToday ? 150 : 20));
    if (sel) { const col = el.querySelector<HTMLElement>(`[data-col="${sel.resourceId}"]`); if (col) el.scrollLeft = Math.max(0, col.offsetLeft - 80); }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [day, shown]);

  function add(e: React.MouseEvent<HTMLButtonElement>, res: string, t: number) {
    // mysz: godzina z dokładnością do kroku siatki firmy; klawiatura: początek pola
    const off = e.detail === 0 ? 0 : Math.floor(e.nativeEvent.offsetY / px / step) * step;
    openNew({ time: fmtTime(new Date(t + Math.max(0, Math.min(30 - Math.min(30, step), off)) * MIN), tz), resourceId: res });
  }
  function keys(e: React.KeyboardEvent) {
    const d = { ArrowUp: [0, -1], ArrowDown: [0, 1], ArrowLeft: [-1, 0], ArrowRight: [1, 0] }[e.key];
    if (!d) return;
    e.preventDefault();
    const c = Math.max(0, Math.min(resources.length - 1, cur.c + d[0])), r = Math.max(0, Math.min(rows.length - 1, cur.r + d[1]));
    setCur({ c, r });
    box.current?.querySelector<HTMLElement>(`[data-cell="${c}:${r}"]`)?.focus();
  }
  return (
    <div className="dc-grid" ref={box} style={{ "--cols": resources.length, "--h": `${total * px}px` } as CSSProperties}>
      <div className="dc-head corner" style={{ height: head }} />
      {resources.map((r) => <div key={r.id} className="dc-head" style={{ height: head }}><span>{r.name}</span>{r.service && <small>serwis</small>}</div>)}
      <div className="dc-hours">{rows.map((h) => h.label.endsWith("00") && <span key={h.t} style={{ top: y(h.t) }}>{h.label}</span>)}{isToday && now > a && now < z && <b style={{ top: y(now) }}>{fmtTime(new Date(now), tz)}</b>}</div>
      {resources.map((r, c) => (
        <div key={r.id} className="dc-col" data-col={r.id} onKeyDown={(e) => (e.target as HTMLElement).dataset.cell && keys(e)}>
          {rows.map((h, i) => {
            const dead = closed || !!r.service || h.t + 30 * MIN <= Date.parse(openFrom) || h.t >= Date.parse(openTo);
            const at = `${r.id}@${h.label}`;
            return dead ? <div key={h.t} className="dc-cell dead" style={{ top: y(h.t), height: 30 * px }} />
              : <button key={h.t} className={`dc-cell${h.label.endsWith("30") ? " half" : ""}${u.isNew && u.resourceId === r.id && u.time && u.time >= h.label && (!rows[i + 1] || u.time < rows[i + 1].label) ? " is-on" : ""}`} data-cell={`${c}:${i}`} data-open={at} tabIndex={cur.c === c && cur.r === i ? 0 : -1} style={{ top: y(h.t), height: 30 * px }} aria-label={`Dodaj rezerwację: ${r.name}, ${h.label}`} onFocus={() => setCur({ c, r: i })} onClick={(e) => add(e, r.id, h.t)}><Icon name="plus" size={16} /></button>;
          })}
          {isToday && now > a && now < z && <div className="dc-now" style={{ top: y(now) }} />}
          {r.service && <div className="dc-off all" style={{ top: 0, height: total * px }}><span>W serwisie: {r.service}</span></div>}
          {offs.filter((x) => !x.resourceId || x.resourceId === r.id).map((x) => <div key={x.id} className="dc-off" title={x.label} style={{ top: y(x.start), height: Math.max(20, y(x.end) - y(x.start)) }}><span>{x.label}</span></div>)}
          {visits.filter((x) => x.resourceId === r.id && x.status !== "CANCELLED").map((x) => {
            const top = y(x.start), h = Math.max(20, y(x.end) - top - 1), rest = y(x.blockEnd) - top - h - 1;
            const v = visitTag(x, now), m = payTag(x), owe = due(x);
            const tone = x.status === "NO_SHOW" ? "bad" : x.status === "PENDING" ? "warn" : x.paid || x.price + x.priceAdjust <= 0 ? "ok" : "sky";
            return [
              rest > 5 && <i key={x.id + "p"} className="dc-rest" title="Przerwa po wizycie" style={{ top: top + h, height: rest }} />,
              <OpenBooking key={x.id} id={x.id} className={`dc-ev ${tone}${h < 38 ? " one" : ""}${x.arrived ? " in" : ""}`} style={{ top, height: h }} label={`${fmtTime(new Date(x.start), tz)}, ${x.name}, ${r.name}, ${x.service}. ${v.text}. ${m?.text ?? ""}`} title={`${x.name} · ${v.text}${m ? ` · ${m.text}` : ""}`}>
                <b><span>{fmtTime(new Date(x.start), tz)}</span> {x.name}</b>
                {h >= 38 && <small>{x.service}</small>}
                {h >= 56 && <small>{x.status === "NO_SHOW" ? v.text : [x.arrived ? v.text : "", m?.text].filter(Boolean).join(" · ")}</small>}
                {h < 56 && (x.arrived ? <em aria-hidden>✓{owe ? " zł" : ""}</em> : owe ? <em aria-hidden>zł</em> : null)}
              </OpenBooking>,
            ];
          })}
        </div>
      ))}
    </div>
  );
}
