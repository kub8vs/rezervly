"use client";

import { useState } from "react";
import { send } from "./client";

/** Przycisk, który wywołuje akcję w API i odświeża stronę (albo przechodzi pod adres z wyniku). */
export function ActionButton({ url, method = "POST", data = {}, label, confirm: ask, redirectKey, redirectTo, small, ghost }: { url: string; method?: string; data?: unknown; label: string; confirm?: string; redirectKey?: string; redirectTo?: string; small?: boolean; ghost?: boolean }) {
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");
  async function go() {
    if (ask && !window.confirm(ask)) return;
    setBusy(true); setErr("");
    const r = await send(url, method, data);
    if (!r.ok) { setErr(r.data.error ?? "Nie udało się."); setBusy(false); return; }
    if (redirectKey && redirectTo && r.data[redirectKey]) location.href = redirectTo + r.data[redirectKey];
    else location.reload();
  }
  return (
    <span style={{ display: "inline-flex", flexDirection: "column", gap: 4 }}>
      <button className={`btn ${small ? "small" : ""} ${ghost ? "ghost" : ""}`} disabled={busy} onClick={go}>{busy ? "Chwila…" : label}</button>
      {err && <span className="err" style={{ fontSize: 13 }}>{err}</span>}
    </span>
  );
}
