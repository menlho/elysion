import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { and, eq } from "drizzle-orm";
import type { Database } from "@/server/db";
import { auditLog, character, raidEvent, signup, user } from "@/server/db/schema";
import { DomainError } from "@/server/errors";
import {
  getRaidComposition,
  officerRemoveSignup,
  officerSetSignup,
} from "@/server/raids/composition";
import { addToRoster, createUser, startDatabase } from "./helpers";

let db: Database;
let stop: () => Promise<void>;

beforeAll(async () => {
  ({ db, stop } = await startDatabase());
});
afterAll(async () => stop?.());

async function expectDomainError(promise: Promise<unknown>, code: string) {
  await expect(promise).rejects.toBeInstanceOf(DomainError);
  await expect(promise).rejects.toMatchObject({ code });
}

async function raid(startsAt = new Date(Date.now() - 3600_000)) {
  const [row] = await db
    .insert(raidEvent)
    .values({ instanceSlug: "onyxias-lair", startsAt, needTank: 2, needHeal: 8, needDps: 30 })
    .returning();
  return row;
}

async function memberWithCharacters(names: string[], rosters: (10 | 20 | 40)[] = [40]) {
  const member = await createUser(db, "member");
  if (rosters.length > 0) await addToRoster(db, member.id, ...rosters);
  const chars = [];
  for (const [i, name] of names.entries()) {
    const [c] = await db
      .insert(character)
      .values({
        userId: member.id,
        name,
        classSlug: "mage",
        level: 60,
        role: "dps",
        isMain: i === 0,
      })
      .returning();
    chars.push(c);
  }
  return { member, chars };
}

describe("composition par les officiers", () => {
  it("ajoute un non-inscrit avec son main, même après le début du raid, puis le déplace", async () => {
    const officer = await createUser(db, "officer");
    const event = await raid();
    const { member, chars } = await memberWithCharacters(["Korvash", "Kalindra"]);

    await officerSetSignup(db, officer, { eventId: event.id, userId: member.id, status: "bench" });
    let [row] = await db.select().from(signup).where(eq(signup.userId, member.id));
    expect(row).toMatchObject({ status: "bench", characterId: chars[0].id });

    await officerSetSignup(db, officer, {
      eventId: event.id,
      userId: member.id,
      status: "present",
      characterId: chars[1].id,
    });
    [row] = await db.select().from(signup).where(eq(signup.userId, member.id));
    expect(row).toMatchObject({ status: "present", characterId: chars[1].id });

    // Même état : aucune écriture ni journal.
    await officerSetSignup(db, officer, {
      eventId: event.id,
      userId: member.id,
      status: "present",
    });
    const logs = await db
      .select()
      .from(auditLog)
      .where(and(eq(auditLog.actorId, officer.id), eq(auditLog.action, "signup.officer_set")));
    expect(logs).toHaveLength(2);
    expect(logs[1].after).toMatchObject({ userId: member.id, status: "present" });
  });

  it("retire un inscrit, avec journal", async () => {
    const officer = await createUser(db, "officer");
    const event = await raid();
    const { member } = await memberWithCharacters(["Thorn"]);
    await officerSetSignup(db, officer, { eventId: event.id, userId: member.id, status: "absent" });

    await officerRemoveSignup(db, officer, { eventId: event.id, userId: member.id });
    expect(await db.select().from(signup).where(eq(signup.userId, member.id))).toHaveLength(0);
    const [log] = await db
      .select()
      .from(auditLog)
      .where(and(eq(auditLog.actorId, officer.id), eq(auditLog.action, "signup.officer_remove")));
    expect(log.before).toMatchObject({ userId: member.id, status: "absent" });
    await expectDomainError(
      officerRemoveSignup(db, officer, { eventId: event.id, userId: member.id }),
      "not_found",
    );
  });

  it("refuse un membre, un compte en attente, un joueur sans personnage ou un personnage d'autrui", async () => {
    const officer = await createUser(db, "officer");
    const event = await raid();
    const { member } = await memberWithCharacters(["Korv"]);
    const { chars: others } = await memberWithCharacters(["Autre"]);
    const pending = await createUser(db, "pending");
    const empty = await createUser(db, "member");
    await addToRoster(db, empty.id, 40);
    const { member: outsider } = await memberWithCharacters(["Hors"], [10, 20]);

    await expectDomainError(
      officerSetSignup(db, member, { eventId: event.id, userId: member.id, status: "present" }),
      "forbidden",
    );
    await expectDomainError(
      officerRemoveSignup(db, member, { eventId: event.id, userId: member.id }),
      "forbidden",
    );
    await expectDomainError(
      officerSetSignup(db, officer, { eventId: event.id, userId: pending.id, status: "present" }),
      "forbidden",
    );
    await expectDomainError(
      officerSetSignup(db, officer, { eventId: event.id, userId: empty.id, status: "present" }),
      "no_character",
    );
    await expectDomainError(
      officerSetSignup(db, officer, { eventId: event.id, userId: outsider.id, status: "present" }),
      "not_in_roster",
    );
    await expectDomainError(
      officerSetSignup(db, officer, {
        eventId: event.id,
        userId: member.id,
        status: "present",
        characterId: others[0].id,
      }),
      "character_not_owned",
    );
    await expectDomainError(
      officerSetSignup(db, officer, {
        eventId: "00000000-0000-4000-8000-000000000000",
        userId: member.id,
        status: "present",
      }),
      "not_found",
    );
    await expectDomainError(
      officerSetSignup(db, officer, { eventId: event.id, userId: "inconnu", status: "present" }),
      "not_found",
    );
  });

  it("liste le roster actif et garde visible un inscrit sorti du roster", async () => {
    const officer = await createUser(db, "officer");
    const event = await raid();
    const { member: signed, chars } = await memberWithCharacters(["Zed"]);
    const { member: idle } = await memberWithCharacters(["Ash"]);
    const { member: outsider } = await memberWithCharacters(["Loin"], [10]);
    await officerSetSignup(db, officer, { eventId: event.id, userId: signed.id, status: "bench" });
    await db.update(user).set({ role: "pending", status: "kicked" }).where(eq(user.id, signed.id));

    const composition = await getRaidComposition(db, event.id);
    const byId = new Map(composition!.players.map((p) => [p.userId, p]));
    expect(byId.get(signed.id)).toMatchObject({ status: "bench", character: { id: chars[0].id } });
    expect(byId.get(idle.id)).toMatchObject({ status: null, character: { name: "Ash" } });
    // Hors du roster 40 : absent de la composition d'Onyxia.
    expect(byId.has(outsider.id)).toBe(false);
    expect(await getRaidComposition(db, "00000000-0000-4000-8000-000000000000")).toBeNull();
  });
});
