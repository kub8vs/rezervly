import { prisma } from "@/lib/db";
import { handle, ok } from "@/lib/http";
import { staff } from "@/lib/panelApi";
import { STATUS_LABEL } from "@/lib/report";
import { fmtDay, fmtTime } from "@/lib/time";

export const dynamic = "force-dynamic";

/** Wyszukiwarka z górnego paska: nazwisko, kod albo telefon. Najpierw najbliższe wizyty, potem ostatnie. */
export function GET(req: Request) {
  return handle(async () => {
    const u = await staff("bookings");
    const q = (new URL(req.url).searchParams.get("q") ?? "").trim().slice(0, 60);
    if (q.length < 2) return ok({ list: [] });
    const digits = q.replace(/\D/g, "");
    const tz = u.business.timezone;
    const where = {
      businessId: u.businessId, status: { not: "EXPIRED" },
      OR: [{ name: { contains: q, mode: "insensitive" as const } }, { code: { startsWith: q.toUpperCase() } }, ...(digits.length >= 3 ? [{ phone: { contains: digits } }, { phone: { contains: q } }] : [])],
    };
    const since = new Date(Date.now() - 3 * 3600e3);
    const include = { resource: { select: { name: true } } };
    const [next, past] = await Promise.all([
      prisma.booking.findMany({ where: { ...where, start: { gte: since } }, include, orderBy: { start: "asc" }, take: 24 }),
      prisma.booking.findMany({ where: { ...where, start: { lt: since } }, include, orderBy: { start: "desc" }, take: 24 }),
    ]);
    const seen = new Map<string, { id: string; code: string; name: string; when: string; res: string[]; status: string }>();
    for (const x of [...next, ...past]) {
      const k = x.groupId ?? x.id;
      const old = seen.get(k);
      if (old) old.res.push(x.resource.name);
      else if (seen.size < 8) seen.set(k, { id: x.id, code: x.code, name: x.name, when: `${fmtDay(x.start, tz, { weekday: "short", day: "numeric", month: "short" })}, ${fmtTime(x.start, tz)}`, res: [x.resource.name], status: STATUS_LABEL[x.status] ?? x.status });
    }
    return ok({ list: [...seen.values()] }, { headers: { "Cache-Control": "no-store" } });
  });
}
