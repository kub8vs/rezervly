"use client";

import { useState } from "react";
import { fmtDay, fmtTime } from "@/lib/time";
import { send } from "./client";

type R = { id: string; name: string; note: string | null; until: string | null; on: boolean };

/** Serwis stanowiska: jedno kliknięcie wyłącza z rezerwacji, z powodem i opcjonalną datą końca. */
export function ServiceToggle({ resources, tz }: { resources: R[]; tz: string }) {
  const [open, setOpen] = useState<string | null>(null);
  const [f, setF] = useState({ note: "", until: "" });
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");
  async function save(id: string, on: boolean) {
    setBusy(true); setErr("");
    const r = await send(`/api/panel/stanowiska/${id}/serwis`, "POST", on ? { note: f.note, until: f.until ? new Date(f.until).toISOString() : null } : { off: true });
    if (r.ok) location.reload(); else { setErr(r.data.error ?? "Nie udało się."); setBusy(false); }
  }
  return (
    <div className="rows" style={{ marginTop: 12 }}>
      {resources.map((r) => (
        <div key={r.id} className="row" style={{ flexWrap: "wrap" }}>
          <div className="grow">
            <strong>{r.name}</strong>
            <div className="mute" style={{ fontSize: 14 }}>{r.on ? `W serwisie: ${r.note}${r.until ? ` (do ${`${fmtDay(new Date(r.until), tz, { day: "numeric", month: "short" })}, ${fmtTime(new Date(r.until), tz)}`})` : " (do odwołania)"}` : "Działa"}</div>
          </div>
          {r.on ? (
            <button className="btn small" disabled={busy} onClick={() => save(r.id, false)}>Włącz z powrotem</button>
          ) : open === r.id ? (
            <span style={{ display: "flex", gap: 8, flexWrap: "wrap", width: "100%" }}>
              <input className="input" placeholder="Powód, np. wymiana kierownicy" value={f.note} onChange={(e) => setF({ ...f, note: e.target.value })} style={{ flex: 2, minWidth: 200 }} />
              <input className="input" type="datetime-local" value={f.until} onChange={(e) => setF({ ...f, until: e.target.value })} style={{ flex: 1, minWidth: 180 }} title="Do kiedy (puste = do odwołania)" />
              <button className="btn danger small" disabled={busy || f.note.trim().length < 2} onClick={() => save(r.id, true)}>Wyłącz</button>
              <button className="btn ghost small" onClick={() => setOpen(null)}>Anuluj</button>
              {err && <span className="err">{err}</span>}
            </span>
          ) : (
            <button className="btn ghost small" onClick={() => { setOpen(r.id); setF({ note: "", until: "" }); }}>Serwis</button>
          )}
        </div>
      ))}
    </div>
  );
}
