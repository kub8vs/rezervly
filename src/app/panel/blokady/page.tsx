import { BlockForm, BlockDelete } from "@/components/Blocks";
import { Closures } from "@/components/Closures";
import { requireUser } from "@/lib/auth";
import { prisma } from "@/lib/db";
import { fmtDay, fmtTime, today } from "@/lib/time";

export default async function Page() {
  const u = await requireUser("blocks");
  const b = u.business;
  const [blocks, resources, closures] = await Promise.all([
    prisma.resourceBlock.findMany({ where: { businessId: b.id, end: { gt: new Date() } }, include: { resource: true }, orderBy: { start: "asc" } }),
    prisma.resource.findMany({ where: { businessId: b.id, active: true }, orderBy: { sort: "asc" }, select: { id: true, name: true } }),
    prisma.closure.findMany({ where: { businessId: b.id, date: { gte: today(b.timezone) } }, orderBy: { date: "asc" } }),
  ]);
  return (
    <div style={{ maxWidth: 820 }}>
      <h1 className="page">Blokady</h1>
      <p className="lead">Zablokuj godziny (event, serwis, impreza zamknięta) albo cały dzień. Klienci nie zarezerwują tego czasu. Rezerwacje, które już są, zostają.</p>
      <BlockForm resources={resources} label={b.resourceLabel} today={today(b.timezone)} />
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
      <section className="sec"><h2>Dni wolne i urlopy</h2><p className="mute">Cały dzień zamknięty.</p><Closures initial={closures.map((c) => ({ date: c.date, note: c.note }))} /></section>
    </div>
  );
}
