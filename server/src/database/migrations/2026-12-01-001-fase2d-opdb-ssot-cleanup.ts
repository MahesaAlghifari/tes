/**
 * Fase 2D — Prepared-Not-Executed OPDB SSOT Cleanup & Schema Deprecation Migration
 *
 * SAFETY:
 * - Does NOT execute automatically at server startup or test bootstrap.
 * - Fails closed against operational database (`server/data/database.sqlite`) unless
 *   caller passes `{ allowOperationalWrite: true }` after explicit owner/DBA approval
 *   and backup verification.
 * - Supports full `{ dryRun: true }` inspection on any copy or disposable sandbox DB.
 */

import { DatabaseSync } from "node:sqlite";
import { assertOpenDatabaseIsNotOperational } from "../testing/isolatedDbHarness";
import { FORBIDDEN_SERVICE_PRICING_STORAGE_KEYS } from "../../utils/aliasNormalizer";
import { runInvoiceOrderUniqueMigration } from "./2026-11-12-001-invoice-order-unique";

export interface Fase2dOpdbCleanupPlan {
  servicePricingRowsTotal: number;
  servicePricingRowsNeedingSanitization: number;
  estimationTemplateRowsTotal: number;
  estimationTemplatesWithAccIdRates: string[];
  mutasiTestPricingIds: string[];
  mutasiTestReferencedInOrders: Array<{ id: string; orderCount: number }>;
  legacyTablesPresent: string[];
  hasInvoiceOrderUniqueIndex: boolean;
}

export interface Fase2dOpdbCleanupResult {
  dryRun: boolean;
  planBefore: Fase2dOpdbCleanupPlan;
  sanitizedServicePricingCount: number;
  cleanedEstimationTemplateCount: number;
  removedMutasiTestPricingCount: number;
  droppedLegacyTables: string[];
  invoiceOrderUniqueApplied: boolean;
}

const LEGACY_STORAGE_KEYS_TO_STRIP: readonly string[] = [
  ...FORBIDDEN_SERVICE_PRICING_STORAGE_KEYS,
  "accIdRates",
];

const LEGACY_TABLES_TO_DEPRECATE = [
  "biaya_layanan",
  "aturan_estimasi",
  "harga_dasar_samsat",
] as const;

function inspectTableExists(db: DatabaseSync, tableName: string): boolean {
  const row = db
    .prepare("SELECT name FROM sqlite_master WHERE type = 'table' AND name = ?")
    .get(tableName) as { name?: string } | undefined;
  return Boolean(row?.name);
}

function sanitizeServicePricingDataJson(rawJson: string | null): { changed: boolean; nextJson: string | null } {
  if (!rawJson || !rawJson.trim()) return { changed: false, nextJson: rawJson };
  try {
    const parsed = JSON.parse(rawJson);
    if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) {
      return { changed: false, nextJson: rawJson };
    }
    let changed = false;
    const copy: Record<string, any> = { ...parsed };
    for (const key of LEGACY_STORAGE_KEYS_TO_STRIP) {
      if (key in copy) {
        delete copy[key];
        changed = true;
      }
    }
    if (!changed) return { changed: false, nextJson: rawJson };
    return { changed: true, nextJson: JSON.stringify(copy) };
  } catch {
    return { changed: false, nextJson: rawJson };
  }
}

export function planFase2dOpdbCleanup(targetDb: DatabaseSync): Fase2dOpdbCleanupPlan {
  const spcRows = targetDb
    .prepare("SELECT id, data_json FROM service_pricing_configs")
    .all() as Array<{ id: string; data_json: string | null }>;

  let spcDirty = 0;
  for (const row of spcRows) {
    if (sanitizeServicePricingDataJson(row.data_json).changed) {
      spcDirty++;
    }
  }

  const tplRows = targetDb
    .prepare("SELECT id, data_json FROM estimation_templates")
    .all() as Array<{ id: string; data_json: string | null }>;
  const tplsWithAccId: string[] = [];
  for (const tpl of tplRows) {
    if (!tpl.data_json) continue;
    try {
      const parsed = JSON.parse(tpl.data_json);
      if (parsed && typeof parsed === "object" && "accIdRates" in parsed) {
        tplsWithAccId.push(tpl.id);
      }
    } catch {
      // ignore unparseable JSON
    }
  }

  const mutasiTestRows = targetDb
    .prepare("SELECT id FROM samsat_pricing WHERE LOWER(id) LIKE '%mutasi-tes%' OR LOWER(nama_item) LIKE '%mutasi-tes%'")
    .all() as Array<{ id: string }>;
  const mutasiTestPricingIds = mutasiTestRows.map((r) => r.id);

  const mutasiTestReferencedInOrders: Array<{ id: string; orderCount: number }> = [];
  for (const itemId of mutasiTestPricingIds) {
    const cntRow = targetDb
      .prepare(
        `SELECT COUNT(*) as cnt FROM orders WHERE data_json LIKE ?`
      )
      .get(`%${itemId}%`) as { cnt: number };
    const orderCount = Number(cntRow?.cnt || 0);
    if (orderCount > 0) {
      mutasiTestReferencedInOrders.push({ id: itemId, orderCount });
    }
  }

  const legacyTablesPresent = LEGACY_TABLES_TO_DEPRECATE.filter((tbl) =>
    inspectTableExists(targetDb, tbl)
  );

  const uniqIdx = targetDb
    .prepare(
      `SELECT name, "unique" FROM pragma_index_list('finance_invoices') WHERE name = 'idx_invoices_order_unique'`
    )
    .get() as { name: string; unique: number } | undefined;

  return {
    servicePricingRowsTotal: spcRows.length,
    servicePricingRowsNeedingSanitization: spcDirty,
    estimationTemplateRowsTotal: tplRows.length,
    estimationTemplatesWithAccIdRates: tplsWithAccId,
    mutasiTestPricingIds,
    mutasiTestReferencedInOrders,
    legacyTablesPresent,
    hasInvoiceOrderUniqueIndex: Boolean(uniqIdx && uniqIdx.unique === 1),
  };
}

export function runFase2dOpdbCleanup(
  targetDb: DatabaseSync,
  options: {
    dryRun?: boolean;
    allowOperationalWrite?: boolean;
    removeUnreferencedMutasiTest?: boolean;
    dropLegacyTables?: boolean;
    applyInvoiceOrderUnique?: boolean;
  } = {}
): Fase2dOpdbCleanupResult {
  const dryRun = options.dryRun !== false;
  if (!dryRun && !options.allowOperationalWrite) {
    assertOpenDatabaseIsNotOperational(targetDb, {
      allowOperationalWrite: false,
    });
  }

  const planBefore = planFase2dOpdbCleanup(targetDb);
  if (dryRun) {
    return {
      dryRun: true,
      planBefore,
      sanitizedServicePricingCount: 0,
      cleanedEstimationTemplateCount: 0,
      removedMutasiTestPricingCount: 0,
      droppedLegacyTables: [],
      invoiceOrderUniqueApplied: false,
    };
  }

  let sanitizedServicePricingCount = 0;
  let cleanedEstimationTemplateCount = 0;
  let removedMutasiTestPricingCount = 0;
  const droppedLegacyTables: string[] = [];

  targetDb.exec("BEGIN IMMEDIATE");
  try {
    // 1. Strip forbidden SQL-mirror / nested data_json / accIdRates keys from service_pricing_configs.data_json
    const spcRows = targetDb
      .prepare("SELECT id, data_json FROM service_pricing_configs")
      .all() as Array<{ id: string; data_json: string | null }>;
    const updateSpcStmt = targetDb.prepare(
      "UPDATE service_pricing_configs SET data_json = ? WHERE id = ?"
    );
    for (const row of spcRows) {
      const sanitized = sanitizeServicePricingDataJson(row.data_json);
      if (sanitized.changed && sanitized.nextJson !== null) {
        updateSpcStmt.run(sanitized.nextJson, row.id);
        sanitizedServicePricingCount++;
      }
    }

    // 2. Strip retired accIdRates from estimation_templates.data_json (preserving cetak-skp components)
    const tplRows = targetDb
      .prepare("SELECT id, data_json FROM estimation_templates")
      .all() as Array<{ id: string; data_json: string | null }>;
    const updateTplStmt = targetDb.prepare(
      "UPDATE estimation_templates SET data_json = ? WHERE id = ?"
    );
    for (const tpl of tplRows) {
      if (!tpl.data_json) continue;
      try {
        const parsed = JSON.parse(tpl.data_json);
        if (parsed && typeof parsed === "object" && "accIdRates" in parsed) {
          delete parsed.accIdRates;
          updateTplStmt.run(JSON.stringify(parsed), tpl.id);
          cleanedEstimationTemplateCount++;
        }
      } catch {
        // leave unparseable row untouched
      }
    }

    // 3. Remove mutasi-tes* rows ONLY when explicitly requested and zero orders reference them
    if (options.removeUnreferencedMutasiTest) {
      const referencedSet = new Set(planBefore.mutasiTestReferencedInOrders.map((r) => r.id));
      for (const itemId of planBefore.mutasiTestPricingIds) {
        if (referencedSet.has(itemId)) {
          throw new Error(
            `[CLEANUP_BLOCKED] mutasi-tes item '${itemId}' is still referenced by historical orders.`
          );
        }
        targetDb.prepare("DELETE FROM samsat_operational_tariffs WHERE pricing_item_id = ?").run(itemId);
        const res = targetDb.prepare("DELETE FROM samsat_pricing WHERE id = ?").run(itemId);
        removedMutasiTestPricingCount += Number(res.changes || 0);
      }
    }

    // 4. Drop deprecated legacy shadow tables ONLY when explicitly approved
    if (options.dropLegacyTables) {
      for (const tbl of planBefore.legacyTablesPresent) {
        targetDb.exec(`DROP TABLE IF EXISTS "${tbl}";`);
        droppedLegacyTables.push(tbl);
      }
    }

    targetDb.exec("COMMIT");
  } catch (err) {
    try {
      targetDb.exec("ROLLBACK");
    } catch {}
    throw err;
  }

  let invoiceOrderUniqueApplied = false;
  if (options.applyInvoiceOrderUnique && !planBefore.hasInvoiceOrderUniqueIndex) {
    const res = runInvoiceOrderUniqueMigration(targetDb);
    invoiceOrderUniqueApplied = res.success;
  }

  return {
    dryRun: false,
    planBefore,
    sanitizedServicePricingCount,
    cleanedEstimationTemplateCount,
    removedMutasiTestPricingCount,
    droppedLegacyTables,
    invoiceOrderUniqueApplied,
  };
}
