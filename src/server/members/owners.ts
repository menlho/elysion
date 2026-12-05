import { and, eq, inArray } from "drizzle-orm";
import { writeAudit } from "@/server/audit";
import type { Database } from "@/server/db";
import { account, user } from "@/server/db/schema";

/**
 * Comptes « compte protégé » : ceux dont l'identifiant Discord figure dans
 * ADMIN_DISCORD_IDS. Ils sont admins, intouchables, et seuls à nommer ou retirer un admin.
 */
export async function findOwnerIds(
  database: Database,
  discordIds: ReadonlySet<string>,
): Promise<Set<string>> {
  if (discordIds.size === 0) return new Set();
  const rows = await database
    .select({ userId: account.userId })
    .from(account)
    .where(and(eq(account.providerId, "discord"), inArray(account.accountId, [...discordIds])));
  return new Set(rows.map((r) => r.userId));
}

/**
 * Réapplique le rang d'un compte protégé (admin, actif) à chaque connexion,
 * au cas où la base aurait été modifiée hors du site. Sans effet pour les autres comptes.
 */
export async function ensureOwnerRank(
  database: Database,
  userId: string,
  discordIds: ReadonlySet<string>,
): Promise<boolean> {
  const owners = await findOwnerIds(database, discordIds);
  if (!owners.has(userId)) return false;
  const [current] = await database
    .select({ role: user.role, status: user.status })
    .from(user)
    .where(eq(user.id, userId))
    .limit(1);
  if (!current || (current.role === "admin" && current.status === "active")) return false;
  await database.update(user).set({ role: "admin", status: "active" }).where(eq(user.id, userId));
  await writeAudit(database, {
    actorId: null,
    action: "user.restore_owner",
    targetType: "user",
    targetId: userId,
    before: current,
    after: { role: "admin", status: "active" },
  });
  return true;
}
