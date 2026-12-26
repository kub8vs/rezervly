"use client";
import { usePathname, useSearchParams } from "next/navigation";
import { useEffect, useState } from "react";

// Pasek demo w panelu. Ten sam układ i te same klucze pamięci ma strona firmy (demo/src/Bar.tsx):
// oba widoki stoją pod jednym adresem, więc przełączanie wraca dokładnie tam, gdzie było.
const PRODUCT = "https://rezervly-strona.vercel.app";
const MEM = { guest: "demo:gosc", panel: "demo:panel" };

const CSS = `
:root .pn, :root .dbar-host { --demo-h: 52px; }
.dbar { position: sticky; top: 0; z-index: 60; box-sizing: border-box; display: flex; align-items: center; gap: 8px 20px; height: 52px; padding: 4px 20px; background: #101820; color: #f0f5f7; font: 500 15px/1.3 "Helvetica Neue", Helvetica, Arial, sans-serif; }
.dbar p { margin: 0; } .dbar-l b { font-weight: 700; } .dbar-l span { color: #b8d0de; }
.dbar button, .dbar a { min-height: 44px; display: inline-flex; align-items: center; justify-content: center; background: none; border: 0; color: inherit; font: inherit; padding: 0 4px; cursor: pointer; text-decoration: underline; text-underline-offset: 3px; text-decoration-color: #7394ac; white-space: nowrap; }
.dbar button:hover, .dbar a:hover { text-decoration-color: currentColor; } .dbar button:disabled { opacity: .55; cursor: default; }
.dbar :focus-visible { outline: 3px solid #b8d0de; outline-offset: 2px; }
.dbar .dbar-sw { display: flex; background: #354b60; border-radius: 8px; padding: 0 3px; margin-right: auto; } .dbar .dbar-sw > * { padding: 0 16px; text-decoration: none; font-weight: 600; }
.dbar .dbar-sw [aria-current] { color: #101820; position: relative; isolation: isolate; cursor: default; } .dbar .dbar-sw [aria-current]::before { content: ""; position: absolute; inset: 4px 0; border-radius: 6px; background: #f0f5f7; z-index: -1; }
.dbar-m:empty { display: none; } .dbar .dbar-m { position: absolute; top: calc(100% + 8px); right: 20px; background: #101820; color: #fff; padding: 12px 16px; border-radius: 8px; }
@media (max-width: 1100px) { .dbar-l span { display: none; } }
@media (max-width: 700px) {
  :root .pn, :root .dbar-host { --demo-h: 94px; }
  .dbar { display: grid; grid-template-columns: auto auto; justify-content: space-between; align-content: center; gap: 0 10px; height: 94px; padding: 0 16px 6px; font-size: 14px; }
  .dbar .dbar-sw { order: 2; margin: 0; } .dbar .dbar-sw > * { padding: 0 14px; } .dbar-r { order: 3; } .dbar-b, .dbar-r { justify-self: end; } .dbar .dbar-m { left: 16px; right: 16px; }
}
@media print { .dbar { display: none; } }
`;

export function DemoBar() {
  const path = usePathname(), query = useSearchParams();
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState("");
  const [guest, setGuest] = useState("/rezerwacja");
  useEffect(() => {
    try {
      const q = query.toString();
      sessionStorage.setItem(MEM.panel, path + (q ? `?${q}` : ""));
      setGuest(sessionStorage.getItem(MEM.guest) ?? "/rezerwacja");
    } catch {}
  }, [path, query]);
  async function reset() {
    setBusy(true); setMsg("");
    const r = await fetch("/api/demo/reset", { method: "POST", headers: { "Content-Type": "application/json" }, body: "{}" }).catch(() => null);
    if (r?.ok) {
      try { sessionStorage.clear(); } catch {}
      return location.assign("/panel");
    }
    const d = await r?.json().catch(() => null);
    setMsg(d?.error ?? "Nie udało się zresetować demo. Spróbuj jeszcze raz.");
    setBusy(false);
  }
  return (
    <div className="dbar" role="region" aria-label="Pasek demo">
      <style>{CSS}</style>
      <p className="dbar-l"><b>Demo</b> · dane przykładowe<span> · płatności, SMS-y i maile są symulowane</span></p>
      <div className="dbar-sw" role="group" aria-label="Widok">
        <a href={guest}>Gość</a>
        <button aria-current="true">Właściciel</button>
      </div>
      <button className="dbar-r" disabled={busy} onClick={reset}>{busy ? "Resetuję…" : "Zresetuj moje demo"}</button>
      <a className="dbar-b" href={PRODUCT}>Wróć do Rezervly</a>
      <p className="dbar-m" role="alert">{msg}</p>
    </div>
  );
}
