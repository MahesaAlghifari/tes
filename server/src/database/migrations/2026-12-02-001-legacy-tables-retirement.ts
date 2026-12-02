/**
 * Phase 2O — Prepared-Not-Executed Legacy SQL Tables Controlled Retirement Migration
 * Target legacy tables:
 *   - `biaya_layanan`
 *   - `harga_dasar_samsat`
 *   - `aturan_estimasi`
 *
 * SAFETY:
 * - Prepared & validated in disposable databases ONLY; NOT executed on server startup.
 * - Fails closed against operational DB (`server/data/database.sqlite`) unless caller
 *   explicitly passes `{ allowOperationalWrite: true }` after SPV/owner approval & backup.
 * - Archives full DDL, index DDLs, and row snapshots inside `_archive_phase2o_legacy_tables`
 *   prior to DROP TABLE so rollback (`down`) restores exact structure and historical rows.
 */

import { DatabaseSync } from "node:sqlite";
import { assertOpenDatabaseIsNotOperational } from "../testing/isolatedDbHarness";

export const LEGACY_TABLES_RETIREMENT_MIGRATION_ID = "2026-12-02-001-legacy-tables-retirement";

export const LEGACY_TABLES_TO_RETIRE = [
  "biaya_layanan",
  "harga_dasar_samsat",
  "aturan_estimasi",
] as const;

export type LegacyRetiredTableName = (typeof LEGACY_TABLES_TO_RETIRE)[number];

export interface LegacyTablePreconditionEntry {
  tableName: LegacyRetiredTableName;
  exists: boolean;
  rowCount: number;
  inboundFkCount: number;
  outboundFkCount: number;
  indexCount: number;
  referencingViewCount: number;
  referencingTriggerCount: number;
}

export interface LegacyTablesRetirementPlan {
  alreadyAppliedInMigrations: boolean;
  tables: LegacyTablePreconditionEntry[];
  presentTables: LegacyRetiredTableName[];
  blockingIssues: string[];
  safeToProceed: boolean;
}

export interface LegacyTablesRetirementResult {
  dryRun: boolean;
  applied: boolean;
  alreadyApplied: boolean;
  planBefore: LegacyTablesRetirementPlan;
  archivedTables: Array<{ tableName: LegacyRetiredTableName; rowCount: number }>;
  droppedTables: LegacyRetiredTableName[];
  foreignKeyViolationsAfter: number;
  integrityCheckOk: boolean;
}

export interface LegacyTablesRollbackResult {
  rolledBack: boolean;
  restoredTables: Array<{ tableName: string; restoredRowCount: number }>;
  foreignKeyViolationsAfter: number;
  integrityCheckOk: boolean;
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

function listAllTableNames(db: DatabaseSync): string[] {
  const rows = db
    .prepare("SELECT name FROM sqlite_master WHERE type = 'table' AND name NOT LIKE 'sqlite_%'")
    .all() as Array<{ name: string }>;
  return rows.map((r) => r.name);
}

export function planLegacyTablesRetirement(targetDb: DatabaseSync): LegacyTablesRetirementPlan {
  const allTables = listAllTableNames(targetDb);
  const allTableSet = new Set(allTables);
  const hasSchemaMigrations = allTableSet.has("schema_migrations");
  const alreadyAppliedInMigrations = hasSchemaMigrations
    ? Boolean(
        targetDb
          .prepare("SELECT id FROM schema_migrations WHERE id = ?")
          .get(LEGACY_TABLES_RETIREMENT_MIGRATION_ID)
      )
    : false;

  const tables: LegacyTablePreconditionEntry[] = [];
  const presentTables: LegacyRetiredTableName[] = [];
  const blockingIssues: string[] = [];

  for (const tbl of LEGACY_TABLES_TO_RETIRE) {
    const exists = allTableSet.has(tbl);
    if (!exists) {
      tables.push({
        tableName: tbl,
        exists: false,
        rowCount: 0,
        inboundFkCount: 0,
        outboundFkCount: 0,
        indexCount: 0,
        referencingViewCount: 0,
        referencingTriggerCount: 0,
      });
      continue;
    }

    presentTables.push(tbl);
    const cntRow = targetDb.prepare(`SELECT COUNT(*) AS c FROM "${tbl}"`).get() as { c: number };
    const outFks = targetDb.prepare(`PRAGMA foreign_key_list("${tbl}")`).all() as any[];

    let inboundFkCount = 0;
    for (const candidateChild of allTables) {
      if (candidateChild.startsWith("_archive_phase2o_")) continue;
      const childFks = targetDb.prepare(`PRAGMA foreign_key_list("${candidateChild}")`).all() as any[];
      for (const fk of childFks) {
        if (fk.table === tbl) {
          inboundFkCount++;
          blockingIssues.push(`Inbound FK ditemukan dari '${candidateChild}.${fk.from}' ke '${tbl}.${fk.to}'.`);
        }
      }
    }

    const idxs = targetDb
      .prepare("SELECT name, sql FROM sqlite_master WHERE type = 'index' AND tbl_name = ? AND sql IS NOT NULL")
      .all(tbl) as Array<{ name: string; sql: string }>;
    const views = targetDb
      .prepare("SELECT name FROM sqlite_master WHERE type = 'view' AND sql LIKE ?")
      .all(`%${tbl}%`) as Array<{ name: string }>;
    const trigs = targetDb
      .prepare("SELECT name FROM sqlite_master WHERE type = 'trigger' AND (tbl_name = ? OR sql LIKE ?)")
      .all(tbl, `%${tbl}%`) as Array<{ name: string }>;

    if (views.length > 0) {
      blockingIssues.push(`View masih mereferensikan '${tbl}': ${views.map((v) => v.name).join(", ")}.`);
    }
    if (trigs.length > 0) {
      blockingIssues.push(`Trigger masih mereferensikan '${tbl}': ${trigs.map((t) => t.name).join(", ")}.`);
    }

    tables.push({
      tableName: tbl,
      exists: true,
      rowCount: Number(cntRow?.c || 0),
      inboundFkCount,
      outboundFkCount: outFks.length,
      indexCount: idxs.length,
      referencingViewCount: views.length,
      referencingTriggerCount: trigs.length,
    });
  }

  return {
    alreadyAppliedInMigrations,
    tables,
    presentTables,
    blockingIssues,
    safeToProceed: blockingIssues.length === 0,
  };
}

export function runLegacyTablesRetirementMigration(
  targetDb: DatabaseSync,
  options: {
    dryRun?: boolean;
    allowOperationalWrite?: boolean;
  } = {}
): LegacyTablesRetirementResult {
  const dryRun = options.dryRun !== false;
  if (!dryRun && !options.allowOperationalWrite) {
    assertOpenDatabaseIsNotOperational(targetDb, { allowOperationalWrite: false });
  }

  const planBefore = planLegacyTablesRetirement(targetDb);
  if (dryRun) {
    return {
      dryRun: true,
      applied: false,
      alreadyApplied: planBefore.alreadyAppliedInMigrations,
      planBefore,
      archivedTables: [],
      droppedTables: [],
      foreignKeyViolationsAfter: 0,
      integrityCheckOk: true,
    };
  }

  if (!planBefore.safeToProceed) {
    throw new Error(`[LEGACY_RETIREMENT_BLOCKED] ${planBefore.blockingIssues.join(" | ")}`);
  }

  if (planBefore.alreadyAppliedInMigrations && planBefore.presentTables.length === 0) {
    return {
      dryRun: false,
      applied: false,
      alreadyApplied: true,
      planBefore,
      archivedTables: [],
      droppedTables: [],
      foreignKeyViolationsAfter: 0,
      integrityCheckOk: true,
    };
  }

  ensureSchemaMigrationsTable(targetDb);
  const archivedTables: Array<{ tableName: LegacyRetiredTableName; rowCount: number }> = [];
  const droppedTables: LegacyRetiredTableName[] = [];

  targetDb.exec("BEGIN IMMEDIATE");
  try {
    targetDb.exec(`
      CREATE TABLE IF NOT EXISTS _archive_phase2o_legacy_tables (
        table_name TEXT PRIMARY KEY,
        ddl_sql TEXT NOT NULL,
        indexes_sql_json TEXT NOT NULL,
        rows_json TEXT NOT NULL,
        row_count INTEGER NOT NULL,
        archived_at TEXT NOT NULL DEFAULT (datetime('now'))
      );
    `);

    const insertArchiveStmt = targetDb.prepare(`
      INSERT INTO _archive_phase2o_legacy_tables (table_name, ddl_sql, indexes_sql_json, rows_json, row_count, archived_at)
      VALUES (?, ?, ?, ?, ?, datetime('now'))
      ON CONFLICT(table_name) DO UPDATE SET
        ddl_sql = excluded.ddl_sql,
        indexes_sql_json = excluded.indexes_sql_json,
        rows_json = excluded.rows_json,
        row_count = excluded.row_count,
        archived_at = datetime('now')
    `);

    for (const tbl of planBefore.presentTables) {
      const ddlRow = targetDb
        .prepare("SELECT sql FROM sqlite_master WHERE type = 'table' AND name = ?")
        .get(tbl) as { sql: string } | undefined;
      if (!ddlRow?.sql) {
        throw new Error(`[LEGACY_RETIREMENT_FAILED] DDL untuk tabel '${tbl}' tidak ditemukan.`);
      }
      const indexSqls = (
        targetDb
          .prepare("SELECT sql FROM sqlite_master WHERE type = 'index' AND tbl_name = ? AND sql IS NOT NULL")
          .all(tbl) as Array<{ sql: string }>
      ).map((r) => r.sql);

      const allRows = targetDb.prepare(`SELECT * FROM "${tbl}"`).all();
      insertArchiveStmt.run(
        tbl,
        ddlRow.sql,
        JSON.stringify(indexSqls),
        JSON.stringify(allRows),
        allRows.length
      );
      archivedTables.push({ tableName: tbl, rowCount: allRows.length });

      targetDb.exec(`DROP TABLE IF EXISTS "${tbl}";`);
      droppedTables.push(tbl);
    }

    targetDb
      .prepare(
        `INSERT INTO schema_migrations (id, applied_at, description)
         VALUES (?, datetime('now'), ?)
         ON CONFLICT(id) DO UPDATE SET applied_at = datetime('now'), description = excluded.description`
      )
      .run(
        LEGACY_TABLES_RETIREMENT_MIGRATION_ID,
        "Phase 2O controlled archive and retirement of legacy tables (biaya_layanan, harga_dasar_samsat, aturan_estimasi)"
      );

    // Postconditions inside transaction before commit
    const remaining = listAllTableNames(targetDb).filter((t) =>
      (LEGACY_TABLES_TO_RETIRE as readonly string[]).includes(t)
    );
    if (remaining.length > 0) {
      throw new Error(`[LEGACY_RETIREMENT_POSTCONDITION] Tabel legacy masih tersisa: ${remaining.join(", ")}`);
    }

    const fkViolations = targetDb.prepare("PRAGMA foreign_key_check").all() as any[];
    if (fkViolations.length > 0) {
      throw new Error(`[LEGACY_RETIREMENT_FK_VIOLATION] Terdeteksi ${fkViolations.length} pelanggaran FK.`);
    }

    targetDb.exec("COMMIT");

    const integrityRows = targetDb.prepare("PRAGMA integrity_check").all() as Array<{ integrity_check: string }>;
    const integrityCheckOk = integrityRows.length === 1 && integrityRows[0]?.integrity_check === "ok";

    return {
      dryRun: false,
      applied: true,
      alreadyApplied: false,
      planBefore,
      archivedTables,
      droppedTables,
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

export function rollbackLegacyTablesRetirementMigration(
  targetDb: DatabaseSync,
  options: { allowOperationalWrite?: boolean } = {}
): LegacyTablesRollbackResult {
  if (!options.allowOperationalWrite) {
    assertOpenDatabaseIsNotOperational(targetDb, { allowOperationalWrite: false });
  }

  const allTables = new Set(listAllTableNames(targetDb));
  if (!allTables.has("_archive_phase2o_legacy_tables")) {
    throw new Error("[LEGACY_ROLLBACK_FAILED] Tabel arsip '_archive_phase2o_legacy_tables' tidak ditemukan.");
  }

  const archivedEntries = targetDb
    .prepare("SELECT table_name, ddl_sql, indexes_sql_json, rows_json, row_count FROM _archive_phase2o_legacy_tables")
    .all() as Array<{
      table_name: string;
      ddl_sql: string;
      indexes_sql_json: string;
      rows_json: string;
      row_count: number;
    }>;

  const restoredTables: Array<{ tableName: string; restoredRowCount: number }> = [];

  targetDb.exec("BEGIN IMMEDIATE");
  try {
    for (const entry of archivedEntries) {
      targetDb.exec(entry.ddl_sql);
      const indexes = JSON.parse(entry.indexes_sql_json) as string[];
      for (const idxSql of indexes) {
        targetDb.exec(idxSql);
      }
      const rows = JSON.parse(entry.rows_json) as Array<Record<string, unknown>>;
      if (rows.length > 0) {
        const cols = Object.keys(rows[0]);
        const colList = cols.map((c) => `"${c}"`).join(", ");
        const ph = cols.map(() => "?").join(", ");
        const stmt = targetDb.prepare(`INSERT OR IGNORE INTO "${entry.table_name}" (${colList}) VALUES (${ph})`);
        for (const r of rows) {
          stmt.run(...cols.map((c) => r[c] as any));
        }
      }
      const cnt = targetDb.prepare(`SELECT COUNT(*) AS c FROM "${entry.table_name}"`).get() as { c: number };
      if (Number(cnt.c) !== entry.row_count) {
        throw new Error(
          `[LEGACY_ROLLBACK_PARITY] Row parity '${entry.table_name}' mismatch: expected ${entry.row_count}, actual ${cnt.c}.`
        );
      }
      restoredTables.push({ tableName: entry.table_name, restoredRowCount: Number(cnt.c) });
    }

    if (allTables.has("schema_migrations")) {
      targetDb.prepare("DELETE FROM schema_migrations WHERE id = ?").run(LEGACY_TABLES_RETIREMENT_MIGRATION_ID);
    }

    const fkViolations = targetDb.prepare("PRAGMA foreign_key_check").all() as any[];
    if (fkViolations.length > 0) {
      throw new Error(`[LEGACY_ROLLBACK_FK_VIOLATION] Terdeteksi ${fkViolations.length} pelanggaran FK pasca rollback.`);
    }

    targetDb.exec("COMMIT");

    const integrityRows = targetDb.prepare("PRAGMA integrity_check").all() as Array<{ integrity_check: string }>;
    const integrityCheckOk = integrityRows.length === 1 && integrityRows[0]?.integrity_check === "ok";

    return {
      rolledBack: true,
      restoredTables,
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
