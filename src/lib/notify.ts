// E-mail przez Resend (RESEND_API_KEY, MAIL_FROM), SMS przez SMSAPI.pl (SMSAPI_TOKEN, SMS_FROM).
// Bez kluczy nic nie wychodzi: wiadomość ląduje tylko w logach (tryb testowy).
import type { Booking, Business, Resource, Service, Voucher } from "@prisma/client";
import { fmtLong, zl } from "./time";

const esc = (s: string) => s.replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]!);
/** Adres aplikacji: APP_URL, a bez niego domena produkcyjna z Vercela. */
export const appUrl = () =>
  process.env.APP_URL || (process.env.VERCEL_PROJECT_PRODUCTION_URL ? `https://${process.env.VERCEL_PROJECT_PRODUCTION_URL}` : "http://localhost:3200");

export async function sendEmail(to: string, subject: string, html: string, replyTo?: string) {
  const key = process.env.RESEND_API_KEY;
  if (!key) {
    console.log(`[mail:test] → ${to} | ${subject}`);
    return false;
  }
  try {
    const res = await fetch("https://api.resend.com/emails", {
      method: "POST",
      headers: { Authorization: `Bearer ${key}`, "Content-Type": "application/json" },
      body: JSON.stringify({ from: process.env.MAIL_FROM || "Rezervly <rezerwacje@rezervly.pl>", to: [to], subject, html, reply_to: replyTo }),
    });
    return res.ok;
  } catch {
    return false;
  }
}

export async function sendSms(to: string, message: string) {
  const token = process.env.SMSAPI_TOKEN;
  const digits = to.replace(/\D/g, "");
  if (!token || digits.length < 9) {
    console.log(`[sms:test] → ${to} | ${message}`);
    return false;
  }
  const body = new URLSearchParams({ to: digits.length === 9 ? "48" + digits : digits, message, format: "json", encoding: "utf-8" });
  if (process.env.SMS_FROM) body.set("from", process.env.SMS_FROM);
  try {
    const res = await fetch("https://api.smsapi.pl/sms.do", { method: "POST", headers: { Authorization: `Bearer ${token}` }, body });
    return res.ok;
  } catch {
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

export async function notifyNewBooking(b: Full) {
  const tz = b.business.timezone;
  const when = fmtLong(b.start, tz);
  const lines: [string, string][] = [
    ["Usługa", b.service.name],
    ["Kiedy", when],
    [b.business.resourceLabel, b.resource.name],
    ["Cena", priceLine(b)],
    ["Kod", b.code],
  ];
  if (b.business.address) lines.push(["Adres", b.business.address]);
  const jobs: Promise<unknown>[] = [];
  if (b.email) {
    jobs.push(
      sendEmail(
        b.email,
        `Rezerwacja potwierdzona: ${b.business.name}, ${when}`,
        mail(`Do zobaczenia, ${esc(b.name.split(" ")[0])}!`, lines, { href: manageUrl(b), label: "Zmień albo odwołaj" }, b.business.phone ? `Pytania? Zadzwoń: ${esc(b.business.phone)}` : undefined, b.business.accent),
        b.business.email,
      ),
    );
  }
  jobs.push(sendSms(b.phone, `${b.business.name}: rezerwacja ${when}, ${b.service.name}. Kod ${b.code}. Zmiana: ${manageUrl(b)}`));
  if (b.source === "ONLINE") {
    jobs.push(
      sendEmail(
        b.business.email,
        `Nowa rezerwacja: ${b.name}, ${when}`,
        mail("Nowa rezerwacja", [["Klient", b.name], ["Telefon", b.phone], ...lines], { href: `${appUrl()}/panel`, label: "Otwórz panel" }),
      ),
    );
  }
  await Promise.allSettled(jobs);
}

export async function notifyCancelled(b: Full, byOwner: boolean) {
  const when = fmtLong(b.start, b.business.timezone);
  const jobs: Promise<unknown>[] = [];
  if (byOwner) {
    if (b.email) jobs.push(sendEmail(b.email, `Rezerwacja odwołana: ${b.business.name}`, mail("Rezerwacja odwołana", [["Usługa", b.service.name], ["Kiedy", when]], { href: `${appUrl()}/r/${b.business.slug}`, label: "Wybierz inny termin" })));
    jobs.push(sendSms(b.phone, `${b.business.name}: Twoja rezerwacja ${when} została odwołana. Nowy termin: ${appUrl()}/r/${b.business.slug}`));
  } else {
    jobs.push(sendEmail(b.business.email, `Klient odwołał: ${b.name}, ${when}`, mail("Klient odwołał rezerwację", [["Klient", b.name], ["Telefon", b.phone], ["Usługa", b.service.name], ["Kiedy", when]])));
  }
  await Promise.allSettled(jobs);
}

export async function notifyReminder(b: Full) {
  const when = fmtLong(b.start, b.business.timezone);
  await sendSms(b.phone, `Przypomnienie: ${b.business.name}, ${when}. Nie możesz? Odwołaj: ${manageUrl(b)}`);
}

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
