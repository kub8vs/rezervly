import { z } from "zod";
import { prisma } from "@/lib/db";
import { body, fail, handle, ok } from "@/lib/http";
import { staff } from "@/lib/panelApi";

const Schema = z.object({ note: z.string().max(1000).nullish(), email: z.string().trim().email().or(z.literal("")).nullish(), name: z.string().trim().min(2).max(80).optional() });

/** Karta klienta: notatka recepcji (np. „woli rano”), poprawka maila i nazwiska. */
export async function PATCH(req: Request, props: { params: Promise<{ id: string }> }) {
  const params = await props.params;
  return handle(async () => {
    const u = await staff("customers");
    const d = await body(req, Schema);
    const c = await prisma.customer.findFirst({ where: { id: params.id, businessId: u.businessId } });
    if (!c) return fail("Nie ma takiego klienta", 404);
    await prisma.customer.update({ where: { id: c.id }, data: { note: d.note ?? c.note, email: d.email === undefined ? c.email : d.email || null, name: d.name ?? c.name } });
    return ok();
  });
}
