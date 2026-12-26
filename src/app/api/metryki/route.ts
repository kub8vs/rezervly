import { z } from "zod";
import { cors } from "@/lib/cors";
import { limitedShared } from "@/lib/http";
import { countMetric } from "@/lib/launch";

export const dynamic = "force-dynamic";
// Tylko zdarzenia ze strony, które serwer sam nie widzi. Bez danych osobowych, bez treści rozmów.
const Schema = z.object({ event: z.enum(["assistant_open"]) });

export function OPTIONS(req: Request) {
  return new Response(null, { status: 204, headers: cors(req) });
}

export async function POST(req: Request) {
  const p = Schema.safeParse(await req.json().catch(() => null));
  if (!p.success) return Response.json({ error: "Nieznane zdarzenie" }, { status: 422, headers: cors(req) });
  if (await limitedShared(req, "metric", 60, 60e3)) return new Response(null, { status: 204, headers: cors(req) });
  await countMetric(p.data.event).catch(() => {});
  return new Response(null, { status: 204, headers: cors(req) });
}
