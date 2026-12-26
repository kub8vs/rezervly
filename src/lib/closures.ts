import type { Business, Closure } from "@prisma/client";
import { prisma } from "./db";
import type { Hours } from "./templates";
import { addDays, at, dowOf, today } from "./time";

// Reguły dnia (Panel → Blokady → Zamknięcia): CLOSED = zamknięte, HOURS = inne godziny, BREAK = przerwa w ciągu dnia.
// Na jeden dzień albo zakres dat, opcjonalnie tylko wybrane dni tygodnia, z komunikatem dla klientów.

export type DayPlan = {
  date: string;
  closed: boolean;
  open: string | null; // HH:MM
  close: string | null;
  breaks: { from: string; to: string; note: string | null }[];
  note: string | null; // dla klienta (komunikat) albo wewnętrzna notatka
  message: string | null;
};

export const ruleHits = (r: Pick<Closure, "date" | "dateTo" | "weekdays">, date: string) =>
  date >= r.date && date <= (r.dateTo || r.date) && (r.weekdays.length === 0 || r.weekdays.includes(dowOf(date)));

/** Reguły, które mogą dotyczyć dni od `from` (dzisiaj − zapas). */
export function loadRules(businessId: string, from = "0000-00-00") {
  return prisma.closure.findMany({ where: { businessId, OR: [{ dateTo: { gte: from } }, { dateTo: null, date: { gte: from } }] }, orderBy: { createdAt: "asc" } });
}

export function planFor(b: Pick<Business, "hours">, rules: Closure[], date: string): DayPlan {
  const base = (b.hours as Hours)[dowOf(date)];
  const plan: DayPlan = { date, closed: !base, open: base?.open ?? null, close: base?.close ?? null, breaks: [], note: null, message: null };
  for (const r of rules.filter((x) => ruleHits(x, date))) {
    if (r.message) plan.message = r.message;
    if (r.note) plan.note = r.note;
    if (r.kind === "CLOSED") plan.closed = true;
    else if (r.kind === "HOURS") {
      plan.closed = false;
      plan.open = r.open || plan.open || base?.open || null;
      plan.close = r.close || plan.close || base?.close || null;
    } else if (r.kind === "BREAK" && r.open && r.close) plan.breaks.push({ from: r.open, to: r.close, note: r.note });
  }
  if (!plan.open || !plan.close || plan.open >= plan.close) plan.closed = true;
  return plan;
}

export async function dayPlan(b: Business, date: string) {
  return planFor(b, await loadRules(b.id, addDays(date, -400)), date);
}

/** Okno dnia jako daty + przerwy (do liczenia wolnych godzin). */
export function windowOf(b: Pick<Business, "timezone">, p: DayPlan) {
  if (p.closed || !p.open || !p.close) return null;
  return {
    open: at(p.date, p.open, b.timezone),
    close: at(p.date, p.close, b.timezone),
    breaks: p.breaks.map((x) => ({ start: at(p.date, x.from, b.timezone), end: at(p.date, x.to, b.timezone) })),
  };
}

/** Komunikat dla klientów na najbliższe dni (np. „24.12 zamknięte”). */
export async function notice(b: Business, days = 14) {
  const t = today(b.timezone);
  const rules = (await loadRules(b.id, t)).filter((r) => r.message && r.date <= addDays(t, days));
  return rules.length ? rules.map((r) => r.message).join(" ") : null;
}
