import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { and, eq } from "drizzle-orm";
import type { ApplicationInput } from "@/lib/applications/schema";
import type { Database } from "@/server/db";
import { application, auditLog, user } from "@/server/db/schema";
import { DomainError } from "@/server/errors";
import {
  getLatestApplication,
  listApplications,
  reviewApplication,
  submitApplication,
} from "@/server/applications/repository";
import { createUser, startDatabase } from "./helpers";

let db: Database;
let stop: () => Promise<void>;

beforeAll(async () => {
  ({ db, stop } = await startDatabase());
});
afterAll(async () => stop?.());

const input: ApplicationInput = {
  characterName: "Thalren",
  battletag: "Thalren#2187",
  age: 27,
  availability: "Mercredi et dimanche soir",
  message: "Prêtre soigneur.",
};

async function expectDomainError(promise: Promise<unknown>, code: string) {
  await expect(promise).rejects.toBeInstanceOf(DomainError);
  await expect(promise).rejects.toMatchObject({ code });
}

async function roleOf(id: string) {
  const [row] = await db.select({ role: user.role }).from(user).where(eq(user.id, id));
  return row.role;
}

describe("dépôt d'une candidature", () => {
  it("enregistre la candidature d'un compte en attente", async () => {
    const applicant = await createUser(db, "pending");
    await submitApplication(db, applicant, input);
    const latest = await getLatestApplication(db, applicant.id);
    expect(latest).toMatchObject({ ...input, status: "pending", userId: applicant.id });
  });

  it("refuse une deuxième candidature en attente", async () => {
    const applicant = await createUser(db, "pending");
    await submitApplication(db, applicant, input);
    await expectDomainError(submitApplication(db, applicant, input), "application_exists");
  });

  it("tranche deux envois simultanés grâce à l'index unique", async () => {
    const applicant = await createUser(db, "pending");
    const results = await Promise.allSettled([
      submitApplication(db, applicant, input),
      submitApplication(db, applicant, input),
    ]);
    expect(results.filter((r) => r.status === "fulfilled")).toHaveLength(1);
    const rows = await db.select().from(application).where(eq(application.userId, applicant.id));
    expect(rows).toHaveLength(1);
  });

  it("refuse un membre, un officier ou un admin", async () => {
    for (const role of ["member", "officer", "admin"] as const) {
      const current = await createUser(db, role);
      await expectDomainError(submitApplication(db, current, input), "already_member");
    }
  });

  it("refuse un âge hors limites même sans passer par Zod", async () => {
    const applicant = await createUser(db, "pending");
    await expect(submitApplication(db, applicant, { ...input, age: 8 })).rejects.toThrow();
  });
});

describe("décision des officiers", () => {
  it("accepter fait passer le compte en membre et écrit le journal", async () => {
    const officer = await createUser(db, "officer");
    const applicant = await createUser(db, "pending");
    const created = await submitApplication(db, applicant, input);

    await reviewApplication(db, officer, created.id, "accepted");

    const [row] = await db.select().from(application).where(eq(application.id, created.id));
    expect(row.status).toBe("accepted");
    expect(row.reviewedBy).toBe(officer.id);
    expect(row.reviewedAt).toBeInstanceOf(Date);
    expect(await roleOf(applicant.id)).toBe("member");

    const logs = await db
      .select({ action: auditLog.action })
      .from(auditLog)
      .where(eq(auditLog.actorId, officer.id));
    expect(logs.map((l) => l.action).sort()).toEqual(["application.accept", "user.set_role"]);
  });

  it("refuser laisse le compte en attente et permet une nouvelle candidature", async () => {
    const officer = await createUser(db, "officer");
    const applicant = await createUser(db, "pending");
    const created = await submitApplication(db, applicant, input);

    await reviewApplication(db, officer, created.id, "rejected");

    expect(await roleOf(applicant.id)).toBe("pending");
    const [log] = await db
      .select()
      .from(auditLog)
      .where(and(eq(auditLog.actorId, officer.id), eq(auditLog.targetId, created.id)));
    expect(log.action).toBe("application.reject");
    await submitApplication(db, applicant, { ...input, message: "Deuxième essai" });
    expect((await getLatestApplication(db, applicant.id))?.message).toBe("Deuxième essai");
  });

  it("n'élève jamais au-delà de membre un compte déjà promu", async () => {
    const admin = await createUser(db, "admin");
    const applicant = await createUser(db, "pending");
    const created = await submitApplication(db, applicant, input);
    await db.update(user).set({ role: "officer" }).where(eq(user.id, applicant.id));

    await reviewApplication(db, admin, created.id, "accepted");
    expect(await roleOf(applicant.id)).toBe("officer");
  });

  it("refuse une décision d'un membre ou d'un compte en attente", async () => {
    const applicant = await createUser(db, "pending");
    const created = await submitApplication(db, applicant, input);
    for (const role of ["pending", "member"] as const) {
      const current = await createUser(db, role);
      await expectDomainError(reviewApplication(db, current, created.id, "accepted"), "forbidden");
    }
    expect(await roleOf(applicant.id)).toBe("pending");
  });

  it("refuse une candidature inconnue ou déjà traitée", async () => {
    const officer = await createUser(db, "officer");
    await expectDomainError(
      reviewApplication(db, officer, "00000000-0000-4000-8000-000000000000", "accepted"),
      "not_found",
    );
    const applicant = await createUser(db, "pending");
    const created = await submitApplication(db, applicant, input);
    await reviewApplication(db, officer, created.id, "rejected");
    await expectDomainError(
      reviewApplication(db, officer, created.id, "accepted"),
      "application_reviewed",
    );
    expect(await roleOf(applicant.id)).toBe("pending");
  });

  it("liste les candidatures en attente avant les autres", async () => {
    const list = await listApplications(db);
    const firstReviewed = list.findIndex((a) => a.status !== "pending");
    const lastPending = list.map((a) => a.status).lastIndexOf("pending");
    expect(firstReviewed).toBeGreaterThan(-1);
    expect(lastPending).toBeLessThan(firstReviewed);
    expect(list[0]).toHaveProperty("userName");
  });
});
