import { PostgreSqlContainer, type StartedPostgreSqlContainer } from "@testcontainers/postgresql";
import { migrate } from "drizzle-orm/postgres-js/migrator";
import { randomUUID } from "node:crypto";
import { createDatabase, type Database } from "@/server/db/client";
import { rosterMember, user } from "@/server/db/schema";
import type { UserRole } from "@/lib/auth/roles";

export async function startDatabase() {
  const container: StartedPostgreSqlContainer = await new PostgreSqlContainer(
    "postgres:17-alpine",
  ).start();
  const { db, close } = createDatabase(container.getConnectionUri());
  await migrate(db, { migrationsFolder: "./drizzle" });
  return {
    db,
    async stop() {
      await close();
      await container.stop();
    },
  };
}

export async function createUser(db: Database, role: UserRole, name = `user-${role}`) {
  const id = randomUUID();
  await db.insert(user).values({ id, name, email: `${id}@test.invalid`, role });
  return { id, role, name };
}

/** Affecte directement un joueur à des rosters (sans passer par un officier). */
export async function addToRoster(db: Database, userId: string, ...sizes: (10 | 20 | 40)[]) {
  await db
    .insert(rosterMember)
    .values(sizes.map((size) => ({ userId, size })))
    .onConflictDoNothing();
}
