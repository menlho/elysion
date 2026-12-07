import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { randomBytes, randomUUID } from "node:crypto";
import { eq } from "drizzle-orm";
import type { Database } from "@/server/db";
import {
  account,
  application,
  auditLog,
  character,
  profession,
  raidEvent,
  resource,
  rosterMember,
  session,
  signup,
  user,
} from "@/server/db/schema";
import { DomainError } from "@/server/errors";
import { deleteAccount, listProviderTokens, unlinkBattlenet } from "@/server/account/repository";
import { addToRoster, createUser, startDatabase } from "./helpers";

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

/**
 * Joueur complet : Discord et Battle.net liés, deux personnages, métiers, rosters,
 * inscriptions passée et à venir, candidature, session, et un raid qu'il a créé.
 */
async function seededPlayer() {
  const player = await createUser(db, "officer", "Joueur complet");
  await db.insert(account).values([
    {
      id: randomUUID(),
      accountId: `discord-${player.id}`,
      providerId: "discord",
      userId: player.id,
      accessToken: "enc-acc",
      refreshToken: "enc-ref",
    },
    {
      id: randomUUID(),
      accountId: `bnet-${player.id}`,
      providerId: "battlenet",
      userId: player.id,
      accessToken: "enc-bnet",
    },
  ]);
  const chars = await db
    .insert(character)
    .values([
      {
        userId: player.id,
        bnetId: `b1-${player.id}`,
        name: "Main",
        classSlug: "mage",
        level: 60,
        role: "dps" as const,
        isMain: true,
        bnetVerified: true,
      },
      {
        userId: player.id,
        bnetId: `b2-${player.id}`,
        name: "Reroll",
        classSlug: "priest",
        level: 60,
        role: "heal" as const,
        bnetVerified: true,
      },
    ])
    .returning();
  await db.insert(profession).values([
    { userId: player.id, slug: "alchemy", skill: 300 },
    { userId: player.id, slug: "cooking", skill: 150 },
  ]);
  await addToRoster(db, player.id, 10, 40);
  const [past, future] = await db
    .insert(raidEvent)
    .values([
      { instanceSlug: "onyxias-lair", startsAt: new Date(Date.now() - 86_400_000) },
      {
        instanceSlug: "onyxias-lair",
        startsAt: new Date(Date.now() + 86_400_000),
        createdBy: player.id,
      },
    ])
    .returning();
  await db.insert(signup).values([
    { eventId: past.id, userId: player.id, characterId: chars[0].id, status: "present" },
    { eventId: future.id, userId: player.id, characterId: chars[1].id, status: "bench" },
  ]);
  await db.insert(application).values({
    userId: player.id,
    characterName: "Main",
    battletag: "Joueur#1234",
    age: 30,
    availability: "Soirs",
    message: "Bonjour",
  });
  const [res] = await db
    .insert(resource)
    .values({ name: "Potion", createdBy: player.id })
    .returning();
  await db.insert(session).values({
    id: randomUUID(),
    token: randomBytes(16).toString("hex"),
    userId: player.id,
    expiresAt: new Date(Date.now() + 86_400_000),
  });
  return { player, future, resource: res };
}

describe("unlinkBattlenet", () => {
  it("retire le lien, les personnages, métiers, rosters et toutes les inscriptions", async () => {
    const { player, future } = await seededPlayer();
    const other = await createUser(db, "member");
    await addToRoster(db, other.id, 40);

    const summary = await unlinkBattlenet(db, player.id);
    expect(summary).toEqual({ characters: 2, signups: 2, professions: 2, rosters: 2 });

    const providers = await db
      .select({ providerId: account.providerId })
      .from(account)
      .where(eq(account.userId, player.id));
    expect(providers).toEqual([{ providerId: "discord" }]);
    expect(await db.select().from(character).where(eq(character.userId, player.id))).toEqual([]);
    expect(await db.select().from(signup).where(eq(signup.userId, player.id))).toEqual([]);
    expect(await db.select().from(profession).where(eq(profession.userId, player.id))).toEqual([]);
    expect(await db.select().from(rosterMember).where(eq(rosterMember.userId, player.id))).toEqual(
      [],
    );

    // Le compte, sa session, sa candidature et le raid qu'il a créé restent.
    const [kept] = await db.select().from(user).where(eq(user.id, player.id));
    expect(kept.role).toBe("officer");
    expect(await db.select().from(session).where(eq(session.userId, player.id))).toHaveLength(1);
    expect(
      await db.select().from(application).where(eq(application.userId, player.id)),
    ).toHaveLength(1);
    const [raid] = await db.select().from(raidEvent).where(eq(raidEvent.id, future.id));
    expect(raid.createdBy).toBe(player.id);
    // Les autres joueurs ne sont pas touchés.
    expect(
      await db.select().from(rosterMember).where(eq(rosterMember.userId, other.id)),
    ).toHaveLength(1);

    const [audit] = await db.select().from(auditLog).where(eq(auditLog.targetId, player.id));
    expect(audit).toMatchObject({
      actorId: player.id,
      action: "user.unlink_battlenet",
      after: summary,
    });
  });

  it("refuse si Battle.net n'est pas relié", async () => {
    const lonely = await createUser(db, "member");
    await expectDomainError(unlinkBattlenet(db, lonely.id), "not_found");
  });
});

describe("deleteAccount", () => {
  it("efface le compte et tout ce qui en dépend, garde les créations de la guilde", async () => {
    const { player, future, resource: res } = await seededPlayer();
    const tokens = await listProviderTokens(db, player.id);
    expect(tokens).toEqual(
      expect.arrayContaining([
        { providerId: "discord", accessToken: "enc-acc", refreshToken: "enc-ref" },
        { providerId: "battlenet", accessToken: "enc-bnet", refreshToken: null },
      ]),
    );

    await deleteAccount(db, player.id);

    expect(await db.select().from(user).where(eq(user.id, player.id))).toEqual([]);
    for (const [table, column] of [
      [account, account.userId],
      [session, session.userId],
      [character, character.userId],
      [profession, profession.userId],
      [rosterMember, rosterMember.userId],
      [signup, signup.userId],
      [application, application.userId],
    ] as const) {
      expect(await db.select().from(table).where(eq(column, player.id))).toEqual([]);
    }
    expect(await listProviderTokens(db, player.id)).toEqual([]);

    // Le raid et la ressource créés restent à la guilde, sans auteur.
    const [raid] = await db.select().from(raidEvent).where(eq(raidEvent.id, future.id));
    expect(raid.createdBy).toBeNull();
    const [kept] = await db.select().from(resource).where(eq(resource.id, res.id));
    expect(kept.createdBy).toBeNull();

    const audit = await db
      .select()
      .from(auditLog)
      .where(eq(auditLog.action, "user.delete_account"));
    expect(audit).toHaveLength(1);
    expect(audit[0]).toMatchObject({
      actorId: null,
      targetType: "user",
      targetId: player.id,
      before: { role: "officer" },
    });
  });

  it("refuse un compte inconnu", async () => {
    await expectDomainError(deleteAccount(db, randomUUID()), "not_found");
  });
});
