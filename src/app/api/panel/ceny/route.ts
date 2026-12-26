import { z } from "zod";
import { audit } from "@/lib/audit";
import { prisma } from "@/lib/db";
import { body, handle, ok } from "@/lib/http";
import { staff } from "@/lib/panelApi";

// Cennik stanowisko × usługa. Pusta cena = cena usługi.
const Schema = z.array(z.object({ resourceId: z.string(), serviceId: z.string(), price: z.number().int().min(0).max(10_000_000).nullable() })).max(2000);

export function PUT(req: Request) {
  return handle(async () => {
    const u = await staff("settings");
    const list = await body(req, Schema);
    const [res, svc] = await Promise.all([
      prisma.resource.findMany({ where: { businessId: u.businessId }, select: { id: true } }),
      prisma.service.findMany({ where: { businessId: u.businessId }, select: { id: true } }),
    ]);
    const okR = new Set(res.map((r) => r.id));
    const okS = new Set(svc.map((s) => s.id));
    const rows = list.filter((x) => okR.has(x.resourceId) && okS.has(x.serviceId));
    await prisma.$transaction([
      prisma.resourcePrice.deleteMany({ where: { businessId: u.businessId } }),
      prisma.resourcePrice.createMany({ data: rows.filter((x) => x.price != null).map((x) => ({ businessId: u.businessId, resourceId: x.resourceId, serviceId: x.serviceId, price: x.price! })) }),
    ]);
    await audit(u.businessId, u.email, "Cennik stanowisk", `${rows.filter((x) => x.price != null).length} cen`);
    return ok();
  });
}
