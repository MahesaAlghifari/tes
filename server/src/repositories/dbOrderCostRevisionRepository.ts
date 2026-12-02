/**
 * SQLite Repository for Multi-Stage Cost Revisions (`order_cost_revisions`)
 * Tracks Messenger field cost updates, Admin Stage 5 adjustments, and Supervisor Stage 6 approvals.
 */

import { db } from "../database/db";
import type {
  OrderCostRevisionRecord,
  CostRevisionSourceLayer,
  CostRevisionApprovalStatus,
} from "../../../src/domain/order/costRevisions";

function mapRow(row: any): OrderCostRevisionRecord {
  return {
    id: String(row.id),
    orderNo: String(row.order_no),
    itemKey: String(row.item_key),
    itemName: String(row.item_name),
    itemCategory: String(row.item_category || "Lainnya"),
    sourceLayer: row.source_layer as CostRevisionSourceLayer,
    samsatBasePrice: row.samsat_base_price !== null && row.samsat_base_price !== undefined ? Number(row.samsat_base_price) : null,
    serviceFeePrice: row.service_fee_price !== null && row.service_fee_price !== undefined ? Number(row.service_fee_price) : null,
    previousPrice: row.previous_price !== null && row.previous_price !== undefined ? Number(row.previous_price) : null,
    proposedPrice: Number(row.proposed_price ?? 0),
    approvedPrice: row.approved_price !== null && row.approved_price !== undefined ? Number(row.approved_price) : null,
    actorRole: String(row.actor_role || ""),
    actorEmployeeId: row.actor_employee_id ? String(row.actor_employee_id) : null,
    actorName: String(row.actor_name || ""),
    approvalStatus: (row.approval_status || "MENUNGGU_PERSETUJUAN") as CostRevisionApprovalStatus,
    stage: row.stage !== null && row.stage !== undefined ? Number(row.stage) : null,
    note: row.note !== null && row.note !== undefined ? String(row.note) : null,
    createdAt: String(row.created_at),
    approvedAt: row.approved_at ? String(row.approved_at) : null,
    approvedBy: row.approved_by ? String(row.approved_by) : null,
    approvedByEmployeeId: row.approved_by_employee_id ? String(row.approved_by_employee_id) : null,
  };
}

function hasRevisionTable(): boolean {
  try {
    const row = db
      .prepare("SELECT name FROM sqlite_master WHERE type = 'table' AND name = 'order_cost_revisions'")
      .get() as { name: string } | undefined;
    return Boolean(row);
  } catch {
    return false;
  }
}

export class DbOrderCostRevisionRepository {
  public getByOrderNo(orderNo: string): OrderCostRevisionRecord[] {
    if (!hasRevisionTable()) return [];
    const rows = db
      .prepare(
        `SELECT * FROM order_cost_revisions
         WHERE UPPER(order_no) = UPPER(?) OR order_no = ?
         ORDER BY created_at ASC, rowid ASC`
      )
      .all(orderNo, orderNo) as any[];
    return rows.map(mapRow);
  }

  public getAllGroupedByOrderNo(): Map<string, OrderCostRevisionRecord[]> {
    const map = new Map<string, OrderCostRevisionRecord[]>();
    if (!hasRevisionTable()) return map;
    const rows = db
      .prepare("SELECT * FROM order_cost_revisions ORDER BY created_at ASC, rowid ASC")
      .all() as any[];
    for (const r of rows) {
      const rec = mapRow(r);
      const list = map.get(rec.orderNo) || [];
      list.push(rec);
      map.set(rec.orderNo, list);
    }
    return map;
  }

  public insert(input: Omit<OrderCostRevisionRecord, "id"> & { id?: string }): OrderCostRevisionRecord {
    const id =
      input.id ||
      `crev-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;

    db.prepare(`
      INSERT INTO order_cost_revisions (
        id, order_no, item_key, item_name, item_category, source_layer,
        samsat_base_price, service_fee_price, previous_price, proposed_price, approved_price,
        actor_role, actor_employee_id, actor_name, approval_status, stage, note,
        created_at, approved_at, approved_by, approved_by_employee_id
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `).run(
      id,
      input.orderNo,
      input.itemKey,
      input.itemName,
      input.itemCategory,
      input.sourceLayer,
      input.samsatBasePrice ?? null,
      input.serviceFeePrice ?? null,
      input.previousPrice ?? null,
      input.proposedPrice,
      input.approvedPrice ?? null,
      input.actorRole,
      input.actorEmployeeId ?? null,
      input.actorName,
      input.approvalStatus,
      input.stage ?? null,
      input.note ?? null,
      input.createdAt,
      input.approvedAt ?? null,
      input.approvedBy ?? null,
      input.approvedByEmployeeId ?? null
    );

    return {
      ...input,
      id,
    };
  }

  /**
   * Marks pending Messenger submissions on a specific item (or all Messenger submissions on an order)
   * as approved when Stage 5 Admin reconciliation runs or Stage 6 Supervisor approves.
   */
  public approvePendingRevisions(params: {
    orderNo: string;
    sourceLayers?: CostRevisionSourceLayer[];
    itemKeys?: string[];
    approvedBy: string;
    approvedByEmployeeId?: string | null;
    approvedAt: string;
    overrideApprovedPriceByItemKey?: Map<string, number>;
  }): number {
    if (!hasRevisionTable()) return 0;
    const rows = this.getByOrderNo(params.orderNo).filter(
      (r) => r.approvalStatus === "MENUNGGU_PERSETUJUAN"
    );

    let updated = 0;
    const stmt = db.prepare(`
      UPDATE order_cost_revisions
      SET approval_status = 'DISETUJUI',
          approved_price = ?,
          approved_at = ?,
          approved_by = ?,
          approved_by_employee_id = ?
      WHERE id = ?
    `);

    for (const r of rows) {
      if (params.sourceLayers && !params.sourceLayers.includes(r.sourceLayer)) {
        continue;
      }
      if (params.itemKeys && !params.itemKeys.includes(r.itemKey)) {
        continue;
      }
      const nextApprovedPrice = params.overrideApprovedPriceByItemKey?.has(r.itemKey)
        ? params.overrideApprovedPriceByItemKey.get(r.itemKey)!
        : (r.approvedPrice ?? r.proposedPrice);

      const res = stmt.run(
        nextApprovedPrice,
        params.approvedAt,
        params.approvedBy,
        params.approvedByEmployeeId ?? null,
        r.id
      );
      if (res.changes > 0) updated++;
    }

    return updated;
  }
}

export const dbOrderCostRevisionRepository = new DbOrderCostRevisionRepository();
