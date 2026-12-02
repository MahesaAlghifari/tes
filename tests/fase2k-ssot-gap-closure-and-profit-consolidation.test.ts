import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import http from "node:http";
import { createApp } from "../server/src/app";
import { db } from "../server/src/database/db";
import { initializeSchema } from "../server/src/database/schema";
import { dbSystemSettingsRepository } from "../server/src/repositories/dbSystemSettingsRepository";
import { serviceRepository } from "../server/src/repositories/dbServiceRepository";
import { dbWilayahRepository } from "../server/src/repositories/dbWilayahRepository";
import { dbFinanceRepository } from "../server/src/repositories/dbFinanceRepository";
import { orderService } from "../server/src/services/orderService";
import { estimationService } from "../server/src/services/estimationService";
import { DEFAULT_R4_ANNUAL_TEMPLATE } from "../src/domain/estimation/defaultTemplates";
import { calculatePublicOrderPricing } from "../server/src/utils/publicPricingEstimator";
import { calculateEstimation } from "../src/domain/estimation/estimationEngine";
import {
  getDefaultFormulaSpecForComponent,
  evaluateFormulaSpec,
} from "../src/domain/estimation/formulaBuilder";
import { RegionalTaxRuleConfig } from "../src/domain/estimation/types";
import { resolveCanonicalInvoiceProfitAndHold } from "../src/domain/finance/canonicalProfitEngine";
import { financeStore } from "../src/app/data/financeStore";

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

const testAdmin: any = {
  userId: "usr-admin-2k",
  nama: "Admin Phase 2K",
  role: "administrator",
  jabatan: "ADMIN",
  email: "admin2k@test.local",
};

test("PHASE 2K TARGETED SSOT GAP CLOSURE & CANONICAL PROFIT CONSOLIDATION (Isolated DB)", async (t) => {
  initializeSchema(db);
  const { server, baseUrl } = await startTestServer();

  try {
    await t.test("1. P0 Estimation Engine & AST: OPSEN_PKB Tahunan, a1.statusBbnBerbayar explicit precedence, & a1.faktorWilayahPkbBaru stepped rounding parity", () => {
      const dbTplTahunan = estimationService.getTemplateById("template-pajak-tahunan-r4");
      assert.ok(dbTplTahunan, "template-pajak-tahunan-r4 must exist");
      const tplTahunan = DEFAULT_R4_ANNUAL_TEMPLATE;

      const pendingRule: RegionalTaxRuleConfig = {
        id: "RULE-2K-PENDING",
        kodeProvinsi: "32",
        namaProvinsi: "Jawa Barat",
        vehicleType: "Mobil",
        serviceSlug: "perpanjangan-1-tahun",
        pkbSplitRatio: 0.6,
        pkbBaruMultiplier: 1.2,
        opsenPkbMultiplier: 0.66,
        bbn2NjkbRate: 0.01,
        bbn2PkbFallbackRatio: 0.8,
        isBbn2ExemptDefault: true,
        overdueMonthOffset: 0,
        graceDays: 0,
        roundUpPartialMonth: true,
        swdklljBbnFeeSplit: 0,
        approvalStatus: "PENDING_APPROVAL",
      };

      const estPendingTahunan = calculateEstimation(
        {
          pkbDasar: 1_000_000,
          tanggalJatuhTempo: "2026-10-01",
          tanggalEstimasi: "2026-10-01",
          programSamsat: "NORMAL",
          wilayahAsal: "Bekasi",
          provinsiAsal: "Jawa Barat",
          approvedRegionalRule: pendingRule,
        },
        tplTahunan!
      );
      const opsenPending = estPendingTahunan.items.find((i) => i.id === "opsen-pkb");
      assert.strictEqual(opsenPending?.amount ?? 0, 0, "Pending regional rule must keep OPSEN_PKB = 0 on Tahunan");

      const approvedRuleTahunan: RegionalTaxRuleConfig = {
        ...pendingRule,
        id: "RULE-2K-APPROVED",
        approvalStatus: "APPROVED",
      };
      const estApprovedTahunan = calculateEstimation(
        {
          pkbDasar: 1_000_000,
          tanggalJatuhTempo: "2026-10-01",
          tanggalEstimasi: "2026-10-01",
          programSamsat: "NORMAL",
          wilayahAsal: "Bekasi",
          provinsiAsal: "Jawa Barat",
          approvedRegionalRule: approvedRuleTahunan,
        },
        tplTahunan!
      );
      const opsenApproved = estApprovedTahunan.items.find((i) => i.id === "opsen-pkb");
      assert.strictEqual(
        opsenApproved?.amount ?? 0,
        660_000,
        "Approved regional rule opsenPkbMultiplier=0.66 must apply on Tahunan PKB Dasar 1.000.000"
      );

      // AST a1.statusBbnBerbayar precedence: transaction explicit freeBbn=false overrides APPROVED regional exempt=true
      const tplBbn = estimationService.getTemplateById("template-bbn-r4")!;
      const bbnRule = tplBbn.components.find((c) => c.ruleId === "BBN_POKOK")!;
      const bbnSpec = getDefaultFormulaSpecForComponent(bbnRule, tplBbn.serviceType, tplBbn.vehicleType, tplBbn);

      const bbnExplicitFalse = evaluateFormulaSpec(bbnSpec, {
        pkbDasar: 2_000_000,
        tahunTunggakan: 0,
        bulanTunggakan: 0,
        bulanKalender: 0,
        tahunMasaBerlakuStnk: 0,
        hariMasaBerlakuStnk: 0,
        njkb: 200_000_000,
        isJabar: true,
        isFreePenalty: false,
        isFreeBbn: false,
        isFreeBbnExplicit: true,
        approvedRegionalRule: {
          ...approvedRuleTahunan,
          serviceSlug: "balik-nama",
          isBbn2ExemptDefault: true,
          bbn2NjkbRate: 0.01,
        },
        template: tplBbn,
        allComponents: tplBbn.components,
      });
      assert.strictEqual(bbnExplicitFalse.valid, true);
      assert.strictEqual(
        bbnExplicitFalse.value,
        2_000_000,
        "Explicit transaction freeBbn=false must override approved regional isBbn2ExemptDefault=true"
      );

      const bbnRegionalDefault = evaluateFormulaSpec(bbnSpec, {
        pkbDasar: 2_000_000,
        tahunTunggakan: 0,
        bulanTunggakan: 0,
        bulanKalender: 0,
        tahunMasaBerlakuStnk: 0,
        hariMasaBerlakuStnk: 0,
        njkb: 200_000_000,
        isJabar: true,
        isFreePenalty: false,
        isFreeBbn: false,
        isFreeBbnExplicit: false,
        approvedRegionalRule: {
          ...approvedRuleTahunan,
          serviceSlug: "balik-nama",
          isBbn2ExemptDefault: true,
          bbn2NjkbRate: 0.01,
        },
        template: tplBbn,
        allComponents: tplBbn.components,
      });
      assert.strictEqual(bbnRegionalDefault.valid, true);
      assert.strictEqual(
        bbnRegionalDefault.value,
        0,
        "Non-explicit freeBbn omits override and honors approved regional isBbn2ExemptDefault=true"
      );

      // AST a1.faktorWilayahPkbBaru stepped rounding parity vs engine PKB_BARU_BBN_MUTASI
      const pkbBaruComp = tplBbn.components.find((c) => c.ruleId === "PKB_BARU_BBN_MUTASI")!;
      assert.ok(pkbBaruComp, "template-bbn-r4 must contain PKB_BARU_BBN_MUTASI");
      const pkbBaruSpec = getDefaultFormulaSpecForComponent(
        pkbBaruComp,
        tplBbn.serviceType,
        tplBbn.vehicleType,
        tplBbn
      );
      const customRegionalMutasi: RegionalTaxRuleConfig = {
        ...approvedRuleTahunan,
        serviceSlug: "balik-nama",
        pkbSplitRatio: 0.6,
        pkbBaruMultiplier: 1.2,
      };
      const engineBbnResult = calculateEstimation(
        {
          pkbDasar: 2_001_000,
          njkb: 200_000_000,
          tanggalJatuhTempo: "2026-10-01",
          tanggalEstimasi: "2026-10-01",
          programSamsat: "NORMAL",
          freeBbn: true,
          wilayahAsal: "Bekasi",
          provinsiAsal: "Jawa Barat",
          approvedRegionalRule: customRegionalMutasi,
        },
        tplBbn
      );
      const enginePkbBaruAmount =
        engineBbnResult.items.find((i) => i.id === pkbBaruComp.id)?.amount ?? -1;

      const astPkbBaru = evaluateFormulaSpec(pkbBaruSpec, {
        pkbDasar: 2_001_000,
        tahunTunggakan: 0,
        bulanTunggakan: 0,
        bulanKalender: 0,
        tahunMasaBerlakuStnk: 0,
        hariMasaBerlakuStnk: 0,
        njkb: 200_000_000,
        isJabar: true,
        isFreePenalty: false,
        isFreeBbn: true,
        isFreeBbnExplicit: true,
        approvedRegionalRule: customRegionalMutasi,
        template: tplBbn,
        allComponents: tplBbn.components,
      });
      // ceil(2_001_000 * 0.6 / 1000) * 1000 = 1_201_000; ceil(1_201_000 * 1.2 / 1000) * 1000 = 1_442_000
      assert.strictEqual(enginePkbBaruAmount, 1_442_000);
      assert.strictEqual(astPkbBaru.valid, true);
      assert.strictEqual(
        astPkbBaru.value,
        enginePkbBaruAmount,
        "AST a1.faktorWilayahPkbBaru stepped rounding must match engine PKB_BARU_BBN_MUTASI to exact rupiah"
      );
    });

    await t.test("2. P0 public_pricing_policy & transaction_default_policy strictly gated by APPROVED and exposed on Public API", async () => {
      // A. While PENDING_APPROVAL: public API preserves legacy compatibility & rejects Antar Saja
      const pendingRes = await fetch(
        `${baseUrl}/api/v1/public/pricing?serviceId=svc-perp-1th&samsatId=samsat-jakarta-timur&pkbDasar=1000000`
      );
      assert.strictEqual(pendingRes.status, 200);
      const pendingBody = (await pendingRes.json()) as any;
      assert.strictEqual(pendingBody.data.policyStatus?.publicPricingPolicy, "PENDING_APPROVAL");
      assert.strictEqual(pendingBody.data.policyStatus?.transactionDefaultPolicy, "PENDING_APPROVAL");
      assert.strictEqual(typeof pendingBody.data.baselineSource, "string");
      assert.strictEqual(pendingBody.data.isUnconfigured, false);

      const pendingPartialCourierRes = await fetch(
        `${baseUrl}/api/v1/public/pricing?serviceId=svc-perp-1th&samsatId=samsat-jakarta-timur&metodeLayanan=${encodeURIComponent("Antar Saja")}`
      );
      assert.strictEqual(pendingPartialCourierRes.status, 200);
      const pendingPartialBody = (await pendingPartialCourierRes.json()) as any;
      assert.strictEqual(
        pendingPartialBody.data.metodeLayanan,
        "Antar Jemput",
        "Pending policy must normalize 'Antar Saja' to legacy 'Antar Jemput' on Public API"
      );

      // B. Approve public_pricing_policy with separated Opsen + strict unconfigured block + partial courier methods
      dbSystemSettingsRepository.upsertSetting(
        "public_pricing_policy",
        {
          value: {
            configured: true,
            roundingPlacementPolicy: "SEPARATE_SAMSAT_AND_GRAND",
            includeOpsenInPkb: false,
            disableSwdklljWhenOpsenDisabled: false,
            allowUnconfiguredFallback: false,
            allowPartialCourierMethods: true,
          },
          approvalStatus: "APPROVED",
        },
        "test-svp"
      );

      const approvedPartialRes = await fetch(
        `${baseUrl}/api/v1/public/pricing?serviceId=svc-perp-1th&samsatId=samsat-jakarta-timur&metodeLayanan=${encodeURIComponent("Antar Saja")}&pkbDasar=1000000`
      );
      assert.strictEqual(
        approvedPartialRes.status,
        200,
        "Approved allowPartialCourierMethods=true must allow 'Antar Saja' on Public API"
      );
      const approvedPartialBody = (await approvedPartialRes.json()) as any;
      assert.strictEqual(approvedPartialBody.data.policyStatus?.publicPricingPolicy, "APPROVED");
      assert.strictEqual(approvedPartialBody.data.metodeLayanan, "Antar Saja");
      assert.ok(
        approvedPartialBody.data.estimasiOpsenPkb !== undefined,
        "Approved includeOpsenInPkb=false must expose separated estimasiOpsenPkb"
      );

      // C. Unconfigured service blocked when allowUnconfiguredFallback === false (APPROVED)
      db.prepare(`
        INSERT OR REPLACE INTO services (
          id, kode_layanan, nama_layanan, kategori,
          memerlukan_samsat_tujuan, deskripsi, status_aktif, urutan, requirements
        ) VALUES (
          'svc-unconfigured-2k', 'UNC2K', 'Layanan Belum Dikonfigurasi 2K', 'Perpanjangan',
          0, 'Test unconfigured', 1, 999, '[]'
        )
      `).run();

      const unconfiguredRes = await fetch(
        `${baseUrl}/api/v1/public/pricing?serviceId=svc-unconfigured-2k&samsatId=samsat-jakarta-timur`
      );
      assert.strictEqual(unconfiguredRes.status, 200);
      const unconfiguredBody = (await unconfiguredRes.json()) as any;
      assert.strictEqual(unconfiguredBody.data.isUnconfigured, true);
      assert.strictEqual(unconfiguredBody.data.estimasiBiayaJasa, 0);

      const unconfiguredOrderRes = await fetch(`${baseUrl}/api/v1/public/orders`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          serviceId: "svc-unconfigured-2k",
          samsatId: "samsat-jakarta-timur",
          wilayahSamsatAsal: "Jakarta Timur",
          metodeLayanan: "Datang Langsung",
          tipeKendaraan: "Mobil",
          customer: "Pemesan Uji 2K",
          nomorHP: "081234567890",
          nopol: "B 9999 UNK",
          catatan: "Uji block unconfigured",
        }),
      });
      assert.strictEqual(unconfiguredOrderRes.status, 422);
      const unconfiguredOrderBody = (await unconfiguredOrderRes.json()) as any;
      assert.strictEqual(unconfiguredOrderBody.error?.code, "UNCONFIGURED_TARIFF");

      // D. transaction_default_policy approved freeBbnLocked=false honors regional isBbn2ExemptDefault=false
      const bbnService = serviceRepository
        .getAll()
        .find((s) => s.id === "svc-bbn" || s.kode_layanan.toUpperCase() === "BBN");
      const jabarOffice = dbWilayahRepository
        .getAllSamsatOffices()
        .find((w) => String(w.nama_provinsi || "").toLowerCase().includes("jawa barat"));
      if (bbnService && jabarOffice) {
        const provRules = dbSystemSettingsRepository.getAllRegionalRules();
        const jabarBbnRule = provRules.find(
          (r) =>
            r.namaProvinsi.toLowerCase() === "jawa barat" &&
            (r.serviceSlug === "balik-nama" || r.serviceSlug === "ALL")
        );
        if (jabarBbnRule) {
          dbSystemSettingsRepository.updateRegionalRule(
            jabarBbnRule.id,
            { isBbn2ExemptDefault: false, bbn2NjkbRate: 0.01, approvalStatus: "APPROVED" },
            "test-svp"
          );
        }
        dbSystemSettingsRepository.upsertSetting(
          "transaction_default_policy",
          {
            value: {
              configured: true,
              freeBbnLocked: false,
              defaultProgramSamsat: "FREE BIAYA DENDA",
            },
            approvalStatus: "APPROVED",
          },
          "test-svp"
        );
        const estUnlockedBbn = calculatePublicOrderPricing({
          masterService: bbnService,
          officeAsal: jabarOffice,
          metodeLayanan: "Datang Langsung",
          tipeKendaraan: "Mobil",
          pkbDasar: 2_000_000,
          njkb: 200_000_000,
        });
        assert.ok(
          estUnlockedBbn.totalBiayaSamsat >= 2_000_000,
          "Approved freeBbnLocked=false with approved isBbn2ExemptDefault=false must include BBN NJKB in public calculation"
        );
      }

      // Reset modified policy settings back cleanly inside isolated DB
      dbSystemSettingsRepository.upsertSetting(
        "public_pricing_policy",
        {
          value: {
            configured: false,
            roundingPlacementPolicy: null,
            includeOpsenInPkb: null,
            disableSwdklljWhenOpsenDisabled: null,
            allowUnconfiguredFallback: null,
            allowPartialCourierMethods: null,
          },
          approvalStatus: "PENDING_APPROVAL",
        },
        "test-reset"
      );
      dbSystemSettingsRepository.upsertSetting(
        "transaction_default_policy",
        {
          value: {
            configured: false,
            freeBbnLocked: null,
            defaultProgramSamsat: null,
          },
          approvalStatus: "PENDING_APPROVAL",
        },
        "test-reset"
      );
    });

    await t.test("3. P1 Canonical Profit & COGS Consolidation across dbFinanceRepository & financeStore", () => {
      // Create order + invoice via canonical repo & compare updates against resolveCanonicalInvoiceProfitAndHold
      const ord = orderService.createOrder(
        {
          customer: "Customer Profit 2K",
          nomorHP: "081200002222",
          layanan: "Perpanjangan STNK",
          nopol: "B 2026 PRF",
          biayaJasa: 350_000,
          biayaSamsat: 1_000_000,
          totalEstimasi: 1_350_000,
          payment: {
            tipePembayaran: "Bayar di Awal",
            metodePembayaran: "Transfer Bank",
            totalBiaya: 1_350_000,
            dibayar: 675_000,
            buktiPembayaran: {
              fileName: "dp2k.jpg",
              fileType: "image",
              uploadedAt: new Date().toISOString(),
            },
          },
        },
        testAdmin
      );

      const invBefore = dbFinanceRepository.getInvoiceByOrderNo(ord.orderNo);
      assert.ok(invBefore, "Invoice must exist for order");

      // Update invoice with extra biayaLainnya + full payment
      dbFinanceRepository.updateInvoice(invBefore!.id as number, {
        dibayar: 1_350_000,
        terbayar: 1_350_000,
        biayaLainnya: 50_000,
        status: "Lunas" as any,
        isCostVerified: true,
        costVerificationStatus: "VERIFIED_MATCH" as any,
      });

      const invAfter = dbFinanceRepository.getInvoiceById(invBefore!.id as number)!;
      const expectedCanonical = resolveCanonicalInvoiceProfitAndHold({
        totalTagihan: invAfter.totalTagihan,
        verifiedPaid: Number(invAfter.dibayar ?? invAfter.terbayar ?? 0),
        biayaSamsat: Number(invAfter.biayaSamsat || 0),
        biayaLainnya: Number(invAfter.biayaLainnya || 0),
        isCostVerified: true,
        costVerificationStatus: "VERIFIED_MATCH",
      });
      assert.strictEqual(invAfter.profit, expectedCanonical.grossProfit);
      assert.strictEqual(invAfter.profitStatus, "REALIZED");
      assert.strictEqual(invAfter.profit, 300_000, "1.350.000 - (1.000.000 + 50.000) = 300.000");

      // Deficit / Hold Anomaly scenario via dbFinanceRepository.updateInvoice
      dbFinanceRepository.updateInvoice(invBefore!.id as number, {
        biayaSamsat: 1_500_000,
      });
      const invDeficit = dbFinanceRepository.getInvoiceById(invBefore!.id as number)!;
      assert.strictEqual(invDeficit.profitStatus, "HOLD_ANOMALY");
      assert.strictEqual(invDeficit.profit, 0, "Canonical HOLD_ANOMALY quarantines profit to 0 when biayaSamsat > totalTagihan");

      // financeStore addInvoice + updateInvoice parity (partial payment + biayaLainnya)
      const added = financeStore.addInvoice({
        orderNo: "ORD-2K-FS-001",
        invoice: "INV-2K-FS-001",
        customer: "Store Test 2K",
        nopol: "B 2222 STR",
        jenisLayanan: "Perpanjangan STNK",
        totalTagihan: 1_000_000,
        biayaSamsat: 700_000,
        biayaLainnya: 100_000,
        terbayar: 500_000,
        status: "Kurang" as any,
        isCostVerified: true,
        costVerificationStatus: "VERIFIED_MATCH" as any,
      });
      const expectedStorePartial = resolveCanonicalInvoiceProfitAndHold({
        totalTagihan: 1_000_000,
        verifiedPaid: 500_000,
        biayaSamsat: 700_000,
        biayaLainnya: 100_000,
        isCostVerified: true,
        costVerificationStatus: "VERIFIED_MATCH",
      });
      assert.strictEqual(
        added.profit,
        expectedStorePartial.grossProfit,
        "financeStore.addInvoice profit must match canonical alpha proportionality"
      );

      financeStore.updateInvoice(added.id, {
        terbayar: 1_000_000,
        status: "Lunas" as any,
        settlementCondition: "BALANCED",
      });
      const updatedStoreInv = financeStore.getInvoices().find((i) => i.id === added.id)!;
      assert.strictEqual(updatedStoreInv.profit, 200_000, "1.000.000 - (700.000 + 100.000) = 200.000");
      assert.strictEqual(updatedStoreInv.profitStatus, "REALIZED");
    });

    await t.test("4. P1 UI Editors, Pending Warnings, SSOT Source Contracts, & Legacy SQL Preservation", () => {
      const root = process.cwd();
      const ssotPanelSrc = fs.readFileSync(
        path.join(root, "src/app/components/settings/SystemSsotSettingsPanel.tsx"),
        "utf8"
      );
      assert.ok(ssotPanelSrc.includes("isBbn2ExemptDefault"), "Settings UI must edit isBbn2ExemptDefault");
      assert.ok(ssotPanelSrc.includes("roundUpPartialMonth"), "Settings UI must edit roundUpPartialMonth");
      assert.ok(ssotPanelSrc.includes("swdklljBbnFeeSplit"), "Settings UI must edit swdklljBbnFeeSplit");
      assert.ok(ssotPanelSrc.includes("public_pricing_policy"), "Settings UI must edit public_pricing_policy");
      assert.ok(ssotPanelSrc.includes("transaction_default_policy"), "Settings UI must edit transaction_default_policy");

      const kwitansiSrc = fs.readFileSync(
        path.join(root, "src/app/components/KwitansiA5Dialog.tsx"),
        "utf8"
      );
      const voucherSrc = fs.readFileSync(
        path.join(root, "src/app/components/VoucherRefundDialog.tsx"),
        "utf8"
      );
      assert.ok(kwitansiSrc.includes("PENDING APPROVAL SSOT"));
      assert.ok(voucherSrc.includes("PENDING APPROVAL SSOT"));

      const financeAddSrc = fs.readFileSync(
        path.join(root, "src/app/components/FinanceAddPage.tsx"),
        "utf8"
      );
      assert.strictEqual(
        financeAddSrc.includes('"Jakarta Timur" ? "DKI Jakarta"'),
        false,
        "FinanceAddPage must not hardcode Jakarta Timur -> DKI Jakarta branch"
      );

      // Legacy SQL tables were retired & archived in Phase 2P and must NOT be recreated by initializeSchema
      const legacyTables = db
        .prepare(
          "SELECT name FROM sqlite_master WHERE type='table' AND name IN ('biaya_layanan', 'harga_dasar_samsat', 'aturan_estimasi')"
        )
        .all() as Array<{ name: string }>;
      assert.strictEqual(legacyTables.length, 0, "Retired legacy tables must remain absent after Phase 2P");
    });
  } finally {
    server.close();
  }
});
