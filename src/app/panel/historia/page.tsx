import Link from "next/link";
import { requireUser } from "@/lib/auth";
import { prisma } from "@/lib/db";
import { fmtDay, fmtTime, cap } from "@/lib/time";

const ST: Record<string, string> = { SENT: "wysłane", DEV: "tryb testowy (nie wysłano)", FAILED: "błąd" };

export default async function Page(
  props: { searchParams: Promise<{ tab?: string; kto?: string; co?: string; q?: string }> }
) {
  const searchParams = await props.searchParams;
  const u = await requireUser("history");
  const b = u.business;
  const tab = searchParams.tab === "powiadomienia" ? "powiadomienia" : "zmiany";
  const q = (searchParams.q ?? "").trim();
  const [actors, actions] = await Promise.all([
    prisma.auditLog.findMany({ where: { businessId: b.id }, distinct: ["actor"], select: { actor: true }, take: 50 }),
    prisma.auditLog.findMany({ where: { businessId: b.id }, distinct: ["action"], select: { action: true }, take: 80 }),
  ]);
  const audit = tab === "zmiany" ? await prisma.auditLog.findMany({
    where: { businessId: b.id, ...(searchParams.kto ? { actor: searchParams.kto } : {}), ...(searchParams.co ? { action: searchParams.co } : {}), ...(q ? { details: { contains: q, mode: "insensitive" as const } } : {}) },
    orderBy: { createdAt: "desc" }, take: 300,
  }) : [];
  const notes = tab === "powiadomienia" ? await prisma.notificationLog.findMany({
    where: { businessId: b.id, ...(q ? { OR: [{ to: { contains: q } }, { body: { contains: q, mode: "insensitive" as const } }] } : {}) },
    orderBy: { createdAt: "desc" }, take: 300,
  }) : [];
  let lastDay = "";
  const dayHead = (d: Date) => { const s = fmtDay(d, b.timezone); if (s === lastDay) return null; lastDay = s; return s; };
  return (
    <>
      <p className="eyebrow">Historia</p>
      <h1 className="page">Kto, co i kiedy</h1>
      <p className="lead">Każda zmiana w panelu i każdy SMS albo mail do klienta jest tu zapisany. Nic nie da się po cichu usunąć.</p>
      <div className="chips" style={{ margin: "16px 0" }}>
        <Link className={`chip ${tab === "zmiany" ? "on" : ""}`} href="/panel/historia">Zmiany w panelu</Link>
        <Link className={`chip ${tab === "powiadomienia" ? "on" : ""}`} href="/panel/historia?tab=powiadomienia">SMS-y i maile</Link>
      </div>
      <form style={{ display: "flex", gap: 8, flexWrap: "wrap", marginBottom: 20 }}>
        {tab === "powiadomienia" && <input type="hidden" name="tab" value="powiadomienia" />}
        <input className="input" name="q" placeholder="Szukaj: kod, telefon, nazwisko" defaultValue={q} style={{ maxWidth: 280 }} />
        {tab === "zmiany" && <>
          <select className="input" name="kto" defaultValue={searchParams.kto ?? ""} style={{ maxWidth: 220 }}><option value="">Wszyscy</option>{actors.map((a) => <option key={a.actor}>{a.actor}</option>)}</select>
          <select className="input" name="co" defaultValue={searchParams.co ?? ""} style={{ maxWidth: 220 }}><option value="">Wszystkie zmiany</option>{actions.map((a) => <option key={a.action}>{a.action}</option>)}</select>
        </>}
        <button className="btn ghost small">Filtruj</button>
      </form>
      {tab === "zmiany" ? (audit.length === 0 ? <p className="mute">Brak wpisów.</p> : (
        <table className="t"><tbody>{audit.map((a) => { const h = dayHead(a.createdAt); return [
          h && <tr key={a.id + "h"}><td colSpan={4} style={{ paddingTop: 20, fontWeight: 600 }}>{cap(h)}</td></tr>,
          <tr key={a.id}><td className="mute" style={{ width: 60 }}>{fmtTime(a.createdAt, b.timezone)}</td><td><b>{a.action}</b></td><td>{a.bookingId ? <Link href={`/panel/rezerwacje/${a.bookingId}`}>{a.details}</Link> : a.details}</td><td className="mute" style={{ fontSize: 13 }}>{a.actor}</td></tr>,
        ]; })}</tbody></table>
      )) : (notes.length === 0 ? <p className="mute">Brak wysłanych powiadomień.</p> : (
        <table className="t"><tbody>{notes.map((n) => { const h = dayHead(n.createdAt); return [
          h && <tr key={n.id + "h"}><td colSpan={4} style={{ paddingTop: 20, fontWeight: 600 }}>{cap(h)}</td></tr>,
          <tr key={n.id}><td className="mute" style={{ width: 60 }}>{fmtTime(n.createdAt, b.timezone)}</td><td>{n.channel === "SMS" ? "SMS" : "Mail"} do {n.to}</td>
            <td>{n.subject && <b>{n.subject}</b>}<div className="mute" style={{ fontSize: 13, maxWidth: 480, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{n.body.replace(/<[^>]+>/g, " ").slice(0, 200)}</div>{n.bookingId && <Link style={{ fontSize: 13 }} href={`/panel/rezerwacje/${n.bookingId}`}>rezerwacja →</Link>}</td>
            <td style={{ fontSize: 13, color: n.status === "FAILED" ? "var(--bad)" : n.status === "SENT" ? "var(--ok)" : "var(--mute)" }}>{ST[n.status] ?? n.status}{n.error ? `: ${n.error}` : ""}</td></tr>,
        ]; })}</tbody></table>
      ))}
    </>
  );
}
