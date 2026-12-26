import { audit } from "@/lib/audit";
import { createSettlement } from "@/lib/finance";
import { fail, handle, ok } from "@/lib/http";
import { staff } from "@/lib/panelApi";
import { zl } from "@/lib/time";

/** „Rozlicz do teraz”: zamyka okres od poprzedniego rozliczenia. */
export function POST() {
  return handle(async () => {
    const u = await staff("finance");
    const s = await createSettlement(u.business, new Date(), { auto: false, by: u.email });
    if (!s) return fail("Nie ma czego rozliczać: od ostatniego rozliczenia minęła chwila.");
    await audit(u.businessId, u.email, "Rozliczenie", `${s.number}: ${zl((s.totals as { total: number }).total)}`);
    return ok({ id: s.id, number: s.number });
  });
}
