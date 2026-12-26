// Rozumienie krótkich pytań po polsku i angielsku bez modelu: dzień, godzina, liczba stanowisk, czas, klasa.
// Tylko czyste funkcje. Wolne godziny i ceny liczy silnik (sources.ts), tu nic nie zgadujemy.
import { addDays, dowOf } from "../time";

export type Wish = {
  date?: string;
  weekend?: boolean;
  count?: number;
  minutes?: number;
  from?: string; // HH:MM, najwcześniejszy start
  to?: string; // HH:MM, najpóźniejszy start
  kind?: string; // pierwsze słowo nazwy stanowiska, np. „sport”
  child?: boolean;
};
export type Missing = "date" | "count" | "minutes";

const MAP: Record<string, string> = { ą: "a", ć: "c", ę: "e", ł: "l", ń: "n", ó: "o", ś: "s", ź: "z", ż: "z" };
export const plain = (s: string) => s.toLowerCase().replace(/[ąćęłńóśźż]/g, (c) => MAP[c]).replace(/[^a-z0-9:.,/%-]+/g, " ").replace(/\s+/g, " ").trim();

const NUM: [RegExp, number][] = [
  [/\b(jeden|jedna|jedno|jednego|jedna osoba|solo|sam|sama|one)\b/, 1], [/\b(dwa|dwie|dwoch|dwoje|dwojga|dwojke|we dwojke|dwiema|dwoma|two)\b/, 2], [/\b(trzy|trzech|troje|trojga|trojke|three)\b/, 3],
  [/\b(cztery|czterech|czworo|czworke|four)\b/, 4], [/\b(piec|pieciu|piecioro|piatke|five)\b/, 5], [/\b(szesc|szesciu|szescioro|szostke|six)\b/, 6], [/\b(siedem|siedmiu|siedmioro|seven)\b/, 7],
  [/\b(osiem|osmiu|osmioro|eight)\b/, 8], [/\b(dziewiec|dziewieciu|nine)\b/, 9], [/\b(dziesiec|dziesieciu|ten)\b/, 10],
];
const DAYS: [RegExp, number][] = [
  [/\b(niedziel\w*|sunday)\b/, 0], [/\b(poniedzial\w*|monday)\b/, 1], [/\b(wtor\w*|tuesday)\b/, 2], [/\b(srod\w*|wednesday)\b/, 3],
  [/\b(czwart(ek|ku|ki|kiem|kowy)|thursday)\b/, 4], [/\b(piat(ek|ku|ki|kiem|kowy)|friday)\b/, 5], [/\b(sobot\w*|saturday)\b/, 6],
];
const MONTHS: RegExp[] = [/^(sty|jan)/, /^(lut|feb)/, /^mar/, /^(kwi|apr)/, /^(maj|may)/, /^(cze|jun)/, /^(lip|jul)/, /^(sie|aug)/, /^(wrz|sep)/, /^(paz|oct)/, /^(lis|nov)/, /^(gru|dec)/];

const valid = (y: number, m: number, d: number) => { const x = new Date(Date.UTC(y, m - 1, d)); return x.getUTCMonth() === m - 1 && x.getUTCDate() === d ? x.toISOString().slice(0, 10) : undefined; };
/** Najbliższa data z tym dniem i miesiącem, nie wcześniej niż dziś. */
function nearest(m: number, d: number, today: string) {
  const y = +today.slice(0, 4);
  const a = valid(y, m, d);
  return a && a >= today ? a : valid(y + 1, m, d);
}

/** late = dziś już po ostatnim starcie: „sobota” powiedziana w sobotę wieczorem znaczy następną. */
export function parseDate(s: string, today: string, late = false): Pick<Wish, "date" | "weekend"> {
  const iso = s.match(/\b(20\d\d)-(\d\d)-(\d\d)\b/);
  if (iso) return { date: valid(+iso[1], +iso[2], +iso[3]) };
  const named = [...s.matchAll(/\b(\d{1,2})\.? ([a-z]{3,})\b/g)].find((x) => MONTHS.some((r) => r.test(x[2])) && !/^(mini|min|minut)/.test(x[2]));
  if (named) return { date: nearest(MONTHS.findIndex((r) => r.test(named[2])) + 1, +named[1], today) };
  const dm = s.match(/\b(\d{1,2})[./](\d{1,2})(?:[./]20\d\d)?\b/);
  if (dm && +dm[2] >= 1 && +dm[2] <= 12 && +dm[1] <= 31) return { date: nearest(+dm[2], +dm[1], today) };
  if (/\bpojutrze\b|day after tomorrow/.test(s)) return { date: addDays(today, 2) };
  if (/\b(jutro|jutra|jutrzejsz\w*|tomorrow)\b/.test(s)) return { date: addDays(today, 1) };
  if (/\b(dzis|dzisiaj|dzisiejsz\w*|today|tonight|teraz|zaraz)\b/.test(s)) return { date: today };
  const inDays = s.match(/\bza (\d{1,2}|dwa|trzy) dni\b/);
  if (inDays) return { date: addDays(today, +inDays[1] || (inDays[1] === "dwa" ? 2 : 3)) };
  const extra = /\b(przyszl\w*|nastepn\w*|kolejn\w*|next)\b/.test(s);
  for (const [r, d] of DAYS) {
    if (!r.test(s)) continue;
    const diff = (d - dowOf(today) + 7) % 7 || (late ? 7 : 0);
    // „w przyszłą sobotę” powiedziane w sobotę albo na kilka dni przed = tydzień później
    return { date: addDays(today, diff + (extra && diff < 7 ? 7 : 0)) };
  }
  if (late && /\bweekend\w*\b/.test(s) && dowOf(today) === 6 && !extra) return { date: addDays(today, 1), weekend: true };
  if (/\bweekend\w*\b/.test(s)) return { date: addDays(today, dowOf(today) === 0 ? 0 : (6 - dowOf(today) + 7) % 7 + (extra ? 7 : 0)), weekend: true };
  return {};
}

const hhmm = (h: number, m = 0) => `${String(h).padStart(2, "0")}:${String(m).padStart(2, "0")}`;
export function parseTime(s: string): Pick<Wish, "from" | "to"> {
  const out: Pick<Wish, "from" | "to"> = {};
  const range = s.match(/\b(?:miedzy|between) (\d{1,2})(?::(\d\d))? (?:a|i|and) (\d{1,2})(?::(\d\d))?\b/);
  if (range) return { from: hhmm(+range[1], +(range[2] ?? 0)), to: hhmm(+range[3], +(range[4] ?? 0)) };
  const before = s.match(/\b(?:przed|do|before) (?:godzin\w* )?(\d{1,2})(?::(\d\d))?\b(?! ?(?:osob|gokart|zl|min|lat|%))/);
  if (before && +before[1] >= 8 && +before[1] <= 24) out.to = hhmm(+before[1], +(before[2] ?? 0));
  const after = s.match(/\b(?:po|od|after|from) (?:godzin\w* )?(\d{1,2})(?::(\d\d))?\b(?! ?(?:osob|gokart|zl|min|lat|%|roku))/);
  if (after && +after[1] >= 8 && +after[1] <= 23) out.from = hhmm(+after[1], +(after[2] ?? 0));
  const exact = s.match(/\b(?:o|na|at|kolo|okolo|around) (?:godzin\w* )?(\d{1,2})(?::(\d\d))?\b(?! ?(?:osob|gokart|zl|min|lat|%|kart|people))(?![./]\d)/) ?? s.match(/\b()(\d{1,2}):(\d\d)\b/);
  if (!out.from && !out.to && exact) {
    const [h, m] = exact[1] === "" ? [+exact[2], +exact[3]] : [+exact[1], +(exact[2] ?? 0)];
    if (h >= 8 && h <= 23) out.from = hhmm(h, m);
  }
  if (!out.from && !out.to) {
    if (/\b(wieczor\w*|evening|tonight)\b/.test(s)) out.from = "17:00";
    else if (/\b(popoludni\w*|afternoon)\b/.test(s)) { out.from = "12:00"; out.to = "17:00"; }
    else if (/\b(rano|poranek|przedpoludni\w*|morning)\b/.test(s)) out.to = "12:00";
  }
  return out;
}

export function parseMinutes(s: string): number | undefined {
  const m = s.match(/\b(\d{1,3}) ?(?:min|minut\w*|minutes?|')\b/);
  if (m) return +m[1];
  if (/\b(pol godziny|polgodzin\w*|half an hour)\b/.test(s)) return 30;
  if (/\bkwadrans\b/.test(s)) return 15;
  const h = s.match(/\b(\d) ?(?:h|godz\w*|hours?)\b/);
  if (h) return +h[1] * 60;
  if (/\b(na|przez|jedna|cala) godzin[ea]\b|\bgodzinn\w+\b|\b(an|one) hour\b/.test(s)) return 60;
  return undefined;
}

const UNIT = "(?:gokart\\w*|kart|karts|osob\\w*|people|persons|maszyn\\w*|stanowisk\\w*|kierowc\\w*|dzieci\\w*|kids|chlopak\\w*|znajomych|miejsc\\w*|drivers)";
export function parseCount(s: string): number | undefined {
  const d = s.match(new RegExp(`\\b(\\d{1,2}) (?:\\w+ )?${UNIT}\\b`)) ?? s.match(/\b(?:nas|jest nas|bedzie nas|we are) (\d{1,2})\b/) ?? s.match(/\bw (\d{1,2}) os/);
  if (d) return +d[1];
  for (const [r, n] of NUM) {
    if (new RegExp(`${r.source}(?: \\w+)? ${UNIT}\\b`).test(s) || new RegExp(`\\b(?:nas|dla|we|w|for) ${r.source}\\b`).test(s)) return n;
  }
  if (/\b(sam|sama|solo|jednej osoby)\b/.test(s)) return 1;
  return undefined;
}

/** Sama liczba albo słowo („2”, „dwa”, „20”) jako odpowiedź na pytanie asystenta. */
function bare(s: string) {
  const d = s.match(/^(?:na |poprosze |moze )?(\d{1,2})\b(?![:./]\d)/);
  if (d) return +d[1];
  return NUM.find(([r]) => r.test(s) && s.split(" ").length <= 3)?.[1];
}

export function parseWish(text: string, today: string, kinds: string[], asked?: Missing, late = false): Wish {
  const s = plain(text);
  const w: Wish = { ...parseDate(s, today, late), ...parseTime(s) };
  const minutes = parseMinutes(s) ?? (asked === "minutes" ? bare(s) : undefined);
  const count = parseCount(s) ?? (asked === "count" ? bare(s) : undefined);
  if (minutes) w.minutes = minutes;
  if (count) w.count = count;
  const kind = kinds.find((k) => new RegExp(`\\b${k}(?:a|em|ie|y|ow|s)?\\b`).test(s));
  if (kind) w.kind = kind;
  if (/\b(dziec\w*|syn\w*|cork\w*|kid|kids|child|children|son|daughter|corecz\w*|wnucz\w*|wnuk\w*|\d{1,2}[- ]?lat\w*)\b/.test(s)) w.child = true;
  return w;
}

const STOP = new Set("a i o u w z na do to co sie czy jak jest sa mam moge mozna dla ile od po nie tak mi moj moja ten ta za przy albo lub oraz ze the is are do can i my you how what for of in on it to does we".split(" "));
/** Rdzenie słów: pierwsze litery wystarczą, żeby „bonu”, „bonem” i „bon” znaczyły to samo. */
export const stems = (s: string) => plain(s).replace(/[.,:/%-]/g, " ").split(" ").filter((x) => x.length > 1 && !STOP.has(x)).map((x) => (x.length > 6 ? x.slice(0, 5) : x.length > 4 ? x.slice(0, 4) : x.slice(0, 3)));

export type Faq = { q: [string, string]; a: [string, string]; k?: string };
/** Najlepiej pasująca odpowiedź z opublikowanych pytań albo null, gdy nic nie pasuje wyraźnie. */
export function findFaq(faq: Faq[], text: string): Faq | null {
  const words = [...new Set(stems(text))];
  if (!words.length) return null;
  let best: Faq | null = null, top = 0;
  for (const f of faq) {
    const key = new Set(stems(`${f.k ?? ""}`)), q = new Set([...stems(f.q[0]), ...stems(f.q[1])]);
    const score = words.reduce((n, w) => n + (key.has(w) ? 2 : q.has(w) ? 1 : 0), 0) / Math.sqrt(words.length);
    if (score > top) { top = score; best = f; }
  }
  return top >= 0.9 ? best : null;
}
