/**
 * Recherche d'objets « intelligente » : complète le dernier mot tapé, élargit la requête
 * envoyée à Wowhead (paliers et types de consommables), puis classe localement les
 * suggestions pour que les variantes d'un même objet se suivent.
 *
 * Module pur (aucun accès réseau) : utilisé côté serveur pour la recherche et côté client
 * pour surligner les mots trouvés.
 */

export type Lang = "fr" | "en";

/** Nombre maximal de requêtes Wowhead lancées pour une saisie (premier passage). */
export const MAX_QUERIES = 6;
/** Nombre maximal de requêtes déduites des premiers résultats (second passage). */
export const MAX_DERIVED_QUERIES = 4;
/** Nombre maximal de suggestions renvoyées au formulaire. */
export const MAX_SUGGESTIONS = 20;

/** Minuscules, sans accents, ponctuation remplacée par des espaces. */
export function normalize(value: string): string {
  return value
    .normalize("NFD")
    .replace(/\p{M}/gu, "")
    .toLowerCase()
    .replace(/[^\p{L}\p{N}]+/gu, " ")
    .trim();
}

export function tokenize(value: string): string[] {
  const n = normalize(value);
  return n === "" ? [] : n.split(" ");
}

/** Paliers des consommables, du plus recherché au moins recherché. */
const TIERS: Record<Lang, string[]> = {
  en: ["major", "superior", "greater", "lesser", "minor"],
  fr: ["majeure", "excellente", "supérieure", "inférieure", "mineure"],
};

/** Grandes familles de consommables. */
const TYPES: Record<Lang, string[]> = {
  en: ["potion", "elixir", "flask", "scroll", "oil"],
  fr: ["potion", "élixir", "flacon", "parchemin", "huile"],
};

/** Mots fréquents des noms d'objets, pour compléter un mot tronqué (« great » → « greater »). */
const VOCABULARY: Record<Lang, string[]> = {
  en: [
    ...TIERS.en,
    ...TYPES.en,
    "healing",
    "mana",
    "protection",
    "restorative",
    "rejuvenation",
    "swiftness",
    "strength",
    "agility",
    "intellect",
    "stamina",
    "fortitude",
    "defense",
    "giants",
    "mongoose",
    "titans",
    "supreme",
    "power",
    "wisdom",
    "fire",
    "frost",
    "shadow",
    "nature",
    "arcane",
    "bandage",
    "runecloth",
    "sharpening",
    "weightstone",
    "wizard",
    "juju",
    "essence",
    "elemental",
    "heavy",
    "runecloth",
    "mageweave",
    "silk",
    "stone",
    "grinding",
    "food",
    "feast",
    "smoked",
    "roasted",
    "dragonbreath",
  ],
  fr: [
    ...TIERS.fr,
    ...TYPES.fr,
    "soins",
    "mana",
    "protection",
    "rapidité",
    "force",
    "agilité",
    "intelligence",
    "endurance",
    "défense",
    "géants",
    "mangouste",
    "titans",
    "suprématie",
    "sagesse",
    "pouvoir",
    "feu",
    "givre",
    "ombre",
    "nature",
    "arcanes",
    "bandage",
    "étoffe",
    "aiguisage",
    "lest",
    "sorcier",
    "essence",
    "élémentaire",
    "épais",
    "étoffe",
    "tisse",
    "soie",
    "pierre",
    "nourriture",
    "festin",
    "fumé",
    "rôti",
  ],
};

function isTier(token: string, lang: Lang): boolean {
  return TIERS[lang].some((w) => normalize(w) === token);
}

function isType(token: string, lang: Lang): boolean {
  return TYPES[lang].some((w) => normalize(w) === token);
}

function completeIn(n: string, vocabulary: string[]): string | null | undefined {
  for (const word of vocabulary) {
    const w = normalize(word);
    if (w === n) return null;
    if (w.startsWith(n)) return word;
  }
  return undefined;
}

/**
 * Complète un mot tronqué d'au moins 3 lettres avec le vocabulaire de la langue choisie,
 * puis avec celui de l'autre langue (« great » tapé en français) ; null sinon.
 */
export function completeWord(token: string, lang: Lang): string | null {
  const n = normalize(token);
  if (n.length < 3) return null;
  const own = completeIn(n, VOCABULARY[lang]);
  if (own !== undefined) return own;
  return completeIn(n, VOCABULARY[lang === "fr" ? "en" : "fr"]) ?? null;
}

/**
 * Requêtes à envoyer à Wowhead pour une saisie, la saisie brute en premier.
 * - le dernier mot tronqué est complété : « great » → « greater » ;
 * - un palier seul est décliné par type : « greater » → « greater potion », « greater elixir »… ;
 * - un type seul est décliné par palier : « potion » → « major potion », « greater potion »….
 */
export function expandQuery(query: string, lang: Lang): string[] {
  const raw = query.trim().replace(/\s+/g, " ");
  const queries: string[] = [];
  const add = (q: string) => {
    const key = normalize(q);
    if (key !== "" && queries.length < MAX_QUERIES && !queries.some((x) => normalize(x) === key)) {
      queries.push(q);
    }
  };
  add(raw);
  if (raw === "") return queries;

  const words = raw.split(" ");
  const completion = completeWord(words[words.length - 1], lang);
  if (completion) words[words.length - 1] = completion;
  const base = words.join(" ");
  add(base);

  const tokens = words.map(normalize);
  const hasTier = tokens.some((t) => isTier(t, lang));
  const hasType = tokens.some((t) => isType(t, lang));
  // Ordre naturel des noms : « Greater Mana Potion » en anglais, « Potion de mana supérieure » en français.
  if (hasTier && !hasType) {
    for (const type of TYPES[lang]) add(lang === "en" ? `${base} ${type}` : `${type} ${base}`);
  } else if (hasType && !hasTier) {
    for (const tier of TIERS[lang]) add(lang === "en" ? `${tier} ${base}` : `${base} ${tier}`);
  }
  return queries;
}

/** Qualité de la correspondance d'un mot cherché avec les mots d'un nom (0 : absent). */
function tokenScore(token: string, words: string[], name: string): number {
  let best = 0;
  for (const w of words) {
    if (w === token) return 3;
    if (w.startsWith(token)) best = 2;
  }
  if (best === 0 && name.includes(token)) best = 1;
  return best;
}

/**
 * Classe des suggestions pour une saisie : d'abord les objets qui contiennent tous les mots
 * tapés (au début d'un mot de préférence), puis par pertinence, puis par ordre alphabétique
 * pour que « Greater Healing Potion » et « Greater Mana Potion » se suivent.
 * Les doublons (même numéro d'objet) sont retirés.
 */
export function rankSuggestions<T extends { id: number; name: string }>(
  query: string,
  items: T[],
  lang: Lang,
  limit = MAX_SUGGESTIONS,
  { strict = false }: { strict?: boolean } = {},
): T[] {
  const tokens = tokenize(query);
  const q = tokens.join(" ");
  const collator = new Intl.Collator(lang, { sensitivity: "base", numeric: true });
  const seen = new Set<number>();
  const scored: { item: T; all: boolean; score: number }[] = [];
  for (const item of items) {
    if (seen.has(item.id)) continue;
    seen.add(item.id);
    const name = normalize(item.name);
    const words = name.split(" ");
    let score = 0;
    let all = true;
    for (const t of tokens) {
      const s = tokenScore(t, words, name);
      if (s === 0) all = false;
      score += s;
    }
    if (q !== "" && name === q) score += 6;
    else if (q !== "" && name.startsWith(q)) score += 3;
    if (tokens.length > 0 && words[0].startsWith(tokens[0])) score += 1;
    if (strict && !all) continue;
    scored.push({ item, all, score });
  }
  scored.sort(
    (a, b) =>
      Number(b.all) - Number(a.all) ||
      b.score - a.score ||
      collator.compare(a.item.name, b.item.name),
  );
  return scored.slice(0, limit).map((s) => s.item);
}

/** Mots outils ignorés pour déduire de nouvelles recherches. */
const STOPWORDS = new Set(["de", "des", "du", "la", "le", "les", "of", "the", "and", "et", "a"]);

/**
 * Second passage, sans liste fixe : à partir des noms déjà trouvés,
 * - complète le dernier mot tapé par le mot le plus fréquent qui le prolonge ;
 * - ajoute les mots qui accompagnent le plus souvent la saisie (« potion » → « healing »,
 *   « mana »…) pour aller chercher les autres variantes.
 * Les requêtes déjà envoyées (`done`) ne sont pas répétées.
 */
export function deriveQueries(
  query: string,
  names: string[],
  done: string[],
  max = MAX_DERIVED_QUERIES,
): string[] {
  const rawWords = query.trim().split(/\s+/).filter(Boolean);
  const tokens = tokenize(query);
  if (tokens.length === 0 || rawWords.length === 0) return [];
  const last = tokens[tokens.length - 1];
  const sent = new Set(done.map(normalize));
  // Forme d'origine (accents compris) de chaque mot normalisé : Wowhead la reçoit telle quelle.
  const original = new Map<string, string>();
  const completions = new Map<string, number>();
  const companions = new Map<string, number>();
  for (const name of names) {
    const words = name
      .toLowerCase()
      .split(/[^\p{L}\p{N}]+/u)
      .filter(Boolean)
      .map((w) => ({ w, n: normalize(w) }));
    // Seuls les noms qui contiennent déjà tous les mots tapés renseignent sur la saisie.
    if (!tokens.every((t) => words.some(({ n }) => n.startsWith(t)))) continue;
    const seen = new Set<string>();
    for (const { w, n } of words) {
      if (seen.has(n) || n.length < 3 || STOPWORDS.has(n) || /^\d+$/.test(n)) continue;
      seen.add(n);
      if (!original.has(n)) original.set(n, w);
      if (n !== last && n.startsWith(last)) completions.set(n, (completions.get(n) ?? 0) + 1);
      else if (!tokens.some((t) => n.startsWith(t)))
        companions.set(n, (companions.get(n) ?? 0) + 1);
    }
  }
  const byCount = (m: Map<string, number>) =>
    [...m.entries()].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0])).map(([w]) => w);
  const completed = byCount(completions)[0];
  const base = completed
    ? [...rawWords.slice(0, -1), original.get(completed)!].join(" ")
    : rawWords.join(" ");
  const out: string[] = [];
  const add = (q: string) => {
    const key = normalize(q);
    if (out.length < max && !sent.has(key) && !out.some((x) => normalize(x) === key)) out.push(q);
  };
  add(base);
  // Un mot qui revient au moins deux fois signale une famille de variantes.
  for (const n of byCount(companions)) {
    if ((companions.get(n) ?? 0) < 2) break;
    add(`${base} ${original.get(n)!}`);
  }
  return out;
}

export type HighlightPart = { text: string; match: boolean };

/**
 * Découpe un nom en morceaux surlignés là où un mot commence par un mot tapé
 * (accents et casse ignorés), pour l'affichage des suggestions.
 */
export function highlightParts(name: string, query: string): HighlightPart[] {
  const tokens = tokenize(query);
  if (tokens.length === 0 || name === "") return [{ text: name, match: false }];
  // Version normalisée caractère par caractère, pour garder les positions du nom d'origine.
  const chars = Array.from(name);
  const norm = chars.map((c) => {
    const n = c.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase();
    return n.length === 1 ? n : " ";
  });
  const isWordChar = (c: string) => /[\p{L}\p{N}]/u.test(c);
  const marked = new Array<boolean>(chars.length).fill(false);
  for (let i = 0; i < chars.length; i++) {
    if (!isWordChar(norm[i]) || (i > 0 && isWordChar(norm[i - 1]))) continue;
    for (const t of tokens) {
      if (norm.slice(i, i + t.length).join("") === t) {
        for (let k = i; k < i + t.length; k++) marked[k] = true;
      }
    }
  }
  const parts: HighlightPart[] = [];
  for (let i = 0; i < chars.length; i++) {
    const last = parts[parts.length - 1];
    if (last && last.match === marked[i]) last.text += chars[i];
    else parts.push({ text: chars[i], match: marked[i] });
  }
  return parts;
}
