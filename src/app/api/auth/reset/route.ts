import { z } from "zod";
import { sendResetEmail } from "@/lib/account";
import { prisma } from "@/lib/db";
import { body, fail, handle, limitedShared, ok } from "@/lib/http";

const Schema = z.object({ email: z.string().trim().toLowerCase().email() });

/** Prośba o reset hasła. Odpowiedź zawsze taka sama (nie zdradzamy, czy konto istnieje). */
export function POST(req: Request) {
  return handle(async () => {
    const d = await body(req, Schema);
    if ((await limitedShared(req, "reset", 5)) || (await limitedShared(req, "reset-mail", 3, 15 * 60_000, d.email))) return fail("Za dużo prób. Odczekaj chwilę.", 429);
    const u = await prisma.user.findUnique({ where: { email: d.email }, include: { business: true } });
    if (u?.active) await sendResetEmail(u).catch((e) => console.error("[reset]", e));
    return ok({ ok: true });
  });
}
