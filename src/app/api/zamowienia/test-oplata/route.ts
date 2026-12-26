import { z } from "zod";
import { prisma } from "@/lib/db";
import { body, fail, handle, ok } from "@/lib/http";
import { orderPaid, testPaymentsForOrders } from "@/lib/orders";

const Schema = z.object({ token: z.string(), orderId: z.string(), ref: z.string().max(80).optional() });

/** Bramka testowa dla zamówień B2B. Działa tylko poza produkcją. `ref` pozwala w testach powtórzyć to samo zdarzenie. */
export function POST(req: Request) {
  return handle(async () => {
    if (!testPaymentsForOrders()) return fail("Bramka testowa jest wyłączona.", 403);
    const d = await body(req, Schema);
    const o = await prisma.order.findFirst({ where: { id: d.orderId, offer: { token: d.token } } });
    if (!o) return fail("Nie ma takiego zamówienia.", 404);
    const x = await orderPaid(o.id, { provider: "test", ref: d.ref ?? `test-b2b:${o.id}`, amount: o.setup });
    return ok({ payStatus: x.payStatus, stage: x.stage });
  });
}
