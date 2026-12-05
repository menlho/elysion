import { describe, expect, it } from "vitest";
import { qualityClass } from "@/lib/resources/quality";
import {
  groupByCategory,
  guessCategory,
  parseItemReference,
  parseResourceForm,
  wowheadItemUrl,
} from "@/lib/resources/schema";

function form(values: Record<string, string>) {
  const data = new FormData();
  for (const [k, v] of Object.entries(values)) data.set(k, v);
  return data;
}

const valid = {
  category: "flask",
  name: "Flacon des Titans",
  itemId: "13510",
  note: "",
  sortOrder: "2",
  quantity: "20",
  itemIcon: "INV_Potion_62",
  itemQuality: "1",
};

describe("référence d'objet Wowhead", () => {
  it("accepte un numéro ou un lien Wowhead, vide = aucun objet", () => {
    expect(parseItemReference("13510")).toBe(13510);
    expect(parseItemReference(" 13510 ")).toBe(13510);
    expect(
      parseItemReference("https://www.wowhead.com/forever/item=13510/flask-of-the-titans"),
    ).toBe(13510);
    expect(parseItemReference("https://www.wowhead.com/forever/fr/item=13510")).toBe(13510);
    expect(parseItemReference("https://fr.wowhead.com/item=13510")).toBe(13510);
    expect(parseItemReference("")).toBeNull();
  });

  it("refuse tout le reste", () => {
    for (const bad of [
      "0",
      "99999999",
      "abc",
      "http://www.wowhead.com/item=1",
      "https://evil.example/item=13510",
      "https://wowhead.com.evil.example/item=13510",
      "https://www.wowhead.com/classic/spell=13510",
      "javascript:alert(1)",
    ]) {
      expect(parseItemReference(bad)).toBeUndefined();
    }
  });

  it("construit le lien Wowhead selon la langue", () => {
    expect(wowheadItemUrl(13510, "fr")).toBe("https://www.wowhead.com/forever/fr/item=13510");
    expect(wowheadItemUrl(13510, "en")).toBe("https://www.wowhead.com/forever/item=13510");
  });
});

describe("formulaire de ressource", () => {
  it("valide et normalise la saisie", () => {
    expect(parseResourceForm(form(valid))).toEqual({
      category: "flask",
      name: "Flacon des Titans",
      itemId: 13510,
      itemIcon: "inv_potion_62",
      itemQuality: 1,
      note: null,
      sortOrder: 2,
      quantity: 20,
      quantityMax: false,
    });
    expect(
      parseResourceForm(form({ ...valid, itemId: "", note: " Pour Onyxia ", sortOrder: "" })),
    ).toMatchObject({ itemId: null, note: "Pour Onyxia", sortOrder: 0 });
  });

  it("« Un maximum » remplace la quantité, même saisie", () => {
    const data = form({ ...valid, quantity: "12" });
    data.set("quantityMax", "on");
    expect(parseResourceForm(data)).toMatchObject({ quantity: null, quantityMax: true });
    const empty = form({ ...valid, quantity: "" });
    empty.set("quantityMax", "on");
    expect(parseResourceForm(empty)).toMatchObject({ quantity: null, quantityMax: true });
  });

  it("devine la catégorie quand elle est automatique ou absente", () => {
    expect(parseResourceForm(form({ ...valid, category: "" }))?.category).toBe("flask");
    expect(
      parseResourceForm(form({ ...valid, category: "auto", name: "Elixir of the Mongoose" }))
        ?.category,
    ).toBe("elixir");
    expect(
      parseResourceForm(form({ ...valid, category: "food", name: "Flacon décoratif" }))?.category,
    ).toBe("food");
  });

  it("oublie icône et qualité quand l'objet n'est pas lié à Wowhead", () => {
    expect(parseResourceForm(form({ ...valid, itemId: "" }))).toMatchObject({
      itemIcon: null,
      itemQuality: null,
    });
    expect(parseResourceForm(form({ ...valid, itemIcon: "", itemQuality: "" }))).toMatchObject({
      itemIcon: null,
      itemQuality: null,
    });
  });

  it.each([
    ["category", "armure"],
    ["name", "x"],
    ["name", "x".repeat(81)],
    ["itemId", "pas-un-objet"],
    ["note", "x".repeat(201)],
    ["sortOrder", "-1"],
    ["sortOrder", "1000"],
    ["quantity", ""],
    ["quantity", "0"],
    ["quantity", "10000"],
    ["quantity", "2.5"],
    ["quantity", "-3"],
    ["quantity", "1e3"],
    ["itemIcon", "../../evil"],
    ["itemIcon", "inv potion"],
    ["itemIcon", "x".repeat(81)],
    ["itemQuality", "8"],
    ["itemQuality", "-1"],
    ["itemQuality", "épique"],
  ])("refuse %s = %j", (field, value) => {
    expect(parseResourceForm(form({ ...valid, [field]: value }))).toBeNull();
  });
});

describe("catégories", () => {
  it.each([
    ["Flacon des Titans", "flask"],
    ["Flask of Supreme Power", "flask"],
    ["Élixir de la mangouste", "elixir"],
    ["Potion de soins majeure", "potion"],
    ["Major Healing Potion", "potion"],
    ["Parchemin de Force IV", "scroll"],
    ["Poisson-chat grillé", "food"],
    ["Smoked Desert Dumplings", "other"],
    ["Poudre arcanique", "reagent"],
    ["Huile de mana brillante", "other"],
  ])("%s → %s", (name, category) => {
    expect(guessCategory(name)).toBe(category);
  });

  it("regroupe dans l'ordre fixe, sans catégorie vide", () => {
    const rows = [
      { id: 1, category: "food" as const },
      { id: 2, category: "flask" as const },
      { id: 3, category: "food" as const },
    ];
    expect(groupByCategory(rows)).toEqual([
      { category: "flask", items: [{ id: 2, category: "flask" }] },
      {
        category: "food",
        items: [
          { id: 1, category: "food" },
          { id: 3, category: "food" },
        ],
      },
    ]);
  });

  it("colore selon la qualité, blanc par défaut", () => {
    expect(qualityClass(4)).toBe("text-[#a335ee]");
    expect(qualityClass(null)).toBe("text-fg");
    expect(qualityClass(undefined)).toBe("text-fg");
  });
});
