import { z } from "zod";
import type { Locale } from "@/lib/i18n/config";

/** Mot à recopier pour confirmer la suppression du compte, dans la langue de la page. */
export const DELETE_CONFIRMATION: Record<Locale, string> = { fr: "SUPPRIMER", en: "DELETE" };

/** Suppression du compte : le mot de confirmation doit être recopié tel quel. */
export function parseDeleteAccountForm(formData: FormData, lang: Locale) {
  return z
    .object({
      confirm: z
        .string()
        .trim()
        .max(32)
        .refine((value) => value === DELETE_CONFIRMATION[lang]),
    })
    .safeParse({ confirm: formData.get("confirm") ?? "" });
}

/** Déliaison Battle.net : la case « je comprends » doit être cochée. */
export function parseUnlinkBattlenetForm(formData: FormData) {
  return z.object({ confirm: z.literal("on") }).safeParse({ confirm: formData.get("confirm") });
}
