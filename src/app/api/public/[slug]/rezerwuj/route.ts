import { isDemoTemplate } from "@/lib/demoSession";
import { z } from "zod";
import { createBooking } from "@/lib/bookings";
import { prisma } from "@/lib/db";
import { body, fail, handle, limited, limitedShared, ok } from "@/lib/http";
import { InvoiceBuyer } from "@/lib/invoices";
import { validStart } from "@/lib/slots";

const Schema = z.object({
  serviceId: z.string(),
  start: z.string().datetime(),
  resourceId: z.string().nullish(),
  resourceIds: z.array(z.string()).max(50).nullish(),
  invoice: InvoiceBuyer.nullish(),
  name: z.string().trim().min(2, "Imię").max(80),
  phone: z.string().trim().regex(/^[+\d][\d\s-]{7,16}$/),
  email: z.string().trim().email().max(120).or(z.literal("")).nullish(),
  note: z.string().max(500).nullish(),
  code: z.string().max(40).nullish(),
  payOnline: z.boolean().optional(),
  www: z.string().optional(), // pułapka na boty: człowiek tego pola nie widzi
});

export async function POST(req: Request, props: { params: Promise<{ slug: string }> }) {
  const params = await props.params;
  return handle(async () => {
    if (limited(req, "book", 8) || (await limitedShared(req, "book", 20))) return fail("Za dużo prób. Odczekaj minutę.", 429);
    const d = await body(req, Schema);
    if (d.www) return ok({ ok: true });
    const b = await prisma.business.findUnique({ where: { slug: params.slug } });
    if (b && isDemoTemplate(b)) return fail("To jest wzorzec demo. Otwórz demo jeszcze raz, żeby dostać własną kopię.", 409);
    if (!b) return fail("Nie ma takiej firmy", 404);
    const service = await prisma.service.findFirst({ where: { id: d.serviceId, businessId: b.id, active: true } });
    if (!service) return fail("Ta usługa nie jest już dostępna.");
    const start = new Date(d.start);
    const idemKey = (req.headers.get("idempotency-key") ?? "").trim().slice(0, 80) || null;
    // ponowienie z tym samym kluczem: termin jest już nasz, więc nie sprawdzamy go drugi raz, tylko oddajemy ten sam wynik
    const seen = idemKey ? await prisma.booking.findUnique({ where: { businessId_idemKey: { businessId: b.id, idemKey } }, select: { id: true } }) : null;
    if (!seen && !(await validStart(b, service, start))) return fail("Ten termin nie jest już dostępny. Wybierz inny.", 409);
    const { booking, bookings, paymentUrl, total } = await createBooking({ idemKey, businessId: b.id, serviceId: service.id, start, resourceId: d.resourceId, resourceIds: d.resourceIds, name: d.name, phone: d.phone, email: d.email, note: d.note, code: d.code, payOnline: d.payOnline, invoice: d.invoice ?? null, source: "ONLINE" });
    return ok({ code: booking.code, codes: bookings.map((x) => x.code), groupId: booking.groupId, token: booking.token, paymentUrl, price: total, status: booking.status });
  });
}
