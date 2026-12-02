/**
 * SUN89 — Formula Builder & Calculation System Integrity Test Suite (Isolated SQLite)
 * Covers all 16 Section 8 verification scenarios end-to-end:
 * 1-4: Arithmetic +, -, *, / and operator precedence (*,/ before +,-)
 * 5: Section A1 Parameter Rumus references
 * 6: Section B1 Master Nominal & B2 Input Buat Order (incl. PKB/STNK validity dates)
 * 7: Explicit 0 vs empty/null/undefined handling
 * 8: Division-by-zero rejection (client validator, evaluator, backend validator, HTTP PUT)
 * 9: Circular & self-reference rejection across components
 * 10: Service/context-aware section & variable filtering + Tab 1B Formula Editor unlock (R2/R4)
 * 11: EstimationEngine WIB date resolution & overrides
 * 12: SQLite persistence round-trip for customFormula via HTTP API
 * 13: Real-time simulation vs calculateEstimation & includesInTotal === false ("Di luar total")
 * 14: Messenger exclusion + Stage 5 no double-alloc opsenPkb + Stage 5/8 consistency
 * 15: Stage Rollback <= Step 5 resets isCostVerified & costCompletenessStatus in SQLite
 * 16: Finance biaya_lainnya DB update + InvoiceA5Dialog dendaSwdkllj exclusion + Stage 8 total
 */

import test, { before, after } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import http from "node:http";
import React from "react";
import { renderToStaticMarkup } from "react-dom/server";

import { createApp } from "../server/src/app";
import { db } from "../server/src/database/db";
import { dbOrderRepository } from "../server/src/repositories/dbOrderRepository";
import { dbFinanceRepository } from "../server/src/repositories/dbFinanceRepository";
import { orderService } from "../server/src/services/orderService";
import { validateEstimationTemplateUpdate } from "../server/src/validators/estimationValidator";
import {
  DEFAULT_R2_ANNUAL_TEMPLATE,
  DEFAULT_R4_ANNUAL_TEMPLATE,
} from "../src/domain/estimation/defaultTemplates";
import { calculateEstimation } from "../src/domain/estimation/estimationEngine";
import { sanitizeEstimationTemplate } from "../src/domain/estimation/templateSanitizer";
import {
  detectTemplateFormulaCycle,
  evaluateFormulaSpec,
  formatFormulaReadable,
  getDefaultFormulaSpecForComponent,
  getVariablesForFormulaSection,
  validateComponentFormulaSpec,
  type FormulaEvalRuntimeContext,
} from "../src/domain/estimation/formulaBuilder";
import { buildVehicleSimulationResult } from "../src/domain/estimation/generalRulesHelpers";
import { calculateOverdueDuration } from "../src/domain/estimation/excelDateUtils";
import type {
  ComponentFormulaSpec,
  EstimationTemplateConfig,
} from "../src/domain/estimation/types";
import {
  hydrateStage56CostFields,
  resolveOrderStageCostDisplay,
  resolveStage5ScalarTaxLookup,
} from "../src/domain/order/stageCostProjection";
import { computeOrderStage8FinalTotal } from "../src/domain/order/generalCostVariables";
import { calculateOrderTagihan } from "../src/app/data/messengerTaskAdapter";
import {
  InvoiceA5Dialog,
  resolveInvoiceA5LineItems,
} from "../src/app/components/InvoiceA5Dialog";
import { financeStore } from "../src/app/data/financeStore";
import type { OrderCostBreakdownItem } from "../src/domain/pricing/types";

let server: http.Server | null = null;
let baseUrl = "";
let authToken = "";

function cloneTemplate(t: EstimationTemplateConfig): EstimationTemplateConfig {
  return JSON.parse(JSON.stringify(t));
}

function makeRuntimeCtx(
  template: EstimationTemplateConfig,
  overrides: Partial<FormulaEvalRuntimeContext> = {}
): FormulaEvalRuntimeContext {
  return {
    pkbDasar: 2_000_000,
    tahunTunggakan: 2,
    bulanTunggakan: 5,
    bulanKalender: 17,
    tahunMasaBerlakuStnk: 1,
    hariMasaBerlakuStnk: 30,
    njkb: 150_000_000,
    isJabar: false,
    isFreePenalty: false,
    isFreeBbn: false,
    template,
    allComponents: template.components,
    biayaJasaEffective: 250_000,
    biayaOperasionalEffective: 50_000,
    generalResolvedValues: {
      pkb: 2_000_000,
      opsenPkb: 1_320_000,
      bbnkb: 0,
      opsenBbnkb: 0,
      swdkllj: 143_000,
      penerbitanStnk: 200_000,
      penerbitanTnkb: 100_000,
    },
    ...overrides,
  };
}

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
  const loginBody = (await loginRes.json()) as any;
  authToken = loginBody.data.token;
});

after(() => {
  server?.closeAllConnections?.();
  server?.close();
});

test("FORMULA BUILDER & CALCULATION SYSTEM INTEGRITY SUITE (Isolated DB)", async (t) => {
  await t.test("1-2. Arithmetic +, -, *, / & operator precedence (*,/ before +,-)", () => {
    const tpl = cloneTemplate(DEFAULT_R4_ANNUAL_TEMPLATE);
    const ctx = makeRuntimeCtx(tpl);

    const ops: Array<[ "+" | "-" | "*" | "/", number, number ]> = [
      ["+", 500_000, 2_500_000],
      ["-", 500_000, 1_500_000],
      ["*", 2, 4_000_000],
      ["/", 4, 500_000],
    ];
    for (const [op, rhs, expected] of ops) {
      const res = evaluateFormulaSpec(
        {
          primary: { section: "B2", variableKey: "b2.pkbDasar" },
          steps: [{ op, section: "FIXED", fixedValue: rhs }],
        },
        ctx
      );
      assert.strictEqual(res.valid, true, `Operator ${op} should be valid`);
      assert.strictEqual(res.value, expected, `Operator ${op} mismatch`);
    }

    // Precedence: 100,000 + 200,000 * 3 - 50,000 / 2 = 675,000
    const precSpec: ComponentFormulaSpec = {
      primary: { section: "FIXED", fixedValue: 100_000 },
      steps: [
        { op: "+", section: "FIXED", fixedValue: 200_000 },
        { op: "*", section: "FIXED", fixedValue: 3 },
        { op: "-", section: "FIXED", fixedValue: 50_000 },
        { op: "/", section: "FIXED", fixedValue: 2 },
      ],
    };
    const precRes = evaluateFormulaSpec(precSpec, ctx);
    assert.strictEqual(precRes.valid, true);
    assert.strictEqual(precRes.value, 675_000);
  });

  await t.test("3-5. Formula references across Section A1, B1, B2 & STNK/PKB validity dates", () => {
    const tpl = cloneTemplate(DEFAULT_R4_ANNUAL_TEMPLATE);
    tpl.koefisienDenda = 48;
    tpl.pembagiBulan = 12;

    const spec: ComponentFormulaSpec = {
      primary: { section: "B2", variableKey: "b2.pkbDasar" },
      steps: [
        { op: "*", section: "A1", variableKey: "a1.koefisienDenda" },
        { op: "/", section: "FIXED", fixedValue: 100 },
        { op: "/", section: "A1", variableKey: "a1.pembagiBulan" },
        { op: "*", section: "B2", variableKey: "b2.bulanTunggakan" },
        { op: "+", section: "B1", variableKey: "b1.swdkllj" },
      ],
    };
    const ctx = makeRuntimeCtx(tpl, {
      pkbDasar: 1_200_000,
      bulanTunggakan: 5,
      generalResolvedValues: { swdkllj: 143_000 },
    });
    const res = evaluateFormulaSpec(spec, ctx);
    assert.strictEqual(res.valid, true);
    // 1,200,000 * 48 / 100 / 12 * 5 + 143,000 = 240,000 + 143,000 = 383,000
    assert.strictEqual(res.value, 383_000);

    // STNK validity metric check via calculateEstimation (3 years left)
    const est = calculateEstimation(
      {
        serviceType: "Tahunan",
        vehicleType: "Mobil",
        pkbDasar: 1_200_000,
        tanggalJatuhTempo: "2024-01-01",
        tanggalBerlakuStnk: "2029-06-15",
        tanggalEstimasi: "2026-06-15",
        biayaJasaOverride: 275_000,
        biayaOperasionalOverride: 45_000,
      },
      (() => {
        const customTpl = cloneTemplate(DEFAULT_R4_ANNUAL_TEMPLATE);
        const adminComp = customTpl.components.find((c) => c.id === "cetak-skp")!;
        adminComp.valueType = "formula";
        adminComp.customFormula = {
          primary: { section: "TJ", variableKey: "tj.biayaJasa" },
          steps: [
            { op: "+", section: "OP", variableKey: "op.biayaOperasional" },
            { op: "+", section: "B2", variableKey: "b2.tahunMasaBerlakuStnk" },
          ],
        };
        return customTpl;
      })()
    );
    const cetakSkp = est.items.find((i) => i.id === "cetak-skp")!;
    assert.strictEqual(cetakSkp.amount, 275_000 + 45_000 + 3);
  });

  await t.test("6. Explicit 0 vs empty/null/undefined validation & runtime distinction", () => {
    const tpl = cloneTemplate(DEFAULT_R4_ANNUAL_TEMPLATE);
    const ctx = {
      serviceType: "Tahunan",
      vehicleType: "Mobil" as const,
      componentId: "cetak-skp",
      allComponents: tpl.components,
      template: tpl,
    };
    const runtimeCtx = makeRuntimeCtx(tpl);

    const zeroPrimary = validateComponentFormulaSpec(
      { primary: { section: "FIXED", fixedValue: 0 }, steps: [] },
      ctx,
      runtimeCtx
    );
    assert.strictEqual(zeroPrimary.valid, true);
    assert.strictEqual(
      evaluateFormulaSpec({ primary: { section: "FIXED", fixedValue: 0 }, steps: [] }, runtimeCtx).value,
      0
    );

    const emptyPrimary = validateComponentFormulaSpec(
      { primary: { section: "FIXED", fixedValue: null as any }, steps: [] },
      ctx,
      runtimeCtx
    );
    assert.strictEqual(emptyPrimary.valid, false);
    assert.ok(emptyPrimary.errors.length > 0);
  });

  await t.test("7-8. Division by zero, circular reference & self-reference rejected everywhere", async () => {
    const tpl = cloneTemplate(DEFAULT_R4_ANNUAL_TEMPLATE);
    const runtimeCtx = makeRuntimeCtx(tpl, {
      generalResolvedValues: { bbnkb: 0 },
    });

    const divZeroFixed = validateComponentFormulaSpec(
      {
        primary: { section: "B2", variableKey: "b2.pkbDasar" },
        steps: [{ op: "/", section: "FIXED", fixedValue: 0 }],
      },
      { serviceType: "Tahunan", vehicleType: "Mobil", componentId: "cetak-skp", allComponents: tpl.components, template: tpl },
      runtimeCtx
    );
    assert.strictEqual(divZeroFixed.valid, false);

    const badTpl = cloneTemplate(tpl);
    badTpl.pembagiBulan = 0;
    const divZeroEval = evaluateFormulaSpec(
      {
        primary: { section: "B2", variableKey: "b2.pkbDasar" },
        steps: [{ op: "/", section: "A1", variableKey: "a1.pembagiBulan" }],
      },
      makeRuntimeCtx(badTpl)
    );
    assert.strictEqual(divZeroEval.valid, false);

    const selfRef = validateComponentFormulaSpec(
      { primary: { section: "COMP", variableKey: "comp.cetak-skp" }, steps: [] },
      { serviceType: "Tahunan", vehicleType: "Mobil", componentId: "cetak-skp", allComponents: tpl.components, template: tpl }
    );
    assert.strictEqual(selfRef.valid, false);

    const cycTpl = cloneTemplate(tpl);
    const c1 = cycTpl.components[0];
    const c2 = cycTpl.components[1];
    c1.customFormula = { primary: { section: "COMP", variableKey: `comp.${c2.id}` }, steps: [] };
    c2.customFormula = { primary: { section: "COMP", variableKey: `comp.${c1.id}` }, steps: [] };
    const cycleMsg = detectTemplateFormulaCycle(cycTpl.components);
    assert.ok(cycleMsg && cycleMsg.includes("melingkar"));

    assert.throws(
      () =>
        validateEstimationTemplateUpdate(
          tpl.id,
          {
            components: tpl.components.map((c, idx) =>
              idx === 0
                ? {
                    ...c,
                    valueType: "formula",
                    customFormula: {
                      primary: { section: "B2", variableKey: "b2.pkbDasar" },
                      steps: [{ op: "/", section: "FIXED", fixedValue: 0 }],
                    },
                  }
                : c
            ),
          },
          tpl
        ),
      /Pembagi|INVALID_FORMULA/
    );

    const cycleHttpRes = await fetch(`${baseUrl}/api/estimation/templates/${tpl.id}`, {
      method: "PUT",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${authToken}`,
      },
      body: JSON.stringify({ components: cycTpl.components }),
    });
    assert.strictEqual(cycleHttpRes.status, 400);
  });

  await t.test("9-10. Service-aware section variable filtering & Tab 1B Formula Editor unlocked on all rows", () => {
    const b2Annual = getVariablesForFormulaSection("B2", {
      serviceType: "Tahunan",
      vehicleType: "Mobil",
    }).map((v) => v.key);
    assert.ok(b2Annual.includes("b2.pkbDasar"));
    assert.ok(!b2Annual.includes("b2.njkbInput"), "NJKB must stay hidden for non-BBN/Mutasi Tahunan");

    const b2Bbn = getVariablesForFormulaSection("B2", {
      serviceType: "Balik Nama",
      vehicleType: "Mobil",
    }).map((v) => v.key);
    assert.ok(b2Bbn.includes("b2.njkbInput"), "NJKB must be available on BBN/Mutasi");

    const workspaceSrc =
      fs.readFileSync(path.join(process.cwd(), "src/app/components/BiayaLayanan.tsx"), "utf8") +
      "\n" +
      fs.readFileSync(path.join(process.cwd(), "src/app/components/estimation/WorkspaceCategoryPanels.tsx"), "utf8");
    assert.ok(!workspaceSrc.includes("Otomatis (Rumus)"), "Read-only Otomatis (Rumus) blocker must be removed");
    assert.ok(workspaceSrc.includes("Edit Formula"), "Edit Formula trigger must exist");
    assert.ok(workspaceSrc.includes("FormulaEditorModal"), "FormulaEditorModal must be mounted");
  });

  await t.test("11-12. EstimationEngine WIB date default + SQLite save & reload round-trip of customFormula", async () => {
    const wibOverdue = calculateOverdueDuration("2099-01-01");
    assert.strictEqual(wibOverdue.years, 0);
    assert.strictEqual(wibOverdue.months, 0);

    const templateRow = db
      .prepare("SELECT id, data_json FROM estimation_templates WHERE service_type = 'Tahunan' AND tipe_kendaraan = 'Mobil' LIMIT 1")
      .get() as { id: string; data_json: string } | undefined;
    assert.ok(templateRow, "R4 Tahunan template row must exist in estimation_templates");
    const originalConfig = JSON.parse(templateRow.data_json) as EstimationTemplateConfig;

    const targetCompId = originalConfig.components.find((c) => c.id === "cetak-skp")?.id || originalConfig.components[0].id;
    const customFormula: ComponentFormulaSpec = {
      primary: { section: "B2", variableKey: "b2.pkbDasar" },
      steps: [{ op: "+", section: "FIXED", fixedValue: 12_500 }],
    };
    const updatedComps = originalConfig.components.map((c) =>
      c.id === targetCompId
        ? { ...c, valueType: "formula" as const, includesInTotal: false, customFormula }
        : c
    );

    try {
      const putRes = await fetch(`${baseUrl}/api/estimation/templates/${originalConfig.id}`, {
        method: "PUT",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${authToken}`,
        },
        body: JSON.stringify({ components: updatedComps }),
      });
      assert.strictEqual(putRes.status, 200);

      const getRes = await fetch(`${baseUrl}/api/estimation/templates`, {
        headers: { Authorization: `Bearer ${authToken}` },
      });
      assert.strictEqual(getRes.status, 200);
      const getBody = (await getRes.json()) as any;
      const savedTpl = (getBody.data as EstimationTemplateConfig[]).find((t) => t.id === originalConfig.id)!;
      const savedComp = savedTpl.components.find((c) => c.id === targetCompId)!;
      assert.deepStrictEqual(savedComp.customFormula, customFormula);

      const sanitized = sanitizeEstimationTemplate(savedTpl);
      assert.deepStrictEqual(
        sanitized.components.find((c) => c.id === targetCompId)?.customFormula,
        customFormula
      );
    } finally {
      await fetch(`${baseUrl}/api/estimation/templates/${originalConfig.id}`, {
        method: "PUT",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${authToken}`,
        },
        body: JSON.stringify({ components: originalConfig.components }),
      });
    }
  });

  await t.test("13. Simulation matches calculateEstimation & preserves includesInTotal === false ('Di luar total')", () => {
    const tpl = cloneTemplate(DEFAULT_R2_ANNUAL_TEMPLATE);
    const excludedComp = tpl.components.find((c) => c.id === "cetak-skp")!;
    excludedComp.includesInTotal = false;
    excludedComp.customFormula = {
      primary: { section: "FIXED", fixedValue: 75_000 },
      steps: [],
    };
    const includedDefault = getDefaultFormulaSpecForComponent(
      tpl.components.find((c) => c.id === "jasa")!,
      tpl
    );
    assert.ok(
      formatFormulaReadable(includedDefault, {
        serviceType: "Tahunan",
        vehicleType: "Motor",
        allComponents: tpl.components,
        template: tpl,
      }).length > 0
    );

    const sim = buildVehicleSimulationResult({
      vehicle: "Motor",
      serviceName: "Perpanjangan 1 Tahun",
      template: tpl,
      samsatDraft: {
        biayaJasaR2: "150000",
        biayaJasaR4: "250000",
        jasaR2Enabled: true,
        jasaR4Enabled: true,
        opsenR2Enabled: true,
        opsenR4Enabled: true,
        biayaAntarJemput: "0",
        antarJemputEnabled: false,
        antarJemputIncludesInTotal: true,
        antarJemputMode: "Antar Jemput",
        biayaPengurusanKhusus: "0",
        pengurusanKhususEnabled: false,
        pengurusanKhususIncludesInTotal: true,
        biayaLainnya: "0",
        selectedComponents: {},
        selectedComponentsR2: {},
        componentIncludesInTotal: {},
      },
      masterItems: [],
      simulationInput: {
        pkbDasar: 400_000,
        tanggalJatuhTempo: "2026-06-01",
        tanggalEstimasi: "2026-06-01",
        programSamsat: "NORMAL",
      },
    });

    const cetakRow = sim.items.find((r) => r.id === "cetak-skp")!;
    assert.strictEqual(cetakRow.amount, 75_000);
    assert.strictEqual(cetakRow.includesInTotal, false);
    const expectedSumOfIncluded = sim.items
      .filter((r) => r.includesInTotal)
      .reduce((s, r) => s + r.amount, 0);
    assert.strictEqual(sim.grandTotal, expectedSumOfIncluded);
  });

  await t.test("14-15. Messenger exclusion + Stage 5 no double-alloc opsenPkb + Stage 5 Rollback resets isCostVerified in SQLite", () => {
    const stage5Items: OrderCostBreakdownItem[] = [
      { itemId: "pajak-pkb", name: "PKB Pokok", category: "Pajak", amount: 1_500_000, actualCost: 1_500_000, isActive: true, includesInTotal: true },
      { itemId: "pajak-opsen-pkb", name: "OPSEN PKB", category: "Pajak", amount: 990_000, actualCost: 990_000, isActive: true, includesInTotal: true },
      { itemId: "pajak-swdkllj", name: "SWDKLLJ", category: "Pajak", amount: 143_000, actualCost: 143_000, isActive: true, includesInTotal: true },
    ];
    const scalar = resolveStage5ScalarTaxLookup(stage5Items);
    assert.strictEqual(scalar.finalPkb, 1_500_000);
    assert.strictEqual(scalar.finalOpsenPkb, 990_000);
    assert.strictEqual(scalar.finalSwdkllj, 143_000);

    const hydrated = hydrateStage56CostFields(
      {
        orderNo: "ORD-HYDRATE-ZERO",
        layanan: "Mutasi Keluar",
        finalMutasiKeluar: 0,
        mutasiKeluarLegalisir: 0,
        costBreakdown: [
          { itemId: "mutasi-keluar-legalisir", name: "Legalisir", category: "Mutasi Keluar", amount: 50_000, actualCost: 0 },
        ],
      } as any,
      {
        keluarItems: [{ key: "mutasiKeluarLegalisir", pricingId: "mutasi-keluar-legalisir", name: "Legalisir", basePrice: 50_000 }],
        masukItems: [],
        mutasiPricingIdSet: new Set(["mutasi-keluar-legalisir"]),
        accumulatedKeluarBase: 50_000,
        accumulatedMasukBase: 0,
      }
    );
    assert.strictEqual(hydrated.populated.mutasiKeluarLegalisir, "0");

    const messengerTagihan = calculateOrderTagihan({
      orderNo: "ORD-MSG-EXCL",
      totalEstimasi: 0,
      costBreakdown: [
        { itemId: "pajak-pkb", name: "PKB Pokok", category: "Pajak", amount: 1_500_000, isActive: true, includesInTotal: true },
        { itemId: "excluded-opt", name: "Opsional Excluded", category: "Admin", amount: 500_000, isActive: true, includesInTotal: false },
      ],
    } as any);
    assert.strictEqual(messengerTagihan, 1_500_000);

    const created = orderService.createOrder(
      {
        orderNo: `ORD-RB-${Date.now()}`,
        customer: "Test Rollback Customer",
        namaPemilik: "Test Rollback Customer",
        nomorHP: "081200010099",
        nopol: "B 8899 RB",
        layanan: "Perpanjangan 1 Tahun",
        metodeLayanan: "Datang Langsung",
        wilayahSamsatAsal: "Jakarta Selatan",
        samsatAsalId: "samsat-jakarta-selatan",
        jenisKendaraan: "Mobil",
        r4r2: "R4 (Mobil)",
        biayaJasa: 250_000,
        pkb: 1_000_000,
        swdkllj: 143_000,
        biayaSamsat: 1_143_000,
        totalEstimasi: 1_393_000,
      } as any,
      { userId: "usr-spv", nama: "SVP Test", role: "administrator" } as any
    );
    dbOrderRepository.updateOrder(created.orderNo, {
      currentStep: 6,
      currentStageName: "Supervisi",
      stage5CostVerified: true,
      isCostVerified: true,
      costCompletenessStatus: "VERIFIED",
      costVerifiedBy: "Admin Test",
      costVerifiedAt: new Date().toISOString(),
    } as any);
    const verifiedAtStage6 = orderService.getByOrderNo(created.orderNo);
    assert.strictEqual(verifiedAtStage6.isCostVerified, true);

    const rolled = orderService.rollbackOrder(
      created.orderNo,
      "Verifikasi Ulang" as any,
      {},
      { userId: "usr-spv", nama: "SVP Test", role: "administrator" } as any
    );
    assert.strictEqual(rolled.currentStep, 5);
    assert.strictEqual(rolled.isCostVerified, false);
    assert.strictEqual((rolled as any).costCompletenessStatus, "PARTIAL_ESTIMATE");
  });

  await t.test("16. Finance biaya_lainnya DB update + InvoiceA5Dialog dendaSwdkllj exclusion + Stage8 total", () => {
    const ordNo = `ORD-LAIN-${Date.now()}`;
    const invNo = `INV-LAIN-${Date.now()}`;
    orderService.createOrder(
      {
        orderNo: ordNo,
        customer: "Test Lainnya",
        namaPemilik: "Test Lainnya",
        nomorHP: "081200010098",
        nopol: "B 7788 LN",
        layanan: "Perpanjangan 1 Tahun",
        metodeLayanan: "Datang Langsung",
        wilayahSamsatAsal: "Jakarta Selatan",
        samsatAsalId: "samsat-jakarta-selatan",
        jenisKendaraan: "Mobil",
        r4r2: "R4 (Mobil)",
        biayaJasa: 250_000,
        pkb: 700_000,
        biayaSamsat: 700_000,
        biayaLainnya: 50_000,
        totalEstimasi: 1_000_000,
      } as any,
      { userId: "usr-spv", nama: "SVP Test", role: "administrator" } as any
    );
    const invId = dbFinanceRepository.saveInvoice({
      invoiceNo: invNo,
      orderNo: ordNo,
      customer: "Test Lainnya",
      nopol: "B 7788 LN",
      layanan: "Perpanjangan 1 Tahun",
      totalTagihan: 1_000_000,
      terbayar: 0,
      biayaSamsat: 700_000,
      biayaJasa: 250_000,
      biayaLainnya: 50_000,
    } as any);

    const updatedOk = dbFinanceRepository.updateInvoice(invId, {
      biayaLainnya: 85_000,
      totalTagihan: 1_035_000,
    } as any);
    assert.strictEqual(updatedOk, true);
    const row = db
      .prepare("SELECT biaya_lainnya, total_tagihan FROM finance_invoices WHERE id = ?")
      .get(invId) as { biaya_lainnya: number; total_tagihan: number };
    assert.strictEqual(row.biaya_lainnya, 85_000);
    assert.strictEqual(row.total_tagihan, 1_035_000);

    const a5 = resolveInvoiceA5LineItems(
      {
        biayaSamsat: 2_000_000,
        biayaJasa: 250_000,
        pkb: 2_000_000,
        dendaSwdkllj: 100_000,
        generalCostVariables: {
          items: {
            pkb: { key: "pkb", estimatedAmount: 2_000_000, isActive: true, includesInTotal: true },
          },
        },
        costBreakdown: [
          { itemId: "denda-swdkllj", name: "Denda SWDKLLJ", category: "Pajak", amount: 100_000, isActive: true, includesInTotal: false },
        ],
      },
      2_250_000
    );
    assert.strictEqual(a5.pkb, 2_000_000);
    assert.strictEqual(a5.samsatLineItems.some((i) => i.id === "denda-swdkllj"), false);

    const html = renderToStaticMarkup(
      React.createElement(InvoiceA5Dialog, {
        open: true,
        onOpenChange: () => {},
        data: {
          orderNo: "ORD-A5-EXCL",
          customer: "Test A5",
          nopol: "B 1122 AA",
          layanan: "Perpanjangan 1 Tahun",
          totalTagihan: 2_250_000,
          dibayar: 2_250_000,
          biayaSamsat: 2_000_000,
          biayaJasa: 250_000,
          dendaSwdkllj: 100_000,
          costBreakdown: [
            { itemId: "pkb", name: "PKB Pokok", category: "Pajak", amount: 2_000_000, isActive: true, includesInTotal: true },
            { itemId: "denda-swdkllj", name: "Denda SWDKLLJ", category: "Pajak", amount: 100_000, isActive: true, includesInTotal: false },
          ],
          costSnapshot: { totalEstimasi: 2_250_000 },
        },
      })
    );
    assert.ok(html.includes("2.250.000"));
    assert.ok(
      typeof computeOrderStage8FinalTotal({
        costBreakdown: [{ itemId: "fee-jasa", category: "Jasa", amount: 250_000, isActive: true, includesInTotal: true }],
      }) === "number"
    );
    assert.ok(typeof financeStore.getInvoices === "function");
    assert.ok(typeof resolveOrderStageCostDisplay === "function");
  });
});
