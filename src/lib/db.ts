import { PrismaClient } from "@prisma/client";

// Aplikacja łączy się przez pulę połączeń (DATABASE_URL_POOLED), bo bezpośrednich jest na darmowym planie mało.
// Migracje zostają na DATABASE_URL (scripts/migrate.mjs). Tryb transakcyjny puli: bez prepared statements (pgbouncer=true).
function url() {
  const raw = process.env.DATABASE_URL_POOLED;
  if (!raw) return undefined;
  try {
    const u = new URL(raw);
    u.searchParams.set("pgbouncer", "true");
    if (!u.searchParams.has("connection_limit")) u.searchParams.set("connection_limit", "3");
    if (!u.searchParams.has("pool_timeout")) u.searchParams.set("pool_timeout", "15");
    return u.toString();
  } catch {
    return undefined;
  }
}

const g = globalThis as unknown as { prisma?: PrismaClient };
const datasourceUrl = url();
export const prisma = g.prisma ?? new PrismaClient(datasourceUrl ? { datasourceUrl } : undefined);
g.prisma = prisma;
