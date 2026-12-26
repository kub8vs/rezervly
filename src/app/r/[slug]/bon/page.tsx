import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { VoucherBuy } from "@/components/VoucherBuy";
import { prisma } from "@/lib/db";

export const dynamic = "force-dynamic";

export async function generateMetadata(props: { params: Promise<{ slug: string }> }): Promise<Metadata> {
  const params = await props.params;
  const b = await prisma.business.findUnique({ where: { slug: params.slug } });
  return { title: b ? `Bon podarunkowy · ${b.name}` : "Bon podarunkowy" };
}

export default async function Page(props: { params: Promise<{ slug: string }> }) {
  const params = await props.params;
  const b = await prisma.business.findUnique({ where: { slug: params.slug }, include: { services: { where: { active: true, price: { gt: 0 } }, orderBy: { sort: "asc" } } } });
  if (!b || !b.vouchersOn) notFound();
  return (
    <main className="bf" style={{ ["--accent" as string]: b.accent }}>
      <p className="eyebrow">Bon podarunkowy</p>
      {b.logoUrl ? <img src={b.logoUrl} alt={b.name} style={{ maxHeight: 56, maxWidth: 240, display: "block", margin: "8px 0 16px" }} /> : <h1 style={{ fontSize: "clamp(30px,6vw,44px)", margin: "4px 0 16px" }}>{b.name}</h1>}
      <p className="mute" style={{ marginBottom: 24 }}>Kod przyjdzie mailem od razu po płatności. Ważny {b.voucherMonths} mies. Obdarowany wpisuje go przy rezerwacji.</p>
      <VoucherBuy slug={b.slug} services={b.services.map(({ id, name, price }) => ({ id, name, price }))} />
      <p className="foot-brand">Rezerwacje: Rezervly</p>
    </main>
  );
}
