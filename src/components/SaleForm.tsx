"use client";

import { useState } from "react";
import { send } from "./client";

export function SaleForm({ quick }: { quick: { product: string; unit: number }[] }) {
  const [f, setF] = useState({ product: "", qty: 1, unit: "", method: "CASH" });
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");
  const unit = Math.round(Number(f.unit.replace(",", ".")) * 100) || 0;
  async function save() {
    setBusy(true); setErr("");
    const r = await send("/api/panel/sprzedaz", "POST", { product: f.product, qty: f.qty, amount: unit * f.qty, method: f.method });
    if (r.ok) location.reload(); else { setErr(r.data.error ?? "Nie udało się."); setBusy(false); }
  }
  return (
    <div className="box" style={{ display: "grid", gap: 12 }}>
      {quick.length > 0 && <div className="chips">{quick.map((q) => <button type="button" key={q.product} className="chip" onClick={() => setF({ ...f, product: q.product, unit: (q.unit / 100).toString().replace(".", ",") })}>{q.product}</button>)}</div>}
      <div style={{ display: "grid", gridTemplateColumns: "2fr 80px 1fr", gap: 10 }}>
        <label className="field" style={{ margin: 0 }}><span>Co</span><input className="input" placeholder="np. Woda, czapka, karnet 5h" value={f.product} onChange={(e) => setF({ ...f, product: e.target.value })} /></label>
        <label className="field" style={{ margin: 0 }}><span>Ile</span><input className="input" type="number" min={1} value={f.qty} onChange={(e) => setF({ ...f, qty: Math.max(1, Number(e.target.value) || 1) })} /></label>
        <label className="field" style={{ margin: 0 }}><span>Cena za sztukę (zł)</span><input className="input" inputMode="decimal" value={f.unit} onChange={(e) => setF({ ...f, unit: e.target.value })} /></label>
      </div>
      <div className="chips">{[["CASH", "Gotówka"], ["CARD", "Karta"], ["BLIK", "BLIK"], ["TRANSFER", "Przelew"]].map(([k, l]) => <button type="button" key={k} className={`chip ${f.method === k ? "on" : ""}`} onClick={() => setF({ ...f, method: k })}>{l}</button>)}</div>
      {err && <p className="err">{err}</p>}
      <div><button className="btn" disabled={busy || f.product.trim().length < 2 || !unit} onClick={save}>Zapisz sprzedaż{unit ? ` · ${((unit * f.qty) / 100).toFixed(2).replace(".", ",")} zł` : ""}</button></div>
    </div>
  );
}

export function SaleDelete({ id }: { id: string }) {
  const [busy, setBusy] = useState(false);
  return <button className="link mute" disabled={busy} onClick={async () => { setBusy(true); const r = await fetch(`/api/panel/sprzedaz?id=${id}`, { method: "DELETE" }); if (r.ok) location.reload(); else setBusy(false); }}>usuń</button>;
}
