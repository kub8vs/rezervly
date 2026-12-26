import type { Business } from "@prisma/client";
import { prisma } from "./db";
import { netOf } from "./pricing";
import { zoned } from "./time";

// Pieniądze w okresie (jak rozliczenia w 2Real): liczymy według dnia, w którym pieniądz wpłynął albo wypłynął.
// • rezerwacje opłacone online/na miejscu – data zapłaty (cała grupa ma tę samą)
// • przyjęte bez oznaczonej zapłaty i z ceną > 0 – „na miejscu (nieoznaczone)” w dniu przyjścia
// • korekty ceny przy rezerwacjach opłaconych online – w dniu przyjścia
// • zwroty – w dniu odwołania (na minus)
// • bony – w dniu sprzedaży; sprzedaż na miejscu – w dniu sprzedaży

export const METHOD_LABEL: Record<string, string> = {
  blik: "BLIK online", card: "Karta online", gpay: "Google Pay", apay: "Apple Pay", tpay: "Online (Tpay)", test: "Online (test)", TEST: "Online (test)",
  CASH: "Gotówka", CARD: "Karta (terminal)", BLIK: "BLIK (na miejscu)", TRANSFER: "Przelew", ONSITE: "Na miejscu", UNMARKED: "Na miejscu (nieoznaczone)",
};

export type Money = { at: Date; kind: "BOOKING" | "ADJUST" | "REFUND" | "VOUCHER" | "SALE"; label: string; method: string; gross: number; resource?: string; service?: string; invoice?: string | null; ref?: string };

export async function moneyIn(b: Business, from: Date, to: Date) {
  const [paid, unmarked, adjusted, refunds, vouchers, sales] = await Promise.all([
    prisma.booking.findMany({ where: { businessId: b.id, paidAt: { gte: from, lt: to }, paymentProvider: { not: "voucher" } }, include: { service: true, resource: true } }),
    prisma.booking.findMany({ where: { businessId: b.id, paidAt: null, status: "COMPLETED", checkedInAt: { gte: from, lt: to } }, include: { service: true, resource: true } }),
    prisma.booking.findMany({ where: { businessId: b.id, priceAdjust: { not: 0 }, checkedInAt: { gte: from, lt: to }, paymentProvider: { notIn: ["onsite"] }, paidAt: { not: null } }, include: { service: true, resource: true } }),
    prisma.booking.findMany({ where: { businessId: b.id, refundAmount: { gt: 0 }, cancelledAt: { gte: from, lt: to } }, include: { service: true, resource: true } }),
    prisma.voucher.findMany({ where: { businessId: b.id, paidAt: { gte: from, lt: to } } }),
    prisma.sale.findMany({ where: { businessId: b.id, createdAt: { gte: from, lt: to } } }),
  ]);
  const items: Money[] = [];
  for (const x of paid) {
    const onsite = x.paymentProvider === "onsite";
    items.push({ at: x.paidAt!, kind: "BOOKING", label: `${x.service.name}, ${x.name}`, method: onsite ? x.paymentMethod ?? "ONSITE" : x.paymentMethod ?? x.paymentProvider ?? "tpay", gross: x.price + (onsite ? x.priceAdjust : 0), resource: x.resource.name, service: x.service.name, invoice: x.invoiceNumber, ref: x.code });
  }
  for (const x of unmarked) if (x.price + x.priceAdjust > 0) items.push({ at: x.checkedInAt!, kind: "BOOKING", label: `${x.service.name}, ${x.name}`, method: "UNMARKED", gross: x.price + x.priceAdjust, resource: x.resource.name, service: x.service.name, invoice: x.invoiceNumber, ref: x.code });
  for (const x of adjusted) items.push({ at: x.checkedInAt!, kind: "ADJUST", label: `Korekta: ${x.priceAdjustNote ?? ""} (${x.code})`, method: "ONSITE", gross: x.priceAdjust, resource: x.resource.name, service: x.service.name, ref: x.code });
  for (const x of refunds) items.push({ at: x.cancelledAt!, kind: "REFUND", label: `Zwrot: ${x.name} (${x.code})`, method: x.paymentMethod ?? "tpay", gross: -x.refundAmount, resource: x.resource.name, service: x.service.name, ref: x.code });
  for (const v of vouchers) items.push({ at: v.paidAt!, kind: "VOUCHER", label: `Bon ${v.code}`, method: v.source === "PANEL" ? "ONSITE" : v.paymentMethod ?? "tpay", gross: v.price, invoice: v.invoiceNumber, ref: v.code });
  for (const s of sales) items.push({ at: s.createdAt, kind: "SALE", label: `${s.qty > 1 ? `${s.qty}× ` : ""}${s.product}`, method: s.method, gross: s.amount });
  items.sort((a, c) => a.at.getTime() - c.at.getTime());
  return { items, totals: totalsOf(b, items) };
}

export function totalsOf(b: Pick<Business, "vatRate">, items: Money[]) {
  const sum = (f: (m: Money) => boolean) => items.filter(f).reduce((s, x) => s + x.gross, 0);
  const total = sum(() => true);
  const { net, vat } = netOf(total, b.vatRate);
  const group = (key: (m: Money) => string | undefined) => {
    const m = new Map<string, { count: number; gross: number }>();
    for (const x of items) {
      const k = key(x);
      if (!k) continue;
      const v = m.get(k) ?? { count: 0, gross: 0 };
      v.count++;
      v.gross += x.gross;
      m.set(k, v);
    }
    return [...m].map(([name, v]) => ({ name, ...v })).sort((a, c) => c.gross - a.gross);
  };
  return {
    total, net, vat,
    bookings: sum((x) => x.kind === "BOOKING"),
    bookingsCount: items.filter((x) => x.kind === "BOOKING").length,
    adjust: sum((x) => x.kind === "ADJUST"),
    refunds: -sum((x) => x.kind === "REFUND"),
    vouchers: sum((x) => x.kind === "VOUCHER"),
    sales: sum((x) => x.kind === "SALE"),
    invoiced: sum((x) => !!x.invoice),
    cash: sum((x) => x.method === "CASH"),
    byMethod: group((x) => METHOD_LABEL[x.method] ?? x.method),
    byResource: group((x) => (x.kind === "BOOKING" || x.kind === "ADJUST" || x.kind === "REFUND" ? x.resource : undefined)),
    byService: group((x) => (x.kind === "BOOKING" ? x.service : undefined)),
  };
}
export type Totals = ReturnType<typeof totalsOf>;

/** Przychód dzień po dniu (do wykresu). */
export function daily(b: Pick<Business, "timezone">, items: Money[], days: string[]) {
  const m = new Map(days.map((d) => [d, 0]));
  for (const x of items) {
    const d = zoned(x.at, b.timezone).dateStr;
    if (m.has(d)) m.set(d, m.get(d)! + x.gross);
  }
  return days.map((d) => ({ date: d, gross: m.get(d)! }));
}

/** Mapa ciepła: w które dni i godziny startują wizyty. */
export function heatmap(b: Pick<Business, "timezone">, starts: Date[]) {
  const grid = Array.from({ length: 7 }, () => Array<number>(24).fill(0));
  for (const s of starts) {
    const z = zoned(s, b.timezone);
    grid[z.dow][Number(z.timeStr.slice(0, 2))]++;
  }
  const used = new Set<number>();
  grid.forEach((row) => row.forEach((n, h) => n && used.add(h)));
  const hours = used.size ? [...used].sort((a, c) => a - c) : [];
  const span = hours.length ? Array.from({ length: hours[hours.length - 1] - hours[0] + 1 }, (_, i) => hours[0] + i) : [];
  return { grid, hours: span, max: Math.max(1, ...grid.flat()) };
}

/** Kolejny numer rozliczenia: R/2026/001. */
export async function nextSettlement(businessId: string, to: Date, tz: string) {
  const y = zoned(new Date(to.getTime() - 1), tz).dateStr.slice(0, 4);
  const count = await prisma.settlement.count({ where: { businessId, number: { startsWith: `R/${y}/` } } });
  return `R/${y}/${String(count + 1).padStart(3, "0")}`;
}

/** Zamyka okres od końca poprzedniego rozliczenia (albo od założenia firmy) do `to`. Null, gdy okres pusty. */
export async function createSettlement(b: Business, to: Date, opts: { auto: boolean; by?: string }) {
  const last = await prisma.settlement.findFirst({ where: { businessId: b.id }, orderBy: { to: "desc" } });
  const from = last?.to ?? b.createdAt;
  if (to.getTime() <= from.getTime() + 60_000) return null;
  const { totals } = await moneyIn(b, from, to);
  const number = await nextSettlement(b.id, to, b.timezone);
  return prisma.settlement.create({ data: { businessId: b.id, number, from, to, auto: opts.auto, createdBy: opts.by ?? null, totals } });
}
