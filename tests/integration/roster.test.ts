import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { randomBytes, randomUUID } from "node:crypto";
import { and, eq } from "drizzle-orm";
import type { Database } from "@/server/db";
import {
  application,
  auditLog,
  character,
  raidEvent,
  session,
  signup,
  user,
} from "@/server/db/schema";
import { DomainError } from "@/server/errors";
import { reviewApplication, submitApplication } from "@/server/applications/repository";
import { isUserBanned, moderateUser, setUserRole } from "@/server/members/repository";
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

async function stateOf(id: string) {
  const [row] = await db
    .select({ role: user.role, status: user.status })
    .from(user)
    .where(eq(user.id, id));
  return row;
}

/** Joueur avec un personnage, une session, une inscription passée et une à venir. */
async function seededMember() {
  const member = await createUser(db, "member");
  const [char] = await db
    .insert(character)
    .values({ userId: member.id, name: "Perso", classSlug: "mage", level: 60, role: "dps" })
    .returning();
  const [past, future] = await db
    .insert(raidEvent)
    .values([
      { instanceSlug: "onyxias-lair", startsAt: new Date(Date.now() - 86_400_000) },
      { instanceSlug: "onyxias-lair", startsAt: new Date(Date.now() + 86_400_000) },
    ])
    .returning();
  await db.insert(signup).values([
    { eventId: past.id, userId: member.id, characterId: char.id, status: "present" },
    { eventId: future.id, userId: member.id, characterId: char.id, status: "present" },
  ]);
  await db.insert(session).values({
    id: randomUUID(),
    token: randomBytes(16).toString("hex"),
    userId: member.id,
    expiresAt: new Date(Date.now() + 86_400_000),
  });
  return { member, past, future };
}

const input = {
  characterName: "Thalren",
  battletag: "Thalren#2187",
  age: 27,
  availability: "Le soir",
  message: "Bonjour",
};

describe("exclure", () => {
  it("retire du roster et des raids à venir, garde l'historique et la session", async () => {
    const officer = await createUser(db, "officer");
    const { member, past, future } = await seededMember();

    await moderateUser(db, officer, member.id, "kick");

    expect(await stateOf(member.id)).toEqual({ role: "pending", status: "kicked" });
    const signups = await db.select().from(signup).where(eq(signup.userId, member.id));
    expect(signups.map((s) => s.eventId)).toEqual([past.id]);
    expect(signups.map((s) => s.eventId)).not.toContain(future.id);
    expect(await db.select().from(session).where(eq(session.userId, member.id))).toHaveLength(1);
    const [log] = await db
      .select()
      .from(auditLog)
      .where(and(eq(auditLog.actorId, officer.id), eq(auditLog.targetId, member.id)));
    expect(log).toMatchObject({
      action: "user.kick",
      before: { role: "member", status: "active" },
      after: { role: "pending", status: "kicked" },
    });
  });

  it("un exclu peut repostuler et redevient actif s'il est accepté", async () => {
    const officer = await createUser(db, "officer");
    const member = await createUser(db, "member");
    await moderateUser(db, officer, member.id, "kick");

    const created = await submitApplication(db, { id: member.id, role: "pending" }, input);
    await reviewApplication(db, officer, created.id, "accepted");
    expect(await stateOf(member.id)).toEqual({ role: "member", status: "active" });
  });
});

describe("bannir", () => {
  it("coupe les sessions, refuse les candidatures en attente et bloque la connexion", async () => {
    const officer = await createUser(db, "officer");
    const { member } = await seededMember();
    await db.update(user).set({ role: "pending" }).where(eq(user.id, member.id));
    const created = await submitApplication(db, { id: member.id, role: "pending" }, input);

    await moderateUser(db, officer, member.id, "ban");

    expect(await stateOf(member.id)).toEqual({ role: "pending", status: "banned" });
    expect(await db.select().from(session).where(eq(session.userId, member.id))).toHaveLength(0);
    const [app] = await db.select().from(application).where(eq(application.id, created.id));
    expect(app.status).toBe("rejected");
    expect(await isUserBanned(db, member.id)).toBe(true);
    expect(await isUserBanned(db, officer.id)).toBe(false);
    expect(await isUserBanned(db, "inconnu")).toBe(false);
  });

  it("un banni ne redevient pas membre par une ancienne candidature", async () => {
    const officer = await createUser(db, "officer");
    const applicant = await createUser(db, "pending");
    const created = await submitApplication(db, applicant, input);
    // Bannissement brut, sans passer par moderateUser (la candidature reste en attente).
    await db.update(user).set({ status: "banned" }).where(eq(user.id, applicant.id));
    await reviewApplication(db, officer, created.id, "accepted");
    expect(await stateOf(applicant.id)).toEqual({ role: "pending", status: "banned" });
  });

  it("un joueur banni ou exclu ne change pas de rôle avant réintégration", async () => {
    const officer = await createUser(db, "officer");
    const member = await createUser(db, "member");
    await moderateUser(db, officer, member.id, "ban");
    await expectDomainError(setUserRole(db, officer, member.id, "member"), "not_active");

    await moderateUser(db, officer, member.id, "reinstate");
    expect(await stateOf(member.id)).toEqual({ role: "pending", status: "active" });
    await setUserRole(db, officer, member.id, "member");
    expect(await stateOf(member.id)).toEqual({ role: "member", status: "active" });
  });
});

describe("droits de sanction", () => {
  it("un officier ne sanctionne ni officier ni admin, un admin pas un autre admin", async () => {
    const officer = await createUser(db, "officer");
    const otherOfficer = await createUser(db, "officer");
    const admin = await createUser(db, "admin");
    const otherAdmin = await createUser(db, "admin");
    await expectDomainError(moderateUser(db, officer, otherOfficer.id, "kick"), "forbidden");
    await expectDomainError(moderateUser(db, officer, admin.id, "ban"), "forbidden");
    await expectDomainError(moderateUser(db, admin, otherAdmin.id, "ban"), "forbidden");
    await expectDomainError(moderateUser(db, admin, admin.id, "kick"), "forbidden");

    await moderateUser(db, admin, otherOfficer.id, "kick");
    expect(await stateOf(otherOfficer.id)).toEqual({ role: "pending", status: "kicked" });
  });

  it("un membre ne sanctionne personne", async () => {
    const member = await createUser(db, "member");
    const target = await createUser(db, "pending");
    await expectDomainError(moderateUser(db, member, target.id, "kick"), "forbidden");
    expect(await stateOf(target.id)).toEqual({ role: "pending", status: "active" });
  });

  it("refuse une action incohérente ou un joueur inconnu", async () => {
    const officer = await createUser(db, "officer");
    const member = await createUser(db, "member");
    await expectDomainError(moderateUser(db, officer, member.id, "reinstate"), "invalid_input");
    await moderateUser(db, officer, member.id, "ban");
    await expectDomainError(moderateUser(db, officer, member.id, "kick"), "invalid_input");
    await expectDomainError(moderateUser(db, officer, "inconnu", "kick"), "not_found");
  });
});
