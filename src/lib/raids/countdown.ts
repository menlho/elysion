/** Temps restant avant un raid, découpé pour l'affichage du décompte. */
export type Countdown = { days: number; hours: number; minutes: number; seconds: number };

/** Décompte jusqu'au début ; null une fois le raid commencé. */
export function countdown(startsAt: number, now: number): Countdown | null {
  const left = Math.floor((startsAt - now) / 1000);
  if (left <= 0) return null;
  return {
    days: Math.floor(left / 86_400),
    hours: Math.floor((left % 86_400) / 3600),
    minutes: Math.floor((left % 3600) / 60),
    seconds: left % 60,
  };
}

const pad = (n: number) => String(n).padStart(2, "0");

/** « 2 j 04:12:09 », ou « 04:12:09 » le jour même. */
export function formatCountdown(c: Countdown, dayUnit: string): string {
  const clock = `${pad(c.hours)}:${pad(c.minutes)}:${pad(c.seconds)}`;
  return c.days > 0 ? `${c.days} ${dayUnit} ${clock}` : clock;
}

/** Durée ISO 8601 pour l'attribut `datetime` de `<time>` (ex. `P2DT4H12M9S`). */
export function isoDuration(c: Countdown): string {
  return `P${c.days}DT${c.hours}H${c.minutes}M${c.seconds}S`;
}
