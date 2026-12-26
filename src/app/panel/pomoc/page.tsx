import Link from "next/link";
import { requireUser } from "@/lib/auth";
import { can, ROLE_HINT, type Area, type Role } from "@/lib/roles";

const HELP: { area: Area; q: string; a: string[]; href: string; go: string }[] = [
  { area: "book", q: "Klient przyszedł", a: ["Otwórz „Dzisiaj” i znajdź go na liście albo wpisz nazwisko w wyszukiwarce.", "Kliknij „Przyszedł”. Przy grupie odhaczasz wszystkich naraz.", "Jeśli zostało coś do zapłaty, w tym samym miejscu pojawi się przycisk „Zapłata”."], href: "/panel", go: "Dzisiaj" },
  { area: "book", q: "Ktoś dzwoni i chce zarezerwować", a: ["Otwórz „Kalendarz” i kliknij wolne pole przy wybranej godzinie.", "Dzień, godzina i stanowisko wpiszą się same. Dodaj imię i telefon.", "Zapisz. Klient zapłaci na miejscu albo dostanie link."], href: "/panel/kalendarz", go: "Kalendarz" },
  { area: "book", q: "Klient chce zmienić termin", a: ["Kliknij rezerwację. Szczegóły otworzą się z prawej strony.", "Wybierz „Zmień termin”, potem dzień i wolną godzinę.", "Klient dostanie wiadomość z nowym terminem."], href: "/panel/kalendarz", go: "Kalendarz" },
  { area: "book", q: "Trzeba odwołać rezerwację", a: ["Kliknij rezerwację i wybierz „Odwołaj”.", "Przeczytaj, co stanie się z pieniędzmi, i potwierdź.", "Gdy trzeba wydać gotówkę, powstanie wpis w „Sprawach”. Zamknij go po oddaniu pieniędzy."], href: "/panel/sprawy", go: "Sprawy" },
  { area: "blocks", q: "Stanowisko się zepsuło", a: ["Otwórz „Blokady i serwis”.", "Przy stanowisku kliknij „Serwis” i wpisz powód.", "Klienci go nie zarezerwują, dopóki nie klikniesz „Włącz z powrotem”."], href: "/panel/blokady", go: "Blokady i serwis" },
  { area: "vouchers", q: "Ktoś kupuje bon", a: ["Otwórz „Sprzedaż i bony”, zakładka „Bony”.", "Wybierz kwotę albo usługę i zapisz.", "Kod z bonu klient wpisuje przy rezerwacji."], href: "/panel/bony", go: "Bony" },
  { area: "finance", q: "Ile dziś wpłynęło", a: ["Otwórz „Finanse” i wybierz „Dziś”.", "Gotówkę w kasie i zamknięcie okresu znajdziesz w „Rozliczeniach”."], href: "/panel/finanse?okres=dzis", go: "Finanse" },
  { area: "settings", q: "Zmiana cen, godzin albo usług", a: ["Otwórz „Ustawienia” i wybierz zakładkę.", "Każda część zapisuje się osobnym przyciskiem.", "Zmiany od razu widać na stronie rezerwacji."], href: "/panel/ustawienia", go: "Ustawienia" },
  { area: "team", q: "Nowa osoba w zespole", a: ["Otwórz „Ustawienia”, zakładka „Zespół”.", "Dodaj e-mail i wybierz rolę. Recepcja nie widzi finansów."], href: "/panel/zespol", go: "Zespół" },
];

export default async function Page() {
  const u = await requireUser();
  const list = HELP.filter((h) => can(u.role, h.area));
  return (
    <div className="pn-narrow help">
      <p className="lead">Twoje konto: {ROLE_HINT[u.role as Role]}</p>
      {list.map((h, i) => (
        <details key={h.q} open={i === 0}><summary>{h.q}</summary><ol>{h.a.map((x) => <li key={x}>{x}</li>)}</ol><p><Link href={h.href}>Otwórz: {h.go}</Link></p></details>
      ))}
      {can(u.role, "bookings") && <section className="help-keys"><h2>Klawiatura w kalendarzu</h2><p>Strzałkami przechodzisz po wolnych polach, Enter dodaje rezerwację. Escape zamyka szczegóły i wraca w to samo miejsce.</p></section>}
    </div>
  );
}
