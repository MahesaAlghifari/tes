/**
 * Phase 2O — Prepared-Not-Executed Dummy Mutasi (`mutasi-tes*`) Controlled Retirement Migration
 * Target entities:
 *   - Parent items in `samsat_pricing`: `mutasi-tes`, `mutasi-tes2`, `mutasi-tes-2`
 *   - Child FK rows (`ON DELETE RESTRICT`) in `samsat_operational_tariffs` (e.g. 1,028 rows on `mutasi-tes-2`)
 *   - Embedded component toggle refs in `service_pricing_configs.data_json.components` (e.g. `mutasi-tes`)
 *
 * SAFETY:
 * - Prepared & validated in disposable databases ONLY; NOT executed on server startup.
 * - Fails closed against operational DB (`server/data/database.sqlite`) unless caller
 *   explicitly passes `{ allowOperationalWrite: true }` after SPV/owner approval & backup.
 * - Blocks immediately (`MUTASI_TEST_REFERENCED_BY_ORDERS`) if ANY order or invoice references target IDs.
 * - Deletes child rows in `samsat_operational_tariffs` BEFORE parent `samsat_pricing` rows so
 *   `PRAGMA foreign_keys = ON` (`ON DELETE RESTRICT`) holds strictly without disabling FKs.
 * - Archives full parent, child, and `service_pricing_configs` component state inside
 *   `_archive_phase2o_dummy_mutasi` so deterministic rollback (`down`) restores exact parity.
 */

import { DatabaseSync } from "node:sqlite";
import { assertOpenDatabaseIsNotOperational } from "../testing/isolatedDbHarness";

export const DUMMY_MUTASI_RETIREMENT_MIGRATION_ID = "2026-12-02-002-dummy-mutasi-retirement";

export const DEFAULT_DUMMY_MUTASI_IDS = ["mutasi-tes", "mutasi-tes2", "mutasi-tes-2"] as const;

export interface DummyMutasiPreconditionPlan {
  alreadyAppliedInMigrations: boolean;
  targetParentIdsPresent: string[];
  parentRowCount: number;
  childTariffCountByParent: Array<{ pricingItemId: string; childCount: number }>;
  totalChildTariffCount: number;
  referencingOrdersCount: number;
  referencingInvoicesCount: number;
  referencingSpcConfigCount: number;
  referencingEstimationTemplatesCount: number;
  blockingIssues: string[];
  safeToProceed: boolean;
}

export interface DummyMutasiRetirementResult {
  dryRun: boolean;
  applied: boolean;
  alreadyApplied: boolean;
  planBefore: DummyMutasiPreconditionPlan;
  removedChildTariffCount: number;
  removedParentPricingCount: number;
  cleanedServicePricingConfigCount: number;
  foreignKeyViolationsAfter: number;
  integrityCheckOk: boolean;
}

export interface DummyMutasiRollbackResult {
  rolledBack: boolean;
  restoredParentCount: number;
  restoredChildTariffCount: number;
  restoredServicePricingConfigCount: number;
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

function tableExists(db: DatabaseSync, tableName: string): boolean {
  const r = db
    .prepare("SELECT name FROM sqlite_master WHERE type = 'table' AND name = ?")
    .get(tableName) as { name?: string } | undefined;
  return Boolean(r?.name);
}

export function planDummyMutasiRetirement(
  targetDb: DatabaseSync,
  targetIds: readonly string[] = DEFAULT_DUMMY_MUTASI_IDS
): DummyMutasiPreconditionPlan {
  const alreadyAppliedInMigrations = tableExists(targetDb, "schema_migrations")
    ? Boolean(targetDb.prepare("SELECT id FROM schema_migrations WHERE id = ?").get(DUMMY_MUTASI_RETIREMENT_MIGRATION_ID))
    : false;

  const targetSet = new Set(targetIds);
  const allParents = targetDb.prepare("SELECT id FROM samsat_pricing").all() as Array<{ id: string }>;
  const targetParentIdsPresent = allParents.map((r) => r.id).filter((id) => targetSet.has(id));

  const childTariffCountByParent: Array<{ pricingItemId: string; childCount: number }> = [];
  let totalChildTariffCount = 0;

  for (const tid of targetIds) {
    const cntRow = targetDb
      .prepare("SELECT COUNT(*) AS c FROM samsat_operational_tariffs WHERE pricing_item_id = ?")
      .get(tid) as { c: number };
    const cnt = Number(cntRow?.c || 0);
    if (cnt > 0 || targetParentIdsPresent.includes(tid)) {
      childTariffCountByParent.push({ pricingItemId: tid, childCount: cnt });
    }
    totalChildTariffCount += cnt;
  }

  let referencingOrdersCount = 0;
  let referencingInvoicesCount = 0;
  const allOrders = targetDb.prepare("SELECT order_no, layanan, data_json FROM orders").all() as Array<{
    order_no: string;
    layanan: string | null;
    data_json: string | null;
  }>;
  for (const ord of allOrders) {
    const hay = `${ord.layanan || ""} ${ord.data_json || ""}`;
    for (const tid of targetIds) {
      if (hay.includes(`"${tid}"`) || hay.includes(tid)) {
        referencingOrdersCount++;
        break;
      }
    }
  }

  if (tableExists(targetDb, "finance_invoices")) {
    const allInvs = targetDb.prepare("SELECT id, data_json FROM finance_invoices").all() as Array<{
      id: number | string;
      data_json?: string | null;
    }>;
    for (const inv of allInvs) {
      const raw = JSON.stringify(inv);
      for (const tid of targetIds) {
        if (raw.includes(`"${tid}"`)) {
          referencingInvoicesCount++;
          break;
        }
      }
    }
  }

  let referencingSpcConfigCount = 0;
  if (tableExists(targetDb, "service_pricing_configs")) {
    const spcRows = targetDb.prepare("SELECT id, data_json FROM service_pricing_configs").all() as Array<{
      id: string;
      data_json: string | null;
    }>;
    for (const row of spcRows) {
      if (!row.data_json) continue;
      try {
        const parsed = JSON.parse(row.data_json);
        if (
          Array.isArray(parsed?.components) &&
          parsed.components.some((c: any) => targetSet.has(String(c?.pricingItemId || "")))
        ) {
          referencingSpcConfigCount++;
        }
      } catch {
        // ignore unparseable JSON
      }
    }
  }

  let referencingEstimationTemplatesCount = 0;
  if (tableExists(targetDb, "estimation_templates")) {
    const tplRows = targetDb.prepare("SELECT id, data_json FROM estimation_templates").all() as Array<{
      id: string;
      data_json: string | null;
    }>;
    for (const row of tplRows) {
      if (!row.data_json) continue;
      for (const tid of targetIds) {
        if (row.data_json.includes(`"${tid}"`)) {
          referencingEstimationTemplatesCount++;
          break;
        }
      }
    }
  }

  const blockingIssues: string[] = [];
  if (referencingOrdersCount > 0) {
    blockingIssues.push(`[MUTASI_TEST_REFERENCED_BY_ORDERS] ${referencingOrdersCount} order masih mereferensikan item uji.`);
  }
  if (referencingInvoicesCount > 0) {
    blockingIssues.push(`[MUTASI_TEST_REFERENCED_BY_INVOICES] ${referencingInvoicesCount} invoice masih mereferensikan item uji.`);
  }
  if (referencingEstimationTemplatesCount > 0) {
    blockingIssues.push(
      `[MUTASI_TEST_REFERENCED_BY_TEMPLATES] ${referencingEstimationTemplatesCount} estimation_templates masih mereferensikan item uji.`
    );
  }

  return {
    alreadyAppliedInMigrations,
    targetParentIdsPresent,
    parentRowCount: targetParentIdsPresent.length,
    childTariffCountByParent,
    totalChildTariffCount,
    referencingOrdersCount,
    referencingInvoicesCount,
    referencingSpcConfigCount,
    referencingEstimationTemplatesCount,
    blockingIssues,
    safeToProceed: blockingIssues.length === 0,
  };
}

export function runDummyMutasiRetirementMigration(
  targetDb: DatabaseSync,
  options: {
    dryRun?: boolean;
    allowOperationalWrite?: boolean;
    targetIds?: readonly string[];
  } = {}
): DummyMutasiRetirementResult {
  const dryRun = options.dryRun !== false;
  const targetIds = options.targetIds || DEFAULT_DUMMY_MUTASI_IDS;
  if (!dryRun && !options.allowOperationalWrite) {
    assertOpenDatabaseIsNotOperational(targetDb, { allowOperationalWrite: false });
  }

  const planBefore = planDummyMutasiRetirement(targetDb, targetIds);
  if (dryRun) {
    return {
      dryRun: true,
      applied: false,
      alreadyApplied: planBefore.alreadyAppliedInMigrations,
      planBefore,
      removedChildTariffCount: 0,
      removedParentPricingCount: 0,
      cleanedServicePricingConfigCount: 0,
      foreignKeyViolationsAfter: 0,
      integrityCheckOk: true,
    };
  }

  if (!planBefore.safeToProceed) {
    throw new Error(`[DUMMY_MUTASI_RETIREMENT_BLOCKED] ${planBefore.blockingIssues.join(" | ")}`);
  }

  if (
    planBefore.alreadyAppliedInMigrations &&
    planBefore.parentRowCount === 0 &&
    planBefore.totalChildTariffCount === 0 &&
    planBefore.referencingSpcConfigCount === 0
  ) {
    return {
      dryRun: false,
      applied: false,
      alreadyApplied: true,
      planBefore,
      removedChildTariffCount: 0,
      removedParentPricingCount: 0,
      cleanedServicePricingConfigCount: 0,
      foreignKeyViolationsAfter: 0,
      integrityCheckOk: true,
    };
  }

  ensureSchemaMigrationsTable(targetDb);
  const targetSet = new Set(targetIds);
  let removedChildTariffCount = 0;
  let removedParentPricingCount = 0;
  let cleanedServicePricingConfigCount = 0;

  targetDb.exec("BEGIN IMMEDIATE");
  try {
    targetDb.exec(`
      CREATE TABLE IF NOT EXISTS _archive_phase2o_dummy_mutasi (
        entity_type TEXT NOT NULL,
        entity_id TEXT NOT NULL,
        payload_json TEXT NOT NULL,
        archived_at TEXT NOT NULL DEFAULT (datetime('now')),
        PRIMARY KEY (entity_type, entity_id)
      );
    `);

    const upsertArchive = targetDb.prepare(`
      INSERT INTO _archive_phase2o_dummy_mutasi (entity_type, entity_id, payload_json, archived_at)
      VALUES (?, ?, ?, datetime('now'))
      ON CONFLICT(entity_type, entity_id) DO UPDATE SET
        payload_json = excluded.payload_json,
        archived_at = datetime('now')
    `);

    // 1. Archive & strip component toggle references in service_pricing_configs.data_json.components
    if (tableExists(targetDb, "service_pricing_configs")) {
      const spcRows = targetDb.prepare("SELECT id, data_json FROM service_pricing_configs").all() as Array<{
        id: string;
        data_json: string | null;
      }>;
      const updateSpcStmt = targetDb.prepare("UPDATE service_pricing_configs SET data_json = ? WHERE id = ?");
      for (const row of spcRows) {
        if (!row.data_json) continue;
        let parsed: any;
        try {
          parsed = JSON.parse(row.data_json);
        } catch {
          continue;
        }
        if (!Array.isArray(parsed?.components)) continue;
        const removedItems = parsed.components.filter((c: any) => targetSet.has(String(c?.pricingItemId || "")));
        if (removedItems.length === 0) continue;

        upsertArchive.run("spc_component_ref", row.id, JSON.stringify({ spcId: row.id, removedItems }));
        parsed.components = parsed.components.filter((c: any) => !targetSet.has(String(c?.pricingItemId || "")));
        updateSpcStmt.run(JSON.stringify(parsed), row.id);
        cleanedServicePricingConfigCount++;
      }
    }

    // 2. Archive & delete child rows FIRST (respecting ON DELETE RESTRICT while PRAGMA foreign_keys = ON)
    for (const tid of targetIds) {
      const childRows = targetDb
        .prepare("SELECT * FROM samsat_operational_tariffs WHERE pricing_item_id = ?")
        .all(tid) as Array<Record<string, unknown>>;
      for (const child of childRows) {
        upsertArchive.run("samsat_operational_tariff", String(child.id), JSON.stringify(child));
      }
      const delChildRes = targetDb
        .prepare("DELETE FROM samsat_operational_tariffs WHERE pricing_item_id = ?")
        .run(tid);
      removedChildTariffCount += Number(delChildRes.changes || 0);
    }

    // 3. Archive & delete parent rows from samsat_pricing
    for (const tid of targetIds) {
      const parentRow = targetDb.prepare("SELECT * FROM samsat_pricing WHERE id = ?").get(tid) as
        | Record<string, unknown>
        | undefined;
      if (parentRow) {
        upsertArchive.run("samsat_pricing", tid, JSON.stringify(parentRow));
        const delParentRes = targetDb.prepare("DELETE FROM samsat_pricing WHERE id = ?").run(tid);
        removedParentPricingCount += Number(delParentRes.changes || 0);
      }
    }

    targetDb
      .prepare(
        `INSERT INTO schema_migrations (id, applied_at, description)
         VALUES (?, datetime('now'), ?)
         ON CONFLICT(id) DO UPDATE SET applied_at = datetime('now'), description = excluded.description`
      )
      .run(
        DUMMY_MUTASI_RETIREMENT_MIGRATION_ID,
        "Phase 2O controlled archive & retirement of unreferenced mutasi-tes* parent, child tariffs, and spc component refs"
      );

    // 4. Verify postconditions inside transaction before COMMIT
    const postCheck = planDummyMutasiRetirement(targetDb, targetIds);
    if (postCheck.parentRowCount > 0 || postCheck.totalChildTariffCount > 0 || postCheck.referencingSpcConfigCount > 0) {
      throw new Error(
        `[DUMMY_MUTASI_POSTCONDITION] Masih tersisa parent=${postCheck.parentRowCount}, child=${postCheck.totalChildTariffCount}, spc=${postCheck.referencingSpcConfigCount}.`
      );
    }

    const fkViolations = targetDb.prepare("PRAGMA foreign_key_check").all() as any[];
    if (fkViolations.length > 0) {
      throw new Error(`[DUMMY_MUTASI_FK_VIOLATION] Terdeteksi ${fkViolations.length} pelanggaran FK.`);
    }

    targetDb.exec("COMMIT");

    const integrityRows = targetDb.prepare("PRAGMA integrity_check").all() as Array<{ integrity_check: string }>;
    const integrityCheckOk = integrityRows.length === 1 && integrityRows[0]?.integrity_check === "ok";

    return {
      dryRun: false,
      applied: true,
      alreadyApplied: false,
      planBefore,
      removedChildTariffCount,
      removedParentPricingCount,
      cleanedServicePricingConfigCount,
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

export function rollbackDummyMutasiRetirementMigration(
  targetDb: DatabaseSync,
  options: { allowOperationalWrite?: boolean } = {}
): DummyMutasiRollbackResult {
  if (!options.allowOperationalWrite) {
    assertOpenDatabaseIsNotOperational(targetDb, { allowOperationalWrite: false });
  }

  if (!tableExists(targetDb, "_archive_phase2o_dummy_mutasi")) {
    throw new Error("[DUMMY_MUTASI_ROLLBACK_FAILED] Tabel arsip '_archive_phase2o_dummy_mutasi' tidak ditemukan.");
  }

  const parentEntries = targetDb
    .prepare("SELECT payload_json FROM _archive_phase2o_dummy_mutasi WHERE entity_type = 'samsat_pricing'")
    .all() as Array<{ payload_json: string }>;
  const childEntries = targetDb
    .prepare("SELECT payload_json FROM _archive_phase2o_dummy_mutasi WHERE entity_type = 'samsat_operational_tariff'")
    .all() as Array<{ payload_json: string }>;
  const spcEntries = targetDb
    .prepare("SELECT payload_json FROM _archive_phase2o_dummy_mutasi WHERE entity_type = 'spc_component_ref'")
    .all() as Array<{ payload_json: string }>;

  let restoredParentCount = 0;
  let restoredChildTariffCount = 0;
  let restoredServicePricingConfigCount = 0;

  targetDb.exec("BEGIN IMMEDIATE");
  try {
    // 1. Restore parents FIRST (satisfy FK before children)
    for (const entry of parentEntries) {
      const row = JSON.parse(entry.payload_json) as Record<string, unknown>;
      const cols = Object.keys(row);
      const colList = cols.map((c) => `"${c}"`).join(", ");
      const ph = cols.map(() => "?").join(", ");
      const res = targetDb
        .prepare(`INSERT OR IGNORE INTO samsat_pricing (${colList}) VALUES (${ph})`)
        .run(...cols.map((c) => row[c] as any));
      restoredParentCount += Number(res.changes || 0);
    }

    // 2. Restore child rows
    for (const entry of childEntries) {
      const row = JSON.parse(entry.payload_json) as Record<string, unknown>;
      const cols = Object.keys(row);
      const colList = cols.map((c) => `"${c}"`).join(", ");
      const ph = cols.map(() => "?").join(", ");
      const res = targetDb
        .prepare(`INSERT OR IGNORE INTO samsat_operational_tariffs (${colList}) VALUES (${ph})`)
        .run(...cols.map((c) => row[c] as any));
      restoredChildTariffCount += Number(res.changes || 0);
    }

    // 3. Restore removed component toggles into service_pricing_configs
    if (tableExists(targetDb, "service_pricing_configs")) {
      const selectSpc = targetDb.prepare("SELECT data_json FROM service_pricing_configs WHERE id = ?");
      const updateSpc = targetDb.prepare("UPDATE service_pricing_configs SET data_json = ? WHERE id = ?");
      for (const entry of spcEntries) {
        const { spcId, removedItems } = JSON.parse(entry.payload_json) as { spcId: string; removedItems: any[] };
        const cur = selectSpc.get(spcId) as { data_json: string | null } | undefined;
        if (!cur?.data_json) continue;
        const parsed = JSON.parse(cur.data_json);
        if (!Array.isArray(parsed.components)) parsed.components = [];
        const existingIds = new Set(parsed.components.map((c: any) => String(c?.pricingItemId || "")));
        let added = false;
        for (const item of removedItems) {
          if (!existingIds.has(String(item?.pricingItemId || ""))) {
            parsed.components.push(item);
            added = true;
          }
        }
        if (added) {
          updateSpc.run(JSON.stringify(parsed), spcId);
          restoredServicePricingConfigCount++;
        }
      }
    }

    if (tableExists(targetDb, "schema_migrations")) {
      targetDb.prepare("DELETE FROM schema_migrations WHERE id = ?").run(DUMMY_MUTASI_RETIREMENT_MIGRATION_ID);
    }

    const fkViolations = targetDb.prepare("PRAGMA foreign_key_check").all() as any[];
    if (fkViolations.length > 0) {
      throw new Error(`[DUMMY_MUTASI_ROLLBACK_FK_VIOLATION] Terdeteksi ${fkViolations.length} pelanggaran FK.`);
    }

    targetDb.exec("COMMIT");

    const integrityRows = targetDb.prepare("PRAGMA integrity_check").all() as Array<{ integrity_check: string }>;
    const integrityCheckOk = integrityRows.length === 1 && integrityRows[0]?.integrity_check === "ok";

    return {
      rolledBack: true,
      restoredParentCount,
      restoredChildTariffCount,
      restoredServicePricingConfigCount,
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
