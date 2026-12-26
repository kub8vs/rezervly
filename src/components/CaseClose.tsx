"use client";

import { useState } from "react";
import { send } from "./client";

/** Zamknięcie sprawy: kwota (zł) i notatka. Nic nie dzieje się samo – zapisujemy, co zrobił człowiek. */
export function CaseClose({ id, amount, cash }: { id: string; amount: number; cash: boolean }) {
  const [zl, setZl] = useState((amount / 100).toFixed(2));
  const [note, setNote] = useState("");
  const [err, setErr] = useState("");
  const [busy, setBusy] = useState(false);
  async function go(done: boolean) {
    setBusy(true); setErr("");
    const r = await send(`/api/panel/sprawy/${id}`, "POST", { done, amount: Math.round(Number(zl.replace(",", ".")) * 100), note });
    setBusy(false);
    if (!r.ok) return setErr(r.data.error ?? "Nie udało się.");
    location.reload();
  }
  return (
    <div className="row" style={{ gap: 8, flexWrap: "wrap", alignItems: "flex-end" }}>
      <label className="field" style={{ width: 120, margin: 0 }}><span>Kwota (zł)</span><input className="input" value={zl} onChange={(e) => setZl(e.target.value)} inputMode="decimal" /></label>
      <label className="field" style={{ flex: 1, minWidth: 200, margin: 0 }}><span>Co zrobiono</span><input className="input" value={note} onChange={(e) => setNote(e.target.value)} placeholder={cash ? "np. oddałem gotówkę klientowi" : "np. zwrot w Tpay, nowy termin"} /></label>
      <button className="btn small" disabled={busy} onClick={() => go(true)}>{cash ? "Oddałem pieniądze" : "Załatwione"}</button>
      <button className="btn small ghost" disabled={busy} onClick={() => go(false)}>Bez zwrotu</button>
      {err && <span className="err" style={{ fontSize: 13 }}>{err}</span>}
    </div>
  );
}
