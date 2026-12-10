import { and, asc, count, desc, eq, gte, inArray, isNotNull, isNull, lt } from "drizzle-orm";
import { hasRole } from "@/lib/auth/roles";
import type { CombatRole } from "@/lib/game/classes";
import { getRaidInstance } from "@/lib/game/raids";
import { writeAudit } from "@/server/audit";
import type { Database } from "@/server/db";
import { character, raidEvent, signup, user } from "@/server/db/schema";
import { DomainError } from "@/server/errors";
import { isInRoster } from "@/server/rosters/repository";
import { countSignedUp, isShareCode } from "@/lib/raids/share";
import { syncRaidGroups } from "./groups";
import { endedBefore, isRaidEnded, isSignupOpen, type SignupStatus } from "./rules";

type Actor = { id: string; role: "pending" | "member" | "officer" | "admin" };

export type RaidInput = {
  instanceSlug: string;
  startsAt: Date;
  needTank: number;
  needHeal: number;
  needDps: number;
  notes: string | null;
};

function assertOfficer(actor: Actor) {
  if (!hasRole(actor.role, "officer")) throw new DomainError("forbidden");
}

function assertValidRaid(input: RaidInput) {
  const instance = getRaidInstance(input.instanceSlug);
  if (!instance) throw new DomainError("invalid_input");
  const needs = input.needTank + input.needHeal + input.needDps;
  if (needs > instance.size) throw new DomainError("invalid_input");
}

export async function createRaid(database: Database, actor: Actor, input: RaidInput) {
  assertOfficer(actor);
  assertValidRaid(input);
  const [created] = await database
    .insert(raidEvent)
    .values({ ...input, createdBy: actor.id })
    .returning();
  await writeAudit(database, {
    actorId: actor.id,
    action: "raid.create",
    targetType: "raid_event",
    targetId: created.id,
    after: input,
  });
  return created;
}

export async function updateRaid(database: Database, actor: Actor, id: string, input: RaidInput) {
  assertOfficer(actor);
  assertValidRaid(input);
  const [before] = await database.select().from(raidEvent).where(eq(raidEvent.id, id)).limit(1);
  if (!before) throw new DomainError("not_found");
  const updated = await database.transaction(async (tx) => {
    const [row] = await tx.update(raidEvent).set(input).where(eq(raidEvent.id, id)).returning();
    // Une autre instance peut changer la taille du raid : les groupes sont recalculés.
    await syncRaidGroups(tx, id);
    return row;
  });
  await writeAudit(database, {
    actorId: actor.id,
    action: "raid.update",
    targetType: "raid_event",
    targetId: id,
    before,
    after: input,
  });
  return updated;
}

export async function setRaidCancelled(
  database: Database,
  actor: Actor,
  id: string,
  cancelled: boolean,
) {
  assertOfficer(actor);
  const status = cancelled ? "cancelled" : "scheduled";
  const [updated] = await database
    .update(raidEvent)
    .set({ status })
    .where(eq(raidEvent.id, id))
    .returning();
  if (!updated) throw new DomainError("not_found");
  await writeAudit(database, {
    actorId: actor.id,
    action: cancelled ? "raid.cancel" : "raid.restore",
    targetType: "raid_event",
    targetId: id,
  });
  return updated;
}

/** Inscription ou modification d'inscription d'un membre. */
export async function upsertSignup(
  database: Database,
  actor: Actor,
  input: { eventId: string; characterId: string; status: SignupStatus; comment: string | null },
  now: Date = new Date(),
) {
  if (!hasRole(actor.role, "member")) throw new DomainError("forbidden");

  const [event] = await database
    .select()
    .from(raidEvent)
    .where(eq(raidEvent.id, input.eventId))
    .limit(1);
  if (!event) throw new DomainError("not_found");
  if (!isSignupOpen(event, now)) throw new DomainError("signup_closed");

  const [owned] = await database
    .select({ id: character.id })
    .from(character)
    .where(and(eq(character.id, input.characterId), eq(character.userId, actor.id)))
    .limit(1);
  if (!owned) throw new DomainError("character_not_owned");
  // Seuls les joueurs affectés au roster de cette taille de raid peuvent s'y inscrire.
  const size = getRaidInstance(event.instanceSlug)?.size;
  if (!size || !(await isInRoster(database, actor.id, size))) {
    throw new DomainError("not_in_roster");
  }

  const values = {
    eventId: input.eventId,
    userId: actor.id,
    characterId: input.characterId,
    status: input.status,
    comment: input.comment,
  };
  return database.transaction(async (tx) => {
    const [saved] = await tx
      .insert(signup)
      .values(values)
      .onConflictDoUpdate({
        target: [signup.eventId, signup.userId],
        set: { characterId: values.characterId, status: values.status, comment: values.comment },
      })
      .returning();
    // Un inscrit « présent » prend place dans les groupes ; bench ou absent libère sa case.
    await syncRaidGroups(tx, input.eventId);
    return saved;
  });
}

export type RaidRosterLine = {
  userId: string;
  userName: string;
  characterId: string;
  characterName: string;
  classSlug: string;
  role: CombatRole;
  status: SignupStatus;
  comment: string | null;
};

export type RaidWithRoster = typeof raidEvent.$inferSelect & { roster: RaidRosterLine[] };

type RaidRow = typeof raidEvent.$inferSelect;

/** Ajoute à chaque raid son roster (inscriptions avec personnage). */
async function withRosters(database: Database, events: RaidRow[]): Promise<RaidWithRoster[]> {
  if (events.length === 0) return [];
  const lines = await database
    .select({
      eventId: signup.eventId,
      userId: signup.userId,
      userName: user.name,
      characterId: character.id,
      characterName: character.name,
      classSlug: character.classSlug,
      role: character.role,
      status: signup.status,
      comment: signup.comment,
    })
    .from(signup)
    .innerJoin(character, eq(signup.characterId, character.id))
    .innerJoin(user, eq(signup.userId, user.id))
    .where(
      inArray(
        signup.eventId,
        events.map((e) => e.id),
      ),
    )
    .orderBy(asc(character.name));

  return events.map((event) => ({
    ...event,
    roster: lines
      .filter((l) => l.eventId === event.id)
      .map((line) => {
        const { eventId, ...rest } = line;
        void eventId;
        return rest;
      }),
  }));
}

/** Raids à venir ou en cours (pas encore terminés), avec leur roster. */
export async function listUpcomingRaids(
  database: Database,
  { includeCancelled = false, now = new Date() } = {},
): Promise<RaidWithRoster[]> {
  const notEnded = and(gte(raidEvent.startsAt, endedBefore(now)), isNull(raidEvent.archivedAt));
  const events = await database
    .select()
    .from(raidEvent)
    .where(includeCancelled ? notEnded : and(notEnded, eq(raidEvent.status, "scheduled")))
    .orderBy(asc(raidEvent.startsAt));
  return withRosters(database, events);
}

/**
 * Lieux (slugs d'instance) où un raid est programmé : à venir ou en cours, non annulé,
 * non archivé. Sert à faire briller ces lieux sur la carte de l'accueil.
 */
export async function listScheduledInstanceSlugs(
  database: Database,
  { now = new Date() } = {},
): Promise<string[]> {
  const rows = await database
    .selectDistinct({ instanceSlug: raidEvent.instanceSlug })
    .from(raidEvent)
    .where(
      and(
        eq(raidEvent.status, "scheduled"),
        gte(raidEvent.startsAt, endedBefore(now)),
        isNull(raidEvent.archivedAt),
      ),
    )
    .orderBy(asc(raidEvent.instanceSlug));
  return rows.map((r) => r.instanceSlug);
}

/** Raids terminés pas encore archivés (« Raids terminés » du panel), du plus récent au plus ancien. */
export async function listEndedRaids(
  database: Database,
  { now = new Date() } = {},
): Promise<RaidWithRoster[]> {
  const events = await database
    .select()
    .from(raidEvent)
    .where(and(lt(raidEvent.startsAt, endedBefore(now)), isNull(raidEvent.archivedAt)))
    .orderBy(desc(raidEvent.startsAt));
  return withRosters(database, events);
}

/** Raids archivés, visibles seulement depuis la page Archives. */
export async function listArchivedRaids(database: Database): Promise<RaidWithRoster[]> {
  const events = await database
    .select()
    .from(raidEvent)
    .where(isNotNull(raidEvent.archivedAt))
    .orderBy(desc(raidEvent.startsAt));
  return withRosters(database, events);
}

/** Nombre de raids terminés en attente d'archivage. */
export async function countEndedRaids(database: Database, now: Date = new Date()) {
  const [row] = await database
    .select({ n: count() })
    .from(raidEvent)
    .where(and(lt(raidEvent.startsAt, endedBefore(now)), isNull(raidEvent.archivedAt)));
  return row.n;
}

/** Commentaire de bilan d'un raid (vide pour l'effacer). */
export async function setRaidReviewNote(
  database: Database,
  actor: Actor,
  id: string,
  note: string | null,
) {
  assertOfficer(actor);
  const [before] = await database.select().from(raidEvent).where(eq(raidEvent.id, id)).limit(1);
  if (!before) throw new DomainError("not_found");
  const [updated] = await database
    .update(raidEvent)
    .set({ reviewNote: note })
    .where(eq(raidEvent.id, id))
    .returning();
  await writeAudit(database, {
    actorId: actor.id,
    action: "raid.review_note",
    targetType: "raid_event",
    targetId: id,
    before: { reviewNote: before.reviewNote },
    after: { reviewNote: note },
  });
  return updated;
}

/** Archive (ou ressort des archives) un raid terminé. */
export async function setRaidArchived(
  database: Database,
  actor: Actor,
  id: string,
  archived: boolean,
  now: Date = new Date(),
) {
  assertOfficer(actor);
  const [before] = await database.select().from(raidEvent).where(eq(raidEvent.id, id)).limit(1);
  if (!before) throw new DomainError("not_found");
  if (archived && !isRaidEnded(before, now)) throw new DomainError("raid_not_ended");
  const [updated] = await database
    .update(raidEvent)
    .set({ archivedAt: archived ? now : null })
    .where(eq(raidEvent.id, id))
    .returning();
  await writeAudit(database, {
    actorId: actor.id,
    action: archived ? "raid.archive" : "raid.unarchive",
    targetType: "raid_event",
    targetId: id,
  });
  return updated;
}

/**
 * Suppression définitive d'un raid et de ses inscriptions (copie conservée dans l'audit).
 * Un raid encore prévu doit d'abord être annulé : seuls un raid annulé ou terminé s'effacent.
 */
export async function deleteRaid(
  database: Database,
  actor: Actor,
  id: string,
  now: Date = new Date(),
) {
  assertOfficer(actor);
  await database.transaction(async (tx) => {
    const [before] = await tx.select().from(raidEvent).where(eq(raidEvent.id, id)).limit(1);
    if (!before) throw new DomainError("not_found");
    if (before.status !== "cancelled" && !isRaidEnded(before, now)) {
      throw new DomainError("raid_not_cancelled");
    }
    const signups = await tx
      .select({ userId: signup.userId, characterId: signup.characterId, status: signup.status })
      .from(signup)
      .where(eq(signup.eventId, id));
    await tx.delete(raidEvent).where(eq(raidEvent.id, id));
    await writeAudit(tx, {
      actorId: actor.id,
      action: "raid.delete",
      targetType: "raid_event",
      targetId: id,
      before: { ...before, signups },
    });
  });
}

export async function getRaid(database: Database, id: string) {
  const [row] = await database.select().from(raidEvent).where(eq(raidEvent.id, id)).limit(1);
  return row ?? null;
}

/**
 * Un raid avec son roster, pour sa page détaillée du calendrier.
 * Un raid archivé n'est plus visible que des officiers (`includeArchived`), depuis les archives.
 */
export async function getRaidWithRoster(
  database: Database,
  id: string,
  { includeArchived = false } = {},
): Promise<RaidWithRoster | null> {
  const [event] = await database
    .select()
    .from(raidEvent)
    .where(
      includeArchived
        ? eq(raidEvent.id, id)
        : and(eq(raidEvent.id, id), isNull(raidEvent.archivedAt)),
    )
    .limit(1);
  if (!event) return null;
  const [raid] = await withRosters(database, [event]);
  return raid;
}

export type RaidShare = {
  id: string;
  instanceSlug: string;
  startsAt: Date;
  status: "scheduled" | "cancelled";
  /** Présents + bench. */
  signedUp: number;
};

/**
 * Données publiques d'un raid partagé par lien court : jamais de nom de joueur,
 * seulement le raid, sa date et le nombre d'inscrits.
 */
export async function getRaidShare(database: Database, code: string): Promise<RaidShare | null> {
  if (!isShareCode(code)) return null;
  const [event] = await database
    .select({
      id: raidEvent.id,
      instanceSlug: raidEvent.instanceSlug,
      startsAt: raidEvent.startsAt,
      status: raidEvent.status,
    })
    .from(raidEvent)
    // Un raid archivé n'est plus visible que dans les archives du panel.
    .where(and(eq(raidEvent.shareCode, code), isNull(raidEvent.archivedAt)))
    .limit(1);
  if (!event) return null;
  const statuses = await database
    .select({ status: signup.status })
    .from(signup)
    .where(eq(signup.eventId, event.id));
  return { ...event, signedUp: countSignedUp(statuses.map((s) => s.status)) };
}
