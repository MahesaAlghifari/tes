/**
 * Regression & Integration Tests:
 * 1. Stage 5 Mandatory Verification Gate (cost reconciliation + document approval separation)
 * 2. Stage 6 Supervision Separation (Simpan Dokumen vs Setujui Dokumen Supervisor Stage 6)
 * 3. Messenger Delivery Simplified Flow (no handover proof form / admin instructions; bottom action bar)
 * 4. Stage 7 Order Tracking Cleanup (no Bukti Serah Terima column / Lihat Bukti; simplified Stage 7 -> 8 completion)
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
import { CANONICAL_PERMISSIONS } from "../server/src/config/defaultPermissions";
import { orderService } from "../server/src/services/orderService";
import { APP_CONFIG } from "../src/app/config/appConfig";
import { orderRepository } from "../src/data/repositories/orderRepository";
import { ApiOrderProvider } from "../src/data/api/apiOrderProvider";
import { completeDeliveryTaskAction } from "../src/app/data/messengerTaskAdapter";
import { orderStore } from "../src/app/data/orderStore";
import { OperationalOrder } from "../src/domain/order/types";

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
    server.listen(0, () => {
      const addr = server.address();
      const port = typeof addr === "object" && addr ? addr.port : 0;
      resolve({ server, baseUrl: `http://localhost:${port}` });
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

test("Stage 5/6 Verification & Save Separation + Messenger Simplified Delivery + Stage 7 Cleanup", async (t) => {
  const { server, baseUrl } = await startTestServer();
  const originalApiBaseUrl = APP_CONFIG.apiBaseUrl;
  const originalProvider = orderRepository.getProvider();
  APP_CONFIG.apiBaseUrl = `${baseUrl}/api`;
  orderRepository.setProvider(new ApiOrderProvider(`${baseUrl}/api`));

  try {
    dbPermissionRepository.saveRole("admin", JSON.parse(JSON.stringify(CANONICAL_PERMISSIONS.admin)));
    const adminAuth = await loginUser(baseUrl, "admin@birojasa.com", "admin123");
    const svpAuth = await loginUser(baseUrl, "svp@birojasa.com", "admin123");
    const courierAuth = await loginUser(baseUrl, "budi.messenger@birojasa.com", "messenger123");

    const empRow = db
      .prepare("SELECT id, nama_lengkap FROM employees WHERE status_karyawan != 'NONAKTIF' AND UPPER(jabatan) = 'MESSENGER' LIMIT 1")
      .get() as { id: string; nama_lengkap: string } | undefined;
    const messengerId = courierAuth.user?.employeeId || empRow?.id || "EMP-0004";
    const messengerName = courierAuth.user?.nama || empRow?.nama_lengkap || "Budi Santoso";

    // Create a complete order at Stage 1
    const createRes = await fetch(`${baseUrl}/api/orders`, {
      method: "POST",
      headers: { "Content-Type": "application/json", Authorization: `Bearer ${adminAuth.token}` },
      body: JSON.stringify({
        customer: "PT Verifikasi Murni",
        nomorHP: "081277778888",
        nopol: "B 5678 VRF",
        layanan: "Perpanjangan 1 Tahun",
        wilayahSamsatAsal: "Jakarta Selatan",
        totalEstimasi: 600000,
        biayaSamsat: 450000,
        biayaJasa: 150000,
        metodeLayanan: "Datang Langsung",
        payment: {
          tipePembayaran: "Bayar di Akhir",
          statusPembayaran: "Belum Bayar",
          totalBiaya: 600000,
          dibayar: 0,
          kurang: 600000,
        },
      }),
    });
    assert.strictEqual(createRes.status, 201);
    const createdOrder = ((await createRes.json()) as any).data;
    const orderNo = createdOrder.orderNo;

    // Move order cleanly through Stage 3 -> Stage 4 -> Stage 5
    // Notice Datang Langsung starts at Stage 3; simulate Stage 1 isVerified + Stage 3 documentsVerified = true!
    dbOrderRepository.updateOrder(orderNo, {
      isVerified: true,
      documentsVerified: true,
      samsatStatus: "Selesai",
      samsatPickupStatus: "Dokumen Samsat Diterima di Kantor",
      samsatProcesses: [{ id: "comp-1", name: "Cetak Notice", status: "COMPLETED", isCompleted: true }],
    } as any);

    const step4Res = await fetch(`${baseUrl}/api/orders/${orderNo}/advance`, {
      method: "POST",
      headers: { "Content-Type": "application/json", Authorization: `Bearer ${adminAuth.token}` },
      body: JSON.stringify({ targetStage: "Proses Samsat", updates: { documentsVerified: true } }),
    });
    assert.strictEqual(step4Res.status, 200);

    const step5Res = await fetch(`${baseUrl}/api/orders/${orderNo}/advance`, {
      method: "POST",
      headers: { "Content-Type": "application/json", Authorization: `Bearer ${adminAuth.token}` },
      body: JSON.stringify({ targetStage: "Verifikasi Ulang", updates: {} }),
    });
    assert.strictEqual(step5Res.status, 200);
    const stage5Order = ((await step5Res.json()) as any).data;

    await t.test("1. Stage 5 blocks direct /advance bypass when Stage 5 verification has not been performed (even if Stage 1 isVerified & Stage 3 documentsVerified are true)", async () => {
      assert.strictEqual(Boolean(stage5Order.stage5CostVerified), false);
      assert.strictEqual(Boolean(stage5Order.documentApproval?.stage5Verified), false);

      // Direct advance attempt with {} must fail 400 (Stage 3 documentsVerified must NOT bypass Stage 5!)
      const emptyAdvanceRes = await fetch(`${baseUrl}/api/orders/${orderNo}/advance`, {
        method: "POST",
        headers: { "Content-Type": "application/json", Authorization: `Bearer ${adminAuth.token}` },
        body: JSON.stringify({ targetStage: "Supervisi", updates: {} }),
      });
      assert.strictEqual(emptyAdvanceRes.status, 400);
      const emptyAdvanceErr = (await emptyAdvanceRes.json()) as any;
      assert.strictEqual(emptyAdvanceErr.error?.code, "DOCUMENTS_NOT_VERIFIED");

      // Direct advance attempt passing documentsVerified: true must ALSO fail 400
      const docsFlagAdvanceRes = await fetch(`${baseUrl}/api/orders/${orderNo}/advance`, {
        method: "POST",
        headers: { "Content-Type": "application/json", Authorization: `Bearer ${adminAuth.token}` },
        body: JSON.stringify({ targetStage: "Supervisi", updates: { documentsVerified: true } }),
      });
      assert.strictEqual(docsFlagAdvanceRes.status, 400);

      // Direct advance attempt passing forged documentApproval.stage5Verified must fail 403 PROTECTED_FIELD_VIOLATION
      const forgedStage5DocAdvRes = await fetch(`${baseUrl}/api/orders/${orderNo}/advance`, {
        method: "POST",
        headers: { "Content-Type": "application/json", Authorization: `Bearer ${adminAuth.token}` },
        body: JSON.stringify({
          targetStage: "Supervisi",
          updates: { documentApproval: { stage5Verified: true } },
        }),
      });
      assert.strictEqual(forgedStage5DocAdvRes.status, 403);
      assert.strictEqual(((await forgedStage5DocAdvRes.json()) as any).error?.code, "PROTECTED_FIELD_VIOLATION");

      // Client tampering with protected stage5CostVerified must fail 403
      const spoofCostRes = await fetch(`${baseUrl}/api/orders/${orderNo}`, {
        method: "PUT",
        headers: { "Content-Type": "application/json", Authorization: `Bearer ${adminAuth.token}` },
        body: JSON.stringify({ stage5CostVerified: true }),
      });
      assert.strictEqual(spoofCostRes.status, 403);
      const spoofErr = (await spoofCostRes.json()) as any;
      assert.strictEqual(spoofErr.error?.code, "PROTECTED_FIELD_VIOLATION");
    });

    await t.test("2. Stage 5 Save Documents ONLY persists documents without approving or advancing stage", async () => {
      const saveDocsRes = await fetch(`${baseUrl}/api/orders/${orderNo}`, {
        method: "PUT",
        headers: { "Content-Type": "application/json", Authorization: `Bearer ${adminAuth.token}` },
        body: JSON.stringify({
          rekapDocuments: [
            {
              id: "doc-s5-1",
              orderId: orderNo,
              phase: "AFTER",
              documentType: "STNK",
              label: "Notice Pajak Baru",
              fileType: "PDF",
              fileUrl: "/uploads/notice-baru.pdf",
              uploadedAt: new Date().toISOString(),
              uploadedBy: "Admin Loket",
            },
          ],
          documentsSavedAt: new Date().toISOString(),
          documentsSavedBy: "Admin Loket",
        }),
      });
      assert.strictEqual(saveDocsRes.status, 200);
      const savedOrder = ((await saveDocsRes.json()) as any).data;
      assert.strictEqual(savedOrder.currentStep, 5);
      assert.strictEqual(savedOrder.currentStageName, "Verifikasi Ulang");
      assert.strictEqual(Boolean(savedOrder.documentApproval?.stage5Verified), false, "Saving docs must NEVER auto-approve Stage 5");
      assert.strictEqual(Boolean(savedOrder.stage5CostVerified), false, "Saving docs must NEVER verify costs");
      assert.ok(savedOrder.documentsSavedAt);
      assert.strictEqual(savedOrder.rekapDocuments?.length, 1);

      // Still blocked from advancing to Stage 6
      const advanceAfterSaveOnly = await fetch(`${baseUrl}/api/orders/${orderNo}/advance`, {
        method: "POST",
        headers: { "Content-Type": "application/json", Authorization: `Bearer ${adminAuth.token}` },
        body: JSON.stringify({ targetStage: "Supervisi", updates: {} }),
      });
      assert.strictEqual(advanceAfterSaveOnly.status, 400);
    });

    await t.test("3. Stage 5 Reconciliation ONLY (/verify-cost) does not approve docs or advance; Approval ONLY (/approve-documents stage 5) still requires cost verification before advancing", async () => {
      // Save cost reconciliation ONLY
      const verifyCostRes = await fetch(`${baseUrl}/api/orders/${orderNo}/verify-cost`, {
        method: "POST",
        headers: { "Content-Type": "application/json", Authorization: `Bearer ${adminAuth.token}` },
        body: JSON.stringify({
          finalBiayaSamsat: 470000,
          finalBiayaJasa: 150000,
          finalTotalBiaya: 620000,
        }),
      });
      assert.strictEqual(verifyCostRes.status, 200);
      const costVerifiedOrder = ((await verifyCostRes.json()) as any).data;
      assert.strictEqual(costVerifiedOrder.currentStep, 5);
      assert.strictEqual(costVerifiedOrder.stage5CostVerified, true);
      assert.strictEqual(costVerifiedOrder.costCompletenessStatus, "VERIFIED");
      assert.strictEqual(Boolean(costVerifiedOrder.documentApproval?.stage5Verified), false, "verify-cost must NOT auto-approve documents");

      // Advance before document approval still fails 400 DOCUMENTS_NOT_VERIFIED
      const advNoDocApprove = await fetch(`${baseUrl}/api/orders/${orderNo}/advance`, {
        method: "POST",
        headers: { "Content-Type": "application/json", Authorization: `Bearer ${adminAuth.token}` },
        body: JSON.stringify({ targetStage: "Supervisi", updates: {} }),
      });
      assert.strictEqual(advNoDocApprove.status, 400);
      const advErr = (await advNoDocApprove.json()) as any;
      assert.strictEqual(advErr.error?.code, "DOCUMENTS_NOT_VERIFIED");

      // Separate order test: approving docs Stage 5 WITHOUT verify-cost must ALSO stay blocked from advancing with {}!
      const noCostOrderNo = `${orderNo}-NOCOST`;
      dbOrderRepository.saveOrder({
        ...costVerifiedOrder,
        orderNo: noCostOrderNo,
        stage5CostVerified: false,
        costCompletenessStatus: "COMPLETE",
        costVerifiedAt: undefined,
        costVerifiedBy: undefined,
        documentApproval: { stage5Verified: false, stage6Approved: false },
      } as any);
      const approveDocsOnlyRes = await fetch(`${baseUrl}/api/orders/${noCostOrderNo}/approve-documents`, {
        method: "POST",
        headers: { "Content-Type": "application/json", Authorization: `Bearer ${adminAuth.token}` },
        body: JSON.stringify({ stage: 5, snapshotDocs: ["Notice"] }),
      });
      assert.strictEqual(approveDocsOnlyRes.status, 200);
      const advNoCostRes = await fetch(`${baseUrl}/api/orders/${noCostOrderNo}/advance`, {
        method: "POST",
        headers: { "Content-Type": "application/json", Authorization: `Bearer ${adminAuth.token}` },
        body: JSON.stringify({ targetStage: "Supervisi", updates: {} }),
      });
      assert.strictEqual(advNoCostRes.status, 400);
      const advNoCostErr = (await advNoCostRes.json()) as any;
      assert.strictEqual(advNoCostErr.error?.code, "COST_NOT_VERIFIED");

      // Negative checks (BUG-03 hardening): forged documentApproval / cost fields in /advance MUST be rejected 403 PROTECTED_FIELD_VIOLATION
      const advForgedDocApproval = await fetch(`${baseUrl}/api/orders/${noCostOrderNo}/advance`, {
        method: "POST",
        headers: { "Content-Type": "application/json", Authorization: `Bearer ${adminAuth.token}` },
        body: JSON.stringify({
          targetStage: "Supervisi",
          updates: { documentApproval: { stage5Verified: true } },
        }),
      });
      assert.strictEqual(advForgedDocApproval.status, 403);
      assert.strictEqual(((await advForgedDocApproval.json()) as any).error?.code, "PROTECTED_FIELD_VIOLATION");

      const advForgedStage5Cost = await fetch(`${baseUrl}/api/orders/${noCostOrderNo}/advance`, {
        method: "POST",
        headers: { "Content-Type": "application/json", Authorization: `Bearer ${adminAuth.token}` },
        body: JSON.stringify({
          targetStage: "Supervisi",
          updates: { stage5CostVerified: true },
        }),
      });
      assert.strictEqual(advForgedStage5Cost.status, 403);
      assert.strictEqual(((await advForgedStage5Cost.json()) as any).error?.code, "PROTECTED_FIELD_VIOLATION");

      const advForgedFinalCost = await fetch(`${baseUrl}/api/orders/${noCostOrderNo}/advance`, {
        method: "POST",
        headers: { "Content-Type": "application/json", Authorization: `Bearer ${adminAuth.token}` },
        body: JSON.stringify({
          targetStage: "Supervisi",
          updates: { finalCost: 500000, biayaSamsat: 350000 },
        }),
      });
      assert.strictEqual(advForgedFinalCost.status, 403);
      assert.strictEqual(((await advForgedFinalCost.json()) as any).error?.code, "PROTECTED_FIELD_VIOLATION");

      // Service-level defense-in-depth: direct advanceOrder with documentApproval/finalCost/biayaSamsat still fails COST_NOT_VERIFIED
      assert.throws(
        () => {
          orderService.advanceOrder(
            noCostOrderNo,
            "Supervisi",
            {
              documentApproval: { stage5Verified: true },
              finalCost: 500000,
              biayaSamsat: 350000,
              isCostVerified: true,
            } as any,
            adminAuth.user
          );
        },
        (err: any) => err?.statusCode === 400 && err?.code === "COST_NOT_VERIFIED"
      );
      assert.strictEqual(dbOrderRepository.getByOrderNo(noCostOrderNo)?.currentStep, 5);

      // Now explicitly approve Stage 5 docs on the cost-verified main order -> stays in Stage 5 until Lanjut Proses!
      const approve5Res = await fetch(`${baseUrl}/api/orders/${orderNo}/approve-documents`, {
        method: "POST",
        headers: { "Content-Type": "application/json", Authorization: `Bearer ${adminAuth.token}` },
        body: JSON.stringify({ stage: 5, snapshotDocs: ["Notice Pajak Baru"] }),
      });
      assert.strictEqual(approve5Res.status, 200);
      const afterApprove5 = ((await approve5Res.json()) as any).data;
      assert.strictEqual(afterApprove5.currentStep, 5, "Explicit doc approval must stay at Stage 5 until advance");
      assert.strictEqual(afterApprove5.documentApproval?.stage5Verified, true);

      // Now advancing Stage 5 -> 6 succeeds with {}
      const adv5to6Res = await fetch(`${baseUrl}/api/orders/${orderNo}/advance`, {
        method: "POST",
        headers: { "Content-Type": "application/json", Authorization: `Bearer ${adminAuth.token}` },
        body: JSON.stringify({ targetStage: "Supervisi", updates: {} }),
      });
      assert.strictEqual(adv5to6Res.status, 200);
      const stage6Order = ((await adv5to6Res.json()) as any).data;
      assert.strictEqual(stage6Order.currentStep, 6);
      assert.strictEqual(stage6Order.currentStageName, "Supervisi");
    });

    await t.test("4. Stage 6 separates Simpan Dokumen (PUT) from SVP approval (/approve-documents stage 6) & preserves RBAC", async () => {
      // Saving docs in Stage 6 persists metadata without approving Stage 6 or advancing
      const stage6SaveRes = await fetch(`${baseUrl}/api/orders/${orderNo}`, {
        method: "PUT",
        headers: { "Content-Type": "application/json", Authorization: `Bearer ${svpAuth.token}` },
        body: JSON.stringify({
          documentsSavedAt: new Date().toISOString(),
          documentsSavedBy: "Supervisor SPV",
          updatedDocuments: ["Notice Pajak Baru", "STNK Baru"],
        }),
      });
      assert.strictEqual(stage6SaveRes.status, 200);
      const afterS6Save = ((await stage6SaveRes.json()) as any).data;
      assert.strictEqual(afterS6Save.currentStep, 6);
      assert.strictEqual(Boolean(afterS6Save.documentApproval?.stage6Approved), false, "Simpan Dokumen must keep Stage 6 pending approval");
      assert.strictEqual(Boolean(afterS6Save.approvedBySpv), false);
      assert.strictEqual(afterS6Save.documentApproval?.stage5Verified, true, "Stage 5 approval metadata must stay visible");

      // Advance before SVP approval must fail 400 DOCUMENTS_NOT_APPROVED
      const advBeforeS6Approve = await fetch(`${baseUrl}/api/orders/${orderNo}/advance`, {
        method: "POST",
        headers: { "Content-Type": "application/json", Authorization: `Bearer ${svpAuth.token}` },
        body: JSON.stringify({ targetStage: "Pengantaran", updates: {} }),
      });
      assert.strictEqual(advBeforeS6Approve.status, 400);
      assert.strictEqual(((await advBeforeS6Approve.json()) as any).error?.code, "DOCUMENTS_NOT_APPROVED");

      // Non-SVP (admin) cannot approve Stage 6 -> 403
      const adminApprove6Res = await fetch(`${baseUrl}/api/orders/${orderNo}/approve-documents`, {
        method: "POST",
        headers: { "Content-Type": "application/json", Authorization: `Bearer ${adminAuth.token}` },
        body: JSON.stringify({ stage: 6 }),
      });
      assert.strictEqual(adminApprove6Res.status, 403);

      // SVP explicit approval via /approve-documents stage 6 succeeds and stays on Stage 6 until Lanjut Proses
      const svpApprove6Res = await fetch(`${baseUrl}/api/orders/${orderNo}/approve-documents`, {
        method: "POST",
        headers: { "Content-Type": "application/json", Authorization: `Bearer ${svpAuth.token}` },
        body: JSON.stringify({ stage: 6, snapshotDocs: ["Notice Pajak Baru", "STNK Baru"] }),
      });
      assert.strictEqual(svpApprove6Res.status, 200);
      const afterS6Approve = ((await svpApprove6Res.json()) as any).data;
      assert.strictEqual(afterS6Approve.currentStep, 6);
      assert.strictEqual(afterS6Approve.documentApproval?.stage6Approved, true);

      // SVP advances Stage 6 -> Stage 7 & schedules messenger delivery
      const adv6to7Res = await fetch(`${baseUrl}/api/orders/${orderNo}/advance`, {
        method: "POST",
        headers: { "Content-Type": "application/json", Authorization: `Bearer ${svpAuth.token}` },
        body: JSON.stringify({
          targetStage: "Pengantaran",
          updates: {
            messengerPengantar: messengerName,
            deliveryMessengerId: messengerId,
            tanggalPengantaran: "2026-11-20",
            isDeliveryScheduled: true,
          },
        }),
      });
      assert.strictEqual(adv6to7Res.status, 200);
      const stage7Order = ((await adv6to7Res.json()) as any).data;
      assert.strictEqual(stage7Order.currentStep, 7);
    });

    await t.test("5. Messenger completes delivery cleanly WITHOUT proof upload or recipient form & Stage 7 -> 8 succeeds; legacy proof stays preserved", async () => {
      // Courier accepts & starts delivery
      const accRes = await fetch(`${baseUrl}/api/orders/${orderNo}/tasks/${encodeURIComponent("Pengantaran Dokumen")}/accept`, {
        method: "POST",
        headers: { "Content-Type": "application/json", Authorization: `Bearer ${courierAuth.token}` },
        body: JSON.stringify({}),
      });
      assert.strictEqual(accRes.status, 200);

      const startRes = await fetch(`${baseUrl}/api/orders/${orderNo}/delivery/start`, {
        method: "POST",
        headers: { "Content-Type": "application/json", Authorization: `Bearer ${courierAuth.token}` },
        body: JSON.stringify({}),
      });
      assert.strictEqual(startRes.status, 200);

      // Courier notes still blocked with 400 MESSENGER_NOTES_NOT_ALLOWED
      const notesBlockedRes = await fetch(`${baseUrl}/api/orders/${orderNo}/delivery/complete`, {
        method: "POST",
        headers: { "Content-Type": "application/json", Authorization: `Bearer ${courierAuth.token}` },
        body: JSON.stringify({ notes: "Titip satpam" }),
      });
      assert.strictEqual(notesBlockedRes.status, 400);

      // Courier completes delivery with empty payload {} (no recipient form, no photo upload)
      const completeRes = await fetch(`${baseUrl}/api/orders/${orderNo}/delivery/complete`, {
        method: "POST",
        headers: { "Content-Type": "application/json", Authorization: `Bearer ${courierAuth.token}` },
        body: JSON.stringify({}),
      });
      assert.strictEqual(completeRes.status, 200);
      const deliveredOrder = ((await completeRes.json()) as any).data;
      assert.strictEqual(deliveredOrder.deliveryStatus, "Dokumen Diserahkan");
      assert.strictEqual(deliveredOrder.isReceived, true);

      // Stage 7 -> Stage 8 advances cleanly without proof-of-handover upload
      const adv7to8Res = await fetch(`${baseUrl}/api/orders/${orderNo}/advance`, {
        method: "POST",
        headers: { "Content-Type": "application/json", Authorization: `Bearer ${adminAuth.token}` },
        body: JSON.stringify({ targetStage: "Dokumen Telah Diterima", updates: {} }),
      });
      assert.strictEqual(adv7to8Res.status, 200);
      const stage8Order = ((await adv7to8Res.json()) as any).data;
      assert.strictEqual(stage8Order.currentStep, 8);

      // Re-create a Stage 7 IN_PROGRESS delivery order via admin + real lifecycle transitions
      mockStorage.setItem("auth_token", adminAuth.token);
      mockStorage.setItem("auth_user", JSON.stringify(adminAuth.user));
      const localCreated = await orderStore.addOrderAsync({
        customer: "Kurir Simplified Adapter",
        namaPemilik: "Kurir Simplified Adapter",
        nomorHP: "081234560000",
        nopol: "B 9999 SMP",
        layanan: "Perpanjangan 1 Tahun",
        wilayahSamsatAsal: "Jakarta Selatan",
        totalEstimasi: 450000,
        biayaSamsat: 300000,
        biayaJasa: 150000,
        metodeLayanan: "Datang Langsung",
        payment: {
          tipePembayaran: "Bayar di Akhir",
          statusPembayaran: "Belum Bayar",
          totalBiaya: 450000,
          dibayar: 0,
          kurang: 450000,
        },
      } as OperationalOrder);
      const localOrderNo = localCreated.orderNo;
      orderService.advanceOrder(localOrderNo, "Proses Samsat", {
        documentsVerified: true,
        samsatProcesses: [{ id: "comp-l-1", name: "Cetak Notice", status: "COMPLETED", isCompleted: true }],
      } as any, adminAuth.user);
      dbOrderRepository.updateOrder(localOrderNo, {
        samsatStatus: "Selesai",
        samsatPickupStatus: "Dokumen Samsat Diterima di Kantor",
      } as any);
      orderService.advanceOrder(localOrderNo, "Verifikasi Ulang", {}, adminAuth.user);
      orderService.verifyOrderCost(localOrderNo, { finalBiayaSamsat: 300000, finalBiayaJasa: 150000, finalTotalBiaya: 450000 }, adminAuth.user);
      orderService.approveOrderDocuments(localOrderNo, 5, adminAuth.user, ["Notice"]);
      orderService.advanceOrder(localOrderNo, "Supervisi", {}, adminAuth.user);
      orderService.approveOrderDocuments(localOrderNo, 6, svpAuth.user, ["Notice"]);
      const localStage7 = orderService.advanceOrder(localOrderNo, "Pengantaran", {
        messengerPengantar: messengerName,
        deliveryMessengerId: messengerId,
        tanggalPengantaran: "2026-11-20",
        isDeliveryScheduled: true,
      }, svpAuth.user);
      orderService.acceptMessengerTask(localOrderNo, "Pengantaran Dokumen", { ...courierAuth.user, employeeId: messengerId });
      const startedLocal = orderService.startDeliveryTask(localOrderNo, { ...courierAuth.user, employeeId: messengerId });
      const provider = orderRepository.getProvider() as ApiOrderProvider;
      provider.applyServerOrderSnapshot(localOrderNo, { ...localStage7, ...startedLocal });

      mockStorage.setItem("auth_token", courierAuth.token);
      mockStorage.setItem("auth_user", JSON.stringify(courierAuth.user));

      const adapterRes = await completeDeliveryTaskAction(localOrderNo, {}, {
        userId: courierAuth.user?.userId || "usr-courier",
        userName: messengerName,
        role: "messenger",
        employeeId: messengerId,
      });
      assert.strictEqual(adapterRes.success, true, `Adapter error: ${adapterRes.error}`);
      const refreshedLocal = dbOrderRepository.getByOrderNo(localOrderNo);
      assert.strictEqual(refreshedLocal?.deliveryStatus, "Dokumen Diserahkan");
      assert.strictEqual(refreshedLocal?.isReceived, true);

      // Legacy historical handover proof remains intact in DB
      const legacyOrderNo = `ORD-LEGACY-${Date.now()}`;
      dbOrderRepository.saveOrder({
        ...stage8Order,
        orderNo: legacyOrderNo,
        deliveryProof: "/uploads/legacy-handover.jpg",
        deliveryHandover: {
          recipientName: "Pemilik Lama",
          relationship: "Pemilik Langsung",
          photoProofUrl: "/uploads/legacy-handover.jpg",
          completedAt: "2026-10-01T10:00:00.000Z",
        },
      } as any);
      const fetchedLegacy = dbOrderRepository.getByOrderNo(legacyOrderNo);
      assert.strictEqual(fetchedLegacy?.deliveryHandover?.photoProofUrl, "/uploads/legacy-handover.jpg");
    });

    await t.test("6. Frontend UI structural invariants: Stage 5/6 save vs approve separation, Messenger fixed bottom button, Stage 7 table cleanup", () => {
      const orderTrackingSrc = fs.readFileSync(path.resolve(process.cwd(), "src/app/components/OrderTracking.tsx"), "utf8");
      const messengerDetailSrc = fs.readFileSync(
        path.resolve(process.cwd(), "src/app/components/messenger/MessengerMobileTaskDetail.tsx"),
        "utf8"
      );
      const orderHistorySrc = fs.readFileSync(path.resolve(process.cwd(), "src/app/components/OrderHistory.tsx"), "utf8");

      // Stage 5: does not accept Stage 3 documentsVerified or Stage 1 isVerified as Stage 5 verification
      assert.ok(orderTrackingSrc.includes("hasStage5CostVerification(order)"));
      assert.equal(orderTrackingSrc.includes("Boolean(order.documentApproval?.stage5Verified || order.documentsVerified)"), false);
      assert.ok(orderTrackingSrc.includes("handleSaveStage56DocumentsOnly(5)"));

      // Stage 6: primary footer button is Simpan Dokumen via handleSaveStage56DocumentsOnly(6), NOT handleApproveStage6Documents
      assert.ok(orderTrackingSrc.includes("handleSaveStage56DocumentsOnly(6)"));
      assert.ok(orderTrackingSrc.includes("Setujui Dokumen (Supervisor Stage 6)"));
      assert.equal(orderTrackingSrc.includes('onClick={handleApproveStage6Documents}\n                      disabled={isSubmittingApproval || isAdvancing}'), false);

      // Messenger Workspace: removed proof form & admin instructions from delivery, placed Selesaikan Pengantaran in sticky bottom bar
      assert.equal(messengerDetailSrc.includes("Form Bukti Serah Terima Dokumen"), false);
      assert.equal(messengerDetailSrc.includes("deliveryFileInputRef"), false);
      assert.equal(messengerDetailSrc.includes("catatanPengantaran"), false);
      assert.ok(messengerDetailSrc.includes("Selesaikan Pengantaran (Stage 8)"));
      assert.ok(messengerDetailSrc.includes("Kendala"));

      // Stage 7 OrderTracking: removed Bukti Serah Terima column & Lihat Bukti button & empty colspan adjusted to 8
      assert.equal(orderTrackingSrc.includes("Bukti Serah Terima"), false);
      assert.equal(orderTrackingSrc.includes("Lihat Bukti"), false);
      assert.ok(orderTrackingSrc.includes('renderEmptyStage("Pengantaran", 8)'));

      // Historical proof rendering preserved in OrderHistory
      assert.ok(orderHistorySrc.includes("Bukti Serah Terima"));
    });
  } finally {
    APP_CONFIG.apiBaseUrl = originalApiBaseUrl;
    orderRepository.setProvider(originalProvider);
    server.close();
  }
});
