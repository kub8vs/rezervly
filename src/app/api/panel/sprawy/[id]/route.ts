import { z } from "zod";
import { prisma } from "@/lib/db";
import { body, fail, handle, ok } from "@/lib/http";
import { resolveCase } from "@/lib/money";
import { staff } from "@/lib/panelApi";
import { can } from "@/lib/roles";

const Schema = z.object({ done: z.boolean(), amount: z.number().int().min(0).optional(), note: z.string().trim().min(3, "Napisz krótko, co zrobiłeś").max(300) });

/** Zamknięcie sprawy pieniężnej: kto, ile, dlaczego. Zwrot gotówki zamyka osoba, która wydała pieniądze. */
export async function POST(req: Request, props: { params: Promise<{ id: string }> }) {
  const params = await props.params;
  return handle(async () => {
    const u = await staff("cases");
    const d = await body(req, Schema);
    const c = await prisma.moneyCase.findFirst({ where: { id: params.id, businessId: u.businessId } });
    if (!c) return fail("Nie ma takiej sprawy.", 404);
    const allowed = c.kind === "CASH_REFUND" ? can(u.role, "cashOut") : can(u.role, "refunds");
    if (!allowed) return fail("Tę sprawę zamyka szef.", 403);
    const r = await resolveCase(c.id, u.businessId, u.email, d);
    return ok({ id: r.id, status: r.status });
  });
}
