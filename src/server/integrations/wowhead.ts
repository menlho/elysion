import { z } from "zod";
import {
  deriveQueries,
  expandQuery,
  MAX_SUGGESTIONS,
  rankSuggestions,
} from "@/lib/resources/item-search";
import { WOWHEAD_BRANCH } from "@/lib/resources/schema";

/** Type « objet » dans les suggestions de recherche Wowhead. */
const ITEM_TYPE = 3;
/** Objets gardés par réponse Wowhead (avant fusion et classement). */
const MAX_RESULTS_PER_QUERY = 30;
const TIMEOUT_MS = 5000;
/** Temps laissé au second passage : au-delà, on répond avec ce qui est arrivé. */
const DERIVED_BUDGET_MS = 1500;

export type ItemSuggestion = {
  id: number;
  name: string;
  /** Qualité de l'objet (0 gris … 5 légendaire). */
  quality: number;
  /** Nom d'icône Wowhead, ou null. */
  icon: string | null;
};

export class WowheadError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "WowheadError";
  }
}

/** Point d'accès non documenté : on lit la réponse de façon tolérante. */
const responseSchema = z.object({
  results: z
    .array(
      z
        .object({
          type: z.unknown(),
          id: z.unknown(),
          name: z.unknown(),
          quality: z.unknown().optional(),
          icon: z.unknown().optional(),
        })
        .loose(),
    )
    .catch([]),
});

/**
 * Objets à ne jamais proposer : Wowhead met entre crochets les objets inutilisés, de test
 * ou sans traduction (« [PH] Greater Arcane Amalgamation », « [Great Bear Claw] » côté
 * français), et garde quelques objets internes (« Deprecated », « zzOLD », « Monster - »).
 */
export function isJunkItemName(name: string): boolean {
  return /^\s*\[|\bdeprecated\b|^\s*zz|^\s*monster\s*-|^\s*test\b|\(test\)/i.test(name);
}

export function suggestionsUrl(query: string, lang: "fr" | "en"): string {
  const locale = lang === "fr" ? "fr/" : "";
  return `https://www.wowhead.com/${WOWHEAD_BRANCH}/${locale}search/suggestions-template?q=${encodeURIComponent(query)}`;
}

export function parseSuggestions(data: unknown, limit = MAX_RESULTS_PER_QUERY): ItemSuggestion[] {
  const parsed = responseSchema.safeParse(data);
  if (!parsed.success) return [];
  const items: ItemSuggestion[] = [];
  for (const r of parsed.data.results) {
    if (r.type !== ITEM_TYPE) continue;
    if (typeof r.id !== "number" || !Number.isSafeInteger(r.id) || r.id <= 0) continue;
    if (typeof r.name !== "string" || r.name.trim() === "" || isJunkItemName(r.name)) continue;
    const quality =
      typeof r.quality === "number" &&
      Number.isInteger(r.quality) &&
      r.quality >= 0 &&
      r.quality <= 7
        ? r.quality
        : 1;
    // Le nom d'icône sert à construire une URL : liste blanche stricte.
    const icon = typeof r.icon === "string" && /^[a-z0-9_-]{1,80}$/i.test(r.icon) ? r.icon : null;
    items.push({
      id: r.id,
      name: r.name.trim().slice(0, 120),
      quality,
      icon: icon?.toLowerCase() ?? null,
    });
    if (items.length >= limit) break;
  }
  return items;
}

async function fetchSuggestions(
  query: string,
  lang: "fr" | "en",
  fetchImpl: typeof fetch,
): Promise<ItemSuggestion[]> {
  let response: Response;
  try {
    response = await fetchImpl(suggestionsUrl(query, lang), {
      headers: { accept: "application/json" },
      signal: AbortSignal.timeout(TIMEOUT_MS),
      next: { revalidate: 3600 },
    } as RequestInit);
  } catch {
    throw new WowheadError("unreachable");
  }
  if (!response.ok) throw new WowheadError(`status ${response.status}`);
  let data: unknown;
  try {
    data = await response.json();
  } catch {
    throw new WowheadError("invalid json");
  }
  return parseSuggestions(data);
}

/** Résultats des promesses terminées avant le délai (les autres sont ignorées). */
async function settledWithin<T>(promises: Promise<T>[], ms: number): Promise<T[]> {
  const done: T[] = [];
  const tracked = promises.map((p) => p.then((v) => void done.push(v)).catch(() => undefined));
  let timer: ReturnType<typeof setTimeout> | undefined;
  await Promise.race([
    Promise.all(tracked),
    new Promise((resolve) => {
      timer = setTimeout(resolve, ms);
    }),
  ]);
  clearTimeout(timer);
  return done;
}

/**
 * Suggestions d'objets pour une saisie, en deux passages parallèles :
 * 1. la saisie élargie (mot complété, paliers et types de consommables, voir `expandQuery`) ;
 * 2. si la liste n'est pas pleine, des requêtes déduites des noms trouvés, sans liste fixe
 *    (voir `deriveQueries`), dans un temps limité.
 * Les résultats sont fusionnés et classés. Échoue seulement si tout le premier passage échoue.
 */
export async function searchWowheadItems(
  query: string,
  lang: "fr" | "en",
  {
    fetchImpl = fetch,
    derivedBudgetMs = DERIVED_BUDGET_MS,
  }: { fetchImpl?: typeof fetch; derivedBudgetMs?: number } = {},
): Promise<ItemSuggestion[]> {
  const queries = expandQuery(query, lang);
  const settled = await Promise.allSettled(
    queries.map((q) => fetchSuggestions(q, lang, fetchImpl)),
  );
  const ok = settled.filter(
    (r): r is PromiseFulfilledResult<ItemSuggestion[]> => r.status === "fulfilled",
  );
  if (ok.length === 0) {
    const first = settled[0];
    throw first?.status === "rejected" && first.reason instanceof WowheadError
      ? first.reason
      : new WowheadError("unreachable");
  }
  const found = ok.flatMap((r) => r.value);
  const complete = rankSuggestions(query, found, lang, MAX_SUGGESTIONS, { strict: true });
  if (complete.length < MAX_SUGGESTIONS) {
    const names = new Map(found.map((i) => [i.id, i.name]));
    const derived = deriveQueries(query, [...names.values()], queries);
    const more = await settledWithin(
      derived.map((q) => fetchSuggestions(q, lang, fetchImpl)),
      derivedBudgetMs,
    );
    found.push(...more.flat());
  }
  // Seuls les objets dont le nom, dans la langue choisie, contient tous les mots tapés :
  // Wowhead rapproche aussi les noms de l'autre langue, qu'on ne mélange pas.
  return rankSuggestions(query, found, lang, MAX_SUGGESTIONS, { strict: true });
}

export function iconUrl(icon: string): string {
  return `https://wow.zamimg.com/images/wow/icons/small/${icon}.jpg`;
}
