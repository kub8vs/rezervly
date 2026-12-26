import bcrypt from "bcryptjs";
import type { Prisma } from "@prisma/client";
import { FAQ } from "../../demo/src/content";
import { newCode, newToken } from "./auth";
import { prisma } from "./db";
import { split } from "./pricing";
import type { Hours } from "./templates";
import { addDays, at, dowOf, MIN, today, zoned } from "./time";

// Firma demo „gokart4you” (wymyślony tor gokartowy) do pokazywania klientom. Strona: folder demo/.
// Raz na dobę wszystko wraca do stanu początkowego: znikają dane wpisane przez gości, a kalendarz znowu jest pełny.
// Hasło do panelu tylko w zmiennej DEMO_PASSWORD; bez niej firma powstaje bez kont.

export const DEMO_SLUG = "gokart4you";
const ID = "demo-gokart4you";
const TZ = "Europe/Warsaw";
const DEMO_EMAIL = "gokart4you@rezervly.pl";

const h = (open: string, close: string) => ({ open, close });
// Otwarte od 10:00 także w tygodniu: demo oglądane w godzinach pracy ma pokazywać tor, na którym coś się dzieje.
const HOURS: Hours = [h("10:00", "21:00"), h("10:00", "22:00"), h("10:00", "22:00"), h("10:00", "22:00"), h("10:00", "22:00"), h("10:00", "23:00"), h("10:00", "23:00")];

const SERVICES = [
  { key: "10", name: "Jazda 10 minut", durationMin: 10, breakAfterMin: 5 },
  { key: "20", name: "Jazda 20 minut", durationMin: 20, breakAfterMin: 10 },
  { key: "30", name: "Jazda 30 minut", durationMin: 30, breakAfterMin: 15 },
  { key: "60", name: "Jazda 60 minut", durationMin: 60, breakAfterMin: 15 },
];
// zł za [10, 20, 30, 60] minut
const PRICES = { junior: [45, 79, 109, 199], sport: [59, 99, 139, 249], pro: [79, 139, 189, 339], tandem: [79, 139, 189, 339] };
const KARTS: { name: string; kind: keyof typeof PRICES; description: string }[] = [
  { name: "Junior 1", kind: "junior", description: "Dla dzieci 7–12 lat, od 125 cm wzrostu, 4 KM" },
  { name: "Junior 2", kind: "junior", description: "Dla dzieci 7–12 lat, od 125 cm wzrostu, 4 KM" },
  { name: "Sport 3", kind: "sport", description: "Od 13 lat, 9 KM" },
  { name: "Sport 5", kind: "sport", description: "Od 13 lat, 9 KM" },
  { name: "Sport 8", kind: "sport", description: "Od 13 lat, 9 KM" },
  { name: "Pro 11", kind: "pro", description: "Od 16 lat, 15 KM" },
  { name: "Pro 14", kind: "pro", description: "Od 16 lat, 15 KM" },
  { name: "Tandem 27", kind: "tandem", description: "Dwa miejsca, kierowca od 18 lat, pasażer od 4 lat" },
];
const GROUP = [
  { minResources: 3, percent: 10, label: "Rabat grupowy" },
  { minResources: 5, percent: 15, label: "Rabat grupowy" },
  { minResources: 8, percent: 25, label: "Cały tor" },
];
const PROMOS = [{ weekdays: [1, 2, 3, 4], from: "10:00", to: "17:00", percent: 15, label: "Od poniedziałku do czwartku przed 17:00" }];

const FIRST = ["Adam", "Ola", "Bartek", "Kasia", "Michał", "Ewa", "Tomek", "Magda", "Piotr", "Zuza", "Kuba", "Natalia", "Marcin", "Ania", "Paweł", "Iga", "Rafał", "Lena", "Szymon", "Marta"];
const LAST = ["Nowak", "Wójcik", "Mazur", "Krawczyk", "Zając", "Król", "Wróbel", "Dudek", "Pawlak", "Sikora", "Baran", "Szewczyk", "Pietrzak", "Marek", "Duda", "Wilk", "Lis", "Kubiak"];
const NOTES = ["Urodziny, poprosimy o puchar", "Pierwszy raz na torze", "Dwoje dzieci, 8 i 10 lat", "Prośba o kask XL", "Wieczór kawalerski"];
const METHODS = ["BLIK", "BLIK", "BLIK", "CARD", "GPAY", "APAY"];

/** Losowość z ziarnem: te same dane przez cały dzień. */
function rng(seed: number) {
  return () => {
    seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** Czy dane demo są z dzisiaj (czas polski). */
export async function demoFresh() {
  const b = await prisma.business.findUnique({ where: { slug: DEMO_SLUG }, select: { id: true, createdAt: true } });
  return !!b && b.id === ID && zoned(b.createdAt, TZ).dateStr === today(TZ);
}

/** Gokart w serwisie (Junior 2) przez dwa dni. */
const SERVICE_KART = 1;

type Visit = { start: number; svc: number; karts: number[]; who: number; state: "ONLINE" | "ONSITE" | "CASH_CANCELLED"; note?: string };

/**
 * Scena, którą widać po otwarciu panelu: grupa na torze, pojedyncza wizyta za chwilę, wpłata na miejscu, zwrot gotówki
 * i przerwa techniczna. Liczona od bieżącej godziny; przed otwarciem i po zamknięciu przesuwa się na najbliższe otwarcie.
 */
function todayScene(now: Date, first: string) {
  const window = (date: string) => { const w = HOURS[dowOf(date)]!; return { open: at(date, w.open, TZ).getTime(), close: at(date, w.close, TZ).getTime() }; };
  const closed = (date: string) => date.endsWith("-12-25") || date.endsWith("-01-01");
  const quarter = Math.floor(now.getTime() / (15 * MIN)) * 15 * MIN;
  let date = first; // scena trwa 75 minut; wieczorem też ma być widać gości, byle zmieściła się przed zamknięciem
  while (closed(date) || (date === first && quarter > window(date).close - 75 * MIN)) date = addDays(date, 1);
  const w = window(date);
  const base = date === first ? Math.max(quarter, w.open + 15 * MIN) : w.open + 15 * MIN;
  const visits: Visit[] = [
    { start: base, svc: 1, karts: [2, 3, 5], who: 4, state: "ONLINE", note: "Urodziny, poprosimy o puchar" },
    { start: base + 15 * MIN, svc: 0, karts: [4], who: 9, state: "ONLINE" },
    { start: base + 30 * MIN, svc: 1, karts: [7], who: 14, state: "ONSITE", note: "Tata z córką, 6 lat" },
    { start: base + 45 * MIN, svc: 2, karts: [0], who: 21, state: "CASH_CANCELLED" },
  ];
  const hm = (t: number) => zoned(new Date(t), TZ).timeStr;
  // przerwa: dziś po scenie (jeśli się mieści), a jutro zawsze po południu
  const breaks: { date: string; open: string; close: string }[] = [];
  const pause = base + 120 * MIN;
  if (pause + 60 * MIN < w.close) breaks.push({ date, open: hm(pause), close: hm(pause + 30 * MIN) });
  let next = addDays(date, 1);
  while (closed(next)) next = addDays(next, 1);
  breaks.push({ date: next, open: "15:00", close: "15:30" });
  return { visits, breaks, serviceUntil: at(addDays(first, 3), "00:00", TZ) };
}

type Target = { id: string; slug: string; now: Date; past: number };

/** Dane przykładowe: 90 klientów, pełny kalendarz i scena dnia. Wszystko liczone od dzisiejszej daty toru. */
function demoData({ id, now, past }: Target) {
  const first = zoned(now, TZ).dateStr;
  const r = rng(Number(first.replace(/-/g, "")));
  const pick = <T,>(a: readonly T[]) => a[Math.floor(r() * a.length)];

  const svc = SERVICES.map((s, i) => ({ id: `${id}-u${s.key}`, businessId: id, name: s.name, durationMin: s.durationMin, breakAfterMin: s.breakAfterMin, price: PRICES.sport[i] * 100, sort: i }));
  const karts = KARTS.map((k, i) => ({ id: `${id}-g${i + 1}`, businessId: id, name: k.name, description: k.description, sort: i }));
  const cost = (k: number, s: number) => PRICES[KARTS[k].kind][s] * 100;

  const people = Array.from({ length: 90 }, (_, i) => ({
    id: `${id}-k${i}`, businessId: id, name: `${FIRST[(i * 7) % FIRST.length]} ${LAST[(i * 5 + Math.floor(i / 18)) % LAST.length]}`,
    phone: `48000555${String(100 + i)}`, email: `klient${i + 1}@example.com`, note: i % 17 === 0 ? "Stały klient, zna tor" : null, marketingConsent: i % 3 === 0,
    createdAt: at(addDays(first, -40 + (i % 38)), "12:00", TZ),
  }));

  const bookings: Prisma.BookingCreateManyInput[] = [];
  // Kody rezerwacji są niepowtarzalne w całej bazie, a każda kopia wpisuje ich setki naraz. Osiem znaków zamiast sześciu:
  // nie zderzają się między kopiami i nie zabierają krótkich kodów prawdziwym firmom.
  const seen = new Set<string>();
  const code = (): string => { const c = newCode() + newCode().slice(0, 2); if (seen.has(c)) return code(); seen.add(c); return c; };
  const scene = todayScene(now, first);
  const breaks = scene.breaks.map((x) => ({ date: x.date, start: at(x.date, x.open, TZ).getTime(), end: at(x.date, x.close, TZ).getTime() }));
  const service = { from: at(addDays(first, -1), "00:00", TZ).getTime(), to: scene.serviceUntil.getTime() };
  // termin zajęty przez scenę dnia, przerwę techniczną albo serwis stanowiska
  const taken = (k: number, from: number, to: number) =>
    scene.visits.some((v) => v.karts.includes(k) && v.start < to && v.start + (SERVICES[v.svc].durationMin + SERVICES[v.svc].breakAfterMin) * MIN > from) || (k === SERVICE_KART && from < service.to && to > service.from);
  for (let d = -past; d <= 14; d++) {
    const date = addDays(first, d);
    if (date.endsWith("-12-25") || date.endsWith("-01-01")) continue;
    const dow = dowOf(date);
    const win = HOURS[dow]!;
    const open = at(date, win.open, TZ).getTime(), close = at(date, win.close, TZ).getTime();
    const weekend = dow === 0 || dow >= 5;
    // przyszłość zapełnia się stopniowo: jutro prawie pełno, za dwa tygodnie luźno
    const load = (weekend ? 0.42 : 0.26) * (d <= 1 ? 1 : Math.max(0.15, 1 - d * 0.075));
    const until = karts.map(() => open);
    for (let t = open; t < close; t += 15 * MIN) {
      const hour = zoned(new Date(t), TZ).hh;
      const peak = hour >= 17 && hour <= 20 ? 1.35 : hour < 13 ? 0.6 : 1;
      if (r() > load * peak) continue;
      const s = pick([0, 0, 1, 1, 1, 2, 2, 3]);
      const usluga = svc[s];
      const end = t + usluga.durationMin * MIN;
      const block = end + usluga.breakAfterMin * MIN;
      if (end > close || breaks.some((x) => x.start < end && x.end > t)) continue;
      const free = karts.map((_, i) => i).filter((i) => until[i] <= t && !taken(i, t, block));
      const want = pick([1, 1, 1, 2, 2, 3, 4, 5]);
      const chosen = [...free].sort(() => r() - 0.5).slice(0, Math.min(want, Math.max(0, free.length - 1)));
      if (!chosen.length) continue;
      const who = pick(people);
      const list = chosen.map((k) => cost(k, s));
      const sum = list.reduce((a, b) => a + b, 0);
      const promo = PROMOS[0].weekdays.includes(dow) && hour < 17 ? 15 : 0;
      const pct = Math.max(promo, chosen.length >= 5 ? 15 : chosen.length >= 3 ? 10 : 0);
      const off = split(Math.round((sum * pct) / 100), list);
      const done = end < now.getTime();
      const online = r() < 0.72;
      const roll = r();
      const status = done ? (roll < 0.04 ? "NO_SHOW" : roll < 0.1 ? "CANCELLED" : "COMPLETED") : roll < 0.05 ? "CANCELLED" : online ? "PAID" : "CONFIRMED";
      const cancelled = status === "CANCELLED";
      const made = new Date(Math.min(t - (2 + r() * 90) * 60 * MIN, now.getTime() - 5 * MIN));
      const codes = chosen.map(() => code());
      const panel = r() < 0.18;
      const paid = online || status === "COMPLETED";
      const note = r() < 0.07 ? pick(NOTES) : null;
      chosen.forEach((k, i) => {
        if (!cancelled) until[k] = block;
        const price = list[i] - off[i];
        bookings.push({
          code: codes[i], groupId: chosen.length > 1 ? codes[0] : null, businessId: id, serviceId: usluga.id, resourceId: karts[k].id, customerId: who.id,
          start: new Date(t), end: new Date(end), blockEnd: new Date(block), name: who.name, phone: who.phone, email: who.email, note,
          listPrice: list[i], discountAmount: off[i], price, status, source: panel ? "PANEL" : "ONLINE", token: newToken(),
          paymentProvider: online ? "test" : "onsite", paymentMethod: online ? pick(METHODS) : paid ? pick(["CARD", "CASH", "BLIK"]) : null,
          paidAt: paid ? (online ? made : new Date(t - 10 * MIN)) : null, refundAmount: cancelled && online ? price : 0, cancelledAt: cancelled ? new Date(Math.min(made.getTime() + 60 * MIN, now.getTime())) : null,
          checkedInAt: status === "COMPLETED" || (t <= now.getTime() && !done && !cancelled) ? new Date(t - 12 * MIN) : null, createdBy: panel ? "Recepcja" : null, createdAt: new Date(made.getTime() + i),
        });
      });
    }
  }

  // Scena dnia: kto jest teraz, kto przyjdzie za chwilę, kto jeszcze nie zapłacił
  for (const v of scene.visits) {
    const usluga = svc[v.svc];
    const who = people[v.who];
    const list = v.karts.map((k) => cost(k, v.svc));
    const pct = v.karts.length >= 5 ? 15 : v.karts.length >= 3 ? 10 : 0;
    const off = split(Math.round((list.reduce((a, b) => a + b, 0) * pct) / 100), list);
    const codes = v.karts.map(() => code());
    const end = v.start + usluga.durationMin * MIN;
    const cancelled = v.state === "CASH_CANCELLED";
    const paid = v.state === "ONLINE" || cancelled;
    v.karts.forEach((k, i) => {
      bookings.push({
        id: `${id}-s${v.who}-${i}`, code: codes[i], groupId: codes.length > 1 ? codes[0] : null, businessId: id, serviceId: usluga.id, resourceId: karts[k].id, customerId: who.id,
        start: new Date(v.start), end: new Date(end), blockEnd: new Date(end + usluga.breakAfterMin * MIN), name: who.name, phone: who.phone, email: who.email, note: v.note ?? null,
        listPrice: list[i], discountAmount: off[i], price: list[i] - off[i], status: cancelled ? "CANCELLED" : v.state === "ONLINE" ? "PAID" : "CONFIRMED", source: v.state === "ONLINE" ? "ONLINE" : "PANEL", token: newToken(),
        paymentProvider: v.state === "ONLINE" ? "test" : "onsite", paymentMethod: v.state === "ONLINE" ? "BLIK" : cancelled ? "CASH" : null, paidAt: paid ? new Date(now.getTime() - 26 * 60 * MIN) : null,
        cancelledAt: cancelled ? new Date(now.getTime() - 50 * MIN) : null, checkedInAt: v.start <= now.getTime() && !cancelled ? new Date(v.start - 12 * MIN) : null, checkedInBy: v.start <= now.getTime() && !cancelled ? "Recepcja" : null,
        createdBy: v.state === "ONLINE" ? null : "Recepcja", createdAt: new Date(now.getTime() - 30 * 60 * MIN + i),
      });
    });
  }
  const refund = scene.visits.find((v) => v.state === "CASH_CANCELLED")!;
  const refundAmount = cost(refund.karts[0], refund.svc);

  const PRODUCTS: [string, number][] = [["Kominiarka", 1500], ["Napój", 800], ["Rękawice gokart4you", 6900], ["Kawa", 1200], ["Zdjęcie z toru", 2500]];
  const sales = Array.from({ length: past > 20 ? 70 : 30 }, (_, i) => {
    const p = pick(PRODUCTS), qty = pick([1, 1, 1, 2, 3]);
    return { businessId: id, product: p[0], qty, amount: p[1] * qty, method: pick(["CARD", "CARD", "CASH", "BLIK"]), createdBy: "Recepcja", createdAt: new Date(at(addDays(first, -1 - (i % Math.min(30, past))), "15:00", TZ).getTime() + Math.floor(r() * 6 * 60) * MIN) };
  });
  const vouchers = Array.from({ length: 9 }, (_, i) => {
    const value = pick([10000, 20000, 30000, 50000]);
    const used = i % 4 === 3;
    const created = at(addDays(first, -3 * i - 1), "18:20", TZ);
    return {
      businessId: id, code: `RZ-${newCode().slice(0, 4)}-${newCode().slice(0, 4)}`, kind: "AMOUNT", value, balance: used ? 0 : i % 3 === 1 ? value / 2 : value, price: value, status: used ? "USED" : "ACTIVE",
      recipient: pick(FIRST), message: i % 2 ? "Wszystkiego najlepszego! Do zobaczenia na torze." : null, buyerName: people[i * 3].name, buyerEmail: people[i * 3].email, source: i % 3 ? "ONLINE" : "PANEL",
      paymentProvider: i % 3 ? "test" : "onsite", paymentMethod: "BLIK", paidAt: created, createdAt: created, validUntil: at(addDays(first, 364 - 3 * i), "23:59", TZ),
    };
  });

  return { first, svc, karts, cost, people, bookings, sales, vouchers, breaks: scene.breaks, serviceUntil: scene.serviceUntil, refundAmount };
}

/** Wpisuje firmę z danymi przykładowymi (bez kont). Zakłada, że pod tym id nic jeszcze nie ma. */
async function writeDemo(tx: Prisma.TransactionClient, target: Target) {
  const { id, slug, now } = target;
  const d = demoData(target);
  await tx.business.create({
    data: {
      id, slug, name: "gokart4you", industry: "gaming", email: "tor@example.com", phone: "+48 000 555 010", address: "ul. Torowa 4, Warszawa (adres przykładowy)", timezone: TZ,
      accent: "#dc0f1d", hours: HOURS, slotStepMin: 15, bufferMin: 10, minLeadMin: 60, maxDaysAhead: 14, cancelHours: 3, resourceLabel: "Gokart", welcome: "Wybierz czas i gokart. Kask jest w cenie.",
      setupDone: true, connectedHost: "gokart4you.vercel.app", connectedAt: now, plan: "DEMO", demo: true, assistantOn: true, assistantFaq: FAQ.map(({ q, a, k }) => ({ q, a, k })), payMode: "BOTH", holdMin: 10, vatRate: 8, groupRules: GROUP, promos: PROMOS,
    },
  });
  await tx.service.createMany({ data: d.svc });
  await tx.resource.createMany({ data: d.karts.map((k, i) => (i === SERVICE_KART ? { ...k, serviceNote: "Wymiana łańcucha", serviceUntil: d.serviceUntil, serviceBy: "Recepcja" } : k)) });
  await tx.resourcePrice.createMany({ data: d.karts.flatMap((k, i) => d.svc.map((s, j) => ({ businessId: id, resourceId: k.id, serviceId: s.id, price: d.cost(i, j) }))) });
  await tx.customer.createMany({ data: d.people });
  await tx.booking.createMany({ data: d.bookings });
  await tx.sale.createMany({ data: d.sales });
  await tx.voucher.createMany({ data: d.vouchers });
  await tx.discountCode.createMany({ data: [{ businessId: id, code: "GOKART10", percent: 10, uses: 23 }, { businessId: id, code: "STALYKLIENT", percent: 15, panelOnly: true, uses: 41, stacks: false }] });
  const year = +d.first.slice(0, 4);
  await tx.closure.createMany({
    data: [
      ...[`${year}-12-25`, `${year + 1}-01-01`].map((date) => ({ businessId: id, date, note: "Święto" })),
      ...d.breaks.map((x) => ({ businessId: id, date: x.date, kind: "BREAK", open: x.open, close: x.close, note: "Przerwa techniczna, sprzątanie toru", createdBy: "Szef" })),
    ],
  });
  await tx.moneyCase.create({ data: { businessId: id, bookingId: `${id}-s21-0`, kind: "CASH_REFUND", amount: d.refundAmount, reason: "Klient odwołał jazdę zapłaconą gotówką na recepcji.", createdBy: "system", createdAt: new Date(now.getTime() - 50 * MIN) } });
  return d;
}

/**
 * Prywatna kopia firmy demo dla jednego odwiedzającego (sesja demo). Tylko dane firmy: konto i ważność ustawia trasa sesji.
 * Usunięcie starej kopii: clearDemo z tym samym id.
 */
export async function seedDemo(tx: Prisma.TransactionClient, { id, slug, now }: { id: string; slug: string; now: Date }) {
  if (id === ID || slug === DEMO_SLUG || !id.startsWith("demo-")) throw new Error("Kopia demo musi mieć własne id „demo-…”.");
  const d = await writeDemo(tx, { id, slug, now, past: 14 });
  await tx.auditLog.create({ data: { businessId: id, actor: "system", action: "Demo otwarte", details: "Dane przykładowe tylko dla tej wizyty na stronie" } });
  return { bookings: d.bookings.length };
}

/** Kasuje dane jednej firmy demo. Rezerwacje, bony i sprawy najpierw, bo nie znikają kaskadą. */
export async function clearDemo(tx: Prisma.TransactionClient, id: string) {
  const b = await tx.business.findUnique({ where: { id }, select: { demo: true } });
  if (!b) return;
  if (!b.demo) throw Object.assign(new Error("To nie jest firma demo. Reset zatrzymany."), { status: 409, expose: true });
  const same = { businessId: id };
  await tx.moneyCase.deleteMany({ where: same });
  await tx.paymentEvent.deleteMany({ where: same });
  await tx.booking.deleteMany({ where: same });
  await tx.voucher.deleteMany({ where: same });
  await tx.business.delete({ where: { id } });
}

/** Wzorzec „gokart4you” (strona główna demo): raz na dobę wraca do stanu początkowego. */
export async function refreshDemo() {
  // Reset dotyka tylko firmy demonstracyjnej: gdy pod tym id albo adresem jest zwykła firma, nic nie robimy.
  const clash = await prisma.business.findFirst({ where: { OR: [{ id: ID }, { slug: DEMO_SLUG }] }, select: { id: true, demo: true } });
  if (clash && (!clash.demo || clash.id !== ID)) throw Object.assign(new Error("Pod adresem demo jest zwykła firma. Reset zatrzymany."), { status: 409, expose: true });
  const now = new Date();
  const hash = process.env.DEMO_PASSWORD ? await bcrypt.hash(process.env.DEMO_PASSWORD, 10) : null;
  let bookings = 0;
  await prisma.$transaction(
    async (tx) => {
      await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${ID}))`;
      await clearDemo(tx, ID);
      bookings = (await writeDemo(tx, { id: ID, slug: DEMO_SLUG, now, past: 35 })).bookings.length;
      if (hash) {
        await tx.user.createMany({
          data: [
            { id: `${ID}-szef`, businessId: ID, email: DEMO_EMAIL, name: "Szef", role: "OWNER", passwordHash: hash },
            { id: `${ID}-recepcja`, businessId: ID, email: `recepcja.${DEMO_EMAIL}`, name: "Recepcja", role: "RECEPTION", passwordHash: hash },
          ],
        });
      }
      await tx.auditLog.create({ data: { businessId: ID, actor: "system", action: "Dane demo odświeżone", details: "Codziennie w nocy wracają dane przykładowe" } });
    },
    { timeout: 45_000, maxWait: 10_000 },
  );
  return { bookings };
}
