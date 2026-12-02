/**
 * Phase 2G / 2S-C Canonical SSOT Foundation Migration
 *
 * Separates SSOT schema provisioning (DDL) cleanly from runtime data access and seeding:
 * - Provisions `system_settings` + indexes
 * - Provisions `samsat_regional_tax_rules` BASELINE (pre-004: WITHOUT `opsen_bbnkb_multiplier`) + indexes
 *   so that `2026-12-02-004-opsen-bbnkb-multiplier` serves as the SINGLE canonical migration adding
 *   `opsen_bbnkb_multiplier` on both fresh and legacy databases.
 * - Provisions additive SLA/template columns on `services` and audit/quarantine flags on
 *   `finance_invoices` & `invoice_payments` without hidden unrecorded DDL.
 */

import { DatabaseSync } from "node:sqlite";
import {
  MigrationDefinition,
  RunMigrationsOptions,
  RunMigrationsResult,
  runMigrations,
} from "./migrationFramework";

export const PHASE2G_SSOT_FOUNDATION_MIGRATION_ID = "2026-11-20-001-phase2g-ssot-foundation";

export const SYSTEM_SETTINGS_REQUIRED_COLUMNS = [
  "key",
  "value_json",
  "value_type",
  "category",
  "label",
  "description",
  "approval_status",
  "conflict_notes",
  "is_active",
  "version",
  "updated_by",
  "updated_at",
] as const;

export const REGIONAL_TAX_RULES_BASELINE_COLUMNS = [
  "id",
  "kode_provinsi",
  "nama_provinsi",
  "samsat_id",
  "vehicle_type",
  "service_slug",
  "pkb_split_ratio",
  "pkb_baru_multiplier",
  "opsen_pkb_multiplier",
  "bbn2_njkb_rate",
  "bbn2_pkb_fallback_ratio",
  "is_bbn2_exempt_default",
  "overdue_month_offset",
  "grace_days",
  "round_up_partial_month",
  "swdkllj_bbn_fee_split",
  "approval_status",
  "conflict_notes",
  "is_active",
  "version",
  "updated_by",
  "updated_at",
] as const;

export const SERVICES_SSOT_ADDITIVE_COLUMNS: ReadonlyArray<{ name: string; ddl: string }> = [
  { name: "estimasi_hari_min", ddl: "ALTER TABLE services ADD COLUMN estimasi_hari_min INTEGER DEFAULT NULL;" },
  { name: "estimasi_hari_max", ddl: "ALTER TABLE services ADD COLUMN estimasi_hari_max INTEGER DEFAULT NULL;" },
  { name: "estimasi_durasi_label", ddl: "ALTER TABLE services ADD COLUMN estimasi_durasi_label TEXT DEFAULT NULL;" },
  { name: "estimation_template_r4_id", ddl: "ALTER TABLE services ADD COLUMN estimation_template_r4_id TEXT DEFAULT NULL;" },
  { name: "estimation_template_r2_id", ddl: "ALTER TABLE services ADD COLUMN estimation_template_r2_id TEXT DEFAULT NULL;" },
];

export const FINANCE_INVOICES_SSOT_ADDITIVE_COLUMNS: ReadonlyArray<{ name: string; ddl: string }> = [
  { name: "is_quarantined", ddl: "ALTER TABLE finance_invoices ADD COLUMN is_quarantined INTEGER NOT NULL DEFAULT 0;" },
  { name: "quarantine_reason", ddl: "ALTER TABLE finance_invoices ADD COLUMN quarantine_reason TEXT DEFAULT NULL;" },
];

export const INVOICE_PAYMENTS_SSOT_ADDITIVE_COLUMNS: ReadonlyArray<{ name: string; ddl: string }> = [
  { name: "is_legacy_exempt", ddl: "ALTER TABLE invoice_payments ADD COLUMN is_legacy_exempt INTEGER NOT NULL DEFAULT 0;" },
];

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

function assertTableBaselineColumns(db: DatabaseSync, tableName: string, requiredCols: readonly string[]): void {
  if (!tableExists(db, tableName)) {
    throw new Error(`[SSOT_FOUNDATION_POSTCONDITION_FAILED] Tabel '${tableName}' tidak ditemukan.`);
  }
  const actualCols = getColumnSet(db, tableName);
  const missing = requiredCols.filter((c) => !actualCols.has(c));
  if (missing.length > 0) {
    throw new Error(
      `[SSOT_FOUNDATION_NEEDS_REPAIR] Tabel '${tableName}' kehilangan kolom baseline: ${missing.join(", ")}.`
    );
  }
}

export const PHASE2G_SSOT_FOUNDATION_MIGRATION_DEF: MigrationDefinition = {
  id: PHASE2G_SSOT_FOUNDATION_MIGRATION_ID,
  order: 20,
  name: "Phase 2G SSOT Foundation Schema (system_settings, samsat_regional_tax_rules, SSOT metadata columns)",
  purpose:
    "Provision SSOT tables and additive governance columns cleanly in schema_migrations without hidden startup DDL or embedded seeding.",
  preconditions: [
    "Prerequisite reference table `samsat_offices` exists for `samsat_regional_tax_rules.samsat_id` FK.",
    "Any pre-existing `system_settings` or `samsat_regional_tax_rules` table contains all baseline columns.",
  ],
  schemaChanges: [
    "CREATE TABLE IF NOT EXISTS system_settings (+ idx_system_settings_category, idx_system_settings_approval).",
    "CREATE TABLE IF NOT EXISTS samsat_regional_tax_rules baseline pre-004 (+ idx_regional_rules_prov, idx_regional_rules_samsat).",
    "Additive SLA/template columns on services; quarantine/exempt flags on finance_invoices & invoice_payments.",
  ],
  postconditions: [
    "system_settings & samsat_regional_tax_rules exist with all baseline columns and indexes.",
    "Additive columns exist on services, finance_invoices, and invoice_payments when those core tables exist.",
    "PRAGMA foreign_key_check reports zero newly introduced violations.",
  ],
  rollbackStrategy: {
    reversible: false,
    reason:
      "Provisions foundational SSOT tables and governance audit flags required by application startup; roll back via verified pre-upgrade database backup.",
  },
  verificationTests: ["tests/fase2s-c-schema-migration-lifecycle.test.ts"],
  requiresFkDisabled: false,

  checkPreconditions(targetDb: DatabaseSync): void {
    if (!tableExists(targetDb, "samsat_offices")) {
      throw new Error(
        "[SSOT_FOUNDATION_BLOCKED] Tabel prasyarat 'samsat_offices' belum ada pada database target; tidak dapat membuat FK samsat_regional_tax_rules."
      );
    }
    if (tableExists(targetDb, "system_settings")) {
      assertTableBaselineColumns(targetDb, "system_settings", SYSTEM_SETTINGS_REQUIRED_COLUMNS);
    }
    if (tableExists(targetDb, "samsat_regional_tax_rules")) {
      assertTableBaselineColumns(targetDb, "samsat_regional_tax_rules", REGIONAL_TAX_RULES_BASELINE_COLUMNS);
    }
  },

  up(targetDb: DatabaseSync): void {
    targetDb.exec(`
      CREATE TABLE IF NOT EXISTS system_settings (
        key TEXT PRIMARY KEY,
        value_json TEXT NOT NULL,
        value_type TEXT NOT NULL CHECK(value_type IN ('number', 'boolean', 'string', 'json')),
        category TEXT NOT NULL,
        label TEXT NOT NULL,
        description TEXT,
        approval_status TEXT NOT NULL DEFAULT 'APPROVED' CHECK(approval_status IN ('APPROVED', 'PENDING_APPROVAL')),
        conflict_notes TEXT,
        is_active INTEGER NOT NULL DEFAULT 1 CHECK(is_active IN (0, 1)),
        version INTEGER NOT NULL DEFAULT 1,
        updated_by TEXT,
        updated_at TEXT NOT NULL DEFAULT (datetime('now'))
      );

      CREATE INDEX IF NOT EXISTS idx_system_settings_category ON system_settings(category);
      CREATE INDEX IF NOT EXISTS idx_system_settings_approval ON system_settings(approval_status);

      CREATE TABLE IF NOT EXISTS samsat_regional_tax_rules (
        id TEXT PRIMARY KEY,
        kode_provinsi TEXT,
        nama_provinsi TEXT NOT NULL,
        samsat_id TEXT REFERENCES samsat_offices(id) ON DELETE CASCADE,
        vehicle_type TEXT NOT NULL DEFAULT 'ALL' CHECK(vehicle_type IN ('ALL', 'Mobil', 'Motor')),
        service_slug TEXT NOT NULL DEFAULT 'ALL',
        pkb_split_ratio REAL DEFAULT NULL,
        pkb_baru_multiplier REAL DEFAULT NULL,
        opsen_pkb_multiplier REAL DEFAULT NULL,
        bbn2_njkb_rate REAL DEFAULT NULL,
        bbn2_pkb_fallback_ratio REAL DEFAULT NULL,
        is_bbn2_exempt_default INTEGER DEFAULT NULL CHECK(is_bbn2_exempt_default IN (0, 1)),
        overdue_month_offset INTEGER DEFAULT NULL,
        grace_days INTEGER DEFAULT NULL,
        round_up_partial_month INTEGER NOT NULL DEFAULT 1 CHECK(round_up_partial_month IN (0, 1)),
        swdkllj_bbn_fee_split INTEGER DEFAULT NULL,
        approval_status TEXT NOT NULL DEFAULT 'PENDING_APPROVAL' CHECK(approval_status IN ('APPROVED', 'PENDING_APPROVAL')),
        conflict_notes TEXT,
        is_active INTEGER NOT NULL DEFAULT 1 CHECK(is_active IN (0, 1)),
        version INTEGER NOT NULL DEFAULT 1,
        updated_by TEXT,
        updated_at TEXT NOT NULL DEFAULT (datetime('now'))
      );

      CREATE INDEX IF NOT EXISTS idx_regional_rules_prov ON samsat_regional_tax_rules(kode_provinsi, nama_provinsi);
      CREATE INDEX IF NOT EXISTS idx_regional_rules_samsat ON samsat_regional_tax_rules(samsat_id);
    `);

    const applyAdditiveSet = (tableName: string, cols: ReadonlyArray<{ name: string; ddl: string }>) => {
      if (!tableExists(targetDb, tableName)) return;
      const existing = getColumnSet(targetDb, tableName);
      for (const col of cols) {
        if (!existing.has(col.name)) {
          targetDb.exec(col.ddl);
        }
      }
    };

    applyAdditiveSet("services", SERVICES_SSOT_ADDITIVE_COLUMNS);
    applyAdditiveSet("finance_invoices", FINANCE_INVOICES_SSOT_ADDITIVE_COLUMNS);
    applyAdditiveSet("invoice_payments", INVOICE_PAYMENTS_SSOT_ADDITIVE_COLUMNS);
  },

  checkPostconditions(targetDb: DatabaseSync): void {
    assertTableBaselineColumns(targetDb, "system_settings", SYSTEM_SETTINGS_REQUIRED_COLUMNS);
    assertTableBaselineColumns(targetDb, "samsat_regional_tax_rules", REGIONAL_TAX_RULES_BASELINE_COLUMNS);
    if (tableExists(targetDb, "services")) {
      assertTableBaselineColumns(
        targetDb,
        "services",
        SERVICES_SSOT_ADDITIVE_COLUMNS.map((c) => c.name)
      );
    }
    if (tableExists(targetDb, "finance_invoices")) {
      assertTableBaselineColumns(
        targetDb,
        "finance_invoices",
        FINANCE_INVOICES_SSOT_ADDITIVE_COLUMNS.map((c) => c.name)
      );
    }
    if (tableExists(targetDb, "invoice_payments")) {
      assertTableBaselineColumns(
        targetDb,
        "invoice_payments",
        INVOICE_PAYMENTS_SSOT_ADDITIVE_COLUMNS.map((c) => c.name)
      );
    }
  },
};

export function runPhase2gSsotFoundationMigration(
  targetDb: DatabaseSync,
  options?: RunMigrationsOptions
): RunMigrationsResult {
  return runMigrations(targetDb, [PHASE2G_SSOT_FOUNDATION_MIGRATION_DEF], options);
}
