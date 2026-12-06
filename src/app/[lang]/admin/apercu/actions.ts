"use server";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { z } from "zod";
import { serverEnv } from "@/env";
import { langFrom, runAction } from "@/server/action-utils";
import { secureCookiesFor } from "@/server/auth/policy";
import { AuthorizationError, requireRealAdminAction } from "@/server/auth/session";
import { db } from "@/server/db";
import { DomainError, type DomainErrorCode } from "@/server/errors";
import {
  createViewAsToken,
  VIEW_AS_COOKIE,
  VIEW_AS_TTL_SECONDS,
  VISITOR_TARGET,
} from "@/server/view-as/token";
import {
  createTestAccount,
  deleteTestAccount,
  startViewAs,
  testAccountSchema,
} from "@/server/view-as/repository";

const targetSchema = z.union([z.literal(VISITOR_TARGET), z.string().min(1).max(64)]);

/** Lance un aperçu : vrai joueur (lecture seule), compte de test (piloté) ou visiteur. */
export async function startViewAsAction(formData: FormData) {
  const lang = langFrom(formData);
  let code: DomainErrorCode | null = null;
  let target = "";
  try {
    const admin = await requireRealAdminAction();
    const parsed = targetSchema.safeParse(formData.get("target"));
    if (!parsed.success) throw new DomainError("invalid_input");
    target = parsed.data;
    await startViewAs(db(), admin, target);
    const env = serverEnv();
    if (!env.BETTER_AUTH_SECRET) throw new DomainError("invalid_input");
    (await cookies()).set(
      VIEW_AS_COOKIE,
      createViewAsToken(admin.id, target, env.BETTER_AUTH_SECRET),
      {
        httpOnly: true,
        sameSite: "lax",
        secure: secureCookiesFor(env),
        path: "/",
        maxAge: VIEW_AS_TTL_SECONDS,
      },
    );
  } catch (error) {
    if (error instanceof DomainError) code = error.code;
    else if (error instanceof AuthorizationError) code = "forbidden";
    else throw error;
  }
  if (code) redirect(`/${lang}/admin/apercu?error=${code}`);
  redirect(target === VISITOR_TARGET ? `/${lang}` : `/${lang}/compte`);
}

/** Quitte l'aperçu : supprimer son propre cookie ne demande aucun droit. */
export async function exitViewAsAction(formData: FormData) {
  const lang = langFrom(formData);
  (await cookies()).delete(VIEW_AS_COOKIE);
  redirect(`/${lang}/admin/apercu`);
}

export async function createTestAccountAction(formData: FormData) {
  const lang = langFrom(formData);
  await runAction(`/${lang}/admin/apercu`, async () => {
    const admin = await requireRealAdminAction();
    const parsed = testAccountSchema.safeParse({
      name: formData.get("name"),
      characterName: formData.get("characterName"),
      classSlug: formData.get("classSlug"),
      role: formData.get("role"),
    });
    if (!parsed.success) throw new DomainError("invalid_input");
    await createTestAccount(db(), admin, parsed.data);
  });
}

export async function deleteTestAccountAction(formData: FormData) {
  const lang = langFrom(formData);
  await runAction(`/${lang}/admin/apercu`, async () => {
    const admin = await requireRealAdminAction();
    const parsed = z.string().min(1).max(64).safeParse(formData.get("userId"));
    if (!parsed.success) throw new DomainError("invalid_input");
    await deleteTestAccount(db(), admin, parsed.data);
  });
}
