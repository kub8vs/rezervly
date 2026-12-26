import bcrypt from "bcryptjs";
import { z } from "zod";
import { setSession } from "@/lib/auth";
import { prisma } from "@/lib/db";
import { homeFor } from "@/lib/roles";
import { body, fail, handle, limitedShared, ok } from "@/lib/http";

const Schema = z.object({ email: z.string().trim().toLowerCase().email(), haslo: z.string().min(1) });

export function POST(req: Request) {
  return handle(async () => {
    const d = await body(req, Schema);
    if ((await limitedShared(req, "login", 10)) || (await limitedShared(req, "login-mail", 10, 15 * 60_000, d.email))) return fail("Za dużo prób. Odczekaj chwilę.", 429);
    const user = await prisma.user.findUnique({ where: { email: d.email } });
    if (!user || !user.active || !(await bcrypt.compare(d.haslo, user.passwordHash))) return fail("Zły e-mail albo hasło.", 401);
    await setSession(user.id, user.sessionVersion);
    return ok({ home: homeFor(user.role) });
  });
}
