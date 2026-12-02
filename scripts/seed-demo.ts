/**
 * Explicit Developer Demo Seed CLI
 * Admin SUN89 — Biro Jasa Management System
 *
 * Usage (development/sandbox only):
 *   npm run seed:demo
 *
 * Strictly refused in production and staging environments.
 */

import path from "node:path";
import { isStagingMode, CONFIG } from "../server/src/config/env";
import { closeDb, getOperationalDbPath, initDatabase } from "../server/src/database/db";
import { seedDatabase } from "../server/src/database/seed";

function main(): void {
  const runtimeEnv = (process.env.NODE_ENV || CONFIG.NODE_ENV || "").toLowerCase().trim();
  if (runtimeEnv === "production" || isStagingMode()) {
    throw new Error(
      `[FATAL SEED GUARD] Explicit demo seeding ('npm run seed:demo') dilarang pada environment '${isStagingMode() ? "staging" : "production"}'.`
    );
  }

  if (path.resolve(CONFIG.DB_PATH) === path.resolve(getOperationalDbPath())) {
    throw new Error(
      `[FATAL SEED GUARD] Dilarang menjalankan seed demo ke database operasional '${CONFIG.DB_PATH}'. Arahkan DB_PATH ke database sandbox terisolasi.`
    );
  }

  process.env.SUN89_ALLOW_DEMO_SEED = "1";
  const db = initDatabase({ runSchema: true, allowOperationalWrite: false });
  try {
    seedDatabase({ includeDemo: true, targetDb: db });
    console.log(`[SUN89 Dev Seed] Master data & demo fixture berhasil diisi ke: ${CONFIG.DB_PATH}`);
  } finally {
    closeDb();
  }
}

try {
  main();
} catch (err: any) {
  console.error(err?.message || err);
  process.exit(1);
}
