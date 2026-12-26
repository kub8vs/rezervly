# Wdrożenie nowej firmy: plan migracji i lista startowa

Prowadzi operator w `/operator` (kolejka wdrożeń). Etapy: Czeka na płatność → Konto założone → Konfiguracja → Przycisk na stronie → Przeniesienie danych → Szkolenie → Działa u klienta. Etap „Działa” da się ustawić dopiero, gdy cała lista startowa jest odhaczona.

## Przeniesienie danych (np. z Booksy)
Automatycznego importu z Booksy nie ma. Booksy nie daje publicznego API do eksportu, więc pracujemy na pliku, który klient sam pobierze ze swojego konta.
1. Klient eksportuje listę klientów (CSV/Excel) i, jeśli może, przyszłe wizyty. Nie prosimy o hasło do Booksy ani o dostęp do konta.
2. Operator sprawdza zgodę: dane klientów przenosimy tylko na podstawie umowy powierzenia z firmą (RODO). Bez niej nie importujemy.
3. Klienci: import do „Klienci” (imię, telefon, mail, notatka). Przyszłe wizyty: wpisujemy w panelu jako rezerwacje „z telefonu”, od najbliższej daty, i porównujemy liczbę z eksportem.
4. Bony z poprzedniego systemu: wpisujemy jako bony sprzedane na miejscu z tym samym saldem i datą ważności; stary kod zapisujemy w notatce.
5. Bez równoległych rezerwacji w dwóch systemach (ryzyko podwójnych terminów). Ustalamy dzień i godzinę przełączenia: klient wyłącza przyjmowanie nowych rezerwacji w Booksy, my przenosimy wizyty, które przyszły do tej chwili, sprawdzamy liczbę z eksportem i dopiero wtedy włączamy przycisk Rezervly na stronie. Stare wizyty z Booksy klient obsługuje do końca, ale nowych już tam nie przyjmuje.
6. Dane 2Real nie są migrowane (zostają w swoim systemie).

## Lista startowa (te same punkty co w /operator)
- Usługi, czasy i ceny wpisane i sprawdzone z klientem
- Godziny otwarcia, przerwy i dni wolne
- Stanowiska / pracownicy i role w zespole
- Płatności: klient sam wpisał klucze Tpay albo wybrał „na miejscu” (nigdy nie wpisujemy kluczy za klienta)
- Regulamin i polityka prywatności klienta podpięte na stronie rezerwacji
- Przycisk lub link na stronie klienta, sprawdzony na telefonie (kod `<script … widget.js data-firma=…>`, link `/r/<firma>` i kod QR są na karcie zamówienia)
- Rezerwacja testowa od początku do końca (i odwołanie)
- SMS i maile włączone po stronie Rezervly i sprawdzone
- Szkolenie zrobione, instrukcja i procedury „Co zrobić, jeżeli…” przekazane

Bez zgody klienta niczego nie publikujemy na jego stronie.
