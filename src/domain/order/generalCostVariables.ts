/**
 * Canonical General Cost Variables Foundation for Buat Order
 * Admin SUN89 — Biro Jasa Management System
 *
 * Prepares the 7 canonical cost variables bridging General Estimation Rules,
 * Buat Order, immutable Order Snapshots, Messenger (Stage 4), Admin Reconciliation (Stage 5),
 * and Finance without altering existing calculation formulas, payment flows, or OPDB schema.
 */

import type {
  EstimationResult,
  EstimationTemplateConfig,
  GeneralCostComponentConfig,
  KondisiBerkas,
  ProgramSamsat,
  WilayahAccId,
} from "../estimation/types";
import { calculateEstimation, resolveCanonicalNjkb } from "../estimation/estimationEngine";
import { resolveGeneralComponentModeNominal } from "../estimation/generalRulesHelpers";
import type { MessengerComponentProgress } from "../messenger/types";
import type { OrderCostBreakdownItem } from "../pricing/types";

export const GENERAL_COST_VARIABLE_KEYS = [
  "bbnkb",
  "opsenBbnkb",
  "pkb",
  "opsenPkb",
  "swdkllj",
  "penerbitanStnk",
  "penerbitanTnkb",
] as const;

export type GeneralCostVariableKey = (typeof GENERAL_COST_VARIABLE_KEYS)[number];

export type GeneralCostVehicleType = "R2" | "R4";

export type GeneralCostEstimatedSource = "general_rules" | "manual";

export type GeneralCostActualSource =
  | "messenger"
  | "admin_stage5"
  | "supervisor_stage6"
  | "manual"
  | "legacy_snapshot";

export interface GeneralCostVariableDefinition {
  key: GeneralCostVariableKey;
  label: string;
  code: string;
  canonicalItemId: string;
  category: "Pajak" | "Samsat";
  aliases: readonly string[];
}

export const GENERAL_COST_VARIABLE_LABELS: Record<GeneralCostVariableKey, string> = {
  bbnkb: "BBNKB",
  opsenBbnkb: "OPSEN BBNKB",
  pkb: "PKB",
  opsenPkb: "OPSEN PKB",
  swdkllj: "SWDKLLJ",
  penerbitanStnk: "Penerbitan STNK",
  penerbitanTnkb: "Penerbitan TNKB",
};

export const GENERAL_COST_VARIABLE_DEFINITIONS: Record<
  GeneralCostVariableKey,
  GeneralCostVariableDefinition
> = {
  bbnkb: {
    key: "bbnkb",
    label: "BBNKB",
    code: "BBN-01",
    canonicalItemId: "bbnkb",
    category: "Pajak",
    aliases: ["bbnkb", "bbn", "bbn-01", "bbn pokok", "bea balik nama"],
  },
  opsenBbnkb: {
    key: "opsenBbnkb",
    label: "OPSEN BBNKB",
    code: "OBBN-01",
    canonicalItemId: "opsen-bbnkb",
    category: "Pajak",
    aliases: ["opsenbbnkb", "opsen-bbnkb", "opsen bbnkb", "obbn-01"],
  },
  pkb: {
    key: "pkb",
    label: "PKB",
    code: "PKB-01",
    canonicalItemId: "pkb",
    category: "Pajak",
    aliases: ["pkb", "pkb-01", "pkb-02", "pajak-baru", "pajak baru", "pkb-tertunggak", "pkb tertunggak", "pkb-baru"],
  },
  opsenPkb: {
    key: "opsenPkb",
    label: "OPSEN PKB",
    code: "OPKB-01",
    canonicalItemId: "opsen-pkb",
    category: "Pajak",
    aliases: ["opsenpkb", "opsen-pkb", "opsen pkb", "opkb-01"],
  },
  swdkllj: {
    key: "swdkllj",
    label: "SWDKLLJ",
    code: "SWD-01",
    canonicalItemId: "swdkllj",
    category: "Pajak",
    aliases: [
      "swdkllj",
      "swd-01",
      "swd-02",
      "swdkllj-pajak-baru",
      "swdkllj pajak baru",
      "swdkllj-tertunggak",
      "swdkllj tertunggak",
      "swdkllj-baru",
      "swdkllj-masuk",
    ],
  },
  penerbitanStnk: {
    key: "penerbitanStnk",
    label: "Penerbitan STNK",
    code: "ADM-01",
    canonicalItemId: "penerbitan-stnk",
    category: "Samsat",
    aliases: ["penerbitanstnk", "penerbitan-stnk", "penerbitan stnk", "admin-stnk", "admin stnk", "adm-01"],
  },
  penerbitanTnkb: {
    key: "penerbitanTnkb",
    label: "Penerbitan TNKB",
    code: "ADM-02",
    canonicalItemId: "penerbitan-tnkb",
    category: "Samsat",
    aliases: ["penerbitantnkb", "penerbitan-tnkb", "penerbitan tnkb", "admin-tnkb", "admin tnkb", "adm-02"],
  },
};

export interface GeneralCostVariableEntry {
  key: GeneralCostVariableKey;
  label: string;
  vehicleType: GeneralCostVehicleType;
  estimatedAmount: number;
  estimatedSource: GeneralCostEstimatedSource;
  ruleStatus?: GeneralCostRuleStatus;
  includesInTotal?: boolean;
  isActive?: boolean;
  showInForm?: boolean;
  showInBreakdown?: boolean;
  nominalSourceMode?: string;
  actualAmount: number | null;
  actualSource: GeneralCostActualSource | null;
  isActualConfirmed: boolean;
  confirmedAt: string | null;
  confirmedBy: string | null;
  sourceRuleTemplateId: string | null;
  notes?: string;
}

export type GeneralCostRuleStatus = "CONFIGURED" | "ZERO_EXPLICIT" | "UNCONFIGURED";

export interface GeneralCostRuleResolutionItem {
  key: GeneralCostVariableKey;
  label: string;
  vehicleType: GeneralCostVehicleType;
  configuredAmount: number | null;
  status: GeneralCostRuleStatus;
  includesInTotal?: boolean;
  isActive?: boolean;
  showInForm?: boolean;
  showInBreakdown?: boolean;
  nominalSourceMode?: string;
  sourceRuleTemplateId: string | null;
  ruleUpdatedAt: string | null;
}

export type GeneralCostRuleResolutionMap = Record<
  GeneralCostVariableKey,
  GeneralCostRuleResolutionItem
>;

export interface GeneralCostFormFieldState {
  key: GeneralCostVariableKey;
  label: string;
  rawValue: string;
  isManualOverride: boolean;
  source: GeneralCostEstimatedSource;
  ruleStatus: GeneralCostRuleStatus;
  configuredAmount: number | null;
  effectiveAmount: number;
}

export type GeneralCostFormStateMap = Record<
  GeneralCostVariableKey,
  GeneralCostFormFieldState
>;

export interface OrderGeneralCostVariablesSnapshot {
  schemaVersion: 1;
  vehicleType: GeneralCostVehicleType;
  capturedAt: string;
  sourceRuleTemplateId: string | null;
  ruleUpdatedAt: string | null;
  items: Record<GeneralCostVariableKey, GeneralCostVariableEntry>;
}

export interface GeneralCostVariableInput {
  estimatedAmount?: number;
  estimatedSource?: GeneralCostEstimatedSource;
  actualAmount?: number | null;
  actualSource?: GeneralCostActualSource | null;
  isActualConfirmed?: boolean;
  confirmedAt?: string | null;
  confirmedBy?: string | null;
  notes?: string;
}

function normalizeLookupToken(value: unknown): string {
  return String(value ?? "")
    .trim()
    .toLowerCase()
    .replace(/[_\s]+/g, "-")
    .replace(/-+/g, "-");
}

/**
 * Validates that an amount is a non-negative integer Rupiah value.
 */
export function assertIntegerRupiah(value: unknown, fieldName = "nominal"): number {
  if (typeof value !== "number" || !Number.isFinite(value)) {
    throw new Error(`${fieldName} harus berupa angka valid.`);
  }
  if (!Number.isInteger(value)) {
    throw new Error(`${fieldName} harus berupa integer rupiah (tanpa desimal).`);
  }
  if (value < 0) {
    throw new Error(`${fieldName} tidak boleh bernilai negatif.`);
  }
  return value;
}

/**
 * Normalizes a non-negative currency input into an integer Rupiah value.
 * Throws on non-finite or negative values so silent underflow cannot slip through.
 */
export function normalizeIntegerRupiah(value: unknown, fieldName = "nominal"): number {
  if (value === undefined || value === null || value === "") return 0;
  const parsed = typeof value === "number" ? value : Number(String(value).trim());
  if (!Number.isFinite(parsed) || parsed < 0) {
    throw new Error(`${fieldName} harus berupa bilangan non-negatif yang valid.`);
  }
  return Math.round(parsed);
}

/**
 * Normalizes vehicle types ("Mobil", "Motor", "R4", "R2", etc.) into canonical R2 or R4.
 */
export function normalizeGeneralCostVehicleType(
  rawVehicleType?: string | null
): GeneralCostVehicleType {
  const norm = String(rawVehicleType || "").trim().toLowerCase();
  if (norm === "r2" || norm.includes("motor") || norm.includes("roda 2")) {
    return "R2";
  }
  if (norm === "r4" || norm.includes("mobil") || norm.includes("roda 4") || norm === "") {
    return "R4";
  }
  throw new Error(`Tipe kendaraan tidak dikenali untuk variabel biaya: '${rawVehicleType}'.`);
}

/**
 * Resolves a canonical GeneralCostVariableKey from any component key, itemId, code, or label alias.
 */
export function resolveGeneralCostVariableKeyFromCandidate(candidate: {
  variableKey?: unknown;
  key?: unknown;
  itemId?: unknown;
  componentId?: unknown;
  id?: unknown;
  code?: unknown;
  name?: unknown;
  label?: unknown;
}): GeneralCostVariableKey | null {
  const directKey = String(candidate.variableKey ?? candidate.key ?? "").trim();
  if ((GENERAL_COST_VARIABLE_KEYS as readonly string[]).includes(directKey)) {
    return directKey as GeneralCostVariableKey;
  }

  const tokens = [
    candidate.itemId,
    candidate.componentId,
    candidate.id,
    candidate.code,
    candidate.name,
    candidate.label,
  ]
    .map(normalizeLookupToken)
    .filter(Boolean);

  for (const key of GENERAL_COST_VARIABLE_KEYS) {
    const def = GENERAL_COST_VARIABLE_DEFINITIONS[key];
    const normalizedAliases = new Set(def.aliases.map(normalizeLookupToken));
    normalizedAliases.add(normalizeLookupToken(key));
    normalizedAliases.add(normalizeLookupToken(def.canonicalItemId));
    normalizedAliases.add(normalizeLookupToken(def.label));

    if (tokens.some((tok) => normalizedAliases.has(tok))) {
      return key;
    }
  }

  return null;
}

/**
 * Creates a single variable entry.
 * Guarantee: zero (`0`) is NEVER auto-treated as confirmed (`isActualConfirmed` stays `false`
 * unless explicitly confirmed by an operator/workflow).
 */
export function createGeneralCostVariableEntry(params: {
  key: GeneralCostVariableKey;
  vehicleType: GeneralCostVehicleType;
  estimatedAmount?: number;
  estimatedSource?: GeneralCostEstimatedSource;
  ruleStatus?: GeneralCostRuleStatus;
  includesInTotal?: boolean;
  isActive?: boolean;
  showInForm?: boolean;
  showInBreakdown?: boolean;
  nominalSourceMode?: string;
  actualAmount?: number | null;
  actualSource?: GeneralCostActualSource | null;
  isActualConfirmed?: boolean;
  confirmedAt?: string | null;
  confirmedBy?: string | null;
  sourceRuleTemplateId?: string | null;
  notes?: string;
}): GeneralCostVariableEntry {
  const def = GENERAL_COST_VARIABLE_DEFINITIONS[params.key];
  const estimatedAmount = assertIntegerRupiah(
    params.estimatedAmount ?? 0,
    `${def.label} (estimasi)`
  );
  const actualAmount =
    params.actualAmount === undefined || params.actualAmount === null
      ? null
      : assertIntegerRupiah(params.actualAmount, `${def.label} (aktual)`);

  // Zero must never automatically flip isActualConfirmed to true.
  const isActualConfirmed = params.isActualConfirmed === true;
  const resolvedRuleStatus: GeneralCostRuleStatus =
    params.ruleStatus ?? (estimatedAmount > 0 ? "CONFIGURED" : "ZERO_EXPLICIT");

  return {
    key: params.key,
    label: def.label,
    vehicleType: params.vehicleType,
    estimatedAmount,
    estimatedSource: params.estimatedSource === "manual" ? "manual" : "general_rules",
    ruleStatus: resolvedRuleStatus,
    ...(params.includesInTotal !== undefined ? { includesInTotal: params.includesInTotal } : {}),
    ...(params.isActive !== undefined ? { isActive: params.isActive } : {}),
    ...(params.showInForm !== undefined ? { showInForm: params.showInForm } : {}),
    ...(params.showInBreakdown !== undefined ? { showInBreakdown: params.showInBreakdown } : {}),
    ...(params.nominalSourceMode !== undefined ? { nominalSourceMode: params.nominalSourceMode } : {}),
    actualAmount,
    actualSource: params.actualSource ?? null,
    isActualConfirmed,
    confirmedAt: isActualConfirmed ? (params.confirmedAt ?? null) : null,
    confirmedBy: isActualConfirmed ? (params.confirmedBy ?? null) : null,
    sourceRuleTemplateId: params.sourceRuleTemplateId ?? null,
    ...(params.notes !== undefined ? { notes: params.notes } : {}),
  };
}

/**
 * Extracts initial General Rules estimates for R2 or R4 from an EstimationTemplateConfig.
 * Leaves `bbnkb` and `opsenBbnkb` at 0 (unconfirmed) unless defined in template components.
 */
export function extractGeneralRuleEstimatesFromTemplate(
  template: EstimationTemplateConfig | null | undefined
): Partial<Record<GeneralCostVariableKey, number>> {
  if (!template) return {};

  const components = Array.isArray(template.components) ? template.components : [];
  const findComponentValue = (key: GeneralCostVariableKey): number | undefined => {
    const matched = components.filter(
      (c) =>
        c &&
        c.isActive !== false &&
        resolveGeneralCostVariableKeyFromCandidate({
          id: c.id,
          code: c.code,
          name: c.name,
        }) === key
    );
    if (matched.length === 0) return undefined;
    const sum = matched.reduce((acc, c) => acc + normalizeIntegerRupiah(c.defaultValue ?? 0), 0);
    return sum;
  };

  const isAnnual = template.serviceType === "Tahunan";
  const stnkDefault =
    template.adminStnk !== undefined
      ? normalizeIntegerRupiah(template.adminStnk)
      : findComponentValue("penerbitanStnk") ?? (isAnnual ? 0 : template.vehicleType === "Motor" ? 100000 : 200000);
  const tnkbDefault =
    template.adminTnkb !== undefined
      ? normalizeIntegerRupiah(template.adminTnkb)
      : findComponentValue("penerbitanTnkb") ?? (isAnnual ? 0 : template.vehicleType === "Motor" ? 60000 : 100000);

  return {
    bbnkb: findComponentValue("bbnkb") ?? 0,
    opsenBbnkb: findComponentValue("opsenBbnkb") ?? 0,
    pkb: findComponentValue("pkb") ?? 0,
    opsenPkb:
      template.opsenPkbNominal !== undefined
        ? normalizeIntegerRupiah(template.opsenPkbNominal)
        : findComponentValue("opsenPkb") ?? 0,
    swdkllj:
      template.swdklljPokok !== undefined
        ? normalizeIntegerRupiah(template.swdklljPokok)
        : findComponentValue("swdkllj") ?? 0,
    penerbitanStnk: isAnnual ? 0 : stnkDefault,
    penerbitanTnkb: isAnnual ? 0 : tnkbDefault,
  };
}

/**
 * Builds an immutable snapshot of all 7 General Cost Variables for an Order.
 * Supports R2 & R4, General Rules vs manual sources, and decouples stored snapshot data
 * from later edits to General Estimation Rules templates.
 */
export function buildGeneralCostVariablesSnapshot(params: {
  vehicleType: string;
  template?: EstimationTemplateConfig | null;
  overrides?: Partial<Record<GeneralCostVariableKey, GeneralCostVariableInput>>;
  capturedAt?: string;
}): OrderGeneralCostVariablesSnapshot {
  const normalizedVehicle = normalizeGeneralCostVehicleType(params.vehicleType);
  const templateDefaults = extractGeneralRuleEstimatesFromTemplate(params.template);
  const sourceRuleTemplateId = params.template?.id ?? null;
  const ruleUpdatedAt = params.template?.updatedAt ?? null;
  const capturedAt = params.capturedAt || new Date().toISOString();

  const items = {} as Record<GeneralCostVariableKey, GeneralCostVariableEntry>;
  for (const key of GENERAL_COST_VARIABLE_KEYS) {
    const override = params.overrides?.[key];
    const hasManualEstimate =
      override?.estimatedAmount !== undefined || override?.estimatedSource === "manual";
    const estimatedAmount =
      override?.estimatedAmount !== undefined
        ? override.estimatedAmount
        : (templateDefaults[key] ?? 0);
    const estimatedSource: GeneralCostEstimatedSource =
      override?.estimatedSource ?? (hasManualEstimate ? "manual" : "general_rules");

    items[key] = createGeneralCostVariableEntry({
      key,
      vehicleType: normalizedVehicle,
      estimatedAmount,
      estimatedSource,
      actualAmount: override?.actualAmount ?? null,
      actualSource: override?.actualSource ?? null,
      isActualConfirmed: override?.isActualConfirmed === true,
      confirmedAt: override?.confirmedAt ?? null,
      confirmedBy: override?.confirmedBy ?? null,
      sourceRuleTemplateId: estimatedSource === "general_rules" ? sourceRuleTemplateId : null,
      notes: override?.notes,
    });
  }

  return {
    schemaVersion: 1,
    vehicleType: normalizedVehicle,
    capturedAt,
    sourceRuleTemplateId,
    ruleUpdatedAt,
    items,
  };
}

/**
 * Produces an isolated deep clone of an existing OrderGeneralCostVariablesSnapshot
 * so historical orders remain unaffected by rule changes or external object mutations.
 */
export function cloneGeneralCostVariablesSnapshot(
  snapshot: OrderGeneralCostVariablesSnapshot
): OrderGeneralCostVariablesSnapshot {
  const clonedItems = {} as Record<GeneralCostVariableKey, GeneralCostVariableEntry>;
  for (const key of GENERAL_COST_VARIABLE_KEYS) {
    clonedItems[key] = { ...snapshot.items[key] };
  }
  return {
    schemaVersion: snapshot.schemaVersion,
    vehicleType: snapshot.vehicleType,
    capturedAt: snapshot.capturedAt,
    sourceRuleTemplateId: snapshot.sourceRuleTemplateId,
    ruleUpdatedAt: snapshot.ruleUpdatedAt,
    items: clonedItems,
  };
}

/**
 * Records an explicit actual confirmation for a single cost variable without mutating
 * the initial `estimatedAmount` or `estimatedSource` captured at Buat Order.
 */
export function confirmGeneralCostVariableActual(
  snapshot: OrderGeneralCostVariablesSnapshot,
  params: {
    key: GeneralCostVariableKey;
    actualAmount: number;
    actualSource: GeneralCostActualSource;
    confirmedBy: string;
    confirmedAt?: string;
    notes?: string;
  }
): OrderGeneralCostVariablesSnapshot {
  const next = cloneGeneralCostVariablesSnapshot(snapshot);
  const existing = next.items[params.key];
  const validatedActual = assertIntegerRupiah(
    params.actualAmount,
    `${existing.label} (konfirmasi aktual)`
  );

  next.items[params.key] = {
    ...existing,
    actualAmount: validatedActual,
    actualSource: params.actualSource,
    isActualConfirmed: true,
    confirmedAt: params.confirmedAt || new Date().toISOString(),
    confirmedBy: params.confirmedBy,
    ...(params.notes !== undefined ? { notes: params.notes } : {}),
  };

  return next;
}

/**
 * Resolves the effective integer amount for Stage 4/5 & Finance projections.
 * Confirmed actual overrides unconfirmed/estimated amount; unconfirmed zero still falls back safely.
 */
export function resolveEffectiveGeneralCostAmount(entry: GeneralCostVariableEntry): number {
  if (entry.isActualConfirmed && entry.actualAmount !== null) {
    return entry.actualAmount;
  }
  if (entry.actualAmount !== null) {
    return entry.actualAmount;
  }
  return entry.estimatedAmount;
}

export interface ReconciledGeneralCostProjection {
  items: Record<GeneralCostVariableKey, GeneralCostVariableEntry>;
  estimatedTotal: number;
  effectiveTotal: number;
  confirmedKeys: GeneralCostVariableKey[];
  unconfirmedKeys: GeneralCostVariableKey[];
  deduplicatedExtraComponents: OrderCostBreakdownItem[];
}

/**
 * Reconciles Order snapshot general variables with OrderCostBreakdownItem[] and
 * Stage 4 MessengerComponentProgress without double counting components that represent
 * the same canonical GeneralCostVariableKey.
 */
export function reconcileGeneralCostSnapshotWithBreakdown(params: {
  snapshot: OrderGeneralCostVariablesSnapshot;
  breakdown?: ReadonlyArray<OrderCostBreakdownItem>;
  messengerComponentProgress?: Record<string, MessengerComponentProgress>;
  preferBreakdownOverMessenger?: boolean;
}): ReconciledGeneralCostProjection {
  const cloned = cloneGeneralCostVariablesSnapshot(params.snapshot);
  const extraComponents: OrderCostBreakdownItem[] = [];
  const seenExtraTokens = new Set<string>();
  const breakdownAuthoritativeKeys = new Set<GeneralCostVariableKey>();

  if (Array.isArray(params.breakdown)) {
    for (const bd of params.breakdown) {
      if (!bd) continue;
      const mappedKey = resolveGeneralCostVariableKeyFromCandidate(bd);
      if (mappedKey) {
        const current = cloned.items[mappedKey];
        const hasBreakdownActual = bd.actualCost !== undefined && bd.actualCost !== null;
        if (
          hasBreakdownActual &&
          (bd.isActualConfirmed === true || Boolean(params.preferBreakdownOverMessenger))
        ) {
          breakdownAuthoritativeKeys.add(mappedKey);
          cloned.items[mappedKey] = {
            ...current,
            actualAmount: normalizeIntegerRupiah(bd.actualCost, `${current.label} (breakdown actual)`),
            actualSource: params.preferBreakdownOverMessenger ? "admin_stage5" : (current.actualSource ?? "manual"),
            isActualConfirmed: true,
          };
        }
        continue;
      }

      const token = normalizeLookupToken(bd.itemId || bd.name);
      if (token && !seenExtraTokens.has(token)) {
        seenExtraTokens.add(token);
        extraComponents.push({ ...bd });
      }
    }
  }

  if (params.messengerComponentProgress && typeof params.messengerComponentProgress === "object") {
    for (const comp of Object.values(params.messengerComponentProgress)) {
      if (!comp) continue;
      const mappedKey = resolveGeneralCostVariableKeyFromCandidate({
        itemId: comp.componentId,
        code: comp.code,
        name: comp.name,
      });

      if (mappedKey) {
        if (breakdownAuthoritativeKeys.has(mappedKey)) {
          continue;
        }
        const current = cloned.items[mappedKey];
        const hasExplicitActual =
          comp.actualOrderPrice !== undefined && comp.actualOrderPrice !== null;
        if (hasExplicitActual || comp.isActualConfirmed === true) {
          const nextActual = hasExplicitActual
            ? normalizeIntegerRupiah(comp.actualOrderPrice, `${current.label} (messenger actual)`)
            : normalizeIntegerRupiah(comp.nominal ?? current.estimatedAmount);
          const nextConfirmed = comp.isActualConfirmed === true;
          cloned.items[mappedKey] = {
            ...current,
            actualAmount: nextActual,
            actualSource: "messenger",
            isActualConfirmed: nextConfirmed,
            confirmedAt: nextConfirmed ? (comp.completedAt ?? current.confirmedAt ?? null) : null,
          };
        }
        continue;
      }

      // Preserve non-variable custom/Samsat components once without duplicating
      if (comp.isActualConfirmed !== false || comp.actualOrderPrice !== undefined) {
        const token = normalizeLookupToken(comp.componentId || comp.name);
        if (token && !seenExtraTokens.has(token)) {
          seenExtraTokens.add(token);
          const amt = normalizeIntegerRupiah(comp.actualOrderPrice ?? comp.nominal ?? 0);
          extraComponents.push({
            itemId: comp.componentId,
            code: comp.code,
            name: comp.name,
            amount: normalizeIntegerRupiah(comp.masterPrice ?? comp.nominal ?? 0),
            actualCost: amt,
            source: "HargaDasarSamsat",
            isActualConfirmed: comp.isActualConfirmed === true,
            ...(comp.includesInTotal !== undefined ? { includesInTotal: comp.includesInTotal } : {}),
            ...(comp.isActive !== undefined ? { isActive: comp.isActive } : {}),
          });
        }
      }
    }
  }

  let estimatedTotal = 0;
  let effectiveTotal = 0;
  const confirmedKeys: GeneralCostVariableKey[] = [];
  const unconfirmedKeys: GeneralCostVariableKey[] = [];

  for (const key of GENERAL_COST_VARIABLE_KEYS) {
    const entry = cloned.items[key];
    const isIncluded = entry.isActive !== false && entry.includesInTotal !== false;
    if (isIncluded) {
      estimatedTotal += entry.estimatedAmount;
      effectiveTotal += resolveEffectiveGeneralCostAmount(entry);
    }
    if (entry.isActualConfirmed) {
      confirmedKeys.push(key);
    } else {
      unconfirmedKeys.push(key);
    }
  }

  return {
    items: cloned.items,
    estimatedTotal,
    effectiveTotal,
    confirmedKeys,
    unconfirmedKeys,
    deduplicatedExtraComponents: extraComponents,
  };
}

/**
 * Resolves the 7 General Cost Variable configurations from an EstimationTemplateConfig
 * (strictly R2 -> Motor or R4 -> Mobil) plus optional calculated/service overrides,
 * clearly distinguishing UNCONFIGURED from explicit Rp 0 (`ZERO_EXPLICIT`).
 */
export function resolveGeneralCostRulesForVehicle(params: {
  vehicleType: string;
  template?: EstimationTemplateConfig | null;
  calculatedPkbAmount?: number | null;
  hasExplicitPkbInput?: boolean;
  calculatedBbnkbAmount?: number | null;
  calculatedOpsenPkbAmount?: number | null;
  njkbInput?: number | null;
  opsenPkbFallbackNominal?: number | null;
  opsenPkbFallbackEnabled?: boolean;
  isOpsenEnabledInPricing?: boolean;
}): GeneralCostRuleResolutionMap {
  const vehicleType = normalizeGeneralCostVehicleType(params.vehicleType);
  const tpl = params.template ?? null;
  const sourceRuleTemplateId = tpl?.id ?? null;
  const ruleUpdatedAt = tpl?.updatedAt ?? null;
  const components = Array.isArray(tpl?.components) ? tpl.components : [];

  const findComponents = (key: GeneralCostVariableKey) =>
    components.filter(
      (c) =>
        c &&
        resolveGeneralCostVariableKeyFromCandidate({
          id: c.id,
          code: c.code,
          name: c.name,
        }) === key
    );

  const findGeneralConfig = (key: GeneralCostVariableKey): GeneralCostComponentConfig | undefined =>
    Array.isArray(tpl?.generalCostComponents)
      ? tpl.generalCostComponents.find((g) => g && g.variableKey === key)
      : undefined;

  const njkbBasis = resolveCanonicalNjkb({
    njkb: params.njkbInput,
    template: tpl,
  }).njkb;
  const pkbBasis =
    params.calculatedPkbAmount !== undefined && params.calculatedPkbAmount !== null
      ? Math.max(0, normalizeIntegerRupiah(params.calculatedPkbAmount))
      : 0;

  const makeItem = (
    key: GeneralCostVariableKey,
    configuredAmount: number | null,
    status: GeneralCostRuleStatus,
    includesInTotal = true,
    showInForm = true,
    showInBreakdown = true
  ): GeneralCostRuleResolutionItem => ({
    key,
    label: GENERAL_COST_VARIABLE_LABELS[key],
    vehicleType,
    configuredAmount,
    status,
    includesInTotal,
    showInForm,
    showInBreakdown,
    sourceRuleTemplateId,
    ruleUpdatedAt,
  });

  const applyExplicitGeneralConfigIfNeeded = (
    key: GeneralCostVariableKey,
    fallbackResolved: GeneralCostRuleResolutionItem
  ): GeneralCostRuleResolutionItem => {
    const compMatch = findComponents(key)[0];
    const gCfg = findGeneralConfig(key);
    const showInForm = gCfg?.showInForm ?? (compMatch ? compMatch.showInForm !== false : true);
    const showInBreakdown = gCfg?.showInBreakdown ?? (compMatch ? compMatch.showInBreakdown !== false : true);
    if (!gCfg) {
      return {
        ...fallbackResolved,
        isActive: compMatch ? compMatch.isActive !== false : true,
        showInForm,
        showInBreakdown,
      };
    }
    if (!gCfg.isActive) {
      return {
        ...makeItem(key, null, "UNCONFIGURED", gCfg.includesInTotal, showInForm, showInBreakdown),
        isActive: false,
        nominalSourceMode: gCfg.nominalSourceMode,
      };
    }
    if (gCfg.nominalSourceMode === "template_rule" || (gCfg.nominalSourceMode as string) === "formula") {
      return {
        ...fallbackResolved,
        includesInTotal: gCfg.includesInTotal,
        isActive: true,
        showInForm,
        showInBreakdown,
        nominalSourceMode: gCfg.nominalSourceMode,
      };
    }
    if (gCfg.nominalSourceMode === "manual") {
      if (key === "pkb" && params.hasExplicitPkbInput && params.calculatedPkbAmount !== undefined && params.calculatedPkbAmount !== null) {
        const val = normalizeIntegerRupiah(params.calculatedPkbAmount);
        return {
          ...makeItem(key, val, val > 0 ? "CONFIGURED" : "ZERO_EXPLICIT", gCfg.includesInTotal, showInForm, showInBreakdown),
          isActive: true,
          nominalSourceMode: gCfg.nominalSourceMode,
        };
      }
      if (key === "bbnkb" && params.calculatedBbnkbAmount !== undefined && params.calculatedBbnkbAmount !== null) {
        const val = normalizeIntegerRupiah(params.calculatedBbnkbAmount);
        return {
          ...makeItem(key, val, val > 0 ? "CONFIGURED" : "ZERO_EXPLICIT", gCfg.includesInTotal, showInForm, showInBreakdown),
          isActive: true,
          nominalSourceMode: gCfg.nominalSourceMode,
        };
      }
      return {
        ...makeItem(key, null, "UNCONFIGURED", gCfg.includesInTotal, showInForm, showInBreakdown),
        isActive: true,
        nominalSourceMode: gCfg.nominalSourceMode,
      };
    }
    const modeAmt = resolveGeneralComponentModeNominal({
      config: gCfg,
      pkbBasis,
      njkbBasis,
    });
    if (modeAmt === null) {
      return {
        ...makeItem(key, null, "UNCONFIGURED", gCfg.includesInTotal, showInForm, showInBreakdown),
        isActive: gCfg.isActive,
        nominalSourceMode: gCfg.nominalSourceMode,
      };
    }
    const effectiveConfiguredAmt = gCfg.includesInTotal === false ? 0 : modeAmt;
    return {
      ...makeItem(
        key,
        effectiveConfiguredAmt,
        modeAmt > 0 ? (gCfg.includesInTotal === false ? "ZERO_EXPLICIT" : "CONFIGURED") : "ZERO_EXPLICIT",
        gCfg.includesInTotal,
        showInForm,
        showInBreakdown
      ),
      isActive: gCfg.isActive,
      nominalSourceMode: gCfg.nominalSourceMode,
    };
  };

  if (!tpl) {
    const emptyMap = {} as GeneralCostRuleResolutionMap;
    for (const key of GENERAL_COST_VARIABLE_KEYS) {
      emptyMap[key] = makeItem(key, null, "UNCONFIGURED");
    }
    if (params.calculatedPkbAmount !== undefined && params.calculatedPkbAmount !== null && params.calculatedPkbAmount > 0) {
      emptyMap.pkb = makeItem("pkb", normalizeIntegerRupiah(params.calculatedPkbAmount), "CONFIGURED");
    }
    if (params.opsenPkbFallbackEnabled && params.isOpsenEnabledInPricing !== false) {
      const val = normalizeIntegerRupiah(params.opsenPkbFallbackNominal ?? 0);
      emptyMap.opsenPkb = makeItem("opsenPkb", val, val > 0 ? "CONFIGURED" : "ZERO_EXPLICIT");
    }
    return emptyMap;
  }

  // 1. bbnkb
  const bbnComps = findComponents("bbnkb").filter((c) => c.isActive !== false);
  let bbnItem: GeneralCostRuleResolutionItem;
  if (bbnComps.length === 0) {
    bbnItem = makeItem("bbnkb", null, "UNCONFIGURED");
  } else {
    const rawBbn =
      params.calculatedBbnkbAmount !== undefined && params.calculatedBbnkbAmount !== null
        ? normalizeIntegerRupiah(params.calculatedBbnkbAmount)
        : bbnComps.reduce((s, c) => s + normalizeIntegerRupiah(c.defaultValue ?? 0), 0);
    bbnItem = makeItem("bbnkb", rawBbn, rawBbn > 0 ? "CONFIGURED" : "ZERO_EXPLICIT");
  }

  // 2. opsenBbnkb
  const opsenBbnComps = findComponents("opsenBbnkb").filter((c) => c.isActive !== false);
  let opsenBbnItem: GeneralCostRuleResolutionItem;
  if (opsenBbnComps.length === 0) {
    opsenBbnItem = makeItem("opsenBbnkb", null, "UNCONFIGURED");
  } else {
    const rawOpsenBbn = opsenBbnComps.reduce(
      (s, c) => s + normalizeIntegerRupiah(c.defaultValue ?? 0),
      0
    );
    opsenBbnItem = makeItem(
      "opsenBbnkb",
      rawOpsenBbn,
      rawOpsenBbn > 0 ? "CONFIGURED" : "ZERO_EXPLICIT"
    );
  }

  // 3. pkb (respects active template rules + PKB vehicle input/calculation)
  const pkbComps = findComponents("pkb").filter((c) => c.isActive !== false);
  const templatePkbFixedSum = pkbComps.reduce(
    (s, c) => s + normalizeIntegerRupiah(c.defaultValue ?? 0),
    0
  );
  const calcPkb =
    params.calculatedPkbAmount !== undefined && params.calculatedPkbAmount !== null
      ? normalizeIntegerRupiah(params.calculatedPkbAmount)
      : null;
  let pkbItem: GeneralCostRuleResolutionItem;
  if (pkbComps.length === 0 && !params.hasExplicitPkbInput && !(calcPkb && calcPkb > 0)) {
    pkbItem = makeItem("pkb", null, "UNCONFIGURED");
  } else if (calcPkb !== null && (calcPkb > 0 || params.hasExplicitPkbInput)) {
    pkbItem = makeItem("pkb", calcPkb, calcPkb > 0 ? "CONFIGURED" : "ZERO_EXPLICIT");
  } else if (templatePkbFixedSum > 0) {
    pkbItem = makeItem("pkb", templatePkbFixedSum, "CONFIGURED");
  } else if (params.hasExplicitPkbInput) {
    pkbItem = makeItem("pkb", 0, "ZERO_EXPLICIT");
  } else {
    pkbItem = makeItem("pkb", null, "UNCONFIGURED");
  }

  // 4. opsenPkb
  const opsenCompsAll = findComponents("opsenPkb");
  const hasExplicitOpsenInactive =
    opsenCompsAll.length > 0 && opsenCompsAll.every((c) => c.isActive === false);
  const activeOpsenComps = opsenCompsAll.filter((c) => c.isActive !== false);
  let opsenPkbItem: GeneralCostRuleResolutionItem;
  if (hasExplicitOpsenInactive || params.isOpsenEnabledInPricing === false) {
    opsenPkbItem = makeItem("opsenPkb", null, "UNCONFIGURED");
  } else if (typeof tpl.opsenPkbNominal === "number" && Number.isFinite(tpl.opsenPkbNominal)) {
    const val = normalizeIntegerRupiah(tpl.opsenPkbNominal);
    opsenPkbItem = makeItem("opsenPkb", val, val > 0 ? "CONFIGURED" : "ZERO_EXPLICIT");
  } else if (params.opsenPkbFallbackEnabled) {
    const val = normalizeIntegerRupiah(params.opsenPkbFallbackNominal ?? 0);
    opsenPkbItem = makeItem("opsenPkb", val, val > 0 ? "CONFIGURED" : "ZERO_EXPLICIT");
  } else if (params.calculatedOpsenPkbAmount !== undefined && params.calculatedOpsenPkbAmount !== null) {
    const val = normalizeIntegerRupiah(params.calculatedOpsenPkbAmount);
    opsenPkbItem = makeItem("opsenPkb", val, val > 0 ? "CONFIGURED" : "ZERO_EXPLICIT");
  } else if (activeOpsenComps.length > 0) {
    const sum = activeOpsenComps.reduce((s, c) => s + normalizeIntegerRupiah(c.defaultValue ?? 0), 0);
    if (sum > 0) {
      opsenPkbItem = makeItem("opsenPkb", sum, "CONFIGURED");
    } else {
      opsenPkbItem = makeItem("opsenPkb", null, "UNCONFIGURED");
    }
  } else {
    opsenPkbItem = makeItem("opsenPkb", null, "UNCONFIGURED");
  }

  // 5. swdkllj
  const swdCompsAll = findComponents("swdkllj");
  const hasExplicitSwdInactive =
    swdCompsAll.length > 0 && swdCompsAll.every((c) => c.isActive === false);
  const activeSwdComps = swdCompsAll.filter((c) => c.isActive !== false);
  let swdItem: GeneralCostRuleResolutionItem;
  if (hasExplicitSwdInactive) {
    swdItem = makeItem("swdkllj", null, "UNCONFIGURED");
  } else if (typeof tpl.swdklljPokok === "number" && Number.isFinite(tpl.swdklljPokok)) {
    const val = normalizeIntegerRupiah(tpl.swdklljPokok);
    swdItem = makeItem("swdkllj", val, val > 0 ? "CONFIGURED" : "ZERO_EXPLICIT");
  } else if (activeSwdComps.length > 0) {
    const sum = activeSwdComps.reduce((s, c) => s + normalizeIntegerRupiah(c.defaultValue ?? 0), 0);
    swdItem = makeItem("swdkllj", sum, sum > 0 ? "CONFIGURED" : "ZERO_EXPLICIT");
  } else {
    swdItem = makeItem("swdkllj", null, "UNCONFIGURED");
  }

  // 6. penerbitanStnk
  const stnkCompsAll = findComponents("penerbitanStnk");
  const hasExplicitStnkInactive =
    stnkCompsAll.length > 0 && stnkCompsAll.every((c) => c.isActive === false);
  const activeStnkComps = stnkCompsAll.filter((c) => c.isActive !== false);
  const isAnnualTemplate = tpl.serviceType === "Tahunan";
  let stnkItem: GeneralCostRuleResolutionItem;
  if (hasExplicitStnkInactive) {
    stnkItem = makeItem("penerbitanStnk", null, "UNCONFIGURED");
  } else if (typeof tpl.adminStnk === "number" && Number.isFinite(tpl.adminStnk)) {
    const val = isAnnualTemplate ? 0 : normalizeIntegerRupiah(tpl.adminStnk);
    stnkItem = makeItem("penerbitanStnk", val, val > 0 ? "CONFIGURED" : "ZERO_EXPLICIT");
  } else if (activeStnkComps.length > 0) {
    const sum = activeStnkComps.reduce((s, c) => s + normalizeIntegerRupiah(c.defaultValue ?? 0), 0);
    stnkItem = makeItem("penerbitanStnk", sum, sum > 0 ? "CONFIGURED" : "ZERO_EXPLICIT");
  } else {
    stnkItem = makeItem("penerbitanStnk", null, "UNCONFIGURED");
  }

  // 7. penerbitanTnkb
  const tnkbCompsAll = findComponents("penerbitanTnkb");
  const hasExplicitTnkbInactive =
    tnkbCompsAll.length > 0 && tnkbCompsAll.every((c) => c.isActive === false);
  const activeTnkbComps = tnkbCompsAll.filter((c) => c.isActive !== false);
  let tnkbItem: GeneralCostRuleResolutionItem;
  if (hasExplicitTnkbInactive) {
    tnkbItem = makeItem("penerbitanTnkb", null, "UNCONFIGURED");
  } else if (typeof tpl.adminTnkb === "number" && Number.isFinite(tpl.adminTnkb)) {
    const val = isAnnualTemplate ? 0 : normalizeIntegerRupiah(tpl.adminTnkb);
    tnkbItem = makeItem("penerbitanTnkb", val, val > 0 ? "CONFIGURED" : "ZERO_EXPLICIT");
  } else if (activeTnkbComps.length > 0) {
    const sum = activeTnkbComps.reduce((s, c) => s + normalizeIntegerRupiah(c.defaultValue ?? 0), 0);
    tnkbItem = makeItem("penerbitanTnkb", sum, sum > 0 ? "CONFIGURED" : "ZERO_EXPLICIT");
  } else {
    tnkbItem = makeItem("penerbitanTnkb", null, "UNCONFIGURED");
  }

  return {
    bbnkb: applyExplicitGeneralConfigIfNeeded("bbnkb", bbnItem),
    opsenBbnkb: applyExplicitGeneralConfigIfNeeded("opsenBbnkb", opsenBbnItem),
    pkb: applyExplicitGeneralConfigIfNeeded("pkb", pkbItem),
    opsenPkb: params.isOpsenEnabledInPricing === false
      ? makeItem("opsenPkb", null, "UNCONFIGURED")
      : applyExplicitGeneralConfigIfNeeded("opsenPkb", opsenPkbItem),
    swdkllj: applyExplicitGeneralConfigIfNeeded("swdkllj", swdItem),
    penerbitanStnk: applyExplicitGeneralConfigIfNeeded("penerbitanStnk", stnkItem),
    penerbitanTnkb: applyExplicitGeneralConfigIfNeeded("penerbitanTnkb", tnkbItem),
  };
}

function buildFieldFromRule(rule: GeneralCostRuleResolutionItem): GeneralCostFormFieldState {
  const isConfigured = rule.status !== "UNCONFIGURED" && rule.configuredAmount !== null;
  const amount = isConfigured ? normalizeIntegerRupiah(rule.configuredAmount) : 0;
  return {
    key: rule.key,
    label: rule.label,
    rawValue: isConfigured ? String(amount) : "",
    isManualOverride: false,
    source: "general_rules",
    ruleStatus: rule.status,
    configuredAmount: rule.configuredAmount,
    effectiveAmount: amount,
  };
}

export function createInitialGeneralCostFormState(
  rules?: GeneralCostRuleResolutionMap
): GeneralCostFormStateMap {
  const map = {} as GeneralCostFormStateMap;
  for (const key of GENERAL_COST_VARIABLE_KEYS) {
    if (rules && rules[key]) {
      map[key] = buildFieldFromRule(rules[key]);
    } else {
      map[key] = {
        key,
        label: GENERAL_COST_VARIABLE_LABELS[key],
        rawValue: "",
        isManualOverride: false,
        source: "general_rules",
        ruleStatus: "UNCONFIGURED",
        configuredAmount: null,
        effectiveAmount: 0,
      };
    }
  }
  return map;
}

/**
 * Synchronizes Form Buat Order state against General Estimation Rules.
 * Preserves manual inputs (`isManualOverride === true`) across rerenders unless
 * `preserveManualOverrides` is explicitly false (e.g. intentional vehicle type change).
 */
export function syncGeneralCostFormState(params: {
  prevFields: GeneralCostFormStateMap;
  rules: GeneralCostRuleResolutionMap;
  preserveManualOverrides?: boolean;
}): GeneralCostFormStateMap {
  const preserveManual = params.preserveManualOverrides !== false;
  const next = {} as GeneralCostFormStateMap;
  let changed = false;

  for (const key of GENERAL_COST_VARIABLE_KEYS) {
    const prev = params.prevFields[key];
    const rule = params.rules[key];
    let resolvedField: GeneralCostFormFieldState;
    if (preserveManual && prev && prev.isManualOverride) {
      const effectiveAmount = prev.rawValue.trim() === "" ? 0 : normalizeIntegerRupiah(prev.rawValue);
      resolvedField = {
        ...prev,
        source: "manual",
        ruleStatus: rule.status,
        configuredAmount: rule.configuredAmount,
        effectiveAmount,
      };
    } else {
      resolvedField = buildFieldFromRule(rule);
    }
    next[key] = resolvedField;

    if (
      !prev ||
      prev.rawValue !== resolvedField.rawValue ||
      prev.isManualOverride !== resolvedField.isManualOverride ||
      prev.source !== resolvedField.source ||
      prev.ruleStatus !== resolvedField.ruleStatus ||
      prev.configuredAmount !== resolvedField.configuredAmount ||
      prev.effectiveAmount !== resolvedField.effectiveAmount
    ) {
      changed = true;
    }
  }

  return changed ? next : params.prevFields;
}

/**
 * Applies an operator edit to a General Cost Variable field, switching its provenance to `manual`.
 */
export function applyManualGeneralCostEdit(
  prevFields: GeneralCostFormStateMap,
  key: GeneralCostVariableKey,
  rawDigitsOrText: string
): GeneralCostFormStateMap {
  const digits = String(rawDigitsOrText ?? "")
    .replace(/[^0-9]/g, "")
    .replace(/^0+(?=\d)/, "");
  const existing = prevFields[key];
  const hasConfiguredRule =
    existing.ruleStatus !== "UNCONFIGURED" && existing.configuredAmount !== null;
  const isBlank = digits === "";
  const effectiveAmount = isBlank
    ? hasConfiguredRule
      ? normalizeIntegerRupiah(existing.configuredAmount)
      : 0
    : normalizeIntegerRupiah(digits);

  return {
    ...prevFields,
    [key]: {
      ...existing,
      rawValue: digits,
      isManualOverride: true,
      source: isBlank ? "general_rules" : "manual",
      effectiveAmount,
    },
  };
}

export function resetGeneralCostFieldToRule(
  prevFields: GeneralCostFormStateMap,
  key: GeneralCostVariableKey,
  rules: GeneralCostRuleResolutionMap
): GeneralCostFormStateMap {
  return {
    ...prevFields,
    [key]: buildFieldFromRule(rules[key]),
  };
}

export interface GeneralCostManualOverrideEntry {
  rawValue: string;
  effectiveAmount: number;
}

export interface GeneralCostPersistenceState {
  activeVehicleType: GeneralCostVehicleType;
  activeServiceKey: string;
  byVehicleAndService: Record<
    string,
    Partial<Record<GeneralCostVariableKey, GeneralCostManualOverrideEntry>>
  >;
  byService: Record<
    string,
    Partial<Record<GeneralCostVariableKey, GeneralCostManualOverrideEntry>>
  >;
  byVehicle: Partial<
    Record<
      GeneralCostVehicleType,
      Partial<Record<GeneralCostVariableKey, GeneralCostManualOverrideEntry>>
    >
  >;
  latestManualByKey: Partial<Record<GeneralCostVariableKey, GeneralCostManualOverrideEntry>>;
  fields: GeneralCostFormStateMap;
}

export function normalizeGeneralCostServiceKey(serviceKey?: string | null): string {
  const trimmed = String(serviceKey ?? "").trim();
  return trimmed || "__default__";
}

function buildGeneralCostContextKey(
  vehicleType: GeneralCostVehicleType,
  serviceKey: string
): string {
  return `${vehicleType}::${serviceKey}`;
}

function buildManualFieldFromEntry(
  key: GeneralCostVariableKey,
  entry: GeneralCostManualOverrideEntry,
  rule: GeneralCostRuleResolutionItem
): GeneralCostFormFieldState {
  const hasExplicitRaw = entry.rawValue.trim() !== "";
  const isConfiguredRule = rule.status !== "UNCONFIGURED" && rule.configuredAmount !== null;
  return {
    key,
    label: GENERAL_COST_VARIABLE_LABELS[key],
    rawValue: entry.rawValue,
    isManualOverride: true,
    source: hasExplicitRaw ? "manual" : "general_rules",
    ruleStatus: rule.status,
    configuredAmount: rule.configuredAmount,
    effectiveAmount: hasExplicitRaw
      ? entry.effectiveAmount
      : isConfiguredRule
        ? normalizeIntegerRupiah(rule.configuredAmount)
        : 0,
  };
}

function areFieldMapsEqual(
  a: GeneralCostFormStateMap,
  b: GeneralCostFormStateMap
): boolean {
  for (const key of GENERAL_COST_VARIABLE_KEYS) {
    const fa = a[key];
    const fb = b[key];
    if (
      !fa ||
      !fb ||
      fa.rawValue !== fb.rawValue ||
      fa.isManualOverride !== fb.isManualOverride ||
      fa.source !== fb.source ||
      fa.ruleStatus !== fb.ruleStatus ||
      fa.configuredAmount !== fb.configuredAmount ||
      fa.effectiveAmount !== fb.effectiveAmount
    ) {
      return false;
    }
  }
  return true;
}

function resolveFieldsWithPersistence(params: {
  vehicleType: GeneralCostVehicleType;
  serviceKey: string;
  byVehicleAndService: GeneralCostPersistenceState["byVehicleAndService"];
  byService: GeneralCostPersistenceState["byService"];
  byVehicle: GeneralCostPersistenceState["byVehicle"];
  latestManualByKey: GeneralCostPersistenceState["latestManualByKey"];
  rules: GeneralCostRuleResolutionMap;
}): GeneralCostFormStateMap {
  const ctxKey = buildGeneralCostContextKey(params.vehicleType, params.serviceKey);
  const ctxOverrides = params.byVehicleAndService[ctxKey];
  const next = {} as GeneralCostFormStateMap;

  for (const key of GENERAL_COST_VARIABLE_KEYS) {
    const rule = params.rules[key];
    // Isolate manual overrides strictly to the matching (vehicleType, serviceKey) context
    // so changing vehicle or service never carries stale manual amounts across contexts.
    const overrideEntry = ctxOverrides?.[key];
    next[key] = overrideEntry
      ? buildManualFieldFromEntry(key, overrideEntry, rule)
      : buildFieldFromRule(rule);
  }
  return next;
}

/**
 * Initializes separated manual-override memory + live field state for General Cost Variables.
 */
export function createGeneralCostPersistenceState(params: {
  vehicleType: string;
  serviceKey?: string | null;
  rules: GeneralCostRuleResolutionMap;
}): GeneralCostPersistenceState {
  const activeVehicleType = normalizeGeneralCostVehicleType(params.vehicleType);
  const activeServiceKey = normalizeGeneralCostServiceKey(params.serviceKey);
  return {
    activeVehicleType,
    activeServiceKey,
    byVehicleAndService: {},
    byService: {},
    byVehicle: {},
    latestManualByKey: {},
    fields: createInitialGeneralCostFormState(params.rules),
  };
}

/**
 * Records a manual operator edit for a General Cost Variable in context-specific
 * (`vehicle + service`), service-specific, vehicle-specific, and latest fallback memory so
 * vehicle/service switches never discard manual entries and returning restores prior edits.
 */
export function editGeneralCostPersistenceField(
  prevState: GeneralCostPersistenceState,
  key: GeneralCostVariableKey,
  rawDigitsOrText: string,
  options?: { vehicleType?: string; serviceKey?: string | null }
): GeneralCostPersistenceState {
  const vehicleType = options?.vehicleType
    ? normalizeGeneralCostVehicleType(options.vehicleType)
    : prevState.activeVehicleType;
  const serviceKey =
    options?.serviceKey !== undefined
      ? normalizeGeneralCostServiceKey(options.serviceKey)
      : prevState.activeServiceKey;
  const ctxKey = buildGeneralCostContextKey(vehicleType, serviceKey);

  const nextFields = applyManualGeneralCostEdit(prevState.fields, key, rawDigitsOrText);
  const updatedField = nextFields[key];
  const entry: GeneralCostManualOverrideEntry = {
    rawValue: updatedField.rawValue,
    effectiveAmount: updatedField.effectiveAmount,
  };

  return {
    activeVehicleType: vehicleType,
    activeServiceKey: serviceKey,
    byVehicleAndService: {
      ...prevState.byVehicleAndService,
      [ctxKey]: {
        ...(prevState.byVehicleAndService[ctxKey] || {}),
        [key]: entry,
      },
    },
    byService: {
      ...prevState.byService,
      [serviceKey]: {
        ...(prevState.byService[serviceKey] || {}),
        [key]: entry,
      },
    },
    byVehicle: {
      ...prevState.byVehicle,
      [vehicleType]: {
        ...(prevState.byVehicle[vehicleType] || {}),
        [key]: entry,
      },
    },
    latestManualByKey: {
      ...prevState.latestManualByKey,
      [key]: entry,
    },
    fields: nextFields,
  };
}

/**
 * Syncs live General Cost fields against newly computed General Rules across rerenders,
 * R2 <-> R4 switches, and service changes without ever discarding manual overrides.
 */
export function syncGeneralCostPersistenceState(params: {
  prevState: GeneralCostPersistenceState;
  vehicleType: string;
  serviceKey?: string | null;
  rules: GeneralCostRuleResolutionMap;
}): GeneralCostPersistenceState {
  const nextVehicleType = normalizeGeneralCostVehicleType(params.vehicleType);
  const nextServiceKey = normalizeGeneralCostServiceKey(params.serviceKey);
  const nextFields = resolveFieldsWithPersistence({
    vehicleType: nextVehicleType,
    serviceKey: nextServiceKey,
    byVehicleAndService: params.prevState.byVehicleAndService,
    byService: params.prevState.byService,
    byVehicle: params.prevState.byVehicle,
    latestManualByKey: params.prevState.latestManualByKey,
    rules: params.rules,
  });

  if (
    params.prevState.activeVehicleType === nextVehicleType &&
    params.prevState.activeServiceKey === nextServiceKey &&
    areFieldMapsEqual(params.prevState.fields, nextFields)
  ) {
    return params.prevState;
  }

  return {
    ...params.prevState,
    activeVehicleType: nextVehicleType,
    activeServiceKey: nextServiceKey,
    fields: nextFields,
  };
}

/**
 * Clears the manual override for a single variable and restores its active General Rule value.
 */
export function resetSingleGeneralCostPersistenceField(
  prevState: GeneralCostPersistenceState,
  key: GeneralCostVariableKey,
  rules: GeneralCostRuleResolutionMap
): GeneralCostPersistenceState {
  const activeCtxKey = buildGeneralCostContextKey(
    prevState.activeVehicleType,
    prevState.activeServiceKey
  );
  const nextByVehicleAndService: GeneralCostPersistenceState["byVehicleAndService"] = {
    ...prevState.byVehicleAndService,
  };
  if (nextByVehicleAndService[activeCtxKey]) {
    const { [key]: _removed, ...rest } = nextByVehicleAndService[activeCtxKey]!;
    if (Object.keys(rest).length > 0) {
      nextByVehicleAndService[activeCtxKey] = rest;
    } else {
      delete nextByVehicleAndService[activeCtxKey];
    }
  }
  const nextByService: GeneralCostPersistenceState["byService"] = {
    ...prevState.byService,
  };
  if (nextByService[prevState.activeServiceKey]) {
    const { [key]: _removed, ...rest } = nextByService[prevState.activeServiceKey]!;
    if (Object.keys(rest).length > 0) {
      nextByService[prevState.activeServiceKey] = rest;
    } else {
      delete nextByService[prevState.activeServiceKey];
    }
  }
  const nextByVehicle: GeneralCostPersistenceState["byVehicle"] = {
    ...prevState.byVehicle,
  };
  const activeVehMap = nextByVehicle[prevState.activeVehicleType];
  if (activeVehMap) {
    const { [key]: _removed, ...rest } = activeVehMap;
    if (Object.keys(rest).length > 0) {
      nextByVehicle[prevState.activeVehicleType] = rest;
    } else {
      delete nextByVehicle[prevState.activeVehicleType];
    }
  }
  const { [key]: _removedLatest, ...nextLatest } = prevState.latestManualByKey;
  const nextFields = resolveFieldsWithPersistence({
    vehicleType: prevState.activeVehicleType,
    serviceKey: prevState.activeServiceKey,
    byVehicleAndService: nextByVehicleAndService,
    byService: nextByService,
    byVehicle: nextByVehicle,
    latestManualByKey: nextLatest,
    rules,
  });

  return {
    ...prevState,
    byVehicleAndService: nextByVehicleAndService,
    byService: nextByService,
    byVehicle: nextByVehicle,
    latestManualByKey: nextLatest,
    fields: nextFields,
  };
}

/**
 * Explicitly clears manual General Cost overrides for the active vehicle/service context
 * (when `prevState` is provided) or across all contexts when omitted, returning active fields
 * to General Rules without affecting vehicle dates or other form state.
 */
export function resetAllGeneralCostPersistenceState(params: {
  prevState?: GeneralCostPersistenceState;
  vehicleType: string;
  serviceKey?: string | null;
  rules: GeneralCostRuleResolutionMap;
}): GeneralCostPersistenceState {
  if (!params.prevState) {
    return createGeneralCostPersistenceState(params);
  }
  const activeVehicleType = normalizeGeneralCostVehicleType(params.vehicleType);
  const activeServiceKey = normalizeGeneralCostServiceKey(params.serviceKey);
  const activeCtxKey = buildGeneralCostContextKey(activeVehicleType, activeServiceKey);
  const nextByVehicleAndService = { ...params.prevState.byVehicleAndService };
  delete nextByVehicleAndService[activeCtxKey];

  const nextFields = resolveFieldsWithPersistence({
    vehicleType: activeVehicleType,
    serviceKey: activeServiceKey,
    byVehicleAndService: nextByVehicleAndService,
    byService: params.prevState.byService,
    byVehicle: params.prevState.byVehicle,
    latestManualByKey: params.prevState.latestManualByKey,
    rules: params.rules,
  });

  return {
    ...params.prevState,
    activeVehicleType,
    activeServiceKey,
    byVehicleAndService: nextByVehicleAndService,
    fields: nextFields,
  };
}

export interface OrderGeneralCostIntegrationResult {
  snapshot: OrderGeneralCostVariablesSnapshot;
  breakdown: OrderCostBreakdownItem[];
  samsatDelta: number;
  unconfiguredLabels: string[];
  snapshotValues: {
    bbnkb: number;
    opsenBbnkb: number;
    pkb: number;
    opsenPkb: number;
    swdkllj: number;
    penerbitanStnk: number;
    penerbitanTnkb: number;
  };
}

/**
 * Integrates the 7 General Cost Variables with Buat Order's base breakdown and total calculation
 * without duplicating items already generated by EstimationEngine / PricingStore.
 */
export function buildOrderGeneralCostIntegration(params: {
  vehicleType: string;
  template?: EstimationTemplateConfig | null;
  formFields: GeneralCostFormStateMap;
  rules: GeneralCostRuleResolutionMap;
  baseBreakdown: ReadonlyArray<OrderCostBreakdownItem>;
  suppressedRuleKeys?: ReadonlySet<GeneralCostVariableKey>;
  capturedAt?: string;
}): OrderGeneralCostIntegrationResult {
  const normalizedVehicle = normalizeGeneralCostVehicleType(params.vehicleType);
  const capturedAt = params.capturedAt || new Date().toISOString();
  const sourceRuleTemplateId = params.template?.id ?? null;
  const ruleUpdatedAt = params.template?.updatedAt ?? null;

  const items = {} as Record<GeneralCostVariableKey, GeneralCostVariableEntry>;
  const unconfiguredLabels: string[] = [];

  for (const key of GENERAL_COST_VARIABLE_KEYS) {
    const field = params.formFields[key];
    const rule = params.rules[key];
    const isManual = Boolean(field?.isManualOverride);
    const isManualExplicit = isManual && field.rawValue.trim() !== "";
    const estimatedSource: GeneralCostEstimatedSource = isManualExplicit ? "manual" : "general_rules";
    const isConfiguredFromRule = rule.status !== "UNCONFIGURED" && rule.configuredAmount !== null;
    const effectiveRuleStatus: GeneralCostRuleStatus = isManualExplicit
      ? field.effectiveAmount > 0
        ? "CONFIGURED"
        : "ZERO_EXPLICIT"
      : rule.status;

    const estimatedAmount = isManualExplicit
      ? field.effectiveAmount
      : isConfiguredFromRule
        ? normalizeIntegerRupiah(rule.configuredAmount)
        : 0;

    if (!isManualExplicit && !isConfiguredFromRule) {
      unconfiguredLabels.push(GENERAL_COST_VARIABLE_LABELS[key]);
    }

    items[key] = createGeneralCostVariableEntry({
      key,
      vehicleType: normalizedVehicle,
      estimatedAmount,
      estimatedSource,
      ruleStatus: effectiveRuleStatus,
      includesInTotal: isManualExplicit ? true : rule.includesInTotal !== false,
      isActive: isManualExplicit ? true : rule.isActive !== false,
      showInForm: rule.showInForm !== false,
      showInBreakdown: isManualExplicit ? true : rule.showInBreakdown !== false,
      nominalSourceMode: isManualExplicit ? "manual" : rule.nominalSourceMode,
      actualAmount: null,
      actualSource: null,
      isActualConfirmed: false,
      confirmedAt: null,
      confirmedBy: null,
      sourceRuleTemplateId: estimatedSource === "general_rules" ? sourceRuleTemplateId : null,
    });
  }

  const snapshot: OrderGeneralCostVariablesSnapshot = {
    schemaVersion: 1,
    vehicleType: normalizedVehicle,
    capturedAt,
    sourceRuleTemplateId,
    ruleUpdatedAt,
    items,
  };

  // Capture pre-override inclusion baseline from baseBreakdown so delta calculation
  // never subtracts twice or leaves excluded items inside grandTotal / biayaSamsat.
  const originalIncludedByIndex: number[] = params.baseBreakdown.map((it) => {
    if (!it || it.includesInTotal === false || it.isActive === false) return 0;
    return normalizeIntegerRupiah(it.amount ?? 0);
  });

  // Reconcile into breakdown cleanly without double-counting any existing component
  let workingBreakdown: OrderCostBreakdownItem[] = params.baseBreakdown.map((it) => {
    const matchedKey = resolveGeneralCostVariableKeyFromCandidate(it);
    if (!matchedKey) return { ...it };
    const field = params.formFields[matchedKey];
    const matchedRule = params.rules[matchedKey];
    const hasExplicitManual = Boolean(field?.isManualOverride && field.rawValue.trim() !== "");
    const isSuppressed = !hasExplicitManual && Boolean(params.suppressedRuleKeys?.has(matchedKey));
    const resolvedActive = hasExplicitManual
      ? true
      : !isSuppressed && matchedRule.isActive !== false;
    const resolvedIncludes = hasExplicitManual
      ? true
      : !resolvedActive
        ? false
        : it.includesInTotal !== undefined
          ? it.includesInTotal && matchedRule.includesInTotal !== false
          : matchedRule.includesInTotal !== false;
    return {
      ...it,
      variableKey: matchedKey,
      amountSource: hasExplicitManual ? "manual" : "general_rules",
      includesInTotal: resolvedIncludes,
      isActive: resolvedActive,
      showInBreakdown: hasExplicitManual
        ? true
        : (it.showInBreakdown !== false && matchedRule.showInBreakdown !== false),
      ...(matchedRule.nominalSourceMode ? { nominalSourceMode: matchedRule.nominalSourceMode } : {}),
      isActualConfirmed: false,
    };
  });

  let samsatDelta = 0;

  for (const key of GENERAL_COST_VARIABLE_KEYS) {
    const entry = items[key];
    const field = params.formFields[key];
    const matchedIndices: number[] = [];
    workingBreakdown.forEach((it, idx) => {
      if (resolveGeneralCostVariableKeyFromCandidate(it) === key) {
        matchedIndices.push(idx);
      }
    });
    const baseIncludedSum = matchedIndices.reduce(
      (sum, idx) => sum + (originalIncludedByIndex[idx] || 0),
      0
    );

    const def = GENERAL_COST_VARIABLE_DEFINITIONS[key];
    const isManualEdit = Boolean(field?.isManualOverride && field.rawValue.trim() !== "");
    const isSuppressed = !isManualEdit && Boolean(params.suppressedRuleKeys?.has(key));
    const isEnginePkbBreakdown =
      key === "pkb" &&
      matchedIndices.some((idx) => {
        const itemId = normalizeLookupToken(workingBreakdown[idx]?.itemId || "");
        return itemId === "pkb-tertunggak" || itemId === "pajak-baru" || itemId === "pkb-baru";
      });

    // When estimation engine PKB components already exist in baseBreakdown (e.g., PKB Tertunggak
    // + Pajak Baru computed from pkbDasar), the General Cost PKB field acts strictly as the engine
    // calculation basis (`pkbDasar`) and must never overwrite those components — EXCEPT when
    // configuration explicitly deactivates or excludes PKB (`includesInTotal=false` / `isActive=false`),
    // in which case we deduct any originally included base amount so cost.total & biayaSamsat stay exact.
    if (isEnginePkbBreakdown) {
      if (!isManualEdit) {
        for (const idx of matchedIndices) {
          const origAmt = originalIncludedByIndex[idx] || 0;
          const wIt = workingBreakdown[idx];
          const stillIncluded = wIt && wIt.includesInTotal !== false && wIt.isActive !== false;
          if (origAmt > 0 && !stillIncluded) {
            samsatDelta -= origAmt;
          }
        }
      }
      continue;
    }

    if (isManualEdit) {
      samsatDelta += entry.estimatedAmount - baseIncludedSum;
      const firstIdx = matchedIndices.length > 0 ? matchedIndices[0] : -1;
      const matchedSet = new Set(matchedIndices);
      const nextItem: OrderCostBreakdownItem = {
        itemId: def.canonicalItemId,
        variableKey: key,
        code: def.code,
        name: def.label,
        amount: entry.estimatedAmount,
        category: def.category,
        source: "Kendaraan",
        amountSource: "manual",
        isRequired: true,
        includesInTotal: true,
        isActive: true,
        nominalSourceMode: "manual",
        isActualConfirmed: false,
        status: entry.estimatedAmount === 0 ? "ZERO_EXPLICIT" : "CONFIGURED",
      };
      if (firstIdx >= 0) {
        workingBreakdown = workingBreakdown.reduce<OrderCostBreakdownItem[]>((acc, it, idx) => {
          if (idx === firstIdx) acc.push(nextItem);
          else if (!matchedSet.has(idx)) acc.push(it);
          return acc;
        }, []);
      } else {
        workingBreakdown.push(nextItem);
      }
    } else if (matchedIndices.length > 0) {
      const hasTemplateCustomFormula = Boolean(
        params.template?.components?.some(
          (c) =>
            c &&
            c.customFormula &&
            resolveGeneralCostVariableKeyFromCandidate({
              itemId: c.id,
              variableKey: c.variableKey,
              code: c.code,
              name: c.name,
            }) === key
        )
      );
      if (hasTemplateCustomFormula && !isSuppressed && entry.isActive !== false) {
        const engineAmt = matchedIndices.reduce((s, idx) => {
          const wIt = workingBreakdown[idx];
          return wIt && wIt.isActive !== false ? s + normalizeIntegerRupiah(wIt.amount ?? 0) : s;
        }, 0);
        items[key] = {
          ...items[key],
          estimatedAmount: engineAmt,
          ruleStatus: engineAmt > 0 ? "CONFIGURED" : "ZERO_EXPLICIT",
          nominalSourceMode: "template_rule",
        };
      } else if (
        !hasTemplateCustomFormula &&
        !isSuppressed &&
        entry.isActive !== false &&
        entry.includesInTotal !== false &&
        entry.ruleStatus !== "UNCONFIGURED" &&
        (entry.nominalSourceMode === "fixed" ||
          entry.nominalSourceMode === "percentage_pkb" ||
          entry.nominalSourceMode === "percentage_njkb")
      ) {
        const targetUpdateIdx =
          matchedIndices.length === 1
            ? matchedIndices[0]
            : key === "swdkllj"
              ? matchedIndices.find((idx) => {
                  const idTok = normalizeLookupToken(workingBreakdown[idx]?.itemId || "");
                  return (
                    idTok === "swdkllj-pajak-baru" ||
                    idTok === "swdkllj-baru" ||
                    idTok === "swdkllj-masuk" ||
                    idTok === "swdkllj"
                  );
                })
              : undefined;
        if (targetUpdateIdx !== undefined) {
          workingBreakdown[targetUpdateIdx] = {
            ...workingBreakdown[targetUpdateIdx],
            amount: entry.estimatedAmount,
          };
        }
      }
      const nextIncludedSum = matchedIndices.reduce((sum, idx) => {
        const wIt = workingBreakdown[idx];
        if (!wIt || wIt.includesInTotal === false || wIt.isActive === false) return sum;
        return sum + normalizeIntegerRupiah(wIt.amount ?? 0);
      }, 0);
      samsatDelta += nextIncludedSum - baseIncludedSum;
    } else if (
      !isSuppressed &&
      entry.ruleStatus !== "UNCONFIGURED" &&
      entry.isActive !== false &&
      entry.estimatedAmount > 0
    ) {
      // Template configured positive variable not yet represented in baseBreakdown (e.g. fallback path)
      if (entry.includesInTotal !== false) {
        samsatDelta += entry.estimatedAmount;
      }
      workingBreakdown.push({
        itemId: def.canonicalItemId,
        variableKey: key,
        code: def.code,
        name: def.label,
        amount: entry.estimatedAmount,
        category: def.category,
        source: "Kendaraan",
        amountSource: "general_rules",
        isRequired: true,
        includesInTotal: entry.includesInTotal !== false,
        isActive: true,
        showInBreakdown: entry.showInBreakdown !== false,
        ...(entry.nominalSourceMode ? { nominalSourceMode: entry.nominalSourceMode } : {}),
        isActualConfirmed: false,
        status: "CONFIGURED",
      });
    }
  }

  return {
    snapshot,
    breakdown: workingBreakdown,
    samsatDelta,
    unconfiguredLabels,
    snapshotValues: {
      bbnkb: items.bbnkb.estimatedAmount,
      opsenBbnkb: items.opsenBbnkb.estimatedAmount,
      pkb: items.pkb.estimatedAmount,
      opsenPkb: items.opsenPkb.estimatedAmount,
      swdkllj: items.swdkllj.estimatedAmount,
      penerbitanStnk: items.penerbitanStnk.estimatedAmount,
      penerbitanTnkb: items.penerbitanTnkb.estimatedAmount,
    },
  };
}

/**
 * Separates engine PKB components (`pkb-tertunggak`, `pajak-baru`, `pkb-baru`) from
 * `opsen-pkb` so OPSEN PKB is never counted inside `pkb` and never double-counted.
 */
export function extractEnginePkbAndOpsenFromEstimation(
  result?: EstimationResult | null
): { pkbAmount: number; opsenPkbAmount: number; opsenBbnkbAmount: number } {
  if (!result || !Array.isArray(result.items)) {
    return { pkbAmount: 0, opsenPkbAmount: 0, opsenBbnkbAmount: 0 };
  }
  let pkbAmount = 0;
  let opsenPkbAmount = 0;
  let opsenBbnkbAmount = 0;
  for (const it of result.items) {
    if (!it || it.includesInTotal === false) continue;
    const mapped = resolveGeneralCostVariableKeyFromCandidate({
      id: it.id,
      code: it.code,
      name: it.name,
    });
    if (mapped === "pkb") {
      pkbAmount += normalizeIntegerRupiah(it.amount ?? 0);
    } else if (mapped === "opsenPkb") {
      opsenPkbAmount += normalizeIntegerRupiah(it.amount ?? 0);
    } else if (mapped === "opsenBbnkb") {
      opsenBbnkbAmount += normalizeIntegerRupiah(it.amount ?? 0);
    }
  }
  return { pkbAmount, opsenPkbAmount, opsenBbnkbAmount };
}

/**
 * Computes active template PKB fixed baseline (sum of active PKB component defaults).
 */
export function resolveTemplateConfiguredPkbBase(
  template?: EstimationTemplateConfig | null
): number {
  if (!template || !Array.isArray(template.components)) return 0;
  return template.components
    .filter(
      (c) =>
        c &&
        c.isActive !== false &&
        resolveGeneralCostVariableKeyFromCandidate({
          id: c.id,
          code: c.code,
          name: c.name,
        }) === "pkb"
    )
    .reduce((sum, c) => sum + normalizeIntegerRupiah(c.defaultValue ?? 0), 0);
}

/**
 * Single-source PKB calculation basis (`pkbDasar`) derived from General Cost Variables state
 * when manually overridden by the operator, or from General Estimation Rules defaults otherwise.
 */
export function resolveOrderPkbCalculationBasis(params: {
  fields: GeneralCostFormStateMap;
  template?: EstimationTemplateConfig | null;
}): { pkbDasar: number; hasExplicitPkbBasis: boolean } {
  const pkbField = params.fields?.pkb;
  if (pkbField?.isManualOverride && pkbField.rawValue.trim() !== "") {
    return {
      pkbDasar: normalizeIntegerRupiah(pkbField.effectiveAmount ?? 0),
      hasExplicitPkbBasis: true,
    };
  }
  const tplBase = resolveTemplateConfiguredPkbBase(params.template);
  if (tplBase > 0) {
    return {
      pkbDasar: tplBase,
      hasExplicitPkbBasis: true,
    };
  }
  return {
    pkbDasar: 0,
    hasExplicitPkbBasis: false,
  };
}

/**
 * Evaluates existing Estimation Engine rules (overdue R2/R4 multipliers, Jabar 60%/40% x 1.2,
 * and Rp 1.000 rounding) to populate General Cost Variables automatically without circular overrides.
 */
export function computeGeneralRulesEstimationDerivedAmounts(params: {
  template?: EstimationTemplateConfig | null;
  pkbDasar: number;
  tanggalJatuhTempo?: string;
  tanggalBerlakuStnk?: string;
  tanggalEstimasi?: string;
  programSamsat?: ProgramSamsat;
  kondisiBerkas?: KondisiBerkas;
  wilayahAccId?: WilayahAccId;
  wilayahAsal?: string;
  wilayahTujuan?: string;
  freeBbn?: boolean;
  njkb?: number;
  provinsiAsal?: string;
  provinsiTujuan?: string;
  approvedRegionalRule?: import("../estimation/types").RegionalTaxRuleConfig | null;
  manualValues?: Record<string, number>;
}): {
  templatePkbBase: number;
  calculatedPkbForGeneral: number | null;
  calculatedOpsenForGeneral: number | null;
} {
  const tpl = params.template ?? null;
  if (!tpl) {
    return {
      templatePkbBase: 0,
      calculatedPkbForGeneral: null,
      calculatedOpsenForGeneral: null,
    };
  }

  const templatePkbBase = resolveTemplateConfiguredPkbBase(tpl);
  const baseEvalInput = {
    tanggalJatuhTempo: params.tanggalJatuhTempo || "",
    tanggalBerlakuStnk: params.tanggalBerlakuStnk || undefined,
    tanggalEstimasi: params.tanggalEstimasi || "",
    programSamsat: params.programSamsat || ("NORMAL" as ProgramSamsat),
    ...(params.kondisiBerkas ? { kondisiBerkas: params.kondisiBerkas } : {}),
    ...(params.wilayahAccId ? { wilayahAccId: params.wilayahAccId } : {}),
    wilayahAsal: params.wilayahAsal,
    wilayahTujuan: params.wilayahTujuan,
    freeBbn: params.freeBbn !== false,
    njkb: params.njkb,
    provinsiAsal: params.provinsiAsal,
    provinsiTujuan: params.provinsiTujuan,
    approvedRegionalRule: params.approvedRegionalRule ?? null,
    manualValues: params.manualValues || {},
  };

  let calculatedPkbForGeneral: number | null = null;
  if (templatePkbBase > 0) {
    const tplEst = calculateEstimation(
      { ...baseEvalInput, pkbDasar: templatePkbBase },
      tpl
    );
    calculatedPkbForGeneral = extractEnginePkbAndOpsenFromEstimation(tplEst).pkbAmount;
  }

  let calculatedOpsenForGeneral: number | null = null;
  const effectiveBasis = normalizeIntegerRupiah(params.pkbDasar ?? 0);
  if (effectiveBasis > 0) {
    const liveEst = calculateEstimation(
      { ...baseEvalInput, pkbDasar: effectiveBasis },
      tpl
    );
    const liveOpsen = extractEnginePkbAndOpsenFromEstimation(liveEst).opsenPkbAmount;
    if (liveOpsen > 0) {
      calculatedOpsenForGeneral = liveOpsen;
    }
  }

  return {
    templatePkbBase,
    calculatedPkbForGeneral,
    calculatedOpsenForGeneral,
  };
}

export interface Step2ReconciledRowItem {
  id: string;
  label: string;
  amount: number;
  explanationId?: string;
  isPenalty?: boolean;
  isManualOverride?: boolean;
  isAdjustment?: boolean;
  isGeneralRule?: boolean;
  includesInTotal?: boolean;
  isExcludedFromTotal?: boolean;
}

/**
 * Produces exact, self-consistent Group 1 (Pokok & Denda PKB) rows & header subtotal
 * matching `costBreakdown` directly from the estimation engine rows (`PKB Tertunggak`,
 * `Pajak Baru`, `OPSEN PKB`, `Denda PKB Tertunggak`, `Denda PKB Pajak Baru`).
 */
export function resolveStep2PkbGroupLines(params: {
  result: EstimationResult;
  isManualPkb?: boolean;
  manualPkbAmount?: number;
  opsenPkbAmount: number;
  isManualOpsenPkb: boolean;
  includeZeroLines?: boolean;
  generalSnap?: OrderGeneralCostVariablesSnapshot | null;
}): { headerTotal: number; rows: Step2ReconciledRowItem[] } {
  const rows: Step2ReconciledRowItem[] = [];
  let headerTotal = 0;
  const includeZero = params.includeZeroLines !== false;
  const pkbEntry = params.generalSnap?.items?.pkb;
  const opsenEntry = params.generalSnap?.items?.opsenPkb;
  const pkbShow = params.isManualPkb ? true : pkbEntry?.showInBreakdown !== false;
  const opsenShow = params.isManualOpsenPkb ? true : opsenEntry?.showInBreakdown !== false;

  const pkbItems = params.result.items.filter(
    (i) => i.category === "PKB" && i.id !== "opsen-pkb" && (includeZero || i.amount > 0 || !i.isManual)
  );
  for (const it of pkbItems) {
    const normalizedAmount = normalizeIntegerRupiah(it.amount);
    const isExcluded =
      !params.isManualPkb && (it.includesInTotal === false || pkbEntry?.includesInTotal === false || pkbEntry?.isActive === false);
    if (!isExcluded) {
      headerTotal += normalizedAmount;
    }
    if (pkbShow) {
      rows.push({
        id: it.id,
        label: it.name,
        amount: normalizedAmount,
        explanationId: it.id,
        includesInTotal: !isExcluded,
        isExcludedFromTotal: isExcluded,
      });
    }
  }

  const opsenVal = normalizeIntegerRupiah(params.opsenPkbAmount);
  const opsenItem = params.result.items.find((i) => i.id === "opsen-pkb");
  const isOpsenExcluded =
    !params.isManualOpsenPkb &&
    (opsenItem?.includesInTotal === false || opsenEntry?.includesInTotal === false || opsenEntry?.isActive === false);
  const displayOpsenVal = opsenVal > 0 ? opsenVal : normalizeIntegerRupiah(opsenItem?.amount ?? 0);
  if (displayOpsenVal > 0) {
    if (!isOpsenExcluded) {
      headerTotal += displayOpsenVal;
    }
    if (opsenShow) {
      rows.push({
        id: "opsen-pkb",
        label: "OPSEN PKB",
        amount: displayOpsenVal,
        isManualOverride: params.isManualOpsenPkb,
        includesInTotal: !isOpsenExcluded,
        isExcludedFromTotal: isOpsenExcluded,
      });
    }
  }

  const dendaItems = params.result.items.filter(
    (i) => i.category === "DENDA_PKB" && (includeZero || i.amount > 0)
  );
  for (const it of dendaItems) {
    const normalizedAmount = normalizeIntegerRupiah(it.amount);
    const isExcluded = it.includesInTotal === false;
    if (!isExcluded) {
      headerTotal += normalizedAmount;
    }
    rows.push({
      id: it.id,
      label: it.name,
      amount: normalizedAmount,
      explanationId: it.id,
      isPenalty: true,
      includesInTotal: !isExcluded,
      isExcludedFromTotal: isExcluded,
    });
  }

  return { headerTotal, rows };
}

/**
 * Produces exact, self-consistent Group 2 (Pokok & Denda SWDKLLJ) rows & header subtotal
 * matching `costBreakdown` while preserving original estimation rows and adding a
 * transparent adjustment row only when a manual General Cost SWDKLLJ override differs.
 */
export function resolveStep2SwdklljGroupLines(params: {
  result: EstimationResult;
  isManualSwdkllj: boolean;
  manualSwdklljAmount: number;
  includeZeroLines?: boolean;
  generalSnap?: OrderGeneralCostVariablesSnapshot | null;
}): { headerTotal: number; rows: Step2ReconciledRowItem[] } {
  const rows: Step2ReconciledRowItem[] = [];
  let headerTotal = 0;
  const includeZero = params.includeZeroLines !== false;
  const swdEntry = params.generalSnap?.items?.swdkllj;
  const swdShow = params.isManualSwdkllj ? true : swdEntry?.showInBreakdown !== false;

  const swdItems = params.result.items.filter(
    (i) => i.category === "SWDKLLJ" && (includeZero || i.amount > 0 || !i.isManual)
  );
  let engineSwdSum = 0;
  for (const it of swdItems) {
    const normalizedAmount = normalizeIntegerRupiah(it.amount);
    const isExcluded =
      !params.isManualSwdkllj && (it.includesInTotal === false || swdEntry?.includesInTotal === false || swdEntry?.isActive === false);
    if (!isExcluded) {
      engineSwdSum += normalizedAmount;
      headerTotal += normalizedAmount;
    }
    if (swdShow) {
      rows.push({
        id: it.id,
        label: it.name,
        amount: normalizedAmount,
        explanationId: it.id,
        includesInTotal: !isExcluded,
        isExcludedFromTotal: isExcluded,
      });
    }
  }

  if (params.isManualSwdkllj) {
    const targetSwd = normalizeIntegerRupiah(params.manualSwdklljAmount);
    const deltaSwd = targetSwd - engineSwdSum;
    if (deltaSwd !== 0) {
      headerTotal += deltaSwd;
      if (swdShow) {
        rows.push({
          id: "swdkllj-manual-adjustment",
          label: "Penyesuaian Manual SWDKLLJ (Komponen Biaya General)",
          amount: deltaSwd,
          isManualOverride: true,
          isAdjustment: true,
          includesInTotal: true,
          isExcludedFromTotal: false,
        });
      }
    }
  }

  const dendaItems = params.result.items.filter(
    (i) => i.category === "DENDA_SWDKLLJ" && (includeZero || i.amount > 0)
  );
  for (const it of dendaItems) {
    const normalizedAmount = normalizeIntegerRupiah(it.amount);
    const isExcluded = it.includesInTotal === false;
    if (!isExcluded) {
      headerTotal += normalizedAmount;
    }
    rows.push({
      id: it.id,
      label: it.name,
      amount: normalizedAmount,
      explanationId: it.id,
      isPenalty: true,
      includesInTotal: !isExcluded,
      isExcludedFromTotal: isExcluded,
    });
  }

  return { headerTotal, rows };
}

/**
 * Returns General Cost Variable entries that are NOT already summed and displayed inside
 * Estimation Group 1 (PKB/OPSEN PKB), Group 2 (SWDKLLJ), or Extended Group 3 (Admin/BBN),
 * preventing duplicate display on Step 2 summary cards.
 */
export function getStep2UnassignedGeneralEntries(params: {
  generalSnap?: OrderGeneralCostVariablesSnapshot | null;
  isR4Annual: boolean;
  isR2Annual: boolean;
  isExtendedEstimation: boolean;
  extResult?: EstimationResult | null;
}): GeneralCostVariableEntry[] {
  if (!params.generalSnap?.items) return [];

  const inEstimationView =
    params.isR4Annual || params.isR2Annual || Boolean(params.isExtendedEstimation && params.extResult);

  const coveredKeys = new Set<GeneralCostVariableKey>();
  if (inEstimationView) {
    coveredKeys.add("pkb");
    coveredKeys.add("opsenPkb");
    coveredKeys.add("swdkllj");
  }
  if (params.isExtendedEstimation && params.extResult) {
    // Extended Group 3 (`resolveStep2ExtendedAdminGroupLines`) renders & totals these keys directly
    coveredKeys.add("bbnkb");
    coveredKeys.add("opsenBbnkb");
    coveredKeys.add("penerbitanStnk");
    coveredKeys.add("penerbitanTnkb");
    for (const it of params.extResult.items) {
      if (it.category === "ADMIN" || it.category === "PROSES" || it.category === "BBN") {
        const mapped = resolveGeneralCostVariableKeyFromCandidate({
          id: it.id,
          code: it.code,
          name: it.name,
        });
        if (mapped) coveredKeys.add(mapped);
      }
    }
  }

  return GENERAL_COST_VARIABLE_KEYS.map((k) => params.generalSnap!.items[k]).filter(
    (entry): entry is GeneralCostVariableEntry => {
      if (!entry || coveredKeys.has(entry.key)) return false;
      if (entry.showInBreakdown === false) return false;
      if (entry.estimatedSource === "manual") return true;
      if (entry.isActive === false || entry.ruleStatus === "UNCONFIGURED") return false;
      if (
        (params.isR4Annual || params.isR2Annual) &&
        (entry.key === "bbnkb" || entry.key === "opsenBbnkb") &&
        Number(entry.estimatedAmount || 0) > 0
      ) {
        return true;
      }
      return false;
    }
  );
}

/**
 * Reconciles Extended Group 3 (Administrasi, Proses & BBN) against General Cost rules
 * and manual overrides (`bbnkb`, `opsenBbnkb`, `penerbitanStnk`, `penerbitanTnkb`) so
 * active included components appear consistently and `includesInTotal=false` items are
 * excluded from the group subtotal and clearly marked.
 */
export function resolveStep2ExtendedAdminGroupLines(params: {
  result: EstimationResult;
  generalSnap?: OrderGeneralCostVariablesSnapshot | null;
}): { headerTotal: number; rows: Step2ReconciledRowItem[] } {
  const rawAdminItems = params.result.items.filter(
    (i) => i.category === "ADMIN" || i.category === "PROSES" || i.category === "BBN"
  );
  const rows: Step2ReconciledRowItem[] = [];
  let headerTotal = 0;
  const coveredGeneralKeys = new Set<GeneralCostVariableKey>();

  for (const it of rawAdminItems) {
    const mapped = resolveGeneralCostVariableKeyFromCandidate({
      id: it.id,
      code: it.code,
      name: it.name,
    });
    if (mapped) coveredGeneralKeys.add(mapped);
    const entry = mapped && params.generalSnap?.items ? params.generalSnap.items[mapped] : undefined;
    const isManualOverride = entry?.estimatedSource === "manual";
    if (entry?.isActive === false && !isManualOverride) continue;

    const isExcludedFromTotal =
      !isManualOverride && (it.includesInTotal === false || entry?.includesInTotal === false);
    const showInBreakdown = isManualOverride ? true : entry?.showInBreakdown !== false;
    const resolvedAmount = isManualOverride
      ? normalizeIntegerRupiah(entry.estimatedAmount)
      : normalizeIntegerRupiah(it.amount);

    if (resolvedAmount > 0 || isManualOverride) {
      if (!isExcludedFromTotal) {
        headerTotal += resolvedAmount;
      }
      if (showInBreakdown) {
        rows.push({
          id: it.id,
          label: it.name,
          amount: resolvedAmount,
          explanationId: it.id,
          isManualOverride,
          includesInTotal: !isExcludedFromTotal,
          isExcludedFromTotal,
        });
      }
    }
  }

  const extendedAdminGeneralKeys: GeneralCostVariableKey[] = [
    "bbnkb",
    "opsenBbnkb",
    "penerbitanStnk",
    "penerbitanTnkb",
  ];
  for (const key of extendedAdminGeneralKeys) {
    if (coveredGeneralKeys.has(key)) continue;
    const entry = params.generalSnap?.items?.[key];
    if (!entry) continue;
    const isManualOverride = entry.estimatedSource === "manual";
    if (entry.isActive === false && !isManualOverride) continue;
    if (entry.ruleStatus === "UNCONFIGURED" && !isManualOverride) continue;

    const isExcludedFromTotal = !isManualOverride && entry.includesInTotal === false;
    const showInBreakdown = isManualOverride ? true : entry.showInBreakdown !== false;
    const resolvedAmount = normalizeIntegerRupiah(entry.estimatedAmount);
    if (resolvedAmount > 0 || isManualOverride) {
      if (!isExcludedFromTotal) {
        headerTotal += resolvedAmount;
      }
      if (showInBreakdown) {
        const def = GENERAL_COST_VARIABLE_DEFINITIONS[key];
        rows.push({
          id: def.canonicalItemId,
          label: entry.label || GENERAL_COST_VARIABLE_LABELS[key],
          amount: resolvedAmount,
          isManualOverride,
          isGeneralRule: !isManualOverride,
          includesInTotal: !isExcludedFromTotal,
          isExcludedFromTotal,
        });
      }
    }
  }

  return { headerTotal, rows };
}

/**
 * Resolves OPSEN PKB amount for the non-engine fallback Step 2 view strictly from
 * OPSEN PKB fields (never conflating with `cost.swdkllj`).
 */
export function resolveFallbackStep2OpsenPkb(
  snapshot?: Record<string, any> | null,
  directOpsenPkb?: number | null
): number {
  const snapOpsen = snapshot?.generalCostVariables?.items?.opsenPkb?.estimatedAmount;
  const candidate = snapshot?.opsenPkb ?? directOpsenPkb ?? snapOpsen ?? 0;
  return normalizeIntegerRupiah(candidate);
}

export interface ResolvedGeneralComponentProjectionItem {
  key: GeneralCostVariableKey;
  label: string;
  amount: number;
  estimatedAmount: number;
  actualAmount: number | null;
  includesInTotal: boolean;
  isActive: boolean;
  isActualConfirmed: boolean;
  source: string | null;
}

const SCALAR_READ_PRIORITY: Record<GeneralCostVariableKey, string[]> = {
  bbnkb: ["finalBbnkb", "bbnkb"],
  opsenBbnkb: ["finalOpsenBbnkb", "opsenBbnkb"],
  pkb: ["finalPkb", "pkb"],
  opsenPkb: ["finalOpsenPkb", "opsenPkb"],
  swdkllj: ["finalSwdkllj", "swdkllj"],
  penerbitanStnk: ["finalPenerbitanStnk", "penerbitanStnk"],
  penerbitanTnkb: ["finalPenerbitanTnkb", "penerbitanTnkb"],
};

function pickFiniteNumber(obj: any, keys: string[]): number | null {
  if (!obj || typeof obj !== "object") return null;
  for (const k of keys) {
    const raw = obj[k];
    if (raw === undefined || raw === null || raw === "") continue;
    const n = Number(raw);
    if (Number.isFinite(n)) return Math.max(0, Math.round(n));
  }
  return null;
}

/**
 * Resolves the 7 canonical General Cost components across `generalCostVariables`, `costBreakdown`,
 * `messengerComponentProgress`, and scalar order fields without inventing defaults for legacy orders.
 */
export function resolveOrderGeneralComponentBreakdown(
  order: any
): ResolvedGeneralComponentProjectionItem[] {
  if (!order || typeof order !== "object") return [];
  const genSnapshot: OrderGeneralCostVariablesSnapshot | undefined =
    order.generalCostVariables || order.costSnapshot?.generalCostVariables;
  const breakdownList: any[] =
    Array.isArray(order.costBreakdown) && order.costBreakdown.length > 0
      ? order.costBreakdown
      : Array.isArray(order.costSnapshot?.breakdown)
        ? order.costSnapshot.breakdown
        : [];
  const msgProgress =
    order.messengerComponentProgress && typeof order.messengerComponentProgress === "object"
      ? Object.values(order.messengerComponentProgress)
      : [];

  return GENERAL_COST_VARIABLE_KEYS.map((key) => {
    const def = GENERAL_COST_VARIABLE_DEFINITIONS[key];
    const snapEntry = genSnapshot?.items?.[key];

    const matchedBreakdown = breakdownList.filter(
      (b) => b && resolveGeneralCostVariableKeyFromCandidate(b) === key
    );
    const hasConfirmedBreakdownActual = matchedBreakdown.some(
      (b) => b.actualCost !== undefined && b.actualCost !== null && b.isActualConfirmed === true
    );
    const breakdownEst = matchedBreakdown.reduce(
      (s, b) => s + normalizeIntegerRupiah(b.amount ?? 0),
      0
    );
    const breakdownActSum = matchedBreakdown.reduce(
      (s, b) => s + normalizeIntegerRupiah(b.actualCost ?? b.amount ?? 0),
      0
    );
    const hasAnyBreakdownActual = matchedBreakdown.some(
      (b) => b.actualCost !== undefined && b.actualCost !== null
    );

    const matchedMsg: any = msgProgress.find(
      (m: any) =>
        m &&
        resolveGeneralCostVariableKeyFromCandidate({
          itemId: m.componentId,
          code: m.code,
          name: m.name,
        }) === key
    );
    const msgActual =
      matchedMsg && (matchedMsg.isActualConfirmed === true || (matchedMsg.actualOrderPrice !== undefined && matchedMsg.actualOrderPrice !== null))
        ? normalizeIntegerRupiah(matchedMsg.actualOrderPrice ?? matchedMsg.nominal ?? 0)
        : null;

    const scalarKeys = SCALAR_READ_PRIORITY[key];
    const directFinal = pickFiniteNumber(order, [scalarKeys[0]]);
    const directInitial =
      pickFiniteNumber(order, [scalarKeys[1]]) ??
      pickFiniteNumber(order.costSnapshot, [scalarKeys[1]]);

    const includesInTotal =
      snapEntry?.includesInTotal === false ||
      matchedBreakdown.some((b) => b.includesInTotal === false)
        ? false
        : true;
    const isActive =
      snapEntry?.isActive === false ||
      matchedBreakdown.some((b) => b.isActive === false)
        ? false
        : true;

    const estimatedAmount =
      snapEntry !== undefined
        ? normalizeIntegerRupiah(snapEntry.estimatedAmount)
        : matchedBreakdown.length > 0
          ? breakdownEst
          : (directInitial ?? 0);

    let actualAmount: number | null = null;
    let isActualConfirmed = false;
    let source: string | null = snapEntry?.estimatedSource || null;

    // Canonical Precedence: Admin/SPV Stage 5-6 > Messenger Stage 4 > Estimate
    const isOrderAdminVerified = Boolean(
      order.stage5CostVerified ||
        (order.costVerifiedAt && order.costVerifiedBy) ||
        order.approvedBySpv
    );
    const isAdminSnapSource =
      snapEntry?.actualSource === "admin_stage5" ||
      snapEntry?.actualSource === "supervisor_stage6";
    const adminConfirmedBreakdown = matchedBreakdown.filter(
      (b) =>
        b.actualCost !== undefined &&
        b.actualCost !== null &&
        b.isActualConfirmed === true &&
        (b.amountSource === "admin_stage5" ||
          b.amountSource === "supervisor_stage6" ||
          (isOrderAdminVerified && b.amountSource !== "messenger"))
    );
    const hasAdminConfirmedBreakdown = adminConfirmedBreakdown.length > 0;
    const directFinalOutranksMessenger =
      directFinal !== null &&
      (isOrderAdminVerified ||
        snapEntry?.actualSource !== "messenger" ||
        (snapEntry.actualAmount !== null &&
          directFinal !== normalizeIntegerRupiah(snapEntry.actualAmount)) ||
        (msgActual !== null && directFinal !== msgActual));

    if (isAdminSnapSource && snapEntry?.isActualConfirmed && snapEntry.actualAmount !== null) {
      actualAmount = normalizeIntegerRupiah(snapEntry.actualAmount);
      isActualConfirmed = true;
      source = snapEntry.actualSource || "admin_stage5";
    } else if (hasAdminConfirmedBreakdown) {
      actualAmount = breakdownActSum;
      isActualConfirmed = true;
      source =
        adminConfirmedBreakdown.find((b) => b.amountSource)?.amountSource || "admin_stage5";
    } else if (directFinalOutranksMessenger) {
      actualAmount = directFinal;
      isActualConfirmed = true;
      source = "admin_stage5";
    } else if (
      snapEntry?.isActualConfirmed &&
      snapEntry.actualAmount !== null &&
      snapEntry.actualSource === "messenger"
    ) {
      actualAmount = normalizeIntegerRupiah(snapEntry.actualAmount);
      isActualConfirmed = true;
      source = "messenger";
    } else if (msgActual !== null) {
      actualAmount = msgActual;
      isActualConfirmed = matchedMsg?.isActualConfirmed === true;
      source = "messenger";
    } else if (hasConfirmedBreakdownActual) {
      actualAmount = breakdownActSum;
      isActualConfirmed = true;
      source =
        matchedBreakdown.find((b) => b.amountSource)?.amountSource || "breakdown_confirmed";
    } else if (snapEntry?.isActualConfirmed && snapEntry.actualAmount !== null) {
      actualAmount = normalizeIntegerRupiah(snapEntry.actualAmount);
      isActualConfirmed = true;
      source = snapEntry.actualSource || "confirmed";
    } else if (hasAnyBreakdownActual && matchedBreakdown.length > 0) {
      actualAmount = breakdownActSum;
      source = "breakdown";
    }

    const effective =
      actualAmount !== null && isActualConfirmed
        ? actualAmount
        : actualAmount !== null
          ? actualAmount
          : estimatedAmount;

    return {
      key,
      label: def.label,
      amount: effective,
      estimatedAmount,
      actualAmount,
      includesInTotal,
      isActive,
      isActualConfirmed,
      source,
    };
  });
}

function isBreakdownCourierOrJasaOrLainnya(it: any, categoryTarget: "JASA" | "COURIER" | "LAINNYA"): boolean {
  const idLower = String(it?.itemId || it?.id || "").trim().toLowerCase();
  const codeLower = String(it?.code || "").trim().toLowerCase();
  const catLower = String(it?.category || "").trim().toLowerCase();
  const nameLower = String(it?.name || "").trim().toLowerCase();
  if (categoryTarget === "JASA") {
    return catLower === "jasa" || idLower === "fee-jasa" || idLower === "jasa" || /biaya jasa/i.test(nameLower);
  }
  if (categoryTarget === "COURIER") {
    return (
      idLower === "fee-antar-jemput" ||
      codeLower === "fee-antar-jemput" ||
      idLower.includes("antar") ||
      nameLower.includes("antar jemput") ||
      nameLower.includes("antar/jemput")
    );
  }
  return (
    codeLower === "biaya-lain" ||
    idLower.startsWith("bl-") ||
    idLower === "fee-biaya-lainnya" ||
    idLower === "biaya-lainnya-order" ||
    nameLower.includes("biaya lainnya")
  );
}

/**
 * Canonical Stage 8 & Order Tagihan final total calculator.
 * Always honors `includesInTotal !== false` & `isActive !== false`, includes `biayaAntarJemput`
 * and all 7 general components when active & included, and never double-counts.
 */
export function computeOrderStage8FinalTotal(order: any): number {
  if (!order || typeof order !== "object") return 0;

  const isStage5Verified = Boolean(
    order.stage5CostVerified ||
      (order.costVerifiedAt && order.costVerifiedBy) ||
      String(order.costCompletenessStatus || "").toUpperCase() === "VERIFIED"
  );

  const genItems =
    order.generalCostVariables?.items ||
    order.costSnapshot?.generalCostVariables?.items ||
    null;

  const breakdownList: any[] =
    Array.isArray(order.costBreakdown) && order.costBreakdown.length > 0
      ? order.costBreakdown
      : Array.isArray(order.costSnapshot?.breakdown)
        ? order.costSnapshot.breakdown
        : [];

  const resolvedGeneral7 = resolveOrderGeneralComponentBreakdown(order);
  const resolved7Map = new Map(resolvedGeneral7.map((c) => [c.key, c]));

  if (breakdownList.length > 0) {
    let total = 0;
    let hasJasaRow = false;
    let hasCourierRow = false;
    let hasLainnyaRow = false;
    let hasMutasiKeluarRow = false;
    let hasMutasiMasukRow = false;
    let hasDendaSwdRow = false;
    const seenGeneralKeys = new Set<GeneralCostVariableKey>();
    const seenCustomTokens = new Set<string>();
    const varKeyCounts = new Map<GeneralCostVariableKey, number>();
    for (const it of breakdownList) {
      const k = it ? resolveGeneralCostVariableKeyFromCandidate(it) : null;
      if (k) varKeyCounts.set(k, (varKeyCounts.get(k) || 0) + 1);
    }

    for (const it of breakdownList) {
      if (!it) continue;
      if (isBreakdownCourierOrJasaOrLainnya(it, "JASA")) hasJasaRow = true;
      if (isBreakdownCourierOrJasaOrLainnya(it, "COURIER")) hasCourierRow = true;
      if (isBreakdownCourierOrJasaOrLainnya(it, "LAINNYA")) hasLainnyaRow = true;

      const catLower = String(it.category || "").toLowerCase();
      const groupLower = String(it.groupLabel || "").toLowerCase();
      if (catLower.includes("keluar") || groupLower.includes("keluar")) hasMutasiKeluarRow = true;
      if (catLower.includes("masuk") || groupLower.includes("masuk")) hasMutasiMasukRow = true;

      const idLower = String(it.itemId || it.id || "").trim().toLowerCase();
      if (idLower.includes("denda-swdkllj")) hasDendaSwdRow = true;

      const vKey = resolveGeneralCostVariableKeyFromCandidate(it);
      if (vKey) seenGeneralKeys.add(vKey);

      const tok = normalizeLookupToken(it.itemId || it.id || it.name || "");
      if (tok) seenCustomTokens.add(tok);

      const ruleEntry = vKey && genItems ? genItems[vKey] : undefined;
      const isExcluded =
        it.isActive === false ||
        it.includesInTotal === false ||
        ruleEntry?.isActive === false ||
        ruleEntry?.includesInTotal === false;
      if (isExcluded) continue;

      const resolvedComp = vKey ? resolved7Map.get(vKey) : undefined;
      const useResolvedAdmin =
        Boolean(resolvedComp?.isActualConfirmed) &&
        (resolvedComp?.source === "admin_stage5" || resolvedComp?.source === "supervisor_stage6") &&
        vKey !== null &&
        (varKeyCounts.get(vKey) || 0) === 1;
      const amt = useResolvedAdmin
        ? resolvedComp!.amount
        : normalizeIntegerRupiah(it.actualCost ?? it.amount ?? 0);
      total += amt;
    }

    if (!hasJasaRow) {
      total += normalizeIntegerRupiah(
        order.finalBiayaJasa ?? order.biayaJasa ?? order.costSnapshot?.biayaJasa ?? 0
      );
    }
    if (!hasCourierRow) {
      total += normalizeIntegerRupiah(
        order.finalBiayaAntarJemput ?? order.biayaAntarJemput ?? order.costSnapshot?.biayaAntarJemput ?? 0
      );
    }
    if (!hasLainnyaRow) {
      total += normalizeIntegerRupiah(
        order.finalBiayaLainnya ?? order.biayaLainnya ?? order.costSnapshot?.biayaLainnya ?? 0
      );
    }
    if (!hasMutasiKeluarRow) {
      total += normalizeIntegerRupiah(order.finalMutasiKeluar ?? 0);
    }
    if (!hasMutasiMasukRow) {
      total += normalizeIntegerRupiah(order.finalMutasiMasuk ?? 0);
    }
    if (!hasDendaSwdRow) {
      total += normalizeIntegerRupiah(
        order.finalDendaSwdkllj ?? order.dendaSwdkllj ?? order.costSnapshot?.dendaSwdkllj ?? 0
      );
    }

    // Add any active included General Cost components not yet represented in breakdown
    for (const comp of resolvedGeneral7) {
      if (seenGeneralKeys.has(comp.key)) continue;
      if (!comp.isActive || !comp.includesInTotal) continue;
      total += comp.amount;
    }

    if (Array.isArray(order.customCostItems)) {
      for (const c of order.customCostItems) {
        if (!c) continue;
        const tok = normalizeLookupToken(c.id || c.name || "");
        if (tok && seenCustomTokens.has(tok)) continue;
        total += normalizeIntegerRupiah(c.actualCost ?? c.basePrice ?? 0);
      }
    }

    if (total > 0) return total;
  }

  // Legacy / scalar-only orders
  const scalarParts =
    normalizeIntegerRupiah(order.finalBiayaJasa ?? order.biayaJasa ?? 0) +
    normalizeIntegerRupiah(order.finalBiayaAntarJemput ?? order.biayaAntarJemput ?? 0) +
    normalizeIntegerRupiah(order.finalBiayaLainnya ?? order.biayaLainnya ?? 0) +
    normalizeIntegerRupiah(order.finalMutasiKeluar ?? 0) +
    normalizeIntegerRupiah(order.finalMutasiMasuk ?? 0) +
    normalizeIntegerRupiah(order.finalDendaSwdkllj ?? order.dendaSwdkllj ?? 0);

  const general7Sum = resolvedGeneral7.reduce(
    (s, c) => (c.isActive && c.includesInTotal ? s + c.amount : s),
    0
  );
  const customSum = Array.isArray(order.customCostItems)
    ? order.customCostItems.reduce((s: number, c: any) => s + normalizeIntegerRupiah(c?.actualCost ?? c?.basePrice ?? 0), 0)
    : 0;

  const computedScalarTotal = scalarParts + general7Sum + customSum;
  if (computedScalarTotal > 0) return computedScalarTotal;

  if (isStage5Verified && Number(order.finalCost) > 0) {
    return normalizeIntegerRupiah(order.finalCost);
  }
  if (Number(order.payment?.totalBiaya) > 0) {
    return normalizeIntegerRupiah(order.payment.totalBiaya);
  }
  return normalizeIntegerRupiah(order.totalEstimasi ?? 0);
}

export interface OrderHistoryBreakdownLine {
  label: string;
  amount: number;
  includesInTotal?: boolean;
}

/**
 * Derives realized cost breakdown lines for Order History Document Dialog (`Stage 8`),
 * preferring realized actuals (`actualCost`, confirmed Stage 5/6 general components,
 * Stage 5/8 final scalars, and `customCostItems`), strictly excluding `includesInTotal=false`
 * / inactive rows, and reconciling cleanly with `totalBiayaFinal`.
 */
export function resolveOrderHistoryRealizedBreakdown(
  rawOrder: any,
  totalEstimasiAwal: number,
  totalBiayaFinal: number
): OrderHistoryBreakdownLine[] {
  if (!rawOrder || typeof rawOrder !== "object") {
    return buildLegacyOrderHistoryFallbackLines(totalEstimasiAwal, totalBiayaFinal);
  }

  const lines: OrderHistoryBreakdownLine[] = [];
  const genItems =
    rawOrder.generalCostVariables?.items ||
    rawOrder.costSnapshot?.generalCostVariables?.items ||
    null;

  const breakdownList: any[] =
    Array.isArray(rawOrder.costBreakdown) && rawOrder.costBreakdown.length > 0
      ? rawOrder.costBreakdown
      : Array.isArray(rawOrder.costSnapshot?.breakdown) && rawOrder.costSnapshot.breakdown.length > 0
        ? rawOrder.costSnapshot.breakdown
        : Array.isArray(rawOrder.costSnapshot?.items)
          ? rawOrder.costSnapshot.items
          : [];

  const resolvedGeneral7 = resolveOrderGeneralComponentBreakdown(rawOrder);
  const resolved7Map = new Map(resolvedGeneral7.map((c) => [c.key, c]));

  const pushPositive = (label: string, rawAmt: unknown) => {
    const cleanLabel = String(label || "").trim();
    const amt = normalizeIntegerRupiah(rawAmt);
    if (cleanLabel && amt > 0) {
      lines.push({ label: cleanLabel, amount: amt, includesInTotal: true });
    }
  };

  if (breakdownList.length > 0) {
    let hasJasaRow = false;
    let hasCourierRow = false;
    let hasLainnyaRow = false;
    let hasMutasiKeluarRow = false;
    let hasMutasiMasukRow = false;
    let hasDendaSwdRow = false;
    const seenGeneralKeys = new Set<GeneralCostVariableKey>();
    const seenCustomTokens = new Set<string>();
    const varKeyCounts = new Map<GeneralCostVariableKey, number>();

    for (const it of breakdownList) {
      const k = it ? resolveGeneralCostVariableKeyFromCandidate(it) : null;
      if (k) varKeyCounts.set(k, (varKeyCounts.get(k) || 0) + 1);
    }

    for (const it of breakdownList) {
      if (!it) continue;
      if (isBreakdownCourierOrJasaOrLainnya(it, "JASA")) hasJasaRow = true;
      if (isBreakdownCourierOrJasaOrLainnya(it, "COURIER")) hasCourierRow = true;
      if (isBreakdownCourierOrJasaOrLainnya(it, "LAINNYA")) hasLainnyaRow = true;

      const catLower = String(it.category || "").toLowerCase();
      const groupLower = String(it.groupLabel || "").toLowerCase();
      if (catLower.includes("keluar") || groupLower.includes("keluar")) hasMutasiKeluarRow = true;
      if (catLower.includes("masuk") || groupLower.includes("masuk")) hasMutasiMasukRow = true;

      const idLower = String(it.itemId || it.id || "").trim().toLowerCase();
      if (idLower.includes("denda-swdkllj")) hasDendaSwdRow = true;

      const vKey = resolveGeneralCostVariableKeyFromCandidate(it);
      if (vKey) seenGeneralKeys.add(vKey);

      const tok = normalizeLookupToken(it.itemId || it.id || it.name || it.label || "");
      if (tok) seenCustomTokens.add(tok);

      const ruleEntry = vKey && genItems ? genItems[vKey] : undefined;
      const isExcluded =
        it.isActive === false ||
        it.includesInTotal === false ||
        ruleEntry?.isActive === false ||
        ruleEntry?.includesInTotal === false;
      if (isExcluded) continue;

      const resolvedComp = vKey ? resolved7Map.get(vKey) : undefined;
      const useResolvedAdmin =
        Boolean(resolvedComp?.isActualConfirmed) &&
        (resolvedComp?.source === "admin_stage5" || resolvedComp?.source === "supervisor_stage6") &&
        vKey !== null &&
        (varKeyCounts.get(vKey) || 0) === 1;

      const label = String(it.label || it.name || resolvedComp?.label || "").trim();
      const amt = useResolvedAdmin
        ? resolvedComp!.amount
        : normalizeIntegerRupiah(it.actualCost ?? it.amount ?? it.nominal ?? 0);
      pushPositive(label, amt);
    }

    if (!hasJasaRow) {
      pushPositive(
        "Biaya Jasa Layanan",
        rawOrder.finalBiayaJasa ?? rawOrder.biayaJasa ?? rawOrder.costSnapshot?.biayaJasa ?? 0
      );
    }
    if (!hasCourierRow) {
      pushPositive(
        "Biaya Antar Jemput",
        rawOrder.finalBiayaAntarJemput ?? rawOrder.biayaAntarJemput ?? rawOrder.costSnapshot?.biayaAntarJemput ?? 0
      );
    }
    if (!hasLainnyaRow) {
      pushPositive(
        "Biaya Lainnya",
        rawOrder.finalBiayaLainnya ?? rawOrder.biayaLainnya ?? rawOrder.costSnapshot?.biayaLainnya ?? 0
      );
    }
    if (!hasMutasiKeluarRow) {
      pushPositive("Biaya Mutasi Keluar", rawOrder.finalMutasiKeluar ?? 0);
    }
    if (!hasMutasiMasukRow) {
      pushPositive("Biaya Mutasi Masuk", rawOrder.finalMutasiMasuk ?? 0);
    }
    if (!hasDendaSwdRow) {
      pushPositive(
        "Denda SWDKLLJ",
        rawOrder.finalDendaSwdkllj ?? rawOrder.dendaSwdkllj ?? rawOrder.costSnapshot?.dendaSwdkllj ?? 0
      );
    }

    for (const comp of resolvedGeneral7) {
      if (seenGeneralKeys.has(comp.key)) continue;
      if (!comp.isActive || !comp.includesInTotal) continue;
      pushPositive(comp.label, comp.amount);
    }

    if (Array.isArray(rawOrder.customCostItems)) {
      for (const c of rawOrder.customCostItems) {
        if (!c) continue;
        const tok = normalizeLookupToken(c.id || c.name || "");
        if (tok && seenCustomTokens.has(tok)) continue;
        pushPositive(c.name || "Biaya Tambahan", c.actualCost ?? c.basePrice ?? 0);
      }
    }
  } else {
    // Scalar-only / Stage 5 final breakdown when no array breakdown rows exist
    for (const comp of resolvedGeneral7) {
      if (!comp.isActive || !comp.includesInTotal) continue;
      pushPositive(comp.label, comp.amount);
    }
    pushPositive("Denda SWDKLLJ", rawOrder.finalDendaSwdkllj ?? rawOrder.dendaSwdkllj ?? 0);
    pushPositive("Biaya Mutasi Keluar", rawOrder.finalMutasiKeluar ?? 0);
    pushPositive("Biaya Mutasi Masuk", rawOrder.finalMutasiMasuk ?? 0);
    pushPositive("Biaya Jasa Layanan", rawOrder.finalBiayaJasa ?? rawOrder.biayaJasa ?? 0);
    pushPositive("Biaya Antar Jemput", rawOrder.finalBiayaAntarJemput ?? rawOrder.biayaAntarJemput ?? 0);
    pushPositive("Biaya Lainnya", rawOrder.finalBiayaLainnya ?? rawOrder.biayaLainnya ?? 0);

    if (Array.isArray(rawOrder.customCostItems)) {
      for (const c of rawOrder.customCostItems) {
        if (!c) continue;
        pushPositive(c.name || "Biaya Tambahan", c.actualCost ?? c.basePrice ?? 0);
      }
    }
  }

  if (lines.length === 0) {
    return buildLegacyOrderHistoryFallbackLines(totalEstimasiAwal, totalBiayaFinal);
  }

  const linesSum = lines.reduce((s, it) => s + it.amount, 0);
  if (totalBiayaFinal > 0 && linesSum !== totalBiayaFinal) {
    lines.push({
      label: "Penyesuaian Biaya Final Aktual",
      amount: totalBiayaFinal - linesSum,
      includesInTotal: true,
    });
  }

  return lines;
}

function buildLegacyOrderHistoryFallbackLines(
  totalEstimasiAwal: number,
  totalBiayaFinal: number
): OrderHistoryBreakdownLine[] {
  const result: OrderHistoryBreakdownLine[] = [];
  if (totalEstimasiAwal !== 0) {
    result.push({
      label: "Estimasi Awal Biaya Pengurusan",
      amount: totalEstimasiAwal,
      includesInTotal: true,
    });
  }
  if (totalBiayaFinal !== totalEstimasiAwal) {
    result.push({
      label: "Penyesuaian Biaya Final Aktual",
      amount: totalBiayaFinal - totalEstimasiAwal,
      includesInTotal: true,
    });
  }
  return result;
}
