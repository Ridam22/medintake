import { env } from "./config/env";
import { getDb } from "./db";
import { createApp } from "./app";

async function start() {
  const db = await getDb();
  const app = createApp(db);

  app.listen(env.port, () => {
    console.log(
      `[MedIntake Backend] Listening on http://localhost:${env.port} (DB: ${db.mode}, AI configured: ${Boolean(env.aiApiKey || env.geminiApiKey)}, AI mode: ${env.aiMode})`
    );
  });
}

start().catch((err) => {
  console.error("[MedIntake Backend] Failed to start:", err);
  process.exit(1);
});
