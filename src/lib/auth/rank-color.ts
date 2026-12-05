import type { UserRole } from "@/lib/auth/roles";

/** Couleur du rang, comme les qualités d'objet : membre commun, officier épique, admin légendaire. */
const RANK_TEXT: Record<UserRole, string> = {
  pending: "text-muted",
  member: "text-[#1eff00]",
  officer: "text-[#c27cf5]",
  admin: "text-[#ff8000]",
};

export function rankClass(role: UserRole): string {
  return RANK_TEXT[role];
}
