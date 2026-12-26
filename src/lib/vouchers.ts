import { randomInt } from "crypto";
import type { Booking, Business, Prisma, Voucher } from "@prisma/client";
import { prisma } from "./db";
import { appUrl, sendEmail, voucherMail } from "./notify";
import { createCheckout, paymentStatus } from "./payments";

// Bony podarunkowe (z 2Real): zakup online albo sprzedaż w panelu, kod wpisywany przy rezerwacji.
// Rodzaje: AMOUNT (na kwotę, schodzi częściami) i SERVICE (na konkretną usługę, jedno użycie).

const ALPHA = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
const part = (n: number) => Array.from({ length: n }, () => ALPHA[randomInt(ALPHA.length)]).join("");
export const voucherCode = () => `RZ-${part(4)}-${part(4)}`;
/** Klient może wpisać kod bez myślników i małymi literami. */
export const cleanVoucher = (s: string) => {
  const c = s.toUpperCase().replace(/[^A-Z0-9]/g, "");
  return /^RZ[A-Z0-9]{8}$/.test(c) ? `RZ-${c.slice(2, 6)}-${c.slice(6)}` : null;
};

type Tx = Prisma.TransactionClient | typeof prisma;

export async function usableVoucher(businessId: string, code?: string | null, now = new Date(), tx: Tx = prisma) {
  const c = code ? cleanVoucher(code) : null;
  if (!c) return null;
  const v = await tx.voucher.findUnique({ where: { code: c } });
  if (!v || v.businessId !== businessId) return null;
  if (v.status === "PENDING") return { v, error: "Ten bon nie jest jeszcze opłacony." };
  if (v.status !== "ACTIVE" || v.balance <= 0) return { v, error: "Ten bon jest już wykorzystany." };
  if (v.validUntil < now) return { v, error: "Ten bon stracił ważność." };
  return { v, error: null };
}

export function voucherTitle(v: Pick<Voucher, "kind" | "value"> & { service?: { name: string } | null }) {
  return v.kind === "SERVICE" ? v.service?.name ?? "Usługa" : `${(v.value / 100).toFixed(0)} zł do wykorzystania`;
}

export type VoucherInput = {
  kind: "AMOUNT" | "SERVICE";
  serviceId?: string | null;
  amount?: number | null; // grosze, przy AMOUNT
  recipient?: string | null;
  message?: string | null;
  buyerName: string;
  buyerEmail?: string | null;
  buyerPhone?: string | null;
  invoice?: Prisma.InputJsonValue | null; // dane firmy do faktury
};

async function valueOf(b: Business, i: VoucherInput) {
  if (i.kind === "SERVICE") {
    const s = await prisma.service.findFirst({ where: { id: i.serviceId ?? "", businessId: b.id, active: true } });
    if (!s || s.price <= 0) throw Object.assign(new Error("Wybierz usługę z ceną."), { expose: true });
    return s.price;
  }
  const a = Math.round(Number(i.amount));
  if (!Number.isFinite(a) || a < 2000 || a > 500000) throw Object.assign(new Error("Kwota bonu: od 20 do 5000 zł."), { expose: true });
  return a;
}

/** Nowy bon. Panel: od razu aktywny (zapłacone na miejscu). Online: PENDING + płatność Tpay. */
export async function createVoucher(b: Business, i: VoucherInput, opts: { source: "ONLINE" | "PANEL"; createdBy?: string; price?: number }) {
  const value = await valueOf(b, i);
  let code = voucherCode();
  for (let n = 0; n < 5 && (await prisma.voucher.findUnique({ where: { code } })); n++) code = voucherCode();
  const until = new Date();
  until.setMonth(until.getMonth() + b.voucherMonths);
  const v = await prisma.voucher.create({
    data: {
      businessId: b.id, code, kind: i.kind, serviceId: i.kind === "SERVICE" ? i.serviceId : null, value, balance: value,
      price: opts.price ?? value, recipient: i.recipient?.trim() || null, message: i.message?.trim() || null,
      buyerName: i.buyerName.trim(), buyerEmail: i.buyerEmail?.trim().toLowerCase() || null, buyerPhone: i.buyerPhone?.trim() || null,
      source: opts.source, createdBy: opts.createdBy ?? null, validUntil: until, invoiceBuyer: i.invoice ?? undefined,
    },
  });
  if (opts.source === "PANEL") return { voucher: await voucherPaid(v.id, { provider: "onsite", method: "ONSITE" }), checkoutUrl: null };
  const back = `${appUrl()}/r/${b.slug}/bon/${v.id}`;
  const c = await createCheckout(b, { amount: v.price, description: `${b.name}: bon ${code}`, hidden: `V:${v.id}`, email: v.buyerEmail, name: v.buyerName, phone: v.buyerPhone, success: back, error: back + "?anulowano=1" });
  await prisma.voucher.update({ where: { id: v.id }, data: { paymentProvider: c.provider, paymentRef: c.ref } });
  return { voucher: v, checkoutUrl: c.url };
}

/** Opłacony: aktywacja + mail z kodem (raz; idempotentne przy podwójnym powiadomieniu Tpay). */
export async function voucherPaid(id: string, ref: { provider: string; ref?: string | null; method?: string | null }) {
  const { count } = await prisma.voucher.updateMany({
    where: { id, status: "PENDING" },
    data: { status: "ACTIVE", paidAt: new Date(), paymentProvider: ref.provider, paymentRef: ref.ref ?? undefined, paymentMethod: ref.method ?? null },
  });
  const v = await prisma.voucher.findUniqueOrThrow({ where: { id }, include: { business: true, service: true } });
  if (count && v.invoiceBuyer) {
    const { issueVoucherInvoice } = await import("./invoices");
    await issueVoucherInvoice(v).catch(() => {});
  }
  if (count && v.buyerEmail) {
    const m = voucherMail(v.business, v, voucherTitle(v));
    await sendEmail(v.buyerEmail, m.subject, m.html, v.business.email, { biz: v.business }).catch(() => {});
  }
  return v;
}

/** Sprawdzenie płatności po powrocie z Tpay (gdy powiadomienie jeszcze nie doszło). */
export async function syncVoucher(v: Voucher & { business: Business }) {
  if (v.status !== "PENDING" || !v.paymentRef) return v;
  const s = await paymentStatus(v.business, v.paymentRef);
  if (s?.paid) await voucherPaid(v.id, { provider: "tpay", ref: v.paymentRef, method: s.method });
  return v;
}

/** Zdejmuje kwotę z bonu dla rezerwacji (atomowo: saldo nie zejdzie poniżej zera). SERVICE: zdejmuje całość. */
export async function takeFromVoucher(tx: Tx, code: string, bookingId: string, amount: number) {
  if (amount <= 0) return true;
  const v = await tx.voucher.findUnique({ where: { code } });
  if (!v) return false;
  const take = v.kind === "SERVICE" ? v.balance : amount;
  const { count } = await tx.voucher.updateMany({ where: { id: v.id, status: "ACTIVE", balance: { gte: take } }, data: { balance: { decrement: take } } });
  if (!count) return false;
  await tx.voucherUse.create({ data: { voucherId: v.id, bookingId, amount: take, note: "Rezerwacja" } });
  await tx.voucher.updateMany({ where: { id: v.id, balance: 0 }, data: { status: "USED" } });
  return true;
}

/** Oddaje na bon to, co zdjęła rezerwacja (odwołanie, wygaśnięcie). Idempotentne. */
export async function returnToVoucher(b: Pick<Booking, "id" | "voucherCode">, note: string) {
  if (!b.voucherCode) return 0;
  const uses = await prisma.voucherUse.findMany({ where: { bookingId: b.id } });
  const net = uses.reduce((s, u) => s + u.amount, 0);
  if (net <= 0) return 0;
  const v = await prisma.voucher.findUnique({ where: { id: uses[0].voucherId } });
  if (!v) return 0;
  await prisma.$transaction([
    prisma.voucher.update({ where: { id: v.id }, data: { balance: { increment: net }, status: v.status === "CANCELLED" ? "CANCELLED" : "ACTIVE" } }),
    prisma.voucherUse.create({ data: { voucherId: v.id, bookingId: b.id, amount: -net, note } }),
  ]);
  return net;
}
