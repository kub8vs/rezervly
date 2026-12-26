import Link from "next/link";
import { ActionButton } from "@/components/ActionButton";
import { requireUser } from "@/lib/auth";
import { prisma } from "@/lib/db";
import { invoicePdfUrl, invoicesLive } from "@/lib/invoices";
import { fmtDay, zl } from "@/lib/time";

type Buyer = { company?: string; nip?: string };

export default async function Page() {
  const u = await requireUser("finance");
  const b = u.business;
  const [bookings, vouchers] = await Promise.all([
    prisma.booking.findMany({ where: { businessId: b.id, OR: [{ invoiceNumber: { not: null } }, { invoiceError: { not: null } }, { invoiceBuyer: { not: { equals: null } } }] }, orderBy: { start: "desc" }, take: 300 }),
    prisma.voucher.findMany({ where: { businessId: b.id, OR: [{ invoiceNumber: { not: null } }, { invoiceError: { not: null } }, { invoiceBuyer: { not: { equals: null } } }] }, orderBy: { createdAt: "desc" }, take: 100 }),
  ]);
  // Grupa = jedna faktura: pokazujemy pierwszą rezerwację z grupy.
  const seen = new Set<string>();
  const rows = [
    ...bookings.filter((x) => { const k = x.groupId ?? x.id; if (seen.has(k)) return false; seen.add(k); return true; }).map((x) => ({
      kind: "booking" as const, id: x.id, date: x.paidAt ?? x.start, what: `Rezerwacja ${x.groupId ?? x.code}`, href: `/panel/rezerwacje/${x.id}`, buyer: (x.invoiceBuyer ?? {}) as Buyer,
      gross: bookings.filter((y) => (y.groupId ?? y.id) === (x.groupId ?? x.id)).reduce((s, y) => s + y.price + y.priceAdjust, 0),
      number: x.invoiceNumber, token: x.invoiceToken, error: x.invoiceError, paid: !!x.paidAt || x.status === "COMPLETED",
    })),
    ...vouchers.map((v) => ({ kind: "voucher" as const, id: v.id, date: v.paidAt ?? v.createdAt, what: `Bon ${v.code}`, href: "/panel/bony", buyer: (v.invoiceBuyer ?? {}) as Buyer, gross: v.price, number: v.invoiceNumber, token: v.invoiceToken, error: v.invoiceError, paid: !!v.paidAt })),
  ].sort((a, c) => c.date.getTime() - a.date.getTime());
  const live = invoicesLive(b);
  const waiting = rows.filter((r) => !r.number);
  return (
    <>
      <p className="eyebrow">Faktury</p>
      <h1 className="page">Faktury VAT</h1>
      <p className="lead">Klient zaznacza „Chcę fakturę” przy rezerwacji albo bonie i wpisuje NIP. Po zapłacie system sam wystawia fakturę w Fakturowni Twojej firmy i wysyła ją klientowi.</p>
      {!live && <div className="box" style={{ margin: "16px 0" }}><b>Fakturownia nie jest podłączona.</b> <span className="mute">Wpisz domenę i klucz API w <Link href="/panel/ustawienia#faktury">Ustawienia → Płatności i faktury</Link>. Do tego czasu dane do faktur zbieramy, a wystawisz je jednym kliknięciem.</span></div>}
      <div className="kpi" style={{ margin: "16px 0 24px" }}>
        <div><b>{rows.filter((r) => r.number).length}</b><span>wystawione</span></div>
        <div><b>{waiting.filter((r) => r.paid).length}</b><span>czekają na wystawienie</span></div>
        <div><b>{waiting.filter((r) => !r.paid).length}</b><span>czekają na zapłatę</span></div>
        <div><b>{zl(rows.filter((r) => r.number).reduce((s, r) => s + r.gross, 0))}</b><span>wartość wystawionych</span></div>
      </div>
      {rows.length === 0 ? <p className="mute">Jeszcze nikt nie prosił o fakturę.</p> : (
        <table className="t"><thead><tr><th>Data</th><th>Za co</th><th>Firma</th><th>Kwota</th><th>Faktura</th></tr></thead><tbody>
          {rows.map((r) => (
            <tr key={r.kind + r.id}>
              <td className="mute" style={{ whiteSpace: "nowrap" }}>{fmtDay(r.date, b.timezone, { day: "numeric", month: "short" })}</td>
              <td><Link href={r.href}>{r.what}</Link></td>
              <td>{r.buyer.company ?? "—"}<div className="mute" style={{ fontSize: 12 }}>{r.buyer.nip ? `NIP ${r.buyer.nip}` : ""}</div></td>
              <td>{zl(r.gross)}</td>
              <td>
                {r.number ? (r.token && live ? <a href={invoicePdfUrl(b, r.token)} target="_blank" rel="noreferrer"><b>{r.number}</b> (PDF)</a> : <b>{r.number}</b>)
                  : !r.paid ? <span className="mute">po zapłacie</span>
                  : <ActionButton small url="/api/panel/faktury" data={{ kind: r.kind, id: r.id }} label={r.error ? "Ponów" : "Wystaw"} />}
                {r.error && !r.number && <div className="err" style={{ fontSize: 12, maxWidth: 260 }}>{r.error}</div>}
              </td>
            </tr>
          ))}
        </tbody></table>
      )}
    </>
  );
}
