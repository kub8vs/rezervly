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
        await bookingPaid(b.id, { provider: "tpay", ref: b.paymentRef, method: s.method });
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
  await expireHolds(input.businessId);
  const business = await prisma.business.findUniqueOrThrow({ where: { id: input.businessId } });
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
              code: i === 0 ? lead : newCode(), token: newToken(), businessId: business.id, serviceId: service.id, resourceId: ids[i], customerId: customer.id,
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
export async function bookingPaid(id: string, ref: { provider: string; ref?: string | null; method?: string | null }) {
  const data = { status: "PAID", paidAt: new Date(), paymentProvider: ref.provider, paymentRef: ref.ref ?? undefined, paymentMethod: ref.method ?? null, holdExpiresAt: null };
  const first = await prisma.booking.findUniqueOrThrow({ where: { id } });
  const ids = first.groupId ? (await prisma.booking.findMany({ where: { groupId: first.groupId }, select: { id: true } })).map((x) => x.id) : [id];
  let count = 0;
  try {
    let short: string[] = [];
    ({ count, short } = await prisma.$transaction(async (tx) => {
      const expired = await tx.booking.findMany({ where: { id: { in: ids }, status: "EXPIRED", voucherAmount: { gt: 0 }, voucherCode: { not: null } } });
      const r = await tx.booking.updateMany({ where: { id: { in: ids }, status: { in: ["PENDING", "EXPIRED"] } }, data });
      const miss: string[] = [];
      for (const x of expired) {
        // expireHolds oddało kwotę na bon: zdejmujemy ją jeszcze raz (jeśli bon wciąż ma saldo)
        const net = (await tx.voucherUse.aggregate({ where: { bookingId: x.id }, _sum: { amount: true } }))._sum.amount ?? 0;
        const owed = x.voucherAmount - net;
        if (owed > 0 && !(await takeFromVoucher(tx, x.voucherCode!, x.id, owed))) miss.push(x.code);
      }
      return { count: r.count, short: miss };
    }, TX));
    if (short.length) {
      await prisma.booking.updateMany({ where: { code: { in: short }, businessId: first.businessId }, data: { note: "UWAGA: opłacona po czasie, bonu nie dało się zdjąć ponownie – dopłata na miejscu" } });
      await audit(first.businessId, "system", "Płatność po czasie – bon już wykorzystany", short.join(", "), first.id);
    }
  } catch (e) {
    // zapłacił po wygaśnięciu, a termin zajął już ktoś inny: zostawiamy wpis do zwrotu
    if (!isOverlap(e)) throw e;
    await prisma.booking.updateMany({ where: { id: { in: ids } }, data: { paidAt: new Date(), paymentRef: ref.ref ?? undefined, note: "UWAGA: opłacona po czasie, termin zajęty – zrób zwrot" } });
    const b = await prisma.booking.findUniqueOrThrow({ where: { id }, include });
    await audit(b.businessId, "system", "Płatność po czasie – do zwrotu", b.code, b.id);
    return b;
  }
  const b = await prisma.booking.findUniqueOrThrow({ where: { id }, include });
  if (count) await notifyNewBooking(b, await sameGroup(b)).catch(() => {});
  if (count && b.invoiceBuyer) await issueInvoice(b).catch(() => {});
  return b;
}

/** Klient wrócił z Tpay: sprawdzamy status od razu, nie czekając na powiadomienie. */
export async function syncBooking(b: Booking & { business: Business }) {
  if (b.status !== "PENDING" || !b.paymentRef) return;
  const s = await paymentStatus(b.business, b.paymentRef).catch(() => null);
  if (s?.paid) await bookingPaid(b.id, { provider: "tpay", ref: b.paymentRef, method: s.method });
}

/**
 * Odwołanie. Bon wraca na saldo. Opłacona online: zwrot pełny, gdy klient odwołał w czasie
 * albo gdy szef wybrał zwrot w panelu (refundAmount).
 */
export async function cancelBooking(id: string, by: { actor: string; byOwner: boolean; refundAmount?: number }) {
  const b = await prisma.booking.findUniqueOrThrow({ where: { id }, include });
  if (!["PENDING", "CONFIRMED", "PAID"].includes(b.status)) return b;
  const paidOnline = b.status === "PAID" && !!b.paymentProvider && !["voucher", "onsite"].includes(b.paymentProvider);
  const toRefund = paidOnline ? Math.min(b.price, by.byOwner ? by.refundAmount ?? 0 : b.price) : 0;
  if (toRefund > 0) await refund(b.business, b.paymentRef, b.paymentProvider, toRefund);
  const upd = await prisma.booking.update({ where: { id }, data: { status: "CANCELLED", cancelledAt: new Date(), refundAmount: toRefund, holdExpiresAt: null }, include });
  await returnToVoucher(b, "Rezerwacja odwołana");
  if (b.status === "PENDING" && b.paymentRef) await expireCheckout(b.business, b.paymentRef);
  await audit(b.businessId, by.actor, "Odwołanie", `${b.code}${toRefund ? `, zwrot ${(toRefund / 100).toFixed(2)} zł` : ""}`, b.id);
  if (b.status !== "PENDING") await notifyCancelled(upd, by.byOwner).catch(() => {});
  return upd;
}
