/**
 * Choisit la base de données selon l'environnement.
 *
 * Sur Vercel, `DATABASE_URL` est gérée par l'intégration Neon et vaut la base de production
 * pour Production comme pour Preview. Une preview (code d'une branche non relue) ne doit
 * jamais l'utiliser : elle lit `PREVIEW_DATABASE_URL` (branche Neon « preview »), et sans
 * elle n'a aucune base plutôt que celle de la production.
 */
type Source = Record<string, string | undefined>;

function clean(value: string | undefined): string | undefined {
  const trimmed = value?.trim();
  return trimmed ? trimmed : undefined;
}

export function resolveDatabaseUrl(source: Source): string | undefined {
  if (source.VERCEL_ENV === "preview") return clean(source.PREVIEW_DATABASE_URL);
  return clean(source.DATABASE_URL);
}
