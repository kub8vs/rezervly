import { fail, handle, limitedShared, ok } from "@/lib/http";
import { activeDemos, demoSessionsOn, demoState, demoUser, startDemo } from "@/lib/demoSession";
import { countMetric } from "@/lib/launch";

export const dynamic = "force-dynamic";
const off = () => fail("Demo jest chwilowo wyłączone. Napisz do nas, pokażemy je na rozmowie.", 503);

/** Stan własnej sesji demo (bez tworzenia). */
export function GET() {
  return handle(async () => {
    if (!demoSessionsOn()) return off();
    const u = await demoUser();
    if (!u) return fail("Brak sesji demo.", 404);
    return ok(await demoState(u.businessId));
  });
}

/** Tworzy sesję demo (albo zwraca istniejącą). Tylko POST: GET nigdy nie tworzy danych. */
export function POST(req: Request) {
  return handle(async () => {
    if (!demoSessionsOn()) return off();
    const had = await demoUser();
    // przez rewrite gokart4you → silnik adres gościa może być adresem proxy, więc limit na IP jest luźny,
    // a twardą granicą jest liczba aktywnych kopii (DEMO_MAX_ACTIVE, domyślnie 300)
    if (!had && (await limitedShared(req, "demo-start", 60, 3600e3))) return fail("Za dużo nowych sesji demo z tego adresu. Spróbuj za godzinę.", 429);
    if (!had && (await activeDemos()) >= Number(process.env.DEMO_MAX_ACTIVE || 300)) return fail("Demo jest teraz bardzo oblegane. Spróbuj za kilka minut.", 503);
    const s = await startDemo();
    const role = new URL(req.url).searchParams.get("rola");
    if (!had) await countMetric(role === "wlasciciel" ? "demo_owner" : "demo_guest");
    return ok(s);
  });
}
