"use client";

import { useState } from "react";
import { send } from "./client";

/** Przyciski przy rezerwacji. Jedno kliknięcie na typową akcję, potwierdzenie przy odwołaniu. */
export function BookingActions({ id, status, past, paid = 0, canRefund = false }: { id: string; status: string; past: boolean; paid?: number; canRefund?: boolean }) {
  const [busy, setBusy] = useState(false);
  const [ask, setAsk] = useState(false);
  const [refund, setRefund] = useState(true);
  const [err, setErr] = useState("");
  async function set(s: string, extra: object = {}) {
    setBusy(true);
    setErr("");
    const r = await send(`/api/panel/rezerwacje/${id}`, "PATCH", { status: s, ...extra });
    if (r.ok && r.data?.warning) { setErr(r.data.warning); setBusy(false); setTimeout(() => location.reload(), 8000); }
    else if (r.ok) location.reload();
    else { setErr(r.data.error ?? "Nie udało się."); setBusy(false); }
  }
  const error = err && <div className="err" style={{ fontSize: 13 }}>{err}</div>;
  if (status === "CANCELLED") return <>{error}<button className="link mute" disabled={busy} onClick={() => set("CONFIRMED")}>przywróć</button></>;
  if (status === "COMPLETED" || status === "NO_SHOW") return <>{error}<button className="link mute" disabled={busy} onClick={() => set("CONFIRMED")}>cofnij</button></>;
  if (ask)
    return (
      <span style={{ display: "inline-flex", gap: 8, flexWrap: "wrap", justifyContent: "flex-end", alignItems: "center" }}>
        {paid > 0 && canRefund && (
          <label className="toggle" style={{ fontSize: 13 }}><input type="checkbox" checked={refund} onChange={(e) => setRefund(e.target.checked)} /> zwróć {(paid / 100).toFixed(2).replace(".", ",")} zł</label>
        )}
        <button className="btn danger small" disabled={busy} onClick={() => set("CANCELLED", paid > 0 && canRefund && refund ? { refund: paid } : {})}>Odwołaj i powiadom</button>
        <button className="btn ghost small" onClick={() => setAsk(false)}>Nie</button>
        {error}
      </span>
    );
  return (
    <span style={{ display: "inline-flex", gap: 8, flexWrap: "wrap", justifyContent: "flex-end" }}>
      {status !== "PENDING" && <button className="btn small" disabled={busy} onClick={() => set("COMPLETED")}>Przyszedł ✓</button>}
      {past && status !== "PENDING" && <button className="btn ghost small" disabled={busy} onClick={() => set("NO_SHOW")}>Nie przyszedł</button>}
      {!past && <button className="btn ghost small" disabled={busy} onClick={() => setAsk(true)}>Odwołaj</button>}
      {error}
    </span>
  );
}
