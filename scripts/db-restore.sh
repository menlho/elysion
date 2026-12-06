#!/usr/bin/env bash
# Remplace la base de la stack deploy/ par une sauvegarde (scripts/db-backup.sh).
#
#   scripts/db-restore.sh backups/elysion-20261206-060000.dump [--yes]
#
# Étapes : sauvegarde de sécurité de la base actuelle, arrêt du site, base recréée
# vide, import, migrations (si la sauvegarde est plus ancienne que le code), redémarrage.
set -euo pipefail

ROOT="$(cd "$(dirname "$0")/.." && pwd)"
ENV_FILE="$ROOT/deploy/.env"
compose() { docker compose -f "$ROOT/deploy/compose.yml" --env-file "$ENV_FILE" "$@"; }

FILE=""
YES=0
for arg in "$@"; do
  case "$arg" in
    --yes | -y) YES=1 ;;
    -h | --help) sed -n '2,7p' "$0"; exit 0 ;;
    *) FILE="$arg" ;;
  esac
done
[ -n "$FILE" ] && [ -f "$FILE" ] || { echo "Usage : $0 <fichier.dump> [--yes]" >&2; exit 2; }

if [ "$YES" -ne 1 ]; then
  read -r -p "La base actuelle sera remplacée par $FILE. Continuer ? [o/N] " answer
  case "$answer" in o | O | oui | y | yes) ;; *) echo "Annulé."; exit 1 ;; esac
fi

compose up -d --wait db
if [ -n "$(compose exec -T db psql -U elysion -d elysion -Atc \
  "select 1 from information_schema.tables where table_schema='public' limit 1")" ]; then
  echo "Sauvegarde de sécurité de la base actuelle"
  "$ROOT/scripts/db-backup.sh"
fi

echo "Arrêt du site"
compose stop caddy app

echo "Recréation de la base"
compose exec -T db psql -U elysion -d postgres -v ON_ERROR_STOP=1 \
  -c "drop database if exists elysion with (force)" \
  -c "create database elysion owner elysion"

echo "Import de $FILE"
if ! compose exec -T db pg_restore --no-owner --no-acl --single-transaction \
  --exit-on-error -U elysion -d elysion < "$FILE"; then
  echo "Échec de l'import : la base est vide et le site arrêté." >&2
  echo "Restaure la sauvegarde de sécurité la plus récente de backups/ avec ce même script." >&2
  exit 1
fi

echo "Migrations et redémarrage"
compose up -d --wait --remove-orphans
echo "Restauration terminée."
