import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { and, eq } from "drizzle-orm";
import type { ResourceInput } from "@/lib/resources/schema";
import type { Database } from "@/server/db";
import { auditLog, resource } from "@/server/db/schema";
import { DomainError } from "@/server/errors";
import type { ItemCategory } from "@/server/integrations/item-category";
import {
  type CategoryLookup,
  createResource,
  deleteResource,
  listResources,
  refreshResourceCategories,
  updateResource,
} from "@/server/resources/repository";
import { createUser, startDatabase } from "./helpers";

let db: Database;
let stop: () => Promise<void>;

beforeAll(async () => {
  ({ db, stop } = await startDatabase());
});
afterAll(async () => stop?.());

async function expectDomainError(promise: Promise<unknown>, code: string) {
  await expect(promise).rejects.toBeInstanceOf(DomainError);
  await expect(promise).rejects.toMatchObject({ code });
}

const potionCategory: ItemCategory = {
  classId: 0,
  subclassId: 3,
  className: { fr: "Consommable", en: "Consumable" },
  subclassName: { fr: "Flacon", en: "Flask" },
  name: { fr: "Flacon des Titans", en: "Flask of the Titans" },
};
const foodCategory: ItemCategory = {
  classId: 0,
  subclassId: 5,
  className: { fr: "Consommable", en: "Consumable" },
  subclassName: { fr: "Nourriture et boissons", en: "Food & Drink" },
  name: null,
};
/** Base d'objets simulée : le flacon est connu, l'objet 999 introuvable. */
const lookup: CategoryLookup = async (itemId) =>
  itemId === 13510 ? potionCategory : itemId === 13935 ? foodCategory : null;
const offline: CategoryLookup = async () => null;

const flask: ResourceInput = {
  name: "Flacon des Titans",
  itemId: 13510,
  itemIcon: "inv_potion_62",
  itemQuality: 1,
  note: null,
  sortOrder: 0,
  quantity: 20,
  quantityMax: false,
};

describe("ressources", () => {
  it("un officier ajoute, modifie et supprime, avec journal", async () => {
    const officer = await createUser(db, "officer");
    const created = await createResource(db, officer, flask, lookup);
    await updateResource(db, officer, created.id, { ...flask, note: "Pour Onyxia" }, lookup);
    const [row] = await db.select().from(resource).where(eq(resource.id, created.id));
    expect(row).toMatchObject({
      note: "Pour Onyxia",
      createdBy: officer.id,
      itemIcon: "inv_potion_62",
      itemQuality: 1,
      itemClass: 0,
      itemSubclass: 3,
      classNameFr: "Consommable",
      subclassNameEn: "Flask",
      nameFr: "Flacon des Titans",
      nameEn: "Flask of the Titans",
    });

    // Base d'objets injoignable : la catégorie déjà connue est conservée.
    await updateResource(
      db,
      officer,
      created.id,
      { ...flask, quantity: null, quantityMax: true },
      offline,
    );
    const [max] = await db.select().from(resource).where(eq(resource.id, created.id));
    expect(max).toMatchObject({
      quantity: null,
      quantityMax: true,
      itemSubclass: 3,
      nameEn: "Flask of the Titans",
    });
    // Une catégorie incomplète est refusée par la base.
    await expect(
      db.update(resource).set({ classNameFr: null }).where(eq(resource.id, created.id)),
    ).rejects.toThrow();

    // La base refuse une quantité incohérente, même si le code la laissait passer.
    await expect(
      db
        .update(resource)
        .set({ quantity: 5, quantityMax: true })
        .where(eq(resource.id, created.id)),
    ).rejects.toThrow();
    await expect(
      db.update(resource).set({ quantity: 0 }).where(eq(resource.id, created.id)),
    ).rejects.toThrow();
    await expect(
      db.update(resource).set({ itemIcon: "../evil" }).where(eq(resource.id, created.id)),
    ).rejects.toThrow();
    await expect(
      db.update(resource).set({ itemQuality: 9 }).where(eq(resource.id, created.id)),
    ).rejects.toThrow();

    await deleteResource(db, officer, created.id);
    expect(await db.select().from(resource).where(eq(resource.id, created.id))).toHaveLength(0);
    const actions = await db
      .select({ action: auditLog.action })
      .from(auditLog)
      .where(and(eq(auditLog.actorId, officer.id), eq(auditLog.targetId, created.id)));
    expect(actions.map((a) => a.action).sort()).toEqual([
      "resource.create",
      "resource.delete",
      "resource.update",
      "resource.update",
    ]);
  });

  it("refuse un membre et une ressource inconnue", async () => {
    const member = await createUser(db, "member");
    const officer = await createUser(db, "officer");
    await expectDomainError(createResource(db, member, flask, lookup), "forbidden");
    const created = await createResource(db, officer, flask, lookup);
    await expectDomainError(updateResource(db, member, created.id, flask, lookup), "forbidden");
    await expectDomainError(refreshResourceCategories(db, member, lookup), "forbidden");
    await expectDomainError(deleteResource(db, member, created.id), "forbidden");
    const unknown = "00000000-0000-4000-8000-000000000000";
    await expectDomainError(updateResource(db, officer, unknown, flask, lookup), "not_found");
    await expectDomainError(deleteResource(db, officer, unknown), "not_found");
  });

  it("trie par ordre puis nom, et range chaque objet dans sa catégorie", async () => {
    const officer = await createUser(db, "officer");
    await db.delete(resource);
    await createResource(db, officer, { ...flask, itemId: 13935, name: "Poisson" }, lookup);
    await createResource(db, officer, { ...flask, name: "Zeta", sortOrder: 1 }, lookup);
    await createResource(db, officer, { ...flask, name: "Beta", sortOrder: 1 }, lookup);
    await createResource(db, officer, { ...flask, name: "Omega", sortOrder: 0 }, lookup);
    await createResource(db, officer, { ...flask, itemId: null, name: "Libre" }, lookup);
    const rows = await listResources(db);
    expect(rows.map((r) => r.name)).toEqual(["Libre", "Omega", "Poisson", "Beta", "Zeta"]);
    expect(rows.find((r) => r.name === "Poisson")).toMatchObject({
      itemSubclass: 5,
      subclassNameFr: "Nourriture et boissons",
    });
    // Sans objet Wowhead, pas de catégorie.
    expect(rows.find((r) => r.name === "Libre")).toMatchObject({
      itemClass: null,
      subclassNameFr: null,
    });
  });

  it("met à jour les catégories sans effacer celles qu'on ne retrouve pas", async () => {
    const officer = await createUser(db, "officer");
    await db.delete(resource);
    const known = await createResource(db, officer, flask, offline);
    const lost = await createResource(
      db,
      officer,
      { ...flask, itemId: 999, name: "Perdu" },
      lookup,
    );
    expect(known.itemClass).toBeNull();
    expect(await refreshResourceCategories(db, officer, lookup)).toEqual({
      updated: 1,
      missing: 1,
    });
    const [row] = await db.select().from(resource).where(eq(resource.id, known.id));
    expect(row).toMatchObject({
      itemClass: 0,
      itemSubclass: 3,
      nameFr: "Flacon des Titans",
      nameEn: "Flask of the Titans",
    });
    const [other] = await db.select().from(resource).where(eq(resource.id, lost.id));
    expect(other.itemClass).toBeNull();
    const [audit] = await db
      .select()
      .from(auditLog)
      .where(
        and(eq(auditLog.actorId, officer.id), eq(auditLog.action, "resource.refresh_categories")),
      );
    expect(audit.after).toEqual({ updated: 1, missing: 1 });
  });

  it("efface les noms traduits quand l'objet change, sans écraser par un nom inconnu", async () => {
    const officer = await createUser(db, "officer");
    const created = await createResource(db, officer, flask, lookup);
    expect(created).toMatchObject({ nameFr: "Flacon des Titans" });
    // Objet sans nom traduit connu (nourriture) : les anciens noms ne valent plus.
    await updateResource(
      db,
      officer,
      created.id,
      { ...flask, itemId: 13935, name: "Poisson" },
      lookup,
    );
    let [row] = await db.select().from(resource).where(eq(resource.id, created.id));
    expect(row).toMatchObject({ name: "Poisson", nameFr: null, nameEn: null, itemSubclass: 5 });
    // Retour au flacon, base injoignable : aucun nom traduit, la saisie sert de repli.
    await updateResource(db, officer, created.id, flask, offline);
    [row] = await db.select().from(resource).where(eq(resource.id, created.id));
    expect(row).toMatchObject({ nameFr: null, nameEn: null, itemClass: null });
  });

  it("la base refuse un identifiant d'objet négatif", async () => {
    await expect(db.insert(resource).values({ name: "X", itemId: -1 })).rejects.toThrow();
  });
});
