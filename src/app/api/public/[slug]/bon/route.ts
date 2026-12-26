import { isDemoTemplate } from "@/lib/demoSession";
import { z } from "zod";
import { prisma } from "@/lib/db";
import { InvoiceBuyer } from "@/lib/invoices";
import { body, fail, handle, limited, ok } from "@/lib/http";
import { createVoucher } from "@/lib/vouchers";

const Schema = z.object({
  kind: z.enum(["AMOUNT", "SERVICE"]),
  serviceId: z.string().nullish(),
  amount: z.number().int().nullish(), // grosze
  recipient: z.string().trim().max(80).nullish(),
  message: z.string().trim().max(300).nullish(),
  buyerName: z.string().trim().min(2).max(80),
  buyerEmail: z.string().trim().email().max(120),
  buyerPhone: z.string().trim().max(20).nullish(),
  invoice: InvoiceBuyer.nullish(),
  www: z.string().optional(),
});

/** Zakup bonu online: zawsze z góry przez Tpay. */
export async function POST(req: Request, props: { params: Promise<{ slug: string }> }) {
  const params = await props.params;
  return handle(async () => {
    if (limited(req, "voucher", 6)) return fail("Za dużo prób. Odczekaj minutę.", 429);
    const d = await body(req, Schema);
    if (d.www) return ok({});
    const b = await prisma.business.findUnique({ where: { slug: params.slug } });
    if (b && isDemoTemplate(b)) return fail("To jest wzorzec demo. Otwórz demo jeszcze raz, żeby dostać własną kopię.", 409);
    if (!b || !b.vouchersOn) return fail("Ta firma nie sprzedaje bonów online.", 404);
    const { checkoutUrl } = await createVoucher(b, d, { source: "ONLINE" });
    return ok({ checkoutUrl });
  });
}
