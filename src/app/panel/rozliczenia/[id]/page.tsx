import { notFound } from "next/navigation";
import { PrintButton } from "@/components/PrintButton";
import { requireUser } from "@/lib/auth";
import { prisma } from "@/lib/db";
import { METHOD_LABEL, moneyIn, type Totals } from "@/lib/finance";
import { fmtDay, fmtLong, zl } from "@/lib/time";

export default async function Page(props: { params: Promise<{ id: string }> }) {
  const params = await props.params;
  const u = await requireUser("finance");
  const b = u.business;
  const s = await prisma.settlement.findFirst({ where: { id: params.id, businessId: b.id } });
  if (!s) notFound();
  const t = s.totals as Totals;
  const { items } = await moneyIn(b, s.from, s.to);
  const Row = ({ l, v, strong }: { l: string; v: number; strong?: boolean }) => <tr><td>{l}</td><td style={{ textAlign: "right", fontWeight: strong ? 600 : 400 }}>{zl(v)}</td></tr>;
  return (
    <div className="sheet" style={{ maxWidth: 820 }}>
      <div className="no-print" style={{ marginBottom: 16 }}><PrintButton label="Drukuj / zapisz PDF" /></div>
      <p className="eyebrow">{b.name}{b.address ? ` · ${b.address}` : ""}</p>
      <h1 className="page">Rozliczenie {s.number}</h1>
      <p className="lead">Okres: {fmtLong(s.from, b.timezone)} – {fmtLong(s.to, b.timezone)} · {s.auto ? "zamknięte automatycznie" : `zamknął ${s.createdBy}`}</p>
      <section className="sec"><table className="t"><tbody>
        <Row l={`Rezerwacje (${t.bookingsCount})`} v={t.bookings} />
        <Row l="Korekty ceny przy recepcji" v={t.adjust} />
        <Row l="Bony podarunkowe" v={t.vouchers} />
        <Row l="Sprzedaż na miejscu" v={t.sales} />
        <Row l="Zwroty" v={-t.refunds} />
        <Row l="Razem brutto" v={t.total} strong />
        <Row l={`Netto (VAT ${b.vatRate}%)`} v={t.net} />
        <Row l="VAT" v={t.vat} />
        <Row l="W tym z fakturą" v={t.invoiced} />
        <Row l="Gotówka do kasy" v={t.cash ?? 0} strong />
      </tbody></table></section>
      <section className="sec"><h2>Według metody płatności</h2><table className="t"><tbody>{t.byMethod.map((x) => <tr key={x.name}><td>{x.name}</td><td className="mute">{x.count}×</td><td style={{ textAlign: "right" }}>{zl(x.gross)}</td></tr>)}</tbody></table></section>
      <section className="sec"><h2>Pozycje ({items.length})</h2><table className="t" style={{ fontSize: 13 }}><tbody>{items.map((x, i) => (
        <tr key={i}><td className="mute" style={{ whiteSpace: "nowrap" }}>{fmtDay(x.at, b.timezone, { day: "2-digit", month: "2-digit" })}</td><td>{x.label}</td><td className="mute">{METHOD_LABEL[x.method] ?? x.method}</td><td className="mute">{x.invoice ?? ""}</td><td style={{ textAlign: "right", whiteSpace: "nowrap" }}>{zl(x.gross)}</td></tr>
      ))}</tbody></table></section>
      <p className="mute" style={{ fontSize: 12, marginTop: 32 }}>Wygenerowano w Rezervly · by The Domain</p>
    </div>
  );
}
