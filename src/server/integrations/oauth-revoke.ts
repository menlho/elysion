/**
 * Révocation des autorisations OAuth chez les fournisseurs, quand un joueur supprime son compte.
 *
 * - Discord : point de révocation RFC 7009. Révoquer un jeton révoque toute l'autorisation
 *   (jetons d'accès et de rafraîchissement) : Elysion disparaît des « Applications autorisées ».
 * - Battle.net : Blizzard ne publie aucun point de révocation. Les jetons sont effacés de la
 *   base ; le joueur peut retirer l'application depuis son compte Battle.net (Connexions).
 */
export const DISCORD_REVOKE_URL = "https://discord.com/api/oauth2/token/revoke";
const TIMEOUT_MS = 5000;

export type ClientCredentials = { clientId: string; clientSecret: string };

export type ProviderTokens = {
  providerId: string;
  accessToken: string | null;
  refreshToken: string | null;
};

/**
 * Révoque l'autorisation Discord. Renvoie vrai si Discord l'a acceptée.
 * Ne lève jamais : la suppression du compte ne doit pas dépendre de la disponibilité de Discord.
 */
export async function revokeDiscord(
  tokens: Pick<ProviderTokens, "accessToken" | "refreshToken">,
  credentials: ClientCredentials,
  fetchImpl: typeof fetch = fetch,
): Promise<boolean> {
  // Le jeton de rafraîchissement survit à l'expiration du jeton d'accès : on le préfère.
  const token = tokens.refreshToken ?? tokens.accessToken;
  if (!token) return false;
  const hint = tokens.refreshToken ? "refresh_token" : "access_token";
  const basic = Buffer.from(`${credentials.clientId}:${credentials.clientSecret}`).toString(
    "base64",
  );
  try {
    const response = await fetchImpl(DISCORD_REVOKE_URL, {
      method: "POST",
      headers: {
        Authorization: `Basic ${basic}`,
        "Content-Type": "application/x-www-form-urlencoded",
      },
      body: new URLSearchParams({ token, token_type_hint: hint }).toString(),
      signal: AbortSignal.timeout(TIMEOUT_MS),
      cache: "no-store",
    });
    return response.ok;
  } catch {
    return false;
  }
}

/**
 * Révoque, chez chaque fournisseur qui le permet, les autorisations d'un joueur.
 * `decrypt` déchiffre les jetons stockés ; un jeton illisible est ignoré.
 */
export async function revokeProviderTokens(
  stored: readonly ProviderTokens[],
  options: {
    decrypt: (value: string) => Promise<string>;
    discord: ClientCredentials | null;
    fetchImpl?: typeof fetch;
  },
): Promise<{ discord: boolean }> {
  const result = { discord: false };
  const discord = stored.find((t) => t.providerId === "discord");
  if (!discord || !options.discord) return result;

  const read = async (value: string | null) => {
    if (!value) return null;
    try {
      return await options.decrypt(value);
    } catch {
      return null;
    }
  };
  const tokens = {
    accessToken: await read(discord.accessToken),
    refreshToken: await read(discord.refreshToken),
  };
  result.discord = await revokeDiscord(tokens, options.discord, options.fetchImpl);
  return result;
}
