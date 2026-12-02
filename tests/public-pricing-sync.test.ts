import test from "node:test";
import assert from "node:assert/strict";
import http from "node:http";
import { createApp } from "../server/src/app";
import { getDb } from "../server/src/database/db";
import { dbSamsatTariffRepository } from "../server/src/repositories/dbSamsatTariffRepository";
import { estimationService } from "../server/src/services/estimationService";
import { calculateEstimation } from "../src/domain/estimation/estimationEngine";
import { getTodayWibDate } from "../server/src/utils/publicPricingEstimator";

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

async function saveAdminServicePricing(
  baseUrl: string,
  adminToken: string,
  id: string,
  payload: Record<string, any>
): Promise<void> {
  const res = await fetch(`${baseUrl}/api/pricing/services/${encodeURIComponent(id)}`, {
    method: "PUT",
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${adminToken}`,
    },
    body: JSON.stringify(payload),
  });
  assert.strictEqual(res.status, 200, `Expected PUT /api/pricing/services/${id} to succeed`);
}

test("Public Pricing & Estimation Sync - Customer /layanan matches Admin Estimation Engine & DB Pricing", async (t) => {
  const { server, baseUrl } = await startTestServer();

  try {
    const adminToken = await loginAsSvp(baseUrl);

    await t.test("1. Picks up slug-keyed service_pricing_configs (R4 vs R2, courier, biayaLainnya, disabled SWDKLLJ)", async () => {
      await saveAdminServicePricing(baseUrl, adminToken, "perpanjangan-1-tahun:samsat-jakarta-timur", {
        id: "perpanjangan-1-tahun:samsat-jakarta-timur",
        serviceId: "perpanjangan-1-tahun",
        serviceName: "Perpanjangan 1 Tahun",
        samsatId: "samsat-jakarta-timur",
        wilayah: "Jakarta Timur",
        biayaJasa: 320000,
        biayaJasaR4: 320000,
        biayaJasaR2: 185000,
        jasaR4Enabled: true,
        jasaR2Enabled: true,
        biayaAntarJemput: 45000,
        antarJemputEnabled: true,
        opsenPkb: { nominal: 143000, enabled: true },
        biayaLainnya: [
          { id: "bl-map", label: "Biaya Map & Materai", nominal: 25000, enabled: true, includesInTotal: true },
          { id: "bl-off", label: "Fee Nonaktif", nominal: 99000, enabled: false, includesInTotal: true },
        ],
        active: true,
      });

      const resR4 = await fetch(
        `${baseUrl}/api/v1/public/pricing?serviceId=svc-perp-1th&samsatId=samsat-jakarta-timur&tipeKendaraan=Mobil`
      );
      assert.strictEqual(resR4.status, 200);
      const r4 = ((await resR4.json()) as any).data;
      assert.strictEqual(r4.estimasiBiayaJasa, 320000);
      assert.strictEqual(r4.estimasiBiayaAntarJemput, 45000);
      assert.strictEqual(r4.estimasiBiayaLainnya, 25000);
      assert.deepStrictEqual(r4.rincianLayananTambahan, [
        { id: "bl-map", label: "Biaya Map & Materai", nominal: 25000 },
      ]);
      assert.strictEqual(r4.estimasiSwdklljDefault, 143000);

      const resR2 = await fetch(
        `${baseUrl}/api/v1/public/pricing?serviceId=svc-perp-1th&samsatId=samsat-jakarta-timur&tipeKendaraan=Motor`
      );
      assert.strictEqual(resR2.status, 200);
      const r2 = ((await resR2.json()) as any).data;
      assert.strictEqual(r2.estimasiBiayaJasa, 185000);
      assert.strictEqual(r2.estimasiBiayaAntarJemput, 45000);
      assert.strictEqual(r2.estimasiBiayaLainnya, 25000);
      assert.strictEqual(r2.estimasiSwdklljDefault, 35000);

      // Zero security leaks check
      const rawText = JSON.stringify(r4);
      assert.ok(!rawText.includes("margin"), "Must never leak margin");
      assert.ok(!rawText.includes("komisi"), "Must never leak komisi");
      assert.ok(!rawText.includes("costSnapshot"), "Must never leak internal costSnapshot");
    });

    await t.test("2. Parity with calculationEngine (PKB + Denda + SWDKLLJ + Admin STNK/TNKB/SKP) & POST /public/orders", async () => {
      await saveAdminServicePricing(baseUrl, adminToken, "perpanjangan-5-tahun:samsat-depok", {
        id: "perpanjangan-5-tahun:samsat-depok",
        serviceId: "perpanjangan-5-tahun",
        serviceName: "Perpanjangan 5 Tahun",
        samsatId: "samsat-depok",
        wilayah: "Depok",
        biayaJasa: 540000,
        biayaJasaR4: 540000,
        biayaJasaR2: 310000,
        jasaR4Enabled: true,
        jasaR2Enabled: true,
        biayaAntarJemput: 60000,
        antarJemputEnabled: true,
        opsenPkb: { nominal: 143000, enabled: true },
        biayaLainnya: [
          { id: "bl-depok", label: "Administrasi Wilayah", nominal: 30000, enabled: true, includesInTotal: true },
        ],
        active: true,
      });

      // Compute an overdue date (~14 months before WIB today)
      const todayWib = getTodayWibDate();
      const [y, m, d] = todayWib.split("-").map(Number);
      const overdueDateObj = new Date(Date.UTC(y - 1, m - 3, Math.min(d, 28)));
      const pkbBerlakuSd = overdueDateObj.toISOString().slice(0, 10);
      const pkbDasar = 2000000;

      // Authoritative direct call to Admin estimation engine
      const tpl = estimationService.getTemplateById("template-pajak-5-tahun-r4")!;
      assert.ok(tpl, "Template 5 tahun R4 must exist");
      const engineResult = calculateEstimation(
        {
          pkbDasar,
          tanggalJatuhTempo: pkbBerlakuSd,
          tanggalEstimasi: todayWib,
          programSamsat: "NORMAL",
          kondisiBerkas: "LENGKAP",
          manualValues: {},
          wilayahAsal: "Depok",
          freeBbn: true,
        },
        {
          ...tpl,
          biayaJasa: 540000,
          components: tpl.components.map((c) =>
            c.category === "JASA" ? { ...c, defaultValue: 540000, isActive: true } : c
          ),
        }
      );

      const expectedAdminProses = engineResult.items
        .filter(
          (it) =>
            it.includesInTotal &&
            it.category !== "JASA" &&
            it.category !== "ACC_ID" &&
            (it.category === "ADMIN" || it.category === "PROSES" || it.category === "BBN" || it.category === "INSIDENTAL")
        )
        .reduce((sum, it) => sum + Math.round(it.amount), 0);

      const expectedTotal =
        540000 +
        60000 +
        30000 +
        engineResult.totalPkb +
        engineResult.totalDendaPkb +
        engineResult.totalSwdkllj +
        engineResult.totalDendaSwdkllj +
        expectedAdminProses;
      const expectedRounded = Math.ceil(expectedTotal / (tpl.kelipatanPembulatan || 1000)) * (tpl.kelipatanPembulatan || 1000);

      const estimateRes = await fetch(
        `${baseUrl}/api/v1/public/pricing?serviceId=svc-perp-5th&samsatId=samsat-depok&tipeKendaraan=Mobil&pkbBerlakuSd=${pkbBerlakuSd}&nominalPkbTerakhir=${pkbDasar}`
      );
      assert.strictEqual(estimateRes.status, 200);
      const est = ((await estimateRes.json()) as any).data;

      assert.strictEqual(est.estimasiBiayaJasa, 540000);
      assert.strictEqual(est.estimasiBiayaAntarJemput, 60000);
      assert.strictEqual(est.estimasiBiayaLainnya, 30000);
      assert.strictEqual(est.estimasiPkbPokok, engineResult.totalPkb);
      assert.strictEqual(est.estimasiDendaPkb, engineResult.totalDendaPkb);
      assert.strictEqual(est.estimasiSwdklljTotal, engineResult.totalSwdkllj);
      assert.strictEqual(est.estimasiDendaSwdkllj, engineResult.totalDendaSwdkllj);
      assert.strictEqual(est.estimasiBiayaProsesAdmin, expectedAdminProses);
      assert.strictEqual(est.tahunTunggakan, engineResult.tahunTunggakan);
      assert.strictEqual(est.totalEstimasiAwal, expectedRounded);

      // Submit real public order with identical inputs and verify 100% numeric parity
      const orderRes = await fetch(`${baseUrl}/api/v1/public/orders`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "Idempotency-Key": "sync-parity-test-001",
        },
        body: JSON.stringify({
          customer: "Budi Sinkronisasi",
          nomorHP: "081234567890",
          serviceId: "svc-perp-5th",
          samsatAsalId: "samsat-depok",
          metodeLayanan: "Antar Jemput",
          tipeKendaraan: "Mobil",
          nopol: "B 8989 SYN",
          namaPemilik: "Budi Sinkronisasi",
          kepemilikanKendaraan: "Pribadi",
          tahunKendaraan: 2021,
          pkbBerlakuSd,
          nominalPkbTerakhir: pkbDasar,
          kotaPenjemputan: "Depok",
          alamatPenjemputan: "Jl. Margonda No 89",
        }),
      });
      const orderJson = (await orderRes.json()) as any;
      assert.strictEqual(orderRes.status, 201, `Unexpected response: ${JSON.stringify(orderJson)}`);
      const orderNo = orderJson.data.orderNo;

      // Verify persisted Admin order has identical cost breakdown & totalEstimasi
      const adminOrderRes = await fetch(`${baseUrl}/api/orders/${encodeURIComponent(orderNo)}`, {
        headers: { Authorization: `Bearer ${adminToken}` },
      });
      assert.strictEqual(adminOrderRes.status, 200);
      const savedOrder = ((await adminOrderRes.json()) as any).data;

      assert.strictEqual(savedOrder.biayaJasa, est.estimasiBiayaJasa);
      assert.strictEqual(savedOrder.biayaAntarJemput, est.estimasiBiayaAntarJemput);
      assert.strictEqual(savedOrder.costSnapshot?.biayaSamsat, est.totalBiayaSamsat);
      assert.strictEqual(savedOrder.payment.totalBiaya, est.totalEstimasiAwal);
      assert.strictEqual(savedOrder.costSnapshot?.totalEstimasi, est.totalEstimasiAwal);
      assert.strictEqual(savedOrder.biayaLainnya, est.estimasiBiayaLainnya);
      assert.strictEqual(savedOrder.estimationResult?.totalPkb, est.estimasiPkbPokok);
      assert.strictEqual(savedOrder.estimationResult?.totalDendaPkb, est.estimasiDendaPkb);
    });

    await t.test("3. Mutasi Luar Daerah merges Asal & Tujuan samsat_operational_tariffs overrides", async () => {
      dbSamsatTariffRepository.upsert("samsat-jakarta-timur", "mutasi-legalisir", 115000);
      dbSamsatTariffRepository.upsert("samsat-bekasi", "mutasi-daftar-bpkb", 225000);

      await saveAdminServicePricing(baseUrl, adminToken, "mutasi-luar-daerah:samsat-jakarta-timur", {
        id: "mutasi-luar-daerah:samsat-jakarta-timur",
        serviceId: "mutasi-luar-daerah",
        serviceName: "Mutasi Luar Daerah",
        samsatId: "samsat-jakarta-timur",
        wilayah: "Jakarta Timur",
        biayaJasa: 1650000,
        biayaJasaR4: 1650000,
        biayaJasaR2: 650000,
        jasaR4Enabled: true,
        jasaR2Enabled: true,
        biayaAntarJemput: 50000,
        antarJemputEnabled: true,
        opsenPkb: { nominal: 143000, enabled: true },
        components: [
          { pricingItemId: "mutasi-legalisir", enabled: true, required: true },
          { pricingItemId: "mutasi-daftar-bpkb", enabled: true, required: true },
        ],
        active: true,
      });

      const mutRes = await fetch(
        `${baseUrl}/api/v1/public/pricing?serviceId=svc-mut-antar&samsatId=samsat-jakarta-timur&samsatTujuanId=samsat-bekasi&tipeKendaraan=Mobil`
      );
      assert.strictEqual(mutRes.status, 200);
      const mutData = ((await mutRes.json()) as any).data;

      assert.strictEqual(mutData.estimasiBiayaJasa, 1650000);
      const itemMap = new Map<string, number>(
        (mutData.rincianResmi || []).map((it: any) => [it.namaItem, it.nominal])
      );
      assert.strictEqual(itemMap.get("Legalisir"), 115000, "Origin override mutasi-legalisir must apply");
      assert.strictEqual(itemMap.get("Daftar BPKB"), 225000, "Destination override mutasi-daftar-bpkb must apply");
    });

    await t.test("4. Estimation template DB edit reflects immediately on public /pricing endpoint", async () => {
      const orig = estimationService.getTemplateById("template-pajak-tahunan-r4")!;
      const updatedTpl = {
        ...orig,
        swdklljPokok: 160000,
        biayaCetakSkp: 120000,
      };
      getDb()
        .prepare("UPDATE estimation_templates SET data_json = ?, updated_at = datetime('now') WHERE id = ?")
        .run(JSON.stringify(updatedTpl), orig.id);

      const res = await fetch(
        `${baseUrl}/api/v1/public/pricing?serviceId=svc-perp-1th&samsatId=samsat-jakarta-selatan&tipeKendaraan=Mobil&nominalPkbTerakhir=1000000`
      );
      assert.strictEqual(res.status, 200);
      const data = ((await res.json()) as any).data;
      assert.strictEqual(data.estimasiSwdklljDefault, 160000);
      assert.strictEqual(data.estimasiSwdklljTotal, 160000);
    });

    await t.test("5. Public /pricing overdue breakdown exposes 'Proses dan ACC ID' instead of 'Cetak SKP' and omits legacy R2 350k ACC ID", async () => {
      for (const vehicle of ["Mobil", "Motor"] as const) {
        const res = await fetch(
          `${baseUrl}/api/v1/public/pricing?serviceId=svc-perp-1th&samsatId=samsat-jakarta-timur&tipeKendaraan=${vehicle}&nominalPkbTerakhir=1000000&pkbBerlakuSd=2025-01-01`
        );
        assert.strictEqual(res.status, 200);
        const data = ((await res.json()) as any).data;
        const names = (data.rincianResmi || []).map((it: any) => it.namaItem);
        assert.ok(
          names.includes("Proses dan ACC ID"),
          `${vehicle} overdue public pricing must include 'Proses dan ACC ID', got: ${JSON.stringify(names)}`
        );
        assert.ok(
          !names.some((n: string) => /cetak\s*skp/i.test(n)),
          `${vehicle} overdue public pricing must not show 'Cetak SKP', got: ${JSON.stringify(names)}`
        );
      }
    });
  } finally {
    await new Promise<void>((resolve) => server.close(() => resolve()));
  }
});
