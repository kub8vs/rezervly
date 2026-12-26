import bcrypt from "bcryptjs";
import { z } from "zod";
import { useToken } from "@/lib/account";
import { audit } from "@/lib/audit";
import { setSession } from "@/lib/auth";
import { prisma } from "@/lib/db";
import { body, fail, handle, limitedShared, ok } from "@/lib/http";
import { homeFor } from "@/lib/roles";

const Schema = z.object({ token: z.string().min(10).max(200), haslo: z.string().min(8, "Hasło: co najmniej 8 znaków").max(100) });

/** Nowe hasło z linku: wylogowuje wszystkie inne sesje i loguje na tym urządzeniu. */
export function POST(req: Request) {
  return handle(async () => {
    if (await limitedShared(req, "reset-new", 10)) return fail("Za dużo prób. Odczekaj chwilę.", 429);
    const d = await body(req, Schema);
    const u = await useToken(d.token, ["RESET", "INVITE"]);
    if (!u || !u.active) return fail("Link wygasł albo był już użyty. Poproś o nowy.", 410);
    const upd = await prisma.user.update({ where: { id: u.id }, data: { passwordHash: await bcrypt.hash(d.haslo, 10), sessionVersion: { increment: 1 }, emailVerifiedAt: u.emailVerifiedAt ?? new Date() } });
    await audit(u.businessId, u.email, "Nowe hasło (link z maila)", u.email);
    await setSession(upd.id, upd.sessionVersion);
    return ok({ home: homeFor(upd.role) });
  });
}
