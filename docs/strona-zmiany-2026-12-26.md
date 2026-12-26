# Strona sprzedażowa: zmiany z 26.12.2026 (punkt 2 instrukcji)

Gałąź: `claude/strona-plan-wdrozenia` (z `strona-produktu` + aktualny `main`). Nic nie zostało opublikowane. Na żywo (https://rezervly-strona.vercel.app) nadal stoi wersja z 20.12.

## Zmienione pliki

- `strona/index.html`: nowa wersja strony (jeden plik, bez builda).
- `strona/testy/e2e.mjs`: testy w przeglądarce (Chrome bez okna) z atrapą endpointu `/api/leads`.
- `strona/testy/wyniki-2026-12-26.json`: wynik testów.
- `docs/strona-zmiany-2026-12-26.md`: ten opis.

Zrzuty ekranu są w plikach projektu: `rezervly/strona/zrzuty-2026-12-26/`.

## Co się zmieniło na stronie

Zostały: granatowo-błękitny gradient, Helvetica Neue, kropki w tle reagujące na kursor i pulpit demo. Sam pulpit jest teraz opcją pod przyciskiem „Pokaż pulpit demo”.

1. **Pierwszy ekran** nie ma już kurtyny na wejściu, więc treść widać od razu.
   - H1: „Rezerwacje online na Twojej stronie”, opis z instrukcji.
   - CTA: „Wypróbuj rezerwację” i „Zobacz, jak wdrażamy”.
   - Obok tekstu jest telefon z rezerwacją i komputer z grafikiem recepcji, z podpisem „Dane przykładowe”.
2. **Kolejność sekcji:** pierwszy ekran → demo grupy → realizacja 2Real → trzy kroki wdrożenia → funkcje → oferta → FAQ → kontakt.
3. **Demo grupy:**
   - Gość wybiera dwa gokarty. Widzi tylko godziny, w których oba są wolne, i składa rezerwację.
   - Recepcja widzi tę rezerwację w obu kolumnach grafiku i dostaje kartę „Nowa rezerwacja grupy”.
   - Na telefonie widoki są na kartach „Gość / Recepcja”, a po rezerwacji strona sama przełącza na kartę Recepcja.
   - Wszystko jest podpisane jako przykład, bez płatności i bez wysyłki.
   - Obok jest link do prawdziwego demo na silniku: https://gokart4you.vercel.app (płatność „Na miejscu”).
4. **2Real** jest opisany jako osobny projekt The Domain, z którego wyrósł Rezervly.
   - Usunięte: imię właściciela, „każda jazda…”, statystyki i sugestia, że 2Real działa na silniku Rezervly.
   - Sekcja wywiadu `#wywiad` jest w kodzie, ale ukryta do czasu, aż będzie zatwierdzony materiał.
5. **Funkcje:** 12 kart ze statusem z `docs/rezervly-audit.md`. Mają albo status „Działa”, albo „Wymaga konta” (Tpay, maile i SMS, Fakturownia).
6. **Oferta:**
   - Usunięte: „Najczęściej”, porównanie 45% z Booksy, „migracja z Booksy gratis” oraz obietnica przyszłych funkcji w każdej wersji.
   - AI i aplikacja (PWA) mają oznaczenie „W przygotowaniu”.
   - Pomysły w „Na wymiar” mają dopisek, że jeszcze nie działają i są wyceniane osobno.
   - Jest wyjaśnienie, czym prowizja Rezervly (0 zł) różni się od opłaty operatora płatności.
   - Koszty są podane w osobnych kategoriach: wdrożenie, abonament, prowizja Rezervly i opłaty operatora.
   - **Kwot nie zmieniałem** (obiekt `CENY`).
7. **Wdrożenie:** domyślnie zaznaczone jest „Wdrożenie przez Rezervly”, a alternatywą jest „Mam opiekuna strony”. Wysyłka plików do właściciela zniknęła.
   - Przy opiekunie strony widnieje „do ustalenia”, bo dawne „0 zł” dotyczyło wysyłki plików i nikt go nie zatwierdził.
8. **Wybór klienta:**
   - Wersja, okres rozliczeń i tryb wdrożenia zapisują się w `localStorage` (`rezervly.wybor.v1`). Zostają po odświeżeniu i powrocie.
   - Formularz pokazuje ten wybór i nie pyta o niego drugi raz.
   - Bez wyboru żadna wersja nie jest zaznaczona.
9. **Kalkulator** jest zdjęty ze strony razem ze spadkiem nieobecności o 75%. Flaga `KONFIG.kalkulatorZatwierdzony=false` czeka na zatwierdzone założenia.
10. **FAQ:** odpowiedzi poprawione.
    - Brak sugestii dwóch kalendarzy bez synchronizacji. Na czas przełączenia jest jedno miejsce przyjmowania rezerwacji.
    - Czas blokady terminu zależy od ustawień panelu.
    - Wprost napisane, że importu z Booksy, AI i aplikacji jeszcze nie ma.
    - Prośba o opinię idzie do każdego gościa.
11. **Kontakt „Poproś o plan wdrożenia”:**
    - Pola: imię, e-mail, adres strony albo zaznaczenie „Nie mam jeszcze strony” (jedno z dwóch, tak jak waliduje silnik), opcjonalna uwaga. Do tego ukryte pole przeciw botom.
    - Formularz wysyła `POST` na `KONFIG.leadUrl` (`/api/leads` silnika, kształt uzgodniony z wątkiem silnika). Treść żądania: wybór klienta, `utm` i `idempotencyKey` z `sessionStorage`.
    - Sukces pokazuje dopiero po odpowiedzi 201 albo 200 z `id`. Przy 422 błąd pojawia się przy polu, przy 429 jest komunikat o limicie. Przy błędzie serwera albo braku sieci dane zostają w formularzu.
    - Podwójne kliknięcie wysyła tylko jedno żądanie.
12. **Zdarzenia** trafiają do `window.dataLayer`, bez danych osobowych:
    - na stronie: `demo_started`, `demo_completed`, `plan_selected`, `lead_saved`;
    - po stronie silnika: `offer_accepted`, `setup_paid`, `site_live`, `first_booking`.
13. **Dostępność:**
    - Link „Przejdź do treści” i widoczny fokus.
    - Wybór wersji, wdrożenia i kart demo działa strzałkami.
    - Komunikaty idą przez `aria-live`.
    - Przy `prefers-reduced-motion` cała treść jest widoczna bez animacji, a bez JS sekcje się nie chowają.

## Konfiguracja (`KONFIG` na początku skryptu)

`leadUrl`, `demoUrl`, `prawne.polityka` i `prawne.regulamin` (puste = brak odnośników), `analyticsUrl` (puste = tylko `dataLayer`), `kalkulatorZatwierdzony`.

## Testy

Uruchomienie: `node strona/testy/e2e.mjs $(pwd)/strona/index.html /tmp/zrzuty`. Potrzebny jest Chrome jako `google-chrome` i Node 22. Atrapa endpointu startuje na porcie 8787.

Wynik z 26.12: **47 z 47 sprawdzeń OK** przy szerokości 1440, 768, 390 i 360 px.

- Pierwszy ekran bez intro i brak poziomego przewijania.
- Demo grupy od wyboru do wyniku w recepcji, karty na telefonie i pulpit jako opcja.
- Brak domyślnego planu oraz zmiana planu, okresu i wdrożenia z zachowaniem po odświeżeniu i powrocie.
- Klawiatura i fokus.
- Formularz w przypadkach:
  - brak maila i brak strony;
  - serwer niedostępny, czyli niedostępny operator;
  - błędy 500, 422 i 429;
  - sukces i duplikat (jedno żądanie);
  - ponowienie z tym samym kluczem;
  - UTM.
- Zdarzenia bez danych osobowych i reduced motion.
- Brak błędów JS.

Czego te testy nie obejmują:

- Formularz był testowany na atrapie, nie na prawdziwym `/api/leads`. Endpoint jest na gałęzi silnika `claude/rezervly-wdrozenia` (nie na produkcji). Treść żądania porównałem z jego schematem w `src/app/api/leads/route.ts` i pola się zgadzają.
- „Brak CMS”, „duplikat wpłaty” i „odmowa akceptacji” dotyczą modułu zamówienia (punkt 3) w silniku. Strona sprzedażowa ich nie obsługuje.
- Nie sprawdzono czytnika ekranu ani Safari na iPhonie.

## Blokady publikacji

1. **Endpoint `/api/leads`** jest na gałęzi silnika, ale wejdzie na produkcję dopiero po scaleniu z migracją 0004 (zgoda Kuby). Trzeba też ustawić `LEADS_TO`, żeby mail o zapytaniu docierał. Do tego czasu formularz pokaże błąd i zachowa dane.
2. **Brak dokumentów prawnych:** polityka prywatności (administrator danych) i regulamin. Bez nich formularz nie powinien zbierać danych na żywo.
3. **Zgoda 2Real** na zakres użycia marki, linku i opisu projektu. Imię właściciela i cytaty są usunięte.
4. **Cennik, nazwy wersji, warunki** (2 miesiące gratis, minimum 6 miesięcy) i kwota dla opcji „Mam opiekuna strony”: decyzja Kuby.

## Wydanie i wycofanie

- **Wydanie:** po usunięciu blokad scalić gałąź do `main` (albo `strona-produktu`). Projekt Vercel `rezervly-strona` (root `strona/`) podaje plik statycznie.
- **Wycofanie:** ponowne wdrożenie poprzedniego wdrożenia w Vercel (Instant Rollback) albo revert commita.
