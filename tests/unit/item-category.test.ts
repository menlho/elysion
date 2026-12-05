import { beforeEach, describe, expect, it, vi } from "vitest";
import {
  fetchItemCategory,
  ITEM_NAMESPACES,
  parseItemCategory,
  resetItemCategoryCache,
} from "@/server/integrations/item-category";

const potion = {
  id: 13510,
  name: { fr_FR: "Flacon des Titans", en_GB: "Flask of the Titans", en_US: "Flask of the Titans" },
  item_class: { id: 0, name: { fr_FR: "Consommable", en_GB: "Consumable", en_US: "Consumable" } },
  item_subclass: { id: 3, name: { fr_FR: "Flacon", en_GB: "Flask", en_US: "Flask" } },
};
const credentials = { clientId: "id", clientSecret: "secret" };

function json(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), { status });
}

beforeEach(() => resetItemCategoryCache());

describe("lecture de la catégorie d'un objet", () => {
  it("lit classe et sous-classe en français et en anglais", () => {
    expect(parseItemCategory(potion)).toEqual({
      classId: 0,
      subclassId: 3,
      className: { fr: "Consommable", en: "Consumable" },
      subclassName: { fr: "Flacon", en: "Flask" },
      name: { fr: "Flacon des Titans", en: "Flask of the Titans" },
    });
  });

  it("laisse le nom de côté s'il manque ou s'il est vide", () => {
    const { name, ...withoutName } = potion;
    void name;
    expect(parseItemCategory(withoutName)?.name).toBeNull();
    expect(parseItemCategory({ ...potion, name: { fr_FR: " " } })?.name).toBeNull();
    expect(parseItemCategory({ ...potion, name: "Flask" })?.name).toEqual({
      fr: "Flask",
      en: "Flask",
    });
  });

  it("accepte un nom simple et se rabat sur l'anglais américain", () => {
    expect(
      parseItemCategory({
        item_class: { id: 7, name: "Artisanat" },
        item_subclass: { id: 5, name: { en_US: "Cloth" } },
      }),
    ).toMatchObject({
      className: { fr: "Artisanat", en: "Artisanat" },
      subclassName: { fr: "Cloth", en: "Cloth" },
    });
  });

  it("refuse une réponse incomplète ou invalide", () => {
    expect(parseItemCategory(null)).toBeNull();
    expect(parseItemCategory({ item_class: potion.item_class })).toBeNull();
    expect(
      parseItemCategory({ ...potion, item_subclass: { id: 3, name: { fr_FR: "  " } } }),
    ).toBeNull();
    expect(parseItemCategory({ ...potion, item_class: { id: -1, name: "x" } })).toBeNull();
  });
});

describe("base d'objets Blizzard", () => {
  it("obtient un jeton d'application, le garde en cache et essaie les espaces de noms dans l'ordre", async () => {
    const fetchImpl = vi.fn<typeof fetch>(async (input) => {
      const url = String(input);
      if (url.includes("oauth.battle.net/token")) {
        return json({ access_token: "tok", expires_in: 3600 });
      }
      // Forever inconnu : on passe à Classic Era.
      if (url.includes(ITEM_NAMESPACES[0])) return json({}, 404);
      return json(potion);
    });
    const first = await fetchItemCategory(13510, { credentials, fetchImpl });
    expect(first?.subclassName.fr).toBe("Flacon");
    await fetchItemCategory(13510, { credentials, fetchImpl });

    const calls = fetchImpl.mock.calls.map(([input]) => String(input));
    expect(calls.filter((u) => u.includes("token"))).toHaveLength(1);
    expect(calls[1]).toBe(
      `https://eu.api.blizzard.com/data/wow/item/13510?namespace=${ITEM_NAMESPACES[0]}`,
    );
    expect(calls[2]).toContain(`namespace=${ITEM_NAMESPACES[1]}`);
    const tokenInit = fetchImpl.mock.calls[0][1]!;
    expect(tokenInit.method).toBe("POST");
    expect((tokenInit.headers as Record<string, string>).Authorization).toBe(
      `Basic ${Buffer.from("id:secret").toString("base64")}`,
    );
    const itemInit = fetchImpl.mock.calls[1][1]!;
    expect((itemInit.headers as Record<string, string>).Authorization).toBe("Bearer tok");
  });

  it("renvoie null sans identifiants, sans objet valide, ou si rien n'est trouvé", async () => {
    const fetchImpl = vi.fn<typeof fetch>(async (input) =>
      String(input).includes("token")
        ? json({ access_token: "t", expires_in: 3600 })
        : json({}, 404),
    );
    expect(await fetchItemCategory(13510, { credentials: null, fetchImpl })).toBeNull();
    expect(await fetchItemCategory(0, { credentials, fetchImpl })).toBeNull();
    expect(fetchImpl).not.toHaveBeenCalled();
    expect(await fetchItemCategory(13510, { credentials, fetchImpl })).toBeNull();
    expect(fetchImpl).toHaveBeenCalledTimes(1 + ITEM_NAMESPACES.length);
  });

  it("ne lève jamais d'erreur si Blizzard est injoignable ou refuse le jeton", async () => {
    const down = vi.fn<typeof fetch>(async () => {
      throw new Error("réseau");
    });
    expect(await fetchItemCategory(13510, { credentials, fetchImpl: down })).toBeNull();
    const refused = vi.fn<typeof fetch>(async () => json({ error: "invalid_client" }, 401));
    expect(await fetchItemCategory(13510, { credentials, fetchImpl: refused })).toBeNull();
  });
});
