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

export const MODERATION_ACTIONS = ["kick", "ban", "reinstate"] as const;
export type ModerationAction = (typeof MODERATION_ACTIONS)[number];
export type UserStatus = "active" | "kicked" | "banned";

/**
 * Qui peut sanctionner qui :
 * - personne ne se sanctionne soi-même, et aucun admin ne peut être sanctionné ;
 * - un admin peut sanctionner officiers, membres et comptes en attente ;
 * - un officier seulement les membres et les comptes en attente.
 */
export function canModerate(params: {
  actorId: string;
  actorRole: UserRole;
  targetId: string;
  targetRole: UserRole;
}): boolean {
  const { actorId, actorRole, targetId, targetRole } = params;
  if (actorId === targetId || targetRole === "admin") return false;
  if (actorRole === "admin") return true;
  if (actorRole === "officer") return targetRole === "pending" || targetRole === "member";
  return false;
}

/** Actions de modération possibles selon l'état actuel du joueur. */
export function moderationActionsFor(status: UserStatus): ModerationAction[] {
  if (status === "active") return ["kick", "ban"];
  if (status === "kicked") return ["ban", "reinstate"];
  return ["reinstate"];
}
