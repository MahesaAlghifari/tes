/**
 * Pure Calculation Engine for Estimation Templates
 * Admin SUN89 — Biro Jasa Management System
 * 
 * Replicates authoritative Excel logic from sheet 'PAJAK TAHUNAN  R4'
 * Pure deterministic functions with 0 React/DOM dependencies.
 */

import {
  EstimationGeneralVariableKey,
  EstimationInput,
  EstimationTemplateConfig,
  EstimationResult,
  EstimationResultItem,
  ProgramSamsat,
  KondisiBerkas,
  WilayahAccId,
} from "./types";
import { calculateOverdueDuration } from "./excelDateUtils";
import { DEFAULT_R4_ANNUAL_TEMPLATE } from "./defaultTemplates";
import {
  computeStnkValidityMetrics,
  createPercentageFormulaSpec,
  evaluateFormulaSpec,
  FormulaEvalRuntimeContext,
  migratePercentageRuleToCanonicalFormula,
  resolveCanonicalNjkb,
} from "./formulaBuilder";
export { resolveCanonicalNjkb, migratePercentageRuleToCanonicalFormula };

/**
 * Canonical fixed rounding increment (Rp 1.000) used as default & PKB penalty standard.
 */
export const FIXED_ROUNDING_INCREMENT = 1000;

/**
 * Supported estimation total rounding multiples configurable in A4 Master Parameter.
 */
export const ALLOWED_ROUNDING_MULTIPLES = [1, 10, 100, 1000, 10000, 100000] as const;
export type RoundingMultipleOption = typeof ALLOWED_ROUNDING_MULTIPLES[number];

const ALLOWED_ROUNDING_SET = new Set<number>(ALLOWED_ROUNDING_MULTIPLES);

/**
 * Resolves a valid configured rounding multiple from template config;
 * unsupported or unset legacy values fall back to Rp 1.000.
 */
export function resolveRoundingIncrement(
  rawValue: unknown,
  fallback: RoundingMultipleOption = FIXED_ROUNDING_INCREMENT
): RoundingMultipleOption {
  const n = Number(rawValue);
  if (Number.isFinite(n) && Number.isInteger(n) && ALLOWED_ROUNDING_SET.has(n)) {
    return n as RoundingMultipleOption;
  }
  return fallback;
}

/**
 * Always rounds a raw positive currency amount UP (ceiling) to the configured multiple.
 * When multiple is 1, preserves whole Rupiah ceiling without tens/hundreds rounding.
 * Zero and non-positive values remain 0.
 */
export function roundUpByMultiple(
  rawAmount: number,
  multiple: unknown = FIXED_ROUNDING_INCREMENT
): number {
  if (!Number.isFinite(rawAmount) || rawAmount <= 0) return 0;
  const inc = resolveRoundingIncrement(multiple, FIXED_ROUNDING_INCREMENT);
  if (inc <= 1) return Math.ceil(rawAmount);
  return Math.ceil(rawAmount / inc) * inc;
}

/**
 * Always rounds a raw positive currency amount UP (ceiling) to the next Rp 1.000 increment.
 * Zero and non-positive values remain 0.
 */
export function roundUpToRp1000(rawAmount: number): number {
  if (!Number.isFinite(rawAmount) || rawAmount <= 0) return 0;
  return Math.ceil(rawAmount / FIXED_ROUNDING_INCREMENT) * FIXED_ROUNDING_INCREMENT;
}

/**
 * Resolves a numeric template parameter while strictly distinguishing:
 * - `""` / `null` / `undefined` -> uses fallback
 * - `0` / `"0"` -> preserves explicit 0 (NEVER treated as falsy/fallback)
 */
export function resolveNumericTemplateParam(rawValue: unknown, fallback: number): number {
  if (rawValue === undefined || rawValue === null) return fallback;
  if (typeof rawValue === "string" && rawValue.trim() === "") return fallback;
  const parsed = Number(rawValue);
  if (!Number.isFinite(parsed) || parsed < 0) return fallback;
  return parsed;
}

/**
 * Resolves a strictly positive divisor parameter (such as `pembagiBulan`),
 * preserving custom positive integers while falling back when unset/non-positive.
 */
export function resolvePositiveDivisorParam(rawValue: unknown, fallback: number): number {
  if (rawValue === undefined || rawValue === null) return fallback;
  if (typeof rawValue === "string" && rawValue.trim() === "") return fallback;
  const parsed = Number(rawValue);
  if (!Number.isFinite(parsed) || parsed <= 0) return fallback;
  return parsed;
}

export interface PkbPenaltyParams {
  pkbBase: number;
  koefisienDenda: number;
  durationUnits: number;
  divisor?: number;
  programSamsat?: ProgramSamsat | string;
}

/**
 * Shared PKB penalty calculation pipeline (established by Denda PKB Pajak Baru
 * and reused for Denda PKB Tertunggak):
 * 1. Bypasses penalty cleanly when program is "FREE Biaya Denda"
 * 2. Preserves zero when base, coefficient, or duration is 0
 * 3. Preserves floating-point precision through `(pkbBase * koefisienDenda / divisor) * durationUnits`
 * 4. Rounds the completed penalty amount UP to the next Rp 1.000 increment
 */
export function calculatePkbPenalty(params: PkbPenaltyParams): number {
  const program = (params.programSamsat || "").trim().toLowerCase();
  if (program === "free biaya denda") return 0;

  const pkbBase = Number(params.pkbBase);
  const koefisienDenda = Number(params.koefisienDenda);
  const durationUnits = Number(params.durationUnits);
  const divisor =
    params.divisor !== undefined &&
    Number.isFinite(Number(params.divisor)) &&
    Number(params.divisor) > 0
      ? Number(params.divisor)
      : 1;

  if (!Number.isFinite(pkbBase) || !Number.isFinite(koefisienDenda) || !Number.isFinite(durationUnits)) {
    return 0;
  }
  if (pkbBase <= 0 || koefisienDenda <= 0 || durationUnits <= 0) {
    return 0;
  }

  const raw = ((pkbBase * koefisienDenda) / divisor) * durationUnits;
  return roundUpToRp1000(raw);
}

export interface RuleCalculationContext {
  pkbDasar: number;
  tahunTunggakan: number;
  bulanTunggakan: number;
  bulanKalender?: number;
  programSamsat: ProgramSamsat;
  template: EstimationTemplateConfig;
  componentRule?: import("./types").EstimationComponentRule;
  manualValues: Record<string, number>;
  kondisiBerkas?: KondisiBerkas;
  wilayahAccId?: WilayahAccId;
  njkb?: number;
  freeBbn?: boolean;
  bbnPokokAmount?: number;
  wilayahAsal?: string;
  wilayahTujuan?: string;
  provinsiAsal?: string;
  provinsiTujuan?: string;
  approvedRegionalRule?: import("./types").RegionalTaxRuleConfig | null;
}

export type RuleHandler = (ctx: RuleCalculationContext) => number;

/**
 * Checks whether a given wilayah belongs to Polda Jabar / Jawa Barat region.
 * Phase 2G SSOT: prioritizes explicit province metadata (`wilayah_administratif.nama_provinsi`)
 * before keyword fallback so Bandung, Cirebon, Karawang, Sukabumi, Tasikmalaya, etc. resolve accurately.
 */
export function isJawaBaratRegion(wilayah?: string, provinsi?: string): boolean {
  const provNorm = (provinsi || "").trim().toLowerCase();
  if (provNorm) {
    if (provNorm.includes("jawa barat") || provNorm === "32") return true;
    if (provNorm.includes("dki") || provNorm.includes("jakarta")) return false;
    return false;
  }
  if (!wilayah) return false;
  const w = wilayah.toLowerCase();
  if (w.includes("dki") || w.includes("jakarta")) return false;
  return (
    w.includes("jabar") ||
    w.includes("jawa barat") ||
    w.includes("bogor") ||
    w.includes("bekasi") ||
    w.includes("depok")
  );
}

/**
 * Resolves destination region preference for BBN / Mutasi
 */
export function checkIsJabar(ctx: {
  wilayahTujuan?: string;
  provinsiTujuan?: string;
  wilayahAsal?: string;
  provinsiAsal?: string;
}): boolean {
  if (ctx.wilayahTujuan || ctx.provinsiTujuan) {
    return isJawaBaratRegion(ctx.wilayahTujuan, ctx.provinsiTujuan);
  }
  return isJawaBaratRegion(ctx.wilayahAsal, ctx.provinsiAsal);
}

/**
 * Built-in validated rule handlers mapping to estimation formulas
 */
export const BUILTIN_RULE_HANDLERS: Record<string, RuleHandler> = {
  // PKB Tertunggak: PKB Dasar × Tahun Tunggakan
  PKB_TERTUNGGAK: (ctx) => {
    return ctx.pkbDasar * ctx.tahunTunggakan;
  },

  // Pajak Baru: PKB Dasar (1 Tahun Berjalan)
  PAJAK_BARU: (ctx) => {
    return ctx.pkbDasar;
  },

  // Denda PKB Tertunggak: PKB Tertunggak × Koefisien Denda (dibulatkan ke atas ke kelipatan Rp 1.000)
  DENDA_PKB_TERTUNGGAK: (ctx) => {
    const pkbTertunggak = ctx.pkbDasar * ctx.tahunTunggakan;
    return calculatePkbPenalty({
      pkbBase: pkbTertunggak,
      koefisienDenda: ctx.template.koefisienDenda,
      divisor: 1,
      durationUnits: 1,
      programSamsat: ctx.programSamsat,
    });
  },

  // Denda PKB Pajak Baru: PKB Dasar × Koefisien Denda ÷ Pembagi Bulan × Bulan Tunggakan (dibulatkan ke atas ke kelipatan Rp 1.000)
  DENDA_PKB_PAJAK_BARU: (ctx) => {
    return calculatePkbPenalty({
      pkbBase: ctx.pkbDasar,
      koefisienDenda: ctx.template.koefisienDenda,
      divisor: resolvePositiveDivisorParam(ctx.template.pembagiBulan, 12),
      durationUnits: ctx.bulanTunggakan,
      programSamsat: ctx.programSamsat,
    });
  },

  // SWDKLLJ Tertunggak: SWDKLLJ Pokok × Tahun Tunggakan
  SWDKLLJ_TERTUNGGAK: (ctx) => {
    return ctx.template.swdklljPokok * ctx.tahunTunggakan;
  },

  // SWDKLLJ Pajak Baru: SWDKLLJ Pokok Tahunan
  SWDKLLJ_PAJAK_BARU: (ctx) => {
    return ctx.template.swdklljPokok;
  },

  // Denda SWDKLLJ Tertunggak: Denda SWDKLLJ Pokok × Tahun Tunggakan jika Tahun > 0
  DENDA_SWDKLLJ_TERTUNGGAK: (ctx) => {
    return ctx.tahunTunggakan > 0 ? ctx.template.dendaSwdklljPokok * ctx.tahunTunggakan : 0;
  },

  // Denda SWDKLLJ Pajak Baru: Denda SWDKLLJ Pokok jika Bulan Tunggakan > 0
  DENDA_SWDKLLJ_PAJAK_BARU: (ctx) => {
    return ctx.bulanTunggakan > 0 ? ctx.template.dendaSwdklljPokok : 0;
  },

  // Administrasi STNK: Tarif resmi PNBP untuk proses 5 Tahunan
  ADMIN_STNK: (ctx) => {
    if (ctx.template.serviceType === "Tahunan") return 0;
    if (ctx.template.adminStnk !== undefined) return ctx.template.adminStnk;
    const comp = ctx.template.components.find((c) => c.id === "admin-stnk");
    if (comp && comp.defaultValue > 0) return comp.defaultValue;
    return ctx.template.vehicleType === "Mobil" ? 200000 : 100000;
  },

  // Administrasi TNKB: Tarif resmi PNBP untuk proses 5 Tahunan
  ADMIN_TNKB: (ctx) => {
    if (ctx.template.serviceType === "Tahunan") return 0;
    if (ctx.template.adminTnkb !== undefined) return ctx.template.adminTnkb;
    const comp = ctx.template.components.find((c) => c.id === "admin-tnkb");
    if (comp && comp.defaultValue > 0) return comp.defaultValue;
    return ctx.template.vehicleType === "Mobil" ? 100000 : 60000;
  },

  // Biaya Proses dan ACC ID (id: cetak-skp): Mengikuti penuh input Tab A2 jika terdapat keterlambatan (tanpa nominal asumsi hardcoded)
  CETAK_SKP: (ctx) => {
    if (ctx.tahunTunggakan + ctx.bulanTunggakan <= 0) return 0;
    if (typeof ctx.template.biayaCetakSkp === "number" && Number.isFinite(ctx.template.biayaCetakSkp)) {
      return Math.max(0, ctx.template.biayaCetakSkp);
    }
    const compDefault = Number(ctx.componentRule?.defaultValue ?? 0);
    return Number.isFinite(compDefault) ? Math.max(0, compDefault) : 0;
  },

  // Biaya Jasa Standar Pengurusan
  JASA: (ctx) => {
    return ctx.template.biayaJasa;
  },

  // Biaya Proses 5 Tahunan (Mobil)
  BY_PROSES_5_TAHUNAN: () => 0,

  // --- Extended Formulas for BBN & Mutasi ---

  // PKB Tertunggak for BBN & Mutasi: includes year overdue + month overdue rounded up
  PKB_TERTUNGGAK_BBN_MUTASI: (ctx) => {
    if (ctx.pkbDasar === 0) return 0;
    const months = ctx.bulanTunggakan;
    if (ctx.tahunTunggakan === 0 && months === 0) return 0;

    // Mutasi Motor: Menggabungkan perhitungan PKB Pokok + Denda PKB
    if (ctx.template.serviceType.includes("Mutasi") && ctx.template.vehicleType === "Motor") {
      const program = (ctx.programSamsat || "").trim().toLowerCase();
      const isFreePenalty = program === "free biaya denda";
      const pembagiDenda = resolvePositiveDivisorParam(ctx.template.pembagiBulan, 12);
      const koef = resolveNumericTemplateParam(ctx.template.koefisienDenda, 0.48);
      const pkbYear = ctx.pkbDasar * ctx.tahunTunggakan;
      const dendaYear = isFreePenalty ? 0 : (ctx.pkbDasar * koef) * ctx.tahunTunggakan;
      const pkbMonth = (ctx.pkbDasar / 12) * months;
      const dendaMonth = isFreePenalty ? 0 : ((ctx.pkbDasar * koef) / pembagiDenda) * months;
      return Math.ceil((pkbYear + dendaYear + pkbMonth + dendaMonth) / 1000) * 1000;
    }

    const raw = ctx.pkbDasar * ctx.tahunTunggakan + (ctx.pkbDasar / 12) * months;
    return Math.ceil(raw / 1000) * 1000;
  },

  // Denda PKB for BBN & Mutasi: year overdue penalty + month overdue penalty rounded up
  DENDA_PKB_BBN_MUTASI: (ctx) => {
    const program = (ctx.programSamsat || "").trim().toLowerCase();
    if (program === "free biaya denda") return 0;
    if (ctx.pkbDasar === 0) return 0;
    if (ctx.template.serviceType.includes("Mutasi") && ctx.template.vehicleType === "Motor") {
      return 0; // Already included in combined PKB dan Denda Tertunggak line
    }

    const months = ctx.bulanTunggakan;
    if (ctx.tahunTunggakan === 0 && months === 0) return 0;

    const isJabar = checkIsJabar(ctx);
    const approvedRule =
      ctx.approvedRegionalRule?.approvalStatus === "APPROVED" ? ctx.approvedRegionalRule : null;

    // Di Jawa Barat, denda bulanan dihitung berdasarkan PKB Baru (atau sesuai approved DB regional rule)
    const pembagi = resolvePositiveDivisorParam(ctx.template.pembagiBulan, 12);
    const koef = resolveNumericTemplateParam(ctx.template.koefisienDenda, 0.48);
    const pembulatan = FIXED_ROUNDING_INCREMENT;
    const monthBase = (() => {
      if (approvedRule && approvedRule.pkbBaruMultiplier !== null && approvedRule.pkbBaruMultiplier !== undefined) {
        if (approvedRule.pkbSplitRatio !== null && approvedRule.pkbSplitRatio !== undefined) {
          const splitBase = Math.ceil((ctx.pkbDasar * approvedRule.pkbSplitRatio) / pembulatan) * pembulatan;
          return Math.ceil((splitBase * approvedRule.pkbBaruMultiplier) / pembulatan) * pembulatan;
        }
        return Math.ceil((ctx.pkbDasar * approvedRule.pkbBaruMultiplier) / pembulatan) * pembulatan;
      }
      return isJabar
        ? Math.ceil((Math.ceil((ctx.pkbDasar * 0.6) / pembulatan) * pembulatan * 1.2) / pembulatan) * pembulatan
        : ctx.pkbDasar;
    })();
    const yearPenalty = (ctx.pkbDasar * koef) * ctx.tahunTunggakan;
    const monthPenalty = ((monthBase * koef) / pembagi) * months;

    return Math.ceil((yearPenalty + monthPenalty) / pembulatan) * pembulatan;
  },

  // SWDKLLJ Tertunggak untuk BBN & Mutasi
  SWDKLLJ_TERTUNGGAK_BBN_MUTASI: (ctx) => {
    const isMobil = ctx.template.vehicleType === "Mobil";
    const annualDefaultRate = isMobil ? 143000 : 35000;
    // BBN/Mutasi templates store swdklljPokok = 205000 (R4) / 97000 (R2) for new-year registration
    // (annual tariff + Rp62.000 registration card fee). Overdue prior years use the annual rate unless
    // configured to a distinct custom tariff or explicitly set to 0.
    const bbnBundleDefault = isMobil ? 205000 : 97000;
    const configuredSwdkllj = resolveNumericTemplateParam(ctx.template.swdklljPokok, annualDefaultRate);
    const rate = configuredSwdkllj === bbnBundleDefault ? annualDefaultRate : configuredSwdkllj;
    const months = ctx.bulanKalender ?? ctx.bulanTunggakan;
    if (ctx.tahunTunggakan === 0 && months === 0) return 0;

    let telatSwd = 0;
    const approvedRule =
      ctx.approvedRegionalRule?.approvalStatus === "APPROVED" ? ctx.approvedRegionalRule : null;
    if (ctx.template.serviceType.includes("Mutasi")) {
      // Pada Mutasi Mobil, Telat SWDKLLJ Keluar dikalikan 0
      if (isMobil) return 0;
      telatSwd = ctx.tahunTunggakan === 0 ? 1 : ctx.tahunTunggakan + (months > 0 ? 1 : 0);
    } else {
      // Balik Nama: gunakan swdklljBbnFeeSplit jika rule wilayah sudah APPROVED, selain itu pertahankan Jabar rawSwd vs non-Jabar rawSwd-1
      const isJabar = checkIsJabar(ctx);
      const rawSwd = ctx.tahunTunggakan + (months > 0 ? 1 : 0);
      if (approvedRule && approvedRule.swdklljBbnFeeSplit !== null && approvedRule.swdklljBbnFeeSplit !== undefined) {
        telatSwd = Math.max(0, rawSwd + approvedRule.swdklljBbnFeeSplit);
      } else {
        telatSwd = isMobil && isJabar ? rawSwd : Math.max(0, rawSwd - 1);
      }
    }
    return rate * telatSwd;
  },

  // Denda SWDKLLJ untuk BBN & Mutasi
  DENDA_SWDKLLJ_BBN_MUTASI: (ctx) => {
    const isMobil = ctx.template.vehicleType === "Mobil";
    const rate = resolveNumericTemplateParam(ctx.template.dendaSwdklljPokok, isMobil ? 100000 : 32000);
    const months = ctx.bulanKalender ?? ctx.bulanTunggakan;
    if (ctx.tahunTunggakan === 0 && months === 0) return 0;

    let telatSwd = 0;
    const approvedRule =
      ctx.approvedRegionalRule?.approvalStatus === "APPROVED" ? ctx.approvedRegionalRule : null;
    if (ctx.template.serviceType.includes("Mutasi")) {
      // In workbook sheets 7, 8, 15, 16, 17 (Mobil Mutasi), Telat SWDKLLJ Keluar is explicitly multiplied by 0 (* 0)
      if (isMobil) return 0;
      telatSwd = ctx.tahunTunggakan === 0 ? 1 : ctx.tahunTunggakan + (months > 0 ? 1 : 0);
    } else {
      const isJabar = checkIsJabar(ctx);
      const rawSwd = ctx.tahunTunggakan + (months > 0 ? 1 : 0);
      if (approvedRule && approvedRule.swdklljBbnFeeSplit !== null && approvedRule.swdklljBbnFeeSplit !== undefined) {
        telatSwd = Math.max(0, rawSwd + approvedRule.swdklljBbnFeeSplit);
      } else {
        telatSwd = isMobil && isJabar ? rawSwd : Math.max(0, rawSwd - 1);
      }
    }
    return rate * telatSwd;
  },

  // BBN Pokok: Default Rp 0 if FREE, or percentage/fraction if active (approved regional rule prioritized)
  BBN_POKOK: (ctx) => {
    const approvedRule =
      ctx.approvedRegionalRule?.approvalStatus === "APPROVED" ? ctx.approvedRegionalRule : null;
    const effectiveFreeBbn =
      ctx.freeBbn !== undefined
        ? ctx.freeBbn
        : approvedRule?.isBbn2ExemptDefault !== null && approvedRule?.isBbn2ExemptDefault !== undefined
          ? approvedRule.isBbn2ExemptDefault
          : true;
    if (effectiveFreeBbn !== false) return 0; // Default Free
    const njkb = ctx.njkb || 0;
    const njkbRate =
      approvedRule && approvedRule.bbn2NjkbRate !== null && approvedRule.bbn2NjkbRate !== undefined
        ? approvedRule.bbn2NjkbRate
        : 0.01;
    const fallbackRatio =
      approvedRule && approvedRule.bbn2PkbFallbackRatio !== null && approvedRule.bbn2PkbFallbackRatio !== undefined
        ? approvedRule.bbn2PkbFallbackRatio
        : 2 / 3;
    if (njkb > 0) return Math.ceil(njkb * njkbRate);
    return Math.ceil((ctx.pkbDasar * fallbackRatio) / 1000) * 1000;
  },

  // PKB Baru for BBN & Mutasi: reads approved regional tax rule first, else splits 60% * 1.2 if Jabar or full PKB
  PKB_BARU_BBN_MUTASI: (ctx) => {
    const approvedRule =
      ctx.approvedRegionalRule?.approvalStatus === "APPROVED" ? ctx.approvedRegionalRule : null;
    if (approvedRule && approvedRule.pkbBaruMultiplier !== null && approvedRule.pkbBaruMultiplier !== undefined) {
      if (approvedRule.pkbSplitRatio !== null && approvedRule.pkbSplitRatio !== undefined) {
        const splitPkb = Math.ceil((ctx.pkbDasar * approvedRule.pkbSplitRatio) / 1000) * 1000;
        return Math.ceil((splitPkb * approvedRule.pkbBaruMultiplier) / 1000) * 1000;
      }
      return Math.ceil((ctx.pkbDasar * approvedRule.pkbBaruMultiplier) / 1000) * 1000;
    }
    const isJabar = checkIsJabar(ctx);
    if (isJabar) {
      const pkb60 = Math.ceil((ctx.pkbDasar * 0.6) / 1000) * 1000;
      return Math.ceil((pkb60 * 1.2) / 1000) * 1000;
    }
    return ctx.pkbDasar;
  },

  // Opsen PKB: uses configured General nominal when > 0, else approved regional tax rule, else 40% * 1.2 Jabar (0 for Tahunan/5Th if unapproved)
  OPSEN_PKB: (ctx) => {
    const configured = Number(ctx.template.opsenPkbNominal);
    if (Number.isFinite(configured) && configured > 0) {
      return Math.round(configured);
    }
    const approvedRule =
      ctx.approvedRegionalRule?.approvalStatus === "APPROVED" ? ctx.approvedRegionalRule : null;
    if (approvedRule && approvedRule.opsenPkbMultiplier !== null && approvedRule.opsenPkbMultiplier !== undefined) {
      return Math.ceil((ctx.pkbDasar * approvedRule.opsenPkbMultiplier) / 1000) * 1000;
    }
    if (ctx.template.serviceType === "Tahunan" || ctx.template.serviceType === "5 Tahunan") {
      return 0;
    }
    const isJabar = checkIsJabar(ctx);
    if (isJabar) {
      const pkb40 = Math.ceil((ctx.pkbDasar * 0.4) / 1000) * 1000;
      return Math.ceil((pkb40 * 1.2) / 1000) * 1000;
    }
    return 0;
  },

  // Mutasi Tarik Berkas: configurable defaultValue or Rp 1.000.000 (Antar Samsat)
  TARIK_BERKAS_MUTASI_AS: (ctx) => {
    const val = ctx.componentRule?.defaultValue;
    return typeof val === "number" && Number.isFinite(val) && val >= 0 ? val : 1000000;
  },

  // Mutasi Tarik Berkas LD: configurable defaultValue or Rp 1.500.000 (Luar Daerah)
  TARIK_BERKAS_MUTASI_LD: (ctx) => {
    const val = ctx.componentRule?.defaultValue;
    return typeof val === "number" && Number.isFinite(val) && val >= 0 ? val : 1500000;
  },

  // Mutasi Masuk BPKB: configurable defaultValue or Rp 1.000.000 (Antar Samsat)
  MUTASI_MASUK_BPKB_AS: (ctx) => {
    const val = ctx.componentRule?.defaultValue;
    return typeof val === "number" && Number.isFinite(val) && val >= 0 ? val : 1000000;
  },

  // Mutasi Masuk BPKB LD: configurable defaultValue or Rp 1.500.000 (Luar Daerah)
  MUTASI_MASUK_BPKB_LD: (ctx) => {
    const val = ctx.componentRule?.defaultValue;
    return typeof val === "number" && Number.isFinite(val) && val >= 0 ? val : 1500000;
  },

  // Biaya Proses BBN (Cek Fisik, Daftar, BPKB): configurable defaultValue or Rp 1.000.000
  BIAYA_PROSES_BBN: (ctx) => {
    const val = ctx.componentRule?.defaultValue;
    return typeof val === "number" && Number.isFinite(val) && val >= 0 ? val : 1000000;
  },

  // Proses dan Jasa Mutasi: Rp 1.500.000 (Mutasi LD Mobil), Rp 750.000 (Mutasi AS Mobil), Rp 500.000 (Motor)
  PROSES_DAN_JASA_MUTASI: (ctx) => {
    if (typeof ctx.template.biayaJasa === "number" && Number.isFinite(ctx.template.biayaJasa) && ctx.template.biayaJasa >= 0) {
      return ctx.template.biayaJasa;
    }
    if (ctx.template.serviceType === "Mutasi Luar Daerah") {
      return ctx.template.vehicleType === "Mobil" ? 1500000 : 500000;
    }
    return ctx.template.vehicleType === "Mobil" ? 750000 : 500000;
  },

  // OPSEN BBNKB: Rp 0 jika transaksi tidak memiliki BBNKB Pokok; selain itu ikuti konfigurasi atau aturan regional APPROVED
  OPSEN_BBNKB: (ctx) => {
    const bbnPokok = Math.max(0, Number(ctx.bbnPokokAmount ?? 0) || 0);
    if (bbnPokok <= 0) {
      return 0;
    }
    const genCfg = Array.isArray(ctx.template.generalCostComponents)
      ? ctx.template.generalCostComponents.find((g) => g && g.variableKey === "opsenBbnkb")
      : undefined;
    const approvedRule =
      ctx.approvedRegionalRule?.approvalStatus === "APPROVED" ? ctx.approvedRegionalRule : null;

    if (genCfg) {
      if (!genCfg.isActive) return 0;
      const pctSpec = migratePercentageRuleToCanonicalFormula(genCfg);
      if (pctSpec) {
        const res = evaluateFormulaSpec(pctSpec, {
          pkbDasar: ctx.pkbDasar,
          tahunTunggakan: ctx.tahunTunggakan,
          bulanTunggakan: ctx.bulanTunggakan,
          bulanKalender: ctx.bulanKalender ?? 0,
          tahunMasaBerlakuStnk: 0,
          hariMasaBerlakuStnk: 0,
          njkb: ctx.njkb ?? 0,
          isJabar: checkIsJabar(ctx),
          isFreePenalty: (ctx.programSamsat || "").trim().toLowerCase() === "free biaya denda",
          isFreeBbn:
            ctx.freeBbn !== undefined
              ? ctx.freeBbn
              : ctx.approvedRegionalRule?.isBbn2ExemptDefault !== null && ctx.approvedRegionalRule?.isBbn2ExemptDefault !== undefined
                ? ctx.approvedRegionalRule.isBbn2ExemptDefault
                : true,
          isFreeBbnExplicit: ctx.freeBbn !== undefined,
          approvedRegionalRule: ctx.approvedRegionalRule ?? null,
          template: ctx.template,
          allComponents: ctx.template.components,
        });
        return res.valid ? res.value : 0;
      }
      if (genCfg.nominalSourceMode === "manual") return 0;
      if (genCfg.nominalSourceMode === "fixed") {
        return Math.max(0, Math.round(Number(genCfg.defaultValue ?? 0) || 0));
      }
      if (
        genCfg.nominalSourceMode === "template_rule" &&
        approvedRule &&
        approvedRule.opsenBbnkbMultiplier !== null &&
        approvedRule.opsenBbnkbMultiplier !== undefined
      ) {
        return Math.ceil((bbnPokok * approvedRule.opsenBbnkbMultiplier) / 1000) * 1000;
      }
      return 0;
    }

    if (
      approvedRule &&
      approvedRule.opsenBbnkbMultiplier !== null &&
      approvedRule.opsenBbnkbMultiplier !== undefined
    ) {
      return Math.ceil((bbnPokok * approvedRule.opsenBbnkbMultiplier) / 1000) * 1000;
    }

    const val = ctx.componentRule?.defaultValue;
    return typeof val === "number" && Number.isFinite(val) && val >= 0 ? val : 0;
  },
};

/**
 * Extensible rule registry allowing registration of new custom formulas
 */
export class EstimationRuleRegistry {
  private handlers = new Map<string, RuleHandler>();

  constructor() {
    for (const [key, handler] of Object.entries(BUILTIN_RULE_HANDLERS)) {
      this.handlers.set(key, handler);
    }
  }

  public register(ruleId: string, handler: RuleHandler): void {
    this.handlers.set(ruleId, handler);
  }

  public get(ruleId: string): RuleHandler | undefined {
    return this.handlers.get(ruleId);
  }
}

export const defaultRuleRegistry = new EstimationRuleRegistry();

export interface HistoricalAccIdSnapshot {
  accIdAmount: number | null;
  accIdStatus: "LENGKAP" | "CALCULATED" | "NOT_AVAILABLE" | "RETIRED";
  kondisiBerkas?: KondisiBerkas;
  wilayahAccId?: WilayahAccId;
  hasHistoricalAccId: boolean;
}

/**
 * Read-only historical snapshot adapter for legacy order records that stored `accIdAmount`
 * or `accIdStatus` before Fase 2C retirement. Does NOT affect new estimation calculations.
 */
export function readHistoricalAccIdSnapshot(record: {
  accIdAmount?: number | null;
  accIdStatus?: string | null;
  kondisiBerkas?: KondisiBerkas;
  wilayahAccId?: WilayahAccId;
} | null | undefined): HistoricalAccIdSnapshot {
  if (!record || typeof record !== "object") {
    return { accIdAmount: null, accIdStatus: "RETIRED", hasHistoricalAccId: false };
  }
  const rawAmt = record.accIdAmount;
  const amt = typeof rawAmt === "number" && Number.isFinite(rawAmt) ? Math.max(0, Math.round(rawAmt)) : null;
  const status =
    record.accIdStatus === "CALCULATED" || record.accIdStatus === "LENGKAP"
      ? record.accIdStatus
      : amt !== null && amt > 0
        ? "CALCULATED"
        : "RETIRED";
  return {
    accIdAmount: amt,
    accIdStatus: status,
    ...(record.kondisiBerkas ? { kondisiBerkas: record.kondisiBerkas } : {}),
    ...(record.wilayahAccId ? { wilayahAccId: record.wilayahAccId } : {}),
    hasHistoricalAccId: amt !== null && amt > 0,
  };
}

/**
 * Pure calculation engine for estimation templates
 */
export function calculateEstimation(
  input: EstimationInput,
  template: EstimationTemplateConfig = DEFAULT_R4_ANNUAL_TEMPLATE,
  registry: EstimationRuleRegistry = defaultRuleRegistry
): EstimationResult {
  const pkbDasar = Math.max(0, Number(input.pkbDasar) || 0);
  const manualValues = input.manualValues || {};

  const approvedRule =
    input.approvedRegionalRule?.approvalStatus === "APPROVED" ? input.approvedRegionalRule : null;

  // 1. Calculate calendar overdue duration (honoring approved DB graceDays & roundUpPartialMonth)
  const overdue = calculateOverdueDuration(
    input.tanggalJatuhTempo,
    input.tanggalEstimasi,
    approvedRule
      ? {
          graceDays: approvedRule.graceDays,
          roundUpPartialMonth: approvedRule.roundUpPartialMonth,
        }
      : undefined
  );
  const tahunTunggakan = overdue.years;
  const isDelay = overdue.years > 0 || overdue.months > 0;

  // Penyesuaian offset bulan keterlambatan sesuai aturan jenis layanan dan kendaraan:
  // - Motor Pajak Tahunan & 5 Tahunan: +5 bulan
  // - Mutasi AS Motor: +1 bulan
  // - Mutasi LD Motor: +2 bulan
  // - BBN Mobil Jabar: +1 bulan
  // - Lainnya: +0 bulan
  let monthOffset = 0;
  if (
    approvedRule &&
    approvedRule.overdueMonthOffset !== null &&
    approvedRule.overdueMonthOffset !== undefined &&
    Number.isFinite(Number(approvedRule.overdueMonthOffset))
  ) {
    monthOffset = Math.max(0, Math.round(Number(approvedRule.overdueMonthOffset)));
  } else if (template.serviceType === "Tahunan" || template.serviceType === "5 Tahunan") {
    if (template.vehicleType === "Motor") monthOffset = 5;
  } else if (template.serviceType === "Mutasi Antar Samsat") {
    if (template.vehicleType === "Motor") monthOffset = 1;
  } else if (template.serviceType === "Mutasi Luar Daerah") {
    if (template.vehicleType === "Motor") monthOffset = 2;
  } else if (template.serviceType === "Balik Nama") {
    const isJabar = checkIsJabar(input);
    if (isJabar && template.vehicleType === "Mobil") monthOffset = 1;
  }

  const bulanTunggakan = isDelay ? overdue.months + monthOffset : 0;
  const bulanKalender = overdue.months;

  const configuredNjkbMasuk =
    typeof template.njkbMutasiMasuk === "number" && Number.isFinite(template.njkbMutasiMasuk)
      ? Math.max(0, Math.round(template.njkbMutasiMasuk))
      : 0;
  const configuredNjkbKeluar =
    typeof template.njkbMutasiKeluar === "number" && Number.isFinite(template.njkbMutasiKeluar)
      ? Math.max(0, Math.round(template.njkbMutasiKeluar))
      : 0;
  const canonicalNjkb = resolveCanonicalNjkb({
    njkb: input.njkb,
    template,
  });
  const effectiveNjkb = canonicalNjkb.njkb;

  const ctx: RuleCalculationContext = {
    pkbDasar,
    tahunTunggakan,
    bulanTunggakan,
    bulanKalender,
    programSamsat: input.programSamsat,
    template,
    manualValues,
    kondisiBerkas: input.kondisiBerkas,
    wilayahAccId: input.wilayahAccId,
    njkb: effectiveNjkb,
    freeBbn: input.freeBbn,
    wilayahAsal: input.wilayahAsal,
    wilayahTujuan: input.wilayahTujuan,
    provinsiAsal: input.provinsiAsal,
    provinsiTujuan: input.provinsiTujuan,
    approvedRegionalRule: input.approvedRegionalRule ?? null,
  };

  // 2. Evaluate all active template components in display order
  const sortedComponents = [...template.components]
    .filter((c) => c.isActive)
    .sort((a, b) => a.displayOrder - b.displayOrder);

  const stnkMetrics = computeStnkValidityMetrics(input.tanggalBerlakuStnk, input.tanggalEstimasi);
  const memoizedAmounts = new Map<string, number>();

  const buildBaseFormulaCtx = (
    genResolved?: Partial<Record<EstimationGeneralVariableKey, number>>,
    evalDep?: (depId: string, depVisited: Set<string>) => number
  ): FormulaEvalRuntimeContext => ({
    pkbDasar,
    tahunTunggakan,
    bulanTunggakan,
    bulanKalender,
    tahunMasaBerlakuStnk: stnkMetrics.years,
    hariMasaBerlakuStnk: stnkMetrics.days,
    njkb: effectiveNjkb,
    isJabar: checkIsJabar(input),
    isFreePenalty: (input.programSamsat || "").trim().toLowerCase() === "free biaya denda",
    isFreeBbn:
      input.freeBbn !== undefined
        ? input.freeBbn
        : approvedRule?.isBbn2ExemptDefault !== null && approvedRule?.isBbn2ExemptDefault !== undefined
          ? approvedRule.isBbn2ExemptDefault
          : true,
    isFreeBbnExplicit: input.freeBbn !== undefined,
    approvedRegionalRule: input.approvedRegionalRule ?? null,
    template,
    allComponents: template.components,
    generalResolvedValues: genResolved,
    biayaJasaEffective:
      typeof input.biayaJasaOverride === "number" && Number.isFinite(input.biayaJasaOverride)
        ? input.biayaJasaOverride
        : template.biayaJasa,
    biayaOperasionalEffective:
      typeof input.biayaOperasionalOverride === "number" && Number.isFinite(input.biayaOperasionalOverride)
        ? input.biayaOperasionalOverride
        : 0,
    componentManualValues: manualValues,
    evaluateComponentById: evalDep,
  });

  // Resolve real-time General Cost variable values (`b1.*`) via canonical percentage formula / template config
  const resolvedGeneralValues: Partial<Record<EstimationGeneralVariableKey, number>> = {};
  const generalCfgByKey = new Map<EstimationGeneralVariableKey, import("./types").GeneralCostComponentConfig>();
  const baseFormulaCtx = buildBaseFormulaCtx();
  if (Array.isArray(template.generalCostComponents)) {
    for (const g of template.generalCostComponents) {
      if (!g || !g.variableKey) continue;
      generalCfgByKey.set(g.variableKey, g);
      if (!g.isActive) {
        resolvedGeneralValues[g.variableKey] = 0;
      } else if (g.nominalSourceMode === "fixed") {
        resolvedGeneralValues[g.variableKey] = Math.max(0, Math.round(Number(g.defaultValue) || 0));
      } else if (g.nominalSourceMode === "percentage_pkb" || g.nominalSourceMode === "percentage_njkb") {
        const pctSpec = createPercentageFormulaSpec(
          g.nominalSourceMode === "percentage_njkb" ? "njkb" : "pkb",
          Number(g.ratePercentage ?? 0) || 0
        );
        const evalRes = evaluateFormulaSpec(pctSpec, baseFormulaCtx);
        resolvedGeneralValues[g.variableKey] = evalRes.valid ? evalRes.value : 0;
      } else if (g.variableKey === "pkb") {
        resolvedGeneralValues[g.variableKey] = Math.max(0, Math.round(pkbDasar));
      } else {
        resolvedGeneralValues[g.variableKey] = Math.max(0, Math.round(Number(g.defaultValue) || 0));
      }
    }
  }
  if (input.generalVariableOverrides && typeof input.generalVariableOverrides === "object") {
    for (const [rawKey, rawVal] of Object.entries(input.generalVariableOverrides)) {
      if (typeof rawVal === "number" && Number.isFinite(rawVal) && rawVal >= 0) {
        resolvedGeneralValues[rawKey as EstimationGeneralVariableKey] = Math.round(rawVal);
      }
    }
  }

  const inferComponentVarKey = (c: import("./types").EstimationComponentRule): EstimationGeneralVariableKey | undefined => {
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

  const resolveTransactionBbnPokok = (visited: Set<string>): number => {
    const bbnComp = template.components.find(
      (c) => (c.id === "bbn" || c.id === "bbnkb" || c.ruleId === "BBN_POKOK") && c.isActive
    );
    if (bbnComp) {
      if (visited.has(bbnComp.id)) return 0;
      return Math.max(0, evaluateSingleComponent(bbnComp, visited));
    }
    const genBbnCfg = generalCfgByKey.get("bbnkb");
    if (genBbnCfg?.isActive) {
      const hasBbnManualOverride =
        genBbnCfg.nominalSourceMode === "manual" &&
        input.generalVariableOverrides !== undefined &&
        typeof input.generalVariableOverrides.bbnkb === "number" &&
        Number.isFinite(input.generalVariableOverrides.bbnkb);
      if (hasBbnManualOverride) {
        return Math.max(0, Math.round(Number(input.generalVariableOverrides!.bbnkb) || 0));
      }
      if (genBbnCfg.nominalSourceMode === "template_rule") {
        return Math.max(0, Math.round(BUILTIN_RULE_HANDLERS.BBN_POKOK(ctx)));
      }
      return Math.max(0, Math.round(resolvedGeneralValues.bbnkb ?? 0));
    }
    return 0;
  };

  const evaluateSingleComponent = (
    comp: import("./types").EstimationComponentRule,
    visited: Set<string> = new Set()
  ): number => {
    if (memoizedAmounts.has(comp.id)) {
      return memoizedAmounts.get(comp.id)!;
    }

    const hasManualOverride =
      manualValues[comp.id] !== undefined &&
      typeof manualValues[comp.id] === "number" &&
      !isNaN(manualValues[comp.id]) &&
      isFinite(manualValues[comp.id]);

    const nextVisited = new Set(visited);
    nextVisited.add(comp.id);
    const formulaCtx = buildBaseFormulaCtx(resolvedGeneralValues, (depId: string, depVisited: Set<string>) => {
      if (depVisited.has(comp.id) && depId === comp.id) return 0;
      const targetComp = template.components.find((c) => c.id === depId);
      if (!targetComp) return 0;
      if (!targetComp.isActive) return 0;
      return evaluateSingleComponent(targetComp, depVisited);
    });

    const mappedKey = inferComponentVarKey(comp);
    const linkedGeneral = mappedKey ? generalCfgByKey.get(mappedKey) : undefined;
    const compPctSpec = migratePercentageRuleToCanonicalFormula(comp);
    const generalPctSpec = linkedGeneral ? migratePercentageRuleToCanonicalFormula(linkedGeneral) : undefined;

    const hasGeneralManualOverride =
      Boolean(linkedGeneral && linkedGeneral.nominalSourceMode === "manual") &&
      mappedKey !== undefined &&
      input.generalVariableOverrides !== undefined &&
      typeof input.generalVariableOverrides[mappedKey] === "number" &&
      Number.isFinite(input.generalVariableOverrides[mappedKey]);

    let amount = 0;
    if (hasManualOverride) {
      amount = Math.max(0, manualValues[comp.id]);
    } else if (comp.customFormula) {
      const formulaRes = evaluateFormulaSpec(comp.customFormula, formulaCtx, nextVisited);
      amount = formulaRes.valid ? formulaRes.value : Math.max(0, comp.defaultValue);
    } else if (compPctSpec) {
      const pctRes = evaluateFormulaSpec(compPctSpec, formulaCtx, nextVisited);
      amount = pctRes.valid ? pctRes.value : Math.max(0, comp.defaultValue);
    } else if (hasGeneralManualOverride && mappedKey !== "pkb") {
      amount =
        linkedGeneral && !linkedGeneral.isActive
          ? 0
          : Math.max(0, Math.round(Number(input.generalVariableOverrides![mappedKey!]) || 0));
    } else if (
      linkedGeneral &&
      (linkedGeneral.nominalSourceMode === "percentage_pkb" ||
        linkedGeneral.nominalSourceMode === "percentage_njkb" ||
        (linkedGeneral.nominalSourceMode === "fixed" &&
          (mappedKey === "opsenPkb" ||
            mappedKey === "opsenBbnkb" ||
            mappedKey === "swdkllj" ||
            mappedKey === "penerbitanStnk" ||
            mappedKey === "penerbitanTnkb" ||
            mappedKey === "bbnkb" ||
            mappedKey === "pkb")))
    ) {
      if (!linkedGeneral.isActive) {
        amount = 0;
      } else if (generalPctSpec) {
        const pctRes = evaluateFormulaSpec(generalPctSpec, formulaCtx, nextVisited);
        amount = pctRes.valid ? pctRes.value : 0;
      } else {
        amount = Math.max(0, Math.round(Number(linkedGeneral.defaultValue) || 0));
      }
    } else if (comp.ruleId) {
      const handler = registry.get(comp.ruleId);
      if (handler) {
        const bbnPokokAmount =
          comp.ruleId === "OPSEN_BBNKB" || comp.id === "opsen-bbnkb"
            ? resolveTransactionBbnPokok(nextVisited)
            : undefined;
        amount = handler({ ...ctx, componentRule: comp, ...(bbnPokokAmount !== undefined ? { bbnPokokAmount } : {}) });
      } else {
        amount = comp.defaultValue;
      }
    } else {
      amount = comp.defaultValue;
    }

    if (
      (comp.id === "opsen-bbnkb" || comp.ruleId === "OPSEN_BBNKB") &&
      !hasManualOverride &&
      !hasGeneralManualOverride &&
      resolveTransactionBbnPokok(nextVisited) <= 0
    ) {
      amount = 0;
    }

    const sanitized = Math.max(0, Number.isFinite(amount) ? amount : 0);
    memoizedAmounts.set(comp.id, sanitized);
    return sanitized;
  };

  const items: EstimationResultItem[] = [];

  for (const comp of sortedComponents) {
    const hasManualOverride =
      manualValues[comp.id] !== undefined &&
      typeof manualValues[comp.id] === "number" &&
      !isNaN(manualValues[comp.id]) &&
      isFinite(manualValues[comp.id]);

    const amount = evaluateSingleComponent(comp, new Set());

    items.push({
      id: comp.id,
      code: comp.code,
      name: comp.name,
      category: comp.category,
      amount,
      isManual: hasManualOverride || comp.valueType === "manual",
      includesInTotal: comp.includesInTotal,
      description: comp.description,
    });
  }

  const generalOpsenBbnRule = generalCfgByKey.get("opsenBbnkb");
  if (
    generalOpsenBbnRule?.isActive &&
    !items.some((it) => it.id === "opsen-bbnkb" || it.id === "general-opsenBbnkb")
  ) {
    const hasManualOpsenBbnOverride =
      generalOpsenBbnRule.nominalSourceMode === "manual" &&
      input.generalVariableOverrides !== undefined &&
      typeof input.generalVariableOverrides.opsenBbnkb === "number" &&
      Number.isFinite(input.generalVariableOverrides.opsenBbnkb);
    const bbnPokok = resolveTransactionBbnPokok(new Set());
    let resolvedOpsenBbn = 0;
    if (hasManualOpsenBbnOverride) {
      resolvedOpsenBbn = Math.max(0, Math.round(Number(input.generalVariableOverrides!.opsenBbnkb) || 0));
    } else if (bbnPokok > 0) {
      if (
        generalOpsenBbnRule.nominalSourceMode === "template_rule" &&
        approvedRule &&
        approvedRule.opsenBbnkbMultiplier !== null &&
        approvedRule.opsenBbnkbMultiplier !== undefined
      ) {
        resolvedOpsenBbn = Math.ceil((bbnPokok * approvedRule.opsenBbnkbMultiplier) / 1000) * 1000;
      } else if (generalOpsenBbnRule.nominalSourceMode !== "template_rule") {
        resolvedOpsenBbn = resolvedGeneralValues.opsenBbnkb ?? 0;
      }
    }
    if (resolvedOpsenBbn > 0) {
      items.push({
        id: "general-opsenBbnkb",
        code: "PKB-04",
        name: "OPSEN BBNKB",
        category: "PKB",
        amount: resolvedOpsenBbn,
        isManual: false,
        includesInTotal: generalOpsenBbnRule.includesInTotal !== false,
        description: "OPSEN BBNKB (Komponen General)",
      });
    }
  }

  // Append vehicle-specific OPSEN PKB (Pajak Daerah) nominal when configured > 0 and not already evaluated or deactivated
  const configuredOpsenNominal = Number(template.opsenPkbNominal);
  const explicitOpsenRule = template.components.find(
    (c) => c.id === "opsen-pkb" || c.ruleId === "OPSEN_PKB"
  );
  const generalOpsenRule = Array.isArray(template.generalCostComponents)
    ? template.generalCostComponents.find((g) => g && g.variableKey === "opsenPkb")
    : undefined;
  const isOpsenExplicitlyInactive =
    (explicitOpsenRule && !explicitOpsenRule.isActive) ||
    (generalOpsenRule && !generalOpsenRule.isActive);
  if (
    Number.isFinite(configuredOpsenNominal) &&
    configuredOpsenNominal > 0 &&
    !items.some((it) => it.id === "opsen-pkb") &&
    !isOpsenExplicitlyInactive
  ) {
    items.push({
      id: "opsen-pkb",
      code: "PKB-03",
      name: "OPSEN PKB",
      category: "PKB",
      amount: Math.round(configuredOpsenNominal),
      isManual: false,
      includesInTotal: generalOpsenRule
        ? generalOpsenRule.includesInTotal !== false
        : explicitOpsenRule
          ? explicitOpsenRule.includesInTotal
          : true,
      description: "OPSEN PKB",
    });
  }

  // 3. Category aggregates (strictly exclude includesInTotal=false items while retaining them in items[])
  let totalPkb = 0;
  let totalDendaPkb = 0;
  let totalSwdkllj = 0;
  let totalDendaSwdkllj = 0;
  let totalAdminDanJasa = 0;
  let totalInsidental = 0;
  let sumForTotal = 0;

  for (const it of items) {
    if (!it.includesInTotal) continue;

    if (it.category === "PKB") totalPkb += it.amount;
    else if (it.category === "DENDA_PKB") totalDendaPkb += it.amount;
    else if (it.category === "SWDKLLJ") totalSwdkllj += it.amount;
    else if (it.category === "DENDA_SWDKLLJ") totalDendaSwdkllj += it.amount;
    else if (it.category === "ADMIN" || it.category === "JASA" || it.category === "PROSES" || it.category === "BBN") totalAdminDanJasa += it.amount;
    else if (it.category === "INSIDENTAL") totalInsidental += it.amount;

    sumForTotal += it.amount;
  }

  // 4. Legacy ACC ID calculation retired in Fase 2C (historical reads use readHistoricalAccIdSnapshot)
  const accIdAmount: number | null = null;
  const accIdStatus: "LENGKAP" | "CALCULATED" | "NOT_AVAILABLE" | "RETIRED" = "NOT_AVAILABLE";

  // 5. Grand total dibulatkan ke atas sesuai kelipatan pembulatan yang dikonfigurasi pada template
  const roundingIncrement = resolveRoundingIncrement(
    template.kelipatanPembulatan,
    FIXED_ROUNDING_INCREMENT
  );
  const totalEstimasi = roundUpByMultiple(sumForTotal, roundingIncrement);

  return {
    tahunTunggakan,
    bulanTunggakan,
    bulanKalender,
    durasiKeterlambatan: overdue.formatted,
    items,
    totalPkb,
    totalDendaPkb,
    totalSwdkllj,
    totalDendaSwdkllj,
    totalAdminDanJasa,
    totalInsidental,
    accIdAmount,
    accIdStatus,
    njkbMutasiMasuk: configuredNjkbMasuk,
    njkbMutasiKeluar: configuredNjkbKeluar,
    njkbResolved: effectiveNjkb,
    njkbSource: canonicalNjkb.source,
    totalEstimasi,
  };
}
