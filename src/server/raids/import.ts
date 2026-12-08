import { and, asc, eq, inArray } from "drizzle-orm";
import { hasRole, type UserRole } from "@/lib/auth/roles";
import type { CombatRole } from "@/lib/game/classes";
import { getRaidInstance } from "@/lib/game/raids";
import {
  parseRaidImport,
  playerKey,
  type RaidImport,
  type RaidImportError,
  type RaidImportSlot,
} from "@/lib/raids/import-string";
import { mergeImport } from "@/lib/raids/groups";
import { writeAudit } from "@/server/audit";
import type { Database } from "@/server/db";
import { character, raidEvent, raidSlot, rosterMember, signup, user } from "@/server/db/schema";
import { DomainError } from "@/server/errors";
import { loadGroupSlots, syncRaidGroups } from "./groups";

/**
 * Import d'une composition de raid générée par l'addon (norme ELY1, `docs/norme-import-raid.md`).
 * Réservé aux officiers et admins. L'aperçu n'écrit rien ; l'application se fait en une
 * transaction, tracée dans `audit_log`.
 */

type Actor = { id: string; role: UserRole };
type Reader = Pick<Database, "select">;

/**
 * Statut d'une case après rapprochement avec les personnages du site :
 * - `recognized` : personnage d'un membre actif du roster, inscrit « présent » à l'import ;
 * - `not_in_roster` : personnage reconnu, mais le joueur n'est pas dans le roster de cette taille ;
 * - `class_mismatch` : un personnage porte ce nom mais pas cette classe ;
 * - `ambiguous` : plusieurs personnages possibles ;
 * - `unknown` : aucun personnage sur le site (joueur sans compte) ;
 * - `open` : place à pourvoir.
 */
export type SlotMatchStatus =
  "recognized" | "not_in_roster" | "class_mismatch" | "ambiguous" | "unknown" | "open";

export type MatchedSlot = RaidImportSlot & {
  status: SlotMatchStatus;
  /** Personnage relié à la case (reconnu ou hors roster). */
  characterId: string | null;
  userId: string | null;
};

export type RaidImportPreview = {
  raid: RaidImport;
  slots: MatchedSlot[];
  /** Raid du site visé par l'import (modification), sinon null (création). */
  current: {
    id: string;
    instanceSlug: string;
    startsAt: Date;
    needs: Record<CombatRole, number>;
    notes: string | null;
    slotCount: number;
  } | null;
};

export type PreviewResult =
  { ok: true; preview: RaidImportPreview } | { ok: false; error: RaidImportError };

function assertOfficer(actor: Actor) {
  if (!hasRole(actor.role, "officer")) throw new DomainError("forbidden");
}

type Candidate = {
  id: string;
  userId: string;
  name: string;
  surname: string | null;
  classSlug: string;
};

/** Personnages des membres actifs (les comptes en attente, exclus ou bannis ne comptent pas). */
async function loadCandidates(database: Reader): Promise<Candidate[]> {
  return database
    .select({
      id: character.id,
      userId: character.userId,
      name: character.name,
      surname: character.surname,
      classSlug: character.classSlug,
    })
    .from(character)
    .innerJoin(user, eq(user.id, character.userId))
    .where(and(inArray(user.role, ["member", "officer", "admin"]), eq(user.status, "active")))
    .orderBy(asc(character.name));
}

function fullKey(c: Pick<Candidate, "name" | "surname">): string {
  return playerKey(c.surname ? `${c.name}-${c.surname}` : c.name);
}

/** Personnages possibles pour un nom envoyé par l'addon (règles du §6.2 de la norme). */
export function findCandidates(player: string, candidates: readonly Candidate[]): Candidate[] {
  const key = playerKey(player);
  const exact = candidates.filter((c) => fullKey(c) === key);
  if (exact.length > 0) return exact;
  const [first] = key.split("-");
  if (key === first) {
    // Nom seul : reconnu seulement s'il ne désigne qu'un personnage.
    return candidates.filter((c) => playerKey(c.name) === key);
  }
  // Nom-Surnom alors que le site ne connaît pas le surnom de ce personnage.
  return candidates.filter((c) => !c.surname && playerKey(c.name) === first);
}

/** Rapproche chaque case d'un personnage du site, sans rien écrire. */
export async function matchSlots(database: Reader, parsed: RaidImport): Promise<MatchedSlot[]> {
  const named = parsed.slots.filter((s) => s.player !== null);
  const candidates = named.length > 0 ? await loadCandidates(database) : [];
  const linked = parsed.slots.map((slot) => {
    if (slot.player === null) {
      return { ...slot, status: "open" as const, characterId: null, userId: null };
    }
    const found = findCandidates(slot.player, candidates);
    if (found.length === 0) {
      return { ...slot, status: "unknown" as const, characterId: null, userId: null };
    }
    if (found.length > 1) {
      return { ...slot, status: "ambiguous" as const, characterId: null, userId: null };
    }
    const [match] = found;
    if (match.classSlug !== slot.classSlug) {
      return { ...slot, status: "class_mismatch" as const, characterId: null, userId: null };
    }
    return { ...slot, status: "recognized" as const, characterId: match.id, userId: match.userId };
  });

  const userIds = [...new Set(linked.flatMap((s) => (s.userId ? [s.userId] : [])))];
  if (userIds.length === 0) return linked;
  const inRoster = new Set(
    (
      await database
        .select({ userId: rosterMember.userId })
        .from(rosterMember)
        .where(and(inArray(rosterMember.userId, userIds), eq(rosterMember.size, parsed.size)))
    ).map((r) => r.userId),
  );
  return linked.map((s) =>
    s.status === "recognized" && s.userId && !inRoster.has(s.userId)
      ? { ...s, status: "not_in_roster" as const }
      : s,
  );
}

async function loadCurrent(database: Reader, eventId: string) {
  const [event] = await database.select().from(raidEvent).where(eq(raidEvent.id, eventId)).limit(1);
  if (!event) throw new DomainError("not_found");
  const slots = await database
    .select({ position: raidSlot.position })
    .from(raidSlot)
    .where(eq(raidSlot.eventId, eventId));
  return { event, slotCount: slots.length };
}

/** Lit la chaîne et prépare l'aperçu montré à l'officier. N'écrit rien. */
export async function previewRaidImport(
  database: Database,
  actor: Actor,
  input: { raw: string; eventId?: string },
): Promise<PreviewResult> {
  assertOfficer(actor);
  const parsed = parseRaidImport(input.raw);
  if (!parsed.ok) return parsed;
  let current: RaidImportPreview["current"] = null;
  if (input.eventId) {
    const { event, slotCount } = await loadCurrent(database, input.eventId);
    current = {
      id: event.id,
      instanceSlug: event.instanceSlug,
      startsAt: event.startsAt,
      needs: { tank: event.needTank, heal: event.needHeal, dps: event.needDps },
      notes: event.notes,
      slotCount,
    };
  }
  const slots = await matchSlots(database, parsed.value);
  return { ok: true, preview: { raid: parsed.value, slots, current } };
}

export type ApplyInput = {
  raw: string;
  /** Raid du site à modifier ; absent pour créer un raid. */
  eventId?: string;
  /** Modification : garder l'instance et la date du site au lieu de celles de la chaîne. */
  keepSchedule?: boolean;
};

/**
 * Applique l'import : raid créé ou mis à jour, composition remplacée, joueurs reconnus
 * inscrits « présent ». Les autres inscriptions ne sont pas touchées.
 */
export async function applyRaidImport(
  database: Database,
  actor: Actor,
  input: ApplyInput,
): Promise<{ eventId: string; created: boolean }> {
  assertOfficer(actor);
  const parsed = parseRaidImport(input.raw);
  if (!parsed.ok) throw new DomainError("invalid_import");
  const raid = parsed.value;

  return database.transaction(async (tx) => {
    let eventId: string;
    let before: unknown = null;
    const values = {
      needTank: raid.needs.tank,
      needHeal: raid.needs.heal,
      needDps: raid.needs.dps,
    };

    if (input.eventId) {
      const { event } = await loadCurrent(tx, input.eventId);
      const keep = input.keepSchedule === true;
      const size = getRaidInstance(keep ? event.instanceSlug : raid.instanceSlug)?.size;
      // La composition doit tenir dans le raid : même taille que l'instance gardée.
      if (size !== raid.size) throw new DomainError("import_size_mismatch");
      before = {
        instanceSlug: event.instanceSlug,
        startsAt: event.startsAt,
        needTank: event.needTank,
        needHeal: event.needHeal,
        needDps: event.needDps,
        notes: event.notes,
      };
      await tx
        .update(raidEvent)
        .set({
          ...values,
          ...(keep ? {} : { instanceSlug: raid.instanceSlug, startsAt: raid.startsAt }),
          notes: raid.notes ?? event.notes,
        })
        .where(eq(raidEvent.id, event.id));
      eventId = event.id;
    } else {
      const [created] = await tx
        .insert(raidEvent)
        .values({
          ...values,
          instanceSlug: raid.instanceSlug,
          startsAt: raid.startsAt,
          notes: raid.notes,
          createdBy: actor.id,
        })
        .returning({ id: raidEvent.id });
      eventId = created.id;
    }

    const slots = await matchSlots(tx, raid);
    // Cases actuelles (inscriptions du site, joueurs ajoutés à la main, import précédent).
    const previous = input.eventId
      ? await loadGroupSlots(tx, eventId, getRaidInstance(raid.instanceSlug)?.size ?? raid.size)
      : [];

    // Un joueur reconnu est inscrit « présent » avec le personnage de la composition
    // (une seule inscription par joueur : la première case l'emporte).
    const signedUp = new Set<string>();
    for (const s of slots) {
      if (s.status !== "recognized" || !s.userId || !s.characterId || signedUp.has(s.userId)) {
        continue;
      }
      signedUp.add(s.userId);
      await tx
        .insert(signup)
        .values({ eventId, userId: s.userId, characterId: s.characterId, status: "present" })
        .onConflictDoUpdate({
          target: [signup.eventId, signup.userId],
          set: { characterId: s.characterId, status: "present" },
        });
    }

    // L'import est prioritaire : chaque joueur de la chaîne prend sa case exacte. Les joueurs
    // déjà placés qui n'y figurent pas sont replacés dans les trous (places à pourvoir de leur
    // classe d'abord), les autres inscrits « présent » aussi.
    const merged = mergeImport(
      previous,
      slots.map((s) => ({
        position: s.position,
        classSlug: s.classSlug,
        role: s.role,
        roleLocked: true,
        playerName: s.player,
        characterId: s.characterId,
        userId: s.userId,
      })),
    );
    const arranged = await syncRaidGroups(tx, eventId, {
      replace: merged.slots,
      pending: merged.pending,
    });

    const counts = slots.reduce<Record<string, number>>((acc, s) => {
      acc[s.status] = (acc[s.status] ?? 0) + 1;
      return acc;
    }, {});
    await writeAudit(tx, {
      actorId: actor.id,
      action: "raid.import",
      targetType: "raid_event",
      targetId: eventId,
      before,
      after: {
        addonVersion: raid.addon.version,
        instanceSlug: raid.instanceSlug,
        startsAt: raid.startsAt,
        keepSchedule: input.eventId ? input.keepSchedule === true : undefined,
        needs: raid.needs,
        slots: slots.length,
        statuses: counts,
        signedUp: [...signedUp],
        kept: merged.pending.length,
        overflow: arranged.overflow.length,
      },
    });
    return { eventId, created: !input.eventId };
  });
}

export type RaidGroupSlot = {
  position: number;
  group: number;
  classSlug: string;
  role: CombatRole;
  playerName: string | null;
  /** Joueur du site relié à la case, pour le lien vers son profil. */
  userId: string | null;
};

/** Composition en groupes d'un raid, dans l'ordre des cases. */
export async function getRaidSlots(database: Reader, eventId: string): Promise<RaidGroupSlot[]> {
  const rows = await database
    .select({
      position: raidSlot.position,
      classSlug: raidSlot.classSlug,
      role: raidSlot.role,
      playerName: raidSlot.playerName,
      userId: character.userId,
    })
    .from(raidSlot)
    .leftJoin(character, eq(character.id, raidSlot.characterId))
    .where(eq(raidSlot.eventId, eventId))
    .orderBy(asc(raidSlot.position));
  return rows.map((r) => ({ ...r, group: Math.ceil(r.position / 5) }));
}
