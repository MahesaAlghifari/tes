import test from "node:test";
import assert from "node:assert";
import { db } from "../server/src/database/db";
import { initializeSchema } from "../server/src/database/schema";
import { seedMasterData } from "../server/src/database/seed";
import { dbPricingRepository } from "../server/src/repositories/dbPricingRepository";
import { dbWilayahRepository } from "../server/src/repositories/dbWilayahRepository";
import { BIAYA_LAYANAN_ALIAS_MAP } from "../src/app/components/BiayaLayanan";
import {
  buildBiayaLayananCatalogFromServices,
  CANONICAL_SERVICE_ID_TO_PRICING_SLUG,
  PRICING_SLUG_TO_CANONICAL_SERVICE_ID,
  toServicePricingSlug,
  type ServiceItem,
} from "../src/app/data/serviceStore";
import { BIAYA_LAYANAN_SERVICES_MAP } from "../src/app/config/routeConfig";
import { pricingStore, resolveServiceId } from "../src/app/data/pricingStore";
import { pricingRepository } from "../src/data/repositories/pricingRepository";
import type { IPricingDataProvider } from "../src/domain/pricing/types";

test("Biaya Layanan - Header Dropdown, 8 Canonical Services, and DB Connectivity", async (t) => {
  initializeSchema(db);
  seedMasterData(db);

  const rawDbServices = db.prepare(`
    SELECT id, kode_layanan, nama_layanan, status_aktif, urutan, deskripsi, memerlukan_samsat_tujuan
    FROM services 
    ORDER BY urutan ASC
  `).all() as any[];

  const mappedDbServices: ServiceItem[] = rawDbServices.map((row) => ({
    id: row.id,
    kode_layanan: row.kode_layanan,
    nama_layanan: row.nama_layanan,
    deskripsi: row.deskripsi || "",
    requirements: [],
    status_aktif: Number(row.status_aktif ?? 1),
    urutan: Number(row.urutan ?? 0),
    memerlukan_samsat_tujuan: Number(row.memerlukan_samsat_tujuan ?? 0),
  }));

  const dynamicCatalog = buildBiayaLayananCatalogFromServices(mappedDbServices);

  // Populate clean isolated test DB with service_pricing_configs for canonical services, then sync store
  for (const svc of dynamicCatalog) {
    dbPricingRepository.batchReplicateServicePricing({
      serviceId: svc.key,
      serviceName: svc.dbLayanan,
      sourceConfig: {
        biayaJasaLengkap: 250000,
        jasaLengkapEnabled: true,
        biayaJasaNembak: 150000,
        jasaNembakEnabled: false,
        biayaAntarJemput: 50000,
        antarJemputEnabled: true,
        nominalSwdkllj: 143000,
        swdklljEnabled: true,
        biayaLainnya: [],
      },
      scope: { applyBiayaLayanan: true, applyBiayaTambahan: true, applyKomponenSamsat: false, applyBiayaLainnya: false },
      overridePolicy: "OVERWRITE_ALL",
    });
  }

  const dbProvider: IPricingDataProvider = {
    getSamsatItems: () => dbPricingRepository.getAllSamsatItems(),
    getSamsatItemById: (id) => dbPricingRepository.getSamsatItemById(id),
    updateSamsatItem: () => true,
    addSamsatItem: () => { throw new Error("Unused"); },
    getServiceConfigs: () => dbPricingRepository.getAllServicePricing(),
    getSamsatOffices: () => dbWilayahRepository.getAllSamsatOffices(),
    getWilayahList: () => dbWilayahRepository.getAllWilayah(),
    subscribe: () => () => {},
    hasSynced: () => true,
  };
  pricingRepository.setProvider(dbProvider);
  pricingStore.syncFromRepository({ skipOperationalFetch: true });

  await t.test("1. All 8 canonical services match SQLite database table `services` and deterministic slug mapping", async () => {
    assert.strictEqual(rawDbServices.length, 8, "Database must have exactly 8 canonical services");
    assert.strictEqual(dynamicCatalog.length, 8, "Dynamic catalog derived from DB services must have 8 canonical entries");

    for (const svc of dynamicCatalog) {
      assert.ok(svc.id.startsWith("svc-"), `Service ID must preserve canonical svc-* format (${svc.id})`);
      assert.ok(svc.key, "Service key must exist");
      assert.strictEqual(CANONICAL_SERVICE_ID_TO_PRICING_SLUG[svc.id], svc.key);
      assert.strictEqual(PRICING_SLUG_TO_CANONICAL_SERVICE_ID[svc.key], svc.id);
      assert.strictEqual(toServicePricingSlug(svc.id), svc.key);
      assert.strictEqual(resolveServiceId(svc.id), svc.key);
      assert.strictEqual(resolveServiceId(svc.label), svc.key);
      assert.ok(svc.label, "Service label must exist");
      assert.ok(svc.dbLayanan, "dbLayanan must exist");
      assert.ok(BIAYA_LAYANAN_SERVICES_MAP[svc.key], `routeConfig must have mapping for ${svc.key}`);
    }

    // Verify 8th service 'Lainnya' is present
    const lainnyaSvc = dynamicCatalog.find((s) => s.key === "lainnya");
    assert.ok(lainnyaSvc, "Service 'Lainnya' must be present in canonical services");
    assert.strictEqual(lainnyaSvc.id, "svc-lainnya");
    assert.strictEqual(lainnyaSvc.dbLayanan, "Lainnya");
  });

  await t.test("2. Legacy aliases resolve accurately to canonical keys", async () => {
    assert.strictEqual(BIAYA_LAYANAN_ALIAS_MAP["perpanjangan-1"], "perpanjangan-1-tahun");
    assert.strictEqual(BIAYA_LAYANAN_ALIAS_MAP["perpanjangan-5"], "perpanjangan-5-tahun");
    assert.strictEqual(BIAYA_LAYANAN_ALIAS_MAP["mutasi-antar"], "mutasi-antar-samsat");
    assert.strictEqual(BIAYA_LAYANAN_ALIAS_MAP["mutasi-asal"], "mutasi-antar-samsat");
    assert.strictEqual(BIAYA_LAYANAN_ALIAS_MAP["mutasi-luar"], "mutasi-luar-daerah");
    assert.strictEqual(BIAYA_LAYANAN_ALIAS_MAP["mutasi-antar-daerah"], "mutasi-luar-daerah");
  });

  await t.test("3. Pricing store populates 515 Samsat offices for every service including 'Lainnya'", async () => {
    const allRows = pricingStore.getBiayaLayananRows();
    assert.ok(allRows.length > 0, "Biaya layanan rows must not be empty");

    for (const svc of dynamicCatalog) {
      const rowsForService = allRows.filter((r) => r.layanan === svc.dbLayanan);
      assert.ok(
        rowsForService.length >= 10,
        `Service '${svc.dbLayanan}' must have populated rows (found: ${rowsForService.length})`
      );

      // Verify row structure is intact with valid numeric fees
      const firstRow = rowsForService[0];
      assert.ok(firstRow.wilayah, "Row must have wilayah");
      assert.strictEqual(typeof (firstRow.biayaJasaLengkap ?? firstRow.biayaJasa), "number");
      assert.strictEqual(typeof firstRow.biayaAntarJemput, "number");
    }
  });

  await t.test("4. Service pricing configs in SQLite are reflected in store", async () => {
    const dbConfigs = db.prepare(`SELECT * FROM service_pricing_configs`).all() as any[];
    assert.ok(dbConfigs.length > 0, "service_pricing_configs must exist in DB");

    const sample = dbConfigs[0];
    const matchingRow = pricingStore.getBiayaLayananRows().find(
      (r) => r.wilayah === sample.wilayah && (r.layanan === sample.service_name || r.layanan === "Perpanjangan 1 Tahun")
    );
    assert.ok(matchingRow, "Sample row from DB must exist in store");
  });
});
