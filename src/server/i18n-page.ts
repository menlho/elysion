import "server-only";
import { notFound } from "next/navigation";
import { isLocale, type Locale } from "@/lib/i18n/config";
import { getDictionary, type Dictionary } from "@/lib/i18n/dictionaries";
import type { DomainErrorCode } from "@/server/errors";

export async function resolveLang(params: Promise<{ lang: string }>): Promise<{
  lang: Locale;
  dict: Dictionary;
}> {
  const { lang } = await params;
  if (!isLocale(lang)) notFound();
  return { lang, dict: await getDictionary(lang) };
}

/** Message d'erreur traduit à partir du paramètre `?error=` (liste blanche). */
export function errorMessage(dict: Dictionary, code: unknown): string | null {
  if (typeof code !== "string") return null;
  return code in dict.errors ? dict.errors[code as DomainErrorCode] : null;
}
