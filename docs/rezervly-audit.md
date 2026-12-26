# Rezervly: audyt funkcji (stan 26.12.2026, 21:20, main f64f758)

Audyt bez zmian kodu, zrobiony przed pracami z instrukcji. Źródła: kod `kub8vs/rezervly` (main), 2Real `kub8vs/tirenders` (tylko odczyt), strona sprzedażowa `strona/index.html` z gałęzi `strona-produktu` (232dbf5), Vercel (zespół kubzxcs-projects ma **plan Pro**, sprawdzone przez API 26.12; wcześniejsza notatka o planie Hobby była błędna).

Statusy:
- **działa**: jest w kodzie i ma test lokalny lub na żywo,
- **demo**: działa tylko w trybie demonstracyjnym albo na bramce testowej,
- **wymaga kluczy**: kod jest, ale bez kluczy firmy/integracji nic nie wychodzi (SMS, mail, Tpay, Fakturownia),
- **plan**: nie ma w kodzie,
- **brak dowodu**: kod jest, ale brak testu potwierdzającego działanie.

Priorytet: P0 blokuje pilotaż, P1 do zrobienia przed pilotażem, P2 przed produkcją, P3 później.

## A. Rezerwacja przez gościa

| Funkcja | 2Real | Rezervly | Obietnica strony | Dowód (plik, test) | Różnica | Status | Prio |
|---|---|---|---|---|---|---|---|
| Wybór usługi, dnia, godziny | tak | tak | tak | `src/components/BookingFlow.tsx`, `lib/slots.ts`; test przeglądarką 26.12 | brak | działa | – |
| Kilka stanowisk w jednej rezerwacji, jedna płatność | tak (symulatory) | tak (groupId) | „realny scenariusz grupy” | `lib/bookings.ts createBooking`; test API 3 stanowiska + Playwright ×3 | brak | działa | – |
| Blokada podwójnej rezerwacji | advisory lock + EXCLUDE | to samo, `booking_no_overlap` (btree_gist) | pośrednio | `prisma/migrations/0001…`, test 6 równoległych (20.12) | brak kontroli obecności constraintu przed wydaniem | działa | P1 |
| Cena zależna od stanowiska | tak | tak (ResourcePrice) | nie | `lib/pricing.ts priceMap`, test wyceny 26.12 | brak | działa | – |
| Rabat grupowy i promocje godzinowe | tak (stałe w kodzie) | tak (konfiguracja firmy, wygrywa większy) | nie wprost | `lib/pricing.ts autoDiscount`; test: grupa 10% vs promo 20% → 20% | reguła łączenia inna niż w 2Real? do porównania (pkt 1.6) | działa | P1 |
| Kod rabatowy i bon przy rezerwacji | tak | tak | tak | `quoteGroup`, `takeFromVoucher` | podział bonu na linie inny niż w 2Real | działa | – |
| Płatność online Tpay | tak (prawdziwa) | kod z 2Real, klucze per firma | tak (BLIK, karta, Apple/Google Pay) | `lib/payments.ts`; brak testu sandboxu Tpay w Rezervly | weryfikacja kwoty w potwierdzeniu nie jest sprawdzana | wymaga kluczy, brak dowodu | P0 |
| Bramka testowa | – | tak | – | `app/api/test-pay`; `testPayAllowed` (demo lub nie-produkcja lub TEST_PAY=1) | – | demo | – |
| Faktura na firmę przy rezerwacji/bonie | tak (Fakturownia 2Real) | tak (Fakturownia każdej firmy) | strona nie obiecuje wprost | `lib/invoices.ts`; test tylko ścieżki „brak połączenia” | brak testu z kontem testowym Fakturowni | wymaga kluczy, brak dowodu | P2 |
| Zmiana terminu przez gościa | tak | tak (grupa w całości) | tak | `api/public/[slug]/zmien`, `RescheduleButton`; test API 26.12 | brak | działa | – |
| Odwołanie przez gościa + zwrot online | tak | tak | tak | `cancelBooking`; test: płatność na miejscu → zwrot 0 | zwrot online bez kolejki ponowień | brak dowodu (Tpay) | P1 |
| Potwierdzenie i przypomnienie SMS/mail | tak (SMSAPI, Resend) | kod jest | **tak** („Potwierdzenie mailem i SMS”, „Przypomnienie SMS”) | `lib/notify.ts`; NotificationLog = DEV | brak kluczy SMSAPI i Resend na produkcji | wymaga kluczy | P0 (obietnica) |
| Przypomnienie 2 h przed | tak | brak (cron raz dziennie) | „Przypomnienie SMS przed wizytą” | `vercel.json` | plan Pro pozwala na cron co godzinę | plan | P2 |
| Widget na stronie klienta | – | `public/widget.js` + `/r/[slug]?embed=1` | tak | brak testu między domenami i powrotu z Tpay na telefonie | | brak dowodu | P1 |
| PL/EN | PL/EN | tylko PL | nie | – | brak EN | plan | P3 |

## B. Panel (recepcja, szef, księgowość, pracownik)

| Funkcja | 2Real | Rezervly | Obietnica strony | Dowód | Różnica | Status | Prio |
|---|---|---|---|---|---|---|---|
| Tablica dnia, karta rezerwacji | tak | tak | tak | `app/panel/page.tsx`, `rezerwacje/[id]`; zrzuty 26.12 | brak | działa | – |
| Rezerwacja z telefonu + link do zapłaty SMS | tak | tak | – | `AddBooking.tsx`, `notifyPayLink` | link wychodzi tylko z kluczem SMSAPI | wymaga kluczy | P1 |
| Kalendarz dnia, wydruk dnia (plan awaryjny) | tak | tak | tak | `panel/kalendarz`, `panel/wydruk` | brak planu na papier bez internetu (PDF z wyprzedzeniem) | działa | P2 |
| Blokady, dni zamknięte, przerwy, serwis | tak | tak | tak | `lib/closures.ts`, `panel/blokady` | brak | działa | – |
| Sprzedaż na miejscu | tak | tak | – | `panel/sprzedaz`; test API | brak fiskalizacji (kasa) | działa | – |
| Bony: sprzedaż, karta bonu, wykorzystanie | tak (druk karty) | tak, bez wydruku karty bonu | tak | `lib/vouchers.ts`, `r/[slug]/bon/[id]` | brak druku karty bonu | działa częściowo | P2 |
| Finanse, rozliczenia, Excel | tak | tak | „raporty” | `lib/finance.ts`, `lib/report.ts` | **dwa różne źródła wyliczeń** (finance wg daty wpłaty, report wg daty wizyty) | działa, niespójne | P1 |
| Historia zmian, log powiadomień | tak | tak | – | `AuditLog`, `NotificationLog` | brak | działa | – |
| Role: szef, recepcja, pracownik, księgowość | tak (stałe) | tak (`lib/roles.ts`) | tak | brak automatycznego testu macierzy ról | | brak dowodu | P1 |
| Fiskalizacja (kasa fiskalna) | brak w 2Real | brak | nie | – | – | plan | P3 |

## C. Bezpieczeństwo i działanie

| Obszar | Stan | Dowód | Ryzyko | Prio |
|---|---|---|---|---|
| Izolacja firm | `businessId` z sesji w każdej trasie panelu, publiczne po `slug` | przegląd tras `app/api/panel/**` | brak automatycznego testu dwóch firm | P1 |
| Sesje | podpisane HMAC (AUTH_SECRET), 30 dni | `lib/auth.ts` | **brak odwołania sesji** po zmianie hasła lub odebraniu roli (cookie żyje 30 dni, sprawdzane tylko `active`) | P1 |
| Reset hasła, potwierdzenie maila | brak | – | właściciel bez dostępu nie odzyska konta | P1 |
| Limity zapytań | w pamięci instancji | `lib/http.ts limited` | na wielu instancjach limit nie działa | P2 |
| Szyfrowanie kluczy integracji | AES-GCM z klucza wyprowadzonego z AUTH_SECRET | `lib/crypto.ts` | rotacja AUTH_SECRET = utrata kluczy Tpay/Fakturowni | P1 |
| Potwierdzenie płatności Tpay | podpis md5 + odpytanie API | `app/api/tpay/[slug]` | **kwota i waluta nie są porównywane** z należnością | P0 |
| Migracje | od 26.12 tylko gdy `VERCEL_ENV=production`, nadal przy każdym buildzie produkcji | `scripts/migrate.mjs` (stan przed pracami) | brak jawnego wydania i kontroli constraintu | P1 |
| Środowiska | Preview i Production mają tę samą bazę | Vercel env | podgląd pisze do bazy produkcyjnej | P0 |
| Next.js | 14.2.x | `package.json` | do sprawdzenia wsparcie i poprawki bezpieczeństwa | P2 |
| CI, testy automatyczne | brak | – | regresje wychodzą dopiero na żywo | P1 |
| Kopie bazy | Prisma Postgres Free: brak gwarantowanych kopii | – | brak procedury przywrócenia | P1 |

## D. Obietnice strony sprzedażowej bez pokrycia (do wycofania lub oznaczenia „w planie”)

| Obietnica | Gdzie | Stan w systemie |
|---|---|---|
| „Asystent AI”, „Czat AI odpowiada z Twojego regulaminu”, „AI w panelu”, „Zapytaj AI” | hero, sekcja Pro, demo | **plan**: brak kodu AI |
| „Aplikacja z Twoim logo”, ikona na ekranie (PWA) | sekcja Plus | **plan**: brak manifestu PWA i powiadomień push |
| „Przenosimy klientów z Booksy” | wdrożenie | **plan**: brak importu |
| „Potwierdzenie mailem i SMS”, „Przypomnienie SMS” | scenariusz | **wymaga kluczy** (SMSAPI, Resend) |
| „każda jazda jest tam rezerwowana i opłacana na stronie” (2Real) | sekcja Klienci | 2Real to osobny projekt, nie silnik Rezervly; zdanie do zmiany |
| Kalkulator: prowizje, nieobecności | sekcja kalkulatora | założenia nieudokumentowane, wynik do ukrycia bez zatwierdzonych parametrów |
| „Odpisujemy w ciągu jednego dnia roboczego” | kontakt | formularz to tylko komunikat w przeglądarce, **brak zapisu zapytania** |
| Odsyłacze prawne (regulamin, RODO) | stopka | brak dokumentów |

## E. Plan prac (kolejność z instrukcji)
1. Środowiska i wydanie (1.1), sesje i izolacja z testami (1.2), rezerwacje i idempotencja (1.3), pieniądze (1.4–1.6).
2. Endpoint zapisu zapytań ze strony (dla wątku strony), moduł zamówienia i wdrożenia B2B w trybie testowym (3).
3. Testy z punktu 4 na lokalnym PostgreSQL i raport `docs/raport-wdrozenia.md`.
