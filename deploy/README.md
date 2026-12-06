# Héberger Elysion hors de Vercel

Tout le site tient dans quatre conteneurs Docker, lancés par un seul script :

| Service   | Rôle                                                                 |
| --------- | -------------------------------------------------------------------- |
| `db`      | PostgreSQL 17, données dans un volume Docker, aucun port ouvert      |
| `migrate` | Applique les migrations Drizzle à chaque déploiement, puis s'arrête  |
| `app`     | Le site Next.js (image non root, sonde `/api/health`)                |
| `caddy`   | HTTPS automatique (Let's Encrypt), redirection HTTP vers HTTPS, gzip |

Les images sont publiées sur `ghcr.io/menlho/elysion` par GitHub Actions à chaque
fusion sur `main` (workflow « Image Docker »). Le serveur n'a donc rien à compiler.

## Prérequis

- Un serveur Linux (VPS) avec 1 Go de RAM minimum, 2 Go si l'on construit l'image sur place.
- Un nom de domaine dont l'enregistrement DNS A (et AAAA si IPv6) pointe vers ce serveur.
- Ports 80 et 443 ouverts.
- Docker et son plugin compose : `curl -fsSL https://get.docker.com | sh`.

## Installation

```bash
git clone https://github.com/menlho/elysion.git && cd elysion
scripts/deploy.sh      # 1er lancement : crée deploy/.env avec des secrets générés
nano deploy/.env       # SITE_DOMAIN, clés Discord et Battle.net, ADMIN_DISCORD_IDS
scripts/deploy.sh      # télécharge les images et démarre tout
```

Le dépôt étant privé, l'image l'est aussi. Une fois sur le serveur :
`docker login ghcr.io -u menlho` avec comme mot de passe un jeton GitHub
(Settings > Developer settings > Personal access tokens) limité à `read:packages`.
Sans jeton, `scripts/deploy.sh --build` construit l'image sur le serveur.

Déclarer les redirections OAuth avec le nouveau domaine :

- Discord (Developer Portal > OAuth2) : `https://<SITE_DOMAIN>/api/auth/callback/discord`
- Battle.net (develop.battle.net) : `https://<SITE_DOMAIN>/api/auth/callback/battlenet`

## Migrer depuis Vercel et Neon

Compter environ une heure, dont quelques minutes d'interruption.

1. **La veille** : baisser le TTL DNS du domaine à 5 minutes pour que la bascule soit rapide.
2. **Préparer le serveur** comme ci-dessus, mais recopier dans `deploy/.env` le
   `BETTER_AUTH_SECRET` de Vercel (Settings > Environment Variables) : les membres restent connectés.
   Mettre provisoirement un autre domaine (ex. `beta.example.eu`) dans `SITE_DOMAIN` pour tester.
3. **Exporter la base Neon** depuis le serveur, avec l'URL _directe_ (sans `-pooler`),
   visible dans Vercel (Storage) ou la console Neon :
   ```bash
   scripts/db-backup.sh --from 'postgresql://…neon.tech/neondb?sslmode=require'
   ```
4. **Importer** : `scripts/db-restore.sh backups/elysion-<date>.dump`.
   Les migrations manquantes éventuelles s'appliquent ensuite toutes seules.
5. **Vérifier** sur le domaine de test : connexion Discord, calendrier, membres.
6. **Basculer** à une heure creuse : refaire les étapes 3 et 4 pour récupérer les
   dernières inscriptions, mettre le vrai domaine dans `SITE_DOMAIN`, pointer le DNS
   vers le serveur, relancer `scripts/deploy.sh`, mettre à jour les redirections OAuth.
7. **Après quelques jours** sans souci : supprimer le projet Vercel et la base Neon.

Si Neon tourne sur une version de PostgreSQL plus récente que 17 (`select version();`),
passer `PG_IMAGE=postgres:<version>-alpine` à `db-backup.sh` et la même version dans
`deploy/compose.yml`.

## Mettre à jour

```bash
git pull && scripts/deploy.sh
```

Revenir à une version précise : `ELYSION_TAG=sha-<7 premiers caractères du commit>`
dans `deploy/.env`, puis `scripts/deploy.sh`.

## Sauvegardes

`scripts/db-backup.sh` écrit `backups/elysion-<date>.dump` et garde les 14 dernières.
Sauvegarde quotidienne à 5 h (`crontab -e`) :

```cron
0 5 * * * cd /chemin/vers/elysion && scripts/db-backup.sh >> backups/cron.log 2>&1
```

Une sauvegarde qui reste sur le même serveur ne protège pas d'une panne de celui-ci :
copier régulièrement `backups/` ailleurs (`rsync`, stockage objet, autre machine).

`scripts/db-restore.sh <fichier.dump>` remplace la base par une sauvegarde, après en
avoir fait une copie de sécurité.

## Déménager vers un autre serveur

```bash
# ancien serveur
scripts/db-backup.sh -o elysion.dump
scp elysion.dump deploy/.env nouveau-serveur:
# nouveau serveur, dans le dépôt cloné
mv ~/.env deploy/.env && scripts/deploy.sh && scripts/db-restore.sh ~/elysion.dump
```

Puis pointer le DNS vers le nouveau serveur ; Caddy y obtient un nouveau certificat.

## Commandes utiles

```bash
alias elysion='docker compose -f deploy/compose.yml --env-file deploy/.env'
elysion ps              # état des services
elysion logs -f app     # journaux du site
elysion restart app     # redémarrer le site
elysion down            # tout arrêter (les données restent dans les volumes)
```
