// Role w panelu. Każdy widzi tylko to, czego potrzebuje (zasada z 2Real: recepcja nie widzi finansów).
export type Role = "OWNER" | "RECEPTION" | "STAFF" | "ACCOUNTING";
export const ROLES: Role[] = ["OWNER", "RECEPTION", "STAFF", "ACCOUNTING"];
export const ROLE_LABEL: Record<Role, string> = { OWNER: "Szef", RECEPTION: "Recepcja", STAFF: "Pracownik", ACCOUNTING: "Księgowość" };
export const ROLE_HINT: Record<Role, string> = {
  OWNER: "Wszystko, także ustawienia, raporty i zespół.",
  RECEPTION: "Kalendarz, rezerwacje, klienci, bony, sprzedaż i blokady. Bez finansów i ustawień.",
  STAFF: "Tylko swój grafik na dziś i kolejne dni.",
  ACCOUNTING: "Finanse, rozliczenia, faktury i raporty Excel.",
};

const ACCESS = {
  today: ["OWNER", "RECEPTION", "STAFF"],
  bookings: ["OWNER", "RECEPTION"],
  book: ["OWNER", "RECEPTION"], // dodawanie, odwoływanie, obecność
  customers: ["OWNER", "RECEPTION"],
  vouchers: ["OWNER", "RECEPTION"],
  blocks: ["OWNER", "RECEPTION"],
  codes: ["OWNER"],
  sales: ["OWNER", "RECEPTION"], // sprzedaż na miejscu
  finance: ["OWNER", "ACCOUNTING"], // finanse, statystyki, rozliczenia, faktury
  history: ["OWNER"],
  reports: ["OWNER", "ACCOUNTING"],
  refunds: ["OWNER"],
  cases: ["OWNER", "RECEPTION", "ACCOUNTING"], // sprawy pieniężne: podgląd; zamknięcie zwrotu gotówki: szef i recepcja
  cashOut: ["OWNER", "RECEPTION"],
  settings: ["OWNER"],
  team: ["OWNER"],
} as const satisfies Record<string, readonly Role[]>;

export type Area = keyof typeof ACCESS;
export const can = (role: string, area: Area) => (ACCESS[area] as readonly string[]).includes(role);
export const homeFor = (role: string) => (role === "ACCOUNTING" ? "/panel/finanse" : "/panel");
