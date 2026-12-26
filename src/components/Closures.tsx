"use client";

import { useState } from "react";
import { send } from "./client";

type Rule = { id: string; kind: string; date: string; dateTo: string | null; weekdays: number[]; open: string | null; close: string | null; note: string | null; message: string | null };
const DOW = ["nd", "pn", "wt", "śr", "cz", "pt", "sb"];
const KIND: Record<string, string> = { CLOSED: "Zamknięte", HOURS: "Inne godziny", BREAK: "Przerwa w ciągu dnia" };

/** Zamknięcia i zmiany godzin: jeden dzień albo zakres, opcjonalnie wybrane dni tygodnia, z komunikatem dla klientów. */
export function Closures({ initial }: { initial: Rule[] }) {
  const [f, setF] = useState({ kind: "CLOSED", date: "", dateTo: "", weekdays: [] as number[], open: "", close: "", note: "", message: "" });
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");
  async function add() {
    setBusy(true); setErr("");
    const r = await send("/api/panel/zamkniecia", "POST", { ...f, dateTo: f.dateTo || null, open: f.open || null, close: f.close || null });
    if (r.ok) location.reload(); else { setErr(r.data.error ?? "Nie udało się."); setBusy(false); }
  }
  async function del(id: string) {
    setBusy(true);
    const r = await fetch(`/api/panel/zamkniecia?id=${id}`, { method: "DELETE" });
    if (r.ok) location.reload(); else setBusy(false);
  }
  const toggle = (d: number) => setF({ ...f, weekdays: f.weekdays.includes(d) ? f.weekdays.filter((x) => x !== d) : [...f.weekdays, d] });
  return (
    <div>
      {initial.length > 0 && (
        <div className="rows" style={{ marginBottom: 20 }}>
          {initial.map((c) => (
            <div key={c.id} className="row">
              <div className="grow">
                <strong>{KIND[c.kind]}{c.open ? ` ${c.open}–${c.close}` : ""}</strong>
                <div className="mute" style={{ fontSize: 14 }}>{c.date}{c.dateTo ? ` – ${c.dateTo}` : ""}{c.weekdays.length ? ` · tylko ${c.weekdays.map((d) => DOW[d]).join(", ")}` : ""}{c.note ? ` · ${c.note}` : ""}</div>
                {c.message && <div style={{ fontSize: 14 }}>Klienci widzą: „{c.message}”</div>}
              </div>
              <button className="btn ghost small" disabled={busy} onClick={() => del(c.id)}>Usuń</button>
            </div>
          ))}
        </div>
      )}
      <div className="box" style={{ display: "grid", gap: 12 }}>
        <div className="chips">{Object.entries(KIND).map(([k, l]) => <button type="button" key={k} className={`chip ${f.kind === k ? "on" : ""}`} onClick={() => setF({ ...f, kind: k })}>{l}</button>)}</div>
        <div className="grid2">
          <label className="field" style={{ margin: 0 }}><span>Od dnia</span><input className="input" type="date" value={f.date} onChange={(e) => setF({ ...f, date: e.target.value })} /></label>
          <label className="field" style={{ margin: 0 }}><span>Do dnia (opcjonalnie)</span><input className="input" type="date" value={f.dateTo} onChange={(e) => setF({ ...f, dateTo: e.target.value })} /></label>
        </div>
        {f.dateTo && <div><span style={{ fontSize: 13, fontWeight: 600 }}>Tylko w te dni tygodnia (puste = codziennie)</span><div className="chips" style={{ marginTop: 6 }}>{[1, 2, 3, 4, 5, 6, 0].map((d) => <button type="button" key={d} className={`chip ${f.weekdays.includes(d) ? "on" : ""}`} onClick={() => toggle(d)}>{DOW[d]}</button>)}</div></div>}
        {f.kind !== "CLOSED" && (
          <div className="grid2">
            <label className="field" style={{ margin: 0 }}><span>{f.kind === "BREAK" ? "Przerwa od" : "Otwarte od"}</span><input className="input" type="time" value={f.open} onChange={(e) => setF({ ...f, open: e.target.value })} /></label>
            <label className="field" style={{ margin: 0 }}><span>{f.kind === "BREAK" ? "Przerwa do" : "Otwarte do"}</span><input className="input" type="time" value={f.close} onChange={(e) => setF({ ...f, close: e.target.value })} /></label>
          </div>
        )}
        <label className="field" style={{ margin: 0 }}><span>Notatka dla zespołu (opcjonalnie)</span><input className="input" placeholder="np. urlop, remont, event firmowy" value={f.note} onChange={(e) => setF({ ...f, note: e.target.value })} /></label>
        <label className="field" style={{ margin: 0 }}><span>Komunikat dla klientów (opcjonalnie)</span><input className="input" placeholder="np. 24 i 25 grudnia zamknięte. Wesołych Świąt!" value={f.message} onChange={(e) => setF({ ...f, message: e.target.value })} /><small>Pokaże się na stronie rezerwacji na 14 dni przed.</small></label>
        {err && <p className="err">{err}</p>}
        <div><button className="btn" disabled={busy || !f.date} onClick={add}>Zapisz</button></div>
      </div>
    </div>
  );
}
