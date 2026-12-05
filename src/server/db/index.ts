import "server-only";
import { drizzle, type PostgresJsDatabase } from "drizzle-orm/postgres-js";
import postgres from "postgres";
import { serverEnv } from "@/env";
import * as schema from "./schema";

export type Database = PostgresJsDatabase<typeof schema>;

let client: ReturnType<typeof postgres> | undefined;
let database: Database | undefined;

/** Connexion paresseuse : rien n'est ouvert pendant le build. */
export function db(): Database {
  if (!database) {
    client = postgres(serverEnv().DATABASE_URL, { max: 10, prepare: false });
    database = drizzle(client, { schema });
  }
  return database;
}

export function createDatabase(url: string): {
  db: Database;
  close: () => Promise<void>;
} {
  const sql = postgres(url, { max: 2, prepare: false });
  return { db: drizzle(sql, { schema }), close: () => sql.end() };
}
