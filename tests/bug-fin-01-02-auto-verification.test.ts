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
import {
  financeService,
  extractBackfillPaymentId,
} from "../server/src/services/financeService";
import { dbOrderRepository } from "../server/src/repositories/dbOrderRepository";
import { dbFinanceRepository } from "../server/src/repositories/dbFinanceRepository";
import { dbPaymentMethodRepository } from "../server/src/repositories/dbPaymentMethodRepository";
import { dbPermissionRepository } from "../server/src/repositories/dbPermissionRepository";
import { calculateCanonicalInvoiceTotals } from "../server/src/services/canonicalInvoiceCalculator";
import { generateToken, hashPassword } from "../server/src/utils/crypto";
import { orderStore } from "../src/app/data/orderStore";
import { financeStore } from "../src/app/data/financeStore";
import { permissionStore } from "../src/app/data/permissionStore";
import { orderRepository } from "../src/data/repositories/orderRepository";
import { financeRepository } from "../src/data/repositories/financeRepository";
import { ApiOrderProvider } from "../src/data/api/apiOrderProvider";
import { ApiFinanceProvider } from "../src/data/api/apiFinanceProvider";
import { projectOrderToContractRow } from "../src/app/data/penjualanContractData";
import { FinanceContent } from "../src/app/components/FinanceContent";

function startTestServer(): Promise<{ server: http.Server; baseUrl: string }> {
  return new Promise((resolve) => {
    const app = createApp();
    const server = http.createServer(app);
    server.keepAliveTimeout = 0;
    server.listen(0, "127.0.0.1", () => {
      const addr = server.address();
      const port = typeof addr === "object" && addr ? addr.port : 0;
      resolve({ server, baseUrl: `http://127.0.0.1:${port}` });
    });
  });
}

function setFrontendSessionRole(role: string, nama = "Finance Verifier") {
  (globalThis as any).localStorage.setItem(
    "auth_user",
    JSON.stringify({ userId: `usr-ui-${role}`, nama, role })
  );
  (globalThis as any).localStorage.setItem("auth_token", process.env.AUTH_TOKEN || "test-jwt");
  permissionStore.hydrateSession(role, { notify: false });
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

test("BUG-FIN-01 & BUG-FIN-02: Data Penjualan Auto-Verification, Ledger Consistency & Legacy Backfill Reconciliation", async (t) => {
  const prevAuthToken = process.env.AUTH_TOKEN;
  const { server, baseUrl } = await startTestServer();
  const db = getDb();

  dbPermissionRepository.resetToDefaults();

  const ensureUser = (email: string, nama: string, role: string, jabatan: string) => {
    const existing = db.prepare("SELECT id FROM users WHERE email = ?").get(email) as any;
    let userIdStr = existing ? `usr-${existing.id}` : "";
    if (!existing) {
      const { hash, salt } = hashPassword("Test123456!");
      const ins = db
        .prepare(
          `INSERT INTO users (email, password_hash, password_salt, nama, jabatan, role, status, created_at)
           VALUES (?, ?, ?, ?, ?, ?, 'Aktif', datetime('now'))`
        )
        .run(email, hash, salt, nama, jabatan, role);
      userIdStr = `usr-${ins.lastInsertRowid}`;
    }
    return {
      userId: userIdStr,
      nama,
      role,
      jabatan,
      token: generateToken({ userId: userIdStr, email, nama, role, jabatan }),
    };
  };

  const svpSession = ensureUser("svp@birojasa.com", "Admin Super (SVP)", "administrator", "SVP");
  const financeActor: any = {
    userId: svpSession.userId,
    employeeId: "EMP-0001",
    nama: svpSession.nama,
    role: "administrator",
    jabatan: "SVP",
  };
  process.env.AUTH_TOKEN = svpSession.token;
  setFrontendSessionRole("finance", "Finance Checker");

  const apiOrder = new ApiOrderProvider(`${baseUrl}/api`);
  await apiOrder.initFromApi();
  orderRepository.setProvider(apiOrder);

  const apiFinance = new ApiFinanceProvider(`${baseUrl}/api`);
  await apiFinance.initFromApi();
  financeRepository.setProvider(apiFinance);
  financeStore.syncFromRepository();

  const activePms = dbPaymentMethodRepository.getActive();
  assert.ok(activePms.length >= 1, "Isolated DB must contain at least one active payment method");
  const cashPm =
    activePms.find((pm) => /tunai|cash/i.test(pm.nama_metode || "")) || activePms[0];
  const bankPm =
    activePms.find((pm) => !/tunai|cash/i.test(pm.nama_metode || "")) || activePms[0];

  t.after(() => {
    process.env.AUTH_TOKEN = prevAuthToken;
    orderRepository.setProvider(new ApiOrderProvider());
    financeRepository.setProvider(new ApiFinanceProvider());
    server.close();
  });

  await t.test("T0 — extractBackfillPaymentId parses canonical & legacy BACKFILL keys fail-closed", () => {
    const uuid = "pay-ec488336-44e2-40ac-82fb-5060c40543ad";
    assert.strictEqual(
      extractBackfillPaymentId(`BACKFILL-INV-1126-006-${uuid}`, "INV-1126-006"),
      uuid
    );
    assert.strictEqual(
      extractBackfillPaymentId(`BACKFILL-INV-1126-006-PID-${uuid}`, "INV-1126-006"),
      uuid
    );
    assert.strictEqual(
      extractBackfillPaymentId(`BACKFILL-INV-1126-006-${uuid}-2026-11-19`, "INV-1126-006"),
      uuid
    );
    assert.strictEqual(
      extractBackfillPaymentId("BACKFILL-INV-1126-002-pay-1793863388376-2026-11-05T07:23:08.376Z", "INV-1126-002"),
      "pay-1793863388376"
    );
    assert.strictEqual(extractBackfillPaymentId("BACKFILL-INV-1126-006-INIT", "INV-1126-006"), undefined);
    assert.strictEqual(extractBackfillPaymentId("BACKFILL-INV-1126-006-DOC-DOC-123", "INV-1126-006"), undefined);
    assert.strictEqual(extractBackfillPaymentId("REQ-123-init-pay", "INV-1126-006"), undefined);
    // Strict invoice prefix match: mismatched invoiceNo MUST fail-closed and return undefined
    assert.strictEqual(
      extractBackfillPaymentId(`BACKFILL-INV-1126-006-${uuid}`, "INV-1126-999"),
      undefined
    );
    assert.strictEqual(
      extractBackfillPaymentId(`BACKFILL-INV-1126-006-${uuid}`, "INV-1126-006-A"),
      undefined
    );
  });

  await t.test("T1, T3, T4, T5, T12, T13 — Data Penjualan partial initial payment auto-verifies, posts Kas Kantor & invoice_payments, preserves sisa, and hides false Verifikasi Bayar Awal", async () => {
    const clientReqId = `REQ-FIN01-PARTIAL-${Date.now()}`;
    const created = await orderStore.addOrderFromContractAsync({
      clientRequestId: clientReqId,
      customer: "Mahesa Partial Contract",
      namaPemilik: "Mahesa",
      nopol: "B 7101 FIN",
      layanan: "Perpanjangan 1 Tahun",
      nomorHP: "081234567101",
      wilayahSamsatAsal: "Jakarta Timur",
      biayaSamsat: 1000000,
      biayaJasa: 250000,
      biayaAntarJemput: 50000,
      biayaLainnya: 0,
      totalEstimasi: 1300000,
      uangMasuk: 1000000,
      uangKeluar: 1000000,
      metodePembayaranMasuk: cashPm.nama_metode,
      paymentMethodIdMasuk: cashPm.id,
      bankUangMasuk: cashPm.bank || "",
      tanggalUangMasuk: "2026-11-19",
    });

    assert.ok(created && typeof created === "object" && created.orderNo, "Order must be created");
    const orderNo = created.orderNo;

    // Order payment JSON verified immediately
    assert.strictEqual(created.payment.isPaymentVerified, true);
    assert.strictEqual(created.payment.dibayar, 1000000);
    assert.strictEqual(created.payment.kurang, 300000);
    assert.strictEqual(created.payment.paymentRecords?.length, 1);
    assert.strictEqual(created.payment.paymentRecords?.[0]?.statusVerifikasi, "TERVERIFIKASI");
    assert.ok(created.payment.paymentRecords?.[0]?.kasKantorId);

    // Invoice persisted as PARTIAL with accurate sisa and zero pendingPaid
    const inv = dbFinanceRepository.getInvoiceByOrderNo(orderNo)!;
    assert.ok(inv, "Linked finance_invoices row must exist");
    assert.strictEqual(inv.status, "PARTIAL");
    assert.strictEqual(inv.dibayar, 1000000);
    assert.strictEqual((inv as any).uangMasuk, 1000000);
    assert.strictEqual(inv.sisa, 300000);
    assert.strictEqual((inv as any).pendingPaid, 0);
    assert.strictEqual(inv.profitStatus, "PENDING");
    // Proportional profit = 1,000,000 - round((1,000,000 / 1,300,000) * 1,000,000) = 230,769
    const expectedMatchedCogs = Math.min(1000000, Math.round((1000000 / 1300000) * 1000000));
    assert.strictEqual(inv.profit, 1000000 - expectedMatchedCogs);

    // Canonical invoice_payments & kas_kantor Debit entry exist 1:1
    const payRows = dbFinanceRepository.getPaymentsByOrderNo(orderNo);
    assert.strictEqual(payRows.length, 1);
    assert.strictEqual(payRows[0].status_verifikasi, "TERVERIFIKASI");
    assert.strictEqual(payRows[0].nominal, 1000000);
    assert.ok(payRows[0].payment_id?.startsWith("pay-"));
    assert.ok(payRows[0].kas_kantor_id);

    const kasRows = db.prepare("SELECT * FROM kas_kantor WHERE order_no = ?").all(orderNo) as any[];
    assert.strictEqual(kasRows.length, 1);
    assert.strictEqual(kasRows[0].status, "Debit");
    assert.strictEqual(kasRows[0].kategori, "PEMBAYARAN_INVOICE");
    assert.strictEqual(Number(kasRows[0].debit), 1000000);
    assert.strictEqual(kasRows[0].id, payRows[0].kas_kantor_id);

    // Data Penjualan projection shows Kurang Bayar WITHOUT "Menunggu Verifikasi"
    const contractRow = projectOrderToContractRow(created, inv, false);
    assert.strictEqual(contractRow["Uang Masuk dari Konsumen"], 1000000);
    assert.strictEqual(contractRow["Sisa Tagihan"], 300000);
    assert.strictEqual(contractRow["Status Pembayaran"], "Kurang Bayar");
    assert.strictEqual(contractRow.pendingPaymentAmount, 0);

    // Belum & Kurang Bayar shows the partial row WITHOUT Verifikasi Bayar Awal button
    await apiOrder.initFromApi();
    await apiFinance.initFromApi();
    financeStore.syncFromRepository();
    const belumList = financeStore.getBelumBayarList();
    const matchedBelum = belumList.find((b) => b.orderNo === orderNo);
    assert.ok(matchedBelum, "Partial Data Penjualan order must appear in Belum & Kurang Bayar due to sisa 300k");
    assert.strictEqual(matchedBelum.pendingPaymentAmount, 0);
    assert.strictEqual(matchedBelum.uangMasuk, 1000000);
    assert.strictEqual(matchedBelum.sisa, 300000);

    setFrontendSessionRole("finance", "Finance Checker");
    const belumHtml = renderBelumBayarHtml();
    assert.ok(belumHtml.includes("Mahesa Partial Contract"), "Partial row must render in Belum & Kurang Bayar");
    // Isolate row snippet around Mahesa Partial Contract and verify no verify button is rendered for it
    const rowIdx = belumHtml.indexOf("Mahesa Partial Contract");
    const trStart = belumHtml.lastIndexOf("<tr", rowIdx);
    const trEnd = belumHtml.indexOf("</tr>", rowIdx);
    const rowHtml = belumHtml.slice(trStart, trEnd);
    assert.ok(!rowHtml.includes('data-testid="row-verify-initial-payment"'), "Auto-verified partial Data Penjualan row must NOT display Verifikasi Bayar Awal");
    assert.ok(!rowHtml.includes("Menunggu Verifikasi:"), "Auto-verified partial row must NOT display Menunggu Verifikasi badge");

    // Settle remaining Rp 300.000 via a completed-process partial Data Penjualan order & verify PAID + REALIZED + 2nd Kas Kantor Debit
    const settleOrder = await orderStore.addOrderFromContractAsync({
      clientRequestId: `REQ-FIN01-PARTIAL-SETTLE-${Date.now()}`,
      customer: "Mahesa Partial Settle",
      namaPemilik: "Mahesa",
      nopol: "B 7102 FIN",
      layanan: "Perpanjangan 1 Tahun",
      nomorHP: "081234567102",
      wilayahSamsatAsal: "Jakarta Timur",
      biayaSamsat: 1000000,
      biayaJasa: 250000,
      biayaAntarJemput: 50000,
      biayaLainnya: 0,
      totalEstimasi: 1300000,
      uangMasuk: 1000000,
      uangKeluar: 1000000,
      statusPengerjaan: "Selesai",
      metodePembayaranMasuk: cashPm.nama_metode,
      paymentMethodIdMasuk: cashPm.id,
      bankUangMasuk: cashPm.bank || "",
      tanggalUangMasuk: "2026-11-19",
    });
    assert.ok(settleOrder && typeof settleOrder === "object" && settleOrder.orderNo);
    const settleInvBefore = dbFinanceRepository.getInvoiceByOrderNo(settleOrder.orderNo)!;
    assert.strictEqual(settleInvBefore.sisa, 300000);

    const settledInv = financeService.recordPayment(
      settleInvBefore.id,
      300000,
      {
        metodePembayaran: cashPm.nama_metode,
        paymentMethodId: cashPm.id,
        tanggal: "2026-11-20",
        autoVerify: true,
        catatan: "Pelunasan sisa partial",
      },
      undefined,
      financeActor,
      `IDEM-SETTLE-PARTIAL-${Date.now()}`
    );
    assert.strictEqual(settledInv.status, "PAID");
    assert.strictEqual(settledInv.dibayar, 1300000);
    assert.strictEqual(settledInv.sisa, 0);
    assert.strictEqual((settledInv as any).pendingPaid, 0);
    assert.strictEqual(settledInv.profit, 300000);
    assert.strictEqual(settledInv.profitStatus, "REALIZED");
    const kasAfterSettle = db.prepare("SELECT * FROM kas_kantor WHERE order_no = ? ORDER BY id ASC").all(settleOrder.orderNo) as any[];
    assert.strictEqual(kasAfterSettle.length, 2);
    assert.strictEqual(kasAfterSettle.reduce((s, r) => s + Number(r.debit || 0), 0), 1300000);
  });

  await t.test("T2, T3, T4, T6, T7, T13 — Data Penjualan full initial payment auto-verifies & idempotency retry produces zero duplicate payments or kas", async () => {
    const clientReqId = `REQ-FIN01-FULL-${Date.now()}`;
    const payload = {
      clientRequestId: clientReqId,
      customer: "Siti Full Contract",
      namaPemilik: "Siti",
      nopol: "B 7202 FIN",
      layanan: "Perpanjangan 1 Tahun",
      nomorHP: "081234567202",
      wilayahSamsatAsal: "Jakarta Timur",
      biayaSamsat: 500000,
      biayaJasa: 250000,
      biayaAntarJemput: 0,
      biayaLainnya: 0,
      totalEstimasi: 750000,
      uangMasuk: 750000,
      uangKeluar: 500000,
      metodePembayaranMasuk: bankPm.nama_metode,
      paymentMethodIdMasuk: bankPm.id,
      bankUangMasuk: bankPm.bank || "",
      tanggalUangMasuk: "2026-11-20",
    };

    const first = await orderStore.addOrderFromContractAsync(payload);
    assert.ok(first && typeof first === "object" && first.orderNo);

    // Retry exact same submission via addOrderFromContractAsync (same clientRequestId)
    const retry = await orderStore.addOrderFromContractAsync(payload);
    assert.ok(retry && typeof retry === "object");
    assert.strictEqual(retry.orderNo, first.orderNo, "Idempotent retry must return identical orderNo");

    // Verify 1 invoice, 1 invoice_payment, 1 kas_kantor Debit
    const inv = dbFinanceRepository.getInvoiceByOrderNo(first.orderNo)!;
    assert.strictEqual(inv.status, "PAID");
    assert.strictEqual(inv.dibayar, 750000);
    assert.strictEqual(inv.sisa, 0);
    assert.strictEqual((inv as any).pendingPaid, 0);
    assert.strictEqual(inv.profit, 250000);
    assert.strictEqual(inv.profitStatus, "REALIZED");

    const payRows = dbFinanceRepository.getPaymentsByOrderNo(first.orderNo);
    assert.strictEqual(payRows.length, 1, "Retry must NOT duplicate invoice_payments");
    assert.strictEqual(payRows[0].status_verifikasi, "TERVERIFIKASI");

    const kasRows = db.prepare("SELECT * FROM kas_kantor WHERE order_no = ?").all(first.orderNo) as any[];
    assert.strictEqual(kasRows.length, 1, "Retry must NOT duplicate kas_kantor Debit");
    assert.strictEqual(Number(kasRows[0].debit), 750000);
    assert.strictEqual(kasRows[0].kategori, "PEMBAYARAN_INVOICE");

    // Paid order must NOT appear in Belum & Kurang Bayar
    await apiOrder.initFromApi();
    await apiFinance.initFromApi();
    financeStore.syncFromRepository();
    const belumList = financeStore.getBelumBayarList();
    assert.strictEqual(belumList.find((b) => b.orderNo === first.orderNo), undefined);
  });

  await t.test("T8, T9, T12 — Legacy BACKFILL pending rows with payment_id = NULL are surgically reconciled without touching unrelated pending payments", async () => {
    // 1. Simulate INV-1126-006 scenario: order + invoice + VERIFIED payment + stale BACKFILL duplicate (payment_id = NULL) + SEPARATE unrelated pending payment
    const order = orderService.createOrder(
      {
        customer: "Adrian Backfill Reconcile",
        namaPemilik: "Adrian",
        nomorHP: "081234567303",
        layanan: "Perpanjangan 5 Tahun",
        serviceId: "svc-perp-5th",
        nopol: "B 7303 BF",
        wilayahSamsatAsal: "Jakarta Timur",
        samsatAsalId: "samsat-jakarta-timur",
        metodeLayanan: "Antar Jemput",
        pkb: 500000,
        swdkllj: 143000,
        biayaSamsat: 643000,
        biayaJasa: 500000,
        biayaAntarJemput: 50000,
        totalEstimasi: 1193000,
        payment: {
          tipePembayaran: "Bayar di Awal",
          metodePembayaran: bankPm.nama_metode,
          paymentMethodId: bankPm.id,
          totalBiaya: 1193000,
          dibayar: 600000,
          nominalDibayarAwal: 600000,
          isPaymentVerified: true,
        },
      },
      financeActor
    );

    const invBefore = dbFinanceRepository.getInvoiceByOrderNo(order.orderNo)!;
    const verifiedPay = dbFinanceRepository.getPaymentsByOrderNo(order.orderNo)[0];
    assert.ok(verifiedPay?.payment_id, "Verified initial payment must have canonical UUID");

    // Inject (a) stale BACKFILL pending duplicate matching verifiedPay.payment_id (payment_id = NULL)
    db.prepare(`
      INSERT INTO invoice_payments (
        payment_id, invoice_no, order_no, nominal, metode_pembayaran, tanggal_bayar, status_verifikasi,
        idempotency_key, catatan, created_at, is_void
      ) VALUES (NULL, ?, ?, 600000, ?, '2026-11-19', 'MENUNGGU_BUKTI', ?, 'Stale BACKFILL row', datetime('now'), 0)
    `).run(
      invBefore.invoiceNo,
      order.orderNo,
      bankPm.nama_metode,
      `BACKFILL-${invBefore.invoiceNo}-${verifiedPay.payment_id}`
    );

    // Inject (b) legitimate unrelated pending payment (e.g. second installment Pay-B) that must NOT be voided!
    const unrelatedPendingId = `pay-${crypto.randomUUID()}`;
    dbFinanceRepository.recordInvoicePayment({
      paymentId: unrelatedPendingId,
      invoiceNo: invBefore.invoiceNo,
      orderNo: order.orderNo,
      nominal: 593000,
      metodePembayaran: cashPm.nama_metode,
      tanggalBayar: "2026-11-19",
      statusVerifikasi: "MENUNGGU_VERIFIKASI",
      catatan: "Pelunasan tahap 2 menunggu verifikasi",
      metode_pembayaran_id: cashPm.id,
    });

    // Inject (c) unrelated legacy BACKFILL pending payment with different encoded ID that is NOT verified
    const unrelatedBackfillId = `pay-${crypto.randomUUID()}`;
    db.prepare(`
      INSERT INTO invoice_payments (
        payment_id, invoice_no, order_no, nominal, metode_pembayaran, tanggal_bayar, status_verifikasi,
        idempotency_key, catatan, created_at, is_void
      ) VALUES (NULL, ?, ?, 100000, ?, '2026-11-19', 'MENUNGGU_BUKTI', ?, 'Unrelated pending BACKFILL', datetime('now'), 0)
    `).run(
      invBefore.invoiceNo,
      order.orderNo,
      cashPm.nama_metode,
      `BACKFILL-${invBefore.invoiceNo}-${unrelatedBackfillId}`
    );

    // Canonical read calculation ALREADY suppresses the stale BACKFILL duplicate (pendingPaid = 593k + 100k = 693k)
    // while all 4 raw DB rows still exist until reconcileLegacyBackfillPaymentsForInvoice physically voids the stale duplicate.
    const rawCountBefore = (
      db.prepare("SELECT COUNT(*) as c FROM invoice_payments WHERE order_no = ? AND is_void = 0").get(order.orderNo) as any
    ).c;
    assert.strictEqual(rawCountBefore, 4);
    const readBeforeReconcile = dbFinanceRepository.getInvoiceByOrderNo(order.orderNo)!;
    assert.strictEqual((readBeforeReconcile as any).pendingPaid, 693000);

    // Reconcile idempotently
    const rec1 = financeService.reconcileLegacyBackfillPaymentsForInvoice(invBefore.invoiceNo, "SVP Reconciler");
    assert.strictEqual(rec1.reconciledIds.length, 1, "Only the single stale BACKFILL row matching verifiedPay must be voided");

    // Re-run reconciliation: 0 additional changes (strictly idempotent)
    const rec2 = financeService.reconcileLegacyBackfillPaymentsForInvoice(invBefore.invoiceNo, "SVP Reconciler");
    assert.strictEqual(rec2.reconciledIds.length, 0, "Second reconciliation run must be a no-op");

    const allPaysAfter = db
      .prepare("SELECT * FROM invoice_payments WHERE order_no = ? ORDER BY id ASC")
      .all(order.orderNo) as any[];
    const staleRow = allPaysAfter.find(
      (p) => p.idempotency_key === `BACKFILL-${invBefore.invoiceNo}-${verifiedPay.payment_id}`
    );
    const legitRow = allPaysAfter.find((p) => p.payment_id === unrelatedPendingId);
    const unrelatedBfRow = allPaysAfter.find(
      (p) => p.idempotency_key === `BACKFILL-${invBefore.invoiceNo}-${unrelatedBackfillId}`
    );

    assert.strictEqual(staleRow.is_void, 1);
    assert.strictEqual(staleRow.status_verifikasi, "VOID");
    assert.strictEqual(legitRow.is_void, 0, "Legitimate unrelated pending payment MUST NOT be voided");
    assert.strictEqual(legitRow.status_verifikasi, "MENUNGGU_VERIFIKASI");
    assert.strictEqual(unrelatedBfRow.is_void, 0, "Unverified BACKFILL payment MUST NOT be voided");

    assert.strictEqual((rec1.invoice as any).pendingPaid, 693000, "pendingPaid must exclude voided stale BACKFILL and retain 593k + 100k");

    // Also verify case where ONLY a BACKFILL row (payment_id = NULL) exists prior to verifyPayment -> verifyPayment updates it IN-PLACE
    const orderInPlace = orderService.createOrder(
      {
        customer: "Backfill InPlace Target",
        namaPemilik: "Budi",
        nomorHP: "081234567404",
        layanan: "Perpanjangan 1 Tahun",
        serviceId: "svc-perp-1th",
        nopol: "B 7404 BF",
        wilayahSamsatAsal: "Jakarta Timur",
        samsatAsalId: "samsat-jakarta-timur",
        metodeLayanan: "Antar Jemput",
        pkb: 400000,
        swdkllj: 143000,
        biayaSamsat: 543000,
        biayaJasa: 250000,
        totalEstimasi: 793000,
        payment: {
          tipePembayaran: "Bayar di Akhir",
          metodePembayaran: "",
          totalBiaya: 793000,
          dibayar: 0,
          isPaymentVerified: false,
        },
      },
      financeActor
    );
    const invInPlace = dbFinanceRepository.getInvoiceByOrderNo(orderInPlace.orderNo)!;
    const targetBackfillPayId = `pay-${crypto.randomUUID()}`;
    db.prepare(`
      INSERT INTO invoice_payments (
        payment_id, invoice_no, order_no, nominal, metode_pembayaran, tanggal_bayar, status_verifikasi,
        idempotency_key, catatan, created_at, is_void, metode_pembayaran_id
      ) VALUES (NULL, ?, ?, 793000, ?, '2026-11-19', 'MENUNGGU_BUKTI', ?, 'Legacy single BACKFILL pending', datetime('now'), 0, ?)
    `).run(
      invInPlace.invoiceNo,
      orderInPlace.orderNo,
      cashPm.nama_metode,
      `BACKFILL-${invInPlace.invoiceNo}-${targetBackfillPayId}`,
      cashPm.id
    );

    const verifRes = financeService.verifyPayment({
      orderNo: orderInPlace.orderNo,
      paymentId: targetBackfillPayId,
      confirmedAmount: 793000,
      proofPayload: { fileName: "struk_bf.jpg", fileUrl: "/uploads/struk_bf.jpg" },
      user: financeActor,
      idempotencyKey: `IDEM-BF-INPLACE-${Date.now()}`,
    });
    assert.strictEqual(verifRes.invoice.status, "PAID");
    assert.strictEqual((verifRes.invoice as any).pendingPaid, 0);
    const rowsInPlace = dbFinanceRepository.getPaymentsByOrderNo(orderInPlace.orderNo);
    assert.strictEqual(rowsInPlace.length, 1, "Legacy BACKFILL row must be updated in-place without inserting duplicate row");
    assert.strictEqual(rowsInPlace[0].payment_id, targetBackfillPayId);
    assert.strictEqual(rowsInPlace[0].status_verifikasi, "TERVERIFIKASI");
    assert.ok(rowsInPlace[0].kas_kantor_id);

    // AndBelum & Kurang Bayar no longer shows verify button for invInPlace
    await apiOrder.initFromApi();
    await apiFinance.initFromApi();
    financeStore.syncFromRepository();
    const belumAfter = financeStore.getBelumBayarList();
    assert.strictEqual(belumAfter.find((b) => b.orderNo === orderInPlace.orderNo), undefined);
  });

  await t.test("T10, T11, T12 — FIN-E Policy Update: Buat Order (Bayar di Awal) via HTTP auto-verifies initial payment while direct manual fixture & unpaid Customer Web stay unverified", async () => {
    const adminSession = ensureUser("admin.fina.auto@test.local", "Admin BuatOrder", "admin", "ADMIN");
    // 1. Buat Order (Bayar di Awal via POST /api/orders with authorized admin having buat-order.manage) auto-verifies
    const boHttpRes = await fetch(`${baseUrl}/api/orders`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${adminSession.token}`,
      },
      body: JSON.stringify({
        customer: "Pelanggan Buat Order AutoVerify",
        namaPemilik: "Pemilik BO",
        nomorHP: "081234567505",
        layanan: "Perpanjangan 1 Tahun",
        serviceId: "svc-perp-1th",
        wilayahSamsatAsal: "Jakarta Timur",
        samsatAsalId: "samsat-jakarta-timur",
        metodeLayanan: "Datang Langsung",
        nopol: "B 7505 AUT",
        biayaJasa: 250000,
        pkb: 300000,
        swdkllj: 143000,
        biayaSamsat: 443000,
        totalEstimasi: 693000,
        payment: {
          tipePembayaran: "Bayar di Awal",
          metodePembayaran: bankPm.nama_metode,
          paymentMethodId: bankPm.id,
          totalBiaya: 693000,
          dibayar: 300000,
          nominalDibayarAwal: 300000,
          isPaymentVerified: true,
          statusPembayaran: "Kurang Bayar",
          paymentRecords: [
            {
              id: `pay-bo-${Date.now()}`,
              nominal: 300000,
              tanggal: "2026-11-22T03:00:00.000Z",
              metodePembayaran: bankPm.nama_metode,
              statusVerifikasi: "TERVERIFIKASI",
            },
          ],
        },
      }),
    });
    const boBody = (await boHttpRes.json()) as any;
    assert.strictEqual(boHttpRes.status, 201, `Expected 201 from POST /api/orders, got ${boHttpRes.status}: ${JSON.stringify(boBody)}`);
    const buatOrder = boBody.data;
    assert.strictEqual(buatOrder.payment.isPaymentVerified, true);

    const invBo = dbFinanceRepository.getInvoiceByOrderNo(buatOrder.orderNo)!;
    assert.strictEqual(invBo.dibayar, 300000);
    assert.strictEqual((invBo as any).pendingPaid, 0);
    assert.strictEqual(invBo.status, "PARTIAL");
    assert.strictEqual(
      (db.prepare("SELECT COUNT(*) as c FROM kas_kantor WHERE order_no = ? AND status = 'Debit'").get(buatOrder.orderNo) as any).c,
      1
    );

    // 2. Customer Web public order without nominal & proof via POST /api/public/orders remains unpaid with Rp 0
    const svc = db.prepare("SELECT id, nama_layanan FROM services WHERE status_aktif = 1 LIMIT 1").get() as any;
    const publicRes = await fetch(`${baseUrl}/api/public/orders`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        customer: "Pelanggan Customer Web",
        namaPemilik: "Pemilik Web",
        nomorHP: "081234567606",
        layanan: svc?.nama_layanan || "Perpanjangan 1 Tahun",
        serviceId: svc?.id || "svc-perp-1th",
        nopol: "B 7606 WEB",
        jenisKendaraan: "Mobil",
        wilayahSamsatAsal: "Jakarta Timur",
        samsatAsalId: "samsat-jakarta-timur",
        metodeLayanan: "Antar Jemput",
        tipePembayaran: "Bayar di Awal",
        paymentMethodId: bankPm.id,
        metodePembayaran: bankPm.nama_metode,
        alamatPenjemputan: {
          kota: "Jakarta Timur",
          kecamatan: "Matraman",
          kelurahan: "Pisangan Baru",
          detail: "Jl. Customer Web No. 1",
          rtRw: "001/002",
          nomor: "1",
          landmark: "Dekat Sekolah",
        },
        clientRequestId: `WEB-REQ-${Date.now()}`,
      }),
    });
    const publicBody = (await publicRes.json()) as any;
    assert.ok(publicRes.status === 200 || publicRes.status === 201, `Expected 200/201 from public order API, got ${publicRes.status}: ${JSON.stringify(publicBody)}`);
    const webOrderNo = publicBody.data?.orderNo;
    assert.ok(webOrderNo, "Public order must return orderNo");
    const webOrder = dbOrderRepository.getByOrderNo(webOrderNo)!;
    assert.strictEqual(webOrder.payment.isPaymentVerified, false, "Customer Web order without submitted nominal & proof must stay unverified");
    const webInv = dbFinanceRepository.getInvoiceByOrderNo(webOrderNo)!;
    assert.strictEqual(webInv.dibayar, 0);
    assert.strictEqual(
      (db.prepare("SELECT COUNT(*) as c FROM kas_kantor WHERE order_no = ?").get(webOrderNo) as any).c,
      0
    );

    // 3. Subsequent unverified payment (pelunasan lanjutan) MUST still show Verifikasi Bayar Awal / pending badge in Belum & Kurang Bayar
    const subOrder = orderService.createOrder(
      {
        customer: "Pelanggan Subsequent Pending",
        namaPemilik: "Pemilik Sub",
        nomorHP: "081234567509",
        layanan: "Perpanjangan 1 Tahun",
        serviceId: "svc-perp-1th",
        nopol: "B 7509 SUB",
        biayaJasa: 250000,
        pkb: 300000,
        swdkllj: 143000,
        biayaSamsat: 443000,
        totalEstimasi: 693000,
        payment: {
          tipePembayaran: "Bayar di Awal",
          metodePembayaran: bankPm.nama_metode,
          paymentMethodId: bankPm.id,
          totalBiaya: 693000,
          dibayar: 300000,
          nominalDibayarAwal: 300000,
          isPaymentVerified: true,
        },
      },
      financeActor
    );
    const subInv = dbFinanceRepository.getInvoiceByOrderNo(subOrder.orderNo)!;
    const subRowJson = JSON.parse(
      (db.prepare("SELECT data_json FROM orders WHERE order_no = ?").get(subOrder.orderNo) as any).data_json
    );
    subRowJson.currentStep = 7;
    subRowJson.stage5CostVerified = true;
    subRowJson.isCostVerified = true;
    subRowJson.finalCost = 693000;
    subRowJson.approvedBySpv = true;
    db.prepare("UPDATE orders SET current_step = 7, data_json = ? WHERE order_no = ?").run(
      JSON.stringify(subRowJson),
      subOrder.orderNo
    );
    financeService.recordPayment(
      subInv.id,
      393000,
      {
        paymentMethod: bankPm.nama_metode,
        paymentMethodId: bankPm.id,
        fileName: "lunas.jpg",
        fileUrl: "/uploads/lunas.jpg",
      },
      financeActor
    );

    await apiOrder.initFromApi();
    await apiFinance.initFromApi();
    financeStore.syncFromRepository();
    const belumListNow = financeStore.getBelumBayarList();
    const subBelum = belumListNow.find((b) => b.orderNo === subOrder.orderNo);
    assert.ok(subBelum, `Order ${subOrder.orderNo} must appear in getBelumBayarList`);
    setFrontendSessionRole("finance", "Finance Checker");
    const belumHtml = renderBelumBayarHtml();
    const subIdx = belumHtml.indexOf("Pelanggan Subsequent Pending");
    assert.ok(subIdx !== -1, "Order with subsequent pending payment must appear in Belum & Kurang Bayar");
    const trStart = belumHtml.lastIndexOf("<tr", subIdx);
    const trEnd = belumHtml.indexOf("</tr>", subIdx);
    const subRowHtml = belumHtml.slice(trStart, trEnd);
    assert.ok(subRowHtml.includes('data-testid="row-verify-initial-payment"'), "Subsequent pending payment MUST show verify button");
    assert.ok(subRowHtml.includes("Menunggu Verifikasi:"), "Subsequent pending payment MUST show Menunggu Verifikasi badge");
  });

  await t.test("T14 (HIGH-1 RBAC) — Authorized admin with buat-order.manage succeeds on /api/orders; messenger/unauthorized role still rejected 403; pure Finance role & SVP succeed on /finance/penjualan; tampered public payload rejected", async () => {
    const adminSession = ensureUser("admin.fina.rbac@test.local", "Admin Operasional", "admin", "ADMIN");
    const finSession = ensureUser("finance.fina.rbac@test.local", "Finance Staff", "finance", "FINANCE");
    const msgSession = ensureUser("messenger.fina.rbac@test.local", "Messenger Staff", "messenger", "MESSENGER");

    // 1. Messenger / non-permitted role trying POST /api/orders -> 403
    const ordersBefore = (db.prepare("SELECT COUNT(*) as c FROM orders").get() as any).c;
    const kasBefore = (db.prepare("SELECT COUNT(*) as c FROM kas_kantor").get() as any).c;

    const msgOrderRes = await fetch(`${baseUrl}/api/orders`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${msgSession.token}`,
      },
      body: JSON.stringify({
        customer: "Messenger Forged AutoVerify",
        namaPemilik: "Pemilik Forged",
        nomorHP: "081234567701",
        layanan: "Perpanjangan 1 Tahun",
        serviceId: "svc-perp-1th",
        nopol: "B 7701 FRG",
        wilayahSamsatAsal: "Jakarta Timur",
        biayaJasa: 250000,
        biayaSamsat: 500000,
        totalEstimasi: 750000,
        payment: {
          tipePembayaran: "Bayar di Awal",
          metodePembayaran: cashPm.nama_metode,
          paymentMethodId: cashPm.id,
          totalBiaya: 750000,
          dibayar: 750000,
          isPaymentVerified: true,
        },
      }),
    });
    assert.strictEqual(msgOrderRes.status, 403, "Messenger attempting POST /api/orders must get 403");
    assert.strictEqual((db.prepare("SELECT COUNT(*) as c FROM orders").get() as any).c, ordersBefore);
    assert.strictEqual((db.prepare("SELECT COUNT(*) as c FROM kas_kantor").get() as any).c, kasBefore);

    // 2. Unauthorized admin (without finance-penjualan.manage) tries POST /api/finance/penjualan -> 403
    const adminSalesRes = await fetch(`${baseUrl}/api/finance/penjualan`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${adminSession.token}`,
      },
      body: JSON.stringify({
        customer: "Admin Blocked Penjualan",
        namaPemilik: "Pemilik",
        nomorHP: "081234567702",
        layanan: "Perpanjangan 1 Tahun",
        serviceId: "svc-perp-1th",
        nopol: "B 7702 FRG",
        totalEstimasi: 750000,
        biayaJasa: 250000,
        biayaSamsat: 500000,
      }),
    });
    assert.strictEqual(adminSalesRes.status, 403, "Default admin lacks finance-penjualan.manage and must get 403 on POST /api/finance/penjualan");

    // 3. Pure Finance role calling POST /api/orders still gets 403 (buat-order.manage = false)
    const finOrdersRes = await fetch(`${baseUrl}/api/orders`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${finSession.token}`,
      },
      body: JSON.stringify({
        customer: "Finance Blocked BuatOrder",
        namaPemilik: "Pemilik",
        nomorHP: "081234567703",
        layanan: "Perpanjangan 1 Tahun",
        serviceId: "svc-perp-1th",
        nopol: "B 7703 FIN",
        totalEstimasi: 750000,
      }),
    });
    assert.strictEqual(finOrdersRes.status, 403, "Pure Finance role lacks buat-order.manage on POST /api/orders");

    // 4. Pure Finance role creating Data Penjualan via orderStore.addOrderFromContractAsync -> POST /api/finance/penjualan succeeds & auto-verifies
    process.env.AUTH_TOKEN = finSession.token;
    try {
      const finSalesCreated = await orderStore.addOrderFromContractAsync({
        clientRequestId: `REQ-FIN-ROLE-${Date.now()}`,
        customer: "Finance Role AutoVerify",
        namaPemilik: "Pemilik FR",
        nopol: "B 7704 FIN",
        layanan: "Perpanjangan 1 Tahun",
        nomorHP: "081234567704",
        wilayahSamsatAsal: "Jakarta Timur",
        biayaSamsat: 500000,
        biayaJasa: 250000,
        totalEstimasi: 750000,
        uangMasuk: 400000,
        uangKeluar: 500000,
        metodePembayaranMasuk: bankPm.nama_metode,
        paymentMethodIdMasuk: bankPm.id,
      });
      assert.ok(finSalesCreated && typeof finSalesCreated === "object" && finSalesCreated.orderNo);
      assert.strictEqual(finSalesCreated.payment.isPaymentVerified, true);
      const finInv = dbFinanceRepository.getInvoiceByOrderNo(finSalesCreated.orderNo)!;
      assert.strictEqual(finInv.status, "PARTIAL");
      assert.strictEqual(finInv.dibayar, 400000);
      assert.strictEqual(finInv.sisa, 350000);
      assert.strictEqual((finInv as any).pendingPaid, 0);
      const finKas = db.prepare("SELECT * FROM kas_kantor WHERE order_no = ?").all(finSalesCreated.orderNo) as any[];
      assert.strictEqual(finKas.length, 1);
      assert.strictEqual(Number(finKas[0].debit), 400000);
    } finally {
      process.env.AUTH_TOKEN = svpSession.token;
    }

    // 5. Customer Web tampered payload attempting isPaymentVerified: true & dibayar: 999999 WITHOUT proof document is rejected 400 with 0 DB mutations
    const svc = db.prepare("SELECT id, nama_layanan FROM services WHERE status_aktif = 1 LIMIT 1").get() as any;
    const ordersBeforeTamper = (db.prepare("SELECT COUNT(*) as c FROM orders").get() as any).c;
    const kasBeforeTamper = (db.prepare("SELECT COUNT(*) as c FROM kas_kantor").get() as any).c;
    const tamperedWebRes = await fetch(`${baseUrl}/api/public/orders`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        customer: "Customer Web Tamper Test",
        namaPemilik: "Pemilik Tamper",
        nomorHP: "081234567705",
        layanan: svc?.nama_layanan || "Perpanjangan 1 Tahun",
        serviceId: svc?.id || "svc-perp-1th",
        nopol: "B 7705 WEB",
        jenisKendaraan: "Mobil",
        wilayahSamsatAsal: "Jakarta Timur",
        samsatAsalId: "samsat-jakarta-timur",
        metodeLayanan: "Antar Jemput",
        tipePembayaran: "Bayar di Awal",
        paymentMethodId: bankPm.id,
        metodePembayaran: bankPm.nama_metode,
        isPaymentVerified: true,
        payment: { isPaymentVerified: true, dibayar: 999999 },
        alamatPenjemputan: {
          kota: "Jakarta Timur",
          kecamatan: "Matraman",
          kelurahan: "Pisangan Baru",
          detail: "Jl. Customer Web Tamper",
          rtRw: "001/002",
          nomor: "2",
          landmark: "Dekat Masjid",
        },
        clientRequestId: `WEB-TAMPER-${Date.now()}`,
      }),
    });
    assert.strictEqual(tamperedWebRes.status, 403, "Customer Web sending forged isPaymentVerified: true must be rejected 403");
    assert.strictEqual((db.prepare("SELECT COUNT(*) as c FROM orders").get() as any).c, ordersBeforeTamper);
    assert.strictEqual((db.prepare("SELECT COUNT(*) as c FROM kas_kantor").get() as any).c, kasBeforeTamper);

    // 6. Direct service call as public customer role attempting isPaymentVerified: true is unconditionally rejected 403
    assert.throws(
      () =>
        orderService.createOrderWithIdempotency(
          {
            customer: "Direct Public Forgery",
            nomorHP: "081234567706",
            layanan: "Perpanjangan 1 Tahun",
            nopol: "B 7706 PUB",
            biayaJasa: 250000,
            biayaSamsat: 500000,
            totalEstimasi: 750000,
            payment: { dibayar: 750000, totalBiaya: 750000, isPaymentVerified: true },
          },
          { userId: "usr-public-web", nama: "Public API", role: "customer", jabatan: "Customer" } as any
        ),
      (err: any) => err.statusCode === 403 && err.code === "UNAUTHORIZED_PAYMENT_VERIFICATION"
    );
  });

  await t.test("T15 (HIGH-2) — Pre-existing verified invoice with duplicate BACKFILL pending row (INV-1126-006 pattern) excludes duplicate cleanly on canonical read without mutating unrelated pending rows", async () => {
    const order = orderService.createOrder(
      {
        customer: "Adrian PreExisting Backfill",
        namaPemilik: "Adrian",
        nomorHP: "081234567801",
        layanan: "Perpanjangan 5 Tahun",
        serviceId: "svc-perp-5th",
        nopol: "B 7801 BF6",
        wilayahSamsatAsal: "Jakarta Timur",
        samsatAsalId: "samsat-jakarta-timur",
        pkb: 80000,
        swdkllj: 0,
        biayaSamsat: 80000,
        biayaJasa: 500000,
        biayaAntarJemput: 50000,
        totalEstimasi: 630000,
        payment: {
          tipePembayaran: "Bayar di Awal",
          metodePembayaran: bankPm.nama_metode,
          paymentMethodId: bankPm.id,
          totalBiaya: 630000,
          dibayar: 6300000,
          nominalDibayarAwal: 6300000,
          isPaymentVerified: true,
        },
      },
      financeActor
    );
    const inv = dbFinanceRepository.getInvoiceByOrderNo(order.orderNo)!;
    const verifiedPay = dbFinanceRepository.getPaymentsByOrderNo(order.orderNo)[0];
    assert.ok(verifiedPay?.payment_id);

    // Inject pre-existing legacy BACKFILL duplicate (payment_id = NULL, MENUNGGU_BUKTI) simulating INV-1126-006
    db.prepare(`
      INSERT INTO invoice_payments (
        payment_id, invoice_no, order_no, nominal, metode_pembayaran, tanggal_bayar, status_verifikasi,
        idempotency_key, catatan, created_at, is_void
      ) VALUES (NULL, ?, ?, 6300000, ?, '2026-11-19', 'MENUNGGU_BUKTI', ?, 'Legacy BACKFILL dup INV-1126-006', datetime('now'), 0)
    `).run(
      inv.invoiceNo,
      order.orderNo,
      bankPm.nama_metode,
      `BACKFILL-${inv.invoiceNo}-${verifiedPay.payment_id}`
    );

    // Read-side API & canonical projection WITHOUT calling reconcileLegacyBackfillPaymentsForInvoice
    const readInv = dbFinanceRepository.getInvoiceByOrderNo(order.orderNo)!;
    assert.strictEqual(readInv.status, "OVERPAID");
    assert.strictEqual(readInv.dibayar, 6300000);
    assert.strictEqual((readInv as any).pendingPaid, 0, "Canonical calculator must exclude superseded BACKFILL duplicate");
    assert.strictEqual((readInv as any).pendingPaymentMeta, undefined);

    const row = projectOrderToContractRow(order, readInv, false);
    assert.strictEqual(row.pendingPaymentAmount, 0);

    await apiOrder.initFromApi();
    await apiFinance.initFromApi();
    financeStore.syncFromRepository();
    const belumList = financeStore.getBelumBayarList();
    assert.strictEqual(belumList.find((b) => b.orderNo === order.orderNo), undefined, "Overpaid order with superseded BACKFILL duplicate must not appear in Belum & Kurang Bayar");

    // Reconciling twice is idempotent and preserves single kas_kantor Debit
    const recA = financeService.reconcileLegacyBackfillPaymentsForInvoice(inv.invoiceNo, "SVP");
    const recB = financeService.reconcileLegacyBackfillPaymentsForInvoice(inv.invoiceNo, "SVP");
    assert.strictEqual(recA.reconciledIds.length, 1);
    assert.strictEqual(recB.reconciledIds.length, 0);
    assert.strictEqual((db.prepare("SELECT COUNT(*) as c FROM kas_kantor WHERE order_no = ?").get(order.orderNo) as any).c, 1);
  });

  await t.test("T16 (MEDIUM-1) — Rejects negative, NaN/Infinity, and snapshot-mismatched amounts; preserves explicit zero total, zero payment, and overpayment", async () => {
    const baseInput = {
      customer: "Validation Guard Client",
      nomorHP: "081234567901",
      layanan: "Perpanjangan 1 Tahun",
      serviceId: "svc-perp-1th",
      nopol: "B 7901 VAL",
      biayaJasa: 250000,
      biayaSamsat: 500000,
      totalEstimasi: 750000,
    };

    // 1. Negative payment.dibayar -> 400 VALIDATION_ERROR
    assert.throws(
      () =>
        orderService.createOrder(
          { ...baseInput, payment: { dibayar: -50000, totalBiaya: 750000, isPaymentVerified: true } },
          financeActor
        ),
      (err: any) => err.statusCode === 400 && err.code === "VALIDATION_ERROR"
    );

    // 2. Negative nominalDibayarAwal -> 400 VALIDATION_ERROR
    assert.throws(
      () =>
        orderService.createOrder(
          { ...baseInput, payment: { dibayar: 0, nominalDibayarAwal: -1000, totalBiaya: 750000 } },
          financeActor
        ),
      (err: any) => err.statusCode === 400 && err.code === "VALIDATION_ERROR"
    );

    // 3. NaN / Infinity nominal -> 400 VALIDATION_ERROR
    assert.throws(
      () =>
        orderService.createOrder(
          { ...baseInput, payment: { dibayar: Infinity, totalBiaya: 750000 } },
          financeActor
        ),
      (err: any) => err.statusCode === 400 && err.code === "VALIDATION_ERROR"
    );

    // 4. Negative paymentRecords[0].nominal -> 400 VALIDATION_ERROR
    assert.throws(
      () =>
        orderService.createOrder(
          {
            ...baseInput,
            payment: {
              dibayar: 100000,
              totalBiaya: 750000,
              paymentRecords: [{ id: "pay-neg", nominal: -100 }],
            },
          },
          financeActor
        ),
      (err: any) => err.statusCode === 400 && err.code === "VALIDATION_ERROR"
    );

    // 5. Snapshot mismatch payment.dibayar vs paymentRecords[0].nominal -> 400 VALIDATION_ERROR
    assert.throws(
      () =>
        orderService.createOrder(
          {
            ...baseInput,
            payment: {
              dibayar: 500000,
              totalBiaya: 750000,
              isPaymentVerified: true,
              paymentRecords: [{ id: "pay-mis", nominal: 200000 }],
            },
          },
          financeActor
        ),
      (err: any) => err.statusCode === 400 && err.code === "VALIDATION_ERROR"
    );

    // 6. Explicit totalEstimasi: 0 preserved in orderStore buildContractOrderPayload
    orderRepository.setProvider(new ApiOrderProvider());
    const zeroEstOrder = orderStore.addOrderFromContract({
      customer: "Promo Zero Total",
      nopol: "B 7902 ZRO",
      layanan: "Perpanjangan 1 Tahun",
      totalEstimasi: 0,
      uangMasuk: 100000,
      isExplicitZero: true,
    });
    orderRepository.setProvider(apiOrder);
    assert.ok(zeroEstOrder && typeof zeroEstOrder === "object");
    assert.strictEqual(zeroEstOrder.totalEstimasi, 0, "Explicit totalEstimasi: 0 must NOT be replaced by uangMasuk");
    assert.strictEqual(zeroEstOrder.payment.totalBiaya, 0);
    assert.strictEqual(zeroEstOrder.payment.overpayment, 100000);

    // 7. Zero payment in Data Penjualan remains UNPAID and unverified
    const zeroPaidOrder = await orderStore.addOrderFromContractAsync({
      clientRequestId: `REQ-FIN01-ZEROPAY-${Date.now()}`,
      customer: "Unpaid Contract Client",
      namaPemilik: "Unpaid",
      nopol: "B 7903 UNP",
      layanan: "Perpanjangan 1 Tahun",
      nomorHP: "081234567903",
      biayaSamsat: 500000,
      biayaJasa: 250000,
      totalEstimasi: 750000,
      uangMasuk: 0,
    });
    assert.ok(zeroPaidOrder && typeof zeroPaidOrder === "object");
    assert.strictEqual(zeroPaidOrder.payment.isPaymentVerified, false);
    const zeroInv = dbFinanceRepository.getInvoiceByOrderNo(zeroPaidOrder.orderNo)!;
    assert.strictEqual(zeroInv.status, "UNPAID");
    assert.strictEqual(zeroInv.dibayar, 0);
    assert.strictEqual((zeroInv as any).pendingPaid, 0);
    assert.strictEqual((db.prepare("SELECT COUNT(*) as c FROM kas_kantor WHERE order_no = ?").get(zeroPaidOrder.orderNo) as any).c, 0);

    // 8. Overpayment in Data Penjualan auto-verifies cleanly with overpayment + profit cap + kas Debit
    const overpaidContract = await orderStore.addOrderFromContractAsync({
      clientRequestId: `REQ-FIN01-OVERPAY-${Date.now()}`,
      customer: "Overpay Contract Client",
      namaPemilik: "Overpay",
      nopol: "B 7904 OVP",
      layanan: "Perpanjangan 1 Tahun",
      nomorHP: "081234567904",
      biayaSamsat: 450000,
      biayaJasa: 250000,
      totalEstimasi: 700000,
      uangMasuk: 1000000,
      uangKeluar: 450000,
      metodePembayaranMasuk: bankPm.nama_metode,
      paymentMethodIdMasuk: bankPm.id,
    });
    assert.ok(overpaidContract && typeof overpaidContract === "object");
    const overInv = dbFinanceRepository.getInvoiceByOrderNo(overpaidContract.orderNo)!;
    assert.strictEqual(overInv.status, "OVERPAID");
    assert.strictEqual(overInv.dibayar, 1000000);
    assert.strictEqual(overInv.sisa, 0);
    assert.strictEqual((overInv as any).overpayment, 300000);
    assert.strictEqual((overInv as any).pendingPaid, 0);
    assert.strictEqual(overInv.refundStatus, "PENDING");
    assert.strictEqual(overInv.profit, 250000, "Profit must cap at recognized revenue (700k - 450k COGS)");
    assert.strictEqual(overInv.profitStatus, "REALIZED");
    const overKas = db.prepare("SELECT * FROM kas_kantor WHERE order_no = ?").all(overpaidContract.orderNo) as any[];
    assert.strictEqual(overKas.length, 1);
    assert.strictEqual(Number(overKas[0].debit), 1000000);
  });

  await t.test("T17 & T18 (MEDIUM-2 & Atomicity) — Numeric row ID collision returns controlled 400 without duplicate Kas Debit, and intermediate failure rolls back invoice + Kas cleanly", () => {
    // T17: Numeric row ID verification on BACKFILL row colliding with verified sibling -> controlled 400 PAYMENT_ALREADY_VERIFIED
    const ord = orderService.createOrder(
      {
        customer: "Numeric Collision Guard",
        namaPemilik: "Collision",
        nomorHP: "081234568001",
        layanan: "Perpanjangan 1 Tahun",
        serviceId: "svc-perp-1th",
        nopol: "B 8001 COL",
        pkb: 500000,
        swdkllj: 0,
        biayaSamsat: 500000,
        biayaJasa: 250000,
        totalEstimasi: 750000,
        payment: {
          tipePembayaran: "Bayar di Awal",
          metodePembayaran: cashPm.nama_metode,
          paymentMethodId: cashPm.id,
          totalBiaya: 750000,
          dibayar: 750000,
          isPaymentVerified: true,
        },
      },
      financeActor
    );
    const inv = dbFinanceRepository.getInvoiceByOrderNo(ord.orderNo)!;
    const verifiedPay = dbFinanceRepository.getPaymentsByOrderNo(ord.orderNo)[0];
    const bfInsert = db.prepare(`
      INSERT INTO invoice_payments (
        payment_id, invoice_no, order_no, nominal, metode_pembayaran, tanggal_bayar, status_verifikasi,
        idempotency_key, catatan, created_at, is_void
      ) VALUES (NULL, ?, ?, 750000, ?, '2026-11-19', 'MENUNGGU_BUKTI', ?, 'Duplicate BACKFILL sibling', datetime('now'), 0)
    `).run(
      inv.invoiceNo,
      ord.orderNo,
      cashPm.nama_metode,
      `BACKFILL-${inv.invoiceNo}-${verifiedPay.payment_id}`
    );

    const kasCountBefore = (db.prepare("SELECT COUNT(*) as c FROM kas_kantor WHERE order_no = ?").get(ord.orderNo) as any).c;
    assert.strictEqual(kasCountBefore, 1);

    assert.throws(
      () =>
        financeService.verifyPayment({
          orderNo: ord.orderNo,
          paymentId: String(bfInsert.lastInsertRowid),
          confirmedAmount: 750000,
          proofPayload: { fileName: "dup.jpg", fileUrl: "/uploads/dup.jpg" },
          user: financeActor,
        }),
      (err: any) => err.statusCode === 400 && err.code === "PAYMENT_ALREADY_VERIFIED"
    );

    const kasCountAfter = (db.prepare("SELECT COUNT(*) as c FROM kas_kantor WHERE order_no = ?").get(ord.orderNo) as any).c;
    assert.strictEqual(kasCountAfter, 1, "Failed duplicate numeric-ID verification must NOT insert duplicate Kas Kantor entry");

    // T18: Failure injection midway through createOrderWithIdempotency rolls back order, invoice, and Kas Kantor atomically
    const origRecordInvoicePayment = dbFinanceRepository.recordInvoicePayment.bind(dbFinanceRepository);
    const rollbackNopol = "B 8002 RBK";
    const kasTotalBefore = (db.prepare("SELECT COUNT(*) as c FROM kas_kantor").get() as any).c;
    const invTotalBefore = (db.prepare("SELECT COUNT(*) as c FROM finance_invoices").get() as any).c;
    (dbFinanceRepository as any).recordInvoicePayment = () => {
      throw new Error("INJECTED_MIDWAY_PAYMENT_FAILURE");
    };
    try {
      assert.throws(
        () =>
          orderService.createOrder(
            {
              customer: "Atomic Rollback Check",
              namaPemilik: "Rollback",
              nomorHP: "081234568002",
              layanan: "Perpanjangan 1 Tahun",
              serviceId: "svc-perp-1th",
              nopol: rollbackNopol,
              biayaSamsat: 500000,
              biayaJasa: 250000,
              totalEstimasi: 750000,
              payment: {
                tipePembayaran: "Bayar di Awal",
                metodePembayaran: cashPm.nama_metode,
                paymentMethodId: cashPm.id,
                totalBiaya: 750000,
                dibayar: 750000,
                isPaymentVerified: true,
              },
            },
            financeActor
          ),
        /INJECTED_MIDWAY_PAYMENT_FAILURE/
      );
    } finally {
      (dbFinanceRepository as any).recordInvoicePayment = origRecordInvoicePayment;
    }
    assert.strictEqual(db.prepare("SELECT COUNT(*) as c FROM orders WHERE nopol = ?").get(rollbackNopol).c, 0, "Order must roll back completely");
    assert.strictEqual((db.prepare("SELECT COUNT(*) as c FROM finance_invoices").get() as any).c, invTotalBefore, "Invoice must roll back completely");
    assert.strictEqual((db.prepare("SELECT COUNT(*) as c FROM kas_kantor").get() as any).c, kasTotalBefore, "Kas Kantor Debit must roll back completely");
  });
});
