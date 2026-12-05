import { hasRole, type UserRole } from "@/lib/auth/roles";
import type { Database } from "@/server/db";
import {
  countPendingAccounts,
  countPendingApplications,
  countWithoutRoster,
} from "@/server/admin/overview";

export type NotificationKind = "applications" | "accounts" | "rosters";

export type HeaderNotification = {
  kind: NotificationKind;
  count: number;
  /** Page de gestion concernée, sans la langue. */
  path: string;
};

/**
 * Notifications de la cloche : nouvelles candidatures et affectations en attente
 * (comptes à valider, membres sans roster). Réservées aux officiers et admins ;
 * seules les entrées non nulles sont renvoyées.
 */
export async function getNotifications(
  database: Database,
  role: UserRole | null | undefined,
): Promise<HeaderNotification[]> {
  if (!hasRole(role, "officer")) return [];
  const [[applications], [accounts], [rosters]] = await Promise.all([
    countPendingApplications(database),
    countPendingAccounts(database),
    countWithoutRoster(database),
  ]);
  const all: HeaderNotification[] = [
    { kind: "applications", count: applications.n, path: "/admin/candidatures" },
    { kind: "accounts", count: accounts.n, path: "/admin/membres" },
    { kind: "rosters", count: rosters.n, path: "/admin/membres" },
  ];
  return all.filter((n) => n.count > 0);
}
