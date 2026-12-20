"use client";

import { useState } from "react";
import { send } from "./client";

const LABEL: Record<string, string> = { OWNER: "Szef", RECEPTION: "Recepcja", STAFF: "Pracownik", ACCOUNTING: "Księgowość" };
type R = { id: string; name: string };

export function TeamRow({ user, resources, me }: { user: { id: string; email: string; name: string | null; role: string; resourceId: string | null; active: boolean }; resources: R[]; me: boolean }) {
  const [busy, setBusy] = useState(false);
  const [pass, setPass] = useState("");
  const [msg, setMsg] = useState("");
  async function patch(data: object) {
    setBusy(true); setMsg("");
    const r = await send(`/api/panel/zespol/${user.id}`, "PATCH", data);
    setBusy(false);
    if (r.ok) { setMsg("Zapisane ✓"); setPass(""); } else setMsg(r.data.error ?? "Nie udało się.");
  }
  return (
    <div className="row" style={{ flexWrap: "wrap", opacity: user.active ? 1 : 0.5 }}>
      <div className="grow" style={{ minWidth: 200 }}><strong>{user.name || user.email}</strong>{me && <span className="pill sky" style={{ marginLeft: 8 }}>Ty</span>}<div className="mute" style={{ fontSize: 14 }}>{user.email}</div></div>
      <select className="input" style={{ width: 150 }} disabled={busy || me} defaultValue={user.role} onChange={(e) => patch({ role: e.target.value })}>
        {Object.entries(LABEL).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
      </select>
      {user.role === "STAFF" && (
        <select className="input" style={{ width: 170 }} disabled={busy} defaultValue={user.resourceId ?? ""} onChange={(e) => patch({ resourceId: e.target.value || null })}>
          <option value="">grafik: wszystko</option>
          {resources.map((r) => <option key={r.id} value={r.id}>{r.name}</option>)}
        </select>
      )}
      <input className="input" style={{ width: 160 }} type="password" placeholder="nowe hasło" value={pass} onChange={(e) => setPass(e.target.value)} />
      <button className="btn ghost small" disabled={busy || pass.length < 8} onClick={() => patch({ password: pass })}>Ustaw</button>
      {!me && <button className="link mute" disabled={busy} onClick={() => patch({ active: !user.active }).then(() => location.reload())}>{user.active ? "wyłącz dostęp" : "włącz dostęp"}</button>}
      {msg && <span className="okmsg" style={{ width: "100%" }}>{msg}</span>}
    </div>
  );
}

export function TeamAdd({ resources }: { resources: R[] }) {
  const [open, setOpen] = useState(false);
  const [f, setF] = useState({ email: "", name: "", role: "RECEPTION", resourceId: "", password: "" });
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");
  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true); setErr("");
    const r = await send("/api/panel/zespol", "POST", { ...f, resourceId: f.resourceId || null });
    if (r.ok) location.reload(); else { setErr(r.data.error ?? "Nie udało się."); setBusy(false); }
  }
  if (!open) return <button className="btn" onClick={() => setOpen(true)}>+ Dodaj osobę</button>;
  return (
    <form onSubmit={submit} className="fade" style={{ borderTop: "1px solid var(--ink)", paddingTop: 20, maxWidth: 640 }}>
      <div className="grid2">
        <label className="field"><span>E-mail</span><input className="input" type="email" required value={f.email} onChange={(e) => setF({ ...f, email: e.target.value })} /></label>
        <label className="field"><span>Imię</span><input className="input" value={f.name} onChange={(e) => setF({ ...f, name: e.target.value })} /></label>
        <label className="field"><span>Rola</span><select className="input" value={f.role} onChange={(e) => setF({ ...f, role: e.target.value })}>{Object.entries(LABEL).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select></label>
        {f.role === "STAFF" && <label className="field"><span>Czyj grafik widzi</span><select className="input" value={f.resourceId} onChange={(e) => setF({ ...f, resourceId: e.target.value })}><option value="">Wszystko</option>{resources.map((r) => <option key={r.id} value={r.id}>{r.name}</option>)}</select></label>}
        <label className="field"><span>Hasło startowe</span><input className="input" type="text" required minLength={8} value={f.password} onChange={(e) => setF({ ...f, password: e.target.value })} /><small>Min. 8 znaków. Przekaż je osobiście.</small></label>
      </div>
      {err && <p className="err">{err}</p>}
      <div style={{ display: "flex", gap: 10 }}>
        <button className="btn" disabled={busy}>{busy ? "Dodaję…" : "Dodaj"}</button>
        <button type="button" className="btn ghost" onClick={() => setOpen(false)}>Anuluj</button>
      </div>
    </form>
  );
}
