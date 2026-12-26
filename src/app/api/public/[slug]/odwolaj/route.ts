import { isDemoTemplate } from "@/lib/demoSession";
import { z } from "zod";
import { cancelBooking, sameGroup } from "@/lib/bookings";
import { prisma } from "@/lib/db";
import { body, fail, handle, ok } from "@/lib/http";
import { MIN } from "@/lib/time";

const Schema = z.object({ code: z.string(), token: z.string() });

/** Klient odwołuje sam (link z SMS-a / maila). W czasie: opłacona online wraca w całości, bon wraca na saldo. */
export async function POST(req: Request, props: { params: Promise<{ slug: string }> }) {
  const params = await props.params;
  return handle(async () => {
    const d = await body(req, Schema);
    const b = await prisma.booking.findFirst({ where: { code: d.code, token: d.token, business: { slug: params.slug } }, include: { business: true } });
    if (b && isDemoTemplate(b.business)) return fail("To jest wzorzec demo. Otwórz demo jeszcze raz, żeby dostać własną kopię.", 409);
    if (!b) return fail("Nie znaleziono rezerwacji", 404);
    if (!["CONFIRMED", "PAID", "PENDING"].includes(b.status)) return fail("Ta rezerwacja jest już nieaktywna.");
    if (b.status !== "PENDING" && b.start.getTime() - Date.now() < b.business.cancelHours * 60 * MIN) return fail(`Odwołać online można najpóźniej ${b.business.cancelHours} h przed wizytą. Zadzwoń do nas.`);
    let failed = false;
    for (const x of await sameGroup(b)) if ((await cancelBooking(x.id, { actor: `klient ${b.phone}`, byOwner: false })).refundError) failed = true;
    if (failed) return ok({ refundPending: true, message: "Rezerwacja odwołana. Zwrot pieniędzy nie przeszedł automatycznie: zrobimy go ręcznie i damy znać." });
    return ok();
  });
}
