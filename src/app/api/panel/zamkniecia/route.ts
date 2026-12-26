import { z } from "zod";
import { audit } from "@/lib/audit";
import { prisma } from "@/lib/db";
import { body, fail, handle, ok } from "@/lib/http";
import { staff } from "@/lib/panelApi";

const D = z.string().regex(/^\d{4}-\d{2}-\d{2}$/);
const T = z.string().regex(/^\d{2}:\d{2}$/);
const Schema = z.object({
  kind: z.enum(["CLOSED", "HOURS", "BREAK"]),
  date: D,
  dateTo: D.nullish(),
  weekdays: z.array(z.number().int().min(0).max(6)).max(7).default([]),
  open: T.nullish(),
  close: T.nullish(),
  note: z.string().trim().max(120).nullish(),
  message: z.string().trim().max(200).nullish(),
});

/** Reguła dnia: zamknięte, inne godziny albo przerwa; dzień albo zakres, opcjonalnie wybrane dni tygodnia. */
export function POST(req: Request) {
  return handle(async () => {
    const u = await staff("blocks");
    const d = await body(req, Schema);
    if (d.dateTo && d.dateTo < d.date) return fail("Koniec zakresu jest przed początkiem.");
    if (d.kind !== "CLOSED" && (!d.open || !d.close || d.open >= d.close)) return fail(d.kind === "BREAK" ? "Podaj, od której do której jest przerwa." : "Podaj godziny otwarcia (od < do).");
    const r = await prisma.closure.create({
      data: { businessId: u.businessId, kind: d.kind, date: d.date, dateTo: d.dateTo && d.dateTo !== d.date ? d.dateTo : null, weekdays: d.weekdays, open: d.kind === "CLOSED" ? null : d.open, close: d.kind === "CLOSED" ? null : d.close, note: d.note || null, message: d.message || null, createdBy: u.email },
    });
    await audit(u.businessId, u.email, "Reguła dnia", `${d.kind} ${d.date}${d.dateTo ? `–${d.dateTo}` : ""}${d.open ? ` ${d.open}–${d.close}` : ""}`);
    return ok({ id: r.id });
  });
}

export function DELETE(req: Request) {
  return handle(async () => {
    const u = await staff("blocks");
    const id = new URL(req.url).searchParams.get("id") ?? "";
    await prisma.closure.deleteMany({ where: { id, businessId: u.businessId } });
    await audit(u.businessId, u.email, "Usunięcie reguły dnia", id);
    return ok();
  });
}
