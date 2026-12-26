// Sesja demo bez hasła: każdy odwiedzający dostaje własną kopię firmy przykładowej (osobny wiersz Business, demo=true,
// demoExpiresAt), więc działa ta sama izolacja po businessId co u prawdziwych firm. Ciasteczko rz_demo jest podpisane
// i wskazuje WYŁĄCZNIE firmę demo; zwykłe logowanie (dr_sesja) ma pierwszeństwo i nie jest nadpisywane.
import { createHmac, timingSafeEqual } from "crypto";
import { cookies } from "next/headers";
import bcrypt from "bcryptjs";
import { newToken } from "./auth";
import { prisma } from "./db";
import { clearDemo, seedDemo } from "./demo";

export const DEMO_COOKIE = "rz_demo";
export const DEMO_HOURS = 4;
export const demoSessionsOn = () => process.env.DEMO_SESSIONS === "1";

const sign = (v: string) => createHmac("sha256", `${process.env.AUTH_SECRET ?? ""}:demo`).update(v).digest("base64url");
const value = (businessId: string, exp: number) => { const v = `${businessId}.${exp}`; return `${v}.${sign(v)}`; };

/** Odczyt ciasteczka demo: id firmy demo albo null (zły podpis, wygasłe, wyłączone). */
export async function readDemoCookie(): Promise<string | null> {
  if (!demoSessionsOn() || !process.env.AUTH_SECRET) return null;
  const raw = (await cookies()).get(DEMO_COOKIE)?.value;
  if (!raw) return null;
  const i = raw.lastIndexOf(".");
  const v = raw.slice(0, i), sig = raw.slice(i + 1), ok = sign(v);
  if (sig.length !== ok.length || !timingSafeEqual(Buffer.from(sig), Buffer.from(ok))) return null;
  const [id, exp] = v.split(".");
  if (!id?.startsWith("demo-s") || !(+exp > Date.now())) return null;
  return id;
}

/** Użytkownik demo (właściciel kopii) albo null. Serwer sprawdza przy każdym żądaniu, że firma jest demo i nie wygasła. */
export async function demoUser() {
  const id = await readDemoCookie();
  if (!id) return null;
  const u = await prisma.user.findFirst({ where: { businessId: id, role: "OWNER", active: true }, include: { business: true } });
  if (!u || !u.business.demo || !u.business.demoExpiresAt || u.business.demoExpiresAt < new Date()) return null;
  return u;
}

export async function demoState(businessId: string) {
  const b = await prisma.business.findUnique({ where: { id: businessId }, select: { slug: true, name: true, demoExpiresAt: true, demoLastCode: true, timezone: true } });
  if (!b) return null;
  const last = b.demoLastCode ? await prisma.booking.findFirst({ where: { businessId, code: b.demoLastCode }, select: { id: true, code: true, start: true } }) : null;
  return { slug: b.slug, name: b.name, expiresAt: b.demoExpiresAt, lastBooking: last ? { id: last.id, code: last.code, date: last.start.toLocaleDateString("sv-SE", { timeZone: b.timezone }) } : null };
}

async function setCookie(businessId: string, exp: number) {
  (await cookies()).set(DEMO_COOKIE, value(businessId, exp), { httpOnly: true, secure: process.env.NODE_ENV === "production", sameSite: "lax", path: "/", maxAge: DEMO_HOURS * 3600 });
}

async function build(id: string, slug: string, exp: Date) {
  await prisma.$transaction(async (tx) => {
    await clearDemo(tx, id);
    await seedDemo(tx, { id, slug, now: new Date() });
    await tx.business.update({ where: { id }, data: { demo: true, demoExpiresAt: exp, demoLastCode: null, assistantOn: true } });
    // właściciel kopii: adres w domenie .invalid (nie da się na niego nic wysłać), hasło losowe, nikt go nie zna
    await tx.user.create({ data: { businessId: id, email: `${id}@demo.invalid`, role: "OWNER", name: "Właściciel (demo)", passwordHash: await bcrypt.hash(newToken(16), 4), emailVerifiedAt: new Date() } });
  }, { maxWait: 10_000, timeout: 30_000 });
}

/** Tworzy nową sesję albo zwraca istniejącą (POST). */
export async function startDemo() {
  const have = await demoUser();
  if (have) return demoState(have.businessId);
  const id = `demo-s${newToken(9).toLowerCase().replace(/[^a-z0-9]/g, "x")}`;
  const slug = `gokart4you-${id.slice(6, 14)}`;
  const exp = Date.now() + DEMO_HOURS * 3600e3;
  await build(id, slug, new Date(exp));
  await setCookie(id, exp);
  return demoState(id);
}

/** Reset tylko własnej sesji: te same id i adres, świeże dane, nowy czas życia. */
export async function resetDemo() {
  const u = await demoUser();
  if (!u) return null;
  const exp = Date.now() + DEMO_HOURS * 3600e3;
  await build(u.businessId, u.business.slug, new Date(exp));
  await setCookie(u.businessId, exp);
  return demoState(u.businessId);
}

/** Sprzątanie wygasłych kopii (cron). Usuwa też wiersze bez relacji kaskadowej. */
export async function sweepDemos(limit = 200) {
  const old = await prisma.business.findMany({ where: { demo: true, demoExpiresAt: { lt: new Date() } }, select: { id: true }, take: limit });
  for (const { id } of old) {
    await prisma.$transaction(async (tx) => {
      await clearDemo(tx, id);
      await tx.moneyCase.deleteMany({ where: { businessId: id } });
      await tx.paymentEvent.deleteMany({ where: { businessId: id } });
      await tx.business.deleteMany({ where: { id, demo: true } });
    });
  }
  return old.length;
}

/** Wzorzec demo (gokart4you bez demoExpiresAt) przy włączonych sesjach jest tylko do odczytu. */
export const isDemoTemplate = (b: { demo: boolean; demoExpiresAt: Date | null }) => demoSessionsOn() && b.demo && !b.demoExpiresAt;

/** Liczba żywych kopii demo (twardy limit kosztu bazy). */
export async function activeDemos() {
  return prisma.business.count({ where: { demo: true, demoExpiresAt: { gt: new Date() } } });
}
