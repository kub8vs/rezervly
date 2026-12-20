# Rezervly

**Rezervly by The Domain**: rezerwacje i płatności wbudowane w stronę firmy. Jeden silnik dla wielu firm (multi-tenant), wyrósł z systemu 2Real Simracing.

## Co jest w środku
- **Rezerwacje** na stronie firmy (`/r/<firma>`, widget jedną linijką `public/widget.js`), wolne godziny z godzin otwarcia, dni wolnych, blokad i przerw.
- **Zero podwójnych rezerwacji**: `pg_advisory_xact_lock` na stanowisku + constraint `booking_no_overlap` (gdy baza ma btree_gist).
- **Płatności Tpay** (z 2Real): każda firma wkleja własne klucze w panelu (zaszyfrowane AES-GCM), pieniądze idą prosto do niej. Tryby: na miejscu / online z góry / klient wybiera. Termin czeka `holdMin` minut na płatność. Bez kluczy: bramka testowa `/platnosc/test/...` (poza produkcją albo z `TEST_PAY=1`).
- **Bony** (na kwotę albo usługę), sprzedaż w panelu i online `/r/<firma>/bon`, kod `RZ-XXXX-XXXX` wpisywany przy rezerwacji, zwrot na bon przy odwołaniu.
- **Kody rabatowe** (% albo zł, daty, limit użyć, „tylko panel”).
- **Przerwy** po usłudze (np. 15 min → 5 min, 60 min → 10 min) albo domyślna przerwa firmy.
- **Blokady** godzin (jedno albo wszystkie stanowiska) i dni wolne.
- **Raporty** miesięczne w panelu + Excel (przychód, VAT, usługi, obłożenie, płatności, bony, klienci).
- **Role**: Szef, Recepcja, Pracownik (swój grafik), Księgowość. Historia zmian (AuditLog).
- **Klienci**: karta klienta z historią i notatką, zakładana automatycznie po telefonie.

## Zmienne środowiskowe
- `DATABASE_URL` (Prisma Postgres / Neon / dowolny Postgres), opcjonalnie `DATABASE_URL_UNPOOLED` do migracji
- `AUTH_SECRET` (sesje i szyfrowanie kluczy Tpay), `APP_URL`
- opcjonalnie: `RESEND_API_KEY` + `MAIL_FROM`, `SMSAPI_TOKEN` + `SMS_FROM`, `CRON_SECRET`, `TEST_PAY=1` (bramka testowa na produkcji, np. firma demo)

## Lokalnie
```
npm i
npm run db:migrate
DEMO_PASSWORD=... npm run db:demo   # firma demo /r/demo
npm run dev                          # http://localhost:3200
```
