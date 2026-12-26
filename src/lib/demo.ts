import bcrypt from "bcryptjs";
import type { Prisma } from "@prisma/client";
import { newToken } from "./auth";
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
const HOURS: Hours = [h("10:00", "21:00"), h("14:00", "22:00"), h("14:00", "22:00"), h("14:00", "22:00"), h("14:00", "22:00"), h("14:00", "23:00"), h("10:00", "23:00")];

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
const PROMOS = [{ weekdays: [1, 2, 3, 4], from: "14:00", to: "17:00", percent: 15, label: "Od poniedziałku do czwartku przed 17:00" }];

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

export async function refreshDemo() {
  // Reset dotyka tylko firmy demonstracyjnej: gdy pod tym id albo adresem jest zwykła firma, nic nie robimy.
  const clash = await prisma.business.findFirst({ where: { OR: [{ id: ID }, { slug: DEMO_SLUG }] }, select: { id: true, demo: true } });
  if (clash && (!clash.demo || clash.id !== ID)) throw Object.assign(new Error("Pod adresem demo jest zwykła firma. Reset zatrzymany."), { status: 409, expose: true });
  const now = new Date();
  const first = today(TZ);
  const r = rng(Number(first.replace(/-/g, "")));
  const pick = <T,>(a: readonly T[]) => a[Math.floor(r() * a.length)];
  const hash = process.env.DEMO_PASSWORD ? await bcrypt.hash(process.env.DEMO_PASSWORD, 10) : null;

  const svc = SERVICES.map((s, i) => ({ id: `${ID}-u${s.key}`, businessId: ID, name: s.name, durationMin: s.durationMin, breakAfterMin: s.breakAfterMin, price: PRICES.sport[i] * 100, sort: i }));
  const karts = KARTS.map((k, i) => ({ id: `${ID}-g${i + 1}`, businessId: ID, name: k.name, description: k.description, sort: i }));
  const cost = (k: number, s: number) => PRICES[KARTS[k].kind][s] * 100;

  const people = Array.from({ length: 90 }, (_, i) => ({
    id: `${ID}-k${i}`, businessId: ID, name: `${FIRST[(i * 7) % FIRST.length]} ${LAST[(i * 5 + Math.floor(i / 18)) % LAST.length]}`,
    phone: `48000555${String(100 + i)}`, email: `klient${i + 1}@example.com`, note: i % 17 === 0 ? "Stały klient, zna tor" : null, marketingConsent: i % 3 === 0,
    createdAt: at(addDays(first, -40 + (i % 38)), "12:00", TZ),
  }));

  const bookings: Prisma.BookingCreateManyInput[] = [];
  let n = 0;
  for (let d = -35; d <= 14; d++) {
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
      const service = svc[s];
      const end = t + service.durationMin * MIN;
      const block = end + service.breakAfterMin * MIN;
      if (end > close) continue;
      const free = karts.map((_, i) => i).filter((i) => until[i] <= t);
      const want = pick([1, 1, 1, 2, 2, 3, 4, 5]);
      const chosen = [...free].sort(() => r() - 0.5).slice(0, Math.min(want, Math.max(0, free.length - 1)));
      if (!chosen.length) continue;
      const who = pick(people);
      const list = chosen.map((k) => cost(k, s));
      const sum = list.reduce((a, b) => a + b, 0);
      const promo = PROMOS[0].weekdays.includes(dow) && hour < 17 ? 15 : 0;
      const pct = Math.max(promo, chosen.length >= 5 ? 15 : chosen.length >= 3 ? 10 : 0);
      const off = split(Math.round((sum * pct) / 100), list);
      const past = end < now.getTime();
      const online = r() < 0.72;
      const roll = r();
      const status = past ? (roll < 0.04 ? "NO_SHOW" : roll < 0.1 ? "CANCELLED" : "COMPLETED") : roll < 0.05 ? "CANCELLED" : online ? "PAID" : "CONFIRMED";
      const cancelled = status === "CANCELLED";
      const made = new Date(Math.min(t - (2 + r() * 90) * 60 * MIN, now.getTime() - 5 * MIN));
      const codes = chosen.map(() => `G${(n++).toString(36).toUpperCase().padStart(3, "0")}${first.slice(8)}`);
      const panel = r() < 0.18;
      const paid = online || status === "COMPLETED";
      const note = r() < 0.07 ? pick(NOTES) : null;
      chosen.forEach((k, i) => {
        if (!cancelled) until[k] = block;
        const price = list[i] - off[i];
        bookings.push({
          code: codes[i], groupId: chosen.length > 1 ? codes[0] : null, businessId: ID, serviceId: service.id, resourceId: karts[k].id, customerId: who.id,
          start: new Date(t), end: new Date(end), blockEnd: new Date(block), name: who.name, phone: who.phone, email: who.email, note,
          listPrice: list[i], discountAmount: off[i], price, status, source: panel ? "PANEL" : "ONLINE", token: newToken(),
          paymentProvider: online ? "test" : "onsite", paymentMethod: online ? pick(METHODS) : paid ? pick(["CARD", "CASH", "BLIK"]) : null,
          paidAt: paid ? (online ? made : new Date(t - 10 * MIN)) : null, refundAmount: cancelled && online ? price : 0, cancelledAt: cancelled ? new Date(Math.min(made.getTime() + 60 * MIN, now.getTime())) : null,
          checkedInAt: status === "COMPLETED" ? new Date(t - 12 * MIN) : null, createdBy: panel ? "Recepcja" : null, createdAt: new Date(made.getTime() + i),
        });
      });
    }
  }

  const PRODUCTS: [string, number][] = [["Kominiarka", 1500], ["Napój", 800], ["Rękawice gokart4you", 6900], ["Kawa", 1200], ["Zdjęcie z toru", 2500]];
  const sales = Array.from({ length: 70 }, (_, i) => {
    const p = pick(PRODUCTS), qty = pick([1, 1, 1, 2, 3]);
    return { businessId: ID, product: p[0], qty, amount: p[1] * qty, method: pick(["CARD", "CARD", "CASH", "BLIK"]), createdBy: "Recepcja", createdAt: new Date(at(addDays(first, -1 - (i % 30)), "15:00", TZ).getTime() + Math.floor(r() * 6 * 60) * MIN) };
  });
  const vouchers = Array.from({ length: 9 }, (_, i) => {
    const value = pick([10000, 20000, 30000, 50000]);
    const used = i % 4 === 3;
    const created = at(addDays(first, -3 * i - 1), "18:20", TZ);
    return {
      businessId: ID, code: `RZ-DEMO-${String(2000 + i * 137).replace(/[01]/g, "7")}`, kind: "AMOUNT", value, balance: used ? 0 : i % 3 === 1 ? value / 2 : value, price: value, status: used ? "USED" : "ACTIVE",
      recipient: pick(FIRST), message: i % 2 ? "Wszystkiego najlepszego! Do zobaczenia na torze." : null, buyerName: people[i * 3].name, buyerEmail: people[i * 3].email, source: i % 3 ? "ONLINE" : "PANEL",
      paymentProvider: i % 3 ? "test" : "onsite", paymentMethod: "BLIK", paidAt: created, createdAt: created, validUntil: at(addDays(first, 364 - 3 * i), "23:59", TZ),
    };
  });

  await prisma.$transaction(
    async (tx) => {
      await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${ID}))`;
      const same = { businessId: ID };
      await tx.booking.deleteMany({ where: same });
      await tx.voucher.deleteMany({ where: same });
      await tx.business.deleteMany({ where: { id: ID } }); // reszta tabel znika kaskadą
      await tx.business.create({
        data: {
          id: ID, slug: DEMO_SLUG, name: "gokart4you", industry: "gaming", email: DEMO_EMAIL, phone: "+48 000 555 010", address: "ul. Torowa 4, Warszawa (adres przykładowy)", timezone: TZ,
          accent: "#dc0f1d", hours: HOURS, slotStepMin: 15, bufferMin: 10, minLeadMin: 60, maxDaysAhead: 14, cancelHours: 3, resourceLabel: "Gokart", welcome: "Wybierz czas i gokart. Kask jest w cenie.",
          setupDone: true, connectedHost: "gokart4you.vercel.app", connectedAt: now, plan: "DEMO", demo: true, payMode: "BOTH", holdMin: 10, vatRate: 8, groupRules: GROUP, promos: PROMOS,
        },
      });
      if (hash) {
        await tx.user.createMany({
          data: [
            { id: `${ID}-szef`, businessId: ID, email: DEMO_EMAIL, name: "Szef", role: "OWNER", passwordHash: hash },
            { id: `${ID}-recepcja`, businessId: ID, email: `recepcja.${DEMO_EMAIL}`, name: "Recepcja", role: "RECEPTION", passwordHash: hash },
          ],
        });
      }
      await tx.service.createMany({ data: svc });
      await tx.resource.createMany({ data: karts });
      await tx.resourcePrice.createMany({ data: karts.flatMap((k, i) => svc.map((s, j) => ({ businessId: ID, resourceId: k.id, serviceId: s.id, price: cost(i, j) }))) });
      await tx.customer.createMany({ data: people });
      await tx.booking.createMany({ data: bookings });
      await tx.sale.createMany({ data: sales });
      await tx.voucher.createMany({ data: vouchers });
      await tx.discountCode.createMany({ data: [{ businessId: ID, code: "GOKART10", percent: 10, uses: 23 }, { businessId: ID, code: "STALYKLIENT", percent: 15, panelOnly: true, uses: 41, stacks: false }] });
      const year = +first.slice(0, 4);
      await tx.closure.createMany({ data: [`${year}-12-25`, `${year + 1}-01-01`].map((date) => ({ businessId: ID, date, note: "Święto" })) });
      await tx.auditLog.create({ data: { businessId: ID, actor: "system", action: "Dane demo odświeżone", details: "Codziennie w nocy wracają dane przykładowe" } });
    },
    { timeout: 45_000, maxWait: 10_000 },
  );
  return { bookings: bookings.length };
}
