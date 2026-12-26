"use client";

import { useEffect, useMemo, useRef, useState } from "react";

type Svc = { id: string; name: string; description: string | null; durationMin: number; price: number };
type Res = { id: string; name: string };
type Biz = { slug: string; name: string; address: string | null; phone: string | null; welcome: string | null; accent: string; logoUrl: string | null; resourceLabel: string; timezone: string; cancelHours: number; payMode: string; vouchersOn: boolean };
type Q = { list: number; discount: number; voucher: { code: string; amount: number } | null; total: number; error: string | null; auto?: { percent: number; label: string } | null };
type Day = { date: string; open: boolean; note?: string | null };
type Slot = { start: string; time: string; free: string[] };

const zl = (g: number) => (g ? (g % 100 ? (g / 100).toFixed(2).replace(".", ",") : g / 100) + " zł" : "bezpłatnie");
const dur = (m: number) => (m < 60 ? `${m} min` : m % 60 ? `${Math.floor(m / 60)} h ${m % 60} min` : `${m / 60} h`);

export function BookingFlow({ biz, services, resources, days, embed, notice }: { biz: Biz; services: Svc[]; resources: Res[]; days: Day[]; embed: boolean; notice?: string | null }) {
  const [step, setStep] = useState(services.length === 1 ? 2 : 1);
  const [svc, setSvc] = useState<Svc | null>(services.length === 1 ? services[0] : null);
  const [who, setWho] = useState<string>("");
  const firstOpen = days.find((d) => d.open)?.date ?? days[0]?.date;
  const [date, setDate] = useState(firstOpen);
  const [slots, setSlots] = useState<Slot[] | null>(null);
  const [slot, setSlot] = useState<Slot | null>(null);
  const [form, setForm] = useState({ name: "", phone: "", email: "", note: "", www: "" });
  const [count, setCount] = useState(1);
  const [wantInvoice, setWantInvoice] = useState(false);
  const [inv, setInv] = useState({ nip: "", company: "", street: "", postCode: "", city: "" });
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [done, setDone] = useState<{ code: string; token: string } | null>(null);
  const [code, setCode] = useState("");
  const [q, setQ] = useState<Q | null>(null);
  const [checking, setChecking] = useState(false);
  const [payOnline, setPayOnline] = useState(biz.payMode !== "ONSITE");
  const total = q && !q.error ? q.total : (svc?.price ?? 0) * count;
  const ids = slot ? (count > 1 ? slot.free.slice(0, count) : who ? [who] : []) : [];
  const online = total > 0 && (biz.payMode === "ONLINE" || (biz.payMode === "BOTH" && payOnline));

  // Wycena: cena na stanowisku × ile stanowisk, rabat grupowy / promocja, kod albo bon.
  async function checkCode(withCode = code) {
    if (!svc || !slot) { setQ(null); return; }
    setChecking(true);
    const p = new URLSearchParams({ usluga: svc.id, start: slot.start, stanowiska: (ids.length ? ids : slot.free.slice(0, 1)).join(","), kod: withCode.trim() });
    const r = await fetch(`/api/public/${biz.slug}/wycena?${p}`).then((x) => x.json()).catch(() => null);
    setChecking(false);
    setQ(r ?? { list: svc.price * count, discount: 0, voucher: null, total: svc.price * count, error: "Brak połączenia." });
  }
  useEffect(() => { if (step === 3) checkCode(); /* eslint-disable-next-line react-hooks/exhaustive-deps */ }, [step, slot?.start]);
  const root = useRef<HTMLDivElement>(null);

  const dayFmt = useMemo(() => new Intl.DateTimeFormat("pl-PL", { timeZone: "UTC", weekday: "short", day: "numeric" }), []);
  const monthFmt = useMemo(() => new Intl.DateTimeFormat("pl-PL", { timeZone: "UTC", month: "long" }), []);
  const longFmt = useMemo(() => new Intl.DateTimeFormat("pl-PL", { timeZone: biz.timezone, weekday: "long", day: "numeric", month: "long", hour: "2-digit", minute: "2-digit" }), [biz.timezone]);

  // w iframe: mów stronie-rodzicowi, jak wysoka jest treść
  useEffect(() => {
    if (!embed || !root.current) return;
    const send = () => window.parent.postMessage({ rezervly: "height", domainRezerwacje: "height", h: root.current!.scrollHeight }, "*");
    const ro = new ResizeObserver(send);
    ro.observe(root.current);
    send();
    return () => ro.disconnect();
  }, [embed]);

  useEffect(() => {
    if (!svc || !date || step !== 2) return;
    let live = true;
    setSlots(null);
    const q = new URLSearchParams({ usluga: svc.id, data: date });
    if (who && count === 1) q.set("osoba", who);
    if (count > 1) q.set("ile", String(count));
    fetch(`/api/public/${biz.slug}/sloty?${q}`)
      .then((r) => r.json())
      .then((d) => live && setSlots(d.slots ?? []))
      .catch(() => live && setSlots([]));
    return () => { live = false; };
  }, [svc, date, who, count, step, biz.slug]);

  // klucz ponowienia: ten sam termin i usługa = ten sam klucz, więc ponowne kliknięcie nie robi drugiej rezerwacji
  const idem = useRef<{ sig: string; key: string } | null>(null);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    if (!svc || !slot) return;
    const sig = `${svc.id}|${slot.start}|${count}|${who}|${ids.join(",")}`;
    if (idem.current?.sig !== sig) idem.current = { sig, key: crypto.randomUUID() };
    setBusy(true);
    setError("");
    const res = await fetch(`/api/public/${biz.slug}/rezerwuj`, {
      method: "POST",
      headers: { "Content-Type": "application/json", "Idempotency-Key": idem.current.key },
      body: JSON.stringify({ serviceId: svc.id, start: slot.start, resourceId: count === 1 ? who || null : null, resourceIds: count > 1 ? ids : null, ...form, code: q && !q.error && code.trim() ? code : null, payOnline: online, invoice: wantInvoice ? inv : null }),
    }).catch(() => null);
    const data = await res?.json().catch(() => ({}));
    setBusy(false);
    if (!res?.ok) {
      setError(data?.error ?? "Brak połączenia. Spróbuj jeszcze raz.");
      if (res?.status === 409) { setSlot(null); setStep(2); }
      return;
    }
    if (data.paymentUrl) {
      // płatność u Tpay: w iframe przechodzimy całą stroną (bramki płatności nie działają w ramce)
      if (embed) window.open(data.paymentUrl, "_top"); else location.href = data.paymentUrl;
      return;
    }
    setDone(data);
    setStep(4);
    if (embed) window.parent.postMessage({ rezervly: "booked", domainRezerwacje: "booked", code: data.code }, "*");
  }

  const months = [...new Set(days.map((d) => monthFmt.format(new Date(d.date + "T12:00:00Z"))))];
  const steps = ["Usługa", "Termin", "Dane"];
  const calUrl = (() => {
    if (!svc || !slot) return "#";
    const s = new Date(slot.start);
    const e = new Date(s.getTime() + svc.durationMin * 60000);
    const f = (d: Date) => d.toISOString().replace(/[-:]/g, "").slice(0, 15) + "Z";
    return `https://calendar.google.com/calendar/render?action=TEMPLATE&text=${encodeURIComponent(`${svc.name}: ${biz.name}`)}&dates=${f(s)}/${f(e)}&location=${encodeURIComponent(biz.address ?? "")}`;
  })();

  return (
    <div ref={root} className="bf" style={{ ["--accent" as string]: biz.accent }}>
      <header className="bf-head">
        <div>
          <p className="eyebrow">Rezerwacja online</p>
          {biz.logoUrl ? <img src={biz.logoUrl} alt={biz.name} style={{ maxHeight: 56, maxWidth: 240, display: "block", marginTop: 8 }} /> : <h1>{biz.name}</h1>}
        </div>
        {step < 4 && (
          <ol className="bf-steps" aria-label="Kroki">
            {steps.map((s, i) => (
              <li key={s} className={i + 1 === step ? "now" : i + 1 < step ? "past" : ""}>
                <b>{i + 1}</b> {s}
              </li>
            ))}
          </ol>
        )}
      </header>

      {step === 1 && (
        <section className="fade">
          <h2 className="bf-q">Co chcesz <em>zarezerwować?</em></h2>
          {biz.welcome && <p className="mute">{biz.welcome}</p>}
          <div className="rows">
            {services.map((s) => (
              <button key={s.id} className={`row ${svc?.id === s.id ? "on" : ""}`} onClick={() => { setSvc(s); setSlot(null); setQ(null); setStep(2); }}>
                <div className="grow">
                  <strong>{s.name}</strong>
                  <div className="mute" style={{ fontSize: 14 }}>{dur(s.durationMin)}{s.description ? ` · ${s.description}` : ""}</div>
                </div>
                <strong>{zl(s.price)}</strong>
                <span aria-hidden>→</span>
              </button>
            ))}
          </div>
        </section>
      )}

      {step === 2 && svc && (
        <section className="fade">
          <div className="bf-picked">
            <span><strong>{svc.name}</strong> · {dur(svc.durationMin)} · {zl(svc.price)}</span>
            {services.length > 1 && <button className="link" onClick={() => setStep(1)}>zmień</button>}
          </div>
          <h2 className="bf-q">Kiedy <em>pasuje?</em></h2>
          {notice && <p className="bf-notice" style={{ background: "#F0F5F7", borderLeft: "3px solid var(--accent)", padding: "10px 14px", borderRadius: 6, margin: "0 0 16px" }}>{notice}</p>}

          {resources.length > 1 && (
            <div className="bf-block">
              <p className="bf-label">Ile rezerwujesz naraz</p>
              <div className="chips">
                {Array.from({ length: Math.min(resources.length, 10) }, (_, i) => i + 1).map((n) => (
                  <button key={n} className={`chip ${count === n ? "on" : ""}`} onClick={() => { setCount(n); setSlot(null); if (n > 1) setWho(""); }}>{n}</button>
                ))}
              </div>
            </div>
          )}

          {resources.length > 1 && count === 1 && (
            <div className="bf-block">
              <p className="bf-label">{biz.resourceLabel}</p>
              <div className="chips">
                <button className={`chip ${who === "" ? "on" : ""}`} onClick={() => { setWho(""); setSlot(null); }}>Bez znaczenia</button>
                {resources.map((r) => (
                  <button key={r.id} className={`chip ${who === r.id ? "on" : ""}`} onClick={() => { setWho(r.id); setSlot(null); }}>{r.name}</button>
                ))}
              </div>
            </div>
          )}

          <div className="bf-block">
            <p className="bf-label">Dzień <span className="mute" style={{ fontWeight: 400 }}>· {months.join(" / ")}</span></p>
            <div className="bf-days">
              {days.map((d) => (
                <button key={d.date} disabled={!d.open} className={`bf-day ${date === d.date ? "on" : ""}`} onClick={() => { setDate(d.date); setSlot(null); }}>
                  <small>{dayFmt.format(new Date(d.date + "T12:00:00Z")).split(" ")[0].replace(".", "")}</small>
                  <b>{d.date.slice(8).replace(/^0/, "")}</b>
                </button>
              ))}
            </div>
            {days.find((d) => d.date === date)?.note && <p className="mute" style={{ fontSize: 14, marginTop: 8 }}>{days.find((d) => d.date === date)!.note}</p>}
          </div>

          <div className="bf-block">
            <p className="bf-label">Godzina</p>
            {slots === null ? (
              <p className="mute pulse">Sprawdzam wolne godziny…</p>
            ) : slots.length === 0 ? (
              <p className="mute">Ten dzień jest już pełny albo zamknięty. Wybierz inny dzień powyżej.</p>
            ) : (
              <div className="chips">
                {slots.map((s) => (
                  <button key={s.start} className={`chip ${slot?.start === s.start ? "on" : ""}`} onClick={() => { setSlot(s); setStep(3); }}>{s.time}</button>
                ))}
              </div>
            )}
          </div>
          {error && <p className="err">{error}</p>}
        </section>
      )}

      {step === 3 && svc && slot && (
        <section className="fade">
          <div className="bf-picked">
            <span><strong>{svc.name}</strong>{count > 1 ? ` × ${count}` : ""} · {longFmt.format(new Date(slot.start))}</span>
            <button className="link" onClick={() => setStep(2)}>zmień</button>
          </div>
          <h2 className="bf-q">Ostatni krok. <em>Kto przyjdzie?</em></h2>
          <form onSubmit={submit}>
            <label className="field"><span>Imię i nazwisko</span>
              <input className="input" required minLength={2} autoComplete="name" value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} />
            </label>
            <label className="field"><span>Telefon</span>
              <input className="input" required type="tel" inputMode="tel" autoComplete="tel" placeholder="np. 600 100 200" value={form.phone} onChange={(e) => setForm({ ...form, phone: e.target.value })} />
              <small>Wyślemy SMS z potwierdzeniem i przypomnieniem dzień wcześniej.</small>
            </label>
            <label className="field"><span>E-mail <span className="mute" style={{ fontWeight: 400 }}>(opcjonalnie)</span></span>
              <input className="input" type="email" autoComplete="email" value={form.email} onChange={(e) => setForm({ ...form, email: e.target.value })} />
            </label>
            <label className="field"><span>Uwagi <span className="mute" style={{ fontWeight: 400 }}>(opcjonalnie)</span></span>
              <input className="input" value={form.note} onChange={(e) => setForm({ ...form, note: e.target.value })} />
            </label>
            <div className="field">
              <span style={{ display: "block", fontSize: 13, fontWeight: 600, marginBottom: 6 }}>Kod rabatowy lub bon <span className="mute" style={{ fontWeight: 400 }}>(opcjonalnie)</span></span>
              <div style={{ display: "flex", gap: 8 }}>
                <input className="input" value={code} onChange={(e) => setCode(e.target.value.toUpperCase())} onBlur={() => checkCode()} placeholder="np. ZIMA20 albo RZ-XXXX-XXXX" />
                <button type="button" className="btn ghost" onClick={() => checkCode()} disabled={checking || !code.trim()}>{checking ? "…" : "Sprawdź"}</button>
              </div>
              {q?.error && <p className="err">{q.error}</p>}
              {q && !q.error && (q.discount > 0 || q.voucher || count > 1) && <p className="okmsg">{q.list !== q.total ? `Cena ${zl(q.list)}. ` : ""}{q.discount ? `Rabat${q.auto ? ` (${q.auto.label})` : ""} −${zl(q.discount)}. ` : ""}{q.voucher ? `Bon pokrywa ${zl(q.voucher.amount)}. ` : ""}Do zapłaty: {zl(q.total)}</p>}
            </div>
            <label className="toggle" style={{ display: "flex", gap: 8, alignItems: "center", margin: "8px 0" }}><input type="checkbox" checked={wantInvoice} onChange={(e) => setWantInvoice(e.target.checked)} /> Chcę fakturę na firmę</label>
            {wantInvoice && (
              <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 8 }}>
                <label className="field"><span>NIP</span><input className="input" required inputMode="numeric" value={inv.nip} onChange={(e) => setInv({ ...inv, nip: e.target.value })} /></label>
                <label className="field"><span>Nazwa firmy</span><input className="input" required value={inv.company} onChange={(e) => setInv({ ...inv, company: e.target.value })} /></label>
                <label className="field" style={{ gridColumn: "1 / -1" }}><span>Ulica i numer</span><input className="input" required value={inv.street} onChange={(e) => setInv({ ...inv, street: e.target.value })} /></label>
                <label className="field"><span>Kod pocztowy</span><input className="input" required placeholder="00-000" value={inv.postCode} onChange={(e) => setInv({ ...inv, postCode: e.target.value })} /></label>
                <label className="field"><span>Miasto</span><input className="input" required value={inv.city} onChange={(e) => setInv({ ...inv, city: e.target.value })} /></label>
              </div>
            )}
            {biz.payMode === "BOTH" && total > 0 && (
              <div className="field">
                <span style={{ display: "block", fontSize: 13, fontWeight: 600, marginBottom: 6 }}>Płatność</span>
                <div className="chips">
                  <button type="button" className={`chip ${payOnline ? "on" : ""}`} onClick={() => setPayOnline(true)}>Teraz online</button>
                  <button type="button" className={`chip ${!payOnline ? "on" : ""}`} onClick={() => setPayOnline(false)}>Na miejscu</button>
                </div>
              </div>
            )}
            <label className="sr" aria-hidden>Strona www<input tabIndex={-1} autoComplete="off" value={form.www} onChange={(e) => setForm({ ...form, www: e.target.value })} /></label>
            {error && <p className="err">{error}</p>}
            <button className="btn wide" disabled={busy || checking}>{busy ? (online ? "Przechodzę do płatności…" : "Rezerwuję…") : online ? `Rezerwuję i płacę · ${zl(total)}` : `Rezerwuję · ${zl(total)}`}</button>
            <p className="mute" style={{ fontSize: 13, marginTop: 12 }}>{online ? "Zapłacisz BLIK-iem, kartą, Google Pay lub Apple Pay. Termin czeka na Ciebie kilka minut." : total > 0 ? "Płacisz na miejscu." : ""} Odwołać możesz do {biz.cancelHours} h przed wizytą, jednym kliknięciem w SMS-ie.</p>
          </form>
        </section>
      )}

      {step === 4 && done && svc && slot && (
        <section className="fade bf-done">
          <p className="eyebrow">Gotowe</p>
          <h2><em>Zarezerwowane.</em></h2>
          <div className="rows" style={{ marginTop: 24 }}>
            <div className="row"><span className="grow mute">Kiedy</span><strong>{longFmt.format(new Date(slot.start))}</strong></div>
            <div className="row"><span className="grow mute">Usługa</span><strong>{svc.name}</strong></div>
            {biz.address && <div className="row"><span className="grow mute">Adres</span><strong>{biz.address}</strong></div>}
            <div className="row"><span className="grow mute">Kod rezerwacji</span><strong style={{ letterSpacing: ".1em" }}>{done.code}</strong></div>
          </div>
          <div className="grid2" style={{ marginTop: 24 }}>
            <a className="btn" href={calUrl} target="_blank" rel="noreferrer">Dodaj do kalendarza</a>
            <a className="btn ghost" href={`/r/${biz.slug}/rezerwacja/${done.code}?t=${done.token}`} target={embed ? "_blank" : undefined}>Zmień albo odwołaj</a>
          </div>
          <p className="mute" style={{ fontSize: 14, marginTop: 16 }}>Potwierdzenie wysłaliśmy SMS-em{form.email ? " i e-mailem" : ""}.</p>
        </section>
      )}

      <footer className="bf-foot">
        {biz.phone && <a href={`tel:${biz.phone.replace(/\s/g, "")}`}>Wolisz zadzwonić? {biz.phone}</a>}
        {biz.vouchersOn && <a href={`/r/${biz.slug}/bon`} target={embed ? "_top" : undefined}>Kup bon podarunkowy</a>}
        <a href="https://rezervly.pl" target="_blank" rel="noreferrer" className="mute">Rezerwacje: Rezervly</a>
      </footer>
    </div>
  );
}
