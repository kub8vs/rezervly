"use client";

import { useState } from "react";

export function TestPay({ refId }: { refId: string }) {
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");
  async function go(pay: boolean) {
    setBusy(true);
    const r = await fetch("/api/test-pay", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ ref: refId, pay }) }).catch(() => null);
    const d = await r?.json().catch(() => ({}));
    if (r?.ok && d.back) location.href = d.back;
    else { setErr(d?.error ?? "Nie udało się."); setBusy(false); }
  }
  return (
    <div className="stack">
      <button className="btn wide" disabled={busy} onClick={() => go(true)}>Zapłać (test)</button>
      <button className="btn ghost wide" disabled={busy} onClick={() => go(false)}>Anuluj płatność</button>
      {err && <p className="err">{err}</p>}
    </div>
  );
}
