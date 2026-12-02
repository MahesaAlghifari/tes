/**
 * Canonical Domain Types for Pricing, Tariffs, and Cost Breakdowns
 * Admin SUN89 — Biro Jasa Management System
 */

import type {
  GeneralCostEstimatedSource,
  GeneralCostVariableKey,
  OrderGeneralCostVariablesSnapshot,
} from "../order/generalCostVariables";

export interface SamsatMasterItem {
  id: string; // e.g. "samsat-jakarta-timur"
  name: string; // e.g. "Samsat Jakarta Timur"
  wilayah: string; // e.g. "Jakarta Timur"
  alamat?: string;
  maps_url?: string;
  kode_kabupaten_kota?: string; // Foreign key referencing WilayahAdministratif.kode_kabupaten_kota
  nama_kabupaten_kota?: string; // Official Kemendagri district/city name e.g. "Kabupaten Bogor", "Kota Administrasi Jakarta Selatan"
  jenis_wilayah?: "Kabupaten" | "Kota"; // Official Kemendagri region type
  nama_provinsi?: string;
  is_verified?: boolean;
  status_aktif?: boolean;
}

export interface WilayahAdministratif {
  kode_kabupaten_kota: string; // Official code e.g. "31.75"
  kode_provinsi: string; // Official province code e.g. "31"
  nama_provinsi: string;
  nama_kabupaten_kota: string;
  jenis_wilayah: "Kabupaten" | "Kota";
  status_aktif: boolean;
  sumber_referensi: string;
  tahun_referensi: number;
  samsatCount?: number;
  hasConfiguredSamsat?: boolean;
  statusKonfigurasi?: "Terkonfigurasi" | "Belum Dikonfigurasi";
  samsatOffices?: SamsatMasterItem[];
}

export interface ProvinceSummaryItem {
  kode_provinsi: string;
  nama_provinsi: string;
  total_kabupaten_kota?: number;
  total_kabupaten?: number;
  total_kota?: number;
  total_samsat?: number;
}

export interface WilayahMetadata {
  total?: number;
  sumber?: string;
  tahun?: number;
}

export interface PricingItem {
  id: string; // Stable ID, e.g. "mutasi-legalisir", "mutasi-cf", "mutasi-cek-blokir"
  code: string; // Business code, e.g. "MK-01"
  name: string; // Display name, e.g. "Legalisir Berkas"
  category: "Mutasi Keluar" | "Mutasi Masuk";
  active: boolean;
  vehicleScope?: "ALL" | "Mobil" | "Motor";
  description?: string;
}

export interface SamsatCostItem extends PricingItem {
  basePrice: number; // Baseline cost from Samsat (Mobil / R4)
  basePriceR2?: number | null; // Optional standalone baseline cost for Motor / R2
  namaItem?: string;
  biayaDasar?: number;
  biayaDasarR2?: number | null;
  kategori?: string;
  tipeKendaraan?: string;
  deskripsi?: string;
  isConfigured?: boolean;
  isActive?: boolean;
  activeR2?: boolean;
  isActiveR2?: boolean;
  createdAt?: string;
  updatedAt?: string;
}

export type TariffResolutionStatus =
  | "CONFIGURED_OVERRIDE"
  | "CONFIGURED_DEFAULT"
  | "NOT_CONFIGURED"
  | "DISABLED_ITEM"
  | "CORRUPTED_OVERRIDE"
  | "PENDING_DESTINATION";

export type TariffResolutionSource = "OVERRIDE" | "DEFAULT" | "NONE";

export interface ResolvedTariff {
  pricingItemId: string;
  namaItem: string;
  category: string;
  tipeKendaraan: string;
  samsatId: string;
  jurisdiction: "ASAL" | "TUJUAN" | "STANDARD";
  effectivePrice: number | null;
  source: TariffResolutionSource;
  status: TariffResolutionStatus;
  isExplicitZero: boolean;
  isMasterActive: boolean;
  overrideId?: string | null;
  nationalDefaultPrice: number | null;
  overridePrice: number | null;
}

export interface ServiceCostItem {
  id: string; // Stable ID e.g. "sci-1" or "biaya-lain-1"
  label?: string; // Display label e.g. "Administrasi Tambahan"
  nominal?: number; // Nominal amount in IDR
  enabled: boolean; // Whether active in estimation
  serviceId?: string; // Optional legacy foreign key
  itemId?: string; // Optional legacy foreign key
  required?: boolean;
  sellingPrice?: number;
  customLabel?: string;
  includesInTotal?: boolean;
}

export interface ServiceComponentConfig {
  pricingItemId: string; // Foreign key referencing PricingItem.id
  enabled: boolean; // Activation status for Mobil (R4) and legacy fallback
  enabledR2?: boolean; // Optional activation status for Motor (R2); falls back to `enabled` when undefined
  required: boolean;
  customLabel?: string;
}

export interface ResolvedActiveServiceComponent {
  id: string;
  code: string;
  name: string;
  category: "Mutasi Keluar" | "Mutasi Masuk" | string;
  nominal: number;
  jurisdiction: "ASAL" | "TUJUAN" | "STANDARD";
  targetSamsatId: string;
  required: boolean;
  source: TariffResolutionSource | "ESTIMATION_TEMPLATE";
  fromTemplateConfig?: boolean;
}

export type TarifStatus = "Standar" | "Khusus";

export type RegionalBulkScopeLevel = "ALL" | "PROVINSI" | "KABKOTA" | "SAMSAT";

export interface RegionalBulkScopeFilter {
  level: RegionalBulkScopeLevel;
  value?: string;
  samsatIds?: string[];
}

export interface ServiceStandardPricing {
  serviceId: string;
  serviceName: string;
  biayaJasaR2: number;
  biayaJasaR4: number;
  jasaR2Enabled: boolean;
  jasaR4Enabled: boolean;
  biayaAntarSaja: number;
  biayaJemputSaja: number;
  biayaAntarJemput: number;
  antarJemputEnabled: boolean;
  updatedAt?: string;
}

export interface ServiceFeeConfig {
  serviceId: string; // e.g. "mutasi-antar-samsat"
  serviceName: string; // e.g. "Mutasi Antar Samsat"
  samsatId: string; // e.g. "samsat-jakarta-timur"
  wilayah: string; // e.g. "Jakarta Timur"
  biayaJasa: number;
  biayaJasaR4?: number;
  biayaJasaR2?: number;
  jasaR4Enabled?: boolean;
  jasaR2Enabled?: boolean;
  biayaKhususR4?: number;
  biayaKhususR2?: number;
  khususR4Enabled?: boolean;
  khususR2Enabled?: boolean;
  totalBiayaJasa?: number; // e.g. 800000 (backward-compatible alias)
  jasaLengkap?: {
    nominal: number;
    enabled: boolean;
  };
  jasaNembak?: {
    nominal: number;
    enabled: boolean;
  };
  biayaPengurusanKhusus?: {
    nominal: number;
    enabled: boolean;
  };
  biayaAntarJemput: number; // e.g. 50000
  biayaAntarSaja?: number;
  biayaJemputSaja?: number;
  antarJemputEnabled?: boolean;
  antarJemputMode?: "Antar & Jemput" | "Antar Saja" | "Jemput Saja";
  tarifStatus?: TarifStatus;
  operationalTarifStatus?: TarifStatus;
  isCustom?: boolean;
  components: ServiceComponentConfig[];
  swdkllj?: {
    nominal: number;
    nominalR2?: number;
    enabled: boolean;
    enabledR2?: boolean;
    isGeneralNominalConfigured?: boolean;
  };
  opsenPkb?: {
    nominal: number;
    nominalR2?: number;
    enabled: boolean;
    enabledR2?: boolean;
    isGeneralNominalConfigured?: boolean;
  };
  biayaLainnya?: ServiceCostItem[];
  active: boolean;
}

export interface ApplyAllScope {
  applyBiayaLayanan?: boolean;
  applyBiayaTambahan?: boolean;
  applyJasaR2?: boolean;
  applyJasaR4?: boolean;
  applyAntarSaja?: boolean;
  applyJemputSaja?: boolean;
  applyAntarJemput?: boolean;
  applyKomponenSamsat?: boolean;
  applyBiayaLainnya?: boolean;
  applyAturanEstimasi?: boolean;
  regionScope?: RegionalBulkScopeFilter;
}

export interface OrderCostBreakdownItem {
  itemId: string;
  variableKey?: GeneralCostVariableKey;
  code?: string;
  name: string;
  amount: number;
  actualCost?: number;
  notes?: string;
  category?: "Samsat" | "Jasa" | "Operasional" | "Pajak";
  source: "HargaDasarSamsat" | "BiayaLayanan" | "Kendaraan" | "Operasional";
  amountSource?: GeneralCostEstimatedSource;
  isRequired?: boolean;
  includesInTotal?: boolean;
  isActive?: boolean;
  showInBreakdown?: boolean;
  nominalSourceMode?: string;
  isActualConfirmed?: boolean;
  status?: "CONFIGURED" | "ZERO_EXPLICIT" | "UNCONFIGURED";
  isEstimated?: boolean;
}

export interface OrderCostSnapshot {
  serviceId: string;
  serviceName: string;
  samsatId: string;
  samsatName: string;
  metodeLayanan: "Antar Jemput" | "Datang Langsung" | "Antar Saja" | "Jemput Saja";
  wilayahSamsat?: string;
  biayaJasa: number;
  totalBiayaJasa?: number;
  biayaPengurusanKhusus?: number;
  biayaSamsat: number;
  biayaAntarJemput: number;
  njkb?: number;
  bbnkb?: number;
  opsenBbnkb?: number;
  pkb: number;
  swdkllj: number;
  opsenPkb?: number;
  penerbitanStnk?: number;
  penerbitanTnkb?: number;
  dendaSwdkllj: number;
  totalEstimasi: number;
  breakdown: OrderCostBreakdownItem[];
  generalCostVariables?: OrderGeneralCostVariablesSnapshot;
  completenessStatus?: "COMPLETE" | "PARTIAL_ESTIMATE";
  hasUnconfiguredTariff?: boolean;
  unconfiguredItems?: string[];
  isCostVerified?: boolean;
  costVerifiedAt?: string;
  costVerifiedBy?: string;
  createdAt: string;
}

export interface ServiceFeeResolutionInput {
  serviceName: string;
  vehicleType: "Mobil" | "Motor";
  samsatName?: string;
  feeConfig?: {
    biayaJasa?: number | null;
    biayaJasaR4?: number | null;
    biayaJasaR2?: number | null;
    jasaR4Enabled?: boolean | null;
    jasaR2Enabled?: boolean | null;
    biayaKhususR4?: number | null;
    biayaKhususR2?: number | null;
    khususR4Enabled?: boolean | null;
    khususR2Enabled?: boolean | null;
    jasaLengkap?: {
      nominal?: number | null;
      enabled?: boolean | null;
    } | null;
    biayaPengurusanKhusus?: {
      nominal?: number | null;
      enabled?: boolean | null;
    } | null;
    biayaJasaNembak?: number | null;
    jasaNembakEnabled?: boolean | null;
    isCustom?: boolean;
    [key: string]: any;
  } | null;
  /** @deprecated Fase 2C — dipensiunkan dari kontrak estimasi; gunakan isKhusus. */
  kondisiBerkas?: string;
  templateBiayaJasa: number;
  standardBaselineJasa?: number;
  pricingStore?: any;
  isKhusus?: boolean;
}

export interface ResolvedServiceFee {
  effectiveJasa: number;
  source: "OVERRIDE" | "TEMPLATE_DEFAULT" | "SPECIAL_SERVICE" | "INACTIVE";
  isActive: boolean;
}

export interface IPricingDataProvider {
  getSamsatItems(): SamsatCostItem[];
  getSamsatItemById(id: string): SamsatCostItem | undefined;
  updateSamsatItem(id: string, updates: Partial<SamsatCostItem>): Promise<boolean> | boolean;
  addSamsatItem(item: Omit<SamsatCostItem, "id"> & { id?: string }): Promise<SamsatCostItem> | SamsatCostItem;
  getServiceConfigs?(): any[];
  getServiceStandards?(): ServiceStandardPricing[];
  updateServiceStandard?(serviceId: string, payload: Partial<ServiceStandardPricing>): Promise<ServiceStandardPricing>;
  applyServiceStandard?(
    serviceId: string,
    payload: {
      target?: "TARIF_JASA" | "BIAYA_OPERASIONAL" | "ALL";
      standard?: Partial<ServiceStandardPricing>;
      regionScope?: RegionalBulkScopeFilter;
      overridePolicy?: "PRESERVE_EXISTING_CUSTOM" | "OVERWRITE_ALL";
      serviceName?: string;
    }
  ): Promise<{ updatedCount: number; preservedCount: number; totalCount: number; targetSamsatIds?: string[] }>;
  getSamsatOffices?(): any[];
  getWilayahList?(): WilayahAdministratif[];
  getProvinces?(): ProvinceSummaryItem[];
  getWilayahMetadata?(): WilayahMetadata | null;
  getWilayahError?(): Error | null;
  updateServicePricing?(id: string, config: any): Promise<boolean> | boolean;
  createServicePricing?(config: any): Promise<any> | any;
  deleteServicePricing?(id: string): Promise<boolean> | boolean;
  createSamsatOffice?(office: any): Promise<any> | any;
  updateSamsatOffice?(id: string, updates: any): Promise<boolean> | boolean;
  updateSamsatItemStatus?(id: string, active: boolean): Promise<SamsatCostItem>;
  applySamsatComponentToAll?(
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
  }>;
  deleteSamsatOffice?(id: string): Promise<boolean> | boolean;
  getSamsatOperationalTariffs?(samsatId?: string, tipeKendaraan?: "Mobil" | "Motor"): Promise<any[]>;
  updateSamsatOperationalTariff?(
    samsatId: string,
    pricingItemId: string,
    nominal: number,
    tipeKendaraan?: "Mobil" | "Motor"
  ): Promise<any>;
  updateSamsatOperationalTariffsBatch?(
    samsatId: string,
    tariffs: Array<{ pricingItemId: string; nominal: number; tipeKendaraan?: "Mobil" | "Motor" }>,
    tipeKendaraan?: "Mobil" | "Motor"
  ): Promise<any[]>;
  deleteSamsatOperationalTariff?(
    idOrParams: string | { samsatId: string; pricingItemId: string; tipeKendaraan?: "Mobil" | "Motor" }
  ): Promise<boolean>;
  batchReplicateServicePricing?(params: any): Promise<any>;
  subscribe(listener: () => void): () => void;
  isLoading?(): boolean;
  getError?(): Error | null;
  hasSynced?(): boolean;
  initFromApi?(): Promise<void>;
}
