"use client";

import { useState } from "react";
import { send } from "./client";

export function VoucherCancel({ id }: { id: string }) {
  const [ask, setAsk] = useState(false);
  if (!ask) return <button className="link mute" onClick={() => setAsk(true)}>anuluj</button>;
  return (
    <span style={{ display: "inline-flex", gap: 8 }}>
      <button className="btn danger small" onClick={async () => { const r = await send(`/api/panel/bony/${id}`, "DELETE", {}); if (r.ok) location.reload(); }}>Anuluj bon</button>
      <button className="btn ghost small" onClick={() => setAsk(false)}>Nie</button>
    </span>
  );
}
