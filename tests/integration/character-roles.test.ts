import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { and, eq } from "drizzle-orm";
import type { Database } from "@/server/db";
import { auditLog, character, user } from "@/server/db/schema";
import { DomainError } from "@/server/errors";
import { setCharacterRole } from "@/server/characters/repository";
import { listAllUsers } from "@/server/members/repository";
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

async function addMain(
  userId: string,
  classSlug: string,
  role: "tank" | "heal" | "dps" = "dps",
): Promise<string> {
  const [row] = await db
    .insert(character)
    .values({ userId, name: `Perso-${classSlug}`, classSlug, level: 60, role, isMain: true })
    .returning({ id: character.id });
  return row.id;
}

async function roleOf(characterId: string) {
  const [row] = await db
    .select({ role: character.role })
    .from(character)
    .where(eq(character.id, characterId));
  return row.role;
}

async function auditFor(actorId: string) {
  return db
    .select()
    .from(auditLog)
    .where(and(eq(auditLog.actorId, actorId), eq(auditLog.action, "character.set_role")));
}

describe("rôle de combat d'un personnage", () => {
  it("un officier passe un paladin en tank puis en heal, avec journal", async () => {
    const officer = await createUser(db, "officer");
    const member = await createUser(db, "member");
    const paladin = await addMain(member.id, "paladin");

    await setCharacterRole(db, officer, paladin, "tank");
    expect(await roleOf(paladin)).toBe("tank");
    await setCharacterRole(db, officer, paladin, "heal");
    expect(await roleOf(paladin)).toBe("heal");
    // Même rôle : ni écriture ni journal.
    await setCharacterRole(db, officer, paladin, "heal");

    const logs = await auditFor(officer.id);
    expect(logs).toHaveLength(2);
    expect(logs[0]).toMatchObject({
      targetType: "character",
      targetId: paladin,
      before: { userId: member.id, role: "dps" },
      after: { userId: member.id, role: "tank" },
    });
    expect(logs[1]).toMatchObject({ before: { role: "tank" }, after: { role: "heal" } });
  });

  it("un admin change aussi le rôle d'un officier", async () => {
    const admin = await createUser(db, "admin");
    const officer = await createUser(db, "officer");
    const druid = await addMain(officer.id, "druid", "heal");
    await setCharacterRole(db, admin, druid, "tank");
    expect(await roleOf(druid)).toBe("tank");
    expect(await auditFor(admin.id)).toHaveLength(1);
  });

  it("refuse un rôle que la classe ne permet pas", async () => {
    const officer = await createUser(db, "officer");
    const member = await createUser(db, "member");
    const mage = await addMain(member.id, "mage");
    await expectDomainError(setCharacterRole(db, officer, mage, "tank"), "invalid_role");
    await expectDomainError(setCharacterRole(db, member, mage, "heal"), "invalid_role");
    expect(await roleOf(mage)).toBe("dps");
    expect(await auditFor(officer.id)).toHaveLength(0);
  });

  it("le propriétaire change son propre rôle, sans journal d'officier", async () => {
    const member = await createUser(db, "member");
    const priest = await addMain(member.id, "priest");
    await setCharacterRole(db, member, priest, "heal");
    expect(await roleOf(priest)).toBe("heal");
    expect(await auditFor(member.id)).toHaveLength(0);

    // Un compte en attente gère aussi ses propres personnages.
    const pending = await createUser(db, "pending");
    const shaman = await addMain(pending.id, "shaman");
    await setCharacterRole(db, pending, shaman, "heal");
    expect(await roleOf(shaman)).toBe("heal");
  });

  it("refuse un membre sur le personnage d'un autre, un joueur exclu ou un candidat", async () => {
    const officer = await createUser(db, "officer");
    const member = await createUser(db, "member");
    const other = await createUser(db, "member");
    const warrior = await addMain(other.id, "warrior");
    await expectDomainError(setCharacterRole(db, member, warrior, "tank"), "character_not_owned");

    const kicked = await createUser(db, "member");
    await db.update(user).set({ status: "kicked" }).where(eq(user.id, kicked.id));
    const kickedPaladin = await addMain(kicked.id, "paladin");
    await expectDomainError(setCharacterRole(db, officer, kickedPaladin, "tank"), "not_active");

    const pending = await createUser(db, "pending");
    const pendingDruid = await addMain(pending.id, "druid");
    await expectDomainError(setCharacterRole(db, officer, pendingDruid, "tank"), "forbidden");

    await expectDomainError(
      setCharacterRole(db, officer, "00000000-0000-4000-8000-000000000000", "tank"),
      "not_found",
    );
    expect(await roleOf(warrior)).toBe("dps");
    expect(await roleOf(kickedPaladin)).toBe("dps");
    expect(await roleOf(pendingDruid)).toBe("dps");
  });

  it("la gestion des membres expose le main avec son identifiant et son rôle", async () => {
    const member = await createUser(db, "member");
    const id = await addMain(member.id, "paladin", "tank");
    const row = (await listAllUsers(db)).find((u) => u.id === member.id);
    expect(row?.main).toMatchObject({ id, classSlug: "paladin", role: "tank" });
  });
});
