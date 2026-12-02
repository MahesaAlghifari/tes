/**
 * SQLite Customer Vehicle Repository
 * Admin SUN89 — Biro Jasa Management System (Fase 2D)
 */

import { db, runInTransaction } from "../database/db";

export interface CustomerVehicleRow {
  id: string;
  customer_id: string;
  nopol: string;
  r4_r2: string;
  merk: string | null;
  model: string | null;
  tahun_pembuatan: number | null;
  warna: string | null;
  nama_pemilik_stnk: string | null;
  created_at: string;
}

export class DbVehicleRepository {
  public findById(vehicleId: string): CustomerVehicleRow | undefined {
    return db
      .prepare(
        `SELECT id, customer_id, nopol, r4_r2, merk, model, tahun_pembuatan, warna, nama_pemilik_stnk, created_at
         FROM vehicles WHERE id = ? LIMIT 1`
      )
      .get(vehicleId) as CustomerVehicleRow | undefined;
  }

  public listByCustomerId(customerId: string): CustomerVehicleRow[] {
    return db
      .prepare(
        `SELECT id, customer_id, nopol, r4_r2, merk, model, tahun_pembuatan, warna, nama_pemilik_stnk, created_at
         FROM vehicles
         WHERE customer_id = ?
         ORDER BY created_at DESC, id DESC`
      )
      .all(customerId) as CustomerVehicleRow[];
  }

  public upsertVehicleForCustomer(params: {
    customerId: string;
    nopol: string;
    tipeKendaraan: "Mobil" | "Motor";
    namaPemilikStnk: string;
    merk?: string | null;
    model?: string | null;
    tahunPembuatan?: number | null;
    warna?: string | null;
  }): string | null {
    const cleanNopol = params.nopol.toUpperCase().replace(/\s+/g, " ").trim();
    const compactNopol = cleanNopol.replace(/[\s\-\.]/g, "");
    if (!compactNopol) return null;

    const r4R2 = params.tipeKendaraan === "Motor" ? "R2" : "R4";
    const owner = (params.namaPemilikStnk || "Pemilik Kendaraan").trim();
    const tahun =
      params.tahunPembuatan && !isNaN(Number(params.tahunPembuatan)) && Number(params.tahunPembuatan) >= 1950
        ? Number(params.tahunPembuatan)
        : null;

    const existing = db
      .prepare(
        `SELECT id, customer_id, merk, model, tahun_pembuatan, warna, nama_pemilik_stnk
         FROM vehicles
         WHERE REPLACE(REPLACE(REPLACE(UPPER(nopol), ' ', ''), '-', ''), '.', '') = ?
         LIMIT 1`
      )
      .get(compactNopol) as any;

    if (existing) {
      if (existing.customer_id !== params.customerId) {
        return null;
      }
      db.prepare(
        `
        UPDATE vehicles
        SET
          r4_r2 = ?,
          merk = COALESCE(?, merk),
          model = COALESCE(?, model),
          tahun_pembuatan = COALESCE(?, tahun_pembuatan),
          warna = COALESCE(?, warna),
          nama_pemilik_stnk = COALESCE(NULLIF(?, ''), nama_pemilik_stnk)
        WHERE id = ?
      `
      ).run(
        r4R2,
        params.merk || null,
        params.model || null,
        tahun,
        params.warna || null,
        owner,
        existing.id
      );
      return existing.id;
    }

    const rows = db.prepare("SELECT id FROM vehicles WHERE id GLOB 'VEH-*'").all() as { id: string }[];
    let maxVeh = 0;
    for (const r of rows) {
      const m = r.id.match(/^VEH-(\d+)$/);
      if (m) {
        const n = parseInt(m[1], 10);
        if (!isNaN(n) && n > maxVeh) maxVeh = n;
      }
    }
    const vehicleId = `VEH-${String(maxVeh + 1).padStart(4, "0")}`;

    db.prepare(
      `
      INSERT INTO vehicles (
        id, customer_id, nopol, r4_r2, merk, model, tahun_pembuatan, warna, nama_pemilik_stnk, created_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, datetime('now'))
    `
    ).run(
      vehicleId,
      params.customerId,
      cleanNopol,
      r4R2,
      params.merk || null,
      params.model || null,
      tahun,
      params.warna || null,
      owner
    );

    return vehicleId;
  }

  public deleteVehicleById(vehicleId: string): void {
    runInTransaction(() => {
      db.prepare("UPDATE orders SET vehicle_id = NULL WHERE vehicle_id = ?").run(vehicleId);
      db.prepare("DELETE FROM vehicles WHERE id = ?").run(vehicleId);
    });
  }
}

export const dbVehicleRepository = new DbVehicleRepository();
