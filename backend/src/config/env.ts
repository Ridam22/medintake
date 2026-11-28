import dotenv from "dotenv";
import path from "path";

dotenv.config({
  path: process.env.DOTENV_CONFIG_PATH || path.resolve(process.cwd(), ".env"),
});

const nodeEnv = process.env.NODE_ENV || "development";
const frontendUrls = (process.env.FRONTEND_URL || "http://localhost:3000")
  .split(",")
  .map((url) => url.trim())
  .filter(Boolean);
const jwtSecret =
  process.env.JWT_SECRET?.trim() ||
  (nodeEnv === "production"
    ? ""
    : "dev-only-medintake-secret-change-in-production-32chars");
const mongodbUri = process.env.MONGODB_URI?.trim() || "";
const mongodbDatabase = process.env.MONGODB_DATABASE?.trim() || "medintake";
const redisUrl = process.env.REDIS_URL?.trim() || "";

if (nodeEnv === "production") {
  if (jwtSecret.length < 32) {
    throw new Error("Production requires JWT_SECRET to be at least 32 characters.");
  }
  if (!mongodbUri) {
    throw new Error("Production requires MONGODB_URI.");
  }
  if (!redisUrl) {
    throw new Error("Production requires REDIS_URL for shared login rate limiting.");
  }
  if (!process.env.FRONTEND_URL) {
    throw new Error("Production requires FRONTEND_URL to be set.");
  }

  let allowedOrigins: URL[];
  try {
    allowedOrigins = frontendUrls.map((url) => new URL(url));
  } catch {
    throw new Error("Production FRONTEND_URL must contain valid HTTPS origins.");
  }
  if (
    allowedOrigins.length === 0 ||
    allowedOrigins.some(
      (origin, index) =>
        origin.protocol !== "https:" || origin.origin !== frontendUrls[index]
    )
  ) {
    throw new Error(
      "Production FRONTEND_URL must contain HTTPS origins without paths, separated by commas."
    );
  }
}

const rawGeminiKey = process.env.GEMINI_API_KEY || "";
const cleanGeminiKey = rawGeminiKey.replace(/^"+|"+$/g, "").trim();

export const env = {
  port: Number(process.env.PORT || 4000),
  nodeEnv,
  frontendUrls,
  jwtSecret,
  jwtExpiresIn: process.env.JWT_EXPIRES_IN || "12h",
  mongodbUri: mongodbUri || "mongodb://127.0.0.1:27017/?replicaSet=rs0",
  mongodbDatabase,
  redisUrl,
  aiMode: (process.env.AI_MODE || "demo_fallback") as "live" | "demo_fallback",
  geminiApiKey: cleanGeminiKey,
  aiModel: process.env.AI_MODEL || "gemini-3.6-flash",
  aiTimeoutMs: Number(process.env.AI_TIMEOUT_MS || 25000),
  aiMaxRetries: Number(process.env.AI_MAX_RETRIES || 2),
};
