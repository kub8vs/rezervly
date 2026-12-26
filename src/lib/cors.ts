import { isProduction } from "./env";

// CORS dla publicznych tras używanych przez stronę produktu (rezervly-strona) i stronę demo.
const ORIGINS = ["https://rezervly-strona.vercel.app", "https://rezervly.pl", "https://www.rezervly.pl", "https://rezervly.app", "https://gokart4you.vercel.app"];

export function cors(req: Request): Record<string, string> {
  const o = req.headers.get("origin") ?? "";
  const dev = !isProduction() && (o === "null" || /^http:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/.test(o));
  const allow = ORIGINS.includes(o) || dev || /^https:\/\/rezervly-strona-[a-z0-9-]+\.vercel\.app$/.test(o);
  return allow ? { "Access-Control-Allow-Origin": o, "Access-Control-Allow-Methods": "GET, POST, OPTIONS", "Access-Control-Allow-Headers": "Content-Type", "Access-Control-Max-Age": "600", Vary: "Origin" } : { Vary: "Origin" };
}
