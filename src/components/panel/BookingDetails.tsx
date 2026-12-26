"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useRef, useState } from "react";
import { normPhone, prettyPhone } from "@/lib/phone";
import { at, cap, fmtDay, fmtTime, zl } from "@/lib/time";
import { send } from "../client";
import type { PanelSetup } from "./SidePanel";
import { swapTo, refresh } from "./url";
import { due, gone, LIVE, payTag, visitTag } from "./visits";

type G = { id: string; code: string; resource: string; status: string; start: string; end: string; price: number; priceAdjust: number; paid: boolean; arrived: boolean; refund: number; paidOnline: boolean; onsite: boolean; method: string | null; provider: string | null; paidAt: string | null; voucherAmount: number };
type D = {
  id: string; code: string; name: string; phone: string; email: string | null; note: string; status: string; source: string; createdBy: string | null; createdAt: string;
  day: string; time: string; endTime: string; start: string; end: string; tz: string; service: string; serviceId: string; resource: string; resourceId: string; resourceLabel: string;
  checkedInAt: string | null; checkedInBy: string | null; listPrice: number; discountAmount: number; discountCode: string | null; voucherAmount: number; voucherCode: string | null; priceAdjustNote: string | null; canPayLink: boolean;
  invoice: { number: string | null; error: string | null; buyer: Record<string, string> | null; pdf: string | null };
  customer: { id: string; note: string | null } | null; group: G[]; cases: { id: string; label: string; amount: number; reason: string }[]; history: { at: string; who: string; what: string }[];
  can: { refund: boolean; invoice: boolean; cases: boolean };
};
type Step = "" | "pay" | "unpay" | "price" | "move" | "invoice" | "cancel" | "noshow";
const METHODS: [string, string, string][] = [["CASH", "Gotówka", "gotówką"], ["CARD", "Karta", "kartą"], ["BLIK", "BLIK", "BLIKIEM"], ["TRANSFER", "Przelew", "przelewem"]];
const HOW: Record<string, string> = { CASH: "gotówka", CARD: "karta", BLIK: "BLIK", TRANSFER: "przelew", GPAY: "Google Pay", APAY: "Apple Pay" };
const grosze = (v: string) => { const n = Number(v.replace(/\s/g, "").replace(",", ".")); return v.trim() && Number.isFinite(n) ? Math.round(n * 100) : NaN; };

/** Szczegóły rezerwacji w prawym panelu: od góry kto, kiedy, pieniądze, potem czynności. Jedna główna akcja na dole. */
export function BookingDetails({ id, action, setup, onDirty }: { id: string; action: string | null; setup: PanelSetup; onDirty: (v: boolean) => void }) {
  const router = useRouter();
  const [d, setD] = useState<D | null>(null);
  const [lost, setLost] = useState("");
  const [now, setNow] = useState(() => Date.now());
  const [step, setStep] = useState<Step>("");
  const [whole, setWhole] = useState(true); // cała grupa czy jedno stanowisko
  const [busy, setBusy] = useState(false);
  const lock = useRef(false);
  const [msg, setMsg] = useState<{ tone: "ok" | "bad" | "warn"; text: string } | null>(null);
  const [note, setNote] = useState("");
  const [method, setMethod] = useState("");
  const [price, setPrice] = useState({ value: "", why: "" });
  const [move, setMove] = useState({ day: "", time: "", resourceId: "" });
  const [slots, setSlots] = useState<{ time: string; free: string[] }[] | null>(null);
  const [refund, setRefund] = useState(true);
  const [buyer, setBuyer] = useState({ nip: "", company: "", street: "", postCode: "", city: "", email: "" });
  const stepBox = useRef<HTMLDivElement>(null);
  const firstAction = useRef(action);

  const load = useCallback(async (fresh = false) => {
    try {
      const r = await fetch(`/api/panel/rezerwacje/${encodeURIComponent(id)}`, { cache: "no-store" });
      if (r.status === 401) { location.href = `/logowanie?dalej=${encodeURIComponent(location.pathname + location.search)}`; return; }
      const j = await r.json();
      if (!r.ok) { setLost(j.error ?? "Nie udało się pobrać rezerwacji."); return; }
      j.group.sort((a: G, b: G) => a.resource.localeCompare(b.resource, "pl", { numeric: true }));
      setLost(""); setD(j); setNow(Date.now());
      if (!fresh) setNote(j.note);
    } catch { setLost("Brak internetu. Sprawdź połączenie i spróbuj jeszcze raz."); }
  }, [id]);
  useEffect(() => { load(); }, [load]);
  // link z kodem zamieniamy na id, żeby kalendarz podświetlił właściwy termin
  useEffect(() => { if (d && d.id !== id) swapTo({ rezerwacja: d.id }); }, [d, id]);

  const noteDirty = !!d && note !== d.note;
  const stepDirty = !!d && ((step === "price" && (!!price.why.trim() || grosze(price.value) !== sumOf(d))) || (step === "move" && (move.time !== d.time || move.day !== d.day || move.resourceId !== d.resourceId)) || (step === "invoice" && Object.values(buyer).some((v, i) => v !== (Object.values(startBuyer(d))[i] ?? ""))));
  useEffect(() => { onDirty(noteDirty || stepDirty); return () => onDirty(false); }, [noteDirty, stepDirty, onDirty]);

  const go = useCallback((s: Step) => {
    setMsg(null); setStep(s);
    if (!d) return;
    if (s === "pay") setMethod("");
    if (s === "price") setPrice({ value: (sumOf(d) / 100).toFixed(2).replace(".", ",").replace(",00", ""), why: "" });
    if (s === "move") setMove({ day: d.day, time: d.time, resourceId: d.resourceId });
    if (s === "invoice") setBuyer(startBuyer(d));
    if (s === "cancel") setRefund(true);
  }, [d]);
  useEffect(() => { if (d && firstAction.current === "zaplata") { firstAction.current = null; if (d.group.some((x) => dueOf(x) > 0)) go("pay"); } }, [d, go]);
  useEffect(() => { if (step) { stepBox.current?.scrollIntoView({ block: "nearest" }); stepBox.current?.focus({ preventScroll: true }); } }, [step]);
  useEffect(() => {
    if (step !== "move" || !move.day || !d) return;
    const c = new AbortController();
    setSlots(null);
    fetch(`/api/panel/sloty?usluga=${d.serviceId}&data=${move.day}`, { signal: c.signal }).then((r) => (r.ok ? r.json() : { slots: [] })).then((j) => setSlots(j.slots ?? [])).catch(() => {});
    return () => c.abort();
  }, [step, move.day, d]);

  if (lost && !d) return <div className="sp-in"><h2 className="sp-name">Nie ma tej rezerwacji</h2><p className="mute">{lost}</p><button className="btn ghost small" onClick={() => load()}>Spróbuj jeszcze raz</button></div>;
  if (!d) return <div className="sp-in" aria-busy="true"><p className="sr" role="status">Wczytuję rezerwację</p><div className="sp-sk" style={{ width: "60%", height: 28 }} /><div className="sp-sk" /><div className="sp-sk" /><div className="sp-sk" style={{ height: 120 }} /></div>;

  const isGroup = d.group.length > 1;
  const me = d.group.find((x) => x.id === d.id) ?? d.group[0];
  const alive = d.group.filter((x) => !gone(x.status));
  const scope = isGroup && whole && !gone(me.status) ? alive : [me];
  const open = scope.filter((x) => LIVE.includes(x.status) && x.status !== "PENDING");
  const unpaid = scope.filter((x) => dueOf(x) > 0);
  const owed = unpaid.reduce((s, x) => s + dueOf(x), 0);
  const total = scope.reduce((s, x) => s + x.price + x.priceAdjust, 0);
  const paidSum = scope.filter((x) => x.paid).reduce((s, x) => s + (x.paidOnline ? x.price : x.price + x.priceAdjust), 0);
  const vt = visitTag(me, now), pt = scope.length > 1 && owed > 0 ? { text: `Do zapłaty ${zl(owed)}`, tone: "warn" as const } : payTag(me);
  const started = Date.parse(d.start) <= now;
  const near = Date.parse(d.start) - now < 12 * 3600e3; // przyjście odhacza się w dniu wizyty (albo po niej)
  const waiting = scope.filter((x) => x.status === "PENDING" && !x.paid && x.price + x.priceAdjust > 0);
  // zwykle „na miejscu”; przy rezerwacji czekającej na wpłatę online recepcja może przyjąć pieniądze zamiast bramki
  const toPay = unpaid.length ? unpaid : waiting, paySum = toPay.reduce((s, x) => s + x.price + x.priceAdjust, 0);
  const several = scope.length > 1;
  const onlinePaid = scope.filter((x) => x.paidOnline && LIVE.includes(x.status));
  const onsitePaid = scope.filter((x) => x.onsite && x.paid && LIVE.includes(x.status) && x.price > 0);
  const onlineSum = onlinePaid.reduce((s, x) => s + x.price, 0), onsiteSum = onsitePaid.reduce((s, x) => s + x.price, 0), voucherSum = scope.reduce((s, x) => s + x.voucherAmount, 0);

  /** Jedna zmiana naraz. Przy błędzie nic nie znika z formularza. Po zapisie odświeżamy dane panelu i widok pod spodem. */
  async function run(list: { id: string; data: object }[], done: string, after?: () => void) {
    if (lock.current) return;
    lock.current = true; setBusy(true); setMsg(null);
    let saved = 0, warning = "", error = "";
    for (const x of list) {
      const r = await send(`/api/panel/rezerwacje/${x.id}`, "PATCH", x.data);
      if (!r.ok) { error = r.data.error ?? "Nie udało się zapisać."; break; }
      if (r.data?.warning) warning = r.data.warning;
      saved++;
    }
    if (error) setMsg({ tone: "bad", text: saved ? `${error} Zapisano ${saved} z ${list.length} stanowisk, reszta bez zmian.` : error });
    else { setMsg(warning ? { tone: "warn", text: warning } : { tone: "ok", text: done }); setStep(""); after?.(); }
    if (saved) { await load(true); refresh(router); }
    lock.current = false; setBusy(false);
  }
  /** Zmiana stanu grupy. Gdy część grupy jest odwołana, zapisujemy każde stanowisko osobno, żeby jej nie przywrócić. */
  const all = (list: G[], data: object) => (list.length === d.group.length && list.length > 1 ? [{ id: d.id, data: { ...data, group: true } }] : list.map((x) => ({ id: x.id, data })));
  const arrive = () => run(all(open, { status: "COMPLETED" }), owed > 0 ? `Przyjście zapisane. Zostało do zapłaty ${zl(owed)}.` : "Przyjście zapisane.");

  function cancel() {
    const list = scope.filter((x) => LIVE.includes(x.status));
    const back = refund && d!.can.refund;
    // jedno zapytanie na całą grupę tylko wtedy, gdy kwota zwrotu pierwszego stanowiska mówi serwerowi o zwrocie reszty
    const together = list.length > 1 && list.length === d!.group.length && (!back || me.price > 0);
    run(together ? [{ id: d!.id, data: { status: "CANCELLED", group: true, ...(back && onlineSum + onsiteSum > 0 ? { refund: me.price } : {}) } }]
      : list.map((x) => ({ id: x.id, data: { status: "CANCELLED", ...(back && x.paid && x.price > 0 ? { refund: x.price } : {}) } })), "Rezerwacja odwołana. Termin jest znowu wolny.");
  }

  const main = gone(me.status)
    ? me.refund > 0 || me.status === "EXPIRED" ? null : { label: "Przywróć rezerwację", on: () => run([{ id: d.id, data: { status: "CONFIRMED" } }], "Rezerwacja przywrócona.") }
    : me.status === "PENDING" ? (d.canPayLink ? { label: "Wyślij link do zapłaty", on: () => run([{ id: d.id, data: { action: "paylink" } }], "Link do zapłaty wysłany.") } : null)
    : open.length && near ? { label: several ? `Potwierdź przyjście grupy (${open.length})` : "Potwierdź przyjście", on: arrive }
    : owed > 0 ? { label: `Przyjmij zapłatę ${zl(owed)}`, on: () => go("pay") }
    : null;
  const how = METHODS.find((m) => m[0] === method);
  const newPrice = grosze(price.value);
  const confirm: Partial<Record<Step, { label: string; ok: boolean; danger?: boolean; on: () => void }>> = {
    pay: { label: how ? `Zapisz wpłatę ${zl(paySum)}` : "Wybierz sposób zapłaty", ok: !!how, on: () => run(toPay.map((x) => ({ id: x.id, data: { action: "pay", method } })), `Zapisano wpłatę ${zl(paySum)} ${how?.[2]}.`) },
    unpay: { label: "Tak, cofnij wpłatę", ok: true, danger: true, on: () => run([{ id: d.id, data: { action: "unpay" } }], "Wpłata cofnięta.") },
    price: { label: "Zapisz nową cenę", ok: newPrice >= 0 && price.why.trim().length >= 2, on: () => run([{ id: d.id, data: { action: "price", price: newPrice, note: price.why } }], "Cena zmieniona.") },
    move: { label: "Przenieś i powiadom klienta", ok: /^\d{2}:\d{2}$/.test(move.time) && !!move.day && (move.day !== d.day || move.time !== d.time || move.resourceId !== d.resourceId), on: () => run([{ id: d.id, data: { action: "move", start: at(move.day, move.time, d.tz).toISOString(), resourceId: isGroup ? null : move.resourceId } }], "Termin zmieniony. Klient dostanie wiadomość.") },
    invoice: { label: "Wystaw fakturę", ok: true, on: () => run([{ id: d.id, data: { action: "invoice", buyer } }], "Faktura wystawiona.") },
    noshow: { label: "Tak, nie przyszedł", ok: true, danger: true, on: () => run(all(open, { status: "NO_SHOW" }), "Zapisano nieobecność.") },
    cancel: { label: several ? `Odwołaj stanowiska (${scope.length})` : "Odwołaj rezerwację", ok: true, danger: true, on: cancel },
  };
  const c = step ? confirm[step] : null;
  const pickRes = isGroup ? alive.map((x) => setup.resources.find((r) => r.name === x.resource)?.id ?? "") : [move.resourceId];
  const freeTimes = slots?.filter((s) => pickRes.every((r) => !r || s.free.includes(r))) ?? null;

  return (
    <>
      <div className="sp-in">
        <header className="sp-head">
          <h2 className="sp-name">{d.name}</h2>
          <p className="sp-code">{d.code}{isGroup ? ` · grupa, stanowiska: ${alive.length || d.group.length}` : ""}</p>
        </header>
        <div className="sp-when">
          <strong>{cap(fmtDay(new Date(d.start), d.tz))}</strong>
          <strong className="sp-time">{d.time}–{d.endTime}</strong>
          <span>{d.service} · {isGroup ? alive.map((x) => x.resource).join(", ") || d.resource : d.resource}</span>
        </div>
        <p className="sp-tags"><span className={`tag ${vt.tone}`}>{vt.text}</span>{pt && <span className={`tag ${pt.tone}`}>{pt.text}</span>}</p>
        {msg && <p className={`sp-msg ${msg.tone}`} role={msg.tone === "ok" ? "status" : "alert"}>{msg.text}</p>}
        {d.cases.map((k) => <p key={k.id} className="sp-msg warn"><strong>{k.label}: {zl(k.amount)}.</strong> {k.reason} {d.can.cases && <Link href="/panel/sprawy">Otwórz sprawy</Link>}</p>)}

        {isGroup && !gone(me.status) && (
          <div className="sp-scope" role="group" aria-label="Czego dotyczą zmiany">
            <button aria-pressed={whole} onClick={() => { setWhole(true); setStep(""); }}>Cała grupa</button>
            <button aria-pressed={!whole} onClick={() => { setWhole(false); setStep(""); }}>Tylko {d.resource}</button>
          </div>
        )}

        {!step ? (
          <>
            <dl className="sp-money">
              {scope.length === 1 && <><div><dt>Cennik</dt><dd>{zl(d.listPrice)}</dd></div>
                {d.discountAmount > 0 && <div><dt>Rabat{d.discountCode ? ` (${d.discountCode})` : ""}</dt><dd>−{zl(d.discountAmount)}</dd></div>}
                {d.voucherAmount > 0 && <div><dt>Bon {d.voucherCode}</dt><dd>−{zl(d.voucherAmount)}</dd></div>}
                {me.priceAdjust !== 0 && <div><dt>Korekta{d.priceAdjustNote ? `: ${d.priceAdjustNote}` : ""}</dt><dd>{me.priceAdjust > 0 ? "+" : ""}{zl(me.priceAdjust)}</dd></div>}</>}
              {scope.length > 1 && scope.map((x) => <div key={x.id}><dt>{x.resource}{x.paid ? " · opłacone" : ""}</dt><dd>{zl(x.price + x.priceAdjust)}</dd></div>)}
              <div className="sum"><dt>Należność</dt><dd>{zl(total)}</dd></div>
              <div><dt>Wpłacono{scope.length === 1 && me.paid ? ` (${me.onsite ? `na miejscu, ${HOW[me.method ?? ""] ?? "inaczej"}` : me.provider === "voucher" ? "bonem" : `online${me.method ? `, ${HOW[me.method.toUpperCase()] ?? me.method}` : ""}`})` : ""}</dt><dd>{zl(paidSum)}</dd></div>
              {scope.some((x) => x.refund > 0) && <div><dt>Zwrócono</dt><dd>{zl(scope.reduce((s, x) => s + x.refund, 0))}</dd></div>}
              {owed > 0 && <div className="owed"><dt>Zostało do zapłaty</dt><dd>{zl(owed)}</dd></div>}
              {scope.length === 1 && me.paidOnline && me.priceAdjust !== 0 && <p className="mute">Opłacone online przed korektą. Różnicę {zl(Math.abs(me.priceAdjust))} {me.priceAdjust > 0 ? "dopłaca klient" : "oddajesz klientowi"} na miejscu.</p>}
            </dl>
            {(d.invoice.number || d.invoice.buyer || d.invoice.error) && <p className="sp-line">Faktura: {d.invoice.number ? <>{d.invoice.number}{d.invoice.pdf && <> · <a href={d.invoice.pdf} target="_blank" rel="noreferrer">PDF</a></>}</> : `do wystawienia dla ${d.invoice.buyer?.company ?? "firmy"}`}{d.invoice.error && <span className="err"> {d.invoice.error}</span>}</p>}
            <div className="sp-acts">
              {owed > 0 && main?.label.startsWith("Potwierdź") && <button onClick={() => go("pay")}>Przyjmij zapłatę</button>}
              {waiting.length > 0 && <button onClick={() => go("pay")}>Płaci na miejscu</button>}
              {alive.every((x) => LIVE.includes(x.status)) && !gone(me.status) && <button onClick={() => go("move")}>Zmień termin</button>}
              {!gone(me.status) && scope.length === 1 && <button onClick={() => go("price")}>Zmień cenę</button>}
              {scope.length === 1 && me.onsite && me.paid && !gone(me.status) && <button onClick={() => go("unpay")}>Cofnij wpłatę</button>}
              {d.can.invoice && !d.invoice.number && !gone(me.status) && <button onClick={() => go("invoice")}>Faktura</button>}
              {scope.some((x) => ["COMPLETED", "NO_SHOW"].includes(x.status)) && <button disabled={busy} onClick={() => run(all(scope.filter((x) => ["COMPLETED", "NO_SHOW"].includes(x.status)), { status: "CONFIRMED" }), "Cofnięte. Rezerwacja znowu czeka na odhaczenie.")}>{me.status === "NO_SHOW" ? "Cofnij nieobecność" : "Cofnij przyjście"}</button>}
              {open.length > 0 && started && <button onClick={() => go("noshow")}>Nie przyszedł</button>}
              {scope.some((x) => LIVE.includes(x.status)) && <button className="bad" onClick={() => go("cancel")}>Odwołaj</button>}
            </div>
            {isGroup && whole && !gone(me.status) && <p className="mute sp-hint">Cenę i cofnięcie wpłaty zmienisz osobno dla stanowiska: wybierz „Tylko {d.resource}”.</p>}
          </>
        ) : (
          <div className="sp-step" ref={stepBox} tabIndex={-1}>
            {step === "pay" && <><h3>Ile i jak płaci klient?</h3><p className="sp-big">{zl(paySum)}</p>
              <div className="sp-pick" role="group" aria-label="Sposób zapłaty">{METHODS.map(([k, l]) => <button key={k} aria-pressed={method === k} onClick={() => setMethod(k)}>{l}</button>)}</div>
              <p className="sp-effect">{how ? `Zapiszemy wpłatę ${zl(paySum)} ${how[2]}${several ? ` za stanowiska: ${toPay.map((x) => x.resource).join(", ")}` : ""}. Kwota wejdzie do finansów z dzisiejszą datą.${unpaid.length ? "" : " Rezerwacja będzie potwierdzona, klient nie musi już płacić online."}` : "System tylko zapisuje wpłatę. Pieniądze przyjmujesz w kasie albo na terminalu."}</p></>}
            {step === "unpay" && <><h3>Cofnąć wpłatę?</h3><p className="sp-effect">Wpłata {zl(me.price + me.priceAdjust)} zniknie z finansów, a rezerwacja znowu będzie do zapłaty. System nie oddaje pieniędzy: jeśli klient już zapłacił, oddaj mu je w kasie.</p></>}
            {step === "price" && <><h3>Nowa cena: {d.resource}</h3>
              <label className="field"><span>Cena (zł)</span><input className="input" inputMode="decimal" value={price.value} onChange={(e) => setPrice({ ...price, value: e.target.value })} /></label>
              <label className="field"><span>Powód</span><input className="input" value={price.why} placeholder="np. dłuższa jazda, stały klient" onChange={(e) => setPrice({ ...price, why: e.target.value })} /></label>
              <p className="sp-effect">{Number.isNaN(newPrice) ? "Wpisz kwotę." : `Cena zmieni się z ${zl(sumOf(d))} na ${zl(newPrice)}.${me.paid ? ` Klient już zapłacił. Różnicę ${zl(Math.abs(newPrice - sumOf(d)))} rozliczasz na miejscu.` : ""}`} Zmiana i powód zostaną w historii.</p></>}
            {step === "move" && <><h3>Nowy termin</h3>
              <label className="field"><span>Dzień</span><input className="input" type="date" value={move.day} onChange={(e) => setMove({ ...move, day: e.target.value })} /></label>
              {!isGroup && setup.resources.length > 1 && <label className="field"><span>{setup.label}</span><select className="input" value={move.resourceId} onChange={(e) => setMove({ ...move, resourceId: e.target.value })}>{setup.resources.map((r) => <option key={r.id} value={r.id} disabled={r.off}>{r.name}{r.off ? " (serwis)" : ""}</option>)}</select></label>}
              <label className="field"><span>Godzina</span><input className="input" type="time" step={300} value={move.time} onChange={(e) => setMove({ ...move, time: e.target.value })} /></label>
              <p className="sp-sub">Wolne godziny</p>
              {!freeTimes ? <p className="mute">Sprawdzam…</p> : freeTimes.length === 0 ? <p className="mute">Tego dnia nie ma wolnych godzin.</p> : <div className="sp-times">{freeTimes.map((s) => <button key={s.time} aria-pressed={move.time === s.time} onClick={() => setMove({ ...move, time: s.time })}>{s.time}</button>)}</div>}
              <p className="sp-effect">{isGroup ? `Przeniesie się cała grupa: ${alive.map((x) => x.resource).join(", ")}. ` : ""}Klient dostanie wiadomość z nowym terminem.</p></>}
            {step === "invoice" && <><h3>Dane do faktury</h3>
              {([["nip", "NIP"], ["company", "Firma"], ["street", "Ulica i numer"], ["postCode", "Kod pocztowy"], ["city", "Miasto"], ["email", "E-mail do wysyłki (niekonieczny)"]] as const).map(([k, l]) => <label className="field" key={k}><span>{l}</span><input className="input" type={k === "email" ? "email" : "text"} inputMode={k === "nip" ? "numeric" : undefined} value={buyer[k]} onChange={(e) => setBuyer({ ...buyer, [k]: e.target.value })} /></label>)}</>}
            {step === "noshow" && <><h3>Klient nie przyszedł?</h3><p className="sp-effect">{several ? `Dotyczy stanowisk: ${open.map((x) => x.resource).join(", ")}. ` : ""}Rezerwacja dostanie status „Nie przyszedł”. Pieniądze zostają bez zmian. Możesz to cofnąć.</p></>}
            {step === "cancel" && <><h3>Odwołać {several ? "całą grupę" : isGroup ? d.resource : "rezerwację"}?</h3>
              <ul className="sp-list">
                <li>{several ? `Zwolnią się stanowiska: ${scope.map((x) => x.resource).join(", ")}.` : "Termin wróci do wolnych."}</li>
                {me.status !== "PENDING" && <li>Klient dostanie wiadomość o odwołaniu.</li>}
                {voucherSum > 0 && <li>{zl(voucherSum)} wróci na bon, nie w pieniądzach.</li>}
                {onlineSum > 0 && (d.can.refund ? refund ? <li>{zl(onlineSum)} zapłacone online wróci do klienta przez bramkę płatności.</li> : <li>{zl(onlineSum)} zapłacone online zostaje u Ciebie.</li> : <li>Zapłacono online {zl(onlineSum)}. Zwrot może zlecić tylko szef.</li>)}
                {onsiteSum > 0 && (d.can.refund ? refund ? <li>{zl(onsiteSum)} zapłacone na miejscu: powstanie sprawa do wydania pieniędzy.</li> : <li>{zl(onsiteSum)} zapłacone na miejscu zostaje u Ciebie.</li> : <li>Zapłacono na miejscu {zl(onsiteSum)}. Zwrot może zlecić tylko szef.</li>)}
              </ul>
              {d.can.refund && onlineSum + onsiteSum > 0 && <label className="toggle sp-toggle"><input type="checkbox" checked={refund} onChange={(e) => setRefund(e.target.checked)} /> Klient odzyskuje {zl(onlineSum + onsiteSum)}</label>}</>}
          </div>
        )}

        {!step && <>
          <section className="sp-sec"><h3>Kontakt</h3>
            <p className="sp-contact"><a href={`tel:${d.phone.replace(/\s/g, "")}`}>{prettyPhone(normPhone(d.phone))}</a>{d.email && <a href={`mailto:${d.email}`}>{d.email}</a>}{d.customer && <Link href={`/panel/klienci/${d.customer.id}`}>Karta klienta</Link>}</p>
            {d.customer?.note && <p className="mute">O kliencie: {d.customer.note}</p>}
          </section>
          <section className="sp-sec"><h3><label htmlFor="sp-note">Notatka</label></h3>
            <textarea id="sp-note" className="input" rows={2} maxLength={500} value={note} placeholder="Widzi ją tylko zespół" onChange={(e) => setNote(e.target.value)} />
            {noteDirty && <div className="sp-two"><button className="btn small" disabled={busy} onClick={() => run([{ id: d.id, data: { action: "note", note } }], "Notatka zapisana.", () => setNote(note.trim()))}>Zapisz notatkę</button><button className="btn ghost small" onClick={() => setNote(d.note)}>Cofnij</button></div>}
          </section>
          <details className="sp-sec sp-hist"><summary>Historia ({d.history.length + 1})</summary>
            <ol>{d.history.map((h, i) => <li key={i}><span>{h.what}</span><small>{when(h.at, d.tz)} · {h.who}</small></li>)}
              <li><span>{d.source === "ONLINE" ? "Rezerwacja ze strony" : "Rezerwacja dodana w panelu"}</span><small>{when(d.createdAt, d.tz)}{d.createdBy ? ` · ${d.createdBy}` : ""}</small></li></ol>
          </details>
        </>}
      </div>
      {(c || main) && (
        <footer className="sp-foot">
          {c ? <><button className="btn ghost" disabled={busy} onClick={() => setStep("")}>Wróć</button><button className={`btn${c.danger ? " stop" : ""}`} disabled={busy || !c.ok} onClick={c.on}>{busy ? "Zapisuję…" : c.label}</button></>
            : <button className="btn wide" disabled={busy} onClick={main!.on}>{busy ? "Zapisuję…" : main!.label}</button>}
        </footer>
      )}
    </>
  );
}

const when = (iso: string, tz: string) => `${fmtDay(new Date(iso), tz, { day: "numeric", month: "short" })}, ${fmtTime(new Date(iso), tz)}`;
const sumOf = (d: D) => { const x = d.group.find((g) => g.id === d.id) ?? d.group[0]; return x.price + x.priceAdjust; };
const dueOf = (x: G) => due(x);
const startBuyer = (d: D) => ({ nip: d.invoice.buyer?.nip ?? "", company: d.invoice.buyer?.company ?? "", street: d.invoice.buyer?.street ?? "", postCode: d.invoice.buyer?.postCode ?? "", city: d.invoice.buyer?.city ?? "", email: d.invoice.buyer?.email ?? "" });
