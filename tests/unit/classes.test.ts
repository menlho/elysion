import { describe, expect, it } from "vitest";
import {
  classById,
  classBySlug,
  defaultRole,
  isRoleAllowed,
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
