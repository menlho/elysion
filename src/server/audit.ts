import type { Database } from "@/server/db";
import { auditLog } from "@/server/db/schema";

export type AuditEntry = {
  actorId: string | null;
  action: string;
  targetType?: string;
  targetId?: string;
  before?: unknown;
  after?: unknown;
};

/** Accepte la base ou une transaction en cours. */
export async function writeAudit(
  database: Pick<Database, "insert">,
  entry: AuditEntry,
): Promise<void> {
  await database.insert(auditLog).values({
    actorId: entry.actorId,
    action: entry.action,
    targetType: entry.targetType ?? null,
    targetId: entry.targetId ?? null,
    before: entry.before ?? null,
    after: entry.after ?? null,
  });
}
