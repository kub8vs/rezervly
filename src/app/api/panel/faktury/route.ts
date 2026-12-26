import { z } from "zod";
import { audit } from "@/lib/audit";
import { prisma } from "@/lib/db";
import { body, fail, handle, ok } from "@/lib/http";
import { issueInvoice, issueVoucherInvoice } from "@/lib/invoices";
import { staff } from "@/lib/panelApi";

const Schema = z.object({ kind: z.enum(["booking", "voucher"]), id: z.string() });

/** Wystaw (albo ponów) fakturę z listy faktur. */
export function POST(req: Request) {
  return handle(async () => {
    const u = await staff("finance");
    const d = await body(req, Schema);
    if (d.kind === "booking") {
      const b = await prisma.booking.findFirst({ where: { id: d.id, businessId: u.businessId } });
      if (!b) return fail("Nie ma takiej rezerwacji", 404);
      const inv = await issueInvoice(b);
      await audit(u.businessId, u.email, "Faktura", `${b.code}: ${inv.number}`, b.id);
      return ok(inv);
    }
    const v = await prisma.voucher.findFirst({ where: { id: d.id, businessId: u.businessId } });
    if (!v) return fail("Nie ma takiego bonu", 404);
    const inv = await issueVoucherInvoice(v);
    await audit(u.businessId, u.email, "Faktura", `Bon ${v.code}: ${inv.number}`);
    return ok(inv);
  });
}
