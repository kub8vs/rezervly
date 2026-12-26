import Link from "next/link";
import { PrintButton } from "@/components/PrintButton";
import { requireUser } from "@/lib/auth";
import { prisma } from "@/lib/db";
import { addDays, at, fmtDay, fmtTime, today, zl, cap } from "@/lib/time";

// Lista dnia na papier: jedna kartka A4 na stanowisko (plan awaryjny bez internetu). Recepcja odhacza przyjście w kratce.
export default async function Page(props: { searchParams: Promise<{ dzien?: string }> }) {
  const searchParams = await props.searchParams;
  const u = await requireUser("bookings");
  const b = u.business;
  const tz = b.timezone;
  const day = /^\d{4}-\d{2}-\d{2}$/.test(searchParams.dzien ?? "") ? searchParams.dzien! : today(tz);
  const [resources, list] = await Promise.all([
    prisma.resource.findMany({ where: { businessId: b.id, active: true }, orderBy: { sort: "asc" } }),
    prisma.booking.findMany({ where: { businessId: b.id, status: { in: ["CONFIRMED", "PAID", "COMPLETED", "NO_SHOW"] }, start: { gte: at(day, "00:00", tz), lt: at(addDays(day, 1), "00:00", tz) } }, include: { service: true }, orderBy: { start: "asc" } }),
  ]);
  const title = fmtDay(new Date(day + "T12:00:00Z"), "UTC", { weekday: "long", day: "numeric", month: "long", year: "numeric" });
  return (
    <>
      <div className="no-print" style={{ marginBottom: 24 }}>
        <h1 className="page">Wydruk dnia</h1>
        <p className="lead">Każde stanowisko drukuje się na osobnej kartce. Przydaje się, gdy padnie internet.</p>
        <div className="acts" style={{ alignItems: "center" }}>
          <Link className="btn ghost small" href={`/panel/wydruk?dzien=${addDays(day, -1)}`}>←</Link>
          <strong>{cap(title)}</strong>
          <Link className="btn ghost small" href={`/panel/wydruk?dzien=${addDays(day, 1)}`}>→</Link>
          <PrintButton />
        </div>
      </div>
      {resources.map((r) => {
        const mine = list.filter((x) => x.resourceId === r.id);
        return (
          <section key={r.id} className="sheet box" style={{ marginBottom: 16 }}>
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "baseline", marginBottom: 10 }}>
              <h2 style={{ margin: 0 }}>{r.name}</h2>
              <span className="mute">{b.name} · {cap(title)}</span>
            </div>
            <table className="t">
              <thead><tr><th>Godzina</th><th>Klient</th><th>Kod</th><th>Usługa</th><th>Telefon</th><th>Do zapłaty</th><th>Przyszedł</th></tr></thead>
              <tbody>
                {mine.length === 0 && <tr><td colSpan={7} className="mute">Brak rezerwacji</td></tr>}
                {mine.map((x) => (
                  <tr key={x.id}>
                    <td>{fmtTime(x.start, tz)}–{fmtTime(x.end, tz)}</td>
                    <td>{x.name}{x.groupId ? " (grupa)" : ""}{x.note ? <div className="mute" style={{ fontSize: 12 }}>{x.note}</div> : null}</td>
                    <td style={{ letterSpacing: ".1em", fontWeight: 600 }}>{x.code}</td>
                    <td>{x.service.name}</td>
                    <td>{x.phone}</td>
                    <td>{x.paidAt ? "opłacone" : zl(x.price + x.priceAdjust)}</td>
                    <td><span style={{ display: "inline-block", width: 22, height: 22, border: "1.5px solid currentColor", borderRadius: 4, textAlign: "center", lineHeight: "20px" }}>{x.checkedInAt ? "✓" : ""}</span></td>
                  </tr>
                ))}
              </tbody>
            </table>
            <p className="mute" style={{ fontSize: 12, marginTop: 8 }}>Rezerwacji: {mine.length} · wydrukowano {new Date().toLocaleString("pl-PL", { timeZone: tz })}</p>
          </section>
        );
      })}
    </>
  );
}
