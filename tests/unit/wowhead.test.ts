import { describe, expect, it, vi } from "vitest";
import {
  iconUrl,
  isJunkItemName,
  parseSuggestions,
  searchWowheadItems,
  suggestionsUrl,
  WowheadError,
} from "@/server/integrations/wowhead";

const sample = {
  search: "flacon",
  results: [
    { type: 3, id: 13510, name: "Flacon des Titans", quality: 1, icon: "INV_Potion_62" },
    { type: 6, id: 17626, name: "Flacon (sort)", quality: 1, icon: "spell" },
    { type: 3, id: 13511, name: " Flacon de sagesse distillée ", quality: 9, icon: "../../evil" },
    { type: 3, id: "13512", name: "Mauvais id" },
    { type: 3, id: 13513, name: "" },
    { type: 3, id: -1, name: "Négatif" },
  ],
};

describe("suggestions Wowhead", () => {
  it("cible la base WoW Forever dans la bonne langue", () => {
    expect(suggestionsUrl("flacon des titans", "fr")).toBe(
      "https://www.wowhead.com/forever/fr/search/suggestions-template?q=flacon%20des%20titans",
    );
    expect(suggestionsUrl("flask", "en")).toBe(
      "https://www.wowhead.com/forever/search/suggestions-template?q=flask",
    );
  });

  it("ne garde que des objets valides et assainit icône et qualité", () => {
    expect(parseSuggestions(sample)).toEqual([
      { id: 13510, name: "Flacon des Titans", quality: 1, icon: "inv_potion_62" },
      { id: 13511, name: "Flacon de sagesse distillée", quality: 1, icon: null },
    ]);
    expect(iconUrl("inv_potion_62")).toBe(
      "https://wow.zamimg.com/images/wow/icons/small/inv_potion_62.jpg",
    );
  });

  it("écarte les objets entre crochets, de test ou obsolètes", () => {
    const junk = [
      "[Great Bear Claw]",
      "[Dragonblood Greatsword]",
      "[PH] Greater Arcane Amalgamation (AC/FR)",
      "Deprecated Greater Mana Potion",
      "zzOLD Flask",
      "Monster - Sword",
      "Test Potion",
      "Potion (test)",
    ];
    const results = [...junk, "Greater Mana Potion", "Flacon des Titans"].map((name, i) => ({
      type: 3,
      id: i + 1,
      name,
    }));
    expect(parseSuggestions({ results }).map((i) => i.name)).toEqual([
      "Greater Mana Potion",
      "Flacon des Titans",
    ]);
    expect(isJunkItemName("Grande potion de mana [rare]")).toBe(false);
    expect(isJunkItemName("Potion de protection")).toBe(false);
  });

  it("tolère une réponse inattendue", () => {
    expect(parseSuggestions(null)).toEqual([]);
    expect(parseSuggestions({ results: "nope" })).toEqual([]);
    expect(parseSuggestions({})).toEqual([]);
  });

  it("limite le nombre d'objets lus par réponse", () => {
    const many = Array.from({ length: 45 }, (_, i) => ({ type: 3, id: i + 1, name: `Objet ${i}` }));
    expect(parseSuggestions({ results: many })).toHaveLength(30);
    expect(parseSuggestions({ results: many }, 5)).toHaveLength(5);
  });

  it("élargit la saisie, fusionne et classe les réponses", async () => {
    const byQuery: Record<string, { type: number; id: number; name: string }[]> = {
      great: [{ type: 3, id: 1, name: "Great Rage Potion" }],
      greater: [
        { type: 3, id: 2, name: "Greater Mana Potion" },
        { type: 3, id: 3, name: "Greater Arcane Elixir" },
      ],
      "greater potion": [
        { type: 3, id: 4, name: "Greater Healing Potion" },
        { type: 3, id: 2, name: "Greater Mana Potion" },
      ],
    };
    const fetchImpl = vi.fn<typeof fetch>(async (url) => {
      const q = new URL(String(url)).searchParams.get("q") ?? "";
      if (q === "greater scroll") throw new TypeError("fetch failed");
      return new Response(JSON.stringify({ results: byQuery[q] ?? [] }), { status: 200 });
    });
    const items = await searchWowheadItems("great", "en", { fetchImpl });
    expect(fetchImpl.mock.calls.map((c) => new URL(String(c[0])).searchParams.get("q"))).toEqual([
      "great",
      "greater",
      "greater potion",
      "greater elixir",
      "greater flask",
      "greater scroll",
    ]);
    expect(items.map((i) => i.name)).toEqual([
      "Great Rage Potion",
      "Greater Arcane Elixir",
      "Greater Healing Potion",
      "Greater Mana Potion",
    ]);
  });

  it("déduit d'autres recherches des noms trouvés, dans un temps limité", async () => {
    const byQuery: Record<string, { type: number; id: number; name: string }[]> = {
      arca: [
        { type: 3, id: 1, name: "Arcanite Bar" },
        { type: 3, id: 2, name: "Arcanite Reaper" },
        { type: 3, id: 3, name: "Arcanite Rod" },
      ],
      arcanite: [
        { type: 3, id: 4, name: "Arcanite Reaper Hoof" },
        { type: 3, id: 5, name: "Arcane Crystal" },
      ],
    };
    const fetchImpl = vi.fn<typeof fetch>(async (url) => {
      const q = new URL(String(url)).searchParams.get("q") ?? "";
      if (q === "arcanite") await new Promise((r) => setTimeout(r, 5));
      return new Response(JSON.stringify({ results: byQuery[q] ?? [] }), { status: 200 });
    });
    const sent = () => fetchImpl.mock.calls.map((c) => new URL(String(c[0])).searchParams.get("q"));

    const items = await searchWowheadItems("arca", "en", { fetchImpl, derivedBudgetMs: 1000 });
    // « arca » est complété par le dictionnaire (« arcane »), puis par les noms (« arcanite »).
    expect(sent()).toEqual(["arca", "arcane", "arcanite"]);
    expect(items.map((i) => i.name)).toEqual([
      "Arcane Crystal",
      "Arcanite Bar",
      "Arcanite Reaper",
      "Arcanite Reaper Hoof",
      "Arcanite Rod",
    ]);

    // Hors délai, le second passage est ignoré : on répond avec le premier.
    fetchImpl.mockClear();
    const quick = await searchWowheadItems("arca", "en", { fetchImpl, derivedBudgetMs: 0 });
    expect(quick.map((i) => i.id)).toEqual([1, 2, 3]);
  });

  it("ne mélange pas les langues : une saisie anglaise côté français ne garde que les noms qui la contiennent", async () => {
    const fetchImpl = vi.fn<typeof fetch>(
      async () =>
        new Response(
          JSON.stringify({
            results: [
              { type: 3, id: 13510, name: "Flacon des Titans" },
              { type: 3, id: 13444, name: "Potion de mana majeure" },
            ],
          }),
          { status: 200 },
        ),
    );
    expect(await searchWowheadItems("flask", "fr", { fetchImpl })).toEqual([]);
    // Le vocabulaire anglais n'est pas utilisé côté français : une seule requête.
    expect(fetchImpl).toHaveBeenCalledTimes(1);
  });

  it("interroge Wowhead et signale les pannes", async () => {
    const ok = vi.fn<typeof fetch>(
      async () => new Response(JSON.stringify(sample), { status: 200 }),
    );
    expect(await searchWowheadItems("flacon des titans", "fr", { fetchImpl: ok })).toEqual([
      { id: 13510, name: "Flacon des Titans", quality: 1, icon: "inv_potion_62" },
    ]);
    expect(ok.mock.calls[0][0]).toContain(
      "/forever/fr/search/suggestions-template?q=flacon%20des%20titans",
    );

    const down = vi.fn<typeof fetch>(async () => new Response("", { status: 503 }));
    await expect(searchWowheadItems("x", "en", { fetchImpl: down })).rejects.toBeInstanceOf(
      WowheadError,
    );
    const broken = vi.fn<typeof fetch>(async () => new Response("<html>", { status: 200 }));
    await expect(searchWowheadItems("x", "en", { fetchImpl: broken })).rejects.toBeInstanceOf(
      WowheadError,
    );
    const offline = vi.fn<typeof fetch>(async () => {
      throw new TypeError("fetch failed");
    });
    await expect(searchWowheadItems("x", "en", { fetchImpl: offline })).rejects.toBeInstanceOf(
      WowheadError,
    );
  });
});
