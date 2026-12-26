// Jedyne dane, które asystent widzi: opublikowane informacje bieżącej firmy. Same odczyty.
// Nie ma tu klientów, rezerwacji ani ustawień: zapytania celowo nie wybierają takich pól.
import type { Business, Resource, Service } from "@prisma/client";
import { planFor, loadRules } from "../closures";
import { prisma } from "../db";
import { priceMap, quoteGroup, type GroupRule, type Promo } from "../pricing";
import { daySlots, inService } from "../slots";
import { addDays, today, zoned } from "../time";
import type { Faq, Wish } from "./parse";

export type Proposal = { serviceId: string; resourceIds: string[]; date: string; start: string; time: string; minutes: number; names: string[]; total: number };
export type Ctx = { b: Business; services: Service[]; resources: Resource[]; faq: Faq[]; kinds: string[]; now: Date; today: string; lateToday: boolean };

const isPair = (x: unknown): x is [string, string] => Array.isArray(x) && x.length === 2 && x.every((v) => typeof v === "string");
export function faqOf(raw: unknown): Faq[] {
  return (Array.isArray(raw) ? raw : []).filter((x) => x && isPair(x.q) && isPair(x.a)).slice(0, 80).map((x) => ({ q: x.q, a: x.a, k: typeof x.k === "string" ? x.k : undefined }));
}

export async function context(b: Business): Promise<Ctx> {
  const [services, resources] = await Promise.all([
    prisma.service.findMany({ where: { businessId: b.id, active: true }, orderBy: { durationMin: "asc" } }),
    prisma.resource.findMany({ where: { businessId: b.id, active: true }, orderBy: { sort: "asc" } }),
  ]);
  const kinds = [...new Set(resources.map((r) => r.name.toLowerCase().split(/[\s\d]/)[0]).filter((k) => k.length > 2))];
  const day = today(b.timezone), now = new Date();
  const plan = planFor(b, await loadRules(b.id, addDays(day, -400)), day);
  const lastEnd = zoned(new Date(now.getTime() + (b.minLeadMin + (services[0]?.durationMin ?? 0)) * 60_000), b.timezone);
  const lateToday = plan.closed || lastEnd.dateStr > day || lastEnd.timeStr > plan.close!;
  return { b, services, resources, faq: faqOf((b as { assistantFaq?: unknown }).assistantFaq), kinds, now, today: day, lateToday };
}

const kindOf = (r: Resource) => r.name.toLowerCase().split(/[\s\d]/)[0];
const forKids = (r: Resource) => /dziec|junior|kids/i.test(`${r.name} ${r.description ?? ""}`);
export const working = (c: Ctx) => c.resources.filter((r) => !inService(r, c.now));

/** Wolne terminy na jeden dzień: te same funkcje co kreator, ceny z tego samego kalkulatora. */
export async function freeOn(c: Ctx, w: Wish & { date: string; count: number }, service: Service, max = 3): Promise<Proposal[]> {
  const adult = c.resources.filter((r) => !forKids(r));
  // stanowisk dla dzieci nie proponujemy, dopóki ktoś nie wspomni o dziecku albo nie wybierze tej klasy
  const pool = w.kind ? c.resources.filter((r) => kindOf(r) === w.kind) : !w.child && adult.length ? adult : c.resources;
  const slots = (await daySlots(c.b, pool, service, w.date, c.now, false, w.count)).filter((s) => (!w.from || s.time >= w.from) && (!w.to || s.time < w.to));
  if (!slots.length) return [];
  // kilka propozycji rozłożonych po dniu, a przy podanej godzinie najbliższe tej godzinie
  const step = w.from ? 1 : Math.max(1, Math.floor(slots.length / max));
  const chosen = slots.filter((_, i) => i % step === 0).slice(0, max);
  const byId = new Map(pool.map((r) => [r.id, r]));
  return Promise.all(chosen.map(async (s) => {
    // gdy ktoś pisze o dziecku, stanowiska dziecięce są pierwsze
    const ids = [...s.free].sort((x, y) => (w.child ? Number(forKids(byId.get(y)!)) - Number(forKids(byId.get(x)!)) : 0)).slice(0, w.count);
    const q = await quoteGroup(c.b, service, ids, new Date(s.start));
    return { serviceId: service.id, resourceIds: ids, date: w.date, start: s.start, time: s.time, minutes: service.durationMin, names: ids.map((id) => byId.get(id)!.name), total: q.total };
  }));
}

/** Najbliższe dni z wolnym terminem dla tej samej liczby stanowisk. */
export async function nextFree(c: Ctx, w: Wish & { date: string; count: number }, service: Service, max = 3) {
  const out: Proposal[] = [];
  const last = addDays(c.today, c.b.maxDaysAhead);
  for (let d = addDays(w.date, 1), i = 0; d <= last && i < 7 && out.length < max; d = addDays(d, 1), i++) out.push(...(await freeOn(c, { ...w, date: d }, service, 1)));
  return out;
}

export type PriceRow = { name: string; prices: { minutes: number; price: number }[] };
export async function prices(c: Ctx): Promise<PriceRow[]> {
  const maps = await Promise.all(c.services.map((s) => priceMap(s.id)));
  const rows = new Map<string, PriceRow>();
  for (const r of c.resources) {
    const row = { name: r.name.replace(/\s*\d+$/, ""), prices: c.services.map((s, i) => ({ minutes: s.durationMin, price: maps[i].get(r.id) ?? s.price })) };
    const key = row.name + JSON.stringify(row.prices);
    if (!rows.has(key)) rows.set(key, row);
  }
  return [...rows.values()];
}
export const discounts = (c: Ctx) => ({ group: (c.b.groupRules as GroupRule[]) ?? [], promos: (c.b.promos as Promo[]) ?? [] });

/** Godziny na konkretny dzień (ze świętami i zmianami) i zwykły tydzień. */
export async function hoursOn(c: Ctx, date: string) {
  const p = planFor(c.b, await loadRules(c.b.id, addDays(date, -400)), date);
  return { date, closed: p.closed, open: p.open, close: p.close, breaks: p.breaks.map((x) => ({ from: x.from, to: x.to })), message: p.message };
}
export const week = (c: Ctx) => [1, 2, 3, 4, 5, 6, 0].map((d) => ({ day: d, ...((c.b.hours as ({ open: string; close: string } | null)[])[d] ?? { open: null, close: null }) }));
export const contact = (c: Ctx) => ({ phone: c.b.phone, email: c.b.email, address: c.b.address });
