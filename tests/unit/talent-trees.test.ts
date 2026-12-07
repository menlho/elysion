import { beforeEach, describe, expect, it } from "vitest";
import { resetBlizzardToken } from "@/server/integrations/blizzard-token";
import {
  fetchTreeLayout,
  layoutWithRanks,
  parseSpecTreeHref,
  parseSpellMediaIcon,
  parseTreeNodes,
  parseWowheadIcon,
  wowheadIconUrl,
} from "@/server/integrations/talent-trees";

const credentials = { clientId: "id", clientSecret: "secret" };
const TREE_PATH = "/data/wow/talent-tree/790/playable-specialization/256";

function rank(talentId: number, spellId: number, name: string) {
  return {
    rank: 1,
    tooltip: { talent: { id: talentId }, spell_tooltip: { spell: { id: spellId, name } } },
  };
}

/** Arbre Discipline réduit : deux rangées, une flèche, positions décalées de 1. */
const tree = {
  id: 790,
  spec_talent_nodes: [
    {
      id: 10,
      display_row: 1,
      display_col: 2,
      node_type: { type: "PASSIVE" },
      ranks: [rank(101, 14522, "Unbreakable Will"), rank(102, 14788, "Unbreakable Will")],
      unlocks: [20],
    },
    {
      id: 20,
      display_row: 2,
      display_col: 2,
      locked_by: [10, 999],
      ranks: [rank(201, 14751, "Inner Focus")],
    },
    {
      id: 30,
      display_row: 2,
      display_col: 4,
      ranks: [
        {
          rank: 1,
          tooltip: { talent: { id: 301, name: { fr_FR: "Martyre", en_GB: "Martyrdom" } } },
        },
      ],
    },
    { id: 40, display_row: 3, display_col: 1, ranks: [] },
  ],
  class_talent_nodes: [],
};

describe("parseSpecTreeHref", () => {
  it("garde le chemin d'un arbre Battle.net", () => {
    expect(
      parseSpecTreeHref({
        spec_talent_tree: {
          key: { href: `https://eu.api.blizzard.com${TREE_PATH}?namespace=static-forever-eu` },
          name: "Discipline",
        },
      }),
    ).toBe(TREE_PATH);
  });

  it("refuse une autre origine, un autre chemin ou une réponse inattendue", () => {
    const href = (h: string) => ({ spec_talent_tree: { key: { href: h } } });
    expect(parseSpecTreeHref(href(`https://evil.example${TREE_PATH}`))).toBeNull();
    expect(parseSpecTreeHref(href("https://eu.api.blizzard.com/data/wow/item/1"))).toBeNull();
    expect(parseSpecTreeHref(href("pas une url"))).toBeNull();
    expect(parseSpecTreeHref({})).toBeNull();
  });
});

describe("parseTreeNodes", () => {
  it("ramène les positions à 0, garde les prérequis connus et les sorts de chaque rang", () => {
    expect(parseTreeNodes(tree, "en")).toEqual([
      {
        id: 10,
        row: 0,
        col: 0,
        name: "Unbreakable Will",
        maxRank: 2,
        lockedBy: [],
        talentIds: [101, 102],
        spellIds: [14522, 14788],
      },
      {
        id: 20,
        row: 1,
        col: 0,
        name: "Inner Focus",
        maxRank: 1,
        lockedBy: [10],
        talentIds: [201],
        spellIds: [14751],
      },
      {
        id: 30,
        row: 1,
        col: 2,
        name: "Martyrdom",
        maxRank: 1,
        lockedBy: [],
        talentIds: [301],
        spellIds: [],
      },
    ]);
  });

  it("lit l'arbre de classe s'il n'y a pas d'arbre de spécialisation", () => {
    const nodes = parseTreeNodes({ class_talent_nodes: tree.spec_talent_nodes });
    expect(nodes?.map((n) => n.id)).toEqual([10, 20, 30]);
  });

  it("refuse un arbre vide, trop grand ou dont deux talents se chevauchent", () => {
    expect(parseTreeNodes(null)).toBeNull();
    expect(parseTreeNodes({ spec_talent_nodes: [] })).toBeNull();
    expect(parseTreeNodes({ spec_talent_nodes: [{ id: 1 }] })).toBeNull();
    const at = (id: number, row: number, col: number) => ({
      id,
      display_row: row,
      display_col: col,
      ranks: [rank(id, id, `T${id}`)],
    });
    expect(parseTreeNodes({ spec_talent_nodes: [at(1, 0, 0), at(2, 20, 0)] })).toBeNull();
    expect(parseTreeNodes({ spec_talent_nodes: [at(1, 0, 0), at(2, 0, 9)] })).toBeNull();
    expect(parseTreeNodes({ spec_talent_nodes: [at(1, 0, 0), at(2, 0, 0)] })).toBeNull();
    expect(
      parseTreeNodes({ spec_talent_nodes: Array.from({ length: 81 }, (_, i) => at(i + 1, 0, i)) }),
    ).toBeNull();
  });
});

describe("layoutWithRanks", () => {
  const nodes = parseTreeNodes(tree, "en")!;

  it("associe les rangs par talent, sort ou nom, et choisit le sort du rang appris", () => {
    const layout = layoutWithRanks(nodes, [
      { talentId: 102, spellId: 14788, name: "Unbreakable Will", rank: 2 },
      { talentId: null, spellId: 14751, name: "Inner Focus", rank: 1 },
      { talentId: null, spellId: 55555, name: "martyrdom", rank: 9 },
    ]);
    expect(layout.rows).toBe(2);
    expect(layout.cols).toBe(3);
    expect(layout.nodes.map((n) => [n.id, n.rank, n.spellId])).toEqual([
      [10, 2, 14788],
      [20, 1, 14751],
      // Rang plafonné ; sort du personnage faute de sort dans l'arbre.
      [30, 1, 55555],
    ]);
  });

  it("laisse à 0 les talents non appris, avec le sort du rang 1", () => {
    const layout = layoutWithRanks(nodes, []);
    expect(layout.nodes.map((n) => [n.id, n.rank, n.spellId])).toEqual([
      [10, 0, 14522],
      [20, 0, 14751],
      [30, 0, null],
    ]);
  });
});

describe("icônes", () => {
  it("n'accepte que des noms d'icône sûrs", () => {
    expect(wowheadIconUrl("Spell_Holy_InnerFire")).toBe(
      "https://wow.zamimg.com/images/wow/icons/large/spell_holy_innerfire.jpg",
    );
    expect(wowheadIconUrl("../../evil")).toBeNull();
    expect(parseWowheadIcon({ icon: "spell_holy_innerfire", tooltip: "<b>…</b>" })).toContain(
      "spell_holy_innerfire",
    );
    expect(parseWowheadIcon({})).toBeNull();
  });

  it("garde une icône Blizzard ou Wowhead en https seulement", () => {
    const media = (value: string) => ({ assets: [{ key: "icon", value }] });
    const blizzard = "https://render.worldofwarcraft.com/eu/icons/56/spell_holy_innerfire.jpg";
    expect(parseSpellMediaIcon(media(blizzard))).toBe(blizzard);
    expect(parseSpellMediaIcon(media("https://evil.example/x.jpg"))).toBeNull();
    expect(parseSpellMediaIcon(media("http://render.worldofwarcraft.com/x.jpg"))).toBeNull();
    expect(parseSpellMediaIcon(media("pas une url"))).toBeNull();
    expect(parseSpellMediaIcon({ assets: [] })).toBeNull();
  });
});

function json(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "Content-Type": "application/json" },
  });
}

function api({ blizzardIcons = false, wowhead = true, tree: body = tree as unknown } = {}) {
  const urls: string[] = [];
  const fetchImpl = (async (input: RequestInfo | URL) => {
    const url = new URL(String(input));
    urls.push(url.toString());
    if (url.origin === "https://oauth.battle.net") {
      return json({ access_token: "token", expires_in: 3600 });
    }
    if (url.pathname === "/data/wow/playable-specialization/256") {
      return json({
        spec_talent_tree: { key: { href: `https://eu.api.blizzard.com${TREE_PATH}?namespace=x` } },
      });
    }
    if (url.pathname === TREE_PATH) return body === null ? json({}, 404) : json(body);
    if (url.pathname.startsWith("/data/wow/media/spell/")) {
      return blizzardIcons
        ? json({
            assets: [
              { key: "icon", value: "https://render.worldofwarcraft.com/eu/icons/56/b.jpg" },
            ],
          })
        : json({}, 404);
    }
    if (url.origin === "https://nether.wowhead.com") {
      if (!wowhead) throw new Error("réseau");
      return json({ icon: `icon_${url.pathname.split("/").pop()}` });
    }
    return json({}, 404);
  }) as typeof fetch;
  return { fetchImpl, urls };
}

describe("fetchTreeLayout", () => {
  beforeEach(() => resetBlizzardToken());
  const learned = [{ talentId: 101, spellId: 14522, name: "Unbreakable Will", rank: 1 }];

  it("dessine l'arbre avec les icônes Wowhead quand Battle.net n'en fournit pas", async () => {
    const { fetchImpl, urls } = api();
    const layout = await fetchTreeLayout(256, learned, { credentials, fetchImpl, lang: "en" });
    expect(layout?.nodes.map((n) => [n.id, n.rank, n.iconUrl])).toEqual([
      [10, 1, "https://wow.zamimg.com/images/wow/icons/large/icon_14522.jpg"],
      [20, 0, "https://wow.zamimg.com/images/wow/icons/large/icon_14751.jpg"],
      [30, 0, null],
    ]);
    expect(urls.some((u) => u.includes("nether.wowhead.com/forever/tooltip/spell/14522"))).toBe(
      true,
    );
    expect(
      urls
        .filter((u) => u.includes(TREE_PATH))
        .every((u) => u.includes("namespace=static-forever-eu") && u.includes("locale=en_GB")),
    ).toBe(true);
  });

  it("préfère les icônes Battle.net, et reste sans icône si rien ne répond", async () => {
    const withBlizzard = await fetchTreeLayout(256, learned, {
      credentials,
      fetchImpl: api({ blizzardIcons: true }).fetchImpl,
    });
    expect(withBlizzard?.nodes[0]?.iconUrl).toBe(
      "https://render.worldofwarcraft.com/eu/icons/56/b.jpg",
    );
    const none = await fetchTreeLayout(256, learned, {
      credentials,
      fetchImpl: api({ wowhead: false }).fetchImpl,
    });
    expect(none?.nodes.every((n) => n.iconUrl === null)).toBe(true);
  });

  it("renvoie null sans identifiants, sans arbre ou avec une spécialisation invalide", async () => {
    const { fetchImpl } = api({ tree: null });
    expect(await fetchTreeLayout(256, [], { credentials: null, fetchImpl })).toBeNull();
    expect(await fetchTreeLayout(-1, [], { credentials, fetchImpl })).toBeNull();
    expect(await fetchTreeLayout(256, [], { credentials, fetchImpl })).toBeNull();
    expect(await fetchTreeLayout(999, [], { credentials, fetchImpl })).toBeNull();
    const broken = (async () => {
      throw new Error("réseau");
    }) as unknown as typeof fetch;
    resetBlizzardToken();
    expect(await fetchTreeLayout(256, [], { credentials, fetchImpl: broken })).toBeNull();
  });
});
