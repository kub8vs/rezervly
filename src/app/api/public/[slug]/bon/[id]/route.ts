import { prisma } from "@/lib/db";
import { fail, ok } from "@/lib/http";
import { syncVoucher } from "@/lib/vouchers";

export const dynamic = "force-dynamic";

/** Bon po zakupie, dla strony firmy. Kod pokazujemy dopiero po zapłacie. */
export async function GET(_req: Request, props: { params: Promise<{ slug: string; id: string }> }) {
  const params = await props.params;
  const where = { id: params.id, business: { slug: params.slug } };
  const first = await prisma.voucher.findFirst({ where, include: { business: true } });
  if (!first) return fail("Nie znaleziono bonu", 404);
  await syncVoucher(first);
  const v = await prisma.voucher.findFirstOrThrow({ where, include: { service: true } });
  return ok(
    { status: v.status, code: v.status === "PENDING" ? null : v.code, value: v.value, balance: v.balance, service: v.service?.name ?? null, recipient: v.recipient, message: v.message, validUntil: v.validUntil },
    { headers: { "Cache-Control": "no-store" } },
  );
}
