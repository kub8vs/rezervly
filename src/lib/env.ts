// Środowiska Rezervly. Jedno miejsce, w którym kod pyta „gdzie jestem”.
// production = wdrożenie produkcyjne (main), preview = podgląd gałęzi, development = lokalnie, test = testy automatyczne.
export type AppEnv = "production" | "preview" | "development" | "test";

export function appEnv(): AppEnv {
  const e = process.env.REZERVLY_ENV ?? process.env.VERCEL_ENV;
  if (e === "production" || e === "preview" || e === "test") return e;
  return process.env.NODE_ENV === "test" ? "test" : "development";
}

export const isProduction = () => appEnv() === "production";
