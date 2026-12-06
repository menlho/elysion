import { describe, expect, it } from "vitest";
import { parseCharacterRoleForm } from "@/lib/characters/schema";

function form(values: Record<string, string>) {
  const data = new FormData();
  for (const [k, v] of Object.entries(values)) data.set(k, v);
  return data;
}

describe("formulaire de rôle de personnage", () => {
  const id = "3f2b8c1e-4d5a-4b6c-9d7e-8f9a0b1c2d3e";

  it("accepte un identifiant et un rôle connus", () => {
    const parsed = parseCharacterRoleForm(form({ characterId: id, role: "tank" }));
    expect(parsed.success && parsed.data).toEqual({ characterId: id, role: "tank" });
  });

  it("refuse un rôle inconnu, un identifiant forgé ou un champ manquant", () => {
    expect(parseCharacterRoleForm(form({ characterId: id, role: "admin" })).success).toBe(false);
    expect(parseCharacterRoleForm(form({ characterId: "1 or 1=1", role: "dps" })).success).toBe(
      false,
    );
    expect(parseCharacterRoleForm(form({ characterId: id })).success).toBe(false);
  });
});
