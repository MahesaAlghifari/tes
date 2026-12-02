import "./setup-test-portal-shim";
import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import crypto from "node:crypto";
import { spawn } from "node:child_process";
import { DatabaseSync } from "node:sqlite";

import { closeDb, getOperationalDbPath, initDatabase } from "../server/src/database/db";
import { initializeSchema } from "../server/src/database/schema";
import { seedMasterData } from "../server/src/database/seed";
import { createIsolatedTempDb } from "../server/src/database/testing/isolatedDbHarness";
import {
  seedSsotBaselineData,
  ensurePhase2gSsotSchemaAndSeed,
} from "../server/src/repositories/dbSystemSettingsRepository";
import {
  PHASE2G_SSOT_FOUNDATION_MIGRATION_ID,
  REGIONAL_TAX_RULES_BASELINE_COLUMNS,
  runPhase2gSsotFoundationMigration,
} from "../server/src/database/migrations/2026-11-20-001-phase2g-ssot-foundation";
import {
  OPSEN_BBNKB_MULTIPLIER_MIGRATION_DEF,
  OPSEN_BBNKB_MULTIPLIER_MIGRATION_ID,
  inspectOpsenBbnkbRollbackSafety,
  planOpsenBbnkbMultiplierMigration,
  rollbackOpsenBbnkbMultiplierMigration,
  runOpsenBbnkbMultiplierMigration,
} from "../server/src/database/migrations/2026-12-02-004-opsen-bbnkb-multiplier";
import {
  CANONICAL_SSOT_MIGRATIONS,
  inspectStartupSchemaIntegrity,
  runCanonicalSsotMigrations,
  validateStartupSchemaIntegrity,
} from "../server/src/database/migrations/ssotLifecycle";
import { runMigrations } from "../server/src/database/migrations/migrationFramework";

function tableDigest(targetDb: DatabaseSync, tableName: string, columns?: string[]): string {
  const colExpr = columns && columns.length > 0 ? columns.join(", ") : "*";
  const rows = targetDb.prepare(`SELECT ${colExpr} FROM "${tableName}" ORDER BY 1 ASC`).all();
  return crypto.createHash("sha256").update(JSON.stringify(rows)).digest("hex");
}

function sha256File(filePath: string): string {
  return crypto.createHash("sha256").update(fs.readFileSync(filePath)).digest("hex").toUpperCase();
}

test("PHASE 2S-C: CANONICAL SCHEMA PROVISIONING, MIGRATION 004, RECOVERY & CONCURRENCY SUITE", async (t) => {
  await t.test("A. Fresh DB: first startup provisions via canonical migrations, separates pure seed, & second startup is idempotent", () => {
    const tempDir = fs.mkdtempSync(path.join(os.tmpdir(), "sun89-2sc-fresh-"));
    const dbPath = path.join(tempDir, "fresh.sqlite");
    closeDb();

    try {
      // Test pure seed separation BEFORE DDL: seedSsotBaselineData on empty DB creates NO hidden tables
      const emptyHandle = new DatabaseSync(path.join(tempDir, "empty_no_ddl.sqlite"));
      seedSsotBaselineData(emptyHandle);
      const emptyTables = emptyHandle
        .prepare("SELECT name FROM sqlite_master WHERE type = 'table'")
        .all() as Array<{ name: string }>;
      assert.deepStrictEqual(emptyTables, [], "seedSsotBaselineData MUST NOT execute hidden DDL");
      emptyHandle.close();

      // Startup #1
      const freshDb = initDatabase({ runSchema: true, targetPath: dbPath });
      seedMasterData(freshDb);

      const validation1 = validateStartupSchemaIntegrity(freshDb);
      assert.strictEqual(validation1.valid, true);
      assert.ok(validation1.appliedMigrationIds.includes(PHASE2G_SSOT_FOUNDATION_MIGRATION_ID));
      assert.ok(validation1.appliedMigrationIds.includes(OPSEN_BBNKB_MULTIPLIER_MIGRATION_ID));

      const migRows = freshDb
        .prepare("SELECT id, status, version_order, checksum FROM schema_migrations WHERE id IN (?, ?) ORDER BY version_order ASC")
        .all(PHASE2G_SSOT_FOUNDATION_MIGRATION_ID, OPSEN_BBNKB_MULTIPLIER_MIGRATION_ID) as any[];
      assert.strictEqual(migRows.length, 2);
      assert.strictEqual(migRows[0].id, PHASE2G_SSOT_FOUNDATION_MIGRATION_ID);
      assert.strictEqual(migRows[0].status, "APPLIED");
      assert.ok(migRows[0].checksum);
      assert.strictEqual(migRows[1].id, OPSEN_BBNKB_MULTIPLIER_MIGRATION_ID);
      assert.strictEqual(migRows[1].status, "APPLIED");
      assert.ok(migRows[1].checksum);

      // Verify seeded rules stay PENDING_APPROVAL with NULL opsen_bbnkb_multiplier
      const rulesAfterFirst = freshDb
        .prepare("SELECT id, opsen_bbnkb_multiplier, approval_status FROM samsat_regional_tax_rules ORDER BY id")
        .all() as any[];
      assert.ok(rulesAfterFirst.length >= 3);
      for (const r of rulesAfterFirst) {
        assert.strictEqual(r.opsen_bbnkb_multiplier, null);
        assert.strictEqual(r.approval_status, "PENDING_APPROVAL");
      }

      // Simulate owner edit to verify startup #2 preserves custom SSOT edits cleanly
      freshDb
        .prepare("UPDATE samsat_regional_tax_rules SET opsen_bbnkb_multiplier = 0.66, version = 2 WHERE id = 'RULE-JABAR-ALL-DEFAULT'")
        .run();

      // Startup #2 (force re-initialization + re-seed)
      initializeSchema(freshDb, { force: true });
      seedMasterData(freshDb);
      ensurePhase2gSsotSchemaAndSeed(freshDb);

      const jabarAfterSecond = freshDb
        .prepare("SELECT opsen_bbnkb_multiplier, version, approval_status FROM samsat_regional_tax_rules WHERE id = 'RULE-JABAR-ALL-DEFAULT'")
        .get() as any;
      assert.strictEqual(jabarAfterSecond.opsen_bbnkb_multiplier, 0.66);
      assert.strictEqual(jabarAfterSecond.version, 2);
      assert.strictEqual(jabarAfterSecond.approval_status, "PENDING_APPROVAL");
      assert.deepStrictEqual(freshDb.prepare("PRAGMA foreign_key_check").all(), []);
      closeDb();
    } finally {
      closeDb();
      fs.rmSync(tempDir, { recursive: true, force: true });
    }
  });

  await t.test("B. Legacy DB Matrix: cloned OPDB (no SSOT), system_settings-only, pre-004 table, & already-valid column", () => {
    const tempDir = fs.mkdtempSync(path.join(os.tmpdir(), "sun89-2sc-legacy-"));
    const opdbPath = getOperationalDbPath();
    const opdbHashBefore = fs.existsSync(opdbPath) ? sha256File(opdbPath) : null;

    try {
      // B.1 Cloned OPDB without SSOT tables
      if (fs.existsSync(opdbPath)) {
        const clonePath = path.join(tempDir, "opdb_clone.sqlite");
        fs.copyFileSync(opdbPath, clonePath);
        const cloneDb = new DatabaseSync(clonePath);
        try {
          cloneDb.exec("PRAGMA foreign_keys = ON;");

          const ordersCols = (cloneDb.prepare("PRAGMA table_info(orders)").all() as any[]).map((c) => c.name);
          const invoiceCols = (cloneDb.prepare("PRAGMA table_info(finance_invoices)").all() as any[]).map((c) => c.name);
          const paymentCols = (cloneDb.prepare("PRAGMA table_info(invoice_payments)").all() as any[]).map((c) => c.name);

          const ordersDigestBefore = tableDigest(cloneDb, "orders", ordersCols);
          const invoicesDigestBefore = tableDigest(cloneDb, "finance_invoices", invoiceCols);
          const paymentsDigestBefore = tableDigest(cloneDb, "invoice_payments", paymentCols);
          const pmDigestBefore = tableDigest(cloneDb, "payment_methods");

          const planRaw = planOpsenBbnkbMultiplierMigration(cloneDb);
          assert.strictEqual(planRaw.action, "BLOCKED");
          assert.strictEqual(planRaw.schemaState, "MISSING_TARGET_TABLE");
          assert.strictEqual(planRaw.safeToProceed, false);
          assert.throws(() => runOpsenBbnkbMultiplierMigration(cloneDb), /blocked/i);

          // Upgrade via canonical startup pipeline (001 -> 004 + pure seed)
          initializeSchema(cloneDb);
          const validation = validateStartupSchemaIntegrity(cloneDb);
          assert.strictEqual(validation.valid, true);
          assert.strictEqual(tableDigest(cloneDb, "orders", ordersCols), ordersDigestBefore);
          assert.strictEqual(tableDigest(cloneDb, "finance_invoices", invoiceCols), invoicesDigestBefore);
          assert.strictEqual(tableDigest(cloneDb, "invoice_payments", paymentCols), paymentsDigestBefore);
          assert.strictEqual(tableDigest(cloneDb, "payment_methods"), pmDigestBefore);

          const planAfterUpgrade = planOpsenBbnkbMultiplierMigration(cloneDb);
          assert.strictEqual(planAfterUpgrade.action, "ALREADY_APPLIED");
          assert.strictEqual(planAfterUpgrade.columnDefinitionValid, true);
        } finally {
          cloneDb.close();
          closeDb();
        }
      }

      // B.2 DB with `system_settings` ONLY (no `samsat_regional_tax_rules`) + custom existing setting
      {
        const handle = createIsolatedTempDb({ suitePrefix: "2sc_sys_only" });
        try {
          handle.db.exec(`
            CREATE TABLE samsat_offices (id TEXT PRIMARY KEY, name TEXT NOT NULL, wilayah TEXT NOT NULL);
            CREATE TABLE system_settings (
              key TEXT PRIMARY KEY, value_json TEXT NOT NULL, value_type TEXT NOT NULL,
              category TEXT NOT NULL, label TEXT NOT NULL, description TEXT,
              approval_status TEXT NOT NULL DEFAULT 'APPROVED', conflict_notes TEXT,
              is_active INTEGER NOT NULL DEFAULT 1, version INTEGER NOT NULL DEFAULT 1,
              updated_by TEXT, updated_at TEXT NOT NULL DEFAULT (datetime('now'))
            );
            INSERT INTO system_settings (key, value_json, value_type, category, label, approval_status, version)
            VALUES ('min_office_fee', '45000', 'number', 'finance', 'Custom Fee', 'APPROVED', 5);
          `);

          const planBlocked = planOpsenBbnkbMultiplierMigration(handle.db);
          assert.strictEqual(planBlocked.action, "BLOCKED");
          assert.throws(() => runOpsenBbnkbMultiplierMigration(handle.db), /blocked/i);

          // Canonical SSOT pipeline upgrades foundation -> 004 while preserving custom setting
          runCanonicalSsotMigrations(handle.db);
          const customRow = handle.db
            .prepare("SELECT value_json, version FROM system_settings WHERE key = 'min_office_fee'")
            .get() as any;
          assert.strictEqual(customRow.value_json, "45000");
          assert.strictEqual(customRow.version, 5);
          assert.strictEqual(planOpsenBbnkbMultiplierMigration(handle.db).action, "ALREADY_APPLIED");
        } finally {
          handle.cleanup();
        }
      }

      // B.3 DB with `samsat_regional_tax_rules` pre-004 (without opsen_bbnkb_multiplier) + custom rows
      {
        const handle = createIsolatedTempDb({ suitePrefix: "2sc_pre004" });
        try {
          handle.db.exec(`CREATE TABLE samsat_offices (id TEXT PRIMARY KEY, name TEXT NOT NULL, wilayah TEXT NOT NULL);`);
          runPhase2gSsotFoundationMigration(handle.db);

          handle.db
            .prepare(
              `INSERT INTO samsat_regional_tax_rules (
                id, kode_provinsi, nama_provinsi, samsat_id, vehicle_type, service_slug,
                opsen_pkb_multiplier, approval_status, conflict_notes, is_active, version, updated_by
              ) VALUES (?, ?, ?, NULL, ?, ?, ?, ?, ?, 1, 7, ?)`
            )
            .run("RULE-CUSTOM-PRE004", "32", "Jawa Barat", "Mobil", "ALL", 0.66, "APPROVED", "Verified note", "owner");

          const plan = planOpsenBbnkbMultiplierMigration(handle.db);
          assert.strictEqual(plan.action, "SAFE_TO_MIGRATE");
          assert.strictEqual(plan.schemaState, "READY_TO_ADD_COLUMN");
          assert.strictEqual(plan.hasColumnBefore, false);

          const res = runOpsenBbnkbMultiplierMigration(handle.db);
          assert.strictEqual(res.applied, true);
          assert.strictEqual(res.columnAdded, true);

          const rowAfter = handle.db
            .prepare("SELECT opsen_pkb_multiplier, opsen_bbnkb_multiplier, approval_status, conflict_notes, version, updated_by FROM samsat_regional_tax_rules WHERE id = 'RULE-CUSTOM-PRE004'")
            .get() as any;
          assert.strictEqual(rowAfter.opsen_pkb_multiplier, 0.66);
          assert.strictEqual(rowAfter.opsen_bbnkb_multiplier, null);
          assert.strictEqual(rowAfter.approval_status, "APPROVED");
          assert.strictEqual(rowAfter.conflict_notes, "Verified note");
          assert.strictEqual(rowAfter.version, 7);
          assert.strictEqual(rowAfter.updated_by, "owner");

          const second = runOpsenBbnkbMultiplierMigration(handle.db);
          assert.strictEqual(second.alreadyApplied, true);
          assert.strictEqual(second.action, "ALREADY_APPLIED");
        } finally {
          handle.cleanup();
        }
      }
    } finally {
      if (opdbHashBefore && fs.existsSync(opdbPath)) {
        assert.strictEqual(sha256File(opdbPath), opdbHashBefore, "OPDB must remain 100% untouched");
      }
      fs.rmSync(tempDir, { recursive: true, force: true });
    }
  });

  await t.test("C. Inconsistent DB Matrix: missing baseline cols, wrong column type, drift APPLIED-no-col, & valid-untracked reconciliation", () => {
    // C.1 Table exists with missing baseline columns -> NEEDS_REPAIR (never auto-repairs destructively)
    {
      const handle = createIsolatedTempDb({ suitePrefix: "2sc_missing_base" });
      try {
        handle.db.exec(`CREATE TABLE samsat_regional_tax_rules (id TEXT PRIMARY KEY, nama_provinsi TEXT NOT NULL);`);
        const plan = planOpsenBbnkbMultiplierMigration(handle.db);
        assert.strictEqual(plan.action, "NEEDS_REPAIR");
        assert.strictEqual(plan.schemaState, "MISSING_BASELINE_COLUMNS");
        assert.strictEqual(plan.safeToProceed, false);
        assert.ok(plan.missingBaselineColumns.includes("opsen_pkb_multiplier"));
        assert.throws(() => runOpsenBbnkbMultiplierMigration(handle.db), /NEEDS_REPAIR/);
        assert.strictEqual(planOpsenBbnkbMultiplierMigration(handle.db).hasColumnBefore, false);
      } finally {
        handle.cleanup();
      }
    }

    // C.2 Column exists with WRONG type / NOT NULL / non-NULL default -> NEEDS_REPAIR
    {
      const handle = createIsolatedTempDb({ suitePrefix: "2sc_wrong_type" });
      try {
        handle.db.exec(`CREATE TABLE samsat_offices (id TEXT PRIMARY KEY, name TEXT NOT NULL, wilayah TEXT NOT NULL);`);
        runPhase2gSsotFoundationMigration(handle.db);
        handle.db.exec(`ALTER TABLE samsat_regional_tax_rules ADD COLUMN opsen_bbnkb_multiplier TEXT NOT NULL DEFAULT '0.66';`);

        const plan = planOpsenBbnkbMultiplierMigration(handle.db);
        assert.strictEqual(plan.action, "NEEDS_REPAIR");
        assert.strictEqual(plan.schemaState, "INVALID_COLUMN_DEFINITION");
        assert.strictEqual(plan.columnDefinitionValid, false);
        assert.strictEqual(plan.safeToProceed, false);
        assert.throws(() => runOpsenBbnkbMultiplierMigration(handle.db), /NEEDS_REPAIR/);
      } finally {
        handle.cleanup();
      }
    }

    // C.3 `schema_migrations` says APPLIED, but column missing from table -> NEEDS_REPAIR & startup fails explicitly
    {
      const handle = createIsolatedTempDb({ suitePrefix: "2sc_drift_applied" });
      try {
        handle.db.exec(`CREATE TABLE samsat_offices (id TEXT PRIMARY KEY, name TEXT NOT NULL, wilayah TEXT NOT NULL);`);
        runPhase2gSsotFoundationMigration(handle.db);
        handle.db.exec(`
          INSERT INTO schema_migrations (id, description, status)
          VALUES ('${OPSEN_BBNKB_MULTIPLIER_MIGRATION_ID}', 'Simulated drift', 'APPLIED');
        `);

        const plan = planOpsenBbnkbMultiplierMigration(handle.db);
        assert.strictEqual(plan.action, "NEEDS_REPAIR");
        assert.strictEqual(plan.schemaState, "APPLIED_RECORD_MISSING_COLUMN");
        assert.strictEqual(plan.safeToProceed, false);
        assert.throws(() => runOpsenBbnkbMultiplierMigration(handle.db), /NEEDS_REPAIR/);

        const report = inspectStartupSchemaIntegrity(handle.db);
        assert.strictEqual(report.valid, false);
        assert.ok(report.errors.some((e) => e.includes(OPSEN_BBNKB_MULTIPLIER_MIGRATION_ID)));
      } finally {
        handle.cleanup();
      }
    }

    // C.4 Schema already valid (`REAL` nullable DEFAULT NULL) without migration record -> explicit reconciliation
    {
      const handle = createIsolatedTempDb({ suitePrefix: "2sc_untracked_valid" });
      try {
        handle.db.exec(`CREATE TABLE samsat_offices (id TEXT PRIMARY KEY, name TEXT NOT NULL, wilayah TEXT NOT NULL);`);
        runPhase2gSsotFoundationMigration(handle.db);
        handle.db.exec(`ALTER TABLE samsat_regional_tax_rules ADD COLUMN opsen_bbnkb_multiplier REAL DEFAULT NULL;`);
        handle.db
          .prepare(
            `INSERT INTO samsat_regional_tax_rules (
              id, kode_provinsi, nama_provinsi, vehicle_type, service_slug, opsen_bbnkb_multiplier, approval_status
            ) VALUES ('RULE-EXISTING-VALID', '32', 'Jawa Barat', 'ALL', 'ALL', 0.66, 'APPROVED')`
          )
          .run();

        const plan = planOpsenBbnkbMultiplierMigration(handle.db);
        assert.strictEqual(plan.action, "SAFE_TO_MIGRATE");
        assert.strictEqual(plan.schemaState, "SCHEMA_READY_UNTRACKED");
        assert.strictEqual(plan.columnDefinitionValid, true);
        assert.ok(plan.repairReasons.length > 0);

        const res = runOpsenBbnkbMultiplierMigration(handle.db);
        assert.strictEqual(res.applied, true);
        assert.strictEqual(res.columnAdded, false);
        assert.strictEqual(planOpsenBbnkbMultiplierMigration(handle.db).action, "ALREADY_APPLIED");

        const preserved = handle.db
          .prepare("SELECT opsen_bbnkb_multiplier, approval_status FROM samsat_regional_tax_rules WHERE id = 'RULE-EXISTING-VALID'")
          .get() as any;
        assert.strictEqual(preserved.opsen_bbnkb_multiplier, 0.66);
        assert.strictEqual(preserved.approval_status, "APPROVED");
      } finally {
        handle.cleanup();
      }
    }
  });

  await t.test("D. Failure atomicity, safe retry, backup/restore, rollback dependency guards, concurrency & OPDB guard", async () => {
    // D.1 Atomic TX rollback on failure + clean FAILED state + safe retry
    {
      const handle = createIsolatedTempDb({ suitePrefix: "2sc_tx_fail_retry" });
      try {
        handle.db.exec(`
          PRAGMA foreign_keys = OFF;
          CREATE TABLE parent_x (id TEXT PRIMARY KEY);
          CREATE TABLE child_x (id TEXT PRIMARY KEY, pid TEXT REFERENCES parent_x(id));
          INSERT INTO child_x VALUES ('c1', 'missing');
          CREATE TABLE samsat_offices (id TEXT PRIMARY KEY, name TEXT NOT NULL, wilayah TEXT NOT NULL);
          PRAGMA foreign_keys = ON;
        `);
        // Foundation sees existing baseline FK violation BEFORE running; FK differential check ignores pre-existing violation
        runPhase2gSsotFoundationMigration(handle.db);

        // Now craft a migration that creates a NEW FK violation during `up` to verify TX atomicity + retry
        const badMig = {
          ...OPSEN_BBNKB_MULTIPLIER_MIGRATION_DEF,
          up(db: DatabaseSync) {
            OPSEN_BBNKB_MULTIPLIER_MIGRATION_DEF.up(db);
            db.exec(`
              INSERT INTO samsat_regional_tax_rules (
                id, kode_provinsi, nama_provinsi, samsat_id, vehicle_type, service_slug
              ) VALUES ('RULE-BAD-FK', '32', 'Jawa Barat', 'SAMSAT-TIDAK-ADA', 'ALL', 'ALL');
            `);
          },
        };

        assert.throws(() => runMigrations(handle.db, [badMig]), /FOREIGN KEY|MIGRATION_FAILED/i);
        // Rolled back: column opsen_bbnkb_multiplier MUST NOT exist partially
        const colsAfterFail = (handle.db.prepare("PRAGMA table_info(samsat_regional_tax_rules)").all() as any[]).map((c) => c.name);
        assert.strictEqual(colsAfterFail.includes("opsen_bbnkb_multiplier"), false);
        const failPlan = planOpsenBbnkbMultiplierMigration(handle.db);
        assert.strictEqual(failPlan.action, "BLOCKED");
        assert.strictEqual(failPlan.migrationRecordStatus, "FAILED");

        // Startup validation explicitly rejects FAILED record
        assert.throws(() => validateStartupSchemaIntegrity(handle.db), /FAILED/);

        // Retry with clean definition recovers to APPLIED
        const retryRes = runOpsenBbnkbMultiplierMigration(handle.db, {
          retryFailedIds: [OPSEN_BBNKB_MULTIPLIER_MIGRATION_ID],
        });
        assert.strictEqual(retryRes.applied, true);
        assert.strictEqual(retryRes.columnAdded, true);
        assert.strictEqual(planOpsenBbnkbMultiplierMigration(handle.db).action, "ALREADY_APPLIED");
      } finally {
        handle.cleanup();
      }
    }

    // D.2 Rollback dependency checks (index, trigger, view) & clean rollback when unobstructed + backup/restore
    {
      const tempDir = fs.mkdtempSync(path.join(os.tmpdir(), "sun89-2sc-rb-backup-"));
      const livePath = path.join(tempDir, "live.sqlite");
      const backupPath = path.join(tempDir, "backup_pre004.sqlite");
      try {
        const db = new DatabaseSync(livePath);
        db.exec("PRAGMA foreign_keys = ON;");
        db.exec(`CREATE TABLE samsat_offices (id TEXT PRIMARY KEY, name TEXT NOT NULL, wilayah TEXT NOT NULL);`);
        runPhase2gSsotFoundationMigration(db);
        db.prepare(`INSERT INTO samsat_regional_tax_rules (id, kode_provinsi, nama_provinsi, vehicle_type, service_slug) VALUES ('R1', '32', 'Jawa Barat', 'ALL', 'ALL')`).run();
        db.exec("PRAGMA wal_checkpoint(TRUNCATE);");
        db.close();

        // Take consistent pre-004 backup
        fs.copyFileSync(livePath, backupPath);

        const upgraded = new DatabaseSync(livePath);
        upgraded.exec("PRAGMA foreign_keys = ON;");
        runOpsenBbnkbMultiplierMigration(upgraded);
        upgraded.exec("CREATE INDEX idx_dep_bbnkb ON samsat_regional_tax_rules(opsen_bbnkb_multiplier);");

        // Dependent index blocks rollback safely
        assert.throws(() => rollbackOpsenBbnkbMultiplierMigration(upgraded), /ROLLBACK_BLOCKED_DEPENDENCY/);
        upgraded.exec("DROP INDEX idx_dep_bbnkb;");

        // Dependent view blocks rollback safely
        upgraded.exec("CREATE VIEW v_dep_bbnkb AS SELECT id, opsen_bbnkb_multiplier FROM samsat_regional_tax_rules;");
        assert.throws(() => rollbackOpsenBbnkbMultiplierMigration(upgraded), /ROLLBACK_BLOCKED_DEPENDENCY/);
        upgraded.exec("DROP VIEW v_dep_bbnkb;");

        // Dependent trigger blocks rollback safely
        upgraded.exec(`
          CREATE TRIGGER trg_dep_bbnkb AFTER UPDATE OF opsen_bbnkb_multiplier ON samsat_regional_tax_rules
          BEGIN SELECT 1; END;
        `);
        const safetyTrigger = inspectOpsenBbnkbRollbackSafety(upgraded);
        assert.strictEqual(safetyTrigger.safeToRollback, false);
        assert.ok(safetyTrigger.dependentTriggers.includes("trg_dep_bbnkb"));
        assert.throws(() => rollbackOpsenBbnkbMultiplierMigration(upgraded), /ROLLBACK_BLOCKED_DEPENDENCY/);
        upgraded.exec("DROP TRIGGER trg_dep_bbnkb;");

        // Unobstructed rollback succeeds with FK=0 & integrity_check=ok
        const rbRes = rollbackOpsenBbnkbMultiplierMigration(upgraded);
        assert.strictEqual(rbRes.rolledBack, true);
        assert.strictEqual(rbRes.hasColumnAfter, false);
        assert.strictEqual(rbRes.foreignKeyViolationsAfter, 0);
        assert.strictEqual(rbRes.integrityCheckOk, true);
        assert.ok(rbRes.safetyReport.consumerCompatibilityWarning.includes("upsertRegionalRule"));

        // Re-apply after rollback works cleanly
        const reapply = runOpsenBbnkbMultiplierMigration(upgraded);
        assert.strictEqual(reapply.applied, true);
        assert.strictEqual(reapply.columnAdded, true);
        upgraded.close();

        // Restore pre-004 backup
        fs.copyFileSync(backupPath, livePath);
        const restored = new DatabaseSync(livePath);
        const restoredPlan = planOpsenBbnkbMultiplierMigration(restored);
        assert.strictEqual(restoredPlan.action, "SAFE_TO_MIGRATE");
        assert.strictEqual(restoredPlan.hasColumnBefore, false);
        assert.strictEqual((restored.prepare("PRAGMA integrity_check(1)").get() as any).integrity_check, "ok");
        restored.close();
      } finally {
        fs.rmSync(tempDir, { recursive: true, force: true });
      }
    }

    // D.3 Concurrency Startup Test: 2 parallel OS worker processes booting against the SAME temp DB file
    {
      const tempDir = fs.mkdtempSync(path.join(os.tmpdir(), "sun89-2sc-concurrent-"));
      const sharedDbPath = path.join(tempDir, "concurrent_shared.sqlite");
      const workerScript = path.join(tempDir, "startup_worker.ts");
      const repoRoot = path.resolve(process.cwd());
      const initScript = `
        import { initDatabase, closeDb } from ${JSON.stringify(path.join(repoRoot, "server/src/database/db").replace(/\\/g, "/"))};
        import { seedMasterData } from ${JSON.stringify(path.join(repoRoot, "server/src/database/seed").replace(/\\/g, "/"))};
        const target = process.env.CONCURRENT_DB_PATH!;
        const database = initDatabase({ runSchema: true, targetPath: target });
        seedMasterData(database);
        closeDb();
      `;
      fs.writeFileSync(workerScript, initScript, "utf8");

      const runWorker = () =>
        new Promise<{ code: number | null; stderr: string }>((resolve) => {
          const child = spawn(
            process.execPath,
            ["--import", "tsx", workerScript],
            {
              cwd: repoRoot,
              env: {
                ...process.env,
                NODE_ENV: "development",
                SUN89_TEST_ISOLATED: "1",
                DB_PATH: sharedDbPath,
                CONCURRENT_DB_PATH: sharedDbPath,
              },
              stdio: ["ignore", "pipe", "pipe"],
            }
          );
          let stderr = "";
          child.stderr.on("data", (d) => (stderr += String(d)));
          child.on("close", (code) => resolve({ code, stderr }));
        });

      try {
        const [r1, r2] = await Promise.all([runWorker(), runWorker()]);
        assert.strictEqual(r1.code, 0, `Worker 1 failed: ${r1.stderr}`);
        assert.strictEqual(r2.code, 0, `Worker 2 failed: ${r2.stderr}`);

        const checkDb = new DatabaseSync(sharedDbPath);
        const validation = validateStartupSchemaIntegrity(checkDb);
        assert.strictEqual(validation.valid, true);
        const migCount = (checkDb.prepare("SELECT COUNT(*) AS cnt FROM schema_migrations WHERE id = ?").get(OPSEN_BBNKB_MULTIPLIER_MIGRATION_ID) as any).cnt;
        assert.strictEqual(migCount, 1);
        const rulesCount = (checkDb.prepare("SELECT COUNT(*) AS cnt FROM samsat_regional_tax_rules").get() as any).cnt;
        assert.strictEqual(rulesCount, 3, "Concurrent seeding must produce exact 3 regional rules without duplicates");
        assert.strictEqual((checkDb.prepare("PRAGMA integrity_check(1)").get() as any).integrity_check, "ok");
        assert.deepStrictEqual(checkDb.prepare("PRAGMA foreign_key_check").all(), []);
        checkDb.close();
      } finally {
        fs.rmSync(tempDir, { recursive: true, force: true });
      }
    }

    // D.4 Fail-closed OPDB path protection verification
    {
      const fakeRoot = fs.mkdtempSync(path.join(os.tmpdir(), "sun89-2sc-opguard-"));
      try {
        const fakeDataDir = path.join(fakeRoot, "server", "data");
        fs.mkdirSync(fakeDataDir, { recursive: true });
        const fakeOpDbPath = path.join(fakeDataDir, "database.sqlite");
        const fakeDb = new DatabaseSync(fakeOpDbPath);
        fakeDb.exec(`
          CREATE TABLE samsat_offices (id TEXT PRIMARY KEY, name TEXT NOT NULL, wilayah TEXT NOT NULL);
          CREATE TABLE samsat_regional_tax_rules (
            id TEXT PRIMARY KEY, kode_provinsi TEXT, nama_provinsi TEXT NOT NULL,
            samsat_id TEXT, vehicle_type TEXT NOT NULL DEFAULT 'ALL', service_slug TEXT NOT NULL DEFAULT 'ALL',
            pkb_split_ratio REAL, pkb_baru_multiplier REAL, opsen_pkb_multiplier REAL,
            bbn2_njkb_rate REAL, bbn2_pkb_fallback_ratio REAL, is_bbn2_exempt_default INTEGER,
            overdue_month_offset INTEGER, grace_days INTEGER, round_up_partial_month INTEGER NOT NULL DEFAULT 1,
            swdkllj_bbn_fee_split INTEGER, approval_status TEXT NOT NULL DEFAULT 'PENDING_APPROVAL',
            conflict_notes TEXT, is_active INTEGER NOT NULL DEFAULT 1, version INTEGER NOT NULL DEFAULT 1,
            updated_by TEXT, updated_at TEXT NOT NULL DEFAULT (datetime('now'))
          );
        `);
        assert.throws(
          () => runOpsenBbnkbMultiplierMigration(fakeDb, { projectRoot: fakeRoot }),
          /ISOLATED_DB_SAFETY_GUARD/
        );
        fakeDb.close();
      } finally {
        fs.rmSync(fakeRoot, { recursive: true, force: true });
      }
    }
  });
});
