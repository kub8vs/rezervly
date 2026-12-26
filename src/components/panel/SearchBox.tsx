"use client";

import { useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { Icon } from "./icons";

type Hit = { id: string; code: string; name: string; when: string; res: string[]; status: string };

/** Szukanie po nazwisku, kodzie albo telefonie. Strzałki i Enter działają jak w zwykłej liście podpowiedzi. */
export function SearchBox({ open, onClose }: { open: boolean; onClose: () => void }) {
  const [q, setQ] = useState("");
  const [hits, setHits] = useState<Hit[] | null>(null);
  const [state, setState] = useState<"" | "busy" | "err">("");
  const [at, setAt] = useState(-1);
  const [show, setShow] = useState(false);
  const input = useRef<HTMLInputElement>(null);
  const box = useRef<HTMLFormElement>(null);
  const router = useRouter();
  useEffect(() => { if (open) input.current?.focus(); }, [open]);
  useEffect(() => {
    const t = q.trim();
    setAt(-1);
    if (t.length < 2) { setHits(null); setState(""); return; }
    const c = new AbortController();
    setState("busy");
    const w = setTimeout(async () => {
      try {
        const r = await fetch(`/api/panel/szukaj?q=${encodeURIComponent(t)}`, { signal: c.signal });
        if (r.status === 401) { location.href = `/logowanie?dalej=${encodeURIComponent(location.pathname + location.search)}`; return; }
        if (!r.ok) throw new Error();
        setHits((await r.json()).list); setState("");
      } catch { if (!c.signal.aborted) { setHits(null); setState("err"); } }
    }, 220);
    return () => { clearTimeout(w); c.abort(); };
  }, [q]);
  useEffect(() => {
    const out = (e: PointerEvent) => { if (!box.current?.contains(e.target as Node)) setShow(false); };
    document.addEventListener("pointerdown", out);
    return () => document.removeEventListener("pointerdown", out);
  }, []);
  function go(h?: Hit) {
    setShow(false); onClose();
    if (h) { setQ(""); router.push(`/panel/rezerwacje/${h.id}`); } else if (q.trim()) router.push(`/panel/rezerwacje?q=${encodeURIComponent(q.trim())}`);
  }
  const list = show && q.trim().length >= 2;
  return (
    <form ref={box} className={`pn-search${open ? " open" : ""}`} role="search" onSubmit={(e) => { e.preventDefault(); go(hits?.[at]); }}>
      <Icon name="search" size={18} />
      <input ref={input} value={q} placeholder="Nazwisko, kod albo telefon" aria-label="Szukaj rezerwacji: nazwisko, kod albo telefon" autoComplete="off" enterKeyHint="search" role="combobox" aria-expanded={list} aria-controls="pn-hits" aria-activedescendant={at >= 0 ? `pn-hit-${at}` : undefined}
        onFocus={() => setShow(true)} onChange={(e) => { setQ(e.target.value); setShow(true); }}
        onKeyDown={(e) => {
          if (e.key === "Escape") { e.stopPropagation(); if (list) setShow(false); else onClose(); }
          if (!hits?.length) return;
          if (e.key === "ArrowDown") { e.preventDefault(); setAt((at + 1) % hits.length); }
          if (e.key === "ArrowUp") { e.preventDefault(); setAt((at - 1 + hits.length) % hits.length); }
        }} />
      <button type="button" className="pn-icon pn-find" onClick={onClose} aria-label="Zamknij wyszukiwanie"><Icon name="close" /></button>
      {list && (
        <div className="pn-hits" id="pn-hits" role="listbox" aria-label="Wyniki">
          {state === "err" ? <p>Nie udało się wyszukać. Sprawdź internet i spróbuj jeszcze raz.</p> : !hits ? <p>Szukam…</p> : hits.length === 0 ? <p>Brak rezerwacji dla „{q.trim()}”.</p> : hits.map((h, i) => (
            <button type="button" key={h.id} id={`pn-hit-${i}`} role="option" aria-selected={i === at} tabIndex={-1} className={i === at ? "on" : ""} onMouseEnter={() => setAt(i)} onClick={() => go(h)}>
              <strong>{h.name}</strong><span>{h.code}</span><small>{h.when} · {h.res.length > 2 ? `stanowiska: ${h.res.length}` : h.res.join(", ")} · {h.status.toLowerCase()}</small>
            </button>
          ))}
        </div>
      )}
    </form>
  );
}
