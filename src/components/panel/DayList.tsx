"use client";

import { fmtTime } from "@/lib/time";
import { VisitRow } from "./VisitRow";
import { parties, type Party, type Visit } from "./visits";

/** Czas wyłączony z rezerwacji: przerwa albo blokada (resourceId = null oznacza wszystkie stanowiska). */
export type Off = { id: string; resourceId: string | null; resource: string | null; start: string; end: string; label: string };

/** Dzień jako lista godzin. Grupa to jeden wiersz. */
export function DayList({ visits, offs = [], tz, now, day, empty, readOnly, fold }: { visits: Visit[]; offs?: Off[]; tz: string; now: number; day: string; empty: string; readOnly?: boolean; fold?: boolean }) {
  const rows: ({ t: string; p: Party } | { t: string; o: Off })[] = [...parties(visits).map((p) => ({ t: p.start, p })), ...offs.map((o) => ({ t: o.start, o }))].sort((a, b) => a.t.localeCompare(b.t));
  if (!rows.length) return <p className="mute dl-empty">{empty}</p>;
  // dziś: to, co minęło, chowa się pod jednym przyciskiem, żeby lista zaczynała się od teraz
  const old = fold ? rows.filter((r) => Date.parse("p" in r ? r.p.end : r.o.end) <= now) : [];
  const hours = new Map<string, typeof rows>();
  for (const r of rows.filter((x) => !old.includes(x))) { const h = fmtTime(new Date(r.t), tz).slice(0, 2) + ":00"; hours.set(h, [...(hours.get(h) ?? []), r]); }
  const item = (r: (typeof rows)[number]) => "p" in r ? <li key={r.p.id + day}><VisitRow p={r.p} tz={tz} now={now} readOnly={readOnly} /></li>
    : <li key={r.o.id} className="dl-off"><strong>{fmtTime(new Date(r.o.start), tz)}–{fmtTime(new Date(r.o.end), tz)}</strong> {r.o.label}{r.o.resource ? `, ${r.o.resource}` : ""}</li>;
  return (
    <div className="dl">
      {old.length > 0 && <details className="dl-old"><summary>Wcześniej dzisiaj ({old.length})</summary><ul>{old.map(item)}</ul></details>}
      {hours.size === 0 && <p className="mute dl-empty">Na dziś to już wszyscy.</p>}
      {[...hours].map(([h, list]) => (
        <section key={h} className="dl-hour" aria-label={`Godzina ${h}`}>
          <h2>{h}</h2>
          <ul>{list.map(item)}</ul>
        </section>
      ))}
    </div>
  );
}
