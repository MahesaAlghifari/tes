/**
 * Samsat Operational Tariffs Repository (Per-Samsat Pricing, Split by Vehicle Type)
 * Admin SUN89 — Biro Jasa Management System
 */

import { db, runInTransaction } from "../database/db";
import { SamsatOperationalTariffRecord } from "../database/schema";

export type SamsatVehicleType = "Mobil" | "Motor";

export function normalizeSamsatVehicleType(raw?: unknown): SamsatVehicleType {
  const s = String(raw || "").trim().toLowerCase();
  return s === "motor" || s === "r2" || s === "roda_2" ? "Motor" : "Mobil";
}

export class DbSamsatTariffRepository {
  public getAll(onlyActive: boolean = true, vehicleType?: SamsatVehicleType): SamsatOperationalTariffRecord[] {
    const clauses: string[] = [];
    const params: any[] = [];
    if (onlyActive) clauses.push("is_active = 1");
    if (vehicleType) {
      clauses.push("tipe_kendaraan = ?");
      params.push(normalizeSamsatVehicleType(vehicleType));
    }
    const where = clauses.length > 0 ? `WHERE ${clauses.join(" AND ")}` : "";
    const stmt = db.prepare(
      `SELECT * FROM samsat_operational_tariffs ${where} ORDER BY samsat_id, pricing_item_id, tipe_kendaraan`
    );
    return stmt.all(...params) as SamsatOperationalTariffRecord[];
  }

  public getBySamsatId(
    samsatId: string,
    onlyActive: boolean = true,
    vehicleType?: SamsatVehicleType
  ): SamsatOperationalTariffRecord[] {
    const clauses = ["samsat_id = ?"];
    const params: any[] = [samsatId];
    if (onlyActive) clauses.push("is_active = 1");
    if (vehicleType) {
      clauses.push("tipe_kendaraan = ?");
      params.push(normalizeSamsatVehicleType(vehicleType));
    }
    const stmt = db.prepare(
      `SELECT * FROM samsat_operational_tariffs WHERE ${clauses.join(" AND ")} ORDER BY pricing_item_id, tipe_kendaraan`
    );
    return stmt.all(...params) as SamsatOperationalTariffRecord[];
  }

  public getById(id: string): SamsatOperationalTariffRecord | null {
    const stmt = db.prepare("SELECT * FROM samsat_operational_tariffs WHERE id = ?");
    const result = stmt.get(id);
    return (result as SamsatOperationalTariffRecord) || null;
  }

  public getByOfficeAndItem(
    samsatId: string,
    pricingItemId: string,
    onlyActive: boolean = true,
    vehicleType: SamsatVehicleType = "Mobil"
  ): SamsatOperationalTariffRecord | null {
    const normalizedType = normalizeSamsatVehicleType(vehicleType);
    const query = onlyActive
      ? "SELECT * FROM samsat_operational_tariffs WHERE samsat_id = ? AND pricing_item_id = ? AND tipe_kendaraan = ? AND is_active = 1"
      : "SELECT * FROM samsat_operational_tariffs WHERE samsat_id = ? AND pricing_item_id = ? AND tipe_kendaraan = ?";
    const stmt = db.prepare(query);
    const result = stmt.get(samsatId, pricingItemId, normalizedType);
    return (result as SamsatOperationalTariffRecord) || null;
  }

  public upsert(
    samsatId: string,
    pricingItemId: string,
    nominal: number,
    employeeId?: string | null,
    vehicleType: SamsatVehicleType = "Mobil"
  ): SamsatOperationalTariffRecord {
    const normalizedType = normalizeSamsatVehicleType(vehicleType);
    const existing = this.getByOfficeAndItem(samsatId, pricingItemId, false, normalizedType);
    const id = existing
      ? existing.id
      : normalizedType === "Motor"
        ? `tar-${samsatId}-${pricingItemId}-R2`
        : `tar-${samsatId}-${pricingItemId}`;
    const validNominal = Math.max(0, Math.round(Number(nominal)));

    db.prepare(`
      INSERT INTO samsat_operational_tariffs (
        id, samsat_id, pricing_item_id, tipe_kendaraan, nominal, is_active, created_by_employee_id, updated_by_employee_id, updated_at
      )
      VALUES (?, ?, ?, ?, ?, 1, ?, ?, datetime('now'))
      ON CONFLICT(samsat_id, pricing_item_id, tipe_kendaraan) DO UPDATE SET
        nominal = excluded.nominal,
        is_active = 1,
        updated_by_employee_id = excluded.updated_by_employee_id,
        updated_at = datetime('now')
    `).run(id, samsatId, pricingItemId, normalizedType, validNominal, employeeId || null, employeeId || null);

    return this.getByOfficeAndItem(samsatId, pricingItemId, false, normalizedType)!;
  }

  public upsertBatch(
    samsatId: string,
    tariffs: Array<{ pricingItemId: string; nominal: number; tipeKendaraan?: SamsatVehicleType }>,
    employeeId?: string | null,
    defaultVehicleType: SamsatVehicleType = "Mobil"
  ): SamsatOperationalTariffRecord[] {
    const normalizedDefault = normalizeSamsatVehicleType(defaultVehicleType);
    return runInTransaction(() => {
      for (const t of tariffs) {
        const vt = t.tipeKendaraan ? normalizeSamsatVehicleType(t.tipeKendaraan) : normalizedDefault;
        this.upsert(samsatId, t.pricingItemId, t.nominal, employeeId, vt);
      }
      return this.getBySamsatId(samsatId, true);
    });
  }

  public delete(id: string): boolean {
    const result = db.prepare("DELETE FROM samsat_operational_tariffs WHERE id = ?").run(id);
    return (result as any).changes > 0;
  }

  public deleteByOfficeAndItem(
    samsatId: string,
    pricingItemId: string,
    vehicleType: SamsatVehicleType = "Mobil"
  ): boolean {
    const normalizedType = normalizeSamsatVehicleType(vehicleType);
    const result = db
      .prepare("DELETE FROM samsat_operational_tariffs WHERE samsat_id = ? AND pricing_item_id = ? AND tipe_kendaraan = ?")
      .run(samsatId, pricingItemId, normalizedType);
    return (result as any).changes > 0;
  }
}

export const dbSamsatTariffRepository = new DbSamsatTariffRepository();
