import { z } from "zod";
import { serverEnv } from "@/env";

/**
 * Jeton applicatif Battle.net (client_credentials), partagé par les appels aux données
 * publiques : base d'objets, avatar et métiers d'un personnage.
 */
const TOKEN_URL = "https://oauth.battle.net/token";
const TIMEOUT_MS = 6000;

export type BlizzardCredentials = { clientId: string; clientSecret: string };

let cachedToken: { value: string; expiresAt: number } | null = null;

/** Réinitialise le jeton en cache (tests). */
export function resetBlizzardToken() {
  cachedToken = null;
}

export async function appToken(
  credentials: BlizzardCredentials,
  fetchImpl: typeof fetch,
): Promise<string> {
  if (cachedToken && cachedToken.expiresAt > Date.now()) return cachedToken.value;
  const basic = Buffer.from(`${credentials.clientId}:${credentials.clientSecret}`).toString(
    "base64",
  );
  const response = await fetchImpl(TOKEN_URL, {
    method: "POST",
    headers: {
      Authorization: `Basic ${basic}`,
      "Content-Type": "application/x-www-form-urlencoded",
    },
    body: "grant_type=client_credentials",
    signal: AbortSignal.timeout(TIMEOUT_MS),
    cache: "no-store",
  });
  if (!response.ok) throw new Error(`token ${response.status}`);
  const body = z
    .object({ access_token: z.string().min(1), expires_in: z.number().positive() })
    .parse(await response.json());
  // Marge d'une minute avant l'expiration annoncée.
  cachedToken = { value: body.access_token, expiresAt: Date.now() + (body.expires_in - 60) * 1000 };
  return body.access_token;
}

/** Identifiants Battle.net de l'application, ou null s'ils ne sont pas configurés. */
export function blizzardCredentials(): BlizzardCredentials | null {
  const env = serverEnv();
  return env.BATTLENET_CLIENT_ID && env.BATTLENET_CLIENT_SECRET
    ? { clientId: env.BATTLENET_CLIENT_ID, clientSecret: env.BATTLENET_CLIENT_SECRET }
    : null;
}
