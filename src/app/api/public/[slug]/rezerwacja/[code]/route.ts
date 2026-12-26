import { sameGroup, syncBooking } from "@/lib/bookings";
import { prisma } from "@/lib/db";
import { fail, ok } from "@/lib/http";
import { MIN } from "@/lib/time";

export const dynamic = "force-dynamic";

/** Stan rezerwacji dla klienta (link z SMS-a): ?t=token. */
export async function GET(req: Request, props: { params: Promise<{ slug: string; code: string }> }) {
  const params = await props.params;
  const t = new URL(req.url).searchParams.get("t") ?? "";
  let b = await prisma.booking.findFirst({ where: { code: params.code, token: t, business: { slug: params.slug } }, include: { business: true } });
  if (!b) return fail("Nie znaleziono rezerwacji", 404);
  await syncBooking(b);
  b = await prisma.booking.findUniqueOrThrow({ where: { id: b.id }, include: { business: true } });
  const list = await sameGroup(b);
  const active = ["CONFIRMED", "PAID", "PENDING"].includes(b.status);
  const early = b.start.getTime() - Date.now() >= b.business.cancelHours * 60 * MIN;
  return ok(
    {
      code: b.code, status: b.status, start: b.start, end: b.end, durationMin: Math.round((b.end.getTime() - b.start.getTime()) / MIN),
      service: list[0].service.name, name: b.name, groupId: b.groupId,
      items: list.map((x) => ({ code: x.code, resourceId: x.resourceId, resource: x.resource.name, price: x.price, listPrice: x.listPrice })),
      list: list.reduce((s, x) => s + x.listPrice, 0), discount: list.reduce((s, x) => s + x.discountAmount, 0), voucher: list.reduce((s, x) => s + x.voucherAmount, 0),
      total: list.reduce((s, x) => s + x.price, 0), paid: !!b.paidAt, paymentUrl: b.status === "PENDING" ? b.paymentUrl : null, holdExpiresAt: b.holdExpiresAt,
      canCancel: active && (b.status === "PENDING" || early), canReschedule: ["CONFIRMED", "PAID"].includes(b.status) && early,
      refund: b.status === "PAID" && early, invoiceNumber: b.invoiceNumber,
    },
    { headers: { "Cache-Control": "no-store" } },
  );
}
