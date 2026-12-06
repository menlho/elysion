"use server";
import { headers } from "next/headers";
import { z } from "zod";
import { parseCharacterRoleForm } from "@/lib/characters/schema";
import { COMBAT_ROLES } from "@/lib/game/classes";
import { parseProfessionsForm } from "@/lib/game/professions";
import { runAction, langFrom } from "@/server/action-utils";
import { getBattlenetAccessToken } from "@/server/auth/battlenet";
import { getViewAs, requireActionRole } from "@/server/auth/session";
import { saveImportedCharacters, setCharacterRole } from "@/server/characters/repository";
import { db } from "@/server/db";
import { DomainError } from "@/server/errors";
import { fetchForeverCharacters } from "@/server/integrations/battlenet";
import { saveProfessions } from "@/server/professions/repository";

const bnetId = z.string().regex(/^\d{1,20}$/);

export async function saveCharactersAction(formData: FormData) {
  const lang = langFrom(formData);
  await runAction(`/${lang}/compte/parametres`, async () => {
    const current = await requireActionRole("pending");
    // La session Battle.net est celle de l'admin réel : jamais pendant un aperçu.
    if (await getViewAs()) throw new DomainError("forbidden");

    const selected = formData.getAll("character").map(String);
    const parsed = z
      .object({
        selected: z.array(bnetId).min(1).max(10),
        main: bnetId,
        roles: z.record(z.string(), z.enum(COMBAT_ROLES as [string, ...string[]])),
      })
      .safeParse({
        selected,
        main: String(formData.get("main") ?? ""),
        roles: Object.fromEntries(selected.map((id) => [id, String(formData.get(`role-${id}`))])),
      });
    if (!parsed.success) throw new DomainError("invalid_input");

    // Les personnages sont relus depuis Battle.net côté serveur : le formulaire ne fait que choisir.
    let imported;
    try {
      const token = await getBattlenetAccessToken(await headers());
      imported = await fetchForeverCharacters(token, {
        locale: lang === "fr" ? "fr_FR" : "en_GB",
      });
    } catch {
      throw new DomainError("battlenet_unavailable");
    }

    await saveImportedCharacters(
      db(),
      current.id,
      imported,
      parsed.data.selected.map((id) => ({
        bnetId: id,
        role: parsed.data.roles[id] as (typeof COMBAT_ROLES)[number],
      })),
      parsed.data.main,
    );
  });
}

export async function saveProfessionsAction(formData: FormData) {
  const lang = langFrom(formData);
  await runAction(`/${lang}/compte/parametres`, async () => {
    const current = await requireActionRole("pending");
    const parsed = parseProfessionsForm(formData);
    if (!parsed.success) throw new DomainError("invalid_input");
    await saveProfessions(db(), current.id, parsed.data);
  });
}

/** Le joueur change le rôle d'un de ses personnages, sans repasser par Battle.net. */
export async function setOwnCharacterRoleAction(formData: FormData) {
  const lang = langFrom(formData);
  await runAction(`/${lang}/compte/parametres`, async () => {
    const current = await requireActionRole("pending");
    const parsed = parseCharacterRoleForm(formData);
    if (!parsed.success) throw new DomainError("invalid_input");
    await setCharacterRole(db(), current, parsed.data.characterId, parsed.data.role);
  });
}
