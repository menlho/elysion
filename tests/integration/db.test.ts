import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { PostgreSqlContainer, type StartedPostgreSqlContainer } from "@testcontainers/postgresql";
import { migrate } from "drizzle-orm/postgres-js/migrator";
import { desc, eq } from "drizzle-orm";
import { createDatabase, type Database } from "@/server/db";
import { auditLog } from "@/server/db/schema";

let container: StartedPostgreSqlContainer;
let database: Database;
let close: () => Promise<void>;

beforeAll(async () => {
  container = await new PostgreSqlContainer("postgres:17-alpine").start();
  ({ db: database, close } = createDatabase(container.getConnectionUri()));
  await migrate(database, { migrationsFolder: "./drizzle" });
});

afterAll(async () => {
  await close?.();
  await container?.stop();
});

describe("base de données", () => {
  it("applique les migrations sur un PostgreSQL vierge", async () => {
    const rows = await database.select().from(auditLog);
    expect(rows).toEqual([]);
  });

  it("enregistre une entrée d'audit avec un identifiant et une date", async () => {
    const [row] = await database
      .insert(auditLog)
      .values({
        actorId: "u1",
        action: "raid.create",
        after: { raid: "onyxias-lair" },
      })
      .returning();
    expect(row.id).toMatch(/^[0-9a-f-]{36}$/);
    expect(row.createdAt).toBeInstanceOf(Date);

    const [latest] = await database
      .select()
      .from(auditLog)
      .where(eq(auditLog.actorId, "u1"))
      .orderBy(desc(auditLog.createdAt));
    expect(latest.after).toEqual({ raid: "onyxias-lair" });
  });

  it("est idempotent : relancer les migrations ne casse rien", async () => {
    await expect(migrate(database, { migrationsFolder: "./drizzle" })).resolves.toBeUndefined();
  });
});
