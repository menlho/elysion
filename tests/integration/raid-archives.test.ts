import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { and, eq } from "drizzle-orm";
import type { Database } from "@/server/db";
import { auditLog, character, raidEvent, signup } from "@/server/db/schema";
import { DomainError } from "@/server/errors";
import {
  countEndedRaids,
  deleteRaid,
  listArchivedRaids,
  listEndedRaids,
  getRaidShare,
  listScheduledInstanceSlugs,
  listUpcomingRaids,
  setRaidArchived,
  setRaidReviewNote,
} from "@/server/raids/repository";
import { createUser, startDatabase } from "./helpers";

let db: Database;
let stop: () => Promise<void>;

beforeAll(async () => {
  ({ db, stop } = await startDatabase());
});
afterAll(async () => stop?.());

const now = new Date("2026-12-10T20:00:00Z");
const hoursAgo = (h: number) => new Date(now.getTime() - h * 3600 * 1000);

async function expectDomainError(promise: Promise<unknown>, code: string) {
  await expect(promise).rejects.toBeInstanceOf(DomainError);
  await expect(promise).rejects.toMatchObject({ code });
}

async function insertRaid(
  startsAt: Date,
  status: "scheduled" | "cancelled" = "scheduled",
  instanceSlug = "onyxias-lair",
) {
  const [raid] = await db.insert(raidEvent).values({ instanceSlug, startsAt, status }).returning();
  return raid;
}

const ids = (raids: { id: string }[]) => raids.map((r) => r.id);

describe("raids terminés et archives", () => {
  it("un raid passe du calendrier aux raids terminés 6 h après son début", async () => {
    const running = await insertRaid(hoursAgo(5));
    const ended = await insertRaid(hoursAgo(7));
    const endedCancelled = await insertRaid(hoursAgo(30), "cancelled");

    const upcoming = ids(await listUpcomingRaids(db, { now, includeCancelled: true }));
    expect(upcoming).toContain(running.id);
    expect(upcoming).not.toContain(ended.id);
    expect(upcoming).not.toContain(endedCancelled.id);

    const endedList = ids(await listEndedRaids(db, { now }));
    expect(endedList).toEqual(expect.arrayContaining([ended.id, endedCancelled.id]));
    expect(endedList).not.toContain(running.id);
    // Du plus récent au plus ancien.
    expect(endedList.indexOf(ended.id)).toBeLessThan(endedList.indexOf(endedCancelled.id));
    expect(await countEndedRaids(db, now)).toBe(endedList.length);
  });

  it("garde le roster d'un raid terminé et enregistre un commentaire de bilan", async () => {
    const officer = await createUser(db, "officer");
    const member = await createUser(db, "member");
    const raid = await insertRaid(hoursAgo(24));
    const [char] = await db
      .insert(character)
      .values({ userId: member.id, name: "Brann", classSlug: "warrior", level: 60, role: "tank" })
      .returning();
    await db
      .insert(signup)
      .values({ eventId: raid.id, userId: member.id, characterId: char.id, status: "present" });

    const listed = (await listEndedRaids(db, { now })).find((r) => r.id === raid.id);
    expect(listed?.roster).toHaveLength(1);

    await setRaidReviewNote(db, officer, raid.id, "Ragnaros tombé au 3e essai.");
    const [saved] = await db.select().from(raidEvent).where(eq(raidEvent.id, raid.id));
    expect(saved.reviewNote).toBe("Ragnaros tombé au 3e essai.");

    await setRaidReviewNote(db, officer, raid.id, null);
    const [cleared] = await db.select().from(raidEvent).where(eq(raidEvent.id, raid.id));
    expect(cleared.reviewNote).toBeNull();

    const audits = await db
      .select()
      .from(auditLog)
      .where(and(eq(auditLog.targetId, raid.id), eq(auditLog.action, "raid.review_note")));
    expect(audits).toHaveLength(2);
    expect(audits[0].actorId).toBe(officer.id);
  });

  it("archive un raid terminé : il ne reste visible que dans les archives", async () => {
    const officer = await createUser(db, "officer");
    const raid = await insertRaid(hoursAgo(48));

    await setRaidArchived(db, officer, raid.id, true, now);
    expect(ids(await listEndedRaids(db, { now }))).not.toContain(raid.id);
    expect(ids(await listUpcomingRaids(db, { now, includeCancelled: true }))).not.toContain(
      raid.id,
    );
    expect(await getRaidShare(db, raid.shareCode)).toBeNull();
    const archived = await listArchivedRaids(db);
    expect(ids(archived)).toContain(raid.id);
    expect(archived.find((r) => r.id === raid.id)?.archivedAt).toEqual(now);

    await setRaidArchived(db, officer, raid.id, false, now);
    expect(ids(await listArchivedRaids(db))).not.toContain(raid.id);
    expect(ids(await listEndedRaids(db, { now }))).toContain(raid.id);
    expect(await getRaidShare(db, raid.shareCode)).toMatchObject({ id: raid.id });

    const actions = (await db.select().from(auditLog).where(eq(auditLog.targetId, raid.id))).map(
      (a) => a.action,
    );
    expect(actions).toEqual(expect.arrayContaining(["raid.archive", "raid.unarchive"]));
  });

  it("refuse d'archiver un raid à venir ou en cours", async () => {
    const officer = await createUser(db, "officer");
    const running = await insertRaid(hoursAgo(2));
    await expectDomainError(setRaidArchived(db, officer, running.id, true, now), "raid_not_ended");
  });

  it("supprime définitivement un raid et ses inscriptions, avec une copie dans l'audit", async () => {
    const officer = await createUser(db, "officer");
    const member = await createUser(db, "member");
    const raid = await insertRaid(hoursAgo(72));
    const [char] = await db
      .insert(character)
      .values({ userId: member.id, name: "Liora", classSlug: "priest", level: 60, role: "heal" })
      .returning();
    await db
      .insert(signup)
      .values({ eventId: raid.id, userId: member.id, characterId: char.id, status: "bench" });

    await deleteRaid(db, officer, raid.id);
    expect(await db.select().from(raidEvent).where(eq(raidEvent.id, raid.id))).toHaveLength(0);
    expect(await db.select().from(signup).where(eq(signup.eventId, raid.id))).toHaveLength(0);

    const [audit] = await db
      .select()
      .from(auditLog)
      .where(and(eq(auditLog.targetId, raid.id), eq(auditLog.action, "raid.delete")));
    expect(audit.actorId).toBe(officer.id);
    expect(audit.before).toMatchObject({
      instanceSlug: "onyxias-lair",
      signups: [{ userId: member.id, status: "bench" }],
    });

    await expectDomainError(deleteRaid(db, officer, raid.id), "not_found");
  });

  it("supprime un raid à venir seulement s'il est annulé", async () => {
    const officer = await createUser(db, "officer");
    const planned = await insertRaid(hoursAgo(-48));
    const cancelled = await insertRaid(hoursAgo(-48), "cancelled");

    await expectDomainError(deleteRaid(db, officer, planned.id, now), "raid_not_cancelled");
    expect(await db.select().from(raidEvent).where(eq(raidEvent.id, planned.id))).toHaveLength(1);

    await deleteRaid(db, officer, cancelled.id, now);
    expect(await db.select().from(raidEvent).where(eq(raidEvent.id, cancelled.id))).toHaveLength(0);
    const [audit] = await db
      .select()
      .from(auditLog)
      .where(and(eq(auditLog.targetId, cancelled.id), eq(auditLog.action, "raid.delete")));
    expect(audit.before).toMatchObject({ status: "cancelled", signups: [] });
  });

  it("réserve commentaire, archivage et suppression aux officiers et admins", async () => {
    const raid = await insertRaid(hoursAgo(24));
    for (const role of ["pending", "member"] as const) {
      const actor = await createUser(db, role);
      await expectDomainError(setRaidReviewNote(db, actor, raid.id, "x"), "forbidden");
      await expectDomainError(setRaidArchived(db, actor, raid.id, true, now), "forbidden");
      await expectDomainError(deleteRaid(db, actor, raid.id), "forbidden");
    }
    const admin = await createUser(db, "admin");
    await setRaidArchived(db, admin, raid.id, true, now);
    expect(ids(await listArchivedRaids(db))).toContain(raid.id);
  });

  it("signale un raid introuvable", async () => {
    const officer = await createUser(db, "officer");
    const missing = "00000000-0000-4000-8000-000000000000";
    await expectDomainError(setRaidReviewNote(db, officer, missing, "x"), "not_found");
    await expectDomainError(setRaidArchived(db, officer, missing, true, now), "not_found");
  });
});

describe("lieux de raid programmés (carte de l'accueil)", () => {
  it("ne retient que les raids à venir ou en cours, non annulés et non archivés", async () => {
    await db.delete(raidEvent);
    await insertRaid(hoursAgo(-48), "scheduled", "hyjal-summit");
    await insertRaid(hoursAgo(-72), "scheduled", "hyjal-summit");
    await insertRaid(hoursAgo(-24), "cancelled", "barrow-deeps");
    await insertRaid(hoursAgo(7), "scheduled", "onyxias-lair");
    expect(await listScheduledInstanceSlugs(db, { now })).toEqual(["hyjal-summit"]);

    const running = await insertRaid(hoursAgo(5), "scheduled", "onyxias-lair");
    expect(await listScheduledInstanceSlugs(db, { now })).toEqual(["hyjal-summit", "onyxias-lair"]);

    await db.update(raidEvent).set({ archivedAt: now }).where(eq(raidEvent.id, running.id));
    expect(await listScheduledInstanceSlugs(db, { now })).toEqual(["hyjal-summit"]);
  });
});
