import test from "node:test";
import assert from "node:assert/strict";
import { pricingStore, resolveSamsatId } from "../src/app/data/pricingStore";
import { pricingRepository } from "../src/data/repositories/pricingRepository";
import { WILAYAH_ADMINISTRATIF_LIST } from "../src/domain/pricing/wilayahIndonesiaData";
import type { SamsatMasterItem } from "../src/domain/pricing/types";

const INITIAL_10_TEST_SAMSAT: SamsatMasterItem[] = [
  { id: "samsat-jakarta-timur", name: "Samsat Jakarta Timur", wilayah: "Jakarta Timur", alamat: "Jl. Raya Pondok Gede", kode_kabupaten_kota: "31.75", nama_provinsi: "Daerah Khusus Ibukota Jakarta", is_verified: true, status_aktif: true },
  { id: "samsat-jakarta-barat", name: "Samsat Jakarta Barat", wilayah: "Jakarta Barat", alamat: "Jl. Daan Mogot", kode_kabupaten_kota: "31.73", nama_provinsi: "Daerah Khusus Ibukota Jakarta", is_verified: true, status_aktif: true },
  { id: "samsat-jakarta-selatan", name: "Samsat Jakarta Selatan", wilayah: "Jakarta Selatan", alamat: "Jl. TB Simatupang", kode_kabupaten_kota: "31.74", nama_provinsi: "Daerah Khusus Ibukota Jakarta", is_verified: true, status_aktif: true },
  { id: "samsat-jakarta-utara", name: "Samsat Jakarta Utara", wilayah: "Jakarta Utara", alamat: "Jl. Yos Sudarso", kode_kabupaten_kota: "31.72", nama_provinsi: "Daerah Khusus Ibukota Jakarta", is_verified: true, status_aktif: true },
  { id: "samsat-jakarta-pusat", name: "Samsat Jakarta Pusat", wilayah: "Jakarta Pusat", alamat: "Jl. Gn. Sahari", kode_kabupaten_kota: "31.71", nama_provinsi: "Daerah Khusus Ibukota Jakarta", is_verified: true, status_aktif: true },
  { id: "samsat-depok", name: "Samsat Depok", wilayah: "Depok", alamat: "Jl. Margonda Raya", kode_kabupaten_kota: "32.76", nama_provinsi: "Jawa Barat", is_verified: true, status_aktif: true },
  { id: "samsat-bekasi", name: "Samsat Bekasi", wilayah: "Bekasi", alamat: "Jl. Ahmad Yani", kode_kabupaten_kota: "32.75", nama_provinsi: "Jawa Barat", is_verified: true, status_aktif: true },
  { id: "samsat-tangerang", name: "Samsat Tangerang", wilayah: "Tangerang", alamat: "Jl. Gatot Subroto", kode_kabupaten_kota: "36.71", nama_provinsi: "Banten", is_verified: true, status_aktif: true },
  { id: "samsat-bogor", name: "Samsat Bogor", wilayah: "Bogor", alamat: "Jl. Pajajaran", kode_kabupaten_kota: "32.71", nama_provinsi: "Jawa Barat", is_verified: true, status_aktif: true },
  { id: "samsat-tangerang-selatan", name: "Samsat Tangerang Selatan", wilayah: "Tangerang Selatan", alamat: "Jl. Pahlawan Seribu", kode_kabupaten_kota: "36.74", nama_provinsi: "Banten", is_verified: true, status_aktif: true },
];

function buildTestSamsatFixture(): SamsatMasterItem[] {
  const result: SamsatMasterItem[] = [...INITIAL_10_TEST_SAMSAT];
  const covered = new Set(INITIAL_10_TEST_SAMSAT.map((s) => s.kode_kabupaten_kota));
  for (const w of WILAYAH_ADMINISTRATIF_LIST) {
    if (!covered.has(w.kode_kabupaten_kota)) {
      const cleanName = w.nama_kabupaten_kota.replace(/^(kabupaten|kota)\s+/i, "").trim();
      const slug = `samsat-${cleanName.toLowerCase().replace(/[^a-z0-9]+/g, "-")}`;
      const uniqueId = result.some((s) => s.id === slug) ? `${slug}-${w.kode_kabupaten_kota.replace(".", "")}` : slug;
      result.push({
        id: uniqueId,
        name: `Samsat ${cleanName}`,
        wilayah: cleanName,
        alamat: `Kantor Samsat ${cleanName}, ${w.nama_provinsi}`,
        kode_kabupaten_kota: w.kode_kabupaten_kota,
        nama_provinsi: w.nama_provinsi,
        is_verified: true,
        status_aktif: true,
      });
      covered.add(w.kode_kabupaten_kota);
    }
  }
  return result;
}

const TEST_SAMSAT_FIXTURE = buildTestSamsatFixture();

test("PricingStore performance & resolveSamsatId O(1) lookup regression", async (t) => {
  await t.test("fails closed without silent 514 fallback before sync or when wilayah API fails", () => {
    const prevProvider = pricingRepository.getProvider();
    try {
      const failedProvider: any = {
        subscribe: () => () => {},
        hasSynced: () => false,
        getSamsatItems: () => [],
        getSamsatOffices: () => [],
        getServiceConfigs: () => [],
        getWilayahList: () => [],
        getProvinces: () => [],
        getWilayahMetadata: () => null,
        isLoading: () => false,
        getError: () => new Error("Koneksi API gagal (HTTP 500)"),
        getWilayahError: () => new Error("Gagal memuat data wilayah administratif dari server (HTTP 500)"),
      };

      pricingRepository.setProvider(failedProvider);
      pricingStore.syncFromRepository({ skipOperationalFetch: true });

      assert.deepEqual(pricingStore.getSamsats(), []);
      assert.deepEqual(pricingStore.getProvinces(), []);
      assert.deepEqual(pricingStore.getWilayahAdministratifList(), []);
      assert.deepEqual(pricingStore.getWilayahOverview(), []);
      assert.ok(pricingStore.getError()?.includes("HTTP 500"));
      assert.ok(pricingStore.getWilayahError()?.includes("HTTP 500"));
    } finally {
      pricingRepository.setProvider(prevProvider);
      pricingStore.syncFromRepository({ skipOperationalFetch: true });
    }
  });

  await t.test("resolveSamsatId preserves canonical Kota vs Kabupaten & Jabodetabek resolution", () => {
    const prevProvider = pricingRepository.getProvider();
    const fixtureProvider: any = {
      subscribe: () => () => {},
      hasSynced: () => true,
      getSamsatItems: () => [],
      getSamsatOffices: () => TEST_SAMSAT_FIXTURE,
      getServiceConfigs: () => [],
      getWilayahList: () => WILAYAH_ADMINISTRATIF_LIST,
      isLoading: () => false,
      getError: () => null,
      getWilayahError: () => null,
    };

    try {
      pricingRepository.setProvider(fixtureProvider);
      pricingStore.syncFromRepository({ skipOperationalFetch: true });

      assert.equal(resolveSamsatId(), "samsat-jakarta-timur");
      assert.equal(resolveSamsatId("Jakarta Timur"), "samsat-jakarta-timur");
      assert.equal(resolveSamsatId("Jakarta Barat"), "samsat-jakarta-barat");
      assert.equal(resolveSamsatId("Depok"), "samsat-depok");
      assert.equal(resolveSamsatId("Kota Bogor"), "samsat-bogor");
      assert.notEqual(resolveSamsatId("Kabupaten Bogor"), "samsat-bogor");
      assert.notEqual(resolveSamsatId("Kab. Bekasi"), "samsat-bekasi");
      assert.equal(resolveSamsatId("31.75"), "samsat-jakarta-timur");
      assert.equal(resolveSamsatId("samsat-custom-test-id"), "samsat-custom-test-id");

      const t0 = performance.now();
      for (let i = 0; i < 10000; i++) {
        resolveSamsatId("Jakarta Timur");
        resolveSamsatId("Kabupaten Bogor");
        resolveSamsatId("Kota Bandung");
      }
      const elapsedMs = performance.now() - t0;
      assert.ok(elapsedMs < 200, `Expected 30,000 resolveSamsatId calls in <200ms, got ${elapsedMs.toFixed(1)}ms`);
    } finally {
      pricingRepository.setProvider(prevProvider);
      pricingStore.syncFromRepository({ skipOperationalFetch: true });
    }
  });

  await t.test("syncFromRepository handles 4,112 replicated service configs without O(N^2) stall", () => {
    const prevProvider = pricingRepository.getProvider();
    const fakeConfigs: any[] = [];
    const services = [
      "perpanjangan-1-tahun",
      "perpanjangan-5-tahun",
      "mutasi-antar-samsat",
      "mutasi-luar-daerah",
      "balik-nama",
      "tarik-berkas",
      "duplikat-stnk",
      "lainnya",
    ];
    for (const svcId of services) {
      for (const s of TEST_SAMSAT_FIXTURE) {
        fakeConfigs.push({
          id: `${svcId}:${s.id}`,
          serviceId: svcId,
          serviceName: svcId,
          samsatId: s.id,
          wilayah: s.wilayah,
          biayaJasa: 350000,
          biayaAntarJemput: 50000,
        });
      }
    }

    const fakeProvider: any = {
      subscribe: () => () => {},
      hasSynced: () => true,
      getSamsatItems: () => [],
      getSamsatOffices: () => TEST_SAMSAT_FIXTURE,
      getServiceConfigs: () => fakeConfigs,
      getWilayahList: () => WILAYAH_ADMINISTRATIF_LIST,
      isLoading: () => false,
      getError: () => null,
      getWilayahError: () => null,
    };

    try {
      pricingRepository.setProvider(fakeProvider);
      const t0 = performance.now();
      pricingStore.syncFromRepository({ skipOperationalFetch: true });
      const syncElapsedMs = performance.now() - t0;
      assert.ok(syncElapsedMs < 500, `syncFromRepository with ${fakeConfigs.length} configs took ${syncElapsedMs.toFixed(1)}ms`);

      const tOverview0 = performance.now();
      const overview = pricingStore.getWilayahOverview();
      const overviewElapsedMs = performance.now() - tOverview0;
      assert.equal(overview.length, 514);
      assert.equal(pricingStore.getProvinces().length, 38);
      assert.ok(overviewElapsedMs < 150, `getWilayahOverview took ${overviewElapsedMs.toFixed(1)}ms`);
    } finally {
      pricingRepository.setProvider(prevProvider);
      pricingStore.syncFromRepository({ skipOperationalFetch: true });
    }
  });
});
