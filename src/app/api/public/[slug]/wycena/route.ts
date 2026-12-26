import { prisma } from "@/lib/db";
import { fail, limited, ok } from "@/lib/http";
import { quoteGroup } from "@/lib/pricing";

export const dynamic = "force-dynamic";

/** Wycena przed rezerwacją: stanowiska × usługa, rabat grupowy / promocja, kod albo bon. */
export async function GET(req: Request, props: { params: Promise<{ slug: string }> }) {
  const params = await props.params;
  if (limited(req, "quote", 60)) return fail("Za dużo prób. Odczekaj minutę.", 429);
  const u = new URL(req.url);
  const b = await prisma.business.findUnique({ where: { slug: params.slug } });
  if (!b) return fail("Nie ma takiej firmy", 404);
  const s = await prisma.service.findFirst({ where: { id: u.searchParams.get("usluga") ?? "", businessId: b.id, active: true } });
  if (!s) return fail("Nie ma takiej usługi", 404);
  const ids = (u.searchParams.get("stanowiska") ?? "").split(",").map((x) => x.trim()).filter(Boolean).slice(0, 50);
  const startRaw = u.searchParams.get("start");
  const start = startRaw && !Number.isNaN(Date.parse(startRaw)) ? new Date(startRaw) : null;
  return ok(await quoteGroup(b, s, ids, start, u.searchParams.get("kod")), { headers: { "Cache-Control": "no-store" } });
}
