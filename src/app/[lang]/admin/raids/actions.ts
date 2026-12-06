"use server";
import { z } from "zod";
import { parseRaidForm } from "@/lib/raids/schema";
import { runAction, langFrom } from "@/server/action-utils";
import { requireActionRole } from "@/server/auth/session";
import { db } from "@/server/db";
import { DomainError } from "@/server/errors";
import { createRaid, setRaidCancelled, updateRaid } from "@/server/raids/repository";

function parseRaid(formData: FormData) {
  const input = parseRaidForm(formData);
  if (!input) throw new DomainError("invalid_input");
  return input;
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
