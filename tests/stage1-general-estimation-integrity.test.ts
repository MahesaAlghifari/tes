/**
 * TAHAP 1 — DATA & LOGIC INTEGRITY REGRESSION SUITE
 * Covers all 24 mandatory verification points:
 * - General Components (1–6)
 * - Calculation Integrity (7–12)
 * - Messenger & Downstream (13–16)
 * - BBN/Mutasi & Simulation (17–21)
 * - Legacy Compatibility (22–24)
 */

import test, { before, after } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import http from "node:http";

import { createApp } from "../server/src/app";
import { estimationService } from "../server/src/services/estimationService";
import { orderService } from "../server/src/services/orderService";
import { dbPricingRepository } from "../server/src/repositories/dbPricingRepository";
import { estimationStore } from "../src/app/data/estimationStore";
import { pricingStore } from "../src/app/data/pricingStore";
import { pricingRepository, IPricingDataProvider } from "../src/data/repositories/pricingRepository";
import { buildTemplateFromVehicleDraft, executeGeneralRulesSave } from "../src/app/components/BiayaLayanan";
import {
  DEFAULT_R2_ANNUAL_TEMPLATE,
  DEFAULT_R4_ANNUAL_TEMPLATE,
  DEFAULT_R4_BBN_TEMPLATE,
  DEFAULT_R2_MUTASI_AS_TEMPLATE,
  DEFAULT_R4_MUTASI_AS_TEMPLATE,
} from "../src/domain/estimation/defaultTemplates";
import {
  calculateEstimation,
  resolveNumericTemplateParam,
  resolvePositiveDivisorParam,
} from "../src/domain/estimation/estimationEngine";
import {
  buildVehicleSimulationResult,
  resolveTemplateComponentGeneralVariableKey,
  resolveTemplateGeneralCostComponents,
  syncGeneralCostComponentsToTemplate,
} from "../src/domain/estimation/generalRulesHelpers";
import { EstimationTemplateConfig, GeneralCostComponentConfig } from "../src/domain/estimation/types";
import {
  applyManualGeneralCostEdit,
  buildOrderGeneralCostIntegration,
  computeOrderStage8FinalTotal,
  createInitialGeneralCostFormState,
  resolveGeneralCostRulesForVehicle,
  resolveOrderHistoryRealizedBreakdown,
  resolveStep2PkbGroupLines,
  resolveStep2SwdklljGroupLines,
} from "../src/domain/order/generalCostVariables";
import {
  buildMergedSamsatComponentsForTask,
  calculateComponentSyncUpdates,
} from "../src/app/data/messengerTaskAdapter";
import {
  hydrateStage56CostFields,
  resolveStage5ScalarTaxLookup,
} from "../src/domain/order/stageCostProjection";
import { resolveInvoiceA5LineItems } from "../src/app/components/InvoiceA5Dialog";
import { calculatePublicOrderPricing } from "../server/src/utils/publicPricingEstimator";

const ROOT = process.cwd();
const BIAYA_SRC = fs.readFileSync(path.join(ROOT, "src/app/components/BiayaLayanan.tsx"), "utf8");
const CAT_PANELS_SRC = fs.readFileSync(
  path.join(ROOT, "src/app/components/estimation/WorkspaceCategoryPanels.tsx"),
  "utf8"
);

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

  const res = await fetch(`${baseUrl}/api/auth/login`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ email: "svp@birojasa.com", password: "admin123" }),
  });
  assert.strictEqual(res.status, 200);
  authToken = ((await res.json()) as any).data.token;
});

after(() => {
  server?.closeAllConnections?.();
  server?.close();
});

  // ─── General Components (1–6) ───────────────────────────────────────────────

test("1-2. Single source: Tab 1B general edit syncs into generalCostComponents without overwrite & R2/R4 independent", async () => {
    // Source-level contract checks:
    // - handleUpdateComponentAmount updates generalCostComponents via resolveTemplateComponentGeneralVariableKey
    assert.match(BIAYA_SRC, /handleUpdateComponentAmount[\s\S]*resolveTemplateComponentGeneralVariableKey/);
    assert.match(BIAYA_SRC, /handleUpdateComponentAmount[\s\S]*target\.generalCostComponents\s*=/);
    // - Unified Workspace V9 panels isolate 7 General components in B1 without duplicating them in C1-C6
    assert.match(CAT_PANELS_SRC, /data-general-var-row=\{varKey\}/);
    assert.match(CAT_PANELS_SRC, /WorkspaceCategoryCPanel/);

    // buildTemplateFromVehicleDraft preserves Tab 2 overrides & prevents stale component overwrite
    const { template: builtPreview, error: previewErr } = buildTemplateFromVehicleDraft(DEFAULT_R4_ANNUAL_TEMPLATE, {
      koefDenda: "48",
      pembagiBulan: "12",
      kelipatanPembulatan: "1000",
      swdklljPokok: "151000",
      opsenPkbNominal: "118000",
      njkbMutasiMasuk: "0",
      njkbMutasiKeluar: "0",
      dendaSwdkllj: "100000",
      biayaCetakSkp: "100000",
      adminStnk: "0",
      adminTnkb: "0",
      components: DEFAULT_R4_ANNUAL_TEMPLATE.components.map((c) => ({ ...c })),
      generalCostComponents: resolveTemplateGeneralCostComponents(DEFAULT_R4_ANNUAL_TEMPLATE).map((g) =>
        g.variableKey === "opsenPkb"
          ? { ...g, isActive: true, nominalSourceMode: "fixed" as const, defaultValue: 118_000, includesInTotal: true }
          : g.variableKey === "swdkllj"
            ? { ...g, isActive: true, nominalSourceMode: "fixed" as const, defaultValue: 151_000, includesInTotal: true }
            : g
      ),
      savedIncludesInTotal: {},
    });
    assert.strictEqual(previewErr, undefined);
    assert.strictEqual(builtPreview?.opsenPkbNominal, 118_000);
    assert.strictEqual(builtPreview?.swdklljPokok, 151_000);

    const prevToken = process.env.AUTH_TOKEN;
    process.env.AUTH_TOKEN = authToken;
    estimationStore.setBaseUrl(`${baseUrl}/api`);
    estimationStore.resetLocalToCanonicalDefaultsForTest();

    try {
      await estimationStore.initFromBackend({ force: true });
      const origR4 = estimationStore.getTemplate("template-pajak-tahunan-r4");
      const origR2 = estimationStore.getTemplate("template-pajak-tahunan-r2");

      // Edit R4 general nominal independently via generalCostComponents without touching R2
      const updatedGeneralR4 = resolveTemplateGeneralCostComponents(origR4).map((g) =>
        g.variableKey === "opsenPkb"
          ? { ...g, isActive: true, nominalSourceMode: "fixed" as const, defaultValue: 118_000, includesInTotal: true }
          : g.variableKey === "swdkllj"
            ? { ...g, isActive: true, nominalSourceMode: "fixed" as const, defaultValue: 151_000, includesInTotal: true }
            : g
      );
      const updatedGeneralR2 = resolveTemplateGeneralCostComponents(origR2).map((g) =>
        g.variableKey === "opsenPkb"
          ? { ...g, isActive: true, nominalSourceMode: "fixed" as const, defaultValue: 49_000, includesInTotal: true }
          : g
      );

      const saveRes = await executeGeneralRulesSave({
        currentLayanan: "Perpanjangan 1 Tahun",
        mobilBaseTemplate: origR4,
        motorBaseTemplate: origR2,
        mobilDraft: {
          koefDenda: "48",
          pembagiBulan: "12",
          kelipatanPembulatan: "1000",
          swdklljPokok: "151000",
          opsenPkbNominal: "118000",
          njkbMutasiMasuk: "0",
          njkbMutasiKeluar: "0",
          dendaSwdkllj: "100000",
          biayaCetakSkp: "100000",
          adminStnk: "0",
          adminTnkb: "0",
          components: origR4.components.map((c) => ({ ...c })),
          generalCostComponents: updatedGeneralR4,
          savedIncludesInTotal: {},
        },
        motorDraft: {
          koefDenda: "48",
          pembagiBulan: "12",
          kelipatanPembulatan: "1000",
          swdklljPokok: String(origR2.swdklljPokok),
          opsenPkbNominal: "49000",
          njkbMutasiMasuk: "0",
          njkbMutasiKeluar: "0",
          dendaSwdkllj: String(origR2.dendaSwdklljPokok),
          biayaCetakSkp: String(origR2.biayaCetakSkp),
          adminStnk: "0",
          adminTnkb: "0",
          components: origR2.components.map((c) => ({ ...c })),
          generalCostComponents: updatedGeneralR2,
          savedIncludesInTotal: {},
        },
        selectedComponents: {},
        deps: {
          updateTemplateAsync: (tpl) => estimationStore.updateTemplateAsync(tpl),
          applyConfigToAllSamsats: async () => ({ updatedCount: 0 }),
        },
      });
      assert.strictEqual(saveRes.success, true, saveRes.errorMessage);

      // Simulate full reload from DB
      estimationStore.resetLocalToCanonicalDefaultsForTest();
      await estimationStore.initFromBackend({ force: true });
      const reloadedR4 = estimationStore.getTemplate("template-pajak-tahunan-r4");
      const reloadedR2 = estimationStore.getTemplate("template-pajak-tahunan-r2");

      assert.strictEqual(reloadedR4.opsenPkbNominal, 118_000);
      assert.strictEqual(reloadedR4.swdklljPokok, 151_000);
      assert.strictEqual(reloadedR2.opsenPkbNominal, 49_000);
      assert.strictEqual(reloadedR2.swdklljPokok, DEFAULT_R2_ANNUAL_TEMPLATE.swdklljPokok, "R4 change must not affect R2");
    } finally {
      estimationService.resetTemplate("template-pajak-tahunan-r4");
      estimationService.resetTemplate("template-pajak-tahunan-r2");
      process.env.AUTH_TOKEN = prevToken;
    }
});

test("3-5. Toggle isActive preserves includesInTotal (OFF->ON stays excluded) & maps both pkb-baru and pajak-baru", () => {
    // Source contract: handleToggleComponentActive & handleToggleGeneralOpsen do NOT assign includesInTotal: nextActive/nextEnabled
    const toggleFnMatch = BIAYA_SRC.match(/const handleToggleComponentActive = [\s\S]*?const handleToggleGeneralOpsen =/);
    assert.ok(toggleFnMatch, "handleToggleComponentActive must exist");
    assert.doesNotMatch(toggleFnMatch[0], /includesInTotal:\s*nextActive/);

    const opsenToggleMatch = BIAYA_SRC.match(/const handleToggleGeneralOpsen = [\s\S]*?const handleUpdateGeneralComponent =/);
    assert.ok(opsenToggleMatch, "handleToggleGeneralOpsen must exist");
    assert.doesNotMatch(opsenToggleMatch[0], /includesInTotal:\s*nextEnabled/);

    // Canonical mapper tests
    assert.strictEqual(resolveTemplateComponentGeneralVariableKey({ id: "pajak-baru", ruleId: "PAJAK_BARU" }), "pkb");
    assert.strictEqual(resolveTemplateComponentGeneralVariableKey({ id: "pkb-baru", ruleId: "PKB_BARU_BBN_MUTASI" }), "pkb");
    assert.strictEqual(resolveTemplateComponentGeneralVariableKey({ id: "pkb-tertunggak", ruleId: "PKB_TERTUNGGAK" }), undefined);
    assert.strictEqual(resolveTemplateComponentGeneralVariableKey({ id: "swdkllj-masuk" }), "swdkllj");
    assert.strictEqual(resolveTemplateComponentGeneralVariableKey({ id: "opsen-pkb" }), "opsenPkb");

    // Roundtrip OFF -> ON with includesInTotal=false via syncGeneralCostComponentsToTemplate
    const offList = resolveTemplateGeneralCostComponents(DEFAULT_R4_BBN_TEMPLATE).map((g) =>
      g.variableKey === "penerbitanTnkb"
        ? { ...g, isActive: false, includesInTotal: false }
        : g.variableKey === "pkb"
          ? { ...g, isActive: false, includesInTotal: false }
          : g
    );
    const tplOff = syncGeneralCostComponentsToTemplate(DEFAULT_R4_BBN_TEMPLATE, offList);
    assert.strictEqual(tplOff.components.find((c) => c.id === "admin-tnkb")?.includesInTotal, false);
    assert.strictEqual(tplOff.components.find((c) => c.id === "pkb-baru")?.includesInTotal, false);

    const backOnList = resolveTemplateGeneralCostComponents(tplOff).map((g) =>
      g.variableKey === "penerbitanTnkb" || g.variableKey === "pkb"
        ? { ...g, isActive: true }
        : g
    );
    const tplBackOn = syncGeneralCostComponentsToTemplate(tplOff, backOnList);
    assert.strictEqual(tplBackOn.components.find((c) => c.id === "admin-tnkb")?.isActive, true);
    assert.strictEqual(tplBackOn.components.find((c) => c.id === "admin-tnkb")?.includesInTotal, false);
    assert.strictEqual(tplBackOn.components.find((c) => c.id === "pkb-baru")?.isActive, true);
    assert.strictEqual(tplBackOn.components.find((c) => c.id === "pkb-baru")?.includesInTotal, false);
});

test("6. Saving OPSEN PKB in pricingStore does NOT overwrite or mutate SWDKLLJ", async () => {
    const prevProvider = (pricingRepository as any).provider;
    const savedPayloads: any[] = [];
    const samsatCfg: any = {
      id: "perpanjangan-1-tahun:samsat-jakarta-timur",
      serviceId: "perpanjangan-1-tahun",
      serviceName: "Perpanjangan 1 Tahun",
      samsatId: "samsat-jakarta-timur",
      wilayah: "Jakarta Timur",
      biayaJasa: 250_000,
      biayaJasaR4: 250_000,
      biayaJasaR2: 150_000,
      jasaR4Enabled: true,
      jasaR2Enabled: true,
      biayaAntarJemput: 50_000,
      antarJemputEnabled: true,
      swdkllj: { nominal: 143_000, enabled: true },
      opsenPkb: { nominal: 0, enabled: false },
      components: [],
      active: true,
    };

    const mockProvider: IPricingDataProvider = {
      getSamsatItems: () => [],
      getSamsatItemById: () => undefined,
      updateSamsatItem: () => true,
      addSamsatItem: () => {
        throw new Error("Unused");
      },
      getServiceConfigs: () => [samsatCfg],
      updateServicePricing: async (_id: string, cfg: any) => {
        savedPayloads.push(JSON.parse(JSON.stringify(cfg)));
        return cfg;
      },
      subscribe: () => () => {},
      hasSynced: () => true,
    };

    pricingRepository.setProvider(mockProvider);
    pricingStore.syncFromRepository({ skipOperationalFetch: true });

    try {
      await pricingStore.updateBiayaLayananRow(samsatCfg.id, {
        layanan: "Perpanjangan 1 Tahun",
        wilayah: "Jakarta Timur",
        biayaJasaR4: 260_000,
        opsenPkb: { nominal: 90_000, enabled: true, isGeneralNominalConfigured: true },
      });
      assert.strictEqual(savedPayloads.length, 1);
      assert.deepStrictEqual(savedPayloads[0].opsenPkb, {
        nominal: 90_000,
        enabled: true,
        isGeneralNominalConfigured: true,
      });
      assert.deepStrictEqual(
        savedPayloads[0].swdkllj,
        { nominal: 143_000, enabled: true },
        "SWDKLLJ must remain untouched when opsenPkb is saved"
      );

      // Now update via applyConfigToAllSamsats with opsenPkb=0/false
      await pricingStore.applyConfigToAllSamsats(
        "Perpanjangan 1 Tahun",
        {
          biayaJasaLengkap: 0,
          jasaLengkapEnabled: true,
          biayaJasaNembak: 0,
          jasaNembakEnabled: false,
          biayaAntarJemput: 0,
          antarJemputEnabled: true,
          opsenPkb: { nominal: 0, nominalR2: 0, enabled: false, enabledR2: false, isGeneralNominalConfigured: true },
          components: {},
        },
        {
          applyBiayaLayanan: false,
          applyBiayaTambahan: false,
          applyKomponenSamsat: true,
          applyBiayaLainnya: false,
        },
        "PRESERVE_EXISTING_CUSTOM"
      );

      const currentAfter = pricingStore.getServiceFeeConfig("Perpanjangan 1 Tahun", "samsat-jakarta-timur");
      assert.deepStrictEqual(currentAfter?.swdkllj, { nominal: 143_000, enabled: true });
      assert.strictEqual(currentAfter?.opsenPkb?.enabled, false);
      assert.strictEqual(currentAfter?.opsenPkb?.nominal, 0);
    } finally {
      pricingRepository.setProvider(prevProvider);
      pricingStore.syncFromRepository({ skipOperationalFetch: true });
    }
});

  // ─── Calculation Integrity (7–12) ───────────────────────────────────────────

test("7-9. estimationEngine excludes includesInTotal=false & isActive=false from category subtotals & totalEstimasi while keeping breakdown transparency", () => {
    const genList: GeneralCostComponentConfig[] = [
      { variableKey: "bbnkb", isActive: false, nominalSourceMode: "manual", defaultValue: 0, ratePercentage: 0, includesInTotal: true },
      { variableKey: "opsenBbnkb", isActive: false, nominalSourceMode: "manual", defaultValue: 0, ratePercentage: 0, includesInTotal: true },
      { variableKey: "pkb", isActive: true, nominalSourceMode: "template_rule", defaultValue: 0, ratePercentage: 0, includesInTotal: true },
      { variableKey: "opsenPkb", isActive: false, nominalSourceMode: "fixed", defaultValue: 75_000, ratePercentage: 0, includesInTotal: true },
      { variableKey: "swdkllj", isActive: true, nominalSourceMode: "fixed", defaultValue: 143_000, ratePercentage: 0, includesInTotal: false },
      { variableKey: "penerbitanStnk", isActive: true, nominalSourceMode: "fixed", defaultValue: 200_000, ratePercentage: 0, includesInTotal: true },
      { variableKey: "penerbitanTnkb", isActive: true, nominalSourceMode: "fixed", defaultValue: 100_000, ratePercentage: 0, includesInTotal: false },
    ];
    const tpl = syncGeneralCostComponentsToTemplate(
      { ...DEFAULT_R4_BBN_TEMPLATE, opsenPkbNominal: 75_000, biayaJasa: 500_000 },
      genList
    );

    const res = calculateEstimation(
      {
        pkbDasar: 1_000_000,
        tanggalJatuhTempo: "2026-11-29",
        tanggalEstimasi: "2026-11-29",
        programSamsat: "NORMAL",
        freeBbn: true,
        wilayahAsal: "DKI Jakarta",
        wilayahTujuan: "DKI Jakarta",
      },
      tpl
    );

    // Inactive OPSEN PKB must not appear even though opsenPkbNominal=75000 on template
    assert.strictEqual(res.items.some((i) => i.id === "opsen-pkb"), false);

    // Active but excluded SWDKLLJ & Admin TNKB remain visible in items[]
    const swdItem = res.items.find((i) => i.id === "swdkllj-baru");
    const tnkbItem = res.items.find((i) => i.id === "admin-tnkb");
    assert.ok(swdItem && swdItem.amount === 143_000 && swdItem.includesInTotal === false);
    assert.ok(tnkbItem && tnkbItem.amount === 100_000 && tnkbItem.includesInTotal === false);

    // Subtotals exclude includesInTotal=false!
    assert.strictEqual(res.totalSwdkllj, 0, "totalSwdkllj must exclude SWDKLLJ when includesInTotal=false");
    assert.strictEqual(res.totalPkb, 1_000_000);
    // ADMIN (STNK 200k) + PROSES (1000k) + JASA (500k) = 1.700k (TNKB 100k excluded!)
    assert.strictEqual(res.totalAdminDanJasa, 1_700_000);
    assert.strictEqual(res.totalEstimasi, 2_700_000);
});

test("10-12. buildOrderGeneralCostIntegration & Step 2 lines prevent double-subtraction, double-counting & keep biayaSamsat/total consistent", () => {
    const tpl: EstimationTemplateConfig = syncGeneralCostComponentsToTemplate(
      { ...DEFAULT_R4_ANNUAL_TEMPLATE, opsenPkbNominal: 90_000, biayaJasa: 250_000 },
      [
        { variableKey: "bbnkb", isActive: false, nominalSourceMode: "manual", defaultValue: 0, ratePercentage: 0, includesInTotal: true },
        { variableKey: "opsenBbnkb", isActive: false, nominalSourceMode: "manual", defaultValue: 0, ratePercentage: 0, includesInTotal: true },
        { variableKey: "pkb", isActive: true, nominalSourceMode: "template_rule", defaultValue: 0, ratePercentage: 0, includesInTotal: true },
        { variableKey: "opsenPkb", isActive: true, nominalSourceMode: "fixed", defaultValue: 90_000, ratePercentage: 0, includesInTotal: false },
        { variableKey: "swdkllj", isActive: true, nominalSourceMode: "fixed", defaultValue: 143_000, ratePercentage: 0, includesInTotal: true },
        { variableKey: "penerbitanStnk", isActive: false, nominalSourceMode: "manual", defaultValue: 0, ratePercentage: 0, includesInTotal: true },
        { variableKey: "penerbitanTnkb", isActive: false, nominalSourceMode: "manual", defaultValue: 0, ratePercentage: 0, includesInTotal: true },
      ]
    );

    // Case A: baseBreakdown had opsen-pkb initially marked includesInTotal=true (e.g. unsynced base total 1_233_000)
    // and rules mark opsenPkb includesInTotal=false -> samsatDelta must deduct 90_000 once!
    const rules = resolveGeneralCostRulesForVehicle({
      vehicleType: "Mobil",
      template: tpl,
      calculatedPkbAmount: 1_000_000,
      hasExplicitPkbInput: true,
      calculatedOpsenPkbAmount: 90_000,
      isOpsenEnabledInPricing: true,
    });
    const formFields = createInitialGeneralCostFormState(rules);
    const unsyncedBaseBreakdown = [
      { itemId: "pajak-baru", code: "PKB-02", name: "Pajak Baru", amount: 1_000_000, category: "Pajak" as const, source: "Kendaraan" as const, includesInTotal: true },
      { itemId: "opsen-pkb", code: "PKB-03", name: "OPSEN PKB (Pajak Daerah)", amount: 90_000, category: "Pajak" as const, source: "Kendaraan" as const, includesInTotal: true },
      { itemId: "swdkllj-pajak-baru", code: "SWD-02", name: "SWDKLLJ Pajak Baru", amount: 143_000, category: "Pajak" as const, source: "Kendaraan" as const, includesInTotal: true },
    ];
    const integrated = buildOrderGeneralCostIntegration({
      vehicleType: "Mobil",
      template: tpl,
      formFields,
      rules,
      baseBreakdown: unsyncedBaseBreakdown,
    });
    assert.strictEqual(integrated.samsatDelta, -90_000, "Must deduct newly-excluded OPSEN PKB once from base total");
    assert.strictEqual(1_233_000 + integrated.samsatDelta, 1_143_000);
    const opsenBd = integrated.breakdown.find((b) => b.itemId === "opsen-pkb");
    assert.strictEqual(opsenBd?.includesInTotal, false, "OPSEN stays visible in breakdown with includesInTotal=false");

    // Case B: baseBreakdown already has includesInTotal=false on opsen-pkb (base included = 1_143_000)
    // and user manually enters opsenPkb = 110_000 -> delta must be +110_000 (not 110k - 90k)!
    const syncedEngineRes = calculateEstimation(
      {
        pkbDasar: 1_000_000,
        tanggalJatuhTempo: "2026-11-29",
        tanggalEstimasi: "2026-11-29",
        programSamsat: "NORMAL",
      },
      { ...tpl, biayaJasa: 0 }
    );
    assert.strictEqual(syncedEngineRes.totalEstimasi, 1_143_000);

    const pkbGrp = resolveStep2PkbGroupLines({
      result: syncedEngineRes,
      opsenPkbAmount: 0,
      isManualOpsenPkb: false,
      generalSnap: integrated.snapshot,
    });
    assert.strictEqual(pkbGrp.headerTotal, 1_000_000, "Step 2 Group 1 total must exclude OPSEN when includesInTotal=false");
    assert.strictEqual(pkbGrp.rows.find((r) => r.id === "opsen-pkb")?.isExcludedFromTotal, true);

    const swdGrp = resolveStep2SwdklljGroupLines({
      result: syncedEngineRes,
      isManualSwdkllj: false,
      manualSwdklljAmount: 0,
      generalSnap: integrated.snapshot,
    });
    assert.strictEqual(swdGrp.headerTotal, 143_000);

    const manualFields = applyManualGeneralCostEdit(formFields, "opsenPkb", "110000");
    const manualIntegrated = buildOrderGeneralCostIntegration({
      vehicleType: "Mobil",
      template: tpl,
      formFields: manualFields,
      rules,
      baseBreakdown: syncedEngineRes.items.map((it) => ({
        itemId: it.id,
        code: it.code,
        name: it.name,
        amount: it.amount,
        category: "Pajak" as const,
        source: "Kendaraan" as const,
        includesInTotal: it.includesInTotal,
      })),
    });
    assert.strictEqual(manualIntegrated.samsatDelta, 110_000, "Must not subtract already-excluded item when applying manual override");
    assert.strictEqual(syncedEngineRes.totalEstimasi + manualIntegrated.samsatDelta, 1_253_000);
});

  // ─── Messenger & Downstream (13–16) ─────────────────────────────────────────

test("13-16. Excluded items do not affect Messenger/OrderService billing scalars while preserving field actuals, Stage 5/8, & Invoice A5", async () => {
    const orderMock: any = {
      id: "ord-t1-ex-01",
      orderNo: "ORD-T1-EX-01",
      layanan: "Balik Nama (BBN-KB)",
      jenisKendaraan: "Mobil",
      wilayahSamsatAsal: "Jakarta Timur",
      biayaJasa: 500_000,
      biayaSamsat: 1_143_000,
      biayaAntarJemput: 0,
      biayaLainnya: 0,
      generalCostVariables: {
        schemaVersion: 1,
        vehicleType: "R4",
        capturedAt: new Date().toISOString(),
        sourceRuleTemplateId: "template-bbn-r4",
        ruleUpdatedAt: null,
        items: {
          bbnkb: { key: "bbnkb", label: "BBNKB", vehicleType: "R4", estimatedAmount: 0, estimatedSource: "general_rules", ruleStatus: "ZERO_EXPLICIT", includesInTotal: true, isActive: true, actualAmount: null, actualSource: null, isActualConfirmed: false, confirmedAt: null, confirmedBy: null, sourceRuleTemplateId: null },
          opsenBbnkb: { key: "opsenBbnkb", label: "OPSEN BBNKB", vehicleType: "R4", estimatedAmount: 0, estimatedSource: "general_rules", ruleStatus: "UNCONFIGURED", includesInTotal: true, isActive: false, actualAmount: null, actualSource: null, isActualConfirmed: false, confirmedAt: null, confirmedBy: null, sourceRuleTemplateId: null },
          pkb: { key: "pkb", label: "PKB", vehicleType: "R4", estimatedAmount: 1_000_000, estimatedSource: "general_rules", ruleStatus: "CONFIGURED", includesInTotal: true, isActive: true, actualAmount: null, actualSource: null, isActualConfirmed: false, confirmedAt: null, confirmedBy: null, sourceRuleTemplateId: null },
          opsenPkb: { key: "opsenPkb", label: "OPSEN PKB", vehicleType: "R4", estimatedAmount: 0, estimatedSource: "general_rules", ruleStatus: "ZERO_EXPLICIT", includesInTotal: false, isActive: true, actualAmount: null, actualSource: null, isActualConfirmed: false, confirmedAt: null, confirmedBy: null, sourceRuleTemplateId: null },
          swdkllj: { key: "swdkllj", label: "SWDKLLJ", vehicleType: "R4", estimatedAmount: 143_000, estimatedSource: "general_rules", ruleStatus: "CONFIGURED", includesInTotal: true, isActive: true, actualAmount: null, actualSource: null, isActualConfirmed: false, confirmedAt: null, confirmedBy: null, sourceRuleTemplateId: null },
          penerbitanStnk: { key: "penerbitanStnk", label: "Penerbitan STNK", vehicleType: "R4", estimatedAmount: 200_000, estimatedSource: "general_rules", ruleStatus: "CONFIGURED", includesInTotal: true, isActive: true, actualAmount: null, actualSource: null, isActualConfirmed: false, confirmedAt: null, confirmedBy: null, sourceRuleTemplateId: null },
          penerbitanTnkb: { key: "penerbitanTnkb", label: "Penerbitan TNKB", vehicleType: "R4", estimatedAmount: 100_000, estimatedSource: "general_rules", ruleStatus: "CONFIGURED", includesInTotal: false, isActive: true, actualAmount: null, actualSource: null, isActualConfirmed: false, confirmedAt: null, confirmedBy: null, sourceRuleTemplateId: null },
        },
      },
      costBreakdown: [
        { itemId: "pkb-baru", variableKey: "pkb", name: "PKB Baru", amount: 1_000_000, includesInTotal: true, isActive: true },
        { itemId: "swdkllj-baru", variableKey: "swdkllj", name: "SWDKLLJ", amount: 143_000, includesInTotal: true, isActive: true },
        { itemId: "admin-stnk", variableKey: "penerbitanStnk", name: "Administrasi STNK", amount: 200_000, includesInTotal: true, isActive: true },
        { itemId: "admin-tnkb", variableKey: "penerbitanTnkb", name: "Administrasi No. Polisi", amount: 100_000, includesInTotal: false, isActive: true },
      ],
      samsatProcesses: [
        { id: "admin-stnk", name: "Administrasi STNK", category: "Administrasi", status: "Selesai", basePrice: 200_000, actualCost: 200_000, isActualConfirmed: true, fromTemplateConfig: true },
        { id: "admin-tnkb", name: "Administrasi No. Polisi", category: "Administrasi", status: "Selesai", basePrice: 100_000, actualCost: 115_000, isActualConfirmed: true, fromTemplateConfig: true },
      ],
      messengerComponentProgress: {
        "admin-stnk": { componentId: "admin-stnk", name: "Administrasi STNK", category: "Administrasi", nominal: 200_000, masterPrice: 200_000, actualOrderPrice: 200_000, isActualConfirmed: true, status: "COMPLETED", includesInTotal: true, isActive: true },
        "admin-tnkb": { componentId: "admin-tnkb", name: "Administrasi No. Polisi", category: "Administrasi", nominal: 115_000, masterPrice: 100_000, actualOrderPrice: 115_000, isActualConfirmed: true, status: "COMPLETED", includesInTotal: false, isActive: true },
      },
    };

    const mergedComps = buildMergedSamsatComponentsForTask(orderMock);
    const tnkbMerged = mergedComps.find((c) => c.componentId === "admin-tnkb");
    assert.ok(tnkbMerged);
    assert.strictEqual(tnkbMerged.includesInTotal, false);
    assert.strictEqual(tnkbMerged.actualOrderPrice, 115_000, "Field actual amount must remain preserved");
    assert.strictEqual(tnkbMerged.isActualConfirmed, true, "Confirmation flag must remain preserved");

    const syncUpdates = calculateComponentSyncUpdates(orderMock.messengerComponentProgress, orderMock);
    assert.strictEqual(syncUpdates.finalPenerbitanStnk, 200_000);
    assert.strictEqual(
      syncUpdates.finalPenerbitanTnkb,
      undefined,
      "Excluded (includesInTotal=false) component must NOT populate finalPenerbitanTnkb billing scalar"
    );

    // Stage 5 projection & lookup
    const stage5Hydrated = hydrateStage56CostFields({
      ...orderMock,
      costBreakdown: [
        { itemId: "pkb-baru", variableKey: "pkb", name: "PKB Baru", amount: 1_000_000, actualCost: 1_000_000, includesInTotal: true, isActive: true },
        { itemId: "swdkllj-baru", variableKey: "swdkllj", name: "SWDKLLJ", amount: 143_000, actualCost: 143_000, includesInTotal: true, isActive: true },
        { itemId: "admin-stnk", variableKey: "penerbitanStnk", name: "Administrasi STNK", amount: 200_000, actualCost: 200_000, includesInTotal: true, isActive: true },
        { itemId: "admin-tnkb", variableKey: "penerbitanTnkb", name: "Administrasi No. Polisi", amount: 100_000, actualCost: 115_000, includesInTotal: false, isActive: true },
      ],
    });
    const stage5Lookup = resolveStage5ScalarTaxLookup(stage5Hydrated.editableBreakdown);
    assert.strictEqual(stage5Lookup.finalPenerbitanStnk, 200_000);
    assert.strictEqual(stage5Lookup.finalPenerbitanTnkb, undefined, "Stage 5 scalar lookup must exclude TNKB");

    // Stage 8 & Order History
    const orderForDocs: any = {
      ...orderMock,
      finalCost: 1_843_000,
      biayaSamsat: 1_343_000,
      biayaJasa: 500_000,
      stage5CostVerified: true,
      costCompletenessStatus: "VERIFIED",
      costBreakdown: [
        { itemId: "pkb-baru", variableKey: "pkb", name: "PKB Baru", amount: 1_000_000, actualCost: 1_000_000, includesInTotal: true, isActive: true },
        { itemId: "swdkllj-baru", variableKey: "swdkllj", name: "SWDKLLJ", amount: 143_000, actualCost: 143_000, includesInTotal: true, isActive: true },
        { itemId: "admin-stnk", variableKey: "penerbitanStnk", name: "Administrasi STNK", amount: 200_000, actualCost: 200_000, includesInTotal: true, isActive: true },
        { itemId: "admin-tnkb", variableKey: "penerbitanTnkb", name: "Administrasi No. Polisi", amount: 100_000, actualCost: 115_000, includesInTotal: false, isActive: true },
        { itemId: "jasa", name: "Biaya Jasa Layanan", category: "Jasa", amount: 500_000, actualCost: 500_000, includesInTotal: true, isActive: true },
      ],
      payment: { totalBiaya: 1_843_000, dibayar: 1_843_000, kurang: 0 },
    };
    const stage8Total = computeOrderStage8FinalTotal(orderForDocs);
    assert.strictEqual(stage8Total, 1_843_000);
    const historyLines = resolveOrderHistoryRealizedBreakdown(orderForDocs, 1_843_000, stage8Total);
    assert.strictEqual(historyLines.some((l) => /Polisi|TNKB/i.test(l.label)), false);

    // Invoice A5
    const inv = resolveInvoiceA5LineItems({
      ...orderForDocs,
      total: 1_843_000,
    });
    assert.strictEqual(inv.penerbitanTnkb, 0);
    assert.strictEqual(inv.penerbitanStnk, 200_000);
    assert.strictEqual(inv.samsatLineItems.reduce((s, r) => s + r.amount, 0), 1_343_000);

    // Backend orderService Messenger sync must keep actualAmount on generalCostVariables while NOT setting finalPenerbitanTnkb scalar
    const created = orderService.createOrder(
      {
        customer: "Test Excluded Scalar",
        nomorHP: "081200011122",
        nopol: "B 9999 EXL",
        layanan: "Balik Nama (BBN-KB)",
        wilayah: "Jakarta Timur",
        jenisKendaraan: "Mobil",
        nominalPkbTerakhir: 1_000_000,
        nominalSwdkllj: 143_000,
        biayaJasa: 500_000,
        biayaSamsat: 1_343_000,
        totalBiaya: 1_843_000,
        generalCostVariables: orderMock.generalCostVariables,
        costBreakdown: orderMock.costBreakdown,
      } as any,
      { userId: "usr-admin", nama: "Admin Test", role: "admin" } as any
    );
    const updatedAfterMsg = orderService.updateOrder(
      created.orderNo,
      {
        messengerComponentProgress: orderMock.messengerComponentProgress,
      },
      { userId: "usr-svp", nama: "SVP", role: "supervisor" } as any
    );
    assert.strictEqual((updatedAfterMsg as any).finalPenerbitanTnkb, undefined);
    assert.strictEqual(updatedAfterMsg.generalCostVariables?.items.penerbitanTnkb.actualAmount, 115_000);
    assert.strictEqual(updatedAfterMsg.generalCostVariables?.items.penerbitanTnkb.isActualConfirmed, true);
});

  // ─── BBN/Mutasi & Simulation (17–21) ────────────────────────────────────────

test("17-18. BBN/Mutasi rules use template pembagiBulan, swdklljPokok, dendaSwdklljPokok & preserve explicit 0", () => {
    assert.strictEqual(resolveNumericTemplateParam(0, 143_000), 0);
    assert.strictEqual(resolveNumericTemplateParam("0", 143_000), 0);
    assert.strictEqual(resolveNumericTemplateParam("", 143_000), 143_000);
    assert.strictEqual(resolveNumericTemplateParam(null, 143_000), 143_000);
    assert.strictEqual(resolveNumericTemplateParam(undefined, 143_000), 143_000);
    assert.strictEqual(resolvePositiveDivisorParam(6, 12), 6);
    assert.strictEqual(resolvePositiveDivisorParam("", 12), 12);

    // Custom pembagiBulan=6 & dendaSwdklljPokok=125000 on BBN R4
    const customBbnTpl: EstimationTemplateConfig = {
      ...DEFAULT_R4_BBN_TEMPLATE,
      pembagiBulan: 6,
      swdklljPokok: 160_000,
      dendaSwdklljPokok: 125_000,
    };
    const resCustom = calculateEstimation(
      {
        pkbDasar: 1_200_000,
        tanggalJatuhTempo: "2025-07-01",
        tanggalEstimasi: "2026-09-21",
        programSamsat: "NORMAL",
        wilayahAsal: "DKI Jakarta",
        wilayahTujuan: "DKI Jakarta",
      },
      customBbnTpl
    );
    // 2025-07-01 to 2026-09-21 => 1 yr 2 mo (ceil partial days -> 3 mo).
    // Verify custom rates affect tertunggak/denda items and denda uses divisor 6 rather than 12
    const defaultBbnDiv12 = calculateEstimation(
      {
        pkbDasar: 1_200_000,
        tanggalJatuhTempo: "2025-07-01",
        tanggalEstimasi: "2026-09-21",
        programSamsat: "NORMAL",
        wilayahAsal: "DKI Jakarta",
        wilayahTujuan: "DKI Jakarta",
      },
      DEFAULT_R4_BBN_TEMPLATE
    );
    assert.ok(
      (resCustom.items.find((i) => i.id === "denda-pkb")?.amount || 0) >
      (defaultBbnDiv12.items.find((i) => i.id === "denda-pkb")?.amount || 0),
      "pembagiBulan=6 must produce higher monthly penalty than pembagiBulan=12"
    );
    assert.strictEqual(resCustom.items.find((i) => i.id === "swdkllj-tertunggak")?.amount, 160_000);
    assert.strictEqual(resCustom.items.find((i) => i.id === "denda-swdkllj")?.amount, 125_000);

    // Explicit zero must remain 0 (NOT fall back to 143k/100k or 35k/32k)
    const zeroSwdBbnTpl: EstimationTemplateConfig = {
      ...DEFAULT_R4_BBN_TEMPLATE,
      swdklljPokok: 0,
      dendaSwdklljPokok: 0,
    };
    const resZero = calculateEstimation(
      {
        pkbDasar: 1_200_000,
        tanggalJatuhTempo: "2025-07-01",
        tanggalEstimasi: "2026-09-21",
        programSamsat: "NORMAL",
        wilayahAsal: "DKI Jakarta",
        wilayahTujuan: "DKI Jakarta",
      },
      zeroSwdBbnTpl
    );
    assert.strictEqual(resZero.items.find((i) => i.id === "swdkllj-tertunggak")?.amount, 0);
    assert.strictEqual(resZero.items.find((i) => i.id === "denda-swdkllj")?.amount, 0);
    assert.strictEqual(resZero.items.find((i) => i.id === "swdkllj-baru")?.amount, 0);

    // Mutasi R2 combined PKB+Denda also honors pembagiBulan
    const mutasiR2CustomDiv = calculateEstimation(
      {
        pkbDasar: 600_000,
        tanggalJatuhTempo: "2026-06-01",
        tanggalEstimasi: "2026-09-21",
        programSamsat: "NORMAL",
      },
      { ...DEFAULT_R2_MUTASI_AS_TEMPLATE, pembagiBulan: 6 }
    );
    const mutasiR2DefaultDiv = calculateEstimation(
      {
        pkbDasar: 600_000,
        tanggalJatuhTempo: "2026-06-01",
        tanggalEstimasi: "2026-09-21",
        programSamsat: "NORMAL",
      },
      DEFAULT_R2_MUTASI_AS_TEMPLATE
    );
    assert.ok(
      (mutasiR2CustomDiv.items.find((i) => i.id === "pkb-tertunggak")?.amount || 0) >
      (mutasiR2DefaultDiv.items.find((i) => i.id === "pkb-tertunggak")?.amount || 0)
    );
});

test("19-21. Tab 5 simulation uses template NJKB fallback when omitted, deduplicates pkb-baru, supports wilayah, & aligns Rp1.000 rounding", () => {
    const bbnTpl = syncGeneralCostComponentsToTemplate(
      { ...DEFAULT_R4_BBN_TEMPLATE, njkbMutasiMasuk: 150_000_000, opsenPkbNominal: 0 },
      [
        { variableKey: "bbnkb", isActive: true, nominalSourceMode: "percentage_njkb", defaultValue: 0, ratePercentage: 1, includesInTotal: true },
        { variableKey: "opsenBbnkb", isActive: true, nominalSourceMode: "percentage_njkb", defaultValue: 0, ratePercentage: 0.2503, includesInTotal: true },
        { variableKey: "pkb", isActive: true, nominalSourceMode: "fixed", defaultValue: 1_200_000, ratePercentage: 0, includesInTotal: true },
        { variableKey: "opsenPkb", isActive: false, nominalSourceMode: "fixed", defaultValue: 0, ratePercentage: 0, includesInTotal: true },
        { variableKey: "swdkllj", isActive: true, nominalSourceMode: "fixed", defaultValue: 143_000, ratePercentage: 0, includesInTotal: true },
        { variableKey: "penerbitanStnk", isActive: true, nominalSourceMode: "fixed", defaultValue: 200_000, ratePercentage: 0, includesInTotal: true },
        { variableKey: "penerbitanTnkb", isActive: true, nominalSourceMode: "fixed", defaultValue: 100_000, ratePercentage: 0, includesInTotal: true },
      ]
    );

    const samsatDraft = {
      biayaJasaR2: "0",
      jasaR2Enabled: false,
      biayaJasaR4: "500000",
      jasaR4Enabled: true,
      biayaKhususR2: "0",
      khususR2Enabled: false,
      biayaKhususR4: "0",
      khususR4Enabled: false,
      biayaAntarJemput: "0",
      antarJemputEnabled: false,
      antarJemputIncludesInTotal: true,
      antarJemputMode: "Antar & Jemput",
      opsenR2Enabled: false,
      opsenR4Enabled: false,
      biayaLainnya: [],
      selectedComponents: {},
      selectedComponentsR2: {},
      componentIncludesInTotal: {},
    };

    // Omitting njkb (undefined) -> falls back to template.njkbMutasiMasuk (150jt)
    const simFallbackNjkb = buildVehicleSimulationResult({
      vehicle: "Mobil",
      serviceName: "Balik Nama (BBN-KB)",
      template: bbnTpl,
      samsatDraft,
      masterItems: [],
      simulationInput: {
        pkbDasar: 1_500_000,
        tanggalJatuhTempo: "2026-11-29",
        tanggalEstimasi: "2026-11-29",
        programSamsat: "NORMAL",
        wilayahTujuan: "Jawa Barat",
      },
    });

    assert.strictEqual(simFallbackNjkb.wilayahLabel, "Jawa Barat");
    assert.strictEqual(simFallbackNjkb.isUsingSampleServiceFees, true);
    assert.strictEqual(simFallbackNjkb.items.filter((i) => i.id === "pkb-baru" || i.id === "general-pkb").length, 1, "Must NOT duplicate PKB as general-pkb");
    assert.strictEqual(simFallbackNjkb.items.find((i) => i.id === "pkb-baru")?.amount, 1_200_000, "Must use Tab 2 fixed PKB mode");
    assert.strictEqual(simFallbackNjkb.items.find((i) => i.id === "bbn")?.amount, 1_500_000, "Must use template NJKB (1% of 150jt)");
    // opsenBbnkb = 0.2503% of 150jt = 375_450 -> ceiling to Rp 1.000 adds +550 rounding adjustment
    assert.strictEqual(simFallbackNjkb.totalPajakDanSamsat % 1000, 0, "Tax subtotal must be rounded to Rp 1.000 multiple");

    // Explicit njkb=0 stays 0
    const simExplicitZero = buildVehicleSimulationResult({
      vehicle: "Mobil",
      serviceName: "Balik Nama (BBN-KB)",
      template: bbnTpl,
      samsatDraft,
      masterItems: [],
      simulationInput: {
        pkbDasar: 1_500_000,
        njkb: 0,
        tanggalJatuhTempo: "2026-11-29",
        tanggalEstimasi: "2026-11-29",
        programSamsat: "NORMAL",
      },
    });
    assert.strictEqual(simExplicitZero.items.find((i) => i.id === "bbn"), undefined, "Explicit NJKB=0 must produce Rp0 BBN, not fallback");
});

  // ─── Legacy Compatibility (22–24) ───────────────────────────────────────────

test("22-24. Legacy templates without generalCostComponents, legacy Samsat swdkllj fallback, and historical order snapshot immutability", () => {
    // 22. Legacy template without generalCostComponents
    const legacyTpl: EstimationTemplateConfig = {
      ...DEFAULT_R4_ANNUAL_TEMPLATE,
      opsenPkbNominal: 88_000,
      generalCostComponents: undefined,
    };
    const resolved7 = resolveTemplateGeneralCostComponents(legacyTpl);
    assert.strictEqual(resolved7.length, 7);
    assert.strictEqual(resolved7.find((g) => g.variableKey === "opsenPkb")?.defaultValue, 88_000);
    assert.strictEqual(resolved7.find((g) => g.variableKey === "swdkllj")?.defaultValue, 143_000);

    const legacyRules = resolveGeneralCostRulesForVehicle({
      vehicleType: "Mobil",
      template: legacyTpl,
      calculatedPkbAmount: 1_000_000,
      hasExplicitPkbInput: true,
    });
    assert.strictEqual(legacyRules.opsenPkb.configuredAmount, 88_000);
    assert.strictEqual(legacyRules.swdkllj.configuredAmount, 143_000);

    // 23. Public pricing estimator keeps reading legacy config.swdkllj when opsenPkb is absent
    const legacyConfigId = "perpanjangan-1-tahun:samsat-legacy-test";
    dbPricingRepository.upsertServicePricing(legacyConfigId, {
      id: legacyConfigId,
      serviceId: "perpanjangan-1-tahun",
      serviceName: "Perpanjangan 1 Tahun",
      samsatId: "samsat-legacy-test",
      wilayah: "Jakarta Legacy Test",
      biayaJasa: 250_000,
      jasaR4Enabled: true,
      biayaAntarJemput: 50_000,
      antarJemputEnabled: true,
      // Legacy record: opsenPkb absent, swdkllj holds OPSEN config
      swdkllj: { nominal: 66_000, enabled: true, isGeneralNominalConfigured: true },
      components: [],
    });
    estimationService.updateTemplate(
      "template-pajak-tahunan-r4",
      { opsenPkbNominal: undefined as any },
      { userId: "usr-svp", nama: "SVP", role: "supervisor" } as any
    );
    let publicLegacyRes: ReturnType<typeof calculatePublicOrderPricing>;
    try {
      publicLegacyRes = calculatePublicOrderPricing({
        masterService: {
          id: "svc-perp-1th",
          nama_layanan: "Perpanjangan 1 Tahun",
          kategori: "Perpanjangan",
          status_aktif: 1,
          memerlukan_samsat_tujuan: 0,
        } as any,
        officeAsal: { id: "samsat-legacy-test", wilayah: "Jakarta Legacy Test", nama: "Samsat Legacy Test" } as any,
        metodeLayanan: "Datang Langsung",
        tipeKendaraan: "Mobil",
        pkbDasar: 1_000_000,
      });
    } finally {
      dbPricingRepository.deleteServicePricing(legacyConfigId);
      estimationService.resetTemplate("template-pajak-tahunan-r4");
    }
    assert.ok(publicLegacyRes.totalEstimasiAwal > 0);
    assert.strictEqual(
      publicLegacyRes.rincianResmi.some((r) => /OPSEN/i.test(r.namaItem) && r.nominal === 66_000),
      true,
      `Legacy Samsat swdkllj fallback must remain compatible. Got: ${JSON.stringify(publicLegacyRes.rincianResmi)}`
    );

    // 24. Snapshot order lama tidak berubah ketika master template berubah
    const historicalOrder = orderService.createOrder(
      {
        customer: "Order Lama Imutabel",
        nomorHP: "081277778888",
        nopol: "B 1234 OLD",
        layanan: "Perpanjangan 1 Tahun",
        wilayah: "Jakarta Timur",
        jenisKendaraan: "Mobil",
        nominalPkbTerakhir: 1_000_000,
        nominalSwdkllj: 143_000,
        opsenPkb: 88_000,
        biayaJasa: 250_000,
        biayaSamsat: 1_231_000,
        totalBiaya: 1_481_000,
        costSnapshot: {
          serviceId: "perpanjangan-1-tahun",
          serviceName: "Perpanjangan 1 Tahun",
          samsatId: "samsat-jakarta-timur",
          samsatName: "Jakarta Timur",
          metodeLayanan: "Datang Langsung",
          biayaJasa: 250_000,
          biayaSamsat: 1_231_000,
          biayaAntarJemput: 0,
          biayaLainnya: 0,
          opsenPkb: 88_000,
          swdkllj: 143_000,
          totalEstimasi: 1_481_000,
          breakdown: [],
        } as any,
      } as any,
      { userId: "usr-admin", nama: "Admin", role: "admin" } as any
    );

    // Update master template afterwards
    estimationService.updateTemplate(
      "template-pajak-tahunan-r4",
      { swdklljPokok: 199_000, opsenPkbNominal: 250_000 },
      { userId: "usr-svp", nama: "SVP", role: "supervisor" } as any
    );
    try {
      const refetchedOrder = orderService.getByOrderNo(historicalOrder.orderNo);
      assert.ok(refetchedOrder);
      assert.strictEqual(refetchedOrder.costSnapshot?.biayaSamsat, 1_231_000);
      assert.strictEqual((refetchedOrder.costSnapshot as any)?.opsenPkb, 88_000);
      assert.strictEqual(refetchedOrder.payment?.totalBiaya, 1_481_000);
    } finally {
      estimationService.resetTemplate("template-pajak-tahunan-r4");
    }
});
