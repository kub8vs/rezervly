"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useRef } from "react";

type L = { href: string; label: string };

export function PanelNav({ links, more = [] }: { links: L[]; more?: L[] }) {
  const path = usePathname();
  const ref = useRef<HTMLDetailsElement>(null);
  const on = (h: string) => (h === "/panel" ? path === "/panel" : path.startsWith(h));
  useEffect(() => { if (ref.current) ref.current.open = false; }, [path]);
  return (
    <nav className="ph-nav">
      {links.map((l) => (
        <Link key={l.href} href={l.href} className={on(l.href) ? "on" : ""}>{l.label}</Link>
      ))}
      {more.length > 0 && (
        <details className="ph-more" ref={ref}>
          <summary className={more.some((l) => on(l.href)) ? "on" : ""}>Więcej ▾</summary>
          <div className="ph-menu">
            {more.map((l) => <Link key={l.href} href={l.href} className={on(l.href) ? "on" : ""}>{l.label}</Link>)}
          </div>
        </details>
      )}
    </nav>
  );
}
