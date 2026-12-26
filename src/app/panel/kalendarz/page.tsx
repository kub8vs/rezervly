import { DayCalendar } from "@/components/panel/DayCalendar";
import { toVisit } from "@/components/panel/visits";
import { requireUser } from "@/lib/auth";
import { dayPlan } from "@/lib/closures";
import { prisma } from "@/lib/db";
import { dayBookings } from "@/lib/panelData";
import { inService } from "@/lib/slots";
import { addDays, at, MIN, today } from "@/lib/time";

export default async function Page(props: { searchParams: Promise<{ dzien?: string }> }) {
  const searchParams = await props.searchParams;
  const u = await requireUser("bookings");
  const b = u.business;
  const tz = b.timezone;
  const t = today(tz);
  const day = /^\d{4}-\d{2}-\d{2}$/.test(searchParams.dzien ?? "") ? searchParams.dzien! : t;
  const [plan, resources, list, blocks] = await Promise.all([
    dayPlan(b, day),
    prisma.resource.findMany({ where: { businessId: b.id, active: true }, orderBy: { sort: "asc" } }),
    dayBookings(b.id, tz, day),
    prisma.resourceBlock.findMany({ where: { businessId: b.id, start: { lt: at(addDays(day, 1), "00:00", tz) }, end: { gt: at(day, "00:00", tz) } }, include: { resource: true } }),
  ]);
  const open = at(day, plan.open ?? "08:00", tz), close = at(day, plan.close ?? "22:00", tz);
  // Gdy godziny otwarcia zmieniono po zapisaniu rezerwacji, siatka rozciąga się tak, żeby żadna nie zniknęła.
  const live = list.filter((x) => x.status !== "CANCELLED");
  const half = 30 * MIN;
  const from = Math.floor(Math.min(+open, ...live.map((x) => +x.start)) / half) * half;
  const to = Math.ceil(Math.max(+close, ...live.map((x) => +x.end)) / half) * half;
  const iso = (d: Date | number) => new Date(d).toISOString();
  // stanowisko wyłączone z oferty, ale z rezerwacją tego dnia, też musi być widoczne
  const extra = [...new Map(live.filter((x) => !resources.some((r) => r.id === x.resourceId)).map((x) => [x.resourceId, x.resource])).values()];
  return (
    <>
      {plan.closed && <p className="pn-note">Ten dzień jest zamknięty{plan.note ? `: ${plan.note}` : ""}.</p>}
      {plan.message && <p className="pn-note">Komunikat dla klientów: „{plan.message}”</p>}
      <DayCalendar
        key={day} day={day} isToday={day === t} tz={tz} from={iso(from)} to={iso(to)} openFrom={iso(open)} openTo={iso(close)} closed={plan.closed} now={iso(Date.now())} step={b.slotStepMin} label={b.resourceLabel}
        resources={[...resources, ...extra].map((r) => ({ id: r.id, name: r.name, service: day === t ? (inService(r) ? r.serviceNote : null) : inService(r, open) ? r.serviceNote : null }))}
        visits={list.map(toVisit)}
        offs={[
          ...plan.breaks.map((x, i) => ({ id: `p${i}`, resourceId: null, resource: null, start: iso(at(day, x.from, tz)), end: iso(at(day, x.to, tz)), label: x.note ? (/^przerwa/i.test(x.note) ? x.note : `Przerwa: ${x.note}`) : "Przerwa" })),
          ...blocks.map((x) => ({ id: x.id, resourceId: x.resourceId, resource: x.resource?.name ?? null, start: iso(Math.max(+x.start, from)), end: iso(Math.min(+x.end, to)), label: `Blokada${x.note ? `: ${x.note}` : ""}` })),
        ]}
      />
    </>
  );
}
