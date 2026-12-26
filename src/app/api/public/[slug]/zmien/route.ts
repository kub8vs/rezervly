import { isDemoTemplate } from "@/lib/demoSession";
import { z } from "zod";
import { BookingError, rescheduleBooking } from "@/lib/bookings";
import { prisma } from "@/lib/db";
import { body, fail, handle, limited, ok } from "@/lib/http";
import { validStart } from "@/lib/slots";
import { MIN } from "@/lib/time";

const Schema = z.object({ code: z.string(), token: z.string(), start: z.string().datetime() });

/** Klient zmienia termin sam (link z SMS-a / maila), najpóźniej cancelHours przed wizytą. Grupa przenosi się w całości. */
export async function POST(req: Request, props: { params: Promise<{ slug: string }> }) {
  const params = await props.params;
  return handle(async () => {
    if (limited(req, "move", 10)) return fail("Za dużo prób. Odczekaj minutę.", 429);
    const d = await body(req, Schema);
    const b = await prisma.booking.findFirst({ where: { code: d.code, token: d.token, business: { slug: params.slug } }, include: { business: true, service: true } });
    if (b && isDemoTemplate(b.business)) return fail("To jest wzorzec demo. Otwórz demo jeszcze raz, żeby dostać własną kopię.", 409);
    if (!b) return fail("Nie znaleziono rezerwacji", 404);
    if (!["CONFIRMED", "PAID"].includes(b.status)) return fail(b.status === "PENDING" ? "Najpierw opłać rezerwację albo zarezerwuj od nowa." : "Ta rezerwacja jest już nieaktywna.");
    if (b.start.getTime() - Date.now() < b.business.cancelHours * 60 * MIN) return fail(`Termin można zmienić online najpóźniej ${b.business.cancelHours} h przed wizytą. Zadzwoń do nas.`);
    const start = new Date(d.start);
    if (!(await validStart(b.business, b.service, start))) return fail("Ten termin jest niedostępny. Wybierz inny.", 409);
    try {
      const u = await rescheduleBooking(b.id, start, { actor: `klient ${b.phone}`, panel: false });
      return ok({ ok: true, start: u.start, resourceId: u.resourceId });
    } catch (e) {
      if (e instanceof BookingError) return fail(e.message, 409);
      throw e;
    }
  });
}
