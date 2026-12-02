import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import http from "node:http";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { createApp } from "../server/src/app";
import { db } from "../server/src/database/db";
import { ApiPricingProvider } from "../src/data/api/apiPricingProvider";
import { pricingRepository } from "../src/data/repositories/pricingRepository";
import { pricingStore } from "../src/app/data/pricingStore";
import { buildInitialSamsatProcessesForOrder } from "../server/src/utils/samsatComponentSync";
import { generateToken } from "../server/src/utils/crypto";
import {
  NATIONAL_TARGET_ID,
  formatSamsatRegionParts,
  getSamsatSearchableText,
  isMasterComponentActive,
  buildDualDraftMapForTarget,
  areDualDraftMapsEqual,
  resolveDualSourceDisplay,
} from "../src/domain/pricing/hargaDasarHelpers";
import {
  resolveTariff,
  resolveActiveServiceComponents,
} from "../src/domain/pricing/pricingResolver";

const currentDir = path.dirname(fileURLToPath(import.meta.url));
const rootDir = path.resolve(currentDir, "..");

function startTestServer(): Promise<{ server: http.Server; baseUrl: string }> {
  return new Promise((resolve) => {
    const app = createApp();
    const server = http.createServer(app);
    server.keepAliveTimeout = 65000;
    server.listen(0, "127.0.0.1", () => {
      const addr = server.address();
      const port = typeof addr === "object" && addr ? addr.port : 0;
      resolve({ server, baseUrl: `http://127.0.0.1:${port}` });
    });
  });
}

async function loginWithCredentials(
  baseUrl: string,
  email: string,
  password: string
): Promise<string> {
  const res = await fetch(`${baseUrl}/api/auth/login`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ email, password }),
  });
  assert.strictEqual(res.status, 200, `Login failed for ${email}`);
  const body = (await res.json()) as any;
  return body.data.token;
}

function collectFiles(dir: string, exts: string[]): string[] {
  const out: string[] = [];
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      out.push(...collectFiles(full, exts));
    } else if (exts.some((ext) => entry.name.endsWith(ext))) {
      out.push(full);
    }
  }
  return out;
}

test("Harga Dasar Samsat Simultaneous R4/R2, Konfigurasi Komponen & Apply-All Suite", async (t) => {
  const { server, baseUrl } = await startTestServer();
  const prevToken = process.env.AUTH_TOKEN;

  try {
    const adminToken = await loginWithCredentials(baseUrl, "svp@birojasa.com", "admin123");
    process.env.AUTH_TOKEN = adminToken;

    const apiProvider = new ApiPricingProvider(`${baseUrl}/api`);
    await apiProvider.initFromApi();
    pricingRepository.setProvider(apiProvider);
    await pricingStore.initFromApi();

    const hdsSrc = fs.readFileSync(
      path.join(rootDir, "src/app/components/HargaDasarSamsat.tsx"),
      "utf8"
    );
    const dialogSrc = fs.readFileSync(
      path.join(rootDir, "src/app/components/ComponentConfigDialog.tsx"),
      "utf8"
    );

    await t.test("Layout 1-6: Unified 6-column table in exact order, Konfigurasi Komponen on tab row, zero vehicle switcher, zero internal codes, zero Konfigurasi Samsat", () => {
      // No R4/R2 switcher or split vehicle tables in HargaDasarSamsat
      assert.strictEqual(hdsSrc.includes("selectedVehicle"), false, "Vehicle switcher state must be removed");
      assert.strictEqual(hdsSrc.includes("setSelectedVehicle"), false, "Vehicle switcher setter must be removed");
      assert.strictEqual(hdsSrc.includes("renderVehiclePricingTable"), false, "Separate vehicle pricing tables must not exist");
      assert.ok(hdsSrc.includes("renderUnifiedPricingTable(filteredCategoryComponents)"));

      // Verify exact 6 columns in exact order
      const expectedHeaders = [
        "Nama Komponen",
        "Standar Nasional R4",
        "Tarif Berlaku R4",
        "Standar Nasional R2",
        "Tarif Berlaku R2",
        "Sumber",
      ];
      let prevPos = hdsSrc.indexOf("renderUnifiedPricingTable =");
      assert.ok(prevPos > 0);
      for (const header of expectedHeaders) {
        const nextPos = hdsSrc.indexOf(`>${header}</th>`, prevPos);
        assert.ok(nextPos > prevPos, `Header '${header}' must appear in exact order`);
        prevPos = nextPos;
      }

      // Konfigurasi Komponen must NOT be in the Left Panel, and MUST sit on the Category Tab row
      const posAsideEnd = hdsSrc.indexOf("</aside>");
      const posKonfigTrigger = hdsSrc.indexOf('requestTransition({ type: "openConfig" })');
      assert.ok(posAsideEnd > 0 && posKonfigTrigger > posAsideEnd, "Konfigurasi Komponen must be outside Left Panel");
      const posTabRow = hdsSrc.indexOf("Semua Komponen");
      const posTableRender = hdsSrc.indexOf("renderUnifiedPricingTable(filteredCategoryComponents)");
      assert.ok(posTabRow > 0 && posKonfigTrigger > posTabRow && posKonfigTrigger < posTableRender, "Konfigurasi Komponen must align on category tab row");

      // Category tabs must guard unsaved dirty changes
      assert.ok(hdsSrc.includes('requestTransition({ type: "category", category: tab.id })'));

      // Zero internal component codes rendered in UI
      assert.strictEqual(hdsSrc.includes("comp.code"), false);
      assert.strictEqual(dialogSrc.includes("comp.code"), false);
      assert.strictEqual(/MK-\d+|MM-\d+/.test(hdsSrc), false);
      assert.strictEqual(/MK-\d+|MM-\d+/.test(dialogSrc), false);

      // Zero leftover Konfigurasi Samsat anywhere in src/
      const srcFiles = collectFiles(path.join(rootDir, "src"), [".ts", ".tsx"]);
      for (const file of srcFiles) {
        const content = fs.readFileSync(file, "utf8");
        assert.strictEqual(
          content.includes("Konfigurasi Samsat"),
          false,
          `${file} must not contain 'Konfigurasi Samsat'`
        );
        assert.strictEqual(
          content.includes("SamsatConfigDialog"),
          false,
          `${file} must not reference SamsatConfigDialog`
        );
      }
      assert.strictEqual(
        fs.existsSync(path.join(rootDir, "src/app/components/SamsatConfigDialog.tsx")),
        false,
        "SamsatConfigDialog.tsx must not exist"
      );
    });

    await t.test("Component Config 7-10: Konfigurasi Komponen UI controls, search, category & status filters", () => {
      assert.ok(hdsSrc.includes("Konfigurasi Komponen"));
      assert.ok(dialogSrc.includes("Semua"));
      assert.ok(dialogSrc.includes("Aktif"));
      assert.ok(dialogSrc.includes("Nonaktif"));
      assert.ok(dialogSrc.includes("Mutasi Keluar"));
      assert.ok(dialogSrc.includes("Mutasi Masuk"));
      assert.ok(dialogSrc.includes("Nonaktifkan Komponen?"));
      assert.ok(dialogSrc.includes("Aktifkan Komponen?"));
      assert.ok(
        dialogSrc.includes(
          "Komponen ini tidak akan ditampilkan dalam pengelolaan tarif aktif dan tidak akan tersedia untuk transaksi baru. Tarif yang tersimpan dan data transaksi historis tetap dipertahankan."
        )
      );
      assert.ok(
        dialogSrc.includes(
          "Komponen ini akan tersedia kembali dalam pengelolaan tarif dan transaksi baru."
        )
      );

      // Search + filter simulation over national items
      const allItems = pricingStore.getNationalPricingItems();
      assert.ok(allItems.some((c) => c.category === "Mutasi Keluar"));
      assert.ok(allItems.some((c) => c.category === "Mutasi Masuk"));
      assert.ok(allItems.every((c) => typeof isMasterComponentActive(c) === "boolean"));
    });

    await t.test("Component Config 11-16: Deactivate/reactivate API & store, RBAC 403, historical preservation, new-order block & reactivation restore", async () => {
      const targetComp = pricingStore.getNationalPricingItems()[0];
      const targetSamsat = pricingStore.getSamsats()[0];
      assert.ok(targetComp && targetSamsat);

      // Ensure known R4/R2 default + regional override + historical order before deactivation
      await pricingStore.updateNationalDefault(targetComp.id, {
        basePrice: 110000,
        biayaDasar: 110000,
        basePriceR2: 55000,
        biayaDasarR2: 55000,
        isConfigured: true,
        active: true,
        isActive: true,
        activeR2: true,
        isActiveR2: true,
      });
      await pricingStore.saveSamsatRowOverrides(targetSamsat.id, { [targetComp.id]: 145000 }, "Mobil");
      await pricingStore.saveSamsatRowOverrides(targetSamsat.id, { [targetComp.id]: 72000 }, "Motor");

      const samsatCountBefore = pricingStore.getSamsats().length;

      // Track DB order count before deactivation
      const orderSnapshotBefore = (db.prepare("SELECT COUNT(*) AS cnt FROM orders").get() as any).cnt;
      const finToken = generateToken({
        userId: "3",
        email: "finance@birojasa.com",
        nama: "Finance User",
        jabatan: "FINANCE",
        role: "finance",
      });
      const messengerToken = generateToken({
        userId: "4",
        email: "budi.messenger@birojasa.com",
        nama: "Budi Santoso",
        jabatan: "MESSENGER",
        role: "messenger",
      });

      // RBAC 403 check on PATCH /status & POST /apply-all
      const r403Fin = await fetch(`${baseUrl}/api/pricing/samsat/${encodeURIComponent(targetComp.id)}/status`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json", Authorization: `Bearer ${finToken}` },
        body: JSON.stringify({ active: false }),
      });
      assert.strictEqual(r403Fin.status, 403);

      const r403Msg = await fetch(`${baseUrl}/api/pricing/samsat/${encodeURIComponent(targetComp.id)}/apply-all`, {
        method: "POST",
        headers: { "Content-Type": "application/json", Authorization: `Bearer ${messengerToken}` },
        body: JSON.stringify({}),
      });
      assert.strictEqual(r403Msg.status, 403);

      // Invalid payload -> 400
      const r400Bad = await fetch(`${baseUrl}/api/pricing/samsat/${encodeURIComponent(targetComp.id)}/status`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json", Authorization: `Bearer ${adminToken}` },
        body: JSON.stringify({ active: "nope" }),
      });
      assert.strictEqual(r400Bad.status, 400);

      // Unknown component -> 404
      const r404 = await fetch(`${baseUrl}/api/pricing/samsat/does-not-exist-comp/status`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json", Authorization: `Bearer ${adminToken}` },
        body: JSON.stringify({ active: false }),
      });
      assert.strictEqual(r404.status, 404);

      // Deactivate component via store -> hits PATCH /api/pricing/samsat/:id/status
      const deactivated = await pricingStore.updateMasterComponentStatus(targetComp.id, false);
      assert.strictEqual(deactivated.active, false);
      assert.strictEqual(isMasterComponentActive(deactivated), false);
      assert.strictEqual(pricingStore.getSamsats().length, samsatCountBefore, "Deactivating component must NOT change Samsat office count");

      // Redundant deactivate -> 409
      const r409Redundant = await fetch(`${baseUrl}/api/pricing/samsat/${encodeURIComponent(targetComp.id)}/status`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json", Authorization: `Bearer ${adminToken}` },
        body: JSON.stringify({ active: false }),
      });
      assert.strictEqual(r409Redundant.status, 409);

      // Apply-all while component inactive -> 400
      const r400ApplyInactive = await fetch(`${baseUrl}/api/pricing/samsat/${encodeURIComponent(targetComp.id)}/apply-all`, {
        method: "POST",
        headers: { "Content-Type": "application/json", Authorization: `Bearer ${adminToken}` },
        body: JSON.stringify({}),
      });
      assert.strictEqual(r400ApplyInactive.status, 400);

      // Verify historical override tariffs remain stored in DB while inactive
      const dbPricing = db
        .prepare("SELECT biaya_dasar, biaya_dasar_r2, is_active, is_active_r2 FROM samsat_pricing WHERE id = ?")
        .get(targetComp.id) as any;
      assert.strictEqual(dbPricing.biaya_dasar, 110000);
      assert.strictEqual(dbPricing.biaya_dasar_r2, 55000);
      assert.strictEqual(dbPricing.is_active, 0);
      assert.strictEqual(dbPricing.is_active_r2, 0);

      const dbOverrides = db
        .prepare("SELECT tipe_kendaraan, nominal FROM samsat_operational_tariffs WHERE samsat_id = ? AND pricing_item_id = ?")
        .all(targetSamsat.id, targetComp.id) as any[];
      assert.strictEqual(dbOverrides.length, 2, "Deactivation must preserve existing R4 & R2 overrides");

      // Resolver exclusion + disabled status
      const resolvedDisabled = pricingStore.resolveEffectiveTariff(targetSamsat.id, targetComp.id, "STANDARD", "Mobil");
      assert.strictEqual(resolvedDisabled.status, "DISABLED_ITEM");
      const activeList = resolveActiveServiceComponents({
        masterItems: pricingStore.getNationalPricingItems(),
        overrides: [],
        samsatId: targetSamsat.id,
        vehicleType: "Mobil",
      });
      assert.strictEqual(activeList.some((x) => x.masterItem.id === targetComp.id), false);

      // buildInitialSamsatProcessesForOrder skips disabled component
      const initialProcs = buildInitialSamsatProcessesForOrder({
        serviceCategory: "MUTASI",
        layanan: targetComp.category,
        kendaraan: "Mobil",
        samsatAsalId: targetSamsat.id,
        costBreakdown: [
          { pricingItemId: targetComp.id, name: targetComp.name, nominal: 145000, status: "ENABLED" },
        ],
      });
      assert.strictEqual(
        initialProcs.some((p) => p.pricingItemId === targetComp.id),
        false,
        "Order Samsat processes builder must exclude inactive component"
      );

      // New order submission referencing inactive component must be rejected with 400 COMPONENT_INACTIVE
      const rejectedOrderRes = await fetch(`${baseUrl}/api/orders`, {
        method: "POST",
        headers: { "Content-Type": "application/json", Authorization: `Bearer ${adminToken}` },
        body: JSON.stringify({
          customer: "QA Test Customer",
          nomorHP: "081234567890",
          nopol: "B 1234 QA",
          jenisKendaraan: "Mobil",
          layanan: targetComp.category,
          samsatId: targetSamsat.id,
          biayaSamsat: 145000,
          biayaJasa: 50000,
          totalBiaya: 195000,
          costBreakdown: [
            {
              itemId: targetComp.id,
              name: targetComp.name,
              category: "Komponen Samsat",
              source: "HargaDasarSamsat",
              nominal: 145000,
            },
          ],
        }),
      });
      assert.strictEqual(rejectedOrderRes.status, 400);
      const rejectedBody = (await rejectedOrderRes.json()) as any;
      assert.strictEqual(rejectedBody.error?.code || rejectedBody.code, "COMPONENT_INACTIVE");
      const orderSnapshotAfter = (db.prepare("SELECT COUNT(*) AS cnt FROM orders").get() as any).cnt;
      assert.strictEqual(orderSnapshotAfter, orderSnapshotBefore);

      // Reactivate component -> must restore exact preserved R4/R2 pricing & overrides
      const reactivated = await pricingStore.updateMasterComponentStatus(targetComp.id, true);
      assert.strictEqual(reactivated.active, true);
      const resolvedR4 = pricingStore.resolveEffectiveTariff(targetSamsat.id, targetComp.id, "STANDARD", "Mobil");
      const resolvedR2 = pricingStore.resolveEffectiveTariff(targetSamsat.id, targetComp.id, "STANDARD", "Motor");
      assert.strictEqual(resolvedR4.status, "CONFIGURED_OVERRIDE");
      assert.strictEqual(resolvedR2.status, "CONFIGURED_OVERRIDE");
      assert.strictEqual(resolvedR4.effectivePrice, 145000);
      assert.strictEqual(resolvedR2.effectivePrice, 72000);

      // Audit logs recorded for DEACTIVATE_COMPONENT & ACTIVATE_COMPONENT
      const auditRows = db
        .prepare("SELECT action, details FROM audit_logs WHERE details LIKE ? ORDER BY created_at DESC LIMIT 10")
        .all(`%${targetComp.name}%`) as any[];
      assert.ok(auditRows.some((r) => r.action === "DEACTIVATE_COMPONENT"));
      assert.ok(auditRows.some((r) => r.action === "ACTIVATE_COMPONENT"));
    });

    await t.test("Component Creation & Apply-All 17-24: Simplified modal (no Cakupan/Keterangan), Terapkan ke Seluruh Samsat prompt, Tidak vs Ya atomic fan-out, rollback & duplicate prevention", async () => {
      // UI contract checks
      assert.strictEqual(hdsSrc.includes("Cakupan Kendaraan"), false, "Cakupan Kendaraan must be removed");
      assert.strictEqual(hdsSrc.includes("Keterangan (Opsional)"), false, "Optional Keterangan must be removed");
      assert.ok(hdsSrc.includes("Nama Komponen"));
      assert.ok(hdsSrc.includes("Kategori Mutasi"));
      assert.ok(hdsSrc.includes("Tarif Standar Mobil (R4)"));
      assert.ok(hdsSrc.includes("Tarif Standar Motor (R2)"));
      assert.ok(hdsSrc.includes("Terapkan Komponen ke Seluruh Samsat?"));
      assert.ok(hdsSrc.includes("Tidak, Selesai"));
      assert.ok(hdsSrc.includes("Ya, Terapkan ke Seluruh Samsat"));

      // Case A: Create component and choose "Tidak, Selesai" -> only national catalog entry, 0 office rows
      const compCatalogOnly = await pricingStore.addMasterSamsatComponent({
        name: "Biaya Uji Katalog Only",
        category: "Mutasi Keluar",
        vehicleScope: "ALL",
        basePrice: 80000,
        basePriceR2: 40000,
        active: true,
        activeR2: true,
      });
      assert.ok(compCatalogOnly.id);
      assert.strictEqual(compCatalogOnly.basePrice, 80000);
      assert.strictEqual(compCatalogOnly.basePriceR2, 40000);

      const overrideRowsCatalogOnly = db
        .prepare("SELECT COUNT(*) AS cnt FROM samsat_operational_tariffs WHERE pricing_item_id = ?")
        .get(compCatalogOnly.id) as any;
      assert.strictEqual(overrideRowsCatalogOnly.cnt, 0, "Tidak, Selesai must NOT create per-Samsat rows");

      // Case B: Create component and choose "Ya, Terapkan ke Seluruh Samsat" -> atomically populates ALL active Samsats for R4 & R2
      const compApplyAll = await pricingStore.addMasterSamsatComponent({
        name: "Biaya Uji Apply Seluruh Samsat",
        category: "Mutasi Masuk",
        vehicleScope: "ALL",
        basePrice: 95000,
        basePriceR2: 48000,
        active: true,
        activeR2: true,
      });
      const expectedEligible = (
        db.prepare("SELECT COUNT(*) AS cnt FROM samsat_offices WHERE status_aktif = 1 AND id != '-'").get() as any
      ).cnt;
      assert.ok(expectedEligible >= 514);

      const applyRes = await pricingStore.applyMasterComponentToAllSamsats(compApplyAll.id, {
        basePriceR4: 95000,
        basePriceR2: 48000,
      });
      assert.strictEqual(applyRes.totalOffices, expectedEligible);
      assert.strictEqual(applyRes.appliedCount, expectedEligible);
      assert.strictEqual(applyRes.r4Nominal, 95000);
      assert.strictEqual(applyRes.r2Nominal, 48000);

      const dbCountR4 = (
        db.prepare("SELECT COUNT(*) AS cnt FROM samsat_operational_tariffs WHERE pricing_item_id = ? AND tipe_kendaraan = 'Mobil' AND nominal = 95000").get(compApplyAll.id) as any
      ).cnt;
      const dbCountR2 = (
        db.prepare("SELECT COUNT(*) AS cnt FROM samsat_operational_tariffs WHERE pricing_item_id = ? AND tipe_kendaraan = 'Motor' AND nominal = 48000").get(compApplyAll.id) as any
      ).cnt;
      assert.strictEqual(dbCountR4, expectedEligible);
      assert.strictEqual(dbCountR2, expectedEligible);

      // Re-applying exact same tariffs returns 409 ALREADY_APPLIED (prevents duplicate submission)
      const dupRes = await fetch(`${baseUrl}/api/pricing/samsat/${encodeURIComponent(compApplyAll.id)}/apply-all`, {
        method: "POST",
        headers: { "Content-Type": "application/json", Authorization: `Bearer ${adminToken}` },
        body: JSON.stringify({ basePriceR4: 95000, basePriceR2: 48000 }),
      });
      assert.strictEqual(dupRes.status, 409);

      // Simulated API error during apply-all rejects cleanly without mutating in-flight state permanently
      const origApply = apiProvider.applySamsatComponentToAll.bind(apiProvider);
      apiProvider.applySamsatComponentToAll = async () => {
        throw new Error("Simulated apply-all network timeout");
      };
      await assert.rejects(
        () => pricingStore.applyMasterComponentToAllSamsats(compCatalogOnly.id, { basePriceR4: 80000, basePriceR2: 40000 }),
        /Simulated apply-all network timeout/
      );
      apiProvider.applySamsatComponentToAll = origApply;
      assert.strictEqual(pricingStore.isApplyingComponentToAll(compCatalogOnly.id), false);

      const zeroAfterFailure = (
        db.prepare("SELECT COUNT(*) AS cnt FROM samsat_operational_tariffs WHERE pricing_item_id = ?").get(compCatalogOnly.id) as any
      ).cnt;
      assert.strictEqual(zeroAfterFailure, 0);
    });

    await t.test("Regression 25-30: Authoritative region labels, dual draft dirty guard, and rollback on failure", async () => {
      // Region label formatting across Regency / City / DKI / missing metadata
      assert.strictEqual(
        formatSamsatRegionParts({
          kode_kabupaten_kota: "32.01",
          nama_kabupaten_kota: "Bogor",
          jenis_wilayah: "Kabupaten",
          nama_provinsi: "Jawa Barat",
        }).fullLabel,
        "Kabupaten Bogor · Jawa Barat"
      );
      assert.strictEqual(
        formatSamsatRegionParts({
          kode_kabupaten_kota: "32.71",
          nama_kabupaten_kota: "Bogor",
          jenis_wilayah: "Kota",
          nama_provinsi: "Jawa Barat",
        }).fullLabel,
        "Kota Bogor · Jawa Barat"
      );
      assert.strictEqual(
        formatSamsatRegionParts({
          kode_kabupaten_kota: "31.74",
          nama_kabupaten_kota: "Kota Administrasi Jakarta Selatan",
          jenis_wilayah: "Kota",
          nama_provinsi: "Daerah Khusus Ibukota Jakarta",
        }).fullLabel,
        "Kota Administrasi Jakarta Selatan · Daerah Khusus Ibukota Jakarta"
      );
      assert.strictEqual(
        formatSamsatRegionParts({
          kode_kabupaten_kota: undefined,
          nama_kabupaten_kota: undefined,
          jenis_wilayah: undefined,
          nama_provinsi: "Jawa Barat",
        }).fullLabel,
        "Jawa Barat"
      );
      assert.ok(
        getSamsatSearchableText({
          id: "x",
          name: "Samsat Bogor",
          wilayah: "Kabupaten Bogor",
          kode_kabupaten_kota: "32.01",
          nama_kabupaten_kota: "Bogor",
          jenis_wilayah: "Kabupaten",
          nama_provinsi: "Jawa Barat",
        } as any).includes("kabupaten bogor")
      );

      // Dual R4 + R2 draft dirty check
      const samsat = pricingStore.getSamsats()[0];
      const items = pricingStore.getNationalPricingItems();
      const firstId = items[0].id;
      const dualInitial = buildDualDraftMapForTarget(
        samsat.id,
        items,
        (sid, pid, jur, vt) => pricingStore.resolveEffectiveTariff(sid, pid, jur, vt)
      );
      const dualEdited = {
        ...dualInitial,
        [firstId]: { ...dualInitial[firstId], r2Text: "88888" },
      };
      assert.strictEqual(areDualDraftMapsEqual(dualInitial, dualEdited), false);

      // National default rollback check on failed updateNationalDefault
      const nationalBefore = pricingStore.getNationalPricingItems().find((i) => i.id === firstId)!.basePrice;
      const origUpdateItem = apiProvider.updateSamsatItem.bind(apiProvider);
      apiProvider.updateSamsatItem = async () => {
        throw new Error("Simulated updateSamsatItem 500");
      };
      await assert.rejects(
        () => pricingStore.updateNationalDefault(firstId, { basePrice: 777777, biayaDasar: 777777 }),
        /Simulated updateSamsatItem 500/
      );
      apiProvider.updateSamsatItem = origUpdateItem;
      const nationalAfter = pricingStore.getNationalPricingItems().find((i) => i.id === firstId)!.basePrice;
      assert.strictEqual(nationalAfter, nationalBefore, "National default store must roll back on API error");

      // National Dual draft covers NATIONAL_TARGET_ID cleanly
      const nationalDual = buildDualDraftMapForTarget(
        NATIONAL_TARGET_ID,
        items,
        (sid, pid, jur, vt) => pricingStore.resolveEffectiveTariff(sid, pid, jur, vt)
      );
      assert.strictEqual(Object.keys(nationalDual).length, items.length);

      // Independent R4 vs R2 source display accuracy (Standar / Khusus / mixed / Belum Diatur)
      const defR4 = { source: "DEFAULT", status: "CONFIGURED_DEFAULT", effectivePrice: 50000, overridePrice: null } as any;
      const defR2 = { source: "DEFAULT", status: "CONFIGURED_DEFAULT", effectivePrice: 40000, overridePrice: null } as any;
      const ovR4 = { source: "OVERRIDE", status: "CONFIGURED_OVERRIDE", effectivePrice: 85000, overridePrice: 85000 } as any;
      const ovR2 = { source: "OVERRIDE", status: "CONFIGURED_OVERRIDE", effectivePrice: 65000, overridePrice: 65000 } as any;
      const unconf = { source: "NONE", status: "NOT_CONFIGURED", effectivePrice: null, overridePrice: null } as any;

      assert.strictEqual(resolveDualSourceDisplay(defR4, defR2, false).label, "Standar");
      assert.strictEqual(resolveDualSourceDisplay(ovR4, ovR2, false).label, "Khusus");
      assert.strictEqual(resolveDualSourceDisplay(ovR4, defR2, false).label, "R4: Khusus · R2: Standar");
      assert.strictEqual(resolveDualSourceDisplay(defR4, ovR2, false).label, "R4: Standar · R2: Khusus");
      assert.strictEqual(resolveDualSourceDisplay(unconf, unconf, false).label, "Belum Diatur");
      assert.strictEqual(resolveDualSourceDisplay(null, null, true, false).label, "Belum Diatur");
      assert.strictEqual(resolveDualSourceDisplay(null, null, true, true).label, "Standar");

      // Audit fix 1: Inactive component overrides must NOT count toward Hanya Tarif Khusus / hasSamsatCustomPricing
      const cleanSamsat = pricingStore.getSamsats()[4];
      const auditComp = items[1];
      await pricingStore.saveSamsatDualRowOverrides(cleanSamsat.id, { [auditComp.id]: 123000 }, {});
      assert.strictEqual(pricingStore.hasSamsatCustomPricing(cleanSamsat.id), true, "Partial R4 override must prevent Ikut Standar Nasional");
      assert.strictEqual(pricingStore.getOfficesWithCustomPricing().has(cleanSamsat.id), true);

      await pricingStore.updateMasterComponentStatus(auditComp.id, false);
      assert.strictEqual(pricingStore.hasSamsatCustomPricing(cleanSamsat.id), false, "Inactive component override must NOT count under special tariff filter");
      assert.strictEqual(pricingStore.getOfficesWithCustomPricing().has(cleanSamsat.id), false);

      await pricingStore.updateMasterComponentStatus(auditComp.id, true);
      assert.strictEqual(pricingStore.hasSamsatCustomPricing(cleanSamsat.id), true, "Reactivation must restore special tariff visibility");
      await pricingStore.resetSamsatOverride(cleanSamsat.id, auditComp.id, "Mobil");

      // Audit fix 2: Explicit Rp 0 override on unconfigured national item must persist instead of resetting to 0 default
      const unconfComp = items.find((c) => c.isConfigured === false);
      if (unconfComp) {
        await pricingStore.saveSamsatDualRowOverrides(cleanSamsat.id, { [unconfComp.id]: 0 }, {});
        const resolvedZero = pricingStore.resolveEffectiveTariff(cleanSamsat.id, unconfComp.id, "STANDARD", "Mobil");
        assert.strictEqual(resolvedZero.source, "OVERRIDE");
        assert.strictEqual(resolvedZero.effectivePrice, 0);
        assert.strictEqual(pricingStore.hasSamsatCustomPricing(cleanSamsat.id), true);
        await pricingStore.resetSamsatOverride(cleanSamsat.id, unconfComp.id, "Mobil");
      }

      // Audit fix 3: Updating National R4 does not overwrite R2, and updating R2 does not overwrite R4
      await pricingStore.updateNationalDefault(firstId, { basePrice: 111000, biayaDasar: 111000, basePriceR2: 55000, biayaDasarR2: 55000, isConfigured: true });
      await pricingStore.updateNationalDefault(firstId, { basePrice: 119000, biayaDasar: 119000 });
      let checkItem = pricingStore.getNationalPricingItems().find((i) => i.id === firstId)!;
      assert.strictEqual(checkItem.basePrice, 119000);
      assert.strictEqual(checkItem.basePriceR2, 55000, "Updating R4 must preserve R2");
      await pricingStore.updateNationalDefault(firstId, { basePriceR2: 61000, biayaDasarR2: 61000 });
      checkItem = pricingStore.getNationalPricingItems().find((i) => i.id === firstId)!;
      assert.strictEqual(checkItem.basePrice, 119000, "Updating R2 must preserve R4");
      assert.strictEqual(checkItem.basePriceR2, 61000);

      // Audit fix 4: Duplicate component creation blocked (409) & missing R4/R2 rejected (400)
      const dupCreateRes = await fetch(`${baseUrl}/api/pricing/samsat`, {
        method: "POST",
        headers: { "Content-Type": "application/json", Authorization: `Bearer ${adminToken}` },
        body: JSON.stringify({
          name: "Biaya Uji Katalog Only",
          category: "Mutasi Keluar",
          basePrice: 80000,
          basePriceR2: 40000,
        }),
      });
      assert.strictEqual(dupCreateRes.status, 409);

      const missingR2Res = await fetch(`${baseUrl}/api/pricing/samsat`, {
        method: "POST",
        headers: { "Content-Type": "application/json", Authorization: `Bearer ${adminToken}` },
        body: JSON.stringify({
          name: "Komponen Tanpa R2",
          category: "Mutasi Keluar",
          basePrice: 80000,
        }),
      });
      assert.strictEqual(missingR2Res.status, 400);

      // Audit fix 5: apply-all overwriteExisting=false preserves custom override & returns counts
      const customPreserveOffice = pricingStore.getSamsats()[2];
      await pricingStore.saveSamsatDualRowOverrides(
        customPreserveOffice.id,
        { "mutasi-biaya-uji-katalog-only": 175000 },
        { "mutasi-biaya-uji-katalog-only": 88000 }
      );
      const applySkipRes = await pricingStore.applyMasterComponentToAllSamsats("mutasi-biaya-uji-katalog-only", {
        basePriceR4: 80000,
        basePriceR2: 40000,
        overwriteExisting: false,
      });
      assert.strictEqual(applySkipRes.skippedExistingCount, 1);
      assert.strictEqual(applySkipRes.failedCount, 0);
      assert.ok((applySkipRes.processedCount || 0) >= 514);
      assert.strictEqual(
        pricingStore.resolveEffectiveTariff(customPreserveOffice.id, "mutasi-biaya-uji-katalog-only", "STANDARD", "Mobil").effectivePrice,
        175000
      );
    });
  } finally {
    process.env.AUTH_TOKEN = prevToken;
    server.closeAllConnections?.();
    await new Promise<void>((resolve) => server.close(() => resolve()));
  }
});
