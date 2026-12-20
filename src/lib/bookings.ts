import { Prisma, type Booking, type Business } from "@prisma/client";
import { audit } from "./audit";
import { newCode, newToken } from "./auth";
import { prisma } from "./db";
import { appUrl, notifyCancelled, notifyNewBooking } from "./notify";
import { createCheckout, expireCheckout, paymentStatus, refund } from "./payments";
import { normPhone } from "./phone";
import { quote } from "./pricing";
import { ACTIVE, breakFor } from "./slots";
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
  name: string;
  phone: string;
  email?: string | null;
  note?: string | null;
  code?: string | null; // kod rabatowy albo bon
  payOnline?: boolean; // przy payMode = BOTH klient wybiera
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
    if (b.discountCode) await prisma.discountCode.updateMany({ where: { businessId, code: b.discountCode, uses: { gt: 0 } }, data: { uses: { decrement: 1 } } });
    if (b.paymentRef) await expireCheckout(b.business, b.paymentRef);
  }
}

/**
 * Nowa rezerwacja na pierwszym wolnym stanowisku (albo wskazanym).
 * W transakcji: blokada stanowiska (advisory lock) → sprawdzenie blokad i innych rezerwacji → zapis → rabat/bon.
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

  const q = await quote(business.id, service, input.code, panel);
  if (q.error) throw new BookingError(q.error);
  const online = !panel && q.total > 0 && (business.payMode === "ONLINE" || (business.payMode === "BOTH" && !!input.payOnline));
  const status = online ? "PENDING" : "CONFIRMED";

  const phone = normPhone(input.phone);
  const customer = await prisma.customer.upsert({
    where: { businessId_phone: { businessId: business.id, phone } },
    create: { businessId: business.id, phone, name: input.name.trim(), email: input.email?.trim() || null },
    update: { name: input.name.trim(), ...(input.email?.trim() ? { email: input.email.trim() } : {}) },
  });

  const resources = await prisma.resource.findMany({ where: { businessId: business.id, active: true }, orderBy: { sort: "asc" } });
  let candidates = input.resourceId ? resources.filter((r) => r.id === input.resourceId) : resources;
  if (!candidates.length) throw new BookingError("Brak wolnego stanowiska.");
  // najmniej obłożone tego dnia idzie pierwsze, żeby rozkładać ruch
  if (!input.resourceId && candidates.length > 1) {
    const from = new Date(input.start.getTime() - 12 * 60 * MIN);
    const to = new Date(input.start.getTime() + 12 * 60 * MIN);
    const load = await prisma.booking.groupBy({ by: ["resourceId"], where: { businessId: business.id, status: { in: ACTIVE }, start: { gte: from, lt: to } }, _count: true });
    const n = (id: string) => load.find((l) => l.resourceId === id)?._count ?? 0;
    candidates = [...candidates].sort((a, b) => n(a.id) - n(b.id));
  }

  for (const r of candidates) {
    try {
      const booking = await prisma.$transaction(async (tx) => {
        await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${r.id}))`;
        const blocked = await tx.resourceBlock.findFirst({
          where: { businessId: business.id, OR: [{ resourceId: r.id }, { resourceId: null }], start: { lt: end }, end: { gt: input.start } },
        });
        if (blocked) throw new Overlap();
        const clash = await tx.booking.findFirst({ where: { resourceId: r.id, status: { in: ACTIVE }, start: { lt: blockEnd }, blockEnd: { gt: input.start } } });
        if (clash) throw new Overlap();
        const b = await tx.booking.create({
          data: {
            code: newCode(), token: newToken(), businessId: business.id, serviceId: service.id, resourceId: r.id, customerId: customer.id,
            start: input.start, end, blockEnd, name: input.name.trim(), phone: input.phone.trim(),
            email: input.email?.trim() || null, note: input.note?.trim() || null, source: input.source, createdBy: input.createdBy ?? null,
            listPrice: q.list, discountCode: q.discountCode, discountAmount: q.discount,
            voucherCode: q.voucher?.code ?? null, voucherAmount: q.voucher?.amount ?? 0, price: q.total, status,
            holdExpiresAt: online ? new Date(Date.now() + business.holdMin * MIN) : null,
            ...(q.total === 0 && q.voucher ? { paymentProvider: "voucher", paidAt: new Date() } : {}),
          },
          include,
        });
        if (q.discountCode) {
          const { count } = await tx.discountCode.updateMany({
            where: { businessId: business.id, code: q.discountCode, OR: [{ maxUses: null }, { uses: { lt: tx.discountCode.fields.maxUses } }] },
            data: { uses: { increment: 1 } },
          });
          if (!count) throw new BookingError("Ten kod rabatowy właśnie się wyczerpał.");
        }
        if (q.voucher && !(await takeFromVoucher(tx, q.voucher.code, b.id, q.voucher.amount))) throw new BookingError("Ten bon został właśnie wykorzystany.");
        return b;
      });
      if (input.createdBy) await audit(business.id, input.createdBy, "Nowa rezerwacja", `${booking.code} ${booking.name}`, booking.id);
      if (online) {
        const back = `${appUrl()}/r/${business.slug}/rezerwacja/${booking.code}?t=${booking.token}`;
        try {
          const c = await createCheckout(business, { amount: booking.price, description: `${business.name} ${booking.code}: ${service.name}`, hidden: `B:${booking.id}`, email: booking.email, name: booking.name, phone: booking.phone, success: back, error: back + "&anulowano=1" });
          const upd = await prisma.booking.update({ where: { id: booking.id }, data: { paymentProvider: c.provider, paymentRef: c.ref, paymentUrl: c.url }, include });
          return { booking: upd, paymentUrl: c.url };
        } catch (e) {
          // nie da się utworzyć płatności: zwalniamy termin od razu
          await prisma.booking.update({ where: { id: booking.id }, data: { status: "EXPIRED" } });
          await returnToVoucher(booking, "Błąd płatności");
          throw e;
        }
      }
      await notifyNewBooking(booking).catch(() => {});
      return { booking, paymentUrl: null as string | null };
    } catch (e) {
      if (e instanceof Overlap || isOverlap(e)) continue;
      throw e;
    }
  }
  throw new BookingError("Ktoś właśnie zajął ten termin. Wybierz inną godzinę.");
}

class Overlap extends Error {}

function isOverlap(e: unknown) {
  const s = String((e as { message?: string })?.message ?? e);
  return (e instanceof Prisma.PrismaClientKnownRequestError || e instanceof Prisma.PrismaClientUnknownRequestError) && (s.includes("booking_no_overlap") || s.includes("23P01"));
}

/** Płatność potwierdzona (powiadomienie Tpay, powrót klienta albo bramka testowa). Idempotentne. */
export async function bookingPaid(id: string, ref: { provider: string; ref?: string | null; method?: string | null }) {
  const data = { status: "PAID", paidAt: new Date(), paymentProvider: ref.provider, paymentRef: ref.ref ?? undefined, paymentMethod: ref.method ?? null, holdExpiresAt: null };
  let count = 0;
  try {
    ({ count } = await prisma.booking.updateMany({ where: { id, status: { in: ["PENDING", "EXPIRED"] } }, data }));
  } catch (e) {
    // zapłacił po wygaśnięciu, a termin zajął już ktoś inny: zostawiamy wpis do zwrotu
    if (!isOverlap(e)) throw e;
    const b = await prisma.booking.update({ where: { id }, data: { paidAt: new Date(), paymentRef: ref.ref ?? undefined, note: "UWAGA: opłacona po czasie, termin zajęty – zrób zwrot" }, include });
    await audit(b.businessId, "system", "Płatność po czasie – do zwrotu", b.code, b.id);
    return b;
  }
  const b = await prisma.booking.findUniqueOrThrow({ where: { id }, include });
  if (count) await notifyNewBooking(b).catch(() => {});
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
  const paidOnline = b.status === "PAID" && b.paymentProvider !== "voucher";
  const toRefund = paidOnline ? Math.min(b.price, by.byOwner ? by.refundAmount ?? 0 : b.price) : 0;
  if (toRefund > 0) await refund(b.business, b.paymentRef, b.paymentProvider, toRefund);
  const upd = await prisma.booking.update({ where: { id }, data: { status: "CANCELLED", cancelledAt: new Date(), refundAmount: toRefund, holdExpiresAt: null }, include });
  await returnToVoucher(b, "Rezerwacja odwołana");
  if (b.status === "PENDING" && b.paymentRef) await expireCheckout(b.business, b.paymentRef);
  await audit(b.businessId, by.actor, "Odwołanie", `${b.code}${toRefund ? `, zwrot ${(toRefund / 100).toFixed(2)} zł` : ""}`, b.id);
  if (b.status !== "PENDING") await notifyCancelled(upd, by.byOwner).catch(() => {});
  return upd;
}
