import { useState } from "react";
import { api, useApp, zl, type Invoice } from "./api";
import { InvoiceFields, invoiceOk, Offline } from "./Booking";

const AMOUNTS = [100, 200, 300, 500];

export function VoucherCard({ value, to, msg, code, until }: { value: string; to: string; msg: string; code: string; until: string }) {
  const { t } = useApp();
  return (
    <figure className="vcard">
      <svg viewBox="0 0 400 250" preserveAspectRatio="xMidYMid slice" aria-hidden="true"><path d="M318 -30C250 50 400 84 344 150S300 232 430 226" fill="none" stroke="#fff" strokeWidth="62" /><path d="M318 -30C250 50 400 84 344 150S300 232 430 226" fill="none" stroke="#111113" strokeWidth="62" strokeDasharray="16 16" /><path d="M318 -30C250 50 400 84 344 150S300 232 430 226" fill="none" stroke="#3a3a3f" strokeWidth="46" /></svg>
      <figcaption><span className="mark">gokart4you</span><b>{value}</b><span className="to">{to ? t(`dla: ${to}`, `for: ${to}`) : t("dla kogoś szybkiego", "for someone fast")}</span>{msg && <q>{msg}</q>}<small>{code} · {t("ważny do", "valid until")} {until}</small></figcaption>
    </figure>
  );
}

export function Voucher() {
  const { cfg, failed, t, go } = useApp();
  const [kind, setKind] = useState<"AMOUNT" | "SERVICE">("AMOUNT");
  const [amount, setAmount] = useState(200);
  const [own, setOwn] = useState("");
  const [svcId, setSvc] = useState("");
  const [f, setF] = useState({ recipient: "", message: "", buyerName: "Jan Przykładowy", buyerEmail: "gosc@example.com", buyerPhone: "", terms: false });
  const [invOn, setInvOn] = useState(false);
  const [inv, setInv] = useState<Invoice>({ nip: "", company: "", street: "", postCode: "", city: "", email: "" });
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");
  if (failed) return <Offline />;
  const svc = cfg?.services.find((s) => s.id === svcId) ?? cfg?.services.find((s) => s.durationMin === 30) ?? cfg?.services[0];
  const zlAmount = own ? Number(own.replace(",", ".")) : amount;
  const total = kind === "AMOUNT" ? Math.round(zlAmount * 100) : (svc?.price ?? 0);
  const until = new Date(); until.setFullYear(until.getFullYear() + 1);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    if (kind === "AMOUNT" && !(zlAmount >= 50 && zlAmount <= 3000)) return setErr(t("Kwota bonu: od 50 do 3000 zł.", "Voucher amount: 50 to 3000 zł."));
    if (f.buyerName.trim().length < 3 || !/^\S+@\S+\.\S+$/.test(f.buyerEmail)) return setErr(t("Wpisz swoje imię, nazwisko i e-mail.", "Enter your name and email."));
    if (invOn && !invoiceOk(inv)) return setErr(t("Sprawdź dane do faktury.", "Check the invoice details."));
    if (!f.terms) return setErr(t("Zaakceptuj regulamin.", "Accept the terms."));
    setBusy(true); setErr("");
    try {
      const { terms: _t, ...rest } = f;
      const r = await api.buyVoucher({ kind, serviceId: kind === "SERVICE" ? svc?.id : null, amount: kind === "AMOUNT" ? total : null, ...rest, invoice: invOn ? inv : null });
      if (r.checkoutUrl.startsWith("/")) go(r.checkoutUrl); else location.href = r.checkoutUrl;
    } catch (x) { setErr((x as Error).message); setBusy(false); }
  }

  return (
    <main className="page">
      <header className="top"><h1>{t("Podaruj jazdę", "Gift a drive")}</h1><p>{t("Kod dostajesz od razu po zapłacie. Wpisuje się go przy rezerwacji, a bon jest ważny rok.", "You get the code right after paying. It's entered when booking and is valid for a year.")}</p></header>
      <form className="vform" onSubmit={submit} noValidate>
        <div>
          <h2>{t("Co podarujesz?", "What's the gift?")}</h2>
          <div className="seg two" role="radiogroup" aria-label={t("Rodzaj bonu", "Voucher type")}>
            <button type="button" role="radio" aria-checked={kind === "AMOUNT"} onClick={() => setKind("AMOUNT")}>{t("Kwotę", "An amount")}</button>
            <button type="button" role="radio" aria-checked={kind === "SERVICE"} onClick={() => setKind("SERVICE")}>{t("Czas jazdy", "Drive time")}</button>
          </div>
          {kind === "AMOUNT" ? (
            <>
              <div className="seg" role="radiogroup" aria-label={t("Kwota", "Amount")}>{AMOUNTS.map((a) => <button key={a} type="button" role="radio" aria-checked={!own && a === amount} onClick={() => { setAmount(a); setOwn(""); }}><b>{a}</b> zł</button>)}</div>
              <label className="field short">{t("Inna kwota, 50–3000 zł", "Other amount, 50–3000 zł")}<input id="v-own" inputMode="decimal" value={own} onChange={(e) => setOwn(e.target.value.replace(/[^\d,.]/g, ""))} /></label>
            </>
          ) : (
            <div className="seg" role="radiogroup" aria-label={t("Czas", "Time")}>{cfg?.services.map((s) => <button key={s.id} type="button" role="radio" aria-checked={s.id === svc?.id} onClick={() => setSvc(s.id)}><b>{s.durationMin}</b> min · {zl(s.price)}</button>)}</div>
          )}
          <h2>{t("Dla kogo?", "Who is it for?")}</h2>
          <div className="fields">
            <label className="field wide">{t("Imię na bonie", "Name on the voucher")}<input id="v-to" maxLength={40} value={f.recipient} onChange={(e) => setF({ ...f, recipient: e.target.value })} /></label>
            <label className="field wide">{t("Życzenia (opcjonalnie)", "Message (optional)")}<textarea id="v-msg" maxLength={200} rows={3} value={f.message} onChange={(e) => setF({ ...f, message: e.target.value })} /></label>
          </div>
          <h2>{t("Kto kupuje?", "Who is buying?")}</h2>
          <div className="fields">
            <label className="field">{t("Imię i nazwisko", "Full name")}<input id="v-name" autoComplete="name" value={f.buyerName} onChange={(e) => setF({ ...f, buyerName: e.target.value })} /></label>
            <label className="field">{t("E-mail, na który wyślemy bon", "Email for the voucher")}<input id="v-email" type="email" autoComplete="email" value={f.buyerEmail} onChange={(e) => setF({ ...f, buyerEmail: e.target.value })} /></label>
          </div>
          <InvoiceFields on={invOn} setOn={setInvOn} inv={inv} setInv={setInv} />
          <label className="check"><input id="v-terms" type="checkbox" checked={f.terms} onChange={(e) => setF({ ...f, terms: e.target.checked })} /><span>{t("Akceptuję ", "I accept the ")}<a href="/regulamin" target="_blank" rel="noreferrer">{t("regulamin", "terms")}</a></span></label>
          {err && <p className="err" role="alert">{err}</p>}
          <button className="btn" disabled={busy || !cfg}>{busy ? t("Przechodzę do płatności…", "Opening payment…") : `${t("Kupuję bon", "Buy voucher")} · ${zl(total || 0)}`}</button>
        </div>
        <VoucherCard value={kind === "AMOUNT" ? zl(total || 0) : `${svc?.durationMin ?? 60} min`} to={f.recipient} msg={f.message} code="RZ-••••-••••" until={until.toLocaleDateString("pl-PL")} />
      </form>
    </main>
  );
}
