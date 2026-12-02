/**
 * Unified Public Pricing & Estimation Estimator
 * Admin SUN89 — Biro Jasa Management System
 *
 * Single backend calculation pipeline shared by:
 * - GET  /api/v1/public/pricing
 * - POST /api/v1/public/orders
 *
 * Mirrors Admin BuatOrder.tsx + Master Estimation Engine (estimation_templates)
 * + Master Biaya Layanan (service_pricing_configs) + Harga Dasar Samsat (samsat_operational_tariffs)
 * without exposing internal margins/komisi to public endpoints.
 */

import { ServiceEntity } from "../repositories/dbServiceRepository";
import { dbWilayahRepository, SamsatOfficeRecord } from "../repositories/dbWilayahRepository";
import { dbPricingRepository, SERVICE_CANONICAL_BASELINES } from "../repositories/dbPricingRepository";
import { dbSamsatTariffRepository } from "../repositories/dbSamsatTariffRepository";
import { dbSystemSettingsRepository } from "../repositories/dbSystemSettingsRepository";
import { estimationService } from "../services/estimationService";
import { resolveCanonicalNjkb } from "../../../src/domain/estimation/estimationEngine";
import {
  applyUnifiedRoundingPolicy,
  buildNonTemplateTaxBreakdown,
  getCanonicalWibTodayString,
  runUnifiedTemplateEstimation,
  syncEstimationTemplateWithServiceFee,
} from "../../../src/domain/estimation/unifiedEstimator";
import {
  EstimationResult,
  EstimationTemplateConfig,
} from "../../../src/domain/estimation/types";
import {
  getStandardJasa,
  resolveActiveServiceComponents,
  resolveOperationalFee,
  resolveServiceFee,
} from "../../../src/domain/pricing/pricingResolver";
import {
  resolveCanonicalEstimationTemplateId,
  resolveCanonicalPricingSlug,
} from "../../../src/domain/pricing/serviceRegistry";
import {
  OrderCostBreakdownItem,
  OrderCostSnapshot,
  ServiceFeeConfig,
} from "../../../src/domain/pricing/types";

export interface PublicPricingItem {
  namaItem: string;
  kategori: string;
  nominal: number;
  kode?: string;
}

export interface PublicBiayaLainnyaItem {
  id: string;
  label: string;
  nominal: number;
}

export interface PublicPricingCalculationInput {
  masterService: ServiceEntity;
  officeAsal?: SamsatOfficeRecord | null;
  officeTujuan?: SamsatOfficeRecord | null;
  metodeLayanan: "Antar Jemput" | "Datang Langsung" | "Antar Saja" | "Jemput Saja";
  tipeKendaraan: "Mobil" | "Motor";
  pkbDasar?: number;
  nominalSwdkllj?: number;
  pkbBerlakuSd?: string;
  njkb?: number;
  freeBbn?: boolean;
}

export interface PublicPricingCalculationResult {
  serviceId: string;
  serviceSlug: string;
  serviceName: string;
  templateId: string | null;
  samsatId: string | null;
  namaSamsat: string | null;
  samsatTujuanId: string | null;
  namaSamsatTujuan: string | null;
  metodeLayanan: "Antar Jemput" | "Datang Langsung" | "Antar Saja" | "Jemput Saja";
  tipeKendaraan: "Mobil" | "Motor";
  antarJemputTersedia: boolean;
  estimasiBiayaJasa: number;
  estimasiBiayaAntarJemput: number;
  estimasiBiayaLainnya: number;
  rincianLayananTambahan: PublicBiayaLainnyaItem[];
  estimasiPkbPokok: number;
  estimasiOpsenPkb?: number;
  estimasiOpsenBbnkb?: number;
  estimasiDendaPkb: number;
  estimasiSwdklljDefault: number;
  estimasiSwdklljTotal: number;
  estimasiDendaSwdkllj: number;
  estimasiBiayaProsesAdmin: number;
  estimasiPnbpCekFisik: number;
  totalBiayaSamsat: number;
  rincianResmi: PublicPricingItem[];
  durasiKeterlambatan: string;
  tahunTunggakan: number;
  bulanTunggakan: number;
  totalEstimasiAwal: number;
  catatan: string;
  estimationResult: EstimationResult | null;
  costSnapshot: OrderCostSnapshot;
  isUnconfigured?: boolean;
  baselineSource?: "DB_STANDARD" | "UNCONFIGURED_FALLBACK";
  policyStatus?: {
    publicPricingPolicy: "APPROVED" | "PENDING_APPROVAL";
    transactionDefaultPolicy: "APPROVED" | "PENDING_APPROVAL";
    pendingPolicies: string[];
  };
}

export function resolveCanonicalServiceSlug(masterService: Pick<ServiceEntity, "id" | "kode_layanan" | "nama_layanan">): string {
  return resolveCanonicalPricingSlug(masterService);
}

export function resolveEstimationTemplateId(
  masterService: Pick<
    ServiceEntity,
    "id" | "kode_layanan" | "nama_layanan" | "estimation_template_r4_id" | "estimation_template_r2_id"
  >,
  vehicleType: "Mobil" | "Motor"
): string | null {
  const dbAssigned =
    vehicleType === "Motor"
      ? masterService.estimation_template_r2_id
      : masterService.estimation_template_r4_id;
  if (dbAssigned && dbAssigned.trim()) {
    return dbAssigned.trim();
  }
  return resolveCanonicalEstimationTemplateId(masterService, vehicleType);
}

export function getTodayWibDate(): string {
  return getCanonicalWibTodayString();
}

/**
 * Fetches ServiceFeeConfig via canonical dbPricingRepository SQL-authoritative reader.
 */
export function lookupServicePricingConfig(
  masterService: Pick<ServiceEntity, "id" | "kode_layanan" | "nama_layanan">,
  serviceSlug: string,
  samsatId?: string | null,
  allowServiceWideFallback: boolean = false
): (Partial<ServiceFeeConfig> & Record<string, any>) | null {
  return dbPricingRepository.findServicePricingConfigForEstimation({
    serviceId: masterService.id,
    serviceName: masterService.nama_layanan,
    serviceSlug,
    samsatId,
    allowServiceWideFallback,
  });
}

function getBaselineForService(masterService: ServiceEntity, vehicleType: "Mobil" | "Motor"): {
  jasa: number;
  kurir: number;
  antarSaja: number;
  jemputSaja: number;
  antarJemputEnabled: boolean;
  baselineSource: "DB_STANDARD" | "UNCONFIGURED_FALLBACK";
} {
  const stored = dbPricingRepository.findStoredServiceStandardByServiceId(
    masterService.kode_layanan || masterService.nama_layanan || masterService.id
  );
  const dynStd = stored.standard;
  if (dynStd) {
    const dynJasa = vehicleType === "Motor" ? dynStd.biayaJasaR2 : dynStd.biayaJasaR4;
    return {
      jasa: Number.isFinite(dynJasa) && dynJasa >= 0 ? dynJasa : getStandardJasa(masterService.nama_layanan, vehicleType),
      kurir: dynStd.biayaAntarJemput,
      antarSaja: dynStd.biayaAntarSaja,
      jemputSaja: dynStd.biayaJemputSaja,
      antarJemputEnabled: dynStd.antarJemputEnabled,
      baselineSource: "DB_STANDARD",
    };
  }
  const resolvedDefaultStd = dbPricingRepository.getServiceStandardByServiceId(
    masterService.kode_layanan || masterService.nama_layanan || masterService.id
  );
  if (resolvedDefaultStd) {
    const dynJasa = vehicleType === "Motor" ? resolvedDefaultStd.biayaJasaR2 : resolvedDefaultStd.biayaJasaR4;
    return {
      jasa: Number.isFinite(dynJasa) && dynJasa >= 0 ? dynJasa : getStandardJasa(masterService.nama_layanan, vehicleType),
      kurir: resolvedDefaultStd.biayaAntarJemput,
      antarSaja: resolvedDefaultStd.biayaAntarSaja,
      jemputSaja: resolvedDefaultStd.biayaJemputSaja,
      antarJemputEnabled: resolvedDefaultStd.antarJemputEnabled,
      baselineSource: "UNCONFIGURED_FALLBACK",
    };
  }
  const canonical =
    SERVICE_CANONICAL_BASELINES[masterService.id] ||
    SERVICE_CANONICAL_BASELINES[masterService.kode_layanan] ||
    SERVICE_CANONICAL_BASELINES[masterService.nama_layanan] ||
    { jasa: 250000, kurir: 50000 };

  const vehicleJasa = getStandardJasa(masterService.nama_layanan, vehicleType);
  return {
    jasa: Number.isFinite(vehicleJasa) && vehicleJasa > 0 ? vehicleJasa : canonical.jasa,
    kurir: canonical.kurir,
    antarSaja: canonical.kurir,
    jemputSaja: canonical.kurir,
    antarJemputEnabled: true,
    baselineSource: "UNCONFIGURED_FALLBACK",
  };
}

function normalizeDateInput(raw?: string): string {
  const str = String(raw || "").trim();
  if (!str) return "";
  if (/^\d{4}-\d{2}-\d{2}$/.test(str)) return str;
  if (/^\d{2}\/\d{2}\/\d{4}$/.test(str)) return str;
  return "";
}

function normalizePositiveInt(val?: number): number {
  const num = Number(val ?? 0);
  if (!Number.isFinite(num) || num <= 0) return 0;
  return Math.round(num);
}

function resolveActiveSamsatComponents(params: {
  masterService: ServiceEntity;
  serviceSlug: string;
  config: (Partial<ServiceFeeConfig> & Record<string, any>) | null;
  samsatAsalId: string;
  samsatTujuanId: string;
  tipeKendaraan: "Mobil" | "Motor";
}): Array<{ id: string; namaItem: string; kategori: string; nominal: number; kode?: string }> {
  const { masterService, serviceSlug, config, samsatAsalId, samsatTujuanId, tipeKendaraan } = params;
  if (!samsatAsalId || !config) return [];

  const serviceRequiresDest =
    Boolean(masterService.memerlukan_samsat_tujuan) ||
    serviceSlug === "mutasi-antar-samsat" ||
    serviceSlug === "mutasi-luar-daerah" ||
    serviceSlug === "balik-nama";

  const masterItems = dbPricingRepository.getAllSamsatItems();
  const asalOverrides = dbSamsatTariffRepository.getBySamsatId(samsatAsalId, true, tipeKendaraan);
  const asalMap = new Map(asalOverrides.map((o) => [o.pricing_item_id, o]));

  const hasValidTujuan = Boolean(samsatTujuanId && samsatTujuanId !== "-");
  const tujuanOverrides = hasValidTujuan
    ? dbSamsatTariffRepository.getBySamsatId(samsatTujuanId, true, tipeKendaraan)
    : [];
  const tujuanMap = new Map(tujuanOverrides.map((o) => [o.pricing_item_id, o]));

  const resolved = resolveActiveServiceComponents({
    serviceRequiresDestination: serviceRequiresDest,
    configComponents: config.components,
    masterItems,
    samsatAsalId,
    samsatTujuanId,
    vehicleType: tipeKendaraan,
    allowExplicitZero: false,
    getOverride: (targetSamsatId, pricingItemId) => {
      if (targetSamsatId === samsatTujuanId) return tujuanMap.get(pricingItemId) || null;
      return asalMap.get(pricingItemId) || null;
    },
  });

  return resolved.map((c) => ({
    id: c.id,
    namaItem: c.name,
    kategori: c.category,
    nominal: c.nominal,
    kode: c.code,
  }));
}

export function calculatePublicOrderPricing(
  input: PublicPricingCalculationInput
): PublicPricingCalculationResult {
  const {
    masterService,
    officeAsal,
    officeTujuan,
    metodeLayanan,
    tipeKendaraan,
  } = input;

  const serviceSlug = resolveCanonicalServiceSlug(masterService);
  const samsatAsalId = officeAsal?.id || "";
  const samsatTujuanId = officeTujuan?.id && officeTujuan.id !== "-" ? officeTujuan.id : "";
  const pricingConfig = lookupServicePricingConfig(masterService, serviceSlug, samsatAsalId || null);
  const templateId = resolveEstimationTemplateId(masterService, tipeKendaraan);
  const rawTemplate = templateId ? estimationService.getTemplateById(templateId) : null;
  const baseline = getBaselineForService(masterService, tipeKendaraan);
  const publicPricingPolicy = dbSystemSettingsRepository.getPolicySetting<{
    roundingPlacementPolicy?: "SINGLE_GRAND_TOTAL_INTO_SAMSAT" | "SEPARATE_SAMSAT_AND_GRAND";
    includeOpsenInPkb?: boolean;
    disableSwdklljWhenOpsenDisabled?: boolean;
    allowUnconfiguredFallback?: boolean;
    allowPartialCourierMethods?: boolean;
  }>("public_pricing_policy");
  const txDefaultPolicy = dbSystemSettingsRepository.getPolicySetting<{
    freeBbnLocked?: boolean;
    defaultProgramSamsat?: string;
  }>("transaction_default_policy");

  const isUnconfigured =
    !pricingConfig &&
    baseline.baselineSource === "UNCONFIGURED_FALLBACK" &&
    publicPricingPolicy.isApproved &&
    publicPricingPolicy.value?.allowUnconfiguredFallback === false;

  const feeRes = resolveServiceFee({
    serviceName: masterService.nama_layanan,
    vehicleType: tipeKendaraan,
    feeConfig: (pricingConfig as ServiceFeeConfig) || undefined,
    templateBiayaJasa: rawTemplate?.biayaJasa ?? baseline.jasa,
    standardBaselineJasa: baseline.jasa,
  });
  const estimasiBiayaJasa = isUnconfigured
    ? 0
    : feeRes.isActive
      ? Math.max(0, Math.round(feeRes.effectiveJasa))
      : 0;

  // 2. Biaya Antar Jemput (supports Antar Saja, Jemput Saja, Antar Jemput via canonical resolver)
  const opResolved = resolveOperationalFee({
    metodeLayanan: String(metodeLayanan),
    antarJemputMode: pricingConfig?.antarJemputMode,
    feeConfig: (pricingConfig as ServiceFeeConfig) || undefined,
    standardFallback: {
      biayaAntarSaja: baseline.antarSaja,
      biayaJemputSaja: baseline.jemputSaja,
      biayaAntarJemput: baseline.kurir,
      antarJemputEnabled: baseline.antarJemputEnabled,
    },
  });
  const antarJemputTersedia = isUnconfigured
    ? false
    : pricingConfig
      ? pricingConfig.antarJemputEnabled !== false
      : baseline.antarJemputEnabled;
  const estimasiBiayaAntarJemput = isUnconfigured ? 0 : opResolved.effectiveFee;

  // 3. Biaya Lainnya (regional custom items enabled & included in total)
  const rincianLayananTambahan: PublicBiayaLainnyaItem[] = [];
  if (Array.isArray(pricingConfig?.biayaLainnya)) {
    for (const item of pricingConfig.biayaLainnya) {
      const nom = Number(item?.nominal ?? 0);
      if (
        item &&
        item.enabled !== false &&
        item.includesInTotal !== false &&
        Number.isFinite(nom) &&
        nom >= 0
      ) {
        rincianLayananTambahan.push({
          id: String(item.id || `lain-${rincianLayananTambahan.length + 1}`),
          label: String(item.label || item.customLabel || "Biaya Tambahan"),
          nominal: Math.round(nom),
        });
      }
    }
  }
  const estimasiBiayaLainnya = rincianLayananTambahan.reduce((sum, it) => sum + it.nominal, 0);

  // 4. Official Estimation Calculation (Template + Overdue Duration + Samsat Operational Components)
  const templateOpsenGen = Array.isArray(rawTemplate?.generalCostComponents)
    ? rawTemplate.generalCostComponents.find((g) => g?.variableKey === "opsenPkb")
    : undefined;
  const legacyOpsenOrSwdkllj =
    pricingConfig?.opsenPkb && (pricingConfig.opsenPkb.isGeneralNominalConfigured || Number(pricingConfig.opsenPkb.nominal ?? 0) > 0 || Number(pricingConfig.opsenPkb.nominalR2 ?? 0) > 0)
      ? pricingConfig.opsenPkb
      : pricingConfig?.swdkllj;
  const opsenCfg =
    legacyOpsenOrSwdkllj ??
    (templateOpsenGen
      ? {
          nominal: templateOpsenGen.defaultValue,
          nominalR2: templateOpsenGen.defaultValue,
          enabled: templateOpsenGen.isActive,
          enabledR2: templateOpsenGen.isActive,
          isGeneralNominalConfigured: true,
        }
      : pricingConfig?.opsenPkb);
  const pkbDasar = normalizePositiveInt(input.pkbDasar);
  const manualSwdkllj = normalizePositiveInt(input.nominalSwdkllj);
  const validDueDate = normalizeDateInput(input.pkbBerlakuSd);
  const todayWib = getTodayWibDate();

  let estimationResult: EstimationResult | null = null;
  let estimasiPkbPokok = 0;
  let estimasiOpsenPkbSeparated = 0;
  let estimasiOpsenBbnkbSeparated = 0;
  let estimasiDendaPkb = 0;
  let estimasiSwdklljDefault = 0;
  let estimasiSwdklljTotal = 0;
  let estimasiDendaSwdkllj = 0;
  let estimasiBiayaProsesAdmin = 0;
  let durasiKeterlambatan = "Tepat Waktu";
  let tahunTunggakan = 0;
  let bulanTunggakan = 0;
  const rincianResmi: PublicPricingItem[] = [];
  const hiddenOfficialItems: PublicPricingItem[] = [];

  const effectiveIncludeOpsenInPkb =
    publicPricingPolicy.isApproved &&
    typeof publicPricingPolicy.value?.includeOpsenInPkb === "boolean"
      ? publicPricingPolicy.value.includeOpsenInPkb
      : false;
  const effectiveDisableSwdklljWhenOpsenDisabled =
    publicPricingPolicy.isApproved &&
    typeof publicPricingPolicy.value?.disableSwdklljWhenOpsenDisabled === "boolean"
      ? publicPricingPolicy.value.disableSwdklljWhenOpsenDisabled
      : true;

  if (rawTemplate) {
    const syncedTemplate = syncEstimationTemplateWithServiceFee({
      template: rawTemplate,
      resolvedBiayaJasa: estimasiBiayaJasa,
      isJasaActive: feeRes.isActive,
      isKhusus: feeRes.source === "SPECIAL_SERVICE",
      tipeKendaraan,
      opsenPkbCfg: opsenCfg,
      disableSwdklljWhenOpsenDisabled: effectiveDisableSwdklljWhenOpsenDisabled,
    });
    estimasiSwdklljDefault = Math.max(0, Math.round(syncedTemplate.swdklljPokok || 0));

    const manualValues: Record<string, number> = {};
    if (manualSwdkllj > 0 && (!effectiveDisableSwdklljWhenOpsenDisabled || opsenCfg?.enabled !== false)) {
      manualValues["swdkllj-pajak-baru"] = manualSwdkllj;
      manualValues["swdkllj-baru"] = manualSwdkllj;
      manualValues["swdkllj-masuk"] = manualSwdkllj;
    }

    const resolvedNjkbInput =
      typeof input.njkb === "number" && Number.isFinite(input.njkb) && input.njkb > 0
        ? Math.round(input.njkb)
        : 0;

    const targetOfficeForRegion = officeTujuan || officeAsal;
    const derivedKodeProvinsi =
      (targetOfficeForRegion as any)?.kode_provinsi ||
      (targetOfficeForRegion?.kode_kabupaten_kota
        ? String(targetOfficeForRegion.kode_kabupaten_kota).split(".")[0]
        : null);
    const approvedRegionalRule = dbSystemSettingsRepository.resolveApprovedRegionalRule({
      kodeProvinsi: derivedKodeProvinsi,
      namaProvinsi: targetOfficeForRegion?.nama_provinsi || null,
      samsatId: targetOfficeForRegion?.id || null,
      vehicleType: tipeKendaraan,
      serviceSlug,
    });

    const effectiveProgramSamsat =
      txDefaultPolicy.isApproved && txDefaultPolicy.value?.defaultProgramSamsat
        ? (txDefaultPolicy.value.defaultProgramSamsat as any)
        : "NORMAL";
    const regionalDefaultFreeBbn =
      approvedRegionalRule?.isBbn2ExemptDefault !== null &&
      approvedRegionalRule?.isBbn2ExemptDefault !== undefined
        ? approvedRegionalRule.isBbn2ExemptDefault
        : true;
    const effectiveFreeBbn =
      txDefaultPolicy.isApproved && txDefaultPolicy.value?.freeBbnLocked === true
        ? true
        : input.freeBbn !== undefined
          ? input.freeBbn
          : regionalDefaultFreeBbn;

    const unifiedRun = runUnifiedTemplateEstimation({
      input: {
        pkbDasar,
        tanggalJatuhTempo: validDueDate || todayWib,
        tanggalEstimasi: todayWib,
        programSamsat: effectiveProgramSamsat,
        manualValues,
        wilayahAsal: officeAsal?.wilayah,
        wilayahTujuan: officeTujuan?.wilayah,
        provinsiAsal: officeAsal?.nama_provinsi,
        provinsiTujuan: officeTujuan?.nama_provinsi,
        approvedRegionalRule,
        njkb: resolvedNjkbInput > 0 ? resolvedNjkbInput : undefined,
        freeBbn: effectiveFreeBbn,
      },
      syncedTemplate,
    });
    estimationResult = unifiedRun.result;

    durasiKeterlambatan = estimationResult.durasiKeterlambatan || "Tepat Waktu";
    tahunTunggakan = estimationResult.tahunTunggakan || 0;
    bulanTunggakan = estimationResult.bulanTunggakan || 0;
    const pkbPokokAmt = Math.max(0, Math.round(unifiedRun.pkbOnly || 0));
    const opsenAmt = Math.max(0, Math.round(unifiedRun.opsenOnly || 0));
    const opsenBbnkbAmt = Math.max(0, Math.round(unifiedRun.opsenBbnkbOnly || 0));
    if (effectiveIncludeOpsenInPkb) {
      estimasiPkbPokok = pkbPokokAmt + opsenAmt;
      estimasiOpsenPkbSeparated = 0;
    } else {
      estimasiOpsenPkbSeparated = opsenAmt;
      estimasiPkbPokok = pkbPokokAmt;
    }
    estimasiOpsenBbnkbSeparated = opsenBbnkbAmt;
    estimasiDendaPkb = Math.max(0, Math.round(estimationResult.totalDendaPkb || 0));
    estimasiSwdklljTotal = Math.max(0, Math.round(estimationResult.totalSwdkllj || 0));
    estimasiDendaSwdkllj = Math.max(0, Math.round(estimationResult.totalDendaSwdkllj || 0));

    for (const item of estimationResult.items) {
      if (!item.includesInTotal) continue;
      if (item.category === "JASA" || item.category === "ACC_ID") continue;
      const roundedAmount = Math.max(0, Math.round(item.amount || 0));
      if (roundedAmount <= 0) continue;

      if (
        item.category === "ADMIN" ||
        item.category === "PROSES" ||
        item.category === "BBN" ||
        item.category === "INSIDENTAL"
      ) {
        estimasiBiayaProsesAdmin += roundedAmount;
      }

      const publicItem: PublicPricingItem = {
        namaItem: item.name,
        kategori: item.category,
        nominal: roundedAmount,
        kode: item.code,
      };
      if (unifiedRun.showInBreakdownById.get(item.id) === false) {
        hiddenOfficialItems.push(publicItem);
        continue;
      }

      rincianResmi.push(publicItem);
    }
  } else {
    // Services without estimation template (Tarik Berkas, Duplikat STNK, Lainnya)
    const nonTemplateTax = buildNonTemplateTaxBreakdown({
      pkbDasar,
      manualSwdkllj,
      opsenCfg,
      tipeKendaraan,
    });
    if (effectiveIncludeOpsenInPkb) {
      estimasiPkbPokok = nonTemplateTax.pkb + nonTemplateTax.opsenPkb;
      estimasiOpsenPkbSeparated = 0;
    } else {
      estimasiPkbPokok = nonTemplateTax.pkb;
      estimasiOpsenPkbSeparated = nonTemplateTax.opsenPkb;
    }
    estimasiSwdklljTotal = nonTemplateTax.swdkllj;
    for (const taxItem of nonTemplateTax.items) {
      rincianResmi.push({
        namaItem: taxItem.name,
        kategori: taxItem.engineCategory,
        nominal: taxItem.amount,
        kode: taxItem.code === "PKB-03" ? "PKB-03" : undefined,
      });
    }
  }

  // Merge active per-Samsat operational tariffs from service_pricing_configs.components
  const activeSamsatComponents = resolveActiveSamsatComponents({
    masterService,
    serviceSlug,
    config: pricingConfig,
    samsatAsalId,
    samsatTujuanId,
    tipeKendaraan,
  });

  const existingNames = new Set(
    [...rincianResmi, ...hiddenOfficialItems].map((r) => r.namaItem.toLowerCase())
  );
  for (const comp of activeSamsatComponents) {
    if (existingNames.has(comp.namaItem.toLowerCase())) continue;
    estimasiBiayaProsesAdmin += comp.nominal;
    rincianResmi.push({
      namaItem: comp.namaItem,
      kategori: comp.kategori,
      nominal: comp.nominal,
      kode: comp.kode,
    });
  }

  const rawBiayaSamsat =
    estimasiPkbPokok +
    estimasiOpsenPkbSeparated +
    estimasiOpsenBbnkbSeparated +
    estimasiDendaPkb +
    estimasiSwdklljTotal +
    estimasiDendaSwdkllj +
    estimasiBiayaProsesAdmin;

  const rawTotal =
    estimasiBiayaJasa +
    estimasiBiayaAntarJemput +
    estimasiBiayaLainnya +
    rawBiayaSamsat;

  const roundingPolicy =
    publicPricingPolicy.isApproved && publicPricingPolicy.value?.roundingPlacementPolicy
      ? publicPricingPolicy.value.roundingPlacementPolicy
      : "SINGLE_GRAND_TOTAL_INTO_SAMSAT";
  const roundingRes = applyUnifiedRoundingPolicy({
    rawSamsatTotal: rawBiayaSamsat,
    rawGrandTotal: rawTotal,
    kelipatanPembulatan: rawTemplate?.kelipatanPembulatan,
    policy: roundingPolicy,
  });
  const roundingDelta = roundingRes.roundingDelta;
  const totalBiayaSamsat = roundingRes.samsatTotal;
  const totalEstimasiAwal = estimasiBiayaJasa + estimasiBiayaAntarJemput + estimasiBiayaLainnya + totalBiayaSamsat;

  // Build snapshot matching Admin OrderCostSnapshot shape
  const breakdown: OrderCostBreakdownItem[] = [];
  if (estimasiBiayaJasa > 0) {
    breakdown.push({
      itemId: "biaya-jasa",
      name: `Biaya Jasa ${masterService.nama_layanan} (${tipeKendaraan === "Motor" ? "R2" : "R4"})`,
      amount: estimasiBiayaJasa,
      category: "Jasa",
      source: "BiayaLayanan",
      isRequired: true,
      status: "CONFIGURED",
    });
  }
  if (estimasiBiayaAntarJemput > 0) {
    breakdown.push({
      itemId: "biaya-antar-jemput",
      name: "Biaya Kurir Antar Jemput Berkas",
      amount: estimasiBiayaAntarJemput,
      category: "Operasional",
      source: "Operasional",
      isRequired: true,
      status: "CONFIGURED",
    });
  }
  for (const extra of rincianLayananTambahan) {
    breakdown.push({
      itemId: extra.id,
      name: extra.label,
      amount: extra.nominal,
      category: "Operasional",
      source: "BiayaLayanan",
      isRequired: false,
      status: extra.nominal === 0 ? "ZERO_EXPLICIT" : "CONFIGURED",
    });
  }
  const pushOfficialBreakdownItem = (official: PublicPricingItem, showInBreakdown: boolean) => {
    const isTaxCat =
      official.kategori === "PKB" ||
      official.kategori === "DENDA_PKB" ||
      official.kategori === "SWDKLLJ" ||
      official.kategori === "DENDA_SWDKLLJ";
    breakdown.push({
      itemId: (official.kode || official.namaItem).toLowerCase().replace(/[^a-z0-9]+/g, "-"),
      code: official.kode,
      name: official.namaItem,
      amount: official.nominal,
      category: isTaxCat ? "Pajak" : "Samsat",
      source: isTaxCat ? "Kendaraan" : "HargaDasarSamsat",
      isRequired: true,
      includesInTotal: true,
      showInBreakdown,
      status: "CONFIGURED",
      isEstimated: pkbDasar === 0,
    });
  };
  for (const official of rincianResmi) {
    pushOfficialBreakdownItem(official, true);
  }
  for (const hiddenOfficial of hiddenOfficialItems) {
    pushOfficialBreakdownItem(hiddenOfficial, false);
  }
  if (roundingDelta > 0) {
    breakdown.push({
      itemId: "pembulatan-estimasi",
      code: "RND-01",
      name: "Pembulatan Estimasi",
      amount: roundingDelta,
      category: "Samsat",
      source: "HargaDasarSamsat",
      isRequired: true,
      includesInTotal: true,
      showInBreakdown: false,
      status: "CONFIGURED",
      isEstimated: pkbDasar === 0,
    });
  }

  const costSnapshot: OrderCostSnapshot = {
    serviceId: masterService.id,
    serviceName: masterService.nama_layanan,
    samsatId: samsatAsalId,
    samsatName: officeAsal?.name || samsatAsalId,
    metodeLayanan,
    wilayahSamsat: officeAsal?.wilayah,
    biayaJasa: estimasiBiayaJasa,
    totalBiayaJasa: estimasiBiayaJasa + estimasiBiayaLainnya,
    biayaSamsat: totalBiayaSamsat,
    biayaAntarJemput: estimasiBiayaAntarJemput,
    ...(typeof input.njkb === "number" && Number.isFinite(input.njkb) && input.njkb > 0
      ? { njkb: Math.round(input.njkb) }
      : {}),
    pkb: estimasiPkbPokok + estimasiDendaPkb,
    ...(effectiveIncludeOpsenInPkb ? {} : { opsenPkb: estimasiOpsenPkbSeparated }),
    opsenBbnkb: estimasiOpsenBbnkbSeparated,
    swdkllj: estimasiSwdklljTotal,
    dendaSwdkllj: estimasiDendaSwdkllj,
    totalEstimasi: totalEstimasiAwal,
    breakdown,
    completenessStatus: isUnconfigured || pkbDasar === 0 ? "PARTIAL_ESTIMATE" : "COMPLETE",
    ...(isUnconfigured
      ? {
          hasUnconfiguredTariff: true,
          unconfiguredItems: [masterService.nama_layanan],
        }
      : {}),
    createdAt: new Date().toISOString(),
  };

  const catatan = isUnconfigured
    ? "UNCONFIGURED_TARIFF: Tarif standar layanan ini belum dikonfigurasi pada database biaya layanan."
    : pkbDasar > 0
      ? "Estimasi sudah menghitung PKB, SWDKLLJ, denda keterlambatan (jika ada), biaya proses Samsat, serta jasa SUN 89. Final tagihan mengikuti notice pajak fisik Samsat."
      : "Estimasi mencakup biaya jasa, kurir, SWDKLLJ/proses Samsat sesuai template aktif. Masukkan PKB dan tanggal jatuh tempo pajak untuk simulasi total beserta denda.";

  return {
    serviceId: masterService.id,
    serviceSlug,
    serviceName: masterService.nama_layanan,
    templateId,
    samsatId: samsatAsalId || null,
    namaSamsat: officeAsal?.name || null,
    samsatTujuanId: samsatTujuanId || null,
    namaSamsatTujuan: officeTujuan?.name || null,
    metodeLayanan,
    tipeKendaraan,
    antarJemputTersedia,
    estimasiBiayaJasa,
    estimasiBiayaAntarJemput,
    estimasiBiayaLainnya,
    rincianLayananTambahan,
    estimasiPkbPokok,
    ...(effectiveIncludeOpsenInPkb ? {} : { estimasiOpsenPkb: estimasiOpsenPkbSeparated }),
    estimasiOpsenBbnkb: estimasiOpsenBbnkbSeparated,
    estimasiDendaPkb,
    estimasiSwdklljDefault,
    estimasiSwdklljTotal,
    estimasiDendaSwdkllj,
    estimasiBiayaProsesAdmin,
    estimasiPnbpCekFisik: estimasiBiayaProsesAdmin,
    totalBiayaSamsat,
    rincianResmi,
    durasiKeterlambatan,
    tahunTunggakan,
    bulanTunggakan,
    totalEstimasiAwal,
    catatan,
    estimationResult,
    costSnapshot,
    isUnconfigured,
    baselineSource: baseline.baselineSource,
    policyStatus: {
      publicPricingPolicy: publicPricingPolicy.approvalStatus,
      transactionDefaultPolicy: txDefaultPolicy.approvalStatus,
      pendingPolicies: [
        ...(publicPricingPolicy.isApproved ? [] : ["public_pricing_policy"]),
        ...(txDefaultPolicy.isApproved ? [] : ["transaction_default_policy"]),
      ],
    },
  };
}

export function buildPublicPricingCatalog(
  activeServices: ServiceEntity[],
  tipeKendaraan: "Mobil" | "Motor" = "Mobil"
): Array<{
  serviceId: string;
  serviceName: string;
  kategori: string;
  estimasiBiayaJasa: number;
  estimasiBiayaAntarJemput: number;
  estimasiSwdklljDefault: number;
  estimasiBiayaProsesAdmin: number;
  totalEstimasiAwal: number;
}> {
  return activeServices.map((s) => {
    const calc = calculatePublicOrderPricing({
      masterService: s,
      metodeLayanan: "Antar Jemput",
      tipeKendaraan,
    });
    return {
      serviceId: s.id,
      serviceName: s.nama_layanan,
      kategori: s.kategori,
      estimasiBiayaJasa: calc.estimasiBiayaJasa,
      estimasiBiayaAntarJemput: calc.estimasiBiayaAntarJemput,
      estimasiSwdklljDefault: calc.estimasiSwdklljDefault,
      estimasiBiayaProsesAdmin: calc.estimasiBiayaProsesAdmin,
      totalEstimasiAwal: calc.totalEstimasiAwal,
    };
  });
}
