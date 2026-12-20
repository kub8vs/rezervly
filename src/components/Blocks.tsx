"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { send } from "./client";

export function BlockForm({ resources, label, today }: { resources: { id: string; name: string }[]; label: string; today: string }) {
  const [f, setF] = useState({ resourceId: "", date: today, from: "10:00", to: "14:00", note: "" });
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");
  const [msg, setMsg] = useState("");
  const router = useRouter();
  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true); setErr("");
    const r = await send("/api/panel/blokady", "POST", { ...f, resourceId: f.resourceId || null });
    setBusy(false);
    if (!r.ok) return setErr(r.data.error ?? "Nie udało się.");
    setMsg(r.data.clashes ? `Zablokowane. Uwaga: w tym czasie są już rezerwacje (${r.data.clashes}). Zostają – zadzwoń do klientów albo odwołaj je w „Dziś”.` : "Zablokowane ✓");
    router.refresh();
  }
  return (
    <form onSubmit={submit} style={{ borderTop: "1px solid var(--ink)", paddingTop: 20 }}>
      <div className="grid2">
        <label className="field"><span>{label}</span>
          <select className="input" value={f.resourceId} onChange={(e) => setF({ ...f, resourceId: e.target.value })}>
            <option value="">Wszystkie naraz</option>
            {resources.map((r) => <option key={r.id} value={r.id}>{r.name}</option>)}
          </select>
        </label>
        <label className="field"><span>Dzień</span><input className="input" type="date" required value={f.date} onChange={(e) => setF({ ...f, date: e.target.value })} /></label>
        <label className="field"><span>Od</span><input className="input" type="time" step={300} required value={f.from} onChange={(e) => setF({ ...f, from: e.target.value })} /></label>
        <label className="field"><span>Do</span><input className="input" type="time" step={300} required value={f.to} onChange={(e) => setF({ ...f, to: e.target.value })} /></label>
      </div>
      <label className="field"><span>Powód <span className="mute" style={{ fontWeight: 400 }}>(widzi tylko zespół)</span></span><input className="input" value={f.note} onChange={(e) => setF({ ...f, note: e.target.value })} placeholder="np. impreza firmowa, serwis" /></label>
      {err && <p className="err">{err}</p>}
      {msg && <p className="okmsg">{msg}</p>}
      <button className="btn" disabled={busy}>{busy ? "Zapisuję…" : "Zablokuj"}</button>
    </form>
  );
}

export function BlockDelete({ id }: { id: string }) {
  const [busy, setBusy] = useState(false);
  return <button className="btn ghost small" disabled={busy} onClick={async () => { setBusy(true); const r = await send(`/api/panel/blokady/${id}`, "DELETE", {}); if (r.ok) location.reload(); else setBusy(false); }}>Usuń</button>;
}
