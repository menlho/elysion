import { mkdir, writeFile } from "node:fs/promises";
import { sql } from "drizzle-orm";
import { migrate } from "drizzle-orm/postgres-js/migrator";
import { createDatabase } from "../../src/server/db/client";
import { createSessionCookie, SESSION_COOKIE, seedDemoData } from "../support/fixtures";

export const AUTH_DIR = "tests/e2e/.auth";

/** Prépare une base propre, des comptes factices et un état de session par rôle. */
export default async function globalSetup() {
  const url = process.env.DATABASE_URL;
  const secret = process.env.BETTER_AUTH_SECRET;
  if (!url || !secret) throw new Error("DATABASE_URL et BETTER_AUTH_SECRET sont requis pour l'e2e");
  const host = new URL(url).hostname;
  if (!["localhost", "127.0.0.1"].includes(host)) throw new Error("L'e2e refuse une base distante");

  const { db, close } = createDatabase(url);
  try {
    await migrate(db, { migrationsFolder: "./drizzle" });
    await db.execute(
      sql`truncate table resource, application, signup, raid_event, character, roster_member, profession, session, audit_log cascade`,
    );
    await db.execute(sql`delete from "user" where is_test`);
    const { users } = await seedDemoData(db);
    await mkdir(AUTH_DIR, { recursive: true });
    const base = new URL(
      process.env.E2E_BASE_URL ?? `http://localhost:${process.env.E2E_PORT ?? 3100}`,
    );
    for (const u of users) {
      const value = await createSessionCookie(db, u.id, secret);
      const state = {
        cookies: [
          {
            name: SESSION_COOKIE,
            value,
            domain: base.hostname,
            path: "/",
            expires: -1,
            httpOnly: true,
            secure: false,
            sameSite: "Lax",
          },
        ],
        origins: [],
      };
      await writeFile(`${AUTH_DIR}/${u.id.replace(/^seed-/, "")}.json`, JSON.stringify(state));
    }
  } finally {
    await close();
  }
}
