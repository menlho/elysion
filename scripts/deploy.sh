#!/usr/bin/env bash
# Déploie ou met à jour Elysion sur un serveur avec Docker (voir deploy/README.md).
#
#   scripts/deploy.sh           télécharge l'image publiée puis (re)lance la stack
#   scripts/deploy.sh --build   construit l'image sur le serveur au lieu de la télécharger
#
# Idempotent : relancer le script applique la dernière version et les migrations.
set -euo pipefail

ROOT="$(cd "$(dirname "$0")/.." && pwd)"
ENV_FILE="$ROOT/deploy/.env"
compose() { docker compose -f "$ROOT/deploy/compose.yml" --env-file "$ENV_FILE" "$@"; }

BUILD=0
for arg in "$@"; do
  case "$arg" in
    --build) BUILD=1 ;;
    -h | --help) sed -n '2,7p' "$0"; exit 0 ;;
    *) echo "Option inconnue : $arg" >&2; exit 2 ;;
  esac
done

command -v docker >/dev/null || { echo "Docker est requis : https://docs.docker.com/engine/install/" >&2; exit 1; }
docker compose version >/dev/null 2>&1 || { echo "Le plugin « docker compose » est requis." >&2; exit 1; }

# Premier lancement : crée deploy/.env avec des secrets générés, puis s'arrête.
if [ ! -f "$ENV_FILE" ]; then
  umask 077
  sed -e "s|^POSTGRES_PASSWORD=.*|POSTGRES_PASSWORD=$(openssl rand -hex 24)|" \
      -e "s|^BETTER_AUTH_SECRET=.*|BETTER_AUTH_SECRET=$(openssl rand -base64 32)|" \
      "$ROOT/deploy/.env.example" > "$ENV_FILE"
  echo "deploy/.env créé avec un mot de passe de base et un secret de session générés."
  echo "Renseigne SITE_DOMAIN et les clés Discord / Battle.net, puis relance ce script."
  echo "(En migration, recopie plutôt BETTER_AUTH_SECRET de l'ancien hébergeur.)"
  exit 1
fi

get() { grep -E "^$1=" "$ENV_FILE" | tail -n1 | cut -d= -f2- || true; }
missing=()
for key in SITE_DOMAIN POSTGRES_PASSWORD BETTER_AUTH_SECRET; do
  [ -n "$(get "$key")" ] || missing+=("$key")
done
if [ "${#missing[@]}" -gt 0 ]; then
  echo "Valeurs manquantes dans deploy/.env : ${missing[*]}" >&2
  exit 1
fi
if [ "$(get BETTER_AUTH_SECRET | tr -d '\n' | wc -c)" -lt 32 ]; then
  echo "BETTER_AUTH_SECRET doit faire au moins 32 caractères." >&2
  exit 1
fi

if [ "$BUILD" -eq 1 ]; then
  echo "Construction des images sur ce serveur"
  compose build migrate app
else
  echo "Téléchargement des images publiées"
  if ! compose pull migrate app; then
    echo "Échec du téléchargement. Image privée ? Lance « docker login ghcr.io »" >&2
    echo "(voir deploy/README.md) ou relance avec --build." >&2
    exit 1
  fi
fi
compose pull --quiet db caddy

echo "Démarrage : base, migrations, site, HTTPS"
compose up -d --wait --remove-orphans

domain="$(get SITE_DOMAIN)"
echo "Elysion est en ligne : https://$domain"
docker image prune -f >/dev/null || true
