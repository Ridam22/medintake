import { createInterface } from "node:readline/promises";
import path from "node:path";
import dotenv from "dotenv";
import { Pool } from "pg";
import { z } from "zod";
import { hashPassword } from "../utils/crypto";

dotenv.config({ path: path.resolve(process.cwd(), ".env") });

const REQUIRED_TABLES = [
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

export async function assertNoAdministrator(
  administratorExists: () => Promise<boolean>
): Promise<void> {
  if (await administratorExists()) {
    throw new Error("An administrator already exists; initial bootstrap is one-time.");
  }
}

async function promptLine(prompt: string): Promise<string> {
  const readline = createInterface({ input: process.stdin, output: process.stdout });
  try {
    return await readline.question(prompt);
  } finally {
    readline.close();
  }
}

function promptSecret(prompt: string): Promise<string> {
  const input = process.stdin;
  if (!input.isTTY) {
    throw new Error("The bootstrap CLI must be run from an interactive terminal.");
  }

  return new Promise((resolve, reject) => {
    let value = "";
    const cleanup = () => {
      input.off("data", onData);
      input.setRawMode(false);
      input.pause();
      process.stderr.write("\n");
    };
    const onData = (chunk: Buffer) => {
      for (const character of chunk.toString()) {
        if (character === "\r" || character === "\n") {
          cleanup();
          resolve(value);
          return;
        }
        if (character === "\u0003") {
          cleanup();
          reject(new Error("Bootstrap cancelled."));
          return;
        }
        if (character === "\u007f" || character === "\b") {
          value = Array.from(value).slice(0, -1).join("");
        } else if (character >= " ") {
          value += character;
        }
      }
    };

    process.stderr.write(prompt);
    input.setRawMode(true);
    input.resume();
    input.on("data", onData);
  });
}

async function bootstrapAdmin(): Promise<void> {
  const databaseUrl = process.env.DATABASE_URL?.trim();
  if (!databaseUrl) {
    throw new Error("DATABASE_URL must be set to the target PostgreSQL database.");
  }

  const pool = new Pool({ connectionString: databaseUrl });
  try {
    const client = await pool.connect();
    try {
      const schemaResult = await client.query<{ table_name: string }>(
        `SELECT table_name
         FROM information_schema.tables
         WHERE table_schema = 'public' AND table_name = ANY($1::text[])`,
        [REQUIRED_TABLES]
      );
      const availableTables = new Set(schemaResult.rows.map((row) => row.table_name));
      const missingTables = REQUIRED_TABLES.filter(
        (table) => !availableTables.has(table)
      );
      if (missingTables.length > 0) {
        throw new Error(
          `Database schema is incomplete (missing: ${missingTables.join(", ")}). ` +
            "Apply backend/migrations/001_render_schema.sql first."
        );
      }

      const fullName = z.string().trim().min(2).max(120).parse(
        await promptLine("Administrator full name: ")
      );
      const email = z.email().parse(
        (await promptLine("Administrator email: ")).trim().toLowerCase()
      );
      const password = z.string().min(16).max(100).parse(
        await promptSecret("Administrator password (hidden, 16+ characters): ")
      );
      const confirmation = await promptSecret("Confirm password (hidden): ");
      if (password !== confirmation) {
        throw new Error("Passwords do not match.");
      }

      await client.query("BEGIN");
      try {
        await client.query(
          "SELECT pg_advisory_xact_lock(hashtext($1)::bigint)",
          ["medintake_initial_admin_bootstrap"]
        );

        await assertNoAdministrator(async () => {
          const result = await client.query(
            "SELECT id FROM users WHERE role = 'admin' LIMIT 1"
          );
          return result.rows.length > 0;
        });

        const existingUser = await client.query(
          "SELECT id FROM users WHERE LOWER(email) = $1 LIMIT 1",
          [email]
        );
        if (existingUser.rows.length > 0) {
          throw new Error("That email already belongs to a user.");
        }

        const passwordHash = await hashPassword(password);
        const result = await client.query<{ id: string }>(
          `INSERT INTO users (email, password_hash, full_name, role, admin_scope, is_active)
           VALUES ($1, $2, $3, 'admin', 'super_admin', TRUE)
           RETURNING id`,
          [email, passwordHash, fullName]
        );
        const administratorId = result.rows[0]?.id;
        if (!administratorId) {
          throw new Error("Administrator insert did not return an ID.");
        }

        await client.query(
          `INSERT INTO audit_logs (actor_user_id, actor_role, action, entity_type, entity_id, details)
           VALUES ($1, 'admin', 'INITIAL_ADMIN_BOOTSTRAPPED', 'user', $1, $2::jsonb)`,
          [administratorId, JSON.stringify({ email })]
        );
        await client.query("COMMIT");
        console.log(`Initial administrator created for ${email}.`);
      } catch (error) {
        await client.query("ROLLBACK");
        throw error;
      }
    } finally {
      client.release();
    }
  } finally {
    await pool.end();
  }
}

if (require.main === module) {
  bootstrapAdmin().catch((error: unknown) => {
    const message = error instanceof Error ? error.message : "Unknown bootstrap error.";
    console.error(`[bootstrap-admin] ${message}`);
    process.exitCode = 1;
  });
}
