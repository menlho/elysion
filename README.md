# Elysion

Site de la guilde **Elysion** — World of Warcraft: Forever, serveur PvP EU.
Calendrier de raid, recrutement, espace membre (Discord + Battle.net) et administration du roster.

## Démarrer en local

Prérequis : Docker.

```bash
docker compose up --build
```

Le site est sur http://localhost:3000 (redirige vers `/fr` ou `/en`).

### Développement

Prérequis : Node 22, pnpm 10, Docker.

```bash
cp .env.example .env.local
docker compose up -d db
pnpm install
pnpm db:migrate
pnpm dev
```

## Qualité et tests

```bash
pnpm lint && pnpm typecheck
pnpm test:coverage   # unitaires + composants
pnpm test:int        # intégration sur un vrai PostgreSQL (Testcontainers)
pnpm build && pnpm test:e2e   # Playwright desktop + mobile, accessibilité, en-têtes de sécurité
```

La CI GitHub Actions lance tout cela sur chaque PR, plus l'audit des dépendances, la recherche de secrets, CodeQL et la construction de l'image Docker.

## Sécurité

- CSP stricte avec nonce par requête, sans `unsafe-inline` (`src/lib/security/csp.ts`).
- En-têtes de durcissement : HSTS, `X-Frame-Options`, `Referrer-Policy`, `Permissions-Policy`.
- Polices auto-hébergées, aucune ressource tierce hors Wowhead.
- Image Docker exécutée en utilisateur non root.

Site de fans non officiel. World of Warcraft est une marque de Blizzard Entertainment.
