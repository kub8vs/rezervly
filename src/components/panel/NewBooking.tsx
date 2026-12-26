"use client";

import { useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { cap, fmtDay, zl } from "@/lib/time";
import { send } from "../client";
import type { PanelSetup } from "./SidePanel";
import { keepOpen, refresh } from "./url";

type Slot = { start: string; time: string; free: string[] };
type Quote = { list: number; discount: number; total: number; voucher: number; error: string | null; auto: { percent: number; label: string } | null };

/** Nowa rezerwacja z telefonu albo przy ladzie. Kliknięte pole kalendarza podaje dzień, godzinę i stanowisko. */
export function NewBooking({ setup, day, time, resourceId, onDirty, onClose }: { setup: PanelSetup; day: string; time: string | null; resourceId: string | null; onDirty: (v: boolean) => void; onClose: () => void }) {
  const router = useRouter();
  const [f, setF] = useState({ serviceId: setup.services[0]?.id ?? "", date: day, time: time ?? "", ids: resourceId ? [resourceId] : ([] as string[]), name: "", phone: "", email: "", note: "", code: "", pay: "onsite" });
  const [slots, setSlots] = useState<Slot[] | null>(null);
  const [quote, setQuote] = useState<Quote | null>(null);
  const [more, setMore] = useState(false);
  const [allTimes, setAllTimes] = useState(false);
  const [busy, setBusy] = useState(false);
  const lock = useRef(false);
  const [err, setErr] = useState("");
  const set = (p: Partial<typeof f>) => setF((x) => ({ ...x, ...p }));

  useEffect(() => { onDirty(!!(f.name || f.phone || f.email || f.note || f.code)); return () => onDirty(false); }, [f, onDirty]);
  useEffect(() => {
    if (!f.serviceId || !f.date) return;
    const c = new AbortController();
    setSlots(null);
    fetch(`/api/panel/sloty?usluga=${f.serviceId}&data=${f.date}`, { signal: c.signal, cache: "no-store" }).then((r) => (r.ok ? r.json() : Promise.reject())).then((j) => setSlots(j.slots)).catch(() => { if (!c.signal.aborted) { setSlots([]); setErr("Nie udało się sprawdzić wolnych godzin. Sprawdź internet."); } });
    return () => c.abort();
  }, [f.serviceId, f.date]);
  const usable = slots?.filter((s) => f.ids.every((id) => s.free.includes(id))) ?? null;
  const slot = usable?.find((s) => s.time === f.time) ?? null;
  useEffect(() => {
    if (!f.serviceId) return;
    const c = new AbortController();
    const w = setTimeout(() => {
      const q = new URLSearchParams({ usluga: f.serviceId, stanowiska: f.ids.join(","), kod: f.code, ...(slot ? { start: slot.start } : {}) });
      fetch(`/api/panel/wycena?${q}`, { signal: c.signal }).then((r) => (r.ok ? r.json() : null)).then(setQuote).catch(() => {});
    }, 200);
    return () => { clearTimeout(w); c.abort(); };
  }, [f.serviceId, f.ids, f.code, slot?.start]); // eslint-disable-line react-hooks/exhaustive-deps

  // Pokazujemy godziny od wybranej (albo od teraz), resztę po kliknięciu: krótsza lista, mniej szukania.
  const nowIso = new Date().toISOString();
  const from = f.time && slot ? usable!.findIndex((s) => s.time === f.time) : Math.max(0, usable?.findIndex((s) => s.start >= nowIso) ?? 0);
  const shown = allTimes || !usable ? usable : usable.slice(Math.max(0, from - 1), Math.max(0, from - 1) + 9);
  const toggle = (id: string) => set({ ids: f.ids.includes(id) ? f.ids.filter((x) => x !== id) : [...f.ids, id] });
  const missing = !slot ? "Wybierz godzinę" : f.name.trim().length < 2 ? "Wpisz imię i nazwisko" : f.phone.replace(/\D/g, "").length < 7 ? "Wpisz telefon" : "";

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    if (lock.current || missing || !slot) return;
    lock.current = true; setBusy(true); setErr("");
    const r = await send("/api/panel/rezerwacje", "POST", { serviceId: f.serviceId, start: slot.start, resourceIds: f.ids, name: f.name, phone: f.phone, email: f.email, note: f.note, code: f.code || null, payOnline: f.pay === "link" });
    lock.current = false; setBusy(false);
    if (!r.ok) {
      setErr(r.data.error ?? "Nie udało się zapisać. Dane zostały w formularzu, spróbuj jeszcze raz.");
      fetch(`/api/panel/sloty?usluga=${f.serviceId}&data=${f.date}`, { cache: "no-store" }).then((x) => x.json()).then((j) => j.slots && setSlots(j.slots)).catch(() => {});
      return;
    }
    onDirty(false);
    refresh(router);
    keepOpen({ rezerwacja: r.data.code });
  }
  return (
    <form className="sp-form" onSubmit={submit} noValidate>
      <div className="sp-in">
        <header className="sp-head"><h2 className="sp-name">Nowa rezerwacja</h2><p className="sp-code">{cap(fmtDay(new Date(f.date + "T12:00:00Z"), "UTC"))}{slot ? `, ${slot.time}` : ""}</p></header>
        <div className="sp-grid">
          <label className="field"><span>Usługa</span><select className="input" value={f.serviceId} onChange={(e) => set({ serviceId: e.target.value })}>{setup.services.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}</select></label>
          <label className="field"><span>Dzień</span><input className="input" type="date" value={f.date} onChange={(e) => { set({ date: e.target.value }); setAllTimes(false); }} /></label>
        </div>
        {setup.resources.length > 1 && <fieldset className="sp-set"><legend>{setup.label} <small>możesz wybrać kilka</small></legend>
          <div className="sp-pick flow">
            <button type="button" aria-pressed={f.ids.length === 0} onClick={() => set({ ids: [] })}>Pierwsze wolne</button>
            {setup.resources.map((r) => <button type="button" key={r.id} aria-pressed={f.ids.includes(r.id)} disabled={r.off} title={r.off ? "W serwisie" : undefined} onClick={() => toggle(r.id)}>{r.name}{r.off ? " (serwis)" : ""}</button>)}
          </div></fieldset>}
        <fieldset className="sp-set"><legend>Godzina</legend>
          {!shown ? <p className="mute">Sprawdzam…</p> : usable!.length === 0 ? <p className="mute">Brak wolnych godzin. Zmień dzień, usługę albo {setup.label.toLowerCase()}.</p> : <>
            {f.time && !slot && <p className="sp-msg warn">{f.time} jest zajęta dla tego wyboru. Najbliższe wolne godziny są poniżej.</p>}
            <div className="sp-times">{(f.time && !slot && !allTimes ? near(usable!, f.time) : shown).map((s) => <button type="button" key={s.start} aria-pressed={f.time === s.time} onClick={() => set({ time: s.time })}>{s.time}</button>)}</div>
            {usable!.length > 9 && <button type="button" className="link sp-more" onClick={() => setAllTimes(!allTimes)}>{allTimes ? "Pokaż mniej godzin" : `Pokaż wszystkie godziny (${usable!.length})`}</button>}</>}
        </fieldset>
        <label className="field"><span>Imię i nazwisko</span><input className="input" autoComplete="off" value={f.name} onChange={(e) => set({ name: e.target.value })} /></label>
        <label className="field"><span>Telefon</span><input className="input" type="tel" autoComplete="off" value={f.phone} onChange={(e) => set({ phone: e.target.value })} /></label>
        <fieldset className="sp-set"><legend>Płatność</legend><div className="sp-pick two"><button type="button" aria-pressed={f.pay === "onsite"} onClick={() => set({ pay: "onsite" })}>Na miejscu</button><button type="button" aria-pressed={f.pay === "link"} onClick={() => set({ pay: "link" })}>Wyślij link</button></div></fieldset>
        {!more ? <button type="button" className="link sp-more" onClick={() => setMore(true)}>Dodaj e-mail, kod albo notatkę</button> : <>
          <label className="field"><span>E-mail</span><input className="input" type="email" autoComplete="off" value={f.email} onChange={(e) => set({ email: e.target.value })} /></label>
          <label className="field"><span>Kod rabatowy albo bon</span><input className="input" autoCapitalize="characters" value={f.code} onChange={(e) => set({ code: e.target.value })} />{f.code && quote?.error && <small className="err">{quote.error}</small>}</label>
          <label className="field"><span>Notatka</span><input className="input" value={f.note} onChange={(e) => set({ note: e.target.value })} /></label></>}
        {quote && <dl className="sp-money">
          {(quote.discount > 0 || quote.voucher > 0) && <div><dt>Cennik</dt><dd>{zl(quote.list)}</dd></div>}
          {quote.discount > 0 && <div><dt>{quote.auto?.label ?? "Rabat"}</dt><dd>−{zl(quote.discount)}</dd></div>}
          {quote.voucher > 0 && <div><dt>Bon</dt><dd>−{zl(quote.voucher)}</dd></div>}
          <div className="sum"><dt>Razem{f.ids.length === 0 ? " (za jedno stanowisko)" : ""}</dt><dd>{zl(quote.total)}</dd></div></dl>}
        {err && <p className="sp-msg bad" role="alert">{err}</p>}
      </div>
      <footer className="sp-foot"><button type="button" className="btn ghost" onClick={onClose}>Anuluj</button><button className="btn" disabled={busy || !!missing}>{busy ? "Zapisuję…" : missing || "Zapisz rezerwację"}</button></footer>
    </form>
  );
}

const mins = (t: string) => +t.slice(0, 2) * 60 + +t.slice(3);
const near = (list: Slot[], t: string) => [...list].sort((a, b) => Math.abs(mins(a.time) - mins(t)) - Math.abs(mins(b.time) - mins(t))).slice(0, 6).sort((a, b) => a.start.localeCompare(b.start));
