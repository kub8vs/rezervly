"use client";

import { useSearchParams } from "next/navigation";
import { useEffect, useMemo, useSyncExternalStore } from "react";

// Stan prawego panelu siedzi w adresie (?rezerwacja=… albo ?nowa=1). Zmieniamy go przez history, bez przeładowania
// widoku pod spodem: kalendarz zostaje w tym samym miejscu, a przycisk Wstecz zamyka szczegóły.
const KEYS = ["rezerwacja", "akcja", "nowa", "g", "s"];
let pushed: string | null = null; // widok, nad którym dodaliśmy wpis w historii (wtedy X cofa, zamiast zostawiać pusty wpis)
let opener: string | null = null;

// Next po router.refresh() i cofnięciu potrafi nie zauważyć kolejnego pushState w useSearchParams, dlatego widoki czytają
// parametry wprost z adresu i dostają znać o każdej zmianie stąd.
const subs = new Set<() => void>();
const tell = () => subs.forEach((f) => f());
const subscribe = (f: () => void) => { subs.add(f); addEventListener("popstate", f); return () => { subs.delete(f); removeEventListener("popstate", f); }; };
/** Zmienia adres bez przeładowania widoku. */
export function setUrl(url: string, how: "push" | "replace" = "replace") {
  if (how === "push") history.pushState(null, "", url); else history.replaceState(null, "", url);
  tell();
  again();
}
// Zmiana adresu w trakcie odświeżania kasuje w Next to odświeżanie: lista zostałaby stara. Wtedy ponawiamy je raz.
let last: { at: number; router: { refresh(): void } } | null = null;
const again = () => { if (last && Date.now() - last.at < 3000) { const r = last.router; setTimeout(() => r.refresh(), 0); } };
export function refresh(router: { refresh(): void }) {
  if (!last) addEventListener("popstate", again);
  last = { at: Date.now(), router };
  router.refresh();
}
export function useUrlParams() {
  const next = useSearchParams().toString();
  const q = useSyncExternalStore(subscribe, () => location.search, () => (next ? `?${next}` : ""));
  useEffect(tell, [next]); // zwykła nawigacja (link, inny dzień) nie przechodzi przez setUrl
  return useMemo(() => new URLSearchParams(q), [q]);
}

const urlWith = (set: Record<string, string>) => {
  const p = new URLSearchParams(location.search);
  KEYS.forEach((k) => p.delete(k));
  for (const [k, v] of Object.entries(set)) p.set(k, v);
  const q = p.toString();
  return location.pathname + (q ? `?${q}` : "") + location.hash;
};
const isOpen = () => { const p = new URLSearchParams(location.search); return p.has("rezerwacja") || p.has("nowa"); };

function show(set: Record<string, string>) {
  if (isOpen()) setUrl(urlWith(set));
  else { pushed = urlWith({}); setUrl(urlWith(set), "push"); }
}
export function openBooking(id: string, action?: string) {
  opener = action ? `${id}:${action}` : id;
  show({ rezerwacja: id, ...(action ? { akcja: action } : {}) });
}
export function openNew(o: { time?: string; resourceId?: string } = {}) {
  opener = o.time ? `${o.resourceId}@${o.time}` : "nowa";
  show({ nowa: "1", ...(o.time ? { g: o.time } : {}), ...(o.resourceId ? { s: o.resourceId } : {}) });
}
export function closePanel() {
  if (!isOpen()) return;
  if (pushed === urlWith({})) { pushed = null; history.back(); }
  else setUrl(urlWith({}));
}
/** Przywraca adres otwartego panelu (gdy zamknięcie zatrzymały niezapisane zmiany). */
export const keepOpen = (key: Record<string, string>) => show(key);
export const swapTo = (set: Record<string, string>) => setUrl(urlWith(set));
/** Po zamknięciu fokus wraca na element, który otworzył panel (widoczny, bo lista i siatka mają ten sam wpis). */
export function focusOpener() {
  if (!opener) return;
  const el = [...document.querySelectorAll<HTMLElement>(`[data-open="${CSS.escape(opener)}"]`)].find((x) => x.offsetParent !== null);
  opener = null;
  el?.focus({ preventScroll: true });
}

export function usePanelUrl() {
  const p = useUrlParams();
  return { id: p.get("rezerwacja"), action: p.get("akcja"), isNew: p.get("nowa") === "1", time: p.get("g"), resourceId: p.get("s"), day: p.get("dzien") };
}
