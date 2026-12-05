import { z } from "zod";

export const RESOURCE_CATEGORIES = [
  "flask",
  "elixir",
  "potion",
  "food",
  "scroll",
  "reagent",
  "other",
] as const;
export type ResourceCategory = (typeof RESOURCE_CATEGORIES)[number];

/** Branche Wowhead utilisée pour les liens et les infobulles d'objets. */
export const WOWHEAD_BRANCH = "forever";

const MAX_ITEM_ID = 10_000_000;

/**
 * Accepte un identifiant d'objet (« 13510 ») ou un lien Wowhead
 * (« https://www.wowhead.com/forever/item=13510/flacon-des-titans »).
 * Renvoie null pour une saisie vide, undefined si la saisie est invalide.
 */
export function parseItemReference(value: string): number | null | undefined {
  const trimmed = value.trim();
  if (trimmed === "") return null;
  let digits: string | undefined;
  if (/^\d+$/.test(trimmed)) {
    digits = trimmed;
  } else {
    let url: URL;
    try {
      url = new URL(trimmed);
    } catch {
      return undefined;
    }
    if (url.protocol !== "https:" || !/(^|\.)wowhead\.com$/.test(url.hostname)) return undefined;
    digits = /(?:^|\/)item=(\d+)/.exec(url.pathname)?.[1];
  }
  if (!digits) return undefined;
  const id = Number(digits);
  return Number.isSafeInteger(id) && id > 0 && id <= MAX_ITEM_ID ? id : undefined;
}

export function wowheadItemUrl(itemId: number, lang: "fr" | "en"): string {
  const locale = lang === "fr" ? "fr/" : "";
  return `https://www.wowhead.com/${WOWHEAD_BRANCH}/${locale}item=${itemId}`;
}

export const resourceInputSchema = z.object({
  category: z.enum(RESOURCE_CATEGORIES),
  name: z
    .string()
    .transform((v) => v.trim())
    .pipe(z.string().min(2).max(80)),
  itemId: z.string().transform((v, ctx) => {
    const parsed = parseItemReference(v);
    if (parsed === undefined) {
      ctx.addIssue({ code: "custom", message: "item" });
      return z.NEVER;
    }
    return parsed;
  }),
  note: z
    .string()
    .transform((v) => v.trim())
    .pipe(z.string().max(200))
    .transform((v) => (v === "" ? null : v)),
  sortOrder: z.coerce.number().int().min(0).max(999),
});
export type ResourceInput = z.infer<typeof resourceInputSchema>;

export function parseResourceForm(formData: FormData): ResourceInput | null {
  const field = (name: string) => {
    const value = formData.get(name);
    return typeof value === "string" ? value : "";
  };
  const parsed = resourceInputSchema.safeParse({
    // La catégorie n'est plus saisie : « divers » par défaut.
    category: field("category") || "other",
    name: field("name"),
    itemId: field("itemId"),
    note: field("note"),
    sortOrder: field("sortOrder") || "0",
  });
  return parsed.success ? parsed.data : null;
}
