import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import http from "node:http";
import path from "node:path";
import { createApp } from "../server/src/app";
import { APP_CONFIG } from "../src/app/config/appConfig";
import { estimationStore } from "../src/app/data/estimationStore";
import { pricingStore } from "../src/app/data/pricingStore";
import { pricingRepository } from "../src/data/repositories/pricingRepository";
import { ApiPricingProvider } from "../src/data/api/apiPricingProvider";
import { orderRepository } from "../src/data/repositories/orderRepository";
import { ApiOrderProvider } from "../src/data/api/apiOrderProvider";
import { permissionStore } from "../src/app/data/permissionStore";
import { DEFAULT_R4_ANNUAL_TEMPLATE, DEFAULT_R2_ANNUAL_TEMPLATE } from "../src/domain/estimation/defaultTemplates";
import { executeGeneralRulesSave } from "../src/app/components/BiayaLayanan";
import {
  acceptMessengerTaskAction,
  buildMergedSamsatComponentsForTask,
  startSamsatProcessAction,
  updateSamsatSubprogressAction,
  addSamsatComponentToOrder,
} from "../src/app/data/messengerTaskAdapter";
import { liveSyncManager } from "../src/app/utils/useLiveSync";

class MemoryStorage {
  private store = new Map<string, string>();
  getItem(k: string): string | null {
    return this.store.has(k) ? (this.store.get(k) as string) : null;
  }
  setItem(k: string, v: string): void {
    this.store.set(k, String(v));
  }
  removeItem(k: string): void {
    this.store.delete(k);
  }
  clear(): void {
    this.store.clear();
  }
}

const mockStorage = new MemoryStorage();
(globalThis as any).localStorage = mockStorage;
(globalThis as any).window = {
  localStorage: mockStorage,
  dispatchEvent: () => true,
  addEventListener: () => {},
  removeEventListener: () => {},
};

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
  const body = (await res.json()) as any;
  assert.strictEqual(res.status, 200, `Login failed for ${email}: ${JSON.stringify(body)}`);
  return { token: body.data.token, user: body.data.user };
}

function buildDraftFromTemplate(tpl: any) {
  return {
    koefDenda: String(Math.round((tpl.koefisienDenda ?? 0.48) * 100)),
    pembagiBulan: String(tpl.pembagiBulan ?? 12),
    kelipatanPembulatan: String(tpl.kelipatanPembulatan ?? 1000),
    swdklljPokok: String(tpl.swdklljPokok ?? 143000),
    dendaSwdkllj: String(tpl.dendaSwdklljPokok ?? 100000),
    biayaCetakSkp: String(tpl.biayaCetakSkp ?? 100000),
    adminStnk: String(tpl.adminStnk ?? 200000),
    adminTnkb: String(tpl.adminTnkb ?? 100000),
    components: (tpl.components || []).map((c: any) => ({ ...c })),
    savedIncludesInTotal: {},
  };
}

test("Biaya Layanan -> Messenger Active Mutation Component Synchronization (Scenarios 1-8)", async (t) => {
  const { server, baseUrl } = await startTestServer();
  const prevToken = process.env.AUTH_TOKEN;
  const origApiBase = APP_CONFIG.apiBaseUrl;
  const origPricingProvider = pricingRepository.getProvider();
  const origOrderProvider = orderRepository.getProvider();

  APP_CONFIG.apiBaseUrl = `${baseUrl}/api`;
  estimationStore.setBaseUrl(`${baseUrl}/api`);
  const apiPricingProvider = new ApiPricingProvider(`${baseUrl}/api`);
  const apiOrderProvider = new ApiOrderProvider(`${baseUrl}/api`);
  pricingRepository.setProvider(apiPricingProvider);
  orderRepository.setProvider(apiOrderProvider);

  t.after(() => {
    permissionStore.clearSession();
    apiOrderProvider.clearSessionData();
    apiOrderProvider.destroy();
    const timer = (liveSyncManager as any).heartbeatTimer;
    if (timer) {
      clearInterval(timer);
      (liveSyncManager as any).heartbeatTimer = null;
    }
    if (prevToken === undefined) {
      delete process.env.AUTH_TOKEN;
    } else {
      process.env.AUTH_TOKEN = prevToken;
    }
    APP_CONFIG.apiBaseUrl = origApiBase;
    estimationStore.setBaseUrl(origApiBase);
    pricingRepository.setProvider(origPricingProvider);
    orderRepository.setProvider(origOrderProvider);
    mockStorage.clear();
    server.close();
  });

  const adminAuth = await loginUser(baseUrl, "svp@birojasa.com", "admin123");
  const budiAuth = await loginUser(baseUrl, "budi.messenger@birojasa.com", "messenger123");

  const budiContext = {
    userId: String(budiAuth.user.id),
    employeeId: String(budiAuth.user.employeeId || "EMP-0004"),
    userName: String(budiAuth.user.nama || "Budi Santoso"),
    role: "messenger",
  };

  async function setSession(auth: { token: string; user: any }, role: "administrator" | "admin" | "messenger") {
    process.env.AUTH_TOKEN = auth.token;
    mockStorage.setItem("sun89_auth_token", auth.token);
    mockStorage.setItem("auth_token", auth.token);
    mockStorage.setItem("auth_user", JSON.stringify({ ...auth.user, role }));
    permissionStore.hydrateSession(role, { notify: false, requireAuthoritativeSync: true });
    await permissionStore.initFromApi();
    await estimationStore.initFromBackend({ force: true });
    await pricingStore.initFromApi();
    await apiOrderProvider.refresh();
  }

  async function saveGeneralRulesForService(params: {
    layanan: string;
    componentsR4: Record<string, boolean>;
    componentsR2: Record<string, boolean>;
  }) {
    await setSession(adminAuth, "administrator");
    const masterItems = pricingStore.getMasterPricingItems();
    const fullR4: Record<string, boolean> = {};
    const fullR2: Record<string, boolean> = {};
    for (const item of masterItems) {
      fullR4[item.id] = Boolean(params.componentsR4[item.id]);
      fullR2[item.id] = Boolean(params.componentsR2[item.id]);
    }
    const res = await executeGeneralRulesSave({
      currentLayanan: params.layanan,
      mobilBaseTemplate: DEFAULT_R4_ANNUAL_TEMPLATE,
      motorBaseTemplate: DEFAULT_R2_ANNUAL_TEMPLATE,
      mobilDraft: buildDraftFromTemplate(DEFAULT_R4_ANNUAL_TEMPLATE),
      motorDraft: buildDraftFromTemplate(DEFAULT_R2_ANNUAL_TEMPLATE),
      selectedComponents: fullR4,
      selectedComponentsR2: fullR2,
      deps: {
        updateTemplateAsync: async (tpl) => estimationStore.updateTemplateAsync(tpl),
        applyConfigToAllSamsats: (svc, src, scope, policy) =>
          pricingStore.applyConfigToAllSamsats(svc, src, scope, policy),
      },
    });
    assert.strictEqual(res.success, true, `General rules save failed: ${res.errorMessage}`);
  }

  async function createAndAdvanceToStage4(payload: {
    customer: string;
    layanan: string;
    jenisKendaraan: "Mobil" | "Motor";
    wilayahSamsatAsal: string;
    wilayahSamsatTujuan?: string;
    samsatAsalId?: string;
    samsatTujuanId?: string;
    mutationType?: "Mutasi Keluar" | "Mutasi Masuk";
  }): Promise<any> {
    const createRes = await fetch(`${baseUrl}/api/orders`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${adminAuth.token}`,
      },
      body: JSON.stringify({
        customer: payload.customer,
        nomorHP: "081288881111",
        nopol: `B ${Math.floor(1000 + Math.random() * 8999)} SYN`,
        layanan: payload.layanan,
        jenisKendaraan: payload.jenisKendaraan,
        wilayahSamsatAsal: payload.wilayahSamsatAsal,
        ...(payload.wilayahSamsatTujuan ? { wilayahSamsatTujuan: payload.wilayahSamsatTujuan } : {}),
        ...(payload.samsatAsalId ? { samsatAsalId: payload.samsatAsalId } : {}),
        ...(payload.samsatTujuanId ? { samsatTujuanId: payload.samsatTujuanId } : {}),
        ...(payload.mutationType ? { mutationType: payload.mutationType } : {}),
        metodeLayanan: "Datang Langsung",
        totalEstimasi: 500000,
        biayaSamsat: 250000,
        biayaJasa: 250000,
      }),
    });
    assert.strictEqual(createRes.status, 201, "Order creation must succeed");
    const created = (await createRes.json()) as any;
    const orderNo = created.data.orderNo as string;

    const advRes = await fetch(`${baseUrl}/api/orders/${orderNo}/advance`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${adminAuth.token}`,
      },
      body: JSON.stringify({
        targetStage: "Proses Samsat",
        updates: {
          documentsVerified: true,
          samsatMessengerId: budiContext.employeeId,
          samsatMessenger: budiContext.userName,
          samsatMessengerName: budiContext.userName,
        },
      }),
    });
    assert.strictEqual(advRes.status, 200, "Advancing order to Stage 4 must succeed");
    return ((await advRes.json()) as any).data;
  }

  async function fetchMessengerMyTasksOrder(orderNo: string): Promise<any> {
    const res = await fetch(`${baseUrl}/api/messenger/my-tasks`, {
      headers: { Authorization: `Bearer ${budiAuth.token}` },
    });
    assert.strictEqual(res.status, 200);
    const body = (await res.json()) as any;
    const stage4List = body.data?.["Proses Samsat"] || [];
    return stage4List.find((o: any) => o.orderNo === orderNo);
  }

  async function fetchMessengerTaskDetail(orderNo: string): Promise<any> {
    const res = await fetch(
      `${baseUrl}/api/messenger/tasks/${encodeURIComponent(orderNo)}?taskType=${encodeURIComponent("Proses Samsat")}`,
      { headers: { Authorization: `Bearer ${budiAuth.token}` } }
    );
    assert.strictEqual(res.status, 200);
    return ((await res.json()) as any).data;
  }

  // Ensure standard price for mutasi-cetak-skp Mobil = 100000, Motor = 45000 in master catalog
  await setSession(adminAuth, "administrator");
  await pricingStore.updateNationalDefault("mutasi-cetak-skp", {
    basePrice: 100000,
    biayaDasar: 100000,
    basePriceR2: 45000,
    biayaDasarR2: 45000,
    active: true,
    activeR2: true,
  });
  await pricingStore.updateNationalDefault("mutasi-legalisir", {
    basePrice: 60000,
    biayaDasar: 60000,
    basePriceR2: 30000,
    biayaDasarR2: 30000,
    active: true,
    activeR2: true,
  });
  await pricingStore.updateNationalDefault("mutasi-cf", {
    basePrice: 80000,
    biayaDasar: 80000,
    basePriceR2: 35000,
    biayaDasarR2: 35000,
    active: true,
    activeR2: true,
  });
  await pricingStore.updateNationalDefault("mutasi-legalisir-mutmas", {
    basePrice: 95000,
    biayaDasar: 95000,
    basePriceR2: 40000,
    biayaDasarR2: 40000,
    active: true,
    activeR2: true,
  });
  await pricingStore.resetAllSamsatOverrides("samsat-jakarta-timur");
  await pricingStore.resetAllSamsatOverrides("samsat-depok");

  await t.test("Scenario 1 — Active Component (Cetak SKP -> Perpanjangan 1 Tahun Mobil auto-populates in Messenger)", async () => {
    await saveGeneralRulesForService({
      layanan: "Perpanjangan 1 Tahun",
      componentsR4: { "mutasi-cetak-skp": true },
      componentsR2: {},
    });

    const stage4Order = await createAndAdvanceToStage4({
      customer: "Scenario 1 Customer",
      layanan: "Perpanjangan 1 Tahun",
      jenisKendaraan: "Mobil",
      wilayahSamsatAsal: "Jakarta Timur",
      samsatAsalId: "samsat-jakarta-timur",
    });

    // Verify immediately in Messenger GET /my-tasks & /tasks/:orderNo without any manual add
    const myTaskOrder = await fetchMessengerMyTasksOrder(stage4Order.orderNo);
    assert.ok(myTaskOrder, "Order must appear in Messenger Stage 4 tasks");
    const nonTemplateProcs = myTaskOrder.samsatProcesses.filter((p: any) => !p.fromTemplateConfig);
    assert.strictEqual(nonTemplateProcs.length, 1);
    assert.deepStrictEqual(
      {
        id: nonTemplateProcs[0].id,
        code: nonTemplateProcs[0].code,
        name: nonTemplateProcs[0].name,
        category: nonTemplateProcs[0].category,
        basePrice: nonTemplateProcs[0].basePrice,
      },
      {
        id: "mutasi-cetak-skp",
        code: "MK-12",
        name: "Cetak SKP",
        category: "Mutasi Keluar",
        basePrice: 100000,
      }
    );

    const detail = await fetchMessengerTaskDetail(stage4Order.orderNo);
    assert.strictEqual(
      detail.task.rawOrder.samsatProcesses.filter((p: any) => !p.fromTemplateConfig).length,
      1
    );
    assert.ok(
      detail.task.rawOrder.samsatProcesses.some((p: any) => p.id === "mutasi-cetak-skp" && p.code === "MK-12")
    );

    // Verify Messenger UI merged list includes exact workflow component and R4 estimation components (no R2-only items)
    await setSession(budiAuth, "messenger");
    const merged = buildMergedSamsatComponentsForTask(myTaskOrder);
    const skpMerged = merged.find((c) => c.componentId === "mutasi-cetak-skp");
    assert.ok(skpMerged, "mutasi-cetak-skp must be present in merged components");
    assert.strictEqual(skpMerged.name, "Cetak SKP");
    assert.strictEqual(skpMerged.category, "Mutasi Keluar");
    assert.strictEqual(skpMerged.masterPrice, 100000);
    assert.ok(merged.some((c) => c.componentId === "jr" && c.fromTemplateConfig));
    assert.ok(!merged.some((c) => c.componentId === "req-nopol-ganjil-acak"));
  });

  await t.test("Scenario 2 — Multiple Active Components populate completely with exact metadata", async () => {
    await saveGeneralRulesForService({
      layanan: "Perpanjangan 1 Tahun",
      componentsR4: {
        "mutasi-cetak-skp": true,
        "mutasi-legalisir": true,
        "mutasi-cf": true,
      },
      componentsR2: {},
    });

    const stage4Order = await createAndAdvanceToStage4({
      customer: "Scenario 2 Customer",
      layanan: "Perpanjangan 1 Tahun",
      jenisKendaraan: "Mobil",
      wilayahSamsatAsal: "Jakarta Timur",
      samsatAsalId: "samsat-jakarta-timur",
    });

    const myTaskOrder = await fetchMessengerMyTasksOrder(stage4Order.orderNo);
    const ids = myTaskOrder.samsatProcesses
      .filter((p: any) => !p.fromTemplateConfig)
      .map((p: any) => p.id)
      .sort();
    assert.deepStrictEqual(ids, ["mutasi-cetak-skp", "mutasi-cf", "mutasi-legalisir"].sort());

    const byId = new Map<string, any>(myTaskOrder.samsatProcesses.map((p: any) => [p.id, p]));
    assert.strictEqual(byId.get("mutasi-cetak-skp")?.code, "MK-12");
    assert.strictEqual(byId.get("mutasi-cetak-skp")?.basePrice, 100000);
    assert.strictEqual(byId.get("mutasi-legalisir")?.code, "MK-01");
    assert.strictEqual(byId.get("mutasi-legalisir")?.basePrice, 60000);
    assert.strictEqual(byId.get("mutasi-cf")?.code, "MK-04");
    assert.strictEqual(byId.get("mutasi-cf")?.basePrice, 80000);
  });

  await t.test("Scenario 3 — Inactive Component is excluded from newly initialized tasks", async () => {
    // Deactivate mutasi-legalisir in Biaya Layanan and mutasi-cf in Harga Dasar Samsat master catalog
    await saveGeneralRulesForService({
      layanan: "Perpanjangan 1 Tahun",
      componentsR4: {
        "mutasi-cetak-skp": true,
        "mutasi-legalisir": false,
        "mutasi-cf": true,
      },
      componentsR2: {},
    });
    await setSession(adminAuth, "administrator");
    await pricingStore.updateNationalDefault("mutasi-cf", { active: false });

    const newOrder = await createAndAdvanceToStage4({
      customer: "Scenario 3 Customer",
      layanan: "Perpanjangan 1 Tahun",
      jenisKendaraan: "Mobil",
      wilayahSamsatAsal: "Jakarta Timur",
      samsatAsalId: "samsat-jakarta-timur",
    });

    const myTaskOrder = await fetchMessengerMyTasksOrder(newOrder.orderNo);
    assert.deepStrictEqual(
      myTaskOrder.samsatProcesses.filter((p: any) => !p.fromTemplateConfig).map((p: any) => p.id),
      ["mutasi-cetak-skp"],
      "Both Biaya Layanan-deactivated and master-deactivated components must be excluded"
    );

    // Re-enable mutasi-cf master item for subsequent tests
    await pricingStore.updateNationalDefault("mutasi-cf", { active: true });
  });

  await t.test("Scenario 4 — Different Vehicle Categories (Mobil R4 vs Motor R2) remain strictly isolated", async () => {
    await saveGeneralRulesForService({
      layanan: "Perpanjangan 1 Tahun",
      componentsR4: {
        "mutasi-cetak-skp": true,
        "mutasi-legalisir": false,
      },
      componentsR2: {
        "mutasi-cetak-skp": false,
        "mutasi-legalisir": true,
      },
    });

    const r4Order = await createAndAdvanceToStage4({
      customer: "Scenario 4 R4",
      layanan: "Perpanjangan 1 Tahun",
      jenisKendaraan: "Mobil",
      wilayahSamsatAsal: "Jakarta Timur",
      samsatAsalId: "samsat-jakarta-timur",
    });
    const r2Order = await createAndAdvanceToStage4({
      customer: "Scenario 4 R2",
      layanan: "Perpanjangan 1 Tahun",
      jenisKendaraan: "Motor",
      wilayahSamsatAsal: "Jakarta Timur",
      samsatAsalId: "samsat-jakarta-timur",
    });

    const r4Task = await fetchMessengerMyTasksOrder(r4Order.orderNo);
    const r2Task = await fetchMessengerMyTasksOrder(r2Order.orderNo);

    assert.deepStrictEqual(
      r4Task.samsatProcesses.filter((p: any) => !p.fromTemplateConfig).map((p: any) => ({ id: p.id, price: p.basePrice })),
      [{ id: "mutasi-cetak-skp", price: 100000 }]
    );
    assert.deepStrictEqual(
      r2Task.samsatProcesses.filter((p: any) => !p.fromTemplateConfig).map((p: any) => ({ id: p.id, price: p.basePrice })),
      [{ id: "mutasi-legalisir", price: 30000 }]
    );
    assert.ok(r4Task.samsatProcesses.some((p: any) => p.id === "jr" && p.fromTemplateConfig));
    assert.ok(!r4Task.samsatProcesses.some((p: any) => p.id === "req-nopol-ganjil-acak"));
    assert.ok(r2Task.samsatProcesses.some((p: any) => p.id === "req-nopol-ganjil-acak" && p.fromTemplateConfig));
    assert.ok(!r2Task.samsatProcesses.some((p: any) => p.id === "jr"));

    // Verify BiayaLayanan & MessengerSamsatView UI contracts (parallel R2/R4 selection & no internal codes)
    const biayaSrc = fs.readFileSync(
      path.resolve(process.cwd(), "src/app/components/BiayaLayanan.tsx"),
      "utf8"
    );
    assert.ok(biayaSrc.includes("selectedComponentsR2"));
    assert.ok(biayaSrc.includes('isServiceComponentEnabledForVehicle(found, "Motor")'));
    assert.ok(biayaSrc.includes("mutasiPricesDraft"));

    const messengerViewSrc = fs.readFileSync(
      path.resolve(process.cwd(), "src/app/components/messenger/MessengerSamsatView.tsx"),
      "utf8"
    );
    assert.ok(messengerViewSrc.includes("buildMergedSamsatComponentsForTask"));
    assert.ok(messengerViewSrc.includes("section-komponen-estimasi"));
    assert.ok(messengerViewSrc.includes("section-biaya-tambahan-aktual"));
    assert.ok(messengerViewSrc.includes("Ringkasan Biaya Samsat"));
    assert.strictEqual(
      messengerViewSrc.includes("{comp.code"),
      false,
      "Internal component codes must remain hidden in Messenger Samsat UI"
    );
  });

  await t.test("Scenario 5 — Different Mutation Types (Mutasi Keluar vs Mutasi Masuk) are separated cleanly", async () => {
    await saveGeneralRulesForService({
      layanan: "Mutasi Antar Samsat",
      componentsR4: {
        "mutasi-cetak-skp": true,        // Mutasi Keluar (Asal)
        "mutasi-legalisir-mutmas": true, // Mutasi Masuk (Tujuan)
      },
      componentsR2: {
        "mutasi-cetak-skp": true,
        "mutasi-legalisir-mutmas": true,
      },
    });

    // Set destination-specific override at Depok so we verify jurisdiction-aware price separation
    await setSession(adminAuth, "administrator");
    await pricingStore.saveSamsatRowOverrides("samsat-depok", { "mutasi-legalisir-mutmas": 125000 }, "Mobil");

    const mutasiOrder = await createAndAdvanceToStage4({
      customer: "Scenario 5 Mutasi Both",
      layanan: "Mutasi Antar Samsat",
      jenisKendaraan: "Mobil",
      wilayahSamsatAsal: "Jakarta Timur",
      samsatAsalId: "samsat-jakarta-timur",
      wilayahSamsatTujuan: "Depok",
      samsatTujuanId: "samsat-depok",
    });

    const taskBoth = await fetchMessengerMyTasksOrder(mutasiOrder.orderNo);
    const keluarComps = taskBoth.samsatProcesses.filter((p: any) => p.category === "Mutasi Keluar");
    const masukComps = taskBoth.samsatProcesses.filter((p: any) => p.category === "Mutasi Masuk");

    assert.strictEqual(keluarComps.length, 1);
    assert.strictEqual(keluarComps[0].id, "mutasi-cetak-skp");
    assert.strictEqual(keluarComps[0].basePrice, 100000);

    assert.strictEqual(masukComps.length, 1);
    assert.strictEqual(masukComps[0].id, "mutasi-legalisir-mutmas");
    assert.strictEqual(masukComps[0].basePrice, 125000);

    // Explicit mutationType filter must strictly isolate one mutation type without mixing
    const keluarOnlyOrder = await createAndAdvanceToStage4({
      customer: "Scenario 5 Mutasi Keluar Only",
      layanan: "Mutasi Antar Samsat",
      jenisKendaraan: "Mobil",
      wilayahSamsatAsal: "Jakarta Timur",
      samsatAsalId: "samsat-jakarta-timur",
      wilayahSamsatTujuan: "Depok",
      samsatTujuanId: "samsat-depok",
      mutationType: "Mutasi Keluar",
    });
    const taskKeluarOnly = await fetchMessengerMyTasksOrder(keluarOnlyOrder.orderNo);
    assert.deepStrictEqual(
      taskKeluarOnly.samsatProcesses.filter((p: any) => !p.fromTemplateConfig).map((p: any) => p.category),
      ["Mutasi Keluar"]
    );

    await pricingStore.resetAllSamsatOverrides("samsat-depok");
  });

  await t.test("Scenario 6 — Pricing Consistency between Biaya Layanan / Harga Dasar Samsat & Messenger", async () => {
    await saveGeneralRulesForService({
      layanan: "Perpanjangan 1 Tahun",
      componentsR4: { "mutasi-cetak-skp": true },
      componentsR2: { "mutasi-cetak-skp": true },
    });

    await setSession(adminAuth, "administrator");
    await pricingStore.updateNationalDefault("mutasi-cetak-skp", {
      basePrice: 140000,
      biayaDasar: 140000,
      basePriceR2: 65000,
      biayaDasarR2: 65000,
    });

    const biayaPriceR4 = pricingStore.getNationalDefaultPrice("mutasi-cetak-skp", "Mobil");
    const biayaPriceR2 = pricingStore.getNationalDefaultPrice("mutasi-cetak-skp", "Motor");
    assert.strictEqual(biayaPriceR4, 140000);
    assert.strictEqual(biayaPriceR2, 65000);

    const newR4 = await createAndAdvanceToStage4({
      customer: "Scenario 6 R4",
      layanan: "Perpanjangan 1 Tahun",
      jenisKendaraan: "Mobil",
      wilayahSamsatAsal: "Jakarta Timur",
      samsatAsalId: "samsat-jakarta-timur",
    });
    const newR2 = await createAndAdvanceToStage4({
      customer: "Scenario 6 R2",
      layanan: "Perpanjangan 1 Tahun",
      jenisKendaraan: "Motor",
      wilayahSamsatAsal: "Jakarta Timur",
      samsatAsalId: "samsat-jakarta-timur",
    });

    const msgR4 = await fetchMessengerMyTasksOrder(newR4.orderNo);
    const msgR2 = await fetchMessengerMyTasksOrder(newR2.orderNo);
    assert.strictEqual(
      msgR4.samsatProcesses.find((p: any) => p.id === "mutasi-cetak-skp")?.basePrice,
      biayaPriceR4
    );
    assert.strictEqual(
      msgR2.samsatProcesses.find((p: any) => p.id === "mutasi-cetak-skp")?.basePrice,
      biayaPriceR2
    );
  });

  await t.test("Scenario 7 — Duplicate Prevention on refresh, reopen, start, and manual add", async () => {
    const order = await createAndAdvanceToStage4({
      customer: "Scenario 7 Customer",
      layanan: "Perpanjangan 1 Tahun",
      jenisKendaraan: "Mobil",
      wilayahSamsatAsal: "Jakarta Timur",
      samsatAsalId: "samsat-jakarta-timur",
    });

    await setSession(budiAuth, "messenger");

    const acc = await acceptMessengerTaskAction(order.orderNo, "Proses Samsat", budiContext);
    assert.strictEqual(acc.success, true);

    // Call start twice
    const s1 = await startSamsatProcessAction(order.orderNo, budiContext);
    const s2 = await startSamsatProcessAction(order.orderNo, budiContext);
    assert.strictEqual(s1.success, true);
    assert.strictEqual(s2.success, true);

    // Fetch /my-tasks and /tasks/:orderNo multiple times
    const firstRead = await fetchMessengerMyTasksOrder(order.orderNo);
    const secondRead = await fetchMessengerMyTasksOrder(order.orderNo);
    const detailRead = await fetchMessengerTaskDetail(order.orderNo);

    assert.strictEqual(firstRead.samsatProcesses.filter((p: any) => p.id === "mutasi-cetak-skp").length, 1);
    assert.strictEqual(secondRead.samsatProcesses.length, firstRead.samsatProcesses.length);
    assert.strictEqual(detailRead.task.rawOrder.samsatProcesses.length, firstRead.samsatProcesses.length);
    assert.strictEqual(
      new Set(firstRead.samsatProcesses.map((p: any) => p.id)).size,
      firstRead.samsatProcesses.length
    );

    // Merging twice in frontend adapter cannot create duplicates
    await apiOrderProvider.refresh();
    const merged = buildMergedSamsatComponentsForTask(secondRead);
    assert.strictEqual(merged.filter((c) => c.componentId === "mutasi-cetak-skp").length, 1);
    assert.strictEqual(new Set(merged.map((c) => c.componentId)).size, merged.length);

    // Attempting manual add of already-synced component "Cetak SKP" must be rejected as duplicate
    const dupManualAdd = addSamsatComponentToOrder(
      order.orderNo,
      { name: "Cetak SKP", category: "Mutasi Keluar", addedManually: true },
      budiContext
    );
    assert.strictEqual(dupManualAdd.success, false, "Duplicate manual add must be blocked");
  });

  await t.test("Scenario 8 — Historical Data preserved after master price update & deactivation", async () => {
    // 1. Initialize active order at price Rp 140.000
    const order = await createAndAdvanceToStage4({
      customer: "Scenario 8 Historical Customer",
      layanan: "Perpanjangan 1 Tahun",
      jenisKendaraan: "Mobil",
      wilayahSamsatAsal: "Jakarta Timur",
      samsatAsalId: "samsat-jakarta-timur",
    });

    await setSession(budiAuth, "messenger");
    assert.strictEqual((await acceptMessengerTaskAction(order.orderNo, "Proses Samsat", budiContext)).success, true);
    assert.strictEqual((await startSamsatProcessAction(order.orderNo, budiContext)).success, true);

    // Progress Cetak SKP to COMPLETED on backend
    const subRes = await updateSamsatSubprogressAction(
      order.orderNo,
      {
        subprogress: "Cetak SKP",
        componentId: "mutasi-cetak-skp",
        componentUpdate: {
          code: "MK-12",
          name: "Cetak SKP",
          category: "Mutasi Keluar",
          masterPrice: 140000,
          nominal: 140000,
          actualOrderPrice: 140000,
          status: "COMPLETED",
        },
      },
      budiContext
    );
    assert.strictEqual(subRes.success, true, `Subprogress update failed: ${subRes.error}`);

    // Complete Samsat task overall
    const completeRes = await fetch(`${baseUrl}/api/orders/${order.orderNo}/samsat/complete`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${budiAuth.token}`,
      },
      body: JSON.stringify({}),
    });
    assert.strictEqual(completeRes.status, 200);

    // 2. Now Admin updates master price of Cetak SKP to Rp 220.000 AND deactivates it in Biaya Layanan
    await setSession(adminAuth, "administrator");
    await pricingStore.updateNationalDefault("mutasi-cetak-skp", {
      basePrice: 220000,
      biayaDasar: 220000,
      active: false,
    });
    await saveGeneralRulesForService({
      layanan: "Perpanjangan 1 Tahun",
      componentsR4: { "mutasi-cetak-skp": false },
      componentsR2: {},
    });

    // 3. Re-read historical completed order via order API, task detail API, and frontend merge helper
    const histOrderRes = await fetch(`${baseUrl}/api/orders/${order.orderNo}`, {
      headers: { Authorization: `Bearer ${adminAuth.token}` },
    });
    assert.strictEqual(histOrderRes.status, 200);
    const histOrder = ((await histOrderRes.json()) as any).data;

    assert.strictEqual(histOrder.samsatStatus, "Selesai");
    const histWorkflowProcs = histOrder.samsatProcesses.filter((p: any) => !p.fromTemplateConfig);
    assert.strictEqual(histWorkflowProcs.length, 1);
    assert.strictEqual(histWorkflowProcs[0].basePrice, 140000, "Historical basePrice must remain 140000");
    assert.strictEqual(
      histOrder.messengerComponentProgress?.["mutasi-cetak-skp"]?.masterPrice,
      140000,
      "Historical masterPrice snapshot must remain 140000"
    );
    assert.strictEqual(
      histOrder.messengerComponentProgress?.["mutasi-cetak-skp"]?.status,
      "COMPLETED",
      "Historical completed component status must remain COMPLETED"
    );

    const histDetail = await fetchMessengerTaskDetail(order.orderNo);
    assert.strictEqual(
      histDetail.task.rawOrder.messengerComponentProgress?.["mutasi-cetak-skp"]?.masterPrice,
      140000
    );

    const histMerged = buildMergedSamsatComponentsForTask(histOrder);
    const histMergedSkp = histMerged.find((c) => c.componentId === "mutasi-cetak-skp");
    assert.ok(histMergedSkp);
    assert.strictEqual(histMergedSkp.masterPrice, 140000);
    assert.strictEqual(histMergedSkp.status, "COMPLETED");

    // 4. Verify new Order #2 initialized after deactivation/price update reflects only active updated config
    await pricingStore.updateNationalDefault("mutasi-cf", {
      basePrice: 115000,
      biayaDasar: 115000,
      active: true,
    });
    await saveGeneralRulesForService({
      layanan: "Perpanjangan 1 Tahun",
      componentsR4: { "mutasi-cetak-skp": false, "mutasi-cf": true },
      componentsR2: {},
    });
    const freshOrder = await createAndAdvanceToStage4({
      customer: "Scenario 8 Fresh Order",
      layanan: "Perpanjangan 1 Tahun",
      jenisKendaraan: "Mobil",
      wilayahSamsatAsal: "Jakarta Timur",
      samsatAsalId: "samsat-jakarta-timur",
    });
    const freshTask = await fetchMessengerMyTasksOrder(freshOrder.orderNo);
    const freshWorkflowProcs = freshTask.samsatProcesses.filter((p: any) => !p.fromTemplateConfig);
    assert.deepStrictEqual(
      freshWorkflowProcs.map((p: any) => ({ id: p.id, basePrice: p.basePrice })),
      [{ id: "mutasi-cf", basePrice: 115000 }]
    );
    assert.ok(!freshTask.samsatProcesses.some((p: any) => p.id === "mutasi-cetak-skp"));
  });

  await t.test("Scenario 9 — Estimation vs Actual Confirmation Separation & Mandatory Completion Guard", async () => {
    await saveGeneralRulesForService({
      layanan: "Perpanjangan 1 Tahun",
      componentsR4: {},
      componentsR2: {},
    });
    await setSession(adminAuth, "administrator");

    const createRes = await fetch(`${baseUrl}/api/orders`, {
      method: "POST",
      headers: { "Content-Type": "application/json", Authorization: `Bearer ${adminAuth.token}` },
      body: JSON.stringify({
        customer: "Scenario 9 Confirmation Guard",
        nomorHP: "0812777666",
        nopol: "B 9009 CNF",
        layanan: "Perpanjangan 1 Tahun",
        jenisKendaraan: "Mobil",
        wilayahSamsatAsal: "Jakarta Timur",
        samsatAsalId: "samsat-jakarta-timur",
        metodeLayanan: "Datang Langsung",
        pkb: 1_800_000,
        swdkllj: 143_000,
        biayaSamsat: 1_943_000,
        biayaJasa: 250_000,
        totalBiaya: 2_193_000,
        totalEstimasi: 2_193_000,
        costSnapshot: {
          serviceId: "perpanjangan-1-tahun",
          serviceName: "Perpanjangan 1 Tahun",
          samsatId: "samsat-jakarta-timur",
          samsatName: "Jakarta Timur",
          metodeLayanan: "Datang Langsung",
          biayaJasa: 250_000,
          biayaSamsat: 1_943_000,
          biayaAntarJemput: 0,
          biayaLainnya: 0,
          pkb: 1_800_000,
          swdkllj: 143_000,
          totalEstimasi: 2_193_000,
          breakdown: [
            { itemId: "pajak-baru", name: "Pajak Baru", amount: 1_800_000, category: "PKB" },
            { itemId: "swdkllj-pajak-baru", name: "SWDKLLJ Pajak Baru", amount: 143_000, category: "SWDKLLJ" },
            { itemId: "jasa", name: "Jasa", amount: 250_000, category: "JASA" },
          ],
          createdAt: new Date().toISOString(),
        },
      }),
    });
    assert.strictEqual(createRes.status, 201);
    const createdOrder = ((await createRes.json()) as any).data;
    const advRes = await fetch(`${baseUrl}/api/orders/${createdOrder.orderNo}/advance`, {
      method: "POST",
      headers: { "Content-Type": "application/json", Authorization: `Bearer ${adminAuth.token}` },
      body: JSON.stringify({
        targetStage: "Proses Samsat",
        updates: {
          documentsVerified: true,
          samsatMessengerId: budiContext.employeeId,
          samsatMessenger: budiContext.userName,
          samsatMessengerName: budiContext.userName,
        },
      }),
    });
    assert.strictEqual(advRes.status, 200);

    await setSession(budiAuth, "messenger");
    assert.strictEqual((await acceptMessengerTaskAction(createdOrder.orderNo, "Proses Samsat", budiContext)).success, true);
    assert.strictEqual((await startSamsatProcessAction(createdOrder.orderNo, budiContext)).success, true);

    // Confirm ONLY SWDKLLJ Pajak Baru, leave Pajak Baru unconfirmed -> completion MUST fail!
    const subSwd = await updateSamsatSubprogressAction(
      createdOrder.orderNo,
      {
        subprogress: "SWDKLLJ Pajak Baru",
        componentId: "swdkllj-pajak-baru",
        componentUpdate: {
          name: "SWDKLLJ Pajak Baru",
          category: "SWDKLLJ",
          masterPrice: 143000,
          nominal: 143000,
          actualOrderPrice: 143000,
          isActualConfirmed: true,
          status: "COMPLETED",
        } as any,
      },
      budiContext
    );
    assert.strictEqual(subSwd.success, true);

    const blockedComplete = await fetch(`${baseUrl}/api/orders/${createdOrder.orderNo}/samsat/complete`, {
      method: "POST",
      headers: { "Content-Type": "application/json", Authorization: `Bearer ${budiAuth.token}` },
      body: JSON.stringify({}),
    });
    assert.strictEqual(blockedComplete.status, 400, "Completing Samsat while mandatory Pajak Baru is unconfirmed must fail");

    // Confirm Pajak Baru actual cost -> leaving Rp 0 optional lines untouched -> completion MUST succeed!
    const subPkb = await updateSamsatSubprogressAction(
      createdOrder.orderNo,
      {
        subprogress: "Pajak Baru",
        componentId: "pajak-baru",
        componentUpdate: {
          name: "Pajak Baru",
          category: "PKB",
          masterPrice: 1800000,
          nominal: 1850000,
          actualOrderPrice: 1850000,
          isActualConfirmed: true,
          status: "COMPLETED",
        } as any,
      },
      budiContext
    );
    assert.strictEqual(subPkb.success, true);

    const allowedComplete = await fetch(`${baseUrl}/api/orders/${createdOrder.orderNo}/samsat/complete`, {
      method: "POST",
      headers: { "Content-Type": "application/json", Authorization: `Bearer ${budiAuth.token}` },
      body: JSON.stringify({}),
    });
    assert.strictEqual(allowedComplete.status, 200, "Confirmed mandatory items allow completion even when optional Rp 0 items remain untouched");
  });
});
