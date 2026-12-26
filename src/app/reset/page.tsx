import { Logo } from "@/components/Logo";
import { ResetRequestForm } from "@/components/AuthForms";

export const metadata = { title: "Nowe hasło · Rezervly" };

export default function Page() {
  return (
    <main className="narrow" style={{ padding: "28px 20px 80px" }}>
      <Logo />
      <h1 style={{ fontSize: 40, margin: "48px 0 28px" }}>Nie pamiętasz <em>hasła?</em></h1>
      <ResetRequestForm />
      <p className="mute" style={{ marginTop: 20, fontSize: 14 }}><a href="/logowanie">Wróć do logowania</a></p>
    </main>
  );
}
