/**
 * Pure Domain Structured Formula Builder, Validator & Evaluator
 * Admin SUN89 — Biro Jasa Management System
 *
 * Replaces fragile expression strings with a strictly typed, cycle-safe,
 * section-grouped formula AST shared identically by:
 * - Edit Formula Modal & Preview
 * - Real-Time Simulation (R2 & R4)
 * - Estimation Engine & Buat Order
 * - Server Template Validator
 */

import { parseDateParts, toIsoDateString } from "./excelDateUtils";
import {
  ComponentCategory,
  ComponentFormulaSpec,
  EstimationComponentRule,
  EstimationGeneralVariableKey,
  EstimationServiceType,
  EstimationTemplateConfig,
  FormulaOperand,
  FormulaOperator,
  FormulaSectionId,
} from "./types";

export const FORMULA_OPERATORS: ReadonlyArray<{
  op: FormulaOperator;
  label: string;
  symbol: string;
}> = [
  { op: "+", label: "Tambah (+)", symbol: "+" },
  { op: "-", label: "Kurang (-)", symbol: "-" },
  { op: "*", label: "Kali (×)", symbol: "×" },
  { op: "/", label: "Bagi (÷)", symbol: "÷" },
];

export interface CanonicalNjkbResolution {
  njkb: number;
  source: "input" | "legacy_masuk" | "legacy_keluar" | "none";
}

/**
 * Single Source of Truth resolver for NJKB across Buat Order, Simulation, Live Preview,
 * Public Estimator, and Formula Builder (`a2.njkbReferensi` / `b2.njkbInput`).
 * Priority: explicit transaction/simulation NJKB -> legacy template njkbMutasiMasuk (> 0)
 * -> legacy template njkbMutasiKeluar (> 0) -> 0.
 */
export function resolveCanonicalNjkb(params: {
  njkb?: number | null;
  template?: { njkbMutasiMasuk?: number | null; njkbMutasiKeluar?: number | null } | null;
  result?: { njkbResolved?: number; njkbMutasiMasuk?: number; njkbMutasiKeluar?: number } | null;
}): CanonicalNjkbResolution {
  if (
    typeof params.njkb === "number" &&
    Number.isFinite(params.njkb) &&
    params.njkb >= 0
  ) {
    return { njkb: Math.round(params.njkb), source: "input" };
  }
  if (
    typeof params.result?.njkbResolved === "number" &&
    Number.isFinite(params.result.njkbResolved) &&
    params.result.njkbResolved > 0
  ) {
    return { njkb: Math.round(params.result.njkbResolved), source: "input" };
  }

  const rawMasuk = params.template?.njkbMutasiMasuk ?? params.result?.njkbMutasiMasuk;
  const legacyMasuk =
    typeof rawMasuk === "number" && Number.isFinite(rawMasuk)
      ? Math.max(0, Math.round(rawMasuk))
      : 0;
  if (legacyMasuk > 0) {
    return { njkb: legacyMasuk, source: "legacy_masuk" };
  }

  const rawKeluar = params.template?.njkbMutasiKeluar ?? params.result?.njkbMutasiKeluar;
  const legacyKeluar =
    typeof rawKeluar === "number" && Number.isFinite(rawKeluar)
      ? Math.max(0, Math.round(rawKeluar))
      : 0;
  if (legacyKeluar > 0) {
    return { njkb: legacyKeluar, source: "legacy_keluar" };
  }

  return { njkb: 0, source: "none" };
}

/**
 * Builds a canonical formula AST for percentage-based pricing (`basis * rate / 100`).
 */
export function createPercentageFormulaSpec(
  basis: "pkb" | "njkb",
  ratePercentage: number,
  roundToRp1000 = false
): ComponentFormulaSpec {
  const safeRate =
    typeof ratePercentage === "number" && Number.isFinite(ratePercentage) && ratePercentage >= 0
      ? ratePercentage
      : 0;
  return {
    primary: {
      section: "B2",
      variableKey: basis === "njkb" ? "b2.njkbInput" : "b2.pkbDasar",
    },
    steps: [
      { op: "*", section: "FIXED", variableKey: "", fixedValue: safeRate },
      { op: "/", section: "FIXED", variableKey: "", fixedValue: 100 },
    ],
    ...(roundToRp1000 ? { roundToRp1000: true } : {}),
  };
}

/**
 * Converts a legacy `percentage_pkb` / `percentage_njkb` component or general config
 * into a canonical `ComponentFormulaSpec` (`basis * rate / 100`).
 */
export function migratePercentageRuleToCanonicalFormula(candidate: {
  nominalSourceMode?: string;
  ratePercentage?: number;
  customFormula?: ComponentFormulaSpec;
  roundToRp1000?: boolean;
}): ComponentFormulaSpec | undefined {
  if (candidate?.customFormula) return candidate.customFormula;
  const mode = String(candidate?.nominalSourceMode || "").trim();
  const rate = Number(candidate?.ratePercentage ?? 0);
  if (!Number.isFinite(rate) || rate < 0) return undefined;
  if (mode === "percentage_pkb" || mode === "percentage") {
    return createPercentageFormulaSpec("pkb", rate, Boolean(candidate.roundToRp1000));
  }
  if (mode === "percentage_njkb") {
    return createPercentageFormulaSpec("njkb", rate, Boolean(candidate.roundToRp1000));
  }
  return undefined;
}

/**
 * Migrates any legacy `percentage_pkb` / `percentage_njkb` / `ratePercentage` entries on a template
 * into canonical `customFormula` (`basis * rate / 100`) entries while preserving computed values.
 */
export function migrateTemplatePercentageModes(template: EstimationTemplateConfig): {
  template: EstimationTemplateConfig;
  migratedKeys: string[];
} {
  const migratedKeys: string[] = [];
  const generalByKey = new Map<
    string,
    {
      spec: ComponentFormulaSpec;
      cfg: NonNullable<EstimationTemplateConfig["generalCostComponents"]>[number];
    }
  >();

  const nextGeneral = Array.isArray(template.generalCostComponents)
    ? template.generalCostComponents.map((g) => {
        if (g.nominalSourceMode === "percentage_pkb" || g.nominalSourceMode === "percentage_njkb") {
          const spec = migratePercentageRuleToCanonicalFormula(g);
          if (spec) {
            generalByKey.set(g.variableKey, { spec, cfg: g });
            migratedKeys.push(`general:${g.variableKey}`);
          }
          return {
            ...g,
            nominalSourceMode: "template_rule" as const,
            ratePercentage: 0,
          };
        }
        if (typeof g.ratePercentage === "number" && g.ratePercentage > 0) {
          return { ...g, ratePercentage: 0 };
        }
        return { ...g };
      })
    : undefined;

  const inferVarKeyFromRule = (c: EstimationComponentRule): EstimationGeneralVariableKey | undefined => {
    if (c.variableKey) return c.variableKey;
    const id = String(c.id || "").trim().toLowerCase();
    const ruleId = String(c.ruleId || "").trim().toUpperCase();
    if (id === "bbn" || id === "bbnkb" || ruleId === "BBN_POKOK") return "bbnkb";
    if (id === "opsen-bbnkb" || ruleId === "OPSEN_BBNKB") return "opsenBbnkb";
    if (id === "pajak-baru" || id === "pkb-baru" || id === "pkb" || ruleId === "PAJAK_BARU" || ruleId === "PKB_BARU_BBN_MUTASI") return "pkb";
    if (id === "opsen-pkb" || ruleId === "OPSEN_PKB") return "opsenPkb";
    if (id === "swdkllj-pajak-baru" || id === "swdkllj-baru" || id === "swdkllj-masuk" || ruleId === "SWDKLLJ_PAJAK_BARU") return "swdkllj";
    if (id === "admin-stnk" || ruleId === "ADMIN_STNK") return "penerbitanStnk";
    if (id === "admin-tnkb" || ruleId === "ADMIN_TNKB") return "penerbitanTnkb";
    return undefined;
  };

  const matchedGeneralComp = new Set<string>();
  const nextComponents = (template.components || []).map((c) => {
    let next = { ...c };
    const ownSpec =
      c.nominalSourceMode === "percentage_pkb" || c.nominalSourceMode === "percentage_njkb"
        ? migratePercentageRuleToCanonicalFormula(c)
        : undefined;
    const mappedKey = inferVarKeyFromRule(c);
    const gEntry = mappedKey ? generalByKey.get(mappedKey) : undefined;
    if (mappedKey && gEntry) matchedGeneralComp.add(mappedKey);
    const chosenSpec = next.customFormula || ownSpec || gEntry?.spec;
    if ((ownSpec || gEntry) && chosenSpec) {
      migratedKeys.push(`comp:${c.id}`);
      next = {
        ...next,
        ...(mappedKey ? { variableKey: mappedKey } : {}),
        ...(gEntry
          ? {
              isActive: gEntry.cfg.isActive,
              includesInTotal: gEntry.cfg.includesInTotal,
              ...(gEntry.cfg.showInForm !== undefined ? { showInForm: gEntry.cfg.showInForm } : {}),
              ...(gEntry.cfg.showInBreakdown !== undefined ? { showInBreakdown: gEntry.cfg.showInBreakdown } : {}),
            }
          : {}),
        valueType: "formula",
        customFormula: chosenSpec,
        nominalSourceMode: "template_rule",
        ratePercentage: 0,
      };
    } else if (next.nominalSourceMode === "percentage_pkb" || next.nominalSourceMode === "percentage_njkb") {
      next = {
        ...next,
        nominalSourceMode: "template_rule",
        ratePercentage: 0,
      };
    } else if (typeof next.ratePercentage === "number" && next.ratePercentage > 0) {
      next = { ...next, ratePercentage: 0 };
    }
    return next;
  });

  // If opsenBbnkb or another general component used percentage_* without an entry in components[], materialize it canonically
  if (generalByKey.size > 0 && Array.isArray(template.generalCostComponents)) {
    for (const g of template.generalCostComponents) {
      if (matchedGeneralComp.has(g.variableKey)) continue;
      const gEntry = generalByKey.get(g.variableKey);
      if (!gEntry) continue;
      if (g.variableKey === "opsenBbnkb" && !nextComponents.some((c) => c.id === "opsen-bbnkb")) {
        nextComponents.push({
          id: "opsen-bbnkb",
          code: "PKB-04",
          name: "OPSEN BBNKB",
          category: "PKB",
          valueType: "formula",
          defaultValue: 0,
          isActive: g.isActive,
          displayOrder: nextComponents.length + 1,
          includesInTotal: g.includesInTotal,
          showInForm: g.showInForm,
          showInBreakdown: g.showInBreakdown,
          ruleId: "OPSEN_BBNKB",
          variableKey: "opsenBbnkb",
          nominalSourceMode: "template_rule",
          customFormula: gEntry.spec,
        });
      }
    }
  }

  return {
    template: {
      ...template,
      components: nextComponents,
      ...(nextGeneral ? { generalCostComponents: nextGeneral } : {}),
    },
    migratedKeys,
  };
}

export interface FormulaSectionDef {
  id: FormulaSectionId;
  label: string;
}

export const FORMULA_SECTION_DEFS: ReadonlyArray<FormulaSectionDef> = [
  { id: "A1", label: "A1. Parameter Rumus" },
  { id: "A2", label: "A2. Nominal Denda & Biaya Proses" },
  { id: "A3", label: "A4. Pembulatan Otomatis Hasil Estimasi" },
  { id: "B1", label: "B1. Master Nominal" },
  { id: "B2", label: "B2. Pengaturan Input Buat Order" },
  { id: "TJ", label: "Tarif Jasa" },
  { id: "OP", label: "Biaya Operasional" },
  { id: "COMP", label: "Hasil Komponen Lain" },
  { id: "MUTASI", label: "Mutasi Masuk & Mutasi Keluar" },
  { id: "FIXED", label: "Nilai Tetap" },
];

export interface FormulaVariableOption {
  key: string;
  section: FormulaSectionId;
  label: string;
  shortLabel: string;
  isDivisorSafe?: boolean;
}

export interface FormulaContextFilter {
  serviceType: EstimationServiceType | string;
  vehicleType?: "Mobil" | "Motor";
  componentId?: string;
  componentCategory?: ComponentCategory | string;
  allComponents?: ReadonlyArray<EstimationComponentRule>;
  template?: EstimationTemplateConfig;
}

export interface FormulaEvalRuntimeContext {
  pkbDasar: number;
  tahunTunggakan: number;
  bulanTunggakan: number;
  bulanKalender: number;
  tahunMasaBerlakuStnk: number;
  hariMasaBerlakuStnk: number;
  njkb: number;
  isJabar: boolean;
  isFreePenalty: boolean;
  isFreeBbn: boolean;
  /** True when transaction/caller supplied an explicit freeBbn override that must take precedence over regional default */
  isFreeBbnExplicit?: boolean;
  approvedRegionalRule?: import("./types").RegionalTaxRuleConfig | null;
  template: EstimationTemplateConfig;
  allComponents: ReadonlyArray<EstimationComponentRule>;
  biayaJasaEffective?: number;
  biayaOperasionalEffective?: number;
  generalResolvedValues?: Partial<Record<EstimationGeneralVariableKey, number>>;
  componentManualValues?: Record<string, number>;
  evaluateComponentById?: (componentId: string, visited: Set<string>) => number;
}

export interface FormulaValidationResult {
  valid: boolean;
  errors: string[];
  primaryError?: string;
  stepErrors: Record<number, string>;
}

export interface FormulaEvaluationResult {
  valid: boolean;
  value: number;
  rawValue: number;
  error?: string;
}

export function isExtendedBbnOrMutasiService(serviceType: string): boolean {
  const s = (serviceType || "").toLowerCase();
  return s.includes("balik") || s.includes("bbn") || s.includes("mutasi");
}

export function supportsStnkTnkbService(serviceType: string): boolean {
  const s = (serviceType || "").toLowerCase().trim();
  if (!s) return true;
  if (s === "tahunan" || s.includes("1 tahun")) return false;
  return true;
}

/**
 * Computes remaining STNK validity years & days relative to estimation date.
 * Returns 0/0 cleanly when tanggalBerlakuStnk is omitted or expired.
 */
export function computeStnkValidityMetrics(
  tanggalBerlakuStnk?: string,
  tanggalEstimasi?: string
): { years: number; days: number } {
  const stnkParts = parseDateParts(tanggalBerlakuStnk || "");
  if (!stnkParts) return { years: 0, days: 0 };

  const estParts =
    parseDateParts(tanggalEstimasi || "") ||
    (() => {
      const now = new Date();
      return { y: now.getFullYear(), m: now.getMonth() + 1, d: now.getDate() };
    })();

  const stnkIso = toIsoDateString(stnkParts);
  const estIso = toIsoDateString(estParts);
  if (stnkIso <= estIso) return { years: 0, days: 0 };

  const stnkMs = Date.UTC(stnkParts.y, stnkParts.m - 1, stnkParts.d);
  const estMs = Date.UTC(estParts.y, estParts.m - 1, estParts.d);
  const days = Math.max(0, Math.round((stnkMs - estMs) / (1000 * 60 * 60 * 24)));
  const years = Math.max(0, Math.floor(days / 365));
  return { years, days };
}

/**
 * Finds all component IDs that depend directly or transitively on `targetCompId`.
 * Selecting any of these in `targetCompId`'s formula would create a cycle.
 */
export function collectReverseComponentDependents(
  targetCompId: string,
  allComponents: ReadonlyArray<EstimationComponentRule>
): Set<string> {
  const directDeps = new Map<string, string[]>();
  for (const comp of allComponents) {
    if (!comp.customFormula) continue;
    const refs: string[] = [];
    if (comp.customFormula.primary?.section === "COMP" && comp.customFormula.primary.variableKey) {
      refs.push(comp.customFormula.primary.variableKey.replace(/^comp\./, ""));
    }
    for (const st of comp.customFormula.steps || []) {
      if (st.section === "COMP" && st.variableKey) {
        refs.push(st.variableKey.replace(/^comp\./, ""));
      }
    }
    directDeps.set(comp.id, refs);
  }

  const dependents = new Set<string>();
  const dependsOnTarget = (candidateId: string, seen = new Set<string>()): boolean => {
    if (candidateId === targetCompId) return true;
    if (seen.has(candidateId)) return false;
    seen.add(candidateId);
    const refs = directDeps.get(candidateId) || [];
    for (const ref of refs) {
      if (dependsOnTarget(ref, seen)) return true;
    }
    return false;
  };

  for (const comp of allComponents) {
    if (comp.id === targetCompId || dependsOnTarget(comp.id)) {
      dependents.add(comp.id);
    }
  }
  return dependents;
}

export function getAvailableFormulaSections(ctx: FormulaContextFilter): ReadonlyArray<FormulaSectionDef> {
  const isExtended = isExtendedBbnOrMutasiService(String(ctx.serviceType || ""));
  return FORMULA_SECTION_DEFS.filter((sec) => {
    if (sec.id === "MUTASI" && !isExtended) return false;
    return true;
  });
}

export function getVariablesForFormulaSection(
  sectionId: FormulaSectionId | "",
  ctx: FormulaContextFilter
): FormulaVariableOption[] {
  if (!sectionId || sectionId === "FIXED") return [];

  const isExtended = isExtendedBbnOrMutasiService(String(ctx.serviceType || ""));
  const hasStnkTnkb = supportsStnkTnkbService(String(ctx.serviceType || ""));
  const compCategory = ctx.componentCategory || "";
  const isPenaltyContext = compCategory === "DENDA_PKB" || compCategory === "DENDA_SWDKLLJ" || compCategory === "PKB" || compCategory === "SWDKLLJ";

  switch (sectionId) {
    case "A1": {
      const items: FormulaVariableOption[] = [
        { key: "a1.koefisienDenda", section: "A1", label: "Koefisien Denda PKB", shortLabel: "Koefisien Denda PKB" },
        { key: "a1.pembagiBulan", section: "A1", label: "Pembagi Bulan Denda", shortLabel: "Pembagi Bulan Denda", isDivisorSafe: true },
        { key: "a1.faktorWilayahOpsenPkb", section: "A1", label: "Persentase Opsen PKB Wilayah (DB SSOT)", shortLabel: "Faktor OPSEN PKB" },
        { key: "a1.faktorWilayahOpsenBbnkb", section: "A1", label: "Persentase Opsen BBNKB Wilayah (DB SSOT)", shortLabel: "Faktor OPSEN BBNKB" },
        { key: "a1.statusProgramDenda", section: "A1", label: "Status Program Denda (Normal = 1, Bebas = 0)", shortLabel: "Status Program Denda" },
        { key: "a1.statusTerlambatBulan", section: "A1", label: "Status Terlambat Bulan Berjalan (0/1)", shortLabel: "Status Terlambat Bulan" },
        { key: "a1.statusTerlambatTotal", section: "A1", label: "Status Keterlambatan Pajak (0/1)", shortLabel: "Status Keterlambatan" },
      ];
      if (isExtended) {
        items.push(
          { key: "a1.faktorWilayahPkbBaru", section: "A1", label: "Faktor Wilayah PKB Baru (Jabar 0,72 / DKI 1)", shortLabel: "Faktor Wilayah PKB" },
          { key: "a1.tarifBbn2Njkb", section: "A1", label: "Tarif BBN2 NJKB (DB SSOT / Default 1%)", shortLabel: "Tarif BBN2 NJKB" },
          { key: "a1.statusBbnBerbayar", section: "A1", label: "Status BBN Berbayar (Promo = 0, Aktif = 1)", shortLabel: "Status BBN Berbayar" }
        );
      }
      return items;
    }

    case "A2": {
      const items: FormulaVariableOption[] = [
        { key: "a2.swdklljPokok", section: "A2", label: "SWDKLLJ Pokok (Parameter)", shortLabel: "SWDKLLJ Pokok" },
        { key: "a2.dendaSwdklljPokok", section: "A2", label: "Denda SWDKLLJ Pokok", shortLabel: "Denda SWDKLLJ Pokok" },
        { key: "a2.biayaCetakSkp", section: "A2", label: "Biaya Proses dan ACC ID", shortLabel: "Biaya Proses dan ACC ID" },
        { key: "a2.opsenPkbNominal", section: "A2", label: "Nominal OPSEN PKB (Template)", shortLabel: "Nominal OPSEN PKB" },
      ];
      if (hasStnkTnkb || ctx.componentId === "admin-stnk" || ctx.componentId === "admin-tnkb" || !isPenaltyContext) {
        items.push(
          { key: "a2.adminStnk", section: "A2", label: "Admin Penerbitan STNK", shortLabel: "Admin STNK" },
          { key: "a2.adminTnkb", section: "A2", label: "Admin Penerbitan TNKB", shortLabel: "Admin TNKB" }
        );
      }
      if (isExtended) {
        items.push({ key: "a2.njkbReferensi", section: "A2", label: "NJKB Referensi Mutasi/BBN", shortLabel: "NJKB Referensi" });
      }
      return items;
    }

    case "A3":
      return [
        { key: "a3.kelipatanPembulatan", section: "A3", label: "Kelipatan Pembulatan Aktif", shortLabel: "Kelipatan Pembulatan", isDivisorSafe: true },
      ];

    case "B1": {
      const items: FormulaVariableOption[] = [
        { key: "b1.pkb", section: "B1", label: "PKB (Master Nominal)", shortLabel: "PKB Master" },
        { key: "b1.opsenPkb", section: "B1", label: "OPSEN PKB (Master Nominal)", shortLabel: "OPSEN PKB Master" },
        { key: "b1.swdkllj", section: "B1", label: "SWDKLLJ Pokok (Master Nominal)", shortLabel: "SWDKLLJ Master" },
        { key: "b1.penerbitanStnk", section: "B1", label: "Penerbitan STNK (Master Nominal)", shortLabel: "Penerbitan STNK Master" },
        { key: "b1.penerbitanTnkb", section: "B1", label: "Penerbitan TNKB (Master Nominal)", shortLabel: "Penerbitan TNKB Master" },
      ];
      if (isExtended) {
        items.push(
          { key: "b1.bbnkb", section: "B1", label: "BBNKB (Master Nominal)", shortLabel: "BBNKB Master" },
          { key: "b1.opsenBbnkb", section: "B1", label: "OPSEN BBNKB (Master Nominal)", shortLabel: "OPSEN BBNKB Master" }
        );
      }
      return items;
    }

    case "B2": {
      const items: FormulaVariableOption[] = [
        { key: "b2.pkbDasar", section: "B2", label: "PKB Pokok (Input Buat Order)", shortLabel: "PKB Pokok" },
        { key: "b2.tahunTunggakan", section: "B2", label: "Tahun Tunggakan (Tanggal Berlaku PKB)", shortLabel: "Tahun Tunggakan" },
        { key: "b2.bulanTunggakan", section: "B2", label: "Bulan Tunggakan Efektif (Tanggal Berlaku PKB)", shortLabel: "Bulan Tunggakan" },
        { key: "b2.bulanKalender", section: "B2", label: "Bulan Kalender Terlambat (Tanggal Berlaku PKB)", shortLabel: "Bulan Kalender" },
        { key: "b2.tahunMasaBerlakuStnk", section: "B2", label: "Sisa Masa Berlaku STNK (Tahun)", shortLabel: "Masa Berlaku STNK (Thn)" },
        { key: "b2.hariMasaBerlakuStnk", section: "B2", label: "Sisa Masa Berlaku STNK (Hari)", shortLabel: "Masa Berlaku STNK (Hari)" },
      ];
      if (isExtended) {
        items.push({ key: "b2.njkbInput", section: "B2", label: "NJKB Order / Referensi", shortLabel: "NJKB" });
      }
      return items;
    }

    case "TJ":
      return [
        { key: "tj.biayaJasa", section: "TJ", label: "Tarif Jasa Standar / Wilayah", shortLabel: "Tarif Jasa" },
      ];

    case "OP":
      return [
        { key: "op.biayaOperasional", section: "OP", label: "Biaya Operasional (Antar Jemput / Kurir)", shortLabel: "Biaya Operasional" },
      ];

    case "MUTASI":
      if (!isExtended) return [];
      return [
        { key: "mutasi.tarikBerkasAs", section: "MUTASI", label: "Tarik Berkas Mutasi Antar Samsat", shortLabel: "Tarik Berkas AS" },
        { key: "mutasi.tarikBerkasLd", section: "MUTASI", label: "Tarik Berkas Mutasi Luar Daerah", shortLabel: "Tarik Berkas LD" },
        { key: "mutasi.mutasiMasukBpkbAs", section: "MUTASI", label: "Mutasi Masuk BPKB Antar Samsat", shortLabel: "Mutasi Masuk AS" },
        { key: "mutasi.mutasiMasukBpkbLd", section: "MUTASI", label: "Mutasi Masuk BPKB Luar Daerah", shortLabel: "Mutasi Masuk LD" },
        { key: "mutasi.biayaProsesBbn", section: "MUTASI", label: "Biaya Proses BBN", shortLabel: "Biaya Proses BBN" },
      ];

    case "COMP": {
      const comps = ctx.allComponents || ctx.template?.components || [];
      const blocked = ctx.componentId ? collectReverseComponentDependents(ctx.componentId, comps) : new Set<string>();
      return comps
        .filter((c) => !blocked.has(c.id))
        .map((c) => ({
          key: `comp.${c.id}`,
          section: "COMP" as const,
          label: `${c.name} (${c.code})`,
          shortLabel: c.name,
        }));
    }

    default:
      return [];
  }
}

export function findFormulaVariableOption(
  sectionId: FormulaSectionId | "",
  variableKey: string,
  ctx: FormulaContextFilter
): FormulaVariableOption | undefined {
  if (!sectionId || sectionId === "FIXED") return undefined;
  return getVariablesForFormulaSection(sectionId, ctx).find((v) => v.key === variableKey);
}

/**
 * Generates an accurate editable default formula AST matching every built-in system rule.
 * Ensures every Category C rule opens in Formula Editor cleanly without locked "Otomatis (Rumus)" walls.
 */
export function getDefaultFormulaSpecForComponent(
  rule: EstimationComponentRule,
  serviceType: EstimationServiceType | string,
  _vehicleType: "Mobil" | "Motor",
  template?: EstimationTemplateConfig
): ComponentFormulaSpec {
  if (rule.customFormula) {
    return JSON.parse(JSON.stringify(rule.customFormula)) as ComponentFormulaSpec;
  }

  switch (rule.ruleId) {
    case "PKB_TERTUNGGAK":
      return {
        primary: { section: "B2", variableKey: "b2.pkbDasar" },
        steps: [{ op: "*", section: "B2", variableKey: "b2.tahunTunggakan" }],
      };

    case "PAJAK_BARU":
      return {
        primary: { section: "B2", variableKey: "b2.pkbDasar" },
        steps: [],
      };

    case "DENDA_PKB_TERTUNGGAK":
      return {
        primary: { section: "B2", variableKey: "b2.pkbDasar" },
        steps: [
          { op: "*", section: "B2", variableKey: "b2.tahunTunggakan" },
          { op: "*", section: "A1", variableKey: "a1.koefisienDenda" },
          { op: "*", section: "A1", variableKey: "a1.statusProgramDenda" },
        ],
        roundToRp1000: true,
      };

    case "DENDA_PKB_PAJAK_BARU":
      return {
        primary: { section: "B2", variableKey: "b2.pkbDasar" },
        steps: [
          { op: "*", section: "A1", variableKey: "a1.koefisienDenda" },
          { op: "/", section: "A1", variableKey: "a1.pembagiBulan" },
          { op: "*", section: "B2", variableKey: "b2.bulanTunggakan" },
          { op: "*", section: "A1", variableKey: "a1.statusProgramDenda" },
        ],
        roundToRp1000: true,
      };

    case "SWDKLLJ_TERTUNGGAK":
      return {
        primary: { section: "A2", variableKey: "a2.swdklljPokok" },
        steps: [{ op: "*", section: "B2", variableKey: "b2.tahunTunggakan" }],
      };

    case "SWDKLLJ_PAJAK_BARU":
      return {
        primary: { section: "A2", variableKey: "a2.swdklljPokok" },
        steps: [],
      };

    case "DENDA_SWDKLLJ_TERTUNGGAK":
      return {
        primary: { section: "A2", variableKey: "a2.dendaSwdklljPokok" },
        steps: [{ op: "*", section: "B2", variableKey: "b2.tahunTunggakan" }],
      };

    case "DENDA_SWDKLLJ_PAJAK_BARU":
      return {
        primary: { section: "A2", variableKey: "a2.dendaSwdklljPokok" },
        steps: [{ op: "*", section: "A1", variableKey: "a1.statusTerlambatBulan" }],
      };

    case "ADMIN_STNK":
      return {
        primary: { section: "A2", variableKey: "a2.adminStnk" },
        steps: [],
      };

    case "ADMIN_TNKB":
      return {
        primary: { section: "A2", variableKey: "a2.adminTnkb" },
        steps: [],
      };

    case "CETAK_SKP":
      return {
        primary: { section: "A2", variableKey: "a2.biayaCetakSkp" },
        steps: [{ op: "*", section: "A1", variableKey: "a1.statusTerlambatTotal" }],
      };

    case "JASA":
    case "PROSES_DAN_JASA_MUTASI":
      return {
        primary: { section: "TJ", variableKey: "tj.biayaJasa" },
        steps: [],
      };

    case "BBN_POKOK":
      return {
        primary: { section: "B2", variableKey: "b2.njkbInput" },
        steps: [
          { op: "*", section: "A1", variableKey: "a1.tarifBbn2Njkb" },
          { op: "*", section: "A1", variableKey: "a1.statusBbnBerbayar" },
        ],
      };

    case "PKB_BARU_BBN_MUTASI":
      return {
        primary: { section: "B2", variableKey: "b2.pkbDasar" },
        steps: [{ op: "*", section: "A1", variableKey: "a1.faktorWilayahPkbBaru" }],
        roundToRp1000: true,
      };

    case "OPSEN_PKB":
      if (rule.nominalSourceMode === "percentage_pkb" || rule.nominalSourceMode === "percentage_njkb") {
        const pctSpec = migratePercentageRuleToCanonicalFormula(rule);
        if (pctSpec) return pctSpec;
      }
      if (template && Number.isFinite(Number(template.opsenPkbNominal)) && Number(template.opsenPkbNominal) > 0) {
        return {
          primary: { section: "A2", variableKey: "a2.opsenPkbNominal" },
          steps: [],
        };
      }
      if (isExtendedBbnOrMutasiService(String(serviceType))) {
        return {
          primary: { section: "B2", variableKey: "b2.pkbDasar" },
          steps: [{ op: "*", section: "A1", variableKey: "a1.faktorWilayahOpsenPkb" }],
          roundToRp1000: true,
        };
      }
      return {
        primary: { section: "A2", variableKey: "a2.opsenPkbNominal" },
        steps: [],
      };

    case "OPSEN_BBNKB": {
      const genOpsenBbn = template?.generalCostComponents?.find(
        (g) => g && g.variableKey === "opsenBbnkb"
      );
      const pctSpec =
        migratePercentageRuleToCanonicalFormula(rule) ||
        (genOpsenBbn ? migratePercentageRuleToCanonicalFormula(genOpsenBbn) : undefined);
      if (pctSpec) return pctSpec;
      return {
        primary: { section: "B1", variableKey: "b1.opsenBbnkb" },
        steps: [],
      };
    }

    case "PKB_TERTUNGGAK_BBN_MUTASI":
      return {
        primary: { section: "B2", variableKey: "b2.pkbDasar" },
        steps: [{ op: "*", section: "B2", variableKey: "b2.tahunTunggakan" }],
        roundToRp1000: true,
      };

    case "DENDA_PKB_BBN_MUTASI":
      return {
        primary: { section: "B2", variableKey: "b2.pkbDasar" },
        steps: [
          { op: "*", section: "A1", variableKey: "a1.koefisienDenda" },
          { op: "*", section: "B2", variableKey: "b2.tahunTunggakan" },
          { op: "*", section: "A1", variableKey: "a1.statusProgramDenda" },
        ],
        roundToRp1000: true,
      };

    case "SWDKLLJ_TERTUNGGAK_BBN_MUTASI":
      return {
        primary: { section: "A2", variableKey: "a2.swdklljPokok" },
        steps: [{ op: "*", section: "B2", variableKey: "b2.tahunTunggakan" }],
      };

    case "DENDA_SWDKLLJ_BBN_MUTASI":
      return {
        primary: { section: "A2", variableKey: "a2.dendaSwdklljPokok" },
        steps: [{ op: "*", section: "B2", variableKey: "b2.tahunTunggakan" }],
      };

    case "TARIK_BERKAS_MUTASI_AS":
    case "TARIK_BERKAS_MUTASI_LD":
    case "MUTASI_MASUK_BPKB_AS":
    case "MUTASI_MASUK_BPKB_LD":
    case "BIAYA_PROSES_BBN":
    default: {
      const baseNominal = Number.isFinite(Number(rule.defaultValue)) ? Number(rule.defaultValue) : 0;
      const pctSpec = migratePercentageRuleToCanonicalFormula(rule);
      if (pctSpec) {
        return pctSpec;
      }
      return {
        primary: { section: "FIXED", variableKey: "", fixedValue: baseNominal },
        steps: [],
      };
    }
  }
}

export function resolveFormulaOperandValue(
  operand: FormulaOperand,
  ctx: FormulaEvalRuntimeContext,
  visited: Set<string> = new Set()
): { valid: boolean; value: number; error?: string } {
  if (!operand || !operand.section) {
    return { valid: false, value: 0, error: "Sumber nilai wajib dipilih." };
  }

  if (operand.section === "FIXED") {
    if (operand.fixedValue === null || operand.fixedValue === undefined) {
      return { valid: false, value: 0, error: "Nilai tetap wajib diisi (gunakan angka 0 secara eksplisit jika nol)." };
    }
    const n = Number(operand.fixedValue);
    if (!Number.isFinite(n) || n < 0) {
      return { valid: false, value: 0, error: "Nilai tetap harus berupa angka finite >= 0." };
    }
    return { valid: true, value: n };
  }

  const key = (operand.variableKey || "").trim();
  if (!key) {
    return { valid: false, value: 0, error: "Variabel pada sumber nilai wajib dipilih." };
  }

  const safeNum = (v: unknown, label: string): { valid: boolean; value: number; error?: string } => {
    if (v === undefined || v === null) {
      return { valid: false, value: 0, error: `Variabel '${label}' belum dikonfigurasi.` };
    }
    const n = Number(v);
    if (!Number.isFinite(n)) {
      return { valid: false, value: 0, error: `Variabel '${label}' bernilai tidak valid.` };
    }
    return { valid: true, value: n };
  };

  switch (operand.section) {
    case "A1":
      switch (key) {
        case "a1.koefisienDenda":
          return safeNum(ctx.template.koefisienDenda, "Koefisien Denda PKB");
        case "a1.pembagiBulan":
          return safeNum(ctx.template.pembagiBulan ?? 12, "Pembagi Bulan Denda");
        case "a1.faktorWilayahPkbBaru": {
          const rule = ctx.approvedRegionalRule?.approvalStatus === "APPROVED" ? ctx.approvedRegionalRule : null;
          if (rule && rule.pkbBaruMultiplier !== null && rule.pkbBaruMultiplier !== undefined) {
            const splitRatio = rule.pkbSplitRatio !== null && rule.pkbSplitRatio !== undefined ? rule.pkbSplitRatio : 1;
            return { valid: true, value: Number((splitRatio * rule.pkbBaruMultiplier).toFixed(4)) };
          }
          return { valid: true, value: ctx.isJabar ? 0.72 : 1 };
        }
        case "a1.faktorWilayahOpsenPkb": {
          const rule = ctx.approvedRegionalRule?.approvalStatus === "APPROVED" ? ctx.approvedRegionalRule : null;
          if (rule && rule.opsenPkbMultiplier !== null && rule.opsenPkbMultiplier !== undefined) {
            return { valid: true, value: rule.opsenPkbMultiplier };
          }
          if (ctx.template.serviceType === "Tahunan" || ctx.template.serviceType === "5 Tahunan") {
            return { valid: true, value: 0 };
          }
          return { valid: true, value: ctx.isJabar ? 0.48 : 0 };
        }
        case "a1.faktorWilayahOpsenBbnkb": {
          const rule = ctx.approvedRegionalRule?.approvalStatus === "APPROVED" ? ctx.approvedRegionalRule : null;
          if (rule && rule.opsenBbnkbMultiplier !== null && rule.opsenBbnkbMultiplier !== undefined) {
            return { valid: true, value: rule.opsenBbnkbMultiplier };
          }
          return { valid: true, value: 0 };
        }
        case "a1.tarifBbn2Njkb": {
          const rule = ctx.approvedRegionalRule?.approvalStatus === "APPROVED" ? ctx.approvedRegionalRule : null;
          if (rule && rule.bbn2NjkbRate !== null && rule.bbn2NjkbRate !== undefined) {
            return { valid: true, value: rule.bbn2NjkbRate };
          }
          return { valid: true, value: 0.01 };
        }
        case "a1.statusProgramDenda":
          return { valid: true, value: ctx.isFreePenalty ? 0 : 1 };
        case "a1.statusBbnBerbayar": {
          if (ctx.isFreeBbnExplicit === true) {
            return { valid: true, value: ctx.isFreeBbn ? 0 : 1 };
          }
          const rule = ctx.approvedRegionalRule?.approvalStatus === "APPROVED" ? ctx.approvedRegionalRule : null;
          if (rule && rule.isBbn2ExemptDefault !== null && rule.isBbn2ExemptDefault !== undefined) {
            return { valid: true, value: rule.isBbn2ExemptDefault ? 0 : 1 };
          }
          return { valid: true, value: ctx.isFreeBbn === false ? 1 : 0 };
        }
        case "a1.statusTerlambatBulan":
          return { valid: true, value: ctx.bulanTunggakan > 0 ? 1 : 0 };
        case "a1.statusTerlambatTotal":
          return { valid: true, value: ctx.tahunTunggakan + ctx.bulanTunggakan > 0 ? 1 : 0 };
        default:
          return { valid: false, value: 0, error: `Variabel parameter '${key}' tidak dikenali.` };
      }

    case "A2":
      switch (key) {
        case "a2.swdklljPokok":
          return safeNum(ctx.template.swdklljPokok, "SWDKLLJ Pokok");
        case "a2.dendaSwdklljPokok":
          return safeNum(ctx.template.dendaSwdklljPokok, "Denda SWDKLLJ Pokok");
        case "a2.biayaCetakSkp":
          return safeNum(ctx.template.biayaCetakSkp, "Biaya Proses dan ACC ID");
        case "a2.adminStnk": {
          if (ctx.template.adminStnk !== undefined) {
            return safeNum(ctx.template.adminStnk, "Admin STNK");
          }
          if (ctx.template.serviceType === "Tahunan") {
            return { valid: true, value: 0 };
          }
          const compDefault = ctx.allComponents.find((c) => c.id === "admin-stnk")?.defaultValue;
          return safeNum(
            compDefault !== undefined && compDefault > 0
              ? compDefault
              : ctx.template.vehicleType === "Mobil"
                ? 200000
                : 100000,
            "Admin STNK"
          );
        }
        case "a2.adminTnkb": {
          if (ctx.template.adminTnkb !== undefined) {
            return safeNum(ctx.template.adminTnkb, "Admin TNKB");
          }
          if (ctx.template.serviceType === "Tahunan") {
            return { valid: true, value: 0 };
          }
          const compDefault = ctx.allComponents.find((c) => c.id === "admin-tnkb")?.defaultValue;
          return safeNum(
            compDefault !== undefined && compDefault > 0
              ? compDefault
              : ctx.template.vehicleType === "Mobil"
                ? 100000
                : 60000,
            "Admin TNKB"
          );
        }
        case "a2.opsenPkbNominal":
          return safeNum(ctx.template.opsenPkbNominal ?? 0, "Nominal OPSEN PKB");
        case "a2.njkbReferensi":
          return safeNum(resolveCanonicalNjkb({ template: ctx.template }).njkb, "NJKB Referensi");
        default:
          return { valid: false, value: 0, error: `Variabel A2 '${key}' tidak dikenali.` };
      }

    case "A3":
      if (key === "a3.kelipatanPembulatan") {
        const inc = Number(ctx.template.kelipatanPembulatan ?? 1000);
        return { valid: true, value: Number.isFinite(inc) && inc > 0 ? inc : 1000 };
      }
      return { valid: false, value: 0, error: `Variabel A3 '${key}' tidak dikenali.` };

    case "B1": {
      const varName = key.replace(/^b1\./, "") as EstimationGeneralVariableKey;
      if (ctx.generalResolvedValues && ctx.generalResolvedValues[varName] !== undefined) {
        return safeNum(ctx.generalResolvedValues[varName], `Master Nominal ${varName}`);
      }
      const cfg = ctx.template.generalCostComponents?.find((g) => g.variableKey === varName);
      if (cfg) {
        if (!cfg.isActive) return { valid: true, value: 0 };
        const pctSpec = migratePercentageRuleToCanonicalFormula(cfg);
        if (pctSpec) {
          return evaluateFormulaSpec(pctSpec, ctx, visited);
        }
        if (cfg.nominalSourceMode === "manual" && varName === "pkb") {
          return { valid: true, value: ctx.pkbDasar };
        }
        return safeNum(cfg.defaultValue, `Master Nominal ${varName}`);
      }
      if (varName === "pkb") return { valid: true, value: ctx.pkbDasar };
      if (varName === "swdkllj") return safeNum(ctx.template.swdklljPokok, "SWDKLLJ Master");
      if (varName === "opsenPkb") return safeNum(ctx.template.opsenPkbNominal ?? 0, "OPSEN PKB Master");
      if (varName === "penerbitanStnk") {
        const compDef = ctx.allComponents.find((c) => c.id === "admin-stnk")?.defaultValue;
        const val =
          ctx.template.adminStnk !== undefined
            ? ctx.template.adminStnk
            : ctx.template.serviceType === "Tahunan"
              ? 0
              : (compDef ?? 0);
        return safeNum(val, "Penerbitan STNK Master");
      }
      if (varName === "penerbitanTnkb") {
        const compDef = ctx.allComponents.find((c) => c.id === "admin-tnkb")?.defaultValue;
        const val =
          ctx.template.adminTnkb !== undefined
            ? ctx.template.adminTnkb
            : ctx.template.serviceType === "Tahunan"
              ? 0
              : (compDef ?? 0);
        return safeNum(val, "Penerbitan TNKB Master");
      }
      return { valid: true, value: 0 };
    }

    case "B2":
      switch (key) {
        case "b2.pkbDasar":
          return safeNum(ctx.pkbDasar, "PKB Pokok");
        case "b2.tahunTunggakan":
          return safeNum(ctx.tahunTunggakan, "Tahun Tunggakan");
        case "b2.bulanTunggakan":
          return safeNum(ctx.bulanTunggakan, "Bulan Tunggakan");
        case "b2.bulanKalender":
          return safeNum(ctx.bulanKalender, "Bulan Kalender Terlambat");
        case "b2.tahunMasaBerlakuStnk":
          return safeNum(ctx.tahunMasaBerlakuStnk, "Masa Berlaku STNK (Tahun)");
        case "b2.hariMasaBerlakuStnk":
          return safeNum(ctx.hariMasaBerlakuStnk, "Masa Berlaku STNK (Hari)");
        case "b2.njkbInput":
          return safeNum(ctx.njkb, "NJKB");
        default:
          return { valid: false, value: 0, error: `Variabel Input Order '${key}' tidak dikenali.` };
      }

    case "TJ":
      if (key === "tj.biayaJasa") {
        return safeNum(ctx.biayaJasaEffective ?? ctx.template.biayaJasa, "Tarif Jasa");
      }
      return { valid: false, value: 0, error: `Variabel Tarif Jasa '${key}' tidak dikenali.` };

    case "OP":
      if (key === "op.biayaOperasional") {
        return safeNum(ctx.biayaOperasionalEffective ?? 0, "Biaya Operasional");
      }
      return { valid: false, value: 0, error: `Variabel Biaya Operasional '${key}' tidak dikenali.` };

    case "MUTASI": {
      const findMut = (id: string, fallback: number) =>
        ctx.allComponents.find((c) => c.id === id)?.defaultValue ?? fallback;
      switch (key) {
        case "mutasi.tarikBerkasAs":
          return { valid: true, value: findMut("tarik-berkas", 1000000) };
        case "mutasi.tarikBerkasLd":
          return { valid: true, value: findMut("tarik-berkas", 1500000) };
        case "mutasi.mutasiMasukBpkbAs":
          return { valid: true, value: findMut("mutasi-masuk-bpkb", 1000000) };
        case "mutasi.mutasiMasukBpkbLd":
          return { valid: true, value: findMut("mutasi-masuk-bpkb", 1500000) };
        case "mutasi.biayaProsesBbn":
          return { valid: true, value: findMut("biaya-proses", 1000000) };
        default:
          return { valid: false, value: 0, error: `Variabel Mutasi '${key}' tidak dikenali.` };
      }
    }

    case "COMP": {
      const compId = key.replace(/^comp\./, "");
      if (!compId) return { valid: false, value: 0, error: "Komponen referensi wajib dipilih." };
      if (visited.has(compId)) {
        return { valid: false, value: 0, error: `Referensi melingkar terdeteksi pada komponen '${compId}'.` };
      }
      if (ctx.componentManualValues && typeof ctx.componentManualValues[compId] === "number" && Number.isFinite(ctx.componentManualValues[compId])) {
        return { valid: true, value: Math.max(0, ctx.componentManualValues[compId]) };
      }
      if (ctx.evaluateComponentById) {
        const nextVisited = new Set(visited);
        nextVisited.add(compId);
        return safeNum(ctx.evaluateComponentById(compId, nextVisited), compId);
      }
      const target = ctx.allComponents.find((c) => c.id === compId);
      if (!target) {
        return { valid: false, value: 0, error: `Komponen referensi '${compId}' tidak ditemukan.` };
      }
      return safeNum(target.defaultValue, target.name);
    }

    default:
      return { valid: false, value: 0, error: `Section '${operand.section}' tidak dikenali.` };
  }
}

/**
 * Evaluates a ComponentFormulaSpec using explicit standard math precedence:
 * `*` and `/` are evaluated left-to-right BEFORE `+` and `-` (left-to-right).
 * Strictly distinguishes explicit 0, rejects NaN/Infinity/division-by-zero cleanly.
 */
export function evaluateFormulaSpec(
  spec: ComponentFormulaSpec,
  ctx: FormulaEvalRuntimeContext,
  visited: Set<string> = new Set()
): FormulaEvaluationResult {
  const firstRes = resolveFormulaOperandValue(spec.primary, ctx, visited);
  if (!firstRes.valid) {
    return { valid: false, value: 0, rawValue: 0, error: firstRes.error };
  }

  const values: number[] = [firstRes.value];
  const ops: FormulaOperator[] = [];

  for (let i = 0; i < (spec.steps || []).length; i++) {
    const st = spec.steps[i];
    const opRes = resolveFormulaOperandValue(st, ctx, visited);
    if (!opRes.valid) {
      return { valid: false, value: 0, rawValue: 0, error: `Operasi #${i + 1}: ${opRes.error}` };
    }
    if (st.op === "/" && opRes.value === 0) {
      return { valid: false, value: 0, rawValue: 0, error: `Operasi #${i + 1}: Pembagi tidak boleh bernilai 0.` };
    }
    ops.push(st.op);
    values.push(opRes.value);
  }

  // Pass 1: * and / left-to-right
  const addSubTerms: number[] = [values[0]];
  const addSubOps: Array<"+" | "-"> = [];

  for (let i = 0; i < ops.length; i++) {
    const op = ops[i];
    const rhs = values[i + 1];
    const stepDef = (spec.steps || [])[i];
    if (
      op === "*" &&
      stepDef?.section === "A1" &&
      stepDef?.variableKey === "a1.faktorWilayahPkbBaru"
    ) {
      const rule = ctx.approvedRegionalRule?.approvalStatus === "APPROVED" ? ctx.approvedRegionalRule : null;
      if (rule && rule.pkbBaruMultiplier !== null && rule.pkbBaruMultiplier !== undefined) {
        if (rule.pkbSplitRatio !== null && rule.pkbSplitRatio !== undefined) {
          const splitBase = Math.ceil((addSubTerms[addSubTerms.length - 1] * rule.pkbSplitRatio) / 1000) * 1000;
          addSubTerms[addSubTerms.length - 1] = splitBase * rule.pkbBaruMultiplier;
          continue;
        }
        addSubTerms[addSubTerms.length - 1] *= rule.pkbBaruMultiplier;
        continue;
      }
      if (ctx.isJabar) {
        const pkb60 = Math.ceil((addSubTerms[addSubTerms.length - 1] * 0.6) / 1000) * 1000;
        addSubTerms[addSubTerms.length - 1] = pkb60 * 1.2;
        continue;
      }
      addSubTerms[addSubTerms.length - 1] *= rhs;
    } else if (op === "*") {
      addSubTerms[addSubTerms.length - 1] *= rhs;
    } else if (op === "/") {
      if (rhs === 0) {
        return { valid: false, value: 0, rawValue: 0, error: `Operasi #${i + 1}: Pembagian dengan nol tidak diperbolehkan.` };
      }
      addSubTerms[addSubTerms.length - 1] /= rhs;
    } else {
      addSubOps.push(op);
      addSubTerms.push(rhs);
    }
  }

  // Pass 2: + and - left-to-right
  let raw = addSubTerms[0];
  for (let i = 0; i < addSubOps.length; i++) {
    raw = addSubOps[i] === "+" ? raw + addSubTerms[i + 1] : raw - addSubTerms[i + 1];
  }

  if (!Number.isFinite(raw)) {
    return { valid: false, value: 0, rawValue: 0, error: "Hasil perhitungan tidak valid (NaN/Infinity)." };
  }

  const rounded = spec.roundToRp1000
    ? raw <= 0
      ? 0
      : Math.ceil(raw / 1000) * 1000
    : Math.max(0, Math.round(raw));

  return {
    valid: true,
    value: Math.max(0, rounded),
    rawValue: raw,
  };
}

/**
 * Validates static schema rules, cycles, self-references, div-by-zero, and finite numeric integrity.
 * Optionally checks runtime divisor zero if `runtimeCtx` is supplied (for live UI preview/save safety).
 */
export function validateComponentFormulaSpec(
  spec: ComponentFormulaSpec | undefined | null,
  ctx: FormulaContextFilter,
  runtimeCtx?: FormulaEvalRuntimeContext
): FormulaValidationResult {
  const errors: string[] = [];
  const stepErrors: Record<number, string> = {};

  if (!spec || typeof spec !== "object") {
    return { valid: false, errors: ["Konfigurasi formula tidak ditemukan."], primaryError: "Pilih sumber nilai utama.", stepErrors };
  }

  let primaryError: string | undefined;
  const validateOperand = (operand: FormulaOperand | undefined, label: string, isStepDivisor = false): string | undefined => {
    if (!operand || !operand.section) return `Pilih section untuk ${label}.`;
    const validSec = FORMULA_SECTION_DEFS.some((s) => s.id === operand.section);
    if (!validSec) return `Section '${String(operand.section)}' pada ${label} tidak valid.`;

    if (operand.section === "FIXED") {
      if (operand.fixedValue === null || operand.fixedValue === undefined) {
        return `Masukkan angka untuk Nilai Tetap pada ${label}.`;
      }
      const n = Number(operand.fixedValue);
      if (!Number.isFinite(n) || n < 0) {
        return `Nilai Tetap pada ${label} harus angka finite >= 0.`;
      }
      if (isStepDivisor && n === 0) {
        return "Pembagi tidak boleh bernilai 0.";
      }
      return undefined;
    }

    if (!operand.variableKey || !operand.variableKey.trim()) {
      return `Pilih variabel untuk ${label}.`;
    }

    if (operand.section === "COMP") {
      const targetId = operand.variableKey.replace(/^comp\./, "");
      if (ctx.componentId && targetId === ctx.componentId) {
        return "Formula tidak boleh mereferensikan hasil dirinya sendiri.";
      }
      const comps = ctx.allComponents || ctx.template?.components || [];
      if (comps.length > 0 && !comps.some((c) => c.id === targetId)) {
        return `Komponen referensi '${targetId}' tidak tersedia di layanan ini.`;
      }
      if (ctx.componentId && comps.length > 0) {
        const blocked = collectReverseComponentDependents(ctx.componentId, comps);
        if (blocked.has(targetId)) {
          return "Referensi melingkar antar-komponen tidak diperbolehkan.";
        }
      }
    } else {
      const opt = findFormulaVariableOption(operand.section, operand.variableKey, ctx);
      if (!opt) {
        return `Variabel '${operand.variableKey}' tidak tersedia pada section ${operand.section} untuk konteks layanan ini.`;
      }
    }

    if (isStepDivisor && runtimeCtx) {
      const evalOp = resolveFormulaOperandValue(operand, runtimeCtx, new Set());
      if (evalOp.valid && evalOp.value === 0) {
        return "Pembagi bernilai 0 pada konfigurasi saat ini (pembagian dengan nol dilarang).";
      }
    }

    return undefined;
  };

  primaryError = validateOperand(spec.primary, "Sumber Nilai Utama", false);
  if (primaryError) errors.push(primaryError);

  const steps = Array.isArray(spec.steps) ? spec.steps : [];
  for (let i = 0; i < steps.length; i++) {
    const st = steps[i];
    if (!st || !["+", "-", "*", "/"].includes(st.op)) {
      const msg = `Operasi #${i + 1} wajib memilih operator (+, -, ×, ÷).`;
      stepErrors[i] = msg;
      errors.push(msg);
      continue;
    }
    const err = validateOperand(st, `Operasi #${i + 1}`, st.op === "/");
    if (err) {
      stepErrors[i] = err;
      errors.push(`Operasi #${i + 1}: ${err}`);
    }
  }

  return {
    valid: errors.length === 0,
    errors,
    primaryError,
    stepErrors,
  };
}

/**
 * Full-template cycle check across all components' customFormula fields.
 */
export function detectTemplateFormulaCycle(
  components: ReadonlyArray<EstimationComponentRule>
): string | null {
  const byId = new Map<string, EstimationComponentRule>();
  for (const c of components) byId.set(c.id, c);

  const visiting = new Set<string>();
  const visited = new Set<string>();

  const dfs = (compId: string, trail: string[]): string | null => {
    if (visiting.has(compId)) {
      return `Referensi formula melingkar terdeteksi: ${[...trail, compId].join(" → ")}.`;
    }
    if (visited.has(compId)) return null;

    visiting.add(compId);
    const comp = byId.get(compId);
    if (comp?.customFormula) {
      const refs: string[] = [];
      if (comp.customFormula.primary?.section === "COMP" && comp.customFormula.primary.variableKey) {
        refs.push(comp.customFormula.primary.variableKey.replace(/^comp\./, ""));
      }
      for (const st of comp.customFormula.steps || []) {
        if (st.section === "COMP" && st.variableKey) {
          refs.push(st.variableKey.replace(/^comp\./, ""));
        }
      }
      for (const depId of refs) {
        if (depId === compId) {
          return `Komponen '${comp.name}' (${compId}) tidak boleh mereferensikan dirinya sendiri.`;
        }
        if (byId.has(depId)) {
          const cycleMsg = dfs(depId, [...trail, compId]);
          if (cycleMsg) return cycleMsg;
        }
      }
    }
    visiting.delete(compId);
    visited.add(compId);
    return null;
  };

  for (const c of components) {
    const err = dfs(c.id, []);
    if (err) return err;
  }
  return null;
}

export function formatFormulaOperandReadable(
  operand: FormulaOperand | undefined,
  ctx: FormulaContextFilter
): string {
  if (!operand || !operand.section) return "(belum dipilih)";
  if (operand.section === "FIXED") {
    if (operand.fixedValue === null || operand.fixedValue === undefined) return "(angka belum diisi)";
    const n = Number(operand.fixedValue);
    if (!Number.isFinite(n)) return "(angka tidak valid)";
    return n >= 1000 ? `Rp ${n.toLocaleString("id-ID")}` : String(n);
  }
  if (!operand.variableKey) return "(variabel belum dipilih)";
  if (operand.section === "COMP") {
    const targetId = operand.variableKey.replace(/^comp\./, "");
    const comps = ctx.allComponents || ctx.template?.components || [];
    const match = comps.find((c) => c.id === targetId);
    if (match) return match.name;
  }
  const opt = findFormulaVariableOption(operand.section, operand.variableKey, ctx);
  return opt ? opt.shortLabel : "(variabel tidak tersedia)";
}

export function formatFormulaReadable(
  spec: ComponentFormulaSpec | undefined,
  ctx: FormulaContextFilter
): string {
  if (!spec || !spec.primary || !spec.primary.section) return "Belum dikonfigurasi";
  const parts: string[] = [formatFormulaOperandReadable(spec.primary, ctx)];
  for (const st of spec.steps || []) {
    const opSym = FORMULA_OPERATORS.find((o) => o.op === st.op)?.symbol || st.op;
    parts.push(`${opSym} ${formatFormulaOperandReadable(st, ctx)}`);
  }
  return parts.join(" ");
}
