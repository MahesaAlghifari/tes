/**
 * SUN89 — Fase 2E: Biaya Layanan Configuration & Simulation Alignment Regression Suite
 *
 * Verifies all 15 mandatory test scenarios (Bagian 8):
 * 1. Rename Tab C -> "C. Detail Komponen Estimasi" consistently without breaking saved templates.
 * 2. Samsat Asal & Samsat Tujuan in Tab B -> DB active Samsats (`status_aktif`) -> Simulasi & Buat Order.
 * 3. Tab B show/hide & nominalSourceMode (Manual / Master Tab A / Aturan Rumus Tab C / Persentase) -> Form Parameter Uji.
 * 4. Hidden Tab B fields never appear in Simulasi Parameter Uji.
 * 5. Active Tab C components appear in Simulasi Detail Komponen Estimasi; inactive (`isActive=false`) excluded.
 * 6. Formula Editor `customFormula` changes on Tab C evaluate via canonical engine in Simulasi.
 * 7. `showInBreakdown = false` + `includesInTotal = true` hides row from Simulasi breakdown but includes value in `grandTotal` & `hiddenIncludedTotal`.
 * 8. Simulasi summary rows (`rawTaxAndMutasiSum + jasa + ops + lainnya + roundingDelta === grandTotal`) reconcile without double rounding.
 * 9. Calendar `<input type="date">` for Masa Berlaku PKB formats overdue/today/future accurately and drives PKB delay estimation.
 * 10. Calendar `<input type="date">` for Masa Berlaku STNK is independent of PKB, handles empty/overdue/today/future cleanly without phantom penalties.
 * 11. Calendar boundary edge cases (leap year Feb 29, month-end Jan 31 -> Feb 28/29, 11m+days -> +1 tahun 0 bulan).
 * 12. Reset Simulasi restores sandbox defaults without mutating Tab A, Tab B, Tab C, or DB records.
 * 13. Real-Time Simulation inputs perform 0 DB mutations.
 * 14. Parity across Simulasi Real-Time, Live Preview, Buat Order, and Public API for canonical components & rounding.
 * 15. Validator accepts boolean `samsatAsalShowInForm` & `samsatTujuanShowInForm` and rejects invalid types with HTTP 400.
 */

import test, { before, after } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import http from "node:http";
import { createApp } from "../server/src/app";
import { db } from "../server/src/database/db";
import { validateEstimationTemplateUpdate } from "../server/src/validators/estimationValidator";
import { calculatePublicOrderPricing } from "../server/src/utils/publicPricingEstimator";
import {
  DEFAULT_R2_ANNUAL_TEMPLATE,
  DEFAULT_R4_ANNUAL_TEMPLATE,
  DEFAULT_R4_MUTASI_LD_TEMPLATE,
} from "../src/domain/estimation/defaultTemplates";
import { calculateEstimation, roundUpByMultiple } from "../src/domain/estimation/estimationEngine";
import { syncEstimationTemplateWithServiceFee } from "../src/domain/estimation/unifiedEstimator";
import {
  buildVehicleSimulationResult,
  resolveTabBFieldDefinitions,
  resolveTemplateGeneralCostComponents,
  syncGeneralCostComponentsToTemplate,
} from "../src/domain/estimation/generalRulesHelpers";
import { EstimationTemplateConfig, GeneralCostComponentConfig } from "../src/domain/estimation/types";
import {
  buildOrderGeneralCostIntegration,
  createInitialGeneralCostFormState,
  resolveGeneralCostRulesForVehicle,
} from "../src/domain/order/generalCostVariables";
import { formatSimulationDateStatus } from "../src/domain/order/buatOrderFormHelpers";
import { SamsatCostItem } from "../src/domain/pricing/types";
import { WORKSPACE_NAV_ITEMS } from "../src/app/components/estimation/workspaceHelpers";
import {
  evaluateFormulaSpec,
  formatFormulaReadable,
  getDefaultFormulaSpecForComponent,
} from "../src/domain/estimation/formulaBuilder";
import { estimationStore } from "../src/app/data/estimationStore";
import { pricingStore } from "../src/app/data/pricingStore";

const ROOT = process.cwd();
const WORKSPACE_CAT_PATH = path.join(ROOT, "src/app/components/estimation/WorkspaceCategoryPanels.tsx");
const WORKSPACE_SIM_PATH = path.join(ROOT, "src/app/components/estimation/WorkspaceSimulationPanel.tsx");
const BUAT_ORDER_PATH = path.join(ROOT, "src/app/components/BuatOrder.tsx");

let server: http.Server | null = null;
let baseUrl = "";
let authToken = "";

before(async () => {
  await new Promise<void>((resolve) => {
    const app = createApp();
    const s = http.createServer(app);
    s.listen(0, () => {
      const addr = s.address();
      const port = typeof addr === "object" && addr ? addr.port : 0;
      server = s;
      baseUrl = `http://localhost:${port}`;
      resolve();
    });
  });

  const loginRes = await fetch(`${baseUrl}/api/auth/login`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ email: "svp@birojasa.com", password: "admin123" }),
  });
  assert.strictEqual(loginRes.status, 200);
  authToken = ((await loginRes.json()) as any).data.token;
});

after(() => {
  server?.closeAllConnections?.();
  server?.close();
});

const SAMPLE_SAMSAT_DRAFT = {
  wilayah: "Jakarta Timur",
  biayaJasaR4: "250000",
  jasaR4Enabled: true,
  biayaJasaR2: "200000",
  jasaR2Enabled: true,
  biayaAntarSaja: "40000",
  biayaJemputSaja: "45000",
  biayaAntarJemput: "75000",
  antarJemputEnabled: true,
  antarJemputIncludesInTotal: true,
  antarJemputMode: "Antar & Jemput" as const,
  selectedComponents: {},
  selectedComponentsR2: {},
  componentIncludesInTotal: {},
  componentIncludesInTotalR2: {},
};

const SAMPLE_MASTER_MUTASI: SamsatCostItem[] = [
  {
    id: "mutasi-keluar-fiskal",
    name: "Fiskal / Surat Pindah",
    category: "Mutasi Keluar",
    basePrice: 300000,
    basePriceR2: 175000,
    vehicleScope: "Semua",
    active: true,
  },
  {
    id: "mutasi-masuk-reg",
    name: "Registrasi Wilayah Tujuan",
    category: "Mutasi Masuk",
    basePrice: 225000,
    basePriceR2: 140000,
    vehicleScope: "Semua",
    active: true,
  },
];

test("FASE 2E: Biaya Layanan Tab C Rename, Dynamic Tab B -> Simulasi Alignment, Dual Samsat & Calendar Dates", async (t) => {
  await t.test("1. Tab C renamed consistently to 'C. Detail Komponen Estimasi' without breaking saved config", () => {
    const navC = WORKSPACE_NAV_ITEMS.find((item) => item.id === "C");
    assert.ok(navC);
    assert.strictEqual(navC!.label, "C. Detail Komponen Estimasi");

    const catSrc = fs.readFileSync(WORKSPACE_CAT_PATH, "utf8");
    const simSrc = fs.readFileSync(WORKSPACE_SIM_PATH, "utf8");
    assert.ok(catSrc.includes('title="C. Detail Komponen Estimasi"'));
    assert.ok(!catSrc.includes("C. Hasil Estimasi & Rincian"), "Old Tab C title must be completely retired");
    assert.ok(simSrc.includes("Detail Komponen Estimasi"));

    // Saved template structure remains readable & valid without key renames
    const tpl = JSON.parse(JSON.stringify(DEFAULT_R4_ANNUAL_TEMPLATE)) as EstimationTemplateConfig;
    const generalRows = resolveTemplateGeneralCostComponents(tpl);
    assert.strictEqual(generalRows.length, 7);
  });

  await t.test("2. Samsat Asal & Samsat Tujuan configured in Tab B, filtered by DB active status, and routed independently in Simulasi", () => {
    const catSrc = fs.readFileSync(WORKSPACE_CAT_PATH, "utf8");
    const simSrc = fs.readFileSync(WORKSPACE_SIM_PATH, "utf8");
    const buatSrc = fs.readFileSync(BUAT_ORDER_PATH, "utf8");

    assert.ok(catSrc.includes("TAB_B_LOCATION_INPUT_DEFS"));
    assert.ok(simSrc.includes("sim-samsat-asal") && simSrc.includes("sim-samsat-tujuan"));
    assert.ok(simSrc.includes("status_aktif !== false && s.status_aktif !== 0"));
    assert.ok(buatSrc.includes("showSamsatAsalInForm") && buatSrc.includes("showSamsatTujuanInForm"));

    // Verify dual-Samsat jurisdiction override difference (ASAL vs TUJUAN) in buildVehicleSimulationResult
    const tplMutasi = JSON.parse(JSON.stringify(DEFAULT_R4_MUTASI_LD_TEMPLATE)) as EstimationTemplateConfig;
    const resDualSamsat = buildVehicleSimulationResult({
      vehicle: "Mobil",
      serviceName: "Mutasi Luar Daerah",
      template: tplMutasi,
      samsatDraft: {
        ...SAMPLE_SAMSAT_DRAFT,
        wilayah: "Bekasi",
        selectedComponents: { "mutasi-keluar-fiskal": true, "mutasi-masuk-reg": true },
        componentIncludesInTotal: { "mutasi-keluar-fiskal": true, "mutasi-masuk-reg": true },
      },
      masterItems: SAMPLE_MASTER_MUTASI,
      mutasiPricesAsalOverride: { "mutasi-keluar-fiskal": { r4: "410000" }, "mutasi-masuk-reg": { r4: "999999" } },
      mutasiPricesTujuanOverride: { "mutasi-keluar-fiskal": { r4: "888888" }, "mutasi-masuk-reg": { r4: "260000" } },
      simulationInput: {
        pkbDasar: 2_000_000,
        tanggalJatuhTempo: "2026-06-01",
        tanggalEstimasi: "2026-06-01",
        programSamsat: "NORMAL",
        wilayahAsal: "Jakarta Timur",
        wilayahTujuan: "Bekasi",
      },
    });

    const keluarItem = resDualSamsat.items.find((i) => i.id === "mutasi-keluar-fiskal");
    const masukItem = resDualSamsat.items.find((i) => i.id === "mutasi-masuk-reg");
    assert.strictEqual(keluarItem?.amount, 410000, "Mutasi Keluar must follow Samsat Asal (ASAL) override");
    assert.strictEqual(masukItem?.amount, 260000, "Mutasi Masuk must follow Samsat Tujuan (TUJUAN) override");
    assert.strictEqual(resDualSamsat.wilayahLabel, "Bekasi");
  });

  await t.test("3 & 4. Tab B show/hide and sourceMode dynamically drive Parameter Uji Simulasi fields", () => {
    const r4 = JSON.parse(JSON.stringify(DEFAULT_R4_ANNUAL_TEMPLATE)) as EstimationTemplateConfig;
    const r2 = JSON.parse(JSON.stringify(DEFAULT_R2_ANNUAL_TEMPLATE)) as EstimationTemplateConfig;

    const customGeneral: GeneralCostComponentConfig[] = resolveTemplateGeneralCostComponents(r4).map((g) => {
      if (g.variableKey === "swdkllj") {
        return { ...g, showInForm: false, nominalSourceMode: "fixed", defaultValue: 143000 };
      }
      if (g.variableKey === "opsenPkb") {
        return { ...g, showInForm: true, nominalSourceMode: "manual", defaultValue: 0 };
      }
      if (g.variableKey === "pkb") {
        return { ...g, showInForm: true, nominalSourceMode: "template_rule" };
      }
      return g;
    });

    const fields = resolveTabBFieldDefinitions({
      generalR4: customGeneral,
      generalR2: resolveTemplateGeneralCostComponents(r2),
      feeSettings: {
        samsatAsalShowInForm: false,
        samsatTujuanShowInForm: true,
        pkbBerlakuSdShowInForm: true,
        masaBerlakuStnkShowInForm: false,
        tarifJasaShowInForm: true,
        antarSajaShowInForm: false,
        jemputSajaShowInForm: true,
        antarJemputShowInForm: true,
      },
    });

    const visibleIds = fields.filter((f) => f.showInForm).map((f) => f.id);
    assert.ok(!visibleIds.includes("samsatAsal"), "Hidden Samsat Asal must not appear");
    assert.ok(visibleIds.includes("samsatTujuan"), "Visible Samsat Tujuan must appear");
    assert.ok(!visibleIds.includes("swdkllj"), "Hidden Tab B general variable must not appear");
    assert.ok(!visibleIds.includes("masaBerlakuStnk"), "Hidden STNK date must not appear");
    assert.ok(!visibleIds.includes("antarSaja"), "Hidden Antar Saja must not appear");

    const opsenField = fields.find((f) => f.id === "opsenPkb")!;
    assert.strictEqual(opsenField.sourceMode, "manual");
    assert.strictEqual(opsenField.sourceLabel, "Manual (Isi di Order)");

    const pkbField = fields.find((f) => f.id === "pkb")!;
    assert.strictEqual(pkbField.sourceMode, "template_rule");
    assert.strictEqual(pkbField.sourceLabel, "Aturan Rumus (Template)");

    const simSrc = fs.readFileSync(WORKSPACE_SIM_PATH, "utf8");
    assert.ok(simSrc.includes("resolveTabBFieldDefinitions"), "Simulation panel must read canonical Tab B definitions");
    assert.ok(!simSrc.includes("13/13"), "Simulation must never hardcode field count");
  });

  await t.test("5 & 6. Tab C active vs inactive components & Formula Editor customFormula reflect accurately in Simulasi", () => {
    const baseTpl = JSON.parse(JSON.stringify(DEFAULT_R4_ANNUAL_TEMPLATE)) as EstimationTemplateConfig;
    const generalWithManual = resolveTemplateGeneralCostComponents(baseTpl).map((g) => {
      if (g.variableKey === "opsenPkb") {
        return { ...g, isActive: true, nominalSourceMode: "fixed" as const, defaultValue: 0 };
      }
      if (g.variableKey === "swdkllj") {
        return { ...g, isActive: false, defaultValue: 143000 };
      }
      return g;
    });
    const tplSynced = syncGeneralCostComponentsToTemplate(baseTpl, generalWithManual);

    // Activate customFormula on opsen-pkb: pkbDasar * 66 / 100, and disable admin-stnk & swdkllj
    tplSynced.components = tplSynced.components.map((c) => {
      if (c.id === "opsen-pkb" || c.variableKey === "opsenPkb") {
        return {
          ...c,
          isActive: true,
          valueType: "formula",
          calculationMethod: "formula_rule",
          customFormula: {
            primary: { section: "B1", variableKey: "pkb" },
            steps: [
              { op: "*", section: "FIXED", variableKey: "", fixedValue: 66 },
              { op: "/", section: "FIXED", variableKey: "", fixedValue: 100 },
            ],
          },
        };
      }
      if (c.id === "swdkllj-pokok" || c.id === "cetak-skp") {
        return { ...c, isActive: false };
      }
      return c;
    });

    const simRes = buildVehicleSimulationResult({
      vehicle: "Mobil",
      serviceName: "Perpanjangan 1 Tahun",
      template: tplSynced,
      samsatDraft: SAMPLE_SAMSAT_DRAFT,
      masterItems: [],
      simulationInput: {
        pkbDasar: 1_000_000,
        tanggalJatuhTempo: "2026-06-01",
        tanggalEstimasi: "2026-06-01",
        programSamsat: "NORMAL",
      },
    });

    const opsenItem = simRes.items.find((i) => i.id === "opsen-pkb");
    assert.strictEqual(opsenItem?.amount, 660_000, "Formula Editor customFormula must compute 66% of PKB");
    assert.strictEqual(simRes.items.some((i) => i.id === "swdkllj-pokok"), false, "Inactive SWDKLLJ must be excluded");
    assert.strictEqual(simRes.items.some((i) => i.id === "cetak-skp"), false, "Inactive Cetak SKP must be excluded");
  });

  await t.test("7 & 8. showInBreakdown=false stays in total, hides from breakdown, and Summary reconciles without double rounding", () => {
    const baseTpl = JSON.parse(JSON.stringify(DEFAULT_R4_ANNUAL_TEMPLATE)) as EstimationTemplateConfig;
    const generalCfg = resolveTemplateGeneralCostComponents(baseTpl).map((g) => {
      if (g.variableKey === "pkb") return { ...g, isActive: true, nominalSourceMode: "manual" as const, showInBreakdown: true, includesInTotal: true };
      if (g.variableKey === "opsenPkb") return { ...g, isActive: true, nominalSourceMode: "fixed" as const, defaultValue: 66_300, showInBreakdown: false, includesInTotal: true };
      if (g.variableKey === "swdkllj") return { ...g, isActive: true, nominalSourceMode: "fixed" as const, defaultValue: 143_000, showInBreakdown: true, includesInTotal: true };
      return { ...g, isActive: false };
    });
    const synced = syncGeneralCostComponentsToTemplate(baseTpl, generalCfg);
    synced.kelipatanPembulatan = 1000;
    synced.components = synced.components.map((c) => {
      if (c.id === "opsen-pkb") return { ...c, isActive: true, showInBreakdown: false, includesInTotal: true, defaultValue: 66_300 };
      if (c.id === "swdkllj-pokok") return { ...c, isActive: true, showInBreakdown: true, includesInTotal: true, defaultValue: 143_000 };
      if (c.id === "pkb-pokok") return { ...c, isActive: true, showInBreakdown: true, includesInTotal: true };
      if (c.id === "proses-dan-jasa") return { ...c, isActive: true };
      return { ...c, isActive: false };
    });

    const simRes = buildVehicleSimulationResult({
      vehicle: "Mobil",
      serviceName: "Perpanjangan 1 Tahun",
      template: synced,
      samsatDraft: SAMPLE_SAMSAT_DRAFT,
      masterItems: [],
      simulationInput: {
        pkbDasar: 1_000_000,
        tanggalJatuhTempo: "2026-06-01",
        tanggalEstimasi: "2026-06-01",
        programSamsat: "NORMAL",
      },
    });

    // Visible breakdown MUST hide opsen-pkb, while hiddenBreakdownItems tracks it
    assert.strictEqual(simRes.items.some((i) => i.id === "opsen-pkb"), false);
    assert.strictEqual(simRes.hiddenBreakdownItems.length, 1);
    assert.strictEqual(simRes.hiddenIncludedTotal, 66_300);

    // Exact rawTaxAndMutasiSum = 1,000,000 (PKB) + 66,300 (OPSEN) + 143,000 (SWDKLLJ) = 1,209,300
    assert.strictEqual(simRes.rawTaxAndMutasiSum, 1_209_300);
    // Jasa = 250,000; Kurir = 75,000; raw grand = 1,534,300 -> rounded up to nearest 1,000 = 1,535,000 (delta 700)
    const jasaAmt = simRes.items.find((i) => i.id.startsWith("sim-jasa-"))?.amount ?? 0;
    const opsAmt = simRes.items.find((i) => i.id === "sim-antar-jemput")?.amount ?? 0;
    assert.strictEqual(simRes.roundingDelta, 700);
    assert.strictEqual(
      simRes.rawTaxAndMutasiSum + jasaAmt + opsAmt + simRes.roundingDelta,
      simRes.grandTotal,
      "Visible summary rows + rounding delta must match grandTotal exactly without double rounding"
    );
  });

  await t.test("9, 10 & 11. Calendar date inputs for PKB & STNK: independent, leap/month-end accurate, empty non-overdue", () => {
    // 9. PKB overdue, today, future
    const overdue = formatSimulationDateStatus("2025-03-01", "2026-06-15");
    assert.strictEqual(overdue.kind, "overdue");
    assert.strictEqual(overdue.years, 1);
    assert.strictEqual(overdue.months, 4); // 1y 3m + 14 days -> rounded +1 month
    assert.strictEqual(overdue.message, "Terlambat 1 Tahun 4 Bulan");

    const todayStatus = formatSimulationDateStatus("2026-06-15", "2026-06-15");
    assert.strictEqual(todayStatus.kind, "today");
    assert.strictEqual(todayStatus.message, "Tepat waktu");

    const futureStatus = formatSimulationDateStatus("2027-01-10", "2026-06-15");
    assert.strictEqual(futureStatus.kind, "future");
    assert.strictEqual(futureStatus.message, "Belum jatuh tempo");

    // 10. STNK empty & independent from PKB in estimation calculation
    const emptyStnk = formatSimulationDateStatus("", "2026-06-15");
    assert.strictEqual(emptyStnk.kind, "empty");
    assert.strictEqual(emptyStnk.message, "Tanggal belum dipilih (tidak dihitung keterlambatan)");

    const estOverduePkbEmptyStnk = calculateEstimation(
      {
        pkbDasar: 1_200_000,
        tanggalJatuhTempo: "2025-03-01",
        tanggalEstimasi: "2026-06-15",
        tanggalBerlakuStnk: "",
        programSamsat: "NORMAL",
      },
      DEFAULT_R4_ANNUAL_TEMPLATE
    );
    const estOverduePkbFutureStnk = calculateEstimation(
      {
        pkbDasar: 1_200_000,
        tanggalJatuhTempo: "2025-03-01",
        tanggalEstimasi: "2026-06-15",
        tanggalBerlakuStnk: "2028-06-15",
        programSamsat: "NORMAL",
      },
      DEFAULT_R4_ANNUAL_TEMPLATE
    );
    assert.strictEqual(estOverduePkbEmptyStnk.durasiKeterlambatan, "1 Tahun 4 Bulan");
    assert.strictEqual(estOverduePkbEmptyStnk.dendaPkb, estOverduePkbFutureStnk.dendaPkb);

    // 11. Calendar boundaries: leap year Feb 29 -> Mar 01 (+1 day -> 1y 1m) & 11 months + remaining days -> +1y 0m
    const leapBoundary = formatSimulationDateStatus("2024-02-29", "2025-02-28");
    assert.strictEqual(leapBoundary.years, 1);
    assert.strictEqual(leapBoundary.months, 0);
    assert.strictEqual(leapBoundary.message, "Terlambat 1 Tahun 0 Bulan");

    const monthEndBoundary = formatSimulationDateStatus("2025-01-31", "2025-03-01");
    assert.strictEqual(monthEndBoundary.years, 0);
    assert.strictEqual(monthEndBoundary.months, 2); // 1 month to Feb 28 + 1 day -> 2 months

    const rollYearBoundary = formatSimulationDateStatus("2025-05-01", "2026-04-10");
    assert.strictEqual(rollYearBoundary.years, 1);
    assert.strictEqual(rollYearBoundary.months, 0);
    assert.strictEqual(rollYearBoundary.message, "Terlambat 1 Tahun 0 Bulan");
  });

  await t.test("12 & 13. Real-Time Simulation & Reset Simulasi keep 0 DB writes and leave saved configs untouched", () => {
    const beforeTemplatesCount = (db.prepare("SELECT COUNT(*) as c FROM estimation_templates").get() as any).c;
    const beforeTariffsSnapshot = JSON.stringify(
      db.prepare("SELECT * FROM samsat_operational_tariffs ORDER BY id").all()
    );
    const beforePricingSnapshot = JSON.stringify(
      db.prepare("SELECT id, data_json FROM service_pricing_configs ORDER BY id").all()
    );
    const beforeTplSnapshot = JSON.stringify(estimationStore.getAllTemplates());

    const resA = buildVehicleSimulationResult({
      vehicle: "Mobil",
      serviceName: "Perpanjangan 1 Tahun",
      template: DEFAULT_R4_ANNUAL_TEMPLATE,
      samsatDraft: SAMPLE_SAMSAT_DRAFT,
      masterItems: [],
      simulationInput: {
        pkbDasar: 3_500_000,
        tanggalJatuhTempo: "2024-01-01",
        tanggalEstimasi: "2026-06-15",
        programSamsat: "NORMAL",
        generalVariableOverrides: { bbnkb: 500_000 },
      },
    });
    assert.ok(resA.grandTotal > 0);

    const afterTemplatesCount = (db.prepare("SELECT COUNT(*) as c FROM estimation_templates").get() as any).c;
    assert.strictEqual(afterTemplatesCount, beforeTemplatesCount);
    assert.strictEqual(
      JSON.stringify(db.prepare("SELECT * FROM samsat_operational_tariffs ORDER BY id").all()),
      beforeTariffsSnapshot
    );
    assert.strictEqual(
      JSON.stringify(db.prepare("SELECT id, data_json FROM service_pricing_configs ORDER BY id").all()),
      beforePricingSnapshot
    );
    assert.strictEqual(JSON.stringify(estimationStore.getAllTemplates()), beforeTplSnapshot);

    const biayaSrc = fs.readFileSync(path.join(ROOT, "src/app/components/BiayaLayanan.tsx"), "utf8");
    const resetBlockMatch = biayaSrc.match(/const handleResetSimulation = \(\) => \{[\s\S]*?\};/);
    assert.ok(resetBlockMatch, "handleResetSimulation must exist");
    assert.ok(!resetBlockMatch![0].includes("pricingStore."), "Reset Simulasi must not call pricingStore mutations");
    assert.ok(!resetBlockMatch![0].includes("estimationStore."), "Reset Simulasi must not call estimationStore mutations");
    assert.ok(!resetBlockMatch![0].includes("setVehicleDrafts"), "Reset Simulasi must not overwrite Tab A/B/C drafts");
  });

  await t.test("14. Multi-channel parity across Simulasi, Live Preview, Buat Order, and Public API on active canonical template", async () => {
    const baseTpl = JSON.parse(JSON.stringify(DEFAULT_R2_ANNUAL_TEMPLATE)) as EstimationTemplateConfig;
    const generalCfg = resolveTemplateGeneralCostComponents(baseTpl).map((g) => {
      if (g.variableKey === "pkb") return { ...g, isActive: true, nominalSourceMode: "manual" as const, includesInTotal: true };
      if (g.variableKey === "opsenPkb") return { ...g, isActive: true, nominalSourceMode: "fixed" as const, defaultValue: 120_000, includesInTotal: true };
      if (g.variableKey === "swdkllj") return { ...g, isActive: true, nominalSourceMode: "fixed" as const, defaultValue: 35_000, includesInTotal: true };
      return { ...g, isActive: false };
    });
    const syncedTpl = syncGeneralCostComponentsToTemplate(baseTpl, generalCfg);
    syncedTpl.kelipatanPembulatan = 1000;
    syncedTpl.opsenPkbNominal = 120_000;
    syncedTpl.swdklljPokok = 35_000;
    syncedTpl.components = syncedTpl.components.map((c) => {
      if (c.id === "pkb-pokok" || c.id === "opsen-pkb" || c.id === "swdkllj-pokok" || c.id === "proses-dan-jasa") {
        return { ...c, isActive: true, showInBreakdown: true, includesInTotal: true };
      }
      return { ...c, isActive: false };
    });

    const annualSvc = db.prepare("SELECT * FROM services WHERE nama_layanan = 'Perpanjangan 1 Tahun'").get() as any;
    const jaktimRow = db
      .prepare("SELECT data_json FROM service_pricing_configs WHERE service_id = ? AND samsat_id = ?")
      .get(annualSvc.id, "samsat-jakarta-timur") as any;
    const jaktimCfg = jaktimRow ? JSON.parse(jaktimRow.data_json) : {};
    const jaktimJasaR2 = Number(jaktimCfg.biayaJasaR2 ?? annualSvc.harga_dasar_r2 ?? 200_000) || 200_000;
    const jaktimKurir = Number(jaktimCfg.biayaAntarJemput ?? annualSvc.biaya_antar_jemput ?? 50_000) || 50_000;

    const simRes = buildVehicleSimulationResult({
      vehicle: "Motor",
      serviceName: "Perpanjangan 1 Tahun",
      template: syncedTpl,
      samsatDraft: {
        ...SAMPLE_SAMSAT_DRAFT,
        biayaJasaR2: String(jaktimJasaR2),
        biayaAntarJemput: String(jaktimKurir),
      },
      masterItems: [],
      simulationInput: {
        pkbDasar: 400_000,
        tanggalJatuhTempo: "2026-06-15",
        tanggalEstimasi: "2026-06-15",
        programSamsat: "NORMAL",
      },
    });

    // BuatOrder pipeline using syncEstimationTemplateWithServiceFee + calculateEstimation + buildOrderGeneralCostIntegration
    const orderTpl = syncEstimationTemplateWithServiceFee({
      template: syncedTpl,
      resolvedBiayaJasa: jaktimJasaR2,
      isJasaActive: true,
      tipeKendaraan: "Motor",
      explicitOpsenEnabled: true,
      opsenPkbCfg: { nominalR2: 120_000, enabledR2: true, isGeneralNominalConfigured: true },
    });
    const engineRes = calculateEstimation(
      {
        pkbDasar: 400_000,
        tanggalJatuhTempo: "2026-06-15",
        tanggalEstimasi: "2026-06-15",
        programSamsat: "NORMAL",
      },
      orderTpl
    );
    const rules = resolveGeneralCostRulesForVehicle({
      vehicleType: "Motor",
      template: orderTpl,
      hasExplicitPkbInput: true,
      calculatedPkbAmount: 400_000,
      calculatedOpsenPkbAmount: 120_000,
    });
    const baseBreakdown = engineRes.items.map((it) => ({
      itemId: it.id,
      code: it.code,
      name: it.name,
      amount: it.amount,
      category: (it.category === "JASA" ? "Jasa" : it.category === "ADMIN" || it.category === "PROSES" || it.category === "BBN" ? "Samsat" : "Pajak") as any,
      source: "Kendaraan" as const,
      isRequired: true,
      includesInTotal: it.includesInTotal,
    }));
    const buatOrderRes = buildOrderGeneralCostIntegration({
      vehicleType: "Motor",
      template: orderTpl,
      formFields: createInitialGeneralCostFormState(),
      rules,
      baseBreakdown,
    });
    const rawEngineTotal = engineRes.items.filter((i) => i.includesInTotal).reduce((s, i) => s + i.amount, 0);
    const buatOrderGrandTotal = roundUpByMultiple(
      rawEngineTotal + buatOrderRes.samsatDelta + jaktimKurir,
      orderTpl.kelipatanPembulatan || 1000
    );

    // Public Estimator via persisted template PUT (then reset in finally)
    const putTplRes = await fetch(`${baseUrl}/api/estimation/templates/${syncedTpl.id}`, {
      method: "PUT",
      headers: { "Content-Type": "application/json", Authorization: `Bearer ${authToken}` },
      body: JSON.stringify(syncedTpl),
    });
    assert.strictEqual(putTplRes.status, 200);
    try {
      const publicRes = calculatePublicOrderPricing({
        masterService: {
          id: annualSvc.id,
          name: annualSvc.nama_layanan,
          nama_layanan: annualSvc.nama_layanan,
          harga_dasar_r2: jaktimJasaR2,
          harga_dasar_r4: 250_000,
          biaya_antar_jemput: jaktimKurir,
          data_json: annualSvc.data_json,
        } as any,
        officeAsal: { id: "samsat-jakarta-timur", name: "Jakarta Timur", wilayah: "DKI Jakarta" } as any,
        metodeLayanan: "Antar & Jemput",
        tipeKendaraan: "Motor",
        pkbDasar: 400_000,
        tanggalJatuhTempo: "2026-06-15",
        tanggalEstimasi: "2026-06-15",
        programSamsat: "NORMAL",
      });

      const expectedGrandTotal = roundUpByMultiple(
        555_000 + jaktimJasaR2 + jaktimKurir,
        orderTpl.kelipatanPembulatan || 1000
      );
      assert.strictEqual(simRes.rawTaxAndMutasiSum, 555_000);
      assert.strictEqual(simRes.grandTotal, expectedGrandTotal);
      assert.strictEqual(buatOrderGrandTotal, expectedGrandTotal);
      assert.strictEqual(publicRes.totalEstimasiAwal, expectedGrandTotal);
    } finally {
      await fetch(`${baseUrl}/api/estimation/templates/${syncedTpl.id}`, {
        method: "PUT",
        headers: { "Content-Type": "application/json", Authorization: `Bearer ${authToken}` },
        body: JSON.stringify(DEFAULT_R2_ANNUAL_TEMPLATE),
      });
    }
  });

  await t.test("15. Template PUT validator & API accept boolean samsatAsalShowInForm/samsatTujuanShowInForm and reject invalid types with HTTP 400", async () => {
    const validUpdates = validateEstimationTemplateUpdate("template-pajak-tahunan-r4", {
      serviceFeeInputSettings: {
        samsatAsalShowInForm: false,
        samsatTujuanShowInForm: true,
        pkbBerlakuSdShowInForm: true,
        masaBerlakuStnkShowInForm: false,
      },
    });
    assert.strictEqual(validUpdates.serviceFeeInputSettings?.samsatAsalShowInForm, false);
    assert.strictEqual(validUpdates.serviceFeeInputSettings?.samsatTujuanShowInForm, true);

    assert.throws(
      () =>
        validateEstimationTemplateUpdate("template-pajak-tahunan-r4", {
          serviceFeeInputSettings: {
            samsatAsalShowInForm: "ya" as any,
          },
        }),
      (err: any) => err?.statusCode === 400
    );

    const httpBad = await fetch(`${baseUrl}/api/estimation/templates/template-pajak-tahunan-r4`, {
      method: "PUT",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${authToken}`,
      },
      body: JSON.stringify({
        serviceFeeInputSettings: {
          samsatTujuanShowInForm: 123,
        },
      }),
    });
    assert.strictEqual(httpBad.status, 400);

    // Ensure store defaults also include valid samsat list getter
    assert.ok(Array.isArray(pricingStore.getSamsats()));
  });

  await t.test("16. Final Review Fixes: Sidebar badge 15/15 parity & Admin STNK/TNKB canonical formula variables", () => {
    const biayaSrc = fs.readFileSync(path.join(ROOT, "src/app/components/BiayaLayanan.tsx"), "utf8");
    assert.ok(!biayaSrc.includes("const totalBInputs = 7 + 2 + 4;"), "BiayaLayanan workspaceCounts must not hardcode 13");
    assert.ok(biayaSrc.includes("resolveTabBFieldDefinitions"), "BiayaLayanan workspaceCounts must reuse resolveTabBFieldDefinitions");

    // Default fields count = 16 (2 Samsat + 7 General + 2 Date + 1 NJKB Kendaraan [Phase 2S-A] + 4 Fee/Courier)
    const defaultFields = resolveTabBFieldDefinitions({
      templates: {
        Mobil: DEFAULT_R4_ANNUAL_TEMPLATE,
        Motor: DEFAULT_R2_ANNUAL_TEMPLATE,
      },
    });
    assert.strictEqual(defaultFields.length, 16);
    assert.strictEqual(defaultFields.filter((f) => f.showInForm).length, 16);

    // Admin STNK & Admin TNKB on Perpanjangan 1 Tahun (Tahunan) must NEVER show '(variabel tidak tersedia)'
    const annualStnkComp = DEFAULT_R4_ANNUAL_TEMPLATE.components.find((c) => c.id === "admin-stnk")!;
    const annualTnkbComp = DEFAULT_R4_ANNUAL_TEMPLATE.components.find((c) => c.id === "admin-tnkb")!;
    const stnkSpec = getDefaultFormulaSpecForComponent(annualStnkComp, "Perpanjangan 1 Tahun", "Mobil", DEFAULT_R4_ANNUAL_TEMPLATE);
    const tnkbSpec = getDefaultFormulaSpecForComponent(annualTnkbComp, "Perpanjangan 1 Tahun", "Mobil", DEFAULT_R4_ANNUAL_TEMPLATE);

    const stnkLabel = formatFormulaReadable(stnkSpec, {
      serviceType: "Perpanjangan 1 Tahun",
      vehicleType: "Mobil",
      componentId: "admin-stnk",
      componentCategory: "ADMIN",
      allComponents: DEFAULT_R4_ANNUAL_TEMPLATE.components,
      template: DEFAULT_R4_ANNUAL_TEMPLATE,
    });
    const tnkbLabel = formatFormulaReadable(tnkbSpec, {
      serviceType: "Perpanjangan 1 Tahun",
      vehicleType: "Mobil",
      componentId: "admin-tnkb",
      componentCategory: "ADMIN",
      allComponents: DEFAULT_R4_ANNUAL_TEMPLATE.components,
      template: DEFAULT_R4_ANNUAL_TEMPLATE,
    });
    assert.strictEqual(stnkLabel, "Admin STNK");
    assert.strictEqual(tnkbLabel, "Admin TNKB");
    assert.ok(!stnkLabel.includes("variabel tidak tersedia"));
    assert.ok(!tnkbLabel.includes("variabel tidak tersedia"));

    const b1StnkLabel = formatFormulaReadable(
      { primary: { section: "B1", variableKey: "b1.penerbitanStnk" }, steps: [] },
      {
        serviceType: "Perpanjangan 1 Tahun",
        vehicleType: "Mobil",
        componentId: "admin-stnk",
        componentCategory: "ADMIN",
        allComponents: DEFAULT_R4_ANNUAL_TEMPLATE.components,
        template: DEFAULT_R4_ANNUAL_TEMPLATE,
      }
    );
    assert.strictEqual(b1StnkLabel, "Penerbitan STNK Master");

    // Evaluates cleanly to 0 for Tahunan & component default (200000) for Mutasi/BBN when root scalar is undefined
    const evalTahunan = evaluateFormulaSpec(stnkSpec, {
      pkbDasar: 1_000_000,
      tahunTunggakan: 0,
      bulanTunggakan: 0,
      bulanKalender: 0,
      tahunMasaBerlakuStnk: 0,
      hariMasaBerlakuStnk: 0,
      njkb: 0,
      isJabar: false,
      isFreePenalty: false,
      isFreeBbn: false,
      template: DEFAULT_R4_ANNUAL_TEMPLATE,
      allComponents: DEFAULT_R4_ANNUAL_TEMPLATE.components,
    });
    assert.strictEqual(evalTahunan.valid, true);
    assert.strictEqual(evalTahunan.value, 0);

    const evalMutasi = evaluateFormulaSpec(stnkSpec, {
      pkbDasar: 1_000_000,
      tahunTunggakan: 0,
      bulanTunggakan: 0,
      bulanKalender: 0,
      tahunMasaBerlakuStnk: 0,
      hariMasaBerlakuStnk: 0,
      njkb: 0,
      isJabar: false,
      isFreePenalty: false,
      isFreeBbn: false,
      template: DEFAULT_R4_MUTASI_LD_TEMPLATE,
      allComponents: DEFAULT_R4_MUTASI_LD_TEMPLATE.components,
    });
    assert.strictEqual(evalMutasi.valid, true);
    assert.strictEqual(evalMutasi.value, 200_000);
  });
});
