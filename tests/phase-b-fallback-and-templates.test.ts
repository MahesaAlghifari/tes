import test, { before, after } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import http from "node:http";
import { createApp } from "../server/src/app";
import { estimationService } from "../server/src/services/estimationService";
import { dbEstimationRepository } from "../server/src/repositories/dbEstimationRepository";
import { dbFinanceRepository } from "../server/src/repositories/dbFinanceRepository";
import { pricingStore } from "../src/app/data/pricingStore";
import { pricingRepository, IPricingDataProvider } from "../src/data/repositories/pricingRepository";
import { calculateEstimation } from "../src/domain/estimation/estimationEngine";
import {
  DEFAULT_R2_MUTASI_AS_TEMPLATE,
  DEFAULT_R4_MUTASI_AS_TEMPLATE,
  DEFAULT_R4_MUTASI_LD_TEMPLATE,
} from "../src/domain/estimation/defaultTemplates";
import {
  buildOrderGeneralCostIntegration,
  createInitialGeneralCostFormState,
  resolveGeneralCostRulesForVehicle,
} from "../src/domain/order/generalCostVariables";

const BUAT_ORDER_PATH = path.resolve(process.cwd(), "src/app/components/BuatOrder.tsx");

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
  authToken = ((await loginRes.json()) as any).data.token;
});

after(() => {
  server?.close();
});

test("PHASE B: Fallback R2/R4, includesInTotal, OPSEN vs SWDKLLJ, Non-Tax Isolation, Mutasi Rules & Step 2 Parity (Isolated DB)", async (t) => {
  await t.test("B1. calculateOrderCost respects R2 vs R4 fees & components, includesInTotal, and separates OPSEN PKB from SWDKLLJ", () => {
    const prevProvider = (pricingRepository as any).provider;
    const mockProvider: IPricingDataProvider = {
      getSamsatItems: () => [
        {
          id: "mk-01",
          code: "MK-01",
          name: "Cek Fisik",
          category: "Mutasi Keluar",
          basePrice: 120000,
          basePriceR2: 75000,
          active: true,
          activeR2: true,
        } as any,
      ],
      getSamsatItemById: (id) =>
        id === "mk-01"
          ? ({
              id: "mk-01",
              code: "MK-01",
              name: "Cek Fisik",
              category: "Mutasi Keluar",
              basePrice: 120000,
              basePriceR2: 75000,
              active: true,
              activeR2: true,
            } as any)
          : undefined,
      updateSamsatItem: () => true,
      addSamsatItem: () => {
        throw new Error("Unused");
      },
      getServiceConfigs: () => [
        {
          id: "cfg-duplikat-jkt",
          serviceId: "duplikat-stnk",
          serviceName: "Duplikat STNK",
          samsatId: "samsat-jakarta-timur",
          wilayah: "Jakarta Timur",
          biayaJasa: 400000,
          biayaJasaR4: 400000,
          biayaJasaR2: 225000,
          jasaR4Enabled: true,
          jasaR2Enabled: true,
          antarJemputEnabled: true,
          biayaAntarJemput: 50000,
          opsenPkb: {
            enabled: false,
            enabledR2: false,
            nominal: 0,
            nominalR2: 0,
            isGeneralNominalConfigured: false,
          },
          components: [
            {
              pricingItemId: "mk-01",
              enabled: true,
              enabledR2: false,
              required: false,
            },
          ],
          biayaLainnya: [
            { id: "bl-inc", label: "Legalisir", nominal: 40000, enabled: true, includesInTotal: true },
            { id: "bl-exc", label: "Catatan Non-Total", nominal: 90000, enabled: true, includesInTotal: false },
          ],
          active: true,
        } as any,
      ],
      subscribe: () => () => {},
      hasSynced: () => true,
    };

    pricingRepository.setProvider(mockProvider);
    pricingStore.syncFromRepository({ skipOperationalFetch: true });

    try {
      // 1) R4 (Mobil): jasa 400k + mk-01 120k + courier 50k + bl-inc 40k (bl-exc excluded!) + opsenPkb 0 (disabled) + swdkllj 35k (MUST STAY INDEPENDENT!)
      const r4Calc = pricingStore.calculateOrderCost({
        serviceId: "duplikat-stnk",
        serviceName: "Duplikat STNK",
        samsatId: "samsat-jakarta-timur",
        metodeLayanan: "Antar Jemput",
        vehicleType: "Mobil",
        pkb: 0,
        opsenPkb: 77000, // OPSEN disabled in config -> must be 0
        swdkllj: 35000,  // SWDKLLJ must NOT be suppressed by disabled OPSEN!
      });
      assert.strictEqual(r4Calc.biayaJasa, 400000);
      assert.strictEqual(r4Calc.opsenPkb, 0);
      assert.strictEqual(r4Calc.swdkllj, 35000);
      assert.strictEqual(r4Calc.biayaSamsat, 120000 + 35000);
      assert.strictEqual(r4Calc.totalEstimasi, 400000 + 120000 + 50000 + 40000 + 35000);
      assert.strictEqual(
        r4Calc.breakdown.some((b) => b.itemId === "bl-exc"),
        false,
        "biayaLainnya with includesInTotal === false must not inflate breakdown/total"
      );

      // 2) R2 (Motor): jasaR2 225k + mk-01 DISABLED for R2 (`enabledR2: false`) + courier 0 + bl-inc 40k + swdkllj 0
      const r2Calc = pricingStore.calculateOrderCost({
        serviceId: "duplikat-stnk",
        serviceName: "Duplikat STNK",
        samsatId: "samsat-jakarta-timur",
        metodeLayanan: "Datang Langsung",
        vehicleType: "Motor",
        pkb: 0,
        opsenPkb: 0,
        swdkllj: 0,
      });
      assert.strictEqual(r2Calc.biayaJasa, 225000);
      assert.strictEqual(r2Calc.biayaSamsat, 0);
      assert.strictEqual(r2Calc.opsenPkb, 0);
      assert.strictEqual(r2Calc.swdkllj, 0);
      assert.strictEqual(r2Calc.totalEstimasi, 225000 + 40000);
    } finally {
      if (prevProvider) {
        pricingRepository.setProvider(prevProvider);
        pricingStore.syncFromRepository({ skipOperationalFetch: true });
      }
    }
  });

  await t.test("B2. Non-tax services (Tarik Berkas, Duplikat STNK, Lainnya) do NOT inherit annual SWDKLLJ (143k/35k) fallback", () => {
    // Non-template rule resolution (template = null) keeps SWDKLLJ UNCONFIGURED
    const nonTaxRules = resolveGeneralCostRulesForVehicle({
      vehicleType: "Mobil",
      template: null,
      opsenPkbFallbackNominal: 0,
      opsenPkbFallbackEnabled: false,
      isOpsenEnabledInPricing: true,
    });
    assert.strictEqual(nonTaxRules.swdkllj.status, "UNCONFIGURED");
    assert.strictEqual(nonTaxRules.swdkllj.configuredAmount, null);
    assert.strictEqual(nonTaxRules.penerbitanStnk.status, "UNCONFIGURED");
    assert.strictEqual(nonTaxRules.bbnkb.status, "UNCONFIGURED");

    const fields = createInitialGeneralCostFormState(nonTaxRules);
    const integration = buildOrderGeneralCostIntegration({
      vehicleType: "Mobil",
      template: null,
      formFields: fields,
      rules: nonTaxRules,
      baseBreakdown: [
        {
          itemId: "fee-jasa",
          code: "FEE-JASA",
          name: "Biaya Jasa Duplikat STNK",
          amount: 350000,
          category: "Jasa",
          source: "BiayaLayanan",
          isRequired: true,
        },
      ],
    });
    assert.strictEqual(integration.samsatDelta, 0);
    assert.strictEqual(integration.snapshotValues.swdkllj, 0);
    assert.strictEqual(integration.breakdown.some((b) => b.variableKey === "swdkllj"), false);

    // Check BuatOrder.tsx does NOT fall back to DEFAULT_R4/R2_ANNUAL_TEMPLATE for activeGeneralTemplate
    const src = fs.readFileSync(BUAT_ORDER_PATH, "utf8");
    const activeTplStart = src.indexOf("const activeGeneralTemplateId = resolveEstimationTemplateId");
    const activeTplSlice = src.slice(activeTplStart, activeTplStart + 300);
    assert.doesNotMatch(activeTplSlice, /DEFAULT_R[24]_ANNUAL_TEMPLATE/);
    assert.doesNotMatch(src, /disableLegacySwdkllj/);
  });

  await t.test("B3. Mutasi Mobil calculates overdue Denda PKB & R2 Mutasi AS calculates Jabar OPSEN PKB (including DB read hydration)", () => {
    // Verify canonical templates compute Denda PKB on Mobil Mutasi & OPSEN PKB on R2 Mutasi AS
    const r4MutasiAs = calculateEstimation(
      {
        pkbDasar: 2000000,
        tanggalJatuhTempo: "2025-09-01",
        tanggalEstimasi: "2026-11-28",
        programSamsat: "NORMAL",
        kondisiBerkas: "LENGKAP",
        freeBbn: true,
        wilayahAsal: "Jakarta Timur",
        wilayahTujuan: "Depok",
      },
      DEFAULT_R4_MUTASI_AS_TEMPLATE
    );
    assert.ok(r4MutasiAs.totalDendaPkb > 0, `Mutasi AS Mobil overdue PKB must have denda > 0, got ${r4MutasiAs.totalDendaPkb}`);
    const r4DendaItem = r4MutasiAs.items.find((i) => i.id === "denda-pkb");
    assert.ok(r4DendaItem && r4DendaItem.amount > 0);

    const r4MutasiLd = calculateEstimation(
      {
        pkbDasar: 2000000,
        tanggalJatuhTempo: "2025-09-01",
        tanggalEstimasi: "2026-11-28",
        programSamsat: "NORMAL",
        kondisiBerkas: "LENGKAP",
        freeBbn: true,
        wilayahAsal: "Jakarta Timur",
        wilayahTujuan: "Bekasi",
      },
      DEFAULT_R4_MUTASI_LD_TEMPLATE
    );
    assert.ok(r4MutasiLd.totalDendaPkb > 0, `Mutasi LD Mobil overdue PKB must have denda > 0, got ${r4MutasiLd.totalDendaPkb}`);

    const r2MutasiAsJabar = calculateEstimation(
      {
        pkbDasar: 500000,
        tanggalJatuhTempo: "2027-01-01",
        tanggalEstimasi: "2026-11-28",
        programSamsat: "NORMAL",
        kondisiBerkas: "LENGKAP",
        freeBbn: true,
        wilayahAsal: "Jakarta Timur",
        wilayahTujuan: "Bogor",
      },
      DEFAULT_R2_MUTASI_AS_TEMPLATE
    );
    const opsenItem = r2MutasiAsJabar.items.find((i) => i.id === "opsen-pkb");
    // ceil(500k * 0.4, 1000) = 200k; ceil(200k * 1.2, 1000) = 240k
    assert.strictEqual(opsenItem?.amount, 240000, "R2 Mutasi AS to Jabar must compute 40% * 1.2 OPSEN PKB");

    // Verify EstimationService read-only hydration appends missing denda-pkb / opsen-pkb if an older DB row lacks them, without DB mutation
    const legacyMutasiR4 = JSON.parse(JSON.stringify(DEFAULT_R4_MUTASI_AS_TEMPLATE));
    legacyMutasiR4.components = legacyMutasiR4.components.filter((c: any) => c.id !== "denda-pkb");
    dbEstimationRepository.saveTemplate(legacyMutasiR4);
    const hydratedR4 = estimationService.getTemplateById("template-mutasi-as-r4");
    assert.ok(hydratedR4.components.some((c) => c.id === "denda-pkb"));

    const legacyMutasiR2 = JSON.parse(JSON.stringify(DEFAULT_R2_MUTASI_AS_TEMPLATE));
    legacyMutasiR2.components = legacyMutasiR2.components.filter((c: any) => c.id !== "opsen-pkb");
    dbEstimationRepository.saveTemplate(legacyMutasiR2);
    const hydratedR2 = estimationService.getTemplateById("template-mutasi-as-r2");
    assert.ok(hydratedR2.components.some((c) => c.id === "opsen-pkb"));
  });

  await t.test("B4. Step 2 renders full ADMIN items + non-duplicated fallback summary & keeps isCostVerified = true on creation", () => {
    const src = fs.readFileSync(BUAT_ORDER_PATH, "utf8");
    // R4 & R2 baseSamsatCostTotal use full adminSamsatAmount (not just cetakSkpAmount)
    assert.match(src, /const adminSamsatAmount = r4Result\.items/);
    assert.match(src, /const adminSamsatAmountR2 = r2Result\.items/);
    // Step 2 Group 3 maps all active ADMIN items
    assert.match(src, /cost\.r4Result\.items \|\| \[\]\)\s*\.filter/);
    assert.match(src, /cost\.r2Result\.items \|\| \[\]\)\s*\.filter/);
    // Fallback Step 2 does not repeat "Estimasi Pokok PKB:" below breakdown
    assert.doesNotMatch(src, /Estimasi Pokok PKB:/);
    assert.match(src, /Subtotal Biaya Layanan &amp; Operasional:/);
  });

  await t.test("B5. Non-tax order (Duplikat STNK) without Samsat components persists cleanly with isCostVerified = true", async () => {
    const uniqueSuffix = Date.now().toString().slice(-5);
    const res = await fetch(`${baseUrl}/api/orders`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${authToken}`,
      },
      body: JSON.stringify({
        customer: `Non Pajak Verified ${uniqueSuffix}`,
        namaPemilik: `Non Pajak Verified ${uniqueSuffix}`,
        nomorHP: "081277776666",
        layanan: "Duplikat STNK",
        serviceId: "svc-duplikat-stnk",
        metodeLayanan: "Datang Langsung",
        jenisKendaraan: "Motor",
        tahunKendaraan: "2024",
        nopol: `B ${uniqueSuffix.slice(0, 4)} DUP`,
        wilayahSamsatAsal: "Jakarta Timur",
        samsatAsalId: "samsat-jakarta-timur",
        pkbBerlakuSd: "2027-01-01",
        nominalPkbTerakhir: 0,
        nominalSwdkllj: 0,
        biayaJasa: 250000,
        biayaSamsat: 0,
        biayaAntarJemput: 0,
        biayaLainnya: 0,
        pkb: 0,
        swdkllj: 0,
        dendaSwdkllj: 0,
        totalEstimasi: 250000,
        costBreakdown: [
          {
            itemId: "fee-jasa",
            code: "FEE-JASA",
            name: "Biaya Jasa Duplikat STNK",
            amount: 250000,
            category: "Jasa",
            source: "BiayaLayanan",
            isRequired: true,
          },
        ],
        costSnapshot: {
          serviceId: "svc-duplikat-stnk",
          serviceName: "Duplikat STNK",
          samsatId: "samsat-jakarta-timur",
          samsatName: "Jakarta Timur",
          metodeLayanan: "Datang Langsung",
          biayaJasa: 250000,
          biayaSamsat: 0,
          biayaAntarJemput: 0,
          biayaLainnya: 0,
          isExplicitZero: true,
          totalEstimasi: 250000,
          breakdown: [
            {
              itemId: "fee-jasa",
              code: "FEE-JASA",
              name: "Biaya Jasa Duplikat STNK",
              amount: 250000,
              category: "Jasa",
              source: "BiayaLayanan",
              isRequired: true,
            },
          ],
          createdAt: "2026-11-28T09:00:00.000Z",
        },
        payment: {
          tipePembayaran: "Bayar di Akhir",
          metodePembayaran: "",
          totalBiaya: 250000,
          dibayar: 0,
          kurang: 250000,
          statusPembayaran: "Belum Lunas",
        },
      }),
    });

    const body = (await res.json()) as any;
    assert.strictEqual(res.status, 201, `Expected 201, got ${res.status}: ${JSON.stringify(body)}`);
    const created = body.data;
    assert.strictEqual(created.isCostVerified, true);
    assert.strictEqual(created.swdkllj, 0);
    assert.strictEqual(created.totalEstimasi, 250000);

    const invoice = dbFinanceRepository.getInvoiceByOrderNo(created.orderNo);
    assert.ok(invoice);
    assert.strictEqual(invoice.costVerificationStatus, "DEFINITIVE");
    assert.strictEqual(invoice.isDraftEstimate, false);
  });
});
