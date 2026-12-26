// Sprawy pieniężne i księga wpłat. Zasada: system nie oddaje pieniędzy „sam z siebie” poza bramką online;
// gotówkę i sytuacje sporne zapisuje jako sprawę, którą zamyka człowiek (kto, ile, dlaczego, kiedy).
import { Prisma } from "@prisma/client";
import { prisma } from "./db";
import { audit } from "./audit";

export type CaseKind = "CASH_REFUND" | "REFUND_FAILED" | "LATE_PAYMENT" | "VOUCHER_SHORT" | "AMOUNT_MISMATCH";
export const CASE_LABEL: Record<string, string> = {
  CASH_REFUND: "Zwrot gotówki do wydania",
  REFUND_FAILED: "Zwrot online nie przeszedł",
  LATE_PAYMENT: "Wpłata po czasie, termin zajęty",
  VOUCHER_SHORT: "Wpłata po czasie, bon już wykorzystany",
  AMOUNT_MISMATCH: "Kwota wpłaty się nie zgadza",
};

type Db = Prisma.TransactionClient | typeof prisma;

/** Otwiera sprawę (jedna otwarta sprawa danego rodzaju na rezerwację). */
export async function openCase(c: { businessId: string; bookingId?: string | null; voucherId?: string | null; kind: CaseKind; amount: number; reason: string; by: string }, db: Db = prisma) {
  const dup = await db.moneyCase.findFirst({ where: { businessId: c.businessId, kind: c.kind, status: "OPEN", bookingId: c.bookingId ?? null, voucherId: c.voucherId ?? null } });
  if (dup) return dup;
  const x = await db.moneyCase.create({ data: { businessId: c.businessId, bookingId: c.bookingId ?? null, voucherId: c.voucherId ?? null, kind: c.kind, amount: c.amount, reason: c.reason.slice(0, 500), createdBy: c.by } });
  await audit(c.businessId, c.by, CASE_LABEL[c.kind], `${(c.amount / 100).toFixed(2)} zł: ${c.reason}`, c.bookingId ?? undefined);
  return x;
}

/**
 * Zamknięcie sprawy przez osobę, która wydała / rozliczyła pieniądze. Dla zwrotu gotówki dopiero teraz
 * zapisujemy refundAmount na rezerwacji (wtedy spada w finansach), nigdy więcej niż zapłacono gotówką.
 */
export async function resolveCase(id: string, businessId: string, by: string, r: { done: boolean; amount?: number; note: string }) {
  return prisma.$transaction(async (tx) => {
    const c = await tx.moneyCase.findFirst({ where: { id, businessId } });
    if (!c) throw Object.assign(new Error("Nie ma takiej sprawy."), { expose: true, status: 404 });
    if (c.status !== "OPEN") return c;
    const amount = Math.max(0, Math.min(r.amount ?? c.amount, c.amount));
    // zwrot zrobiony ręcznie (gotówka albo ponowiony w panelu Tpay): dopiero teraz liczy się w finansach
    if (r.done && (c.kind === "CASH_REFUND" || c.kind === "REFUND_FAILED") && c.bookingId) {
      await tx.booking.update({ where: { id: c.bookingId }, data: { refundAmount: { increment: amount } } });
    }
    const upd = await tx.moneyCase.update({ where: { id }, data: { status: r.done ? "DONE" : "DROPPED", resolvedBy: by, resolvedAt: new Date(), resolution: `${r.note.slice(0, 300)}${r.done ? ` (kwota ${(amount / 100).toFixed(2)} zł)` : ""}` } });
    await tx.auditLog.create({ data: { businessId, actor: by, action: r.done ? "Sprawa zamknięta" : "Sprawa odrzucona", details: `${CASE_LABEL[c.kind]}: ${(amount / 100).toFixed(2)} zł. ${r.note}`.slice(0, 500), bookingId: c.bookingId } });
    return upd;
  });
}

/** Zapis wpłaty/zwrotu w księdze. Zwraca false, gdy to samo zdarzenie już było (powtórzone powiadomienie). */
export async function recordPayment(e: { businessId: string; provider: string; ref: string; kind: "PAID" | "REFUND"; amount: number; currency?: string; bookingId?: string | null; voucherId?: string | null }, db: Db = prisma) {
  const rows = await db.$executeRaw`INSERT INTO "PaymentEvent" ("id","businessId","provider","ref","kind","amount","currency","bookingId","voucherId")
    VALUES (${"pe_" + crypto.randomUUID()}, ${e.businessId}, ${e.provider}, ${e.ref}, ${e.kind}, ${e.amount}, ${e.currency ?? "PLN"}, ${e.bookingId ?? null}, ${e.voucherId ?? null})
    ON CONFLICT ("provider","ref","kind") DO NOTHING`;
  return rows > 0;
}
