import { beforeEach, describe, expect, it } from "vitest";
import { deflateSync } from "node:zlib";
import { resetBlizzardToken } from "@/server/integrations/blizzard-token";
import { clearRenderBoundsCache } from "@/server/integrations/render-bounds";
import {
  fetchCharacterArmory,
  parseEquipment,
  parseFullRender,
  parseItemIcon,
  parseTalents,
} from "@/server/integrations/character-armory";

const credentials = { clientId: "id", clientSecret: "secret" };
/** PNG RGBA d'un pixel opaque. */
const TINY_PNG = (() => {
  const chunk = (type: string, data: Buffer) => {
    const head = Buffer.alloc(8);
    head.writeUInt32BE(data.length, 0);
    head.write(type, 4, "latin1");
    return Buffer.concat([head, data, Buffer.alloc(4)]);
  };
  const ihdr = Buffer.from([0, 0, 0, 1, 0, 0, 0, 1, 8, 6, 0, 0, 0]);
  return Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    chunk("IHDR", ihdr),
    chunk("IDAT", deflateSync(Buffer.from([0, 10, 20, 30, 255]))),
    chunk("IEND", Buffer.alloc(0)),
  ]);
})();
const RENDER = "https://render.worldofwarcraft.com/forever-eu/character/138/678282-main-raw.png";
const ICON = "https://render.worldofwarcraft.com/eu/icons/56/inv_helmet_15.jpg";
const korvash = { name: "Korvash", surname: "Lavaillant", bnetId: "678282" };

function json(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "Content-Type": "application/json" },
  });
}

beforeEach(() => resetBlizzardToken());

const equipment = {
  equipped_items: [
    {
      slot: { type: "MAIN_HAND", name: "Main Hand" },
      item: { id: 19019 },
      name: "Thunderfury",
      quality: { type: "LEGENDARY" },
      level: { value: 80 },
    },
    {
      slot: { type: "HEAD" },
      item: { id: 16921 },
      name: "Halo of Transcendence",
      quality: { type: "EPIC" },
      level: { value: 76 },
      enchantments: [
        {
          display_string: "Enchanted: +8 Stamina",
          enchantment_id: 2545,
          enchantment_slot: { type: "TEMPORARY" },
        },
        {
          display_string: "Enchanted: Arcanum of Rapidity",
          enchantment_id: 2543,
          enchantment_slot: { type: "PERMANENT" },
        },
      ],
    },
    { slot: { type: "HEAD" }, item: { id: 1 }, name: "Doublon" },
    { slot: { type: "AMMO" }, item: { id: 2 }, name: "Emplacement inconnu" },
    { slot: { type: "NECK" }, item: { id: -1 }, name: "Identifiant invalide" },
    { slot: { type: "SHIRT" }, item: { id: 45 }, name: "Chemise", level: { value: 0 } },
    "n'importe quoi",
  ],
};

describe("parseEquipment", () => {
  it("lit les noms localisés renvoyés sans paramètre locale (cas réel)", () => {
    const localized = {
      equipped_items: [
        {
          slot: { type: "HEAD", name: { fr_FR: "Tête", en_GB: "Head" } },
          item: { id: 16921 },
          name: { fr_FR: "Auréole de transcendance", en_GB: "Halo of Transcendence" },
          quality: { type: "EPIC", name: { fr_FR: "Épique" } },
          level: { value: 76, display_string: { fr_FR: "Niveau d'objet 76" } },
          enchantments: [
            {
              display_string: { fr_FR: "Enchanté : +8 Intelligence", en_GB: "Enchanted: +8 Int" },
              enchantment_id: 2543,
              enchantment_slot: { type: "PERMANENT" },
            },
          ],
        },
      ],
    };
    expect(parseEquipment(localized)).toEqual([
      {
        slot: "HEAD",
        itemId: 16921,
        name: "Auréole de transcendance",
        quality: 4,
        itemLevel: 76,
        enchantId: 2543,
        enchant: "+8 Intelligence",
        iconUrl: null,
      },
    ]);
    expect(parseEquipment(localized, "en")[0]).toMatchObject({
      name: "Halo of Transcendence",
      enchant: "+8 Int",
    });
  });

  it("garde les objets valides dans l'ordre de l'armurerie, avec l'enchantement permanent", () => {
    expect(parseEquipment(equipment)).toEqual([
      {
        slot: "HEAD",
        itemId: 16921,
        name: "Halo of Transcendence",
        quality: 4,
        itemLevel: 76,
        enchantId: 2543,
        enchant: "Arcanum of Rapidity",
        iconUrl: null,
      },
      {
        slot: "SHIRT",
        itemId: 45,
        name: "Chemise",
        quality: 1,
        itemLevel: null,
        enchantId: null,
        enchant: null,
        iconUrl: null,
      },
      {
        slot: "MAIN_HAND",
        itemId: 19019,
        name: "Thunderfury",
        quality: 5,
        itemLevel: 80,
        enchantId: null,
        enchant: null,
        iconUrl: null,
      },
    ]);
  });

  it("renvoie une liste vide pour une réponse inattendue", () => {
    expect(parseEquipment(null)).toEqual([]);
    expect(parseEquipment({ equipped_items: "x" })).toEqual([]);
    expect(parseEquipment({})).toEqual([]);
  });
});

describe("images Blizzard", () => {
  it("prend le rendu en pied main-raw, sinon main", () => {
    expect(
      parseFullRender({
        assets: [
          { key: "avatar", value: "https://render.worldofwarcraft.com/a.jpg" },
          { key: "main", value: "https://render.worldofwarcraft.com/main.jpg" },
          { key: "main-raw", value: RENDER },
        ],
      }),
    ).toBe(RENDER);
    expect(
      parseFullRender({
        assets: [{ key: "main", value: "https://render.worldofwarcraft.com/m.jpg" }],
      }),
    ).toBe("https://render.worldofwarcraft.com/m.jpg");
  });

  it("refuse une image hors du serveur Blizzard ou mal formée", () => {
    expect(
      parseFullRender({ assets: [{ key: "main-raw", value: "https://evil.example/x.png" }] }),
    ).toBeNull();
    expect(
      parseFullRender({
        assets: [{ key: "main-raw", value: "http://render.worldofwarcraft.com/x.png" }],
      }),
    ).toBeNull();
    expect(parseFullRender({ assets: [{ key: "main-raw", value: "pas une url" }] })).toBeNull();
    expect(parseFullRender({ assets: [] })).toBeNull();
    expect(parseFullRender("x")).toBeNull();
    expect(parseItemIcon({ assets: [{ key: "icon", value: ICON }] })).toBe(ICON);
    expect(
      parseItemIcon({ assets: [{ key: "icon", value: "https://evil.example/i.jpg" }] }),
    ).toBeNull();
    expect(parseItemIcon(null)).toBeNull();
  });
});

describe("parseTalents", () => {
  it("lit le groupe actif au format Classic", () => {
    const trees = parseTalents({
      specialization_groups: [
        { is_active: false, specializations: [{ specialization_name: "Ignoré", spent_points: 5 }] },
        {
          is_active: true,
          specializations: [
            {
              specialization_name: "Discipline",
              spent_points: 21,
              talents: [
                {
                  talent: { id: 1 },
                  spell_tooltip: { spell: { id: 14751, name: "Inner Focus" } },
                  talent_rank: 1,
                },
                {
                  talent: { id: 2 },
                  spell_tooltip: { spell: { id: 14767, name: "Martyrdom" } },
                  talent_rank: 2,
                },
                { talent: { id: 3 } },
              ],
            },
            { specialization_name: "Holy", spent_points: 30, talents: [] },
            { specialization_name: "Shadow", spent_points: 0, talents: [] },
          ],
        },
      ],
    });
    expect(trees).toEqual([
      {
        name: "Discipline",
        points: 21,
        talents: [
          { talentId: 1, spellId: 14751, name: "Inner Focus", rank: 1 },
          { talentId: 2, spellId: 14767, name: "Martyrdom", rank: 2 },
        ],
        specId: null,
        layout: null,
      },
      { name: "Holy", points: 30, talents: [], specId: null, layout: null },
    ]);
  });

  it("lit aussi le format des arbres récents et compte les points", () => {
    const trees = parseTalents({
      specializations: [
        {
          specialization: { name: "Arcane" },
          selected_class_talents: [
            { tooltip: { talent: { name: "Blink" } }, rank: 1 },
            { tooltip: { spell_tooltip: { spell: { id: 1953, name: "Shimmer" } } }, rank: 2 },
          ],
        },
      ],
    });
    expect(trees).toEqual([
      {
        name: "Arcane",
        points: 3,
        talents: [
          { talentId: null, spellId: null, name: "Blink", rank: 1 },
          { talentId: null, spellId: 1953, name: "Shimmer", rank: 2 },
        ],
        specId: null,
        layout: null,
      },
    ]);
  });

  it("lit les noms localisés renvoyés sans paramètre locale", () => {
    const trees = parseTalents(
      {
        specialization_groups: [
          {
            is_active: true,
            specializations: [
              {
                specialization_name: { fr_FR: "Discipline", en_GB: "Discipline" },
                spent_points: 5,
                talents: [
                  {
                    talent: { id: 1 },
                    spell_tooltip: {
                      spell: { id: 14751, name: { en_GB: "Inner Focus", fr_FR: "Focalisation" } },
                    },
                    talent_rank: 5,
                  },
                ],
              },
            ],
          },
        ],
      },
      "en",
    );
    expect(trees).toEqual([
      {
        name: "Discipline",
        points: 5,
        talents: [{ talentId: 1, spellId: 14751, name: "Inner Focus", rank: 5 }],
        specId: null,
        layout: null,
      },
    ]);
  });

  it("renvoie une liste vide pour une réponse inattendue", () => {
    expect(parseTalents(null)).toEqual([]);
    expect(parseTalents({})).toEqual([]);
    expect(parseTalents({ specialization_groups: [{ specializations: [{}] }] })).toEqual([]);
  });
});

function blizzard(responses: Record<string, unknown>, failIcons = false) {
  const urls: string[] = [];
  const fetchImpl = (async (input: RequestInfo | URL) => {
    const url = String(input);
    urls.push(url);
    if (new URL(url).origin === "https://oauth.battle.net") {
      return json({ access_token: "token", expires_in: 3600 });
    }
    const path = new URL(url).pathname;
    if (path.startsWith("/data/wow/media/item/")) {
      if (failIcons) throw new Error("réseau");
      // Premier espace de noms absent, le second répond.
      return new URL(url).searchParams.get("namespace") === "static-forever-eu"
        ? json({}, 404)
        : json({ assets: [{ key: "icon", value: ICON }] });
    }
    for (const [suffix, body] of Object.entries(responses)) {
      if (path.endsWith(suffix)) return body === null ? json({}, 404) : json(body);
    }
    return json({}, 404);
  }) as typeof fetch;
  return { fetchImpl, urls };
}

describe("fetchCharacterArmory", () => {
  it("assemble équipement avec icônes, rendu et talents", async () => {
    const { fetchImpl, urls } = blizzard({
      "/equipment": equipment,
      "/character-media": { assets: [{ key: "main-raw", value: RENDER }] },
      "/specializations": {
        specialization_groups: [
          { is_active: true, specializations: [{ specialization_name: "Fire", spent_points: 31 }] },
        ],
      },
    });
    const armory = await fetchCharacterArmory(korvash, { credentials, fetchImpl });
    expect(armory.renderUrl).toBe(RENDER);
    expect(armory.talents).toEqual([
      { name: "Fire", points: 31, talents: [], specId: null, layout: null },
    ]);
    expect(armory.equipment?.map((i) => [i.slot, i.iconUrl])).toEqual([
      ["HEAD", ICON],
      ["SHIRT", ICON],
      ["MAIN_HAND", ICON],
    ]);
    expect(
      urls.some((u) => u.includes("/profile/wow/character/korvash-lavaillant/equipment")),
    ).toBe(true);
  });

  it("mesure la silhouette du rendu pour le cadrage", async () => {
    clearRenderBoundsCache();
    const { fetchImpl } = blizzard({
      "/character-media": { assets: [{ key: "main-raw", value: RENDER }] },
    });
    const withPng = (async (input: RequestInfo | URL, init?: RequestInit) =>
      String(input) === RENDER
        ? new Response(new Uint8Array(TINY_PNG), { status: 200 })
        : fetchImpl(input, init)) as typeof fetch;
    const armory = await fetchCharacterArmory(korvash, { credentials, fetchImpl: withPng });
    expect(armory.renderUrl).toBe(RENDER);
    expect(armory.renderBox).toEqual({ width: 1, height: 1, x: 0, y: 0, w: 1, h: 1 });
  });

  it("dessine les arbres quand Battle.net fournit leur disposition, sinon garde la liste", async () => {
    const node = (id: number, row: number, name: string, extra = {}) => ({
      id,
      display_row: row,
      display_col: 1,
      ranks: [{ rank: 1, tooltip: { talent: { id }, spell_tooltip: { spell: { id, name } } } }],
      ...extra,
    });
    const specs = {
      specialization_groups: [
        {
          is_active: true,
          specializations: [
            {
              specialization: { id: 256, name: "Discipline" },
              specialization_name: "Discipline",
              spent_points: 1,
              talents: [
                {
                  talent: { id: 1 },
                  spell_tooltip: { spell: { id: 1, name: "A" } },
                  talent_rank: 1,
                },
              ],
            },
            {
              specialization: { id: 257, name: "Holy" },
              specialization_name: "Holy",
              spent_points: 0,
              talents: [],
            },
          ],
        },
      ],
    };
    const treeHref = (spec: number) => ({
      spec_talent_tree: {
        key: {
          href: `https://eu.api.blizzard.com/data/wow/talent-tree/7/playable-specialization/${spec}`,
        },
      },
    });
    // Chemins d'arbre d'abord : la maquette répond au premier suffixe trouvé.
    const full = blizzard({
      "/talent-tree/7/playable-specialization/256": {
        spec_talent_nodes: [node(1, 0, "A"), node(2, 1, "B", { locked_by: [1] })],
      },
      "/talent-tree/7/playable-specialization/257": { spec_talent_nodes: [node(3, 0, "C")] },
      "/specializations": specs,
      "/playable-specialization/256": treeHref(256),
      "/playable-specialization/257": treeHref(257),
    });
    const drawn = await fetchCharacterArmory(korvash, { credentials, fetchImpl: full.fetchImpl });
    expect(
      drawn.talents?.map((t) => [t.name, t.layout?.nodes.map((n) => [n.name, n.rank])]),
    ).toEqual([
      [
        "Discipline",
        [
          ["A", 1],
          ["B", 0],
        ],
      ],
      ["Holy", [["C", 0]]],
    ]);

    // Un arbre sans disposition : tous en liste, l'arbre vide disparaît.
    const partial = blizzard({
      "/talent-tree/7/playable-specialization/256": { spec_talent_nodes: [node(1, 0, "A")] },
      "/specializations": specs,
      "/playable-specialization/256": treeHref(256),
    });
    const listed = await fetchCharacterArmory(korvash, {
      credentials,
      fetchImpl: partial.fetchImpl,
    });
    expect(listed.talents?.map((t) => [t.name, t.layout])).toEqual([["Discipline", null]]);
  });

  it("demande les noms dans la langue de la page", async () => {
    const { fetchImpl, urls } = blizzard({ "/equipment": equipment });
    await fetchCharacterArmory(korvash, { credentials, fetchImpl, lang: "en" });
    const profile = urls.filter((u) => u.includes("/profile/wow/character/"));
    expect(profile.length).toBe(3);
    expect(profile.every((u) => new URL(u).searchParams.get("locale") === "en_GB")).toBe(true);
    const { fetchImpl: fr, urls: frUrls } = blizzard({});
    await fetchCharacterArmory(korvash, { credentials, fetchImpl: fr });
    expect(
      frUrls
        .filter((u) => u.includes("/profile/wow/character/"))
        .every((u) => new URL(u).searchParams.get("locale") === "fr_FR"),
    ).toBe(true);
  });

  it("garde l'équipement sans icône si Blizzard ne répond pas pour les icônes", async () => {
    const { fetchImpl } = blizzard({ "/equipment": equipment }, true);
    const armory = await fetchCharacterArmory(korvash, { credentials, fetchImpl });
    expect(armory.equipment?.every((i) => i.iconUrl === null)).toBe(true);
    expect(armory.renderUrl).toBeNull();
    expect(armory.talents).toBeNull();
  });

  it("renvoie tout à null sans identifiants, sans surnom ou si tout échoue", async () => {
    const { fetchImpl, urls } = blizzard({});
    const empty = { equipment: null, renderUrl: null, renderBox: null, talents: null };
    expect(await fetchCharacterArmory(korvash, { credentials: null, fetchImpl })).toEqual(empty);
    expect(
      await fetchCharacterArmory({ ...korvash, surname: null }, { credentials, fetchImpl }),
    ).toEqual(empty);
    expect(urls).toEqual([]);
    expect(await fetchCharacterArmory(korvash, { credentials, fetchImpl })).toEqual(empty);
    expect(
      await fetchCharacterArmory(korvash, {
        credentials,
        fetchImpl: blizzard({ "/equipment": { equipped_items: [] }, "/specializations": {} })
          .fetchImpl,
      }),
    ).toEqual(empty);
  });
});
