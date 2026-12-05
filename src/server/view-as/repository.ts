import { randomUUID } from "node:crypto";
import { and, asc, eq, ne } from "drizzle-orm";
import { z } from "zod";
import type { UserRole } from "@/lib/auth/roles";
import { classBySlug, isRoleAllowed } from "@/lib/game/classes";
import { writeAudit } from "@/server/audit";
import type { Database } from "@/server/db";
import { character, user } from "@/server/db/schema";
import { DomainError } from "@/server/errors";
import { CHARACTER_NAME } from "@/lib/applications/schema";

type Actor = { id: string; role: UserRole };

export const testAccountSchema = z
  .object({
    name: z
      .string()
      .transform((v) => v.trim())
      .pipe(z.string().min(2).max(32)),
    characterName: z
      .string()
      .transform((v) => v.trim().replace(/\s+/g, " "))
      .pipe(z.string().regex(CHARACTER_NAME)),
    classSlug: z.string().refine((slug) => Boolean(classBySlug(slug))),
    role: z.enum(["tank", "heal", "dps"]),
  })
  .refine((v) => isRoleAllowed(v.classSlug, v.role));
export type TestAccountInput = z.infer<typeof testAccountSchema>;

function assertAdmin(actor: Actor) {
  if (actor.role !== "admin") throw new DomainError("forbidden");
}

/** Compte de test « en attente », avec un personnage factice pour s'inscrire aux raids. */
export async function createTestAccount(database: Database, actor: Actor, input: TestAccountInput) {
  assertAdmin(actor);
  const id = `test-${randomUUID()}`;
  await database.transaction(async (tx) => {
    await tx.insert(user).values({
      id,
      name: input.name,
      email: `${id}@test.invalid`,
      role: "pending",
      isTest: true,
    });
    await tx.insert(character).values({
      userId: id,
      name: input.characterName,
      classSlug: input.classSlug,
      level: 60,
      role: input.role,
      isMain: true,
      bnetVerified: false,
    });
    await writeAudit(tx, {
      actorId: actor.id,
      action: "test_account.create",
      targetType: "user",
      targetId: id,
      after: { name: input.name },
    });
  });
  return { id };
}

/** Supprime un compte de test, avec ses personnages, inscriptions et candidatures. */
export async function deleteTestAccount(database: Database, actor: Actor, id: string) {
  assertAdmin(actor);
  const [deleted] = await database
    .delete(user)
    .where(and(eq(user.id, id), eq(user.isTest, true)))
    .returning({ id: user.id, name: user.name });
  if (!deleted) throw new DomainError("not_found");
  await writeAudit(database, {
    actorId: actor.id,
    action: "test_account.delete",
    targetType: "user",
    targetId: id,
    before: { name: deleted.name },
  });
}

export async function listTestAccounts(database: Database) {
  return database
    .select({ id: user.id, name: user.name, role: user.role, status: user.status })
    .from(user)
    .where(eq(user.isTest, true))
    .orderBy(asc(user.createdAt));
}

/** Joueurs réels qu'un admin peut prévisualiser (tous sauf lui-même). */
export async function listViewableUsers(database: Database, adminId: string) {
  return database
    .select({ id: user.id, name: user.name, role: user.role })
    .from(user)
    .where(and(eq(user.isTest, false), ne(user.id, adminId), ne(user.status, "banned")))
    .orderBy(asc(user.name));
}

/** Vérifie la cible d'un aperçu et l'inscrit au journal. */
export async function startViewAs(database: Database, actor: Actor, target: string) {
  assertAdmin(actor);
  if (target !== "visitor") {
    if (target === actor.id) throw new DomainError("invalid_input");
    const [row] = await database
      .select({ id: user.id, status: user.status })
      .from(user)
      .where(eq(user.id, target))
      .limit(1);
    if (!row || row.status === "banned") throw new DomainError("not_found");
  }
  await writeAudit(database, {
    actorId: actor.id,
    action: "view_as.start",
    targetType: target === "visitor" ? "visitor" : "user",
    targetId: target === "visitor" ? undefined : target,
  });
}
