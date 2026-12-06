import { z } from "zod";
import { RAID_INSTANCES } from "@/lib/game/raids";
import { parseGuildDateTime } from "@/lib/time";

const count = z.coerce.number().int().min(0).max(40);

/** Saisie d'un raid (création ou modification), partagée par le Raid Planner et le calendrier. */
export const raidFormSchema = z.object({
  instanceSlug: z.enum(RAID_INSTANCES.map((r) => r.slug) as [string, ...string[]]),
  startsAt: z.string().transform((v, ctx) => {
    const date = parseGuildDateTime(v);
    if (!date) {
      ctx.addIssue({ code: "custom", message: "date" });
      return z.NEVER;
    }
    return date;
  }),
  needTank: count,
  needHeal: count,
  needDps: count,
  notes: z
    .string()
    .trim()
    .max(500)
    .transform((v) => (v === "" ? null : v)),
});

export type RaidFormInput = z.output<typeof raidFormSchema>;

/** Lit un formulaire de raid ; renvoie null si la saisie est invalide. */
export function parseRaidForm(formData: FormData): RaidFormInput | null {
  const parsed = raidFormSchema.safeParse({
    instanceSlug: formData.get("instanceSlug"),
    startsAt: formData.get("startsAt"),
    needTank: formData.get("needTank"),
    needHeal: formData.get("needHeal"),
    needDps: formData.get("needDps"),
    notes: String(formData.get("notes") ?? ""),
  });
  return parsed.success ? parsed.data : null;
}

/** Lit l'identifiant d'un raid ; renvoie null s'il n'est pas un UUID. */
export function parseRaidId(value: FormDataEntryValue | null): string | null {
  const parsed = z.uuid().safeParse(value);
  return parsed.success ? parsed.data : null;
}

/** Commentaire de bilan d'un raid terminé : 1 000 caractères au plus, vide pour l'effacer. */
export const reviewNoteSchema = z
  .string()
  .trim()
  .max(1000)
  .transform((v) => (v === "" ? null : v));

/** Lit un formulaire de commentaire de bilan ; renvoie null si la saisie est invalide. */
export function parseReviewNoteForm(
  formData: FormData,
): { id: string; note: string | null } | null {
  const parsed = z
    .object({ id: z.uuid(), note: reviewNoteSchema })
    .safeParse({ id: formData.get("id"), note: String(formData.get("note") ?? "") });
  return parsed.success ? parsed.data : null;
}
