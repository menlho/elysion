import { and, asc, eq, inArray } from "drizzle-orm";
import { hasRole, type UserRole } from "@/lib/auth/roles";
import { classBySlug, type CombatRole } from "@/lib/game/classes";
import { getRaidInstance } from "@/lib/game/raids";
import {
  arrangeGroups,
  countRoles,
  firstFreeInGroup,
  firstName,
  groupCount,
  isRoleAllowed,
  moveSlot,
  slotIdentity,
  type Arrangement,
  type GroupSlot,
  type PendingSlot,
  type PresentSignup,
} from "@/lib/raids/groups";
import { writeAudit } from "@/server/audit";
import type { Database } from "@/server/db";
import { character, raidEvent, raidSlot, signup } from "@/server/db/schema";
import { DomainError } from "@/server/errors";
import { officerRemoveSignup, officerSetSignup } from "./composition";
import { sortByRole, type SignupStatus } from "./rules";

/**
 * Groupes d'un raid : une seule disposition remplie par les inscriptions du site, l'import de
 * l'addon et les officiers. Toute écriture passe par `syncRaidGroups`, qui recalcule la
 * disposition (`arrangeGroups`) sous verrou du raid, puis l'enregistre.
 */

type Actor = { id: string; role: UserRole };
type Reader = Pick<Database, "select">;
type Writer = Pick<Database, "select" | "insert" | "delete" | "update">;

function assertOfficer(actor: Actor) {
  if (!hasRole(actor.role, "officer")) throw new DomainError("forbidden");
}

type GroupState = {
  size: number;
  slots: GroupSlot[];
  signups: Map<string, SignupStatus>;
  present: PresentSignup[];
};

/** Cases enregistrées et inscriptions d'un raid (rôle vivant pour une case non fixée). */
async function loadState(database: Reader, eventId: string, size: number): Promise<GroupState> {
  const [rows, entries] = await Promise.all([
    database
      .select({
        position: raidSlot.position,
        classSlug: raidSlot.classSlug,
        role: raidSlot.role,
        roleLocked: raidSlot.roleLocked,
        playerName: raidSlot.playerName,
        characterId: raidSlot.characterId,
        userId: character.userId,
        characterRole: character.role,
      })
      .from(raidSlot)
      .leftJoin(character, eq(character.id, raidSlot.characterId))
      .where(eq(raidSlot.eventId, eventId))
      .orderBy(asc(raidSlot.position)),
    database
      .select({
        userId: signup.userId,
        status: signup.status,
        characterId: character.id,
        characterName: character.name,
        classSlug: character.classSlug,
        role: character.role,
      })
      .from(signup)
      .innerJoin(character, eq(character.id, signup.characterId))
      .where(eq(signup.eventId, eventId))
      .orderBy(asc(character.name)),
  ]);
  const slots = rows.map(({ characterRole, ...s }) => ({
    ...s,
    role: !s.roleLocked && characterRole ? characterRole : s.role,
  }));
  const present = sortByRole(entries.filter((e) => e.status === "present")).map(
    ({ status, ...p }) => {
      void status;
      return p;
    },
  );
  return {
    size,
    slots,
    signups: new Map(entries.map((e) => [e.userId, e.status])),
    present,
  };
}

async function lockEvent(database: Writer, eventId: string) {
  const [event] = await database
    .select({ id: raidEvent.id, instanceSlug: raidEvent.instanceSlug })
    .from(raidEvent)
    .where(eq(raidEvent.id, eventId))
    .for("update")
    .limit(1);
  if (!event) throw new DomainError("not_found");
  return { ...event, size: getRaidInstance(event.instanceSlug)?.size ?? 40 };
}

async function persist(database: Writer, eventId: string, slots: readonly GroupSlot[]) {
  await database.delete(raidSlot).where(eq(raidSlot.eventId, eventId));
  if (slots.length === 0) return;
  await database.insert(raidSlot).values(
    slots.map((s) => ({
      eventId,
      position: s.position,
      classSlug: s.classSlug,
      role: s.role,
      roleLocked: s.roleLocked,
      playerName: s.playerName,
      characterId: s.characterId,
    })),
  );
}

/**
 * Recalcule et enregistre les groupes d'un raid. À appeler dans une transaction, après toute
 * écriture d'inscription ou de case. `replace` remplace les cases (import), `pending` donne les
 * joueurs à replacer dans les trous.
 */
export async function syncRaidGroups(
  database: Writer,
  eventId: string,
  options: { replace?: GroupSlot[]; pending?: PendingSlot[] } = {},
): Promise<Arrangement> {
  const event = await lockEvent(database, eventId);
  const state = await loadState(database, eventId, event.size);
  const arrangement = arrangeGroups({
    size: event.size,
    slots: options.replace ?? state.slots,
    signups: state.signups,
    present: state.present,
    pending: options.pending,
  });
  await persist(database, eventId, arrangement.slots);
  return arrangement;
}

/** Cases actuelles d'un raid, telles qu'enregistrées (avant import). */
export async function loadGroupSlots(database: Reader, eventId: string, size: number) {
  return (await loadState(database, eventId, size)).slots;
}

export type GroupEntryView = {
  position: number;
  /** `player` : joueur du site ; `guest` : joueur non inscrit sur le site (NI) ; `open` : à pourvoir. */
  kind: "player" | "guest" | "open";
  userId: string | null;
  /** Prénom seul. */
  name: string | null;
  classSlug: string;
  role: CombatRole;
  roleLocked: boolean;
};

export type RaidGroupsView = {
  size: number;
  groups: number;
  slots: GroupEntryView[];
  overflow: { userId: string; name: string; classSlug: string; role: CombatRole }[];
  counts: Record<CombatRole, number>;
};

function toView(slot: GroupSlot): GroupEntryView {
  return {
    position: slot.position,
    kind: slot.characterId ? "player" : slot.playerName ? "guest" : "open",
    userId: slot.userId,
    name: slot.playerName ? firstName(slot.playerName) : null,
    classSlug: slot.classSlug,
    role: slot.role,
    roleLocked: slot.roleLocked,
  };
}

/**
 * Groupes d'un raid pour sa page. Lecture seule : la disposition est recalculée à la volée
 * (même règle que l'enregistrement), elle reste donc juste même avant la prochaine écriture.
 */
export async function getRaidGroups(
  database: Reader,
  eventId: string,
  instanceSlug: string,
): Promise<RaidGroupsView> {
  const size = getRaidInstance(instanceSlug)?.size ?? 40;
  const state = await loadState(database, eventId, size);
  const { slots, overflow } = arrangeGroups(state);
  return {
    size,
    groups: groupCount(size),
    slots: slots.map(toView),
    overflow: overflow.map((p) => ({
      userId: p.userId,
      name: firstName(p.characterName),
      classSlug: p.classSlug,
      role: p.role,
    })),
    counts: countRoles(slots, overflow),
  };
}

/* ------------------------------------------------------------------ */
/* Actions des officiers                                               */
/* ------------------------------------------------------------------ */

function slotAudit(slot: GroupSlot | undefined) {
  if (!slot) return null;
  return {
    position: slot.position,
    playerName: slot.playerName,
    userId: slot.userId,
    classSlug: slot.classSlug,
    role: slot.role,
  };
}

function assertPosition(position: number, size: number) {
  if (!Number.isInteger(position) || position < 1 || position > size) {
    throw new DomainError("invalid_input");
  }
}

/** Déplace une case vers une autre (échange si la case visée est occupée). */
export async function moveGroupSlot(
  database: Database,
  actor: Actor,
  input: { eventId: string; from: number; to: number },
) {
  assertOfficer(actor);
  await database.transaction(async (tx) => {
    const { slots, size } = await syncAndRead(tx, input.eventId);
    assertPosition(input.from, size);
    assertPosition(input.to, size);
    const moved = slots.find((s) => s.position === input.from);
    if (!moved) throw new DomainError("not_found");
    if (input.from === input.to) return;
    const target = slots.find((s) => s.position === input.to);
    await persist(tx, input.eventId, moveSlot(slots, input.from, input.to));
    await writeAudit(tx, {
      actorId: actor.id,
      action: "raid.groups.move",
      targetType: "raid_event",
      targetId: input.eventId,
      before: { from: slotAudit(moved), to: slotAudit(target) },
      after: { from: input.from, to: input.to },
    });
  });
}

/** Change le rôle d'un joueur dans les groupes (erreur de saisie de l'addon ou d'un officier). */
export async function setGroupSlotRole(
  database: Database,
  actor: Actor,
  input: { eventId: string; position: number; role: CombatRole },
) {
  assertOfficer(actor);
  await database.transaction(async (tx) => {
    const { slots } = await syncAndRead(tx, input.eventId);
    const slot = slots.find((s) => s.position === input.position);
    if (!slot) throw new DomainError("not_found");
    if (!isRoleAllowed(slot.classSlug, input.role)) throw new DomainError("invalid_role");
    if (slot.role === input.role && slot.roleLocked) return;
    await tx
      .update(raidSlot)
      .set({ role: input.role, roleLocked: true })
      .where(and(eq(raidSlot.eventId, input.eventId), eq(raidSlot.position, input.position)));
    await writeAudit(tx, {
      actorId: actor.id,
      action: "raid.groups.role",
      targetType: "raid_event",
      targetId: input.eventId,
      before: slotAudit(slot),
      after: { position: input.position, role: input.role },
    });
  });
}

/** Ajoute à la main un joueur sans compte sur le site (affiché « NI »). */
export async function addGuestPlayer(
  database: Database,
  actor: Actor,
  input: { eventId: string; name: string; classSlug: string; role: CombatRole; group?: number },
) {
  assertOfficer(actor);
  const name = input.name.trim();
  if (name.length < 1 || name.length > 40) throw new DomainError("invalid_input");
  if (!classBySlug(input.classSlug)) throw new DomainError("invalid_input");
  if (!isRoleAllowed(input.classSlug, input.role)) throw new DomainError("invalid_role");
  return database.transaction(async (tx) => {
    const { slots, size } = await syncAndRead(tx, input.eventId);
    const id = slotIdentity({ userId: null, playerName: name });
    if (slots.some((s) => !s.userId && slotIdentity(s) === id)) {
      throw new DomainError("duplicate_player");
    }
    let position: number | null = null;
    if (input.group !== undefined) {
      if (input.group < 1 || input.group > groupCount(size)) throw new DomainError("invalid_input");
      position = firstFreeInGroup(slots, input.group);
    } else {
      for (let g = 1; g <= groupCount(size) && position === null; g += 1) {
        position = firstFreeInGroup(slots, g);
      }
    }
    if (position === null) throw new DomainError("group_full");
    const guest: GroupSlot = {
      position,
      classSlug: input.classSlug,
      role: input.role,
      roleLocked: true,
      playerName: name,
      characterId: null,
      userId: null,
    };
    await persist(tx, input.eventId, [...slots.filter((s) => s.position !== position), guest]);
    await writeAudit(tx, {
      actorId: actor.id,
      action: "raid.groups.add_guest",
      targetType: "raid_event",
      targetId: input.eventId,
      after: slotAudit(guest),
    });
    return { position };
  });
}

/**
 * Retire une case des groupes. Un joueur du site perd aussi son inscription (il redevient
 * « non inscrit ») ; un joueur NI ou une place à pourvoir disparaît simplement.
 */
export async function removeGroupSlot(
  database: Database,
  actor: Actor,
  input: { eventId: string; position: number },
) {
  assertOfficer(actor);
  await database.transaction(async (tx) => {
    const { slots } = await syncAndRead(tx, input.eventId);
    const slot = slots.find((s) => s.position === input.position);
    if (!slot) throw new DomainError("not_found");
    await tx
      .delete(raidSlot)
      .where(and(eq(raidSlot.eventId, input.eventId), eq(raidSlot.position, input.position)));
    if (slot.userId) {
      await tx
        .delete(signup)
        .where(and(eq(signup.eventId, input.eventId), eq(signup.userId, slot.userId)));
    }
    await writeAudit(tx, {
      actorId: actor.id,
      action: "raid.groups.remove",
      targetType: "raid_event",
      targetId: input.eventId,
      before: slotAudit(slot),
    });
  });
}

/**
 * Un officier change le statut d'un joueur du site (bench, absent, non inscrit, ou présent),
 * et peut le placer directement sur une case des groupes.
 */
export async function placePlayer(
  database: Database,
  actor: Actor,
  input: {
    eventId: string;
    userId: string;
    status: SignupStatus | "none";
    characterId?: string;
    position?: number;
  },
) {
  assertOfficer(actor);
  await database.transaction(async (tx) => {
    if (input.status === "none") {
      const removed = await tx
        .delete(raidSlot)
        .where(
          and(
            eq(raidSlot.eventId, input.eventId),
            inArray(
              raidSlot.characterId,
              tx
                .select({ id: character.id })
                .from(character)
                .where(eq(character.userId, input.userId)),
            ),
          ),
        )
        .returning({ position: raidSlot.position });
      const [existing] = await tx
        .select({ id: signup.id })
        .from(signup)
        .where(and(eq(signup.eventId, input.eventId), eq(signup.userId, input.userId)))
        .limit(1);
      if (existing) {
        await officerRemoveSignup(tx, actor, input);
      } else if (removed.length === 0) {
        throw new DomainError("not_found");
      } else {
        await writeAudit(tx, {
          actorId: actor.id,
          action: "raid.groups.remove",
          targetType: "raid_event",
          targetId: input.eventId,
          before: { userId: input.userId, positions: removed.map((r) => r.position) },
        });
      }
      await syncRaidGroups(tx, input.eventId);
      return;
    }
    await officerSetSignup(tx, actor, {
      eventId: input.eventId,
      userId: input.userId,
      status: input.status,
      characterId: input.characterId,
    });
    const { slots, size } = await syncAndRead(tx, input.eventId);
    if (input.status !== "present" || input.position === undefined) return;
    assertPosition(input.position, size);
    const current = slots.find((s) => s.userId === input.userId);
    if (!current) throw new DomainError("group_full");
    if (current.position === input.position) return;
    await persist(tx, input.eventId, moveSlot(slots, current.position, input.position));
  });
}

async function syncAndRead(database: Writer, eventId: string) {
  const event = await lockEvent(database, eventId);
  const { slots } = await syncRaidGroups(database, eventId);
  return { slots, size: event.size };
}
