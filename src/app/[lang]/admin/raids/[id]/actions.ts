"use server";
import { raidPath } from "@/lib/raids/links";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { isLocale } from "@/lib/i18n/config";
import { AuthorizationError, requireActionRole } from "@/server/auth/session";
import { db } from "@/server/db";
import { DomainError, type DomainErrorCode } from "@/server/errors";
import { officerRemoveSignup, officerSetSignup } from "@/server/raids/composition";

const moveSchema = z.object({
  lang: z.string().refine(isLocale),
  eventId: z.uuid(),
  userId: z.string().min(1).max(64),
  status: z.enum(["present", "bench", "absent", "none"]),
  characterId: z.uuid().optional(),
});

export type MoveResult = { ok: true } | { ok: false; error: DomainErrorCode };

/**
 * Déplacement d'un joueur sur le tableau de composition (glisser-déposer ou menu).
 * Renvoie un résultat au lieu de rediriger : le tableau reste en place.
 */
export async function moveSignupAction(input: unknown): Promise<MoveResult> {
  try {
    const current = await requireActionRole("officer");
    const parsed = moveSchema.safeParse(input);
    if (!parsed.success) throw new DomainError("invalid_input");
    const { lang, eventId, userId, status, characterId } = parsed.data;
    if (status === "none") {
      await officerRemoveSignup(db(), current, { eventId, userId });
    } else {
      await officerSetSignup(db(), current, { eventId, userId, status, characterId });
    }
    revalidatePath(`/${lang}/admin/raids/${eventId}`);
    revalidatePath(`/${lang}/calendrier`);
    revalidatePath(raidPath(lang, eventId));
    return { ok: true };
  } catch (error) {
    if (error instanceof DomainError) return { ok: false, error: error.code };
    if (error instanceof AuthorizationError) return { ok: false, error: "forbidden" };
    console.error("[composition]", error instanceof Error ? error.name : "unknown");
    return { ok: false, error: "invalid_input" };
  }
}
