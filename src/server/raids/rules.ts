import type { CombatRole } from "@/lib/game/classes";

export type SignupStatus = "present" | "bench" | "absent";
export const SIGNUP_STATUSES: readonly SignupStatus[] = ["present", "bench", "absent"];

/** Les inscriptions restent ouvertes jusqu'à l'heure de début du raid. */
export function isSignupOpen(
  event: { startsAt: Date; status: "scheduled" | "cancelled" },
  now: Date,
): boolean {
  return event.status === "scheduled" && now.getTime() < event.startsAt.getTime();
}

/**
 * Un raid est considéré comme terminé 6 h après son heure de début : il reste visible
 * dans le calendrier pendant qu'il se joue, puis passe dans « Raids terminés ».
 */
export const RAID_ENDED_AFTER_MS = 6 * 60 * 60 * 1000;

/** Heure de début en deçà de laquelle un raid est terminé. */
export function endedBefore(now: Date): Date {
  return new Date(now.getTime() - RAID_ENDED_AFTER_MS);
}

export function isRaidEnded(event: { startsAt: Date }, now: Date): boolean {
  return event.startsAt.getTime() < endedBefore(now).getTime();
}

export type RosterEntry = { status: SignupStatus; role: CombatRole };

export type RaidSummary = Record<SignupStatus, number> & {
  presentByRole: Record<CombatRole, number>;
};

export function summarize(entries: readonly RosterEntry[]): RaidSummary {
  const summary: RaidSummary = {
    present: 0,
    bench: 0,
    absent: 0,
    presentByRole: { tank: 0, heal: 0, dps: 0 },
  };
  for (const entry of entries) {
    summary[entry.status] += 1;
    if (entry.status === "present") summary.presentByRole[entry.role] += 1;
  }
  return summary;
}

/** Membres du roster sans aucune inscription pour ce raid. */
export function notSignedUp<T extends { id: string }>(
  members: readonly T[],
  signedUserIds: Iterable<string>,
): T[] {
  const signed = new Set(signedUserIds);
  return members.filter((m) => !signed.has(m.id));
}
