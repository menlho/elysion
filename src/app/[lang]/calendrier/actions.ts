"use server";
import { z } from "zod";
import { runAction, langFrom } from "@/server/action-utils";
import { requireActionRole } from "@/server/auth/session";
import { db } from "@/server/db";
import { DomainError } from "@/server/errors";
import { upsertSignup } from "@/server/raids/repository";

const schema = z.object({
  eventId: z.uuid(),
  characterId: z.uuid(),
  status: z.enum(["present", "bench", "absent"]),
  comment: z
    .string()
    .trim()
    .max(200)
    .transform((v) => (v === "" ? null : v)),
});

export async function signupAction(formData: FormData) {
  const lang = langFrom(formData);
  await runAction(`/${lang}/calendrier`, async () => {
    const current = await requireActionRole("member");
    const parsed = schema.safeParse({
      eventId: formData.get("eventId"),
      characterId: formData.get("characterId"),
      status: formData.get("status"),
      comment: String(formData.get("comment") ?? ""),
    });
    if (!parsed.success) throw new DomainError("invalid_input");
    await upsertSignup(db(), current, parsed.data);
  });
}
