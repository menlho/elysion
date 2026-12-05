"use server";
import { z } from "zod";
import { serverEnv } from "@/env";
import { parseResourceForm } from "@/lib/resources/schema";
import { langFrom, runAction } from "@/server/action-utils";
import { requireActionRole } from "@/server/auth/session";
import { db } from "@/server/db";
import { DomainError } from "@/server/errors";
import { fetchItemCategory } from "@/server/integrations/item-category";
import {
  type CategoryLookup,
  createResource,
  deleteResource,
  refreshResourceCategories,
  updateResource,
} from "@/server/resources/repository";

const idSchema = z.uuid();

/** Catégorie lue dans la base d'objets Blizzard, avec les identifiants Battle.net du site. */
function categoryLookup(): CategoryLookup {
  const env = serverEnv();
  const credentials =
    env.BATTLENET_CLIENT_ID && env.BATTLENET_CLIENT_SECRET
      ? { clientId: env.BATTLENET_CLIENT_ID, clientSecret: env.BATTLENET_CLIENT_SECRET }
      : null;
  return (itemId) => fetchItemCategory(itemId, { credentials });
}

export async function saveResourceAction(formData: FormData) {
  const lang = langFrom(formData);
  await runAction(`/${lang}/admin/ressources`, async () => {
    const current = await requireActionRole("officer");
    const input = parseResourceForm(formData);
    if (!input) throw new DomainError("invalid_input");
    const rawId = formData.get("id");
    if (rawId === null || rawId === "") {
      await createResource(db(), current, input, categoryLookup());
      return;
    }
    const id = idSchema.safeParse(rawId);
    if (!id.success) throw new DomainError("invalid_input");
    await updateResource(db(), current, id.data, input, categoryLookup());
  });
}

export async function refreshCategoriesAction(formData: FormData) {
  const lang = langFrom(formData);
  await runAction(`/${lang}/admin/ressources`, async () => {
    const current = await requireActionRole("officer");
    await refreshResourceCategories(db(), current, categoryLookup());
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
