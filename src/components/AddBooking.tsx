"use client";

import { useEffect, useState } from "react";
import { send } from "./client";

type Slot = { start: string; time: string; free: string[] };

export function AddBooking({ slug, services, resources, date: initialDate, label }: { slug: string; services: { id: string; name: string }[]; resources: { id: string; name: string }[]; date: string; label: string }) {
  const [open, setOpen] = useState(false);
  const [f, setF] = useState({ serviceId: services[0]?.id ?? "", date: initialDate, start: "", ids: [] as string[], name: "", phone: "", email: "", note: "", code: "", pay: "onsite" });
  const [slots, setSlots] = useState<Slot[] | null>(null);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");
  useEffect(() => {
    if (!open || !f.serviceId) return;
    setSlots(null);
    const q = new URLSearchParams({ usluga: f.serviceId, data: f.date });
    if (f.ids.length) q.set("ile", String(f.ids.length));
    fetch(`/api/public/${slug}/sloty?${q}`).then((r) => r.json()).then((d) => setSlots((d.slots ?? []).filter((s: Slot) => f.ids.every((id) => s.free.includes(id)))));
  }, [open, f.serviceId, f.date, f.ids, slug]);
  const toggle = (id: string) => setF({ ...f, start: "", ids: f.ids.includes(id) ? f.ids.filter((x) => x !== id) : [...f.ids, id] });
  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true); setErr("");
    const r = await send("/api/panel/rezerwacje", "POST", { serviceId: f.serviceId, start: f.start, resourceIds: f.ids, name: f.name, phone: f.phone, email: f.email, note: f.note, code: f.code || null, payOnline: f.pay === "link" });
    if (r.ok) { if (r.data.paymentUrl) alert(`Zapisano ${r.data.codes.join(", ")}. Klient dostał link do zapłaty SMS-em${f.email ? " i mailem" : ""}.`); location.reload(); }
    else { setErr(r.data.error); setBusy(false); }
  }
  if (!open) return <button className="btn" onClick={() => setOpen(true)}>+ Dodaj rezerwację (np. z telefonu)</button>;
  return (
    <form onSubmit={submit} className="fade" style={{ borderTop: "1px solid var(--ink)", paddingTop: 20, maxWidth: 640 }}>
      <h3 style={{ fontSize: 22, marginBottom: 16 }}>Nowa rezerwacja</h3>
      <div className="grid2">
        <label className="field"><span>Usługa</span><select className="input" value={f.serviceId} onChange={(e) => setF({ ...f, serviceId: e.target.value, start: "" })}>{services.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}</select></label>
        <label className="field"><span>Dzień</span><input className="input" type="date" value={f.date} onChange={(e) => setF({ ...f, date: e.target.value, start: "" })} /></label>
      </div>
      {resources.length > 1 && (
        <div className="field"><span style={{ display: "block", fontSize: 13, fontWeight: 600, marginBottom: 6 }}>{label} (możesz wybrać kilka: grupa)</span>
          <div className="chips">
            <button type="button" className={`chip ${f.ids.length === 0 ? "on" : ""}`} onClick={() => setF({ ...f, ids: [], start: "" })}>Pierwsze wolne</button>
            {resources.map((r) => <button type="button" key={r.id} className={`chip ${f.ids.includes(r.id) ? "on" : ""}`} onClick={() => toggle(r.id)}>{r.name}</button>)}
            <button type="button" className="chip" onClick={() => setF({ ...f, ids: resources.map((r) => r.id), start: "" })}>Wszystkie</button>
          </div>
        </div>
      )}
      <div className="field"><span style={{ display: "block", fontSize: 13, fontWeight: 600, marginBottom: 6 }}>Godzina</span>
        {slots === null ? <p className="mute pulse">Sprawdzam…</p> : slots.length === 0 ? <p className="mute">Brak wolnych godzin tego dnia.</p> : (
          <div className="chips">{slots.map((s) => <button type="button" key={s.start} className={`chip ${f.start === s.start ? "on" : ""}`} onClick={() => setF({ ...f, start: s.start })}>{s.time}</button>)}</div>
        )}
      </div>
      <div className="grid2">
        <label className="field"><span>Imię i nazwisko</span><input className="input" required value={f.name} onChange={(e) => setF({ ...f, name: e.target.value })} /></label>
        <label className="field"><span>Telefon</span><input className="input" required type="tel" value={f.phone} onChange={(e) => setF({ ...f, phone: e.target.value })} /><small>Klient dostanie SMS z potwierdzeniem.</small></label>
      </div>
      <div className="grid2">
        <label className="field"><span>E-mail (opcjonalnie)</span><input className="input" type="email" value={f.email} onChange={(e) => setF({ ...f, email: e.target.value })} /></label>
        <label className="field"><span>Kod rabatowy albo bon</span><input className="input" value={f.code} onChange={(e) => setF({ ...f, code: e.target.value })} /></label>
      </div>
      <div className="field"><span style={{ display: "block", fontSize: 13, fontWeight: 600, marginBottom: 6 }}>Płatność</span>
        <div className="chips"><button type="button" className={`chip ${f.pay === "onsite" ? "on" : ""}`} onClick={() => setF({ ...f, pay: "onsite" })}>Na miejscu</button><button type="button" className={`chip ${f.pay === "link" ? "on" : ""}`} onClick={() => setF({ ...f, pay: "link" })}>Link do zapłaty (SMS)</button></div>
      </div>
      <label className="field"><span>Notatka (opcjonalnie)</span><input className="input" value={f.note} onChange={(e) => setF({ ...f, note: e.target.value })} /></label>
      {err && <p className="err">{err}</p>}
      <div style={{ display: "flex", gap: 10 }}>
        <button className="btn" disabled={busy || !f.start}>{busy ? "Zapisuję…" : f.start ? "Zapisz rezerwację" : "Wybierz godzinę"}</button>
        <button type="button" className="btn ghost" onClick={() => setOpen(false)}>Anuluj</button>
      </div>
    </form>
  );
}
