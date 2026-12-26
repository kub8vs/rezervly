import { CaseClose } from "@/components/CaseClose";
import { requireUser } from "@/lib/auth";
import { prisma } from "@/lib/db";
import { CASE_LABEL } from "@/lib/money";
import { can } from "@/lib/roles";
import { fmtLong, zl } from "@/lib/time";

export default async function Page() {
  const u = await requireUser("cases");
  const b = u.business;
  const [open, closed] = await Promise.all([
    prisma.moneyCase.findMany({ where: { businessId: b.id, status: "OPEN" }, orderBy: { createdAt: "asc" } }),
    prisma.moneyCase.findMany({ where: { businessId: b.id, status: { not: "OPEN" } }, orderBy: { resolvedAt: "desc" }, take: 30 }),
  ]);
  const codes = new Map((await prisma.booking.findMany({ where: { id: { in: [...open, ...closed].map((c) => c.bookingId!).filter(Boolean) } }, select: { id: true, code: true, name: true } })).map((x) => [x.id, x]));
  return (
    <div className="stack">
      <h1>Sprawy do zamknięcia</h1>
      <p className="mute">Tu trafia wszystko, przy czym trzeba oddać albo dopłacić pieniądze. System sam nie oddaje gotówki: zapisuje sprawę, a Ty potwierdzasz, co zrobiłeś.</p>
      {open.length === 0 && <div className="box">Nic nie czeka.</div>}
      {open.map((c) => {
        const bk = c.bookingId ? codes.get(c.bookingId) : null;
        const mine = c.kind === "CASH_REFUND" ? can(u.role, "cashOut") : can(u.role, "refunds");
        return (
          <div key={c.id} className="box stack" style={{ gap: 8 }}>
            <div className="row" style={{ justifyContent: "space-between" }}>
              <strong>{CASE_LABEL[c.kind] ?? c.kind}</strong>
              <strong>{zl(c.amount)}</strong>
            </div>
            <div>{c.reason}</div>
            <div className="mute" style={{ fontSize: 13 }}>{bk ? `Rezerwacja ${bk.code}, ${bk.name} · ` : ""}zgłoszone {fmtLong(c.createdAt, b.timezone)} przez {c.createdBy === "system" ? "system" : c.createdBy}</div>
            {mine ? <CaseClose id={c.id} amount={c.amount} cash={c.kind === "CASH_REFUND"} /> : <div className="mute">Tę sprawę zamyka szef.</div>}
          </div>
        );
      })}
      {closed.length > 0 && (
        <>
          <h2>Zamknięte</h2>
          <table className="t"><thead><tr><th>Kiedy</th><th>Sprawa</th><th>Kto</th><th>Co zrobił</th></tr></thead><tbody>
            {closed.map((c) => <tr key={c.id}><td>{c.resolvedAt ? fmtLong(c.resolvedAt, b.timezone) : ""}</td><td>{CASE_LABEL[c.kind] ?? c.kind}</td><td>{c.resolvedBy}</td><td>{c.status === "DONE" ? "" : "Bez zwrotu: "}{c.resolution}</td></tr>)}
          </tbody></table>
        </>
      )}
    </div>
  );
}
