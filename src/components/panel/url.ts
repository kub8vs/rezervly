"use client";

import { useSearchParams } from "next/navigation";

// Stan prawego panelu siedzi w adresie (?rezerwacja=… albo ?nowa=1). Zmieniamy go przez history, bez przeładowania
// widoku pod spodem: kalendarz zostaje w tym samym miejscu, a przycisk Wstecz zamyka szczegóły.
const KEYS = ["rezerwacja", "akcja", "nowa", "g", "s"];
let pushed: string | null = null; // widok, nad którym dodaliśmy wpis w historii (wtedy X cofa, zamiast zostawiać pusty wpis)
let opener: string | null = null;

const urlWith = (set: Record<string, string>) => {
  const p = new URLSearchParams(location.search);
  KEYS.forEach((k) => p.delete(k));
  for (const [k, v] of Object.entries(set)) p.set(k, v);
  const q = p.toString();
  return location.pathname + (q ? `?${q}` : "") + location.hash;
};
const isOpen = () => { const p = new URLSearchParams(location.search); return p.has("rezerwacja") || p.has("nowa"); };

function show(set: Record<string, string>) {
  if (isOpen()) history.replaceState(null, "", urlWith(set));
  else { pushed = urlWith({}); history.pushState(null, "", urlWith(set)); }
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
  else history.replaceState(null, "", urlWith({}));
}
/** Przywraca adres otwartego panelu (gdy zamknięcie zatrzymały niezapisane zmiany). */
export const keepOpen = (key: Record<string, string>) => show(key);
export const swapTo = (set: Record<string, string>) => history.replaceState(null, "", urlWith(set));
/** Po zamknięciu fokus wraca na element, który otworzył panel (widoczny, bo lista i siatka mają ten sam wpis). */
export function focusOpener() {
  if (!opener) return;
  const el = [...document.querySelectorAll<HTMLElement>(`[data-open="${CSS.escape(opener)}"]`)].find((x) => x.offsetParent !== null);
  opener = null;
  el?.focus({ preventScroll: true });
}

export function usePanelUrl() {
  const p = useSearchParams();
  return { id: p.get("rezerwacja"), action: p.get("akcja"), isNew: p.get("nowa") === "1", time: p.get("g"), resourceId: p.get("s"), day: p.get("dzien") };
}
