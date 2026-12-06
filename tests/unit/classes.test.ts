import { describe, expect, it } from "vitest";
import {
  classById,
  classBySlug,
  defaultRole,
  canEditCharacterRole,
  hasRoleChoice,
  isRoleAllowed,
  rolesFor,
  WOW_CLASSES,
} from "@/lib/game/classes";

describe("classes", () => {
  it("couvre les neuf classes avec leurs couleurs officielles", () => {
    expect(WOW_CLASSES).toHaveLength(9);
    expect(classById(8)?.color).toBe("#3FC7EB");
    expect(classBySlug("druid")?.roles).toEqual(["tank", "heal", "dps"]);
    expect(classById(6)).toBeUndefined();
  });

  it("limite les rôles par classe", () => {
    expect(isRoleAllowed("mage", "tank")).toBe(false);
    expect(isRoleAllowed("priest", "heal")).toBe(true);
    expect(isRoleAllowed("inconnue", "dps")).toBe(false);
  });

  it("propose DPS par défaut, sinon le premier rôle possible", () => {
    expect(defaultRole("warrior")).toBe("dps");
    expect(defaultRole("inconnue")).toBe("dps");
  });
});

describe("changement de rôle d'un personnage", () => {
  it("ne propose un choix que si la classe a plusieurs rôles", () => {
    expect(rolesFor("paladin")).toEqual(["tank", "heal", "dps"]);
    expect(rolesFor("inconnue")).toEqual([]);
    expect(hasRoleChoice("mage")).toBe(false);
    expect(hasRoleChoice("warlock")).toBe(false);
    expect(hasRoleChoice("paladin")).toBe(true);
    expect(hasRoleChoice("priest")).toBe(true);
    expect(hasRoleChoice("inconnue")).toBe(false);
  });

  it("réserve le changement au propriétaire, aux officiers et aux admins", () => {
    const owner = "joueur";
    expect(canEditCharacterRole({ actorId: owner, actorRole: "pending", ownerId: owner })).toBe(
      true,
    );
    expect(canEditCharacterRole({ actorId: owner, actorRole: "member", ownerId: owner })).toBe(
      true,
    );
    expect(canEditCharacterRole({ actorId: "autre", actorRole: "member", ownerId: owner })).toBe(
      false,
    );
    expect(canEditCharacterRole({ actorId: "off", actorRole: "officer", ownerId: owner })).toBe(
      true,
    );
    expect(canEditCharacterRole({ actorId: "adm", actorRole: "admin", ownerId: owner })).toBe(true);
  });
});
