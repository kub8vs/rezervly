import { Prisma, type Booking, type Business, type Voucher } from "@prisma/client";
import { z } from "zod";
import { open } from "./crypto";
import { prisma } from "./db";

// Faktury VAT przez Fakturownię firmy: Panel → Ustawienia → Faktury (domena konta + token API).
// Token: Fakturownia → Ustawienia → Ustawienia konta → Integracja → Kod autoryzacyjny API.

type Creds = Pick<Business, "invoiceDomain" | "invoiceToken">;
export const invoicesLive = (b: Creds) => !!(b.invoiceDomain && b.invoiceToken);
const host = (b: Creds) => {
  const d = (b.invoiceDomain ?? "").trim().replace(/\/+$/, "");
  return /^https?:\/\//.test(d) ? d : `https://${d}`;
};

/** Suma kontrolna polskiego NIP. */
export function nipValid(raw: string) {
  const d = raw.replace(/\D/g, "");
  if (d.length !== 10) return false;
  const w = [6, 5, 7, 2, 3, 4, 5, 6, 7];
  const sum = w.reduce((s, x, i) => s + x * Number(d[i]), 0) % 11;
  return sum !== 10 && sum === Number(d[9]);
}

export const InvoiceBuyer = z.object({
  nip: z.string().trim().refine(nipValid, "Sprawdź NIP (10 cyfr)."),
  company: z.string().trim().min(2, "Nazwa firmy").max(160),
  street: z.string().trim().min(2, "Ulica").max(120),
  postCode: z.string().trim().regex(/^\d{2}-?\d{3}$/, "Kod pocztowy 00-000"),
  city: z.string().trim().min(2, "Miasto").max(80),
  email: z.string().trim().email().max(160).optional().or(z.literal("")),
});
export type InvoiceBuyer = z.infer<typeof InvoiceBuyer>;

async function api<T>(b: Creds, path: string, body?: unknown): Promise<T> {
  if ((b as { demo?: boolean }).demo) throw Object.assign(new Error("W demo faktury są symulowane."), { expose: true });
  const token = open(b.invoiceToken!);
  const r = await fetch(`${host(b)}${path}`, {
    method: body === undefined ? "GET" : "POST",
    headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json", Accept: "application/json" },
    body: body === undefined ? undefined : JSON.stringify(body),
    signal: AbortSignal.timeout(15_000),
  });
  const d = (await r.json().catch(() => ({}))) as T;
  if (!r.ok) throw new Error(`Fakturownia ${r.status}: ${JSON.stringify(d).slice(0, 300)}`);
  return d;
}

export const invoicePdfUrl = (b: Creds, token: string) => `${host(b)}/invoice/${token}.pdf`;

/** Sprawdzenie kluczy w ustawieniach. */
export async function testInvoiceCreds(b: Creds) {
  await api(b, "/invoices.json?per_page=1");
}

const day = (d: Date, tz: string) => new Intl.DateTimeFormat("sv-SE", { timeZone: tz }).format(d);
const METHOD: Record<string, string> = { blik: "BLIK", card: "card", gpay: "Google Pay", apay: "Apple Pay", CASH: "cash", CARD: "card", BLIK: "BLIK", TRANSFER: "transfer" };

type Line = { name: string; gross: number };

async function issue(biz: Business, buyer: InvoiceBuyer, lines: Line[], opts: { oid: string; paidAt: Date; method: string | null; fallbackEmail?: string | null }) {
  const vat = biz.vatRate;
  const total = lines.reduce((s, l) => s + l.gross, 0);
  const email = buyer.email || opts.fallbackEmail || "";
  const postCode = buyer.postCode.includes("-") ? buyer.postCode : `${buyer.postCode.slice(0, 2)}-${buyer.postCode.slice(2)}`;
  const inv = await api<{ id: number; number: string; token: string }>(biz, "/invoices.json", {
    invoice: {
      kind: "vat",
      issue_date: day(new Date(), biz.timezone),
      sell_date: day(opts.paidAt, biz.timezone),
      place: biz.invoicePlace || "",
      buyer_name: buyer.company,
      buyer_tax_no: buyer.nip.replace(/\D/g, ""),
      buyer_street: buyer.street,
      buyer_post_code: postCode,
      buyer_city: buyer.city,
      buyer_country: "PL",
      buyer_email: email,
      payment_type: METHOD[opts.method ?? ""] ?? "transfer",
      status: "paid",
      paid: (total / 100).toFixed(2),
      paid_date: day(opts.paidAt, biz.timezone),
      payment_to_kind: "off",
      oid: opts.oid,
      oid_unique: "yes",
      positions: lines.map((l) => ({ name: l.name, quantity: 1, total_price_gross: (l.gross / 100).toFixed(2), tax: vat })),
    },
  });
  if (email) await api(biz, `/invoices/${inv.id}/send_by_email.json?email_to=${encodeURIComponent(email)}&email_pdf=true`, {}).catch(() => {});
  return inv;
}

/**
 * Faktura za rezerwację (całą grupę naraz). Idempotentna: druga próba zwraca istniejący numer.
 * Wołana po opłaceniu online i ręcznie z panelu (też dla płatności na miejscu).
 */
export async function issueInvoice(b0: Booking, buyerOverride?: InvoiceBuyer) {
  const list = b0.groupId ? await prisma.booking.findMany({ where: { groupId: b0.groupId }, orderBy: { createdAt: "asc" }, include: { service: true, resource: true } }) : [await prisma.booking.findUniqueOrThrow({ where: { id: b0.id }, include: { service: true, resource: true } })];
  const lead = list[0];
  if (lead.invoiceNumber) return { number: lead.invoiceNumber, token: lead.invoiceToken };
  const biz = await prisma.business.findUniqueOrThrow({ where: { id: lead.businessId } });
  const ids = list.map((x) => x.id);
  const parsed = InvoiceBuyer.safeParse(buyerOverride ?? lead.invoiceBuyer);
  if (!parsed.success) {
    await prisma.booking.updateMany({ where: { id: { in: ids } }, data: { invoiceError: "Błędne dane firmy (NIP albo adres)." } });
    throw Object.assign(new Error(parsed.error.issues[0]?.message ?? "Błędne dane do faktury"), { expose: true });
  }
  if (buyerOverride) await prisma.booking.updateMany({ where: { id: { in: ids } }, data: { invoiceBuyer: buyerOverride as Prisma.InputJsonValue } });
  const paid = list.filter((x) => x.paidAt || ["COMPLETED"].includes(x.status));
  if (!paid.length) throw Object.assign(new Error("Faktura dopiero po zapłacie (online albo „Opłacone na miejscu”)."), { expose: true });
  if (!invoicesLive(biz)) {
    await prisma.booking.updateMany({ where: { id: { in: ids } }, data: { invoiceError: "Brak połączenia z Fakturownią (Ustawienia → Faktury)." } });
    throw Object.assign(new Error("Najpierw podłącz Fakturownię w Ustawienia → Faktury."), { expose: true });
  }
  const tz = biz.timezone;
  const when = (d: Date) => d.toLocaleString("pl-PL", { timeZone: tz, dateStyle: "short", timeStyle: "short" });
  try {
    const inv = await issue(
      biz,
      parsed.data,
      paid.map((x) => ({ name: `${x.service.name}, ${x.resource.name}, ${when(x.start)} (kod ${x.code})`, gross: x.price + x.priceAdjust })),
      { oid: lead.groupId ?? lead.code, paidAt: lead.paidAt ?? lead.checkedInAt ?? new Date(), method: lead.paymentMethod, fallbackEmail: lead.email },
    );
    await prisma.booking.updateMany({ where: { id: { in: ids } }, data: { invoiceId: String(inv.id), invoiceNumber: inv.number, invoiceToken: inv.token, invoiceError: null } });
    return { number: inv.number, token: inv.token };
  } catch (e) {
    await prisma.booking.updateMany({ where: { id: { in: ids } }, data: { invoiceError: String((e as Error).message ?? e).slice(0, 300) } });
    throw e;
  }
}

/** Faktura za bon podarunkowy (po opłaceniu). */
export async function issueVoucherInvoice(v: Voucher, buyerOverride?: InvoiceBuyer) {
  if (v.invoiceNumber) return { number: v.invoiceNumber, token: v.invoiceToken };
  const biz = await prisma.business.findUniqueOrThrow({ where: { id: v.businessId } });
  const parsed = InvoiceBuyer.safeParse(buyerOverride ?? v.invoiceBuyer);
  if (!parsed.success) throw Object.assign(new Error("Błędne dane do faktury"), { expose: true });
  if (!v.paidAt) throw Object.assign(new Error("Bon nie jest opłacony."), { expose: true });
  if (!invoicesLive(biz)) throw Object.assign(new Error("Najpierw podłącz Fakturownię w Ustawienia → Faktury."), { expose: true });
  try {
    const inv = await issue(biz, parsed.data, [{ name: `Bon podarunkowy ${v.code}`, gross: v.price }], { oid: v.code, paidAt: v.paidAt, method: v.paymentMethod, fallbackEmail: v.buyerEmail });
    await prisma.voucher.update({ where: { id: v.id }, data: { invoiceNumber: inv.number, invoiceToken: inv.token, invoiceError: null, ...(buyerOverride ? { invoiceBuyer: buyerOverride as Prisma.InputJsonValue } : {}) } });
    return { number: inv.number, token: inv.token };
  } catch (e) {
    await prisma.voucher.update({ where: { id: v.id }, data: { invoiceError: String((e as Error).message ?? e).slice(0, 300) } });
    throw e;
  }
}
