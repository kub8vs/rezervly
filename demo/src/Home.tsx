import { useEffect, useMemo, useState } from "react";
import { api, fmtDay, fmtTime, price, useApp, zl, type Slot } from "./api";
import { savePick } from "./Booking";
import { Car, machine, Track } from "./cars";
import { FAQ } from "./content";
import { Plan } from "./Plan";

export function PriceTable() {
  const { cfg, t } = useApp();
  if (!cfg) return null;
  const promo = cfg.promos[0];
  return (
    <>
      <div className="scroll"><table>
        <thead><tr><th scope="col">{t("Gokart", "Kart")}</th>{cfg.services.map((s) => <th scope="col" key={s.id}>{s.durationMin} min</th>)}</tr></thead>
        <tbody>{cfg.resources.map((r) => <tr key={r.id}><th scope="row">{r.name}</th>{cfg.services.map((s) => <td key={s.id}>{zl(price(r, s))}</td>)}</tr>)}</tbody>
      </table></div>
      <div className="deals">
        {cfg.groupRules.map((g) => <p key={g.minResources}><b>−{g.percent}%</b>{g.minResources >= cfg.resources.length ? t("cały tor, telefonicznie", "whole track, by phone") : t(`od ${g.minResources} gokartów w jednej rezerwacji`, `${g.minResources}+ karts in one booking`)}</p>)}
        {promo && <p><b>−{promo.percent}%</b>{promo.label}</p>}
      </div>
      <p className="hint">{t("Ceny z VAT, za jeden gokart, z kaskiem. Rabaty naliczają się same i liczy się większy.", "Prices include VAT, per kart, helmet included. Discounts apply automatically; the bigger one counts.")}</p>
    </>
  );
}

export function Hours() {
  const { cfg, t } = useApp();
  if (!cfg) return null;
  const N = [t("nd.", "Sun"), t("pon.", "Mon"), t("wt.", "Tue"), t("śr.", "Wed"), t("czw.", "Thu"), t("pt.", "Fri"), t("sob.", "Sat")];
  const txt = (d: number) => (cfg.hours[d] ? `${cfg.hours[d]!.open}–${cfg.hours[d]!.close}` : t("zamknięte", "closed"));
  const rows: { from: number; to: number; v: string }[] = [];
  for (const d of [1, 2, 3, 4, 5, 6, 0]) { const l = rows[rows.length - 1]; if (l && l.v === txt(d)) l.to = d; else rows.push({ from: d, to: d, v: txt(d) }); }
  return <dl className="hours">{rows.map((r) => <div key={r.from}><dt>{r.from === r.to ? N[r.from] : `${N[r.from]}–${N[r.to]}`}</dt><dd>{r.v}</dd></div>)}</dl>;
}

export function Home() {
  const { cfg, failed, t, lang, go } = useApp();
  const [sel, setSel] = useState<string[]>([]);
  const [show, setShow] = useState("");
  const [near, setNear] = useState<{ date: string; slots: Slot[] } | null>(null);
  const svc = cfg?.services.find((s) => s.durationMin === 20) ?? cfg?.services[0];
  // najbliższy dzień, w którym coś jeszcze jest wolne
  useEffect(() => {
    if (!cfg || !svc) return;
    let live = true;
    (async () => {
      for (const d of cfg.days.filter((x) => x.open).slice(0, 4)) {
        const slots = await api.slots(svc.id, d.date).catch(() => []);
        if (slots.length) return void (live && setNear({ date: d.date, slots }));
      }
    })();
    return () => { live = false; };
  }, [cfg, svc]);
  const first = useMemo(() => Object.fromEntries((cfg?.resources ?? []).map((r) => [r.id, near?.slots.find((s) => s.free.includes(r.id))?.start])), [cfg, near]);
  const today = !!cfg && near?.date === cfg.days[0]?.date;
  const minutes = cfg?.services.length ? Math.min(...cfg.services.map((s) => s.durationMin)) : 15;
  const cheapest = cfg ? Math.min(...cfg.resources.flatMap((r) => cfg.services.map((s) => price(r, s)))) : 0;
  const classes = (cfg?.resources ?? []).filter((r, i, a) => a.findIndex((x) => machine(x.name).kind === machine(r.name).kind) === i);
  const cur = classes.find((r) => r.id === show) ?? classes.find((r) => machine(r.name).kind === "sport") ?? classes[0];
  const book = (rigs: string[]) => { savePick({ rigs, svc: svc?.id, date: near?.date }); go("/rezerwacja"); };

  return (
    <main>
      <section className="hero">
        <div className="hero-txt">
          <h1>{t("Osiem gokartów. Wybierz swój.", "Eight karts. Pick yours.")}</h1>
          <p>{t("Halowy tor w Warszawie, otwarty cały rok. Kliknij gokart w alei serwisowej, a godzinę wybierzesz za chwilę.", "An indoor track in Warsaw, open all year. Tap a kart in the pit lane, then choose your time.")}</p>
        </div>
        {cfg ? <Plan rigs={cfg.resources} selected={sel} onToggle={(id) => setSel((c) => (c.includes(id) ? c.filter((x) => x !== id) : [...c, id]))} free={null}
          line={(r) => (first[r.id] ? `${today ? t("dziś", "today") : fmtDay(near!.date, lang, { weekday: "short" })} ${fmtTime(first[r.id]!)}` : near ? t("inny dzień", "another day") : "…")} />
          : <div className="plan empty">{failed && <p>{t("Gokarty chwilowo się nie wczytały. Odśwież stronę.", "The pit lane didn't load. Please refresh.")}</p>}</div>}
        <div className="hero-bar">
          <p>{sel.length ? cfg!.resources.filter((r) => sel.includes(r.id)).map((r) => r.name).join(" + ") : t("Pod każdym gokartem jest najbliższa wolna godzina.", "Each kart shows its next free time.")}</p>
          <button className="btn alt" onClick={() => book(sel)}>{sel.length ? t("Wybierz godzinę", "Choose a time") : t("Zarezerwuj jazdę", "Book a drive")}</button>
        </div>
      </section>

      <section className="band" id="gokarty">
        <h2>{t("Czym pojedziesz", "What you'll drive")}</h2>
        {cfg && cur && svc && (() => {
          const m = machine(cur.name);
          return (
            <div className="garage">
              <div className="names" role="tablist" aria-label={t("Klasy gokartów", "Kart classes")}>
                {classes.map((r) => <button key={r.id} role="tab" aria-selected={r.id === cur.id} onClick={() => setShow(r.id)}><span>{machine(r.name).cls}</span><em>{machine(r.name).tag[lang === "pl" ? 0 : 1]}</em></button>)}
              </div>
              <div className="stage" role="tabpanel">
                <div className="side" key={cur.id}><span className="big-no" aria-hidden="true">{m.no}</span><Car name={cur.name} /></div>
                <div className="spec">
                  <p>{lang === "pl" ? m.pl : m.en}</p>
                  <ul>{m.facts.map((f) => <li key={f[0]}>{f[lang === "pl" ? 0 : 1]}</li>)}</ul>
                  <p className="from">{t("od", "from")} <b>{zl(Math.min(...cfg.services.map((s) => price(cur, s))))}</b> {t(`za ${minutes} min`, `for ${minutes} min`)}</p>
                  <button className="btn" onClick={() => book([cur.id])}>{t("Rezerwuję", "Book")} {m.cls}</button>
                </div>
              </div>
            </div>
          );
        })()}
      </section>

      <section className="band steps-band">
        <h2>{t("Od kliknięcia do pierwszego okrążenia", "From click to first lap")}</h2>
        <div className="lap-row">
          <Track label={t("Nitka toru z lotu ptaka", "The track from above")} />
          <dl>{([["420 m", "jedno okrążenie", "one lap"], ["9", "zakrętów, w tym szykana", "corners, one chicane"], ["31,8 s", "rekord toru w klasie Sport", "track record, Sport class"]] as const).map((x) => <div key={x[0]}><dt>{x[0]}</dt><dd>{t(x[1], x[2])}</dd></div>)}</dl>
        </div>
        <ol className="steps">
          {([["Wybierz czas", "Pick a duration", "Od 10 do 60 minut, start co kwadrans.", "10 to 60 minutes, starting every quarter."],
            ["Zaznacz gokarty", "Select karts", "Widać, które są wolne. Od trzech jest taniej.", "You see which are free. Three or more cost less."],
            ["Zapłać albo nie", "Pay now or later", "BLIK-iem od razu lub na miejscu. Termin czeka 10 minut.", "BLIK right away or at the track. We hold the slot for 10 minutes."],
            ["Podaj kod", "Show your code", "Każdy gokart ma swój kod. Na recepcji to wystarczy.", "Each kart has its own code. That's all we need at reception."]] as const).map((s) => <li key={s[0]}><b>{t(s[0], s[1])}</b><p>{t(s[2], s[3])}</p></li>)}
        </ol>
      </section>

      <section className="band" id="cennik">
        <h2>{cheapest ? t(`Jazda od ${zl(cheapest)}`, `Drives from ${zl(cheapest)}`) : t("Cennik", "Prices")}</h2>
        <PriceTable />
      </section>

      <section className="two-up">
        <div className="gift"><h2>{t("Bon na jazdę", "Gift voucher")}</h2><p>{t("Na dowolną kwotę albo na wybrany czas. Kod jest od razu, do wydrukowania w domu.", "For any amount or a set drive time. The code is instant and ready to print.")}</p><a className="btn" href="/bony">{t("Kup bon", "Buy a voucher")}</a></div>
        <div className="crew"><h2>{t("Cały tor dla ekipy", "The whole track for your crew")}</h2><p>{t("Urodziny, kawalerski, integracja. Osiem gokartów, kwalifikacje, wyścig i podium. My pilnujemy czasów i flag.", "Birthdays, stag nights, team events. Eight karts, qualifying, a race and a podium. We handle timing and flags.")}</p><a className="btn alt" href={`tel:${cfg?.business.phone?.replace(/\s/g, "") ?? ""}`}>{t("Zadzwoń", "Call")} {cfg?.business.phone}</a></div>
      </section>

      <section className="band faq-band">
        <div><h2>{t("Zanim przyjedziesz", "Before you come")}</h2>
          {FAQ.filter((_, i) => [0, 1, 3, 5, 9].includes(i)).map((f) => <details key={f.q[0]}><summary>{t(...f.q)}</summary><p>{t(...f.a)}</p></details>)}
          <a className="text" href="/pytania">{t("Wszystkie pytania", "All questions")}</a></div>
        <div><h2>{t("Kiedy i gdzie", "When and where")}</h2><Hours /><address>{cfg?.business.address}<br />{cfg?.business.phone}</address></div>
      </section>
    </main>
  );
}
