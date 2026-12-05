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
 * Compte protégé : compte admin protégé, désigné par son identifiant Discord
 * (variable d'environnement), jamais par une donnée modifiable depuis le site.
 */
type OwnerFlags = {
  /** L'auteur de l'action est compte protégé. */
  actorIsOwner?: boolean;
  /** La cible est compte protégé : intouchable. */
  targetIsOwner?: boolean;
};

/**
 * Qui peut attribuer quel rôle à qui :
 * - personne ne modifie son propre rôle ni celui d'un compte protégé ;
 * - seul un compte protégé nomme ou retire un admin ;
 * - un admin attribue les autres rôles ;
 * - un officier peut seulement faire passer quelqu'un entre « en attente » et « membre » ;
 * - les autres ne peuvent rien attribuer.
 */
export function canAssignRole(
  params: {
    actorId: string;
    actorRole: UserRole;
    targetId: string;
    targetRole: UserRole;
    newRole: UserRole;
  } & OwnerFlags,
): boolean {
  const { actorId, actorRole, targetId, targetRole, newRole } = params;
  if (actorId === targetId || params.targetIsOwner) return false;
  if (actorRole === "admin") {
    const touchesAdmin = targetRole === "admin" || newRole === "admin";
    return !touchesAdmin || Boolean(params.actorIsOwner);
  }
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
 * - personne ne se sanctionne soi-même, et aucun admin (a fortiori compte protégé)
 *   ne peut être sanctionné ;
 * - un admin peut sanctionner officiers, membres et comptes en attente ;
 * - un officier seulement les membres et les comptes en attente.
 */
export function canModerate(
  params: {
    actorId: string;
    actorRole: UserRole;
    targetId: string;
    targetRole: UserRole;
  } & Pick<OwnerFlags, "targetIsOwner">,
): boolean {
  const { actorId, actorRole, targetId, targetRole } = params;
  if (actorId === targetId || targetRole === "admin" || params.targetIsOwner) return false;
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
