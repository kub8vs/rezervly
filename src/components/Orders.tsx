"use client";

import { useState } from "react";
import { send } from "./client";

const zl = (g: number) => `${(g / 100).toLocaleString("pl-PL", { minimumFractionDigits: 0, maximumFractionDigits: 2 })} zł`;
type V = { key: string; name: string; setup: number; monthly: number; months: number; features: string[] };

/** Klient: wybór wersji, akceptacja, płatność (tylko tryb testowy). */
export function OfferAccept({ token, versions, order, testPay }: { token: string; versions: V[]; order: { id: string; payStatus: string; setup: number; version: string } | null; testPay: boolean }) {
  const [key, setKey] = useState(versions.length === 1 ? versions[0].key : "");
  const [name, setName] = useState("");
  const [terms, setTerms] = useState(false);
  const [err, setErr] = useState("");
  const [busy, setBusy] = useState(false);
  const [o, setO] = useState(order);
  async function accept() {
    setBusy(true); setErr("");
    const r = await send("/api/zamowienia/akceptuj", "POST", { token, key, name, terms });
    setBusy(false);
    if (!r.ok) return setErr(r.data.error ?? "Nie udało się.");
    location.reload();
  }
  async function pay() {
    if (!o) return;
    setBusy(true); setErr("");
    const r = await send("/api/zamowienia/test-oplata", "POST", { token, orderId: o.id });
    setBusy(false);
    if (!r.ok) return setErr(r.data.error ?? "Nie udało się.");
    setO({ ...o, payStatus: "PAID" });
  }
  if (o) {
    return o.payStatus === "PAID" ? (
      <div className="box stack"><strong>Gotowe. Wersja: {o.version}.</strong><p>Konto Rezervly jest założone. Link do ustawienia hasła wysłaliśmy mailem. Odezwiemy się, żeby umówić wdrożenie i szkolenie.</p></div>
    ) : (
      <div className="box stack">
        <strong>Oferta przyjęta: {o.version}.</strong>
        <p>Do zapłaty teraz za wdrożenie: <strong>{zl(o.setup)}</strong>. Abonament rozliczamy osobno, zgodnie z ofertą.</p>
        {testPay ? <button className="btn" disabled={busy} onClick={pay}>{busy ? "Chwila…" : "Zapłać (tryb testowy, bez pieniędzy)"}</button> : <p className="mute">Płatność online jeszcze nie działa. Wyślemy fakturę mailem.</p>}
        {err && <p className="err">{err}</p>}
      </div>
    );
  }
  return (
    <div className="stack">
      <div className="grid2">
        {versions.map((v) => (
          <label key={v.key} className="box stack" style={{ cursor: "pointer", outline: key === v.key ? "2px solid var(--ink)" : undefined }}>
            <span className="row" style={{ gap: 8 }}><input type="radio" name="v" checked={key === v.key} onChange={() => setKey(v.key)} /> <strong>{v.name}</strong></span>
            <div style={{ display: "block" }}>Wdrożenie: <strong>{zl(v.setup)}</strong></div>
            <div style={{ display: "block" }}>Abonament: <strong>{zl(v.monthly)}</strong> / mies., minimum {v.months} mies.</div>
            {v.features.length > 0 && <ul style={{ margin: 0, paddingLeft: 18 }}>{v.features.map((f) => <li key={f}>{f}</li>)}</ul>}
          </label>
        ))}
      </div>
      <label>Imię i nazwisko osoby akceptującej<input value={name} onChange={(e) => setName(e.target.value)} /></label>
      <label className="row" style={{ gap: 8 }}><input type="checkbox" checked={terms} onChange={(e) => setTerms(e.target.checked)} /> Akceptuję ofertę i warunki współpracy przesłane w wiadomości.</label>
      <button className="btn" disabled={busy || !key || !terms} onClick={accept}>{busy ? "Chwila…" : "Akceptuję ofertę"}</button>
      {err && <p className="err">{err}</p>}
    </div>
  );
}

/** Operator: nowa oferta. Kwoty wpisuje operator (w złotych), system nie ma własnego cennika. */
export function OfferForm() {
  const empty = { name: "", setup: "", monthly: "", months: "6", features: "" };
  const [f, setF] = useState({ company: "", contact: "", email: "", phone: "", website: "", industry: "inne", note: "", days: "14" });
  const [vs, setVs] = useState([empty]);
  const [msg, setMsg] = useState(""); const [err, setErr] = useState("");
  const g = (s: string) => Math.round(Number(s.replace(",", ".") || 0) * 100);
  async function save() {
    setErr(""); setMsg("");
    const versions = vs.filter((v) => v.name.trim()).map((v, i) => ({ key: `v${i + 1}`, name: v.name, setup: g(v.setup), monthly: g(v.monthly), months: Number(v.months) || 1, features: v.features.split("\n").map((x) => x.trim()).filter(Boolean) }));
    const r = await send("/api/operator/oferty", "POST", { ...f, days: Number(f.days) || 14, phone: f.phone || null, website: f.website || null, note: f.note || null, versions });
    if (!r.ok) return setErr(r.data.error ?? "Nie udało się.");
    setMsg(`${location.origin}${r.data.url}`);
  }
  const inp = (k: keyof typeof f, label: string) => <label>{label}<input value={f[k]} onChange={(e) => setF({ ...f, [k]: e.target.value })} /></label>;
  return (
    <div className="box stack">
      <strong>Nowa oferta</strong>
      <div className="grid2">{inp("company", "Firma")}{inp("contact", "Osoba")}{inp("email", "E-mail")}{inp("phone", "Telefon")}{inp("website", "Strona")}{inp("industry", "Branża (szablon)")}{inp("days", "Ważna dni")}</div>
      {vs.map((v, i) => (
        <div key={i} className="grid2" style={{ borderTop: "1px solid var(--line)", paddingTop: 8 }}>
          {(["name", "setup", "monthly", "months"] as const).map((k) => <label key={k}>{{ name: "Wersja", setup: "Wdrożenie (zł)", monthly: "Abonament (zł/mies.)", months: "Minimum (mies.)" }[k]}<input value={v[k]} onChange={(e) => setVs(vs.map((x, j) => (j === i ? { ...x, [k]: e.target.value } : x)))} /></label>)}
          <label style={{ gridColumn: "1 / -1" }}>Co zawiera (jedna rzecz w linii)<textarea rows={3} value={v.features} onChange={(e) => setVs(vs.map((x, j) => (j === i ? { ...x, features: e.target.value } : x)))} /></label>
        </div>
      ))}
      <div className="row" style={{ gap: 8 }}>
        {vs.length < 4 && <button className="btn small ghost" onClick={() => setVs([...vs, empty])}>+ wersja</button>}
        <button className="btn" onClick={save}>Utwórz prywatny link</button>
      </div>
      <label>Notatka dla klienta<textarea rows={2} value={f.note} onChange={(e) => setF({ ...f, note: e.target.value })} /></label>
      {msg && <p className="okmsg">Link do wysłania klientowi (wysyłasz sam): <code>{msg}</code></p>}
      {err && <p className="err">{err}</p>}
    </div>
  );
}

/** Operator: etap wdrożenia i lista startowa. */
export function OrderControls({ id, stage, stages, checklist, launch, hasBusiness }: { id: string; stage: string; stages: [string, string][]; checklist: Record<string, boolean>; launch: [string, string][]; hasBusiness: boolean }) {
  const [c, setC] = useState(checklist); const [err, setErr] = useState(""); const [busy, setBusy] = useState(false);
  async function patch(d: unknown) {
    setBusy(true); setErr("");
    const r = await send(`/api/operator/zamowienia/${id}`, "PATCH", d);
    setBusy(false);
    if (!r.ok) { setErr(r.data.error ?? "Nie udało się."); return false; }
    return true;
  }
  return (
    <div className="stack" style={{ gap: 6 }}>
      {launch.map(([k, l]) => (
        <label key={k} className="row" style={{ gap: 8, fontSize: 14 }}>
          <input type="checkbox" checked={!!c[k]} disabled={busy || !hasBusiness} onChange={async (e) => { const v = e.target.checked; if (await patch({ check: { key: k, done: v } })) setC({ ...c, [k]: v }); }} /> {l}
        </label>
      ))}
      <div className="row" style={{ gap: 8, flexWrap: "wrap" }}>
        <select style={{ maxWidth: "100%" }} defaultValue={stage} disabled={busy} onChange={async (e) => { if (!(await patch({ stage: e.target.value }))) e.target.value = stage; else location.reload(); }}>
          {stages.map(([k, l]) => <option key={k} value={k}>{l}</option>)}
        </select>
        {hasBusiness && <button className="btn small ghost" disabled={busy} onClick={() => patch({ resendInvite: true })}>Wyślij zaproszenie ponownie</button>}
      </div>
      {err && <p className="err">{err}</p>}
    </div>
  );
}
