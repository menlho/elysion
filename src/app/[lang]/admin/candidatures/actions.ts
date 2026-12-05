"use server";
import { z } from "zod";
import { langFrom, runAction } from "@/server/action-utils";
import { reviewApplication } from "@/server/applications/repository";
import { requireActionRole } from "@/server/auth/session";
import { db } from "@/server/db";
import { DomainError } from "@/server/errors";

const reviewSchema = z.object({
  applicationId: z.uuid(),
  decision: z.enum(["accepted", "rejected"]),
});

export async function reviewApplicationAction(formData: FormData) {
  const lang = langFrom(formData);
  await runAction(`/${lang}/admin/candidatures`, async () => {
    const current = await requireActionRole("officer");
    const parsed = reviewSchema.safeParse({
      applicationId: formData.get("applicationId"),
      decision: formData.get("decision"),
    });
    if (!parsed.success) throw new DomainError("invalid_input");
    await reviewApplication(db(), current, parsed.data.applicationId, parsed.data.decision);
  });
}
