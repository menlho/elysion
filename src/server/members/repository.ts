import { and, asc, eq, gt, inArray } from "drizzle-orm";
import {
  canAssignRole,
  canModerate,
  moderationActionsFor,
  type ModerationAction,
  type UserRole,
} from "@/lib/auth/roles";
import type { Fingerprint } from "@/lib/security/fingerprint";
import { forgetBan, rememberBan } from "@/server/account/repository";
import { writeAudit } from "@/server/audit";
import type { Database } from "@/server/db";
import type { RaidSize } from "@/lib/game/raids";
import {
  application,
  character,
  raidEvent,
  rosterMember,
  session,
  signup,
  user,
} from "@/server/db/schema";
import { DomainError } from "@/server/errors";
import type { ProfileMain } from "@/server/profile/repository";
import { listRosterAssignments } from "@/server/rosters/repository";

type Actor = { id: string; role: UserRole };

export type GuildMember = {
  id: string;
  /** Pseudo Discord : réservé aux membres de la guilde, jamais affiché publiquement. */
  name: string;
  role: UserRole;
  main: ProfileMain | null;
  rosters: RaidSize[];
};

/** Membres actifs de la guilde (membre et au-delà), avec leur main et leurs rosters. */
export async function listRosterMembers(database: Database): Promise<GuildMember[]> {
  const members = await database
    .select({ id: user.id, name: user.name, role: user.role })
    .from(user)
    .where(and(inArray(user.role, ["member", "officer", "admin"]), eq(user.status, "active")))
    .orderBy(asc(user.name));
  const ids = members.map((m) => m.id);
  const [mains, rosters] = await Promise.all([
    ids.length === 0
      ? []
      : database
          .select({
            userId: character.userId,
            name: character.name,
            surname: character.surname,
            classSlug: character.classSlug,
            level: character.level,
            realm: character.realm,
            bnetId: character.bnetId,
          })
          .from(character)
          .where(and(eq(character.isMain, true), inArray(character.userId, ids))),
    listRosterAssignments(database, ids),
  ]);
  const mainByUser = new Map(mains.map(({ userId, ...m }) => [userId, m]));
  return members
    .map((m) => ({ ...m, main: mainByUser.get(m.id) ?? null, rosters: rosters.get(m.id) ?? [] }))
    .sort((a, b) =>
      (a.main?.name ?? "\uffff").localeCompare(b.main?.name ?? "\uffff", "fr", {
        sensitivity: "base",
      }),
    );
}

export async function listAllUsers(database: Database) {
  const users = await database
    .select({
      id: user.id,
      name: user.name,
      image: user.image,
      role: user.role,
      status: user.status,
      createdAt: user.createdAt,
    })
    .from(user)
    .orderBy(asc(user.role), asc(user.name));
  const mains = await database
    .select({
      userId: character.userId,
      id: character.id,
      name: character.name,
      classSlug: character.classSlug,
      level: character.level,
      role: character.role,
    })
    .from(character)
    .where(eq(character.isMain, true));
  const mainByUser = new Map(mains.map((m) => [m.userId, m]));
  const rosters = await listRosterAssignments(database);
  return users.map((u) => ({
    ...u,
    main: mainByUser.get(u.id) ?? null,
    rosters: rosters.get(u.id) ?? [],
  }));
}

export async function setUserRole(
  database: Database,
  actor: Actor,
  targetId: string,
  newRole: UserRole,
  /** Identifiants des comptes comptes protégés (voir findOwnerIds). */
  owners: ReadonlySet<string> = new Set(),
) {
  const [target] = await database
    .select({ id: user.id, role: user.role, status: user.status })
    .from(user)
    .where(eq(user.id, targetId))
    .limit(1);
  if (!target) throw new DomainError("not_found");
  // Un joueur exclu ou banni doit d'abord être réintégré.
  if (target.status !== "active") throw new DomainError("not_active");
  if (
    !canAssignRole({
      actorId: actor.id,
      actorRole: actor.role,
      targetId,
      targetRole: target.role,
      newRole,
      actorIsOwner: owners.has(actor.id),
      targetIsOwner: owners.has(targetId),
    })
  ) {
    throw new DomainError("forbidden");
  }
  if (target.role === newRole) return;
  await database.update(user).set({ role: newRole }).where(eq(user.id, targetId));
  await writeAudit(database, {
    actorId: actor.id,
    action: "user.set_role",
    targetType: "user",
    targetId,
    before: { role: target.role },
    after: { role: newRole },
  });
}

/** Vrai si le compte est banni : sert à refuser toute nouvelle session. */
export async function isUserBanned(database: Database, userId: string): Promise<boolean> {
  const [row] = await database
    .select({ status: user.status })
    .from(user)
    .where(eq(user.id, userId))
    .limit(1);
  return row?.status === "banned";
}

/**
 * Exclure, bannir ou réintégrer un joueur.
 * - Exclure : retour à « en attente », inscriptions futures retirées ; le joueur peut repostuler.
 * - Bannir : idem, plus sessions coupées, candidatures en attente refusées et connexion bloquée.
 * - Réintégrer : lève la sanction ; le compte reste « en attente » jusqu'à validation.
 *
 * Avec `fingerprint`, un bannissement retient l'empreinte de l'identifiant Discord du joueur
 * (et une réintégration l'oublie) : le bannissement survit à l'effacement de ses données.
 */
export async function moderateUser(
  database: Database,
  actor: Actor,
  targetId: string,
  action: ModerationAction,
  owners: ReadonlySet<string> = new Set(),
  fingerprint?: Fingerprint,
) {
  await database.transaction(async (tx) => {
    const [target] = await tx
      .select({ id: user.id, role: user.role, status: user.status })
      .from(user)
      .where(eq(user.id, targetId))
      .for("update")
      .limit(1);
    if (!target) throw new DomainError("not_found");
    if (
      !canModerate({
        actorId: actor.id,
        actorRole: actor.role,
        targetId,
        targetRole: target.role,
        targetIsOwner: owners.has(targetId),
      })
    ) {
      throw new DomainError("forbidden");
    }
    if (!moderationActionsFor(target.status).includes(action)) {
      throw new DomainError("invalid_input");
    }

    const next =
      action === "reinstate"
        ? { role: target.role, status: "active" as const }
        : {
            role: "pending" as const,
            status: action === "ban" ? ("banned" as const) : ("kicked" as const),
          };
    await tx.update(user).set(next).where(eq(user.id, targetId));

    if (action !== "reinstate") {
      const upcoming = tx
        .select({ id: raidEvent.id })
        .from(raidEvent)
        .where(gt(raidEvent.startsAt, new Date()));
      await tx
        .delete(signup)
        .where(and(eq(signup.userId, targetId), inArray(signup.eventId, upcoming)));
    }
    if (action !== "reinstate") {
      // Une sanction retire aussi le joueur des rosters : un officier devra le réaffecter.
      await tx.delete(rosterMember).where(eq(rosterMember.userId, targetId));
    }
    if (fingerprint && action === "ban") await rememberBan(tx, targetId, fingerprint);
    if (fingerprint && action === "reinstate" && target.status === "banned") {
      await forgetBan(tx, targetId, fingerprint);
    }
    if (action === "ban") {
      await tx.delete(session).where(eq(session.userId, targetId));
      await tx
        .update(application)
        .set({ status: "rejected", reviewedBy: actor.id, reviewedAt: new Date() })
        .where(and(eq(application.userId, targetId), eq(application.status, "pending")));
    }

    await writeAudit(tx, {
      actorId: actor.id,
      action: `user.${action}`,
      targetType: "user",
      targetId,
      before: { role: target.role, status: target.status },
      after: next,
    });
  });
}
