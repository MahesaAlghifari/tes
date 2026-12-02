import test, { before, after } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import http from "node:http";
import { createApp } from "../server/src/app";
import { db } from "../server/src/database/db";
import { orderService } from "../server/src/services/orderService";
import { messengerService } from "../server/src/services/messengerService";
import { dbOrderRepository } from "../server/src/repositories/dbOrderRepository";
import { dbFinanceRepository } from "../server/src/repositories/dbFinanceRepository";
import { dbEstimationRepository } from "../server/src/repositories/dbEstimationRepository";
import { pricingStore } from "../src/app/data/pricingStore";
import { pricingRepository } from "../src/data/repositories/pricingRepository";
import { ApiPricingProvider } from "../src/data/api/apiPricingProvider";
import {
  DEFAULT_R2_5YEAR_TEMPLATE,
  DEFAULT_R4_5YEAR_TEMPLATE,
  DEFAULT_R4_ANNUAL_TEMPLATE,
} from "../src/domain/estimation/defaultTemplates";
import type { EstimationTemplateConfig } from "../src/domain/estimation/types";
import {
  GENERAL_COST_VARIABLE_KEYS,
  applyManualGeneralCostEdit,
  buildOrderGeneralCostIntegration,
  confirmGeneralCostVariableActual,
  createInitialGeneralCostFormState,
  resolveGeneralCostRulesForVehicle,
  syncGeneralCostFormState,
} from "../src/domain/order/generalCostVariables";
import { hydrateStage56CostFields } from "../src/domain/order/stageCostProjection";
import { resolveCanonicalSamsatCogs } from "../src/domain/finance/samsatCogs";

const BUAT_ORDER_PATH = path.resolve(process.cwd(), "src/app/components/BuatOrder.tsx");

function cloneTpl(tpl: EstimationTemplateConfig): EstimationTemplateConfig {
  return JSON.parse(JSON.stringify(tpl));
}

function buildFullSevenRuleTemplate(vehicle: "Mobil" | "Motor"): EstimationTemplateConfig {
  const base = cloneTpl(vehicle === "Mobil" ? DEFAULT_R4_5YEAR_TEMPLATE : DEFAULT_R2_5YEAR_TEMPLATE);
  base.opsenPkbNominal = vehicle === "Mobil" ? 310000 : 85000;
  base.components = [
    ...base.components.filter(
      (c) => c.id !== "bbn" && c.id !== "opsen-bbnkb" && c.id !== "pajak-baru" && c.id !== "opsen-pkb"
    ),
    {
      id: "pajak-baru",
      code: "PKB-02",
      name: "Pajak Baru",
      category: "PKB",
      valueType: "manual",
      defaultValue: vehicle === "Mobil" ? 2400000 : 320000,
      isActive: true,
      displayOrder: 2,
      includesInTotal: true,
    },
    {
      id: "opsen-pkb",
      code: "OPKB-01",
      name: "OPSEN PKB",
      category: "PKB",
      valueType: "formula",
      ruleId: "OPSEN_PKB",
      defaultValue: base.opsenPkbNominal,
      isActive: true,
      displayOrder: 3,
      includesInTotal: true,
    },
    {
      id: "bbn",
      code: "BBN-01",
      name: "BBNKB",
      category: "BBN",
      valueType: "manual",
      defaultValue: vehicle === "Mobil" ? 1500000 : 450000,
      isActive: true,
      displayOrder: 4,
      includesInTotal: true,
    },
    {
      id: "opsen-bbnkb",
      code: "OBBN-01",
      name: "OPSEN BBNKB",
      category: "BBN",
      valueType: "manual",
      defaultValue: vehicle === "Mobil" ? 990000 : 297000,
      isActive: true,
      displayOrder: 5,
      includesInTotal: true,
    },
  ];
  return base;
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
  process.env.AUTH_TOKEN = authToken;

  pricingRepository.setProvider(new ApiPricingProvider(`${baseUrl}/api`));
  await pricingStore.initFromApi();
});

after(() => {
  delete process.env.AUTH_TOKEN;
  pricingRepository.setProvider(new ApiPricingProvider());
  server?.close();
});

test("BuatOrder General Cost Variables Integration — all 12 required behaviors (Isolated DB)", async (t) => {
  await t.test("UI Contract: BuatOrder renders all 7 minimal inputs without technical badges and with Rupiah formatting", () => {
    const src = fs.readFileSync(BUAT_ORDER_PATH, "utf8");
    assert.match(src, /id="section-general-cost-variables"/);
    assert.match(src, /id=\{`input-general-cost-\$\{varKey\}`\}/);
    assert.match(src, /data-rule-status=\{field\.ruleStatus\}/);
    assert.match(src, /id="btn-reset-general-cost-variables"/);
    assert.match(src, /formatNominalThousands\(field\.rawValue\)/);
    assert.match(src, /generalCostVariables: genApplied/);
    assert.match(src, /id="step2-general-cost-adjustments"/);
  });

  await t.test("1 & 2 & 3. R2 loads Motor rules, R4 loads Mobil rules, and all 7 components populate", () => {
    const r2Tpl = buildFullSevenRuleTemplate("Motor");
    const r4Tpl = buildFullSevenRuleTemplate("Mobil");

    const r2Rules = resolveGeneralCostRulesForVehicle({
      vehicleType: "Motor",
      template: r2Tpl,
    });
    const r4Rules = resolveGeneralCostRulesForVehicle({
      vehicleType: "R4",
      template: r4Tpl,
    });

    for (const k of GENERAL_COST_VARIABLE_KEYS) {
      assert.strictEqual(r2Rules[k].vehicleType, "R2");
      assert.strictEqual(r4Rules[k].vehicleType, "R4");
      assert.strictEqual(r2Rules[k].status, "CONFIGURED");
      assert.strictEqual(r4Rules[k].status, "CONFIGURED");
    }

    assert.strictEqual(r2Rules.bbnkb.configuredAmount, 450000);
    assert.strictEqual(r2Rules.opsenBbnkb.configuredAmount, 297000);
    assert.strictEqual(r2Rules.pkb.configuredAmount, 320000);
    assert.strictEqual(r2Rules.opsenPkb.configuredAmount, 85000);
    assert.strictEqual(r2Rules.swdkllj.configuredAmount, 35000);
    assert.strictEqual(r2Rules.penerbitanStnk.configuredAmount, 100000);
    assert.strictEqual(r2Rules.penerbitanTnkb.configuredAmount, 60000);

    assert.strictEqual(r4Rules.bbnkb.configuredAmount, 1500000);
    assert.strictEqual(r4Rules.opsenBbnkb.configuredAmount, 990000);
    assert.strictEqual(r4Rules.pkb.configuredAmount, 2400000);
    assert.strictEqual(r4Rules.opsenPkb.configuredAmount, 310000);
    assert.strictEqual(r4Rules.swdkllj.configuredAmount, 143000);
    assert.strictEqual(r4Rules.penerbitanStnk.configuredAmount, 200000);
    assert.strictEqual(r4Rules.penerbitanTnkb.configuredAmount, 100000);
  });

  await t.test("4. Unconfigured components are strictly distinguished from valid Rp 0 (ZERO_EXPLICIT)", () => {
    const partialTpl = cloneTpl(DEFAULT_R4_ANNUAL_TEMPLATE);
    // Tahunan template has admin-stnk=0 (ZERO_EXPLICIT), swdklljPokok=143000 (CONFIGURED),
    // while opsenBbnkb, bbnkb, opsenPkb (unset), and blank PKB are UNCONFIGURED
    const rules = resolveGeneralCostRulesForVehicle({
      vehicleType: "Mobil",
      template: partialTpl,
      hasExplicitPkbInput: false,
      calculatedPkbAmount: null,
    });

    assert.strictEqual(rules.bbnkb.status, "UNCONFIGURED");
    assert.strictEqual(rules.bbnkb.configuredAmount, null);
    assert.strictEqual(rules.opsenBbnkb.status, "UNCONFIGURED");
    assert.strictEqual(rules.opsenBbnkb.configuredAmount, null);
    assert.strictEqual(rules.opsenPkb.status, "UNCONFIGURED");
    assert.strictEqual(rules.opsenPkb.configuredAmount, null);
    assert.strictEqual(rules.pkb.status, "UNCONFIGURED");
    assert.strictEqual(rules.pkb.configuredAmount, null);

    // Valid explicit Rp 0 for Tahunan STNK/TNKB
    assert.strictEqual(rules.penerbitanStnk.status, "ZERO_EXPLICIT");
    assert.strictEqual(rules.penerbitanStnk.configuredAmount, 0);
    assert.strictEqual(rules.swdkllj.status, "CONFIGURED");
    assert.strictEqual(rules.swdkllj.configuredAmount, 143000);

    const fields = createInitialGeneralCostFormState(rules);
    assert.strictEqual(fields.bbnkb.rawValue, "");
    assert.strictEqual(fields.opsenBbnkb.rawValue, "");
    assert.strictEqual(fields.penerbitanStnk.rawValue, "0");
  });

  await t.test("5 & 6 & 7. Manual edits persist across rerenders, vehicle change reloads config, and sources track general_rules vs manual", () => {
    const r4Rules = resolveGeneralCostRulesForVehicle({
      vehicleType: "Mobil",
      template: buildFullSevenRuleTemplate("Mobil"),
    });
    const r2Rules = resolveGeneralCostRulesForVehicle({
      vehicleType: "Motor",
      template: buildFullSevenRuleTemplate("Motor"),
    });

    let formFields = createInitialGeneralCostFormState(r4Rules);
    formFields = applyManualGeneralCostEdit(formFields, "bbnkb", "1750000");

    // Simulate component rerender / template rule sync on same vehicle & service
    formFields = syncGeneralCostFormState({
      prevFields: formFields,
      rules: r4Rules,
      preserveManualOverrides: true,
    });
    assert.strictEqual(formFields.bbnkb.effectiveAmount, 1750000);
    assert.strictEqual(formFields.bbnkb.source, "manual");
    assert.strictEqual(formFields.swdkllj.effectiveAmount, 143000);
    assert.strictEqual(formFields.swdkllj.source, "general_rules");

    // Simulate changing vehicle from Mobil (R4) -> Motor (R2)
    formFields = syncGeneralCostFormState({
      prevFields: formFields,
      rules: r2Rules,
      preserveManualOverrides: false,
    });
    assert.strictEqual(formFields.bbnkb.effectiveAmount, 450000);
    assert.strictEqual(formFields.bbnkb.source, "general_rules");
    assert.strictEqual(formFields.swdkllj.effectiveAmount, 35000);
    assert.strictEqual(formFields.penerbitanStnk.effectiveAmount, 100000);
    assert.strictEqual(formFields.penerbitanTnkb.effectiveAmount, 60000);
  });

  await t.test("8, 9, 10, 11, 12. Persists snapshot on POST /api/orders, resists General Rules updates, avoids double counting, preserves estimates on actual confirmation, and syncs Messenger & Finance", async () => {
    const templateR4 = buildFullSevenRuleTemplate("Mobil");
    templateR4.updatedAt = "2026-11-28T09:00:00.000Z";
    dbEstimationRepository.saveTemplate(templateR4);

    const rules = resolveGeneralCostRulesForVehicle({
      vehicleType: "Mobil",
      template: templateR4,
    });
    let fields = createInitialGeneralCostFormState(rules);
    // Officer manually overrides OPSEN BBNKB, leaves remaining 6 on general_rules
    fields = applyManualGeneralCostEdit(fields, "opsenBbnkb", "1100000");

    // Base breakdown already contains some items (`penerbitan-stnk` as `admin-stnk`, `opsen-pkb`, `pkb`)
    const baseBreakdown = [
      {
        itemId: "pajak-baru",
        code: "PKB-02",
        name: "Pajak Baru",
        amount: 2400000,
        category: "Pajak" as const,
        source: "Kendaraan" as const,
      },
      {
        itemId: "opsen-pkb",
        code: "OPKB-01",
        name: "OPSEN PKB",
        amount: 310000,
        category: "Pajak" as const,
        source: "Kendaraan" as const,
      },
      {
        itemId: "swdkllj-pajak-baru",
        code: "SWD-02",
        name: "SWDKLLJ Pajak Baru",
        amount: 143000,
        category: "Pajak" as const,
        source: "Kendaraan" as const,
      },
      {
        itemId: "admin-stnk",
        code: "ADM-01",
        name: "Admin STNK",
        amount: 200000,
        category: "Samsat" as const,
        source: "Kendaraan" as const,
      },
      {
        itemId: "admin-tnkb",
        code: "ADM-02",
        name: "Admin TNKB",
        amount: 100000,
        category: "Samsat" as const,
        source: "Kendaraan" as const,
      },
      {
        itemId: "bbn",
        code: "BBN-01",
        name: "BBNKB",
        amount: 1500000,
        category: "Samsat" as const,
        source: "Kendaraan" as const,
      },
      {
        itemId: "jasa",
        code: "FEE-01",
        name: "Biaya Jasa",
        amount: 500000,
        category: "Jasa" as const,
        source: "BiayaLayanan" as const,
      },
    ];

    const baseSamsat = 2400000 + 310000 + 143000 + 200000 + 100000 + 1500000; // 4,653,000
    const baseJasa = 500000;
    const integration = buildOrderGeneralCostIntegration({
      vehicleType: "Mobil",
      template: templateR4,
      formFields: fields,
      rules,
      baseBreakdown,
      capturedAt: "2026-11-28T10:00:00.000Z",
    });

    // Only OPSEN BBNKB (1,100,000) wasn't in baseBreakdown -> delta MUST equal +1,100,000 (zero double counting)
    assert.strictEqual(integration.samsatDelta, 1100000);
    const totalSamsat = baseSamsat + integration.samsatDelta; // 5,753,000
    const totalEstimasi = totalSamsat + baseJasa; // 6,253,000

    const snapshotPayload = {
      serviceId: "svc-perp-5th",
      serviceName: "Perpanjangan 5 Tahun",
      samsatId: "samsat-jakarta-timur",
      samsatName: "Jakarta Timur",
      metodeLayanan: "Datang Langsung" as const,
      biayaJasa: baseJasa,
      biayaSamsat: totalSamsat,
      biayaAntarJemput: 0,
      bbnkb: integration.snapshotValues.bbnkb,
      opsenBbnkb: integration.snapshotValues.opsenBbnkb,
      pkb: integration.snapshotValues.pkb,
      opsenPkb: integration.snapshotValues.opsenPkb,
      swdkllj: integration.snapshotValues.swdkllj,
      penerbitanStnk: integration.snapshotValues.penerbitanStnk,
      penerbitanTnkb: integration.snapshotValues.penerbitanTnkb,
      dendaSwdkllj: 0,
      totalEstimasi,
      breakdown: integration.breakdown,
      generalCostVariables: integration.snapshot,
      createdAt: "2026-11-28T10:00:00.000Z",
    };

    const createRes = await fetch(`${baseUrl}/api/orders`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${authToken}`,
      },
      body: JSON.stringify({
        customer: "PT Uji Variabel General",
        namaPemilik: "PT Uji Variabel General",
        nomorHP: "081234567890",
        layanan: "Perpanjangan 5 Tahun",
        serviceId: "svc-perp-5th",
        metodeLayanan: "Datang Langsung",
        jenisKendaraan: "Mobil",
        tahunKendaraan: "2024",
        nopol: "B 7777 GEN",
        wilayahSamsatAsal: "Jakarta Timur",
        samsatAsalId: "samsat-jakarta-timur",
        nominalPkbTerakhir: 2400000,
        nominalSwdkllj: 310000,
        biayaJasa: baseJasa,
        biayaSamsat: totalSamsat,
        biayaAntarJemput: 0,
        pkb: integration.snapshotValues.pkb,
        swdkllj: integration.snapshotValues.swdkllj,
        dendaSwdkllj: 0,
        totalEstimasi,
        costBreakdown: integration.breakdown,
        costSnapshot: snapshotPayload,
        generalCostVariables: integration.snapshot,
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

    // 8. Verify snapshot saved in orders.data_json.costSnapshot.generalCostVariables
    const rawRow = db
      .prepare("SELECT total_biaya, data_json FROM orders WHERE order_no = ?")
      .get(orderNo) as { total_biaya: number; data_json: string };
    assert.strictEqual(rawRow.total_biaya, totalEstimasi);
    const parsedJson = JSON.parse(rawRow.data_json);
    const savedVars = parsedJson.costSnapshot.generalCostVariables;
    assert.strictEqual(savedVars.vehicleType, "R4");
    assert.strictEqual(savedVars.capturedAt, "2026-11-28T10:00:00.000Z");
    assert.strictEqual(savedVars.sourceRuleTemplateId, templateR4.id);
    assert.strictEqual(savedVars.ruleUpdatedAt, "2026-11-28T09:00:00.000Z");
    assert.strictEqual(savedVars.items.opsenBbnkb.estimatedAmount, 1100000);
    assert.strictEqual(savedVars.items.opsenBbnkb.estimatedSource, "manual");
    assert.strictEqual(savedVars.items.opsenBbnkb.actualAmount, null);
    assert.strictEqual(savedVars.items.opsenBbnkb.isActualConfirmed, false);
    assert.strictEqual(savedVars.items.penerbitanStnk.estimatedAmount, 200000);
    assert.strictEqual(savedVars.items.penerbitanStnk.estimatedSource, "general_rules");
    assert.strictEqual(savedVars.items.penerbitanStnk.isActualConfirmed, false);

    // Zero is NOT auto-confirmed even if explicitly set on zero estimate
    const zeroCheckOrder = confirmGeneralCostVariableActual(savedVars, {
      key: "penerbitanTnkb",
      actualAmount: 115000,
      actualSource: "messenger",
      confirmedBy: "Adrian Adhari",
    });
    assert.strictEqual(zeroCheckOrder.items.penerbitanTnkb.estimatedAmount, 100000);
    assert.strictEqual(zeroCheckOrder.items.penerbitanTnkb.actualAmount, 115000);
    assert.strictEqual(zeroCheckOrder.items.penerbitanTnkb.isActualConfirmed, true);

    // 9. Update General Estimation Rules after order creation -> historical snapshot must NOT change
    const updatedTpl = cloneTpl(templateR4);
    updatedTpl.adminStnk = 999000;
    updatedTpl.swdklljPokok = 999000;
    updatedTpl.updatedAt = "2026-11-28T12:00:00.000Z";
    const ruleUpdateRes = await fetch(`${baseUrl}/api/estimation/templates/${updatedTpl.id}`, {
      method: "PUT",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${authToken}`,
      },
      body: JSON.stringify(updatedTpl),
    });
    assert.strictEqual(ruleUpdateRes.status, 200);

    const savedOrderAfterRuleEdit = dbOrderRepository.getByOrderNo(orderNo)!;
    assert.strictEqual(savedOrderAfterRuleEdit.costSnapshot?.penerbitanStnk, 200000);
    assert.strictEqual(
      savedOrderAfterRuleEdit.costSnapshot?.generalCostVariables?.items.penerbitanStnk.estimatedAmount,
      200000
    );
    assert.strictEqual(
      savedOrderAfterRuleEdit.costSnapshot?.generalCostVariables?.items.swdkllj.estimatedAmount,
      143000
    );

    // 10, 11 & 12. Messenger updates Stage 4 -> Stage 5 reconciliation -> Finance parity without double counting
    const messengerProgress = {
      "admin-stnk": {
        componentId: "admin-stnk",
        name: "Admin STNK",
        nominal: 200000,
        masterPrice: 200000,
        actualOrderPrice: 220000,
        isActualConfirmed: true,
        status: "COMPLETED" as const,
      },
    };
    const hydrated = hydrateStage56CostFields({
      ...savedOrderAfterRuleEdit,
      messengerComponentProgress: messengerProgress,
    });
    // Must replace existing STNK row (+20,000 net), zero customCostItems double counting
    assert.strictEqual(hydrated.customCostItems.length, 0);
    assert.strictEqual(hydrated.projectedTotal, totalEstimasi + 20000);

    // Stage 5 verifyOrderCost updates actuals while leaving costSnapshot.generalCostVariables immutable
    const verifiedOrder = orderService.verifyOrderCost(
      orderNo,
      {
        finalBiayaSamsat: totalSamsat + 20000,
        finalBiayaJasa: baseJasa,
        finalBiayaAntarJemput: 0,
        finalBiayaLainnya: 0,
        finalPkb: 2450000,
        finalSwdkllj: 143000,
        finalTotalBiaya: totalEstimasi + 20000,
        messengerComponentProgress: messengerProgress,
      },
      { userId: "usr-1", role: "administrator", nama: "Mahesa Alghifari" }
    );

    // Snapshot estimated values stay frozen
    assert.strictEqual(
      verifiedOrder.costSnapshot?.generalCostVariables?.items.pkb.estimatedAmount,
      2400000
    );
    assert.strictEqual(
      verifiedOrder.costSnapshot?.generalCostVariables?.items.pkb.actualAmount,
      null
    );
    // Top-level operational actual state records confirmed Stage 4/5 actuals cleanly
    assert.strictEqual(verifiedOrder.generalCostVariables?.items.pkb.estimatedAmount, 2400000);
    assert.strictEqual(verifiedOrder.generalCostVariables?.items.pkb.actualAmount, 2450000);
    assert.strictEqual(verifiedOrder.generalCostVariables?.items.pkb.isActualConfirmed, true);
    assert.strictEqual(
      verifiedOrder.generalCostVariables?.items.penerbitanStnk.actualAmount,
      220000
    );
    assert.strictEqual(
      verifiedOrder.generalCostVariables?.items.penerbitanStnk.isActualConfirmed,
      true
    );

    // Finance invoice matches verified total & Samsat COGS cleanly
    const inv = dbFinanceRepository.getInvoiceByOrderNo(orderNo)!;
    assert.strictEqual(inv.totalTagihan, totalEstimasi + 20000);
    assert.strictEqual(inv.biayaSamsat, totalSamsat + 20000);
    assert.strictEqual(inv.biayaJasa, baseJasa);

    const cogsCheck = resolveCanonicalSamsatCogs({
      biayaSamsat: inv.biayaSamsat,
      biayaJasa: inv.biayaJasa,
      costSnapshot: verifiedOrder.costSnapshot,
      isCostVerified: true,
    });
    assert.strictEqual(cogsCheck.biayaSamsat, totalSamsat + 20000);
    assert.strictEqual(cogsCheck.costClassification, "DEFINITIVE");

    // Messenger scoped order lookup works cleanly without breaking sanitization
    const messengerTasks = messengerService.getMyTasks({
      userId: "usr-2",
      role: "messenger",
      employeeId: "EMP-0002",
      nama: "Adrian Adhari",
    } as any);
    assert.ok(messengerTasks && typeof messengerTasks === "object");
  });
});
