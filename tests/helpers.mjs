// Wspólne narzędzia testów integracyjnych. Testy chodzą po HTTP do serwera (BASE) i sprawdzają bazę bezpośrednio.
import { createRequire } from "node:module";
import { readFileSync } from "node:fs";
const require = createRequire(import.meta.url);
const { PrismaClient } = require("@prisma/client");

export const BASE = process.env.TEST_BASE ?? "http://localhost:3300";
export const db = new PrismaClient();
let ipN = 0;
const ip = () => `10.${Math.floor(Math.random() * 250)}.${(ipN = (ipN + 1) % 250)}.${Math.floor(Math.random() * 250)}`;
export const uniq = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 6);

/** Klient HTTP z własnymi ciasteczkami (jedna przeglądarka). Każde zapytanie z innym IP, żeby limity nie mieszały testów. */
export function client() {
  let cookie = "";
  async function req(method, path, data, opts = {}) {
    const headers = { "x-forwarded-for": opts.ip ?? ip(), ...(cookie ? { cookie } : {}), ...(opts.headers ?? {}) };
    if (data !== undefined) headers["content-type"] = "application/json";
    const r = await fetch(BASE + path, { method, headers, body: data === undefined ? undefined : JSON.stringify(data), redirect: "manual" });
    const set = r.headers.getSetCookie?.() ?? [];
    for (const c of set) {
      const kv = c.split(";")[0]; const name = kv.split("=")[0];
      if (name !== "dr_sesja" && name !== "rz_demo") continue;
      const jar = new Map(cookie ? cookie.split("; ").map((x) => [x.split("=")[0], x]) : []);
      if (kv.endsWith("=") || /max-age=0/i.test(c)) jar.delete(name); else jar.set(name, kv);
      cookie = [...jar.values()].join("; ");
    }
    const text = await r.text();
    let json = null; try { json = JSON.parse(text); } catch {}
    return { status: r.status, json, text, location: r.headers.get("location") };
  }
  return {
    get: (p, o) => req("GET", p, undefined, o), post: (p, d, o) => req("POST", p, d ?? {}, o), put: (p, d, o) => req("PUT", p, d, o),
    patch: (p, d, o) => req("PATCH", p, d, o), del: (p, o) => req("DELETE", p, undefined, o),
    get cookie() { return cookie; }, set cookie(v) { cookie = v; },
  };
}

/** Nowa firma z właścicielem i (opcjonalnie) zespołem we wszystkich rolach. */
export async function newBusiness(name = "Firma") {
  const owner = client();
  const email = `szef-${uniq()}@test.local`;
  const r = await owner.post("/api/auth/rejestracja", { firma: `${name} ${uniq()}`, email, haslo: "haslo-szefa-123", branza: "gaming" });
  if (r.status !== 200) throw new Error(`rejestracja ${r.status} ${r.text}`);
  const user = await db.user.findUnique({ where: { email }, include: { business: { include: { services: true, resources: { orderBy: { sort: "asc" } } } } } });
  const b = user.business;
  await db.business.update({ where: { id: b.id }, data: { setupDone: true, minLeadMin: 0, maxDaysAhead: 400, hours: Array(7).fill({ open: "00:00", close: "24:00" }), bufferMin: 0 } });
  await db.service.updateMany({ where: { businessId: b.id }, data: { breakAfterMin: 0 } });
  return { b, owner, email, slug: b.slug, svc: b.services[0], res: b.resources };
}

export async function addRole(biz, role) {
  const email = `${role.toLowerCase()}-${uniq()}@test.local`;
  const r = await biz.owner.post("/api/panel/zespol", { email, role, password: "haslo-zespolu-123", resourceId: role === "STAFF" ? biz.res[0].id : null });
  if (r.status !== 200) throw new Error(`zespol ${r.status} ${r.text}`);
  const c = client();
  const l = await c.post("/api/auth/logowanie", { email, haslo: "haslo-zespolu-123" });
  if (l.status !== 200) throw new Error(`login ${l.status}`);
  return { c, email };
}

/** Termin w przyszłości (UTC, pełna godzina), unikalny w obrębie testu. */
let slotN = 0;
export const futureSlot = (days = 30) => { const d = new Date(Date.now() + days * 864e5); d.setUTCHours(6 + (slotN++ % 14), 0, 0, 0); return d.toISOString(); };

export const serverLog = () => { try { return readFileSync(process.env.TEST_SERVER_LOG ?? "/tmp/rezervly-test-server.log", "utf8"); } catch { return ""; } };
