/** Hiérarchie des rôles du site : admin > officier > membre > en attente. */
export const USER_ROLES = ["pending", "member", "officer", "admin"] as const;
export type UserRole = (typeof USER_ROLES)[number];

const RANK: Record<UserRole, number> = { pending: 0, member: 1, officer: 2, admin: 3 };

export function isUserRole(value: unknown): value is UserRole {
  return typeof value === "string" && (USER_ROLES as readonly string[]).includes(value);
}

export function hasRole(role: UserRole | null | undefined, minimum: UserRole): boolean {
  if (!role) return false;
  return RANK[role] >= RANK[minimum];
}

/**
 * Qui peut attribuer quel rôle à qui :
 * - un admin peut tout attribuer, sauf modifier son propre rôle ;
 * - un officier peut seulement faire passer quelqu'un entre « en attente » et « membre » ;
 * - les autres ne peuvent rien attribuer.
 */
export function canAssignRole(params: {
  actorId: string;
  actorRole: UserRole;
  targetId: string;
  targetRole: UserRole;
  newRole: UserRole;
}): boolean {
  const { actorId, actorRole, targetId, targetRole, newRole } = params;
  if (actorId === targetId) return false;
  if (actorRole === "admin") return true;
  if (actorRole === "officer") {
    const lowRoles: UserRole[] = ["pending", "member"];
    return lowRoles.includes(targetRole) && lowRoles.includes(newRole);
  }
  return false;
}
