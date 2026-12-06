import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { eq } from "drizzle-orm";
import type { Database } from "@/server/db";
import { auditLog, character, raidEvent, signup } from "@/server/db/schema";
import { isShareCode } from "@/lib/raids/share";
import { DomainError } from "@/server/errors";
import {
  saveImportedCharacters,
  setCharacterRole,
  listCharacters,
} from "@/server/characters/repository";
import {
  createRaid,
  getRaidShare,
  getRaidWithRoster,
  listUpcomingRaids,
  setRaidCancelled,
  updateRaid,
  upsertSignup,
} from "@/server/raids/repository";
import { listRosterMembers, setUserRole } from "@/server/members/repository";
import type { ImportedCharacter } from "@/server/integrations/battlenet";
import { addToRoster, createUser, startDatabase } from "./helpers";

let db: Database;
let stop: () => Promise<void>;

beforeAll(async () => {
  ({ db, stop } = await startDatabase());
});
afterAll(async () => stop?.());

const tomorrow = () => new Date(Date.now() + 24 * 3600 * 1000);

function imported(id: string, classSlug = "warrior", name = `Perso${id}`): ImportedCharacter {
  return {
    bnetId: id,
    name,
    surname: null,
    level: 60,
    classSlug,
    raceName: "Humain",
    realm: "PvP",
  };
}

async function expectDomainError(promise: Promise<unknown>, code: string) {
  await expect(promise).rejects.toBeInstanceOf(DomainError);
  await expect(promise).rejects.toMatchObject({ code });
}

describe("personnages", () => {
  it("enregistre seulement des personnages du compte Battle.net, avec un main", async () => {
    const member = await createUser(db, "member");
    const chars = await saveImportedCharacters(
      db,
      member.id,
      [imported("100"), imported("101", "priest")],
      [
        { bnetId: "100", role: "tank" },
        { bnetId: "101", role: "heal" },
      ],
      "101",
    );
    expect(chars).toHaveLength(2);
    expect(chars.find((c) => c.isMain)?.bnetId).toBe("101");
    expect(chars.every((c) => c.bnetVerified)).toBe(true);
  });

  it("refuse un personnage absent du compte Battle.net", async () => {
    const member = await createUser(db, "member");
    await expectDomainError(
      saveImportedCharacters(
        db,
        member.id,
        [imported("200")],
        [{ bnetId: "999", role: "dps" }],
        "999",
      ),
      "character_not_owned",
    );
  });

  it("refuse un rôle impossible pour la classe", async () => {
    const member = await createUser(db, "member");
    await expectDomainError(
      saveImportedCharacters(
        db,
        member.id,
        [imported("300", "mage")],
        [{ bnetId: "300", role: "tank" }],
        "300",
      ),
      "invalid_role",
    );
  });

  it("empêche de s'approprier le personnage d'un autre joueur", async () => {
    const a = await createUser(db, "member");
    const b = await createUser(db, "member");
    await saveImportedCharacters(
      db,
      a.id,
      [imported("400")],
      [{ bnetId: "400", role: "dps" }],
      "400",
    );
    await expectDomainError(
      saveImportedCharacters(db, b.id, [imported("400")], [{ bnetId: "400", role: "dps" }], "400"),
      "character_not_owned",
    );
  });

  it("retire les personnages désélectionnés et change de main", async () => {
    const member = await createUser(db, "member");
    const all = [imported("500"), imported("501")];
    await saveImportedCharacters(
      db,
      member.id,
      all,
      [
        { bnetId: "500", role: "dps" },
        { bnetId: "501", role: "dps" },
      ],
      "500",
    );
    const after = await saveImportedCharacters(
      db,
      member.id,
      all,
      [{ bnetId: "501", role: "dps" }],
      "501",
    );
    expect(after.map((c) => [c.bnetId, c.isMain])).toEqual([["501", true]]);
  });

  it("ne modifie le rôle que de ses propres personnages", async () => {
    const owner = await createUser(db, "member");
    const other = await createUser(db, "member");
    const [c] = await saveImportedCharacters(
      db,
      owner.id,
      [imported("600", "druid")],
      [{ bnetId: "600", role: "dps" }],
      "600",
    );
    await setCharacterRole(db, owner.id, c.id, "heal");
    expect((await listCharacters(db, owner.id))[0].role).toBe("heal");
    await expectDomainError(setCharacterRole(db, other.id, c.id, "tank"), "character_not_owned");
  });
});

describe("raids", () => {
  const input = () => ({
    instanceSlug: "onyxias-lair",
    startsAt: tomorrow(),
    needTank: 2,
    needHeal: 8,
    needDps: 30,
    notes: "Consommables conseillés",
  });

  it("un officier crée, modifie et annule un raid, avec audit", async () => {
    const officer = await createUser(db, "officer");
    const raid = await createRaid(db, officer, input());
    await updateRaid(db, officer, raid.id, { ...input(), needTank: 3, needDps: 29 });
    await setRaidCancelled(db, officer, raid.id, true);

    const logs = await db.select().from(auditLog).where(eq(auditLog.targetId, raid.id));
    expect(logs.map((l) => l.action).sort()).toEqual(["raid.cancel", "raid.create", "raid.update"]);
    const visible = await listUpcomingRaids(db);
    expect(visible.find((r) => r.id === raid.id)).toBeUndefined();
    const withCancelled = await listUpcomingRaids(db, { includeCancelled: true });
    expect(withCancelled.find((r) => r.id === raid.id)?.status).toBe("cancelled");
  });

  it("un membre ou un compte en attente ne peut pas créer de raid", async () => {
    for (const role of ["member", "pending"] as const) {
      const actor = await createUser(db, role);
      await expectDomainError(createRaid(db, actor, input()), "forbidden");
    }
  });

  it("seuls officiers et admins modifient un raid, avec l'état avant et après dans l'audit", async () => {
    const officer = await createUser(db, "officer");
    const raid = await createRaid(db, officer, input());
    for (const role of ["member", "pending"] as const) {
      const actor = await createUser(db, role);
      await expectDomainError(
        updateRaid(db, actor, raid.id, { ...input(), notes: "Piraté" }),
        "forbidden",
      );
    }
    const admin = await createUser(db, "admin");
    const updated = await updateRaid(db, admin, raid.id, { ...input(), notes: "Départ 20 h 45" });
    expect(updated.notes).toBe("Départ 20 h 45");

    const [log] = await db
      .select()
      .from(auditLog)
      .where(eq(auditLog.targetId, raid.id))
      .then((rows) => rows.filter((r) => r.action === "raid.update"));
    expect(log.actorId).toBe(admin.id);
    expect(log.before).toMatchObject({ notes: "Consommables conseillés" });
    expect(log.after).toMatchObject({ notes: "Départ 20 h 45" });
  });

  it("refuse de modifier un raid inexistant", async () => {
    const officer = await createUser(db, "officer");
    await expectDomainError(
      updateRaid(db, officer, "00000000-0000-4000-8000-000000000000", input()),
      "not_found",
    );
  });

  it("refuse un raid inconnu ou des besoins supérieurs à sa taille", async () => {
    const officer = await createUser(db, "officer");
    await expectDomainError(
      createRaid(db, officer, { ...input(), instanceSlug: "naxxramas" }),
      "invalid_input",
    );
    await expectDomainError(
      createRaid(db, officer, { ...input(), instanceSlug: "barrow-deeps", needDps: 30 }),
      "invalid_input",
    );
  });
});

describe("inscriptions", () => {
  async function setup() {
    const officer = await createUser(db, "officer");
    const raid = await createRaid(db, officer, {
      instanceSlug: "barrow-deeps",
      startsAt: tomorrow(),
      needTank: 1,
      needHeal: 2,
      needDps: 7,
      notes: null,
    });
    const member = await createUser(db, "member", "Membre");
    const id = String(Math.floor(Math.random() * 1e9));
    const [char] = await saveImportedCharacters(
      db,
      member.id,
      [imported(id, "paladin")],
      [{ bnetId: id, role: "heal" }],
      id,
    );
    await addToRoster(db, member.id, 10);
    return { raid, member, char };
  }

  it("refuse un membre hors du roster de la taille du raid", async () => {
    const { raid, member, char } = await setup();
    const officer = await createUser(db, "officer");
    const big = await createRaid(db, officer, {
      instanceSlug: "onyxias-lair",
      startsAt: tomorrow(),
      needTank: 1,
      needHeal: 1,
      needDps: 1,
      notes: null,
    });
    // Affecté au roster 10 seulement : Onyxia (40) lui est fermée.
    await expectDomainError(
      upsertSignup(db, member, {
        eventId: big.id,
        characterId: char.id,
        status: "present",
        comment: null,
      }),
      "not_in_roster",
    );
    await addToRoster(db, member.id, 40);
    await upsertSignup(db, member, {
      eventId: big.id,
      characterId: char.id,
      status: "present",
      comment: null,
    });
    expect(raid.instanceSlug).toBe("barrow-deeps");
  });

  it("un membre s'inscrit puis change de statut (une seule ligne)", async () => {
    const { raid, member, char } = await setup();
    await upsertSignup(db, member, {
      eventId: raid.id,
      characterId: char.id,
      status: "present",
      comment: null,
    });
    await upsertSignup(db, member, {
      eventId: raid.id,
      characterId: char.id,
      status: "bench",
      comment: "Retard",
    });
    const rows = await db.select().from(signup).where(eq(signup.eventId, raid.id));
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({ status: "bench", comment: "Retard" });

    const [listed] = (await listUpcomingRaids(db)).filter((r) => r.id === raid.id);
    expect(listed.roster).toEqual([
      expect.objectContaining({
        userName: "Membre",
        classSlug: "paladin",
        role: "heal",
        status: "bench",
      }),
    ]);
  });

  it("ferme les inscriptions à l'heure du raid", async () => {
    const { raid, member, char } = await setup();
    await expectDomainError(
      upsertSignup(
        db,
        member,
        { eventId: raid.id, characterId: char.id, status: "present", comment: null },
        new Date(raid.startsAt.getTime() + 1000),
      ),
      "signup_closed",
    );
  });

  it("refuse les inscriptions sur un raid annulé", async () => {
    const { raid, member, char } = await setup();
    const officer = await createUser(db, "officer");
    await setRaidCancelled(db, officer, raid.id, true);
    await expectDomainError(
      upsertSignup(db, member, {
        eventId: raid.id,
        characterId: char.id,
        status: "present",
        comment: null,
      }),
      "signup_closed",
    );
  });

  it("refuse un compte en attente et le personnage d'un autre", async () => {
    const { raid, char } = await setup();
    const pending = await createUser(db, "pending");
    await expectDomainError(
      upsertSignup(db, pending, {
        eventId: raid.id,
        characterId: char.id,
        status: "present",
        comment: null,
      }),
      "forbidden",
    );
    const thief = await createUser(db, "member");
    await expectDomainError(
      upsertSignup(db, thief, {
        eventId: raid.id,
        characterId: char.id,
        status: "present",
        comment: null,
      }),
      "character_not_owned",
    );
  });
});

describe("lien court de partage", () => {
  it("chaque raid reçoit un code unique, stable à la modification", async () => {
    const officer = await createUser(db, "officer");
    const input = {
      instanceSlug: "onyxias-lair",
      startsAt: tomorrow(),
      needTank: 1,
      needHeal: 1,
      needDps: 1,
      notes: null,
    };
    const a = await createRaid(db, officer, input);
    const b = await createRaid(db, officer, input);
    expect(isShareCode(a.shareCode)).toBe(true);
    expect(a.shareCode).not.toBe(b.shareCode);
    const updated = await updateRaid(db, officer, a.id, { ...input, notes: "Modifié" });
    expect(updated.shareCode).toBe(a.shareCode);
  });

  it("donne le raid, sa date et ses inscrits (présents + bench), sans nom de joueur", async () => {
    const officer = await createUser(db, "officer");
    const startsAt = tomorrow();
    const raid = await createRaid(db, officer, {
      instanceSlug: "barrow-deeps",
      startsAt,
      needTank: 1,
      needHeal: 1,
      needDps: 1,
      notes: "Secret",
    });
    for (const [i, status] of (["present", "bench", "absent"] as const).entries()) {
      const member = await createUser(db, "member");
      const id = `share-${i}-${Math.floor(Math.random() * 1e9)}`;
      const [char] = await saveImportedCharacters(
        db,
        member.id,
        [imported(id)],
        [{ bnetId: id, role: "dps" }],
        id,
      );
      await addToRoster(db, member.id, 10);
      await upsertSignup(db, member, {
        eventId: raid.id,
        characterId: char.id,
        status,
        comment: null,
      });
    }

    const share = await getRaidShare(db, raid.shareCode);
    expect(share).toEqual({
      id: raid.id,
      instanceSlug: "barrow-deeps",
      startsAt,
      status: "scheduled",
      signedUp: 2,
    });

    await setRaidCancelled(db, officer, raid.id, true);
    expect((await getRaidShare(db, raid.shareCode))?.status).toBe("cancelled");
  });

  it("renvoie null pour un code inconnu ou mal formé", async () => {
    expect(await getRaidShare(db, "zzzzzzzz")).toBeNull();
    expect(await getRaidShare(db, "' or 1=1 --")).toBeNull();
  });

  it("refuse deux raids avec le même code", async () => {
    const officer = await createUser(db, "officer");
    const raid = await createRaid(db, officer, {
      instanceSlug: "barrow-deeps",
      startsAt: tomorrow(),
      needTank: 0,
      needHeal: 0,
      needDps: 0,
      notes: null,
    });
    await expect(
      db.insert(raidEvent).values({
        instanceSlug: "barrow-deeps",
        startsAt: tomorrow(),
        shareCode: raid.shareCode,
      }),
    ).rejects.toThrow();
  });
});

describe("rôles", () => {
  it("un officier valide un compte en attente, mais ne nomme pas d'officier", async () => {
    const officer = await createUser(db, "officer");
    const pending = await createUser(db, "pending", "Nouveau");
    await setUserRole(db, officer, pending.id, "member");
    expect((await listRosterMembers(db)).some((m) => m.id === pending.id)).toBe(true);
    await expectDomainError(setUserRole(db, officer, pending.id, "officer"), "forbidden");
  });

  it("seul un admin nomme officiers et admins, jamais lui-même", async () => {
    const admin = await createUser(db, "admin");
    const member = await createUser(db, "member");
    await setUserRole(db, admin, member.id, "officer");
    const logs = await db.select().from(auditLog).where(eq(auditLog.targetId, member.id));
    expect(logs[0]).toMatchObject({
      action: "user.set_role",
      before: { role: "member" },
      after: { role: "officer" },
    });
    await expectDomainError(setUserRole(db, admin, admin.id, "member"), "forbidden");
  });

  it("un membre ne peut rien attribuer", async () => {
    const member = await createUser(db, "member");
    const pending = await createUser(db, "pending");
    await expectDomainError(setUserRole(db, member, pending.id, "member"), "forbidden");
  });
});

describe("contraintes de base", () => {
  it("interdit deux mains pour un même joueur", async () => {
    const member = await createUser(db, "member");
    await db.insert(character).values({
      userId: member.id,
      name: "A",
      classSlug: "mage",
      level: 60,
      role: "dps",
      isMain: true,
    });
    await expect(
      db.insert(character).values({
        userId: member.id,
        name: "B",
        classSlug: "mage",
        level: 60,
        role: "dps",
        isMain: true,
      }),
    ).rejects.toThrow();
  });

  it("interdit un niveau hors 1-60", async () => {
    const member = await createUser(db, "member");
    await expect(
      db
        .insert(character)
        .values({ userId: member.id, name: "X", classSlug: "mage", level: 61, role: "dps" }),
    ).rejects.toThrow();
  });
});

describe("page d'un raid", () => {
  it("donne le raid et son roster, annulé compris, mais pas un raid archivé", async () => {
    const officer = await createUser(db, "officer");
    const member = await createUser(db, "member");
    const bnetId = `page-${Math.floor(Math.random() * 1e9)}`;
    const [char] = await saveImportedCharacters(
      db,
      member.id,
      [imported(bnetId, "priest", "Lumen")],
      [{ bnetId, role: "heal" }],
      bnetId,
    );
    await addToRoster(db, member.id, 10);
    const raid = await createRaid(db, officer, {
      instanceSlug: "barrow-deeps",
      startsAt: tomorrow(),
      needTank: 1,
      needHeal: 2,
      needDps: 3,
      notes: "Rendez-vous à 20 h 45",
    });
    await upsertSignup(db, member, {
      eventId: raid.id,
      characterId: char.id,
      status: "bench",
      comment: "En retard",
    });

    const page = await getRaidWithRoster(db, raid.id);
    expect(page).toMatchObject({ id: raid.id, needHeal: 2, notes: "Rendez-vous à 20 h 45" });
    expect(page?.roster).toEqual([
      {
        userId: member.id,
        userName: member.name,
        characterId: char.id,
        characterName: "Lumen",
        classSlug: "priest",
        role: "heal",
        status: "bench",
        comment: "En retard",
      },
    ]);

    // Annulé : la page reste accessible pour afficher l'annulation.
    await setRaidCancelled(db, officer, raid.id, true);
    expect((await getRaidWithRoster(db, raid.id))?.status).toBe("cancelled");

    // Archivé : il n'est plus visible que dans les archives du panel.
    await db.update(raidEvent).set({ archivedAt: new Date() }).where(eq(raidEvent.id, raid.id));
    expect(await getRaidWithRoster(db, raid.id)).toBeNull();
  });

  it("renvoie null pour un raid inconnu", async () => {
    expect(await getRaidWithRoster(db, "00000000-0000-4000-8000-000000000000")).toBeNull();
  });
});
