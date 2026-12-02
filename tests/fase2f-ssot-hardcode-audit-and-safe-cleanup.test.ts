/**
 * SUN89 — Fase 2F: Hardcode Audit, Safe SSOT Cleanup & Regression Verification Suite
 *
 * Verifies:
 * 1. CalculationExplanationModal no longer hardcodes fallback nominals (35k/143k, 32k/100k,
 *    100k/200k, 60k/100k, 1jt/1.5jt, 200k/250k, 97k/205k, or static Rp 32.000/Rp 100.000 formulas)
 *    and resolves values strictly from activeTemplate / estimationResult.
 * 2. Tab B dirty tracking (`extractGeneralCategorySignature`) includes `samsatAsalShowInForm`
 *    and `samsatTujuanShowInForm` alongside all other settings.
 * 3. `FORMULA_SECTION_DEFS` label alignment (A4 Pembulatan) without changing AST IDs.
 * 4. Expanded Phase 2F Variable Audit Inventory surfaces invoice/WA bank hardcodes,
 *    public SLAs, finance quarantine flags, messenger fallbacks, and Group 7 technical constants.
 * 5. Phase 2F architecture SSOT consolidation blueprint doc exists cleanly with OPDB untouched.
 */

import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { FORMULA_SECTION_DEFS } from "../src/domain/estimation/formulaBuilder";
import { buildVariableAuditInventory } from "../src/domain/estimation/variableAuditInventory";
import { extractGeneralCategorySignature } from "../src/app/components/estimation/workspaceCategoryDrafts";
import {
  DEFAULT_R2_ANNUAL_TEMPLATE,
  DEFAULT_R4_ANNUAL_TEMPLATE,
} from "../src/domain/estimation/defaultTemplates";

const ROOT = process.cwd();

test("1. CalculationExplanationModal eliminates hardcoded tariff fallbacks and static Denda SWDKLLJ strings", () => {
  const modalSrc = fs.readFileSync(
    path.join(ROOT, "src/app/components/estimation/CalculationExplanationModal.tsx"),
    "utf8"
  );

  // Must read dynamically from activeTemplate & getCompDefault rather than magic defaults
  assert.ok(!modalSrc.includes("activeTemplate?.swdklljPokok ?? (isR2 ? 35000 : 143000)"));
  assert.ok(!modalSrc.includes("activeTemplate?.dendaSwdklljPokok ?? (isR2 ? 32000 : 100000)"));
  assert.ok(!modalSrc.includes('getAmount("admin-stnk", isR2 ? 100000 : 200000)'));
  assert.ok(!modalSrc.includes('getAmount("admin-tnkb", isR2 ? 60000 : 100000)'));
  assert.ok(!modalSrc.includes('getAmount("tarik-berkas", isMutasiLuar ? 1500000 : 1000000)'));
  assert.ok(!modalSrc.includes('getAmount("mutasi-masuk-bpkb", isMutasiLuar ? 1500000 : 1000000)'));
  assert.ok(!modalSrc.includes('getAmount("biaya-proses", 1000000)'));
  assert.ok(!modalSrc.includes('getAmount("jasa", isR2 ? 200000 : 250000)'));
  assert.ok(!modalSrc.includes("Tarif Denda (Rp 32.000)"));
  assert.ok(!modalSrc.includes("Tarif Denda (Rp 100.000)"));
  assert.ok(!modalSrc.includes("Biaya tetap: Rp 32.000 (Denda Keterlambatan Flat)"));
  assert.ok(!modalSrc.includes("Biaya tetap: Rp 100.000 (Denda Keterlambatan Flat)"));
  assert.ok(modalSrc.includes("getCompDefault"));
  assert.ok(modalSrc.includes("dendaSwdklljRate.toLocaleString(\"id-ID\")"));
});

test("2. Tab B dirty-check signature tracks samsatAsalShowInForm & samsatTujuanShowInForm cleanly", () => {
  const makeSnap = (asal: boolean, tujuan: boolean) => ({
    Mobil: {
      koefDenda: "48",
      pembagiBulan: "12",
      kelipatanPembulatan: "1000",
      swdklljPokok: "143000",
      dendaSwdkllj: "100000",
      biayaCetakSkp: "100000",
      adminStnk: "0",
      adminTnkb: "0",
      opsenPkbNominal: "0",
      components: [],
      generalCostComponents: [],
      serviceFeeInputSettings: {
        samsatAsalShowInForm: asal,
        samsatTujuanShowInForm: tujuan,
        tarifJasaShowInForm: true,
        antarSajaShowInForm: true,
        jemputSajaShowInForm: true,
        antarJemputShowInForm: true,
        pkbBerlakuSdShowInForm: true,
        masaBerlakuStnkShowInForm: true,
      },
    },
    Motor: {
      koefDenda: "48",
      pembagiBulan: "12",
      kelipatanPembulatan: "1000",
      swdklljPokok: "35000",
      dendaSwdkllj: "32000",
      biayaCetakSkp: "50000",
      adminStnk: "0",
      adminTnkb: "0",
      opsenPkbNominal: "0",
      components: [],
      generalCostComponents: [],
      serviceFeeInputSettings: {
        samsatAsalShowInForm: asal,
        samsatTujuanShowInForm: tujuan,
        tarifJasaShowInForm: true,
        antarSajaShowInForm: true,
        jemputSajaShowInForm: true,
        antarJemputShowInForm: true,
        pkbBerlakuSdShowInForm: true,
        masaBerlakuStnkShowInForm: true,
      },
    },
    selectedComponents: {},
    selectedComponentsR2: {},
    mutasiPrices: {},
  });

  const sigBaseline = extractGeneralCategorySignature(makeSnap(true, true) as any, "B");
  const sigAsalHidden = extractGeneralCategorySignature(makeSnap(false, true) as any, "B");
  const sigTujuanHidden = extractGeneralCategorySignature(makeSnap(true, false) as any, "B");

  assert.notStrictEqual(sigBaseline, sigAsalHidden, "Toggling samsatAsalShowInForm must alter Category B dirty signature");
  assert.notStrictEqual(sigBaseline, sigTujuanHidden, "Toggling samsatTujuanShowInForm must alter Category B dirty signature");
});

test("3. FORMULA_SECTION_DEFS aligns rounding section label to A4 while keeping A3 section ID intact", () => {
  const roundingSec = FORMULA_SECTION_DEFS.find((s) => s.id === "A3");
  assert.ok(roundingSec);
  assert.strictEqual(roundingSec.label, "A4. Pembulatan Otomatis Hasil Estimasi");
});

test("4. Variable Audit Inventory exposes new Phase 2F findings & Group 7 technical constants", () => {
  const inventory = buildVariableAuditInventory({
    serviceName: "Perpanjangan 1 Tahun",
    templates: {
      Motor: DEFAULT_R2_ANNUAL_TEMPLATE,
      Mobil: DEFAULT_R4_ANNUAL_TEMPLATE,
    },
  });

  const requiredIds = [
    "hardcoded-invoice-company-bank",
    "hardcoded-public-sla-and-service-map",
    "hardcoded-finance-quarantine-and-fallbacks",
    "hardcoded-messenger-and-location-defaults",
    "hardcoded-conflicting-service-baselines",
    "tech-constants-group7-summary",
  ];
  for (const id of requiredIds) {
    assert.ok(
      inventory.some((item) => item.id === id),
      `Phase 2F audit entry '${id}' must be surfaced in Variable Audit UI`
    );
  }
});

test("5. Phase 2F SSOT consolidation blueprint document exists cleanly", () => {
  const docPath = path.join(ROOT, "docs/architecture/SUN89_PHASE_2F_HARDCODE_SSOT_CONSOLIDATION.md");
  assert.ok(fs.existsSync(docPath), "Phase 2F architecture blueprint document must exist");
  const docContent = fs.readFileSync(docPath, "utf8");
  assert.ok(docContent.includes("samsat_regional_tax_rules"));
  assert.ok(docContent.includes("system_settings"));
  assert.ok(docContent.includes("Kelompok 7"));
});
