import { env } from "./config/env";
import { getDb } from "./db";
import { createApp } from "./app";
import { connectLoginRateLimitStore } from "./middleware/loginRateLimit";

async function start() {
  await connectLoginRateLimitStore();
  const db = await getDb();
  const app = createApp(db);
  const host = "0.0.0.0";

  app.listen(env.port, host, () => {
    console.log(
      `[MedIntake Backend] Listening on http://${host}:${env.port} (DB: ${db.mode}, AI configured: ${Boolean(env.aiApiKey || env.geminiApiKey)}, AI mode: ${env.aiMode})`
    );
  });
}

start().catch((err) => {
  console.error("[MedIntake Backend] Failed to start:", err);
  process.exit(1);
});
