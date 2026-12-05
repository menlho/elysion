import { z } from "zod";
import { BLIZZARD_RENDER_ORIGIN } from "@/lib/security/csp";
import { professionById, type ProfessionEntry } from "@/lib/game/professions";
import { BATTLENET_API, FOREVER_PROFILE_NAMESPACE } from "@/server/integrations/battlenet";
import { appToken, type BlizzardCredentials } from "@/server/integrations/blizzard-token";

/**
 * Données publiques d'un personnage (armurerie Battle.net) : avatar et métiers.
 *
 * L'API profil de WoW Classic fournit l'avatar (character-media). Les métiers ne sont
 * documentés que pour la version actuelle du jeu : on les tente, et le joueur peut les
 * saisir lui-même quand Blizzard ne les donne pas.
 */
export const AVATAR_ORIGIN = BLIZZARD_RENDER_ORIGIN;
const TIMEOUT_MS = 6000;

/** Slug de royaume Blizzard : minuscules, sans accent ni apostrophe, espaces en tirets. */
export function realmSlug(realm: string): string {
  return realm
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase()
    .replace(/['’]/g, "")
    .trim()
    .replace(/\s+/g, "-")
    .replace(/[^a-z0-9-]/g, "");
}

const mediaSchema = z
  .object({
    assets: z.array(z.object({ key: z.string(), value: z.string() }).loose()).default([]),
    avatar_url: z.string().optional(),
  })
  .loose();

/** URL de l'avatar, seulement si elle pointe vers le serveur d'images de Blizzard. */
export function parseCharacterMedia(payload: unknown): string | null {
  const parsed = mediaSchema.safeParse(payload);
  if (!parsed.success) return null;
  const url =
    parsed.data.assets.find((a) => a.key === "avatar")?.value ?? parsed.data.avatar_url ?? null;
  if (!url) return null;
  try {
    const u = new URL(url);
    return u.origin === AVATAR_ORIGIN && u.protocol === "https:" ? u.toString() : null;
  } catch {
    return null;
  }
}

const skillLine = z
  .object({
    profession: z.object({ id: z.number().int() }).loose(),
    skill_points: z.number().int().optional(),
    tiers: z.array(z.object({ skill_points: z.number().int().optional() }).loose()).optional(),
  })
  .loose();

const professionsSchema = z
  .object({
    primaries: z.array(z.unknown()).default([]),
    secondaries: z.array(z.unknown()).default([]),
  })
  .loose();

/** Métiers connus du référentiel, avec leur niveau quand il est lisible. */
export function parseCharacterProfessions(payload: unknown): ProfessionEntry[] {
  const parsed = professionsSchema.safeParse(payload);
  if (!parsed.success) return [];
  const result: ProfessionEntry[] = [];
  for (const raw of [...parsed.data.primaries, ...parsed.data.secondaries]) {
    const line = skillLine.safeParse(raw);
    if (!line.success) continue;
    const known = professionById(line.data.profession.id);
    if (!known || result.some((p) => p.slug === known.slug)) continue;
    const points = line.data.skill_points ?? line.data.tiers?.at(-1)?.skill_points;
    const skill = points !== undefined && points >= 1 && points <= 300 ? points : null;
    result.push({ slug: known.slug, skill });
  }
  return result;
}

export type CharacterProfile = {
  avatarUrl: string | null;
  /** null : Blizzard ne fournit pas les métiers de ce personnage. */
  professions: ProfessionEntry[] | null;
};

const EMPTY: CharacterProfile = { avatarUrl: null, professions: null };

type FetchOptions = { credentials: BlizzardCredentials | null; fetchImpl?: typeof fetch };
type Target = { name: string; realm: string | null };

/** Lit des ressources du profil public d'un personnage ; null pour chaque échec. */
async function readCharacter(
  target: Target,
  paths: readonly string[],
  { credentials, fetchImpl = fetch }: FetchOptions,
): Promise<unknown[] | null> {
  if (!credentials || !target.realm) return null;
  const realm = realmSlug(target.realm);
  if (!realm) return null;
  const base = `/profile/wow/character/${encodeURIComponent(realm)}/${encodeURIComponent(
    target.name.toLocaleLowerCase("fr"),
  )}`;
  try {
    const token = await appToken(credentials, fetchImpl);
    return await Promise.all(
      paths.map(async (path) => {
        const url = new URL(`${base}${path}`, BATTLENET_API);
        url.searchParams.set("namespace", FOREVER_PROFILE_NAMESPACE);
        try {
          const response = await fetchImpl(url, {
            headers: { Authorization: `Bearer ${token}`, Accept: "application/json" },
            signal: AbortSignal.timeout(TIMEOUT_MS),
            next: { revalidate: 3600 },
          } as RequestInit);
          return response.ok ? ((await response.json()) as unknown) : null;
        } catch {
          return null;
        }
      }),
    );
  } catch {
    return null;
  }
}

/** Avatar et métiers. Ne lève jamais d'erreur : la page profil reste utilisable sans Battle.net. */
export async function fetchCharacterProfile(
  target: Target,
  options: FetchOptions,
): Promise<CharacterProfile> {
  const result = await readCharacter(target, ["/character-media", "/professions"], options);
  if (!result) return EMPTY;
  const [media, professions] = result;
  const parsedProfessions = professions === null ? [] : parseCharacterProfessions(professions);
  return {
    avatarUrl: media === null ? null : parseCharacterMedia(media),
    professions: parsedProfessions.length > 0 ? parsedProfessions : null,
  };
}

/** Avatar seul (liste des membres) ; null si introuvable. */
export async function fetchCharacterAvatar(
  target: Target,
  options: FetchOptions,
): Promise<string | null> {
  const result = await readCharacter(target, ["/character-media"], options);
  return result?.[0] ? parseCharacterMedia(result[0]) : null;
}
