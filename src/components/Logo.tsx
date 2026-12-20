import Link from "next/link";

/** Znak Rezervly: słowo z błękitnym „ly”. Bez zaokrągleń, bez ikonek. */
export function Logo({ href = "/", sub }: { href?: string; sub?: string }) {
  return (
    <Link href={href} className="logo" aria-label="Rezervly">
      <b>Rezerv<i>ly</i></b>
      {sub && <span>{sub}</span>}
    </Link>
  );
}
