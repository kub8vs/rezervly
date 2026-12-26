import type { Business, Resource, Service } from "@prisma/client";
import { loadRules, planFor, windowOf, type DayPlan } from "./closures";
import { prisma } from "./db";
import { addDays, MIN, today, zoned } from "./time";

/** Statusy, które zajmują termin (PENDING = czeka na płatność, trzyma termin przez holdMin). */
export const ACTIVE = ["PENDING", "CONFIRMED", "PAID", "COMPLETED", "NO_SHOW"];

/** Przerwa po usłudze (np. 2Real: po 15 min jazdy 5 min, po 60 min 10 min). Bez ustawienia: przerwa firmy. */
export const breakFor = (b: Pick<Business, "bufferMin">, s: Pick<Service, "breakAfterMin">) => s.breakAfterMin ?? b.bufferMin;

/** Stanowisko w serwisie (wyłączone z rezerwacji do serviceUntil albo do odwołania). */
export const inService = (r: Pick<Resource, "serviceNote" | "serviceUntil">, at = new Date()) => !!r.serviceNote && (!r.serviceUntil || r.serviceUntil > at);

/** Dni do wyboru w kalendarzu klienta (z godzinami i komunikatem z reguł dnia). */
export async function bookableDays(b: Business, count = 21) {
  const start = today(b.timezone);
  const rules = await loadRules(b.id, addDays(start, -400));
  const out: (DayPlan & { open_: boolean })[] = [];
  for (let i = 0; i < Math.min(count, b.maxDaysAhead + 1); i++) {
    const p = planFor(b, rules, addDays(start, i));
    out.push({ ...p, open_: !p.closed });
  }
  return out.map(({ open_, ...p }) => ({ date: p.date, open: open_, openTime: p.open, closeTime: p.close, breaks: p.breaks, note: p.message }));
}

export type Slot = { start: string; time: string; free: string[] };

/** Wolne godziny dnia: godziny (z regułami) − przerwy − blokady − serwis − zajęte terminy (z przerwami po usłudze). */
export async function daySlots(b: Business, resources: Resource[], service: Service, dateStr: string, now = new Date(), ignoreLead = false, need = 1): Promise<Slot[]> {
  const first = today(b.timezone);
  if (!ignoreLead && (dateStr < first || dateStr > addDays(first, b.maxDaysAhead))) return [];
  const win = windowOf(b, planFor(b, await loadRules(b.id, addDays(dateStr, -400)), dateStr));
  if (!win) return [];
  const ids = resources.filter((r) => r.active && !inService(r, win.open)).map((r) => r.id);
  if (ids.length < need) return [];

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
    if (win.breaks.some((x) => x.start.getTime() < t + dur && x.end.getTime() > t)) continue;
    const s = t;
    const e = t + dur + pad;
    const free = ids.filter(
      (rid) =>
        !existing.some((x) => x.resourceId === rid && x.start.getTime() < e && x.blockEnd.getTime() > s) &&
        !blocks.some((x) => (x.resourceId === null || x.resourceId === rid) && x.start.getTime() < t + dur && x.end.getTime() > s),
    );
    if (free.length >= need) out.push({ start: new Date(t).toISOString(), time: zoned(new Date(t), b.timezone).timeStr, free });
  }
  return out;
}

/** Czy start jest poprawny: w godzinach (z regułami dnia), poza przerwą, w siatce, z wyprzedzeniem, w zakresie dni. */
export async function validStart(b: Business, service: Pick<Service, "durationMin">, start: Date, now = new Date(), ignoreLead = false) {
  const { dateStr } = zoned(start, b.timezone);
  const win = windowOf(b, planFor(b, await loadRules(b.id, addDays(dateStr, -400)), dateStr));
  if (!win) return false;
  const end = start.getTime() + service.durationMin * MIN;
  if (start < win.open || end > win.close.getTime()) return false;
  if (win.breaks.some((x) => x.start.getTime() < end && x.end > start)) return false;
  if ((start.getTime() - win.open.getTime()) % (b.slotStepMin * MIN) !== 0 && !ignoreLead) return false;
  if (ignoreLead) return true;
  if (start.getTime() < now.getTime() + b.minLeadMin * MIN) return false;
  return dateStr <= addDays(today(b.timezone), b.maxDaysAhead);
}
