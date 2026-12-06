#!/usr/bin/env bash
# Sauvegarde complète de la base au format pg_dump « custom » (compressé).
#
#   scripts/db-backup.sh                       base de la stack deploy/ -> backups/
#   scripts/db-backup.sh --from "$DATABASE_URL" n'importe quelle base PostgreSQL
#                                              (Neon, autre hébergeur, base locale…) -> backups/
#   scripts/db-backup.sh -o fichier.dump        chemin de sortie explicite
#
# Garde les KEEP (14 par défaut) dernières sauvegardes de backups/.
set -euo pipefail

ROOT="$(cd "$(dirname "$0")/.." && pwd)"
ENV_FILE="$ROOT/deploy/.env"
PG_IMAGE="${PG_IMAGE:-postgres:17-alpine}"
KEEP="${KEEP:-14}"

FROM=""
OUT=""
while [ $# -gt 0 ]; do
  case "$1" in
    --from) FROM="${2:?URL attendue après --from}"; shift 2 ;;
    -o | --output) OUT="${2:?chemin attendu après -o}"; shift 2 ;;
    -h | --help) sed -n '2,10p' "$0"; exit 0 ;;
    *) echo "Option inconnue : $1" >&2; exit 2 ;;
  esac
done

if [ -z "$OUT" ]; then
  mkdir -p "$ROOT/backups"
  OUT="$ROOT/backups/elysion-$(date -u +%Y%m%d-%H%M%S).dump"
fi
umask 077
tmp="$OUT.partial"
trap 'rm -f "$tmp"' EXIT

if [ -n "$FROM" ]; then
  echo "Export de la base distante"
  docker run --rm -i --network host "$PG_IMAGE" pg_dump --format=custom --no-owner --no-acl "$FROM" > "$tmp"
else
  echo "Export de la base locale"
  docker compose -f "$ROOT/deploy/compose.yml" --env-file "$ENV_FILE" exec -T db \
    pg_dump --format=custom --no-owner --no-acl -U elysion -d elysion > "$tmp"
fi
mv "$tmp" "$OUT"
echo "Sauvegarde écrite : $OUT ($(du -h "$OUT" | cut -f1))"

# Rotation, uniquement dans le dossier par défaut.
if [ "$(dirname "$OUT")" = "$ROOT/backups" ]; then
  ls -1t "$ROOT"/backups/elysion-*.dump 2>/dev/null | tail -n +"$((KEEP + 1))" | xargs -r rm -f
fi
