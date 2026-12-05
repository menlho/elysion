import { z } from "zod";
import { ICON_NAME } from "@/lib/resources/quality";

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

/** Regroupe les ressources par catégorie, dans l'ordre fixe, sans catégorie vide. */
export function groupByCategory<T extends { category: ResourceCategory }>(rows: T[]) {
  return RESOURCE_CATEGORIES.map((category) => ({
    category,
    items: rows.filter((r) => r.category === category),
  })).filter((g) => g.items.length > 0);
}

/** Branche Wowhead utilisée pour les liens et les infobulles d'objets. */
export const WOWHEAD_BRANCH = "forever";

const MAX_ITEM_ID = 10_000_000;
export const MAX_QUANTITY = 9999;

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

/** Mots-clés (sans accents) qui rangent un objet dans une catégorie, dans l'ordre de priorité. */
const CATEGORY_KEYWORDS: [ResourceCategory, RegExp][] = [
  ["flask", /\b(flacon|flask)/],
  ["elixir", /\b(elixir)/],
  ["potion", /\b(potion)/],
  ["scroll", /\b(parchemin|scroll)/],
  [
    "food",
    /\b(poisson|fish|ragout|stew|steak|soupe|soup|pain|bread|viande|meat|biscuit|festin|feast|brochette|kabob|filet|fillet|omelette|omelet|roti|roast|grill)/,
  ],
  [
    "reagent",
    /\b(poudre|powder|composant|reagent|reactif|essence|eclat|shard|cristal|crystal|herbe|herb|minerai|ore|lingot|ingot|tissu|cloth|cuir|leather)/,
  ],
];

/** Devine la catégorie d'un objet d'après son nom (français ou anglais). */
export function guessCategory(name: string): ResourceCategory {
  const plain = name.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase();
  return CATEGORY_KEYWORDS.find(([, re]) => re.test(plain))?.[0] ?? "other";
}

export function wowheadItemUrl(itemId: number, lang: "fr" | "en"): string {
  const locale = lang === "fr" ? "fr/" : "";
  return `https://www.wowhead.com/${WOWHEAD_BRANCH}/${locale}item=${itemId}`;
}

const quantitySchema = z
  .object({
    quantity: z.string().transform((v) => v.trim()),
    quantityMax: z.boolean(),
  })
  .transform(({ quantity, quantityMax }, ctx) => {
    // « Un maximum » l'emporte : la quantité saisie est ignorée.
    if (quantityMax) return { quantity: null, quantityMax: true };
    const n = Number(quantity);
    if (!/^\d+$/.test(quantity) || n < 1 || n > MAX_QUANTITY) {
      ctx.addIssue({ code: "custom", message: "quantity" });
      return z.NEVER;
    }
    return { quantity: n, quantityMax: false };
  });

const baseResourceSchema = z.object({
  /** « auto » : la catégorie est devinée d'après le nom. */
  category: z.enum([...RESOURCE_CATEGORIES, "auto"]),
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
  // Icône et qualité viennent de la suggestion Wowhead choisie : liste blanche stricte.
  itemIcon: z
    .string()
    .transform((v) => v.trim().toLowerCase())
    .pipe(z.union([z.literal(""), z.string().regex(ICON_NAME)]))
    .transform((v) => (v === "" ? null : v)),
  itemQuality: z
    .string()
    .transform((v) => v.trim())
    .pipe(z.union([z.literal(""), z.string().regex(/^[0-7]$/)]))
    .transform((v) => (v === "" ? null : Number(v))),
});

export const resourceInputSchema = baseResourceSchema
  .extend({ amount: quantitySchema })
  .transform(({ amount, category, ...rest }) => {
    // Sans objet Wowhead, ni icône ni qualité.
    const linked = rest.itemId !== null;
    return {
      ...rest,
      ...amount,
      category: category === "auto" ? guessCategory(rest.name) : category,
      itemIcon: linked ? rest.itemIcon : null,
      itemQuality: linked ? rest.itemQuality : null,
    };
  });
export type ResourceInput = z.output<typeof resourceInputSchema>;

export function parseResourceForm(formData: FormData): ResourceInput | null {
  const field = (name: string) => {
    const value = formData.get(name);
    return typeof value === "string" ? value : "";
  };
  const parsed = resourceInputSchema.safeParse({
    category: field("category") || "auto",
    name: field("name"),
    itemId: field("itemId"),
    note: field("note"),
    sortOrder: field("sortOrder") || "0",
    itemIcon: field("itemIcon"),
    itemQuality: field("itemQuality"),
    amount: { quantity: field("quantity"), quantityMax: formData.get("quantityMax") === "on" },
  });
  return parsed.success ? parsed.data : null;
}
