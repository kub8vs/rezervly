import type { Prisma, Service } from "@prisma/client";
import { prisma } from "./db";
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

export function netOf(gross: number, vat: number) {
  const net = Math.round(gross / (1 + vat / 100));
  return { net, vat: gross - net };
}
