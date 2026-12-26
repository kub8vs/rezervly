import { useCallback, useEffect, useRef, useState } from "react";
import { api, fmtDay, useApp, zl, type ChatMsg, type Proposal } from "./api";
import { savePick } from "./Booking";

const KEY = "gokart4you-rozmowa";
const read = (): ChatMsg[] => { try { return JSON.parse(sessionStorage.getItem(KEY) ?? "[]"); } catch { return []; } };
const phone = () => matchMedia("(max-width: 700px)").matches;

/** Asystent toru. Rozmowę trzyma tylko ta karta przeglądarki, serwer jej nie zapisuje. */
export function Chat({ onPick }: { onPick: () => void }) {
  const { cfg, t, lang, go, ensure } = useApp();
  const [mode, setMode] = useState<"" | "ai" | "pomoc">("");
  const [open, setOpen] = useState(false);
  const [list, setList] = useState<ChatMsg[]>(read);
  const [text, setText] = useState("");
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");
  const [typing, setTyping] = useState(false);
  const ctl = useRef<AbortController | null>(null);
  const log = useRef<HTMLDivElement>(null), input = useRef<HTMLInputElement>(null), box = useRef<HTMLElement>(null), opener = useRef<HTMLButtonElement>(null);

  useEffect(() => { if (cfg) api.assistant().then((x) => setMode(x.on ? x.mode : "")).catch(() => setMode("")); }, [cfg]);
  useEffect(() => { try { sessionStorage.setItem(KEY, JSON.stringify(list.slice(-24))); } catch {} }, [list]);
  // ostatnie pytanie gościa ląduje u góry, żeby odpowiedź czytać od początku
  useEffect(() => { const mine = log.current?.querySelectorAll<HTMLElement>(".me"); const q = mine?.[mine.length - 1]; if (q) log.current!.scrollTop = q.offsetTop - 12; }, [list, busy, open, err]);
  // klawiatura ekranowa: okno rozmowy mieści się nad nią, a zamknięty przycisk nie zasłania pól formularza
  useEffect(() => {
    const v = window.visualViewport;
    if (!v) return;
    const fit = () => {
      const s = document.documentElement.style;
      s.setProperty("--vvh", `${v.height}px`); s.setProperty("--vvt", `${v.offsetTop}px`);
      setTyping(v.scale < 1.05 && innerHeight - v.height > 140);
    };
    fit(); v.addEventListener("resize", fit); v.addEventListener("scroll", fit);
    return () => { v.removeEventListener("resize", fit); v.removeEventListener("scroll", fit); };
  }, []);
  const close = useCallback(() => { setOpen(false); setTimeout(() => opener.current?.focus(), 0); }, []);
  useEffect(() => {
    if (!open) return;
    input.current?.focus();
    const full = phone();
    if (full) document.body.style.overflow = "hidden";
    const key = (e: KeyboardEvent) => {
      if (e.key === "Escape") return close();
      if (e.key !== "Tab" || !full) return;
      const all = [...box.current!.querySelectorAll<HTMLElement>("button:not(:disabled), input, a[href]")];
      const first = all[0], last = all[all.length - 1];
      if (e.shiftKey && document.activeElement === first) { e.preventDefault(); last.focus(); }
      else if (!e.shiftKey && document.activeElement === last) { e.preventDefault(); first.focus(); }
    };
    document.addEventListener("keydown", key);
    return () => { document.removeEventListener("keydown", key); document.body.style.overflow = ""; };
  }, [open, close]);

  async function ask(history: ChatMsg[]) {
    setList(history); setErr(""); setBusy(true);
    const c = new AbortController();
    ctl.current = c;
    const timer = setTimeout(() => c.abort("timeout"), 25_000);
    try {
      await ensure();
      const r = await api.ask(history.map((m) => ({ role: m.role, text: m.text })).slice(-24), lang, c.signal);
      if (c.signal.aborted) return;
      setMode(r.mode);
      setList([...history, { role: "assistant", text: r.text, proposals: r.proposals, ask: r.ask, contact: r.contact }]);
    } catch (e) {
      if (c.signal.reason !== "stop") setErr((e as Error).message);
    } finally {
      clearTimeout(timer);
      if (ctl.current === c) { ctl.current = null; setBusy(false); }
    }
  }
  const send = (raw: string) => { const x = raw.trim().slice(0, 400); if (!x || busy) return; setText(""); ask([...list, { role: "user", text: x }]); input.current?.focus(); };
  const stop = () => { ctl.current?.abort("stop"); ctl.current = null; setBusy(false); const last = list[list.length - 1]; if (last?.role === "user") { setList(list.slice(0, -1)); setText(last.text); } input.current?.focus(); };
  const pick = (p: Proposal) => { savePick({ svc: p.serviceId, rigs: p.resourceIds, date: p.date, start: p.start }); setOpen(false); go("/rezerwacja"); onPick(); };

  if (!mode) return null;
  const hints = [t("Dwa gokarty na sobotę", "Two karts on Saturday"), t("Ile kosztuje jazda?", "How much is a drive?"), t("Jak użyć bonu?", "How do I use a voucher?"), t("Czy dziecko może jechać?", "Can my child drive?")];
  const last = list[list.length - 1];
  const label = open ? t("Zamknij rozmowę", "Close the chat") : t("Zapytaj o rezerwację", "Ask about booking");
  return (
    <>
      <button ref={opener} className={`chat-btn${open ? " on" : ""}${typing && !open ? " away" : ""}`} aria-expanded={open} aria-controls="rozmowa" aria-label={label} title={label} onClick={() => (open ? close() : (setOpen(true), api.opened()))}>
        <svg viewBox="0 0 24 24" width="26" height="26" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">{open ? <path d="M6 6l12 12M18 6L6 18" /> : <path d="M4 5h16v11H11l-5 4v-4H4z" />}</svg>
      </button>
      {open && (
        <section ref={box} className="chat" id="rozmowa" role="dialog" aria-modal={phone() || undefined} aria-label={t("Rozmowa z torem", "Chat with the track")}>
          <header><div><b>{t("Zapytaj o jazdę", "Ask about driving")}</b><span>{mode === "ai" ? t("Asystent AI", "AI assistant") : t("Pomoc demo", "Demo help")}</span></div>
            <button aria-label={t("Zamknij rozmowę", "Close the chat")} onClick={close}><svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" aria-hidden="true"><path d="M6 6l12 12M18 6L6 18" /></svg></button></header>
          <div className="chat-log" ref={log} role="log" aria-live="polite" tabIndex={0} aria-label={t("Wiadomości", "Messages")}>
            <p className="msg">{t("Cześć! Pomogę znaleźć termin i wyjaśnię zasady jazdy. O co chcesz zapytać?", "Hi! I can help you find a time and explain the rules. What would you like to know?")}</p>
            {!list.length && <div className="chips">{hints.map((h) => <button key={h} onClick={() => send(h)}>{h}</button>)}</div>}
            {list.map((m, i) => (
              <div key={i} className={m.role === "user" ? "me" : undefined}>
                <p className={m.role === "user" ? "msg mine" : "msg"}>{m.text}</p>
                {m.proposals?.map((p) => (
                  <div className="offer" key={p.start + p.resourceIds.join()}>
                    <p><b>{fmtDay(p.date, lang, { weekday: "short", day: "numeric", month: "short" })}, {p.time}</b><span>{p.names.join(" + ")} · {p.minutes} min · {zl(p.total)}</span></p>
                    <button className="btn small" onClick={() => pick(p)}>{t("Przejdź do rezerwacji", "Go to booking")}</button>
                  </div>
                ))}
                {m.contact && <p className="reach">{m.contact.phone && <a href={`tel:${m.contact.phone.replace(/\s/g, "")}`}>{m.contact.phone}</a>}{m.contact.email && <a href={`mailto:${m.contact.email}`}>{m.contact.email}</a>}</p>}
                {m === last && !busy && m.ask && <div className="chips">{m.ask.map((a) => <button key={a} onClick={() => send(a)}>{a}</button>)}</div>}
              </div>
            ))}
            {busy && <p className="msg wait">{t("Sprawdzam…", "Checking…")}</p>}
            {err && <div className="chat-err" role="alert"><p>{err}</p><button className="btn small line" onClick={() => ask(list)}>{t("Ponów", "Try again")}</button><p>{t("Odpowiedzi znajdziesz też w ", "You can also check the ")}<a href="/pytania" onClick={() => setOpen(false)}>{t("pytaniach", "questions page")}</a>{cfg?.business.phone && <> {t("albo pod numerem", "or call")} <a href={`tel:${cfg.business.phone.replace(/\s/g, "")}`}>{cfg.business.phone}</a></>}.</p></div>}
          </div>
          <form onSubmit={(e) => { e.preventDefault(); send(text); }}>
            <input ref={input} value={text} maxLength={400} onChange={(e) => setText(e.target.value)} placeholder={t("Napisz pytanie", "Type a question")} aria-label={t("Twoje pytanie", "Your question")} enterKeyHint="send" autoComplete="off" />
            {busy ? <button key="stop" type="button" className="btn line" onClick={stop}>{t("Anuluj", "Cancel")}</button> : <button key="send" className="btn" disabled={!text.trim()}>{t("Wyślij", "Send")}</button>}
          </form>
        </section>
      )}
    </>
  );
}
