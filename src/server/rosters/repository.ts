import { and, eq, inArray } from "drizzle-orm";
import { hasRole, type UserRole } from "@/lib/auth/roles";
import type { RaidSize } from "@/lib/game/raids";
import { isRosterSize, ROSTER_SIZES } from "@/lib/rosters";
import { writeAudit } from "@/server/audit";
import type { Database } from "@/server/db";
import { rosterMember, user } from "@/server/db/schema";
import { DomainError } from "@/server/errors";

type Actor = { id: string; role: UserRole };

function clean(sizes: readonly number[]): RaidSize[] {
  return [...new Set(sizes.filter(isRosterSize))].sort((a, b) => a - b);
}

/** Rosters de chaque joueur (seuls les joueurs affectés figurent dans la table). */
export async function listRosterAssignments(
  database: Database,
  userIds?: readonly string[],
): Promise<Map<string, RaidSize[]>> {
  if (userIds && userIds.length === 0) return new Map();
  const rows = await database
    .select({ userId: rosterMember.userId, size: rosterMember.size })
    .from(rosterMember)
    .where(userIds ? inArray(rosterMember.userId, [...userIds]) : undefined);
  const map = new Map<string, RaidSize[]>();
  for (const r of rows) {
    if (!isRosterSize(r.size)) continue;
    map.set(r.userId, clean([...(map.get(r.userId) ?? []), r.size]));
  }
  return map;
}

export async function getUserRosters(database: Database, userId: string): Promise<RaidSize[]> {
  return (await listRosterAssignments(database, [userId])).get(userId) ?? [];
}

export async function isInRoster(
  database: Pick<Database, "select">,
  userId: string,
  size: RaidSize,
) {
  const [row] = await database
    .select({ size: rosterMember.size })
    .from(rosterMember)
    .where(and(eq(rosterMember.userId, userId), eq(rosterMember.size, size)))
    .limit(1);
  return Boolean(row);
}

/** Remplace les rosters d'un membre actif. Réservé aux officiers et admins, tracé dans l'audit. */
export async function setUserRosters(
  database: Database,
  actor: Actor,
  targetId: string,
  sizes: readonly number[],
) {
  if (!hasRole(actor.role, "officer")) throw new DomainError("forbidden");
  const next = clean(sizes);
  if (next.length !== sizes.length || next.length > ROSTER_SIZES.length) {
    throw new DomainError("invalid_input");
  }

  await database.transaction(async (tx) => {
    const [target] = await tx
      .select({ id: user.id, role: user.role, status: user.status })
      .from(user)
      .where(eq(user.id, targetId))
      .for("update")
      .limit(1);
    if (!target) throw new DomainError("not_found");
    if (target.status !== "active") throw new DomainError("not_active");
    if (!hasRole(target.role, "member")) throw new DomainError("forbidden");

    const before = clean(
      (
        await tx
          .select({ size: rosterMember.size })
          .from(rosterMember)
          .where(eq(rosterMember.userId, targetId))
      ).map((r) => r.size),
    );
    if (before.join() === next.join()) return;

    await tx.delete(rosterMember).where(eq(rosterMember.userId, targetId));
    if (next.length > 0) {
      await tx
        .insert(rosterMember)
        .values(next.map((size) => ({ userId: targetId, size, assignedBy: actor.id })));
    }
    await writeAudit(tx, {
      actorId: actor.id,
      action: "user.set_rosters",
      targetType: "user",
      targetId,
      before: { rosters: before },
      after: { rosters: next },
    });
  });
}
