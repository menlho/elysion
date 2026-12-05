#!/bin/sh
# Build Vercel : les migrations ne s'appliquent qu'au déploiement de production,
# jamais depuis une prévisualisation de PR.
set -eu
if [ "${VERCEL_ENV:-}" = "production" ]; then
  echo "Application des migrations de base de données"
  pnpm db:migrate
fi
pnpm build
