import { rolesFor, type CombatRole } from "@/lib/game/classes";
import { playerKey } from "@/lib/raids/import-string";

/**
 * Groupes d'un raid (8 groupes de 5 pour un raid 40) : une seule disposition, remplie à la
 * fois par les inscriptions du site et par l'import de l'addon (norme ELY1).
 *
 * Fonctions pures : elles calculent la disposition, `src/server/raids/groups.ts` l'enregistre.
 */

export const GROUP_SIZE = 5;

/** Case enregistrée (table `raid_slot`). */
export type GroupSlot = {
  position: number;
  classSlug: string;
  role: CombatRole;
  /** Rôle fixé (import ou officier) ; sinon la case suit le rôle du personnage. */
  roleLocked: boolean;
  /** Nom du joueur ; null pour une place à pourvoir. */
  playerName: string | null;
  /** Personnage du site relié à la case (joueur inscrit sur le site). */
  characterId: string | null;
  /** Compte du personnage relié. */
  userId: string | null;
};

/** Case sans numéro, à placer dans la première place libre. */
export type PendingSlot = Omit<GroupSlot, "position">;

/** Inscription « présent » d'un joueur du site, avec le personnage choisi. */
export type PresentSignup = {
  userId: string;
  characterId: string;
  characterName: string;
  classSlug: string;
  role: CombatRole;
};

export type Arrangement = {
  /** Cases à enregistrer, triées par numéro. */
  slots: GroupSlot[];
  /** Présents sans place (raid plein) : affichés à part, jamais perdus. */
  overflow: PresentSignup[];
};

export function groupOf(position: number): number {
  return Math.ceil(position / GROUP_SIZE);
}

export function groupCount(size: number): number {
  return Math.ceil(size / GROUP_SIZE);
}

/** Prénom seul : tout ce qui suit le premier tiret ou espace est retiré (« Danà-White » → « Danà »). */
export function firstName(name: string): string {
  const [first] = name.trim().split(/[-\s]/);
  return first || name.trim();
}

/** Un rôle est permis s'il fait partie des rôles de la classe. */
export function isRoleAllowed(classSlug: string, role: CombatRole): boolean {
  return rolesFor(classSlug).includes(role);
}

function isOpen(slot: Pick<GroupSlot, "playerName" | "characterId">): boolean {
  return slot.playerName === null && slot.characterId === null;
}

/** Identité d'un joueur dans les groupes : son compte, sinon son nom (joueur non inscrit). */
export function slotIdentity(slot: Pick<GroupSlot, "userId" | "playerName">): string | null {
  if (slot.userId) return `user:${slot.userId}`;
  if (slot.playerName) return `name:${playerKey(slot.playerName)}`;
  return null;
}

function fromSignup(s: PresentSignup): PendingSlot {
  return {
    classSlug: s.classSlug,
    role: s.role,
    roleLocked: false,
    playerName: s.characterName,
    characterId: s.characterId,
    userId: s.userId,
  };
}

/**
 * Disposition des groupes à partir des cases enregistrées et des inscriptions.
 *
 * 1. Une case au-delà de la taille du raid (instance changée) est replacée.
 * 2. Un joueur du site passé en bench ou absent quitte les groupes ; un joueur qui a changé de
 *    personnage garde sa case avec le nouveau personnage. Un joueur n'a qu'une case.
 * 3. Les cases en attente (`pending`, ex. joueurs déplacés par un import), puis les présents
 *    sans case, sont placés : place à pourvoir de leur classe, sinon première case vide,
 *    sinon n'importe quelle place à pourvoir. Faute de place, un présent passe en `overflow`.
 */
export function arrangeGroups(input: {
  size: number;
  slots: readonly GroupSlot[];
  signups: ReadonlyMap<string, "present" | "bench" | "absent">;
  present: readonly PresentSignup[];
  pending?: readonly PendingSlot[];
}): Arrangement {
  const { size } = input;
  const byPosition = new Map<number, GroupSlot>();
  const seen = new Set<string>();
  const presentByUser = new Map(input.present.map((p) => [p.userId, p]));
  const toPlace: PendingSlot[] = [];

  const keep = (slot: PendingSlot): PendingSlot | null => {
    if (slot.userId) {
      const status = input.signups.get(slot.userId);
      if (status === "bench" || status === "absent") return null;
      const signup = presentByUser.get(slot.userId);
      if (signup && signup.characterId !== slot.characterId) {
        // Autre personnage choisi : la case le suit, avec son rôle.
        return fromSignup(signup);
      }
    }
    return slot;
  };

  const sorted = [...input.slots].sort((a, b) => a.position - b.position);
  for (const raw of sorted) {
    const { position, ...rest } = raw;
    const slot = keep(rest);
    if (!slot) continue;
    const id = slotIdentity(slot);
    if (id && seen.has(id)) continue;
    if (id) seen.add(id);
    if (position < 1 || position > size || byPosition.has(position)) {
      if (!isOpen(slot)) toPlace.push(slot);
      continue;
    }
    byPosition.set(position, { position, ...slot });
  }

  for (const raw of input.pending ?? []) {
    const slot = keep(raw);
    if (!slot || isOpen(slot)) continue;
    const id = slotIdentity(slot);
    if (id && seen.has(id)) continue;
    if (id) seen.add(id);
    toPlace.push(slot);
  }

  for (const signup of input.present) {
    const id = `user:${signup.userId}`;
    if (seen.has(id)) continue;
    seen.add(id);
    toPlace.push(fromSignup(signup));
  }

  const overflow: PresentSignup[] = [];
  for (const slot of toPlace) {
    const position = findPlace(byPosition, size, slot.classSlug);
    if (position === null) {
      const signup = slot.userId ? presentByUser.get(slot.userId) : undefined;
      if (signup) overflow.push(signup);
      continue;
    }
    const target = byPosition.get(position);
    // Une place à pourvoir de la même classe garde le rôle prévu par l'import.
    const planned =
      target && target.classSlug === slot.classSlug && !slot.roleLocked
        ? { role: target.role, roleLocked: true }
        : {};
    byPosition.set(position, { position, ...slot, ...planned });
  }

  return {
    slots: [...byPosition.values()].sort((a, b) => a.position - b.position),
    overflow,
  };
}

function findPlace(
  byPosition: ReadonlyMap<number, GroupSlot>,
  size: number,
  classSlug: string,
): number | null {
  const positions = Array.from({ length: size }, (_, i) => i + 1);
  return (
    positions.find((p) => {
      const s = byPosition.get(p);
      return s !== undefined && isOpen(s) && s.classSlug === classSlug;
    }) ??
    positions.find((p) => !byPosition.has(p)) ??
    positions.find((p) => {
      const s = byPosition.get(p);
      return s !== undefined && isOpen(s);
    }) ??
    null
  );
}

/**
 * Import prioritaire : les cases de la chaîne prennent leur place exacte. Les joueurs déjà
 * placés qui ne figurent pas dans la chaîne sont renvoyés en attente, pour être replacés dans
 * les trous par `arrangeGroups` (un joueur du site repassé en bench ou absent n'y revient pas).
 */
export function mergeImport(
  current: readonly GroupSlot[],
  imported: readonly GroupSlot[],
): { slots: GroupSlot[]; pending: PendingSlot[] } {
  const ids = new Set(imported.flatMap((s) => slotIdentity(s) ?? []));
  // Un joueur reconnu par l'import peut être un ancien joueur ajouté à la main sous son nom.
  for (const s of imported) if (s.playerName) ids.add(`name:${playerKey(s.playerName)}`);
  const pending = current.flatMap(({ position, ...slot }) => {
    void position;
    const id = slotIdentity(slot);
    if (!id || ids.has(id)) return [];
    if (slot.playerName && ids.has(`name:${playerKey(slot.playerName)}`)) return [];
    return [slot];
  });
  return { slots: [...imported], pending };
}

/** Déplace une case : échange avec la case visée si elle est occupée. */
export function moveSlot(slots: readonly GroupSlot[], from: number, to: number): GroupSlot[] {
  if (from === to) return [...slots];
  return slots
    .map((s) =>
      s.position === from
        ? { ...s, position: to }
        : s.position === to
          ? { ...s, position: from }
          : s,
    )
    .sort((a, b) => a.position - b.position);
}

/** Case libre d'un groupe (vide, sinon place à pourvoir), ou null si le groupe est complet. */
export function firstFreeInGroup(
  slots: readonly Pick<GroupSlot, "position" | "playerName" | "characterId">[],
  group: number,
): number | null {
  const byPosition = new Map(slots.map((s) => [s.position, s]));
  const positions = Array.from({ length: GROUP_SIZE }, (_, i) => (group - 1) * GROUP_SIZE + i + 1);
  return (
    positions.find((p) => !byPosition.has(p)) ??
    positions.find((p) => {
      const s = byPosition.get(p);
      return s !== undefined && isOpen(s);
    }) ??
    null
  );
}

/** Rôles comptés sur les groupes (joueurs nommés) et les présents hors groupes. */
export function countRoles(
  slots: readonly Pick<GroupSlot, "playerName" | "characterId" | "role">[],
  overflow: readonly Pick<PresentSignup, "role">[] = [],
): Record<CombatRole, number> {
  const counts: Record<CombatRole, number> = { tank: 0, heal: 0, dps: 0 };
  for (const s of slots) if (!isOpen(s)) counts[s.role] += 1;
  for (const s of overflow) counts[s.role] += 1;
  return counts;
}
