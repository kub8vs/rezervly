import { z } from "zod";
import { audit } from "@/lib/audit";
import { prisma } from "@/lib/db";
import { body, fail, handle, ok } from "@/lib/http";
import { staff } from "@/lib/panelApi";
import { cleanCode } from "@/lib/pricing";

const Schema = z.object({
  code: z.string().trim().min(3).max(30),
  percent: z.number().int().min(1).max(100).nullish(),
  amountOff: z.number().int().min(100).nullish(), // grosze
  validFrom: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).nullish(),
  validTo: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).nullish(),
  maxUses: z.number().int().min(1).nullish(),
  panelOnly: z.boolean().optional(),
  stacks: z.boolean().optional(),
});

export function POST(req: Request) {
  return handle(async () => {
    const u = await staff("codes");
    const d = await body(req, Schema);
    if (!d.percent === !d.amountOff) return fail("Podaj rabat w % albo w zł.");
    const code = cleanCode(d.code);
    if (!/^[A-Z0-9_-]+$/.test(code)) return fail("Kod: tylko litery, cyfry i myślnik.");
    if (code.startsWith("RZ-")) return fail("Kody zaczynające się od RZ- są zarezerwowane dla bonów.");
    const exists = await prisma.discountCode.findUnique({ where: { businessId_code: { businessId: u.businessId, code } } });
    if (exists) return fail("Taki kod już istnieje.", 409);
    await prisma.discountCode.create({
      data: {
        businessId: u.businessId, code, percent: d.percent ?? null, amountOff: d.amountOff ?? null, maxUses: d.maxUses ?? null, panelOnly: !!d.panelOnly, stacks: d.stacks ?? true,
        validFrom: d.validFrom ? new Date(d.validFrom + "T00:00:00Z") : null, validTo: d.validTo ? new Date(d.validTo + "T23:59:59Z") : null,
      },
    });
    await audit(u.businessId, u.email, "Nowy kod rabatowy", code);
    return ok();
  });
}
