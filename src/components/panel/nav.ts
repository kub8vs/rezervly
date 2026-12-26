import { can } from "@/lib/roles";
import type { IconName } from "./icons";

export type Tab = { href: string; label: string };
export type NavItem = { key: string; label: string; icon: IconName; tabs: Tab[]; bottom?: boolean; line?: boolean };

/** Menu panelu: kilka stałych miejsc, w każdym zakładki. Rola widzi tylko to, do czego ma dostęp (strony i API sprawdzają to same). */
export function navFor(role: string): NavItem[] {
  const t = (ok: boolean, href: string, label: string) => (ok ? [{ href, label }] : []);
  const c = (a: Parameters<typeof can>[1]) => can(role, a);
  const all: NavItem[] = [
    { key: "dzis", label: role === "STAFF" ? "Mój grafik" : "Dzisiaj", icon: "today", tabs: t(c("today"), "/panel", "Dzisiaj") },
    { key: "kalendarz", label: "Kalendarz", icon: "calendar", tabs: t(c("bookings"), "/panel/kalendarz", "Kalendarz") },
    { key: "rezerwacje", label: "Rezerwacje", icon: "list", tabs: t(c("bookings"), "/panel/rezerwacje", "Rezerwacje") },
    { key: "klienci", label: "Klienci", icon: "people", tabs: t(c("customers"), "/panel/klienci", "Klienci") },
    { key: "sprzedaz", label: "Sprzedaż i bony", icon: "tag", line: true, tabs: [...t(c("sales"), "/panel/sprzedaz", "Sprzedaż na miejscu"), ...t(c("vouchers"), "/panel/bony", "Bony"), ...t(c("codes"), "/panel/kody", "Kody rabatowe")] },
    { key: "finanse", label: "Finanse", icon: "chart", tabs: [...t(c("finance"), "/panel/finanse", "Wpływy"), ...t(c("finance"), "/panel/rozliczenia", "Rozliczenia"), ...t(c("finance"), "/panel/faktury", "Faktury"), ...t(c("reports"), "/panel/raporty", "Raport Excel")] },
    { key: "sprawy", label: "Sprawy", icon: "flag", tabs: t(c("cases"), "/panel/sprawy", "Sprawy") },
    { key: "ustawienia", label: c("settings") ? "Ustawienia" : "Blokady i serwis", icon: "settings", bottom: true, tabs: [...t(c("settings"), "/panel/ustawienia", "Firma i usługi"), ...t(c("blocks"), "/panel/blokady", "Blokady i serwis"), ...t(c("team"), "/panel/zespol", "Zespół"), ...t(c("settings"), "/panel/podlacz", "Podłączenie strony"), ...t(c("history"), "/panel/historia", "Historia zmian")] },
    { key: "pomoc", label: "Pomoc", icon: "help", bottom: true, tabs: [{ href: "/panel/pomoc", label: "Pomoc" }] },
  ];
  return all.filter((x) => x.tabs.length > 0);
}

export const isOn = (path: string, href: string) => (href === "/panel" ? path === "/panel" : path === href || path.startsWith(href + "/"));

/** Tytuł widoku na górnym pasku. */
export function titleFor(path: string, nav: NavItem[]): { title: string; back?: Tab } {
  if (path.startsWith("/panel/klienci/")) return { title: "Karta klienta", back: { href: "/panel/klienci", label: "Klienci" } };
  if (path.startsWith("/panel/rozliczenia/")) return { title: "Rozliczenie", back: { href: "/panel/rozliczenia", label: "Rozliczenia" } };
  if (path === "/panel/wydruk") return { title: "Wydruk dnia", back: { href: "/panel/kalendarz", label: "Kalendarz" } };
  if (path.startsWith("/panel/start")) return { title: "Pierwsze ustawienia" };
  const item = nav.find((n) => n.tabs.some((x) => isOn(path, x.href)));
  const tab = item?.tabs.find((x) => isOn(path, x.href));
  return { title: item && item.tabs.length === 1 ? item.label : tab?.label ?? "Panel" };
}

/** Widoki, na których górny pasek zmienia dzień. */
export const DAY_VIEWS = ["/panel", "/panel/kalendarz", "/panel/wydruk"];
