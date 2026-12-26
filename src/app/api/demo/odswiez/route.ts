import { demoFresh, refreshDemo } from "@/lib/demo";
import { handle, ok } from "@/lib/http";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

/**
 * Odświeża firmę demo (cron w nocy). Można wywołać bez hasła, bo robi coś tylko wtedy,
 * gdy dane są z poprzedniego dnia, i dotyka wyłącznie firmy demo. Cron z CRON_SECRET odświeża zawsze.
 */
export function GET(req: Request) {
  return handle(async () => {
    const cron = !!process.env.CRON_SECRET && req.headers.get("authorization") === `Bearer ${process.env.CRON_SECRET}`;
    if (!cron && (await demoFresh())) return ok({ fresh: true });
    return ok(await refreshDemo());
  });
}
