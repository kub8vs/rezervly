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
