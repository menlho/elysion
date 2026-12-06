"use server";
import { z } from "zod";
import { parseRaidForm, parseRaidId, parseReviewNoteForm } from "@/lib/raids/schema";
import { runAction, langFrom } from "@/server/action-utils";
import { requireActionRole } from "@/server/auth/session";
import { db } from "@/server/db";
import { DomainError } from "@/server/errors";
import {
  createRaid,
  deleteRaid,
  setRaidArchived,
  setRaidCancelled,
  setRaidReviewNote,
  updateRaid,
} from "@/server/raids/repository";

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

/** Page d'où vient le formulaire : on y revient après l'action. */
function returnPath(formData: FormData, lang: string) {
  return formData.get("from") === "archives"
    ? `/${lang}/admin/raids/archives`
    : `/${lang}/admin/raids`;
}

export async function saveReviewNoteAction(formData: FormData) {
  const lang = langFrom(formData);
  await runAction(returnPath(formData, lang), async () => {
    const current = await requireActionRole("officer");
    const input = parseReviewNoteForm(formData);
    if (!input) throw new DomainError("invalid_input");
    await setRaidReviewNote(db(), current, input.id, input.note);
  });
}

export async function toggleRaidArchivedAction(formData: FormData) {
  const lang = langFrom(formData);
  await runAction(returnPath(formData, lang), async () => {
    const current = await requireActionRole("officer");
    const parsed = z
      .object({ id: z.uuid(), archived: z.enum(["true", "false"]) })
      .safeParse({ id: formData.get("id"), archived: formData.get("archived") });
    if (!parsed.success) throw new DomainError("invalid_input");
    await setRaidArchived(db(), current, parsed.data.id, parsed.data.archived === "true");
  });
}

export async function deleteRaidAction(formData: FormData) {
  const lang = langFrom(formData);
  await runAction(returnPath(formData, lang), async () => {
    const current = await requireActionRole("officer");
    const id = parseRaidId(formData.get("id"));
    if (!id) throw new DomainError("invalid_input");
    await deleteRaid(db(), current, id);
  });
}
