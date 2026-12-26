// Przepisuje zaszyfrowane klucze integracji z v1 (klucz z AUTH_SECRET) na v2 (INTEGRATIONS_KEY).
// Uruchom raz po ustawieniu INTEGRATIONS_KEY, z tym samym AUTH_SECRET co produkcja. Bez --zapisz tylko liczy.
import { createCipheriv, createDecipheriv, createHash, randomBytes } from "node:crypto";
import { createRequire } from "node:module";
const { PrismaClient } = createRequire(import.meta.url)("@prisma/client");

const write = process.argv.includes("--zapisz");
if (!process.env.INTEGRATIONS_KEY || !process.env.AUTH_SECRET) { console.error("Ustaw AUTH_SECRET i INTEGRATIONS_KEY."); process.exit(1); }
const k1 = createHash("sha256").update("rezervly:" + process.env.AUTH_SECRET).digest();
const k2 = createHash("sha256").update("rezervly-int:" + process.env.INTEGRATIONS_KEY).digest();
const open1 = (s) => { const [, iv, tag, data] = s.split("."); const d = createDecipheriv("aes-256-gcm", k1, Buffer.from(iv, "base64url")); d.setAuthTag(Buffer.from(tag, "base64url")); return Buffer.concat([d.update(Buffer.from(data, "base64url")), d.final()]).toString("utf8"); };
const seal2 = (p) => { const iv = randomBytes(12); const c = createCipheriv("aes-256-gcm", k2, iv); const e = Buffer.concat([c.update(p, "utf8"), c.final()]); return `v2.${iv.toString("base64url")}.${c.getAuthTag().toString("base64url")}.${e.toString("base64url")}`; };

const db = new PrismaClient();
const FIELDS = ["tpaySecret", "tpaySecurity", "invoiceToken"];
let n = 0, bad = 0;
for (const b of await db.business.findMany({ select: { id: true, slug: true, tpaySecret: true, tpaySecurity: true, invoiceToken: true } })) {
  const data = {};
  for (const f of FIELDS) {
    const v = b[f];
    if (!v?.startsWith("v1.")) continue;
    try { data[f] = seal2(open1(v)); n++; } catch { bad++; console.error(`[reseal] ${b.slug}.${f}: nie da się odczytać (inny AUTH_SECRET?)`); }
  }
  if (write && Object.keys(data).length) await db.business.update({ where: { id: b.id }, data });
}
console.log(`[reseal] ${write ? "przepisano" : "do przepisania"}: ${n}, nieczytelne: ${bad}`);
await db.$disconnect();
