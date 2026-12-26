import type { Business } from "@prisma/client";
import { prisma } from "../db";
import { answer, type Lang, type Msg, type Reply } from "./answer";
import { askModel, modelConfig } from "./model";
import { context } from "./sources";

export type { Lang, Msg, Reply } from "./answer";
export type { Proposal } from "./sources";

/** Plany z uprawnieniem booking_assistant. Samo uprawnienie nie wystarcza: firma musi jeszcze włączyć asystenta. */
const PLANS_WITH_ASSISTANT = ["PRO"];
export const canUseAssistant = (b: Pick<Business, "plan" | "demo">) => b.demo || PLANS_WITH_ASSISTANT.includes(b.plan.toUpperCase());
export const assistantEnabled = (b: Pick<Business, "plan" | "demo" | "assistantOn">) => b.assistantOn && canUseAssistant(b);

/** Dzienny limit pytań do modelu na firmę. Po nim odpowiada tryb bez modelu, więc rozmowa działa dalej. */
const MODEL_PER_DAY = 300;
async function underBudget(businessId: string) {
  const window = new Date(new Date().toISOString().slice(0, 10));
  try {
    const rows = await prisma.$queryRaw<{ count: number }[]>`
      INSERT INTO "RateHit" ("key", "window", "count") VALUES (${`asystent-model:${businessId}`}, ${window}, 1)
      ON CONFLICT ("key", "window") DO UPDATE SET "count" = "RateHit"."count" + 1 RETURNING "count"`;
    return Number(rows[0]?.count ?? Infinity) <= MODEL_PER_DAY;
  } catch { return false; }
}

export type Mode = "ai" | "pomoc";
export async function respond(b: Business, history: Msg[], lang: Lang, signal?: AbortSignal): Promise<Reply & { mode: Mode }> {
  const c = await context(b);
  if (modelConfig() && (await underBudget(b.id))) {
    const r = await askModel(c, history, lang, signal);
    if (r) return { ...r, mode: "ai" };
  }
  return { ...(await answer(c, history, lang)), mode: "pomoc" };
}
