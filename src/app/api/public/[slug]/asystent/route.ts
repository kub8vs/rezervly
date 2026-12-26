import { z } from "zod";
import { assistantEnabled, respond } from "@/lib/assistant";
import { modelConfig } from "@/lib/assistant/model";
import { prisma } from "@/lib/db";
import { body, fail, handle, limitedShared, ok } from "@/lib/http";

export const dynamic = "force-dynamic";
export const maxDuration = 30;

type Props = { params: Promise<{ slug: string }> };
const find = async (p: Props) => prisma.business.findUnique({ where: { slug: (await p.params).slug } });
const OFF = "Asystent nie jest włączony dla tej firmy.";

/** Czy pokazać przycisk rozmowy i jak go podpisać. */
export function GET(_req: Request, props: Props) {
  return handle(async () => {
    const b = await find(props);
    if (!b) return fail("Nie ma takiej firmy", 404);
    return ok({ on: assistantEnabled(b), mode: modelConfig() ? "ai" : "pomoc" }, { headers: { "Cache-Control": "no-store" } });
  });
}

const Schema = z.object({
  lang: z.enum(["pl", "en"]).default("pl"),
  messages: z.array(z.object({ role: z.enum(["user", "assistant"]), text: z.string().trim().min(1).max(1200) })).min(1).max(24),
});

/** Jedna odpowiedź. Rozmowy nie zapisujemy: historię trzyma przeglądarka gościa. */
export function POST(req: Request, props: Props) {
  return handle(async () => {
    if (await limitedShared(req, "asystent", 20)) return fail("Za dużo pytań naraz. Odczekaj minutę.", 429);
    const b = await find(props);
    if (!b) return fail("Nie ma takiej firmy", 404);
    if (!assistantEnabled(b)) return fail(OFF, 403);
    const d = await body(req, Schema as z.ZodType<z.infer<typeof Schema>>);
    const last = d.messages[d.messages.length - 1];
    if (last.role !== "user") return fail("Brak pytania.");
    if (last.text.length > 400) return fail("Pytanie jest za długie. Skróć je do 400 znaków.");
    return ok(await respond(b, d.messages.slice(-12), d.lang, req.signal), { headers: { "Cache-Control": "no-store" } });
  });
}
