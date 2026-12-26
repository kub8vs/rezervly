import { fail, ok } from "@/lib/http";
import { jobHealth, runJobs } from "@/lib/jobs";
import { sweepDemos } from "@/lib/demoSession";
import { expireSeats } from "@/lib/launch";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

// Co 15 minut: zaległe zadania z kolejki (maile itd.) + alarm, gdy coś czeka > 30 min albo wpadło do ręcznej kolejki.
export async function GET(req: Request) {
  if (process.env.CRON_SECRET && req.headers.get("authorization") !== `Bearer ${process.env.CRON_SECRET}`) return fail("401", 401);
  const run = await runJobs(100);
  const demosRemoved = await sweepDemos().catch((e) => { console.error("[demo] sprzątanie", e); return -1; });
  const seatsReleased = await expireSeats().catch(() => -1);
  const health = await jobHealth();
  if (health.alarm) console.error(`[zadania] ALARM: zaległe ${health.overdue}, w ręcznej kolejce ${health.manual}`);
  return ok({ ...run, ...health, demosRemoved, seatsReleased });
}
