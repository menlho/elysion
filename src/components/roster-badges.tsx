import type { RaidSize } from "@/lib/game/raids";
import { rosterBadgeClass } from "@/lib/rosters";

/** Petits badges carrés, un par roster : 10 commun, 20 rare, 40 épique. */
export function RosterBadges({
  rosters,
  label,
  listLabel,
  empty,
}: {
  rosters: readonly RaidSize[];
  /** Texte accessible d'un badge, avec {size}. */
  label: string;
  listLabel: string;
  /** Texte affiché sans roster ; rien si absent. */
  empty?: string;
}) {
  if (rosters.length === 0) {
    return empty ? <span className="font-mono text-xs text-muted">{empty}</span> : null;
  }
  return (
    <ul className="inline-flex flex-wrap gap-1" aria-label={listLabel}>
      {rosters.map((size) => (
        <li
          key={size}
          className={`border px-1.5 py-px font-mono text-[0.65rem] leading-4 tracking-widest ${rosterBadgeClass(size)}`}
          title={label.replace("{size}", String(size))}
        >
          <span aria-hidden="true">{size}</span>
          <span className="sr-only">{label.replace("{size}", String(size))}</span>
        </li>
      ))}
    </ul>
  );
}
