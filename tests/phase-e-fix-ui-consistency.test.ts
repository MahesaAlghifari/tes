import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import {
  buildOrderGeneralCostIntegration,
  computeOrderStage8FinalTotal,
  getStep2UnassignedGeneralEntries,
  resolveGeneralCostRulesForVehicle,
  resolveOrderHistoryRealizedBreakdown,
  resolveStep2ExtendedAdminGroupLines,
} from "../src/domain/order/generalCostVariables";
import { EstimationResult, EstimationTemplateConfig } from "../src/domain/estimation/estimationTypes";

test("Phase E-Fix UI Consistency (Buat Order Step 2, Stage 7 Dropdown & Dokumen Riwayat Order)", async (t) => {
  await t.test("UI-A: Extended Step 2 menampilkan OPSEN BBNKB (includesInTotal=true) dan memisahkan TNKB (includesInTotal=false) dari subtotal", () => {
    const extTemplate: EstimationTemplateConfig = {
      id: "balik-nama-mobil",
      name: "Balik Nama Kendaraan (R4)",
      vehicleType: "Mobil",
      serviceType: "Balik Nama",
      biayaJasa: 500_000,
      adminStnk: 200_000,
      adminTnkb: 100_000,
      njkbMutasiMasuk: 0,
      njkbMutasiKeluar: 0,
      opsenPkbNominal: 75_000,
      dendaPkbBulan1Persen: 25,
      dendaPkbBulanBerikutnyaPersen: 2,
      dendaPkbMaksimalBulan: 24,
      dendaSwdklljPokok: 32_000,
      biayaCetakSkp: 50_000,
      accIdRates: {},
      generalCostComponents: [
        { variableKey: "bbnkb", isActive: true, nominalSourceMode: "fixed", defaultValue: 2_000_000, ratePercentage: 0, includesInTotal: true },
        { variableKey: "opsenBbnkb", isActive: true, nominalSourceMode: "fixed", defaultValue: 500_000, ratePercentage: 0, includesInTotal: true },
        { variableKey: "pkb", isActive: true, nominalSourceMode: "manual", defaultValue: 0, ratePercentage: 0, includesInTotal: true },
        { variableKey: "opsenPkb", isActive: true, nominalSourceMode: "fixed", defaultValue: 75_000, ratePercentage: 0, includesInTotal: true },
        { variableKey: "swdkllj", isActive: true, nominalSourceMode: "fixed", defaultValue: 143_000, ratePercentage: 0, includesInTotal: true },
        { variableKey: "penerbitanStnk", isActive: true, nominalSourceMode: "template_rule", defaultValue: 200_000, ratePercentage: 0, includesInTotal: true },
        { variableKey: "penerbitanTnkb", isActive: true, nominalSourceMode: "template_rule", defaultValue: 100_000, ratePercentage: 0, includesInTotal: false },
      ],
      components: [
        { id: "admin-stnk", code: "ADM-01", name: "Administrasi STNK", category: "ADMIN", valueType: "fixed", defaultValue: 200_000, isActive: true, displayOrder: 1, includesInTotal: true, ruleId: "ADMIN_STNK", description: "PNBP STNK" },
        { id: "admin-tnkb", code: "ADM-02", name: "Administrasi No. Polisi", category: "ADMIN", valueType: "fixed", defaultValue: 100_000, isActive: true, displayOrder: 2, includesInTotal: false, ruleId: "ADMIN_TNKB", description: "PNBP TNKB" },
        { id: "bbnkb", code: "BBN-01", name: "BBNKB", category: "BBN", valueType: "fixed", defaultValue: 2_000_000, isActive: true, displayOrder: 3, includesInTotal: true, ruleId: "BBNKB", description: "BBNKB" },
      ],
    };

    const extResult: EstimationResult = {
      tahunTunggakan: 0,
      bulanTunggakan: 0,
      bulanKalender: 0,
      durasiKeterlambatan: "Tepat Waktu",
      items: [
        { id: "pkb-baru", code: "PKB-01", name: "Pajak Baru", category: "PKB", amount: 587_000, isManual: false, includesInTotal: true },
        { id: "opsen-pkb", code: "PKB-03", name: "OPSEN PKB (Pajak Daerah)", category: "PKB", amount: 75_000, isManual: false, includesInTotal: true },
        { id: "swdkllj", code: "SWD-01", name: "SWDKLLJ", category: "SWDKLLJ", amount: 143_000, isManual: false, includesInTotal: true },
        { id: "admin-stnk", code: "ADM-01", name: "Administrasi STNK", category: "ADMIN", amount: 200_000, isManual: false, includesInTotal: true },
        { id: "admin-tnkb", code: "ADM-02", name: "Administrasi No. Polisi", category: "ADMIN", amount: 100_000, isManual: false, includesInTotal: false },
        { id: "bbnkb", code: "BBN-01", name: "BBNKB", category: "BBN", amount: 2_000_000, isManual: false, includesInTotal: true },
        { id: "jasa", code: "FEE-01", name: "Jasa Layanan Biro", category: "JASA", amount: 500_000, isManual: false, includesInTotal: true },
      ],
      totalPkb: 662_000,
      totalDendaPkb: 0,
      totalSwdkllj: 143_000,
      totalDendaSwdkllj: 0,
      totalAdminDanJasa: 2_800_000, // Note: includes admin-tnkb 100k in raw engine bucket, while totalEstimasi excludes it!
      totalInsidental: 0,
      accIdAmount: 0,
      accIdStatus: "LENGKAP",
      njkbMutasiMasuk: 0,
      njkbMutasiKeluar: 0,
      totalEstimasi: 3_505_000, // 587k + 75k + 143k + 200k + 2000k + 500k (TNKB excluded!)
    };

    const rules = resolveGeneralCostRulesForVehicle({
      vehicleType: "Mobil",
      template: extTemplate,
      hasExplicitPkbInput: true,
      calculatedPkbAmount: 587_000,
      calculatedOpsenPkbAmount: 75_000,
      opsenPkbFallbackNominal: 75_000,
      opsenPkbFallbackEnabled: true,
      isOpsenEnabledInPricing: true,
    });

    const integration = buildOrderGeneralCostIntegration({
      vehicleType: "Mobil",
      template: extTemplate,
      formFields: {},
      rules,
      baseBreakdown: extResult.items.map((it) => ({
        itemId: it.id,
        code: it.code,
        name: it.name,
        amount: it.amount,
        category: it.category === "JASA" ? "Jasa" : it.category === "PKB" || it.category === "SWDKLLJ" ? "Pajak" : "Samsat",
        source: "Kendaraan",
        isRequired: true,
        includesInTotal: it.includesInTotal,
      })),
    });

    // OPSEN BBNKB (500k) added via samsatDelta => total becomes 3_505_000 + 500_000 = 4_005_000
    assert.strictEqual(extResult.totalEstimasi + integration.samsatDelta, 4_005_000);

    const adminGroup = resolveStep2ExtendedAdminGroupLines({
      result: extResult,
      generalSnap: integration.snapshot,
    });

    const opsenRow = adminGroup.rows.find((r) => /opsen bbnkb/i.test(r.label));
    assert.ok(opsenRow, "OPSEN BBNKB harus muncul sebagai baris rincian di Step 2 Group 3");
    assert.strictEqual(opsenRow?.amount, 500_000);
    assert.strictEqual(opsenRow?.includesInTotal, true);
    assert.strictEqual(opsenRow?.isExcludedFromTotal, false);

    const tnkbRow = adminGroup.rows.find((r) => r.id === "admin-tnkb");
    assert.ok(tnkbRow, "Administrasi No. Polisi tetap dapat tampil informatif dengan penanda Di luar total");
    assert.strictEqual(tnkbRow?.includesInTotal, false);
    assert.strictEqual(tnkbRow?.isExcludedFromTotal, true);

    // Group 3 header total = STNK (200k) + BBNKB (2_000k) + OPSEN BBNKB (500k) = 2_700_000 (excluding TNKB 100k!)
    assert.strictEqual(adminGroup.headerTotal, 2_700_000);

    // No duplicate OPSEN BBNKB in #step2-general-cost-adjustments
    const unassigned = getStep2UnassignedGeneralEntries({
      generalSnap: integration.snapshot,
      isR4Annual: false,
      isR2Annual: false,
      isExtendedEstimation: true,
      extResult,
    });
    assert.strictEqual(unassigned.some((e) => e.key === "opsenBbnkb"), false);
  });

  await t.test("UI-B: Stage 7 Messenger Select menggunakan activeMessengers dengan key/value unik berbasis ID", () => {
    const src = fs.readFileSync(
      path.join(process.cwd(), "src/app/components/OrderTracking.tsx"),
      "utf-8"
    );

    // Must not map plain duplicate string names inside Stage 7 delivery <SelectContent>
    assert.equal(src.includes("{messengers.map((m) => ("), false, "Stage 7 Select must not use raw duplicate-prone string name map");
    assert.match(src, /activeMessengers\.map\(\(m\) => \(\s*<SelectItem key=\{m\.id \|\| m\.nama\} value=\{m\.id \|\| m\.nama\}/);
    assert.match(src, /resolveMessengerSelectionFromOrder\(activeMessengers,\s*\{\s*id:\s*order\.deliveryMessengerId/);
  });

  await t.test("UI-C: OrderHistoryDocumentDialog menampilkan realisasi biaya aktual (Stage 5/8), bukan nominal estimasi awal atau item includesInTotal=false", () => {
    const archivedOrder = {
      orderNo: "ORD-2026-HIST-01",
      customer: "Pelanggan Arsip",
      totalEstimasi: 5_545_000,
      finalCost: 5_140_000,
      stage5CostVerified: true,
      costCompletenessStatus: "VERIFIED",
      costBreakdown: [
        { itemId: "pkb-pokok", variableKey: "pkb", name: "Pajak Kendaraan Bermotor (PKB Pokok)", amount: 1_800_000, actualCost: 1_500_000, includesInTotal: true, isActive: true },
        { itemId: "opsen-pkb", variableKey: "opsenPkb", name: "OPSEN PKB", amount: 240_000, actualCost: 240_000, includesInTotal: true, isActive: true },
        { itemId: "bbnkb", variableKey: "bbnkb", name: "BBNKB", amount: 2_000_000, actualCost: 2_000_000, includesInTotal: true, isActive: true },
        { itemId: "opsen-bbnkb", variableKey: "opsenBbnkb", name: "OPSEN BBNKB", amount: 500_000, actualCost: 500_000, includesInTotal: true, isActive: true },
        { itemId: "swdkllj", variableKey: "swdkllj", name: "SWDKLLJ", amount: 143_000, actualCost: 100_000, includesInTotal: true, isActive: true },
        { itemId: "admin-stnk", variableKey: "penerbitanStnk", name: "Penerbitan STNK", amount: 200_000, actualCost: 200_000, includesInTotal: true, isActive: true },
        { itemId: "admin-tnkb", variableKey: "penerbitanTnkb", name: "Penerbitan TNKB", amount: 100_000, actualCost: 100_000, includesInTotal: false, isActive: true },
        { itemId: "fee-jasa", name: "Biaya Jasa Layanan", category: "Jasa", amount: 600_000, actualCost: 600_000, includesInTotal: true, isActive: true },
      ],
      payment: {
        totalBiaya: 5_140_000,
        dibayar: 5_140_000,
        kurang: 0,
      },
    };

    const stage8Total = computeOrderStage8FinalTotal(archivedOrder);
    assert.strictEqual(stage8Total, 5_140_000);

    const lines = resolveOrderHistoryRealizedBreakdown(archivedOrder, 5_545_000, stage8Total);
    const sumLines = lines.reduce((s, r) => s + r.amount, 0);
    assert.strictEqual(sumLines, 5_140_000, "Total baris rincian Riwayat Order harus sama persis dengan Total Biaya Final");

    const pkbLine = lines.find((l) => /PKB Pokok/i.test(l.label));
    assert.strictEqual(pkbLine?.amount, 1_500_000, "PKB harus memakai nominal realisasi Stage 5 (1.500.000), bukan estimasi awal (1.800.000)");
    const swdLine = lines.find((l) => /SWDKLLJ/i.test(l.label));
    assert.strictEqual(swdLine?.amount, 100_000, "SWDKLLJ harus memakai nominal realisasi Stage 5 (100.000)");
    assert.strictEqual(
      lines.some((l) => /TNKB/i.test(l.label)),
      false,
      "Item includesInTotal=false (Penerbitan TNKB) tidak boleh masuk baris rincian tagihan final"
    );
    assert.strictEqual(
      lines.some((l) => /Penyesuaian Biaya Final Aktual/i.test(l.label)),
      false,
      "Saat breakdown realisasi sudah lengkap & cocok, baris penyesuaian sintetis tidak perlu muncul"
    );

    // Fallback test for legacy archived orders without costBreakdown
    const legacyLines = resolveOrderHistoryRealizedBreakdown(
      { orderNo: "ORD-LEGACY", totalEstimasi: 1_000_000, finalCost: 1_150_000 },
      1_000_000,
      1_150_000
    );
    assert.strictEqual(legacyLines.reduce((s, r) => s + r.amount, 0), 1_150_000);
  });
});
