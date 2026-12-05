import { eq } from "drizzle-orm";
import { professionsSchema, sortProfessions, type ProfessionEntry } from "@/lib/game/professions";
import type { Database } from "@/server/db";
import { profession } from "@/server/db/schema";
import { DomainError } from "@/server/errors";

export async function listProfessions(
  database: Database,
  userId: string,
): Promise<ProfessionEntry[]> {
  const rows = await database
    .select({ slug: profession.slug, skill: profession.skill })
    .from(profession)
    .where(eq(profession.userId, userId));
  return sortProfessions(rows);
}

/** Remplace les métiers déclarés par le joueur lui-même. */
export async function saveProfessions(
  database: Database,
  userId: string,
  entries: readonly ProfessionEntry[],
) {
  // Revalidation côté dépôt : mêmes règles que le formulaire.
  const check = professionsSchema.safeParse(
    entries.map((e) => ({ slug: e.slug, skill: e.skill === null ? "" : String(e.skill) })),
  );
  if (!check.success) throw new DomainError("invalid_input");
  await database.transaction(async (tx) => {
    await tx.delete(profession).where(eq(profession.userId, userId));
    if (check.data.length > 0) {
      await tx.insert(profession).values(check.data.map((e) => ({ userId, ...e })));
    }
  });
}
