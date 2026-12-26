# Wydanie, kopie i przywrócenie bazy (Rezervly)

## Środowiska
| Środowisko | Jak rozpoznawane | Baza | Bramka testowa | Reset demo |
|---|---|---|---|---|
| development | lokalnie (`NODE_ENV` ≠ production, brak `VERCEL_ENV`) | lokalny PostgreSQL | tak | tak |
| test | `REZERVLY_ENV=test` | lokalna baza testowa | tak | tak |
| preview | `VERCEL_ENV=preview` | **musi mieć własną bazę** (dziś: ta sama co produkcja, blokada wydania) | tak | tylko firma demo |
| production | `VERCEL_ENV=production` | Prisma Postgres „rezervly-baza” (fra1) | **tylko firma demo bez kluczy Tpay** | tylko firma demo |

Kod: `src/lib/env.ts` (`appEnv()`), `src/lib/payments.ts` (`testPayAllowed`, usunięty przełącznik `TEST_PAY=1`), `src/lib/demo.ts` (reset zatrzymuje się, gdy pod adresem demo jest zwykła firma).

Gałąź `claude/rezervly-wdrozenia` ma wyłączone automatyczne podglądy Vercel (`vercel.json → git.deploymentEnabled`).

## Build nie migruje bazy
`vercel-build` = `prisma generate && node scripts/release.mjs check && next build`.

`check` zatrzymuje build produkcyjny, gdy:
- baza ma niewdrożone migracje,
- brakuje `btree_gist` albo constraintu `booking_no_overlap` (ochrona przed podwójną rezerwacją).

## Jawne wydanie migracji
1. Kopia: `pg_dump -Fc -f kopia-RRRR-MM-DD.dump <adres bezpośredni>` (patrz niżej).
2. Migracja: `REZERVLY_ENV=production DATABASE_URL=<adres bezpośredni> node scripts/release.mjs migrate --target=production --confirm=<host bazy>`.
   Skrypt odmawia, gdy cel nie zgadza się ze środowiskiem, host nie zgadza się z `--confirm`, albo podgląd wskazuje bazę produkcyjną (`PRODUCTION_DB_HOST`).
3. Kontrola: po migracji skrypt sam sprawdza ochronę przed podwójną rezerwacją.
4. Dopiero potem push na `main` (build przejdzie kontrolę `check`).

Migracje muszą być zgodne wstecz (dodawanie kolumn z wartością domyślną, nowe tabele). Usuwanie kolumn dopiero w kolejnym wydaniu, gdy żaden kod ich nie czyta.

## Kopie i przywrócenie
Prisma Postgres Free nie daje gwarantowanych kopii punktowych. Procedura:
- kopia ręczna przed każdym wydaniem migracji i raz w tygodniu: `pg_dump -Fc`, przechowywana poza Vercel (np. dysk The Domain), nazwa z datą;
- przywrócenie: nowa pusta baza → `pg_restore -d <nowa> kopia.dump` → `node scripts/release.mjs check` na nowej bazie → porównanie liczby wierszy (Business, Booking, Voucher, VoucherUse, Sale) → przełączenie `DATABASE_URL` w Vercel.

### Próba odtworzenia (lokalnie, 26.12.2026)
- `pg_dump -Fc` bazy `rezervly`: 115 ms, 48 KB; `pg_restore` do `rezervly_kopia`: 191 ms.
- Liczby wierszy zgodne: Business 1/1, Booking 10/10, Voucher 2/2, VoucherUse 4/4, Sale 1/1.
- `release.mjs check` na kopii: migracje aktualne, ochrona jest.
- Po usunięciu `booking_no_overlap` z kopii: `check` zwraca błąd „Wydanie zablokowane” (exit 1).
- `migrate` z celem production w środowisku preview: odmowa. Preview z hostem produkcji: odmowa. Zły `--confirm`: odmowa.

## Wycofanie wydania
1. Kod: w Vercel „Promote” poprzedniego wdrożenia (Instant Rollback) albo `git revert` na `main`.
2. Baza: migracje zgodne wstecz nie wymagają cofania (stary kod działa na nowym schemacie). Gdy migracja zepsuła dane: przywrócenie z kopii sprzed wydania wg procedury wyżej, potem uzgodnienie rezerwacji i wpłat utworzonych od wydania (lista z `AuditLog` i Tpay).

## Migracje na tej gałęzi (stan 26.12, wieczór)
| Migracja | Co dodaje | Zgodna wstecz | Cofnięcie |
|---|---|---|---|
| 0003_bezpieczenstwo | User.sessionVersion, User.emailVerifiedAt, AuthToken, RateHit | tak (nowe kolumny z domyślną wartością, nowe tabele) | stary kod ignoruje nowe pola; tabel nie trzeba usuwać |
| 0004_pieniadze | Booking.idemKey (+ unikalny indeks z businessId), MoneyCase, PaymentEvent, Job, Lead | tak (kolumna NULL, nowe tabele) | jw.; ewentualnie `DROP TABLE "Lead","Job","PaymentEvent","MoneyCase"; ALTER TABLE "Booking" DROP COLUMN "idemKey";` dopiero po kopii |
| 0005_zamowienia | Offer, Order | tak (nowe tabele) | `DROP TABLE "Order","Offer";` po kopii |

Wszystkie trzy przeszły lokalnie `npm run db:migrate` i pełny zestaw testów na czystej bazie (`prisma migrate reset`). Na produkcji jeszcze nie były uruchamiane.

Nowe zmienne środowiskowe (żadna nie jest jeszcze ustawiona w Vercelu):
- `INTEGRATIONS_KEY` – osobny klucz szyfrowania kluczy Tpay/Fakturowni (po ustawieniu: `node scripts/reseal.mjs --zapisz`).
- `LEADS_TO` – adres, na który idą zapytania ze strony.
- `OPERATOR_EMAILS` – kto widzi /operator (lista po przecinku).
- `ORDERS_ENABLED=1` – włącza akceptację ofert online na produkcji. NIE ustawiać przed zatwierdzeniem cennika i regulaminu.
- Nowy cron `/api/cron/zadania` co 15 min (plan Pro na to pozwala).

## Premiera Founding Partners (gałąź claude/rezervly-premiera, 26.12 noc)
| Migracja | Co dodaje | Zgodna wstecz | Cofnięcie |
|---|---|---|---|
| 0006_premiera | Business.demoExpiresAt/demoLastCode/assistantOn/assistantFaq, Offer.program, nowe pola Lead, LeadEvent, LaunchConfig (wiersz „main”: FOUNDING_PARTNERS, 5 miejsc, warunki niezatwierdzone), LaunchChange, PartnerSeat, OnboardingTask, MetricDaily | tak (kolumny z domyślną wartością albo NULL, nowe tabele) | stary kod ignoruje; tabele usuwać dopiero po kopii |

Nowe zmienne (tylko nazwy; żadna nie jest ustawiona w Vercelu):
- `DEMO_SESSIONS=1` – włącza demo bez hasła (osobna firma na odwiedzającego). Bez niej /api/demo/* zwraca 503 i demo nie otwiera niczego innego.
- `LEGAL_DOCS_APPROVED=1` – bez niej formularze zgłoszeń na produkcji zwracają 503 (brak zatwierdzonej polityki prywatności i regulaminu).
- `PRICES_APPROVED=1` – bez niej tryb PUBLIC_LAUNCH nie pokazuje cen ani zakupu.
- `ORDERS_ENABLED=1` – jw. (akceptacja ofert online).
- `DEMO_MAX_ACTIVE` – opcjonalnie, górny limit aktywnych kopii demo (domyślnie 300).
- `AI_GATEWAY_API_KEY`, `ASSISTANT_MODEL` – opcjonalnie; bez nich asystent działa jako „Pomoc demo” (FAQ + dostępność).
- `SITE_URL` – adres strony produktu do podglądu trybów w /operator (domyślnie rezervly-strona.vercel.app).
- Nadal brak: `RESEND_API_KEY`, `SMSAPI_TOKEN`, `LEADS_TO`, `OPERATOR_EMAILS`, `INTEGRATIONS_KEY`, `APP_URL`.

### Kolejność publikacji (dopiero po osobnym poleceniu kuba)
1. Osobna baza dla Preview (blokada z raportu): w Vercel → Storage nowa baza Prisma Postgres Free, podpięta TYLKO do środowiska Preview; ustawić `PRODUCTION_DB_HOST` = host produkcji. Do tego czasu podglądy gałęzi zostają wyłączone w vercel.json.
2. Kopia produkcji (`pg_dump -Fc`), migracje 0003–0006 przez `release.mjs migrate --target=production --confirm=<host>`.
3. Zmienne: `OPERATOR_EMAILS`, `LEADS_TO`, `DEMO_SESSIONS=1`; `LEGAL_DOCS_APPROVED=1` dopiero po zatwierdzeniu dokumentów.
4. Scalenie claude/rezervly-premiera do main (wdrożenie silnika i panelu), odświeżenie wzorca demo (/api/demo/odswiez), potem rezervly-strona i gokart4you.
5. Kontrola po wydaniu: /api/premiera zwraca FOUNDING_PARTNERS i 0 z 5; „Otwórz panel właściciela” na gokart4you otwiera Dzisiaj bez hasła; /panel bez sesji przekierowuje do logowania; zgłoszenie testowe trafia do /operator; cron zwraca demosRemoved. Sprawdzić, czy silnik widzi prawdziwy adres gościa przez rewrite gokart4you (inaczej limit 60 nowych sesji na godzinę na IP jest wspólny dla wszystkich); twardy limit aktywnych kopii: `DEMO_MAX_ACTIVE` (domyślnie 300).

### Cofnięcie
- Najszybsze wyłączenie bez wdrażania: usunąć `DEMO_SESSIONS` (demo bez hasła znika), w /operator „Zamknij nabór wcześniej” albo tryb WAITLIST, usunąć `LEGAL_DOCS_APPROVED` (formularz przestaje przyjmować dane).
- Kod: Instant Rollback w Vercel do poprzedniego wdrożenia. Migracja 0006 jest zgodna wstecz, więc stary kod działa na nowej bazie.
