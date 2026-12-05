import { z } from "zod";
import { BATTLENET_API } from "@/server/integrations/battlenet";
import {
  appToken,
  type BlizzardCredentials as Credentials,
  resetBlizzardToken,
} from "@/server/integrations/blizzard-token";

/**
 * Catégorie d'un objet (classe et sous-classe WoW) lue dans la base d'objets officielle
 * de Blizzard : Wowhead ne publie plus ces données (fin du format XML), mais il affiche
 * exactement les mêmes, indexées par le même numéro d'objet.
 *
 * L'espace de noms de WoW Forever n'est pas documenté : on essaie Forever, puis Classic Era,
 * puis Classic. La classe et la sous-classe d'un objet ne changent pas d'une version à l'autre.
 */
export const ITEM_NAMESPACES = ["static-forever-eu", "static-classic1x-eu", "static-classic-eu"];
const TIMEOUT_MS = 6000;

export type ItemCategory = {
  classId: number;
  subclassId: number;
  className: { fr: string; en: string };
  subclassName: { fr: string; en: string };
  /** Nom de l'objet dans chaque langue du site, quand Blizzard le fournit. */
  name: { fr: string; en: string } | null;
};

/** Nom localisé : objet { fr_FR, en_GB, … } (sans paramètre locale) ou simple texte. */
const localized = z.union([z.string(), z.record(z.string(), z.string().nullable().optional())]);

const itemSchema = z
  .object({
    item_class: z.object({ id: z.number().int().min(0).max(255), name: localized }).loose(),
    item_subclass: z.object({ id: z.number().int().min(0).max(255), name: localized }).loose(),
    name: localized.optional(),
  })
  .loose();

function pick(name: z.infer<typeof localized>, lang: "fr" | "en", max = 60): string | null {
  const raw =
    typeof name === "string"
      ? name
      : lang === "fr"
        ? (name.fr_FR ?? name.en_GB ?? name.en_US)
        : (name.en_GB ?? name.en_US ?? name.fr_FR);
  const clean = raw?.trim().slice(0, max);
  return clean ? clean : null;
}

/** Lit la classe et la sous-classe d'une réponse « item » de l'API ; null si illisible. */
export function parseItemCategory(payload: unknown): ItemCategory | null {
  const parsed = itemSchema.safeParse(payload);
  if (!parsed.success) return null;
  const { item_class: c, item_subclass: s } = parsed.data;
  const classFr = pick(c.name, "fr");
  const classEn = pick(c.name, "en");
  const subFr = pick(s.name, "fr");
  const subEn = pick(s.name, "en");
  if (!classFr || !classEn || !subFr || !subEn) return null;
  const nameFr = parsed.data.name ? pick(parsed.data.name, "fr", 120) : null;
  const nameEn = parsed.data.name ? pick(parsed.data.name, "en", 120) : null;
  return {
    name: nameFr && nameEn ? { fr: nameFr, en: nameEn } : null,
    classId: c.id,
    subclassId: s.id,
    className: { fr: classFr, en: classEn },
    subclassName: { fr: subFr, en: subEn },
  };
}

/** Réinitialise le jeton en cache (tests). */
export function resetItemCategoryCache() {
  resetBlizzardToken();
}

/**
 * Catégorie de l'objet, ou null si elle est introuvable ou si Blizzard ne répond pas.
 * Ne lève jamais d'erreur : l'enregistrement d'une ressource ne doit pas en dépendre.
 */
export async function fetchItemCategory(
  itemId: number,
  { credentials, fetchImpl = fetch }: { credentials: Credentials | null; fetchImpl?: typeof fetch },
): Promise<ItemCategory | null> {
  if (!credentials || !Number.isSafeInteger(itemId) || itemId <= 0) return null;
  try {
    const token = await appToken(credentials, fetchImpl);
    for (const namespace of ITEM_NAMESPACES) {
      const url = new URL(`/data/wow/item/${itemId}`, BATTLENET_API);
      url.searchParams.set("namespace", namespace);
      const response = await fetchImpl(url, {
        headers: { Authorization: `Bearer ${token}`, Accept: "application/json" },
        signal: AbortSignal.timeout(TIMEOUT_MS),
        next: { revalidate: 86_400 },
      } as RequestInit);
      // Espace de noms inconnu ou objet absent de cette version : on essaie la suivante.
      if (!response.ok) continue;
      const category = parseItemCategory(await response.json());
      if (category) return category;
    }
    return null;
  } catch {
    return null;
  }
}
