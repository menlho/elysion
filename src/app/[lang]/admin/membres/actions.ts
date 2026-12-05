"use server";
import { z } from "zod";
import { MODERATION_ACTIONS, USER_ROLES } from "@/lib/auth/roles";
import { runAction, langFrom } from "@/server/action-utils";
import { requireActionRole } from "@/server/auth/session";
import { db } from "@/server/db";
import { DomainError } from "@/server/errors";
import { rosterSizesSchema } from "@/lib/rosters";
import { adminDiscordIds, serverEnv } from "@/env";
import { findOwnerIds } from "@/server/members/owners";
import { moderateUser, setUserRole } from "@/server/members/repository";
import { setUserRosters } from "@/server/rosters/repository";

export async function setRoleAction(formData: FormData) {
  const lang = langFrom(formData);
  await runAction(`/${lang}/admin/membres`, async () => {
    const current = await requireActionRole("officer");
    const parsed = z
      .object({ userId: z.string().min(1).max(64), role: z.enum(USER_ROLES) })
      .safeParse({ userId: formData.get("userId"), role: formData.get("role") });
    if (!parsed.success) throw new DomainError("invalid_input");
    const database = db();
    const owners = await findOwnerIds(database, adminDiscordIds(serverEnv()));
    await setUserRole(database, current, parsed.data.userId, parsed.data.role, owners);
  });
}

export async function moderateAction(formData: FormData) {
  const lang = langFrom(formData);
  await runAction(`/${lang}/admin/membres`, async () => {
    const current = await requireActionRole("officer");
    const parsed = z
      .object({ userId: z.string().min(1).max(64), action: z.enum(MODERATION_ACTIONS) })
      .safeParse({ userId: formData.get("userId"), action: formData.get("action") });
    if (!parsed.success) throw new DomainError("invalid_input");
    const database = db();
    const owners = await findOwnerIds(database, adminDiscordIds(serverEnv()));
    await moderateUser(database, current, parsed.data.userId, parsed.data.action, owners);
  });
}

export async function setRostersAction(formData: FormData) {
  const lang = langFrom(formData);
  await runAction(`/${lang}/admin/membres`, async () => {
    const current = await requireActionRole("officer");
    const parsed = z
      .object({ userId: z.string().min(1).max(64), rosters: rosterSizesSchema })
      .safeParse({
        userId: formData.get("userId"),
        rosters: formData.getAll("roster").map(String),
      });
    if (!parsed.success) throw new DomainError("invalid_input");
    await setUserRosters(db(), current, parsed.data.userId, parsed.data.rosters);
  });
}
