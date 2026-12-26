// Zamówienia B2B: oferta (prywatny link, wygasa) → akceptacja → płatność za wdrożenie → konto firmy + zaproszenie właściciela
// → etapy wdrożenia w kolejce operatora. Kwoty pochodzą WYŁĄCZNIE z oferty wpisanej przez operatora (brak cennika w kodzie).
// Tryb testowy: płatność tylko przez bramkę testową poza produkcją. Produkcja: sprzedaż wyłączona bez ORDERS_ENABLED=1,
// a prawdziwa bramka (Stripe) nie jest podłączona.
import bcrypt from "bcryptjs";
import { z } from "zod";
import { issueToken } from "./account";
import { newToken } from "./auth";
import { prisma } from "./db";
import { isProduction } from "./env";
import { slugify } from "./http";
import { recordPayment } from "./money";
import { appUrl, mail, sendEmail } from "./notify";
import { template } from "./templates";
import { countMetric, holdSeat, takeSeat } from "./launch";
import { openCase } from "./money";

export const ordersEnabled = () => process.env.ORDERS_ENABLED === "1" || !isProduction();
export const testPaymentsForOrders = () => !isProduction();
export const isOperator = (email?: string | null) =>
  !!email && (process.env.OPERATOR_EMAILS ?? "").split(",").map((x) => x.trim().toLowerCase()).filter(Boolean).includes(email.toLowerCase());

export const Version = z.object({
  key: z.string().trim().min(1).max(20),
  name: z.string().trim().min(1).max(60),
  setup: z.number().int().min(0).max(100_000_00), // grosze
  monthly: z.number().int().min(0).max(100_000_00),
  months: z.number().int().min(1).max(36), // minimalny okres, wpisany przez operatora
  features: z.array(z.string().trim().max(120)).max(30).default([]),
});
export type Version = z.infer<typeof Version>;

export const STAGES = [
  ["NEW", "Czeka na płatność"],
  ["ACCOUNT", "Konto założone, zaproszenie wysłane"],
  ["CONFIG", "Konfiguracja: usługi, ceny, godziny, stanowiska"],
  ["WIDGET", "Przycisk na stronie klienta"],
  ["MIGRATION", "Przeniesienie danych (np. z Booksy)"],
  ["TRAINING", "Rozmowa i szkolenie, instrukcja"],
  ["LIVE", "Działa u klienta"],
  ["NO_SEAT", "Wpłata bez miejsca w programie (sprawa do rozliczenia)"],
] as const;
export type Stage = (typeof STAGES)[number][0];

// Lista startowa: bez wszystkich punktów nie da się oznaczyć wdrożenia jako LIVE.
export const LAUNCH = [
  ["services", "Usługi, czasy i ceny wpisane i sprawdzone z klientem"],
  ["hours", "Godziny otwarcia, przerwy i dni wolne"],
  ["resources", "Stanowiska / pracownicy i role w zespole"],
  ["payments", "Płatności: klient sam wpisał klucze Tpay albo wybrał „na miejscu”"],
  ["legal", "Regulamin i polityka prywatności klienta podpięte na stronie rezerwacji"],
  ["widget", "Przycisk lub link na stronie klienta, sprawdzony na telefonie"],
  ["testBooking", "Rezerwacja testowa od początku do końca (i odwołanie)"],
  ["notify", "SMS i maile: włączone po stronie Rezervly i sprawdzone"],
  ["training", "Szkolenie zrobione, instrukcja i procedury „Co zrobić, jeżeli…” przekazane"],
] as const;

export class OrderError extends Error { readonly expose = true; constructor(m: string, readonly status = 409) { super(m); } }

export async function createOffer(d: { company: string; contact: string; email: string; phone?: string | null; website?: string | null; industry?: string; versions: Version[]; note?: string | null; days: number; leadId?: string | null; program?: "FOUNDING" | null }, by: string) {
  if (!d.versions.length) throw new OrderError("Dodaj co najmniej jedną wersję oferty.", 422);
  if (new Set(d.versions.map((v) => v.key)).size !== d.versions.length) throw new OrderError("Wersje muszą mieć różne klucze.", 422);
  const offer = await prisma.offer.create({
    data: { token: newToken(24), company: d.company, contact: d.contact, email: d.email.toLowerCase(), phone: d.phone ?? null, website: d.website ?? null, industry: d.industry ?? "inne", versions: d.versions, note: d.note ?? null, expiresAt: new Date(Date.now() + d.days * 864e5), leadId: d.leadId ?? null, program: d.program ?? null, createdBy: by },
  });
  if (d.leadId) {
    await prisma.lead.updateMany({ where: { id: d.leadId }, data: { status: "OFFER_SENT" } });
    await prisma.leadEvent.create({ data: { leadId: d.leadId, actor: by, action: "Oferta", details: `prywatna oferta${d.program === "FOUNDING" ? " (Founding Partners)" : ""}, ważna ${d.days} dni` } });
  }
  await countMetric("offer_sent").catch(() => {});
  return offer;
}

/** Akceptacja przez klienta: jedno zamówienie na ofertę, nawet przy podwójnym kliknięciu (unikalny offerId). */
export async function acceptOffer(token: string, key: string, name: string) {
  const res = await prisma.$transaction(async (tx) => {
    const rows = await tx.$queryRaw<{ id: string }[]>`SELECT id FROM "Offer" WHERE token = ${token} FOR UPDATE`;
    if (!rows.length) throw new OrderError("Nie ma takiej oferty.", 404);
    const o = await tx.offer.findUniqueOrThrow({ where: { id: rows[0].id }, include: { order: true } });
    if (o.order) return o.order; // już zaakceptowana: ten sam wynik
    if (o.status !== "SENT") throw new OrderError("Ta oferta jest już nieaktywna.");
    if (o.expiresAt < new Date()) { await tx.offer.update({ where: { id: o.id }, data: { status: "EXPIRED" } }); throw new OrderError("Ta oferta wygasła. Napisz do nas, przygotujemy nową.", 410); }
    const v = (o.versions as Version[]).find((x) => x.key === key);
    if (!v) throw new OrderError("Wybierz jedną z wersji oferty.", 422);
    await tx.offer.update({ where: { id: o.id }, data: { status: "ACCEPTED", acceptedKey: key, acceptedBy: name, acceptedAt: new Date() } });
    const order = await tx.order.create({ data: { offerId: o.id, version: v.name, setup: v.setup, monthly: v.monthly, payStatus: v.setup === 0 ? "PAID" : "AWAITING_PAYMENT", paidAt: v.setup === 0 ? new Date() : null } });
    // program Founding Partners: przyjęta oferta czasowo zajmuje miejsce (brak miejsca = odmowa, transakcja się cofa)
    if (o.program === "FOUNDING") await holdSeat(tx, order.id);
    if (o.leadId) await tx.lead.updateMany({ where: { id: o.leadId }, data: { status: "PARTNER" } });
    return Object.assign(order, { fresh: true });
  });
  if ("fresh" in res) await countMetric("offer_accepted").catch(() => {});
  return res;
}

/**
 * Wpłata za wdrożenie (zdarzenie od bramki; tu: testowej). Idempotentne: blokada wiersza zamówienia, księga wpłat
 * (provider+ref) i unikalny businessId. Powtórzone zdarzenie nie tworzy drugiej firmy ani drugiego zaproszenia.
 */
export async function orderPaid(orderId: string, p: { provider: string; ref: string; amount: number; currency?: string }) {
  const res = await prisma.$transaction(async (tx) => {
    await tx.$queryRaw`SELECT id FROM "Order" WHERE id = ${orderId} FOR UPDATE`;
    const o = await tx.order.findUnique({ where: { id: orderId }, include: { offer: true } });
    if (!o) throw new OrderError("Nie ma takiego zamówienia.", 404);
    if (o.businessId) return { order: o, invite: null as null | { email: string; token: string; business: string } };
    if (p.amount !== o.setup || (p.currency ?? "PLN") !== "PLN") throw new OrderError(`Kwota wpłaty ${p.amount} nie zgadza się z zamówieniem ${o.setup}.`, 422);
    await recordPayment({ businessId: "b2b", provider: p.provider, ref: p.ref, kind: "PAID", amount: p.amount }, tx);
    if (o.offer.program === "FOUNDING" && !(await takeSeat(tx, o.id))) {
      // wpłata po wygaśnięciu blokady, a miejsc już nie ma: zapisujemy wpłatę i otwieramy widoczną sprawę, bez konta
      const order = await tx.order.update({ where: { id: o.id }, data: { payStatus: "PAID", paidAt: new Date(), payRef: p.ref, stage: "NO_SEAT" } });
      await openCase({ businessId: "b2b", kind: "LATE_PAYMENT", amount: p.amount, by: "system", reason: `Founding Partners: ${o.offer.company} zapłacił po wygaśnięciu rezerwacji miejsca, a wolnych miejsc nie ma. Zwrot albo lista oczekujących (zamówienie ${o.id}).` }, tx);
      return { order, invite: null };
    }
    const t = template(o.offer.industry);
    let slug = slugify(o.offer.company);
    for (let i = 2; await tx.business.findUnique({ where: { slug } }); i++) slug = `${slugify(o.offer.company)}-${i}`;
    const existing = await tx.user.findUnique({ where: { email: o.offer.email } });
    if (existing) throw new OrderError("Na ten e-mail jest już konto w Rezervly. Operator musi to wyjaśnić.", 409);
    const b = await tx.business.create({
      data: {
        slug, name: o.offer.company, email: o.offer.email, phone: o.offer.phone, industry: t.id, hours: t.hours, slotStepMin: t.slotStepMin, bufferMin: t.bufferMin, resourceLabel: t.resourceLabel,
        resources: { create: t.resources.map((name, sort) => ({ name, sort })) },
        services: { create: t.services.map((s, sort) => ({ ...s, sort })) },
        // hasło losowe, nikt go nie zna: właściciel ustawia własne z linku w zaproszeniu
        users: { create: { email: o.offer.email, passwordHash: await bcrypt.hash(newToken(24), 10), role: "OWNER" } },
      },
      include: { users: true },
    });
    const token = await issueToken(b.users[0].id, "INVITE", tx);
    const order = await tx.order.update({ where: { id: o.id }, data: { payStatus: "PAID", paidAt: o.paidAt ?? new Date(), payRef: p.ref, businessId: b.id, stage: "ACCOUNT" } });
    return { order, invite: { email: o.offer.email, token, business: b.name } };
  });
  if (res.invite) await sendInvite(res.invite.email, res.invite.business, res.invite.token);
  return res.order;
}

/** Zamówienie bez opłaty wdrożeniowej (0 zł) też zakłada konto, przez tę samą ścieżkę. */
export async function startFreeOrder(orderId: string) {
  return orderPaid(orderId, { provider: "free", ref: `free:${orderId}`, amount: 0 });
}

async function sendInvite(email: string, business: string, token: string) {
  await sendEmail(email, "Twoje konto Rezervly jest gotowe", mail("Witaj w Rezervly", [["Firma", business], ["Login", email]], { href: `${appUrl()}/reset/nowe?t=${token}`, label: "Ustaw hasło i wejdź do panelu" }, "Link działa 7 dni. Potem poprosimy o nowy."), null, { secret: true });
}

export async function resendInvite(orderId: string) {
  const o = await prisma.order.findUniqueOrThrow({ where: { id: orderId }, include: { offer: true } });
  if (!o.businessId) throw new OrderError("Konto nie jest jeszcze założone.");
  const u = await prisma.user.findFirstOrThrow({ where: { businessId: o.businessId, role: "OWNER" }, orderBy: { createdAt: "asc" } });
  const t = await issueToken(u.id, "INVITE");
  await sendInvite(u.email, o.offer.company, t);
}

export async function setStage(orderId: string, stage: Stage) {
  const o = await prisma.order.findUniqueOrThrow({ where: { id: orderId } });
  if (!o.businessId && stage !== "NEW") throw new OrderError("Najpierw płatność i konto.");
  if (stage === "LIVE") {
    const c = (o.checklist ?? {}) as Record<string, boolean>;
    const miss = LAUNCH.filter(([k]) => !c[k]).map(([, l]) => l);
    if (miss.length) throw new OrderError(`Lista startowa niepełna: ${miss.join("; ")}`, 422);
  }
  const upd = await prisma.order.update({ where: { id: orderId }, data: { stage } });
  if (stage === "LIVE") {
    // zadania kontrolne po starcie (idempotentnie: unikalne orderId+day)
    const start = Date.now();
    for (const [day, title] of TASKS) await prisma.onboardingTask.upsert({ where: { orderId_day: { orderId, day } }, create: { orderId, day, title, dueAt: new Date(start + day * 864e5) }, update: {} });
    if (o.stage !== "LIVE") await countMetric("partner_active").catch(() => {});
  }
  return upd;
}

export const TASKS: [number, string][] = [
  [1, "Dzień 1: telefon, czy pierwsze rezerwacje przyszły bez problemu"],
  [3, "Dzień 3: przegląd kalendarza i spraw z recepcją"],
  [7, "Dzień 7: krótka rozmowa o tym, co przeszkadza"],
  [14, "Dzień 14: sprawdzenie płatności, bonów i rozliczeń"],
  [21, "Dzień 21: lista poprawek i priorytetów od klienta"],
  [30, "Dzień 30: podsumowanie, opinia, decyzja o dalszej współpracy"],
];
