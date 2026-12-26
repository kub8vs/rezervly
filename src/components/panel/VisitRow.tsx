"use client";

import { useRouter } from "next/navigation";
import { useRef, useState } from "react";
import { fmtTime, zl } from "@/lib/time";
import { send } from "../client";
import { OpenBooking } from "./OpenBooking";
import { openBooking, refresh } from "./url";
import { LIVE, partyPay, visitTag, type Party } from "./visits";

/** Jedna wizyta na liście: godzina, gość, stanowiska, stan i najwyżej jeden przycisk na to, co trzeba teraz zrobić. */
export function VisitRow({ p, tz, now, act, later, readOnly }: { p: Party; tz: string; now: number; act?: boolean; later?: boolean; readOnly?: boolean }) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");
  const lock = useRef(false);
  const v = visitTag(p, now), m = partyPay(p);
  const wait = p.all.filter((x) => LIVE.includes(x.status) && x.status !== "PENDING" && !x.arrived);
  async function arrive() {
    if (lock.current) return;
    lock.current = true; setBusy(true); setErr("");
    // stanowiska grupy po kolei: odwołane zostają odwołane
    for (const x of wait) {
      const r = await send(`/api/panel/rezerwacje/${x.id}`, "PATCH", { status: "COMPLETED" });
      if (!r.ok) { setErr(r.data.error ?? "Nie udało się. Spróbuj jeszcze raz."); break; }
    }
    refresh(router);
    lock.current = false; setBusy(false);
  }
  const body = <>
    <span className="vr-time">{fmtTime(new Date(p.start), tz)}<small>{fmtTime(new Date(p.end), tz)}</small></span>
    <span className="vr-who"><strong>{p.name}</strong><small>{p.resources.join(", ")} · {p.service}</small>{p.note && <small className="vr-note">{p.note}</small>}</span>
    <span className="vr-tags">{!(act && wait.length) && <span className={`tag ${v.tone}`}>{v.text}</span>}{m && !(readOnly && m.tone === "ok") && <span className={`tag ${m.tone}`}>{m.text}</span>}</span>
  </>;
  return (
    <div className={`vr${p.status === "CANCELLED" ? " gone" : ""}`}>
      {readOnly ? <div className="vr-main">{body}</div> : <OpenBooking id={p.id} ids={p.all.map((x) => x.id)} className="vr-main">{body}</OpenBooking>}
      {act && !readOnly && (wait.length > 0 ? <button className={`btn small vr-act${later ? " ghost" : ""}`} disabled={busy} onClick={arrive} aria-label={`Potwierdź przyjście: ${p.name}`}>{busy ? "Zapisuję…" : "Przyszedł"}</button>
        : p.due > 0 ? <button className="btn ghost small vr-act" data-open={`${p.id}:zaplata`} onClick={() => openBooking(p.id, "zaplata")} aria-label={`Przyjmij zapłatę: ${p.name}`}>Zapłata {zl(p.due)}</button> : null)}
      {err && <p className="err" role="alert">{err}</p>}
    </div>
  );
}
