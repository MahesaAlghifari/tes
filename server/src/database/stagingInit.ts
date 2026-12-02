/**
 * Dedicated Staging Database Initializer
 * Admin SUN89 — Biro Jasa Management System (Phase 3.6A)
 *
 * Initializes an empty, isolated staging SQLite database directly from the
 * application schema and canonical static seeds.
 *
 * Safety Invariants:
 * - Requires SUN89_STAGING_MODE === "1"
 * - Fails closed unless DB_PATH, UPLOAD_DIR, and BACKUP_DIR resolve outside
 *   operational directories (`server/data`, `server/uploads`, `server/backups`).
 * - Never copies or reads `server/data/database.sqlite`.
 */

import fs from "node:fs";
import path from "node:path";
import { CONFIG } from "../config/env";
import { assertSafeStagingDbPath, closeDb, initDatabase } from "./db";
import { seedMasterData } from "./seed";
import { populateStagingSyntheticDataset } from "./stagingSyntheticDataset";

function main(): void {
  if (process.env.SUN89_STAGING_MODE !== "1") {
    throw new Error("[FATAL STAGING GUARD] stagingInit must run with SUN89_STAGING_MODE=1.");
  }

  const baselineOnly = process.argv.includes("--baseline-only");
  const withSynthetic = process.argv.includes("--synthetic") && !baselineOnly;

  CONFIG.validate();

  const safeDbPath = assertSafeStagingDbPath(CONFIG.DB_PATH);
  const uploadDir = path.resolve(CONFIG.UPLOAD_DIR);
  const backupDir = path.resolve(CONFIG.BACKUP_DIR || "");

  fs.mkdirSync(path.dirname(safeDbPath), { recursive: true });
  fs.mkdirSync(uploadDir, { recursive: true });
  if (backupDir) {
    fs.mkdirSync(backupDir, { recursive: true });
  }

  // Initialize fresh schema & static master seed ONLY (never auto-seeds demo users/customers)
  initDatabase({
    runSchema: true,
    allowOperationalWrite: false,
    targetPath: safeDbPath,
  });

  seedMasterData();

  if (withSynthetic) {
    const summary = populateStagingSyntheticDataset({
      dbPath: safeDbPath,
      uploadDir,
      backupDir,
    });
    console.log(
      `[STAGING SYNTHETIC] Populated Layer A/B/C dataset: ${summary.ordersCount} orders, ${summary.invoicesCount} invoices, ${summary.invoicePaymentsCount} payments, ${summary.kasKantorCount} kas_kantor, ${summary.kasMessengerCount} kas_messenger, ${summary.reimbursementsCount} reimbursements, ${summary.generatedFiles.length} sample files.`
    );
  } else {
    console.log("[STAGING BASELINE] Master data initialized cleanly without synthetic or demo user/customer records.");
  }

  closeDb();

  console.log(`[STAGING INIT] Clean staging database initialized at: ${safeDbPath}`);
  console.log(`[STAGING INIT] Clean staging uploads directory ready at: ${uploadDir}`);
  console.log(`[STAGING INIT] Clean staging backups directory ready at: ${backupDir}`);
}

main();
