import { prisma } from "./db";
import { ACTIVE } from "./slots";
import { addDays, at, dowOf, today } from "./time";

export async function dayBookings(businessId: string, tz: string, date: string, resourceId?: string | null) {
  return prisma.booking.findMany({
    where: { businessId, status: { not: "EXPIRED" }, start: { gte: at(date, "00:00", tz), lt: at(addDays(date, 1), "00:00", tz) }, ...(resourceId ? { resourceId } : {}) },
    include: { service: true, resource: true },
    orderBy: [{ start: "asc" }],
  });
}

export async function stats(businessId: string, tz: string) {
  const t = today(tz);
  const weekStart = addDays(t, -((dowOf(t) + 6) % 7));
  const from = at(weekStart, "00:00", tz);
  const to = at(addDays(weekStart, 7), "00:00", tz);
  const [todayN, week, online, upcoming] = await Promise.all([
    prisma.booking.count({ where: { businessId, status: { in: ACTIVE }, start: { gte: at(t, "00:00", tz), lt: at(addDays(t, 1), "00:00", tz) } } }),
    prisma.booking.aggregate({ where: { businessId, status: { in: ACTIVE }, start: { gte: from, lt: to } }, _count: true, _sum: { price: true, voucherAmount: true } }),
    prisma.booking.count({ where: { businessId, source: "ONLINE", createdAt: { gte: new Date(Date.now() - 30 * 864e5) } } }),
    prisma.booking.count({ where: { businessId, status: "CONFIRMED", start: { gte: new Date() } } }),
  ]);
  return { todayN, weekN: week._count, weekValue: (week._sum.price ?? 0) + (week._sum.voucherAmount ?? 0), online30: online, upcoming };
}
