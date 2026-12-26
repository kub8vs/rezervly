// Wydanie bazy Rezervly. Build NIE migruje już bazy sam.
//
//   node scripts/release.mjs check
//       Sprawdza bazę docelową: brakujące migracje, rozszerzenie btree_gist i constraint booking_no_overlap.
//       Brak ochrony przed podwójną rezerwacją albo niewdrożona migracja na produkcji = błąd (build się zatrzymuje).
//
//   node scripts/release.mjs migrate --target=<production|preview|development> --confirm=<host bazy>
//       Jawne wdrożenie migracji. Wymaga podania celu zgodnego ze środowiskiem i hosta bazy (ochrona przed pomyłką).
//       Podgląd (preview) nigdy nie migruje bazy produkcyjnej: gdy preview i production wskazują ten sam host, odmowa.
//
// Adres bazy: DATABASE_URL_UNPOOLED → POSTGRES_URL_NON_POOLING → DATABASE_URL (połączenie bezpośrednie).
import { execFileSync } from "node:child_process";
import { createRequire } from "node:module";

const require = createRequire(import.meta.url);
const [, , cmd = "check", ...rest] = process.argv;
const arg = (k) => rest.find((a) => a.startsWith(`--${k}=`))?.split("=").slice(1).join("=");
const env = process.env.REZERVLY_ENV ?? process.env.VERCEL_ENV ?? "development";
const url = process.env.DATABASE_URL_UNPOOLED || process.env.POSTGRES_URL_NON_POOLING || process.env.DATABASE_URL;
const log = (m) => console.log(`[wydanie] ${m}`);
const die = (m) => { console.error(`[wydanie] BŁĄD: ${m}`); process.exit(1); };

if (!url) {
  if (env === "production") die("brak DATABASE_URL na produkcji.");
  log("brak DATABASE_URL: pomijam kontrolę bazy (build bez bazy).");
  process.exit(0);
}
const host = (() => { try { return new URL(url).hostname || "lokalny-socket"; } catch { return "?"; } })();
const prisma = (args) => execFileSync("npx", ["prisma", ...args], { stdio: "pipe", env: { ...process.env, DATABASE_URL: url } }).toString();

async function protections() {
  const { PrismaClient } = require("@prisma/client");
  const db = new PrismaClient({ datasourceUrl: url });
  try {
    const ext = await db.$queryRaw`SELECT 1 FROM pg_extension WHERE extname = 'btree_gist'`;
    const con = await db.$queryRaw`SELECT 1 FROM pg_constraint WHERE conname = 'booking_no_overlap'`;
    return { btree: ext.length > 0, overlap: con.length > 0 };
  } finally {
    await db.$disconnect();
  }
}

function pending() {
  try {
    prisma(["migrate", "status"]);
    return false;
  } catch (e) {
    const out = `${e.stdout ?? ""}${e.stderr ?? ""}`;
    if (/not yet been applied|have not yet been applied|following migration/i.test(out)) return true;
    if (/database schema is up to date/i.test(out)) return false;
    die(`nie udało się sprawdzić migracji: ${out.split("\n").slice(-4).join(" ").slice(0, 300)}`);
  }
}

if (cmd === "check") {
  const p = pending();
  if (p) {
    if (env === "production") die(`baza ${host} ma niewdrożone migracje. Najpierw: node scripts/release.mjs migrate --target=production --confirm=${host}`);
    log(`uwaga: baza ${host} ma niewdrożone migracje (środowisko ${env}).`);
  } else log(`migracje: aktualne (${host}).`);
  if (!p) {
    const s = await protections();
    if (!s.btree || !s.overlap) die(`brak ochrony przed podwójną rezerwacją (btree_gist: ${s.btree}, booking_no_overlap: ${s.overlap}). Wydanie zablokowane.`);
    log("ochrona przed podwójną rezerwacją: jest (btree_gist + booking_no_overlap).");
  }
  process.exit(0);
}

if (cmd === "migrate") {
  const target = arg("target");
  const confirm = arg("confirm");
  if (!target) die("podaj --target=production|preview|development");
  if (target !== env) die(`cel ${target} nie zgadza się ze środowiskiem ${env} (REZERVLY_ENV / VERCEL_ENV).`);
  if (confirm !== host) die(`podaj --confirm=${host}, żeby potwierdzić bazę docelową.`);
  const prodHost = process.env.PRODUCTION_DB_HOST;
  if (target !== "production" && prodHost && prodHost === host) die("podgląd wskazuje bazę produkcyjną. Odmowa.");
  log(`wdrażam migracje na ${host} (${target})…`);
  execFileSync("npx", ["prisma", "migrate", "deploy"], { stdio: "inherit", env: { ...process.env, DATABASE_URL: url } });
  const s = await protections();
  if (!s.btree || !s.overlap) die("po migracji brak ochrony przed podwójną rezerwacją. Przywróć kopię i sprawdź migrację 0001.");
  log("gotowe: migracje wdrożone, ochrona przed podwójną rezerwacją jest.");
  process.exit(0);
}

die(`nieznane polecenie: ${cmd}`);
