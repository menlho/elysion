# Elysion

Site de la guilde **Elysion** — World of Warcraft: Forever, serveur PvP EU.
Calendrier de raid, recrutement, espace membre (Discord + Battle.net) et administration du roster.

## Démarrer en local

Prérequis : Docker.

```bash
docker compose up --build
```

Le site est sur http://localhost:3000 (redirige vers `/fr` ou `/en`).

Pour naviguer connecté sans Discord, en local uniquement :

```bash
docker compose up -d db
DATABASE_URL=postgres://elysion:elysion@localhost:5432/elysion BETTER_AUTH_SECRET=<même valeur que le serveur> pnpm db:seed
```

Le script affiche un cookie `better-auth.session_token` par rôle (admin, officier, membre, en attente) à créer dans le navigateur. Il refuse de tourner sur une base distante ou en production.

### Développement

Prérequis : Node 22, pnpm 10, Docker.

```bash
cp .env.example .env.local
docker compose up -d db
pnpm install
pnpm db:migrate
pnpm dev
```

## Configuration

Toutes les variables sont décrites dans `.env.example`. En production (Vercel) :

| Variable                                          | Rôle                                                                 |
| ------------------------------------------------- | -------------------------------------------------------------------- |
| `DATABASE_URL`                                    | Base PostgreSQL (fournie par l'intégration Neon)                     |
| `PREVIEW_DATABASE_URL`                            | Previews uniquement : branche Neon « preview » (jamais la prod)      |
| `BETTER_AUTH_SECRET`                              | Secret de session, 32 caractères minimum (`openssl rand -base64 32`) |
| `BETTER_AUTH_URL`                                 | URL publique du site                                                 |
| `DISCORD_CLIENT_ID` / `DISCORD_CLIENT_SECRET`     | Connexion Discord                                                    |
| `BATTLENET_CLIENT_ID` / `BATTLENET_CLIENT_SECRET` | Liaison Battle.net (scope `wow.profile`)                             |
| `ADMIN_DISCORD_IDS`                               | Identifiants Discord promus admin à leur première connexion          |

Redirections OAuth à déclarer : `<BETTER_AUTH_URL>/api/auth/callback/discord` et `<BETTER_AUTH_URL>/api/auth/callback/battlenet`.

## Hébergement hors de Vercel

Le site se déploie sur n'importe quel serveur avec Docker (base PostgreSQL, HTTPS automatique,
sauvegardes) : `scripts/deploy.sh`. Guide complet, migration depuis Vercel et Neon comprise :
[`deploy/README.md`](deploy/README.md).

## Sauvegardes

La base de production est exportée, vérifiée et chiffrée chaque nuit par GitHub Actions,
puis gardée 30 jours ; la restauration intégrée de Neon couvre les 6 dernières heures.
Mise en place (deux secrets) et restauration :
[`deploy/README.md`](deploy/README.md#sauvegardes-nocturnes-github-actions).

## Rôles

| Rôle       | Droits                                                                                    |
| ---------- | ----------------------------------------------------------------------------------------- |
| En attente | Compte créé à la première connexion Discord ; relie Battle.net et choisit ses personnages |
| Membre     | S'inscrit aux raids (présent, bench, absent) jusqu'à l'heure de début                     |
| Officier   | Crée, modifie et annule les raids ; valide les comptes en attente                         |
| Admin      | Tout, dont nommer officiers et admins (jamais son propre rôle)                            |

Toute action d'officier ou d'admin est inscrite dans `audit_log`.

## Qualité et tests

```bash
pnpm lint && pnpm typecheck
pnpm test:coverage   # unitaires + composants
pnpm test:int        # intégration sur un vrai PostgreSQL (Testcontainers)
pnpm build && pnpm test:e2e   # Playwright : parcours par rôle, accessibilité, en-têtes de sécurité
                              # (DATABASE_URL locale et BETTER_AUTH_SECRET requis)
```

La CI GitHub Actions lance tout cela sur chaque PR, plus l'audit des dépendances, la recherche de secrets, CodeQL et la construction de l'image Docker.

## Sécurité

- CSP stricte avec nonce par requête, sans `unsafe-inline` (`src/lib/security/csp.ts`).
- En-têtes de durcissement : HSTS, `X-Frame-Options`, `Referrer-Policy`, `Permissions-Policy`.
- Polices auto-hébergées, aucune ressource tierce hors Wowhead.
- Image Docker exécutée en utilisateur non root.

Site de fans non officiel. World of Warcraft est une marque de Blizzard Entertainment.
