import bcrypt from "bcryptjs";
import { z } from "zod";
import { audit } from "@/lib/audit";
import { prisma } from "@/lib/db";
import { body, fail, handle, ok } from "@/lib/http";
import { appUrl, sendEmail } from "@/lib/notify";
import { staff } from "@/lib/panelApi";
import { ROLE_LABEL } from "@/lib/roles";

const Schema = z.object({
  email: z.string().trim().toLowerCase().email(),
  name: z.string().trim().max(80).nullish(),
  role: z.enum(["RECEPTION", "STAFF", "ACCOUNTING", "OWNER"]),
  resourceId: z.string().nullish(),
  password: z.string().min(8).max(100),
});

/** Nowe konto w zespole. Szef ustala hasło startowe i przekazuje je osobiście (albo przychodzi mailem, gdy jest Resend). */
export function POST(req: Request) {
  return handle(async () => {
    const u = await staff("team");
    const d = await body(req, Schema);
    // demo: zaproszenie symulowane, nic nie zapisujemy ani nie wysyłamy (adres mógłby należeć do prawdziwej osoby)
    if (u.business.demo) return ok({ simulated: true, message: `Demo: zaproszenie dla ${d.email} zasymulowane. Nic nie zostało wysłane.` });
    if (await prisma.user.findUnique({ where: { email: d.email } })) return fail("Ten e-mail ma już konto w Rezervly.", 409);
    if (d.resourceId && !(await prisma.resource.findFirst({ where: { id: d.resourceId, businessId: u.businessId } }))) return fail("Nie ma takiego stanowiska.");
    await prisma.user.create({ data: { email: d.email, name: d.name || null, role: d.role, resourceId: d.role === "STAFF" ? d.resourceId || null : null, passwordHash: await bcrypt.hash(d.password, 10), businessId: u.businessId } });
    await sendEmail(d.email, `Masz dostęp do panelu ${u.business.name}`, `<p>Cześć${d.name ? " " + d.name : ""}!</p><p>${u.business.name} dodał Cię do panelu rezerwacji jako: <b>${ROLE_LABEL[d.role]}</b>.</p><p>Logowanie: <a href="${appUrl()}/logowanie">${appUrl()}/logowanie</a><br>E-mail: ${d.email}<br>Hasło startowe przekaże Ci szef.</p>`).catch(() => {});
    await audit(u.businessId, u.email, "Nowe konto", `${d.email} (${ROLE_LABEL[d.role]})`);
    return ok();
  });
}
