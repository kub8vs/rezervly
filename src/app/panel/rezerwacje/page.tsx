import Link from "next/link";
import { BookingActions } from "@/components/BookingActions";
import { requireUser } from "@/lib/auth";
import { STATUS_LABEL } from "@/lib/report";
import { can } from "@/lib/roles";
import { prisma } from "@/lib/db";
import { fmtDay, fmtTime, zl } from "@/lib/time";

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
  const now = new Date();
  return (
    <>
      <h1 className="page" style={{ marginBottom: 20 }}>Rezerwacje <em>{past ? "minione" : "nadchodzące"}</em></h1>
      <form style={{ display: "flex", gap: 8, flexWrap: "wrap", marginBottom: 24 }}>
        {past && <input type="hidden" name="widok" value="minione" />}
        <input className="input" name="q" defaultValue={q} placeholder="Szukaj: nazwisko, telefon albo kod" style={{ maxWidth: 360 }} />
        <button className="btn ghost">Szukaj</button>
        <Link className="btn ghost" href={past ? "/panel/rezerwacje" : "/panel/rezerwacje?widok=minione"}>{past ? "Pokaż nadchodzące" : "Pokaż minione"}</Link>
      </form>
      {list.length === 0 ? <p className="mute">Nic tu jeszcze nie ma.</p> : (
        <div style={{ overflowX: "auto" }}>
          <table className="t">
            <thead><tr><th>Kiedy</th><th>Klient</th><th>Usługa</th><th>{b.resourceLabel}</th><th>Kod</th><th></th></tr></thead>
            <tbody>
              {list.map((x) => (
                <tr key={x.id} className={`st-${x.status}`}>
                  <td><strong>{fmtTime(x.start, b.timezone)}</strong><div className="mute" style={{ fontSize: 13 }}>{fmtDay(x.start, b.timezone, { weekday: "short", day: "numeric", month: "short" })}</div></td>
                  <td><Link href={`/panel/rezerwacje/${x.id}`}><strong>{x.name}</strong></Link> <span className="mute" style={{ fontSize: 13 }}>{x.code}</span><div><a href={`tel:${x.phone.replace(/\s/g, "")}`}>{x.phone}</a></div></td>
                  <td>{x.service.name}<div className="mute" style={{ fontSize: 13 }}>{x.status === "PAID" ? `opłacone ${zl(x.price)}` : x.price ? zl(x.price) : "0 zł"}{x.status !== "CONFIRMED" ? ` · ${STATUS_LABEL[x.status]?.toLowerCase() ?? ""}` : ""}</div></td>
                  <td>{x.resource.name}</td>
                  <td style={{ letterSpacing: ".08em" }}>{x.code}</td>
                  <td style={{ textAlign: "right" }}><BookingActions id={x.id} status={x.status} past={x.start < now} paid={x.status === "PAID" ? x.price : 0} canRefund={can(u.role, "refunds")} /></td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </>
  );
}
