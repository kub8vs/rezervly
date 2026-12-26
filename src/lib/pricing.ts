import type { Business, Prisma, Service } from "@prisma/client";
import { prisma } from "./db";
import { zoned } from "./time";
import { usableVoucher } from "./vouchers";

type Tx = Prisma.TransactionClient | typeof prisma;
export const cleanCode = (s?: string | null) => (s ?? "").trim().toUpperCase().replace(/\s+/g, "");

/** Kod rabatowy firmy, który da się teraz użyć. Kody „tylko panel” działają przy rezerwacji z telefonu / na miejscu. */
export async function findDiscount(businessId: string, code?: string | null, panel = false, now = new Date(), tx: Tx = prisma) {
  const c = cleanCode(code);
  if (!c) return null;
  const d = await tx.discountCode.findUnique({ where: { businessId_code: { businessId, code: c } } });
  if (!d || !d.active) return null;
  if (d.panelOnly && !panel) return null;
  if (d.validFrom && d.validFrom > now) return null;
  if (d.validTo && d.validTo < now) return null;
  if (d.maxUses != null && d.uses >= d.maxUses) return null;
  return d;
}

export type Quote = {
  list: number;
  discount: number;
  discountCode: string | null;
  voucher: { code: string; amount: number } | null;
  total: number;
  error: string | null; // komunikat dla klienta, gdy kod nie zadziałał
};

/**
 * Wycena usługi: cena z cennika → kod rabatowy → bon (pokrywa resztę albo całą usługę).
 * Jedno pole „kod” obsługuje i rabaty, i bony, jak w 2Real.
 */
export async function quote(businessId: string, service: Pick<Service, "id" | "price">, code?: string | null, panel = false): Promise<Quote> {
  const list = service.price;
  const out: Quote = { list, discount: 0, discountCode: null, voucher: null, total: list, error: null };
  if (!cleanCode(code)) return out;
  const d = await findDiscount(businessId, code, panel);
  if (d) {
    const off = d.percent ? Math.round((list * d.percent) / 100) : Math.min(d.amountOff ?? 0, list);
    out.discount = off;
    out.discountCode = d.code;
    out.total = list - off;
    return out;
  }
  const v = await usableVoucher(businessId, code);
  if (!v) return { ...out, error: "Nie znamy tego kodu. Sprawdź, czy nie ma literówki." };
  if (v.error) return { ...out, error: v.error };
  if (v.v.kind === "SERVICE") {
    if (v.v.serviceId !== service.id) return { ...out, error: "Ten bon jest na inną usługę." };
    out.voucher = { code: v.v.code, amount: list };
  } else {
    out.voucher = { code: v.v.code, amount: Math.min(v.v.balance, list) };
  }
  out.total = list - out.voucher.amount;
  return out;
}

export type GroupRule = { minResources: number; maxDurationMin?: number | null; percent: number; label?: string };
export type Promo = { weekdays?: number[]; from?: string | null; to?: string | null; percent: number; label?: string };

/** Ceny usługi na stanowiskach: {resourceId: grosze}. Brak wpisu = cena usługi. */
export async function priceMap(serviceId: string) {
  const rows = await prisma.resourcePrice.findMany({ where: { serviceId } });
  return new Map(rows.map((r) => [r.resourceId, r.price]));
}

/** Automatyczny rabat: większy z progu grupowego i promocji w tym terminie. */
export function autoDiscount(b: Pick<Business, "groupRules" | "promos" | "timezone">, count: number, durationMin: number, start: Date | null) {
  let best: { percent: number; label: string } | null = null;
  for (const r of (b.groupRules as GroupRule[] | null) ?? []) {
    if (count >= r.minResources && (!r.maxDurationMin || durationMin <= r.maxDurationMin) && (!best || r.percent > best.percent)) best = { percent: r.percent, label: r.label || `Rabat grupowy (${r.minResources}+)` };
  }
  if (start) {
    const z = zoned(start, b.timezone);
    for (const p of (b.promos as Promo[] | null) ?? []) {
      if (p.weekdays?.length && !p.weekdays.includes(z.dow)) continue;
      if (p.from && z.timeStr < p.from) continue;
      if (p.to && z.timeStr >= p.to) continue;
      if (!best || p.percent > best.percent) best = { percent: p.percent, label: p.label || "Promocja" };
    }
  }
  return best;
}

export type GroupQuote = Quote & { lines: { resourceId: string; list: number }[]; auto: { percent: number; label: string } | null };

/**
 * Wycena kilku stanowisk naraz (albo jednego): cena stanowiska × usługa → rabat automatyczny (grupa / promocja)
 * → kod rabatowy (sumuje się albo liczy się większy) → bon na resztę.
 */
export async function quoteGroup(b: Business, service: Service, resourceIds: string[], start: Date | null, code?: string | null, panel = false): Promise<GroupQuote> {
  const prices = await priceMap(service.id);
  const ids = resourceIds.length ? resourceIds : [""];
  const lines = ids.map((id) => ({ resourceId: id, list: prices.get(id) ?? service.price }));
  const list = lines.reduce((s, l) => s + l.list, 0);
  const auto = autoDiscount(b, resourceIds.length || 1, service.durationMin, start);
  const autoOff = auto ? Math.round((list * auto.percent) / 100) : 0;
  const out: GroupQuote = { list, discount: autoOff, discountCode: null, voucher: null, total: list - autoOff, error: null, lines, auto };
  if (!cleanCode(code)) return out;
  const d = await findDiscount(b.id, code, panel);
  if (d) {
    const base = d.stacks ? list - autoOff : list;
    const off = d.percent ? Math.round((base * d.percent) / 100) : Math.min(d.amountOff ?? 0, base);
    if (d.stacks) out.discount = autoOff + off;
    else if (off > autoOff) { out.discount = off; out.auto = null; }
    else return { ...out, error: "Ten kod nie łączy się z rabatem, który już masz (zostaje większy)." };
    out.discountCode = d.code;
    out.total = list - out.discount;
    return out;
  }
  const v = await usableVoucher(b.id, code);
  if (!v) return { ...out, error: "Nie znamy tego kodu. Sprawdź, czy nie ma literówki." };
  if (v.error) return { ...out, error: v.error };
  if (v.v.kind === "SERVICE") {
    if (v.v.serviceId !== service.id) return { ...out, error: "Ten bon jest na inną usługę." };
    // bon na usługę pokrywa jedno stanowisko (najdroższe po rabacie)
    const one = Math.round(Math.max(...lines.map((l) => l.list)) * (1 - (auto?.percent ?? 0) / 100));
    out.voucher = { code: v.v.code, amount: Math.min(one, out.total) };
  } else out.voucher = { code: v.v.code, amount: Math.min(v.v.balance, out.total) };
  out.total -= out.voucher.amount;
  return out;
}

/** Rozkłada kwotę na pozycje proporcjonalnie do ceny (reszta z zaokrągleń na ostatnią). */
export function split(amount: number, weights: number[]) {
  const sum = weights.reduce((s, w) => s + w, 0) || 1;
  const out = weights.map((w) => Math.floor((amount * w) / sum));
  out[out.length - 1] += amount - out.reduce((s, x) => s + x, 0);
  return out;
}

export function netOf(gross: number, vat: number) {
  const net = Math.round(gross / (1 + vat / 100));
  return { net, vat: gross - net };
}
