import { Logo } from "@/components/Logo";
import { LoginForm } from "@/components/AuthForms";
import { safePath } from "@/components/safePath";

export const metadata = { title: "Logowanie · Rezervly" };

export default async function Page(props: { searchParams: Promise<{ potwierdzono?: string; link?: string; dalej?: string }> }) {
  const searchParams = await props.searchParams;
  return (
    <main className="narrow" style={{ padding: "28px 20px 80px" }}>
      <Logo />
      <h1 style={{ fontSize: 48, margin: "48px 0 28px" }}>Panel <em>firmy</em></h1>
      {searchParams.potwierdzono && <p className="okmsg" style={{ marginBottom: 16 }}>E-mail potwierdzony. Zaloguj się.</p>}
      {searchParams.link && <p className="err" style={{ marginBottom: 16 }}>Link wygasł albo był już użyty.</p>}
      <LoginForm back={safePath(searchParams.dalej)} />
      <p style={{ marginTop: 12, fontSize: 14 }}><a href="/reset">Nie pamiętasz hasła?</a></p>
      <p className="mute" style={{ marginTop: 20, fontSize: 14 }}>Nie masz konta? <a href="/start">Załóż za darmo</a></p>
    </main>
  );
}
