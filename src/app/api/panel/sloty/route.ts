import { prisma } from "@/lib/db";
import { fail, handle, ok } from "@/lib/http";
import { staff } from "@/lib/panelApi";
import { daySlots } from "@/lib/slots";

export const dynamic = "force-dynamic";

/** Wolne godziny dla recepcji: te same reguły co na stronie, ale bez wymaganego wyprzedzenia (klient stoi przy ladzie). */
export function GET(req: Request) {
  return handle(async () => {
    const u = await staff("book");
    const p = new URL(req.url).searchParams;
    const date = p.get("data") ?? "";
    if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) return fail("Zła data");
    const service = await prisma.service.findFirst({ where: { id: p.get("usluga") ?? "", businessId: u.businessId } });
    if (!service) return fail("Nie ma takiej usługi", 404);
    const resources = await prisma.resource.findMany({ where: { businessId: u.businessId, active: true }, orderBy: { sort: "asc" } });
    const slots = await daySlots(u.business, resources, service, date, new Date(), true, 1);
    return ok({ slots }, { headers: { "Cache-Control": "no-store" } });
  });
}
