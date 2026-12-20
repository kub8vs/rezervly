import { z } from "zod";
import { audit } from "@/lib/audit";
import { cancelBooking } from "@/lib/bookings";
import { prisma } from "@/lib/db";
import { body, fail, handle, ok } from "@/lib/http";
import { staff } from "@/lib/panelApi";
import { can } from "@/lib/roles";

const Schema = z.object({
  status: z.enum(["CONFIRMED", "CANCELLED", "COMPLETED", "NO_SHOW"]),
  refund: z.number().int().min(0).optional(), // grosze, tylko szef
});
const LABEL: Record<string, string> = { CONFIRMED: "Przywrócenie", COMPLETED: "Przyszedł", NO_SHOW: "Nie przyszedł" };

export function PATCH(req: Request, { params }: { params: { id: string } }) {
  return handle(async () => {
    const u = await staff("book");
    const d = await body(req, Schema);
    const b = await prisma.booking.findFirst({ where: { id: params.id, businessId: u.businessId } });
    if (!b) return fail("Nie ma takiej rezerwacji", 404);
    if (d.status === "CANCELLED") {
      if (d.refund && !can(u.role, "refunds")) return fail("Zwrot może zrobić tylko szef.", 403);
      await cancelBooking(b.id, { actor: u.email, byOwner: true, refundAmount: d.refund ?? 0 });
      return ok();
    }
    if (b.status === "CANCELLED" || b.status === "EXPIRED") {
      // przywrócenie odwołanej: termin mógł zostać zajęty – pilnuje tego constraint w bazie
      if (b.refundAmount > 0) return fail("Ta rezerwacja ma już zwrot pieniędzy. Dodaj nową.");
      try {
        await prisma.booking.update({ where: { id: b.id }, data: { status: b.paidAt ? "PAID" : "CONFIRMED", cancelledAt: null } });
      } catch {
        return fail("Ten termin jest już zajęty. Dodaj rezerwację na inną godzinę.", 409);
      }
    } else {
      const status = d.status === "CONFIRMED" ? (b.paidAt ? "PAID" : "CONFIRMED") : d.status;
      await prisma.booking.update({ where: { id: b.id }, data: { status, checkedInAt: d.status === "COMPLETED" ? new Date() : null } });
    }
    await audit(u.businessId, u.email, LABEL[d.status] ?? d.status, b.code, b.id);
    return ok();
  });
}
