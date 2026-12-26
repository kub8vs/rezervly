# Strona Rezervly: premiera Founding Partners (masterprompt, 26–27.12.2026)

Gałąź: `claude/strona-founding-partners`, utworzona z `claude/rezervly-premiera` (2d2e3bd). Zmienia tylko `strona/` oraz jedną linię w głównym `vercel.json`, która wyłącza podgląd Vercel silnika dla tej gałęzi, bo silnik ma wspólną bazę z produkcją. Nic nie zostało opublikowane ani scalone.

Podgląd gałęzi (Vercel, projekt rezervly-strona): https://rezervly-strona-fxh5gf4ru-kubzxcs-projects.vercel.app. Na podglądzie API trybów jeszcze nie odpowiada, więc strona pokazuje tryb „brak API”, czyli demo i kontakt. Pozostałe tryby można obejrzeć przez `?podglad=FOUNDING_PARTNERS`, `?podglad=WAITLIST`, `?podglad=PUBLIC_LAUNCH` i `?podglad=BLAD`. Ten parametr działa tylko poza adresami produkcyjnymi, a na produkcji o trybie decyduje wyłącznie serwer.

## Stos

Statyczny HTML, CSS i JS bez builda. Projekt Vercel `rezervly-strona` ma root `strona/`, a `strona/vercel.json` ustawia cleanUrls. Strony nie przenosiłem do frameworka.

## Pliki

- `strona/index.html`: strona główna, napisana od nowa.
- `strona/founding-partners/index.html`: podstrona programu z tym samym formularzem.
- `strona/assets/site.css` i `strona/assets/site.js`: wspólny wygląd i logika. Tryby, licznik, formularz i FAQ są w `site.js`, a adresy w obiekcie `KONFIG`.
- `strona/assets/oferta.js`: dotychczasowy konfigurator pakietów. Obiekty `CENY`, `WERSJE` i `WDROZ` są przeniesione bez zmian i ładują się tylko w trybie PUBLIC_LAUNCH.
- `strona/assets/hero-w-*` (desktop), `hero-t-*` (tablet), `hero-m-*` (telefon), `demo-gosc.jpg` i `demo-panel.jpg`: obrazy, każdy w formacie webp i jpg.
- `strona/assets/fonts/`: Instrument Sans (SIL OFL 1.1, Google Fonts), zapasowy krój dla urządzeń bez Helvetica Neue. Ma polskie znaki.
- `strona/testy/e2e-premiera.mjs` i `wyniki-premiera-2026-12-27.json`: testy Playwright i ich wynik.
- Usunięte: `strona/testy/e2e.mjs` (47 sprawdzeń starej strony, przed zmianą wszystkie były OK) razem z jego wynikiem. Testował strukturę strony, której już nie ma. Wynik „przed” jest zapisany w plikach projektu.

## Higgsfield

Użyty naprawdę, przez MCP Higgsfield na koncie Kuby (plan basic). Przed użyciem było 40 kredytów. Powstały 3 generacje modelem nano_banana_3 po 0,75 kredytu, razem 2,25:

- 1a659699: telefon zasłaniał róg ekranu laptopa, odrzucone,
- 56e8d20b: telefon na podstawce, odrzucone,
- 23e5b38f: wybrane.

Prompt pochodzi z masterpromptu i dodaje „wyraźną przerwę między urządzeniami”. Model nie generował tekstu ani interfejsu, a ekrany zostały szare. Zdjęcie bazowe leży w plikach projektu: `rezervly/strona/higgsfield/`. Ekrany wstawiłem skryptem: maska z obszaru szarego ekranu, przekształcenie perspektywy i 3,5% odblasku. Zachowane zostały wycięcie w telefonie i zaokrąglone rogi.

- **Telefon:** prawdziwy zrzut gokart4you.vercel.app/rezerwacja (niedziela 27.12, wybrane Sport 3 i Sport 5).
- **Laptop, wersja tymczasowa:** makieta kalendarza w HTML z danymi przykładowymi. Pokazuje tę samą grupę (Sport 3 i Sport 5, 27.12, 14:00), ale nie jest zrzutem prawdziwego panelu. Do podmiany na zrzut nowego panelu po przebudowie. Obrazy odtwarza ponownie `compose.py` (zdjęcie, zrzut laptopa, zrzut telefonu).

## Hero: dwa warianty

Sprawdzone na 1366 × 768:

- **A, tekst po lewej i sprzęt po prawej:** tytuł, opis, oba przyciski i oba urządzenia mieszczą się na pierwszym ekranie.
- **B, krótki tytuł nad szerokim zdjęciem:** sprzęt zaczyna się dopiero przy dolnej krawędzi ekranu i telefonu nie widać.

Wybrałem wariant A, a wariant B usunąłem z kodu. Zrzuty obu są w plikach projektu. Żeby tekst miał miejsce bez szwu, zdjęcie jest po lewej rozszerzone o gładkie tło. Do 1180 px tekst stoi nad kadrem tabletu, a do 599 px nad osobnym kadrem telefonu.

## Tryby (z GET /api/premiera silnika)

- **FOUNDING_PARTNERS:**
  - pasek „Founding Partners · Przyjmujemy zgłoszenia od pięciu firm” z linkiem „Sprawdź warunki”,
  - sekcja „Pięć firm. Wspólny start.” z licznikiem z API (przyjęte, w finalizacji, wolne),
  - formularz zgłoszenia.
  - Gdy nie ma wolnych miejsc, a któreś jest w finalizacji, strona mówi to wprost i proponuje listę oczekujących.
- **WAITLIST:** wszystkie przyciski naboru zmieniają się na zapis na listę, a formularz pyta tylko o imię, e-mail i zgodę. Demo, realizacja 2Real i kontakt zostają.
- **PUBLIC_LAUNCH:** sekcja programu znika, a wraca dotychczasowy konfigurator z kwotami. Kwot nie zmieniałem.
- **Brak API lub błąd:** zostają demo i formularz kontaktu, a pasek, nabór i ceny są ukryte.

Warunki programu (10%, 12 miesięcy, 90 dni i pozostałe) pokazują się tylko wtedy, gdy przyjdą z API jako zatwierdzone. Do tego czasu strona podaje tylko ogólną informację.

## Formularz (POST /api/leads)

- **FOUNDING** ma 3 kroki:
  - Kontakt: imię, firma, e-mail, telefon (opcjonalnie), adres strony albo „nie mam strony”,
  - Obiekt: branża, sposób przyjmowania rezerwacji, liczba stanowisk (opcjonalnie),
  - Start: główny problem, termin, zgoda na rozmowy.
- **Szkic zgłoszenia** zostaje w `sessionStorage` po cofnięciu i po odświeżeniu, a znika po sukcesie.
- **Klucz idempotencji** obowiązuje na czas sesji, więc powtórka nie tworzy duplikatu.
- **Odpowiedzi serwera:**
  - 422: błąd przy polu, a jeśli pole jest w innym kroku, formularz cofa się do tego kroku,
  - 409: komunikat i przycisk zapisu na listę, dane zostają,
  - 429 i 503: komunikat, dane zostają,
  - błąd sieci lub 500: dane zostają.
- **Sukces** pokazuje numer zgłoszenia i kolejny krok, bez obiecywania czasu odpowiedzi.
- **CONTACT** to kontakt ogólny, dostępny niezależnie od naboru. Treść wiadomości idzie w polu `note`.
- **Na adresach produkcyjnych** formularz jest wyłączony, dopóki `KONFIG.prawne.polityka` nie wskazuje zatwierdzonej polityki prywatności. Serwer dodatkowo blokuje zapis (503 bez LEGAL_DOCS_APPROVED).

## Stare linki

`/#oferta` prowadzi do #founding-partners, a w PUBLIC_LAUNCH do #oferta. `/#kontakt` prowadzi do #zglos, `/#realizacja` do #2real, a `/#wdrozenie` do #jak.

## Testy (`node strona/testy/e2e-premiera.mjs <katalog>`)

Wynik z 27.12: 76 z 76 OK w Chromium (Playwright), na atrapie API uruchamianej przez test. Sprawdzają:

- szerokości 360, 390, 430, 768, 1024, 1366 × 768 i 1440 px: tytuł i przycisk na pierwszym ekranie, brak poziomego przewijania, wczytane zdjęcie, przyciski co najmniej 42 px,
- linki menu po wejściu z adresu oraz menu na telefonie z Escape,
- cele wejść do demo i rozdzielenie 2Real od demo,
- 4 tryby i ostatnie miejsce w finalizacji,
- stare linki,
- formularz: walidacja, cofanie, odświeżenie, 500, 429, 503, 422 z innego kroku, 409, podwójne wysłanie, treść żądania, brak danych osobowych w warstwie danych,
- kontakt i podstronę,
- klawiaturę i ograniczony ruch.

Czego nie sprawdziłem:

- WebKit: przeglądarka nie jest zainstalowana w tym środowisku, a instrukcje środowiska zabraniają instalowania Playwright.
- Fizyczny iPhone: nie testowałem.
- Prawdziwe `/api/premiera` i `/api/leads`: są na gałęzi silnika, a nie na produkcji.
- Przejście przez połączone demo: wejścia działają na gałęzi demo, nie na produkcji.

## Do zrobienia

1. Zrzut nowego panelu na laptop w hero i w `demo-panel.jpg`, po przebudowie panelu, z tą samą wizytą co na telefonie.
2. Adresy polityki prywatności i regulaminu w `KONFIG.prawne`.
3. Zatwierdzone warunki programu w konfiguracji silnika.
4. Sprawdzenie w Safari i na iPhonie.

## Wydanie i cofnięcie

- **Wydanie:** scalenie razem z silnikiem (`/api/premiera`, `/api/leads`) i demo (`/demo/gosc`, `/demo/wlasciciel`), dopiero po zatwierdzeniu dokumentów. Projekt rezervly-strona publikuje `main`.
- **Cofnięcie:** Instant Rollback w Vercel do poprzedniego wdrożenia rezervly-strona albo revert commita.
