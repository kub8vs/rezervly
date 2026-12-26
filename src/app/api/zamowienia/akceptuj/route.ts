import { z } from "zod";
import { body, fail, handle, limitedShared, ok } from "@/lib/http";
import { acceptOffer, ordersEnabled, startFreeOrder } from "@/lib/orders";

const Schema = z.object({ token: z.string().min(10).max(80), key: z.string().max(20), name: z.string().trim().min(2, "Podaj imię i nazwisko").max(80), terms: z.literal(true) });

/** Klient akceptuje ofertę z prywatnego linku. Powtórka zwraca to samo zamówienie. */
export function POST(req: Request) {
  return handle(async () => {
    if (!ordersEnabled()) return fail("Zamówienia online nie są jeszcze włączone. Odpowiedz na maila z ofertą.", 403);
    if (await limitedShared(req, "offer", 10)) return fail("Za dużo prób. Odczekaj minutę.", 429);
    const d = await body(req, Schema);
    let o = await acceptOffer(d.token, d.key, d.name);
    if (o.setup === 0 && !o.businessId) o = await startFreeOrder(o.id);
    return ok({ orderId: o.id, payStatus: o.payStatus, amount: o.setup });
  });
}
