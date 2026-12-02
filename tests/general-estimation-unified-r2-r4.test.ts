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
  buildUnifiedMutasiRows,
  buildVehicleEstimationSummary,
  formatCategoryDisplayLabel,
  GENERAL_PARAMETER_FIELDS,
  mergeVehicleGeneralComponentRows,
} from "../src/domain/estimation/generalRulesHelpers";
import {
  buildTemplateFromVehicleDraft,
  executeGeneralRulesSave,
} from "../src/app/components/BiayaLayanan";
import { estimationStore } from "../src/app/data/estimationStore";
import { pricingStore } from "../src/app/data/pricingStore";
import { pricingRepository } from "../src/data/repositories/pricingRepository";
import { ApiPricingProvider } from "../src/data/api/apiPricingProvider";
import { SamsatCostItem } from "../src/data/pricing/types";

const WORKSPACE_CAT_PATH = path.resolve(
  process.cwd(),
  "src/app/components/estimation/WorkspaceCategoryPanels.tsx"
);
const BIAYA_LAYANAN_PATH = path.resolve(
  process.cwd(),
  "src/app/components/BiayaLayanan.tsx"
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

test("Unified General Estimation Rules (R2 & R4) — Pure Logic, Summaries & UI Contracts", async (t) => {
  await t.test("1. Merges R2 & R4 component rules while keeping activation flags independent", () => {
    const r2Comps = DEFAULT_R2_ANNUAL_TEMPLATE.components.map((c) => ({ ...c }));
    const r4Comps = DEFAULT_R4_ANNUAL_TEMPLATE.components.map((c) => ({ ...c }));

    // Turn off PKB Tertunggak in R2 only; turn off Pajak Baru in R4 only
    const r2Pkb = r2Comps.find((c) => c.id === "pkb-tertunggak")!;
    r2Pkb.isActive = false;
    r2Pkb.includesInTotal = false;

    const r4Baru = r4Comps.find((c) => c.id === "pajak-baru")!;
    r4Baru.isActive = false;
    r4Baru.includesInTotal = false;

    const merged = mergeVehicleGeneralComponentRows(r2Comps, r4Comps);
    const pkbRow = merged.find((r) => r.id === "pkb-tertunggak")!;
    const baruRow = merged.find((r) => r.id === "pajak-baru")!;
    const jrRow = merged.find((r) => r.id === "jr")!; // R4-only component in Annual template

    assert.strictEqual(pkbRow.r2Rule?.isActive, false);
    assert.strictEqual(pkbRow.r4Rule?.isActive, true);
    assert.strictEqual(baruRow.r2Rule?.isActive, true);
    assert.strictEqual(baruRow.r4Rule?.isActive, false);
    assert.strictEqual(jrRow.r2Rule, undefined);
    assert.ok(jrRow.r4Rule);
  });

  await t.test("2. Filters inactive master Mutasi components & keeps unconfigured tariffs eligible per R2/R4", () => {
    const mockMaster: SamsatCostItem[] = [
      {
        id: "mutasi-cf",
        code: "MK-01",
        name: "Cek Fisik",
        category: "Mutasi Keluar",
        basePrice: 75000,
        basePriceR2: 50000,
        isActive: true,
        isActiveR2: true,
      },
      {
        id: "mutasi-legalisir",
        code: "MK-02",
        name: "Legalisir Mutasi",
        category: "Mutasi Keluar",
        basePrice: null as any,
        basePriceR2: null as any,
        isActive: true,
        isActiveR2: true,
      },
      {
        id: "mutasi-inactive-all",
        code: "MK-99",
        name: "Komponen Nonaktif Master",
        category: "Mutasi Keluar",
        basePrice: 99000,
        basePriceR2: 99000,
        isActive: false,
        isActiveR2: false,
      },
      {
        id: "mutasi-r2-only",
        code: "MM-11",
        name: "Khusus R2 Aktif",
        category: "Mutasi Masuk",
        basePrice: 120000,
        basePriceR2: 45000,
        isActive: false,
        isActiveR2: true,
      },
    ];

    const keluarRows = buildUnifiedMutasiRows({
      masterItems: mockMaster,
      category: "Mutasi Keluar",
      selectedComponentsR2: { "mutasi-cf": true, "mutasi-legalisir": false },
      selectedComponentsR4: { "mutasi-cf": false, "mutasi-legalisir": true },
    });

    assert.strictEqual(keluarRows.length, 2, "Inactive-everywhere master item must be excluded");
    assert.strictEqual(keluarRows[0].r2Selected, true);
    assert.strictEqual(keluarRows[0].r4Selected, false);
    assert.strictEqual(keluarRows[1].r2Price, null, "Unconfigured price must remain eligible");
    assert.strictEqual(keluarRows[1].r4Selected, true);

    const masukRows = buildUnifiedMutasiRows({
      masterItems: mockMaster,
      category: "Mutasi Masuk",
      selectedComponentsR2: { "mutasi-r2-only": true },
      selectedComponentsR4: { "mutasi-r2-only": true },
    });
    assert.strictEqual(masukRows.length, 1);
    assert.strictEqual(masukRows[0].r2Eligible, true);
    assert.strictEqual(masukRows[0].r2Selected, true);
    assert.strictEqual(masukRows[0].r4Eligible, false);
    assert.strictEqual(masukRows[0].r4Selected, false);
  });

  await t.test("3. Computes independent R2 and R4 Ringkasan Estimasi totals without cross-bleeding", () => {
    const mockMaster: SamsatCostItem[] = [
      {
        id: "mutasi-cf",
        code: "MK-01",
        name: "Cek Fisik",
        category: "Mutasi Keluar",
        basePrice: 80000,
        basePriceR2: 40000,
        isActive: true,
        isActiveR2: true,
      },
      {
        id: "mutasi-acak",
        code: "MM-01",
        name: "Nopol Acak",
        category: "Mutasi Masuk",
        basePrice: 200000,
        basePriceR2: 90000,
        isActive: true,
        isActiveR2: true,
      },
    ];

    const samsatDraft = {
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
      nominalSwdkllj: "0",
      swdklljEnabled: false,
      opsenR2Enabled: true,
      opsenR4Enabled: true,
      swdklljIncludesInTotal: true,
      biayaLainnya: [],
      selectedComponentsR2: { "mutasi-cf": true, "mutasi-acak": false },
      selectedComponents: { "mutasi-cf": false, "mutasi-acak": true },
      componentIncludesInTotal: { "mutasi-cf": true, "mutasi-acak": true },
    };

    const r2Summary = buildVehicleEstimationSummary({
      vehicle: "Motor",
      serviceName: "Perpanjangan 1 Tahun",
      supportsAdminStnkTnkb: false,
      vehicleDraft: {
        swdklljPokok: "35000",
        biayaCetakSkp: "50000",
        adminStnk: "0",
        adminTnkb: "0",
        components: DEFAULT_R2_ANNUAL_TEMPLATE.components.map((c) => ({ ...c })),
      },
      samsatDraft,
      masterItems: mockMaster,
    });

    const r4Summary = buildVehicleEstimationSummary({
      vehicle: "Mobil",
      serviceName: "Perpanjangan 1 Tahun",
      supportsAdminStnkTnkb: false,
      vehicleDraft: {
        swdklljPokok: "143000",
        biayaCetakSkp: "100000",
        adminStnk: "0",
        adminTnkb: "0",
        components: DEFAULT_R4_ANNUAL_TEMPLATE.components.map((c) => ({ ...c })),
      },
      samsatDraft,
      masterItems: mockMaster,
    });

    // R2: Jasa (150k) + Kurir (50k) + Cek Fisik R2 (40k) + SWDKLLJ R2 (35k) + SKP R2 (50k) = 325.000
    assert.strictEqual(r2Summary.grandTotal, 325000);
    assert.strictEqual(r2Summary.totalActiveCount, 5);
    assert.ok(r2Summary.activeItems.some((i) => i.id === "mutasi-cf" && i.nominal === 40000));
    assert.ok(!r2Summary.activeItems.some((i) => i.id === "mutasi-acak"));

    // R4: Jasa (300k) + Kurir (50k) + Nopol Acak R4 (200k) + SWDKLLJ R4 (143k) + SKP R4 (100k) = 793.000
    assert.strictEqual(r4Summary.grandTotal, 793000);
    assert.strictEqual(r4Summary.totalActiveCount, 5);
    assert.ok(r4Summary.activeItems.some((i) => i.id === "mutasi-acak" && i.nominal === 200000));
    assert.ok(!r4Summary.activeItems.some((i) => i.id === "mutasi-cf"));
  });

  await t.test("4. Workspace V9 hides technical IDs, removes R2/R4 filter, and exposes required sections", () => {
    const catSource = fs.readFileSync(WORKSPACE_CAT_PATH, "utf8");
    const biayaSource = fs.readFileSync(BIAYA_LAYANAN_PATH, "utf8");

    // No R2/R4 filter/toggle in unified workspace
    assert.doesNotMatch(catSource, /setEditVehicle/);
    assert.doesNotMatch(catSource, /editVehicle/);

    // Technical IDs/codes must not be rendered in JSX
    assert.doesNotMatch(catSource, /comp\.code/);
    assert.doesNotMatch(catSource, /item\.code/);
    assert.doesNotMatch(catSource, /r4Rule\?\.code/);
    assert.doesNotMatch(catSource, /PKB-01|DPKB-01|JASA-01|MM-01|MK-01/);

    // Human-readable category labels map all enum codes cleanly
    assert.strictEqual(formatCategoryDisplayLabel("DENDA_PKB"), "Denda PKB");
    assert.strictEqual(formatCategoryDisplayLabel("DENDA_SWDKLLJ"), "Denda SWDKLLJ");
    assert.strictEqual(GENERAL_PARAMETER_FIELDS.length, 7);
    assert.ok(!GENERAL_PARAMETER_FIELDS.some((f) => (f.key as string) === "kelipatanPembulatan"));
    assert.match(catSource, /data-general-var-row=\{varKey\}/);
    assert.match(catSource, /id="fixed-rounding-info"/);
    assert.match(catSource, /id="select-a4-kelipatan-pembulatan"/);
    assert.match(catSource, /Kelipatan Rp 1\.000/);

    // Unified simultaneous R2 & R4 UI markers and category save action
    const modeBarSource = fs.readFileSync(
      path.resolve(process.cwd(), "src/app/components/estimation/CategoryModeBar.tsx"),
      "utf8"
    );
    assert.match(catSource, /Motor R2/);
    assert.match(catSource, /Mobil R4/);
    assert.match(modeBarSource, /Simpan Perubahan/);
    assert.ok(biayaSource.includes("handleSaveCategory"));
    assert.doesNotMatch(catSource, /scrollIntoView/);
  });
});

test("Unified General Estimation Rules — Independent R2/R4 Save & Persistence (Isolated DB)", async (t) => {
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

    const r4Base = estimationStore.getTemplate("template-pajak-tahunan-r4")!;
    const r2Base = estimationStore.getTemplate("template-pajak-tahunan-r2")!;
    assert.ok(r4Base && r2Base);

    // Prepare divergent edits for R2 vs R4
    const r2Components = r2Base.components.map((c) =>
      c.id === "pkb-tertunggak" ? { ...c, isActive: false, includesInTotal: false } : { ...c }
    );
    const r4Components = r4Base.components.map((c) =>
      c.id === "pajak-baru" ? { ...c, isActive: false, includesInTotal: false } : { ...c }
    );

    const motorDraft = {
      koefDenda: "36",
      pembagiBulan: "10",
      kelipatanPembulatan: "500",
      swdklljPokok: "37500",
      dendaSwdkllj: "35000",
      biayaCetakSkp: "55000",
      adminStnk: "0",
      adminTnkb: "0",
      components: r2Components,
      savedIncludesInTotal: {},
    };

    const mobilDraft = {
      koefDenda: "48",
      pembagiBulan: "12",
      kelipatanPembulatan: "1000",
      swdklljPokok: "145000",
      dendaSwdkllj: "105000",
      biayaCetakSkp: "110000",
      adminStnk: "0",
      adminTnkb: "0",
      components: r4Components,
      savedIncludesInTotal: {},
    };

    // Ensure draft builder preserves independent fields without cross-overwriting
    const builtR2 = buildTemplateFromVehicleDraft(r2Base, motorDraft).template!;
    const builtR4 = buildTemplateFromVehicleDraft(r4Base, mobilDraft).template!;
    assert.strictEqual(builtR2.koefisienDenda, 0.36);
    assert.strictEqual(builtR4.koefisienDenda, 0.48);

    // Save unified R2 + R4 parameters & Mutasi components
    const selectedComponentsR4 = {
      "mutasi-cf": false,
      "mutasi-lok-arsip": true,
    };
    const selectedComponentsR2 = {
      "mutasi-cf": true,
      "mutasi-lok-arsip": false,
    };

    const saveRes = await executeGeneralRulesSave({
      currentLayanan: "Perpanjangan 1 Tahun",
      mobilBaseTemplate: r4Base,
      motorBaseTemplate: r2Base,
      mobilDraft,
      motorDraft,
      selectedComponents: selectedComponentsR4,
      selectedComponentsR2,
      deps: {
        updateTemplateAsync: (tpl) => estimationStore.updateTemplateAsync(tpl),
        applyConfigToAllSamsats: (serviceIdOrName, sourceConfig, options, overwriteMode) =>
          pricingStore.applyConfigToAllSamsats(serviceIdOrName, sourceConfig, options, overwriteMode),
      },
    });
    assert.strictEqual(saveRes.success, true, saveRes.errorMessage);

    // Reload from SQLite DB & verify independent R2 & R4 persistence
    await Promise.all([
      estimationStore.initFromBackend({ force: true }),
      pricingStore.initFromApi(),
    ]);

    const persistedR2 = estimationStore.getTemplate("template-pajak-tahunan-r2")!;
    const persistedR4 = estimationStore.getTemplate("template-pajak-tahunan-r4")!;

    assert.strictEqual(persistedR2.koefisienDenda, 0.36);
    assert.strictEqual(persistedR2.pembagiBulan, 10);
    assert.strictEqual(persistedR2.kelipatanPembulatan, 1000);
    assert.strictEqual(persistedR2.swdklljPokok, 37500);
    assert.strictEqual(persistedR2.dendaSwdklljPokok, 35000);
    assert.strictEqual(persistedR2.biayaCetakSkp, 55000);
    assert.strictEqual(
      persistedR2.components.find((c) => c.id === "pkb-tertunggak")?.isActive,
      false
    );
    assert.strictEqual(
      persistedR2.components.find((c) => c.id === "pajak-baru")?.isActive,
      true
    );

    assert.strictEqual(persistedR4.koefisienDenda, 0.48);
    assert.strictEqual(persistedR4.pembagiBulan, 12);
    assert.strictEqual(persistedR4.kelipatanPembulatan, 1000);
    assert.strictEqual(persistedR4.swdklljPokok, 145000);
    assert.strictEqual(persistedR4.dendaSwdklljPokok, 105000);
    assert.strictEqual(persistedR4.biayaCetakSkp, 110000);
    assert.strictEqual(
      persistedR4.components.find((c) => c.id === "pkb-tertunggak")?.isActive,
      true
    );
    assert.strictEqual(
      persistedR4.components.find((c) => c.id === "pajak-baru")?.isActive,
      false
    );

    // Verify independent R2/R4 Mutasi activation across Samsat configs
    const jaktimCfg = pricingStore.getServiceFeeConfig("Perpanjangan 1 Tahun", "samsat-jakarta-timur");
    assert.ok(jaktimCfg);
    const cfRow = jaktimCfg.components.find((c) => c.pricingItemId === "mutasi-cf");
    const arsipRow = jaktimCfg.components.find((c) => c.pricingItemId === "mutasi-lok-arsip");
    assert.strictEqual(cfRow?.enabled, false, "R4 mutasi-cf should remain false");
    assert.strictEqual(cfRow?.enabledR2, true, "R2 mutasi-cf should persist as true");
    assert.strictEqual(arsipRow?.enabled, true, "R4 mutasi-lok-arsip should persist as true");
    assert.strictEqual(arsipRow?.enabledR2, false, "R2 mutasi-lok-arsip should remain false");

    // Verify SQLite directly still holds technical IDs & codes cleanly
    const rawR2Row = db
      .prepare("SELECT data_json FROM estimation_templates WHERE id = ?")
      .get("template-pajak-tahunan-r2") as { data_json: string };
    const parsedDbR2 = JSON.parse(rawR2Row.data_json);
    assert.ok(parsedDbR2.components.some((c: any) => c.code === "PKB-01"));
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
