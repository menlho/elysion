import type { CombatRole } from "@/lib/game/classes";

/**
 * Tracés des icônes de rôle, grille 16 × 16, traits d'1 px.
 * Bouclier (tank), croix (soigneur), épée (DPS) : carrés, sans remplissage ni dégradé.
 */
export const ROLE_ICON_PATHS: Record<CombatRole, readonly string[]> = {
  tank: ["M2.5 2.5H13.5V8.5L8 14.5L2.5 8.5Z", "M8 2.5V14.5"],
  heal: ["M6.5 2.5H9.5V6.5H13.5V9.5H9.5V13.5H6.5V9.5H2.5V6.5H6.5Z"],
  dps: ["M14 2L12.5 5.5L7 11L5 9L10.5 3.5Z", "M3 7L9 13", "M6 10L2.5 13.5"],
};

/**
 * Icône d'un rôle de combat, à la couleur du texte (`currentColor`).
 * Sans `label`, elle est décorative (le texte voisin nomme le rôle) ;
 * avec `label`, elle porte son nom pour les lecteurs d'écran et au survol.
 */
export function RoleIcon({
  role,
  label,
  className = "size-4",
}: {
  role: CombatRole;
  label?: string;
  className?: string;
}) {
  return (
    <svg
      viewBox="0 0 16 16"
      fill="none"
      stroke="currentColor"
      strokeWidth={1}
      strokeLinecap="square"
      strokeLinejoin="miter"
      data-role={role}
      className={`inline-block shrink-0 ${className}`}
      {...(label ? { role: "img", "aria-label": label } : { "aria-hidden": true })}
    >
      {label && <title>{label}</title>}
      {ROLE_ICON_PATHS[role].map((d) => (
        <path key={d} d={d} vectorEffect="non-scaling-stroke" />
      ))}
    </svg>
  );
}
