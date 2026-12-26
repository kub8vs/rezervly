import { z } from "zod";
import { prisma } from "@/lib/db";
import { cors } from "@/lib/cors";
import { limitedShared } from "@/lib/http";
import { enqueue } from "@/lib/jobs";
import { countMetric, getConfig, legalReady } from "@/lib/launch";

export const dynamic = "force-dynamic";

// Zgłoszenia ze strony produktu: Founding Partners, lista oczekujących, kontakt. Kontrakt (zgodny wstecz z 26.12):
// 201 {id} po trwałym zapisie · 200 {id} przy powtórce (ten sam idempotencyKey albo ten sam mail i rodzaj w ciągu 10 min)
// 422 {field, error} · 409 {error, mode} gdy tryb nie przyjmuje tego rodzaju · 429 limit · 503 brak zatwierdzonych dokumentów (produkcja).
// Mail do zespołu przez kolejkę zadań (outbox): sukces NIE zależy od maila.
const json = (req: Request, data: unknown, status = 200) => Response.json(data, { status, headers: cors(req) });

const s = (max: number) => z.string().trim().max(max);
const Schema = z.object({
  kind: z.enum(["FOUNDING", "WAITLIST", "CONTACT"]).default("FOUNDING"),
  name: s(80).min(2, "Podaj imię"),
  email: s(120).email("Podaj poprawny e-mail"),
  company: s(120).nullish(),
  phone: s(30).nullish(),
  website: s(200).nullish(),
  noWebsite: z.boolean().optional().default(false),
  industry: s(60).nullish(),
  intake: s(200).nullish(),
  scale: s(60).nullish(),
  problem: s(2000).nullish(),
  desiredDate: s(60).nullish(),
  interviews: z.boolean().optional().default(false),
  waitlistConsent: z.boolean().optional().default(false),
  note: s(2000).nullish(),
  plan: z.enum(["Start", "Plus", "Pro", "Na wymiar"]).nullish(),
  billing: z.enum(["m", "r", "y"]).nullish(),
  setup: z.enum(["rezervly", "opiekun"]).nullish(),
  source: s(60).nullish(),
  utm: z.object({ source: s(100).nullish(), medium: s(100).nullish(), campaign: s(100).nullish(), term: s(100).nullish(), content: s(100).nullish() }).partial().nullish(),
  idempotencyKey: s(80).min(8, "Brak klucza formularza"),
  www: z.string().optional(), // pułapka na boty
});

const esc = (x: string) => x.replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]!);
const LABEL = { FOUNDING: "zgłoszenie Founding Partners", WAITLIST: "zapis na listę oczekujących", CONTACT: "wiadomość z formularza kontaktu" } as const;

export function OPTIONS(req: Request) {
  return new Response(null, { status: 204, headers: cors(req) });
}

export async function POST(req: Request) {
  try {
    if (!legalReady()) return json(req, { error: "Formularz jest jeszcze wyłączony. Napisz do nas bezpośrednio." }, 503);
    const raw = await req.json().catch(() => null);
    if (!raw || typeof raw !== "object") return json(req, { field: null, error: "Nieprawidłowe dane formularza." }, 422);
    const p = Schema.safeParse(raw);
    if (!p.success) { const i = p.error.issues[0]; return json(req, { field: String(i.path[0] ?? ""), error: i.message }, 422); }
    const d = p.data;
    if (d.kind === "FOUNDING" && !d.noWebsite && !d.website) return json(req, { field: "website", error: "Podaj adres strony albo zaznacz, że jej nie masz." }, 422);
    if (d.kind === "WAITLIST" && !d.waitlistConsent) return json(req, { field: "waitlistConsent", error: "Zaznacz zgodę na kontakt, gdy zwolni się miejsce." }, 422);

    const again = await prisma.lead.findUnique({ where: { idemKey: d.idempotencyKey } });
    if (again) return json(req, { id: again.id, kind: again.kind }, 200);
    // tryb sprawdzamy po powtórce: formularz wysłany przed zmianą trybu dostaje swój wynik, nowy dostaje 409
    const cfg = await getConfig();
    if (d.kind === "FOUNDING" && !(cfg.mode === "FOUNDING_PARTNERS" && cfg.formOpen)) return json(req, { error: "Nabór Founding Partners jest zamknięty. Możesz zapisać się na listę oczekujących: Twoje dane zostaną w formularzu.", mode: cfg.mode }, 409);
    const email = d.email.toLowerCase();
    const recent = await prisma.lead.findFirst({ where: { email, kind: d.kind, createdAt: { gt: new Date(Date.now() - 10 * 60e3) } }, orderBy: { createdAt: "desc" } });
    if (recent) return json(req, { id: recent.id, kind: recent.kind }, 200);
    if (d.www) return json(req, { id: "ok", kind: d.kind }, 201); // bot: udajemy sukces, nic nie zapisujemy
    if (await limitedShared(req, "lead", 5, 10 * 60e3)) return json(req, { error: "Za dużo zgłoszeń. Spróbuj za kilka minut." }, 429);

    const ip = req.headers.get("x-forwarded-for")?.split(",")[0]?.trim() ?? null;
    let lead;
    try {
      lead = await prisma.$transaction(async (tx) => {
        const l = await tx.lead.create({ data: {
          idemKey: d.idempotencyKey, kind: d.kind, name: d.name, email, company: d.company || null, phone: d.phone || null, website: d.website || null, noWebsite: !!d.noWebsite,
          industry: d.industry || null, intake: d.intake || null, scale: d.scale || null, problem: d.problem || null, desiredDate: d.desiredDate || null, interviews: !!d.interviews,
          waitlistConsent: !!d.waitlistConsent, note: d.note || null, plan: d.plan ?? null, billing: d.billing ?? null, setup: d.setup ?? null, source: d.source || null, utm: d.utm ?? undefined, ip,
          status: d.kind === "WAITLIST" ? "WAITLIST" : "NEW",
        } });
        await tx.leadEvent.create({ data: { leadId: l.id, actor: "formularz", action: "Zgłoszenie", details: LABEL[d.kind] } });
        const rows: [string, string][] = [["Rodzaj", LABEL[d.kind]], ["Imię", d.name], ["Firma", d.company ?? ""], ["E-mail", d.email], ["Telefon", d.phone ?? ""], ["Strona", d.noWebsite ? "nie ma strony" : d.website ?? ""], ["Branża", d.industry ?? ""], ["Zapisy dziś", d.intake ?? ""], ["Skala", d.scale ?? ""], ["Problem", d.problem ?? ""], ["Termin", d.desiredDate ?? ""], ["Rozmowy po wdrożeniu", d.interviews ? "tak" : "nie"], ["Wiadomość", d.note ?? ""], ["Źródło", d.source ?? ""]];
        await enqueue("mail", { to: process.env.LEADS_TO ?? "", subject: `Rezervly: ${LABEL[d.kind]} od ${d.company || d.name}`, replyTo: d.email, html: `<table>${rows.filter(([, v]) => v).map(([k, v]) => `<tr><td><b>${esc(k)}</b></td><td>${esc(String(v))}</td></tr>`).join("")}</table>` }, tx);
        return l;
      });
    } catch (e) {
      const same = await prisma.lead.findUnique({ where: { idemKey: d.idempotencyKey } });
      if (same) return json(req, { id: same.id, kind: same.kind }, 200);
      throw e;
    }
    await countMetric("form_submit").catch(() => {});
    return json(req, { id: lead.id, kind: lead.kind }, 201);
  } catch (e) {
    console.error("[leads]", e);
    return json(req, { error: "Nie udało się zapisać. Spróbuj jeszcze raz albo napisz do nas." }, 500);
  }
}
