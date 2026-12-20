import { CodeForm, CodeToggle } from "@/components/Codes";
import { requireUser } from "@/lib/auth";
import { prisma } from "@/lib/db";
import { zl } from "@/lib/time";

export default async function Page() {
  const u = await requireUser("codes");
  const list = await prisma.discountCode.findMany({ where: { businessId: u.businessId }, orderBy: [{ active: "desc" }, { createdAt: "desc" }] });
  const d = (x: Date | null) => (x ? x.toISOString().slice(0, 10) : "");
  return (
    <div style={{ maxWidth: 900 }}>
      <h1 className="page">Kody rabatowe</h1>
      <p className="lead">Klient wpisuje kod przy rezerwacji i od razu widzi niższą cenę. Kod „tylko panel” działa przy rezerwacjach przez telefon i na miejscu.</p>
      <CodeForm />
      <section className="sec">
        <h2>Twoje kody</h2>
        {list.length === 0 ? <p className="mute">Brak kodów.</p> : (
          <table className="t" style={{ marginTop: 12 }}>
            <thead><tr><th>Kod</th><th>Rabat</th><th>Użycia</th><th>Ważny</th><th></th></tr></thead>
            <tbody>
              {list.map((c) => (
                <tr key={c.id} style={{ opacity: c.active ? 1 : 0.45 }}>
                  <td><strong style={{ letterSpacing: ".06em" }}>{c.code}</strong>{c.panelOnly && <div className="mute" style={{ fontSize: 13 }}>tylko panel</div>}</td>
                  <td>{c.percent ? `−${c.percent}%` : `−${zl(c.amountOff ?? 0)}`}</td>
                  <td>{c.uses}{c.maxUses ? ` / ${c.maxUses}` : ""}</td>
                  <td className="mute">{c.validFrom || c.validTo ? `${d(c.validFrom) || "…"} – ${d(c.validTo) || "…"}` : "bez limitu"}</td>
                  <td style={{ textAlign: "right" }}><CodeToggle id={c.id} active={c.active} /></td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </section>
    </div>
  );
}
