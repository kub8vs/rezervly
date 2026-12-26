import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { BookingFlow } from "@/components/BookingFlow";
import { prisma } from "@/lib/db";
import { notice } from "@/lib/closures";
import { bookableDays } from "@/lib/slots";

export const dynamic = "force-dynamic";

async function load(slug: string) {
  return prisma.business.findUnique({
    where: { slug },
    include: { services: { where: { active: true }, orderBy: { sort: "asc" } }, resources: { where: { active: true }, orderBy: { sort: "asc" } } },
  });
}

export async function generateMetadata(props: { params: Promise<{ slug: string }> }): Promise<Metadata> {
  const params = await props.params;
  const b = await load(params.slug);
  return { title: b ? `Rezerwacja online · ${b.name}` : "Rezerwacja" };
}

export default async function Page(
  props: { params: Promise<{ slug: string }>; searchParams: Promise<{ embed?: string }> }
) {
  const searchParams = await props.searchParams;
  const params = await props.params;
  const b = await load(params.slug);
  if (!b) notFound();
  const [days, note] = await Promise.all([bookableDays(b, b.maxDaysAhead + 1), notice(b)]);
  return (
    <main>
      <BookingFlow
        embed={searchParams.embed === "1"}
        biz={{ slug: b.slug, name: b.name, address: b.address, phone: b.phone, welcome: b.welcome, accent: b.accent, logoUrl: b.logoUrl, resourceLabel: b.resourceLabel, timezone: b.timezone, cancelHours: b.cancelHours, payMode: b.payMode, vouchersOn: b.vouchersOn }}
        services={b.services.map(({ id, name, description, durationMin, price }) => ({ id, name, description, durationMin, price }))}
        resources={b.resources.map(({ id, name }) => ({ id, name }))}
        days={days}
        notice={note}
      />
    </main>
  );
}
