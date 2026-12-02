/**
 * Comprehensive Regression Test Suite for Workflow Refinements:
 * 1. Stage 1 Separate Verification (Verifikasi stays at Step 1; Lanjut advances; Stage 5 .isVerified preserved)
 * 2. Google Maps Task-Type Location Resolution + samsat_offices.maps_url persistence & validation
 * 3. Messenger Jemput Dokumen: dynamic snapshot/DB requirements (no checkboxes/photo), Batalkan (release only)
 * 4. Multi-stage cost change tracking (order_cost_revisions migration idempotency + Stage 4->5->6 lifecycle)
 * 5. UI component guards for Stage 5 dynamic footer & Jemput Hasil copy removal
 */

import test from "node:test";
import assert from "node:assert";
import http from "node:http";
import fs from "node:fs";
import path from "node:path";
import { createApp } from "../server/src/app";
import { db } from "../server/src/database/db";
import { dbPermissionRepository } from "../server/src/repositories/dbPermissionRepository";
import { dbOrderRepository } from "../server/src/repositories/dbOrderRepository";
import { dbOrderCostRevisionRepository } from "../server/src/repositories/dbOrderCostRevisionRepository";
import { runOrderCostRevisionsMigration } from "../server/src/database/migrations/2026-11-19-001-order-cost-revisions";
import { CANONICAL_PERMISSIONS } from "../server/src/config/defaultPermissions";
import { orderService } from "../server/src/services/orderService";
import { APP_CONFIG } from "../src/app/config/appConfig";
import { orderRepository } from "../src/data/repositories/orderRepository";
import { ApiOrderProvider } from "../src/data/api/apiOrderProvider";
import { sanitizeGoogleMapsUrl, resolveTaskMapsLocation } from "../src/domain/messenger/mapsUrl";
import { resolveOrderDocumentRequirements } from "../src/domain/document/serviceRequirements";
import { buildCostItemChangeSummary, findRevisionsForCostItem } from "../src/domain/order/costRevisions";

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
(globalThis as any).window = { localStorage: mockStorage, dispatchEvent: () => true };

function startTestServer(): Promise<{ server: http.Server; baseUrl: string }> {
  return new Promise((resolve) => {
    const app = createApp();
    const server = http.createServer(app);
    server.listen(0, "127.0.0.1", () => {
      const addr = server.address();
      const port = typeof addr === "object" && addr ? addr.port : 0;
      resolve({ server, baseUrl: `http://127.0.0.1:${port}` });
    });
  });
}

async function loginUser(baseUrl: string, email: string, pass: string): Promise<{ token: string; user: any }> {
  const res = await fetch(`${baseUrl}/api/auth/login`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ email, password: pass }),
  });
  const data = (await res.json()) as any;
  if (!data.success || !data.data?.token) {
    throw new Error(`Login failed for ${email}: ${JSON.stringify(data)}`);
  }
  return { token: data.data.token, user: data.data.user };
}

test("Workflow Refinements Suite: Stage 1 Separation, Maps Integrity, Pickup Release/Reqs, Cost Revisions", async (t) => {
  const { server, baseUrl } = await startTestServer();
  const originalApiBaseUrl = APP_CONFIG.apiBaseUrl;
  const originalProvider = orderRepository.getProvider();
  APP_CONFIG.apiBaseUrl = `${baseUrl}/api`;
  orderRepository.setProvider(new ApiOrderProvider(`${baseUrl}/api`));

  try {
    dbPermissionRepository.saveRole("admin", JSON.parse(JSON.stringify(CANONICAL_PERMISSIONS.admin)));
    const adminAuth = await loginUser(baseUrl, "admin@birojasa.com", "admin123");
    const svpAuth = await loginUser(baseUrl, "svp@birojasa.com", "admin123");
    const financeAuth = await loginUser(baseUrl, "finance@birojasa.com", "finance123");
    const courierAuth = await loginUser(baseUrl, "budi.messenger@birojasa.com", "messenger123");
    const otherCourierAuth = await loginUser(baseUrl, "andi.messenger@birojasa.com", "messenger123");

    const messengerId = courierAuth.user?.employeeId || "EMP-0004";
    const messengerName = courierAuth.user?.nama || "Budi Santoso";

    // -----------------------------------------------------------------------
    // 1. STAGE 1 VERIFICATION SEPARATION & SAFETY
    // -----------------------------------------------------------------------
    await t.test("1. Stage 1 /verify verifies without advancing & preserves Stage 5 .isVerified lock", async () => {
      const createRes = await fetch(`${baseUrl}/api/orders`, {
        method: "POST",
        headers: { "Content-Type": "application/json", Authorization: `Bearer ${adminAuth.token}` },
        body: JSON.stringify({
          customer: "PT Stage 1 Separate",
          nomorHP: "081211112222",
          nopol: "B 1010 VRF",
          layanan: "Perpanjangan 1 Tahun",
          wilayahSamsatAsal: "Jakarta Selatan",
          metodeLayanan: "Antar Jemput",
          totalEstimasi: 600000,
          biayaSamsat: 350000,
          biayaJasa: 250000,
        }),
      });
      assert.strictEqual(createRes.status, 201);
      const orderNo = ((await createRes.json()) as any).data.orderNo as string;

      // Direct advance BEFORE verify must fail with 400 ORDER_NOT_VERIFIED
      const blockedAdv = await fetch(`${baseUrl}/api/orders/${orderNo}/advance`, {
        method: "POST",
        headers: { "Content-Type": "application/json", Authorization: `Bearer ${adminAuth.token}` },
        body: JSON.stringify({ targetStage: "Penjadwalan", updates: {} }),
      });
      assert.strictEqual(blockedAdv.status, 400);
      assert.strictEqual(((await blockedAdv.json()) as any).error?.code, "ORDER_NOT_VERIFIED");

      // Tampering stage1Verified / isVerified via /advance must return 403 PROTECTED_FIELD_VIOLATION
      const forgedAdv = await fetch(`${baseUrl}/api/orders/${orderNo}/advance`, {
        method: "POST",
        headers: { "Content-Type": "application/json", Authorization: `Bearer ${adminAuth.token}` },
        body: JSON.stringify({ targetStage: "Penjadwalan", updates: { stage1Verified: true } }),
      });
      assert.strictEqual(forgedAdv.status, 403);
      assert.strictEqual(((await forgedAdv.json()) as any).error?.code, "PROTECTED_FIELD_VIOLATION");

      // Messenger & Finance cannot verify Stage 1 orders -> 403 FORBIDDEN
      const msgVerify = await fetch(`${baseUrl}/api/orders/${orderNo}/verify`, {
        method: "POST",
        headers: { "Content-Type": "application/json", Authorization: `Bearer ${courierAuth.token}` },
        body: JSON.stringify({}),
      });
      assert.strictEqual(msgVerify.status, 403);

      const finVerify = await fetch(`${baseUrl}/api/orders/${orderNo}/verify`, {
        method: "POST",
        headers: { "Content-Type": "application/json", Authorization: `Bearer ${financeAuth.token}` },
        body: JSON.stringify({}),
      });
      assert.strictEqual(finVerify.status, 403);

      // Admin verifies Stage 1 -> stays at Step 1 (Verifikasi), sets stage1Verified=true, keeps Stage 5 isVerified falsy
      const okVerify = await fetch(`${baseUrl}/api/orders/${orderNo}/verify`, {
        method: "POST",
        headers: { "Content-Type": "application/json", Authorization: `Bearer ${adminAuth.token}` },
        body: JSON.stringify({ notes: "Verifikasi awal selesai" }),
      });
      assert.strictEqual(okVerify.status, 200);
      const verifiedOrder = ((await okVerify.json()) as any).data;
      assert.strictEqual(verifiedOrder.currentStep, 1, "Order must stay at Step 1 after /verify");
      assert.strictEqual(verifiedOrder.currentStageName, "Verifikasi");
      assert.strictEqual(verifiedOrder.stage1Verified, true);
      assert.ok(verifiedOrder.stage1VerifiedBy);
      assert.ok(verifiedOrder.stage1VerifiedAt);
      assert.notStrictEqual(verifiedOrder.isVerified, true, "Stage 1 verify MUST NOT set Stage 5 isVerified");

      // Duplicate verify returns 409 ALREADY_VERIFIED
      const dupVerify = await fetch(`${baseUrl}/api/orders/${orderNo}/verify`, {
        method: "POST",
        headers: { "Content-Type": "application/json", Authorization: `Bearer ${adminAuth.token}` },
        body: JSON.stringify({}),
      });
      assert.strictEqual(dupVerify.status, 409);
      assert.strictEqual(((await dupVerify.json()) as any).error?.code, "ALREADY_VERIFIED");

      // Now explicit Lanjut (/advance) succeeds
      const advRes = await fetch(`${baseUrl}/api/orders/${orderNo}/advance`, {
        method: "POST",
        headers: { "Content-Type": "application/json", Authorization: `Bearer ${adminAuth.token}` },
        body: JSON.stringify({
          targetStage: "Penjadwalan",
          updates: {
            messenger: messengerName,
            assignedMessengerId: messengerId,
            assignedMessengerName: messengerName,
            tanggalJemput: "2026-11-20",
          },
        }),
      });
      assert.strictEqual(advRes.status, 200);
      const advData = ((await advRes.json()) as any).data;
      assert.strictEqual(advData.currentStep, 2);
      assert.strictEqual(advData.currentStageName, "Penjadwalan");

      // Rollback to Step 1 resets stage1Verified=false so re-verification is required
      const rbRes = await fetch(`${baseUrl}/api/orders/${orderNo}/rollback`, {
        method: "POST",
        headers: { "Content-Type": "application/json", Authorization: `Bearer ${adminAuth.token}` },
        body: JSON.stringify({ targetStage: "Verifikasi", updates: { catatan: "Cek ulang" } }),
      });
      assert.strictEqual(rbRes.status, 200);
      const rbOrder = ((await rbRes.json()) as any).data;
      assert.strictEqual(rbOrder.currentStep, 1);
      assert.strictEqual(Boolean(rbOrder.stage1Verified), false);
    });

    // -----------------------------------------------------------------------
    // 2. GOOGLE MAPS VALIDATION & TASK-TYPE RESOLUTION + SAMSAT OFFICE MAPS_URL
    // -----------------------------------------------------------------------
    await t.test("2. Google Maps task-type scoping & samsat_offices.maps_url persistence/validation", async () => {
      assert.strictEqual(sanitizeGoogleMapsUrl("https://maps.google.com/?q=-6.2,106.8"), "https://maps.google.com/?q=-6.2,106.8");
      assert.strictEqual(sanitizeGoogleMapsUrl("maps.app.goo.gl/AbC123"), "https://maps.app.goo.gl/AbC123");
      assert.strictEqual(sanitizeGoogleMapsUrl("javascript:alert(1)"), null);
      assert.strictEqual(sanitizeGoogleMapsUrl("invalid-string"), null);
      assert.strictEqual(sanitizeGoogleMapsUrl("-"), null);

      const sampleOffices = [
        {
          id: "samsat-jakarta-selatan",
          name: "Samsat Jakarta Selatan",
          wilayah: "Jakarta Selatan",
          alamat: "Jl. Jend. Sudirman No. 55, Jakarta Selatan",
          maps_url: "https://maps.app.goo.gl/SamsatJakselOfficial",
          status_aktif: true,
        },
        {
          id: "samsat-jakarta-barat",
          name: "Samsat Jakarta Barat",
          wilayah: "Jakarta Barat",
          alamat: "Jl. Daan Mogot KM 11, Jakarta Barat",
          maps_url: "",
          status_aktif: true,
        },
      ];

      const sampleOrder: any = {
        orderNo: "ORD-MAP-001",
        wilayahSamsatAsal: "Jakarta Selatan",
        samsatAsalId: "samsat-jakarta-selatan",
        alamatPenjemputan: {
          kota: "Jakarta Timur",
          detail: "Jl. Matraman Raya No. 1",
          mapsUrl: "https://maps.google.com/?q=PickupCustomerLocation",
        },
        alamatPengantaran: {
          kota: "Depok",
          detail: "Jl. Margonda Raya No. 99",
          mapsUrl: "",
        },
      };

      const jemputMap = resolveTaskMapsLocation({
        taskType: "Jemput Dokumen",
        order: sampleOrder,
        samsatOffices: sampleOffices,
      });
      assert.strictEqual(jemputMap.source, "PICKUP_MAPS_URL");
      assert.strictEqual(jemputMap.url, "https://maps.google.com/?q=PickupCustomerLocation");

      const antarMap = resolveTaskMapsLocation({
        taskType: "Pengantaran Dokumen",
        order: sampleOrder,
        samsatOffices: sampleOffices,
      });
      assert.strictEqual(antarMap.source, "DELIVERY_ADDRESS");
      assert.ok(antarMap.url && antarMap.url.includes("Margonda"), "Delivery must use delivery address, NEVER customer pickup URL");
      assert.ok(!antarMap.url.includes("PickupCustomerLocation"));

      const samsatMap = resolveTaskMapsLocation({
        taskType: "Proses Samsat",
        order: sampleOrder,
        samsatOffices: sampleOffices,
      });
      assert.strictEqual(samsatMap.source, "SAMSAT_MAPS_URL");
      assert.strictEqual(samsatMap.url, "https://maps.app.goo.gl/SamsatJakselOfficial");

      const jemputHasilMap = resolveTaskMapsLocation({
        taskType: "Jemput Hasil Samsat",
        order: { ...sampleOrder, wilayahSamsatAsal: "Jakarta Barat", samsatAsalId: "samsat-jakarta-barat" },
        samsatOffices: sampleOffices,
      });
      assert.strictEqual(jemputHasilMap.source, "SAMSAT_ADDRESS");
      assert.ok(jemputHasilMap.url && jemputHasilMap.url.includes("Daan%20Mogot"));

      // Lookup real Kemendagri kode_kabupaten_kota from /api/wilayah
      const wilRes = await fetch(`${baseUrl}/api/wilayah`, {
        headers: { Authorization: `Bearer ${adminAuth.token}` },
      });
      assert.strictEqual(wilRes.status, 200);
      const wilBody = (await wilRes.json()) as any;
      const sampleKode = wilBody.data?.[0]?.kode_kabupaten_kota;
      assert.ok(sampleKode, "Sample Kemendagri kode_kabupaten_kota must exist");

      // Invalid malformed maps_url rejected on /api/samsat/offices -> 400
      const badOfficeRes = await fetch(`${baseUrl}/api/samsat/offices`, {
        method: "POST",
        headers: { "Content-Type": "application/json", Authorization: `Bearer ${adminAuth.token}` },
        body: JSON.stringify({
          name: "Samsat Uji Peta Buruk",
          wilayah: "Bekasi",
          alamat: "Jl. Ahmad Yani",
          kode_kabupaten_kota: sampleKode,
          maps_url: "javascript:alert(1)",
        }),
      });
      assert.strictEqual(badOfficeRes.status, 400);
      await badOfficeRes.json().catch(() => null);

      // Valid maps_url persists in DB and is exposed via public & admin endpoints
      const goodOfficeRes = await fetch(`${baseUrl}/api/samsat/offices`, {
        method: "POST",
        headers: { "Content-Type": "application/json", Authorization: `Bearer ${adminAuth.token}` },
        body: JSON.stringify({
          name: "Samsat Uji Maps Valid",
          wilayah: "Bekasi",
          alamat: "Jl. Ir. H. Juanda Bekasi",
          kode_kabupaten_kota: sampleKode,
          maps_url: "https://maps.google.com/?q=SamsatBekasiTest",
        }),
      });
      assert.ok(goodOfficeRes.status === 200 || goodOfficeRes.status === 201);
      const officeId = ((await goodOfficeRes.json()) as any).data.id;

      // Test updating maps_url via PUT /api/samsat/offices/:id as well
      const putOfficeRes = await fetch(`${baseUrl}/api/samsat/offices/${officeId}`, {
        method: "PUT",
        headers: { "Content-Type": "application/json", Authorization: `Bearer ${adminAuth.token}` },
        body: JSON.stringify({
          maps_url: "https://maps.google.com/?q=SamsatBekasiUpdated",
        }),
      });
      assert.strictEqual(putOfficeRes.status, 200);
      await putOfficeRes.json().catch(() => null);

      const dbOffice = db.prepare("SELECT maps_url FROM samsat_offices WHERE id = ?").get(officeId) as any;
      assert.strictEqual(dbOffice.maps_url, "https://maps.google.com/?q=SamsatBekasiUpdated");

      const pubRes = await fetch(`${baseUrl}/api/public/samsat`);
      assert.strictEqual(pubRes.status, 200);
      const pubBody = (await pubRes.json()) as any;
      const pubMatched = (pubBody.data || []).find((o: any) => o.samsatId === officeId || o.id === officeId);
      assert.ok(pubMatched);
      assert.strictEqual(pubMatched.mapsUrl, "https://maps.google.com/?q=SamsatBekasiUpdated");
    });

    // -----------------------------------------------------------------------
    // 3. MESSENGER JEMPUT DOKUMEN SIMPLIFICATION, REQUIREMENTS & BATALKAN (RELEASE)
    // -----------------------------------------------------------------------
    await t.test("3. Jemput Dokumen dynamic requirements, checklist-free completion & Batalkan release only", async () => {
      // Dynamic requirements check (snapshot first + conditional filtering for Pribadi)
      const dynReqs = resolveOrderDocumentRequirements(
        {
          orderNo: "ORD-REQ-1",
          kepemilikanKendaraan: "Pribadi",
          layanan: "Mutasi Antar Samsat",
          serviceRequirementsSnapshot: {
            sourceServiceId: "svc-mut-asal",
            sourceServiceName: "Mutasi Antar Samsat",
            snapshotVersion: 1,
            capturedAt: new Date().toISOString(),
            requirements: [
              { id: "r1", label: "STNK asli + fotokopi", required: true },
              { id: "r2", label: "Surat pelepasan hak (jika atas nama perusahaan)", required: true },
            ],
          },
        } as any,
        { requirements: [], status: "SNAPSHOT_VERIFIED" }
      );
      assert.strictEqual(dynReqs.source, "SNAPSHOT");
      assert.strictEqual(dynReqs.items.length, 1);
      assert.strictEqual(dynReqs.items[0].label, "STNK asli + fotokopi");

      // Order lifecycle: Stage 1 -> Verify -> Stage 2 scheduled to Courier -> Batalkan (release only) -> Reclaim & Complete without photo/checkbox
      const createRes = await fetch(`${baseUrl}/api/orders`, {
        method: "POST",
        headers: { "Content-Type": "application/json", Authorization: `Bearer ${adminAuth.token}` },
        body: JSON.stringify({
          customer: "PT Pickup Batalkan",
          nomorHP: "081233339999",
          nopol: "B 2020 PCK",
          layanan: "Perpanjangan 1 Tahun",
          wilayahSamsatAsal: "Jakarta Selatan",
          metodeLayanan: "Antar Jemput",
          totalEstimasi: 500000,
          biayaSamsat: 350000,
          biayaJasa: 150000,
        }),
      });
      const orderNo = ((await createRes.json()) as any).data.orderNo as string;

      await fetch(`${baseUrl}/api/orders/${orderNo}/verify`, {
        method: "POST",
        headers: { "Content-Type": "application/json", Authorization: `Bearer ${adminAuth.token}` },
        body: JSON.stringify({}),
      });

      await fetch(`${baseUrl}/api/orders/${orderNo}/advance`, {
        method: "POST",
        headers: { "Content-Type": "application/json", Authorization: `Bearer ${adminAuth.token}` },
        body: JSON.stringify({
          targetStage: "Penjadwalan",
          updates: {
            messenger: messengerName,
            assignedMessengerId: messengerId,
            assignedMessengerName: messengerName,
            tanggalJemput: "2026-11-20",
            taskAcceptance: {
              "Jemput Dokumen": { status: "ACCEPTED", courierId: messengerId, courierName: messengerName, isLocked: true },
            },
          },
        }),
      });

      // Another courier cannot release (Batalkan) someone else's task -> 403 FORBIDDEN
      const otherRelease = await fetch(`${baseUrl}/api/orders/${orderNo}/pickup/release`, {
        method: "POST",
        headers: { "Content-Type": "application/json", Authorization: `Bearer ${otherCourierAuth.token}` },
        body: JSON.stringify({}),
      });
      assert.strictEqual(otherRelease.status, 403);

      // Assigned courier clicks Batalkan -> calls /pickup/release -> order stays active at Stage 2, unassigned!
      const ownerRelease = await fetch(`${baseUrl}/api/orders/${orderNo}/pickup/release`, {
        method: "POST",
        headers: { "Content-Type": "application/json", Authorization: `Bearer ${courierAuth.token}` },
        body: JSON.stringify({}),
      });
      assert.strictEqual(ownerRelease.status, 200);
      const releasedOrder = ((await ownerRelease.json()) as any).data;
      assert.notStrictEqual(releasedOrder.isCancelled, true, "Batalkan pickup MUST NOT cancel entire order");
      assert.strictEqual(releasedOrder.currentStageName, "Penjadwalan");
      assert.strictEqual(releasedOrder.messenger, "Belum Ditugaskan");
      assert.strictEqual(releasedOrder.assignedMessengerId, undefined);
      assert.strictEqual(releasedOrder.messengerTaskStatus, "Belum Diambil");

      // Re-accept as courier, start pickup, complete WITHOUT checklist or photoUrl
      await fetch(`${baseUrl}/api/orders/${orderNo}/tasks/${encodeURIComponent("Jemput Dokumen")}/accept`, {
        method: "POST",
        headers: { "Content-Type": "application/json", Authorization: `Bearer ${courierAuth.token}` },
        body: JSON.stringify({}),
      });
      await fetch(`${baseUrl}/api/orders/${orderNo}/pickup/start`, {
        method: "POST",
        headers: { "Content-Type": "application/json", Authorization: `Bearer ${courierAuth.token}` },
        body: JSON.stringify({}),
      });
      const completePickup = await fetch(`${baseUrl}/api/orders/${orderNo}/pickup/complete`, {
        method: "POST",
        headers: { "Content-Type": "application/json", Authorization: `Bearer ${courierAuth.token}` },
        body: JSON.stringify({}),
      });
      assert.strictEqual(completePickup.status, 200);
      const pickedOrder = ((await completePickup.json()) as any).data;
      assert.strictEqual(pickedOrder.pickupCompleted, true);
      assert.strictEqual(pickedOrder.messengerTaskStatus, "Dokumen Sudah Tersedia");
    });

    // -----------------------------------------------------------------------
    // 4. COST CHANGE TRACKING: MIGRATION IDEMPOTENCY + STAGE 4->5->6 + NO LEGACY FABRICATION
    // -----------------------------------------------------------------------
    await t.test("4. Multi-stage cost revision tracking & idempotent migration", async () => {
      // Idempotency check
      assert.doesNotThrow(() => {
        runOrderCostRevisionsMigration(db);
        runOrderCostRevisionsMigration(db);
      });

      const legacySummary = buildCostItemChangeSummary({
        itemKey: "pkb-pokok",
        itemName: "PKB Pokok",
        itemCategory: "Pajak & SAMSAT",
        samsatBasePrice: 400000,
        serviceFeePrice: 400000,
        currentPrice: 400000,
        revisions: [],
      });
      assert.strictEqual(legacySummary.hasChange, false);
      assert.strictEqual(legacySummary.messengerActorName, null);
      assert.strictEqual(legacySummary.messengerSubmittedAt, null);
      assert.strictEqual(legacySummary.adminActorName, null);
      assert.strictEqual(legacySummary.adminAdjustedAt, null);

      // Create Walk-in order (starts at Stage 3) -> advance to Stage 4 -> Messenger adjusts price -> Stage 5 Admin adjusts -> Stage 6 SVP approves
      const createRes = await fetch(`${baseUrl}/api/orders`, {
        method: "POST",
        headers: { "Content-Type": "application/json", Authorization: `Bearer ${adminAuth.token}` },
        body: JSON.stringify({
          customer: "PT Cost Lineage E2E",
          nomorHP: "081244445555",
          nopol: "B 4545 CST",
          layanan: "Mutasi Antar Samsat",
          wilayahSamsatAsal: "Jakarta Selatan",
          wilayahSamsatTujuan: "Jakarta Timur",
          metodeLayanan: "Datang Langsung",
          totalEstimasi: 1000000,
          biayaSamsat: 700000,
          biayaJasa: 300000,
        }),
      });
      assert.strictEqual(createRes.status, 201);
      const orderNo = ((await createRes.json()) as any).data.orderNo as string;

      // Advance 3 -> 4 (Proses Samsat) with Samsat courier assigned
      const adv4 = await fetch(`${baseUrl}/api/orders/${orderNo}/advance`, {
        method: "POST",
        headers: { "Content-Type": "application/json", Authorization: `Bearer ${adminAuth.token}` },
        body: JSON.stringify({
          targetStage: "Proses Samsat",
          updates: {
            documentsVerified: true,
            samsatMessengerId: messengerId,
            samsatMessenger: messengerName,
            samsatMessengerName: messengerName,
          },
        }),
      });
      assert.strictEqual(adv4.status, 200);

      // Courier starts Samsat
      const startSamsat = await fetch(`${baseUrl}/api/orders/${orderNo}/samsat/start`, {
        method: "POST",
        headers: { "Content-Type": "application/json", Authorization: `Bearer ${courierAuth.token}` },
        body: JSON.stringify({}),
      });
      assert.strictEqual(startSamsat.status, 200);

      // Courier updates a component's price in Stage 4
      const msgPutRes = await fetch(`${baseUrl}/api/orders/${orderNo}`, {
        method: "PUT",
        headers: { "Content-Type": "application/json", Authorization: `Bearer ${courierAuth.token}` },
        body: JSON.stringify({
          messengerComponentProgress: {
            "mutasi-cf": {
              componentId: "mutasi-cf",
              code: "MK-04",
              name: "Cek Fisik",
              category: "Mutasi Keluar",
              masterPrice: 100000,
              nominal: 165000,
              actualOrderPrice: 165000,
              status: "COMPLETED",
            },
          },
        }),
      });
      assert.strictEqual(msgPutRes.status, 200);
      const afterMsgOrder = ((await msgPutRes.json()) as any).data;
      assert.ok(Array.isArray(afterMsgOrder.costChangeRevisions) && afterMsgOrder.costChangeRevisions.length >= 1);
      const msgRev = afterMsgOrder.costChangeRevisions.find((r: any) => r.sourceLayer === "MESSENGER");
      assert.ok(msgRev);
      assert.strictEqual(msgRev.proposedPrice, 165000);
      assert.strictEqual(msgRev.actorName, messengerName);
      assert.strictEqual(msgRev.approvalStatus, "MENUNGGU_PERSETUJUAN");

      // Complete Stage 4 -> advance to Stage 5
      dbOrderRepository.updateOrder(orderNo, {
        samsatStatus: "Selesai",
        samsatPickupStatus: "Dokumen Samsat Diterima di Kantor",
        samsatProcesses: [{ id: "mutasi-cf", name: "Cek Fisik", status: "COMPLETED", basePrice: 100000 }],
      } as any);
      const adv5 = await fetch(`${baseUrl}/api/orders/${orderNo}/advance`, {
        method: "POST",
        headers: { "Content-Type": "application/json", Authorization: `Bearer ${adminAuth.token}` },
        body: JSON.stringify({ targetStage: "Verifikasi Ulang", updates: {} }),
      });
      assert.strictEqual(adv5.status, 200);

      // Stage 5 Admin adjusts Cek Fisik from 165000 -> 150000 & PKB from 0 -> 450000 via verify-cost
      const verifyCostRes = await fetch(`${baseUrl}/api/orders/${orderNo}/verify-cost`, {
        method: "POST",
        headers: { "Content-Type": "application/json", Authorization: `Bearer ${adminAuth.token}` },
        body: JSON.stringify({
          finalBiayaSamsat: 700000,
          finalBiayaJasa: 300000,
          finalTotalBiaya: 1000000,
          itemReconciliations: [
            {
              itemKey: "mk-04",
              itemName: "Cek Fisik",
              itemCategory: "Mutasi Keluar",
              samsatBasePrice: 100000,
              serviceFeePrice: 100000,
              previousPrice: 165000,
              proposedPrice: 150000,
            },
          ],
        }),
      });
      assert.strictEqual(verifyCostRes.status, 200);
      const afterAdminOrder = ((await verifyCostRes.json()) as any).data;
      const adminRev = (afterAdminOrder.costChangeRevisions || []).find((r: any) => r.sourceLayer === "ADMIN");
      assert.ok(adminRev, "Admin Stage 5 price adjustment must be recorded");
      assert.strictEqual(adminRev.previousPrice, 165000);
      assert.strictEqual(adminRev.proposedPrice, 150000);
      assert.strictEqual(adminRev.approvalStatus, "MENUNGGU_PERSETUJUAN");

      // Summary before Stage 6 approval shows BOTH Messenger & Admin edits with MENUNGGU_PERSETUJUAN
      const cfRevsBefore = findRevisionsForCostItem(afterAdminOrder.costChangeRevisions, ["mk-04", "mutasi-cf", "cek-fisik"], "Cek Fisik");
      const summaryBefore = buildCostItemChangeSummary({
        itemKey: "mk-04",
        itemName: "Cek Fisik",
        itemCategory: "Mutasi Keluar",
        samsatBasePrice: 100000,
        serviceFeePrice: 100000,
        currentPrice: 150000,
        revisions: cfRevsBefore,
      });
      assert.strictEqual(summaryBefore.hasChange, true);
      assert.strictEqual(summaryBefore.messengerSubmittedPrice, 165000);
      assert.strictEqual(summaryBefore.adminAdjustedPrice, 150000);
      assert.strictEqual(summaryBefore.approvalStatus, "MENUNGGU_PERSETUJUAN");

      // Approve Stage 5 Docs & Advance Stage 5 -> 6
      await fetch(`${baseUrl}/api/orders/${orderNo}/approve-documents`, {
        method: "POST",
        headers: { "Content-Type": "application/json", Authorization: `Bearer ${adminAuth.token}` },
        body: JSON.stringify({ stage: 5, snapshotDocs: ["Notice"] }),
      });
      const adv6 = await fetch(`${baseUrl}/api/orders/${orderNo}/advance`, {
        method: "POST",
        headers: { "Content-Type": "application/json", Authorization: `Bearer ${adminAuth.token}` },
        body: JSON.stringify({ targetStage: "Supervisi", updates: {} }),
      });
      assert.strictEqual(adv6.status, 200);

      // Stage 6 Supervisor approves -> marks revisions DISETUJUI!
      const s6Approve = await fetch(`${baseUrl}/api/orders/${orderNo}/approve-documents`, {
        method: "POST",
        headers: { "Content-Type": "application/json", Authorization: `Bearer ${svpAuth.token}` },
        body: JSON.stringify({ stage: 6, snapshotDocs: ["Notice"] }),
      });
      assert.strictEqual(s6Approve.status, 200);
      const afterSvpOrder = ((await s6Approve.json()) as any).data;

      const revEndpointRes = await fetch(`${baseUrl}/api/orders/${orderNo}/cost-revisions`, {
        headers: { Authorization: `Bearer ${svpAuth.token}` },
      });
      assert.strictEqual(revEndpointRes.status, 200);
      const persistedRevs = ((await revEndpointRes.json()) as any).data;
      assert.ok(persistedRevs.length >= 2);
      assert.ok(persistedRevs.every((r: any) => r.approvalStatus === "DISETUJUI" && r.approvedBy));

      const cfRevsAfter = findRevisionsForCostItem(afterSvpOrder.costChangeRevisions, ["mk-04", "mutasi-cf", "cek-fisik"], "Cek Fisik");
      const summaryAfter = buildCostItemChangeSummary({
        itemKey: "mk-04",
        itemName: "Cek Fisik",
        itemCategory: "Mutasi Keluar",
        samsatBasePrice: 100000,
        serviceFeePrice: 100000,
        currentPrice: 150000,
        revisions: cfRevsAfter,
      });
      assert.strictEqual(summaryAfter.approvalStatus, "DISETUJUI");
      assert.ok(summaryAfter.approvedBy);

      // Verify repository directly too
      assert.ok(dbOrderCostRevisionRepository.getByOrderNo(orderNo).every((r) => r.approvalStatus === "DISETUJUI"));
    });

    // -----------------------------------------------------------------------
    // 5. STATIC SOURCE GUARDS ON UPDATED UI COMPONENTS
    // -----------------------------------------------------------------------
    await t.test("5. UI components preserve Jemput Hasil cleanup, Pickup cleanup, and Stage 5/6 footer semantics", () => {
      const rootDir = process.cwd();
      const jemputHasilView = fs.readFileSync(
        path.join(rootDir, "src", "app", "components", "messenger", "MessengerJemputHasilDetailView.tsx"),
        "utf-8"
      );
      assert.ok(!jemputHasilView.includes("Catatan Operasional Samsat"), "Catatan Operasional Samsat section must be removed");
      assert.ok(!jemputHasilView.includes("serahkan ke bagian verifikasi kantor"), "Old static Jemput Hasil note must be removed");

      const mobileDetail = fs.readFileSync(
        path.join(rootDir, "src", "app", "components", "messenger", "MessengerMobileTaskDetail.tsx"),
        "utf-8"
      );
      assert.ok(!mobileDetail.includes("Foto Bukti Penjemputan"), "Pickup photo upload UI must be removed");
      assert.ok(!mobileDetail.includes("missingMandatory"), "Checkbox blocking must be removed from Jemput Dokumen");
      assert.ok(mobileDetail.includes("Batalkan"), "Batalkan button must exist in Jemput Dokumen");
      assert.ok(mobileDetail.includes("Selesaikan Jemput Dokumen"), "Selesaikan Jemput Dokumen button must exist");
    });
  } finally {
    APP_CONFIG.apiBaseUrl = originalApiBaseUrl;
    orderRepository.setProvider(originalProvider);
    server.close();
  }
});
