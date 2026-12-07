/** Durée de conservation des candidatures traitées et du journal d'audit. */
export const RETENTION_MONTHS = 12;

/** Date avant laquelle une donnée soumise à la durée de conservation est purgée. */
export function retentionCutoff(now: Date, months = RETENTION_MONTHS): Date {
  const cutoff = new Date(now);
  cutoff.setUTCMonth(cutoff.getUTCMonth() - months);
  return cutoff;
}
