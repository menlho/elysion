/**
 * Règles de sécurité de l'authentification, isolées pour être testées sans base ni réseau.
 * `src/server/auth/index.ts` les applique telles quelles à Better Auth.
 */
import type { ServerEnv } from "@/env";

export const BATTLENET_PROVIDER = "battlenet";

/** Session de 14 jours, prolongée au plus une fois par jour. */
export const SESSION_POLICY = {
  expiresIn: 60 * 60 * 24 * 14,
  updateAge: 60 * 60 * 24,
} as const;

/** 60 requêtes par minute et par adresse sur /api/auth, compteurs en base. */
export const RATE_LIMIT_POLICY = {
  enabled: true,
  storage: "database",
  window: 60,
  max: 60,
} as const;

/**
 * Comptes externes.
 *
 * - Jetons OAuth chiffrés en base (clé dérivée de BETTER_AUTH_SECRET).
 * - Aucune liaison implicite par e-mail : sans cela, un compte Discord dont l'e-mail
 *   (même non vérifié chez Discord) est celui d'un joueur existant serait rattaché à ce
 *   joueur à la connexion, et son auteur se connecterait à sa place.
 * - Seul Battle.net est « de confiance », pour la liaison explicite depuis une session déjà
 *   ouverte : il ne fournit pas d'e-mail, d'où `allowDifferentEmails`.
 */
export const ACCOUNT_POLICY = {
  encryptOAuthTokens: true,
  accountLinking: {
    enabled: true,
    disableImplicitLinking: true,
    trustedProviders: [BATTLENET_PROVIDER],
    allowDifferentEmails: true,
  },
};

/** Cookies « __Secure- » dès que le site est servi en HTTPS. */
export function secureCookiesFor(env: Pick<ServerEnv, "BETTER_AUTH_URL" | "NODE_ENV">): boolean {
  return env.BETTER_AUTH_URL?.startsWith("https://") ?? env.NODE_ENV === "production";
}
