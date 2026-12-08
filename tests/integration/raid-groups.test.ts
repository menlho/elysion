import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { and, asc, eq } from "drizzle-orm";
import type { CombatRole } from "@/lib/game/classes";
import type { Database } from "@/server/db";
import { auditLog, character, raidEvent, raidSlot, signup } from "@/server/db/schema";
import { DomainError } from "@/server/errors";
import { setCharacterRole } from "@/server/characters/repository";
import {
  addGuestPlayer,
  getRaidGroups,
  moveGroupSlot,
  placePlayer,
  removeGroupSlot,
  setGroupSlotRole,
} from "@/server/raids/groups";
import { applyRaidImport } from "@/server/raids/import";
import { updateRaid, upsertSignup } from "@/server/raids/repository";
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

let seq = 0;
function unique(base: string) {
  seq += 1;
  return `${base}${String.fromCharCode(97 + (seq % 26))}${seq}`;
}

/** Membre du roster 40 avec un ou plusieurs personnages (le premier est son main). */
async function member(
  classSlug = "mage",
  role: CombatRole = "dps",
  extra: { classSlug: string; role: CombatRole }[] = [],
) {
  const u = await createUser(db, "member");
  await addToRoster(db, u.id, 40, 10);
  const chars = [];
  for (const [i, c] of [{ classSlug, role }, ...extra].entries()) {
    const [row] = await db
      .insert(character)
      .values({
        userId: u.id,
        name: unique("Joueur"),
        classSlug: c.classSlug,
        level: 60,
        role: c.role,
        isMain: i === 0,
      })
      .returning();
    chars.push(row);
  }
  return { user: u, chars, main: chars[0] };
}

async function raid(instanceSlug = "onyxias-lair") {
  const [row] = await db
    .insert(raidEvent)
    .values({
      instanceSlug,
      startsAt: new Date(Date.now() + 7 * 86400_000),
      needTank: 2,
      needHeal: 8,
      needDps: 30,
    })
    .returning();
  return row;
}

async function slots(eventId: string) {
  return db
    .select()
    .from(raidSlot)
    .where(eq(raidSlot.eventId, eventId))
    .orderBy(asc(raidSlot.position));
}

async function signUp(
  m: Awaited<ReturnType<typeof member>>,
  eventId: string,
  status: "present" | "bench" | "absent" = "present",
  characterId = m.main.id,
) {
  await upsertSignup(
    db,
    { id: m.user.id, role: "member" },
    { eventId, characterId, status, comment: null },
  );
}

async function audits(eventId: string, action: string) {
  return db
    .select()
    .from(auditLog)
    .where(and(eq(auditLog.targetId, eventId), eq(auditLog.action, action)));
}

describe("groupes remplis par les inscriptions du site", () => {
  it("place un inscrit présent, suit son personnage, libère la case en bench", async () => {
    const event = await raid();
    const a = await member("druid", "tank", [{ classSlug: "priest", role: "heal" }]);
    const b = await member();

    await signUp(a, event.id);
    await signUp(b, event.id);
    let rows = await slots(event.id);
    expect(rows.map((r) => [r.position, r.characterId, r.roleLocked])).toEqual([
      [1, a.main.id, false],
      [2, b.main.id, false],
    ]);

    // Changement de personnage : même case, nouveau personnage et son rôle.
    await signUp(a, event.id, "present", a.chars[1].id);
    rows = await slots(event.id);
    expect(rows[0]).toMatchObject({ position: 1, characterId: a.chars[1].id, role: "heal" });

    // Bench : la case se libère, l'inscription reste.
    await signUp(a, event.id, "bench");
    rows = await slots(event.id);
    expect(rows.map((r) => r.position)).toEqual([2]);

    const view = await getRaidGroups(db, event.id, event.instanceSlug);
    expect(view.slots).toEqual([
      expect.objectContaining({ position: 2, kind: "player", userId: b.user.id }),
    ]);
    expect(view.counts).toEqual({ tank: 0, heal: 0, dps: 1 });
    expect(view.groups).toBe(8);
  });

  it("une case non fixée suit le rôle du personnage changé depuis les paramètres", async () => {
    const event = await raid();
    const d = await member("druid", "tank");
    await signUp(d, event.id);
    await setCharacterRole(db, { id: d.user.id, role: "member" }, d.main.id, "heal");
    const view = await getRaidGroups(db, event.id, event.instanceSlug);
    expect(view.slots[0]).toMatchObject({ role: "heal", roleLocked: false });
    expect(view.counts.heal).toBe(1);
  });

  it("change d'instance : les joueurs au-delà de la nouvelle taille sont replacés", async () => {
    const event = await raid();
    const officer = await createUser(db, "officer");
    const players = [];
    for (let i = 0; i < 3; i += 1) {
      const m = await member();
      await signUp(m, event.id);
      players.push(m);
    }
    await moveGroupSlot(db, officer, { eventId: event.id, from: 3, to: 40 });
    expect((await slots(event.id)).map((r) => r.position)).toEqual([1, 2, 40]);
    await updateRaid(db, officer, event.id, {
      instanceSlug: "barrow-deeps",
      startsAt: event.startsAt,
      needTank: 1,
      needHeal: 2,
      needDps: 7,
      notes: null,
    });
    expect((await slots(event.id)).map((r) => r.position)).toEqual([1, 2, 3]);
  });
});

describe("import prioritaire sur les inscriptions", () => {
  it("place la chaîne, replace les inscrits déplacés dans les trous et garde les NI", async () => {
    const officer = await createUser(db, "officer");
    const event = await raid();
    const siteOnly = await member("priest", "heal");
    const inString = await member("warrior", "tank");
    await signUp(siteOnly, event.id);
    await signUp(inString, event.id);
    await addGuestPlayer(db, officer, {
      eventId: event.id,
      name: "Ancien-Pug",
      classSlug: "rogue",
      role: "dps",
    });
    expect((await slots(event.id)).map((r) => r.position)).toEqual([1, 2, 3]);

    const raw = encodeLines([
      "addon;ForeverElysion;0.11.0",
      `raid;onyxias-lair;2030-03-12T21:00;40`,
      `s;1;MAGE;D;Inconnu-Total`,
      `s;2;PRIEST;H;`,
      `s;6;WARRIOR;D;${inString.main.name}`,
    ]);
    await applyRaidImport(db, officer, { raw, eventId: event.id, keepSchedule: true });

    const rows = await slots(event.id);
    const at = (p: number) => rows.find((r) => r.position === p);
    // La chaîne gagne : son rôle (D) remplace celui du personnage, à la case 6.
    expect(at(6)).toMatchObject({ characterId: inString.main.id, role: "dps", roleLocked: true });
    expect(at(1)).toMatchObject({ playerName: "Inconnu-Total", characterId: null });
    // Le prêtre du site remplit la place à pourvoir de sa classe, avec le rôle prévu.
    expect(at(2)).toMatchObject({ characterId: siteOnly.main.id, role: "heal" });
    // Le NI ajouté à la main est replacé dans le premier trou.
    expect(at(3)).toMatchObject({ playerName: "Ancien-Pug", characterId: null });
    expect(rows).toHaveLength(4);

    const [log] = await audits(event.id, "raid.import");
    expect(log.after).toMatchObject({ kept: 2, overflow: 0 });
  });

  it("une nouvelle inscription après l'import remplit une place à pourvoir", async () => {
    const officer = await createUser(db, "officer");
    const event = await raid();
    const raw = encodeLines([
      "addon;ForeverElysion;0.11.0",
      `raid;onyxias-lair;2030-03-12T21:00;40`,
      `s;1;MAGE;D;Pug-Un`,
      `s;7;SHAMAN;H;`,
    ]);
    await applyRaidImport(db, officer, { raw, eventId: event.id, keepSchedule: true });
    const shaman = await member("shaman", "dps");
    await signUp(shaman, event.id);
    const rows = await slots(event.id);
    expect(rows.find((r) => r.position === 7)).toMatchObject({
      characterId: shaman.main.id,
      role: "heal",
    });
  });
});

describe("organisation des groupes par les officiers", () => {
  it("déplace, échange et trace dans l'audit", async () => {
    const officer = await createUser(db, "officer");
    const event = await raid();
    const a = await member();
    const b = await member();
    await signUp(a, event.id);
    await signUp(b, event.id);

    await moveGroupSlot(db, officer, { eventId: event.id, from: 1, to: 2 });
    let rows = await slots(event.id);
    expect(rows.map((r) => r.characterId)).toEqual([b.main.id, a.main.id]);
    await moveGroupSlot(db, officer, { eventId: event.id, from: 2, to: 12 });
    rows = await slots(event.id);
    expect(rows.map((r) => r.position)).toEqual([1, 12]);
    // Même case : rien n'est écrit.
    await moveGroupSlot(db, officer, { eventId: event.id, from: 12, to: 12 });
    expect(await audits(event.id, "raid.groups.move")).toHaveLength(2);

    await expectDomainError(
      moveGroupSlot(db, officer, { eventId: event.id, from: 5, to: 6 }),
      "not_found",
    );
    await expectDomainError(
      moveGroupSlot(db, officer, { eventId: event.id, from: 1, to: 41 }),
      "invalid_input",
    );
    await expectDomainError(
      moveGroupSlot(db, { id: a.user.id, role: "member" }, { eventId: event.id, from: 1, to: 2 }),
      "forbidden",
    );
    await expectDomainError(
      moveGroupSlot(db, officer, { eventId: crypto.randomUUID(), from: 1, to: 2 }),
      "not_found",
    );
  });

  it("change le rôle dans le groupe, limité aux rôles de la classe", async () => {
    const officer = await createUser(db, "officer");
    const event = await raid();
    const d = await member("druid", "tank");
    await signUp(d, event.id);
    await setGroupSlotRole(db, officer, { eventId: event.id, position: 1, role: "heal" });
    expect((await slots(event.id))[0]).toMatchObject({ role: "heal", roleLocked: true });
    // Rôle fixé : il ne suit plus le personnage.
    await setCharacterRole(db, { id: d.user.id, role: "member" }, d.main.id, "dps");
    expect((await getRaidGroups(db, event.id, event.instanceSlug)).slots[0].role).toBe("heal");
    await setGroupSlotRole(db, officer, { eventId: event.id, position: 1, role: "heal" });
    expect(await audits(event.id, "raid.groups.role")).toHaveLength(1);

    const m = await member("mage");
    await signUp(m, event.id);
    await expectDomainError(
      setGroupSlotRole(db, officer, { eventId: event.id, position: 2, role: "tank" }),
      "invalid_role",
    );
    await expectDomainError(
      setGroupSlotRole(db, officer, { eventId: event.id, position: 9, role: "dps" }),
      "not_found",
    );
  });

  it("ajoute un joueur sans compte (NI), refuse un doublon et un groupe plein", async () => {
    const officer = await createUser(db, "officer");
    const event = await raid("barrow-deeps");
    const { position } = await addGuestPlayer(db, officer, {
      eventId: event.id,
      name: "  Danà-White ",
      classSlug: "warrior",
      role: "tank",
      group: 2,
    });
    expect(position).toBe(6);
    expect((await slots(event.id))[0]).toMatchObject({
      position: 6,
      playerName: "Danà-White",
      characterId: null,
      roleLocked: true,
    });
    const view = await getRaidGroups(db, event.id, event.instanceSlug);
    expect(view.slots[0]).toMatchObject({ kind: "guest", name: "Danà" });

    await expectDomainError(
      addGuestPlayer(db, officer, {
        eventId: event.id,
        name: "danà-white",
        classSlug: "mage",
        role: "dps",
      }),
      "duplicate_player",
    );
    for (let i = 0; i < 4; i += 1) {
      await addGuestPlayer(db, officer, {
        eventId: event.id,
        name: `Pug${i}`,
        classSlug: "mage",
        role: "dps",
        group: 2,
      });
    }
    await expectDomainError(
      addGuestPlayer(db, officer, {
        eventId: event.id,
        name: "Pug5",
        classSlug: "mage",
        role: "dps",
        group: 2,
      }),
      "group_full",
    );
    await expectDomainError(
      addGuestPlayer(db, officer, {
        eventId: event.id,
        name: "Pug6",
        classSlug: "mage",
        role: "dps",
        group: 3,
      }),
      "invalid_input",
    );
    await expectDomainError(
      addGuestPlayer(db, officer, { eventId: event.id, name: " ", classSlug: "mage", role: "dps" }),
      "invalid_input",
    );
    await expectDomainError(
      addGuestPlayer(db, officer, { eventId: event.id, name: "X", classSlug: "monk", role: "dps" }),
      "invalid_input",
    );
    await expectDomainError(
      addGuestPlayer(db, officer, {
        eventId: event.id,
        name: "X",
        classSlug: "mage",
        role: "heal",
      }),
      "invalid_role",
    );
    // Sans groupe : première place libre (groupe 1).
    const auto = await addGuestPlayer(db, officer, {
      eventId: event.id,
      name: "Auto",
      classSlug: "mage",
      role: "dps",
    });
    expect(auto.position).toBe(1);
    expect(await audits(event.id, "raid.groups.add_guest")).toHaveLength(6);
  });

  it("retire un NI ou un joueur du site (qui perd son inscription)", async () => {
    const officer = await createUser(db, "officer");
    const event = await raid();
    const a = await member();
    await signUp(a, event.id);
    await addGuestPlayer(db, officer, {
      eventId: event.id,
      name: "Pug",
      classSlug: "mage",
      role: "dps",
    });

    await removeGroupSlot(db, officer, { eventId: event.id, position: 2 });
    await removeGroupSlot(db, officer, { eventId: event.id, position: 1 });
    expect(await slots(event.id)).toEqual([]);
    expect(await db.select().from(signup).where(eq(signup.eventId, event.id))).toEqual([]);
    expect(await audits(event.id, "raid.groups.remove")).toHaveLength(2);
    await expectDomainError(
      removeGroupSlot(db, officer, { eventId: event.id, position: 1 }),
      "not_found",
    );
  });

  it("change le statut d'un joueur et le place directement sur une case", async () => {
    const officer = await createUser(db, "officer");
    const event = await raid();
    const a = await member();
    const b = await member();
    await signUp(a, event.id);

    // Non inscrit → présent, posé en case 1 : l'occupant est échangé.
    await placePlayer(db, officer, {
      eventId: event.id,
      userId: b.user.id,
      status: "present",
      position: 1,
    });
    let rows = await slots(event.id);
    expect(rows.map((r) => [r.position, r.characterId])).toEqual([
      [1, b.main.id],
      [2, a.main.id],
    ]);

    // Présent → bench : la case se libère.
    await placePlayer(db, officer, { eventId: event.id, userId: a.user.id, status: "bench" });
    rows = await slots(event.id);
    expect(rows.map((r) => r.position)).toEqual([1]);

    // Bench → présent sans case précise : première place libre.
    await placePlayer(db, officer, { eventId: event.id, userId: a.user.id, status: "present" });
    expect((await slots(event.id)).map((r) => r.position)).toEqual([1, 2]);

    // Retiré : plus d'inscription ni de case.
    await placePlayer(db, officer, { eventId: event.id, userId: a.user.id, status: "none" });
    expect((await slots(event.id)).map((r) => r.position)).toEqual([1]);
    await expectDomainError(
      placePlayer(db, officer, { eventId: event.id, userId: a.user.id, status: "none" }),
      "not_found",
    );
    await expectDomainError(
      placePlayer(db, officer, {
        eventId: event.id,
        userId: a.user.id,
        status: "present",
        position: 41,
      }),
      "invalid_input",
    );
  });

  it("retire un joueur du site placé par l'import sans inscription", async () => {
    const officer = await createUser(db, "officer");
    const event = await raid();
    const outside = await createUser(db, "member");
    const [c] = await db
      .insert(character)
      .values({
        userId: outside.id,
        name: unique("Hors"),
        classSlug: "mage",
        level: 60,
        role: "dps",
      })
      .returning();
    await db.insert(raidSlot).values({
      eventId: event.id,
      position: 4,
      classSlug: "mage",
      role: "dps",
      playerName: c.name,
      characterId: c.id,
    });
    await placePlayer(db, officer, { eventId: event.id, userId: outside.id, status: "none" });
    expect(await slots(event.id)).toEqual([]);
    expect(await audits(event.id, "raid.groups.remove")).toHaveLength(1);
  });

  it("met les présents en trop hors groupes, sans les perdre", async () => {
    const officer = await createUser(db, "officer");
    const event = await raid("barrow-deeps");
    for (let i = 0; i < 10; i += 1) {
      await addGuestPlayer(db, officer, {
        eventId: event.id,
        name: `Plein${i}`,
        classSlug: "mage",
        role: "dps",
      });
    }
    const late = await member();
    await signUp(late, event.id);
    const view = await getRaidGroups(db, event.id, event.instanceSlug);
    expect(view.slots).toHaveLength(10);
    expect(view.overflow).toEqual([expect.objectContaining({ userId: late.user.id })]);
    expect(view.counts.dps).toBe(11);
    await expectDomainError(
      placePlayer(db, officer, {
        eventId: event.id,
        userId: late.user.id,
        status: "present",
        position: 1,
      }),
      "group_full",
    );
  });
});
