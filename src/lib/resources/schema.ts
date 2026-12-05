import { z } from "zod";
import { ICON_NAME } from "@/lib/resources/quality";

export type CategorizedRow = {
  itemClass: number | null;
  itemSubclass: number | null;
  classNameFr: string | null;
  classNameEn: string | null;
  subclassNameFr: string | null;
  subclassNameEn: string | null;
};

export type CategoryGroup<T> = {
  /** Clé stable (ancre HTML) : « c0-1 » pour Consommable › Potion, « autres » sinon. */
  key: string;
  className: string | null;
  subclassName: string | null;
  items: T[];
};

/**
 * Regroupe par sous-classe (la catégorie la plus précise), triée par classe puis sous-classe ;
 * les objets sans catégorie connue finissent dans un groupe à part, en dernier.
 */
export function groupByItemClass<T extends CategorizedRow>(
  rows: T[],
  lang: "fr" | "en",
): CategoryGroup<T>[] {
  const groups = new Map<string, CategoryGroup<T> & { order: number }>();
  for (const row of rows) {
    const known = row.itemClass !== null && row.itemSubclass !== null;
    const key = known ? `c${row.itemClass}-${row.itemSubclass}` : "autres";
    let group = groups.get(key);
    if (!group) {
      group = {
        key,
        className: known ? (lang === "fr" ? row.classNameFr : row.classNameEn) : null,
        subclassName: known ? (lang === "fr" ? row.subclassNameFr : row.subclassNameEn) : null,
        items: [],
        order: known ? row.itemClass! * 1000 + row.itemSubclass! : Number.MAX_SAFE_INTEGER,
      };
      groups.set(key, group);
    }
    group.items.push(row);
  }
  return [...groups.values()]
    .sort((a, b) => a.order - b.order)
    .map((g) => ({
      key: g.key,
      className: g.className,
      subclassName: g.subclassName,
      items: g.items,
    }));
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
  .transform(({ amount, ...rest }) => {
    // Sans objet Wowhead, ni icône ni qualité.
    const linked = rest.itemId !== null;
    return {
      ...rest,
      ...amount,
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

/** Nom de la ressource dans la langue du site, sinon le nom saisi par l'officier. */
export function localizedName(
  row: { name: string; nameFr?: string | null; nameEn?: string | null },
  lang: "fr" | "en",
): string {
  return (lang === "fr" ? row.nameFr : row.nameEn) ?? row.name;
}
