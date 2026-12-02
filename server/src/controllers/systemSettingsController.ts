/**
 * System Settings & Regional Tax Rules SSOT Controller
 * Admin SUN89 — Biro Jasa Management System
 */

import { Request, Response, NextFunction } from "express";
import { dbSystemSettingsRepository, SsotApprovalStatus } from "../repositories/dbSystemSettingsRepository";
import { dbAuditRepository } from "../repositories/dbAuditRepository";
import { dbPaymentMethodRepository } from "../repositories/dbPaymentMethodRepository";
import { ApiError } from "../middleware/errorHandler";

function actorName(req: Request): string {
  const user = (req as any).user;
  return user?.nama || user?.email || user?.userId || "SPV";
}

function logSsotAudit(req: Request, action: string, details: string, metadata: Record<string, any>): void {
  const user = (req as any).user;
  try {
    dbAuditRepository.save({
      id: `log-ssot-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      userId: user?.userId || "usr-system",
      userName: actorName(req),
      userRole: user?.role || "administrator",
      action,
      module: "Konfigurasi Bisnis SSOT",
      createdAt: new Date().toISOString(),
      details,
      metadata,
    });
  } catch {
    // non-fatal audit log write
  }
}

export function getSsotOverview(req: Request, res: Response, next: NextFunction): void {
  try {
    const settings = dbSystemSettingsRepository.getAllSettings();
    const regionalRules = dbSystemSettingsRepository.getAllRegionalRules();
    const diagnostics = dbSystemSettingsRepository.getSsotDiagnosticsSummary();
    const activePaymentMethods = dbPaymentMethodRepository.getActive();

    res.json({
      success: true,
      data: {
        settings,
        regionalRules,
        diagnostics,
        activePaymentMethods: activePaymentMethods.map((pm) => ({
          id: pm.id,
          namaMetode: pm.nama_metode,
          tipe: pm.bank ? "BANK" : "TUNAI",
          namaBank: pm.bank || "",
          nomorRekening: pm.nomor_rekening || "",
          atasNama: pm.nama_rekening || "",
          status: pm.status,
        })),
      },
    });
  } catch (err) {
    next(err);
  }
}

export function updateSystemSetting(req: Request, res: Response, next: NextFunction): void {
  try {
    const key = Array.isArray(req.params.key) ? req.params.key[0] : String(req.params.key || "");
    const existing = dbSystemSettingsRepository.getSettingByKey(key);
    if (!existing) {
      throw new ApiError(404, "SETTING_NOT_FOUND", `Konfigurasi SSOT '${key}' tidak ditemukan.`);
    }

    const { value, approvalStatus, conflictNotes, isActive } = req.body || {};
    if (value === undefined) {
      throw new ApiError(400, "INVALID_SETTING_VALUE", "Field 'value' wajib disertakan.");
    }

    if (existing.valueType === "number") {
      const num = Number(value);
      if (!Number.isFinite(num) || num < 0) {
        throw new ApiError(400, "INVALID_NUMERIC_SETTING", `Nilai '${key}' harus berupa angka non-negatif.`);
      }
      if (key === "tax_floor_tolerance_ratio" && (num <= 0 || num > 1)) {
        throw new ApiError(400, "INVALID_RATIO_SETTING", "Rasio toleransi pajak harus antara 0.01 dan 1.0.");
      }
      if (key === "invoice_due_days" && num < 1) {
        throw new ApiError(400, "INVALID_DUE_DAYS", "Batas jatuh tempo invoice minimal 1 hari.");
      }
    }

    let parsedValue = existing.valueType === "number" ? Number(value) : value;
    const nextStatus: SsotApprovalStatus =
      approvalStatus === "PENDING_APPROVAL" ? "PENDING_APPROVAL" : "APPROVED";

    if (key === "company_profile" && nextStatus === "APPROVED") {
      if (!parsedValue || typeof parsedValue !== "object" || Array.isArray(parsedValue)) {
        throw new ApiError(400, "INVALID_COMPANY_PROFILE", "Payload company_profile harus berupa objek JSON.");
      }
      if ((parsedValue as any).configured === false) {
        throw new ApiError(
          400,
          "INVALID_COMPANY_PROFILE",
          "company_profile dengan configured=false tidak boleh disetujui (APPROVED)."
        );
      }
      const requiredFields = ["namaBiro", "alamat", "telepon", "kotaCetak"] as const;
      for (const f of requiredFields) {
        if (!String((parsedValue as any)[f] || "").trim()) {
          throw new ApiError(
            400,
            "INVALID_COMPANY_PROFILE",
            `Field profil perusahaan '${f}' wajib diisi sebelum status disetujui (APPROVED).`
          );
        }
      }
      parsedValue = { ...(parsedValue as Record<string, any>), configured: true };
    }

    if (key === "primary_invoice_payment_method_id" && nextStatus === "APPROVED") {
      if (!parsedValue || typeof parsedValue !== "object" || Array.isArray(parsedValue)) {
        throw new ApiError(
          400,
          "INVALID_PRIMARY_PAYMENT_METHOD",
          "Payload primary_invoice_payment_method_id harus berupa objek JSON."
        );
      }
      if ((parsedValue as any).configured === false) {
        throw new ApiError(
          400,
          "INVALID_PRIMARY_PAYMENT_METHOD",
          "primary_invoice_payment_method_id dengan configured=false tidak boleh disetujui (APPROVED)."
        );
      }
      const pmId = String((parsedValue as any)?.paymentMethodId || "").trim();
      if (!pmId) {
        throw new ApiError(
          400,
          "INVALID_PRIMARY_PAYMENT_METHOD",
          "paymentMethodId wajib dipilih sebelum menyetujui rekening utama Invoice."
        );
      }
      const pm = dbPaymentMethodRepository.getById(pmId);
      if (!pm || String(pm.status || "").trim().toLowerCase() !== "aktif") {
        throw new ApiError(
          400,
          "INVALID_PRIMARY_PAYMENT_METHOD",
          `Metode pembayaran '${pmId}' tidak ditemukan atau berstatus Nonaktif.`
        );
      }
      const isCashMethod =
        pm.id === "pm-cash" ||
        /^(tunai|cash)$/i.test(String(pm.nama_metode || "").trim()) ||
        /^(tunai|cash)$/i.test(String(pm.bank || "").trim());
      if (isCashMethod || !String(pm.bank || "").trim() || !String(pm.nomor_rekening || "").trim() || !String(pm.nama_rekening || "").trim()) {
        throw new ApiError(
          400,
          "INVALID_PRIMARY_PAYMENT_METHOD",
          "Rekening utama Invoice/WhatsApp wajib berupa rekening transfer bank aktif yang memiliki bank, nomor rekening, dan nama pemilik rekening."
        );
      }
      parsedValue = { ...(parsedValue as Record<string, any>), configured: true };
    }

    const updated = dbSystemSettingsRepository.upsertSetting(
      key,
      {
        value: parsedValue,
        approvalStatus: nextStatus,
        conflictNotes: conflictNotes !== undefined ? conflictNotes : existing.conflictNotes,
        isActive,
      },
      actorName(req)
    );

    if (!updated) {
      throw new ApiError(500, "SETTING_UPDATE_FAILED", `Gagal memperbarui konfigurasi '${key}'.`);
    }

    logSsotAudit(
      req,
      "UPDATE_SSOT_SETTING",
      `Memperbarui konfigurasi SSOT '${key}' (status: ${updated.approvalStatus}, v${updated.version}).`,
      { key, approvalStatus: updated.approvalStatus, version: updated.version }
    );

    res.json({ success: true, data: updated });
  } catch (err) {
    next(err);
  }
}

export function updateRegionalTaxRule(req: Request, res: Response, next: NextFunction): void {
  try {
    const id = Array.isArray(req.params.id) ? req.params.id[0] : String(req.params.id || "");
    const existing = dbSystemSettingsRepository.getRegionalRuleById(id);
    if (!existing) {
      throw new ApiError(404, "REGIONAL_RULE_NOT_FOUND", `Aturan pajak wilayah '${id}' tidak ditemukan.`);
    }

    const body = req.body || {};
    const numericFields = [
      "pkbSplitRatio",
      "pkbBaruMultiplier",
      "opsenPkbMultiplier",
      "opsenBbnkbMultiplier",
      "bbn2NjkbRate",
      "bbn2PkbFallbackRatio",
      "overdueMonthOffset",
      "graceDays",
      "swdklljBbnFeeSplit",
    ] as const;

    for (const field of numericFields) {
      if (body[field] !== undefined && body[field] !== null) {
        const num = Number(body[field]);
        if (!Number.isFinite(num) || num < 0) {
          throw new ApiError(400, "INVALID_REGIONAL_RULE_VALUE", `Field '${field}' harus berupa angka non-negatif atau null.`);
        }
        if ((field === "opsenPkbMultiplier" || field === "opsenBbnkbMultiplier") && num > 1) {
          throw new ApiError(
            400,
            "INVALID_OPSEN_PERCENTAGE_RANGE",
            `Multiplier Opsen '${field}' tidak boleh melebihi 1 (100%). Nilai diterima: ${num}.`
          );
        }
      }
    }

    const updated = dbSystemSettingsRepository.upsertRegionalRule(
      id,
      {
        pkbSplitRatio: body.pkbSplitRatio,
        pkbBaruMultiplier: body.pkbBaruMultiplier,
        opsenPkbMultiplier: body.opsenPkbMultiplier,
        opsenBbnkbMultiplier: body.opsenBbnkbMultiplier,
        bbn2NjkbRate: body.bbn2NjkbRate,
        bbn2PkbFallbackRatio: body.bbn2PkbFallbackRatio,
        isBbn2ExemptDefault: body.isBbn2ExemptDefault,
        overdueMonthOffset: body.overdueMonthOffset,
        graceDays: body.graceDays,
        roundUpPartialMonth: body.roundUpPartialMonth,
        swdklljBbnFeeSplit: body.swdklljBbnFeeSplit,
        approvalStatus:
          body.approvalStatus === "PENDING_APPROVAL"
            ? "PENDING_APPROVAL"
            : body.approvalStatus === "APPROVED"
              ? "APPROVED"
              : existing.approvalStatus,
        conflictNotes: body.conflictNotes,
        isActive: body.isActive,
      },
      actorName(req)
    );

    if (!updated) {
      throw new ApiError(500, "REGIONAL_RULE_UPDATE_FAILED", `Gagal memperbarui aturan wilayah '${id}'.`);
    }

    logSsotAudit(
      req,
      "UPDATE_REGIONAL_TAX_RULE",
      `Memperbarui aturan pajak wilayah '${updated.namaProvinsi}' (${id}, status: ${updated.approvalStatus}).`,
      { id, namaProvinsi: updated.namaProvinsi, approvalStatus: updated.approvalStatus, version: updated.version }
    );

    res.json({ success: true, data: updated });
  } catch (err) {
    next(err);
  }
}
