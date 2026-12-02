/**
 * SQLite Service Repository
 * Admin SUN89 — Biro Jasa Management System
 */

import { db } from "../database/db";
import { dbPricingRepository } from "./dbPricingRepository";

export interface ServiceEntity {
  id: string;
  kode_layanan: string;
  nama_layanan: string;
  kategori: string;
  memerlukan_samsat_tujuan: number;
  deskripsi: string;
  requirements: string[];
  requirements_version?: number;
  estimasi_hari_min?: number | null;
  estimasi_hari_max?: number | null;
  estimasi_durasi_label?: string | null;
  estimation_template_r4_id?: string | null;
  estimation_template_r2_id?: string | null;
  status_aktif: number;
  urutan: number;
  created_at?: string;
  updated_at?: string;
}

interface RawServiceRow {
  id: string;
  kode_layanan: string;
  nama_layanan: string;
  kategori: string;
  memerlukan_samsat_tujuan: number;
  deskripsi: string | null;
  requirements: string | null;
  requirements_version?: number | null;
  estimasi_hari_min?: number | null;
  estimasi_hari_max?: number | null;
  estimasi_durasi_label?: string | null;
  estimation_template_r4_id?: string | null;
  estimation_template_r2_id?: string | null;
  status_aktif: number;
  urutan: number;
  created_at: string;
  updated_at: string;
}

function parseServiceRow(row: RawServiceRow): ServiceEntity {
  let reqs: string[] = [];
  if (row.requirements) {
    try {
      const parsed = JSON.parse(row.requirements);
      if (Array.isArray(parsed)) {
        reqs = parsed.map((item) => (typeof item === "string" ? item.trim() : String(item?.nama || item?.name || ""))).filter(Boolean);
      }
    } catch {
      reqs = [];
    }
  }

  return {
    id: row.id,
    kode_layanan: row.kode_layanan,
    nama_layanan: row.nama_layanan,
    kategori: row.kategori,
    memerlukan_samsat_tujuan: Number(row.memerlukan_samsat_tujuan || 0),
    deskripsi: row.deskripsi || "",
    requirements: reqs,
    requirements_version: Number((row as any).requirements_version || 1),
    estimasi_hari_min:
      row.estimasi_hari_min !== null && row.estimasi_hari_min !== undefined
        ? Number(row.estimasi_hari_min)
        : null,
    estimasi_hari_max:
      row.estimasi_hari_max !== null && row.estimasi_hari_max !== undefined
        ? Number(row.estimasi_hari_max)
        : null,
    estimasi_durasi_label: row.estimasi_durasi_label ?? null,
    estimation_template_r4_id: row.estimation_template_r4_id ?? null,
    estimation_template_r2_id: row.estimation_template_r2_id ?? null,
    status_aktif: Number(row.status_aktif ?? 1),
    urutan: Number(row.urutan ?? 1),
    created_at: row.created_at,
    updated_at: row.updated_at,
  };
}

export class DbServiceRepository {
  private _hasVersionCol?: boolean;
  public hasRequirementsVersionColumn(): boolean {
    try {
      const cols = db.prepare("PRAGMA table_info(services)").all() as { name: string }[];
      this._hasVersionCol = cols.some((c) => c.name === "requirements_version");
    } catch {
      this._hasVersionCol = false;
    }
    return Boolean(this._hasVersionCol);
  }

  public getAll(): ServiceEntity[] {
    const stmt = db.prepare("SELECT * FROM services ORDER BY urutan ASC, created_at ASC");
    const rows = stmt.all() as RawServiceRow[];
    return rows.map(parseServiceRow);
  }

  public getActive(): ServiceEntity[] {
    const stmt = db.prepare("SELECT * FROM services WHERE status_aktif = 1 ORDER BY urutan ASC, created_at ASC");
    const rows = stmt.all() as RawServiceRow[];
    return rows.map(parseServiceRow);
  }

  public getById(id: string): ServiceEntity | undefined {
    const stmt = db.prepare("SELECT * FROM services WHERE id = ?");
    const row = stmt.get(id) as RawServiceRow | undefined;
    return row ? parseServiceRow(row) : undefined;
  }

  public getByKode(kode: string): ServiceEntity | undefined {
    const stmt = db.prepare("SELECT * FROM services WHERE UPPER(kode_layanan) = UPPER(?)");
    const row = stmt.get(kode) as RawServiceRow | undefined;
    return row ? parseServiceRow(row) : undefined;
  }

  private hasSsotSlaColumns(): boolean {
    try {
      const cols = db.prepare("PRAGMA table_info(services)").all() as { name: string }[];
      return cols.some((c) => c.name === "estimasi_hari_min");
    } catch {
      return false;
    }
  }

  public update(
    id: string,
    updates: Partial<{
      nama_layanan: string;
      deskripsi: string;
      requirements: string[];
      status_aktif: number;
      urutan: number;
      kategori: string;
      estimasi_hari_min: number | null;
      estimasi_hari_max: number | null;
      estimasi_durasi_label: string | null;
      estimation_template_r4_id: string | null;
      estimation_template_r2_id: string | null;
    }>
  ): ServiceEntity | undefined {
    const existing = this.getById(id);
    if (!existing) return undefined;

    const newNama = updates.nama_layanan !== undefined ? updates.nama_layanan.trim() : existing.nama_layanan;
    const newDeskripsi = updates.deskripsi !== undefined ? updates.deskripsi.trim() : existing.deskripsi;
    const newRequirements = updates.requirements !== undefined ? updates.requirements.filter((r) => typeof r === "string" && r.trim().length > 0) : existing.requirements;
    const newStatusAktif = updates.status_aktif !== undefined ? updates.status_aktif : existing.status_aktif;
    const newUrutan = updates.urutan !== undefined ? updates.urutan : existing.urutan;
    const newKategori = updates.kategori !== undefined ? updates.kategori.trim() : existing.kategori;
    const newHariMin = updates.estimasi_hari_min !== undefined ? updates.estimasi_hari_min : (existing.estimasi_hari_min ?? null);
    const newHariMax = updates.estimasi_hari_max !== undefined ? updates.estimasi_hari_max : (existing.estimasi_hari_max ?? null);
    const newDurasiLabel =
      updates.estimasi_durasi_label !== undefined
        ? (updates.estimasi_durasi_label ? updates.estimasi_durasi_label.trim() : null)
        : (existing.estimasi_durasi_label ?? null);
    const newTplR4 =
      updates.estimation_template_r4_id !== undefined
        ? (updates.estimation_template_r4_id ? updates.estimation_template_r4_id.trim() : null)
        : (existing.estimation_template_r4_id ?? null);
    const newTplR2 =
      updates.estimation_template_r2_id !== undefined
        ? (updates.estimation_template_r2_id ? updates.estimation_template_r2_id.trim() : null)
        : (existing.estimation_template_r2_id ?? null);

    const reqsChanged = updates.requirements !== undefined && (
      newRequirements.length !== existing.requirements.length ||
      newRequirements.some((r, i) => r !== existing.requirements[i])
    );
    const existingVersion = Number(existing.requirements_version || 1);
    const newRequirementsVersion = reqsChanged ? existingVersion + 1 : existingVersion;

    if (this.hasRequirementsVersionColumn() && this.hasSsotSlaColumns()) {
      const stmt = db.prepare(`
        UPDATE services
        SET nama_layanan = ?,
            deskripsi = ?,
            requirements = ?,
            requirements_version = ?,
            status_aktif = ?,
            urutan = ?,
            kategori = ?,
            estimasi_hari_min = ?,
            estimasi_hari_max = ?,
            estimasi_durasi_label = ?,
            estimation_template_r4_id = ?,
            estimation_template_r2_id = ?,
            updated_at = datetime('now')
        WHERE id = ?
      `);
      stmt.run(
        newNama,
        newDeskripsi,
        JSON.stringify(newRequirements),
        newRequirementsVersion,
        newStatusAktif,
        newUrutan,
        newKategori,
        newHariMin,
        newHariMax,
        newDurasiLabel,
        newTplR4,
        newTplR2,
        id
      );
    } else if (this.hasRequirementsVersionColumn()) {
      const stmt = db.prepare(`
        UPDATE services
        SET nama_layanan = ?,
            deskripsi = ?,
            requirements = ?,
            requirements_version = ?,
            status_aktif = ?,
            urutan = ?,
            kategori = ?,
            updated_at = datetime('now')
        WHERE id = ?
      `);
      stmt.run(
        newNama,
        newDeskripsi,
        JSON.stringify(newRequirements),
        newRequirementsVersion,
        newStatusAktif,
        newUrutan,
        newKategori,
        id
      );
    } else {
      const stmt = db.prepare(`
        UPDATE services
        SET nama_layanan = ?,
            deskripsi = ?,
            requirements = ?,
            status_aktif = ?,
            urutan = ?,
            kategori = ?,
            updated_at = datetime('now')
        WHERE id = ?
      `);
      stmt.run(
        newNama,
        newDeskripsi,
        JSON.stringify(newRequirements),
        newStatusAktif,
        newUrutan,
        newKategori,
        id
      );
    }

    // Synchronize service_name across dependent tables if nama_layanan changed
    if (newNama !== existing.nama_layanan) {
      try {
        // 1. Sync service_pricing_configs through canonical single writer
        dbPricingRepository.renameServiceInPricingConfigs(id, existing.kode_layanan, newNama);

        // 2. Sync active orders (only non-archived orders to preserve historical records)
        db.prepare(`
          UPDATE orders
          SET layanan = ?, updated_at = datetime('now')
          WHERE service_id = ? AND is_archived = 0
        `).run(newNama, id);

        // 3. Sync unpaid invoices
        db.prepare(`
          UPDATE finance_invoices
          SET layanan = ?, updated_at = datetime('now')
          WHERE service_id = ? AND status != 'PAID'
        `).run(newNama, id);
      } catch (err) {
        console.warn("[DbServiceRepository] Warning syncing service_name to dependent tables:", err);
      }
    }

    return this.getById(id);
  }

  public delete(id: string): { success: boolean; softDeactivated?: boolean; message?: string } {
    // 1. Check if referenced by orders or invoices
    const orderUsage = db.prepare("SELECT COUNT(*) as count FROM orders WHERE service_id = ?").get(id) as { count: number };
    const invoiceUsage = db.prepare("SELECT COUNT(*) as count FROM finance_invoices WHERE service_id = ?").get(id) as { count: number };
    const pricingUsage = db.prepare("SELECT COUNT(*) as count FROM service_pricing_configs WHERE service_id = ?").get(id) as { count: number };

    const totalUsage = (orderUsage?.count || 0) + (invoiceUsage?.count || 0) + (pricingUsage?.count || 0);
    if (totalUsage > 0) {
      // Soft-deactivate to prevent breaking foreign keys or losing transaction history
      db.prepare("UPDATE services SET status_aktif = 0, updated_at = datetime('now') WHERE id = ?").run(id);
      return {
        success: true,
        softDeactivated: true,
        message: `Layanan memiliki riwayat ${totalUsage} data transaksi/konfigurasi, sehingga statusnya dinonaktifkan (bukan dihapus permanen) demi menjaga integritas data.`
      };
    }

    db.prepare("DELETE FROM services WHERE id = ?").run(id);
    return { success: true, softDeactivated: false, message: "Layanan berhasil dihapus permanen." };
  }
}

export const serviceRepository = new DbServiceRepository();
