/**
 * Unified Estimation & Breakdown Orchestrator (SSOT Pure Domain)
 * Admin SUN89 — Biro Jasa Management System (Fase 2D)
 *
 * Pure TypeScript orchestrator shared across:
 * - Frontend BuatOrder.tsx
 * - Frontend Simulasi & Live Preview (generalRulesHelpers.ts / BiayaLayanan)
 * - Backend Public API Estimator (publicPricingEstimator.ts)
 * - Client Non-Template Fallback (pricingStore.ts)
 *
 * Isolates explicit policy flags where final business confirmation is pending
 * (rounding placement, cost.pkb OPSEN inclusion, public !cfg fallback, freeBbn default).
 */

import {
  calculateEstimation,
  FIXED_ROUNDING_INCREMENT,
  resolveRoundingIncrement,
  roundUpByMultiple,
} from "./estimationEngine";
import {
  resolveTemplateGeneralCostComponents,
  syncGeneralCostComponentsToTemplate,
} from "./generalRulesHelpers";
import {
  EstimationComponentRule,
  EstimationInput,
  EstimationResult,
  EstimationTemplateConfig,
} from "./types";
import {
  isOpsenEnabledForVehicle,
  resolveOpsenNominalForVehicle,
} from "../pricing/pricingResolver";
import { extractEnginePkbAndOpsenFromEstimation } from "../order/generalCostVariables";

export const DOCUMENTED_PENDING_BUSINESS_DECISIONS = {
  rounding:
    "SEPARATE_SAMSAT_AND_GRAND (BuatOrder & Simulasi) vs SINGLE_GRAND_TOTAL_INTO_SAMSAT (Public API) — preserved per channel pending single rounding policy approval.",
  publicPkbIncludesOpsen:
    "Public costSnapshot.pkb preserves PKB + OPSEN + Denda PKB while Admin BuatOrder tracks opsenPkb separately — preserved pending API contract alignment.",
  publicUnconfiguredFallback:
    "Public estimator retains baseline fallback when service_pricing_configs row is missing, while BuatOrder blocks submission.",
  publicFreeBbnDefault:
    "Public estimator defaults freeBbn=true unless explicitly supplied.",
} as const;

export type EstimationRoundingPolicy =
  | "SINGLE_GRAND_TOTAL_INTO_SAMSAT"
  | "SEPARATE_SAMSAT_AND_GRAND";

export function getCanonicalWibTodayString(now: Date = new Date()): string {
  return new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Jakarta",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(now);
}

export function isJasaTemplateComponent(comp: Pick<EstimationComponentRule, "id" | "code" | "category" | "ruleId">): boolean {
  return (
    comp.ruleId === "JASA" ||
    comp.ruleId === "PROSES_DAN_JASA_MUTASI" ||
    comp.category === "JASA" ||
    comp.code === "FEE-01" ||
    comp.id === "proses-dan-jasa" ||
    comp.id === "jasa"
  );
}

export interface SyncEstimationTemplateParams {
  template: EstimationTemplateConfig;
  resolvedBiayaJasa: number;
  isJasaActive?: boolean;
  isKhusus?: boolean;
  tipeKendaraan: "Mobil" | "Motor";
  opsenPkbCfg?: {
    nominal?: number;
    nominalR2?: number;
    enabled?: boolean;
    enabledR2?: boolean;
    isGeneralNominalConfigured?: boolean;
  };
  /** When explicitly computed by caller (e.g. BuatOrder general toggle), overrides opsen enablement */
  explicitOpsenEnabled?: boolean;
  /** Legacy public fallback compatibility: disables SWDKLLJ alongside OPSEN only when caller explicitly opts in */
  disableSwdklljWhenOpsenDisabled?: boolean;
  addMissingJasaComponent?: boolean;
}

/**
 * Single canonical template synchronization helper.
 * Applies service fee R2/R4, OPSEN PKB / SWDKLLJ vehicle toggle, and General Cost sync consistently.
 */
export function syncEstimationTemplateWithServiceFee(
  params: SyncEstimationTemplateParams
): EstimationTemplateConfig {
  const {
    template,
    resolvedBiayaJasa,
    isJasaActive = true,
    isKhusus = false,
    tipeKendaraan,
    opsenPkbCfg,
    explicitOpsenEnabled,
    disableSwdklljWhenOpsenDisabled = false,
    addMissingJasaComponent = false,
  } = params;

  const swdklljEnabled =
    explicitOpsenEnabled !== undefined
      ? explicitOpsenEnabled
      : isOpsenEnabledForVehicle(opsenPkbCfg, tipeKendaraan, true);

  const templateOpsenNominal =
    typeof template.opsenPkbNominal === "number" && Number.isFinite(template.opsenPkbNominal)
      ? Math.max(0, Math.round(template.opsenPkbNominal))
      : opsenPkbCfg?.isGeneralNominalConfigured
        ? resolveOpsenNominalForVehicle(opsenPkbCfg, tipeKendaraan, 0)
        : 0;

  const disableLegacySwdkllj =
    disableSwdklljWhenOpsenDisabled && !swdklljEnabled && !opsenPkbCfg?.isGeneralNominalConfigured;

  let matchedJasa = false;
  const mappedComponents: EstimationComponentRule[] = (template.components || []).map((comp) => {
    if (isJasaTemplateComponent(comp)) {
      matchedJasa = true;
      return {
        ...comp,
        defaultValue: resolvedBiayaJasa,
        isActive: isJasaActive,
        includesInTotal: isJasaActive,
      };
    }
    if (disableLegacySwdkllj && (comp.category === "SWDKLLJ" || comp.ruleId === "OPSEN_PKB" || comp.id === "opsen-pkb")) {
      return {
        ...comp,
        isActive: false,
        includesInTotal: false,
        defaultValue: 0,
      };
    }
    if (!swdklljEnabled && (comp.ruleId === "OPSEN_PKB" || comp.id === "opsen-pkb")) {
      return {
        ...comp,
        isActive: false,
        includesInTotal: false,
        defaultValue: 0,
      };
    }
    return { ...comp };
  });

  if (!matchedJasa && addMissingJasaComponent && isJasaActive && resolvedBiayaJasa > 0) {
    mappedComponents.push({
      id: "jasa",
      code: "FEE-01",
      name: isKhusus ? "Biaya Pengurusan Khusus" : "Jasa Layanan Biro",
      category: "JASA",
      valueType: "conditional",
      defaultValue: resolvedBiayaJasa,
      isActive: true,
      displayOrder: 99,
      includesInTotal: true,
      ruleId: "JASA",
      description: "Biaya jasa pengurusan sesuai Master Data Biaya Layanan",
    });
  }

  const baseSynced: EstimationTemplateConfig = {
    ...template,
    biayaJasa: resolvedBiayaJasa,
    swdklljPokok: disableLegacySwdkllj ? 0 : template.swdklljPokok,
    opsenPkbNominal: swdklljEnabled ? templateOpsenNominal : 0,
    components: mappedComponents,
  };

  return Array.isArray(baseSynced.generalCostComponents)
    ? syncGeneralCostComponentsToTemplate(
        baseSynced,
        resolveTemplateGeneralCostComponents(baseSynced)
      )
    : baseSynced;
}

export function applyUnifiedRoundingPolicy(params: {
  rawSamsatTotal: number;
  rawGrandTotal: number;
  kelipatanPembulatan?: number;
  policy: EstimationRoundingPolicy;
}): {
  roundingIncrement: number;
  samsatTotal: number;
  grandTotal: number;
  roundingDelta: number;
} {
  const roundingIncrement = resolveRoundingIncrement(
    params.kelipatanPembulatan,
    FIXED_ROUNDING_INCREMENT
  );
  const cleanSamsat = Math.max(0, Math.round(params.rawSamsatTotal || 0));
  const cleanGrand = Math.max(0, Math.round(params.rawGrandTotal || 0));

  if (params.policy === "SINGLE_GRAND_TOTAL_INTO_SAMSAT") {
    const grandTotal = cleanGrand > 0 ? roundUpByMultiple(cleanGrand, roundingIncrement) : 0;
    const roundingDelta = Math.max(0, grandTotal - cleanGrand);
    return {
      roundingIncrement,
      samsatTotal: cleanSamsat + roundingDelta,
      grandTotal,
      roundingDelta,
    };
  }

  const samsatTotal = cleanSamsat > 0 ? roundUpByMultiple(cleanSamsat, roundingIncrement) : 0;
  const grandTotal = cleanGrand > 0 ? roundUpByMultiple(cleanGrand, roundingIncrement) : 0;
  return {
    roundingIncrement,
    samsatTotal,
    grandTotal,
    roundingDelta: Math.max(0, grandTotal - cleanGrand),
  };
}

export function runUnifiedTemplateEstimation(params: {
  input: EstimationInput;
  syncedTemplate: EstimationTemplateConfig;
}): {
  result: EstimationResult;
  pkbOnly: number;
  opsenOnly: number;
  opsenBbnkbOnly: number;
  showInBreakdownById: Map<string, boolean>;
} {
  const result = calculateEstimation(params.input, params.syncedTemplate);
  const { pkbAmount: pkbOnly, opsenPkbAmount: opsenOnly, opsenBbnkbAmount: opsenBbnkbOnly } =
    extractEnginePkbAndOpsenFromEstimation(result);
  const showInBreakdownById = new Map<string, boolean>(
    (params.syncedTemplate.components || []).map((c) => [c.id, c.showInBreakdown !== false])
  );
  const opsenBbnGen = Array.isArray(params.syncedTemplate.generalCostComponents)
    ? params.syncedTemplate.generalCostComponents.find((g) => g?.variableKey === "opsenBbnkb")
    : undefined;
  if (opsenBbnGen) {
    showInBreakdownById.set("general-opsenBbnkb", opsenBbnGen.showInBreakdown !== false);
  }
  return {
    result,
    pkbOnly,
    opsenOnly,
    opsenBbnkbOnly,
    showInBreakdownById,
  };
}

export interface NonTemplateTaxBreakdownItem {
  itemId: string;
  code: string;
  name: string;
  category: "Pajak";
  engineCategory: "PKB" | "SWDKLLJ" | "DENDA_SWDKLLJ";
  amount: number;
  isRequired: boolean;
}

export function buildNonTemplateTaxBreakdown(params: {
  pkbDasar: number;
  manualSwdkllj?: number;
  dendaSwdkllj?: number;
  opsenCfg?: {
    nominal?: number;
    nominalR2?: number;
    enabled?: boolean;
    enabledR2?: boolean;
    isGeneralNominalConfigured?: boolean;
  } | null;
  explicitOpsenPkb?: number;
  tipeKendaraan: "Mobil" | "Motor";
}): {
  pkb: number;
  opsenPkb: number;
  swdkllj: number;
  dendaSwdkllj: number;
  items: NonTemplateTaxBreakdownItem[];
} {
  const pkb = Math.max(0, Math.round(Number(params.pkbDasar) || 0));
  const swdkllj = Math.max(0, Math.round(Number(params.manualSwdkllj) || 0));
  const dendaSwdkllj = Math.max(0, Math.round(Number(params.dendaSwdkllj) || 0));

  const isOpsenEnabled = params.opsenCfg
    ? isOpsenEnabledForVehicle(params.opsenCfg, params.tipeKendaraan, true)
    : true;
  let opsenPkb = 0;
  if (isOpsenEnabled) {
    const defaultOpsen = params.opsenCfg?.isGeneralNominalConfigured
      ? resolveOpsenNominalForVehicle(params.opsenCfg, params.tipeKendaraan, 0)
      : 0;
    const rawOpsen =
      params.explicitOpsenPkb !== undefined ? Number(params.explicitOpsenPkb) : defaultOpsen;
    opsenPkb = Math.max(0, Number.isFinite(rawOpsen) ? Math.round(rawOpsen) : 0);
  }

  const items: NonTemplateTaxBreakdownItem[] = [];
  if (pkb > 0) {
    items.push({
      itemId: "pajak-pkb",
      code: "PAJAK-PKB",
      name: "Pajak Kendaraan Bermotor (PKB)",
      category: "Pajak",
      engineCategory: "PKB",
      amount: pkb,
      isRequired: true,
    });
  }
  if (opsenPkb > 0) {
    items.push({
      itemId: "pajak-opsen-pkb",
      code: "PKB-03",
      name: "OPSEN PKB",
      category: "Pajak",
      engineCategory: "PKB",
      amount: opsenPkb,
      isRequired: true,
    });
  }
  if (swdkllj > 0) {
    items.push({
      itemId: "swdkllj",
      code: "SWD-01",
      name: "SWDKLLJ",
      category: "Pajak",
      engineCategory: "SWDKLLJ",
      amount: swdkllj,
      isRequired: true,
    });
  }
  if (dendaSwdkllj > 0) {
    items.push({
      itemId: "pajak-denda-swdkllj",
      code: "PAJAK-DENDA",
      name: "Denda SWDKLLJ / PKB",
      category: "Pajak",
      engineCategory: "DENDA_SWDKLLJ",
      amount: dendaSwdkllj,
      isRequired: false,
    });
  }

  return { pkb, opsenPkb, swdkllj, dendaSwdkllj, items };
}
