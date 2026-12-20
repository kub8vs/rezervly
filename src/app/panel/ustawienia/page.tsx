import Link from "next/link";
import { BusinessEditor, HoursEditor, PaymentsEditor, ResourcesEditor, ServicesEditor } from "@/components/Editors";
import { requireUser } from "@/lib/auth";
import { prisma } from "@/lib/db";
import { appUrl } from "@/lib/notify";
import { paymentsMode } from "@/lib/payments";
import type { Hours } from "@/lib/templates";

export default async function Page() {
  const u = await requireUser("settings");
  const b = u.business;
  const [services, resources] = await Promise.all([
    prisma.service.findMany({ where: { businessId: b.id, active: true }, orderBy: { sort: "asc" } }),
    prisma.resource.findMany({ where: { businessId: b.id, active: true }, orderBy: { sort: "asc" } }),
  ]);
  const appHost = new URL(appUrl()).host;
  return (
    <div style={{ maxWidth: 820 }}>
      <h1 className="page">Ustawienia</h1>
      <p className="lead">Każda sekcja zapisuje się osobno. Zmiany widać od razu na stronie rezerwacji.</p>
      <div className="tabs">
        <a href="#uslugi">Usługi</a><a href="#godziny">Godziny</a><a href="#stanowiska">{b.resourceLabel}</a><a href="#platnosci">Płatności</a><a href="#firma">Firma i wygląd</a><Link href="/panel/podlacz">Podłącz do strony →</Link>
      </div>
      <section className="sec" id="uslugi"><h2>Usługi, ceny i przerwy</h2><p className="mute">Przerwa po usłudze to czas na przygotowanie stanowiska. Następny klient nie zarezerwuje go.</p><ServicesEditor initial={services.map(({ id, name, durationMin, price, description, breakAfterMin }) => ({ id, name, durationMin, price, description, breakAfterMin }))} /></section>
      <section className="sec" id="godziny"><h2>Godziny otwarcia</h2><HoursEditor initial={b.hours as Hours} step={b.slotStepMin} buffer={b.bufferMin} /><p className="mute" style={{ marginTop: 16 }}>Dni wolne i blokady godzin ustawisz w zakładce <Link href="/panel/blokady">Blokady</Link>.</p></section>
      <section className="sec" id="stanowiska"><h2>{b.resourceLabel}: ile naraz</h2><ResourcesEditor initial={resources.map(({ id, name }) => ({ id, name }))} label={b.resourceLabel} /></section>
      <section className="sec" id="platnosci"><h2>Płatności</h2><PaymentsEditor initial={{ payMode: b.payMode, holdMin: b.holdMin, tpayClientId: b.tpayClientId, hasSecret: !!b.tpaySecret, hasSecurity: !!b.tpaySecurity, tpaySandbox: b.tpaySandbox, vatRate: b.vatRate, vouchersOn: b.vouchersOn, voucherMonths: b.voucherMonths, mode: paymentsMode(b), notifyUrl: `${appUrl()}/api/tpay/${b.slug}` }} /></section>
      <section className="sec" id="firma"><h2>Firma i wygląd marki</h2><BusinessEditor appHost={appHost} initial={{ name: b.name, slug: b.slug, phone: b.phone, address: b.address, welcome: b.welcome, accent: b.accent, logoUrl: b.logoUrl, minLeadMin: b.minLeadMin, maxDaysAhead: b.maxDaysAhead, cancelHours: b.cancelHours }} /></section>
    </div>
  );
}
