import { createContext, useContext } from "react";

// Strona nie ma własnej bazy ani logiki rezerwacji: wszystko bierze z silnika Rezervly przez publiczne API firmy.
// Strona główna pokazuje wzorzec „gokart4you” (tylko do odczytu). Rezerwacje, bony i panel działają na prywatnej kopii
// odwiedzającego: jej adres ustala serwer w sesji demo.
export const TEMPLATE = "gokart4you";
let slug = TEMPLATE;
export const setSlug = (s: string) => { slug = s; };
const base = () => `/api/public/${slug}`;
export type Session = { slug: string; expiresAt: string; lastBooking: { id: string; code: string; date: string } | null };
export type Proposal = { serviceId: string; resourceIds: string[]; date: string; start: string; time: string; minutes: number; names: string[]; total: number };
export type ChatMsg = { role: "user" | "assistant"; text: string; proposals?: Proposal[]; ask?: string[]; contact?: { phone: string | null; email: string | null } };

export type Service = { id: string; name: string; description: string | null; durationMin: number; price: number; breakAfterMin: number | null };
export type Resource = { id: string; name: string; description: string | null; status: "ACTIVE" | "SERVICE"; prices: Record<string, number> };
export type Day = { date: string; open: boolean; openTime: string | null; closeTime: string | null; note: string | null };
export type GroupRule = { minResources: number; maxDurationMin: number | null; percent: number; label: string | null };
export type Promo = { weekdays: number[]; from: string | null; to: string | null; percent: number; label: string | null };
export type Config = {
  business: { name: string; phone: string | null; address: string | null; timezone: string; cancelHours: number; maxDaysAhead: number; payMode: string; vouchersOn: boolean; notice: string | null; holdMin?: number };
  hours: Record<string, { open: string; close: string } | null>;
  days: Day[];
  services: Service[];
  resources: Resource[];
  groupRules: GroupRule[];
  promos: Promo[];
};
export type Slot = { start: string; time: string; free: string[] };
export type Quote = {
  list: number;
  auto: { percent: number; label: string | null } | null;
  discount: number;
  discountCode: string | null;
  voucher: { code: string; amount: number } | null;
  total: number;
  error: string | null;
};
export type Invoice = { nip: string; company: string; street: string; postCode: string; city: string; email: string };
export type BookingState = {
  code: string; status: string; name: string; start: string; durationMin: number; service: string;
  items: { code: string; resourceId: string; resource: string; price: number }[];
  list: number; discount: number; voucher: number; total: number; refund: boolean;
  paymentUrl: string | null; holdExpiresAt: string | null; canCancel: boolean; canReschedule: boolean;
};
export type VoucherState = { status: string; code: string | null; value: number; service: string | null; recipient: string | null; message: string | null; validUntil: string };

export class ApiError extends Error {
  constructor(message: string, readonly status: number) { super(message); }
}

async function call<T>(url: string, body?: unknown, signal?: AbortSignal): Promise<T> {
  const r = await fetch(url, body === undefined ? { cache: "no-store", signal } : { signal, method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) }).catch(() => null);
  if (!r) throw new ApiError("Brak połączenia. Sprawdź internet i spróbuj jeszcze raz.", 0);
  const d = await r.json().catch(() => ({}));
  // kopia tego odwiedzającego już nie istnieje (sesja demo minęła)
  if (r.status === 404 && slug !== TEMPLATE && d.error === "Nie ma takiej firmy") dispatchEvent(new Event("demo-koniec"));
  if (!r.ok) throw new ApiError(d.error ?? "Coś poszło nie tak. Spróbuj jeszcze raz.", r.status);
  return d as T;
}
const qs = (o: Record<string, string>) => new URLSearchParams(Object.entries(o).filter(([, v]) => v)).toString();

export const demo = {
  /** Bieżąca sesja albo null. Odczyt niczego nie zakłada. */
  get: () => call<Session>("/api/demo/sesja").catch(() => null),
  open: (owner = false) => call<Session>(`/api/demo/sesja?rola=${owner ? "wlasciciel" : "gosc"}`, {}),
  reset: () => call<Session>("/api/demo/reset", {}),
};

let counted = false;
export const api = {
  /** Liczy samo otwarcie rozmowy (raz na wizytę), bez treści. */
  opened: () => { if (!counted) { counted = true; call("/api/metryki", { event: "assistant_open" }).catch(() => {}); } },
  assistant: () => call<{ on: boolean; mode: "ai" | "pomoc" }>(`${base()}/asystent`),
  ask: (messages: { role: string; text: string }[], lang: Lang, signal: AbortSignal) => call<Omit<ChatMsg, "role"> & { mode: "ai" | "pomoc" }>(`${base()}/asystent`, { messages, lang }, signal),
  config: () => call<Config>(base()),
  slots: (service: string, date: string) => call<{ slots: Slot[] }>(`${base()}/sloty?${qs({ usluga: service, data: date })}`).then((d) => d.slots),
  quote: (service: string, start: string, rigs: string[], code: string) => call<Quote>(`${base()}/wycena?${qs({ usluga: service, start, stanowiska: rigs.join(","), kod: code })}`),
  book: (b: { serviceId: string; start: string; resourceIds: string[]; name: string; phone: string; email: string; note: string; code: string | null; payOnline: boolean; invoice: Invoice | null; www: string }) =>
    call<{ code: string; token: string; paymentUrl: string | null }>(`${base()}/rezerwuj`, b),
  booking: (code: string, token: string) => call<BookingState>(`${base()}/rezerwacja/${encodeURIComponent(code)}?${qs({ t: token })}`),
  cancel: (code: string, token: string) => call(`${base()}/odwolaj`, { code, token }),
  move: (code: string, token: string, start: string) => call(`${base()}/zmien`, { code, token, start }),
  buyVoucher: (b: Record<string, unknown>) => call<{ checkoutUrl: string }>(`${base()}/bon`, b),
  voucher: (id: string) => call<VoucherState>(`${base()}/bon/${encodeURIComponent(id)}`),
  testPay: (ref: string, pay: boolean) => call<{ back: string }>("/api/test-pay", { ref, pay }),
};

export const TZ = "Europe/Warsaw";
export const zl = (gr: number) => `${(gr / 100).toLocaleString("pl-PL", { minimumFractionDigits: gr % 100 ? 2 : 0, maximumFractionDigits: 2 })} zł`;

export type Lang = "pl" | "en";
export type T = (pl: string, en: string) => string;
export const Ctx = createContext<{ cfg: Config | null; failed: boolean; lang: Lang; t: T; go: (to: string) => void;
  session: Session | null;
  /** Zakłada prywatną kopię demo, jeśli jeszcze jej nie ma. */
  ensure: () => Promise<Session>;
  /** Przejście do panelu właściciela: ostatnia rezerwacja, ostatnio oglądany widok albo Dzisiaj. */
  toPanel: (booking?: boolean) => Promise<void> }>(null!);
export const useApp = () => useContext(Ctx);

const loc = (l: Lang) => (l === "pl" ? "pl-PL" : "en-GB");
export const fmtTime = (iso: string) => new Intl.DateTimeFormat("pl-PL", { hour: "2-digit", minute: "2-digit", timeZone: TZ }).format(new Date(iso));
export const fmtDay = (date: string, l: Lang, o: Intl.DateTimeFormatOptions) => new Intl.DateTimeFormat(loc(l), { ...o, timeZone: "UTC" }).format(new Date(`${date}T12:00:00Z`));
export const fmtFull = (iso: string, l: Lang) => new Intl.DateTimeFormat(loc(l), { weekday: "long", day: "numeric", month: "long", hour: "2-digit", minute: "2-digit", timeZone: TZ }).format(new Date(iso));
export const price = (r: Resource, s: Service) => r.prices[s.id] ?? s.price;

/** Suma kontrolna NIP (serwer sprawdza to samo). */
export function nipOk(raw: string) {
  const d = raw.replace(/\D/g, "");
  if (d.length !== 10) return false;
  const sum = [6, 5, 7, 2, 3, 4, 5, 6, 7].reduce((s, x, i) => s + x * Number(d[i]), 0) % 11;
  return sum !== 10 && sum === Number(d[9]);
}
