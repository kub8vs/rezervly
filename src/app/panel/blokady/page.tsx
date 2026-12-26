import { BlockForm, BlockDelete } from "@/components/Blocks";
import { Closures } from "@/components/Closures";
import { ServiceToggle } from "@/components/ServiceToggle";
import { inService } from "@/lib/slots";
import { requireUser } from "@/lib/auth";
import { prisma } from "@/lib/db";
import { fmtDay, fmtTime, today } from "@/lib/time";

export default async function Page() {
  const u = await requireUser("blocks");
  const b = u.business;
  const [blocks, resources, closures] = await Promise.all([
    prisma.resourceBlock.findMany({ where: { businessId: b.id, end: { gt: new Date() } }, include: { resource: true }, orderBy: { start: "asc" } }),
    prisma.resource.findMany({ where: { businessId: b.id, active: true }, orderBy: { sort: "asc" } }),
    prisma.closure.findMany({ where: { businessId: b.id, OR: [{ dateTo: { gte: today(b.timezone) } }, { dateTo: null, date: { gte: today(b.timezone) } }] }, orderBy: { date: "asc" } }),
  ]);
  return (
    <div style={{ maxWidth: 820 }}>
      <h1 className="page">Blokady</h1>
      <p className="lead">Zablokuj godziny (event, impreza zamknięta), wyłącz stanowisko na serwis albo zmień godziny w wybrane dni. Klienci nie zarezerwują tego czasu. Rezerwacje, które już są, zostają.</p>
      <BlockForm resources={resources.map((r) => ({ id: r.id, name: r.name }))} label={b.resourceLabel} today={today(b.timezone)} />
      <section className="sec">
        <h2>Zaplanowane blokady</h2>
        {blocks.length === 0 ? <p className="mute">Brak.</p> : (
          <div className="rows" style={{ marginTop: 12 }}>
            {blocks.map((x) => (
              <div className="row" key={x.id}>
                <div className="grow">
                  <strong style={{ textTransform: "capitalize" }}>{fmtDay(x.start, b.timezone, { weekday: "short", day: "numeric", month: "short" })}, {fmtTime(x.start, b.timezone)}–{fmtTime(x.end, b.timezone)}</strong>
                  <div className="mute" style={{ fontSize: 14 }}>{x.resource?.name ?? `Wszystkie (${b.resourceLabel.toLowerCase()})`}{x.note ? ` · ${x.note}` : ""}</div>
                </div>
                <BlockDelete id={x.id} />
              </div>
            ))}
          </div>
        )}
      </section>
      <section className="sec">
        <h2>Serwis: {b.resourceLabel.toLowerCase()} wyłączone</h2>
        <p className="mute">Awaria albo przegląd. Klienci nie zarezerwują tego stanowiska, dopóki nie włączysz go z powrotem (albo do podanej daty).</p>
        <ServiceToggle resources={resources.map((r) => ({ id: r.id, name: r.name, note: r.serviceNote, until: r.serviceUntil?.toISOString() ?? null, on: inService(r) }))} />
      </section>
      <section className="sec"><h2>Zamknięcia i zmiany godzin</h2><p className="mute">Urlop, święta, krótszy dzień albo przerwa w ciągu dnia. Też na zakres dat i wybrane dni tygodnia.</p><Closures initial={closures.map((c) => ({ id: c.id, kind: c.kind, date: c.date, dateTo: c.dateTo, weekdays: c.weekdays, open: c.open, close: c.close, note: c.note, message: c.message }))} /></section>
    </div>
  );
}
