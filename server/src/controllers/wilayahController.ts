/**
 * Wilayah & Samsat Office Controller
 * Admin SUN89 — Biro Jasa Management System
 */

import { Request, Response, NextFunction } from "express";
import { dbWilayahRepository } from "../repositories/dbWilayahRepository";
import { normalizeSamsatOfficeName } from "../utils/samsatNaming";
import { dbAuditRepository } from "../repositories/dbAuditRepository";
import { AuthenticatedRequest } from "../middleware/auth";
import { ApiError } from "../middleware/errorHandler";
import { sanitizeGoogleMapsUrl } from "../../../src/domain/messenger/mapsUrl";

export class WilayahController {
  public getWilayahList(req: Request, res: Response, next: NextFunction): void {
    try {
      const { provinsi, jenis, search, hasSamsat } = req.query as {
        provinsi?: string;
        jenis?: string;
        search?: string;
        hasSamsat?: string;
      };

      const data = dbWilayahRepository.getAllWilayah({
        provinsi,
        jenis,
        search,
        hasSamsat,
      });

      res.json({
        success: true,
        meta: {
          total: data.length,
          sumber: "Keputusan Menteri Dalam Negeri Nomor 300.2.2-2138 Tahun 2025",
          tahun: 2025,
        },
        data,
      });
    } catch (err) {
      next(err);
    }
  }

  public getProvinces(_req: Request, res: Response, next: NextFunction): void {
    try {
      const data = dbWilayahRepository.getProvinces();
      res.json({
        success: true,
        meta: {
          total: data.length,
          sumber: "Keputusan Menteri Dalam Negeri Nomor 300.2.2-2138 Tahun 2025",
          tahun: 2025,
        },
        data,
      });
    } catch (err) {
      next(err);
    }
  }

  public getWilayahByKode(req: Request, res: Response, next: NextFunction): void {
    try {
      const kode = String(req.params.kode);
      const data = dbWilayahRepository.getWilayahByKode(kode);
      if (!data) {
        throw new ApiError(404, "WILAYAH_NOT_FOUND", `Wilayah dengan kode '${kode}' tidak ditemukan`);
      }
      res.json({ success: true, data });
    } catch (err) {
      next(err);
    }
  }

  public getSamsatOffices(_req: Request, res: Response, next: NextFunction): void {
    try {
      const data = dbWilayahRepository.getAllSamsatOffices();
      res.json({
        success: true,
        meta: { total: data.length },
        data,
      });
    } catch (err) {
      next(err);
    }
  }

  public createSamsatOffice(req: Request, res: Response, next: NextFunction): void {
    try {
      const { name, wilayah, alamat, kode_kabupaten_kota, maps_url, mapsUrl } = req.body;
      if (!name || !wilayah) {
        throw new ApiError(400, "VALIDATION_ERROR", "Nama Samsat dan Wilayah wajib diisi");
      }

      const rawMapsUrl = maps_url !== undefined ? maps_url : mapsUrl;
      let validatedMapsUrl: string | undefined = undefined;
      if (rawMapsUrl !== undefined && rawMapsUrl !== null && String(rawMapsUrl).trim() !== "") {
        const sanitized = sanitizeGoogleMapsUrl(String(rawMapsUrl));
        if (!sanitized) {
          throw new ApiError(400, "VALIDATION_ERROR", "URL Google Maps Samsat tidak valid (gunakan format https://maps.google.com/...).");
        }
        validatedMapsUrl = sanitized;
      }

      // Enforce official administrative district on Samsat creation
      if (!kode_kabupaten_kota) {
        throw new ApiError(400, "VALIDATION_ERROR", "Kode wilayah administratif kabupaten/kota wajib diisi.");
      }

      const wilayahRecord = dbWilayahRepository.getWilayahByKode(kode_kabupaten_kota);
      if (!wilayahRecord) {
        throw new ApiError(404, "WILAYAH_NOT_FOUND", `Kode wilayah administratif '${kode_kabupaten_kota}' tidak ditemukan.`);
      }

      const normalizedName = normalizeSamsatOfficeName(
        name,
        wilayahRecord?.jenis_wilayah,
        wilayahRecord?.nama_kabupaten_kota || wilayah
      );

      const created = dbWilayahRepository.addSamsatOffice({
        name: normalizedName,
        wilayah,
        alamat,
        maps_url: validatedMapsUrl,
        kode_kabupaten_kota,
        is_verified: true,
      });

      // Audit Trail Logging
      const user = (req as AuthenticatedRequest).user;
      try {
        dbAuditRepository.save({
          id: `log-samsat-crt-${Date.now()}-${Math.random().toString(36).substring(2, 6)}`,
          userId: user?.userId || "usr-system",
          userName: user?.nama || "Admin API",
          userRole: user?.role || "admin",
          action: "CREATE",
          module: "Master Data - Samsat",
          details: `Menambahkan kantor Samsat baru '${created.name}' (${created.wilayah}) dengan kode wilayah Kemendagri ${kode_kabupaten_kota}.`,
          metadata: {
            recordId: created.id,
            oldData: null,
            newData: created,
          },
          createdAt: new Date().toISOString(),
        });
      } catch (auditErr) {
        console.warn("[WilayahController] Failed to save audit log:", auditErr);
      }

      res.status(201).json({ success: true, data: created });
    } catch (err) {
      next(err);
    }
  }

  public updateSamsatOffice(req: Request, res: Response, next: NextFunction): void {
    try {
      const id = String(req.params.id);
      const updates = req.body;

      const existing = dbWilayahRepository.getSamsatOfficeById(id);
      if (!existing) {
        throw new ApiError(404, "SAMSAT_NOT_FOUND", "Kantor Samsat tidak ditemukan");
      }

      let wilayahRecord = null;
      const targetKode = updates.kode_kabupaten_kota || existing.kode_kabupaten_kota;
      if (targetKode) {
        wilayahRecord = dbWilayahRepository.getWilayahByKode(targetKode);
        if (updates.kode_kabupaten_kota && !wilayahRecord) {
          throw new ApiError(404, "WILAYAH_NOT_FOUND", `Kode wilayah administratif '${updates.kode_kabupaten_kota}' tidak ditemukan.`);
        }
      }

      const normalizedUpdates = { ...updates };
      if (updates.maps_url !== undefined || updates.mapsUrl !== undefined) {
        const rawMapsUrl = updates.maps_url !== undefined ? updates.maps_url : updates.mapsUrl;
        if (rawMapsUrl === null || String(rawMapsUrl).trim() === "") {
          normalizedUpdates.maps_url = "";
        } else {
          const sanitized = sanitizeGoogleMapsUrl(String(rawMapsUrl));
          if (!sanitized) {
            throw new ApiError(400, "VALIDATION_ERROR", "URL Google Maps Samsat tidak valid (gunakan format https://maps.google.com/...).");
          }
          normalizedUpdates.maps_url = sanitized;
        }
        delete normalizedUpdates.mapsUrl;
      }
      if (updates.name) {
        normalizedUpdates.name = normalizeSamsatOfficeName(
          updates.name,
          wilayahRecord?.jenis_wilayah,
          wilayahRecord?.nama_kabupaten_kota || updates.wilayah || existing.wilayah
        );
      }

      const updated = dbWilayahRepository.updateSamsatOffice(id, normalizedUpdates);
      if (!updated) {
        throw new ApiError(404, "SAMSAT_NOT_FOUND", "Kantor Samsat tidak ditemukan");
      }

      const fresh = dbWilayahRepository.getSamsatOfficeById(id);

      // Audit Trail Logging
      const user = (req as AuthenticatedRequest).user;
      try {
        dbAuditRepository.save({
          id: `log-samsat-upd-${Date.now()}-${Math.random().toString(36).substring(2, 6)}`,
          userId: user?.userId || "usr-system",
          userName: user?.nama || "Admin API",
          userRole: user?.role || "admin",
          action: "UPDATE",
          module: "Master Data - Samsat",
          details: `Memperbarui data kantor Samsat '${fresh?.name || id}'.`,
          metadata: {
            recordId: id,
            oldData: existing,
            newData: fresh,
          },
          createdAt: new Date().toISOString(),
        });
      } catch (auditErr) {
        console.warn("[WilayahController] Failed to save audit log:", auditErr);
      }

      res.json({ success: true, data: fresh });
    } catch (err) {
      next(err);
    }
  }

  public deleteSamsatOffice(req: Request, res: Response, next: NextFunction): void {
    try {
      const id = String(req.params.id);

      const existing = dbWilayahRepository.getSamsatOfficeById(id);
      if (!existing) {
        throw new ApiError(404, "SAMSAT_NOT_FOUND", "Kantor Samsat tidak ditemukan");
      }

      const { pricingCount, tariffCount, orderCount } = dbWilayahRepository.getSamsatOfficeUsageCounts(id);

      // Referential integrity check 1: cannot delete if referenced in service_pricing_configs
      if (pricingCount > 0) {
        throw new ApiError(
          409,
          "SAMSAT_IN_USE",
          `Kantor Samsat '${id}' tidak dapat dihapus karena masih digunakan dalam ${pricingCount} konfigurasi biaya layanan. Silakan nonaktifkan status kantor jika tidak lagi beroperasi.`
        );
      }

      // Referential integrity check 2: cannot delete if referenced in samsat_operational_tariffs
      if (tariffCount > 0) {
        throw new ApiError(
          409,
          "SAMSAT_IN_USE",
          `Kantor Samsat '${id}' tidak dapat dihapus karena masih memiliki ${tariffCount} data tarif operasional aktif. Hapus tarif terlebih dahulu atau nonaktifkan status kantor.`
        );
      }

      // Referential integrity check 3: cannot delete if referenced in historical orders
      if (orderCount > 0) {
        throw new ApiError(
          409,
          "SAMSAT_IN_USE",
          `Kantor Samsat '${id}' tidak dapat dihapus karena masih direferensikan dalam ${orderCount} riwayat transaksi order. Kantor tidak boleh dihapus untuk menjaga integritas data historis.`
        );
      }

      const deleted = dbWilayahRepository.deleteSamsatOffice(id);
      if (!deleted) {
        throw new ApiError(404, "SAMSAT_NOT_FOUND", "Kantor Samsat tidak ditemukan");
      }

      // Audit Trail Logging
      const user = (req as AuthenticatedRequest).user;
      try {
        dbAuditRepository.save({
          id: `log-samsat-del-${Date.now()}-${Math.random().toString(36).substring(2, 6)}`,
          userId: user?.userId || "usr-system",
          userName: user?.nama || "Admin API",
          userRole: user?.role || "admin",
          action: "DELETE",
          module: "Master Data - Samsat",
          details: `Menghapus kantor Samsat '${existing.name}' (${id}).`,
          metadata: {
            recordId: id,
            oldData: existing,
            newData: null,
          },
          createdAt: new Date().toISOString(),
        });
      } catch (auditErr) {
        console.warn("[WilayahController] Failed to save audit log:", auditErr);
      }

      res.json({ success: true, message: "Kantor Samsat berhasil dihapus" });
    } catch (err) {
      next(err);
    }
  }
}

export const wilayahController = new WilayahController();
