/**
 * Express Application Assembly with Hardened Security
 * Admin SUN89 — Biro Jasa Management System
 */

import express, { Express, Request, Response } from "express";
import cors from "cors";
import fs from "node:fs";
import path from "node:path";
import { CONFIG, isStagingMode } from "./config/env";
import { db } from "./database/db";
import { requestLogger } from "./middleware/logger";
import { errorHandler } from "./middleware/errorHandler";
import { securityHeaders } from "./middleware/securityHeaders";
import { apiRateLimiter } from "./middleware/rateLimiter";
import { initializeSchema } from "./database/schema";
import { isExplicitDemoSeedAllowed, seedDemoData, seedMasterData } from "./database/seed";

import { authRouter } from "./routes/authRoutes";
import { orderRouter } from "./routes/orderRoutes";
import { pricingRouter } from "./routes/pricingRoutes";
import { financeRouter } from "./routes/financeRoutes";
import { userRouter } from "./routes/userRoutes";
import { employeeRouter } from "./routes/employeeRoutes";
import { auditRouter } from "./routes/auditRoutes";
import { documentRouter } from "./routes/documentRoutes";
import { estimationRouter } from "./routes/estimationRoutes";
import { wilayahRouter, samsatOfficeRouter } from "./routes/wilayahRoutes";
import { notificationRouter } from "./routes/notificationRoutes";
import { permissionRouter } from "./routes/permissionRoutes";
import { paymentMethodRouter } from "./routes/paymentMethodRoutes";
import { messengerRouter } from "./routes/messengerRoutes";
import { serviceRouter } from "./routes/serviceRoutes";
import { orderCorrectionRouter } from "./routes/orderCorrectionRoutes";
import { publicRouter } from "./routes/publicRoutes";
import { systemSettingsRouter } from "./routes/systemSettingsRoutes";

export interface CreateAppOptions {
  skipSchemaInit?: boolean;
  mountFrontendMiddleware?: (app: Express) => void;
}

export function createApp(options?: CreateAppOptions): Express {
  // Ensure schema and migrations are initialized
  if (!options?.skipSchemaInit) {
    initializeSchema(db);
  }

  // Initialize static reference master data only (zero demo users/customers/banks)
  seedMasterData(db);

  // Explicit dev-only demo seeding (never automatic, strictly blocked in production/staging/test)
  const runtimeEnv = (process.env.NODE_ENV || CONFIG.NODE_ENV || "development").toLowerCase().trim();
  if (runtimeEnv === "development" && !isStagingMode() && isExplicitDemoSeedAllowed()) {
    console.warn("[SUN89 Dev Seed] Explicit demo seed activated (SUN89_ALLOW_DEMO_SEED=1).");
    seedDemoData(db);
  } else if (process.env.SUN89_ALLOW_DEMO_SEED === "1" || process.env.SUN89_ALLOW_DEMO_SEED === "true") {
    console.warn(
      `[SUN89 Security Notice] Explicit demo seed flag ignored in '${isStagingMode() ? "staging" : runtimeEnv}' environment.`
    );
  }

  // Inform operator if no active administrator exists yet (never auto-creates default credentials)
  try {
    const adminRow = db
      .prepare("SELECT COUNT(*) AS count FROM users WHERE status = 'Aktif' AND LOWER(role) IN ('administrator', 'svp')")
      .get() as { count?: number } | undefined;
    if (!adminRow || Number(adminRow.count || 0) === 0) {
      console.warn(
        "[SUN89 Startup Notice] Database belum memiliki akun administrator aktif. Login admin dinonaktifkan sampai provisioning administrator pertama selesai (jalankan: npm run provision:admin)."
      );
    }
  } catch {
    // non-fatal diagnostic check
  }

  const app = express();

  // Reverse Proxy & Forwarded Headers Configuration (Milestone 4)
  const trustProxySetting = CONFIG.TRUST_PROXY === "true" ? true
    : CONFIG.TRUST_PROXY === "false" ? false
    : !isNaN(Number(CONFIG.TRUST_PROXY)) ? Number(CONFIG.TRUST_PROXY)
    : CONFIG.TRUST_PROXY;
  app.set("trust proxy", trustProxySetting);

  // 1. Security Headers (Milestone 14)
  app.use(securityHeaders);

  // 2. Hardened CORS Configuration (Milestone 9)
  const allowedOrigins = CONFIG.getAllowedOrigins();
  app.use(
    cors((req, callback) => {
      const origin = req.headers.origin;
      const corsBase = {
        credentials: true,
        methods: ["GET", "POST", "PUT", "PATCH", "DELETE", "OPTIONS"],
        allowedHeaders: ["Content-Type", "Authorization", "X-Requested-With", "X-Idempotency-Key", "x-idempotency-key", "Accept", "Cache-Control", "cache-control"],
      };
      // Allow requests with no origin (e.g. mobile apps, test agents, curl)
      if (!origin) return callback(null, { ...corsBase, origin: true });

      // Allow same-origin requests (e.g. unified SPA + API behind proxy domains)
      const rawHost = req.headers["x-forwarded-host"] || req.headers.host || "";
      const reqHost = (Array.isArray(rawHost) ? rawHost[0] : rawHost).split(",")[0].trim();
      let isSameOrigin = false;
      try {
        if (reqHost && new URL(origin).host === reqHost) {
          isSameOrigin = true;
        }
      } catch {
        // invalid origin URL
      }

      if (isSameOrigin || allowedOrigins.includes(origin) || allowedOrigins.includes("*")) {
        return callback(null, { ...corsBase, origin: true });
      }
      return callback(new Error(`CORS Error: Origin '${origin}' is not authorized.`));
    })
  );

  // 3. Payload size limiting (Milestone 19)
  app.use(express.json({ limit: "10mb" }));
  app.use(requestLogger);

  // 4. Health Probes: Liveness & Readiness Endpoints (exempt from rate limits)
  // Liveness probe (fast, lightweight process-alive check)
  const livenessHandler = (req: Request, res: Response) => {
    res.json({
      status: "ok",
      uptime: process.uptime(),
      timestamp: new Date().toISOString(),
      service: "admin-sun89-api",
      database: "sqlite-connected",
    });
  };
  app.get("/api/health", livenessHandler);
  app.get("/api/health/live", livenessHandler);

  // Readiness probe (checks critical dependencies: DB connectivity, storage directory writability)
  app.get("/api/health/ready", (req: Request, res: Response) => {
    const checks: Record<string, string> = {
      database: "unknown",
      storage: "unknown",
      config: "healthy",
    };
    let isReady = true;

    // 1. Check SQLite database responsiveness
    try {
      const row = db.prepare("SELECT 1 AS alive").get() as { alive?: number };
      if (row && row.alive === 1) {
        checks.database = "healthy";
      } else {
        checks.database = "degraded";
        isReady = false;
      }
    } catch {
      checks.database = "unhealthy";
      isReady = false;
    }

    // 2. Check persistent document upload directory accessibility and writability
    try {
      if (!fs.existsSync(CONFIG.UPLOAD_DIR)) {
        fs.mkdirSync(CONFIG.UPLOAD_DIR, { recursive: true });
      }
      fs.accessSync(CONFIG.UPLOAD_DIR, fs.constants.W_OK);
      checks.storage = "healthy";
    } catch {
      checks.storage = "unhealthy";
      isReady = false;
    }

    const statusCode = isReady ? 200 : 503;
    res.status(statusCode).json({
      status: isReady ? "ready" : "not_ready",
      uptime: process.uptime(),
      timestamp: new Date().toISOString(),
      checks,
    });
  });

  // 5. Rate Limiting for all business API routes (Milestone 15)
  app.use("/api", apiRateLimiter);

  // Mount Feature Routes
  app.use("/api/auth", authRouter);
  app.use("/api/orders", orderRouter);
  app.use("/api/pricing", pricingRouter);
  app.use("/api/finance", financeRouter);
  app.use("/api/users", userRouter);
  app.use("/api/employees", employeeRouter);
  app.use("/api/audit-logs", auditRouter);
  app.use("/api/audit", auditRouter);
  app.use("/api/documents", documentRouter);
  app.use("/api/estimation", estimationRouter);
  app.use("/api/wilayah", wilayahRouter);
  app.use("/api/samsat/offices", samsatOfficeRouter);
  app.use("/api/notifications", notificationRouter);
  app.use("/api/permissions", permissionRouter);
  app.use("/api/payment-methods", paymentMethodRouter);
  app.use("/api/messenger", messengerRouter);
  app.use("/api/services", serviceRouter);
  app.use("/api/order-corrections", orderCorrectionRouter);
  app.use("/api/settings/ssot", systemSettingsRouter);

  // Mount Public Customer API (Namespace: /api/v1/public and alias /api/public)
  app.use("/api/v1/public", publicRouter);
  app.use("/api/public", publicRouter);

  // Serve built Admin Dashboard SPA in production when running unified Express process
  const adminDistDir = path.resolve(CONFIG.PROJECT_ROOT, "dist");
  const adminIndexPath = path.join(adminDistDir, "index.html");
  if (
    CONFIG.NODE_ENV === "production" &&
    process.env.SERVE_ADMIN_SPA !== "false" &&
    fs.existsSync(adminIndexPath)
  ) {
    app.use(express.static(adminDistDir));
    app.use((req, res, next) => {
      if (
        (req.method === "GET" || req.method === "HEAD") &&
        !req.path.startsWith("/api") &&
        !req.path.startsWith("/health")
      ) {
        return res.sendFile(adminIndexPath);
      }
      return next();
    });
  }

  // Mount optional dev frontend middleware (e.g. Vite middlewareMode in unified dev server)
  if (options?.mountFrontendMiddleware) {
    options.mountFrontendMiddleware(app);
  }

  // 404 handler for unknown routes
  app.use((req, res) => {
    res.status(404).json({
      success: false,
      error: {
        code: "NOT_FOUND",
        message: `Endpoint '${req.method} ${req.originalUrl}' tidak ditemukan.`,
      },
      timestamp: new Date().toISOString(),
    });
  });

  // Centralized Error Handler (Milestone 16)
  app.use(errorHandler);

  return app;
}
