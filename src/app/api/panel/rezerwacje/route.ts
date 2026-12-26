import { z } from "zod";
import { createBooking } from "@/lib/bookings";
import { prisma } from "@/lib/db";
import { body, fail, handle, ok } from "@/lib/http";
import { staff } from "@/lib/panelApi";
import { validStart } from "@/lib/slots";

const Schema = z.object({
  serviceId: z.string(),
  start: z.string().datetime(),
  resourceId: z.string().nullish(),
  resourceIds: z.array(z.string()).max(50).nullish(),
  payOnline: z.boolean().optional(), // wyślij klientowi link do zapłaty
  name: z.string().trim().min(2).max(80),
  phone: z.string().trim().min(7).max(20),
  email: z.string().trim().email().or(z.literal("")).nullish(),
  note: z.string().max(500).nullish(),
  code: z.string().max(40).nullish(),
});

/** Rezerwacja dodana w panelu (telefon, na miejscu). Bez limitu wyprzedzenia, płatna na miejscu. */
export function POST(req: Request) {
  return handle(async () => {
    const u = await staff("book");
    const d = await body(req, Schema);
    const b = u.business;
    const service = await prisma.service.findFirst({ where: { id: d.serviceId, businessId: b.id } });
    if (!service) return fail("Nie ma takiej usługi");
    const start = new Date(d.start);
    if (!(await validStart(b, service, start, new Date(), true))) return fail("Ta godzina jest poza godzinami otwarcia.");
    const { booking, bookings, paymentUrl } = await createBooking({ ...d, start, businessId: b.id, source: "PANEL", createdBy: u.email });
    return ok({ code: booking.code, codes: bookings.map((x) => x.code), paymentUrl });
  });
}
