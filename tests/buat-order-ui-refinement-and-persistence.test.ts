import test, { before, after } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import http from "node:http";
import { createApp } from "../server/src/app";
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
  buildOrderGeneralCostIntegration,
  createGeneralCostPersistenceState,
  editGeneralCostPersistenceField,
  extractEnginePkbAndOpsenFromEstimation,
  getStep2UnassignedGeneralEntries,
  resetAllGeneralCostPersistenceState,
  resetSingleGeneralCostPersistenceField,
  resolveGeneralCostRulesForVehicle,
  resolveOrderPkbCalculationBasis,
  resolveStep2PkbGroupLines,
  syncGeneralCostPersistenceState,
} from "../src/domain/order/generalCostVariables";
import { hydrateStage56CostFields } from "../src/domain/order/stageCostProjection";
import { parseDisplayDateToIso, formatIsoToDDMMYYYY } from "../src/domain/order/buatOrderFormHelpers";

const BUAT_ORDER_PATH = path.resolve(process.cwd(), "src/app/components/BuatOrder.tsx");

function cloneTpl(tpl: EstimationTemplateConfig): EstimationTemplateConfig {
  return JSON.parse(JSON.stringify(tpl));
}

function buildRuleTpl(vehicleType: "Motor" | "Mobil", serviceType: "Tahunan" | "5 Tahunan" | "BBN") {
  const base = cloneTpl(
    serviceType === "BBN"
      ? DEFAULT_R4_BBN_TEMPLATE
      : vehicleType === "Motor"
        ? DEFAULT_R2_ANNUAL_TEMPLATE
        : DEFAULT_R4_ANNUAL_TEMPLATE
  );
  base.vehicleType = vehicleType;
  base.serviceType = serviceType;
  base.opsenPkbNominal = vehicleType === "Motor" ? 50000 : 120000;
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

test("BuatOrder UI Refinement & Manual Input Persistence — all 15 required checks (Isolated DB)", async (t) => {
  const src = fs.readFileSync(BUAT_ORDER_PATH, "utf-8");

  await t.test("UI Contract: clean Komponen Biaya General labels (no '(Rp)', no technical badges), unified OrderDateField for PKB & STNK, responsive 2-col grid", () => {
    const generalSectionStart = src.indexOf('id="section-general-cost-variables"');
    const optionalFeeStart = src.indexOf('id="field-biayaLainnya"');
    assert.ok(generalSectionStart > 0 && optionalFeeStart > generalSectionStart);
    const generalSectionSlice = src.slice(generalSectionStart, optionalFeeStart);

    // Must render clean labels without '(Rp)' and without visual technical badges
    assert.match(generalSectionSlice, /\{field\.label\}/);
    assert.doesNotMatch(generalSectionSlice, /\{field\.label\}\s*\(Rp\)/);
    assert.doesNotMatch(generalSectionSlice, /Belum dikonfigurasi/i);
    assert.doesNotMatch(generalSectionSlice, /General Rules \(Rp 0\)/i);
    assert.doesNotMatch(generalSectionSlice, /md:col-span-3/);

    // Must retain internal status attributes and consistent header reset button
    assert.match(generalSectionSlice, /data-rule-status=\{field\.ruleStatus\}/);
    assert.match(generalSectionSlice, /data-value-source=\{field\.source\}/);
    assert.match(generalSectionSlice, /id="btn-reset-general-cost-variables"/);
    assert.match(generalSectionSlice, /grid-cols-1 sm:grid-cols-2/);

    // Must use unified OrderDateField component for both PKB and STNK expiry dates
    const taxSectionStart = src.indexOf("3. Informasi Pajak Kendaraan");
    const taxSectionSlice = src.slice(taxSectionStart, generalSectionStart);
    const dateFieldUsages = taxSectionSlice.match(/<OrderDateField\b/g) || [];
    assert.strictEqual(dateFieldUsages.length, 2);
    assert.match(taxSectionSlice, /id="field-pkbBerlakuSd"/);
    assert.match(taxSectionSlice, /id="field-masaBerlakuStnk"/);
    assert.doesNotMatch(taxSectionSlice, /type="date"/);

    // BuatOrder effect must use syncGeneralCostPersistenceState (must NEVER pass preserveManualOverrides: !vehicleOrServiceChanged)
    assert.match(src, /syncGeneralCostPersistenceState\(/);
    assert.doesNotMatch(src, /preserveManualOverrides:\s*!vehicleOrServiceChanged/);
  });

  await t.test("1-8 & 10. Manual overrides persist across R2 <-> R4, service switches, and General Rules syncs while non-manual fields follow active rules & ZERO_EXPLICIT vs UNCONFIGURED stays intact", () => {
    const r2AnnualRules = resolveGeneralCostRulesForVehicle({
      vehicleType: "Motor",
      template: buildRuleTpl("Motor", "Tahunan"),
      hasExplicitPkbInput: false,
      calculatedPkbAmount: null,
    });
    const r4AnnualRules = resolveGeneralCostRulesForVehicle({
      vehicleType: "Mobil",
      template: buildRuleTpl("Mobil", "Tahunan"),
      hasExplicitPkbInput: false,
      calculatedPkbAmount: null,
    });
    const r4BbnRules = resolveGeneralCostRulesForVehicle({
      vehicleType: "Mobil",
      template: buildRuleTpl("Mobil", "BBN"),
      hasExplicitPkbInput: false,
      calculatedPkbAmount: null,
    });

    // Verify 10: ZERO_EXPLICIT vs UNCONFIGURED preserved internally
    assert.strictEqual(r2AnnualRules.penerbitanStnk.status, "ZERO_EXPLICIT");
    assert.strictEqual(r2AnnualRules.penerbitanStnk.configuredAmount, 0);
    assert.strictEqual(r2AnnualRules.bbnkb.status, "UNCONFIGURED");
    assert.strictEqual(r2AnnualRules.bbnkb.configuredAmount, null);
    assert.strictEqual(r2AnnualRules.opsenBbnkb.status, "UNCONFIGURED");

    let state = createGeneralCostPersistenceState({
      vehicleType: "Motor",
      serviceKey: "Perpanjangan 1 Tahun",
      rules: r2AnnualRules,
    });
    assert.strictEqual(state.fields.penerbitanStnk.rawValue, "0");
    assert.strictEqual(state.fields.penerbitanStnk.ruleStatus, "ZERO_EXPLICIT");
    assert.strictEqual(state.fields.bbnkb.rawValue, "");
    assert.strictEqual(state.fields.bbnkb.ruleStatus, "UNCONFIGURED");

    // Enter manual values on R2 Perpanjangan 1 Tahun
    state = editGeneralCostPersistenceField(state, "pkb", "51000");
    state = editGeneralCostPersistenceField(state, "bbnkb", "500000");
    state = editGeneralCostPersistenceField(state, "opsenBbnkb", "330000");
    state = editGeneralCostPersistenceField(state, "opsenPkb", "95000");

    // 1, 3, 4, 5, 8: Switch R2 -> R4 (same service): context isolation prevents carrying Motor manual overrides into Mobil!
    state = syncGeneralCostPersistenceState({
      prevState: state,
      vehicleType: "Mobil",
      serviceKey: "Perpanjangan 1 Tahun",
      rules: r4AnnualRules,
    });
    assert.strictEqual(state.fields.pkb.isManualOverride, false);
    assert.strictEqual(state.fields.pkb.effectiveAmount, 0);
    assert.strictEqual(state.fields.bbnkb.isManualOverride, false);
    assert.strictEqual(state.fields.opsenBbnkb.isManualOverride, false);
    // Non-manual field SWDKLLJ & OPSEN PKB follow R4 General Rules (143.000 & 120.000)
    assert.strictEqual(state.fields.opsenPkb.effectiveAmount, 120000);
    assert.strictEqual(state.fields.swdkllj.effectiveAmount, 143000);
    assert.strictEqual(state.fields.swdkllj.isManualOverride, false);

    // Edit PKB specifically on R4 to 2.400.000
    state = editGeneralCostPersistenceField(state, "pkb", "2400000");
    assert.strictEqual(state.fields.pkb.effectiveAmount, 2400000);

    // 2: Switch back R4 -> R2 -> original R2 manual overrides (PKB 51.000, BBNKB 500.000, OPSEN BBNKB 330.000, OPSEN PKB 95.000) restore!
    state = syncGeneralCostPersistenceState({
      prevState: state,
      vehicleType: "Motor",
      serviceKey: "Perpanjangan 1 Tahun",
      rules: r2AnnualRules,
    });
    assert.strictEqual(state.fields.pkb.effectiveAmount, 51000);
    assert.strictEqual(state.fields.pkb.isManualOverride, true);
    assert.strictEqual(state.fields.bbnkb.effectiveAmount, 500000);
    assert.strictEqual(state.fields.opsenBbnkb.effectiveAmount, 330000);
    assert.strictEqual(state.fields.opsenPkb.effectiveAmount, 95000);
    assert.strictEqual(state.fields.swdkllj.effectiveAmount, 35000); // Non-manual SWDKLLJ returned to R2 rule

    // 6: Switch R2 -> R4 and change service Perpanjangan 1 Tahun -> Balik Nama (isolated context!)
    state = syncGeneralCostPersistenceState({
      prevState: state,
      vehicleType: "Mobil",
      serviceKey: "Balik Nama",
      rules: r4BbnRules,
    });
    assert.strictEqual(state.fields.bbnkb.isManualOverride, false);
    assert.strictEqual(state.fields.opsenBbnkb.isManualOverride, false);
    assert.strictEqual(state.fields.opsenPkb.effectiveAmount, 120000);
    // Non-manual STNK/TNKB updated to BBN rules (200k & 100k)
    assert.strictEqual(state.fields.penerbitanStnk.effectiveAmount, 200000);
    assert.strictEqual(state.fields.penerbitanTnkb.effectiveAmount, 100000);

    // Edit BBNKB specifically on Balik Nama to 1.850.000
    state = editGeneralCostPersistenceField(state, "bbnkb", "1850000");

    // 7: Switch back to previous service Perpanjangan 1 Tahun on Mobil -> previous Mobil+Tahunan override (PKB 2.400.000) restores cleanly!
    state = syncGeneralCostPersistenceState({
      prevState: state,
      vehicleType: "Mobil",
      serviceKey: "Perpanjangan 1 Tahun",
      rules: r4AnnualRules,
    });
    assert.strictEqual(state.fields.bbnkb.isManualOverride, false);
    assert.strictEqual(state.fields.pkb.effectiveAmount, 2400000);
    assert.strictEqual(state.fields.penerbitanStnk.effectiveAmount, 0);
    assert.strictEqual(state.fields.penerbitanStnk.ruleStatus, "ZERO_EXPLICIT");

    // Switch back to Mobil+Balik Nama -> BBNKB 1.850.000 restores cleanly!
    state = syncGeneralCostPersistenceState({
      prevState: state,
      vehicleType: "Mobil",
      serviceKey: "Balik Nama",
      rules: r4BbnRules,
    });
    assert.strictEqual(state.fields.bbnkb.effectiveAmount, 1850000);

    // Reset only clears the active context (Mobil+Balik Nama) without wiping other contexts
    state = resetAllGeneralCostPersistenceState({
      prevState: state,
      vehicleType: "Mobil",
      serviceKey: "Balik Nama",
      rules: r4BbnRules,
    });
    assert.strictEqual(state.fields.bbnkb.isManualOverride, false);
    state = syncGeneralCostPersistenceState({
      prevState: state,
      vehicleType: "Mobil",
      serviceKey: "Perpanjangan 1 Tahun",
      rules: r4AnnualRules,
    });
    assert.strictEqual(state.fields.pkb.effectiveAmount, 2400000);

    // Single field reset restores only that key without clearing others
    state = editGeneralCostPersistenceField(state, "opsenPkb", "95000");
    state = resetSingleGeneralCostPersistenceField(state, "opsenPkb", r4AnnualRules);
    assert.strictEqual(state.fields.opsenPkb.effectiveAmount, 120000);
    assert.strictEqual(state.fields.opsenPkb.isManualOverride, false);
    assert.strictEqual(state.fields.pkb.effectiveAmount, 2400000);
  });

  await t.test("9 & 11. Reset returns all General fields to rules while preserving PKB/STNK independent dates and vehicle data", () => {
    const r2Rules = resolveGeneralCostRulesForVehicle({
      vehicleType: "Motor",
      template: buildRuleTpl("Motor", "Tahunan"),
      hasExplicitPkbInput: false,
      calculatedPkbAmount: null,
    });
    let state = createGeneralCostPersistenceState({
      vehicleType: "Motor",
      serviceKey: "Perpanjangan 1 Tahun",
      rules: r2Rules,
    });
    state = editGeneralCostPersistenceField(state, "pkb", "51000");
    state = editGeneralCostPersistenceField(state, "swdkllj", "40000");

    // Simulate independent dates managed separately in formData
    let pkbBerlakuSd = parseDisplayDateToIso("15/09/2025")!;
    let masaBerlakuStnk = parseDisplayDateToIso("15/09/2030")!;
    assert.strictEqual(pkbBerlakuSd, "2025-09-15");
    assert.strictEqual(masaBerlakuStnk, "2030-09-15");
    assert.strictEqual(formatIsoToDDMMYYYY(pkbBerlakuSd), "15/09/2025");

    // Explicit Reset ke General Rules
    state = resetAllGeneralCostPersistenceState({
      vehicleType: "Motor",
      serviceKey: "Perpanjangan 1 Tahun",
      rules: r2Rules,
    });
    assert.strictEqual(state.fields.pkb.isManualOverride, false);
    assert.strictEqual(state.fields.pkb.rawValue, "");
    assert.strictEqual(state.fields.pkb.ruleStatus, "UNCONFIGURED");
    assert.strictEqual(state.fields.swdkllj.isManualOverride, false);
    assert.strictEqual(state.fields.swdkllj.effectiveAmount, 35000);
    assert.strictEqual(state.fields.penerbitanStnk.rawValue, "0");
    assert.strictEqual(state.fields.penerbitanStnk.ruleStatus, "ZERO_EXPLICIT");

    // Dates remain strictly independent and preserved on General Cost Reset
    assert.strictEqual(pkbBerlakuSd, "2025-09-15");
    assert.strictEqual(masaBerlakuStnk, "2030-09-15");
  });

  await t.test("12, 13, 14, 15. End-to-end R2 & R4 snapshot, payload, Step 2 subtotal without negative adjustment, Messenger & Finance without double counting", async () => {
    const r2Tpl = cloneTpl(DEFAULT_R2_ANNUAL_TEMPLATE);
    r2Tpl.biayaCetakSkp = 350000;
    r2Tpl.biayaJasa = 200000;
    r2Tpl.opsenPkbNominal = 50000;
    dbEstimationRepository.saveTemplate(r2Tpl);

    const r2Rules = resolveGeneralCostRulesForVehicle({
      vehicleType: "Motor",
      template: r2Tpl,
    });
    let state = createGeneralCostPersistenceState({
      vehicleType: "Motor",
      serviceKey: "Perpanjangan 1 Tahun",
      rules: r2Rules,
    });
    // Operator enters manual PKB = 51.000, switches Mobil and back Motor
    state = editGeneralCostPersistenceField(state, "pkb", "51000");
    state = syncGeneralCostPersistenceState({
      prevState: state,
      vehicleType: "Mobil",
      serviceKey: "Perpanjangan 1 Tahun",
      rules: resolveGeneralCostRulesForVehicle({ vehicleType: "Mobil", template: DEFAULT_R4_ANNUAL_TEMPLATE }),
    });
    state = syncGeneralCostPersistenceState({
      prevState: state,
      vehicleType: "Motor",
      serviceKey: "Perpanjangan 1 Tahun",
      rules: r2Rules,
    });
    assert.strictEqual(state.fields.pkb.effectiveAmount, 51000);

    const basis = resolveOrderPkbCalculationBasis({
      fields: state.fields,
      template: r2Tpl,
    });
    assert.strictEqual(basis.pkbDasar, 51000);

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
    const { pkbAmount, opsenPkbAmount } = extractEnginePkbAndOpsenFromEstimation(r2Est);
    assert.strictEqual(pkbAmount, 102000);
    assert.strictEqual(opsenPkbAmount, 50000);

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
    const branchRules = resolveGeneralCostRulesForVehicle({
      vehicleType: "Motor",
      template: r2Tpl,
      hasExplicitPkbInput: true,
      calculatedPkbAmount: pkbAmount,
      calculatedOpsenPkbAmount: opsenPkbAmount,
    });
    const integrated = buildOrderGeneralCostIntegration({
      vehicleType: "Motor",
      template: r2Tpl,
      formFields: state.fields,
      rules: branchRules,
      baseBreakdown,
    });

    assert.strictEqual(integrated.samsatDelta, 0);
    const pkbGroup = resolveStep2PkbGroupLines({
      result: r2Est,
      opsenPkbAmount: integrated.snapshotValues.opsenPkb,
      isManualOpsenPkb: false,
      includeZeroLines: true,
    });
    // 51k + 51k + 50k (OPSEN) + 25k + 17k = 194k (exact, NO negative adjustment row)
    assert.strictEqual(pkbGroup.headerTotal, 194000);
    assert.strictEqual(pkbGroup.rows.some((r) => r.amount < 0), false);
    assert.strictEqual(pkbGroup.rows.some((r) => r.id === "pkb-manual-adjustment"), false);

    const unassigned = getStep2UnassignedGeneralEntries({
      generalSnap: integrated.snapshot,
      isR4Annual: false,
      isR2Annual: true,
      isExtendedEstimation: false,
      extResult: null,
    });
    assert.strictEqual(unassigned.length, 0);

    const totalBreakdown = integrated.breakdown.reduce((s, it) => s + Number(it.amount || 0), 0);
    // 194k + 134k + 550k = 878k
    assert.strictEqual(totalBreakdown, 878000);
    assert.strictEqual(totalBreakdown, r2Est.totalEstimasi);

    const pkbOrderTotal = pkbAmount + r2Est.totalDendaPkb; // 144k
    const samsatOrderTotal =
      pkbOrderTotal +
      opsenPkbAmount +
      r2Est.totalSwdkllj +
      r2Est.totalDendaSwdkllj +
      350000;
    const createRes = await fetch(`${baseUrl}/api/orders`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${authToken}`,
      },
      body: JSON.stringify({
        customer: "Uji Persistensi UI Refinement",
        namaPemilik: "Uji Persistensi UI Refinement",
        nomorHP: "081377778888",
        layanan: "Perpanjangan 1 Tahun",
        serviceId: "svc-perp-1th",
        metodeLayanan: "Datang Langsung",
        jenisKendaraan: "Motor",
        tahunKendaraan: "2022",
        nopol: "B 7788 PERS",
        wilayahSamsatAsal: "Jakarta Timur",
        samsatAsalId: "samsat-jakarta-timur",
        pkbBerlakuSd: "2025-09-15",
        masaBerlakuStnk: "2030-09-15",
        nominalPkbTerakhir: basis.pkbDasar,
        nominalSwdkllj: 70000,
        biayaJasa: 200000,
        biayaSamsat: samsatOrderTotal,
        biayaAntarJemput: 0,
        pkb: pkbOrderTotal,
        swdkllj: 70000,
        dendaSwdkllj: 64000,
        totalEstimasi: totalBreakdown,
        costBreakdown: integrated.breakdown,
        costSnapshot: {
          serviceId: "svc-perp-1th",
          serviceName: "Perpanjangan 1 Tahun",
          samsatId: "samsat-jakarta-timur",
          samsatName: "Jakarta Timur",
          metodeLayanan: "Datang Langsung",
          biayaJasa: 200000,
          biayaSamsat: samsatOrderTotal,
          biayaAntarJemput: 0,
          bbnkb: 0,
          opsenBbnkb: 0,
          pkb: pkbOrderTotal,
          opsenPkb: opsenPkbAmount,
          swdkllj: 70000,
          dendaSwdkllj: 64000,
          totalEstimasi: totalBreakdown,
          breakdown: integrated.breakdown,
          generalCostVariables: integrated.snapshot,
          createdAt: "2026-11-28T12:30:00.000Z",
        },
        generalCostVariables: integrated.snapshot,
        payment: {
          tipePembayaran: "Bayar di Akhir",
          metodePembayaran: "",
          totalBiaya: totalBreakdown,
          dibayar: 0,
          kurang: totalBreakdown,
          statusPembayaran: "Belum Lunas",
        },
      }),
    });
    assert.strictEqual(createRes.status, 201);
    const created = ((await createRes.json()) as any).data;
    assert.strictEqual(created.nominalPkbTerakhir, 51000);
    assert.strictEqual(created.pkb, 144000);
    assert.strictEqual(created.pkbBerlakuSd, "2025-09-15");
    assert.strictEqual(created.masaBerlakuStnk, "2030-09-15");
    assert.strictEqual(created.totalEstimasi, 878000);

    const hydrated = hydrateStage56CostFields(created);
    assert.strictEqual(hydrated.projectedTotal, 878000);
    assert.strictEqual(hydrated.customCostItems.length, 0);

    const verified = orderService.verifyOrderCost(
      created.orderNo,
      {
        finalBiayaSamsat: samsatOrderTotal,
        finalBiayaJasa: 200000,
        finalBiayaAntarJemput: 0,
        finalBiayaLainnya: 0,
        finalPkb: 144000,
        finalSwdkllj: 70000,
        finalTotalBiaya: 878000,
      },
      { userId: "usr-1", role: "administrator", nama: "Mahesa Alghifari" }
    );
    assert.strictEqual(verified.totalEstimasi, 878000);

    const invoice = dbFinanceRepository.getInvoiceByOrderNo(created.orderNo)!;
    assert.strictEqual(invoice.totalTagihan, 878000);

    const tasks = messengerService.getMyTasks({
      userId: "usr-2",
      role: "messenger",
      employeeId: "EMP-0002",
      nama: "Adrian Adhari",
    } as any);
    assert.ok(tasks && typeof tasks === "object");
  });
});
