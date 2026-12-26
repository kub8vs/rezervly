import { NextResponse } from "next/server";
import { ZodError, type ZodSchema } from "zod";

export const ok = (data: unknown = { ok: true }, init?: ResponseInit) => NextResponse.json(data, init);
export const fail = (error: string, status = 400) => NextResponse.json({ error }, { status });

export async function body<T>(req: Request, schema: ZodSchema<T>): Promise<T> {
  const raw = await req.json().catch(() => ({}));
  return schema.parse(raw);
}

export function handle(fn: () => Promise<Response>) {
  return fn().catch((e) => {
    if (e?.status === 401) return fail("Zaloguj się ponownie.", 401);
    if (e instanceof ZodError) return fail("Sprawdź pola formularza: " + e.issues.map((i) => i.path.join(".")).join(", "));
    if (e?.expose) return fail(e.message, e.status ?? 409);
    console.error(e);
    return fail("Coś poszło nie tak. Spróbuj jeszcze raz.", 500);
  });
}

// Prosty limit zapytań na instancję (wystarczy na boty klikające formularz).
const hits = new Map<string, number[]>();
export function limited(req: Request, key: string, max = 20, windowMs = 60_000) {
  const ip = req.headers.get("x-forwarded-for")?.split(",")[0]?.trim() || "?";
  const k = `${key}:${ip}`;
  const now = Date.now();
  const arr = (hits.get(k) ?? []).filter((t) => now - t < windowMs);
  arr.push(now);
  hits.set(k, arr);
  return arr.length > max;
}

export function slugify(s: string) {
  const map: Record<string, string> = { ą: "a", ć: "c", ę: "e", ł: "l", ń: "n", ó: "o", ś: "s", ź: "z", ż: "z" };
  return s.toLowerCase().replace(/[ąćęłńóśźż]/g, (c) => map[c]).replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 40) || "firma";
}

/**
 * Wspólny limit zapytań (tabela RateHit): działa na wszystkich instancjach, okno stałe.
 * Używany przy logowaniu, rejestracji, resecie hasła, rezerwacjach i formularzu zapytań.
 * Gdy baza nie odpowiada, wraca do limitu w pamięci, żeby nie blokować wszystkich.
 */
export async function limitedShared(req: Request, key: string, max = 20, windowMs = 60_000, who?: string) {
  const ip = req.headers.get("x-forwarded-for")?.split(",")[0]?.trim() || "?";
  const k = `${key}:${who ?? ip}`.slice(0, 200);
  const window = new Date(Math.floor(Date.now() / windowMs) * windowMs);
  try {
    const { prisma } = await import("./db");
    const rows = await prisma.$queryRaw<{ count: number }[]>`
      INSERT INTO "RateHit" ("key", "window", "count") VALUES (${k}, ${window}, 1)
      ON CONFLICT ("key", "window") DO UPDATE SET "count" = "RateHit"."count" + 1
      RETURNING "count"`;
    if (Math.random() < 0.01) await prisma.rateHit.deleteMany({ where: { window: { lt: new Date(Date.now() - 86400e3) } } });
    return Number(rows[0]?.count ?? 0) > max;
  } catch {
    return limited(req, key, max, windowMs);
  }
}
