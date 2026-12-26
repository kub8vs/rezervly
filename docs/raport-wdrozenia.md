# Rezervly: raport z wykonania instrukcji (26.12.2026, wieczór)

Gałąź: `claude/rezervly-wdrozenia` (od `main` f64f758). **Nic z tego nie jest na produkcji.** Produkcja (https://domain-rezerwacje.vercel.app) działa dalej na `main` sprzed tej pracy. Nic nie zostało opublikowane, żadne ceny nie zostały zmienione ani wpisane do kodu, nie wysłano żadnej wiadomości do klientów, 2Real był tylko czytany.

Nie twierdzimy, że system jest wolny od błędów. Poniżej jest to, co sprawdzono, i to, czego nie sprawdzono.

## 1. Co zrobiono (po kolei z instrukcji)

### 0. Audyt
`docs/rezervly-audit.md`: macierz funkcji 2Real / Rezervly / obietnice strony, ze statusem (działa, demo, wymaga kluczy, plan, brak dowodu) i priorytetem P0–P3.

### 1.1 Środowiska i wydanie
- Build na Vercelu **nie migruje bazy** (`vercel-build` = `prisma generate && release.mjs check && next build`). `check` zatrzymuje wydanie produkcyjne, gdy są niewdrożone migracje albo brakuje ochrony przed podwójną rezerwacją (btree_gist + `booking_no_overlap`).
- Migracje tylko jawnie: `node scripts/release.mjs migrate --target=production --confirm=<host bazy>`. Odmawia, gdy cel nie zgadza się ze środowiskiem, gdy host się nie zgadza albo gdy Preview wskazuje bazę produkcyjną.
- Gałąź ma wyłączone automatyczne podglądy Vercel (Preview ma tę samą bazę co produkcja).
- Bramka testowa płatności na produkcji działa tylko dla firmy demo (usunięto obejście TEST_PAY=1). Reset demo nie ruszy firmy, która nie jest demo.
- Kopia i próba odtworzenia: `pg_dump` 115 ms, `pg_restore` 191 ms, liczby wierszy zgodne, `check` na kopii przechodzi, a po usunięciu ochrony odmawia. Opis: `docs/wydanie.md`.

### 1.2 Bezpieczeństwo
- Sesja z wersją: zmiana roli, wyłączenie konta albo zmiana hasła wylogowuje od razu na wszystkich urządzeniach.
- Reset hasła (link jednorazowy, 1 h), potwierdzenie maila (7 dni). Treść maili z linkiem nie trafia do historii powiadomień.
- Wspólne limity prób (logowanie, rejestracja, rezerwacje, formularz) w bazie, więc działają też przy wielu instancjach serwera.
- Osobny klucz szyfrowania integracji (`INTEGRATIONS_KEY`) zamiast klucza sesji; stare dane da się przepisać `scripts/reseal.mjs`.
- **Next.js 14 → 16.5.3** (14.x miało krytyczną lukę), React 19, zod 4.
- CI (GitHub Actions): typy, build, testy na Postgresie 16. Ostatni przebieg na gałęzi: zielony.
- RLS (zabezpieczenie na poziomie wierszy w Postgresie): oceniono, nie wdrożono. Przy puli połączeń przez pgbouncer w trybie transakcji trzeba by ustawiać `SET LOCAL` w każdej transakcji. Izolację firm pilnują teraz zapytania (każde z `businessId`) i test izolacji. Rekomendacja: wrócić do RLS przy większej liczbie firm.

### 1.3–1.6 Rezerwacje i pieniądze
- **Idempotencja rezerwacji:** formularz wysyła `Idempotency-Key`. Podwójne kliknięcie albo ponowienie po zerwanym połączeniu daje tę samą rezerwację i ten sam kod. Ten sam klucz z innym terminem jest odrzucany.
- **Grupa** zapisuje się w całości albo wcale.
- **Księga wpłat** (`PaymentEvent`): każda wpłata zapisana raz, nawet przy powtórzonych powiadomieniach i równoległej synchronizacji (blokada wierszy w stałej kolejności).
- **Weryfikacja Tpay:** przed potwierdzeniem sprawdzamy na serwerze kwotę (w groszach), walutę PLN i opis transakcji `B:<id>`. Gdy coś się nie zgadza, rezerwacja nie jest potwierdzana i otwiera się sprawa „kwota się nie zgadza”. Powrót klienta z bramki niczego nie potwierdza.
- **Sprawy pieniężne** (nowa zakładka „Sprawy” w panelu):
  - Odwołanie rezerwacji zapłaconej gotówką lub kartą na miejscu: system NIE zapisuje zwrotu sam, tylko otwiera sprawę. Zwrot liczy się w finansach dopiero, gdy osoba wydająca pieniądze potwierdzi kwotę i wpisze, co zrobiła. Kwota nie może przekroczyć tego, co zapłacono. Drugie zamknięcie nic nie dodaje.
  - Wpłata po czasie, gdy termin zajął już ktoś inny: wpłata zapisana, następny klient zachowuje termin, otwiera się sprawa (zwrot albo inny termin).
  - Wpłata po czasie, gdy bon został w międzyczasie wykorzystany: rezerwacja NIE jest potwierdzana, bon nie jest zdejmowany drugi raz, otwiera się sprawa.
  - Zamyka: zwrot gotówki szef albo recepcja; pozostałe szef. Pracownik nie widzi spraw. Każde zamknięcie: kto, ile, dlaczego, kiedy (też w historii zmian).
- Zwrot online nigdy nie przekracza zapłaconej kwoty online. Część z bonu wraca na bon, nigdy w gotówce.
- **Nieudany zwrot w Tpay** (poprawka po przeglądzie, 26.12 wieczorem). Wcześniej, gdy Tpay odrzucił zwrot, rezerwacja i tak zostawała odwołana i nikt nie dostawał ostrzeżenia. Teraz rezerwacja nadal jest odwołana (termin wraca do sprzedaży), ale:
  - zwrot nie jest liczony w finansach;
  - otwiera się sprawa „Zwrot online nie przeszedł” z kwotą i błędem z Tpay;
  - szef widzi w panelu ostrzeżenie, a klient komunikat, że zwrot zrobimy ręcznie;
  - w historii zmian jest wpis „ZWROT NIEUDANY”.
  
  Gdy szef zrobi zwrot ręcznie w panelu Tpay i zamknie sprawę, zwrot zapisuje się w finansach.
- **Kolejka zadań** (`Job`, cron co 15 min): ponowienia po 1, 5, 15, 60 min. Po 5 próbach zadanie trafia do ręcznej kolejki. Alarm w logach, gdy coś czeka ponad 30 min. Dwa crony naraz nie wezmą tego samego zadania.
- **Formularz strony produktu:** `POST /api/leads` według kontraktu uzgodnionego z wątkiem strony (201/200/422/429, CORS tylko dla strony). Mail do zespołu idzie przez kolejkę, więc sukces nie zależy od maila.

### 3. Zamówienia i wdrożenia B2B (tryb testowy)
- `/operator` (tylko adresy z `OPERATOR_EMAILS`):
  - tworzenie oferty z 1–4 wersjami, kwoty wpisuje operator (w kodzie nie ma cennika);
  - prywatny link `/oferta/<token>`, który wygasa;
  - kolejka wdrożeń z etapami, listą startową, kodem przycisku, linkiem i kodem QR;
  - lista zapytań ze strony.
- Klient na `/oferta/<token>` wybiera wersję, akceptuje (imię i nazwisko + zgoda), płaci za wdrożenie. Płaci tylko bramką testową i tylko poza produkcją.
- Po wpłacie powstaje dokładnie jedno konto firmy, jeden właściciel i jedno zaproszenie (link do ustawienia hasła, 7 dni). Sprawdzone przy 4 równoległych zdarzeniach wpłaty.
- Etap „Działa u klienta” da się ustawić dopiero po odhaczeniu całej listy startowej.
- Plan przeniesienia danych (np. z Booksy) i lista startowa: `docs/wdrozenie-klienta.md`.
- Na produkcji akceptacja online jest wyłączona, dopóki nie ma `ORDERS_ENABLED=1`. Prawdziwej bramki dla zamówień (Stripe) nie ma.
- Silnik rezerwacji jest jeden: zamówienie zakłada zwykłą firmę w tym samym systemie.

## 2. Wyniki testów (lokalny PostgreSQL 16, czysta baza, build produkcyjny)
Uruchomienie: `TEST_DATABASE_URL=postgresql://…/rezervly_test ./scripts/test-local.sh` (wymaga `npm run build`).

**27 z 27 testów przeszło** (w tym 3 testy nieudanego i udanego zwrotu na atrapie Tpay). Pomiary z przebiegu:
- 20 równoległych rezerwacji tego samego stanowiska: wchodzi dokładnie 1, pozostałe 19 dostają czytelny konflikt (409, bez błędów 500). 20 zapisów trwało 153 ms (lokalnie; na produkcyjnej bazie Free będzie wolniej).
- Grupa z konfliktem na ostatnim stanowisku: w bazie nie zostaje nic z grupy.
- Ten sam klucz 3× (2 równolegle): jedna rezerwacja, ten sam kod.
- Jeden bon użyty 2× naraz: pokrył jedną rezerwację, saldo nie spadło poniżej zera.
- Wpłata po czasie przy zajętym terminie: sprawa LATE_PAYMENT, następny klient zachował termin, w księdze jedna wpłata.
- Wpłata po czasie z wykorzystanym bonem: brak potwierdzenia, sprawa VOUCHER_SHORT, bon niezdjęty drugi raz.
- Wpłata powtórzona 5× równolegle: jedna wpłata w księdze, status opłacona, potwierdzenie najwyżej raz.
- Gotówka po odwołaniu: zwrot 0 do potwierdzenia, pracownik dostaje 403, szef zamyka, zwrot nie większy niż zapłata, drugie zamknięcie bez skutku.
- Noc zmiany czasu: 28.03.2027 nie ma godzin 02:xx, terminy się nie powtarzają; 31.10.2027 obie „druga w nocy” to dwa osobne terminy.
- Role i izolacja: macierz stron i API dla 4 ról, firma B nie widzi i nie zmienia danych firmy A, wylogowanie po zmianie roli i hasła, jednorazowy reset hasła, wspólny limit logowania.
- Formularz: zapis, powtórki, 422 z nazwą pola, CORS, limit 5 na 10 min.
- Kolejka: brak dubli przy dwóch cronach, ponowienia, ręczna kolejka po 5 próbach, alarm.
- Zwrot online na atrapie Tpay: Tpay odrzuca, więc rezerwacja jest odwołana, zwrot wynosi 0, otwiera się sprawa, a szef i klient dostają ostrzeżenie. Po ręcznym zamknięciu sprawy zwrot się liczy. Gdy Tpay przyjmuje zwrot, jest jeden wpis w księdze i żadnej sprawy. Atrapa działa tylko w testach (`TPAY_API_BASE`), produkcja tę zmienną ignoruje.
- Zamówienia B2B: dostęp tylko operatora, 3 akceptacje naraz = jedno zamówienie, wygasła oferta = 410, 4 wpłaty = jedna firma i działające zaproszenie, „Działa” dopiero po liście startowej.

Przeglądarka (Chromium) na 360, 390, 768 i 1440 px: strona rezerwacji, panel „Dziś”, „Sprawy”, `/operator`, oferta. Wszystkie odpowiadają 200, bez błędów JavaScript i bez przewijania w bok (operator na telefonie poprawiony w trakcie). Zrzuty: `/mnt/project-files/rezervly/wdrozenia/ekrany/`.

### Czego NIE przetestowano
- **Prawdziwe Tpay.** Weryfikacja kwoty i waluty oraz zwroty są napisane według dokumentacji API Tpay. Sprawdziłem je tylko na atrapie, a nie na prawdziwym sandboxie, bo nie mam kluczy.
- **Raport Excel = Finanse.** Oba liczą z tych samych pól w groszach, ale różnią się podstawą: Excel liczy po dacie wizyty, Finanse po dacie wpłaty. To nie jest jedno źródło obliczeń i nie ma testu zgodności.
- **Koszyk 1000 zł z promocją 10% i rabatem grupowym 20%.** Wynik zależy od zasady: kolejno daje 720 zł, najlepszy rabat 800 zł, suma 700 zł. To decyzja kuba, potem test. Obecne firmy (2Real) zachowują dzisiejsze działanie.
- Harmonogram cronów jest w UTC (17:00 zimą w Polsce, 18:00 latem), a nie w strefie każdej firmy.
- Brak pomiaru czasów blokad i zapytań na produkcyjnej bazie (lokalnie jest tylko czas zapisu).
- Brak testów obciążeniowych, testów maili i SMS-ów na prawdziwych bramkach oraz testu na fizycznym telefonie.

## 3. Status integracji
| Integracja | Stan |
|---|---|
| Tpay (płatności klientów firm) | kod gotowy, każda firma wpisuje własne klucze; bez kluczy działa bramka testowa (poza produkcją albo dla demo) |
| Resend (maile) | kod gotowy, brak `RESEND_API_KEY`, maile idą tylko do logu |
| SMSAPI (SMS) | kod gotowy, brak `SMSAPI_TOKEN`, SMS-y tylko w logu |
| Fakturownia (faktury firmy) | kod gotowy, klucz wpisuje firma |
| Stripe (abonamenty Rezervly) | **niepodłączony** |
| AI w panelu i czat 24/7 | **nie ma** (obietnice strony oznaczone w audycie) |
| Aplikacja na telefon (PWA) | **nie ma** |
| Import z Booksy | **nie ma automatu**, jest procedura ręczna |

## 4. Gotowość
- **Prezentacja (demo dla klienta): tak.** Działa na produkcji z firmą demo gokart4you; ta gałąź dokłada sprawy, ofertę i operatora, ale dopiero po wydaniu.
- **Pilot z jedną prawdziwą firmą: jeszcze nie.** Najpierw: wydanie tej gałęzi, klucze Resend i SMSAPI, sprawdzenie Tpay na sandboxie z kluczami firmy, regulamin i polityka prywatności, osobna baza dla Preview.
- **Produkcja dla wielu firm i sprzedaż online: nie.** Do tego dochodzą zatwierdzony cennik i warunki, Stripe, faktury z działalności (z doradcą), jedno źródło obliczeń dla raportów i zasada łączenia rabatów.

## 5. Blokady (co musi zrobić albo zdecydować kub)
1. Zgoda na wydanie tej gałęzi na produkcję (scalenie z `main` + migracje 0003–0005, plan poniżej).
2. Osobna, darmowa baza dla Preview (dziś Preview = produkcja). Do tego czasu automatyczne podglądy tej gałęzi są wyłączone.
3. Klucze: `RESEND_API_KEY` (i domena nadawcy), `SMSAPI_TOKEN`, a do testu Tpay klucze sandbox.
4. Ustawić `INTEGRATIONS_KEY`, `LEADS_TO`, `OPERATOR_EMAILS`. To możemy zrobić razem; klucze wpisuje kub.
5. Cennik, nazwy wersji, minimalny okres, regulamin i polityka prywatności, zanim zostanie ustawione `ORDERS_ENABLED=1`.
6. Zasada łączenia promocji i rabatu grupowego (720 / 800 / 700 zł z przykładu).
7. Faktury za abonamenty od stycznia (doradca).

## 6. Plan wydania i wycofania
Wydanie (po zgodzie):
1. Kopia bazy produkcyjnej (`pg_dump`, procedura w `docs/wydanie.md`).
2. Scalenie gałęzi z `main`. Build sam nie migruje; `check` zatrzyma wydanie, dopóki migracje nie są wdrożone. Dlatego najpierw krok 3, a potem ponowne wdrożenie.
3. `node scripts/release.mjs migrate --target=production --confirm=<host>` (migracje 0003–0005, wszystkie zgodne wstecz).
4. Ustawienie zmiennych z pkt 5.4. Po `INTEGRATIONS_KEY`: `node scripts/reseal.mjs`, a potem `--zapisz`.
5. Sprawdzenie na żywo: logowanie, rezerwacja demo z bramką testową, „Sprawy”, `POST /api/leads` ze strony produktu, cron zadań w logach.

Wycofanie:
- Kod: „Instant Rollback” w Vercelu do poprzedniego wdrożenia. Stary kod działa na nowym schemacie, bo migracje tylko dodają.
- Baza: zwykle bez cofania. Gdy dane są złe, przywracamy kopię sprzed wydania i uzgadniamy rezerwacje i wpłaty z tego okresu (historia zmian + Tpay). Polecenia DROP są w `docs/wydanie.md`, ale tylko po kopii.
- Uwaga: po wycofaniu kodu rezerwacje z kluczem ponowienia i sprawy zostają w bazie. Stary kod ich nie pokaże, ale ich nie psuje.

## 7. Zmienione pliki (względem `main` f64f758)
Nowe: `.github/workflows/ci.yml`, `docs/{rezervly-audit,wydanie,wdrozenie-klienta,raport-wdrozenia}.md`, `prisma/migrations/0003_bezpieczenstwo`, `0004_pieniadze`, `0005_zamowienia`, `scripts/{release.mjs,reseal.mjs,test-local.sh}`, `src/lib/{env,account,money,jobs,orders,operator}.ts`, API `auth/reset`, `auth/reset/nowe`, `auth/potwierdz`, `cron/zadania`, `leads`, `operator/oferty`, `operator/zamowienia/[id]`, `panel/sprawy/[id]`, `zamowienia/akceptuj`, `zamowienia/test-oplata`, strony `reset`, `reset/nowe`, `panel/sprawy`, `operator`, `oferta/[token]`, komponenty `CaseClose`, `Orders`, testy `tests/*.test.mjs` + `helpers.mjs`.
Zmienione główne: `src/lib/{bookings,payments,auth,crypto,http,notify,roles,demo}.ts`, `src/app/api/tpay/[slug]`, `public/[slug]/rezerwuj`, `panel/zespol/[id]`, `auth/logowanie`, `auth/rejestracja`, `components/BookingFlow.tsx`, `AuthForms.tsx`, `prisma/schema.prisma`, `vercel.json`, `package.json`. Usunięty: `scripts/migrate.mjs` (zastąpiony przez `release.mjs`). Ponad 40 plików stron i API zmieniło się tylko mechanicznie przy przejściu na Next 16 (asynchroniczne `params` i `cookies`).

## 8. Jak uruchomić lokalnie
```
npm ci
# Postgres 16 lokalnie, w .env DATABASE_URL=postgresql://…@localhost:5433/rezervly
npm run db:migrate            # tylko lokalnie (target=development, confirm=localhost)
DEMO_PASSWORD=… node --env-file=.env prisma/demo.mjs
npm run build && npx next start -p 3200
TEST_DATABASE_URL=postgresql://…/rezervly_test ./scripts/test-local.sh
```

## 9. Znane zależności z ostrzeżeniami
`npm audit`: `unzipper` (wysokie) i `uuid` (umiarkowane) przez bibliotekę `exceljs`. Używamy jej tylko do zapisu raportów Excel, nie rozpakowujemy przesłanych plików, więc luka „Zip Slip” nas nie dotyczy. Poprawka wymaga zmiany wersji `exceljs` z możliwymi zmianami w API. Do zrobienia osobno.
