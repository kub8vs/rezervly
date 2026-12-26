import { notice } from "@/lib/closures";
import { prisma } from "@/lib/db";
import { fail, ok } from "@/lib/http";
import { bookableDays, inService } from "@/lib/slots";
import type { GroupRule, Promo } from "@/lib/pricing";

export const dynamic = "force-dynamic";

/** Konfiguracja firmy dla strony rezerwacji (własnej albo zewnętrznej): usługi, stanowiska z cenami, rabaty, dni. */
export async function GET(_req: Request, props: { params: Promise<{ slug: string }> }) {
  const params = await props.params;
  const b = await prisma.business.findUnique({ where: { slug: params.slug } });
  if (!b) return fail("Nie ma takiej firmy", 404);
  const [services, resources, prices, days, msg] = await Promise.all([
    prisma.service.findMany({ where: { businessId: b.id, active: true }, orderBy: { sort: "asc" } }),
    prisma.resource.findMany({ where: { businessId: b.id, active: true }, orderBy: { sort: "asc" } }),
    prisma.resourcePrice.findMany({ where: { businessId: b.id } }),
    bookableDays(b, b.maxDaysAhead + 1),
    notice(b),
  ]);
  return ok(
    {
      business: {
        name: b.name, slug: b.slug, phone: b.phone, email: b.email, address: b.address, timezone: b.timezone, accent: b.accent, logoUrl: b.logoUrl,
        resourceLabel: b.resourceLabel, welcome: b.welcome, payMode: b.payMode, holdMin: b.holdMin, cancelHours: b.cancelHours, maxDaysAhead: b.maxDaysAhead,
        slotStepMin: b.slotStepMin, vouchersOn: b.vouchersOn, demo: b.demo, notice: msg,
      },
      hours: b.hours,
      days,
      services: services.map((s) => ({ id: s.id, name: s.name, description: s.description, durationMin: s.durationMin, price: s.price, breakAfterMin: s.breakAfterMin ?? b.bufferMin })),
      resources: resources.map((r) => ({
        id: r.id, name: r.name, description: r.description, status: inService(r) ? "SERVICE" : "ACTIVE",
        prices: Object.fromEntries(services.map((s) => [s.id, prices.find((p) => p.resourceId === r.id && p.serviceId === s.id)?.price ?? s.price])),
      })),
      groupRules: ((b.groupRules as GroupRule[]) ?? []).map((r) => ({ minResources: r.minResources, maxDurationMin: r.maxDurationMin ?? null, percent: r.percent, label: r.label ?? null })),
      promos: ((b.promos as Promo[]) ?? []).map((p) => ({ weekdays: p.weekdays ?? [], from: p.from ?? null, to: p.to ?? null, percent: p.percent, label: p.label ?? null })),
    },
    { headers: { "Cache-Control": "no-store", "Access-Control-Allow-Origin": "*" } },
  );
}
