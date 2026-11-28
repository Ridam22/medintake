import dotenv from "dotenv";
import path from "path";

dotenv.config({ path: path.resolve(process.cwd(), ".env") });

const nodeEnv = process.env.NODE_ENV || "development";
const dbMode = process.env.DB_MODE || "sqlite";
const frontendUrl = process.env.FRONTEND_URL || "http://localhost:3000";
const jwtSecret =
  process.env.JWT_SECRET?.trim() ||
  (nodeEnv === "production"
    ? ""
    : "dev-only-medintake-secret-change-in-production-32chars");
const databaseUrl = process.env.DATABASE_URL || "";
const redisUrl = process.env.REDIS_URL?.trim() || "";

if (nodeEnv === "production") {
  if (jwtSecret.length < 32) {
    throw new Error("Production requires JWT_SECRET to be at least 32 characters.");
  }
  if (dbMode !== "postgres" || !databaseUrl) {
    throw new Error("Production requires DB_MODE=postgres and DATABASE_URL.");
  }
  if (!redisUrl) {
    throw new Error("Production requires REDIS_URL for shared login rate limiting.");
  }
  if (!process.env.FRONTEND_URL) {
    throw new Error("Production requires FRONTEND_URL to be set.");
  }

  let allowedOrigin: URL;
  try {
    allowedOrigin = new URL(frontendUrl);
  } catch {
    throw new Error("Production FRONTEND_URL must be a valid HTTPS origin.");
  }
  if (
    allowedOrigin.protocol !== "https:" ||
    allowedOrigin.origin !== frontendUrl
  ) {
    throw new Error("Production FRONTEND_URL must be a valid HTTPS origin without a path.");
  }
}

const rawGeminiKey =
  process.env.GEMINI_API_KEY || process.env.gemini_api_key || "";
const cleanGeminiKey = rawGeminiKey.replace(/^"+|"+$/g, "").trim();

export const env = {
  port: Number(process.env.PORT || 4000),
  nodeEnv,
  frontendUrl,
  jwtSecret,
  jwtExpiresIn: process.env.JWT_EXPIRES_IN || "12h",
  dbMode: dbMode as "sqlite" | "postgres",
  sqlitePath:
    process.env.SQLITE_PATH ||
    path.resolve(process.cwd(), "data", "medintake.db"),
  databaseUrl,
  redisUrl,
  mongodbUri: process.env.MONGODB_URI || "",
  supabaseUrl: process.env.SUPABASE_URL || "",
  supabaseAnonKey: process.env.SUPABASE_ANON_KEY || "",
  supabaseServiceRoleKey: process.env.SUPABASE_SERVICE_ROLE_KEY || "",
  aiMode: (process.env.AI_MODE || "demo_fallback") as "live" | "demo_fallback",
  aiProvider:
    process.env.AI_PROVIDER ||
    (cleanGeminiKey && !process.env.AI_API_KEY ? "gemini" : "openai-compatible"),
  aiApiKey: (process.env.AI_API_KEY || "").trim(),
  geminiApiKey: cleanGeminiKey,
  aiBaseUrl: process.env.AI_BASE_URL || "https://api.openai.com/v1",
  aiModel:
    process.env.AI_MODEL ||
    (cleanGeminiKey && !process.env.AI_API_KEY ? "gemini-3.6-flash" : "gpt-4o-mini"),
  aiTimeoutMs: Number(process.env.AI_TIMEOUT_MS || 25000),
  aiMaxRetries: Number(process.env.AI_MAX_RETRIES || 2),
};
