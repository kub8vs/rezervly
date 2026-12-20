import { z } from "zod";
import { audit } from "@/lib/audit";
import { body, handle, ok } from "@/lib/http";
import { staff } from "@/lib/panelApi";
import { createVoucher } from "@/lib/vouchers";

const Schema = z.object({
  kind: z.enum(["AMOUNT", "SERVICE"]),
  serviceId: z.string().nullish(),
  amount: z.number().int().nullish(),
  price: z.number().int().min(0).nullish(), // inna cena niż wartość (np. promocja), domyślnie = wartość
  recipient: z.string().trim().max(80).nullish(),
  message: z.string().trim().max(300).nullish(),
  buyerName: z.string().trim().min(2).max(80),
  buyerEmail: z.string().trim().email().or(z.literal("")).nullish(),
  buyerPhone: z.string().trim().max(20).nullish(),
});

/** Sprzedaż bonu na miejscu: od razu aktywny, mail z kodem do kupującego (jeśli podał). */
export function POST(req: Request) {
  return handle(async () => {
    const u = await staff("vouchers");
    const d = await body(req, Schema);
    const { voucher } = await createVoucher(u.business, d, { source: "PANEL", createdBy: u.email, price: d.price ?? undefined });
    await audit(u.businessId, u.email, "Sprzedaż bonu", voucher.code);
    return ok({ code: voucher.code });
  });
}
