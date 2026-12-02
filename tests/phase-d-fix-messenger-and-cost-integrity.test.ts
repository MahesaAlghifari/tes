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
import { dbEstimationRepository } from "../server/src/repositories/dbEstimationRepository";
import { orderService } from "../server/src/services/orderService";
import {
  buildOrderGeneralCostIntegration,
  computeOrderStage8FinalTotal,
  createInitialGeneralCostFormState,
  resolveGeneralCostRulesForVehicle,
  resolveOrderGeneralComponentBreakdown,
} from "../src/domain/order/generalCostVariables";
import {
  extractActiveEstimationTemplateComponents,
  isAdminAccIdOrSkpComponent,
} from "../src/domain/estimation/samsatTemplateSync";
import {
  hydrateStage56CostFields,
  resolveStage5ScalarTaxLookup,
} from "../src/domain/order/stageCostProjection";
import {
  buildMergedSamsatComponentsForTask,
  calculateOrderTagihan,
  stripProtectedRootFinalFields,
} from "../src/app/data/messengerTaskAdapter";
import { ApiOrderProvider } from "../src/data/api/apiOrderProvider";
import { InvoiceA5Dialog } from "../src/app/components/InvoiceA5Dialog";
import { DEFAULT_R4_BBN_TEMPLATE } from "../src/domain/estimation/defaultTemplates";
import type { EstimationTemplateConfig } from "../src/domain/estimation/types";

let server: http.Server | null = null;
let baseUrl = "";
let adminToken = "";
let messengerToken = "";
let messengerEmpId = "";
let messengerName = "";

function buildBbn7Template(): EstimationTemplateConfig {
  return {
    ...DEFAULT_R4_BBN_TEMPLATE,
    id: "template-bbn-r4",
    name: "Balik Nama R4 (Phase D-Fix Test)",
    njkbMutasiMasuk: 100_000_000,
    opsenPkbNominal: 75_000,
    swdklljPokok: 143_000,
    adminStnk: 200_000,
    adminTnkb: 100_000,
    components: DEFAULT_R4_BBN_TEMPLATE.components.filter(
      (c) => c.id !== "opsen-bbnkb" && c.variableKey !== "opsenBbnkb"
    ),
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

  const adminLogin = await fetch(`${baseUrl}/api/auth/login`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ email: "svp@birojasa.com", password: "admin123" }),
  });
  assert.strictEqual(adminLogin.status, 200);
  adminToken = ((await adminLogin.json()) as any).data.token;

  const msgLogin = await fetch(`${baseUrl}/api/auth/login`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ email: "budi.messenger@birojasa.com", password: "messenger123" }),
  });
  assert.strictEqual(msgLogin.status, 200);
  const msgJson = (await msgLogin.json()) as any;
  messengerToken = msgJson.data.token;
  messengerEmpId = msgJson.data.user?.employeeId || "emp-budi";
  messengerName = msgJson.data.user?.nama || msgJson.data.user?.name || "Budi Santoso";
});

after(() => {
  server?.closeAllConnections?.();
  server?.close();
});

test("PHASE D-FIX Verification — 11 Mandatory Messenger & Cost Integrity Tests (Isolated SQLite)", async (t) => {
  const svcRow = db
    .prepare("SELECT id, nama_layanan FROM services WHERE LOWER(nama_layanan) LIKE '%balik nama%' OR LOWER(id) LIKE '%balik%' LIMIT 1")
    .get() as { id: string; nama_layanan: string } | undefined;
  const svcId = svcRow?.id || "svc-balik-nama";
  const svcName = svcRow?.nama_layanan || "Balik Nama";
  const samsatRow = db
    .prepare("SELECT id, wilayah FROM samsat_offices LIMIT 1")
    .get() as { id: string; wilayah: string } | undefined;
  const samsatId = samsatRow?.id || "samsat-jakarta-timur";
  const samsatName = samsatRow?.wilayah || "Jakarta Timur";

  const tpl = buildBbn7Template();
  dbEstimationRepository.saveTemplate(tpl);

  const nowIso = new Date().toISOString();
  const rules = resolveGeneralCostRulesForVehicle({
    vehicleType: "Mobil",
    template: tpl,
    calculatedPkbAmount: 850_000,
    hasExplicitPkbInput: true,
    isOpsenEnabledInPricing: true,
  });
  const formFields = createInitialGeneralCostFormState(rules);
  formFields.pkb = { key: "pkb", rawValue: "850000", isManualOverride: true, effectiveAmount: 850_000 };

  const integration = buildOrderGeneralCostIntegration({
    vehicleType: "Mobil",
    template: tpl,
    formFields,
    rules,
    baseBreakdown: [
      { itemId: "admin-tnkb", variableKey: "penerbitanTnkb", code: "ADM-02", name: "Penerbitan TNKB", amount: 100_000, category: "Samsat", source: "Kendaraan", isRequired: false, includesInTotal: false },
      { itemId: "fee-jasa", name: "Biaya Jasa", category: "Jasa", amount: 300_000, source: "Manual" },
      { itemId: "cetak-skp", name: "Proses dan ACC ID", category: "Administrasi", amount: 50_000, source: "HargaDasarSamsat" },
    ],
    capturedAt: nowIso,
  });

  // OPSEN BBNKB = 0.5% * 100jt = 500_000; BBNKB = 1_000_000; PKB = 850_000; OPSEN PKB = 75_000;
  // SWDKLLJ = 143_000; STNK = 200_000; TNKB = 100_000 (includesInTotal = false); Jasa = 300_000; SKP = 50_000
  const initialTotal = integration.breakdown.reduce(
    (s, b) => (b.includesInTotal === false || b.isActive === false ? s : s + Number(b.amount || 0)),
    0
  );
  assert.strictEqual(initialTotal, 3_118_000);

  let orderNo = "";

  await t.test("1 & 2. Messenger PUT tanpa final* root fields sukses 200 + strict 403 tetap menolak final* langsung", async () => {
    const samsatEst = 2_768_000;
    const createRes = await fetch(`${baseUrl}/api/orders`, {
      method: "POST",
      headers: { "Content-Type": "application/json", Authorization: `Bearer ${adminToken}` },
      body: JSON.stringify({
        customer: "Budi Phase D-Fix",
        namaPemilik: "Budi Phase D-Fix",
        nomorHP: "081234567801",
        layanan: svcName,
        serviceId: svcId,
        metodeLayanan: "Antar Jemput",
        jenisKendaraan: "Mobil",
        tahunKendaraan: "2022",
        nopol: "F 9890 DF",
        wilayah: samsatName,
        samsatAsalId: samsatId,
        wilayahSamsatAsal: samsatName,
        wilayahSamsatTujuan: samsatName,
        pkbBerlakuSd: "2026-10-01",
        pkb: 850_000,
        swdkllj: 143_000,
        opsenPkb: 75_000,
        bbnkb: 1_000_000,
        opsenBbnkb: 500_000,
        penerbitanStnk: 200_000,
        penerbitanTnkb: 100_000,
        biayaJasa: 300_000,
        biayaSamsat: samsatEst,
        totalEstimasi: initialTotal,
        generalCostVariables: integration.snapshot,
        costBreakdown: integration.breakdown,
        costSnapshot: {
          serviceId: svcId,
          serviceName: svcName,
          samsatId,
          samsatName,
          metodeLayanan: "Antar Jemput",
          biayaJasa: 300_000,
          biayaSamsat: samsatEst,
          bbnkb: 1_000_000,
          opsenBbnkb: 500_000,
          pkb: 850_000,
          opsenPkb: 75_000,
          swdkllj: 143_000,
          penerbitanStnk: 200_000,
          penerbitanTnkb: 100_000,
          dendaSwdkllj: 0,
          totalEstimasi: initialTotal,
          breakdown: integration.breakdown,
          generalCostVariables: integration.snapshot,
          createdAt: nowIso,
        },
        payment: {
          tipePembayaran: "Bayar di Akhir",
          metodePembayaran: "",
          statusPembayaran: "Belum Lunas",
          dibayar: 1_000_000,
          kurang: initialTotal - 1_000_000,
          totalBiaya: initialTotal,
        },
      }),
    });
    if (createRes.status !== 201) {
      const errBody = await createRes.text();
      assert.fail(`POST /api/orders failed ${createRes.status}: ${errBody}`);
    }
    const createdJson = (await createRes.json()) as any;
    orderNo = createdJson.data.orderNo;

    // P2 baseline check at order creation: OPSEN BBNKB present in samsatProcesses, cetak-skp excluded
    const stored = dbOrderRepository.getByOrderNo(orderNo)! as any;
    const procs = Array.isArray(stored.samsatProcesses) ? stored.samsatProcesses : [];
    assert.ok(
      procs.some((p: any) => String(p.name).toUpperCase().includes("OPSEN BBNKB")),
      "OPSEN BBNKB must populate initial samsatProcesses for Balik Nama"
    );
    assert.ok(!procs.some((p: any) => isAdminAccIdOrSkpComponent(p)), "cetak-skp must stay excluded");

    // Assign Messenger into Stage 4
    dbOrderRepository.updateOrder(orderNo, {
      currentStep: 4,
      currentStageName: "Proses Samsat",
      samsatStatus: "Sedang Proses Samsat",
      samsatMessengerId: messengerEmpId,
      samsatMessenger: messengerName,
      samsatMessengerNama: messengerName,
    });

    // Strict RBAC check: Messenger sending root `finalPenerbitanTnkb` or `finalOpsenBbnkb` directly MUST still get 403
    const forbiddenRes = await fetch(`${baseUrl}/api/orders/${encodeURIComponent(orderNo)}`, {
      method: "PUT",
      headers: { "Content-Type": "application/json", Authorization: `Bearer ${messengerToken}` },
      body: JSON.stringify({
        finalPenerbitanTnkb: 110_000,
        finalOpsenBbnkb: 550_000,
      }),
    });
    assert.strictEqual(forbiddenRes.status, 403);

    // Verify frontend sanitizers strip all protected final* fields cleanly
    const stripped = stripProtectedRootFinalFields({
      messengerComponentProgress: {},
      finalBbnkb: 1_000_000,
      finalOpsenBbnkb: 550_000,
      finalPkb: 850_000,
      finalOpsenPkb: 75_000,
      finalSwdkllj: 143_000,
      finalPenerbitanStnk: 200_000,
      finalPenerbitanTnkb: 100_000,
    });
    for (const k of [
      "finalBbnkb",
      "finalOpsenBbnkb",
      "finalPkb",
      "finalOpsenPkb",
      "finalSwdkllj",
      "finalPenerbitanStnk",
      "finalPenerbitanTnkb",
    ]) {
      assert.strictEqual((stripped as any)[k], undefined);
    }
    const providerProto: any = ApiOrderProvider.prototype;
    const apiSanitized = providerProto.sanitizeUpdatesForPut({
      messengerComponentProgress: { a: { componentId: "a", name: "OPSEN BBNKB" } },
      finalBbnkb: 1_000_000,
      finalOpsenBbnkb: 550_000,
      finalOpsenPkb: 75_000,
      finalPenerbitanStnk: 200_000,
      finalPenerbitanTnkb: 100_000,
    });
    for (const k of [
      "finalBbnkb",
      "finalOpsenBbnkb",
      "finalOpsenPkb",
      "finalPenerbitanStnk",
      "finalPenerbitanTnkb",
    ]) {
      assert.strictEqual(apiSanitized[k], undefined);
    }

    // Valid Messenger PUT using messengerComponentProgress ONLY -> 200 OK
    const msgUpdateRes = await fetch(`${baseUrl}/api/orders/${encodeURIComponent(orderNo)}`, {
      method: "PUT",
      headers: { "Content-Type": "application/json", Authorization: `Bearer ${messengerToken}` },
      body: JSON.stringify({
        messengerComponentProgress: {
          "general-opsenBbnkb": {
            componentId: "general-opsenBbnkb",
            code: "OBBN-01",
            name: "OPSEN BBNKB",
            category: "Pajak",
            nominal: 550_000,
            masterPrice: 500_000,
            actualOrderPrice: 550_000,
            isActualConfirmed: true,
            status: "IN_PROGRESS",
          },
        },
      }),
    });
    assert.strictEqual(msgUpdateRes.status, 200);
    const updatedOrder = dbOrderRepository.getByOrderNo(orderNo)! as any;
    assert.strictEqual(updatedOrder.generalCostVariables.items.opsenBbnkb.estimatedAmount, 500_000);
    assert.strictEqual(updatedOrder.generalCostVariables.items.opsenBbnkb.actualAmount, 550_000);
    assert.strictEqual(updatedOrder.generalCostVariables.items.opsenBbnkb.actualSource, "messenger");
    assert.strictEqual(updatedOrder.finalOpsenBbnkb, 550_000);
    const revs = dbOrderCostRevisionRepository.getByOrderNo(orderNo);
    assert.ok(revs.some((r) => r.sourceLayer === "MESSENGER" && r.proposedPrice === 550_000));
  });

  await t.test("3 & 4. OPSEN BBNKB tampil pada checklist Messenger meski legacy template.components kosong & terpisah dari SWDKLLJ/OPSEN PKB", () => {
    const legacyTplWithoutOpsenBbnRow: EstimationTemplateConfig = {
      ...tpl,
      components: tpl.components.filter((c) => c.id !== "opsen-bbnkb" && c.variableKey !== "opsenBbnkb"),
    };
    const extracted = extractActiveEstimationTemplateComponents({ jenisKendaraan: "Mobil" }, legacyTplWithoutOpsenBbnRow);
    const opsenBbnExtracted = extracted.filter((c) => /opsen bbnkb/i.test(c.name));
    assert.strictEqual(opsenBbnExtracted.length, 1);
    assert.strictEqual(opsenBbnExtracted[0].id, "general-opsenBbnkb");

    // Disabled general component must NOT leak
    const disabledTpl: EstimationTemplateConfig = {
      ...legacyTplWithoutOpsenBbnRow,
      generalCostComponents: legacyTplWithoutOpsenBbnRow.generalCostComponents!.map((g) =>
        g.variableKey === "opsenBbnkb" ? { ...g, isActive: false } : g
      ),
    };
    const extractedDisabled = extractActiveEstimationTemplateComponents({ jenisKendaraan: "Mobil" }, disabledTpl);
    assert.strictEqual(extractedDisabled.some((c) => /opsen bbnkb/i.test(c.name)), false);

    // Merged checklist on existing order includes OPSEN BBNKB, excludes cetak-skp/ADM-04/ADM-05
    const stored = dbOrderRepository.getByOrderNo(orderNo)!;
    const merged = buildMergedSamsatComponentsForTask(stored);
    assert.strictEqual(merged.filter((c) => /opsen bbnkb/i.test(c.name)).length, 1);
    assert.ok(!merged.some((c) => isAdminAccIdOrSkpComponent(c)));
  });

  await t.test("5 & 6. Cost revision tracker fallback untuk 5 scalar general tanpa itemReconciliations & zero duplicate dengan itemReconciliations", () => {
    dbOrderRepository.updateOrder(orderNo, { currentStep: 5, currentStageName: "Input Biaya" });
    // First Stage 5 call WITHOUT itemReconciliations updating finalOpsenBbnkb & finalPenerbitanStnk
    orderService.verifyOrderCost(
      orderNo,
      {
        finalOpsenBbnkb: 560_000,
        finalPenerbitanStnk: 215_000,
        finalBiayaJasa: 300_000,
        finalBiayaLainnya: 0,
        finalBiayaSamsat: 2_793_000,
        finalTotalBiaya: 3_093_000,
      } as any,
      { userId: "usr-admin", employeeId: "emp-admin", role: "admin", nama: "Admin D-Fix" } as any
    );

    const revsAfterScalar = dbOrderCostRevisionRepository.getByOrderNo(orderNo);
    const stnkScalarRevs = revsAfterScalar.filter(
      (r) => r.sourceLayer === "ADMIN" && r.itemKey.includes("stnk") && r.proposedPrice === 215_000
    );
    const obbnScalarRevs = revsAfterScalar.filter(
      (r) => r.sourceLayer === "ADMIN" && r.itemKey === "opsen-bbnkb" && r.proposedPrice === 560_000
    );
    assert.strictEqual(stnkScalarRevs.length, 1);
    assert.strictEqual(obbnScalarRevs.length, 1);

    // Second Stage 5 call WITH itemReconciliations for finalBbnkb (1_120_000) -> no duplicate revision!
    orderService.verifyOrderCost(
      orderNo,
      {
        finalBbnkb: 1_120_000,
        finalBiayaJasa: 300_000,
        finalBiayaLainnya: 0,
        finalBiayaSamsat: 3_013_000,
        finalTotalBiaya: 3_313_000,
        itemReconciliations: [
          {
            itemKey: "general-bbnkb",
            itemName: "BBNKB",
            itemCategory: "Pajak & SAMSAT",
            samsatBasePrice: 1_000_000,
            serviceFeePrice: 1_000_000,
            previousPrice: 1_000_000,
            proposedPrice: 1_120_000,
          },
        ],
      } as any,
      { userId: "usr-admin", employeeId: "emp-admin", role: "admin", nama: "Admin D-Fix" } as any
    );

    const revsAfterRec = dbOrderCostRevisionRepository.getByOrderNo(orderNo);
    const bbnAdminRevs = revsAfterRec.filter(
      (r) => r.sourceLayer === "ADMIN" && r.proposedPrice === 1_120_000
    );
    assert.strictEqual(bbnAdminRevs.length, 1, "Must not create duplicate revision when itemReconciliations covers item");
  });

  await t.test("7. Precedence Admin/SPV > Messenger > Estimate pada resolveOrderGeneralComponentBreakdown", () => {
    const messengerOnlyOrder = {
      stage5CostVerified: false,
      finalOpsenBbnkb: 550_000, // mirrored by backend when Messenger saved
      generalCostVariables: {
        schemaVersion: 1,
        vehicleType: "R4",
        capturedAt: nowIso,
        items: {
          opsenBbnkb: {
            key: "opsenBbnkb",
            label: "OPSEN BBNKB",
            estimatedAmount: 500_000,
            estimatedSource: "general_rules",
            ruleStatus: "CONFIGURED",
            includesInTotal: true,
            isActive: true,
            nominalSourceMode: "percentage_njkb",
            actualAmount: 550_000,
            actualSource: "messenger",
            isActualConfirmed: true,
          },
        },
      },
      messengerComponentProgress: {
        "general-opsenBbnkb": {
          componentId: "general-opsenBbnkb",
          name: "OPSEN BBNKB",
          nominal: 550_000,
          actualOrderPrice: 550_000,
          isActualConfirmed: true,
          status: "COMPLETED",
        },
      },
    };
    const msgResolved = resolveOrderGeneralComponentBreakdown(messengerOnlyOrder).find((x) => x.key === "opsenBbnkb")!;
    assert.strictEqual(msgResolved.amount, 550_000);
    assert.strictEqual(msgResolved.source, "messenger");

    // Admin direct override or Stage 5 override MUST beat Messenger 550_000
    const adminDirectOrder = {
      ...messengerOnlyOrder,
      finalOpsenBbnkb: 580_000,
    };
    const adminResolved = resolveOrderGeneralComponentBreakdown(adminDirectOrder).find((x) => x.key === "opsenBbnkb")!;
    assert.strictEqual(adminResolved.amount, 580_000);
    assert.strictEqual(adminResolved.source, "admin_stage5");
  });

  await t.test("8 & 9. Stage 5 badge Di luar total + Invoice A5 dark-mode contrast & spacing + Stage 8 consistency", () => {
    const trackingSrc = fs.readFileSync(path.resolve(process.cwd(), "src/app/components/OrderTracking.tsx"), "utf8");
    assert.ok(trackingSrc.includes("Di luar total"), "Stage 5 breakdown rows must surface 'Di luar total' badge");

    const verifiedOrder = dbOrderRepository.getByOrderNo(orderNo)! as any;
    const hyd = hydrateStage56CostFields(verifiedOrder);
    const tnkbHyd = hyd.editableBreakdown.find((i) => i.variableKey === "penerbitanTnkb" || i.itemId === "general-penerbitanTnkb");
    assert.ok(tnkbHyd && tnkbHyd.includesInTotal === false, "Penerbitan TNKB must retain includesInTotal=false in Stage 5");
    const stage5Scalars = resolveStage5ScalarTaxLookup(hyd.editableBreakdown);
    assert.strictEqual(stage5Scalars.finalPenerbitanTnkb, undefined);

    const stage8Total = computeOrderStage8FinalTotal(verifiedOrder);
    const adapterTagihan = calculateOrderTagihan(verifiedOrder);
    assert.strictEqual(stage8Total, adapterTagihan);

    // Invoice A5 HTML renders high-contrast text classes & non-clipped signature blocks + sequential alloc untouched
    const html = renderToStaticMarkup(
      React.createElement(InvoiceA5Dialog, {
        open: true,
        onOpenChange: () => {},
        data: verifiedOrder,
      })
    );
    assert.ok(html.includes("text-slate-900"));
    assert.ok(html.includes("text-amber-950"));
    assert.ok(html.includes("BELUM LUNAS / KURANG BAYAR"));
    assert.ok(html.includes("Bagian Keuangan"));
    assert.ok(html.includes("pb-6"));
    // TNKB has includesInTotal=false so it must NOT inflate Invoice A5 billable lines
    assert.ok(!html.includes("Penerbitan TNKB"));
  });

  await t.test("10 & 11. Full isolated E2E: Create -> Messenger update via API -> Admin Stage 5 -> Stage 8 total", async () => {
    // Re-read verified order after Stage 5 updates (opsenBbnkb=560_000, stnk=215_000, bbnkb=1_120_000, pkb=850_000, opsenPkb=75_000, swdkllj=143_000, cetak-skp=50_000, jasa=300_000)
    // Notice TNKB 100_000 is excluded from total (`includesInTotal = false`).
    const freshOrder = dbOrderRepository.getByOrderNo(orderNo)! as any;
    const expectedTotal =
      1_120_000 + 560_000 + 850_000 + 75_000 + 143_000 + 215_000 + 50_000 + 300_000;
    // Update Stage 5 once with full synchronized breakdown to verify finalStage8 matches canonical sum
    const hyd = hydrateStage56CostFields(freshOrder);
    const updatedBd = hyd.editableBreakdown.map((item) => {
      if (item.variableKey === "bbnkb" || item.itemId === "general-bbnkb") return { ...item, actualCost: 1_120_000, isActualConfirmed: true };
      if (item.variableKey === "opsenBbnkb" || item.itemId === "general-opsenBbnkb") return { ...item, actualCost: 560_000, isActualConfirmed: true };
      if (item.variableKey === "penerbitanStnk" || item.itemId === "general-penerbitanStnk") return { ...item, actualCost: 215_000, isActualConfirmed: true };
      return item;
    });
    const finalRes = orderService.verifyOrderCost(
      orderNo,
      {
        finalBbnkb: 1_120_000,
        finalOpsenBbnkb: 560_000,
        finalPkb: 850_000,
        finalOpsenPkb: 75_000,
        finalSwdkllj: 143_000,
        finalPenerbitanStnk: 215_000,
        finalPenerbitanTnkb: 0,
        finalBiayaJasa: 300_000,
        finalBiayaLainnya: 0,
        finalBiayaSamsat: expectedTotal - 300_000,
        finalTotalBiaya: expectedTotal,
        costBreakdown: updatedBd,
      } as any,
      { userId: "usr-admin", employeeId: "emp-admin", role: "admin", nama: "Admin D-Fix" } as any
    );
    assert.strictEqual(computeOrderStage8FinalTotal(finalRes), expectedTotal);
    assert.strictEqual(calculateOrderTagihan(finalRes), expectedTotal);
  });
});
