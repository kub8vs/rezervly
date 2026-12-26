# Panel firmy: wyniki testów (26.12.2026)

Środowisko: lokalny serwer produkcyjny (`next build`), osobna lokalna baza PostgreSQL 16, dane przykładowe gokart4you, zegar serwera ustawiony na sobotę 26.12.2026, 17:20. Nic nie działało na produkcji ani na jej bazie.

| Zestaw | Wynik | Jak uruchomić |
| --- | --- | --- |
| Silnik, przed zmianami | 27/27 | `scripts/test-local.sh` |
| Silnik, po zmianach (role i izolacja firm także dla nowych adresów panelu) | 50/50 | `scripts/test-local.sh` |
| Panel w Chromium | 14/14 | `node --test tests/ui/panel.test.cjs` |
| Panel w WebKit (WebKitGTK 2.52.6, silnik Safari) | 13/13 | `xvfb-run node tests/ui/webkit.cjs` |

Testy panelu wymagają `UI_PASS` i serwera bez `DEMO_SESSIONS` (przy włączonych sesjach demo wzorzec gokart4you jest tylko do odczytu).

## Co sprawdza Chromium
- Bez logowania panel jest zamknięty. Link do rezerwacji po zalogowaniu otwiera kalendarz ze szczegółami, a powrót nie wyprowadzi na obcą stronę.
- Dzisiaj → Kalendarz → szczegóły → zmiana → zamknięcie przez X, Escape i Wstecz. Zostają: dzień, przewinięcie, filtr i fokus. Odświeżanie co minutę nie zamyka szczegółów.
- Kliknięcie kolejnej wizyty zmienia ten sam panel. Niezapisane zmiany są chronione pytaniem.
- Puste pole podaje dzień, godzinę i stanowisko. Potrójne kliknięcie „Zapisz” wysyła jedno żądanie. Błąd serwera nie kasuje wpisanych danych.
- Grupa: wpłata, przyjście, cofnięcie, odwołanie ze sprawą zwrotu. Zmiana terminu. Wyszukiwarka po nazwisku i kodzie.
- Menu zwinięte jest zapamiętane, podpisy ikon działają też z klawiatury. Na telefonie menu się wysuwa.
- 22 widoki × 7 szerokości (360, 390, 430, 768, 1024, 1366, 1440): strona nie przewija się w bok. Pola dotyku co najmniej 44 px sprawdzone na widokach Dzisiaj i Kalendarz (z wyjątkiem krótkich wizyt i pól w siatce oraz linków kontaktowych).
- Tytuł widoku nie jest ucięty przy otwartych szczegółach (1200, 1280, 1366, 1440). Gdy na dziś nie ma już nikogo, „Zobacz jutro” otwiera następny dzień.
- Ograniczony ruch, klawiatura w siatce, wyjście z panelu klawiszem Tab, uprawnienia recepcji, brak błędów JavaScript.

## Czego nie sprawdzono
- Fizycznego iPhone'a i telefonu z Androidem. Szerokości telefonów w WebKit były sprawdzane w ramce, bez dotyku i bez prawdziwej klawiatury ekranowej.
- Prawdziwych SMS-ów, maili, płatności, zwrotów i faktur. Przyciski działają na lokalnych atrapach.
- Testu na prawdziwych pracownikach recepcji.

## Znalezione i naprawione po drodze
- Po zapisie i szybkim otwarciu kolejnej rezerwacji szczegóły potrafiły się nie pokazać, a nowa rezerwacja pojawiała się w kalendarzu dopiero po minucie.
- W silniku: grupowe „Przyszedł” przywracało odwołane stanowiska, a gotówka przy oczekującej płatności online nie potwierdzała rezerwacji.
- Data końca serwisu mogła się różnić między serwerem a przeglądarką.
