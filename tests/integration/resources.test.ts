import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { and, eq } from "drizzle-orm";
import type { ResourceInput } from "@/lib/resources/schema";
import type { Database } from "@/server/db";
import { auditLog, resource } from "@/server/db/schema";
import { DomainError } from "@/server/errors";
import {
  createResource,
  deleteResource,
  listResources,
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

const flask: ResourceInput = {
  category: "flask",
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
    const created = await createResource(db, officer, flask);
    await updateResource(db, officer, created.id, { ...flask, note: "Pour Onyxia" });
    const [row] = await db.select().from(resource).where(eq(resource.id, created.id));
    expect(row).toMatchObject({
      note: "Pour Onyxia",
      createdBy: officer.id,
      itemIcon: "inv_potion_62",
      itemQuality: 1,
    });

    await updateResource(db, officer, created.id, { ...flask, quantity: null, quantityMax: true });
    const [max] = await db.select().from(resource).where(eq(resource.id, created.id));
    expect(max).toMatchObject({ quantity: null, quantityMax: true });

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
    await expectDomainError(createResource(db, member, flask), "forbidden");
    const created = await createResource(db, officer, flask);
    await expectDomainError(updateResource(db, member, created.id, flask), "forbidden");
    await expectDomainError(deleteResource(db, member, created.id), "forbidden");
    const unknown = "00000000-0000-4000-8000-000000000000";
    await expectDomainError(updateResource(db, officer, unknown, flask), "not_found");
    await expectDomainError(deleteResource(db, officer, unknown), "not_found");
  });

  it("trie par catégorie, puis ordre, puis nom", async () => {
    const officer = await createUser(db, "officer");
    await db.delete(resource);
    await createResource(db, officer, { ...flask, category: "food", name: "Poisson" });
    await createResource(db, officer, { ...flask, name: "Zeta", sortOrder: 1 });
    await createResource(db, officer, { ...flask, name: "Beta", sortOrder: 1 });
    await createResource(db, officer, { ...flask, name: "Omega", sortOrder: 0 });
    const names = (await listResources(db)).map((r) => r.name);
    expect(names).toEqual(["Omega", "Beta", "Zeta", "Poisson"]);
  });

  it("la base refuse un identifiant d'objet négatif", async () => {
    await expect(
      db.insert(resource).values({ category: "other", name: "X", itemId: -1 }),
    ).rejects.toThrow();
  });
});
