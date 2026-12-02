/**
 * AUD-01 Remediation Verification Suite
 * Admin SUN89 — Biro Jasa Management System
 *
 * Verifies all 7 mandatory scenarios:
 * 1. Empty DB -> browser PricingStore never injects dummy pricing
 * 2. API returns [] -> local state is cleared/unconfigured, zero stale/dummy cache
 * 3. API failure / non-200 / network error -> error/stale state exposed, zero dummy fallback
 * 4. Explicit Rp 0 tariff vs unconfigured tariff -> strictly distinguished
 * 5. Unconfigured tariff cannot be used for transactions as if valid
 * 6. Configured DB data persists accurately across refresh / API reload
 * 7. Backend master seeding inserts official catalog structure with zero dummy prices
 */

import test from "node:test";
import assert from "node:assert/strict";
import http from "node:http";
import fs from "node:fs";
import path from "node:path";
import { DatabaseSync } from "node:sqlite";
import { createApp } from "../server/src/app";
import { initializeSchema } from "../server/src/database/schema";
import { seedMasterData } from "../server/src/database/seed";
import { MASTER_PRICING_CATALOG } from "../src/domain/pricing/masterCatalog";
import { pricingStore } from "../src/app/data/pricingStore";
import { pricingRepository } from "../src/data/repositories/pricingRepository";
import { ApiPricingProvider } from "../src/data/api/apiPricingProvider";
import { getHargaDasarItem, hargaDasarMutasiKeluar } from "../src/app/data/pricingReference";
import type { IPricingDataProvider } from "../src/domain/pricing/types";

function startAppServer(): Promise<{ server: http.Server; baseUrl: string }> {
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
  assert.equal(res.status, 200);
  const body = (await res.json()) as any;
  return body.data.token;
}

function startStubServer(
  handler: (req: http.IncomingMessage, res: http.ServerResponse) => void
): Promise<{ server: http.Server; baseUrl: string }> {
  return new Promise((resolve) => {
    const server = http.createServer(handler);
    server.listen(0, () => {
      const addr = server.address();
      const port = typeof addr === "object" && addr ? addr.port : 0;
      resolve({ server, baseUrl: `http://localhost:${port}` });
    });
  });
}

test("AUD-01: PricingStore Auto-Seed & Fallback Remediation Verification", async (t) => {
  await t.test("1. Empty DB / Fresh Store -> PricingStore exposes zero dummy prices and unconfigured status", async () => {
    const stub = await startStubServer((req, res) => {
      res.setHeader("Content-Type", "application/json");
      if (req.url?.includes("/pricing/samsat-tariffs")) {
        res.end(JSON.stringify({ success: true, data: [] }));
        return;
      }
      if (req.url?.includes("/pricing/samsat")) {
        res.end(
          JSON.stringify({
            success: true,
            data: MASTER_PRICING_CATALOG.map((item) => ({
              ...item,
              basePrice: 0,
              biayaDasar: 0,
              isConfigured: false,
            })),
          })
        );
        return;
      }
      if (req.url?.includes("/pricing/services")) {
        res.end(JSON.stringify({ success: true, data: [] }));
        return;
      }
      if (req.url?.includes("/samsat/offices")) {
        res.end(JSON.stringify({ success: true, data: [] }));
        return;
      }
      res.statusCode = 404;
      res.end(JSON.stringify({ success: false }));
    });

    const prevToken = process.env.AUTH_TOKEN;
    try {
      process.env.AUTH_TOKEN = "test-stub-token";
      const provider = new ApiPricingProvider(`${stub.baseUrl}/api`);
      pricingRepository.setProvider(provider);
      await pricingStore.initFromApi();

      assert.equal(pricingStore.getBiayaLayananRows().length, 0, "Biaya Layanan rows must be empty when DB has none");
      assert.equal(
        pricingStore.getServiceFeeConfig("perpanjangan-1-tahun", "samsat-jakarta-timur"),
        undefined,
        "ServiceFeeConfig must be undefined when unconfigured"
      );
      assert.equal(pricingStore.hasConfiguredServiceFee("mutasi-antar-samsat", "samsat-depok"), false);

      const nationalItems = pricingStore.getNationalPricingItems();
      assert.equal(nationalItems.length, 29, "29 catalog items preserved");
      assert.ok(
        nationalItems.every((it) => it.isConfigured === false && (it.basePrice ?? 0) === 0),
        "Every catalog item must remain unconfigured (0, isConfigured: false)"
      );

      const eff = pricingStore.resolveEffectiveTariff("samsat-jakarta-timur", "mutasi-legalisir");
      assert.equal(eff.status, "NOT_CONFIGURED");
      assert.equal(eff.effectivePrice, null);
      assert.equal(getHargaDasarItem("mutasiKeluarLegalisir"), 0);
      assert.equal(hargaDasarMutasiKeluar.mutasiKeluarLegalisir, 0);
    } finally {
      process.env.AUTH_TOKEN = prevToken;
      await new Promise((resolve) => stub.server.close(resolve));
    }
  });

  await t.test("2. API returns empty arrays [] -> previously cached state is cleared (no stale/dummy data)", async () => {
    const prevToken = process.env.AUTH_TOKEN;
    process.env.AUTH_TOKEN = "test-stub-token";

    // Phase A: Populate store via valid API response
    const populatedStub = await startStubServer((req, res) => {
      res.setHeader("Content-Type", "application/json");
      if (req.url?.includes("/pricing/samsat-tariffs")) {
        res.end(JSON.stringify({ success: true, data: [] }));
        return;
      }
      if (req.url?.includes("/pricing/samsat")) {
        res.end(
          JSON.stringify({
            success: true,
            data: [
              { id: "mutasi-legalisir", code: "MK-01", name: "Legalisir", category: "Mutasi Keluar", basePrice: 65000, isConfigured: true, active: true },
            ],
          })
        );
        return;
      }
      if (req.url?.includes("/pricing/services")) {
        res.end(
          JSON.stringify({
            success: true,
            data: [
              {
                id: "perpanjangan-1-tahun:samsat-jakarta-timur",
                serviceId: "perpanjangan-1-tahun",
                serviceName: "Perpanjangan 1 Tahun",
                samsatId: "samsat-jakarta-timur",
                wilayah: "Jakarta Timur",
                biayaJasa: 250000,
                biayaAntarJemput: 50000,
                antarJemputEnabled: true,
              },
            ],
          })
        );
        return;
      }
      res.end(JSON.stringify({ success: true, data: [] }));
    });

    const emptyStub = await startStubServer((req, res) => {
      res.setHeader("Content-Type", "application/json");
      res.end(JSON.stringify({ success: true, data: [] }));
    });

    try {
      pricingRepository.setProvider(new ApiPricingProvider(`${populatedStub.baseUrl}/api`));
      await pricingStore.initFromApi();
      assert.equal(pricingStore.getBiayaLayananRows().length, 1);
      assert.ok(pricingStore.getServiceFeeConfig("perpanjangan-1-tahun", "samsat-jakarta-timur"));

      // Phase B: Backend now returns [] -> local store must clear cached rows
      pricingRepository.setProvider(new ApiPricingProvider(`${emptyStub.baseUrl}/api`));
      await pricingStore.initFromApi();
      assert.equal(pricingStore.getBiayaLayananRows().length, 0, "Empty API [] must clear biayaLayananRows");
      assert.equal(
        pricingStore.getServiceFeeConfig("perpanjangan-1-tahun", "samsat-jakarta-timur"),
        undefined,
        "Empty API [] must clear serviceConfigs"
      );
      assert.equal(pricingStore.getSamsatPrice("samsat-jakarta-timur", "mutasi-legalisir"), null);
    } finally {
      process.env.AUTH_TOKEN = prevToken;
      await Promise.all([
        new Promise((resolve) => populatedStub.server.close(resolve)),
        new Promise((resolve) => emptyStub.server.close(resolve)),
      ]);
    }
  });

  await t.test("3. API failure (HTTP 500 on /pricing/services or /pricing/samsat) -> error/stale visible, zero dummy fallback", async () => {
    const prevToken = process.env.AUTH_TOKEN;
    process.env.AUTH_TOKEN = "test-stub-token";

    const failingServicesStub = await startStubServer((req, res) => {
      res.setHeader("Content-Type", "application/json");
      if (req.url?.includes("/pricing/samsat-tariffs")) {
        res.statusCode = 500;
        res.end(JSON.stringify({ success: false, message: "Internal tariff failure" }));
        return;
      }
      if (req.url?.includes("/pricing/samsat")) {
        res.end(JSON.stringify({ success: true, data: [] }));
        return;
      }
      if (req.url?.includes("/pricing/services")) {
        res.statusCode = 500;
        res.end(JSON.stringify({ success: false, message: "DB unavailable" }));
        return;
      }
      res.end(JSON.stringify({ success: true, data: [] }));
    });

    try {
      const provider = new ApiPricingProvider(`${failingServicesStub.baseUrl}/api`);
      pricingRepository.setProvider(provider);
      await pricingStore.initFromApi();

      assert.ok(provider.getError() !== null, "ApiPricingProvider must capture non-200 /pricing/services error");
      assert.ok(pricingStore.getError() !== null, "PricingStore must expose error state on API failure");
      assert.equal(pricingStore.isStale(), true, "PricingStore must mark data as stale when fetch fails");
      assert.equal(pricingStore.getBiayaLayananRows().length, 0, "Must never fall back to dummy Biaya Layanan rows");
      assert.equal(getHargaDasarItem("mutasiKeluarLegalisir"), 0, "Must never fall back to dummy Samsat prices");
    } finally {
      process.env.AUTH_TOKEN = prevToken;
      await new Promise((resolve) => failingServicesStub.server.close(resolve));
    }
  });

  await t.test("3b. Partial API failure (/pricing/services HTTP 500 while /pricing/samsat & /pricing/samsat-tariffs return 200 []) preserves error & stale state", async () => {
    const prevToken = process.env.AUTH_TOKEN;
    process.env.AUTH_TOKEN = "test-stub-token";

    const partialFailStub = await startStubServer((req, res) => {
      res.setHeader("Content-Type", "application/json");
      if (req.url?.includes("/pricing/samsat-tariffs")) {
        res.statusCode = 200;
        res.end(JSON.stringify({ success: true, data: [] }));
        return;
      }
      if (req.url?.includes("/pricing/samsat")) {
        res.statusCode = 200;
        res.end(
          JSON.stringify({
            success: true,
            data: MASTER_PRICING_CATALOG.map((item) => ({
              ...item,
              basePrice: 0,
              biayaDasar: 0,
              isConfigured: false,
            })),
          })
        );
        return;
      }
      if (req.url?.includes("/pricing/services")) {
        res.statusCode = 500;
        res.end(JSON.stringify({ success: false, message: "Service pricing unavailable (HTTP 500)" }));
        return;
      }
      if (req.url?.includes("/samsat/offices")) {
        res.statusCode = 200;
        res.end(JSON.stringify({ success: true, data: [] }));
        return;
      }
      res.statusCode = 200;
      res.end(JSON.stringify({ success: true, data: [] }));
    });

    try {
      const provider = new ApiPricingProvider(`${partialFailStub.baseUrl}/api`);
      pricingRepository.setProvider(provider);
      await pricingStore.initFromApi();

      assert.ok(provider.getError() !== null, "ApiPricingProvider must preserve /pricing/services 500 error");
      assert.ok(
        pricingStore.getError() !== null && pricingStore.getError()!.includes("500"),
        `PricingStore must keep HTTP 500 error after /pricing/samsat-tariffs 200 [], got: ${pricingStore.getError()}`
      );
      assert.equal(pricingStore.isStale(), true, "PricingStore must remain stale during partial API failure");
      assert.equal(pricingStore.getBiayaLayananRows().length, 0, "Must never expose dummy rows on partial failure");
    } finally {
      process.env.AUTH_TOKEN = prevToken;
      await new Promise((resolve) => partialFailStub.server.close(resolve));
    }
  });

  await t.test("4. Explicit Rp 0 vs Unconfigured tariff are strictly distinguished", () => {
    const customProvider: IPricingDataProvider = {
      getSamsatItems: () => [
        {
          id: "mutasi-legalisir",
          code: "MK-01",
          name: "Legalisir",
          category: "Mutasi Keluar",
          basePrice: 0,
          isConfigured: true,
          active: true,
        },
        {
          id: "mutasi-hadir",
          code: "MK-02",
          name: "Hadir",
          category: "Mutasi Keluar",
          basePrice: 0,
          isConfigured: false,
          active: true,
        },
      ],
      getSamsatItemById: () => undefined,
      updateSamsatItem: () => true,
      addSamsatItem: () => { throw new Error("Unused"); },
      getServiceConfigs: () => [],
      subscribe: () => () => {},
      hasSynced: () => true,
    };

    pricingRepository.setProvider(customProvider);
    pricingStore.syncFromRepository({ skipOperationalFetch: true });

    const explicitZero = pricingStore.resolveEffectiveTariff("samsat-jakarta-timur", "mutasi-legalisir");
    assert.equal(explicitZero.status, "CONFIGURED_DEFAULT");
    assert.equal(explicitZero.effectivePrice, 0);
    assert.equal(explicitZero.isExplicitZero, true);

    const unconfigured = pricingStore.resolveEffectiveTariff("samsat-jakarta-timur", "mutasi-hadir");
    assert.equal(unconfigured.status, "NOT_CONFIGURED");
    assert.equal(unconfigured.effectivePrice, null);
    assert.equal(unconfigured.isExplicitZero, false);
  });

  await t.test("5. Unconfigured tariffs cannot execute calculations or transactions as if valid", async () => {
    // Ensure empty serviceConfigs
    const emptyProvider: IPricingDataProvider = {
      getSamsatItems: () => [],
      getSamsatItemById: () => undefined,
      updateSamsatItem: () => true,
      addSamsatItem: () => { throw new Error("Unused"); },
      getServiceConfigs: () => [],
      subscribe: () => () => {},
      hasSynced: () => true,
    };
    pricingRepository.setProvider(emptyProvider);
    pricingStore.syncFromRepository({ skipOperationalFetch: true });

    assert.equal(pricingStore.hasConfiguredServiceFee("Perpanjangan 1 Tahun", "Jakarta Timur"), false);
    assert.throws(
      () =>
        pricingStore.calculateOrderCost({
          serviceName: "Mutasi Antar Samsat",
          wilayahSamsat: "Jakarta Timur",
          metodeLayanan: "Antar Jemput",
          pkb: 1000000,
        }),
      /tidak ditemukan/i,
      "calculateOrderCost must reject unconfigured service fee config"
    );

    // UI guards present in BuatOrder.tsx
    const buatOrderSrc = fs.readFileSync(path.resolve("src/app/components/BuatOrder.tsx"), "utf8");
    assert.ok(buatOrderSrc.includes("hasUnconfiguredServiceFee"), "BuatOrder tracks unconfigured service fees");
    assert.ok(buatOrderSrc.includes("Tarif Biaya Layanan Belum Dikonfigurasi"), "BuatOrder renders explicit unconfigured banner");
    assert.ok(buatOrderSrc.includes("UNCONFIGURED_TARIFF"), "BuatOrder blocks submission with UNCONFIGURED_TARIFF error");

    // Backend order completeness guard when unconfigured item exists
    const { server, baseUrl } = await startAppServer();
    try {
      const token = await loginAsSvp(baseUrl);
      const res = await fetch(`${baseUrl}/api/orders`, {
        method: "POST",
        headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` },
        body: JSON.stringify({
          customer: "Test Unconfigured Guard",
          nomorHP: "081234567890",
          layanan: "Perpanjangan STNK Tahunan",
          nopol: "B 9999 AUD",
          biayaJasa: 100000,
          biayaAntarJemput: 25000,
          biayaSamsat: 535000,
          totalBiaya: 660000,
          costSnapshot: {
            completenessStatus: "COMPLETE", // attempt spoof
            hasUnconfiguredTariff: false,
            breakdown: [{ name: "Legalisir", nominal: null, status: "UNCONFIGURED", isConfigured: false }],
          },
        }),
      });
      assert.equal(res.status, 201);
      const created = ((await res.json()) as any)?.data;
      assert.equal(created.isCostVerified, false, "Order with unconfigured item cannot be marked verified");
      assert.equal(created.costCompletenessStatus, "PARTIAL_ESTIMATE");
    } finally {
      await new Promise((resolve) => server.close(resolve));
    }
  });

  await t.test("6. Configured DB tariffs persist consistently across fresh API provider reload", async () => {
    const { server, baseUrl } = await startAppServer();
    const prevToken = process.env.AUTH_TOKEN;

    try {
      process.env.AUTH_TOKEN = await loginAsSvp(baseUrl);

      const provider1 = new ApiPricingProvider(`${baseUrl}/api`);
      pricingRepository.setProvider(provider1);
      await pricingStore.initFromApi();

      // Configure National Standard, per-Samsat override, and Service Fee Config
      await pricingStore.updateNationalDefault("mutasi-cf", { basePrice: 80000, isConfigured: true });
      await pricingStore.setSamsatOverride("samsat-jakarta-timur", "mutasi-legalisir", 55000);
      await pricingStore.addBiayaLayananRow({
        serviceId: "perpanjangan-5-tahun",
        samsatId: "samsat-jakarta-timur",
        layanan: "Perpanjangan 5 Tahun",
        wilayah: "Jakarta Timur",
        biayaJasa: 500000,
        biayaJasaLengkap: 500000,
        jasaLengkapEnabled: true,
        biayaAntarJemput: 45000,
        antarJemputEnabled: true,
      });

      // Simulate full browser reload with brand-new ApiPricingProvider instance
      const freshProvider = new ApiPricingProvider(`${baseUrl}/api`);
      pricingRepository.setProvider(freshProvider);
      await pricingStore.initFromApi();

      const cfResolved = pricingStore.resolveEffectiveTariff("samsat-depok", "mutasi-cf");
      assert.equal(cfResolved.status, "CONFIGURED_DEFAULT");
      assert.equal(cfResolved.effectivePrice, 80000);

      const legOverride = pricingStore.resolveEffectiveTariff("samsat-jakarta-timur", "mutasi-legalisir");
      assert.equal(legOverride.status, "CONFIGURED_OVERRIDE");
      assert.equal(legOverride.effectivePrice, 55000);

      const svcCfg = pricingStore.getServiceFeeConfig("perpanjangan-5-tahun", "samsat-jakarta-timur");
      assert.ok(svcCfg, "Persisted service fee config must reload cleanly after refresh");
      assert.equal(svcCfg.biayaJasa, 500000);
      assert.equal(svcCfg.biayaAntarJemput, 45000);
    } finally {
      process.env.AUTH_TOKEN = prevToken;
      pricingRepository.setProvider(new ApiPricingProvider());
      await new Promise((resolve) => server.close(resolve));
    }
  });

  await t.test("7. Backend master seeding populates catalog metadata only with zero dummy prices", () => {
    const seedSrc = fs.readFileSync(path.resolve("server/src/database/seed.ts"), "utf8");
    assert.ok(!seedSrc.includes("pricingStore"), "server/src/database/seed.ts must NOT import frontend pricingStore");
    assert.ok(seedSrc.includes("MASTER_PRICING_CATALOG"), "seed.ts must import pure domain catalog");

    const memDb = new DatabaseSync(":memory:");
    initializeSchema(memDb);
    seedMasterData(memDb);

    const rows = memDb.prepare("SELECT id, biaya_dasar, biaya_dasar_r2, is_configured, data_json FROM samsat_pricing").all() as any[];
    assert.equal(rows.length, 29, "Seed must insert 29 official catalog entries");
    for (const r of rows) {
      assert.equal(r.biaya_dasar, 0, `${r.id} biaya_dasar must be 0 when seeded`);
      assert.equal(r.biaya_dasar_r2, null, `${r.id} biaya_dasar_r2 must be NULL when seeded`);
      assert.equal(r.is_configured, 0, `${r.id} is_configured must be 0 when seeded`);
      const parsed = JSON.parse(r.data_json);
      assert.equal(parsed.isConfigured, false);
      assert.equal(parsed.basePrice, 0);
    }
  });
});
