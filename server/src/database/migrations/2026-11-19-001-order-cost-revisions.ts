import { DatabaseSync } from "node:sqlite";
import { runInTransaction } from "../db";

export const ORDER_COST_REVISIONS_MIGRATION_ID = "2026-11-19-001-order-cost-revisions";

/**
 * Additive & Idempotent Migration:
 * Creates `order_cost_revisions` to track structured cost proposals & adjustments
 * across Messenger (Stage 4), Admin Reconciliation (Stage 5), and Supervisor Review (Stage 6).
 *
 * Legacy Safety Guarantee:
 * - Non-destructive: Never drops, rewrites, or alters existing rows in `orders`.
 * - Honest history: Does NOT fabricate historical actors or timestamps for legacy orders.
 */
export function runOrderCostRevisionsMigration(targetDb: DatabaseSync): { applied: boolean } {
  targetDb.exec(`
    CREATE TABLE IF NOT EXISTS schema_migrations (
      id TEXT PRIMARY KEY,
      applied_at TEXT NOT NULL DEFAULT (datetime('now')),
      description TEXT
    );
  `);

  return runInTransaction(() => {
    targetDb.exec(`
      CREATE TABLE IF NOT EXISTS order_cost_revisions (
        id TEXT PRIMARY KEY,
        order_no TEXT NOT NULL REFERENCES orders(order_no) ON DELETE CASCADE,
        item_key TEXT NOT NULL,
        item_name TEXT NOT NULL,
        item_category TEXT NOT NULL,
        source_layer TEXT NOT NULL CHECK(source_layer IN ('MESSENGER', 'ADMIN', 'SUPERVISOR')),
        samsat_base_price REAL,
        service_fee_price REAL,
        previous_price REAL,
        proposed_price REAL NOT NULL,
        approved_price REAL,
        actor_role TEXT NOT NULL,
        actor_employee_id TEXT,
        actor_name TEXT NOT NULL,
        approval_status TEXT NOT NULL DEFAULT 'MENUNGGU_PERSETUJUAN'
          CHECK(approval_status IN ('MENUNGGU_PERSETUJUAN', 'DISETUJUI')),
        stage INTEGER,
        note TEXT,
        created_at TEXT NOT NULL,
        approved_at TEXT,
        approved_by TEXT,
        approved_by_employee_id TEXT
      );

      CREATE INDEX IF NOT EXISTS idx_order_cost_rev_order
        ON order_cost_revisions(order_no, created_at);

      CREATE INDEX IF NOT EXISTS idx_order_cost_rev_item
        ON order_cost_revisions(order_no, item_key);
    `);

    const existing = targetDb
      .prepare("SELECT id FROM schema_migrations WHERE id = ?")
      .get(ORDER_COST_REVISIONS_MIGRATION_ID) as { id: string } | undefined;

    if (existing) {
      return { applied: false };
    }

    targetDb
      .prepare("INSERT INTO schema_migrations (id, applied_at, description) VALUES (?, datetime('now'), ?)")
      .run(
        ORDER_COST_REVISIONS_MIGRATION_ID,
        "Create additive order_cost_revisions table for Stage 4/5/6 cost change tracking"
      );

    return { applied: true };
  }, targetDb);
}
