import { and, eq, inArray, notInArray } from "drizzle-orm";
import { hasRole, type UserRole } from "@/lib/auth/roles";
import { canEditCharacterRole, isRoleAllowed, type CombatRole } from "@/lib/game/classes";
import { writeAudit } from "@/server/audit";
import type { Database } from "@/server/db";
import { character, user } from "@/server/db/schema";
import { DomainError } from "@/server/errors";
import type { ImportedCharacter } from "@/server/integrations/battlenet";

type Actor = { id: string; role: UserRole };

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

/**
 * Change le rôle de combat d'un personnage, dans la limite de ce que sa classe permet.
 * Le propriétaire peut toujours le faire ; un officier ou un admin le fait pour un membre
 * actif de la guilde, et l'action est alors tracée dans l'audit.
 */
export async function setCharacterRole(
  database: Database,
  actor: Actor,
  characterId: string,
  role: CombatRole,
) {
  await database.transaction(async (tx) => {
    const [row] = await tx
      .select({
        id: character.id,
        userId: character.userId,
        name: character.name,
        classSlug: character.classSlug,
        role: character.role,
        ownerRole: user.role,
        ownerStatus: user.status,
      })
      .from(character)
      .innerJoin(user, eq(user.id, character.userId))
      .where(eq(character.id, characterId))
      .for("update", { of: character })
      .limit(1);
    if (!row) throw new DomainError("not_found");
    const own = row.userId === actor.id;
    if (!canEditCharacterRole({ actorId: actor.id, actorRole: actor.role, ownerId: row.userId })) {
      throw new DomainError("character_not_owned");
    }
    if (!own) {
      if (row.ownerStatus !== "active") throw new DomainError("not_active");
      if (!hasRole(row.ownerRole, "member")) throw new DomainError("forbidden");
    }
    if (!isRoleAllowed(row.classSlug, role)) throw new DomainError("invalid_role");
    if (row.role === role) return;

    await tx.update(character).set({ role }).where(eq(character.id, row.id));
    if (!own) {
      await writeAudit(tx, {
        actorId: actor.id,
        action: "character.set_role",
        targetType: "character",
        targetId: row.id,
        before: { userId: row.userId, name: row.name, role: row.role },
        after: { userId: row.userId, name: row.name, role },
      });
    }
  });
}
