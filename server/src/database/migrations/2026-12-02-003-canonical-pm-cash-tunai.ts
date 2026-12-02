/**
 * Phase 2S — Approved Canonical Payment Method (`pm-cash`: 'Cash' -> 'Tunai') Migration
 *
 * Scope strictly approved by system owner:
 * - Target: ONLY `payment_methods` row where `id = 'pm-cash'`
 * - Verify row exists with `status = 'Aktif'` and `bank = 'Tunai'`
 * - Verify ZERO conflicting active `'Tunai'` or `'Cash'` rows (`id != 'pm-cash'`)
 * - Update ONLY `nama_metode`: `'Cash'` -> `'Tunai'` (preserving `id`, `bank`, `status`,
 *   `nama_rekening`, `nomor_rekening`, `created_at` identically)
 * - ZERO mutations to historical invoices, payments, orders, ledger, cashback, or snapshots.
 *
 * SAFETY:
 * - Fails closed against OPDB (`server/data/database.sqlite`) unless caller explicitly sets
 *   `{ allowOperationalWrite: true }` after verified consistent backup & owner approval.
 * - Never executed on server startup or against Staging.
 */

import { DatabaseSync } from "node:sqlite";
import { assertOpenDatabaseIsNotOperational } from "../testing/isolatedDbHarness";

export const CANONICAL_PM_CASH_TUNAI_MIGRATION_ID = "2026-12-02-003-canonical-pm-cash-tunai";

export interface CanonicalPmCashTunaiPlan {
  alreadyAppliedInMigrations: boolean;
  pmCashExists: boolean;
  pmCashBefore: {
    id: string;
    nama_metode: string;
    bank: string;
    nama_rekening: string | null;
    nomor_rekening: string | null;
    status: string;
  } | null;
  conflictingOtherRows: Array<{ id: string; nama_metode: string; bank: string; status: string }>;
  uniqueIndexPresent: boolean;
  blockingIssues: string[];
  safeToProceed: boolean;
}

export interface CanonicalPmCashTunaiResult {
  dryRun: boolean;
  applied: boolean;
  alreadyApplied: boolean;
  updatedRows: number;
  planBefore: CanonicalPmCashTunaiPlan;
  pmCashAfter: CanonicalPmCashTunaiPlan["pmCashBefore"];
  activeTunaiCountAfter: number;
  foreignKeyViolationsAfter: number;
  integrityCheckOk: boolean;
}

function tableExists(db: DatabaseSync, tableName: string): boolean {
  const row = db
    .prepare("SELECT name FROM sqlite_master WHERE type = 'table' AND name = ?")
    .get(tableName) as { name?: string } | undefined;
  return Boolean(row?.name);
}

function ensureSchemaMigrationsTable(db: DatabaseSync): void {
  db.exec(`
    CREATE TABLE IF NOT EXISTS schema_migrations (
      id TEXT PRIMARY KEY,
      applied_at TEXT NOT NULL DEFAULT (datetime('now')),
      description TEXT
    );
  `);
}

export function planCanonicalPmCashTunaiMigration(targetDb: DatabaseSync): CanonicalPmCashTunaiPlan {
  const blockingIssues: string[] = [];

  if (!tableExists(targetDb, "payment_methods")) {
    blockingIssues.push("Tabel payment_methods tidak ditemukan.");
    return {
      alreadyAppliedInMigrations: false,
      pmCashExists: false,
      pmCashBefore: null,
      conflictingOtherRows: [],
      uniqueIndexPresent: false,
      blockingIssues,
      safeToProceed: false,
    };
  }

  const alreadyAppliedInMigrations = tableExists(targetDb, "schema_migrations")
    ? Boolean(
        targetDb
          .prepare("SELECT id FROM schema_migrations WHERE id = ?")
          .get(CANONICAL_PM_CASH_TUNAI_MIGRATION_ID)
      )
    : false;

  const pmCashBefore = targetDb
    .prepare(
      "SELECT id, nama_metode, bank, nama_rekening, nomor_rekening, status FROM payment_methods WHERE id = 'pm-cash'"
    )
    .get() as CanonicalPmCashTunaiPlan["pmCashBefore"] | undefined;

  if (!pmCashBefore) {
    blockingIssues.push("Row master 'pm-cash' tidak ditemukan di payment_methods.");
  } else {
    if (pmCashBefore.status !== "Aktif") {
      blockingIssues.push(`Precondition gagal: status 'pm-cash' adalah '${pmCashBefore.status}', wajib 'Aktif'.`);
    }
    if (pmCashBefore.bank !== "Tunai") {
      blockingIssues.push(`Precondition gagal: bank 'pm-cash' adalah '${pmCashBefore.bank}', wajib 'Tunai'.`);
    }
    if (pmCashBefore.nama_metode !== "Cash" && pmCashBefore.nama_metode !== "Tunai") {
      blockingIssues.push(
        `Precondition gagal: nama_metode 'pm-cash' adalah '${pmCashBefore.nama_metode}', hanya menerima 'Cash' atau 'Tunai'.`
      );
    }
  }

  const conflictingOtherRows = targetDb
    .prepare(
      `SELECT id, nama_metode, bank, status FROM payment_methods
       WHERE id != 'pm-cash'
         AND status = 'Aktif'
         AND (LOWER(TRIM(nama_metode)) IN ('tunai', 'cash') OR LOWER(TRIM(bank)) IN ('tunai', 'cash'))`
    )
    .all() as Array<{ id: string; nama_metode: string; bank: string; status: string }>;

  if (conflictingOtherRows.length > 0) {
    blockingIssues.push(
      `Ditemukan ${conflictingOtherRows.length} row metode pembayaran aktif lain yang berpotensi konflik Tunai/Cash: ${conflictingOtherRows.map((r) => `${r.id}(${r.nama_metode})`).join(", ")}`
    );
  }

  const idxRows = targetDb.prepare("PRAGMA index_list(payment_methods)").all() as Array<{ name: string }>;
  const uniqueIndexPresent = idxRows.some((i) => i.name === "idx_payment_methods_tunai_active");

  return {
    alreadyAppliedInMigrations,
    pmCashExists: Boolean(pmCashBefore),
    pmCashBefore: pmCashBefore || null,
    conflictingOtherRows,
    uniqueIndexPresent,
    blockingIssues,
    safeToProceed: blockingIssues.length === 0,
  };
}

export function runCanonicalPmCashTunaiMigration(
  targetDb: DatabaseSync,
  options: { dryRun?: boolean; allowOperationalWrite?: boolean } = {}
): CanonicalPmCashTunaiResult {
  const dryRun = options.dryRun !== false;
  if (!dryRun && !options.allowOperationalWrite) {
    assertOpenDatabaseIsNotOperational(targetDb, { allowOperationalWrite: false });
  }

  const planBefore = planCanonicalPmCashTunaiMigration(targetDb);
  if (dryRun) {
    const activeTunaiCountAfter = tableExists(targetDb, "payment_methods")
      ? Number(
          (
            targetDb
              .prepare("SELECT COUNT(*) AS c FROM payment_methods WHERE nama_metode = 'Tunai' AND status = 'Aktif'")
              .get() as any
          )?.c || 0
        )
      : 0;
    return {
      dryRun: true,
      applied: false,
      alreadyApplied: planBefore.alreadyAppliedInMigrations,
      updatedRows: 0,
      planBefore,
      pmCashAfter: planBefore.pmCashBefore,
      activeTunaiCountAfter,
      foreignKeyViolationsAfter: 0,
      integrityCheckOk: true,
    };
  }

  if (!planBefore.safeToProceed) {
    throw new Error(`[CANONICAL_PM_CASH_TUNAI_BLOCKED] ${planBefore.blockingIssues.join(" | ")}`);
  }

  if (planBefore.alreadyAppliedInMigrations && planBefore.pmCashBefore?.nama_metode === "Tunai") {
    const activeTunaiCountAfter = Number(
      (
        targetDb
          .prepare("SELECT COUNT(*) AS c FROM payment_methods WHERE nama_metode = 'Tunai' AND status = 'Aktif'")
          .get() as any
      )?.c || 0
    );
    return {
      dryRun: false,
      applied: false,
      alreadyApplied: true,
      updatedRows: 0,
      planBefore,
      pmCashAfter: planBefore.pmCashBefore,
      activeTunaiCountAfter,
      foreignKeyViolationsAfter: 0,
      integrityCheckOk: true,
    };
  }

  ensureSchemaMigrationsTable(targetDb);
  let updatedRows = 0;

  targetDb.exec("BEGIN IMMEDIATE");
  try {
    if (planBefore.pmCashBefore?.nama_metode === "Cash") {
      const upd = targetDb
        .prepare(
          `UPDATE payment_methods
           SET nama_metode = 'Tunai', updated_at = datetime('now')
           WHERE id = 'pm-cash' AND nama_metode = 'Cash' AND bank = 'Tunai' AND status = 'Aktif'`
        )
        .run();
      updatedRows = Number(upd.changes || 0);
      if (updatedRows !== 1) {
        throw new Error(`[CANONICAL_PM_CASH_TUNAI_UPDATE_MISMATCH] Expected 1 updated row, got ${updatedRows}.`);
      }
    }

    targetDb.exec(`
      CREATE UNIQUE INDEX IF NOT EXISTS idx_payment_methods_tunai_active
        ON payment_methods(nama_metode)
        WHERE nama_metode = 'Tunai' AND status = 'Aktif';
    `);

    targetDb
      .prepare(
        `INSERT OR IGNORE INTO schema_migrations (id, description)
         VALUES (?, ?)`
      )
      .run(
        CANONICAL_PM_CASH_TUNAI_MIGRATION_ID,
        "Phase 2S: Canonicalize payment_methods pm-cash nama_metode from 'Cash' to 'Tunai' (bank='Tunai', status='Aktif' preserved)"
      );

    const pmCashAfter = targetDb
      .prepare(
        "SELECT id, nama_metode, bank, nama_rekening, nomor_rekening, status FROM payment_methods WHERE id = 'pm-cash'"
      )
      .get() as CanonicalPmCashTunaiPlan["pmCashBefore"];

    if (!pmCashAfter || pmCashAfter.nama_metode !== "Tunai" || pmCashAfter.bank !== "Tunai" || pmCashAfter.status !== "Aktif") {
      throw new Error(`[CANONICAL_PM_CASH_TUNAI_POSTCHECK_FAILED] Invalid pm-cash state after migration: ${JSON.stringify(pmCashAfter)}`);
    }

    const activeTunaiCountAfter = Number(
      (
        targetDb
          .prepare("SELECT COUNT(*) AS c FROM payment_methods WHERE nama_metode = 'Tunai' AND status = 'Aktif'")
          .get() as any
      )?.c || 0
    );
    if (activeTunaiCountAfter !== 1) {
      throw new Error(`[CANONICAL_PM_CASH_TUNAI_DUPLICATE] Expected exactly 1 active Tunai row, found ${activeTunaiCountAfter}.`);
    }

    const fkViolations = targetDb.prepare("PRAGMA foreign_key_check").all() as any[];
    if (fkViolations.length > 0) {
      throw new Error(`[CANONICAL_PM_CASH_TUNAI_FK_VIOLATION] Found ${fkViolations.length} FK violation(s).`);
    }

    targetDb.exec("COMMIT");

    const integrityRows = targetDb.prepare("PRAGMA integrity_check").all() as Array<{ integrity_check: string }>;
    const integrityCheckOk = integrityRows.length === 1 && integrityRows[0]?.integrity_check === "ok";

    return {
      dryRun: false,
      applied: true,
      alreadyApplied: false,
      updatedRows,
      planBefore,
      pmCashAfter,
      activeTunaiCountAfter,
      foreignKeyViolationsAfter: fkViolations.length,
      integrityCheckOk,
    };
  } catch (err) {
    try {
      targetDb.exec("ROLLBACK");
    } catch {}
    throw err;
  }
}
