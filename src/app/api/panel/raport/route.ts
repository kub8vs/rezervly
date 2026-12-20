import { currentUser } from "@/lib/auth";
import { monthRange, reportXlsx } from "@/lib/report";
import { can } from "@/lib/roles";

export const dynamic = "force-dynamic";

/** Raport miesięczny do Excela: /api/panel/raport?miesiac=2027-01 */
export async function GET(req: Request) {
  const u = await currentUser();
  if (!u || !can(u.role, "reports")) return new Response("Brak dostępu", { status: 403 });
  const m = new URL(req.url).searchParams.get("miesiac") ?? "";
  if (!/^\d{4}-\d{2}$/.test(m)) return new Response("Zły miesiąc", { status: 400 });
  const buf = await reportXlsx(u.business, monthRange(m));
  return new Response(buf, {
    headers: {
      "Content-Type": "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
      "Content-Disposition": `attachment; filename="raport-${u.business.slug}-${m}.xlsx"`,
    },
  });
}
