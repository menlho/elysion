import { locales, type Locale } from "@/lib/i18n/config";

/** Page détaillée d'un raid dans le calendrier. */
export function raidPath(lang: Locale, id: string): string {
  return `/${lang}/calendrier/${id}`;
}

// Chemin interne du site uniquement : langue connue, segments en [a-z0-9-].
// Exclut les URL absolues, `//hote`, les `..`, les paramètres et les ancres : aucune redirection ouverte.
const RETURN_PATH_RE = new RegExp(`^/(${locales.join("|")})(/[a-z0-9-]+)*$`);

/** Chemin de retour après connexion, s'il est sûr ; sinon null. */
export function safeReturnPath(value: unknown): string | null {
  if (typeof value !== "string" || value.length > 200) return null;
  return RETURN_PATH_RE.test(value) ? value : null;
}

/** Page de connexion qui invite à se connecter puis ramène au chemin demandé. */
export function loginPath(lang: Locale, returnTo: string): string {
  const safe = safeReturnPath(returnTo);
  return safe ? `/${lang}/connexion?suite=${encodeURIComponent(safe)}` : `/${lang}/connexion`;
}
