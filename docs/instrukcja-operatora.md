# Instrukcja operatora Rezervly: Founding Partners (26.12.2026)

Miejsce: `/operator` w silniku (domain-rezerwacje). Wejście tylko dla adresów z `OPERATOR_EMAILS`, po zwykłym logowaniu. Sesja demo nigdy tu nie wpuszcza.

## Tryb strony (sekcja „Premiera”)
- **Founding Partners**: strona przyjmuje zgłoszenia. Licznik „X z 5 przyjętych” jest liczony z bazy.
- **Lista oczekujących**: przyciski naboru zmieniają się w zapis na listę. Demo i kontakt działają dalej.
- **Publiczny start**: przywraca konfigurator dopiero wtedy, gdy są ustawione `PRICES_APPROVED=1` i `ORDERS_ENABLED=1`. Bez nich strona nie pokazuje cen ani zakupu, nawet w tym trybie.
- „podgląd” przy każdym trybie otwiera stronę z `?podglad=TRYB`. Działa tylko dla zalogowanego operatora i niczego nie przełącza.
- Każda zmiana (tryb, liczba miejsc, czas rezerwacji miejsca, nabór, warunki) trafia do „Historii zmian trybu”.
- **Zamknij nabór wcześniej**: zgłoszenia FOUNDING dostają odmowę, a strona proponuje listę oczekujących.
- **Warunki programu**: „Zapisz jako szkic” trzyma je w ukryciu, „Zatwierdź i pokaż” publikuje na stronie. Szkic startowy: 10% rabatu na wdrożenie, cena abonamentu przez 12 miesięcy, 90 dni priorytetowej obsługi, kontakt z twórcą, wpływ na priorytety, wcześniejszy dostęp. Żaden punkt nie jest zatwierdzony.

## Jak przyznawane są miejsca
1. Zgłoszenie ze strony nie zajmuje miejsca.
2. Operator wysyła prywatną ofertę z zaznaczonym „Oferta w programie Founding Partners” (opcjonalnie z nr zgłoszenia). Wysłana oferta też nie zajmuje miejsca.
3. Klient przyjmuje ofertę. Miejsce jest wtedy **w finalizacji** przez „Rezerwację miejsca (h)”, domyślnie 72 h. Jeśli wolnych miejsc nie ma, klient dostaje komunikat i propozycję listy.
4. Potwierdzona wpłata za wdrożenie zamienia miejsce w **przyjęte**. Przy piątym przyjęciu strona sama przechodzi na listę oczekujących.
5. Wpłata po wygaśnięciu rezerwacji, gdy miejsc już nie ma: zamówienie dostaje etap „Wpłata bez miejsca”, a w sprawach (firma b2b) otwiera się sprawa do zwrotu. Konto nie powstaje.
6. Limitu nie da się obniżyć poniżej liczby przyjętych i finalizowanych miejsc. 2Real nie wlicza się do limitu.

Dopóki bramka jest testowa, wpłatę można zasymulować tylko poza produkcją.

## Zgłoszenia
- Filtry: rodzaj (Founding Partners, lista, kontakt) i status. Kolejność: najpierw te z najbliższym „kolejnym działaniem”.
- Statusy: Nowe → Zakwalifikowane → Po prezentacji → Prywatna oferta wysłana → Partner → Wdrożenie → Aktywny, a poza tym Lista oczekujących, Wstrzymane, Odrzucone, Anulowane.
- Opiekun, notatka i data kolejnego działania zapisują się same po wyjściu z pola. Każda zmiana trafia do „Historii”.
- Mail do zespołu idzie przez kolejkę z ponowieniami (wymaga `LEADS_TO` i `RESEND_API_KEY`). Zgłoszenie jest zapisane, zanim gość zobaczy potwierdzenie, więc brak maila niczego nie gubi.

## Po starcie firmy
Po oznaczeniu wdrożenia jako „Działa u klienta” w „Zadaniach po starcie” pojawia się 6 zadań: dni 1, 3, 7, 14, 21 i 30. Odhacza się je w kratce.

## Liczby
„Liczby (ostatnie 30 dni)” pokazują tylko zdarzenia zapisane w bazie: wejścia do demo jako gość i jako właściciel, udane rezerwacje demo, otwarcia asystenta, zapisy formularza, kwalifikacje, oferty, przyjęcia i aktywacje. Bez treści rozmów i bez danych kontaktowych. Rezerwacje w demo nie trafiają do raportów prawdziwych firm.

## Demo bez hasła
- Każdy odwiedzający dostaje własną kopię gokart4you (slug `gokart4you-xxxxxxxx`) na 4 godziny. Cron co 15 min usuwa wygasłe kopie.
- W demo symulowane są: płatności, zwroty, SMS i maile (tylko log), zaproszenia do zespołu, klucze Tpay i Fakturowni.
- Wyłączenie: usuń `DEMO_SESSIONS` w Vercelu. Demo pokaże wtedy komunikat i nie otworzy żadnego innego panelu.
