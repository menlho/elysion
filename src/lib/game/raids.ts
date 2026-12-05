/**
 * Référentiel des raids de WoW Forever ouverts au lancement (9 décembre 2026).
 * `map` donne la position du point sur la carte stylisée (0-1000 x 0-560).
 */
export type RaidSize = 10 | 20 | 40;

export type RaidInstance = {
  slug: string;
  name: string;
  size: RaidSize;
  zone: { fr: string; en: string };
  map: { x: number; y: number };
};

export const RAID_UNLOCK_DATE = "2026-12-09";

export const RAID_INSTANCES: readonly RaidInstance[] = [
  {
    slug: "barrow-deeps",
    name: "Barrow Deeps",
    size: 10,
    zone: { fr: "Mont Hyjal", en: "Mount Hyjal" },
    map: { x: 262, y: 128 },
  },
  {
    slug: "hyjal-summit",
    name: "Hyjal Summit",
    size: 20,
    zone: { fr: "Mont Hyjal", en: "Mount Hyjal" },
    map: { x: 300, y: 104 },
  },
  {
    slug: "onyxias-lair",
    name: "Onyxia's Lair",
    size: 40,
    zone: { fr: "Marécage d'Âprefange", en: "Dustwallow Marsh" },
    map: { x: 318, y: 390 },
  },
] as const;

export function getRaidInstance(slug: string): RaidInstance | undefined {
  return RAID_INSTANCES.find((raid) => raid.slug === slug);
}
