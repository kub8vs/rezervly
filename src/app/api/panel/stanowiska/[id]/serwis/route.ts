import { z } from "zod";
import { audit } from "@/lib/audit";
import { prisma } from "@/lib/db";
import { body, fail, handle, ok } from "@/lib/http";
import { staff } from "@/lib/panelApi";

const Schema = z.object({ off: z.boolean().optional(), note: z.string().trim().max(120).nullish(), until: z.string().datetime().nullish() });

/** Serwis stanowiska: wyłączone z rezerwacji do `until` (albo do odwołania). */
export async function POST(req: Request, props: { params: Promise<{ id: string }> }) {
  const params = await props.params;
  return handle(async () => {
    const u = await staff("blocks");
    const d = await body(req, Schema);
    const r = await prisma.resource.findFirst({ where: { id: params.id, businessId: u.businessId } });
    if (!r) return fail("Nie ma takiego stanowiska", 404);
    if (d.off) {
      await prisma.resource.update({ where: { id: r.id }, data: { serviceNote: null, serviceUntil: null, serviceBy: null } });
      await audit(u.businessId, u.email, "Koniec serwisu", r.name);
      return ok();
    }
    if (!d.note || d.note.length < 2) return fail("Wpisz powód serwisu.");
    await prisma.resource.update({ where: { id: r.id }, data: { serviceNote: d.note, serviceUntil: d.until ? new Date(d.until) : null, serviceBy: u.email } });
    const clash = await prisma.booking.count({ where: { resourceId: r.id, status: { in: ["CONFIRMED", "PAID", "PENDING"] }, end: { gt: new Date() }, ...(d.until ? { start: { lt: new Date(d.until) } } : {}) } });
    await audit(u.businessId, u.email, "Serwis stanowiska", `${r.name}: ${d.note}`);
    return ok({ clash });
  });
}
