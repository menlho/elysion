import { asc, eq, isNotNull } from "drizzle-orm";
import { hasRole, type UserRole } from "@/lib/auth/roles";
import type { ResourceInput } from "@/lib/resources/schema";
import { writeAudit } from "@/server/audit";
import type { Database } from "@/server/db";
import { resource } from "@/server/db/schema";
import { DomainError } from "@/server/errors";
import type { ItemCategory } from "@/server/integrations/item-category";

type Actor = { id: string; role: UserRole };

/** Recherche de la catégorie d'un objet (injectée : base d'objets réelle ou simulée en test). */
export type CategoryLookup = (itemId: number) => Promise<ItemCategory | null>;

function assertOfficer(actor: Actor) {
  if (!hasRole(actor.role, "officer")) throw new DomainError("forbidden");
}

function categoryColumns(category: ItemCategory | null) {
  return {
    itemClass: category?.classId ?? null,
    itemSubclass: category?.subclassId ?? null,
    classNameFr: category?.className.fr ?? null,
    classNameEn: category?.className.en ?? null,
    subclassNameFr: category?.subclassName.fr ?? null,
    subclassNameEn: category?.subclassName.en ?? null,
  };
}

/** Noms traduits : seulement s'ils sont connus, pour ne pas effacer ceux déjà enregistrés. */
function nameColumns(category: ItemCategory | null) {
  return category?.name ? { nameFr: category.name.fr, nameEn: category.name.en } : {};
}

/** Ressources dans l'ordre choisi, puis par nom ; le regroupement par catégorie se fait à l'affichage. */
export async function listResources(database: Database) {
  return database.select().from(resource).orderBy(asc(resource.sortOrder), asc(resource.name));
}

export type ResourceRow = Awaited<ReturnType<typeof listResources>>[number];

export async function createResource(
  database: Database,
  actor: Actor,
  input: ResourceInput,
  lookupCategory: CategoryLookup,
) {
  assertOfficer(actor);
  const category = input.itemId !== null ? await lookupCategory(input.itemId) : null;
  const [created] = await database
    .insert(resource)
    .values({
      ...input,
      ...categoryColumns(category),
      ...nameColumns(category),
      createdBy: actor.id,
    })
    .returning();
  await writeAudit(database, {
    actorId: actor.id,
    action: "resource.create",
    targetType: "resource",
    targetId: created.id,
    after: { ...input, itemClass: created.itemClass, itemSubclass: created.itemSubclass },
  });
  return created;
}

export async function updateResource(
  database: Database,
  actor: Actor,
  id: string,
  input: ResourceInput,
  lookupCategory: CategoryLookup,
) {
  assertOfficer(actor);
  const [before] = await database.select().from(resource).where(eq(resource.id, id)).limit(1);
  if (!before) throw new DomainError("not_found");
  let columns = categoryColumns(null);
  // Objet changé ou retiré : les anciens noms traduits ne valent plus.
  let names: { nameFr?: string | null; nameEn?: string | null } =
    input.itemId === before.itemId ? {} : { nameFr: null, nameEn: null };
  if (input.itemId !== null) {
    const category = await lookupCategory(input.itemId);
    if (category?.name) names = nameColumns(category);
    // Même objet et base injoignable : on garde la catégorie déjà connue.
    columns =
      category || input.itemId !== before.itemId
        ? categoryColumns(category)
        : {
            itemClass: before.itemClass,
            itemSubclass: before.itemSubclass,
            classNameFr: before.classNameFr,
            classNameEn: before.classNameEn,
            subclassNameFr: before.subclassNameFr,
            subclassNameEn: before.subclassNameEn,
          };
  }
  await database
    .update(resource)
    .set({ ...input, ...columns, ...names })
    .where(eq(resource.id, id));
  await writeAudit(database, {
    actorId: actor.id,
    action: "resource.update",
    targetType: "resource",
    targetId: id,
    before: {
      name: before.name,
      itemId: before.itemId,
      itemIcon: before.itemIcon,
      itemQuality: before.itemQuality,
      itemClass: before.itemClass,
      itemSubclass: before.itemSubclass,
      note: before.note,
      quantity: before.quantity,
      quantityMax: before.quantityMax,
      sortOrder: before.sortOrder,
    },
    after: { ...input, itemClass: columns.itemClass, itemSubclass: columns.itemSubclass },
  });
}

/**
 * Recalcule la catégorie de toutes les ressources liées à un objet.
 * Une catégorie introuvable ne remplace pas celle déjà connue.
 */
export async function refreshResourceCategories(
  database: Database,
  actor: Actor,
  lookupCategory: CategoryLookup,
) {
  assertOfficer(actor);
  const rows = await database
    .select({ id: resource.id, itemId: resource.itemId })
    .from(resource)
    .where(isNotNull(resource.itemId));
  let updated = 0;
  let missing = 0;
  for (const row of rows) {
    const category = await lookupCategory(row.itemId!);
    if (!category) {
      missing++;
      continue;
    }
    await database
      .update(resource)
      .set({ ...categoryColumns(category), ...nameColumns(category) })
      .where(eq(resource.id, row.id));
    updated++;
  }
  await writeAudit(database, {
    actorId: actor.id,
    action: "resource.refresh_categories",
    targetType: "resource",
    after: { updated, missing },
  });
  return { updated, missing };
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
    before: { name: deleted.name, itemId: deleted.itemId, itemClass: deleted.itemClass },
  });
}
