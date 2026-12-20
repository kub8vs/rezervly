"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";

export function PanelNav({ links }: { links: { href: string; label: string }[] }) {
  const path = usePathname();
  const on = (h: string) => (h === "/panel" ? path === "/panel" : path.startsWith(h));
  return (
    <nav className="ph-nav">
      {links.map((l) => (
        <Link key={l.href} href={l.href} className={on(l.href) ? "on" : ""}>{l.label}</Link>
      ))}
    </nav>
  );
}
