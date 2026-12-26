import { z } from "zod";
import { prisma } from "@/lib/db";
import { body, fail, handle, ok } from "@/lib/http";
import { LEAD_STATUSES } from "@/lib/leads";
import { operator } from "@/lib/operator";
import { countMetric } from "@/lib/launch";

const Schema = z.object({
  status: z.enum(LEAD_STATUSES.map(([k]) => k) as [string, ...string[]]).optional(),
  owner: z.string().trim().max(120).nullish(),
  notes: z.string().max(4000).optional(),
  nextActionAt: z.string().datetime().nullish(),
});

/** Prowadzenie zgłoszenia: status, opiekun, notatki, data kolejnego działania. Każda zmiana w historii zgłoszenia. */
export async function PATCH(req: Request, props: { params: Promise<{ id: string }> }) {
  const { id } = await props.params;
  return handle(async () => {
    const u = await operator();
    const d = await body(req, Schema);
    const l = await prisma.lead.findUnique({ where: { id } });
    if (!l) return fail("Nie ma takiego zgłoszenia.", 404);
    const data: Record<string, unknown> = {};
    const log: string[] = [];
    if (d.status && d.status !== l.status) { data.status = d.status; log.push(`status: ${l.status} → ${d.status}`); }
    if (d.owner !== undefined && d.owner !== l.owner) { data.owner = d.owner || null; log.push(`opiekun: ${d.owner || "-"}`); }
    if (d.notes !== undefined && d.notes !== l.notes) { data.notes = d.notes; log.push("notatka zmieniona"); }
    if (d.nextActionAt !== undefined) { data.nextActionAt = d.nextActionAt ? new Date(d.nextActionAt) : null; log.push(`kolejne działanie: ${d.nextActionAt?.slice(0, 10) ?? "-"}`); }
    if (!log.length) return ok({ id, changed: false });
    await prisma.$transaction([prisma.lead.update({ where: { id }, data }), prisma.leadEvent.create({ data: { leadId: id, actor: u.email, action: "Zmiana", details: log.join("; ") } })]);
    if (data.status === "QUALIFIED") await countMetric("lead_qualified").catch(() => {});
    return ok({ id, changed: true });
  });
}
