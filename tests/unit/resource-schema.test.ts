import { describe, expect, it } from "vitest";
import { parseItemReference, parseResourceForm, wowheadItemUrl } from "@/lib/resources/schema";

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

  it("utilise la catégorie « divers » quand elle n'est pas saisie", () => {
    expect(parseResourceForm(form({ ...valid, category: "" }))?.category).toBe("other");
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
  ])("refuse %s = %j", (field, value) => {
    expect(parseResourceForm(form({ ...valid, [field]: value }))).toBeNull();
  });
});
