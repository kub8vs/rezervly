import { z } from "zod";
import { prisma } from "@/lib/db";
import { body, fail, handle, ok } from "@/lib/http";
import { staff } from "@/lib/panelApi";

const Schema = z.array(z.object({ id: z.string().optional(), name: z.string().trim().min(1).max(60), description: z.string().trim().max(300).nullish() })).max(50);

export function PUT(req: Request) {
  return handle(async () => {
    const u = await staff("settings");
    const list = await body(req, Schema);
    if (!list.length) return fail("Potrzebne jest przynajmniej jedno stanowisko.");
    const existing = await prisma.resource.findMany({ where: { businessId: u.businessId } });
    await prisma.$transaction([
      ...existing.filter((e) => !list.some((s) => s.id === e.id)).map((e) => prisma.resource.update({ where: { id: e.id }, data: { active: false } })),
      ...list.map((s, sort) =>
        s.id && existing.some((e) => e.id === s.id)
          ? prisma.resource.update({ where: { id: s.id }, data: { name: s.name, description: s.description ?? undefined, sort, active: true } })
          : prisma.resource.create({ data: { businessId: u.businessId, name: s.name, description: s.description ?? null, sort } }),
      ),
    ]);
    return ok();
  });
}
