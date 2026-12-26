import bcrypt from "bcryptjs";
import { z } from "zod";
import { audit } from "@/lib/audit";
import { prisma } from "@/lib/db";
import { body, fail, handle, ok } from "@/lib/http";
import { staff } from "@/lib/panelApi";

const Schema = z.object({
  role: z.enum(["RECEPTION", "STAFF", "ACCOUNTING", "OWNER"]).optional(),
  resourceId: z.string().nullish(),
  active: z.boolean().optional(),
  password: z.string().min(8).max(100).optional(),
});

export async function PATCH(req: Request, props: { params: Promise<{ id: string }> }) {
  const params = await props.params;
  return handle(async () => {
    const u = await staff("team");
    const d = await body(req, Schema);
    if (u.business.demo && d.password) return ok({ simulated: true, message: "Demo: zmiana hasła zasymulowana." });
    const t = await prisma.user.findFirst({ where: { id: params.id, businessId: u.businessId } });
    if (!t) return fail("Nie ma takiego konta", 404);
    if (t.id === u.id && (d.active === false || (d.role && d.role !== "OWNER"))) return fail("Nie możesz odebrać dostępu samemu sobie.");
    await prisma.user.update({
      where: { id: t.id },
      data: {
        ...(d.role ? { role: d.role } : {}),
        ...(d.resourceId !== undefined ? { resourceId: d.resourceId || null } : {}),
        ...(d.active !== undefined ? { active: d.active } : {}),
        ...(d.password ? { passwordHash: await bcrypt.hash(d.password, 10) } : {}),
        // odebranie roli, wyłączenie albo nowe hasło: wylogowanie ze wszystkich urządzeń
        ...((d.role && d.role !== t.role) || d.active === false || d.password ? { sessionVersion: { increment: 1 } } : {}),
      },
    });
    await audit(u.businessId, u.email, "Zmiana konta", `${t.email}${d.active === false ? " (wyłączone)" : ""}${d.role ? ` → ${d.role}` : ""}${d.password ? " (nowe hasło)" : ""}`);
    return ok();
  });
}
