import { env } from "../config/env";
import { createPostgresClient } from "./postgresAdapter";
import { createSqliteClient } from "./sqliteAdapter";
import { seedDatabaseIfEmpty } from "./seedData";
import { DbClient } from "./types";

let cachedDb: DbClient | null = null;

export async function getDb(): Promise<DbClient> {
  if (cachedDb) return cachedDb;

  if (env.dbMode === "postgres") {
    if (!env.databaseUrl) {
      throw new Error("DB_MODE=postgres requires DATABASE_URL to be set in environment.");
    }
    cachedDb = createPostgresClient(env.databaseUrl);
  } else {
    const { client } = createSqliteClient(env.sqlitePath);
    cachedDb = client;
  }

  await seedDatabaseIfEmpty(cachedDb);
  return cachedDb;
}

export async function createTestDb(): Promise<DbClient> {
  const { client } = createSqliteClient(":memory:");
  await seedDatabaseIfEmpty(client);
  return client;
}

export function resetDbCache(): void {
  cachedDb = null;
}

export type { DbClient };
