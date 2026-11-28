import cors from "cors";
import express from "express";
import helmet from "helmet";
import { env } from "./config/env";
import { DbClient } from "./db/types";
import { errorHandler } from "./middleware/errorHandler";
import adminRoutes from "./routes/admin";
import authRoutes from "./routes/auth";
import doctorRoutes from "./routes/doctor";
import intakeRoutes from "./routes/intakes";
import publicRoutes from "./routes/public";

export function createApp(db: DbClient) {
  const app = express();

  if (env.nodeEnv === "production") {
    app.set("trust proxy", 1);
  }
  app.use(helmet());
  app.use(
    cors({
      origin: env.frontendUrl,
      credentials: true,
    })
  );
  app.use(express.json({ limit: "2mb" }));

  // Attach DB client to request
  app.use((req, _res, next) => {
    req.db = db;
    next();
  });

  app.get("/api/health", (_req, res) => {
    res.json({
      status: "ok",
      service: "medintake-api",
      dbMode: db.mode,
      aiConfigured: Boolean(env.aiApiKey || env.geminiApiKey),
      aiProvider: env.aiProvider,
      aiMode: env.aiMode,
      timestamp: new Date().toISOString(),
    });
  });

  app.use("/api/auth", authRoutes);
  app.use("/api/public", publicRoutes);
  app.use("/api/intakes", intakeRoutes);
  app.use("/api/doctor", doctorRoutes);
  app.use("/api/admin", adminRoutes);

  app.use(errorHandler);
  return app;
}
