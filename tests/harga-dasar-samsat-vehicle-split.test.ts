import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import http from "node:http";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { DatabaseSync } from "node:sqlite";
import { createApp } from "../server/src/app";
import { initializeSchema, migrateSamsatVehicleSplitColumns } from "../server/src/database/schema";
import { pricingStore } from "../src/app/data/pricingStore";
import { pricingRepository } from "../src/data/repositories/pricingRepository";
import { ApiPricingProvider } from "../src/data/api/apiPricingProvider";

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

test("Harga Dasar Samsat - Mobil (R4) vs Motor (R2) Separation Suite", async (t) => {
  const { server, baseUrl } = await startTestServer();
  const prevToken = process.env.AUTH_TOKEN;

  try {
    const token = await loginAsSvp(baseUrl);
    process.env.AUTH_TOKEN = token;

    await t.test("1. Idempotent migration upgrades legacy samsat_pricing & samsat_operational_tariffs safely", () => {
      const memDb = new DatabaseSync(":memory:");
      memDb.exec(`
        PRAGMA foreign_keys = ON;
        CREATE TABLE employees (id TEXT PRIMARY KEY);
        CREATE TABLE samsat_offices (
          id TEXT PRIMARY KEY,
          name TEXT NOT NULL,
          wilayah TEXT NOT NULL,
          is_verified INTEGER NOT NULL DEFAULT 1,
          status_aktif INTEGER NOT NULL DEFAULT 1
        );
        CREATE TABLE samsat_pricing (
          id TEXT PRIMARY KEY,
          nama_item TEXT NOT NULL,
          kategori TEXT NOT NULL,
          tipe_kendaraan TEXT NOT NULL,
          biaya_dasar INTEGER NOT NULL DEFAULT 0 CHECK(biaya_dasar >= 0),
          deskripsi TEXT,
          is_active INTEGER NOT NULL DEFAULT 1 CHECK(is_active IN (0, 1)),
          is_configured INTEGER NOT NULL DEFAULT 0 CHECK(is_configured IN (0, 1)),
          data_json TEXT NOT NULL,
          created_at TEXT NOT NULL DEFAULT (datetime('now')),
          updated_at TEXT NOT NULL DEFAULT (datetime('now'))
        );
        CREATE TABLE samsat_operational_tariffs (
          id TEXT PRIMARY KEY,
          samsat_id TEXT NOT NULL,
          pricing_item_id TEXT NOT NULL,
          nominal INTEGER NOT NULL CHECK(nominal >= 0),
          is_active INTEGER NOT NULL DEFAULT 1 CHECK(is_active IN (0, 1)),
          created_by_employee_id TEXT,
          updated_by_employee_id TEXT,
          created_at TEXT NOT NULL DEFAULT (datetime('now')),
          updated_at TEXT NOT NULL DEFAULT (datetime('now')),
          FOREIGN KEY (samsat_id) REFERENCES samsat_offices(id) ON DELETE RESTRICT,
          FOREIGN KEY (pricing_item_id) REFERENCES samsat_pricing(id) ON DELETE RESTRICT,
          UNIQUE(samsat_id, pricing_item_id)
        );
        INSERT INTO samsat_offices (id, name, wilayah) VALUES ('samsat-jakarta-timur', 'Samsat Jakarta Timur', 'Jakarta Timur');
        INSERT INTO samsat_pricing (id, nama_item, kategori, tipe_kendaraan, biaya_dasar, is_configured, data_json)
        VALUES ('mutasi-legalisir', 'Legalisir', 'Mutasi Keluar', 'Mobil', 50000, 1, '{}');
        INSERT INTO samsat_operational_tariffs (id, samsat_id, pricing_item_id, nominal)
        VALUES ('tar-jaktim-leg', 'samsat-jakarta-timur', 'mutasi-legalisir', 75000);
      `);

      const firstRun = migrateSamsatVehicleSplitColumns(memDb);
      assert.strictEqual(firstRun, true);

      const secondRun = migrateSamsatVehicleSplitColumns(memDb);
      assert.strictEqual(secondRun, false, "Second run must be a no-op");

      // Legacy row migrated to Mobil
      const existingTariff = memDb
        .prepare("SELECT * FROM samsat_operational_tariffs WHERE id = 'tar-jaktim-leg'")
        .get() as any;
      assert.strictEqual(existingTariff.tipe_kendaraan, "Mobil");
      assert.strictEqual(existingTariff.nominal, 75000);

      // Can insert separate Motor override for the same samsat & pricing item
      memDb
        .prepare(
          "INSERT INTO samsat_operational_tariffs (id, samsat_id, pricing_item_id, tipe_kendaraan, nominal) VALUES ('tar-jaktim-leg-r2', 'samsat-jakarta-timur', 'mutasi-legalisir', 'Motor', 35000)"
        )
        .run();

      // Duplicate for same (samsat, item, vehicle) is still rejected
      assert.throws(() => {
        memDb
          .prepare(
            "INSERT INTO samsat_operational_tariffs (id, samsat_id, pricing_item_id, nominal) VALUES ('tar-dup', 'samsat-jakarta-timur', 'mutasi-legalisir', 80000)"
          )
          .run();
      }, /UNIQUE constraint failed/);

      // Full initializeSchema on brand new DB also passes without error
      const freshDb = new DatabaseSync(":memory:");
      initializeSchema(freshDb);
      const cols = (freshDb.prepare("PRAGMA table_info(samsat_pricing)").all() as any[]).map((c) => c.name);
      assert.ok(cols.includes("biaya_dasar_r2"));
      assert.ok(cols.includes("is_active_r2"));
    });

    await t.test("2. API National Defaults & Per-Samsat Overrides isolate Mobil vs Motor", async () => {
      // Update National Defaults separately: Mobil = 65.000, Motor = 25.000
      const putNat = await fetch(`${baseUrl}/api/pricing/samsat/mutasi-legalisir`, {
        method: "PUT",
        headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` },
        body: JSON.stringify({
          basePrice: 65000,
          basePriceR2: 25000,
          active: true,
          activeR2: true,
          isConfigured: true,
        }),
      });
      assert.strictEqual(putNat.status, 200);
      const natData = ((await putNat.json()) as any).data;
      assert.strictEqual(natData.basePrice, 65000);
      assert.strictEqual(natData.basePriceR2, 25000);

      // Set per-Samsat override ONLY for Motor on Jakarta Timur (Rp 19.000), leaving Mobil on National (Rp 65.000)
      const putMotorOv = await fetch(`${baseUrl}/api/pricing/samsat-tariffs`, {
        method: "PUT",
        headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` },
        body: JSON.stringify({
          samsatId: "samsat-jakarta-timur",
          tipeKendaraan: "Motor",
          tariffs: [{ pricingItemId: "mutasi-legalisir", nominal: 19000 }],
        }),
      });
      assert.strictEqual(putMotorOv.status, 200);

      // Set per-Samsat override for Mobil on Jakarta Timur (Rp 88.000)
      const putMobilOv = await fetch(`${baseUrl}/api/pricing/samsat-tariffs`, {
        method: "PUT",
        headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` },
        body: JSON.stringify({
          samsatId: "samsat-jakarta-timur",
          tipeKendaraan: "Mobil",
          tariffs: [{ pricingItemId: "mutasi-legalisir", nominal: 88000 }],
        }),
      });
      assert.strictEqual(putMobilOv.status, 200);

      const effMobil = (
        (await (
          await fetch(
            `${baseUrl}/api/pricing/effective?samsatId=samsat-jakarta-timur&tipeKendaraan=Mobil`,
            { headers: { Authorization: `Bearer ${token}` } }
          )
        ).json()) as any
      ).data;
      const effMotor = (
        (await (
          await fetch(
            `${baseUrl}/api/pricing/effective?samsatId=samsat-jakarta-timur&tipeKendaraan=Motor`,
            { headers: { Authorization: `Bearer ${token}` } }
          )
        ).json()) as any
      ).data;

      assert.strictEqual(effMobil.find((x: any) => x.pricingItemId === "mutasi-legalisir")?.effectivePrice, 88000);
      assert.strictEqual(effMotor.find((x: any) => x.pricingItemId === "mutasi-legalisir")?.effectivePrice, 19000);

      // Delete Motor override ONLY -> Mobil must remain 88.000 while Motor reverts to Motor national default (25.000)
      const delMotor = await fetch(
        `${baseUrl}/api/pricing/samsat-tariffs?samsatId=samsat-jakarta-timur&pricingItemId=mutasi-legalisir&tipeKendaraan=Motor`,
        { method: "DELETE", headers: { Authorization: `Bearer ${token}` } }
      );
      assert.strictEqual(delMotor.status, 200);

      const effMobilAfter = (
        (await (
          await fetch(
            `${baseUrl}/api/pricing/effective?samsatId=samsat-jakarta-timur&tipeKendaraan=Mobil`,
            { headers: { Authorization: `Bearer ${token}` } }
          )
        ).json()) as any
      ).data;
      const effMotorAfter = (
        (await (
          await fetch(
            `${baseUrl}/api/pricing/effective?samsatId=samsat-jakarta-timur&tipeKendaraan=Motor`,
            { headers: { Authorization: `Bearer ${token}` } }
          )
        ).json()) as any
      ).data;

      assert.strictEqual(effMobilAfter.find((x: any) => x.pricingItemId === "mutasi-legalisir")?.effectivePrice, 88000);
      assert.strictEqual(effMotorAfter.find((x: any) => x.pricingItemId === "mutasi-legalisir")?.effectivePrice, 25000);
    });

    await t.test("3. pricingStore & Public Estimator resolve distinct Mobil vs Motor Harga Dasar Samsat", async () => {
      const apiProvider = new ApiPricingProvider(`${baseUrl}/api`);
      await apiProvider.initFromApi();
      pricingRepository.setProvider(apiProvider);
      await pricingStore.initFromApi();

      await pricingStore.updateNationalDefault("mutasi-cf", {
        basePrice: 120000,
        biayaDasar: 120000,
        basePriceR2: 45000,
        biayaDasarR2: 45000,
      });

      await pricingStore.saveSamsatRowOverrides(
        "samsat-bekasi",
        { "mutasi-cf": 155000 },
        "Mobil"
      );
      await pricingStore.saveSamsatRowOverrides(
        "samsat-bekasi",
        { "mutasi-cf": 60000 },
        "Motor"
      );

      assert.strictEqual(pricingStore.getSamsatPrice("samsat-bekasi", "mutasi-cf", "STANDARD", "Mobil"), 155000);
      assert.strictEqual(pricingStore.getSamsatPrice("samsat-bekasi", "mutasi-cf", "STANDARD", "Motor"), 60000);
      assert.ok(pricingStore.getOfficesWithOverrides("Mobil").has("samsat-bekasi"));
      assert.ok(pricingStore.getOfficesWithOverrides("Motor").has("samsat-bekasi"));

      // Enable mutasi-cf in Biaya Layanan Mutasi Luar Daerah Bekasi and check /api/v1/public/pricing
      const saveSvcRes = await fetch(`${baseUrl}/api/pricing/services/mutasi-luar-daerah%3Asamsat-bekasi`, {
        method: "PUT",
        headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` },
        body: JSON.stringify({
          id: "mutasi-luar-daerah:samsat-bekasi",
          serviceId: "mutasi-luar-daerah",
          serviceName: "Mutasi Luar Daerah",
          samsatId: "samsat-bekasi",
          wilayah: "Bekasi",
          biayaJasa: 1500000,
          biayaJasaR4: 1500000,
          biayaJasaR2: 500000,
          jasaR4Enabled: true,
          jasaR2Enabled: true,
          biayaAntarJemput: 50000,
          antarJemputEnabled: true,
          components: [{ pricingItemId: "mutasi-cf", enabled: true, required: true }],
          active: true,
        }),
      });
      assert.strictEqual(saveSvcRes.status, 200);

      const pubMobil = (
        (await (
          await fetch(
            `${baseUrl}/api/v1/public/pricing?serviceId=svc-mut-antar&samsatId=samsat-bekasi&samsatTujuanId=samsat-depok&tipeKendaraan=Mobil`
          )
        ).json()) as any
      ).data;
      const pubMotor = (
        (await (
          await fetch(
            `${baseUrl}/api/v1/public/pricing?serviceId=svc-mut-antar&samsatId=samsat-bekasi&samsatTujuanId=samsat-depok&tipeKendaraan=Motor`
          )
        ).json()) as any
      ).data;

      assert.strictEqual(
        pubMobil.rincianResmi.find((i: any) => i.namaItem === "Cek Fisik")?.nominal,
        155000
      );
      assert.strictEqual(
        pubMotor.rincianResmi.find((i: any) => i.namaItem === "Cek Fisik")?.nominal,
        60000
      );

      // Reset Motor only -> Bekasi remains custom for Mobil, reverted for Motor
      await pricingStore.resetAllSamsatOverrides("samsat-bekasi", "Motor");
      assert.strictEqual(pricingStore.getSamsatPrice("samsat-bekasi", "mutasi-cf", "STANDARD", "Mobil"), 155000);
      assert.strictEqual(pricingStore.getSamsatPrice("samsat-bekasi", "mutasi-cf", "STANDARD", "Motor"), 45000);
      assert.ok(pricingStore.getOfficesWithOverrides("Mobil").has("samsat-bekasi"));
      assert.ok(!pricingStore.getOfficesWithOverrides("Motor").has("samsat-bekasi"));
    });

    await t.test("4. UI Component Contract: HargaDasarSamsat exposes explicit Mobil (R4) and Motor (R2) separation", () => {
      const currentDir = path.dirname(fileURLToPath(import.meta.url));
      const uiSrc = fs.readFileSync(
        path.resolve(currentDir, "../src/app/components/HargaDasarSamsat.tsx"),
        "utf8"
      );
      assert.ok(uiSrc.includes("Mobil (R4)"), "Must render Mobil (R4) vehicle tab");
      assert.ok(uiSrc.includes("Motor (R2)"), "Must render Motor (R2) vehicle tab");
      assert.ok(uiSrc.includes("basePriceR2"), "Must persist Motor national default independently via basePriceR2");
      assert.ok(uiSrc.includes("DataTableEmptyRow"), "Must preserve DataTableEmptyRow");
      assert.ok(uiSrc.includes("<Checkbox"), "Must preserve shared Checkbox");
    });
  } finally {
    process.env.AUTH_TOKEN = prevToken;
    pricingRepository.setProvider(new ApiPricingProvider());
    await new Promise<void>((resolve) => server.close(() => resolve()));
  }
});
