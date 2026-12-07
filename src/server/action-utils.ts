import "server-only";
import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { isLocale, type Locale } from "@/lib/i18n/config";
import { AuthorizationError } from "@/server/auth/session";
import { DomainError, type DomainErrorCode } from "@/server/errors";

export function langFrom(formData: FormData): Locale {
  const lang = String(formData.get("lang") ?? "");
  return isLocale(lang) ? lang : "fr";
}

export type ActionRedirect = {
  /** Paramètres ajoutés en cas de succès (par défaut `ok=1`). */
  ok?: Record<string, string>;
  /** Paramètres conservés en cas d'erreur, en plus du code (ex. rester en mode édition). */
  keep?: Record<string, string>;
  /**
   * Page où rediriger en cas de succès, si ce n'est pas `path` (ex. compte supprimé).
   * Une fonction est appelée après le travail (ex. page d'un raid tout juste créé).
   */
  successPath?: string | (() => string);
};

/**
 * Exécute une action serveur : en cas de succès, revalide et redirige avec `?ok=1`,
 * sinon redirige avec un code d'erreur connu (aucun détail technique exposé).
 */
export async function runAction(
  path: string,
  work: () => Promise<void>,
  { ok = { ok: "1" }, keep = {}, successPath }: ActionRedirect = {},
): Promise<never> {
  let code: DomainErrorCode | null = null;
  try {
    await work();
  } catch (error) {
    if (error instanceof DomainError) code = error.code;
    else if (error instanceof AuthorizationError) code = "forbidden";
    else {
      console.error("[action]", path, error instanceof Error ? error.name : "unknown");
      code = "invalid_input";
    }
  }
  revalidatePath(path);
  const query = new URLSearchParams(code ? { ...keep, error: code } : ok);
  const success = typeof successPath === "function" ? successPath() : successPath;
  redirect(`${code ? path : (success ?? path)}?${query}`);
}
