"use client";

import type { CSSProperties, ReactNode } from "react";
import { openBooking, usePanelUrl } from "./url";

/** Link do rezerwacji: zwykły klik otwiera prawy panel, środkowy przycisk albo Ctrl otwiera pełny adres w nowej karcie. */
export function OpenBooking({ id, ids, action, className = "", style, title, label, children }: { id: string; ids?: string[]; action?: string; className?: string; style?: CSSProperties; title?: string; label?: string; children: ReactNode }) {
  const u = usePanelUrl();
  const on = !!u.id && (u.id === id || !!ids?.includes(u.id));
  return (
    <a
      href={`/panel/rezerwacje/${id}`} data-open={action ? `${id}:${action}` : id} className={`${className}${on ? " is-on" : ""}`} aria-current={on ? "true" : undefined} style={style} title={title} aria-label={label}
      onClick={(e) => { if (e.metaKey || e.ctrlKey || e.shiftKey || e.button) return; e.preventDefault(); openBooking(id, action); }}
    >{children}</a>
  );
}
