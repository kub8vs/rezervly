// Trwała kolejka zadań (outbox). Zadanie zapisujemy w bazie, a wysyłka dzieje się poza transakcją rezerwacji.
// Ponowienia: 1, 5, 15, 60 min; po 5 nieudanych próbach zadanie trafia do ręcznej kolejki (failedAt).
import { Prisma } from "@prisma/client";
import { prisma } from "./db";
import { sendEmail, sendSms } from "./notify";

const BACKOFF_MIN = [1, 5, 15, 60];
export const MAX_ATTEMPTS = 5;

type Handler = (p: Record<string, unknown>) => Promise<boolean>;
const handlers: Record<string, Handler> = {
  // mail bez firmy (np. zapytanie ze strony do The Domain). Bez RESEND_API_KEY: tylko log, zadanie zostaje otwarte jako „DEV”.
  async mail(p) {
    if (!p.to) throw new Error("Brak adresu odbiorcy (LEADS_TO)");
    return sendEmail(String(p.to), String(p.subject), String(p.html), (p.replyTo as string) ?? null);
  },
  // ponowienie nieudanej wysyłki do gościa (z notify.ts); retry: true = bez kolejnego wpisu do kolejki
  async email(p) {
    const biz = p.businessId ? await prisma.business.findUnique({ where: { id: String(p.businessId) }, select: { id: true, demo: true } }) : null;
    return sendEmail(String(p.to), String(p.subject), String(p.html), (p.replyTo as string) ?? null, { biz, bookingId: (p.bookingId as string) ?? null, retry: true });
  },
  async sms(p) {
    const biz = p.businessId ? await prisma.business.findUnique({ where: { id: String(p.businessId) }, select: { id: true, demo: true } }) : null;
    return sendSms(String(p.to), String(p.message), { biz, bookingId: (p.bookingId as string) ?? null, retry: true });
  },
};

export async function enqueue(kind: keyof typeof handlers | string, payload: Prisma.InputJsonValue, db: Prisma.TransactionClient | typeof prisma = prisma) {
  return db.job.create({ data: { kind, payload } });
}

/** Wykonuje zaległe zadania. Każde zadanie najpierw „rezerwujemy” (runAt +10 min), żeby dwa crony go nie zdublowały. */
export async function runJobs(limit = 50) {
  const out = { done: 0, retried: 0, failed: 0, devOnly: 0 };
  const due = await prisma.job.findMany({ where: { doneAt: null, failedAt: null, runAt: { lte: new Date() } }, orderBy: { runAt: "asc" }, take: limit });
  for (const j of due) {
    const { count } = await prisma.job.updateMany({ where: { id: j.id, runAt: j.runAt, doneAt: null }, data: { runAt: new Date(Date.now() + 10 * 60e3), attempts: { increment: 1 } } });
    if (!count) continue; // ktoś inny już je wziął
    const h = handlers[j.kind];
    let ok = false, err = "";
    try {
      ok = h ? await h(j.payload as Record<string, unknown>) : false;
      if (!h) err = `Nieznany rodzaj zadania: ${j.kind}`;
      else if (!ok) err = (j.kind === "sms" ? process.env.SMSAPI_TOKEN : process.env.RESEND_API_KEY) ? "Wysyłka nieudana" : "Brak klucza wysyłki (tryb testowy)";
    } catch (e) { err = String(e).slice(0, 300); }
    const attempts = j.attempts + 1;
    if (ok) { await prisma.job.update({ where: { id: j.id }, data: { doneAt: new Date(), lastError: null } }); out.done++; }
    else if (attempts >= MAX_ATTEMPTS) { await prisma.job.update({ where: { id: j.id }, data: { failedAt: new Date(), lastError: err } }); out.failed++; }
    else { await prisma.job.update({ where: { id: j.id }, data: { runAt: new Date(Date.now() + BACKOFF_MIN[Math.min(attempts - 1, BACKOFF_MIN.length - 1)] * 60e3), lastError: err } }); out.retried++; }
    if (!ok && err.startsWith("Brak klucza")) out.devOnly++;
  }
  return out;
}

/** Alarm: zadania, które czekają dłużej niż 30 minut, i te w ręcznej kolejce. */
export async function jobHealth() {
  const [overdue, manual] = await Promise.all([
    prisma.job.count({ where: { doneAt: null, failedAt: null, createdAt: { lt: new Date(Date.now() - 30 * 60e3) } } }),
    prisma.job.count({ where: { failedAt: { not: null }, doneAt: null } }),
  ]);
  return { overdue, manual, alarm: overdue > 0 || manual > 0 };
}
