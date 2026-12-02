import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import http from "node:http";
import { createApp } from "../server/src/app";
import { db } from "../server/src/database/db";
import { initializeSchema } from "../server/src/database/schema";
import { dbSystemSettingsRepository } from "../server/src/repositories/dbSystemSettingsRepository";
import { dbOrderRepository } from "../server/src/repositories/dbOrderRepository";
import { calculatePublicOrderPricing } from "../server/src/utils/publicPricingEstimator";
import { serviceRepository } from "../server/src/repositories/dbServiceRepository";
import { dbWilayahRepository } from "../server/src/repositories/dbWilayahRepository";
import { estimationService } from "../server/src/services/estimationService";
import { calculateOverdueDuration, addDaysToIso } from "../src/domain/estimation/excelDateUtils";
import { calculateEstimation } from "../src/domain/estimation/estimationEngine";
import {
  getDefaultFormulaSpecForComponent,
  evaluateFormulaSpec,
} from "../src/domain/estimation/formulaBuilder";
import { computeGeneralRulesEstimationDerivedAmounts } from "../src/domain/order/generalCostVariables";
import { RegionalTaxRuleConfig } from "../src/domain/estimation/types";
import { systemSettingsStore } from "../src/app/data/systemSettingsStore";
import { generateDocumentSvgUrl } from "../src/app/utils/documentSvgGenerator";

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

async function loginAsSvp(baseUrl: string): Promise<string> {
  const res = await fetch(`${baseUrl}/api/auth/login`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ email: "svp@birojasa.com", password: "admin123" }),
  });
  assert.strictEqual(res.status, 200);
  const body = (await res.json()) as any;
  return body.data.token;
}

test("PHASE 2I FINAL SSOT CONSUMER MIGRATION & HARDCODE RETIREMENT SUITE (Isolated DB)", async (t) => {
  const { server, baseUrl } = await startTestServer();

  try {
    const svpToken = await loginAsSvp(baseUrl);
    initializeSchema(db);

    await t.test("1. All 10 Regional Tax Rule fields apply strictly when APPROVED and stay inactive when PENDING_APPROVAL", () => {
      assert.strictEqual(addDaysToIso("2026-09-28", 5), "2026-10-03");
      assert.deepStrictEqual(
        {
          years: calculateOverdueDuration("2026-09-28", "2026-10-01").years,
          months: calculateOverdueDuration("2026-09-28", "2026-10-01").months,
        },
        { years: 0, months: 1 },
        "Baseline DATEDIF behavior rounds 3 overdue days up to 1 month"
      );
      assert.deepStrictEqual(
        {
          years: calculateOverdueDuration("2026-09-28", "2026-10-01", { graceDays: 5 }).years,
          months: calculateOverdueDuration("2026-09-28", "2026-10-01", { graceDays: 5 }).months,
        },
        { years: 0, months: 0 },
        "Approved graceDays=5 prevents 3 overdue days from counting as overdue"
      );
      assert.deepStrictEqual(
        {
          years: calculateOverdueDuration("2026-08-28", "2026-10-01", { graceDays: 5 }).years,
          months: calculateOverdueDuration("2026-08-28", "2026-10-01", { graceDays: 5 }).months,
        },
        { years: 0, months: 1 },
        "1 month + 4 days late within graceDays=5 stays 1 month instead of bumping to 2"
      );
      assert.deepStrictEqual(
        {
          years: calculateOverdueDuration("2026-08-28", "2026-10-01", { roundUpPartialMonth: false }).years,
          months: calculateOverdueDuration("2026-08-28", "2026-10-01", { roundUpPartialMonth: false }).months,
        },
        { years: 0, months: 1 },
        "roundUpPartialMonth=false suppresses bumping partial extra days to next month"
      );

      const tpl = estimationService.getTemplateById("template-bbn-r4")!;
      assert.ok(tpl, "template-bbn-r4 must exist");

      const pendingRule: RegionalTaxRuleConfig = {
        id: "RULE-TEST-PENDING",
        kodeProvinsi: "32",
        namaProvinsi: "Jawa Barat",
        vehicleType: "Mobil",
        serviceSlug: "balik-nama",
        pkbSplitRatio: 0.5,
        pkbBaruMultiplier: 1.5,
        opsenPkbMultiplier: 0.8,
        bbn2NjkbRate: 0.02,
        bbn2PkbFallbackRatio: 0.75,
        isBbn2ExemptDefault: false,
        overdueMonthOffset: 4,
        graceDays: 10,
        roundUpPartialMonth: false,
        swdklljBbnFeeSplit: 0,
        approvalStatus: "PENDING_APPROVAL",
      };
      const approvedRule: RegionalTaxRuleConfig = {
        ...pendingRule,
        id: "RULE-TEST-APPROVED",
        approvalStatus: "APPROVED",
      };

      const estWithoutApproved = calculateEstimation(
        {
          pkbDasar: 2_000_000,
          njkb: 200_000_000,
          tanggalJatuhTempo: "2025-09-25",
          tanggalEstimasi: "2026-10-01",
          programSamsat: "NORMAL",
          freeBbn: false,
          wilayahAsal: "Bekasi",
          provinsiAsal: "Jawa Barat",
          approvedRegionalRule: pendingRule,
        },
        tpl
      );
      const estWithApproved = calculateEstimation(
        {
          pkbDasar: 2_000_000,
          njkb: 200_000_000,
          tanggalJatuhTempo: "2025-09-25",
          tanggalEstimasi: "2026-10-01",
          programSamsat: "NORMAL",
          freeBbn: false,
          wilayahAsal: "Bekasi",
          provinsiAsal: "Jawa Barat",
          approvedRegionalRule: approvedRule,
        },
        tpl
      );

      assert.strictEqual(estWithApproved.tahunTunggakan, 1);
      assert.strictEqual(
        estWithoutApproved.bulanTunggakan,
        1 + 1,
        "Pending rule preserves 1 overdue month + 1 Jabar BBN offset"
      );
      assert.strictEqual(
        estWithApproved.bulanTunggakan,
        0 + 4,
        "Approved graceDays=10 suppresses 6-day remainder month, leaving 0 + overdueMonthOffset(4)"
      );
      assert.notStrictEqual(estWithApproved.totalPkb, estWithoutApproved.totalPkb);
      assert.notStrictEqual(estWithApproved.totalEstimasi, estWithoutApproved.totalEstimasi);

      // AST BBN_POKOK honors bbn2NjkbRate + isBbn2ExemptDefault strictly when APPROVED
      const bbnRule = tpl.components.find((c) => c.ruleId === "BBN_POKOK");
      assert.ok(bbnRule, "tpl-r4-bbn must contain BBN_POKOK rule");
      const specWithApproved = getDefaultFormulaSpecForComponent(
        bbnRule!,
        tpl.serviceType,
        tpl.vehicleType,
        tpl
      );
      const astValApproved = evaluateFormulaSpec(specWithApproved, {
        pkbDasar: 2_000_000,
        tahunTunggakan: 0,
        bulanTunggakan: 0,
        bulanKalender: 0,
        tahunMasaBerlakuStnk: 0,
        hariMasaBerlakuStnk: 0,
        njkb: 200_000_000,
        isJabar: true,
        isFreePenalty: false,
        isFreeBbn: true,
        approvedRegionalRule: approvedRule,
        template: tpl,
        allComponents: tpl.components,
      });
      assert.strictEqual(astValApproved.valid, true);
      assert.strictEqual(
        astValApproved.value,
        4_000_000,
        "AST BBN_POKOK uses approved bbn2NjkbRate=0.02 & isBbn2ExemptDefault=false (200M * 0.02)"
      );

      // SWDKLLJ_TERTUNGGAK_BBN_MUTASI honors swdklljBbnFeeSplit when APPROVED
      const estSwdSplitZero = calculateEstimation(
        {
          pkbDasar: 2_000_000,
          tanggalJatuhTempo: "2024-09-01",
          tanggalEstimasi: "2026-10-01",
          programSamsat: "NORMAL",
          wilayahAsal: "Jakarta Timur",
          provinsiAsal: "DKI Jakarta",
          approvedRegionalRule: { ...approvedRule, swdklljBbnFeeSplit: 0 },
        },
        tpl
      );
      const estSwdSplitMinusOne = calculateEstimation(
        {
          pkbDasar: 2_000_000,
          tanggalJatuhTempo: "2024-09-01",
          tanggalEstimasi: "2026-10-01",
          programSamsat: "NORMAL",
          wilayahAsal: "Jakarta Timur",
          provinsiAsal: "DKI Jakarta",
          approvedRegionalRule: { ...approvedRule, swdklljBbnFeeSplit: -1 },
        },
        tpl
      );
      const swdZeroAmt =
        estSwdSplitZero.items.find(
          (i) => i.category === "SWDKLLJ" && (/tertunggak/i.test(i.name) || i.id.includes("tertunggak"))
        )?.amount ?? 0;
      const swdMinusAmt =
        estSwdSplitMinusOne.items.find(
          (i) => i.category === "SWDKLLJ" && (/tertunggak/i.test(i.name) || i.id.includes("tertunggak"))
        )?.amount ?? 0;
      assert.ok(
        swdZeroAmt > swdMinusAmt,
        `Approved swdklljBbnFeeSplit=0 (${swdZeroAmt}) must yield higher SWDKLLJ tertunggak than -1 (${swdMinusAmt})`
      );

      // computeGeneralRulesEstimationDerivedAmounts propagates approvedRegionalRule & provinces
      const tplWithPkbDefault = {
        ...tpl,
        components: tpl.components.map((c) =>
          c.category === "PKB" ? { ...c, defaultValue: 1_000_000 } : c
        ),
      };
      const generalDerivedDefault = computeGeneralRulesEstimationDerivedAmounts({
        template: tplWithPkbDefault,
        pkbDasar: 1_000_000,
        tanggalJatuhTempo: "2026-10-01",
        tanggalEstimasi: "2026-10-01",
        provinsiAsal: "Jawa Barat",
      });
      const generalDerivedWithRule = computeGeneralRulesEstimationDerivedAmounts({
        template: tplWithPkbDefault,
        pkbDasar: 1_000_000,
        tanggalJatuhTempo: "2026-10-01",
        tanggalEstimasi: "2026-10-01",
        provinsiAsal: "Jawa Barat",
        approvedRegionalRule: {
          ...approvedRule,
          pkbSplitRatio: 0.5,
          pkbBaruMultiplier: 1.5,
          opsenPkbMultiplier: 0.7,
        },
      });
      assert.notStrictEqual(
        generalDerivedWithRule.calculatedPkbForGeneral,
        generalDerivedDefault.calculatedPkbForGeneral
      );
      assert.strictEqual(
        generalDerivedWithRule.calculatedOpsenForGeneral,
        700_000,
        "computeGeneralRulesEstimationDerivedAmounts must propagate approved opsenPkbMultiplier=0.7"
      );
    });

    await t.test("2. DB SSOT operational defaults drive backend order fallback & public pricing exposes policyStatus/baselineSource", async () => {
      const origWilayah = dbSystemSettingsRepository.getStringSetting("default_samsat_wilayah").value || "Jakarta Timur";
      const origPublicPolicy = dbSystemSettingsRepository.getPolicySetting("public_pricing_policy");

      try {
        dbSystemSettingsRepository.upsertSetting(
          "default_samsat_wilayah",
          { value: "Depok", approvalStatus: "APPROVED" },
          "usr-test-2i"
        );

        const orderRes = await fetch(`${baseUrl}/api/orders`, {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            Authorization: `Bearer ${svpToken}`,
            "Idempotency-Key": "p2i-ssot-wilayah-01",
          },
          body: JSON.stringify({
            customer: "Customer SSOT Depok",
            namaPemilik: "Owner SSOT Depok",
            nomorHP: "081299990001",
            layanan: "Perpanjangan 1 Tahun",
            nopol: "B 2026 DEK",
            jenisKendaraan: "Mobil",
            tahunKendaraan: 2022,
            biayaJasa: 250000,
            biayaAntarJemput: 0,
          }),
        });
        assert.strictEqual(orderRes.status, 201);
        const created = ((await orderRes.json()) as any).data;
        assert.strictEqual(created.wilayahSamsatAsal, "Depok");
        assert.strictEqual(created.alamatPenjemputan?.kota, "Depok");

        const loadedOrder = dbOrderRepository.getByOrderNo(created.orderNo);
        assert.ok(loadedOrder);
        assert.strictEqual(loadedOrder!.wilayahSamsatAsal, "Depok");

        const unconfiguredSvc: any = {
          id: "svc-custom-unknown-2i",
          kode_layanan: "custom-unknown-2i",
          nama_layanan: "Custom Unknown 2I",
          kategori: "Lainnya",
          estimation_template_r4_id: null,
          estimation_template_r2_id: null,
        };
        const pubPending = calculatePublicOrderPricing({
          masterService: unconfiguredSvc,
          metodeLayanan: "Antar Jemput",
          tipeKendaraan: "Mobil",
        });
        assert.strictEqual(pubPending.baselineSource, "UNCONFIGURED_FALLBACK");
        assert.strictEqual(pubPending.policyStatus?.publicPricingPolicy, "PENDING_APPROVAL");
        assert.ok(pubPending.policyStatus?.pendingPolicies.includes("public_pricing_policy"));

        const perpService = serviceRepository.getById("svc-perp-1th")!;
        const officeDepok = dbWilayahRepository.getAllSamsatOffices().find((o) => o.wilayah === "Depok") || null;
        const pubStandard = calculatePublicOrderPricing({
          masterService: perpService,
          officeAsal: officeDepok,
          metodeLayanan: "Antar Jemput",
          tipeKendaraan: "Mobil",
          pkbDasar: 1_512_300,
        });
        assert.strictEqual(pubStandard.policyStatus?.publicPricingPolicy, "PENDING_APPROVAL");

        dbSystemSettingsRepository.upsertSetting(
          "public_pricing_policy",
          {
            value: {
              configured: true,
              roundingPlacementPolicy: "SEPARATE_SAMSAT_AND_GRAND",
              includeOpsenInPkb: true,
              disableSwdklljWhenOpsenDisabled: false,
              allowUnconfiguredFallback: false,
              allowPartialCourierMethods: true,
            },
            approvalStatus: "APPROVED",
          },
          "usr-test-2i"
        );
        const pubSeparate = calculatePublicOrderPricing({
          masterService: perpService,
          officeAsal: officeDepok,
          metodeLayanan: "Antar Jemput",
          tipeKendaraan: "Mobil",
          pkbDasar: 1_512_300,
        });
        assert.strictEqual(pubSeparate.policyStatus?.publicPricingPolicy, "APPROVED");
        assert.ok(!pubSeparate.policyStatus?.pendingPolicies.includes("public_pricing_policy"));
      } finally {
        dbSystemSettingsRepository.upsertSetting(
          "default_samsat_wilayah",
          { value: origWilayah, approvalStatus: "APPROVED" },
          "usr-test-2i-restore"
        );
        dbSystemSettingsRepository.upsertSetting(
          "public_pricing_policy",
          {
            value: origPublicPolicy.value || {
              configured: false,
              roundingPlacementPolicy: null,
              includeOpsenInPkb: null,
              disableSwdklljWhenOpsenDisabled: null,
              allowUnconfiguredFallback: null,
              allowPartialCourierMethods: null,
            },
            approvalStatus: origPublicPolicy.approvalStatus,
          },
          "usr-test-2i-restore"
        );
      }
    });

    await t.test("3. documentSvgGenerator & frontend consumers hydrate SSOT billing profile, refresh, and regional rules", () => {
      const svgUrl = generateDocumentSvgUrl(
        "INVOICE PENGURUSAN",
        "ORD-2I-001",
        "B 1234 SVG",
        "Customer SVG",
        "Tagihan uji"
      );
      const svgDecoded = decodeURIComponent(svgUrl);
      assert.ok(svgDecoded.includes("PENDING APPROVAL"), "SVG footer must disclose PENDING APPROVAL when billing profile is unapproved");

      const rootDir = path.resolve(".");
      const appSrc = fs.readFileSync(path.join(rootDir, "src/app/App.tsx"), "utf8");
      const kwitansiSrc = fs.readFileSync(path.join(rootDir, "src/app/components/KwitansiA5Dialog.tsx"), "utf8");
      const voucherSrc = fs.readFileSync(path.join(rootDir, "src/app/components/VoucherRefundDialog.tsx"), "utf8");
      const simSrc = fs.readFileSync(path.join(rootDir, "src/app/components/estimation/WorkspaceSimulationPanel.tsx"), "utf8");
      const buatOrderSrc = fs.readFileSync(path.join(rootDir, "src/app/components/BuatOrder.tsx"), "utf8");
      const financeAddSrc = fs.readFileSync(path.join(rootDir, "src/app/components/FinanceAddPage.tsx"), "utf8");

      assert.ok(appSrc.includes("systemSettingsStore.refresh()"));
      assert.ok(kwitansiSrc.includes("usePaymentMethods") && kwitansiSrc.includes("resolveInvoiceBillingProfile(paymentMethods)"));
      assert.ok(voucherSrc.includes("usePaymentMethods") && voucherSrc.includes("resolveInvoiceBillingProfile(paymentMethods)"));
      assert.ok(simSrc.includes("getApprovedRegionalRule") && simSrc.includes("approvedRegionalRule"));
      assert.ok(buatOrderSrc.includes("hasSettingsSynced") && buatOrderSrc.includes("approvedRegionalRule: approvedRuleForGeneral"));
      assert.ok(financeAddSrc.includes("useSystemSettings") && financeAddSrc.includes("getServiceStandard"));
      assert.ok(typeof systemSettingsStore.getApprovedRegionalRule === "function");
    });

    await t.test("4. Legacy SQL tables are retired on clean schema init with zero active operational write paths", () => {
      const tableNames = (
        db
          .prepare(
            "SELECT name FROM sqlite_master WHERE type='table' AND name IN ('biaya_layanan', 'harga_dasar_samsat', 'aturan_estimasi')"
          )
          .all() as Array<{ name: string }>
      ).map((r) => r.name);
      assert.deepStrictEqual(
        tableNames.sort(),
        [],
        "Phase 2P retirement: schema init must NOT re-create retired legacy tables"
      );

      const serverServicesDir = path.resolve("server/src/services");
      const serviceFiles = fs
        .readdirSync(serverServicesDir)
        .filter((f) => f.endsWith(".ts") && f !== "transactionResetService.ts");
      for (const file of serviceFiles) {
        const content = fs.readFileSync(path.join(serverServicesDir, file), "utf8");
        assert.ok(
          !/\b(INSERT\s+INTO|UPDATE|DELETE\s+FROM)\s+(biaya_layanan|harga_dasar_samsat|aturan_estimasi)\b/i.test(content),
          `Service '${file}' must have zero write queries to legacy tables`
        );
      }
    });
  } finally {
    server.close();
  }
});
