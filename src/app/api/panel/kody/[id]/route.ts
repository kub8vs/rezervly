import { z } from "zod";
import { prisma } from "@/lib/db";
import { body, fail, handle, ok } from "@/lib/http";
import { staff } from "@/lib/panelApi";

const Schema = z.object({ active: z.boolean() });

/** Włącz / wyłącz kod (nie usuwamy: historia rabatów w raportach zostaje). */
export async function PATCH(req: Request, props: { params: Promise<{ id: string }> }) {
  const params = await props.params;
  return handle(async () => {
    const u = await staff("codes");
    const d = await body(req, Schema);
    const c = await prisma.discountCode.findFirst({ where: { id: params.id, businessId: u.businessId } });
    if (!c) return fail("Nie ma takiego kodu", 404);
    await prisma.discountCode.update({ where: { id: c.id }, data: { active: d.active } });
    return ok();
  });
}
