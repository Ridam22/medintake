import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { assertPostgresSchema } from "../db";
import { DbClient } from "../db/types";

describe("PostgreSQL startup schema validation", () => {
  it("fails with migration guidance when required tables are missing", async () => {
    const db: DbClient = {
      mode: "postgres",
      query: async <T>(): Promise<T[]> => [],
      queryOne: async <T>(): Promise<T | null> => null,
      execute: async () => ({ changes: 0 }),
      transaction: async () => {
        throw new Error("Transactions are not used by this test.");
      },
    };

    await assert.rejects(
      assertPostgresSchema(db),
      /PostgreSQL schema is incomplete.*001_render_schema\.sql/
    );
  });
});
