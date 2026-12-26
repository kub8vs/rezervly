import { prisma } from "@/lib/db";
import { fail, handle, ok } from "@/lib/http";
import { staff } from "@/lib/panelApi";
import { quoteGroup } from "@/lib/pricing";

export const dynamic = "force-dynamic";

/** Cena przed zapisaniem w panelu: ta sama wycena co przy zapisie, z kodami „tylko panel”. */
export function GET(req: Request) {
  return handle(async () => {
    const u = await staff("book");
    const p = new URL(req.url).searchParams;
    const service = await prisma.service.findFirst({ where: { id: p.get("usluga") ?? "", businessId: u.businessId, active: true } });
    if (!service) return fail("Nie ma takiej usługi", 404);
    const raw = (p.get("stanowiska") ?? "").split(",").filter(Boolean).slice(0, 50);
    const ids = (await prisma.resource.findMany({ where: { id: { in: raw }, businessId: u.businessId }, select: { id: true } })).map((x) => x.id);
    const s = p.get("start");
    const q = await quoteGroup(u.business, service, ids, s && !Number.isNaN(Date.parse(s)) ? new Date(s) : null, p.get("kod"), true);
    return ok({ list: q.list, discount: q.discount, total: q.total, voucher: q.voucher?.amount ?? 0, error: q.error, auto: q.auto }, { headers: { "Cache-Control": "no-store" } });
  });
}
