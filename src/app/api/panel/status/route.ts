import { handle, ok } from "@/lib/http";
import { staff } from "@/lib/panelApi";

export const dynamic = "force-dynamic";

export function GET() {
  return handle(async () => {
    const u = await staff("settings");
    return ok({ connectedHost: u.business.connectedHost, connectedAt: u.business.connectedAt });
  });
}
