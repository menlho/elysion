import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { and, eq } from "drizzle-orm";
import type { Database } from "@/server/db";
import { auditLog, character, raidEvent, raidSlot, signup, user } from "@/server/db/schema";
import { DomainError } from "@/server/errors";
import { deleteAccount, exportUserData } from "@/server/account/repository";
import { applyRaidImport, getRaidSlots, previewRaidImport } from "@/server/raids/import";
import { encodeLines } from "../support/ely1";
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

/** Membre avec un personnage ; les noms sont rendus uniques par test. */
async function player(
  name: string,
  surname: string | null,
  classSlug: string,
  {
    rosters = [40],
    role = "member",
  }: { rosters?: (10 | 20 | 40)[]; role?: "member" | "pending" } = {},
) {
  const member = await createUser(db, role);
  if (rosters.length > 0) await addToRoster(db, member.id, ...rosters);
  const [c] = await db
    .insert(character)
    .values({
      userId: member.id,
      name,
      surname,
      classSlug,
      level: 60,
      role: "dps",
      isMain: true,
    })
    .returning();
  return { member, character: c };
}

let seq = 0;
function unique(base: string) {
  seq += 1;
  return `${base}${String.fromCharCode(97 + (seq % 26))}${seq}`;
}

const HEADER = ["addon;ForeverElysion;0.11.0", "raid;onyxias-lair;2030-03-12T21:00;40"];

describe("import d'une composition depuis l'addon", () => {
  it("crée le raid, enregistre les groupes et inscrit présents les joueurs reconnus", async () => {
    const officer = await createUser(db, "officer");
    const tankName = unique("Karaba");
    const healName = unique("Lumen");
    const tank = await player(tankName, "Lasorcière", "warrior");
    const heal = await player(healName, "Doré", "priest");
    const outOfRoster = await player(unique("Hors"), "Roster", "mage", { rosters: [20] });
    const wrongClass = await player(unique("Mauvaise"), "Classe", "rogue");
    const pending = await player(unique("Attente"), "Compte", "mage", { role: "pending" });

    const raw = encodeLines([
      ...HEADER,
      "note;Pull à 21h15",
      `s;1;WARRIOR;T;${tankName}-Lasorcière`,
      `s;2;PRIEST;H;${healName.toUpperCase()}-doré`,
      `s;3;MAGE;D;${outOfRoster.character.name}-Roster`,
      `s;4;MAGE;D;${wrongClass.character.name}-Classe`,
      `s;5;MAGE;D;${pending.character.name}-Compte`,
      "s;6;MAGE;D;Inconnu-Dehors",
      "s;7;DRUID;H;",
    ]);

    const preview = await previewRaidImport(db, officer, { raw });
    expect(preview.ok).toBe(true);
    if (!preview.ok) return;
    expect(preview.preview.current).toBeNull();
    expect(preview.preview.slots.map((s) => s.status)).toEqual([
      "recognized",
      "recognized",
      "not_in_roster",
      "class_mismatch",
      "unknown",
      "unknown",
      "open",
    ]);
    // L'aperçu n'écrit rien.
    const before = await db.select().from(raidEvent);

    const { eventId, created } = await applyRaidImport(db, officer, { raw });
    expect(created).toBe(true);
    expect((await db.select().from(raidEvent)).length).toBe(before.length + 1);

    const [event] = await db.select().from(raidEvent).where(eq(raidEvent.id, eventId));
    expect(event).toMatchObject({
      instanceSlug: "onyxias-lair",
      startsAt: new Date("2030-03-12T20:00:00.000Z"),
      needTank: 1,
      needHeal: 2,
      needDps: 4,
      notes: "Pull à 21h15",
      createdBy: officer.id,
    });

    const slots = await getRaidSlots(db, eventId);
    expect(slots).toHaveLength(7);
    expect(slots[0]).toMatchObject({ position: 1, group: 1, userId: tank.member.id });
    expect(slots[2]).toMatchObject({ userId: outOfRoster.member.id });
    expect(slots[5]).toMatchObject({ playerName: "Inconnu-Dehors", userId: null });
    expect(slots[6]).toMatchObject({ position: 7, group: 2, playerName: null, classSlug: "druid" });

    const signups = await db.select().from(signup).where(eq(signup.eventId, eventId));
    expect(signups.map((s) => [s.userId, s.status, s.characterId]).sort()).toEqual(
      [
        [tank.member.id, "present", tank.character.id],
        [heal.member.id, "present", heal.character.id],
      ].sort(),
    );

    const [audit] = await db
      .select()
      .from(auditLog)
      .where(and(eq(auditLog.action, "raid.import"), eq(auditLog.targetId, eventId)));
    expect(audit.actorId).toBe(officer.id);
    expect(audit.after).toMatchObject({ addonVersion: "0.11.0", slots: 7 });
  });

  it("met à jour un raid existant, remplace la composition et garde les autres inscriptions", async () => {
    const officer = await createUser(db, "officer");
    const first = await player(unique("Premier"), "Joueur", "mage");
    const second = await player(unique("Second"), "Joueur", "mage");
    const benched = await player(unique("Banc"), "Joueur", "mage");
    const [event] = await db
      .insert(raidEvent)
      .values({
        instanceSlug: "onyxias-lair",
        startsAt: new Date("2030-04-01T19:00:00.000Z"),
        needTank: 2,
        needHeal: 8,
        needDps: 30,
        notes: "Notes du site",
      })
      .returning();
    await db.insert(signup).values([
      {
        eventId: event.id,
        userId: second.member.id,
        characterId: second.character.id,
        status: "bench",
      },
      {
        eventId: event.id,
        userId: benched.member.id,
        characterId: benched.character.id,
        status: "bench",
      },
    ]);

    await applyRaidImport(db, officer, {
      raw: encodeLines([...HEADER, `s;1;MAGE;D;${first.character.name}-Joueur`]),
      eventId: event.id,
      keepSchedule: true,
    });
    const raw = encodeLines([
      ...HEADER,
      "need;1;1;3",
      `s;2;MAGE;D;${second.character.name}-Joueur`,
      "s;8;MAGE;D;",
    ]);
    const preview = await previewRaidImport(db, officer, { raw, eventId: event.id });
    expect(preview.ok && preview.preview.current).toMatchObject({
      id: event.id,
      notes: "Notes du site",
      slotCount: 1,
    });

    // Garder le raid et la date du site : seuls besoins, note et composition changent.
    await applyRaidImport(db, officer, { raw, eventId: event.id, keepSchedule: true });
    const [updated] = await db.select().from(raidEvent).where(eq(raidEvent.id, event.id));
    expect(updated).toMatchObject({
      startsAt: new Date("2030-04-01T19:00:00.000Z"),
      needTank: 1,
      needHeal: 1,
      needDps: 3,
      notes: "Notes du site",
    });
    const slots = await getRaidSlots(db, event.id);
    expect(slots.map((s) => s.position)).toEqual([2, 8]);

    const status = async (userId: string) =>
      (
        await db
          .select({ status: signup.status })
          .from(signup)
          .where(and(eq(signup.eventId, event.id), eq(signup.userId, userId)))
      )[0]?.status;
    expect(await status(first.member.id)).toBe("present"); // inscrit au premier import, gardé
    expect(await status(second.member.id)).toBe("present"); // bench → présent
    expect(await status(benched.member.id)).toBe("bench"); // hors composition : inchangé

    // Sans « garder », la date de la chaîne remplace celle du site.
    await applyRaidImport(db, officer, { raw, eventId: event.id });
    const [moved] = await db.select().from(raidEvent).where(eq(raidEvent.id, event.id));
    expect(moved.startsAt).toEqual(new Date("2030-03-12T20:00:00.000Z"));
  });

  it("refuse une composition qui ne tient pas dans le raid gardé", async () => {
    const officer = await createUser(db, "officer");
    const [event] = await db
      .insert(raidEvent)
      .values({ instanceSlug: "barrow-deeps", startsAt: new Date("2030-05-01T19:00:00.000Z") })
      .returning();
    const raw = encodeLines(HEADER);
    await expectDomainError(
      applyRaidImport(db, officer, { raw, eventId: event.id, keepSchedule: true }),
      "import_size_mismatch",
    );
    // Sans garder, l'instance de la chaîne s'applique.
    await applyRaidImport(db, officer, { raw, eventId: event.id });
    const [updated] = await db.select().from(raidEvent).where(eq(raidEvent.id, event.id));
    expect(updated.instanceSlug).toBe("onyxias-lair");
  });

  it("marque un nom sans surnom ambigu, et reconnaît un nom unique", async () => {
    const officer = await createUser(db, "officer");
    const twin = unique("Jumeau");
    await player(twin, "Un", "mage");
    await player(twin, "Deux", "mage");
    const solo = await player(unique("Solo"), null, "mage");
    const raw = encodeLines([
      ...HEADER,
      `s;1;MAGE;D;${twin}`,
      `s;2;MAGE;D;${solo.character.name}-SurnomInconnuDuSite`,
    ]);
    const preview = await previewRaidImport(db, officer, { raw });
    expect(preview.ok && preview.preview.slots.map((s) => s.status)).toEqual([
      "ambiguous",
      "recognized",
    ]);
  });

  it("réserve l'import aux officiers et refuse une chaîne invalide", async () => {
    const member = await createUser(db, "member");
    const officer = await createUser(db, "officer");
    const raw = encodeLines(HEADER);
    await expectDomainError(previewRaidImport(db, member, { raw }), "forbidden");
    await expectDomainError(applyRaidImport(db, member, { raw }), "forbidden");
    await expectDomainError(applyRaidImport(db, officer, { raw: "ELY1:abc" }), "invalid_import");
    const preview = await previewRaidImport(db, officer, { raw: "nimporte quoi" });
    expect(preview).toEqual({ ok: false, error: { code: "not_elysion" } });
    await expectDomainError(
      previewRaidImport(db, officer, { raw, eventId: "00000000-0000-4000-8000-000000000000" }),
      "not_found",
    );
  });

  it("supprime la composition avec le raid et délie un personnage supprimé", async () => {
    const officer = await createUser(db, "officer");
    const p = await player(unique("Ephemere"), "Joueur", "mage");
    const { eventId } = await applyRaidImport(db, officer, {
      raw: encodeLines([...HEADER, `s;1;MAGE;D;${p.character.name}-Joueur`]),
    });
    await db.delete(user).where(eq(user.id, p.member.id));
    const [slot] = await db.select().from(raidSlot).where(eq(raidSlot.eventId, eventId));
    expect(slot.characterId).toBeNull();
    await db.delete(raidEvent).where(eq(raidEvent.id, eventId));
    expect(await db.select().from(raidSlot).where(eq(raidSlot.eventId, eventId))).toEqual([]);
  });

  it("efface le nom du joueur de la composition quand il supprime son compte", async () => {
    const officer = await createUser(db, "officer");
    const p = await player(unique("Partant"), "Joueur", "mage");
    const { eventId } = await applyRaidImport(db, officer, {
      raw: encodeLines([
        ...HEADER,
        `s;1;MAGE;D;${p.character.name}-Joueur`,
        "s;2;MAGE;D;Autre-Nom",
      ]),
    });
    const exported = await exportUserData(db, p.member.id);
    expect(exported.raidSlots).toEqual([
      expect.objectContaining({ position: 1, playerName: `${p.character.name}-Joueur` }),
    ]);
    await deleteAccount(db, p.member.id);
    const slots = await getRaidSlots(db, eventId);
    expect(slots.map((s) => [s.position, s.playerName, s.userId])).toEqual([
      [1, null, null],
      [2, "Autre-Nom", null],
    ]);
  });
});
