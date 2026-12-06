/**
 * Recherche d'objets « intelligente » : complète le dernier mot tapé, élargit la requête
 * envoyée à Wowhead (paliers et types de consommables), puis classe localement les
 * suggestions pour que les variantes d'un même objet se suivent.
 *
 * Module pur (aucun accès réseau) : utilisé côté serveur pour la recherche et côté client
 * pour surligner les mots trouvés.
 */

export type Lang = "fr" | "en";

/** Nombre maximal de requêtes Wowhead lancées pour une saisie. */
export const MAX_QUERIES = 6;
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
  ],
};

function isTier(token: string, lang: Lang): boolean {
  return TIERS[lang].some((w) => normalize(w) === token);
}

function isType(token: string, lang: Lang): boolean {
  return TYPES[lang].some((w) => normalize(w) === token);
}

/** Complète un mot tronqué d'au moins 3 lettres avec le vocabulaire, ou null. */
export function completeWord(token: string, lang: Lang): string | null {
  if (token.length < 3) return null;
  const n = normalize(token);
  for (const word of VOCABULARY[lang]) {
    const w = normalize(word);
    if (w === n) return null;
    if (w.startsWith(n)) return word;
  }
  return null;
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
