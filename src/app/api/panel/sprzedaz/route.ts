import { z } from "zod";
import { audit } from "@/lib/audit";
import { prisma } from "@/lib/db";
import { body, fail, handle, ok } from "@/lib/http";
import { staff } from "@/lib/panelApi";
import { can } from "@/lib/roles";
import { zl } from "@/lib/time";

const Schema = z.object({ product: z.string().trim().min(2).max(80), qty: z.number().int().min(1).max(999), amount: z.number().int().min(1).max(10_000_000), method: z.enum(["CASH", "CARD", "BLIK", "TRANSFER"]) });

/** Sprzedaż na miejscu (napoje, gadżety, karnety): trafia do finansów i rozliczeń. */
export function POST(req: Request) {
  return handle(async () => {
    const u = await staff("sales");
    const d = await body(req, Schema);
    const s = await prisma.sale.create({ data: { businessId: u.businessId, ...d, createdBy: u.email } });
    await audit(u.businessId, u.email, "Sprzedaż", `${d.qty}× ${d.product}: ${zl(d.amount)} (${d.method})`);
    return ok({ id: s.id });
  });
}

/** Pomyłka: usunąć można tylko dzisiejszą sprzedaż (szef: każdą). */
export function DELETE(req: Request) {
  return handle(async () => {
    const u = await staff("sales");
    const id = new URL(req.url).searchParams.get("id") ?? "";
    const s = await prisma.sale.findFirst({ where: { id, businessId: u.businessId } });
    if (!s) return fail("Nie ma takiej sprzedaży", 404);
    if (!can(u.role, "settings") && Date.now() - s.createdAt.getTime() > 12 * 3600e3) return fail("Starszą sprzedaż usuwa szef.", 403);
    await prisma.sale.delete({ where: { id } });
    await audit(u.businessId, u.email, "Usunięcie sprzedaży", `${s.qty}× ${s.product}: ${zl(s.amount)}`);
    return ok();
  });
}
