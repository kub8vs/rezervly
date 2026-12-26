"use client";

import { useState } from "react";

type Slot = { start: string; time: string };

/** Klient sam zmienia termin: wybiera dzień, potem godzinę. Grupa (kilka stanowisk) przenosi się w całości. */
export function RescheduleButton({ slug, code, token, serviceId, need, minDate, maxDate }: { slug: string; code: string; token: string; serviceId: string; need: number; minDate: string; maxDate: string }) {
  const [open, setOpen] = useState(false);
  const [day, setDay] = useState("");
  const [slots, setSlots] = useState<Slot[] | null>(null);
  const [pick, setPick] = useState<Slot | null>(null);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");
  async function load(d: string) {
    setDay(d); setPick(null); setSlots(null); setErr("");
    if (!d) return;
    const r = await fetch(`/api/public/${slug}/sloty?data=${d}&usluga=${serviceId}&ile=${need}`);
    const j = await r.json().catch(() => ({}));
    if (!r.ok) { setErr(j.error ?? "Nie udało się pobrać terminów."); return; }
    setSlots(j.slots ?? []);
  }
  async function move() {
    if (!pick) return;
    setBusy(true); setErr("");
    const r = await fetch(`/api/public/${slug}/zmien`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ code, token, start: pick.start }) });
    if (r.ok) { location.reload(); return; }
    setErr((await r.json().catch(() => ({}))).error ?? "Nie udało się zmienić terminu.");
    setBusy(false);
    load(day);
  }
  if (!open) return <button className="btn ghost wide" onClick={() => setOpen(true)}>Zmień termin</button>;
  return (
    <div className="stack" style={{ border: "1px solid var(--line, #B8D0DE)", borderRadius: 8, padding: 16 }}>
      <strong>Wybierz nowy termin</strong>
      <input className="input" type="date" min={minDate} max={maxDate} value={day} onChange={(e) => load(e.target.value)} />
      {slots && slots.length === 0 && <p className="mute">Tego dnia nie ma wolnych godzin. Wybierz inny dzień.</p>}
      {slots && slots.length > 0 && (
        <div className="chips">{slots.map((s) => <button type="button" key={s.start} className={`chip ${pick?.start === s.start ? "on" : ""}`} onClick={() => setPick(s)}>{s.time}</button>)}</div>
      )}
      {err && <p className="err">{err}</p>}
      <div className="grid2">
        <button className="btn" disabled={!pick || busy} onClick={move}>{busy ? "Zmieniam…" : pick ? `Przenieś na ${pick.time}` : "Wybierz godzinę"}</button>
        <button className="btn ghost" onClick={() => setOpen(false)}>Zostaw jak jest</button>
      </div>
    </div>
  );
}
