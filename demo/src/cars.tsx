import type { ReactNode } from "react";

// Gokarty z góry, przodem do wyjazdu. Jeden rysunek służy w alei serwisowej, na liście i w rezerwacji.
export type Kind = "junior" | "sport" | "pro" | "tandem";
export type Machine = { no: string; kind: Kind; cls: string; pl: string; en: string; tag: [string, string]; facts: [string, string][] };

const KINDS: Record<Kind, Omit<Machine, "no" | "kind">> = {
  junior: { cls: "Junior", tag: ["7–12 lat, 4 KM", "Ages 7–12, 4 hp"], pl: "Dla dzieci od 125 cm wzrostu. Obsługa zdalnie zwalnia gokart, gdy robi się za szybko.", en: "For kids from 125 cm tall. Our crew can slow the kart down remotely.", facts: [["Od 7 lat i 125 cm", "From age 7 and 125 cm"], ["Do 35 km/h", "Up to 35 km/h"], ["Osobna, krótsza pętla", "Separate, shorter loop"]] },
  sport: { cls: "Sport", tag: ["od 13 lat, 9 KM", "From age 13, 9 hp"], pl: "Gokart, od którego wszyscy zaczynają. Szybki, przewidywalny, wybacza błędy na szykanie.", en: "The kart everyone starts with. Quick, predictable and forgiving in the chicane.", facts: [["Od 13 lat i 145 cm", "From age 13 and 145 cm"], ["Do 65 km/h", "Up to 65 km/h"], ["Regulowany fotel i pedały", "Adjustable seat and pedals"]] },
  pro: { cls: "Pro", tag: ["od 16 lat, 15 KM", "From age 16, 15 hp"], pl: "Lżejszy i mocniejszy o ponad połowę. Dla tych, którzy znają już nasz tor.", en: "Lighter and over half again as powerful. For drivers who already know our track.", facts: [["Od 16 lat i 155 cm", "From age 16 and 155 cm"], ["Do 90 km/h", "Up to 90 km/h"], ["Najpierw przejazd Sportem", "Drive a Sport first"]] },
  tandem: { cls: "Tandem", tag: ["2 osoby, 9 KM", "2 seats, 9 hp"], pl: "Dwa fotele obok siebie. Dorosły prowadzi, obok jedzie dziecko od 4 lat albo ktoś, kto woli patrzeć.", en: "Two seats side by side. An adult drives, a child from age 4 or a friend rides along.", facts: [["Pasażer od 4 lat", "Passenger from age 4"], ["Kierowca od 18 lat", "Driver from age 18"], ["Do 50 km/h", "Up to 50 km/h"]] },
};
/** Klasa i numer wynikają z nazwy stanowiska w silniku, np. „Sport 5”. Ceny i dostępność przychodzą z API. */
export function machine(name: string): Machine {
  const kind = (["junior", "sport", "pro", "tandem"] as const).find((k) => name.toLowerCase().startsWith(k)) ?? "sport";
  return { no: name.match(/\d+/)?.[0] ?? "", kind, ...KINDS[kind] };
}

const RED = "#dc0f1d", DARK = "#a30812", WHITE = "#fff", SHADE = "#d4d4d6", BLACK = "#0d0d0f";
const PAINT: Record<Kind, [string, string, string]> = { junior: [WHITE, SHADE, RED], sport: [RED, DARK, WHITE], pro: [BLACK, "#29292d", RED], tandem: [WHITE, SHADE, BLACK] };

const Tyre = ({ x, y, w, h }: { x: number; y: number; w: number; h: number }) => (
  <g><rect x={x - w / 2} y={y - h / 2} width={w} height={h} rx={5} fill="#0a0a0b" stroke="#77777d" strokeWidth={1.2} /><path d={`M${x - w / 2 + 4} ${y - h / 2 + 4}v${h - 8}M${x + w / 2 - 4} ${y - h / 2 + 4}v${h - 8}`} stroke="#4a4a50" strokeWidth={1.4} /></g>
);
const Seat = ({ x, y }: { x: number; y: number }) => (
  <g><path d={`M${x - 17} ${y - 16}q-3 34 4 44q13 7 26 0q7-10 4-44q-4-4-8 0v18q-9 6-18 0v-18q-4-4-8 0z`} fill="#19191c" stroke="#8a8a91" strokeWidth={1.4} /><path d={`M${x - 9} ${y + 10}h18v14q-9 4-18 0z`} fill="#37373c" /></g>
);
const Steer = ({ x, y }: { x: number; y: number }) => <g><path d={`M${x} ${y}v-26`} stroke="#9b9ba2" strokeWidth={3} /><ellipse cx={x} cy={y} rx={13} ry={7.5} fill="none" stroke="#f1f1f2" strokeWidth={3.6} /><path d={`M${x - 12} ${y}h24`} stroke="#f1f1f2" strokeWidth={2.4} /></g>;

function body(kind: Kind, no: string): ReactNode {
  const [p, d, a] = PAINT[kind];
  const two = kind === "tandem", big = kind === "pro";
  const edge = kind === "pro" ? "#d9d9dc" : "#0a0a0b";
  return (
    <>
      <path d="M22 62H98M20 172H100" stroke="#8d8d94" strokeWidth={5} />
      <path d="M44 50V186M76 50V186M44 112H76M44 150H76" stroke="#8d8d94" strokeWidth={4} fill="none" />
      <Tyre x={18} y={62} w={17} h={34} /><Tyre x={102} y={62} w={17} h={34} />
      <Tyre x={17} y={172} w={big ? 26 : 23} h={42} /><Tyre x={103} y={172} w={big ? 26 : 23} h={42} />
      <path d="M38 78H82V164H38z" fill="#2b2b2f" />
      {/* przód, boki, tylny zderzak */}
      <path d="M60 16C84 16 101 22 104 33L100 41C92 38 82 40 78 48L73 74H47L42 48C38 40 28 38 20 41L16 33C19 22 36 16 60 16Z" fill={p} stroke={edge} strokeWidth={1.6} />
      <path d="M60 16C84 16 101 22 104 33L100 41C92 38 82 40 78 48L73 74H60Z" fill={d} opacity={0.55} />
      <path d="M22 88C16 90 14 98 14 112S17 140 24 143L34 141V90Z" fill={p} stroke={edge} strokeWidth={1.6} /><path d="M98 88C104 90 106 98 106 112S103 140 96 143L86 141V90Z" fill={d} stroke={edge} strokeWidth={1.6} />
      <path d="M17 104L34 98V110L17 118ZM103 104L86 98V110L103 118Z" fill={a} />
      <path d="M30 203Q60 211 90 203V212Q60 221 30 212Z" fill={p} stroke={edge} strokeWidth={1.6} />
      <circle cx={60} cy={42} r={14.5} fill={kind === "sport" ? WHITE : kind === "pro" ? RED : BLACK} />
      <text x={60} y={48.5} textAnchor="middle" fontSize={18} fontWeight={800} fill={kind === "sport" ? BLACK : WHITE}>{no}</text>
      {two ? <><Seat x={43} y={128} /><Seat x={77} y={128} /><Steer x={43} y={102} /></> : <><Seat x={58} y={128} /><Steer x={60} y={100} /></>}
      {/* silnik */}
      {two ? <path d="M42 168H78V196H42z" fill="#55555b" stroke="#0a0a0b" strokeWidth={1.4} /> : <path d="M78 144H96V170H78z" fill="#6a6a71" stroke="#0a0a0b" strokeWidth={1.4} />}
      <path d={two ? "M46 175H74M46 182H74M46 189H74" : "M81 150H93M81 156H93M81 162H93"} stroke="#d6d6da" strokeWidth={2} />
      {!two && <path d="M46 180H72V196H46z" fill={a} stroke="#0a0a0b" strokeWidth={1.2} />}
      {big && <path d="M96 150C108 150 110 190 92 196" stroke="#c9c9ce" strokeWidth={5} fill="none" strokeLinecap="round" />}
    </>
  );
}

export function Car({ name }: { name: string }) {
  const m = machine(name);
  return <svg className={`car ${m.kind}`} viewBox="0 8 120 218" aria-hidden="true">{body(m.kind, m.no)}</svg>;
}

const LAP = "M150 330H640C760 330 770 225 670 215L540 203C470 196 470 120 545 118H760C860 118 850 40 760 40H470C390 40 410 150 330 150S270 55 190 55H140C40 55 30 150 90 170L190 200C250 220 235 262 170 262C60 262 60 330 150 330Z";
/** Nitka toru z tarkami; trzy gokarty robią okrążenia (stoją, gdy ktoś ma wyłączone animacje). */
export function Track({ label }: { label: string }) {
  return (
    <svg className="lap" viewBox="0 0 880 380" role="img" aria-label={label}>
      <path d={LAP} fill="none" stroke="#fff" strokeWidth={62} strokeLinejoin="round" />
      <path d={LAP} fill="none" stroke="#dc0f1d" strokeWidth={62} strokeDasharray="18 18" strokeLinejoin="round" />
      <path d={LAP} fill="none" stroke="#3a3a3f" strokeWidth={48} strokeLinejoin="round" />
      <path d={LAP} fill="none" stroke="#fff" strokeOpacity={0.35} strokeWidth={1.6} strokeDasharray="12 14" />
      <g>{Array.from({ length: 12 }, (_, i) => <rect key={i} x={400 + (i % 2) * 8} y={306 + Math.floor(i / 2) * 8} width={8} height={8} fill={(i + Math.floor(i / 2)) % 2 ? "#0d0d0f" : "#fff"} />)}</g>
      {[["#dc0f1d", 0], ["#fff", 3.4], ["#0d0d0f", 6.1]].map(([c, o]) => (
        <g key={c} className="dot" style={{ offsetPath: `path("${LAP}")`, animationDelay: `-${o}s`, offsetDistance: `${Number(o) * 7}%` }}>
          <rect x={-13} y={-9} width={26} height={18} rx={5} fill={String(c)} stroke="#fff" strokeWidth={2} /><circle r={4.5} fill={c === "#fff" ? "#dc0f1d" : "#fff"} />
        </g>
      ))}
    </svg>
  );
}
