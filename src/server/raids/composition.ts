import { and, asc, desc, eq, inArray } from "drizzle-orm";
import { hasRole, type UserRole } from "@/lib/auth/roles";
import type { CombatRole } from "@/lib/game/classes";
import { getRaidInstance } from "@/lib/game/raids";
import { writeAudit } from "@/server/audit";
import type { Database } from "@/server/db";
import { character, raidEvent, rosterMember, signup, user } from "@/server/db/schema";
import { DomainError } from "@/server/errors";
import { isInRoster } from "@/server/rosters/repository";
import type { SignupStatus } from "./rules";

type Actor = { id: string; role: UserRole };
/** La base ou une transaction en cours. */
type Writer = Pick<Database, "select" | "insert" | "delete" | "update">;

export type CompositionCharacter = {
  id: string;
  name: string;
  classSlug: string;
  role: CombatRole;
  isMain: boolean;
};

export type CompositionPlayer = {
  userId: string;
  userName: string;
  /** null : joueur non inscrit. */
  status: SignupStatus | null;
  /** Personnage inscrit, ou main proposé pour un non-inscrit. */
  character: CompositionCharacter | null;
  characters: CompositionCharacter[];
  comment: string | null;
};

function assertOfficer(actor: Actor) {
  if (!hasRole(actor.role, "officer")) throw new DomainError("forbidden");
}

/**
 * Membres actifs affectés au roster de la taille de ce raid, avec leur inscription éventuelle.
 * Un joueur hors roster déjà inscrit reste visible tant que son inscription existe.
 */
export async function getRaidComposition(database: Database, eventId: string) {
  const [event] = await database.select().from(raidEvent).where(eq(raidEvent.id, eventId)).limit(1);
  if (!event) return null;
  const size = getRaidInstance(event.instanceSlug)?.size ?? null;

  const members =
    size === null
      ? []
      : await database
          .select({ id: user.id, name: user.name })
          .from(user)
          .innerJoin(
            rosterMember,
            and(eq(rosterMember.userId, user.id), eq(rosterMember.size, size)),
          )
          .where(and(inArray(user.role, ["member", "officer", "admin"]), eq(user.status, "active")))
          .orderBy(asc(user.name));
  const signups = await database.select().from(signup).where(eq(signup.eventId, eventId));
  const ids = [...new Set([...members.map((m) => m.id), ...signups.map((s) => s.userId)])];
  const chars =
    ids.length === 0
      ? []
      : await database
          .select({
            id: character.id,
            userId: character.userId,
            name: character.name,
            classSlug: character.classSlug,
            role: character.role,
            isMain: character.isMain,
          })
          .from(character)
          .where(inArray(character.userId, ids))
          .orderBy(desc(character.isMain), asc(character.name));

  // Un joueur inscrit puis sorti du roster reste visible tant que son inscription existe.
  const names = new Map(members.map((m) => [m.id, m.name]));
  const extra = signups.filter((s) => !names.has(s.userId)).map((s) => s.userId);
  if (extra.length > 0) {
    const rows = await database
      .select({ id: user.id, name: user.name })
      .from(user)
      .where(inArray(user.id, extra));
    for (const r of rows) names.set(r.id, r.name);
  }

  const players: CompositionPlayer[] = [...names.entries()].map(([userId, userName]) => {
    const own = chars
      .filter((c) => c.userId === userId)
      .map(({ userId: owner, ...c }) => {
        void owner;
        return c;
      });
    const entry = signups.find((s) => s.userId === userId);
    return {
      userId,
      userName,
      status: entry?.status ?? null,
      character: (entry ? own.find((c) => c.id === entry.characterId) : own[0]) ?? null,
      characters: own,
      comment: entry?.comment ?? null,
    };
  });
  players.sort((a, b) =>
    (a.character?.name ?? a.userName).localeCompare(b.character?.name ?? b.userName, "fr"),
  );
  return { event, players };
}

/**
 * Un officier place un joueur dans une colonne (présent, bench, absent), qu'il soit déjà
 * inscrit ou non. Possible à tout moment, même après le début du raid (présence réelle).
 */
export async function officerSetSignup(
  database: Writer,
  actor: Actor,
  input: { eventId: string; userId: string; status: SignupStatus; characterId?: string },
) {
  assertOfficer(actor);
  const [event] = await database
    .select({ id: raidEvent.id, instanceSlug: raidEvent.instanceSlug })
    .from(raidEvent)
    .where(eq(raidEvent.id, input.eventId))
    .limit(1);
  if (!event) throw new DomainError("not_found");

  const [player] = await database
    .select({ id: user.id, role: user.role, status: user.status })
    .from(user)
    .where(eq(user.id, input.userId))
    .limit(1);
  if (!player) throw new DomainError("not_found");

  const [existing] = await database
    .select()
    .from(signup)
    .where(and(eq(signup.eventId, input.eventId), eq(signup.userId, input.userId)))
    .limit(1);
  // Un nouvel inscrit doit être un membre actif du roster ; un inscrit existant peut toujours
  // être déplacé.
  if (!existing && (!hasRole(player.role, "member") || player.status !== "active")) {
    throw new DomainError("forbidden");
  }

  const owned = await database
    .select({ id: character.id, isMain: character.isMain })
    .from(character)
    .where(eq(character.userId, input.userId))
    .orderBy(desc(character.isMain), asc(character.name));
  const characterId = input.characterId ?? existing?.characterId ?? owned[0]?.id;
  if (!characterId) throw new DomainError("no_character");
  if (!owned.some((c) => c.id === characterId)) throw new DomainError("character_not_owned");
  if (!existing) {
    const size = getRaidInstance(event.instanceSlug)?.size;
    if (!size || !(await isInRoster(database, input.userId, size))) {
      throw new DomainError("not_in_roster");
    }
  }

  if (existing?.status === input.status && existing.characterId === characterId) return;

  await database
    .insert(signup)
    .values({
      eventId: input.eventId,
      userId: input.userId,
      characterId,
      status: input.status,
    })
    .onConflictDoUpdate({
      target: [signup.eventId, signup.userId],
      set: { characterId, status: input.status },
    });
  await writeAudit(database, {
    actorId: actor.id,
    action: "signup.officer_set",
    targetType: "raid_event",
    targetId: input.eventId,
    before: existing ? { userId: input.userId, status: existing.status } : { userId: input.userId },
    after: { userId: input.userId, status: input.status, characterId },
  });
}

/** Un officier retire un joueur du raid : il redevient « non inscrit ». */
export async function officerRemoveSignup(
  database: Writer,
  actor: Actor,
  input: { eventId: string; userId: string },
) {
  assertOfficer(actor);
  const [deleted] = await database
    .delete(signup)
    .where(and(eq(signup.eventId, input.eventId), eq(signup.userId, input.userId)))
    .returning();
  if (!deleted) throw new DomainError("not_found");
  await writeAudit(database, {
    actorId: actor.id,
    action: "signup.officer_remove",
    targetType: "raid_event",
    targetId: input.eventId,
    before: { userId: input.userId, status: deleted.status, characterId: deleted.characterId },
  });
}
