import "./setup-test-portal-shim";
import test from "node:test";
import assert from "node:assert/strict";
import http from "node:http";
import crypto from "node:crypto";
import React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { MemoryRouter } from "react-router";
import { createApp } from "../server/src/app";
import { getDb } from "../server/src/database/db";
import { orderService } from "../server/src/services/orderService";
import { financeService } from "../server/src/services/financeService";
import { dbOrderRepository } from "../server/src/repositories/dbOrderRepository";
import { dbFinanceRepository } from "../server/src/repositories/dbFinanceRepository";
import { dbPaymentMethodRepository } from "../server/src/repositories/dbPaymentMethodRepository";
import { dbPermissionRepository } from "../server/src/repositories/dbPermissionRepository";
import { generateToken, hashPassword } from "../server/src/utils/crypto";
import { projectOrderToContractRow } from "../src/app/data/penjualanContractData";
import { financeStore } from "../src/app/data/financeStore";
import { permissionStore } from "../src/app/data/permissionStore";
import { orderRepository } from "../src/data/repositories/orderRepository";
import { financeRepository } from "../src/data/repositories/financeRepository";
import { ApiFinanceProvider } from "../src/data/api/apiFinanceProvider";
import { FinanceDetailPage } from "../src/app/components/FinanceDetailPage";
import { FinanceContent } from "../src/app/components/FinanceContent";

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

function setFrontendSessionRole(role: string, nama = "Tester") {
  (globalThis as any).localStorage.setItem(
    "auth_user",
    JSON.stringify({ userId: `usr-ui-${role}`, nama, role })
  );
  (globalThis as any).localStorage.setItem("auth_token", "test-jwt-placeholder");
}

function renderDetailHtml(item: Record<string, any>): string {
  return renderToStaticMarkup(
    React.createElement(
      MemoryRouter,
      null,
      React.createElement(FinanceDetailPage, {
        subTabTitle: "Data Penjualan - Perpanjangan 1 Tahun",
        item,
        columns: [],
        onBack: () => {},
      })
    )
  );
}

function renderBelumBayarHtml(): string {
  return renderToStaticMarkup(
    React.createElement(
      MemoryRouter,
      null,
      React.createElement(FinanceContent, { tab: "belum-bayar" })
    )
  );
}

test("BUG-INT-01: Datang Langsung + Bayar di Awal Payment Verification End-to-End Suite", async (t) => {
  const { server, baseUrl } = await startTestServer();
  const db = getDb();

  t.after(() => {
    server.close();
  });

  // Reset permission matrix to known defaults for isolated RBAC verification
  dbPermissionRepository.resetToDefaults();

  const activePms = dbPaymentMethodRepository.getActive();
  assert.ok(activePms.length >= 1, "Isolated DB must have at least one active payment method");
  const activePm = activePms[0];

  // Ensure canonical users exist for all 4 roles
  const ensureUser = (email: string, nama: string, role: string, jabatan: string) => {
    const existing = db.prepare("SELECT id FROM users WHERE email = ?").get(email) as any;
    let userIdStr = existing ? `usr-${existing.id}` : "";
    if (!existing) {
      const { hash, salt } = hashPassword("Test123456!");
      const ins = db.prepare(
        `INSERT INTO users (email, password_hash, password_salt, nama, jabatan, role, status, created_at)
         VALUES (?, ?, ?, ?, ?, ?, 'Aktif', datetime('now'))`
      ).run(email, hash, salt, nama, jabatan, role);
      userIdStr = `usr-${ins.lastInsertRowid}`;
    }
    return {
      userId: userIdStr,
      token: generateToken({ userId: userIdStr, email, nama, role, jabatan }),
    };
  };

  const svpSession = ensureUser("svp@birojasa.com", "SVP Tester", "administrator", "SVP");
  const financeSession = ensureUser("finance.bugint01@test.local", "Finance Verifier", "finance", "FINANCE");
  const adminSession = ensureUser("admin.bugint01@test.local", "Admin Ops", "admin", "ADMIN");
  const messengerSession = ensureUser("messenger.bugint01@test.local", "Kurir Uji", "messenger", "MESSENGER");

  const svpToken = svpSession.token;
  const financeToken = financeSession.token;
  const adminToken = adminSession.token;
  const messengerToken = messengerSession.token;

  const svpActor: any = {
    userId: svpSession.userId,
    employeeId: "EMP-0001",
    nama: "SVP Tester",
    role: "administrator",
    jabatan: "SVP",
  };

  const financeActor: any = {
    userId: financeSession.userId,
    employeeId: "EMP-FIN-01",
    nama: "Finance Verifier",
    role: "finance",
    jabatan: "FINANCE",
  };

  const createDatangLangsungOrder = (overrides: Record<string, any> = {}) =>
    orderService.createOrder(
      {
        customer: "Pelanggan Datang Langsung",
        namaPemilik: "Pemilik DL",
        nomorHP: "081234500001",
        layanan: "Perpanjangan 1 Tahun",
        serviceId: "svc-perp-1th",
        wilayahSamsatAsal: "Jakarta Timur",
        samsatAsalId: "samsat-jakarta-timur",
        metodeLayanan: "Datang Langsung",
        jenisKendaraan: "Mobil",
        nopol: `B ${Math.floor(1000 + Math.random() * 8999)} DLG`,
        pkb: 300000,
        swdkllj: 143000,
        dendaSwdkllj: 0,
        biayaSamsat: 443000,
        biayaJasa: 250000,
        biayaAntarJemput: 0,
        biayaLainnya: 0,
        totalEstimasi: 693000,
        paymentMethodIdMasuk: activePm.id,
        ...overrides,
      },
      financeActor
    );

  // Store state backup restore helper
  const origGetByOrderNo = orderRepository.getByOrderNo.bind(orderRepository);

  let sharedOrderNo = "";
  let sharedOrderPendingPayId = "";

  await t.test("Scenarios 1, 2, 3 — Datang Langsung + Bayar di Awal starts pending at Stage 3 with Rp 0 cash & Rp 0 profit", () => {
    const created = createDatangLangsungOrder({
      customer: "DL Pending Cash Profit",
      payment: {
        tipePembayaran: "Bayar di Awal",
        metodePembayaran: activePm.nama_metode,
        paymentMethodId: activePm.id,
        namaBank: activePm.bank || "BCA",
        totalBiaya: 693000,
        dibayar: 250000,
        nominalDibayarAwal: 250000,
        isPaymentVerified: false,
        statusPembayaran: "Kurang Bayar",
        paymentRecords: [
          {
            id: `pay-dl-${Date.now()}`,
            nominal: 250000,
            tanggal: "2026-11-21T07:00:00.000Z",
            metodePembayaran: activePm.nama_metode,
            paymentMethodId: activePm.id,
            namaBank: activePm.bank || "BCA",
            statusVerifikasi: "MENUNGGU_BUKTI",
            uploadedBy: "Kasir Loket",
          },
        ],
      },
    });

    sharedOrderNo = created.orderNo;

    assert.strictEqual(created.metodeLayanan, "Datang Langsung");
    assert.strictEqual(created.currentStep, 3, "Datang Langsung bypasses Stage 1 & 2 and starts at Stage 3");
    assert.strictEqual(created.currentStageName, "Verifikasi Dokumen");
    assert.strictEqual(created.payment.isPaymentVerified, false);
    assert.strictEqual(created.payment.paymentRecords?.[0]?.statusVerifikasi, "MENUNGGU_BUKTI");

    const inv = dbFinanceRepository.getInvoiceByOrderNo(created.orderNo)!;
    assert.ok(inv, "Invoice must exist");
    assert.strictEqual(inv.dibayar, 0, "Recognized dibayar must remain Rp 0 while pending");
    assert.strictEqual((inv as any).uangMasuk, 0, "Recognized uangMasuk must remain Rp 0 while pending");
    assert.strictEqual((inv as any).pendingPaid, 250000, "pendingPaid must expose Rp 250.000");
    assert.strictEqual(inv.profit, 0, "Profit must remain Rp 0 while pending");
    assert.strictEqual(inv.status, "UNPAID");

    sharedOrderPendingPayId = (inv as any).pendingPaymentMeta?.paymentId || "";
    assert.ok(sharedOrderPendingPayId, "pendingPaymentMeta must expose canonical paymentId");

    const kasRows = db.prepare("SELECT * FROM kas_kantor WHERE order_no = ?").all(created.orderNo);
    assert.strictEqual(kasRows.length, 0, "kas_kantor must have zero entries prior to verification");

    const payRows = dbFinanceRepository.getPaymentsByOrderNo(created.orderNo);
    assert.strictEqual(payRows.length, 1);
    assert.strictEqual(payRows[0].status_verifikasi, "MENUNGGU_BUKTI");
    assert.strictEqual(payRows[0].kas_kantor_id, null);
  });

  await t.test("Scenario 4 & 15 (UI) — Pending payment is visible & verifiable in Belum Bayar and FinanceDetailPage for Finance/SVP, hidden for Admin/Messenger", () => {
    const order = dbOrderRepository.getByOrderNo(sharedOrderNo)!;
    const inv = dbFinanceRepository.getInvoiceByOrderNo(sharedOrderNo)!;
    const row = projectOrderToContractRow(order, inv, false);

    // Hydrate frontend stores in-memory cleanly for UI projection tests
    financeStore.syncInvoicesFromExternal([inv]);
    (orderRepository as any).getByOrderNo = (no: string) =>
      no === sharedOrderNo ? dbOrderRepository.getByOrderNo(no) : origGetByOrderNo(no);

    const belumList = financeStore.getBelumBayarList();
    const matchedBelum = belumList.find((b) => b.orderNo === sharedOrderNo);
    assert.ok(matchedBelum, "Pending Datang Langsung order must appear in Belum & Kurang Bayar list");
    assert.strictEqual(matchedBelum.pendingPaymentAmount, 250000);
    assert.strictEqual(matchedBelum.uangMasuk, 0);
    assert.strictEqual(matchedBelum.pendingPaymentMeta?.paymentId, sharedOrderPendingPayId);

    // 4a. Finance role sees verification buttons in BOTH FinanceDetailPage and Belum & Kurang Bayar
    setFrontendSessionRole("finance", "Finance Verifier");
    const detailHtmlFinance = renderDetailHtml(row);
    assert.ok(detailHtmlFinance.includes("Pembayaran Menunggu Verifikasi"), "Detail banner must render");
    assert.ok(detailHtmlFinance.includes("250.000"), "Pending amount must render");
    assert.ok(detailHtmlFinance.includes(sharedOrderNo), "Order No must be visible");
    assert.ok(detailHtmlFinance.includes("DL Pending Cash Profit"), "Customer must be visible");
    assert.ok(detailHtmlFinance.includes(activePm.nama_metode), "Pending method must be visible");
    assert.ok(detailHtmlFinance.includes('data-testid="verify-initial-payment-btn"'), "Authorized Finance user must see Verifikasi Pembayaran button in FinanceDetailPage");

    const belumHtmlFinance = renderBelumBayarHtml();
    assert.ok(belumHtmlFinance.includes("Menunggu Verifikasi:"), "Belum & Kurang Bayar row must highlight pending initial payment");
    assert.ok(belumHtmlFinance.includes('data-testid="row-verify-initial-payment"'), "Authorized Finance user must see Verifikasi Bayar Awal button in Belum & Kurang Bayar");

    // 4b. Unauthorized roles (messenger & admin without finance-tagihan.manage) do NOT see verify actions
    setFrontendSessionRole("messenger", "Kurir");
    const detailHtmlMessenger = renderDetailHtml(row);
    assert.ok(!detailHtmlMessenger.includes('data-testid="verify-initial-payment-btn"'), "Messenger must NOT see verification button");
    const belumHtmlMessenger = renderBelumBayarHtml();
    assert.ok(!belumHtmlMessenger.includes('data-testid="row-verify-initial-payment"'), "Messenger must NOT see row verification button");

    setFrontendSessionRole("admin", "Admin Ops");
    const detailHtmlAdmin = renderDetailHtml(row);
    assert.ok(!detailHtmlAdmin.includes('data-testid="verify-initial-payment-btn"'), "Admin without finance-tagihan.manage must NOT see verification button");

    (orderRepository as any).getByOrderNo = origGetByOrderNo;
  });

  await t.test("Scenario 15 (API) — Unauthorized HTTP users are rejected with 403 FORBIDDEN without mutating cash", async () => {
    const kasCountBefore = (db.prepare("SELECT COUNT(*) as c FROM kas_kantor WHERE order_no = ?").get(sharedOrderNo) as any).c;

    // Messenger -> 403
    const resMsg = await fetch(`${baseUrl}/api/orders/${encodeURIComponent(sharedOrderNo)}/verify-payment`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${messengerToken}`,
      },
      body: JSON.stringify({
        confirmedAmount: 250000,
        paymentId: sharedOrderPendingPayId,
        buktiPembayaran: { fileName: "dp.jpg", fileUrl: "/uploads/dp.jpg" },
      }),
    });
    assert.strictEqual(resMsg.status, 403, "Messenger must receive 403 Forbidden");

    // Admin (lacks finance-tagihan manage) -> 403
    const resAdm = await fetch(`${baseUrl}/api/orders/${encodeURIComponent(sharedOrderNo)}/verify-payment`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${adminToken}`,
      },
      body: JSON.stringify({
        confirmedAmount: 250000,
        paymentId: sharedOrderPendingPayId,
        buktiPembayaran: { fileName: "dp.jpg", fileUrl: "/uploads/dp.jpg" },
      }),
    });
    assert.strictEqual(resAdm.status, 403, "Admin without finance-tagihan.manage must receive 403 Forbidden");

    const kasCountAfter = (db.prepare("SELECT COUNT(*) as c FROM kas_kantor WHERE order_no = ?").get(sharedOrderNo) as any).c;
    assert.strictEqual(kasCountAfter, kasCountBefore, "Unauthorized attempts must not alter kas_kantor");
  });

  const idemKeyVerify = crypto.randomUUID();

  await t.test("Scenarios 5, 6, 7, 8, 9, 10 — Authorized verification transitions payment, updates kas_kantor once, reconciles proportional profit, clears pending meta", async () => {
    const kasBefore = db.prepare("SELECT COALESCE(SUM(debit), 0) - COALESCE(SUM(kredit), 0) as bal FROM kas_kantor").get() as any;

    const resVerify = await fetch(`${baseUrl}/api/orders/${encodeURIComponent(sharedOrderNo)}/verify-payment`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${financeToken}`,
        "Idempotency-Key": idemKeyVerify,
      },
      body: JSON.stringify({
        confirmedAmount: 250000,
        paymentId: sharedOrderPendingPayId,
        notes: "Verifikasi pembayaran DP Datang Langsung dari Finance",
        buktiPembayaran: { fileName: "struk_dp.jpg", fileType: "image", fileUrl: "/uploads/struk_dp.jpg" },
      }),
    });
    const body = (await resVerify.json()) as any;
    assert.strictEqual(resVerify.status, 200, `Expected 200 on Finance verification, got ${resVerify.status}: ${JSON.stringify(body)}`);
    assert.strictEqual(body.success, true);

    // Scenario 6 & 7: Kas Kantor updates exactly once
    const kasRows = db.prepare("SELECT * FROM kas_kantor WHERE order_no = ?").all(sharedOrderNo) as any[];
    assert.strictEqual(kasRows.length, 1, "Exactly 1 kas_kantor Debit row must be created");
    assert.strictEqual(kasRows[0].debit, 250000);
    assert.strictEqual(kasRows[0].status, "Debit");
    const kasAfter = db.prepare("SELECT COALESCE(SUM(debit), 0) - COALESCE(SUM(kredit), 0) as bal FROM kas_kantor").get() as any;
    assert.strictEqual(kasAfter.bal - kasBefore.bal, 250000, "Cash balance must increase by exactly Rp 250.000");

    // Scenario 8, 9, 10: Invoice & metadata & profit
    const inv = dbFinanceRepository.getInvoiceByOrderNo(sharedOrderNo)!;
    assert.strictEqual(inv.dibayar, 250000);
    assert.strictEqual((inv as any).uangMasuk, 250000);
    assert.strictEqual(inv.sisa, 443000);
    assert.strictEqual(inv.status, "PARTIAL");
    assert.strictEqual((inv as any).pendingPaid, 0, "pendingPaid must clear to 0");
    assert.strictEqual((inv as any).pendingPaymentMeta, undefined, "pendingPaymentMeta must be cleared");

    // Proportional COGS profit: alpha = 443000 / 693000; matched = Math.round(alpha * 250000) = 159812; profit = 250000 - 159812 = 90188
    const expectedMatchedCogs = Math.min(443000, Math.round((443000 / 693000) * 250000));
    const expectedProfit = 250000 - expectedMatchedCogs;
    assert.strictEqual(inv.profit, expectedProfit, "Partial verified payment profit must match canonical proportional formula");

    const payRows = dbFinanceRepository.getPaymentsByOrderNo(sharedOrderNo);
    assert.strictEqual(payRows.length, 1);
    assert.strictEqual(payRows[0].status_verifikasi, "TERVERIFIKASI");
    assert.strictEqual(payRows[0].kas_kantor_id, kasRows[0].id);
    assert.strictEqual(payRows[0].verified_by, "Finance Verifier");
    assert.ok(payRows[0].verified_at, "verified_at timestamp must be recorded");
    assert.ok((inv as any).tanggalUangMasuk, "tanggalUangMasuk must be recorded");
    assert.strictEqual(inv.metodePembayaran, activePm.nama_metode);

    // Verify UI post-verification no longer shows pending banner or verify button
    setFrontendSessionRole("finance", "Finance Verifier");
    const updatedOrder = dbOrderRepository.getByOrderNo(sharedOrderNo)!;
    financeStore.syncInvoicesFromExternal([inv]);
    (orderRepository as any).getByOrderNo = (no: string) =>
      no === sharedOrderNo ? updatedOrder : origGetByOrderNo(no);
    const rowAfter = projectOrderToContractRow(updatedOrder, inv, false);
    assert.strictEqual(rowAfter["Uang Masuk dari Konsumen"], 250000);
    assert.strictEqual(rowAfter["Status Pembayaran"], "Kurang Bayar");
    assert.strictEqual(rowAfter.pendingPaymentAmount, 0);
    const detailHtmlAfter = renderDetailHtml(rowAfter);
    (orderRepository as any).getByOrderNo = origGetByOrderNo;
    assert.ok(!detailHtmlAfter.includes('data-testid="verify-initial-payment-btn"'), "Verify button must disappear after verification");
    assert.ok(!detailHtmlAfter.includes("Pembayaran Menunggu Verifikasi"), "Pending banner must disappear after verification");
  });

  await t.test("Scenario 11 — Duplicate verification is safely idempotent (same key) and rejected (new key) with zero duplicate kas", async () => {
    // 11a. Replay with identical idempotencyKey -> returns 200 idempotent replay, ZERO duplicate kas
    const resReplay = await fetch(`${baseUrl}/api/orders/${encodeURIComponent(sharedOrderNo)}/verify-payment`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${financeToken}`,
        "Idempotency-Key": idemKeyVerify,
      },
      body: JSON.stringify({
        confirmedAmount: 250000,
        paymentId: sharedOrderPendingPayId,
        notes: "Verifikasi pembayaran DP Datang Langsung dari Finance",
        buktiPembayaran: { fileName: "struk_dp.jpg", fileType: "image", fileUrl: "/uploads/struk_dp.jpg" },
      }),
    });
    assert.strictEqual(resReplay.status, 200, "Idempotent replay with identical key returns 200");

    // 11b. Fresh request targeting the already-verified payment -> rejected cleanly (400 PAYMENT_ALREADY_VERIFIED / NO_PENDING_PAYMENT)
    const resDup = await fetch(`${baseUrl}/api/orders/${encodeURIComponent(sharedOrderNo)}/verify-payment`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${financeToken}`,
        "Idempotency-Key": crypto.randomUUID(),
      },
      body: JSON.stringify({
        confirmedAmount: 250000,
        paymentId: sharedOrderPendingPayId,
        buktiPembayaran: { fileName: "struk_dp.jpg", fileType: "image", fileUrl: "/uploads/struk_dp.jpg" },
      }),
    });
    assert.ok(resDup.status === 400 || resDup.status === 409, `Duplicate verification must reject, got ${resDup.status}`);

    const kasRows = db.prepare("SELECT * FROM kas_kantor WHERE order_no = ?").all(sharedOrderNo);
    assert.strictEqual(kasRows.length, 1, "kas_kantor must STILL contain only 1 entry");
    const inv = dbFinanceRepository.getInvoiceByOrderNo(sharedOrderNo)!;
    assert.strictEqual(inv.dibayar, 250000, "Total paid must not be duplicated");
  });

  await t.test("Scenario 13 — Subsequent partial payment + final verification on the same Datang Langsung order reconciles cleanly", async () => {
    // Finalize cost & advance to Stage 7 so Finance can record remaining settlement payment
    dbOrderRepository.updateOrder(sharedOrderNo, {
      currentStep: 7,
      currentStageName: "Pengantaran",
      approvedBySpv: true,
      isVerified: true,
      finalCost: 693000,
    });
    orderService.verifyOrderCost(sharedOrderNo, {
      finalBiayaSamsat: 443000,
      finalBiayaJasa: 250000,
      finalBiayaAntarJemput: 0,
      finalBiayaLainnya: 0,
      finalTotalBiaya: 693000,
    }, svpActor);

    const invBeforePay = dbFinanceRepository.getInvoiceByOrderNo(sharedOrderNo)!;
    assert.strictEqual(invBeforePay.sisa, 443000);

    // Record second payment (pelunasan Rp 443.000) via Finance
    financeService.recordPayment(invBeforePay.id, 443000, {
      metodePembayaran: activePm.nama_metode,
      bank: activePm.bank || "BCA",
      paymentMethodId: activePm.id,
      buktiBayar: { fileName: "pelunasan.jpg", fileType: "image", fileUrl: "/uploads/pelunasan.jpg" },
      catatan: "Pelunasan sisa Datang Langsung",
    }, financeActor);

    const payRowsPending2 = dbFinanceRepository.getPaymentsByOrderNo(sharedOrderNo);
    assert.strictEqual(payRowsPending2.length, 2, "Should have 1 verified initial + 1 pending settlement");
    const pendingSettlement = payRowsPending2.find((p: any) => p.status_verifikasi !== "TERVERIFIKASI");
    assert.ok(pendingSettlement, "Pending settlement record must exist");

    // Verify ONLY the second payment using its explicit payment_id
    const resVerify2 = await fetch(`${baseUrl}/api/orders/${encodeURIComponent(sharedOrderNo)}/verify-payment`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${svpToken}`,
        "Idempotency-Key": crypto.randomUUID(),
      },
      body: JSON.stringify({
        confirmedAmount: 443000,
        paymentId: pendingSettlement.payment_id,
        buktiPembayaran: { fileName: "pelunasan.jpg", fileType: "image", fileUrl: "/uploads/pelunasan.jpg" },
      }),
    });
    assert.strictEqual(resVerify2.status, 200);

    const invFinal = dbFinanceRepository.getInvoiceByOrderNo(sharedOrderNo)!;
    assert.strictEqual(invFinal.dibayar, 693000, "Total dibayar must sum both payments exactly (250k + 443k)");
    assert.strictEqual(invFinal.sisa, 0);
    assert.strictEqual(invFinal.status, "PAID");
    assert.strictEqual(invFinal.profit, 250000, "Full profit must equal 693000 - 443000 = 250000");

    const kasRowsFinal = db.prepare("SELECT * FROM kas_kantor WHERE order_no = ?").all(sharedOrderNo) as any[];
    assert.strictEqual(kasRowsFinal.length, 2, "Two distinct verified payments must produce 2 kas_kantor rows totaling 693000");
    assert.strictEqual(kasRowsFinal.reduce((s, r) => s + Number(r.debit), 0), 693000);
  });

  await t.test("Scenario 12 — Existing Stage 1 (Antar Jemput + Bayar di Awal) verification continues to work identically", async () => {
    const ajOrder = orderService.createOrder(
      {
        customer: "Pelanggan Antar Jemput",
        namaPemilik: "Pemilik AJ",
        nomorHP: "081234500002",
        layanan: "Perpanjangan 1 Tahun",
        serviceId: "svc-perp-1th",
        wilayahSamsatAsal: "Jakarta Timur",
        samsatAsalId: "samsat-jakarta-timur",
        metodeLayanan: "Antar Jemput",
        jenisKendaraan: "Mobil",
        nopol: `B ${Math.floor(1000 + Math.random() * 8999)} AJP`,
        pkb: 300000,
        swdkllj: 143000,
        dendaSwdkllj: 0,
        biayaSamsat: 443000,
        biayaJasa: 250000,
        biayaAntarJemput: 50000,
        biayaLainnya: 0,
        totalEstimasi: 743000,
        paymentMethodIdMasuk: activePm.id,
        payment: {
          tipePembayaran: "Bayar di Awal",
          metodePembayaran: activePm.nama_metode,
          paymentMethodId: activePm.id,
          namaBank: activePm.bank || "BCA",
          totalBiaya: 743000,
          dibayar: 743000,
          nominalDibayarAwal: 743000,
          isPaymentVerified: false,
          statusPembayaran: "Lunas",
        },
      },
      financeActor
    );

    assert.strictEqual(ajOrder.currentStep, 1, "Antar Jemput order starts at Stage 1");
    const res = await fetch(`${baseUrl}/api/orders/${encodeURIComponent(ajOrder.orderNo)}/verify-payment`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${svpToken}`,
      },
      body: JSON.stringify({
        confirmedAmount: 743000,
        buktiPembayaran: { fileName: "stage1_proof.jpg", fileUrl: "/uploads/stage1_proof.jpg" },
      }),
    });
    assert.strictEqual(res.status, 200);
    const inv = dbFinanceRepository.getInvoiceByOrderNo(ajOrder.orderNo)!;
    assert.strictEqual(inv.dibayar, 743000);
    assert.strictEqual(inv.profit, 300000);
  });

  await t.test("Scenario 14 — Orders without pending initial payments (Bayar di Akhir / Rp 0) remain unaffected", () => {
    const tempoOrder = createDatangLangsungOrder({
      customer: "Pelanggan Bayar Akhir",
      payment: {
        tipePembayaran: "Bayar di Akhir",
        totalBiaya: 693000,
        dibayar: 0,
        isPaymentVerified: false,
        statusPembayaran: "Belum Lunas",
      },
    });

    const inv = dbFinanceRepository.getInvoiceByOrderNo(tempoOrder.orderNo)!;
    assert.strictEqual((inv as any).pendingPaid, 0);
    assert.strictEqual((inv as any).pendingPaymentMeta, undefined);

    setFrontendSessionRole("finance", "Finance Verifier");
    const row = projectOrderToContractRow(tempoOrder, inv, false);
    assert.strictEqual(row.pendingPaymentAmount, 0);
    const html = renderDetailHtml(row);
    assert.ok(!html.includes("Pembayaran Menunggu Verifikasi"), "Bayar di Akhir order must not render pending verification banner");
    assert.ok(!html.includes('data-testid="verify-initial-payment-btn"'), "Bayar di Akhir order must not render verify button");
  });

  await t.test("Canonical order present without canonicalInvoice — unverified payment never leaks into Uang Masuk, Sisa Tagihan, or Overpayment", () => {
    const origGetInvByOrder = financeRepository.getInvoiceByOrderNo?.bind(financeRepository);
    const partialOrder = createDatangLangsungOrder({
      customer: "Pelanggan Order Only Partial",
      payment: {
        tipePembayaran: "Bayar di Awal",
        metodePembayaran: activePm.nama_metode,
        paymentMethodId: activePm.id,
        namaBank: activePm.bank || "BCA",
        totalBiaya: 693000,
        dibayar: 250000,
        kurang: 443000,
        nominalDibayarAwal: 250000,
        isPaymentVerified: false,
        statusPembayaran: "Kurang Bayar",
        paymentRecords: [
          {
            id: `pay-oo-part-${Date.now()}`,
            nominal: 250000,
            tanggal: "2026-11-22T02:00:00.000Z",
            metodePembayaran: activePm.nama_metode,
            paymentMethodId: activePm.id,
            statusVerifikasi: "MENUNGGU_BUKTI",
          },
        ],
      },
    });

    const overpayOrder = createDatangLangsungOrder({
      customer: "Pelanggan Order Only Overpay",
      payment: {
        tipePembayaran: "Bayar di Awal",
        metodePembayaran: activePm.nama_metode,
        paymentMethodId: activePm.id,
        namaBank: activePm.bank || "BCA",
        totalBiaya: 693000,
        dibayar: 800000,
        kurang: 0,
        overpayment: 107000,
        nominalDibayarAwal: 800000,
        isPaymentVerified: false,
        statusPembayaran: "Kelebihan Bayar",
        paymentRecords: [
          {
            id: `pay-oo-over-${Date.now()}`,
            nominal: 800000,
            tanggal: "2026-11-22T02:05:00.000Z",
            metodePembayaran: activePm.nama_metode,
            paymentMethodId: activePm.id,
            statusVerifikasi: "MENUNGGU_BUKTI",
          },
        ],
      },
    });

    setFrontendSessionRole("finance", "Finance Verifier");
    try {
      (financeRepository as any).getInvoiceByOrderNo = () => undefined;
      (orderRepository as any).getByOrderNo = (no: string) =>
        no === partialOrder.orderNo
          ? partialOrder
          : no === overpayOrder.orderNo
          ? overpayOrder
          : origGetByOrderNo(no);

      const htmlPartial = renderDetailHtml({ orderNo: partialOrder.orderNo });
      assert.ok(htmlPartial.includes("Pembayaran Menunggu Verifikasi"), "Pending banner must show from canonicalOrder");
      assert.ok(htmlPartial.includes('data-testid="verify-initial-payment-btn"'), "Verify button must show from canonicalOrder");
      assert.match(htmlPartial, /Uang Masuk<\/span><p[^>]*>Rp\s*0<\/p>/, "Unverified payment must NOT count toward Uang Masuk");
      assert.match(htmlPartial, /Sisa Tagihan<\/span><p[^>]*>Rp\s*693\.000<\/p>/, "Sisa Tagihan must ignore unverified payment.kurang (443.000)");
      assert.match(htmlPartial, /Kelebihan Bayar<\/span><p[^>]*>Rp\s*0<\/p>/, "Kelebihan Bayar must remain Rp 0");

      const htmlOverpay = renderDetailHtml({ orderNo: overpayOrder.orderNo });
      assert.match(htmlOverpay, /Uang Masuk<\/span><p[^>]*>Rp\s*0<\/p>/, "Unverified excess payment must NOT count toward Uang Masuk");
      assert.match(htmlOverpay, /Sisa Tagihan<\/span><p[^>]*>Rp\s*693\.000<\/p>/, "Sisa Tagihan must remain full Rp 693.000 while unverified");
      assert.match(htmlOverpay, /Kelebihan Bayar<\/span><p[^>]*>Rp\s*0<\/p>/, "Kelebihan Bayar must NOT use unverified payment.overpayment (107.000)");
    } finally {
      (orderRepository as any).getByOrderNo = origGetByOrderNo;
      if (origGetInvByOrder) (financeRepository as any).getInvoiceByOrderNo = origGetInvByOrder;
    }
  });

  await t.test("Stale pre-verification item prop clears banner, badge, and verify button once canonicalInvoice hydrates via ApiFinanceProvider", async () => {
    const origGetInvByOrder = financeRepository.getInvoiceByOrderNo?.bind(financeRepository);
    const created = createDatangLangsungOrder({
      customer: "Pelanggan Stale UI Prop",
      payment: {
        tipePembayaran: "Bayar di Awal",
        metodePembayaran: activePm.nama_metode,
        paymentMethodId: activePm.id,
        namaBank: activePm.bank || "BCA",
        totalBiaya: 693000,
        dibayar: 250000,
        nominalDibayarAwal: 250000,
        isPaymentVerified: false,
        statusPembayaran: "Kurang Bayar",
        paymentRecords: [
          {
            id: `pay-stale-${Date.now()}`,
            nominal: 250000,
            tanggal: "2026-11-22T02:10:00.000Z",
            metodePembayaran: activePm.nama_metode,
            paymentMethodId: activePm.id,
            statusVerifikasi: "MENUNGGU_BUKTI",
          },
        ],
      },
    });
    const invBefore = dbFinanceRepository.getInvoiceByOrderNo(created.orderNo)!;
    const stalePreVerifyRow = projectOrderToContractRow(created, invBefore, false);
    assert.strictEqual(stalePreVerifyRow.pendingPaymentAmount, 250000);
    assert.strictEqual(stalePreVerifyRow["Uang Masuk dari Konsumen"], 0);

    // Verify via real HTTP endpoint
    const resVerify = await fetch(`${baseUrl}/api/orders/${encodeURIComponent(created.orderNo)}/verify-payment`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${financeToken}`,
        "Idempotency-Key": crypto.randomUUID(),
      },
      body: JSON.stringify({
        confirmedAmount: 250000,
        paymentId: (invBefore as any).pendingPaymentMeta?.paymentId,
        buktiPembayaran: { fileName: "stale_prop_proof.jpg", fileType: "image", fileUrl: "/uploads/stale_prop_proof.jpg" },
      }),
    });
    assert.strictEqual(resVerify.status, 200);

    // Hydrate real ApiFinanceProvider against live test API to test normalizeInvoice() end-to-end
    setFrontendSessionRole("finance", "Finance Verifier");
    (globalThis as any).localStorage.setItem("auth_token", financeToken);
    permissionStore.hydrateSession("finance");
    const apiFinProvider = new ApiFinanceProvider(`${baseUrl}/api`);
    await apiFinProvider.initFromApi();
    const normalizedInv = apiFinProvider.getInvoiceByOrderNo(created.orderNo);
    assert.ok(normalizedInv, "ApiFinanceProvider must normalize & return canonical invoice");
    assert.strictEqual(normalizedInv.pendingPaid, 0, "normalizeInvoice() must preserve pendingPaid === 0");
    assert.strictEqual(normalizedInv.uangMasuk, 250000, "normalizeInvoice() must preserve uangMasuk === 250000");
    assert.strictEqual(normalizedInv.pendingPaymentMeta, undefined, "normalizeInvoice() must not invent pendingPaymentMeta");

    const verifiedDbOrder = dbOrderRepository.getByOrderNo(created.orderNo)!;
    try {
      (financeRepository as any).getInvoiceByOrderNo = (no: string) => apiFinProvider.getInvoiceByOrderNo(no);
      (orderRepository as any).getByOrderNo = (no: string) =>
        no === created.orderNo ? verifiedDbOrder : origGetByOrderNo(no);

      // Render using the STALE pre-verification row prop (NOT re-projected!)
      const htmlWithStaleItem = renderDetailHtml(stalePreVerifyRow);
      assert.ok(!htmlWithStaleItem.includes("Pembayaran Menunggu Verifikasi"), "Stale item prop must NOT keep pending banner after canonicalInvoice updates");
      assert.ok(!htmlWithStaleItem.includes("Menunggu Verifikasi ("), "Stale item prop must NOT keep pending badge after canonicalInvoice updates");
      assert.ok(!htmlWithStaleItem.includes('data-testid="verify-initial-payment-btn"'), "Stale item prop must NOT keep verify button after canonicalInvoice updates");
      assert.ok(htmlWithStaleItem.includes("Kurang Bayar"), "Status must update immediately to Kurang Bayar");
      assert.match(htmlWithStaleItem, /Uang Masuk<\/span><p[^>]*>Rp\s*250\.000<\/p>/, "Uang Masuk must immediately show Rp 250.000 despite stale item prop");
      assert.match(htmlWithStaleItem, /Sisa Tagihan<\/span><p[^>]*>Rp\s*443\.000<\/p>/, "Sisa Tagihan must immediately show Rp 443.000 despite stale item prop");
    } finally {
      (orderRepository as any).getByOrderNo = origGetByOrderNo;
      if (origGetInvByOrder) (financeRepository as any).getInvoiceByOrderNo = origGetInvByOrder;
      permissionStore.clearSession();
    }
  });
});
