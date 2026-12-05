"use server";
import { parseApplicationForm } from "@/lib/applications/schema";
import { langFrom, runAction } from "@/server/action-utils";
import { submitApplication } from "@/server/applications/repository";
import { requireActionRole } from "@/server/auth/session";
import { db } from "@/server/db";
import { DomainError } from "@/server/errors";

export async function submitApplicationAction(formData: FormData) {
  const lang = langFrom(formData);
  await runAction(`/${lang}/candidature`, async () => {
    const current = await requireActionRole("pending");
    const input = parseApplicationForm(formData);
    if (!input) throw new DomainError("invalid_input");
    await submitApplication(db(), current, input);
  });
}
