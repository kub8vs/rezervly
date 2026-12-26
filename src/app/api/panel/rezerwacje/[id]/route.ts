import { z } from "zod";
import { audit } from "@/lib/audit";
import { BookingError, cancelBooking, rescheduleBooking, sameGroup, TX } from "@/lib/bookings";
import { prisma } from "@/lib/db";
import { body, fail, handle, ok } from "@/lib/http";
import { InvoiceBuyer, invoicePdfUrl, invoicesLive, issueInvoice } from "@/lib/invoices";
import { CASE_LABEL } from "@/lib/money";
import { notifyPayLink } from "@/lib/notify";
import { staff } from "@/lib/panelApi";
import { can } from "@/lib/roles";
import { validStart } from "@/lib/slots";
import { zl, zoned } from "@/lib/time";
import { takeFromVoucher } from "@/lib/vouchers";

const Schema = z.union([
  z.object({ status: z.enum(["CONFIRMED", "CANCELLED", "COMPLETED", "NO_SHOW"]), refund: z.number().int().min(0).optional(), group: z.boolean().optional() }),
  z.object({ action: z.literal("price"), price: z.number().int().min(0).max(10_000_000), note: z.string().trim().min(2, "Wpisz powód zmiany ceny.").max(160) }),
  z.object({ action: z.literal("pay"), method: z.enum(["CASH", "CARD", "BLIK", "TRANSFER"]) }),
  z.object({ action: z.literal("unpay") }),
  z.object({ action: z.literal("move"), start: z.string().datetime(), resourceId: z.string().nullish() }),
  z.object({ action: z.literal("note"), note: z.string().max(500) }),
  z.object({ action: z.literal("invoice"), buyer: InvoiceBuyer.nullish() }),
  z.object({ action: z.literal("paylink") }),
]);
const LABEL: Record<string, string> = { CONFIRMED: "Przywrócenie", COMPLETED: "Przyszedł", NO_SHOW: "Nie przyszedł" };
const METHOD: Record<string, string> = { CASH: "gotówka", CARD: "karta", BLIK: "BLIK", TRANSFER: "przelew" };

export async function PATCH(req: Request, props: { params: Promise<{ id: string }> }) {
  const params = await props.params;
  return handle(async () => {
    const u = await staff("book");
    const d = await body(req, Schema);
    const b = await prisma.booking.findFirst({ where: { id: params.id, businessId: u.businessId }, include: { business: true, service: true, resource: true } });
    if (!b) return fail("Nie ma takiej rezerwacji", 404);

    if ("action" in d) {
      switch (d.action) {
        case "price": {
          const adjust = d.price - b.price;
          await prisma.booking.update({ where: { id: b.id }, data: { priceAdjust: adjust, priceAdjustNote: adjust ? d.note : null } });
          await audit(u.businessId, u.email, "Korekta ceny", `${b.code}: ${zl(b.price)} → ${zl(d.price)} (${d.note})`, b.id);
          return ok({ adjust });
        }
        case "pay": {
          if (b.paidAt && b.paymentProvider !== "onsite") return fail("Ta rezerwacja jest już opłacona online.");
          await prisma.booking.update({ where: { id: b.id }, data: { paidAt: new Date(), paymentProvider: "onsite", paymentMethod: d.method, ...(b.status === "CONFIRMED" || b.status === "PENDING" ? { status: "PAID", holdExpiresAt: null } : {}) } });
          await audit(u.businessId, u.email, "Zapłata na miejscu", `${b.code}: ${zl(b.price + b.priceAdjust)}, ${METHOD[d.method]}`, b.id);
          return ok();
        }
        case "unpay": {
          if (b.paymentProvider !== "onsite") return fail("Cofnąć można tylko płatność na miejscu.");
          await prisma.booking.update({ where: { id: b.id }, data: { paidAt: null, paymentProvider: null, paymentMethod: null, ...(b.status === "PAID" ? { status: "CONFIRMED" } : {}) } });
          await audit(u.businessId, u.email, "Cofnięcie zapłaty na miejscu", b.code, b.id);
          return ok();
        }
        case "move": {
          const start = new Date(d.start);
          if (!(await validStart(b.business, b.service, start, new Date(), true))) return fail("Ta godzina jest poza godzinami otwarcia.");
          try {
            await rescheduleBooking(b.id, start, { actor: u.email, resourceId: d.resourceId, panel: true });
          } catch (e) {
            if (e instanceof BookingError) return fail(e.message, 409);
            throw e;
          }
          return ok();
        }
        case "note": {
          await prisma.booking.update({ where: { id: b.id }, data: { note: d.note.trim() || null } });
          return ok();
        }
        case "invoice": {
          if (!can(u.role, "reports") && !can(u.role, "settings")) return fail("Fakturę wystawia szef albo księgowość.", 403);
          const inv = await issueInvoice(b, d.buyer ?? undefined);
          await audit(u.businessId, u.email, "Faktura", `${b.code}: ${inv.number}`, b.id);
          return ok(inv);
        }
        case "paylink": {
          if (b.status !== "PENDING" || !b.paymentUrl) return fail("Ta rezerwacja nie czeka na płatność.");
          const total = (await sameGroup(b)).reduce((s, x) => s + x.price, 0);
          await notifyPayLink(b, b.paymentUrl, total);
          return ok();
        }
      }
    }

    const list = d.group ? await sameGroup(b) : [b];
    if (d.status === "CANCELLED") {
      if (d.refund && !can(u.role, "refunds")) return fail("Zwrot może zrobić tylko szef.", 403);
      let failed = 0;
      for (const x of list) if ((await cancelBooking(x.id, { actor: u.email, byOwner: true, refundAmount: x.id === b.id ? d.refund ?? 0 : d.refund ? x.price : 0 })).refundError) failed++;
      if (failed) return ok({ warning: "Rezerwacja odwołana, ale zwrot w Tpay NIE przeszedł. Zrób go ręcznie w panelu Tpay i zamknij sprawę w zakładce „Sprawy”." });
      return ok();
    }
    for (const x of list) {
      const gone = x.status === "CANCELLED" || x.status === "EXPIRED";
      // odwołane stanowisko w grupie nie wraca przy odhaczeniu przyjścia; przywraca tylko jawne „Przywróć” (CONFIRMED)
      if (gone && d.status !== "CONFIRMED") {
        if (x.id === b.id) return fail("Ta rezerwacja jest odwołana. Najpierw ją przywróć.");
        continue;
      }
      if (gone) {
        // przywrócenie odwołanej: termin mógł zostać zajęty (pilnuje constraint), bon zdejmujemy ponownie
        if (x.refundAmount > 0) return fail("Ta rezerwacja ma już zwrot pieniędzy. Dodaj nową.");
        try {
          await prisma.$transaction(async (tx) => {
            await tx.booking.update({ where: { id: x.id }, data: { status: x.paidAt ? "PAID" : "CONFIRMED", cancelledAt: null, holdExpiresAt: null } });
            const back = await tx.voucherUse.aggregate({ where: { bookingId: x.id }, _sum: { amount: true } });
            const owed = x.voucherAmount - (back._sum.amount ?? 0);
            if (x.voucherCode && owed > 0 && !(await takeFromVoucher(tx, x.voucherCode, x.id, owed))) throw new BookingError("Bonu nie da się już użyć (wykorzystany albo anulowany). Dodaj nową rezerwację.");
          }, TX);
        } catch (e) {
          if (e instanceof BookingError) return fail(e.message);
          return fail("Ten termin jest już zajęty. Dodaj rezerwację na inną godzinę.", 409);
        }
      } else {
        const status = d.status === "CONFIRMED" ? (x.paidAt ? "PAID" : "CONFIRMED") : d.status;
        await prisma.booking.update({ where: { id: x.id }, data: { status, checkedInAt: d.status === "COMPLETED" ? new Date() : null, checkedInBy: d.status === "COMPLETED" ? u.email : null } });
      }
      await audit(u.businessId, u.email, LABEL[d.status] ?? d.status, x.code, x.id);
    }
    return ok();
  });
}

/** Szczegóły do prawego panelu (id albo kod). Sam odczyt, tylko rezerwacje tej firmy. */
export async function GET(_req: Request, props: { params: Promise<{ id: string }> }) {
  const { id } = await props.params;
  return handle(async () => {
    const u = await staff("bookings");
    const biz = u.business;
    const tz = biz.timezone;
    const b = await prisma.booking.findFirst({ where: { businessId: biz.id, OR: [{ id }, { code: id }] }, include: { service: true, resource: true, customer: { select: { id: true, note: true } } } });
    if (!b) return fail("Nie ma takiej rezerwacji. Mogła zostać usunięta.", 404);
    const [group, log, notes, cases] = await Promise.all([
      b.groupId ? prisma.booking.findMany({ where: { businessId: biz.id, groupId: b.groupId }, include: { resource: true }, orderBy: { createdAt: "asc" } }) : Promise.resolve([b]),
      prisma.auditLog.findMany({ where: { businessId: biz.id, OR: [{ bookingId: b.id }, ...(b.groupId ? [{ details: { contains: b.groupId } }] : [])] }, orderBy: { createdAt: "desc" }, take: 30 }),
      prisma.notificationLog.findMany({ where: { businessId: biz.id, bookingId: b.id }, orderBy: { createdAt: "desc" }, take: 20 }),
      prisma.moneyCase.findMany({ where: { businessId: biz.id, status: "OPEN", bookingId: { in: [b.id] } } }),
    ]);
    const z = zoned(b.start, tz);
    const online = (x: { paidAt: Date | null; paymentProvider: string | null }) => !!x.paidAt && !["onsite", "voucher"].includes(x.paymentProvider ?? "");
    return ok({
      id: b.id, code: b.code, name: b.name, phone: b.phone, email: b.email, note: b.note ?? "", status: b.status, source: b.source, createdBy: b.createdBy, createdAt: b.createdAt,
      day: z.dateStr, time: z.timeStr, endTime: zoned(b.end, tz).timeStr, start: b.start, end: b.end, tz,
      service: b.service.name, serviceId: b.serviceId, resource: b.resource.name, resourceId: b.resourceId, resourceLabel: biz.resourceLabel,
      checkedInAt: b.checkedInAt, checkedInBy: b.checkedInBy,
      listPrice: b.listPrice, discountAmount: b.discountAmount, discountCode: b.discountCode, voucherAmount: b.voucherAmount, voucherCode: b.voucherCode,
      priceAdjustNote: b.priceAdjustNote, canPayLink: b.status === "PENDING" && !!b.paymentUrl, holdExpiresAt: b.holdExpiresAt,
      invoice: { number: b.invoiceNumber, error: b.invoiceError, buyer: b.invoiceBuyer, pdf: b.invoiceToken && invoicesLive(biz) ? invoicePdfUrl(biz, b.invoiceToken) : null },
      customer: b.customer,
      group: group.map((x) => ({
        id: x.id, code: x.code, resource: x.resource.name, status: x.status, start: x.start, end: x.end, price: x.price, priceAdjust: x.priceAdjust, paid: !!x.paidAt, arrived: !!x.checkedInAt || x.status === "COMPLETED",
        refund: x.refundAmount, paidOnline: online(x), onsite: x.paymentProvider === "onsite", method: x.paymentMethod, provider: x.paymentProvider, paidAt: x.paidAt, voucherAmount: x.voucherAmount,
      })),
      cases: cases.map((c) => ({ id: c.id, label: CASE_LABEL[c.kind] ?? c.kind, amount: c.amount, reason: c.reason })),
      history: [
        ...log.map((l) => ({ at: l.createdAt, who: l.actor, what: `${l.action}${l.details ? `: ${l.details}` : ""}` })),
        ...notes.map((n) => ({ at: n.createdAt, who: n.channel === "SMS" ? "SMS" : "E-mail", what: `${n.subject ?? n.body.slice(0, 90)} → ${n.to}${n.status === "DEV" ? " (tryb testowy, nie wysłano)" : n.status === "FAILED" ? " (nie wyszło)" : ""}` })),
      ].sort((x, y) => y.at.getTime() - x.at.getTime()),
      can: { refund: can(u.role, "refunds"), invoice: can(u.role, "finance"), cases: can(u.role, "cases") },
    }, { headers: { "Cache-Control": "no-store" } });
  });
}
