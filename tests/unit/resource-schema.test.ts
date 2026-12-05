import { describe, expect, it } from "vitest";
import { qualityClass } from "@/lib/resources/quality";
import {
  groupByItemClass,
  parseItemReference,
  parseResourceForm,
  wowheadItemUrl,
  localizedName,
} from "@/lib/resources/schema";

function form(values: Record<string, string>) {
  const data = new FormData();
  for (const [k, v] of Object.entries(values)) data.set(k, v);
  return data;
}

const valid = {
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

  it("ignore une catégorie envoyée par le formulaire", () => {
    expect(parseResourceForm(form({ ...valid, category: "armure" }))).not.toHaveProperty(
      "category",
    );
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
  const cat = (
    itemClass: number | null,
    itemSubclass: number | null,
    fr: [string, string] | null,
    id: number,
  ) => ({
    id,
    itemClass,
    itemSubclass,
    classNameFr: fr?.[0] ?? null,
    classNameEn: fr ? `${fr[0]} (en)` : null,
    subclassNameFr: fr?.[1] ?? null,
    subclassNameEn: fr ? `${fr[1]} (en)` : null,
  });

  it("regroupe par sous-classe, triée par classe puis sous-classe, inconnus en dernier", () => {
    const rows = [
      cat(7, 5, ["Artisanat", "Tissu"], 1),
      cat(null, null, null, 2),
      cat(0, 5, ["Consommable", "Nourriture"], 3),
      cat(0, 1, ["Consommable", "Potion"], 4),
      cat(0, 5, ["Consommable", "Nourriture"], 5),
    ];
    const groups = groupByItemClass(rows, "fr");
    expect(
      groups.map((g) => [g.key, g.className, g.subclassName, g.items.map((i) => i.id)]),
    ).toEqual([
      ["c0-1", "Consommable", "Potion", [4]],
      ["c0-5", "Consommable", "Nourriture", [3, 5]],
      ["c7-5", "Artisanat", "Tissu", [1]],
      ["autres", null, null, [2]],
    ]);
    expect(groupByItemClass(rows, "en")[0]).toMatchObject({
      className: "Consommable (en)",
      subclassName: "Potion (en)",
    });
    expect(groupByItemClass([], "fr")).toEqual([]);
  });

  it("colore selon la qualité, blanc par défaut", () => {
    expect(qualityClass(4)).toBe("text-[#a335ee]");
    expect(qualityClass(null)).toBe("text-fg");
    expect(qualityClass(undefined)).toBe("text-fg");
  });
});

describe("localizedName", () => {
  it("affiche le nom traduit dans la langue du site, sinon la saisie", () => {
    const row = { name: "Moonclot", nameFr: "Étoffe lunaire", nameEn: "Mooncloth" };
    expect(localizedName(row, "fr")).toBe("Étoffe lunaire");
    expect(localizedName(row, "en")).toBe("Mooncloth");
    expect(localizedName({ name: "Libre", nameFr: null, nameEn: null }, "en")).toBe("Libre");
    expect(localizedName({ name: "Libre" }, "fr")).toBe("Libre");
  });
});
