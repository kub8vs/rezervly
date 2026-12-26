import { audit } from "@/lib/audit";
import { prisma } from "@/lib/db";
import { fail, handle, ok } from "@/lib/http";
import { staff } from "@/lib/panelApi";

export async function DELETE(_req: Request, props: { params: Promise<{ id: string }> }) {
  const params = await props.params;
  return handle(async () => {
    const u = await staff("blocks");
    const x = await prisma.resourceBlock.findFirst({ where: { id: params.id, businessId: u.businessId } });
    if (!x) return fail("Nie ma takiej blokady", 404);
    await prisma.resourceBlock.delete({ where: { id: x.id } });
    await audit(u.businessId, u.email, "Usunięcie blokady", x.note ?? "");
    return ok();
  });
}
