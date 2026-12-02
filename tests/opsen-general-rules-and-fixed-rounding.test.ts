import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import http from "node:http";
import { createApp } from "../server/src/app";
import { db } from "../server/src/database/db";
import {
  DEFAULT_R2_ANNUAL_TEMPLATE,
  DEFAULT_R4_ANNUAL_TEMPLATE,
} from "../src/domain/estimation/defaultTemplates";
import {
  FIXED_ROUNDING_INCREMENT,
  calculateEstimation,
} from "../src/domain/estimation/estimationEngine";
import { sanitizeEstimationTemplate } from "../src/domain/estimation/templateSanitizer";
import {
  buildVehicleEstimationSummary,
  GENERAL_PARAMETER_FIELDS,
  mergeVehicleGeneralComponentRows,
} from "../src/domain/estimation/generalRulesHelpers";
import {
  isOpsenEnabledForVehicle,
  resolveOpsenNominalForVehicle,
} from "../src/domain/pricing/pricingResolver";
import {
  buildTemplateFromVehicleDraft,
  executeGeneralRulesSave,
} from "../src/app/components/BiayaLayanan";
import { estimationStore } from "../src/app/data/estimationStore";
import { pricingStore } from "../src/app/data/pricingStore";
import { pricingRepository } from "../src/data/repositories/pricingRepository";
import { ApiPricingProvider } from "../src/data/api/apiPricingProvider";
import { calculatePublicOrderPricing } from "../server/src/utils/publicPricingEstimator";

const REGIONAL_PANELS_PATH = path.resolve(
  process.cwd(),
  "src/app/components/estimation/WorkspaceRegionalTariffPanels.tsx"
);
const WORKSPACE_CAT_PATH = path.resolve(
  process.cwd(),
  "src/app/components/estimation/WorkspaceCategoryPanels.tsx"
);

function startTestServer(): Promise<{ server: http.Server; baseUrl: string }> {
  return new Promise((resolve) => {
    const app = createApp();
    const server = http.createServer(app);
    server.listen(0, () => {
      const addr = server.address();
      const port = typeof addr === "object" && addr ? addr.port : 0;
      resolve({ server, baseUrl: `http://localhost:${port}` });
    });
  });
}

async function loginAsSvp(baseUrl: string): Promise<string> {
  const res = await fetch(`${baseUrl}/api/auth/login`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ email: "svp@birojasa.com", password: "admin123" }),
  });
  assert.strictEqual(res.status, 200);
  const body = (await res.json()) as any;
  return body.data.token;
}

test("OPSEN PKB Relocation & Fixed Rp1.000 Rounding — UI, Engine, Summary & Sanitizer", async (t) => {
  await t.test("1. Regional tariff panels keep OPSEN PKB & SWDKLLJ strictly separated while exposing Courier fees", () => {
    const regionalSrc = fs.readFileSync(REGIONAL_PANELS_PATH, "utf8");
    assert.doesNotMatch(regionalSrc, /OPSEN PKB/);
    assert.doesNotMatch(regionalSrc, /nominalSwdkllj/);
    assert.match(regionalSrc, /modal-samsat-input-antar-saja/);
    assert.match(regionalSrc, /modal-samsat-input-jemput-saja/);
    assert.match(regionalSrc, /modal-samsat-input-antar-jemput/);
  });

  await t.test("2. Workspace V9 Category panels render OPSEN nominal inputs, R2/R4 switches, and fixed Rp1.000 rounding", () => {
    const catSrc = fs.readFileSync(WORKSPACE_CAT_PATH, "utf8");

    assert.match(catSrc, /GENERAL_COMPONENT_ORDER/);
    assert.match(catSrc, /switch-comp-use-\$\{row\.id\}/);
    assert.doesNotMatch(catSrc, /PKB-01|JASA-01/);
    assert.ok(!GENERAL_PARAMETER_FIELDS.some((f) => (f.key as string) === "kelipatanPembulatan"));
    assert.doesNotMatch(catSrc, /name="kelipatanPembulatan"/);
    assert.match(catSrc, /id="fixed-rounding-info"/);
    assert.match(catSrc, /id="select-a4-kelipatan-pembulatan"/);
    assert.match(catSrc, /Pembulatan Otomatis Hasil Estimasi/);
    assert.match(catSrc, /Kelipatan Rp 1\.000/);
    assert.match(catSrc, /ALLOWED_ROUNDING_MULTIPLES/);
    assert.match(catSrc, /roundUpByMultiple/);
  });

  await t.test("2B. Engine & buildVehicleSimulationResult honor all 6 A4 rounding options (1, 10, 100, 1000, 10000, 100000)", () => {
    const rawSubtotal = 1_482_345;
    const expectedByOption: Array<[number, number]> = [
      [1, 1_482_345],
      [10, 1_482_350],
      [100, 1_482_400],
      [1000, 1_483_000],
      [10000, 1_490_000],
      [100000, 1_500_000],
    ];
    for (const [multiple, expected] of expectedByOption) {
      const tpl = {
        ...DEFAULT_R4_ANNUAL_TEMPLATE,
        kelipatanPembulatan: multiple,
        swdklljPokok: 143_000,
        opsenPkbNominal: 0,
        biayaJasa: 0,
        components: DEFAULT_R4_ANNUAL_TEMPLATE.components.map((c) =>
          c.id === "pajak-baru"
            ? { ...c, isActive: true, includesInTotal: true }
            : { ...c, isActive: false, includesInTotal: false }
        ),
        generalCostComponents: undefined,
      };
      const eng = calculateEstimation(
        {
          pkbDasar: rawSubtotal,
          tanggalJatuhTempo: "2026-06-01",
          tanggalEstimasi: "2026-06-01",
          programSamsat: "NORMAL",
        },
        tpl
      );
      assert.strictEqual(
        eng.totalEstimasi,
        expected,
        `calculateEstimation with multiple=${multiple} must round ${rawSubtotal} -> ${expected}`
      );
    }
  });

  await t.test("3. resolveOpsenNominalForVehicle & isOpsenEnabledForVehicle resolve independent R2/R4 values", () => {
    const dualOpsen = { nominal: 120000, nominalR2: 50000, enabled: true, enabledR2: false };
    assert.strictEqual(resolveOpsenNominalForVehicle(dualOpsen, "Mobil"), 120000);
    assert.strictEqual(resolveOpsenNominalForVehicle(dualOpsen, "R4"), 120000);
    assert.strictEqual(resolveOpsenNominalForVehicle(dualOpsen, "Motor"), 50000);
    assert.strictEqual(resolveOpsenNominalForVehicle(dualOpsen, "R2"), 50000);
    assert.strictEqual(isOpsenEnabledForVehicle(dualOpsen, "Mobil"), true);
    assert.strictEqual(isOpsenEnabledForVehicle(dualOpsen, "R4"), true);
    assert.strictEqual(isOpsenEnabledForVehicle(dualOpsen, "Motor"), false);
    assert.strictEqual(isOpsenEnabledForVehicle(dualOpsen, "R2"), false);

    const legacyCfg = { nominal: 143000, enabled: false };
    assert.strictEqual(resolveOpsenNominalForVehicle(legacyCfg, "Mobil"), 143000);
    assert.strictEqual(resolveOpsenNominalForVehicle(legacyCfg, "Motor"), 143000);
    assert.strictEqual(isOpsenEnabledForVehicle(legacyCfg, "Mobil"), false);
    assert.strictEqual(isOpsenEnabledForVehicle(legacyCfg, "Motor"), false);
  });

  await t.test("4. FIXED_ROUNDING_INCREMENT = 1000 overrides legacy stored kelipatanPembulatan on R2 & R4", () => {
    assert.strictEqual(FIXED_ROUNDING_INCREMENT, 1000);

    // Force legacy template values (500, 5000) directly into engine
    const legacyR2Template = {
      ...DEFAULT_R2_ANNUAL_TEMPLATE,
      kelipatanPembulatan: 500,
      koefisienDenda: 0.25,
      pembagiBulan: 12,
      biayaJasa: 100000,
      swdklljPokok: 35000,
      dendaSwdklljPokok: 32000,
      biayaCetakSkp: 50100, // induces non-1000 subtotal
      components: DEFAULT_R2_ANNUAL_TEMPLATE.components.map((c) => ({ ...c })),
    };

    const resR2 = calculateEstimation(
      {
        pkbDasar: 200200,
        tanggalJatuhTempo: "2026-06-01",
        tanggalEstimasi: "2026-06-01",
        programSamsat: "NORMAL",
      },
      legacyR2Template
    );

    const exactR2Sum = resR2.items
      .filter((it) => it.includesInTotal)
      .reduce((acc, it) => acc + it.amount, 0);
    assert.ok(exactR2Sum % 1000 !== 0 && exactR2Sum % 1000 <= 500, `Expected <=500 remainder, got ${exactR2Sum}`);
    assert.strictEqual(resR2.totalEstimasi % 1000, 0);
    assert.strictEqual(
      resR2.totalEstimasi,
      Math.ceil(exactR2Sum / 1000) * 1000,
      "Total must ceil to Rp1.000 rather than Rp500"
    );

    // Overdue R4 with legacy kelipatanPembulatan: 5000 -> penalty & total must ceil to 1,000, NOT 5,000
    const legacyR4Template = {
      ...DEFAULT_R4_ANNUAL_TEMPLATE,
      kelipatanPembulatan: 5000,
      koefisienDenda: 0.25,
      pembagiBulan: 12,
      biayaJasa: 200000,
      swdklljPokok: 143000,
      dendaSwdklljPokok: 100000,
      biayaCetakSkp: 0,
      components: DEFAULT_R4_ANNUAL_TEMPLATE.components.map((c) => ({ ...c })),
    };

    const resR4 = calculateEstimation(
      {
        pkbDasar: 1000000,
        tanggalJatuhTempo: "2026-01-01",
        tanggalEstimasi: "2026-03-10", // overdue within year 1 -> denda PKB = ceil1000(1_000_000 * 0.25 * (3/12)) = ceil1000(62500) = 63,000
        programSamsat: "NORMAL",
      },
      legacyR4Template
    );

    assert.strictEqual(
      resR4.totalDendaPkb,
      63000,
      "Denda PKB must round up to nearest Rp1.000, ignoring legacy Rp5.000"
    );
    assert.strictEqual(resR4.totalEstimasi % 1000, 0);

    // Sanitizer also canonicalizes kelipatanPembulatan to 1000
    const sanitized = sanitizeEstimationTemplate(legacyR4Template);
    assert.strictEqual(sanitized.kelipatanPembulatan, 1000);

    // Draft builder ignores legacy draft value and sets 1000
    const built = buildTemplateFromVehicleDraft(legacyR2Template, {
      koefDenda: "25",
      pembagiBulan: "12",
      kelipatanPembulatan: "5000",
      swdklljPokok: "35000",
      dendaSwdkllj: "32000",
      biayaCetakSkp: "50000",
      adminStnk: "0",
      adminTnkb: "0",
      components: legacyR2Template.components,
      savedIncludesInTotal: {},
    }).template!;
    assert.strictEqual(built.kelipatanPembulatan, 1000);
  });

  await t.test("5. Summary preview keeps SWDKLLJ Pokok distinct and adds vehicle-specific OPSEN PKB without double-counting", () => {
    const baseSamsatDraft = {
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
      // Simulate legacy residual nominalSwdkllj to ensure it is NOT double-counted over swdklljPokok
      nominalSwdkllj: "143000",
      swdklljEnabled: true,
      opsenR2Enabled: true,
      opsenR4Enabled: true,
      biayaLainnya: [],
      selectedComponents: {},
      selectedComponentsR2: {},
      componentIncludesInTotal: {},
    };

    const r2Summary = buildVehicleEstimationSummary({
      vehicle: "Motor",
      serviceName: "Perpanjangan 1 Tahun",
      supportsAdminStnkTnkb: false,
      vehicleDraft: {
        swdklljPokok: "35000",
        opsenPkbNominal: "50000",
        biayaCetakSkp: "50000",
        adminStnk: "0",
        adminTnkb: "0",
        components: DEFAULT_R2_ANNUAL_TEMPLATE.components.map((c) => ({ ...c })),
      },
      samsatDraft: baseSamsatDraft,
      masterItems: [],
    });

    const r4Summary = buildVehicleEstimationSummary({
      vehicle: "Mobil",
      serviceName: "Perpanjangan 1 Tahun",
      supportsAdminStnkTnkb: false,
      vehicleDraft: {
        swdklljPokok: "143000",
        opsenPkbNominal: "120000",
        biayaCetakSkp: "100000",
        adminStnk: "0",
        adminTnkb: "0",
        components: DEFAULT_R4_ANNUAL_TEMPLATE.components.map((c) => ({ ...c })),
      },
      samsatDraft: baseSamsatDraft,
      masterItems: [],
    });

    // R2: Jasa (150k) + Kurir (50k) + OPSEN R2 (50k) + SWDKLLJ Pokok R2 (35k) + SKP R2 (50k) = 335k
    assert.strictEqual(r2Summary.activeItems.find((i) => i.id === "opsen-pkb")?.nominal, 50000);
    assert.strictEqual(r2Summary.activeItems.find((i) => i.id === "swdkllj-pokok")?.nominal, 35000);
    assert.strictEqual(r2Summary.grandTotal, 335000);

    // R4: Jasa (300k) + Kurir (50k) + OPSEN R4 (120k) + SWDKLLJ Pokok R4 (143k) + SKP R4 (100k) = 713k
    assert.strictEqual(r4Summary.activeItems.find((i) => i.id === "opsen-pkb")?.nominal, 120000);
    assert.strictEqual(r4Summary.activeItems.find((i) => i.id === "swdkllj-pokok")?.nominal, 143000);
    assert.strictEqual(r4Summary.grandTotal, 713000);

    // Component rows preserve unified order for dual-switch rendering
    const mergedRows = mergeVehicleGeneralComponentRows(
      DEFAULT_R2_ANNUAL_TEMPLATE.components,
      DEFAULT_R4_ANNUAL_TEMPLATE.components
    );
    assert.ok(mergedRows.length >= DEFAULT_R4_ANNUAL_TEMPLATE.components.length);
  });
});

test("OPSEN PKB Nominal Persistence, Component Toggle Isolation, Public Estimator & Order Snapshot (Isolated DB)", async () => {
  const { server, baseUrl } = await startTestServer();
  const prevToken = process.env.AUTH_TOKEN;

  try {
    const token = await loginAsSvp(baseUrl);
    process.env.AUTH_TOKEN = token;
    pricingRepository.setProvider(new ApiPricingProvider(`${baseUrl}/api`));
    estimationStore.setBaseUrl(`${baseUrl}/api`);
    estimationStore.resetLocalToCanonicalDefaultsForTest();
    await Promise.all([
      pricingStore.initFromApi(),
      estimationStore.initFromBackend({ force: true }),
    ]);

    // Seed legacy stored kelipatanPembulatan: 500 on R2 template in SQLite to prove non-destructive fallback & save enforcement
    const existingR2Row = db
      .prepare("SELECT data_json FROM estimation_templates WHERE id = ?")
      .get("template-pajak-tahunan-r2") as { data_json: string } | undefined;
    assert.ok(existingR2Row);
    const parsedLegacy = JSON.parse(existingR2Row.data_json);
    parsedLegacy.kelipatanPembulatan = 500;
    db.prepare("UPDATE estimation_templates SET data_json = ? WHERE id = ?").run(
      JSON.stringify(parsedLegacy),
      "template-pajak-tahunan-r2"
    );

    await estimationStore.initFromBackend({ force: true });
    assert.strictEqual(
      estimationStore.getTemplate("template-pajak-tahunan-r2")?.kelipatanPembulatan,
      1000,
      "Sanitizer/store must present 1000 even when legacy DB row held 500"
    );

    // Save General Rules with independent OPSEN nominals: R4 = 120.000, R2 = 50.000
    // Also toggle R2-only and R4-only component rules independently (cetak-skp OFF for R2 only; pajak-baru ON for both)
    const r4Base = estimationStore.getTemplate("template-pajak-tahunan-r4")!;
    const r2Base = estimationStore.getTemplate("template-pajak-tahunan-r2")!;
    const r2ComponentsEdited = r2Base.components.map((c) =>
      c.id === "denda-pkb-pajak-baru" ? { ...c, isActive: false, includesInTotal: false } : { ...c }
    );
    const saveRes = await executeGeneralRulesSave({
      currentLayanan: "Perpanjangan 1 Tahun",
      mobilBaseTemplate: r4Base,
      motorBaseTemplate: r2Base,
      mobilDraft: {
        koefDenda: "48",
        pembagiBulan: "12",
        kelipatanPembulatan: "500",
        swdklljPokok: "143000",
        opsenPkbNominal: "120000",
        dendaSwdkllj: "100000",
        biayaCetakSkp: "100000",
        adminStnk: "0",
        adminTnkb: "0",
        components: r4Base.components.map((c) => ({ ...c })),
        savedIncludesInTotal: {},
      },
      motorDraft: {
        koefDenda: "25",
        pembagiBulan: "12",
        kelipatanPembulatan: "500",
        swdklljPokok: "35000",
        opsenPkbNominal: "50000",
        dendaSwdkllj: "32000",
        biayaCetakSkp: "50000",
        adminStnk: "0",
        adminTnkb: "0",
        components: r2ComponentsEdited,
        savedIncludesInTotal: {},
      },
      selectedComponents: {},
      selectedComponentsR2: {},
      deps: {
        updateTemplateAsync: (tpl) => estimationStore.updateTemplateAsync(tpl),
        applyConfigToAllSamsats: (serviceIdOrName, sourceConfig, options, overwriteMode) =>
          pricingStore.applyConfigToAllSamsats(serviceIdOrName, sourceConfig, options, overwriteMode),
      },
    });
    assert.strictEqual(saveRes.success, true, saveRes.errorMessage);

    // Reload from SQLite and verify independent R2/R4 OPSEN nominals, component isolation, & kelipatanPembulatan=1000 persisted
    await Promise.all([
      pricingStore.initFromApi(),
      estimationStore.initFromBackend({ force: true }),
    ]);

    const reloadedR2Tpl = estimationStore.getTemplate("template-pajak-tahunan-r2")!;
    const reloadedR4Tpl = estimationStore.getTemplate("template-pajak-tahunan-r4")!;
    assert.strictEqual(reloadedR2Tpl.kelipatanPembulatan, 1000);
    assert.strictEqual(reloadedR2Tpl.opsenPkbNominal, 50000);
    assert.strictEqual(reloadedR4Tpl.opsenPkbNominal, 120000);
    assert.strictEqual(reloadedR2Tpl.swdklljPokok, 35000);
    assert.strictEqual(reloadedR4Tpl.swdklljPokok, 143000);
    assert.strictEqual(
      reloadedR2Tpl.components.find((c) => c.id === "denda-pkb-pajak-baru")?.isActive,
      false,
      "R2 component toggle must persist independently"
    );
    assert.strictEqual(
      reloadedR4Tpl.components.find((c) => c.id === "denda-pkb-pajak-baru")?.isActive,
      true,
      "Toggling R2 component must not affect R4 component"
    );

    const cfgAfterSave = pricingStore.getServiceFeeConfig("Perpanjangan 1 Tahun", "samsat-jakarta-timur")!;
    assert.strictEqual(resolveOpsenNominalForVehicle(cfgAfterSave.opsenPkb, "Mobil"), 120000);
    assert.strictEqual(resolveOpsenNominalForVehicle(cfgAfterSave.opsenPkb, "Motor"), 50000);

    // Regression check: Edit Tarif Samsat / batch courier update without opsenPkb preserves General OPSEN R2/R4 nominals
    await pricingStore.applyConfigToAllSamsats(
      "Perpanjangan 1 Tahun",
      {
        biayaJasaLengkap: 350000,
        biayaJasaR4: 350000,
        biayaJasaR2: 175000,
        jasaR4Enabled: true,
        jasaR2Enabled: true,
        biayaKhususR4: 200000,
        biayaKhususR2: 100000,
        khususR4Enabled: false,
        khususR2Enabled: false,
        jasaLengkapEnabled: true,
        biayaJasaNembak: 200000,
        jasaNembakEnabled: false,
        biayaAntarJemput: 75000,
        antarJemputEnabled: true,
        antarJemputMode: "Antar Saja",
      },
      {
        applyBiayaLayanan: true,
        applyBiayaTambahan: true,
        applyKomponenSamsat: false,
        applyBiayaLainnya: false,
      },
      "PRESERVE_EXISTING_CUSTOM"
    );
    await pricingStore.initFromApi();
    const cfgAfterCourierEdit = pricingStore.getServiceFeeConfig(
      "Perpanjangan 1 Tahun",
      "samsat-jakarta-timur"
    )!;
    assert.strictEqual(cfgAfterCourierEdit.biayaAntarJemput, 75000);
    assert.strictEqual(cfgAfterCourierEdit.antarJemputMode, "Antar Saja");
    assert.strictEqual(resolveOpsenNominalForVehicle(cfgAfterCourierEdit.opsenPkb, "Mobil"), 120000);
    assert.strictEqual(resolveOpsenNominalForVehicle(cfgAfterCourierEdit.opsenPkb, "Motor"), 50000);

    // Verify publicPricingEstimator & engine apply vehicle-specific OPSEN (50k R2 vs 120k R4) without double-counting SWDKLLJ
    const masterService = {
      id: "svc-perp-1th",
      kode_layanan: "perp_1thn",
      nama_layanan: "Perpanjangan 1 Tahun",
      kategori: "PAJAK",
      memerlukan_samsat_tujuan: 0,
      deskripsi: "",
      requirements: [],
      status_aktif: 1,
      urutan: 1,
    };
    const officeAsal = {
      id: "samsat-jakarta-timur",
      kode_wilayah: "3175",
      nama_samsat: "Samsat Jakarta Timur",
      wilayah: "Jakarta Timur",
      statusAktif: true,
    } as any;
    const r2Estimate = calculatePublicOrderPricing({
      masterService,
      officeAsal,
      metodeLayanan: "Antar Jemput",
      tipeKendaraan: "Motor",
      pkbDasar: 250000,
      pkbBerlakuSd: "2026-12-01",
    });
    const r4Estimate = calculatePublicOrderPricing({
      masterService,
      officeAsal,
      metodeLayanan: "Antar Jemput",
      tipeKendaraan: "Mobil",
      pkbDasar: 1500000,
      pkbBerlakuSd: "2026-12-01",
    });
    assert.strictEqual(r2Estimate.estimasiSwdklljTotal, 35000, "R2 SWDKLLJ stays 35.000");
    assert.strictEqual(r4Estimate.estimasiSwdklljTotal, 143000, "R4 SWDKLLJ stays 143.000");
    // Phase 2S-A Decision #4: Public Estimator separates Opsen PKB cleanly from PKB Pokok
    assert.strictEqual(r2Estimate.estimasiPkbPokok, 250000, "R2 PKB Pokok stays 250.000");
    assert.strictEqual(r2Estimate.estimasiOpsenPkb, 50000, "R2 separates 50k OPSEN PKB once");
    assert.strictEqual(r2Estimate.estimasiPkbPokok + (r2Estimate.estimasiOpsenPkb || 0), 300000);
    assert.strictEqual(r4Estimate.estimasiPkbPokok, 1500000, "R4 PKB Pokok stays 1.500.000");
    assert.strictEqual(r4Estimate.estimasiOpsenPkb, 120000, "R4 separates 120k OPSEN PKB once");
    assert.strictEqual(r4Estimate.estimasiPkbPokok + (r4Estimate.estimasiOpsenPkb || 0), 1620000);
    assert.strictEqual(r2Estimate.totalEstimasiAwal % 1000, 0);
    assert.strictEqual(r4Estimate.totalEstimasiAwal % 1000, 0);

    // Verify historical order snapshot remains intact when OPSEN config changes later
    const createOrderRes = await fetch(`${baseUrl}/api/orders`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${token}`,
      },
      body: JSON.stringify({
        customer: "Snapshot OPSEN Tester",
        nomorHP: "0812000999",
        layanan: "Perpanjangan 1 Tahun",
        wilayah: "Jakarta Timur",
        nopol: "B 1234 XYZ",
        jenisKendaraan: "Mobil",
        nominalPkbTerakhir: 1500000,
        nominalSwdkllj: r4Estimate.estimasiSwdklljTotal,
        biayaJasa: r4Estimate.estimasiBiayaJasa,
        biayaAntarJemput: r4Estimate.estimasiBiayaAntarJemput,
        biayaSamsat: r4Estimate.totalBiayaSamsat,
        totalBiaya: r4Estimate.totalEstimasiAwal,
        totalEstimasi: r4Estimate.totalEstimasiAwal,
        costSnapshot: r4Estimate.costSnapshot,
      }),
    });
    const createdOrderBody = (await createOrderRes.json()) as any;
    assert.strictEqual(
      createOrderRes.status,
      201,
      `Order create failed: ${JSON.stringify(createdOrderBody)}`
    );
    const orderNo = createdOrderBody.data?.orderNo ?? createdOrderBody.data?.id;
    assert.ok(orderNo);

    // Update OPSEN nominals afterward and confirm stored historical order snapshot remains unchanged
    await pricingStore.applyConfigToAllSamsats(
      "Perpanjangan 1 Tahun",
      {
        biayaJasaLengkap: 350000,
        jasaLengkapEnabled: true,
        biayaJasaNembak: 200000,
        jasaNembakEnabled: false,
        biayaAntarJemput: 75000,
        antarJemputEnabled: true,
        opsenPkb: {
          nominal: 0,
          nominalR2: 0,
          enabled: true,
          enabledR2: true,
          isGeneralNominalConfigured: true,
        },
      },
      { applyAturanEstimasi: true, applyBiayaLayanan: false, applyBiayaTambahan: false },
      "PRESERVE_EXISTING_CUSTOM"
    );

    const getOrderRes = await fetch(`${baseUrl}/api/orders/${orderNo}`, {
      headers: { Authorization: `Bearer ${token}` },
    });
    assert.strictEqual(getOrderRes.status, 200);
    const fetchedOrder = (await getOrderRes.json()) as any;
    const savedSnapshot = fetchedOrder.data?.costSnapshot ?? fetchedOrder.data?.order?.costSnapshot;
    const savedTotal =
      savedSnapshot?.totalEstimasi ??
      fetchedOrder.data?.totalEstimasi ??
      fetchedOrder.data?.payment?.totalBiaya;
    assert.strictEqual(savedTotal, r4Estimate.totalEstimasiAwal);
  } finally {
    if (prevToken === undefined) {
      delete process.env.AUTH_TOKEN;
    } else {
      process.env.AUTH_TOKEN = prevToken;
    }
    pricingRepository.setProvider(new ApiPricingProvider());
    estimationStore.setBaseUrl("/api");
    (server as any).closeAllConnections?.();
    server.close();
  }
});
