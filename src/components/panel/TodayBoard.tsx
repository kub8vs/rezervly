"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { addDays } from "@/lib/time";
import { DayList } from "./DayList";
import { VisitRow } from "./VisitRow";
import { gone, LIVE, parties, type Party, type Visit } from "./visits";

/** Recepcja na dziś w trzech odpowiedziach: kto jest teraz, kto przychodzi następny, co wymaga reakcji. */
export function TodayBoard({ visits, tz, now: first, day, cases, off }: { visits: Visit[]; tz: string; now: number; day: string; cases: number; off: { id: string; name: string; note: string }[] }) {
  const [now, setNow] = useState(first);
  const [more, setMore] = useState(false);
  useEffect(() => { setNow(Date.now()); const t = setInterval(() => setNow(Date.now()), 30_000); return () => clearInterval(t); }, []);
  const list = parties(visits).filter((p) => !gone(p.status));
  const start = (p: Party) => Date.parse(p.start), end = (p: Party) => Date.parse(p.end);
  const waits = (p: Party) => p.all.some((x) => LIVE.includes(x.status) && x.status !== "PENDING" && !x.arrived);
  const here = list.filter((p) => p.status !== "NO_SHOW" && !waits(p) && p.arrived && end(p) > now);
  const late = list.filter((p) => waits(p) && start(p) <= now);
  const owes = list.filter((p) => !waits(p) && p.due > 0 && !here.includes(p));
  const pending = list.filter((p) => p.status === "PENDING");
  const next = list.filter((p) => waits(p) && start(p) > now);
  const shown = more ? next : next.slice(0, 6);
  const todo = late.length + owes.length + pending.length + (cases ? 1 : 0);
  const rows = (l: Party[]) => <ul>{l.map((p) => <li key={p.id}><VisitRow p={p} tz={tz} now={now} act later={start(p) - now > 30 * 60_000} /></li>)}</ul>;
  return (
    <div className="td">
      <section className="td-now" aria-labelledby="td-1"><h2 id="td-1">Teraz <span>{here.length}</span></h2>
        {here.length ? rows(here) : <p className="mute">Nikogo nie ma na miejscu.</p>}</section>
      <section className="td-todo" aria-labelledby="td-3"><h2 id="td-3">Wymaga reakcji <span className={todo ? "hot" : ""}>{todo}</span></h2>
        {todo === 0 && <p className="mute">Wszystko załatwione.</p>}
        {late.length > 0 && <><h3>Powinni już być</h3>{rows(late)}</>}
        {owes.length > 0 && <><h3>Brakuje wpłaty</h3>{rows(owes)}</>}
        {pending.length > 0 && <><h3>Czekają na wpłatę online</h3>{rows(pending)}</>}
        {cases > 0 && <p className="td-link"><Link href="/panel/sprawy">Sprawy z pieniędzmi do zamknięcia: {cases}</Link></p>}
        {off.length > 0 && <p className="td-off">{off.map((r) => <Link key={r.id} href="/panel/blokady">{r.name} w serwisie{r.note ? `: ${r.note}` : ""}</Link>)}</p>}
      </section>
      <section className="td-next" aria-labelledby="td-2"><h2 id="td-2">Następni <span>{next.length}</span></h2>
        {next.length ? rows(shown) : <><p className="mute">Dziś nikt więcej nie jest zapisany.</p><p className="td-link"><Link className="btn ghost small" href={`/panel?dzien=${addDays(day, 1)}`}>Zobacz jutro</Link></p></>}
        {next.length > 6 && <button className="link td-more" onClick={() => setMore(!more)}>{more ? "Pokaż mniej" : `Pokaż wszystkich (${next.length})`}</button>}</section>
      <details className="td-all"><summary>Cały dzień ({list.length})</summary><DayList visits={visits} tz={tz} now={now} day={day} empty="Brak rezerwacji." /></details>
    </div>
  );
}
