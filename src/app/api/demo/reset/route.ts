import { fail, handle, limitedShared, ok } from "@/lib/http";
import { demoSessionsOn, resetDemo } from "@/lib/demoSession";

export const dynamic = "force-dynamic";

/** Reset tylko własnej sesji demo (inne sesje bez zmian). */
export function POST(req: Request) {
  return handle(async () => {
    if (!demoSessionsOn()) return fail("Demo jest chwilowo wyłączone.", 503);
    if (await limitedShared(req, "demo-reset", 20, 3600e3)) return fail("Za dużo resetów. Spróbuj za chwilę.", 429);
    const s = await resetDemo();
    if (!s) return fail("Brak sesji demo. Otwórz demo jeszcze raz.", 404);
    return ok(s);
  });
}
