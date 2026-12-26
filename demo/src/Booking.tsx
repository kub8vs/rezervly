import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { api, ApiError, TEMPLATE, fmtDay, fmtTime, nipOk, price, useApp, zl, type GroupRule, type Invoice, type Quote, type Slot } from "./api";
import { machine } from "./cars";
import { Plan } from "./Plan";

const NO_INV: Invoice = { nip: "", company: "", street: "", postCode: "", city: "", email: "" };
const KEY = "gokart4you-wybor";
type Saved = { svc?: string; rigs?: string[]; date?: string; start?: string };
export const readPick = (): Saved => { try { return JSON.parse(sessionStorage.getItem(KEY) ?? "{}"); } catch { return {}; } };
/** Identyfikatory różnią się między wzorcem a prywatną kopią, wspólna jest tylko końcówka („g3”, „u20”). */
export const same = (a: string, b?: string) => !!b && a.split("-").pop() === b.split("-").pop();
export const savePick = (p: Saved) => { try { sessionStorage.setItem(KEY, JSON.stringify(p)); } catch {} };

/** Najwyższy próg rabatu grupowego dla liczby maszyn i czasu (ostatecznie i tak liczy silnik). */
const tier = (rules: GroupRule[], n: number, min: number) =>
  rules.filter((r) => n >= r.minResources && (!r.maxDurationMin || min <= r.maxDurationMin)).sort((a, b) => b.percent - a.percent)[0] ?? null;

export function InvoiceFields({ on, setOn, inv, setInv }: { on: boolean; setOn: (v: boolean) => void; inv: Invoice; setInv: (i: Invoice) => void }) {
  const { t } = useApp();
  const f: [keyof Invoice, string, string][] = [
    ["nip", "NIP", "off"], ["company", t("Nazwa firmy", "Company name"), "organization"], ["street", t("Ulica i numer", "Street and number"), "street-address"],
    ["postCode", t("Kod pocztowy", "Postcode"), "postal-code"], ["city", t("Miasto", "City"), "address-level2"], ["email", t("E-mail do faktury (jeśli inny)", "Invoice email (if different)"), "email"],
  ];
  const badNip = inv.nip.replace(/\D/g, "").length === 10 && !nipOk(inv.nip);
  return (
    <>
      <label className="check"><input type="checkbox" checked={on} onChange={(e) => setOn(e.target.checked)} /><span>{t("Chcę fakturę VAT na firmę", "I need a VAT invoice for a company")}</span></label>
      {on && (
        <div className="fields">
          {f.map(([k, label, ac]) => (
            <label key={k} className="field">{label}<input id={`inv-${k}`} autoComplete={ac} inputMode={k === "nip" ? "numeric" : undefined} value={inv[k]} onChange={(e) => setInv({ ...inv, [k]: e.target.value })} /></label>
          ))}
          <p className={badNip ? "err wide" : "hint wide"}>{badNip ? t("Ten NIP ma błąd. Sprawdź cyfry.", "This tax ID has a typo. Check the digits.") : t("Faktura przyjdzie mailem po płatności.", "We email the invoice after payment.")}</p>
        </div>
      )}
    </>
  );
}
export const invoiceOk = (i: Invoice) => nipOk(i.nip) && i.company.trim().length > 1 && i.street.trim().length > 1 && /^\d{2}-?\d{3}$/.test(i.postCode.trim()) && i.city.trim().length > 1;

export function Booking() {
  const { cfg, failed, t } = useApp();
  if (failed) return <Offline />;
  return (
    <main className="page">
      <header className="top">
        <h1>{t("Zarezerwuj jazdę", "Book your drive")}</h1>
        <p>{t("Wybierz czas, gokart i godzinę. Jedziecie w kilka osób? Zaznacz kilka gokartów, płatność będzie jedna.", "Pick a duration, a kart and a time. Coming as a group? Select several karts and pay once.")}</p>
      </header>
      {cfg?.business.notice && <p className="notice" role="status">{cfg.business.notice}</p>}
      {cfg ? <Flow /> : <p className="hint loading">{t("Wczytuję gokarty…", "Loading the karts…")}</p>}
    </main>
  );
}

export function Offline() {
  const { t } = useApp();
  return (
    <main className="page narrow">
      <h1>{t("Rezerwacje chwilowo nie odpowiadają", "Booking isn't responding right now")}</h1>
      <p>{t("Odśwież stronę za minutę.", "Refresh the page in a minute.")}</p>
      <button className="btn" onClick={() => location.reload()}>{t("Odśwież", "Refresh")}</button>
    </main>
  );
}

function Flow() {
  const { cfg: c, lang, t, go, session } = useApp();
  const cfg = c!;
  const saved = useMemo(readPick, []);
  const active = cfg.resources.filter((r) => r.status === "ACTIVE");
  const [svcId, setSvc] = useState(() => cfg.services.find((s) => same(s.id, saved.svc))?.id ?? (cfg.services.find((s) => s.durationMin === 20) ?? cfg.services[0]).id);
  const svc = cfg.services.find((s) => s.id === svcId)!;
  const [rigs, setRigs] = useState<string[]>(() => active.filter((r) => (saved.rigs ?? []).some((id) => same(r.id, id))).map((r) => r.id));
  const [date, setDate] = useState(() => (cfg.days.find((d) => d.open && d.date === saved.date) ?? cfg.days.find((d) => d.open))?.date ?? "");
  const [start, setStart] = useState<string | null>(saved.start ?? null);
  const [slots, setSlots] = useState<Slot[] | null>(null);
  const [slotErr, setSlotErr] = useState("");
  // dane gościa są gotowe i zmyślone: w demo nikt nie musi podawać swoich
  const [f, setF] = useState({ first: "Jan", last: "Przykładowy", email: "gosc@example.com", phone: "500 000 000", note: "", terms: false, www: "" });
  const [invOn, setInvOn] = useState(false);
  const [inv, setInv] = useState(NO_INV);
  const [code, setCode] = useState(() => new URLSearchParams(location.search).get("kod")?.toUpperCase() ?? "");
  const [used, setUsed] = useState(code);
  const [q, setQ] = useState<Quote | null>(null);
  const [online, setOnline] = useState(cfg.business.payMode !== "ONSITE");
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");
  const [tried, setTried] = useState(false);
  const final = useRef<HTMLElement>(null);

  const load = useCallback((quiet = false) => {
    if (!date) return () => {};
    let live = true;
    if (!quiet) { setSlots(null); setSlotErr(""); }
    api.slots(svcId, date).then((s) => live && setSlots(s)).catch((e) => { if (live && !quiet) { setSlots([]); setSlotErr(e.message); } });
    return () => { live = false; };
  }, [svcId, date]);
  useEffect(() => load(), [load]);
  // wolne godziny odświeżają się same co 5 minut i po powrocie do karty
  useEffect(() => {
    const quiet = () => { if (document.visibilityState === "visible") load(true); };
    const id = setInterval(quiet, 300_000);
    document.addEventListener("visibilitychange", quiet);
    return () => { clearInterval(id); document.removeEventListener("visibilitychange", quiet); };
  }, [load]);

  const slot = slots?.find((s) => s.start === start) ?? null;
  // termin z rozmowy albo z poprzedniej wizyty mógł w międzyczasie zniknąć: mówimy o tym wprost
  const wanted = useRef(saved.start);
  const [gone, setGone] = useState("");
  useEffect(() => {
    if (!slots || !start) return;
    if (slot && !rigs.some((id) => !slot.free.includes(id))) return;
    if (start === wanted.current) setGone(fmtTime(start));
    setStart(null);
  }, [slots, start, slot, rigs]);
  useEffect(() => { if (start) setGone(""); }, [start]);
  useEffect(() => savePick({ svc: svcId, rigs, date, start: start ?? undefined }), [svcId, rigs, date, start]);

  const chosen = !!(slot && rigs.length);
  const was = useRef(chosen);
  useEffect(() => {
    if (chosen && !was.current) setTimeout(() => final.current?.scrollIntoView({ behavior: matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth", block: "start" }), 60);
    was.current = chosen;
  }, [chosen]);

  const rigKey = rigs.join(",");
  useEffect(() => {
    if (!start || !rigKey) return setQ(null);
    let live = true;
    api.quote(svcId, start, rigKey.split(","), used).then((x) => live && setQ(x)).catch((e) => live && setErr(e.message));
    return () => { live = false; };
  }, [svcId, start, rigKey, used]);

  const picked = rigs.map((id) => cfg.resources.find((r) => r.id === id)!).filter(Boolean);
  const all = active.length > 1 && rigs.length >= active.length;
  const now = tier(cfg.groupRules, rigs.length, svc.durationMin);
  // przy wybranej godzinie liczy się rabat z silnika (promocja może być wyższa niż próg grupowy)
  const have = Math.max(now?.percent ?? 0, q?.auto?.percent ?? 0);
  const next = cfg.groupRules.filter((r) => r.minResources > rigs.length && r.minResources < active.length && (!r.maxDurationMin || svc.durationMin <= r.maxDurationMin) && r.percent > have).sort((a, b) => a.minResources - b.minResources)[0];
  const toggle = (id: string) => setRigs((cur) => (cur.includes(id) ? cur.filter((x) => x !== id) : [...cur, id]));

  const bad = {
    first: f.first.trim().length < 2, last: f.last.trim().length < 2, email: !/^\S+@\S+\.\S+$/.test(f.email), phone: f.phone.replace(/\D/g, "").length < 9,
    terms: !f.terms, inv: invOn && !invoiceOk(inv),
  };
  const ready = !Object.values(bad).some(Boolean);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setTried(true);
    if (!ready || busy || all || !start) return;
    setBusy(true);
    setErr("");
    try {
      const r = await api.book({ serviceId: svcId, start, resourceIds: rigs, name: `${f.first.trim()} ${f.last.trim()}`, phone: f.phone, email: f.email, note: f.note, code: q && !q.error && used ? used : null, payOnline: online, invoice: invOn ? inv : null, www: f.www });
      savePick({});
      const to = r.paymentUrl ?? `/r/${session?.slug ?? TEMPLATE}/rezerwacja/${r.code}?t=${r.token}`;
      if (to.startsWith("/")) go(to); else location.href = to;
    } catch (x) {
      const a = x as ApiError;
      setErr(a.message);
      setBusy(false);
      if (a.status === 409) load(true);
    }
  }

  const F = (k: "first" | "last" | "email" | "phone", label: string, ac: string, type = "text") => (
    <label className="field">{label}
      <input id={`bk-${k}`} type={type} autoComplete={ac} value={f[k]} aria-invalid={tried && bad[k]} onChange={(e) => setF({ ...f, [k]: e.target.value })} />
    </label>
  );
  const open = cfg.days.find((d) => d.date === date);

  return (
    <form className="flow" onSubmit={submit} noValidate>
      <section>
        <h2>{t("Ile jedziesz?", "How long?")}</h2>
        <div className="seg" role="radiogroup" aria-label={t("Czas jazdy", "Duration")}>
          {cfg.services.map((s) => <button key={s.id} type="button" role="radio" aria-checked={s.id === svcId} onClick={() => setSvc(s.id)}><b>{s.durationMin}</b> min</button>)}
        </div>
        <p className="hint">{t(`Dłużej niż ${Math.max(...cfg.services.map((s) => s.durationMin))} minut? Zadzwoń: ${cfg.business.phone}`, `Longer than ${Math.max(...cfg.services.map((s) => s.durationMin))} minutes? Call ${cfg.business.phone}`)}</p>
      </section>

      <section>
        <h2>{t("Czym jedziesz?", "What are you driving?")}</h2>
        <Plan rigs={cfg.resources} selected={rigs} onToggle={toggle} free={slot ? [...slot.free, ...rigs] : null} line={(r) => zl(price(r, svc))} />
        <div className="under">
          <p aria-live="polite">
            {all ? t(`Cały tor na wyłączność rezerwujemy telefonicznie: ${cfg.business.phone}`, `The whole track is booked by phone: ${cfg.business.phone}`)
              : rigs.length === 0 ? t("Kliknij jeden albo kilka gokartów.", "Tap one or more karts.")
              : rigs.length === 1 && !next && !have ? machine(picked[0].name)[lang]
              : <>{have ? t(`Rabat ${have}% naliczony. `, `${have}% discount applied. `) : ""}{next ? t(`Dobierz jeszcze ${next.minResources - rigs.length}, a rabat wyniesie ${next.percent}%.`, `Add ${next.minResources - rigs.length} more for ${next.percent}% off.`) : ""}</>}
          </p>
          {rigs.length > 0 && <button type="button" className="text" onClick={() => setRigs([])}>{t("Wyczyść wybór", "Clear selection")}</button>}
        </div>
      </section>

      <section>
        <h2>{t("Kiedy?", "When?")}</h2>
        <div className="days" role="radiogroup" aria-label={t("Dzień", "Day")}>
          {cfg.days.map((d) => (
            <button key={d.date} type="button" role="radio" aria-checked={d.date === date} disabled={!d.open} title={d.note ?? undefined} onClick={() => setDate(d.date)}>
              <span>{fmtDay(d.date, lang, { weekday: "short" })}</span><b>{+d.date.slice(8)}</b><span>{d.open ? fmtDay(d.date, lang, { month: "short" }) : t("zamkn.", "closed")}</span>
            </button>
          ))}
        </div>
        {open?.openTime && <p className="hint">{t("Tego dnia otwarte", "Open that day")} {open.openTime}–{open.closeTime}{open.note ? ` · ${open.note}` : ""}</p>}
        <div aria-live="polite">
          {gone && <p className="err">{t(`Godzina ${gone} jest już zajęta dla tych gokartów. Wybierz inną.`, `${gone} is no longer free for these karts. Pick another time.`)}</p>}
          {slots === null ? <p className="hint loading">{t("Sprawdzam wolne godziny…", "Checking free times…")}</p>
            : slotErr ? <p className="err">{slotErr}</p>
            : slots.length === 0 ? <p className="hint">{t("Ten dzień jest już pełny. Wybierz inny.", "This day is full. Pick another one.")}</p>
            : (
              <div className="times" role="radiogroup" aria-label={t("Godzina", "Time")}>
                {slots.map((s) => (
                  <button key={s.start} type="button" role="radio" aria-checked={s.start === start} disabled={rigs.some((id) => !s.free.includes(id))} onClick={() => setStart(s.start)}>
                    <b>{s.time}</b><span>{s.free.length} {t("z", "of")} {active.length}</span>
                  </button>
                ))}
              </div>
            )}
        </div>
        {slots && slots.length > 0 && <p className="hint">{t("Liczba pod godziną mówi, ile gokartów jest wtedy wolnych. Przygaszone godziny kolidują z Twoim wyborem.", "The number under each time shows how many karts are free. Dimmed times clash with your selection.")}</p>}
        {slot && !rigs.length && <p className="err">{t("Zaznacz jeszcze gokart powyżej.", "Now select a kart above.")}</p>}
      </section>

      {chosen && (
        <section className="last" ref={final}>
          <div>
            <h2>{t("Kto jedzie?", "Who's driving?")}</h2>
            <div className="fields">
              {F("first", t("Imię", "First name"), "given-name")}
              {F("last", t("Nazwisko", "Last name"), "family-name")}
              {F("phone", t("Telefon", "Phone"), "tel", "tel")}
              {F("email", "E-mail", "email", "email")}
              <label className="field wide">{t("Uwagi (opcjonalnie)", "Notes (optional)")}<input id="bk-note" maxLength={500} value={f.note} onChange={(e) => setF({ ...f, note: e.target.value })} /></label>
            </div>
            <p className="hint">{t("Dane są wpisane i zmyślone, nie podawaj prawdziwych. Rezerwację widzisz tylko Ty. SMS-y i maile są symulowane.", "These are made-up details, please don't enter real ones. Only you can see this booking. Texts and emails are simulated.")}</p>
            <InvoiceFields on={invOn} setOn={setInvOn} inv={inv} setInv={setInv} />
            <label className="check"><input id="bk-terms" type="checkbox" checked={f.terms} aria-invalid={tried && bad.terms} onChange={(e) => setF({ ...f, terms: e.target.checked })} />
              <span>{t("Akceptuję ", "I accept the ")}<a href="/regulamin" target="_blank" rel="noreferrer">{t("regulamin", "terms")}</a>{t(`. Odwołanie z pełnym zwrotem i zmiana terminu są możliwe do ${cfg.business.cancelHours} h przed jazdą.`, `. Full refund and rescheduling are available up to ${cfg.business.cancelHours} h before the drive.`)}</span>
            </label>
            <label className="trap" aria-hidden="true">www<input tabIndex={-1} autoComplete="off" value={f.www} onChange={(e) => setF({ ...f, www: e.target.value })} /></label>
          </div>

          <aside className="sum">
            <h3>{t("Twoja jazda", "Your drive")}</h3>
            <p className="when">{fmtDay(date, lang, { weekday: "long", day: "numeric", month: "long" })}<b>{fmtTime(start!)}</b><span>{svc.durationMin} min</span></p>
            <ul>{picked.map((r) => <li key={r.id}><span>{r.name}</span><span>{zl(price(r, svc))}</span></li>)}
              {q?.auto && q.discount > 0 && !q.discountCode && <li className="off"><span>{q.auto.label ?? t("Rabat", "Discount")} ({q.auto.percent}%)</span><span>−{zl(q.discount)}</span></li>}
              {q?.discountCode && q.discount > 0 && <li className="off"><span>{t("Rabat z kodem", "Discount with code")} {q.discountCode}</span><span>−{zl(q.discount)}</span></li>}
              {q?.voucher && <li className="off"><span>{t("Bon", "Voucher")} {q.voucher.code}</span><span>−{zl(q.voucher.amount)}</span></li>}
            </ul>
            <div className="code">
              <label className="field">{t("Kod rabatowy albo bon", "Discount code or voucher")}<input id="bk-code" value={code} onChange={(e) => setCode(e.target.value.toUpperCase())} onKeyDown={(e) => { if (e.key === "Enter") { e.preventDefault(); setUsed(code.trim()); } }} /></label>
              <button type="button" className="btn line" onClick={() => setUsed(code.trim())}>{t("Użyj", "Apply")}</button>
            </div>
            {used && q?.error && <p className="err">{q.error}</p>}
            {!used && <p className="hint">{t("Na próbę: kod GOKART10", "Try the code GOKART10")}</p>}
            {cfg.business.payMode === "BOTH" && (q?.total ?? 1) > 0 && (
              <div className="seg two" role="radiogroup" aria-label={t("Płatność", "Payment")}>
                <button type="button" role="radio" aria-checked={online} onClick={() => setOnline(true)}>{t("Płacę teraz", "Pay now")}</button>
                <button type="button" role="radio" aria-checked={!online} onClick={() => setOnline(false)}>{t("Na miejscu", "At the track")}</button>
              </div>
            )}
            <p className="total"><span>{t("Do zapłaty", "Total")}</span><b>{q ? zl(q.total) : "…"}</b></p>
            {tried && !ready && <p className="err" role="alert">{bad.inv ? t("Sprawdź dane do faktury.", "Check the invoice details.") : bad.first || bad.last || bad.email || bad.phone ? t("Uzupełnij imię, nazwisko, telefon i e-mail.", "Fill in your name, phone and email.") : t("Zaakceptuj regulamin.", "Accept the terms.")}</p>}
            {err && <p className="err" role="alert">{err}</p>}
            {all ? <a className="btn full" href={`tel:${cfg.business.phone?.replace(/\s/g, "")}`}>{t("Zadzwoń", "Call")} {cfg.business.phone}</a>
              : <button className="btn full" disabled={busy || !q}>{busy ? t("Rezerwuję…", "Booking…") : online && q?.total ? t("Rezerwuję i płacę", "Book and pay") : t("Rezerwuję", "Book")}</button>}
            {online && !!q?.total && <p className="hint">{t(`Termin czeka na płatność ${cfg.business.holdMin ?? 10} minut.`, `We hold the slot for ${cfg.business.holdMin ?? 10} minutes while you pay.`)}</p>}
          </aside>
        </section>
      )}
    </form>
  );
}
