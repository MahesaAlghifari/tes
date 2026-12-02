import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import http from "node:http";
import { createApp } from "../server/src/app";
import { pricingService } from "../server/src/services/pricingService";
import { dbOrderRepository } from "../server/src/repositories/dbOrderRepository";
import { orderService } from "../server/src/services/orderService";
import { resolveServiceFee } from "../src/domain/pricing/pricingResolver";
import { isRowAnyCustomOrOverridden, isRowCustomOrOverridden } from "../src/app/components/BiayaLayanan";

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

test("SUN89 Biaya Layanan UI Revision — UI Contracts, Independent R2/R4 Persistence & Downstream Parity", async (t) => {
  const biayaSrc = fs.readFileSync(path.resolve(process.cwd(), "src/app/components/BiayaLayanan.tsx"), "utf8");
  const regionalSrc = fs.readFileSync(path.resolve(process.cwd(), "src/app/components/estimation/WorkspaceRegionalTariffPanels.tsx"), "utf8");
  const catSrc = fs.readFileSync(path.resolve(process.cwd(), "src/app/components/estimation/WorkspaceCategoryPanels.tsx"), "utf8");

  await t.test("1. Workspace V9 renders unified Tarif & Biaya Operasional 7-column table without vehicle switcher or split tabs", () => {
    assert.strictEqual(biayaSrc.includes("setTableVehicle"), false, "Main page vehicle toggle state must be removed");
    for (const col of ["Wilayah / Samsat", "Tarif R2", "Tarif R4", "Antar Saja", "Jemput Saja", "Antar Jemput", "Aksi"]) {
      assert.ok(regionalSrc.includes(col), `Unified regional tariff table must include '${col}'`);
    }
    assert.strictEqual(regionalSrc.includes("tab-section-tarif-jasa"), false);
    assert.strictEqual(regionalSrc.includes("tab-section-biaya-operasional"), false);
  });

  await t.test("2. Unified Per-Samsat Edit modal displays all 5 nominal fields without OPSEN PKB", () => {
    assert.ok(regionalSrc.includes('id: "modal-samsat-input-r2"'));
    assert.ok(regionalSrc.includes('id: "modal-samsat-input-r4"'));
    assert.ok(regionalSrc.includes('id: "modal-samsat-input-antar-saja"'));
    assert.ok(regionalSrc.includes('id: "modal-samsat-input-jemput-saja"'));
    assert.ok(regionalSrc.includes('id: "modal-samsat-input-antar-jemput"'));
    assert.strictEqual(regionalSrc.includes("renderOpsen"), false, "OPSEN PKB must remain exclusively in General Rules");
  });

  await t.test("3. Workspace V9 Category A-C preserves canonical switches, OPSEN row & fixed Rp1.000 rounding", () => {
    for (const tabId of ["parameter", "mutasi-masuk", "mutasi-keluar", "ringkasan"]) {
      assert.ok(biayaSrc.includes(`id: "${tabId}"`), `GENERAL_SECTIONS must define tab '${tabId}'`);
    }
    assert.ok(catSrc.includes('data-general-var-row={varKey}'));
    assert.ok(
      catSrc.includes("switch-comp-use-${row.id}"),
      "Every estimation component must render unified Gunakan di Estimasi switch"
    );
    assert.ok(catSrc.includes("fixed-rounding-info") && catSrc.includes("select-a4-kelipatan-pembulatan") && catSrc.includes("Kelipatan Rp 1.000"));
  });

  await t.test("4. isRowAnyCustomOrOverridden flags either R2 or R4 custom tariff cleanly", () => {
    const stdRow = {
      id: "s-1",
      layanan: "Perpanjangan 1 Tahun",
      wilayah: "Jakarta Barat",
      biayaJasa: 250000,
      biayaJasaR4: 250000,
      biayaJasaR2: 200000,
      biayaAntarJemput: 50000,
    };
    assert.strictEqual(isRowAnyCustomOrOverridden(stdRow), false);
    assert.strictEqual(isRowAnyCustomOrOverridden({ ...stdRow, biayaJasaR2: 225000 }), true);
    assert.strictEqual(isRowCustomOrOverridden({ ...stdRow, biayaJasaR2: 225000 }, "Mobil"), false);
    assert.strictEqual(isRowAnyCustomOrOverridden({ ...stdRow, biayaJasaR4: 310000 }), true);
    assert.strictEqual(isRowCustomOrOverridden({ ...stdRow, biayaJasaR4: 310000 }, "Motor"), false);
  });

  await t.test("5. Independent R2, R4 & shared courier persistence + historical order snapshot immutability", async () => {
    const { server, baseUrl } = await startTestServer();
    try {
      const token = await loginAsSvp(baseUrl);
      const serviceId = "svc-perp-1th";
      const samsatId = "samsat-jakarta-timur";

      // Create an existing order snapshot prior to tariff changes
      const existingOrder = orderService.createOrder(
        {
          customer: "Snapshot Guard Customer",
          nomorHP: "081234007777",
          nopol: "B 7777 SNP",
          layanan: "Perpanjangan 1 Tahun",
          wilayah: "Jakarta Timur",
          jenisKendaraan: "Motor",
          nominalPkbTerakhir: 250000,
          nominalSwdkllj: 35000,
          biayaJasa: 200000,
          biayaAntarJemput: 50000,
          biayaSamsat: 285000,
          totalBiaya: 535000,
          totalEstimasi: 535000,
          payment: { tipePembayaran: "Bayar di Akhir", totalBiaya: 535000, dibayar: 0, kurang: 535000 },
        } as any,
        { userId: "usr-1", email: "svp@birojasa.com", nama: "SVP Test", role: "administrator", jabatan: "SVP" }
      );

      // Find existing canonical service row id for Perpanjangan 1 Tahun + Jakarta Timur
      // Find existing row or seed via POST /api/pricing/services
      const listRes = await fetch(`${baseUrl}/api/pricing/services`, {
        headers: { Authorization: `Bearer ${token}` },
      });
      assert.strictEqual(listRes.status, 200);
      const listBody = (await listRes.json()) as any;
      const rows = (listBody.data || []) as any[];
      let targetRow = rows.find(
        (r: any) =>
          (r.serviceId === serviceId || r.service_id === serviceId) &&
          (r.samsatId === samsatId || r.samsat_id === samsatId)
      );
      if (!targetRow) {
        const createRes = await fetch(`${baseUrl}/api/pricing/services`, {
          method: "POST",
          headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` },
          body: JSON.stringify({
            id: `${serviceId}:${samsatId}`,
            serviceId,
            serviceName: "Perpanjangan 1 Tahun",
            samsatId,
            wilayah: "Jakarta Timur",
            biayaJasa: 250000,
            biayaJasaLengkap: 250000,
            biayaJasaR4: 250000,
            biayaJasaR2: 200000,
            jasaR4Enabled: true,
            jasaR2Enabled: true,
            biayaAntarJemput: 50000,
            antarJemputEnabled: true,
            antarJemputMode: "Antar & Jemput",
          }),
        });
        assert.strictEqual(createRes.status, 201, await createRes.clone().text());
        targetRow = ((await createRes.json()) as any).data;
      }

      const resolvedSvcId = targetRow.serviceId || targetRow.service_id || serviceId;
      const resolvedSamsatId = targetRow.samsatId || targetRow.samsat_id || samsatId;
      const resolvedSvcName = targetRow.serviceName || targetRow.layanan || "Perpanjangan 1 Tahun";
      const resolvedWilayah = targetRow.wilayah || "Jakarta Timur";

      // Step A: Update R2 independently via API -> must preserve existing R4
      const putR2 = await fetch(`${baseUrl}/api/pricing/services/${encodeURIComponent(targetRow.id)}`, {
        method: "PUT",
        headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` },
        body: JSON.stringify({
          ...targetRow,
          serviceId: resolvedSvcId,
          serviceName: resolvedSvcName,
          samsatId: resolvedSamsatId,
          wilayah: resolvedWilayah,
          biayaJasa: 250000,
          biayaJasaLengkap: 250000,
          biayaJasaR4: 250000,
          biayaJasaR2: 215000,
          jasaR4Enabled: true,
          jasaR2Enabled: true,
          biayaAntarJemput: 60000,
          antarJemputEnabled: true,
          antarJemputMode: "Antar Saja",
        }),
      });
      assert.strictEqual(putR2.status, 200, await putR2.clone().text());

      let reloadedList = ((await (await fetch(`${baseUrl}/api/pricing/services`, { headers: { Authorization: `Bearer ${token}` } })).json()) as any).data as any[];
      let saved = reloadedList.find((r) => r.id === targetRow.id);
      assert.ok(saved, "Updated pricing row must reload via GET /api/pricing/services");
      assert.strictEqual(saved.biayaJasaR2, 215000);
      assert.strictEqual(saved.biayaJasaR4, 250000);
      assert.strictEqual(saved.biayaAntarJemput, 60000);
      assert.strictEqual(saved.antarJemputMode, "Antar Saja");

      // Step B: Update R4 independently -> must preserve R2 = 215000
      const putR4 = await fetch(`${baseUrl}/api/pricing/services/${encodeURIComponent(targetRow.id)}`, {
        method: "PUT",
        headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` },
        body: JSON.stringify({
          ...targetRow,
          serviceId: resolvedSvcId,
          serviceName: resolvedSvcName,
          samsatId: resolvedSamsatId,
          wilayah: resolvedWilayah,
          biayaJasa: 310000,
          biayaJasaLengkap: 310000,
          biayaJasaR4: 310000,
          biayaJasaR2: 215000,
          jasaR4Enabled: true,
          jasaR2Enabled: true,
          biayaAntarJemput: 60000,
          antarJemputEnabled: true,
          antarJemputMode: "Antar Saja",
        }),
      });
      assert.strictEqual(putR4.status, 200, await putR4.clone().text());

      reloadedList = ((await (await fetch(`${baseUrl}/api/pricing/services`, { headers: { Authorization: `Bearer ${token}` } })).json()) as any).data as any[];
      saved = reloadedList.find((r) => r.id === targetRow.id);
      assert.ok(saved);
      assert.strictEqual(saved.biayaJasaR2, 215000, "Saving R4 must NOT overwrite R2");
      assert.strictEqual(saved.biayaJasaR4, 310000);

      // Step C: Buat Order resolver consumes distinct R2 & R4 + shared courier fee
      const r2Resolved = resolveServiceFee({ serviceName: resolvedSvcName, vehicleType: "Motor", feeConfig: saved });
      const r4Resolved = resolveServiceFee({ serviceName: resolvedSvcName, vehicleType: "Mobil", feeConfig: saved });
      assert.strictEqual(r2Resolved.effectiveJasa, 215000);
      assert.strictEqual(r4Resolved.effectiveJasa, 310000);
      assert.strictEqual(saved.biayaAntarJemput, 60000);

      // Step D: Historical order snapshot remains immutable
      const reloadedOrder = dbOrderRepository.getByOrderNo(existingOrder.orderNo)!;
      assert.strictEqual(reloadedOrder.biayaJasa, 200000);
      assert.strictEqual(reloadedOrder.biayaAntarJemput, 50000);
      assert.strictEqual(reloadedOrder.totalEstimasi, 535000);
    } finally {
      (server as any).closeAllConnections?.();
      server.close();
    }
  });
});
