import { z } from "zod";
import { prisma } from "@/lib/db";
import { isProduction } from "@/lib/env";
import { limitedShared } from "@/lib/http";
import { enqueue } from "@/lib/jobs";

export const dynamic = "force-dynamic";

// Zapytanie z formularza na stronie produktu (rezervly-strona). Kontrakt uzgodniony z wątkiem strony 26.12:
// 201 {id} po trwałym zapisie · 200 {id} przy powtórce (ten sam idempotencyKey albo ten sam mail w ciągu 10 min)
// 422 {field, error} · 429 przy limicie. Mail do zespołu idzie przez kolejkę zadań: sukces NIE zależy od maila.
const ORIGINS = ["https://rezervly-strona.vercel.app", "https://rezervly.pl", "https://www.rezervly.pl", "https://rezervly.app"];

function cors(req: Request): Record<string, string> {
  const o = req.headers.get("origin") ?? "";
  const dev = !isProduction() && (o === "null" || /^http:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/.test(o));
  const allow = ORIGINS.includes(o) || dev || /^https:\/\/rezervly-strona-[a-z0-9-]+\.vercel\.app$/.test(o);
  return allow ? { "Access-Control-Allow-Origin": o, "Access-Control-Allow-Methods": "POST, OPTIONS", "Access-Control-Allow-Headers": "Content-Type", "Access-Control-Max-Age": "600", Vary: "Origin" } : { Vary: "Origin" };
}
const json = (req: Request, data: unknown, status = 200) => Response.json(data, { status, headers: cors(req) });

const s = (max: number) => z.string().trim().max(max);
const Schema = z.object({
  name: s(80).min(2, "Podaj imię"),
  email: s(120).email("Podaj poprawny e-mail"),
  website: s(200).nullish(),
  noWebsite: z.boolean().optional().default(false),
  note: s(2000).nullish(),
  plan: z.enum(["Start", "Plus", "Pro", "Na wymiar"]).nullish(),
  billing: z.enum(["m", "r", "y"]).nullish(),
  setup: z.enum(["rezervly", "opiekun"]).nullish(),
  utm: z.object({ source: s(100).nullish(), medium: s(100).nullish(), campaign: s(100).nullish(), term: s(100).nullish(), content: s(100).nullish() }).partial().nullish(),
  idempotencyKey: s(80).min(8, "Brak klucza formularza"),
  www: z.string().optional(), // pułapka na boty
});

const esc = (x: string) => x.replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]!);

export function OPTIONS(req: Request) {
  return new Response(null, { status: 204, headers: cors(req) });
}

export async function POST(req: Request) {
  try {
    const raw = await req.json().catch(() => null);
    if (!raw || typeof raw !== "object") return json(req, { field: null, error: "Nieprawidłowe dane formularza." }, 422);
    const p = Schema.safeParse(raw);
    if (!p.success) { const i = p.error.issues[0]; return json(req, { field: String(i.path[0] ?? ""), error: i.message }, 422); }
    const d = p.data;
    if (!d.noWebsite && !d.website) return json(req, { field: "website", error: "Podaj adres strony albo zaznacz, że jej nie masz." }, 422);

    const again = await prisma.lead.findUnique({ where: { idemKey: d.idempotencyKey } });
    if (again) return json(req, { id: again.id }, 200);
    const recent = await prisma.lead.findFirst({ where: { email: d.email.toLowerCase(), createdAt: { gt: new Date(Date.now() - 10 * 60e3) } }, orderBy: { createdAt: "desc" } });
    if (recent) return json(req, { id: recent.id }, 200);
    if (d.www) return json(req, { id: "ok" }, 201); // bot: udajemy sukces, nic nie zapisujemy
    if (await limitedShared(req, "lead", 5, 10 * 60e3)) return json(req, { error: "Za dużo zgłoszeń. Spróbuj za kilka minut." }, 429);

    const ip = req.headers.get("x-forwarded-for")?.split(",")[0]?.trim() ?? null;
    let lead;
    try {
      lead = await prisma.$transaction(async (tx) => {
        const l = await tx.lead.create({ data: { idemKey: d.idempotencyKey, name: d.name, email: d.email.toLowerCase(), website: d.website || null, noWebsite: !!d.noWebsite, note: d.note || null, plan: d.plan ?? null, billing: d.billing ?? null, setup: d.setup ?? null, utm: d.utm ?? undefined, ip } });
        // mail do zespołu w tej samej transakcji co zapis (outbox), wysyłka później przez /api/cron/zadania
        const rows = [["Imię", d.name], ["E-mail", d.email], ["Strona", d.noWebsite ? "nie ma strony" : d.website ?? ""], ["Wersja", d.plan ?? "-"], ["Płatność", d.billing ?? "-"], ["Wdrożenie", d.setup ?? "-"], ["Wiadomość", d.note ?? ""], ["UTM", d.utm ? Object.entries(d.utm).filter(([, v]) => v).map(([k, v]) => `${k}=${v}`).join(", ") : ""]];
        await enqueue("mail", { to: process.env.LEADS_TO ?? "", subject: `Rezervly: nowe zapytanie od ${d.name}`, replyTo: d.email, html: `<table>${rows.map(([k, v]) => `<tr><td><b>${esc(k)}</b></td><td>${esc(String(v))}</td></tr>`).join("")}</table>` }, tx);
        return l;
      });
    } catch (e) {
      // równoległa powtórka z tym samym kluczem
      const same = await prisma.lead.findUnique({ where: { idemKey: d.idempotencyKey } });
      if (same) return json(req, { id: same.id }, 200);
      throw e;
    }
    return json(req, { id: lead.id }, 201);
  } catch (e) {
    console.error("[leads]", e);
    return json(req, { error: "Nie udało się zapisać. Spróbuj jeszcze raz albo napisz do nas." }, 500);
  }
}
