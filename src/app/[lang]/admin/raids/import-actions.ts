"use server";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { isLocale } from "@/lib/i18n/config";
import { MAX_RAW_LENGTH } from "@/lib/raids/import-string";
import { raidPath } from "@/lib/raids/links";
import { langFrom, runAction } from "@/server/action-utils";
import { AuthorizationError, requireActionRole } from "@/server/auth/session";
import { db } from "@/server/db";
import { DomainError, type DomainErrorCode } from "@/server/errors";
import { applyRaidImport, previewRaidImport, type PreviewResult } from "@/server/raids/import";

// Marge pour les blancs d'un copier-coller : le décodeur borne ensuite la chaîne utile.
const rawSchema = z.string().max(MAX_RAW_LENGTH * 2);

const previewSchema = z.object({
  lang: z.string().refine(isLocale),
  raw: rawSchema,
  eventId: z.uuid().optional(),
});

export type PreviewActionResult = PreviewResult | { ok: false; domainError: DomainErrorCode };

/** Aperçu d'une chaîne de l'addon : lecture et rapprochement des joueurs, rien n'est écrit. */
export async function previewRaidImportAction(input: unknown): Promise<PreviewActionResult> {
  try {
    const current = await requireActionRole("officer");
    const parsed = previewSchema.safeParse(input);
    if (!parsed.success) throw new DomainError("invalid_input");
    return await previewRaidImport(db(), current, parsed.data);
  } catch (error) {
    if (error instanceof DomainError) return { ok: false, domainError: error.code };
    if (error instanceof AuthorizationError) return { ok: false, domainError: "forbidden" };
    console.error("[raid-import]", error instanceof Error ? error.name : "unknown");
    return { ok: false, domainError: "invalid_input" };
  }
}

const applySchema = z.object({
  raw: rawSchema,
  eventId: z.uuid().optional(),
  keepSchedule: z.enum(["on"]).optional(),
  from: z.enum(["raids", "raid"]),
});

/**
 * Applique l'import après l'aperçu : création ou mise à jour du raid, puis page du raid en
 * mode Modifier (groupes à vérifier). Depuis la page du raid, une erreur y ramène aussi.
 */
export async function applyRaidImportAction(formData: FormData) {
  const lang = langFrom(formData);
  const eventField = formData.get("eventId");
  const from = formData.get("from") === "raid" ? "raid" : "raids";
  const fromRaid =
    from === "raid" && typeof eventField === "string" && z.uuid().safeParse(eventField).success;
  const origin = fromRaid ? raidPath(lang, eventField) : `/${lang}/admin/raids`;
  let target = origin;
  await runAction(
    origin,
    async () => {
      const current = await requireActionRole("officer");
      const parsed = applySchema.safeParse({
        raw: formData.get("raw"),
        eventId: eventField || undefined,
        keepSchedule: formData.get("keepSchedule") ?? undefined,
        from,
      });
      if (!parsed.success) throw new DomainError("invalid_input");
      const { eventId } = await applyRaidImport(db(), current, {
        raw: parsed.data.raw,
        eventId: parsed.data.eventId,
        keepSchedule: parsed.data.keepSchedule === "on",
      });
      target = raidPath(lang, eventId);
      revalidatePath(`/${lang}/admin/raids`);
      revalidatePath(`/${lang}/calendrier`);
      revalidatePath(target);
    },
    {
      ok: { imported: "1", edit: "1" },
      keep: fromRaid ? { edit: "1" } : {},
      successPath: () => target,
    },
  );
}
