/**
 * SUN89 — Fase 2C: Konsolidasi Estimation Engine Parity & Regression Suite
 *
 * Tests:
 * 1. Parity evaluator lama (percentage_pkb / percentage_njkb / ratePercentage) vs Formula Kanonis (basis * rate / 100)
 * 2. R2 & R4 across Tahunan, 5 Tahunan, BBN, Mutasi AS, Mutasi LD (on-time, overdue, Jabar, freeBbn)
 * 3. Canonical NJKB resolution, a2.njkbReferensi fallback bugfix, & write rejection (njkbMutasiMasuk / njkbMutasiKeluar)
 * 4. OPSEN PKB & OPSEN BBNKB (`opsen-bbnkb` + customFormula) parity across all 4 estimation channels:
 *    - calculateEstimation / BuatOrder integration (`buildOrderGeneralCostIntegration`)
 *    - Simulasi Real-Time & Live Preview (`buildVehicleSimulationResult`)
 *    - Public Estimator (`calculatePublicOrderPricing`)
 * 5. Nilai nol, kosong, batas atas, pembulatan, `includesInTotal: false`, `showInBreakdown: false`
 * 6. Retirement `accIdRates` & `kondisiBerkas`, historical snapshot reader, & preservation of `cetak-skp`
 */

import test from "node:test";
import assert from "node:assert/strict";
import http from "node:http";
import { createApp } from "../server/src/app";
import { db } from "../server/src/database/db";
import { dbPricingRepository } from "../server/src/repositories/dbPricingRepository";
import { estimationService } from "../server/src/services/estimationService";
import { pricingRepository } from "../src/data/repositories/pricingRepository";
import { ApiPricingProvider } from "../src/data/api/apiPricingProvider";
import { pricingStore } from "../src/app/data/pricingStore";
import { estimationStore } from "../src/app/data/estimationStore";
import { buildTemplateFromVehicleDraft } from "../src/app/components/BiayaLayanan";
import { calculatePublicOrderPricing } from "../server/src/utils/publicPricingEstimator";
import { validateEstimationTemplateUpdate } from "../server/src/validators/estimationValidator";
import {
  DEFAULT_R2_5YEAR_TEMPLATE,
  DEFAULT_R2_ANNUAL_TEMPLATE,
  DEFAULT_R2_BBN_TEMPLATE,
  DEFAULT_R2_MUTASI_AS_TEMPLATE,
  DEFAULT_R2_MUTASI_LD_TEMPLATE,
  DEFAULT_R4_5YEAR_TEMPLATE,
  DEFAULT_R4_ANNUAL_TEMPLATE,
  DEFAULT_R4_BBN_TEMPLATE,
  DEFAULT_R4_MUTASI_AS_TEMPLATE,
  DEFAULT_R4_MUTASI_LD_TEMPLATE,
} from "../src/domain/estimation/defaultTemplates";
import {
  calculateEstimation,
  readHistoricalAccIdSnapshot,
  resolveCanonicalNjkb,
  roundUpByMultiple,
} from "../src/domain/estimation/estimationEngine";
import {
  createPercentageFormulaSpec,
  evaluateFormulaSpec,
  migratePercentageRuleToCanonicalFormula,
  migrateTemplatePercentageModes,
} from "../src/domain/estimation/formulaBuilder";
import {
  buildVehicleSimulationResult,
  resolveGeneralComponentModeNominal,
  resolveTemplateGeneralCostComponents,
  syncGeneralCostComponentsToTemplate,
} from "../src/domain/estimation/generalRulesHelpers";
import {
  extractActiveEstimationTemplateComponents,
  isAdminAccIdOrSkpComponent,
} from "../src/domain/estimation/samsatTemplateSync";
import {
  buildOrderGeneralCostIntegration,
  createInitialGeneralCostFormState,
  resolveGeneralCostRulesForVehicle,
} from "../src/domain/order/generalCostVariables";
import { EstimationTemplateConfig, GeneralCostComponentConfig } from "../src/domain/estimation/types";

function makeBaseSamsatDraft(jasaR2: number, jasaR4: number) {
  return {
    biayaJasaR2: String(jasaR2),
    jasaR2Enabled: jasaR2 > 0,
    biayaJasaR4: String(jasaR4),
    jasaR4Enabled: jasaR4 > 0,
    biayaKhususR2: "0",
    khususR2Enabled: false,
    biayaKhususR4: "0",
    khususR4Enabled: false,
    biayaAntarJemput: "0",
    antarJemputEnabled: false,
    antarJemputIncludesInTotal: true,
    antarJemputMode: "Datang Langsung",
    opsenR2Enabled: true,
    opsenR4Enabled: true,
    biayaLainnya: [],
    selectedComponents: {},
    selectedComponentsR2: {},
    componentIncludesInTotal: {},
  };
}

test("1. Parity Evaluator Lama (percentage_pkb / percentage_njkb) vs Formula Kanonis (basis * rate / 100)", () => {
  const testCases = [
    { basis: "pkb" as const, pkb: 0, njkb: 0, rate: 0 },
    { basis: "pkb" as const, pkb: 0, njkb: 150_000_000, rate: 20 },
    { basis: "pkb" as const, pkb: 1_234_567, njkb: 0, rate: 0.5 },
    { basis: "pkb" as const, pkb: 3_964_000, njkb: 0, rate: 66 },
    { basis: "pkb" as const, pkb: 250_000_000, njkb: 0, rate: 100 },
    { basis: "njkb" as const, pkb: 0, njkb: 0, rate: 1 },
    { basis: "njkb" as const, pkb: 2_000_000, njkb: 150_000_000, rate: 0.2503 },
    { basis: "njkb" as const, pkb: 1_500_000, njkb: 220_000_000, rate: 1.25 },
    { basis: "njkb" as const, pkb: 10_000_000, njkb: 50_000_000_000, rate: 10 },
  ];

  for (const tc of testCases) {
    const mode = tc.basis === "njkb" ? ("percentage_njkb" as const) : ("percentage_pkb" as const);
    const cfg: GeneralCostComponentConfig = {
      variableKey: "opsenBbnkb",
      isActive: true,
      nominalSourceMode: mode,
      defaultValue: 0,
      ratePercentage: tc.rate,
      includesInTotal: true,
    };

    const legacyValue = resolveGeneralComponentModeNominal({
      config: cfg,
      pkbBasis: tc.pkb,
      njkbBasis: tc.njkb,
    });
    const migratedSpec = migratePercentageRuleToCanonicalFormula(cfg)!;
    assert.ok(migratedSpec);
    const directSpec = createPercentageFormulaSpec(tc.basis, tc.rate);
    assert.deepStrictEqual(migratedSpec, directSpec);

    const evalRes = evaluateFormulaSpec(migratedSpec, {
      pkbDasar: tc.pkb,
      tahunTunggakan: 0,
      bulanTunggakan: 0,
      bulanKalender: 0,
      tahunMasaBerlakuStnk: 0,
      hariMasaBerlakuStnk: 0,
      njkb: tc.njkb,
      isJabar: false,
      isFreePenalty: false,
      isFreeBbn: true,
      template: DEFAULT_R4_BBN_TEMPLATE,
      allComponents: DEFAULT_R4_BBN_TEMPLATE.components,
    });
    assert.strictEqual(evalRes.valid, true);
    assert.strictEqual(
      evalRes.value,
      legacyValue,
      `Parity mismatch for basis=${tc.basis}, pkb=${tc.pkb}, njkb=${tc.njkb}, rate=${tc.rate}`
    );
  }

  // Template migration preserves exact total & line items
  const legacyPctTemplate: EstimationTemplateConfig = {
    ...DEFAULT_R4_BBN_TEMPLATE,
    generalCostComponents: [
      { variableKey: "bbnkb", isActive: true, nominalSourceMode: "percentage_njkb", defaultValue: 0, ratePercentage: 1, includesInTotal: true },
      { variableKey: "opsenBbnkb", isActive: true, nominalSourceMode: "percentage_njkb", defaultValue: 0, ratePercentage: 0.5, includesInTotal: true },
      { variableKey: "pkb", isActive: true, nominalSourceMode: "template_rule", defaultValue: 0, ratePercentage: 0, includesInTotal: true },
      { variableKey: "opsenPkb", isActive: true, nominalSourceMode: "percentage_pkb", defaultValue: 0, ratePercentage: 25, includesInTotal: true },
      { variableKey: "swdkllj", isActive: true, nominalSourceMode: "fixed", defaultValue: 205000, ratePercentage: 0, includesInTotal: true },
      { variableKey: "penerbitanStnk", isActive: true, nominalSourceMode: "fixed", defaultValue: 200000, ratePercentage: 0, includesInTotal: true },
      { variableKey: "penerbitanTnkb", isActive: true, nominalSourceMode: "fixed", defaultValue: 100000, ratePercentage: 0, includesInTotal: true },
    ],
  };
  const { template: migratedTpl, migratedKeys } = migrateTemplatePercentageModes(legacyPctTemplate);
  assert.ok(migratedKeys.length >= 3);
  assert.strictEqual(
    migratedTpl.generalCostComponents!.some((g) => g.nominalSourceMode === "percentage_njkb" || g.nominalSourceMode === "percentage_pkb" || (g.ratePercentage ?? 0) > 0),
    false
  );

  const input = {
    pkbDasar: 2_000_000,
    njkb: 180_000_000,
    tanggalJatuhTempo: "2026-06-01",
    tanggalEstimasi: "2026-06-01",
    programSamsat: "NORMAL" as const,
    freeBbn: false,
  };
  const resLegacy = calculateEstimation(input, legacyPctTemplate);
  const resMigrated = calculateEstimation(input, migratedTpl);
  assert.strictEqual(resMigrated.totalEstimasi, resLegacy.totalEstimasi);
  assert.strictEqual(
    resMigrated.items.find((i) => i.id === "bbn")?.amount,
    1_800_000
  );
  assert.strictEqual(
    resMigrated.items.find((i) => i.id === "opsen-bbnkb")?.amount,
    900_000
  );
  assert.strictEqual(
    resMigrated.items.find((i) => i.id === "opsen-pkb")?.amount,
    500_000
  );
});

test("2. Matrix R2/R4 (Tahunan, 5 Tahunan, BBN, Mutasi) + freeBbn + a2.njkbReferensi + rounding + flags", () => {
  // a2.njkbReferensi must fall back to njkbMutasiKeluar even when njkbMutasiMasuk === 0
  const tplNjkbKeluarOnly: EstimationTemplateConfig = {
    ...DEFAULT_R4_MUTASI_LD_TEMPLATE,
    njkbMutasiMasuk: 0,
    njkbMutasiKeluar: 140_000_000,
    components: DEFAULT_R4_MUTASI_LD_TEMPLATE.components.map((c) =>
      c.id === "bbn"
        ? {
            ...c,
            valueType: "formula",
            customFormula: {
              primary: { section: "A2", variableKey: "a2.njkbReferensi" },
              steps: [
                { op: "*", section: "FIXED", variableKey: "", fixedValue: 1 },
                { op: "/", section: "FIXED", variableKey: "", fixedValue: 100 },
                { op: "*", section: "A1", variableKey: "a1.statusBbnBerbayar" },
              ],
            },
          }
        : c
    ),
  };
  const estPaid = calculateEstimation(
    {
      pkbDasar: 1_500_000,
      tanggalJatuhTempo: "2026-06-01",
      tanggalEstimasi: "2026-06-01",
      programSamsat: "NORMAL",
      freeBbn: false,
    },
    tplNjkbKeluarOnly
  );
  assert.strictEqual(estPaid.items.find((i) => i.id === "bbn")?.amount, 1_400_000);
  assert.strictEqual(estPaid.njkbResolved, 140_000_000);
  assert.strictEqual(estPaid.njkbSource, "legacy_keluar");

  const estFree = calculateEstimation(
    {
      pkbDasar: 1_500_000,
      tanggalJatuhTempo: "2026-06-01",
      tanggalEstimasi: "2026-06-01",
      programSamsat: "NORMAL",
      freeBbn: true,
    },
    tplNjkbKeluarOnly
  );
  assert.strictEqual(estFree.items.find((i) => i.id === "bbn")?.amount, 0);

  // Explicit NJKB input overrides legacy NJKB template values cleanly (zeroes allowed)
  assert.deepStrictEqual(
    resolveCanonicalNjkb({ njkb: 0, template: { njkbMutasiMasuk: 200_000_000 } }),
    { njkb: 0, source: "input" }
  );

  // R2 & R4 Tahunan, 5 Tahunan, Mutasi AS with includesInTotal=false & showInBreakdown=false + custom kelipatanPembulatan
  for (const baseTpl of [
    DEFAULT_R2_ANNUAL_TEMPLATE,
    DEFAULT_R4_ANNUAL_TEMPLATE,
    DEFAULT_R2_5YEAR_TEMPLATE,
    DEFAULT_R4_5YEAR_TEMPLATE,
    DEFAULT_R2_MUTASI_AS_TEMPLATE,
  ]) {
    const customTpl: EstimationTemplateConfig = {
      ...baseTpl,
      kelipatanPembulatan: 10_000,
      components: baseTpl.components.map((c) => {
        if (c.id === "etle") {
          return { ...c, defaultValue: 123_456, isActive: true, includesInTotal: false, showInBreakdown: true };
        }
        if (c.id === "cetak-skp") {
          return { ...c, showInBreakdown: false };
        }
        return { ...c };
      }),
    };
    const sim = buildVehicleSimulationResult({
      vehicle: baseTpl.vehicleType,
      serviceName: baseTpl.serviceType,
      template: customTpl,
      samsatDraft: makeBaseSamsatDraft(baseTpl.biayaJasa, baseTpl.biayaJasa),
      masterItems: [],
      simulationInput: {
        pkbDasar: 500_000,
        njkb: 0,
        tanggalJatuhTempo: "2025-05-01",
        tanggalEstimasi: "2026-06-15",
        programSamsat: "NORMAL",
        freeBbn: true,
      },
    });
    const etleItem = sim.items.find((i) => i.id === "etle");
    assert.ok(etleItem && etleItem.includesInTotal === false && etleItem.amount === 123_456);
    assert.strictEqual(sim.grandTotal % 10_000, 0, "Grand total must round up to configured multiple 10.000");
    if (baseTpl.serviceType === "Tahunan" || baseTpl.serviceType === "5 Tahunan") {
      // cetak-skp is hidden from breakdown when showInBreakdown=false, while still counted in total
      assert.strictEqual(sim.items.find((i) => i.id === "cetak-skp"), undefined);
    }
  }
});

test("3. Retired ACC ID & Legacy Write Paths vs Preservation of cetak-skp and Historical Snapshots", () => {
  // Active template defaults no longer carry accIdRates
  for (const tpl of [
    DEFAULT_R4_ANNUAL_TEMPLATE,
    DEFAULT_R2_ANNUAL_TEMPLATE,
    DEFAULT_R4_BBN_TEMPLATE,
    DEFAULT_R2_BBN_TEMPLATE,
  ]) {
    assert.strictEqual("accIdRates" in tpl, false);
  }

  // Historical ACC ID snapshot stays readable without affecting active calculateEstimation
  const hist = readHistoricalAccIdSnapshot({
    accIdAmount: 750_000,
    accIdStatus: "CALCULATED",
    kondisiBerkas: "TIDAK ADA KTP",
    wilayahAccId: "DKI Jakarta",
  });
  assert.strictEqual(hist.hasHistoricalAccId, true);
  assert.strictEqual(hist.accIdAmount, 750_000);

  // cetak-skp remains ADMIN only (included in estimation breakdown, excluded from Messenger)
  assert.strictEqual(isAdminAccIdOrSkpComponent({ id: "cetak-skp", code: "ADM-04", name: "Proses dan ACC ID" }), true);
  const messengerComps = extractActiveEstimationTemplateComponents({ jenisKendaraan: "Mobil" }, DEFAULT_R4_ANNUAL_TEMPLATE);
  assert.strictEqual(messengerComps.some((c) => c.id === "cetak-skp"), false);

  // Backend validator rejects all retired Fase 2C write contracts with HTTP 400
  for (const badUpdate of [
    { accIdRates: { "DKI Jakarta": 750_000 } },
    { njkbMutasiMasuk: 150_000_000 },
    { njkbMutasiKeluar: 100_000_000 },
    {
      generalCostComponents: [
        { variableKey: "opsenBbnkb", isActive: true, nominalSourceMode: "percentage_njkb", defaultValue: 0, ratePercentage: 0.5, includesInTotal: true },
      ],
    },
    {
      generalCostComponents: [
        { variableKey: "opsenPkb", isActive: true, nominalSourceMode: "fixed", defaultValue: 50_000, ratePercentage: 10, includesInTotal: true },
      ],
    },
    {
      components: [
        { ...DEFAULT_R4_BBN_TEMPLATE.components[0], nominalSourceMode: "percentage_pkb", ratePercentage: 5 },
      ],
    },
  ]) {
    assert.throws(
      () => validateEstimationTemplateUpdate("template-bbn-r4", badUpdate, DEFAULT_R4_BBN_TEMPLATE),
      (err: any) => err?.statusCode === 400
    );
  }
});

test("4. Cross-Channel Parity (Engine, Simulation/Live Preview, BuatOrder Integration, Public Estimator)", async () => {
  const { server, baseUrl } = await new Promise<{ server: http.Server; baseUrl: string }>((resolve) => {
    const app = createApp();
    const srv = app.listen(0, "127.0.0.1", () => {
      const addr = srv.address() as { port: number };
      resolve({ server: srv, baseUrl: `http://127.0.0.1:${addr.port}` });
    });
  });

  try {
    pricingRepository.setProvider(new ApiPricingProvider(`${baseUrl}/api`));
    estimationStore.setBaseUrl(`${baseUrl}/api`);
    await Promise.all([pricingStore.initFromApi(), estimationStore.initFromBackend({ force: true })]);

    // Configure Balik Nama R4 & R2 with canonical customFormula on OPSEN BBNKB (`b2.njkbInput * 0.5 / 100`)
    const configureTemplate = (baseTpl: EstimationTemplateConfig, jasaFee: number): EstimationTemplateConfig => {
      const withFormula: EstimationTemplateConfig = {
        ...baseTpl,
        biayaJasa: jasaFee,
        opsenPkbNominal: 90_000,
        components: baseTpl.components.map((c) => {
          if (c.category === "JASA") return { ...c, defaultValue: jasaFee, isActive: true };
          if (c.id === "opsen-bbnkb") {
            return {
              ...c,
              isActive: true,
              includesInTotal: true,
              showInBreakdown: true,
              valueType: "formula",
              customFormula: createPercentageFormulaSpec("njkb", 0.5),
            };
          }
          if (c.id === "opsen-pkb") return { ...c, defaultValue: 90_000, isActive: true };
          return { ...c };
        }),
      };
      return syncGeneralCostComponentsToTemplate(withFormula, [
        { variableKey: "bbnkb", isActive: true, nominalSourceMode: "template_rule", defaultValue: 0, ratePercentage: 0, includesInTotal: true },
        { variableKey: "opsenBbnkb", isActive: true, nominalSourceMode: "template_rule", defaultValue: 0, ratePercentage: 0, includesInTotal: true },
        { variableKey: "pkb", isActive: true, nominalSourceMode: "template_rule", defaultValue: 0, ratePercentage: 0, includesInTotal: true },
        { variableKey: "opsenPkb", isActive: true, nominalSourceMode: "fixed", defaultValue: 90_000, ratePercentage: 0, includesInTotal: true },
        { variableKey: "swdkllj", isActive: true, nominalSourceMode: "fixed", defaultValue: withFormula.swdklljPokok, ratePercentage: 0, includesInTotal: true },
        { variableKey: "penerbitanStnk", isActive: true, nominalSourceMode: "fixed", defaultValue: withFormula.adminStnk ?? 0, ratePercentage: 0, includesInTotal: true },
        { variableKey: "penerbitanTnkb", isActive: true, nominalSourceMode: "fixed", defaultValue: withFormula.adminTnkb ?? 0, ratePercentage: 0, includesInTotal: true },
      ]);
    };

    const r4Tpl = configureTemplate(estimationStore.getTemplate("template-bbn-r4"), 750_000);
    const bbnSvc = db
      .prepare("SELECT * FROM services WHERE LOWER(nama_layanan) LIKE '%balik nama%' LIMIT 1")
      .get() as any;
    assert.ok(bbnSvc);

    // Override DB template directly in disposable test DB for parity verification
    estimationService.updateTemplate(
      r4Tpl.id,
      {
        biayaJasa: r4Tpl.biayaJasa,
        opsenPkbNominal: r4Tpl.opsenPkbNominal,
        components: r4Tpl.components,
        generalCostComponents: r4Tpl.generalCostComponents,
      },
      null
    );

    // Match pricing config for BBN Mobil on Jakarta Timur via canonical Fase 2B repository
    const existingCfg = dbPricingRepository.getAllServicePricing().find(
      (c) =>
        (String(c.serviceId || "").toLowerCase().includes("balik") ||
          String(c.serviceId || "").toLowerCase().includes("bbn") ||
          String(c.serviceName || "").toLowerCase().includes("balik")) &&
        c.samsatId === "samsat-jakarta-timur"
    );
    const cfgId = existingCfg?.id || "balik-nama:samsat-jakarta-timur";
    dbPricingRepository.upsertServicePricing(cfgId, {
      ...(existingCfg || {
        serviceId: "balik-nama",
        serviceName: bbnSvc.nama_layanan || "Balik Nama",
        samsatId: "samsat-jakarta-timur",
        wilayah: "Jakarta Timur",
      }),
      biayaJasa: 750_000,
      biayaJasaR4: 750_000,
      active: true,
      jasaR4Enabled: true,
      opsenPkb: {
        nominal: 90_000,
        nominalR2: 90_000,
        enabled: true,
        enabledR2: true,
        isGeneralNominalConfigured: true,
      },
    });

    const todayIso = new Date().toISOString().slice(0, 10);
    const pkbDasar = 1_500_000;
    const njkb = 160_000_000;

    // 1. Canonical Estimation Engine
    const engineRes = calculateEstimation(
      {
        pkbDasar,
        njkb,
        tanggalJatuhTempo: todayIso,
        tanggalEstimasi: todayIso,
        programSamsat: "NORMAL",
        freeBbn: false,
        wilayahAsal: "DKI Jakarta",
        wilayahTujuan: "DKI Jakarta",
      },
      r4Tpl
    );
    assert.strictEqual(engineRes.items.find((i) => i.id === "bbn")?.amount, 1_600_000);
    assert.strictEqual(engineRes.items.find((i) => i.id === "opsen-bbnkb")?.amount, 800_000);

    // 2. Simulasi Real-Time / Live Preview
    const simRes = buildVehicleSimulationResult({
      vehicle: "Mobil",
      serviceName: "Balik Nama",
      template: r4Tpl,
      samsatDraft: makeBaseSamsatDraft(r4Tpl.biayaJasa, 750_000),
      masterItems: [],
      simulationInput: {
        pkbDasar,
        njkb,
        tanggalJatuhTempo: todayIso,
        tanggalEstimasi: todayIso,
        programSamsat: "NORMAL",
        freeBbn: false,
        wilayahAsal: "DKI Jakarta",
        wilayahTujuan: "DKI Jakarta",
      },
    });
    assert.strictEqual(simRes.items.find((i) => i.id === "bbn")?.amount, 1_600_000);
    assert.strictEqual(simRes.items.find((i) => i.id === "opsen-bbnkb")?.amount, 800_000);
    assert.strictEqual(simRes.grandTotal, engineRes.totalEstimasi);

    // 3. Buat Order Integration (`buildOrderGeneralCostIntegration` + unrounded base sum)
    const rules = resolveGeneralCostRulesForVehicle({
      vehicleType: "Mobil",
      template: r4Tpl,
      hasExplicitPkbInput: true,
      calculatedPkbAmount: engineRes.totalPkb - (engineRes.items.find((i) => i.id === "opsen-pkb")?.amount ?? 0) - (engineRes.items.find((i) => i.id === "opsen-bbnkb")?.amount ?? 0),
      calculatedOpsenPkbAmount: 90_000,
      njkbInput: njkb,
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
    const integrated = buildOrderGeneralCostIntegration({
      vehicleType: "Mobil",
      template: r4Tpl,
      formFields: createInitialGeneralCostFormState(),
      rules,
      baseBreakdown,
    });
    const rawEngineTotal = engineRes.items.filter((i) => i.includesInTotal).reduce((s, i) => s + i.amount, 0);
    const buatOrderGrandTotal = roundUpByMultiple(rawEngineTotal + integrated.samsatDelta, r4Tpl.kelipatanPembulatan || 1000);
    assert.strictEqual(integrated.snapshotValues.opsenBbnkb, 800_000);
    assert.strictEqual(buatOrderGrandTotal, engineRes.totalEstimasi);

    // 4. Public Estimator (`calculatePublicOrderPricing`)
    const pubRes = calculatePublicOrderPricing({
      masterService: bbnSvc,
      officeAsal: { id: "samsat-jakarta-timur", name: "Jakarta Timur", wilayah: "DKI Jakarta" } as any,
      metodeLayanan: "Datang Langsung",
      tipeKendaraan: "Mobil",
      pkbDasar,
      njkb,
      freeBbn: false,
    });
    assert.strictEqual(pubRes.estimationResult?.items.find((i) => i.id === "bbn")?.amount, 1_600_000);
    assert.strictEqual(pubRes.estimationResult?.items.find((i) => i.id === "opsen-bbnkb")?.amount, 800_000);
    assert.strictEqual(pubRes.totalEstimasiAwal, engineRes.totalEstimasi);
  } finally {
    estimationService.resetTemplate("template-bbn-r4");
    (server as any).closeAllConnections?.();
    server.close();
  }
});

test("5. Realistic UI Save Pipeline (resolveTemplateGeneralCostComponents -> buildTemplateFromVehicleDraft -> validateEstimationTemplateUpdate -> HTTP PUT)", async () => {
  const buildAndAssertCleanPayload = (
    tpl: EstimationTemplateConfig,
    overrideGeneral?: GeneralCostComponentConfig[],
    overrideComponents?: EstimationTemplateConfig["components"]
  ) => {
    const genList = overrideGeneral ?? resolveTemplateGeneralCostComponents(tpl);
    const comps = overrideComponents ?? tpl.components.map((c) => ({ ...c }));
    const { template: built, error } = buildTemplateFromVehicleDraft(tpl, {
      koefDenda: String(Math.round((tpl.koefisienDenda ?? 0.48) * 100)),
      pembagiBulan: String(tpl.pembagiBulan ?? 12),
      kelipatanPembulatan: String(tpl.kelipatanPembulatan ?? 1000),
      swdklljPokok: String(tpl.swdklljPokok ?? 0),
      opsenPkbNominal: String(tpl.opsenPkbNominal ?? 0),
      dendaSwdkllj: String(tpl.dendaSwdklljPokok ?? 0),
      biayaCetakSkp: String(tpl.biayaCetakSkp ?? 0),
      adminStnk: String(tpl.adminStnk ?? (tpl.serviceType === "Tahunan" ? 0 : tpl.vehicleType === "Mobil" ? 200_000 : 100_000)),
      adminTnkb: String(tpl.adminTnkb ?? (tpl.serviceType === "Tahunan" ? 0 : tpl.vehicleType === "Mobil" ? 100_000 : 60_000)),
      components: comps,
      generalCostComponents: genList,
      savedIncludesInTotal: {},
    });

    assert.strictEqual(error, undefined, `Build failed for ${tpl.id}: ${error}`);
    assert.ok(built, `Payload must exist for ${tpl.id}`);

    // No retired fields, no percentage modes, no ratePercentage > 0 in final payload
    assert.strictEqual("accIdRates" in built, false);
    assert.strictEqual("njkbMutasiMasuk" in built, false);
    assert.strictEqual("njkbMutasiKeluar" in built, false);
    for (const c of built.components) {
      assert.notStrictEqual(c.nominalSourceMode, "percentage_pkb", `Component ${c.id} leaked percentage_pkb`);
      assert.notStrictEqual(c.nominalSourceMode, "percentage_njkb", `Component ${c.id} leaked percentage_njkb`);
      assert.ok((c.ratePercentage ?? 0) <= 0, `Component ${c.id} leaked ratePercentage=${c.ratePercentage}`);
    }
    for (const g of built.generalCostComponents || []) {
      assert.notStrictEqual(g.nominalSourceMode, "percentage_pkb", `General ${g.variableKey} leaked percentage_pkb`);
      assert.notStrictEqual(g.nominalSourceMode, "percentage_njkb", `General ${g.variableKey} leaked percentage_njkb`);
      assert.ok((g.ratePercentage ?? 0) <= 0, `General ${g.variableKey} leaked ratePercentage=${g.ratePercentage}`);
    }

    // Validator accepts payload directly without throwing HTTP 400
    const validated = validateEstimationTemplateUpdate(tpl.id, built, tpl);
    assert.ok(validated);
    return built;
  };

  // A. Default templates: BBN R2, BBN R4, Mutasi AS/LD R2 & R4, and Annual R4 (cetak-skp check)
  for (const tpl of [
    DEFAULT_R2_BBN_TEMPLATE,
    DEFAULT_R4_BBN_TEMPLATE,
    DEFAULT_R2_MUTASI_AS_TEMPLATE,
    DEFAULT_R4_MUTASI_AS_TEMPLATE,
    DEFAULT_R2_MUTASI_LD_TEMPLATE,
    DEFAULT_R4_MUTASI_LD_TEMPLATE,
    DEFAULT_R4_ANNUAL_TEMPLATE,
  ]) {
    const beforePaid = calculateEstimation(
      {
        pkbDasar: 1_500_000,
        njkb: 150_000_000,
        tanggalJatuhTempo: "2025-05-01",
        tanggalEstimasi: "2026-06-01",
        programSamsat: "NORMAL",
        freeBbn: false,
      },
      tpl
    );
    const built = buildAndAssertCleanPayload(tpl);
    const afterPaid = calculateEstimation(
      {
        pkbDasar: 1_500_000,
        njkb: 150_000_000,
        tanggalJatuhTempo: "2025-05-01",
        tanggalEstimasi: "2026-06-01",
        programSamsat: "NORMAL",
        freeBbn: false,
      },
      built
    );
    assert.strictEqual(afterPaid.totalEstimasi, beforePaid.totalEstimasi, `Calculation drifted for ${tpl.id}`);
    if (tpl.id === DEFAULT_R4_ANNUAL_TEMPLATE.id) {
      assert.strictEqual(afterPaid.items.find((i) => i.id === "cetak-skp")?.amount, 100_000);
    }
  }

  // B. Template with legacy generalCostComponents (`percentage_njkb`, `percentage_pkb`, `ratePercentage > 0`)
  const legacyGen: GeneralCostComponentConfig[] = [
    { variableKey: "bbnkb", isActive: true, nominalSourceMode: "percentage_njkb", defaultValue: 0, ratePercentage: 1, includesInTotal: true },
    { variableKey: "opsenBbnkb", isActive: true, nominalSourceMode: "percentage_njkb", defaultValue: 0, ratePercentage: 0.5, includesInTotal: true },
    { variableKey: "pkb", isActive: true, nominalSourceMode: "template_rule", defaultValue: 0, ratePercentage: 0, includesInTotal: true },
    { variableKey: "opsenPkb", isActive: true, nominalSourceMode: "percentage_pkb", defaultValue: 0, ratePercentage: 25, includesInTotal: true },
    { variableKey: "swdkllj", isActive: true, nominalSourceMode: "fixed", defaultValue: 205_000, ratePercentage: 0, includesInTotal: true },
    { variableKey: "penerbitanStnk", isActive: true, nominalSourceMode: "fixed", defaultValue: 200_000, ratePercentage: 0, includesInTotal: true },
    { variableKey: "penerbitanTnkb", isActive: true, nominalSourceMode: "fixed", defaultValue: 100_000, ratePercentage: 0, includesInTotal: true },
  ];
  const migratedBuilt = buildAndAssertCleanPayload(DEFAULT_R4_BBN_TEMPLATE, legacyGen);
  assert.ok(migratedBuilt.components.find((c) => c.id === "bbn")?.customFormula);
  assert.ok(migratedBuilt.components.find((c) => c.id === "opsen-bbnkb")?.customFormula);
  assert.ok(migratedBuilt.components.find((c) => c.id === "opsen-pkb")?.customFormula);

  const legacyFixtureEval = calculateEstimation(
    {
      pkbDasar: 2_000_000,
      njkb: 180_000_000,
      tanggalJatuhTempo: "2026-06-01",
      tanggalEstimasi: "2026-06-01",
      programSamsat: "NORMAL",
      freeBbn: false,
    },
    { ...DEFAULT_R4_BBN_TEMPLATE, generalCostComponents: legacyGen }
  );
  const migratedEval = calculateEstimation(
    {
      pkbDasar: 2_000_000,
      njkb: 180_000_000,
      tanggalJatuhTempo: "2026-06-01",
      tanggalEstimasi: "2026-06-01",
      programSamsat: "NORMAL",
      freeBbn: false,
    },
    migratedBuilt
  );
  assert.strictEqual(migratedEval.totalEstimasi, legacyFixtureEval.totalEstimasi);

  // Legacy reader still reads historical percentage config accurately
  assert.strictEqual(
    resolveGeneralComponentModeNominal({
      config: legacyGen[1],
      pkbBasis: 2_000_000,
      njkbBasis: 180_000_000,
    }),
    900_000
  );

  // C. Template with canonical customFormula + real HTTP PUT /api/estimation/templates/:id
  const canonicalCustomComps = DEFAULT_R2_BBN_TEMPLATE.components.map((c) =>
    c.id === "opsen-bbnkb"
      ? {
          ...c,
          isActive: true,
          valueType: "formula" as const,
          customFormula: createPercentageFormulaSpec("njkb", 0.5),
        }
      : { ...c }
  );
  const canonicalBuiltR2 = buildAndAssertCleanPayload(
    DEFAULT_R2_BBN_TEMPLATE,
    resolveTemplateGeneralCostComponents({
      ...DEFAULT_R2_BBN_TEMPLATE,
      components: canonicalCustomComps,
    }),
    canonicalCustomComps
  );

  const { server, baseUrl } = await new Promise<{ server: http.Server; baseUrl: string }>((resolve) => {
    const app = createApp();
    const srv = app.listen(0, "127.0.0.1", () => {
      const addr = srv.address() as { port: number };
      resolve({ server: srv, baseUrl: `http://127.0.0.1:${addr.port}` });
    });
  });

  try {
    const loginRes = await fetch(`${baseUrl}/api/auth/login`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ email: "svp@birojasa.com", password: "admin123" }),
    });
    assert.strictEqual(loginRes.status, 200);
    const loginJson = (await loginRes.json()) as any;
    const token = loginJson?.data?.token || loginJson?.token;
    assert.ok(token);

    for (const [id, payload] of [
      [DEFAULT_R2_BBN_TEMPLATE.id, canonicalBuiltR2],
      [DEFAULT_R4_BBN_TEMPLATE.id, migratedBuilt],
      [DEFAULT_R2_MUTASI_AS_TEMPLATE.id, buildAndAssertCleanPayload(DEFAULT_R2_MUTASI_AS_TEMPLATE)],
      [DEFAULT_R4_MUTASI_LD_TEMPLATE.id, buildAndAssertCleanPayload(DEFAULT_R4_MUTASI_LD_TEMPLATE)],
    ] as const) {
      const putRes = await fetch(`${baseUrl}/api/estimation/templates/${encodeURIComponent(id)}`, {
        method: "PUT",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify(payload),
      });
      assert.strictEqual(putRes.status, 200, `HTTP PUT rejected ${id}`);
    }
  } finally {
    estimationService.resetAllTemplates(null);
    (server as any).closeAllConnections?.();
    server.close();
  }
});
