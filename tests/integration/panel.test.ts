import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { eq } from "drizzle-orm";
import type { Database } from "@/server/db";
import { getPanelOverview } from "@/server/admin/overview";
import { application, character, raidEvent, resource, signup, user } from "@/server/db/schema";
import { addToRoster, createUser, startDatabase } from "./helpers";

let db: Database;
let stop: () => Promise<void>;

beforeAll(async () => {
  ({ db, stop } = await startDatabase());
});
afterAll(async () => stop?.());

describe("Panel Gestion", () => {
  it("résume vide une base sans données", async () => {
    expect(await getPanelOverview(db)).toEqual({
      members: { active: 0, pending: 0, withoutRoster: 0, rosters: { 10: 0, 20: 0, 40: 0 } },
      raids: { upcoming: 0, ended: 0, next: null },
      resources: { total: 0, uncategorized: 0 },
      applications: { pending: 0 },
      testAccounts: 0,
    });
  });

  it("compte membres, rosters, raids, ressources, candidatures et comptes de test", async () => {
    const now = new Date("2026-12-08T12:00:00Z");
    const officer = await createUser(db, "officer");
    const member = await createUser(db, "member");
    const loner = await createUser(db, "admin");
    const kicked = await createUser(db, "member");
    await db.update(user).set({ status: "kicked" }).where(eq(user.id, kicked.id));
    const pending = await createUser(db, "pending");
    const test = await createUser(db, "pending");
    await db.update(user).set({ isTest: true }).where(eq(user.id, test.id));
    await addToRoster(db, officer.id, 10, 40);
    await addToRoster(db, member.id, 40);
    await addToRoster(db, kicked.id, 20); // exclu : non compté

    const [first, , past] = await db
      .insert(raidEvent)
      .values([
        {
          instanceSlug: "onyxias-lair",
          startsAt: new Date("2026-12-09T19:00:00Z"),
          needTank: 2,
          needHeal: 8,
          needDps: 30,
        },
        { instanceSlug: "barrow-deeps", startsAt: new Date("2026-12-12T19:00:00Z") },
        { instanceSlug: "barrow-deeps", startsAt: new Date("2026-12-01T19:00:00Z") },
        {
          instanceSlug: "hyjal-summit",
          startsAt: new Date("2026-12-10T19:00:00Z"),
          status: "cancelled",
        },
      ])
      .returning();
    const [char] = await db
      .insert(character)
      .values({ userId: member.id, name: "Korv", classSlug: "mage", level: 60, role: "dps" })
      .returning();
    await db.insert(signup).values([
      { eventId: first.id, userId: member.id, characterId: char.id, status: "present" },
      { eventId: past.id, userId: member.id, characterId: char.id, status: "present" },
    ]);
    await db.insert(resource).values([
      { name: "Flacon", itemId: 13510 },
      { name: "Libre" },
      {
        name: "Potion",
        itemId: 13446,
        itemClass: 0,
        itemSubclass: 1,
        classNameFr: "Consommable",
        classNameEn: "Consumable",
        subclassNameFr: "Potion",
        subclassNameEn: "Potion",
      },
    ]);
    await db.insert(application).values({
      userId: pending.id,
      characterName: "Lumen",
      battletag: "Lumen#1234",
      age: 30,
      availability: "Soirs",
      message: "Bonjour",
    });

    const o = await getPanelOverview(db, now);
    expect(o.members).toEqual({
      active: 3,
      pending: 1,
      withoutRoster: 1,
      rosters: { 10: 1, 20: 0, 40: 2 },
    });
    expect(o.raids.upcoming).toBe(2);
    expect(o.raids.ended).toBe(1);
    expect(o.raids.next).toMatchObject({
      id: first.id,
      instanceSlug: "onyxias-lair",
      present: 1,
      needed: 40,
    });
    expect(o.resources).toEqual({ total: 3, uncategorized: 1 });
    expect(o.applications).toEqual({ pending: 1 });
    expect(o.testAccounts).toBe(1);
    expect(loner.role).toBe("admin");
  });
});
