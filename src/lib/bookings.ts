import { Prisma, type Booking, type Business } from "@prisma/client";
import { audit } from "./audit";
import { newCode, newToken } from "./auth";
import { prisma } from "./db";
import { issueInvoice } from "./invoices";
import { appUrl, notifyCancelled, notifyNewBooking, notifyPayLink, notifyRescheduled } from "./notify";
import { createCheckout, expireCheckout, paymentStatus, refund } from "./payments";
import { normPhone } from "./phone";
import { quoteGroup, split } from "./pricing";
import { ACTIVE, breakFor, inService } from "./slots";
import { MIN } from "./time";
import { openCase, recordPayment } from "./money";
import { isDemoTemplate } from "./demoSession";
import { countMetric } from "./launch";
import { returnToVoucher, takeFromVoucher } from "./vouchers";

export class BookingError extends Error {
  readonly expose = true;
}

export type NewBooking = {
  businessId: string;
  serviceId: string;
  start: Date;
  resourceId?: string | null;
  resourceIds?: string[] | null; // kilka stanowisk naraz (grupa): jedna płatność, kod na każde stanowisko
  name: string;
  phone: string;
  email?: string | null;
  note?: string | null;
  code?: string | null; // kod rabatowy albo bon
  payOnline?: boolean; // przy payMode = BOTH klient wybiera; z panelu = wyślij link do zapłaty
  invoice?: Prisma.InputJsonValue | null; // dane firmy do faktury
  source: "ONLINE" | "PANEL";
  createdBy?: string;
  idemKey?: string | null; // ten sam klucz = ta sama rezerwacja (ponowienie po zerwanym połączeniu albo podwójne kliknięcie)
};

const include = { business: true, service: true, resource: true } as const;

/** Termin wraca do sprzedaży, gdy klient nie zapłacił w czasie (holdMin). Wołane przed liczeniem wolnych godzin. */
export async function expireHolds(businessId: string) {
  const stale = await prisma.booking.findMany({ where: { businessId, status: "PENDING", holdExpiresAt: { lt: new Date() } }, include: { business: true } });
  for (const b of stale) {
    // ostatnia szansa: może zapłacił, a powiadomienie Tpay się spóźnia
    if (b.paymentRef) {
      const s = await paymentStatus(b.business, b.paymentRef).catch(() => null);
      if (s?.paid) {
        await bookingPaid(b.id, { provider: "tpay", ref: b.paymentRef, method: s.method, check: s });
        continue;
      }
    }
    const { count } = await prisma.booking.updateMany({ where: { id: b.id, status: "PENDING" }, data: { status: "EXPIRED" } });
    if (!count) continue;
    await returnToVoucher(b, "Rezerwacja wygasła bez płatności");
    if (b.discountCode && (!b.groupId || b.groupId === b.code)) await prisma.discountCode.updateMany({ where: { businessId, code: b.discountCode, uses: { gt: 0 } }, data: { uses: { decrement: 1 } } });
    if (b.paymentRef && (!b.groupId || b.groupId === b.code)) await expireCheckout(b.business, b.paymentRef);
  }
}

/**
 * Nowa rezerwacja: jedno stanowisko (pierwsze wolne albo wskazane) albo kilka naraz (grupa).
 * W transakcji: blokady stanowisk (advisory lock, zawsze w tej samej kolejności) → blokady/serwis/inne rezerwacje → zapis → rabat/bon.
 * Dodatkowo constraint booking_no_overlap w bazie. Dwóch klientów naraz nigdy nie dostanie tego samego terminu.
 */
export async function createBooking(input: NewBooking) {
  if (input.idemKey) {
    const again = await replay(input);
    if (again) return again;
  }
  try {
    return await createBookingOnce(input);
  } catch (e) {
    // dwa równoległe żądania z tym samym kluczem: drugie trafia na unikalny indeks i dostaje wynik pierwszego
    // (albo na blokadę terminu, który pierwsze właśnie zajęło): sprawdzamy, czy to nie nasz własny zapis
    if (input.idemKey && ((e instanceof Prisma.PrismaClientKnownRequestError && e.code === "P2002") || e instanceof BookingError)) {
      const again = await replay(input);
      if (again) return again;
    }
    throw e;
  }
}

async function replay(input: NewBooking) {
  const first = await prisma.booking.findUnique({ where: { businessId_idemKey: { businessId: input.businessId, idemKey: input.idemKey! } }, include });
  if (!first) return null;
  if (first.serviceId !== input.serviceId || first.start.getTime() !== input.start.getTime()) throw new BookingError("Ten formularz został już wysłany z innymi danymi. Odśwież stronę.");
  const list = await sameGroup(first);
  const total = list.reduce((s, x) => s + x.price, 0);
  return { booking: first, bookings: list, paymentUrl: first.status === "PENDING" ? first.paymentUrl : null, total, replayed: true as const };
}

async function createBookingOnce(input: NewBooking) {
  await expireHolds(input.businessId);
  const business = await prisma.business.findUniqueOrThrow({ where: { id: input.businessId } });
  if (isDemoTemplate(business)) throw Object.assign(new BookingError("To jest wzorzec demo. Otwórz demo jeszcze raz, żeby dostać własną kopię."), { status: 409 });
  const service = await prisma.service.findFirst({ where: { id: input.serviceId, businessId: business.id, active: true } });
  if (!service) throw new BookingError("Ta usługa nie jest już dostępna.");
  const end = new Date(input.start.getTime() + service.durationMin * MIN);
  const blockEnd = new Date(end.getTime() + breakFor(business, service) * MIN);
  const panel = input.source === "PANEL";

  const resources = (await prisma.resource.findMany({ where: { businessId: business.id, active: true }, orderBy: { sort: "asc" } })).filter((r) => !inService(r, input.start));
  const wanted = [...new Set(input.resourceIds?.filter(Boolean) ?? [])];
  // Lista prób: każda próba to zestaw stanowisk. Grupa = jeden zestaw; jedno stanowisko = kolejne wolne.
  let tries: string[][];
  if (wanted.length > 1) {
    if (wanted.some((id) => !resources.some((r) => r.id === id))) throw new BookingError("Jedno z wybranych stanowisk jest niedostępne.");
    tries = [wanted.sort()];
  } else {
    const one = wanted[0] ?? input.resourceId ?? null;
    let candidates = one ? resources.filter((r) => r.id === one) : resources;
    if (!candidates.length) throw new BookingError("Brak wolnego stanowiska.");
    // najmniej obłożone tego dnia idzie pierwsze, żeby rozkładać ruch
    if (!one && candidates.length > 1) {
      const from = new Date(input.start.getTime() - 12 * 60 * MIN);
      const to = new Date(input.start.getTime() + 12 * 60 * MIN);
      const load = await prisma.booking.groupBy({ by: ["resourceId"], where: { businessId: business.id, status: { in: ACTIVE }, start: { gte: from, lt: to } }, _count: true });
      const n = (id: string) => load.find((l) => l.resourceId === id)?._count ?? 0;
      candidates = [...candidates].sort((a, b) => n(a.id) - n(b.id));
    }
    tries = candidates.map((r) => [r.id]);
  }

  const phone = normPhone(input.phone);
  const customer = await prisma.customer.upsert({
    where: { businessId_phone: { businessId: business.id, phone } },
    create: { businessId: business.id, phone, name: input.name.trim(), email: input.email?.trim() || null },
    update: { name: input.name.trim(), ...(input.email?.trim() ? { email: input.email.trim() } : {}) },
  });

  let slowDb = false, retried = false;
  for (const [k, ids] of tries.entries()) {
    const q = await quoteGroup(business, service, ids, input.start, input.code, panel);
    if (q.error) throw new BookingError(q.error);
    const online = q.total > 0 && (panel ? !!input.payOnline : business.payMode === "ONLINE" || (business.payMode === "BOTH" && !!input.payOnline));
    const status = online ? "PENDING" : "CONFIRMED";
    const weights = q.lines.map((l) => l.list);
    const disc = split(q.discount, weights);
    // Bon: cały na jedno stanowisko, jeśli się mieści (bon na usługę = jedno stanowisko), inaczej po kolei.
    const after = q.lines.map((l, i) => l.list - disc[i]);
    const vouch = after.map(() => 0);
    let left = q.voucher?.amount ?? 0;
    const big = after.indexOf(Math.max(...after));
    if (left && left <= after[big]) { vouch[big] = left; left = 0; }
    for (let i = 0; i < after.length && left > 0; i++) { vouch[i] = Math.min(left, after[i]); left -= vouch[i]; }
    try {
      const list = await prisma.$transaction(async (tx) => {
        for (const id of ids) await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${id}))`;
        const blocked = await tx.resourceBlock.findFirst({
          where: { businessId: business.id, OR: [{ resourceId: { in: ids } }, { resourceId: null }], start: { lt: end }, end: { gt: input.start } },
        });
        if (blocked) throw new Overlap();
        const clash = await tx.booking.findFirst({ where: { resourceId: { in: ids }, status: { in: ACTIVE }, start: { lt: blockEnd }, blockEnd: { gt: input.start } } });
        if (clash) throw new Overlap();
        const lead = newCode();
        const out = [];
        for (let i = 0; i < ids.length; i++) {
          const price = q.lines[i].list - disc[i] - vouch[i];
          const b = await tx.booking.create({
            data: {
              code: i === 0 ? lead : newCode(), token: newToken(), idemKey: i === 0 ? input.idemKey ?? null : null, businessId: business.id, serviceId: service.id, resourceId: ids[i], customerId: customer.id,
              groupId: ids.length > 1 ? lead : null,
              start: input.start, end, blockEnd, name: input.name.trim(), phone: input.phone.trim(),
              email: input.email?.trim() || null, note: input.note?.trim() || null, source: input.source, createdBy: input.createdBy ?? null,
              listPrice: q.lines[i].list, discountCode: q.discountCode, discountAmount: disc[i],
              voucherCode: vouch[i] ? q.voucher!.code : null, voucherAmount: vouch[i], price, status,
              invoiceBuyer: input.invoice ?? undefined,
              holdExpiresAt: online ? new Date(Date.now() + business.holdMin * MIN) : null,
              ...(q.total === 0 && q.voucher ? { paymentProvider: "voucher", paidAt: new Date() } : {}),
            },
            include,
          });
          if (vouch[i] && !(await takeFromVoucher(tx, q.voucher!.code, b.id, vouch[i]))) throw new BookingError("Ten bon został właśnie wykorzystany.");
          out.push(b);
        }
        if (q.discountCode) {
          const { count } = await tx.discountCode.updateMany({
            where: { businessId: business.id, code: q.discountCode, OR: [{ maxUses: null }, { uses: { lt: tx.discountCode.fields.maxUses } }] },
            data: { uses: { increment: 1 } },
          });
          if (!count) throw new BookingError("Ten kod rabatowy właśnie się wyczerpał.");
        }
        return out;
      }, TX);
      const booking = list[0];
      if (business.demo && business.demoExpiresAt) {
        // sesja demo: zapamiętujemy ostatnią rezerwację gościa (przełącznik Gość / Właściciel) i liczymy zdarzenie bez danych osobowych
        await prisma.business.update({ where: { id: business.id }, data: { demoLastCode: booking.code } }).catch(() => {});
        if (input.source === "ONLINE") await countMetric("demo_booking").catch(() => {});
      }
      const codes = list.map((x) => x.code);
      if (input.createdBy) await audit(business.id, input.createdBy, "Nowa rezerwacja", `${codes.join(", ")} ${booking.name}`, booking.id);
      if (online) {
        const back = `${appUrl()}/r/${business.slug}/rezerwacja/${booking.code}?t=${booking.token}`;
        try {
          const c = await createCheckout(business, { amount: q.total, description: `${business.name} ${booking.code}: ${service.name}${list.length > 1 ? ` ×${list.length}` : ""}`, hidden: `B:${booking.id}`, email: booking.email, name: booking.name, phone: booking.phone, success: back, error: back + "&anulowano=1" });
          await prisma.booking.updateMany({ where: { id: { in: list.map((x) => x.id) } }, data: { paymentProvider: c.provider, paymentRef: c.ref, paymentUrl: c.url } });
          const upd = await prisma.booking.findUniqueOrThrow({ where: { id: booking.id }, include });
          if (panel) await notifyPayLink(upd, c.url.startsWith("/") ? appUrl() + c.url : c.url, q.total).catch(() => {});
          return { booking: upd, bookings: list, paymentUrl: c.url, total: q.total };
        } catch (e) {
          // nie da się utworzyć płatności: zwalniamy termin od razu
          await prisma.booking.updateMany({ where: { id: { in: list.map((x) => x.id) } }, data: { status: "EXPIRED" } });
          for (const x of list) await returnToVoucher(x, "Błąd płatności");
          throw e;
        }
      }
      await notifyNewBooking(booking, list).catch(() => {});
      return { booking, bookings: list, paymentUrl: null as string | null, total: q.total };
    } catch (e) {
      if (e instanceof Overlap || isOverlap(e)) continue;
      if (isTxTimeout(e)) { slowDb = true; if (!retried) { retried = true; tries.splice(k + 1, 0, ids); } continue; }
      throw e;
    }
  }
  if (slowDb) { throw new BookingError("System chwilę dłużej odpowiada. Spróbuj jeszcze raz za kilka sekund."); }
  throw new BookingError(wanted.length > 1 ? "Któreś z wybranych stanowisk właśnie się zajęło. Wybierz inną godzinę." : "Ktoś właśnie zajął ten termin. Wybierz inną godzinę.");
}

/** Rezerwacje z tej samej płatności (grupa) albo pojedyncza. */
export async function sameGroup<T extends Booking>(b: T) {
  return b.groupId ? prisma.booking.findMany({ where: { groupId: b.groupId }, orderBy: { createdAt: "asc" }, include }) : [await prisma.booking.findUniqueOrThrow({ where: { id: b.id }, include })];
}

/**
 * Zmiana terminu (klient z linku albo recepcja). Grupa przenosi się w całości. Te same stanowiska, chyba że recepcja wskaże inne
 * (tylko pojedyncza rezerwacja). Kolizje pilnuje transakcja z blokadą + constraint w bazie.
 */
export async function rescheduleBooking(id: string, start: Date, opts: { actor: string; resourceId?: string | null; panel: boolean }) {
  const b0 = await prisma.booking.findUniqueOrThrow({ where: { id }, include });
  const list = await sameGroup(b0);
  if (list.some((x) => !["PENDING", "CONFIRMED", "PAID"].includes(x.status))) throw new BookingError("Tej rezerwacji nie da się już przenieść.");
  const business = b0.business;
  const dur = b0.end.getTime() - b0.start.getTime();
  const pad = b0.blockEnd.getTime() - b0.end.getTime();
  const end = new Date(start.getTime() + dur);
  const blockEnd = new Date(end.getTime() + pad);
  const moveTo = list.length === 1 && opts.resourceId ? opts.resourceId : null;
  if (moveTo) {
    const r = await prisma.resource.findFirst({ where: { id: moveTo, businessId: business.id, active: true } });
    if (!r || inService(r, start)) throw new BookingError("To stanowisko jest niedostępne.");
  }
  const ids = list.map((x) => (moveTo ?? x.resourceId));
  try {
    await prisma.$transaction(async (tx) => {
      for (const rid of [...ids].sort()) await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${rid}))`;
      const blocked = await tx.resourceBlock.findFirst({ where: { businessId: business.id, OR: [{ resourceId: { in: ids } }, { resourceId: null }], start: { lt: end }, end: { gt: start } } });
      if (blocked) throw new Overlap();
      const clash = await tx.booking.findFirst({ where: { resourceId: { in: ids }, id: { notIn: list.map((x) => x.id) }, status: { in: ACTIVE }, start: { lt: blockEnd }, blockEnd: { gt: start } } });
      if (clash) throw new Overlap();
      for (const x of list) await tx.booking.update({ where: { id: x.id }, data: { start, end, blockEnd, remindedAt: null, remind2hAt: null, ...(moveTo ? { resourceId: moveTo } : {}) } });
    }, TX);
  } catch (e) {
    if (e instanceof Overlap || isOverlap(e)) throw new BookingError("Ten termin jest już zajęty. Wybierz inny.");
    if (isTxTimeout(e)) throw new BookingError("System chwilę dłużej odpowiada. Spróbuj jeszcze raz za kilka sekund.");
    throw e;
  }
  const from = `${b0.start.toISOString()}`;
  await audit(business.id, opts.actor, "Zmiana terminu", `${list.map((x) => x.code).join(", ")}: ${from.slice(0, 16)} → ${start.toISOString().slice(0, 16)} UTC`, b0.id);
  const upd = await prisma.booking.findUniqueOrThrow({ where: { id }, include });
  await notifyRescheduled(upd, b0.start).catch(() => {});
  return upd;
}

class Overlap extends Error {}

/** Darmowa baza potrafi się budzić kilka sekund: dłuższe czekanie na połączenie i na transakcję. */
export const TX = { maxWait: 10_000, timeout: 15_000 };
/** P2028: transakcja wygasła (wycofana w całości, bon i kod też), można spróbować jeszcze raz. */
function isTxTimeout(e: unknown) {
  return e instanceof Prisma.PrismaClientKnownRequestError && e.code === "P2028";
}

function isOverlap(e: unknown) {
  const s = String((e as { message?: string })?.message ?? e);
  return (e instanceof Prisma.PrismaClientKnownRequestError || e instanceof Prisma.PrismaClientUnknownRequestError) && (s.includes("booking_no_overlap") || s.includes("23P01"));
}

/** Płatność potwierdzona (powiadomienie Tpay, powrót klienta albo bramka testowa). Idempotentne. */
type PayCheck = { amount: number | null; currency: string | null; hidden: string | null; ref?: string | null };

/**
 * Wpłata za rezerwację (cała grupa naraz). Bezpieczne przy powtórzonych powiadomieniach i równoległej synchronizacji:
 * wiersze blokujemy FOR UPDATE, a wpłatę zapisujemy w księdze raz (PaymentEvent provider+ref).
 * Weryfikacja Tpay: kwota (grosze), waluta PLN i opis ukryty B:<id> muszą się zgadzać, inaczej sprawa do wyjaśnienia.
 * Wpłata po czasie (EXPIRED): jeśli termin jest wolny i bon da się zdjąć ponownie, rezerwacja wraca jako opłacona.
 * Jeśli termin zajął ktoś inny albo bonu już nie ma: nie zabieramy terminu następnemu klientowi i nie potwierdzamy
 * rezerwacji z niedopłaconym bonem. Zapisujemy wpłatę i otwieramy sprawę (zwrot albo dopłata), którą zamyka człowiek.
 */
export async function bookingPaid(id: string, ref: { provider: string; ref?: string | null; method?: string | null; check?: PayCheck }) {
  const first = await prisma.booking.findUniqueOrThrow({ where: { id } });
  const group = first.groupId ? await prisma.booking.findMany({ where: { groupId: first.groupId, businessId: first.businessId } }) : [first];
  const ids = group.map((x) => x.id);
  const expected = group.reduce((s, x) => s + x.price, 0);
  const payRef = ref.ref ?? first.paymentRef ?? `test:${first.id}`;

  if (ref.check) {
    const c = ref.check;
    const bad = c.amount !== expected ? `kwota ${c.amount == null ? "?" : (c.amount / 100).toFixed(2)} zł zamiast ${(expected / 100).toFixed(2)} zł`
      : (c.currency ?? "PLN").toUpperCase() !== "PLN" ? `waluta ${c.currency}`
      : c.hidden && c.hidden !== `B:${first.id}` && !ids.some((x) => c.hidden === `B:${x}`) ? `opis transakcji ${c.hidden}` : null;
    if (bad) {
      await openCase({ businessId: first.businessId, bookingId: first.id, kind: "AMOUNT_MISMATCH", amount: c.amount ?? 0, reason: `Tpay ${payRef}: ${bad}. Rezerwacja NIE została potwierdzona.`, by: "system" });
      return prisma.booking.findUniqueOrThrow({ where: { id }, include });
    }
  }

  const data = { status: "PAID", paidAt: new Date(), paymentProvider: ref.provider, paymentRef: ref.ref ?? undefined, paymentMethod: ref.method ?? null, holdExpiresAt: null };
  let count = 0;
  let late: null | "taken" | "voucher" = null;
  try {
    count = await prisma.$transaction(async (tx) => {
      // kolejność blokad: zawsze po id rosnąco (jak przy tworzeniu), żeby dwie synchronizacje się nie zakleszczyły
      await tx.$queryRaw`SELECT id FROM "Booking" WHERE id = ANY(${[...ids].sort()}) ORDER BY id FOR UPDATE`;
      const rows = await tx.booking.findMany({ where: { id: { in: ids } } });
      if (rows.every((x) => x.status === "PAID")) {
        // recepcja przyjęła już płatność na miejscu, a gość mimo to zapłacił online: dwie wpłaty, jedna do zwrotu
        if (ref.provider !== "onsite" && rows.some((x) => x.paymentProvider === "onsite")) {
          const fresh = await recordPayment({ businessId: first.businessId, provider: ref.provider, ref: payRef, kind: "PAID", amount: ref.check?.amount ?? expected, bookingId: first.id }, tx);
          if (fresh) await openCase({ businessId: first.businessId, bookingId: first.id, kind: "LATE_PAYMENT", amount: ref.check?.amount ?? expected, reason: `${first.code}: gość zapłacił online (${payRef}), a płatność na miejscu była już przyjęta. Zwróć jedną z wpłat.`, by: "system" }, tx);
        }
        return 0; // już zaksięgowane (powtórka)
      }
      const fresh = await recordPayment({ businessId: first.businessId, provider: ref.provider, ref: payRef, kind: "PAID", amount: ref.check?.amount ?? expected, bookingId: first.id }, tx);
      if (!fresh && rows.some((x) => x.status !== "PENDING" && x.status !== "EXPIRED")) return 0;
      const expired = rows.filter((x) => x.status === "EXPIRED");
      for (const x of expired) {
        if (!(x.voucherAmount > 0 && x.voucherCode)) continue;
        const net = (await tx.voucherUse.aggregate({ where: { bookingId: x.id }, _sum: { amount: true } }))._sum.amount ?? 0;
        const owed = x.voucherAmount - net;
        if (owed > 0 && !(await takeFromVoucher(tx, x.voucherCode, x.id, owed))) throw new VoucherShort();
      }
      const r = await tx.booking.updateMany({ where: { id: { in: ids }, status: { in: ["PENDING", "EXPIRED"] } }, data });
      return r.count;
    }, TX);
  } catch (e) {
    if (e instanceof VoucherShort) late = "voucher";
    else if (isOverlap(e)) late = "taken";
    else throw e;
  }
  if (late) {
    // wpłata zapisana w księdze i na rezerwacji, ale rezerwacja zostaje nieaktywna (termin nie wraca kosztem innego klienta)
    await recordPayment({ businessId: first.businessId, provider: ref.provider, ref: payRef, kind: "PAID", amount: ref.check?.amount ?? expected, bookingId: first.id });
    await prisma.booking.updateMany({ where: { id: { in: ids } }, data: { paidAt: new Date(), paymentProvider: ref.provider, paymentRef: ref.ref ?? undefined, paymentMethod: ref.method ?? null } });
    await openCase({
      businessId: first.businessId, bookingId: first.id, kind: late === "taken" ? "LATE_PAYMENT" : "VOUCHER_SHORT", amount: ref.check?.amount ?? expected, by: "system",
      reason: late === "taken" ? `Klient zapłacił po czasie (${first.code}), a termin zajął już ktoś inny. Zaproponuj inny termin albo zrób zwrot.` : `Klient zapłacił po czasie (${first.code}), ale bon ${first.voucherCode} został w międzyczasie wykorzystany. Ustal dopłatę albo zrób zwrot.`,
    });
    return prisma.booking.findUniqueOrThrow({ where: { id }, include });
  }
  const b = await prisma.booking.findUniqueOrThrow({ where: { id }, include });
  if (count) await notifyNewBooking(b, await sameGroup(b)).catch(() => {});
  if (count && b.invoiceBuyer) await issueInvoice(b).catch(() => {});
  return b;
}

class VoucherShort extends Error {}

/** Klient wrócił z Tpay: sprawdzamy status od razu, nie czekając na powiadomienie. */
export async function syncBooking(b: Booking & { business: Business }) {
  if (b.status !== "PENDING" || !b.paymentRef) return;
  const s = await paymentStatus(b.business, b.paymentRef).catch(() => null);
  if (s?.paid) await bookingPaid(b.id, { provider: "tpay", ref: b.paymentRef, method: s.method, check: s });
}

/**
 * Odwołanie. Bon wraca na saldo. Opłacona online: zwrot pełny, gdy klient odwołał w czasie
 * albo gdy szef wybrał zwrot w panelu (refundAmount).
 */
export async function cancelBooking(id: string, by: { actor: string; byOwner: boolean; refundAmount?: number }) {
  const b = await prisma.booking.findUniqueOrThrow({ where: { id }, include });
  if (!["PENDING", "CONFIRMED", "PAID"].includes(b.status)) return Object.assign(b, { refundError: null as string | null });
  const paidOnline = b.status === "PAID" && !!b.paymentProvider && !["voucher", "onsite"].includes(b.paymentProvider);
  // Zwrot online nigdy więcej niż zapłacono online (część z bonu wraca na bon, nie w pieniądzach).
  const toRefund = paidOnline ? Math.max(0, Math.min(b.price - b.refundAmount, by.byOwner ? by.refundAmount ?? 0 : b.price)) : 0;
  // Zapłacone gotówką/kartą na miejscu: system NIE zapisuje zwrotu sam. Otwiera sprawę; zwrot liczy się dopiero,
  // gdy osoba wydająca pieniądze potwierdzi to w panelu (Finanse → Sprawy).
  const paidOnsite = b.status === "PAID" && b.paymentProvider === "onsite" && b.price > 0;
  // zmieniamy status warunkowo: dwa równoległe odwołania nie zrobią dwóch zwrotów
  const { count } = await prisma.booking.updateMany({ where: { id, status: b.status }, data: { status: "CANCELLED", cancelledAt: new Date(), holdExpiresAt: null } });
  if (!count) return Object.assign(await prisma.booking.findUniqueOrThrow({ where: { id }, include }), { refundError: null as string | null });
  let refundError: string | null = null;
  if (toRefund > 0) {
    try {
      await refund(b.business, b.paymentRef, b.paymentProvider, toRefund);
      await prisma.booking.update({ where: { id }, data: { refundAmount: { increment: toRefund } } });
      await recordPayment({ businessId: b.businessId, provider: b.paymentProvider!, ref: `${b.paymentRef ?? b.id}:zwrot:${b.id}`, kind: "REFUND", amount: toRefund, bookingId: b.id });
    } catch (e) {
      // Tpay odrzucił zwrot (albo nie odpowiedział): rezerwacja zostaje odwołana (termin wraca do sprzedaży),
      // ale pieniądze NIE są oznaczone jako oddane. Otwieramy sprawę, którą szef zamyka po ręcznym zwrocie.
      refundError = String((e as Error)?.message ?? e).slice(0, 200);
      console.error(`[zwrot] ${b.code}: ${refundError}`);
      await openCase({ businessId: b.businessId, bookingId: b.id, kind: "REFUND_FAILED", amount: toRefund, reason: `Odwołana ${b.code}: zwrot ${(toRefund / 100).toFixed(2)} zł w Tpay nie przeszedł (${refundError}). Zrób zwrot ręcznie w panelu Tpay i potwierdź.`, by: by.actor });
    }
  }
  if (paidOnsite && (!by.byOwner || (by.refundAmount ?? 0) > 0)) {
    await openCase({ businessId: b.businessId, bookingId: b.id, kind: "CASH_REFUND", amount: Math.min(b.price, by.byOwner ? by.refundAmount ?? b.price : b.price), reason: `Odwołana ${b.code} była zapłacona na miejscu (${b.paymentMethod ?? "gotówka/karta"}). Oddaj pieniądze i potwierdź.`, by: by.actor });
  }
  const upd = await prisma.booking.findUniqueOrThrow({ where: { id }, include });
  await returnToVoucher(b, "Rezerwacja odwołana");
  if (b.status === "PENDING" && b.paymentRef) await expireCheckout(b.business, b.paymentRef);
  await audit(b.businessId, by.actor, "Odwołanie", `${b.code}${toRefund ? (refundError ? `, ZWROT ${(toRefund / 100).toFixed(2)} zł NIEUDANY – sprawa w „Sprawach”` : `, zwrot ${(toRefund / 100).toFixed(2)} zł`) : ""}`, b.id);
  if (b.status !== "PENDING") await notifyCancelled(upd, by.byOwner).catch(() => {});
  return Object.assign(upd, { refundError });
}
