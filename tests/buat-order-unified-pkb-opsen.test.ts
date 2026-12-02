import test, { before, after } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import http from "node:http";
import { createApp } from "../server/src/app";
import { db } from "../server/src/database/db";
import { orderService } from "../server/src/services/orderService";
import { messengerService } from "../server/src/services/messengerService";
import { dbFinanceRepository } from "../server/src/repositories/dbFinanceRepository";
import { dbEstimationRepository } from "../server/src/repositories/dbEstimationRepository";
import {
  DEFAULT_R2_ANNUAL_TEMPLATE,
  DEFAULT_R4_ANNUAL_TEMPLATE,
  DEFAULT_R4_BBN_TEMPLATE,
} from "../src/domain/estimation/defaultTemplates";
import { calculateEstimation } from "../src/domain/estimation/estimationEngine";
import type { EstimationTemplateConfig } from "../src/domain/estimation/types";
import {
  applyManualGeneralCostEdit,
  buildOrderGeneralCostIntegration,
  computeGeneralRulesEstimationDerivedAmounts,
  createInitialGeneralCostFormState,
  extractEnginePkbAndOpsenFromEstimation,
  getStep2UnassignedGeneralEntries,
  resetGeneralCostFieldToRule,
  resolveGeneralCostRulesForVehicle,
  resolveOrderPkbCalculationBasis,
  resolveStep2PkbGroupLines,
  resolveStep2SwdklljGroupLines,
  syncGeneralCostFormState,
} from "../src/domain/order/generalCostVariables";
import { hydrateStage56CostFields } from "../src/domain/order/stageCostProjection";

const BUAT_ORDER_PATH = path.resolve(process.cwd(), "src/app/components/BuatOrder.tsx");

function cloneTpl(tpl: EstimationTemplateConfig): EstimationTemplateConfig {
  return JSON.parse(JSON.stringify(tpl));
}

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
  const loginBody = (await loginRes.json()) as any;
  authToken = loginBody.data.token;
});

after(() => {
  server?.close();
});

test("BuatOrder Unified PKB & OPSEN PKB — all 12 required behaviors (Isolated DB)", async (t) => {
  const buatOrderSrc = fs.readFileSync(BUAT_ORDER_PATH, "utf8");

  await t.test("1 & 2. PKB input and OPSEN PKB input each appear strictly once (upper duplicates removed, STNK/PKB expiry retained)", () => {
    // Upper duplicate inputs, labels, and badges must be removed
    assert.doesNotMatch(buatOrderSrc, /id="input-nominalPkbTerakhir"/);
    assert.doesNotMatch(buatOrderSrc, /Nominal PKB Terakhir \(Rp\)/);
    assert.doesNotMatch(buatOrderSrc, /id="input-nominalOpsenPkb"/);
    assert.doesNotMatch(buatOrderSrc, /Nominal OPSEN PKB \(Rp\)/);
    assert.doesNotMatch(buatOrderSrc, /Aturan General R4/);
    assert.doesNotMatch(buatOrderSrc, /Aturan General R2/);
    assert.doesNotMatch(buatOrderSrc, /Nonaktif \/ Rp 0 di Master/);

    // Section 3 retains Masa Berlaku PKB S/D and Masa Berlaku STNK
    assert.match(buatOrderSrc, /id="field-pkbBerlakuSd"/);
    assert.match(buatOrderSrc, /id="field-masaBerlakuStnk"/);

    // Single General Cost Variables section owns all 7 inputs via GENERAL_COST_VARIABLE_KEYS.map
    const inputTemplateMatches = buatOrderSrc.match(/id=\{`input-general-cost-\$\{varKey\}`\}/g) || [];
    assert.strictEqual(inputTemplateMatches.length, 1);
    assert.match(buatOrderSrc, /resolveOrderPkbCalculationBasis/);
    assert.match(buatOrderSrc, /nominalPkbTerakhir:\s*pkbBasis\.pkbDasar/);
  });

  await t.test("3. R2 uses existing PKB estimation formula and separates PKB from OPSEN PKB", () => {
    const r2Tpl = cloneTpl(DEFAULT_R2_ANNUAL_TEMPLATE);
    r2Tpl.opsenPkbNominal = 50000;

    // R2 reference overdue (1 yr + 2 calendar + 5 R2 offset = 7 mos) with Rp 51.000 PKB dasar
    const res = calculateEstimation(
      {
        pkbDasar: 51000,
        tanggalJatuhTempo: "2025-09-08",
        tanggalEstimasi: "2026-10-17",
        programSamsat: "NORMAL",
        kondisiBerkas: "LENGKAP",
        wilayahAccId: "NON ACC ID",
      },
      r2Tpl
    );
    const extracted = extractEnginePkbAndOpsenFromEstimation(res);
    // PKB (Tertunggak 51k + Baru 51k = 102k) MUST NOT include OPSEN (50k)
    assert.strictEqual(extracted.pkbAmount, 102000);
    assert.strictEqual(extracted.opsenPkbAmount, 50000);
    assert.strictEqual(res.totalDendaPkb, 40000);
    assert.strictEqual(res.totalEstimasi % 1000, 0);
    assert.strictEqual(res.totalEstimasi, 526000 + 50000);
  });

  await t.test("4. R4 uses existing PKB & Jabar BBN/Mutasi formulas with fixed Rp 1.000 rounding", () => {
    const r4Tpl = cloneTpl(DEFAULT_R4_ANNUAL_TEMPLATE);
    r4Tpl.opsenPkbNominal = 120000;

    const r4Res = calculateEstimation(
      {
        pkbDasar: 3964000,
        tanggalJatuhTempo: "2023-12-23",
        tanggalEstimasi: "2026-10-17",
        programSamsat: "NORMAL",
        kondisiBerkas: "LENGKAP",
        wilayahAccId: "DKI Jakarta",
      },
      r4Tpl
    );
    const extractedR4 = extractEnginePkbAndOpsenFromEstimation(r4Res);
    assert.strictEqual(extractedR4.pkbAmount, 11892000);
    assert.strictEqual(extractedR4.opsenPkbAmount, 120000);
    assert.strictEqual(r4Res.totalDendaPkb, 5392000);
    assert.strictEqual(r4Res.totalEstimasi, 18363000 + 120000);

    // R4 BBN Jawa Barat: PKB_BARU = ceil1000(ceil1000(pkb * 0.6) * 1.2), OPSEN_PKB = ceil1000(ceil1000(pkb * 0.4) * 1.2)
    const jabarBbnTpl = cloneTpl(DEFAULT_R4_BBN_TEMPLATE);
    const jabarDerived = computeGeneralRulesEstimationDerivedAmounts({
      template: jabarBbnTpl,
      pkbDasar: 1500000,
      tanggalJatuhTempo: "2026-11-28",
      tanggalEstimasi: "2026-11-28",
      wilayahAsal: "Jakarta Timur",
      wilayahTujuan: "Bekasi",
    });
    // ceil1000(900k * 1.2) = 1.080.000; opsen = ceil1000(600k * 1.2) = 720.000
    assert.strictEqual(jabarDerived.calculatedOpsenForGeneral, 720000);
  });

  await t.test("5 & 6. OPSEN PKB follows R2/R4 General Rules, OPSEN BBNKB remains manual/unconfigured, and changing PKB basis recalculates", () => {
    const r2Tpl = cloneTpl(DEFAULT_R2_ANNUAL_TEMPLATE);
    r2Tpl.opsenPkbNominal = 50000;
    const r4Tpl = cloneTpl(DEFAULT_R4_ANNUAL_TEMPLATE);
    r4Tpl.opsenPkbNominal = 120000;

    const r2Rules = resolveGeneralCostRulesForVehicle({
      vehicleType: "Motor",
      template: r2Tpl,
    });
    const r4Rules = resolveGeneralCostRulesForVehicle({
      vehicleType: "Mobil",
      template: r4Tpl,
    });

    assert.strictEqual(r2Rules.opsenPkb.configuredAmount, 50000);
    assert.strictEqual(r2Rules.opsenPkb.status, "CONFIGURED");
    assert.strictEqual(r4Rules.opsenPkb.configuredAmount, 120000);
    assert.strictEqual(r4Rules.opsenPkb.status, "CONFIGURED");

    // OPSEN BBNKB stays UNCONFIGURED (manual by default)
    assert.strictEqual(r2Rules.opsenBbnkb.status, "UNCONFIGURED");
    assert.strictEqual(r4Rules.opsenBbnkb.status, "UNCONFIGURED");

    // Officer enters PKB in Komponen Biaya General (single source) -> PKB calculation basis & penalties react
    let fields = createInitialGeneralCostFormState(r4Rules);
    fields = applyManualGeneralCostEdit(fields, "pkb", "2000200");
    const basis = resolveOrderPkbCalculationBasis({ fields, template: r4Tpl });
    assert.strictEqual(basis.pkbDasar, 2000200);
    assert.strictEqual(basis.hasExplicitPkbBasis, true);

    const lateEst = calculateEstimation(
      {
        pkbDasar: basis.pkbDasar,
        tanggalJatuhTempo: "2026-01-01",
        tanggalEstimasi: "2026-03-10", // 3 months overdue -> ceil1000(2_000_200 * 0.48 / 12 * 3) = 241_000
        programSamsat: "NORMAL",
      },
      r4Tpl
    );
    assert.strictEqual(lateEst.totalDendaPkb, 241000);
    assert.strictEqual(lateEst.totalEstimasi % 1000, 0);

    // Changing PKB basis to 3_000_000 immediately updates Denda PKB to 360_000
    fields = applyManualGeneralCostEdit(fields, "pkb", "3000000");
    const updatedBasis = resolveOrderPkbCalculationBasis({ fields, template: r4Tpl });
    const updatedEst = calculateEstimation(
      {
        pkbDasar: updatedBasis.pkbDasar,
        tanggalJatuhTempo: "2026-01-01",
        tanggalEstimasi: "2026-03-10",
        programSamsat: "NORMAL",
      },
      r4Tpl
    );
    assert.strictEqual(updatedBasis.pkbDasar, 3000000);
    assert.strictEqual(updatedEst.totalDendaPkb, 360000);
  });

  await t.test("7 & 8. Manual inputs survive rerenders and Reset restores General Rules cleanly", () => {
    const r4Tpl = cloneTpl(DEFAULT_R4_ANNUAL_TEMPLATE);
    r4Tpl.opsenPkbNominal = 120000;
    const rules = resolveGeneralCostRulesForVehicle({ vehicleType: "Mobil", template: r4Tpl });

    let fields = createInitialGeneralCostFormState(rules);
    fields = applyManualGeneralCostEdit(fields, "pkb", "1750000");
    fields = applyManualGeneralCostEdit(fields, "opsenPkb", "185000");

    // Simulate rerender with identical rules
    const synced = syncGeneralCostFormState({
      prevFields: fields,
      rules,
      preserveManualOverrides: true,
    });
    assert.strictEqual(synced.pkb.effectiveAmount, 1750000);
    assert.strictEqual(synced.pkb.source, "manual");
    assert.strictEqual(synced.opsenPkb.effectiveAmount, 185000);
    assert.strictEqual(synced.opsenPkb.source, "manual");

    // Individual & full reset returns to General Rules cleanly
    const resetPkb = resetGeneralCostFieldToRule(synced, "pkb", rules);
    assert.strictEqual(resetPkb.pkb.source, "general_rules");
    assert.strictEqual(resetPkb.pkb.rawValue, "");
    assert.strictEqual(resetPkb.pkb.effectiveAmount, 0);

    const resetAll = createInitialGeneralCostFormState(rules);
    assert.strictEqual(resetAll.opsenPkb.source, "general_rules");
    assert.strictEqual(resetAll.opsenPkb.effectiveAmount, 120000);
  });

  await t.test("9 & 10. Zero double counting and Snapshot stores exact Komponen Biaya General nominals", () => {
    const r4Tpl = cloneTpl(DEFAULT_R4_ANNUAL_TEMPLATE);
    r4Tpl.opsenPkbNominal = 120000;

    const baseRules = resolveGeneralCostRulesForVehicle({
      vehicleType: "Mobil",
      template: r4Tpl,
    });
    let fields = createInitialGeneralCostFormState(baseRules);
    fields = applyManualGeneralCostEdit(fields, "pkb", "2500000");
    fields = applyManualGeneralCostEdit(fields, "opsenPkb", "0"); // explicit manual zero must stay 0!

    const pkbBasis = resolveOrderPkbCalculationBasis({ fields, template: r4Tpl });
    const r4Est = calculateEstimation(
      {
        pkbDasar: pkbBasis.pkbDasar,
        tanggalJatuhTempo: "2026-12-01",
        tanggalEstimasi: "2026-11-28",
        programSamsat: "NORMAL",
      },
      r4Tpl
    );

    const baseBreakdown = r4Est.items
      .filter((it) => it.amount > 0 || it.includesInTotal)
      .map((it) => ({
        itemId: it.id,
        code: it.code,
        name: it.name,
        amount: it.amount,
        category: (it.category === "JASA" ? "Jasa" : it.category === "ADMIN" ? "Samsat" : "Pajak") as any,
        source: (it.category === "JASA" ? "BiayaLayanan" : "Kendaraan") as any,
        isRequired: true,
      }));

    const { pkbAmount, opsenPkbAmount } = extractEnginePkbAndOpsenFromEstimation(r4Est);
    assert.strictEqual(pkbAmount, 2500000);
    assert.strictEqual(opsenPkbAmount, 120000);

    const branchRules = resolveGeneralCostRulesForVehicle({
      vehicleType: "Mobil",
      template: r4Tpl,
      hasExplicitPkbInput: true,
      calculatedPkbAmount: pkbAmount,
      calculatedOpsenPkbAmount: opsenPkbAmount,
    });
    const integrated = buildOrderGeneralCostIntegration({
      vehicleType: "Mobil",
      template: r4Tpl,
      formFields: fields,
      rules: branchRules,
      baseBreakdown,
    });

    // OPSEN was overridden from 120k -> 0, so delta MUST equal -120k (zero double counting)
    assert.strictEqual(integrated.samsatDelta, -120000);
    assert.strictEqual(integrated.snapshotValues.pkb, 2500000);
    assert.strictEqual(integrated.snapshotValues.opsenPkb, 0);
    assert.strictEqual(integrated.snapshot.items.pkb.estimatedAmount, 2500000);
    assert.strictEqual(integrated.snapshot.items.opsenPkb.estimatedAmount, 0);

    const breakdownSum = integrated.breakdown.reduce((s, it) => s + Number(it.amount || 0), 0);
    // Expected: PKB (2.500.000) + OPSEN (0) + SWDKLLJ (143.000) + Jasa (250.000) = 2.893.000
    assert.strictEqual(breakdownSum, 2893000);
  });

  await t.test("11 & 12. Messenger, Stage 5, Finance, and independent PKB/STNK dates remain consistent end-to-end", async () => {
    const r4Tpl = cloneTpl(DEFAULT_R4_ANNUAL_TEMPLATE);
    r4Tpl.opsenPkbNominal = 120000;
    dbEstimationRepository.saveTemplate(r4Tpl);

    const rules = resolveGeneralCostRulesForVehicle({ vehicleType: "Mobil", template: r4Tpl });
    let fields = createInitialGeneralCostFormState(rules);
    fields = applyManualGeneralCostEdit(fields, "pkb", "2400000");

    const est = calculateEstimation(
      {
        pkbDasar: 2400000,
        tanggalJatuhTempo: "2027-06-15",
        tanggalEstimasi: "2026-11-28",
        programSamsat: "NORMAL",
      },
      r4Tpl
    );
    const baseBreakdown = est.items
      .filter((it) => it.amount > 0 || it.includesInTotal)
      .map((it) => ({
        itemId: it.id,
        code: it.code,
        name: it.name,
        amount: it.amount,
        category: (it.category === "JASA" ? "Jasa" : it.category === "ADMIN" ? "Samsat" : "Pajak") as any,
        source: (it.category === "JASA" ? "BiayaLayanan" : "Kendaraan") as any,
        isRequired: true,
      }));
    const { pkbAmount, opsenPkbAmount } = extractEnginePkbAndOpsenFromEstimation(est);
    const branchRules = resolveGeneralCostRulesForVehicle({
      vehicleType: "Mobil",
      template: r4Tpl,
      hasExplicitPkbInput: true,
      calculatedPkbAmount: pkbAmount,
      calculatedOpsenPkbAmount: opsenPkbAmount,
    });
    const integrated = buildOrderGeneralCostIntegration({
      vehicleType: "Mobil",
      template: r4Tpl,
      formFields: fields,
      rules: branchRules,
      baseBreakdown,
      capturedAt: "2026-11-28T11:20:00.000Z",
    });

    const totalBiayaSamsat = integrated.snapshotValues.pkb + integrated.snapshotValues.opsenPkb + integrated.snapshotValues.swdkllj;
    const totalEstimasi = totalBiayaSamsat + 250000; // + Jasa

    const createRes = await fetch(`${baseUrl}/api/orders`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${authToken}`,
      },
      body: JSON.stringify({
        customer: "PT Uji Unified PKB",
        namaPemilik: "PT Uji Unified PKB",
        nomorHP: "081233344455",
        layanan: "Perpanjangan 1 Tahun",
        serviceId: "svc-perp-1th",
        metodeLayanan: "Datang Langsung",
        jenisKendaraan: "Mobil",
        tahunKendaraan: "2024",
        nopol: "B 9001 UNI",
        wilayahSamsatAsal: "Jakarta Timur",
        samsatAsalId: "samsat-jakarta-timur",
        pkbBerlakuSd: "2027-06-15",
        masaBerlakuStnk: "15/06/2031",
        nominalPkbTerakhir: 2400000,
        nominalSwdkllj: 143000,
        biayaJasa: 250000,
        biayaSamsat: totalBiayaSamsat,
        biayaAntarJemput: 0,
        pkb: integrated.snapshotValues.pkb,
        swdkllj: integrated.snapshotValues.swdkllj,
        dendaSwdkllj: 0,
        totalEstimasi,
        costBreakdown: integrated.breakdown,
        costSnapshot: {
          serviceId: "svc-perp-1th",
          serviceName: "Perpanjangan 1 Tahun",
          samsatId: "samsat-jakarta-timur",
          samsatName: "Jakarta Timur",
          metodeLayanan: "Datang Langsung",
          biayaJasa: 250000,
          biayaSamsat: totalBiayaSamsat,
          biayaAntarJemput: 0,
          bbnkb: 0,
          opsenBbnkb: 0,
          pkb: integrated.snapshotValues.pkb,
          opsenPkb: integrated.snapshotValues.opsenPkb,
          swdkllj: integrated.snapshotValues.swdkllj,
          penerbitanStnk: 0,
          penerbitanTnkb: 0,
          dendaSwdkllj: 0,
          totalEstimasi,
          breakdown: integrated.breakdown,
          generalCostVariables: integrated.snapshot,
          createdAt: "2026-11-28T11:20:00.000Z",
        },
        generalCostVariables: integrated.snapshot,
        payment: {
          tipePembayaran: "Bayar di Akhir",
          metodePembayaran: "",
          totalBiaya: totalEstimasi,
          dibayar: 0,
          kurang: totalEstimasi,
          statusPembayaran: "Belum Lunas",
        },
      }),
    });

    assert.strictEqual(createRes.status, 201);
    const createdBody = (await createRes.json()) as any;
    const orderNo = createdBody.data.orderNo;
    assert.strictEqual(createdBody.data.pkbBerlakuSd, "2027-06-15");
    assert.strictEqual(createdBody.data.masaBerlakuStnk, "2031-06-15");

    // Stage 4/5 verification updates actuals without altering snapshot estimates or STNK expiry
    const hydrated = hydrateStage56CostFields({
      ...createdBody.data,
      messengerComponentProgress: {
        "opsen-pkb": {
          componentId: "opsen-pkb",
          name: "OPSEN PKB",
          nominal: 120000,
          masterPrice: 120000,
          actualOrderPrice: 130000,
          isActualConfirmed: true,
          status: "COMPLETED" as const,
        },
      },
    });
    assert.strictEqual(hydrated.projectedTotal, totalEstimasi + 10000);

    const verified = orderService.verifyOrderCost(
      orderNo,
      {
        finalBiayaSamsat: totalBiayaSamsat + 10000,
        finalBiayaJasa: 250000,
        finalBiayaAntarJemput: 0,
        finalBiayaLainnya: 0,
        finalPkb: 2400000,
        finalSwdkllj: 143000,
        finalTotalBiaya: totalEstimasi + 10000,
        messengerComponentProgress: {
          "opsen-pkb": {
            componentId: "opsen-pkb",
            name: "OPSEN PKB",
            nominal: 120000,
            masterPrice: 120000,
            actualOrderPrice: 130000,
            isActualConfirmed: true,
            status: "COMPLETED" as const,
          },
        },
      },
      { userId: "usr-1", role: "administrator", nama: "Mahesa Alghifari" }
    );

    assert.strictEqual(verified.pkbBerlakuSd, "2027-06-15");
    assert.strictEqual(verified.masaBerlakuStnk, "2031-06-15");
    assert.strictEqual(verified.costSnapshot?.generalCostVariables?.items.pkb.estimatedAmount, 2400000);
    assert.strictEqual(verified.costSnapshot?.generalCostVariables?.items.opsenPkb.estimatedAmount, 120000);
    assert.strictEqual(verified.generalCostVariables?.items.opsenPkb.actualAmount, 130000);
    assert.strictEqual(verified.generalCostVariables?.items.opsenPkb.isActualConfirmed, true);

    const inv = dbFinanceRepository.getInvoiceByOrderNo(orderNo)!;
    assert.strictEqual(inv.totalTagihan, totalEstimasi + 10000);
    assert.strictEqual(inv.biayaSamsat, totalBiayaSamsat + 10000);

    const messengerTasks = messengerService.getMyTasks({
      userId: "usr-2",
      role: "messenger",
      employeeId: "EMP-0002",
      nama: "Adrian Adhari",
    } as any);
    assert.ok(messengerTasks && typeof messengerTasks === "object");

    const row = db
      .prepare("SELECT data_json FROM orders WHERE order_no = ?")
      .get(orderNo) as { data_json: string };
    const stored = JSON.parse(row.data_json);
    assert.strictEqual(stored.masaBerlakuStnk, "2031-06-15");
    assert.strictEqual(stored.pkbBerlakuSd, "2027-06-15");
  });

  await t.test("13. R2 Tahunan PKB dasar Rp51.000 (terlambat 1 Thn 3 Bln): subtotal Rp144.000 tanpa Penyesuaian Manual PKB, total costBreakdown Rp878.000, serta Messenger & Finance bebas double counting", async () => {
    // Replicate exact OPDB R2 Tahunan config from screenshot scenario
    const r2Tpl = cloneTpl(DEFAULT_R2_ANNUAL_TEMPLATE);
    r2Tpl.biayaCetakSkp = 350000;
    r2Tpl.biayaJasa = 200000;
    r2Tpl.opsenPkbNominal = 0;

    const initialRules = resolveGeneralCostRulesForVehicle({ vehicleType: "Motor", template: r2Tpl });
    let fields = createInitialGeneralCostFormState(initialRules);
    fields = applyManualGeneralCostEdit(fields, "pkb", "51000");

    const basis = resolveOrderPkbCalculationBasis({ fields, template: r2Tpl });
    assert.strictEqual(basis.pkbDasar, 51000);

    // 1 Tahun 3 Bulan overdue -> R2 offset +5 = 8 months
    // PKB Tertunggak = 51.000, Pajak Baru = 51.000, Denda Tertunggak = 25.000, Denda Pajak Baru = 17.000
    const r2Est = calculateEstimation(
      {
        pkbDasar: basis.pkbDasar,
        tanggalJatuhTempo: "2025-09-15",
        tanggalEstimasi: "2026-11-28",
        programSamsat: "NORMAL",
        kondisiBerkas: "LENGKAP",
        wilayahAccId: "NON ACC ID",
      },
      r2Tpl
    );

    assert.strictEqual(r2Est.tahunTunggakan, 1);
    assert.strictEqual(r2Est.bulanKalender, 3);
    assert.strictEqual(r2Est.bulanTunggakan, 8);
    assert.strictEqual(r2Est.items.find((i) => i.id === "pkb-tertunggak")?.amount, 51000);
    assert.strictEqual(r2Est.items.find((i) => i.id === "pajak-baru")?.amount, 51000);
    assert.strictEqual(r2Est.items.find((i) => i.id === "denda-pkb-tertunggak")?.amount, 25000);
    assert.strictEqual(r2Est.items.find((i) => i.id === "denda-pkb-pajak-baru")?.amount, 17000);

    const { pkbAmount, opsenPkbAmount } = extractEnginePkbAndOpsenFromEstimation(r2Est);
    assert.strictEqual(pkbAmount, 102000);
    assert.strictEqual(opsenPkbAmount, 0);

    const baseBreakdown: any[] = r2Est.items
      .filter((it) => it.amount > 0 || it.includesInTotal)
      .map((it) => ({
        itemId: it.id,
        code: it.code,
        name: it.name,
        amount: it.amount,
        category: it.category === "JASA" ? "Jasa" : it.category === "ADMIN" ? "Samsat" : "Pajak",
        source: it.category === "JASA" ? "BiayaLayanan" : "Kendaraan",
        isRequired: true,
      }));
    // Add courier fee Rp 50.000 as in BuatOrder
    baseBreakdown.push({
      itemId: "fee-antar-jemput",
      code: "OPS-ANTARJEMPUT",
      name: "Layanan Kurir Antar-Jemput (Antar & Jemput)",
      amount: 50000,
      category: "Operasional",
      source: "Operasional",
      isRequired: false,
    });

    const branchRules = resolveGeneralCostRulesForVehicle({
      vehicleType: "Motor",
      template: r2Tpl,
      hasExplicitPkbInput: true,
      calculatedPkbAmount: pkbAmount,
      calculatedOpsenPkbAmount: null,
    });
    const integrated = buildOrderGeneralCostIntegration({
      vehicleType: "Motor",
      template: r2Tpl,
      formFields: fields,
      rules: branchRules,
      baseBreakdown,
    });

    // PKB input acts as calculation basis (pkbDasar); must NOT subtract samsatDelta (-51.000)!
    // grandTotal = 878.000 (up by +51.000 vs previous buggy 827.000)
    assert.strictEqual(integrated.samsatDelta, 0);
    const grandTotal = r2Est.totalEstimasi + 50000 + integrated.samsatDelta;
    const costBreakdownSum = integrated.breakdown.reduce((s, it) => s + Number(it.amount || 0), 0);
    assert.strictEqual(grandTotal, 878000);
    assert.strictEqual(costBreakdownSum, 878000);
    assert.strictEqual(integrated.breakdown.find((i) => i.itemId === "pkb-tertunggak")?.amount, 51000);
    assert.strictEqual(integrated.breakdown.find((i) => i.itemId === "pajak-baru")?.amount, 51000);
    assert.strictEqual(integrated.breakdown.some((i) => i.itemId === "pkb"), false);

    // Step 2 UI Contract & Group Reconciliation
    assert.match(buatOrderSrc, /resolveStep2PkbGroupLines/);
    assert.match(buatOrderSrc, /resolveStep2SwdklljGroupLines/);
    assert.match(buatOrderSrc, /getStep2UnassignedGeneralEntries/);
    // Preview Step 2 MUST NOT render the Biaya ACC ID box or Penyesuaian Manual PKB
    assert.doesNotMatch(buatOrderSrc, /5\. Biaya ACC ID/);
    assert.doesNotMatch(buatOrderSrc, /Tidak Masuk Total/);
    assert.doesNotMatch(buatOrderSrc, /ACC ID Reference Callout Box/);
    const generalVarsSrc = fs.readFileSync(
      path.resolve(process.cwd(), "src/domain/order/generalCostVariables.ts"),
      "utf-8"
    );
    assert.doesNotMatch(generalVarsSrc, /Penyesuaian Manual PKB/);

    const pkbGroup = resolveStep2PkbGroupLines({
      result: r2Est,
      isManualPkb: true,
      manualPkbAmount: integrated.snapshotValues.pkb,
      opsenPkbAmount: integrated.snapshotValues.opsenPkb,
      isManualOpsenPkb: false,
      includeZeroLines: true,
    });
    // Header MUST equal exact sum of the 4 engine rows (51.000 + 51.000 + 25.000 + 17.000 = 144.000)
    assert.strictEqual(pkbGroup.headerTotal, 144000);
    assert.strictEqual(
      pkbGroup.rows.reduce((s, r) => s + r.amount, 0),
      pkbGroup.headerTotal
    );
    assert.deepStrictEqual(
      pkbGroup.rows.map((r) => [r.id, r.amount]),
      [
        ["pkb-tertunggak", 51000],
        ["pajak-baru", 51000],
        ["denda-pkb-tertunggak", 25000],
        ["denda-pkb-pajak-baru", 17000],
      ]
    );
    assert.strictEqual(pkbGroup.rows.some((r) => r.id === "pkb-manual-adjustment"), false);
    assert.ok(pkbGroup.rows.every((r) => r.amount >= 0));

    const swdGroup = resolveStep2SwdklljGroupLines({
      result: r2Est,
      isManualSwdkllj: false,
      manualSwdklljAmount: integrated.snapshotValues.swdkllj,
      includeZeroLines: true,
    });
    assert.strictEqual(swdGroup.headerTotal, 134000);
    assert.strictEqual(
      swdGroup.rows.reduce((s, r) => s + r.amount, 0),
      134000
    );

    // PKB must NOT reappear inside #step2-general-cost-adjustments
    const extraGeneralEntries = getStep2UnassignedGeneralEntries({
      generalSnap: integrated.snapshot,
      isR4Annual: false,
      isR2Annual: true,
      isExtendedEstimation: false,
      extResult: null,
    });
    assert.strictEqual(extraGeneralEntries.length, 0);

    // Sum of all Step 2 displayed groups MUST equal costBreakdown total (144k + 134k + 550k + 50k = 878k)
    const step2Total =
      pkbGroup.headerTotal +
      swdGroup.headerTotal +
      r2Est.totalAdminDanJasa +
      50000 +
      extraGeneralEntries.reduce((s, e) => s + e.estimatedAmount, 0);
    assert.strictEqual(step2Total, 878000);
    assert.strictEqual(step2Total, costBreakdownSum);

    // Verify Messenger & Finance consistency for R2 overdue order (no double counting)
    const r2PkbWithDenda = pkbAmount + r2Est.totalDendaPkb; // 144.000
    const r2SamsatTotal =
      r2PkbWithDenda +
      r2Est.totalSwdkllj +
      r2Est.totalDendaSwdkllj +
      350000 +
      integrated.samsatDelta;
    const createRes = await fetch(`${baseUrl}/api/orders`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${authToken}`,
      },
      body: JSON.stringify({
        customer: "Uji R2 Overdue 144k",
        namaPemilik: "Uji R2 Overdue 144k",
        nomorHP: "081299988877",
        layanan: "Perpanjangan 1 Tahun",
        serviceId: "svc-perp-1th",
        metodeLayanan: "Antar Jemput",
        jenisKendaraan: "Motor",
        tahunKendaraan: "2020",
        nopol: "B 5100 PKB",
        wilayahSamsatAsal: "Jakarta Timur",
        samsatAsalId: "samsat-jakarta-timur",
        pkbBerlakuSd: "2025-09-15",
        nominalPkbTerakhir: 51000,
        nominalSwdkllj: 70000,
        biayaJasa: 200000,
        biayaSamsat: r2SamsatTotal,
        biayaAntarJemput: 50000,
        pkb: r2PkbWithDenda,
        swdkllj: 70000,
        dendaSwdkllj: 64000,
        totalEstimasi: grandTotal,
        costBreakdown: integrated.breakdown,
        costSnapshot: {
          serviceId: "svc-perp-1th",
          serviceName: "Perpanjangan 1 Tahun",
          samsatId: "samsat-jakarta-timur",
          samsatName: "Jakarta Timur",
          metodeLayanan: "Antar Jemput",
          biayaJasa: 200000,
          biayaSamsat: r2SamsatTotal,
          biayaAntarJemput: 50000,
          bbnkb: 0,
          opsenBbnkb: 0,
          pkb: r2PkbWithDenda,
          swdkllj: 70000,
          dendaSwdkllj: 64000,
          totalEstimasi: grandTotal,
          breakdown: integrated.breakdown,
          generalCostVariables: integrated.snapshot,
          createdAt: "2026-11-28T12:00:00.000Z",
        },
        generalCostVariables: integrated.snapshot,
        payment: {
          tipePembayaran: "Bayar di Akhir",
          metodePembayaran: "",
          totalBiaya: grandTotal,
          dibayar: 0,
          kurang: grandTotal,
          statusPembayaran: "Belum Lunas",
        },
      }),
    });
    assert.strictEqual(createRes.status, 201);
    const createdR2 = ((await createRes.json()) as any).data;
    assert.strictEqual(createdR2.pkb, 144000);
    assert.strictEqual(createdR2.nominalPkbTerakhir, 51000);
    assert.strictEqual(createdR2.totalEstimasi, 878000);

    const hydratedR2 = hydrateStage56CostFields(createdR2);
    assert.strictEqual(hydratedR2.projectedTotal, 878000);
    assert.strictEqual(hydratedR2.customCostItems.length, 0);
    assert.strictEqual(
      hydratedR2.editableBreakdown.reduce((s, it) => s + Number(it.amount || 0), 0),
      878000
    );

    const invR2 = dbFinanceRepository.getInvoiceByOrderNo(createdR2.orderNo)!;
    assert.strictEqual(invR2.totalTagihan, 878000);

    const tasksR2 = messengerService.getMyTasks({
      userId: "usr-2",
      role: "messenger",
      employeeId: "EMP-0002",
      nama: "Adrian Adhari",
    } as any);
    assert.ok(tasksR2 && typeof tasksR2 === "object");
  });

  await t.test("14 & 15. General Rules PKB mode (R2) and R4 Tahunan with General OPSEN + manual PKB/BBNKB reconcile cleanly without double counting", () => {
    // A. R2 Tahunan using General Rules PKB default (51.000) & OPSEN PKB (50.000) — NO manual override
    const r2RuleTpl = cloneTpl(DEFAULT_R2_ANNUAL_TEMPLATE);
    r2RuleTpl.opsenPkbNominal = 50000;
    r2RuleTpl.components = r2RuleTpl.components.map((c) =>
      c.id === "pajak-baru" ? { ...c, defaultValue: 51000 } : { ...c }
    );
    const derivedR2 = computeGeneralRulesEstimationDerivedAmounts({
      template: r2RuleTpl,
      pkbDasar: 51000,
      tanggalJatuhTempo: "2025-09-15",
      tanggalEstimasi: "2026-11-28",
      programSamsat: "NORMAL",
    });
    // PKB Tertunggak (51.000) + Pajak Baru (51.000) = 102.000 (OPSEN 50.000 excluded!)
    assert.strictEqual(derivedR2.calculatedPkbForGeneral, 102000);
    assert.strictEqual(derivedR2.calculatedOpsenForGeneral, 50000);

    const r2Est = calculateEstimation(
      {
        pkbDasar: 51000,
        tanggalJatuhTempo: "2025-09-15",
        tanggalEstimasi: "2026-11-28",
        programSamsat: "NORMAL",
      },
      r2RuleTpl
    );
    const r2RuleRules = resolveGeneralCostRulesForVehicle({
      vehicleType: "Motor",
      template: r2RuleTpl,
      hasExplicitPkbInput: true,
      calculatedPkbAmount: derivedR2.calculatedPkbForGeneral,
      calculatedOpsenPkbAmount: derivedR2.calculatedOpsenForGeneral,
    });
    const r2Fields = createInitialGeneralCostFormState(r2RuleRules);
    const r2Breakdown: any[] = r2Est.items
      .filter((it) => it.amount > 0 || it.includesInTotal)
      .map((it) => ({
        itemId: it.id,
        code: it.code,
        name: it.name,
        amount: it.amount,
        category: it.category === "JASA" ? "Jasa" : it.category === "ADMIN" ? "Samsat" : "Pajak",
        source: it.category === "JASA" ? "BiayaLayanan" : "Kendaraan",
      }));
    const r2Integrated = buildOrderGeneralCostIntegration({
      vehicleType: "Motor",
      template: r2RuleTpl,
      formFields: r2Fields,
      rules: r2RuleRules,
      baseBreakdown: r2Breakdown,
    });
    assert.strictEqual(r2Integrated.samsatDelta, 0);
    assert.strictEqual(r2Integrated.snapshotValues.pkb, 102000);
    assert.strictEqual(r2Integrated.snapshotValues.opsenPkb, 50000);

    const r2PkbGroup = resolveStep2PkbGroupLines({
      result: r2Est,
      isManualPkb: false,
      manualPkbAmount: r2Integrated.snapshotValues.pkb,
      opsenPkbAmount: r2Integrated.snapshotValues.opsenPkb,
      isManualOpsenPkb: false,
      includeZeroLines: true,
    });
    // 51.000 + 51.000 + 50.000 (OPSEN) + 25.000 + 17.000 = 194.000
    assert.strictEqual(r2PkbGroup.headerTotal, 194000);
    assert.strictEqual(
      r2PkbGroup.rows.reduce((s, r) => s + r.amount, 0),
      194000
    );

    // B. R4 Tahunan with General Rules OPSEN (120.000) + manual PKB (2.400.000) + manual BBNKB (500.000)
    const r4Tpl = cloneTpl(DEFAULT_R4_ANNUAL_TEMPLATE);
    r4Tpl.opsenPkbNominal = 120000;
    const r4BaseRules = resolveGeneralCostRulesForVehicle({ vehicleType: "Mobil", template: r4Tpl });
    let r4Fields = createInitialGeneralCostFormState(r4BaseRules);
    r4Fields = applyManualGeneralCostEdit(r4Fields, "pkb", "2400000");
    r4Fields = applyManualGeneralCostEdit(r4Fields, "bbnkb", "500000");

    const r4Est = calculateEstimation(
      {
        pkbDasar: 2400000,
        tanggalJatuhTempo: "2026-12-15",
        tanggalEstimasi: "2026-11-28",
        programSamsat: "NORMAL",
      },
      r4Tpl
    );
    const { pkbAmount: r4PkbOnly, opsenPkbAmount: r4OpsenOnly } = extractEnginePkbAndOpsenFromEstimation(r4Est);
    assert.strictEqual(r4PkbOnly, 2400000);
    assert.strictEqual(r4OpsenOnly, 120000);

    const r4Breakdown: any[] = r4Est.items
      .filter((it) => it.amount > 0 || it.includesInTotal)
      .map((it) => ({
        itemId: it.id,
        code: it.code,
        name: it.name,
        amount: it.amount,
        category: it.category === "JASA" ? "Jasa" : it.category === "ADMIN" ? "Samsat" : "Pajak",
        source: it.category === "JASA" ? "BiayaLayanan" : "Kendaraan",
      }));
    const r4BranchRules = resolveGeneralCostRulesForVehicle({
      vehicleType: "Mobil",
      template: r4Tpl,
      hasExplicitPkbInput: true,
      calculatedPkbAmount: r4PkbOnly,
      calculatedOpsenPkbAmount: r4OpsenOnly,
    });
    const r4Integrated = buildOrderGeneralCostIntegration({
      vehicleType: "Mobil",
      template: r4Tpl,
      formFields: r4Fields,
      rules: r4BranchRules,
      baseBreakdown: r4Breakdown,
    });

    assert.strictEqual(r4Integrated.samsatDelta, 500000); // Only manual BBNKB (+500k)
    const r4BreakdownSum = r4Integrated.breakdown.reduce((s, it) => s + Number(it.amount || 0), 0);

    const r4PkbGroup = resolveStep2PkbGroupLines({
      result: r4Est,
      isManualPkb: true,
      manualPkbAmount: r4Integrated.snapshotValues.pkb,
      opsenPkbAmount: r4Integrated.snapshotValues.opsenPkb,
      isManualOpsenPkb: false,
      includeZeroLines: true,
    });
    assert.strictEqual(r4PkbGroup.headerTotal, 2400000 + 120000);
    assert.strictEqual(
      r4PkbGroup.rows.reduce((s, r) => s + r.amount, 0),
      r4PkbGroup.headerTotal
    );
    // On-time R4 keeps original PKB rows and emits NO adjustment row when manual == engine Pokok sum
    assert.ok(r4PkbGroup.rows.some((r) => r.id === "pkb-tertunggak" && r.amount === 0));
    assert.ok(r4PkbGroup.rows.some((r) => r.id === "pajak-baru" && r.amount === 2400000));
    assert.ok(r4PkbGroup.rows.some((r) => r.id === "opsen-pkb" && r.amount === 120000));
    assert.strictEqual(
      r4PkbGroup.rows.some((r) => r.id === "pkb-manual-adjustment"),
      false
    );
    const r4SwdGroup = resolveStep2SwdklljGroupLines({
      result: r4Est,
      isManualSwdkllj: false,
      manualSwdklljAmount: r4Integrated.snapshotValues.swdkllj,
      includeZeroLines: true,
    });
    const r4Unassigned = getStep2UnassignedGeneralEntries({
      generalSnap: r4Integrated.snapshot,
      isR4Annual: true,
      isR2Annual: false,
      isExtendedEstimation: false,
      extResult: null,
    });

    // Only manual BBNKB appears in unassigned adjustments (PKB & OPSEN PKB already in Group 1)
    assert.deepStrictEqual(
      r4Unassigned.map((e) => [e.key, e.estimatedAmount]),
      [["bbnkb", 500000]]
    );
    const r4Step2Sum =
      r4PkbGroup.headerTotal +
      r4SwdGroup.headerTotal +
      r4Est.totalAdminDanJasa +
      r4Unassigned.reduce((s, e) => s + e.estimatedAmount, 0);
    assert.strictEqual(r4Step2Sum, r4BreakdownSum);
    assert.strictEqual(r4Step2Sum, 2400000 + 120000 + 143000 + 250000 + 500000);
  });
});
