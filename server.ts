/**
 * Unified Full-Stack Development & Runtime Entry Point (Port 3000)
 * Serves Express API routes (/api/*) and Vite SPA middleware in a single process.
 */

import fs from "node:fs";
import path from "node:path";
import express from "express";
import { createServer as createViteServer, type ViteDevServer } from "vite";
import { createApp } from "./server/src/app";
import { CONFIG } from "./server/src/config/env";
import { closeDb, initDatabase } from "./server/src/database/db";

async function startUnifiedServer() {
  CONFIG.validate();
  initDatabase({ runSchema: true, allowOperationalWrite: true });

  const port = Number(process.env.PORT || 3000);
  const host = "0.0.0.0";
  const isProd = CONFIG.NODE_ENV === "production";

  let vite: ViteDevServer | null = null;
  if (!isProd) {
    vite = await createViteServer({
      server: {
        middlewareMode: true,
        hmr: false,
      },
      appType: "spa",
    });
  }

  const app = createApp({
    skipSchemaInit: true,
    mountFrontendMiddleware: (expressApp) => {
      if (vite) {
        expressApp.use((req, res, next) => {
          if (req.path.startsWith("/api") || req.path.startsWith("/health")) {
            return next();
          }
          return vite!.middlewares(req, res, next);
        });
      } else {
        const distDir = path.resolve(CONFIG.PROJECT_ROOT, "dist");
        const indexPath = path.join(distDir, "index.html");
        if (fs.existsSync(indexPath)) {
          expressApp.use(express.static(distDir));
          expressApp.use((req, res, next) => {
            if (
              (req.method === "GET" || req.method === "HEAD") &&
              !req.path.startsWith("/api") &&
              !req.path.startsWith("/health")
            ) {
              return res.sendFile(indexPath);
            }
            return next();
          });
        }
      }
    },
  });

  const server = app.listen(port, host, () => {
    console.log(`[SUN89 Unified] Server listening on http://${host}:${port} (${CONFIG.NODE_ENV})`);
  });

  function handleShutdown(signal: string) {
    console.log(`[SUN89 Unified] Received ${signal}. Shutting down...`);
    const forceTimeout = setTimeout(() => {
      process.exit(1);
    }, 10000);
    forceTimeout.unref();

    server.close(async () => {
      try {
        if (vite) {
          await vite.close();
        }
      } catch {
        // ignore vite close errors on shutdown
      }
      closeDb();
      process.exit(0);
    });
  }

  process.on("SIGTERM", () => handleShutdown("SIGTERM"));
  process.on("SIGINT", () => handleShutdown("SIGINT"));
}

startUnifiedServer().catch((err) => {
  console.error("[SUN89 Unified] Fatal startup error:", err);
  process.exit(1);
});
