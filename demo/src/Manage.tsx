import { useCallback, useEffect, useState } from "react";
import { api, fmtDay, fmtFull, fmtTime, TZ, useApp, zl, type BookingState, type Slot, type VoucherState } from "./api";
import { VoucherCard } from "./Voucher";

/** Bramka testowa: wygląda jak krok płatności, ale niczego nie pobiera i o nic nie pyta. */
export function Pay({ refId }: { refId: string }) {
  const { t, go } = useApp();
  const [m, setM] = useState("BLIK");
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");
  async function done(pay: boolean) {
    setBusy(true); setErr("");
    try { go((await api.testPay(refId, pay)).back); } catch (e) { setErr((e as Error).message); setBusy(false); }
  }
  return (
    <main className="page narrow">
      <h1>{t("Płatność testowa", "Test payment")}</h1>
      <p>{t("Nic nie zostanie pobrane. U prawdziwej firmy w tym miejscu otwiera się Tpay, a pieniądze trafiają prosto na jej konto.", "Nothing will be charged. For a real business, Tpay opens here and the money goes straight to its account.")}</p>
      <div className="seg" role="radiogroup" aria-label={t("Metoda płatności", "Payment method")}>{["BLIK", t("Karta", "Card"), "Google Pay", "Apple Pay", t("Przelew", "Transfer")].map((x) => <button key={x} type="button" role="radio" aria-checked={m === x} onClick={() => setM(x)}>{x}</button>)}</div>
      {err && <p className="err" role="alert">{err}</p>}
      <div className="acts"><button className="btn" disabled={busy} onClick={() => done(true)}>{busy ? t("Chwila…", "One moment…") : t("Zapłać na próbę", "Pay (test)")}</button><button className="btn line" disabled={busy} onClick={() => done(false)}>{t("Przerwij płatność", "Abort payment")}</button></div>
    </main>
  );
}

const L: Record<string, [string, string]> = {
  PENDING: ["Czeka na płatność", "Awaiting payment"], CONFIRMED: ["Potwierdzona, płatność na miejscu", "Confirmed, pay at the track"], PAID: ["Opłacona", "Paid"],
  CANCELLED: ["Odwołana", "Cancelled"], COMPLETED: ["Zakończona", "Completed"], NO_SHOW: ["Nieobecność", "No-show"], EXPIRED: ["Wygasła", "Expired"],
};

function ics(b: BookingState, place: string) {
  const f = (d: Date) => d.toISOString().replace(/[-:]/g, "").slice(0, 15) + "Z";
  const s = new Date(b.start);
  return "data:text/calendar;charset=utf-8," + encodeURIComponent(["BEGIN:VCALENDAR", "VERSION:2.0", "PRODID:-//Rezervly//PL", "BEGIN:VEVENT", `UID:${b.code}@rezervly`, `DTSTAMP:${f(new Date())}`, `DTSTART:${f(s)}`, `DTEND:${f(new Date(s.getTime() + b.durationMin * 60000))}`, `SUMMARY:gokart4you: ${b.items.map((i) => i.resource).join(" + ")}`, `LOCATION:${place.replace(/,/g, "\\,")}`, "END:VEVENT", "END:VCALENDAR"].join("\r\n"));
}

export function Manage({ code, token }: { code: string; token: string }) {
  const { cfg, t, lang, go, toPanel } = useApp();
  const [b, setB] = useState<BookingState | null>(null);
  const [err, setErr] = useState("");
  const [msg, setMsg] = useState("");
  const [mode, setMode] = useState<"" | "move" | "cancel">("");
  const [busy, setBusy] = useState(false);
  const [date, setDate] = useState("");
  const [slots, setSlots] = useState<Slot[] | null>(null);
  const [pick, setPick] = useState("");
  const load = useCallback(() => api.booking(code, token).then(setB).catch((e) => setErr(e.message)), [code, token]);
  useEffect(() => { load(); }, [load]);
  // płatność potwierdza się w tle: póki czeka, sprawdzamy co kilka sekund
  useEffect(() => { if (b?.status !== "PENDING") return; const i = setInterval(load, 5000); return () => clearInterval(i); }, [b?.status, load]);
  useEffect(() => {
    const svc = cfg?.services.find((s) => s.durationMin === b?.durationMin);
    if (mode !== "move" || !date || !b || !svc) return;
    let live = true; setSlots(null); setPick("");
    api.slots(svc.id, date).then((s) => live && setSlots(s.filter((x) => b.items.every((i) => x.free.includes(i.resourceId))))).catch((e) => live && setErr(e.message));
    return () => { live = false; };
  }, [mode, date, b, cfg]);
  async function run(fn: () => Promise<unknown>, ok: string) {
    setBusy(true); setErr("");
    try { await fn(); await load(); setMode(""); setMsg(ok); } catch (e) { setErr((e as Error).message); }
    setBusy(false);
  }
  if (!b) return <main className="page narrow">{err ? <><h1>{t("Nie znaleźliśmy tej rezerwacji", "We couldn't find this booking")}</h1><p>{t("Otwórz link z potwierdzenia jeszcze raz. Rezerwacje z demo znikają po resecie i po końcu sesji.", "Open the link from your confirmation again. Demo bookings disappear after a reset or when the session ends.")}</p><a className="btn" href="/rezerwacja">{t("Nowa rezerwacja", "New booking")}</a></> : <p className="hint loading">{t("Wczytuję rezerwację…", "Loading your booking…")}</p>}</main>;
  const live = ["PAID", "CONFIRMED"].includes(b.status);
  const first = b.name.split(" ")[0];
  const label = b.status === "CONFIRMED" && b.total === 0 ? t("Potwierdzona, nic do zapłaty", "Confirmed, nothing to pay") : t(L[b.status]?.[0] ?? b.status, L[b.status]?.[1] ?? b.status);
  return (
    <main className="page manage">
      <header className="top">
        <h1>{live ? t(`Do zobaczenia, ${first}`, `See you soon, ${first}`) : b.status === "PENDING" ? t("Została płatność", "Payment still to do") : b.status === "CANCELLED" ? t("Rezerwacja odwołana", "Booking cancelled") : t(L[b.status]?.[0] ?? b.status, L[b.status]?.[1] ?? b.status)}</h1>
        {live && <p>{t("Podaj kod na recepcji. Przyjdź 15 minut wcześniej na kask i szkolenie.", "Give this code at reception. Come 15 minutes early for your helmet and briefing.")}</p>}
        {b.status === "EXPIRED" && <p>{t("Płatność nie dotarła na czas, więc termin wrócił do wolnych.", "The payment didn't arrive in time, so the slot was released.")}</p>}
      </header>
      <div className="ticket">
        <div><b className="big">{fmtFull(b.start, lang)}</b><p>{b.service} · {label}</p>
          <ul>{b.items.map((i) => <li key={i.code}><span>{i.resource}</span><strong className="kod">{i.code}</strong></li>)}</ul></div>
        <dl>
          {b.discount > 0 && <><dt>{t("Rabat", "Discount")}</dt><dd>−{zl(b.discount)}</dd></>}
          {b.voucher > 0 && <><dt>{t("Bon", "Voucher")}</dt><dd>−{zl(b.voucher)}</dd></>}
          <dt>{b.status === "PAID" ? t("Zapłacono", "Paid") : t("Do zapłaty", "To pay")}</dt><dd>{zl(b.total)}</dd>
        </dl>
      </div>
      {msg && <p className="ok" role="status">{msg}</p>}
      {err && <p className="err" role="alert">{err}</p>}
      <div className="acts">
        {b.status === "PENDING" && b.paymentUrl && <button className="btn" onClick={() => (b.paymentUrl!.startsWith("/") ? go(b.paymentUrl!) : (location.href = b.paymentUrl!))}>{t("Zapłać", "Pay")} {zl(b.total)}</button>}
        {live && <button className="btn" onClick={() => toPanel(true)}>{t("Zobacz tę rezerwację w panelu", "See this booking in the owner's panel")}</button>}
        {live && <a className="btn line" href={ics(b, cfg?.business.address ?? "")} download="gokart4you.ics">{t("Dodaj do kalendarza", "Add to calendar")}</a>}
        {b.canReschedule && <button className="btn line" onClick={() => { setMode(mode === "move" ? "" : "move"); setDate(date || cfg?.days.find((d) => d.open)?.date || ""); }}>{t("Zmień termin", "Reschedule")}</button>}
        {b.canCancel && <button className="btn line" onClick={() => setMode(mode === "cancel" ? "" : "cancel")}>{t("Odwołaj", "Cancel")}</button>}
        {!live && b.status !== "PENDING" && <a className="btn" href="/rezerwacja">{t("Zarezerwuj ponownie", "Book again")}</a>}
      </div>
      {live && !b.canCancel && <p className="hint">{t(`Do jazdy zostało mniej niż ${cfg?.business.cancelHours ?? 3} h, więc zmiany załatwisz telefonicznie: ${cfg?.business.phone ?? ""}`, `It's less than ${cfg?.business.cancelHours ?? 3} h to go, so call us for changes: ${cfg?.business.phone ?? ""}`)}</p>}
      {mode === "cancel" && <div className="box" role="alertdialog" aria-label={t("Odwołanie", "Cancellation")}><p>{b.refund && b.total > 0 ? t(`Odwołać? Zwrócimy ${zl(b.total)}.`, `Cancel? We'll refund ${zl(b.total)}.`) : t("Na pewno odwołać?", "Cancel for sure?")}</p><div className="acts"><button className="btn" disabled={busy} onClick={() => run(() => api.cancel(code, token), b.refund && b.total > 0 ? t("Odwołane. Zwrot jest symulowany, żadne pieniądze się nie ruszyły.", "Cancelled. The refund is simulated, no money moved.") : t("Odwołane.", "Cancelled."))}>{t("Tak, odwołaj", "Yes, cancel")}</button><button className="btn line" onClick={() => setMode("")}>{t("Zostaw", "Keep it")}</button></div></div>}
      {mode === "move" && cfg && (
        <div className="box">
          <div className="days" role="radiogroup" aria-label={t("Nowy dzień", "New day")}>{cfg.days.map((d) => <button key={d.date} type="button" role="radio" aria-checked={d.date === date} disabled={!d.open} onClick={() => setDate(d.date)}><span>{fmtDay(d.date, lang, { weekday: "short" })}</span><b>{+d.date.slice(8)}</b><span>{fmtDay(d.date, lang, { month: "short" })}</span></button>)}</div>
          {slots === null ? <p className="hint loading">{t("Sprawdzam wolne godziny…", "Checking free times…")}</p> : slots.length === 0 ? <p className="hint">{t("Tego dnia nie ma wolnych godzin dla tych gokartów.", "No free times for these karts that day.")}</p>
            : <div className="times plain" role="radiogroup" aria-label={t("Nowa godzina", "New time")}>{slots.map((s) => <button key={s.start} type="button" role="radio" aria-checked={pick === s.start} onClick={() => setPick(s.start)}><b>{fmtTime(s.start)}</b></button>)}</div>}
          <button className="btn" disabled={!pick || busy} onClick={() => run(() => api.move(code, token, pick), t("Termin zmieniony.", "Rescheduled."))}>{t("Zapisz nowy termin", "Save new time")}</button>
        </div>
      )}
    </main>
  );
}

export function VoucherDone({ id }: { id: string }) {
  const { t } = useApp();
  const [v, setV] = useState<VoucherState | null>(null);
  const [err, setErr] = useState("");
  useEffect(() => { api.voucher(id).then(setV).catch((e) => setErr(e.message)); }, [id]);
  if (!v) return <main className="page narrow">{err ? <><h1>{t("Nie znaleźliśmy tego bonu", "We couldn't find this voucher")}</h1><p>{err}</p></> : <p className="hint loading">{t("Wczytuję bon…", "Loading the voucher…")}</p>}</main>;
  const ok = v.status === "ACTIVE" && v.code;
  return (
    <main className="page narrow vdone">
      <h1>{ok ? t("Bon jest gotowy", "Your voucher is ready") : t("Bon nie jest opłacony", "This voucher isn't paid")}</h1>
      {ok ? <><VoucherCard value={v.service ?? zl(v.value)} to={v.recipient ?? ""} msg={v.message ?? ""} code={v.code!} until={new Date(v.validUntil).toLocaleDateString("pl-PL", { timeZone: TZ })} />
        <div className="acts"><button className="btn" onClick={() => print()}>{t("Wydrukuj albo zapisz PDF", "Print or save as PDF")}</button><a className="btn line" href={`/rezerwacja?kod=${v.code}`}>{t("Użyj przy rezerwacji", "Use it for a booking")}</a></div></>
        : <><p>{t("Płatność została przerwana.", "The payment was aborted.")}</p><a className="btn" href="/bony">{t("Spróbuj jeszcze raz", "Try again")}</a></>}
    </main>
  );
}
