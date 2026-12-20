import { TeamAdd, TeamRow } from "@/components/Team";
import { requireUser } from "@/lib/auth";
import { prisma } from "@/lib/db";
import { ROLE_HINT, ROLE_LABEL, ROLES } from "@/lib/roles";

export default async function Page() {
  const u = await requireUser("team");
  const [users, resources, log] = await Promise.all([
    prisma.user.findMany({ where: { businessId: u.businessId }, orderBy: [{ active: "desc" }, { createdAt: "asc" }] }),
    prisma.resource.findMany({ where: { businessId: u.businessId, active: true }, orderBy: { sort: "asc" }, select: { id: true, name: true } }),
    prisma.auditLog.findMany({ where: { businessId: u.businessId }, orderBy: { createdAt: "desc" }, take: 30 }),
  ]);
  return (
    <div style={{ maxWidth: 900 }}>
      <h1 className="page">Zespół</h1>
      <p className="lead">Każdy loguje się swoim e-mailem i widzi tylko to, czego potrzebuje.</p>
      <div className="rows" style={{ marginBottom: 32 }}>
        {ROLES.map((r) => <div className="row" key={r}><strong style={{ width: 130 }}>{ROLE_LABEL[r]}</strong><span className="grow mute">{ROLE_HINT[r]}</span></div>)}
      </div>
      <div className="rows">
        {users.map((x) => <TeamRow key={x.id} me={x.id === u.id} user={{ id: x.id, email: x.email, name: x.name, role: x.role, resourceId: x.resourceId, active: x.active }} resources={resources} />)}
      </div>
      <div className="sec"><TeamAdd resources={resources} /></div>
      <section className="sec">
        <h2>Historia zmian</h2>
        <p className="mute">Kto, co i kiedy zrobił w panelu.</p>
        <table className="t" style={{ marginTop: 12 }}>
          <tbody>
            {log.map((l) => (
              <tr key={l.id}><td className="mute" style={{ whiteSpace: "nowrap" }}>{new Intl.DateTimeFormat("pl-PL", { timeZone: u.business.timezone, day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" }).format(l.createdAt)}</td><td>{l.actor}</td><td><strong>{l.action}</strong> {l.details}</td></tr>
            ))}
          </tbody>
        </table>
      </section>
    </div>
  );
}
