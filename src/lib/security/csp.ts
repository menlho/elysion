/**
 * Construit la Content-Security-Policy d'une requête.
 *
 * - Scripts : uniquement ceux portant le nonce (strict-dynamic laisse le script
 *   Wowhead, chargé avec le nonce, charger ses propres dépendances).
 * - Aucun `unsafe-inline` ni `unsafe-eval` en production.
 * - Origines externes autorisées : Wowhead (tooltips) et le serveur d'images de Blizzard
 *   (avatars des personnages, en image seulement).
 */
export const WOWHEAD_ORIGINS = {
  script: "https://wow.zamimg.com",
  assets: "https://wow.zamimg.com",
  api: "https://nether.wowhead.com",
} as const;

/** Avatars des personnages (armurerie Battle.net). */
export const BLIZZARD_RENDER_ORIGIN = "https://render.worldofwarcraft.com";

export function generateNonce(): string {
  const bytes = new Uint8Array(16);
  crypto.getRandomValues(bytes);
  let binary = "";
  for (const b of bytes) binary += String.fromCharCode(b);
  return btoa(binary);
}

export function buildCsp(
  nonce: string,
  { isDev, upgradeInsecure }: { isDev: boolean; upgradeInsecure: boolean },
): string {
  if (!/^[A-Za-z0-9+/=]{16,}$/.test(nonce)) {
    throw new Error("Nonce CSP invalide");
  }

  const directives: Record<string, string[]> = {
    "default-src": ["'self'"],
    "script-src": [
      "'self'",
      `'nonce-${nonce}'`,
      "'strict-dynamic'",
      WOWHEAD_ORIGINS.script,
      ...(isDev ? ["'unsafe-eval'"] : []),
    ],
    "style-src": ["'self'", `'nonce-${nonce}'`, WOWHEAD_ORIGINS.assets],
    "img-src": ["'self'", "data:", "blob:", WOWHEAD_ORIGINS.assets, BLIZZARD_RENDER_ORIGIN],
    "font-src": ["'self'"],
    "connect-src": ["'self'", WOWHEAD_ORIGINS.api, ...(isDev ? ["ws:"] : [])],
    "object-src": ["'none'"],
    "base-uri": ["'self'"],
    "form-action": ["'self'"],
    "frame-ancestors": ["'none'"],
  };

  const policy = Object.entries(directives)
    .map(([name, values]) => `${name} ${values.join(" ")}`)
    .join("; ");

  return upgradeInsecure ? `${policy}; upgrade-insecure-requests` : policy;
}
