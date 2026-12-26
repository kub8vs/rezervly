import { useState } from "react";
import { demo, useApp } from "./api";

export const PRODUCT = "https://rezervly-strona.vercel.app";
/** Wspólne klucze strony i panelu (ten sam adres): gdzie ostatnio był gość, gdzie właściciel, którą rezerwację już pokazaliśmy. */
export const MEM = { guest: "demo:gosc", panel: "demo:panel", shown: "demo:pokazane" };
export const mem = {
  get: (k: string) => { try { return sessionStorage.getItem(k); } catch { return null; } },
  set: (k: string, v: string) => { try { sessionStorage.setItem(k, v); } catch {} },
  clear: () => { try { sessionStorage.clear(); } catch {} },
};

/** Pasek demo: ten sam układ ma panel (src/components/DemoBar.tsx w silniku). */
export function Bar({ onReset }: { onReset: () => Promise<void> }) {
  const { t, toPanel, session } = useApp();
  const [busy, setBusy] = useState("");
  const [msg, setMsg] = useState("");
  async function run(k: string, fn: () => Promise<void>, ok = "") {
    setBusy(k); setMsg("");
    try { await fn(); setMsg(ok); } catch (e) { setMsg((e as Error).message); }
    setBusy("");
    setTimeout(() => setMsg(""), 5000);
  }
  return (
    <div className="dbar" role="region" aria-label={t("Pasek demo", "Demo bar")}>
      <p className="dbar-l"><b>Demo</b> · {t("dane przykładowe", "sample data")}</p>
      <div className="dbar-sw" role="group" aria-label={t("Widok", "View")}>
        <button aria-current="true">{t("Gość", "Guest")}</button>
        <button disabled={!!busy} onClick={() => run("panel", () => toPanel())}>{busy === "panel" ? t("Otwieram…", "Opening…") : t("Właściciel", "Owner")}</button>
      </div>
      <button className="dbar-r" disabled={!!busy || !session} onClick={() => run("reset", async () => { await demo.reset(); await onReset(); }, t("Demo zaczyna się od nowa.", "Your demo starts over."))}>{busy === "reset" ? t("Resetuję…", "Resetting…") : t("Zresetuj moje demo", "Reset my demo")}</button>
      <a className="dbar-b" href={PRODUCT}>{t("Wróć do Rezervly", "Back to Rezervly")}</a>
      <p className="dbar-m" role="status">{msg}</p>
    </div>
  );
}
