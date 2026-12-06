/**
 * Lien court de partage d'un raid : `/r/<code>`.
 * Le code est aléatoire (8 caractères [0-9a-z], ~2,8 × 10¹² possibilités) pour qu'on ne puisse
 * pas deviner les raids en énumérant les adresses.
 */
export const SHARE_CODE_LENGTH = 8;
const ALPHABET = "0123456789abcdefghijklmnopqrstuvwxyz";
// Plus grand multiple de 36 sous 256 : au-delà, l'octet est rejeté pour éviter un biais.
const LIMIT = 252;
const SHARE_CODE_RE = /^[0-9a-z]{8}$/;

type RandomBytes = (size: number) => Uint8Array;
const cryptoBytes: RandomBytes = (size) => crypto.getRandomValues(new Uint8Array(size));

export function generateShareCode(randomBytes: RandomBytes = cryptoBytes): string {
  let code = "";
  while (code.length < SHARE_CODE_LENGTH) {
    for (const byte of randomBytes(SHARE_CODE_LENGTH * 2)) {
      if (byte >= LIMIT) continue;
      code += ALPHABET[byte % ALPHABET.length];
      if (code.length === SHARE_CODE_LENGTH) break;
    }
  }
  return code;
}

export function isShareCode(value: unknown): value is string {
  return typeof value === "string" && SHARE_CODE_RE.test(value);
}

/** Chemin court, sans langue : le proxy redirige vers la langue du visiteur. */
export function sharePath(code: string): string {
  return `/r/${code}`;
}

export function shareUrl(origin: string, code: string): string {
  return new URL(sharePath(code), origin).toString();
}

/** Inscrits = présents + bench (les absents ne comptent pas). */
export function countSignedUp(statuses: readonly string[]): number {
  return statuses.filter((s) => s === "present" || s === "bench").length;
}

/** Description courte affichée dans l'aperçu Discord. */
export function shareDescription(
  parts: { date: string; signedUp: number; size: number | undefined; cancelled: boolean },
  labels: { signedUp: string; cancelled: string; timezone: string },
): string {
  const date = parts.date.charAt(0).toUpperCase() + parts.date.slice(1);
  const signed = labels.signedUp
    .replace("{count}", String(parts.signedUp))
    .replace("{size}", String(parts.size ?? "?"));
  return [parts.cancelled ? labels.cancelled : null, `${date} (${labels.timezone})`, signed]
    .filter(Boolean)
    .join(" · ");
}

/** Même fenêtre que le calendrier : un raid y reste affiché jusqu'à 6 h après son début. */
export const CALENDAR_WINDOW_MS = 6 * 60 * 60 * 1000;

export function isInCalendar(
  raid: { startsAt: Date; status: "scheduled" | "cancelled" },
  now: Date,
): boolean {
  return (
    raid.status === "scheduled" && raid.startsAt.getTime() >= now.getTime() - CALENDAR_WINDOW_MS
  );
}
