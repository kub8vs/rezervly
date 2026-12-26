import { Logo } from "@/components/Logo";
import { ResetNewForm } from "@/components/AuthForms";

export const metadata = { title: "Ustaw hasło · Rezervly" };

export default function Page({ searchParams }: { searchParams: { t?: string } }) {
  return (
    <main className="narrow" style={{ padding: "28px 20px 80px" }}>
      <Logo />
      <h1 style={{ fontSize: 40, margin: "48px 0 28px" }}>Ustaw nowe <em>hasło</em></h1>
      {searchParams.t ? <ResetNewForm token={searchParams.t} /> : <p>Brak linku. <a href="/reset">Poproś o nowy</a>.</p>}
    </main>
  );
}
