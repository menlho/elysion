import { match } from "@formatjs/intl-localematcher";
import Negotiator from "negotiator";

export const locales = ["fr", "en"] as const;
export type Locale = (typeof locales)[number];
export const defaultLocale: Locale = "fr";

export function isLocale(value: string): value is Locale {
  return (locales as readonly string[]).includes(value);
}

/** Choisit la langue à partir de l'en-tête Accept-Language, français par défaut. */
export function negotiateLocale(acceptLanguage: string | null | undefined): Locale {
  if (!acceptLanguage) return defaultLocale;
  try {
    const languages = new Negotiator({
      headers: { "accept-language": acceptLanguage },
    }).languages();
    const chosen = match(languages, locales as unknown as string[], defaultLocale);
    return isLocale(chosen) ? chosen : defaultLocale;
  } catch {
    return defaultLocale;
  }
}

/** Renvoie la langue présente en tête du chemin, ou null. */
export function localeFromPathname(pathname: string): Locale | null {
  const first = pathname.split("/")[1] ?? "";
  return isLocale(first) ? first : null;
}

/** Cookie qui garde la langue choisie d'une visite à l'autre. */
export const LOCALE_COOKIE = "elysion-lang";
export const LOCALE_COOKIE_MAX_AGE = 60 * 60 * 24 * 365;

/** Langue à utiliser pour une adresse sans langue : celle choisie, sinon celle du navigateur. */
export function preferredLocale(
  cookieValue: string | null | undefined,
  acceptLanguage: string | null | undefined,
): Locale {
  return cookieValue && isLocale(cookieValue) ? cookieValue : negotiateLocale(acceptLanguage);
}
