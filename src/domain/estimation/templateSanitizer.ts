/**
 * Pure Domain Estimation Template Sanitizer & ID Resolver
 * Admin SUN89 — Biro Jasa Management System
 *
 * Strictly pure TypeScript module with zero React, browser/DOM, store,
 * database, or hardcoded business pricing override dependencies.
 * Safe to import from both Node/Express backend and React frontend.
 */

import { EstimationComponentRule, EstimationTemplateConfig } from "./types";
import { FIXED_ROUNDING_INCREMENT, resolveRoundingIncrement } from "./estimationEngine";
import { resolveCanonicalEstimationTemplateId } from "../pricing/serviceRegistry";

/**
 * Resolves the canonical estimation template ID for a given service name & vehicle type.
 */
export function resolveTemplateIdByService(service: string, vehicle: "Mobil" | "Motor"): string {
  return (
    resolveCanonicalEstimationTemplateId(service, vehicle, {
      allowFallbackToTahunan: true,
    }) || (vehicle === "Mobil" ? "template-pajak-tahunan-r4" : "template-pajak-tahunan-r2")
  );
}

/**
 * Clean sanitization for formula & component descriptions.
 * Eliminates all Excel cell references (e.g. Cell C15, (Cell F15)), Sheet names,
 * and converts raw ROUNDUP expressions into clean, professional Indonesian descriptions.
 */
export function sanitizeComponentDescription(desc: string | undefined): string {
  if (!desc || typeof desc !== "string") return "";
  let s = desc;

  // 1. Remove Excel cell references and sheet references
  s = s.replace(/\s*\((?:Cell|Sheet)\s*[^)]+\)/gi, "");
  s = s.replace(/\b(?:Cell|Sheet)\s+[A-Z0-9/]+/gi, "");
  s = s.replace(/\s*\(\s*\)/g, "");

  // 2. Transform raw ROUNDUP formulas into friendly Indonesian text
  s = s.replace(/ROUNDUP\s*\(([^,;]+)[,;]\s*-?3?\s*\)/gi, "$1, dibulatkan ke kelipatan Rp 1.000");

  // 3. Fix division symbol / with ÷ for consistent formatting
  s = s.replace(/\s*\/\s*12\s*[\*×]/g, " ÷ 12 × ");

  // 4. Transform specific technical formula descriptions into standard friendly text
  const trimmed = s.trim();

  if (/PKB Tertunggak\s*[×x*]\s*Koefisien Denda/i.test(trimmed)) {
    return "PKB Tertunggak × Koefisien Denda, dibulatkan ke kelipatan Rp 1.000";
  }
  if (/PKB Dasar\s*[×x*]\s*Koefisien Denda.*Bulan Tunggakan/i.test(trimmed)) {
    return "PKB Dasar × Koefisien Denda ÷ 12 × Bulan Tunggakan, dibulatkan ke kelipatan Rp 1.000";
  }
  if (/^PKB Dasar$/i.test(trimmed) || /^PKB Dasar\s*\(1 Tahun Berjalan\)$/i.test(trimmed)) {
    return "PKB Dasar";
  }
  if (/^PKB Dasar\s*[×x*]\s*Tahun Tunggakan$/i.test(trimmed)) {
    return "PKB Dasar × Tahun Tunggakan";
  }
  if (/^SWDKLLJ Pokok Tahunan.*$/i.test(trimmed)) {
    return "SWDKLLJ Pokok Tahunan";
  }
  if (/^SWDKLLJ Pokok.*[×x*]\s*Tahun Tunggakan/i.test(trimmed)) {
    return "SWDKLLJ Pokok × Tahun Tunggakan";
  }
  if (/^(?:Rp\s*[\d.]+\s*[×x*]\s*Tahun Tunggakan|Denda SWDKLLJ.*Tahun Tunggakan)/i.test(trimmed)) {
    return "Denda SWDKLLJ berdasarkan Tahun Tunggakan";
  }
  if (/^(?:Rp\s*[\d.]+\s*jika Bulan Tunggakan|Denda SWDKLLJ.*Bulan Tunggakan)/i.test(trimmed)) {
    return "Denda SWDKLLJ berdasarkan Bulan Tunggakan";
  }
  if (
    /^Rp\s*[\d.]+\s*jika terdapat keterlambatan/i.test(trimmed) ||
    /^Biaya cetak SKP jika terdapat keterlambatan/i.test(trimmed) ||
    /^Biaya Proses dan ACC ID jika terdapat keterlambatan/i.test(trimmed)
  ) {
    return "Biaya Proses dan ACC ID jika terdapat keterlambatan";
  }

  return trimmed;
}

function sanitizeComponentName(comp: EstimationComponentRule): string {
  const raw = typeof comp.name === "string" ? comp.name.trim() : "";
  if (comp.id === "jr" && (!raw || raw.toUpperCase() === "JR")) {
    return "Jasa Raharja";
  }
  return comp.name;
}

function sanitizeComponentRule(comp: EstimationComponentRule): EstimationComponentRule {
  return {
    ...comp,
    name: sanitizeComponentName(comp),
    ...(comp.showInForm !== undefined ? { showInForm: Boolean(comp.showInForm) } : {}),
    ...(comp.showInBreakdown !== undefined ? { showInBreakdown: Boolean(comp.showInBreakdown) } : {}),
    ...(comp.customFormula
      ? {
          customFormula: {
            primary: { ...comp.customFormula.primary },
            steps: Array.isArray(comp.customFormula.steps)
              ? comp.customFormula.steps.map((st) => ({ ...st }))
              : [],
            ...(comp.customFormula.roundToRp1000 !== undefined
              ? { roundToRp1000: Boolean(comp.customFormula.roundToRp1000) }
              : {}),
          },
        }
      : {}),
    description: comp.description !== undefined ? sanitizeComponentDescription(comp.description) : comp.description,
    formulaCondition: comp.formulaCondition ? sanitizeComponentDescription(comp.formulaCondition) : undefined,
    humanFormula: comp.humanFormula ? sanitizeComponentDescription(comp.humanFormula) : undefined,
  };
}

/**
 * Pure structural and text sanitizer for EstimationTemplateConfig.
 * Strips legacy Excel cell references without overriding persisted business pricing values.
 */
export function sanitizeEstimationTemplate(tpl: EstimationTemplateConfig): EstimationTemplateConfig {
  if (!tpl) return tpl;

  return {
    ...tpl,
    kelipatanPembulatan: resolveRoundingIncrement(tpl.kelipatanPembulatan, FIXED_ROUNDING_INCREMENT),
    description: tpl.description !== undefined ? sanitizeComponentDescription(tpl.description) : tpl.description,
    components: Array.isArray(tpl.components) ? tpl.components.map(sanitizeComponentRule) : [],
    ...(Array.isArray(tpl.generalCostComponents)
      ? {
          generalCostComponents: tpl.generalCostComponents.map((g) => ({
            ...g,
            ...(g.showInForm !== undefined ? { showInForm: Boolean(g.showInForm) } : {}),
            ...(g.showInBreakdown !== undefined ? { showInBreakdown: Boolean(g.showInBreakdown) } : {}),
          })),
        }
      : {}),
    ...(tpl.serviceFeeInputSettings
      ? { serviceFeeInputSettings: { ...tpl.serviceFeeInputSettings } }
      : {}),
    ...(tpl.accIdRates &&
    typeof tpl.accIdRates === "object" &&
    !Array.isArray(tpl.accIdRates) &&
    Object.keys(tpl.accIdRates).length > 0
      ? { accIdRates: { ...tpl.accIdRates } }
      : {}),
  };
}

/**
 * Strips retired Fase 2C legacy fields (`accIdRates`, `njkbMutasiMasuk`, `njkbMutasiKeluar`)
 * from canonical write payloads while keeping read compatibility intact.
 */
export function stripRetiredEstimationTemplateFields<T extends Partial<EstimationTemplateConfig>>(
  tpl: T
): Omit<T, "accIdRates" | "njkbMutasiMasuk" | "njkbMutasiKeluar"> {
  if (!tpl || typeof tpl !== "object") return tpl;
  const { accIdRates: _a, njkbMutasiMasuk: _m, njkbMutasiKeluar: _k, ...rest } = tpl as any;
  return rest;
}
