import { and, asc, desc, eq, inArray, isNull, lt, or } from "drizzle-orm";
import { retentionCutoff } from "@/lib/account/retention";
import type { UserRole } from "@/lib/auth/roles";
import type { Fingerprint } from "@/lib/security/fingerprint";
import { writeAudit } from "@/server/audit";
import type { Database } from "@/server/db";
import {
  account,
  application,
  auditLog,
  bannedIdentity,
  character,
  profession,
  raidEvent,
  raidSlot,
  rosterMember,
  session,
  signup,
  user,
} from "@/server/db/schema";
import { BATTLENET_PROVIDER } from "@/server/auth/policy";
import { DomainError } from "@/server/errors";

/** Jetons OAuth d'un compte externe, tels que stockés (chiffrés par Better Auth). */
export type StoredProviderTokens = {
  providerId: string;
  accessToken: string | null;
  refreshToken: string | null;
};

export type UnlinkSummary = {
  characters: number;
  signups: number;
  professions: number;
  rosters: number;
};

/** Jetons OAuth enregistrés pour un joueur, pour les révoquer chez le fournisseur. */
export async function listProviderTokens(
  database: Database,
  userId: string,
): Promise<StoredProviderTokens[]> {
  return database
    .select({
      providerId: account.providerId,
      accessToken: account.accessToken,
      refreshToken: account.refreshToken,
    })
    .from(account)
    .where(eq(account.userId, userId));
}

/**
 * Délie Battle.net : retire le lien, puis tout ce qui en dépend.
 *
 * - Personnages du joueur (y compris ceux saisis sans Battle.net : le main n'existerait plus).
 * - Inscriptions à tous les raids, passés comme à venir.
 * - Métiers déclarés et affectations aux rosters.
 *
 * Le compte du site (Discord) et ses candidatures sont conservés.
 */
export async function unlinkBattlenet(database: Database, userId: string): Promise<UnlinkSummary> {
  return database.transaction(async (tx) => {
    const linked = await tx
      .delete(account)
      .where(and(eq(account.userId, userId), eq(account.providerId, BATTLENET_PROVIDER)))
      .returning({ id: account.id });
    if (linked.length === 0) throw new DomainError("not_found");

    const signups = await tx
      .delete(signup)
      .where(eq(signup.userId, userId))
      .returning({ id: signup.id });
    const characters = await tx
      .delete(character)
      .where(eq(character.userId, userId))
      .returning({ id: character.id });
    const professions = await tx
      .delete(profession)
      .where(eq(profession.userId, userId))
      .returning({ slug: profession.slug });
    const rosters = await tx
      .delete(rosterMember)
      .where(eq(rosterMember.userId, userId))
      .returning({ size: rosterMember.size });

    const summary: UnlinkSummary = {
      characters: characters.length,
      signups: signups.length,
      professions: professions.length,
      rosters: rosters.length,
    };
    // Aucune donnée personnelle dans l'audit : seulement des comptes.
    await writeAudit(tx, {
      actorId: userId,
      action: "user.unlink_battlenet",
      targetType: "user",
      targetId: userId,
      after: summary,
    });
    return summary;
  });
}

type Transaction = Parameters<Parameters<Database["transaction"]>[0]>[0];

/** Efface la ligne `user` (et tout ce qui en dépend par cascade), sessions d'abord. */
async function removeUser(tx: Transaction, userId: string) {
  await tx.delete(session).where(eq(session.userId, userId));
  // Compositions importées : le nom du joueur disparaît avec son compte, la case reste à pourvoir.
  const owned = tx.select({ id: character.id }).from(character).where(eq(character.userId, userId));
  await tx
    .update(raidSlot)
    .set({ playerName: null, characterId: null })
    .where(inArray(raidSlot.characterId, owned));
  await tx.delete(user).where(eq(user.id, userId));
}

/** Empreintes des comptes Discord d'un joueur. */
async function discordFingerprints(tx: Transaction, userId: string, fingerprint: Fingerprint) {
  const rows = await tx
    .select({ accountId: account.accountId })
    .from(account)
    .where(and(eq(account.userId, userId), eq(account.providerId, "discord")));
  return rows.map((r) => fingerprint(r.accountId));
}

/** Retient les identifiants Discord d'un joueur banni (empreintes seulement). */
export async function rememberBan(tx: Transaction, userId: string, fingerprint: Fingerprint) {
  const prints = await discordFingerprints(tx, userId, fingerprint);
  if (prints.length === 0) return;
  await tx
    .insert(bannedIdentity)
    .values(prints.map((p) => ({ fingerprint: p })))
    .onConflictDoNothing();
}

/** Oublie les identifiants Discord d'un joueur réintégré. */
export async function forgetBan(tx: Transaction, userId: string, fingerprint: Fingerprint) {
  const prints = await discordFingerprints(tx, userId, fingerprint);
  if (prints.length === 0) return;
  await tx.delete(bannedIdentity).where(inArray(bannedIdentity.fingerprint, prints));
}

/**
 * Supprime définitivement le compte d'un joueur.
 *
 * La suppression de la ligne `user` efface en cascade : sessions, liens Discord et Battle.net
 * (jetons compris), personnages, inscriptions, métiers, rosters et candidatures.
 * Les raids, ressources et décisions créés par le joueur restent à la guilde, sans auteur.
 * L'audit ne garde que l'identifiant technique, qui ne renvoie plus à personne.
 */
export async function deleteAccount(database: Database, userId: string): Promise<void> {
  await database.transaction(async (tx) => {
    const [row] = await tx
      .select({ id: user.id, role: user.role, status: user.status })
      .from(user)
      .where(eq(user.id, userId))
      .for("update")
      .limit(1);
    if (!row) throw new DomainError("not_found");
    // Un banni ne peut pas se connecter : sa suppression passe par un admin (eraseBannedAccount).
    if (row.status === "banned") throw new DomainError("forbidden");

    await removeUser(tx, userId);
    await writeAudit(tx, {
      actorId: null,
      action: "user.delete_account",
      targetType: "user",
      targetId: userId,
      before: { role: row.role },
    });
  });
}

/**
 * Efface, à sa demande, les données d'un joueur banni (un banni ne peut plus se connecter).
 * Seule l'empreinte de son identifiant Discord est gardée, pour que le bannissement tienne.
 */
export async function eraseBannedAccount(
  database: Database,
  actor: { id: string; role: UserRole },
  targetId: string,
  fingerprint: Fingerprint,
): Promise<void> {
  if (actor.role !== "admin") throw new DomainError("forbidden");
  await database.transaction(async (tx) => {
    const [row] = await tx
      .select({ id: user.id, status: user.status })
      .from(user)
      .where(eq(user.id, targetId))
      .for("update")
      .limit(1);
    if (!row) throw new DomainError("not_found");
    if (row.status !== "banned") throw new DomainError("not_banned");

    await rememberBan(tx, targetId, fingerprint);
    await removeUser(tx, targetId);
    await writeAudit(tx, {
      actorId: actor.id,
      action: "user.erase_banned",
      targetType: "user",
      targetId,
    });
  });
}

/**
 * Inscription Discord d'un identifiant banni : efface le compte tout juste créé (s'il n'a
 * aucun autre lien) et renvoie vrai, pour que la connexion soit refusée.
 */
export async function refuseBannedSignup(
  database: Database,
  created: { userId: string; discordId: string },
  fingerprint: Fingerprint,
): Promise<boolean> {
  const [banned] = await database
    .select({ fingerprint: bannedIdentity.fingerprint })
    .from(bannedIdentity)
    .where(eq(bannedIdentity.fingerprint, fingerprint(created.discordId)))
    .limit(1);
  if (!banned) return false;
  await database.transaction(async (tx) => {
    const [linked] = await tx
      .select({ id: account.id })
      .from(account)
      .where(eq(account.userId, created.userId))
      .limit(1);
    if (!linked) await removeUser(tx, created.userId);
  });
  await writeAudit(database, {
    actorId: null,
    action: "user.refuse_banned_signup",
    targetType: "user",
    targetId: created.userId,
  });
  return true;
}

/**
 * Durées de conservation : supprime les candidatures traitées et les entrées d'audit
 * de plus de 12 mois. Les candidatures en attente ne sont jamais purgées.
 */
export async function purgeExpiredData(database: Database, now = new Date()) {
  const cutoff = retentionCutoff(now);
  const applications = await database
    .delete(application)
    .where(
      and(
        inArray(application.status, ["accepted", "rejected"]),
        or(
          lt(application.reviewedAt, cutoff),
          and(isNull(application.reviewedAt), lt(application.updatedAt, cutoff)),
        ),
      ),
    )
    .returning({ id: application.id });
  const audits = await database
    .delete(auditLog)
    .where(lt(auditLog.createdAt, cutoff))
    .returning({ id: auditLog.id });
  return { applications: applications.length, audits: audits.length };
}

/**
 * Toutes les données d'un joueur, pour l'export (droit d'accès et portabilité).
 * Jamais de jeton OAuth ni de jeton de session.
 */
export async function exportUserData(database: Database, userId: string) {
  const [profile] = await database
    .select({
      id: user.id,
      name: user.name,
      email: user.email,
      image: user.image,
      role: user.role,
      status: user.status,
      createdAt: user.createdAt,
      updatedAt: user.updatedAt,
    })
    .from(user)
    .where(eq(user.id, userId))
    .limit(1);
  if (!profile) throw new DomainError("not_found");

  const [links, sessions, characters, professions, rosters, signups, applications, audit] =
    await Promise.all([
      database
        .select({
          provider: account.providerId,
          accountId: account.accountId,
          scope: account.scope,
          createdAt: account.createdAt,
        })
        .from(account)
        .where(eq(account.userId, userId))
        .orderBy(asc(account.createdAt)),
      database
        .select({
          createdAt: session.createdAt,
          expiresAt: session.expiresAt,
          ipAddress: session.ipAddress,
          userAgent: session.userAgent,
        })
        .from(session)
        .where(eq(session.userId, userId))
        .orderBy(desc(session.createdAt)),
      database
        .select({
          name: character.name,
          surname: character.surname,
          classSlug: character.classSlug,
          raceName: character.raceName,
          level: character.level,
          realm: character.realm,
          role: character.role,
          isMain: character.isMain,
          bnetId: character.bnetId,
          createdAt: character.createdAt,
        })
        .from(character)
        .where(eq(character.userId, userId))
        .orderBy(asc(character.name)),
      database
        .select({ slug: profession.slug, skill: profession.skill })
        .from(profession)
        .where(eq(profession.userId, userId)),
      database
        .select({ size: rosterMember.size, since: rosterMember.createdAt })
        .from(rosterMember)
        .where(eq(rosterMember.userId, userId))
        .orderBy(asc(rosterMember.size)),
      database
        .select({
          raid: raidEvent.instanceSlug,
          startsAt: raidEvent.startsAt,
          character: character.name,
          status: signup.status,
          comment: signup.comment,
          updatedAt: signup.updatedAt,
        })
        .from(signup)
        .innerJoin(raidEvent, eq(raidEvent.id, signup.eventId))
        .innerJoin(character, eq(character.id, signup.characterId))
        .where(eq(signup.userId, userId))
        .orderBy(desc(raidEvent.startsAt)),
      database
        .select({
          characterName: application.characterName,
          battletag: application.battletag,
          age: application.age,
          availability: application.availability,
          message: application.message,
          status: application.status,
          createdAt: application.createdAt,
          reviewedAt: application.reviewedAt,
        })
        .from(application)
        .where(eq(application.userId, userId))
        .orderBy(desc(application.createdAt)),
      database
        .select({
          action: auditLog.action,
          before: auditLog.before,
          after: auditLog.after,
          createdAt: auditLog.createdAt,
        })
        .from(auditLog)
        // Actions qui le concernent ; ses actions d'officier sur d'autres joueurs n'en font pas partie.
        .where(and(eq(auditLog.targetType, "user"), eq(auditLog.targetId, userId)))
        .orderBy(desc(auditLog.createdAt)),
    ]);

  // Places dans les compositions importées depuis l'addon.
  const raidSlots = await database
    .select({
      raid: raidEvent.instanceSlug,
      startsAt: raidEvent.startsAt,
      position: raidSlot.position,
      playerName: raidSlot.playerName,
      classSlug: raidSlot.classSlug,
      role: raidSlot.role,
    })
    .from(raidSlot)
    .innerJoin(raidEvent, eq(raidEvent.id, raidSlot.eventId))
    .innerJoin(character, eq(character.id, raidSlot.characterId))
    .where(eq(character.userId, userId))
    .orderBy(desc(raidEvent.startsAt), asc(raidSlot.position));

  return {
    format: "elysion-export/1",
    profile,
    links,
    sessions,
    characters,
    professions,
    rosters,
    signups,
    raidSlots,
    applications,
    audit,
  };
}
