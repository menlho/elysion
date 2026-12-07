import { describe, expect, it, vi } from "vitest";
import {
  DISCORD_REVOKE_URL,
  revokeDiscord,
  revokeProviderTokens,
} from "@/server/integrations/oauth-revoke";

const credentials = { clientId: "client", clientSecret: "secret" };
const ok = () => vi.fn(async () => new Response(null, { status: 200 }));

describe("revokeDiscord", () => {
  it("révoque le jeton de rafraîchissement, client authentifié en Basic, corps encodé", async () => {
    const fetchImpl = ok();
    const revoked = await revokeDiscord(
      { accessToken: "acc", refreshToken: "ref" },
      credentials,
      fetchImpl as unknown as typeof fetch,
    );
    expect(revoked).toBe(true);
    expect(fetchImpl).toHaveBeenCalledOnce();
    const [url, init] = fetchImpl.mock.calls[0] as unknown as [string, RequestInit];
    expect(url).toBe(DISCORD_REVOKE_URL);
    expect(init.method).toBe("POST");
    const headers = init.headers as Record<string, string>;
    expect(headers.Authorization).toBe(`Basic ${Buffer.from("client:secret").toString("base64")}`);
    expect(headers["Content-Type"]).toBe("application/x-www-form-urlencoded");
    expect(Object.fromEntries(new URLSearchParams(String(init.body)))).toEqual({
      token: "ref",
      token_type_hint: "refresh_token",
    });
  });

  it("se rabat sur le jeton d'accès", async () => {
    const fetchImpl = ok();
    await revokeDiscord(
      { accessToken: "acc", refreshToken: null },
      credentials,
      fetchImpl as unknown as typeof fetch,
    );
    const init = (fetchImpl.mock.calls[0] as unknown as [string, RequestInit])[1];
    expect(new URLSearchParams(String(init.body)).get("token_type_hint")).toBe("access_token");
  });

  it("n'appelle rien sans jeton et ne lève jamais", async () => {
    const fetchImpl = ok();
    expect(
      await revokeDiscord(
        { accessToken: null, refreshToken: null },
        credentials,
        fetchImpl as unknown as typeof fetch,
      ),
    ).toBe(false);
    expect(fetchImpl).not.toHaveBeenCalled();

    const failing = vi.fn(async () => {
      throw new Error("réseau");
    });
    expect(
      await revokeDiscord(
        { accessToken: "a", refreshToken: null },
        credentials,
        failing as unknown as typeof fetch,
      ),
    ).toBe(false);
    const refused = vi.fn(async () => new Response(null, { status: 400 }));
    expect(
      await revokeDiscord(
        { accessToken: "a", refreshToken: null },
        credentials,
        refused as unknown as typeof fetch,
      ),
    ).toBe(false);
  });
});

describe("revokeProviderTokens", () => {
  const stored = [
    { providerId: "battlenet", accessToken: "enc-bnet", refreshToken: null },
    { providerId: "discord", accessToken: "enc-acc", refreshToken: "enc-ref" },
  ];

  it("déchiffre puis révoque seulement Discord (Battle.net n'a pas de révocation)", async () => {
    const fetchImpl = ok();
    const decrypt = vi.fn(async (v: string) => v.replace("enc-", ""));
    const result = await revokeProviderTokens(stored, {
      decrypt,
      discord: credentials,
      fetchImpl: fetchImpl as unknown as typeof fetch,
    });
    expect(result).toEqual({ discord: true });
    expect(decrypt).not.toHaveBeenCalledWith("enc-bnet");
    const init = (fetchImpl.mock.calls[0] as unknown as [string, RequestInit])[1];
    expect(new URLSearchParams(String(init.body)).get("token")).toBe("ref");
  });

  it("ignore un jeton illisible et utilise l'autre", async () => {
    const fetchImpl = ok();
    const result = await revokeProviderTokens(stored, {
      decrypt: async (v) => {
        if (v === "enc-ref") throw new Error("clé retirée");
        return v.replace("enc-", "");
      },
      discord: credentials,
      fetchImpl: fetchImpl as unknown as typeof fetch,
    });
    expect(result.discord).toBe(true);
    const init = (fetchImpl.mock.calls[0] as unknown as [string, RequestInit])[1];
    expect(new URLSearchParams(String(init.body)).get("token")).toBe("acc");
  });

  it("ne fait rien sans compte Discord ou sans identifiants d'application", async () => {
    const fetchImpl = ok();
    const options = {
      decrypt: async (v: string) => v,
      fetchImpl: fetchImpl as unknown as typeof fetch,
    };
    expect(await revokeProviderTokens([stored[0]], { ...options, discord: credentials })).toEqual({
      discord: false,
    });
    expect(await revokeProviderTokens(stored, { ...options, discord: null })).toEqual({
      discord: false,
    });
    expect(fetchImpl).not.toHaveBeenCalled();
  });
});
