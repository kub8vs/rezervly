import "@fontsource-variable/archivo/wdth.css";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { createRoot } from "react-dom/client";
import { api, Ctx, demo, setSlug, TEMPLATE, type Config, type Lang, type Session, type T } from "./api";
import { Bar, MEM, mem, PRODUCT } from "./Bar";
import { Booking, readPick, savePick } from "./Booking";
import { Chat } from "./Chat";
import { FAQ, TERMS } from "./content";
import { Home, Hours, PriceTable } from "./Home";
import { Manage, Pay, VoucherDone } from "./Manage";
import "./style.css";
import { Voucher } from "./Voucher";

/** Adresy, na których coś się zapisuje: potrzebują prywatnej kopii demo. */
const NEEDS = /^\/(rezerwacja|bony|demo\/|r\/)/;

const Logo = () => <a className="logo" href="/" aria-label="gokart4you"><span>gokart</span><b>4</b><span>you</span></a>;

function Questions({ t }: { t: T }) {
  const [cat, setCat] = useState("");
  const cats: [string, string][] = [["", t("Wszystkie", "All")], ["jazda", t("Jazda", "Driving")], ["rezerwacja", t("Rezerwacja i płatność", "Booking and payment")], ["grupa", t("Grupy", "Groups")]];
  return (
    <main className="page narrow">
      <h1>{t("Pytania", "Questions")}</h1>
      <div className="seg" role="radiogroup" aria-label={t("Temat", "Topic")}>{cats.map(([k, l]) => <button key={k} role="radio" aria-checked={cat === k} onClick={() => setCat(k)}>{l}</button>)}</div>
      {FAQ.filter((f) => !cat || f.cat === cat).map((f, i) => <details key={f.q[0]} open={i === 0}><summary>{t(...f.q)}</summary><p>{t(...f.a)}</p></details>)}
    </main>
  );
}

function App() {
  const [path, setPath] = useState(location.pathname + location.search);
  const [cfg, setCfg] = useState<Config | null>(null);
  const [failed, setFailed] = useState(false);
  const [menu, setMenu] = useState(false);
  const [lang, setLang] = useState<Lang>(() => (localStorage.getItem("lang") === "en" ? "en" : "pl"));
  const t = useCallback<T>((pl, en) => (lang === "en" ? en : pl), [lang]);
  const go = useCallback((to: string) => { history.pushState(null, "", to); setPath(location.pathname + location.search); setMenu(false); window.scrollTo(0, 0); }, []);
  const [session, setSession] = useState<Session | null>(null);
  const [ready, setReady] = useState(false); // wiadomo już, czy ta przeglądarka ma sesję demo
  const [stop, setStop] = useState<"" | "koniec" | string>("");
  const [pickNo, setPickNo] = useState(0);
  const ses = useRef<Session | null>(null), opening = useRef<Promise<Session> | null>(null);

  const load = useCallback(async (s: Session | null) => {
    ses.current = s; setSlug(s?.slug ?? TEMPLATE); setSession(s);
    try { setCfg(await api.config()); setFailed(false); } catch { setFailed(true); }
  }, []);
  useEffect(() => { demo.get().then(load).finally(() => setReady(true)); }, [load]);
  const ensure = useCallback(() => {
    if (ses.current) return Promise.resolve(ses.current);
    opening.current ??= demo.open(location.pathname.startsWith("/demo/wlasciciel")).then(async (s) => { await load(s); setStop(""); return s; }).finally(() => { opening.current = null; });
    return opening.current;
  }, [load]);
  const toPanel = useCallback(async (booking = false) => {
    await ensure();
    const s = (await demo.get()) ?? ses.current;
    const b = s?.lastBooking, pick = readPick();
    const to = b && (booking || mem.get(MEM.shown) !== b.code) ? `/panel/kalendarz?dzien=${b.date}&rezerwacja=${encodeURIComponent(b.id)}`
      : pick.rigs?.length && pick.date ? `/panel/kalendarz?dzien=${pick.date}` : mem.get(MEM.panel) ?? "/panel";
    if (b) mem.set(MEM.shown, b.code);
    location.assign(to);
  }, [ensure]);
  // koniec sesji: po czasie albo gdy serwer nie zna już tej kopii
  useEffect(() => {
    const end = () => { ses.current = null; setSession(null); mem.clear(); setStop("koniec"); };
    addEventListener("demo-koniec", end);
    const left = session ? new Date(session.expiresAt).getTime() - Date.now() : 0;
    const id = session ? setTimeout(end, Math.max(0, Math.min(left, 2 ** 31 - 1))) : undefined;
    return () => { removeEventListener("demo-koniec", end); clearTimeout(id); };
  }, [session]);
  useEffect(() => { document.documentElement.lang = lang; localStorage.setItem("lang", lang); }, [lang]);
  useEffect(() => {
    const pop = () => setPath(location.pathname + location.search);
    // zwykłe linki <a href="/…"> przełączamy bez przeładowania strony
    const click = (e: MouseEvent) => {
      const a = (e.target as Element).closest?.("a");
      if (!a || e.defaultPrevented || e.metaKey || e.ctrlKey || e.shiftKey || e.button || a.target || a.hasAttribute("download") || a.origin !== location.origin || a.pathname.startsWith("/panel") || !a.getAttribute("href")!.startsWith("/")) return;
      e.preventDefault();
      if (a.hash && a.pathname === location.pathname) return document.querySelector(a.hash)?.scrollIntoView({ behavior: "smooth" });
      go(a.pathname + a.search);
    };
    addEventListener("popstate", pop); document.addEventListener("click", click);
    return () => { removeEventListener("popstate", pop); document.removeEventListener("click", click); };
  }, [go]);
  const ctx = useMemo(() => ({ cfg, failed, lang, t, go, session, ensure, toPanel }), [cfg, failed, lang, t, go, session, ensure, toPanel]);

  const [p, search] = path.split("?");
  const at = p.replace(/\/$/, "") || "/";
  const needs = NEEDS.test(at);
  useEffect(() => { if (!/^\/(demo\/|logowanie|platnosc)/.test(at)) mem.set(MEM.guest, path); }, [at, path]);
  useEffect(() => {
    if (!ready || !needs || stop) return;
    ensure().then(() => {
      if (at === "/demo/wlasciciel") location.replace("/panel");
      else if (at.startsWith("/demo/")) { history.replaceState(null, "", "/rezerwacja"); setPath("/rezerwacja"); }
    }).catch((e: Error) => setStop(e.message));
  }, [ready, needs, at, stop, ensure]);
  const again = () => { setStop(""); if (at === "/logowanie") location.assign("/demo/wlasciciel"); else if (at.startsWith("/r/")) go("/rezerwacja"); };
  const reset = async () => { mem.clear(); savePick({}); await load(await demo.get()); setPickNo((n) => n + 1); if (/^\/(r|platnosc)\//.test(at)) go("/rezerwacja"); };
  const mBook = at.match(/^\/r\/[^/]+\/rezerwacja\/([^/]+)$/), mBon = at.match(/^\/r\/[^/]+\/bon\/([^/]+)$/), mPay = at.match(/^\/platnosc\/test\/([^/]+)$/);
  const links: [string, string][] = [["/", t("Tor", "Track")], ["/cennik", t("Cennik", "Prices")], ["/bony", t("Bony", "Vouchers")], ["/pytania", t("Pytania", "Questions")]];
  const over = stop === "koniec" || at === "/logowanie";
  const page =
    over || stop ? (
      <main className="page narrow">
        <h1>{at === "/logowanie" && session ? t("Demo działa bez logowania", "The demo needs no login") : over ? t("Ta sesja demo się skończyła", "This demo session has ended") : t("Demo jest teraz niedostępne", "The demo isn't available right now")}</h1>
        <p>{at === "/logowanie" && session ? t("Twoje demo nadal czeka, razem z rezerwacjami i zmianami.", "Your demo is still here, with your bookings and changes.") : over ? t("Dane z poprzedniej sesji zostały usunięte. Nowe demo otworzysz jednym kliknięciem, bez hasła.", "Data from the previous session has been removed. Open a new demo with one click, no password.") : stop}</p>
        <div className="acts"><button className="btn" onClick={again}>{at === "/logowanie" && session ? t("Wróć do panelu", "Back to the panel") : over ? t("Otwórz demo od nowa", "Open a new demo") : t("Spróbuj jeszcze raz", "Try again")}</button><a className="btn line" href={PRODUCT}>{t("Wróć do Rezervly", "Back to Rezervly")}</a></div>
      </main>
    )
    : needs && (!session || at.startsWith("/demo/")) ? <main className="page narrow"><p className="hint loading" role="status">{t("Przygotowuję Twoje demo…", "Setting up your demo…")}</p></main>
    : at === "/" ? <Home />
    : at === "/rezerwacja" || /^\/r\/[^/]+$/.test(at) ? <Booking key={pickNo} />
    : at === "/bony" || /^\/r\/[^/]+\/bon$/.test(at) ? <Voucher />
    : mPay ? <Pay key={at} refId={decodeURIComponent(mPay[1])} />
    : mBook ? <Manage key={path} code={mBook[1]} token={new URLSearchParams(search).get("t") ?? ""} />
    : mBon ? <VoucherDone key={path} id={mBon[1]} />
    : at === "/cennik" ? <main className="page"><header className="top"><h1>{t("Cennik", "Prices")}</h1></header><PriceTable /><h2>{t("Godziny otwarcia", "Opening hours")}</h2><Hours /><a className="btn" href="/rezerwacja">{t("Zarezerwuj jazdę", "Book a drive")}</a></main>
    : at === "/pytania" ? <Questions t={t} />
    : at === "/regulamin" ? <main className="page narrow"><h1>{t("Regulamin", "Terms")}</h1>{TERMS.map((s) => <section key={s.h[0]}><h2>{t(...s.h)}</h2>{s.p.map((x) => <p key={x[0]}>{t(...x)}</p>)}</section>)}</main>
    : <main className="page narrow"><h1>{t("Nie ma takiej strony", "Page not found")}</h1><a className="btn" href="/">{t("Wróć na start", "Back to the start")}</a></main>;

  return (
    <Ctx.Provider value={ctx}>
      <Bar onReset={reset} />
      <header className="nav">
        <Logo />
        <nav className={menu ? "open" : ""} id="menu">{links.map(([h, l]) => <a key={h} href={h} aria-current={at === h ? "page" : undefined}>{l}</a>)}</nav>
        <button className="lang" onClick={() => setLang(lang === "pl" ? "en" : "pl")} aria-label={lang === "pl" ? "Switch to English" : "Przełącz na polski"}>{lang === "pl" ? "EN" : "PL"}</button>
        {at !== "/rezerwacja" && <a className="btn small" href="/rezerwacja">{t("Rezerwacja", "Book")}</a>}
        <button className="burger" aria-expanded={menu} aria-controls="menu" aria-label="Menu" onClick={() => setMenu(!menu)}><i /><i /></button>
      </header>
      {page}
      <Chat onPick={() => setPickNo((n) => n + 1)} />
      <footer>
        <div><Logo /><p>{cfg?.business.address}<br />{cfg?.business.phone}</p></div>
        <nav>{links.map(([h, l]) => <a key={h} href={h}>{l}</a>)}<a href="/regulamin">{t("Regulamin i dane", "Terms and data")}</a></nav>
        <p className="by">{t("Rezerwacje, płatności i panel:", "Booking, payments and admin:")} <a href={PRODUCT} target="_blank" rel="noreferrer">Rezervly by The Domain</a></p>
      </footer>
    </Ctx.Provider>
  );
}

createRoot(document.getElementById("root")!).render(<App />);
