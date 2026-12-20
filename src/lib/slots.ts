import type { Business, Resource, Service } from "@prisma/client";
import { prisma } from "./db";
import type { Hours } from "./templates";
import { addDays, at, dowOf, MIN, today, zoned } from "./time";

/** Statusy, które zajmują termin (PENDING = czeka na płatność, trzyma termin przez holdMin). */
export const ACTIVE = ["PENDING", "CONFIRMED", "PAID", "COMPLETED", "NO_SHOW"];

/** Przerwa po usłudze (np. 2Real: po 15 min jazdy 5 min, po 60 min 10 min). Bez ustawienia: przerwa firmy. */
export const breakFor = (b: Pick<Business, "bufferMin">, s: Pick<Service, "breakAfterMin">) => s.breakAfterMin ?? b.bufferMin;

export function dayWindow(b: Business, dateStr: string) {
  const h = (b.hours as Hours)[dowOf(dateStr)];
  if (!h) return null;
  return { open: at(dateStr, h.open, b.timezone), close: at(dateStr, h.close, b.timezone) };
}

/** Dni do wyboru w kalendarzu klienta (z informacją, czy w ogóle otwarte). */
export async function bookableDays(b: Business, count = 21) {
  const start = today(b.timezone);
  const closures = new Set((await prisma.closure.findMany({ where: { businessId: b.id }, select: { date: true } })).map((c) => c.date));
  const out: { date: string; open: boolean }[] = [];
  for (let i = 0; i < Math.min(count, b.maxDaysAhead + 1); i++) {
    const date = addDays(start, i);
    out.push({ date, open: !!dayWindow(b, date) && !closures.has(date) });
  }
  return out;
}

export type Slot = { start: string; time: string; free: string[] };

/** Wolne godziny dnia: godziny otwarcia − dni wolne − blokady − zajęte terminy (z przerwami). */
export async function daySlots(b: Business, resources: Resource[], service: Service, dateStr: string, now = new Date(), ignoreLead = false): Promise<Slot[]> {
  const win = dayWindow(b, dateStr);
  if (!win) return [];
  const first = today(b.timezone);
  if (!ignoreLead && (dateStr < first || dateStr > addDays(first, b.maxDaysAhead))) return [];
  if (await prisma.closure.findFirst({ where: { businessId: b.id, date: dateStr } })) return [];
  const ids = resources.filter((r) => r.active).map((r) => r.id);
  if (!ids.length) return [];

  const [existing, blocks] = await Promise.all([
    prisma.booking.findMany({
      where: { resourceId: { in: ids }, status: { in: ACTIVE }, start: { lt: win.close }, blockEnd: { gt: win.open }, OR: [{ status: { not: "PENDING" } }, { holdExpiresAt: { gt: now } }] },
      select: { resourceId: true, start: true, blockEnd: true },
    }),
    prisma.resourceBlock.findMany({ where: { businessId: b.id, start: { lt: win.close }, end: { gt: win.open } }, select: { resourceId: true, start: true, end: true } }),
  ]);

  const dur = service.durationMin * MIN;
  const pad = breakFor(b, service) * MIN;
  const earliest = ignoreLead ? 0 : now.getTime() + b.minLeadMin * MIN;
  const out: Slot[] = [];
  for (let t = win.open.getTime(); t + dur <= win.close.getTime(); t += b.slotStepMin * MIN) {
    if (t < earliest) continue;
    const s = t;
    const e = t + dur + pad;
    const free = ids.filter(
      (rid) =>
        !existing.some((x) => x.resourceId === rid && x.start.getTime() < e && x.blockEnd.getTime() > s) &&
        !blocks.some((x) => (x.resourceId === null || x.resourceId === rid) && x.start.getTime() < t + dur && x.end.getTime() > s),
    );
    if (free.length) out.push({ start: new Date(t).toISOString(), time: zoned(new Date(t), b.timezone).timeStr, free });
  }
  return out;
}

/** Czy start jest poprawny: w godzinach, w siatce, z wyprzedzeniem, w zakresie dni. */
export function validStart(b: Business, service: Service, start: Date, now = new Date(), ignoreLead = false) {
  const { dateStr } = zoned(start, b.timezone);
  const win = dayWindow(b, dateStr);
  if (!win) return false;
  if (start < win.open || start.getTime() + service.durationMin * MIN > win.close.getTime()) return false;
  if ((start.getTime() - win.open.getTime()) % (b.slotStepMin * MIN) !== 0) return false;
  if (ignoreLead) return true;
  if (start.getTime() < now.getTime() + b.minLeadMin * MIN) return false;
  return dateStr <= addDays(today(b.timezone), b.maxDaysAhead);
}
