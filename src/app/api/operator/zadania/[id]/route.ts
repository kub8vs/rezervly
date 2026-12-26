import { z } from "zod";
import { prisma } from "@/lib/db";
import { body, handle, ok } from "@/lib/http";
import { operator } from "@/lib/operator";

/** Odhaczenie zadania kontrolnego po starcie (dzień 1, 3, 7, 14, 21, 30). */
export async function PATCH(req: Request, props: { params: Promise<{ id: string }> }) {
  const { id } = await props.params;
  return handle(async () => {
    const u = await operator();
    const d = await body(req, z.object({ done: z.boolean() }));
    await prisma.onboardingTask.update({ where: { id }, data: d.done ? { doneAt: new Date(), doneBy: u.email } : { doneAt: null, doneBy: null } });
    return ok({ id });
  });
}
