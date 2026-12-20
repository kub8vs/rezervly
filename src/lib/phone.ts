/** Telefon do porównań i SMS-ów: same cyfry, polski numer z 48 na początku. */
export function normPhone(p: string) {
  const d = p.replace(/\D/g, "");
  return d.length === 9 ? "48" + d : d;
}
export function prettyPhone(d: string) {
  const x = d.startsWith("48") && d.length === 11 ? d.slice(2) : d;
  return x.length === 9 ? `${x.slice(0, 3)} ${x.slice(3, 6)} ${x.slice(6)}` : "+" + x;
}
