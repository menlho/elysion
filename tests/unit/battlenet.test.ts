import { describe, expect, it, vi } from "vitest";
import {
  BattlenetError,
  fetchForeverCharacters,
  parseForeverProfile,
} from "@/server/integrations/battlenet";

const sample = {
  wow_accounts: [
    {
      id: 1,
      characters: [
        {
          id: 101,
          name: "Korvash",
          surname: "Ombrefer",
          level: 60,
          playable_class: { id: 8, name: "Mage" },
          playable_race: { id: 1, name: "Humain" },
          realm: { name: "PvP EU", slug: "pvp-eu" },
        },
        { id: 102, name: "Petit", level: 12, playable_class: { id: 1 } },
        { id: 103, name: "Inconnu", level: 60, playable_class: { id: 99 } },
        { id: 104, level: 60, playable_class: { id: 1 } },
        "pas un objet",
      ],
    },
  ],
};

describe("parseForeverProfile", () => {
  it("garde les personnages valides, triés par niveau", () => {
    expect(parseForeverProfile(sample)).toEqual([
      {
        bnetId: "101",
        name: "Korvash",
        surname: "Ombrefer",
        level: 60,
        classSlug: "mage",
        raceName: "Humain",
        realm: "PvP EU",
      },
      {
        bnetId: "102",
        name: "Petit",
        surname: null,
        level: 12,
        classSlug: "warrior",
        raceName: null,
        realm: null,
      },
    ]);
  });

  it("renvoie une liste vide sur une réponse inattendue", () => {
    expect(parseForeverProfile(null)).toEqual([]);
    expect(parseForeverProfile({ wow_accounts: "x" })).toEqual([]);
    expect(parseForeverProfile({})).toEqual([]);
  });
});

describe("fetchForeverCharacters", () => {
  it("interroge l'espace de noms Forever EU avec le jeton", async () => {
    const fetchImpl = vi.fn(async () => Response.json(sample));
    const result = await fetchForeverCharacters("tok", { fetchImpl: fetchImpl as typeof fetch });
    expect(result).toHaveLength(2);
    const [url, init] = fetchImpl.mock.calls[0] as unknown as [URL, RequestInit];
    expect(url.toString()).toBe(
      "https://eu.api.blizzard.com/profile/user/wow?namespace=profile-forever-eu&locale=fr_FR",
    );
    expect((init.headers as Record<string, string>).Authorization).toBe("Bearer tok");
  });

  it("considère un 404 comme un compte sans personnage", async () => {
    const fetchImpl = vi.fn(async () => new Response(null, { status: 404 }));
    await expect(
      fetchForeverCharacters("t", { fetchImpl: fetchImpl as typeof fetch }),
    ).resolves.toEqual([]);
  });

  it("lève une erreur dédiée sur un échec réseau ou HTTP", async () => {
    const down = vi.fn(async () => {
      throw new TypeError("network");
    });
    await expect(
      fetchForeverCharacters("t", { fetchImpl: down as typeof fetch }),
    ).rejects.toBeInstanceOf(BattlenetError);
    const forbidden = vi.fn(async () => new Response(null, { status: 403 }));
    await expect(
      fetchForeverCharacters("t", { fetchImpl: forbidden as typeof fetch }),
    ).rejects.toMatchObject({ status: 403 });
  });
});
