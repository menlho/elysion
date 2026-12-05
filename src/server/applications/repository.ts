import { and, desc, eq, ne, sql } from "drizzle-orm";
import type { ApplicationInput } from "@/lib/applications/schema";
import { hasRole, type UserRole } from "@/lib/auth/roles";
import { writeAudit } from "@/server/audit";
import type { Database } from "@/server/db";
import { application, user } from "@/server/db/schema";
import { DomainError } from "@/server/errors";

type Actor = { id: string; role: UserRole };
export type ApplicationDecision = "accepted" | "rejected";

/** Dernière candidature d'un joueur, quel que soit son état. */
export async function getLatestApplication(database: Database, userId: string) {
  const [row] = await database
    .select()
    .from(application)
    .where(eq(application.userId, userId))
    .orderBy(desc(application.createdAt))
    .limit(1);
  return row ?? null;
}

/** Dépôt d'une candidature : réservé aux comptes en attente, une seule à la fois. */
export async function submitApplication(database: Database, actor: Actor, input: ApplicationInput) {
  if (actor.role !== "pending") throw new DomainError("already_member");
  const [open] = await database
    .select({ id: application.id })
    .from(application)
    .where(and(eq(application.userId, actor.id), eq(application.status, "pending")))
    .limit(1);
  if (open) throw new DomainError("application_exists");
  try {
    const [created] = await database
      .insert(application)
      .values({ userId: actor.id, ...input })
      .returning({ id: application.id });
    return created;
  } catch (error) {
    // Double envoi simultané : l'index unique partiel tranche.
    if (isUniqueViolation(error)) throw new DomainError("application_exists");
    throw error;
  }
}

function isUniqueViolation(error: unknown): boolean {
  // Drizzle enveloppe l'erreur PostgreSQL dans `cause`.
  const e = error as { code?: string; cause?: { code?: string } } | null;
  return e?.code === "23505" || e?.cause?.code === "23505";
}

/** Candidatures pour les officiers : en attente d'abord, puis les plus récentes. */
export async function listApplications(database: Database, limit = 100) {
  return database
    .select({
      id: application.id,
      userId: application.userId,
      userName: user.name,
      characterName: application.characterName,
      battletag: application.battletag,
      age: application.age,
      availability: application.availability,
      message: application.message,
      status: application.status,
      reviewedAt: application.reviewedAt,
      createdAt: application.createdAt,
    })
    .from(application)
    .innerJoin(user, eq(user.id, application.userId))
    .orderBy(
      sql`case when ${application.status} = 'pending' then 0 else 1 end`,
      desc(application.createdAt),
    )
    .limit(limit);
}

/**
 * Décision d'un officier. Accepter fait passer le compte « en attente » à « membre »,
 * jamais au-delà : seul un admin nomme les officiers.
 */
export async function reviewApplication(
  database: Database,
  actor: Actor,
  applicationId: string,
  decision: ApplicationDecision,
) {
  if (!hasRole(actor.role, "officer")) throw new DomainError("forbidden");
  await database.transaction(async (tx) => {
    const [current] = await tx
      .select({ id: application.id, userId: application.userId, status: application.status })
      .from(application)
      .where(eq(application.id, applicationId))
      .for("update")
      .limit(1);
    if (!current) throw new DomainError("not_found");
    if (current.status !== "pending") throw new DomainError("application_reviewed");

    await tx
      .update(application)
      .set({ status: decision, reviewedBy: actor.id, reviewedAt: new Date() })
      .where(eq(application.id, applicationId));
    await writeAudit(tx, {
      actorId: actor.id,
      action: decision === "accepted" ? "application.accept" : "application.reject",
      targetType: "application",
      targetId: applicationId,
      before: { status: "pending" },
      after: { status: decision },
    });

    if (decision !== "accepted") return;
    // Un joueur exclu qui repostule redevient actif ; un banni, jamais.
    const [promoted] = await tx
      .update(user)
      .set({ role: "member", status: "active" })
      .where(and(eq(user.id, current.userId), eq(user.role, "pending"), ne(user.status, "banned")))
      .returning({ id: user.id });
    if (promoted) {
      await writeAudit(tx, {
        actorId: actor.id,
        action: "user.set_role",
        targetType: "user",
        targetId: current.userId,
        before: { role: "pending" },
        after: { role: "member" },
      });
    }
  });
}
