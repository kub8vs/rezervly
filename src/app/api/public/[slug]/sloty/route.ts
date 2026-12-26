import { prisma } from "@/lib/db";
import { fail, ok } from "@/lib/http";
import { daySlots } from "@/lib/slots";

export const dynamic = "force-dynamic";

export async function GET(req: Request, props: { params: Promise<{ slug: string }> }) {
  const params = await props.params;
  const u = new URL(req.url);
  const date = u.searchParams.get("data") ?? "";
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) return fail("Zła data");
  const b = await prisma.business.findUnique({ where: { slug: params.slug } });
  if (!b) return fail("Nie ma takiej firmy", 404);
  const service = await prisma.service.findFirst({ where: { id: u.searchParams.get("usluga") ?? "", businessId: b.id, active: true } });
  if (!service) return fail("Nie ma takiej usługi", 404);
  let resources = await prisma.resource.findMany({ where: { businessId: b.id, active: true }, orderBy: { sort: "asc" } });
  const who = u.searchParams.get("osoba");
  if (who) resources = resources.filter((r) => r.id === who);
  const need = Math.max(1, Math.min(50, Number(u.searchParams.get("ile")) || 1));
  const slots = await daySlots(b, resources, service, date, new Date(), false, need);
  return ok({ date, slots }, { headers: { "Cache-Control": "no-store" } });
}
