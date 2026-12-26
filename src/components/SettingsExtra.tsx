"use client";

import { useState } from "react";
import { send } from "./client";

function useSave() {
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState("");
  const [err, setErr] = useState("");
  async function save(url: string, data: unknown, method = "PUT") {
    setBusy(true); setMsg(""); setErr("");
    const r = await send(url, method, data);
    setBusy(false);
    if (r.ok) setMsg("Zapisane ✓"); else setErr(r.data.error ?? "Nie udało się zapisać.");
    return r.ok;
  }
  return { busy, msg, err, save };
}
function Bar({ busy, msg, err, label = "Zapisz" }: { busy: boolean; msg: string; err: string; label?: string }) {
  return <div style={{ marginTop: 16 }}>{err && <p className="err">{err}</p>}{msg && <p className="okmsg">{msg}</p>}<button className="btn" disabled={busy}>{busy ? "Zapisuję…" : label}</button></div>;
}
const zl = (g: number | null | undefined) => (g == null ? "" : (g / 100).toString().replace(".", ","));
const gr = (s: string) => (s.trim() === "" ? null : Math.round(Number(s.replace(",", ".")) * 100));
const DAYS: [number, string][] = [[1, "Pn"], [2, "Wt"], [3, "Śr"], [4, "Cz"], [5, "Pt"], [6, "So"], [0, "Nd"]];

/** Faktury przez Fakturownię firmy. */
export function InvoiceEditor({ initial }: { initial: { invoiceDomain: string | null; hasToken: boolean; invoicePlace: string | null } }) {
  const [f, setF] = useState({ invoiceDomain: initial.invoiceDomain ?? "", invoiceToken: "", invoicePlace: initial.invoicePlace ?? "" });
  const s = useSave();
  return (
    <form onSubmit={(e) => { e.preventDefault(); s.save("/api/panel/firma", { invoiceDomain: f.invoiceDomain || null, invoiceToken: f.invoiceToken || null, invoicePlace: f.invoicePlace, testInvoice: true }); }}>
      <p className="mute">Faktury wystawiają się same po zapłacie, gdy klient poda NIP. Potrzebujesz konta w Fakturowni (darmowe na start). Klucz API znajdziesz w Fakturowni: Ustawienia → Ustawienia konta → Integracja → Kod autoryzacyjny API.</p>
      <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 12 }}>
        <label className="field"><span>Adres konta</span><input className="input" placeholder="mojafirma (z mojafirma.fakturownia.pl)" value={f.invoiceDomain} onChange={(e) => setF({ ...f, invoiceDomain: e.target.value })} /></label>
        <label className="field"><span>Miejsce wystawienia</span><input className="input" placeholder="Warszawa" value={f.invoicePlace} onChange={(e) => setF({ ...f, invoicePlace: e.target.value })} /></label>
      </div>
      <label className="field"><span>Klucz API {initial.hasToken && <em>(zapisany, wpisz tylko, żeby zmienić)</em>}</span><input className="input" type="password" autoComplete="off" value={f.invoiceToken} onChange={(e) => setF({ ...f, invoiceToken: e.target.value })} /></label>
      <Bar {...s} label="Zapisz i sprawdź połączenie" />
    </form>
  );
}

/** Opinie Google i plan dnia mailem. */
export function ReviewEditor({ initial }: { initial: { reviewUrl: string | null; dailyEmails: string | null } }) {
  const [f, setF] = useState({ reviewUrl: initial.reviewUrl ?? "", dailyEmails: initial.dailyEmails ?? "" });
  const s = useSave();
  return (
    <form onSubmit={(e) => { e.preventDefault(); s.save("/api/panel/firma", f); }}>
      <label className="field"><span>Link do opinii Google</span><input className="input" placeholder="https://g.page/r/…/review" value={f.reviewUrl} onChange={(e) => setF({ ...f, reviewUrl: e.target.value })} /><small>Dzień po wizycie klient dostaje jedną prośbę o opinię. Puste = nie wysyłamy.</small></label>
      <label className="field"><span>Plan na jutro mailem do</span><input className="input" placeholder="szef@firma.pl, recepcja@firma.pl" value={f.dailyEmails} onChange={(e) => setF({ ...f, dailyEmails: e.target.value })} /><small>Codziennie o 17:00 lista jutrzejszych wizyt.</small></label>
      <Bar {...s} />
    </form>
  );
}

type GR = { minResources: number; maxDurationMin?: number | null; percent: number; label?: string };
type PR = { weekdays: number[]; from?: string | null; to?: string | null; percent: number; label?: string };

/** Rabaty automatyczne: grupowe (kilka stanowisk naraz) i promocje godzinowe. */
export function AutoDiscountsEditor({ initial, label }: { initial: { groupRules: GR[]; promos: PR[] }; label: string }) {
  const [g, setG] = useState<GR[]>(initial.groupRules);
  const [p, setP] = useState<PR[]>(initial.promos.map((x) => ({ ...x, weekdays: x.weekdays ?? [] })));
  const s = useSave();
  return (
    <form onSubmit={(e) => { e.preventDefault(); s.save("/api/panel/firma", { groupRules: g, promos: p.map((x) => ({ ...x, from: x.from || null, to: x.to || null })) }); }}>
      <p className="mute">Liczą się same, bez kodu. Gdy pasuje kilka, klient dostaje większy rabat. Kod rabatowy może się z nimi łączyć (ustawisz przy kodzie).</p>
      <h3 style={{ margin: "16px 0 8px" }}>Rabat grupowy</h3>
      <div className="rows">{g.map((x, i) => (
        <div key={i} className="row" style={{ flexWrap: "wrap" }}>
          <span>od</span><input className="input" style={{ width: 70 }} type="number" min={2} value={x.minResources} onChange={(e) => setG(g.map((y, j) => (j === i ? { ...y, minResources: +e.target.value } : y)))} /><span>{label.toLowerCase()} naraz</span>
          <span>rabat</span><input className="input" style={{ width: 70 }} type="number" min={1} max={90} value={x.percent} onChange={(e) => setG(g.map((y, j) => (j === i ? { ...y, percent: +e.target.value } : y)))} /><span>%</span>
          <span>do</span><input className="input" style={{ width: 80 }} type="number" placeholder="bez limitu" value={x.maxDurationMin ?? ""} onChange={(e) => setG(g.map((y, j) => (j === i ? { ...y, maxDurationMin: e.target.value ? +e.target.value : null } : y)))} /><span>min</span>
          <input className="input grow" placeholder="Nazwa, np. Grupa 3+" value={x.label ?? ""} onChange={(e) => setG(g.map((y, j) => (j === i ? { ...y, label: e.target.value } : y)))} />
          <button type="button" className="btn ghost small" onClick={() => setG(g.filter((_, j) => j !== i))}>Usuń</button>
        </div>
      ))}</div>
      <p><button type="button" className="link" onClick={() => setG([...g, { minResources: 3, percent: 10, label: "Grupa" }])}>+ Dodaj rabat grupowy</button></p>
      <h3 style={{ margin: "20px 0 8px" }}>Promocje w dni i godziny</h3>
      <div className="rows">{p.map((x, i) => (
        <div key={i} className="row" style={{ flexWrap: "wrap" }}>
          <div className="chips">{DAYS.map(([d, l]) => <button type="button" key={d} className={`chip ${x.weekdays.includes(d) ? "on" : ""}`} onClick={() => setP(p.map((y, j) => (j === i ? { ...y, weekdays: y.weekdays.includes(d) ? y.weekdays.filter((z) => z !== d) : [...y.weekdays, d] } : y)))}>{l}</button>)}</div>
          <input className="input" type="time" style={{ width: 110 }} value={x.from ?? ""} onChange={(e) => setP(p.map((y, j) => (j === i ? { ...y, from: e.target.value } : y)))} />–<input className="input" type="time" style={{ width: 110 }} value={x.to ?? ""} onChange={(e) => setP(p.map((y, j) => (j === i ? { ...y, to: e.target.value } : y)))} />
          <input className="input" style={{ width: 70 }} type="number" min={1} max={90} value={x.percent} onChange={(e) => setP(p.map((y, j) => (j === i ? { ...y, percent: +e.target.value } : y)))} /><span>%</span>
          <input className="input grow" placeholder="Nazwa, np. Happy hours" value={x.label ?? ""} onChange={(e) => setP(p.map((y, j) => (j === i ? { ...y, label: e.target.value } : y)))} />
          <button type="button" className="btn ghost small" onClick={() => setP(p.filter((_, j) => j !== i))}>Usuń</button>
        </div>
      ))}</div>
      <p><button type="button" className="link" onClick={() => setP([...p, { weekdays: [1, 2, 3, 4], from: "12:00", to: "16:00", percent: 20, label: "Happy hours" }])}>+ Dodaj promocję</button></p>
      <Bar {...s} />
    </form>
  );
}

/** Cennik: inna cena usługi na konkretnym stanowisku (np. lepszy sprzęt drożej). Puste = cena usługi. */
export function PriceMatrix({ services, resources, prices }: { services: { id: string; name: string; price: number }[]; resources: { id: string; name: string }[]; prices: { resourceId: string; serviceId: string; price: number }[] }) {
  const key = (r: string, sv: string) => `${r}:${sv}`;
  const [m, setM] = useState<Record<string, string>>(Object.fromEntries(prices.map((x) => [key(x.resourceId, x.serviceId), zl(x.price)])));
  const s = useSave();
  return (
    <form onSubmit={(e) => { e.preventDefault(); s.save("/api/panel/ceny", resources.flatMap((r) => services.map((sv) => ({ resourceId: r.id, serviceId: sv.id, price: gr(m[key(r.id, sv.id)] ?? "") })))); }}>
      <p className="mute">Zostaw puste, żeby obowiązywała zwykła cena usługi. Wpisz kwotę, gdy na danym stanowisku usługa kosztuje inaczej.</p>
      <div style={{ overflowX: "auto" }}><table className="t"><thead><tr><th />{services.map((sv) => <th key={sv.id} style={{ fontWeight: 500 }}>{sv.name}<div className="mute" style={{ fontSize: 12, fontWeight: 400 }}>zwykle {zl(sv.price)} zł</div></th>)}</tr></thead>
        <tbody>{resources.map((r) => <tr key={r.id}><td>{r.name}</td>{services.map((sv) => <td key={sv.id}><input className="input" inputMode="decimal" style={{ width: 90 }} placeholder={zl(sv.price)} value={m[key(r.id, sv.id)] ?? ""} onChange={(e) => setM({ ...m, [key(r.id, sv.id)]: e.target.value })} /></td>)}</tr>)}</tbody></table></div>
      <Bar {...s} />
    </form>
  );
}
