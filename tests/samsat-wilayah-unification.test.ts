/**
 * Tahap 7 (Kategori 1) — Samsat & Wilayah Administratif Unification Tests
 * Verifies:
 * 1. Zero static 514 fallback on uninitialized or failed API responses
 * 2. ApiPricingProvider hydrates /api/wilayah, /api/wilayah/provinces, /api/samsat/offices
 * 3. Empty DB returns empty lists cleanly without injecting dummy items
 * 4. DbWilayahRepository & seed idempotency preserve kode_kabupaten_kota & samsat relations
 */

import test from "node:test";
import assert from "node:assert/strict";
import http from "node:http";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { seedMasterData } from "../server/src/database/seed";
import { initDatabase, closeDb } from "../server/src/database/db";
import { dbWilayahRepository } from "../server/src/repositories/dbWilayahRepository";
import { MASTER_PRICING_CATALOG } from "../src/domain/pricing/masterCatalog";
import { ApiPricingProvider } from "../src/data/api/apiPricingProvider";
import { pricingRepository } from "../src/data/repositories/pricingRepository";
import { pricingStore } from "../src/app/data/pricingStore";

function startStubServer(
  handler: (req: http.IncomingMessage, res: http.ServerResponse) => void
): Promise<{ server: http.Server; baseUrl: string }> {
  return new Promise((resolve) => {
    const server = http.createServer(handler);
    server.listen(0, () => {
      const addr = server.address();
      const port = typeof addr === "object" && addr ? addr.port : 0;
      resolve({ server, baseUrl: `http://127.0.0.1:${port}` });
    });
  });
}

test("Samsat & Wilayah Administratif Unification (No Fallback + API SSOT)", async (t) => {
  await t.test("1. Happy path: hydrates wilayah, provinces, and samsat offices from API", async () => {
    const prevProvider = pricingRepository.getProvider();
    const prevAuthToken = process.env.AUTH_TOKEN;

    const sampleWilayah = [
      {
        kode_kabupaten_kota: "31.75",
        kode_provinsi: "31",
        nama_provinsi: "Daerah Khusus Ibukota Jakarta",
        nama_kabupaten_kota: "Kota Administrasi Jakarta Timur",
        jenis_wilayah: "Kota" as const,
        status_aktif: true,
        sumber_referensi: "Keputusan Menteri Dalam Negeri Nomor 300.2.2-2138 Tahun 2025",
        tahun_referensi: 2025,
        samsatCount: 1,
        hasConfiguredSamsat: true,
        statusKonfigurasi: "Terkonfigurasi" as const,
        samsatOffices: [
          {
            id: "samsat-jakarta-timur",
            name: "Samsat Jakarta Timur",
            wilayah: "Jakarta Timur",
            kode_kabupaten_kota: "31.75",
            is_verified: true,
            status_aktif: true,
          },
        ],
      },
      {
        kode_kabupaten_kota: "32.73",
        kode_provinsi: "32",
        nama_provinsi: "Jawa Barat",
        nama_kabupaten_kota: "Kota Bandung",
        jenis_wilayah: "Kota" as const,
        status_aktif: true,
        sumber_referensi: "Keputusan Menteri Dalam Negeri Nomor 300.2.2-2138 Tahun 2025",
        tahun_referensi: 2025,
        samsatCount: 0,
        hasConfiguredSamsat: false,
        statusKonfigurasi: "Belum Dikonfigurasi" as const,
        samsatOffices: [],
      },
    ];

    const sampleProvinces = [
      {
        kode_provinsi: "31",
        nama_provinsi: "Daerah Khusus Ibukota Jakarta",
        total_kabupaten_kota: 1,
        total_kabupaten: 0,
        total_kota: 1,
        total_samsat: 1,
      },
      {
        kode_provinsi: "32",
        nama_provinsi: "Jawa Barat",
        total_kabupaten_kota: 1,
        total_kabupaten: 0,
        total_kota: 1,
        total_samsat: 0,
      },
    ];

    const sampleOffices = [
      {
        id: "samsat-jakarta-timur",
        name: "Samsat Jakarta Timur",
        wilayah: "Jakarta Timur",
        alamat: "Jl. Raya Pondok Gede",
        kode_kabupaten_kota: "31.75",
        nama_provinsi: "Daerah Khusus Ibukota Jakarta",
        is_verified: true,
        status_aktif: true,
      },
    ];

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
        res.end(JSON.stringify({ success: true, data: sampleOffices }));
        return;
      }
      if (req.url?.includes("/wilayah/provinces")) {
        res.end(
          JSON.stringify({
            success: true,
            meta: { total: sampleProvinces.length, sumber: "Kepmendagri Test", tahun: 2025 },
            data: sampleProvinces,
          })
        );
        return;
      }
      if (req.url?.includes("/wilayah")) {
        res.end(
          JSON.stringify({
            success: true,
            meta: { total: sampleWilayah.length, sumber: "Kepmendagri Test", tahun: 2025 },
            data: sampleWilayah,
          })
        );
        return;
      }
      res.statusCode = 404;
      res.end(JSON.stringify({ success: false }));
    });

    try {
      process.env.AUTH_TOKEN = "test-token";
      const provider = new ApiPricingProvider(stub.baseUrl);
      pricingRepository.setProvider(provider);
      await pricingStore.initFromApi();

      assert.equal(pricingStore.getError(), null);
      assert.equal(pricingStore.getWilayahError(), null);
      assert.equal(pricingStore.getSamsats().length, 1);
      assert.equal(pricingStore.getSamsats()[0].id, "samsat-jakarta-timur");
      assert.equal(pricingStore.getProvinces().length, 2);
      assert.equal(pricingStore.getWilayahAdministratifList().length, 2);
      assert.equal(pricingStore.getWilayahByKode("31.75")?.nama_kabupaten_kota, "Kota Administrasi Jakarta Timur");
      assert.equal(pricingStore.getWilayahByProvinsi("32").length, 1);
      assert.equal(pricingStore.findWilayahByName("Bandung")?.kode_kabupaten_kota, "32.73");
      assert.equal(pricingStore.getWilayahMetadata()?.sumber, "Kepmendagri Test");

      const overview = pricingStore.getWilayahOverview({ status: "configured" });
      assert.equal(overview.length, 1);
      assert.equal(overview[0].kode, "31.75");
    } finally {
      if (prevAuthToken === undefined) delete process.env.AUTH_TOKEN;
      else process.env.AUTH_TOKEN = prevAuthToken;
      pricingRepository.setProvider(prevProvider);
      pricingStore.syncFromRepository({ skipOperationalFetch: true });
      await new Promise<void>((resolve) => stub.server.close(() => resolve()));
    }
  });

  await t.test("2. API /wilayah failure (HTTP 500) clears wilayah data and exposes error without 514 fallback", async () => {
    const prevProvider = pricingRepository.getProvider();
    const prevAuthToken = process.env.AUTH_TOKEN;

    const stub = await startStubServer((req, res) => {
      res.setHeader("Content-Type", "application/json");
      if (req.url?.includes("/pricing/samsat-tariffs") || req.url?.includes("/pricing/services")) {
        res.end(JSON.stringify({ success: true, data: [] }));
        return;
      }
      if (req.url?.includes("/pricing/samsat")) {
        res.end(JSON.stringify({ success: true, data: [] }));
        return;
      }
      if (req.url?.includes("/samsat/offices")) {
        res.end(JSON.stringify({ success: true, data: [] }));
        return;
      }
      if (req.url?.includes("/wilayah")) {
        res.statusCode = 500;
        res.end(JSON.stringify({ success: false, message: "Database wilayah sedang down" }));
        return;
      }
      res.statusCode = 404;
      res.end(JSON.stringify({ success: false }));
    });

    try {
      process.env.AUTH_TOKEN = "test-token";
      const provider = new ApiPricingProvider(stub.baseUrl);
      pricingRepository.setProvider(provider);
      await pricingStore.initFromApi();

      assert.deepEqual(pricingStore.getWilayahAdministratifList(), []);
      assert.deepEqual(pricingStore.getProvinces(), []);
      assert.deepEqual(pricingStore.getWilayahOverview(), []);
      assert.equal(pricingStore.getWilayahMetadata(), null);
      assert.ok(pricingStore.getWilayahError()?.includes("Database wilayah sedang down"));
    } finally {
      if (prevAuthToken === undefined) delete process.env.AUTH_TOKEN;
      else process.env.AUTH_TOKEN = prevAuthToken;
      pricingRepository.setProvider(prevProvider);
      pricingStore.syncFromRepository({ skipOperationalFetch: true });
      await new Promise<void>((resolve) => stub.server.close(() => resolve()));
    }
  });

  await t.test("3. Empty API state returns empty lists cleanly without static fallback", async () => {
    const prevProvider = pricingRepository.getProvider();
    const prevAuthToken = process.env.AUTH_TOKEN;

    const stub = await startStubServer((req, res) => {
      res.setHeader("Content-Type", "application/json");
      res.end(JSON.stringify({ success: true, meta: { total: 0, sumber: "Empty", tahun: 2025 }, data: [] }));
    });

    try {
      process.env.AUTH_TOKEN = "test-token";
      const provider = new ApiPricingProvider(stub.baseUrl);
      pricingRepository.setProvider(provider);
      await pricingStore.initFromApi();

      assert.equal(pricingStore.getError(), null);
      assert.equal(pricingStore.getWilayahError(), null);
      assert.deepEqual(pricingStore.getSamsats(), []);
      assert.deepEqual(pricingStore.getWilayahAdministratifList(), []);
      assert.deepEqual(pricingStore.getProvinces(), []);
      assert.deepEqual(pricingStore.getWilayahOverview(), []);
    } finally {
      if (prevAuthToken === undefined) delete process.env.AUTH_TOKEN;
      else process.env.AUTH_TOKEN = prevAuthToken;
      pricingRepository.setProvider(prevProvider);
      pricingStore.syncFromRepository({ skipOperationalFetch: true });
      await new Promise<void>((resolve) => stub.server.close(() => resolve()));
    }
  });

  await t.test("4. Backend DbWilayahRepository & idempotent seedMasterData work cleanly with isolated temporary SQLite", () => {
    const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "sun89-wilayah-unit-"));
    const tmpDbPath = path.join(tmpDir, "isolated-test.sqlite");
    closeDb();
    const activeDb = initDatabase({ runSchema: true, targetPath: tmpDbPath });

    try {
      // Seed partial wilayah (simulate incomplete DB) then re-run seedMasterData
      activeDb.prepare(`
        INSERT INTO wilayah_administratif (
          kode_kabupaten_kota, kode_provinsi, nama_provinsi, nama_kabupaten_kota,
          jenis_wilayah, status_aktif, sumber_referensi, tahun_referensi
        ) VALUES ('31.75', '31', 'Daerah Khusus Ibukota Jakarta', 'Kota Administrasi Jakarta Timur', 'Kota', 1, 'Custom-Preserved', 2025)
      `).run();

      seedMasterData(activeDb);

      const allWilayah = dbWilayahRepository.getAllWilayah();
      const provinces = dbWilayahRepository.getProvinces();
      const offices = dbWilayahRepository.getAllSamsatOffices();

      assert.equal(allWilayah.length, 514);
      assert.equal(provinces.length, 38);
      assert.ok(offices.length >= 514);

      // INSERT OR IGNORE preserves customized pre-existing row
      const jaktim = dbWilayahRepository.getWilayahByKode("31.75");
      assert.equal(jaktim?.sumber_referensi, "Custom-Preserved");
      assert.ok((jaktim?.samsatCount || 0) >= 1);
    } finally {
      closeDb();
      fs.rmSync(tmpDir, { recursive: true, force: true });
    }
  });
});
