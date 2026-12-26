import { currentUser } from "@/lib/auth";
import { cors } from "@/lib/cors";
import { MODES, publicState, type Mode } from "@/lib/launch";
import { isOperator } from "@/lib/orders";

export const dynamic = "force-dynamic";

export function OPTIONS(req: Request) {
  return new Response(null, { status: 204, headers: cors(req) });
}

/** Stan premiery dla strony: tryb, miejsca, warunki (tylko zatwierdzone). ?podglad=TRYB tylko dla operatora (podgląd przed włączeniem). */
export async function GET(req: Request) {
  const p = new URL(req.url).searchParams.get("podglad") as Mode | null;
  let preview: Mode | undefined;
  if (p && (MODES as readonly string[]).includes(p)) {
    const u = await currentUser().catch(() => null);
    if (u && !u.demo && isOperator(u.email)) preview = p;
  }
  try {
    return Response.json(await publicState(preview), { headers: { ...cors(req), "Cache-Control": "no-store" } });
  } catch (e) {
    console.error("[premiera]", e);
    // bez konfiguracji nic się nie odblokowuje: strona pokazuje demo i kontakt
    return Response.json({ error: "Brak konfiguracji" }, { status: 503, headers: cors(req) });
  }
}
