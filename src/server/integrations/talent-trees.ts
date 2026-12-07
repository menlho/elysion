import { z } from "zod";
import { WOWHEAD_BRANCH } from "@/lib/resources/schema";
import { BLIZZARD_RENDER_ORIGIN } from "@/lib/security/csp";
import { BATTLENET_API } from "@/server/integrations/battlenet";
import { appToken } from "@/server/integrations/blizzard-token";
import type { BlizzardCredentials } from "@/server/integrations/blizzard-token";

/**
 * Disposition des arbres de talents (Forever : trois arbres par classe, système C_Traits).
 *
 * - Positions et prérequis : API « game data » de Battle.net, espace `static-forever-eu`
 *   (`/data/wow/playable-specialization/{spec}` → `spec_talent_tree` → nœuds de l'arbre).
 * - Icônes : média de sort Battle.net, sinon l'API d'infobulles de Wowhead (nom d'icône servi
 *   par wow.zamimg.com, déjà autorisé par la CSP).
 *
 * Rien n'est documenté pour Forever : chaque réponse est lue de façon tolérante et un arbre
 * illisible vaut null (la fiche garde alors la liste des talents).
 */

export const STATIC_NAMESPACE = "static-forever-eu";
const TIMEOUT_MS = 6000;
/** Données de jeu : changent aux mises à jour seulement. */
const STATIC_REVALIDATE = 86_400;
/** Une icône ne change pas : une semaine. */
const ICON_REVALIDATE = 604_800;
/** Garde-fous : un arbre Forever compte une trentaine de nœuds sur 7 à 11 rangées. */
const MAX_NODES = 80;
export const MAX_TREE_COLS = 8;
export const MAX_TREE_ROWS = 14;

export type TreeNode = {
  /** Identifiant du nœud (référencé par `lockedBy`). */
  id: number;
  /** Position dans la grille, à partir de 0. */
  row: number;
  col: number;
  name: string;
  /** Sort du rang appris (ou du rang 1), pour le lien et l'infobulle Wowhead. */
  spellId: number | null;
  /** Icône sur wow.zamimg.com ou sur le serveur d'images de Blizzard, ou null. */
  iconUrl: string | null;
  rank: number;
  maxRank: number;
  /** Nœuds à remplir avant celui-ci (flèches). */
  lockedBy: number[];
};

export type TreeLayout = { cols: number; rows: number; nodes: TreeNode[] };

/** Nœud lu sur Battle.net, avant de lui associer les rangs du personnage. */
export type RawNode = Omit<TreeNode, "rank" | "iconUrl" | "spellId"> & {
  talentIds: number[];
  /** Sorts de chaque rang, dans l'ordre (rang 1 d'abord). */
  spellIds: number[];
};

export type LearnedTalent = {
  talentId: number | null;
  spellId: number | null;
  name: string;
  rank: number;
};

type Lang = "fr" | "en";
const LOCALE: Record<Lang, string> = { fr: "fr_FR", en: "en_GB" };

const id = z.number().int().positive().max(100_000_000);
const localized = (lang: Lang) =>
  z
    .union([z.string(), z.record(z.string(), z.string().nullable().optional())])
    .transform((v) =>
      (typeof v === "string"
        ? v
        : lang === "fr"
          ? (v.fr_FR ?? v.en_GB ?? v.en_US ?? "")
          : (v.en_GB ?? v.en_US ?? v.fr_FR ?? "")
      )
        .trim()
        .slice(0, 80),
    );

/** Lien de l'arbre d'une spécialisation (`spec_talent_tree.key.href`), revalidé. */
export function parseSpecTreeHref(payload: unknown): string | null {
  const parsed = z
    .object({ spec_talent_tree: z.object({ key: z.object({ href: z.string() }) }) })
    .safeParse(payload);
  if (!parsed.success) return null;
  try {
    const url = new URL(parsed.data.spec_talent_tree.key.href);
    if (url.origin !== new URL(BATTLENET_API).origin) return null;
    if (
      !/^\/data\/wow\/talent-tree\/\d{1,9}\/playable-specialization\/\d{1,9}$/.test(url.pathname)
    ) {
      return null;
    }
    return url.pathname;
  } catch {
    return null;
  }
}

const nodeSchema = (lang: Lang) =>
  z
    .object({
      id,
      display_row: z.number().int().min(0).max(100),
      display_col: z.number().int().min(0).max(100),
      locked_by: z.array(z.number().int()).optional().catch(undefined),
      ranks: z
        .array(
          z
            .object({
              rank: z.number().int().optional(),
              tooltip: z
                .object({
                  talent: z
                    .object({
                      id: id.optional().catch(undefined),
                      name: localized(lang).optional(),
                    })
                    .loose()
                    .optional(),
                  spell_tooltip: z
                    .object({
                      spell: z
                        .object({
                          id: id.optional().catch(undefined),
                          name: localized(lang).optional(),
                        })
                        .loose()
                        .optional(),
                    })
                    .loose()
                    .optional(),
                })
                .loose()
                .optional()
                .catch(undefined),
              choice_of_tooltips: z.array(z.unknown()).optional(),
            })
            .loose(),
        )
        .min(1)
        .max(10),
    })
    .loose();

/**
 * Nœuds de l'arbre de spécialisation (et de l'arbre de classe s'il existe seul), positions
 * ramenées à 0. null si l'arbre est absent, vide ou hors des limites.
 */
export function parseTreeNodes(payload: unknown, lang: Lang = "fr"): RawNode[] | null {
  const parsed = z
    .object({
      spec_talent_nodes: z.array(z.unknown()).optional(),
      class_talent_nodes: z.array(z.unknown()).optional(),
    })
    .loose()
    .safeParse(payload);
  if (!parsed.success) return null;
  const list = parsed.data.spec_talent_nodes?.length
    ? parsed.data.spec_talent_nodes
    : (parsed.data.class_talent_nodes ?? []);
  if (list.length === 0 || list.length > MAX_NODES) return null;
  const schema = nodeSchema(lang);
  const nodes: RawNode[] = [];
  for (const raw of list) {
    const node = schema.safeParse(raw);
    if (!node.success) continue;
    const n = node.data;
    const talentIds: number[] = [];
    const spellIds: number[] = [];
    let name = "";
    for (const rank of n.ranks) {
      const t = rank.tooltip;
      if (t?.talent?.id) talentIds.push(t.talent.id);
      if (t?.spell_tooltip?.spell?.id) spellIds.push(t.spell_tooltip.spell.id);
      name ||= t?.spell_tooltip?.spell?.name || t?.talent?.name || "";
    }
    if (!name) continue;
    nodes.push({
      id: n.id,
      row: n.display_row,
      col: n.display_col,
      name,
      maxRank: n.ranks.length,
      lockedBy: (n.locked_by ?? []).filter((x) => x > 0).slice(0, 6),
      talentIds,
      spellIds,
    });
  }
  if (nodes.length === 0) return null;
  const minRow = Math.min(...nodes.map((n) => n.row));
  const minCol = Math.min(...nodes.map((n) => n.col));
  for (const n of nodes) {
    n.row -= minRow;
    n.col -= minCol;
  }
  const rows = Math.max(...nodes.map((n) => n.row)) + 1;
  const cols = Math.max(...nodes.map((n) => n.col)) + 1;
  if (rows > MAX_TREE_ROWS || cols > MAX_TREE_COLS) return null;
  // Deux nœuds sur la même case : disposition illisible.
  if (new Set(nodes.map((n) => `${n.row}:${n.col}`)).size !== nodes.length) return null;
  const known = new Set(nodes.map((n) => n.id));
  for (const n of nodes) n.lockedBy = n.lockedBy.filter((x) => known.has(x));
  return nodes;
}

/** Associe les talents appris du personnage aux nœuds (par talent, sort ou nom). */
export function layoutWithRanks(nodes: RawNode[], learned: LearnedTalent[]): TreeLayout {
  const rows = Math.max(...nodes.map((n) => n.row)) + 1;
  const cols = Math.max(...nodes.map((n) => n.col)) + 1;
  const used = new Set<LearnedTalent>();
  const result: TreeNode[] = nodes.map((n) => {
    const match = learned.find(
      (l) =>
        !used.has(l) &&
        ((l.talentId !== null && n.talentIds.includes(l.talentId)) ||
          (l.spellId !== null && n.spellIds.includes(l.spellId)) ||
          l.name.localeCompare(n.name, undefined, { sensitivity: "base" }) === 0),
    );
    if (match) used.add(match);
    const rank = match ? Math.min(Math.max(match.rank, 0), n.maxRank) : 0;
    const spellId =
      (match?.spellId && n.spellIds.includes(match.spellId) ? match.spellId : null) ??
      n.spellIds[Math.max(rank, 1) - 1] ??
      n.spellIds[0] ??
      match?.spellId ??
      null;
    return {
      id: n.id,
      row: n.row,
      col: n.col,
      name: n.name,
      spellId,
      iconUrl: null,
      rank,
      maxRank: n.maxRank,
      lockedBy: n.lockedBy,
    };
  });
  return { rows, cols, nodes: result.sort((a, b) => a.row - b.row || a.col - b.col) };
}

/** Nom d'icône Wowhead : liste blanche stricte (il sert à construire une URL). */
const ICON_NAME = /^[a-z0-9_-]{1,80}$/;

export function wowheadIconUrl(icon: string): string | null {
  const name = icon.toLowerCase();
  return ICON_NAME.test(name) ? `https://wow.zamimg.com/images/wow/icons/large/${name}.jpg` : null;
}

/** Icône d'un sort dans la réponse d'infobulle Wowhead (`{ icon: "spell_holy_…" }`). */
export function parseWowheadIcon(payload: unknown): string | null {
  const parsed = z.object({ icon: z.string() }).loose().safeParse(payload);
  return parsed.success ? wowheadIconUrl(parsed.data.icon) : null;
}

/** Icône d'un sort dans la réponse média Battle.net (`assets[{ key: "icon" }]`). */
export function parseSpellMediaIcon(payload: unknown): string | null {
  const parsed = z
    .object({ assets: z.array(z.object({ key: z.string(), value: z.string() }).loose()) })
    .loose()
    .safeParse(payload);
  const value = parsed.success ? parsed.data.assets.find((a) => a.key === "icon")?.value : null;
  if (!value) return null;
  try {
    const url = new URL(value);
    return url.protocol === "https:" &&
      (url.origin === BLIZZARD_RENDER_ORIGIN || url.origin === "https://wow.zamimg.com")
      ? url.toString()
      : null;
  } catch {
    return null;
  }
}

type Options = { credentials: BlizzardCredentials | null; fetchImpl?: typeof fetch; lang?: Lang };

async function getJson(
  url: URL | string,
  fetchImpl: typeof fetch,
  init: RequestInit & { next?: { revalidate: number } },
): Promise<unknown> {
  try {
    const response = await fetchImpl(url, { ...init, signal: AbortSignal.timeout(TIMEOUT_MS) });
    return response.ok ? ((await response.json()) as unknown) : null;
  } catch {
    return null;
  }
}

/** Icône d'un sort : Battle.net d'abord, Wowhead ensuite ; null si aucun ne répond. */
async function spellIcon(spellId: number, token: string, fetchImpl: typeof fetch) {
  const media = new URL(`/data/wow/media/spell/${spellId}`, BATTLENET_API);
  media.searchParams.set("namespace", STATIC_NAMESPACE);
  const fromBlizzard = parseSpellMediaIcon(
    await getJson(media, fetchImpl, {
      headers: { Authorization: `Bearer ${token}`, Accept: "application/json" },
      next: { revalidate: ICON_REVALIDATE },
    }),
  );
  if (fromBlizzard) return fromBlizzard;
  return parseWowheadIcon(
    await getJson(
      `https://nether.wowhead.com/${WOWHEAD_BRANCH}/tooltip/spell/${spellId}`,
      fetchImpl,
      {
        headers: { Accept: "application/json" },
        next: { revalidate: ICON_REVALIDATE },
      },
    ),
  );
}

/**
 * Disposition de l'arbre d'une spécialisation, avec les rangs appris et les icônes.
 * null si Battle.net ne fournit pas l'arbre : la fiche garde alors la liste.
 */
export async function fetchTreeLayout(
  specId: number,
  learned: LearnedTalent[],
  { credentials, fetchImpl = fetch, lang = "fr" }: Options,
): Promise<TreeLayout | null> {
  if (!credentials || !Number.isSafeInteger(specId) || specId <= 0) return null;
  let token: string;
  try {
    token = await appToken(credentials, fetchImpl);
  } catch {
    return null;
  }
  const headers = { Authorization: `Bearer ${token}`, Accept: "application/json" };
  const data = (path: string) => {
    const url = new URL(path, BATTLENET_API);
    url.searchParams.set("namespace", STATIC_NAMESPACE);
    url.searchParams.set("locale", LOCALE[lang]);
    return getJson(url, fetchImpl, { headers, next: { revalidate: STATIC_REVALIDATE } });
  };
  const treePath = parseSpecTreeHref(await data(`/data/wow/playable-specialization/${specId}`));
  if (!treePath) return null;
  const nodes = parseTreeNodes(await data(treePath), lang);
  if (!nodes) return null;
  const layout = layoutWithRanks(nodes, learned);
  // Même icône pour tous les rangs : celle du rang 1, partagée en cache entre personnages.
  const firstSpell = new Map(nodes.map((n) => [n.id, n.spellIds[0]]));
  const icons = await Promise.all(
    layout.nodes.map((n) => {
      const spell = firstSpell.get(n.id) ?? n.spellId;
      return spell ? spellIcon(spell, token, fetchImpl) : null;
    }),
  );
  layout.nodes.forEach((n, i) => (n.iconUrl = icons[i] ?? null));
  return layout;
}
