/** Erreur métier dont le code est traduit pour l'utilisateur. */
export type DomainErrorCode =
  | "forbidden"
  | "not_found"
  | "signup_closed"
  | "character_not_owned"
  | "invalid_role"
  | "invalid_input"
  | "battlenet_unavailable"
  | "already_member"
  | "application_exists"
  | "application_reviewed"
  | "not_active"
  | "no_character"
  | "not_in_roster"
  | "raid_not_ended"
  | "raid_not_cancelled"
  | "not_banned"
  | "invalid_import"
  | "import_size_mismatch"
  | "group_full"
  | "duplicate_player";

export class DomainError extends Error {
  constructor(readonly code: DomainErrorCode) {
    super(code);
    this.name = "DomainError";
  }
}
