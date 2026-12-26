import { z } from "zod";
import { prisma } from "@/lib/db";
import { body, fail, handle, ok, slugify } from "@/lib/http";
import { audit } from "@/lib/audit";
import { seal } from "@/lib/crypto";
import { testInvoiceCreds } from "@/lib/invoices";
import { staff } from "@/lib/panelApi";

const Time = z.string().regex(/^([01]\d|2[0-4]):[0-5]\d$/);
const Schema = z.object({
  name: z.string().trim().min(2).max(80),
  slug: z.string().trim().min(2).max(40),
  phone: z.string().trim().max(30).nullish(),
  address: z.string().trim().max(160).nullish(),
  welcome: z.string().trim().max(300).nullish(),
  accent: z.string().regex(/^#[0-9a-fA-F]{6}$/),
  logoUrl: z.string().trim().url().max(500).or(z.literal("")).nullish().transform((v) => v || null),
  resourceLabel: z.string().trim().min(2).max(30),
  hours: z.array(z.object({ open: Time, close: Time }).nullable()).length(7),
  slotStepMin: z.number().int().refine((n) => [5, 10, 15, 20, 30, 60].includes(n)),
  bufferMin: z.number().int().min(0).max(120),
  minLeadMin: z.number().int().min(0).max(10080),
  maxDaysAhead: z.number().int().min(1).max(365),
  cancelHours: z.number().int().min(0).max(168),
  setupDone: z.boolean().optional(),
  reviewUrl: z.string().trim().url().max(500).or(z.literal("")).nullish().transform((v) => v || null),
  dailyEmails: z.string().trim().max(400).nullish().transform((v) => v || null),
  groupRules: z.array(z.object({ minResources: z.number().int().min(2).max(50), maxDurationMin: z.number().int().min(15).max(1440).nullish(), percent: z.number().int().min(1).max(90), label: z.string().trim().max(60).optional() })).max(10),
  promos: z.array(z.object({ weekdays: z.array(z.number().int().min(0).max(6)).max(7), from: Time.nullish(), to: Time.nullish(), percent: z.number().int().min(1).max(90), label: z.string().trim().max(60).optional() })).max(10),
  invoiceDomain: z.string().trim().max(120).nullish().transform((v) => (v ? v.replace(/^https?:\/\//, "").replace(/\.fakturownia\.pl.*$/, "").replace(/\/.*$/, "") : null)),
  invoiceToken: z.string().trim().max(200).nullish(), // puste = bez zmian
  invoicePlace: z.string().trim().max(80).nullish().transform((v) => v || null),
  testInvoice: z.boolean().optional(),
}).partial();

export function PUT(req: Request) {
  return handle(async () => {
    const u = await staff("settings");
    const d = await body(req, Schema);
    if (d.hours?.some((h) => h && h.open >= h.close)) return fail("Godzina zamknięcia musi być po otwarciu.");
    if (u.business.demo) d.slug = undefined; // demo nie może zająć adresu prawdziwej firmy
    if (d.slug) {
      d.slug = slugify(d.slug);
      const taken = await prisma.business.findFirst({ where: { slug: d.slug, id: { not: u.businessId } } });
      if (taken) return fail("Ten adres jest zajęty. Wybierz inny.", 409);
    }
    // demo: integracja z Fakturownią symulowana (bez prawdziwych kluczy i połączeń)
    const { invoiceToken, testInvoice, ...rest } = u.business.demo ? { ...d, invoiceToken: null, testInvoice: false, invoiceDomain: null } : d;
    const data = { ...rest, ...(invoiceToken ? { invoiceToken: seal(invoiceToken) } : {}), ...(d.invoiceDomain === null ? { invoiceToken: null } : {}) };
    const b = await prisma.business.update({ where: { id: u.businessId }, data });
    if (d.groupRules || d.promos) await audit(u.businessId, u.email, "Rabaty automatyczne", `${b.name}: ${(b.groupRules as unknown[]).length} grupowe, ${(b.promos as unknown[]).length} promocje`);
    if (testInvoice && b.invoiceDomain && b.invoiceToken) {
      try { await testInvoiceCreds(b); } catch (e) { return fail(`Zapisane, ale Fakturownia nie odpowiada poprawnie: ${String((e as Error).message).slice(0, 160)}`); }
    }
    return ok({ ok: true, slug: b.slug });
  });
}
