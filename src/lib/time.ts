/** Fuseau de référence de la guilde (serveurs EU). */
export const GUILD_TIME_ZONE = "Europe/Paris";

function offsetMinutes(date: Date, timeZone: string): number {
  const parts = new Intl.DateTimeFormat("en-US", {
    timeZone,
    hourCycle: "h23",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
  }).formatToParts(date);
  const get = (type: string) => Number(parts.find((p) => p.type === type)?.value);
  const asUtc = Date.UTC(
    get("year"),
    get("month") - 1,
    get("day"),
    get("hour"),
    get("minute"),
    get("second"),
  );
  return (asUtc - date.getTime()) / 60000;
}

/**
 * Convertit une saisie `datetime-local` (heure de Paris) en instant UTC.
 * Renvoie null si la saisie est invalide.
 */
export function parseGuildDateTime(value: string, timeZone = GUILD_TIME_ZONE): Date | null {
  const match = /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})$/.exec(value);
  if (!match) return null;
  const [, y, mo, d, h, mi] = match.map(Number);
  if (mo < 1 || mo > 12 || d < 1 || d > 31 || h > 23 || mi > 59) return null;
  const naiveUtc = Date.UTC(y, mo - 1, d, h, mi);
  // Deux passes pour tomber juste autour des changements d'heure.
  let instant = naiveUtc - offsetMinutes(new Date(naiveUtc), timeZone) * 60000;
  instant = naiveUtc - offsetMinutes(new Date(instant), timeZone) * 60000;
  const result = new Date(instant);
  return Number.isNaN(result.getTime()) ? null : result;
}

/** Valeur `datetime-local` (heure de Paris) pour un instant donné. */
export function toGuildDateTimeInput(date: Date, timeZone = GUILD_TIME_ZONE): string {
  const local = new Date(date.getTime() + offsetMinutes(date, timeZone) * 60000);
  return local.toISOString().slice(0, 16);
}

export function formatRaidDate(date: Date, lang: "fr" | "en"): string {
  return new Intl.DateTimeFormat(lang === "fr" ? "fr-FR" : "en-GB", {
    weekday: "long",
    day: "numeric",
    month: "long",
    hour: "2-digit",
    minute: "2-digit",
    timeZone: GUILD_TIME_ZONE,
  }).format(date);
}

export function formatShortDate(date: Date, lang: "fr" | "en"): string {
  return new Intl.DateTimeFormat(lang === "fr" ? "fr-FR" : "en-GB", {
    day: "numeric",
    month: "long",
    year: "numeric",
    timeZone: GUILD_TIME_ZONE,
  }).format(date);
}
