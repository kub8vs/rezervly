import Link from "next/link";
import { DayList } from "@/components/panel/DayList";
import { TodayBoard } from "@/components/panel/TodayBoard";
import { toVisit } from "@/components/panel/visits";
import { requireUser } from "@/lib/auth";
import { prisma } from "@/lib/db";
import { dayBookings } from "@/lib/panelData";
import { can } from "@/lib/roles";
import { inService } from "@/lib/slots";
import { today } from "@/lib/time";

export default async function Page(props: { searchParams: Promise<{ dzien?: string }> }) {
  const searchParams = await props.searchParams;
  const u = await requireUser("today");
  const b = u.business;
  const tz = b.timezone;
  const staffOnly = u.role === "STAFF";
  const t = today(tz);
  const day = /^\d{4}-\d{2}-\d{2}$/.test(searchParams.dzien ?? "") ? searchParams.dzien! : t;
  const [list, resources, cases] = await Promise.all([
    dayBookings(b.id, tz, day, staffOnly ? u.resourceId ?? "-" : null),
    prisma.resource.findMany({ where: { businessId: b.id, active: true }, orderBy: { sort: "asc" } }),
    can(u.role, "cases") ? prisma.moneyCase.count({ where: { businessId: b.id, status: "OPEN" } }) : 0,
  ]);
  const visits = list.map(toVisit);
  const now = Date.now();
  const setup = u.role !== "OWNER" ? null : !b.setupDone ? { text: "Dokończ ustawienia: godziny, usługi i stanowiska. Około 3 minut.", href: "/panel/start", go: "Ustaw teraz" } : !b.connectedHost ? { text: "Rezerwacje nie są jeszcze podłączone do Twojej strony.", href: "/panel/podlacz", go: "Podłącz" } : null;
  return (
    <>
      {setup && <p className="pn-note">{setup.text} <Link href={setup.href}>{setup.go}</Link></p>}
      {staffOnly || day !== t
        ? <DayList visits={visits} tz={tz} now={now} day={day} readOnly={staffOnly} fold={day === t} empty="Brak rezerwacji tego dnia." />
        : <TodayBoard visits={visits} tz={tz} now={now} day={day} cases={cases} off={resources.filter((r) => inService(r)).map((r) => ({ id: r.id, name: r.name, note: r.serviceNote ?? "" }))} />}
    </>
  );
}
