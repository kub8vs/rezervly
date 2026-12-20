import { prisma } from "./db";

export async function audit(businessId: string, actor: string, action: string, details?: string, bookingId?: string) {
  await prisma.auditLog.create({ data: { businessId, actor, action, details: details?.slice(0, 500), bookingId } }).catch(() => {});
}
