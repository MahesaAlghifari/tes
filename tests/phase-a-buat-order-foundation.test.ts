import test, { before, after } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import http from "node:http";
import { createApp } from "../server/src/app";
import { dbFinanceRepository } from "../server/src/repositories/dbFinanceRepository";
import {
  DEFAULT_R2_ANNUAL_TEMPLATE,
  DEFAULT_R4_ANNUAL_TEMPLATE,
  DEFAULT_R4_BBN_TEMPLATE,
} from "../src/domain/estimation/defaultTemplates";
import { calculateEstimation } from "../src/domain/estimation/estimationEngine";
import type { EstimationTemplateConfig } from "../src/domain/estimation/types";
import {
  buildOrderGeneralCostIntegration,
  createGeneralCostPersistenceState,
  createInitialGeneralCostFormState,
  editGeneralCostPersistenceField,
  extractEnginePkbAndOpsenFromEstimation,
  resetAllGeneralCostPersistenceState,
  resetSingleGeneralCostPersistenceField,
  resolveGeneralCostRulesForVehicle,
  resolveOrderPkbCalculationBasis,
  syncGeneralCostPersistenceState,
} from "../src/domain/order/generalCostVariables";

const BUAT_ORDER_PATH = path.resolve(process.cwd(), "src/app/components/BuatOrder.tsx");

function cloneTpl(tpl: EstimationTemplateConfig): EstimationTemplateConfig {
  return JSON.parse(JSON.stringify(tpl));
}

function buildTplWithRules(
  vehicleType: "Motor" | "Mobil",
  serviceType: "Tahunan" | "BBN",
  opsenNominal: number
): EstimationTemplateConfig {
  const base = cloneTpl(
    serviceType === "BBN"
      ? DEFAULT_R4_BBN_TEMPLATE
      : vehicleType === "Motor"
        ? DEFAULT_R2_ANNUAL_TEMPLATE
        : DEFAULT_R4_ANNUAL_TEMPLATE
  );
  base.vehicleType = vehicleType;
  base.serviceType = serviceType;
  base.opsenPkbNominal = opsenNominal;
  base.swdklljPokok = vehicleType === "Motor" ? 35000 : 143000;
  base.adminStnk = serviceType === "Tahunan" ? 0 : vehicleType === "Motor" ? 100000 : 200000;
  base.adminTnkb = serviceType === "Tahunan" ? 0 : vehicleType === "Motor" ? 60000 : 100000;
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
});

after(() => {
  server?.close();
});

test("PHASE A: Buat Order Foundation, Hidden Param Removal & Semantics (Isolated DB)", async (t) => {
  await t.test("A1. BuatOrder has zero exclusive hidden special-param UI/state/handlers and keeps Explanation/Mutasi synced", () => {
    const src = fs.readFileSync(BUAT_ORDER_PATH, "utf8");

    // Must not contain hidden JSX block or any of the 16 exclusive states or dead Step 3
    assert.doesNotMatch(src, /\{false\s*&&\s*\(/);
    assert.doesNotMatch(src, /\b(?:r4|r2|ext)(?:ProgramSamsat|KondisiBerkas|WilayahAccId|ShowIncidentals|ManualValues)\b/);
    assert.doesNotMatch(src, /\bextFreeBbn\b/);
    assert.doesNotMatch(src, /\bhandleNextStep2\b/);
    assert.doesNotMatch(src, /useState<\s*1\s*\|\s*2\s*\|\s*3\s*>/);
    assert.doesNotMatch(src, /Program Samsat:/);
    assert.doesNotMatch(src, /BBN:\s*\$\{/);

    // CalculationExplanationModal must receive synced template & not pass hidden special props
    assert.match(src, /template=\{cost\.r4Template \|\| cost\.r2Template \|\| cost\.extTemplate \|\| syncedGeneralTemplate\}/);
    assert.doesNotMatch(src, /<CalculationExplanationModal[\s\S]*programSamsat=/);

    // Custom Mutasi services must use requiresSamsatTujuan in validation, overview, and payload
    assert.match(src, /if \(requiresSamsatTujuan && !formData\.wilayahSamsatTujuan\)/);
    assert.match(src, /wilayahSamsatTujuan:\s*requiresSamsatTujuan\s*\?/);
  });

  await t.test('A2. Distinct & consistent semantics for "" (blank), "0" (ZERO_EXPLICIT), and null (UNCONFIGURED) across input, snapshot, breakdown, and total', () => {
    const r4Tpl = buildTplWithRules("Mobil", "Tahunan", 120000);
    const rules = resolveGeneralCostRulesForVehicle({
      vehicleType: "Mobil",
      template: r4Tpl,
      hasExplicitPkbInput: true,
      calculatedPkbAmount: 2000000,
    });

    const est = calculateEstimation(
      {
        pkbDasar: 1000000,
        tanggalJatuhTempo: "2027-01-01",
        tanggalEstimasi: "2026-11-28",
        programSamsat: "NORMAL",
        kondisiBerkas: "LENGKAP",
        manualValues: {},
      },
      r4Tpl
    );
    const baseBreakdown: any[] = est.items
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

    // 1) Initial state: opsenBbnkb is UNCONFIGURED (null -> rawValue "", unconfiguredLabels, absent from breakdown, 0 total)
    const initFields = createInitialGeneralCostFormState(rules);
    assert.strictEqual(initFields.opsenBbnkb.rawValue, "");
    assert.strictEqual(initFields.opsenBbnkb.ruleStatus, "UNCONFIGURED");
    assert.strictEqual(initFields.opsenBbnkb.configuredAmount, null);

    const initInt = buildOrderGeneralCostIntegration({
      vehicleType: "Mobil",
      template: r4Tpl,
      formFields: initFields,
      rules,
      baseBreakdown,
    });
    assert.strictEqual(initInt.snapshot.items.opsenBbnkb.ruleStatus, "UNCONFIGURED");
    assert.strictEqual(initInt.snapshot.items.opsenBbnkb.estimatedAmount, 0);
    assert.ok(initInt.unconfiguredLabels.includes("OPSEN BBNKB"));
    assert.strictEqual(initInt.breakdown.some((b) => b.itemId === "opsen-bbnkb"), false);

    // 2) Clearing SWDKLLJ (CONFIGURED 143.000) to "" (blank): input stays "", snapshot/breakdown/total stay consistent at 143.000 (general_rules), NOT phantom 0 in snapshot
    let state = createGeneralCostPersistenceState({
      vehicleType: "Mobil",
      serviceKey: "svc-perp-1th",
      rules,
    });
    state = editGeneralCostPersistenceField(state, "swdkllj", "");
    assert.strictEqual(state.fields.swdkllj.rawValue, "");
    assert.strictEqual(state.fields.swdkllj.source, "general_rules");
    assert.strictEqual(state.fields.swdkllj.effectiveAmount, 143000);

    const blankInt = buildOrderGeneralCostIntegration({
      vehicleType: "Mobil",
      template: r4Tpl,
      formFields: state.fields,
      rules,
      baseBreakdown,
    });
    assert.strictEqual(blankInt.snapshotValues.swdkllj, 143000);
    assert.strictEqual(blankInt.snapshot.items.swdkllj.estimatedSource, "general_rules");
    assert.strictEqual(blankInt.snapshot.items.swdkllj.ruleStatus, "CONFIGURED");
    assert.strictEqual(blankInt.samsatDelta, 0);
    const swdSumBlank = blankInt.breakdown
      .filter((b) => b.variableKey === "swdkllj")
      .reduce((sum, b) => sum + b.amount, 0);
    assert.strictEqual(swdSumBlank, 143000);

    // 3) Explicit "0" on SWDKLLJ: input "0", snapshot 0 (ZERO_EXPLICIT / manual), breakdown 0, samsatDelta = -143.000
    state = editGeneralCostPersistenceField(state, "swdkllj", "0");
    assert.strictEqual(state.fields.swdkllj.rawValue, "0");
    assert.strictEqual(state.fields.swdkllj.source, "manual");
    assert.strictEqual(state.fields.swdkllj.effectiveAmount, 0);

    const zeroInt = buildOrderGeneralCostIntegration({
      vehicleType: "Mobil",
      template: r4Tpl,
      formFields: state.fields,
      rules,
      baseBreakdown,
    });
    assert.strictEqual(zeroInt.snapshotValues.swdkllj, 0);
    assert.strictEqual(zeroInt.snapshot.items.swdkllj.estimatedSource, "manual");
    assert.strictEqual(zeroInt.snapshot.items.swdkllj.ruleStatus, "ZERO_EXPLICIT");
    assert.strictEqual(zeroInt.samsatDelta, -143000);
    const swdLineZero = zeroInt.breakdown.find((b) => b.variableKey === "swdkllj");
    assert.strictEqual(swdLineZero?.amount, 0);
    assert.strictEqual(swdLineZero?.status, "ZERO_EXPLICIT");

    // 4) Clearing PKB on a template with a configured PKB baseline falls back cleanly instead of forcing 0
    const tplWithPkb = buildTplWithRules("Mobil", "Tahunan", 120000);
    tplWithPkb.components.push({
      id: "pkb-tpl-default",
      code: "PKB-01",
      name: "PKB",
      category: "PKB",
      valueType: "manual",
      defaultValue: 750000,
      isActive: true,
      displayOrder: 1,
      includesInTotal: true,
    });
    const pkbClearedState = editGeneralCostPersistenceField(
      createGeneralCostPersistenceState({
        vehicleType: "Mobil",
        serviceKey: "svc-perp-1th",
        rules: resolveGeneralCostRulesForVehicle({ vehicleType: "Mobil", template: tplWithPkb }),
      }),
      "pkb",
      ""
    );
    const basisAfterClear = resolveOrderPkbCalculationBasis({
      fields: pkbClearedState.fields,
      template: tplWithPkb,
    });
    assert.strictEqual(basisAfterClear.pkbDasar, 750000);
    assert.strictEqual(basisAfterClear.hasExplicitPkbBasis, true);
  });

  await t.test("A3. Vehicle & service change isolates manual overrides strictly to active context and restores when returning", () => {
    const r2Rules = resolveGeneralCostRulesForVehicle({
      vehicleType: "Motor",
      template: buildTplWithRules("Motor", "Tahunan", 50000),
      hasExplicitPkbInput: false,
      calculatedPkbAmount: null,
    });
    const r4Rules = resolveGeneralCostRulesForVehicle({
      vehicleType: "Mobil",
      template: buildTplWithRules("Mobil", "Tahunan", 120000),
      hasExplicitPkbInput: false,
      calculatedPkbAmount: null,
    });
    const r4BbnRules = resolveGeneralCostRulesForVehicle({
      vehicleType: "Mobil",
      template: buildTplWithRules("Mobil", "BBN", 300000),
      hasExplicitPkbInput: false,
      calculatedPkbAmount: null,
    });

    // Enter overrides on Motor + Perpanjangan 1 Tahun
    let state = createGeneralCostPersistenceState({
      vehicleType: "Motor",
      serviceKey: "Perpanjangan 1 Tahun",
      rules: r2Rules,
    });
    state = editGeneralCostPersistenceField(state, "pkb", "51000");
    state = editGeneralCostPersistenceField(state, "opsenPkb", "88000");
    state = editGeneralCostPersistenceField(state, "bbnkb", "500000");

    // Switch Motor -> Mobil (same service): MUST NOT leak Motor's overrides onto Mobil!
    state = syncGeneralCostPersistenceState({
      prevState: state,
      vehicleType: "Mobil",
      serviceKey: "Perpanjangan 1 Tahun",
      rules: r4Rules,
    });
    assert.strictEqual(state.fields.pkb.rawValue, "");
    assert.strictEqual(state.fields.pkb.isManualOverride, false);
    assert.strictEqual(state.fields.opsenPkb.effectiveAmount, 120000);
    assert.strictEqual(state.fields.opsenPkb.isManualOverride, false);
    assert.strictEqual(state.fields.swdkllj.effectiveAmount, 143000);
    assert.strictEqual(state.fields.bbnkb.ruleStatus, "UNCONFIGURED");

    // Edit Mobil + Perpanjangan 1 Tahun independently
    state = editGeneralCostPersistenceField(state, "pkb", "2400000");

    // Switch service Perpanjangan 1 Tahun -> Balik Nama (Mobil): MUST NOT leak 2.400.000 from Tahunan!
    state = syncGeneralCostPersistenceState({
      prevState: state,
      vehicleType: "Mobil",
      serviceKey: "Balik Nama",
      rules: r4BbnRules,
    });
    assert.strictEqual(state.fields.pkb.rawValue, "");
    assert.strictEqual(state.fields.pkb.isManualOverride, false);
    assert.strictEqual(state.fields.opsenPkb.effectiveAmount, 300000);
    assert.strictEqual(state.fields.penerbitanStnk.effectiveAmount, 200000);

    // Edit BBN on Mobil + Balik Nama, then reset single field on BBN ONLY -> Motor + Tahunan & Mobil + Tahunan remain untouched!
    state = editGeneralCostPersistenceField(state, "bbnkb", "1850000");
    state = resetSingleGeneralCostPersistenceField(state, "bbnkb", r4BbnRules);
    assert.strictEqual(state.fields.bbnkb.isManualOverride, false);

    // Return to Motor + Perpanjangan 1 Tahun -> Motor's overrides (51k PKB, 88k OPSEN, 500k BBNKB) restore intact!
    state = syncGeneralCostPersistenceState({
      prevState: state,
      vehicleType: "Motor",
      serviceKey: "Perpanjangan 1 Tahun",
      rules: r2Rules,
    });
    assert.strictEqual(state.fields.pkb.effectiveAmount, 51000);
    assert.strictEqual(state.fields.opsenPkb.effectiveAmount, 88000);
    assert.strictEqual(state.fields.bbnkb.effectiveAmount, 500000);

    // Return to Mobil + Perpanjangan 1 Tahun -> 2.400.000 restores, reset all restores rules
    state = syncGeneralCostPersistenceState({
      prevState: state,
      vehicleType: "Mobil",
      serviceKey: "Perpanjangan 1 Tahun",
      rules: r4Rules,
    });
    assert.strictEqual(state.fields.pkb.effectiveAmount, 2400000);
    state = resetAllGeneralCostPersistenceState({
      vehicleType: "Mobil",
      serviceKey: "Perpanjangan 1 Tahun",
      rules: r4Rules,
    });
    assert.strictEqual(state.fields.pkb.rawValue, "");
    assert.strictEqual(state.fields.opsenPkb.effectiveAmount, 120000);
  });

  await t.test("A4. Standard R2/R4 estimation works cleanly & newly created order remains isCostVerified = true / Finance VERIFIED", async () => {
    const r2Est = calculateEstimation(
      {
        pkbDasar: 200000,
        tanggalJatuhTempo: "2026-12-31",
        tanggalEstimasi: "2026-11-28",
        programSamsat: "NORMAL",
        kondisiBerkas: "LENGKAP",
        manualValues: {},
      },
      buildTplWithRules("Motor", "Tahunan", 40000)
    );
    const { pkbAmount } = extractEnginePkbAndOpsenFromEstimation(r2Est);
    assert.strictEqual(pkbAmount, 200000);

    const uniqueSuffix = Date.now().toString().slice(-5);
    const res = await fetch(`${baseUrl}/api/orders`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${authToken}`,
      },
      body: JSON.stringify({
        customer: `Phase A Verified ${uniqueSuffix}`,
        namaPemilik: `Phase A Verified ${uniqueSuffix}`,
        nomorHP: "081234567890",
        layanan: "Perpanjangan 1 Tahun",
        serviceId: "svc-perp-1th",
        metodeLayanan: "Datang Langsung",
        jenisKendaraan: "Motor",
        tahunKendaraan: "2023",
        nopol: `B ${uniqueSuffix.slice(0, 4)} PHA`,
        wilayahSamsatAsal: "Jakarta Timur",
        samsatAsalId: "samsat-jakarta-timur",
        pkbBerlakuSd: "2026-12-31",
        nominalPkbTerakhir: 200000,
        nominalSwdkllj: 35000,
        biayaJasa: 150000,
        biayaSamsat: 275000,
        biayaAntarJemput: 0,
        biayaLainnya: 0,
        pkb: 200000,
        swdkllj: 35000,
        dendaSwdkllj: 0,
        totalEstimasi: 425000,
        costBreakdown: [
          {
            itemId: "pajak-baru",
            code: "PKB-02",
            name: "Pajak Baru",
            amount: 200000,
            category: "Pajak",
            source: "Kendaraan",
            isRequired: true,
          },
          {
            itemId: "swdkllj-pajak-baru",
            code: "SWD-01",
            name: "SWDKLLJ Pajak Baru",
            amount: 35000,
            category: "Pajak",
            source: "Kendaraan",
            isRequired: true,
          },
          {
            itemId: "opsen-pkb",
            code: "OPKB-01",
            name: "OPSEN PKB",
            amount: 40000,
            category: "Pajak",
            source: "Kendaraan",
            isRequired: true,
          },
          {
            itemId: "jasa",
            code: "FEE-01",
            name: "Jasa Layanan Biro",
            amount: 150000,
            category: "Jasa",
            source: "BiayaLayanan",
            isRequired: true,
          },
        ],
        costSnapshot: {
          serviceId: "svc-perp-1th",
          serviceName: "Perpanjangan 1 Tahun",
          samsatId: "samsat-jakarta-timur",
          samsatName: "Jakarta Timur",
          metodeLayanan: "Datang Langsung",
          biayaJasa: 150000,
          biayaSamsat: 275000,
          biayaAntarJemput: 0,
          biayaLainnya: 0,
          totalEstimasi: 425000,
          breakdown: [
            {
              itemId: "pajak-baru",
              code: "PKB-02",
              name: "Pajak Baru",
              amount: 200000,
              category: "Pajak",
              source: "Kendaraan",
              isRequired: true,
            },
            {
              itemId: "swdkllj-pajak-baru",
              code: "SWD-01",
              name: "SWDKLLJ Pajak Baru",
              amount: 35000,
              category: "Pajak",
              source: "Kendaraan",
              isRequired: true,
            },
            {
              itemId: "opsen-pkb",
              code: "OPKB-01",
              name: "OPSEN PKB",
              amount: 40000,
              category: "Pajak",
              source: "Kendaraan",
              isRequired: true,
            },
            {
              itemId: "jasa",
              code: "FEE-01",
              name: "Jasa Layanan Biro",
              amount: 150000,
              category: "Jasa",
              source: "BiayaLayanan",
              isRequired: true,
            },
          ],
          createdAt: "2026-11-28T08:00:00.000Z",
        },
        payment: {
          tipePembayaran: "Bayar di Akhir",
          metodePembayaran: "",
          totalBiaya: 425000,
          dibayar: 0,
          kurang: 425000,
          statusPembayaran: "Belum Lunas",
        },
      }),
    });

    const body = (await res.json()) as any;
    assert.strictEqual(res.status, 201, `Expected 201, got ${res.status}: ${JSON.stringify(body)}`);
    const created = body.data;
    assert.strictEqual(created.isCostVerified, true);
    assert.strictEqual(created.costCompletenessStatus, "COMPLETE");

    const invoice = dbFinanceRepository.getInvoiceByOrderNo(created.orderNo);
    assert.ok(invoice);
    assert.strictEqual(invoice.costVerificationStatus, "VERIFIED");
    assert.strictEqual(invoice.isDraftEstimate, false);
  });
});
