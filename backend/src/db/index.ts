import { env } from "../config/env";
import { createPostgresClient } from "./postgresAdapter";
import { createSqliteClient } from "./sqliteAdapter";
import { seedDatabaseIfEmpty } from "./seedData";
import { DbClient } from "./types";

let cachedDb: DbClient | null = null;

const REQUIRED_POSTGRES_TABLES = [
  "users",
  "departments",
  "doctors",
  "patients",
  "appointments",
  "intake_forms",
  "medical_histories",
  "medications",
  "allergies",
  "triage_rules",
  "triage_flags",
  "patient_briefs",
  "consents",
  "audit_logs",
  "questionnaire_configs",
];

export async function assertPostgresSchema(db: DbClient): Promise<void> {
  const rows = await db.query<{ table_name: string }>(
    `SELECT table_name
     FROM information_schema.tables
     WHERE table_schema = 'public' AND table_name = ANY($1::text[])`,
    [REQUIRED_POSTGRES_TABLES]
  );
  const presentTables = new Set(rows.map((row) => row.table_name));
  const missingTables = REQUIRED_POSTGRES_TABLES.filter(
    (table) => !presentTables.has(table)
  );

  if (missingTables.length > 0) {
    throw new Error(
      `PostgreSQL schema is incomplete (missing tables: ${missingTables.join(", ")}). ` +
        "Apply backend/migrations/001_render_schema.sql before starting the backend."
    );
  }
}

export async function getDb(): Promise<DbClient> {
  if (cachedDb) return cachedDb;

  if (env.dbMode === "postgres") {
    if (!env.databaseUrl) {
      throw new Error("DB_MODE=postgres requires DATABASE_URL to be set in environment.");
    }
    const client = createPostgresClient(env.databaseUrl);
    await assertPostgresSchema(client);
    if (env.nodeEnv !== "production") {
      await seedDatabaseIfEmpty(client);
    }
    cachedDb = client;
  } else {
    const { client } = createSqliteClient(env.sqlitePath);
    cachedDb = client;
    await seedDatabaseIfEmpty(cachedDb);
  }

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
