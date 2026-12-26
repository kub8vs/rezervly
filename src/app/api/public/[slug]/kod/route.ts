import { prisma } from "@/lib/db";
import { fail, limited, ok } from "@/lib/http";
import { quote } from "@/lib/pricing";

export const dynamic = "force-dynamic";

/** Sprawdzenie kodu rabatowego / bonu przed rezerwacją: klient widzi nową cenę od razu. */
export async function GET(req: Request, props: { params: Promise<{ slug: string }> }) {
  const params = await props.params;
  if (limited(req, "code", 30)) return fail("Za dużo prób. Odczekaj minutę.", 429);
  const u = new URL(req.url);
  const b = await prisma.business.findUnique({ where: { slug: params.slug } });
  if (!b) return fail("Nie ma takiej firmy", 404);
  const s = await prisma.service.findFirst({ where: { id: u.searchParams.get("usluga") ?? "", businessId: b.id, active: true } });
  if (!s) return fail("Nie ma takiej usługi", 404);
  return ok(await quote(b.id, s, u.searchParams.get("kod")));
}
