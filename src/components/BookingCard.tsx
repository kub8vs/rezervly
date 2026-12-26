"use client";

import { useState } from "react";
import { send } from "./client";

type B = { id: string; status: string; price: number; toPay: number; paid: boolean; onsite: boolean; paidOnline: boolean; note: string; start: string; resourceId: string; group: number; hasInvoice: boolean; buyer: Record<string, string> | null; pending: boolean };
const zl = (g: number) => `${(g / 100).toFixed(2).replace(".", ",").replace(",00", "")} zł`;
const local = (iso: string, tz: string) => {
  const p = Object.fromEntries(new Intl.DateTimeFormat("en-CA", { timeZone: tz, year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", hourCycle: "h23" }).formatToParts(new Date(iso)).map((x) => [x.type, x.value]));
  return `${p.year}-${p.month}-${p.day}T${p.hour}:${p.minute}`;
};
/** czas lokalny firmy (YYYY-MM-DDTHH:MM) → ISO */
function toIso(v: string, tz: string) {
  const guess = new Date(v + ":00Z");
  const off = new Date(guess.toLocaleString("en-US", { timeZone: tz })).getTime() - new Date(guess.toLocaleString("en-US", { timeZone: "UTC" })).getTime();
  return new Date(guess.getTime() - off).toISOString();
}

/** Wszystkie akcje recepcji na jednej karcie: przyszedł, zapłata na miejscu, korekta ceny, zmiana terminu, faktura, odwołanie. */
export function BookingCard({ b, resources, label, tz, canRefund, canInvoice, past }: { b: B; resources: { id: string; name: string }[]; label: string; tz: string; canRefund: boolean; canInvoice: boolean; past: boolean }) {
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const [open, setOpen] = useState<"" | "price" | "move" | "cancel" | "invoice" | "pay">("");
  const [price, setPrice] = useState({ value: (b.toPay / 100).toString().replace(".", ","), note: "" });
  const [move, setMove] = useState({ at: local(b.start, tz), resourceId: b.resourceId });
  const [refund, setRefund] = useState(true);
  const [note, setNote] = useState(b.note);
  const [buyer, setBuyer] = useState({ nip: b.buyer?.nip ?? "", company: b.buyer?.company ?? "", street: b.buyer?.street ?? "", postCode: b.buyer?.postCode ?? "", city: b.buyer?.city ?? "", email: b.buyer?.email ?? "" });

  async function go(data: object, done: string, reload = true) {
    setBusy(true); setMsg(null);
    const r = await send(`/api/panel/rezerwacje/${b.id}`, "PATCH", data);
    setBusy(false);
    if (!r.ok) return setMsg({ ok: false, text: r.data.error ?? "Nie udało się." });
    setMsg({ ok: true, text: done });
    if (reload) setTimeout(() => location.reload(), 600);
  }
  const live = ["CONFIRMED", "PAID", "PENDING"].includes(b.status);
  const done = ["COMPLETED", "NO_SHOW"].includes(b.status);
  return (
    <section className="sec">
      <div className="acts">
        {live && b.status !== "PENDING" && <button className="btn" disabled={busy} onClick={() => go({ status: "COMPLETED", group: b.group > 1 }, "Przyjęty. Zaprowadź klienta na miejsce.")}>Przyszedł ✓</button>}
        {live && past && b.status !== "PENDING" && <button className="btn ghost" disabled={busy} onClick={() => go({ status: "NO_SHOW", group: b.group > 1 }, "Oznaczono: nie przyszedł.")}>Nie przyszedł</button>}
        {done && <button className="btn ghost" disabled={busy} onClick={() => go({ status: "CONFIRMED", group: b.group > 1 }, "Cofnięte.")}>Cofnij obecność</button>}
        {!b.paid && b.toPay > 0 && b.status !== "CANCELLED" && <button className="btn ghost" onClick={() => setOpen(open === "pay" ? "" : "pay")}>Zapłacone na miejscu</button>}
        {b.onsite && <button className="btn ghost" disabled={busy} onClick={() => go({ action: "unpay" }, "Cofnięto zapłatę.")}>Cofnij zapłatę</button>}
        {b.status !== "CANCELLED" && <button className="btn ghost" onClick={() => setOpen(open === "price" ? "" : "price")}>Zmień cenę</button>}
        {live && <button className="btn ghost" onClick={() => setOpen(open === "move" ? "" : "move")}>Zmień termin</button>}
        {b.pending && <button className="btn ghost" disabled={busy} onClick={() => go({ action: "paylink" }, "Wysłano link do zapłaty SMS-em i mailem.", false)}>Wyślij link do zapłaty</button>}
        {canInvoice && !b.hasInvoice && b.status !== "CANCELLED" && <button className="btn ghost" onClick={() => setOpen(open === "invoice" ? "" : "invoice")}>Faktura</button>}
        {live && <button className="btn danger" onClick={() => setOpen(open === "cancel" ? "" : "cancel")}>Odwołaj</button>}
        {b.status === "CANCELLED" && <button className="btn ghost" disabled={busy} onClick={() => go({ status: "CONFIRMED", group: b.group > 1 }, "Przywrócono.")}>Przywróć</button>}
      </div>

      {open === "pay" && (
        <div className="box fade" style={{ marginTop: 14 }}>
          <p style={{ margin: "0 0 10px" }}>Klient zapłacił <strong>{zl(b.toPay)}</strong>. Jak?</p>
          <div className="acts">{[["CASH", "Gotówka"], ["CARD", "Karta"], ["BLIK", "BLIK"], ["TRANSFER", "Przelew"]].map(([k, l]) => <button key={k} className="btn small" disabled={busy} onClick={() => go({ action: "pay", method: k }, `Zapisano: ${l.toLowerCase()}.`)}>{l}</button>)}</div>
        </div>
      )}
      {open === "price" && (
        <div className="box fade" style={{ marginTop: 14, display: "grid", gap: 10, maxWidth: 520 }}>
          <label className="field" style={{ margin: 0 }}><span>Nowa cena (zł)</span><input className="input" inputMode="decimal" value={price.value} onChange={(e) => setPrice({ ...price, value: e.target.value })} /><small>Teraz: {zl(b.toPay)}. Różnica rozliczy się na miejscu{b.paidOnline ? " (opłacone online: dopłata albo oddanie różnicy)" : ""}.</small></label>
          <label className="field" style={{ margin: 0 }}><span>Powód</span><input className="input" placeholder="np. dłuższa jazda, stały klient, usterka" value={price.note} onChange={(e) => setPrice({ ...price, note: e.target.value })} /></label>
          <div><button className="btn small" disabled={busy || price.note.trim().length < 2} onClick={() => go({ action: "price", price: Math.round(Number(price.value.replace(",", ".")) * 100), note: price.note }, "Cena zmieniona.")}>Zapisz cenę</button></div>
        </div>
      )}
      {open === "move" && (
        <div className="box fade" style={{ marginTop: 14, display: "grid", gap: 10, maxWidth: 520 }}>
          <label className="field" style={{ margin: 0 }}><span>Nowy termin</span><input className="input" type="datetime-local" step={300} value={move.at} onChange={(e) => setMove({ ...move, at: e.target.value })} /></label>
          {b.group <= 1 && resources.length > 1 && <label className="field" style={{ margin: 0 }}><span>{label}</span><select className="input" value={move.resourceId} onChange={(e) => setMove({ ...move, resourceId: e.target.value })}>{resources.map((r) => <option key={r.id} value={r.id}>{r.name}</option>)}</select></label>}
          {b.group > 1 && <p className="mute" style={{ margin: 0 }}>Przeniesie się cała grupa ({b.group} stanowisk).</p>}
          <div><button className="btn small" disabled={busy || !move.at} onClick={() => go({ action: "move", start: toIso(move.at, tz), resourceId: move.resourceId }, "Termin zmieniony. Klient dostał SMS i mail.")}>Przenieś i powiadom</button></div>
        </div>
      )}
      {open === "invoice" && (
        <div className="box fade" style={{ marginTop: 14, display: "grid", gap: 10, maxWidth: 620 }}>
          <div className="grid2">
            <label className="field" style={{ margin: 0 }}><span>NIP</span><input className="input" value={buyer.nip} onChange={(e) => setBuyer({ ...buyer, nip: e.target.value })} /></label>
            <label className="field" style={{ margin: 0 }}><span>Firma</span><input className="input" value={buyer.company} onChange={(e) => setBuyer({ ...buyer, company: e.target.value })} /></label>
            <label className="field" style={{ margin: 0 }}><span>Ulica i numer</span><input className="input" value={buyer.street} onChange={(e) => setBuyer({ ...buyer, street: e.target.value })} /></label>
            <label className="field" style={{ margin: 0 }}><span>Kod i miasto</span><span style={{ display: "flex", gap: 6 }}><input className="input" style={{ width: 110 }} placeholder="00-000" value={buyer.postCode} onChange={(e) => setBuyer({ ...buyer, postCode: e.target.value })} /><input className="input" value={buyer.city} onChange={(e) => setBuyer({ ...buyer, city: e.target.value })} /></span></label>
          </div>
          <label className="field" style={{ margin: 0 }}><span>E-mail do wysyłki (opcjonalnie)</span><input className="input" type="email" value={buyer.email} onChange={(e) => setBuyer({ ...buyer, email: e.target.value })} /></label>
          <div><button className="btn small" disabled={busy} onClick={() => go({ action: "invoice", buyer }, "Faktura wystawiona i wysłana.")}>Wystaw fakturę</button></div>
        </div>
      )}
      {open === "cancel" && (
        <div className="box fade" style={{ marginTop: 14, display: "grid", gap: 10, maxWidth: 520 }}>
          {b.group > 1 && <p style={{ margin: 0 }}>Odwoła się cała grupa ({b.group} stanowisk).</p>}
          {b.paidOnline && canRefund && <label className="toggle"><input type="checkbox" checked={refund} onChange={(e) => setRefund(e.target.checked)} /> Zwróć pieniądze ({zl(b.price)}{b.group > 1 ? " za to stanowisko, reszta grupy też" : ""})</label>}
          <div className="acts"><button className="btn danger small" disabled={busy} onClick={() => go({ status: "CANCELLED", group: b.group > 1, ...(b.paidOnline && canRefund && refund ? { refund: b.price } : {}) }, "Odwołano. Klient dostał SMS. Termin jest znowu wolny.")}>Odwołaj i powiadom</button><button className="btn ghost small" onClick={() => setOpen("")}>Nie</button></div>
        </div>
      )}
      {msg && <p className={msg.ok ? "ok-msg" : "err"} style={{ marginTop: 12 }}>{msg.text}</p>}

      <div style={{ marginTop: 24, maxWidth: 620 }}>
        <label className="field"><span>Notatka do rezerwacji</span><textarea className="input" rows={2} style={{ paddingTop: 12 }} value={note} onChange={(e) => setNote(e.target.value)} onBlur={() => note !== b.note && go({ action: "note", note }, "Notatka zapisana.", false)} /></label>
      </div>
    </section>
  );
}
