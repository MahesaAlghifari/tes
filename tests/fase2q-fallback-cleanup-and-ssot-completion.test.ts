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
import { paymentMethodService } from "../server/src/services/paymentMethodService";
import { updateSystemSetting } from "../server/src/controllers/systemSettingsController";
import { financeStore } from "../src/app/data/financeStore";
import { orderRepository } from "../src/data/repositories/orderRepository";
import { financeRepository } from "../src/data/repositories/financeRepository";
import { ApiOrderProvider } from "../src/data/api/apiOrderProvider";
import { ApiFinanceProvider } from "../src/data/api/apiFinanceProvider";
import { systemSettingsStore, UNCONFIGURED_BILLING_VALUE } from "../src/app/data/systemSettingsStore";
import { generateDocumentSvgUrl } from "../src/app/utils/documentSvgGenerator";

const adminActor: any = {
  userId: "usr-2q",
  nama: "SVP Tester 2Q",
  role: "administrator",
  jabatan: "SVP",
  email: "svp2q@test.local",
};

let testServer: http.Server | undefined;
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

  const loginRes = await fetch(`${started.baseUrl}/api/auth/login`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ email: "svp@birojasa.com", password: "admin123" }),
  });
  assert.strictEqual(loginRes.status, 200);
  const loginBody = (await loginRes.json()) as any;
  process.env.AUTH_TOKEN = loginBody.data.token;

  const apiOrder = new ApiOrderProvider(`${started.baseUrl}/api`);
  await apiOrder.initFromApi();
  orderRepository.setProvider(apiOrder);

  const apiFinance = new ApiFinanceProvider(`${started.baseUrl}/api`);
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

test("PHASE 2Q FINAL BUSINESS FALLBACK CLEANUP & SSOT COMPLETION SUITE (Isolated DB)", async (t) => {

  await t.test("1. Finance import fail-closed & zero partial writes (missing/zero/negative totalTagihan, missing payment method, Bayar di Akhir, valid import)", async () => {
    const uniqueSuffix = Date.now();
    const orderCountBefore = () => orderRepository.getAllFlat(true).length;
    const invCountBefore = () => financeStore.getInvoices().length;

    const baselineOrders = orderCountBefore();
    const baselineInvoices = invCountBefore();

    // 1A. Missing totalTagihan (even with uangMasuk > 0) -> MUST fail closed, ZERO partial writes
    const missingTotalSync = financeStore.addContractData("perpanjangan-1-tahun", [
      {
        "Nama Customer": "Fail Missing Total Sync",
        "Nomor HP": "081211112222",
        "Plat No": `B 1001 MQ${uniqueSuffix % 10}`,
        "Jenis Pengurusan": "Perpanjangan 1 Tahun",
        "Uang Masuk dari Konsumen": 500000,
        "Metode Pembayaran Masuk": "Cash",
      },
    ]);
    assert.strictEqual(missingTotalSync, false, "Sync addContractData must reject missing totalTagihan");

    const missingTotalAsync = await financeStore.addContractDataAsync("perpanjangan-1-tahun", [
      {
        "Nama Customer": "Fail Missing Total Async",
        "Nomor HP": "081211112223",
        "Plat No": `B 1002 MQ${uniqueSuffix % 10}`,
        "Jenis Pengurusan": "Perpanjangan 1 Tahun",
        "Uang Masuk dari Konsumen": 500000,
        "Metode Pembayaran Masuk": "Cash",
      },
    ]);
    assert.strictEqual(missingTotalAsync.success, false, "Async addContractDataAsync must reject missing totalTagihan");
    assert.strictEqual(missingTotalAsync.error?.field, "totalTagihan");

    // 1B. Zero and negative totalTagihan -> MUST fail closed
    for (const badTotal of [0, -250000, "abc"]) {
      const badRes = await financeStore.addContractDataAsync("perpanjangan-1-tahun", [
        {
          "Nama Customer": "Fail Bad Total",
          "Nomor HP": "081211112224",
          "Plat No": `B 1003 ZQ${uniqueSuffix % 10}`,
          "Jenis Pengurusan": "Perpanjangan 1 Tahun",
          "Total Tagihan Konsumen": badTotal,
          "Uang Masuk dari Konsumen": 0,
        },
      ]);
      assert.strictEqual(badRes.success, false, `totalTagihan=${String(badTotal)} must fail closed`);
      assert.strictEqual(badRes.error?.field, "totalTagihan");
    }

    // 1C. Missing payment method / bank when uangMasuk > 0 -> MUST fail closed (NO "BCA" fabrication)
    const missingPmAsync = await financeStore.addContractDataAsync("perpanjangan-1-tahun", [
      {
        "Nama Customer": "Fail Missing Payment Method",
        "Nomor HP": "081211112225",
        "Plat No": `B 1004 PM${uniqueSuffix % 10}`,
        "Jenis Pengurusan": "Perpanjangan 1 Tahun",
        "Total Tagihan Konsumen": 600000,
        "Uang Masuk dari Konsumen": 300000,
      },
    ]);
    assert.strictEqual(missingPmAsync.success, false, "uangMasuk > 0 without payment method must fail closed");
    assert.strictEqual(missingPmAsync.error?.field, "metodePembayaranMasuk");

    const missingBankTransferAsync = await financeStore.addContractDataAsync("perpanjangan-1-tahun", [
      {
        "Nama Customer": "Fail Transfer Without Bank",
        "Nomor HP": "081211112226",
        "Plat No": `B 1005 BK${uniqueSuffix % 10}`,
        "Jenis Pengurusan": "Perpanjangan 1 Tahun",
        "Total Tagihan Konsumen": 600000,
        "Uang Masuk dari Konsumen": 300000,
        "Metode Pembayaran Masuk": "Transfer Bank",
      },
    ]);
    assert.strictEqual(missingBankTransferAsync.success, false, "Generic Transfer Bank without Bank Uang Masuk must fail closed");
    assert.strictEqual(missingBankTransferAsync.error?.field, "bankUangMasuk");

    // 1D. Batch Atomicity: 1st row valid + 2nd row invalid -> ZERO rows written!
    const atomicBatchRes = await financeStore.addContractDataAsync("perpanjangan-1-tahun", [
      {
        "Nama Customer": "Batch Should Rollback Row 1",
        "Nomor HP": "081211112227",
        "Plat No": `B 1006 AT${uniqueSuffix % 10}`,
        "Jenis Pengurusan": "Perpanjangan 1 Tahun",
        "Total Tagihan Konsumen": 500000,
        "Uang Masuk dari Konsumen": 0,
      },
      {
        "Nama Customer": "Batch Invalid Row 2",
        "Nomor HP": "081211112228",
        "Plat No": `B 1007 AT${uniqueSuffix % 10}`,
        "Jenis Pengurusan": "Perpanjangan 1 Tahun",
        "Total Tagihan Konsumen": 0,
        "Uang Masuk dari Konsumen": 0,
      },
    ]);
    assert.strictEqual(atomicBatchRes.success, false, "Invalid 2nd row must abort entire batch");
    assert.strictEqual(orderCountBefore(), baselineOrders, "Zero orders created after rejected batches");
    assert.strictEqual(invCountBefore(), baselineInvoices, "Zero invoices created after rejected batches");

    // 1E. Bayar di Akhir (uangMasuk = 0) allows empty payment method/bank WITHOUT fabricating "BCA"
    const nopolBayarAkhir = `B 1008 BA${uniqueSuffix % 10}`;
    const bayarAkhirRes = await financeStore.addContractDataAsync("perpanjangan-1-tahun", [
      {
        "Nama Customer": "Valid Bayar Di Akhir",
        "Nomor HP": "081211112229",
        "Plat No": nopolBayarAkhir,
        "Jenis Pengurusan": "Perpanjangan 1 Tahun",
        "Biaya Pokok Samsat": 300000,
        "Biaya Jasa": 200000,
        "Total Tagihan Konsumen": 500000,
        "Uang Masuk dari Konsumen": 0,
        "Skema Pembayaran": "Bayar di Akhir",
      },
    ]);
    assert.strictEqual(bayarAkhirRes.success, true, `Valid Bayar di Akhir import must succeed (error=${JSON.stringify(bayarAkhirRes.error)})`);
    const createdBayarAkhir = orderRepository.getAllFlat(true).find((o) => o.nopol === nopolBayarAkhir);
    assert.ok(createdBayarAkhir, "Bayar di Akhir order persisted");
    assert.strictEqual(createdBayarAkhir.payment.tipePembayaran, "Bayar di Akhir");
    assert.strictEqual(createdBayarAkhir.payment.namaBank || "", "", "Must NOT fabricate BCA bank on Bayar di Akhir");

    // 1F. Valid import with explicit Cash payment succeeds with canonical profit/COGS intact
    const nopolValidCash = `B 1009 VC${uniqueSuffix % 10}`;
    const validCashRes = await financeStore.addContractDataAsync("perpanjangan-1-tahun", [
      {
        "Nama Customer": "Valid Cash Client",
        "Nomor HP": "081211112230",
        "Plat No": nopolValidCash,
        "Jenis Pengurusan": "Perpanjangan 1 Tahun",
        "Biaya Pokok Samsat": 350000,
        "Biaya Jasa": 150000,
        "Total Tagihan Konsumen": 500000,
        "Uang Masuk dari Konsumen": 500000,
        "Metode Pembayaran Masuk": "Cash",
      },
    ]);
    assert.strictEqual(validCashRes.success, true, `Valid Cash import must succeed (error=${JSON.stringify(validCashRes.error)})`);
    const createdCash = orderRepository.getAllFlat(true).find((o) => o.nopol === nopolValidCash);
    assert.ok(createdCash, "Valid Cash order persisted");
    assert.strictEqual(createdCash.payment.totalBiaya, 500000);
    assert.notStrictEqual(createdCash.payment.namaBank, "BCA");
  });

  await t.test("2. Company profile & primary payment method SSOT gate: Belum Dikonfigurasi when pending, active-method enforcement on backend, historical readability preserved", () => {
    // Reset system_settings in isolated DB to clean PENDING_APPROVAL baseline
    dbSystemSettingsRepository.upsertSetting(
      "company_profile",
      { value: { configured: false, namaBiro: null, tagline: null, alamat: null, telepon: null, kotaCetak: null, penandatangan: null }, approvalStatus: "PENDING_APPROVAL" },
      "test-reset"
    );
    dbSystemSettingsRepository.upsertSetting(
      "primary_invoice_payment_method_id",
      { value: { configured: false, paymentMethodId: null }, approvalStatus: "PENDING_APPROVAL" },
      "test-reset"
    );

    const allSettings = dbSystemSettingsRepository.getAllSettings();
    (systemSettingsStore as any).settings = allSettings.map((s) => ({ ...s }));
    (systemSettingsStore as any).activePaymentMethods = [];

    const unapproved = systemSettingsStore.resolveInvoiceBillingProfile([]);
    assert.strictEqual(unapproved.isConfigured, false);
    assert.strictEqual(unapproved.isCompanyApproved, false);
    assert.strictEqual(unapproved.isBankApproved, false);
    assert.strictEqual(unapproved.isPendingApproval, true);
    assert.strictEqual(unapproved.companyName, UNCONFIGURED_BILLING_VALUE);
    assert.strictEqual(unapproved.companyAddress, UNCONFIGURED_BILLING_VALUE);
    assert.strictEqual(unapproved.companyPhone, UNCONFIGURED_BILLING_VALUE);
    assert.strictEqual(unapproved.bankName, UNCONFIGURED_BILLING_VALUE);
    assert.strictEqual(unapproved.accountNumber, UNCONFIGURED_BILLING_VALUE);
    assert.strictEqual(unapproved.accountHolder, UNCONFIGURED_BILLING_VALUE);

    // SVG preview renders explicit unconfigured / PENDING APPROVAL state without legacy PII
    const svgDecoded = decodeURIComponent(
      generateDocumentSvgUrl("SURAT JALAN", "ORD-HIST-001", "B 1234 OLD", "Pelanggan Historis")
    );
    assert.ok(svgDecoded.includes("BELUM DIKONFIGURASI"), "SVG must show BELUM DIKONFIGURASI when unapproved");
    assert.ok(svgDecoded.includes("PENDING APPROVAL"), "SVG must surface PENDING APPROVAL badge");
    assert.ok(!svgDecoded.includes("7175095764") && !svgDecoded.includes("Muara Beres") && !svgDecoded.includes("0812-1980-1888"));

    // Backend controller rejects approving incomplete company_profile or inactive primary payment method
    const callUpdateSetting = (key: string, body: any) => {
      let capturedErr: any = null;
      let capturedJson: any = null;
      updateSystemSetting(
        { params: { key }, body, user: adminActor } as any,
        { json: (payload: any) => { capturedJson = payload; } } as any,
        (err?: any) => { capturedErr = err; }
      );
      return { capturedErr, capturedJson };
    };

    const badComp = callUpdateSetting("company_profile", {
      value: { configured: true, namaBiro: "PT Resmi Test", alamat: "", telepon: "", kotaCetak: "" },
      approvalStatus: "APPROVED",
    });
    assert.strictEqual(badComp.capturedErr?.code, "INVALID_COMPANY_PROFILE");

    const badBank = callUpdateSetting("primary_invoice_payment_method_id", {
      value: { configured: true, paymentMethodId: "pm-nonexistent" },
      approvalStatus: "APPROVED",
    });
    assert.strictEqual(badBank.capturedErr?.code, "INVALID_PRIMARY_PAYMENT_METHOD");

    // Create an active bank method, approve primary_invoice_payment_method_id -> cannot deactivate or delete while active!
    const createdPm = dbPaymentMethodRepository.create({
      nama_metode: "Transfer Bank",
      bank: "Mandiri",
      nama_rekening: "PT Resmi Verifikasi",
      nomor_rekening: "123000998877",
      status: "Aktif",
    });
    const okBank = callUpdateSetting("primary_invoice_payment_method_id", {
      value: { configured: true, paymentMethodId: createdPm.id },
      approvalStatus: "APPROVED",
    });
    assert.strictEqual(okBank.capturedErr, null);
    assert.strictEqual(okBank.capturedJson?.success, true);

    assert.throws(
      () => paymentMethodService.update(createdPm.id, { status: "Nonaktif" }, adminActor),
      (err: any) => err?.code === "PRIMARY_PAYMENT_METHOD_IN_USE" && err?.statusCode === 409
    );
    assert.throws(
      () => paymentMethodService.delete(createdPm.id, adminActor),
      (err: any) => err?.code === "PRIMARY_PAYMENT_METHOD_IN_USE" && err?.statusCode === 409
    );

    // Frontend resolveInvoiceBillingProfile rejects inactive matchedPm even if previously selected
    (systemSettingsStore as any).settings = dbSystemSettingsRepository.getAllSettings().map((s) => ({ ...s }));
    const inactiveCheck = systemSettingsStore.resolveInvoiceBillingProfile([
      { ...createdPm, status: "Nonaktif" } as any,
    ]);
    assert.strictEqual(inactiveCheck.isBankApproved, false, "Inactive payment method must NOT be accepted as approved");
    assert.strictEqual(inactiveCheck.bankName, UNCONFIGURED_BILLING_VALUE);

    const activeCheck = systemSettingsStore.resolveInvoiceBillingProfile([createdPm as any]);
    assert.strictEqual(activeCheck.isBankApproved, true);
    assert.strictEqual(activeCheck.bankName, "Mandiri");
    assert.strictEqual(activeCheck.accountNumber, "123000998877");
  });

  await t.test("3. Consumers enforce pending gate without legacy fallback, and Courier preset is documented separately from SLA", () => {
    const dialogs = [
      "src/app/components/InvoiceA5Dialog.tsx",
      "src/app/components/InvoiceDialog.tsx",
      "src/app/components/KwitansiA5Dialog.tsx",
      "src/app/components/VoucherRefundDialog.tsx",
      "src/app/components/FinanceContent.tsx",
    ];
    for (const rel of dialogs) {
      const src = fs.readFileSync(path.resolve(rel), "utf8");
      assert.ok(
        src.includes("isCompanyApproved") && src.includes("Belum Dikonfigurasi"),
        `${rel} must gate actions on explicit approved billing flags`
      );
      assert.ok(!src.includes("7175095764") && !src.includes("ANISA SUSANTI"), `${rel} must contain zero legacy account PII`);
    }

    const messengerSrc = fs.readFileSync(
      path.resolve("src/app/components/messenger/MessengerSamsatView.tsx"),
      "utf8"
    );
    assert.ok(messengerSrc.includes("PRESET_DURATIONS"), "Courier preset shortcut remains preserved");
    assert.ok(
      messengerSrc.includes("Bukan SLA Resmi") && messengerSrc.includes("default_process_duration_minutes"),
      "MessengerSamsatView must document PRESET_DURATIONS as UI shortcut separate from SLA and SSOT duration"
    );
  });
});
