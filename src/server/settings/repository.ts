import { eq } from "drizzle-orm";
import { contactEmailSchema, DEFAULT_CONTACT_EMAIL } from "@/lib/settings/schema";
import { writeAudit } from "@/server/audit";
import type { Database } from "@/server/db";
import { siteSetting } from "@/server/db/schema";
import { DomainError } from "@/server/errors";

const CONTACT_EMAIL = "contact_email";

/** E-mail de contact de l'administration (page Confidentialité), ou celui par défaut. */
export async function getContactEmail(database: Database): Promise<string> {
  const [row] = await database
    .select({ value: siteSetting.value })
    .from(siteSetting)
    .where(eq(siteSetting.key, CONTACT_EMAIL))
    .limit(1);
  return row?.value ?? DEFAULT_CONTACT_EMAIL;
}

/** Change l'e-mail de contact : réservé aux comptes protégés (voir findOwnerIds). */
export async function setContactEmail(
  database: Database,
  actorId: string,
  email: string,
  owners: ReadonlySet<string>,
): Promise<void> {
  if (!owners.has(actorId)) throw new DomainError("forbidden");
  const parsed = contactEmailSchema.safeParse(email);
  if (!parsed.success) throw new DomainError("invalid_input");
  await database.transaction(async (tx) => {
    const [before] = await tx
      .select({ value: siteSetting.value })
      .from(siteSetting)
      .where(eq(siteSetting.key, CONTACT_EMAIL))
      .limit(1);
    if (before?.value === parsed.data) return;
    await tx
      .insert(siteSetting)
      .values({ key: CONTACT_EMAIL, value: parsed.data, updatedBy: actorId })
      .onConflictDoUpdate({
        target: siteSetting.key,
        set: { value: parsed.data, updatedBy: actorId },
      });
    await writeAudit(tx, {
      actorId,
      action: "site.set_contact_email",
      targetType: "site_setting",
      targetId: CONTACT_EMAIL,
      before: { value: before?.value ?? DEFAULT_CONTACT_EMAIL },
      after: { value: parsed.data },
    });
  });
}
