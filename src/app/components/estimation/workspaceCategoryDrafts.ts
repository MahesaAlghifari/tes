import {
  EstimationComponentRule,
  GeneralCostComponentConfig,
  ServiceFeeInputVisibilityConfig,
} from "../../../domain/estimation/types";
import { resolveTemplateComponentGeneralVariableKey } from "../../../domain/estimation/generalRulesHelpers";

export type EditableGeneralCategoryId = "A" | "B" | "C" | "D" | "E";
export type EditableRegionalCategoryId = "TJOP";
export type EditableWorkspaceCategoryId = EditableGeneralCategoryId | EditableRegionalCategoryId;

export interface VehicleDraftShape {
  koefDenda: string;
  pembagiBulan: string;
  kelipatanPembulatan?: string;
  swdklljPokok: string;
  opsenPkbNominal?: string;
  njkbMutasiMasuk?: string;
  njkbMutasiKeluar?: string;
  dendaSwdkllj: string;
  biayaCetakSkp: string;
  adminStnk: string;
  adminTnkb: string;
  components: EstimationComponentRule[];
  generalCostComponents?: GeneralCostComponentConfig[];
  serviceFeeInputSettings?: ServiceFeeInputVisibilityConfig;
  savedIncludesInTotal: Record<string, boolean>;
}

export interface GeneralWorkspaceSnapshot<TVehicle extends VehicleDraftShape = VehicleDraftShape> {
  Mobil: TVehicle;
  Motor: TVehicle;
  selectedComponents: Record<string, boolean>;
  selectedComponentsR2: Record<string, boolean>;
  mutasiPrices: Record<string, { r2?: string; r4?: string }>;
}

export interface RegionalStandardDraft {
  biayaJasaR2: string;
  biayaJasaR4: string;
  biayaAntarSaja: string;
  biayaJemputSaja: string;
  biayaAntarJemput: string;
}

export interface RegionalSamsatSlice {
  biayaJasaLengkap: string;
  jasaLengkapEnabled: boolean;
  biayaJasaR4: string;
  jasaR4Enabled: boolean;
  biayaJasaR2: string;
  jasaR2Enabled: boolean;
  tarifStatus?: "Standar" | "Khusus";
  biayaAntarSaja: string;
  biayaJemputSaja: string;
  biayaAntarJemput: string;
  antarJemputEnabled: boolean;
  antarJemputIncludesInTotal: boolean;
  savedAntarJemputIncludesInTotal?: boolean;
  operationalTarifStatus?: "Standar" | "Khusus";
}

function cloneComponentRule(rule: EstimationComponentRule): EstimationComponentRule {
  return {
    ...rule,
    ...(rule.customFormula ? { customFormula: JSON.parse(JSON.stringify(rule.customFormula)) } : {}),
  };
}

export function cloneVehicleDraft<TVehicle extends VehicleDraftShape>(draft: TVehicle): TVehicle {
  return {
    ...draft,
    components: Array.isArray(draft.components) ? draft.components.map(cloneComponentRule) : [],
    ...(Array.isArray(draft.generalCostComponents)
      ? { generalCostComponents: draft.generalCostComponents.map((g) => ({ ...g })) }
      : {}),
    ...(draft.serviceFeeInputSettings
      ? { serviceFeeInputSettings: { ...draft.serviceFeeInputSettings } }
      : {}),
    savedIncludesInTotal: { ...(draft.savedIncludesInTotal || {}) },
  };
}

export function cloneGeneralSnapshot<TVehicle extends VehicleDraftShape>(
  snap: GeneralWorkspaceSnapshot<TVehicle>
): GeneralWorkspaceSnapshot<TVehicle> {
  const mutasiPrices: Record<string, { r2?: string; r4?: string }> = {};
  for (const [key, val] of Object.entries(snap.mutasiPrices || {})) {
    mutasiPrices[key] = { ...val };
  }
  return {
    Mobil: cloneVehicleDraft(snap.Mobil),
    Motor: cloneVehicleDraft(snap.Motor),
    selectedComponents: { ...(snap.selectedComponents || {}) },
    selectedComponentsR2: { ...(snap.selectedComponentsR2 || {}) },
    mutasiPrices,
  };
}

const CAT_A_SYNCED_COMP_IDS = new Set([
  "swdkllj-pajak-baru",
  "swdkllj-baru",
  "swdkllj-masuk",
  "cetak-skp",
  "admin-stnk",
  "admin-tnkb",
  "opsen-pkb",
]);

function mergeVehicleSlice<TVehicle extends VehicleDraftShape>(
  source: TVehicle,
  target: TVehicle,
  category: "A" | "B" | "C" | "D" | "E"
): TVehicle {
  const next = cloneVehicleDraft(target);

  if (category === "A") {
    next.koefDenda = source.koefDenda;
    next.pembagiBulan = source.pembagiBulan;
    next.kelipatanPembulatan = source.kelipatanPembulatan;
    next.swdklljPokok = source.swdklljPokok;
    next.dendaSwdkllj = source.dendaSwdkllj;
    next.biayaCetakSkp = source.biayaCetakSkp;
    next.adminStnk = source.adminStnk;
    next.adminTnkb = source.adminTnkb;
    next.opsenPkbNominal = source.opsenPkbNominal;

    const srcGenMap = new Map((source.generalCostComponents || []).map((g) => [g.variableKey, g]));
    if (Array.isArray(next.generalCostComponents)) {
      next.generalCostComponents = next.generalCostComponents.map((g) => {
        const src = srcGenMap.get(g.variableKey);
        return src ? { ...g, defaultValue: src.defaultValue } : g;
      });
    }

    const srcCompMap = new Map((source.components || []).map((c) => [c.id, c]));
    next.components = next.components.map((c) => {
      const src = srcCompMap.get(c.id);
      if (!src) return c;
      const varKey = resolveTemplateComponentGeneralVariableKey(c);
      if (varKey || CAT_A_SYNCED_COMP_IDS.has(c.id)) {
        return { ...c, defaultValue: src.defaultValue };
      }
      return c;
    });
    return next;
  }

  if (category === "B") {
    next.serviceFeeInputSettings = source.serviceFeeInputSettings
      ? { ...source.serviceFeeInputSettings }
      : undefined;

    const srcGenMap = new Map((source.generalCostComponents || []).map((g) => [g.variableKey, g]));
    if (Array.isArray(next.generalCostComponents)) {
      next.generalCostComponents = next.generalCostComponents.map((g) => {
        const src = srcGenMap.get(g.variableKey);
        return src
          ? {
              ...g,
              nominalSourceMode: src.nominalSourceMode,
              ...(src.showInForm !== undefined ? { showInForm: src.showInForm } : { showInForm: undefined }),
            }
          : g;
      });
    }

    const srcCompMap = new Map((source.components || []).map((c) => [c.id, c]));
    next.components = next.components.map((c) => {
      const src = srcCompMap.get(c.id);
      if (!src) return c;
      return {
        ...c,
        ...(src.nominalSourceMode !== undefined
          ? { nominalSourceMode: src.nominalSourceMode }
          : { nominalSourceMode: undefined }),
        ...(src.showInForm !== undefined ? { showInForm: src.showInForm } : { showInForm: undefined }),
      };
    });
    return next;
  }

  if (category === "C") {
    const srcGenMap = new Map((source.generalCostComponents || []).map((g) => [g.variableKey, g]));
    if (Array.isArray(next.generalCostComponents)) {
      next.generalCostComponents = next.generalCostComponents.map((g) => {
        const src = srcGenMap.get(g.variableKey);
        return src
          ? {
              ...g,
              isActive: src.isActive,
              includesInTotal: src.includesInTotal,
              ...(src.showInBreakdown !== undefined
                ? { showInBreakdown: src.showInBreakdown }
                : { showInBreakdown: undefined }),
            }
          : g;
      });
    }

    const srcCompMap = new Map((source.components || []).map((c) => [c.id, c]));
    const targetCompMap = new Map((next.components || []).map((c) => [c.id, c]));
    const mergedComps: EstimationComponentRule[] = [];

    for (const src of source.components || []) {
      const existingTarget = targetCompMap.get(src.id);
      if (existingTarget) {
        mergedComps.push({
          ...cloneComponentRule(src),
          defaultValue: existingTarget.defaultValue,
          ...(existingTarget.nominalSourceMode !== undefined
            ? { nominalSourceMode: existingTarget.nominalSourceMode }
            : {}),
          ...(existingTarget.showInForm !== undefined
            ? { showInForm: existingTarget.showInForm }
            : {}),
        });
      } else {
        mergedComps.push(cloneComponentRule(src));
      }
    }
    for (const tComp of next.components) {
      if (!srcCompMap.has(tComp.id)) {
        mergedComps.push(tComp);
      }
    }
    next.components = mergedComps;
    next.savedIncludesInTotal = { ...(source.savedIncludesInTotal || {}) };
    return next;
  }

  if (category === "D" || category === "E") {
    return next;
  }
  return next;
}

/**
 * Merges ONLY the fields owned by `category` from `source` into `target`,
 * guaranteeing changes in one category never leak into or overwrite another category.
 */
export function mergeGeneralCategorySlice<TVehicle extends VehicleDraftShape>(params: {
  source: GeneralWorkspaceSnapshot<TVehicle>;
  target: GeneralWorkspaceSnapshot<TVehicle>;
  category: EditableGeneralCategoryId;
  mutasiCategoryItemIds?: ReadonlyArray<string>;
}): GeneralWorkspaceSnapshot<TVehicle> {
  const { source, target, category, mutasiCategoryItemIds = [] } = params;
  const next = cloneGeneralSnapshot(target);

  next.Mobil = mergeVehicleSlice(source.Mobil, target.Mobil, category);
  next.Motor = mergeVehicleSlice(source.Motor, target.Motor, category);

  if (category === "D" || category === "E") {
    for (const id of mutasiCategoryItemIds) {
      if (id in source.selectedComponents) {
        next.selectedComponents[id] = Boolean(source.selectedComponents[id]);
      } else {
        delete next.selectedComponents[id];
      }
      if (id in source.selectedComponentsR2) {
        next.selectedComponentsR2[id] = Boolean(source.selectedComponentsR2[id]);
      } else {
        delete next.selectedComponentsR2[id];
      }
      if (source.mutasiPrices && source.mutasiPrices[id]) {
        next.mutasiPrices[id] = { ...source.mutasiPrices[id] };
      } else {
        delete next.mutasiPrices[id];
      }
    }
  }

  return next;
}

export function extractGeneralCategorySignature<TVehicle extends VehicleDraftShape>(
  snap: GeneralWorkspaceSnapshot<TVehicle>,
  category: EditableGeneralCategoryId,
  mutasiCategoryItemIds: ReadonlyArray<string> = []
): string {
  const pickVehicle = (v: TVehicle) => {
    if (category === "A") {
      return {
        koefDenda: v.koefDenda,
        pembagiBulan: v.pembagiBulan,
        kelipatanPembulatan: String(v.kelipatanPembulatan ?? "1000"),
        swdklljPokok: v.swdklljPokok,
        dendaSwdkllj: v.dendaSwdkllj,
        biayaCetakSkp: v.biayaCetakSkp,
        adminStnk: v.adminStnk,
        adminTnkb: v.adminTnkb,
        opsenPkbNominal: v.opsenPkbNominal ?? "0",
        generalDefaults: (v.generalCostComponents || []).map((g) => [g.variableKey, g.defaultValue]),
      };
    }
    if (category === "B") {
      return {
        serviceFeeInputSettings: {
          samsatAsalShowInForm: v.serviceFeeInputSettings?.samsatAsalShowInForm ?? true,
          samsatTujuanShowInForm: v.serviceFeeInputSettings?.samsatTujuanShowInForm ?? true,
          tarifJasaShowInForm: v.serviceFeeInputSettings?.tarifJasaShowInForm ?? true,
          antarSajaShowInForm: v.serviceFeeInputSettings?.antarSajaShowInForm ?? true,
          jemputSajaShowInForm: v.serviceFeeInputSettings?.jemputSajaShowInForm ?? true,
          antarJemputShowInForm: v.serviceFeeInputSettings?.antarJemputShowInForm ?? true,
          pkbBerlakuSdShowInForm: v.serviceFeeInputSettings?.pkbBerlakuSdShowInForm ?? true,
          masaBerlakuStnkShowInForm: v.serviceFeeInputSettings?.masaBerlakuStnkShowInForm ?? true,
        },
        generalModes: (v.generalCostComponents || []).map((g) => [
          g.variableKey,
          g.showInForm !== false,
          g.nominalSourceMode || "manual",
        ]),
      };
    }
    if (category === "C") {
      return {
        components: (v.components || []).map((c) => ({
          id: c.id,
          isActive: Boolean(c.isActive),
          includesInTotal: Boolean(c.includesInTotal),
          showInBreakdown: c.showInBreakdown !== false,
          valueType: c.valueType,
          customFormula: c.customFormula || null,
          humanFormula: c.humanFormula || "",
        })),
      };
    }
    return {};
  };

  if (category === "D" || category === "E") {
    const sortedIds = [...mutasiCategoryItemIds].sort();
    return JSON.stringify({
      Mobil: pickVehicle(snap.Mobil),
      Motor: pickVehicle(snap.Motor),
      mutasi: sortedIds.map((id) => ({
        id,
        r4: Boolean(snap.selectedComponents?.[id]),
        r2: Boolean(snap.selectedComponentsR2?.[id]),
        price: snap.mutasiPrices?.[id] || null,
      })),
    });
  }

  return JSON.stringify({
    Mobil: pickVehicle(snap.Mobil),
    Motor: pickVehicle(snap.Motor),
  });
}

export function isGeneralCategoryDirty<TVehicle extends VehicleDraftShape>(
  current: GeneralWorkspaceSnapshot<TVehicle>,
  baseline: GeneralWorkspaceSnapshot<TVehicle> | null | undefined,
  category: EditableGeneralCategoryId,
  mutasiCategoryItemIds: ReadonlyArray<string> = []
): boolean {
  if (!baseline) return false;
  return (
    extractGeneralCategorySignature(current, category, mutasiCategoryItemIds) !==
    extractGeneralCategorySignature(baseline, category, mutasiCategoryItemIds)
  );
}

export function extractRegionalCategorySignature<TSamsat extends RegionalSamsatSlice>(params: {
  std: RegionalStandardDraft;
  samsat: TSamsat;
  category: EditableRegionalCategoryId | "TJ" | "OP";
}): string {
  const { std, samsat, category } = params;
  if (category === "TJ") {
    return JSON.stringify({
      stdR2: String(std.biayaJasaR2 ?? "0"),
      stdR4: String(std.biayaJasaR4 ?? "0"),
      rowR2: String(samsat.biayaJasaR2 ?? "0"),
      rowR4: String(samsat.biayaJasaR4 ?? "0"),
      enR2: Boolean(samsat.jasaR2Enabled),
      enR4: Boolean(samsat.jasaR4Enabled),
    });
  }
  if (category === "OP") {
    return JSON.stringify({
      stdAntar: String(std.biayaAntarSaja ?? "0"),
      stdJemput: String(std.biayaJemputSaja ?? "0"),
      stdAj: String(std.biayaAntarJemput ?? "0"),
      rowAntar: String(samsat.biayaAntarSaja ?? "0"),
      rowJemput: String(samsat.biayaJemputSaja ?? "0"),
      rowAj: String(samsat.biayaAntarJemput ?? "0"),
      enAj: Boolean(samsat.antarJemputEnabled),
    });
  }
  return JSON.stringify({
    stdR2: String(std.biayaJasaR2 ?? "0"),
    stdR4: String(std.biayaJasaR4 ?? "0"),
    rowR2: String(samsat.biayaJasaR2 ?? "0"),
    rowR4: String(samsat.biayaJasaR4 ?? "0"),
    enR2: Boolean(samsat.jasaR2Enabled),
    enR4: Boolean(samsat.jasaR4Enabled),
    stdAntar: String(std.biayaAntarSaja ?? "0"),
    stdJemput: String(std.biayaJemputSaja ?? "0"),
    stdAj: String(std.biayaAntarJemput ?? "0"),
    rowAntar: String(samsat.biayaAntarSaja ?? "0"),
    rowJemput: String(samsat.biayaJemputSaja ?? "0"),
    rowAj: String(samsat.biayaAntarJemput ?? "0"),
    enAj: Boolean(samsat.antarJemputEnabled),
  });
}

export function isRegionalCategoryDirty<TSamsat extends RegionalSamsatSlice>(params: {
  currentStd: RegionalStandardDraft;
  baselineStd: RegionalStandardDraft;
  currentSamsat: TSamsat;
  baselineSamsat: TSamsat;
  category: EditableRegionalCategoryId | "TJ" | "OP";
}): boolean {
  return (
    extractRegionalCategorySignature({
      std: params.currentStd,
      samsat: params.currentSamsat,
      category: params.category,
    }) !==
    extractRegionalCategorySignature({
      std: params.baselineStd,
      samsat: params.baselineSamsat,
      category: params.category,
    })
  );
}

export function mergeRegionalCategorySlice<TSamsat extends RegionalSamsatSlice>(params: {
  sourceStd: RegionalStandardDraft;
  targetStd: RegionalStandardDraft;
  sourceSamsat: TSamsat;
  targetSamsat: TSamsat;
  category: EditableRegionalCategoryId;
}): { std: RegionalStandardDraft; samsat: TSamsat } {
  const { sourceStd, targetStd, sourceSamsat, targetSamsat } = params;
  return {
    std: {
      ...targetStd,
      biayaJasaR2: sourceStd.biayaJasaR2,
      biayaJasaR4: sourceStd.biayaJasaR4,
      biayaAntarSaja: sourceStd.biayaAntarSaja,
      biayaJemputSaja: sourceStd.biayaJemputSaja,
      biayaAntarJemput: sourceStd.biayaAntarJemput,
    },
    samsat: {
      ...targetSamsat,
      biayaJasaR2: sourceSamsat.biayaJasaR2,
      biayaJasaR4: sourceSamsat.biayaJasaR4,
      biayaJasaLengkap: sourceSamsat.biayaJasaLengkap,
      jasaR2Enabled: sourceSamsat.jasaR2Enabled,
      jasaR4Enabled: sourceSamsat.jasaR4Enabled,
      jasaLengkapEnabled: sourceSamsat.jasaLengkapEnabled,
      tarifStatus: sourceSamsat.tarifStatus,
      biayaAntarSaja: sourceSamsat.biayaAntarSaja,
      biayaJemputSaja: sourceSamsat.biayaJemputSaja,
      biayaAntarJemput: sourceSamsat.biayaAntarJemput,
      antarJemputEnabled: sourceSamsat.antarJemputEnabled,
      antarJemputIncludesInTotal: sourceSamsat.antarJemputIncludesInTotal,
      savedAntarJemputIncludesInTotal: sourceSamsat.savedAntarJemputIncludesInTotal,
      operationalTarifStatus: sourceSamsat.operationalTarifStatus,
    },
  };
}
