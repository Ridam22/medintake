import { rateLimit } from "express-rate-limit";
import { RedisStore } from "rate-limit-redis";
import { createClient } from "redis";
import { env } from "../config/env";

const redisClient = env.redisUrl ? createClient({ url: env.redisUrl }) : null;

redisClient?.on("error", () => {
  console.error("[Login rate limiter] Redis client error.");
});

export async function connectLoginRateLimitStore(): Promise<void> {
  if (redisClient && !redisClient.isOpen) {
    await redisClient.connect();
  }
}

export const loginRateLimit = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: 10,
  skipSuccessfulRequests: true,
  standardHeaders: true,
  legacyHeaders: false,
  ...(redisClient
    ? {
        store: new RedisStore({
          sendCommand: (...args: string[]) => redisClient.sendCommand(args),
          prefix: "medintake:login:",
        }),
      }
    : {}),
  handler: (_req, res) => {
    res.status(429).json({
      error: {
        code: "LOGIN_RATE_LIMITED",
        message: "Too many failed login attempts. Please wait before trying again.",
      },
    });
  },
});
