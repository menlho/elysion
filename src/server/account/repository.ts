import { and, eq } from "drizzle-orm";
import { writeAudit } from "@/server/audit";
import type { Database } from "@/server/db";
import {
  account,
  character,
  profession,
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
      .select({ id: user.id, role: user.role })
      .from(user)
      .where(eq(user.id, userId))
      .for("update")
      .limit(1);
    if (!row) throw new DomainError("not_found");

    // Les sessions partent aussi par cascade : supprimées d'abord pour couper l'accès au plus tôt.
    await tx.delete(session).where(eq(session.userId, userId));
    await tx.delete(user).where(eq(user.id, userId));

    await writeAudit(tx, {
      actorId: null,
      action: "user.delete_account",
      targetType: "user",
      targetId: userId,
      before: { role: row.role },
    });
  });
}
