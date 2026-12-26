import { z } from "zod";
import { body, handle, ok } from "@/lib/http";
import { operator } from "@/lib/operator";
import { createOffer, Version } from "@/lib/orders";

const Schema = z.object({
  company: z.string().trim().min(2).max(80), contact: z.string().trim().min(2).max(80), email: z.string().trim().email().max(120),
  phone: z.string().trim().max(30).nullish(), website: z.string().trim().max(200).nullish(), industry: z.string().max(30).optional(),
  versions: z.array(Version).min(1).max(5), note: z.string().max(2000).nullish(), days: z.number().int().min(1).max(60).default(14), leadId: z.string().nullish(),
  program: z.enum(["FOUNDING"]).nullish(),
});

export function POST(req: Request) {
  return handle(async () => {
    const u = await operator();
    const o = await createOffer(await body(req, Schema), u.email);
    return ok({ id: o.id, token: o.token, url: `/oferta/${o.token}` });
  });
}
