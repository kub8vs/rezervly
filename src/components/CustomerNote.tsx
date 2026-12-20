"use client";

import { useState } from "react";
import { send } from "./client";

export function CustomerNote({ id, note }: { id: string; note: string }) {
  const [v, setV] = useState(note);
  const [msg, setMsg] = useState("");
  async function save(e: React.FormEvent) {
    e.preventDefault();
    const r = await send(`/api/panel/klienci/${id}`, "PATCH", { note: v });
    setMsg(r.ok ? "Zapisane ✓" : r.data.error ?? "Nie udało się.");
  }
  return (
    <form onSubmit={save}>
      <label className="field"><span>Notatka (widzi tylko zespół)</span>
        <textarea className="input" value={v} onChange={(e) => setV(e.target.value)} placeholder="np. woli rano, alergia na…, stały klient" />
      </label>
      <button className="btn small">Zapisz notatkę</button> {msg && <span className="okmsg">{msg}</span>}
    </form>
  );
}
