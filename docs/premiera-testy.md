# Premiera Founding Partners: wyniki testów całości (26.12.2026, ok. 23:40, gałąź claude/rezervly-premiera)

Środowisko: lokalnie, osobna baza PostgreSQL 16 z danymi syntetycznymi. Bez produkcji, bez prawdziwych płatności i wiadomości.
- silnik :3200 (`DEMO_SESSIONS=1`), gokart4you (demo/dist) :4100 z tymi samymi przepisaniami co demo/vercel.json, strona :4200 wskazująca na lokalny silnik (`tests/calosc/serve.js`).

| Zestaw | Wynik | Uwagi |
|---|---|---|
| Silnik, testy integracyjne (`scripts/test-local.sh`, czysta baza) | 50 z 50 | role, pieniądze, zwrot Tpay, kolejka, zamówienia, demo bez hasła, asystent, premiera, poprawki recepcji |
| Całość w Chromium (`tests/calosc/calosc.cjs`) | 40 z 40 | przepływy 7.1–7.5, 7 szerokości, klawiatura, ograniczony ruch, bez błędów JS |
| Całość w WebKit (`tests/calosc/webkit.cjs`, WebKitGTK MiniBrowser) | 14 z 14 | 7.1–7.5; szerokości telefonów w ramce (okno ma min. ok. 450 px) |
| Panel w przeglądarce (`tests/ui`, wątek panelu) | Chromium 14 z 14, WebKit 13 z 13 | wynik zgłoszony przez wątek panelu na połączonym stanie 19941d8. Mój przebieg o 23:30 nie zadziałał, bo testy wymagają godzin otwarcia toru demo |
| Strona na atrapie API (`strona/testy/e2e-premiera.mjs`, wątek strony) | 76 z 76 | |

Nie testowano na fizycznym iPhonie ani w Safari na macOS. WebKitGTK to ten sam silnik, ale nie ta sama przeglądarka.

## Co sprawdzono (skrót)
- 7.1: ze strony „Otwórz panel właściciela” otwiera /panel bez formularza i hasła. Jest pasek „Demo · dane przykładowe”, Gość/Właściciel, „Zresetuj moje demo” i „Wróć do Rezervly”. Panel szczegółów otwiera się z prawej, a kalendarz zostaje widoczny. Notatka się zapisuje. Escape zamyka panel w tym samym widoku.
- 7.2: druga sesja jako gość rezerwuje 2 gokarty na wspólny termin, potem przechodzi symulowaną płatność. Właściciel widzi dokładnie jedną grupę z 2 stanowiskami, a głęboki link otwiera kalendarz z tą wizytą. Pierwsza sesja tej rezerwacji nie widzi. Reset drugiej sesji nie zmienia pierwszej. Zwykły /panel i /panel?demo=true przekierowują do logowania.
- 7.3: asystent ma przycisk i powitanie z 4 podpowiedziami. Pytanie „dwa gokarty na sobotę” dopytuje o długość jazdy. Prośba o dane gości dostaje odmowę „Nie mam dostępu…”. Pytanie spoza FAQ (parking) dostaje „nie mam” i kontakt. Bez klucza modelu działa „Pomoc demo”. Awarię dostawcy i atrapę modelu sprawdza tests/50-asystent.
- 7.4: formularz ze strony (CORS) zapisuje zgłoszenie (201), a powtórka zwraca to samo id (200). Zmiana trybu przy otwartym formularzu daje 409 z trybem WAITLIST, a strona pokazuje zapis na listę. PUBLIC_LAUNCH bez PRICES_APPROVED: sprzedaż zamknięta. Ostatnie miejsce, 5 powtórzeń wpłaty, wygaśnięcie i wpłata po wygaśnięciu, automatyczne WAITLIST, nigdy 6 przyjętych: tests/60-premiera.
- 7.5: 360, 390, 430, 768, 1024, 1366×768 i 1440 bez poziomego przewijania (strona, /founding-partners, panel Dzisiaj, kalendarz, demo z otwartym czatem). H1 i główne CTA mieszczą się w pierwszym ekranie. Fokus jest widoczny. Przy ograniczonym ruchu nie ma animacji.
- 7.6: zwrot odrzucony przez Tpay otwiera sprawę REFUND_FAILED (tests/25). Nieudany mail lub SMS do gościa trafia do kolejki z ponowieniami (tests/70). Raport Excel opisuje, że liczy według daty wizyty, a Finanse według daty wpłaty. Osobna baza dla Preview: patrz docs/wydanie.md, do tego czasu podglądy są wyłączone.

## Znalezione i poprawione podczas testów
- Kody rezerwacji zderzały się między kopiami demo (wątek demo, 8eb7021).
- Odhaczenie grupy przywracało odwołane stanowisko. Gotówka przy oczekującej płatności online wygasała. Późniejsza wpłata online po gotówce przechodziła bez sprawy. Wszystkie trzy poprawione z testem.
- Strona przy 360 px przewijała się o 6 px w bok (sekcja 2Real). Poprawione w nowym układzie strony (3ad4f21).
- Limit sesji demo na IP przez rewrite: podniesiony do 60/h, dodany twardy limit `DEMO_MAX_ACTIVE`. Prawdziwe IP przez rewrite trzeba sprawdzić po wydaniu.

## Zrzuty
Po: /mnt/project-files/rezervly/premiera/po (Chromium) i po-webkit. Przed: /mnt/project-files/rezervly/premiera/przed.
