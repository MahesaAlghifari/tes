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
import { orderService } from "../server/src/services/orderService";
import { messengerService } from "../server/src/services/messengerService";
import { dbFinanceRepository } from "../server/src/repositories/dbFinanceRepository";
import { dbOrderRepository } from "../server/src/repositories/dbOrderRepository";
import { dbPaymentMethodRepository } from "../server/src/repositories/dbPaymentMethodRepository";
import { calculateCanonicalInvoiceTotals } from "../server/src/services/canonicalInvoiceCalculator";

import { APP_CONFIG } from "../src/app/config/appConfig";
import { ApiFinanceProvider } from "../src/data/api/apiFinanceProvider";
import { ApiOrderProvider } from "../src/data/api/apiOrderProvider";
import { financeRepository } from "../src/data/repositories/financeRepository";
import { orderRepository } from "../src/data/repositories/orderRepository";
import { financeStore } from "../src/app/data/financeStore";
import { orderStore } from "../src/app/data/orderStore";
import { paymentMethodStore } from "../src/app/data/paymentMethodStore";
import { permissionStore } from "../src/app/data/permissionStore";
import { projectOrderToContractRow, buildTableColumnsFromContract, CANONICAL_PENJUALAN_COLUMNS_CONTRACT } from "../src/app/data/penjualanContractData";
import { reconcileSalesAndProfitRows } from "../src/domain/finance/profitReconciliationCanonical";
import { formatPaymentMethodDropdownLabel, formatPaymentMethodDisplayLabel } from "../src/domain/finance/paymentMethodCanonical";
import { ProfitReconciliationView } from "../src/app/components/finance/ProfitReconciliationView";
import { PaymentMethodBadgeCell } from "../src/app/components/finance/PaymentMethodBadgeCell";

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

async function loginHttp(baseUrl: string, email: string, password: string) {
  const res = await fetch(`${baseUrl}/api/auth/login`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ email, password }),
  });
  assert.equal(res.status, 200, `Login failed for ${email}`);
  const body = (await res.json()) as any;
  return { token: body.data.token as string, user: body.data.user };
}

test("SUN89 Batch 3 Correction — R-10-01 Profit Hold, R-11-01 Cashback PM ID & R-11-02 Reimbursement PM ID", async (t) => {
  const prevApiBaseUrl = APP_CONFIG.apiBaseUrl;
  const { server, baseUrl } = await startTestServer();
  (APP_CONFIG as any).apiBaseUrl = `${baseUrl}/api`;
  let finProvider: ApiFinanceProvider | null = null;
  let orderProvider: ApiOrderProvider | null = null;

  t.after(async () => {
    (finProvider as any)?.destroy?.();
    (orderProvider as any)?.destroy?.();
    (APP_CONFIG as any).apiBaseUrl = prevApiBaseUrl;
    (globalThis as any).localStorage.removeItem("auth_token");
    (globalThis as any).localStorage.removeItem("auth_user");
    permissionStore.clearSession();
    server.closeAllConnections?.();
    await new Promise<void>((resolve) => server.close(() => resolve()));
  });

  const suffix = crypto.randomBytes(4).toString("hex");
  const pwd = `B3Corr!${suffix}`;
  const pass = hashPassword(pwd);

  const svpEmail = `svp-b3c-${suffix}@sun89.local`;
  const finEmail = `fin-b3c-${suffix}@sun89.local`;

  const svpInfo = db
    .prepare(
      `INSERT INTO users (nama, email, password_hash, password_salt, jabatan, role, status)
       VALUES ('SVP Batch3 Corr', ?, ?, ?, 'SVP', 'administrator', 'Aktif')`
    )
    .run(svpEmail, pass.hash, pass.salt);

  const finInfo = db
    .prepare(
      `INSERT INTO users (nama, email, password_hash, password_salt, jabatan, role, status)
       VALUES ('Finance Batch3 Corr', ?, ?, ?, 'FINANCE', 'finance', 'Aktif')`
    )
    .run(finEmail, pass.hash, pass.salt);

  const empId = `EMP-R11-${suffix}`;
  db.prepare(
    `INSERT INTO employees (id, nik_ktp, nama_lengkap, no_hp, tgl_lahir, wilayah, alamat_domisili, jabatan)
     VALUES (?, ?, 'Kurir R11', '081299990001', '1995-01-01', 'Jakarta Selatan', 'Jl. R11 No. 1', 'Messenger')`
  ).run(empId, `31710000${suffix}`);
  const messengerId = `MSG-R11-${suffix}`;
  db.prepare(
    `INSERT INTO messengers (id, employee_id, plat_motor_operasional, wilayah_tugas_utama, status_tugas)
     VALUES (?, ?, 'B 9911 R11', 'Jakarta Selatan', 'STANDBY')`
  ).run(messengerId, empId);

  const svpActor = {
    userId: `usr-${svpInfo.lastInsertRowid}`,
    nama: "SVP Batch3 Corr",
    role: "administrator",
    email: svpEmail,
  };
  const finActor = {
    userId: `usr-${finInfo.lastInsertRowid}`,
    nama: "Finance Batch3 Corr",
    role: "finance",
    email: finEmail,
  };

  // Master data payment methods: Cash (nama_metode = "Cash"), Bank A (BCA #1), Bank B (BCA #2 same bank name!)
  const pmCash = dbPaymentMethodRepository.create({
    nama_metode: "Cash",
    bank: "Tunai",
    nomor_rekening: "",
    nama_rekening: "",
    keterangan: `Kas Tunai R11 ${suffix}`,
    status: "Aktif",
  });
  const pmBankA = dbPaymentMethodRepository.create({
    nama_metode: "Transfer Bank",
    bank: "BCA",
    nomor_rekening: `1111000${suffix.slice(0, 4)}`,
    nama_rekening: "PT SUN89 BANK A",
    keterangan: "Rekening Operasional A",
    status: "Aktif",
  });
  const pmBankB = dbPaymentMethodRepository.create({
    nama_metode: "Transfer Bank",
    bank: "BCA",
    nomor_rekening: `2222000${suffix.slice(0, 4)}`,
    nama_rekening: "PT SUN89 BANK B",
    keterangan: "Rekening Operasional B",
    status: "Aktif",
  });

  const authSvp = await loginHttp(baseUrl, svpEmail, pwd);
  const authFin = await loginHttp(baseUrl, finEmail, pwd);

  (globalThis as any).localStorage.setItem(
    "auth_user",
    JSON.stringify({ userId: finActor.userId, nama: finActor.nama, role: "finance" })
  );
  (globalThis as any).localStorage.setItem("auth_token", authFin.token);
  permissionStore.hydrateSession("finance", { notify: false });

  await paymentMethodStore.initFromApi();
  orderProvider = new ApiOrderProvider(`${baseUrl}/api`);
  finProvider = new ApiFinanceProvider(`${baseUrl}/api`);
  orderRepository.setProvider(orderProvider);
  financeRepository.setProvider(finProvider);

  // =========================================================================
  // 1. R-10-01 — PROFIT HOLD_COST_PENDING ACROSS ALL MODULES
  // =========================================================================
  await t.test("R-10-01: Perpanjangan 5 Tahun DP with estimated/unconfigured cost holds Profit = Rp0 & HOLD_COST_PENDING across all modules until verified; non-draft services compute cleanly", async () => {
    const dpAmount = 500000;
    const totalEstimasi = 1500000;

    // Create Perpanjangan 5 Tahun order with verified DP & estimated cost (PARTIAL_ESTIMATE / isDraftEstimate)
    const createOrderRes = await fetch(`${baseUrl}/api/orders`, {
      method: "POST",
      headers: { "Content-Type": "application/json", Authorization: `Bearer ${authSvp.token}` },
      body: JSON.stringify({
        customer: "Customer 5 Tahun Hold",
        nomorHP: "081234001122",
        layanan: "Perpanjangan 5 Tahun",
        nopol: "B 5005 HLD",
        metodePengurusan: "Datang Langsung",
        pkb: 700000,
        swdkllj: 143000,
        biayaJasa: 357000,
        biayaAntarJemput: 0,
        biayaSamsat: 1143000,
        totalBiaya: totalEstimasi,
        costCompletenessStatus: "PARTIAL_ESTIMATE",
        isCostVerified: false,
        payment: {
          skemaPembayaran: "Bayar di Awal",
          dibayar: dpAmount,
          totalBiaya: totalEstimasi,
          metodePembayaran: pmBankA.nama_metode,
          paymentMethodId: pmBankA.id,
          namaBank: pmBankA.bank,
          noRekening: pmBankA.nomor_rekening,
          namaRekening: pmBankA.nama_rekening,
          tanggalBayar: "2026-11-20",
        },
      }),
    });
    assert.equal(createOrderRes.status, 201, `Create 5yr order failed: ${await createOrderRes.clone().text()}`);
    const orderNo5Yr = ((await createOrderRes.json()) as any).data.orderNo as string;
    assert.ok(orderNo5Yr);

    // Also test explicit ESTIMATED/UNCONFIGURED invoice state in canonical calculator directly
    const calcHeld = calculateCanonicalInvoiceTotals({
      invoiceNo: "INV-CALC-HOLD",
      orderNo: "ORD-CALC-HOLD",
      totalTagihan: 1500000,
      biayaSamsat: 1143000,
      isDraftEstimate: false,
      costVerificationStatus: "ESTIMATED",
      costClassification: "ESTIMATED",
      payments: [{ nominal: 500000, status_verifikasi: "TERVERIFIKASI", is_void: 0 }],
    });
    assert.equal(calcHeld.verifiedPaid, 500000, "Verified DP payment must remain recorded as verified payment");
    assert.equal(calcHeld.grossProfit, 0, "canonicalInvoiceCalculator must recognize Rp0 profit when ESTIMATED");
    assert.equal(calcHeld.profitStatus, "HOLD_COST_PENDING");

    const calcUnconf = calculateCanonicalInvoiceTotals({
      invoiceNo: "INV-CALC-UNCONF",
      orderNo: "ORD-CALC-UNCONF",
      totalTagihan: 1500000,
      biayaSamsat: 0,
      isDraftEstimate: false,
      costVerificationStatus: "UNCONFIGURED",
      costClassification: "UNCONFIGURED",
      payments: [{ nominal: 500000, status_verifikasi: "TERVERIFIKASI", is_void: 0 }],
    });
    assert.equal(calcUnconf.grossProfit, 0);
    assert.equal(calcUnconf.profitStatus, "HOLD_COST_PENDING");

    // Check DB invoice & repository profit data before final cost verification
    const invHold = dbFinanceRepository.getAllInvoices().find((i) => i.orderNo === orderNo5Yr)!;
    assert.ok(invHold);
    assert.equal(invHold.dibayar, dpAmount, "DP must be recorded as verified paid amount");
    assert.equal(invHold.profit, 0, "DB invoice profit must be Rp0 while cost pending");
    assert.equal(invHold.profitStatus, "HOLD_COST_PENDING", "DB invoice profitStatus must be HOLD_COST_PENDING");

    const backendProfitHeld = dbFinanceRepository.getProfitList().find((p) => p.orderNo === orderNo5Yr)!;
    assert.ok(backendProfitHeld);
    assert.equal(backendProfitHeld.uangMasuk, dpAmount);
    assert.equal(backendProfitHeld.profit, 0, "Backend getProfitData profit must be Rp0");
    assert.equal(backendProfitHeld.holdStatus, "HOLD_COST_PENDING");
    assert.equal((backendProfitHeld as any).profitStatus, "HOLD_COST_PENDING");

    // Check Frontend Store + Data Penjualan + profitReconciliationCanonical + ProfitReconciliationView
    await orderProvider.initFromApi();
    await finProvider.initFromApi();
    financeStore.syncFromRepository();

    const storeSalesRowHeld = financeStore.getContractData("perpanjangan-5-tahun").find((r: any) => r.orderNo === orderNo5Yr)!;
    assert.ok(storeSalesRowHeld, "orderNo5Yr must appear in Data Penjualan via API");
    assert.equal(storeSalesRowHeld["Uang Masuk dari Konsumen"], dpAmount, "Data Penjualan keeps verified DP payment");
    assert.equal(storeSalesRowHeld["Profit"], 0, "Data Penjualan profit must be Rp0 while cost pending");
    assert.equal(storeSalesRowHeld.profitStatus, "HOLD_COST_PENDING");

    const ordClientHeld =
      orderRepository.getSalesFlat().find((o) => o.orderNo === orderNo5Yr) ||
      dbOrderRepository.getByOrderNo(orderNo5Yr)!;
    const invClientHeld = financeStore.getInvoices().find((i) => i.orderNo === orderNo5Yr)!;
    const salesRowHeld = projectOrderToContractRow(ordClientHeld, invClientHeld);
    assert.equal(salesRowHeld["Uang Masuk dari Konsumen"], dpAmount, "Data Penjualan keeps verified DP payment");
    assert.equal(salesRowHeld["Profit"], 0, "Data Penjualan profit must be Rp0 while cost pending");
    assert.equal(salesRowHeld.profitStatus, "HOLD_COST_PENDING");

    const profitStoreHeld = financeStore.getProfitList().find((p) => p.orderNo === orderNo5Yr)!;
    assert.equal(profitStoreHeld.profit, 0);
    assert.equal((profitStoreHeld as any).holdStatus, "HOLD_COST_PENDING");

    const reconHeld = reconcileSalesAndProfitRows({
      categories: ["perpanjangan-5-tahun"],
      getCategoryRows: () => [salesRowHeld],
      profitSource: financeStore.getProfitList(),
      serviceMetadata: { "perpanjangan-5-tahun": { title: "Perpanjangan Pajak 5 Tahun" } },
      resolveRowPaymentInfo: () => ({
        paymentMethodId: pmBankA.id,
        paymentMethodIds: [pmBankA.id],
        paymentMethodLabel: formatPaymentMethodDisplayLabel(pmBankA),
        paymentBreakdown: [],
        hasVerifiedPayment: true,
      }),
    });
    const reconRowHeld = reconHeld.rows.find((r) => r.orderNo === orderNo5Yr)!;
    assert.equal(reconRowHeld.uangMasuk, dpAmount);
    assert.equal(reconRowHeld.profit, 0, "Reconciliation row profit must be Rp0 while held");
    assert.equal(reconRowHeld.holdStatus, "HOLD_COST_PENDING");
    assert.equal(reconRowHeld.profitStatus, "HOLD_COST_PENDING");

    // Case 6 (verify other services non-regression BEFORE cost verification): Perpanjangan 1 Tahun definitive cost computes profit properly
    const res1Yr = await fetch(`${baseUrl}/api/orders`, {
      method: "POST",
      headers: { "Content-Type": "application/json", Authorization: `Bearer ${authSvp.token}` },
      body: JSON.stringify({
        customer: "Customer 1 Tahun Lunas",
        nomorHP: "081234009988",
        layanan: "Perpanjangan 1 Tahun",
        nopol: "B 1001 REG",
        metodePengurusan: "Datang Langsung",
        pkb: 300000,
        swdkllj: 143000,
        biayaJasa: 157000,
        biayaSamsat: 443000,
        totalBiaya: 600000,
        payment: {
          skemaPembayaran: "Bayar di Awal",
          dibayar: 600000,
          totalBiaya: 600000,
          metodePembayaran: pmBankA.nama_metode,
          paymentMethodId: pmBankA.id,
          namaBank: pmBankA.bank,
          noRekening: pmBankA.nomor_rekening,
          namaRekening: pmBankA.nama_rekening,
          tanggalBayar: "2026-11-20",
        },
      }),
    });
    assert.equal(res1Yr.status, 201);
    const orderNo1Yr = ((await res1Yr.json()) as any).data.orderNo as string;
    const inv1Yr = dbFinanceRepository.getAllInvoices().find((i) => i.orderNo === orderNo1Yr)!;
    assert.equal(inv1Yr.profit, 157000, "Definitive non-draft Perpanjangan 1 Tahun must realize exact profit immediately");
    assert.equal(inv1Yr.profitStatus, "REALIZED");

    // Step 4 & 5: Verify final cost on Perpanjangan 5 Tahun order -> HOLD clears cleanly & profit updates consistently across ALL modules
    const verifyRes = orderService.verifyOrderCost(
      orderNo5Yr,
      {
        finalBiayaSamsat: 1050000,
        finalPkb: 800000,
        finalSwdkllj: 150000,
        finalDendaSwdkllj: 0,
        finalMutasiKeluar: 100000,
        finalBiayaJasa: 450000,
        finalTotalBiaya: 1500000,
        notes: "Verifikasi biaya final 5 tahun",
      },
      svpActor
    );
    assert.equal(verifyRes.isCostVerified, true);

    const invVerified = dbFinanceRepository.getAllInvoices().find((i) => i.orderNo === orderNo5Yr)!;
    // Proportional profit on verified 500k DP out of 1,500k total & 1,050k COGS: alpha = 0.7 -> matchedCOGS = 350k -> profit = 150k
    const expectedVerifiedProfit = 150000;
    assert.equal(invVerified.profit, expectedVerifiedProfit);
    assert.notEqual(invVerified.profitStatus, "HOLD_COST_PENDING");

    const backendProfitVerified = dbFinanceRepository.getProfitList().find((p) => p.orderNo === orderNo5Yr)!;
    assert.equal(backendProfitVerified.holdStatus, "NONE");
    assert.equal(backendProfitVerified.profit, expectedVerifiedProfit);

    await orderProvider.initFromApi();
    await finProvider.initFromApi();
    financeStore.syncFromRepository();

    const ordClientVerif =
      orderRepository.getSalesFlat().find((o) => o.orderNo === orderNo5Yr) ||
      dbOrderRepository.getByOrderNo(orderNo5Yr)!;
    const invClientVerif = financeStore.getInvoices().find((i) => i.orderNo === orderNo5Yr)!;
    const salesRowVerif = projectOrderToContractRow(ordClientVerif, invClientVerif);
    const storeSalesRowVerif = financeStore.getContractData("perpanjangan-5-tahun").find((r: any) => r.orderNo === orderNo5Yr)!;
    assert.ok(storeSalesRowVerif);
    assert.equal(storeSalesRowVerif["Profit"], expectedVerifiedProfit);
    const profitStoreVerif = financeStore.getProfitList().find((p) => p.orderNo === orderNo5Yr)!;
    const reconVerif = reconcileSalesAndProfitRows({
      categories: ["perpanjangan-5-tahun"],
      getCategoryRows: () => [salesRowVerif],
      profitSource: financeStore.getProfitList(),
      serviceMetadata: { "perpanjangan-5-tahun": { title: "Perpanjangan Pajak 5 Tahun" } },
      resolveRowPaymentInfo: () => ({
        paymentMethodId: pmBankA.id,
        paymentMethodIds: [pmBankA.id],
        paymentMethodLabel: formatPaymentMethodDisplayLabel(pmBankA),
        paymentBreakdown: [],
        hasVerifiedPayment: true,
      }),
    });
    const reconRowVerif = reconVerif.rows.find((r) => r.orderNo === orderNo5Yr)!;

    assert.equal(salesRowVerif["Profit"], expectedVerifiedProfit);
    assert.equal(profitStoreVerif.profit, expectedVerifiedProfit);
    assert.equal(reconRowVerif.profit, expectedVerifiedProfit);
    assert.equal(reconRowVerif.holdStatus, "NONE");

    // SSR smoke check on ProfitReconciliationView & Data Penjualan Profit column
    const profitCols = buildTableColumnsFromContract(CANONICAL_PENJUALAN_COLUMNS_CONTRACT);
    const profitCol = profitCols.find((c) => c.key === "Profit")!;
    assert.ok(profitCol.render);
    const heldCellHtml = renderToStaticMarkup(React.createElement(React.Fragment, null, profitCol.render!(0, salesRowHeld)));
    assert.ok(heldCellHtml.includes("HOLD_COST_PENDING"));
    const reconViewHtml = renderToStaticMarkup(
      React.createElement(MemoryRouter, null, React.createElement(ProfitReconciliationView))
    );
    assert.ok(reconViewHtml.includes("Tabel Rekapitulasi Profit per Jenis Pengurusan"));
  });

  // =========================================================================
  // 2. R-11-01 — PAYMENT METHOD ID & SNAPSHOT ON CASHBACK PAYOUT
  // =========================================================================
  await t.test("R-11-01: Cashback payout preserves exact paymentMethodId & snapshot (Tunai, Bank A, Bank B with same bank name), single Kas Kantor entry & idempotent retry", async () => {
    const seedCashbackTarget = (idx: number, overpayment: number) => {
      const ordNo = `ORD-CB-${idx}-${suffix}`;
      const invNo = `INV-CB-${idx}-${suffix}`;
      db.prepare(
        `INSERT INTO orders (order_no, customer, nomor_hp, layanan, nopol, payment_status, total_biaya, current_step, tanggal_masuk_berkas, data_json)
         VALUES (?, ?, '081234500099', 'Perpanjangan 1 Tahun', ?, 'Kelebihan Bayar', 500000, 7, '2026-11-21', ?)`
      ).run(
        ordNo,
        `Customer Cashback ${idx}`,
        `B ${1100 + idx} PM`,
        JSON.stringify({
          orderNo: ordNo,
          customer: `Customer Cashback ${idx}`,
          layanan: "Perpanjangan 1 Tahun",
          nopol: `B ${1100 + idx} PM`,
          currentStep: 7,
          currentStageName: "Supervisi",
          isVerified: true,
          approvedBySpv: true,
          finalCost: 500000,
          documentApproval: { stage5Verified: true, stage6Approved: true },
          payment: { invoiceNo: invNo, totalBiaya: 500000, dibayar: 500000 + overpayment, overpayment, isPaymentVerified: true },
        })
      );
      const info = db
        .prepare(
          `INSERT INTO finance_invoices (
             invoice_no, order_no, customer, layanan, status, total_tagihan, dibayar, sisa,
             data_json, created_at, updated_at, biaya_samsat, pendapatan_jasa,
             overpayment, settlement_condition, refund_status, cashback_nominal, cashback_status,
             cashback_completion_status, profit_final, profit_status
           ) VALUES (?, ?, ?, 'Perpanjangan 1 Tahun', 'OVERPAID', 500000, ?, 0, ?, datetime('now'), datetime('now'), 350000, 150000, ?, 'OVERPAID', 'PENDING', 0, 'APPROVED', 'PENDING', 150000, 'REALIZED')`
        )
        .run(
          invNo,
          ordNo,
          `Customer Cashback ${idx}`,
          500000 + overpayment,
          JSON.stringify({
            invoiceNo: invNo,
            invoice: invNo,
            orderNo: ordNo,
            customer: `Customer Cashback ${idx}`,
            nopol: `B ${1100 + idx} PM`,
            totalTagihan: 500000,
            dibayar: 500000 + overpayment,
            sisa: 0,
            overpayment,
            refundStatus: "PENDING",
            payoutHistory: [],
            payoutVersion: 0,
          }),
          overpayment
        );
      return { invoiceId: Number(info.lastInsertRowid), invoiceNo: invNo, orderNo: ordNo, overpayment };
    };

    const cbCash = seedCashbackTarget(1, 100000);
    const cbBankA = seedCashbackTarget(2, 150000);
    const cbBankB = seedCashbackTarget(3, 200000);

    // Invalid ID check
    const invalidRes = await fetch(`${baseUrl}/api/finance/invoices/${cbCash.invoiceId}/cashback-payout`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${authFin.token}`,
        "X-Idempotency-Key": `cb-bad-id-${suffix}`,
        "X-Expected-Version": "0",
      },
      body: JSON.stringify({
        nominal: 100000,
        paymentType: "KELEBIHAN",
        penerima: "Customer Cashback 1",
        paymentMethodId: "pm-does-not-exist",
        paymentMethod: "Tunai",
        expectedVersion: 0,
        idempotencyKey: `cb-bad-id-${suffix}`,
      }),
    });
    assert.equal(invalidRes.status, 400);
    const invalidJson = (await invalidRes.json()) as any;
    assert.equal(invalidJson?.error?.code || invalidJson?.code, "INVALID_PAYMENT_METHOD");

    // Case 1: Cashback via Tunai (nama_metode = "Cash", bank = "Tunai")
    const cashKey = `cb-cash-${suffix}`;
    const cashRes = await fetch(`${baseUrl}/api/finance/invoices/${cbCash.invoiceId}/cashback-payout`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${authFin.token}`,
        "X-Idempotency-Key": cashKey,
        "X-Expected-Version": "0",
      },
      body: JSON.stringify({
        nominal: cbCash.overpayment,
        paymentType: "KELEBIHAN",
        penerima: "Customer Cashback 1",
        paymentMethodId: pmCash.id,
        paymentMethod: pmCash.nama_metode,
        buktiPembayaran: { fileName: "cb1.png", fileType: "image", fileUrl: "/uploads/cb1.png" },
        expectedVersion: 0,
        idempotencyKey: cashKey,
      }),
    });
    assert.equal(cashRes.status, 200, `Expected 200 for Tunai cashback, got ${await cashRes.clone().text()}`);

    // Case 2: Cashback via Bank A
    const bankAKey = `cb-bankA-${suffix}`;
    const bankARes = await fetch(`${baseUrl}/api/finance/invoices/${cbBankA.invoiceId}/cashback-payout`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${authFin.token}`,
        "X-Idempotency-Key": bankAKey,
        "X-Expected-Version": "0",
      },
      body: JSON.stringify({
        nominal: cbBankA.overpayment,
        paymentType: "KELEBIHAN",
        penerima: "Customer Cashback 2",
        paymentMethodId: pmBankA.id,
        paymentMethod: pmBankA.nama_metode,
        buktiPembayaran: { fileName: "cb2.png", fileType: "image", fileUrl: "/uploads/cb2.png" },
        expectedVersion: 0,
        idempotencyKey: bankAKey,
      }),
    });
    assert.equal(bankARes.status, 200);

    // Case 3 & 4: Cashback via Bank B (same bank name BCA & nama_metode as Bank A! Intentionally pass mismatched UI strings to prove ID wins!)
    const bankBKey = `cb-bankB-${suffix}`;
    const bankBRes = await fetch(`${baseUrl}/api/finance/invoices/${cbBankB.invoiceId}/cashback-payout`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${authFin.token}`,
        "X-Idempotency-Key": bankBKey,
        "X-Expected-Version": "0",
      },
      body: JSON.stringify({
        nominal: cbBankB.overpayment,
        paymentType: "KELEBIHAN",
        penerima: "Customer Cashback 3",
        paymentMethodId: pmBankB.id,
        paymentMethod: pmBankB.nama_metode,
        bank: "BCA",
        noRekening: pmBankA.nomor_rekening, // Intentionally wrong account to ensure backend overrides strictly from pmBankB.id
        buktiPembayaran: { fileName: "cb3.png", fileType: "image", fileUrl: "/uploads/cb3.png" },
        expectedVersion: 0,
        idempotencyKey: bankBKey,
      }),
    });
    assert.equal(bankBRes.status, 200);

    // Case 7: Idempotent retry on Bank B does not create duplicate Kas Kantor or Cashback History
    const bankBRetry = await fetch(`${baseUrl}/api/finance/invoices/${cbBankB.invoiceId}/cashback-payout`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${authFin.token}`,
        "X-Idempotency-Key": bankBKey,
        "X-Expected-Version": "0",
      },
      body: JSON.stringify({
        nominal: cbBankB.overpayment,
        paymentType: "KELEBIHAN",
        penerima: "Customer Cashback 3",
        paymentMethodId: pmBankB.id,
        paymentMethod: pmBankB.nama_metode,
        buktiPembayaran: { fileName: "cb3.png", fileType: "image", fileUrl: "/uploads/cb3.png" },
        expectedVersion: 0,
        idempotencyKey: bankBKey,
      }),
    });
    assert.equal(bankBRetry.status, 200);

    // Verify Kas Kantor (1 row per invoice) + cashback_history + payout snapshot
    for (const [target, expectedPm] of [
      [cbCash, pmCash],
      [cbBankA, pmBankA],
      [cbBankB, pmBankB],
    ] as const) {
      const kkRows = db
        .prepare("SELECT * FROM kas_kantor WHERE invoice_no = ? AND status = 'Kredit'")
        .all(target.invoiceNo) as any[];
      assert.equal(kkRows.length, 1, `Expected 1 Kas Kantor Kredit row for ${target.invoiceNo}`);
      assert.equal(kkRows[0].payment_method_id, expectedPm.id);
      const kkSnap = JSON.parse(kkRows[0].payment_method_snapshot);
      assert.equal(kkSnap.id, expectedPm.id);
      assert.equal(kkSnap.nomor_rekening, expectedPm.nomor_rekening);

      const cbHistRows = db
        .prepare("SELECT * FROM cashback_history WHERE invoice_id = ? AND is_deleted = 0")
        .all(target.invoiceId) as any[];
      assert.equal(cbHistRows.length, 1);
      assert.equal(cbHistRows[0].payment_method_id, expectedPm.id);
      const histSnap = JSON.parse(cbHistRows[0].payment_method_snapshot);
      assert.equal(histSnap.id, expectedPm.id);
      assert.equal(histSnap.nomor_rekening, expectedPm.nomor_rekening);

      const invRow = dbFinanceRepository.getInvoiceById(target.invoiceId)!;
      assert.equal((invRow.payoutHistory || [])[0].paymentMethodId, expectedPm.id);
      if (expectedPm.id !== pmCash.id) {
        assert.equal(cbHistRows[0].nomor_rekening, expectedPm.nomor_rekening, "Bank A and Bank B must NEVER swap account numbers");
        assert.equal((invRow.payoutHistory || [])[0].noRekening, expectedPm.nomor_rekening);
      }
    }

    // Verify FinanceContent.tsx no longer falls back to nama_metode in Cashback Select / Confirm
    const fcSrc = fs.readFileSync(path.resolve("src/app/components/FinanceContent.tsx"), "utf8");
    assert.ok(!fcSrc.includes('find((m) => m.nama_metode === cashbackMethod)'), "Cashback lookup must strictly use cashbackMethodId, never nama_metode fallback");
  });

  // =========================================================================
  // 3. R-11-02 — PAYMENT METHOD ID & SNAPSHOT ON REIMBURSEMENT PAYOUT
  // =========================================================================
  await t.test("R-11-02: Reimbursement payout uses payment_methods.id exclusively, saves snapshot in kas_messenger & messenger_reimbursements, preserves inactive historical rendering & prevents double debit", async () => {
    const createAndApproveReimb = (tag: string, amt: number) => {
      const reimb = messengerService.createReimbursement(
        {
          employeeId: empId,
          messengerId,
          messengerName: "Kurir R11",
          category: "BBM",
          amount: amt,
          date: "2026-11-22",
          note: `BBM ${tag}`,
          receiptUrl: "/uploads/reimb.png",
        } as any,
        svpActor as any
      );
      messengerService.reviewReimbursement(reimb.id, "Disetujui", svpActor as any, "OK", amt, 0);
      return reimb.id;
    };

    const rCashId = createAndApproveReimb("CASH", 50000);
    const rBankAId = createAndApproveReimb("BANK-A", 80000);
    const rBankBId = createAndApproveReimb("BANK-B", 95000);
    const rInvalidId = createAndApproveReimb("INVALID", 40000);

    // Case 4: Master data with nama_metode="Cash" displays canonical label "Tunai"
    assert.equal(formatPaymentMethodDropdownLabel(pmCash), "Tunai");
    assert.equal(formatPaymentMethodDisplayLabel(pmCash), "Tunai");

    // Case 6: Invalid paymentMethodId rejected 400 & zero kas_messenger rows created
    const badRes = await fetch(`${baseUrl}/api/messenger/reimbursements/${encodeURIComponent(rInvalidId)}/pay`, {
      method: "POST",
      headers: { "Content-Type": "application/json", Authorization: `Bearer ${authFin.token}` },
      body: JSON.stringify({ amount: 40000, paymentMethodId: "pm-nonexistent-999", channel: "Kas Messenger" }),
    });
    assert.equal(badRes.status, 400);
    assert.equal(
      (db.prepare("SELECT COUNT(*) as c FROM kas_messenger WHERE reimbursement_id = ?").get(rInvalidId) as any).c,
      0
    );

    // Case 1: Pay via Tunai (pmCash with nama_metode="Cash") via HTTP / store
    const payCashRes = await financeStore.payReimbursement(
      rCashId,
      { role: "finance", userName: finActor.nama },
      { paymentMethodId: pmCash.id, channel: "Kas Messenger" }
    );
    assert.equal(payCashRes.success, true, `Expected Tunai reimbursement payout success, got: ${payCashRes.error}`);
    assert.equal(payCashRes.data?.paymentMethodId, pmCash.id);
    assert.equal(payCashRes.data?.paymentMethod, "Tunai", "Canonical reimbursement paymentMethod must normalize Cash -> Tunai");

    // Case 2: Pay via Bank A
    const payBankARes = await financeStore.payReimbursement(
      rBankAId,
      { role: "finance", userName: finActor.nama },
      { paymentMethodId: pmBankA.id, channel: "Kas Messenger" }
    );
    assert.equal(payBankARes.success, true);

    // Case 3: Pay via Bank B (same bank name as Bank A)
    const payBankBRes = await financeStore.payReimbursement(
      rBankBId,
      { role: "finance", userName: finActor.nama },
      { paymentMethodId: pmBankB.id, channel: "Kas Messenger" }
    );
    assert.equal(payBankBRes.success, true);

    for (const [rId, expectedPm] of [
      [rCashId, pmCash],
      [rBankAId, pmBankA],
      [rBankBId, pmBankB],
    ] as const) {
      const kmRows = db.prepare("SELECT * FROM kas_messenger WHERE reimbursement_id = ?").all(rId) as any[];
      assert.equal(kmRows.length, 1, `Expected single Kas Messenger Kredit entry for ${rId}`);
      assert.equal(kmRows[0].payment_method_id, expectedPm.id);
      const kmSnap = JSON.parse(kmRows[0].payment_method_snapshot);
      assert.equal(kmSnap.id, expectedPm.id);
      assert.equal(kmSnap.nomor_rekening, expectedPm.nomor_rekening);

      const reimbRow = db.prepare("SELECT * FROM messenger_reimbursements WHERE id = ?").get(rId) as any;
      assert.equal(reimbRow.payment_method_id, expectedPm.id);
      const rSnap = JSON.parse(reimbRow.payment_method_snapshot);
      assert.equal(rSnap.id, expectedPm.id);
    }

    // Case 7: Double-pay attempt rejected & does not add duplicate kas_messenger entries
    const doublePayHttp = await fetch(`${baseUrl}/api/messenger/reimbursements/${encodeURIComponent(rBankBId)}/pay`, {
      method: "POST",
      headers: { "Content-Type": "application/json", Authorization: `Bearer ${authFin.token}` },
      body: JSON.stringify({ paymentMethodId: pmBankB.id, channel: "Kas Messenger" }),
    });
    assert.equal(doublePayHttp.status, 400);
    assert.equal(
      (db.prepare("SELECT COUNT(*) as c FROM kas_messenger WHERE reimbursement_id = ?").get(rBankBId) as any).c,
      1
    );

    // Case 5: Deactivate pmBankB -> historical reimbursement & kas_messenger STILL render Bank B accurately from snapshot, while new payout is blocked
    dbPaymentMethodRepository.update(pmBankB.id, { status: "Nonaktif" });
    await paymentMethodStore.initFromApi();
    const blockedInactive = await fetch(`${baseUrl}/api/messenger/reimbursements/${encodeURIComponent(rInvalidId)}/pay`, {
      method: "POST",
      headers: { "Content-Type": "application/json", Authorization: `Bearer ${authFin.token}` },
      body: JSON.stringify({ paymentMethodId: pmBankB.id, channel: "Kas Messenger" }),
    });
    assert.equal(blockedInactive.status, 400);

    const histKm = financeRepository
      .getKasMessengerList()
      .find((k: any) => k.reimbursementId === rBankBId) || {
        paymentMethodId: pmBankB.id,
        paymentMethodSnapshot: payBankBRes.data?.paymentMethodSnapshot,
      };
    const badgeHtml = renderToStaticMarkup(
      React.createElement(PaymentMethodBadgeCell, { item: histKm })
    );
    assert.ok(badgeHtml.includes("BCA"), "Historical inactive payment method must still render BCA from snapshot");
    assert.ok(badgeHtml.includes(pmBankB.nomor_rekening), "Historical snapshot must preserve exact Bank B account number");

    // Verify FinanceContent.tsx binds Reimbursement Select/Dropdown to m.id via canonical formatter (not Cash/Tunai string)
    const fcSrc = fs.readFileSync(path.resolve("src/app/components/FinanceContent.tsx"), "utf8");
    assert.ok(fcSrc.includes("value={payoutMethodId}") && fcSrc.includes("onValueChange={setPayoutMethodId}"));
    assert.ok(fcSrc.includes('<SelectItem key={m.id} value={m.id} className="text-xs">'));
    assert.ok(fcSrc.includes("formatPaymentMethodDropdownLabel(m)"));
  });
});
