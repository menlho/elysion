import { describe, expect, it } from "vitest";
import {
  completeWord,
  expandQuery,
  highlightParts,
  MAX_QUERIES,
  normalize,
  deriveQueries,
  rankSuggestions,
  tokenize,
} from "@/lib/resources/item-search";

const item = (id: number, name: string) => ({ id, name });

describe("normalisation", () => {
  it("ignore casse, accents et ponctuation", () => {
    expect(normalize("  Élixir d'Agilité  supérieure ")).toBe("elixir d agilite superieure");
    expect(tokenize("Potion de soins")).toEqual(["potion", "de", "soins"]);
    expect(tokenize("   ")).toEqual([]);
  });
});

describe("complétion du dernier mot", () => {
  it("complète un mot tronqué connu", () => {
    expect(completeWord("great", "en")).toBe("greater");
    expect(completeWord("Pot", "en")).toBe("potion");
    expect(completeWord("elix", "fr")).toBe("élixir");
    expect(completeWord("supé", "fr")).toBe("supérieure");
  });

  it("ne mélange jamais les langues", () => {
    expect(completeWord("great", "fr")).toBeNull();
    expect(completeWord("nourr", "en")).toBeNull();
    expect(expandQuery("great", "fr")).toEqual(["great"]);
  });

  it("ne touche pas un mot complet, trop court ou inconnu", () => {
    expect(completeWord("greater", "en")).toBeNull();
    expect(completeWord("gr", "en")).toBeNull();
    expect(completeWord("zzz", "en")).toBeNull();
  });
});

describe("élargissement de la requête", () => {
  it("décline un palier par type de consommable", () => {
    expect(expandQuery("great", "en")).toEqual([
      "great",
      "greater",
      "greater potion",
      "greater elixir",
      "greater flask",
      "greater scroll",
    ]);
    expect(expandQuery("supérieure", "fr")).toEqual([
      "supérieure",
      "potion supérieure",
      "élixir supérieure",
      "flacon supérieure",
      "parchemin supérieure",
      "huile supérieure",
    ]);
  });

  it("décline un type par palier", () => {
    expect(expandQuery("Potion", "en")).toEqual([
      "Potion",
      "major Potion",
      "superior Potion",
      "greater Potion",
      "lesser Potion",
      "minor Potion",
    ]);
    expect(expandQuery("potion de soins", "fr")).toEqual([
      "potion de soins",
      "potion de soins majeure",
      "potion de soins excellente",
      "potion de soins supérieure",
      "potion de soins inférieure",
      "potion de soins mineure",
    ]);
  });

  it("n'élargit pas une saisie déjà précise et reste borné", () => {
    expect(expandQuery("greater healing potion", "en")).toEqual(["greater healing potion"]);
    expect(expandQuery("  sagesse   distillée ", "fr")).toEqual(["sagesse distillée"]);
    expect(expandQuery("", "fr")).toEqual([]);
    expect(expandQuery("pot", "en").length).toBeLessThanOrEqual(MAX_QUERIES);
  });
});

describe("classement des suggestions", () => {
  it("regroupe les variantes et place les objets complets en premier", () => {
    const ranked = rankSuggestions(
      "greater",
      [
        item(1, "Elixir of Greater Defense"),
        item(2, "Greater Mana Potion"),
        item(3, "Major Healing Potion"),
        item(4, "Greater Healing Potion"),
        item(2, "Greater Mana Potion"),
        item(5, "Greater Arcane Elixir"),
      ],
      "en",
    );
    expect(ranked.map((i) => i.id)).toEqual([5, 4, 2, 1, 3]);
  });

  it("préfère le nom exact, puis le début de nom, puis un mot entier", () => {
    const ranked = rankSuggestions(
      "potion",
      [
        item(1, "Healing Potion"),
        item(2, "Potion"),
        item(3, "Potion de soins"),
        item(4, "Potionneur"),
      ],
      "fr",
    );
    expect(ranked.map((i) => i.id)).toEqual([2, 3, 4, 1]);
  });

  it("accepte des mots dans le désordre et sans accents", () => {
    const ranked = rankSuggestions(
      "soins sup",
      [item(1, "Potion de mana supérieure"), item(2, "Potion de soins supérieure")],
      "fr",
    );
    expect(ranked[0].id).toBe(2);
    expect(rankSuggestions("x", [item(1, "a"), item(2, "b")], "fr", 1)).toHaveLength(1);
    expect(
      rankSuggestions("soins", [item(1, "Potion de mana"), item(2, "Potion de soins")], "fr", 20, {
        strict: true,
      }),
    ).toEqual([item(2, "Potion de soins")]);
  });
});

describe("recherches déduites des noms trouvés", () => {
  const names = [
    "Potion de soins",
    "Potion de soins supérieure",
    "Potion de mana",
    "Potion de mana majeure",
    "Potion de rage",
    "Flacon des Titans",
  ];

  it("ajoute les mots qui accompagnent souvent la saisie, accents conservés", () => {
    expect(deriveQueries("potion", names, ["potion"])).toEqual(["potion mana", "potion soins"]);
    expect(
      deriveQueries(
        "Potion",
        ["Élixir de défense", "Élixir de défense supérieure", "Élixir de géant"],
        ["x"],
      ),
    ).toEqual(["Potion"]);
    expect(
      deriveQueries(
        "élix",
        ["Élixir de défense", "Élixir de défense supérieure", "Élixir des géants"],
        ["élix"],
      ),
    ).toEqual(["élixir", "élixir défense"]);
  });

  it("complète le dernier mot par le mot le plus fréquent des noms", () => {
    expect(deriveQueries("pot so", names, [])).toEqual(["pot soins"]);
  });

  it("ne répète rien, reste borné et ignore une saisie vide", () => {
    expect(deriveQueries("potion", names, ["potion", "potion mana", "potion soins"])).toEqual([]);
    expect(deriveQueries("potion", names, [], 1)).toEqual(["potion"]);
    expect(deriveQueries("  ", names, [])).toEqual([]);
  });
});

describe("surlignage", () => {
  it("surligne les débuts de mots trouvés, accents compris", () => {
    expect(highlightParts("Élixir d'agilité supérieure", "elix sup")).toEqual([
      { text: "Élix", match: true },
      { text: "ir d'agilité ", match: false },
      { text: "sup", match: true },
      { text: "érieure", match: false },
    ]);
  });

  it("ne surligne pas au milieu d'un mot", () => {
    expect(highlightParts("Superior Potion", "rior")).toEqual([
      { text: "Superior Potion", match: false },
    ]);
    expect(highlightParts("Potion", "")).toEqual([{ text: "Potion", match: false }]);
  });
});
