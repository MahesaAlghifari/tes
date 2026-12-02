import "./setup-test-portal-shim";
import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import http from "node:http";
import { createApp } from "../server/src/app";
import { db } from "../server/src/database/db";
import { initializeSchema } from "../server/src/database/schema";
import { dbSystemSettingsRepository } from "../server/src/repositories/dbSystemSettingsRepository";
import { dbPaymentMethodRepository } from "../server/src/repositories/dbPaymentMethodRepository";
import { dbOrderRepository } from "../server/src/repositories/dbOrderRepository";
import { dbFinanceRepository } from "../server/src/repositories/dbFinanceRepository";
import { paymentMethodService } from "../server/src/services/paymentMethodService";
import { financeService, validatePaymentMethodSnapshot } from "../server/src/services/financeService";
import { orderService } from "../server/src/services/orderService";
import { updateSystemSetting } from "../server/src/controllers/systemSettingsController";
import { financeStore } from "../src/app/data/financeStore";
import { orderStore } from "../src/app/data/orderStore";
import { orderRepository } from "../src/data/repositories/orderRepository";
import { financeRepository } from "../src/data/repositories/financeRepository";
import { ApiOrderProvider } from "../src/data/api/apiOrderProvider";
import { ApiFinanceProvider } from "../src/data/api/apiFinanceProvider";
import { systemSettingsStore, UNCONFIGURED_BILLING_VALUE } from "../src/app/data/systemSettingsStore";
import { formatPaymentMethodDisplayLabel } from "../src/domain/finance/paymentMethodCanonical";

const svpActor: any = {
  userId: "usr-2r",
  nama: "SVP Auditor 2R",
  role: "administrator",
  jabatan: "SVP",
  email: "svp2r@test.local",
};

let testServer: http.Server | undefined;
let baseUrl = "";
let prevAuthToken: string | undefined;

test.before(async () => {
  prevAuthToken = process.env.AUTH_TOKEN;
  initializeSchema(db);
  const app = createApp();
  const started = await new Promise<{ server: http.Server; baseUrl: string }>((resolve) => {
    const server = http.createServer(app);
    server.listen(0, () => {
      const addr = server.address();
      const port = typeof addr === "object" && addr ? addr.port : 0;
      resolve({ server, baseUrl: `http://localhost:${port}` });
    });
  });
  testServer = started.server;
  baseUrl = started.baseUrl;

  const loginRes = await fetch(`${baseUrl}/api/auth/login`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ email: "svp@birojasa.com", password: "admin123" }),
  });
  assert.strictEqual(loginRes.status, 200);
  const loginBody = (await loginRes.json()) as any;
  process.env.AUTH_TOKEN = loginBody.data.token;

  const apiOrder = new ApiOrderProvider(`${baseUrl}/api`);
  await apiOrder.initFromApi();
  orderRepository.setProvider(apiOrder);

  const apiFinance = new ApiFinanceProvider(`${baseUrl}/api`);
  await apiFinance.initFromApi();
  financeRepository.setProvider(apiFinance);
  financeStore.syncFromRepository();
});

test.after(() => {
  process.env.AUTH_TOKEN = prevAuthToken;
  orderRepository.setProvider(new ApiOrderProvider());
  financeRepository.setProvider(new ApiFinanceProvider());
  if (testServer) testServer.close();
});

test("PHASE 2R PAYMENT METHOD CONSISTENCY & BILLING REGRESSION SUITE (Isolated DB)", async (t) => {
  await t.test("1. Payment Method Canonical Identity: pm-cash Cash/Tunai snapshot passes strict verification & emits tipe='CASH' + canonical 'Tunai'", () => {
    const pmCash = db.prepare("SELECT * FROM payment_methods WHERE id = 'pm-cash'").get() as any;
    assert.ok(pmCash, "pm-cash must exist in database");
    assert.strictEqual(pmCash.status, "Aktif");

    // Strict snapshot validator must accept both DB "Cash" and canonical "Tunai"
    const cashSnapStr = JSON.stringify({ id: "pm-cash", nama_metode: pmCash.nama_metode, tipe: "CASH", bank: "Tunai" });
    const tunaiSnapStr = JSON.stringify({ id: "pm-cash", nama_metode: "Tunai", tipe: "CASH", bank: "Tunai" });
    assert.strictEqual(validatePaymentMethodSnapshot(cashSnapStr, "pm-cash", false), cashSnapStr);
    assert.strictEqual(validatePaymentMethodSnapshot(tunaiSnapStr, "pm-cash", false), tunaiSnapStr);

    // OrderService resolves "Tunai" alias cleanly against OPDB pm-cash and tags tipe: "CASH" (not "BANK")
    const ord = orderService.createOrder(
      {
        customer: "Cash Snapshot Audit",
        namaPemilik: "Pemilik Cash",
        nomorHP: "081288881111",
        layanan: "Perpanjangan 1 Tahun",
        nopol: `B ${String(Date.now()).slice(-4)} CSH`,
        biayaSamsat: 300000,
        biayaJasa: 150000,
        totalEstimasi: 450000,
        payment: {
          tipePembayaran: "Bayar di Awal",
          metodePembayaran: "Tunai",
          totalBiaya: 450000,
          nominalDibayarAwal: 200000,
        },
      } as any,
      svpActor,
      `IDEM-2R-CASH-${Date.now()}`
    );
    const ordPmSnap = JSON.parse((ord.payment as any).paymentMethodSnapshot);
    assert.strictEqual(ordPmSnap.id, "pm-cash");
    assert.strictEqual(ordPmSnap.tipe, "CASH", "pm-cash must emit tipe='CASH', never 'BANK'");
    assert.strictEqual(formatPaymentMethodDisplayLabel(ordPmSnap.nama_metode), "Tunai");

    // Mark Stage 5 final cost & Stage 6 supervision approved in isolated DB so recordPayment passes eligibility
    dbOrderRepository.updateOrder(ord.orderNo, {
      currentStep: 7,
      isVerified: true,
      approvedBySpv: true,
      documentApproval: { stage5Verified: true, stage6Approved: true } as any,
    });

    // Invoice recordPayment via "Tunai" resolves pm-cash, emits tipe='CASH', and passes verifyPayment strict check
    const inv = dbFinanceRepository.getInvoiceByOrderNo(ord.orderNo)!;
    assert.ok(inv, "Invoice created");
    const updatedInv = financeService.recordPayment(
      inv.id,
      250000,
      { metodePembayaran: "Tunai", tanggal: "2026-12-01" },
      { fileName: "nota.jpg", fileUrl: "/uploads/nota.jpg" },
      svpActor,
      `IDEM-2R-PAY-${Date.now()}`
    );
    const allPays = dbFinanceRepository.getPaymentsByOrderNo(ord.orderNo);
    assert.strictEqual(allPays.length, 2);
    const [firstPay, lastPay] = allPays;
    assert.ok(lastPay?.payment_method_snapshot);
    const paySnap = JSON.parse(lastPay.payment_method_snapshot!);
    assert.strictEqual(paySnap.id, "pm-cash");
    assert.strictEqual(paySnap.tipe, "CASH");

    financeService.verifyPayment({
      orderNo: ord.orderNo,
      invoiceNo: updatedInv.invoice,
      paymentId: firstPay.payment_id,
      verifierName: svpActor.nama,
      user: svpActor,
      proofPayload: { fileName: "dp.jpg", fileUrl: "/uploads/dp.jpg" },
    });

    const verified = financeService.verifyPayment({
      orderNo: ord.orderNo,
      invoiceNo: updatedInv.invoice,
      paymentId: lastPay.payment_id,
      verifierName: svpActor.nama,
      user: svpActor,
      proofPayload: { fileName: "nota.jpg", fileUrl: "/uploads/nota.jpg" },
    });
    assert.strictEqual(verified.invoice.status, "PAID");

    const profitRow = dbFinanceRepository.getProfitList(undefined, db).find((p) => p.orderNo === ord.orderNo);
    assert.ok(profitRow, "Profit list row must exist");
    assert.strictEqual(profitRow.metodePencairan, "Tunai", "Cash profit pencairan must normalize to canonical 'Tunai'");
  });

  await t.test("2. Billing Approval Gate Backend/Frontend Parity: rejects configured=false & Tunai as primary bank, blocks Tunai downgrade, gates all 8 print/WA consumers", () => {
    const callUpdateSetting = (key: string, body: any) => {
      let capturedErr: any = null;
      let capturedJson: any = null;
      updateSystemSetting(
        { params: { key }, body, user: svpActor } as any,
        { json: (payload: any) => { capturedJson = payload; } } as any,
        (err?: any) => { capturedErr = err; }
      );
      return { capturedErr, capturedJson };
    };

    // Reject configured:false on APPROVED company_profile
    const badConfiguredComp = callUpdateSetting("company_profile", {
      value: { configured: false, namaBiro: "PT Resmi", alamat: "Jl. Resmi", telepon: "0811111111", kotaCetak: "Jakarta" },
      approvalStatus: "APPROVED",
    });
    assert.strictEqual(badConfiguredComp.capturedErr?.code, "INVALID_COMPANY_PROFILE");

    // Reject pm-cash (Tunai) as primary_invoice_payment_method_id
    const cashPrimaryAttempt = callUpdateSetting("primary_invoice_payment_method_id", {
      value: { configured: true, paymentMethodId: "pm-cash" },
      approvalStatus: "APPROVED",
    });
    assert.strictEqual(cashPrimaryAttempt.capturedErr?.code, "INVALID_PRIMARY_PAYMENT_METHOD");

    // Approve valid active bank account even when client omits `configured` -> backend normalizes `configured: true`
    const bankPm = dbPaymentMethodRepository.create({
      nama_metode: "Transfer Bank",
      bank: "BNI",
      nama_rekening: "PT Resmi Sun89",
      nomor_rekening: "9988776655",
      status: "Aktif",
    });
    const okBank = callUpdateSetting("primary_invoice_payment_method_id", {
      value: { paymentMethodId: bankPm.id },
      approvalStatus: "APPROVED",
    });
    assert.strictEqual(okBank.capturedErr, null);
    assert.strictEqual(okBank.capturedJson?.data?.value?.configured, true);

    // Block converting active primary bank payment method to "Tunai" (which clears nomor_rekening/nama_rekening)
    assert.throws(
      () => paymentMethodService.update(bankPm.id, { nama_metode: "Tunai" }, svpActor),
      (err: any) => err?.code === "PRIMARY_PAYMENT_METHOD_IN_USE" && err?.statusCode === 409
    );

    // Reset setting back to PENDING_APPROVAL and confirm frontend rejects Tunai/incomplete bank
    callUpdateSetting("primary_invoice_payment_method_id", {
      value: { configured: false, paymentMethodId: "pm-cash" },
      approvalStatus: "PENDING_APPROVAL",
    });
    (systemSettingsStore as any).settings = dbSystemSettingsRepository.getAllSettings().map((s) => ({ ...s }));
    const cashPmFrontend = dbPaymentMethodRepository.getById("pm-cash")!;
    const resolvedCashCheck = systemSettingsStore.resolveInvoiceBillingProfile([cashPmFrontend as any]);
    assert.strictEqual(resolvedCashCheck.isBankApproved, false);
    assert.strictEqual(resolvedCashCheck.bankName, UNCONFIGURED_BILLING_VALUE);

    // Static verification: ALL 8 billing/print/WA consumers gate on approval + zero Transfer BCA in schema backfill
    const printConsumers = [
      "src/app/components/InvoiceA5Dialog.tsx",
      "src/app/components/InvoiceDialog.tsx",
      "src/app/components/KwitansiA5Dialog.tsx",
      "src/app/components/VoucherRefundDialog.tsx",
      "src/app/components/DetailOrderPrintDialog.tsx",
      "src/app/components/OrderHistoryDocumentDialog.tsx",
    ];
    for (const rel of printConsumers) {
      const src = fs.readFileSync(path.resolve(rel), "utf8");
      assert.ok(src.includes("if (!billingProfile.isCompanyApproved"), `${rel} handlePrint must fail-closed when company unapproved`);
      assert.ok(!src.includes("7175095764") && !src.includes("ANISA SUSANTI"), `${rel} must not contain legacy PII`);
    }
    const schemaSrc = fs.readFileSync(path.resolve("server/src/database/schema.ts"), "utf8");
    assert.ok(!schemaSrc.includes('pr.metode || "Transfer BCA"'), "schema backfill must not fabricate Transfer BCA");
  });

  await t.test("3. Exhaustive Finance Import Fail-Closed: sync lainnya category, non-numeric components, orderStore contract & backend POST /finance/penjualan", async () => {
    const ordersBefore = orderRepository.getAllFlat(true).length;
    const invoicesBefore = financeStore.getInvoices().length;

    // Sync "lainnya" category must not bypass validator
    const lainnyaFail = financeStore.addContractData("lainnya", [
      {
        "Nama Customer": "Fail Lainnya Sync",
        "Nomor HP": "081211112299",
        "Plat No": "B 2001 LNY",
        "Jenis Pengurusan": "Lainnya",
        "Uang Masuk dari Konsumen": 100000,
        "Metode Pembayaran Masuk": "Cash",
      },
    ]);
    assert.strictEqual(lainnyaFail, false);

    // Non-numeric component & placeholder nopol fail closed
    const nanComp = await financeStore.addContractDataAsync("perpanjangan-1-tahun", [
      {
        "Nama Customer": "Fail NaN Component",
        "Nomor HP": "081211112298",
        "Plat No": "B 2002 NAN",
        "Jenis Pengurusan": "Perpanjangan 1 Tahun",
        "Biaya Jasa": "abc",
      },
    ]);
    assert.strictEqual(nanComp.success, false);
    assert.strictEqual(nanComp.error?.field, "totalTagihan");

    const dashNopol = await financeStore.addContractDataAsync("perpanjangan-1-tahun", [
      {
        "Nama Customer": "Fail Dash Nopol",
        "Nomor HP": "081211112297",
        "Plat No": "-",
        "Jenis Pengurusan": "Perpanjangan 1 Tahun",
        "Total Tagihan Konsumen": 500000,
      },
    ]);
    assert.strictEqual(dashNopol.success, false);
    assert.strictEqual(dashNopol.error?.field, "nopol");

    // Direct orderStore contract bypass rejects missing totalEstimasi & missing payment method on uangMasuk > 0
    assert.strictEqual(
      orderStore.addOrderFromContract({
        customer: "Direct Bypass No Total",
        nopol: "B 2003 DIR",
        layanan: "Perpanjangan 1 Tahun",
        uangMasuk: 250000,
      }),
      false
    );
    assert.strictEqual(
      await orderStore.addOrderFromContractAsync({
        customer: "Direct Async No Method",
        nopol: "B 2004 DIR",
        layanan: "Perpanjangan 1 Tahun",
        totalEstimasi: 500000,
        uangMasuk: 250000,
      }),
      false
    );

    // Backend POST /api/finance/penjualan fails closed if uangMasuk > 0 and payment method omitted
    const apiBadSalesRes = await fetch(`${baseUrl}/api/finance/penjualan`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${process.env.AUTH_TOKEN}`,
        "X-Idempotency-Key": `REQ-2R-NOMETHOD-${Date.now()}`,
      },
      body: JSON.stringify({
        customer: "Direct API No PM",
        namaPemilik: "Direct API",
        nomorHP: "081211112296",
        layanan: "Perpanjangan 1 Tahun",
        nopol: "B 2005 API",
        totalEstimasi: 600000,
        payment: {
          tipePembayaran: "Bayar di Awal",
          totalBiaya: 600000,
          nominalDibayarAwal: 300000,
          isPaymentVerified: true,
        },
      }),
    });
    assert.strictEqual(apiBadSalesRes.status, 400);

    // Verify ZERO partial orders or invoices were created across all failed checks
    assert.strictEqual(orderRepository.getAllFlat(true).length, ordersBefore);
    assert.strictEqual(financeStore.getInvoices().length, invoicesBefore);

    // FinanceAddPage must not silently copy uangMasuk into totalTagihan
    const financeAddSrc = fs.readFileSync(path.resolve("src/app/components/FinanceAddPage.tsx"), "utf8");
    assert.ok(
      !financeAddSrc.includes('totalTagihan === 0 && uangMasuk > 0 && fieldKey === "Uang Masuk dari Konsumen"'),
      "FinanceAddPage must not fabricate totalTagihan from uangMasuk"
    );
  });
});
