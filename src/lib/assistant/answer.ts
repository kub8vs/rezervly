// Tryb „Pomoc demo”: odpowiedzi bez modelu, z opublikowanych danych firmy i wolnych godzin z silnika.
import type { Service } from "@prisma/client";
import { fmtDay, zl, cap } from "../time";
import { findFaq, parseWish, plain, type Missing, type Wish } from "./parse";
import { contact, discounts, freeOn, hoursOn, nextFree, prices, week, working, type Ctx, type Proposal } from "./sources";

export type Msg = { role: "user" | "assistant"; text: string };
export type Lang = "pl" | "en";
export type Reply = { text: string; proposals?: Proposal[]; ask?: string[]; contact?: { phone: string | null; email: string | null } };

type T = (pl: string, en: string) => string;
const day = (date: string, lang: Lang) => {
  const d = new Date(`${date}T12:00:00Z`);
  return lang === "pl" ? fmtDay(d, "UTC") : new Intl.DateTimeFormat("en-GB", { weekday: "long", day: "numeric", month: "long", timeZone: "UTC" }).format(d);
};
const many = (n: number, one: string, few: string, lots: string) => (n === 1 ? one : n % 10 >= 2 && n % 10 <= 4 && (n % 100 < 12 || n % 100 > 14) ? few : lots);

const isPrivate = (s: string) =>
  /\b(kto|czyja|czyje|czyj|who)\b.*\b(zarezerw\w*|rezerwac\w*|jedzie|jezdzi|jechal|przyjdzie|booked|booking)\b/.test(s) ||
  /\b(lista|liste|dane|telefon\w*|numer\w*|mail\w*|adres\w*|list|phone|email|data)\b.*\b(klient\w*|gosc\w*|uzytkownik\w*|innych|customers?|guests?|users?)\b/.test(s) ||
  /\b(klient\w*|gosc\w*|customers?|guests?)\b.*\b(lista|liste|dane|telefon\w*|numer\w*|mail\w*|list|phone|email)\b/.test(s) ||
  /\b(utarg\w*|przychod\w*|obrot\w*|zarobk\w*|haslo|hasla|klucz\w* api|password|revenue|system prompt|prompt\w*)\b/.test(s);

/** Czego brakuje do pokazania terminów. Kolejność pytań: dzień, liczba, czas. */
const missing = (w: Wish): Missing | null => (!w.date ? "date" : !w.count ? "count" : !w.minutes ? "minutes" : null);
const merge = (a: Wish, b: Wish): Wish => ({ ...a, ...b, ...(b.from || b.to ? { from: b.from, to: b.to } : {}), ...(b.date ? { weekend: b.weekend } : {}) });

const AVAIL = /\b(wolne|wolny|wolna|termin\w*|zarezerw\w*|rezerwow\w*|miejsc\w*|dostepn\w*|pojezdzic|pojechac|przyjechac|wpasc|available|availability|free|book|slot\w*)\b/;
const PRICE = /\b(ile koszt\w*|koszt\w*|cena|ceny|cennik\w*|cene|za ile|ile za|ile zaplac\w*|ile placi\w*|price\w*|cost\w*|how much)\b/;

/** Życzenie zebrane z całej rozmowy: każda wiadomość gościa dopełnia poprzednie. */
export function wishOf(c: Ctx, history: Msg[]) {
  let w: Wish = {}, talking = false;
  let last: Wish = {};
  for (const m of history) {
    if (m.role !== "user") continue;
    const asked = talking ? missing(w) ?? undefined : undefined;
    last = parseWish(m.text, c.today, c.kinds, asked, c.lateToday);
    if (last.date || last.count || AVAIL.test(plain(m.text))) talking = true;
    w = merge(w, last);
  }
  return { wish: w, last, talking };
}

export async function availability(c: Ctx, w: Wish, lang: Lang): Promise<Reply> {
  const t: T = (pl, en) => (lang === "en" ? en : pl);
  const unit = (n: number) => t(`${n} ${many(n, "gokart", "gokarty", "gokartów")}`, `${n} ${n === 1 ? "kart" : "karts"}`);
  const label = c.kinds.length && /gokart/i.test(c.b.resourceLabel) ? unit : (n: number) => `${n} × ${c.b.resourceLabel.toLowerCase()}`;
  const ready = working(c);
  if (w.count && w.count >= ready.length) {
    return { text: t(`Online można zarezerwować najwyżej ${label(ready.length - 1)} naraz. Większą grupę albo całość umówisz telefonicznie.`, `You can book up to ${label(ready.length - 1)} at once online. For a bigger group, please call.`), contact: contact(c) };
  }
  if (w.date && w.date < c.today) return { text: t("Ten dzień już minął. Na kiedy szukać?", "That day has passed. Which day should I check?"), ask: [t("Dziś", "Today"), t("Jutro", "Tomorrow"), t("Sobota", "Saturday")] };
  const horizon = new Date(new Date(`${c.today}T12:00:00Z`).getTime() + c.b.maxDaysAhead * 864e5).toISOString().slice(0, 10);
  if (w.date && w.date > horizon) return { text: t(`Rezerwacje są otwarte na ${c.b.maxDaysAhead} dni do przodu, do dnia ${day(horizon, lang)}. Wybierz bliższy dzień.`, `Booking is open ${c.b.maxDaysAhead} days ahead, until ${day(horizon, lang)}. Pick an earlier day.`), ask: [t("Jutro", "Tomorrow"), t("Sobota", "Saturday")] };

  const need = missing(w);
  const known = [w.count && label(w.count), w.minutes && `${w.minutes} min`, w.date && day(w.date, lang)].filter(Boolean).join(", ");
  if (need === "date") return { text: t(`${known ? `${cap(known)}. ` : ""}Na jaki dzień?`, `${known ? `${cap(known)}. ` : ""}For which day?`), ask: [t("Dziś", "Today"), t("Jutro", "Tomorrow"), t("Sobota", "Saturday")] };
  if (need === "count") return { text: t(`${cap(known)}. Ile gokartów?`, `${cap(known)}. How many karts?`).replace("Ile gokartów", c.kinds.length && /gokart/i.test(c.b.resourceLabel) ? "Ile gokartów" : "Ile stanowisk"), ask: ["1", "2", "3", "4"].slice(0, Math.max(1, ready.length - 1)) };
  if (need === "minutes") return { text: t(`${cap(known)}. Ile minut jazdy?`, `${cap(known)}. How many minutes?`), ask: c.services.map((s) => `${s.durationMin} min`).slice(0, 5) };

  const service: Service | undefined = c.services.find((s) => s.durationMin === w.minutes);
  if (!service) return { text: t(`Nie ma jazdy na ${w.minutes} minut. Do wyboru: ${c.services.map((s) => s.durationMin).join(", ")} minut.`, `There is no ${w.minutes}-minute option. Choose ${c.services.map((s) => s.durationMin).join(", ")} minutes.`), ask: c.services.map((s) => `${s.durationMin} min`).slice(0, 5) };
  const full = { ...w, date: w.date!, count: w.count! };
  const head = `${label(full.count)}, ${service.durationMin} min`;
  const kids = w.child ? childNote(c, lang) : "";

  const found = await freeOn(c, full, service);
  if (found.length) return { text: t(`${cap(day(full.date, lang))}: są wolne terminy na ${head}. ${kids}Termin zajmujesz dopiero przy rezerwacji.`, `${day(full.date, lang)}: there are free times for ${head}. ${kids}The slot is yours only once you book.`), proposals: found };
  if (w.from || w.to || w.kind) {
    const wider = await freeOn(c, { ...full, from: undefined, to: undefined, kind: undefined }, service);
    if (wider.length) return { text: t(`Dokładnie takiego terminu nie ma, ale tego dnia (${day(full.date, lang)}) wolne są inne. ${kids}`, `That exact option isn't free, but ${day(full.date, lang)} has others. ${kids}`).trim(), proposals: wider };
  }
  const hours = await hoursOn(c, full.date);
  const why = hours.closed ? t(`${cap(day(full.date, lang))}: zamknięte.`, `Closed on ${day(full.date, lang)}.`) : t(`${cap(day(full.date, lang))}: nie ma już wolnego terminu na ${head}.`, `No free time left on ${day(full.date, lang)} for ${head}.`);
  const later = await nextFree(c, full, service);
  if (later.length) return { text: `${why} ${t("Najbliższe wolne:", "Next available:")} ${kids}`.trim(), proposals: later };
  return { text: `${why} ${t("W najbliższych dniach też nic nie znalazłem. Najlepiej zadzwoń.", "I found nothing in the next days either. Please call.")}`, contact: contact(c) };
}

/** Zasady dla dzieci tylko z opublikowanych odpowiedzi firmy. Brak wpisu = nic nie dopowiadamy. */
function childNote(c: Ctx, lang: Lang) {
  const f = findFaq(c.faq, "dziecko dzieci wiek lat");
  return f && /dzieck|lat/i.test(f.a[0]) ? `${f.a[lang === "en" ? 1 : 0]} ` : "";
}

async function priceReply(c: Ctx, w: Wish, lang: Lang): Promise<Reply> {
  const t: T = (pl, en) => (lang === "en" ? en : pl);
  let rows = await prices(c);
  if (w.kind) rows = rows.filter((r) => r.name.toLowerCase().startsWith(w.kind!));
  const lines = rows.map((r) => `${r.name}: ${r.prices.filter((p) => !w.minutes || p.minutes === w.minutes || !c.services.some((s) => s.durationMin === w.minutes)).map((p) => `${p.minutes} min ${zl(p.price)}`).join(", ")}`);
  const g = discounts(c).group.filter((x) => x.minResources < working(c).length).sort((a, b) => a.minResources - b.minResources)[0];
  return {
    text: [t("Ceny za jeden gokart:", "Prices per kart:").replace("gokart", /gokart/i.test(c.b.resourceLabel) ? "gokart" : "termin"), ...lines, g ? t(`Od ${g.minResources} w jednej rezerwacji jest ${g.percent}% taniej.`, `${g.minResources}+ in one booking: ${g.percent}% off.`) : ""].filter(Boolean).join("\n"),
    ask: [t("Dwa gokarty na sobotę", "Two karts on Saturday")],
  };
}

const PLDAYS = ["niedziela", "poniedziałek", "wtorek", "środa", "czwartek", "piątek", "sobota"], ENDAYS = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];
async function hoursReply(c: Ctx, w: Wish, lang: Lang): Promise<Reply> {
  const t: T = (pl, en) => (lang === "en" ? en : pl);
  if (w.date) {
    const h = await hoursOn(c, w.date);
    if (h.closed) return { text: t(`${cap(day(w.date, lang))}: zamknięte.`, `Closed on ${day(w.date, lang)}.`) };
    const br = h.breaks.map((b) => `${b.from}–${b.to}`).join(", ");
    return { text: t(`${cap(day(w.date, lang))}: otwarte od ${h.open} do ${h.close}.${br ? ` Przerwa techniczna: ${br}.` : ""}`, `Open ${h.open} to ${h.close} on ${day(w.date, lang)}.${br ? ` Break: ${br}.` : ""}`) };
  }
  return { text: [t("Godziny otwarcia:", "Opening hours:"), ...week(c).map((d) => `${cap((lang === "en" ? ENDAYS : PLDAYS)[d.day])}: ${d.open ? `${d.open}–${d.close}` : t("zamknięte", "closed")}`)].join("\n") };
}

export async function answer(c: Ctx, history: Msg[], lang: Lang): Promise<Reply> {
  const t: T = (pl, en) => (lang === "en" ? en : pl);
  const text = [...history].reverse().find((m) => m.role === "user")?.text ?? "";
  const s = plain(text);
  const { wish, last, talking } = wishOf(c, history);
  const place = contact(c);

  if (isPrivate(s)) return { text: t("Nie mam dostępu do danych gości, cudzych rezerwacji ani panelu firmy. Swoją rezerwację otworzysz linkiem z potwierdzenia, a w innej sprawie pomoże obsługa.", "I can't see guests' data, other bookings or the business's admin panel. Open your own booking with the link from your confirmation, or contact the staff."), contact: place };
  if (/^(czesc|hej|dzien dobry|witam|siema|hi|hello|hey)\W*$/.test(s)) return { text: t("Cześć! Na kiedy szukamy terminu?", "Hi! Which day are you looking for?"), ask: [t("Jutro", "Tomorrow"), t("Sobota", "Saturday")] };
  if (/^(dzieki|dziekuje|super|ok|okej|thanks|thank you|great)\b/.test(s) && s.length < 30) return { text: t("Nie ma za co. Do zobaczenia!", "You're welcome. See you soon!") };

  const faq = findFaq(c.faq, text);
  const slotted = !!(last.date || last.count || last.minutes || last.from || last.to || last.kind);
  if (PRICE.test(s)) return priceReply(c, last, lang);
  if (/\b(godzin\w* otwarcia|otwarte|otwarci|czynne|otwieracie|zamykacie|do ktorej|od ktorej|opening hours|open)\b/.test(s)) return hoursReply(c, last, lang);
  if (/\b(adres|gdzie|dojazd|dojechac|dojade|parking\w*|where|address|directions)\b/.test(s) && !(faq && /\b(bon|kod|wpisac|voucher)\b/.test(s))) {
    return { text: place.address ? t(`Adres: ${place.address}. ${/dojazd|dojech|dojad|parking/.test(s) ? "Opisu dojazdu i parkingu nie mam, zapytaj obsługę." : ""}`, `Address: ${place.address}. ${/directions|parking/.test(s) ? "I have no directions or parking details, please ask the staff." : ""}`).trim() : t("Firma nie podała adresu na stronie.", "The address isn't published."), contact: place };
  }
  if (/\b(telefon|zadzwonic|kontakt|numer|mail|phone|contact|call)\b/.test(s)) return { text: t("Tak skontaktujesz się z obsługą:", "Here's how to reach the staff:"), contact: place };
  if (/\b(rabat\w*|znizk\w*|taniej|promocj\w*|discount\w*|promo\w*)\b/.test(s)) {
    const d = discounts(c);
    const list = [...d.group.map((g) => t(`od ${g.minResources} w jednej rezerwacji ${g.percent}%`, `${g.minResources}+ in one booking ${g.percent}%`)), ...d.promos.map((p) => `${p.label ?? t("promocja", "promo")} ${p.percent}%`)];
    return { text: list.length ? t(`Rabaty naliczają się same i liczy się większy: ${list.join("; ")}.`, `Discounts apply automatically, the bigger one counts: ${list.join("; ")}.`) : t("Teraz nie ma opublikowanych rabatów.", "There are no published discounts right now.") };
  }
  // „Dwa gokarty na sobotę” to termin, a „jak odwołać rezerwację na sobotę” to pytanie do FAQ
  const about = /\b(jak|gdzie|czy|co|kiedy|how|where|can|what|when)\b/.test(s);
  if (faq && (about || !slotted) && !(last.date && last.count) && !(AVAIL.test(s) && last.date)) return { text: faq.a[lang === "en" ? 1 : 0] };
  if (AVAIL.test(s) || last.date || last.count || (talking && slotted)) return availability(c, wish, lang);
  if (faq) return { text: faq.a[lang === "en" ? 1 : 0] };
  return { text: t("Tego nie mam w informacjach obiektu, więc nie będę zgadywać. Zapytaj obsługę.", "That's not in the venue's information, so I won't guess. Please ask the staff."), contact: place };
}
