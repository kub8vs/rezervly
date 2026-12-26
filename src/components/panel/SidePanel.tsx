"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { BookingDetails } from "./BookingDetails";
import { Icon } from "./icons";
import { NewBooking } from "./NewBooking";
import { closePanel, focusOpener, keepOpen, usePanelUrl } from "./url";

export type PanelSetup = { services: { id: string; name: string; durationMin: number }[]; resources: { id: string; name: string; off: boolean }[]; label: string; tz: string };
type View = { id: string; action: string | null } | { isNew: true; time: string | null; resourceId: string | null; day: string };
const keyOf = (v: View | null) => (!v ? "" : "id" in v ? v.id : `nowa:${v.day}:${v.time}:${v.resourceId}`);

/**
 * Prawy panel. Na szerokim ekranie stoi obok widoku (nie jest oknem modalnym, klawiatura działa wszędzie),
 * na mniejszym nakłada się z prawej, na telefonie zajmuje cały ekran i pilnuje fokusu.
 */
export function SidePanel({ setup, today }: { setup: PanelSetup; today: string }) {
  const u = usePanelUrl();
  const want: View | null = u.id ? { id: u.id, action: u.action } : u.isNew ? { isNew: true, time: u.time, resourceId: u.resourceId, day: u.day ?? today } : null;
  const wantKey = keyOf(want) + (u.action ?? "");
  const [view, setView] = useState<View | null>(want);
  const [ask, setAsk] = useState<{ next: View | null } | null>(null);
  const dirty = useRef(false);
  const box = useRef<HTMLElement>(null);
  const onDirty = useCallback((v: boolean) => { dirty.current = v; }, []);

  // Adres mówi, co ma być otwarte. Gdy są niezapisane zmiany, zostajemy i pytamy.
  useEffect(() => {
    if (keyOf(want) === keyOf(view)) { if (want && "id" in want && view && "id" in view && want.action !== view.action && want.action) setView(want); return; }
    if (dirty.current && view) {
      setAsk({ next: want });
      keepOpen("id" in view ? { rezerwacja: view.id } : { nowa: "1", ...(view.time ? { g: view.time } : {}), ...(view.resourceId ? { s: view.resourceId } : {}) });
      return;
    }
    setView(want);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [wantKey]);

  const key = keyOf(view);
  const was = useRef("");
  useEffect(() => {
    if (key && key !== was.current) box.current?.focus({ preventScroll: true });
    if (!key && was.current) focusOpener();
    was.current = key;
  }, [key]);

  // telefon: reszta strony nieaktywna, tło się nie przewija
  useEffect(() => {
    const m = matchMedia("(max-width: 767px)");
    const set = () => { const on = m.matches && !!key; document.getElementById("pn-work")?.toggleAttribute("inert", on); document.documentElement.toggleAttribute("data-pn-lock", on); };
    set(); m.addEventListener("change", set);
    return () => { m.removeEventListener("change", set); document.getElementById("pn-work")?.removeAttribute("inert"); document.documentElement.removeAttribute("data-pn-lock"); };
  }, [key]);
  // klawiatura ekranowa na iPhonie nie zmienia wysokości okna: dopasowujemy panel do widocznej części
  useEffect(() => {
    const v = window.visualViewport;
    if (!v || !key) return;
    const fit = () => box.current?.style.setProperty("--vvh", `${Math.round(v.height)}px`);
    fit(); v.addEventListener("resize", fit);
    return () => v.removeEventListener("resize", fit);
  }, [key]);
  useEffect(() => {
    const warn = (e: BeforeUnloadEvent) => { if (dirty.current) e.preventDefault(); };
    addEventListener("beforeunload", warn);
    return () => removeEventListener("beforeunload", warn);
  }, []);
  const close = useCallback(() => { if (dirty.current) setAsk({ next: null }); else closePanel(); }, []);
  useEffect(() => {
    if (!key) return;
    const esc = (e: KeyboardEvent) => { if (e.key !== "Escape" || e.defaultPrevented || document.querySelector("dialog[open]")) return; e.preventDefault(); if (ask) setAsk(null); else close(); };
    addEventListener("keydown", esc);
    return () => removeEventListener("keydown", esc);
  }, [key, close, ask]);

  function drop() {
    dirty.current = false;
    const n = ask?.next ?? null;
    setAsk(null);
    if (!n) closePanel();
    else { keepOpen("id" in n ? { rezerwacja: n.id, ...(n.action ? { akcja: n.action } : {}) } : { nowa: "1", ...(n.time ? { g: n.time } : {}), ...(n.resourceId ? { s: n.resourceId } : {}) }); setView(n); }
  }
  if (!view) return null;
  return (
    <section ref={box} className="sp" tabIndex={-1} aria-label={"id" in view ? "Szczegóły rezerwacji" : "Nowa rezerwacja"}>
      <button className="pn-icon sp-x" onClick={close} aria-label="Zamknij"><Icon name="close" /></button>
      {"id" in view
        ? <BookingDetails key={view.id} id={view.id} action={view.action} setup={setup} onDirty={onDirty} />
        : <NewBooking key={key} setup={setup} day={view.day} time={view.time} resourceId={view.resourceId} onDirty={onDirty} onClose={close} />}
      {ask && (
        <div className="sp-ask" role="alertdialog" aria-label="Niezapisane zmiany">
          <p><strong>Masz niezapisane zmiany.</strong> Jeśli teraz wyjdziesz, przepadną.</p>
          <div className="sp-two"><button className="btn small" autoFocus onClick={() => setAsk(null)}>Wróć do edycji</button><button className="btn ghost small" onClick={drop}>Porzuć zmiany</button></div>
        </div>
      )}
    </section>
  );
}
