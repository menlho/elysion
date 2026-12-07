import { z } from "zod";
import { BLIZZARD_RENDER_ORIGIN } from "@/lib/security/csp";
import { BATTLENET_API } from "@/server/integrations/battlenet";
import { appToken } from "@/server/integrations/blizzard-token";
import {
  readCharacter,
  type FetchOptions,
  type Target,
} from "@/server/integrations/character-profile";
import { ITEM_NAMESPACES } from "@/server/integrations/item-category";
import { fetchRenderBox, type RenderBox } from "@/server/integrations/render-bounds";
import { fetchTreeLayout, type TreeLayout } from "@/server/integrations/talent-trees";

export type { RenderBox };

/**
 * Fiche « armurerie » d'un personnage, lue sur l'API profil Battle.net (WoW Forever) :
 * équipement, rendu du personnage en pied et talents.
 *
 * L'espace de noms Forever n'est pas documenté : chaque réponse est lue de façon tolérante
 * (champs facultatifs, éléments invalides ignorés). Les URL d'images ne sont gardées que si
 * elles pointent vers le serveur d'images de Blizzard (seule origine d'image autorisée par la CSP).
 */

const TIMEOUT_MS = 6000;
/** Une icône d'objet ne change pas : cache d'une semaine. */
const ICON_REVALIDATE = 604_800;

/** Emplacements d'équipement, dans l'ordre de l'armurerie. */
export const EQUIPMENT_SLOTS = [
  "HEAD",
  "NECK",
  "SHOULDER",
  "BACK",
  "CHEST",
  "SHIRT",
  "TABARD",
  "WRIST",
  "HANDS",
  "WAIST",
  "LEGS",
  "FEET",
  "FINGER_1",
  "FINGER_2",
  "TRINKET_1",
  "TRINKET_2",
  "MAIN_HAND",
  "OFF_HAND",
  "RANGED",
] as const;

export type EquipmentSlot = (typeof EQUIPMENT_SLOTS)[number];

export type ArmoryItem = {
  slot: EquipmentSlot;
  itemId: number;
  name: string;
  /** Qualité 0 (médiocre) à 7 (héritage), comme Wowhead. */
  quality: number;
  itemLevel: number | null;
  /** Enchantement permanent, pour l'infobulle Wowhead. */
  enchantId: number | null;
  /** Texte d'enchantement affiché par Blizzard. */
  enchant: string | null;
  /** Icône sur le serveur d'images de Blizzard, ou null. */
  iconUrl: string | null;
};

export type ArmoryTalent = {
  talentId: number | null;
  spellId: number | null;
  name: string;
  rank: number;
};
export type ArmoryTree = {
  name: string;
  points: number;
  talents: ArmoryTalent[];
  /** Spécialisation Battle.net de l'arbre, pour lire sa disposition. */
  specId: number | null;
  /** Arbre disposé (positions, prérequis, icônes) ; null : liste simple. */
  layout: TreeLayout | null;
};

export type CharacterArmory = {
  /** null : équipement indisponible. */
  equipment: ArmoryItem[] | null;
  /** Rendu du personnage en pied, ou null. */
  renderUrl: string | null;
  /** Silhouette mesurée sur le rendu, pour le cadrage ; null : cadrage par défaut. */
  renderBox: RenderBox | null;
  /** null : talents indisponibles. */
  talents: ArmoryTree[] | null;
};

const QUALITY: Record<string, number> = {
  POOR: 0,
  COMMON: 1,
  UNCOMMON: 2,
  RARE: 3,
  EPIC: 4,
  LEGENDARY: 5,
  ARTIFACT: 6,
  HEIRLOOM: 7,
};

export type ArmoryLang = "fr" | "en";

/** Locale Battle.net demandée pour chaque langue du site. */
export const ARMORY_LOCALE: Record<ArmoryLang, string> = { fr: "fr_FR", en: "en_GB" };

/**
 * Nom Blizzard : simple texte (avec `locale`) ou objet { fr_FR, en_GB, … } (sans).
 * Les deux formes sont acceptées, ramenées à un texte dans la langue voulue.
 */
function localizedText(lang: ArmoryLang) {
  return z
    .union([z.string(), z.record(z.string(), z.string().nullable().optional())])
    .transform((v) => {
      const raw =
        typeof v === "string"
          ? v
          : lang === "fr"
            ? (v.fr_FR ?? v.en_GB ?? v.en_US)
            : (v.en_GB ?? v.en_US ?? v.fr_FR);
      return (raw ?? "").trim().slice(0, 120);
    })
    .pipe(z.string().min(1));
}
const id = z.number().int().positive().max(10_000_000);

function blizzardImage(url: unknown): string | null {
  if (typeof url !== "string") return null;
  try {
    const u = new URL(url);
    return u.origin === BLIZZARD_RENDER_ORIGIN && u.protocol === "https:" ? u.toString() : null;
  } catch {
    return null;
  }
}

const equippedSchema = (lang: ArmoryLang) =>
  z
    .object({
      slot: z.object({ type: z.string() }).loose(),
      item: z.object({ id }).loose(),
      name: localizedText(lang),
      quality: z.object({ type: z.string() }).loose().optional(),
      level: z.object({ value: z.number().int() }).loose().optional(),
      enchantments: z
        .array(
          z
            .object({
              display_string: localizedText(lang).optional().catch(undefined),
              enchantment_id: z.number().int().optional(),
              enchantment_slot: z.object({ type: z.string().optional() }).loose().optional(),
            })
            .loose(),
        )
        .optional(),
    })
    .loose();

/** Objets portés, dans l'ordre de l'armurerie ; les emplacements inconnus sont ignorés. */
export function parseEquipment(payload: unknown, lang: ArmoryLang = "fr"): ArmoryItem[] {
  const schema = equippedSchema(lang);
  const list = z
    .object({ equipped_items: z.array(z.unknown()).default([]) })
    .loose()
    .safeParse(payload);
  if (!list.success) return [];
  const items: ArmoryItem[] = [];
  for (const raw of list.data.equipped_items) {
    const parsed = schema.safeParse(raw);
    if (!parsed.success) continue;
    const e = parsed.data;
    const slot = EQUIPMENT_SLOTS.find((s) => s === e.slot.type);
    if (!slot || items.some((i) => i.slot === slot)) continue;
    const permanent =
      e.enchantments?.find((x) => x.enchantment_slot?.type === "PERMANENT") ?? e.enchantments?.[0];
    const enchant =
      permanent?.display_string?.replace(/^(Enchanted|Enchanté)\s*:\s*/i, "").trim() || null;
    items.push({
      slot,
      itemId: e.item.id,
      name: e.name,
      quality: QUALITY[e.quality?.type ?? ""] ?? 1,
      itemLevel: e.level && e.level.value > 0 ? e.level.value : null,
      enchantId:
        permanent?.enchantment_id && permanent.enchantment_id > 0 ? permanent.enchantment_id : null,
      enchant: enchant ? enchant.slice(0, 120) : null,
      iconUrl: null,
    });
  }
  return items.sort((a, b) => EQUIPMENT_SLOTS.indexOf(a.slot) - EQUIPMENT_SLOTS.indexOf(b.slot));
}

const assetsSchema = z
  .object({ assets: z.array(z.object({ key: z.string(), value: z.string() }).loose()).default([]) })
  .loose();

/** Rendu en pied (« main-raw », sinon « main ») ; null si absent ou hors du serveur Blizzard. */
export function parseFullRender(payload: unknown): string | null {
  const parsed = assetsSchema.safeParse(payload);
  if (!parsed.success) return null;
  for (const key of ["main-raw", "main"]) {
    const url = blizzardImage(parsed.data.assets.find((a) => a.key === key)?.value);
    if (url) return url;
  }
  return null;
}

/** Icône d'objet (`/data/wow/media/item`), sur le serveur d'images de Blizzard. */
export function parseItemIcon(payload: unknown): string | null {
  const parsed = assetsSchema.safeParse(payload);
  if (!parsed.success) return null;
  return blizzardImage(parsed.data.assets.find((a) => a.key === "icon")?.value);
}

/** Talent au format Classic (`talents[]`) ou des arbres récents (`selected_*_talents[]`). */
function talentSchema(lang: ArmoryLang) {
  const text = localizedText(lang).optional().catch(undefined);
  const spellRef = z.object({ id: id.optional().catch(undefined), name: text }).loose();
  return z
    .object({
      talent: z.object({ id: z.number().optional(), name: text }).loose().optional(),
      spell_tooltip: z.object({ spell: spellRef.optional() }).loose().optional(),
      tooltip: z
        .object({
          talent: z.object({ name: text }).loose().optional(),
          spell_tooltip: z.object({ spell: spellRef.optional() }).loose().optional(),
        })
        .loose()
        .optional(),
      talent_rank: z.number().int().optional(),
      rank: z.number().int().optional(),
    })
    .loose();
}

function parseTalent(raw: unknown, schema: ReturnType<typeof talentSchema>): ArmoryTalent | null {
  const parsed = schema.safeParse(raw);
  if (!parsed.success) return null;
  const t = parsed.data;
  const spell = t.spell_tooltip?.spell ?? t.tooltip?.spell_tooltip?.spell;
  const name = spell?.name ?? t.tooltip?.talent?.name ?? t.talent?.name;
  if (!name) return null;
  const rank = t.talent_rank ?? t.rank ?? 1;
  return {
    talentId: t.talent?.id && t.talent.id > 0 ? t.talent.id : null,
    spellId: spell?.id ?? null,
    name,
    rank: Math.min(Math.max(rank, 1), 99),
  };
}

const treeSchema = (lang: ArmoryLang) =>
  z
    .object({
      specialization_name: localizedText(lang).optional().catch(undefined),
      specialization: z
        .object({ name: localizedText(lang).optional().catch(undefined) })
        .loose()
        .optional(),
      spent_points: z.number().int().min(0).max(999).optional(),
      talents: z.array(z.unknown()).optional(),
      selected_class_talents: z.array(z.unknown()).optional(),
      selected_spec_talents: z.array(z.unknown()).optional(),
    })
    .loose();

const specsSchema = z
  .object({
    specialization_groups: z
      .array(
        z
          .object({
            is_active: z.boolean().optional(),
            specializations: z.array(z.unknown()).default([]),
          })
          .loose(),
      )
      .optional(),
    specializations: z.array(z.unknown()).optional(),
  })
  .loose();

/** Arbres de talents du groupe actif ; seuls les arbres où des points sont dépensés. */
export function parseTalents(payload: unknown, lang: ArmoryLang = "fr"): ArmoryTree[] {
  const tSchema = treeSchema(lang);
  const oneTalent = talentSchema(lang);
  const parsed = specsSchema.safeParse(payload);
  if (!parsed.success) return [];
  const groups = parsed.data.specialization_groups;
  const active = groups?.find((g) => g.is_active) ?? groups?.[0];
  const rawTrees = active?.specializations ?? parsed.data.specializations ?? [];
  const trees: ArmoryTree[] = [];
  for (const raw of rawTrees.slice(0, 4)) {
    const tree = tSchema.safeParse(raw);
    if (!tree.success) continue;
    const t = tree.data;
    const talents = [
      ...(t.talents ?? []),
      ...(t.selected_class_talents ?? []),
      ...(t.selected_spec_talents ?? []),
    ]
      .slice(0, 80)
      .map((x) => parseTalent(x, oneTalent))
      .filter((x): x is ArmoryTalent => x !== null);
    const points = t.spent_points ?? talents.reduce((sum, x) => sum + x.rank, 0);
    const name = t.specialization_name ?? t.specialization?.name;
    const rawSpec = t.specialization?.id;
    const specId =
      typeof rawSpec === "number" && Number.isInteger(rawSpec) && rawSpec > 0 && rawSpec < 1e6
        ? rawSpec
        : null;
    // Un arbre vide n'est gardé que s'il peut être dessiné (spécialisation connue).
    if (!name || (points === 0 && talents.length === 0 && specId === null)) continue;
    trees.push({ name, points, talents, specId, layout: null });
  }
  return trees;
}

/** Icônes des objets, en parallèle ; un objet sans icône garde un cadre vide. */
async function withIcons(
  items: ArmoryItem[],
  { credentials, fetchImpl = fetch }: FetchOptions,
): Promise<ArmoryItem[]> {
  if (!credentials || items.length === 0) return items;
  let token: string;
  try {
    token = await appToken(credentials, fetchImpl);
  } catch {
    return items;
  }
  return Promise.all(
    items.map(async (item) => {
      for (const namespace of ITEM_NAMESPACES) {
        const url = new URL(`/data/wow/media/item/${item.itemId}`, BATTLENET_API);
        url.searchParams.set("namespace", namespace);
        try {
          const response = await fetchImpl(url, {
            headers: { Authorization: `Bearer ${token}`, Accept: "application/json" },
            signal: AbortSignal.timeout(TIMEOUT_MS),
            next: { revalidate: ICON_REVALIDATE },
          } as RequestInit);
          if (!response.ok) continue;
          const icon = parseItemIcon(await response.json());
          if (icon) return { ...item, iconUrl: icon };
        } catch {
          // Objet suivant : l'icône reste vide.
        }
      }
      return item;
    }),
  );
}

/**
 * Équipement, rendu en pied et talents du personnage. Ne lève jamais d'erreur : chaque partie
 * indisponible vaut null et la page profil reste utilisable.
 */
export async function fetchCharacterArmory(
  target: Target,
  options: FetchOptions & { lang?: ArmoryLang },
): Promise<CharacterArmory> {
  const lang = options.lang ?? "fr";
  const result = await readCharacter(
    target,
    ["/equipment", "/character-media", "/specializations"],
    { ...options, locale: ARMORY_LOCALE[lang] },
  );
  if (!result) return { equipment: null, renderUrl: null, renderBox: null, talents: null };
  const [equipment, media, specs] = result;
  const items = equipment === null ? null : parseEquipment(equipment, lang);
  const trees = specs === null ? null : parseTalents(specs, lang);
  const renderUrl = media === null ? null : parseFullRender(media);
  const [withIconsItems, renderBox, laidOut] = await Promise.all([
    items && items.length > 0 ? withIcons(items, options) : null,
    renderUrl ? fetchRenderBox(renderUrl, options.fetchImpl) : null,
    trees ? withLayouts(trees, { ...options, lang }) : null,
  ]);
  return {
    equipment: withIconsItems,
    renderUrl,
    renderBox,
    talents: laidOut && laidOut.length > 0 ? laidOut : null,
  };
}

/**
 * Disposition de chaque arbre. Si un arbre ne peut pas être dessiné, aucun ne l'est (la fiche
 * reste homogène, en liste) et les arbres sans point disparaissent.
 */
async function withLayouts(
  trees: ArmoryTree[],
  options: FetchOptions & { lang: ArmoryLang },
): Promise<ArmoryTree[]> {
  const layouts = await Promise.all(
    trees.map((t) => (t.specId ? fetchTreeLayout(t.specId, t.talents, options) : null)),
  );
  if (layouts.every((l) => l !== null)) {
    return trees.map((t, i) => ({ ...t, layout: layouts[i] }));
  }
  return trees.filter((t) => t.points > 0 || t.talents.length > 0);
}
