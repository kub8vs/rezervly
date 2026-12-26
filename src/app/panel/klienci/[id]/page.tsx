import Link from "next/link";
import { notFound } from "next/navigation";
import { CustomerNote } from "@/components/CustomerNote";
import { requireUser } from "@/lib/auth";
import { prisma } from "@/lib/db";
import { prettyPhone } from "@/lib/phone";
import { STATUS_LABEL } from "@/lib/report";
import { fmtLong, zl } from "@/lib/time";

export default async function Page(props: { params: Promise<{ id: string }> }) {
  const params = await props.params;
  const u = await requireUser("customers");
  const b = u.business;
  const c = await prisma.customer.findFirst({ where: { id: params.id, businessId: b.id }, include: { bookings: { include: { service: true }, orderBy: { start: "desc" }, take: 100 } } });
  if (!c) notFound();
  const done = c.bookings.filter((x) => ["COMPLETED", "PAID", "CONFIRMED"].includes(x.status) && x.start < new Date());
  return (
    <div style={{ maxWidth: 820 }}>
      <p className="eyebrow">Karta klienta</p>
      <h1 className="page">{c.name}</h1>
      <p className="lead"><a href={`tel:+${c.phone}`}>{prettyPhone(c.phone)}</a>{c.email ? <> · <a href={`mailto:${c.email}`}>{c.email}</a></> : null}</p>
      <div className="kpi" style={{ marginBottom: 32 }}>
        <div><b>{done.length}</b><span>wizyt</span></div>
        <div><b>{zl(done.reduce((s, x) => s + x.price + x.voucherAmount, 0))}</b><span>wydał łącznie</span></div>
        <div><b>{c.bookings.filter((x) => x.status === "NO_SHOW").length}</b><span>nieobecności</span></div>
        <div><b>{c.bookings.filter((x) => x.status === "CANCELLED").length}</b><span>odwołań</span></div>
      </div>
      <CustomerNote id={c.id} note={c.note ?? ""} />
      <section className="sec">
        <h2>Historia</h2>
        <table className="t" style={{ marginTop: 12 }}>
          <tbody>
            {c.bookings.map((x) => (
              <tr key={x.id} className={`st-${x.status}`}>
                <td><Link href={`/panel/rezerwacje/${x.id}`}>{fmtLong(x.start, b.timezone)}</Link></td><td>{x.service.name}</td><td>{zl(x.price + x.voucherAmount)}</td><td className="mute">{STATUS_LABEL[x.status]}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </section>
    </div>
  );
}
