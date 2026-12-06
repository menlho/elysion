import { z } from "zod";
import { COMBAT_ROLES, type CombatRole } from "@/lib/game/classes";

/** Changement de rôle d'un personnage venu d'un formulaire. */
export const characterRoleSchema = z.object({
  characterId: z.uuid(),
  role: z.enum(COMBAT_ROLES as [CombatRole, ...CombatRole[]]),
});

export function parseCharacterRoleForm(formData: FormData) {
  return characterRoleSchema.safeParse({
    characterId: formData.get("characterId"),
    role: formData.get("role"),
  });
}
