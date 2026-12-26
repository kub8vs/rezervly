import { z } from "zod";
import { prisma } from "@/lib/db";
import { body, fail, handle, ok } from "@/lib/http";
import { operator } from "@/lib/operator";
import { LAUNCH, resendInvite, setStage, STAGES, type Stage } from "@/lib/orders";

const Schema = z.object({
  stage: z.enum(STAGES.map(([k]) => k) as [Stage, ...Stage[]]).optional(),
  check: z.object({ key: z.enum(LAUNCH.map(([k]) => k) as [string, ...string[]]), done: z.boolean() }).optional(),
  notes: z.string().max(4000).optional(),
  resendInvite: z.boolean().optional(),
});

export async function PATCH(req: Request, props: { params: Promise<{ id: string }> }) {
  const params = await props.params;
  return handle(async () => {
    const u = await operator();
    const d = await body(req, Schema);
    const o = await prisma.order.findUnique({ where: { id: params.id } });
    if (!o) return fail("Nie ma takiego zamówienia.", 404);
    if (d.check) await prisma.order.update({ where: { id: o.id }, data: { checklist: { ...((o.checklist ?? {}) as object), [d.check.key]: d.check.done }, owner: o.owner ?? u.email } });
    if (d.notes !== undefined) await prisma.order.update({ where: { id: o.id }, data: { notes: d.notes } });
    if (d.resendInvite) await resendInvite(o.id);
    if (d.stage) await setStage(o.id, d.stage);
    const x = await prisma.order.findUniqueOrThrow({ where: { id: o.id } });
    return ok({ id: x.id, stage: x.stage, checklist: x.checklist });
  });
}
