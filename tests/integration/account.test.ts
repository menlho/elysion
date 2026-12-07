import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { randomBytes, randomUUID } from "node:crypto";
import { eq } from "drizzle-orm";
import type { Database } from "@/server/db";
import {
  account,
  application,
  auditLog,
  bannedIdentity,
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
import {
  deleteAccount,
  eraseBannedAccount,
  exportUserData,
  listProviderTokens,
  purgeExpiredData,
  refuseBannedSignup,
  unlinkBattlenet,
} from "@/server/account/repository";
import { moderateUser } from "@/server/members/repository";
import { getContactEmail, setContactEmail } from "@/server/settings/repository";
import { fingerprintWith } from "@/lib/security/fingerprint";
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

const fingerprint = fingerprintWith("integration-secret-0123456789abcdef");

describe("exportUserData", () => {
  it("rassemble toutes les données du joueur, sans aucun jeton", async () => {
    const { player } = await seededPlayer();
    const data = await exportUserData(db, player.id);
    expect(data.format).toBe("elysion-export/1");
    expect(data.profile).toMatchObject({ id: player.id, name: "Joueur complet", role: "officer" });
    expect(data.links.map((l) => l.provider).sort()).toEqual(["battlenet", "discord"]);
    expect(data.sessions).toHaveLength(1);
    expect(data.characters.map((c) => c.name)).toEqual(["Main", "Reroll"]);
    expect(data.professions).toHaveLength(2);
    expect(data.rosters.map((r) => r.size)).toEqual([10, 40]);
    expect(data.signups).toHaveLength(2);
    expect(data.applications[0]).toMatchObject({ battletag: "Joueur#1234", age: 30 });
    const text = JSON.stringify(data);
    for (const secret of ["enc-acc", "enc-ref", "enc-bnet"]) expect(text).not.toContain(secret);
    expect(text).not.toContain('"token"');
  });

  it("refuse un compte inconnu", async () => {
    await expectDomainError(exportUserData(db, randomUUID()), "not_found");
  });
});

describe("purgeExpiredData", () => {
  it("supprime candidatures traitées et audit de plus de 12 mois, garde le reste", async () => {
    const applicant = await createUser(db, "pending");
    const now = new Date("2030-06-01T00:00:00Z");
    const old = new Date("2029-05-01T00:00:00Z");
    const recent = new Date("2029-12-01T00:00:00Z");
    const base = {
      userId: applicant.id,
      characterName: "X",
      battletag: "X#1",
      age: 20,
      availability: "-",
      message: "-",
    };
    const [oldRejected, recentAccepted, oldPending] = await db
      .insert(application)
      .values([
        { ...base, status: "rejected" as const, reviewedAt: old },
        { ...base, status: "accepted" as const, reviewedAt: recent },
        { ...base, status: "pending" as const, createdAt: old, updatedAt: old },
      ])
      .returning();
    const [oldAudit, recentAudit] = await db
      .insert(auditLog)
      .values([
        { action: "test.old", createdAt: old },
        { action: "test.recent", createdAt: recent },
      ])
      .returning();

    const result = await purgeExpiredData(db, now);
    expect(result.applications).toBeGreaterThanOrEqual(1);
    expect(result.audits).toBeGreaterThanOrEqual(1);

    const left = await db
      .select({ id: application.id })
      .from(application)
      .where(eq(application.userId, applicant.id));
    expect(left.map((r) => r.id).sort()).toEqual([recentAccepted.id, oldPending.id].sort());
    expect(left.map((r) => r.id)).not.toContain(oldRejected.id);
    const audits = await db.select({ id: auditLog.id }).from(auditLog);
    expect(audits.map((a) => a.id)).toContain(recentAudit.id);
    expect(audits.map((a) => a.id)).not.toContain(oldAudit.id);
  });
});

describe("bannissement et effacement", () => {
  async function bannedPlayer() {
    const admin = await createUser(db, "admin");
    const target = await createUser(db, "member", "Banni");
    const discordId = `${Date.now()}${Math.floor(Math.random() * 1000)}`;
    await db.insert(account).values({
      id: randomUUID(),
      accountId: discordId,
      providerId: "discord",
      userId: target.id,
    });
    await moderateUser(db, admin, target.id, "ban", new Set(), fingerprint);
    return { admin, target, discordId };
  }

  async function isRemembered(discordId: string) {
    const rows = await db
      .select()
      .from(bannedIdentity)
      .where(eq(bannedIdentity.fingerprint, fingerprint(discordId)));
    return rows.length === 1;
  }

  it("un bannissement retient l'empreinte, une réintégration l'oublie", async () => {
    const { admin, target, discordId } = await bannedPlayer();
    expect(await isRemembered(discordId)).toBe(true);
    await moderateUser(db, admin, target.id, "reinstate", new Set(), fingerprint);
    expect(await isRemembered(discordId)).toBe(false);
  });

  it("un banni ne peut pas se supprimer lui-même", async () => {
    const { target } = await bannedPlayer();
    await expectDomainError(deleteAccount(db, target.id), "forbidden");
  });

  it("un admin efface un banni ; l'empreinte reste et bloque une réinscription", async () => {
    const { admin, target, discordId } = await bannedPlayer();
    const officer = await createUser(db, "officer");
    await expectDomainError(eraseBannedAccount(db, officer, target.id, fingerprint), "forbidden");
    await eraseBannedAccount(db, admin, target.id, fingerprint);
    expect(await db.select().from(user).where(eq(user.id, target.id))).toEqual([]);
    expect(await isRemembered(discordId)).toBe(true);

    // Réinscription avec le même Discord : le compte tout juste créé est effacé.
    const comeback = await createUser(db, "pending", "Revenant");
    expect(await refuseBannedSignup(db, { userId: comeback.id, discordId }, fingerprint)).toBe(
      true,
    );
    expect(await db.select().from(user).where(eq(user.id, comeback.id))).toEqual([]);

    // Un autre identifiant Discord passe.
    const newcomer = await createUser(db, "pending");
    expect(
      await refuseBannedSignup(db, { userId: newcomer.id, discordId: "999" }, fingerprint),
    ).toBe(false);
    expect(await db.select().from(user).where(eq(user.id, newcomer.id))).toHaveLength(1);
  });

  it("refuse d'effacer un joueur qui n'est pas banni", async () => {
    const admin = await createUser(db, "admin");
    const member = await createUser(db, "member");
    await expectDomainError(eraseBannedAccount(db, admin, member.id, fingerprint), "not_banned");
    await expectDomainError(eraseBannedAccount(db, admin, randomUUID(), fingerprint), "not_found");
  });
});

describe("e-mail de contact", () => {
  it("vaut elysion@gmail.com par défaut, modifiable par le seul compte protégé", async () => {
    const owner = await createUser(db, "admin");
    const otherAdmin = await createUser(db, "admin");
    const owners = new Set([owner.id]);
    expect(await getContactEmail(db)).toBe("elysion@gmail.com");

    await expectDomainError(setContactEmail(db, otherAdmin.id, "x@y.fr", owners), "forbidden");
    await expectDomainError(setContactEmail(db, owner.id, "pas-un-mail", owners), "invalid_input");

    await setContactEmail(db, owner.id, "guilde@elysion.fr", owners);
    expect(await getContactEmail(db)).toBe("guilde@elysion.fr");
    // Même valeur : aucune nouvelle entrée d'audit.
    await setContactEmail(db, owner.id, "guilde@elysion.fr", owners);
    const audit = await db
      .select()
      .from(auditLog)
      .where(eq(auditLog.action, "site.set_contact_email"));
    expect(audit).toHaveLength(1);
    expect(audit[0]).toMatchObject({
      actorId: owner.id,
      before: { value: "elysion@gmail.com" },
      after: { value: "guilde@elysion.fr" },
    });
  });
});
