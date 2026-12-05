"use server";
import { z } from "zod";
import { USER_ROLES } from "@/lib/auth/roles";
import { runAction, langFrom } from "@/server/action-utils";
import { requireActionRole } from "@/server/auth/session";
import { db } from "@/server/db";
import { DomainError } from "@/server/errors";
import { setUserRole } from "@/server/members/repository";

export async function setRoleAction(formData: FormData) {
  const lang = langFrom(formData);
  await runAction(`/${lang}/admin/membres`, async () => {
    const current = await requireActionRole("officer");
    const parsed = z
      .object({ userId: z.string().min(1).max(64), role: z.enum(USER_ROLES) })
      .safeParse({ userId: formData.get("userId"), role: formData.get("role") });
    if (!parsed.success) throw new DomainError("invalid_input");
    await setUserRole(db(), current, parsed.data.userId, parsed.data.role);
  });
}
