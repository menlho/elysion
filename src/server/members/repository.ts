import { asc, eq, inArray } from "drizzle-orm";
import { canAssignRole, type UserRole } from "@/lib/auth/roles";
import { writeAudit } from "@/server/audit";
import type { Database } from "@/server/db";
import { character, user } from "@/server/db/schema";
import { DomainError } from "@/server/errors";

type Actor = { id: string; role: UserRole };

/** Membres actifs du roster (membre et au-delà), avec leur main. */
export async function listRosterMembers(database: Database) {
  const members = await database
    .select({ id: user.id, name: user.name, role: user.role })
    .from(user)
    .where(inArray(user.role, ["member", "officer", "admin"]))
    .orderBy(asc(user.name));
  return members;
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
      name: character.name,
      classSlug: character.classSlug,
      level: character.level,
    })
    .from(character)
    .where(eq(character.isMain, true));
  const mainByUser = new Map(mains.map((m) => [m.userId, m]));
  return users.map((u) => ({ ...u, main: mainByUser.get(u.id) ?? null }));
}

export async function setUserRole(
  database: Database,
  actor: Actor,
  targetId: string,
  newRole: UserRole,
) {
  const [target] = await database
    .select({ id: user.id, role: user.role })
    .from(user)
    .where(eq(user.id, targetId))
    .limit(1);
  if (!target) throw new DomainError("not_found");
  if (
    !canAssignRole({
      actorId: actor.id,
      actorRole: actor.role,
      targetId,
      targetRole: target.role,
      newRole,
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
