import { describe, expect, it, vi } from "vitest";
import {
  iconUrl,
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

  it("tolère une réponse inattendue", () => {
    expect(parseSuggestions(null)).toEqual([]);
    expect(parseSuggestions({ results: "nope" })).toEqual([]);
    expect(parseSuggestions({})).toEqual([]);
  });

  it("limite à dix résultats", () => {
    const many = Array.from({ length: 15 }, (_, i) => ({ type: 3, id: i + 1, name: `Objet ${i}` }));
    expect(parseSuggestions({ results: many })).toHaveLength(10);
  });

  it("interroge Wowhead et signale les pannes", async () => {
    const ok = vi.fn<typeof fetch>(
      async () => new Response(JSON.stringify(sample), { status: 200 }),
    );
    expect(await searchWowheadItems("flacon", "fr", { fetchImpl: ok })).toHaveLength(2);
    expect(ok.mock.calls[0][0]).toContain("/forever/fr/search/suggestions-template?q=flacon");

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
