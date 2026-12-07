"use server";
import { cookies, headers } from "next/headers";
import { symmetricDecrypt } from "better-auth/crypto";
import { z } from "zod";
import { parseDeleteAccountForm, parseUnlinkBattlenetForm } from "@/lib/account/schema";
import { parseContactEmailForm } from "@/lib/settings/schema";
import { parseCharacterRoleForm } from "@/lib/characters/schema";
import { COMBAT_ROLES } from "@/lib/game/classes";
import { parseProfessionsForm } from "@/lib/game/professions";
import { runAction, langFrom } from "@/server/action-utils";
import { adminDiscordIds, serverEnv } from "@/env";
import { deleteAccount, listProviderTokens, unlinkBattlenet } from "@/server/account/repository";
import { auth } from "@/server/auth";
import { getBattlenetAccessToken } from "@/server/auth/battlenet";
import { getViewAs, requireActionRole } from "@/server/auth/session";
import { saveImportedCharacters, setCharacterRole } from "@/server/characters/repository";
import { db } from "@/server/db";
import { DomainError } from "@/server/errors";
import { fetchForeverCharacters } from "@/server/integrations/battlenet";
import { revokeProviderTokens } from "@/server/integrations/oauth-revoke";
import { findOwnerIds } from "@/server/members/owners";
import { saveProfessions } from "@/server/professions/repository";
import { setContactEmail } from "@/server/settings/repository";
import { VIEW_AS_COOKIE } from "@/server/view-as/token";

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

/**
 * Délie Battle.net : retire le lien et tout ce qui en dépend (personnages, inscriptions,
 * métiers, rosters). Le compte Discord reste ouvert.
 */
export async function unlinkBattlenetAction(formData: FormData) {
  const lang = langFrom(formData);
  await runAction(
    `/${lang}/compte/parametres`,
    async () => {
      const current = await requireActionRole("pending");
      // Jamais pendant un aperçu : on agirait sur le compte affiché, pas sur le sien.
      if (await getViewAs()) throw new DomainError("forbidden");
      if (!parseUnlinkBattlenetForm(formData).success) throw new DomainError("invalid_input");
      await unlinkBattlenet(db(), current.id);
    },
    { ok: { delie: "1" } },
  );
}

/** Cookies de session Better Auth (avec ou sans préfixe « __Secure- ») et cookie d'aperçu. */
const AUTH_COOKIE = /^(__Secure-)?better-auth\./;

/**
 * Supprime définitivement le compte du joueur connecté : révoque l'accès Discord,
 * efface toutes ses données (liens Discord et Battle.net compris) et ferme ses sessions.
 */
export async function deleteAccountAction(formData: FormData) {
  const lang = langFrom(formData);
  await runAction(
    `/${lang}/compte/parametres`,
    async () => {
      const current = await requireActionRole("pending");
      if (await getViewAs()) throw new DomainError("forbidden");
      if (!parseDeleteAccountForm(formData, lang).success) throw new DomainError("invalid_input");

      const database = db();
      const env = serverEnv();
      // Révocation au mieux : une panne chez Discord ne bloque pas l'effacement.
      const context = await auth().$context;
      await revokeProviderTokens(await listProviderTokens(database, current.id), {
        decrypt: (value) => symmetricDecrypt({ key: context.secretConfig, data: value }),
        discord:
          env.DISCORD_CLIENT_ID && env.DISCORD_CLIENT_SECRET
            ? { clientId: env.DISCORD_CLIENT_ID, clientSecret: env.DISCORD_CLIENT_SECRET }
            : null,
      });
      await deleteAccount(database, current.id);

      const jar = await cookies();
      for (const { name } of jar.getAll()) {
        // Un cookie « __Secure- » ne s'efface qu'avec l'attribut Secure.
        if (AUTH_COOKIE.test(name) || name === VIEW_AS_COOKIE) {
          jar.delete({ name, path: "/", secure: name.startsWith("__Secure-") });
        }
      }
    },
    { ok: { compte: "supprime" }, successPath: `/${lang}/connexion` },
  );
}

/** E-mail de contact affiché dans la page Confidentialité : réservé au compte admin protégé. */
export async function setContactEmailAction(formData: FormData) {
  const lang = langFrom(formData);
  await runAction(
    `/${lang}/compte/parametres`,
    async () => {
      const current = await requireActionRole("admin");
      if (await getViewAs()) throw new DomainError("forbidden");
      const parsed = parseContactEmailForm(formData);
      if (!parsed.success) throw new DomainError("invalid_input");
      const database = db();
      const owners = await findOwnerIds(database, adminDiscordIds(serverEnv()));
      await setContactEmail(database, current.id, parsed.data.email, owners);
    },
    { ok: { contact: "1" } },
  );
}
