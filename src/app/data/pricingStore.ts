import {
  resolveOperationalFee,
  SERVICE_STANDARD_BASELINES,
  resolveTariff,
  getComponentJurisdiction,
  getStandardJasa,
  isServiceComponentEnabledForVehicle,
  normalizeVehicleCategory,
  resolveActiveServiceComponents,
  resolveServiceFee,
} from "../../domain/pricing/pricingResolver";
import { buildNonTemplateTaxBreakdown } from "../../domain/estimation/unifiedEstimator";
import {
  SERVICE_CANONICAL_BASELINES,
  resolveCanonicalPricingSlug,
} from "../../domain/pricing/serviceRegistry";
export { SERVICE_CANONICAL_BASELINES };
import { ResolvedTariff, ResolvedActiveServiceComponent } from "../../domain/pricing/types";
/**
 * Master Pricing Store — Authoritative Single Source of Truth for Master Pricing
 * Admin SUN89 — Biro Jasa Management System
 * 
 * INTEGRATION PIPELINE:
 * Harga Dasar Samsat (per-Samsat item amounts)
 *         ↓
 * Biaya Layanan (service + samsat -> biaya jasa, antar jemput, enabled components)
 *         ↓
 * Buat Order (pure calculator consumer)
 *         ↓
 * Order Cost Breakdown & Immutable Snapshot
 *         ↓
 * Finance Invoice
 */

import { useState, useEffect } from "react";
import { permissionStore } from "./permissionStore";
import { systemSettingsStore } from "./systemSettingsStore";
export type { SamsatMasterItem };
import {
  SamsatMasterItem,
  PricingItem,
  SamsatCostItem,
  ServiceFeeConfig,
  ServiceComponentConfig,
  OrderCostBreakdownItem,
  OrderCostSnapshot,
  ApplyAllScope,
  WilayahAdministratif,
  ProvinceSummaryItem,
  WilayahMetadata,
  ServiceStandardPricing,
  RegionalBulkScopeFilter,
} from "../../domain/pricing/types";
import { normalizeSamsatOfficeName } from "../../domain/pricing/samsatNaming";
import { auditLog } from "../utils/auditLog";
import { pricingRepository } from "../../data/repositories/pricingRepository";
import { MASTER_PRICING_CATALOG } from "../../domain/pricing/masterCatalog";
import { isEligibleActiveSamsatComponent } from "../../domain/pricing/hargaDasarHelpers";

export function isComponentScopedForVehicle(
  item: { vehicleScope?: "ALL" | "Mobil" | "Motor" | string } | undefined | null,
  vehicleType: "Mobil" | "Motor"
): boolean {
  if (!item) return true;
  if (item.vehicleScope === "Mobil") return vehicleType === "Mobil";
  if (item.vehicleScope === "Motor") return vehicleType === "Motor";
  return true;
}

// ─────────────────────────────────────────────────────────────────────────────
// 1. Dynamic Runtime Samsat & Wilayah Catalog Indexes (Backend API SSOT)
// ─────────────────────────────────────────────────────────────────────────────
let runtimeSamsatsCatalog: SamsatMasterItem[] = [];
let runtimeWilayahByKodeIndex: Map<string, WilayahAdministratif> = new Map();

interface SamsatCatalogIndex {
  byId: Map<string, string>;
  byKode: Map<string, string>;
  byName: Map<string, string>;
  byWilayah: Map<string, string>;
}

function buildCatalogIndex(list: SamsatMasterItem[]): SamsatCatalogIndex {
  const byId = new Map<string, string>();
  const byKode = new Map<string, string>();
  const byName = new Map<string, string>();
  const byWilayah = new Map<string, string>();
  for (const s of list) {
    const idKey = s.id.toLowerCase();
    if (!byId.has(idKey)) byId.set(idKey, s.id);
    if (s.kode_kabupaten_kota) {
      const kodeKey = s.kode_kabupaten_kota.toLowerCase();
      if (!byKode.has(kodeKey)) byKode.set(kodeKey, s.id);
    }
    const nameKey = s.name.toLowerCase();
    if (!byName.has(nameKey)) byName.set(nameKey, s.id);
    const wilKey = s.wilayah.toLowerCase();
    if (!byWilayah.has(wilKey)) byWilayah.set(wilKey, s.id);
  }
  return { byId, byKode, byName, byWilayah };
}

let runtimeSamsatIndex = buildCatalogIndex(runtimeSamsatsCatalog);
const resolveSamsatIdCache = new Map<string, string>();

function syncRuntimeSamsatsCatalog(list: SamsatMasterItem[]): void {
  runtimeSamsatsCatalog = [...list];
  runtimeSamsatIndex = buildCatalogIndex(runtimeSamsatsCatalog);
  resolveSamsatIdCache.clear();
}

function syncRuntimeWilayahIndex(list: WilayahAdministratif[]): void {
  const nextMap = new Map<string, WilayahAdministratif>();
  for (const w of list) {
    if (w.kode_kabupaten_kota) {
      nextMap.set(w.kode_kabupaten_kota, w);
    }
  }
  runtimeWilayahByKodeIndex = nextMap;
}

function cacheResolvedSamsatId(normalized: string, resolved: string): string {
  if (resolveSamsatIdCache.size > 4000) {
    resolveSamsatIdCache.clear();
  }
  resolveSamsatIdCache.set(normalized, resolved);
  return resolved;
}

export function resolveSamsatId(input?: string): string {
  const defaultSamsatId = systemSettingsStore.getOperationalDefaults().defaultSamsatId || "samsat-jakarta-timur";
  if (!input) return defaultSamsatId;
  const normalized = input.toLowerCase().trim();
  const cached = resolveSamsatIdCache.get(normalized);
  if (cached !== undefined) return cached;

  const catalog = runtimeSamsatsCatalog;
  const activeIdx = runtimeSamsatIndex;

  // 1. Direct ID match in live backend catalog
  const byId = activeIdx.byId.get(normalized);
  if (byId) return cacheResolvedSamsatId(normalized, byId);

  // 2. Direct kode_kabupaten_kota match (e.g. "32.01" or "32.71")
  const byKode = activeIdx.byKode.get(normalized);
  if (byKode) return cacheResolvedSamsatId(normalized, byKode);

  // 3. Direct Name match (unambiguous: "Samsat Kota Bogor" vs "Samsat Kab. Bogor")
  const byName = activeIdx.byName.get(normalized);
  if (byName) return cacheResolvedSamsatId(normalized, byName);

  // 4. Unambiguous "Kota <Nama>" / "Kabupaten <Nama>" / "Kab. <Nama>" match via official wilayah code
  if (/^(kota|kabupaten|kab\.)\s+/i.test(normalized)) {
    const bareTarget = normalized.replace(/^(kabupaten|kab\.|kota)\s+/i, "").trim();
    const isTargetKota = /^kota\s+/i.test(normalized);
    const matchedQualified = catalog.find((s) => {
      const sWil = (s.wilayah || "").toLowerCase().trim();
      if (sWil !== bareTarget && !s.name.toLowerCase().includes(bareTarget)) return false;
      const meta = s.kode_kabupaten_kota ? runtimeWilayahByKodeIndex.get(s.kode_kabupaten_kota) : undefined;
      const isKota = meta ? meta.jenis_wilayah === "Kota" : /^(kota|samsat\s+kota)\b/i.test(s.name);
      return isTargetKota ? isKota : !isKota;
    });
    if (matchedQualified) return cacheResolvedSamsatId(normalized, matchedQualified.id);
  }

  // 5. Direct Wilayah match
  const byWilayah = activeIdx.byWilayah.get(normalized);
  if (byWilayah) return cacheResolvedSamsatId(normalized, byWilayah);

  // 6. Classic 10 shortcuts for Jabodetabek (only when NOT prefixed with Kab/Kabupaten)
  const hasKabPrefix = /^(kabupaten|kab\.)\b/i.test(normalized) || /\bkab\.\b/i.test(normalized);
  if (normalized.includes("timur") && normalized.includes("jakarta")) return cacheResolvedSamsatId(normalized, "samsat-jakarta-timur");
  if (normalized.includes("timur") && !normalized.includes("jawa") && !normalized.includes("aceh") && !normalized.includes("kalimantan") && !normalized.includes("lampung") && !normalized.includes("sumatera") && !normalized.includes("nusa") && !normalized.includes("kotawaringin")) return cacheResolvedSamsatId(normalized, "samsat-jakarta-timur");
  if (normalized.includes("barat") && !normalized.includes("bandung") && !normalized.includes("jawa") && !normalized.includes("sumatera") && !normalized.includes("kalimantan") && !normalized.includes("nusa") && !normalized.includes("papua") && !normalized.includes("sulawesi") && !normalized.includes("aceh") && !normalized.includes("lampung") && !normalized.includes("kotawaringin")) return cacheResolvedSamsatId(normalized, "samsat-jakarta-barat");
  if (normalized.includes("selatan") && !normalized.includes("tangerang") && !normalized.includes("bandung") && !normalized.includes("sumatera") && !normalized.includes("kalimantan") && !normalized.includes("sulawesi") && !normalized.includes("aceh") && !normalized.includes("lampung") && !normalized.includes("papua")) return cacheResolvedSamsatId(normalized, "samsat-jakarta-selatan");
  if (normalized.includes("utara") && !normalized.includes("sumatera") && !normalized.includes("kalimantan") && !normalized.includes("sulawesi") && !normalized.includes("aceh") && !normalized.includes("lampung") && !normalized.includes("maluku")) return cacheResolvedSamsatId(normalized, "samsat-jakarta-utara");
  if (normalized.includes("pusat")) return cacheResolvedSamsatId(normalized, "samsat-jakarta-pusat");
  if (normalized.includes("depok")) return cacheResolvedSamsatId(normalized, "samsat-depok");
  if (normalized.includes("bekasi") && !hasKabPrefix) return cacheResolvedSamsatId(normalized, "samsat-bekasi");
  if (normalized.includes("tangerang selatan") || normalized.includes("tangsel")) return cacheResolvedSamsatId(normalized, "samsat-tangerang-selatan");
  if (normalized.includes("tangerang") && !hasKabPrefix) return cacheResolvedSamsatId(normalized, "samsat-tangerang");
  if (normalized.includes("bogor") && !hasKabPrefix) return cacheResolvedSamsatId(normalized, "samsat-bogor");

  // 7. Partial contains match
  const partial = catalog.find(
    (s) => s.wilayah.toLowerCase().includes(normalized) || s.name.toLowerCase().includes(normalized)
  );
  if (partial) return cacheResolvedSamsatId(normalized, partial.id);

  if (normalized.startsWith("samsat-")) return cacheResolvedSamsatId(normalized, normalized);

  if (hasKabPrefix) {
    const kabBareSlug = normalized
      .replace(/^(kabupaten|kab\.)\s+/i, "")
      .replace(/[^a-z0-9]+/g, "-")
      .replace(/^-|-$/g, "");
    if (kabBareSlug) {
      return cacheResolvedSamsatId(normalized, `samsat-kab-${kabBareSlug}`);
    }
  }

  return cacheResolvedSamsatId(normalized, systemSettingsStore.getOperationalDefaults().defaultSamsatId || "samsat-jakarta-timur");
}

export function resolveServiceId(input?: string): string {
  return resolveCanonicalPricingSlug(input);
}

// ─────────────────────────────────────────────────────────────────────────────
// 2. Authoritative Pricing Items (Master Component Catalog)
// ─────────────────────────────────────────────────────────────────────────────
export const MASTER_PRICING_ITEMS: PricingItem[] = MASTER_PRICING_CATALOG.map((item) => ({
  ...item,
}));

// Mapping helper from key in Mutasi AS row to pricingItemId
const MUTASI_AS_ROW_KEY_MAP: Record<string, string> = {
  legalisir: "mutasi-legalisir",
  hadir: "mutasi-hadir",
  legalisirCf: "mutasi-legalisir-cf",
  cf: "mutasi-cf",
  bantuan: "mutasi-bantuan",
  hadir2: "mutasi-hadir2",
  cekBlokir: "mutasi-cek-blokir",
  lokPembukuan: "mutasi-lok-pembukuan",
  lokTu: "mutasi-lok-tu",
  lokTuNopil: "mutasi-lok-tu-nopil",
  loksus: "mutasi-loksus",
  cetakSkp: "mutasi-cetak-skp",
  cetakFiskal: "mutasi-cetak-fiskal",
  lokArsip: "mutasi-lok-arsip",
  cekProgresif: "mutasi-cek-progresif",
  matiinNopil: "mutasi-matiin-nopil",
  daftarMutmasNormal: "mutasi-daftar-mutmas-normal",
  daftarMutmasKilat: "mutasi-daftar-mutmas-kilat",
  legalisirMutmas: "mutasi-legalisir-mutmas",
  mutmasByPendaftaran: "mutasi-mutmas-pendaftaran",
  reqGanjilGenap: "mutasi-req-ganjil-genap",
  acak: "mutasi-acak",
  lokTuMasuk: "mutasi-lok-tu-masuk",
  lokPembukuanMasuk: "mutasi-lok-pembukuan-masuk",
  daftarBpkb: "mutasi-daftar-bpkb",
  penulisanBpkb: "mutasi-penulisan-bpkb",
  cetakNotice: "mutasi-cetak-notice",
  cetakStnk: "mutasi-cetak-stnk",
  cetakPlat: "mutasi-cetak-plat",
};

// ─────────────────────────────────────────────────────────────────────────────
// 3. Pricing Store (Authoritative Singleton)
// ─────────────────────────────────────────────────────────────────────────────
class PricingStore {
  // Samsat ID -> Map<pricingItemId, amount> (Legacy compatibility)
  private samsatPricing: Map<string, Map<string, number>> = new Map();

  // Canonical SSoT: National Catalog & Sparse Overrides
  private nationalPricing: Map<string, SamsatCostItem> = new Map();
  private samsatOverrides: Map<string, Map<string, { id?: string; nominal: number; isActive: boolean }>> = new Map();

  // Service ID + Samsat ID -> ServiceFeeConfig
  private serviceConfigs: Map<string, ServiceFeeConfig> = new Map();
  // Service ID -> Persisted Tarif Standar (Opsi B)
  private serviceStandards: Map<string, ServiceStandardPricing> = new Map();

  // Raw table rows for sync with UI components
  private samsats: SamsatMasterItem[] = [];
  private wilayahList: WilayahAdministratif[] = [];
  private provinces: ProvinceSummaryItem[] = [];
  private wilayahMetadata: WilayahMetadata | null = null;
  private wilayahErrorState: string | null = null;
  private wilayahByKodeIndex: Map<string, WilayahAdministratif> = new Map();
  private wilayahByNameIndex: Map<string, WilayahAdministratif> = new Map();
  private biayaLayananRows: any[] = [];

  private listeners: Set<() => void> = new Set();
  private storeVersion = 0;
  private unsubscribeRepo?: () => void;
  private isLoadingState = false;
  private lastError: string | null = null;
  private isDataStale = false;
  private operationalTariffFetchSeq = 0;
  private isMutatingTariffs = false;
  private isInitializingFromApi = false;
  private hasSyncedFromRepo = false;
  private activeInitPromise: Promise<void> | null = null;
  private activeOperationalTariffFetch: Promise<void> | null = null;
  private inFlightComponentStatusIds: Set<string> = new Set();
  private inFlightApplyAllIds: Set<string> = new Set();

  constructor() {
    this.initializeCatalogOnly();
    this.syncFromRepository({ skipOperationalFetch: true });
    this.unsubscribeRepo = pricingRepository.subscribe(() => {
      if (this.isInitializingFromApi) return;
      this.syncFromRepository({ skipOperationalFetch: this.isMutatingTariffs });
    });
  }

  public hasSynced(): boolean {
    return this.hasSyncedFromRepo;
  }

  public getVersion(): number {
    return this.storeVersion;
  }

  public isLoading(): boolean {
    return this.isLoadingState;
  }

  public getError(): string | null {
    return this.lastError;
  }

  public getWilayahError(): string | null {
    return this.wilayahErrorState || this.lastError;
  }

  public isStale(): boolean {
    return this.isDataStale;
  }

  /**
   * Clears store error/stale flags only when the backing repository has no unresolved error
   * from upstream endpoints (/pricing/samsat, /pricing/services, /samsat/offices).
   */
  private clearErrorIfRepoHealthy(): void {
    const repoErr = pricingRepository.getError ? pricingRepository.getError() : null;
    const wilErr = pricingRepository.getWilayahError ? pricingRepository.getWilayahError() : null;
    this.wilayahErrorState = wilErr ? (wilErr.message || "Gagal memuat data wilayah administratif.") : null;
    if (repoErr) {
      this.lastError = repoErr.message || this.lastError || "Gagal memuat data harga dari server.";
      this.isDataStale = true;
      return;
    }
    this.lastError = null;
    this.isDataStale = false;
  }

  private getOverrideKey(pricingItemId: string, vehicleType: "Mobil" | "Motor" = "Mobil"): string {
    return `${vehicleType === "Motor" ? "Motor" : "Mobil"}::${pricingItemId}`;
  }

  private parseOverrideKey(ovKey: string): { vehicleType: "Mobil" | "Motor"; pricingItemId: string } {
    if (ovKey.startsWith("Motor::")) {
      return { vehicleType: "Motor", pricingItemId: ovKey.slice("Motor::".length) };
    }
    if (ovKey.startsWith("Mobil::")) {
      return { vehicleType: "Mobil", pricingItemId: ovKey.slice("Mobil::".length) };
    }
    return { vehicleType: "Mobil", pricingItemId: ovKey };
  }

  public async refreshSamsatOperationalTariffs(options?: { force?: boolean }): Promise<void> {
    if (!pricingRepository.getSamsatOperationalTariffs) return;
    if (typeof window !== "undefined" && permissionStore.getSessionAuthStatus() !== "authenticated") {
      return;
    }
    if (!options?.force && !this.isMutatingTariffs && this.activeOperationalTariffFetch) {
      return this.activeOperationalTariffFetch;
    }
    const seq = ++this.operationalTariffFetchSeq;
    const run = (async () => {
      try {
        const tariffs: any = await pricingRepository.getSamsatOperationalTariffs!();
        if (seq !== this.operationalTariffFetchSeq) return;
        if (Array.isArray(tariffs)) {
          this.samsatOverrides.clear();
          this.samsatPricing.clear();
          tariffs.forEach((t) => {
            let map = this.samsatOverrides.get(t.samsat_id);
            if (!map) {
              map = new Map();
              this.samsatOverrides.set(t.samsat_id, map);
            }
            const vt: "Mobil" | "Motor" = t.tipe_kendaraan === "Motor" ? "Motor" : "Mobil";
            const ovKey = this.getOverrideKey(t.pricing_item_id, vt);
            map.set(ovKey, {
              id: t.id,
              nominal: t.nominal,
              isActive: t.is_active === 1 || t.is_active === true,
            });

            // Also sync to legacy samsatPricing map
            let legacyMap = this.samsatPricing.get(t.samsat_id);
            if (!legacyMap) {
              legacyMap = new Map();
              this.samsatPricing.set(t.samsat_id, legacyMap);
            }
            legacyMap.set(ovKey, t.nominal);
            if (vt === "Mobil") {
              legacyMap.set(t.pricing_item_id, t.nominal);
            }
          });
          this.clearErrorIfRepoHealthy();
          this.notify();
        }
      } catch (e: any) {
        if (seq !== this.operationalTariffFetchSeq) return;
        this.lastError = e?.message || "Gagal memuat tarif operasional Samsat.";
        this.isDataStale = true;
        console.warn("Could not load samsat operational tariffs:", e);
        this.notify();
      }
    })();

    this.activeOperationalTariffFetch = run;
    try {
      await run;
    } finally {
      if (this.activeOperationalTariffFetch === run) {
        this.activeOperationalTariffFetch = null;
      }
    }
  }

  private rebuildWilayahIndexes(list: WilayahAdministratif[]): void {
    const byKode = new Map<string, WilayahAdministratif>();
    const byName = new Map<string, WilayahAdministratif>();
    for (const w of list) {
      if (w.kode_kabupaten_kota) {
        byKode.set(w.kode_kabupaten_kota, w);
      }
      if (w.nama_kabupaten_kota) {
        byName.set(w.nama_kabupaten_kota.toLowerCase(), w);
      }
    }
    this.wilayahByKodeIndex = byKode;
    this.wilayahByNameIndex = byName;
    syncRuntimeWilayahIndex(list);
  }

  private deriveProvincesFromWilayah(list: WilayahAdministratif[]): ProvinceSummaryItem[] {
    const map = new Map<string, ProvinceSummaryItem>();
    for (const w of list) {
      let existing = map.get(w.kode_provinsi);
      if (!existing) {
        existing = {
          kode_provinsi: w.kode_provinsi,
          nama_provinsi: w.nama_provinsi,
          total_kabupaten_kota: 0,
          total_kabupaten: 0,
          total_kota: 0,
          total_samsat: 0,
        };
        map.set(w.kode_provinsi, existing);
      }
      existing.total_kabupaten_kota = (existing.total_kabupaten_kota || 0) + 1;
      if (w.jenis_wilayah === "Kota") {
        existing.total_kota = (existing.total_kota || 0) + 1;
      } else {
        existing.total_kabupaten = (existing.total_kabupaten || 0) + 1;
      }
      existing.total_samsat = (existing.total_samsat || 0) + (w.samsatCount || w.samsatOffices?.length || 0);
    }
    return Array.from(map.values()).sort((a, b) => a.kode_provinsi.localeCompare(b.kode_provinsi));
  }

  public syncFromRepository(options?: { skipOperationalFetch?: boolean }): void {
    const items = pricingRepository.getSamsatItems();
    const offices = pricingRepository.getSamsatOffices ? pricingRepository.getSamsatOffices() : [];
    const dbConfigs = pricingRepository.getServiceConfigs ? pricingRepository.getServiceConfigs() : [];
    const wilayahFromRepo = pricingRepository.getWilayahList ? pricingRepository.getWilayahList() : [];
    const provincesFromRepo = pricingRepository.getProvinces ? pricingRepository.getProvinces() : [];
    const wilayahMetaFromRepo = pricingRepository.getWilayahMetadata ? pricingRepository.getWilayahMetadata() : null;
    const repoErr = pricingRepository.getError ? pricingRepository.getError() : null;
    const repoWilayahErr = pricingRepository.getWilayahError ? pricingRepository.getWilayahError() : null;
    const repoHasSynced = pricingRepository.hasSynced
      ? pricingRepository.hasSynced()
      : (Array.isArray(items) && items.length > 0) ||
        (Array.isArray(dbConfigs) && dbConfigs.length > 0) ||
        (Array.isArray(offices) && offices.length > 0) ||
        (Array.isArray(wilayahFromRepo) && wilayahFromRepo.length > 0);

    if (repoErr) {
      this.lastError = repoErr.message || "Gagal memuat data harga dari server.";
      this.isDataStale = true;
    } else if (repoHasSynced) {
      this.lastError = null;
      this.isDataStale = false;
      this.hasSyncedFromRepo = true;
    }

    if (repoWilayahErr) {
      this.wilayahErrorState = repoWilayahErr.message || "Gagal memuat data wilayah administratif dari server.";
    } else if (repoHasSynced) {
      this.wilayahErrorState = null;
    }

    if (!repoHasSynced && !repoErr && !repoWilayahErr) {
      // Uninitialized or logged-out reset: keep all backend-owned lists empty
      this.samsats = [];
      syncRuntimeSamsatsCatalog([]);
      this.wilayahList = [];
      this.provinces = [];
      this.wilayahMetadata = null;
      this.rebuildWilayahIndexes([]);
      this.serviceStandards.clear();
      this.hasSyncedFromRepo = false;
    }

    const repoStandards = pricingRepository.getServiceStandards ? pricingRepository.getServiceStandards() : [];
    if (Array.isArray(repoStandards) && repoStandards.length > 0) {
      this.serviceStandards.clear();
      repoStandards.forEach((std) => {
        const canonicalId = resolveServiceId(std.serviceId || std.serviceName);
        this.serviceStandards.set(canonicalId, { ...std, serviceId: canonicalId });
      });
    }

    if (repoHasSynced && Array.isArray(items)) {
      const seedById = new Map(MASTER_PRICING_ITEMS.map((m) => [m.id, m]));
      this.nationalPricing.clear();
      if (items.length > 0) {
        items.forEach((item) => {
          const seedMeta = seedById.get(item.id);
          const syncedItem: SamsatCostItem = {
            ...item,
            code: item.code || seedMeta?.code || "",
            vehicleScope: item.vehicleScope || "ALL",
          };
          this.nationalPricing.set(item.id, syncedItem);
        });
      }
    }

    // Asynchronously synchronize authoritative per-Samsat operational tariffs from backend
    if (!options?.skipOperationalFetch && typeof pricingRepository.getSamsatOperationalTariffs === "function") {
      void this.refreshSamsatOperationalTariffs();
    }

    // Authoritative Samsat list from backend database (replace completely when repo synced)
    const wilayahLookupByKode = new Map<string, WilayahAdministratif>();
    if (!repoWilayahErr && Array.isArray(wilayahFromRepo)) {
      for (const w of wilayahFromRepo) {
        if (w.kode_kabupaten_kota) {
          wilayahLookupByKode.set(w.kode_kabupaten_kota, w);
        }
      }
    }
    if (repoHasSynced && Array.isArray(offices)) {
      this.samsats = offices.map((o) => {
        const matchedWilayah = o.kode_kabupaten_kota
          ? wilayahLookupByKode.get(o.kode_kabupaten_kota) ||
            this.wilayahByKodeIndex.get(o.kode_kabupaten_kota)
          : undefined;
        return {
          id: o.id,
          name: o.name,
          wilayah: o.wilayah,
          alamat: o.alamat || `Kantor Samsat ${o.wilayah}`,
          maps_url: o.maps_url || "",
          kode_kabupaten_kota: o.kode_kabupaten_kota,
          nama_kabupaten_kota:
            o.nama_kabupaten_kota || matchedWilayah?.nama_kabupaten_kota,
          jenis_wilayah:
            o.jenis_wilayah || matchedWilayah?.jenis_wilayah,
          nama_provinsi: o.nama_provinsi || matchedWilayah?.nama_provinsi,
          is_verified: o.is_verified !== false,
          status_aktif: o.status_aktif !== false && o.status_aktif !== 0,
        };
      });
      syncRuntimeSamsatsCatalog(this.samsats);
    }

    // Authoritative Wilayah Administratif & Provinces from /api/wilayah
    if (repoWilayahErr) {
      this.wilayahList = [];
      this.provinces = [];
      this.wilayahMetadata = null;
      this.rebuildWilayahIndexes([]);
    } else if (repoHasSynced && Array.isArray(wilayahFromRepo)) {
      this.wilayahList = wilayahFromRepo;
      this.rebuildWilayahIndexes(wilayahFromRepo);
      this.wilayahMetadata = wilayahMetaFromRepo
        ? { ...wilayahMetaFromRepo }
        : wilayahFromRepo.length > 0
          ? {
              total: wilayahFromRepo.length,
              sumber: wilayahFromRepo[0].sumber_referensi,
              tahun: wilayahFromRepo[0].tahun_referensi,
            }
          : null;
      if (Array.isArray(provincesFromRepo) && provincesFromRepo.length > 0) {
        this.provinces = provincesFromRepo;
      } else if (wilayahFromRepo.length > 0) {
        this.provinces = this.deriveProvincesFromWilayah(wilayahFromRepo);
      } else {
        this.provinces = [];
      }
    }

    // Authoritative Biaya Layanan configs from backend database (replace completely when repo synced)
    if (repoHasSynced && Array.isArray(dbConfigs)) {
      this.serviceConfigs.clear();
      this.biayaLayananRows = [];

      if (dbConfigs.length > 0) {
        const biayaRowIndexByKey = new Map<string, number>();
        const biayaRowIndexById = new Map<string, number>();

        dbConfigs.forEach((rawCfg) => {
          const cfg = rawCfg as ServiceFeeConfig & { id?: string };
          const cfgSvcId = resolveServiceId(cfg.serviceId || cfg.serviceName);
          const cfgSamsatId = cfg.samsatId
            ? resolveSamsatId(String(cfg.samsatId))
            : resolveSamsatId(cfg.wilayah);
          const canonicalKey = `${cfgSvcId}:${cfgSamsatId}`;

          const normalizedId = cfg.id || canonicalKey;
          const normalizedCfg: ServiceFeeConfig & { id?: string } = {
            ...cfg,
            id: normalizedId,
            serviceId: cfgSvcId || cfg.serviceId || "",
            samsatId: cfgSamsatId || cfg.samsatId || "",
            components: this.normalizeServiceComponents(
              cfg.components,
              cfgSvcId
            ),
          };

          // Always store under canonical `${serviceId}:${samsatId}` so getServiceFeeConfig hits exact row
          this.serviceConfigs.set(canonicalKey, normalizedCfg);
          if (normalizedId && normalizedId !== canonicalKey) {
            this.serviceConfigs.set(normalizedId, normalizedCfg);
          }

          let rowIdx =
            (cfg.id ? biayaRowIndexById.get(String(cfg.id)) : undefined) ??
            biayaRowIndexByKey.get(canonicalKey) ??
            -1;

          const resolvedAntarJemput =
            normalizedCfg.biayaAntarJemput !== undefined && normalizedCfg.biayaAntarJemput !== null
              ? Number(normalizedCfg.biayaAntarJemput)
              : 0;
          const resolvedAntarSaja =
            normalizedCfg.biayaAntarSaja !== undefined && normalizedCfg.biayaAntarSaja !== null
              ? Number(normalizedCfg.biayaAntarSaja)
              : resolvedAntarJemput;
          const resolvedJemputSaja =
            normalizedCfg.biayaJemputSaja !== undefined && normalizedCfg.biayaJemputSaja !== null
              ? Number(normalizedCfg.biayaJemputSaja)
              : resolvedAntarJemput;
          normalizedCfg.biayaAntarSaja = resolvedAntarSaja;
          normalizedCfg.biayaJemputSaja = resolvedJemputSaja;
          const resolvedJasa =
            normalizedCfg.biayaJasa !== undefined && normalizedCfg.biayaJasa !== null
              ? Number(normalizedCfg.biayaJasa)
              : (normalizedCfg.jasaLengkap?.nominal ?? 0);
          const resolvedKhususR4 =
            normalizedCfg.biayaKhususR4 ??
            normalizedCfg.biayaPengurusanKhusus?.nominal ??
            normalizedCfg.jasaNembak?.nominal;
          const resolvedKhususEnabled =
            normalizedCfg.khususR4Enabled ??
            normalizedCfg.biayaPengurusanKhusus?.enabled ??
            normalizedCfg.jasaNembak?.enabled;

          if (rowIdx !== -1) {
            const existingRow = this.biayaLayananRows[rowIdx];
            this.biayaLayananRows[rowIdx] = {
              ...existingRow,
              id: normalizedId || existingRow.id,
              dbId: normalizedId,
              serviceId: normalizedCfg.serviceId || cfgSvcId,
              samsatId: normalizedCfg.samsatId || cfgSamsatId,
              biayaJasa: resolvedJasa,
              biayaJasaLengkap: normalizedCfg.jasaLengkap?.nominal ?? resolvedJasa,
              jasaLengkapEnabled:
                normalizedCfg.jasaLengkap?.enabled ??
                normalizedCfg.jasaR4Enabled ??
                existingRow.jasaLengkapEnabled,
              biayaJasaR4: normalizedCfg.biayaJasaR4 ?? resolvedJasa,
              biayaJasaR2: normalizedCfg.biayaJasaR2,
              jasaR4Enabled: normalizedCfg.jasaR4Enabled ?? existingRow.jasaR4Enabled,
              jasaR2Enabled: normalizedCfg.jasaR2Enabled ?? existingRow.jasaR2Enabled,
              biayaKhususR4: resolvedKhususR4 ?? existingRow.biayaKhususR4,
              biayaKhususR2: normalizedCfg.biayaKhususR2 ?? existingRow.biayaKhususR2,
              khususR4Enabled: resolvedKhususEnabled ?? existingRow.khususR4Enabled,
              khususR2Enabled: normalizedCfg.khususR2Enabled ?? existingRow.khususR2Enabled,
              biayaPengurusanKhusus: resolvedKhususR4 ?? existingRow.biayaPengurusanKhusus,
              biayaJasaNembak: resolvedKhususR4 ?? existingRow.biayaJasaNembak,
              pengurusanKhususEnabled: resolvedKhususEnabled ?? existingRow.pengurusanKhususEnabled,
              jasaNembakEnabled: resolvedKhususEnabled ?? existingRow.jasaNembakEnabled,
              biayaAntarJemput: Number.isFinite(resolvedAntarJemput) ? resolvedAntarJemput : 0,
              biayaAntarSaja: Number.isFinite(resolvedAntarSaja) ? resolvedAntarSaja : 0,
              biayaJemputSaja: Number.isFinite(resolvedJemputSaja) ? resolvedJemputSaja : 0,
              ...(normalizedCfg.tarifStatus ? { tarifStatus: normalizedCfg.tarifStatus } : {}),
              ...(normalizedCfg.operationalTarifStatus ? { operationalTarifStatus: normalizedCfg.operationalTarifStatus } : {}),
              antarJemputEnabled:
                normalizedCfg.antarJemputEnabled ?? existingRow.antarJemputEnabled ?? false,
              antarJemputMode:
                normalizedCfg.antarJemputMode ?? existingRow.antarJemputMode ?? "Antar & Jemput",
              swdkllj: normalizedCfg.swdkllj
                ? { ...normalizedCfg.swdkllj }
                : existingRow.swdkllj,
              opsenPkb: normalizedCfg.opsenPkb
                ? { ...normalizedCfg.opsenPkb }
                : existingRow.opsenPkb,
              biayaLainnya: Array.isArray(normalizedCfg.biayaLainnya)
                ? normalizedCfg.biayaLainnya.map((b: any) => ({ ...b }))
                : existingRow.biayaLainnya,
            };
            biayaRowIndexByKey.set(canonicalKey, rowIdx);
            if (normalizedId) {
              biayaRowIndexById.set(String(normalizedId), rowIdx);
            }
          } else {
            const newId = normalizedId || `bl-${Date.now()}-${Math.random().toString(36).substr(2, 4)}`;
            const resolvedSwd = normalizedCfg.swdkllj
              ? { ...normalizedCfg.swdkllj }
              : { nominal: 0, enabled: false };
            const resolvedOpsen = normalizedCfg.opsenPkb
              ? { ...normalizedCfg.opsenPkb }
              : { nominal: 0, enabled: false };
            this.biayaLayananRows.push({
              id: newId,
              dbId: normalizedId,
              serviceId: normalizedCfg.serviceId || cfgSvcId,
              samsatId: normalizedCfg.samsatId || cfgSamsatId,
              layanan: normalizedCfg.serviceName || normalizedCfg.serviceId,
              wilayah: normalizedCfg.wilayah || normalizedCfg.samsatId,
              biayaJasa: resolvedJasa,
              biayaJasaLengkap: normalizedCfg.jasaLengkap?.nominal ?? resolvedJasa,
              jasaLengkapEnabled: normalizedCfg.jasaLengkap?.enabled ?? normalizedCfg.jasaR4Enabled ?? true,
              biayaJasaR4: normalizedCfg.biayaJasaR4 ?? resolvedJasa,
              biayaJasaR2: normalizedCfg.biayaJasaR2,
              jasaR4Enabled: normalizedCfg.jasaR4Enabled,
              jasaR2Enabled: normalizedCfg.jasaR2Enabled,
              biayaKhususR4: resolvedKhususR4,
              biayaKhususR2: normalizedCfg.biayaKhususR2,
              khususR4Enabled: resolvedKhususEnabled,
              khususR2Enabled: normalizedCfg.khususR2Enabled,
              biayaPengurusanKhusus: resolvedKhususR4 ?? 0,
              biayaJasaNembak: normalizedCfg.jasaNembak?.nominal ?? resolvedKhususR4 ?? 0,
              pengurusanKhususEnabled: resolvedKhususEnabled ?? false,
              jasaNembakEnabled: resolvedKhususEnabled ?? false,
              biayaAntarJemput: Number.isFinite(resolvedAntarJemput) ? resolvedAntarJemput : 0,
              biayaAntarSaja: Number.isFinite(resolvedAntarSaja) ? resolvedAntarSaja : 0,
              biayaJemputSaja: Number.isFinite(resolvedJemputSaja) ? resolvedJemputSaja : 0,
              ...(normalizedCfg.tarifStatus ? { tarifStatus: normalizedCfg.tarifStatus } : {}),
              ...(normalizedCfg.operationalTarifStatus ? { operationalTarifStatus: normalizedCfg.operationalTarifStatus } : {}),
              antarJemputEnabled: normalizedCfg.antarJemputEnabled ?? false,
              antarJemputMode: normalizedCfg.antarJemputMode || "Antar & Jemput",
              swdkllj: resolvedSwd,
              opsenPkb: resolvedOpsen,
              biayaLainnya: Array.isArray(normalizedCfg.biayaLainnya)
                ? normalizedCfg.biayaLainnya.map((b: any) => ({ ...b }))
                : [],
            });
            const insertedIdx = this.biayaLayananRows.length - 1;
            biayaRowIndexByKey.set(canonicalKey, insertedIdx);
            biayaRowIndexById.set(String(newId), insertedIdx);
          }
        });
      }
    }

    this.notify();
  }

  public async initFromApi(): Promise<void> {
    if (typeof window !== "undefined" && permissionStore.getSessionAuthStatus() !== "authenticated") {
      this.isLoadingState = false;
      return;
    }
    if (this.activeInitPromise) {
      return this.activeInitPromise;
    }

    const initRun = (async () => {
      this.isLoadingState = true;
      this.lastError = null;
      this.wilayahErrorState = null;
      this.isInitializingFromApi = true;
      this.notify();
      try {
        if (pricingRepository.initFromApi) {
          await pricingRepository.initFromApi();
        }
        this.isInitializingFromApi = false;
        this.syncFromRepository({ skipOperationalFetch: true });
        await this.refreshSamsatOperationalTariffs();
      } catch (err: any) {
        const msg = err?.message || "Gagal memuat data harga dari server.";
        this.lastError = msg;
        this.wilayahErrorState = msg;
        this.isDataStale = true;
        throw err;
      } finally {
        this.isInitializingFromApi = false;
        this.isLoadingState = false;
        this.notify();
      }
    })();

    this.activeInitPromise = initRun;
    try {
      await initRun;
    } finally {
      if (this.activeInitPromise === initRun) {
        this.activeInitPromise = null;
      }
    }
  }

  /**
   * Initializes only static catalog metadata with unconfigured tariff state (basePrice: 0, isConfigured: false).
   * Never seeds dummy operational prices, dummy Biaya Layanan rows, or dummy service configs in browser runtime.
   */
  private initializeCatalogOnly(): void {
    this.nationalPricing.clear();
    MASTER_PRICING_ITEMS.forEach((item) => {
      this.nationalPricing.set(item.id, {
        id: item.id,
        code: item.code,
        name: item.name,
        category: item.category,
        vehicleScope: item.vehicleScope || "ALL",
        basePrice: 0,
        isConfigured: false,
        active: item.active !== false,
        isActive: item.active !== false,
      });
    });

    this.samsatPricing.clear();
    this.samsatOverrides.clear();
    this.serviceConfigs.clear();
    this.biayaLayananRows = [];
  }

  // Component assignment based on business requirements
  private getDefaultComponentsForService(serviceId: string): ServiceComponentConfig[] {
    switch (serviceId) {
      case "mutasi-antar-samsat":
        // Mutasi Antar Samsat requires only: Legalisir, Cek Fisik, Cek Blokir
        return [
          { pricingItemId: "mutasi-legalisir", enabled: true, required: true },
          { pricingItemId: "mutasi-cf", enabled: true, required: true },
          { pricingItemId: "mutasi-cek-blokir", enabled: true, required: true },
        ];
      case "mutasi-luar-daerah":
        return [
          { pricingItemId: "mutasi-legalisir", enabled: true, required: true },
          { pricingItemId: "mutasi-cf", enabled: true, required: true },
          { pricingItemId: "mutasi-cek-blokir", enabled: true, required: true },
          { pricingItemId: "mutasi-cetak-fiskal", enabled: true, required: true },
        ];
      case "balik-nama":
        return [
          { pricingItemId: "mutasi-cf", enabled: true, required: true },
          { pricingItemId: "mutasi-cek-blokir", enabled: true, required: true },
        ];
      case "perpanjangan-5-tahun":
        return [
          { pricingItemId: "mutasi-cf", enabled: true, required: true },
        ];
      case "perpanjangan-1-tahun":
        return [];
      case "tarik-berkas":
        return [
          { pricingItemId: "mutasi-lok-arsip", enabled: true, required: true },
        ];
      case "duplikat-stnk":
        return [
          { pricingItemId: "mutasi-cetak-stnk", enabled: true, required: true },
        ];
      default:
        return [];
    }
  }

  // ─── Reactive Pub-Sub ───────────────────────────────────────────────────────
  public subscribe(listener: () => void): () => void {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  }

  private notify() {
    this.storeVersion++;
    this.listeners.forEach((fn) => {
      try {
        fn();
      } catch (err) {
        console.error("Error in PricingStore listener:", err);
      }
    });
  }

  // ─── Samsat & Pricing Catalog Methods ───────────────────────────────────────
  public getSamsats(): SamsatMasterItem[] {
    return [...this.samsats];
  }

  public getSamsatList(): SamsatMasterItem[] {
    return this.getSamsats();
  }

  public getSamsatById(samsatId: string): SamsatMasterItem {
    const resolved = resolveSamsatId(samsatId);
    return this.samsats.find((s) => s.id === resolved) || {
      id: resolved,
      name: `Samsat ${resolved.replace(/^samsat-/, "").replace(/-/g, " ").replace(/\b\w/g, (c) => c.toUpperCase())}`,
      wilayah: resolved.replace(/^samsat-/, "").replace(/-/g, " "),
      status_aktif: true,
      is_verified: false,
    };
  }

  public async addSamsat(data: {
    name: string;
    wilayah: string;
    alamat: string;
    maps_url?: string;
    kode_kabupaten_kota?: string;
    nama_provinsi?: string;
    is_verified?: boolean;
    status_aktif?: boolean;
  }): Promise<SamsatMasterItem> {
    const slug = `samsat-${data.wilayah.toLowerCase().replace(/[^a-z0-9]+/g, "-")}`;
    const id = this.samsats.some((s) => s.id === slug)
      ? `${slug}-${Date.now().toString().slice(-4)}`
      : slug;

    // Lookup official wilayah if code provided
    let officialProvinsi = data.nama_provinsi;
    const officialWilayah = data.kode_kabupaten_kota ? this.getWilayahByKode(data.kode_kabupaten_kota) : undefined;
    if (officialWilayah && !officialProvinsi) {
      officialProvinsi = officialWilayah.nama_provinsi;
    }

    const normalizedName = normalizeSamsatOfficeName(
      data.name,
      officialWilayah?.jenis_wilayah,
      officialWilayah?.nama_kabupaten_kota || data.wilayah
    );

    const payload: SamsatMasterItem = {
      id,
      name: normalizedName,
      wilayah: data.wilayah,
      alamat: data.alamat,
      maps_url: data.maps_url?.trim() || undefined,
      kode_kabupaten_kota: data.kode_kabupaten_kota,
      nama_kabupaten_kota: officialWilayah?.nama_kabupaten_kota,
      jenis_wilayah: officialWilayah?.jenis_wilayah,
      nama_provinsi: officialProvinsi,
      is_verified: data.is_verified ?? true,
      status_aktif: data.status_aktif ?? true,
    };

    // Persist through repository / backend API and sync authoritative record
    if (typeof pricingRepository.createSamsatOffice === "function") {
      const created = await pricingRepository.createSamsatOffice(payload);
      if (created) {
        payload.id = created.id || payload.id;
        payload.name = created.name || payload.name;
        payload.wilayah = created.wilayah || payload.wilayah;
        if (created.alamat !== undefined) payload.alamat = created.alamat;
        if (created.maps_url !== undefined) payload.maps_url = created.maps_url || "";
        if (created.nama_kabupaten_kota !== undefined) payload.nama_kabupaten_kota = created.nama_kabupaten_kota;
        if (created.jenis_wilayah !== undefined) payload.jenis_wilayah = created.jenis_wilayah;
        if (created.nama_provinsi !== undefined) payload.nama_provinsi = created.nama_provinsi;
      }
    }

    const newSamsat = payload;
    if (!this.samsats.some((s) => s.id === newSamsat.id)) {
      this.samsats.push(newSamsat);
    }
    syncRuntimeSamsatsCatalog(this.samsats);

    // Initialize pricing map
    const defaultMap = new Map();
    for (const [, pricingItemId] of Object.entries(MUTASI_AS_ROW_KEY_MAP)) {
      defaultMap.set(pricingItemId, 50000);
    }
    this.samsatPricing.set(newSamsat.id, defaultMap);

    // Add default service fee rows for all standard services
    const services = [
      { name: "Perpanjangan 1 Tahun", jasa: 250000, antarJemput: 50000 },
      { name: "Perpanjangan 5 Tahun", jasa: 500000, antarJemput: 50000 },
      { name: "Mutasi Antar Samsat", jasa: 800000, antarJemput: 50000 },
      { name: "Mutasi Luar Daerah", jasa: 1500000, antarJemput: 50000 },
      { name: "Balik Nama", jasa: 1200000, antarJemput: 50000 },
      { name: "Tarik Berkas", jasa: 600000, antarJemput: 50000 },
      { name: "Duplikat STNK", jasa: 350000, antarJemput: 50000 },
    ];
    services.forEach((svc) => {
      const serviceId = resolveServiceId(svc.name);
      const rowId = Math.max(...this.biayaLayananRows.map((r) => r.id), 0) + 1;
      const newRow = {
        id: rowId,
        layanan: svc.name,
        wilayah: newSamsat.wilayah,
        biayaJasa: svc.jasa,
        biayaJasaLengkap: svc.jasa,
        biayaJasaNembak: Math.round(svc.jasa * 0.6),
        biayaAntarJemput: svc.antarJemput,
      };
      this.biayaLayananRows.push(newRow);
      this.serviceConfigs.set(`${serviceId}:${newSamsat.id}`, {
        serviceId,
        serviceName: svc.name,
        samsatId: newSamsat.id,
        wilayah: newSamsat.wilayah,
        biayaJasa: svc.jasa,
        biayaAntarJemput: svc.antarJemput,
        components: this.getDefaultComponentsForService(serviceId),
        active: true,
      });
    });

    try {
      auditLog.log({
        userId: "usr-admin",
        userName: "Admin Master",
        userRole: "admin",
        action: "CREATE",
        module: "Master Data",
        details: `Samsat baru "${newSamsat.name}" (${newSamsat.wilayah}) berhasil ditambahkan ke Master Data.`,
        metadata: { id: newSamsat.id, name: newSamsat.name, wilayah: newSamsat.wilayah },
      });
    } catch {
      // safe fallback
    }

    this.notify();
    return newSamsat;
  }

  public async updateSamsat(
    id: string,
    updates: Partial<{
      name: string;
      wilayah: string;
      alamat: string;
      maps_url: string;
      kode_kabupaten_kota?: string;
      nama_provinsi?: string;
      is_verified?: boolean;
      status_aktif?: boolean;
    }>
  ): Promise<boolean> {
    const samsat = this.samsats.find((s) => s.id === id);
    if (!samsat) throw new Error(`Kantor Samsat dengan ID '${id}' tidak ditemukan`);

    const targetKode = updates.kode_kabupaten_kota || samsat.kode_kabupaten_kota;
    const officialWilayah = targetKode ? this.getWilayahByKode(targetKode) : undefined;
    const normalizedUpdates = { ...updates };
    if (updates.name) {
      normalizedUpdates.name = normalizeSamsatOfficeName(
        updates.name,
        officialWilayah?.jenis_wilayah,
        officialWilayah?.nama_kabupaten_kota || updates.wilayah || samsat.wilayah
      );
    }

    if (typeof pricingRepository.updateSamsatOffice === "function") {
      await pricingRepository.updateSamsatOffice(id, normalizedUpdates);
    }

    const oldName = samsat.name;
    const oldWilayah = samsat.wilayah;
    if (normalizedUpdates.name) samsat.name = normalizedUpdates.name;
    if (normalizedUpdates.wilayah) samsat.wilayah = normalizedUpdates.wilayah;
    if (normalizedUpdates.alamat !== undefined) samsat.alamat = normalizedUpdates.alamat;
    if (normalizedUpdates.maps_url !== undefined) samsat.maps_url = normalizedUpdates.maps_url;
    if (normalizedUpdates.kode_kabupaten_kota !== undefined) {
      samsat.kode_kabupaten_kota = normalizedUpdates.kode_kabupaten_kota;
      if (officialWilayah) {
        samsat.nama_kabupaten_kota = officialWilayah.nama_kabupaten_kota;
        samsat.jenis_wilayah = officialWilayah.jenis_wilayah;
        if (normalizedUpdates.nama_provinsi === undefined) {
          samsat.nama_provinsi = officialWilayah.nama_provinsi;
        }
      }
    }
    if (normalizedUpdates.nama_provinsi !== undefined) samsat.nama_provinsi = normalizedUpdates.nama_provinsi;
    if (normalizedUpdates.is_verified !== undefined) samsat.is_verified = normalizedUpdates.is_verified;
    if (normalizedUpdates.status_aktif !== undefined) samsat.status_aktif = normalizedUpdates.status_aktif;

    // Update in biayaLayananRows & serviceConfigs so renames propagate cleanly without breaking existing bindings
    this.biayaLayananRows.forEach((r) => {
      if (resolveSamsatId(r.samsatId || r.wilayah) === id || r.wilayah === oldWilayah) {
        r.wilayah = samsat.wilayah;
      }
    });
    this.serviceConfigs.forEach((cfg) => {
      if (cfg.samsatId === id) {
        cfg.wilayah = samsat.wilayah;
      }
    });
    syncRuntimeSamsatsCatalog(this.samsats);

    try {
      auditLog.log({
        userId: "usr-admin",
        userName: "Admin Master",
        userRole: "admin",
        action: "UPDATE",
        module: "Master Data",
        details: `Data Samsat "${samsat.name}" (${samsat.id}) berhasil diperbarui.`,
        metadata: { id, updates },
      });
    } catch {
      // safe fallback
    }

    this.notify();
    return true;
  }

  public isUpdatingComponentStatus(id: string): boolean {
    return this.inFlightComponentStatusIds.has(id);
  }

  public isApplyingComponentToAll(id: string): boolean {
    return this.inFlightApplyAllIds.has(id);
  }

  public async updateMasterComponentStatus(
    id: string,
    active: boolean
  ): Promise<SamsatCostItem> {
    if (typeof active !== "boolean") {
      throw new Error("Status komponen harus berupa nilai boolean.");
    }
    if (this.inFlightComponentStatusIds.has(id)) {
      throw new Error("Perubahan status komponen sedang diproses.");
    }
    const existing =
      this.nationalPricing.get(id) ||
      (this.getPricingItemById(id) as SamsatCostItem | undefined);
    if (!existing) {
      throw new Error(`Komponen tarif '${id}' tidak ditemukan.`);
    }

    this.inFlightComponentStatusIds.add(id);
    this.notify();
    try {
      const updated = await pricingRepository.updateSamsatItemStatus(id, active);
      const merged: SamsatCostItem = {
        ...existing,
        ...updated,
        active,
        isActive: active,
        activeR2: active,
        isActiveR2: active,
      };
      this.nationalPricing.set(id, merged);
      const masterIdx = MASTER_PRICING_ITEMS.findIndex((it) => it.id === id);
      if (masterIdx !== -1) {
        MASTER_PRICING_ITEMS[masterIdx] = {
          ...MASTER_PRICING_ITEMS[masterIdx],
          active,
        };
      }
      this.clearErrorIfRepoHealthy();
      this.notify();
      return merged;
    } catch (err: any) {
      this.notify();
      throw err;
    } finally {
      this.inFlightComponentStatusIds.delete(id);
      this.notify();
    }
  }

  public async applyMasterComponentToAllSamsats(
    id: string,
    payload?: { basePriceR4?: number; basePriceR2?: number; overwriteExisting?: boolean }
  ): Promise<{
    totalOffices: number;
    processedCount?: number;
    appliedCount: number;
    alreadyAppliedCount: number;
    skippedExistingCount?: number;
    failedCount?: number;
    r4Nominal: number;
    r2Nominal: number;
  }> {
    if (this.inFlightApplyAllIds.has(id)) {
      throw new Error("Penerapan komponen ke seluruh Samsat sedang diproses.");
    }
    this.inFlightApplyAllIds.add(id);
    this.isMutatingTariffs = true;
    this.notify();
    try {
      const result = await pricingRepository.applySamsatComponentToAll(id, payload);
      await this.refreshSamsatOperationalTariffs({ force: true });
      this.clearErrorIfRepoHealthy();
      this.notify();
      return result;
    } finally {
      this.isMutatingTariffs = false;
      this.inFlightApplyAllIds.delete(id);
      this.notify();
    }
  }

  public async deleteSamsat(id: string): Promise<boolean> {
    const idx = this.samsats.findIndex((s) => s.id === id);
    if (idx === -1) throw new Error(`Kantor Samsat dengan ID '${id}' tidak ditemukan`);

    if (typeof pricingRepository.deleteSamsatOffice === "function") {
      await pricingRepository.deleteSamsatOffice(id);
    }

    const samsat = this.samsats[idx];
    this.samsats.splice(idx, 1);
    syncRuntimeSamsatsCatalog(this.samsats);
    this.samsatPricing.delete(id);
    this.biayaLayananRows = this.biayaLayananRows.filter((r) => r.wilayah !== samsat.wilayah);

    try {
      auditLog.log({
        userId: "usr-admin",
        userName: "Admin Master",
        userRole: "admin",
        action: "DELETE",
        module: "Master Data",
        details: `Samsat "${samsat.name}" (${samsat.id}) berhasil dihapus dari Master Data.`,
        metadata: { id, name: samsat.name },
      });
    } catch {
      // safe fallback
    }

    this.notify();
    return true;
  }

  // ─── Wilayah Administratif Methods (Backend API SSOT) ────────────────────────
  public getWilayahMetadata(): WilayahMetadata | null {
    return this.wilayahMetadata ? { ...this.wilayahMetadata } : null;
  }

  public getProvinces(): ProvinceSummaryItem[] {
    return [...this.provinces];
  }

  public getWilayahAdministratifList(): WilayahAdministratif[] {
    return [...this.wilayahList];
  }

  public getWilayahByKode(kode: string): WilayahAdministratif | undefined {
    return this.wilayahByKodeIndex.get(kode);
  }

  public getWilayahByProvinsi(kodeProvinsi: string): WilayahAdministratif[] {
    if (!kodeProvinsi) return [];
    return this.wilayahList.filter((w) => w.kode_provinsi === kodeProvinsi);
  }

  public findWilayahByName(name: string): WilayahAdministratif | undefined {
    if (!name || this.wilayahList.length === 0) return undefined;
    const normalized = name.toLowerCase().trim();
    return (
      this.wilayahByNameIndex.get(normalized) ||
      this.wilayahList.find((w) => {
        const lower = w.nama_kabupaten_kota.toLowerCase();
        return lower.includes(normalized) || normalized.includes(lower.replace(/^(kabupaten|kota)\s+/i, ""));
      })
    );
  }

  public getWilayahOverview(filters?: {
    provinsi?: string;
    jenis?: "Kabupaten" | "Kota" | "all";
    search?: string;
    status?: "configured" | "unconfigured" | "all";
  }) {
    let list = this.wilayahList;

    if (filters?.provinsi && filters.provinsi !== "all") {
      const pNorm = filters.provinsi.toLowerCase().trim();
      list = list.filter(
        (w) =>
          w.nama_provinsi.toLowerCase() === pNorm ||
          w.kode_provinsi === filters.provinsi
      );
    }

    if (filters?.jenis && filters.jenis !== "all") {
      list = list.filter((w) => w.jenis_wilayah === filters.jenis);
    }

    if (filters?.search && filters.search.trim()) {
      const q = filters.search.toLowerCase().trim();
      list = list.filter(
        (w) =>
          w.kode_kabupaten_kota.toLowerCase().includes(q) ||
          w.nama_kabupaten_kota.toLowerCase().includes(q) ||
          w.nama_provinsi.toLowerCase().includes(q)
      );
    }

    const samsats = this.samsats;
    const samsatsByKode = new Map<string, SamsatMasterItem[]>();
    const samsatsByWilayah = new Map<string, SamsatMasterItem[]>();
    for (const s of samsats) {
      if (s.kode_kabupaten_kota) {
        let bucket = samsatsByKode.get(s.kode_kabupaten_kota);
        if (!bucket) {
          bucket = [];
          samsatsByKode.set(s.kode_kabupaten_kota, bucket);
        }
        bucket.push(s);
      }
      if (s.wilayah) {
        const wKey = s.wilayah.toLowerCase().trim();
        let bucket = samsatsByWilayah.get(wKey);
        if (!bucket) {
          bucket = [];
          samsatsByWilayah.set(wKey, bucket);
        }
        bucket.push(s);
      }
    }

    const mapped = list.map((w) => {
      // Match linked Samsat by official Kemendagri code (backend join or live samsats store)
      const normName = w.nama_kabupaten_kota.toLowerCase().replace(/^(kabupaten|kota)\s+/i, "").trim();
      const byKode = samsatsByKode.get(w.kode_kabupaten_kota) || [];
      const byWil = samsatsByWilayah.get(normName) || [];
      const fromBackend = Array.isArray(w.samsatOffices) ? w.samsatOffices : [];
      const mergedMap = new Map<string, SamsatMasterItem>();
      if (samsats.length > 0) {
        for (const s of byKode) mergedMap.set(s.id, s);
        if (byKode.length === 0) {
          for (const s of byWil) mergedMap.set(s.id, s);
        }
      } else {
        for (const s of fromBackend) mergedMap.set(s.id, s);
      }
      const linkedSamsats = Array.from(mergedMap.values());
      const hasConfiguredSamsat = linkedSamsats.length > 0;
      return {
        ...w,
        kode: w.kode_kabupaten_kota,
        nama: w.nama_kabupaten_kota,
        jenis: w.jenis_wilayah,
        provinsi: w.nama_provinsi,
        samsatOffices: linkedSamsats,
        hasConfiguredSamsat,
        biayaStatus: hasConfiguredSamsat ? ("Terkonfigurasi" as const) : ("Belum Dikonfigurasi" as const),
      };
    });

    if (filters?.status && filters.status !== "all") {
      if (filters.status === "configured") {
        return mapped.filter((item) => item.hasConfiguredSamsat);
      } else if (filters.status === "unconfigured") {
        return mapped.filter((item) => !item.hasConfiguredSamsat);
      }
    }

    return mapped;
  }

  public async linkSamsatToWilayah(samsatId: string, kodeKabupatenKota: string): Promise<boolean> {
    const samsat = this.samsats.find((s) => s.id === samsatId);
    if (!samsat) throw new Error(`Kantor Samsat dengan ID '${samsatId}' tidak ditemukan`);
    const wilayah = this.getWilayahByKode(kodeKabupatenKota);
    if (!wilayah) throw new Error(`Kode wilayah '${kodeKabupatenKota}' tidak valid`);

    if (typeof pricingRepository.updateSamsatOffice === "function") {
      await pricingRepository.updateSamsatOffice(samsatId, {
        kode_kabupaten_kota: wilayah.kode_kabupaten_kota,
        nama_provinsi: wilayah.nama_provinsi,
        is_verified: true,
      });
    }

    samsat.kode_kabupaten_kota = wilayah.kode_kabupaten_kota;
    samsat.nama_provinsi = wilayah.nama_provinsi;
    samsat.is_verified = true;
    syncRuntimeSamsatsCatalog(this.samsats);

    this.notify();
    return true;
  }

  private getDynamicCatalogItems(): SamsatCostItem[] {
    if (this.nationalPricing.size === 0) {
      return MASTER_PRICING_ITEMS.map((item) => ({
        id: item.id,
        code: item.code,
        name: item.name,
        category: item.category,
        vehicleScope: item.vehicleScope || "ALL",
        basePrice: 0,
        isConfigured: false,
        active: item.active !== false,
        isActive: item.active !== false,
      }));
    }

    const ordered: SamsatCostItem[] = [];
    const seenIds = new Set<string>();

    // 1. Pertahankan urutan kanonis MASTER_PRICING_ITEMS terlebih dahulu menggunakan record live dari nationalPricing
    for (const seedItem of MASTER_PRICING_ITEMS) {
      const liveItem = this.nationalPricing.get(seedItem.id);
      if (liveItem) {
        ordered.push({
          ...liveItem,
          code: liveItem.code || seedItem.code,
          vehicleScope: liveItem.vehicleScope || "ALL",
        });
        seenIds.add(seedItem.id);
      }
    }

    // 2. Tambahkan komponen baru dari database secara konsisten (Mutasi Keluar lalu Mutasi Masuk, urut kode & nama)
    const customExtras = Array.from(this.nationalPricing.values())
      .filter((it) => !seenIds.has(it.id))
      .sort((a, b) => {
        if (a.category !== b.category) {
          return a.category === "Mutasi Keluar" ? -1 : 1;
        }
        const codeCmp = String(a.code || "").localeCompare(String(b.code || ""), "id", { numeric: true });
        if (codeCmp !== 0) return codeCmp;
        return String(a.name || "").localeCompare(String(b.name || ""), "id", { sensitivity: "base" });
      });

    return [...ordered, ...customExtras];
  }

  public getPricingItems(): PricingItem[] {
    return this.getDynamicCatalogItems();
  }

  public getPricingItemById(id: string): PricingItem | undefined {
    return this.nationalPricing.get(id) || MASTER_PRICING_ITEMS.find((i) => i.id === id);
  }

  // ─── Samsat Pricing Methods (Canonical National Default + Per-Samsat Override) ─
  public getNationalPricingItems(): SamsatCostItem[] {
    return this.getDynamicCatalogItems();
  }

  public getActiveMasterPricingItems(options?: {
    category?: "Mutasi Masuk" | "Mutasi Keluar";
    vehicleType?: "Mobil" | "Motor";
  }): SamsatCostItem[] {
    return this.getDynamicCatalogItems().filter((item) =>
      isEligibleActiveSamsatComponent(item, {
        category: options?.category,
        vehicleType: options?.vehicleType,
      })
    );
  }

  public getNationalDefaultPrice(pricingItemId: string, vehicleType: "Mobil" | "Motor" = "Mobil"): number {
    const item = this.nationalPricing.get(pricingItemId) || (this.getPricingItemById(pricingItemId) as SamsatCostItem | undefined);
    if (vehicleType === "Motor" && item?.basePriceR2 !== undefined && item?.basePriceR2 !== null) {
      return item.basePriceR2;
    }
    return item?.basePrice ?? 0;
  }

  public resolveEffectiveTariff(
    samsatId: string,
    pricingItemId: string,
    jurisdiction: "ASAL" | "TUJUAN" | "STANDARD" = "STANDARD",
    vehicleType: "Mobil" | "Motor" = "Mobil"
  ): ResolvedTariff {
    const normalizedVehicle: "Mobil" | "Motor" = vehicleType === "Motor" ? "Motor" : "Mobil";
    const resolvedSamsatId = resolveSamsatId(samsatId);
    const masterItem = this.nationalPricing.get(pricingItemId) || (this.getPricingItemById(pricingItemId) as SamsatCostItem | undefined) || null;
    const officeOverrides = resolvedSamsatId ? this.samsatOverrides.get(resolvedSamsatId) : null;
    const ovKey = this.getOverrideKey(pricingItemId, normalizedVehicle);
    let override = officeOverrides
      ? (officeOverrides.get(ovKey) ?? (normalizedVehicle === "Mobil" ? officeOverrides.get(pricingItemId) : null))
      : null;
    if (!override && resolvedSamsatId) {
      const legacyMap = this.samsatPricing.get(resolvedSamsatId);
      const legacyPrice =
        legacyMap?.get(ovKey) ?? (normalizedVehicle === "Mobil" ? legacyMap?.get(pricingItemId) : undefined);
      if (typeof legacyPrice === "number" && Number.isFinite(legacyPrice)) {
        override = { nominal: legacyPrice, isActive: true };
      }
    }
    return resolveTariff({
      masterItem,
      override,
      samsatId: resolvedSamsatId,
      jurisdiction,
      vehicleType: normalizedVehicle,
    });
  }

  public getSamsatPrice(
    samsatId: string,
    pricingItemId: string,
    jurisdiction: "ASAL" | "TUJUAN" | "STANDARD" = "STANDARD",
    vehicleType: "Mobil" | "Motor" = "Mobil"
  ): number | null {
    const resolved = this.resolveEffectiveTariff(samsatId, pricingItemId, jurisdiction, vehicleType);
    return resolved.effectivePrice;
  }

  public getSamsatTariffStatus(
    samsatId: string,
    pricingItemId: string,
    vehicleType: "Mobil" | "Motor" = "Mobil"
  ): "CONFIGURED" | "ZERO_EXPLICIT" | "UNCONFIGURED" {
    const resolved = this.resolveEffectiveTariff(samsatId, pricingItemId, "STANDARD", vehicleType);
    if (resolved.effectivePrice === null) return "UNCONFIGURED";
    if (resolved.isExplicitZero) return "ZERO_EXPLICIT";
    return "CONFIGURED";
  }

  public async setSamsatOverride(
    samsatId: string,
    pricingItemId: string,
    nominal: number,
    vehicleType: "Mobil" | "Motor" = "Mobil"
  ): Promise<boolean> {
    const normalizedVehicle: "Mobil" | "Motor" = vehicleType === "Motor" ? "Motor" : "Mobil";
    const ovKey = this.getOverrideKey(pricingItemId, normalizedVehicle);
    const resolvedSamsatId = resolveSamsatId(samsatId);
    const validNominal = Math.max(0, Math.round(Number(nominal)));

    // Invalidate any stale in-flight operational tariff fetches before updating local + DB state
    ++this.operationalTariffFetchSeq;

    let officeMap = this.samsatOverrides.get(resolvedSamsatId);
    if (!officeMap) {
      officeMap = new Map();
      this.samsatOverrides.set(resolvedSamsatId, officeMap);
    }
    officeMap.set(ovKey, { nominal: validNominal, isActive: true });

    let legacyMap = this.samsatPricing.get(resolvedSamsatId);
    if (!legacyMap) {
      legacyMap = new Map();
      this.samsatPricing.set(resolvedSamsatId, legacyMap);
    }
    legacyMap.set(ovKey, validNominal);
    if (normalizedVehicle === "Mobil") {
      legacyMap.set(pricingItemId, validNominal);
    }

    if (pricingRepository.updateSamsatOperationalTariff) {
      this.isMutatingTariffs = true;
      try {
        await pricingRepository.updateSamsatOperationalTariff(
          resolvedSamsatId,
          pricingItemId,
          validNominal,
          normalizedVehicle
        );
        this.clearErrorIfRepoHealthy();
      } catch (err: any) {
        this.lastError = err?.message || "Gagal menyimpan tarif operasional Samsat.";
        this.isDataStale = true;
        this.notify();
        throw err;
      } finally {
        this.isMutatingTariffs = false;
      }
    }

    this.notify();
    return true;
  }

  private snapshotOfficeTariffState(resolvedSamsatId: string) {
    const ov = this.samsatOverrides.get(resolvedSamsatId);
    const leg = this.samsatPricing.get(resolvedSamsatId);
    return {
      overrides: ov ? new Map(Array.from(ov.entries(), ([k, v]) => [k, { ...v }])) : null,
      legacy: leg ? new Map(leg.entries()) : null,
    };
  }

  private restoreOfficeTariffState(
    resolvedSamsatId: string,
    snapshot: {
      overrides: Map<string, { id?: string; nominal: number; isActive: boolean }> | null;
      legacy: Map<string, number> | null;
    }
  ) {
    if (snapshot.overrides) {
      this.samsatOverrides.set(resolvedSamsatId, snapshot.overrides);
    } else {
      this.samsatOverrides.delete(resolvedSamsatId);
    }
    if (snapshot.legacy) {
      this.samsatPricing.set(resolvedSamsatId, snapshot.legacy);
    } else {
      this.samsatPricing.delete(resolvedSamsatId);
    }
  }

  public async resetSamsatOverride(
    samsatId: string,
    pricingItemId: string,
    vehicleType: "Mobil" | "Motor" = "Mobil"
  ): Promise<boolean> {
    const normalizedVehicle: "Mobil" | "Motor" = vehicleType === "Motor" ? "Motor" : "Mobil";
    const ovKey = this.getOverrideKey(pricingItemId, normalizedVehicle);
    const resolvedSamsatId = resolveSamsatId(samsatId);
    const snapshot = this.snapshotOfficeTariffState(resolvedSamsatId);
    ++this.operationalTariffFetchSeq;

    const officeMap = this.samsatOverrides.get(resolvedSamsatId);
    if (officeMap) {
      officeMap.delete(ovKey);
      if (normalizedVehicle === "Mobil") {
        officeMap.delete(pricingItemId);
      }
    }

    const legacyMap = this.samsatPricing.get(resolvedSamsatId);
    if (legacyMap) {
      legacyMap.delete(ovKey);
      if (normalizedVehicle === "Mobil") {
        legacyMap.delete(pricingItemId);
      }
    }

    if (pricingRepository.deleteSamsatOperationalTariff) {
      this.isMutatingTariffs = true;
      try {
        await pricingRepository.deleteSamsatOperationalTariff({
          samsatId: resolvedSamsatId,
          pricingItemId,
          tipeKendaraan: normalizedVehicle,
        });
        this.clearErrorIfRepoHealthy();
      } catch (err: any) {
        this.restoreOfficeTariffState(resolvedSamsatId, snapshot);
        this.lastError = err?.message || "Gagal mereset tarif operasional Samsat.";
        this.isDataStale = true;
        this.notify();
        throw err;
      } finally {
        this.isMutatingTariffs = false;
      }
    }

    this.notify();
    return true;
  }

  public updateSamsatPrice(
    samsatId: string,
    pricingItemId: string,
    amount: number,
    vehicleType: "Mobil" | "Motor" = "Mobil"
  ): boolean {
    const resolvedSamsatId = resolveSamsatId(samsatId);
    void this.setSamsatOverride(resolvedSamsatId, pricingItemId, amount, vehicleType).catch((err: any) => {
      this.lastError = err?.message || "Gagal menyimpan tarif Samsat.";
      this.isDataStale = true;
      this.notify();
    });
    return true;
  }

  public async updateNationalDefault(pricingItemId: string, updates: Partial<SamsatCostItem>): Promise<boolean> {
    const existing = this.nationalPricing.get(pricingItemId) || (this.getPricingItemById(pricingItemId) as SamsatCostItem | undefined);
    if (!existing) return false;

    const previousItem = { ...existing };
    const masterIdx = MASTER_PRICING_ITEMS.findIndex((it) => it.id === pricingItemId);
    const previousMaster = masterIdx !== -1 ? { ...MASTER_PRICING_ITEMS[masterIdx] } : null;

    const updatedItem = { ...existing, ...updates };
    this.nationalPricing.set(pricingItemId, updatedItem);

    if (masterIdx !== -1) {
      MASTER_PRICING_ITEMS[masterIdx] = { ...MASTER_PRICING_ITEMS[masterIdx], ...updates };
    }

    if (pricingRepository.updateSamsatItem) {
      try {
        await pricingRepository.updateSamsatItem(pricingItemId, updates);
        this.clearErrorIfRepoHealthy();
      } catch (err: any) {
        this.nationalPricing.set(pricingItemId, previousItem);
        if (masterIdx !== -1 && previousMaster) {
          MASTER_PRICING_ITEMS[masterIdx] = previousMaster;
        }
        this.lastError = err?.message || "Gagal menyimpan standar nasional harga Samsat.";
        this.isDataStale = true;
        this.notify();
        throw err;
      }
    }

    this.notify();
    return true;
  }

  /**
   * Batch save overrides for a single Samsat office.
   * If a value is null OR equals the national default price (Decision #2: same as default => follows default),
   * any existing override is removed (reset to default).
   * Otherwise, the override is saved.
   */
  public async saveSamsatRowOverrides(
    samsatId: string,
    componentValues: Record<string, number | null>,
    vehicleType: "Mobil" | "Motor" = "Mobil"
  ): Promise<void> {
    const normalizedVehicle: "Mobil" | "Motor" = vehicleType === "Motor" ? "Motor" : "Mobil";
    const resolvedSamsatId = resolveSamsatId(samsatId);
    if (!resolvedSamsatId) {
      throw new Error(`Kantor Samsat '${samsatId}' tidak valid.`);
    }

    ++this.operationalTariffFetchSeq;

    const tariffsToUpsert: Array<{ pricingItemId: string; nominal: number; tipeKendaraan: "Mobil" | "Motor" }> = [];
    const itemsToDelete: string[] = [];

    const existingOfficeOverrides = this.samsatOverrides.get(resolvedSamsatId);

    for (const [pricingItemId, val] of Object.entries(componentValues)) {
      const masterItem =
        this.nationalPricing.get(pricingItemId) ||
        (this.getPricingItemById(pricingItemId) as SamsatCostItem | undefined);
      const isDefaultConfigured = masterItem?.isConfigured !== false;
      const nationalPrice = this.getNationalDefaultPrice(pricingItemId, normalizedVehicle);

      if (val === null || val === undefined || (isDefaultConfigured && val === nationalPrice)) {
        // Equal to configured default or explicitly reset -> remove override only if an override currently exists
        const ovKey = this.getOverrideKey(pricingItemId, normalizedVehicle);
        const hasExistingOverride = Boolean(
          existingOfficeOverrides?.has(ovKey) ||
            (normalizedVehicle === "Mobil" && existingOfficeOverrides?.has(pricingItemId))
        );
        if (hasExistingOverride) {
          itemsToDelete.push(pricingItemId);
        }
      } else {
        const nominal = Math.max(0, Math.round(Number(val) || 0));
        tariffsToUpsert.push({ pricingItemId, nominal, tipeKendaraan: normalizedVehicle });
      }
    }

    const snapshot = this.snapshotOfficeTariffState(resolvedSamsatId);

    // 1. Process deletions / resets
    for (const itemId of itemsToDelete) {
      await this.resetSamsatOverride(resolvedSamsatId, itemId, normalizedVehicle);
    }

    // 2. Process upserts
    if (tariffsToUpsert.length > 0) {
      if (pricingRepository.updateSamsatOperationalTariffsBatch) {
        // Sync local memory first
        for (const t of tariffsToUpsert) {
          const ovKey = this.getOverrideKey(t.pricingItemId, normalizedVehicle);
          let officeMap = this.samsatOverrides.get(resolvedSamsatId);
          if (!officeMap) {
            officeMap = new Map();
            this.samsatOverrides.set(resolvedSamsatId, officeMap);
          }
          officeMap.set(ovKey, { nominal: t.nominal, isActive: true });

          let legacyMap = this.samsatPricing.get(resolvedSamsatId);
          if (!legacyMap) {
            legacyMap = new Map();
            this.samsatPricing.set(resolvedSamsatId, legacyMap);
          }
          legacyMap.set(ovKey, t.nominal);
          if (normalizedVehicle === "Mobil") {
            legacyMap.set(t.pricingItemId, t.nominal);
          }
        }
        this.isMutatingTariffs = true;
        try {
          await pricingRepository.updateSamsatOperationalTariffsBatch(resolvedSamsatId, tariffsToUpsert, normalizedVehicle);
          this.clearErrorIfRepoHealthy();
        } catch (err: any) {
          this.restoreOfficeTariffState(resolvedSamsatId, snapshot);
          this.lastError = err?.message || "Gagal menyimpan batch tarif operasional Samsat.";
          this.isDataStale = true;
          this.notify();
          throw err;
        } finally {
          this.isMutatingTariffs = false;
        }
      } else {
        for (const t of tariffsToUpsert) {
          await this.setSamsatOverride(resolvedSamsatId, t.pricingItemId, t.nominal, normalizedVehicle);
        }
      }
    }

    this.notify();
  }

  public async saveSamsatDualRowOverrides(
    samsatId: string,
    r4Values: Record<string, number | null>,
    r2Values: Record<string, number | null>
  ): Promise<void> {
    const resolvedSamsatId = resolveSamsatId(samsatId);
    if (!resolvedSamsatId) {
      throw new Error(`Kantor Samsat '${samsatId}' tidak valid.`);
    }
    const snapshot = this.snapshotOfficeTariffState(resolvedSamsatId);
    try {
      if (Object.keys(r4Values).length > 0) {
        await this.saveSamsatRowOverrides(resolvedSamsatId, r4Values, "Mobil");
      }
      if (Object.keys(r2Values).length > 0) {
        await this.saveSamsatRowOverrides(resolvedSamsatId, r2Values, "Motor");
      }
    } catch (err) {
      this.restoreOfficeTariffState(resolvedSamsatId, snapshot);
      await this.refreshSamsatOperationalTariffs({ force: true }).catch(() => undefined);
      this.notify();
      throw err;
    }
  }
  public async resetAllSamsatOverrides(samsatId: string, vehicleType?: "Mobil" | "Motor"): Promise<void> {
    const resolvedSamsatId = resolveSamsatId(samsatId);
    const officeMap = this.samsatOverrides.get(resolvedSamsatId);
    if (!officeMap || officeMap.size === 0) return;

    const entries = Array.from(officeMap.keys())
      .map((ovKey) => this.parseOverrideKey(ovKey))
      .filter((parsed) => !vehicleType || parsed.vehicleType === vehicleType);

    for (const entry of entries) {
      await this.resetSamsatOverride(resolvedSamsatId, entry.pricingItemId, entry.vehicleType);
    }
    this.notify();
  }

  /**
   * Check if a Samsat office has custom pricing that actually differs from the national default.
   * Compares the effective price of active overrides against the national standard price.
   */
  public hasSamsatCustomPricing(samsatId: string, vehicleType?: "Mobil" | "Motor"): boolean {
    const resolvedSamsatId = resolveSamsatId(samsatId);
    if (!resolvedSamsatId) return false;
    const officeMap = this.samsatOverrides.get(resolvedSamsatId);
    if (!officeMap || officeMap.size === 0) return false;

    for (const [ovKey, override] of officeMap.entries()) {
      if (!override.isActive) continue;
      const parsed = this.parseOverrideKey(ovKey);
      if (vehicleType && parsed.vehicleType !== vehicleType) continue;
      const masterItem =
        this.nationalPricing.get(parsed.pricingItemId) ||
        (this.getPricingItemById(parsed.pricingItemId) as SamsatCostItem | undefined);
      if (!masterItem || masterItem.active === false || (masterItem as any).isActive === false) {
        continue;
      }
      const hasExplicitR2 =
        (masterItem as any).activeR2 !== undefined || (masterItem as any).isActiveR2 !== undefined;
      if (
        parsed.vehicleType === "Motor" &&
        hasExplicitR2 &&
        ((masterItem as any).activeR2 === false || (masterItem as any).isActiveR2 === false)
      ) {
        continue;
      }
      const isDefaultConfigured = masterItem.isConfigured !== false;
      const defaultPrice = this.getNationalDefaultPrice(parsed.pricingItemId, parsed.vehicleType);
      if (!isDefaultConfigured || override.nominal !== defaultPrice) {
        return true;
      }
    }
    return false;
  }

  /**
   * Returns set of all Samsat IDs with at least one active override
   * on an active component differing from the configured national default price.
   */
  public getOfficesWithCustomPricing(vehicleType?: "Mobil" | "Motor"): Set<string> {
    const result = new Set<string>();
    for (const [samsatId, officeMap] of this.samsatOverrides.entries()) {
      if (!officeMap || officeMap.size === 0) continue;
      for (const [ovKey, override] of officeMap.entries()) {
        if (!override.isActive) continue;
        const parsed = this.parseOverrideKey(ovKey);
        if (vehicleType && parsed.vehicleType !== vehicleType) continue;
        const masterItem =
          this.nationalPricing.get(parsed.pricingItemId) ||
          (this.getPricingItemById(parsed.pricingItemId) as SamsatCostItem | undefined);
        if (!masterItem || masterItem.active === false || (masterItem as any).isActive === false) {
          continue;
        }
        const hasExplicitR2 =
          (masterItem as any).activeR2 !== undefined || (masterItem as any).isActiveR2 !== undefined;
        if (
          parsed.vehicleType === "Motor" &&
          hasExplicitR2 &&
          ((masterItem as any).activeR2 === false || (masterItem as any).isActiveR2 === false)
        ) {
          continue;
        }
        const isDefaultConfigured = masterItem.isConfigured !== false;
        const defaultPrice = this.getNationalDefaultPrice(parsed.pricingItemId, parsed.vehicleType);
        if (!isDefaultConfigured || override.nominal !== defaultPrice) {
          result.add(samsatId);
          break;
        }
      }
    }
    return result;
  }

  /**
   * Check if a Samsat office has any active overrides differing from standard.
   */
  public hasSamsatOverrides(samsatId: string, vehicleType?: "Mobil" | "Motor"): boolean {
    return this.hasSamsatCustomPricing(samsatId, vehicleType);
  }

  /**
   * Returns set of all Samsat IDs with at least one active override differing from standard.
   */
  public getOfficesWithOverrides(vehicleType?: "Mobil" | "Motor"): Set<string> {
    return this.getOfficesWithCustomPricing(vehicleType);
  }

  /**
   * Returns list of all available official services registered in the system.
   * Derived dynamically from authoritative Biaya Layanan master configuration,
   * preserving canonical business ordering and including any runtime/API additions.
   */
  public getAvailableServices(): string[] {
    const canonicalOrder = [
      "Perpanjangan 1 Tahun",
      "Perpanjangan 5 Tahun",
      "Mutasi Antar Samsat",
      "Mutasi Luar Daerah",
      "Balik Nama",
      "Tarik Berkas",
      "Duplikat STNK",
    ];

    const serviceSet = new Set<string>();

    // 1. Gather services from active Biaya Layanan rows
    if (Array.isArray(this.biayaLayananRows)) {
      for (const row of this.biayaLayananRows) {
        if (row && typeof row.layanan === "string" && row.layanan.trim()) {
          serviceSet.add(row.layanan.trim());
        }
      }
    }

    // 2. Gather services from registered service configs
    if (this.serviceConfigs && this.serviceConfigs.size > 0) {
      for (const cfg of this.serviceConfigs.values()) {
        if (cfg && typeof cfg.serviceName === "string" && cfg.serviceName.trim()) {
          serviceSet.add(cfg.serviceName.trim());
        }
      }
    }

    // 3. Fallback to canonical order if empty
    if (serviceSet.size === 0) {
      return [...canonicalOrder];
    }

    // Preserve canonical order first
    const ordered: string[] = [];
    for (const service of canonicalOrder) {
      if (serviceSet.has(service)) {
        ordered.push(service);
        serviceSet.delete(service);
      }
    }

    // Append any newly added/custom services
    for (const customService of serviceSet) {
      ordered.push(customService);
    }

    return ordered;
  }

  // ─── Biaya Layanan Methods (Service Fee Config per Service + Samsat) ────────
  private normalizeServiceComponents(
    components: unknown,
    serviceId: string,
    fallback?: ServiceComponentConfig[]
  ): ServiceComponentConfig[] {
    const source = Array.isArray(components)
      ? components
      : Array.isArray(fallback)
        ? fallback
        : this.getDefaultComponentsForService(serviceId);
    const normalized = source
      .filter((c: any) => c && typeof c.pricingItemId === "string" && c.pricingItemId.length > 0)
      .map((c: any) => ({
        pricingItemId: c.pricingItemId,
        enabled: Boolean(c.enabled),
        ...(c.enabledR2 !== undefined ? { enabledR2: Boolean(c.enabledR2) } : {}),
        required: Boolean(c.required),
        ...(c.customLabel ? { customLabel: String(c.customLabel) } : {}),
      }));
    if (Array.isArray(components)) {
      return normalized;
    }
    return normalized.length > 0
      ? normalized
      : this.getDefaultComponentsForService(serviceId);
  }

  public getAllServiceConfigsForService(serviceIdOrName: string): ServiceFeeConfig[] {
    const serviceId = resolveServiceId(serviceIdOrName);
    return Array.from(this.serviceConfigs.values()).filter(
      (cfg) => resolveServiceId(cfg.serviceId || cfg.serviceName) === serviceId
    );
  }

  public hasConfiguredServiceFee(serviceIdOrName: string, samsatIdOrWilayah: string): boolean {
    return Boolean(this.getServiceFeeConfig(serviceIdOrName, samsatIdOrWilayah));
  }

  public getServiceStandards(): ServiceStandardPricing[] {
    return Array.from(this.serviceStandards.values());
  }

  public getServiceStandard(serviceIdOrName: string): ServiceStandardPricing {
    const serviceId = resolveServiceId(serviceIdOrName);
    const hit = this.serviceStandards.get(serviceId);
    if (hit) return { ...hit };

    const canonicalNames: Record<string, string> = {
      "perpanjangan-1-tahun": "Perpanjangan 1 Tahun",
      "perpanjangan-5-tahun": "Perpanjangan 5 Tahun",
      "mutasi-antar-samsat": "Mutasi Antar Samsat",
      "mutasi-luar-daerah": "Mutasi Luar Daerah",
      "balik-nama": "Balik Nama",
      "tarik-berkas": "Tarik Berkas",
      "duplikat-stnk": "Duplikat STNK",
      "lainnya": "Lainnya",
    };
    const displayName = canonicalNames[serviceId] || serviceIdOrName || "Perpanjangan 1 Tahun";
    const base = SERVICE_STANDARD_BASELINES[displayName] || SERVICE_CANONICAL_BASELINES[serviceId] || { jasa: 250000, jasaR4: 250000, jasaR2: 200000, kurir: 50000 };
    const jasaR4 = (base as any).jasaR4 ?? base.jasa ?? 250000;
    const jasaR2 = (base as any).jasaR2 ?? Math.round(jasaR4 * 0.5);
    const kurir = base.kurir ?? 50000;
    return {
      serviceId,
      serviceName: displayName,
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

  public getMatchingSamsatIdsByScope(scope?: RegionalBulkScopeFilter | null): Set<string> {
    const out = new Set<string>();
    const validSamsats = this.samsats.filter((s) => s.id !== "-" && s.id !== "__STANDARD__");
    if (!scope || !scope.level || scope.level === "ALL") {
      validSamsats.forEach((s) => out.add(s.id));
      return out;
    }
    const valLower = String(scope.value || "").trim().toLowerCase();
    for (const s of validSamsats) {
      if (scope.level === "PROVINSI") {
        const prov = (s.nama_provinsi || "").trim().toLowerCase();
        const wil = s.kode_kabupaten_kota ? this.wilayahByKodeIndex.get(s.kode_kabupaten_kota) : undefined;
        const kodeProv = (wil?.kode_provinsi || "").trim().toLowerCase();
        if (valLower && (prov === valLower || kodeProv === valLower)) {
          out.add(s.id);
        }
      } else if (scope.level === "KABKOTA") {
        const kCode = (s.kode_kabupaten_kota || "").trim().toLowerCase();
        const kName = (s.nama_kabupaten_kota || "").trim().toLowerCase();
        const wName = (s.wilayah || "").trim().toLowerCase();
        if (valLower && (kCode === valLower || kName === valLower || wName === valLower)) {
          out.add(s.id);
        }
      } else if (scope.level === "SAMSAT") {
        const idList = Array.isArray(scope.samsatIds)
          ? scope.samsatIds.map((x) => x.trim().toLowerCase()).filter(Boolean)
          : [];
        if (idList.length > 0) {
          if (idList.includes(s.id.toLowerCase()) || idList.includes(s.wilayah.toLowerCase())) {
            out.add(s.id);
          }
        } else if (
          valLower &&
          (s.id.toLowerCase() === valLower ||
            s.wilayah.toLowerCase() === valLower ||
            s.name.toLowerCase() === valLower)
        ) {
          out.add(s.id);
        }
      }
    }
    return out;
  }

  public async updateServiceStandard(
    serviceIdOrName: string,
    updates: Partial<ServiceStandardPricing>
  ): Promise<ServiceStandardPricing> {
    const serviceId = resolveServiceId(serviceIdOrName);
    const current = this.getServiceStandard(serviceId);
    const optimistic: ServiceStandardPricing = {
      ...current,
      ...updates,
      serviceId,
    };
    this.serviceStandards.set(serviceId, optimistic);
    this.notify();
    if (pricingRepository.updateServiceStandard) {
      const saved = await pricingRepository.updateServiceStandard(serviceId, optimistic);
      if (saved) {
        this.serviceStandards.set(serviceId, saved);
        this.notify();
        return saved;
      }
    }
    return optimistic;
  }

  public async applyServiceStandard(
    serviceIdOrName: string,
    params: {
      target: "TARIF_JASA" | "BIAYA_OPERASIONAL" | "ALL";
      standard?: Partial<ServiceStandardPricing>;
      regionScope?: RegionalBulkScopeFilter;
      overridePolicy?: "PRESERVE_EXISTING_CUSTOM" | "OVERWRITE_ALL";
    }
  ): Promise<{ updatedCount: number; preservedCount: number; totalCount: number }> {
    const serviceId = resolveServiceId(serviceIdOrName);
    const currentStd = this.getServiceStandard(serviceId);
    const nextStd: ServiceStandardPricing = params.standard
      ? await this.updateServiceStandard(serviceId, params.standard)
      : currentStd;

    let updatedCount = 0;
    let preservedCount = 0;
    let totalCount = 0;

    if (pricingRepository.applyServiceStandard) {
      const apiRes = await pricingRepository.applyServiceStandard(serviceId, {
        target: params.target,
        standard: nextStd,
        regionScope: params.regionScope,
        overridePolicy: params.overridePolicy || "PRESERVE_EXISTING_CUSTOM",
        serviceName: nextStd.serviceName,
      });
      if (apiRes) {
        updatedCount = apiRes.updatedCount ?? 0;
        preservedCount = apiRes.preservedCount ?? 0;
        totalCount = apiRes.totalCount ?? 0;
      }
      if (pricingRepository.initFromApi) {
        this.isInitializingFromApi = true;
        try {
          await pricingRepository.initFromApi();
        } finally {
          this.isInitializingFromApi = false;
        }
      }
      this.syncFromRepository({ skipOperationalFetch: true });
      this.notify();
    }
    return { updatedCount, preservedCount, totalCount };
  }

  public getServiceFeeConfig(serviceIdOrName: string, samsatIdOrWilayah: string): ServiceFeeConfig | undefined {
    const serviceId = resolveServiceId(serviceIdOrName);
    const samsatId = resolveSamsatId(samsatIdOrWilayah);
    const key = `${serviceId}:${samsatId}`;
    let cfg = this.serviceConfigs.get(key);
    if (!cfg) {
      for (const c of this.serviceConfigs.values()) {
        const cSvcId = resolveServiceId(c.serviceId || c.serviceName);
        if (cSvcId === serviceId && resolveSamsatId(c.samsatId || c.wilayah) === samsatId) {
          cfg = c;
          break;
        }
      }
    }
    if (!cfg) return undefined;

    if (!cfg.jasaLengkap) {
      cfg.jasaLengkap = { nominal: cfg.biayaJasa || 0, enabled: true };
    }
    if (!cfg.jasaNembak) {
      cfg.jasaNembak = {
        nominal: cfg.biayaPengurusanKhusus?.nominal ?? 0,
        enabled: cfg.biayaPengurusanKhusus?.enabled ?? false,
      };
    }
    if (cfg.antarJemputEnabled === undefined) {
      cfg.antarJemputEnabled = Boolean((cfg.biayaAntarJemput || 0) > 0);
    }
    if (!cfg.swdkllj) {
      cfg.swdkllj = { nominal: 0, enabled: false };
    }
    if (!cfg.opsenPkb) {
      cfg.opsenPkb = { nominal: 0, enabled: false };
    }
    if (!cfg.biayaLainnya) {
      cfg.biayaLainnya = [];
    }
    if (!Array.isArray(cfg.components)) {
      cfg.components = this.getDefaultComponentsForService(serviceId);
    }
    return cfg;
  }

  public updateServiceFeeConfig(
    serviceIdOrName: string,
    samsatIdOrWilayah: string,
    updates: Partial<ServiceFeeConfig>
  ): boolean {
    const serviceId = resolveServiceId(serviceIdOrName);
    const samsatId = resolveSamsatId(samsatIdOrWilayah);
    const key = `${serviceId}:${samsatId}`;
    const existing = this.getServiceFeeConfig(serviceId, samsatId);
    if (!existing) return false;

    const oldBiayaJasa = existing.biayaJasa;

    if (updates.biayaJasa !== undefined) existing.biayaJasa = updates.biayaJasa;
    if (updates.biayaJasaR4 !== undefined) existing.biayaJasaR4 = updates.biayaJasaR4;
    if (updates.biayaJasaR2 !== undefined) existing.biayaJasaR2 = updates.biayaJasaR2;
    if (updates.jasaR4Enabled !== undefined) existing.jasaR4Enabled = updates.jasaR4Enabled;
    if (updates.jasaR2Enabled !== undefined) existing.jasaR2Enabled = updates.jasaR2Enabled;
    if (updates.biayaKhususR4 !== undefined) existing.biayaKhususR4 = updates.biayaKhususR4;
    if (updates.biayaKhususR2 !== undefined) existing.biayaKhususR2 = updates.biayaKhususR2;
    if (updates.khususR4Enabled !== undefined) existing.khususR4Enabled = updates.khususR4Enabled;
    if (updates.khususR2Enabled !== undefined) existing.khususR2Enabled = updates.khususR2Enabled;

    if (updates.jasaLengkap) existing.jasaLengkap = { ...updates.jasaLengkap };
    if (updates.jasaNembak) {
      existing.jasaNembak = { ...updates.jasaNembak };
      existing.biayaPengurusanKhusus = { ...updates.jasaNembak };
    }
    if (updates.biayaPengurusanKhusus) {
      existing.biayaPengurusanKhusus = { ...updates.biayaPengurusanKhusus };
      existing.jasaNembak = { ...updates.biayaPengurusanKhusus };
    }
    if (updates.antarJemputEnabled !== undefined) existing.antarJemputEnabled = updates.antarJemputEnabled;
    if (updates.biayaAntarJemput !== undefined) existing.biayaAntarJemput = updates.biayaAntarJemput;
    if (updates.antarJemputMode !== undefined) existing.antarJemputMode = updates.antarJemputMode;
    if (updates.swdkllj) {
      existing.swdkllj = { ...updates.swdkllj };
    }
    if (updates.opsenPkb) {
      existing.opsenPkb = { ...updates.opsenPkb };
    }
    if (updates.biayaLainnya) existing.biayaLainnya = updates.biayaLainnya.map((b) => ({ ...b }));
    if (updates.components) existing.components = [...updates.components];
    if (updates.active !== undefined) existing.active = updates.active;

    if (updates.biayaJasa !== undefined) {
      existing.biayaJasa = updates.biayaJasa;
      if (existing.jasaLengkap) existing.jasaLengkap.nominal = updates.biayaJasa;
    } else if (existing.jasaLengkap) {
      existing.biayaJasa = existing.jasaLengkap.nominal;
    }

    // Sync back to biayaLayananRows for UI table
    const row = this.biayaLayananRows.find(
      (r) =>
        resolveServiceId(r.serviceId || r.layanan) === serviceId &&
        (r.samsatId ? resolveSamsatId(String(r.samsatId)) : resolveSamsatId(r.wilayah)) === samsatId
    );
    if (row) {
      if (updates.biayaJasaR4 !== undefined) row.biayaJasaR4 = existing.biayaJasaR4;
      if (updates.biayaJasaR2 !== undefined) row.biayaJasaR2 = existing.biayaJasaR2;
      if (updates.jasaR4Enabled !== undefined) row.jasaR4Enabled = existing.jasaR4Enabled;
      if (updates.jasaR2Enabled !== undefined) row.jasaR2Enabled = existing.jasaR2Enabled;
      if (updates.biayaKhususR4 !== undefined) row.biayaKhususR4 = existing.biayaKhususR4;
      if (updates.biayaKhususR2 !== undefined) row.biayaKhususR2 = existing.biayaKhususR2;
      if (updates.khususR4Enabled !== undefined) row.khususR4Enabled = existing.khususR4Enabled;
      if (updates.khususR2Enabled !== undefined) row.khususR2Enabled = existing.khususR2Enabled;
      if (updates.antarJemputMode !== undefined) row.antarJemputMode = existing.antarJemputMode;
      if (existing.jasaLengkap) {
        row.biayaJasaLengkap = existing.jasaLengkap.nominal;
        row.jasaLengkapEnabled = existing.jasaLengkap.enabled;
        if (row.biayaJasa !== undefined) row.biayaJasa = existing.jasaLengkap.nominal;
      }
      if (existing.jasaNembak) {
        row.biayaJasaNembak = existing.jasaNembak.nominal;
        row.jasaNembakEnabled = existing.jasaNembak.enabled;
        row.biayaPengurusanKhusus = existing.jasaNembak.nominal;
        row.pengurusanKhususEnabled = existing.jasaNembak.enabled;
      }
      row.biayaAntarJemput = existing.biayaAntarJemput;
      row.antarJemputEnabled = existing.antarJemputEnabled;
      if (existing.swdkllj) {
        row.swdkllj = { ...existing.swdkllj };
      }
      if (existing.opsenPkb) {
        row.opsenPkb = { ...existing.opsenPkb };
      }
      if (existing.biayaLainnya) row.biayaLainnya = existing.biayaLainnya.map((b) => ({ ...b }));
    }

    if (!this.serviceConfigs.has(key)) {
      this.serviceConfigs.set(key, existing);
    }

    try {
      auditLog.log({
        userId: "usr-admin",
        userName: "Admin Master",
        userRole: "admin",
        action: "UPDATE",
        module: "Master Data",
        details: `Biaya Layanan ${existing.serviceName} (${existing.wilayah}) diupdate. Jasa: Rp ${existing.biayaJasa.toLocaleString("id-ID")}, Antar Jemput: Rp ${existing.biayaAntarJemput.toLocaleString("id-ID")}`,
        metadata: { serviceId, samsatId, oldBiayaJasa, newBiayaJasa: existing.biayaJasa },
      });
    } catch {
      // safe fallback
    }

    this.notify();
    return true;
  }

  public async addMasterSamsatComponent(payload: {
    name: string;
    code?: string;
    category: "Mutasi Keluar" | "Mutasi Masuk";
    vehicleScope?: "ALL" | "Mobil" | "Motor";
    basePrice?: number;
    basePriceR2?: number | null;
    active?: boolean;
    activeR2?: boolean;
    description?: string;
  }): Promise<SamsatCostItem> {
    const vehicleScope: "ALL" | "Mobil" | "Motor" = payload.vehicleScope ?? "ALL";
    const requestPayload: Omit<SamsatCostItem, "id"> = {
      ...(payload.code ? { code: payload.code.trim().toUpperCase() } : { code: "" }),
      name: payload.name.trim(),
      namaItem: payload.name.trim(),
      category: payload.category,
      kategori: payload.category,
      vehicleScope,
      tipeKendaraan: vehicleScope === "ALL" ? "Mobil & Motor" : vehicleScope,
      basePrice: vehicleScope === "Motor" ? 0 : Math.max(0, Math.round(Number(payload.basePrice) || 0)),
      biayaDasar: vehicleScope === "Motor" ? 0 : Math.max(0, Math.round(Number(payload.basePrice) || 0)),
      basePriceR2:
        vehicleScope === "Mobil"
          ? null
          : Math.max(0, Math.round(Number(payload.basePriceR2 ?? payload.basePrice ?? 0) || 0)),
      biayaDasarR2:
        vehicleScope === "Mobil"
          ? null
          : Math.max(0, Math.round(Number(payload.basePriceR2 ?? payload.basePrice ?? 0) || 0)),
      active: vehicleScope === "Motor" ? false : (payload.active !== false),
      isActive: vehicleScope === "Motor" ? false : (payload.active !== false),
      activeR2: vehicleScope === "Mobil" ? false : (payload.activeR2 !== false),
      isActiveR2: vehicleScope === "Mobil" ? false : (payload.activeR2 !== false),
      isConfigured: true,
      ...(payload.description !== undefined
        ? { description: payload.description.trim(), deskripsi: payload.description.trim() }
        : {}),
    };

    const created = await pricingRepository.addSamsatItem(requestPayload);
    const seedMeta = MASTER_PRICING_ITEMS.find((m) => m.id === created.id);
    const normalizedCreated: SamsatCostItem = {
      ...created,
      code: created.code || requestPayload.code || seedMeta?.code || "",
      vehicleScope: created.vehicleScope || vehicleScope,
    };
    this.nationalPricing.set(normalizedCreated.id, normalizedCreated);
    this.samsatPricing.forEach((map) => {
      map.set(normalizedCreated.id, normalizedCreated.basePrice || 0);
    });
    this.lastError = null;
    this.isDataStale = false;
    this.notify();
    return normalizedCreated;
  }

  public getMasterPricingItems(): PricingItem[] {
    return this.getDynamicCatalogItems();
  }

  public getSamsatComponentsForService(
    serviceIdOrName: string,
    samsatIdOrWilayah: string,
    vehicleType: "Mobil" | "Motor" = "Mobil"
  ): Array<{ id: string; label: string; code: string; nominal: number; enabled: boolean }> {
    const serviceId = resolveServiceId(serviceIdOrName);
    const samsatId = resolveSamsatId(samsatIdOrWilayah);
    const config = this.getServiceFeeConfig(serviceId, samsatId);

    const configComponents = Array.isArray(config?.components) ? config.components : [];
    return MASTER_PRICING_ITEMS.map((item) => {
      const price = this.getSamsatPrice(samsatId, item.id, "STANDARD", vehicleType);
      const foundComp = configComponents.find((c) => c.pricingItemId === item.id);
      const isEnabled = isServiceComponentEnabledForVehicle(foundComp, vehicleType);
      return {
        id: item.id,
        label: item.name,
        code: item.code,
        nominal: price ?? 0,
        enabled: isEnabled,
      };
    });
  }

  public getActiveServiceComponentsForOrder(params: {
    serviceIdOrName: string;
    samsatAsalIdOrName?: string | null;
    samsatTujuanIdOrName?: string | null;
    vehicleType?: string | null;
    mutationTypeFilter?: "Mutasi Keluar" | "Mutasi Masuk" | null;
  }): ResolvedActiveServiceComponent[] {
    const serviceId = resolveServiceId(params.serviceIdOrName || "");
    if (!serviceId || serviceId === "lainnya") return [];

    const samsatAsalId = resolveSamsatId(
      params.samsatAsalIdOrName || systemSettingsStore.getOperationalDefaults().defaultSamsatId
    );
    const rawTujuan = String(params.samsatTujuanIdOrName || "").trim();
    const samsatTujuanId = rawTujuan && rawTujuan !== "-" ? resolveSamsatId(rawTujuan) : "";
    const vehicleType = normalizeVehicleCategory(params.vehicleType);

    const directCfg = this.serviceConfigs.get(`${serviceId}:${samsatAsalId}`);
    const cfg =
      directCfg && Array.isArray(directCfg.components) && directCfg.components.length > 0
        ? directCfg
        : this.getAllServiceConfigsForService(serviceId).find(
            (c) => Array.isArray(c.components) && c.components.length > 0
          ) || directCfg;

    if (!cfg || !Array.isArray(cfg.components) || cfg.components.length === 0) {
      return [];
    }

    const serviceRequiresDestination =
      serviceId === "mutasi-antar-samsat" ||
      serviceId === "mutasi-luar-daerah" ||
      serviceId === "balik-nama";

    const masterItems = this.getNationalPricingItems();
    return resolveActiveServiceComponents({
      serviceRequiresDestination,
      configComponents: cfg.components,
      masterItems,
      samsatAsalId,
      samsatTujuanId,
      vehicleType,
      mutationTypeFilter: params.mutationTypeFilter ?? null,
      allowExplicitZero: true,
      getOverride: (targetSamsatId, pricingItemId, vType) => {
        const officeOverrides = targetSamsatId ? this.samsatOverrides.get(targetSamsatId) : null;
        const ovKey = this.getOverrideKey(pricingItemId, vType);
        const ov = officeOverrides
          ? (officeOverrides.get(ovKey) ?? (vType === "Mobil" ? officeOverrides.get(pricingItemId) : null))
          : null;
        if (ov) return ov;
        const legacyMap = targetSamsatId ? this.samsatPricing.get(targetSamsatId) : null;
        const legacyPrice =
          legacyMap?.get(ovKey) ?? (vType === "Mobil" ? legacyMap?.get(pricingItemId) : undefined);
        return typeof legacyPrice === "number" && Number.isFinite(legacyPrice)
          ? { nominal: legacyPrice, isActive: true }
          : null;
      },
    });
  }

  public toggleComponent(serviceIdOrName: string, samsatIdOrWilayah: string, pricingItemId: string, enabled: boolean): boolean {
    const config = this.getServiceFeeConfig(serviceIdOrName, samsatIdOrWilayah);
    if (!config) return false;
    if (!Array.isArray(config.components)) {
      config.components = this.getDefaultComponentsForService(resolveServiceId(serviceIdOrName));
    }
    const comp = config.components.find((c) => c.pricingItemId === pricingItemId);
    if (comp) {
      comp.enabled = enabled;
    } else {
      config.components.push({ pricingItemId, enabled, required: false });
    }
    this.notify();
    return true;
  }

  public getBiayaLayananRows(): any[] {
    return this.biayaLayananRows.map((r) => ({ ...r }));
  }

  public async updateBiayaLayananRow(id: any, updatedRow: any): Promise<void> {
    const serviceId = updatedRow.serviceId
      ? resolveServiceId(String(updatedRow.serviceId))
      : resolveServiceId(updatedRow.layanan);
    const samsatId = updatedRow.samsatId
      ? resolveSamsatId(String(updatedRow.samsatId))
      : resolveSamsatId(updatedRow.wilayah);

    let idx = this.biayaLayananRows.findIndex(
      (r) => String(r.id) === String(id) || (r.dbId && String(r.dbId) === String(id))
    );
    if (idx === -1 && updatedRow.layanan && (updatedRow.samsatId || updatedRow.wilayah)) {
      idx = this.biayaLayananRows.findIndex(
        (r) =>
          resolveServiceId(r.serviceId || r.layanan) === serviceId &&
          (r.samsatId ? resolveSamsatId(String(r.samsatId)) : resolveSamsatId(r.wilayah)) === samsatId
      );
    }
    if (idx === -1) {
      throw new Error(`Baris biaya layanan '${id}' tidak ditemukan.`);
    }

    const prevRow = {
      ...this.biayaLayananRows[idx],
      biayaLainnya: Array.isArray(this.biayaLayananRows[idx].biayaLainnya)
        ? this.biayaLayananRows[idx].biayaLainnya.map((b: any) => ({ ...b }))
        : [],
    };
    const canonicalKey = `${serviceId}:${samsatId}`;
    const key = updatedRow.dbId || prevRow.dbId || canonicalKey;
    const existing = this.serviceConfigs.get(key) || this.serviceConfigs.get(canonicalKey);
    const prevByKey = this.serviceConfigs.get(key) ? { ...this.serviceConfigs.get(key)! } : undefined;
    const prevByCanonical = this.serviceConfigs.get(canonicalKey)
      ? { ...this.serviceConfigs.get(canonicalKey)! }
      : undefined;

    const rawBiayaJasa = updatedRow.biayaJasa ?? updatedRow.biayaJasaLengkap ?? 0;
    const newBiayaJasa = Number.isFinite(Number(rawBiayaJasa)) ? Number(rawBiayaJasa) : 0;
    const rawAntarJemput =
      updatedRow.biayaAntarJemput !== undefined && updatedRow.biayaAntarJemput !== null
        ? updatedRow.biayaAntarJemput
        : (existing?.biayaAntarJemput ?? 0);
    const newAntarJemput = Number.isFinite(Number(rawAntarJemput)) ? Number(rawAntarJemput) : 0;
    const rawAntarSaja =
      updatedRow.biayaAntarSaja !== undefined && updatedRow.biayaAntarSaja !== null
        ? updatedRow.biayaAntarSaja
        : (existing?.biayaAntarSaja ?? newAntarJemput);
    const newAntarSaja = Number.isFinite(Number(rawAntarSaja)) ? Number(rawAntarSaja) : newAntarJemput;
    const rawJemputSaja =
      updatedRow.biayaJemputSaja !== undefined && updatedRow.biayaJemputSaja !== null
        ? updatedRow.biayaJemputSaja
        : (existing?.biayaJemputSaja ?? newAntarJemput);
    const newJemputSaja = Number.isFinite(Number(rawJemputSaja)) ? Number(rawJemputSaja) : newAntarJemput;
    const std = this.getServiceStandard(serviceId);
    const callerEditedJasaLegacy =
      newBiayaJasa !== (prevRow.biayaJasa ?? prevRow.biayaJasaLengkap ?? 0) ||
      (updatedRow.biayaJasaLengkap !== undefined && updatedRow.biayaJasaLengkap !== prevRow.biayaJasaLengkap);
    const callerLeftR4Untouched =
      updatedRow.biayaJasaR4 === undefined || updatedRow.biayaJasaR4 === prevRow.biayaJasaR4;
    const jasaR4Final =
      callerEditedJasaLegacy && callerLeftR4Untouched
        ? newBiayaJasa
        : Number(updatedRow.biayaJasaR4 ?? existing?.biayaJasaR4 ?? newBiayaJasa);
    const jasaR2Final = Number(updatedRow.biayaJasaR2 ?? existing?.biayaJasaR2 ?? std.biayaJasaR2);
    const explicitTarifStatusChanged =
      (updatedRow.tarifStatus === "Standar" || updatedRow.tarifStatus === "Khusus") &&
      updatedRow.tarifStatus !== prevRow.tarifStatus;
    const nextTarifStatus: "Standar" | "Khusus" = explicitTarifStatusChanged
      ? updatedRow.tarifStatus
      : jasaR4Final !== std.biayaJasaR4 || jasaR2Final !== std.biayaJasaR2 || Boolean(updatedRow.khususR4Enabled || updatedRow.khususR2Enabled)
        ? "Khusus"
        : "Standar";
    const nextOpsStatus: "Standar" | "Khusus" =
      updatedRow.operationalTarifStatus === "Standar" || updatedRow.operationalTarifStatus === "Khusus"
        ? updatedRow.operationalTarifStatus
        : newAntarSaja !== std.biayaAntarSaja || newJemputSaja !== std.biayaJemputSaja || newAntarJemput !== std.biayaAntarJemput
          ? "Khusus"
          : "Standar";

    const extractKhususNominal = (val: any): number | undefined => {
      if (val === undefined || val === null) return undefined;
      if (typeof val === "object") return val.nominal;
      return Number.isFinite(Number(val)) ? Number(val) : undefined;
    };

    const resolvedKhususNom =
      updatedRow.biayaKhususR4 ??
      extractKhususNominal(updatedRow.biayaPengurusanKhusus) ??
      extractKhususNominal(updatedRow.biayaJasaNembak) ??
      existing?.biayaKhususR4 ??
      existing?.biayaPengurusanKhusus?.nominal ??
      existing?.jasaNembak?.nominal ??
      Math.round(newBiayaJasa * 0.6);

    const resolvedKhususEn =
      updatedRow.khususR4Enabled ??
      updatedRow.pengurusanKhususEnabled ??
      updatedRow.jasaNembakEnabled ??
      existing?.khususR4Enabled ??
      existing?.biayaPengurusanKhusus?.enabled ??
      existing?.jasaNembak?.enabled ??
      false;

    const opsenObj = updatedRow.opsenPkb
      ? { ...updatedRow.opsenPkb }
      : updatedRow.swdkllj
        ? { ...updatedRow.swdkllj }
        : existing?.opsenPkb
          ? { ...existing.opsenPkb }
          : existing?.swdkllj
            ? { ...existing.swdkllj }
            : { nominal: 0, enabled: false };

    const mergedComponents = Array.isArray(existing?.components)
      ? existing.components.map((c) => ({ ...c }))
      : this.getDefaultComponentsForService(serviceId);
    if (updatedRow.selectedComponents && typeof updatedRow.selectedComponents === "object") {
      Object.entries(updatedRow.selectedComponents).forEach(([pricingItemId, enabled]) => {
        const found = mergedComponents.find((c) => c.pricingItemId === pricingItemId);
        if (found) {
          found.enabled = Boolean(enabled);
        } else {
          mergedComponents.push({ pricingItemId, enabled: Boolean(enabled), required: false });
        }
      });
    }

    const {
      biayaJasaLengkap: _dropJasaLengkap,
      biaya_jasa: _dropBiayaJasaSnake,
      biaya_antar_jemput: _dropAntarJemputSnake,
      layanan: _dropLayanan,
      service_name: _dropServiceNameSnake,
      namaSamsat: _dropNamaSamsat,
      service_id: _dropServiceIdSnake,
      samsat_id: _dropSamsatIdSnake,
      ...cleanExisting
    } = (existing || {}) as Record<string, any>;

    const updatedConfig: ServiceFeeConfig & { id?: string } = {
      ...cleanExisting,
      id: key,
      serviceId,
      serviceName: updatedRow.layanan || existing?.serviceName || serviceId,
      samsatId,
      wilayah: updatedRow.wilayah || existing?.wilayah || samsatId,
      biayaJasa: newBiayaJasa,
      biayaJasaR4: jasaR4Final,
      biayaJasaR2: updatedRow.biayaJasaR2 ?? existing?.biayaJasaR2,
      jasaR4Enabled: updatedRow.jasaR4Enabled ?? existing?.jasaR4Enabled ?? true,
      jasaR2Enabled: updatedRow.jasaR2Enabled ?? existing?.jasaR2Enabled ?? true,
      biayaKhususR4: resolvedKhususNom,
      biayaKhususR2: updatedRow.biayaKhususR2 ?? existing?.biayaKhususR2,
      khususR4Enabled: resolvedKhususEn,
      khususR2Enabled: updatedRow.khususR2Enabled ?? existing?.khususR2Enabled ?? false,
      jasaLengkap: {
        nominal: updatedRow.biayaJasaLengkap ?? newBiayaJasa,
        enabled: updatedRow.jasaR4Enabled ?? updatedRow.jasaLengkapEnabled ?? existing?.jasaLengkap?.enabled ?? true,
      },
      jasaNembak: {
        nominal: resolvedKhususNom,
        enabled: resolvedKhususEn,
      },
      biayaPengurusanKhusus: {
        nominal: resolvedKhususNom,
        enabled: resolvedKhususEn,
      },
      biayaAntarJemput: newAntarJemput,
      biayaAntarSaja: newAntarSaja,
      biayaJemputSaja: newJemputSaja,
      tarifStatus: nextTarifStatus,
      operationalTarifStatus: nextOpsStatus,
      antarJemputEnabled: updatedRow.antarJemputEnabled ?? existing?.antarJemputEnabled ?? true,
      antarJemputMode: updatedRow.antarJemputMode || existing?.antarJemputMode || "Antar & Jemput",
      components: mergedComponents,
      ...(updatedRow.swdkllj
        ? { swdkllj: { ...updatedRow.swdkllj } }
        : existing?.swdkllj
          ? { swdkllj: { ...existing.swdkllj } }
          : {}),
      opsenPkb: { ...opsenObj },
      biayaLainnya: Array.isArray(updatedRow.biayaLainnya)
        ? updatedRow.biayaLainnya.map((b: any) => ({ ...b }))
        : existing?.biayaLainnya
          ? existing.biayaLainnya.map((b: any) => ({ ...b }))
          : [],
      active: existing?.active ?? true,
    };

    try {
      this.serviceConfigs.set(canonicalKey, updatedConfig);
      this.serviceConfigs.set(key, updatedConfig);

      if (pricingRepository.updateServicePricing) {
        await pricingRepository.updateServicePricing(key, updatedConfig);
      }

      const freshIdx = this.biayaLayananRows.findIndex(
        (r) =>
          String(r.id) === String(id) ||
          String(r.id) === String(key) ||
          (r.dbId && (String(r.dbId) === String(id) || String(r.dbId) === String(key))) ||
          (resolveServiceId(r.serviceId || r.layanan) === serviceId &&
            (r.samsatId ? resolveSamsatId(String(r.samsatId)) : resolveSamsatId(r.wilayah)) === samsatId)
      );
      const commitIdx = freshIdx !== -1 ? freshIdx : idx;
      this.biayaLayananRows[commitIdx] = {
        ...updatedRow,
        id: key,
        dbId: key,
        serviceId,
        samsatId,
        biayaJasa: newBiayaJasa,
        biayaJasaLengkap: updatedRow.biayaJasaLengkap ?? newBiayaJasa,
        biayaAntarJemput: newAntarJemput,
        biayaAntarSaja: newAntarSaja,
        biayaJemputSaja: newJemputSaja,
        tarifStatus: nextTarifStatus,
        operationalTarifStatus: nextOpsStatus,
      };
      this.notify();
    } catch (err) {
      if (prevByCanonical) {
        this.serviceConfigs.set(canonicalKey, prevByCanonical);
      } else {
        this.serviceConfigs.delete(canonicalKey);
      }
      if (prevByKey) {
        this.serviceConfigs.set(key, prevByKey);
      } else if (key !== canonicalKey) {
        this.serviceConfigs.delete(key);
      }
      if (this.biayaLayananRows[idx]) {
        this.biayaLayananRows[idx] = prevRow;
      }
      this.notify();
      throw err;
    }
  }

  public async addBiayaLayananRow(row: any): Promise<any> {
    const serviceId = row.serviceId ? resolveServiceId(String(row.serviceId)) : resolveServiceId(row.layanan);
    const samsatId = row.samsatId ? resolveSamsatId(String(row.samsatId)) : resolveSamsatId(row.wilayah);
    const key = `${serviceId}:${samsatId}`;
    const rawJasa = row.biayaJasa ?? row.biayaJasaLengkap ?? 0;
    const resolvedJasa = Number.isFinite(Number(rawJasa)) ? Number(rawJasa) : 0;
    const rawKurir =
      row.biayaAntarJemput !== undefined && row.biayaAntarJemput !== null ? row.biayaAntarJemput : 0;
    const resolvedKurir = Number.isFinite(Number(rawKurir)) ? Number(rawKurir) : 0;
    const khususNom = row.biayaPengurusanKhusus ?? row.biayaJasaNembak ?? Math.round(resolvedJasa * 0.6);
    const khususEn = row.pengurusanKhususEnabled ?? row.jasaNembakEnabled ?? false;
    const opsenObj = row.opsenPkb ? { ...row.opsenPkb } : (row.swdkllj ? { ...row.swdkllj } : { nominal: 0, enabled: false });
    const swdklljObj = row.swdkllj ? { ...row.swdkllj } : undefined;

    const newConfig: any = {
      id: key,
      serviceId,
      serviceName: row.layanan,
      samsatId,
      wilayah: row.wilayah,
      biayaJasa: resolvedJasa,
      biayaAntarJemput: resolvedKurir,
      antarJemputEnabled: row.antarJemputEnabled ?? true,
      antarJemputMode: row.antarJemputMode || "Antar & Jemput",
      jasaLengkap: {
        nominal: row.biayaJasaLengkap ?? resolvedJasa,
        enabled: row.jasaLengkapEnabled ?? true,
      },
      jasaNembak: {
        nominal: khususNom,
        enabled: khususEn,
      },
      biayaPengurusanKhusus: {
        nominal: khususNom,
        enabled: khususEn,
      },
      components: this.getDefaultComponentsForService(serviceId),
      ...(swdklljObj ? { swdkllj: swdklljObj } : {}),
      opsenPkb: opsenObj,
      biayaLainnya: Array.isArray(row.biayaLainnya) ? row.biayaLainnya.map((b: any) => ({ ...b })) : [],
      active: true,
    };

    if (pricingRepository.createServicePricing) {
      const serverRes = await pricingRepository.createServicePricing(newConfig);
      if (serverRes?.id) {
        newConfig.id = serverRes.id;
      }
    }

    row.id = newConfig.id;
    row.dbId = newConfig.id;
    row.serviceId = serviceId;
    row.samsatId = samsatId;
    row.biayaJasa = resolvedJasa;
    row.biayaAntarJemput = resolvedKurir;
    this.biayaLayananRows.push(row);
    this.serviceConfigs.set(key, newConfig);
    this.notify();
    return newConfig;
  }

  public async applyConfigToAllSamsats(
    serviceIdOrName: string,
    sourceConfig: {
      biayaJasaLengkap: number;
      biayaJasaR4?: number;
      biayaJasaR2?: number;
      jasaR4Enabled?: boolean;
      jasaR2Enabled?: boolean;
      biayaKhususR4?: number;
      biayaKhususR2?: number;
      khususR4Enabled?: boolean;
      khususR2Enabled?: boolean;
      jasaLengkapEnabled: boolean;
      biayaJasaNembak?: number;
      jasaNembakEnabled?: boolean;
      biayaAntarJemput: number;
      biayaAntarSaja?: number;
      biayaJemputSaja?: number;
      tarifStatus?: "Standar" | "Khusus";
      operationalTarifStatus?: "Standar" | "Khusus";
      antarJemputEnabled: boolean;
      antarJemputMode?: "Antar & Jemput" | "Antar Saja" | "Jemput Saja";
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
    },
    scope: ApplyAllScope = {
      applyBiayaLayanan: true,
      applyBiayaTambahan: true,
      applyKomponenSamsat: true,
      applyBiayaLainnya: false,
    },
    overridePolicy: "PRESERVE_EXISTING_CUSTOM" | "OVERWRITE_ALL" = "PRESERVE_EXISTING_CUSTOM"
  ): Promise<{ updatedCount: number; preservedCount: number; totalCount: number }> {
    const serviceId = resolveServiceId(serviceIdOrName);
    const canonicalServiceDisplayNames: Record<string, string> = {
      "perpanjangan-1-tahun": "Perpanjangan 1 Tahun",
      "perpanjangan-5-tahun": "Perpanjangan 5 Tahun",
      "mutasi-antar-samsat": "Mutasi Antar Samsat",
      "mutasi-luar-daerah": "Mutasi Luar Daerah",
      "balik-nama": "Balik Nama",
      "tarik-berkas": "Tarik Berkas",
      "duplikat-stnk": "Duplikat STNK",
      "lainnya": "Lainnya",
    };
    const serviceName =
      this.biayaLayananRows.find((r) => resolveServiceId(r.layanan) === serviceId)?.layanan ||
      canonicalServiceDisplayNames[serviceId] ||
      serviceIdOrName;
    const baseline = SERVICE_CANONICAL_BASELINES[serviceId] || { jasa: 250000, kurir: 50000 };

    // Helper for safe non-destructive merge of biayaLainnya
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
            id: sourceItem.id || `bl-${Date.now()}-${Math.random().toString(36).substring(2, 6)}`,
          });
        }
      });
      return merged;
    };

    const dynStd = this.getServiceStandard(serviceId);
    const matchingSamsatIds = scope.regionScope ? this.getMatchingSamsatIdsByScope(scope.regionScope) : null;

    const isCustomRow = (row: any): boolean => {
      if (!row) return false;
      if (row.tarifStatus === "Khusus" || row.operationalTarifStatus === "Khusus" || row.isCustom === true) return true;
      const jasa = Number(row.biayaJasaR4 ?? row.biayaJasaLengkap ?? row.biayaJasa ?? dynStd.biayaJasaR4);
      const hasCustomR2 =
        row.biayaJasaR2 !== undefined &&
        row.biayaJasaR2 !== null &&
        Number(row.biayaJasaR2) !== dynStd.biayaJasaR2;
      const kurir = Number(row.biayaAntarJemput ?? dynStd.biayaAntarJemput);
      const antarSaja = Number(row.biayaAntarSaja ?? kurir);
      const jemputSaja = Number(row.biayaJemputSaja ?? kurir);
      const hasCustomFees =
        Array.isArray(row.biayaLainnya) &&
        row.biayaLainnya.some((b: any) => b.enabled !== false && b.label && b.label.trim() !== "");
      const isKhususActive =
        row.khususR4Enabled === true ||
        row.khususR2Enabled === true ||
        row.pengurusanKhususEnabled === true ||
        row.jasaNembakEnabled === true;
      return (
        jasa !== dynStd.biayaJasaR4 ||
        hasCustomR2 ||
        kurir !== dynStd.biayaAntarJemput ||
        antarSaja !== dynStd.biayaAntarSaja ||
        jemputSaja !== dynStd.biayaJemputSaja ||
        hasCustomFees ||
        isKhususActive
      );
    };

    let updatedCount = 0;
    let preservedCount = 0;
    let totalCount = 0;

    // Capture snapshots so local cache rolls back cleanly if backend replication fails
    const prevBiayaLayananRows = this.biayaLayananRows.map((r) => ({
      ...r,
      biayaLainnya: Array.isArray(r.biayaLainnya) ? r.biayaLainnya.map((b: any) => ({ ...b })) : [],
    }));
    const prevServiceConfigs = new Map(
      Array.from(this.serviceConfigs.entries()).map(([k, v]) => [
        k,
        {
          ...v,
          components: this.normalizeServiceComponents(
            v.components,
            resolveServiceId(v.serviceId || v.serviceName)
          ).map((c) => ({ ...c })),
          biayaLainnya: Array.isArray(v.biayaLainnya) ? v.biayaLainnya.map((b) => ({ ...b })) : [],
        },
      ])
    );

    const mergeComponentsMap = (
      existingComps: ServiceComponentConfig[] | undefined,
      compR4?: Record<string, boolean>,
      compR2?: Record<string, boolean>
    ): ServiceComponentConfig[] => {
      const nextComps = Array.isArray(existingComps)
        ? existingComps.map((c) => ({ ...c }))
        : this.getDefaultComponentsForService(serviceId);
      const allIds = new Set<string>([
        ...Object.keys(compR4 || {}),
        ...Object.keys(compR2 || {}),
      ]);
      allIds.forEach((pricingItemId) => {
        if (!pricingItemId) return;
        const comp = nextComps.find((c) => c.pricingItemId === pricingItemId);
        const hasR4 = Boolean(compR4 && pricingItemId in compR4);
        const hasR2 = Boolean(compR2 && pricingItemId in compR2);
        if (comp) {
          if (hasR4) comp.enabled = Boolean(compR4![pricingItemId]);
          if (hasR2) comp.enabledR2 = Boolean(compR2![pricingItemId]);
        } else {
          nextComps.push({
            pricingItemId,
            enabled: hasR4 ? Boolean(compR4![pricingItemId]) : false,
            ...(hasR2 ? { enabledR2: Boolean(compR2![pricingItemId]) } : {}),
            required: false,
          });
        }
      });
      return nextComps;
    };

    // Update all matching rows in biayaLayananRows
    this.biayaLayananRows.forEach((row) => {
      if (resolveServiceId(row.layanan) === serviceId) {
        const samsatIdForScope = row.samsatId || resolveSamsatId(row.wilayah);
        if (matchingSamsatIds && !matchingSamsatIds.has(samsatIdForScope)) {
          return;
        }
        totalCount++;
        const hasCustom = isCustomRow(row);

        const isGeneralComponentsOnly =
          scope.applyBiayaLayanan === false &&
          scope.applyBiayaTambahan === false &&
          scope.applyKomponenSamsat === true &&
          Boolean(sourceConfig.components || sourceConfig.componentsR2 || sourceConfig.opsenPkb);

        const applyGeneralOpsen = (target: any) => {
          if (!sourceConfig.opsenPkb) return;
          const nextNom =
            sourceConfig.opsenPkb.nominal !== undefined && Number.isFinite(Number(sourceConfig.opsenPkb.nominal))
              ? Math.max(0, Math.round(Number(sourceConfig.opsenPkb.nominal)))
              : Number(target.opsenPkb?.nominal ?? target.swdkllj?.nominal ?? 0);
          const prevNomR2 = target.opsenPkb?.nominalR2 ?? target.swdkllj?.nominalR2;
          const nextNomR2 =
            sourceConfig.opsenPkb.nominalR2 !== undefined && Number.isFinite(Number(sourceConfig.opsenPkb.nominalR2))
              ? Math.max(0, Math.round(Number(sourceConfig.opsenPkb.nominalR2)))
              : prevNomR2;
          const nextObj = {
            nominal: Number.isFinite(nextNom) ? nextNom : 0,
            ...(nextNomR2 !== undefined && Number.isFinite(Number(nextNomR2))
              ? { nominalR2: Number(nextNomR2) }
              : {}),
            enabled: Boolean(sourceConfig.opsenPkb.enabled),
            ...(sourceConfig.opsenPkb.enabledR2 !== undefined
              ? { enabledR2: Boolean(sourceConfig.opsenPkb.enabledR2) }
              : {}),
            ...(sourceConfig.opsenPkb.isGeneralNominalConfigured !== undefined
              ? { isGeneralNominalConfigured: Boolean(sourceConfig.opsenPkb.isGeneralNominalConfigured) }
              : target.opsenPkb?.isGeneralNominalConfigured !== undefined
                ? { isGeneralNominalConfigured: Boolean(target.opsenPkb.isGeneralNominalConfigured) }
                : {}),
          };
          target.opsenPkb = { ...nextObj };
        };

        if (overridePolicy === "PRESERVE_EXISTING_CUSTOM" && hasCustom) {
          if (scope.applyBiayaLainnya === true && sourceConfig.biayaLainnya) {
            row.biayaLainnya = safeMergeBiayaLainnya(row.biayaLainnya, sourceConfig.biayaLainnya);
          }
          if (isGeneralComponentsOnly) {
            const samsatId = row.samsatId || resolveSamsatId(row.wilayah);
            const key = `${serviceId}:${samsatId}`;
            const existing = this.serviceConfigs.get(key);
            if (existing) {
              if (sourceConfig.components || sourceConfig.componentsR2) {
                existing.components = mergeComponentsMap(
                  existing.components,
                  sourceConfig.components,
                  sourceConfig.componentsR2
                );
              }
              applyGeneralOpsen(existing);
            }
            applyGeneralOpsen(row);
            updatedCount++;
            return;
          }
          preservedCount++;
          return;
        }

        updatedCount++;

        const doJasaR4 = Boolean(scope.applyBiayaLayanan !== false && (scope.applyJasaR4 ?? true));
        const doJasaR2 = Boolean(scope.applyBiayaLayanan !== false && (scope.applyJasaR2 ?? true));
        const doAntarSaja = Boolean(scope.applyBiayaTambahan !== false && (scope.applyAntarSaja ?? true));
        const doJemputSaja = Boolean(scope.applyBiayaTambahan !== false && (scope.applyJemputSaja ?? true));
        const doAntarJemput = Boolean(scope.applyBiayaTambahan !== false && (scope.applyAntarJemput ?? true));

        if (doJasaR4) {
          row.biayaJasa = sourceConfig.biayaJasaR4 ?? sourceConfig.biayaJasaLengkap;
          row.biayaJasaLengkap = sourceConfig.biayaJasaLengkap;
          row.biayaJasaR4 = sourceConfig.biayaJasaR4 ?? sourceConfig.biayaJasaLengkap;
          if (sourceConfig.jasaR4Enabled !== undefined) row.jasaR4Enabled = sourceConfig.jasaR4Enabled;
          if (sourceConfig.biayaKhususR4 !== undefined) row.biayaKhususR4 = sourceConfig.biayaKhususR4;
          if (sourceConfig.khususR4Enabled !== undefined) row.khususR4Enabled = sourceConfig.khususR4Enabled;
          row.jasaLengkapEnabled = sourceConfig.jasaLengkapEnabled;
          row.biayaPengurusanKhusus = sourceConfig.biayaJasaNembak;
          row.biayaJasaNembak = sourceConfig.biayaJasaNembak;
          row.pengurusanKhususEnabled = sourceConfig.jasaNembakEnabled;
          row.jasaNembakEnabled = sourceConfig.jasaNembakEnabled;
        }
        if (doJasaR2) {
          if (sourceConfig.biayaJasaR2 !== undefined) row.biayaJasaR2 = sourceConfig.biayaJasaR2;
          if (sourceConfig.jasaR2Enabled !== undefined) row.jasaR2Enabled = sourceConfig.jasaR2Enabled;
          if (sourceConfig.biayaKhususR2 !== undefined) row.biayaKhususR2 = sourceConfig.biayaKhususR2;
          if (sourceConfig.khususR2Enabled !== undefined) row.khususR2Enabled = sourceConfig.khususR2Enabled;
        }

        if (doAntarSaja) {
          row.biayaAntarSaja = sourceConfig.biayaAntarSaja ?? sourceConfig.biayaAntarJemput;
        }
        if (doJemputSaja) {
          row.biayaJemputSaja = sourceConfig.biayaJemputSaja ?? sourceConfig.biayaAntarJemput;
        }
        if (doAntarJemput) {
          row.biayaAntarJemput = sourceConfig.biayaAntarJemput;
        }
        if (doAntarSaja || doJemputSaja || doAntarJemput) {
          if (sourceConfig.operationalTarifStatus) {
            row.operationalTarifStatus = sourceConfig.operationalTarifStatus;
          }
          row.antarJemputEnabled = sourceConfig.antarJemputEnabled;
          if (sourceConfig.antarJemputMode) {
            row.antarJemputMode = sourceConfig.antarJemputMode;
          }
          if (sourceConfig.nominalSwdkllj !== undefined && sourceConfig.swdklljEnabled !== undefined) {
            row.swdkllj = {
              nominal: sourceConfig.nominalSwdkllj,
              enabled: sourceConfig.swdklljEnabled,
            };
          }
        }

        // Only merge Biaya Lainnya if explicitly selected in scope
        if (scope.applyBiayaLainnya === true && sourceConfig.biayaLainnya) {
          row.biayaLainnya = safeMergeBiayaLainnya(row.biayaLainnya, sourceConfig.biayaLainnya);
        }

        // Update serviceConfigs
        const samsatId = row.samsatId || resolveSamsatId(row.wilayah);
        const key = `${serviceId}:${samsatId}`;
        const existing = this.serviceConfigs.get(key);
        if (existing) {
          if (doJasaR4) {
            existing.biayaJasa = sourceConfig.biayaJasaR4 ?? sourceConfig.biayaJasaLengkap;
            existing.biayaJasaR4 = sourceConfig.biayaJasaR4 ?? sourceConfig.biayaJasaLengkap;
            if (sourceConfig.jasaR4Enabled !== undefined) existing.jasaR4Enabled = sourceConfig.jasaR4Enabled;
            if (sourceConfig.biayaKhususR4 !== undefined) existing.biayaKhususR4 = sourceConfig.biayaKhususR4;
            if (sourceConfig.khususR4Enabled !== undefined) existing.khususR4Enabled = sourceConfig.khususR4Enabled;
            existing.jasaLengkap = {
              nominal: sourceConfig.biayaJasaLengkap,
              enabled: sourceConfig.jasaLengkapEnabled,
            };
            if (
              sourceConfig.biayaJasaNembak !== undefined ||
              sourceConfig.jasaNembakEnabled !== undefined
            ) {
              existing.jasaNembak = {
                nominal: sourceConfig.biayaJasaNembak ?? existing.jasaNembak?.nominal ?? 0,
                enabled: sourceConfig.jasaNembakEnabled ?? existing.jasaNembak?.enabled ?? false,
              };
              existing.biayaPengurusanKhusus = {
                nominal: sourceConfig.biayaJasaNembak ?? existing.biayaPengurusanKhusus?.nominal ?? 0,
                enabled: sourceConfig.jasaNembakEnabled ?? existing.biayaPengurusanKhusus?.enabled ?? false,
              };
            }
          }
          if (doJasaR2) {
            if (sourceConfig.biayaJasaR2 !== undefined) existing.biayaJasaR2 = sourceConfig.biayaJasaR2;
            if (sourceConfig.jasaR2Enabled !== undefined) existing.jasaR2Enabled = sourceConfig.jasaR2Enabled;
            if (sourceConfig.biayaKhususR2 !== undefined) existing.biayaKhususR2 = sourceConfig.biayaKhususR2;
            if (sourceConfig.khususR2Enabled !== undefined) existing.khususR2Enabled = sourceConfig.khususR2Enabled;
          }

          if (doAntarSaja) {
            existing.biayaAntarSaja = sourceConfig.biayaAntarSaja ?? sourceConfig.biayaAntarJemput;
          }
          if (doJemputSaja) {
            existing.biayaJemputSaja = sourceConfig.biayaJemputSaja ?? sourceConfig.biayaAntarJemput;
          }
          if (doAntarJemput) {
            existing.biayaAntarJemput = sourceConfig.biayaAntarJemput;
          }
          if (doAntarSaja || doJemputSaja || doAntarJemput) {
            if (sourceConfig.operationalTarifStatus) {
              existing.operationalTarifStatus = sourceConfig.operationalTarifStatus;
            }
            existing.antarJemputEnabled = sourceConfig.antarJemputEnabled;
            if (sourceConfig.antarJemputMode) {
              existing.antarJemputMode = sourceConfig.antarJemputMode;
            }
            if (sourceConfig.nominalSwdkllj !== undefined && sourceConfig.swdklljEnabled !== undefined) {
              existing.swdkllj = {
                nominal: sourceConfig.nominalSwdkllj,
                enabled: sourceConfig.swdklljEnabled,
              };
            }
          }

          if (scope.applyBiayaLainnya === true && sourceConfig.biayaLainnya) {
            existing.biayaLainnya = safeMergeBiayaLainnya(existing.biayaLainnya, sourceConfig.biayaLainnya);
          }

          if (scope.applyKomponenSamsat !== false && (sourceConfig.components || sourceConfig.componentsR2)) {
            existing.components = mergeComponentsMap(
              existing.components,
              sourceConfig.components,
              sourceConfig.componentsR2
            );
          }
          if (sourceConfig.opsenPkb) {
            const nextNom =
              sourceConfig.opsenPkb.nominal !== undefined && Number.isFinite(Number(sourceConfig.opsenPkb.nominal))
                ? Math.max(0, Math.round(Number(sourceConfig.opsenPkb.nominal)))
                : Number(existing.opsenPkb?.nominal ?? 0);
            const prevNomR2 = existing.opsenPkb?.nominalR2;
            const nextNomR2 =
              sourceConfig.opsenPkb.nominalR2 !== undefined && Number.isFinite(Number(sourceConfig.opsenPkb.nominalR2))
                ? Math.max(0, Math.round(Number(sourceConfig.opsenPkb.nominalR2)))
                : prevNomR2;
            const nextObj = {
              nominal: Number.isFinite(nextNom) ? nextNom : 0,
              ...(nextNomR2 !== undefined && Number.isFinite(Number(nextNomR2))
                ? { nominalR2: Number(nextNomR2) }
                : {}),
              enabled: Boolean(sourceConfig.opsenPkb.enabled),
              ...(sourceConfig.opsenPkb.enabledR2 !== undefined
                ? { enabledR2: Boolean(sourceConfig.opsenPkb.enabledR2) }
                : {}),
              ...(sourceConfig.opsenPkb.isGeneralNominalConfigured !== undefined
                ? { isGeneralNominalConfigured: Boolean(sourceConfig.opsenPkb.isGeneralNominalConfigured) }
                : existing.opsenPkb?.isGeneralNominalConfigured !== undefined
                  ? { isGeneralNominalConfigured: Boolean(existing.opsenPkb.isGeneralNominalConfigured) }
                  : {}),
            };
            existing.opsenPkb = { ...nextObj };
            row.opsenPkb = { ...nextObj };
          }
        }
      }
    });

    // Physical backend persistence via API
    if (pricingRepository.batchReplicateServicePricing) {
      try {
        const apiRes = await pricingRepository.batchReplicateServicePricing({
          serviceId,
          serviceName,
          sourceConfig,
          scope,
          overridePolicy,
        });
        if (apiRes) {
          if (typeof apiRes.updatedCount === "number") updatedCount = apiRes.updatedCount;
          if (typeof apiRes.preservedCount === "number") preservedCount = apiRes.preservedCount;
          if (typeof apiRes.totalCount === "number") totalCount = apiRes.totalCount;
        }
        if (pricingRepository.initFromApi) {
          this.isInitializingFromApi = true;
          try {
            await pricingRepository.initFromApi();
          } finally {
            this.isInitializingFromApi = false;
          }
          this.syncFromRepository({ skipOperationalFetch: true });
        }
        this.clearErrorIfRepoHealthy();
      } catch (err: any) {
        this.biayaLayananRows = prevBiayaLayananRows;
        this.serviceConfigs = prevServiceConfigs;
        this.lastError = err?.message || "Gagal mereplikasi biaya layanan ke server.";
        this.isDataStale = true;
        console.error("[pricingStore] batchReplicateServicePricing API error:", err);
        this.notify();
        throw err;
      }
    } else if (totalCount === 0 && this.samsats.length > 0) {
      // Offline / in-memory fallback: create rows across Samsat catalog when store started empty
      const mergedComps = mergeComponentsMap([], sourceConfig.components, sourceConfig.componentsR2);
      const opsenObj = {
        nominal: sourceConfig.opsenPkb?.nominal ?? 0,
        ...(sourceConfig.opsenPkb?.nominalR2 !== undefined
          ? { nominalR2: Number(sourceConfig.opsenPkb.nominalR2) }
          : {}),
        enabled: sourceConfig.opsenPkb?.enabled ?? true,
        ...(sourceConfig.opsenPkb?.enabledR2 !== undefined
          ? { enabledR2: Boolean(sourceConfig.opsenPkb.enabledR2) }
          : {}),
        ...(sourceConfig.opsenPkb?.isGeneralNominalConfigured !== undefined
          ? { isGeneralNominalConfigured: Boolean(sourceConfig.opsenPkb.isGeneralNominalConfigured) }
          : {}),
      };
      const swdObj = {
        nominal: sourceConfig.nominalSwdkllj ?? 0,
        enabled: sourceConfig.swdklljEnabled ?? true,
      };
      this.samsats.forEach((s) => {
        const key = `${serviceId}:${s.id}`;
        const rowId = `bl-${serviceId}-${s.id}`;
        const newRow = {
          id: rowId,
          dbId: rowId,
          serviceId,
          samsatId: s.id,
          layanan: serviceName,
          wilayah: s.wilayah,
          biayaJasa: sourceConfig.biayaJasaLengkap,
          biayaJasaLengkap: sourceConfig.biayaJasaLengkap,
          jasaLengkapEnabled: sourceConfig.jasaLengkapEnabled,
          biayaJasaR4: sourceConfig.biayaJasaR4 ?? sourceConfig.biayaJasaLengkap,
          biayaJasaR2: sourceConfig.biayaJasaR2,
          jasaR4Enabled: sourceConfig.jasaR4Enabled ?? sourceConfig.jasaLengkapEnabled,
          jasaR2Enabled: sourceConfig.jasaR2Enabled,
          biayaKhususR4: sourceConfig.biayaKhususR4 ?? sourceConfig.biayaJasaNembak,
          biayaKhususR2: sourceConfig.biayaKhususR2,
          khususR4Enabled: sourceConfig.khususR4Enabled ?? sourceConfig.jasaNembakEnabled,
          khususR2Enabled: sourceConfig.khususR2Enabled,
          biayaPengurusanKhusus: sourceConfig.biayaJasaNembak,
          biayaJasaNembak: sourceConfig.biayaJasaNembak,
          pengurusanKhususEnabled: sourceConfig.jasaNembakEnabled,
          jasaNembakEnabled: sourceConfig.jasaNembakEnabled,
          biayaAntarJemput: sourceConfig.biayaAntarJemput,
          antarJemputEnabled: sourceConfig.antarJemputEnabled,
          antarJemputMode: sourceConfig.antarJemputMode || "Antar & Jemput",
          swdkllj: { ...swdObj },
          opsenPkb: { ...opsenObj },
          biayaLainnya: sourceConfig.biayaLainnya ? safeMergeBiayaLainnya([], sourceConfig.biayaLainnya) : [],
        };
        this.biayaLayananRows.push(newRow);
        this.serviceConfigs.set(key, {
          id: rowId,
          serviceId,
          serviceName,
          samsatId: s.id,
          wilayah: s.wilayah,
          biayaJasa: sourceConfig.biayaJasaLengkap,
          biayaJasaR4: sourceConfig.biayaJasaR4 ?? sourceConfig.biayaJasaLengkap,
          biayaJasaR2: sourceConfig.biayaJasaR2,
          jasaR4Enabled: sourceConfig.jasaR4Enabled ?? sourceConfig.jasaLengkapEnabled,
          jasaR2Enabled: sourceConfig.jasaR2Enabled,
          biayaKhususR4: sourceConfig.biayaKhususR4 ?? sourceConfig.biayaJasaNembak,
          biayaKhususR2: sourceConfig.biayaKhususR2,
          khususR4Enabled: sourceConfig.khususR4Enabled ?? sourceConfig.jasaNembakEnabled,
          khususR2Enabled: sourceConfig.khususR2Enabled,
          jasaLengkap: { nominal: sourceConfig.biayaJasaLengkap, enabled: sourceConfig.jasaLengkapEnabled },
          jasaNembak: { nominal: sourceConfig.biayaJasaNembak, enabled: sourceConfig.jasaNembakEnabled },
          biayaPengurusanKhusus: { nominal: sourceConfig.biayaJasaNembak, enabled: sourceConfig.jasaNembakEnabled },
          biayaAntarJemput: sourceConfig.biayaAntarJemput,
          antarJemputEnabled: sourceConfig.antarJemputEnabled,
          antarJemputMode: sourceConfig.antarJemputMode || "Antar & Jemput",
          swdkllj: { ...swdObj },
          opsenPkb: { ...opsenObj },
          biayaLainnya: sourceConfig.biayaLainnya ? safeMergeBiayaLainnya([], sourceConfig.biayaLainnya) : [],
          components: mergedComps.map((c) => ({ ...c })),
          active: true,
        } as any);
        totalCount++;
        updatedCount++;
      });
    }

    try {
      auditLog.log({
        userId: "usr-admin",
        userName: "Admin Master",
        userRole: "admin",
        action: "UPDATE",
        module: "Master Data",
        details: `Konfigurasi biaya layanan ${serviceName} berhasil diterapkan ke seluruh Samsat (${updatedCount} diperbarui, ${preservedCount} tarif khusus dipertahankan).`,
        metadata: { serviceId, sourceConfig, scope, overridePolicy },
      });
    } catch {
      // safe fallback
    }

    this.notify();
    return { updatedCount, preservedCount, totalCount };
  }

  // ─── PURE DETERMINISTIC ORDER COST CALCULATOR ───────────────────────────────
  public calculateOrderCost(params: {
    serviceId?: string;
    serviceName?: string;
    samsatId?: string;
    wilayahSamsat?: string;
    samsatTujuanId?: string;
    wilayahSamsatTujuan?: string;
    metodeLayanan: "Antar Jemput" | "Datang Langsung";
    antarJemputMode?: "Antar & Jemput" | "Antar Saja" | "Jemput Saja";
    vehicleType?: "Mobil" | "Motor";
    tipeJasa?: "Lengkap" | "Nembak";
    pkb?: number;
    opsenPkb?: number;
    swdkllj?: number;
    dendaSwdkllj?: number;
    customComponents?: Record<string, boolean>; // pricingItemId -> enabled override
  }): OrderCostSnapshot {
    const serviceId = resolveServiceId(params.serviceId || params.serviceName);
    const samsatId = resolveSamsatId(params.samsatId || params.wilayahSamsat);
    const samsat = this.getSamsatById(samsatId);

    const config = this.getServiceFeeConfig(serviceId, samsatId);
    if (!config) {
      throw new Error(
        `Konfigurasi Biaya Layanan untuk layanan "${params.serviceName || serviceId}" dan Samsat "${samsat.name}" tidak ditemukan.`
      );
    }

    const breakdown: OrderCostBreakdownItem[] = [];
    const isMotor = params.vehicleType === "Motor" || (params.vehicleType as string) === "R2";
    const vehicleLabel: "Mobil" | "Motor" = isMotor ? "Motor" : "Mobil";

    // 1. Biaya Jasa & Biaya Pengurusan Khusus via Canonical Service Fee Resolver (R2 & R4)
    const dynStandard = this.getServiceStandard(serviceId);
    const resolvedFee = resolveServiceFee({
      serviceName: config.serviceName || params.serviceName || serviceId,
      vehicleType: vehicleLabel,
      samsatName: samsat.name,
      feeConfig: config,
      templateBiayaJasa: 0,
      standardBaselineJasa: isMotor ? dynStandard.biayaJasaR2 : dynStandard.biayaJasaR4,
      isKhusus: params.tipeJasa === "Nembak" || (params as any).tipeJasa === "Khusus",
    });
    const biayaJasa = resolvedFee.isActive ? resolvedFee.effectiveJasa : 0;
    const isKhususFee = resolvedFee.source === "SPECIAL_SERVICE";
    const biayaPengurusanKhusus = isKhususFee ? biayaJasa : 0;
    if (resolvedFee.isActive && biayaJasa > 0) {
      breakdown.push({
        itemId: isKhususFee ? "fee-jasa-nembak" : "fee-jasa",
        code: isKhususFee ? "FEE-PENGURUSAN-KHUSUS" : "FEE-JASA",
        name: `${isKhususFee ? "Biaya Pengurusan Khusus" : "Biaya Jasa"} ${config.serviceName}`,
        amount: biayaJasa,
        category: "Jasa",
        source: "BiayaLayanan",
        isRequired: true,
      });
    }

    // 2. Active Components (from Harga Dasar Samsat using Canonical 2-Stage Resolver, respects R2/R4)
    let totalBiayaSamsat = 0;
    let hasUnconfiguredTariff = false;
    const unconfiguredItems: string[] = [];

    const isServiceMutasi = serviceId.includes("mutasi") || (params.serviceName || "").toLowerCase().includes("mutasi");
    const rawTujuan = params.samsatTujuanId || params.wilayahSamsatTujuan;
    const samsatTujuanId = rawTujuan && rawTujuan !== "-" ? resolveSamsatId(rawTujuan) : "";

    const serviceComponents = Array.isArray(config.components)
      ? config.components
      : this.getDefaultComponentsForService(serviceId);
    serviceComponents.forEach((comp) => {
      const isEnabled =
        params.customComponents && params.customComponents[comp.pricingItemId] !== undefined
          ? params.customComponents[comp.pricingItemId]
          : isServiceComponentEnabledForVehicle(comp, vehicleLabel);

      if (isEnabled) {
        const itemMeta = this.getPricingItemById(comp.pricingItemId);
        const category = itemMeta?.category || "";
        const jurisdiction = getComponentJurisdiction(category, isServiceMutasi);
        const targetOfficeId = jurisdiction === "TUJUAN" ? samsatTujuanId : samsatId;
        const isDestinationPending = jurisdiction === "TUJUAN" && (!samsatTujuanId || samsatTujuanId === "-");

        const resolved = this.resolveEffectiveTariff(
          targetOfficeId || "-",
          comp.pricingItemId,
          jurisdiction,
          vehicleLabel
        );

        if (isDestinationPending || resolved.status === "PENDING_DESTINATION") {
          hasUnconfiguredTariff = true;
          const label = comp.customLabel || itemMeta?.name || comp.pricingItemId;
          unconfiguredItems.push(`${label} (Menunggu Samsat Tujuan)`);

          breakdown.push({
            itemId: comp.pricingItemId,
            code: itemMeta?.code || "SAMSAT-ITEM",
            name: `${label} [Samsat Tujuan]`,
            amount: 0,
            category: "Samsat",
            source: "HargaDasarSamsat",
            isRequired: comp.required,
            status: "UNCONFIGURED",
            isEstimated: true,
          });
        } else if (resolved.effectivePrice === null || resolved.status === "NOT_CONFIGURED" || resolved.status === "CORRUPTED_OVERRIDE" || resolved.status === "DISABLED_ITEM") {
          hasUnconfiguredTariff = true;
          const label = comp.customLabel || itemMeta?.name || comp.pricingItemId;
          unconfiguredItems.push(label);

          breakdown.push({
            itemId: comp.pricingItemId,
            code: itemMeta?.code || "SAMSAT-ITEM",
            name: label,
            amount: 0,
            category: "Samsat",
            source: "HargaDasarSamsat",
            isRequired: comp.required,
            status: "UNCONFIGURED",
            isEstimated: true,
          });
        } else {
          totalBiayaSamsat += resolved.effectivePrice;

          breakdown.push({
            itemId: comp.pricingItemId,
            code: itemMeta?.code || "SAMSAT-ITEM",
            name: comp.customLabel || itemMeta?.name || comp.pricingItemId,
            amount: resolved.effectivePrice,
            category: "Samsat",
            source: "HargaDasarSamsat",
            isRequired: comp.required,
            status: resolved.isExplicitZero ? "ZERO_EXPLICIT" : "CONFIGURED",
            isEstimated: false,
          });
        }
      }
    });

    // 3. Operational Courier: Antar Jemput / Antar Saja / Jemput Saja
    const resolvedOps = resolveOperationalFee({
      metodeLayanan: params.metodeLayanan,
      antarJemputMode: params.antarJemputMode,
      feeConfig: config,
      standardFallback: dynStandard,
    });
    const isAntarJemput = params.metodeLayanan === "Antar Jemput" && resolvedOps.isActive;
    const biayaAntarJemput = isAntarJemput ? resolvedOps.effectiveFee : 0;

    if (isAntarJemput && biayaAntarJemput > 0) {
      breakdown.push({
        itemId: "fee-antar-jemput",
        code: "OPS-ANTARJEMPUT",
        name: `Layanan Kurir (${resolvedOps.mode})`,
        amount: biayaAntarJemput,
        category: "Operasional",
        source: "Operasional",
        isRequired: false,
      });
    }

    // 4-6. Pajak Kendaraan (PKB, OPSEN PKB, SWDKLLJ, Denda) via Unified Estimator Helper
    const nonTemplateTax = buildNonTemplateTaxBreakdown({
      pkbDasar: Number(params.pkb) || 0,
      manualSwdkllj: params.swdkllj !== undefined ? Number(params.swdkllj) : 0,
      dendaSwdkllj: Number(params.dendaSwdkllj) || 0,
      opsenCfg: config.opsenPkb,
      explicitOpsenPkb: params.opsenPkb,
      tipeKendaraan: vehicleLabel,
    });
    const { pkb, opsenPkb, swdkllj, dendaSwdkllj } = nonTemplateTax;
    for (const taxItem of nonTemplateTax.items) {
      breakdown.push({
        itemId: taxItem.itemId,
        code: taxItem.code === "PKB-03" ? "PAJAK-OPSEN-PKB" : taxItem.code,
        name:
          taxItem.itemId === "pajak-opsen-pkb"
            ? "OPSEN PKB"
            : taxItem.itemId === "pajak-denda-swdkllj"
              ? "Denda Pajak/OPSEN PKB"
              : taxItem.name,
        amount: taxItem.amount,
        category: "Pajak",
        source: "Kendaraan",
        isRequired: taxItem.isRequired,
      });
    }

    // 7. Biaya Lainnya (dynamic list, respects enabled AND includesInTotal)
    if (config.biayaLainnya && Array.isArray(config.biayaLainnya)) {
      config.biayaLainnya.forEach((bl) => {
        const nominal = bl.nominal || 0;
        if (bl.enabled !== false && bl.includesInTotal !== false && nominal > 0) {
          breakdown.push({
            itemId: bl.id,
            code: "BIAYA-LAIN",
            name: bl.label || "Biaya Tambahan",
            amount: nominal,
            category: "Operasional",
            source: "BiayaLayanan",
            isRequired: false,
          });
        }
      });
    }

    const calculatedTotal = breakdown.reduce(
      (sum, item) => sum + ((item as any).includesInTotal === false ? 0 : item.amount),
      0
    );

    return {
      serviceId,
      serviceName: config.serviceName,
      samsatId,
      samsatName: samsat.name,
      metodeLayanan: params.metodeLayanan,
      wilayahSamsat: samsat.wilayah,
      biayaJasa,
      biayaPengurusanKhusus,
      biayaSamsat: totalBiayaSamsat + pkb + opsenPkb + swdkllj + dendaSwdkllj,
      biayaAntarJemput,
      pkb,
      swdkllj,
      opsenPkb,
      dendaSwdkllj,
      totalEstimasi: calculatedTotal,
      breakdown,
      completenessStatus: hasUnconfiguredTariff ? "PARTIAL_ESTIMATE" : "COMPLETE",
      hasUnconfiguredTariff,
      unconfiguredItems,
      isCostVerified: !hasUnconfiguredTariff,
      createdAt: new Date().toISOString(),
    };
  }

  // ─── Backward Compatibility Helpers ─────────────────────────────────────────
  public getSamsatItems(): SamsatCostItem[] {
    const defaultSamsat = systemSettingsStore.getOperationalDefaults().defaultSamsatId || "samsat-jakarta-timur";
    return MASTER_PRICING_ITEMS.map((item) => ({
      ...item,
      basePrice: this.getSamsatPrice(defaultSamsat, item.id) ?? 0,
    }));
  }

  public getSamsatItemById(id: string): SamsatCostItem | undefined {
    const item = this.getPricingItemById(id);
    if (!item) return undefined;
    const defaultSamsat = systemSettingsStore.getOperationalDefaults().defaultSamsatId || "samsat-jakarta-timur";
    return {
      ...item,
      basePrice: this.getSamsatPrice(defaultSamsat, item.id) ?? 0,
    };
  }
}

// Global Authoritative Singleton Instance
export const pricingStore = new PricingStore();

// React Hook for Reactive Store Subscription
export function usePricingStore() {
  const [, setTick] = useState(0);

  useEffect(() => {
    return pricingStore.subscribe(() => {
      setTick((t) => t + 1);
    });
  }, []);

  return pricingStore;
}
