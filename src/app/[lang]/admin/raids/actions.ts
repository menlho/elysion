"use server";
import { z } from "zod";
import { RAID_INSTANCES } from "@/lib/game/raids";
import { parseGuildDateTime } from "@/lib/time";
import { runAction, langFrom } from "@/server/action-utils";
import { requireActionRole } from "@/server/auth/session";
import { db } from "@/server/db";
import { DomainError } from "@/server/errors";
import { createRaid, setRaidCancelled, updateRaid } from "@/server/raids/repository";

const count = z.coerce.number().int().min(0).max(40);

const raidSchema = z.object({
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

function parseRaid(formData: FormData) {
  const parsed = raidSchema.safeParse({
    instanceSlug: formData.get("instanceSlug"),
    startsAt: formData.get("startsAt"),
    needTank: formData.get("needTank"),
    needHeal: formData.get("needHeal"),
    needDps: formData.get("needDps"),
    notes: String(formData.get("notes") ?? ""),
  });
  if (!parsed.success) throw new DomainError("invalid_input");
  return parsed.data;
}

export async function saveRaidAction(formData: FormData) {
  const lang = langFrom(formData);
  await runAction(`/${lang}/admin/raids`, async () => {
    const current = await requireActionRole("officer");
    const input = parseRaid(formData);
    const id = formData.get("id");
    if (id) {
      const parsedId = z.uuid().safeParse(id);
      if (!parsedId.success) throw new DomainError("invalid_input");
      await updateRaid(db(), current, parsedId.data, input);
    } else {
      await createRaid(db(), current, input);
    }
  });
}

export async function toggleRaidCancelledAction(formData: FormData) {
  const lang = langFrom(formData);
  await runAction(`/${lang}/admin/raids`, async () => {
    const current = await requireActionRole("officer");
    const parsed = z
      .object({ id: z.uuid(), cancelled: z.enum(["true", "false"]) })
      .safeParse({ id: formData.get("id"), cancelled: formData.get("cancelled") });
    if (!parsed.success) throw new DomainError("invalid_input");
    await setRaidCancelled(db(), current, parsed.data.id, parsed.data.cancelled === "true");
  });
}
