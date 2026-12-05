import { z } from "zod";
import type { RaidSize } from "@/lib/game/raids";

/** Rosters de la guilde : un par taille de raid. */
export const ROSTER_SIZES: readonly RaidSize[] = [10, 20, 40];

export function isRosterSize(value: unknown): value is RaidSize {
  return ROSTER_SIZES.includes(value as RaidSize);
}

/** Liste de rosters venue d'un formulaire : sans doublon, triée, uniquement 10, 20 ou 40. */
export const rosterSizesSchema = z
  .array(z.enum(["10", "20", "40"]))
  .max(ROSTER_SIZES.length)
  .transform((values) => [...new Set(values.map(Number) as RaidSize[])].sort((a, b) => a - b));

/** Badge discret aux couleurs de qualité : 10 commun (vert), 20 rare (bleu), 40 épique (violet). */
const BADGE: Record<RaidSize, string> = {
  10: "border-[#1eff00]/60 text-[#1eff00]",
  20: "border-[#0070dd] text-[#3d9bff]",
  40: "border-[#a335ee] text-[#c27cf5]",
};

export function rosterBadgeClass(size: RaidSize): string {
  return BADGE[size];
}

/** Un joueur n'apparaît dans un raid que s'il est affecté au roster de la même taille. */
export function canJoinRaid(rosters: readonly number[], size: RaidSize | undefined): boolean {
  return size !== undefined && rosters.includes(size);
}
