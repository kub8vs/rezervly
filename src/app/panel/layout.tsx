import { Logo } from "@/components/Logo";
import { PanelNav } from "@/components/PanelNav";
import { requireUser } from "@/lib/auth";
import { can, ROLE_LABEL, type Role } from "@/lib/roles";

export const dynamic = "force-dynamic";

export default async function PanelLayout({ children }: { children: React.ReactNode }) {
  const u = await requireUser();
  const r = u.role;
  // Każda rola widzi tylko swoje zakładki. Kolejność = częstotliwość użycia.
  const links = [
    can(r, "today") && { href: "/panel", label: r === "STAFF" ? "Mój grafik" : "Dziś" },
    can(r, "bookings") && { href: "/panel/kalendarz", label: "Kalendarz" },
    can(r, "bookings") && { href: "/panel/rezerwacje", label: "Rezerwacje" },
    can(r, "customers") && { href: "/panel/klienci", label: "Klienci" },
    can(r, "sales") && { href: "/panel/sprzedaz", label: "Sprzedaż" },
    can(r, "vouchers") && { href: "/panel/bony", label: "Bony" },
    can(r, "finance") && { href: "/panel/finanse", label: "Finanse" },
    can(r, "cases") && { href: "/panel/sprawy", label: "Sprawy" },
  ].filter(Boolean) as { href: string; label: string }[];
  const more = [
    can(r, "bookings") && { href: "/panel/wydruk", label: "Wydruk dnia" },
    can(r, "blocks") && { href: "/panel/blokady", label: "Blokady, serwis, godziny" },
    can(r, "codes") && { href: "/panel/kody", label: "Kody rabatowe" },
    can(r, "finance") && { href: "/panel/rozliczenia", label: "Rozliczenia" },
    can(r, "finance") && { href: "/panel/faktury", label: "Faktury" },
    can(r, "reports") && { href: "/panel/raporty", label: "Raporty Excel" },
    can(r, "team") && { href: "/panel/zespol", label: "Zespół" },
    can(r, "history") && { href: "/panel/historia", label: "Historia zmian" },
    can(r, "settings") && { href: "/panel/ustawienia", label: "Ustawienia" },
  ].filter(Boolean) as { href: string; label: string }[];
  return (
    <div>
      <header className="ph">
        <div className="wrap ph-in">
          <Logo href="/panel" sub={u.business.name} />
          <PanelNav links={links} more={more} />
          <div style={{ display: "flex", gap: 16, alignItems: "center" }}>
            <span className="ph-role">{ROLE_LABEL[r as Role] ?? r}</span>
            <form action="/api/auth/wyloguj" method="post" style={{ margin: 0 }}><button className="link mute">Wyloguj</button></form>
          </div>
        </div>
      </header>
      <main className="wrap" style={{ padding: "36px 24px 64px" }}>{children}</main>
      <p className="foot-brand">Rezervly by The Domain</p>
    </div>
  );
}
