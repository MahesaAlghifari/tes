/**
 * Phase 2S-A / 2S-C — Additive Regional Opsen BBNKB Multiplier Column Migration
 *
 * Scope strictly approved by system owner (Phase 2S-A Decision #1):
 * - Target: ONLY `samsat_regional_tax_rules` table
 * - Adds nullable column `opsen_bbnkb_multiplier REAL DEFAULT NULL`
 * - Leaves all existing regional rule rows `PENDING_APPROVAL` and `opsen_bbnkb_multiplier = NULL`
 *   without guessing or pre-approving any business percentage values.
 * - ZERO mutations to historical orders, snapshots, invoices, or payment records.
 *
 * Phase 2S-C Hardening:
 * - Registered as an explicit `MigrationDefinition` using canonical `migrationFramework.ts`
 *   tracking (`schema_migrations` with checksum, version_order, status, contract_json).
 * - Validates BOTH table existence and all required baseline columns before migrating.
 * - Validates existing column type (`REAL`), nullability (`notnull = 0`), and default (`NULL`)
 *   when `opsen_bbnkb_multiplier` already exists; flags structural drift as `NEEDS_REPAIR`
 *   without destructive auto-repair.
 * - Evaluates rollback dependencies (indexes, triggers, views, table constraints, SQLite version)
 *   and enforces `PRAGMA foreign_key_check` + `PRAGMA integrity_check` after rollback.
 *
 * SAFETY:
 * - Fails closed against OPDB (`server/data/database.sqlite`) unless caller explicitly passes
 *   `{ allowOperationalWrite: true }` after verified backup and owner approval.
 */

import { DatabaseSync } from "node:sqlite";
import { runInTransaction } from "../db";
import { assertOpenDatabaseIsNotOperational } from "../testing/isolatedDbHarness";
import {
  MigrationDefinition,
  RunMigrationsOptions,
  ensureSchemaMigrationsTable,
  rollbackMigration,
  runMigrations,
  runWithBusyRetry,
} from "./migrationFramework";
import { REGIONAL_TAX_RULES_BASELINE_COLUMNS } from "./2026-11-20-001-phase2g-ssot-foundation";

export const OPSEN_BBNKB_MULTIPLIER_MIGRATION_ID = "2026-12-02-004-opsen-bbnkb-multiplier";

export type MigrationActionStatus =
  | "SAFE_TO_MIGRATE"
  | "ALREADY_APPLIED"
  | "NEEDS_REPAIR"
  | "BLOCKED";

export type OpsenBbnkbSchemaState =
  | "MISSING_TARGET_TABLE"
  | "MISSING_BASELINE_COLUMNS"
  | "INVALID_COLUMN_DEFINITION"
  | "FAILED_MIGRATION_RECORD"
  | "APPLIED_RECORD_MISSING_COLUMN"
  | "SCHEMA_READY_UNTRACKED"
  | "READY_TO_ADD_COLUMN"
  | "APPLIED_AND_VALID";

export interface ColumnDefinitionInfo {
  name: string;
  type: string;
  notnull: number;
  dfltValue: string | null;
  pk: number;
}

export interface OpsenBbnkbMigrationPlan {
  action: MigrationActionStatus;
  schemaState: OpsenBbnkbSchemaState;
  alreadyAppliedInMigrations: boolean;
  migrationRecordStatus: "NONE" | "APPLIED" | "FAILED" | "ROLLED_BACK";
  regionalTableExists: boolean;
  missingBaselineColumns: string[];
  hasColumnBefore: boolean;
  columnDefinitionBefore: ColumnDefinitionInfo | null;
  columnDefinitionValid: boolean;
  rowCountBefore: number;
  blockingIssues: string[];
  repairReasons: string[];
  safeToProceed: boolean;
}

export interface OpsenBbnkbMigrationResult {
  dryRun: boolean;
  applied: boolean;
  alreadyApplied: boolean;
  columnAdded: boolean;
  action: MigrationActionStatus;
  planBefore: OpsenBbnkbMigrationPlan;
  hasColumnAfter: boolean;
  rowCountAfter: number;
  foreignKeyViolationsAfter: number;
  integrityCheckOk: boolean;
}

export interface OpsenBbnkbRollbackSafetyReport {
  safeToRollback: boolean;
  sqliteVersion: string;
  supportsDropColumn: boolean;
  hasColumnBefore: boolean;
  dependentIndexes: string[];
  dependentTriggers: string[];
  dependentViews: string[];
  dependentTableConstraints: string[];
  blockingIssues: string[];
  consumerCompatibilityWarning: string;
}

export interface OpsenBbnkbRollbackResult {
  rolledBack: boolean;
  hasColumnAfter: boolean;
  foreignKeyViolationsAfter: number;
  integrityCheckOk: boolean;
  safetyReport: OpsenBbnkbRollbackSafetyReport;
}

function tableExists(db: DatabaseSync, tableName: string): boolean {
  const row = db
    .prepare("SELECT name FROM sqlite_master WHERE type = 'table' AND name = ?")
    .get(tableName) as { name?: string } | undefined;
  return Boolean(row?.name);
}

function readTableColumns(db: DatabaseSync, tableName: string): ColumnDefinitionInfo[] {
  if (!tableExists(db, tableName)) return [];
  const rows = db.prepare(`PRAGMA table_info("${tableName}")`).all() as Array<{
    name: string;
    type: string;
    notnull: number;
    dflt_value: unknown;
    pk: number;
  }>;
  return rows.map((r) => ({
    name: String(r.name),
    type: String(r.type || ""),
    notnull: Number(r.notnull ?? 0),
    dfltValue: r.dflt_value === null || r.dflt_value === undefined ? null : String(r.dflt_value),
    pk: Number(r.pk ?? 0),
  }));
}

function isValidOpsenBbnkbColumnDefinition(col: ColumnDefinitionInfo | null): boolean {
  if (!col) return false;
  const normalizedType = col.type.trim().toUpperCase();
  const typeValid = normalizedType === "REAL";
  const nullableValid = col.notnull === 0 && col.pk === 0;
  const defaultValid =
    col.dfltValue === null || col.dfltValue.trim().toUpperCase() === "NULL";
  return typeValid && nullableValid && defaultValid;
}

function readMigrationTrackingState(
  db: DatabaseSync,
  migrationId: string
): { status: "NONE" | "APPLIED" | "FAILED" | "ROLLED_BACK"; errorMessage: string | null } {
  if (!tableExists(db, "schema_migrations")) {
    return { status: "NONE", errorMessage: null };
  }
  const cols = readTableColumns(db, "schema_migrations");
  const colNames = new Set(cols.map((c) => c.name.toLowerCase()));
  const hasStatus = colNames.has("status");
  const hasError = colNames.has("error_message");

  const sql = `SELECT id, ${hasStatus ? "status" : "'APPLIED' AS status"}, ${
    hasError ? "error_message" : "NULL AS error_message"
  } FROM schema_migrations WHERE id = ?`;

  const row = db.prepare(sql).get(migrationId) as
    | { id?: string; status?: string; error_message?: string | null }
    | undefined;
  if (!row) {
    return { status: "NONE", errorMessage: null };
  }
  const normalized = String(row.status || "APPLIED").trim().toUpperCase();
  const status =
    normalized === "FAILED"
      ? "FAILED"
      : normalized === "ROLLED_BACK"
        ? "ROLLED_BACK"
        : "APPLIED";
  return {
    status,
    errorMessage: row.error_message ? String(row.error_message) : null,
  };
}

function compareSemver(a: string, b: string): number {
  const pa = a.split(".").map((n) => parseInt(n, 10) || 0);
  const pb = b.split(".").map((n) => parseInt(n, 10) || 0);
  for (let i = 0; i < Math.max(pa.length, pb.length); i++) {
    const va = pa[i] ?? 0;
    const vb = pb[i] ?? 0;
    if (va !== vb) return va > vb ? 1 : -1;
  }
  return 0;
}

export function inspectOpsenBbnkbRollbackSafety(targetDb: DatabaseSync): OpsenBbnkbRollbackSafetyReport {
  const versionRow = targetDb.prepare("SELECT sqlite_version() AS ver").get() as { ver?: string } | undefined;
  const sqliteVersion = String(versionRow?.ver || "0.0.0");
  const supportsDropColumn = compareSemver(sqliteVersion, "3.35.0") >= 0;

  const consumerCompatibilityWarning =
    "PERINGATAN KOMPATIBILITAS BACKEND: dbSystemSettingsRepository.upsertRegionalRule (PUT /api/settings/ssot/regional-rules/:id) mereferensikan kolom opsen_bbnkb_multiplier. Jangan rollback kolom ini tanpa menurunkan kode aplikasi ke sebelum Phase 2S-A atau lakukan restore backup DB lengkap.";

  const blockingIssues: string[] = [];
  if (!supportsDropColumn) {
    blockingIssues.push(
      `SQLite versi ${sqliteVersion} tidak mendukung ALTER TABLE DROP COLUMN (butuh >= 3.35.0). Gunakan restore backup.`
    );
  }

  const cols = readTableColumns(targetDb, "samsat_regional_tax_rules");
  const hasColumnBefore = cols.some((c) => c.name === "opsen_bbnkb_multiplier");

  const dependentIndexes: string[] = [];
  if (tableExists(targetDb, "samsat_regional_tax_rules")) {
    const indexes = targetDb
      .prepare("SELECT name, sql FROM sqlite_master WHERE type = 'index' AND tbl_name = 'samsat_regional_tax_rules'")
      .all() as Array<{ name: string; sql: string | null }>;
    for (const idx of indexes) {
      const idxCols = targetDb.prepare(`PRAGMA index_xinfo("${idx.name}")`).all() as Array<{ name: string | null }>;
      const referencesViaCol = idxCols.some((c) => c.name === "opsen_bbnkb_multiplier");
      const referencesViaSql = Boolean(idx.sql && /\bopsen_bbnkb_multiplier\b/i.test(idx.sql));
      if (referencesViaCol || referencesViaSql) {
        dependentIndexes.push(idx.name);
      }
    }
  }

  const triggers = targetDb
    .prepare("SELECT name, sql FROM sqlite_master WHERE type = 'trigger' AND sql IS NOT NULL")
    .all() as Array<{ name: string; sql: string }>;
  const dependentTriggers = triggers
    .filter((tr) => /\bopsen_bbnkb_multiplier\b/i.test(tr.sql))
    .map((tr) => tr.name);

  const views = targetDb
    .prepare("SELECT name, sql FROM sqlite_master WHERE type = 'view' AND sql IS NOT NULL")
    .all() as Array<{ name: string; sql: string }>;
  const dependentViews = views
    .filter((v) => /\bopsen_bbnkb_multiplier\b/i.test(v.sql))
    .map((v) => v.name);

  const dependentTableConstraints: string[] = [];
  if (hasColumnBefore) {
    const tblRow = targetDb
      .prepare("SELECT sql FROM sqlite_master WHERE type = 'table' AND name = 'samsat_regional_tax_rules'")
      .get() as { sql?: string } | undefined;
    const tblSql = String(tblRow?.sql || "");
    const extraConstraintPattern = /\b(CHECK|UNIQUE|GENERATED\s+ALWAYS|REFERENCES)\b[^,\n)]*\bopsen_bbnkb_multiplier\b/i;
    const colInlineConstraintPattern = /\bopsen_bbnkb_multiplier\b[^,\n)]*\b(CHECK|UNIQUE|GENERATED\s+ALWAYS|REFERENCES|PRIMARY\s+KEY)\b/i;
    if (extraConstraintPattern.test(tblSql) || colInlineConstraintPattern.test(tblSql)) {
      dependentTableConstraints.push("samsat_regional_tax_rules(table_constraint)");
    }
  }

  if (dependentIndexes.length > 0) {
    blockingIssues.push(`Index dependen ditemukan pada opsen_bbnkb_multiplier: ${dependentIndexes.join(", ")}`);
  }
  if (dependentTriggers.length > 0) {
    blockingIssues.push(`Trigger dependen ditemukan pada opsen_bbnkb_multiplier: ${dependentTriggers.join(", ")}`);
  }
  if (dependentViews.length > 0) {
    blockingIssues.push(`View dependen ditemukan pada opsen_bbnkb_multiplier: ${dependentViews.join(", ")}`);
  }
  if (dependentTableConstraints.length > 0) {
    blockingIssues.push(
      `Constraint/expression dependen pada definisi tabel ditemukan: ${dependentTableConstraints.join(", ")}`
    );
  }

  return {
    safeToRollback: blockingIssues.length === 0,
    sqliteVersion,
    supportsDropColumn,
    hasColumnBefore,
    dependentIndexes,
    dependentTriggers,
    dependentViews,
    dependentTableConstraints,
    blockingIssues,
    consumerCompatibilityWarning,
  };
}

export function planOpsenBbnkbMultiplierMigration(targetDb: DatabaseSync): OpsenBbnkbMigrationPlan {
  const blockingIssues: string[] = [];
  const repairReasons: string[] = [];

  const regionalTableExists = tableExists(targetDb, "samsat_regional_tax_rules");
  const tracking = readMigrationTrackingState(targetDb, OPSEN_BBNKB_MULTIPLIER_MIGRATION_ID);
  const alreadyAppliedInMigrations = tracking.status === "APPLIED";

  if (!regionalTableExists) {
    blockingIssues.push(
      "Tabel samsat_regional_tax_rules tidak ditemukan pada database target. Jalankan migrasi fondasi SSOT '2026-11-20-001-phase2g-ssot-foundation' terlebih dahulu."
    );
    return {
      action: "BLOCKED",
      schemaState: "MISSING_TARGET_TABLE",
      alreadyAppliedInMigrations,
      migrationRecordStatus: tracking.status,
      regionalTableExists: false,
      missingBaselineColumns: [...REGIONAL_TAX_RULES_BASELINE_COLUMNS],
      hasColumnBefore: false,
      columnDefinitionBefore: null,
      columnDefinitionValid: false,
      rowCountBefore: 0,
      blockingIssues,
      repairReasons,
      safeToProceed: false,
    };
  }

  const cols = readTableColumns(targetDb, "samsat_regional_tax_rules");
  const colNames = new Set(cols.map((c) => c.name));
  const missingBaselineColumns = REGIONAL_TAX_RULES_BASELINE_COLUMNS.filter((c) => !colNames.has(c));

  const targetCol = cols.find((c) => c.name === "opsen_bbnkb_multiplier") ?? null;
  const hasColumnBefore = Boolean(targetCol);
  const columnDefinitionValid = hasColumnBefore ? isValidOpsenBbnkbColumnDefinition(targetCol) : false;

  const rowCountBefore = Number(
    (targetDb.prepare("SELECT COUNT(*) AS cnt FROM samsat_regional_tax_rules").get() as any)?.cnt || 0
  );

  if (tracking.status === "FAILED") {
    blockingIssues.push(
      `Migration '${OPSEN_BBNKB_MULTIPLIER_MIGRATION_ID}' berstatus FAILED sebelumnya (${tracking.errorMessage || "unknown error"}). Periksa & bersihkan status FAILED sebelum mengulang.`
    );
    return {
      action: "BLOCKED",
      schemaState: "FAILED_MIGRATION_RECORD",
      alreadyAppliedInMigrations: false,
      migrationRecordStatus: tracking.status,
      regionalTableExists: true,
      missingBaselineColumns,
      hasColumnBefore,
      columnDefinitionBefore: targetCol,
      columnDefinitionValid,
      rowCountBefore,
      blockingIssues,
      repairReasons,
      safeToProceed: false,
    };
  }

  if (missingBaselineColumns.length > 0) {
    const reason = `Struktur samsat_regional_tax_rules tidak lengkap; kolom baseline hilang: ${missingBaselineColumns.join(", ")}.`;
    repairReasons.push(reason);
    blockingIssues.push(reason);
    return {
      action: "NEEDS_REPAIR",
      schemaState: "MISSING_BASELINE_COLUMNS",
      alreadyAppliedInMigrations,
      migrationRecordStatus: tracking.status,
      regionalTableExists: true,
      missingBaselineColumns,
      hasColumnBefore,
      columnDefinitionBefore: targetCol,
      columnDefinitionValid,
      rowCountBefore,
      blockingIssues,
      repairReasons,
      safeToProceed: false,
    };
  }

  if (hasColumnBefore && !columnDefinitionValid) {
    const reason = `Kolom 'opsen_bbnkb_multiplier' memiliki definisi tidak sesuai: type='${targetCol?.type}', notnull=${targetCol?.notnull}, dflt=${targetCol?.dfltValue}. Diharapkan: type='REAL', nullable (notnull=0), default NULL.`;
    repairReasons.push(reason);
    blockingIssues.push(reason);
    return {
      action: "NEEDS_REPAIR",
      schemaState: "INVALID_COLUMN_DEFINITION",
      alreadyAppliedInMigrations,
      migrationRecordStatus: tracking.status,
      regionalTableExists: true,
      missingBaselineColumns: [],
      hasColumnBefore: true,
      columnDefinitionBefore: targetCol,
      columnDefinitionValid: false,
      rowCountBefore,
      blockingIssues,
      repairReasons,
      safeToProceed: false,
    };
  }

  if (alreadyAppliedInMigrations && !hasColumnBefore) {
    const reason = `Drift terdeteksi: schema_migrations mencatat '${OPSEN_BBNKB_MULTIPLIER_MIGRATION_ID}' sebagai APPLIED tetapi kolom 'opsen_bbnkb_multiplier' tidak ada pada samsat_regional_tax_rules.`;
    repairReasons.push(reason);
    blockingIssues.push(reason);
    return {
      action: "NEEDS_REPAIR",
      schemaState: "APPLIED_RECORD_MISSING_COLUMN",
      alreadyAppliedInMigrations: true,
      migrationRecordStatus: tracking.status,
      regionalTableExists: true,
      missingBaselineColumns: [],
      hasColumnBefore: false,
      columnDefinitionBefore: null,
      columnDefinitionValid: false,
      rowCountBefore,
      blockingIssues,
      repairReasons,
      safeToProceed: false,
    };
  }

  if (alreadyAppliedInMigrations && hasColumnBefore && columnDefinitionValid) {
    return {
      action: "ALREADY_APPLIED",
      schemaState: "APPLIED_AND_VALID",
      alreadyAppliedInMigrations: true,
      migrationRecordStatus: tracking.status,
      regionalTableExists: true,
      missingBaselineColumns: [],
      hasColumnBefore: true,
      columnDefinitionBefore: targetCol,
      columnDefinitionValid: true,
      rowCountBefore,
      blockingIssues: [],
      repairReasons: [],
      safeToProceed: true,
    };
  }

  if (hasColumnBefore && columnDefinitionValid) {
    repairReasons.push(
      "Kolom opsen_bbnkb_multiplier (REAL nullable) sudah ada namun belum tercatat di schema_migrations; migrasi akan merekonsiliasi tracking secara non-destruktif."
    );
    return {
      action: "SAFE_TO_MIGRATE",
      schemaState: "SCHEMA_READY_UNTRACKED",
      alreadyAppliedInMigrations: false,
      migrationRecordStatus: tracking.status,
      regionalTableExists: true,
      missingBaselineColumns: [],
      hasColumnBefore: true,
      columnDefinitionBefore: targetCol,
      columnDefinitionValid: true,
      rowCountBefore,
      blockingIssues: [],
      repairReasons,
      safeToProceed: true,
    };
  }

  return {
    action: "SAFE_TO_MIGRATE",
    schemaState: "READY_TO_ADD_COLUMN",
    alreadyAppliedInMigrations: false,
    migrationRecordStatus: tracking.status,
    regionalTableExists: true,
    missingBaselineColumns: [],
    hasColumnBefore: false,
    columnDefinitionBefore: null,
    columnDefinitionValid: false,
    rowCountBefore,
    blockingIssues: [],
    repairReasons: [],
    safeToProceed: true,
  };
}

export const OPSEN_BBNKB_MULTIPLIER_MIGRATION_DEF: MigrationDefinition = {
  id: OPSEN_BBNKB_MULTIPLIER_MIGRATION_ID,
  order: 40,
  name: "Phase 2S-A/2S-C: Add nullable opsen_bbnkb_multiplier to samsat_regional_tax_rules",
  purpose:
    "Phase 2S-A: Add nullable opsen_bbnkb_multiplier column to samsat_regional_tax_rules without modifying existing tax values, approval_status, or snapshots.",
  preconditions: [
    "Table samsat_regional_tax_rules exists with all baseline columns.",
    "Existing opsen_bbnkb_multiplier (if already provisioned prior to 2S-C) matches REAL nullable DEFAULT NULL.",
    "No unresolved FAILED migration state or APPLIED-with-missing-column drift.",
  ],
  schemaChanges: [
    "ALTER TABLE samsat_regional_tax_rules ADD COLUMN opsen_bbnkb_multiplier REAL DEFAULT NULL (when missing).",
  ],
  postconditions: [
    "samsat_regional_tax_rules contains opsen_bbnkb_multiplier with type REAL, notnull=0, default NULL.",
    "PRAGMA foreign_key_check reports zero newly introduced violations.",
  ],
  rollbackStrategy: {
    reversible: true,
    summary:
      "Drops opsen_bbnkb_multiplier via ALTER TABLE ... DROP COLUMN only after verifying zero dependent indexes/triggers/views/constraints and matching backend compatibility; prefer consistent backup restore in production.",
  },
  verificationTests: [
    "tests/fase2s-a-opsen-njkb-ssot.test.ts",
    "tests/fase2s-c-schema-migration-lifecycle.test.ts",
  ],
  requiresFkDisabled: false,

  checkPreconditions(targetDb: DatabaseSync, options?: RunMigrationsOptions): void {
    const plan = planOpsenBbnkbMultiplierMigration(targetDb);
    const retryingThisMigration = Boolean(
      options?.retryFailedIds?.includes(OPSEN_BBNKB_MULTIPLIER_MIGRATION_ID) &&
        plan.schemaState === "FAILED_MIGRATION_RECORD" &&
        plan.regionalTableExists &&
        plan.missingBaselineColumns.length === 0 &&
        (!plan.hasColumnBefore || plan.columnDefinitionValid)
    );
    if (!plan.safeToProceed && !retryingThisMigration) {
      throw new Error(
        `Migration '${OPSEN_BBNKB_MULTIPLIER_MIGRATION_ID}' [${plan.action}] blocked: ${plan.blockingIssues.join("; ")}`
      );
    }
  },

  up(targetDb: DatabaseSync): void {
    const cols = readTableColumns(targetDb, "samsat_regional_tax_rules");
    const existingCol = cols.find((c) => c.name === "opsen_bbnkb_multiplier") ?? null;
    if (!existingCol) {
      targetDb.exec(
        "ALTER TABLE samsat_regional_tax_rules ADD COLUMN opsen_bbnkb_multiplier REAL DEFAULT NULL;"
      );
    } else if (!isValidOpsenBbnkbColumnDefinition(existingCol)) {
      throw new Error(
        `[NEEDS_REPAIR] Kolom opsen_bbnkb_multiplier sudah ada dengan definisi tidak valid (type='${existingCol.type}', notnull=${existingCol.notnull}).`
      );
    }
  },

  checkPostconditions(targetDb: DatabaseSync): void {
    const cols = readTableColumns(targetDb, "samsat_regional_tax_rules");
    const addedCol = cols.find((c) => c.name === "opsen_bbnkb_multiplier") ?? null;
    if (!addedCol || !isValidOpsenBbnkbColumnDefinition(addedCol)) {
      throw new Error(
        `[POSTCONDITION_FAILED] Kolom opsen_bbnkb_multiplier tidak valid setelah migrasi '${OPSEN_BBNKB_MULTIPLIER_MIGRATION_ID}'.`
      );
    }
  },

  down(targetDb: DatabaseSync): void {
    const safety = inspectOpsenBbnkbRollbackSafety(targetDb);
    if (!safety.safeToRollback) {
      throw new Error(
        `[ROLLBACK_BLOCKED_DEPENDENCY] Rollback '${OPSEN_BBNKB_MULTIPLIER_MIGRATION_ID}' dibatalkan karena dependency aktif: ${safety.blockingIssues.join("; ")}. Gunakan restore backup konsisten.`
      );
    }
    if (safety.hasColumnBefore) {
      targetDb.exec("ALTER TABLE samsat_regional_tax_rules DROP COLUMN opsen_bbnkb_multiplier;");
    }
  },
};

export function runOpsenBbnkbMultiplierMigration(
  targetDb: DatabaseSync,
  options?: RunMigrationsOptions
): OpsenBbnkbMigrationResult {
  const dryRun = Boolean(options?.dryRun);
  if (!dryRun) {
    assertOpenDatabaseIsNotOperational(targetDb, {
      allowOperationalWrite: Boolean(options?.allowOperationalWrite),
      projectRoot: options?.projectRoot,
    });
  }

  const planBefore = planOpsenBbnkbMultiplierMigration(targetDb);
  const retryFailed = new Set(options?.retryFailedIds ?? []);
  const allowFailedRetry =
    planBefore.migrationRecordStatus === "FAILED" &&
    retryFailed.has(OPSEN_BBNKB_MULTIPLIER_MIGRATION_ID) &&
    planBefore.regionalTableExists &&
    planBefore.missingBaselineColumns.length === 0;

  if (!planBefore.safeToProceed && !allowFailedRetry) {
    throw new Error(
      `Migration '${OPSEN_BBNKB_MULTIPLIER_MIGRATION_ID}' [${planBefore.action}] blocked: ${planBefore.blockingIssues.join("; ")}`
    );
  }

  if (dryRun) {
    return {
      dryRun: true,
      applied: false,
      alreadyApplied: planBefore.action === "ALREADY_APPLIED",
      columnAdded: false,
      action: planBefore.action,
      planBefore,
      hasColumnAfter: planBefore.hasColumnBefore,
      rowCountAfter: planBefore.rowCountBefore,
      foreignKeyViolationsAfter: (targetDb.prepare("PRAGMA foreign_key_check").all() as any[]).length,
      integrityCheckOk:
        String(
          (targetDb.prepare("PRAGMA integrity_check(1)").get() as any)?.integrity_check || ""
        ).toLowerCase() === "ok",
    };
  }

  const fwResult = runMigrations(targetDb, [OPSEN_BBNKB_MULTIPLIER_MIGRATION_DEF], options);
  const wasAppliedNow = fwResult.appliedIds.includes(OPSEN_BBNKB_MULTIPLIER_MIGRATION_ID);
  const hasColAfter = readTableColumns(targetDb, "samsat_regional_tax_rules").some(
    (c) => c.name === "opsen_bbnkb_multiplier"
  );
  const postIntegrity = String(
    (targetDb.prepare("PRAGMA integrity_check(1)").get() as any)?.integrity_check || ""
  ).toLowerCase();

  return {
    dryRun: false,
    applied: wasAppliedNow,
    alreadyApplied: !wasAppliedNow && fwResult.skippedIds.includes(OPSEN_BBNKB_MULTIPLIER_MIGRATION_ID),
    columnAdded: wasAppliedNow && !planBefore.hasColumnBefore && hasColAfter,
    action: planBefore.action,
    planBefore,
    hasColumnAfter: hasColAfter,
    rowCountAfter: Number(
      (targetDb.prepare("SELECT COUNT(*) AS cnt FROM samsat_regional_tax_rules").get() as any)?.cnt || 0
    ),
    foreignKeyViolationsAfter: (targetDb.prepare("PRAGMA foreign_key_check").all() as any[]).length,
    integrityCheckOk: postIntegrity === "ok",
  };
}

export function rollbackOpsenBbnkbMultiplierMigration(
  targetDb: DatabaseSync,
  options?: { allowOperationalWrite?: boolean; projectRoot?: string }
): OpsenBbnkbRollbackResult {
  assertOpenDatabaseIsNotOperational(targetDb, {
    allowOperationalWrite: Boolean(options?.allowOperationalWrite),
    projectRoot: options?.projectRoot,
  });

  const safetyReport = inspectOpsenBbnkbRollbackSafety(targetDb);
  if (!tableExists(targetDb, "samsat_regional_tax_rules")) {
    return {
      rolledBack: false,
      hasColumnAfter: false,
      foreignKeyViolationsAfter: (targetDb.prepare("PRAGMA foreign_key_check").all() as any[]).length,
      integrityCheckOk:
        String(
          (targetDb.prepare("PRAGMA integrity_check(1)").get() as any)?.integrity_check || ""
        ).toLowerCase() === "ok",
      safetyReport,
    };
  }

  if (!safetyReport.safeToRollback) {
    throw new Error(
      `[ROLLBACK_BLOCKED_DEPENDENCY] Rollback '${OPSEN_BBNKB_MULTIPLIER_MIGRATION_ID}' dibatalkan: ${safetyReport.blockingIssues.join("; ")}`
    );
  }

  const tracking = readMigrationTrackingState(targetDb, OPSEN_BBNKB_MULTIPLIER_MIGRATION_ID);
  let rolledBack = false;

  if (tracking.status === "APPLIED") {
    ensureSchemaMigrationsTable(targetDb);
    const rb = rollbackMigration(targetDb, OPSEN_BBNKB_MULTIPLIER_MIGRATION_DEF, options);
    rolledBack = rb.rolledBack;
  } else if (safetyReport.hasColumnBefore) {
    runWithBusyRetry(targetDb, () => {
      runInTransaction(() => {
        OPSEN_BBNKB_MULTIPLIER_MIGRATION_DEF.down!(targetDb);
        rolledBack = true;
      }, targetDb);
    });
  }

  const fkViolationsAfter = (targetDb.prepare("PRAGMA foreign_key_check").all() as any[]).length;
  const postIntegrity = String(
    (targetDb.prepare("PRAGMA integrity_check(1)").get() as any)?.integrity_check || ""
  ).toLowerCase();

  return {
    rolledBack,
    hasColumnAfter: readTableColumns(targetDb, "samsat_regional_tax_rules").some(
      (c) => c.name === "opsen_bbnkb_multiplier"
    ),
    foreignKeyViolationsAfter: fkViolationsAfter,
    integrityCheckOk: postIntegrity === "ok" && fkViolationsAfter === 0,
    safetyReport: inspectOpsenBbnkbRollbackSafety(targetDb),
  };
}
