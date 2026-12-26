import Link from "next/link";
import { requireUser } from "@/lib/auth";
import { prisma } from "@/lib/db";
import { normPhone, prettyPhone } from "@/lib/phone";
import { fmtDay, zl } from "@/lib/time";

export default async function Page(props: { searchParams: Promise<{ q?: string }> }) {
  const searchParams = await props.searchParams;
  const u = await requireUser("customers");
  const b = u.business;
  const q = (searchParams.q ?? "").trim();
  const digits = q.replace(/\D/g, "");
  const list = await prisma.customer.findMany({
    where: { businessId: b.id, ...(q ? { OR: [{ name: { contains: q, mode: "insensitive" } }, ...(digits.length >= 3 ? [{ phone: { contains: digits.length === 9 ? normPhone(digits) : digits } }] : []), { email: { contains: q, mode: "insensitive" } }] } : {}) },
    include: { bookings: { where: { status: { in: ["CONFIRMED", "PAID", "COMPLETED", "NO_SHOW"] } }, select: { start: true, price: true, voucherAmount: true, status: true } } },
    orderBy: { updatedAt: "desc" },
    take: 200,
  });
  const now = new Date();
  return (
    <>
      <h1 className="page">Klienci</h1>
      <p className="lead">Każdy, kto zarezerwował, trafia tu sam. Kliknij, żeby zobaczyć historię i dodać notatkę.</p>
      <form style={{ display: "flex", gap: 8, flexWrap: "wrap", marginBottom: 24 }}>
        <input className="input" name="q" defaultValue={q} placeholder="Szukaj: imię, telefon, e-mail" style={{ maxWidth: 360 }} />
        <button className="btn ghost">Szukaj</button>
      </form>
      {list.length === 0 ? <p className="mute">Nikogo tu jeszcze nie ma.</p> : (
        <div style={{ overflowX: "auto" }}>
          <table className="t">
            <thead><tr><th>Klient</th><th>Wizyty</th><th>Wydał</th><th>Ostatnio</th><th>Następna</th></tr></thead>
            <tbody>
              {list.map((c) => {
                const past = c.bookings.filter((x) => x.start < now);
                const next = c.bookings.filter((x) => x.start >= now).sort((a, z) => +a.start - +z.start)[0];
                const last = past.sort((a, z) => +z.start - +a.start)[0];
                return (
                  <tr key={c.id}>
                    <td><Link href={`/panel/klienci/${c.id}`}><strong>{c.name}</strong></Link><div className="mute" style={{ fontSize: 13 }}>{prettyPhone(c.phone)}{c.email ? ` · ${c.email}` : ""}</div>{c.note && <div style={{ fontSize: 13 }}>„{c.note}”</div>}</td>
                    <td>{past.filter((x) => x.status !== "NO_SHOW").length}{past.some((x) => x.status === "NO_SHOW") && <div className="mute" style={{ fontSize: 13 }}>nieobecności: {past.filter((x) => x.status === "NO_SHOW").length}</div>}</td>
                    <td>{zl(past.reduce((s, x) => s + x.price + x.voucherAmount, 0))}</td>
                    <td>{last ? fmtDay(last.start, b.timezone, { day: "numeric", month: "short", year: "numeric" }) : "–"}</td>
                    <td>{next ? fmtDay(next.start, b.timezone, { day: "numeric", month: "short" }) : "–"}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
    </>
  );
}
