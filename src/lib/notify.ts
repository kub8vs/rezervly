// E-mail przez Resend (RESEND_API_KEY, MAIL_FROM), SMS przez SMSAPI.pl (SMSAPI_TOKEN, SMS_FROM).
// Bez kluczy nic nie wychodzi: wiadomość ląduje tylko w logach (tryb testowy).
import { isProduction } from "./env";
import type { Booking, Business, Resource, Service, Voucher } from "@prisma/client";
import { prisma } from "./db";
import { fmtLong, zl } from "./time";

const esc = (s: string) => s.replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]!);
/** Adres aplikacji: APP_URL, a bez niego domena produkcyjna z Vercela. */
export const appUrl = () =>
  process.env.APP_URL || (process.env.VERCEL_PROJECT_PRODUCTION_URL ? `https://${process.env.VERCEL_PROJECT_PRODUCTION_URL}` : "http://localhost:3200");

type Ctx = { biz?: Pick<Business, "id" | "demo"> | null; bookingId?: string | null; secret?: boolean; retry?: boolean };

/**
 * Nieudana prawdziwa wysyłka (jest klucz, nie demo) trafia do trwałej kolejki z ponowieniami (1, 5, 15, 60 min).
 * Wyjątek: maile z jednorazowym linkiem (secret) nie są kopiowane do kolejki, żeby link nie leżał w bazie; użytkownik prosi o nowy.
 */
async function queueRetry(kind: "email" | "sms", payload: Record<string, unknown>, ctx?: Ctx) {
  if (ctx?.retry || ctx?.secret) return;
  const { enqueue } = await import("./jobs");
  await enqueue(kind, { ...payload, businessId: ctx?.biz?.id ?? null, bookingId: ctx?.bookingId ?? null }, prisma)
    .then((j) => prisma.job.update({ where: { id: j.id }, data: { runAt: new Date(Date.now() + 60e3), attempts: 1 } }))
    .catch((e) => console.error("[notify] kolejka", e));
}

async function log(ctx: Ctx | undefined, channel: "EMAIL" | "SMS", to: string, subject: string | null, body: string, status: string, error?: string) {
  if (!ctx?.biz) return;
  await prisma.notificationLog
    .create({ data: { businessId: ctx.biz.id, channel, to, subject, body: ctx.secret ? "[treść ukryta: jednorazowy link]" : body.slice(0, 4000), status, error: error?.slice(0, 300) ?? null, bookingId: ctx.bookingId ?? null } })
    .catch(() => {});
}

/** Mail przez Resend. Firma demo i brak klucza = tylko wpis w logu (status DEV). */
export async function sendEmail(to: string, subject: string, html: string, replyTo?: string | null, ctx?: Ctx) {
  const key = process.env.RESEND_API_KEY;
  if (!key || ctx?.biz?.demo) {
    console.log(`[mail:test] → ${to} | ${subject}`);
    // lokalnie (bez Resend) link jednorazowy trafia do konsoli serwera, żeby dało się przetestować reset; nigdy w produkcji
    if (ctx?.secret && !isProduction()) console.log(`[mail:test] link: ${html.match(/href="([^"]+)"/)?.[1] ?? "-"}`);
    await log(ctx, "EMAIL", to, subject, html, "DEV");
    return false;
  }
  try {
    const res = await fetch("https://api.resend.com/emails", {
      method: "POST",
      headers: { Authorization: `Bearer ${key}`, "Content-Type": "application/json" },
      body: JSON.stringify({ from: process.env.MAIL_FROM || "Rezervly <rezerwacje@rezervly.pl>", to: [to], subject, html, reply_to: replyTo || undefined }),
    });
    await log(ctx, "EMAIL", to, subject, html, res.ok ? "SENT" : "FAILED", res.ok ? undefined : `HTTP ${res.status} ${(await res.text().catch(() => "")).slice(0, 200)}`);
    if (!res.ok && res.status !== 422 && res.status !== 400) await queueRetry("email", { to, subject, html, replyTo: replyTo ?? null }, ctx);
    return res.ok;
  } catch (e) {
    await log(ctx, "EMAIL", to, subject, html, "FAILED", String(e));
    await queueRetry("email", { to, subject, html, replyTo: replyTo ?? null }, ctx);
    return false;
  }
}

/** SMS przez SMSAPI. Firma demo i brak klucza = tylko wpis w logu. */
export async function sendSms(to: string, message: string, ctx?: Ctx) {
  const token = process.env.SMSAPI_TOKEN;
  const digits = to.replace(/\D/g, "");
  if (!token || digits.length < 9 || ctx?.biz?.demo) {
    console.log(`[sms:test] → ${to} | ${message}`);
    await log(ctx, "SMS", to, null, message, "DEV");
    return false;
  }
  const body = new URLSearchParams({ to: digits.length === 9 ? "48" + digits : digits, message, format: "json", encoding: "utf-8" });
  if (process.env.SMS_FROM) body.set("from", process.env.SMS_FROM);
  try {
    const res = await fetch("https://api.smsapi.pl/sms.do", { method: "POST", headers: { Authorization: `Bearer ${token}` }, body });
    const d = (await res.json().catch(() => ({}))) as { error?: number; message?: string };
    const ok = res.ok && !d.error;
    await log(ctx, "SMS", to, null, message, ok ? "SENT" : "FAILED", ok ? undefined : `${d.error ?? res.status} ${d.message ?? ""}`);
    // błędy po stronie odbiorcy (zły numer, brak środków) nie wracają do kolejki; awarie sieci i 5xx tak
    if (!ok && (res.status >= 500 || res.status === 429)) await queueRetry("sms", { to, message }, ctx);
    return ok;
  } catch (e) {
    await log(ctx, "SMS", to, null, message, "FAILED", String(e));
    await queueRetry("sms", { to, message }, ctx);
    return false;
  }
}

type Full = Booking & { business: Business; service: Service; resource: Resource };

export const manageUrl = (b: Booking & { business: Business }) => `${appUrl()}/r/${b.business.slug}/rezerwacja/${b.code}?t=${b.token}`;

function mail(title: string, lines: [string, string][], cta?: { href: string; label: string }, foot?: string, accent = "#101820") {
  return `<div style="background:#F0F5F7;padding:32px 12px;font-family:'Helvetica Neue',Helvetica,Arial,sans-serif;color:#101820">
<div style="max-width:520px;margin:0 auto;background:#fff;padding:32px">
<h1 style="font-size:26px;line-height:1.2;margin:0 0 20px;font-weight:600">${title}</h1>
<table style="width:100%;border-collapse:collapse;font-size:15px">${lines
    .map(([k, v]) => `<tr><td style="padding:10px 0;border-top:1px solid #B8D0DE;color:#354B60">${esc(k)}</td><td style="padding:10px 0;border-top:1px solid #B8D0DE;text-align:right;font-weight:600">${esc(v)}</td></tr>`)
    .join("")}</table>
${cta ? `<a href="${cta.href}" style="display:block;margin-top:24px;background:${accent};color:#fff;text-align:center;padding:16px;text-decoration:none;font-weight:600">${cta.label}</a>` : ""}
${foot ? `<p style="font-size:13px;color:#777;margin-top:20px">${foot}</p>` : ""}
</div><p style="text-align:center;font-size:12px;color:#7394AC">Rezerwacje: Rezervly by The Domain</p></div>`;
}

function priceLine(b: Booking) {
  if (b.status === "PAID") return `${zl(b.price)} (opłacone online)`;
  const parts = [b.price ? `${zl(b.price)} na miejscu` : "0 zł"];
  if (b.voucherAmount) parts.push(`bon ${zl(b.voucherAmount)}`);
  if (b.discountAmount) parts.push(`rabat ${zl(b.discountAmount)}`);
  return b.price || b.voucherAmount || b.discountAmount ? parts.join(", ") : "bezpłatnie";
}

export async function notifyNewBooking(b: Full, group: Full[] = [b]) {
  const tz = b.business.timezone;
  const when = fmtLong(b.start, tz);
  const ctx = { biz: b.business, bookingId: b.id };
  const many = group.length > 1;
  const lines: [string, string][] = [
    ["Usługa", b.service.name],
    ["Kiedy", when],
    [many ? `${b.business.resourceLabel} (${group.length})` : b.business.resourceLabel, group.map((x) => x.resource.name).join(", ")],
    ["Cena", many ? groupPrice(group) : priceLine(b)],
    [many ? "Kody" : "Kod", group.map((x) => x.code).join(", ")],
  ];
  if (b.business.address) lines.push(["Adres", b.business.address]);
  const jobs: Promise<unknown>[] = [];
  if (b.email) {
    jobs.push(
      sendEmail(
        b.email,
        `Rezerwacja potwierdzona: ${b.business.name}, ${when}`,
        mail(`Do zobaczenia, ${esc(b.name.split(" ")[0])}!`, lines, { href: manageUrl(b), label: "Zmień termin albo odwołaj" }, b.business.phone ? `Pytania? Zadzwoń: ${esc(b.business.phone)}` : undefined, b.business.accent),
        b.business.email,
        ctx,
      ),
    );
  }
  jobs.push(sendSms(b.phone, `${b.business.name}: rezerwacja ${when}, ${b.service.name}${many ? ` x${group.length}` : ""}. Kod ${b.code}. Zmiana terminu lub odwolanie: ${manageUrl(b)}`, ctx));
  if (b.source === "ONLINE") {
    jobs.push(
      sendEmail(
        b.business.email,
        `Nowa rezerwacja: ${b.name}, ${when}`,
        mail("Nowa rezerwacja", [["Klient", b.name], ["Telefon", b.phone], ...lines], { href: `${appUrl()}/panel`, label: "Otwórz panel" }),
        null,
        ctx,
      ),
    );
  }
  await Promise.allSettled(jobs);
}

function groupPrice(list: Booking[]) {
  const total = list.reduce((s, x) => s + x.price, 0);
  const disc = list.reduce((s, x) => s + x.discountAmount, 0);
  return `${zl(total)}${list[0].status === "PAID" ? " (opłacone online)" : " na miejscu"}${disc ? `, rabat ${zl(disc)}` : ""}`;
}

/** Rezerwacja z panelu z płatnością online: klient dostaje link do zapłaty SMS-em i mailem. */
export async function notifyPayLink(b: Full, url: string, total: number) {
  const when = fmtLong(b.start, b.business.timezone);
  const ctx = { biz: b.business, bookingId: b.id };
  const until = b.holdExpiresAt ? fmtLong(b.holdExpiresAt, b.business.timezone) : "";
  await Promise.allSettled([
    sendSms(b.phone, `${b.business.name}: termin ${when} czeka na Ciebie. Zaplac ${zl(total)}${until ? ` do ${until}` : ""}: ${url}`, ctx),
    b.email ? sendEmail(b.email, `Opłać rezerwację: ${b.business.name}, ${when}`, mail("Termin czeka na płatność", [["Usługa", b.service.name], ["Kiedy", when], ["Do zapłaty", zl(total)], ["Ważne do", until]], { href: url, label: "Zapłać teraz" }, undefined, b.business.accent), b.business.email, ctx) : Promise.resolve(),
  ]);
}

export async function notifyRescheduled(b: Full, from: Date) {
  const tz = b.business.timezone;
  const when = fmtLong(b.start, tz);
  const ctx = { biz: b.business, bookingId: b.id };
  await Promise.allSettled([
    sendSms(b.phone, `${b.business.name}: nowy termin ${when} (zamiast ${fmtLong(from, tz)}). Kod ${b.code}.`, ctx),
    b.email ? sendEmail(b.email, `Nowy termin: ${b.business.name}, ${when}`, mail("Termin zmieniony", [["Usługa", b.service.name], ["Było", fmtLong(from, tz)], ["Jest", when], ["Kod", b.code]], { href: manageUrl(b), label: "Szczegóły rezerwacji" }, undefined, b.business.accent), b.business.email, ctx) : Promise.resolve(),
    sendEmail(b.business.email, `Zmiana terminu: ${b.name}, ${when}`, mail("Zmiana terminu", [["Klient", b.name], ["Było", fmtLong(from, tz)], ["Jest", when]]), null, ctx),
  ]);
}

/** Po wizycie: prośba o opinię (link Google z ustawień). */
export async function notifyReview(b: Full) {
  if (!b.business.reviewUrl) return;
  const ctx = { biz: b.business, bookingId: b.id };
  if (b.email) await sendEmail(b.email, `Jak było w ${b.business.name}?`, mail(`Dzięki za wizytę, ${esc(b.name.split(" ")[0])}!`, [], { href: b.business.reviewUrl, label: "Zostaw opinię (30 sekund)" }, "Twoja opinia bardzo nam pomaga.", b.business.accent), b.business.email, ctx);
  else await sendSms(b.phone, `${b.business.name}: dzieki za wizyte! Zostaw opinie: ${b.business.reviewUrl}`, ctx);
}

export async function notifyCancelled(b: Full, byOwner: boolean) {
  const when = fmtLong(b.start, b.business.timezone);
  const ctx = { biz: b.business, bookingId: b.id };
  const jobs: Promise<unknown>[] = [];
  if (byOwner) {
    if (b.email) jobs.push(sendEmail(b.email, `Rezerwacja odwołana: ${b.business.name}`, mail("Rezerwacja odwołana", [["Usługa", b.service.name], ["Kiedy", when]], { href: `${appUrl()}/r/${b.business.slug}`, label: "Wybierz inny termin" }), null, ctx));
    jobs.push(sendSms(b.phone, `${b.business.name}: Twoja rezerwacja ${when} została odwołana. Nowy termin: ${appUrl()}/r/${b.business.slug}`, ctx));
  } else {
    jobs.push(sendEmail(b.business.email, `Klient odwołał: ${b.name}, ${when}`, mail("Klient odwołał rezerwację", [["Klient", b.name], ["Telefon", b.phone], ["Usługa", b.service.name], ["Kiedy", when]]), null, ctx));
  }
  await Promise.allSettled(jobs);
}

export async function notifyReminder(b: Full) {
  const when = fmtLong(b.start, b.business.timezone);
  await sendSms(b.phone, `Przypomnienie: ${b.business.name}, ${when}. Nie mozesz? Zmien termin lub odwolaj: ${manageUrl(b)}`, { biz: b.business, bookingId: b.id });
}

export { mail };

export function voucherMail(biz: Business, v: Voucher, title: string) {
  const until = new Intl.DateTimeFormat("pl-PL", { day: "numeric", month: "long", year: "numeric" }).format(v.validUntil);
  const lines: [string, string][] = [["Bon", title], ["Kod", v.code], ["Ważny do", until]];
  if (v.recipient) lines.unshift(["Dla", v.recipient]);
  return {
    subject: `Bon podarunkowy: ${biz.name}`,
    html: mail(
      `Bon podarunkowy ${esc(biz.name)}`,
      lines,
      { href: `${appUrl()}/r/${biz.slug}`, label: "Zarezerwuj termin" },
      `Kod wpisz w polu „Kod rabatowy lub bon” przy rezerwacji.${v.message ? `<br><br>„${esc(v.message)}”` : ""}`,
      biz.accent,
    ),
  };
}
