/**
 * SUN89 — Messenger Samsat Estimation Component Synchronization Test Suite
 * Verifies:
 * 1. MessengerSamsatView hides internal component codes, separates Komponen Estimasi vs Biaya Tambahan Aktual,
 *    renders Ringkasan Biaya Samsat (Estimasi Awal Order vs Biaya Tambahan Aktual vs Total Biaya Aktual),
 *    labels the button "+ Tambah Komponen", and gates notes cleanly per Patch-B.
 * 2. Auto-loaded components follow service + vehicle (R2 vs R4) General Rules, including service-wide fallback
 *    when an office override has empty `components: []`.
 * 3. Adding catalog/custom components & updating actual prices persists via SQLite async mutations while
 *    keeping original order estimation (`order.costSnapshot.totalEstimasi`) immutable.
 * 4. Locked/verified orders (`isCostVerified`, `currentStep > 4`, `samsatStatus === "Selesai"`) block edits/adds/deletes.
 */

import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import http from "node:http";

import { createApp } from "../server/src/app";
import { db } from "../server/src/database/db";
import { dbEstimationRepository } from "../server/src/repositories/dbEstimationRepository";
import { dbOrderRepository } from "../server/src/repositories/dbOrderRepository";
import { resolveOrderActiveSamsatComponents } from "../server/src/utils/samsatComponentSync";
import { DEFAULT_R2_ANNUAL_TEMPLATE, DEFAULT_R4_ANNUAL_TEMPLATE, DEFAULT_R4_BBN_TEMPLATE } from "../src/domain/estimation/defaultTemplates";
import {
  extractActiveEstimationTemplateComponents,
  isAdminAccIdOrSkpComponent,
} from "../src/domain/estimation/samsatTemplateSync";
import { hydrateStage56CostFields, resolveOrderStageCostDisplay } from "../src/domain/order/stageCostProjection";
import { estimationStore } from "../src/app/data/estimationStore";
import { permissionStore } from "../src/app/data/permissionStore";
import { pricingStore } from "../src/app/data/pricingStore";
import { pricingRepository } from "../src/data/repositories/pricingRepository";
import { ApiPricingProvider } from "../src/data/api/apiPricingProvider";
import { orderStore } from "../src/app/data/orderStore";
import { orderRepository } from "../src/data/repositories/orderRepository";
import { ApiOrderProvider } from "../src/data/api/apiOrderProvider";
import { APP_CONFIG } from "../src/app/config/appConfig";
import {
  addSamsatComponentToOrderAsync,
  buildMergedSamsatComponentsForTask,
  deleteSamsatComponentFromOrderAsync,
  isMessengerActualConfirmed,
  isOrderSamsatLocked,
  startSamsatProcessAction,
  updateMessengerComponentAsync,
  updateMessengerComponentPriceAsync,
} from "../src/app/data/messengerTaskAdapter";

const ROOT = process.cwd();
const MESSENGER_VIEW_PATH = path.join(ROOT, "src/app/components/messenger/MessengerSamsatView.tsx");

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

async function loginUser(
  baseUrl: string,
  email: string,
  password: string
): Promise<{ token: string; user: any }> {
  const res = await fetch(`${baseUrl}/api/auth/login`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ email, password }),
  });
  assert.strictEqual(res.status, 200);
  const body = (await res.json()) as any;
  const token = body?.data?.token || body?.token;
  assert.ok(token);
  return { token, user: body?.data?.user || {} };
}

test("Messenger Samsat Sync — UI Contracts & Clean Separation", () => {
  const viewSrc = fs.readFileSync(MESSENGER_VIEW_PATH, "utf8");

  // Internal component codes removed from Messenger Samsat UI
  assert.doesNotMatch(viewSrc, /\{comp\.code &&/);
  assert.doesNotMatch(viewSrc, /\{item\.code &&/);

  // Explicit separation & clear Indonesian naming
  assert.match(viewSrc, /section-komponen-estimasi/);
  assert.match(viewSrc, /Komponen Estimasi/);
  assert.match(viewSrc, /section-biaya-tambahan-aktual/);
  assert.match(viewSrc, /Biaya Tambahan Aktual/);
  assert.match(viewSrc, /messenger-samsat-cost-summary/);
  assert.match(viewSrc, /Total Biaya Aktual/);
  assert.match(viewSrc, /\+ Tambah Komponen/);

  // Patch-B role gating on optional note inputs
  assert.match(viewSrc, /currentUser\.role !== "messenger"/);
});

test("Messenger Samsat Sync — Service/Vehicle Auto-Load, Office Fallback, Async Actual Costs & Locks (Isolated DB)", async () => {
  const { server, baseUrl } = await startTestServer();
  const prevToken = process.env.AUTH_TOKEN;
  const prevStorage = (globalThis as any).localStorage;
  const prevApiBase = APP_CONFIG.apiBaseUrl;
  const memStore = new Map<string, string>();

  try {
    (APP_CONFIG as any).apiBaseUrl = `${baseUrl}/api`;
    const adminAuth = await loginUser(baseUrl, "svp@birojasa.com", "admin123");
    const adminToken = adminAuth.token;
    const msgRow = db
      .prepare("SELECT id, nama, email, employee_id FROM users WHERE role = 'messenger' LIMIT 1")
      .get() as { id: string; nama: string; email: string; employee_id: string } | undefined;
    const messengerAuth = await loginUser(baseUrl, msgRow?.email || "budi.messenger@birojasa.com", "messenger123");
    const messengerToken = messengerAuth.token;
    const realMsgEmpId = String(msgRow?.employee_id || messengerAuth.user?.employeeId || "EMP-0004");
    const realMsgName = String(msgRow?.nama || messengerAuth.user?.nama || "Budi Santoso");

    memStore.set("sun89_auth_token", adminToken);
    (globalThis as any).localStorage = {
      getItem: (k: string) => memStore.get(k) ?? null,
      setItem: (k: string, v: string) => memStore.set(k, v),
      removeItem: (k: string) => memStore.delete(k),
      clear: () => memStore.clear(),
    };

    process.env.AUTH_TOKEN = adminToken;
    const pricingProvider = new ApiPricingProvider(`${baseUrl}/api`);
    await pricingProvider.initFromApi();
    pricingRepository.setProvider(pricingProvider);
    orderRepository.setProvider(new ApiOrderProvider(`${baseUrl}/api`));

    // Ensure at least two Mutasi Keluar items have valid tariffs in SQLite
    const upsertPricing = async (id: string, body: any) => {
      const res = await fetch(`${baseUrl}/api/pricing/samsat/${id}`, {
        method: "PUT",
        headers: { "Content-Type": "application/json", Authorization: `Bearer ${adminToken}` },
        body: JSON.stringify(body),
      });
      assert.strictEqual(res.status, 200);
    };
    await upsertPricing("mutasi-cf", {
      basePrice: 80_000,
      basePriceR2: 40_000,
      active: true,
      activeR2: true,
      vehicleScope: "ALL",
      isConfigured: true,
    });
    await upsertPricing("mutasi-legalisir", {
      basePrice: 60_000,
      basePriceR2: 30_000,
      active: true,
      activeR2: true,
      vehicleScope: "ALL",
      isConfigured: true,
    });
    await upsertPricing("mutasi-bantuan", {
      basePrice: 90_000,
      basePriceR2: 45_000,
      active: true,
      activeR2: true,
      vehicleScope: "ALL",
      isConfigured: true,
    });

    await pricingStore.initFromApi();

    // Configure Mutasi Antar Samsat at Jakarta Timur with asymmetric R2 vs R4 active components:
    // R4 -> mutasi-cf + mutasi-legalisir
    // R2 -> mutasi-cf + mutasi-bantuan (NOT mutasi-legalisir)
    await pricingStore.applyConfigToAllSamsats(
      "Mutasi Antar Samsat",
      {
        biayaJasaLengkap: 750_000,
        jasaLengkapEnabled: true,
        biayaJasaNembak: 0,
        jasaNembakEnabled: false,
        biayaAntarJemput: 50_000,
        antarJemputEnabled: true,
        components: { "mutasi-cf": true, "mutasi-legalisir": true, "mutasi-bantuan": false },
        componentsR2: { "mutasi-cf": true, "mutasi-legalisir": false, "mutasi-bantuan": true },
      },
      { applyKomponenSamsat: true, applyBiayaLayanan: false, applyBiayaTambahan: false, applyBiayaLainnya: false },
      "PRESERVE_EXISTING_CUSTOM"
    );

    // Also create a blank-components office config for Bekasi to test service-wide fallback in samsatComponentSync
    db.prepare(
      `INSERT OR REPLACE INTO service_pricing_configs (id, service_id, service_name, samsat_id, wilayah, biaya_jasa, biaya_antar_jemput, data_json, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`
    ).run(
      "mutasi-antar-samsat:samsat-bekasi",
      "mutasi-antar-samsat",
      "Mutasi Antar Samsat",
      "samsat-bekasi",
      "Bekasi",
      750000,
      50000,
      JSON.stringify({
        serviceId: "mutasi-antar-samsat",
        serviceName: "Mutasi Antar Samsat",
        samsatId: "samsat-bekasi",
        wilayah: "Bekasi",
        biayaJasa: 750000,
        biayaAntarJemput: 50000,
        components: [],
      }),
      new Date().toISOString()
    );

    // 1. Verify backend sync resolves R2 vs R4 strictly and falls back when office components is []
    const r4Comps = resolveOrderActiveSamsatComponents({
      layanan: "Mutasi Antar Samsat",
      serviceId: "mutasi-antar-samsat",
      jenisKendaraan: "Mobil",
      wilayahSamsatAsal: "Jakarta Timur",
      samsatAsalId: "samsat-jakarta-timur",
      wilayahSamsatTujuan: "Bekasi",
      samsatTujuanId: "samsat-bekasi",
    });
    const r2Comps = resolveOrderActiveSamsatComponents({
      layanan: "Mutasi Antar Samsat",
      serviceId: "mutasi-antar-samsat",
      jenisKendaraan: "Motor",
      wilayahSamsatAsal: "Bekasi",
      samsatAsalId: "samsat-bekasi",
      wilayahSamsatTujuan: "Jakarta Timur",
      samsatTujuanId: "samsat-jakarta-timur",
    });

    assert.ok(r4Comps.some((c) => c.id === "mutasi-legalisir" && c.nominal === 60_000));
    assert.ok(!r4Comps.some((c) => c.id === "mutasi-bantuan"));
    assert.ok(r2Comps.some((c) => c.id === "mutasi-bantuan" && c.nominal === 45_000));
    assert.ok(!r2Comps.some((c) => c.id === "mutasi-legalisir"));

    // 2. Create an R4 Mutasi order and start Samsat as assigned Messenger
    const createRes = await fetch(`${baseUrl}/api/orders`, {
      method: "POST",
      headers: { "Content-Type": "application/json", Authorization: `Bearer ${adminToken}` },
      body: JSON.stringify({
        customer: "Messenger Component Tester",
        nomorHP: "0812888999",
        layanan: "Mutasi Antar Samsat",
        wilayah: "Jakarta Timur",
        samsatAsalId: "samsat-jakarta-timur",
        wilayahSamsatAsal: "Jakarta Timur",
        wilayahSamsatTujuan: "Bekasi",
        samsatTujuanId: "samsat-bekasi",
        nopol: "B 7777 MS",
        jenisKendaraan: "Mobil",
        nominalPkbTerakhir: 1_000_000,
        biayaJasa: 750_000,
        biayaSamsat: 140_000,
        totalBiaya: 890_000,
        totalEstimasi: 890_000,
        costSnapshot: {
          serviceId: "mutasi-antar-samsat",
          serviceName: "Mutasi Antar Samsat",
          samsatId: "samsat-jakarta-timur",
          samsatName: "Jakarta Timur",
          metodeLayanan: "Datang Langsung",
          biayaJasa: 750_000,
          biayaSamsat: 140_000,
          biayaAntarJemput: 0,
          biayaLainnya: 0,
          pkb: 0,
          swdkllj: 0,
          dendaSwdkllj: 0,
          totalEstimasi: 890_000,
          breakdown: [],
          createdAt: new Date().toISOString(),
        },
        messenger: realMsgName,
        samsatMessenger: realMsgName,
        samsatMessengerId: realMsgEmpId,
        currentStep: 4,
        currentStageName: "Proses Samsat",
      }),
    });
    assert.strictEqual(createRes.status, 201);
    const createdBody = (await createRes.json()) as any;
    const createdOrder = createdBody.data;
    const orderNo = createdOrder?.orderNo || createdOrder?.id;
    assert.ok(orderNo);

    // Move order into Stage 4 Proses Samsat assigned to Messenger
    dbOrderRepository.updateOrder(orderNo, {
      samsatMessenger: realMsgName,
      samsatMessengerId: realMsgEmpId,
      samsatStatus: "Menuju Samsat",
      currentStep: 4,
      currentStageName: "Proses Samsat",
      taskAcceptance: {
        "Proses Samsat": {
          status: "ACCEPTED",
          isLocked: true,
          courierId: realMsgEmpId,
          courierName: realMsgName,
        },
      },
    } as any);

    // Hydrate orders via real ApiOrderProvider as Admin before switching session token to Messenger
    process.env.AUTH_TOKEN = adminToken;
    memStore.set("sun89_auth_token", adminToken);
    permissionStore.hydrateSession("administrator", { notify: false });
    const msgOrderProvider = new ApiOrderProvider(`${baseUrl}/api`);
    await msgOrderProvider.initFromApi();
    orderRepository.setProvider(msgOrderProvider);
    await orderStore.initFromApi();
    await orderStore.refresh(false);

    process.env.AUTH_TOKEN = messengerToken;
    memStore.set("sun89_auth_token", messengerToken);
    permissionStore.hydrateSession("messenger", { notify: false });

    const messengerUser = {
      userId: String(msgRow?.id || messengerAuth.user?.userId || "4"),
      userName: realMsgName,
      employeeId: realMsgEmpId,
      role: "messenger" as const,
    };

    const startRes = await startSamsatProcessAction(orderNo, messengerUser);
    assert.strictEqual(startRes.success, true, startRes.error);

    // Merged components match R4 General config cleanly
    const initialMerged = buildMergedSamsatComponentsForTask(orderStore.getOrderByNo(orderNo)!);
    assert.ok(initialMerged.some((c) => c.componentId === "mutasi-cf" && !c.addedManually));
    assert.ok(initialMerged.some((c) => c.componentId === "mutasi-legalisir" && !c.addedManually));

    // Add field component from catalog + custom component asynchronously to SQLite
    const addCatalogRes = await addSamsatComponentToOrderAsync(
      orderNo,
      { id: "mutasi-bantuan", name: "Bantuan", category: "Mutasi Keluar", nominal: 120_000, addedManually: true },
      messengerUser
    );
    assert.strictEqual(addCatalogRes.success, true, addCatalogRes.error);

    const addCustomRes = await addSamsatComponentToOrderAsync(
      orderNo,
      { name: "Fotokopi & Materai", category: "Tambahan Lapangan", nominal: 35_000, isCustom: true, addedManually: true },
      messengerUser
    );
    assert.strictEqual(addCustomRes.success, true, addCustomRes.error);

    // Update actual price of estimated Cek Fisik
    const editRes = await updateMessengerComponentPriceAsync(orderNo, "mutasi-cf", 100_000, messengerUser);
    assert.strictEqual(editRes.success, true, editRes.error);

    // Verify original order estimation remains immutable in DB while Biaya Tambahan & actual prices persisted
    const persistedOrderRes = await fetch(`${baseUrl}/api/orders/${encodeURIComponent(orderNo)}`, {
      headers: { Authorization: `Bearer ${adminToken}` },
    });
    assert.strictEqual(persistedOrderRes.status, 200);
    const persisted = ((await persistedOrderRes.json()) as any).data;
    assert.strictEqual(persisted.costSnapshot.totalEstimasi, 890_000);
    assert.strictEqual(persisted.payment.totalBiaya, 890_000);
    assert.strictEqual(persisted.messengerComponentProgress["mutasi-cf"].actualOrderPrice, 100_000);
    assert.strictEqual(persisted.messengerComponentProgress["mutasi-bantuan"].addedManually, true);
    assert.strictEqual(persisted.messengerComponentProgress["mutasi-bantuan"].actualOrderPrice, 120_000);
    assert.ok(
      Object.values(persisted.messengerComponentProgress).some(
        (c: any) => c.name === "Fotokopi & Materai" && c.isCustom && c.actualOrderPrice === 35_000
      )
    );

    // Delete added catalog item asynchronously and confirm persisted removal
    const delRes = await deleteSamsatComponentFromOrderAsync(orderNo, "mutasi-bantuan", messengerUser);
    assert.strictEqual(delRes.success, true, delRes.error);
    assert.strictEqual(orderStore.getOrderByNo(orderNo)?.messengerComponentProgress?.["mutasi-bantuan"], undefined);

    // Wait briefly or keep updates synchronous via dbOrderRepository before lock test so no dangling fetch occurs after server.close()
    dbOrderRepository.updateOrder(orderNo, {
      stage5CostVerified: true,
      costVerifiedAt: new Date().toISOString(),
      costVerifiedBy: "finance",
    } as any);
    orderStore.updateOrder(orderNo, {
      stage5CostVerified: true,
      costVerifiedAt: new Date().toISOString(),
      costVerifiedBy: "finance",
    } as any);
    assert.strictEqual(isOrderSamsatLocked(orderStore.getOrderByNo(orderNo)!), true);
    const lockedAttempt = await addSamsatComponentToOrderAsync(
      orderNo,
      { name: "Blocked Item", nominal: 10_000, isCustom: true, addedManually: true },
      messengerUser
    );
    assert.strictEqual(lockedAttempt.success, false);

    // 3. Perpanjangan 1 Tahun — General Estimation Template R2 vs R4 isolation, disabled exclusion,
    // explicit actual confirmation, async status update, and Stage 5 no-double-counting parity
    const r2TplUpdated = {
      ...DEFAULT_R2_ANNUAL_TEMPLATE,
      components: DEFAULT_R2_ANNUAL_TEMPLATE.components.map((c) =>
        c.id === "etle" ? { ...c, isActive: false } : { ...c }
      ),
    };
    const r4TplUpdated = {
      ...DEFAULT_R4_ANNUAL_TEMPLATE,
      components: DEFAULT_R4_ANNUAL_TEMPLATE.components.map((c) =>
        c.id === "pnbp-nopil" ? { ...c, isActive: false } : { ...c }
      ),
    };
    dbEstimationRepository.saveTemplate(r2TplUpdated);
    dbEstimationRepository.saveTemplate(r4TplUpdated);
    process.env.AUTH_TOKEN = adminToken;
    memStore.set("sun89_auth_token", adminToken);
    permissionStore.hydrateSession("administrator", { notify: false });
    estimationStore.setBaseUrl(`${baseUrl}/api`);
    await estimationStore.initFromBackend({ force: true });

    const perpR2Comps = resolveOrderActiveSamsatComponents({
      layanan: "Perpanjangan 1 Tahun",
      jenisKendaraan: "Motor",
      wilayahSamsatAsal: "Jakarta Timur",
      samsatAsalId: "samsat-jakarta-timur",
    });
    const perpR4Comps = resolveOrderActiveSamsatComponents({
      layanan: "Perpanjangan 1 Tahun",
      jenisKendaraan: "Mobil",
      wilayahSamsatAsal: "Jakarta Timur",
      samsatAsalId: "samsat-jakarta-timur",
    });

    // R2 loads R2-specific active components and excludes R4-only ("jr") & disabled ("etle")
    assert.ok(perpR2Comps.some((c) => c.id === "req-nopol-ganjil-acak"));
    assert.ok(!perpR2Comps.some((c) => c.id === "jr"));
    assert.ok(!perpR2Comps.some((c) => c.id === "etle"), "Disabled R2 ETLE component must be excluded");
    assert.ok(!perpR2Comps.some((c) => c.id === "jasa"), "Biaya Jasa company fee must not appear as Samsat loket item");

    // R4 loads R4-specific active components ("jr", "etle") and excludes R2-only & disabled ("pnbp-nopil")
    assert.ok(perpR4Comps.some((c) => c.id === "jr"));
    assert.ok(perpR4Comps.some((c) => c.id === "etle"));
    assert.ok(!perpR4Comps.some((c) => c.id === "req-nopol-ganjil-acak"));
    assert.ok(!perpR4Comps.some((c) => c.id === "pnbp-nopil"), "Disabled R4 PNBP Nopil component must be excluded");

    // Create Perpanjangan 1 Tahun Mobil order with detailed costSnapshot.breakdown
    const perpCreateRes = await fetch(`${baseUrl}/api/orders`, {
      method: "POST",
      headers: { "Content-Type": "application/json", Authorization: `Bearer ${adminToken}` },
      body: JSON.stringify({
        customer: "Perpanjangan R4 Sync Tester",
        nomorHP: "0812999777",
        layanan: "Perpanjangan 1 Tahun",
        wilayah: "Jakarta Timur",
        samsatAsalId: "samsat-jakarta-timur",
        wilayahSamsatAsal: "Jakarta Timur",
        nopol: "B 8899 PRP",
        jenisKendaraan: "Mobil",
        pkb: 2_000_000,
        swdkllj: 143_000,
        biayaJasa: 250_000,
        biayaSamsat: 2_243_000,
        totalBiaya: 2_493_000,
        totalEstimasi: 2_493_000,
        costSnapshot: {
          serviceId: "perpanjangan-1-tahun",
          serviceName: "Perpanjangan 1 Tahun",
          samsatId: "samsat-jakarta-timur",
          samsatName: "Jakarta Timur",
          metodeLayanan: "Datang Langsung",
          biayaJasa: 250_000,
          biayaSamsat: 2_243_000,
          biayaAntarJemput: 0,
          biayaLainnya: 0,
          pkb: 2_000_000,
          swdkllj: 143_000,
          dendaSwdkllj: 0,
          totalEstimasi: 2_493_000,
          breakdown: [
            { itemId: "pajak-baru", name: "Pajak Baru", amount: 2_000_000, category: "PKB" },
            { itemId: "swdkllj-pajak-baru", name: "SWDKLLJ Pajak Baru", amount: 143_000, category: "SWDKLLJ" },
            { itemId: "cetak-skp", name: "Proses dan ACC ID", amount: 100_000, category: "ADMIN" },
            { itemId: "jasa", name: "Jasa", amount: 250_000, category: "JASA" },
          ],
          createdAt: new Date().toISOString(),
        },
        messenger: realMsgName,
        samsatMessenger: realMsgName,
        samsatMessengerId: realMsgEmpId,
        currentStep: 4,
        currentStageName: "Proses Samsat",
      }),
    });
    assert.strictEqual(perpCreateRes.status, 201);
    const perpOrder = ((await perpCreateRes.json()) as any).data;
    const perpOrderNo = perpOrder.orderNo;

    dbOrderRepository.updateOrder(perpOrderNo, {
      samsatMessenger: realMsgName,
      samsatMessengerId: realMsgEmpId,
      samsatStatus: "Menuju Samsat",
      currentStep: 4,
      currentStageName: "Proses Samsat",
      taskAcceptance: {
        "Proses Samsat": { status: "ACCEPTED", isLocked: true, courierId: realMsgEmpId, courierName: realMsgName },
      },
    } as any);

    process.env.AUTH_TOKEN = adminToken;
    memStore.set("sun89_auth_token", adminToken);
    permissionStore.hydrateSession("administrator", { notify: false });
    await msgOrderProvider.refresh(false);

    process.env.AUTH_TOKEN = messengerToken;
    memStore.set("sun89_auth_token", messengerToken);
    permissionStore.hydrateSession("messenger", { notify: false });

    const perpStartRes = await startSamsatProcessAction(perpOrderNo, messengerUser);
    assert.strictEqual(perpStartRes.success, true, perpStartRes.error);

    const perpMerged = buildMergedSamsatComponentsForTask(orderStore.getOrderByNo(perpOrderNo)!);
    const pajakBaruComp = perpMerged.find((c) => c.componentId === "pajak-baru");
    const jrComp = perpMerged.find((c) => c.componentId === "jr");
    assert.ok(pajakBaruComp, "Pajak Baru template component must load for Perpanjangan 1 Tahun R4");
    assert.strictEqual(pajakBaruComp.masterPrice, 2_000_000);
    assert.strictEqual(
      isMessengerActualConfirmed(pajakBaruComp),
      false,
      "Initial estimation component must NOT auto-confirm estimated price as actual before Messenger confirms"
    );
    assert.ok(jrComp, "JR R4 template component must load");
    assert.ok(!perpMerged.some((c) => c.componentId === "pnbp-nopil"), "Disabled PNBP Nopil must stay excluded");
    assert.ok(
      !perpMerged.some((c) => isAdminAccIdOrSkpComponent(c)),
      "cetak-skp / ADM-04 / ADM-05 / Proses dan ACC ID must NOT be Messenger's responsibility"
    );
    assert.strictEqual(
      isAdminAccIdOrSkpComponent({ id: "mutasi-cetak-skp", code: "MK-12", name: "Cetak SKP" }),
      false,
      "mutasi-cetak-skp / MK-12 remains eligible as Messenger field process"
    );

    // Phase D-Fix & E: Verify active OPSEN BBNKB is surfaced to Messenger checklist separately from OPSEN PKB / SWDKLLJ with zero duplicates
    const bbnWithOpsenTpl = {
      ...DEFAULT_R4_BBN_TEMPLATE,
      generalCostComponents: [
        { variableKey: "opsenBbnkb" as const, isActive: true, nominalSourceMode: "fixed" as const, defaultValue: 500_000, ratePercentage: 0, includesInTotal: true },
        { variableKey: "opsenPkb" as const, isActive: true, nominalSourceMode: "fixed" as const, defaultValue: 75_000, ratePercentage: 0, includesInTotal: true },
        { variableKey: "swdkllj" as const, isActive: true, nominalSourceMode: "fixed" as const, defaultValue: 143_000, ratePercentage: 0, includesInTotal: true },
      ],
    };
    const bbnExtracted = extractActiveEstimationTemplateComponents({ jenisKendaraan: "Mobil" }, bbnWithOpsenTpl as any);
    assert.strictEqual(bbnExtracted.filter((c) => /opsen bbnkb/i.test(c.name)).length, 1);

    // Messenger direct PUT with protected root scalar final* MUST fail with 403 FORBIDDEN
    const forbiddenScalarPut = await fetch(`${baseUrl}/api/orders/${encodeURIComponent(perpOrderNo)}`, {
      method: "PUT",
      headers: { "Content-Type": "application/json", Authorization: `Bearer ${messengerToken}` },
      body: JSON.stringify({ finalPkb: 2_050_000 }),
    });
    assert.strictEqual(forbiddenScalarPut.status, 403);

    // Messenger confirms & edits Pajak Baru actual cost to 2.050.000 via messengerComponentProgress,
    // Admin-only cetak-skp (100.000) stays excluded from Messenger mutations while preserved for Stage 5/Finance,
    // updates status asynchronously, and adds custom real-world cost 25.000
    const editPkbRes = await updateMessengerComponentPriceAsync(perpOrderNo, "pajak-baru", 2_050_000, messengerUser);
    assert.strictEqual(editPkbRes.success, true, editPkbRes.error);
    const blockedSkpRes = await updateMessengerComponentPriceAsync(perpOrderNo, "cetak-skp", 100_000, messengerUser);
    assert.strictEqual(blockedSkpRes.success, false, "Messenger must NOT modify Admin-only cetak-skp");
    const statusRes = await updateMessengerComponentAsync(
      perpOrderNo,
      "pajak-baru",
      { status: "COMPLETED", completedAt: new Date().toISOString() },
      messengerUser
    );
    assert.strictEqual(statusRes.success, true, statusRes.error);
    const customPerpRes = await addSamsatComponentToOrderAsync(
      perpOrderNo,
      { name: "Parkir & Map Samsat", category: "Tambahan Lapangan", nominal: 25_000, isCustom: true, addedManually: true },
      messengerUser
    );
    assert.strictEqual(customPerpRes.success, true, customPerpRes.error);

    const perpPersistedRes = await fetch(`${baseUrl}/api/orders/${encodeURIComponent(perpOrderNo)}`, {
      headers: { Authorization: `Bearer ${adminToken}` },
    });
    assert.strictEqual(perpPersistedRes.status, 200);
    const perpPersisted = ((await perpPersistedRes.json()) as any).data;
    assert.strictEqual(perpPersisted.costSnapshot.totalEstimasi, 2_493_000, "Original order estimation remains immutable");
    assert.strictEqual(perpPersisted.payment.totalBiaya, 2_493_000, "Original payment totalBiaya remains immutable");
    assert.strictEqual(perpPersisted.messengerComponentProgress["pajak-baru"].isActualConfirmed, true);
    assert.strictEqual(perpPersisted.messengerComponentProgress["pajak-baru"].actualOrderPrice, 2_050_000);
    assert.strictEqual(perpPersisted.messengerComponentProgress["pajak-baru"].status, "COMPLETED");

    // Verify Stage 5 projection accurately reflects edited Pajak Baru (2.050.000) + SWDKLLJ (143.000) + ACC ID (100.000)
    // + Jasa (250.000) + custom Parkir & Map (25.000) = 2.568.000 with ZERO double-counting!
    const stage5Hydrated = hydrateStage56CostFields(perpPersisted);
    const stage5Display = resolveOrderStageCostDisplay(perpPersisted);
    assert.strictEqual(stage5Hydrated.projectedTotal, 2_568_000);
    assert.strictEqual(stage5Display.estimasiAwal, 2_493_000);
    assert.strictEqual(stage5Display.displayTotal, 2_568_000);

    // Audit A Critical Completion Guard:
    // Currently SWDKLLJ Pajak Baru (mandatory in costSnapshot.breakdown) is still unconfirmed & custom Parkir & Map is NOT_STARTED ->
    // attempting /samsat/complete MUST FAIL cleanly with 400 SAMSAT_COMPONENTS_INCOMPLETE!
    const blockedCompleteRes = await fetch(`${baseUrl}/api/orders/${encodeURIComponent(perpOrderNo)}/samsat/complete`, {
      method: "POST",
      headers: { "Content-Type": "application/json", Authorization: `Bearer ${messengerToken}` },
      body: JSON.stringify({}),
    });
    assert.strictEqual(blockedCompleteRes.status, 400, "Partial confirmation must NOT permit completing Samsat");
    const blockedErr = (await blockedCompleteRes.json()) as any;
    assert.strictEqual(blockedErr?.error?.code, "SAMSAT_COMPONENTS_INCOMPLETE");
    assert.ok(String(blockedErr?.error?.message || "").includes("SWDKLLJ Pajak Baru"));

    // Confirm SWDKLLJ Pajak Baru (143.000) and complete custom Parkir & Map Samsat, leaving Rp 0 optional template rows untouched
    const confirmSwdRes = await updateMessengerComponentPriceAsync(perpOrderNo, "swdkllj-pajak-baru", 143_000, messengerUser);
    assert.strictEqual(confirmSwdRes.success, true, confirmSwdRes.error);
    const customEntry = Object.values((orderStore.getOrderByNo(perpOrderNo) as any)?.messengerComponentProgress || {}).find(
      (c: any) => c?.name === "Parkir & Map Samsat"
    ) as any;
    assert.ok(customEntry?.componentId);
    const doneCustomRes = await updateMessengerComponentAsync(
      perpOrderNo,
      customEntry.componentId,
      { status: "COMPLETED", completedAt: new Date().toISOString() },
      messengerUser
    );
    assert.strictEqual(doneCustomRes.success, true, doneCustomRes.error);

    // Optional untouched Rp 0 items remain unconfirmed & NOT_STARTED, yet mandatory completion now succeeds!
    const allowedCompleteRes = await fetch(`${baseUrl}/api/orders/${encodeURIComponent(perpOrderNo)}/samsat/complete`, {
      method: "POST",
      headers: { "Content-Type": "application/json", Authorization: `Bearer ${messengerToken}` },
      body: JSON.stringify({}),
    });
    assert.strictEqual(allowedCompleteRes.status, 200, "Completing Samsat after confirming all mandatory items must succeed");

    // Stage 4.5 Jemput Hasil Samsat -> Stage 5 Verifikasi Ulang -> Verify Cost & Financial Parity
    dbOrderRepository.updateOrder(perpOrderNo, {
      samsatPickupMessengerId: realMsgEmpId,
      samsatPickupMessengerName: realMsgName,
    } as any);
    const accPickupRes = await fetch(`${baseUrl}/api/orders/${encodeURIComponent(perpOrderNo)}/tasks/samsat_pickup/accept`, {
      method: "POST",
      headers: { "Content-Type": "application/json", Authorization: `Bearer ${messengerToken}` },
      body: JSON.stringify({}),
    });
    assert.strictEqual(accPickupRes.status, 200);
    const compPickupRes = await fetch(`${baseUrl}/api/orders/${encodeURIComponent(perpOrderNo)}/samsat-pickup/complete`, {
      method: "POST",
      headers: { "Content-Type": "application/json", Authorization: `Bearer ${messengerToken}` },
      body: JSON.stringify({}),
    });
    assert.strictEqual(compPickupRes.status, 200);

    const advS5Res = await fetch(`${baseUrl}/api/orders/${encodeURIComponent(perpOrderNo)}/advance`, {
      method: "POST",
      headers: { "Content-Type": "application/json", Authorization: `Bearer ${adminToken}` },
      body: JSON.stringify({ targetStage: "Verifikasi Ulang", updates: { samsatCompletedAt: new Date().toISOString() } }),
    });
    assert.strictEqual(advS5Res.status, 200);

    const appDocs5Res = await fetch(`${baseUrl}/api/orders/${encodeURIComponent(perpOrderNo)}/approve-documents`, {
      method: "POST",
      headers: { "Content-Type": "application/json", Authorization: `Bearer ${adminToken}` },
      body: JSON.stringify({ stage: 5, snapshotDocs: [] }),
    });
    assert.strictEqual(appDocs5Res.status, 200);

    const verifyCostRes = await fetch(`${baseUrl}/api/orders/${encodeURIComponent(perpOrderNo)}/verify-cost`, {
      method: "POST",
      headers: { "Content-Type": "application/json", Authorization: `Bearer ${adminToken}` },
      body: JSON.stringify({
        finalPkb: 2_050_000,
        finalSwdkllj: 143_000,
        finalBiayaSamsat: 2_293_000,
        finalBiayaJasa: 250_000,
        finalBiayaAntarJemput: 0,
        finalBiayaLainnya: 25_000,
        finalTotalBiaya: 2_568_000,
        notes: "Stage 5 verifikasi aktual terkonfirmasi",
      }),
    });
    assert.strictEqual(verifyCostRes.status, 200);
    const verifiedOrder = ((await verifyCostRes.json()) as any).data;
    assert.strictEqual(verifiedOrder.stage5CostVerified, true);
    assert.strictEqual(verifiedOrder.finalCost, 2_568_000);
    assert.strictEqual(verifiedOrder.costSnapshot.totalEstimasi, 2_493_000, "Original costSnapshot stays immutable after Stage 5 verification");
    const postVerifyDisplay = resolveOrderStageCostDisplay(verifiedOrder);
    assert.strictEqual(postVerifyDisplay.estimasiAwal, 2_493_000);
    assert.strictEqual(postVerifyDisplay.displayTotal, 2_568_000);
  } finally {
    (APP_CONFIG as any).apiBaseUrl = prevApiBase;
    process.env.AUTH_TOKEN = prevToken;
    if (prevStorage === undefined) {
      delete (globalThis as any).localStorage;
    } else {
      (globalThis as any).localStorage = prevStorage;
    }
    server.close();
  }
});
