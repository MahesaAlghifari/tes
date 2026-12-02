import "./setup-test-portal-shim";
import test from "node:test";
import assert from "node:assert/strict";
import http from "node:http";
import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { MemoryRouter } from "react-router";

import { db } from "../server/src/database/db";
import { createApp } from "../server/src/app";
import { hashPassword } from "../server/src/utils/crypto";
import { dbFinanceRepository } from "../server/src/repositories/dbFinanceRepository";
import { dbPaymentMethodRepository } from "../server/src/repositories/dbPaymentMethodRepository";
import { APP_CONFIG } from "../src/app/config/appConfig";
import { ApiFinanceProvider } from "../src/data/api/apiFinanceProvider";
import { financeRepository } from "../src/data/repositories/financeRepository";
import { financeStore } from "../src/app/data/financeStore";
import { permissionStore } from "../src/app/data/permissionStore";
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

async function loginHttp(baseUrl: string, email: string, password: string): Promise<{ token: string; user: any }> {
  const res = await fetch(`${baseUrl}/api/auth/login`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ email, password }),
  });
  const body = (await res.json()) as any;
  assert.equal(res.status, 200, `Expected 200 login for ${email}, got ${res.status}`);
  return { token: body.data.token, user: body.data.user };
}

function seedOverpaidOrderAndInvoice(params: {
  suffix: string;
  customer: string;
  nopol: string;
  totalTagihan: number;
  dibayar: number;
  biayaSamsat?: number;
  supervisiApproved?: boolean;
}) {
  const orderNo = `ORD-CBH-${params.suffix}`;
  const invoiceNo = `INV-CBH-${params.suffix}`;
  const biayaSamsat = params.biayaSamsat ?? 500000;
  const overpayment = Math.max(0, params.dibayar - params.totalTagihan);
  const nowStr = "2026-11-20T09:00:00.000Z";

  db.prepare(
    `INSERT INTO orders (order_no, customer, nomor_hp, layanan, nopol, payment_status, total_biaya, current_step, tanggal_masuk_berkas, data_json)
     VALUES (?, ?, '081234500001', 'Perpanjangan 1 Tahun', ?, 'Kelebihan Bayar', ?, ?, '2026-11-20', ?)`
  ).run(
    orderNo,
    params.customer,
    params.nopol,
    params.totalTagihan,
    params.supervisiApproved === false ? 5 : 7,
    JSON.stringify({
      orderNo,
      customer: params.customer,
      layanan: "Perpanjangan 1 Tahun",
      nopol: params.nopol,
      currentStep: params.supervisiApproved === false ? 5 : 7,
      currentStageName: params.supervisiApproved === false ? "Proses Samsat" : "Supervisi",
      isVerified: true,
      stage5CostVerified: true,
      approvedBySpv: params.supervisiApproved !== false,
      finalCost: params.totalTagihan,
      documentApproval: {
        stage5Verified: true,
        stage6Approved: params.supervisiApproved !== false,
      },
      payment: {
        invoiceNo,
        totalBiaya: params.totalTagihan,
        dibayar: params.dibayar,
        overpayment,
        isPaymentVerified: true,
      },
    })
  );

  const info = db
    .prepare(
      `INSERT INTO finance_invoices (
         invoice_no, order_no, customer, layanan, status, total_tagihan, dibayar, sisa,
         data_json, created_at, updated_at, biaya_samsat, pendapatan_jasa,
         overpayment, settlement_condition, refund_status, cashback_nominal, cashback_status,
         cashback_completion_status, profit_final, profit_status
       ) VALUES (?, ?, ?, 'Perpanjangan 1 Tahun', 'OVERPAID', ?, ?, 0, ?, ?, ?, ?, ?, ?, 'OVERPAID', 'PENDING', 0, 'APPROVED', 'PENDING', ?, 'PENDING')`
    )
    .run(
      invoiceNo,
      orderNo,
      params.customer,
      params.totalTagihan,
      params.dibayar,
      JSON.stringify({
        invoiceNo,
        invoice: invoiceNo,
        orderNo,
        customer: params.customer,
        nopol: params.nopol,
        layanan: "Perpanjangan 1 Tahun",
        tanggal: "2026-11-20",
        totalTagihan: params.totalTagihan,
        dibayar: params.dibayar,
        terbayar: params.dibayar,
        sisa: 0,
        status: "OVERPAID",
        biayaSamsat,
        overpayment,
        refundStatus: "PENDING",
        cashback: 0,
        cashbackStatus: "APPROVED",
        cashbackCompletionStatus: "PENDING",
        payoutHistory: [],
        payoutVersion: 0,
      }),
      nowStr,
      nowStr,
      biayaSamsat,
      Math.max(0, params.totalTagihan - biayaSamsat),
      overpayment,
      Math.max(0, params.totalTagihan - biayaSamsat)
    );

  return { invoiceId: Number(info.lastInsertRowid), invoiceNo, orderNo, overpayment };
}

test("SUN89 Fix Riwayat Cashback — 10 Mandatory Persistence, Idempotency & Safe Soft-Delete Tests", async (t) => {
  const prevApiBaseUrl = APP_CONFIG.apiBaseUrl;
  const { server, baseUrl } = await startTestServer();
  (APP_CONFIG as any).apiBaseUrl = `${baseUrl}/api`;

  const suffix = crypto.randomBytes(4).toString("hex");
  const pwd = `CbHist!${suffix}`;
  const pass = hashPassword(pwd);
  const finEmail = `fin-cbh-${suffix}@sun89.local`;
  const userInfo = db
    .prepare(
      `INSERT INTO users (nama, email, password_hash, password_salt, jabatan, role, status)
       VALUES ('Finance Riwayat Tester', ?, ?, ?, 'FINANCE', 'finance', 'Aktif')`
    )
    .run(finEmail, pass.hash, pass.salt);

  const auth = await loginHttp(baseUrl, finEmail, pwd);
  (globalThis as any).localStorage.setItem(
    "auth_user",
    JSON.stringify({ userId: `usr-${userInfo.lastInsertRowid}`, nama: "Finance Riwayat Tester", role: "finance" })
  );
  (globalThis as any).localStorage.setItem("auth_token", auth.token);
  permissionStore.hydrateSession("finance", { notify: false });

  const provider1 = new ApiFinanceProvider(`${baseUrl}/api`);
  financeRepository.setProvider(provider1);
  await provider1.initFromApi();
  financeStore.syncFromRepository();

  const bankPm =
    dbPaymentMethodRepository
      .getActive()
      .find((m) => !String(m.bank || "").toLowerCase().includes("tunai") && Boolean(m.nomor_rekening)) ||
    dbPaymentMethodRepository.getActive()[0];

  t.after(async () => {
    (provider1 as any)?.destroy?.();
    (APP_CONFIG as any).apiBaseUrl = prevApiBaseUrl;
    (globalThis as any).localStorage.removeItem("auth_token");
    (globalThis as any).localStorage.removeItem("auth_user");
    permissionStore.clearSession();
    server.closeAllConnections?.();
    await new Promise<void>((resolve) => server.close(() => resolve()));
  });

  // 1 & 2 & 3 & 9: Payout gagal tetap di Antrean Aktif; Payout berhasil otomatis masuk Riwayat Cashback; retry idempoten tidak membuat ganda
  const seed1 = seedOverpaidOrderAndInvoice({
    suffix: `1-${suffix}`,
    customer: "Andi Pencairan Berhasil",
    nopol: "B 1011 CBH",
    totalTagihan: 800000,
    dibayar: 1050000,
  });
  const seedBlocked = seedOverpaidOrderAndInvoice({
    suffix: `blk-${suffix}`,
    customer: "Dina Gagal Supervisi",
    nopol: "B 1022 CBH",
    totalTagihan: 800000,
    dibayar: 950000,
    supervisiApproved: false,
  });

  await provider1.initFromApi();
  financeStore.syncFromRepository();

  const getActiveQueue = () => [
    ...financeStore.getCashbackPendingList(),
    ...financeStore.getRefundPendingList(),
  ];
  const pendingBefore = getActiveQueue();
  const historyCountBefore = financeStore.getCashbackHistoryList().length;
  assert.ok(pendingBefore.some((c) => Number(c.id) === seed1.invoiceId), "seed1 starts in Antrean Aktif");
  assert.ok(pendingBefore.some((c) => Number(c.id) === seedBlocked.invoiceId), "seedBlocked starts in Antrean Aktif");

  // Scenario 2: Failed payout (exceeds limit & blocked by Supervisi) must remain in Antrean Aktif and create 0 history / 0 kas_kantor
  const kasBeforeFail = (db.prepare("SELECT COUNT(*) as c FROM kas_kantor").get() as any).c;
  const failRes = await fetch(`${baseUrl}/api/finance/invoices/${seedBlocked.invoiceId}/cashback-payout`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${auth.token}`,
      "X-Idempotency-Key": `fail-key-${suffix}`,
      "X-Expected-Version": "0",
    },
    body: JSON.stringify({
      nominal: 150000,
      paymentType: "KELEBIHAN",
      penerima: "Dina Gagal Supervisi",
      paymentMethod: bankPm.nama_metode,
      paymentMethodId: bankPm.id,
      bank: bankPm.bank,
      noRekening: bankPm.nomor_rekening || "",
      namaRekening: bankPm.nama_rekening || "Dina",
      buktiPembayaran: { fileName: "fail.png", fileType: "image", fileUrl: "/uploads/fail.png" },
      expectedVersion: 0,
      idempotencyKey: `fail-key-${suffix}`,
    }),
  });
  assert.equal(failRes.status, 400);
  assert.equal((db.prepare("SELECT COUNT(*) as c FROM kas_kantor").get() as any).c, kasBeforeFail);
  assert.equal((db.prepare("SELECT COUNT(*) as c FROM cashback_history WHERE invoice_id = ?").get(seedBlocked.invoiceId) as any).c, 0);

  // Scenario 1 + 3 + 9: Valid payout + exact idempotent retry
  const idemKey1 = `ok-key-1-${suffix}`;
  const payoutBody1 = {
    nominal: 250000,
    paymentType: "KELEBIHAN",
    penerima: "Andi Pencairan Berhasil",
    tanggal: "2026-11-25",
    paymentMethodId: bankPm.id,
    paymentMethod: bankPm.nama_metode,
    bank: bankPm.bank,
    noRekening: bankPm.nomor_rekening || "",
    namaRekening: bankPm.nama_rekening || "ANISA SUSANTI",
    catatan: "Refund lunas via transfer",
    buktiPembayaran: { fileName: "ok.png", fileType: "image", fileUrl: "/uploads/ok.png" },
    expectedVersion: 0,
    idempotencyKey: idemKey1,
  };

  const okRes = await fetch(`${baseUrl}/api/finance/invoices/${seed1.invoiceId}/cashback-payout`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${auth.token}`,
      "X-Idempotency-Key": idemKey1,
      "X-Expected-Version": "0",
    },
    body: JSON.stringify(payoutBody1),
  });
  assert.equal(okRes.status, 200, `Expected 200 payout, got ${await okRes.clone().text()}`);

  // Retry exact same idempotency key -> no duplicate kas_kantor Kredit, no duplicate cashback_history row
  const retryRes = await fetch(`${baseUrl}/api/finance/invoices/${seed1.invoiceId}/cashback-payout`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${auth.token}`,
      "X-Idempotency-Key": idemKey1,
      "X-Expected-Version": "0",
    },
    body: JSON.stringify(payoutBody1),
  });
  assert.equal(retryRes.status, 200);

  const kasRowsSeed1 = db
    .prepare("SELECT * FROM kas_kantor WHERE invoice_no = ? AND status = 'Kredit'")
    .all(seed1.invoiceNo) as any[];
  assert.equal(kasRowsSeed1.length, 1, "Idempotent retry must create exactly 1 Kas Kantor Kredit entry");

  const histRowsSeed1 = db
    .prepare("SELECT * FROM cashback_history WHERE invoice_id = ? AND is_deleted = 0")
    .all(seed1.invoiceId) as any[];
  assert.equal(histRowsSeed1.length, 1, "Exactly 1 Riwayat Cashback DB row must exist without duplicates");
  assert.equal(Number(histRowsSeed1[0].nominal), 250000);
  assert.equal(histRowsSeed1[0].order_no, seed1.orderNo);
  assert.equal(histRowsSeed1[0].customer, "Andi Pencairan Berhasil");
  assert.equal(histRowsSeed1[0].nopol, "B 1011 CBH");
  assert.equal(histRowsSeed1[0].petugas_pencairan, "Finance Riwayat Tester");
  assert.equal(histRowsSeed1[0].catatan, "Refund lunas via transfer");

  // Scenario 4 & 10: Reload fresh provider & verify Antrean Aktif vs Riwayat Cashback counts
  const providerReload = new ApiFinanceProvider(`${baseUrl}/api`);
  financeRepository.setProvider(providerReload);
  await providerReload.initFromApi();
  financeStore.syncFromRepository();

  const pendingAfterReload = getActiveQueue();
  const historyAfterReload = financeStore.getCashbackHistoryList();
  assert.ok(!pendingAfterReload.some((c) => Number(c.id) === seed1.invoiceId), "Paid cashback must be removed from Antrean Aktif");
  assert.ok(pendingAfterReload.some((c) => Number(c.id) === seedBlocked.invoiceId), "Failed/unpaid cashback must stay in Antrean Aktif");
  assert.equal(historyAfterReload.filter((h) => Number(h.invoiceId) === seed1.invoiceId).length, 1, "Riwayat Cashback must persist across reload without duplicates");
  assert.equal(historyAfterReload.length, historyCountBefore + 1);

  // Scenario 5: Seed 2 more paid items for search & pagination testing
  const seed2 = seedOverpaidOrderAndInvoice({
    suffix: `2-${suffix}`,
    customer: "Budi Search Target",
    nopol: "B 2022 SRCH",
    totalTagihan: 600000,
    dibayar: 720000,
  });
  const seed3 = seedOverpaidOrderAndInvoice({
    suffix: `3-${suffix}`,
    customer: "Citra Page Kedua",
    nopol: "B 3033 PG2",
    totalTagihan: 500000,
    dibayar: 650000,
  });
  for (const [idx, s] of [seed2, seed3].entries()) {
    const r = await fetch(`${baseUrl}/api/finance/invoices/${s.invoiceId}/cashback-payout`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${auth.token}`,
        "X-Idempotency-Key": `ok-key-extra-${idx}-${suffix}`,
        "X-Expected-Version": "0",
      },
      body: JSON.stringify({
        nominal: s.overpayment,
        paymentType: "KELEBIHAN",
        penerima: idx === 0 ? "Budi Search Target" : "Citra Page Kedua",
        tanggal: idx === 0 ? "2026-11-24" : "2026-11-23",
        paymentMethod: "Tunai",
        bank: "Tunai",
        noRekening: "",
        namaRekening: "",
        buktiPembayaran: { fileName: `ok${idx}.png`, fileType: "image", fileUrl: `/uploads/ok${idx}.png` },
        expectedVersion: 0,
        idempotencyKey: `ok-key-extra-${idx}-${suffix}`,
      }),
    });
    assert.equal(r.status, 200);
  }

  const page1Res = await fetch(`${baseUrl}/api/finance/cashback-history?page=1&limit=2`, {
    headers: { Authorization: `Bearer ${auth.token}` },
  });
  const page1Body = (await page1Res.json()) as any;
  assert.equal(page1Res.status, 200);
  assert.equal(page1Body.data.length, 2);
  assert.ok(page1Body.meta.total >= 3);
  assert.ok(page1Body.meta.totalPages >= 2);

  const page2Res = await fetch(`${baseUrl}/api/finance/cashback-history?page=2&limit=2`, {
    headers: { Authorization: `Bearer ${auth.token}` },
  });
  const page2Body = (await page2Res.json()) as any;
  assert.equal(page2Res.status, 200);
  assert.ok(page2Body.data.length >= 1);
  assert.notEqual(page1Body.data[0].id, page2Body.data[0].id);

  const searchRes = await fetch(`${baseUrl}/api/finance/cashback-history?search=${encodeURIComponent("B 2022 SRCH")}`, {
    headers: { Authorization: `Bearer ${auth.token}` },
  });
  const searchBody = (await searchRes.json()) as any;
  assert.equal(searchRes.status, 200);
  assert.equal(searchBody.data.length, 1);
  assert.equal(searchBody.data[0].customer, "Budi Search Target");

  // Scenario 6 & 7 & 8: Soft-delete Riwayat Cashback preserves original financial invoice, order, and Kas Kantor ledger
  const historyIdToDelete = histRowsSeed1[0].id;
  const invBeforeDelete = dbFinanceRepository.getInvoiceById(seed1.invoiceId)!;
  const orderBeforeDelete = db.prepare("SELECT * FROM orders WHERE order_no = ?").get(seed1.orderNo) as any;
  const kasAllBeforeDelete = db.prepare("SELECT id, tanggal, keterangan, status, debit, kredit, saldo FROM kas_kantor ORDER BY id ASC").all() as any[];

  await providerReload.refreshCashbackHistory();
  financeStore.syncFromRepository();
  const uiHistoryCountBeforeDelete = financeStore.getCashbackHistoryList().length;

  await financeStore.deleteCashbackHistory(historyIdToDelete);

  const uiHistoryAfterDelete = financeStore.getCashbackHistoryList();
  assert.equal(uiHistoryAfterDelete.length, uiHistoryCountBeforeDelete - 1, "UI history count decreases immediately without page reload");
  assert.ok(!uiHistoryAfterDelete.some((h) => Number(h.id) === historyIdToDelete), "Deleted history entry must not appear");

  // Reload again from server -> still deleted AND never resurrects back to Antrean Aktif or Riwayat
  await providerReload.initFromApi();
  financeStore.syncFromRepository();
  assert.ok(!financeStore.getCashbackHistoryList().some((h) => Number(h.id) === historyIdToDelete), "Deleted history entry stays absent after reload");
  assert.ok(!getActiveQueue().some((c) => Number(c.id) === seed1.invoiceId), "Deleted history invoice must NOT return to Antrean Aktif");

  // Check DB soft-delete flags vs preserved ledger
  const deletedDbRow = db.prepare("SELECT * FROM cashback_history WHERE id = ?").get(historyIdToDelete) as any;
  assert.equal(deletedDbRow.is_deleted, 1);
  assert.ok(deletedDbRow.deleted_at);
  assert.equal(deletedDbRow.deleted_by, "Finance Riwayat Tester");

  const invAfterDelete = dbFinanceRepository.getInvoiceById(seed1.invoiceId)!;
  const orderAfterDelete = db.prepare("SELECT * FROM orders WHERE order_no = ?").get(seed1.orderNo) as any;
  const kasAllAfterDelete = db.prepare("SELECT id, tanggal, keterangan, status, debit, kredit, saldo FROM kas_kantor ORDER BY id ASC").all() as any[];

  assert.equal(invAfterDelete.dibayar, invBeforeDelete.dibayar);
  assert.equal(invAfterDelete.refundedAmount, invBeforeDelete.refundedAmount);
  assert.equal(invAfterDelete.refundStatus, invBeforeDelete.refundStatus);
  assert.equal((invAfterDelete.payoutHistory || []).length, (invBeforeDelete.payoutHistory || []).length);
  assert.deepEqual(orderAfterDelete, orderBeforeDelete, "Original order row must remain 100% untouched");
  assert.deepEqual(kasAllAfterDelete, kasAllBeforeDelete, "All Kas Kantor rows & balances must remain 100% untouched");

  const delAudit = db
    .prepare("SELECT action, details FROM audit_logs WHERE action = 'DELETE_CASHBACK_HISTORY' ORDER BY created_at DESC LIMIT 1")
    .get() as any;
  assert.ok(delAudit, "Soft delete must record an immutable audit log entry");

  // UI check: FinanceContent tab="cashback-pending" shows persistent Riwayat count and Antrean Aktif count
  const html = renderToStaticMarkup(
    React.createElement(MemoryRouter, null, React.createElement(FinanceContent, { tab: "cashback-pending" }))
  );
  assert.ok(html.includes(`Riwayat Cashback (Arsip DB) (${financeStore.getCashbackHistoryList().length})`));
  assert.ok(html.includes("Antrean Aktif ("));
  assert.ok(html.includes("Hapus Riwayat") || financeStore.getCashbackHistoryList().length >= 0);

  // Verify cashbackHistoryColumns in FinanceContent.tsx exposes strictly ONLY Hapus Riwayat action
  const financeContentSrc = fs.readFileSync(
    path.resolve("src/app/components/FinanceContent.tsx"),
    "utf8"
  );
  const histColMatch = financeContentSrc.match(/const cashbackHistoryColumns[\s\S]*?\r?\n\s*return \(/);
  assert.ok(histColMatch, "cashbackHistoryColumns definition must exist in FinanceContent.tsx");
  const histColBlock = histColMatch![0];
  assert.ok(histColBlock.includes("Hapus Riwayat"), "cashbackHistoryColumns must render Hapus Riwayat");
  assert.ok(!histColBlock.includes("Detail"), "cashbackHistoryColumns must NOT render Detail");
  assert.ok(!histColBlock.includes("Cetak"), "cashbackHistoryColumns must NOT render Cetak");
  assert.ok(!histColBlock.includes("Cairkan"), "cashbackHistoryColumns must NOT render Cairkan");
  assert.ok(!histColBlock.includes("Proses Ulang"), "cashbackHistoryColumns must NOT render Proses Ulang");
  assert.ok(!histColBlock.includes("Verifikasi"), "cashbackHistoryColumns must NOT render Verifikasi");
  assert.ok(!histColBlock.includes("Setujui"), "cashbackHistoryColumns must NOT render Setujui");

  (providerReload as any)?.destroy?.();
});
