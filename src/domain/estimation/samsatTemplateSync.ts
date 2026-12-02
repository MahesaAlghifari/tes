/**
 * Shared Estimation Template -> Messenger Samsat Component Resolver
 * Admin SUN89 — Biro Jasa Management System
 *
 * Pure domain helper (zero React, DOM, or SQLite dependencies) used symmetrically by
 * both backend (`samsatComponentSync.ts`) and frontend (`messengerTaskAdapter.ts`).
 */

import { EstimationComponentRule, EstimationTemplateConfig } from "./types";
import { createPercentageFormulaSpec, evaluateFormulaSpec, resolveCanonicalNjkb } from "./formulaBuilder";

export interface ResolvedTemplateSamsatComponent {
  id: string;
  name: string;
  category: string;
  basePrice: number;
  nominal: number;
  masterPrice: number;
  required: boolean;
  displayOrder: number;
  fromTemplateConfig: true;
}

/**
 * Identifies Admin-side SKP / ACC ID components (`cetak-skp`, `ADM-04`, `ADM-05`, "Proses dan ACC ID")
 * that belong to Admin/Finance reconciliation rather than Messenger field Samsat work.
 */
export function isAdminAccIdOrSkpComponent(comp: {
  id?: string | null;
  itemId?: string | null;
  componentId?: string | null;
  code?: string | null;
  name?: string | null;
  ruleId?: string | null;
  category?: string | null;
} | null | undefined): boolean {
  if (!comp) return false;
  const idLower = String(comp.id ?? comp.itemId ?? comp.componentId ?? "").trim().toLowerCase();
  const codeLower = String(comp.code ?? "").trim().toLowerCase();
  const ruleUpper = String(comp.ruleId ?? "").trim().toUpperCase();
  const nameLower = String(comp.name ?? "").trim().toLowerCase();
  if (
    idLower === "cetak-skp" ||
    idLower === "adm-04" ||
    idLower === "adm-05" ||
    idLower === "proses-dan-acc-id" ||
    codeLower === "adm-04" ||
    codeLower === "adm-05" ||
    ruleUpper === "CETAK_SKP"
  ) {
    return true;
  }
  if (/proses\s*(dan|&)\s*acc\s*id/i.test(nameLower)) {
    return true;
  }
  return false;
}

const TEMPLATE_CATEGORY_LABELS: Record<string, string> = {
  PKB: "PKB",
  DENDA_PKB: "Denda PKB",
  SWDKLLJ: "SWDKLLJ",
  DENDA_SWDKLLJ: "Denda SWDKLLJ",
  ADMIN: "Administrasi",
  PROSES: "Proses Samsat",
  BBN: "BBN",
  INSIDENTAL: "Insidental",
  PAJAK: "Pajak",
};

function normalizeLookupKey(val: string | undefined | null): string {
  return String(val || "")
    .trim()
    .toLowerCase()
    .replace(/\s+/g, " ");
}

function resolveSnapshotBreakdownNominal(
  order: any,
  comp: { id?: string; name?: string }
): number | null {
  const breakdown = Array.isArray(order?.costSnapshot?.breakdown)
    ? order.costSnapshot.breakdown
    : Array.isArray(order?.costBreakdown)
      ? order.costBreakdown
      : [];
  if (breakdown.length === 0) return null;

  const targetId = normalizeLookupKey(comp.id);
  const targetName = normalizeLookupKey(comp.name);

  for (const item of breakdown) {
    if (!item) continue;
    const itemId = normalizeLookupKey(item.itemId || item.id);
    const itemName = normalizeLookupKey(item.name);
    if ((targetId && itemId === targetId) || (targetName && itemName === targetName)) {
      const amt = Number(item.amount);
      if (Number.isFinite(amt) && amt >= 0) return amt;
    }
  }
  return null;
}

function resolveTemplateComponentEstimatedNominal(
  order: any,
  template: EstimationTemplateConfig,
  comp: EstimationComponentRule
): number {
  const fromSnapshot = resolveSnapshotBreakdownNominal(order, comp);
  if (fromSnapshot !== null) return fromSnapshot;

  if (comp.id === "opsen-pkb" || comp.ruleId === "OPSEN_PKB") {
    const opsen = Number(template.opsenPkbNominal ?? comp.defaultValue ?? 0);
    return Number.isFinite(opsen) && opsen >= 0 ? opsen : 0;
  }
  if (comp.id === "cetak-skp" || comp.ruleId === "CETAK_SKP") {
    const skp = Number(template.biayaCetakSkp ?? comp.defaultValue ?? 0);
    return Number.isFinite(skp) && skp >= 0 ? skp : 0;
  }
  if (comp.id === "swdkllj-pajak-baru" || comp.ruleId === "SWDKLLJ_PAJAK_BARU") {
    const swd = Number(template.swdklljPokok ?? comp.defaultValue ?? 0);
    return Number.isFinite(swd) && swd >= 0 ? swd : 0;
  }
  if (comp.id === "admin-stnk" || comp.ruleId === "ADMIN_STNK") {
    const isTahunan = template.serviceType === "Tahunan";
    const adm = isTahunan ? 0 : Number(template.adminStnk ?? comp.defaultValue ?? 0);
    return Number.isFinite(adm) && adm >= 0 ? adm : 0;
  }
  if (comp.id === "admin-tnkb" || comp.ruleId === "ADMIN_TNKB") {
    const isTahunan = template.serviceType === "Tahunan";
    const tnkb = isTahunan ? 0 : Number(template.adminTnkb ?? comp.defaultValue ?? 0);
    return Number.isFinite(tnkb) && tnkb >= 0 ? tnkb : 0;
  }

  const defVal = Number(comp.defaultValue ?? 0);
  return Number.isFinite(defVal) && defVal >= 0 ? defVal : 0;
}

export function hasGeneralEstimationTemplate(service: string | undefined | null): boolean {
  const normalized = String(service || "").toLowerCase();
  return (
    normalized.includes("1 tahun") ||
    normalized === "tahunan" ||
    normalized.includes("5 tahun") ||
    normalized.includes("balik") ||
    normalized.includes("bbn") ||
    normalized.includes("antar samsat") ||
    normalized.includes("asal samsat") ||
    normalized.includes("mutasi as") ||
    normalized.includes("luar daerah") ||
    normalized.includes("antar daerah") ||
    normalized.includes("mutasi ld") ||
    normalized.includes("mutasi")
  );
}

const GENERAL_KEY_METADATA_MAP: Record<
  string,
  { id: string; name: string; category: string }
> = {
  bbnkb: { id: "general-bbnkb", name: "BBNKB", category: "Pajak" },
  opsenBbnkb: { id: "general-opsenBbnkb", name: "OPSEN BBNKB", category: "Pajak" },
  pkb: { id: "general-pkb", name: "PKB", category: "Pajak" },
  opsenPkb: { id: "general-opsenPkb", name: "OPSEN PKB", category: "Pajak" },
  swdkllj: { id: "general-swdkllj", name: "SWDKLLJ", category: "Pajak" },
  penerbitanStnk: { id: "general-penerbitanStnk", name: "Penerbitan STNK", category: "Administrasi" },
  penerbitanTnkb: { id: "general-penerbitanTnkb", name: "Penerbitan TNKB", category: "Administrasi" },
};

const GRANULAR_TPL_IDS = new Set([
  "pkb-tertunggak",
  "swdkllj-tertunggak",
  "denda-pkb-tertunggak",
  "denda-swdkllj-tertunggak",
  "denda-pkb-pajak-baru",
  "denda-swdkllj-pajak-baru",
]);

function resolveTemplateGeneralVarKey(comp: {
  id?: string | null;
  variableKey?: string | null;
  ruleId?: string | null;
  name?: string | null;
}): string | null {
  if (comp.variableKey && GENERAL_KEY_METADATA_MAP[comp.variableKey]) {
    return comp.variableKey;
  }
  const idLower = normalizeLookupKey(comp.id);
  if (idLower && GRANULAR_TPL_IDS.has(idLower)) return null;
  const ruleUpper = String(comp.ruleId || "").trim().toUpperCase();
  const nameLower = normalizeLookupKey(comp.name);

  if (idLower === "bbn" || idLower === "bbn-1" || idLower === "bbnkb" || idLower === "general-bbnkb" || ruleUpper === "BBN_POKOK") {
    return "bbnkb";
  }
  if (
    idLower === "opsen-bbnkb" ||
    idLower === "opsenbbnkb" ||
    idLower === "general-opsenbbnkb" ||
    nameLower.includes("opsen bbnkb")
  ) {
    return "opsenBbnkb";
  }
  if (idLower === "pkb" || idLower === "pajak-pkb" || idLower === "pajak-baru" || idLower === "pkb-baru" || idLower === "general-pkb") {
    return "pkb";
  }
  if (idLower === "opsen-pkb" || idLower === "pajak-opsen-pkb" || idLower === "general-opsenpkb" || ruleUpper === "OPSEN_PKB") {
    return "opsenPkb";
  }
  if (idLower === "swdkllj" || idLower === "swdkllj-pajak-baru" || idLower === "general-swdkllj" || ruleUpper === "SWDKLLJ_PAJAK_BARU") {
    return "swdkllj";
  }
  if (
    idLower === "admin-stnk" ||
    idLower === "administrasi-stnk" ||
    idLower === "penerbitan-stnk" ||
    idLower === "general-penerbitanstnk" ||
    ruleUpper === "ADMIN_STNK"
  ) {
    return "penerbitanStnk";
  }
  if (
    idLower === "admin-tnkb" ||
    idLower === "administrasi-tnkb" ||
    idLower === "penerbitan-tnkb" ||
    idLower === "general-penerbitantnkb" ||
    ruleUpper === "ADMIN_TNKB"
  ) {
    return "penerbitanTnkb";
  }
  return null;
}

/**
 * Extracts active Samsat checklist components from a service+vehicle EstimationTemplateConfig.
 * Excludes inactive components (`isActive === false`) and company fee/internal rows (`JASA`, `ACC_ID`).
 */
export function extractActiveEstimationTemplateComponents(
  order: any,
  template: EstimationTemplateConfig | undefined | null
): ResolvedTemplateSamsatComponent[] {
  if (!template) return [];
  const rawComponents = Array.isArray(template.components) ? template.components : [];
  const rawGeneral = Array.isArray((template as any).generalCostComponents)
    ? (template as any).generalCostComponents
    : [];
  if (rawComponents.length === 0 && rawGeneral.length === 0) return [];

  const result: ResolvedTemplateSamsatComponent[] = [];
  const seenIds = new Set<string>();
  const seenVarKeys = new Set<string>();
  const disabledVarKeys = new Set<string>();
  const sorted = [...rawComponents].sort(
    (a, b) => Number(a.displayOrder ?? 999) - Number(b.displayOrder ?? 999)
  );

  for (const comp of sorted) {
    if (!comp) continue;
    const mappedVar = resolveTemplateGeneralVarKey(comp);
    if (comp.isActive === false) {
      const genOverride = mappedVar
        ? rawGeneral.find((g: any) => g && g.variableKey === mappedVar)
        : undefined;
      if (mappedVar && !(genOverride && genOverride.isActive === true)) {
        disabledVarKeys.add(mappedVar);
      }
      continue;
    }
    const catUpper = String(comp.category || "").toUpperCase();
    const idLower = normalizeLookupKey(comp.id);
    if (
      catUpper === "JASA" ||
      catUpper === "ACC_ID" ||
      idLower === "jasa" ||
      isAdminAccIdOrSkpComponent(comp)
    ) {
      continue;
    }
    if (!comp.id || !comp.name) continue;
    if (seenIds.has(idLower)) continue;
    seenIds.add(idLower);
    if (mappedVar) seenVarKeys.add(mappedVar);

    const estimatedNominal = resolveTemplateComponentEstimatedNominal(order, template, comp);
    result.push({
      id: comp.id,
      name: comp.name,
      category: TEMPLATE_CATEGORY_LABELS[catUpper] || comp.category || "Pajak & Samsat",
      basePrice: estimatedNominal,
      nominal: estimatedNominal,
      masterPrice: estimatedNominal,
      required: comp.includesInTotal !== false,
      displayOrder: Number(comp.displayOrder ?? result.length + 1),
      fromTemplateConfig: true,
    });
  }

  // Ensure OPSEN PKB configured at template header appears if not already explicitly listed/disabled
  const explicitOpsen = sorted.find(
    (c) => normalizeLookupKey(c.id) === "opsen-pkb" || c.ruleId === "OPSEN_PKB"
  );
  const opsenNominal = Number(template.opsenPkbNominal ?? 0);
  if (!explicitOpsen && Number.isFinite(opsenNominal) && opsenNominal > 0) {
    const snapOpsen = resolveSnapshotBreakdownNominal(order, {
      id: "opsen-pkb",
      name: "OPSEN PKB",
    });
    const amt = snapOpsen !== null ? snapOpsen : opsenNominal;
    seenIds.add("opsen-pkb");
    seenVarKeys.add("opsenPkb");
    result.push({
      id: "opsen-pkb",
      name: "OPSEN PKB",
      category: "Pajak",
      basePrice: amt,
      nominal: amt,
      masterPrice: amt,
      required: true,
      displayOrder: result.length + 1,
      fromTemplateConfig: true,
    });
  }

  // Ensure active Tab 2 General Cost components (e.g. OPSEN BBNKB on Balik Nama / Mutasi)
  // are surfaced when omitted from legacy `template.components[]`, without duplicating granular rows.
  const orderGenItems =
    order?.generalCostVariables?.items || order?.costSnapshot?.generalCostVariables?.items || null;
  for (const genCfg of rawGeneral) {
    if (!genCfg || genCfg.isActive !== true) continue;
    const varKey = String(genCfg.variableKey || "").trim();
    const meta = GENERAL_KEY_METADATA_MAP[varKey];
    if (!meta) continue;
    if (seenVarKeys.has(varKey) || disabledVarKeys.has(varKey)) continue;
    const orderEntry = orderGenItems ? orderGenItems[varKey] : null;
    if (orderEntry && orderEntry.isActive === false) continue;

    const idLower = normalizeLookupKey(meta.id);
    if (seenIds.has(idLower)) continue;

    const fromOrderVar =
      orderEntry && Number.isFinite(Number(orderEntry.estimatedAmount))
        ? Math.max(0, Math.round(Number(orderEntry.estimatedAmount)))
        : null;
    const fromSnap = resolveSnapshotBreakdownNominal(order, {
      id: meta.id,
      name: meta.name,
    });
    const mode = String(genCfg.nominalSourceMode || "manual");
    const rawDef = Math.max(0, Math.round(Number(genCfg.defaultValue ?? 0) || 0));
    const ratePct = Number(genCfg.ratePercentage ?? 0);
    let derivedFromMode = rawDef;
    if ((mode === "percentage_pkb" || mode === "percentage_njkb") && Number.isFinite(ratePct) && ratePct > 0) {
      const pkbBase = Math.max(0, Number(order?.nominalPkbTerakhir ?? order?.pkb ?? 0) || 0);
      const njkbBase = resolveCanonicalNjkb({
        njkb: typeof order?.njkb === "number" ? order.njkb : undefined,
        template,
      }).njkb;
      const basisVal = mode === "percentage_njkb" ? njkbBase : pkbBase;
      if (basisVal > 0) {
        const evalRes = evaluateFormulaSpec(
          createPercentageFormulaSpec(mode === "percentage_njkb" ? "njkb" : "pkb", ratePct),
          {
            pkbDasar: pkbBase,
            tahunTunggakan: 0,
            bulanTunggakan: 0,
            bulanKalender: 0,
            tahunMasaBerlakuStnk: 0,
            hariMasaBerlakuStnk: 0,
            njkb: njkbBase,
            isJabar: false,
            isFreePenalty: false,
            isFreeBbn: true,
            template,
            allComponents: template.components || [],
          }
        );
        derivedFromMode = evalRes.valid ? evalRes.value : rawDef;
      }
    }
    const amt = fromOrderVar ?? fromSnap ?? derivedFromMode;

    seenIds.add(idLower);
    seenVarKeys.add(varKey);
    result.push({
      id: meta.id,
      name: meta.name,
      category: meta.category,
      basePrice: amt,
      nominal: amt,
      masterPrice: amt,
      required: genCfg.includesInTotal !== false,
      displayOrder: result.length + 1,
      fromTemplateConfig: true,
    });
  }

  return result;
}

export interface SamsatCompletionValidationResult {
  allowed: boolean;
  code?: string;
  error?: string;
  totalComponents: number;
  completedComponents: number;
  incompleteComponents: string[];
  unconfirmedMandatoryComponents: string[];
}

/**
 * Extracts normalized IDs and names of mandatory estimation components from the order's
 * frozen costSnapshot.breakdown (non-Jasa, non-ACC_ID items with estimated amount > 0).
 */
export function resolveMandatoryEstimationBreakdownKeys(order: any): {
  ids: Set<string>;
  names: Set<string>;
} {
  const ids = new Set<string>();
  const names = new Set<string>();
  const breakdown = Array.isArray(order?.costSnapshot?.breakdown)
    ? order.costSnapshot.breakdown
    : Array.isArray(order?.costBreakdown)
      ? order.costBreakdown
      : [];

  for (const item of breakdown) {
    if (!item) continue;
    const amt = Number(item.amount ?? 0);
    if (!Number.isFinite(amt) || amt <= 0) continue;
    const catUpper = String(item.category || "").toUpperCase();
    const idLower = normalizeLookupKey(item.itemId || item.id);
    if (catUpper === "JASA" || catUpper === "ACC_ID" || idLower === "jasa" || idLower === "fee-01") {
      continue;
    }
    if (idLower) ids.add(idLower);
    const nameLower = normalizeLookupKey(item.name);
    if (nameLower) names.add(nameLower);
  }

  return { ids, names };
}

/**
 * Shared authoritative Stage 4 Samsat completion validation used symmetrically by backend
 * (`orderService.ts:validateSamsatCompletion`) and frontend (`messengerTaskAdapter.ts:validateSamsatComponents`).
 *
 * Rules:
 * - Workflow/process components (!fromTemplateConfig) and manually added field items always require COMPLETED status.
 * - Any component explicitly moved to IN_PROGRESS or WAITING must reach COMPLETED before finishing Samsat.
 * - Active template components included with positive amount in costSnapshot.breakdown are MANDATORY actual costs:
 *   Messenger must explicitly confirm or edit their actual cost before completing Samsat.
 * - Zero-amount / incidental template components remain OPTIONAL while untouched (NOT_STARTED).
 */
export function evaluateSamsatComponentValidation(order: any): SamsatCompletionValidationResult {
  const mandatoryKeys = resolveMandatoryEstimationBreakdownKeys(order);
  const componentMap = new Map<
    string,
    {
      id: string;
      name: string;
      status: string;
      fromTemplateConfig?: boolean;
      addedManually?: boolean;
      isCustom?: boolean;
      isActualConfirmed?: boolean;
      actualOrderPrice?: number;
    }
  >();

  if (Array.isArray(order?.samsatProcesses)) {
    for (const p of order.samsatProcesses) {
      if (!p || !p.name) continue;
      const id = String(p.id || p.name).trim();
      const rawStatus = String(p.status || "").trim();
      let normalizedStatus = "NOT_STARTED";
      if (rawStatus === "Selesai" || rawStatus === "COMPLETED") {
        normalizedStatus = "COMPLETED";
      } else if (rawStatus === "Dalam Proses" || rawStatus === "IN_PROGRESS") {
        normalizedStatus = "IN_PROGRESS";
      } else if (rawStatus === "Menunggu" || rawStatus === "WAITING") {
        normalizedStatus = "WAITING";
      }
      componentMap.set(id, {
        id,
        name: String(p.name),
        status: normalizedStatus,
        fromTemplateConfig: Boolean((p as any).fromTemplateConfig),
        isActualConfirmed:
          typeof (p as any).isActualConfirmed === "boolean" ? (p as any).isActualConfirmed : undefined,
        actualOrderPrice: typeof p.actualCost === "number" ? p.actualCost : undefined,
      });
    }
  }

  if (order?.messengerComponentProgress && typeof order.messengerComponentProgress === "object") {
    for (const [id, comp] of Object.entries<any>(order.messengerComponentProgress)) {
      if (!comp || !comp.name) continue;
      const rawStatus = String(comp.status || "").trim();
      let normalizedStatus = "NOT_STARTED";
      if (rawStatus === "COMPLETED" || rawStatus === "Selesai") {
        normalizedStatus = "COMPLETED";
      } else if (rawStatus === "IN_PROGRESS" || rawStatus === "Dalam Proses") {
        normalizedStatus = "IN_PROGRESS";
      } else if (rawStatus === "WAITING" || rawStatus === "Menunggu") {
        normalizedStatus = "WAITING";
      }
      const compKey = String(comp.componentId || id).trim();
      const prev = componentMap.get(compKey);
      componentMap.set(compKey, {
        id: compKey,
        name: String(comp.name),
        status: normalizedStatus,
        fromTemplateConfig:
          typeof comp.fromTemplateConfig === "boolean" ? comp.fromTemplateConfig : prev?.fromTemplateConfig,
        addedManually: Boolean(comp.addedManually),
        isCustom: Boolean(comp.isCustom),
        isActualConfirmed:
          typeof comp.isActualConfirmed === "boolean" ? comp.isActualConfirmed : prev?.isActualConfirmed,
        actualOrderPrice:
          typeof comp.actualOrderPrice === "number" ? comp.actualOrderPrice : prev?.actualOrderPrice,
      });
    }
  }

  const allComponents = Array.from(componentMap.values());
  if (allComponents.length === 0) {
    return {
      allowed: true,
      totalComponents: 0,
      completedComponents: 0,
      incompleteComponents: [],
      unconfirmedMandatoryComponents: [],
    };
  }

  const blockers: Array<{ name: string; label: string; isUnconfirmedActual: boolean }> = [];

  for (const c of allComponents) {
    const idLower = normalizeLookupKey(c.id);
    const nameLower = normalizeLookupKey(c.name);
    const isInMandatoryBreakdown = mandatoryKeys.ids.has(idLower) || mandatoryKeys.names.has(nameLower);
    const isWorkflowOrManual = !c.fromTemplateConfig || Boolean(c.addedManually) || Boolean(c.isCustom);
    const isStartedOrPaused = c.status === "IN_PROGRESS" || c.status === "WAITING";
    const isConfirmedActual =
      c.isActualConfirmed === true ||
      (typeof c.actualOrderPrice === "number" && Number.isFinite(c.actualOrderPrice));

    if (isWorkflowOrManual) {
      if (c.status !== "COMPLETED") {
        blockers.push({ name: c.name, label: `${c.name} (${c.status})`, isUnconfirmedActual: false });
      }
      continue;
    }

    // Template estimation component rules
    if (isStartedOrPaused) {
      blockers.push({ name: c.name, label: `${c.name} (${c.status})`, isUnconfirmedActual: false });
      continue;
    }

    if (isInMandatoryBreakdown && !isConfirmedActual) {
      blockers.push({
        name: c.name,
        label: `${c.name} (Belum Dikonfirmasi Aktual)`,
        isUnconfirmedActual: true,
      });
    }
  }

  if (blockers.length > 0) {
    const unconfirmedMandatory = blockers.filter((b) => b.isUnconfirmedActual).map((b) => b.name);
    return {
      allowed: false,
      code: "SAMSAT_COMPONENTS_INCOMPLETE",
      error: `Terdapat ${blockers.length} komponen loket/estimasi wajib yang belum selesai atau belum dikonfirmasi biaya aktualnya: ${blockers.map((b) => b.label).join(", ")}.`,
      totalComponents: allComponents.length,
      completedComponents: allComponents.length - blockers.length,
      incompleteComponents: blockers.map((b) => b.name),
      unconfirmedMandatoryComponents: unconfirmedMandatory,
    };
  }

  return {
    allowed: true,
    totalComponents: allComponents.length,
    completedComponents: allComponents.length,
    incompleteComponents: [],
    unconfirmedMandatoryComponents: [],
  };
}
