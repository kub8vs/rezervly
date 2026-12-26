"use client";

import { useState } from "react";
import { send } from "./client";

export function CodeForm() {
  const [f, setF] = useState({ code: "", type: "percent", value: "10", maxUses: "", validFrom: "", validTo: "", panelOnly: false, stacks: true });
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");
  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true); setErr("");
    const v = parseFloat(f.value.replace(",", ".") || "0");
    const r = await send("/api/panel/kody", "POST", {
      code: f.code, percent: f.type === "percent" ? Math.round(v) : null, amountOff: f.type === "amount" ? Math.round(v * 100) : null,
      maxUses: f.maxUses ? +f.maxUses : null, validFrom: f.validFrom || null, validTo: f.validTo || null, panelOnly: f.panelOnly, stacks: f.stacks,
    });
    if (r.ok) location.reload(); else { setErr(r.data.error ?? "Nie udało się."); setBusy(false); }
  }
  return (
    <form onSubmit={submit} style={{ borderTop: "1px solid var(--ink)", paddingTop: 20 }}>
      <div className="grid2">
        <label className="field"><span>Kod</span><input className="input" required value={f.code} onChange={(e) => setF({ ...f, code: e.target.value.toUpperCase() })} placeholder="np. ZIMA20" /></label>
        <label className="field"><span>Rabat</span>
          <div style={{ display: "flex", gap: 8 }}>
            <input className="input" inputMode="decimal" required value={f.value} onChange={(e) => setF({ ...f, value: e.target.value })} style={{ width: 120 }} />
            <select className="input" value={f.type} onChange={(e) => setF({ ...f, type: e.target.value })}><option value="percent">%</option><option value="amount">zł</option></select>
          </div>
        </label>
        <label className="field"><span>Od dnia <span className="mute" style={{ fontWeight: 400 }}>(opcjonalnie)</span></span><input className="input" type="date" value={f.validFrom} onChange={(e) => setF({ ...f, validFrom: e.target.value })} /></label>
        <label className="field"><span>Do dnia <span className="mute" style={{ fontWeight: 400 }}>(opcjonalnie)</span></span><input className="input" type="date" value={f.validTo} onChange={(e) => setF({ ...f, validTo: e.target.value })} /></label>
        <label className="field"><span>Ile razy można użyć <span className="mute" style={{ fontWeight: 400 }}>(puste = bez limitu)</span></span><input className="input" inputMode="numeric" value={f.maxUses} onChange={(e) => setF({ ...f, maxUses: e.target.value.replace(/\D/g, "") })} /></label>
        <label className="toggle" style={{ alignSelf: "center" }}><input type="checkbox" checked={f.panelOnly} onChange={(e) => setF({ ...f, panelOnly: e.target.checked })} /> Tylko w panelu (telefon, na miejscu)</label>
        <label className="toggle" style={{ alignSelf: "center" }}><input type="checkbox" checked={f.stacks} onChange={(e) => setF({ ...f, stacks: e.target.checked })} /> Łączy się z rabatem grupowym i promocją</label>
      </div>
      {err && <p className="err">{err}</p>}
      <button className="btn" disabled={busy}>{busy ? "Zapisuję…" : "Dodaj kod"}</button>
    </form>
  );
}

export function CodeToggle({ id, active }: { id: string; active: boolean }) {
  return <button className="link mute" onClick={async () => { const r = await send(`/api/panel/kody/${id}`, "PATCH", { active: !active }); if (r.ok) location.reload(); }}>{active ? "wyłącz" : "włącz"}</button>;
}
