import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { and, eq, sql } from "drizzle-orm";
import type { Database } from "@/server/db";
import { auditLog, character, profession, rosterMember, user } from "@/server/db/schema";
import { DomainError } from "@/server/errors";
import { listRosterMembers, moderateUser } from "@/server/members/repository";
import { listProfessions, saveProfessions } from "@/server/professions/repository";
import { findGuildMember, loadProfile } from "@/server/profile/repository";
import {
  getUserRosters,
  isInRoster,
  listRosterAssignments,
  setUserRosters,
} from "@/server/rosters/repository";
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

describe("rosters", () => {
  it("un officier affecte un membre à plusieurs rosters, avec journal", async () => {
    const officer = await createUser(db, "officer");
    const member = await createUser(db, "member");

    await setUserRosters(db, officer, member.id, [40, 10]);
    expect(await getUserRosters(db, member.id)).toEqual([10, 40]);
    expect(await isInRoster(db, member.id, 40)).toBe(true);
    expect(await isInRoster(db, member.id, 20)).toBe(false);

    await setUserRosters(db, officer, member.id, [20]);
    expect(await getUserRosters(db, member.id)).toEqual([20]);
    // Même sélection : aucune écriture ni journal.
    await setUserRosters(db, officer, member.id, [20]);

    const logs = await db
      .select()
      .from(auditLog)
      .where(and(eq(auditLog.actorId, officer.id), eq(auditLog.action, "user.set_rosters")));
    expect(logs).toHaveLength(2);
    expect(logs[0]).toMatchObject({
      targetId: member.id,
      before: { rosters: [] },
      after: { rosters: [10, 40] },
    });
    expect(logs[1]).toMatchObject({ before: { rosters: [10, 40] }, after: { rosters: [20] } });

    await setUserRosters(db, officer, member.id, []);
    expect(await getUserRosters(db, member.id)).toEqual([]);
  });

  it("un officier peut s'affecter lui-même", async () => {
    const officer = await createUser(db, "officer");
    await setUserRosters(db, officer, officer.id, [40]);
    expect(await getUserRosters(db, officer.id)).toEqual([40]);
  });

  it("refuse un membre, un compte en attente, un joueur exclu ou une taille inconnue", async () => {
    const officer = await createUser(db, "officer");
    const member = await createUser(db, "member");
    const pending = await createUser(db, "pending");
    const kicked = await createUser(db, "member");
    await db.update(user).set({ status: "kicked" }).where(eq(user.id, kicked.id));

    await expectDomainError(setUserRosters(db, member, member.id, [10]), "forbidden");
    await expectDomainError(setUserRosters(db, officer, pending.id, [10]), "forbidden");
    await expectDomainError(setUserRosters(db, officer, kicked.id, [10]), "not_active");
    await expectDomainError(setUserRosters(db, officer, "inconnu", [10]), "not_found");
    await expectDomainError(setUserRosters(db, officer, member.id, [25]), "invalid_input");
    await expectDomainError(setUserRosters(db, officer, member.id, [10, 10]), "invalid_input");
    expect(await getUserRosters(db, member.id)).toEqual([]);
  });

  it("la base refuse une taille de roster inconnue", async () => {
    const member = await createUser(db, "member");
    await expect(db.insert(rosterMember).values({ userId: member.id, size: 25 })).rejects.toThrow();
  });

  it("une sanction retire le joueur de ses rosters", async () => {
    const officer = await createUser(db, "officer");
    const member = await createUser(db, "member");
    await addToRoster(db, member.id, 10, 40);
    await moderateUser(db, officer, member.id, "kick");
    expect(await getUserRosters(db, member.id)).toEqual([]);
  });

  it("liste les membres actifs avec leur main et leurs rosters, triés par main", async () => {
    const zed = await createUser(db, "member", "discord-zed");
    const abel = await createUser(db, "officer", "discord-abel");
    const nobody = await createUser(db, "member", "discord-sans-perso");
    const pending = await createUser(db, "pending", "discord-attente");
    await db.insert(character).values([
      { userId: zed.id, name: "Zorn", classSlug: "rogue", level: 60, role: "dps", isMain: true },
      { userId: zed.id, name: "Alt", classSlug: "mage", level: 20, role: "dps", isMain: false },
      {
        userId: abel.id,
        name: "Abelia",
        classSlug: "druid",
        level: 58,
        role: "heal",
        isMain: true,
      },
    ]);
    await addToRoster(db, abel.id, 20, 10);

    const members = await listRosterMembers(db);
    const ids = members.map((m) => m.id);
    expect(ids).not.toContain(pending.id);
    expect(ids.indexOf(abel.id)).toBeLessThan(ids.indexOf(zed.id));
    // Les joueurs sans main passent après ceux qui en ont un.
    expect(ids.indexOf(zed.id)).toBeLessThan(ids.indexOf(nobody.id));
    expect(members.find((m) => m.id === abel.id)).toMatchObject({
      name: "discord-abel",
      main: { name: "Abelia", classSlug: "druid", level: 58 },
      rosters: [10, 20],
    });
    expect(members.find((m) => m.id === zed.id)).toMatchObject({
      main: { name: "Zorn" },
      rosters: [],
    });
    expect(members.find((m) => m.id === nobody.id)?.main).toBeNull();

    const assignments = await listRosterAssignments(db, [abel.id, zed.id]);
    expect(assignments.get(abel.id)).toEqual([10, 20]);
    expect(assignments.has(zed.id)).toBe(false);
    expect((await listRosterAssignments(db, [])).size).toBe(0);
  });
});

describe("métiers", () => {
  it("enregistre puis remplace les métiers du joueur", async () => {
    const member = await createUser(db, "pending");
    await saveProfessions(db, member.id, [
      { slug: "cooking", skill: null },
      { slug: "alchemy", skill: 250 },
    ]);
    expect(await listProfessions(db, member.id)).toEqual([
      { slug: "alchemy", skill: 250 },
      { slug: "cooking", skill: null },
    ]);
    await saveProfessions(db, member.id, [{ slug: "mining", skill: 300 }]);
    expect(await listProfessions(db, member.id)).toEqual([{ slug: "mining", skill: 300 }]);
    await saveProfessions(db, member.id, []);
    expect(await listProfessions(db, member.id)).toEqual([]);
  });

  it("refuse plus de deux principaux, un métier inconnu ou un niveau hors limites", async () => {
    const member = await createUser(db, "member");
    await expectDomainError(
      saveProfessions(db, member.id, [
        { slug: "alchemy", skill: null },
        { slug: "mining", skill: null },
        { slug: "tailoring", skill: null },
      ]),
      "invalid_input",
    );
    await expectDomainError(
      saveProfessions(db, member.id, [{ slug: "jewelcrafting", skill: null }]),
      "invalid_input",
    );
    await expectDomainError(
      saveProfessions(db, member.id, [{ slug: "alchemy", skill: 301 }]),
      "invalid_input",
    );
    await expect(
      db.execute(
        sql`insert into ${profession} (user_id, slug, skill) values (${member.id}, 'alchemy', 999)`,
      ),
    ).rejects.toThrow();
  });
});

describe("profils", () => {
  it("n'ouvre le profil que des membres actifs de la guilde", async () => {
    const member = await createUser(db, "member");
    const pending = await createUser(db, "pending");
    const kicked = await createUser(db, "member");
    await db.update(user).set({ status: "kicked" }).where(eq(user.id, kicked.id));
    expect(await findGuildMember(db, member.id)).toMatchObject({ id: member.id, role: "member" });
    expect(await findGuildMember(db, pending.id)).toBeNull();
    expect(await findGuildMember(db, kicked.id)).toBeNull();
    expect(await findGuildMember(db, "inconnu")).toBeNull();
  });

  it("assemble main, rosters, avatar et métiers (Battle.net d'abord, sinon saisie)", async () => {
    const member = await createUser(db, "member", "discord-prof");
    await db.insert(character).values({
      userId: member.id,
      name: "Elwen",
      classSlug: "priest",
      level: 60,
      role: "heal",
      isMain: true,
      realm: "Kirin Tor",
      surname: "Lumiève",
      bnetId: "678282",
    });
    await addToRoster(db, member.id, 40);
    await saveProfessions(db, member.id, [{ slug: "tailoring", skill: 250 }]);

    const seen: string[] = [];
    const manual = await loadProfile(db, member, async (main) => {
      seen.push(`${main.name}-${main.surname}#${main.bnetId}@${main.realm}`);
      return { avatarUrl: "https://render.worldofwarcraft.com/a.jpg", professions: null };
    });
    expect(seen).toEqual(["Elwen-Lumiève#678282@Kirin Tor"]);
    expect(manual).toMatchObject({
      name: "discord-prof",
      main: { name: "Elwen", classSlug: "priest", level: 60 },
      rosters: [40],
      avatarUrl: "https://render.worldofwarcraft.com/a.jpg",
      professions: [{ slug: "tailoring", skill: 250 }],
      autoProfessions: false,
    });

    const auto = await loadProfile(db, member, async () => ({
      avatarUrl: null,
      professions: [{ slug: "cooking", skill: 300 }],
    }));
    expect(auto).toMatchObject({
      professions: [{ slug: "cooking", skill: 300 }],
      autoProfessions: true,
      manualProfessions: [{ slug: "tailoring", skill: 250 }],
    });
  });

  it("ne consulte pas Battle.net sans personnage principal", async () => {
    const member = await createUser(db, "member");
    let calls = 0;
    const profile = await loadProfile(db, member, async () => {
      calls++;
      return { avatarUrl: null, professions: null };
    });
    expect(calls).toBe(0);
    expect(profile).toMatchObject({ main: null, avatarUrl: null, professions: [] });
  });
});
