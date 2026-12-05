import { and, eq, inArray, notInArray } from "drizzle-orm";
import { isRoleAllowed, type CombatRole } from "@/lib/game/classes";
import type { Database } from "@/server/db";
import { character } from "@/server/db/schema";
import { DomainError } from "@/server/errors";
import type { ImportedCharacter } from "@/server/integrations/battlenet";

export type CharacterSelection = { bnetId: string; role: CombatRole };

export async function listCharacters(database: Database, userId: string) {
  return database
    .select()
    .from(character)
    .where(eq(character.userId, userId))
    .orderBy(character.name);
}

/**
 * Enregistre les personnages choisis parmi ceux importés de Battle.net.
 * Seuls des personnages réellement présents sur le compte Battle.net du joueur
 * peuvent être enregistrés ; le premier de la sélection devient le main.
 */
export async function saveImportedCharacters(
  database: Database,
  userId: string,
  imported: readonly ImportedCharacter[],
  selection: readonly CharacterSelection[],
  mainBnetId: string,
) {
  if (selection.length === 0 || selection.length > 10) throw new DomainError("invalid_input");
  const byId = new Map(imported.map((c) => [c.bnetId, c]));
  const selectedIds = new Set<string>();

  for (const choice of selection) {
    const found = byId.get(choice.bnetId);
    if (!found || selectedIds.has(choice.bnetId)) throw new DomainError("character_not_owned");
    if (!isRoleAllowed(found.classSlug, choice.role)) throw new DomainError("invalid_role");
    selectedIds.add(choice.bnetId);
  }
  if (!selectedIds.has(mainBnetId)) throw new DomainError("invalid_input");

  await database.transaction(async (tx) => {
    // Un personnage Battle.net appartient à un seul joueur du site.
    const taken = await tx
      .select({ bnetId: character.bnetId, userId: character.userId })
      .from(character)
      .where(inArray(character.bnetId, [...selectedIds]));
    if (taken.some((t) => t.userId !== userId)) throw new DomainError("character_not_owned");

    await tx.update(character).set({ isMain: false }).where(eq(character.userId, userId));

    for (const choice of selection) {
      const c = byId.get(choice.bnetId)!;
      const values = {
        userId,
        bnetId: c.bnetId,
        name: c.name,
        surname: c.surname,
        classSlug: c.classSlug,
        raceName: c.raceName,
        level: c.level,
        realm: c.realm,
        role: choice.role,
        isMain: c.bnetId === mainBnetId,
        bnetVerified: true,
      };
      await tx
        .insert(character)
        .values(values)
        .onConflictDoUpdate({ target: character.bnetId, set: values });
    }

    // Les personnages Battle.net non resélectionnés sont retirés du site.
    await tx
      .delete(character)
      .where(
        and(
          eq(character.userId, userId),
          eq(character.bnetVerified, true),
          notInArray(character.bnetId, [...selectedIds]),
        ),
      );
  });

  return listCharacters(database, userId);
}

export async function setCharacterRole(
  database: Database,
  userId: string,
  characterId: string,
  role: CombatRole,
) {
  const [row] = await database
    .select()
    .from(character)
    .where(and(eq(character.id, characterId), eq(character.userId, userId)))
    .limit(1);
  if (!row) throw new DomainError("character_not_owned");
  if (!isRoleAllowed(row.classSlug, role)) throw new DomainError("invalid_role");
  await database.update(character).set({ role }).where(eq(character.id, characterId));
}
