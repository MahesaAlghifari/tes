import test, { before, after } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import http from "node:http";

import { createApp } from "../server/src/app";
import { db } from "../server/src/database/db";
import { migrateServiceStandardPricingSchema } from "../server/src/database/schema";
import { dbPricingRepository } from "../server/src/repositories/dbPricingRepository";
import { dbWilayahRepository } from "../server/src/repositories/dbWilayahRepository";
import { estimationService } from "../server/src/services/estimationService";
import { orderService } from "../server/src/services/orderService";
import { resolveOperationalFee } from "../src/domain/pricing/pricingResolver";
import {
  buildVehicleSimulationResult,
  resolveTemplateGeneralCostComponents,
  syncGeneralCostComponentsToTemplate,
} from "../src/domain/estimation/generalRulesHelpers";
import {
  buildOrderGeneralCostIntegration,
  createInitialGeneralCostFormState,
  resolveGeneralCostRulesForVehicle,
  resolveStep2ExtendedAdminGroupLines,
  resolveStep2PkbGroupLines,
  resolveStep2SwdklljGroupLines,
} from "../src/domain/order/generalCostVariables";
import {
  DEFAULT_R4_5YEAR_TEMPLATE,
  DEFAULT_R4_ANNUAL_TEMPLATE,
  DEFAULT_R4_BBN_TEMPLATE,
} from "../src/domain/estimation/defaultTemplates";
import { extractGeneralCategorySignature } from "../src/app/components/estimation/workspaceCategoryDrafts";
import { calculateEstimation } from "../src/domain/estimation/estimationEngine";
import { calculatePublicOrderPricing } from "../server/src/utils/publicPricingEstimator";
import { serviceRepository } from "../server/src/repositories/dbServiceRepository";

const ROOT = process.cwd();
const BIAYA_LAYANAN_PATH = path.join(ROOT, "src/app/components/BiayaLayanan.tsx");
const REGIONAL_PANELS_PATH = path.join(ROOT, "src/app/components/estimation/WorkspaceRegionalTariffPanels.tsx");
const WORKSPACE_HELPERS_PATH = path.join(ROOT, "src/app/components/estimation/workspaceHelpers.ts");
const BUAT_ORDER_PATH = path.join(ROOT, "src/app/components/BuatOrder.tsx");

let server: http.Server | null = null;
let baseUrl = "";
let adminToken = "";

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
  adminToken = ((await res.json()) as any).data.token;
});

after(() => {
  server?.closeAllConnections?.();
  server?.close();
});

test("TARIF STANDAR, BIAYA OPERASIONAL, WILAYAH HIERARCHY & SETTINGS INTEGRITY (Isolated DB)", async (t) => {
  await t.test("1. Opsi B SQLite schema migration is additive & idempotent without corrupting rows", () => {
    migrateServiceStandardPricingSchema(db);
    migrateServiceStandardPricingSchema(db);

    const stdCols = db.prepare("PRAGMA table_info(service_standard_pricing)").all() as Array<{ name: string }>;
    const stdColNames = new Set(stdCols.map((c) => c.name));
    assert.ok(stdColNames.has("service_id"));
    assert.ok(stdColNames.has("biaya_jasa_r2"));
    assert.ok(stdColNames.has("biaya_jasa_r4"));
    assert.ok(stdColNames.has("biaya_antar_saja"));
    assert.ok(stdColNames.has("biaya_jemput_saja"));
    assert.ok(stdColNames.has("biaya_antar_jemput"));

    const spcCols = db.prepare("PRAGMA table_info(service_pricing_configs)").all() as Array<{ name: string }>;
    const spcColNames = new Set(spcCols.map((c) => c.name));
    assert.ok(spcColNames.has("biaya_antar_saja"));
    assert.ok(spcColNames.has("biaya_jemput_saja"));
    assert.ok(spcColNames.has("tarif_status"));
    assert.ok(spcColNames.has("operational_tarif_status"));

    const standards = dbPricingRepository.getAllServiceStandards();
    assert.ok(standards.length >= 6);
  });

  await t.test("2. Set Tarif Standar API persists Jasa R2/R4 & 3 Operational Fees and enforces RBAC", async () => {
    const unauthRes = await fetch(`${baseUrl}/api/pricing/service-standards/perpanjangan-1-tahun`, {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ biayaJasaR2: 120000 }),
    });
    assert.strictEqual(unauthRes.status, 401);

    const updateRes = await fetch(`${baseUrl}/api/pricing/service-standards/perpanjangan-1-tahun`, {
      method: "PUT",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${adminToken}`,
      },
      body: JSON.stringify({
        biayaJasaR2: 175000,
        biayaJasaR4: 325000,
        biayaAntarSaja: 35000,
        biayaJemputSaja: 40000,
        biayaAntarJemput: 65000,
      }),
    });
    assert.strictEqual(updateRes.status, 200);
    const updated = ((await updateRes.json()) as any).data;
    assert.strictEqual(updated.biayaJasaR2, 175000);
    assert.strictEqual(updated.biayaJasaR4, 325000);
    assert.strictEqual(updated.biayaAntarSaja, 35000);
    assert.strictEqual(updated.biayaJemputSaja, 40000);
    assert.strictEqual(updated.biayaAntarJemput, 65000);

    const listRes = await fetch(`${baseUrl}/api/pricing/service-standards`, {
      headers: { Authorization: `Bearer ${adminToken}` },
    });
    assert.strictEqual(listRes.status, 200);
    const listData = ((await listRes.json()) as any).data as any[];
    const match = listData.find((s) => s.serviceId === "perpanjangan-1-tahun");
    assert.ok(match);
    assert.strictEqual(match.biayaAntarSaja, 35000);
    assert.strictEqual(match.biayaJemputSaja, 40000);
  });

  await t.test("3. Scoped regional apply (PROVINSI / KABKOTA / SAMSAT) updates standard offices and protects Khusus", async () => {
    const allSamsats = dbWilayahRepository
      .getAllSamsatOffices()
      .filter((s) => s.id !== "-" && s.id !== "__STANDARD__" && Boolean(s.nama_provinsi));
    const byProv = new Map<string, typeof allSamsats>();
    for (const s of allSamsats) {
      const prov = String(s.nama_provinsi || "").trim();
      if (!byProv.has(prov)) byProv.set(prov, []);
      byProv.get(prov)!.push(s);
    }
    const targetEntry = Array.from(byProv.entries()).find(([, list]) => list.length >= 2);
    assert.ok(targetEntry, "Expected a province with >= 2 Samsat offices");
    const [targetProv, provSamsats] = targetEntry!;
    const nonDkiSamsat = allSamsats.find((s) => String(s.nama_provinsi || "").trim() !== targetProv);
    assert.ok(nonDkiSamsat, "Expected a Samsat in another province");

    const protectedOffice = provSamsats[0];
    const standardOffice = provSamsats[1];

    // Mark protectedOffice as Khusus and ensure standardOffice is Standar before applying
    const putProtected = await fetch(`${baseUrl}/api/pricing/services/${encodeURIComponent(`perpanjangan-1-tahun:${protectedOffice.id}`)}`, {
      method: "PUT",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${adminToken}`,
      },
      body: JSON.stringify({
        serviceId: "perpanjangan-1-tahun",
        serviceName: "Perpanjangan 1 Tahun",
        samsatId: protectedOffice.id,
        wilayah: protectedOffice.wilayah,
        biayaJasaR2: 777000,
        biayaJasaR4: 888000,
        biayaAntarSaja: 91000,
        biayaJemputSaja: 92000,
        biayaAntarJemput: 155000,
        tarifStatus: "Khusus",
        operationalTarifStatus: "Khusus",
      }),
    });
    assert.strictEqual(putProtected.status, 200);

    const putStandard = await fetch(`${baseUrl}/api/pricing/services/${encodeURIComponent(`perpanjangan-1-tahun:${standardOffice.id}`)}`, {
      method: "PUT",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${adminToken}`,
      },
      body: JSON.stringify({
        serviceId: "perpanjangan-1-tahun",
        serviceName: "Perpanjangan 1 Tahun",
        samsatId: standardOffice.id,
        wilayah: standardOffice.wilayah,
        biayaJasaR2: 150000,
        biayaJasaR4: 250000,
        biayaAntarSaja: 25000,
        biayaJemputSaja: 25000,
        biayaAntarJemput: 50000,
        tarifStatus: "Standar",
        operationalTarifStatus: "Standar",
      }),
    });
    assert.strictEqual(putStandard.status, 200);

    const beforeNonDki = dbPricingRepository.getServicePricingById(`perpanjangan-1-tahun:${nonDkiSamsat!.id}`);

    const applyProvRes = await fetch(`${baseUrl}/api/pricing/service-standards/perpanjangan-1-tahun/apply`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${adminToken}`,
      },
      body: JSON.stringify({
        target: "ALL",
        standard: {
          biayaJasaR2: 190000,
          biayaJasaR4: 340000,
          biayaAntarSaja: 38000,
          biayaJemputSaja: 42000,
          biayaAntarJemput: 70000,
        },
        regionScope: {
          level: "PROVINSI",
          value: targetProv,
        },
        overridePolicy: "PRESERVE_EXISTING_CUSTOM",
      }),
    });
    assert.strictEqual(applyProvRes.status, 200);
    const applySummary = ((await applyProvRes.json()) as any).data;
    assert.ok(applySummary.updatedCount >= 1);
    assert.ok(applySummary.preservedCount >= 1);

    const afterProtected = dbPricingRepository.getServicePricingById(`perpanjangan-1-tahun:${protectedOffice.id}`);
    assert.strictEqual(afterProtected?.biayaJasaR2, 777000);
    assert.strictEqual(afterProtected?.biayaAntarSaja, 91000);
    assert.strictEqual(afterProtected?.tarifStatus, "Khusus");

    const afterStandard = dbPricingRepository.getServicePricingById(`perpanjangan-1-tahun:${standardOffice.id}`);
    assert.strictEqual(afterStandard?.biayaJasaR2, 190000);
    assert.strictEqual(afterStandard?.biayaJasaR4, 340000);
    assert.strictEqual(afterStandard?.biayaAntarSaja, 38000);
    assert.strictEqual(afterStandard?.biayaJemputSaja, 42000);
    assert.strictEqual(afterStandard?.biayaAntarJemput, 70000);
    assert.strictEqual(afterStandard?.tarifStatus, "Standar");

    const afterNonDki = dbPricingRepository.getServicePricingById(`perpanjangan-1-tahun:${nonDkiSamsat!.id}`);
    assert.strictEqual(afterNonDki?.biayaJasaR4, beforeNonDki?.biayaJasaR4);
    assert.strictEqual(afterNonDki?.biayaAntarJemput, beforeNonDki?.biayaAntarJemput);

    // KABKOTA & SAMSAT targeted apply verification on standardOffice
    if (standardOffice.nama_kabupaten_kota) {
      const applyKabRes = await fetch(`${baseUrl}/api/pricing/service-standards/perpanjangan-1-tahun/apply`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${adminToken}`,
        },
        body: JSON.stringify({
          target: "BIAYA_OPERASIONAL",
          standard: {
            biayaAntarSaja: 41000,
            biayaJemputSaja: 44000,
            biayaAntarJemput: 75000,
          },
          regionScope: { level: "KABKOTA", value: standardOffice.nama_kabupaten_kota },
          overridePolicy: "PRESERVE_EXISTING_CUSTOM",
        }),
      });
      assert.strictEqual(applyKabRes.status, 200);
      const afterKab = dbPricingRepository.getServicePricingById(`perpanjangan-1-tahun:${standardOffice.id}`);
      assert.strictEqual(afterKab?.biayaAntarSaja, 41000);
      assert.strictEqual(afterKab?.biayaJemputSaja, 44000);
      assert.strictEqual(afterKab?.biayaAntarJemput, 75000);
    }

    const applySamsatRes = await fetch(`${baseUrl}/api/pricing/service-standards/perpanjangan-1-tahun/apply`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${adminToken}`,
      },
      body: JSON.stringify({
        target: "TARIF_JASA",
        standard: { biayaJasaR2: 195000, biayaJasaR4: 355000 },
        regionScope: { level: "SAMSAT", samsatIds: [standardOffice.id] },
        overridePolicy: "PRESERVE_EXISTING_CUSTOM",
      }),
    });
    assert.strictEqual(applySamsatRes.status, 200);
    const afterSingle = dbPricingRepository.getServicePricingById(`perpanjangan-1-tahun:${standardOffice.id}`);
    assert.strictEqual(afterSingle?.biayaJasaR2, 195000);
    assert.strictEqual(afterSingle?.biayaJasaR4, 355000);

    // Ensure no __STANDARD__ pseudo-Samsat rows exist in API list
    const configsRes = await fetch(`${baseUrl}/api/pricing/services`, {
      headers: { Authorization: `Bearer ${adminToken}` },
    });
    assert.strictEqual(configsRes.status, 200);
    const cfgs = ((await configsRes.json()) as any).data as any[];
    assert.ok(!cfgs.some((c) => c.samsatId === "__STANDARD__"));
  });

  await t.test("4. UI removes Cakupan Pulau and uses Wilayah Hierarchy + Operational Table + B2 decoupling", () => {
    const biayaSrc = fs.readFileSync(BIAYA_LAYANAN_PATH, "utf-8");
    const regionalSrc = fs.readFileSync(REGIONAL_PANELS_PATH, "utf-8");
    const helpersSrc = fs.readFileSync(WORKSPACE_HELPERS_PATH, "utf-8");
    const buatOrderSrc = fs.readFileSync(BUAT_ORDER_PATH, "utf-8");
    const combinedUi = `${biayaSrc}\n${regionalSrc}\n${helpersSrc}`;

    assert.ok(!/Cakupan:\s*Pulau|selectedPulau|pulauFilter/i.test(combinedUi), "Pulau filter must not exist in Workspace V9 UI");
    assert.ok(helpersSrc.includes("Tarif & Biaya Operasional") && helpersSrc.includes('id: "TJOP"'));
    assert.ok(regionalSrc.includes('id="table-tarif-operasional-unified"') && regionalSrc.includes('id="btn-open-edit-massal"'));
    assert.ok(regionalSrc.includes('id="card-tarif-standar-unified"'));
    assert.strictEqual(regionalSrc.includes("tab-section-tarif-jasa"), false);
    assert.ok(regionalSrc.includes("Semua Kab/Kota"));
    assert.ok(buatOrderSrc.includes("showInForm !== false"));
    assert.ok(buatOrderSrc.includes("showInBreakdown !== false"));
    assert.ok(buatOrderSrc.includes("resolveOperationalFee"));
  });

  await t.test("5. Operational fee resolver distinguishes Antar Saja, Jemput Saja, Antar & Jemput, Datang Langsung, and legacy fallback", () => {
    const modernFee = {
      biayaAntarSaja: 35000,
      biayaJemputSaja: 42000,
      biayaAntarJemput: 68000,
      antarJemputEnabled: true,
    };
    assert.strictEqual(resolveOperationalFee({ metodeLayanan: "Datang Langsung", antarJemputMode: "Antar & Jemput", feeConfig: modernFee }).effectiveFee, 0);
    assert.strictEqual(resolveOperationalFee({ metodeLayanan: "Antar Jemput", antarJemputMode: "Antar Saja", feeConfig: modernFee }).effectiveFee, 35000);
    assert.strictEqual(resolveOperationalFee({ metodeLayanan: "Antar Jemput", antarJemputMode: "Jemput Saja", feeConfig: modernFee }).effectiveFee, 42000);
    assert.strictEqual(resolveOperationalFee({ metodeLayanan: "Antar Jemput", antarJemputMode: "Antar & Jemput", feeConfig: modernFee }).effectiveFee, 68000);

    // Legacy null columns fallback cleanly to biayaAntarJemput
    const legacyFee = {
      biayaAntarSaja: null,
      biayaJemputSaja: null,
      biayaAntarJemput: 50000,
      antarJemputEnabled: true,
    };
    assert.strictEqual(resolveOperationalFee({ metodeLayanan: "Antar Jemput", antarJemputMode: "Antar Saja", feeConfig: legacyFee }).effectiveFee, 50000);
    assert.strictEqual(resolveOperationalFee({ metodeLayanan: "Antar Jemput", antarJemputMode: "Jemput Saja", feeConfig: legacyFee }).effectiveFee, 50000);

    // Public pricing estimator excludes pseudo samsats and stays stable
    const masterSvc = serviceRepository.getAll().find((s) => s.nama_layanan === "Perpanjangan 1 Tahun");
    assert.ok(masterSvc, "Expected Perpanjangan 1 Tahun service record");
    const pub = calculatePublicOrderPricing({
      masterService: masterSvc!,
      officeAsal: dbWilayahRepository.getSamsatOfficeById("samsat-jakarta-timur"),
      metodeLayanan: "Antar Jemput",
      tipeKendaraan: "Motor",
      pkbDasar: 500000,
    });
    assert.ok(pub.totalEstimasiAwal > 0);
  });

  await t.test("6. showInForm, showInBreakdown, includesInTotal, and isActive work independently end-to-end & persist in SQLite", async () => {
    const baseTpl = JSON.parse(JSON.stringify(DEFAULT_R4_5YEAR_TEMPLATE));
    const genComps = resolveTemplateGeneralCostComponents(baseTpl).map((g) => {
      if (g.variableKey === "swdkllj") {
        return {
          ...g,
          isActive: true,
          includesInTotal: true,
          showInForm: false,
          showInBreakdown: false,
          nominalSourceMode: "fixed" as const,
          defaultValue: 143000,
        };
      }
      if (g.variableKey === "penerbitanTnkb") {
        return {
          ...g,
          isActive: true,
          includesInTotal: false,
          showInForm: true,
          showInBreakdown: true,
          nominalSourceMode: "fixed" as const,
          defaultValue: 100000,
        };
      }
      return g;
    });

    const syncedTpl = syncGeneralCostComponentsToTemplate(
      {
        ...baseTpl,
        serviceFeeInputSettings: {
          tarifJasaShowInForm: false,
          antarSajaShowInForm: true,
          jemputSajaShowInForm: false,
          antarJemputShowInForm: true,
          pkbBerlakuSdShowInForm: false,
          masaBerlakuStnkShowInForm: false,
        },
      },
      genComps
    );

    // Verify validator + DB persistence via PUT /api/estimation/templates/:id
    const putTplRes = await fetch(`${baseUrl}/api/estimation/templates/${syncedTpl.id}`, {
      method: "PUT",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${adminToken}`,
      },
      body: JSON.stringify({
        generalCostComponents: syncedTpl.generalCostComponents,
        serviceFeeInputSettings: syncedTpl.serviceFeeInputSettings,
      }),
    });
    assert.strictEqual(putTplRes.status, 200);
    const savedTpl = await estimationService.getTemplateById(syncedTpl.id);
    const savedSwd = savedTpl.generalCostComponents?.find((g) => g.variableKey === "swdkllj");
    assert.strictEqual(savedSwd?.showInForm, false);
    assert.strictEqual(savedSwd?.showInBreakdown, false);
    assert.strictEqual(savedSwd?.includesInTotal, true);
    assert.strictEqual(savedTpl.serviceFeeInputSettings?.tarifJasaShowInForm, false);
    assert.strictEqual(savedTpl.serviceFeeInputSettings?.jemputSajaShowInForm, false);
    assert.strictEqual(savedTpl.serviceFeeInputSettings?.pkbBerlakuSdShowInForm, false);
    assert.strictEqual(savedTpl.serviceFeeInputSettings?.masaBerlakuStnkShowInForm, false);

    // Rules + Order integration: SWDKLLJ hidden from Form & Breakdown, STILL included in headerTotal & grandTotal!
    const rules = resolveGeneralCostRulesForVehicle({
      vehicleType: "Mobil",
      template: syncedTpl,
      hasExplicitPkbInput: true,
      calculatedPkbAmount: 1500000,
      calculatedOpsenPkbAmount: 200000,
    });
    assert.strictEqual(rules.swdkllj.showInForm, false);
    assert.strictEqual(rules.swdkllj.showInBreakdown, false);
    assert.strictEqual(rules.swdkllj.isActive, true);
    assert.strictEqual(rules.swdkllj.configuredAmount, 143000);

    const formFields = createInitialGeneralCostFormState(rules);
    const engineResult = calculateEstimation(
      {
        pkbDasar: 1500000,
        tanggalJatuhTempo: "2026-12-01",
        tanggalEstimasi: "2026-11-01",
        programSamsat: "NORMAL",
        wilayahAsal: "DKI Jakarta",
        wilayahTujuan: "DKI Jakarta",
      },
      syncedTpl
    );
    const integration = buildOrderGeneralCostIntegration({
      vehicleType: "Mobil",
      template: syncedTpl,
      formFields,
      rules,
      baseBreakdown: [],
    });
    assert.strictEqual(integration.snapshot.items.swdkllj.showInForm, false);
    assert.strictEqual(integration.snapshot.items.swdkllj.showInBreakdown, false);
    assert.strictEqual(integration.snapshot.items.swdkllj.estimatedAmount, 143000);

    // Step 2 SWDKLLJ hides SWDKLLJ pokok rows because showInBreakdown=false, BUT headerTotal STILL counts Rp 143.000!
    const swdLines = resolveStep2SwdklljGroupLines({
      result: engineResult,
      isManualSwdkllj: false,
      manualSwdklljAmount: 0,
      includeZeroLines: false,
      generalSnap: integration.snapshot,
    });
    assert.strictEqual(swdLines.rows.length, 0);
    assert.strictEqual(swdLines.headerTotal, 143000);

    // Extended Admin TNKB has includesInTotal=false & showInBreakdown=true -> visible in rows, excluded from headerTotal!
    const extLines = resolveStep2ExtendedAdminGroupLines({
      result: engineResult,
      generalSnap: integration.snapshot,
    });
    const tnkbRow = extLines.rows.find((r) => r.id === "admin-tnkb" || r.id === "penerbitan-tnkb");
    assert.ok(tnkbRow);
    assert.strictEqual(tnkbRow?.includesInTotal, false);
    assert.strictEqual(tnkbRow?.isExcludedFromTotal, true);
    assert.ok(extLines.headerTotal < (extLines.rows.reduce((s, r) => s + r.amount, 0)));

    // Simulation breakdown sync + Mutasi active Rp 0 inclusion without duplicates
    const simResult = buildVehicleSimulationResult({
      vehicle: "Mobil",
      serviceName: "Perpanjangan 5 Tahun",
      template: syncedTpl,
      samsatDraft: {
        biayaJasaR2: "300000",
        jasaR2Enabled: true,
        biayaJasaR4: "500000",
        jasaR4Enabled: true,
        biayaKhususR2: "0",
        khususR2Enabled: false,
        biayaKhususR4: "0",
        khususR4Enabled: false,
        biayaAntarSaja: "35000",
        biayaJemputSaja: "40000",
        biayaAntarJemput: "65000",
        antarJemputEnabled: true,
        antarJemputIncludesInTotal: true,
        antarJemputMode: "Antar Saja",
        biayaLainnya: [],
        selectedComponents: { "mutasi-cf": true },
        selectedComponentsR2: {},
        componentIncludesInTotal: { "mutasi-cf": true },
        componentIncludesInTotalR2: {},
      },
      masterItems: [
        {
          id: "mutasi-cf",
          code: "MK-02",
          name: "Cek Fisik (Bantuan)",
          category: "Mutasi Keluar",
          active: true,
          basePrice: 0,
          basePriceR2: 0,
          vehicleScope: "ALL",
        },
        {
          id: "mutasi-motor-only",
          code: "MM-09",
          name: "Item Khusus Motor",
          category: "Mutasi Masuk",
          active: true,
          basePrice: 55000,
          basePriceR2: 55000,
          vehicleScope: "Motor",
        },
      ],
      simulationInput: {
        pkbDasar: 1500000,
        tanggalJatuhTempo: "2026-12-01",
        tanggalEstimasi: "2026-11-01",
        programSamsat: "NORMAL",
        wilayahTujuan: "DKI Jakarta",
      },
    });
    assert.ok(!simResult.items.some((i) => i.id.includes("swdkllj")), "Hidden SWDKLLJ should not appear in breakdown items");
    assert.ok(simResult.items.some((i) => i.id === "mutasi-cf" && i.amount === 0), "Active Mutasi Rp 0 must remain visible");
    assert.ok(!simResult.items.some((i) => i.id === "mutasi-motor-only"), "Motor-scoped Mutasi item must not leak into Mobil simulation");
    const opsItem = simResult.items.find((i) => i.id === "sim-antar-jemput");
    assert.strictEqual(opsItem?.amount, 35000);
    assert.strictEqual(new Set(simResult.items.map((i) => i.id)).size, simResult.items.length, "No duplicate simulation item IDs");
  });

  await t.test("7. Historical orders stay 100% immutable when Tarif Standar changes afterwards", async () => {
    const svcPerp1Th = serviceRepository.getAll().find((s) => s.nama_layanan === "Perpanjangan 1 Tahun");
    assert.ok(svcPerp1Th, "Expected active service record for Perpanjangan 1 Tahun");
    const created = await orderService.createOrder({
      customer: "Test Immutability Client",
      namaPemilik: "Test Immutability Client",
      nomorHP: "081234567899",
      layanan: svcPerp1Th!.nama_layanan,
      serviceId: svcPerp1Th!.id,
      samsatAsalId: "samsat-jakarta-timur",
      wilayahSamsatAsal: "Jakarta Timur",
      metodeLayanan: "Antar Jemput",
      jenisKendaraan: "Motor",
      tahunKendaraan: "2023",
      nopol: "B 4321 XYZ",
      pkbBerlakuSd: "2027-01-01",
      biayaJasa: 195000,
      biayaSamsat: 350000,
      biayaAntarJemput: 35000,
      totalEstimasi: 580000,
      costSnapshot: {
        serviceId: "perpanjangan-1-tahun",
        serviceName: "Perpanjangan 1 Tahun",
        samsatId: "samsat-jakarta-timur",
        samsatName: "Jakarta Timur",
        metodeLayanan: "Antar Jemput",
        biayaJasa: 195000,
        biayaSamsat: 350000,
        biayaAntarJemput: 35000,
        pkb: 315000,
        swdkllj: 35000,
        dendaSwdkllj: 0,
        totalEstimasi: 580000,
        breakdown: [],
        createdAt: new Date().toISOString(),
      },
      createdBy: "admin",
      createdById: "usr-admin",
      createdByRole: "administrator",
    });

    // Mutate Tarif Standar afterwards
    await dbPricingRepository.upsertServiceStandard("perpanjangan-1-tahun", {
      biayaJasaR2: 999000,
      biayaAntarSaja: 88000,
    });
    await dbPricingRepository.applyServiceStandardToTargets("perpanjangan-1-tahun", {
      target: "ALL",
      overridePolicy: "OVERWRITE_ALL",
      regionScope: { level: "ALL" },
    });

    const fetchedRes = await fetch(`${baseUrl}/api/orders/${encodeURIComponent(created.orderNo)}`, {
      headers: { Authorization: `Bearer ${adminToken}` },
    });
    assert.strictEqual(fetchedRes.status, 200);
    const fetchedOrder = ((await fetchedRes.json()) as any).data;
    assert.strictEqual(fetchedOrder.biayaJasa, 195000);
    assert.strictEqual(fetchedOrder.biayaAntarJemput, 35000);
    assert.strictEqual(fetchedOrder.totalEstimasi, 580000);
    assert.strictEqual(fetchedOrder.costSnapshot?.biayaJasa, 195000);
    assert.strictEqual(fetchedOrder.costSnapshot?.biayaAntarJemput, 35000);
  });

  await t.test("8. Granular 5-field Edit Massal updates only checked fields & targeted region", async () => {
    await dbPricingRepository.upsertServiceStandard("perpanjangan-1-tahun", {
      biayaJasaR2: 200000,
      biayaJasaR4: 250000,
      biayaAntarSaja: 50000,
      biayaJemputSaja: 50000,
      biayaAntarJemput: 50000,
    });
    // Replicate only Tarif R2 + Antar Saja for Daerah Khusus Ibukota Jakarta (leaving R4, Jemput Saja, Antar Jemput & outside regions untouched)
    const beforeNonDki = dbPricingRepository.getServicePricingById("perpanjangan-1-tahun:samsat-depok");
    const partialRes = await dbPricingRepository.batchReplicateServicePricing({
      serviceId: "perpanjangan-1-tahun",
      serviceName: "Perpanjangan 1 Tahun",
      sourceConfig: {
        biayaJasaLengkap: 250000,
        biayaJasaR4: 999000,
        biayaJasaR2: 222000,
        biayaAntarSaja: 66000,
        biayaJemputSaja: 888000,
        biayaAntarJemput: 777000,
        jasaLengkapEnabled: true,
        jasaR4Enabled: true,
        jasaR2Enabled: true,
        antarJemputEnabled: true,
        antarJemputMode: "Antar & Jemput",
      },
      scope: {
        applyBiayaLayanan: true,
        applyBiayaTambahan: true,
        applyJasaR2: true,
        applyJasaR4: false,
        applyAntarSaja: true,
        applyJemputSaja: false,
        applyAntarJemput: false,
        applyBiayaLainnya: false,
        applyKomponenSamsat: false,
        regionScope: { level: "PROVINSI", value: "Daerah Khusus Ibukota Jakarta" },
      },
      overridePolicy: "OVERWRITE_ALL",
    });
    assert.ok(partialRes.updatedCount > 0);
    const listRes = await fetch(`${baseUrl}/api/pricing/services`, {
      headers: { Authorization: `Bearer ${adminToken}` },
    });
    assert.strictEqual(listRes.status, 200);
    const rows = ((await listRes.json()) as any).data as any[];
    const dkiRow = rows.find((r) => r.serviceId === "perpanjangan-1-tahun" && r.samsatId === "samsat-jakarta-timur");
    assert.ok(dkiRow, "DKI Jakarta row must exist");
    assert.strictEqual(dkiRow.biayaJasaR2, 222000, "Checked Tarif R2 must update");
    assert.strictEqual(dkiRow.biayaAntarSaja, 66000, "Checked Antar Saja must update");
    assert.notStrictEqual(dkiRow.biayaJasaR4, 999000, "Unchecked Tarif R4 must NOT be overwritten");
    assert.notStrictEqual(dkiRow.biayaJemputSaja, 888000, "Unchecked Jemput Saja must NOT be overwritten");
    assert.notStrictEqual(dkiRow.biayaAntarJemput, 777000, "Unchecked Antar Jemput must NOT be overwritten");
    const nonDkiRow = rows.find((r) => r.serviceId === "perpanjangan-1-tahun" && r.samsatId === "samsat-depok");
    if (nonDkiRow && beforeNonDki) {
      assert.strictEqual(nonDkiRow.biayaJasaR2, beforeNonDki.biayaJasaR2, "Samsat outside DKI Jakarta R2 must NOT change");
      assert.strictEqual(nonDkiRow.biayaAntarSaja, beforeNonDki.biayaAntarSaja, "Samsat outside DKI Jakarta Antar Saja must NOT change");
    }
  });

  await t.test("9. Cleanup & 10-bug integration parity (freeBbn, STNK overdue, generalOverrides, OPSEN, biayaLainnya, toggles, data_json)", async () => {
    // A. Tahunan & 5Y templates include opsen-pkb component and return 0 when opsenPkbNominal = 0 (not BBN Jabar 40%*1.2)
    assert.ok(
      DEFAULT_R4_ANNUAL_TEMPLATE.components.some((c) => c.id === "opsen-pkb" || c.ruleId === "OPSEN_PKB"),
      "DEFAULT_R4_ANNUAL_TEMPLATE must expose opsen-pkb in Category C"
    );
    const annualOpsenZero = calculateEstimation(
      { pkbDasar: 1000000, tanggalJatuhTempo: "2027-01-01", tanggalEstimasi: "2026-11-01", programSamsat: "NORMAL" },
      { ...DEFAULT_R4_ANNUAL_TEMPLATE, opsenPkbNominal: 0 }
    );
    const annualOpsenItem = annualOpsenZero.items.find((i) => i.id === "opsen-pkb" || i.ruleId === "OPSEN_PKB");
    assert.strictEqual(annualOpsenItem?.amount ?? 0, 0, "Tahunan OPSEN must remain 0 when nominal=0 (never BBN 40%*1.2)");

    // B. freeBbn=false activates BBNKB on Balik Nama simulation even without manual mutation, and generalVariableOverrides reaches custom formulaCtx
    const bbnTpl = {
      ...DEFAULT_R4_BBN_TEMPLATE,
      kelipatanPembulatan: 10000,
      components: DEFAULT_R4_BBN_TEMPLATE.components.map((c) =>
        c.id === "jasa"
          ? {
              ...c,
              valueType: "formula" as const,
              customFormula: { mode: "formula" as const, tokens: ["var:general_pkb" as any, "*", "0.1"] },
            }
          : c
      ),
    };
    const simBbnPaid = buildVehicleSimulationResult({
      vehicle: "Mobil",
      serviceName: "Balik Nama",
      template: bbnTpl,
      samsatDraft: {
        biayaJasaR2: "300000",
        jasaR2Enabled: false,
        biayaJasaR4: "500000",
        jasaR4Enabled: true,
        biayaKhususR2: "0",
        khususR2Enabled: false,
        biayaKhususR4: "0",
        khususR4Enabled: false,
        biayaAntarSaja: "35000",
        biayaJemputSaja: "40000",
        biayaAntarJemput: "65000",
        antarJemputEnabled: false,
        antarJemputIncludesInTotal: true,
        antarJemputMode: "Antar & Jemput",
        biayaLainnya: [{ id: "ext-1", label: "Kustom Test", nominal: 12345, enabled: true, includesInTotal: true }],
        selectedComponents: { "stnk-luar-daerah": true },
        selectedComponentsR2: {},
        componentIncludesInTotal: { "stnk-luar-daerah": true },
        componentIncludesInTotalR2: {},
      },
      masterItems: [
        {
          id: "stnk-luar-daerah",
          code: "MM-01",
          name: "STNK Luar Daerah Test",
          category: "Mutasi Masuk",
          active: true,
          basePrice: 110000,
          basePriceR2: 75000,
          vehicleScope: "ALL",
        },
      ],
      mutasiPricesOverride: {
        "stnk-luar-daerah": { r4: "150000", r2: "90000" },
      },
      simulationInput: {
        pkbDasar: 1000000,
        tanggalJatuhTempo: "2026-12-01",
        tanggalBerlakuStnk: "2025-12-01",
        tanggalEstimasi: "2026-11-01",
        programSamsat: "NORMAL",
        wilayahTujuan: "DKI Jakarta",
        njkb: 100000000,
        freeBbn: false,
        generalVariableOverrides: { pkb: 2000000 },
      },
    });
    assert.ok(simBbnPaid.items.some((i) => i.name.includes("Kustom Test") && i.amount === 12345), "Simulasi must include active biayaLainnya");
    assert.ok((simBbnPaid.items.find((i) => i.id === "bbn" || i.id === "bbnkb")?.amount ?? 0) > 0, "Simulasi freeBbn=false must compute non-zero BBNKB");
    assert.strictEqual(
      simBbnPaid.items.find((i) => i.id === "stnk-luar-daerah")?.amount,
      150000,
      "Simulasi must use mutasiPricesOverride (per-Samsat override)"
    );
    assert.strictEqual(simBbnPaid.totalJasaDanOperasional > 0, true);
    assert.strictEqual(
      simBbnPaid.items.find((i) => i.id === "sim-antar-jemput")?.amount ?? 0,
      0,
      "Simulasi must set courier fee to 0 when antarJemputEnabled=false"
    );
    assert.strictEqual(simBbnPaid.grandTotal % 10000, 0, "Simulasi grandTotal must honor template kelipatanPembulatan=10000");

    // Disabled R2 jasa toggle zeroes R2 service fee in Simulasi
    const simR2Disabled = buildVehicleSimulationResult({
      vehicle: "Motor",
      serviceName: "Perpanjangan 1 Tahun",
      template: DEFAULT_R4_ANNUAL_TEMPLATE,
      samsatDraft: {
        biayaJasaR2: "225000",
        jasaR2Enabled: false,
        biayaJasaR4: "400000",
        jasaR4Enabled: true,
        biayaKhususR2: "0",
        khususR2Enabled: false,
        biayaKhususR4: "0",
        khususR4Enabled: false,
        biayaAntarSaja: "25000",
        biayaJemputSaja: "25000",
        biayaAntarJemput: "50000",
        antarJemputEnabled: true,
        antarJemputIncludesInTotal: true,
        antarJemputMode: "Datang Langsung",
        biayaLainnya: [],
        selectedComponents: {},
        selectedComponentsR2: {},
        componentIncludesInTotal: {},
        componentIncludesInTotalR2: {},
      },
      masterItems: [],
      simulationInput: {
        pkbDasar: 300000,
        tanggalJatuhTempo: "2026-12-01",
        tanggalEstimasi: "2026-11-01",
        programSamsat: "NORMAL",
        wilayahTujuan: "DKI Jakarta",
      },
    });
    assert.strictEqual(simR2Disabled.items.find((i) => i.category === "JASA")?.amount ?? 0, 0);

    // C. Category B signature preserves template_rule / percentage_pkb without collapsing to manual
    const mockVehDraft = {
      koefDenda: "0.48",
      pembagiBulan: "12",
      kelipatanPembulatan: "1000",
      swdklljPokok: "143000",
      dendaSwdkllj: "100000",
      biayaCetakSkp: "0",
      adminStnk: "200000",
      adminTnkb: "100000",
      components: [],
      generalCostComponents: [
        { variableKey: "pkb", label: "PKB", nominal: 0, ratePercentage: 0, isActive: true, showInForm: true, showInBreakdown: true, includesInTotal: true, nominalSourceMode: "template_rule" },
      ],
    };
    const catBSig = extractGeneralCategorySignature(
      {
        Mobil: mockVehDraft,
        Motor: mockVehDraft,
        selectedComponents: {},
        selectedComponentsR2: {},
        mutasiPrices: {},
      } as any,
      "B"
    );
    assert.ok(catBSig.includes("template_rule"), "Category B signature must preserve template_rule mode");

    // D. dbPricingRepository upsert strips nested data_json and SQL column aliases on write & read
    dbPricingRepository.upsertServicePricing("perpanjangan-1-tahun:samsat-jakarta-timur", {
      serviceId: "perpanjangan-1-tahun",
      serviceName: "Perpanjangan 1 Tahun",
      samsatId: "samsat-jakarta-timur",
      wilayah: "Jakarta Timur",
      biayaJasaR2: 205000,
      biayaJasaR4: 265000,
      data_json: JSON.stringify({ nestedStale: true }),
      biaya_jasa: 999999,
      service_id: "stale",
    } as any);
    const rawDbRow = db
      .prepare("SELECT data_json FROM service_pricing_configs WHERE id = ?")
      .get("perpanjangan-1-tahun:samsat-jakarta-timur") as { data_json: string } | undefined;
    assert.ok(rawDbRow, "Row must exist in service_pricing");
    const parsedStored = JSON.parse(rawDbRow.data_json);
    assert.strictEqual("data_json" in parsedStored, false, "Stored data_json must never nest data_json");
    assert.strictEqual("biaya_jasa" in parsedStored, false, "Stored data_json must strip SQL alias columns");
  });

  await t.test("10. Phase 2B Single Writer Pricing: rejects nested data_json & snake_case HTTP writes (400) + canonicalizes apply/batch/rename", async () => {
    // 1. HTTP POST /api/pricing/services rejects nested data_json and snake_case aliases with HTTP 400
    const badPostNested = await fetch(`${baseUrl}/api/pricing/services`, {
      method: "POST",
      headers: { "Content-Type": "application/json", Authorization: `Bearer ${adminToken}` },
      body: JSON.stringify({
        serviceName: "Perpanjangan 1 Tahun",
        wilayah: "Jakarta Barat",
        biayaJasa: 250000,
        data_json: "{\"nested\":true}",
      }),
    });
    assert.strictEqual(badPostNested.status, 400, "POST with nested data_json must fail with HTTP 400");

    const badPostAlias = await fetch(`${baseUrl}/api/pricing/services`, {
      method: "POST",
      headers: { "Content-Type": "application/json", Authorization: `Bearer ${adminToken}` },
      body: JSON.stringify({
        serviceName: "Perpanjangan 1 Tahun",
        wilayah: "Jakarta Barat",
        biaya_jasa: 250000,
      }),
    });
    assert.strictEqual(badPostAlias.status, 400, "POST with snake_case SQL alias must fail with HTTP 400");

    // 2. HTTP PUT /api/pricing/services/:id rejects nested data_json and snake_case aliases with HTTP 400
    const badPut = await fetch(`${baseUrl}/api/pricing/services/perpanjangan-1-tahun:samsat-jakarta-timur`, {
      method: "PUT",
      headers: { "Content-Type": "application/json", Authorization: `Bearer ${adminToken}` },
      body: JSON.stringify({
        serviceId: "perpanjangan-1-tahun",
        serviceName: "Perpanjangan 1 Tahun",
        samsatId: "samsat-jakarta-timur",
        wilayah: "Jakarta Timur",
        biayaJasaR4: 280000,
        biaya_jasa: 280000,
      }),
    });
    assert.strictEqual(badPut.status, 400, "PUT with snake_case SQL alias must fail with HTTP 400");

    // 3. HTTP POST /api/pricing/services/batch-replicate rejects data_json or snake_case inside sourceConfig
    const badBatch = await fetch(`${baseUrl}/api/pricing/services/batch-replicate`, {
      method: "POST",
      headers: { "Content-Type": "application/json", Authorization: `Bearer ${adminToken}` },
      body: JSON.stringify({
        serviceId: "perpanjangan-1-tahun",
        serviceName: "Perpanjangan 1 Tahun",
        sourceConfig: {
          biayaJasaLengkap: 250000,
          data_json: "{\"stale\":true}",
          samsat_id: "samsat-jakarta-timur",
        },
        scope: { applyBiayaLayanan: true, applyBiayaTambahan: false, applyBiayaLainnya: false },
        overridePolicy: "PRESERVE_EXISTING_CUSTOM",
      }),
    });
    assert.strictEqual(badBatch.status, 400, "batch-replicate with nested data_json/alias in sourceConfig must fail with HTTP 400");

    // 4. applyServiceStandardToTargets & batchReplicateServicePricing cleanse & keep all stored data_json flat without SQL aliases
    db.prepare(
      `INSERT INTO service_pricing_configs (
        id, service_id, service_name, samsat_id, wilayah, biaya_jasa, biaya_antar_jemput, data_json, updated_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, datetime('now'))
      ON CONFLICT(id) DO UPDATE SET data_json = excluded.data_json`
    ).run(
      "perpanjangan-1-tahun:samsat-depok",
      "perpanjangan-1-tahun",
      "Perpanjangan 1 Tahun",
      "samsat-depok",
      "Depok",
      210000,
      50000,
      JSON.stringify({
        id: "perpanjangan-1-tahun:samsat-depok",
        serviceId: "perpanjangan-1-tahun",
        serviceName: "Perpanjangan 1 Tahun",
        samsatId: "samsat-depok",
        wilayah: "Depok",
        biayaJasa: 210000,
        biayaJasaR4: 210000,
        biayaJasaR2: 180000,
        biaya_jasa: 999999,
        data_json: "{\"oldNested\":true}",
      })
    );

    dbPricingRepository.applyServiceStandardToTargets({
      serviceId: "perpanjangan-1-tahun",
      target: "ALL",
      overridePolicy: "OVERWRITE_ALL",
      regionScope: { level: "SAMSAT", samsatIds: ["samsat-depok"] },
    });

    const depokAfterStd = db
      .prepare("SELECT service_name, data_json FROM service_pricing_configs WHERE id = ?")
      .get("perpanjangan-1-tahun:samsat-depok") as { service_name: string; data_json: string };
    const parsedDepok = JSON.parse(depokAfterStd.data_json);
    assert.strictEqual("data_json" in parsedDepok, false, "applyServiceStandardToTargets must strip nested data_json");
    assert.strictEqual("biaya_jasa" in parsedDepok, false, "applyServiceStandardToTargets must strip SQL alias columns");

    // 5. renameServiceInPricingConfigs updates BOTH service_name column and data_json.serviceName through persistServicePricingRow
    const renamedCount = dbPricingRepository.renameServiceInPricingConfigs(
      "perpanjangan-1-tahun",
      "svc-perp-1th",
      "Perpanjangan 1 Tahun (Renamed)"
    );
    assert.ok(renamedCount > 0, "renameServiceInPricingConfigs must update rows");
    const depokAfterRename = db
      .prepare("SELECT service_name, data_json FROM service_pricing_configs WHERE id = ?")
      .get("perpanjangan-1-tahun:samsat-depok") as { service_name: string; data_json: string };
    assert.strictEqual(depokAfterRename.service_name, "Perpanjangan 1 Tahun (Renamed)");
    assert.strictEqual(JSON.parse(depokAfterRename.data_json).serviceName, "Perpanjangan 1 Tahun (Renamed)");

    // Restore original display name for isolation hygiene
    dbPricingRepository.renameServiceInPricingConfigs(
      "perpanjangan-1-tahun",
      "svc-perp-1th",
      "Perpanjangan 1 Tahun"
    );
  });
});
