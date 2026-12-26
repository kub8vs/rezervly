import ExcelJS from "exceljs";
import type { Business } from "@prisma/client";
import { loadRules, planFor, windowOf } from "./closures";
import { prisma } from "./db";
import { netOf } from "./pricing";
import type { Hours } from "./templates";
import { addDays, at, dowOf, fmtDay, fmtTime, MIN } from "./time";

// Raporty (z 2Real, uogólnione): przychód, obłożenie stanowisk, usługi, metody płatności, rabaty, bony, klienci.
// Liczby liczy baza i ten plik. AI w przyszłości tylko je opisuje.

export type Range = { from: string; to: string }; // YYYY-MM-DD, "to" włącznie

export function monthRange(ym: string): Range {
  const [y, m] = ym.split("-").map(Number);
  const from = `${y}-${String(m).padStart(2, "0")}-01`;
  const next = m === 12 ? `${y + 1}-01-01` : `${y}-${String(m + 1).padStart(2, "0")}-01`;
  return { from, to: addDays(next, -1) };
}

export const STATUS_LABEL: Record<string, string> = {
  PENDING: "Czeka na płatność", CONFIRMED: "Potwierdzona", PAID: "Opłacona online", COMPLETED: "Zrealizowana",
  NO_SHOW: "Nieobecność", CANCELLED: "Odwołana", EXPIRED: "Wygasła",
};
const PAY_LABEL: Record<string, string> = { tpay: "Online (Tpay)", test: "Online (test)", voucher: "Bon", onsite: "Na miejscu" };
const DONE = ["CONFIRMED", "PAID", "COMPLETED", "NO_SHOW"]; // rezerwacje, które się liczą do przychodu

const inc = <K>(m: Map<K, { count: number; gross: number }>, k: K, gross: number) => {
  const v = m.get(k) ?? { count: 0, gross: 0 };
  v.count++;
  v.gross += gross;
  m.set(k, v);
};

export async function reportData(b: Business, r: Range) {
  const start = at(r.from, "00:00", b.timezone);
  const end = at(addDays(r.to, 1), "00:00", b.timezone);
  const [bookings, resources, vouchers] = await Promise.all([
    prisma.booking.findMany({ where: { businessId: b.id, start: { gte: start, lt: end }, status: { not: "EXPIRED" } }, include: { service: true, resource: true }, orderBy: { start: "asc" } }),
    prisma.resource.findMany({ where: { businessId: b.id }, orderBy: { sort: "asc" } }),
    prisma.voucher.findMany({ where: { businessId: b.id, paidAt: { gte: start, lt: end } }, include: { service: true } }),
  ]);
  const counted = bookings.filter((x) => DONE.includes(x.status));
  const cancelled = bookings.filter((x) => x.status === "CANCELLED");
  // Przychód z wizyt = to, co klient płaci (po rabacie i bonie) − zwroty. Bon liczy się w dniu sprzedaży bonu.
  const visitsGross = counted.reduce((s, x) => s + x.price + x.priceAdjust, 0) - bookings.reduce((s, x) => s + x.refundAmount, 0);
  const vouchersGross = vouchers.reduce((s, v) => s + v.price, 0);
  const totalGross = visitsGross + vouchersGross;
  const { net, vat } = netOf(totalGross, b.vatRate);

  const byService = new Map<string, { count: number; gross: number }>();
  const byMethod = new Map<string, { count: number; gross: number }>();
  for (const x of counted) {
    inc(byService, x.service.name, x.price + x.priceAdjust);
    inc(byMethod, x.status === "PAID" ? PAY_LABEL[x.paymentProvider ?? ""] ?? "Online" : x.price === 0 && x.voucherAmount ? "Bon" : "Na miejscu", x.price + x.priceAdjust);
  }
  for (const v of vouchers) inc(byMethod, `Sprzedaż bonów (${v.source === "PANEL" ? "na miejscu" : "online"})`, v.price);

  // Obłożenie: zajęte minuty / minuty otwarcia (bez dni wolnych).
  const rules = await loadRules(b.id, addDays(r.from, -400));
  let openMin = 0;
  for (let d = r.from; d <= r.to; d = addDays(d, 1)) {
    const w = windowOf(b, planFor(b, rules, d));
    if (w) openMin += (w.close.getTime() - w.open.getTime() - w.breaks.reduce((s, x) => s + (x.end.getTime() - x.start.getTime()), 0)) / MIN;
  }
  const occupancy = resources.map((res) => {
    const mine = counted.filter((x) => x.resourceId === res.id && x.status !== "NO_SHOW");
    const minutes = mine.reduce((s, x) => s + (x.end.getTime() - x.start.getTime()) / MIN, 0);
    return { name: res.name, visits: mine.length, minutes, pct: openMin ? minutes / openMin : 0, gross: mine.reduce((s, x) => s + x.price + x.priceAdjust, 0) };
  });

  const phones = [...new Set(counted.map((x) => x.customerId).filter(Boolean))] as string[];
  const returning = phones.length
    ? (await prisma.booking.groupBy({ by: ["customerId"], where: { businessId: b.id, customerId: { in: phones }, status: { in: DONE }, start: { lt: start } } })).length
    : 0;

  return {
    range: r,
    bookings,
    counted: counted.length,
    online: counted.filter((x) => x.source === "ONLINE").length,
    noShow: counted.filter((x) => x.status === "NO_SHOW").length,
    cancelled: cancelled.length,
    visitsGross,
    vouchersGross,
    vouchersSold: vouchers.length,
    totalGross,
    net,
    vat,
    discounts: counted.reduce((s, x) => s + x.discountAmount, 0),
    voucherUsed: counted.reduce((s, x) => s + x.voucherAmount, 0),
    refunds: bookings.reduce((s, x) => s + x.refundAmount, 0),
    byService: [...byService].map(([name, v]) => ({ name, ...v })).sort((a, c) => c.gross - a.gross),
    byMethod: [...byMethod].map(([name, v]) => ({ name, ...v })).sort((a, c) => c.gross - a.gross),
    occupancy,
    customers: phones.length,
    newCustomers: phones.length - returning,
    vouchers,
  };
}

const zl = (g: number) => Math.round(g) / 100;

/** Raport do Excela: Podsumowanie + Rezerwacje + Bony. */
export async function reportXlsx(b: Business, r: Range) {
  const d = await reportData(b, r);
  const wb = new ExcelJS.Workbook();
  wb.creator = "Rezervly";
  const money = '#,##0.00 "zł"';
  const head = (ws: ExcelJS.Worksheet) => {
    const row = ws.getRow(1);
    row.font = { bold: true, color: { argb: "FFFFFFFF" } };
    row.fill = { type: "pattern", pattern: "solid", fgColor: { argb: "FF101820" } };
    ws.views = [{ state: "frozen", ySplit: 1 }];
  };

  const s = wb.addWorksheet("Podsumowanie");
  s.columns = [{ header: "Pozycja", key: "k", width: 38 }, { header: "Wartość", key: "v", width: 20 }, { header: "Ile", key: "n", width: 10 }];
  head(s);
  // ten raport liczy wizyty według DATY WIZYTY; zakładka Finanse liczy wpłaty według DATY WPŁATY (np. przedpłata w grudniu za styczeń)
  s.addRow({ k: "Raport według daty wizyty. Finanse w panelu liczą według daty wpłaty, więc kwoty mogą się różnić." }).font = { italic: true, size: 9 };
  const add = (k: string, v: number | string, n?: number, isMoney = true) => {
    const row = s.addRow({ k, v: typeof v === "number" && isMoney ? zl(v) : v, n });
    if (typeof v === "number" && isMoney) row.getCell("v").numFmt = money;
  };
  add(`${b.name}: ${r.from} – ${r.to}`, "");
  add("Przychód brutto razem", d.totalGross);
  add("w tym wizyty", d.visitsGross, d.counted);
  add("w tym sprzedaż bonów", d.vouchersGross, d.vouchersSold);
  add(`Netto (VAT ${b.vatRate}%)`, d.net);
  add("VAT", d.vat);
  add("Rabaty udzielone", d.discounts);
  add("Wizyty opłacone bonem", d.voucherUsed);
  add("Zwroty", d.refunds);
  add("Rezerwacje online", d.online, undefined, false);
  add("Nieobecności", d.noShow, undefined, false);
  add("Odwołane", d.cancelled, undefined, false);
  add("Klienci (nowi)", `${d.customers} (${d.newCustomers})`);
  s.addRow({});
  s.addRow({ k: "Usługi" }).font = { bold: true };
  for (const x of d.byService) add(x.name, x.gross, x.count);
  s.addRow({});
  s.addRow({ k: "Sposób płatności" }).font = { bold: true };
  for (const x of d.byMethod) add(x.name, x.gross, x.count);
  s.addRow({});
  s.addRow({ k: `Obłożenie: ${b.resourceLabel}` }).font = { bold: true };
  for (const x of d.occupancy) add(`${x.name} (${Math.round(x.pct * 100)}%)`, x.gross, x.visits);

  const w = wb.addWorksheet("Rezerwacje");
  w.columns = [
    { header: "Data", key: "date", width: 12 }, { header: "Godzina", key: "time", width: 9 }, { header: "Kod", key: "code", width: 10 },
    { header: "Klient", key: "name", width: 24 }, { header: "Telefon", key: "phone", width: 15 }, { header: "E-mail", key: "email", width: 26 },
    { header: "Usługa", key: "service", width: 24 }, { header: b.resourceLabel, key: "res", width: 16 }, { header: "Status", key: "status", width: 18 },
    { header: "Źródło", key: "src", width: 10 }, { header: "Cennik", key: "list", width: 11 }, { header: "Rabat", key: "disc", width: 10 },
    { header: "Kod rabatowy", key: "dcode", width: 13 }, { header: "Bon", key: "vamt", width: 10 }, { header: "Do zapłaty", key: "price", width: 12 },
    { header: "Zwrot", key: "refund", width: 10 }, { header: "Płatność", key: "pay", width: 16 },
  ];
  head(w);
  for (const x of d.bookings) {
    const row = w.addRow({
      date: fmtDay(x.start, b.timezone, { year: "numeric", month: "2-digit", day: "2-digit" }), time: fmtTime(x.start, b.timezone), code: x.code,
      name: x.name, phone: x.phone, email: x.email ?? "", service: x.service.name, res: x.resource.name, status: STATUS_LABEL[x.status] ?? x.status,
      src: x.source === "ONLINE" ? "online" : "panel", list: zl(x.listPrice), disc: zl(x.discountAmount), dcode: x.discountCode ?? "", vamt: zl(x.voucherAmount),
      price: zl(x.price), refund: zl(x.refundAmount), pay: x.status === "PAID" ? PAY_LABEL[x.paymentProvider ?? ""] ?? "online" : "na miejscu",
    });
    for (const k of ["list", "disc", "vamt", "price", "refund"]) row.getCell(k).numFmt = money;
  }

  const v = wb.addWorksheet("Bony");
  v.columns = [
    { header: "Kod", key: "code", width: 16 }, { header: "Rodzaj", key: "kind", width: 26 }, { header: "Wartość", key: "value", width: 12 },
    { header: "Zapłacono", key: "price", width: 12 }, { header: "Saldo", key: "bal", width: 12 }, { header: "Kupujący", key: "buyer", width: 24 },
    { header: "Sprzedaż", key: "src", width: 12 }, { header: "Ważny do", key: "until", width: 12 },
  ];
  head(v);
  for (const x of d.vouchers) {
    const row = v.addRow({ code: x.code, kind: x.kind === "SERVICE" ? x.service?.name ?? "Usługa" : "Kwota", value: zl(x.value), price: zl(x.price), bal: zl(x.balance), buyer: x.buyerName, src: x.source === "PANEL" ? "na miejscu" : "online", until: x.validUntil.toISOString().slice(0, 10) });
    for (const k of ["value", "price", "bal"]) row.getCell(k).numFmt = money;
  }
  return Buffer.from(await wb.xlsx.writeBuffer());
}
