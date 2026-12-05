import { z } from "zod";
import { WOWHEAD_BRANCH } from "@/lib/resources/schema";

/** Type « objet » dans les suggestions de recherche Wowhead. */
const ITEM_TYPE = 3;
const MAX_RESULTS = 10;
const TIMEOUT_MS = 5000;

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

export function suggestionsUrl(query: string, lang: "fr" | "en"): string {
  const locale = lang === "fr" ? "fr/" : "";
  return `https://www.wowhead.com/${WOWHEAD_BRANCH}/${locale}search/suggestions-template?q=${encodeURIComponent(query)}`;
}

export function parseSuggestions(data: unknown): ItemSuggestion[] {
  const parsed = responseSchema.safeParse(data);
  if (!parsed.success) return [];
  const items: ItemSuggestion[] = [];
  for (const r of parsed.data.results) {
    if (r.type !== ITEM_TYPE) continue;
    if (typeof r.id !== "number" || !Number.isSafeInteger(r.id) || r.id <= 0) continue;
    if (typeof r.name !== "string" || r.name.trim() === "") continue;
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
    if (items.length >= MAX_RESULTS) break;
  }
  return items;
}

export async function searchWowheadItems(
  query: string,
  lang: "fr" | "en",
  { fetchImpl = fetch }: { fetchImpl?: typeof fetch } = {},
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

export function iconUrl(icon: string): string {
  return `https://wow.zamimg.com/images/wow/icons/small/${icon}.jpg`;
}
