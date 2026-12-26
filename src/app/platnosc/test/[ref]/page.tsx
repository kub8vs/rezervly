import { TestPay } from "@/components/TestPay";

export const metadata = { title: "Płatność testowa · Rezervly", robots: { index: false } };

/** Bramka testowa (zamiast Tpay), gdy firma nie ma jeszcze kluczy. Pieniądze nie są pobierane. */
export default async function Page(props: { params: Promise<{ ref: string }> }) {
  const params = await props.params;
  return (
    <main className="pay-test">
      <p className="eyebrow">Płatność testowa</p>
      <h1 style={{ fontSize: 40, margin: "8px 0 16px" }}>To nie jest <em>prawdziwa płatność.</em></h1>
      <p className="mute" style={{ marginBottom: 24 }}>Firma nie podłączyła jeszcze Tpay. Tak będzie wyglądał krok płatności: klient płaci BLIK-iem, kartą, Google Pay albo Apple Pay i wraca na stronę.</p>
      <TestPay refId={decodeURIComponent(params.ref)} />
    </main>
  );
}
