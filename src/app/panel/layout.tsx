import type { Viewport } from "next";
import { cookies } from "next/headers";
import { DemoBar } from "@/components/DemoBar";
import { navFor } from "@/components/panel/nav";
import { Shell } from "@/components/panel/Shell";
import { requireUser } from "@/lib/auth";
import { prisma } from "@/lib/db";
import { can, ROLE_LABEL, type Role } from "@/lib/roles";
import { inService } from "@/lib/slots";
import { today } from "@/lib/time";
import "./panel.css";

export const dynamic = "force-dynamic";
// klawiatura ekranowa zmniejsza okno (przyciski na dole zostają widoczne), powiększanie palcami zostaje włączone
export const viewport: Viewport = { themeColor: "#ffffff", width: "device-width", initialScale: 1, viewportFit: "cover", interactiveWidget: "resizes-content" };

export default async function PanelLayout({ children }: { children: React.ReactNode }) {
  const u = await requireUser();
  const b = u.business;
  const book = can(u.role, "book");
  const [services, resources, cases, jar] = await Promise.all([
    book ? prisma.service.findMany({ where: { businessId: b.id, active: true }, orderBy: { sort: "asc" }, select: { id: true, name: true, durationMin: true } }) : [],
    book ? prisma.resource.findMany({ where: { businessId: b.id, active: true }, orderBy: { sort: "asc" } }) : [],
    can(u.role, "cases") ? prisma.moneyCase.count({ where: { businessId: b.id, status: "OPEN" } }) : 0,
    cookies(),
  ]);
  return (
    <Shell
      nav={navFor(u.role)} business={b.name} person={u.name || u.email} role={ROLE_LABEL[u.role as Role] ?? u.role} today={today(b.timezone)} cases={cases}
      collapsed={jar.get("rz_menu")?.value === "waskie"} canBook={book} canSearch={can(u.role, "bookings")}
      setup={can(u.role, "bookings") ? { services, resources: resources.map((r) => ({ id: r.id, name: r.name, off: inService(r) })), label: b.resourceLabel, tz: b.timezone } : null}
      top={u.demo ? <DemoBar /> : null /* tylko sesja demo bez hasła; wysokość paska w zmiennej --demo-h */}
    >
      {children}
    </Shell>
  );
}
