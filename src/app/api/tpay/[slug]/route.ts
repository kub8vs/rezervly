import { bookingPaid } from "@/lib/bookings";
import { prisma } from "@/lib/db";
import { notificationValid, paymentStatus } from "@/lib/payments";
import { voucherPaid } from "@/lib/vouchers";

export const dynamic = "force-dynamic";

// Powiadomienie Tpay (z 2Real). Każda firma ma swój adres /api/tpay/<firma>, bo każda ma swój kod bezpieczeństwa.
// Sprawdzamy podpis md5, a status i tak potwierdzamy w API Tpay. Bez odpowiedzi „TRUE” Tpay ponawia.
export async function POST(req: Request, props: { params: Promise<{ slug: string }> }) {
  const params = await props.params;
  const b = await prisma.business.findUnique({ where: { slug: params.slug } });
  if (!b) return new Response("FALSE - business", { status: 404 });
  const f = Object.fromEntries((await req.formData()).entries()) as Record<string, string>;
  if (!notificationValid(b, f)) {
    console.error(`[tpay] ${b.slug}: zły podpis powiadomienia (tr_id=${f.tr_id ?? ""})`);
    return new Response("FALSE - signature", { status: 400 });
  }
  try {
    if (f.tr_status?.toUpperCase() === "TRUE") {
      const crc = f.tr_crc ?? "";
      const id = crc.slice(2);
      if (crc.startsWith("V:")) {
        const v = await prisma.voucher.findFirst({ where: { id, businessId: b.id } });
        if (v?.paymentRef && v.status === "PENDING") {
          const st = await paymentStatus(b, v.paymentRef);
          if (!st) throw new Error(`Nie udało się sprawdzić transakcji ${v.paymentRef}`);
          if (st.paid) await voucherPaid(v.id, { provider: "tpay", ref: v.paymentRef, method: st.method });
        }
      } else if (crc.startsWith("B:")) {
        const bk = await prisma.booking.findFirst({ where: { id, businessId: b.id } });
        if (bk?.paymentRef) {
          const st = await paymentStatus(b, bk.paymentRef);
          if (!st) throw new Error(`Nie udało się sprawdzić transakcji ${bk.paymentRef}`);
          if (st.paid) await bookingPaid(bk.id, { provider: "tpay", ref: bk.paymentRef, method: st.method, check: st });
        }
      }
    }
    return new Response("TRUE", { headers: { "Content-Type": "text/plain" } });
  } catch (e) {
    console.error("[tpay] powiadomienie:", e);
    return new Response("FALSE", { status: 500 });
  }
}
