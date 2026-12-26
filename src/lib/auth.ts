import { createHash, createHmac, randomBytes, timingSafeEqual } from "crypto";
import { cookies, headers } from "next/headers";
import { redirect } from "next/navigation";
import { safePath } from "@/components/safePath";
import { prisma } from "./db";
import { can, homeFor, type Area } from "./roles";

const COOKIE = "dr_sesja";
const secret = () => {
  const s = process.env.AUTH_SECRET;
  if (!s) throw new Error("Brak AUTH_SECRET");
  return s;
};
const sign = (v: string) => createHmac("sha256", secret()).update(v).digest("base64url");

// Sesja: id.wersja.ważność.podpis. Wersja = User.sessionVersion: zmiana hasła, roli albo wyłączenie konta ją podbija
// i wszystkie wcześniejsze sesje tracą ważność. Stare ciasteczka bez wersji (id.ważność) liczą się jako wersja 0.
export function sessionValue(userId: string, version = 0, days = 30) {
  const v = `${userId}.${version}.${Date.now() + days * 864e5}`;
  return `${v}.${sign(v)}`;
}

export async function setSession(userId: string, version = 0) {
  (await cookies()).set(COOKIE, sessionValue(userId, version), {
    httpOnly: true, secure: process.env.NODE_ENV === "production", sameSite: "lax", path: "/", maxAge: 30 * 86400,
  });
}

export async function clearSession() {
  (await cookies()).delete(COOKIE);
}

async function readSession(): Promise<{ id: string; version: number } | null> {
  const raw = (await cookies()).get(COOKIE)?.value;
  if (!raw) return null;
  const i = raw.lastIndexOf(".");
  const v = raw.slice(0, i);
  const sig = raw.slice(i + 1);
  const ok = sign(v);
  if (sig.length !== ok.length || !timingSafeEqual(Buffer.from(sig), Buffer.from(ok))) return null;
  const parts = v.split(".");
  const [id, ver, exp] = parts.length === 2 ? [parts[0], "0", parts[1]] : parts;
  if (!id || +exp < Date.now()) return null;
  return { id, version: Number(ver) || 0 };
}

export async function currentUser() {
  const s = await readSession();
  if (s) {
    const u = await prisma.user.findUnique({ where: { id: s.id }, include: { business: true } });
    if (u?.active && u.sessionVersion === s.version) return Object.assign(u, { demo: false as boolean });
  }
  // Bez zwykłej sesji: sesja demo (tylko firma demo odwiedzającego, sprawdzana przy każdym żądaniu, wyłączona bez DEMO_SESSIONS=1)
  const { demoUser } = await import("./demoSession");
  const d = await demoUser();
  return d ? Object.assign(d, { demo: true as boolean }) : null;
}

/** Jednorazowy token (reset hasła, potwierdzenie maila): w bazie tylko skrót SHA-256. */
export const tokenHash = (t: string) => createHash("sha256").update(t).digest("hex");

/** Dla stron panelu: zalogowany albo przekierowanie na logowanie. Z obszarem: bez uprawnień wraca na swoją stronę startową. */
export async function requireUser(area?: Area) {
  const u = await currentUser();
  if (!u) {
    const back = safePath((await headers()).get("x-rz-path"));
    redirect("/logowanie" + (back && back !== "/panel" ? `?dalej=${encodeURIComponent(back)}` : ""));
  }
  if (area && !can(u.role, area)) redirect(homeFor(u.role));
  return u;
}

export const newToken = (n = 18) => randomBytes(n).toString("base64url");

const ALPHA = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
export function newCode() {
  const b = randomBytes(6);
  return Array.from(b, (x) => ALPHA[x % ALPHA.length]).join("");
}
