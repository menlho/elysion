import { z } from "zod";
import { classById } from "@/lib/game/classes";

/**
 * API profil Battle.net pour WoW Forever (région EU).
 *
 * L'espace de noms `profile-forever-eu` n'est pas encore documenté par Blizzard :
 * le parsing est volontairement tolérant (champs facultatifs, éléments invalides ignorés).
 */
export const BATTLENET_API = "https://eu.api.blizzard.com";
export const FOREVER_PROFILE_NAMESPACE = "profile-forever-eu";

const named = z.object({ id: z.number().optional(), name: z.string().optional() }).loose();

const apiCharacterSchema = z
  .object({
    id: z.union([z.number(), z.string()]),
    name: z.string().min(1).max(24),
    surname: z.string().max(24).nullish(),
    level: z.number().int().min(1).max(60),
    playable_class: named.extend({ id: z.number() }),
    playable_race: named.nullish(),
    realm: z.object({ name: z.string().optional(), slug: z.string().optional() }).loose().nullish(),
  })
  .loose();

const profileSchema = z
  .object({
    wow_accounts: z
      .array(z.object({ characters: z.array(z.unknown()).default([]) }).loose())
      .default([]),
  })
  .loose();

export type ImportedCharacter = {
  bnetId: string;
  name: string;
  surname: string | null;
  level: number;
  classSlug: string;
  raceName: string | null;
  realm: string | null;
};

/** Transforme la réponse brute de l'API en personnages exploitables. */
export function parseForeverProfile(payload: unknown): ImportedCharacter[] {
  const profile = profileSchema.safeParse(payload);
  if (!profile.success) return [];

  const characters: ImportedCharacter[] = [];
  for (const account of profile.data.wow_accounts) {
    for (const raw of account.characters) {
      const parsed = apiCharacterSchema.safeParse(raw);
      if (!parsed.success) continue;
      const c = parsed.data;
      const wowClass = classById(c.playable_class.id);
      if (!wowClass) continue;
      characters.push({
        bnetId: String(c.id),
        name: c.name,
        surname: c.surname ?? null,
        level: c.level,
        classSlug: wowClass.slug,
        raceName: c.playable_race?.name ?? null,
        realm: c.realm?.name ?? c.realm?.slug ?? null,
      });
    }
  }
  return characters.sort((a, b) => b.level - a.level || a.name.localeCompare(b.name));
}

export class BattlenetError extends Error {
  constructor(
    message: string,
    readonly status?: number,
  ) {
    super(message);
    this.name = "BattlenetError";
  }
}

/** Récupère les personnages Forever du compte Battle.net lié. */
export async function fetchForeverCharacters(
  accessToken: string,
  { locale = "fr_FR", fetchImpl = fetch }: { locale?: string; fetchImpl?: typeof fetch } = {},
): Promise<ImportedCharacter[]> {
  const url = new URL("/profile/user/wow", BATTLENET_API);
  url.searchParams.set("namespace", FOREVER_PROFILE_NAMESPACE);
  url.searchParams.set("locale", locale);

  let response: Response;
  try {
    response = await fetchImpl(url, {
      headers: { Authorization: `Bearer ${accessToken}`, Accept: "application/json" },
      signal: AbortSignal.timeout(8000),
      cache: "no-store",
    });
  } catch {
    throw new BattlenetError("Battle.net injoignable");
  }

  if (response.status === 404) return [];
  if (!response.ok) throw new BattlenetError("Réponse Battle.net invalide", response.status);

  return parseForeverProfile(await response.json());
}
