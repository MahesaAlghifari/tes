/**
 * SQLite Pricing Repository
 * Admin SUN89 — Biro Jasa Management System
 */

import { db } from "../database/db";
import { migrateServiceStandardPricingSchema } from "../database/schema";
import {
  RegionalBulkScopeFilter,
  SamsatCostItem,
  ServiceStandardPricing,
} from "../../../src/domain/pricing/types";
import { SERVICE_STANDARD_BASELINES } from "../../../src/domain/pricing/pricingResolver";
import {
  SERVICE_CANONICAL_BASELINES,
  SLUG_TO_DISPLAY_NAME,
  resolveCanonicalPricingSlug,
  resolveCanonicalServiceDefinition,
} from "../../../src/domain/pricing/serviceRegistry";
import { FORBIDDEN_SERVICE_PRICING_STORAGE_KEYS } from "../utils/aliasNormalizer";

export { SERVICE_CANONICAL_BASELINES };

const _ensuredStandardPricingDbs = new WeakSet<object>();

function ensureServiceStandardColumns(): void {
  if (_ensuredStandardPricingDbs.has(db)) return;
  migrateServiceStandardPricingSchema(db);
  _ensuredStandardPricingDbs.add(db);
}

export function normalizeCanonicalPricingServiceId(serviceIdOrName: string): {
  serviceId: string;
  serviceName: string;
} {
  const raw = String(serviceIdOrName || "").trim();
  const keyLower = raw.toLowerCase();
  const slug = resolveCanonicalPricingSlug(raw);
  const display =
    SLUG_TO_DISPLAY_NAME[slug] ||
    SLUG_TO_DISPLAY_NAME[keyLower] ||
    raw;
  return { serviceId: slug, serviceName: display };
}

function matchesRegionalScope(
  office: {
    id: string;
    name?: string;
    wilayah: string;
    kode_kabupaten_kota?: string | null;
    nama_kabupaten_kota?: string | null;
    kode_provinsi?: string | null;
    nama_provinsi?: string | null;
  },
  scope?: RegionalBulkScopeFilter | null
): boolean {
  if (!scope || !scope.level || scope.level === "ALL") return true;
  const valLower = String(scope.value || "").trim().toLowerCase();
  if (scope.level === "PROVINSI") {
    if (!valLower) return false;
    return (
      String(office.kode_provinsi || "").trim().toLowerCase() === valLower ||
      String(office.nama_provinsi || "").trim().toLowerCase() === valLower
    );
  }
  if (scope.level === "KABKOTA") {
    if (!valLower) return false;
    return (
      String(office.kode_kabupaten_kota || "").trim().toLowerCase() === valLower ||
      String(office.nama_kabupaten_kota || "").trim().toLowerCase() === valLower ||
      String(office.wilayah || "").trim().toLowerCase() === valLower
    );
  }
  if (scope.level === "SAMSAT") {
    const idList = Array.isArray(scope.samsatIds)
      ? scope.samsatIds.map((x) => String(x || "").trim().toLowerCase()).filter(Boolean)
      : [];
    if (idList.length > 0) {
      return (
        idList.includes(String(office.id).trim().toLowerCase()) ||
        idList.includes(String(office.wilayah || "").trim().toLowerCase())
      );
    }
    if (!valLower) return false;
    return (
      String(office.id).trim().toLowerCase() === valLower ||
      String(office.wilayah || "").trim().toLowerCase() === valLower ||
      String(office.name || "").trim().toLowerCase() === valLower
    );
  }
  return true;
}



export function mapRowToSamsatItem(row: any): SamsatCostItem {
    let parsed: any = {};
    if (row.data_json) {
      try {
        parsed = JSON.parse(row.data_json);
      } catch (err) {
        console.warn(`[DbPricingRepository] Gagal parse data_json pada item ${row.id}:`, err);
      }
    }

    // Kolom SQL fisik adalah sumber kanonis utama (Single Source of Truth)
    const rawPrice = row.biaya_dasar !== null && row.biaya_dasar !== undefined
      ? Number(row.biaya_dasar)
      : Number(parsed.basePrice ?? parsed.biayaDasar ?? 0);
    const isValidPrice = !isNaN(rawPrice) && Number.isInteger(rawPrice) && rawPrice >= 0;
    const basePrice = isValidPrice ? rawPrice : 0;

    const name = row.nama_item !== null && row.nama_item !== undefined && row.nama_item !== ""
      ? String(row.nama_item)
      : String(parsed.name ?? parsed.namaItem ?? "");

    const category = row.kategori !== null && row.kategori !== undefined && row.kategori !== ""
      ? String(row.kategori)
      : String(parsed.category ?? parsed.kategori ?? "Layanan Standar");

    const tipeKendaraan = row.tipe_kendaraan !== null && row.tipe_kendaraan !== undefined && row.tipe_kendaraan !== ""
      ? String(row.tipe_kendaraan)
      : String(parsed.tipeKendaraan ?? parsed.tipe_kendaraan ?? "Mobil");

    // Semantik deskripsi: jika kolom SQL tidak null/undefined, gunakan kolom SQL.
    // Jika kolom SQL bernilai NULL di database, fallback ke JSON description, atau string kosong "".
    const description = row.deskripsi !== null && row.deskripsi !== undefined
      ? String(row.deskripsi)
      : (parsed.description ?? parsed.deskripsi ?? "");

    // Physical flags
    const isActive = row.is_active !== null && row.is_active !== undefined
      ? row.is_active === 1
      : (parsed.active !== undefined ? Boolean(parsed.active) : true);

    const isConfigured = isValidPrice && (
      row.is_configured !== null && row.is_configured !== undefined
        ? row.is_configured === 1
        : (basePrice > 0 || parsed.isConfigured === true)
    );

    const rawPriceR2 = row.biaya_dasar_r2 !== null && row.biaya_dasar_r2 !== undefined
      ? Number(row.biaya_dasar_r2)
      : (parsed.basePriceR2 !== undefined && parsed.basePriceR2 !== null
          ? Number(parsed.basePriceR2)
          : (parsed.biayaDasarR2 !== undefined && parsed.biayaDasarR2 !== null ? Number(parsed.biayaDasarR2) : null));
    const hasExplicitPriceR2 = rawPriceR2 !== null && !isNaN(rawPriceR2) && Number.isInteger(rawPriceR2) && rawPriceR2 >= 0;
    const basePriceR2 = hasExplicitPriceR2 ? rawPriceR2 : null;

    const isActiveR2 = row.is_active_r2 !== null && row.is_active_r2 !== undefined
      ? row.is_active_r2 === 1
      : (parsed.activeR2 !== undefined ? Boolean(parsed.activeR2) : (parsed.isActiveR2 !== undefined ? Boolean(parsed.isActiveR2) : isActive));

    // Field dinamis yang hanya ada di JSON dipertahankan seutuhnya
    const code = parsed.code ? String(parsed.code) : "";
    const rawVehicleScope = String(parsed.vehicleScope || "").trim();
    const vehicleScope: "ALL" | "Mobil" | "Motor" =
      rawVehicleScope === "Mobil" || rawVehicleScope === "Motor" || rawVehicleScope === "ALL"
        ? rawVehicleScope
        : "ALL";

    return {
      ...parsed, // 1. Pertahankan seluruh atribut dinamis tambahan yang ada di data_json
      id: row.id,
      code,
      name,
      category: category as any,
      vehicleScope,
      active: isActive,
      basePrice,
      basePriceR2,
      description,
      isConfigured,
      isActive,
      activeR2: isActiveR2,
      isActiveR2,
      createdAt: row.created_at,
      updatedAt: row.updated_at,
      // 2. Properti alias bahasa Indonesia untuk kompatibilitas service & audit logs
      namaItem: name,
      kategori: category,
      tipeKendaraan,
      biayaDasar: basePrice,
      biayaDasarR2: basePriceR2,
      deskripsi: description,
    };
  }

export class DbPricingRepository {
  private mapRowToSamsatItem(row: any): SamsatCostItem {
    return mapRowToSamsatItem(row);
  }

  public getAllSamsatItems(): SamsatCostItem[] {
    const stmt = db.prepare("SELECT * FROM samsat_pricing ORDER BY kategori ASC, nama_item ASC");
    const rows = stmt.all() as any[];
    return rows.map((r) => this.mapRowToSamsatItem(r));
  }

  public getSamsatItemById(id: string): SamsatCostItem | undefined {
    const stmt = db.prepare("SELECT * FROM samsat_pricing WHERE id = ?");
    const row = stmt.get(id) as any;
    if (!row) return undefined;
    return this.mapRowToSamsatItem(row);
  }

  public updateSamsatItem(id: string, updates: Partial<SamsatCostItem>): boolean {
    const existing = this.getSamsatItemById(id);
    if (!existing) return false;

    // Resolve nilai kanonis dari updates atau existing (SQL-derived)
    const resolvedName = updates.namaItem !== undefined
      ? String(updates.namaItem)
      : (updates.name !== undefined ? String(updates.name) : existing.name);

    const resolvedCategory = updates.kategori !== undefined
      ? String(updates.kategori)
      : (updates.category !== undefined ? String(updates.category) : existing.category);

    const resolvedTipeKendaraan = (updates as any).tipeKendaraan !== undefined
      ? String((updates as any).tipeKendaraan)
      : ((updates as any).tipe_kendaraan !== undefined
          ? String((updates as any).tipe_kendaraan)
          : ((existing as any).tipeKendaraan || "Mobil"));

    const resolvedBasePrice = updates.biayaDasar !== undefined
      ? Math.max(0, Math.round(Number(updates.biayaDasar)))
      : (updates.basePrice !== undefined ? Math.max(0, Math.round(Number(updates.basePrice))) : existing.basePrice);

    const rawIncomingR2 = updates.biayaDasarR2 !== undefined ? updates.biayaDasarR2 : updates.basePriceR2;
    const resolvedBasePriceR2 = rawIncomingR2 === null
      ? null
      : (rawIncomingR2 !== undefined
          ? Math.max(0, Math.round(Number(rawIncomingR2)))
          : (existing.basePriceR2 ?? null));

    const resolvedDeskripsi = updates.deskripsi !== undefined
      ? (updates.deskripsi !== null ? String(updates.deskripsi) : "")
      : (updates.description !== undefined ? (updates.description !== null ? String(updates.description) : "") : (existing.description || ""));

    const resolvedIsActive = (updates as any).isActive !== undefined
      ? ((updates as any).isActive ? 1 : 0)
      : (updates.active !== undefined ? (updates.active ? 1 : 0) : (existing.isActive !== false && existing.active !== false ? 1 : 0));

    const resolvedIsActiveR2 = (updates as any).isActiveR2 !== undefined
      ? ((updates as any).isActiveR2 ? 1 : 0)
      : ((updates as any).activeR2 !== undefined
          ? ((updates as any).activeR2 ? 1 : 0)
          : (existing.isActiveR2 !== false && existing.activeR2 !== false ? 1 : 0));

    const isUpdatingPrice =
      updates.biayaDasar !== undefined ||
      updates.basePrice !== undefined ||
      updates.biayaDasarR2 !== undefined ||
      updates.basePriceR2 !== undefined;

    const resolvedIsConfigured = (updates as any).isConfigured !== undefined
      ? ((updates as any).isConfigured ? 1 : 0)
      : isUpdatingPrice &&
          ((resolvedBasePrice !== null && Number.isFinite(resolvedBasePrice) && resolvedBasePrice >= 0) ||
            (resolvedBasePriceR2 !== null && Number.isFinite(resolvedBasePriceR2) && resolvedBasePriceR2 >= 0))
        ? 1
        : (existing.isConfigured ? 1 : 0);

    // Sinkronkan seluruh payload data_json agar tidak bertentangan dengan kolom SQL fisik
    const mergedJsonPayload = {
      ...existing,
      ...updates,
      id,
      name: resolvedName,
      namaItem: resolvedName,
      category: resolvedCategory,
      kategori: resolvedCategory,
      tipeKendaraan: resolvedTipeKendaraan,
      basePrice: resolvedBasePrice,
      biayaDasar: resolvedBasePrice,
      basePriceR2: resolvedBasePriceR2,
      biayaDasarR2: resolvedBasePriceR2,
      description: resolvedDeskripsi,
      deskripsi: resolvedDeskripsi,
      active: resolvedIsActive === 1,
      isActive: resolvedIsActive === 1,
      activeR2: resolvedIsActiveR2 === 1,
      isActiveR2: resolvedIsActiveR2 === 1,
      isConfigured: resolvedIsConfigured === 1,
    };

    const stmt = db.prepare(`
      UPDATE samsat_pricing SET
        nama_item = ?,
        kategori = ?,
        tipe_kendaraan = ?,
        biaya_dasar = ?,
        biaya_dasar_r2 = ?,
        deskripsi = ?,
        is_active = ?,
        is_active_r2 = ?,
        is_configured = ?,
        data_json = ?,
        updated_at = datetime('now')
      WHERE id = ?
    `);

    const res = stmt.run(
      resolvedName,
      resolvedCategory,
      resolvedTipeKendaraan,
      resolvedBasePrice,
      resolvedBasePriceR2,
      resolvedDeskripsi,
      resolvedIsActive,
      resolvedIsActiveR2,
      resolvedIsConfigured,
      JSON.stringify(mergedJsonPayload),
      id
    );

    return res.changes > 0;
  }

  public addSamsatItem(item: SamsatCostItem): void {
    const resolvedName = item.namaItem !== undefined
      ? String(item.namaItem).trim()
      : (item.name !== undefined ? String(item.name).trim() : "Item Samsat");

    const resolvedCategory = item.kategori !== undefined
      ? String(item.kategori).trim()
      : (item.category !== undefined ? String(item.category).trim() : "Mutasi Keluar");

    const rawVehicleScope = String((item as any).vehicleScope || "").trim();
    const vehicleScope: "ALL" | "Mobil" | "Motor" =
      rawVehicleScope === "Mobil" || rawVehicleScope === "Motor" || rawVehicleScope === "ALL"
        ? rawVehicleScope
        : "ALL";

    const resolvedTipeKendaraan = (item as any).tipeKendaraan !== undefined
      ? String((item as any).tipeKendaraan)
      : ((item as any).tipe_kendaraan !== undefined
          ? String((item as any).tipe_kendaraan)
          : (vehicleScope === "ALL" ? "Mobil & Motor" : vehicleScope));

    const resolvedBasePrice = item.biayaDasar !== undefined
      ? Math.max(0, Math.round(Number(item.biayaDasar)))
      : (item.basePrice !== undefined ? Math.max(0, Math.round(Number(item.basePrice))) : 0);

    const rawPriceR2 = item.biayaDasarR2 !== undefined ? item.biayaDasarR2 : item.basePriceR2;
    const resolvedBasePriceR2 = rawPriceR2 !== undefined && rawPriceR2 !== null
      ? Math.max(0, Math.round(Number(rawPriceR2)))
      : (vehicleScope === "Mobil" ? null : resolvedBasePrice);

    const resolvedIsActive = vehicleScope === "Motor"
      ? 0
      : ((item as any).isActive !== undefined
          ? ((item as any).isActive ? 1 : 0)
          : (item.active !== false ? 1 : 0));

    const resolvedIsActiveR2 = vehicleScope === "Mobil"
      ? 0
      : ((item as any).isActiveR2 !== undefined
          ? ((item as any).isActiveR2 ? 1 : 0)
          : ((item as any).activeR2 !== undefined
              ? ((item as any).activeR2 ? 1 : 0)
              : (item.active !== false ? 1 : 0)));

    const resolvedIsConfigured = (item as any).isConfigured !== undefined
      ? ((item as any).isConfigured ? 1 : 0)
      : 1;

    const resolvedDeskripsi = item.deskripsi !== undefined
      ? (item.deskripsi !== null ? String(item.deskripsi) : "")
      : (item.description !== undefined ? (item.description !== null ? String(item.description) : "") : "");

    const resolvedCode = item.code ? String(item.code).trim() : "";

    const jsonPayload = {
      ...item,
      id: item.id,
      code: resolvedCode,
      name: resolvedName,
      namaItem: resolvedName,
      category: resolvedCategory,
      kategori: resolvedCategory,
      vehicleScope,
      tipeKendaraan: resolvedTipeKendaraan,
      basePrice: resolvedBasePrice,
      biayaDasar: resolvedBasePrice,
      basePriceR2: resolvedBasePriceR2,
      biayaDasarR2: resolvedBasePriceR2,
      active: resolvedIsActive === 1,
      isActive: resolvedIsActive === 1,
      activeR2: resolvedIsActiveR2 === 1,
      isActiveR2: resolvedIsActiveR2 === 1,
      isConfigured: resolvedIsConfigured === 1,
      description: resolvedDeskripsi,
      deskripsi: resolvedDeskripsi,
    };

    const stmt = db.prepare(`
      INSERT INTO samsat_pricing (
        id, nama_item, kategori, tipe_kendaraan, biaya_dasar, biaya_dasar_r2,
        deskripsi, is_active, is_active_r2, is_configured, data_json, created_at, updated_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, datetime('now'), datetime('now'))
    `);

    stmt.run(
      item.id,
      resolvedName,
      resolvedCategory,
      resolvedTipeKendaraan,
      resolvedBasePrice,
      resolvedBasePriceR2,
      resolvedDeskripsi,
      resolvedIsActive,
      resolvedIsActiveR2,
      resolvedIsConfigured,
      JSON.stringify(jsonPayload)
    );
  }

  // ─── SERVICE STANDARD PRICING (SET TARIF STANDAR - OPSI B) ──────────────────

  private buildDefaultServiceStandard(serviceIdOrName: string): ServiceStandardPricing {
    const { serviceId, serviceName } = normalizeCanonicalPricingServiceId(serviceIdOrName);
    const std = SERVICE_STANDARD_BASELINES[serviceName] || SERVICE_CANONICAL_BASELINES[serviceId] || {
      jasa: 250000,
      jasaR4: 250000,
      jasaR2: 200000,
      kurir: 50000,
    };
    const jasaR4 = Number((std as any).jasaR4 ?? std.jasa ?? 250000);
    const jasaR2 = Number((std as any).jasaR2 ?? Math.round(jasaR4 * 0.5));
    const kurir = Number(std.kurir ?? 50000);
    return {
      serviceId,
      serviceName,
      biayaJasaR2: jasaR2,
      biayaJasaR4: jasaR4,
      jasaR2Enabled: true,
      jasaR4Enabled: true,
      biayaAntarSaja: kurir,
      biayaJemputSaja: kurir,
      biayaAntarJemput: kurir,
      antarJemputEnabled: true,
    };
  }

  private mapServiceStandardRow(row: any): ServiceStandardPricing {
    let parsed: any = {};
    try {
      if (row.data_json) parsed = JSON.parse(row.data_json);
    } catch {
      parsed = {};
    }
    return {
      ...parsed,
      serviceId: row.service_id,
      serviceName: row.service_name,
      biayaJasaR2: Number(row.biaya_jasa_r2 ?? parsed.biayaJasaR2 ?? 0),
      biayaJasaR4: Number(row.biaya_jasa_r4 ?? parsed.biayaJasaR4 ?? 0),
      jasaR2Enabled: row.jasa_r2_enabled !== undefined ? Boolean(row.jasa_r2_enabled) : true,
      jasaR4Enabled: row.jasa_r4_enabled !== undefined ? Boolean(row.jasa_r4_enabled) : true,
      biayaAntarSaja: Number(row.biaya_antar_saja ?? parsed.biayaAntarSaja ?? row.biaya_antar_jemput ?? 50000),
      biayaJemputSaja: Number(row.biaya_jemput_saja ?? parsed.biayaJemputSaja ?? row.biaya_antar_jemput ?? 50000),
      biayaAntarJemput: Number(row.biaya_antar_jemput ?? parsed.biayaAntarJemput ?? 50000),
      antarJemputEnabled: row.antar_jemput_enabled !== undefined ? Boolean(row.antar_jemput_enabled) : true,
      updatedAt: row.updated_at,
    };
  }

  public getAllServiceStandards(): ServiceStandardPricing[] {
    ensureServiceStandardColumns();
    const storedRows = db
      .prepare("SELECT * FROM service_standard_pricing ORDER BY service_name ASC")
      .all() as any[];
    const storedMap = new Map<string, ServiceStandardPricing>();
    for (const r of storedRows) {
      const mapped = this.mapServiceStandardRow(r);
      const { serviceId: canonicalSid } = normalizeCanonicalPricingServiceId(mapped.serviceId);
      storedMap.set(canonicalSid, { ...mapped, serviceId: canonicalSid });
    }

    const serviceRows = db
      .prepare("SELECT id, kode_layanan, nama_layanan FROM services WHERE status_aktif = 1 ORDER BY urutan ASC")
      .all() as Array<{ id: string; kode_layanan: string; nama_layanan: string }>;

    const result: ServiceStandardPricing[] = [];
    const seen = new Set<string>();
    for (const svc of serviceRows) {
      const candidates = [svc.nama_layanan, svc.id, svc.kode_layanan].filter(Boolean);
      let resolvedId = "";
      for (const cand of candidates) {
        const { serviceId: sid } = normalizeCanonicalPricingServiceId(cand);
        if (storedMap.has(sid) || resolveCanonicalServiceDefinition(cand)) {
          resolvedId = sid;
          break;
        }
      }
      if (!resolvedId) {
        resolvedId = normalizeCanonicalPricingServiceId(svc.nama_layanan || svc.id || svc.kode_layanan).serviceId;
      }
      if (seen.has(resolvedId)) continue;
      seen.add(resolvedId);
      result.push(storedMap.get(resolvedId) || this.buildDefaultServiceStandard(svc.nama_layanan || resolvedId));
    }
    for (const [sid, val] of storedMap.entries()) {
      if (!seen.has(sid)) {
        seen.add(sid);
        result.push(val);
      }
    }
    return result;
  }

  public findStoredServiceStandardByServiceId(serviceIdOrName: string): {
    standard: ServiceStandardPricing | null;
    fromDb: boolean;
  } {
    ensureServiceStandardColumns();
    const { serviceId, serviceName } = normalizeCanonicalPricingServiceId(serviceIdOrName);
    const row = db
      .prepare(
        "SELECT * FROM service_standard_pricing WHERE LOWER(service_id) = LOWER(?) OR LOWER(service_name) = LOWER(?) LIMIT 1"
      )
      .get(serviceId, serviceName) as any;
    if (row) {
      return { standard: this.mapServiceStandardRow(row), fromDb: true };
    }
    return { standard: null, fromDb: false };
  }

  public getServiceStandardByServiceId(serviceIdOrName: string): ServiceStandardPricing {
    const stored = this.findStoredServiceStandardByServiceId(serviceIdOrName);
    if (stored.standard) return stored.standard;
    return this.buildDefaultServiceStandard(serviceIdOrName);
  }

  public upsertServiceStandard(
    serviceIdOrName: string,
    updates: Partial<ServiceStandardPricing>
  ): ServiceStandardPricing {
    ensureServiceStandardColumns();
    const existing = this.getServiceStandardByServiceId(serviceIdOrName);
    const next: ServiceStandardPricing = {
      ...existing,
      serviceName: updates.serviceName || existing.serviceName,
      biayaJasaR2:
        updates.biayaJasaR2 !== undefined ? Math.max(0, Math.round(Number(updates.biayaJasaR2))) : existing.biayaJasaR2,
      biayaJasaR4:
        updates.biayaJasaR4 !== undefined ? Math.max(0, Math.round(Number(updates.biayaJasaR4))) : existing.biayaJasaR4,
      jasaR2Enabled: updates.jasaR2Enabled !== undefined ? Boolean(updates.jasaR2Enabled) : existing.jasaR2Enabled,
      jasaR4Enabled: updates.jasaR4Enabled !== undefined ? Boolean(updates.jasaR4Enabled) : existing.jasaR4Enabled,
      biayaAntarSaja:
        updates.biayaAntarSaja !== undefined
          ? Math.max(0, Math.round(Number(updates.biayaAntarSaja)))
          : existing.biayaAntarSaja,
      biayaJemputSaja:
        updates.biayaJemputSaja !== undefined
          ? Math.max(0, Math.round(Number(updates.biayaJemputSaja)))
          : existing.biayaJemputSaja,
      biayaAntarJemput:
        updates.biayaAntarJemput !== undefined
          ? Math.max(0, Math.round(Number(updates.biayaAntarJemput)))
          : existing.biayaAntarJemput,
      antarJemputEnabled:
        updates.antarJemputEnabled !== undefined ? Boolean(updates.antarJemputEnabled) : existing.antarJemputEnabled,
    };

    db.prepare(`
      INSERT INTO service_standard_pricing (
        service_id, service_name, biaya_jasa_r2, biaya_jasa_r4, jasa_r2_enabled, jasa_r4_enabled,
        biaya_antar_saja, biaya_jemput_saja, biaya_antar_jemput, antar_jemput_enabled, data_json, updated_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, datetime('now'))
      ON CONFLICT(service_id) DO UPDATE SET
        service_name = excluded.service_name,
        biaya_jasa_r2 = excluded.biaya_jasa_r2,
        biaya_jasa_r4 = excluded.biaya_jasa_r4,
        jasa_r2_enabled = excluded.jasa_r2_enabled,
        jasa_r4_enabled = excluded.jasa_r4_enabled,
        biaya_antar_saja = excluded.biaya_antar_saja,
        biaya_jemput_saja = excluded.biaya_jemput_saja,
        biaya_antar_jemput = excluded.biaya_antar_jemput,
        antar_jemput_enabled = excluded.antar_jemput_enabled,
        data_json = excluded.data_json,
        updated_at = datetime('now')
    `).run(
      next.serviceId,
      next.serviceName,
      next.biayaJasaR2,
      next.biayaJasaR4,
      next.jasaR2Enabled ? 1 : 0,
      next.jasaR4Enabled ? 1 : 0,
      next.biayaAntarSaja,
      next.biayaJemputSaja,
      next.biayaAntarJemput,
      next.antarJemputEnabled ? 1 : 0,
      JSON.stringify(next)
    );

    return this.getServiceStandardByServiceId(next.serviceId);
  }

  public applyServiceStandardToTargets(params: {
    serviceId: string;
    serviceName?: string;
    target: "TARIF_JASA" | "BIAYA_OPERASIONAL" | "ALL";
    standard?: Partial<ServiceStandardPricing>;
    regionScope?: RegionalBulkScopeFilter;
    overridePolicy?: "PRESERVE_EXISTING_CUSTOM" | "OVERWRITE_ALL";
  }): { updatedCount: number; preservedCount: number; totalCount: number; targetSamsatIds: string[] } {
    ensureServiceStandardColumns();
    const { serviceId, serviceName } = normalizeCanonicalPricingServiceId(params.serviceName || params.serviceId);
    const std = params.standard
      ? this.upsertServiceStandard(serviceId, { ...params.standard, serviceName })
      : this.getServiceStandardByServiceId(serviceId);

    const policy = params.overridePolicy || "PRESERVE_EXISTING_CUSTOM";
    const applyJasa = params.target === "TARIF_JASA" || params.target === "ALL";
    const applyOps = params.target === "BIAYA_OPERASIONAL" || params.target === "ALL";

    const allOffices = db
      .prepare(`
        SELECT s.id, s.name, s.wilayah, s.kode_kabupaten_kota,
               w.kode_provinsi, w.nama_provinsi, w.nama_kabupaten_kota
        FROM samsat_offices s
        LEFT JOIN wilayah_administratif w ON w.kode_kabupaten_kota = s.kode_kabupaten_kota
        WHERE s.status_aktif = 1 AND s.id != '__STANDARD__'
        ORDER BY s.wilayah ASC
      `)
      .all() as Array<{
        id: string;
        name: string;
        wilayah: string;
        kode_kabupaten_kota?: string | null;
        kode_provinsi?: string | null;
        nama_provinsi?: string | null;
        nama_kabupaten_kota?: string | null;
      }>;

    const offices = allOffices.filter((o) => matchesRegionalScope(o, params.regionScope));

    const existingRows = db
      .prepare(
        "SELECT id, samsat_id, wilayah, biaya_jasa, biaya_antar_jemput, biaya_antar_saja, biaya_jemput_saja, tarif_status, operational_tarif_status, data_json FROM service_pricing_configs WHERE service_id = ? AND samsat_id != '__STANDARD__'"
      )
      .all(serviceId) as any[];

    const existingMap = new Map<string, any>();
    for (const r of existingRows) {
      let parsed: any = {};
      try {
        if (r.data_json) parsed = this.sanitizeServicePricingPayload(JSON.parse(r.data_json));
      } catch {
        parsed = {};
      }
      existingMap.set(r.samsat_id, {
        ...parsed,
        id: r.id,
        samsatId: r.samsat_id,
        wilayah: r.wilayah,
        biayaJasa: Number(r.biaya_jasa ?? parsed.biayaJasa ?? 0),
        biayaAntarJemput: Number(r.biaya_antar_jemput ?? parsed.biayaAntarJemput ?? 50000),
        biayaAntarSaja: r.biaya_antar_saja ?? parsed.biayaAntarSaja ?? Number(r.biaya_antar_jemput ?? 50000),
        biayaJemputSaja: r.biaya_jemput_saja ?? parsed.biayaJemputSaja ?? Number(r.biaya_antar_jemput ?? 50000),
        tarifStatus: r.tarif_status ?? parsed.tarifStatus,
        operationalTarifStatus: r.operational_tarif_status ?? parsed.operationalTarifStatus,
      });
    }

    const persistStmt = this.preparePersistServicePricingStatement();

    let updatedCount = 0;
    let preservedCount = 0;
    const targetSamsatIds: string[] = [];

    db.exec("BEGIN;");
    try {
      for (const office of offices) {
        const existing = existingMap.get(office.id);
        const isJasaCustom = existing
          ? existing.tarifStatus === "Khusus" ||
            existing.isCustom === true ||
            (existing.tarifStatus !== "Standar" &&
              (Number(existing.biayaJasaR4 ?? existing.biayaJasa ?? std.biayaJasaR4) !== std.biayaJasaR4 ||
                Number(existing.biayaJasaR2 ?? std.biayaJasaR2) !== std.biayaJasaR2 ||
                existing.khususR4Enabled === true ||
                existing.khususR2Enabled === true))
          : false;
        const isOpsCustom = existing
          ? existing.operationalTarifStatus === "Khusus" ||
            (existing.operationalTarifStatus !== "Standar" &&
              (Number(existing.biayaAntarSaja ?? existing.biayaAntarJemput ?? std.biayaAntarSaja) !== std.biayaAntarSaja ||
                Number(existing.biayaJemputSaja ?? existing.biayaAntarJemput ?? std.biayaJemputSaja) !== std.biayaJemputSaja ||
                Number(existing.biayaAntarJemput ?? std.biayaAntarJemput) !== std.biayaAntarJemput))
          : false;

        const skipJasa = applyJasa && !applyOps && policy === "PRESERVE_EXISTING_CUSTOM" && isJasaCustom;
        const skipOps = applyOps && !applyJasa && policy === "PRESERVE_EXISTING_CUSTOM" && isOpsCustom;
        const skipBoth = applyJasa && applyOps && policy === "PRESERVE_EXISTING_CUSTOM" && isJasaCustom && isOpsCustom;

        if (skipJasa || skipOps || skipBoth) {
          preservedCount++;
          continue;
        }

        const id = `${serviceId}:${office.id}`;
        const baseObj = existing ? { ...existing } : {
          id,
          serviceId,
          serviceName,
          samsatId: office.id,
          wilayah: office.wilayah,
          biayaJasa: std.biayaJasaR4,
          biayaJasaR4: std.biayaJasaR4,
          biayaJasaR2: std.biayaJasaR2,
          jasaR4Enabled: std.jasaR4Enabled,
          jasaR2Enabled: std.jasaR2Enabled,
          biayaAntarSaja: std.biayaAntarSaja,
          biayaJemputSaja: std.biayaJemputSaja,
          biayaAntarJemput: std.biayaAntarJemput,
          antarJemputEnabled: std.antarJemputEnabled,
          antarJemputMode: "Antar & Jemput",
          biayaLainnya: [],
          components: [],
          active: true,
        };

        if (applyJasa && (policy === "OVERWRITE_ALL" || !isJasaCustom)) {
          baseObj.biayaJasa = std.biayaJasaR4;
          baseObj.biayaJasaLengkap = std.biayaJasaR4;
          baseObj.biayaJasaR4 = std.biayaJasaR4;
          baseObj.biayaJasaR2 = std.biayaJasaR2;
          baseObj.jasaR4Enabled = std.jasaR4Enabled;
          baseObj.jasaR2Enabled = std.jasaR2Enabled;
          baseObj.jasaLengkapEnabled = std.jasaR4Enabled;
          baseObj.tarifStatus = "Standar";
          baseObj.isCustom = false;
        }
        if (applyOps && (policy === "OVERWRITE_ALL" || !isOpsCustom)) {
          baseObj.biayaAntarSaja = std.biayaAntarSaja;
          baseObj.biayaJemputSaja = std.biayaJemputSaja;
          baseObj.biayaAntarJemput = std.biayaAntarJemput;
          baseObj.antarJemputEnabled = std.antarJemputEnabled;
          baseObj.operationalTarifStatus = "Standar";
        }

        const nextJasaStatus = baseObj.tarifStatus === "Khusus" ? "Khusus" : "Standar";
        const nextOpsStatus = baseObj.operationalTarifStatus === "Khusus" ? "Khusus" : "Standar";
        baseObj.tarifStatus = nextJasaStatus;
        baseObj.operationalTarifStatus = nextOpsStatus;

        this.persistServicePricingRow(
          {
            id,
            serviceId,
            serviceName,
            samsatId: office.id,
            wilayah: office.wilayah,
            biayaJasa: Number(baseObj.biayaJasaR4 ?? baseObj.biayaJasa ?? 0),
            biayaAntarJemput: Number(baseObj.biayaAntarJemput ?? 50000),
            biayaAntarSaja: Number(baseObj.biayaAntarSaja ?? baseObj.biayaAntarJemput ?? 50000),
            biayaJemputSaja: Number(baseObj.biayaJemputSaja ?? baseObj.biayaAntarJemput ?? 50000),
            tarifStatus: nextJasaStatus,
            operationalTarifStatus: nextOpsStatus,
            config: baseObj,
          },
          persistStmt
        );
        targetSamsatIds.push(office.id);
        updatedCount++;
      }
      db.exec("COMMIT;");
    } catch (err) {
      db.exec("ROLLBACK;");
      throw err;
    }

    return {
      updatedCount,
      preservedCount,
      totalCount: offices.length,
      targetSamsatIds,
    };
  }

  // ─── SERVICE PRICING CONFIGS (BIAYA LAYANAN) ────────────────────────────────

  /**
   * Strips embedded `data_json` and SQL column aliases so hydrated rows and saved JSON
   * never recursively embed `data_json` or snake_case column copies.
   */
  private sanitizeServicePricingPayload(raw: Record<string, any> | null | undefined): Record<string, any> {
    if (!raw || typeof raw !== "object") return {};
    const copy: Record<string, any> = { ...raw };
    for (const key of FORBIDDEN_SERVICE_PRICING_STORAGE_KEYS) {
      delete copy[key];
    }
    return copy;
  }

  private preparePersistServicePricingStatement() {
    return db.prepare(`
      INSERT INTO service_pricing_configs (
        id, service_id, service_name, samsat_id, wilayah, biaya_jasa, biaya_antar_jemput,
        biaya_antar_saja, biaya_jemput_saja, tarif_status, operational_tarif_status, data_json, updated_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, datetime('now'))
      ON CONFLICT(id) DO UPDATE SET
        service_id = excluded.service_id,
        service_name = excluded.service_name,
        samsat_id = excluded.samsat_id,
        wilayah = excluded.wilayah,
        biaya_jasa = excluded.biaya_jasa,
        biaya_antar_jemput = excluded.biaya_antar_jemput,
        biaya_antar_saja = excluded.biaya_antar_saja,
        biaya_jemput_saja = excluded.biaya_jemput_saja,
        tarif_status = excluded.tarif_status,
        operational_tarif_status = excluded.operational_tarif_status,
        data_json = excluded.data_json,
        updated_at = datetime('now')
    `);
  }

  /**
   * Canonical single writer for `service_pricing_configs`.
   * Normalizes JSON payload into canonical camelCase schema without nested `data_json` or SQL aliases.
   */
  public persistServicePricingRow(
    params: {
      id: string;
      serviceId: string;
      serviceName: string;
      samsatId: string;
      wilayah: string;
      biayaJasa: number;
      biayaAntarJemput: number;
      biayaAntarSaja: number;
      biayaJemputSaja: number;
      tarifStatus: "Standar" | "Khusus";
      operationalTarifStatus: "Standar" | "Khusus";
      config: Record<string, any>;
    },
    preparedStmt?: ReturnType<typeof db.prepare>
  ): number {
    const cleanConfig = this.sanitizeServicePricingPayload(params.config);
    const payload = {
      ...cleanConfig,
      id: params.id,
      serviceId: params.serviceId,
      serviceName: params.serviceName,
      samsatId: params.samsatId,
      wilayah: params.wilayah,
      biayaJasa: params.biayaJasa,
      biayaAntarJemput: params.biayaAntarJemput,
      biayaAntarSaja: params.biayaAntarSaja,
      biayaJemputSaja: params.biayaJemputSaja,
      tarifStatus: params.tarifStatus,
      operationalTarifStatus: params.operationalTarifStatus,
    };

    const stmt = preparedStmt || this.preparePersistServicePricingStatement();
    const res = stmt.run(
      params.id,
      params.serviceId,
      params.serviceName,
      params.samsatId,
      params.wilayah,
      params.biayaJasa,
      params.biayaAntarJemput,
      params.biayaAntarSaja,
      params.biayaJemputSaja,
      params.tarifStatus,
      params.operationalTarifStatus,
      JSON.stringify(payload)
    );
    return Number(res.changes || 0);
  }

  public renameServiceInPricingConfigs(
    canonicalServiceId: string,
    legacyServiceCode: string,
    newServiceName: string
  ): number {
    ensureServiceStandardColumns();
    const matchingRows = db
      .prepare("SELECT * FROM service_pricing_configs WHERE service_id = ? OR service_id = ?")
      .all(canonicalServiceId, legacyServiceCode) as any[];
    if (matchingRows.length === 0) return 0;

    const persistStmt = this.preparePersistServicePricingStatement();
    let updated = 0;
    for (const row of matchingRows) {
      const hydrated = this.hydrateServicePricingRow(row);
      const nextTarifStatus: "Standar" | "Khusus" =
        hydrated.tarifStatus === "Khusus" ? "Khusus" : "Standar";
      const nextOpsStatus: "Standar" | "Khusus" =
        hydrated.operationalTarifStatus === "Khusus" ? "Khusus" : "Standar";
      updated += this.persistServicePricingRow(
        {
          id: row.id,
          serviceId: row.service_id,
          serviceName: newServiceName,
          samsatId: row.samsat_id,
          wilayah: row.wilayah,
          biayaJasa: Number(row.biaya_jasa ?? hydrated.biayaJasa ?? 0),
          biayaAntarJemput: Number(row.biaya_antar_jemput ?? hydrated.biayaAntarJemput ?? 50000),
          biayaAntarSaja: Number(hydrated.biayaAntarSaja ?? row.biaya_antar_jemput ?? 50000),
          biayaJemputSaja: Number(hydrated.biayaJemputSaja ?? row.biaya_antar_jemput ?? 50000),
          tarifStatus: nextTarifStatus,
          operationalTarifStatus: nextOpsStatus,
          config: { ...hydrated, serviceName: newServiceName },
        },
        persistStmt
      );
    }
    return updated;
  }

  private hydrateServicePricingRow(r: any) {
    let parsed: any = {};
    try {
      parsed = this.sanitizeServicePricingPayload(JSON.parse(r.data_json));
    } catch {
      parsed = {};
    }
    const antarJemput = Number(r.biaya_antar_jemput ?? parsed.biayaAntarJemput ?? 50000);
    const antarSaja =
      r.biaya_antar_saja !== null && r.biaya_antar_saja !== undefined
        ? Number(r.biaya_antar_saja)
        : parsed.biayaAntarSaja !== undefined
          ? Number(parsed.biayaAntarSaja)
          : antarJemput;
    const jemputSaja =
      r.biaya_jemput_saja !== null && r.biaya_jemput_saja !== undefined
        ? Number(r.biaya_jemput_saja)
        : parsed.biayaJemputSaja !== undefined
          ? Number(parsed.biayaJemputSaja)
          : antarJemput;
    const tarifStatus = r.tarif_status || parsed.tarifStatus || undefined;
    const operationalTarifStatus = r.operational_tarif_status || parsed.operationalTarifStatus || undefined;
    return {
      ...parsed,
      id: r.id,
      serviceId: r.service_id,
      serviceName: r.service_name,
      samsatId: r.samsat_id,
      wilayah: r.wilayah,
      biayaJasa: r.biaya_jasa,
      biayaAntarJemput: antarJemput,
      biayaAntarSaja: antarSaja,
      biayaJemputSaja: jemputSaja,
      ...(tarifStatus ? { tarifStatus } : {}),
      ...(operationalTarifStatus ? { operationalTarifStatus } : {}),
    };
  }

  public getAllServicePricing(): any[] {
    ensureServiceStandardColumns();
    const stmt = db.prepare(
      "SELECT * FROM service_pricing_configs WHERE samsat_id != '__STANDARD__' ORDER BY service_name ASC, wilayah ASC"
    );
    const rows = stmt.all() as any[];
    return rows.map((r) => this.hydrateServicePricingRow(r));
  }

  /**
   * Canonical SQL-authoritative pricing config lookup for estimation engines.
   * Replaces JSON-first raw queries across publicPricingEstimator & samsatComponentSync.
   */
  public findServicePricingConfigForEstimation(params: {
    serviceId: string;
    serviceName: string;
    serviceSlug: string;
    samsatId?: string | null;
    allowServiceWideFallback?: boolean;
  }): any | null {
    ensureServiceStandardColumns();
    const { serviceId, serviceName, serviceSlug, samsatId, allowServiceWideFallback } = params;
    if (samsatId) {
      const officeRow = db
        .prepare(
          `SELECT *
           FROM service_pricing_configs
           WHERE id IN (?, ?)
              OR (samsat_id = ? AND (LOWER(service_id) IN (?, ?) OR LOWER(service_name) = LOWER(?)))
           ORDER BY updated_at DESC, rowid DESC
           LIMIT 1`
        )
        .get(
          `${serviceSlug}:${samsatId}`,
          `${serviceId}:${samsatId}`,
          samsatId,
          serviceSlug.toLowerCase(),
          serviceId.toLowerCase(),
          serviceName
        ) as any;

      if (officeRow) {
        return this.hydrateServicePricingRow(officeRow);
      }
    }

    if (!allowServiceWideFallback) {
      return null;
    }

    const serviceRow = db
      .prepare(
        `SELECT *
         FROM service_pricing_configs
         WHERE samsat_id != '-'
           AND samsat_id != '__STANDARD__'
           AND (LOWER(service_id) IN (?, ?) OR LOWER(service_name) = LOWER(?))
         ORDER BY updated_at DESC, rowid DESC
         LIMIT 1`
      )
      .get(serviceSlug.toLowerCase(), serviceId.toLowerCase(), serviceName) as any;

    return serviceRow ? this.hydrateServicePricingRow(serviceRow) : null;
  }

  /**
   * Canonical fallback lookup returning active component definitions for a service when an office row has empty components.
   */
  public findNonEmptyServiceComponentsTemplate(params: {
    serviceId: string;
    serviceName: string;
    serviceSlug: string;
  }): any[] | null {
    ensureServiceStandardColumns();
    const candidateRows = db
      .prepare(
        `SELECT *
         FROM service_pricing_configs
         WHERE LOWER(service_id) IN (?, ?)
            OR LOWER(service_name) = LOWER(?)
         ORDER BY updated_at DESC, rowid DESC`
      )
      .all(params.serviceSlug.toLowerCase(), params.serviceId.toLowerCase(), params.serviceName) as any[];

    for (const row of candidateRows) {
      const hydrated = this.hydrateServicePricingRow(row);
      if (Array.isArray(hydrated?.components) && hydrated.components.length > 0) {
        return hydrated.components;
      }
    }
    return null;
  }

  public getServicePricingById(id: string): any {
    ensureServiceStandardColumns();
    const stmt = db.prepare("SELECT * FROM service_pricing_configs WHERE id = ?");
    const r = stmt.get(id) as any;
    if (!r) return undefined;
    return this.hydrateServicePricingRow(r);
  }

  public upsertServicePricing(id: string, config: any): boolean {
    ensureServiceStandardColumns();
    const serviceId = config.serviceId || id.split(":")[0];
    const samsatId = config.samsatId || id.split(":")[1];
    const serviceName = config.serviceName || serviceId;
    const wilayah = config.wilayah || samsatId;
    const std = this.getServiceStandardByServiceId(serviceId);
    const biayaJasa = Number(config.biayaJasaR4 ?? config.biayaJasa ?? config.biayaJasaLengkap ?? 0);
    const biayaAntarJemput = Number(config.biayaAntarJemput ?? std.biayaAntarJemput);
    const biayaAntarSaja =
      config.biayaAntarSaja !== undefined && config.biayaAntarSaja !== null
        ? Number(config.biayaAntarSaja)
        : biayaAntarJemput;
    const biayaJemputSaja =
      config.biayaJemputSaja !== undefined && config.biayaJemputSaja !== null
        ? Number(config.biayaJemputSaja)
        : biayaAntarJemput;
    const jasaR4 = Number(config.biayaJasaR4 ?? config.biayaJasa ?? config.biayaJasaLengkap ?? std.biayaJasaR4);
    const jasaR2 = Number(config.biayaJasaR2 ?? std.biayaJasaR2);
    const resolvedTarifStatus: "Standar" | "Khusus" =
      config.tarifStatus === "Standar" || config.tarifStatus === "Khusus"
        ? config.tarifStatus
        : jasaR4 !== std.biayaJasaR4 || jasaR2 !== std.biayaJasaR2 || config.khususR4Enabled === true || config.khususR2Enabled === true
          ? "Khusus"
          : "Standar";
    const resolvedOpsStatus: "Standar" | "Khusus" =
      config.operationalTarifStatus === "Standar" || config.operationalTarifStatus === "Khusus"
        ? config.operationalTarifStatus
        : biayaAntarSaja !== std.biayaAntarSaja ||
            biayaJemputSaja !== std.biayaJemputSaja ||
            biayaAntarJemput !== std.biayaAntarJemput
          ? "Khusus"
          : "Standar";

    const changes = this.persistServicePricingRow({
      id,
      serviceId,
      serviceName,
      samsatId,
      wilayah,
      biayaJasa,
      biayaAntarJemput,
      biayaAntarSaja,
      biayaJemputSaja,
      tarifStatus: resolvedTarifStatus,
      operationalTarifStatus: resolvedOpsStatus,
      config,
    });

    return changes > 0;
  }

  public createServicePricing(id: string, config: any): any {
    ensureServiceStandardColumns();
    const ok = this.upsertServicePricing(id, config);
    if (!ok) {
      return this.getServicePricingById(id);
    }
    return this.getServicePricingById(id);
  }

  public deleteServicePricing(id: string): boolean {
    const stmt = db.prepare("DELETE FROM service_pricing_configs WHERE id = ?");
    const res = stmt.run(id);
    return res.changes > 0;
  }

  /**
   * Batch Replicate Service Pricing across all 515 Samsat offices in SQLite.
   * Executed within a single atomic database transaction (COMMIT on success, ROLLBACK on error).
   * Supports policy: "PRESERVE_EXISTING_CUSTOM" (skips custom tariffs) or "OVERWRITE_ALL".
   */
  public batchReplicateServicePricing(params: {
    serviceId: string;
    serviceName: string;
    sourceConfig: {
      biayaJasaLengkap?: number;
      jasaLengkapEnabled?: boolean;
      biayaJasaNembak?: number;
      jasaNembakEnabled?: boolean;
      biayaAntarJemput?: number;
      antarJemputEnabled?: boolean;
      antarJemputMode?: string;
      nominalSwdkllj?: number;
      swdklljEnabled?: boolean;
      opsenPkb?: {
        nominal?: number;
        nominalR2?: number;
        enabled: boolean;
        enabledR2?: boolean;
        isGeneralNominalConfigured?: boolean;
      };
      biayaLainnya?: Array<{ id: string; label: string; nominal: number; enabled: boolean; includesInTotal?: boolean }>;
      components?: Record<string, boolean>;
      componentsR2?: Record<string, boolean>;
    };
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
      regionScope?: RegionalBulkScopeFilter;
    };
    overridePolicy: "PRESERVE_EXISTING_CUSTOM" | "OVERWRITE_ALL";
  }): { updatedCount: number; preservedCount: number; totalCount: number } {
    ensureServiceStandardColumns();
    const serviceId = params.serviceId;
    const serviceName = params.serviceName || serviceId;
    const baseline = SERVICE_CANONICAL_BASELINES[serviceId] || { jasa: 250000, kurir: 50000 };
    const dynStd = this.getServiceStandardByServiceId(serviceId);

    const allOffices = db
      .prepare(`
        SELECT s.id, s.name, s.wilayah, s.kode_kabupaten_kota,
               w.kode_provinsi, w.nama_provinsi, w.nama_kabupaten_kota
        FROM samsat_offices s
        LEFT JOIN wilayah_administratif w ON w.kode_kabupaten_kota = s.kode_kabupaten_kota
        WHERE s.status_aktif = 1 AND s.id != '__STANDARD__'
      `)
      .all() as Array<{
        id: string;
        name: string;
        wilayah: string;
        kode_kabupaten_kota?: string | null;
        kode_provinsi?: string | null;
        nama_provinsi?: string | null;
        nama_kabupaten_kota?: string | null;
      }>;

    const offices = allOffices.filter((o) => matchesRegionalScope(o, params.scope.regionScope));

    const existingRows = db
      .prepare("SELECT id, samsat_id, wilayah, biaya_jasa, biaya_antar_jemput, biaya_antar_saja, biaya_jemput_saja, tarif_status, operational_tarif_status, data_json FROM service_pricing_configs WHERE service_id = ? AND samsat_id != '__STANDARD__'")
      .all(serviceId) as Array<{ id: string; samsat_id: string; wilayah: string; biaya_jasa: number; biaya_antar_jemput: number; biaya_antar_saja?: number | null; biaya_jemput_saja?: number | null; tarif_status?: string | null; operational_tarif_status?: string | null; data_json: string }>;

    const existingMap = new Map<string, any>();
    existingRows.forEach((r) => {
      try {
        const parsed = this.sanitizeServicePricingPayload(JSON.parse(r.data_json));
        existingMap.set(r.samsat_id, {
          ...parsed,
          id: r.id,
          samsatId: r.samsat_id,
          wilayah: r.wilayah,
          biayaJasa: r.biaya_jasa,
          biayaAntarJemput: r.biaya_antar_jemput,
          ...(r.biaya_antar_saja !== null && r.biaya_antar_saja !== undefined ? { biayaAntarSaja: r.biaya_antar_saja } : {}),
          ...(r.biaya_jemput_saja !== null && r.biaya_jemput_saja !== undefined ? { biayaJemputSaja: r.biaya_jemput_saja } : {}),
          ...(r.tarif_status ? { tarifStatus: r.tarif_status } : {}),
          ...(r.operational_tarif_status ? { operationalTarifStatus: r.operational_tarif_status } : {}),
        });
      } catch {
        existingMap.set(r.samsat_id, {
          id: r.id,
          samsatId: r.samsat_id,
          wilayah: r.wilayah,
          biayaJasa: r.biaya_jasa,
          biayaAntarJemput: r.biaya_antar_jemput,
          ...(r.biaya_antar_saja !== null && r.biaya_antar_saja !== undefined ? { biayaAntarSaja: r.biaya_antar_saja } : {}),
          ...(r.biaya_jemput_saja !== null && r.biaya_jemput_saja !== undefined ? { biayaJemputSaja: r.biaya_jemput_saja } : {}),
          ...(r.tarif_status ? { tarifStatus: r.tarif_status } : {}),
          ...(r.operational_tarif_status ? { operationalTarifStatus: r.operational_tarif_status } : {}),
        });
      }
    });

    const isCustomOffice = (config: any): boolean => {
      if (!config) return false;
      if (config.tarifStatus === "Khusus" || config.tarif_status === "Khusus") return true;
      if (config.operationalTarifStatus === "Khusus" || config.operational_tarif_status === "Khusus") return true;
      if (config.isCustom === true) return true;
      const jasa = Number(config.biaya_jasa ?? config.biayaJasaR4 ?? config.biayaJasaLengkap ?? config.biayaJasa ?? dynStd.biayaJasaR4);
      const jasaR2 = Number(config.biayaJasaR2 ?? dynStd.biayaJasaR2);
      const kurir = Number(config.biaya_antar_jemput ?? config.biayaAntarJemput ?? dynStd.biayaAntarJemput);
      const antarSaja = Number(config.biaya_antar_saja ?? config.biayaAntarSaja ?? kurir);
      const jemputSaja = Number(config.biaya_jemput_saja ?? config.biayaJemputSaja ?? kurir);
      const hasCustomFees =
        Array.isArray(config.biayaLainnya) &&
        config.biayaLainnya.some((b: any) => b.enabled !== false && b.label && b.label.trim() !== "");
      const isKhususActive = config.pengurusanKhususEnabled === true || config.jasaNembakEnabled === true || config.khususR4Enabled === true || config.khususR2Enabled === true;
      return (
        jasa !== dynStd.biayaJasaR4 ||
        jasaR2 !== dynStd.biayaJasaR2 ||
        kurir !== dynStd.biayaAntarJemput ||
        antarSaja !== dynStd.biayaAntarSaja ||
        jemputSaja !== dynStd.biayaJemputSaja ||
        hasCustomFees ||
        isKhususActive
      );
    };

    const safeMergeBiayaLainnya = (targetItems: any[] = [], sourceItems: any[] = []): any[] => {
      const merged = (targetItems || []).map((item) => ({ ...item }));
      (sourceItems || []).forEach((sourceItem) => {
        const existingIdx = merged.findIndex(
          (t) =>
            (t.id && sourceItem.id && t.id === sourceItem.id) ||
            (t.label && sourceItem.label && t.label.trim().toLowerCase() === sourceItem.label.trim().toLowerCase())
        );
        if (existingIdx !== -1) {
          merged[existingIdx] = {
            ...merged[existingIdx],
            label: sourceItem.label || merged[existingIdx].label,
            nominal: sourceItem.nominal !== undefined ? sourceItem.nominal : merged[existingIdx].nominal,
            enabled: sourceItem.enabled !== undefined ? sourceItem.enabled : merged[existingIdx].enabled,
            includesInTotal: sourceItem.includesInTotal !== undefined ? sourceItem.includesInTotal : merged[existingIdx].includesInTotal,
          };
        } else {
          merged.push({
            ...sourceItem,
            id: sourceItem.id || ("bl-" + Date.now() + "-" + Math.random().toString(36).substring(2, 6)),
          });
        }
      });
      return merged;
    };

    const persistStmt = this.preparePersistServicePricingStatement();

    const isGeneralComponentsOnly =
      !params.scope.applyBiayaLayanan &&
      !params.scope.applyBiayaTambahan &&
      params.scope.applyKomponenSamsat === true &&
      Boolean(params.sourceConfig.components || params.sourceConfig.componentsR2 || params.sourceConfig.opsenPkb);

    const applyGeneralOpsenToConfig = (
      targetConfig: any,
      opsenSrc?: {
        nominal?: number;
        nominalR2?: number;
        enabled: boolean;
        enabledR2?: boolean;
        isGeneralNominalConfigured?: boolean;
      }
    ) => {
      if (!opsenSrc || typeof opsenSrc !== "object") return;
      const nextNominal =
        opsenSrc.nominal !== undefined && Number.isFinite(Number(opsenSrc.nominal))
          ? Math.max(0, Math.round(Number(opsenSrc.nominal)))
          : Number(targetConfig.opsenPkb?.nominal ?? 0);
      const prevNominalR2 = targetConfig.opsenPkb?.nominalR2;
      const nextNominalR2 =
        opsenSrc.nominalR2 !== undefined && Number.isFinite(Number(opsenSrc.nominalR2))
          ? Math.max(0, Math.round(Number(opsenSrc.nominalR2)))
          : prevNominalR2;
      const nextOpsen = {
        nominal: Number.isFinite(nextNominal) ? nextNominal : 0,
        ...(nextNominalR2 !== undefined && Number.isFinite(Number(nextNominalR2))
          ? { nominalR2: Number(nextNominalR2) }
          : {}),
        enabled: Boolean(opsenSrc.enabled),
        ...(opsenSrc.enabledR2 !== undefined ? { enabledR2: Boolean(opsenSrc.enabledR2) } : {}),
        ...(opsenSrc.isGeneralNominalConfigured !== undefined
          ? { isGeneralNominalConfigured: Boolean(opsenSrc.isGeneralNominalConfigured) }
          : targetConfig.opsenPkb?.isGeneralNominalConfigured !== undefined
            ? { isGeneralNominalConfigured: Boolean(targetConfig.opsenPkb.isGeneralNominalConfigured) }
            : {}),
      };
      targetConfig.opsenPkb = { ...nextOpsen };
    };

    const applyComponentsToConfig = (
      existingComponents: any[] | undefined,
      componentsMap?: Record<string, boolean>,
      componentsR2Map?: Record<string, boolean>
    ) => {
      const nextComps = Array.isArray(existingComponents)
        ? existingComponents.map((c: any) => ({ ...c }))
        : [];
      const allIds = new Set<string>([
        ...Object.keys(componentsMap || {}),
        ...Object.keys(componentsR2Map || {}),
      ]);
      allIds.forEach((pricingItemId) => {
        if (!pricingItemId) return;
        const found = nextComps.find((c: any) => c.pricingItemId === pricingItemId);
        const hasR4 = Boolean(componentsMap && pricingItemId in componentsMap);
        const hasR2 = Boolean(componentsR2Map && pricingItemId in componentsR2Map);
        if (found) {
          if (hasR4) found.enabled = Boolean(componentsMap![pricingItemId]);
          if (hasR2) found.enabledR2 = Boolean(componentsR2Map![pricingItemId]);
        } else {
          const r4Val = hasR4 ? Boolean(componentsMap![pricingItemId]) : false;
          nextComps.push({
            pricingItemId,
            enabled: r4Val,
            ...(hasR2 ? { enabledR2: Boolean(componentsR2Map![pricingItemId]) } : {}),
            required: false,
          });
        }
      });
      return nextComps;
    };

    let updatedCount = 0;
    let preservedCount = 0;

    db.exec("BEGIN;");
    try {
      for (const office of offices) {
        const existing = existingMap.get(office.id);
        const hasCustom = isCustomOffice(existing);

        if (params.overridePolicy === "PRESERVE_EXISTING_CUSTOM" && hasCustom && !isGeneralComponentsOnly) {
          if (
            params.scope.applyBiayaLainnya === true &&
            Array.isArray(params.sourceConfig.biayaLainnya) &&
            params.sourceConfig.biayaLainnya.length > 0 &&
            existing
          ) {
            const targetCustom = {
              ...existing,
              biayaLainnya: safeMergeBiayaLainnya(existing.biayaLainnya, params.sourceConfig.biayaLainnya),
            };
            const biayaJasaNumC = Number(targetCustom.biaya_jasa ?? targetCustom.biayaJasaR4 ?? targetCustom.biayaJasaLengkap ?? targetCustom.biayaJasa ?? 0);
            const biayaKurirNumC = Number(targetCustom.biaya_antar_jemput ?? targetCustom.biayaAntarJemput ?? 50000);
            const biayaAntarSajaNumC = Number(targetCustom.biaya_antar_saja ?? targetCustom.biayaAntarSaja ?? biayaKurirNumC);
            const biayaJemputSajaNumC = Number(targetCustom.biaya_jemput_saja ?? targetCustom.biayaJemputSaja ?? biayaKurirNumC);
            this.persistServicePricingRow(
              {
                id: `${serviceId}:${office.id}`,
                serviceId,
                serviceName,
                samsatId: office.id,
                wilayah: office.wilayah,
                biayaJasa: biayaJasaNumC,
                biayaAntarJemput: biayaKurirNumC,
                biayaAntarSaja: biayaAntarSajaNumC,
                biayaJemputSaja: biayaJemputSajaNumC,
                tarifStatus:
                  (targetCustom.tarifStatus || targetCustom.tarif_status) === "Standar"
                    ? "Standar"
                    : "Khusus",
                operationalTarifStatus:
                  (targetCustom.operationalTarifStatus || targetCustom.operational_tarif_status) === "Khusus"
                    ? "Khusus"
                    : "Standar",
                config: targetCustom,
              },
              persistStmt
            );
            updatedCount++;
            continue;
          }
          preservedCount++;
          continue;
        }

        const id = serviceId + ":" + office.id;
        let targetConfig: any;
        const src: any = params.sourceConfig;

        const doJasaR4 = Boolean(params.scope.applyBiayaLayanan && (params.scope.applyJasaR4 ?? true));
        const doJasaR2 = Boolean(params.scope.applyBiayaLayanan && (params.scope.applyJasaR2 ?? true));
        const doAntarSaja = Boolean(params.scope.applyBiayaTambahan && (params.scope.applyAntarSaja ?? true));
        const doJemputSaja = Boolean(params.scope.applyBiayaTambahan && (params.scope.applyJemputSaja ?? true));
        const doAntarJemput = Boolean(params.scope.applyBiayaTambahan && (params.scope.applyAntarJemput ?? true));
        const isPartialFieldApply =
          params.scope.applyJasaR2 !== undefined ||
          params.scope.applyJasaR4 !== undefined ||
          params.scope.applyAntarSaja !== undefined ||
          params.scope.applyJemputSaja !== undefined ||
          params.scope.applyAntarJemput !== undefined;

        if (existing) {
          targetConfig = { ...existing };
          if (doJasaR4 || doJasaR2) {
            const nextJasaR4 = doJasaR4
              ? (src.biayaJasaR4 ?? src.biayaJasaLengkap ?? 0)
              : (existing.biayaJasaR4 ?? existing.biayaJasaLengkap ?? existing.biaya_jasa ?? dynStd.biayaJasaR4);
            const nextJasaEnabled = doJasaR4
              ? (src.jasaR4Enabled ?? src.jasaLengkapEnabled ?? true)
              : (existing.jasaR4Enabled ?? existing.jasaLengkapEnabled ?? true);
            const nextKhususNom = doJasaR4
              ? (src.biayaKhususR4 ?? src.biayaJasaNembak ?? existing.biayaKhususR4 ?? 0)
              : (existing.biayaKhususR4 ?? existing.biayaJasaNembak ?? 0);
            const nextKhususEnabled = doJasaR4
              ? (src.khususR4Enabled ?? src.jasaNembakEnabled ?? existing.khususR4Enabled ?? false)
              : (existing.khususR4Enabled ?? existing.jasaNembakEnabled ?? false);
            if (doJasaR4) {
              targetConfig.biayaJasa = nextJasaR4;
              targetConfig.biayaJasaLengkap = src.biayaJasaLengkap ?? nextJasaR4;
              targetConfig.biayaJasaR4 = nextJasaR4;
              if (src.jasaR4Enabled !== undefined) targetConfig.jasaR4Enabled = src.jasaR4Enabled;
              if (src.biayaKhususR4 !== undefined) targetConfig.biayaKhususR4 = src.biayaKhususR4;
              if (src.khususR4Enabled !== undefined) targetConfig.khususR4Enabled = src.khususR4Enabled;
              targetConfig.jasaLengkapEnabled = nextJasaEnabled;
              targetConfig.jasaLengkap = { nominal: src.biayaJasaLengkap ?? nextJasaR4, enabled: Boolean(nextJasaEnabled) };
              targetConfig.biayaPengurusanKhusus = { nominal: nextKhususNom, enabled: Boolean(nextKhususEnabled) };
              targetConfig.jasaNembak = { nominal: nextKhususNom, enabled: Boolean(nextKhususEnabled) };
              targetConfig.biayaJasaNembak = nextKhususNom;
              targetConfig.pengurusanKhususEnabled = Boolean(nextKhususEnabled);
              targetConfig.jasaNembakEnabled = Boolean(nextKhususEnabled);
            }
            if (doJasaR2) {
              if (src.biayaJasaR2 !== undefined) targetConfig.biayaJasaR2 = src.biayaJasaR2;
              if (src.jasaR2Enabled !== undefined) targetConfig.jasaR2Enabled = src.jasaR2Enabled;
              if (src.biayaKhususR2 !== undefined) targetConfig.biayaKhususR2 = src.biayaKhususR2;
              if (src.khususR2Enabled !== undefined) targetConfig.khususR2Enabled = src.khususR2Enabled;
            }
            if (!isPartialFieldApply && (src.tarifStatus === "Standar" || src.tarifStatus === "Khusus")) {
              targetConfig.tarifStatus = src.tarifStatus;
            } else {
              delete targetConfig.tarifStatus;
              delete targetConfig.isCustom;
            }
          }
          if (doAntarSaja || doJemputSaja || doAntarJemput) {
            if (doAntarJemput) {
              targetConfig.biayaAntarJemput = src.biayaAntarJemput ?? 50000;
            } else {
              targetConfig.biayaAntarJemput = Number(
                existing.biaya_antar_jemput ?? existing.biayaAntarJemput ?? dynStd.biayaAntarJemput
              );
            }
            if (doAntarSaja) {
              targetConfig.biayaAntarSaja = src.biayaAntarSaja ?? targetConfig.biayaAntarJemput;
            } else {
              targetConfig.biayaAntarSaja = Number(
                existing.biaya_antar_saja ?? existing.biayaAntarSaja ?? existing.biayaAntarJemput ?? dynStd.biayaAntarSaja
              );
            }
            if (doJemputSaja) {
              targetConfig.biayaJemputSaja = src.biayaJemputSaja ?? targetConfig.biayaAntarJemput;
            } else {
              targetConfig.biayaJemputSaja = Number(
                existing.biaya_jemput_saja ?? existing.biayaJemputSaja ?? existing.biayaAntarJemput ?? dynStd.biayaJemputSaja
              );
            }
            if (src.antarJemputEnabled !== undefined) {
              targetConfig.antarJemputEnabled = src.antarJemputEnabled;
            }
            if (src.antarJemputMode) {
              targetConfig.antarJemputMode = src.antarJemputMode;
            }
            if (!isPartialFieldApply && (src.operationalTarifStatus === "Standar" || src.operationalTarifStatus === "Khusus")) {
              targetConfig.operationalTarifStatus = src.operationalTarifStatus;
            } else {
              delete targetConfig.operationalTarifStatus;
            }
            if (src.nominalSwdkllj !== undefined) {
              targetConfig.swdkllj = {
                nominal: src.nominalSwdkllj,
                enabled: src.swdklljEnabled ?? true,
              };
            }
          }
          if (params.scope.applyBiayaLainnya && src.biayaLainnya) {
            targetConfig.biayaLainnya = safeMergeBiayaLainnya(targetConfig.biayaLainnya, src.biayaLainnya);
          }
          if (params.scope.applyKomponenSamsat && (src.components || src.componentsR2)) {
            targetConfig.components = applyComponentsToConfig(targetConfig.components, src.components, src.componentsR2);
          }
          if (src.opsenPkb && typeof src.opsenPkb === "object") {
            applyGeneralOpsenToConfig(targetConfig, src.opsenPkb);
          }
        } else {
          const nomJasaR4 = doJasaR4 ? (src.biayaJasaR4 ?? src.biayaJasaLengkap ?? dynStd.biayaJasaR4) : dynStd.biayaJasaR4;
          const nomJasaR2 = doJasaR2 ? (src.biayaJasaR2 ?? dynStd.biayaJasaR2) : dynStd.biayaJasaR2;
          const nomKhusus = doJasaR4 ? (src.biayaJasaNembak ?? 0) : 0;
          const enKhusus = doJasaR4 ? (src.jasaNembakEnabled ?? false) : false;
          const nomKurir = doAntarJemput ? (src.biayaAntarJemput ?? dynStd.biayaAntarJemput) : dynStd.biayaAntarJemput;
          const nomAntar = doAntarSaja ? (src.biayaAntarSaja ?? nomKurir) : dynStd.biayaAntarSaja;
          const nomJemput = doJemputSaja ? (src.biayaJemputSaja ?? nomKurir) : dynStd.biayaJemputSaja;
          const enKurir = (doAntarSaja || doJemputSaja || doAntarJemput) ? (src.antarJemputEnabled ?? true) : true;

          targetConfig = {
            id,
            serviceId,
            serviceName,
            samsatId: office.id,
            wilayah: office.wilayah,
            biayaJasa: nomJasaR4,
            biayaJasaLengkap: nomJasaR4,
            biayaJasaR4: nomJasaR4,
            biayaJasaR2: nomJasaR2,
            ...(doJasaR4 && src.jasaR4Enabled !== undefined ? { jasaR4Enabled: src.jasaR4Enabled } : {}),
            ...(doJasaR2 && src.jasaR2Enabled !== undefined ? { jasaR2Enabled: src.jasaR2Enabled } : {}),
            ...(doJasaR4 && src.biayaKhususR4 !== undefined ? { biayaKhususR4: src.biayaKhususR4 } : {}),
            ...(doJasaR2 && src.biayaKhususR2 !== undefined ? { biayaKhususR2: src.biayaKhususR2 } : {}),
            ...(doJasaR4 && src.khususR4Enabled !== undefined ? { khususR4Enabled: src.khususR4Enabled } : {}),
            ...(doJasaR2 && src.khususR2Enabled !== undefined ? { khususR2Enabled: src.khususR2Enabled } : {}),
            jasaLengkapEnabled: doJasaR4 ? (src.jasaLengkapEnabled ?? true) : true,
            biayaPengurusanKhusus: nomKhusus,
            biayaJasaNembak: nomKhusus,
            pengurusanKhususEnabled: enKhusus,
            jasaNembakEnabled: enKhusus,
            biayaAntarSaja: nomAntar,
            biayaJemputSaja: nomJemput,
            biayaAntarJemput: nomKurir,
            antarJemputEnabled: enKurir,
            antarJemputMode: src.antarJemputMode || "Antar & Jemput",
            swdkllj: {
              nominal: src.nominalSwdkllj ?? 0,
              enabled: src.swdklljEnabled ?? false,
            },
            opsenPkb: src.opsenPkb
              ? {
                  nominal: src.opsenPkb.nominal ?? 0,
                  ...(src.opsenPkb.nominalR2 !== undefined ? { nominalR2: Number(src.opsenPkb.nominalR2) } : {}),
                  enabled: Boolean(src.opsenPkb.enabled),
                  ...(src.opsenPkb.enabledR2 !== undefined ? { enabledR2: Boolean(src.opsenPkb.enabledR2) } : {}),
                  ...(src.opsenPkb.isGeneralNominalConfigured !== undefined
                    ? { isGeneralNominalConfigured: Boolean(src.opsenPkb.isGeneralNominalConfigured) }
                    : {}),
                }
              : {
                  nominal: 0,
                  enabled: false,
                },
            biayaLainnya: params.scope.applyBiayaLainnya && src.biayaLainnya ? [...src.biayaLainnya] : [],
            ...(params.scope.applyKomponenSamsat && (src.components || src.componentsR2)
              ? { components: applyComponentsToConfig([], src.components, src.componentsR2) }
              : {}),
            active: true,
          };
        }

        const biayaJasaNum = Number(targetConfig.biayaJasaR4 ?? targetConfig.biayaJasaLengkap ?? targetConfig.biayaJasa ?? 0);
        const biayaKurirNum = Number(targetConfig.biayaAntarJemput ?? 50000);
        const biayaAntarSajaNum = Number(targetConfig.biayaAntarSaja ?? biayaKurirNum);
        const biayaJemputSajaNum = Number(targetConfig.biayaJemputSaja ?? biayaKurirNum);
        const resolvedJasaStatus =
          targetConfig.tarifStatus === "Standar" || targetConfig.tarifStatus === "Khusus"
            ? targetConfig.tarifStatus
            : (biayaJasaNum !== dynStd.biayaJasaR4 || Number(targetConfig.biayaJasaR2 ?? dynStd.biayaJasaR2) !== dynStd.biayaJasaR2 ? "Khusus" : "Standar");
        const resolvedOpsStatus =
          targetConfig.operationalTarifStatus === "Standar" || targetConfig.operationalTarifStatus === "Khusus"
            ? targetConfig.operationalTarifStatus
            : (biayaKurirNum !== dynStd.biayaAntarJemput || biayaAntarSajaNum !== dynStd.biayaAntarSaja || biayaJemputSajaNum !== dynStd.biayaJemputSaja ? "Khusus" : "Standar");
        targetConfig.biayaAntarSaja = biayaAntarSajaNum;
        targetConfig.biayaJemputSaja = biayaJemputSajaNum;
        targetConfig.tarifStatus = resolvedJasaStatus;
        targetConfig.operationalTarifStatus = resolvedOpsStatus;

        this.persistServicePricingRow(
          {
            id,
            serviceId,
            serviceName,
            samsatId: office.id,
            wilayah: office.wilayah,
            biayaJasa: biayaJasaNum,
            biayaAntarJemput: biayaKurirNum,
            biayaAntarSaja: biayaAntarSajaNum,
            biayaJemputSaja: biayaJemputSajaNum,
            tarifStatus: resolvedJasaStatus,
            operationalTarifStatus: resolvedOpsStatus,
            config: targetConfig,
          },
          persistStmt
        );

        updatedCount++;
      }

      db.exec("COMMIT;");
    } catch (err) {
      db.exec("ROLLBACK;");
      throw err;
    }

    return {
      updatedCount,
      preservedCount,
      totalCount: offices.length,
    };
  }

  public applyComponentTariffsToAllSamsatOffices(params: {
    pricingItemId: string;
    r4Nominal: number;
    r2Nominal: number;
    employeeId?: string | null;
    overwriteExisting?: boolean;
  }): {
    totalOffices: number;
    processedCount: number;
    appliedCount: number;
    alreadyAppliedCount: number;
    skippedExistingCount: number;
    failedCount: number;
  } {
    const offices = db
      .prepare("SELECT id, name FROM samsat_offices WHERE status_aktif = 1 AND id != '-' ORDER BY id ASC")
      .all() as Array<{ id: string; name: string }>;

    const r4Nominal = Math.max(0, Math.round(Number(params.r4Nominal)));
    const r2Nominal = Math.max(0, Math.round(Number(params.r2Nominal)));
    const actor = params.employeeId || null;
    const overwriteExisting = params.overwriteExisting !== false;

    const existingRows = db
      .prepare(
        "SELECT id, samsat_id, tipe_kendaraan, nominal, is_active FROM samsat_operational_tariffs WHERE pricing_item_id = ?"
      )
      .all(params.pricingItemId) as Array<{
        id: string;
        samsat_id: string;
        tipe_kendaraan: string;
        nominal: number;
        is_active: number;
      }>;

    const existingByOfficeAndVehicle = new Map<string, { id: string; nominal: number; is_active: number }>();
    for (const row of existingRows) {
      existingByOfficeAndVehicle.set(`${row.samsat_id}::${row.tipe_kendaraan}`, {
        id: row.id,
        nominal: Number(row.nominal),
        is_active: Number(row.is_active),
      });
    }

    const upsertStmt = db.prepare(`
      INSERT INTO samsat_operational_tariffs (
        id, samsat_id, pricing_item_id, tipe_kendaraan, nominal, is_active, created_by_employee_id, updated_by_employee_id, updated_at
      )
      VALUES (?, ?, ?, ?, ?, 1, ?, ?, datetime('now'))
      ON CONFLICT(samsat_id, pricing_item_id, tipe_kendaraan) DO UPDATE SET
        nominal = excluded.nominal,
        is_active = 1,
        updated_by_employee_id = excluded.updated_by_employee_id,
        updated_at = datetime('now')
    `);

    let appliedCount = 0;
    let alreadyAppliedCount = 0;
    let skippedExistingCount = 0;

    db.exec("BEGIN;");
    try {
      for (const office of offices) {
        const existingR4 = existingByOfficeAndVehicle.get(`${office.id}::Mobil`);
        const existingR2 = existingByOfficeAndVehicle.get(`${office.id}::Motor`);
        const sameR4 = existingR4 && existingR4.is_active === 1 && existingR4.nominal === r4Nominal;
        const sameR2 = existingR2 && existingR2.is_active === 1 && existingR2.nominal === r2Nominal;

        if (sameR4 && sameR2) {
          alreadyAppliedCount += 1;
          continue;
        }

        const hasCustomR4 = existingR4 && existingR4.is_active === 1 && !sameR4;
        const hasCustomR2 = existingR2 && existingR2.is_active === 1 && !sameR2;
        if (!overwriteExisting && hasCustomR4 && hasCustomR2) {
          skippedExistingCount += 1;
          continue;
        }

        let changedOffice = false;
        if (!sameR4 && (overwriteExisting || !hasCustomR4)) {
          const r4Id = existingR4?.id || `tar-${office.id}-${params.pricingItemId}`;
          upsertStmt.run(r4Id, office.id, params.pricingItemId, "Mobil", r4Nominal, actor, actor);
          changedOffice = true;
        }
        if (!sameR2 && (overwriteExisting || !hasCustomR2)) {
          const r2Id = existingR2?.id || `tar-${office.id}-${params.pricingItemId}-R2`;
          upsertStmt.run(r2Id, office.id, params.pricingItemId, "Motor", r2Nominal, actor, actor);
          changedOffice = true;
        }
        if (changedOffice) {
          appliedCount += 1;
        } else {
          skippedExistingCount += 1;
        }
      }
      db.exec("COMMIT;");
    } catch (err) {
      db.exec("ROLLBACK;");
      throw err;
    }

    return {
      totalOffices: offices.length,
      processedCount: offices.length,
      appliedCount,
      alreadyAppliedCount,
      skippedExistingCount,
      failedCount: 0,
    };
  }
}

export const dbPricingRepository = new DbPricingRepository();
