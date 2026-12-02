/**
 * Phase 2S-C Canonical SSOT Schema Provisioning & Startup Validation Lifecycle
 *
 * Establishes one canonical path for:
 * 1. Schema DDL provisioning (`2026-11-20-001-phase2g-ssot-foundation` -> `2026-12-02-004-opsen-bbnkb-multiplier`)
 * 2. Canonical migration tracking (`schema_migrations` via `migrationFramework.ts`)
 * 3. Startup schema readiness validation (`validateStartupSchemaIntegrity`)
 *
 * Notice: Seed DML (`seedSsotBaselineData`) is strictly separated from schema migrations.
 */

import { DatabaseSync } from "node:sqlite";
import {
  MigrationDefinition,
  RunMigrationsOptions,
  RunMigrationsResult,
  inspectSchemaVersion,
  runMigrations,
} from "./migrationFramework";
import {
  FINANCE_INVOICES_SSOT_ADDITIVE_COLUMNS,
  INVOICE_PAYMENTS_SSOT_ADDITIVE_COLUMNS,
  PHASE2G_SSOT_FOUNDATION_MIGRATION_DEF,
  PHASE2G_SSOT_FOUNDATION_MIGRATION_ID,
  REGIONAL_TAX_RULES_BASELINE_COLUMNS,
  SERVICES_SSOT_ADDITIVE_COLUMNS,
  SYSTEM_SETTINGS_REQUIRED_COLUMNS,
} from "./2026-11-20-001-phase2g-ssot-foundation";
import {
  OPSEN_BBNKB_MULTIPLIER_MIGRATION_DEF,
  OPSEN_BBNKB_MULTIPLIER_MIGRATION_ID,
  planOpsenBbnkbMultiplierMigration,
} from "./2026-12-02-004-opsen-bbnkb-multiplier";

export const CANONICAL_SSOT_MIGRATIONS: readonly MigrationDefinition[] = [
  PHASE2G_SSOT_FOUNDATION_MIGRATION_DEF,
  OPSEN_BBNKB_MULTIPLIER_MIGRATION_DEF,
] as const;

export interface StartupSchemaValidationReport {
  valid: boolean;
  errors: string[];
  appliedMigrationIds: string[];
  failedMigrationIds: string[];
}

function tableExists(db: DatabaseSync, tableName: string): boolean {
  const row = db
    .prepare("SELECT name FROM sqlite_master WHERE type = 'table' AND name = ?")
    .get(tableName) as { name?: string } | undefined;
  return Boolean(row?.name);
}

function getColumnSet(db: DatabaseSync, tableName: string): Set<string> {
  if (!tableExists(db, tableName)) return new Set();
  const cols = db.prepare(`PRAGMA table_info("${tableName}")`).all() as Array<{ name: string }>;
  return new Set(cols.map((c) => c.name));
}

export function runCanonicalSsotMigrations(
  targetDb: DatabaseSync,
  options?: RunMigrationsOptions
): RunMigrationsResult {
  return runMigrations(targetDb, CANONICAL_SSOT_MIGRATIONS, options);
}

/**
 * Validates that all required schema objects, SSOT tables/columns, and canonical
 * migration records are consistent before the application marks startup ready.
 */
export function inspectStartupSchemaIntegrity(targetDb: DatabaseSync): StartupSchemaValidationReport {
  const errors: string[] = [];

  const requiredTables = [
    "services",
    "samsat_offices",
    "orders",
    "finance_invoices",
    "invoice_payments",
    "payment_methods",
    "system_settings",
    "samsat_regional_tax_rules",
    "schema_migrations",
  ];

  for (const tbl of requiredTables) {
    if (!tableExists(targetDb, tbl)) {
      errors.push(`Tabel wajib '${tbl}' tidak ditemukan (pastikan initializeSchema dan migrasi SSOT telah berjalan).`);
    }
  }

  let appliedMigrationIds: string[] = [];
  let failedMigrationIds: string[] = [];

  if (tableExists(targetDb, "schema_migrations")) {
    const versionInfo = inspectSchemaVersion(targetDb, CANONICAL_SSOT_MIGRATIONS);
    appliedMigrationIds = versionInfo.appliedIds;
    failedMigrationIds = versionInfo.failedRecords.map((r) => `${r.id}: ${r.errorMessage || "FAILED"}`);

    if (versionInfo.failedRecords.length > 0) {
      errors.push(
        `Terdapat migrasi berstatus FAILED di schema_migrations: ${failedMigrationIds.join("; ")}.`
      );
    }

    for (const requiredMigId of [
      PHASE2G_SSOT_FOUNDATION_MIGRATION_ID,
      OPSEN_BBNKB_MULTIPLIER_MIGRATION_ID,
    ]) {
      if (!versionInfo.appliedIds.includes(requiredMigId)) {
        errors.push(
          `Migrasi kanonik wajib '${requiredMigId}' belum berstatus APPLIED di schema_migrations.`
        );
      }
    }
  }

  if (tableExists(targetDb, "system_settings")) {
    const ssCols = getColumnSet(targetDb, "system_settings");
    const missingSs = SYSTEM_SETTINGS_REQUIRED_COLUMNS.filter((c) => !ssCols.has(c));
    if (missingSs.length > 0) {
      errors.push(
        `[${PHASE2G_SSOT_FOUNDATION_MIGRATION_ID}] Kolom system_settings tidak lengkap: ${missingSs.join(", ")}.`
      );
    }
  }

  if (tableExists(targetDb, "samsat_regional_tax_rules")) {
    const regCols = getColumnSet(targetDb, "samsat_regional_tax_rules");
    const missingReg = REGIONAL_TAX_RULES_BASELINE_COLUMNS.filter((c) => !regCols.has(c));
    if (missingReg.length > 0) {
      errors.push(
        `[${PHASE2G_SSOT_FOUNDATION_MIGRATION_ID}] Kolom baseline samsat_regional_tax_rules hilang: ${missingReg.join(", ")}.`
      );
    }

    const plan004 = planOpsenBbnkbMultiplierMigration(targetDb);
    if (plan004.action !== "ALREADY_APPLIED") {
      errors.push(
        `[${OPSEN_BBNKB_MULTIPLIER_MIGRATION_ID}] Validasi pasca-migrasi gagal (action=${plan004.action}, state=${plan004.schemaState}): ${plan004.blockingIssues.join("; ") || "kolom opsen_bbnkb_multiplier atau tracking belum konsisten"}.`
      );
    }
  }

  if (tableExists(targetDb, "services")) {
    const svcCols = getColumnSet(targetDb, "services");
    const missingSvc = SERVICES_SSOT_ADDITIVE_COLUMNS.map((c) => c.name).filter((c) => !svcCols.has(c));
    if (missingSvc.length > 0) {
      errors.push(`[${PHASE2G_SSOT_FOUNDATION_MIGRATION_ID}] Kolom SSOT services hilang: ${missingSvc.join(", ")}.`);
    }
  }

  if (tableExists(targetDb, "finance_invoices")) {
    const invCols = getColumnSet(targetDb, "finance_invoices");
    const missingInv = FINANCE_INVOICES_SSOT_ADDITIVE_COLUMNS.map((c) => c.name).filter((c) => !invCols.has(c));
    if (missingInv.length > 0) {
      errors.push(`[${PHASE2G_SSOT_FOUNDATION_MIGRATION_ID}] Kolom SSOT finance_invoices hilang: ${missingInv.join(", ")}.`);
    }
  }

  if (tableExists(targetDb, "invoice_payments")) {
    const payCols = getColumnSet(targetDb, "invoice_payments");
    const missingPay = INVOICE_PAYMENTS_SSOT_ADDITIVE_COLUMNS.map((c) => c.name).filter((c) => !payCols.has(c));
    if (missingPay.length > 0) {
      errors.push(`[${PHASE2G_SSOT_FOUNDATION_MIGRATION_ID}] Kolom SSOT invoice_payments hilang: ${missingPay.join(", ")}.`);
    }
  }

  return {
    valid: errors.length === 0,
    errors,
    appliedMigrationIds,
    failedMigrationIds,
  };
}

export function validateStartupSchemaIntegrity(targetDb: DatabaseSync): StartupSchemaValidationReport {
  const report = inspectStartupSchemaIntegrity(targetDb);
  if (!report.valid) {
    throw new Error(
      `[STARTUP_SCHEMA_VALIDATION_FAILED] Schema database tidak valid untuk memulai aplikasi: ${report.errors.join(" | ")}`
    );
  }
  return report;
}
