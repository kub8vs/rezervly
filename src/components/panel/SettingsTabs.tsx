"use client";

import { Children, useEffect, useState, type ReactNode } from "react";

/** Ustawienia po jednej części naraz. Adres z #nazwą otwiera właściwą; wpisane zmiany nie giną przy przełączaniu. */
export function SettingsTabs({ items, children }: { items: { id: string; label: string }[]; children: ReactNode }) {
  const [on, setOn] = useState(items[0].id);
  useEffect(() => {
    const read = () => { const h = location.hash.slice(1); if (items.some((x) => x.id === h)) setOn(h); };
    read(); addEventListener("hashchange", read);
    return () => removeEventListener("hashchange", read);
  }, [items]);
  return (
    <div className="st">
      <nav className="st-nav" aria-label="Części ustawień">{items.map((x) => <button key={x.id} className={x.id === on ? "on" : ""} aria-current={x.id === on ? "true" : undefined} onClick={() => { setOn(x.id); history.replaceState(null, "", `#${x.id}`); }}>{x.label}</button>)}</nav>
      <div className="st-body">{Children.toArray(children).map((c, i) => <div key={items[i].id} hidden={items[i].id !== on}>{c}</div>)}</div>
    </div>
  );
}
