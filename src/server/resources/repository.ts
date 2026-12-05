import { asc, eq } from "drizzle-orm";
import { hasRole, type UserRole } from "@/lib/auth/roles";
import { RESOURCE_CATEGORIES, type ResourceInput } from "@/lib/resources/schema";
import { writeAudit } from "@/server/audit";
import type { Database } from "@/server/db";
import { resource } from "@/server/db/schema";
import { DomainError } from "@/server/errors";

type Actor = { id: string; role: UserRole };

function assertOfficer(actor: Actor) {
  if (!hasRole(actor.role, "officer")) throw new DomainError("forbidden");
}

export type ResourceRow = Awaited<ReturnType<typeof listResources>>[number];

/** Ressources triées par catégorie (ordre fixe), puis ordre choisi, puis nom. */
export async function listResources(database: Database) {
  const rows = await database
    .select()
    .from(resource)
    .orderBy(asc(resource.sortOrder), asc(resource.name));
  const rank = new Map(RESOURCE_CATEGORIES.map((c, i) => [c, i]));
  return rows.sort((a, b) => (rank.get(a.category) ?? 0) - (rank.get(b.category) ?? 0));
}

export async function createResource(database: Database, actor: Actor, input: ResourceInput) {
  assertOfficer(actor);
  const [created] = await database
    .insert(resource)
    .values({ ...input, createdBy: actor.id })
    .returning();
  await writeAudit(database, {
    actorId: actor.id,
    action: "resource.create",
    targetType: "resource",
    targetId: created.id,
    after: input,
  });
  return created;
}

export async function updateResource(
  database: Database,
  actor: Actor,
  id: string,
  input: ResourceInput,
) {
  assertOfficer(actor);
  const [before] = await database.select().from(resource).where(eq(resource.id, id)).limit(1);
  if (!before) throw new DomainError("not_found");
  await database.update(resource).set(input).where(eq(resource.id, id));
  await writeAudit(database, {
    actorId: actor.id,
    action: "resource.update",
    targetType: "resource",
    targetId: id,
    before: {
      category: before.category,
      name: before.name,
      itemId: before.itemId,
      itemIcon: before.itemIcon,
      itemQuality: before.itemQuality,
      note: before.note,
      quantity: before.quantity,
      quantityMax: before.quantityMax,
      sortOrder: before.sortOrder,
    },
    after: input,
  });
}

export async function deleteResource(database: Database, actor: Actor, id: string) {
  assertOfficer(actor);
  const [deleted] = await database.delete(resource).where(eq(resource.id, id)).returning();
  if (!deleted) throw new DomainError("not_found");
  await writeAudit(database, {
    actorId: actor.id,
    action: "resource.delete",
    targetType: "resource",
    targetId: id,
    before: { category: deleted.category, name: deleted.name, itemId: deleted.itemId },
  });
}
