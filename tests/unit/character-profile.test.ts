import { beforeEach, describe, expect, it, vi } from "vitest";
import { resetBlizzardToken } from "@/server/integrations/blizzard-token";
import {
  fetchCharacterAvatar,
  fetchCharacterProfile,
  parseCharacterMedia,
  parseCharacterProfessions,
  realmSlug,
} from "@/server/integrations/character-profile";

const AVATAR = "https://render.worldofwarcraft.com/eu/character/realm/1/2-avatar.jpg";
const credentials = { clientId: "id", clientSecret: "secret" };

function json(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "Content-Type": "application/json" },
  });
}

beforeEach(() => resetBlizzardToken());

/** Demande de jeton : comparée sur l'origine exacte, pas sur une sous-chaîne. */
function isTokenRequest(url: string) {
  return new URL(url).origin === "https://oauth.battle.net";
}

describe("realmSlug", () => {
  it("suit le format des slugs Blizzard", () => {
    expect(realmSlug("Chants éternels")).toBe("chants-eternels");
    expect(realmSlug("Mal'Ganis")).toBe("malganis");
    expect(realmSlug("  Kirin Tor ")).toBe("kirin-tor");
    expect(realmSlug("living-flame")).toBe("living-flame");
  });
});

describe("parseCharacterMedia", () => {
  it("lit l'avatar dans les assets", () => {
    expect(
      parseCharacterMedia({
        assets: [
          { key: "inset", value: "https://render.worldofwarcraft.com/x-inset.jpg" },
          { key: "avatar", value: AVATAR },
        ],
      }),
    ).toBe(AVATAR);
  });

  it("accepte l'ancien champ avatar_url", () => {
    expect(parseCharacterMedia({ avatar_url: AVATAR })).toBe(AVATAR);
  });

  it("refuse une image hors du serveur Blizzard ou illisible", () => {
    expect(
      parseCharacterMedia({ assets: [{ key: "avatar", value: "https://evil.example/a.jpg" }] }),
    ).toBeNull();
    expect(
      parseCharacterMedia({
        assets: [{ key: "avatar", value: "http://render.worldofwarcraft.com/a.jpg" }],
      }),
    ).toBeNull();
    expect(parseCharacterMedia({ assets: [{ key: "avatar", value: "pas une url" }] })).toBeNull();
    expect(parseCharacterMedia({ assets: [] })).toBeNull();
    expect(parseCharacterMedia("n'importe quoi")).toBeNull();
  });
});

describe("parseCharacterProfessions", () => {
  it("lit le format par paliers et le format simple", () => {
    expect(
      parseCharacterProfessions({
        primaries: [
          { profession: { id: 171, name: "Alchimie" }, tiers: [{ skill_points: 285 }] },
          { profession: { id: 186 }, skill_points: 300 },
        ],
        secondaries: [{ profession: { id: 185 } }],
      }),
    ).toEqual([
      { slug: "alchemy", skill: 285 },
      { slug: "mining", skill: 300 },
      { slug: "cooking", skill: null },
    ]);
  });

  it("ignore les métiers inconnus, les doublons et les niveaux aberrants", () => {
    expect(
      parseCharacterProfessions({
        primaries: [
          { profession: { id: 755 } },
          { profession: { id: 171 }, skill_points: 999 },
          { profession: { id: 171 }, skill_points: 10 },
          "cassé",
        ],
      }),
    ).toEqual([{ slug: "alchemy", skill: null }]);
    expect(parseCharacterProfessions(null)).toEqual([]);
  });
});

describe("fetchCharacterProfile", () => {
  it("ne contacte pas Blizzard sans identifiants ni royaume", async () => {
    const fetchImpl = vi.fn();
    expect(
      await fetchCharacterProfile(
        { name: "Korvash", realm: "Kirin Tor" },
        { credentials: null, fetchImpl },
      ),
    ).toEqual({ avatarUrl: null, professions: null });
    expect(
      await fetchCharacterProfile({ name: "Korvash", realm: null }, { credentials, fetchImpl }),
    ).toEqual({ avatarUrl: null, professions: null });
    expect(fetchImpl).not.toHaveBeenCalled();
  });

  it("lit l'avatar et les métiers du personnage", async () => {
    const urls: string[] = [];
    const fetchImpl = vi.fn(async (input: string | URL | Request) => {
      const url = String(input);
      urls.push(url);
      if (isTokenRequest(url)) return json({ access_token: "t", expires_in: 3600 });
      if (url.includes("/character-media"))
        return json({ assets: [{ key: "avatar", value: AVATAR }] });
      return json({ primaries: [{ profession: { id: 197 }, skill_points: 250 }] });
    }) as unknown as typeof fetch;

    const profile = await fetchCharacterProfile(
      { name: "Korvash", realm: "Chants éternels" },
      { credentials, fetchImpl },
    );
    expect(profile).toEqual({
      avatarUrl: AVATAR,
      professions: [{ slug: "tailoring", skill: 250 }],
    });
    expect(urls).toContain(
      "https://eu.api.blizzard.com/profile/wow/character/chants-eternels/korvash/character-media?namespace=profile-forever-eu",
    );
  });

  it("laisse les métiers à saisir quand Blizzard ne les fournit pas", async () => {
    const fetchImpl = vi.fn(async (input: string | URL | Request) => {
      const url = String(input);
      if (isTokenRequest(url)) return json({ access_token: "t", expires_in: 3600 });
      if (url.includes("/character-media")) return json({}, 404);
      return json({}, 404);
    }) as unknown as typeof fetch;
    expect(
      await fetchCharacterProfile(
        { name: "Korvash", realm: "Kirin Tor" },
        { credentials, fetchImpl },
      ),
    ).toEqual({ avatarUrl: null, professions: null });
  });

  it("ne lève jamais d'erreur, même si Battle.net est injoignable", async () => {
    const down = vi.fn(async () => {
      throw new Error("réseau");
    }) as unknown as typeof fetch;
    expect(
      await fetchCharacterProfile(
        { name: "Korvash", realm: "Kirin Tor" },
        { credentials, fetchImpl: down },
      ),
    ).toEqual({ avatarUrl: null, professions: null });

    const partial = vi.fn(async (input: string | URL | Request) => {
      if (isTokenRequest(String(input))) return json({ access_token: "t", expires_in: 3600 });
      throw new Error("coupure");
    }) as unknown as typeof fetch;
    expect(
      await fetchCharacterProfile(
        { name: "Korvash", realm: "Kirin Tor" },
        { credentials, fetchImpl: partial },
      ),
    ).toEqual({ avatarUrl: null, professions: null });
  });
});

describe("fetchCharacterAvatar", () => {
  it("ne lit que l'avatar", async () => {
    const urls: string[] = [];
    const fetchImpl = vi.fn(async (input: string | URL | Request) => {
      const url = String(input);
      urls.push(url);
      if (isTokenRequest(url)) return json({ access_token: "t", expires_in: 3600 });
      return json({ assets: [{ key: "avatar", value: AVATAR }] });
    }) as unknown as typeof fetch;
    expect(
      await fetchCharacterAvatar(
        { name: "Korvash", realm: "Kirin Tor" },
        { credentials, fetchImpl },
      ),
    ).toBe(AVATAR);
    expect(urls.filter((u) => u.includes("/professions"))).toHaveLength(0);
  });

  it("renvoie null sans royaume, sans identifiants ou si l'avatar manque", async () => {
    const fetchImpl = vi.fn(async (input: string | URL | Request) =>
      isTokenRequest(String(input)) ? json({ access_token: "t", expires_in: 3600 }) : json({}, 404),
    ) as unknown as typeof fetch;
    expect(
      await fetchCharacterAvatar({ name: "K", realm: null }, { credentials, fetchImpl }),
    ).toBeNull();
    expect(
      await fetchCharacterAvatar({ name: "K", realm: "Kirin Tor" }, { credentials: null }),
    ).toBeNull();
    expect(
      await fetchCharacterAvatar({ name: "K", realm: "Kirin Tor" }, { credentials, fetchImpl }),
    ).toBeNull();
    expect(
      await fetchCharacterAvatar({ name: "K", realm: "'''" }, { credentials, fetchImpl }),
    ).toBeNull();
  });
});
