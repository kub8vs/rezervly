import { z } from "zod";
import { audit } from "@/lib/audit";
import { seal } from "@/lib/crypto";
import { prisma } from "@/lib/db";
import { body, fail, handle, ok } from "@/lib/http";
import { staff } from "@/lib/panelApi";
import { isProduction } from "@/lib/env";
import { testCredentials } from "@/lib/payments";

const Schema = z.object({
  payMode: z.enum(["ONSITE", "ONLINE", "BOTH"]),
  holdMin: z.number().int().min(5).max(60),
  tpayClientId: z.string().trim().max(200).nullish(),
  tpaySecret: z.string().trim().max(500).nullish(), // puste = bez zmian
  tpaySecurity: z.string().trim().max(200).nullish(), // puste = bez zmian
  tpaySandbox: z.boolean(),
  vatRate: z.number().int().refine((n) => [0, 5, 8, 23].includes(n)),
  vouchersOn: z.boolean(),
  voucherMonths: z.number().int().min(1).max(36),
});

/** Ustawienia płatności firmy. Klucze Tpay zapisujemy zaszyfrowane i od razu sprawdzamy w Tpay. */
export function PUT(req: Request) {
  return handle(async () => {
    const u = await staff("settings");
    const d0 = await body(req, Schema);
    // demo: klucze Tpay są fikcyjne i nigdy nie trafiają do Tpay
    const d = u.business.demo ? { ...d0, tpayClientId: null, tpaySecret: null, tpaySecurity: null } : d0;
    const data = {
      payMode: d.payMode, holdMin: d.holdMin, tpaySandbox: d.tpaySandbox, vatRate: d.vatRate, vouchersOn: d.vouchersOn, voucherMonths: d.voucherMonths,
      tpayClientId: d.tpayClientId || null,
      ...(d.tpaySecret ? { tpaySecret: seal(d.tpaySecret) } : {}),
      ...(d.tpaySecurity ? { tpaySecurity: seal(d.tpaySecurity) } : {}),
      ...(!d.tpayClientId ? { tpaySecret: null, tpaySecurity: null } : {}),
    };
    const next = { ...u.business, ...data };
    if (d.payMode !== "ONSITE" && !(next.tpayClientId && next.tpaySecret) && isProduction() && !u.business.demo)
      return fail("Płatności online wymagają kluczy Tpay. Wklej je poniżej albo zostaw „Na miejscu”.");
    if (next.tpayClientId && next.tpaySecret) {
      try {
        await testCredentials(next);
      } catch {
        return fail("Tpay nie przyjął tych kluczy. Sprawdź Client ID i Client Secret (i czy to nie sandbox).");
      }
    }
    await prisma.business.update({ where: { id: u.businessId }, data });
    await audit(u.businessId, u.email, "Ustawienia płatności", d.payMode);
    return ok();
  });
}
