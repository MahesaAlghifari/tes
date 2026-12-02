/**
 * Pricing Domain Service
 * Admin SUN89 — Biro Jasa Management System
 */

import { dbPricingRepository } from "../repositories/dbPricingRepository";
import { dbSamsatTariffRepository, normalizeSamsatVehicleType, SamsatVehicleType } from "../repositories/dbSamsatTariffRepository";
import { dbAuditRepository } from "../repositories/dbAuditRepository";
import { dbWilayahRepository } from "../repositories/dbWilayahRepository";
import { SamsatCostItem, ResolvedTariff } from "../../../src/domain/pricing/types";
import { resolveTariff, getComponentJurisdiction } from "../utils/pricingResolver";
import { isEligibleActiveSamsatComponent } from "../../../src/domain/pricing/hargaDasarHelpers";
import { resolveCanonicalActorEmployeeId } from "../utils/actorResolver";
import { ApiError } from "../middleware/errorHandler";
import { TokenPayload } from "../utils/crypto";
import {
  assertCanonicalServicePricingWritePayload,
  normalizeSamsatPricingPayload,
  normalizeServicePricingPayload,
} from "../utils/aliasNormalizer";

export class PricingService {
  private assertNoNewlyEnabledInactiveServiceComponents(
    incomingConfig: any,
    existingConfig?: any
  ): void {
    if (!incomingConfig || typeof incomingConfig !== "object") return;
    const masterItems = dbPricingRepository.getAllSamsatItems();
    const masterById = new Map(masterItems.map((m) => [m.id, m]));

    const previouslyEnabledR4 = new Set<string>();
    const previouslyEnabledR2 = new Set<string>();
    if (Array.isArray(existingConfig?.components)) {
      for (const c of existingConfig.components) {
        if (!c?.pricingItemId) continue;
        if (c.enabled) previouslyEnabledR4.add(String(c.pricingItemId));
        if (c.enabledR2 !== undefined ? c.enabledR2 : c.enabled) {
          previouslyEnabledR2.add(String(c.pricingItemId));
        }
      }
    }

    const checkVehicleSelection = (
      itemId: string,
      enabled: boolean,
      vehicleType: "Mobil" | "Motor",
      prevSet: Set<string>
    ) => {
      if (!enabled || prevSet.has(itemId)) return;
      const masterItem = masterById.get(itemId);
      if (!masterItem) return;
      if (!isEligibleActiveSamsatComponent(masterItem, { vehicleType })) {
        throw new ApiError(
          400,
          "COMPONENT_INACTIVE",
          `Komponen '${masterItem.name || masterItem.namaItem || itemId}' sedang nonaktif di Harga Dasar Samsat dan tidak dapat dipilih pada Biaya Layanan.`
        );
      }
    };

    if (Array.isArray(incomingConfig.components)) {
      for (const c of incomingConfig.components) {
        if (!c?.pricingItemId) continue;
        const itemId = String(c.pricingItemId);
        checkVehicleSelection(itemId, Boolean(c.enabled), "Mobil", previouslyEnabledR4);
        if (c.enabledR2 !== undefined) {
          checkVehicleSelection(itemId, Boolean(c.enabledR2), "Motor", previouslyEnabledR2);
        }
      }
    } else if (incomingConfig.components && typeof incomingConfig.components === "object") {
      for (const [itemId, val] of Object.entries(incomingConfig.components)) {
        checkVehicleSelection(itemId, val === true, "Mobil", previouslyEnabledR4);
      }
    }

    if (incomingConfig.componentsR2 && typeof incomingConfig.componentsR2 === "object") {
      for (const [itemId, val] of Object.entries(incomingConfig.componentsR2)) {
        checkVehicleSelection(itemId, val === true, "Motor", previouslyEnabledR2);
      }
    }
  }

  public getAllSamsatItems(): SamsatCostItem[] {
    return dbPricingRepository.getAllSamsatItems();
  }

  public getSamsatItemById(id: string): SamsatCostItem {
    const item = dbPricingRepository.getSamsatItemById(id);
    if (!item) {
      throw new ApiError(404, "ITEM_NOT_FOUND", `Item harga Samsat '${id}' tidak ditemukan.`);
    }
    return item;
  }

  public updateSamsatItem(id: string, updates: Partial<SamsatCostItem>, user?: TokenPayload | null): SamsatCostItem {
    const existing = this.getSamsatItemById(id);
    normalizeSamsatPricingPayload(updates);
    const success = dbPricingRepository.updateSamsatItem(id, updates);
    if (!success) {
      throw new ApiError(500, "UPDATE_FAILED", `Gagal memperbarui item Samsat ${id}`);
    }

    const updated = this.getSamsatItemById(id);
    if (!updated) {
      throw new ApiError(404, "NOT_FOUND", `Item Samsat ${id} tidak ditemukan setelah pembaruan.`);
    }

    try {
      dbAuditRepository.save({
        id: `log-pricing-upd-${Date.now()}-${Math.random().toString(36).substring(2, 6)}`,
        userId: user?.userId || "usr-system",
        userName: user?.nama || "Admin API",
        userRole: user?.role || "admin",
        action: "UPDATE",
        module: "Master Data - Harga Dasar Samsat",
        details: `Memperbarui harga dasar ${updated.namaItem}: Rp ${(updated.biayaDasar ?? 0).toLocaleString("id-ID")}`,
        metadata: {
          recordId: id,
          itemId: id,
          oldData: existing,
          newData: updated,
        },
        createdAt: new Date().toISOString(),
      });
    } catch (auditErr) {
      console.warn("[PricingService] Failed to record audit log:", auditErr);
    }

    return updated;
  }

  public createSamsatItem(payload: any, user?: TokenPayload | null): SamsatCostItem {
    const body = { ...(payload || {}) };
    normalizeSamsatPricingPayload(body);

    const resolvedName = String(body.namaItem ?? body.name ?? body.nama_item ?? "").trim();
    if (resolvedName.length < 2 || resolvedName.length > 80) {
      throw new ApiError(400, "VALIDATION_ERROR", "Nama komponen Samsat wajib diisi (2–80 karakter).");
    }

    const rawCategory = String(body.kategori ?? body.category ?? "").trim();
    if (rawCategory !== "Mutasi Keluar" && rawCategory !== "Mutasi Masuk") {
      throw new ApiError(400, "VALIDATION_ERROR", "Jenis mutasi harus berupa 'Mutasi Keluar' atau 'Mutasi Masuk'.");
    }
    const category = rawCategory as "Mutasi Keluar" | "Mutasi Masuk";

    const rawScope = String(body.vehicleScope ?? body.tipeKendaraan ?? body.tipe_kendaraan ?? "ALL").trim().toLowerCase();
    let vehicleScope: "ALL" | "Mobil" | "Motor" = "ALL";
    if (rawScope === "mobil" || rawScope === "r4") {
      vehicleScope = "Mobil";
    } else if (rawScope === "motor" || rawScope === "r2") {
      vehicleScope = "Motor";
    }

    const existingItems = dbPricingRepository.getAllSamsatItems();
    const scopesOverlap = (a: "ALL" | "Mobil" | "Motor", b: "ALL" | "Mobil" | "Motor") =>
      a === "ALL" || b === "ALL" || a === b;
    const existingCodesUpper = new Set(
      existingItems.map((it) => String(it.code || "").trim().toUpperCase()).filter(Boolean)
    );

    // Generate next unique sequential code (MK-XX / MM-XX) cleanly when omitted, or validate explicit code format
    let resolvedCode = String(body.code ?? "").trim().toUpperCase();
    if (!resolvedCode) {
      const prefix = category === "Mutasi Keluar" ? "MK" : "MM";
      const existingNums = existingItems
        .map((it) => {
          const m = String(it.code || "").toUpperCase().match(new RegExp(`^${prefix}-(\\d+)$`));
          return m ? Number(m[1]) : 0;
        })
        .filter((n) => Number.isFinite(n));
      let nextNum = (existingNums.length > 0 ? Math.max(...existingNums) : 0) + 1;
      resolvedCode = `${prefix}-${String(nextNum).padStart(2, "0")}`;
      while (existingCodesUpper.has(resolvedCode)) {
        nextNum += 1;
        resolvedCode = `${prefix}-${String(nextNum).padStart(2, "0")}`;
      }
    } else if (!/^[A-Z0-9._-]{2,20}$/.test(resolvedCode)) {
      throw new ApiError(
        400,
        "VALIDATION_ERROR",
        "Kode komponen hanya boleh berisi huruf, angka, '-', '_', atau '.' (2–20 karakter)."
      );
    }

    const normalizedNameKey = resolvedName.toLowerCase();
    const normalizedCodeKey = resolvedCode.toLowerCase();

    for (const existing of existingItems) {
      const existingScope: "ALL" | "Mobil" | "Motor" =
        existing.vehicleScope === "Mobil" || existing.vehicleScope === "Motor" ? existing.vehicleScope : "ALL";
      if (existing.category !== category || !scopesOverlap(existingScope, vehicleScope)) {
        continue;
      }
      if (String(existing.name || existing.namaItem || "").trim().toLowerCase() === normalizedNameKey) {
        throw new ApiError(
          409,
          "DUPLICATE_COMPONENT",
          `Komponen '${resolvedName}' sudah terdaftar pada ${category}.`
        );
      }
      if (existing.code && String(existing.code).trim().toLowerCase() === normalizedCodeKey) {
        throw new ApiError(
          409,
          "DUPLICATE_COMPONENT",
          `Kode komponen '${resolvedCode}' sudah digunakan pada ${category}.`
        );
      }
    }

    const parseOptionalPrice = (raw: unknown, fieldLabel: string): number | undefined => {
      if (raw === undefined || raw === null || raw === "") return undefined;
      const num = Number(raw);
      if (!Number.isFinite(num) || !Number.isInteger(num) || num < 0) {
        throw new ApiError(400, "VALIDATION_ERROR", `${fieldLabel} harus berupa bilangan bulat non-negatif yang valid.`);
      }
      return num;
    };

    const parsedR4 = parseOptionalPrice(body.basePrice ?? body.biayaDasar, "Harga standar Mobil (R4)");
    const parsedR2 = parseOptionalPrice(body.basePriceR2 ?? body.biayaDasarR2, "Harga standar Motor (R2)");

    if (vehicleScope !== "Motor" && parsedR4 === undefined) {
      throw new ApiError(400, "VALIDATION_ERROR", "Tarif standar Mobil (R4) wajib diisi dengan angka bulat non-negatif.");
    }
    if (vehicleScope !== "Mobil" && parsedR2 === undefined) {
      throw new ApiError(400, "VALIDATION_ERROR", "Tarif standar Motor (R2) wajib diisi dengan angka bulat non-negatif.");
    }

    const resolvedBasePrice = vehicleScope === "Motor" ? 0 : (parsedR4 ?? 0);
    const resolvedBasePriceR2 = vehicleScope === "Mobil" ? null : (parsedR2 ?? 0);

    const requestedActive = body.active !== undefined ? Boolean(body.active) : (body.isActive !== undefined ? Boolean(body.isActive) : true);
    const requestedActiveR2 = body.activeR2 !== undefined ? Boolean(body.activeR2) : (body.isActiveR2 !== undefined ? Boolean(body.isActiveR2) : requestedActive);

    const slugBase = resolvedName
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, "-")
      .replace(/^-|-$/g, "") || "komponen";
    const prefixSlug = category === "Mutasi Keluar" ? "mutasi" : "mutasi-masuk";
    let candidateId = `${prefixSlug}-${slugBase}`;
    const existingIds = new Set(existingItems.map((it) => it.id));
    if (existingIds.has(candidateId)) {
      let suffix = 2;
      while (existingIds.has(`${candidateId}-${suffix}`)) {
        suffix++;
      }
      candidateId = `${candidateId}-${suffix}`;
    }

    const newItem: SamsatCostItem = {
      id: candidateId,
      code: resolvedCode,
      name: resolvedName,
      namaItem: resolvedName,
      category,
      kategori: category,
      vehicleScope,
      tipeKendaraan: vehicleScope === "ALL" ? "Mobil & Motor" : vehicleScope,
      basePrice: resolvedBasePrice,
      biayaDasar: resolvedBasePrice,
      basePriceR2: resolvedBasePriceR2,
      biayaDasarR2: resolvedBasePriceR2,
      active: vehicleScope === "Motor" ? false : requestedActive,
      isActive: vehicleScope === "Motor" ? false : requestedActive,
      activeR2: vehicleScope === "Mobil" ? false : requestedActiveR2,
      isActiveR2: vehicleScope === "Mobil" ? false : requestedActiveR2,
      isConfigured: true,
      description: String(body.deskripsi ?? body.description ?? "").trim(),
      deskripsi: String(body.deskripsi ?? body.description ?? "").trim(),
    };

    dbPricingRepository.addSamsatItem(newItem);
    const created = this.getSamsatItemById(candidateId);

    try {
      dbAuditRepository.save({
        id: `log-pricing-crt-${Date.now()}-${Math.random().toString(36).substring(2, 6)}`,
        userId: user?.userId || "usr-system",
        userName: user?.nama || "Admin API",
        userRole: user?.role || "admin",
        action: "CREATE",
        module: "Master Data - Harga Dasar Samsat",
        details: `Menambahkan komponen Samsat baru '${resolvedName}' (${resolvedCode}, ${category}, ${newItem.tipeKendaraan})`,
        metadata: {
          recordId: candidateId,
          itemId: candidateId,
          oldData: null,
          newData: created,
        },
        createdAt: new Date().toISOString(),
      });
    } catch (auditErr) {
      console.warn("[PricingService] Failed to record audit log:", auditErr);
    }

    return created;
  }

  // ─── SERVICE PRICING (BIAYA LAYANAN) ────────────────────────────────────────

  public getAllServicePricing(): any[] {
    return dbPricingRepository.getAllServicePricing();
  }

  public createServicePricing(payload: any, user?: TokenPayload | null): any {
    assertCanonicalServicePricingWritePayload(payload);
    normalizeServicePricingPayload(payload);
    const serviceName = String(payload.serviceName || payload.layanan || payload.service_name || "").trim();
    const wilayah = String(payload.wilayah || payload.namaSamsat || "").trim();

    if (!serviceName || !wilayah) {
      throw new ApiError(400, "VALIDATION_ERROR", "Nama layanan dan wilayah Samsat wajib diisi.");
    }

    const slugify = (text: string) => text.toLowerCase().trim().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");
    const serviceId = payload.serviceId || payload.service_id || slugify(serviceName);
    const samsatId = payload.samsatId || payload.samsat_id || (wilayah.startsWith("samsat-") ? wilayah : `samsat-${slugify(wilayah)}`);
    const id = payload.id || `${serviceId}:${samsatId}`;

    // Referential integrity check: Samsat office must exist in samsat_offices master
    const samsatOffice = dbWilayahRepository.getSamsatOfficeById(samsatId);
    if (!samsatOffice) {
      const allOffices = dbWilayahRepository.getAllSamsatOffices();
      const matched = allOffices.find(
        (o) => o.name.toLowerCase().includes(wilayah.toLowerCase()) || o.wilayah.toLowerCase().includes(wilayah.toLowerCase())
      );
      if (!matched) {
        throw new ApiError(404, "SAMSAT_NOT_FOUND", `Kantor Samsat untuk wilayah '${wilayah}' (${samsatId}) tidak ditemukan dalam master data Samsat.`);
      }
    }

    const existing = dbPricingRepository.getServicePricingById(id);
    if (existing) {
      throw new ApiError(409, "DUPLICATE_CONFIG", `Konfigurasi biaya layanan '${serviceName}' untuk wilayah '${wilayah}' sudah terdaftar.`);
    }

    this.assertNoNewlyEnabledInactiveServiceComponents(payload, null);

    const std = dbPricingRepository.getServiceStandardByServiceId(serviceId);
    const biayaJasa = Number(payload.biayaJasa ?? payload.biayaJasaLengkap ?? 0);
    const biayaAntarJemput = Number(payload.biayaAntarJemput ?? std.biayaAntarJemput);

    if (!Number.isFinite(biayaJasa) || biayaJasa < 0) {
      throw new ApiError(400, "VALIDATION_ERROR", "Biaya jasa harus berupa nominal angka non-negatif yang valid.");
    }
    if (!Number.isFinite(biayaAntarJemput) || biayaAntarJemput < 0) {
      throw new ApiError(400, "VALIDATION_ERROR", "Biaya antar jemput harus berupa nominal angka non-negatif yang valid.");
    }

    const created = dbPricingRepository.createServicePricing(id, {
      ...payload,
      id,
      serviceId,
      serviceName,
      samsatId,
      wilayah,
      biayaJasa,
      biayaAntarJemput,
    });

    try {
      dbAuditRepository.save({
        id: `log-service-pricing-crt-${Date.now()}-${Math.random().toString(36).substring(2, 6)}`,
        userId: user?.userId || "usr-system",
        userName: user?.nama || "Admin API",
        userRole: user?.role || "admin",
        action: "CREATE",
        module: "Master Data - Biaya Layanan",
        details: `Menambahkan konfigurasi biaya layanan ${serviceName} (${wilayah}): Jasa Rp ${biayaJasa.toLocaleString("id-ID")}`,
        metadata: {
          recordId: id,
          id,
          serviceId,
          samsatId,
          wilayah,
          oldData: null,
          newData: created,
        },
        createdAt: new Date().toISOString(),
      });
    } catch (auditErr) {
      console.warn("[PricingService] Failed to record audit log:", auditErr);
    }

    return created;
  }

  public updateServicePricing(id: string, config: any, user?: TokenPayload | null): any {
    assertCanonicalServicePricingWritePayload(config);
    const existing = dbPricingRepository.getServicePricingById(id);
    this.assertNoNewlyEnabledInactiveServiceComponents(config, existing);
    const success = dbPricingRepository.upsertServicePricing(id, config);
    if (!success) {
      throw new ApiError(500, "UPDATE_FAILED", `Gagal memperbarui konfigurasi biaya layanan '${id}'`);
    }

    const updated = dbPricingRepository.getServicePricingById(id);

    try {
      dbAuditRepository.save({
        id: `log-service-pricing-${Date.now()}-${Math.random().toString(36).substring(2, 6)}`,
        userId: user?.userId || "usr-system",
        userName: user?.nama || "Admin API",
        userRole: user?.role || "admin",
        action: "UPDATE",
        module: "Master Data - Biaya Layanan",
        details: `Memperbarui biaya layanan ${id}: Jasa Rp ${Number(config.biayaJasa || 0).toLocaleString("id-ID")}`,
        metadata: {
          recordId: id,
          id,
          oldData: existing || null,
          newData: updated || config,
        },
        createdAt: new Date().toISOString(),
      });
    } catch (auditErr) {
      console.warn("[PricingService] Failed to record audit log:", auditErr);
    }

    return updated;
  }

  public deleteServicePricing(id: string, user?: TokenPayload | null): boolean {
    const existing = dbPricingRepository.getServicePricingById(id);
    if (!existing) {
      throw new ApiError(404, "NOT_FOUND", `Konfigurasi biaya layanan '${id}' tidak ditemukan.`);
    }

    const success = dbPricingRepository.deleteServicePricing(id);
    if (!success) {
      throw new ApiError(500, "DELETE_FAILED", `Gagal menghapus konfigurasi biaya layanan '${id}'.`);
    }

    try {
      dbAuditRepository.save({
        id: `log-service-pricing-del-${Date.now()}-${Math.random().toString(36).substring(2, 6)}`,
        userId: user?.userId || "usr-system",
        userName: user?.nama || "Admin API",
        userRole: user?.role || "admin",
        action: "DELETE",
        module: "Master Data - Biaya Layanan",
        details: `Menghapus konfigurasi biaya layanan ${existing.serviceName || id} (${existing.wilayah || ""})`,
        metadata: {
          recordId: id,
          id,
          oldData: existing,
          newData: null,
        },
        createdAt: new Date().toISOString(),
      });
    } catch (auditErr) {
      console.warn("[PricingService] Failed to record audit log:", auditErr);
    }

    return true;
  }

  // ─── SERVICE STANDARD PRICING (SET TARIF STANDAR) ────────────────────────────

  public getAllServiceStandards() {
    return dbPricingRepository.getAllServiceStandards();
  }

  public updateServiceStandard(serviceId: string, payload: any, user?: TokenPayload | null) {
    if (!serviceId || !serviceId.trim()) {
      throw new ApiError(400, "VALIDATION_ERROR", "serviceId wajib diisi.");
    }
    const existing = dbPricingRepository.getServiceStandardByServiceId(serviceId);
    const numFields: Array<[string, string]> = [
      ["biayaJasaR2", "Tarif Standar Jasa R2"],
      ["biayaJasaR4", "Tarif Standar Jasa R4"],
      ["biayaAntarSaja", "Tarif Standar Antar Saja"],
      ["biayaJemputSaja", "Tarif Standar Jemput Saja"],
      ["biayaAntarJemput", "Tarif Standar Antar Jemput"],
    ];
    for (const [k, label] of numFields) {
      if (payload?.[k] !== undefined && payload?.[k] !== null && payload?.[k] !== "") {
        const val = Number(payload[k]);
        if (!Number.isFinite(val) || val < 0) {
          throw new ApiError(400, "VALIDATION_ERROR", `${label} harus berupa nominal angka non-negatif.`);
        }
      }
    }

    const updated = dbPricingRepository.upsertServiceStandard(serviceId, payload || {});
    try {
      dbAuditRepository.save({
        id: `log-service-std-${Date.now()}-${Math.random().toString(36).substring(2, 6)}`,
        userId: user?.userId || "usr-system",
        userName: user?.nama || "Admin API",
        userRole: user?.role || "admin",
        action: "UPDATE_SERVICE_STANDARD_PRICING",
        module: "Master Data - Tarif Standar",
        details: `Memperbarui tarif standar ${updated.serviceName}: Jasa R2 Rp ${updated.biayaJasaR2.toLocaleString("id-ID")}, R4 Rp ${updated.biayaJasaR4.toLocaleString("id-ID")}`,
        metadata: { oldData: existing, newData: updated },
        createdAt: new Date().toISOString(),
      });
    } catch (auditErr) {
      console.warn("[PricingService] Failed to record audit log:", auditErr);
    }
    return updated;
  }

  public applyServiceStandard(
    serviceId: string,
    payload: {
      target?: "TARIF_JASA" | "BIAYA_OPERASIONAL" | "ALL";
      standard?: any;
      regionScope?: any;
      overridePolicy?: "PRESERVE_EXISTING_CUSTOM" | "OVERWRITE_ALL";
      serviceName?: string;
    },
    user?: TokenPayload | null
  ) {
    if (!serviceId || !serviceId.trim()) {
      throw new ApiError(400, "VALIDATION_ERROR", "serviceId wajib diisi.");
    }
    const target = payload?.target || "ALL";
    if (!["TARIF_JASA", "BIAYA_OPERASIONAL", "ALL"].includes(target)) {
      throw new ApiError(400, "VALIDATION_ERROR", "target penerapan standar tidak valid.");
    }
    const policy = payload?.overridePolicy || "PRESERVE_EXISTING_CUSTOM";
    if (policy !== "PRESERVE_EXISTING_CUSTOM" && policy !== "OVERWRITE_ALL") {
      throw new ApiError(400, "VALIDATION_ERROR", "overridePolicy tidak valid.");
    }
    const result = dbPricingRepository.applyServiceStandardToTargets({
      serviceId,
      serviceName: payload?.serviceName,
      target,
      standard: payload?.standard,
      regionScope: payload?.regionScope,
      overridePolicy: policy,
    });
    try {
      dbAuditRepository.save({
        id: `log-apply-std-${Date.now()}`,
        userId: user?.userId || "usr-system",
        userName: user?.nama || "Admin API",
        userRole: user?.role || "admin",
        action: "APPLY_SERVICE_STANDARD_PRICING",
        module: "Master Data - Tarif Standar",
        details: `Menerapkan tarif standar ${serviceId} (${target}): ${result.updatedCount} Samsat diperbarui, ${result.preservedCount} dipertahankan.`,
        metadata: { serviceId, payload, result },
        createdAt: new Date().toISOString(),
      });
    } catch (auditErr) {
      console.warn("[PricingService] Failed to record audit log:", auditErr);
    }
    return result;
  }

  public batchReplicateServicePricing(
    payload: {
      serviceId: string;
      serviceName?: string;
      sourceConfig: any;
      scope: {
        applyBiayaLayanan: boolean;
        applyBiayaTambahan: boolean;
        applyJasaR2?: boolean;
        applyJasaR4?: boolean;
        applyAntarSaja?: boolean;
        applyJemputSaja?: boolean;
        applyAntarJemput?: boolean;
        applyBiayaLainnya: boolean;
        applyKomponenSamsat?: boolean;
        regionScope?: any;
      };
      overridePolicy: "PRESERVE_EXISTING_CUSTOM" | "OVERWRITE_ALL";
    },
    user?: TokenPayload | null
  ): { updatedCount: number; preservedCount: number; totalCount: number } {
    if (!payload.serviceId) {
      throw new ApiError(400, "VALIDATION_ERROR", "serviceId wajib diisi.");
    }
    if (!payload.sourceConfig || typeof payload.sourceConfig !== "object") {
      throw new ApiError(400, "VALIDATION_ERROR", "sourceConfig wajib berupa objek konfigurasi valid.");
    }
    assertCanonicalServicePricingWritePayload(payload, "Payload batch replikasi biaya layanan");
    assertCanonicalServicePricingWritePayload(
      payload.sourceConfig,
      "sourceConfig replikasi biaya layanan"
    );
    if (!payload.scope || typeof payload.scope !== "object") {
      throw new ApiError(400, "VALIDATION_ERROR", "scope wajib diisi.");
    }
    const policy = payload.overridePolicy || "PRESERVE_EXISTING_CUSTOM";
    if (policy !== "PRESERVE_EXISTING_CUSTOM" && policy !== "OVERWRITE_ALL") {
      throw new ApiError(400, "VALIDATION_ERROR", "overridePolicy tidak valid.");
    }

    if (payload.scope.applyKomponenSamsat) {
      const existingConfigs = dbPricingRepository
        .getAllServicePricing()
        .filter((cfg: any) => cfg.serviceId === payload.serviceId || cfg.service_id === payload.serviceId);
      const sampleExisting = existingConfigs.find(
        (cfg: any) => Array.isArray(cfg.components) && cfg.components.length > 0
      );
      this.assertNoNewlyEnabledInactiveServiceComponents(payload.sourceConfig, sampleExisting || null);
    }

    const result = dbPricingRepository.batchReplicateServicePricing({
      serviceId: payload.serviceId,
      serviceName: payload.serviceName || payload.serviceId,
      sourceConfig: payload.sourceConfig,
      scope: payload.scope,
      overridePolicy: policy,
    });

    dbAuditRepository.save({
      id: `log-batch-replicate-${Date.now()}`,
      userId: user?.userId || "usr-system",
      userName: user?.nama || "Admin API",
      userRole: user?.role || "admin",
      action: "BATCH_REPLICATE_SERVICE_PRICING",
      module: "Biaya Layanan",
      details: `Replikasi massal biaya layanan ${payload.serviceName || payload.serviceId} ke seluruh Samsat: ${result.updatedCount} kantor diperbarui, ${result.preservedCount} kantor khusus dipertahankan (Kebijakan: ${policy}).`,
      metadata: { ...payload, result },
      createdAt: new Date().toISOString(),
    });

    return result;
  }

  // ─── SAMSAT OPERATIONAL TARIFFS (PER-SAMSAT PRICING) ─────────────────────────

  public getSamsatOperationalTariffs(samsatId?: string, tipeKendaraan?: SamsatVehicleType): any[] {
    if (samsatId) {
      return dbSamsatTariffRepository.getBySamsatId(samsatId, true, tipeKendaraan);
    }
    return dbSamsatTariffRepository.getAll(true, tipeKendaraan);
  }

  // ─── CANONICAL PRICING RESOLVER (NATIONAL DEFAULT + PER-SAMSAT OVERRIDE) ───

  public getEffectivePricing(
    samsatId: string,
    jurisdiction: "ASAL" | "TUJUAN" | "STANDARD" = "STANDARD",
    tipeKendaraan: SamsatVehicleType = "Mobil"
  ): ResolvedTariff[] {
    const normalizedType = normalizeSamsatVehicleType(tipeKendaraan);
    const masterItems = dbPricingRepository.getAllSamsatItems();
    const overrides = samsatId ? dbSamsatTariffRepository.getBySamsatId(samsatId, false, normalizedType) : [];
    const overrideMap = new Map<string, any>();
    for (const ov of overrides) {
      overrideMap.set(ov.pricing_item_id, ov);
    }

    return masterItems.map((masterItem) => {
      const override = overrideMap.get(masterItem.id) || null;
      return resolveTariff({ masterItem, override, samsatId, jurisdiction, vehicleType: normalizedType });
    });
  }

  public upsertSamsatOperationalTariff(
    payload: { samsatId: string; pricingItemId: string; nominal: number; tipeKendaraan?: SamsatVehicleType },
    user?: TokenPayload | null
  ): any {
    const { samsatId, pricingItemId, nominal } = payload;
    const normalizedType = normalizeSamsatVehicleType(payload.tipeKendaraan);
    if (!samsatId || typeof samsatId !== "string" || !samsatId.trim()) {
      throw new ApiError(400, "VALIDATION_ERROR", "ID kantor Samsat wajib diisi.");
    }
    if (!pricingItemId || typeof pricingItemId !== "string" || !pricingItemId.trim()) {
      throw new ApiError(400, "VALIDATION_ERROR", "Item komponen tarif wajib diisi.");
    }
    const num = Number(nominal);
    if (!Number.isFinite(num) || num < 0) {
      throw new ApiError(400, "VALIDATION_ERROR", "Nominal tarif harus berupa angka non-negatif (>= 0).");
    }

    // Referential integrity check: Samsat office must exist
    const office = dbWilayahRepository.getSamsatOfficeById(samsatId.trim());
    if (!office) {
      throw new ApiError(404, "SAMSAT_NOT_FOUND", `Kantor Samsat '${samsatId}' tidak ditemukan.`);
    }

    // Referential integrity check: pricingItemId must exist in samsat_pricing master
    const masterItem = dbPricingRepository.getSamsatItemById(pricingItemId.trim());
    if (!masterItem) {
      throw new ApiError(404, "PRICING_ITEM_NOT_FOUND", `Komponen tarif '${pricingItemId}' tidak terdaftar dalam Katalog Nasional Samsat.`);
    }

    const previous = dbSamsatTariffRepository.getByOfficeAndItem(samsatId.trim(), pricingItemId.trim(), false, normalizedType);
    const actorEmployeeId = resolveCanonicalActorEmployeeId(user);
    const saved = dbSamsatTariffRepository.upsert(samsatId.trim(), pricingItemId.trim(), num, actorEmployeeId, normalizedType);

    try {
      dbAuditRepository.save({
        id: `log-samsat-tariff-${Date.now()}-${Math.random().toString(36).substring(2, 6)}`,
        userId: user?.userId || "usr-system",
        userName: user?.nama || "Admin API",
        userRole: user?.role || "admin",
        action: previous ? "UPDATE" : "CREATE",
        module: "Master Data - Harga Dasar Samsat",
        details: `Mengatur tarif override ${masterItem.namaItem || pricingItemId} (${normalizedType}) untuk ${office.name}: Rp ${Math.round(num).toLocaleString("id-ID")}`,
        metadata: {
          recordId: saved?.id || `${samsatId}:${pricingItemId}:${normalizedType}`,
          samsatId,
          pricingItemId,
          tipeKendaraan: normalizedType,
          nominal: Math.round(num),
          oldData: previous || null,
          newData: saved,
        },
        createdAt: new Date().toISOString(),
      });
    } catch (auditErr) {
      console.warn("[PricingService] Failed to record audit log:", auditErr);
    }

    return saved;
  }

  public upsertBatchSamsatOperationalTariffs(
    samsatId: string,
    tariffs: Array<{ pricingItemId: string; nominal: number; tipeKendaraan?: SamsatVehicleType }>,
    user?: TokenPayload | null,
    defaultVehicleType: SamsatVehicleType = "Mobil"
  ): any[] {
    if (!samsatId || typeof samsatId !== "string" || !samsatId.trim()) {
      throw new ApiError(400, "VALIDATION_ERROR", "ID kantor Samsat wajib diisi.");
    }
    if (!Array.isArray(tariffs) || tariffs.length === 0) {
      throw new ApiError(400, "VALIDATION_ERROR", "Daftar komponen tarif operasional wajib diisi.");
    }

    const office = dbWilayahRepository.getSamsatOfficeById(samsatId.trim());
    if (!office) {
      throw new ApiError(404, "SAMSAT_NOT_FOUND", `Kantor Samsat '${samsatId}' tidak ditemukan.`);
    }

    for (const t of tariffs) {
      if (!t.pricingItemId || typeof t.pricingItemId !== "string" || !t.pricingItemId.trim()) {
        throw new ApiError(400, "VALIDATION_ERROR", "Setiap komponen tarif wajib memiliki pricingItemId.");
      }
      const num = Number(t.nominal);
      if (!Number.isFinite(num) || num < 0) {
        throw new ApiError(400, "VALIDATION_ERROR", `Nominal untuk '${t.pricingItemId}' harus berupa angka non-negatif.`);
      }
      const masterItem = dbPricingRepository.getSamsatItemById(t.pricingItemId.trim());
      if (!masterItem) {
        throw new ApiError(404, "PRICING_ITEM_NOT_FOUND", `Komponen tarif '${t.pricingItemId}' tidak terdaftar dalam Katalog Nasional Samsat.`);
      }
    }

    const normalizedDefault = normalizeSamsatVehicleType(defaultVehicleType);
    const actorEmployeeId = resolveCanonicalActorEmployeeId(user);
    const saved = dbSamsatTariffRepository.upsertBatch(samsatId.trim(), tariffs, actorEmployeeId, normalizedDefault);

    dbAuditRepository.save({
      id: `log-samsat-tariffs-batch-${Date.now()}`,
      userId: user?.userId || "usr-system",
      userName: user?.nama || "Admin API",
      userRole: user?.role || "admin",
      action: "UPDATE_SAMSAT_TARIFFS_BATCH",
      module: "Harga Dasar Samsat",
      details: `Memperbarui ${tariffs.length} tarif override (${normalizedDefault}) untuk ${office.name}`,
      metadata: { samsatId, tipeKendaraan: normalizedDefault, count: tariffs.length },
      createdAt: new Date().toISOString(),
    });

    return saved;
  }

  public deleteSamsatOperationalTariff(
    idOrOptions: string | { id?: string; samsatId?: string; pricingItemId?: string; tipeKendaraan?: SamsatVehicleType },
    user?: TokenPayload | null
  ): { success: boolean; reverted: boolean; alreadyDefault?: boolean; fallbackDefault: number | null } {
    let targetId: string | undefined;
    let samsatId: string | undefined;
    let pricingItemId: string | undefined;
    let vehicleType: SamsatVehicleType = "Mobil";

    if (typeof idOrOptions === "string") {
      targetId = idOrOptions;
      const existing = dbSamsatTariffRepository.getById(targetId);
      if (existing) {
        samsatId = existing.samsat_id;
        pricingItemId = existing.pricing_item_id;
        vehicleType = normalizeSamsatVehicleType(existing.tipe_kendaraan);
      }
    } else if (idOrOptions && typeof idOrOptions === "object") {
      targetId = idOrOptions.id;
      samsatId = idOrOptions.samsatId;
      pricingItemId = idOrOptions.pricingItemId;
      vehicleType = normalizeSamsatVehicleType(idOrOptions.tipeKendaraan);
      if (targetId && (!samsatId || !pricingItemId)) {
        const existing = dbSamsatTariffRepository.getById(targetId);
        if (existing) {
          samsatId = existing.samsat_id;
          pricingItemId = existing.pricing_item_id;
          vehicleType = normalizeSamsatVehicleType(existing.tipe_kendaraan);
        }
      }
    }

    let existingRecord: any = null;
    if (targetId) {
      existingRecord = dbSamsatTariffRepository.getById(targetId);
    } else if (samsatId && pricingItemId) {
      existingRecord = dbSamsatTariffRepository.getByOfficeAndItem(samsatId, pricingItemId, false, vehicleType);
    }

    const masterItem = pricingItemId ? dbPricingRepository.getSamsatItemById(pricingItemId) : null;
    const fallbackDefault =
      vehicleType === "Motor" && masterItem?.basePriceR2 !== undefined && masterItem?.basePriceR2 !== null
        ? masterItem.basePriceR2
        : (masterItem?.basePrice ?? masterItem?.biayaDasar ?? null);

    if (!existingRecord) {
      // Idempotent delete: already in national default state
      return {
        success: true,
        reverted: false,
        alreadyDefault: true,
        fallbackDefault,
      };
    }

    const deleteSuccess = targetId
      ? dbSamsatTariffRepository.delete(targetId)
      : dbSamsatTariffRepository.deleteByOfficeAndItem(samsatId!, pricingItemId!, vehicleType);

    if (!deleteSuccess) {
      throw new ApiError(500, "DELETE_FAILED", "Gagal mereset tarif override ke default nasional.");
    }

    try {
      dbAuditRepository.save({
        id: `log-samsat-tariff-del-${Date.now()}-${Math.random().toString(36).substring(2, 6)}`,
        userId: user?.userId || "usr-system",
        userName: user?.nama || "Admin API",
        userRole: user?.role || "admin",
        action: "DELETE",
        module: "Master Data - Harga Dasar Samsat",
        details: `Mereset tarif override ${existingRecord.pricing_item_id} pada ${existingRecord.samsat_id} ke default nasional (Rp ${fallbackDefault?.toLocaleString("id-ID") ?? "0"})`,
        metadata: {
          recordId: existingRecord.id,
          samsatId: existingRecord.samsat_id,
          pricingItemId: existingRecord.pricing_item_id,
          oldData: existingRecord,
          newData: null,
          fallbackDefault,
        },
        createdAt: new Date().toISOString(),
      });
    } catch (auditErr) {
      console.warn("[PricingService] Failed to record audit log:", auditErr);
    }

    return {
      success: true,
      reverted: true,
      alreadyDefault: false,
      fallbackDefault,
    };
  }

  public updateSamsatItemStatus(
    id: string,
    active: boolean,
    user?: TokenPayload | null
  ): SamsatCostItem {
    if (!id || typeof id !== "string" || !id.trim()) {
      throw new ApiError(400, "VALIDATION_ERROR", "ID komponen Samsat wajib diisi.");
    }
    if (typeof active !== "boolean") {
      throw new ApiError(400, "VALIDATION_ERROR", "Status komponen (active) wajib berupa boolean (true/false).");
    }

    const existing = this.getSamsatItemById(id.trim());
    const wasActive = existing.active !== false && existing.isActive !== false;
    if (wasActive === active) {
      throw new ApiError(
        409,
        "CONFLICT",
        `Komponen '${existing.namaItem || existing.name}' sudah dalam status ${active ? "Aktif" : "Nonaktif"}.`
      );
    }

    const success = dbPricingRepository.updateSamsatItem(id.trim(), {
      active,
      isActive: active,
      activeR2: active,
      isActiveR2: active,
    });
    if (!success) {
      throw new ApiError(500, "UPDATE_FAILED", `Gagal memperbarui status komponen '${id}'.`);
    }

    const updated = this.getSamsatItemById(id.trim());
    try {
      dbAuditRepository.save({
        id: `log-pricing-sts-${Date.now()}-${Math.random().toString(36).substring(2, 6)}`,
        userId: user?.userId || "usr-system",
        userName: user?.nama || "Admin API",
        userRole: user?.role || "admin",
        action: active ? "ACTIVATE_COMPONENT" : "DEACTIVATE_COMPONENT",
        module: "Master Data - Harga Dasar Samsat",
        details: `${active ? "Mengaktifkan" : "Menonaktifkan"} komponen Samsat '${updated.namaItem || updated.name}' (${wasActive ? "Aktif" : "Nonaktif"} -> ${active ? "Aktif" : "Nonaktif"}).`,
        metadata: {
          componentId: id.trim(),
          componentName: updated.namaItem || updated.name,
          previousStatus: wasActive ? "Aktif" : "Nonaktif",
          newStatus: active ? "Aktif" : "Nonaktif",
        },
        createdAt: new Date().toISOString(),
      });
    } catch (auditErr) {
      console.warn("[PricingService] Failed to record component status audit log:", auditErr);
    }

    return updated;
  }

  public applySamsatComponentToAll(
    id: string,
    payload: { basePriceR4?: number; basePriceR2?: number; overwriteExisting?: boolean },
    user?: TokenPayload | null
  ): {
    totalOffices: number;
    processedCount: number;
    appliedCount: number;
    alreadyAppliedCount: number;
    skippedExistingCount: number;
    failedCount: number;
    r4Nominal: number;
    r2Nominal: number;
  } {
    if (!id || typeof id !== "string" || !id.trim()) {
      throw new ApiError(400, "VALIDATION_ERROR", "ID komponen Samsat wajib diisi.");
    }
    const existing = this.getSamsatItemById(id.trim());
    if (existing.active === false || existing.isActive === false) {
      throw new ApiError(400, "COMPONENT_INACTIVE", "Komponen nonaktif tidak dapat diterapkan ke seluruh Samsat.");
    }

    const rawR4 = payload?.basePriceR4 ?? existing.basePrice ?? existing.biayaDasar;
    const rawR2 = payload?.basePriceR2 ?? existing.basePriceR2 ?? existing.biayaDasarR2;
    if (rawR4 === undefined || rawR4 === null) {
      throw new ApiError(400, "VALIDATION_ERROR", "Tarif Mobil (R4) wajib diisi.");
    }
    if (rawR2 === undefined || rawR2 === null) {
      throw new ApiError(400, "VALIDATION_ERROR", "Tarif Motor (R2) wajib diisi.");
    }
    const r4Nominal = Number(rawR4);
    const r2Nominal = Number(rawR2);
    if (!Number.isFinite(r4Nominal) || !Number.isInteger(r4Nominal) || r4Nominal < 0) {
      throw new ApiError(400, "VALIDATION_ERROR", "Tarif Mobil (R4) harus berupa angka bulat non-negatif.");
    }
    if (!Number.isFinite(r2Nominal) || !Number.isInteger(r2Nominal) || r2Nominal < 0) {
      throw new ApiError(400, "VALIDATION_ERROR", "Tarif Motor (R2) harus berupa angka bulat non-negatif.");
    }

    const actorEmployeeId = resolveCanonicalActorEmployeeId(user);
    const result = dbPricingRepository.applyComponentTariffsToAllSamsatOffices({
      pricingItemId: id.trim(),
      r4Nominal,
      r2Nominal,
      employeeId: actorEmployeeId,
      overwriteExisting: payload?.overwriteExisting,
    });

    if (result.totalOffices > 0 && result.appliedCount === 0 && result.alreadyAppliedCount === result.totalOffices) {
      throw new ApiError(
        409,
        "ALREADY_APPLIED",
        `Komponen '${existing.namaItem || existing.name}' sudah diterapkan ke seluruh Samsat dengan tarif yang sama.`
      );
    }

    try {
      dbAuditRepository.save({
        id: `log-pricing-apply-all-${Date.now()}-${Math.random().toString(36).substring(2, 6)}`,
        userId: user?.userId || "usr-system",
        userName: user?.nama || "Admin API",
        userRole: user?.role || "admin",
        action: "APPLY_COMPONENT_ALL_SAMSAT",
        module: "Master Data - Harga Dasar Samsat",
        details: `Menerapkan komponen '${existing.namaItem || existing.name}' ke ${result.appliedCount} kantor Samsat (Mobil R4: Rp ${r4Nominal.toLocaleString("id-ID")}, Motor R2: Rp ${r2Nominal.toLocaleString("id-ID")}).`,
        metadata: {
          componentId: id.trim(),
          componentName: existing.namaItem || existing.name,
          r4Nominal,
          r2Nominal,
          ...result,
        },
        createdAt: new Date().toISOString(),
      });
    } catch (auditErr) {
      console.warn("[PricingService] Failed to record apply-all audit log:", auditErr);
    }

    return {
      ...result,
      r4Nominal,
      r2Nominal,
    };
  }
}

export const pricingService = new PricingService();
