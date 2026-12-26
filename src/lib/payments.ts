import { createHash } from "crypto";
import { isProduction } from "./env";
import type { Business } from "@prisma/client";
import { open } from "./crypto";
import { appUrl } from "./notify";

// Płatności Tpay – każda firma ma WŁASNE konto Tpay (pieniądze idą prosto do niej, zero prowizji Rezervly).
// Klucze firma wkleja w panelu: Ustawienia → Płatności (Client ID, Client Secret z Panel Tpay → Integracja → API,
// kod bezpieczeństwa z Panel Tpay → Powiadomienia). Bez kluczy działa bramka testowa (poza produkcją).
// Kod przeniesiony z 2Real Simracing (lib/payments.ts) i przerobiony na wiele firm.

export type PayMethod = "blik" | "card" | "gpay" | "apay";
const PAY: Record<PayMethod, { groupId?: number; channelId?: number }> = {
  blik: { groupId: 150 },
  card: { groupId: 103 },
  gpay: { groupId: 166 },
  apay: { channelId: 75 },
};

type Creds = Pick<Business, "id" | "tpayClientId" | "tpaySecret" | "tpaySecurity" | "tpaySandbox">;

export const paymentsLive = (b: Creds) => !!(b.tpayClientId && b.tpaySecret);
export const paymentsMode = (b: Creds) => (!paymentsLive(b) ? "brak kluczy" : b.tpaySandbox ? "testowy (sandbox)" : "prawdziwe płatności");

/** Bramka testowa: tylko gdy firma nie ma kluczy i nie jesteśmy na produkcji (albo TEST_PAY=1, np. firma demo). */
// Bramka testowa: w produkcji wyłącznie dla firmy demonstracyjnej (bez kluczy Tpay). Dawny przełącznik TEST_PAY=1 usunięty.
export const testPayAllowed = (b: Creds & { demo?: boolean }) => !paymentsLive(b) && (!!b.demo || !isProduction());

// TPAY_API_BASE: podmiana adresu Tpay w testach (atrapa bramki). Na produkcji ignorowana.
const base = (b: Creds) => (!isProduction() && process.env.TPAY_API_BASE) || (b.tpaySandbox ? "https://openapi.sandbox.tpay.com" : "https://api.tpay.com");

const tokens = new Map<string, { value: string; until: number }>();
async function auth(b: Creds) {
  if ((b as { demo?: boolean }).demo) throw Object.assign(new Error("W demo płatności są symulowane."), { expose: true });
  const t = tokens.get(b.id);
  if (t && t.until > Date.now() + 60_000) return t.value;
  const r = await fetch(`${base(b)}/oauth/auth`, {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({ client_id: b.tpayClientId ?? "", client_secret: open(b.tpaySecret) }),
    signal: AbortSignal.timeout(10_000),
  });
  if (!r.ok) throw new Error(`Tpay auth ${r.status}`);
  const d = (await r.json()) as { access_token: string; expires_in: number };
  tokens.set(b.id, { value: d.access_token, until: Date.now() + d.expires_in * 1000 });
  return d.access_token;
}

export async function tpay<T = Record<string, unknown>>(b: Creds, path: string, body?: unknown, retry = true): Promise<T> {
  // twarda blokada: firma demo (także sesje odwiedzających) nigdy nie łączy się z prawdziwym Tpay
  if ((b as { demo?: boolean }).demo) throw Object.assign(new Error("W demo płatności są symulowane."), { expose: true });
  const r = await fetch(`${base(b)}${path}`, {
    method: body === undefined ? "GET" : "POST",
    headers: { Authorization: `Bearer ${await auth(b)}`, "Content-Type": "application/json", Accept: "application/json" },
    body: body === undefined ? undefined : JSON.stringify(body),
    signal: AbortSignal.timeout(15_000),
  });
  // Tpay unieważnia token, gdy inna instancja pobierze nowy: bierzemy świeży i próbujemy raz jeszcze.
  if (r.status === 401 && retry) {
    tokens.delete(b.id);
    return tpay<T>(b, path, body, false);
  }
  const d = (await r.json().catch(() => ({}))) as T;
  if (!r.ok) throw new Error(`Tpay ${path} ${r.status}: ${JSON.stringify(d).slice(0, 300)}`);
  return d;
}

/** Sprawdzenie kluczy z panelu: czy Tpay je przyjmuje. */
export async function testCredentials(b: Creds) {
  tokens.delete(b.id);
  await auth(b);
  return true;
}

const zl = (grosze: number) => Math.round(grosze) / 100;

export type Checkout = { amount: number; description: string; hidden: string; email?: string | null; name: string; phone?: string | null; success: string; error: string };

/** Nowa transakcja. Klient wybiera metodę (BLIK, karta, Google Pay, Apple Pay) na stronie Tpay. */
export async function createCheckout(b: Business, c: Checkout, method?: PayMethod): Promise<{ url: string; ref: string | null; provider: "tpay" | "test" }> {
  if (!paymentsLive(b)) {
    if (!testPayAllowed(b)) throw Object.assign(new Error("Płatności online nie są jeszcze włączone. Zapłać na miejscu."), { expose: true });
    return { url: `/platnosc/test/${encodeURIComponent(c.hidden)}`, ref: null, provider: "test" };
  }
  const t = await tpay<{ transactionId: string; transactionPaymentUrl: string }>(b, "/transactions", {
    amount: zl(c.amount),
    currency: "PLN",
    description: c.description.slice(0, 128),
    hiddenDescription: c.hidden,
    lang: "pl",
    payer: { ...(c.email ? { email: c.email } : { email: b.email }), name: c.name.length >= 3 ? c.name : `${c.name} -`, ...(c.phone ? { phone: c.phone } : {}) },
    ...(method ? { pay: PAY[method] } : {}),
    callbacks: {
      payerUrls: { success: c.success, error: c.error },
      notification: { url: `${appUrl()}/api/tpay/${b.slug}` },
    },
  });
  return { url: t.transactionPaymentUrl, ref: t.transactionId, provider: "tpay" };
}

/** Status transakcji: pending, paid, correct, refund, canceled. */
export async function paymentStatus(b: Business, ref: string) {
  if (!paymentsLive(b)) return null;
  const t = await tpay<{ status: string; amount?: number | string; currency?: string; hiddenDescription?: string; payments?: { method?: string } }>(b, `/transactions/${ref}`).catch(() => null);
  if (!t) return null;
  // kwota i waluta wracają z serwera Tpay (nie od klienta): sprawdzamy je przed potwierdzeniem rezerwacji
  const amount = t.amount == null ? null : Math.round(Number(t.amount) * 100);
  return { paid: t.status === "paid" || t.status === "correct", status: t.status, method: t.payments?.method, amount, currency: t.currency ?? null, hidden: t.hiddenDescription ?? null, ref };
}

/** Nieopłacona transakcja po końcu blokady: zamykamy, żeby nikt nie zapłacił za termin, który wrócił do sprzedaży. */
export async function expireCheckout(b: Business, ref: string) {
  if (!paymentsLive(b)) return;
  await tpay(b, `/transactions/${ref}/cancel`, {}).catch(() => {});
}

/** Zwrot (także części kwoty). Płatność testowa: tylko zapis w bazie. */
export async function refund(b: Business, ref: string | null, provider: string | null, amount: number) {
  if (amount <= 0 || !paymentsLive(b) || provider !== "tpay" || !ref) return true;
  await tpay(b, `/transactions/${ref}/refunds`, { amount: zl(amount) });
  return true;
}

/** Podpis powiadomienia Tpay: md5(id + tr_id + tr_amount + tr_crc + kod bezpieczeństwa firmy). */
export function notificationValid(b: Business, f: Record<string, string>) {
  const code = open(b.tpaySecurity);
  const sum = createHash("md5").update(`${f.id ?? ""}${f.tr_id ?? ""}${f.tr_amount ?? ""}${f.tr_crc ?? ""}${code}`).digest("hex");
  return !!code && sum === f.md5sum;
}
