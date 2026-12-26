"use client";

export function PrintButton({ label = "Drukuj" }: { label?: string }) {
  return <button className="btn small" onClick={() => window.print()}>{label}</button>;
}
