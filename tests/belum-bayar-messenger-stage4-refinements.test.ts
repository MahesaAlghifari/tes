/**
 * Regression Test Suite:
 * 1. Finance Belum & Kurang Bayar (Status Pengerjaan label removal, disabled "Menunggu Biaya Final", backend final-cost guard)
 * 2. Messenger Task (No Edit action, no courier assignment notes input, assignment with courier + date only, historical notes preserved)
 * 3. Stage 4 Proses Samsat (Non-mandatory counter components, no fake Rp0 transactions, accurate final cost, mandatory prerequisites preserved)
 */

import test, { describe, before, after } from "node:test";
import assert from "node:assert/strict";
import http from "node:http";
import fs from "node:fs";
import path from "node:path";
import { createApp } from "../server/src/app";
import { db } from "../server/src/database/db";
import { dbOrderRepository } from "../server/src/repositories/dbOrderRepository";
import { dbFinanceRepository } from "../server/src/repositories/dbFinanceRepository";
import { dbPermissionRepository } from "../server/src/repositories/dbPermissionRepository";
import { CANONICAL_PERMISSIONS } from "../server/src/config/defaultPermissions";
import { orderService, validateSamsatCompletion } from "../server/src/services/orderService";
import { APP_CONFIG } from "../src/app/config/appConfig";
import { orderRepository } from "../src/data/repositories/orderRepository";
import { ApiOrderProvider } from "../src/data/api/apiOrderProvider";
import { financeStore } from "../src/app/data/financeStore";
import { permissionStore } from "../src/app/data/permissionStore";
import {
  deriveMessengerTasksFromOrders,
  deriveSingleTaskFromOrder,
  validateSamsatComponents,
} from "../src/app/data/messengerTaskAdapter";

class MemoryStorage {
  private map = new Map<string, string>();
  getItem(k: string): string | null {
    return this.map.has(k) ? (this.map.get(k) as string) : null;
  }
  setItem(k: string, v: string): void {
    this.map.set(k, String(v));
  }
  removeItem(k: string): void {
    this.map.delete(k);
  }
  clear(): void {
    this.map.clear();
  }
}

const mockStorage = new MemoryStorage();
(globalThis as any).localStorage = mockStorage;
(globalThis as any).window = { localStorage: mockStorage, dispatchEvent: () => true };

let server: http.Server;
let baseUrl: string;
let origApiBaseUrl: string;

async function login(email: string, password: string): Promise<{ token: string; user: any }> {
  const res = await fetch(`${baseUrl}/api/auth/login`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ email, password }),
  });
  const body = (await res.json()) as any;
  assert.strictEqual(res.status, 200, `Login failed for ${email}: ${JSON.stringify(body)}`);
  return { token: body.data.token, user: body.data.user };
}

describe("BELUM BAYAR, MESSENGER TASK & STAGE 4 REFINEMENTS", () => {
  let adminAuth: { token: string; user: any };
  let svpAuth: { token: string; user: any };
  let financeAuth: { token: string; user: any };
  let courierAuth: { token: string; user: any };

  before(async () => {
    origApiBaseUrl = APP_CONFIG.apiBaseUrl;
    await new Promise<void>((resolve) => {
      const app = createApp();
      server = http.createServer(app);
      server.listen(0, () => {
        const addr = server.address() as { port: number };
        baseUrl = `http://127.0.0.1:${addr.port}`;
        resolve();
      });
    });

    (APP_CONFIG as any).apiBaseUrl = `${baseUrl}/api`;
    orderRepository.setProvider(new ApiOrderProvider(`${baseUrl}/api`));

    dbPermissionRepository.saveRole("admin", JSON.parse(JSON.stringify(CANONICAL_PERMISSIONS.admin)));
    dbPermissionRepository.saveRole("finance", JSON.parse(JSON.stringify(CANONICAL_PERMISSIONS.finance)));

    adminAuth = await login("admin@birojasa.com", "admin123");
    svpAuth = await login("svp@birojasa.com", "admin123");
    financeAuth = await login("finance@birojasa.com", "finance123").catch(() => adminAuth);
    courierAuth = await login("budi.messenger@birojasa.com", "messenger123");
  });

  after(() => {
    (APP_CONFIG as any).apiBaseUrl = origApiBaseUrl;
    if (server) server.close();
  });

  // =========================================================================
  // 1. FINANCE — BELUM & KURANG BAYAR
  // =========================================================================
  test("1. Belum & Kurang Bayar UI contract + realtime store gating + backend payment guard", async () => {
    const financeContentSrc = fs.readFileSync(
      path.resolve("src/app/components/FinanceContent.tsx"),
      "utf8"
    );

    // UI contract: Status Pengerjaan has NO Menunggu Biaya Final badge; Aksi renders disabled Menunggu Biaya Final & active Bayar / Lunasi
    const statusColMatch = financeContentSrc.match(/key:\s*"statusPengerjaan"[\s\S]*?key:\s*"alasanPending"/);
    assert.ok(statusColMatch, "statusPengerjaan column must exist in FinanceContent.tsx");
    assert.ok(
      !statusColMatch[0].includes("Menunggu Biaya Final"),
      "Status Pengerjaan column must NOT display 'Menunggu Biaya Final'"
    );
    assert.ok(
      !statusColMatch[0].includes("Menunggu Supervisi Pembayaran"),
      "Status Pengerjaan column must NOT display gating badges"
    );
    assert.ok(
      financeContentSrc.includes("<span>Menunggu Biaya Final</span>"),
      "Aksi column must display disabled 'Menunggu Biaya Final' when final cost is unavailable"
    );
    assert.ok(
      financeContentSrc.includes("<span>Bayar / Lunasi</span>"),
      "Aksi column must display active 'Bayar / Lunasi' when final cost & supervision are satisfied"
    );

    // Create a Datang Langsung order at Stage 3 (no final cost yet)
    const createRes = await fetch(`${baseUrl}/api/orders`, {
      method: "POST",
      headers: { "Content-Type": "application/json", Authorization: `Bearer ${adminAuth.token}` },
      body: JSON.stringify({
        customer: "PT Finance Gating Uji",
        nomorHP: "081270001111",
        nopol: "B 8181 FIN",
        layanan: "Perpanjangan 1 Tahun",
        wilayahSamsatAsal: "Jakarta Timur",
        samsatAsalId: "samsat-jakarta-timur",
        metodeLayanan: "Datang Langsung",
        nominalPkbTerakhir: 400000,
        nominalSwdkllj: 143000,
        biayaJasa: 150000,
        payment: {
          tipePembayaran: "Bayar di Akhir",
          statusPembayaran: "Belum Lunas",
          totalBiaya: 693000,
          dibayar: 0,
          kurang: 693000,
        },
      }),
    });
    assert.strictEqual(createRes.status, 201);
    const createdOrder = ((await createRes.json()) as any).data;
    const orderNo = createdOrder.orderNo as string;

    const invoice = dbFinanceRepository.getInvoiceByOrderNo(orderNo);
    assert.ok(invoice, "Invoice must be generated for created order");

    // Sync store with created order & invoice -> verify Condition A (hasFinalCost = false)
    mockStorage.setItem("auth_token", svpAuth.token);
    mockStorage.setItem("auth_user", JSON.stringify(svpAuth.user));
    permissionStore.hydrateSession("administrator", { notify: false });
    await orderRepository.initFromApi();
    assert.ok(orderRepository.getByOrderNo(orderNo), "Order must be loaded into orderRepository before checking gating");
    (financeStore as any).invoices = [invoice];

    const listBefore = financeStore.getBelumBayarList();
    const rowBefore = listBefore.find((r) => r.orderNo === orderNo);
    assert.ok(rowBefore, "Order must appear in Belum & Kurang Bayar list");
    assert.strictEqual(rowBefore.hasFinalCost, false, "Kondisi A: hasFinalCost must be false before Stage 5 verification");
    assert.strictEqual(rowBefore.isPaymentGated, true, "Kondisi A: isPaymentGated must be true");
    assert.strictEqual(rowBefore.statusPengerjaan, "Verifikasi Dokumen", "Status Pengerjaan must keep real order stage");

    // Backend rejects payment before final cost is set
    const activePm = db
      .prepare("SELECT id, nama_metode, bank FROM payment_methods WHERE LOWER(status) = 'aktif' LIMIT 1")
      .get() as { id: string; nama_metode: string; bank: string } | undefined;
    assert.ok(activePm?.id);

    const earlyPayRes = await fetch(`${baseUrl}/api/finance/invoices/${invoice.id}/pay`, {
      method: "POST",
      headers: { "Content-Type": "application/json", Authorization: `Bearer ${svpAuth.token}` },
      body: JSON.stringify({
        amount: 693000,
        details: { paymentMethodId: activePm.id, metodePembayaran: activePm.nama_metode },
      }),
    });
    assert.strictEqual(earlyPayRes.status, 400);
    const earlyPayBody = (await earlyPayRes.json()) as any;
    assert.strictEqual(earlyPayBody.error?.code, "FINAL_COST_NOT_SET");

    // Advance order cleanly through Stage 3 -> 4 -> 5 -> Verify Cost + Approve Docs -> Stage 6 SVP Approve -> Stage 7
    const adv4Res = await fetch(`${baseUrl}/api/orders/${orderNo}/advance`, {
      method: "POST",
      headers: { "Content-Type": "application/json", Authorization: `Bearer ${adminAuth.token}` },
      body: JSON.stringify({
        targetStage: "Proses Samsat",
        updates: {
          documentsVerified: true,
          samsatMessenger: courierAuth.user.nama,
          samsatMessengerNama: courierAuth.user.nama,
          samsatMessengerId: courierAuth.user.employeeId,
        },
      }),
    });
    assert.strictEqual(adv4Res.status, 200);

    await fetch(`${baseUrl}/api/orders/${orderNo}/tasks/${encodeURIComponent("Proses Samsat")}/accept`, {
      method: "POST",
      headers: { "Content-Type": "application/json", Authorization: `Bearer ${courierAuth.token}` },
      body: JSON.stringify({}),
    });
    await fetch(`${baseUrl}/api/orders/${orderNo}/samsat/start`, {
      method: "POST",
      headers: { "Content-Type": "application/json", Authorization: `Bearer ${courierAuth.token}` },
      body: JSON.stringify({}),
    });
    const curS4 = ((await (await fetch(`${baseUrl}/api/orders/${orderNo}`, { headers: { Authorization: `Bearer ${adminAuth.token}` } })).json()) as any).data;
    const compMap = new Map<string, string>();
    for (const p of curS4.samsatProcesses || []) {
      if (p?.id) compMap.set(String(p.id), String(p.name || p.id));
    }
    for (const [cid, comp] of Object.entries<any>(curS4.messengerComponentProgress || {})) {
      if (comp) compMap.set(String(comp.componentId || cid), String(comp.name || cid));
    }
    for (const [cid, cname] of compMap.entries()) {
      await fetch(`${baseUrl}/api/orders/${orderNo}/samsat/subprogress`, {
        method: "POST",
        headers: { "Content-Type": "application/json", Authorization: `Bearer ${courierAuth.token}` },
        body: JSON.stringify({
          subprogress: `Selesai ${cname}`,
          componentId: cid,
          componentUpdate: { id: cid, name: cname, status: "COMPLETED" },
        }),
      });
    }
    const compS4Res = await fetch(`${baseUrl}/api/orders/${orderNo}/samsat/complete`, {
      method: "POST",
      headers: { "Content-Type": "application/json", Authorization: `Bearer ${courierAuth.token}` },
      body: JSON.stringify({}),
    });
    assert.strictEqual(compS4Res.status, 200);

    await fetch(`${baseUrl}/api/orders/${orderNo}`, {
      method: "PUT",
      headers: { "Content-Type": "application/json", Authorization: `Bearer ${svpAuth.token}` },
      body: JSON.stringify({
        samsatPickupStatus: "Terjadwal Jemput Samsat",
        samsatPickupDate: "2026-11-20",
        samsatPickupMessenger: courierAuth.user.nama,
        samsatPickupMessengerId: courierAuth.user.employeeId,
      }),
    });
    await fetch(`${baseUrl}/api/orders/${orderNo}/tasks/${encodeURIComponent("Jemput Hasil Samsat")}/accept`, {
      method: "POST",
      headers: { "Content-Type": "application/json", Authorization: `Bearer ${courierAuth.token}` },
      body: JSON.stringify({}),
    });
    await fetch(`${baseUrl}/api/orders/${orderNo}/samsat-pickup/complete`, {
      method: "POST",
      headers: { "Content-Type": "application/json", Authorization: `Bearer ${courierAuth.token}` },
      body: JSON.stringify({}),
    });
    await fetch(`${baseUrl}/api/orders/${orderNo}/advance`, {
      method: "POST",
      headers: { "Content-Type": "application/json", Authorization: `Bearer ${adminAuth.token}` },
      body: JSON.stringify({ targetStage: "Verifikasi Ulang", updates: {} }),
    });

    // Stage 5: Set final cost
    const s5Order = ((await (await fetch(`${baseUrl}/api/orders/${orderNo}`, { headers: { Authorization: `Bearer ${adminAuth.token}` } })).json()) as any).data;
    const fSamsat = Number(s5Order.biayaSamsat || 543000);
    const fJasa = Number(s5Order.biayaJasa || 150000);
    const fCourier = Number(s5Order.biayaAntarJemput || 0);
    const fOther = Number(s5Order.biayaLainnya || 0);
    const fTotal = fSamsat + fJasa + fCourier + fOther;
    const verifyCostRes = await fetch(`${baseUrl}/api/orders/${orderNo}/verify-cost`, {
      method: "POST",
      headers: { "Content-Type": "application/json", Authorization: `Bearer ${adminAuth.token}` },
      body: JSON.stringify({
        finalBiayaSamsat: fSamsat,
        finalBiayaJasa: fJasa,
        finalBiayaAntarJemput: fCourier,
        finalBiayaLainnya: fOther,
        finalTotalBiaya: fTotal,
      }),
    });
    assert.strictEqual(verifyCostRes.status, 200);

    await fetch(`${baseUrl}/api/orders/${orderNo}/approve-documents`, {
      method: "POST",
      headers: { "Content-Type": "application/json", Authorization: `Bearer ${adminAuth.token}` },
      body: JSON.stringify({ stage: 5, snapshotDocs: ["Notice Pajak"] }),
    });
    await fetch(`${baseUrl}/api/orders/${orderNo}/advance`, {
      method: "POST",
      headers: { "Content-Type": "application/json", Authorization: `Bearer ${adminAuth.token}` },
      body: JSON.stringify({ targetStage: "Supervisi", updates: {} }),
    });
    await fetch(`${baseUrl}/api/orders/${orderNo}/approve-documents`, {
      method: "POST",
      headers: { "Content-Type": "application/json", Authorization: `Bearer ${svpAuth.token}` },
      body: JSON.stringify({ stage: 6, snapshotDocs: ["Notice Pajak"] }),
    });
    await fetch(`${baseUrl}/api/orders/${orderNo}/advance`, {
      method: "POST",
      headers: { "Content-Type": "application/json", Authorization: `Bearer ${svpAuth.token}` },
      body: JSON.stringify({
        targetStage: "Pengantaran",
        updates: {
          approvedBySpv: true,
          deliveryMessengerId: courierAuth.user.employeeId,
          deliveryMessengerName: courierAuth.user.nama,
          messengerPengantar: courierAuth.user.nama,
          tanggalPengantaran: "2026-11-20",
        },
      }),
    });

    // Refresh store & confirm Condition B: hasFinalCost = true, isPaymentGated = false
    await orderRepository.initFromApi();
    const updatedInvoice = dbFinanceRepository.getInvoiceByOrderNo(orderNo)!;
    (financeStore as any).invoices = [updatedInvoice];
    const rowAfter = financeStore.getBelumBayarList().find((r) => r.orderNo === orderNo);
    assert.ok(rowAfter);
    assert.strictEqual(rowAfter.hasFinalCost, true, "Kondisi B: hasFinalCost must be true after final cost verified");
    assert.strictEqual(rowAfter.isPaymentGated, false, "Kondisi B: payment gating must unlock");
    assert.strictEqual(rowAfter.statusPengerjaan, "Pengantaran");

    // Normal payment succeeds after final cost & supervision
    const payRes = await fetch(`${baseUrl}/api/finance/invoices/${updatedInvoice.id}/pay`, {
      method: "POST",
      headers: { "Content-Type": "application/json", Authorization: `Bearer ${financeAuth.token || svpAuth.token}` },
      body: JSON.stringify({
        amount: fTotal,
        details: {
          paymentMethodId: activePm.id,
          metodePembayaran: activePm.nama_metode,
          idempotencyKey: `fin-pay-${orderNo}`,
        },
      }),
    });
    assert.strictEqual(payRes.status, 200, "Normal payment after final cost must succeed");
  });

  // =========================================================================
  // 2. MESSENGER TASK — REMOVE EDIT & COURIER NOTES ON ASSIGNMENT
  // =========================================================================
  test("2. Messenger Task removes Edit + assignment notes while keeping courier assignment & historical notes intact", async () => {
    const messengerTaskSrc = fs.readFileSync(
      path.resolve("src/app/components/MessengerTask.tsx"),
      "utf8"
    );

    assert.ok(!messengerTaskSrc.includes("Edit Tugas"), "Edit action button and modal must be removed");
    assert.ok(!messengerTaskSrc.includes("handleEditTask"), "handleEditTask handler must be removed");
    assert.ok(!messengerTaskSrc.includes("isEditDialogOpen"), "isEditDialogOpen state must be removed");
    assert.ok(
      !messengerTaskSrc.includes("Catatan Tugas untuk Kurir"),
      "Courier assignment notes label/input must be removed"
    );
    assert.ok(!messengerTaskSrc.includes("assignTaskNotes"), "assignTaskNotes state must be removed");
    assert.ok(messengerTaskSrc.includes("Simpan & Tugaskan"), "Assignment popup submit button remains");
    assert.ok(messengerTaskSrc.includes("Pilih Messenger / Kurir"), "Courier selector remains");
    assert.ok(messengerTaskSrc.includes("Tanggal Tugas Operasional"), "Operational task date remains");

    // Seed an order with legacy/historical note and assign without notes
    const legacyNote = "Catatan historis penting dari order lama";
    const createRes = await fetch(`${baseUrl}/api/orders`, {
      method: "POST",
      headers: { "Content-Type": "application/json", Authorization: `Bearer ${adminAuth.token}` },
      body: JSON.stringify({
        customer: "Pelanggan Tugas Kurir",
        nomorHP: "081280002222",
        nopol: "B 7272 MSG",
        layanan: "Perpanjangan 1 Tahun",
        wilayahSamsatAsal: "Jakarta Barat",
        samsatAsalId: "samsat-jakarta-barat",
        metodeLayanan: "Antar Jemput",
        catatanPenjadwalan: legacyNote,
        payment: { totalBiaya: 500000, dibayar: 0, statusPembayaran: "Belum Lunas", tipePembayaran: "Bayar di Akhir" },
      }),
    });
    assert.strictEqual(createRes.status, 201);
    const orderNo = ((await createRes.json()) as any).data.orderNo as string;

    // Verify Stage 1 & move to Stage 2
    assert.strictEqual((await fetch(`${baseUrl}/api/orders/${orderNo}/verify`, {
      method: "POST",
      headers: { "Content-Type": "application/json", Authorization: `Bearer ${adminAuth.token}` },
      body: JSON.stringify({}),
    })).status, 200);
    assert.strictEqual((await fetch(`${baseUrl}/api/orders/${orderNo}/advance`, {
      method: "POST",
      headers: { "Content-Type": "application/json", Authorization: `Bearer ${adminAuth.token}` },
      body: JSON.stringify({ targetStage: "Penjadwalan", updates: {} }),
    })).status, 200);

    // Assign courier + date ONLY (no notes field sent)
    const assignRes = await fetch(`${baseUrl}/api/orders/${orderNo}`, {
      method: "PUT",
      headers: { "Content-Type": "application/json", Authorization: `Bearer ${adminAuth.token}` },
      body: JSON.stringify({
        messenger: courierAuth.user.nama,
        assignedMessengerName: courierAuth.user.nama,
        assignedMessengerId: courierAuth.user.employeeId,
        tanggalJemput: "2026-11-25",
        isScheduled: true,
        messengerTaskStatus: "Terjadwal Jemput",
        taskAcceptance: {
          "Jemput Dokumen": {
            status: "PENDING",
            courierId: courierAuth.user.employeeId,
            courierName: courierAuth.user.nama,
            isLocked: false,
          },
        },
      }),
    });
    assert.strictEqual(assignRes.status, 200, "Assignment without notes must succeed cleanly");
    const assignedOrder = ((await assignRes.json()) as any).data;
    assert.strictEqual(assignedOrder.assignedMessengerId, courierAuth.user.employeeId);
    assert.strictEqual(assignedOrder.tanggalJemput, "2026-11-25");
    // Historical notes remain readable
    assert.strictEqual(assignedOrder.catatanPenjadwalan, legacyNote, "Historical task notes must stay preserved");
    const singleDerived = deriveSingleTaskFromOrder(assignedOrder);
    assert.ok(singleDerived.keterangan.includes(legacyNote), "Single derived task keeps legacy notes readable");
    const derived = deriveMessengerTasksFromOrders({
      Penjadwalan: [assignedOrder],
      "Proses Samsat": [],
      Pengantaran: [],
    } as any);
    assert.ok(derived.some((t) => t.noBerkas === orderNo && t.keterangan.includes(legacyNote)));
  });

  // =========================================================================
  // 3. STAGE 4 PROSES SAMSAT — OPTIONAL SAMSAT COUNTER COMPONENTS
  // =========================================================================
  test("3. Stage 4 allows completion & advancement without counter components, records zero fake expenses, preserves completed/incomplete component rules & Jemput Hasil prerequisite", async () => {
    // Seed order on Stage 3 ("Mutasi Antar Samsat")
    const createRes = await fetch(`${baseUrl}/api/orders`, {
      method: "POST",
      headers: { "Content-Type": "application/json", Authorization: `Bearer ${adminAuth.token}` },
      body: JSON.stringify({
        customer: "PT Mutasi Tanpa Komponen",
        nomorHP: "081290003333",
        nopol: "B 9393 MUT",
        layanan: "Mutasi Antar Samsat",
        wilayahSamsatAsal: "Jakarta Selatan",
        samsatAsalId: "samsat-jakarta-selatan",
        wilayahSamsatTujuan: "Jakarta Timur",
        metodeLayanan: "Datang Langsung",
        nominalPkbTerakhir: 450000,
        nominalSwdkllj: 143000,
        biayaJasa: 350000,
        payment: { totalBiaya: 943000, dibayar: 0, statusPembayaran: "Belum Lunas", tipePembayaran: "Bayar di Akhir" },
      }),
    });
    assert.strictEqual(createRes.status, 201);
    const orderNo = ((await createRes.json()) as any).data.orderNo as string;

    const adv4 = await fetch(`${baseUrl}/api/orders/${orderNo}/advance`, {
      method: "POST",
      headers: { "Content-Type": "application/json", Authorization: `Bearer ${adminAuth.token}` },
      body: JSON.stringify({
        targetStage: "Proses Samsat",
        updates: {
          documentsVerified: true,
          samsatMessenger: courierAuth.user.nama,
          samsatMessengerNama: courierAuth.user.nama,
          samsatMessengerId: courierAuth.user.employeeId,
          samsatProcesses: [],
        },
      }),
    });
    assert.strictEqual(adv4.status, 200);

    // Ensure order in DB has genuinely 0 counter components
    dbOrderRepository.updateOrder(orderNo, {
      samsatProcesses: [],
      messengerComponentProgress: {},
    } as any);

    const freshEmpty = dbOrderRepository.getByOrderNo(orderNo)!;
    assert.strictEqual(validateSamsatCompletion(freshEmpty).allowed, true, "Backend validation must allow 0 counter components");
    assert.strictEqual(validateSamsatComponents(freshEmpty).allowed, true, "Frontend validation must allow 0 counter components");

    // Count existing pengeluaran & kas_kantor & kas_messenger before Stage 4 completion
    const pengBefore = (db.prepare("SELECT COUNT(*) as c FROM pengeluaran").get() as any).c;
    const kasKantorBefore = (db.prepare("SELECT COUNT(*) as c FROM kas_kantor").get() as any).c;
    const kasMsgBefore = (db.prepare("SELECT COUNT(*) as c FROM kas_messenger").get() as any).c;

    // Courier starts & completes Samsat with 0 components (skip sync by directly starting after empty, or clearing if synced)
    await fetch(`${baseUrl}/api/orders/${orderNo}/tasks/${encodeURIComponent("Proses Samsat")}/accept`, {
      method: "POST",
      headers: { "Content-Type": "application/json", Authorization: `Bearer ${courierAuth.token}` },
      body: JSON.stringify({}),
    });
    await fetch(`${baseUrl}/api/orders/${orderNo}/samsat/start`, {
      method: "POST",
      headers: { "Content-Type": "application/json", Authorization: `Bearer ${courierAuth.token}` },
      body: JSON.stringify({}),
    });
    // Guarantee 0 components even if master has active rules
    dbOrderRepository.updateOrder(orderNo, {
      samsatProcesses: [],
      messengerComponentProgress: {},
    } as any);

    const completeEmptyRes = await fetch(`${baseUrl}/api/orders/${orderNo}/samsat/complete`, {
      method: "POST",
      headers: { "Content-Type": "application/json", Authorization: `Bearer ${courierAuth.token}` },
      body: JSON.stringify({}),
    });
    assert.strictEqual(completeEmptyRes.status, 200, "Completing Stage 4 without counter components must succeed");

    // Verify ZERO fake Rp0 expenses or kas transactions created
    const pengAfter = (db.prepare("SELECT COUNT(*) as c FROM pengeluaran").get() as any).c;
    const kasKantorAfter = (db.prepare("SELECT COUNT(*) as c FROM kas_kantor").get() as any).c;
    const kasMsgAfter = (db.prepare("SELECT COUNT(*) as c FROM kas_messenger").get() as any).c;
    assert.strictEqual(pengAfter, pengBefore, "Must create zero fake pengeluaran rows");
    assert.strictEqual(kasKantorAfter, kasKantorBefore, "Must create zero fake kas_kantor rows");
    assert.strictEqual(kasMsgAfter, kasMsgBefore, "Must create zero fake kas_messenger rows");

    // Mandatory validation check: Advancing Stage 4 -> Stage 5 STILL blocks until Jemput Hasil Samsat is delivered to office
    const blockedAdv5 = await fetch(`${baseUrl}/api/orders/${orderNo}/advance`, {
      method: "POST",
      headers: { "Content-Type": "application/json", Authorization: `Bearer ${adminAuth.token}` },
      body: JSON.stringify({ targetStage: "Verifikasi Ulang", updates: {} }),
    });
    assert.strictEqual(blockedAdv5.status, 400);
    assert.strictEqual(((await blockedAdv5.json()) as any).error?.code, "PREREQUISITE_NOT_MET");

    // Complete Jemput Hasil Samsat -> Stage 4 -> Stage 5 succeeds with 0 counter components
    await fetch(`${baseUrl}/api/orders/${orderNo}`, {
      method: "PUT",
      headers: { "Content-Type": "application/json", Authorization: `Bearer ${svpAuth.token}` },
      body: JSON.stringify({
        samsatPickupStatus: "Terjadwal Jemput Samsat",
        samsatPickupDate: "2026-11-20",
        samsatPickupMessenger: courierAuth.user.nama,
        samsatPickupMessengerId: courierAuth.user.employeeId,
      }),
    });
    await fetch(`${baseUrl}/api/orders/${orderNo}/tasks/${encodeURIComponent("Jemput Hasil Samsat")}/accept`, {
      method: "POST",
      headers: { "Content-Type": "application/json", Authorization: `Bearer ${courierAuth.token}` },
      body: JSON.stringify({}),
    });
    await fetch(`${baseUrl}/api/orders/${orderNo}/samsat-pickup/complete`, {
      method: "POST",
      headers: { "Content-Type": "application/json", Authorization: `Bearer ${courierAuth.token}` },
      body: JSON.stringify({}),
    });

    const adv5 = await fetch(`${baseUrl}/api/orders/${orderNo}/advance`, {
      method: "POST",
      headers: { "Content-Type": "application/json", Authorization: `Bearer ${adminAuth.token}` },
      body: JSON.stringify({ targetStage: "Verifikasi Ulang", updates: {} }),
    });
    assert.strictEqual(adv5.status, 200, "Stage 4 -> Stage 5 must succeed without counter components once Jemput Hasil is completed");
    const stage5Order = ((await adv5.json()) as any).data;
    assert.strictEqual(stage5Order.currentStep, 5);

    // Stage 5 final cost calculation remains accurate with 0 Samsat components
    const vCostRes = await fetch(`${baseUrl}/api/orders/${orderNo}/verify-cost`, {
      method: "POST",
      headers: { "Content-Type": "application/json", Authorization: `Bearer ${adminAuth.token}` },
      body: JSON.stringify({
        finalBiayaSamsat: 593000,
        finalBiayaJasa: 350000,
        finalBiayaAntarJemput: 0,
        finalBiayaLainnya: 0,
        finalTotalBiaya: 943000,
      }),
    });
    assert.strictEqual(vCostRes.status, 200);
    const verifiedOrder = ((await vCostRes.json()) as any).data;
    assert.strictEqual(verifiedOrder.finalCost, 943000);
    assert.strictEqual(verifiedOrder.biayaSamsat, 593000);
    assert.strictEqual(verifiedOrder.biayaJasa, 350000);

    // Scenario: When counter components ARE added, incomplete components still block completion
    const partialOrder: any = {
      orderNo: "ORD-TEST-INC-COMP",
      layanan: "Mutasi Antar Samsat",
      samsatProcesses: [{ id: "comp-opt-1", name: "Cabut Berkas", status: "Dalam Proses" }],
    };
    const incVal = validateSamsatCompletion(partialOrder);
    assert.strictEqual(incVal.allowed, false);
    assert.strictEqual(incVal.code, "SAMSAT_COMPONENTS_INCOMPLETE");
  });
});
