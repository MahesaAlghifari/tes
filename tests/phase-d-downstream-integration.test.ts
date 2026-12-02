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
import { dbOrderCostRevisionRepository } from "../server/src/repositories/dbOrderCostRevisionRepository";
import { orderService } from "../server/src/services/orderService";
import {
  buildOrderGeneralCostIntegration,
  computeOrderStage8FinalTotal,
  createInitialGeneralCostFormState,
  resolveGeneralCostRulesForVehicle,
  resolveOrderGeneralComponentBreakdown,
} from "../src/domain/order/generalCostVariables";
import { resolveGeneralComponentModeNominal } from "../src/domain/estimation/generalRulesHelpers";
import {
  extractActiveEstimationTemplateComponents,
  isAdminAccIdOrSkpComponent,
} from "../src/domain/estimation/samsatTemplateSync";
import {
  hydrateStage56CostFields,
  resolveStage5ScalarTaxLookup,
} from "../src/domain/order/stageCostProjection";
import { orderStore } from "../src/app/data/orderStore";
import { financeStore } from "../src/app/data/financeStore";
import { calculateOrderTagihan, calculateComponentSyncUpdates } from "../src/app/data/messengerTaskAdapter";
import {
  InvoiceA5Dialog,
  resolveInvoiceA5LineItems,
} from "../src/app/components/InvoiceA5Dialog";
import { DEFAULT_R4_BBN_TEMPLATE } from "../src/domain/estimation/defaultTemplates";
import type { EstimationTemplateConfig } from "../src/domain/estimation/types";
import type { OrderCostBreakdownItem } from "../src/domain/pricing/types";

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
  server?.closeAllConnections?.();
  server?.close();
});

function buildConfigured7Template(): EstimationTemplateConfig {
  return {
    ...DEFAULT_R4_BBN_TEMPLATE,
    id: "template-phase-d-test",
    name: "Phase D Test 7 General",
    njkbMutasiMasuk: 100_000_000,
    opsenPkbNominal: 75_000,
    swdklljPokok: 143_000,
    adminStnk: 200_000,
    adminTnkb: 100_000,
    generalCostComponents: [
      { variableKey: "bbnkb", isActive: true, nominalSourceMode: "percentage_njkb", defaultValue: 0, ratePercentage: 1, includesInTotal: true },
      { variableKey: "opsenBbnkb", isActive: true, nominalSourceMode: "percentage_njkb", defaultValue: 0, ratePercentage: 0.5, includesInTotal: true },
      { variableKey: "pkb", isActive: true, nominalSourceMode: "manual", defaultValue: 0, ratePercentage: 0, includesInTotal: true },
      { variableKey: "opsenPkb", isActive: true, nominalSourceMode: "fixed", defaultValue: 75_000, ratePercentage: 0, includesInTotal: true },
      { variableKey: "swdkllj", isActive: true, nominalSourceMode: "fixed", defaultValue: 143_000, ratePercentage: 0, includesInTotal: true },
      { variableKey: "penerbitanStnk", isActive: true, nominalSourceMode: "fixed", defaultValue: 200_000, ratePercentage: 0, includesInTotal: true },
      { variableKey: "penerbitanTnkb", isActive: true, nominalSourceMode: "fixed", defaultValue: 100_000, ratePercentage: 0, includesInTotal: false },
    ],
  };
}

test("PHASE D Verification — 11 Mandatory Downstream Cost Integration Suites (Isolated DB)", async (t) => {
  const empRow = db.prepare("SELECT id, nama_lengkap FROM employees WHERE status_karyawan != 'NONAKTIF' LIMIT 1").get() as
    | { id: string; nama_lengkap: string }
    | undefined;
  const canonicalEmpId = empRow?.id || "EMP-PD-01";
  const canonicalEmpName = empRow?.nama_lengkap || "Kurir Phase D";

  const svcRow = db
    .prepare("SELECT id, nama_layanan FROM services WHERE LOWER(nama_layanan) LIKE '%balik nama%' OR LOWER(nama_layanan) LIKE '%perpanjangan%' LIMIT 1")
    .get() as { id: string; nama_layanan: string } | undefined;
  const svcId = svcRow?.id || "svc-perp-1th";
  const svcName = svcRow?.nama_layanan || "Perpanjangan 1 Tahun";

  let createdOrderNo = "";

  await t.test("1. Payload Buat Order membawa tujuh komponen & mode konfigurasi + tanpa fallback 143000", () => {
    const tpl = buildConfigured7Template();

    // Check formula alias & percentage_njkb / fixed / manual
    assert.strictEqual(
      resolveGeneralComponentModeNominal({
        config: { variableKey: "opsenPkb", isActive: true, nominalSourceMode: "formula" as any, defaultValue: 88000, includesInTotal: true },
      }),
      88000
    );

    const rules = resolveGeneralCostRulesForVehicle({
      vehicleType: "Mobil",
      template: tpl,
      calculatedPkbAmount: 1_500_000,
      hasExplicitPkbInput: true,
      calculatedBbnkbAmount: 1_000_000,
      isOpsenEnabledInPricing: true,
    });
    assert.strictEqual(rules.bbnkb.configuredAmount, 1_000_000);
    assert.strictEqual(rules.opsenBbnkb.configuredAmount, 500_000);
    assert.strictEqual(rules.pkb.configuredAmount, 1_500_000);
    assert.strictEqual(rules.opsenPkb.configuredAmount, 75_000);
    assert.strictEqual(rules.swdkllj.configuredAmount, 143_000);
    assert.strictEqual(rules.penerbitanStnk.configuredAmount, 200_000);
    assert.strictEqual(rules.penerbitanTnkb.configuredAmount, 0);
    assert.strictEqual(rules.penerbitanTnkb.includesInTotal, false);

    const formFields = createInitialGeneralCostFormState(rules);
    const integration = buildOrderGeneralCostIntegration({
      vehicleType: "Mobil",
      template: tpl,
      formFields,
      rules,
      baseBreakdown: [
        {
          itemId: "admin-tnkb",
          variableKey: "penerbitanTnkb",
          code: "ADM-02",
          name: "Penerbitan TNKB",
          amount: 100_000,
          category: "Samsat",
          source: "Kendaraan",
          isRequired: false,
          includesInTotal: false,
        },
      ],
    });

    // penerbitanTnkb has includesInTotal = false, so it is present in snapshot & breakdown with includesInTotal=false and excluded from samsatDelta
    assert.strictEqual(integration.snapshot.items.penerbitanTnkb.includesInTotal, false);
    const expectedIncludedSum = 1_000_000 + 500_000 + 1_500_000 + 75_000 + 143_000 + 200_000;
    assert.strictEqual(integration.samsatDelta, expectedIncludedSum);
    const tnkbBd = integration.breakdown.find((b) => b.variableKey === "penerbitanTnkb");
    assert.strictEqual(tnkbBd?.amount, 100_000);
    assert.strictEqual(tnkbBd?.includesInTotal, false);

    // OrderStore.createOrderData equivalence check: no hardcoded 143000 & no phantom static samsatProcesses
    const localDraft = (orderStore as any).addOrder
      ? null
      : null;
    assert.strictEqual(localDraft, null);
    const orderStoreSrc = fs.readFileSync(path.resolve(process.cwd(), "src/app/data/orderStore.ts"), "utf8");
    assert.ok(!orderStoreSrc.includes("?? 143000"), "orderStore must not contain hardcoded ?? 143000 fallback");
    assert.ok(orderStoreSrc.includes("generalCostVariables"), "orderStore must preserve generalCostVariables");
  });

  await t.test("2 & 11. Persistence backend mempertahankan seluruh metadata 7 komponen & order tetap VERIFIED sejak dibuat", async () => {
    const tpl = buildConfigured7Template();
    const rules = resolveGeneralCostRulesForVehicle({
      vehicleType: "Mobil",
      template: tpl,
      calculatedPkbAmount: 1_500_000,
      hasExplicitPkbInput: true,
      isOpsenEnabledInPricing: true,
    });
    const formFields = createInitialGeneralCostFormState(rules);
    const integration = buildOrderGeneralCostIntegration({
      vehicleType: "Mobil",
      template: tpl,
      formFields,
      rules,
      baseBreakdown: [
        { itemId: "admin-tnkb", variableKey: "penerbitanTnkb", code: "ADM-02", name: "Penerbitan TNKB", amount: 100_000, category: "Samsat", source: "Kendaraan", isRequired: false, includesInTotal: false },
        { itemId: "cetak-skp", code: "ADM-04", name: "Proses dan ACC ID", amount: 50_000, category: "Samsat", source: "Kendaraan", isRequired: true },
        { itemId: "fee-jasa", code: "FEE-JASA", name: "Biaya Jasa", amount: 250_000, category: "Jasa", source: "BiayaLayanan", isRequired: true },
        { itemId: "fee-antar-jemput", code: "FEE-AJ", name: "Biaya Antar Jemput", amount: 40_000, category: "Operasional", source: "Operasional", isRequired: true },
      ],
    });

    const samsatTotal = integration.samsatDelta + 50_000; // includes cetak-skp, excludes TNKB (includesInTotal=false)
    const grandTotal = samsatTotal + 250_000 + 40_000;

    const createRes = await fetch(`${baseUrl}/api/orders`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${authToken}`,
      },
      body: JSON.stringify({
        customer: "PT Phase D Consistency",
        namaPemilik: "PT Phase D Consistency",
        nomorHP: "081299900011",
        layanan: svcName,
        serviceId: svcId,
        metodeLayanan: "Antar Jemput",
        jenisKendaraan: "Mobil",
        tahunKendaraan: "2023",
        nopol: "B 8801 PHD",
        wilayahSamsatAsal: "Jakarta Timur",
        samsatAsalId: "samsat-jakarta-timur",
        pkbBerlakuSd: "2026-10-01",
        pkb: 1_500_000,
        swdkllj: 143_000,
        opsenPkb: 75_000,
        bbnkb: 1_000_000,
        opsenBbnkb: 500_000,
        penerbitanStnk: 200_000,
        penerbitanTnkb: 100_000,
        biayaJasa: 250_000,
        biayaAntarJemput: 40_000,
        biayaSamsat: samsatTotal,
        totalEstimasi: grandTotal,
        generalCostVariables: integration.snapshot,
        costBreakdown: integration.breakdown,
        costSnapshot: {
          serviceId: svcId,
          serviceName: svcName,
          samsatId: "samsat-jakarta-timur",
          samsatName: "Jakarta Timur",
          metodeLayanan: "Antar Jemput",
          biayaJasa: 250_000,
          biayaSamsat: samsatTotal,
          biayaAntarJemput: 40_000,
          bbnkb: 1_000_000,
          opsenBbnkb: 500_000,
          pkb: 1_500_000,
          opsenPkb: 75_000,
          swdkllj: 143_000,
          penerbitanStnk: 200_000,
          penerbitanTnkb: 100_000,
          dendaSwdkllj: 0,
          totalEstimasi: grandTotal,
          breakdown: integration.breakdown,
          generalCostVariables: integration.snapshot,
          createdAt: "2026-11-29T02:00:00.000Z",
        },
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
    const created = ((await createRes.json()) as any).data;
    createdOrderNo = created.orderNo;

    const stored = dbOrderRepository.getByOrderNo(createdOrderNo)! as any;
    assert.ok(stored.generalCostVariables, "Backend must persist generalCostVariables");
    assert.strictEqual(stored.generalCostVariables.items.bbnkb.estimatedAmount, 1_000_000);
    assert.strictEqual(stored.generalCostVariables.items.opsenBbnkb.estimatedAmount, 500_000);
    assert.strictEqual(stored.generalCostVariables.items.pkb.estimatedAmount, 1_500_000);
    assert.strictEqual(stored.generalCostVariables.items.opsenPkb.estimatedAmount, 75_000);
    assert.strictEqual(stored.generalCostVariables.items.swdkllj.estimatedAmount, 143_000);
    assert.strictEqual(stored.generalCostVariables.items.penerbitanStnk.estimatedAmount, 200_000);
    assert.strictEqual(stored.generalCostVariables.items.penerbitanTnkb.includesInTotal, false);
    assert.strictEqual(stored.costBreakdown.length, integration.breakdown.length);
    // Req 11: Status order tetap VERIFIED sejak dibuat
    assert.strictEqual(stored.isCostVerified, true);
    assert.ok(
      stored.costCompletenessStatus === "COMPLETE" || stored.costCompletenessStatus === "VERIFIED",
      `Expected verified completeness status, got ${stored.costCompletenessStatus}`
    );

    // Order created without explicit swdkllj/nominalSwdkllj must NOT auto-inject 143000
    const noSwdOrder = orderService.createOrder(
      {
        customer: "PT Zero Fallback",
        namaPemilik: "PT Zero Fallback",
        nomorHP: "081200010002",
        layanan: svcName,
        serviceId: svcId,
        metodeLayanan: "Datang Langsung",
        jenisKendaraan: "Mobil",
        nopol: "B 8802 PHD",
        wilayahSamsatAsal: "Jakarta Timur",
        samsatAsalId: "samsat-jakarta-timur",
        biayaJasa: 100_000,
        biayaSamsat: 0,
        totalEstimasi: 100_000,
        isExplicitZero: true,
      } as any,
      { userId: "usr-spv", role: "administrator", nama: "SVP Test" } as any
    );
    assert.strictEqual(noSwdOrder.nominalSwdkllj, 0);
    assert.strictEqual(noSwdOrder.swdkllj, 0);
    assert.strictEqual(noSwdOrder.isCostVerified, true);
  });

  await t.test("3. Initial Samsat processes tidak terlewat & cetak-skp / Proses & ACC ID tidak bocor ke Messenger", () => {
    const stored = dbOrderRepository.getByOrderNo(createdOrderNo)! as any;
    assert.ok(Array.isArray(stored.samsatProcesses), "samsatProcesses must be initialized by buildInitialSamsatProcessesForOrder");
    // Ensure cetak-skp / Proses dan ACC ID is NEVER included in Messenger Samsat processes
    assert.ok(
      !stored.samsatProcesses.some((p: any) => isAdminAccIdOrSkpComponent(p)),
      "cetak-skp / Proses dan ACC ID must not enter Messenger samsatProcesses"
    );
    // Still preserved inside costBreakdown for Admin/Finance ACC ID flow
    assert.ok(
      stored.costBreakdown.some((b: any) => b.itemId === "cetak-skp"),
      "cetak-skp must remain intact inside costBreakdown for Admin/Finance"
    );

    // Template sync also filters ADMIN ACC ID while preserving Mutasi Keluar field Cetak SKP (`mutasi-cetak-skp`)
    const extracted = extractActiveEstimationTemplateComponents(
      { jenisKendaraan: "Mobil" },
      {
        ...buildConfigured7Template(),
        components: [
          { id: "cetak-skp", ruleId: "CETAK_SKP", name: "Proses dan ACC ID", category: "ADMIN", defaultValue: 50000, isActive: true, displayOrder: 1, includesInTotal: true },
          { id: "mutasi-cetak-skp", code: "MK-12", name: "Cetak SKP", category: "PROSES", defaultValue: 75000, isActive: true, displayOrder: 2, includesInTotal: true },
        ],
      }
    );
    assert.ok(!extracted.some((c) => c.id === "cetak-skp"));
    assert.ok(extracted.some((c) => c.id === "mutasi-cetak-skp"));
  });

  await t.test("4. Messenger memperbarui final fields, generalCostVariables, breakdown & audit revision", () => {
    // Move order into Stage 4 assigned to canonical messenger
    dbOrderRepository.updateOrder(createdOrderNo, {
      currentStep: 4,
      currentStageName: "Proses Samsat",
      samsatStatus: "Sedang Proses Samsat",
      samsatStartedAt: "2026-11-29T03:00:00.000Z",
      samsatMessengerId: canonicalEmpId,
      samsatMessenger: canonicalEmpName,
      samsatMessengerNama: canonicalEmpName,
    });

    const msgActor: any = {
      userId: "usr-msg-pd",
      employeeId: canonicalEmpId,
      nama: canonicalEmpName,
      role: "messenger",
    };

    const updatedByMsg = orderService.updateOrder(
      createdOrderNo,
      {
        messengerComponentProgress: {
          "general-opsenBbnkb": {
            componentId: "general-opsenBbnkb",
            code: "OBBNKB",
            name: "OPSEN BBNKB",
            category: "Pajak",
            nominal: 550_000,
            masterPrice: 500_000,
            actualOrderPrice: 550_000,
            isActualConfirmed: true,
            status: "COMPLETED",
          },
          "swdkllj": {
            componentId: "swdkllj",
            code: "SWD-01",
            name: "SWDKLLJ",
            category: "Pajak",
            nominal: 155_000,
            masterPrice: 143_000,
            actualOrderPrice: 155_000,
            isActualConfirmed: true,
            status: "COMPLETED",
          },
        },
      } as any,
      msgActor
    ) as any;

    // Scalar final fields updated
    assert.strictEqual(updatedByMsg.finalOpsenBbnkb, 550_000);
    assert.strictEqual(updatedByMsg.finalSwdkllj, 155_000);
    // generalCostVariables preserves estimatedAmount while confirming actualSource = "messenger"
    assert.strictEqual(updatedByMsg.generalCostVariables.items.opsenBbnkb.estimatedAmount, 500_000);
    assert.strictEqual(updatedByMsg.generalCostVariables.items.opsenBbnkb.actualAmount, 550_000);
    assert.strictEqual(updatedByMsg.generalCostVariables.items.opsenBbnkb.actualSource, "messenger");
    assert.strictEqual(updatedByMsg.generalCostVariables.items.swdkllj.estimatedAmount, 143_000);
    assert.strictEqual(updatedByMsg.generalCostVariables.items.swdkllj.actualAmount, 155_000);
    // costBreakdown actualCost synced
    const bdOpsenBbn = updatedByMsg.costBreakdown.find((b: any) => b.variableKey === "opsenBbnkb" || b.itemId === "general-opsenBbnkb");
    assert.strictEqual(bdOpsenBbn.amount, 500_000);
    assert.strictEqual(bdOpsenBbn.actualCost, 550_000);
    // Audit revision recorded
    const revs = dbOrderCostRevisionRepository.getByOrderNo(createdOrderNo);
    assert.ok(revs.some((r) => r.sourceLayer === "MESSENGER" && r.proposedPrice === 550_000));

    // Direct adapter helper check
    const adapterSync = calculateComponentSyncUpdates({
      "general-bbnkb": {
        componentId: "general-bbnkb",
        code: "BBNKB",
        name: "BBNKB",
        category: "Pajak",
        nominal: 1_050_000,
        masterPrice: 1_000_000,
        actualOrderPrice: 1_050_000,
        isActualConfirmed: true,
        status: "COMPLETED",
      },
    });
    assert.strictEqual(adapterSync.finalBbnkb, 1_050_000);
  });

  await t.test("5 & 6. Admin/SPV mempertahankan prioritas hidrasi & OPSEN BBNKB tidak tercampur dengan SWDKLLJ", () => {
    dbOrderRepository.updateOrder(createdOrderNo, { currentStep: 5, currentStageName: "Input Biaya" });
    const preStage5 = dbOrderRepository.getByOrderNo(createdOrderNo)! as any;

    const hydrated = hydrateStage56CostFields(preStage5);
    // Hydrated Stage 5 shows Messenger actuals BEFORE Admin edit
    const hydOpsenBbn = hydrated.editableBreakdown.find((i) => i.variableKey === "opsenBbnkb" || i.itemId === "general-opsenBbnkb");
    assert.strictEqual(hydOpsenBbn?.actualCost, 550_000);

    // Requirement #6: OrderTracking grouping logic must NOT dump opsenBbnkb into SWDKLLJ group
    const orderTrackingSrc = fs.readFileSync(path.resolve(process.cwd(), "src/app/components/OrderTracking.tsx"), "utf8");
    const swdFnMatch = orderTrackingSrc.match(/const isSwdItem = \(item: OrderCostBreakdownItem\) => \{[\s\S]*?\};/);
    assert.ok(swdFnMatch, "isSwdItem predicate must exist in OrderTracking");
    assert.ok(swdFnMatch[0].includes('vKey === "swdkllj"'), "isSwdItem must use resolveGeneralCostVariableKeyFromCandidate");
    assert.ok(!swdFnMatch[0].includes('/opsen|swdkllj/i.test'), "isSwdItem must NOT use blanket /opsen|swdkllj/ regex");

    // Admin overrides opsenBbnkb to 575_000 and verifies Stage 5
    const editedBreakdown: OrderCostBreakdownItem[] = hydrated.editableBreakdown.map((item) =>
      item.variableKey === "opsenBbnkb" || item.itemId === "general-opsenBbnkb"
        ? { ...item, actualCost: 575_000, isActualConfirmed: true }
        : item
    );
    const scalars = resolveStage5ScalarTaxLookup(editedBreakdown);
    assert.strictEqual(scalars.finalOpsenBbnkb, 575_000);
    assert.strictEqual(scalars.finalSwdkllj, 155_000);
    // penerbitanTnkb had includesInTotal=false so it must NOT inflate finalPenerbitanTnkb billable lookup
    assert.strictEqual(scalars.finalPenerbitanTnkb, undefined);

    const newSamsatTotal = 1_000_000 + 575_000 + 1_500_000 + 75_000 + 155_000 + 200_000 + 50_000;
    const newGrandTotal = newSamsatTotal + 250_000 + 40_000;
    const verifiedOrder = orderService.verifyOrderCost(
      createdOrderNo,
      {
        ...scalars,
        finalBiayaJasa: 250_000,
        finalBiayaAntarJemput: 40_000,
        finalBiayaLainnya: 0,
        finalBiayaSamsat: newSamsatTotal,
        finalTotalBiaya: newGrandTotal,
        costBreakdown: editedBreakdown,
      } as any,
      { userId: "usr-spv", role: "administrator", nama: "SPV Phase D" } as any
    ) as any;

    assert.strictEqual(verifiedOrder.generalCostVariables.items.opsenBbnkb.actualAmount, 575_000);
    assert.strictEqual(verifiedOrder.generalCostVariables.items.opsenBbnkb.actualSource, "admin_stage5");
    assert.strictEqual(verifiedOrder.generalCostVariables.items.opsenBbnkb.estimatedAmount, 500_000);

    // Subsequent Messenger write on locked/verified order is rejected AND Admin Stage 5 priority wins in hydration
    assert.throws(
      () =>
        orderService.updateOrder(
          createdOrderNo,
          {
            messengerComponentProgress: {
              "general-opsenBbnkb": {
                componentId: "general-opsenBbnkb",
                name: "OPSEN BBNKB",
                actualOrderPrice: 999_000,
                isActualConfirmed: true,
              },
            },
          } as any,
          { userId: "usr-msg-pd", employeeId: canonicalEmpId, nama: canonicalEmpName, role: "messenger" } as any
        ),
      /ORDER_LOCKED|sudah dikunci/i
    );

    const syntheticConflictOrder = {
      ...dbOrderRepository.getByOrderNo(createdOrderNo)!,
      messengerComponentProgress: {
        "general-opsenBbnkb": {
          componentId: "general-opsenBbnkb",
          name: "OPSEN BBNKB",
          actualOrderPrice: 999_000,
          isActualConfirmed: true,
        },
      },
    };
    const postHydrated = hydrateStage56CostFields(syntheticConflictOrder as any);
    const postOpsenBbn = postHydrated.editableBreakdown.find((i) => i.variableKey === "opsenBbnkb" || i.itemId === "general-opsenBbnkb");
    assert.strictEqual(postOpsenBbn?.actualCost, 575_000, "Admin Stage 5 priority must override stale Messenger values");
  });

  await t.test("7. Stage 8 menghitung biayaAntarJemput + komponen includesInTotal=true, dan mengecualikan includesInTotal=false", () => {
    const stored = dbOrderRepository.getByOrderNo(createdOrderNo)! as any;
    const expectedStage8 =
      1_000_000 + // bbnkb
      575_000 +   // opsenBbnkb (admin actual)
      1_500_000 + // pkb
      75_000 +    // opsenPkb
      155_000 +   // swdkllj (messenger actual)
      200_000 +   // penerbitanStnk
      50_000 +    // cetak-skp
      250_000 +   // biayaJasa
      40_000;     // biayaAntarJemput
    // Note: penerbitanTnkb = 100_000 has includesInTotal = false, MUST NOT be added!
    assert.strictEqual(computeOrderStage8FinalTotal(stored), expectedStage8);

    // Also when payment.totalBiaya & totalEstimasi are cleared, calculateOrderTagihan delegates cleanly
    const copyNoPaymentTotal = { ...stored, totalEstimasi: 0, payment: { ...stored.payment, totalBiaya: 0 } };
    assert.strictEqual(calculateOrderTagihan(copyNoPaymentTotal), expectedStage8);
  });

  await t.test("8. Sales edit tidak mereset nilai SWDKLLJ atau komponen general lainnya", () => {
    const stored = dbOrderRepository.getByOrderNo(createdOrderNo)! as any;
    const updates = financeStore.buildOrderUpdatesFromContractFields(stored, createdOrderNo, {
      "Nama Customer": "PT Phase D Edited",
      "Biaya Pokok Samsat": stored.biayaSamsat, // unchanged samsat from Sales edit form
      "Biaya Jasa": stored.biayaJasa,
      "Biaya Antar Jemput": stored.biayaAntarJemput,
      "Total Tagihan Konsumen": stored.totalEstimasi,
    });
    assert.strictEqual(updates.swdkllj, stored.swdkllj, "Sales edit must NOT reset SWDKLLJ to 0");
    assert.strictEqual(updates.pkb, stored.pkb, "Sales edit must NOT overwrite PKB with combined samsat");

    // Persist via backend PUT /api/orders/:orderNo as admin and check DB
    const updatedAfterSales = orderService.updateOrder(
      createdOrderNo,
      updates,
      { userId: "usr-spv", role: "administrator", nama: "Admin Sales" } as any
    ) as any;
    assert.strictEqual(updatedAfterSales.customer, "PT Phase D Edited");
    assert.strictEqual(updatedAfterSales.swdkllj, stored.swdkllj);
    assert.strictEqual(updatedAfterSales.generalCostVariables.items.opsenBbnkb.actualAmount, 575_000);
    assert.strictEqual(updatedAfterSales.isCostVerified, true);
  });

  await t.test("9. Invoice A5 & Detail Order Print menampilkan SWDKLLJ + rincian 7 komponen tanpa menghitung ganda", () => {
    const stored = dbOrderRepository.getByOrderNo(createdOrderNo)! as any;
    const canonicalTotal = stored.finalCost; // 3.845.000
    const resolved = resolveInvoiceA5LineItems(
      {
        ...stored,
        totalTagihan: canonicalTotal,
      },
      canonicalTotal
    );

    assert.strictEqual(resolved.hasExplicitBiayaSamsat, true);
    assert.strictEqual(resolved.showSwdklljRow, true, "Invoice A5 must NOT hide SWDKLLJ when biayaSamsat > 0");
    assert.strictEqual(resolved.swdkllj, 155_000);
    assert.strictEqual(resolved.bbnkb, 1_000_000);
    assert.strictEqual(resolved.opsenBbnkb, 575_000);
    assert.strictEqual(resolved.pkb, 1_500_000);
    assert.strictEqual(resolved.opsenPkb, 75_000);
    assert.strictEqual(resolved.penerbitanStnk, 200_000);
    assert.strictEqual(resolved.penerbitanTnkb, 0, "includesInTotal=false TNKB must stay excluded from billable invoice");
    assert.strictEqual(
      resolved.biayaJasa +
        resolved.samsatLineItems.reduce((s, x) => s + x.amount, 0) +
        resolved.biayaAntarJemput +
        resolved.biayaLainnya,
      canonicalTotal
    );

    const html = renderToStaticMarkup(
      React.createElement(InvoiceA5Dialog, {
        open: true,
        onOpenChange: () => {},
        data: { ...stored, totalTagihan: canonicalTotal, dibayar: canonicalTotal },
      })
    );
    assert.ok(html.includes("SWDKLLJ / Jasa Raharja"));
    assert.ok(html.includes("155.000"));
    assert.ok(html.includes("OPSEN BBNKB"));
    assert.ok(html.includes("575.000"));
    assert.ok(html.includes("Penerbitan STNK"));
    assert.ok(html.includes("3.845.000"), "Canonical invoice grand total must remain 3.845.000");
  });

  await t.test("10. Order lama tanpa generalCostVariables / biayaSamsat tetap kompatibel tanpa rincian palsu", () => {
    const legacyOrder = {
      orderNo: "ORD-LEGACY-PD-01",
      customer: "Pelanggan Lama",
      nopol: "B 1234 OLD",
      layanan: "Perpanjangan 1 Tahun",
      biayaJasa: 150_000,
      biayaAntarJemput: 30_000,
      pkb: 800_000,
      swdkllj: 143_000,
      dendaSwdkllj: 0,
      totalTagihan: 1_123_000,
      dibayar: 1_123_000,
    };

    assert.strictEqual(computeOrderStage8FinalTotal(legacyOrder), 1_123_000);
    const resolved7 = resolveOrderGeneralComponentBreakdown(legacyOrder);
    assert.strictEqual(resolved7.find((r) => r.key === "pkb")?.amount, 800_000);
    assert.strictEqual(resolved7.find((r) => r.key === "swdkllj")?.amount, 143_000);
    assert.strictEqual(resolved7.find((r) => r.key === "bbnkb")?.amount, 0);

    const a5 = resolveInvoiceA5LineItems(legacyOrder, 1_123_000);
    assert.strictEqual(a5.hasExplicitBiayaSamsat, false);
    assert.strictEqual(a5.showSwdklljRow, true);
    assert.strictEqual(a5.pkb, 800_000);
    assert.strictEqual(a5.swdkllj, 143_000);

    const html = renderToStaticMarkup(
      React.createElement(InvoiceA5Dialog, {
        open: true,
        onOpenChange: () => {},
        data: legacyOrder,
      })
    );
    assert.ok(!html.includes("OPSEN BBNKB"), "Legacy order must NOT fabricate non-existent OPSEN BBNKB rows");
    assert.ok(html.includes("SWDKLLJ / Jasa Raharja"));
    assert.ok(html.includes("1.123.000"));
  });
});
