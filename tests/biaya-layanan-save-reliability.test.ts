import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import http from "node:http";
import { createApp } from "../server/src/app";
import { getDb } from "../server/src/database/db";
import { ApiPricingProvider } from "../src/data/api/apiPricingProvider";
import { pricingRepository } from "../src/data/repositories/pricingRepository";
import { pricingStore } from "../src/app/data/pricingStore";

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

test("Biaya Layanan - Simpan Tarif Samsat Reliability & Race/Zero/Duplicate-Samsat Regression Suite", async (t) => {
  const { server, baseUrl } = await startTestServer();
  const prevToken = process.env.AUTH_TOKEN;

  try {
    process.env.AUTH_TOKEN = await loginAsSvp(baseUrl);
    const apiProvider = new ApiPricingProvider(`${baseUrl}/api`);
    await apiProvider.initFromApi();
    pricingRepository.setProvider(apiProvider);
    await pricingStore.initFromApi();

    // Ensure clean isolated DB has baseline rows for tested services (post-AUD-01 no dummy fallback)
    for (const svcName of ["Perpanjangan 1 Tahun", "Duplikat STNK"]) {
      if (!pricingStore.getBiayaLayananRows().some((r) => r.layanan === svcName)) {
        await pricingStore.applyConfigToAllSamsats(
          svcName,
          {
            biayaJasaLengkap: 250000,
            jasaLengkapEnabled: true,
            biayaJasaNembak: 0,
            jasaNembakEnabled: false,
            biayaAntarJemput: 50000,
            antarJemputEnabled: true,
            components: {},
          },
          {
            applyBiayaLayanan: true,
            applyBiayaTambahan: true,
            applyKomponenSamsat: false,
            applyBiayaLainnya: false,
          },
          "OVERWRITE_ALL"
        );
      }
    }

    await t.test("1. Zero values (biayaAntarJemput=0, biayaJasa=0) persist instead of falling back to 50000", async () => {
      const targetRow = pricingStore
        .getBiayaLayananRows()
        .find((r) => r.layanan === "Perpanjangan 1 Tahun" && r.wilayah === "Jakarta Timur");
      assert.ok(targetRow, "Jakarta Timur row must exist");

      await pricingStore.updateBiayaLayananRow(targetRow.id, {
        ...targetRow,
        biayaJasa: 0,
        biayaJasaLengkap: 0,
        biayaJasaR4: 0,
        biayaAntarJemput: 0,
        antarJemputEnabled: true,
        antarJemputMode: "Antar Saja",
        opsenPkb: { nominal: 0, enabled: false },
        swdkllj: { nominal: 0, enabled: false },
      });

      const cfgInDb = getDb()
        .prepare("SELECT biaya_jasa, biaya_antar_jemput, data_json FROM service_pricing_configs WHERE id = ?")
        .get("perpanjangan-1-tahun:samsat-jakarta-timur") as any;
      assert.ok(cfgInDb, "Config row must exist in SQLite");
      assert.strictEqual(cfgInDb.biaya_jasa, 0, "SQLite biaya_jasa must persist as 0");
      assert.strictEqual(cfgInDb.biaya_antar_jemput, 0, "SQLite biaya_antar_jemput must persist as 0 (not 50000)");

      const parsedJson = JSON.parse(cfgInDb.data_json);
      assert.strictEqual(parsedJson.biayaAntarJemput, 0);
      assert.strictEqual(parsedJson.antarJemputMode, "Antar Saja");

      // Re-sync store from backend and verify row retains 0 and all non-nominal fields
      await pricingStore.initFromApi();
      const reloadedRow = pricingStore
        .getBiayaLayananRows()
        .find((r) => r.layanan === "Perpanjangan 1 Tahun" && r.wilayah === "Jakarta Timur");
      assert.ok(reloadedRow);
      assert.strictEqual(reloadedRow.biayaJasa, 0);
      assert.strictEqual(reloadedRow.biayaAntarJemput, 0);
      assert.strictEqual(reloadedRow.antarJemputMode, "Antar Saja");
      assert.strictEqual(reloadedRow.opsenPkb?.enabled, false);
    });

    await t.test("2. Consecutive update on the SAME row using original numeric ID still succeeds", async () => {
      const targetRow = pricingStore
        .getBiayaLayananRows()
        .find((r) => r.layanan === "Duplikat STNK" && r.wilayah === "Depok");
      assert.ok(targetRow);
      const originalId = targetRow.id;

      await pricingStore.updateBiayaLayananRow(originalId, {
        ...targetRow,
        biayaJasa: 390000,
        biayaJasaLengkap: 390000,
        biayaJasaR4: 390000,
        biayaAntarJemput: 45000,
      });

      // Simulate stale caller passing originalId on a second consecutive save
      await pricingStore.updateBiayaLayananRow(originalId, {
        ...targetRow,
        biayaJasa: 420000,
        biayaJasaLengkap: 420000,
        biayaJasaR4: 420000,
        biayaAntarJemput: 30000,
        pengurusanKhususEnabled: true,
        khususR4Enabled: true,
        biayaKhususR4: 600000,
        biayaLainnya: [
          { id: "bl-test-1", label: "Materai", nominal: 10000, enabled: true, includesInTotal: true },
        ],
      });

      // Reload & syncFromRepository must retain ALL updated fields (not just nominal)
      await pricingStore.initFromApi();
      const afterSync = pricingStore
        .getBiayaLayananRows()
        .find((r) => r.layanan === "Duplikat STNK" && r.wilayah === "Depok");
      assert.ok(afterSync);
      assert.strictEqual(afterSync.biayaJasaR4, 420000);
      assert.strictEqual(afterSync.biayaAntarJemput, 30000);
      assert.strictEqual(afterSync.pengurusanKhususEnabled, true);
      assert.strictEqual(afterSync.biayaLainnya?.length, 1);
      assert.strictEqual(afterSync.biayaLainnya[0].label, "Materai");
    });

    await t.test("3. Duplicate-wilayah Samsats (samsat-bandung vs samsat-bandung-3273) edit independently without collision", async () => {
      // Populate all 515 offices via batch replication so duplicate wilayah rows exist
      await pricingStore.applyConfigToAllSamsats(
        "Balik Nama",
        {
          biayaJasaLengkap: 1200000,
          biayaJasaR4: 1200000,
          biayaJasaR2: 500000,
          jasaR4Enabled: true,
          jasaR2Enabled: true,
          biayaKhususR4: 720000,
          biayaKhususR2: 300000,
          khususR4Enabled: false,
          khususR2Enabled: false,
          jasaLengkapEnabled: true,
          biayaJasaNembak: 720000,
          jasaNembakEnabled: false,
          biayaAntarJemput: 50000,
          antarJemputEnabled: true,
          nominalSwdkllj: 143000,
          swdklljEnabled: true,
        },
        {
          applyBiayaLayanan: true,
          applyBiayaTambahan: true,
          applyKomponenSamsat: false,
          applyBiayaLainnya: false,
        },
        "PRESERVE_EXISTING_CUSTOM"
      );
      await pricingStore.initFromApi();

      const bandungRows = pricingStore
        .getBiayaLayananRows()
        .filter((r) => r.layanan === "Balik Nama" && r.wilayah === "Bandung");
      assert.strictEqual(bandungRows.length, 2, "Must have both Bandung offices after 515 replication");

      const rowA = bandungRows.find((r) => r.samsatId === "samsat-bandung");
      const rowB = bandungRows.find((r) => r.samsatId === "samsat-bandung-3273");
      assert.ok(rowA && rowB, "Both samsat-bandung and samsat-bandung-3273 must expose distinct samsatId");

      // Edit ONLY samsat-bandung-3273
      await pricingStore.updateBiayaLayananRow(rowB.id, {
        ...rowB,
        biayaJasa: 1450000,
        biayaJasaLengkap: 1450000,
        biayaJasaR4: 1450000,
        biayaAntarJemput: 75000,
      });

      await pricingStore.initFromApi();
      const afterRows = pricingStore
        .getBiayaLayananRows()
        .filter((r) => r.layanan === "Balik Nama" && r.wilayah === "Bandung");
      const reloadedA = afterRows.find((r) => r.samsatId === "samsat-bandung");
      const reloadedB = afterRows.find((r) => r.samsatId === "samsat-bandung-3273");
      assert.strictEqual(reloadedA?.biayaJasaR4, 1200000, "samsat-bandung must stay untouched");
      assert.strictEqual(reloadedB?.biayaJasaR4, 1450000, "samsat-bandung-3273 must retain its edit");
      assert.strictEqual(reloadedB?.biayaAntarJemput, 75000);
    });

    await t.test("4. In-flight stale GET /api/pricing/services cannot overwrite newer PUT edit", async () => {
      const customProvider = new ApiPricingProvider(`${baseUrl}/api`);
      await customProvider.initFromApi();

      const origFetch = globalThis.fetch;
      let releaseDelayedGet!: () => void;
      const delayedGetGate = new Promise<void>((res) => {
        releaseDelayedGet = res;
      });
      let pausedServicesGet = false;

      globalThis.fetch = (async (input: any, init?: any) => {
        const url = typeof input === "string" ? input : input?.url || "";
        const method = (init?.method || "GET").toUpperCase();
        if (url.endsWith("/pricing/services") && method === "GET" && !pausedServicesGet) {
          pausedServicesGet = true;
          const realRes = await origFetch(input, init);
          await delayedGetGate;
          return realRes;
        }
        return origFetch(input, init);
      }) as any;

      try {
        // Start GET /pricing/services BEFORE PUT
        const initPromise = customProvider.initFromApi();
        await new Promise((r) => setTimeout(r, 80));

        // Perform PUT while GET is in-flight
        await customProvider.updateServicePricing("perpanjangan-1-tahun:samsat-jakarta-pusat", {
          serviceId: "perpanjangan-1-tahun",
          serviceName: "Perpanjangan 1 Tahun",
          samsatId: "samsat-jakarta-pusat",
          wilayah: "Jakarta Pusat",
          biayaJasa: 777000,
          biayaJasaR4: 777000,
          biayaAntarJemput: 25000,
        });

        // Now release old GET response (snapshot from BEFORE PUT)
        releaseDelayedGet();
        await initPromise;

        const cfg = customProvider
          .getServiceConfigs()
          .find((c) => c.id === "perpanjangan-1-tahun:samsat-jakarta-pusat");
        assert.ok(cfg, "Edited config must still exist after stale GET resolves");
        assert.strictEqual(cfg.biayaJasa, 777000, "Newer PUT value must not be overwritten by older in-flight GET");
        assert.strictEqual(cfg.biayaAntarJemput, 25000);
      } finally {
        globalThis.fetch = origFetch;
      }
    });

    await t.test("5. Failed PUT rolls back newly inserted optimistic serviceConfig & pricingStore row", async () => {
      const freshId = "tarik-berkas:samsat-jakarta-selatan";
      const customProvider = new ApiPricingProvider(`${baseUrl}/api`);
      await customProvider.initFromApi();
      pricingRepository.setProvider(customProvider);
      await pricingStore.initFromApi();

      // Simulate an unsaved local UI row (not yet persisted in ApiPricingProvider/service_pricing_configs)
      if (!pricingStore.getBiayaLayananRows().some((r) => r.layanan === "Tarik Berkas" && r.wilayah === "Jakarta Selatan")) {
        (pricingStore as any).biayaLayananRows.push({
          id: 990001,
          serviceId: "tarik-berkas",
          layanan: "Tarik Berkas",
          samsatId: "samsat-jakarta-selatan",
          wilayah: "Jakarta Selatan",
          biayaJasa: 350000,
          biayaJasaLengkap: 350000,
          biayaJasaR4: 350000,
          jasaLengkapEnabled: true,
          biayaAntarJemput: 50000,
          antarJemputEnabled: true,
          antarJemputMode: "Antar & Jemput",
          biayaLainnya: [],
        });
      }

      const row = pricingStore
        .getBiayaLayananRows()
        .find((r) => r.layanan === "Tarik Berkas" && r.wilayah === "Jakarta Selatan");
      assert.ok(row);
      const prevJasa = row.biayaJasa;

      const origFetch = globalThis.fetch;
      globalThis.fetch = (async (input: any, init?: any) => {
        const url = typeof input === "string" ? input : input?.url || "";
        const method = (init?.method || "GET").toUpperCase();
        if (url.includes("/pricing/services/") && method === "PUT") {
          return new Response(
            JSON.stringify({ success: false, error: { message: "Simulasi error server" } }),
            { status: 500, headers: { "Content-Type": "application/json" } }
          );
        }
        return origFetch(input, init);
      }) as any;

      try {
        await assert.rejects(
          () =>
            pricingStore.updateBiayaLayananRow(row.id, {
              ...row,
              biayaJasa: 999999,
              biayaJasaLengkap: 999999,
              biayaJasaR4: 999999,
            }),
          /Simulasi error server/
        );

        const staleInProvider = customProvider.getServiceConfigs().find((c) => c.id === freshId);
        assert.strictEqual(staleInProvider, undefined, "Failed new PUT must not leave unpersisted entry in ApiPricingProvider");

        const rowAfterFail = pricingStore
          .getBiayaLayananRows()
          .find((r) => r.layanan === "Tarik Berkas" && r.wilayah === "Jakarta Selatan");
        assert.strictEqual(rowAfterFail?.biayaJasa, prevJasa, "Row must roll back to previous nominal on failure");
      } finally {
        globalThis.fetch = origFetch;
      }
    });

    await t.test("6. BiayaLayanan UI guard contracts: isSavingSamsat & zero-preserving parseIntDraft", () => {
      const source = fs.readFileSync(path.resolve(process.cwd(), "src/app/components/BiayaLayanan.tsx"), "utf-8");
      const regionalSrc = fs.readFileSync(path.resolve(process.cwd(), "src/app/components/estimation/WorkspaceRegionalTariffPanels.tsx"), "utf-8");
      const modeBarSrc = fs.readFileSync(path.resolve(process.cwd(), "src/app/components/estimation/CategoryModeBar.tsx"), "utf-8");
      assert.match(source, /const\s+\[isSavingSamsat,\s*setIsSavingSamsat\]\s*=\s*useState\(false\);/);
      assert.match(regionalSrc, /isSaving=\{isSavingCategory\}[\s\S]*?onSave=\{onSaveCategory\}/);
      assert.match(modeBarSrc, /disabled=\{isSaving\}[\s\S]*?onClick=\{onSave\}/);
      assert.match(source, /if\s*\(!layanan\s*\|\|\s*isSavingStandard\s*\|\|\s*isSavingSamsat\)\s*return false;/);
      assert.ok(!source.includes("parseInt(samsatDraft.biayaJasaR4) || parseInt(samsatDraft.biayaJasaLengkap)"));
      assert.ok(!source.includes("parseInt(samsatDraft.biayaKhususR4) || parseInt(samsatDraft.biayaJasaNembak)"));
    });
  } finally {
    process.env.AUTH_TOKEN = prevToken;
    pricingRepository.setProvider(new ApiPricingProvider());
    (server as any).closeAllConnections?.();
    server.close();
  }
});
