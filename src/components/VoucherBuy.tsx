"use client";

import { useState } from "react";

const zl = (g: number) => (g % 100 ? (g / 100).toFixed(2).replace(".", ",") : g / 100) + " zł";

export function VoucherBuy({ slug, services }: { slug: string; services: { id: string; name: string; price: number }[] }) {
  const [kind, setKind] = useState<"AMOUNT" | "SERVICE">("AMOUNT");
  const [amount, setAmount] = useState(200);
  const [serviceId, setServiceId] = useState(services[0]?.id ?? "");
  const [f, setF] = useState({ buyerName: "", buyerEmail: "", recipient: "", message: "", www: "" });
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");
  const price = kind === "AMOUNT" ? amount * 100 : services.find((s) => s.id === serviceId)?.price ?? 0;
  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true); setErr("");
    const r = await fetch(`/api/public/${slug}/bon`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ kind, serviceId: kind === "SERVICE" ? serviceId : null, amount: kind === "AMOUNT" ? amount * 100 : null, ...f }) }).catch(() => null);
    const d = await r?.json().catch(() => ({}));
    if (r?.ok && d.checkoutUrl) { location.href = d.checkoutUrl; return; }
    setErr(d?.error ?? "Brak połączenia. Spróbuj jeszcze raz.");
    setBusy(false);
  }
  return (
    <form onSubmit={submit}>
      <div className="chips" style={{ marginBottom: 20 }}>
        <button type="button" className={`chip ${kind === "AMOUNT" ? "on" : ""}`} onClick={() => setKind("AMOUNT")}>Na kwotę</button>
        {services.length > 0 && <button type="button" className={`chip ${kind === "SERVICE" ? "on" : ""}`} onClick={() => setKind("SERVICE")}>Na usługę</button>}
      </div>
      {kind === "AMOUNT" ? (
        <div className="field">
          <span style={{ display: "block", fontSize: 13, fontWeight: 600, marginBottom: 6 }}>Kwota</span>
          <div className="chips">{[100, 150, 200, 300, 500].map((n) => <button type="button" key={n} className={`chip ${amount === n ? "on" : ""}`} onClick={() => setAmount(n)}>{n} zł</button>)}</div>
        </div>
      ) : (
        <div className="rows" style={{ marginBottom: 20 }}>
          {services.map((s) => (
            <button type="button" key={s.id} className={`row ${serviceId === s.id ? "on" : ""}`} onClick={() => setServiceId(s.id)}>
              <strong className="grow">{s.name}</strong><strong>{zl(s.price)}</strong>
            </button>
          ))}
        </div>
      )}
      <label className="field"><span>Dla kogo <span className="mute" style={{ fontWeight: 400 }}>(opcjonalnie)</span></span><input className="input" value={f.recipient} onChange={(e) => setF({ ...f, recipient: e.target.value })} /></label>
      <label className="field"><span>Życzenia <span className="mute" style={{ fontWeight: 400 }}>(opcjonalnie)</span></span><input className="input" maxLength={300} value={f.message} onChange={(e) => setF({ ...f, message: e.target.value })} /></label>
      <label className="field"><span>Twoje imię i nazwisko</span><input className="input" required minLength={2} autoComplete="name" value={f.buyerName} onChange={(e) => setF({ ...f, buyerName: e.target.value })} /></label>
      <label className="field"><span>Twój e-mail</span><input className="input" required type="email" autoComplete="email" value={f.buyerEmail} onChange={(e) => setF({ ...f, buyerEmail: e.target.value })} /><small>Tu wyślemy kod bonu.</small></label>
      <label className="sr" aria-hidden>Strona www<input tabIndex={-1} autoComplete="off" value={f.www} onChange={(e) => setF({ ...f, www: e.target.value })} /></label>
      {err && <p className="err">{err}</p>}
      <button className="btn wide" disabled={busy || !price}>{busy ? "Przechodzę do płatności…" : `Kupuję i płacę · ${zl(price)}`}</button>
    </form>
  );
}
