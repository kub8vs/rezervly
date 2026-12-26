import { z } from "zod";
import { body, handle, ok } from "@/lib/http";
import { MODES, updateConfig } from "@/lib/launch";
import { operator } from "@/lib/operator";

const Schema = z.object({
  mode: z.enum(MODES).optional(),
  seatsTotal: z.number().int().min(0).max(50).optional(),
  holdHours: z.number().int().min(1).max(24 * 14).optional(),
  formOpen: z.boolean().optional(),
  terms: z.object({ approved: z.boolean(), items: z.array(z.string().trim().min(2).max(160)).max(12) }).optional(),
});

/** Zmiana trybu premiery i programu: tylko operator, każda zmiana w historii (LaunchChange). */
export function PATCH(req: Request) {
  return handle(async () => {
    const u = await operator();
    const c = await updateConfig(u.email, await body(req, Schema));
    return ok({ mode: c.mode, seatsTotal: c.seatsTotal, formOpen: c.formOpen });
  });
}
