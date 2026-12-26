import { notFound, redirect } from "next/navigation";
import { requireUser } from "@/lib/auth";
import { prisma } from "@/lib/db";
import { zoned } from "@/lib/time";

/** Stały adres rezerwacji (maile, historia, zakładki): otwiera jej dzień w kalendarzu ze szczegółami z prawej. */
export default async function Page(props: { params: Promise<{ id: string }> }) {
  const { id } = await props.params;
  const u = await requireUser("bookings");
  const b = await prisma.booking.findFirst({ where: { businessId: u.businessId, OR: [{ id }, { code: id }] }, select: { id: true, start: true } });
  if (!b) notFound();
  redirect(`/panel/kalendarz?dzien=${zoned(b.start, u.business.timezone).dateStr}&rezerwacja=${b.id}`);
}
