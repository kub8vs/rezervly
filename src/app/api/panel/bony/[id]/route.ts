import { audit } from "@/lib/audit";
import { prisma } from "@/lib/db";
import { fail, handle, ok } from "@/lib/http";
import { staff } from "@/lib/panelApi";

/** Anulowanie bonu (np. pomyłka przy sprzedaży). Tylko szef. */
export async function DELETE(_req: Request, props: { params: Promise<{ id: string }> }) {
  const params = await props.params;
  return handle(async () => {
    const u = await staff("codes");
    const v = await prisma.voucher.findFirst({ where: { id: params.id, businessId: u.businessId } });
    if (!v) return fail("Nie ma takiego bonu", 404);
    await prisma.voucher.update({ where: { id: v.id }, data: { status: "CANCELLED" } });
    await audit(u.businessId, u.email, "Anulowanie bonu", v.code);
    return ok();
  });
}
