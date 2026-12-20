import { z } from "zod";
import { audit } from "@/lib/audit";
import { prisma } from "@/lib/db";
import { body, fail, handle, ok } from "@/lib/http";
import { staff } from "@/lib/panelApi";
import { ACTIVE } from "@/lib/slots";
import { at } from "@/lib/time";

const Time = z.string().regex(/^([01]\d|2[0-4]):[0-5]\d$/);
const Schema = z.object({
  resourceId: z.string().nullish(), // puste = wszystkie stanowiska
  date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  from: Time,
  to: Time,
  note: z.string().trim().max(200).nullish(),
});

/** Blokada godzin (event, serwis, impreza). Istniejące rezerwacje zostają – panel mówi, ile ich koliduje. */
export function POST(req: Request) {
  return handle(async () => {
    const u = await staff("blocks");
    const d = await body(req, Schema);
    const b = u.business;
    if (d.from >= d.to) return fail("Koniec blokady musi być po początku.");
    if (d.resourceId && !(await prisma.resource.findFirst({ where: { id: d.resourceId, businessId: b.id } }))) return fail("Nie ma takiego stanowiska.");
    const start = at(d.date, d.from, b.timezone);
    const end = at(d.date, d.to, b.timezone);
    await prisma.resourceBlock.create({ data: { businessId: b.id, resourceId: d.resourceId || null, start, end, note: d.note || null, createdBy: u.email } });
    const clashes = await prisma.booking.count({ where: { businessId: b.id, status: { in: ACTIVE }, start: { lt: end }, end: { gt: start }, ...(d.resourceId ? { resourceId: d.resourceId } : {}) } });
    await audit(b.id, u.email, "Blokada", `${d.date} ${d.from}–${d.to} ${d.note ?? ""}`);
    return ok({ clashes });
  });
}
