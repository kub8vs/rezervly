import { useApp, type Resource } from "./api";
import { Car } from "./cars";

type Props = {
  rigs: Resource[];
  selected: string[];
  onToggle: (id: string) => void;
  /** Tekst pod nazwą, np. cena albo najbliższa wolna godzina. */
  line: (r: Resource) => string;
  /** null = godzina jeszcze niewybrana, wszystkie da się zaznaczyć */
  free: string[] | null;
};

/** Aleja serwisowa z góry: gokarty w boksach. Kliknięcie zaznacza gokart. */
export function Plan({ rigs, selected, onToggle, line, free }: Props) {
  const { t } = useApp();
  return (
    <div className="plan" role="group" aria-label={t("Aleja serwisowa, wybór gokarta", "Pit lane, choose a kart")}>
      {rigs.map((r) => {
        const service = r.status !== "ACTIVE";
        const busy = service || (free !== null && !free.includes(r.id));
        const on = selected.includes(r.id);
        return (
          <button key={r.id} type="button" className={`bay${on ? " on" : ""}`} disabled={busy} aria-pressed={on} onClick={() => onToggle(r.id)}>
            <Car name={r.name} />
            <span className="nm">{r.name}</span>
            <span className="ln">{service ? t("w serwisie", "in service") : busy ? t("zajęte", "taken") : line(r)}</span>
          </button>
        );
      })}
      <span className="desk" aria-hidden="true">{t("Wyjazd na tor", "Track exit")}</span>
    </div>
  );
}
