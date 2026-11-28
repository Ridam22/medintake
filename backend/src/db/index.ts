import { env } from "../config/env";
import { createMemoryClient } from "./memoryAdapter";
import { createMongoClient } from "./mongodbAdapter";
import { seedDatabaseIfEmpty } from "./seedData";
import type { DbClient } from "./types";

let cachedDb: DbClient | null = null;
let closeCachedDb: (() => Promise<void>) | null = null;

export async function getDb(): Promise<DbClient> {
  if (cachedDb) return cachedDb;

  const { client, close } = await createMongoClient(
    env.mongodbUri,
    env.mongodbDatabase
  );
  try {
    if (env.nodeEnv !== "production") {
      await seedDatabaseIfEmpty(client);
    }
    cachedDb = client;
    closeCachedDb = close;
    return client;
  } catch (error) {
    await close();
    throw error;
  }
}

export async function createTestDb(): Promise<DbClient> {
  const client = createMemoryClient();
  await seedDatabaseIfEmpty(client);
  return client;
}

export async function closeDb(): Promise<void> {
  const close = closeCachedDb;
  cachedDb = null;
  closeCachedDb = null;
  await close?.();
}

export async function resetDbCache(): Promise<void> {
  await closeDb();
}

export type { DbClient };
