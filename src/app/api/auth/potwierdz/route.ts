import { NextResponse } from "next/server";
import { useToken } from "@/lib/account";
import { prisma } from "@/lib/db";
import { appUrl } from "@/lib/notify";

export const dynamic = "force-dynamic";

/** Link z maila: potwierdza adres e-mail i wraca do panelu. */
export async function GET(req: Request) {
  const t = new URL(req.url).searchParams.get("t") ?? "";
  const u = t ? await useToken(t, "VERIFY") : null;
  if (u) await prisma.user.update({ where: { id: u.id }, data: { emailVerifiedAt: new Date() } });
  return NextResponse.redirect(`${appUrl()}/logowanie?${u ? "potwierdzono=1" : "link=zly"}`);
}
