import { createHmac } from "node:crypto";

/**
 * Empreinte non réversible d'un identifiant Discord (HMAC-SHA256 avec le secret du site).
 * Un simple hachage ne suffirait pas : les identifiants Discord se devinent par énumération.
 * Changer BETTER_AUTH_SECRET rend les anciennes empreintes inutilisables.
 */
export function discordFingerprint(discordId: string, secret: string): string {
  if (!secret) throw new Error("Secret requis");
  return createHmac("sha256", secret).update(`discord:${discordId}`).digest("hex");
}

/** Fonction d'empreinte liée à un secret, telle que l'attendent les dépôts. */
export type Fingerprint = (discordId: string) => string;

export function fingerprintWith(secret: string): Fingerprint {
  return (discordId) => discordFingerprint(discordId, secret);
}
