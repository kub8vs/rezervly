"use client";

import { useState } from "react";
import { send } from "./client";

const toGr = (s: string) => Math.round(parseFloat(s.replace(",", ".") || "0") * 100);

/** Sprzedaż bonu na miejscu: 3 pola i gotowe. Kod pokazuje się od razu do wpisania na kartce. */
export function VoucherSale({ services }: { services: { id: string; name: string; price: number }[] }) {
  const [open, setOpen] = useState(false);
  const [f, setF] = useState({ kind: "AMOUNT", serviceId: services[0]?.id ?? "", amount: "200", price: "", buyerName: "", buyerEmail: "", recipient: "", message: "" });
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");
  const [code, setCode] = useState("");
  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true); setErr("");
    const r = await send("/api/panel/bony", "POST", {
      kind: f.kind, serviceId: f.kind === "SERVICE" ? f.serviceId : null, amount: f.kind === "AMOUNT" ? toGr(f.amount) : null,
      price: f.price ? toGr(f.price) : null, buyerName: f.buyerName, buyerEmail: f.buyerEmail, recipient: f.recipient, message: f.message,
    });
    setBusy(false);
    if (r.ok) setCode(r.data.code); else setErr(r.data.error ?? "Nie udało się.");
  }
  if (code) return (
    <div className="box fade">
      <p className="eyebrow">Bon sprzedany</p>
      <p style={{ fontSize: 40, letterSpacing: ".08em", margin: "8px 0" }}><strong>{code}</strong></p>
      <p className="mute">{f.buyerEmail ? "Kod poszedł też mailem do kupującego." : "Przepisz kod na bon albo wydrukuj tę stronę."}</p>
      <button className="btn" onClick={() => location.reload()}>Gotowe</button>
    </div>
  );
  if (!open) return <button className="btn" onClick={() => setOpen(true)}>+ Sprzedaj bon na miejscu</button>;
  return (
    <form onSubmit={submit} className="fade" style={{ borderTop: "1px solid var(--ink)", paddingTop: 20, maxWidth: 640 }}>
      <div className="chips" style={{ marginBottom: 18 }}>
        <button type="button" className={`chip ${f.kind === "AMOUNT" ? "on" : ""}`} onClick={() => setF({ ...f, kind: "AMOUNT" })}>Na kwotę</button>
        {services.length > 0 && <button type="button" className={`chip ${f.kind === "SERVICE" ? "on" : ""}`} onClick={() => setF({ ...f, kind: "SERVICE" })}>Na usługę</button>}
      </div>
      <div className="grid2">
        {f.kind === "AMOUNT" ? (
          <label className="field"><span>Wartość bonu (zł)</span><input className="input" inputMode="decimal" required value={f.amount} onChange={(e) => setF({ ...f, amount: e.target.value })} /></label>
        ) : (
          <label className="field"><span>Usługa</span><select className="input" value={f.serviceId} onChange={(e) => setF({ ...f, serviceId: e.target.value })}>{services.map((s) => <option key={s.id} value={s.id}>{s.name} · {s.price / 100} zł</option>)}</select></label>
        )}
        <label className="field"><span>Klient płaci (zł)</span><input className="input" inputMode="decimal" value={f.price} onChange={(e) => setF({ ...f, price: e.target.value })} placeholder="= wartość" /><small>Zostaw puste, jeśli płaci pełną wartość.</small></label>
        <label className="field"><span>Kupujący</span><input className="input" required value={f.buyerName} onChange={(e) => setF({ ...f, buyerName: e.target.value })} /></label>
        <label className="field"><span>E-mail kupującego <span className="mute" style={{ fontWeight: 400 }}>(opcjonalnie)</span></span><input className="input" type="email" value={f.buyerEmail} onChange={(e) => setF({ ...f, buyerEmail: e.target.value })} /></label>
        <label className="field"><span>Dla kogo <span className="mute" style={{ fontWeight: 400 }}>(opcjonalnie)</span></span><input className="input" value={f.recipient} onChange={(e) => setF({ ...f, recipient: e.target.value })} /></label>
        <label className="field"><span>Dedykacja <span className="mute" style={{ fontWeight: 400 }}>(opcjonalnie)</span></span><input className="input" value={f.message} onChange={(e) => setF({ ...f, message: e.target.value })} /></label>
      </div>
      {err && <p className="err">{err}</p>}
      <div style={{ display: "flex", gap: 10 }}>
        <button className="btn" disabled={busy}>{busy ? "Zapisuję…" : "Sprzedaj (zapłacone na miejscu)"}</button>
        <button type="button" className="btn ghost" onClick={() => setOpen(false)}>Anuluj</button>
      </div>
    </form>
  );
}
