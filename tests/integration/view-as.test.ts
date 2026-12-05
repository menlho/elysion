import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { and, eq } from "drizzle-orm";
import type { Database } from "@/server/db";
import { auditLog, character, user } from "@/server/db/schema";
import { DomainError } from "@/server/errors";
import { moderateUser } from "@/server/members/repository";
import {
  createTestAccount,
  deleteTestAccount,
  listTestAccounts,
  listViewableUsers,
  startViewAs,
  testAccountSchema,
} from "@/server/view-as/repository";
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

const input = {
  name: "Testeur",
  characterName: "Lumen",
  classSlug: "priest",
  role: "heal" as const,
};

describe("comptes de test", () => {
  it("valide la saisie", () => {
    expect(testAccountSchema.safeParse(input).success).toBe(true);
    expect(testAccountSchema.safeParse({ ...input, classSlug: "necromancer" }).success).toBe(false);
    expect(testAccountSchema.safeParse({ ...input, classSlug: "mage", role: "tank" }).success).toBe(
      false,
    );
    expect(testAccountSchema.safeParse({ ...input, characterName: "L1" }).success).toBe(false);
    expect(
      testAccountSchema.safeParse({ ...input, characterName: "Lumen  Aubeclaire" }).data
        ?.characterName,
    ).toBe("Lumen Aubeclaire");
    expect(testAccountSchema.safeParse({ ...input, name: " " }).success).toBe(false);
  });

  it("un admin crée un compte en attente avec un personnage, puis le supprime", async () => {
    const admin = await createUser(db, "admin");
    const { id } = await createTestAccount(db, admin, input);

    const [row] = await db.select().from(user).where(eq(user.id, id));
    expect(row).toMatchObject({ name: "Testeur", role: "pending", isTest: true });
    const chars = await db.select().from(character).where(eq(character.userId, id));
    expect(chars).toMatchObject([
      { name: "Lumen", classSlug: "priest", role: "heal", isMain: true, bnetVerified: false },
    ]);
    expect((await listTestAccounts(db)).map((a) => a.id)).toContain(id);

    await deleteTestAccount(db, admin, id);
    expect(await db.select().from(user).where(eq(user.id, id))).toHaveLength(0);
    expect(await db.select().from(character).where(eq(character.userId, id))).toHaveLength(0);
    const actions = await db
      .select({ action: auditLog.action })
      .from(auditLog)
      .where(and(eq(auditLog.actorId, admin.id), eq(auditLog.targetId, id)));
    expect(actions.map((a) => a.action).sort()).toEqual([
      "test_account.create",
      "test_account.delete",
    ]);
  });

  it("refuse un officier et ne supprime jamais un vrai compte", async () => {
    const officer = await createUser(db, "officer");
    const admin = await createUser(db, "admin");
    const real = await createUser(db, "member");
    await expectDomainError(createTestAccount(db, officer, input), "forbidden");
    const { id } = await createTestAccount(db, admin, input);
    await expectDomainError(deleteTestAccount(db, officer, id), "forbidden");
    await expectDomainError(deleteTestAccount(db, admin, real.id), "not_found");
    expect(await db.select().from(user).where(eq(user.id, real.id))).toHaveLength(1);
  });
});

describe("voir en tant que", () => {
  it("liste les vrais joueurs sauf soi-même, les comptes de test et les bannis", async () => {
    const admin = await createUser(db, "admin");
    const member = await createUser(db, "member");
    const banned = await createUser(db, "member");
    await moderateUser(db, admin, banned.id, "ban");
    const { id: testId } = await createTestAccount(db, admin, input);

    const ids = (await listViewableUsers(db, admin.id)).map((u) => u.id);
    expect(ids).toContain(member.id);
    expect(ids).not.toContain(admin.id);
    expect(ids).not.toContain(banned.id);
    expect(ids).not.toContain(testId);
  });

  it("journalise le début d'un aperçu et refuse les cibles invalides", async () => {
    const admin = await createUser(db, "admin");
    const officer = await createUser(db, "officer");
    const member = await createUser(db, "member");
    await startViewAs(db, admin, member.id);
    await startViewAs(db, admin, "visitor");
    const logs = await db
      .select({ action: auditLog.action, targetType: auditLog.targetType })
      .from(auditLog)
      .where(and(eq(auditLog.actorId, admin.id), eq(auditLog.action, "view_as.start")));
    expect(logs.map((l) => l.targetType).sort()).toEqual(["user", "visitor"]);

    await expectDomainError(startViewAs(db, officer, member.id), "forbidden");
    await expectDomainError(startViewAs(db, admin, admin.id), "invalid_input");
    await expectDomainError(startViewAs(db, admin, "inconnu"), "not_found");
  });
});
