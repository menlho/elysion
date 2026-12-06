import { hasRole, type UserRole } from "@/lib/auth/roles";

/** Classes jouables, couleurs officielles et rôles possibles en raid. */
export type CombatRole = "tank" | "heal" | "dps";

export type WowClass = {
  id: number;
  slug: string;
  name: { fr: string; en: string };
  color: string;
  roles: readonly CombatRole[];
};

export const WOW_CLASSES: readonly WowClass[] = [
  {
    id: 1,
    slug: "warrior",
    name: { fr: "Guerrier", en: "Warrior" },
    color: "#C69B6D",
    roles: ["tank", "dps"],
  },
  {
    id: 2,
    slug: "paladin",
    name: { fr: "Paladin", en: "Paladin" },
    color: "#F48CBA",
    roles: ["tank", "heal", "dps"],
  },
  {
    id: 3,
    slug: "hunter",
    name: { fr: "Chasseur", en: "Hunter" },
    color: "#AAD372",
    roles: ["dps"],
  },
  { id: 4, slug: "rogue", name: { fr: "Voleur", en: "Rogue" }, color: "#FFF468", roles: ["dps"] },
  {
    id: 5,
    slug: "priest",
    name: { fr: "Prêtre", en: "Priest" },
    color: "#FFFFFF",
    roles: ["heal", "dps"],
  },
  {
    id: 7,
    slug: "shaman",
    name: { fr: "Chaman", en: "Shaman" },
    color: "#0070DD",
    roles: ["heal", "dps"],
  },
  { id: 8, slug: "mage", name: { fr: "Mage", en: "Mage" }, color: "#3FC7EB", roles: ["dps"] },
  {
    id: 9,
    slug: "warlock",
    name: { fr: "Démoniste", en: "Warlock" },
    color: "#8788EE",
    roles: ["dps"],
  },
  {
    id: 11,
    slug: "druid",
    name: { fr: "Druide", en: "Druid" },
    color: "#FF7C0A",
    roles: ["tank", "heal", "dps"],
  },
] as const;

export const COMBAT_ROLES: readonly CombatRole[] = ["tank", "heal", "dps"];

export function classById(id: number): WowClass | undefined {
  return WOW_CLASSES.find((c) => c.id === id);
}

export function classBySlug(slug: string): WowClass | undefined {
  return WOW_CLASSES.find((c) => c.slug === slug);
}

/** Rôle proposé par défaut pour une classe. */
export function defaultRole(classSlug: string): CombatRole {
  const roles = classBySlug(classSlug)?.roles ?? ["dps"];
  return roles.includes("dps") ? "dps" : roles[0];
}

export function isRoleAllowed(classSlug: string, role: CombatRole): boolean {
  return classBySlug(classSlug)?.roles.includes(role) ?? false;
}

/** Rôles possibles pour une classe ; une classe inconnue n'en propose aucun. */
export function rolesFor(classSlug: string): readonly CombatRole[] {
  return classBySlug(classSlug)?.roles ?? [];
}

/** Un rôle n'est modifiable que si la classe en propose plusieurs (un mage reste DPS). */
export function hasRoleChoice(classSlug: string): boolean {
  return rolesFor(classSlug).length > 1;
}

/** Le propriétaire change le rôle de ses personnages ; un officier ou un admin, celui de tous. */
export function canEditCharacterRole(params: {
  actorId: string;
  actorRole: UserRole;
  ownerId: string;
}): boolean {
  return params.actorId === params.ownerId || hasRole(params.actorRole, "officer");
}
