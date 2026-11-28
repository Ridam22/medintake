import { createInterface } from "node:readline/promises";
import { z } from "zod";
import { createMongoClient } from "../db/mongodbAdapter";
import { hashPassword } from "../utils/crypto";
import { newUuid } from "../utils/crypto";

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
  const mongodbUri = process.env.MONGODB_URI?.trim();
  if (!mongodbUri) {
    throw new Error("MONGODB_URI must be set to the target MongoDB database.");
  }

  const { client: db, close } = await createMongoClient(
    mongodbUri,
    process.env.MONGODB_DATABASE?.trim() || "medintake"
  );
  try {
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

    await db.transaction(async (tx) => {
      if (await tx.findOne("bootstrap_state", { id: "initial_admin_created" })) {
        throw new Error("Initial administrator bootstrap has already been completed.");
      }
      await assertNoAdministrator(async () =>
        Boolean(await tx.findOne("users", { role: "admin" }))
      );
      if (await tx.findOne("users", { email })) {
        throw new Error("That email already belongs to a user.");
      }

      const administratorId = newUuid();
      const now = new Date().toISOString();
      await tx.insertOne("bootstrap_state", {
        id: "initial_admin_created",
        created_at: now,
      });
      await tx.insertOne("users", {
        id: administratorId,
        email,
        password_hash: await hashPassword(password),
        full_name: fullName,
        role: "admin",
        admin_scope: "super_admin",
        is_active: true,
        created_at: now,
        updated_at: now,
      });
      await tx.insertOne("audit_logs", {
        id: newUuid(),
        actor_user_id: administratorId,
        actor_role: "admin",
        action: "INITIAL_ADMIN_BOOTSTRAPPED",
        entity_type: "user",
        entity_id: administratorId,
        details: { email },
        created_at: now,
        updated_at: now,
      });
    });
    console.log(`Initial administrator created for ${email}.`);
  } finally {
    await close();
  }
}

if (require.main === module) {
  bootstrapAdmin().catch((error: unknown) => {
    const message = error instanceof Error ? error.message : "Unknown bootstrap error.";
    console.error(`[bootstrap-admin] ${message}`);
    process.exitCode = 1;
  });
}
