# Elysion — consignes du dépôt

Site de la guilde Elysion (World of Warcraft: Forever, serveur PvP EU).
Lire aussi `AGENTS.md` (règles Next.js 16 : consulter `node_modules/next/dist/docs/` avant d'écrire du code Next).

## Stack

Next.js 16 (App Router) · TypeScript strict · Tailwind CSS 4 · PostgreSQL 17 + Drizzle ORM · Zod · Vitest · Playwright · Docker Compose.

## Règles non négociables

- **Sécurité** : toute action serveur valide ses entrées avec Zod et vérifie le rôle côté serveur. Jamais de confiance dans le client.
- **CSP stricte** : pas de `style={...}` inline, pas de script inline sans nonce, pas de nouvelle origine externe sans mise à jour de `src/lib/security/csp.ts` et de ses tests.
- **Tests obligatoires** : chaque fonctionnalité arrive avec ses tests unitaires, d'intégration si elle touche la base, et e2e si elle touche un parcours utilisateur. Couverture unitaire ≥ 80 %.
- **Audit** : toute action d'officier ou d'admin écrit dans `audit_log`.
- **Rôles** : `pending` < `member` < `officer` < `admin` (`src/lib/auth/roles.ts`). Un utilisateur ne choisit jamais son rôle ; seul un admin nomme officiers et admins. Toujours relire le rôle en base (`getCurrentUser`), jamais depuis la session seule.
- **Logique métier** dans `src/server/**/repository.ts` (testée sur un vrai PostgreSQL) ; les actions serveur ne font que valider, autoriser et appeler.
- **Secrets** : uniquement en variables d'environnement, jamais commités. `.env.example` documente les clés.
- **i18n** : tout texte visible passe par `src/dictionaries/{fr,en}.json` ; les deux fichiers ont les mêmes clés (testé).
- **Design** : sombre, carré (rayon 0), traits d'1 px, tokens de `globals.css`. Pas de dégradés.
- **Contenu** : ne pas mentionner d'obligation pour les membres concernant les ressources ; ne pas parler de Warcraft Logs.
- **Import de raid depuis l'addon** : la chaîne `ELY1:` suit la norme `docs/norme-import-raid.md`, qui fait foi pour le site et l'addon. Toute modification du décodeur respecte cette norme ; une évolution du format passe par une nouvelle version (`ELY2`) décidée avec l'addon, et le site continue de lire `ELY1`.

## Commandes

| Commande                           | Rôle                                                                            |
| ---------------------------------- | ------------------------------------------------------------------------------- |
| `docker compose up --build`        | Stack complète locale (app + PostgreSQL + migrations) sur http://localhost:3000 |
| `pnpm dev`                         | Serveur de développement (base : `docker compose up db`)                        |
| `pnpm lint && pnpm typecheck`      | Qualité                                                                         |
| `pnpm test` / `pnpm test:coverage` | Tests unitaires                                                                 |
| `pnpm test:int`                    | Tests d'intégration (Docker requis)                                             |
| `pnpm build && pnpm test:e2e`      | Tests Playwright desktop + mobile                                               |
| `pnpm db:generate`                 | Générer une migration après modification de `schema.ts`                         |

## Git

Branches `type/sujet` (`feat/calendrier`, `fix/csp`). Une PR par jalon, CI verte obligatoire, jamais de push direct sur `main`.
