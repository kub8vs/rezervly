// Migracje na bazie. Neon daje DATABASE_URL (pooler) i DATABASE_URL_UNPOOLED (bezpośrednio) – migracje lecą bezpośrednio.
// Prisma Postgres i zwykły Postgres mają tylko DATABASE_URL – wtedy używamy jej.
import { execSync } from "node:child_process";

const url = process.env.DATABASE_URL_UNPOOLED || process.env.POSTGRES_URL_NON_POOLING || process.env.DATABASE_URL;
// Preview i Production mają tę samą bazę: migracje tylko z wdrożenia produkcyjnego (main),
// żeby migracja z bocznej gałęzi nie zmieniła bazy produkcyjnej.
if (process.env.VERCEL_ENV && process.env.VERCEL_ENV !== "production") {
  console.log(`[migrate] ${process.env.VERCEL_ENV}: pomijam migracje (wspólna baza z produkcją).`);
  process.exit(0);
}
if (!url) {
  console.log("[migrate] brak DATABASE_URL – pomijam migracje (build bez bazy).");
  process.exit(0);
}
execSync("npx prisma migrate deploy", { stdio: "inherit", env: { ...process.env, DATABASE_URL: url } });
