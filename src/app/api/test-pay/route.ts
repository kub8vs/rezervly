import { z } from "zod";
import { bookingPaid } from "@/lib/bookings";
import { prisma } from "@/lib/db";
import { body, fail, handle, ok } from "@/lib/http";
import { testPayAllowed } from "@/lib/payments";
import { voucherPaid } from "@/lib/vouchers";

const Schema = z.object({ ref: z.string(), pay: z.boolean() });

/** Bramka testowa: udaje Tpay dla firm bez kluczy (podgląd, demo). Na produkcji tylko z TEST_PAY=1. */
export function POST(req: Request) {
  return handle(async () => {
    const d = await body(req, Schema);
    const id = d.ref.slice(2);
    if (d.ref.startsWith("B:")) {
      const b = await prisma.booking.findUnique({ where: { id }, include: { business: true } });
      if (!b || !testPayAllowed(b.business)) return fail("Bramka testowa jest wyłączona.", 403);
      if (d.pay) await bookingPaid(b.id, { provider: "test", method: "TEST" });
      return ok({ back: `/r/${b.business.slug}/rezerwacja/${b.code}?t=${b.token}${d.pay ? "" : "&anulowano=1"}` });
    }
    const v = await prisma.voucher.findUnique({ where: { id }, include: { business: true } });
    if (!v || !testPayAllowed(v.business)) return fail("Bramka testowa jest wyłączona.", 403);
    if (d.pay) await voucherPaid(v.id, { provider: "test", method: "TEST" });
    return ok({ back: `/r/${v.business.slug}/bon/${v.id}${d.pay ? "" : "?anulowano=1"}` });
  });
}
