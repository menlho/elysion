import { beforeEach, describe, expect, it, vi } from "vitest";
import { resetBlizzardToken } from "@/server/integrations/blizzard-token";
import {
  fetchCharacterAvatar,
  fetchCharacterProfile,
  parseCharacterMedia,
  characterSlug,
  parseCharacterProfessions,
  portraitUrl,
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

const PORTRAIT = "https://render.worldofwarcraft.com/forever-eu/character/138/678282-avatar.jpg";
const API = "https://eu.api.blizzard.com/profile/wow/character";
const korvash = { name: "Korvash", surname: "Lavaillant", bnetId: "678282" };

describe("portraitUrl", () => {
  it("dérive l'adresse du portrait de l'identifiant du personnage", () => {
    expect(portraitUrl("678282")).toBe(PORTRAIT);
    expect(portraitUrl("255")).toBe(
      "https://render.worldofwarcraft.com/forever-eu/character/255/255-avatar.jpg",
    );
  });

  it("refuse un identifiant absent ou qui n'est pas un entier", () => {
    expect(portraitUrl(null)).toBeNull();
    expect(portraitUrl("")).toBeNull();
    expect(portraitUrl("0")).toBeNull();
    expect(portraitUrl("12a")).toBeNull();
    expect(portraitUrl("../1")).toBeNull();
    expect(portraitUrl("1234567890123456")).toBeNull();
  });
});

describe("characterSlug", () => {
  it("assemble nom et surnom en minuscules", () => {
    expect(characterSlug("Karaba", "Lasorcière")).toBe("karaba-lasorcière");
    expect(characterSlug(" Korvash ", "Le  Grand")).toBe("korvash-le-grand");
  });

  it("renvoie null sans surnom", () => {
    expect(characterSlug("Korvash", null)).toBeNull();
    expect(characterSlug("Korvash", "  ")).toBeNull();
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

/** Faux Blizzard : jeton, serveur d'images et API profil, chacun configurable. */
function blizzard({
  portrait = 404,
  media = { assets: [{ key: "avatar", value: AVATAR }] } as unknown,
  professions = { primaries: [{ profession: { id: 197 }, skill_points: 250 }] } as unknown,
} = {}) {
  const urls: string[] = [];
  const fetchImpl = vi.fn(async (input: string | URL | Request) => {
    const url = String(input);
    urls.push(url);
    if (isTokenRequest(url)) return json({ access_token: "t", expires_in: 3600 });
    if (new URL(url).origin === "https://render.worldofwarcraft.com")
      return new Response(portrait === 200 ? "jpg" : null, { status: portrait });
    if (url.includes("/character-media")) return media === null ? json({}, 404) : json(media);
    return professions === null ? json({}, 404) : json(professions);
  }) as unknown as typeof fetch;
  return { fetchImpl, urls };
}

describe("fetchCharacterProfile", () => {
  it("ne contacte pas l'API sans identifiants ni surnom", async () => {
    const { fetchImpl, urls } = blizzard();
    expect(
      await fetchCharacterProfile(
        { name: "Korvash", surname: null, bnetId: null },
        { credentials, fetchImpl },
      ),
    ).toEqual({ avatarUrl: null, professions: null });
    expect(
      await fetchCharacterProfile({ ...korvash, bnetId: null }, { credentials: null, fetchImpl }),
    ).toEqual({ avatarUrl: null, professions: null });
    expect(urls).toEqual([]);
  });

  it("prend le portrait publié par l'armurerie et les métiers de l'API", async () => {
    const { fetchImpl, urls } = blizzard({ portrait: 200 });
    expect(await fetchCharacterProfile(korvash, { credentials, fetchImpl })).toEqual({
      avatarUrl: PORTRAIT,
      professions: [{ slug: "tailoring", skill: 250 }],
    });
    expect(urls).toContain(PORTRAIT);
    expect(urls).toContain(`${API}/korvash-lavaillant/professions?namespace=profile-forever-eu`);
  });

  it("trouve le portrait même sans identifiants Battle.net", async () => {
    const { fetchImpl } = blizzard({ portrait: 200 });
    expect(await fetchCharacterProfile(korvash, { credentials: null, fetchImpl })).toEqual({
      avatarUrl: PORTRAIT,
      professions: null,
    });
  });

  it("se rabat sur character-media tant que le portrait n'est pas généré", async () => {
    const { fetchImpl, urls } = blizzard({ portrait: 404 });
    const profile = await fetchCharacterProfile(
      { name: "Karaba", surname: "Lasorcière", bnetId: "678282" },
      { credentials, fetchImpl },
    );
    expect(profile.avatarUrl).toBe(AVATAR);
    expect(urls).toContain(
      `${API}/karaba-lasorci%C3%A8re/character-media?namespace=profile-forever-eu`,
    );
  });

  it("laisse les métiers à saisir quand Blizzard ne les fournit pas", async () => {
    const { fetchImpl } = blizzard({ media: null, professions: null });
    expect(await fetchCharacterProfile(korvash, { credentials, fetchImpl })).toEqual({
      avatarUrl: null,
      professions: null,
    });
  });

  it("ne lève jamais d'erreur, même si Battle.net est injoignable", async () => {
    const down = vi.fn(async () => {
      throw new Error("réseau");
    }) as unknown as typeof fetch;
    expect(await fetchCharacterProfile(korvash, { credentials, fetchImpl: down })).toEqual({
      avatarUrl: null,
      professions: null,
    });

    const partial = vi.fn(async (input: string | URL | Request) => {
      if (isTokenRequest(String(input))) return json({ access_token: "t", expires_in: 3600 });
      throw new Error("coupure");
    }) as unknown as typeof fetch;
    expect(await fetchCharacterProfile(korvash, { credentials, fetchImpl: partial })).toEqual({
      avatarUrl: null,
      professions: null,
    });
  });
});

describe("fetchCharacterAvatar", () => {
  it("s'arrête au portrait publié, sans jeton ni API", async () => {
    const { fetchImpl, urls } = blizzard({ portrait: 200 });
    expect(await fetchCharacterAvatar(korvash, { credentials, fetchImpl })).toBe(PORTRAIT);
    expect(urls).toEqual([PORTRAIT]);
  });

  it("ignore une redirection vers la silhouette générique", async () => {
    const { fetchImpl, urls } = blizzard({ portrait: 307 });
    expect(await fetchCharacterAvatar(korvash, { credentials, fetchImpl })).toBe(AVATAR);
    expect(urls.filter((u) => u.includes("/professions"))).toHaveLength(0);
  });

  it("renvoie null sans surnom, sans identifiants ou si l'avatar manque", async () => {
    const { fetchImpl } = blizzard({ media: null });
    expect(
      await fetchCharacterAvatar(
        { name: "K", surname: null, bnetId: null },
        { credentials, fetchImpl },
      ),
    ).toBeNull();
    expect(
      await fetchCharacterAvatar({ ...korvash, bnetId: null }, { credentials: null }),
    ).toBeNull();
    expect(await fetchCharacterAvatar(korvash, { credentials, fetchImpl })).toBeNull();
  });
});
