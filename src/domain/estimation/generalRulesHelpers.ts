/**
 * Pure Domain & Presentation Helpers for Unified R2/R4 General Estimation Rules
 * Admin SUN89 — Biro Jasa Management System
 */

import {
  EstimationComponentRule,
  EstimationGeneralVariableKey,
  EstimationTemplateConfig,
  GeneralCostComponentConfig,
  GeneralNominalSourceMode,
  ProgramSamsat,
  ServiceFeeInputVisibilityConfig,
} from "./types";
import { SamsatCostItem } from "../pricing/types";
import {
  getNationalActiveForVehicle,
  getNationalPriceForVehicle,
} from "../pricing/hargaDasarHelpers";
import { resolveOperationalFee } from "../pricing/pricingResolver";
import { sanitizeComponentDescription } from "./templateSanitizer";
import { calculateEstimation } from "./estimationEngine";
import {
  applyUnifiedRoundingPolicy,
  getCanonicalWibTodayString,
} from "./unifiedEstimator";
import {
  createPercentageFormulaSpec,
  evaluateFormulaSpec,
  resolveCanonicalNjkb,
} from "./formulaBuilder";

export type GeneralParameterKey =
  | "koefDenda"
  | "pembagiBulan"
  | "swdklljPokok"
  | "dendaSwdkllj"
  | "biayaCetakSkp"
  | "adminStnk"
  | "adminTnkb";

export interface GeneralParameterFieldDef {
  key: GeneralParameterKey;
  label: string;
  inputKind: "percentage" | "integer" | "currency";
  suffix?: string;
  requiresAdminStnkTnkb?: boolean;
}

export const GENERAL_PARAMETER_FIELDS: ReadonlyArray<GeneralParameterFieldDef> = [
  {
    key: "koefDenda",
    label: "Koefisien Denda PKB (% / thn)",
    inputKind: "percentage",
    suffix: "%",
  },
  {
    key: "pembagiBulan",
    label: "Pembagi Bulan Denda",
    inputKind: "integer",
  },
  {
    key: "swdklljPokok",
    label: "SWDKLLJ Pokok (Rp)",
    inputKind: "currency",
  },
  {
    key: "dendaSwdkllj",
    label: "Denda SWDKLLJ Pokok (Rp)",
    inputKind: "currency",
  },
  {
    key: "biayaCetakSkp",
    label: "Biaya Proses dan ACC ID (Rp)",
    inputKind: "currency",
  },
  {
    key: "adminStnk",
    label: "Admin STNK (PNBP Rp)",
    inputKind: "currency",
    requiresAdminStnkTnkb: true,
  },
  {
    key: "adminTnkb",
    label: "Admin TNKB / Plat (PNBP Rp)",
    inputKind: "currency",
    requiresAdminStnkTnkb: true,
  },
];

const CATEGORY_DISPLAY_LABELS: Record<string, string> = {
  PKB: "PKB",
  DENDA_PKB: "Denda PKB",
  SWDKLLJ: "SWDKLLJ",
  DENDA_SWDKLLJ: "Denda SWDKLLJ",
  ADMIN: "Administrasi",
  JASA: "Jasa",
  INSIDENTAL: "Insidental",
  ACC_ID: "ACC ID",
  PROSES: "Proses",
  BBN: "BBNKB",
  "Mutasi Masuk": "Mutasi Masuk",
  "Mutasi Keluar": "Mutasi Keluar",
  LAINNYA: "Lainnya",
};

/**
 * Converts internal component category codes into human-readable labels for the UI.
 */
export function formatCategoryDisplayLabel(category?: string): string {
  const raw = String(category || "").trim();
  if (!raw) return "Umum";
  return CATEGORY_DISPLAY_LABELS[raw] || raw.replace(/_/g, " ");
}

export interface UnifiedGeneralComponentRow {
  id: string;
  name: string;
  category: string;
  categoryLabel: string;
  description?: string;
  r2Rule?: EstimationComponentRule;
  r4Rule?: EstimationComponentRule;
}

const PURE_FORMULA_ONLY_RULE_IDS = new Set([
  "PKB_TERTUNGGAK",
  "PAJAK_BARU",
  "DENDA_PKB_TERTUNGGAK",
  "DENDA_PKB_PAJAK_BARU",
  "SWDKLLJ_TERTUNGGAK",
  "DENDA_SWDKLLJ_TERTUNGGAK",
  "DENDA_SWDKLLJ_PAJAK_BARU",
  "PKB_TERTUNGGAK_BBN_MUTASI",
  "DENDA_PKB_BBN_MUTASI",
  "SWDKLLJ_TERTUNGGAK_BBN_MUTASI",
  "DENDA_SWDKLLJ_BBN_MUTASI",
  "BBN_POKOK",
  "PKB_BARU_BBN_MUTASI",
]);

/**
 * Returns true when an estimation component accepts an editable fixed/baseline nominal (Rp)
 * rather than being purely computed dynamically from PKB, NJKB, or overdue duration formulas.
 */
export function isEstimationComponentAmountEditable(
  r2Rule?: EstimationComponentRule,
  r4Rule?: EstimationComponentRule
): boolean {
  const rule = r4Rule || r2Rule;
  if (!rule) return true;
  if (rule.ruleId && PURE_FORMULA_ONLY_RULE_IDS.has(rule.ruleId)) {
    return false;
  }
  return true;
}

/**
 * Builds one ordered vertical list combining R2 (Motor) and R4 (Mobil) estimation component rules
 * while keeping per-vehicle rules completely independent.
 */
export function mergeVehicleGeneralComponentRows(
  r2Components: EstimationComponentRule[],
  r4Components: EstimationComponentRule[]
): UnifiedGeneralComponentRow[] {
  const r2Map = new Map<string, EstimationComponentRule>();
  r2Components.forEach((c) => r2Map.set(c.id, c));

  const r4Map = new Map<string, EstimationComponentRule>();
  r4Components.forEach((c) => r4Map.set(c.id, c));

  const orderedIds: string[] = [];
  const seen = new Set<string>();

  // Preserve R4 catalog ordering first, then append/interleave any R2-only components in relative order
  for (const c of r4Components) {
    if (!seen.has(c.id)) {
      seen.add(c.id);
      orderedIds.push(c.id);
    }
  }
  for (const c of r2Components) {
    if (!seen.has(c.id)) {
      seen.add(c.id);
      orderedIds.push(c.id);
    }
  }

  return orderedIds.map((id) => {
    const r2Rule = r2Map.get(id);
    const r4Rule = r4Map.get(id);
    const primary = r4Rule || r2Rule!;
    const rawDesc = primary.description || r2Rule?.description;
    return {
      id,
      name: primary.name,
      category: primary.category,
      categoryLabel: formatCategoryDisplayLabel(primary.category),
      description: rawDesc ? sanitizeComponentDescription(rawDesc) : undefined,
      r2Rule,
      r4Rule,
    };
  });
}

export interface UnifiedMutasiComponentRow {
  id: string;
  name: string;
  category: "Mutasi Masuk" | "Mutasi Keluar";
  r2Eligible: boolean;
  r4Eligible: boolean;
  r2Price: number | null;
  r4Price: number | null;
  r2Selected: boolean;
  r4Selected: boolean;
}

/**
 * Resolves eligible master Mutasi Masuk / Mutasi Keluar rows with independent R2 and R4 status and national prices.
 * Master components inactive across both vehicle types are excluded; unconfigured tariffs stay eligible.
 */
export function buildUnifiedMutasiRows(params: {
  masterItems: SamsatCostItem[];
  category: "Mutasi Masuk" | "Mutasi Keluar";
  selectedComponentsR2: Record<string, boolean>;
  selectedComponentsR4: Record<string, boolean>;
}): UnifiedMutasiComponentRow[] {
  const { masterItems, category, selectedComponentsR2, selectedComponentsR4 } = params;

  return masterItems
    .filter((item) => {
      const cat = String(item.category || (item as any).kategori || "").trim();
      if (cat !== category) return false;
      const r2El = getNationalActiveForVehicle(item, "Motor");
      const r4El = getNationalActiveForVehicle(item, "Mobil");
      return r2El || r4El;
    })
    .map((item) => {
      const r2Eligible = getNationalActiveForVehicle(item, "Motor");
      const r4Eligible = getNationalActiveForVehicle(item, "Mobil");
      return {
        id: item.id,
        name: item.name,
        category,
        r2Eligible,
        r4Eligible,
        r2Price: getNationalPriceForVehicle(item, "Motor"),
        r4Price: getNationalPriceForVehicle(item, "Mobil"),
        r2Selected: r2Eligible && Boolean(selectedComponentsR2[item.id]),
        r4Selected: r4Eligible && Boolean(selectedComponentsR4[item.id]),
      };
    });
}

export interface GeneralVehicleSummaryItem {
  id: string;
  category: string;
  categoryLabel: string;
  name: string;
  nominal: number;
  isActive: boolean;
  includesInTotal: boolean;
  description?: string;
}

export interface GeneralVehicleSummary {
  vehicle: "Motor" | "Mobil";
  vehicleLabel: "Motor (R2)" | "Mobil (R4)";
  njkbMutasiMasuk: number;
  njkbMutasiKeluar: number;
  allItems: GeneralVehicleSummaryItem[];
  activeItems: GeneralVehicleSummaryItem[];
  includedItems: GeneralVehicleSummaryItem[];
  excludedItems: GeneralVehicleSummaryItem[];
  totalActiveCount: number;
  includedCount: number;
  excludedCount: number;
  grandTotal: number;
}

export interface VehicleDraftSummarySource {
  koefDenda?: string;
  pembagiBulan?: string;
  swdklljPokok: string;
  opsenPkbNominal?: string;
  njkbMutasiMasuk?: string;
  njkbMutasiKeluar?: string;
  dendaSwdkllj?: string;
  biayaCetakSkp: string;
  adminStnk: string;
  adminTnkb: string;
  components: EstimationComponentRule[];
  generalCostComponents?: GeneralCostComponentConfig[];
}

export const GENERAL_COMPONENT_ORDER: ReadonlyArray<EstimationGeneralVariableKey> = [
  "bbnkb",
  "opsenBbnkb",
  "pkb",
  "opsenPkb",
  "swdkllj",
  "penerbitanStnk",
  "penerbitanTnkb",
] as const;

export interface GeneralComponentMetaDef {
  variableKey: EstimationGeneralVariableKey;
  label: string;
  category: "Pajak" | "Samsat";
  description: string;
  defaultMode: GeneralNominalSourceMode;
}

export const GENERAL_COMPONENT_METADATA: Record<
  EstimationGeneralVariableKey,
  GeneralComponentMetaDef
> = {
  bbnkb: {
    variableKey: "bbnkb",
    label: "BBNKB",
    category: "Pajak",
    description: "Bea Balik Nama Kendaraan Bermotor (basis NJKB / aturan BBN)",
    defaultMode: "manual",
  },
  opsenBbnkb: {
    variableKey: "opsenBbnkb",
    label: "OPSEN BBNKB",
    category: "Pajak",
    description: "Pungutan tambahan OPSEN atas BBNKB (terpisah dari OPSEN PKB dan SWDKLLJ)",
    defaultMode: "manual",
  },
  pkb: {
    variableKey: "pkb",
    label: "PKB",
    category: "Pajak",
    description: "Pajak Kendaraan Bermotor pokok dari nilai dasar / STNK",
    defaultMode: "template_rule",
  },
  opsenPkb: {
    variableKey: "opsenPkb",
    label: "OPSEN PKB",
    category: "Pajak",
    description: "OPSEN Pajak Daerah atas PKB (independen terhadap SWDKLLJ dan OPSEN BBNKB)",
    defaultMode: "fixed",
  },
  swdkllj: {
    variableKey: "swdkllj",
    label: "SWDKLLJ",
    category: "Pajak",
    description: "Sumbangan Wajib Dana Kecelakaan Lalu Lintas Jalan (independen dari OPSEN)",
    defaultMode: "fixed",
  },
  penerbitanStnk: {
    variableKey: "penerbitanStnk",
    label: "Penerbitan STNK",
    category: "Samsat",
    description: "Biaya PNBP penerbitan STNK 5 tahunan / BBN / Mutasi",
    defaultMode: "fixed",
  },
  penerbitanTnkb: {
    variableKey: "penerbitanTnkb",
    label: "Penerbitan TNKB",
    category: "Samsat",
    description: "Biaya PNBP cetak plat nomor TNKB 5 tahunan / BBN / Mutasi",
    defaultMode: "fixed",
  },
};

export const NOMINAL_SOURCE_MODE_OPTIONS: ReadonlyArray<{
  value: GeneralNominalSourceMode;
  label: string;
}> = [
  { value: "manual", label: "Manual (Isi di Order)" },
  { value: "fixed", label: "Nominal Tetap (Rp)" },
  { value: "percentage_pkb", label: "Persentase (%) dari PKB" },
  { value: "percentage_njkb", label: "Persentase (%) dari NJKB" },
  { value: "template_rule", label: "Aturan Rumus Template" },
];

/**
 * Canonical mapper resolving an EstimationComponentRule (or id/ruleId pair) to its
 * General Cost Variable key when applicable. Returns undefined for overdue/derived
 * arrears components (e.g. `pkb-tertunggak`, `swdkllj-tertunggak`, `denda-*`) or
 * non-general components (`cetak-skp`, `etle`, `tarik-berkas`, `jasa`, etc.).
 */
export function resolveTemplateComponentGeneralVariableKey(candidate: {
  variableKey?: EstimationGeneralVariableKey;
  id?: string;
  ruleId?: string;
} | null | undefined): EstimationGeneralVariableKey | undefined {
  if (!candidate) return undefined;
  if (candidate.variableKey && GENERAL_COMPONENT_ORDER.includes(candidate.variableKey)) {
    return candidate.variableKey;
  }
  const id = String(candidate.id ?? "").trim().toLowerCase();
  const ruleId = String(candidate.ruleId ?? "").trim().toUpperCase();

  if (id === "bbn" || id === "bbnkb" || ruleId === "BBN_POKOK") return "bbnkb";
  if (id === "opsen-bbnkb" || ruleId === "OPSEN_BBNKB") return "opsenBbnkb";
  if (
    id === "pajak-baru" ||
    id === "pkb-baru" ||
    id === "pkb" ||
    ruleId === "PAJAK_BARU" ||
    ruleId === "PKB_BARU_BBN_MUTASI"
  ) {
    return "pkb";
  }
  if (id === "opsen-pkb" || ruleId === "OPSEN_PKB") return "opsenPkb";
  if (
    ruleId === "SWDKLLJ_PAJAK_BARU" ||
    id === "swdkllj-pajak-baru" ||
    id === "swdkllj-baru" ||
    id === "swdkllj-masuk" ||
    id === "swdkllj"
  ) {
    return "swdkllj";
  }
  if (id === "admin-stnk" || id === "penerbitan-stnk" || ruleId === "ADMIN_STNK") {
    return "penerbitanStnk";
  }
  if (id === "admin-tnkb" || id === "penerbitan-tnkb" || ruleId === "ADMIN_TNKB") {
    return "penerbitanTnkb";
  }
  return undefined;
}

function findTemplateComponentForGeneralKey(
  components: EstimationComponentRule[],
  key: EstimationGeneralVariableKey
): EstimationComponentRule | undefined {
  const byExplicit = components.find((c) => c.variableKey === key);
  if (byExplicit) return byExplicit;
  return components.find((c) => resolveTemplateComponentGeneralVariableKey(c) === key);
}

/**
 * Resolves the canonical 7 General Cost Components directly from an EstimationTemplateConfig
 * (`estimation_templates` single source of truth), preserving stored settings when present
 * and deriving clean defaults without entangling OPSEN and SWDKLLJ.
 */
export function resolveTemplateGeneralCostComponents(
  template: EstimationTemplateConfig | null | undefined
): GeneralCostComponentConfig[] {
  const existingList = Array.isArray(template?.generalCostComponents)
    ? template!.generalCostComponents
    : [];
  const existingMap = new Map<EstimationGeneralVariableKey, GeneralCostComponentConfig>();
  existingList.forEach((item) => {
    if (item && GENERAL_COMPONENT_ORDER.includes(item.variableKey)) {
      existingMap.set(item.variableKey, { ...item });
    }
  });

  const components = Array.isArray(template?.components) ? template!.components : [];
  const isAnnual = template?.serviceType === "Tahunan";

  return GENERAL_COMPONENT_ORDER.map((key) => {
    const stored = existingMap.get(key);
    const meta = GENERAL_COMPONENT_METADATA[key];
    const matchedComp = findTemplateComponentForGeneralKey(components, key);

    if (stored) {
      return {
        variableKey: key,
        isActive: Boolean(stored.isActive),
        showInForm: stored.showInForm ?? (matchedComp ? matchedComp.showInForm !== false : true),
        showInBreakdown: stored.showInBreakdown ?? (matchedComp ? matchedComp.showInBreakdown !== false : true),
        nominalSourceMode: stored.nominalSourceMode || meta.defaultMode,
        defaultValue: Math.max(0, Math.round(Number(stored.defaultValue ?? 0) || 0)),
        ratePercentage:
          stored.ratePercentage !== undefined && Number.isFinite(Number(stored.ratePercentage))
            ? Math.max(0, Number(stored.ratePercentage))
            : 0,
        includesInTotal: stored.includesInTotal !== false,
      };
    }

    const baseForm = matchedComp ? matchedComp.showInForm !== false : true;
    const baseBreakdown = matchedComp ? matchedComp.showInBreakdown !== false : true;

    if (key === "opsenPkb") {
      const nom = Math.max(
        0,
        Math.round(Number(template?.opsenPkbNominal ?? matchedComp?.defaultValue ?? 0) || 0)
      );
      const isAct = matchedComp ? matchedComp.isActive : nom > 0;
      const mode: GeneralNominalSourceMode =
        matchedComp?.nominalSourceMode || (nom > 0 ? "fixed" : matchedComp ? "template_rule" : "manual");
      return {
        variableKey: "opsenPkb",
        isActive: isAct,
        showInForm: baseForm,
        showInBreakdown: baseBreakdown,
        nominalSourceMode: mode,
        defaultValue: nom,
        ratePercentage: matchedComp?.ratePercentage ?? 0,
        includesInTotal: matchedComp ? matchedComp.includesInTotal : true,
      };
    }

    if (key === "opsenBbnkb") {
      const nom = Math.max(0, Math.round(Number(matchedComp?.defaultValue ?? 0) || 0));
      return {
        variableKey: "opsenBbnkb",
        isActive: matchedComp ? matchedComp.isActive : false,
        showInForm: baseForm,
        showInBreakdown: baseBreakdown,
        nominalSourceMode: matchedComp?.nominalSourceMode || (nom > 0 ? "fixed" : "manual"),
        defaultValue: nom,
        ratePercentage: matchedComp?.ratePercentage ?? 0,
        includesInTotal: matchedComp ? matchedComp.includesInTotal : true,
      };
    }

    if (key === "swdkllj") {
      const hasTplSwd = template?.swdklljPokok !== undefined && Number.isFinite(Number(template.swdklljPokok));
      const nom = Math.max(
        0,
        Math.round(Number(hasTplSwd ? template!.swdklljPokok : (matchedComp?.defaultValue ?? 0)) || 0)
      );
      const isAct = matchedComp ? matchedComp.isActive : hasTplSwd;
      return {
        variableKey: "swdkllj",
        isActive: isAct,
        showInForm: baseForm,
        showInBreakdown: baseBreakdown,
        nominalSourceMode: matchedComp?.nominalSourceMode || (isAct ? "fixed" : "manual"),
        defaultValue: nom,
        ratePercentage: matchedComp?.ratePercentage ?? 0,
        includesInTotal: matchedComp ? matchedComp.includesInTotal : true,
      };
    }

    if (key === "penerbitanStnk") {
      const hasAdmin =
        !isAnnual &&
        (Boolean(matchedComp) ||
          (typeof template?.adminStnk === "number" && template.adminStnk > 0));
      const nom = isAnnual
        ? 0
        : Math.max(0, Math.round(Number(template?.adminStnk ?? matchedComp?.defaultValue ?? 0) || 0));
      return {
        variableKey: "penerbitanStnk",
        isActive: matchedComp ? matchedComp.isActive : hasAdmin,
        showInForm: baseForm,
        showInBreakdown: baseBreakdown,
        nominalSourceMode: matchedComp?.nominalSourceMode || (hasAdmin ? "fixed" : "manual"),
        defaultValue: nom,
        ratePercentage: matchedComp?.ratePercentage ?? 0,
        includesInTotal: matchedComp ? matchedComp.includesInTotal : true,
      };
    }

    if (key === "penerbitanTnkb") {
      const hasAdmin =
        !isAnnual &&
        (Boolean(matchedComp) ||
          (typeof template?.adminTnkb === "number" && template.adminTnkb > 0));
      const nom = isAnnual
        ? 0
        : Math.max(0, Math.round(Number(template?.adminTnkb ?? matchedComp?.defaultValue ?? 0) || 0));
      return {
        variableKey: "penerbitanTnkb",
        isActive: matchedComp ? matchedComp.isActive : hasAdmin,
        showInForm: baseForm,
        showInBreakdown: baseBreakdown,
        nominalSourceMode: matchedComp?.nominalSourceMode || (hasAdmin ? "fixed" : "manual"),
        defaultValue: nom,
        ratePercentage: matchedComp?.ratePercentage ?? 0,
        includesInTotal: matchedComp ? matchedComp.includesInTotal : true,
      };
    }

    if (key === "bbnkb") {
      const nom = Math.max(0, Math.round(Number(matchedComp?.defaultValue ?? 0) || 0));
      return {
        variableKey: "bbnkb",
        isActive: matchedComp ? matchedComp.isActive : false,
        showInForm: baseForm,
        showInBreakdown: baseBreakdown,
        nominalSourceMode: matchedComp?.nominalSourceMode || (matchedComp ? "template_rule" : "manual"),
        defaultValue: nom,
        ratePercentage: matchedComp?.ratePercentage ?? 0,
        includesInTotal: matchedComp ? matchedComp.includesInTotal : true,
      };
    }

    // pkb
    const nom = Math.max(0, Math.round(Number(matchedComp?.defaultValue ?? 0) || 0));
    return {
      variableKey: "pkb",
      isActive: matchedComp ? matchedComp.isActive : Boolean(template),
      showInForm: baseForm,
      showInBreakdown: baseBreakdown,
      nominalSourceMode: matchedComp?.nominalSourceMode || (matchedComp ? "template_rule" : "manual"),
      defaultValue: nom,
      ratePercentage: matchedComp?.ratePercentage ?? 0,
      includesInTotal: matchedComp ? matchedComp.includesInTotal : true,
    };
  });
}

/**
 * Evaluates configured nominal amount for a single General Cost Component rule across all nominal modes.
 * Returns null when component is inactive or strictly in "manual" mode (unless caller injects a manual override).
 */
export function resolveGeneralComponentModeNominal(params: {
  config: GeneralCostComponentConfig;
  pkbBasis?: number;
  njkbBasis?: number;
  templateFallbackAmount?: number;
}): number | null {
  const { config, pkbBasis = 0, njkbBasis = 0, templateFallbackAmount } = params;
  if (!config || !config.isActive) return null;

  const mode = String(config.nominalSourceMode || "template_rule") as string;
  if (mode === "manual") {
    return null;
  }
  if (mode === "fixed") {
    return Math.max(0, Math.round(Number(config.defaultValue ?? 0) || 0));
  }
  if (mode === "percentage_pkb" || mode === "percentage" || mode === "percentage_njkb") {
    const rate = Math.max(0, Number(config.ratePercentage ?? 0) || 0);
    const pctSpec = createPercentageFormulaSpec(
      mode === "percentage_njkb" ? "njkb" : "pkb",
      rate
    );
    const evalRes = evaluateFormulaSpec(pctSpec, {
      pkbDasar: Math.max(0, pkbBasis),
      tahunTunggakan: 0,
      bulanTunggakan: 0,
      bulanKalender: 0,
      tahunMasaBerlakuStnk: 0,
      hariMasaBerlakuStnk: 0,
      njkb: Math.max(0, njkbBasis),
      isJabar: false,
      isFreePenalty: false,
      isFreeBbn: true,
      template: {
        id: "canonical-pct-eval",
        name: "Canonical Percentage Eval",
        serviceType: "Tahunan",
        vehicleType: "Mobil",
        koefisienDenda: 0.48,
        biayaJasa: 0,
        swdklljPokok: 0,
        dendaSwdklljPokok: 0,
        biayaCetakSkp: 0,
        components: [],
      },
      allComponents: [],
    });
    return evalRes.valid ? evalRes.value : 0;
  }
  // template_rule / formula
  const fallbackVal =
    templateFallbackAmount !== undefined ? templateFallbackAmount : config.defaultValue;
  return Math.max(0, Math.round(Number(fallbackVal ?? 0) || 0));
}

/**
 * Synchronizes 7 General Cost Components back into EstimationTemplateConfig fields & component rules
 * without cross-contaminating OPSEN and SWDKLLJ or altering unrelated formula rules.
 */
export function syncGeneralCostComponentsToTemplate(
  baseTemplate: EstimationTemplateConfig,
  generalCostComponents: GeneralCostComponentConfig[]
): EstimationTemplateConfig {
  const normalizedList = resolveTemplateGeneralCostComponents({
    ...baseTemplate,
    generalCostComponents,
  });
  const byKey = new Map<EstimationGeneralVariableKey, GeneralCostComponentConfig>();
  normalizedList.forEach((g) => byKey.set(g.variableKey, g));

  const nextComponents = (baseTemplate.components || []).map((comp) => {
    const next = { ...comp };
    const key = resolveTemplateComponentGeneralVariableKey(comp);

    if (key && byKey.has(key)) {
      const cfg = byKey.get(key)!;
      next.variableKey = key;
      next.nominalSourceMode = cfg.nominalSourceMode;
      next.isActive = cfg.isActive;
      next.includesInTotal = cfg.includesInTotal;
      next.showInForm = cfg.showInForm !== false;
      next.showInBreakdown = cfg.showInBreakdown !== false;
      if (cfg.ratePercentage !== undefined) {
        next.ratePercentage = cfg.ratePercentage;
      }
      if (key === "swdkllj" || key === "opsenPkb" || key === "penerbitanStnk" || key === "penerbitanTnkb" || key === "opsenBbnkb") {
        next.defaultValue = cfg.defaultValue;
      }
    }
    return next;
  });

  const opsenCfg = byKey.get("opsenPkb");
  const swdCfg = byKey.get("swdkllj");
  const stnkCfg = byKey.get("penerbitanStnk");
  const tnkbCfg = byKey.get("penerbitanTnkb");

  return {
    ...baseTemplate,
    components: nextComponents,
    generalCostComponents: normalizedList,
    ...(opsenCfg
      ? {
          opsenPkbNominal: opsenCfg.isActive && opsenCfg.nominalSourceMode !== "manual"
            ? opsenCfg.defaultValue
            : baseTemplate.opsenPkbNominal ?? opsenCfg.defaultValue,
        }
      : {}),
    ...(swdCfg ? { swdklljPokok: swdCfg.defaultValue } : {}),
    ...(stnkCfg && baseTemplate.serviceType !== "Tahunan"
      ? { adminStnk: stnkCfg.defaultValue }
      : {}),
    ...(tnkbCfg && baseTemplate.serviceType !== "Tahunan"
      ? { adminTnkb: tnkbCfg.defaultValue }
      : {}),
  };
}

export interface SamsatDraftSummarySource {
  biayaJasaR2: string;
  jasaR2Enabled: boolean;
  biayaJasaR4: string;
  jasaR4Enabled: boolean;
  biayaKhususR2: string;
  khususR2Enabled: boolean;
  biayaKhususR4: string;
  khususR4Enabled: boolean;
  biayaAntarSaja?: string;
  biayaJemputSaja?: string;
  biayaAntarJemput: string;
  antarJemputEnabled: boolean;
  antarJemputIncludesInTotal: boolean;
  antarJemputMode: string;
  nominalSwdkllj?: string;
  swdklljEnabled?: boolean;
  swdklljIncludesInTotal?: boolean;
  opsenR2Enabled?: boolean;
  opsenR4Enabled?: boolean;
  biayaLainnya: Array<{
    id: string;
    label: string;
    nominal: number;
    enabled: boolean;
    includesInTotal: boolean;
  }>;
  selectedComponents: Record<string, boolean>;
  selectedComponentsR2: Record<string, boolean>;
  componentIncludesInTotal: Record<string, boolean>;
  componentIncludesInTotalR2?: Record<string, boolean>;
}

function findSummaryRule(
  components: EstimationComponentRule[],
  kind: "SWDKLLJ_POKOK" | "CETAK_SKP" | "ADMIN_STNK" | "ADMIN_TNKB"
): EstimationComponentRule | undefined {
  if (kind === "SWDKLLJ_POKOK") {
    return components.find(
      (c) =>
        c.ruleId === "SWDKLLJ_PAJAK_BARU" ||
        c.id === "swdkllj-pajak-baru" ||
        c.id === "swdkllj-baru" ||
        c.id === "swdkllj-masuk"
    );
  }
  if (kind === "CETAK_SKP") {
    return components.find(
      (c) =>
        c.ruleId === "CETAK_SKP" ||
        c.id === "cetak-skp" ||
        c.id === "biaya-proses" ||
        c.id === "proses-dan-jasa"
    );
  }
  if (kind === "ADMIN_STNK") {
    return components.find((c) => c.ruleId === "ADMIN_STNK" || c.id === "admin-stnk");
  }
  return components.find((c) => c.ruleId === "ADMIN_TNKB" || c.id === "admin-tnkb");
}

/**
 * Independently computes Ringkasan Estimasi for a single vehicle type (Motor R2 or Mobil R4)
 * from its own parameters, component activation states, and national master prices.
 */
export function buildVehicleEstimationSummary(params: {
  vehicle: "Motor" | "Mobil";
  serviceName: string;
  supportsAdminStnkTnkb: boolean;
  vehicleDraft: VehicleDraftSummarySource;
  samsatDraft: SamsatDraftSummarySource;
  masterItems: SamsatCostItem[];
  templateRef?: EstimationTemplateConfig | null;
  mutasiPricesOverride?: Record<string, { r2?: string; r4?: string }>;
  pkbBasis?: number;
}): GeneralVehicleSummary {
  const {
    vehicle,
    supportsAdminStnkTnkb,
    vehicleDraft,
    samsatDraft,
    masterItems,
    mutasiPricesOverride,
    pkbBasis: inputPkbBasis = 0,
  } = params;
  const pkbBasis = Math.max(0, Number(inputPkbBasis) || 0);
  const isMotor = vehicle === "Motor";
  const vehicleLabel = isMotor ? "Motor (R2)" : "Mobil (R4)";
  const njkbMutasiMasuk = Math.max(0, parseInt(vehicleDraft.njkbMutasiMasuk || "0", 10) || 0);
  const njkbMutasiKeluar = Math.max(0, parseInt(vehicleDraft.njkbMutasiKeluar || "0", 10) || 0);

  const items: GeneralVehicleSummaryItem[] = [];

  // 1. Jasa Standar (vehicle-specific R2 vs R4)
  const jasaNominal = parseInt(isMotor ? samsatDraft.biayaJasaR2 : samsatDraft.biayaJasaR4, 10) || 0;
  const jasaEnabled = isMotor ? samsatDraft.jasaR2Enabled : samsatDraft.jasaR4Enabled;
  items.push({
    id: `jasa-standar-${vehicle.toLowerCase()}`,
    category: "JASA",
    categoryLabel: formatCategoryDisplayLabel("JASA"),
    name: `Biaya Jasa Standar (${vehicleLabel})`,
    nominal: jasaNominal,
    isActive: jasaEnabled,
    includesInTotal: true,
    description: "Proses standar pengurusan dokumen",
  });

  // 2. Pengurusan Khusus (mutually exclusive alternative with Jasa Standar in total)
  const khususNominal = parseInt(isMotor ? samsatDraft.biayaKhususR2 : samsatDraft.biayaKhususR4, 10) || 0;
  const khususEnabled = isMotor ? samsatDraft.khususR2Enabled : samsatDraft.khususR4Enabled;
  items.push({
    id: `jasa-khusus-${vehicle.toLowerCase()}`,
    category: "JASA",
    categoryLabel: formatCategoryDisplayLabel("JASA"),
    name: `Biaya Pengurusan Khusus (${vehicleLabel})`,
    nominal: khususNominal,
    isActive: khususEnabled,
    includesInTotal: khususEnabled && !jasaEnabled,
    description: jasaEnabled ? "Alternatif khusus (tidak digabung dengan Jasa Standar)" : "Penanganan kondisi atau berkas khusus",
  });

  // 3. Antar Jemput
  const antarJemputNominal = parseInt(samsatDraft.biayaAntarJemput, 10) || 0;
  items.push({
    id: "antar-jemput",
    category: "ADMIN",
    categoryLabel: formatCategoryDisplayLabel("ADMIN"),
    name: `Biaya Antar & Jemput (${samsatDraft.antarJemputMode})`,
    nominal: antarJemputNominal,
    isActive: samsatDraft.antarJemputEnabled,
    includesInTotal: samsatDraft.antarJemputIncludesInTotal,
    description: "Kurir penjemputan dan pengantaran berkas",
  });

  const generalComps = Array.isArray(vehicleDraft.generalCostComponents)
    ? vehicleDraft.generalCostComponents
    : null;
  const getGeneralCfg = (key: EstimationGeneralVariableKey) =>
    generalComps?.find((g) => g.variableKey === key);

  // 4. OPSEN PKB (Pajak Daerah — independent nominal & activation, never coupled to SWDKLLJ)
  const opsenGeneralCfg = getGeneralCfg("opsenPkb");
  const opsenEnabledForVehicle = isMotor
    ? (samsatDraft.opsenR2Enabled ?? opsenGeneralCfg?.isActive ?? true)
    : (samsatDraft.opsenR4Enabled ?? opsenGeneralCfg?.isActive ?? true);
  const opsenNominal = opsenGeneralCfg
    ? (resolveGeneralComponentModeNominal({
        config: opsenGeneralCfg,
        pkbBasis,
        njkbBasis: Math.max(njkbMutasiMasuk, njkbMutasiKeluar),
        templateFallbackAmount: Math.max(0, parseInt(vehicleDraft.opsenPkbNominal || "0", 10) || 0),
      }) ?? 0)
    : Math.max(0, parseInt(vehicleDraft.opsenPkbNominal || "0", 10) || 0);
  const opsenTemplateRule = vehicleDraft.components.find(
    (c) => c.ruleId === "OPSEN_PKB" || c.id === "opsen-pkb"
  );
  if (opsenNominal > 0) {
    items.push({
      id: "opsen-pkb",
      category: "PKB",
      categoryLabel: formatCategoryDisplayLabel("PKB"),
      name: "OPSEN PKB",
      nominal: opsenNominal,
      isActive: opsenGeneralCfg
        ? (opsenEnabledForVehicle && opsenGeneralCfg.isActive)
        : opsenTemplateRule
          ? (opsenEnabledForVehicle && opsenTemplateRule.isActive)
          : opsenEnabledForVehicle,
      includesInTotal: opsenGeneralCfg
        ? opsenGeneralCfg.includesInTotal
        : opsenTemplateRule
          ? opsenTemplateRule.includesInTotal
          : true,
    });
  }

  // 4B. OPSEN BBNKB (independen dari OPSEN PKB dan SWDKLLJ)
  const opsenBbnCfg = getGeneralCfg("opsenBbnkb");
  if (opsenBbnCfg && opsenBbnCfg.isActive) {
    const opsenBbnNominal =
      resolveGeneralComponentModeNominal({
        config: opsenBbnCfg,
        pkbBasis,
        njkbBasis: Math.max(njkbMutasiMasuk, njkbMutasiKeluar),
        templateFallbackAmount: opsenBbnCfg.defaultValue,
      }) ?? 0;
    if (opsenBbnNominal > 0 || opsenBbnCfg.nominalSourceMode !== "manual") {
      items.push({
        id: "opsen-bbnkb",
        category: "BBN",
        categoryLabel: formatCategoryDisplayLabel("BBN"),
        name: `OPSEN BBNKB (${vehicleLabel})`,
        nominal: opsenBbnNominal,
        isActive: opsenBbnCfg.isActive,
        includesInTotal: opsenBbnCfg.includesInTotal,
      });
    }
  }

  // 5. Mutasi Masuk & Mutasi Keluar (strictly vehicle-specific activation & national tariff)
  const activeMap = isMotor ? samsatDraft.selectedComponentsR2 : samsatDraft.selectedComponents;
  (["Mutasi Masuk", "Mutasi Keluar"] as const).forEach((cat) => {
    masterItems
      .filter((comp) => {
        const itemCat = String(comp.category || (comp as any).kategori || "").trim();
        return itemCat === cat && (getNationalActiveForVehicle(comp, vehicle) || Boolean(activeMap[comp.id]));
      })
      .forEach((comp) => {
        const isAct = Boolean(activeMap[comp.id]);
        const isInc = samsatDraft.componentIncludesInTotal[comp.id] ?? true;
        const draftOverrideRaw = isMotor
          ? mutasiPricesOverride?.[comp.id]?.r2
          : mutasiPricesOverride?.[comp.id]?.r4;
        const price =
          draftOverrideRaw !== undefined
            ? (parseInt(draftOverrideRaw, 10) || 0)
            : (getNationalPriceForVehicle(comp, vehicle) ?? 0);
        items.push({
          id: comp.id,
          category: cat,
          categoryLabel: formatCategoryDisplayLabel(cat),
          name: comp.name,
          nominal: price,
          isActive: isAct,
          includesInTotal: isInc,
        });
      });
  });

  // 6. Biaya Lainnya (Kustom)
  samsatDraft.biayaLainnya.forEach((bl) => {
    items.push({
      id: bl.id,
      category: "LAINNYA",
      categoryLabel: formatCategoryDisplayLabel("LAINNYA"),
      name: bl.label || "Biaya Lainnya",
      nominal: bl.nominal || 0,
      isActive: bl.enabled,
      includesInTotal: bl.includesInTotal,
    });
  });

  // 7. Fixed Vehicle Template Parameters & Component Rules (SWDKLLJ sepenuhnya independen dari OPSEN)
  const swdGeneralCfg = getGeneralCfg("swdkllj");
  const swdklljPokokNominal = swdGeneralCfg
    ? (resolveGeneralComponentModeNominal({
        config: swdGeneralCfg,
        pkbBasis,
        njkbBasis: Math.max(njkbMutasiMasuk, njkbMutasiKeluar),
        templateFallbackAmount: parseInt(vehicleDraft.swdklljPokok, 10) || 0,
      }) ?? 0)
    : (parseInt(vehicleDraft.swdklljPokok, 10) || 0);
  if (swdklljPokokNominal > 0) {
    const swdRule = findSummaryRule(vehicleDraft.components, "SWDKLLJ_POKOK");
    items.push({
      id: "swdkllj-pokok",
      category: "SWDKLLJ",
      categoryLabel: formatCategoryDisplayLabel("SWDKLLJ"),
      name: `SWDKLLJ Pokok (${vehicleLabel})`,
      nominal: swdklljPokokNominal,
      isActive: swdGeneralCfg ? swdGeneralCfg.isActive : (swdRule ? swdRule.isActive : true),
      includesInTotal: swdGeneralCfg ? swdGeneralCfg.includesInTotal : (swdRule ? swdRule.includesInTotal : true),
    });
  }

  const cetakSkpNominal = parseInt(vehicleDraft.biayaCetakSkp, 10) || 0;
  if (cetakSkpNominal > 0) {
    const skpRule = findSummaryRule(vehicleDraft.components, "CETAK_SKP");
    items.push({
      id: "cetak-skp",
      category: "ADMIN",
      categoryLabel: formatCategoryDisplayLabel("ADMIN"),
      name: `Proses dan ACC ID (${vehicleLabel})`,
      nominal: cetakSkpNominal,
      isActive: skpRule ? skpRule.isActive : true,
      includesInTotal: skpRule ? skpRule.includesInTotal : true,
    });
  }

  if (supportsAdminStnkTnkb) {
    const stnkGeneralCfg = getGeneralCfg("penerbitanStnk");
    const stnkNominal = stnkGeneralCfg
      ? (resolveGeneralComponentModeNominal({
          config: stnkGeneralCfg,
          pkbBasis,
          njkbBasis: Math.max(njkbMutasiMasuk, njkbMutasiKeluar),
          templateFallbackAmount: parseInt(vehicleDraft.adminStnk, 10) || 0,
        }) ?? 0)
      : (parseInt(vehicleDraft.adminStnk, 10) || 0);
    if (stnkNominal > 0) {
      const stnkRule = findSummaryRule(vehicleDraft.components, "ADMIN_STNK");
      items.push({
        id: "admin-stnk",
        category: "ADMIN",
        categoryLabel: formatCategoryDisplayLabel("ADMIN"),
        name: `Admin STNK PNBP (${vehicleLabel})`,
        nominal: stnkNominal,
        isActive: stnkGeneralCfg ? stnkGeneralCfg.isActive : (stnkRule ? stnkRule.isActive : true),
        includesInTotal: stnkGeneralCfg ? stnkGeneralCfg.includesInTotal : (stnkRule ? stnkRule.includesInTotal : true),
      });
    }
    const tnkbGeneralCfg = getGeneralCfg("penerbitanTnkb");
    const tnkbNominal = tnkbGeneralCfg
      ? (resolveGeneralComponentModeNominal({
          config: tnkbGeneralCfg,
          pkbBasis,
          njkbBasis: Math.max(njkbMutasiMasuk, njkbMutasiKeluar),
          templateFallbackAmount: parseInt(vehicleDraft.adminTnkb, 10) || 0,
        }) ?? 0)
      : (parseInt(vehicleDraft.adminTnkb, 10) || 0);
    if (tnkbNominal > 0) {
      const tnkbRule = findSummaryRule(vehicleDraft.components, "ADMIN_TNKB");
      items.push({
        id: "admin-tnkb",
        category: "ADMIN",
        categoryLabel: formatCategoryDisplayLabel("ADMIN"),
        name: `Admin TNKB / Plat PNBP (${vehicleLabel})`,
        nominal: tnkbNominal,
        isActive: tnkbGeneralCfg ? tnkbGeneralCfg.isActive : (tnkbRule ? tnkbRule.isActive : true),
        includesInTotal: tnkbGeneralCfg ? tnkbGeneralCfg.includesInTotal : (tnkbRule ? tnkbRule.includesInTotal : true),
      });
    }
  }

  // 8. Non-formula fixed / custom estimation component rules with explicit non-zero nominal
  const handledRuleIds = new Set([
    "SWDKLLJ_PAJAK_BARU",
    "CETAK_SKP",
    "ADMIN_STNK",
    "ADMIN_TNKB",
    "OPSEN_PKB",
    "JASA",
    "PROSES_DAN_JASA_MUTASI",
  ]);
  const handledComponentIds = new Set([
    "swdkllj-pajak-baru",
    "swdkllj-baru",
    "swdkllj-masuk",
    "cetak-skp",
    "admin-stnk",
    "admin-tnkb",
    "opsen-pkb",
    "opsen-bbnkb",
    "jasa",
    "proses-dan-jasa",
  ]);
  vehicleDraft.components.forEach((comp) => {
    if (handledComponentIds.has(comp.id)) return;
    if (comp.ruleId && (handledRuleIds.has(comp.ruleId) || PURE_FORMULA_ONLY_RULE_IDS.has(comp.ruleId))) {
      return;
    }
    const nominal = Math.max(0, Math.round(Number(comp.defaultValue) || 0));
    if (nominal <= 0) return;
    items.push({
      id: comp.id,
      category: comp.category,
      categoryLabel: formatCategoryDisplayLabel(comp.category),
      name: comp.name,
      nominal,
      isActive: comp.isActive,
      includesInTotal: comp.includesInTotal ?? true,
    });
  });

  const activeItems = items.filter((item) => item.isActive);
  const includedItems = activeItems.filter((item) => item.includesInTotal);
  const excludedItems = activeItems.filter((item) => !item.includesInTotal);
  const grandTotal = includedItems.reduce((sum, item) => sum + item.nominal, 0);

  return {
    vehicle,
    vehicleLabel,
    njkbMutasiMasuk,
    njkbMutasiKeluar,
    allItems: items,
    activeItems,
    includedItems,
    excludedItems,
    totalActiveCount: activeItems.length,
    includedCount: includedItems.length,
    excludedCount: excludedItems.length,
    grandTotal,
  };
}

export type TabBFieldSourceKind =
  | "manual"
  | "fixed"
  | "template_rule"
  | "percentage_pkb"
  | "percentage_njkb"
  | "database_samsat";

export interface TabBFieldDefinition {
  id: string;
  kind: "general" | "date" | "location" | "vehicle_input" | "service_fee";
  label: string;
  description: string;
  showInForm: boolean;
  sourceMode: TabBFieldSourceKind;
  sourceLabel: string;
  variableKey?: EstimationGeneralVariableKey;
  settingKey?: keyof ServiceFeeInputVisibilityConfig;
  defaultNominalR2?: number;
  defaultNominalR4?: number;
}

export const TAB_B_LOCATION_INPUT_DEFS: ReadonlyArray<{
  id: "samsatAsal" | "samsatTujuan";
  settingKey: "samsatAsalShowInForm" | "samsatTujuanShowInForm";
  label: string;
  desc: string;
}> = [
  {
    id: "samsatAsal",
    settingKey: "samsatAsalShowInForm",
    label: "Samsat Asal",
    desc: "Pilihan Samsat asal pengurusan berkas pada Form Buat Order & Simulasi",
  },
  {
    id: "samsatTujuan",
    settingKey: "samsatTujuanShowInForm",
    label: "Samsat Tujuan",
    desc: "Pilihan Samsat tujuan mutasi/kendaraan pada Form Buat Order & Simulasi",
  },
];

export const TAB_B_DATE_INPUT_DEFS: ReadonlyArray<{
  id: "pkbBerlakuSd" | "masaBerlakuStnk";
  settingKey: "pkbBerlakuSdShowInForm" | "masaBerlakuStnkShowInForm";
  label: string;
  desc: string;
}> = [
  {
    id: "pkbBerlakuSd",
    settingKey: "pkbBerlakuSdShowInForm",
    label: "Tanggal Berlaku PKB",
    desc: "Tanggal jatuh tempo PKB pada Form Buat Order",
  },
  {
    id: "masaBerlakuStnk",
    settingKey: "masaBerlakuStnkShowInForm",
    label: "Tanggal Berlaku STNK",
    desc: "Masa berlaku STNK 5 tahunan pada Form Buat Order",
  },
];

export const TAB_B_NJKB_INPUT_DEF = {
  id: "njkb" as const,
  settingKey: "njkbShowInForm" as const,
  label: "NJKB Kendaraan (Rp)",
  desc: "Nilai Jual Kendaraan Bermotor (input per kendaraan/order; tidak disimpan sebagai master global A3)",
};

export const TAB_B_SERVICE_FEE_INPUT_DEFS: ReadonlyArray<{
  id: "tarifJasa" | "antarSaja" | "jemputSaja" | "antarJemput";
  settingKey: keyof ServiceFeeInputVisibilityConfig;
  label: string;
  desc: string;
}> = [
  { id: "tarifJasa", settingKey: "tarifJasaShowInForm", label: "Tarif Jasa", desc: "Nominal jasa layanan pada Form Buat Order" },
  { id: "antarSaja", settingKey: "antarSajaShowInForm", label: "Antar Saja", desc: "Opsi layanan kurir Antar Saja" },
  { id: "jemputSaja", settingKey: "jemputSajaShowInForm", label: "Jemput Saja", desc: "Opsi layanan kurir Jemput Saja" },
  { id: "antarJemput", settingKey: "antarJemputShowInForm", label: "Antar Jemput", desc: "Opsi paket kurir Antar & Jemput" },
];

export function resolveTabBSourceLabel(mode: TabBFieldSourceKind): string {
  switch (mode) {
    case "fixed":
      return "Master Nominal";
    case "template_rule":
      return "Aturan Rumus (Template)";
    case "percentage_pkb":
      return "Persentase PKB";
    case "percentage_njkb":
      return "Persentase NJKB";
    case "database_samsat":
      return "Database Samsat";
    case "manual":
    default:
      return "Manual (Isi di Order)";
  }
}

/**
 * Canonical single source of field definitions shared by Tab B (Input Buat Order)
 * and Real-Time Simulation (Sandbox). Eliminates any duplicate hardcoded field lists.
 */
export function resolveTabBFieldDefinitions(params: {
  generalR4?: GeneralCostComponentConfig[];
  generalR2?: GeneralCostComponentConfig[];
  feeSettings?: ServiceFeeInputVisibilityConfig | null;
  templates?: { Mobil?: EstimationTemplateConfig | null; Motor?: EstimationTemplateConfig | null };
}): TabBFieldDefinition[] {
  const r4List =
    params.generalR4 && params.generalR4.length > 0
      ? params.generalR4
      : resolveTemplateGeneralCostComponents(params.templates?.Mobil);
  const r2List =
    params.generalR2 && params.generalR2.length > 0
      ? params.generalR2
      : resolveTemplateGeneralCostComponents(params.templates?.Motor);
  const feeVis: ServiceFeeInputVisibilityConfig =
    params.feeSettings ||
    params.templates?.Mobil?.serviceFeeInputSettings ||
    params.templates?.Motor?.serviceFeeInputSettings ||
    {};

  const fields: TabBFieldDefinition[] = [];

  for (const loc of TAB_B_LOCATION_INPUT_DEFS) {
    fields.push({
      id: loc.id,
      kind: "location",
      label: loc.label,
      description: loc.desc,
      showInForm: feeVis[loc.settingKey] !== false,
      sourceMode: "database_samsat",
      sourceLabel: resolveTabBSourceLabel("database_samsat"),
      settingKey: loc.settingKey,
    });
  }

  for (const varKey of GENERAL_COMPONENT_ORDER) {
    const meta = GENERAL_COMPONENT_METADATA[varKey];
    const r4Cfg = r4List.find((g) => g.variableKey === varKey);
    const r2Cfg = r2List.find((g) => g.variableKey === varKey);
    const showInForm = r4Cfg?.showInForm !== false && r2Cfg?.showInForm !== false;
    const rawMode = (r4Cfg?.nominalSourceMode || r2Cfg?.nominalSourceMode || "manual") as GeneralNominalSourceMode;
    fields.push({
      id: varKey,
      kind: "general",
      label: meta.label,
      description: meta.label,
      showInForm,
      sourceMode: rawMode,
      sourceLabel: resolveTabBSourceLabel(rawMode),
      variableKey: varKey,
      defaultNominalR4: Number(r4Cfg?.defaultValue ?? 0) || 0,
      defaultNominalR2: Number(r2Cfg?.defaultValue ?? 0) || 0,
    });
  }

  for (const dt of TAB_B_DATE_INPUT_DEFS) {
    fields.push({
      id: dt.id,
      kind: "date",
      label: dt.label,
      description: dt.desc,
      showInForm: feeVis[dt.settingKey] !== false,
      sourceMode: "manual",
      sourceLabel: resolveTabBSourceLabel("manual"),
      settingKey: dt.settingKey,
    });
  }

  fields.push({
    id: TAB_B_NJKB_INPUT_DEF.id,
    kind: "vehicle_input",
    label: TAB_B_NJKB_INPUT_DEF.label,
    description: TAB_B_NJKB_INPUT_DEF.desc,
    showInForm: feeVis[TAB_B_NJKB_INPUT_DEF.settingKey] !== false,
    sourceMode: "manual",
    sourceLabel: resolveTabBSourceLabel("manual"),
    settingKey: TAB_B_NJKB_INPUT_DEF.settingKey,
  });

  for (const fee of TAB_B_SERVICE_FEE_INPUT_DEFS) {
    fields.push({
      id: fee.id,
      kind: "service_fee",
      label: fee.label,
      description: fee.desc,
      showInForm: feeVis[fee.settingKey] !== false,
      sourceMode: "fixed",
      sourceLabel: resolveTabBSourceLabel("fixed"),
      settingKey: fee.settingKey,
    });
  }

  return fields;
}

export interface VehicleSimulationInput {
  pkbDasar: number;
  njkb?: number;
  tanggalJatuhTempo?: string;
  tanggalEstimasi?: string;
  tanggalBerlakuStnk?: string;
  programSamsat?: ProgramSamsat;
  freeBbn?: boolean;
  wilayahAsal?: string;
  wilayahTujuan?: string;
  provinsiAsal?: string;
  provinsiTujuan?: string;
  approvedRegionalRule?: import("./types").RegionalTaxRuleConfig | null;
  generalVariableOverrides?: Partial<Record<EstimationGeneralVariableKey, number>>;
}

export interface VehicleSimulationLineItem {
  id: string;
  name: string;
  category: string;
  amount: number;
  includesInTotal: boolean;
  showInBreakdown?: boolean;
  source: "engine" | "general_component" | "service_fee" | "mutasi";
}

export interface VehicleSimulationResult {
  vehicle: "Motor" | "Mobil";
  vehicleLabel: "Motor (R2)" | "Mobil (R4)";
  templateId: string;
  wilayahLabel: string;
  isUsingSampleServiceFees: boolean;
  durasiKeterlambatan: string;
  items: VehicleSimulationLineItem[];
  hiddenBreakdownItems: VehicleSimulationLineItem[];
  hiddenIncludedTotal: number;
  rawTaxAndMutasiSum: number;
  roundingDelta: number;
  totalPajakDanSamsat: number;
  totalJasaDanOperasional: number;
  grandTotal: number;
}

/**
 * Runs a full interactive R2 or R4 simulation strictly from the active template,
 * 7 General Cost Component rules, service operational config (without biayaData[0]),
 * and Mutasi prices (separating Origin/ASAL and Destination/TUJUAN overrides when provided).
 */
export function buildVehicleSimulationResult(params: {
  vehicle: "Motor" | "Mobil";
  serviceName: string;
  template: EstimationTemplateConfig;
  samsatDraft: SamsatDraftSummarySource;
  masterItems: SamsatCostItem[];
  mutasiPricesOverride?: Record<string, { r2?: string; r4?: string }>;
  mutasiPricesAsalOverride?: Record<string, { r2?: string; r4?: string }>;
  mutasiPricesTujuanOverride?: Record<string, { r2?: string; r4?: string }>;
  simulationInput: VehicleSimulationInput;
}): VehicleSimulationResult {
  const {
    vehicle,
    template,
    samsatDraft,
    masterItems,
    mutasiPricesOverride,
    mutasiPricesAsalOverride,
    mutasiPricesTujuanOverride,
    simulationInput,
  } = params;
  const isMotor = vehicle === "Motor";
  const vehicleLabel = isMotor ? "Motor (R2)" : "Mobil (R4)";
  const pkbDasar = Math.max(0, Math.round(Number(simulationInput.pkbDasar) || 0));
  const hasExplicitNjkb =
    simulationInput.njkb !== undefined &&
    simulationInput.njkb !== null &&
    Number.isFinite(Number(simulationInput.njkb)) &&
    Number(simulationInput.njkb) >= 0;
  const canonicalNjkb = resolveCanonicalNjkb({
    njkb: hasExplicitNjkb ? Number(simulationInput.njkb) : undefined,
    template,
  });
  const njkbInput = canonicalNjkb.njkb;
  const todayIso = getCanonicalWibTodayString();
  const tanggalJatuhTempo = simulationInput.tanggalJatuhTempo || todayIso;
  const tanggalEstimasi = simulationInput.tanggalEstimasi || todayIso;
  const programSamsat = simulationInput.programSamsat || "NORMAL";
  const wilayahAsal = (simulationInput.wilayahAsal || "").trim();
  const wilayahTujuan = (simulationInput.wilayahTujuan || "").trim() || wilayahAsal;

  const syncedTemplate = syncGeneralCostComponentsToTemplate(
    template,
    resolveTemplateGeneralCostComponents(template)
  );
  const generalComps = resolveTemplateGeneralCostComponents(syncedTemplate);
  const opsenEnabledForVehicle = isMotor
    ? (samsatDraft.opsenR2Enabled ?? true)
    : (samsatDraft.opsenR4Enabled ?? true);

  // Evaluate overrides for explicit percentage / fixed modes of the 7 general components
  const manualOverrides: Record<string, number> = {};
  const generalByKey = new Map<EstimationGeneralVariableKey, GeneralCostComponentConfig>();
  generalComps.forEach((g) => generalByKey.set(g.variableKey, g));

  const jasaNominalRaw = parseInt(isMotor ? samsatDraft.biayaJasaR2 : samsatDraft.biayaJasaR4, 10) || 0;
  const jasaEnabledEarly = isMotor ? samsatDraft.jasaR2Enabled : samsatDraft.jasaR4Enabled;
  const kurirBaseRaw = parseInt(samsatDraft.biayaAntarJemput, 10) || 0;
  const antarSajaRaw = samsatDraft.biayaAntarSaja !== undefined
    ? (parseInt(samsatDraft.biayaAntarSaja, 10) || 0)
    : kurirBaseRaw;
  const jemputSajaRaw = samsatDraft.biayaJemputSaja !== undefined
    ? (parseInt(samsatDraft.biayaJemputSaja, 10) || 0)
    : kurirBaseRaw;
  const opFeeResolved = resolveOperationalFee({
    metodeLayanan: samsatDraft.antarJemputMode === "Datang Langsung" ? "Datang Langsung" : "Antar Jemput",
    antarJemputMode: samsatDraft.antarJemputMode,
    feeConfig: {
      biayaAntarJemput: kurirBaseRaw,
      biayaAntarSaja: antarSajaRaw,
      biayaJemputSaja: jemputSajaRaw,
      antarJemputEnabled: samsatDraft.antarJemputEnabled,
    },
  });

  const engineResult = calculateEstimation(
    {
      pkbDasar,
      tanggalJatuhTempo,
      tanggalEstimasi,
      ...(simulationInput.tanggalBerlakuStnk
        ? { tanggalBerlakuStnk: simulationInput.tanggalBerlakuStnk }
        : {}),
      programSamsat,
      ...(simulationInput.freeBbn !== undefined ? { freeBbn: simulationInput.freeBbn } : {}),
      njkb: hasExplicitNjkb ? njkbInput : (njkbInput > 0 ? njkbInput : undefined),
      wilayahAsal,
      wilayahTujuan,
      ...(simulationInput.provinsiAsal ? { provinsiAsal: simulationInput.provinsiAsal } : {}),
      ...(simulationInput.provinsiTujuan ? { provinsiTujuan: simulationInput.provinsiTujuan } : {}),
      ...(simulationInput.approvedRegionalRule
        ? { approvedRegionalRule: simulationInput.approvedRegionalRule }
        : {}),
      manualValues: manualOverrides,
      ...(simulationInput.generalVariableOverrides
        ? { generalVariableOverrides: simulationInput.generalVariableOverrides }
        : {}),
      biayaJasaOverride: jasaEnabledEarly ? jasaNominalRaw : 0,
      biayaOperasionalOverride: opFeeResolved.isActive ? opFeeResolved.effectiveFee : 0,
    },
    syncedTemplate
  );

  const items: VehicleSimulationLineItem[] = [];
  const hiddenBreakdownItems: VehicleSimulationLineItem[] = [];
  let hiddenIncludedTotal = 0;
  const handledGeneralIds = new Set<string>();
  const seenItemIds = new Set<string>();
  const customFormulaById = new Map(
    (syncedTemplate.components || []).map((c) => [c.id, Boolean(c.customFormula)])
  );
  const showInBreakdownById = new Map(
    (syncedTemplate.components || []).map((c) => [c.id, c.showInBreakdown !== false])
  );
  let rawIncludedEngineAndGeneralSum = 0;

  const resolveManualOverrideIfApplicable = (
    cfg: GeneralCostComponentConfig | undefined,
    hasCustomFormula: boolean,
    fallbackAmt: number
  ): number => {
    if (!cfg || hasCustomFormula) return fallbackAmt;
    if (cfg.nominalSourceMode === "manual") {
      const ov = simulationInput.generalVariableOverrides?.[cfg.variableKey];
      if (typeof ov === "number" && Number.isFinite(ov) && ov >= 0) {
        return Math.round(ov);
      }
      return fallbackAmt;
    }
    return fallbackAmt;
  };

  const engineBbnPokokTotal = engineResult.items
    .filter(
      (it) =>
        it &&
        it.includesInTotal !== false &&
        (it.id === "bbn" || it.id === "bbnkb" || it.category === "BBN")
    )
    .reduce((sum, it) => sum + Math.max(0, Math.round(Number(it.amount) || 0)), 0);

  for (const item of engineResult.items) {
    if (item.category === "JASA" || item.category === "ACC_ID") continue;
    if (item.id === "opsen-pkb") {
      handledGeneralIds.add("opsen-pkb");
      if (!opsenEnabledForVehicle) continue;
    }

    let amount = item.amount;
    let includesInTotal = item.includesInTotal;
    let showInBreakdown = showInBreakdownById.get(item.id) ?? true;
    const hasCustomFormula = Boolean(customFormulaById.get(item.id));

    if (item.id === "opsen-pkb") {
      const cfg = generalByKey.get("opsenPkb");
      if (cfg) {
        if (!cfg.isActive) continue;
        if (!hasCustomFormula) {
          if (cfg.nominalSourceMode === "manual") {
            amount = resolveManualOverrideIfApplicable(cfg, hasCustomFormula, amount);
          } else {
            const resolved = resolveGeneralComponentModeNominal({
              config: cfg,
              pkbBasis: pkbDasar,
              njkbBasis: njkbInput,
              templateFallbackAmount: syncedTemplate.opsenPkbNominal ?? item.amount,
            });
            if (resolved !== null) amount = resolved;
          }
        }
        includesInTotal = cfg.includesInTotal;
        showInBreakdown = cfg.showInBreakdown !== false;
      }
    } else if (
      item.id === "swdkllj-pajak-baru" ||
      item.id === "swdkllj-baru" ||
      item.id === "swdkllj-masuk"
    ) {
      handledGeneralIds.add("swdkllj");
      const cfg = generalByKey.get("swdkllj");
      if (cfg && !cfg.isActive) continue;
      if (cfg) {
        if (!hasCustomFormula) {
          if (cfg.nominalSourceMode === "manual") {
            amount = resolveManualOverrideIfApplicable(cfg, hasCustomFormula, amount);
          } else if (cfg.nominalSourceMode === "percentage_pkb" || cfg.nominalSourceMode === "percentage_njkb" || cfg.nominalSourceMode === "fixed") {
            const resolved = resolveGeneralComponentModeNominal({
              config: cfg,
              pkbBasis: pkbDasar,
              njkbBasis: njkbInput,
              templateFallbackAmount: syncedTemplate.swdklljPokok,
            });
            if (resolved !== null) amount = resolved;
          }
        }
        includesInTotal = cfg.includesInTotal;
        showInBreakdown = cfg.showInBreakdown !== false;
      }
    } else if (item.id === "admin-stnk") {
      handledGeneralIds.add("penerbitanStnk");
      const cfg = generalByKey.get("penerbitanStnk");
      if (cfg) {
        if (!cfg.isActive) continue;
        if (!hasCustomFormula) {
          if (cfg.nominalSourceMode === "manual") {
            amount = resolveManualOverrideIfApplicable(cfg, hasCustomFormula, amount);
          } else {
            const resolved = resolveGeneralComponentModeNominal({
              config: cfg,
              pkbBasis: pkbDasar,
              njkbBasis: njkbInput,
              templateFallbackAmount: syncedTemplate.adminStnk ?? 0,
            });
            if (resolved !== null) amount = resolved;
          }
        }
        includesInTotal = cfg.includesInTotal;
        showInBreakdown = cfg.showInBreakdown !== false;
      }
    } else if (item.id === "admin-tnkb") {
      handledGeneralIds.add("penerbitanTnkb");
      const cfg = generalByKey.get("penerbitanTnkb");
      if (cfg) {
        if (!cfg.isActive) continue;
        if (!hasCustomFormula) {
          if (cfg.nominalSourceMode === "manual") {
            amount = resolveManualOverrideIfApplicable(cfg, hasCustomFormula, amount);
          } else {
            const resolved = resolveGeneralComponentModeNominal({
              config: cfg,
              pkbBasis: pkbDasar,
              njkbBasis: njkbInput,
              templateFallbackAmount: syncedTemplate.adminTnkb ?? 0,
            });
            if (resolved !== null) amount = resolved;
          }
        }
        includesInTotal = cfg.includesInTotal;
        showInBreakdown = cfg.showInBreakdown !== false;
      }
    } else if (item.id === "bbn") {
      handledGeneralIds.add("bbnkb");
      const cfg = generalByKey.get("bbnkb");
      if (cfg) {
        if (!cfg.isActive) continue;
        if (!hasCustomFormula) {
          if (cfg.nominalSourceMode === "manual") {
            amount = resolveManualOverrideIfApplicable(cfg, hasCustomFormula, amount);
          } else if (cfg.nominalSourceMode === "percentage_pkb" || cfg.nominalSourceMode === "percentage_njkb" || cfg.nominalSourceMode === "fixed") {
            const resolved = resolveGeneralComponentModeNominal({
              config: cfg,
              pkbBasis: pkbDasar,
              njkbBasis: njkbInput,
              templateFallbackAmount: item.amount,
            });
            if (resolved !== null) amount = resolved;
          }
        }
        includesInTotal = cfg.includesInTotal;
        showInBreakdown = cfg.showInBreakdown !== false;
      }
    } else if (item.id === "opsen-bbnkb" || item.id === "general-opsenBbnkb") {
      handledGeneralIds.add("opsenBbnkb");
      const cfg = generalByKey.get("opsenBbnkb");
      if (cfg) {
        if (!cfg.isActive) continue;
        const hasManualOpsenBbnOverride =
          cfg.nominalSourceMode === "manual" &&
          typeof simulationInput.generalVariableOverrides?.opsenBbnkb === "number" &&
          Number.isFinite(simulationInput.generalVariableOverrides.opsenBbnkb);
        if (!hasCustomFormula) {
          if (engineBbnPokokTotal <= 0 && !hasManualOpsenBbnOverride) {
            // Keputusan Pemilik Phase 2S-A #2: Total Opsen BBNKB = Rp0 jika transaksi tidak memiliki BBNKB Pokok
            amount = 0;
          } else if (cfg.nominalSourceMode === "manual") {
            amount = resolveManualOverrideIfApplicable(cfg, hasCustomFormula, amount);
          } else if (cfg.nominalSourceMode === "percentage_pkb" || cfg.nominalSourceMode === "percentage_njkb" || cfg.nominalSourceMode === "fixed") {
            const resolved = resolveGeneralComponentModeNominal({
              config: cfg,
              pkbBasis: pkbDasar,
              njkbBasis: njkbInput,
              templateFallbackAmount: item.amount,
            });
            if (resolved !== null) amount = resolved;
          }
        }
        includesInTotal = cfg.includesInTotal;
        showInBreakdown = cfg.showInBreakdown !== false;
      } else if (engineBbnPokokTotal <= 0) {
        amount = 0;
      }
    } else if (item.id === "pajak-baru" || item.id === "pkb-baru") {
      handledGeneralIds.add("pkb");
      const cfg = generalByKey.get("pkb");
      if (cfg) {
        if (!cfg.isActive) continue;
        if (!hasCustomFormula) {
          if (cfg.nominalSourceMode === "manual") {
            const ov = simulationInput.generalVariableOverrides?.pkb;
            if (typeof ov === "number" && Number.isFinite(ov) && ov >= 0) {
              amount = Math.round(ov);
            }
          } else if (cfg.nominalSourceMode === "percentage_pkb" || cfg.nominalSourceMode === "percentage_njkb" || cfg.nominalSourceMode === "fixed") {
            const resolved = resolveGeneralComponentModeNominal({
              config: cfg,
              pkbBasis: pkbDasar,
              njkbBasis: njkbInput,
              templateFallbackAmount: item.amount,
            });
            if (resolved !== null) amount = resolved;
          }
        }
        includesInTotal = cfg.includesInTotal;
        showInBreakdown = cfg.showInBreakdown !== false;
      }
    }

    if (includesInTotal) {
      rawIncludedEngineAndGeneralSum += amount;
    }

    if (!seenItemIds.has(item.id)) {
      const lineItem: VehicleSimulationLineItem = {
        id: item.id,
        name: item.name,
        category: formatCategoryDisplayLabel(item.category),
        amount,
        includesInTotal,
        showInBreakdown,
        source: "engine",
      };
      if (!showInBreakdown) {
        seenItemIds.add(item.id);
        if (includesInTotal && amount > 0) {
          hiddenIncludedTotal += amount;
        }
        if (amount > 0 || !includesInTotal || hasCustomFormula) {
          hiddenBreakdownItems.push(lineItem);
        }
      } else if (amount > 0 || !includesInTotal || hasCustomFormula) {
        seenItemIds.add(item.id);
        items.push(lineItem);
      }
    }
  }

  // Ensure any active non-manual or manual-overridden general component omitted by legacy templates (e.g., opsenBbnkb) is included
  for (const cfg of generalComps) {
    if (!cfg.isActive) continue;
    if (cfg.variableKey === "opsenPkb" && (!opsenEnabledForVehicle || handledGeneralIds.has("opsen-pkb"))) continue;
    if (cfg.variableKey === "opsenBbnkb" && handledGeneralIds.has("opsenBbnkb")) continue;
    if (
      cfg.variableKey === "opsenBbnkb" &&
      engineBbnPokokTotal <= 0 &&
      !(
        cfg.nominalSourceMode === "manual" &&
        typeof simulationInput.generalVariableOverrides?.opsenBbnkb === "number" &&
        Number.isFinite(simulationInput.generalVariableOverrides.opsenBbnkb)
      )
    ) {
      continue;
    }
    if (cfg.variableKey === "swdkllj" && handledGeneralIds.has("swdkllj")) continue;
    if (cfg.variableKey === "penerbitanStnk" && handledGeneralIds.has("penerbitanStnk")) continue;
    if (cfg.variableKey === "penerbitanTnkb" && handledGeneralIds.has("penerbitanTnkb")) continue;
    if (cfg.variableKey === "bbnkb" && handledGeneralIds.has("bbnkb")) continue;
    if (cfg.variableKey === "pkb" && handledGeneralIds.has("pkb")) continue;
    const manualOvVal =
      cfg.nominalSourceMode === "manual"
        ? simulationInput.generalVariableOverrides?.[cfg.variableKey]
        : undefined;
    const resolved =
      typeof manualOvVal === "number" && Number.isFinite(manualOvVal) && manualOvVal >= 0
        ? Math.round(manualOvVal)
        : (cfg.variableKey === "opsenBbnkb" || cfg.nominalSourceMode === "fixed" || cfg.nominalSourceMode === "percentage_pkb" || cfg.nominalSourceMode === "percentage_njkb")
          ? resolveGeneralComponentModeNominal({
              config: cfg,
              pkbBasis: pkbDasar,
              njkbBasis: njkbInput,
            })
          : null;
    if (resolved !== null && resolved > 0) {
      if (cfg.includesInTotal) {
        rawIncludedEngineAndGeneralSum += resolved;
      }
      const genId = `general-${cfg.variableKey}`;
      const lineItem: VehicleSimulationLineItem = {
        id: genId,
        name: GENERAL_COMPONENT_METADATA[cfg.variableKey].label,
        category: GENERAL_COMPONENT_METADATA[cfg.variableKey].category,
        amount: resolved,
        includesInTotal: cfg.includesInTotal,
        showInBreakdown: cfg.showInBreakdown !== false,
        source: "general_component",
      };
      if (!seenItemIds.has(genId)) {
        seenItemIds.add(genId);
        if (cfg.showInBreakdown !== false) {
          items.push(lineItem);
        } else {
          if (cfg.includesInTotal) {
            hiddenIncludedTotal += resolved;
          }
          hiddenBreakdownItems.push(lineItem);
        }
      }
    }
  }

  // Active Mutasi components strictly matching current vehicle, service & origin/destination Samsat
  const activeMap = isMotor ? samsatDraft.selectedComponentsR2 : samsatDraft.selectedComponents;
  const includeMap = (isMotor ? samsatDraft.componentIncludesInTotalR2 : undefined) ?? samsatDraft.componentIncludesInTotal;
  let rawIncludedMutasiSum = 0;
  (["Mutasi Masuk", "Mutasi Keluar"] as const).forEach((cat) => {
    const jurisdictionOverrideMap =
      cat === "Mutasi Keluar"
        ? (mutasiPricesAsalOverride ?? mutasiPricesOverride)
        : (mutasiPricesTujuanOverride ?? mutasiPricesOverride);
    masterItems
      .filter((comp) => {
        const itemCat = String(comp.category || (comp as any).kategori || "").trim();
        if (itemCat !== cat || !activeMap[comp.id]) return false;
        const scope = comp.vehicleScope;
        if (isMotor && scope === "Mobil") return false;
        if (!isMotor && scope === "Motor") return false;
        return true;
      })
      .forEach((comp) => {
        if (seenItemIds.has(comp.id)) return;
        const draftOverrideRaw = isMotor
          ? jurisdictionOverrideMap?.[comp.id]?.r2
          : jurisdictionOverrideMap?.[comp.id]?.r4;
        const price =
          draftOverrideRaw !== undefined
            ? (parseInt(draftOverrideRaw, 10) || 0)
            : (getNationalPriceForVehicle(comp, vehicle) ?? 0);
        const includesInTotal = includeMap[comp.id] ?? true;
        if (includesInTotal) {
          rawIncludedMutasiSum += price;
        }
        seenItemIds.add(comp.id);
        items.push({
          id: comp.id,
          name: comp.name,
          category: cat,
          amount: price,
          includesInTotal,
          showInBreakdown: true,
          source: "mutasi",
        });
      });
  });

  // Active regional biayaLainnya items (consistent with summary & BuatOrder)
  let rawIncludedBiayaLainnyaSum = 0;
  for (const extra of samsatDraft.biayaLainnya || []) {
    if (!extra || extra.enabled === false) continue;
    const label = String(extra.label || "").trim();
    const nominal = Math.max(0, Math.round(Number(extra.nominal) || 0));
    if (!label && nominal <= 0) continue;
    const includesInTotal = extra.includesInTotal !== false;
    if (includesInTotal) {
      rawIncludedBiayaLainnyaSum += nominal;
    }
    const extraId = `sim-lainnya-${extra.id || label.toLowerCase().replace(/\s+/g, "-")}`;
    if (!seenItemIds.has(extraId)) {
      seenItemIds.add(extraId);
      items.push({
        id: extraId,
        name: label || "Biaya Tambahan Wilayah",
        category: "Biaya Tambahan",
        amount: nominal,
        includesInTotal,
        source: "service_fee",
      });
    }
  }

  // Service operational fees (sample reference from active service ONLY, zero biayaData[0] leakage)
  const jasaNominal = parseInt(isMotor ? samsatDraft.biayaJasaR2 : samsatDraft.biayaJasaR4, 10) || 0;
  const jasaEnabled = isMotor ? samsatDraft.jasaR2Enabled : samsatDraft.jasaR4Enabled;
  let totalJasaDanOperasional = rawIncludedBiayaLainnyaSum;
  if (jasaEnabled && jasaNominal > 0) {
    totalJasaDanOperasional += jasaNominal;
    items.push({
      id: `sim-jasa-${vehicle.toLowerCase()}`,
      name: `Biaya Jasa Standar (${vehicleLabel})`,
      category: "Jasa",
      amount: jasaNominal,
      includesInTotal: true,
      source: "service_fee",
    });
  }

  if (opFeeResolved.isActive && opFeeResolved.effectiveFee > 0) {
    if (samsatDraft.antarJemputIncludesInTotal) {
      totalJasaDanOperasional += opFeeResolved.effectiveFee;
    }
    items.push({
      id: "sim-antar-jemput",
      name: `Biaya Operasional (${opFeeResolved.mode})`,
      category: "Operasional",
      amount: opFeeResolved.effectiveFee,
      includesInTotal: samsatDraft.antarJemputIncludesInTotal,
      source: "service_fee",
    });
  }

  // Apply configured kelipatanPembulatan consistently via canonical rounding policy
  const taxAndMutasiRaw = rawIncludedEngineAndGeneralSum + rawIncludedMutasiSum;
  const fullRawTotal = taxAndMutasiRaw + totalJasaDanOperasional;
  const roundingRes = applyUnifiedRoundingPolicy({
    rawSamsatTotal: taxAndMutasiRaw,
    rawGrandTotal: fullRawTotal,
    kelipatanPembulatan: syncedTemplate.kelipatanPembulatan,
    policy: "SEPARATE_SAMSAT_AND_GRAND",
  });
  const roundingIncrement = roundingRes.roundingIncrement;
  const roundedTaxAndMutasi = roundingRes.samsatTotal;
  const roundedGrandTotal = roundingRes.grandTotal;
  const roundingDelta = roundingRes.roundingDelta;
  if (roundingDelta > 0) {
    items.push({
      id: "pembulatan-rp1000",
      name: `Pembulatan Otomatis (Rp ${roundingIncrement.toLocaleString("id-ID")})`,
      category: "Pembulatan",
      amount: roundingDelta,
      includesInTotal: true,
      source: "engine",
    });
  }

  return {
    vehicle,
    vehicleLabel,
    templateId: syncedTemplate.id,
    wilayahLabel: wilayahTujuan,
    isUsingSampleServiceFees: true,
    durasiKeterlambatan: engineResult.durasiKeterlambatan,
    items,
    hiddenBreakdownItems,
    hiddenIncludedTotal,
    rawTaxAndMutasiSum: taxAndMutasiRaw,
    roundingDelta,
    totalPajakDanSamsat: roundedTaxAndMutasi,
    totalJasaDanOperasional,
    grandTotal: roundedGrandTotal,
  };
}
