import { and, asc, count, eq, gte, inArray, isNull, isNotNull, notExists, sql } from "drizzle-orm";
import type { RaidSize } from "@/lib/game/raids";
import { ROSTER_SIZES } from "@/lib/rosters";
import type { Database } from "@/server/db";
import { countEndedRaids } from "@/server/raids/repository";
import { application, raidEvent, resource, rosterMember, signup, user } from "@/server/db/schema";

export type PanelOverview = {
  members: {
    active: number;
    pending: number;
    withoutRoster: number;
    rosters: Record<RaidSize, number>;
  };
  raids: {
    upcoming: number;
    /** Raids terminés pas encore archivés. */
    ended: number;
    next: {
      id: string;
      instanceSlug: string;
      startsAt: Date;
      present: number;
      needed: number;
    } | null;
  };
  resources: { total: number; uncategorized: number };
  applications: { pending: number };
  testAccounts: number;
};

const GUILD_ROLES = ["member", "officer", "admin"] as const;
const activeGuild = and(inArray(user.role, [...GUILD_ROLES]), eq(user.status, "active"));

/** Comptes en attente de validation (hors comptes de test). */
export function countPendingAccounts(database: Database) {
  return database
    .select({ n: count() })
    .from(user)
    .where(and(eq(user.role, "pending"), eq(user.status, "active"), eq(user.isTest, false)));
}

/** Membres actifs qui n'ont encore aucun roster assigné. */
export function countWithoutRoster(database: Database) {
  return database
    .select({ n: count() })
    .from(user)
    .where(
      and(
        activeGuild,
        notExists(
          database
            .select({ one: sql`1` })
            .from(rosterMember)
            .where(eq(rosterMember.userId, user.id)),
        ),
      ),
    );
}

/** Candidatures à traiter. */
export function countPendingApplications(database: Database) {
  return database.select({ n: count() }).from(application).where(eq(application.status, "pending"));
}

/** Chiffres clés du Panel Gestion, en quelques requêtes de comptage. */
export async function getPanelOverview(
  database: Database,
  now: Date = new Date(),
): Promise<PanelOverview> {
  const [
    [active],
    [pending],
    [withoutRoster],
    rosterRows,
    [upcoming],
    [next],
    [resources],
    [uncategorized],
    [applications],
    [testAccounts],
    ended,
  ] = await Promise.all([
    database.select({ n: count() }).from(user).where(activeGuild),
    countPendingAccounts(database),
    countWithoutRoster(database),
    database
      .select({ size: rosterMember.size, n: count() })
      .from(rosterMember)
      .innerJoin(user, eq(user.id, rosterMember.userId))
      .where(activeGuild)
      .groupBy(rosterMember.size),
    database
      .select({ n: count() })
      .from(raidEvent)
      .where(and(gte(raidEvent.startsAt, now), eq(raidEvent.status, "scheduled"))),
    database
      .select({
        id: raidEvent.id,
        instanceSlug: raidEvent.instanceSlug,
        startsAt: raidEvent.startsAt,
        needed: sql<number>`${raidEvent.needTank} + ${raidEvent.needHeal} + ${raidEvent.needDps}`,
      })
      .from(raidEvent)
      .where(and(gte(raidEvent.startsAt, now), eq(raidEvent.status, "scheduled")))
      .orderBy(asc(raidEvent.startsAt))
      .limit(1),
    database.select({ n: count() }).from(resource),
    database
      .select({ n: count() })
      .from(resource)
      .where(and(isNotNull(resource.itemId), isNull(resource.itemClass))),
    countPendingApplications(database),
    database.select({ n: count() }).from(user).where(eq(user.isTest, true)),
    countEndedRaids(database, now),
  ]);

  let present = 0;
  if (next) {
    const [row] = await database
      .select({ n: count() })
      .from(signup)
      .where(and(eq(signup.eventId, next.id), eq(signup.status, "present")));
    present = row.n;
  }

  const rosters = Object.fromEntries(ROSTER_SIZES.map((s) => [s, 0])) as Record<RaidSize, number>;
  for (const r of rosterRows) {
    if (r.size in rosters) rosters[r.size as RaidSize] = r.n;
  }

  return {
    members: { active: active.n, pending: pending.n, withoutRoster: withoutRoster.n, rosters },
    raids: {
      upcoming: upcoming.n,
      ended,
      next: next ? { ...next, needed: Number(next.needed), present } : null,
    },
    resources: { total: resources.n, uncategorized: uncategorized.n },
    applications: { pending: applications.n },
    testAccounts: testAccounts.n,
  };
}
