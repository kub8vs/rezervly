"use client";

import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useEffect, useRef, useState, type ReactNode } from "react";
import { Logo } from "@/components/Logo";
import { addDays, cap, fmtDay } from "@/lib/time";
import { Icon } from "./icons";
import { DAY_VIEWS, isOn, titleFor, type NavItem } from "./nav";
import { SearchBox } from "./SearchBox";
import { SidePanel, type PanelSetup } from "./SidePanel";
import { openNew, useUrlParams, refresh } from "./url";

type Props = { nav: NavItem[]; business: string; person: string; role: string; today: string; cases: number; collapsed: boolean; canBook: boolean; canSearch: boolean; setup: PanelSetup | null; top?: ReactNode; children: ReactNode };

export function Shell({ nav, business, person, role, today, cases, collapsed, canBook, canSearch, setup, top, children }: Props) {
  const path = usePathname();
  const params = useUrlParams();
  const router = useRouter();
  const [small, setSmall] = useState(collapsed);
  const [tip, setTip] = useState<{ text: string; y: number } | null>(null);
  const [find, setFind] = useState(false);
  const menu = useRef<HTMLDialogElement>(null);
  const tabs = useRef<HTMLElement>(null);
  const { title, back } = titleFor(path, nav);
  const item = nav.find((n) => n.tabs.some((x) => isOn(path, x.href)));
  const dayView = DAY_VIEWS.includes(path);
  const raw = params.get("dzien") ?? "";
  const day = /^\d{4}-\d{2}-\d{2}$/.test(raw) ? raw : today;

  useEffect(() => { menu.current?.close(); setFind(false); setTip(null); }, [path]);
  // wybrana zakładka nie może być schowana za krawędzią telefonu
  useEffect(() => { tabs.current?.querySelector(".on")?.scrollIntoView({ block: "nearest", inline: "center" }); }, [path]);
  // Recepcja ma otwarty panel cały dzień: nowe rezerwacje ze strony pojawiają się same, bez odświeżania.
  const live = path === "/panel" || path === "/panel/kalendarz";
  useEffect(() => {
    if (!live) return;
    const go = () => { if (document.visibilityState === "visible") refresh(router); };
    const t = setInterval(go, 60_000);
    document.addEventListener("visibilitychange", go);
    return () => { clearInterval(t); document.removeEventListener("visibilitychange", go); };
  }, [live, router]);

  function toggle() {
    const v = !small;
    setSmall(v); setTip(null);
    document.cookie = `rz_menu=${v ? "waskie" : "szerokie"};path=/panel;max-age=31536000;samesite=lax`;
  }
  const items = (list: NavItem[], tips: boolean) => list.map((n) => {
    const on = n === item;
    const show = (e: { currentTarget: HTMLElement }) => tips && setTip({ text: n.label, y: e.currentTarget.getBoundingClientRect().top + e.currentTarget.offsetHeight / 2 });
    return (
      <Link key={n.key} href={n.tabs[0].href} className={`pn-item${on ? " on" : ""}${n.line ? " line" : ""}`} aria-current={on ? "page" : undefined} onClick={() => menu.current?.close()}
        onMouseEnter={show} onMouseLeave={() => setTip(null)} onFocus={(e) => e.currentTarget.matches(":focus-visible") && show(e)} onBlur={() => setTip(null)}>
        <Icon name={n.icon} /><span className="pn-label">{n.label}</span>
        {n.key === "sprawy" && cases > 0 && <span className="pn-count" aria-label={`${cases} do załatwienia`}>{cases}</span>}
      </Link>
    );
  });
  const account = (tips: boolean) => (
    <div className="pn-account">
      <div className="pn-who pn-label"><strong>{person}</strong><span>{role}</span></div>
      <form action="/api/auth/wyloguj" method="post">
        <button className="pn-icon" aria-label="Wyloguj" title="Wyloguj" onMouseEnter={(e) => tips && setTip({ text: "Wyloguj", y: e.currentTarget.getBoundingClientRect().top + 22 })} onMouseLeave={() => setTip(null)}><Icon name="out" /></button>
      </form>
    </div>
  );
  const dayHref = (d: string) => { const p = new URLSearchParams(); if (d !== today) p.set("dzien", d); for (const k of ["widok", "stan"]) { const v = params.get(k); if (v) p.set(k, v); } const q = p.toString(); return path + (q ? `?${q}` : ""); };
  const noon = new Date(day + "T12:00:00Z");

  return (
    <div className="pn" data-small={small ? "" : undefined}>
      <a className="pn-skip" href="#tresc">Przejdź do treści</a>
      {top}
      <aside className="pn-side" aria-label="Menu panelu">
        <div className="pn-brand">
          <span className="pn-label"><Logo href="/panel" /><small>{business}</small></span>
          <button className="pn-icon" onClick={toggle} aria-expanded={!small} aria-label={small ? "Rozwiń menu" : "Zwiń menu"} title={small ? "Rozwiń menu" : "Zwiń menu"}><Icon name="panel" /></button>
        </div>
        <nav className="pn-nav" onScroll={() => setTip(null)}>{items(nav.filter((n) => !n.bottom), small)}<span className="pn-gap" />{items(nav.filter((n) => n.bottom), small)}</nav>
        {account(small)}
      </aside>
      {small && tip && <span className="pn-tip" style={{ top: tip.y }} role="tooltip">{tip.text}</span>}

      <dialog ref={menu} className="pn-menu" aria-label="Menu panelu" onClick={(e) => e.target === e.currentTarget && menu.current?.close()}>
        <div className="pn-menu-in">
          <div className="pn-brand"><span><Logo href="/panel" /><small>{business}</small></span><button className="pn-icon" onClick={() => menu.current?.close()} aria-label="Zamknij menu"><Icon name="close" /></button></div>
          <nav className="pn-nav">{items(nav.filter((n) => !n.bottom), false)}<span className="pn-gap" />{items(nav.filter((n) => n.bottom), false)}</nav>
          {account(false)}
        </div>
      </dialog>

      <div className="pn-work" id="pn-work">
        <header className="pn-top">
          <button className="pn-icon pn-burger" onClick={() => menu.current?.showModal()} aria-label="Otwórz menu"><Icon name="menu" />{cases > 0 && <i className="pn-dot" />}</button>
          <div className="pn-title">
            {back && <Link className="pn-back" href={back.href} aria-label={`Wróć: ${back.label}`}><Icon name="left" /></Link>}
            <h1>{title}</h1>
          </div>
          {dayView && (
            <div className="pn-day" role="group" aria-label="Wybór dnia">
              <Link className="pn-icon" href={dayHref(addDays(day, -1))} aria-label="Poprzedni dzień" scroll={false}><Icon name="left" /></Link>
              <label className="pn-date">
                <span>{cap(fmtDay(noon, "UTC", { weekday: "short", day: "numeric", month: "long" }))}</span>
                <input type="date" value={day} aria-label="Wybierz dzień" onChange={(e) => e.target.value && router.push(dayHref(e.target.value), { scroll: false })} onClick={(e) => { try { e.currentTarget.showPicker(); } catch { /* przeglądarka otworzy sama */ } }} />
              </label>
              <Link className="pn-icon" href={dayHref(addDays(day, 1))} aria-label="Następny dzień" scroll={false}><Icon name="right" /></Link>
              {day !== today && <Link className="btn ghost small" href={dayHref(today)} scroll={false}>Dziś</Link>}
            </div>
          )}
          <span className="pn-fill" />
          {canSearch && <SearchBox open={find} onClose={() => setFind(false)} />}
          {canSearch && <button className="pn-icon pn-find" onClick={() => setFind(!find)} aria-label="Szukaj rezerwacji" aria-expanded={find}><Icon name="search" /></button>}
          {canBook && <button className="btn small pn-add" data-open="nowa" onClick={() => openNew()}><Icon name="plus" size={18} /><span><span className="pn-long">Dodaj rezerwację</span><span className="pn-short">Dodaj</span></span></button>}
        </header>
        {item && item.tabs.length > 1 && (
          <nav ref={tabs} className="pn-tabs" aria-label={item.label}>{item.tabs.map((t) => <Link key={t.href} href={t.href} className={isOn(path, t.href) ? "on" : ""} aria-current={isOn(path, t.href) ? "page" : undefined}>{t.label}</Link>)}</nav>
        )}
        <main className={`pn-main${path === "/panel/kalendarz" ? " fill" : ""}`} id="tresc" tabIndex={-1}>{children}</main>
      </div>
      {setup && <SidePanel setup={setup} today={today} />}
    </div>
  );
}
