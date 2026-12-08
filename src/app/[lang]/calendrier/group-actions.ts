"use server";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { WOW_CLASSES } from "@/lib/game/classes";
import { isLocale } from "@/lib/i18n/config";
import { raidPath } from "@/lib/raids/links";
import { AuthorizationError, requireActionRole } from "@/server/auth/session";
import { db } from "@/server/db";
import { DomainError, type DomainErrorCode } from "@/server/errors";
import {
  addGuestPlayer,
  moveGroupSlot,
  placePlayer,
  removeGroupSlot,
  setGroupSlotRole,
} from "@/server/raids/groups";

const position = z.number().int().min(1).max(40);
const role = z.enum(["tank", "heal", "dps"]);
// Nom d'un joueur sans compte : texte simple, sans caractère de contrôle ni balisage.
const guestName = z
  .string()
  .trim()
  .min(1)
  .max(40)
  .regex(/^[^\p{Cc}<>|;%]+$/u);

const base = { lang: z.string().refine(isLocale), eventId: z.uuid() };

const schema = z.discriminatedUnion("op", [
  z.object({ ...base, op: z.literal("move"), from: position, to: position }),
  z.object({ ...base, op: z.literal("role"), position, role }),
  z.object({ ...base, op: z.literal("remove"), position }),
  z.object({
    ...base,
    op: z.literal("place"),
    userId: z.string().min(1).max(64),
    status: z.enum(["present", "bench", "absent", "none"]),
    position: position.optional(),
  }),
  z.object({
    ...base,
    op: z.literal("guest"),
    name: guestName,
    classSlug: z.enum(WOW_CLASSES.map((c) => c.slug) as [string, ...string[]]),
    role,
    group: z.number().int().min(1).max(8).optional(),
  }),
]);

export type GroupOperation = z.input<typeof schema>;
export type GroupActionResult = { ok: true } | { ok: false; error: DomainErrorCode };

/**
 * Organisation des groupes depuis la page du raid (mode Modifier) : déplacer, changer un rôle,
 * changer le statut d'un joueur, ajouter ou retirer un joueur. Officiers et admins seulement,
 * rôle relu en base ; chaque opération est tracée dans `audit_log` par le dépôt.
 */
export async function raidGroupsAction(input: unknown): Promise<GroupActionResult> {
  try {
    const current = await requireActionRole("officer");
    const parsed = schema.safeParse(input);
    if (!parsed.success) throw new DomainError("invalid_input");
    const op = parsed.data;
    const database = db();
    switch (op.op) {
      case "move":
        await moveGroupSlot(database, current, op);
        break;
      case "role":
        await setGroupSlotRole(database, current, op);
        break;
      case "remove":
        await removeGroupSlot(database, current, op);
        break;
      case "place":
        await placePlayer(database, current, op);
        break;
      case "guest":
        await addGuestPlayer(database, current, op);
        break;
    }
    revalidatePath(raidPath(op.lang, op.eventId));
    revalidatePath(`/${op.lang}/calendrier`);
    return { ok: true };
  } catch (error) {
    if (error instanceof DomainError) return { ok: false, error: error.code };
    if (error instanceof AuthorizationError) return { ok: false, error: "forbidden" };
    console.error("[raid-groups]", error instanceof Error ? error.name : "unknown");
    return { ok: false, error: "invalid_input" };
  }
}
