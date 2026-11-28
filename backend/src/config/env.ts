import dotenv from "dotenv";
import path from "path";

dotenv.config({ path: path.resolve(process.cwd(), ".env") });

const rawGeminiKey =
  process.env.GEMINI_API_KEY || process.env.gemini_api_key || "";
const cleanGeminiKey = rawGeminiKey.replace(/^"+|"+$/g, "").trim();

export const env = {
  port: Number(process.env.PORT || 4000),
  nodeEnv: process.env.NODE_ENV || "development",
  frontendUrl: process.env.FRONTEND_URL || "http://localhost:3000",
  jwtSecret:
    process.env.JWT_SECRET ||
    "dev-only-medintake-secret-change-in-production-32chars",
  jwtExpiresIn: process.env.JWT_EXPIRES_IN || "12h",
  dbMode: (process.env.DB_MODE || "sqlite") as "sqlite" | "postgres",
  sqlitePath:
    process.env.SQLITE_PATH ||
    path.resolve(process.cwd(), "data", "medintake.db"),
  databaseUrl: process.env.DATABASE_URL || "",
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
    (cleanGeminiKey && !process.env.AI_API_KEY ? "gemini-2.0-flash" : "gpt-4o-mini"),
  aiTimeoutMs: Number(process.env.AI_TIMEOUT_MS || 25000),
  aiMaxRetries: Number(process.env.AI_MAX_RETRIES || 2),
};
