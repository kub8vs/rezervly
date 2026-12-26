import Link from "next/link";
import type { ReactNode } from "react";
import { VisitRow } from "@/components/panel/VisitRow";
import { parties, toVisit, type Party } from "@/components/panel/visits";
import { requireUser } from "@/lib/auth";
import { prisma } from "@/lib/db";
import { cap, fmtDay, zoned } from "@/lib/time";

export default async function Page(props: { searchParams: Promise<{ q?: string; widok?: string }> }) {
  const searchParams = await props.searchParams;
  const u = await requireUser("bookings");
  const b = u.business;
  const past = searchParams.widok === "minione";
  const q = (searchParams.q ?? "").trim();
  const list = await prisma.booking.findMany({
    where: {
      businessId: b.id,
      status: { not: "EXPIRED" },
      ...(past ? { start: { lt: new Date() } } : { start: { gte: new Date(Date.now() - 3 * 3600e3) } }),
      ...(q ? { OR: [{ name: { contains: q, mode: "insensitive" } }, { phone: { contains: q } }, { code: { contains: q.toUpperCase() } }] } : {}),
    },
    include: { service: true, resource: true },
    orderBy: { start: past ? "desc" : "asc" },
    take: 200,
  });
  const now = Date.now();
  const days = new Map<string, Party[]>();
  for (const p of parties(list.map(toVisit))) { const k = zoned(new Date(p.start), b.timezone).dateStr; days.set(k, [...(days.get(k) ?? []), p]); }
  const tab = (on: boolean, href: string, text: ReactNode) => <Link className={`chip ${on ? "on" : ""}`} href={href + (q ? `${href.includes("?") ? "&" : "?"}q=${encodeURIComponent(q)}` : "")}>{text}</Link>;
  return (
    <div className="pn-narrow">
      <div className="chips">{tab(!past, "/panel/rezerwacje", "Nadchodzące")}{tab(past, "/panel/rezerwacje?widok=minione", "Minione")}{q && <Link className="chip" href={past ? "/panel/rezerwacje?widok=minione" : "/panel/rezerwacje"}>Szukasz: „{q}” · wyczyść</Link>}</div>
      {days.size === 0 && <p className="mute dl-empty">{q ? `Brak rezerwacji dla „${q}”. Sprawdź też ${past ? "nadchodzące" : "minione"}.` : "Nic tu jeszcze nie ma."}</p>}
      {[...days].map(([d, l]) => (
        <section key={d} className="rl"><h2>{cap(fmtDay(new Date(d + "T12:00:00Z"), "UTC"))}</h2><ul>{l.map((p) => <li key={p.id + p.status}><VisitRow p={p} tz={b.timezone} now={now} /></li>)}</ul></section>
      ))}
      {list.length === 200 && <p className="mute">Pokazujemy 200 rezerwacji. Starsze i dalsze znajdziesz wyszukiwarką u góry.</p>}
    </div>
  );
}
