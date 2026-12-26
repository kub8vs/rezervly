import { prisma } from "@/lib/db";
import { createSettlement } from "@/lib/finance";
import { ok, fail } from "@/lib/http";
import { mail, notifyReminder, notifyReview, sendEmail } from "@/lib/notify";
import { addDays, at, fmtTime, today } from "@/lib/time";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

// Raz dziennie o 17:00 (plan Hobby w Vercel pozwala na 1 cron dziennie):
// 1) SMS/mail z przypomnieniem o wizytach jutro, 2) prośba o opinię po dzisiejszych wizytach,
// 3) plan na jutro mailem do szefa/recepcji, 4) 1. dnia miesiąca: automatyczne rozliczenie poprzedniego miesiąca.
export async function GET(req: Request) {
  if (process.env.CRON_SECRET && req.headers.get("authorization") !== `Bearer ${process.env.CRON_SECRET}`) return fail("401", 401);
  const now = Date.now();
  const out = { reminders: 0, reviews: 0, plans: 0, settlements: 0 };

  const due = await prisma.booking.findMany({
    where: { status: { in: ["CONFIRMED", "PAID"] }, remindedAt: null, start: { gte: new Date(now + 8 * 3600e3), lt: new Date(now + 32 * 3600e3) } },
    include: { business: true, service: true, resource: true },
    take: 300,
  });
  for (const b of due) {
    if (b.groupId && b.groupId !== b.code) { await prisma.booking.update({ where: { id: b.id }, data: { remindedAt: new Date() } }); continue; } // grupa: jedno przypomnienie
    await notifyReminder(b).catch(() => {});
    await prisma.booking.update({ where: { id: b.id }, data: { remindedAt: new Date() } });
    out.reminders++;
  }

  const visited = await prisma.booking.findMany({
    where: { status: "COMPLETED", reviewAt: null, checkedInAt: { gte: new Date(now - 30 * 3600e3) }, business: { reviewUrl: { not: null } } },
    include: { business: true, service: true, resource: true },
    take: 300,
  });
  const asked = new Set<string>();
  for (const b of visited) {
    const k = `${b.businessId}:${b.phone}`;
    if (!asked.has(k)) { asked.add(k); await notifyReview(b).catch(() => {}); out.reviews++; }
    await prisma.booking.update({ where: { id: b.id }, data: { reviewAt: new Date() } });
  }

  const businesses = await prisma.business.findMany({ where: { setupDone: true } });
  for (const biz of businesses) {
    const t = today(biz.timezone);
    if (biz.dailyEmails) {
      const tm = addDays(t, 1);
      const list = await prisma.booking.findMany({ where: { businessId: biz.id, status: { in: ["CONFIRMED", "PAID", "PENDING"] }, start: { gte: at(tm, "00:00", biz.timezone), lt: at(addDays(tm, 1), "00:00", biz.timezone) } }, include: { service: true, resource: true }, orderBy: { start: "asc" } });
      const rows: [string, string][] = list.map((x) => [`${fmtTime(x.start, biz.timezone)} ${x.resource.name}`, `${x.name}, ${x.service.name}${x.status === "PENDING" ? " (czeka na płatność)" : ""}`]);
      const html = mail(`Jutro: ${list.length} ${list.length === 1 ? "wizyta" : "wizyt"}`, rows.length ? rows : [["", "Brak rezerwacji na jutro."]], { href: `${process.env.APP_URL ?? "https://domain-rezerwacje.vercel.app"}/panel/wydruk?dzien=${tm}`, label: "Wydruk dnia" }, undefined, biz.accent);
      for (const to of biz.dailyEmails.split(/[,;\s]+/).filter((x) => x.includes("@")).slice(0, 5)) await sendEmail(to, `${biz.name}: plan na jutro (${list.length})`, html, null, { biz }).catch(() => {});
      out.plans++;
    }
    if (t.endsWith("-01")) {
      const monthStart = at(t, "00:00", biz.timezone);
      const exists = await prisma.settlement.findFirst({ where: { businessId: biz.id, to: { gte: monthStart } } });
      if (!exists && (await createSettlement(biz, monthStart, { auto: true }))) out.settlements++;
    }
  }
  return ok(out);
}
