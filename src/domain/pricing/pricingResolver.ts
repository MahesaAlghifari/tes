/**
 * Canonical Pricing Resolver (National Default + Per-Samsat Override)
 * Admin SUN89 — Biro Jasa Management System
 *
 * Implements strict 2-stage hierarchy:
 * 1. Master Catalog Gate:
 *    - Master deactivation (is_active = 0) -> DISABLED_ITEM (overrides local override)
 * 2. Tariff Gate:
 *    - Valid active override -> CONFIGURED_OVERRIDE
 *    - Inactive override or absent -> falls back to National Default
 *    - Corrupted override (negative, NaN, non-integer) -> CORRUPTED_OVERRIDE (Fail-Closed)
 *    - Valid default -> CONFIGURED_DEFAULT
 *    - Unconfigured -> NOT_CONFIGURED
 *    - Destination unselected -> PENDING_DESTINATION
 */

import {
  SamsatCostItem,
  ResolvedTariff,
  ServiceFeeConfig,
  ServiceFeeResolutionInput,
  ResolvedServiceFee,
  ServiceComponentConfig,
  ResolvedActiveServiceComponent,
} from "./types";
import {
  SERVICE_STANDARD_BASELINES as CANONICAL_STANDARD_BASELINES,
  getCanonicalStandardJasa,
} from "./serviceRegistry";

export interface ResolveTariffOptions {
  masterItem?: SamsatCostItem | null;
  override?: {
    id?: string | null;
    nominal?: number | null;
    is_active?: number | boolean | null;
    isActive?: boolean | null;
  } | null;
  samsatId: string;
  jurisdiction?: "ASAL" | "TUJUAN" | "STANDARD";
  isDestinationPending?: boolean;
  vehicleType?: "Mobil" | "Motor";
}

export function resolveTariff({
  masterItem,
  override,
  samsatId,
  jurisdiction = "STANDARD",
  isDestinationPending = false,
  vehicleType = "Mobil",
}: ResolveTariffOptions): ResolvedTariff {
  const pricingItemId = masterItem?.id || "";
  const namaItem = masterItem?.name || masterItem?.namaItem || "";
  const category = masterItem?.category || masterItem?.kategori || "";
  const tipeKendaraan: "Mobil" | "Motor" =
    vehicleType === "Motor" ? "Motor" : "Mobil";

  const r4Price =
    masterItem?.basePrice !== undefined && masterItem.basePrice !== null
      ? Number(masterItem.basePrice)
      : (masterItem?.biayaDasar !== undefined && masterItem.biayaDasar !== null ? Number(masterItem.biayaDasar) : null);
  const explicitR2Price =
    masterItem?.basePriceR2 !== undefined && masterItem.basePriceR2 !== null
      ? Number(masterItem.basePriceR2)
      : (masterItem?.biayaDasarR2 !== undefined && masterItem.biayaDasarR2 !== null ? Number(masterItem.biayaDasarR2) : null);
  const nationalDefaultPrice =
    tipeKendaraan === "Motor" && explicitR2Price !== null
      ? explicitR2Price
      : r4Price;

  const overridePrice =
    override?.nominal !== undefined && override.nominal !== null
      ? Number(override.nominal)
      : null;

  const isMasterActiveR4 = masterItem ? (masterItem.active !== false && masterItem.isActive !== false) : false;
  const hasExplicitR2Active = masterItem ? (masterItem.activeR2 !== undefined || masterItem.isActiveR2 !== undefined) : false;
  const isMasterActiveResolved =
    masterItem && tipeKendaraan === "Motor" && hasExplicitR2Active
      ? masterItem.activeR2 !== false && masterItem.isActiveR2 !== false
      : isMasterActiveR4;

  // 1. Destination pending check
  const destinationPending =
    isDestinationPending ||
    (jurisdiction === "TUJUAN" && (!samsatId || samsatId === "" || samsatId === "-"));

  if (destinationPending) {
    return {
      pricingItemId,
      namaItem,
      category,
      tipeKendaraan,
      samsatId: samsatId || "-",
      jurisdiction,
      effectivePrice: null,
      source: "NONE",
      status: "PENDING_DESTINATION",
      isExplicitZero: false,
      isMasterActive: isMasterActiveResolved,
      overrideId: null,
      nationalDefaultPrice,
      overridePrice: null,
    };
  }

  // 2. Master Catalog Gate
  if (!masterItem) {
    return {
      pricingItemId,
      namaItem,
      category,
      tipeKendaraan,
      samsatId,
      jurisdiction,
      effectivePrice: null,
      source: "NONE",
      status: "NOT_CONFIGURED",
      isExplicitZero: false,
      isMasterActive: false,
      overrideId: null,
      nationalDefaultPrice: null,
      overridePrice: null,
    };
  }

  const isMasterActive = isMasterActiveResolved;
  if (!isMasterActive) {
    // Master deactivation strictly overrides any local override
    return {
      pricingItemId,
      namaItem,
      category,
      tipeKendaraan,
      samsatId,
      jurisdiction,
      effectivePrice: null,
      source: "NONE",
      status: "DISABLED_ITEM",
      isExplicitZero: false,
      isMasterActive: false,
      overrideId: override?.id ?? null,
      nationalDefaultPrice,
      overridePrice,
    };
  }

  // 3. Override Validation & Tariff Gate
  const hasOverride = override !== null && override !== undefined && override.nominal !== null && override.nominal !== undefined;

  if (hasOverride) {
    const nominalNum = Number(override.nominal);
    const isCorrupted = !Number.isFinite(nominalNum) || nominalNum < 0 || !Number.isInteger(nominalNum);

    if (isCorrupted) {
      // Fail-closed on corrupted override
      return {
        pricingItemId,
        namaItem,
        category,
        tipeKendaraan,
        samsatId,
        jurisdiction,
        effectivePrice: null,
        source: "NONE",
        status: "CORRUPTED_OVERRIDE",
        isExplicitZero: false,
        isMasterActive: true,
        overrideId: override.id ?? null,
        nationalDefaultPrice,
        overridePrice: null,
      };
    }

    const rawActive = override.is_active !== undefined ? override.is_active : override.isActive;
    const isOverrideActive =
      rawActive === 1 ||
      rawActive === true ||
      (rawActive === undefined && true);

    if (isOverrideActive) {
      return {
        pricingItemId,
        namaItem,
        category,
        tipeKendaraan,
        samsatId,
        jurisdiction,
        effectivePrice: nominalNum,
        source: "OVERRIDE",
        status: "CONFIGURED_OVERRIDE",
        isExplicitZero: nominalNum === 0,
        isMasterActive: true,
        overrideId: override.id ?? null,
        nationalDefaultPrice,
        overridePrice: nominalNum,
      };
    }
    // If override is_active === 0, it is deactivated, so fallback to National Default below!
  }

  // 4. National Default Gate
  const isDefaultConfigured =
    masterItem.isConfigured !== false &&
    nationalDefaultPrice !== null &&
    Number.isFinite(nationalDefaultPrice) &&
    nationalDefaultPrice >= 0;

  if (isDefaultConfigured) {
    return {
      pricingItemId,
      namaItem,
      category,
      tipeKendaraan,
      samsatId,
      jurisdiction,
      effectivePrice: nationalDefaultPrice,
      source: "DEFAULT",
      status: "CONFIGURED_DEFAULT",
      isExplicitZero: nationalDefaultPrice === 0,
      isMasterActive: true,
      overrideId: override?.id ?? null,
      nationalDefaultPrice,
      overridePrice,
    };
  }

  return {
    pricingItemId,
    namaItem,
    category,
    tipeKendaraan,
    samsatId,
    jurisdiction,
    effectivePrice: null,
    source: "NONE",
    status: "NOT_CONFIGURED",
    isExplicitZero: false,
    isMasterActive: true,
    overrideId: override?.id ?? null,
    nationalDefaultPrice: null,
    overridePrice,
  };
}

/**
 * Helper to determine jurisdiction category for mutasi services.
 */
export function getComponentJurisdiction(
  category: string,
  serviceRequiresDestination: boolean
): "ASAL" | "TUJUAN" | "STANDARD" {
  if (!serviceRequiresDestination) {
    return "STANDARD";
  }
  const normCat = (category || "").toLowerCase();
  if (normCat.includes("mutasi masuk") || normCat.includes("masuk")) {
    return "TUJUAN";
  }
  if (normCat.includes("mutasi keluar") || normCat.includes("keluar")) {
    return "ASAL";
  }
  return "ASAL";
}

// ─────────────────────────────────────────────────────────────────────────────
// Service Standard Baselines & Canonical SSoT Resolver
// ─────────────────────────────────────────────────────────────────────────────

export const SERVICE_STANDARD_BASELINES = CANONICAL_STANDARD_BASELINES;

export const getStandardJasa = getCanonicalStandardJasa;

/**
 * Resolves the nominal biaya operasional for the active delivery option.
 * Explicitly separates Antar Saja, Jemput Saja, and Antar Jemput while
 * preserving clean fallback to legacy `biayaAntarJemput` when specific fields are absent.
 */
export function resolveOperationalFee(params: {
  metodeLayanan: string;
  antarJemputMode?: "Antar & Jemput" | "Antar Saja" | "Jemput Saja" | string;
  feeConfig?: Partial<ServiceFeeConfig> | null;
  standardFallback?: {
    biayaAntarSaja?: number;
    biayaJemputSaja?: number;
    biayaAntarJemput?: number;
    antarJemputEnabled?: boolean;
  } | null;
}): { effectiveFee: number; mode: "Antar & Jemput" | "Antar Saja" | "Jemput Saja"; isActive: boolean } {
  const metode = String(params.metodeLayanan || "").trim();
  const modeRaw = String(
    params.antarJemputMode ||
      params.feeConfig?.antarJemputMode ||
      (metode === "Antar Saja" || metode === "Jemput Saja" ? metode : "Antar & Jemput")
  ).trim();
  const mode: "Antar & Jemput" | "Antar Saja" | "Jemput Saja" =
    modeRaw === "Antar Saja"
      ? "Antar Saja"
      : modeRaw === "Jemput Saja"
        ? "Jemput Saja"
        : "Antar & Jemput";

  if (metode === "Datang Langsung") {
    return { effectiveFee: 0, mode, isActive: false };
  }

  const isEnabled =
    params.feeConfig?.antarJemputEnabled !== undefined
      ? params.feeConfig.antarJemputEnabled !== false
      : (params.standardFallback?.antarJemputEnabled ?? true);
  if (!isEnabled) {
    return { effectiveFee: 0, mode, isActive: false };
  }

  const pickFinite = (...candidates: Array<unknown>): number => {
    for (const c of candidates) {
      if (c === undefined || c === null || c === "") continue;
      const n = Number(c);
      if (Number.isFinite(n) && n >= 0) return Math.round(n);
    }
    return 0;
  };

  const cfg = params.feeConfig || undefined;
  const std = params.standardFallback || undefined;

  if (mode === "Antar Saja") {
    return {
      effectiveFee: pickFinite(cfg?.biayaAntarSaja, std?.biayaAntarSaja, cfg?.biayaAntarJemput, std?.biayaAntarJemput, 50000),
      mode,
      isActive: true,
    };
  }
  if (mode === "Jemput Saja") {
    return {
      effectiveFee: pickFinite(cfg?.biayaJemputSaja, std?.biayaJemputSaja, cfg?.biayaAntarJemput, std?.biayaAntarJemput, 50000),
      mode,
      isActive: true,
    };
  }
  return {
    effectiveFee: pickFinite(cfg?.biayaAntarJemput, std?.biayaAntarJemput, 50000),
    mode: "Antar & Jemput",
    isActive: true,
  };
}

/**
 * Resolves authoritative service fee using strict SSoT priority:
 * 1. Fail-closed error if override is corrupted
 * 2. Special service override (e.g. TIDAK ADA KTP / pengurusan khusus) if active and eligible
 * 3. Deactivated state if jasaLengkap.enabled === false
 * 4. Explicit per-Samsat override (different from standard baseline or explicitly marked custom)
 * 5. Deterministic default from estimation template based on service & vehicle type
 */
export function resolveServiceFee(input: ServiceFeeResolutionInput): ResolvedServiceFee {
  const {
    serviceName,
    vehicleType,
    feeConfig,
    kondisiBerkas,
    templateBiayaJasa,
    standardBaselineJasa,
  } = input;

  const isR2 = vehicleType === "Motor";
  const staticBaseline = serviceName ? getStandardJasa(serviceName, vehicleType) : undefined;
  const standardBaseline =
    standardBaselineJasa !== undefined
      ? standardBaselineJasa
      : staticBaseline;

  const vehicleJasa = isR2
    ? (feeConfig?.biayaJasaR2 ?? ((feeConfig?.tarifStatus === "Khusus" || feeConfig?.isCustom) ? (feeConfig?.biayaJasa ? Math.round(Number(feeConfig.biayaJasa) * 0.5) : standardBaseline) : standardBaseline))
    : (feeConfig?.biayaJasaR4 ?? feeConfig?.biayaJasa ?? standardBaseline);

  const vehicleJasaEnabled = isR2
    ? (feeConfig?.jasaR2Enabled ?? feeConfig?.jasaLengkap?.enabled)
    : (feeConfig?.jasaR4Enabled ?? feeConfig?.jasaLengkap?.enabled);

  // 1. Validation check for corrupted values (Fail-Closed)
  if (vehicleJasa !== undefined && vehicleJasa !== null) {
    const num = Number(vehicleJasa);
    if (!Number.isFinite(num) || num < 0) {
      throw new Error(`CORRUPTED_SERVICE_FEE_CONFIG: Nominal biaya jasa Samsat tidak valid (${vehicleJasa}).`);
    }
  }

  // 2. Special service check (e.g. TIDAK ADA KTP / Pengurusan Khusus)
  const isKhususCondition = kondisiBerkas === "TIDAK ADA KTP" || input.isKhusus === true;
  const khususNominal = isR2
    ? (feeConfig?.biayaKhususR2 ?? feeConfig?.biayaPengurusanKhusus?.nominal ?? (feeConfig as any)?.biayaJasaNembak)
    : (feeConfig?.biayaKhususR4 ?? feeConfig?.biayaPengurusanKhusus?.nominal ?? (feeConfig as any)?.biayaJasaNembak);
  const isKhususActive = isR2
    ? (feeConfig?.khususR2Enabled ?? feeConfig?.biayaPengurusanKhusus?.enabled ?? (feeConfig as any)?.jasaNembakEnabled ?? false)
    : (feeConfig?.khususR4Enabled ?? feeConfig?.biayaPengurusanKhusus?.enabled ?? (feeConfig as any)?.jasaNembakEnabled ?? false);

  if (isKhususCondition && isKhususActive && typeof khususNominal === "number" && khususNominal > 0) {
    return {
      effectiveJasa: khususNominal,
      source: "SPECIAL_SERVICE",
      isActive: true,
    };
  }

  // 3. Jasa toggle check (Component deactivated)
  if (vehicleJasaEnabled === false) {
    return {
      effectiveJasa: 0,
      source: "INACTIVE",
      isActive: false,
    };
  }

  // 4. Per-Samsat Custom Override check
  const cfgJasa = vehicleJasa;
  const baseline = standardBaselineJasa !== undefined ? standardBaselineJasa : (serviceName ? getStandardJasa(serviceName, vehicleType) : undefined);

  const hasExplicitOverride =
    feeConfig?.tarifStatus === "Khusus" ||
    feeConfig?.isCustom === true ||
    (feeConfig?.tarifStatus !== "Standar" && typeof cfgJasa === "number" && baseline !== undefined && cfgJasa !== baseline);

  if (hasExplicitOverride && typeof cfgJasa === "number" && cfgJasa >= 0) {
    return {
      effectiveJasa: cfgJasa,
      source: "OVERRIDE",
      isActive: true,
    };
  }

  // 5. Default by Service & Vehicle (prioritizing configured Samsat price and standard baseline)
  let safeDefault = 0;
  if (typeof cfgJasa === "number" && cfgJasa >= 0) {
    safeDefault = cfgJasa;
  } else if (typeof baseline === "number" && baseline >= 0) {
    safeDefault = baseline;
  } else if (typeof templateBiayaJasa === "number" && templateBiayaJasa >= 0) {
    safeDefault = templateBiayaJasa;
  }

  return {
    effectiveJasa: safeDefault,
    source: "TEMPLATE_DEFAULT",
    isActive: true,
  };
}

// ─────────────────────────────────────────────────────────────────────────────
// Canonical Active Mutation Component Resolution (Shared by Biaya Layanan, Buat Order & Messenger)
// ─────────────────────────────────────────────────────────────────────────────

export function normalizeVehicleCategory(vehicleType?: string | null): "Mobil" | "Motor" {
  const norm = String(vehicleType || "").trim().toLowerCase();
  if (
    norm === "motor" ||
    norm === "r2" ||
    norm.includes("motor") ||
    norm.includes("r2") ||
    norm.includes("roda 2") ||
    norm.includes("roda dua")
  ) {
    return "Motor";
  }
  return "Mobil";
}

export function isServiceComponentEnabledForVehicle(
  comp: { enabled?: boolean; enabledR2?: boolean } | null | undefined,
  vehicleType: "Mobil" | "Motor" = "Mobil"
): boolean {
  if (!comp) return false;
  if (vehicleType === "Motor") {
    return comp.enabledR2 !== undefined ? Boolean(comp.enabledR2) : Boolean(comp.enabled);
  }
  return Boolean(comp.enabled);
}

/**
 * Resolves OPSEN PKB activation state independently per vehicle category (Mobil R4 vs Motor R2),
 * preserving backward compatibility with legacy configs that only store `enabled`.
 */
export function isOpsenEnabledForVehicle(
  opsenCfg: { enabled?: boolean; enabledR2?: boolean } | null | undefined,
  vehicleType?: string | null,
  defaultWhenMissing = false
): boolean {
  if (!opsenCfg) return defaultWhenMissing;
  const normalized = normalizeVehicleCategory(vehicleType);
  if (normalized === "Motor") {
    return opsenCfg.enabledR2 !== undefined
      ? opsenCfg.enabledR2 !== false
      : opsenCfg.enabled !== false;
  }
  return opsenCfg.enabled !== false;
}

/**
 * Resolves OPSEN PKB nominal amount independently per vehicle category (Mobil R4 vs Motor R2),
 * preserving backward compatibility with configs that only store `nominal`.
 */
export function resolveOpsenNominalForVehicle(
  opsenCfg: { nominal?: number; nominalR2?: number } | null | undefined,
  vehicleType?: string | null,
  defaultWhenMissing = 0
): number {
  if (!opsenCfg) return defaultWhenMissing;
  const normalized = normalizeVehicleCategory(vehicleType);
  const raw =
    normalized === "Motor"
      ? (opsenCfg.nominalR2 !== undefined ? opsenCfg.nominalR2 : opsenCfg.nominal)
      : opsenCfg.nominal;
  const parsed = Number(raw);
  return Number.isFinite(parsed) && parsed >= 0 ? Math.round(parsed) : defaultWhenMissing;
}

export interface ResolveActiveServiceComponentsParams {
  serviceRequiresDestination: boolean;
  configComponents: Array<ServiceComponentConfig> | Record<string, boolean> | null | undefined;
  masterItems: SamsatCostItem[];
  samsatAsalId: string;
  samsatTujuanId?: string | null;
  vehicleType?: string | null;
  getOverride?: (
    samsatId: string,
    pricingItemId: string,
    vehicleType: "Mobil" | "Motor"
  ) => ResolveTariffOptions["override"];
  mutationTypeFilter?: "Mutasi Keluar" | "Mutasi Masuk" | null;
  allowExplicitZero?: boolean;
}

export function resolveActiveServiceComponents(
  params: ResolveActiveServiceComponentsParams
): ResolvedActiveServiceComponent[] {
  const {
    serviceRequiresDestination,
    configComponents,
    masterItems,
    samsatAsalId,
    samsatTujuanId,
    vehicleType,
    getOverride,
    mutationTypeFilter = null,
    allowExplicitZero = true,
  } = params;

  if (!samsatAsalId || !configComponents || !Array.isArray(masterItems) || masterItems.length === 0) {
    return [];
  }

  const normalizedVehicle = normalizeVehicleCategory(vehicleType);
  const enabledEntries: Array<{ pricingItemId: string; customLabel?: string; required: boolean }> = [];

  if (Array.isArray(configComponents)) {
    for (const c of configComponents) {
      if (!c || !c.pricingItemId) continue;
      if (isServiceComponentEnabledForVehicle(c, normalizedVehicle)) {
        enabledEntries.push({
          pricingItemId: String(c.pricingItemId),
          customLabel: c.customLabel,
          required: Boolean(c.required),
        });
      }
    }
  } else if (typeof configComponents === "object") {
    for (const [pricingItemId, enabled] of Object.entries(configComponents)) {
      if (enabled === true && pricingItemId) {
        enabledEntries.push({ pricingItemId, required: false });
      }
    }
  }

  if (enabledEntries.length === 0) {
    return [];
  }

  const masterById = new Map<string, SamsatCostItem>();
  for (const item of masterItems) {
    if (item?.id) masterById.set(item.id, item);
  }

  const cleanTujuanId = samsatTujuanId && samsatTujuanId !== "-" ? String(samsatTujuanId).trim() : "";
  const resolved: ResolvedActiveServiceComponent[] = [];
  const seenIds = new Set<string>();

  for (const entry of enabledEntries) {
    if (seenIds.has(entry.pricingItemId)) continue;
    const masterItem = masterById.get(entry.pricingItemId);
    if (!masterItem) continue;

    const rawCategory = String(masterItem.category || masterItem.kategori || "").trim();
    const normCat: "Mutasi Keluar" | "Mutasi Masuk" =
      rawCategory.toLowerCase().includes("masuk") ? "Mutasi Masuk" : "Mutasi Keluar";

    if (mutationTypeFilter && normCat !== mutationTypeFilter) {
      continue;
    }

    const jurisdiction = getComponentJurisdiction(normCat, serviceRequiresDestination);
    if (jurisdiction === "TUJUAN" && !cleanTujuanId) {
      continue;
    }

    const targetSamsatId = jurisdiction === "TUJUAN" ? cleanTujuanId : samsatAsalId;
    const override = getOverride ? getOverride(targetSamsatId, masterItem.id, normalizedVehicle) : null;

    const tariff = resolveTariff({
      masterItem,
      override: override || null,
      samsatId: targetSamsatId,
      jurisdiction,
      vehicleType: normalizedVehicle,
    });

    if (
      tariff.effectivePrice === null ||
      !Number.isFinite(tariff.effectivePrice) ||
      tariff.status === "DISABLED_ITEM" ||
      tariff.status === "CORRUPTED_OVERRIDE" ||
      tariff.status === "NOT_CONFIGURED" ||
      tariff.status === "PENDING_DESTINATION"
    ) {
      continue;
    }

    if (!allowExplicitZero && tariff.effectivePrice <= 0) {
      continue;
    }

    seenIds.add(masterItem.id);
    resolved.push({
      id: masterItem.id,
      code: String(masterItem.code || "SAMSAT-ITEM"),
      name: entry.customLabel || tariff.namaItem || masterItem.name || masterItem.namaItem || masterItem.id,
      category: normCat,
      nominal: Math.round(tariff.effectivePrice),
      jurisdiction,
      targetSamsatId,
      required: entry.required,
      source: tariff.source,
    });
  }

  return resolved;
}
