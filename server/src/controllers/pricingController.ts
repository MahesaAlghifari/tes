/**
 * Pricing Controller
 * Admin SUN89 — Biro Jasa Management System
 */

import { Response, NextFunction } from "express";
import { AuthenticatedRequest } from "../middleware/auth";
import { pricingService } from "../services/pricingService";
import { normalizeSamsatVehicleType } from "../repositories/dbSamsatTariffRepository";
import {
  normalizeSamsatTariffPayload,
  normalizeServiceStandardPayload,
} from "../utils/aliasNormalizer";

export async function getSamsatItems(req: AuthenticatedRequest, res: Response, next: NextFunction): Promise<void> {
  try {
    const items = pricingService.getAllSamsatItems();
    res.json({ success: true, message: "OK", data: items, timestamp: new Date().toISOString() });
  } catch (err) {
    next(err);
  }
}

export async function getSamsatItemById(req: AuthenticatedRequest, res: Response, next: NextFunction): Promise<void> {
  try {
    const { id } = req.params;
    const item = pricingService.getSamsatItemById(id);
    res.json({ success: true, message: "OK", data: item, timestamp: new Date().toISOString() });
  } catch (err) {
    next(err);
  }
}

export async function updateSamsatItem(req: AuthenticatedRequest, res: Response, next: NextFunction): Promise<void> {
  try {
    const { id } = req.params;
    const updated = pricingService.updateSamsatItem(id, req.body, req.user);
    res.json({ success: true, message: "Harga Samsat berhasil diperbarui.", data: updated, timestamp: new Date().toISOString() });
  } catch (err) {
    next(err);
  }
}

export async function updateSamsatItemStatus(req: AuthenticatedRequest, res: Response, next: NextFunction): Promise<void> {
  try {
    const { id } = req.params;
    const rawActive = req.body?.active !== undefined ? req.body.active : req.body?.isActive;
    const updated = pricingService.updateSamsatItemStatus(id, rawActive, req.user);
    res.json({
      success: true,
      message: updated.active !== false
        ? `Komponen '${updated.namaItem || updated.name}' berhasil diaktifkan.`
        : `Komponen '${updated.namaItem || updated.name}' berhasil dinonaktifkan.`,
      data: updated,
      timestamp: new Date().toISOString(),
    });
  } catch (err) {
    next(err);
  }
}

export async function applySamsatComponentToAll(req: AuthenticatedRequest, res: Response, next: NextFunction): Promise<void> {
  try {
    const { id } = req.params;
    const result = pricingService.applySamsatComponentToAll(
      id,
      {
        basePriceR4: req.body?.basePriceR4 ?? req.body?.basePrice,
        basePriceR2: req.body?.basePriceR2,
        overwriteExisting: req.body?.overwriteExisting,
      },
      req.user
    );
    res.json({
      success: true,
      message:
        result.failedCount > 0
          ? `Komponen diterapkan ke ${result.appliedCount} kantor Samsat (${result.failedCount} gagal).`
          : `Komponen berhasil diterapkan ke ${result.appliedCount} kantor Samsat.`,
      data: result,
      timestamp: new Date().toISOString(),
    });
  } catch (err) {
    next(err);
  }
}

export async function createSamsatItem(req: AuthenticatedRequest, res: Response, next: NextFunction): Promise<void> {
  try {
    const created = pricingService.createSamsatItem(req.body, req.user);
    res.status(201).json({
      success: true,
      message: "Komponen Samsat baru berhasil ditambahkan.",
      data: created,
      timestamp: new Date().toISOString(),
    });
  } catch (err) {
    next(err);
  }
}

export async function getAllServiceStandards(req: AuthenticatedRequest, res: Response, next: NextFunction): Promise<void> {
  try {
    const items = pricingService.getAllServiceStandards();
    res.json({ success: true, message: "OK", data: items, timestamp: new Date().toISOString() });
  } catch (err) {
    next(err);
  }
}

export async function updateServiceStandard(req: AuthenticatedRequest, res: Response, next: NextFunction): Promise<void> {
  try {
    normalizeServiceStandardPayload(req.body);
    const { serviceId } = req.params;
    const updated = pricingService.updateServiceStandard(serviceId, req.body, req.user);
    res.json({
      success: true,
      message: "Tarif standar layanan berhasil disimpan.",
      data: updated,
      timestamp: new Date().toISOString(),
    });
  } catch (err) {
    next(err);
  }
}

export async function applyServiceStandard(req: AuthenticatedRequest, res: Response, next: NextFunction): Promise<void> {
  try {
    normalizeServiceStandardPayload(req.body);
    const { serviceId } = req.params;
    const result = pricingService.applyServiceStandard(serviceId, req.body || {}, req.user);
    res.json({
      success: true,
      message: `Tarif standar berhasil diterapkan (${result.updatedCount} diperbarui, ${result.preservedCount} tarif khusus dipertahankan).`,
      data: result,
      timestamp: new Date().toISOString(),
    });
  } catch (err) {
    next(err);
  }
}

export async function getAllServicePricing(req: AuthenticatedRequest, res: Response, next: NextFunction): Promise<void> {
  try {
    const items = pricingService.getAllServicePricing();
    res.json({ success: true, message: "OK", data: items, timestamp: new Date().toISOString() });
  } catch (err) {
    next(err);
  }
}

export async function updateServicePricing(req: AuthenticatedRequest, res: Response, next: NextFunction): Promise<void> {
  try {
    const { id } = req.params;
    const updated = pricingService.updateServicePricing(id, req.body, req.user);
    res.json({ success: true, message: "Konfigurasi biaya layanan berhasil disimpan.", data: updated, timestamp: new Date().toISOString() });
  } catch (err) {
    next(err);
  }
}

export async function createServicePricing(req: AuthenticatedRequest, res: Response, next: NextFunction): Promise<void> {
  try {
    const created = pricingService.createServicePricing(req.body, req.user);
    res.status(201).json({
      success: true,
      message: "Konfigurasi biaya layanan berhasil ditambahkan.",
      data: created,
      timestamp: new Date().toISOString(),
    });
  } catch (err) {
    next(err);
  }
}

export async function deleteServicePricing(req: AuthenticatedRequest, res: Response, next: NextFunction): Promise<void> {
  try {
    const { id } = req.params;
    pricingService.deleteServicePricing(id, req.user);
    res.json({
      success: true,
      message: "Konfigurasi biaya layanan berhasil dihapus.",
      timestamp: new Date().toISOString(),
    });
  } catch (err) {
    next(err);
  }
}

export async function batchReplicateServicePricing(req: AuthenticatedRequest, res: Response, next: NextFunction): Promise<void> {
  try {
    const result = pricingService.batchReplicateServicePricing(req.body, req.user);
    res.json({
      success: true,
      message: `Replikasi massal biaya layanan berhasil diterapkan (${result.updatedCount} diperbarui, ${result.preservedCount} tarif khusus dipertahankan).`,
      data: result,
      timestamp: new Date().toISOString(),
    });
  } catch (err) {
    next(err);
  }
}

// ─── SAMSAT OPERATIONAL TARIFFS (PER-SAMSAT) CONTROLLER ──────────────────────

export async function getSamsatOperationalTariffs(req: AuthenticatedRequest, res: Response, next: NextFunction): Promise<void> {
  try {
    const samsatId = typeof req.query.samsatId === "string" ? req.query.samsatId : undefined;
    const rawVehicle = typeof req.query.tipeKendaraan === "string" ? req.query.tipeKendaraan.trim() : "";
    const tipeKendaraan = rawVehicle ? normalizeSamsatVehicleType(rawVehicle) : undefined;
    const items = pricingService.getSamsatOperationalTariffs(samsatId, tipeKendaraan);
    res.json({ success: true, message: "OK", data: items, timestamp: new Date().toISOString() });
  } catch (err) {
    next(err);
  }
}

export async function updateSamsatOperationalTariffs(req: AuthenticatedRequest, res: Response, next: NextFunction): Promise<void> {
  try {
    normalizeSamsatTariffPayload(req.body);
    const { samsatId, pricingItemId, nominal, tariffs, tipeKendaraan } = req.body;
    const normalizedVehicle = tipeKendaraan ? normalizeSamsatVehicleType(tipeKendaraan) : "Mobil";
    let result: any;

    if (Array.isArray(tariffs)) {
      result = pricingService.upsertBatchSamsatOperationalTariffs(samsatId, tariffs, req.user, normalizedVehicle);
    } else {
      result = pricingService.upsertSamsatOperationalTariff(
        { samsatId, pricingItemId, nominal, tipeKendaraan: normalizedVehicle },
        req.user
      );
    }

    res.json({
      success: true,
      message: "Tarif operasional Samsat berhasil disimpan.",
      data: result,
      timestamp: new Date().toISOString(),
    });
  } catch (err) {
    next(err);
  }
}

export async function getEffectivePricing(req: AuthenticatedRequest, res: Response, next: NextFunction): Promise<void> {
  try {
    const samsatId = typeof req.query.samsatId === "string" ? req.query.samsatId : "";
    const jurisdiction = (req.query.jurisdiction as any) || "STANDARD";
    const tipeKendaraan = req.query.tipeKendaraan ? normalizeSamsatVehicleType(req.query.tipeKendaraan) : "Mobil";
    const pricing = pricingService.getEffectivePricing(samsatId, jurisdiction, tipeKendaraan);
    res.json({ success: true, message: "OK", data: pricing, timestamp: new Date().toISOString() });
  } catch (err) {
    next(err);
  }
}

export async function deleteSamsatOperationalTariff(req: AuthenticatedRequest, res: Response, next: NextFunction): Promise<void> {
  try {
    const { id } = req.params;
    const samsatId = typeof req.query.samsatId === "string" ? req.query.samsatId : undefined;
    const pricingItemId = typeof req.query.pricingItemId === "string" ? req.query.pricingItemId : undefined;
    const tipeKendaraan = req.query.tipeKendaraan ? normalizeSamsatVehicleType(req.query.tipeKendaraan) : "Mobil";

    const result = pricingService.deleteSamsatOperationalTariff(
      id ? id : { samsatId, pricingItemId, tipeKendaraan },
      req.user
    );

    res.json({
      success: true,
      message: result.reverted
        ? "Tarif override Samsat berhasil direset ke default nasional."
        : "Tarif sudah menggunakan default nasional.",
      data: result,
      timestamp: new Date().toISOString(),
    });
  } catch (err) {
    next(err);
  }
}
