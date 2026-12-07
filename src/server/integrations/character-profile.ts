import { z } from "zod";
import { BLIZZARD_RENDER_ORIGIN } from "@/lib/security/csp";
import { professionById, type ProfessionEntry } from "@/lib/game/professions";
import { BATTLENET_API, FOREVER_PROFILE_NAMESPACE } from "@/server/integrations/battlenet";
import { appToken, type BlizzardCredentials } from "@/server/integrations/blizzard-token";

/**
 * Données publiques d'un personnage (armurerie Battle.net) : avatar et métiers.
 *
 * WoW Forever n'a pas de royaume : un personnage s'adresse par « nom-surnom »
 * (`/profile/wow/character/karaba-lasorciere`). Le portrait de l'armurerie est aussi
 * publié sur le serveur d'images de Blizzard à une adresse dérivée de l'identifiant
 * Battle.net du personnage, sans passer par l'API : c'est la voie principale, l'API
 * character-media sert de secours. Les métiers ne viennent que de l'API ; le joueur
 * peut les saisir lui-même quand Blizzard ne les donne pas.
 */
export const AVATAR_ORIGIN = BLIZZARD_RENDER_ORIGIN;
const TIMEOUT_MS = 6000;

/** Région du serveur d'images pour WoW Forever (le site vise le serveur PvP EU). */
const FOREVER_RENDER_REGION = "forever-eu";

/**
 * Portrait (« avatar ») publié par l'armurerie : `<n % 256>/<n>-avatar.jpg`, où n est
 * l'identifiant numérique du personnage. Null si l'identifiant n'est pas un entier.
 */
export function portraitUrl(bnetId: string | null): string | null {
  if (!bnetId || !/^[1-9]\d{0,14}$/.test(bnetId)) return null;
  const id = Number(bnetId);
  return `${AVATAR_ORIGIN}/${FOREVER_RENDER_REGION}/character/${id % 256}/${id}-avatar.jpg`;
}

/** Slug d'un personnage Forever : « nom-surnom » en minuscules, ou null sans surnom. */
export function characterSlug(name: string, surname: string | null): string | null {
  const clean = (part: string) => part.trim().toLocaleLowerCase("fr").replace(/\s+/g, "-");
  const first = clean(name);
  const second = surname ? clean(surname) : "";
  return first && second ? `${first}-${second}` : null;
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

export type FetchOptions = {
  credentials: BlizzardCredentials | null;
  fetchImpl?: typeof fetch;
  /** Langue des noms (« fr_FR ») ; sans elle, Blizzard renvoie chaque nom dans toutes les langues. */
  locale?: string;
};
export type Target = { name: string; surname: string | null; bnetId: string | null };

/**
 * Portrait publié sur le serveur d'images, s'il existe déjà : Blizzard ne le génère
 * que quelques heures après la première déconnexion du personnage.
 */
async function renderedPortrait(target: Target, fetchImpl: typeof fetch): Promise<string | null> {
  const url = portraitUrl(target.bnetId);
  if (!url) return null;
  try {
    const response = await fetchImpl(url, {
      signal: AbortSignal.timeout(TIMEOUT_MS),
      redirect: "manual",
      next: { revalidate: 3600 },
    } as RequestInit);
    return response.status === 200 ? url : null;
  } catch {
    return null;
  }
}

/** Lit des ressources du profil public d'un personnage ; null pour chaque échec. */
export async function readCharacter(
  target: Target,
  paths: readonly string[],
  { credentials, fetchImpl = fetch, locale }: FetchOptions,
): Promise<unknown[] | null> {
  if (!credentials) return null;
  const slug = characterSlug(target.name, target.surname);
  if (!slug) return null;
  const base = `/profile/wow/character/${encodeURIComponent(slug)}`;
  try {
    const token = await appToken(credentials, fetchImpl);
    return await Promise.all(
      paths.map(async (path) => {
        const url = new URL(`${base}${path}`, BATTLENET_API);
        url.searchParams.set("namespace", FOREVER_PROFILE_NAMESPACE);
        if (locale) url.searchParams.set("locale", locale);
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
  const fetchImpl = options.fetchImpl ?? fetch;
  const [portrait, result] = await Promise.all([
    renderedPortrait(target, fetchImpl),
    readCharacter(target, ["/character-media", "/professions"], options),
  ]);
  const [media = null, professions = null] = result ?? [];
  const parsedProfessions = professions === null ? [] : parseCharacterProfessions(professions);
  return {
    avatarUrl: portrait ?? (media === null ? null : parseCharacterMedia(media)),
    professions: parsedProfessions.length > 0 ? parsedProfessions : null,
  };
}

/** Avatar seul (liste des membres, en-tête) ; null si introuvable. */
export async function fetchCharacterAvatar(
  target: Target,
  options: FetchOptions,
): Promise<string | null> {
  const portrait = await renderedPortrait(target, options.fetchImpl ?? fetch);
  if (portrait) return portrait;
  const result = await readCharacter(target, ["/character-media"], options);
  return result?.[0] ? parseCharacterMedia(result[0]) : null;
}
