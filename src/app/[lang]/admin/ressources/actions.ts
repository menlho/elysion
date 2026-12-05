"use server";
import { z } from "zod";
import { parseResourceForm } from "@/lib/resources/schema";
import { langFrom, runAction } from "@/server/action-utils";
import { requireActionRole } from "@/server/auth/session";
import { db } from "@/server/db";
import { DomainError } from "@/server/errors";
import { createResource, deleteResource, updateResource } from "@/server/resources/repository";

const idSchema = z.uuid();

export async function saveResourceAction(formData: FormData) {
  const lang = langFrom(formData);
  await runAction(`/${lang}/admin/ressources`, async () => {
    const current = await requireActionRole("officer");
    const input = parseResourceForm(formData);
    if (!input) throw new DomainError("invalid_input");
    const rawId = formData.get("id");
    if (rawId === null || rawId === "") {
      await createResource(db(), current, input);
      return;
    }
    const id = idSchema.safeParse(rawId);
    if (!id.success) throw new DomainError("invalid_input");
    await updateResource(db(), current, id.data, input);
  });
}

export async function deleteResourceAction(formData: FormData) {
  const lang = langFrom(formData);
  await runAction(`/${lang}/admin/ressources`, async () => {
    const current = await requireActionRole("officer");
    const id = idSchema.safeParse(formData.get("id"));
    if (!id.success) throw new DomainError("invalid_input");
    await deleteResource(db(), current, id.data);
  });
}
