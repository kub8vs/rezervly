// Migracje na bazie. Neon daje DATABASE_URL (pooler) i DATABASE_URL_UNPOOLED (bezpośrednio) – migracje lecą bezpośrednio.
// Prisma Postgres i zwykły Postgres mają tylko DATABASE_URL – wtedy używamy jej.
import { execSync } from "node:child_process";

const url = process.env.DATABASE_URL_UNPOOLED || process.env.POSTGRES_URL_NON_POOLING || process.env.DATABASE_URL;
if (!url) {
  console.log("[migrate] brak DATABASE_URL – pomijam migracje (build bez bazy).");
  process.exit(0);
}
execSync("npx prisma migrate deploy", { stdio: "inherit", env: { ...process.env, DATABASE_URL: url } });
