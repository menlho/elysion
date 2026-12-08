import { describe, expect, it } from "vitest";
import {
  arrangeGroups,
  countRoles,
  firstFreeInGroup,
  firstName,
  groupCount,
  groupOf,
  isRoleAllowed,
  mergeImport,
  moveSlot,
  slotIdentity,
  type GroupSlot,
  type PresentSignup,
} from "@/lib/raids/groups";

function slot(position: number, extra: Partial<GroupSlot> = {}): GroupSlot {
  return {
    position,
    classSlug: "mage",
    role: "dps",
    roleLocked: true,
    playerName: null,
    characterId: null,
    userId: null,
    ...extra,
  };
}

function player(position: number, userId: string, extra: Partial<GroupSlot> = {}): GroupSlot {
  return slot(position, {
    playerName: userId.toUpperCase(),
    characterId: `c-${userId}`,
    userId,
    ...extra,
  });
}

function present(userId: string, extra: Partial<PresentSignup> = {}): PresentSignup {
  return {
    userId,
    characterId: `c-${userId}`,
    characterName: userId.toUpperCase(),
    classSlug: "mage",
    role: "dps",
    ...extra,
  };
}

function statuses(entries: Record<string, "present" | "bench" | "absent">) {
  return new Map(Object.entries(entries));
}

describe("outils des groupes", () => {
  it("numérote les groupes de 5", () => {
    expect(groupOf(1)).toBe(1);
    expect(groupOf(5)).toBe(1);
    expect(groupOf(6)).toBe(2);
    expect(groupOf(40)).toBe(8);
    expect(groupCount(40)).toBe(8);
    expect(groupCount(10)).toBe(2);
  });

  it("garde le prénom seul, sans trait d'union ni surnom", () => {
    expect(firstName("Danà-White")).toBe("Danà");
    expect(firstName("Vandersen-Grinzanlaput")).toBe("Vandersen");
    expect(firstName("Karaba")).toBe("Karaba");
    expect(firstName("Lumen Doré")).toBe("Lumen");
    expect(firstName("  Titi  ")).toBe("Titi");
    expect(firstName("-x")).toBe("-x");
  });

  it("limite les rôles à ceux de la classe", () => {
    expect(isRoleAllowed("druid", "tank")).toBe(true);
    expect(isRoleAllowed("mage", "heal")).toBe(false);
  });

  it("identifie un joueur par son compte, sinon par son nom", () => {
    expect(slotIdentity({ userId: "u1", playerName: "X" })).toBe("user:u1");
    expect(slotIdentity({ userId: null, playerName: "Danà-White" })).toBe("name:danà-white");
    expect(slotIdentity({ userId: null, playerName: null })).toBeNull();
  });

  it("échange deux cases, ou déplace vers une case vide", () => {
    const moved = moveSlot([player(1, "a"), player(2, "b")], 1, 2);
    expect(moved.map((s) => [s.position, s.userId])).toEqual([
      [1, "b"],
      [2, "a"],
    ]);
    expect(moveSlot([player(1, "a")], 1, 7)[0].position).toBe(7);
    expect(moveSlot([player(1, "a")], 1, 1)[0].position).toBe(1);
  });

  it("trouve une case libre dans un groupe : vide d'abord, puis place à pourvoir", () => {
    const slots = [player(6, "a"), slot(7), player(8, "b"), player(9, "c"), player(10, "d")];
    expect(firstFreeInGroup(slots, 2)).toBe(7);
    expect(firstFreeInGroup([...slots, slot(1)], 1)).toBe(2);
    expect(firstFreeInGroup([player(6, "a"), player(7, "e"), ...slots.slice(2)], 2)).toBeNull();
  });

  it("compte les rôles des joueurs nommés et des présents hors groupes", () => {
    expect(
      countRoles(
        [player(1, "a", { role: "tank" }), slot(2, { role: "heal" }), slot(3, { playerName: "X" })],
        [present("z", { role: "heal" })],
      ),
    ).toEqual({ tank: 1, heal: 1, dps: 1 });
  });
});

describe("disposition des groupes", () => {
  it("place les inscrits « présent » sans case dans la première case vide, rôle du personnage", () => {
    const result = arrangeGroups({
      size: 40,
      slots: [player(1, "a")],
      signups: statuses({ a: "present", b: "present" }),
      present: [present("a"), present("b", { role: "dps" })],
    });
    expect(result.slots.map((s) => [s.position, s.userId, s.roleLocked])).toEqual([
      [1, "a", true],
      [2, "b", false],
    ]);
    expect(result.overflow).toEqual([]);
  });

  it("remplit d'abord une place à pourvoir de la même classe, avec le rôle prévu", () => {
    const result = arrangeGroups({
      size: 40,
      slots: [slot(1, { classSlug: "druid", role: "heal" }), slot(2, { classSlug: "mage" })],
      signups: statuses({ d: "present" }),
      present: [present("d", { classSlug: "druid", role: "tank" })],
    });
    expect(result.slots).toEqual([
      expect.objectContaining({ position: 1, userId: "d", role: "heal", roleLocked: true }),
      expect.objectContaining({ position: 2, playerName: null }),
    ]);
  });

  it("prend une place à pourvoir d'une autre classe quand le raid est plein", () => {
    const slots = Array.from({ length: 10 }, (_, i) =>
      i === 4 ? slot(5, { classSlug: "warrior", role: "tank" }) : player(i + 1, `p${i}`),
    );
    const signups = statuses(Object.fromEntries(slots.map((s) => [s.userId ?? "x", "present"])));
    signups.set("new", "present");
    const result = arrangeGroups({ size: 10, slots, signups, present: [present("new")] });
    expect(result.slots.find((s) => s.position === 5)).toMatchObject({
      userId: "new",
      role: "dps",
      roleLocked: false,
    });
  });

  it("met de côté les présents quand il n'y a plus aucune place", () => {
    const slots = Array.from({ length: 10 }, (_, i) => player(i + 1, `p${i}`));
    const result = arrangeGroups({
      size: 10,
      slots,
      signups: statuses({ extra: "present" }),
      present: [present("extra")],
    });
    expect(result.slots).toHaveLength(10);
    expect(result.overflow.map((p) => p.userId)).toEqual(["extra"]);
  });

  it("retire des groupes un joueur passé en bench ou absent", () => {
    const result = arrangeGroups({
      size: 40,
      slots: [player(1, "a"), player(2, "b"), slot(3, { playerName: "Pug" })],
      signups: statuses({ a: "bench", b: "absent" }),
      present: [],
    });
    expect(result.slots.map((s) => s.position)).toEqual([3]);
  });

  it("garde un joueur du site placé par l'import sans inscription", () => {
    const result = arrangeGroups({
      size: 40,
      slots: [player(4, "hors-roster")],
      signups: new Map(),
      present: [],
    });
    expect(result.slots.map((s) => s.userId)).toEqual(["hors-roster"]);
  });

  it("suit le nouveau personnage choisi par le joueur, au même endroit", () => {
    const result = arrangeGroups({
      size: 40,
      slots: [player(3, "a", { role: "heal", roleLocked: true })],
      signups: statuses({ a: "present" }),
      present: [
        present("a", {
          characterId: "alt",
          characterName: "Alt",
          classSlug: "warrior",
          role: "tank",
        }),
      ],
    });
    expect(result.slots).toEqual([
      expect.objectContaining({
        position: 3,
        characterId: "alt",
        playerName: "Alt",
        classSlug: "warrior",
        role: "tank",
        roleLocked: false,
      }),
    ]);
  });

  it("ne garde qu'une case par joueur et replace les cases hors de la taille du raid", () => {
    const result = arrangeGroups({
      size: 10,
      slots: [player(1, "a"), player(2, "a"), slot(12, { playerName: "Pug" }), slot(15)],
      signups: statuses({ a: "present" }),
      present: [present("a")],
    });
    expect(result.slots.map((s) => [s.position, s.userId ?? s.playerName])).toEqual([
      [1, "a"],
      [2, "Pug"],
    ]);
  });

  it("place les cases en attente avant les nouveaux inscrits", () => {
    const result = arrangeGroups({
      size: 40,
      slots: [],
      signups: statuses({ b: "present" }),
      present: [present("b")],
      pending: [
        { ...slot(0, { playerName: "Pug" }) },
        { ...slot(0) },
        { ...player(0, "gone") },
      ].map(({ position, ...rest }) => {
        void position;
        return rest;
      }),
    });
    expect(result.slots.map((s) => s.userId ?? s.playerName)).toEqual(["Pug", "gone", "b"]);
  });

  it("ignore une case en attente pour un joueur passé en bench ou déjà placé", () => {
    const { position, ...pendingA } = player(0, "a");
    void position;
    const result = arrangeGroups({
      size: 40,
      slots: [player(1, "b")],
      signups: statuses({ a: "bench", b: "present" }),
      present: [present("b")],
      pending: [pendingA, { ...pendingA, userId: "b", characterId: "c-b" }],
    });
    expect(result.slots.map((s) => s.userId)).toEqual(["b"]);
  });
});

describe("import prioritaire", () => {
  it("garde les cases de la chaîne et renvoie en attente les joueurs absents de la chaîne", () => {
    const current = [
      player(1, "a"),
      player(2, "b"),
      slot(3, { playerName: "Pug-Ancien" }),
      slot(4, { playerName: "Danà-White" }),
      slot(5),
    ];
    const imported = [
      player(1, "b"),
      slot(2, { playerName: "Danà-White", classSlug: "priest", role: "heal" }),
    ];
    const { slots, pending } = mergeImport(current, imported);
    expect(slots).toEqual(imported);
    expect(pending.map((s) => s.userId ?? s.playerName)).toEqual(["a", "Pug-Ancien"]);
  });

  it("reconnaît un joueur ajouté à la main sous le nom que l'import relie à un compte", () => {
    const { pending } = mergeImport(
      [slot(1, { playerName: "Karaba-Lasorcière" })],
      [player(5, "k", { playerName: "Karaba-Lasorcière" })],
    );
    expect(pending).toEqual([]);
  });

  it("replace les joueurs déplacés dans les trous, places à pourvoir de leur classe d'abord", () => {
    const merged = mergeImport(
      [player(1, "a", { classSlug: "priest", role: "heal" })],
      [
        player(1, "b"),
        slot(2, { classSlug: "mage" }),
        slot(3, { classSlug: "priest", role: "heal" }),
      ],
    );
    const result = arrangeGroups({
      size: 40,
      slots: merged.slots,
      signups: statuses({ a: "present", b: "present" }),
      present: [present("a", { classSlug: "priest", role: "heal" }), present("b")],
      pending: merged.pending,
    });
    expect(result.slots.map((s) => [s.position, s.userId])).toEqual([
      [1, "b"],
      [2, null],
      [3, "a"],
    ]);
  });
});
