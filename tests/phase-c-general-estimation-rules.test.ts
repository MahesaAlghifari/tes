import test, { before, after } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import http from "node:http";

import { createApp } from "../server/src/app";
import { estimationService } from "../server/src/services/estimationService";
import { dbPricingRepository } from "../server/src/repositories/dbPricingRepository";
import { estimationStore } from "../src/app/data/estimationStore";
import { pricingStore } from "../src/app/data/pricingStore";
import { pricingRepository, IPricingDataProvider } from "../src/data/repositories/pricingRepository";
import { ApiPricingProvider } from "../src/data/api/apiPricingProvider";
import {
  buildTemplateFromVehicleDraft,
  executeGeneralRulesSave,
  GENERAL_SECTIONS,
} from "../src/app/components/BiayaLayanan";
import {
  DEFAULT_R2_ANNUAL_TEMPLATE,
  DEFAULT_R4_ANNUAL_TEMPLATE,
  DEFAULT_R2_BBN_TEMPLATE,
  DEFAULT_R4_BBN_TEMPLATE,
} from "../src/domain/estimation/defaultTemplates";
import {
  buildVehicleEstimationSummary,
  buildVehicleSimulationResult,
  GENERAL_COMPONENT_ORDER,
  resolveGeneralComponentModeNominal,
  resolveTemplateGeneralCostComponents,
  syncGeneralCostComponentsToTemplate,
} from "../src/domain/estimation/generalRulesHelpers";
import { resolveGeneralCostRulesForVehicle } from "../src/domain/order/generalCostVariables";
import { EstimationTemplateConfig, GeneralCostComponentConfig } from "../src/domain/estimation/types";
import { SamsatCostItem } from "../src/domain/pricing/types";

const ROOT = process.cwd();
const BIAYA_LAYANAN_PATH = path.join(ROOT, "src/app/components/BiayaLayanan.tsx");
const WORKSPACE_CAT_PATH = path.join(ROOT, "src/app/components/estimation/WorkspaceCategoryPanels.tsx");
const WORKSPACE_SIM_PATH = path.join(ROOT, "src/app/components/estimation/WorkspaceSimulationPanel.tsx");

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

test("PHASE C: 5-Tab General Rules, 7 Components in estimation_templates, OPSEN/SWDKLLJ Independence, Simulation & Rollback (Isolated DB)", async (t) => {
  await t.test("C1. Workspace Opsi D V9 replaces old modal while keeping canonical sections, OPSEN wiring, and zero biayaData[0] dependency", () => {
    assert.strictEqual(GENERAL_SECTIONS.length, 5);
    assert.deepStrictEqual(
      GENERAL_SECTIONS.map((s) => s.id),
      ["parameter", "komponen-general", "mutasi-masuk", "mutasi-keluar", "ringkasan"]
    );

    const catSrc = fs.readFileSync(WORKSPACE_CAT_PATH, "utf8");
    const simSrc = fs.readFileSync(WORKSPACE_SIM_PATH, "utf8");
    const biayaSrc = fs.readFileSync(BIAYA_LAYANAN_PATH, "utf8");

    assert.match(catSrc, /data-b1-no-toggle="true"/);
    assert.doesNotMatch(catSrc, /switch-general-/);
    assert.match(biayaSrc, /g\.variableKey === mappedVarKey \? \{ \.\.\.g, isActive: nextActive \}/);
    assert.match(catSrc, /A3\. Master Nominal/);
    assert.match(simSrc, /general-simulation-panel/);
    assert.doesNotMatch(biayaSrc, /biayaData\[0\]/);
  });

  await t.test("C2. 7 general cost components metadata & all nominal modes (manual, fixed, percentage_pkb, percentage_njkb, template_rule)", () => {
    const resolvedR4 = resolveTemplateGeneralCostComponents(DEFAULT_R4_ANNUAL_TEMPLATE);
    assert.strictEqual(resolvedR4.length, 7);
    assert.deepStrictEqual(
      resolvedR4.map((g) => g.variableKey),
      [...GENERAL_COMPONENT_ORDER]
    );

    const modeMatrix: GeneralCostComponentConfig[] = [
      { variableKey: "bbnkb", isActive: true, nominalSourceMode: "percentage_njkb", defaultValue: 0, ratePercentage: 1, includesInTotal: true },
      { variableKey: "opsenBbnkb", isActive: true, nominalSourceMode: "percentage_pkb", defaultValue: 0, ratePercentage: 20, includesInTotal: true },
      { variableKey: "pkb", isActive: true, nominalSourceMode: "template_rule", defaultValue: 200000, ratePercentage: 0, includesInTotal: true },
      { variableKey: "opsenPkb", isActive: true, nominalSourceMode: "fixed", defaultValue: 85000, ratePercentage: 0, includesInTotal: true },
      { variableKey: "swdkllj", isActive: true, nominalSourceMode: "fixed", defaultValue: 143000, ratePercentage: 0, includesInTotal: true },
      { variableKey: "penerbitanStnk", isActive: true, nominalSourceMode: "manual", defaultValue: 200000, ratePercentage: 0, includesInTotal: true },
      { variableKey: "penerbitanTnkb", isActive: true, nominalSourceMode: "fixed", defaultValue: 100000, ratePercentage: 0, includesInTotal: false },
    ];

    assert.strictEqual(
      resolveGeneralComponentModeNominal({ config: modeMatrix[0], pkbBasis: 1_500_000, njkbBasis: 120_000_000 }),
      1_200_000
    );
    assert.strictEqual(
      resolveGeneralComponentModeNominal({ config: modeMatrix[1], pkbBasis: 1_500_000, njkbBasis: 120_000_000 }),
      300_000
    );
    assert.strictEqual(
      resolveGeneralComponentModeNominal({ config: modeMatrix[2], pkbBasis: 1_500_000, templateFallbackAmount: 200_000 }),
      200_000
    );
    assert.strictEqual(
      resolveGeneralComponentModeNominal({ config: modeMatrix[3], pkbBasis: 1_500_000 }),
      85_000
    );
    assert.strictEqual(
      resolveGeneralComponentModeNominal({ config: modeMatrix[5], pkbBasis: 1_500_000 }),
      null,
      "manual mode must resolve to null (UNCONFIGURED) until manual input"
    );

    const syncedTpl: EstimationTemplateConfig = syncGeneralCostComponentsToTemplate(
      { ...DEFAULT_R4_BBN_TEMPLATE, njkbMutasiMasuk: 120_000_000 },
      modeMatrix
    );
    const rules = resolveGeneralCostRulesForVehicle({
      vehicleType: "Mobil",
      template: syncedTpl,
      calculatedPkbAmount: 1_500_000,
      hasExplicitPkbInput: true,
    });

    assert.strictEqual(rules.bbnkb.configuredAmount, 1_200_000);
    assert.strictEqual(rules.opsenBbnkb.configuredAmount, 300_000);
    assert.strictEqual(rules.opsenPkb.configuredAmount, 85_000);
    assert.strictEqual(rules.swdkllj.configuredAmount, 143_000);
    assert.strictEqual(rules.penerbitanStnk.status, "UNCONFIGURED");
    assert.strictEqual(rules.penerbitanTnkb.includesInTotal, false);
    assert.strictEqual(rules.penerbitanTnkb.configuredAmount, 0);
  });

  await t.test("C3. OPSEN PKB, OPSEN BBNKB, and SWDKLLJ remain completely independent without shadow mirroring", () => {
    // 1. Disabling OPSEN PKB in summary must NOT disable SWDKLLJ Pokok or alter OPSEN BBNKB
    const generalComps: GeneralCostComponentConfig[] = [
      { variableKey: "bbnkb", isActive: false, nominalSourceMode: "manual", defaultValue: 0, ratePercentage: 0, includesInTotal: true },
      { variableKey: "opsenBbnkb", isActive: true, nominalSourceMode: "fixed", defaultValue: 65000, ratePercentage: 0, includesInTotal: true },
      { variableKey: "pkb", isActive: true, nominalSourceMode: "template_rule", defaultValue: 0, ratePercentage: 0, includesInTotal: true },
      { variableKey: "opsenPkb", isActive: false, nominalSourceMode: "fixed", defaultValue: 0, ratePercentage: 0, includesInTotal: true },
      { variableKey: "swdkllj", isActive: true, nominalSourceMode: "fixed", defaultValue: 143000, ratePercentage: 0, includesInTotal: true },
      { variableKey: "penerbitanStnk", isActive: false, nominalSourceMode: "manual", defaultValue: 0, ratePercentage: 0, includesInTotal: true },
      { variableKey: "penerbitanTnkb", isActive: false, nominalSourceMode: "manual", defaultValue: 0, ratePercentage: 0, includesInTotal: true },
    ];

    const summary = buildVehicleEstimationSummary({
      vehicle: "Mobil",
      serviceName: "Perpanjangan 1 Tahun",
      supportsAdminStnkTnkb: false,
      vehicleDraft: {
        swdklljPokok: "143000",
        opsenPkbNominal: "0",
        biayaCetakSkp: "0",
        adminStnk: "0",
        adminTnkb: "0",
        components: DEFAULT_R4_ANNUAL_TEMPLATE.components.map((c) => ({ ...c })),
        generalCostComponents: generalComps,
      },
      samsatDraft: {
        biayaJasaR2: "150000",
        jasaR2Enabled: true,
        biayaJasaR4: "300000",
        jasaR4Enabled: true,
        biayaKhususR2: "0",
        khususR2Enabled: false,
        biayaKhususR4: "0",
        khususR4Enabled: false,
        biayaAntarJemput: "50000",
        antarJemputEnabled: true,
        antarJemputIncludesInTotal: true,
        antarJemputMode: "Antar & Jemput",
        opsenR2Enabled: false,
        opsenR4Enabled: false,
        swdklljEnabled: true,
        biayaLainnya: [],
        selectedComponents: {},
        selectedComponentsR2: {},
        componentIncludesInTotal: {},
      },
      masterItems: [],
    });

    const swdItem = summary.activeItems.find((i) => i.id === "swdkllj-pokok");
    const opsenPkbItem = summary.activeItems.find((i) => i.id === "opsen-pkb");
    const opsenBbnItem = summary.activeItems.find((i) => i.id === "opsen-bbnkb");
    assert.ok(swdItem, "SWDKLLJ must stay active even when OPSEN PKB is disabled");
    assert.strictEqual(swdItem.nominal, 143000);
    assert.strictEqual(opsenPkbItem, undefined, "Disabled OPSEN PKB must stay inactive");
    assert.ok(opsenBbnItem, "Active OPSEN BBNKB must stay independent of OPSEN PKB & SWDKLLJ");
    assert.strictEqual(opsenBbnItem.nominal, 65000);

    // 2. Repository batchReplicateServicePricing must NOT overwrite swdkllj when opsenPkbNominal = 0
    const samsatId = "samsat-jakarta-timur";
    const serviceId = "svc-perp-1th";
    const initialCfg: any = {
      id: `${serviceId}:${samsatId}`,
      serviceId,
      serviceName: "Perpanjangan 1 Tahun",
      samsatId,
      wilayah: "Jakarta Timur",
      biayaJasa: 250000,
      biayaJasaLengkap: 250000,
      biayaJasaR4: 250000,
      biayaJasaR2: 150000,
      biayaAntarJemput: 50000,
      antarJemputEnabled: true,
      swdkllj: { nominal: 143000, enabled: true },
      opsenPkb: { nominal: 0, enabled: false },
      components: [],
    };
    dbPricingRepository.upsertServicePricing(initialCfg.id, initialCfg);

    dbPricingRepository.batchReplicateServicePricing({
      serviceId,
      serviceName: "Perpanjangan 1 Tahun",
      sourceConfig: {
        opsenPkb: { nominal: 0, nominalR2: 0, enabled: false, enabledR2: false, isGeneralNominalConfigured: true },
      },
      scope: {
        applyBiayaLayanan: false,
        applyBiayaTambahan: false,
        applyKomponenSamsat: true,
        applyBiayaLainnya: false,
        applyAturanEstimasi: true,
      },
      overridePolicy: "PRESERVE_EXISTING_CUSTOM",
    });

    const reloaded = dbPricingRepository.getAllServicePricing().find(
      (c) => c.serviceId === serviceId && c.samsatId === samsatId
    ) as any;
    assert.ok(reloaded);
    assert.strictEqual(reloaded.swdkllj.nominal, 143000, "SWDKLLJ must not be overwritten to 0 by OPSEN PKB");
    assert.strictEqual(reloaded.swdkllj.enabled, true, "SWDKLLJ enabled flag must remain true");
    assert.strictEqual(reloaded.opsenPkb.nominal, 0);
    assert.strictEqual(reloaded.opsenPkb.enabled, false);

    // 3. pricingStore.calculateOrderCost does not leak swdkllj into opsenPkb when opsenPkb is disabled
    const prevProvider = (pricingRepository as any).provider;
    const perp1Config = {
      id: "cfg-perp1-jkt",
      serviceId: "perpanjangan-1-tahun",
      serviceName: "Perpanjangan 1 Tahun",
      samsatId: "samsat-jakarta-timur",
      wilayah: "Jakarta Timur",
      biayaJasa: 250000,
      biayaJasaR4: 250000,
      jasaR4Enabled: true,
      biayaAntarJemput: 50000,
      antarJemputEnabled: true,
      swdkllj: { nominal: 143000, enabled: true },
      opsenPkb: { nominal: 0, enabled: false, isGeneralNominalConfigured: true },
      components: [],
      active: true,
    } as any;
    const mockProvider: IPricingDataProvider = {
      getSamsatItems: () => [],
      getSamsatItemById: () => undefined,
      updateSamsatItem: () => true,
      addSamsatItem: () => {
        throw new Error("Unused");
      },
      getServiceConfigs: () => [perp1Config],
      subscribe: () => () => {},
      hasSynced: () => true,
    };
    pricingRepository.setProvider(mockProvider);
    pricingStore.syncFromRepository({ skipOperationalFetch: true });
    try {
      const snap = pricingStore.calculateOrderCost({
        serviceName: "Perpanjangan 1 Tahun",
        wilayahSamsat: "Jakarta Timur",
        metodeLayanan: "Datang Langsung",
        vehicleType: "Mobil",
        pkb: 1_000_000,
        swdkllj: 143_000,
      });
      assert.strictEqual(snap.opsenPkb, 0);
      assert.strictEqual(snap.swdkllj, 143_000);
    } finally {
      pricingRepository.setProvider(prevProvider);
      pricingStore.syncFromRepository({ skipOperationalFetch: true });
    }
  });

  await t.test("C4. Live R2 and R4 simulation produces consistent totals & breakdowns without biayaData[0]", () => {
    const r2Tpl = syncGeneralCostComponentsToTemplate(
      { ...DEFAULT_R2_ANNUAL_TEMPLATE, opsenPkbNominal: 40000 },
      [
        { variableKey: "bbnkb", isActive: false, nominalSourceMode: "manual", defaultValue: 0, ratePercentage: 0, includesInTotal: true },
        { variableKey: "opsenBbnkb", isActive: false, nominalSourceMode: "manual", defaultValue: 0, ratePercentage: 0, includesInTotal: true },
        { variableKey: "pkb", isActive: true, nominalSourceMode: "template_rule", defaultValue: 0, ratePercentage: 0, includesInTotal: true },
        { variableKey: "opsenPkb", isActive: true, nominalSourceMode: "fixed", defaultValue: 40000, ratePercentage: 0, includesInTotal: true },
        { variableKey: "swdkllj", isActive: true, nominalSourceMode: "fixed", defaultValue: 35000, ratePercentage: 0, includesInTotal: true },
        { variableKey: "penerbitanStnk", isActive: false, nominalSourceMode: "manual", defaultValue: 0, ratePercentage: 0, includesInTotal: true },
        { variableKey: "penerbitanTnkb", isActive: false, nominalSourceMode: "manual", defaultValue: 0, ratePercentage: 0, includesInTotal: true },
      ]
    );
    const r4Tpl = syncGeneralCostComponentsToTemplate(
      { ...DEFAULT_R4_BBN_TEMPLATE, njkbMutasiMasuk: 100_000_000, opsenPkbNominal: 120000 },
      [
        { variableKey: "bbnkb", isActive: true, nominalSourceMode: "percentage_njkb", defaultValue: 0, ratePercentage: 1, includesInTotal: true },
        { variableKey: "opsenBbnkb", isActive: true, nominalSourceMode: "percentage_njkb", defaultValue: 0, ratePercentage: 0.5, includesInTotal: true },
        { variableKey: "pkb", isActive: true, nominalSourceMode: "template_rule", defaultValue: 0, ratePercentage: 0, includesInTotal: true },
        { variableKey: "opsenPkb", isActive: true, nominalSourceMode: "fixed", defaultValue: 120000, ratePercentage: 0, includesInTotal: true },
        { variableKey: "swdkllj", isActive: true, nominalSourceMode: "fixed", defaultValue: 143000, ratePercentage: 0, includesInTotal: true },
        { variableKey: "penerbitanStnk", isActive: true, nominalSourceMode: "fixed", defaultValue: 200000, ratePercentage: 0, includesInTotal: true },
        { variableKey: "penerbitanTnkb", isActive: true, nominalSourceMode: "fixed", defaultValue: 100000, ratePercentage: 0, includesInTotal: false },
      ]
    );

    const samsatDraft = {
      biayaJasaR2: "150000",
      jasaR2Enabled: true,
      biayaJasaR4: "450000",
      jasaR4Enabled: true,
      biayaKhususR2: "0",
      khususR2Enabled: false,
      biayaKhususR4: "0",
      khususR4Enabled: false,
      biayaAntarJemput: "50000",
      antarJemputEnabled: true,
      antarJemputIncludesInTotal: true,
      antarJemputMode: "Antar & Jemput",
      opsenR2Enabled: true,
      opsenR4Enabled: true,
      biayaLainnya: [],
      selectedComponents: {},
      selectedComponentsR2: {},
      componentIncludesInTotal: {},
    };

    const simR2 = buildVehicleSimulationResult({
      vehicle: "Motor",
      serviceName: "Perpanjangan 1 Tahun",
      template: r2Tpl,
      samsatDraft,
      masterItems: [],
      simulationInput: {
        pkbDasar: 250_000,
        njkb: 0,
        tanggalJatuhTempo: "2026-11-29",
        tanggalEstimasi: "2026-11-29",
        programSamsat: "NORMAL",
      },
    });
    const simR4 = buildVehicleSimulationResult({
      vehicle: "Mobil",
      serviceName: "Balik Nama (BBN)",
      template: r4Tpl,
      samsatDraft,
      masterItems: [],
      simulationInput: {
        pkbDasar: 2_000_000,
        njkb: 100_000_000,
        tanggalJatuhTempo: "2026-11-29",
        tanggalEstimasi: "2026-11-29",
        programSamsat: "NORMAL",
      },
    });

    const expectedR2Total = simR2.items
      .filter((i) => i.includesInTotal)
      .reduce((s, i) => s + i.amount, 0);
    assert.strictEqual(simR2.grandTotal, expectedR2Total);
    assert.ok(simR2.items.some((i) => i.id === "opsen-pkb" && i.amount === 40000));
    assert.ok(simR2.items.some((i) => i.id === "swdkllj-pajak-baru" && i.amount === 35000));

    const expectedR4Total = simR4.items
      .filter((i) => i.includesInTotal)
      .reduce((s, i) => s + i.amount, 0);
    assert.strictEqual(simR4.grandTotal, expectedR4Total);
    assert.ok(
      simR4.items.some((i) => (i.id === "opsen-bbnkb" || i.id === "general-opsenBbnkb") && i.amount === 500_000)
    );
    const tnkbSim = simR4.items.find((i) => i.id === "admin-tnkb");
    assert.ok(tnkbSim && tnkbSim.includesInTotal === false, "TNKB with includesInTotal=false must stay excluded from total");
  });

  await t.test("C5. Save & reload persistence of 7 general components in SQLite estimation_templates", async () => {
    const prevAuth = process.env.AUTH_TOKEN;
    process.env.AUTH_TOKEN = authToken;
    estimationStore.setBaseUrl(`${baseUrl}/api`);
    estimationStore.resetLocalToCanonicalDefaultsForTest();

    try {
      await estimationStore.initFromBackend({ force: true });
      const baseR4 = estimationStore.getTemplate("template-bbn-r4");
      const customGeneral: GeneralCostComponentConfig[] = [
        { variableKey: "bbnkb", isActive: false, nominalSourceMode: "manual", defaultValue: 0, ratePercentage: 0, includesInTotal: true },
        { variableKey: "opsenBbnkb", isActive: true, nominalSourceMode: "fixed", defaultValue: 175000, ratePercentage: 0, includesInTotal: false },
        { variableKey: "pkb", isActive: true, nominalSourceMode: "template_rule", defaultValue: 0, ratePercentage: 0, includesInTotal: true },
        { variableKey: "opsenPkb", isActive: true, nominalSourceMode: "fixed", defaultValue: 95000, ratePercentage: 0, includesInTotal: true },
        { variableKey: "swdkllj", isActive: true, nominalSourceMode: "fixed", defaultValue: 145000, ratePercentage: 0, includesInTotal: true },
        { variableKey: "penerbitanStnk", isActive: true, nominalSourceMode: "fixed", defaultValue: 200000, ratePercentage: 0, includesInTotal: true },
        { variableKey: "penerbitanTnkb", isActive: true, nominalSourceMode: "fixed", defaultValue: 100000, ratePercentage: 0, includesInTotal: true },
      ];

      const { template: builtR4, error } = buildTemplateFromVehicleDraft(baseR4, {
        koefDenda: "48",
        pembagiBulan: "12",
        kelipatanPembulatan: "1000",
        swdklljPokok: "145000",
        opsenPkbNominal: "95000",
        dendaSwdkllj: "100000",
        biayaCetakSkp: "0",
        adminStnk: "200000",
        adminTnkb: "100000",
        components: baseR4.components.map((c) =>
          c.id === "opsen-bbnkb"
            ? {
                ...c,
                isActive: true,
                includesInTotal: false,
                valueType: "formula" as const,
                customFormula: {
                  primary: { section: "B2" as const, variableKey: "b2.njkbInput" },
                  steps: [
                    { op: "*" as const, section: "FIXED" as const, variableKey: "", fixedValue: 0.25 },
                    { op: "/" as const, section: "FIXED" as const, variableKey: "", fixedValue: 100 },
                  ],
                },
              }
            : { ...c }
        ),
        generalCostComponents: customGeneral,
        savedIncludesInTotal: {},
      });
      assert.strictEqual(error, undefined);
      assert.ok(builtR4);

      const putRes = await fetch(`${baseUrl}/api/estimation/templates/${encodeURIComponent(builtR4.id)}`, {
        method: "PUT",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${authToken}`,
        },
        body: JSON.stringify(builtR4),
      });
      assert.strictEqual(putRes.status, 200);

      // Simulate full reload from DB
      estimationStore.resetLocalToCanonicalDefaultsForTest();
      await estimationStore.initFromBackend({ force: true });
      const reloaded = estimationStore.getTemplate("template-bbn-r4");
      assert.strictEqual(reloaded.opsenPkbNominal, 95000);
      assert.strictEqual(reloaded.swdklljPokok, 145000);
      assert.ok(Array.isArray(reloaded.generalCostComponents));
      assert.strictEqual(reloaded.generalCostComponents!.length, 7);
      const reloadedOpsenBbnComp = reloaded.components.find((c) => c.id === "opsen-bbnkb")!;
      assert.strictEqual(reloadedOpsenBbnComp.isActive, true);
      assert.strictEqual(reloadedOpsenBbnComp.includesInTotal, false);
      assert.ok(reloadedOpsenBbnComp.customFormula);

      // Validation check: reject retired percentage write & invalid mode
      const retiredPctRes = await fetch(`${baseUrl}/api/estimation/templates/${encodeURIComponent(builtR4.id)}`, {
        method: "PUT",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${authToken}`,
        },
        body: JSON.stringify({
          generalCostComponents: [
            { variableKey: "opsenBbnkb", isActive: true, nominalSourceMode: "percentage_njkb", defaultValue: 0, ratePercentage: 0.25, includesInTotal: true },
          ],
        }),
      });
      assert.strictEqual(retiredPctRes.status, 400);

      const invalidRes = await fetch(`${baseUrl}/api/estimation/templates/${encodeURIComponent(builtR4.id)}`, {
        method: "PUT",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${authToken}`,
        },
        body: JSON.stringify({
          generalCostComponents: [
            { ...customGeneral[0], nominalSourceMode: "invalid_mode" },
          ],
        }),
      });
      assert.strictEqual(invalidRes.status, 400);
    } finally {
      estimationService.resetTemplate("template-bbn-r4");
      process.env.AUTH_TOKEN = prevAuth;
    }
  });

  await t.test("C6. Multi-target save failure rolls back ALL earlier targets (SQLite templates & Mutasi national prices)", async () => {
    const dbTemplates = new Map<string, EstimationTemplateConfig>([
      [DEFAULT_R4_ANNUAL_TEMPLATE.id, { ...DEFAULT_R4_ANNUAL_TEMPLATE, swdklljPokok: 143000, opsenPkbNominal: 0 }],
      [DEFAULT_R2_ANNUAL_TEMPLATE.id, { ...DEFAULT_R2_ANNUAL_TEMPLATE, swdklljPokok: 35000, opsenPkbNominal: 0 }],
    ]);
    const dbNational = new Map<string, SamsatCostItem>([
      ["mutasi-cf", { id: "mutasi-cf", code: "MK-01", name: "Cek Fisik", category: "Mutasi Keluar", basePrice: 75000, basePriceR2: 45000, isActive: true, isActiveR2: true }],
      ["mutasi-fiskal", { id: "mutasi-fiskal", code: "MK-02", name: "Fiskal", category: "Mutasi Keluar", basePrice: 100000, basePriceR2: 60000, isActive: true, isActiveR2: true }],
    ]);

    const makeDraft = (tpl: EstimationTemplateConfig, newOpsen: string, newSwd: string) => ({
      koefDenda: "48",
      pembagiBulan: "12",
      kelipatanPembulatan: "1000",
      swdklljPokok: newSwd,
      opsenPkbNominal: newOpsen,
      njkbMutasiMasuk: "0",
      njkbMutasiKeluar: "0",
      dendaSwdkllj: "100000",
      biayaCetakSkp: "100000",
      adminStnk: "0",
      adminTnkb: "0",
      components: tpl.components.map((c) => ({ ...c })),
      generalCostComponents: resolveTemplateGeneralCostComponents(tpl),
      savedIncludesInTotal: {},
    });

    // Case 1: Motor template fails -> Mobil template must roll back
    const resMotorFail = await executeGeneralRulesSave({
      currentLayanan: "Perpanjangan 1 Tahun",
      mobilBaseTemplate: dbTemplates.get(DEFAULT_R4_ANNUAL_TEMPLATE.id)!,
      motorBaseTemplate: dbTemplates.get(DEFAULT_R2_ANNUAL_TEMPLATE.id)!,
      mobilDraft: makeDraft(dbTemplates.get(DEFAULT_R4_ANNUAL_TEMPLATE.id)!, "111000", "143000"),
      motorDraft: makeDraft(dbTemplates.get(DEFAULT_R2_ANNUAL_TEMPLATE.id)!, "55000", "35000"),
      selectedComponents: {},
      deps: {
        updateTemplateAsync: async (tpl) => {
          if (tpl.id === DEFAULT_R2_ANNUAL_TEMPLATE.id && tpl.opsenPkbNominal === 55000) {
            return { success: false, error: "Simulated Motor DB error" };
          }
          dbTemplates.set(tpl.id, tpl);
          return { success: true, template: tpl };
        },
        applyConfigToAllSamsats: async () => ({ updatedCount: 1 }),
      },
    });

    assert.strictEqual(resMotorFail.success, false);
    assert.strictEqual(resMotorFail.shouldCloseModal, false);
    assert.strictEqual(resMotorFail.rolledBack, true);
    assert.strictEqual(dbTemplates.get(DEFAULT_R4_ANNUAL_TEMPLATE.id)!.opsenPkbNominal, 0, "Mobil template must be rolled back to 0");

    // Case 2: applyConfigToAllSamsats fails -> National tariffs AND both Motor & Mobil templates roll back
    const resSamsatFail = await executeGeneralRulesSave({
      currentLayanan: "Perpanjangan 1 Tahun",
      mobilBaseTemplate: dbTemplates.get(DEFAULT_R4_ANNUAL_TEMPLATE.id)!,
      motorBaseTemplate: dbTemplates.get(DEFAULT_R2_ANNUAL_TEMPLATE.id)!,
      mobilDraft: makeDraft(dbTemplates.get(DEFAULT_R4_ANNUAL_TEMPLATE.id)!, "222000", "143000"),
      motorDraft: makeDraft(dbTemplates.get(DEFAULT_R2_ANNUAL_TEMPLATE.id)!, "66000", "35000"),
      selectedComponents: { "mutasi-cf": true },
      selectedComponentsR2: { "mutasi-cf": true },
      mutasiNationalUpdates: [
        { itemId: "mutasi-cf", updates: { basePrice: 99000, basePriceR2: 59000 } },
        { itemId: "mutasi-fiskal", updates: { basePrice: 120000, basePriceR2: 70000 } },
      ],
      deps: {
        updateTemplateAsync: async (tpl) => {
          dbTemplates.set(tpl.id, tpl);
          return { success: true, template: tpl };
        },
        getNationalItem: (id) => dbNational.get(id),
        updateNationalDefault: async (id, upd) => {
          const prev = dbNational.get(id)!;
          dbNational.set(id, { ...prev, ...upd });
          return true;
        },
        applyConfigToAllSamsats: async () => {
          throw new Error("Simulated Samsat batch-replicate outage");
        },
      },
    });

    assert.strictEqual(resSamsatFail.success, false);
    assert.strictEqual(resSamsatFail.shouldCloseModal, false);
    assert.strictEqual(resSamsatFail.rolledBack, true);
    assert.strictEqual(dbTemplates.get(DEFAULT_R4_ANNUAL_TEMPLATE.id)!.opsenPkbNominal, 0);
    assert.strictEqual(dbTemplates.get(DEFAULT_R2_ANNUAL_TEMPLATE.id)!.opsenPkbNominal, 0);
    assert.strictEqual(dbNational.get("mutasi-cf")!.basePrice, 75000);
    assert.strictEqual(dbNational.get("mutasi-fiskal")!.basePrice, 100000);

    // Case 3: Real HTTP/SQLite integration check — if target 2 fails after target 1 PUT succeeded, target 1 rolls back in SQLite!
    const prevToken = process.env.AUTH_TOKEN;
    process.env.AUTH_TOKEN = authToken;
    estimationStore.setBaseUrl(`${baseUrl}/api`);
    estimationStore.resetLocalToCanonicalDefaultsForTest();
    try {
      await estimationStore.initFromBackend({ force: true });
      const origMobil = estimationStore.getTemplate("template-pajak-tahunan-r4");
      const origMotor = estimationStore.getTemplate("template-pajak-tahunan-r2");
      const rbReal = await executeGeneralRulesSave({
        currentLayanan: "Perpanjangan 1 Tahun",
        mobilBaseTemplate: origMobil,
        motorBaseTemplate: origMotor,
        mobilDraft: makeDraft(origMobil, "177000", String(origMobil.swdklljPokok)),
        motorDraft: makeDraft(origMotor, "77000", String(origMotor.swdklljPokok)),
        selectedComponents: {},
        deps: {
          updateTemplateAsync: async (tpl) => {
            if (tpl.id === origMotor.id && tpl.opsenPkbNominal === 77000) {
              return { success: false, error: "Injected Motor SQLite write failure" };
            }
            return estimationStore.updateTemplateAsync(tpl);
          },
          applyConfigToAllSamsats: async () => ({ updatedCount: 0 }),
        },
      });
      assert.strictEqual(rbReal.success, false);
      assert.strictEqual(rbReal.rolledBack, true);

      estimationStore.resetLocalToCanonicalDefaultsForTest();
      await estimationStore.initFromBackend({ force: true });
      const dbMobilAfterRollback = estimationStore.getTemplate("template-pajak-tahunan-r4");
      assert.strictEqual(
        dbMobilAfterRollback.opsenPkbNominal ?? 0,
        origMobil.opsenPkbNominal ?? 0,
        "SQLite Mobil template must revert to original opsenPkbNominal after rollback"
      );
    } finally {
      process.env.AUTH_TOKEN = prevToken;
    }
  });
});
