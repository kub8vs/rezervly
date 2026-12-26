import type { Business, User } from "@prisma/client";
import { newToken, tokenHash } from "./auth";
import { prisma } from "./db";
import { appUrl, mail, sendEmail } from "./notify";

const HOUR = 3600e3;

/** Tworzy jednorazowy link (reset hasła 1 h, potwierdzenie maila 7 dni). Wcześniejsze linki tego rodzaju tracą ważność. */
export async function issueToken(userId: string, kind: "RESET" | "VERIFY" | "INVITE", db: Pick<typeof prisma, "authToken"> = prisma) {
  const t = newToken(24);
  // zaproszenie właściciela po zakupie (INVITE) działa 7 dni, tak jak potwierdzenie maila
  await db.authToken.updateMany({ where: { userId, kind, usedAt: null }, data: { usedAt: new Date() } });
  await db.authToken.create({ data: { userId, kind, tokenHash: tokenHash(t), expiresAt: new Date(Date.now() + (kind === "RESET" ? 1 : 168) * HOUR) } });
  return t;
}

/** Zużywa token: zwraca użytkownika albo null (zły, wygasły, użyty). Atomowo: jeden token = jedno użycie. */
export async function useToken(t: string, kind: "RESET" | "VERIFY" | ("RESET" | "INVITE")[]) {
  const row = await prisma.authToken.findUnique({ where: { tokenHash: tokenHash(t) } });
  const kinds: string[] = Array.isArray(kind) ? kind : [kind];
  if (!row || !kinds.includes(row.kind) || row.usedAt || row.expiresAt < new Date()) return null;
  const { count } = await prisma.authToken.updateMany({ where: { id: row.id, usedAt: null }, data: { usedAt: new Date() } });
  if (!count) return null;
  return prisma.user.findUnique({ where: { id: row.userId }, include: { business: true } });
}

export async function sendVerifyEmail(u: Pick<User, "id" | "email" | "emailVerifiedAt">, b: Pick<Business, "id" | "name" | "demo">) {
  if (u.emailVerifiedAt) return;
  const t = await issueToken(u.id, "VERIFY");
  await sendEmail(u.email, "Potwierdź e-mail w Rezervly", mail("Potwierdź swój e-mail", [["Firma", b.name]], { href: `${appUrl()}/api/auth/potwierdz?t=${t}`, label: "Potwierdzam" }, "Dzięki temu odzyskasz dostęp, gdy zapomnisz hasła. Link działa 7 dni."), null, { biz: b as Business, secret: true });
}

export async function sendResetEmail(u: User & { business: Business }) {
  const t = await issueToken(u.id, "RESET");
  await sendEmail(u.email, "Nowe hasło do panelu Rezervly", mail("Ustaw nowe hasło", [["Konto", u.email]], { href: `${appUrl()}/reset/nowe?t=${t}`, label: "Ustaw nowe hasło" }, "Link działa 1 godzinę. Jeśli to nie Ty, zignoruj tę wiadomość: hasło się nie zmieni."), null, { biz: u.business, secret: true });
}
