import { zl } from "@/lib/time";

// Jedno miejsce, w którym panel zamienia dane rezerwacji na słowa. Tekst zawsze stoi obok koloru.
export type Tone = "ok" | "warn" | "bad" | "sky" | "mute";
export type Tag = { text: string; tone: Tone };

/** Rezerwacja w postaci, którą można przekazać do przeglądarki. */
export type Visit = {
  id: string; code: string; groupId: string | null; resourceId: string; resource: string; service: string;
  start: string; end: string; blockEnd: string; name: string; phone: string; note: string | null;
  status: string; source: string; price: number; priceAdjust: number; paid: boolean; arrived: boolean; refund: number;
};

type Row = { id: string; code: string; groupId: string | null; resourceId: string; start: Date; end: Date; blockEnd: Date; name: string; phone: string; note: string | null; status: string; source: string; price: number; priceAdjust: number; paidAt: Date | null; checkedInAt: Date | null; refundAmount: number; service: { name: string }; resource: { name: string } };
export const toVisit = (x: Row): Visit => ({
  id: x.id, code: x.code, groupId: x.groupId, resourceId: x.resourceId, resource: x.resource.name, service: x.service.name,
  start: x.start.toISOString(), end: x.end.toISOString(), blockEnd: x.blockEnd.toISOString(), name: x.name, phone: x.phone, note: x.note,
  status: x.status, source: x.source, price: x.price, priceAdjust: x.priceAdjust, paid: !!x.paidAt, arrived: !!x.checkedInAt || x.status === "COMPLETED", refund: x.refundAmount,
});

export const LIVE = ["PENDING", "CONFIRMED", "PAID"];
export const gone = (s: string) => s === "CANCELLED" || s === "EXPIRED";

/** Ile zostało do zapłaty na miejscu (0, gdy opłacone, odwołane albo czeka na bramkę). */
export const due = (x: Pick<Visit, "status" | "paid" | "price" | "priceAdjust">) => (x.paid || gone(x.status) || x.status === "PENDING" || x.status === "NO_SHOW" ? 0 : Math.max(0, x.price + x.priceAdjust));

export function visitTag(x: Pick<Visit, "status" | "arrived" | "start" | "end">, now: number): Tag {
  if (x.status === "CANCELLED") return { text: "Odwołana", tone: "mute" };
  if (x.status === "EXPIRED") return { text: "Wygasła", tone: "mute" };
  if (x.status === "NO_SHOW") return { text: "Nie przyszedł", tone: "bad" };
  if (x.arrived) return Date.parse(x.end) > now ? { text: "Na miejscu", tone: "ok" } : { text: "Po wizycie", tone: "ok" };
  if (x.status === "PENDING") return { text: "Niepotwierdzona", tone: "warn" };
  if (Date.parse(x.start) <= now) return { text: "Nieodhaczona", tone: "warn" };
  return { text: "Czeka na wizytę", tone: "sky" };
}

export function payTag(x: Pick<Visit, "status" | "paid" | "price" | "priceAdjust" | "refund">): Tag | null {
  if (x.refund > 0) return { text: `Zwrot ${zl(x.refund)}`, tone: "mute" };
  if (gone(x.status)) return x.paid ? { text: "Wpłata bez zwrotu", tone: "warn" } : null;
  if (x.status === "PENDING") return { text: `Czeka na wpłatę online ${zl(x.price)}`, tone: "warn" };
  if (x.paid) return { text: "Opłacone", tone: "ok" };
  const d = x.price + x.priceAdjust;
  if (d <= 0) return { text: "Nic do zapłaty", tone: "ok" };
  return x.status === "NO_SHOW" ? { text: "Bez wpłaty", tone: "mute" } : { text: `Do zapłaty ${zl(d)}`, tone: "warn" };
}

/** Grupa = jedna wizyta na liście: jedna osoba, jedna godzina, kilka stanowisk. */
export type Party = Visit & { all: Visit[]; resources: string[]; due: number };
export function parties(list: Visit[]): Party[] {
  const m = new Map<string, Visit[]>();
  for (const x of list) {
    // odwołane stanowiska grupy pokazujemy osobno, żeby nie mieszały się z tymi, które przyjdą
    const k = `${x.groupId ?? x.id}:${gone(x.status) ? "x" : x.start}`;
    m.set(k, [...(m.get(k) ?? []), x]);
  }
  return [...m.values()].map((raw) => {
    const all = [...raw].sort((a, b) => a.resource.localeCompare(b.resource, "pl", { numeric: true }));
    // najpierw to, co wymaga uwagi: nieodhaczone, potem nieopłacone
    const lead = all.find((x) => LIVE.includes(x.status) && !x.arrived) ?? all.find((x) => due(x) > 0) ?? all[0];
    return { ...lead, all, resources: all.map((x) => x.resource), due: all.reduce((s, x) => s + due(x), 0) };
  });
}

/** Płatność całej wizyty: suma niezapłaconych stanowisk grupy albo stan pierwszego. */
export const partyPay = (p: Party): Tag | null => (p.due > 0 ? { text: `Do zapłaty ${zl(p.due)}`, tone: "warn" } : payTag(p));
