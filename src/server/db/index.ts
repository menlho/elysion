import "server-only";
import { drizzle } from "drizzle-orm/postgres-js";
import postgres from "postgres";
import { serverEnv } from "@/env";
import type { Database } from "./client";
import * as schema from "./schema";

export type { Database } from "./client";
export { createDatabase } from "./client";

let database: Database | undefined;

/** Connexion paresseuse : rien n'est ouvert pendant le build. */
export function db(): Database {
  if (!database) {
    const client = postgres(serverEnv().DATABASE_URL, { max: 10, prepare: false });
    database = drizzle(client, { schema });
  }
  return database;
}
