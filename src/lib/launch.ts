// Tryb premiery i program Founding Partners. Jedno źródło prawdy (wiersz LaunchConfig "main") dla strony, API i operatora.
// Miejsce przyznaje dopiero ZAAKCEPTOWANA oferta programu + POTWIERDZONA wpłata za wdrożenie. Do tego czasu jest
// czasowo zajęte (HELD) na holdHours. Wszystkie zmiany liczby miejsc w krótkiej transakcji z blokadą wiersza konfiguracji.
import { Prisma } from "@prisma/client";
import { prisma } from "./db";
import { isProduction } from "./env";
import { today } from "./time";

export const MODES = ["FOUNDING_PARTNERS", "WAITLIST", "PUBLIC_LAUNCH"] as const;
export type Mode = (typeof MODES)[number];
export type Terms = { approved: boolean; items: string[] };
type Tx = Prisma.TransactionClient;

export async function getConfig(db: Tx | typeof prisma = prisma) {
  return (await db.launchConfig.findUnique({ where: { id: "main" } })) ?? (await db.launchConfig.upsert({ where: { id: "main" }, create: { id: "main" }, update: {} }));
}

/** Blokada wspólnego rekordu: wszystkie operacje na miejscach idą po kolei. Tylko w krótkiej transakcji, bez rozmów z bramką. */
export async function lockConfig(tx: Tx) {
  await tx.$executeRaw`INSERT INTO "LaunchConfig" ("id","updatedAt") VALUES ('main', now()) ON CONFLICT ("id") DO NOTHING`;
  await tx.$queryRaw`SELECT id FROM "LaunchConfig" WHERE id = 'main' FOR UPDATE`;
  return tx.launchConfig.findUniqueOrThrow({ where: { id: "main" } });
}

async function releaseExpired(tx: Tx) {
  const r = await tx.partnerSeat.updateMany({ where: { status: "HELD", heldUntil: { lt: new Date() } }, data: { status: "RELEASED" } });
  return r.count;
}

export async function seatCounts(db: Tx | typeof prisma = prisma) {
  const now = new Date();
  const [taken, held] = await Promise.all([
    db.partnerSeat.count({ where: { status: "TAKEN" } }),
    db.partnerSeat.count({ where: { status: "HELD", heldUntil: { gte: now } } }),
  ]);
  return { taken, held };
}

/** Cron: zwalnia wygasłe blokady miejsc. */
export async function expireSeats() {
  return prisma.$transaction(async (tx) => { await lockConfig(tx); return releaseExpired(tx); });
}

/** Ceny i zakup wracają dopiero w PUBLIC_LAUNCH, przy ORDERS_ENABLED=1 i zatwierdzonym cenniku (PRICES_APPROVED=1). */
export const pricesApproved = () => process.env.PRICES_APPROVED === "1";
export const salesOpen = (mode: Mode) => mode === "PUBLIC_LAUNCH" && pricesApproved() && (process.env.ORDERS_ENABLED === "1" || !isProduction());
/** W produkcji zbieranie danych z formularzy wymaga zatwierdzonych dokumentów (polityka prywatności, regulamin naboru). */
export const legalReady = () => !isProduction() || process.env.LEGAL_DOCS_APPROVED === "1";

export async function publicState(preview?: Mode) {
  const c = await getConfig();
  const mode = (preview ?? c.mode) as Mode;
  const s = await seatCounts();
  const free = Math.max(0, c.seatsTotal - s.taken - s.held);
  const terms = (c.terms ?? null) as Terms | null;
  const foundingOpen = mode === "FOUNDING_PARTNERS" && c.formOpen && legalReady();
  return {
    mode,
    seats: { total: c.seatsTotal, taken: s.taken, held: s.held, free },
    // ostatnie miejsce w trakcie finalizacji: prawdziwy komunikat zamiast „brak miejsc”
    lastSeatPending: free === 0 && s.held > 0,
    terms: terms?.approved ? { approved: true, items: terms.items } : null,
    formOpen: foundingOpen,
    waitlistOpen: legalReady(),
    contactOpen: legalReady(),
    salesOpen: salesOpen(mode),
    preview: !!preview,
  };
}

/** Zmiana konfiguracji przez operatora, z historią. Przejście w PUBLIC_LAUNCH nie omija blokad: ceny i zakup zależą od salesOpen. */
export async function updateConfig(actor: string, d: { mode?: Mode; seatsTotal?: number; holdHours?: number; formOpen?: boolean; terms?: Terms }) {
  return prisma.$transaction(async (tx) => {
    const c = await lockConfig(tx);
    const s = await seatCounts(tx);
    if (d.seatsTotal !== undefined && d.seatsTotal < s.taken + s.held) throw Object.assign(new Error(`Nie można zmniejszyć liczby miejsc poniżej zajętych (${s.taken + s.held}).`), { expose: true, status: 422 });
    const data: Prisma.LaunchConfigUpdateInput = { updatedBy: actor };
    const log: { field: string; before: string; after: string }[] = [];
    for (const k of ["mode", "seatsTotal", "holdHours", "formOpen", "terms"] as const) {
      if (d[k] === undefined) continue;
      const before = JSON.stringify(c[k]), after = JSON.stringify(d[k]);
      if (before === after) continue;
      (data as Record<string, unknown>)[k] = d[k];
      log.push({ field: k, before, after });
    }
    const upd = await tx.launchConfig.update({ where: { id: "main" }, data });
    for (const l of log) await tx.launchChange.create({ data: { actor, ...l } });
    return upd;
  });
}

/**
 * Akceptacja oferty programu: czasowe zajęcie miejsca (w transakcji akceptacji). Brak wolnego miejsca = odmowa
 * z prawdziwym komunikatem. Wywołujący trzyma już blokadę oferty; tu blokujemy konfigurację (zawsze jako ostatnią).
 */
export async function holdSeat(tx: Tx, orderId: string) {
  const c = await lockConfig(tx);
  await releaseExpired(tx);
  if (c.mode !== "FOUNDING_PARTNERS") throw Object.assign(new Error("Nabór Founding Partners jest zamknięty. Możesz zapisać się na listę oczekujących."), { expose: true, status: 409 });
  const s = await seatCounts(tx);
  if (s.taken + s.held >= c.seatsTotal) {
    throw Object.assign(new Error(s.held > 0 ? "Ostatnie miejsce jest właśnie finalizowane przez inną firmę. Zapisz się na listę oczekujących: odezwiemy się, jeśli się zwolni." : "Wszystkie miejsca w programie są zajęte. Zapisz się na listę oczekujących."), { expose: true, status: 409 });
  }
  return tx.partnerSeat.create({ data: { orderId, status: "HELD", heldUntil: new Date(Date.now() + c.holdHours * 3600e3) } });
}

/**
 * Wpłata za wdrożenie w programie: przyznanie miejsca. Ważna blokada albo wolne miejsce = TAKEN. Inaczej null
 * (spóźniona wpłata bez miejsca: wywołujący otwiera sprawę rozliczeniową). Po zajęciu ostatniego: tryb WAITLIST.
 * Nigdy więcej przyjętych niż seatsTotal (sprawdzane pod blokadą).
 */
export async function takeSeat(tx: Tx, orderId: string) {
  const c = await lockConfig(tx);
  await releaseExpired(tx);
  const seat = await tx.partnerSeat.findUnique({ where: { orderId } });
  if (seat?.status === "TAKEN") return seat;
  const s = await seatCounts(tx);
  const mine = seat?.status === "HELD" && seat.heldUntil && seat.heldUntil >= new Date();
  if (!mine && s.taken + s.held >= c.seatsTotal) return null;
  const upd = seat
    ? await tx.partnerSeat.update({ where: { orderId }, data: { status: "TAKEN", takenAt: new Date(), heldUntil: null } })
    : await tx.partnerSeat.create({ data: { orderId, status: "TAKEN", takenAt: new Date() } });
  if (s.taken + 1 >= c.seatsTotal && c.mode === "FOUNDING_PARTNERS") {
    await tx.launchConfig.update({ where: { id: "main" }, data: { mode: "WAITLIST", updatedBy: "system" } });
    await tx.launchChange.create({ data: { actor: "system", field: "mode", before: JSON.stringify("FOUNDING_PARTNERS"), after: JSON.stringify("WAITLIST") } });
  }
  return upd;
}

// Pomiary bez treści rozmów i danych kontaktowych: licznik zdarzenia na dzień.
export const METRICS: [string, string][] = [
  ["demo_guest", "Demo: wejście jako gość"], ["demo_owner", "Demo: wejście do panelu właściciela"], ["demo_booking", "Demo: udana rezerwacja"],
  ["assistant_open", "Asystent: otwarcie"], ["form_submit", "Formularz: zapis"], ["lead_qualified", "Zgłoszenie zakwalifikowane"],
  ["offer_sent", "Oferta wysłana"], ["offer_accepted", "Oferta przyjęta"], ["partner_active", "Aktywacja firmy"],
];
export async function countMetric(event: string) {
  const day = today("Europe/Warsaw");
  await prisma.$executeRaw`INSERT INTO "MetricDaily" ("day","event","count") VALUES (${day}, ${event}, 1) ON CONFLICT ("day","event") DO UPDATE SET "count" = "MetricDaily"."count" + 1`;
}
