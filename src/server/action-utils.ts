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

/**
 * Exécute une action serveur : en cas de succès, revalide et redirige avec `?ok=1`,
 * sinon redirige avec un code d'erreur connu (aucun détail technique exposé).
 */
export async function runAction(path: string, work: () => Promise<void>): Promise<never> {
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
  redirect(code ? `${path}?error=${code}` : `${path}?ok=1`);
}
