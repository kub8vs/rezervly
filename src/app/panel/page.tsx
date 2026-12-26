import Link from "next/link";
import { AddBooking } from "@/components/AddBooking";
import { requireUser } from "@/lib/auth";
import { can } from "@/lib/roles";
import { prisma } from "@/lib/db";
import { dayBookings, stats } from "@/lib/panelData";
import { addDays, fmtDay, fmtTime, today, zl, cap } from "@/lib/time";

function state(x: { status: string; checkedInAt: Date | null; start: Date; end: Date }, now: Date) {
  if (x.status === "CANCELLED") return { cls: "", label: "Odwołana" };
  if (x.checkedInAt) return x.start <= now && x.end > now ? { cls: "now", label: "Trwa teraz" } : { cls: "in", label: "Przyszedł ✓" };
  if (x.status === "NO_SHOW") return { cls: "no", label: "Nie przyszedł" };
  if (x.status === "PENDING") return { cls: "wait", label: "Czeka na płatność" };
  return { cls: "", label: x.status === "PAID" ? "Opłacone" : "Potwierdzona" };
}

export default async function Page(props: { searchParams: Promise<{ dzien?: string }> }) {
  const searchParams = await props.searchParams;
  const u = await requireUser("today");
  const mine = u.role === "STAFF" ? u.resourceId ?? "-" : null;
  const act = can(u.role, "book");
  const b = u.business;
  const tz = b.timezone;
  const t = today(tz);
  const day = /^\d{4}-\d{2}-\d{2}$/.test(searchParams.dzien ?? "") ? searchParams.dzien! : t;
  const [list, s, services, resources] = await Promise.all([
    dayBookings(b.id, tz, day, mine),
    stats(b.id, tz),
    prisma.service.findMany({ where: { businessId: b.id, active: true }, orderBy: { sort: "asc" }, select: { id: true, name: true } }),
    prisma.resource.findMany({ where: { businessId: b.id, active: true }, orderBy: { sort: "asc" }, select: { id: true, name: true } }),
  ]);
  const dayDate = new Date(day + "T12:00:00Z");
  const now = new Date();
  const allRes = await prisma.resource.findMany({ where: { businessId: b.id, active: true }, orderBy: { sort: "asc" } });
  const cols = mine ? allRes.filter((r) => r.id === mine) : allRes;
  const soon = day === t ? list.filter((x) => ["CONFIRMED", "PAID"].includes(x.status) && !x.checkedInAt && x.start.getTime() - now.getTime() < 30 * 60_000 && x.end > now) : [];

  return (
    <>
      {u.role !== "OWNER" ? null : !b.setupDone ? (
        <div className="band"><div><strong style={{ fontSize: 20 }}>Dokończ ustawienia: 4 krótkie kroki.</strong><p>Godziny, usługi, stanowiska, dane firmy. Około 3 minut.</p></div><Link className="btn" href="/panel/start">Ustaw teraz →</Link></div>
      ) : !b.connectedHost ? (
        <div className="band"><div><strong style={{ fontSize: 20 }}>Ostatni krok: podłącz rezerwacje do swojej strony.</strong><p>Jedna linijka do wklejenia. Pokażemy dokładnie gdzie.</p></div><Link className="btn" href="/panel/podlacz">Podłącz →</Link></div>
      ) : null}

      <p className="eyebrow">{day === t ? "Dziś" : "Dzień"}</p>
      <h1 style={{ fontSize: "clamp(36px,6vw,56px)" }}>{cap(fmtDay(dayDate, "UTC"))}</h1>

      {u.role !== "STAFF" && <div className="stats">
        <div><b>{s.todayN}</b><span>wizyt dziś</span></div>
        <div><b>{s.weekN}</b><span>wizyt w tym tygodniu</span></div>
        <div><b>{zl(s.weekValue)}</b><span>wartość tygodnia</span></div>
        <div><b>{s.online30}</b><span>rezerwacji online (30 dni)</span></div>
      </div>}

      <div className="daynav" style={{ marginBottom: 20 }}>
        <Link className="btn ghost small" href={`/panel?dzien=${addDays(day, -1)}`} style={{ marginTop: u.role === "STAFF" ? 24 : 0 }}>← Poprzedni</Link>
        {day !== t && <Link className="btn ghost small" href="/panel">Dziś</Link>}
        <Link className="btn ghost small" href={`/panel?dzien=${addDays(day, 1)}`}>Następny →</Link>
      </div>

      {u.role !== "STAFF" && (
        <form className="search" action="/panel/rezerwacje">
          <input className="input" name="q" placeholder="Szukaj: kod, nazwisko albo telefon klienta" autoComplete="off" />
          <button className="btn">Szukaj</button>
        </form>
      )}

      {soon.length > 0 && (
        <section style={{ marginBottom: 24 }}>
          <p className="eyebrow">Za chwilę przyjdą</p>
          <div className="acts" style={{ marginTop: 8 }}>
            {soon.map((x) => <Link key={x.id} className="bcard" style={{ marginBottom: 0, minWidth: 200 }} href={`/panel/rezerwacje/${x.id}`}><span className="mute">{fmtTime(x.start, tz)} · {x.resource.name}</span><b>{x.name}</b><span className="mute">{x.code}</span></Link>)}
          </div>
        </section>
      )}

      {list.length === 0 ? (
        <p className="mute" style={{ padding: "28px 0", borderTop: "1px solid var(--line)" }}>Brak rezerwacji tego dnia.</p>
      ) : (
        <>
          <p className="mute" style={{ fontSize: 14, margin: "0 0 10px" }}>{list.filter((x) => x.checkedInAt).length} przyjętych · {list.filter((x) => ["CONFIRMED", "PAID"].includes(x.status) && !x.checkedInAt).length} czeka · {list.filter((x) => x.status === "NO_SHOW").length} nie przyszło · {list.filter((x) => x.status === "PENDING").length} czeka na płatność</p>
          <div className="board" style={{ ["--cols" as string]: cols.length }}>
            {cols.map((r) => {
              const mine = list.filter((x) => x.resourceId === r.id);
              return (
                <div key={r.id} className="board-col">
                  <h3>{r.name}<span className="mute">{mine.filter((x) => x.status !== "CANCELLED").length}</span></h3>
                  {r.serviceNote && <p className="pill bad" style={{ marginBottom: 8 }}>Serwis: {r.serviceNote}</p>}
                  {mine.length === 0 && <p className="mute" style={{ fontSize: 13, margin: 4 }}>Wolne</p>}
                  {mine.map((x) => {
                    const st = state(x, now);
                    return (
                      <Link key={x.id} href={`/panel/rezerwacje/${x.id}`} className={`bcard ${st.cls} ${x.status}`}>
                        <span className="mute">{fmtTime(x.start, tz)}–{fmtTime(x.end, tz)} · {x.service.name}</span>
                        <b>{x.name}</b>
                        <span className="mute" style={{ fontSize: 13 }}>{st.label}{x.groupId ? " · grupa" : ""}{x.source === "PANEL" ? " · telefon" : ""}{x.price + x.priceAdjust > 0 && !x.paidAt ? ` · do zapłaty ${zl(x.price + x.priceAdjust)}` : ""}</span>
                        {x.note && <span style={{ display: "block", fontSize: 13 }}>„{x.note}”</span>}
                      </Link>
                    );
                  })}
                </div>
              );
            })}
          </div>
        </>
      )}

      {act && <div className="sec">
        <AddBooking slug={b.slug} services={services} resources={resources} date={day} label={b.resourceLabel} />
      </div>}
    </>
  );
}
