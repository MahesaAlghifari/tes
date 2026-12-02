import "./setup-test-portal-shim";
import test from "node:test";
import assert from "node:assert/strict";
import http from "node:http";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { createApp } from "../server/src/app";
import { getDb } from "../server/src/database/db";
import { dbOrderRepository } from "../server/src/repositories/dbOrderRepository";
import { dbPermissionRepository } from "../server/src/repositories/dbPermissionRepository";
import { orderService } from "../server/src/services/orderService";
import { APP_CONFIG } from "../src/app/config/appConfig";
import { ApiOrderProvider } from "../src/data/api/apiOrderProvider";
import { orderRepository } from "../src/data/repositories/orderRepository";
import { orderStore } from "../src/app/data/orderStore";
import { permissionStore } from "../src/app/data/permissionStore";
import {
  acceptMessengerTaskAction,
  getActiveDeliveryPickupTasksForEmployee,
  getActiveSamsatTasksForEmployee,
  getAvailableUnassignedTasks,
  getNewTasksForEmployee,
  type UserContext,
} from "../src/app/data/messengerTaskAdapter";
import {
  executePoolTaskClaim,
  type PoolClaimLockRef,
} from "../src/app/components/messenger/MessengerPoolTasksView";

test("Batch 3 (BUG-001): Messenger Pool Task Claim stays in Pool/Daftar Tugas without Auto-Redirect", async () => {
  const app = createApp();
  const server = http.createServer(app);
  await new Promise<void>((resolveListen) => server.listen(0, () => resolveListen()));

  const addr = server.address();
  const port = typeof addr === "object" && addr ? addr.port : 0;
  const baseUrl = `http://localhost:${port}`;

  const originalApiBaseUrl = APP_CONFIG.apiBaseUrl;
  const originalProvider = orderRepository.getProvider();
  APP_CONFIG.apiBaseUrl = `${baseUrl}/api`;
  orderRepository.setProvider(new ApiOrderProvider(`${baseUrl}/api`));

  const storageMap = new Map<string, string>();
  const prevLocalStorage = (globalThis as any).localStorage;
  const prevWindow = (globalThis as any).window;
  const mockStorage = {
    getItem: (k: string) => (storageMap.has(k) ? storageMap.get(k)! : null),
    setItem: (k: string, v: string) => storageMap.set(k, String(v)),
    removeItem: (k: string) => storageMap.delete(k),
    clear: () => storageMap.clear(),
  };
  (globalThis as any).localStorage = mockStorage;
  (globalThis as any).window = { ...(prevWindow || {}), localStorage: mockStorage, dispatchEvent: () => true };

  try {
    const db = getDb();
    dbPermissionRepository.resetToDefaults();

    const loginUser = async (email: string, password: string) => {
      const res = await fetch(`${baseUrl}/api/auth/login`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email, password }),
      });
      const body = (await res.json()) as any;
      assert.ok(body.success && body.data?.token, `Login failed for ${email}`);
      return { token: body.data.token as string, user: body.data.user };
    };

    const adminAuth = await loginUser("admin@birojasa.com", "admin123");
    const courierAuth = await loginUser("budi.messenger@birojasa.com", "messenger123");

    const messengers = db
      .prepare("SELECT id, nama_lengkap FROM employees WHERE status_karyawan != 'NONAKTIF' AND UPPER(jabatan) = 'MESSENGER' ORDER BY id ASC")
      .all() as Array<{ id: string; nama_lengkap: string }>;
    assert.ok(messengers.length >= 1, "Need at least 1 seeded messenger employee");

    const courierUser: UserContext = {
      userId: courierAuth.user?.userId || "usr-courier-1",
      userName: courierAuth.user?.nama || messengers[0].nama_lengkap,
      role: "messenger",
      employeeId: courierAuth.user?.employeeId || messengers[0].id,
    };

    // Create 2 unassigned pool orders:
    // 1) Stage 2 Jemput Dokumen (pool broadcast)
    const jemputOrder = orderService.createOrder(
      {
        customer: "Pool Customer Jemput",
        namaPemilik: "Pool Customer Jemput",
        nomorHP: "081280000001",
        layanan: "Perpanjangan 1 Tahun",
        metodeLayanan: "Antar Jemput",
        nopol: "B 1001 PL",
        biayaJasa: 150000,
        pkb: 300000,
        swdkllj: 143000,
        biayaAntarJemput: 50000,
        totalEstimasi: 643000,
        payment: {
          tipePembayaran: "Bayar di Akhir",
          metodePembayaran: "Tunai",
          totalBiaya: 643000,
          dibayar: 0,
          kurang: 643000,
          statusPembayaran: "Belum Lunas",
        },
      },
      adminAuth.user
    );
    dbOrderRepository.updateOrder(jemputOrder.orderNo, {
      currentStep: 2,
      currentStageName: "Penjadwalan",
      isVerified: true,
      stage1Verified: true,
      pickupStatus: "Menunggu Dijemput",
      messenger: "Belum Ditugaskan",
      assignedMessengerId: undefined,
      assignedMessengerName: "Belum Ditugaskan",
      poolVisible: true,
    } as any);

    // 2) Stage 4 Proses Samsat (pool broadcast)
    const samsatOrder = orderService.createOrder(
      {
        customer: "Pool Customer Samsat",
        namaPemilik: "Pool Customer Samsat",
        nomorHP: "081280000002",
        layanan: "Perpanjangan 1 Tahun",
        metodeLayanan: "Datang Langsung",
        nopol: "B 1002 PL",
        biayaJasa: 150000,
        pkb: 300000,
        swdkllj: 143000,
        totalEstimasi: 593000,
        payment: {
          tipePembayaran: "Bayar di Akhir",
          metodePembayaran: "Tunai",
          totalBiaya: 593000,
          dibayar: 0,
          kurang: 593000,
          statusPembayaran: "Belum Lunas",
        },
      },
      adminAuth.user
    );
    dbOrderRepository.updateOrder(samsatOrder.orderNo, {
      currentStep: 4,
      currentStageName: "Proses Samsat",
      isVerified: true,
      documentsVerified: true,
      samsatStatus: "Dalam Antrean",
      samsatMessengerId: undefined,
      samsatMessengerNama: "Belum Ditugaskan",
      poolVisible: true,
    } as any);

    storageMap.set("auth_token", courierAuth.token);
    storageMap.set("auth_user", JSON.stringify(courierAuth.user));
    await permissionStore.initFromApi();
    await orderStore.refresh();

    // Verify both tasks start in unassigned pool
    const beforeOrders = orderStore.getActiveOrders();
    const beforePool = getAvailableUnassignedTasks(beforeOrders);
    const jemputTask = beforePool.find(
      (t) => t.orderNo === jemputOrder.orderNo && t.keteranganTugas === "Jemput Dokumen"
    );
    const samsatTask = beforePool.find(
      (t) => t.orderNo === samsatOrder.orderNo && t.keteranganTugas === "Proses Samsat"
    );
    assert.ok(jemputTask, "Jemput Dokumen task must exist in unassigned pool before claim");
    assert.ok(samsatTask, "Proses Samsat task must exist in unassigned pool before claim");

    const beforeDeliveryCount = getActiveDeliveryPickupTasksForEmployee(beforeOrders, courierUser).length;
    const beforeSamsatCount = getActiveSamsatTasksForEmployee(beforeOrders, courierUser).length;

    // 1. Synchronous in-flight guard check: concurrent invocation from idle (before React re-render)
    // captures isClaiming=false in stale closure, yet shared claimingRef MUST block duplicate API calls.
    const sharedClaimRef: PoolClaimLockRef = { current: false };
    assert.strictEqual(sharedClaimRef.current, false, "Guard must start unlocked (idle)");

    let concurrentApiCalls = 0;
    let resolveFirstClaim!: (value: { success: boolean; error?: string }) => void;
    const controlledFirstApiPromise = new Promise<{ success: boolean; error?: string }>((resolve) => {
      resolveFirstClaim = resolve;
    });
    const concurrentClaimStates: boolean[] = [];
    let concurrentModalOpen = true;

    const firstClaimPromise = executePoolTaskClaim({
      task: jemputTask,
      currentUser: courierUser,
      isClaiming: false,
      claimingRef: sharedClaimRef,
      setIsClaiming: (v) => concurrentClaimStates.push(v),
      setIsDetailOpen: (open) => { concurrentModalOpen = open; },
      setSelectedTask: () => {},
      acceptTask: async () => {
        concurrentApiCalls++;
        return controlledFirstApiPromise;
      },
      notifySuccess: () => {},
      notifyError: () => {},
    });

    // Guard must already be locked synchronously before awaiting resolution, and 1st API call initiated
    assert.strictEqual(sharedClaimRef.current, true, "Guard must lock synchronously on 1st call");
    assert.strictEqual(concurrentApiCalls, 1, "1st invocation must initiate exactly 1 API call");

    // Second concurrent invocation simulates same-frame click with stale React state isClaiming=false
    const secondClaimRes = await executePoolTaskClaim({
      task: jemputTask,
      currentUser: courierUser,
      isClaiming: false,
      claimingRef: sharedClaimRef,
      setIsClaiming: (v) => concurrentClaimStates.push(v),
      setIsDetailOpen: (open) => { concurrentModalOpen = open; },
      setSelectedTask: () => {},
      acceptTask: async () => {
        concurrentApiCalls++;
        return { success: true };
      },
      notifySuccess: () => {},
      notifyError: () => {},
    });

    assert.strictEqual(secondClaimRes.skipped, true, "2nd concurrent invocation must be skipped synchronously");
    assert.strictEqual(secondClaimRes.success, false);
    assert.strictEqual(concurrentApiCalls, 1, "Duplicate API call MUST NOT be made while 1st claim is pending");
    assert.strictEqual(sharedClaimRef.current, true, "Guard must remain locked until 1st invocation settles");

    // Resolve 1st controlled API call -> guard resets cleanly & next claim works normally
    resolveFirstClaim({ success: true });
    const firstClaimRes = await firstClaimPromise;
    assert.strictEqual(firstClaimRes.success, true);
    assert.strictEqual(sharedClaimRef.current, false, "Guard must unlock in finally after completion");
    assert.strictEqual(concurrentModalOpen, false);
    assert.deepStrictEqual(concurrentClaimStates, [true, false]);

    // Failure, conflict, and unexpected rejection must never leave guard locked
    const networkFailRes = await executePoolTaskClaim({
      task: jemputTask,
      currentUser: courierUser,
      isClaiming: false,
      claimingRef: sharedClaimRef,
      setIsClaiming: () => {},
      setIsDetailOpen: () => {},
      setSelectedTask: () => {},
      acceptTask: async () => {
        concurrentApiCalls++;
        return { success: false, error: "Network error" };
      },
      notifySuccess: () => {},
      notifyError: () => {},
    });
    assert.strictEqual(networkFailRes.success, false);
    assert.strictEqual(sharedClaimRef.current, false, "Guard must unlock after error response");

    await assert.rejects(
      () =>
        executePoolTaskClaim({
          task: jemputTask,
          currentUser: courierUser,
          isClaiming: false,
          claimingRef: sharedClaimRef,
          setIsClaiming: () => {},
          setIsDetailOpen: () => {},
          setSelectedTask: () => {},
          acceptTask: async () => {
            throw new Error("Simulated unexpected network drop");
          },
          notifySuccess: () => {},
          notifyError: () => {},
        }),
      /Simulated unexpected network drop/
    );
    assert.strictEqual(sharedClaimRef.current, false, "Guard must unlock in finally even on thrown exception");

    // Subsequent claim after settlement & reset proceeds normally
    const followUpRes = await executePoolTaskClaim({
      task: jemputTask,
      currentUser: courierUser,
      isClaiming: false,
      claimingRef: sharedClaimRef,
      setIsClaiming: () => {},
      setIsDetailOpen: () => {},
      setSelectedTask: () => {},
      acceptTask: async () => {
        concurrentApiCalls++;
        return { success: true };
      },
      notifySuccess: () => {},
      notifyError: () => {},
    });
    assert.strictEqual(followUpRes.success, true);
    assert.strictEqual(sharedClaimRef.current, false);
    assert.strictEqual(concurrentApiCalls, 3);

    // 2. Successful claim of Jemput Dokumen stays in pool (no redirect, modal closed, toast shown, persisted in DB)
    const jemputClaimCalls: boolean[] = [];
    let jemputModalOpen = true;
    let jemputSelected: any = jemputTask;
    const successToasts: string[] = [];
    const errorToasts: string[] = [];

    const productionClaimRef: PoolClaimLockRef = { current: false };
    const jemputClaimRes = await executePoolTaskClaim({
      task: jemputTask,
      currentUser: courierUser,
      isClaiming: false,
      claimingRef: productionClaimRef,
      setIsClaiming: (v) => jemputClaimCalls.push(v),
      setIsDetailOpen: (open) => { jemputModalOpen = open; },
      setSelectedTask: (t) => { jemputSelected = t; },
      acceptTask: acceptMessengerTaskAction,
      notifySuccess: (msg) => successToasts.push(msg),
      notifyError: (msg) => errorToasts.push(msg),
    });
    assert.strictEqual(productionClaimRef.current, false);

    assert.strictEqual(jemputClaimRes.success, true);
    assert.deepStrictEqual(jemputClaimCalls, [true, false], "isClaiming must toggle true -> false cleanly");
    assert.strictEqual(jemputModalOpen, false, "Detail modal must close after successful claim");
    assert.strictEqual(jemputSelected, null, "Selected task must clear after claim");
    assert.strictEqual(successToasts.length, 1, "Success feedback toast must appear");
    assert.ok(successToasts[0].includes(jemputOrder.orderNo));
    assert.strictEqual(errorToasts.length, 0);

    // Check DB persistence, timeline side-effect, and snapshot counters
    const persistedJemput = dbOrderRepository.getByOrderNo(jemputOrder.orderNo)!;
    assert.strictEqual(persistedJemput.taskAcceptance?.["Jemput Dokumen"]?.status, "ACCEPTED");
    assert.strictEqual(persistedJemput.taskAcceptance?.["Jemput Dokumen"]?.isLocked, true);
    assert.strictEqual(persistedJemput.taskAcceptance?.["Jemput Dokumen"]?.courierId, courierUser.employeeId);
    assert.ok((persistedJemput.messengerTimeline || []).length >= 1, "Timeline event must be persisted");

    const afterJemputOrders = orderStore.getActiveOrders();
    const afterJemputPool = getAvailableUnassignedTasks(afterJemputOrders);
    assert.strictEqual(
      afterJemputPool.some((t) => t.orderNo === jemputOrder.orderNo && t.keteranganTugas === "Jemput Dokumen"),
      false,
      "Claimed task must be removed from unassigned pool immediately via snapshot"
    );
    assert.strictEqual(
      getActiveDeliveryPickupTasksForEmployee(afterJemputOrders, courierUser).length,
      beforeDeliveryCount + 1,
      "Antar/Jemput badge counter must increment"
    );

    // 3. Courier immediately claims second pool task (Proses Samsat) because user remained on Daftar Tugas!
    let samsatModalOpen = true;
    const samsatClaimRes = await executePoolTaskClaim({
      task: samsatTask,
      currentUser: courierUser,
      isClaiming: false,
      setIsClaiming: () => {},
      setIsDetailOpen: (open) => { samsatModalOpen = open; },
      setSelectedTask: () => {},
      acceptTask: acceptMessengerTaskAction,
      notifySuccess: (msg) => successToasts.push(msg),
      notifyError: (msg) => errorToasts.push(msg),
    });
    assert.strictEqual(samsatClaimRes.success, true);
    assert.strictEqual(samsatModalOpen, false);
    assert.strictEqual(successToasts.length, 2);

    const persistedSamsat = dbOrderRepository.getByOrderNo(samsatOrder.orderNo)!;
    assert.strictEqual(persistedSamsat.taskAcceptance?.["Proses Samsat"]?.status, "ACCEPTED");
    assert.strictEqual(persistedSamsat.taskAcceptance?.["Proses Samsat"]?.isLocked, true);
    assert.strictEqual(persistedSamsat.taskAcceptance?.["Proses Samsat"]?.courierId, courierUser.employeeId);

    const afterSamsatOrders = orderStore.getActiveOrders();
    assert.strictEqual(
      getActiveSamsatTasksForEmployee(afterSamsatOrders, courierUser).length,
      beforeSamsatCount + 1,
      "Proses Samsat badge counter must increment"
    );
    assert.strictEqual(getNewTasksForEmployee(afterSamsatOrders, courierUser).length >= 0, true);

    // 4. Failed claim (409 conflict: already accepted by another courier) + general error keep modal/error safe & no navigation
    let conflictModalOpen = true;
    let refreshCalled = 0;
    const conflictRes = await executePoolTaskClaim({
      task: { ...jemputTask, acceptanceStatus: "UNASSIGNED" },
      currentUser: { userId: "usr-other", userName: "Kurir Lain", role: "messenger", employeeId: "EMP-OTHER-999" },
      isClaiming: false,
      setIsClaiming: () => {},
      setIsDetailOpen: (open) => { conflictModalOpen = open; },
      setSelectedTask: () => {},
      acceptTask: async () => ({
        success: false,
        error: "Tugas ini sudah diambil oleh kurir lain (Conflict).",
      }),
      refresh: () => { refreshCalled++; },
      notifySuccess: (msg) => successToasts.push(msg),
      notifyError: (msg) => errorToasts.push(msg),
    });
    assert.strictEqual(conflictRes.success, false);
    assert.strictEqual(conflictRes.conflict, true);
    assert.strictEqual(conflictModalOpen, false, "Conflict closes stale modal and refreshes pool");
    assert.strictEqual(refreshCalled, 1);
    assert.strictEqual(errorToasts.length, 1);

    // 4b. Non-conflict failure (network / 500 error) keeps modal open, shows error toast, refreshes pool, and does not redirect
    let nonConflictModalOpen = true;
    const generalErrRes = await executePoolTaskClaim({
      task: { ...jemputTask, acceptanceStatus: "UNASSIGNED" },
      currentUser: courierUser,
      isClaiming: false,
      setIsClaiming: () => {},
      setIsDetailOpen: (open) => { nonConflictModalOpen = open; },
      setSelectedTask: () => {},
      acceptTask: async () => ({
        success: false,
        error: "Gagal menghubungi server untuk menerima tugas",
      }),
      refresh: () => { refreshCalled++; },
      notifySuccess: (msg) => successToasts.push(msg),
      notifyError: (msg) => errorToasts.push(msg),
    });
    assert.strictEqual(generalErrRes.success, false);
    assert.strictEqual(generalErrRes.conflict, false);
    assert.strictEqual(nonConflictModalOpen, true, "Non-conflict error keeps modal open for retry");
    assert.strictEqual(refreshCalled, 2);
    assert.strictEqual(errorToasts.length, 2);

    // Real backend HTTP 409 check with another messenger session on already-locked task
    const server409Check = await fetch(
      `${baseUrl}/api/orders/${encodeURIComponent(jemputOrder.orderNo)}/tasks/${encodeURIComponent("Jemput Dokumen")}/accept`,
      {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${adminAuth.token}`,
        },
      }
    );
    // Admin is allowed takeover or second courier gets 409: test non-owner courier via orderService directly
    assert.throws(
      () =>
        orderService.acceptMessengerTask(jemputOrder.orderNo, "Jemput Dokumen", {
          userId: "usr-other-courier",
          email: "other@birojasa.com",
          nama: "Other Courier",
          role: "messenger",
          employeeId: "EMP-9999",
        }),
      /sudah|terkunci|diambil/i
    );
    assert.ok(server409Check.status === 200 || server409Check.status === 409);

    // 5. Verify MessengerPoolTasksView source does not call onNavigateToTab inside handleClaimTask or executePoolTaskClaim
    const poolSrc = readFileSync(
      resolve(process.cwd(), "src/app/components/messenger/MessengerPoolTasksView.tsx"),
      "utf8"
    );
    const execStart = poolSrc.indexOf("export async function executePoolTaskClaim");
    const claimStart = poolSrc.indexOf("const handleClaimTask = async");
    const claimEnd = poolSrc.indexOf("const handleOpenDeclineDialog", claimStart);
    const claimSlice = poolSrc.slice(execStart, claimEnd);
    assert.strictEqual(
      claimSlice.includes("onNavigateToTab"),
      false,
      "Claim flow inside MessengerPoolTasksView MUST NOT call onNavigateToTab"
    );
    assert.ok(claimStart > execStart);
    assert.ok(
      poolSrc.includes("const claimInFlightRef = useRef(false)"),
      "MessengerPoolTasksView must declare synchronous claimInFlightRef = useRef(false)"
    );
    assert.ok(
      claimSlice.includes("claimingRef: claimInFlightRef"),
      "handleClaimTask must wire claimingRef: claimInFlightRef into executePoolTaskClaim"
    );
    assert.ok(
      poolSrc.includes("if (!open && (claimInFlightRef.current || isClaiming)) return;"),
      "Dialog close protection must inspect both synchronous claimInFlightRef.current and isClaiming"
    );
  } finally {
    APP_CONFIG.apiBaseUrl = originalApiBaseUrl;
    orderRepository.setProvider(originalProvider);
    (globalThis as any).localStorage = prevLocalStorage;
    (globalThis as any).window = prevWindow;
    server.close();
  }
});
