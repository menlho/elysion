/**
 * Remplit la base locale avec des comptes et un raid factices, puis affiche
 * un cookie de session par rôle pour naviguer sans Discord.
 *
 *   pnpm db:seed
 *
 * Refuse de tourner en production ou sur une base distante.
 */
import { createDatabase } from "../src/server/db/client";
import { createSessionCookie, SESSION_COOKIE, seedDemoData } from "../tests/support/fixtures";

const url = process.env.DATABASE_URL ?? "";
const secret = process.env.BETTER_AUTH_SECRET ?? "";
const host = (() => {
  try {
    return new URL(url).hostname;
  } catch {
    return "";
  }
})();

if (process.env.NODE_ENV === "production" || !["localhost", "127.0.0.1", "db"].includes(host)) {
  console.error("Refusé : le seed ne s'exécute que sur une base locale, hors production.");
  process.exit(1);
}
if (secret.length < 16) {
  console.error("BETTER_AUTH_SECRET manquant (voir .env.example).");
  process.exit(1);
}

const { db, close } = createDatabase(url);
try {
  const { users } = await seedDemoData(db);
  console.log(`Cookie à créer sur http://localhost:3000 : ${SESSION_COOKIE}=<valeur>\n`);
  for (const u of users) {
    console.log(`${u.role.padEnd(8)} ${await createSessionCookie(db, u.id, secret)}`);
  }
} finally {
  await close();
}
