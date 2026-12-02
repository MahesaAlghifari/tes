import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import http from "node:http";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { createApp } from "../server/src/app";
import { db } from "../server/src/database/db";
import { dbOrderRepository } from "../server/src/repositories/dbOrderRepository";
import { ApiPricingProvider } from "../src/data/api/apiPricingProvider";
import { pricingRepository } from "../src/data/repositories/pricingRepository";
import { ApiOrderProvider } from "../src/data/api/apiOrderProvider";
import { orderRepository } from "../src/data/repositories/orderRepository";
import { APP_CONFIG } from "../src/app/config/appConfig";
import { pricingStore } from "../src/app/data/pricingStore";
import { orderStore } from "../src/app/data/orderStore";
import { liveSyncManager } from "../src/app/utils/useLiveSync";
import {
  getMasterSamsatComponents,
  addSamsatComponentToOrder,
  buildMergedSamsatComponentsForTask,
  UserContext,
} from "../src/app/data/messengerTaskAdapter";
import { isEligibleActiveSamsatComponent } from "../src/domain/pricing/hargaDasarHelpers";
import { generateToken } from "../server/src/utils/crypto";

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

test("SUN89 Active Samsat Component Synchronization Across Pricing, Messenger Dashboard & Messenger Task", async (t) => {
  const { server, baseUrl } = await startTestServer();
  const prevStorage = (globalThis as any).localStorage;
  const prevToken = process.env.AUTH_TOKEN;

  const loginRes = await fetch(`${baseUrl}/api/auth/login`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ email: "svp@birojasa.com", password: "admin123" }),
  });
  assert.strictEqual(loginRes.status, 200);
  const adminToken = ((await loginRes.json()) as any).data.token as string;
  process.env.AUTH_TOKEN = adminToken;

  const messengerToken = generateToken({
    userId: "4",
    email: "budi.messenger@birojasa.com",
    nama: "Budi Santoso",
    jabatan: "MESSENGER",
    role: "messenger",
    employeeId: "EMP-BUDI-SYNC",
  } as any);

  const memStore = new Map<string, string>();
  memStore.set("sun89_auth_token", adminToken);
  memStore.set(
    "sun89_auth_user",
    JSON.stringify({
      userId: "1",
      email: "svp@birojasa.com",
      nama: "Administrator",
      role: "administrator",
      employeeId: "1",
    })
  );
  (globalThis as any).localStorage = {
    getItem: (k: string) => memStore.get(k) ?? null,
    setItem: (k: string, v: string) => memStore.set(k, v),
    removeItem: (k: string) => memStore.delete(k),
    clear: () => memStore.clear(),
  };

  // Switch pricingRepository & orderRepository to real isolated HTTP providers & initialize stores
  const origApiBase = APP_CONFIG.apiBaseUrl;
  const origPricingProvider = pricingRepository.getProvider();
  const origOrderProvider = orderRepository.getProvider();
  APP_CONFIG.apiBaseUrl = `${baseUrl}/api`;
  const apiProvider = new ApiPricingProvider(`${baseUrl}/api`);
  await apiProvider.initFromApi();
  pricingRepository.setProvider(apiProvider);
  await pricingStore.initFromApi();
  const apiOrderProvider = new ApiOrderProvider(`${baseUrl}/api`);
  orderRepository.setProvider(apiOrderProvider);

  t.after(() => {
    apiOrderProvider.clearSessionData();
    apiOrderProvider.destroy();
    const timer = (liveSyncManager as any).heartbeatTimer;
    if (timer) {
      clearInterval(timer);
      (liveSyncManager as any).heartbeatTimer = null;
    }
    APP_CONFIG.apiBaseUrl = origApiBase;
    pricingRepository.setProvider(origPricingProvider);
    orderRepository.setProvider(origOrderProvider);
    server.close();
    if (prevToken === undefined) {
      delete process.env.AUTH_TOKEN;
    } else {
      process.env.AUTH_TOKEN = prevToken;
    }
    if (prevStorage === undefined) {
      delete (globalThis as any).localStorage;
    } else {
      (globalThis as any).localStorage = prevStorage;
    }
  });

  await t.test("1. Canonical eligibility filters active components by category & vehicle while preserving unconfigured items", () => {
    const masukComp = pricingStore.getMasterPricingItems().find((i) => i.category === "Mutasi Masuk");
    const keluarComp = pricingStore.getMasterPricingItems().find((i) => i.category === "Mutasi Keluar");
    assert.ok(masukComp && keluarComp);

    assert.strictEqual(
      isEligibleActiveSamsatComponent(masukComp, { category: "Mutasi Masuk", vehicleType: "Mobil" }),
      true
    );
    assert.strictEqual(
      isEligibleActiveSamsatComponent(masukComp, { category: "Mutasi Keluar", vehicleType: "Mobil" }),
      false
    );

    // Unconfigured price must NOT be treated as inactive
    assert.strictEqual(
      isEligibleActiveSamsatComponent(
        { ...masukComp, basePrice: 0, isConfigured: false, active: true, isActive: true },
        { category: "Mutasi Masuk", vehicleType: "Mobil" }
      ),
      true
    );

    // Inactive component is excluded even with valid price
    assert.strictEqual(
      isEligibleActiveSamsatComponent(
        { ...masukComp, basePrice: 125000, isConfigured: true, active: false, isActive: false },
        { category: "Mutasi Masuk", vehicleType: "Mobil" }
      ),
      false
    );
  });

  await t.test("2. UI sources filter exclusively by active components & Catatan is completely removed from Ambil Alih popup", () => {
    const biayaSrc = fs.readFileSync(path.join(rootDir, "src/app/components/BiayaLayanan.tsx"), "utf8");
    const messengerViewSrc = fs.readFileSync(
      path.join(rootDir, "src/app/components/messenger/MessengerSamsatView.tsx"),
      "utf8"
    );
    const messengerTaskSrc = fs.readFileSync(path.join(rootDir, "src/app/components/MessengerTask.tsx"), "utf8");

    // Area 1: BiayaLayanan uses getActiveMasterPricingItems in Mutasi Masuk, Mutasi Keluar, estimation summary & counts
    assert.ok(biayaSrc.includes("getActiveMasterPricingItems"));
    assert.ok(!biayaSrc.includes("pricingStore\n      .getMasterPricingItems()\n      .filter((i) => i.category === \"Mutasi Masuk\""));
    assert.ok(!biayaSrc.includes("pricingStore\n      .getMasterPricingItems()\n      .filter((i) => i.category === \"Mutasi Keluar\""));

    // Area 2: MessengerSamsatView handles empty categories, API errors, and unconfigured tariff display without ?? 0 invention
    assert.ok(messengerViewSrc.includes("Tidak ada komponen aktif pada kategori"));
    assert.ok(messengerViewSrc.includes("Tarif belum diatur"));
    assert.ok(messengerViewSrc.includes("Muat Ulang"));

    // Area 3: Ambil Alih Tugas Messenger uses active items AND removes Catatan form completely
    assert.ok(messengerTaskSrc.includes("getActiveMasterPricingItems"));
    assert.ok(messengerTaskSrc.includes("Tidak ada komponen aktif pada kategori"));
    assert.strictEqual(messengerTaskSrc.includes("samsatGeneralNotes"), false, "samsatGeneralNotes state must be removed");
    assert.strictEqual(
      messengerTaskSrc.includes("Catatan Pelaksanaan di Kantor Samsat"),
      false,
      "Catatan label must be removed from Ambil Alih popup"
    );
    // Preserve read-only detail modal & admin instruction display outside the form
    assert.ok(messengerTaskSrc.includes("Instruksi Admin Kantor Sebelumnya"));
    assert.ok(messengerTaskSrc.includes("Catatan Operasional"));
  });

  await t.test("3. Synchronized deactivation/reactivation lifecycle across PricingStore, Messenger Adapter & duplicate protection", async () => {
    const masukComp = pricingStore.getMasterPricingItems().find((i) => i.category === "Mutasi Masuk")!;
    const keluarComp = pricingStore.getMasterPricingItems().find((i) => i.category === "Mutasi Keluar")!;
    assert.ok(masukComp && keluarComp);

    // Ensure known prices and active status
    await pricingStore.updateNationalDefault(masukComp.id, {
      basePrice: 175000,
      biayaDasar: 175000,
      isConfigured: true,
      active: true,
      isActive: true,
    });
    await pricingStore.updateNationalDefault(keluarComp.id, {
      basePrice: 95000,
      biayaDasar: 95000,
      isConfigured: true,
      active: true,
      isActive: true,
    });

    // Both active components appear in all active consumers
    assert.ok(pricingStore.getActiveMasterPricingItems({ category: "Mutasi Masuk" }).some((i) => i.id === masukComp.id));
    assert.ok(getMasterSamsatComponents("Jakarta Timur", "Mobil").some((i) => i.id === masukComp.id));
    assert.ok(getMasterSamsatComponents("Jakarta Timur", "Mobil").some((i) => i.id === keluarComp.id));

    // Lookup authoritative service & courier identity from SQLite
    const svcRow = db
      .prepare("SELECT id, nama_layanan FROM services WHERE LOWER(nama_layanan) LIKE '%mutasi%' LIMIT 1")
      .get() as { id: string; nama_layanan: string } | undefined;
    const canonicalServiceId = svcRow?.id || "svc-mut-antar";
    const canonicalServiceName = svcRow?.nama_layanan || "Mutasi Antar Samsat";
    const msgRow = db
      .prepare("SELECT id, nama, email, employee_id FROM users WHERE role = 'messenger' LIMIT 1")
      .get() as { id: string; nama: string; email: string; employee_id: string } | undefined;
    const realMessengerToken = msgRow
      ? generateToken({
          userId: String(msgRow.id),
          email: msgRow.email,
          nama: msgRow.nama,
          jabatan: "MESSENGER",
          role: "messenger",
          employeeId: msgRow.employee_id,
        } as any)
      : messengerToken;
    const realMessengerName = msgRow?.nama || "Budi Santoso";
    const realMessengerEmpId = msgRow?.employee_id || "EMP-BUDI-SYNC";

    // Seed an active order in Stage 4 Proses Samsat in orderStore & DB for adapter tests
    const testOrderNo = `ORD-SYNC-${Date.now()}`;
    const createRes = await fetch(`${baseUrl}/api/orders`, {
      method: "POST",
      headers: { "Content-Type": "application/json", Authorization: `Bearer ${adminToken}` },
      body: JSON.stringify({
        orderNo: testOrderNo,
        customer: "Klien Sync Komponen",
        nomorHP: "081234567890",
        nopol: "B 8899 SYN",
        layanan: canonicalServiceName,
        serviceId: canonicalServiceId,
        jenisKendaraan: "Mobil",
        wilayahSamsatAsal: "Jakarta Timur",
        samsatAsalId: "samsat-jakarta-timur",
        wilayahSamsatTujuan: "Jakarta Selatan",
        samsatTujuanId: "samsat-jakarta-selatan",
        currentStep: 4,
        currentStageName: "Proses Samsat",
        samsatStatus: "Sedang Proses Samsat",
        samsatMessenger: realMessengerName,
        samsatMessengerId: realMessengerEmpId,
        samsatProcesses: [
          {
            id: keluarComp.id,
            code: keluarComp.code,
            name: keluarComp.name,
            category: keluarComp.category,
            basePrice: 95000,
            actualCost: 95000,
            status: "Belum Diproses",
            fromMasterConfig: true,
          },
        ],
        payment: { totalBiaya: 950000, dibayar: 0, statusPembayaran: "Belum Bayar", tipePembayaran: "Cash" },
      }),
    });
    assert.strictEqual(createRes.status, 201, `Create order failed: ${await createRes.clone().text()}`);
    const createdPayload = ((await createRes.json()) as any).data;
    const createdOrderNo = createdPayload?.orderNo || testOrderNo;
    dbOrderRepository.updateOrder(createdOrderNo, {
      samsatMessenger: realMessengerName,
      samsatMessengerId: realMessengerEmpId,
      samsatStatus: "Sedang Proses Samsat",
      currentStep: 4,
      currentStageName: "Proses Samsat",
      taskAcceptance: {
        "Proses Samsat": {
          status: "ACCEPTED",
          isLocked: true,
          courierId: realMessengerEmpId,
          courierName: realMessengerName,
        },
      },
    } as any);
    await orderStore.initFromApi();
    assert.ok(orderStore.getOrderByNo(createdOrderNo), "Isolated order must be loaded into orderStore");

    const courierUser: UserContext = {
      userId: String(msgRow?.id || "4"),
      userName: realMessengerName,
      role: "messenger",
      employeeId: realMessengerEmpId,
    };

    // Adding duplicate component should fail cleanly
    if (orderStore.getOrderByNo(createdOrderNo)) {
      const dupAttempt = addSamsatComponentToOrder(
        createdOrderNo,
        { name: keluarComp.name, category: keluarComp.category, nominal: 95000 },
        courierUser
      );
      assert.strictEqual(dupAttempt.success, false, "Duplicate component addition must be prevented");
    }

    // Deactivate Mutasi Masuk component
    await pricingStore.updateMasterComponentStatus(masukComp.id, false);
    assert.strictEqual(
      pricingStore.getActiveMasterPricingItems({ category: "Mutasi Masuk" }).some((i) => i.id === masukComp.id),
      false,
      "Deactivated Mutasi Masuk component must disappear from Biaya Layanan active catalog"
    );
    assert.strictEqual(
      getMasterSamsatComponents("Jakarta Timur", "Mobil").some((i) => i.id === masukComp.id),
      false,
      "Deactivated component must disappear from Messenger Tambah Komponen catalog"
    );
    // Keluar stays visible
    assert.ok(getMasterSamsatComponents("Jakarta Timur", "Mobil").some((i) => i.id === keluarComp.id));

    // Adapter must fail-closed if attempting to add deactivated component
    if (orderStore.getOrderByNo(createdOrderNo)) {
      const inactiveAdd = addSamsatComponentToOrder(
        createdOrderNo,
        { name: masukComp.name, category: masukComp.category, nominal: 175000 },
        courierUser
      );
      assert.strictEqual(inactiveAdd.success, false, "Adapter must reject adding deactivated component");
      assert.ok(inactiveAdd.error?.includes("nonaktif"));
    }

    // Backend API must reject adding deactivated component via PUT /api/orders/:orderNo & /samsat/subprogress & /pricing/services
    const apiRejectPutOrder = await fetch(`${baseUrl}/api/orders/${encodeURIComponent(createdOrderNo)}`, {
      method: "PUT",
      headers: { "Content-Type": "application/json", Authorization: `Bearer ${adminToken}` },
      body: JSON.stringify({
        samsatProcesses: [
          {
            id: masukComp.id,
            name: masukComp.name,
            category: masukComp.category,
            basePrice: 175000,
            actualCost: 175000,
            status: "Selesai",
            fromMasterConfig: true,
          },
        ],
      }),
    });
    assert.strictEqual(apiRejectPutOrder.status, 400);
    const putErrBody = (await apiRejectPutOrder.json()) as any;
    assert.strictEqual(putErrBody.error?.code || putErrBody.code, "COMPONENT_INACTIVE");

    const apiRejectSubprogress = await fetch(
      `${baseUrl}/api/orders/${encodeURIComponent(createdOrderNo)}/samsat/subprogress`,
      {
        method: "POST",
        headers: { "Content-Type": "application/json", Authorization: `Bearer ${realMessengerToken}` },
        body: JSON.stringify({
          subprogress: masukComp.name,
          componentId: masukComp.id,
          componentUpdate: { name: masukComp.name, category: masukComp.category, status: "IN_PROGRESS" },
        }),
      }
    );
    assert.strictEqual(apiRejectSubprogress.status, 400);

    const apiRejectServiceCfg = await fetch(
      `${baseUrl}/api/pricing/services/${encodeURIComponent("mutasi-antar-samsat:samsat-jakarta-timur")}`,
      {
        method: "PUT",
        headers: { "Content-Type": "application/json", Authorization: `Bearer ${adminToken}` },
        body: JSON.stringify({
          serviceId: "mutasi-antar-samsat",
          serviceName: "Mutasi Antar Samsat",
          samsatId: "samsat-jakarta-timur",
          wilayah: "Jakarta Timur",
          biayaJasa: 800000,
          biayaAntarJemput: 50000,
          components: [{ pricingItemId: masukComp.id, enabled: true, required: false }],
        }),
      }
    );
    assert.strictEqual(apiRejectServiceCfg.status, 400);

    // Historical order record BEFORE deactivation preserves saved snapshot cleanly & completes without Catatan
    const historicalOrderNo = `ORD-HIST-SYNC-${Date.now()}`;
    const histCreateRes = await fetch(`${baseUrl}/api/orders`, {
      method: "POST",
      headers: { "Content-Type": "application/json", Authorization: `Bearer ${adminToken}` },
      body: JSON.stringify({
        orderNo: historicalOrderNo,
        customer: "Klien Historis",
        nomorHP: "081234567891",
        nopol: "B 1122 HST",
        layanan: canonicalServiceName,
        serviceId: canonicalServiceId,
        jenisKendaraan: "Mobil",
        wilayahSamsatAsal: "Jakarta Timur",
        samsatAsalId: "samsat-jakarta-timur",
        currentStep: 4,
        currentStageName: "Proses Samsat",
        samsatStatus: "Sedang Proses Samsat",
        isArchived: true,
        samsatProcesses: [
          {
            id: masukComp.id,
            name: masukComp.name,
            category: "Mutasi Masuk",
            basePrice: 175000,
            actualCost: 175000,
            status: "Selesai",
            fromMasterConfig: true,
          },
        ],
        payment: { totalBiaya: 500000, dibayar: 500000, statusPembayaran: "Lunas", tipePembayaran: "Cash" },
      }),
    });
    assert.strictEqual(histCreateRes.status, 201);
    const histOrderNoCreated = ((await histCreateRes.json()) as any).data?.orderNo || historicalOrderNo;

    const histRow = db.prepare("SELECT order_no, data_json FROM orders WHERE order_no = ?").get(histOrderNoCreated) as any;
    assert.ok(histRow, "Historical order must exist");
    const histParsed = JSON.parse(histRow.data_json);
    assert.strictEqual(histParsed.samsatProcesses[0].id, masukComp.id);
    assert.strictEqual(histParsed.samsatProcesses[0].actualCost, 175000);
    assert.ok(buildMergedSamsatComponentsForTask(histParsed).some((c) => c.componentId === masukComp.id));

    // Complete Stage 4 via takeover WITHOUT note/catatanSamsat works cleanly
    const completeTakeoverRes = await fetch(
      `${baseUrl}/api/orders/${encodeURIComponent(createdOrderNo)}/samsat/complete`,
      {
        method: "POST",
        headers: { "Content-Type": "application/json", Authorization: `Bearer ${adminToken}` },
        body: JSON.stringify({ takeover: true }),
      }
    );
    assert.strictEqual(completeTakeoverRes.status, 200, "Takeover completion without Catatan must succeed");

    // Reactivate component -> reappears with configured price preserved
    await pricingStore.updateMasterComponentStatus(masukComp.id, true);
    assert.ok(pricingStore.getActiveMasterPricingItems({ category: "Mutasi Masuk" }).some((i) => i.id === masukComp.id));
    const reappeared = getMasterSamsatComponents("Jakarta Timur", "Mobil").find((i) => i.id === masukComp.id);
    assert.ok(reappeared, "Reactivated component must reappear immediately");
    assert.strictEqual(reappeared.basePrice, 175000, "Configured price must be preserved across reactivation");
  });
});
