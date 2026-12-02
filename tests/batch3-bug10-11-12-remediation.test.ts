import "./setup-test-portal-shim";
import test from "node:test";
import assert from "node:assert/strict";
import http from "node:http";
import fs from "node:fs";
import path from "node:path";
import React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { createApp } from "../server/src/app";
import { getDb } from "../server/src/database/db";
import { orderService } from "../server/src/services/orderService";
import { paymentMethodService } from "../server/src/services/paymentMethodService";
import { dbFinanceRepository } from "../server/src/repositories/dbFinanceRepository";
import { dbPaymentMethodRepository } from "../server/src/repositories/dbPaymentMethodRepository";
import { dbPermissionRepository } from "../server/src/repositories/dbPermissionRepository";
import { generateToken, hashPassword } from "../server/src/utils/crypto";
import { orderRepository } from "../src/data/repositories/orderRepository";
import { financeRepository } from "../src/data/repositories/financeRepository";
import { ApiOrderProvider } from "../src/data/api/apiOrderProvider";
import { ApiFinanceProvider } from "../src/data/api/apiFinanceProvider";
import { financeStore } from "../src/app/data/financeStore";
import { permissionStore } from "../src/app/data/permissionStore";
import {
  buildPaymentMethodLabelMap,
  formatPaymentMethodDisplayLabel,
  formatPaymentMethodDropdownLabel,
  normalizeProfitCategoryKey,
  resolveCanonicalPaymentMethod,
} from "../src/domain/finance/paymentMethodCanonical";
import {
  applyProfitRowFilters,
  reconcileSalesAndProfitRows,
} from "../src/domain/finance/profitReconciliationCanonical";
import {
  FinanceStatusBadge,
  Badge,
  getFinanceStatusVariant,
} from "../src/app/components/ui/badge";
import {
  FinanceStatusBadge as FormattersFinanceStatusBadge,
} from "../src/app/utils/financeFormatters";
import { renderPaymentMethodCell, formatPaymentMethodExportText } from "../src/app/components/FinanceContent";
import { extractPlainTextFromNode } from "../src/app/utils/financeExport";
import { CANONICAL_SALES_CATEGORIES, CANONICAL_SERVICES_METADATA } from "../src/app/components/DataPenjualan";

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

test("Batch 3 Remediation: BUG-10 (Profit Perpanjangan 5 Tahun), BUG-11 (Payment Method), BUG-12 (FinanceStatusBadge)", async (t) => {
  const prevAuthToken = process.env.AUTH_TOKEN;
  const { server, baseUrl } = await startTestServer();
  const db = getDb();
  dbPermissionRepository.resetToDefaults();

  const ensureUser = (email: string, nama: string, role: string, jabatan: string) => {
    const existing = db.prepare("SELECT id, email, nama, jabatan, role FROM users WHERE email = ?").get(email) as any;
    if (existing) {
      return {
        userId: `usr-${existing.id}`,
        email: existing.email,
        nama: existing.nama,
        jabatan: existing.jabatan,
        role: existing.role,
      };
    }
    const { hash, salt } = hashPassword("Test123456!");
    const ins = db
      .prepare(
        `INSERT INTO users (email, password_hash, password_salt, nama, jabatan, role, status, created_at)
         VALUES (?, ?, ?, ?, ?, ?, 'Aktif', datetime('now'))`
      )
      .run(email, hash, salt, nama, jabatan, role);
    return {
      userId: `usr-${ins.lastInsertRowid}`,
      email,
      nama,
      jabatan,
      role,
    };
  };

  const svpUser = ensureUser("batch3-svp@sun89.id", "SVP Batch3", "administrator", "SVP");
  const financeUser = ensureUser("batch3-fin@sun89.id", "Finance Batch3", "finance", "Finance");
  const financeToken = generateToken(financeUser);
  process.env.AUTH_TOKEN = financeToken;
  (globalThis as any).localStorage.setItem("auth_token", financeToken);
  (globalThis as any).localStorage.setItem(
    "auth_user",
    JSON.stringify({ userId: financeUser.userId, nama: financeUser.nama, role: "finance" })
  );
  permissionStore.hydrateSession("finance", { notify: false });

  const apiOrder = new ApiOrderProvider(`${baseUrl}/api`);
  await apiOrder.initFromApi();
  orderRepository.setProvider(apiOrder);

  const apiFinance = new ApiFinanceProvider(`${baseUrl}/api`);
  await apiFinance.initFromApi();
  financeRepository.setProvider(apiFinance);
  financeStore.syncFromRepository();

  const activePms = dbPaymentMethodRepository.getActive(db);
  const bankPm = activePms.find((m) => !/tunai|cash/i.test(String(m.nama_metode || ""))) || activePms[0];
  const cashPm = activePms.find((m) => /tunai|cash/i.test(String(m.nama_metode || m.bank || ""))) || activePms[0];
  assert.ok(bankPm && cashPm, "Master payment methods must exist in isolated DB");

  t.after(() => {
    process.env.AUTH_TOKEN = prevAuthToken;
    orderRepository.setProvider(new ApiOrderProvider());
    financeRepository.setProvider(new ApiFinanceProvider());
    server.closeAllConnections?.();
    server.close();
  });

  await t.test("BUG-10A: Category classifier parity for Perpanjangan 5 Tahun variants & aliases", () => {
    assert.strictEqual(normalizeProfitCategoryKey("Perpanjangan 5 Tahun"), "perpanjangan-5-tahun");
    assert.strictEqual(normalizeProfitCategoryKey("Perpanjangan Plat 5 Thn"), "perpanjangan-5-tahun");
    assert.strictEqual(normalizeProfitCategoryKey("Ganti Plat Kendaraan"), "perpanjangan-5-tahun");
    assert.strictEqual(normalizeProfitCategoryKey("Ganti Kaleng R4"), "perpanjangan-5-tahun");
    assert.strictEqual(normalizeProfitCategoryKey("Perpanjangan STNK", "svc-perp-5th"), "perpanjangan-5-tahun");
    assert.strictEqual(normalizeProfitCategoryKey("Perpanjangan 1 Tahun"), "perpanjangan-1-tahun");
  });

  await t.test("BUG-10B: Namespace-separated deduplication preserves duplicate invoice ref, cross-ID collision, & Data Penjualan parity", () => {
    const duplicateSalesRows: Record<string, any[]> = {
      "perpanjangan-5-tahun": [
        {
          id: "1",
          "Nomor Order": "ORD-1126-501",
          "No Invoice": "INV-SHARED-5TH",
          "Nama Customer": "Pelanggan 5Th A",
          "Plat No": "B 5001 THN",
          "Jenis Pengurusan": "Perpanjangan 5 Tahun",
          "Tanggal Uang Masuk": "2026-11-25",
          "Uang Masuk dari Konsumen": 2000000,
          "Biaya Pokok Samsat": 1500000,
          Profit: 500000,
          "Status Pengerjaan": "Dalam Proses",
          "Status Pembayaran": "Lunas",
        },
        {
          // Duplicate invoice reference ("INV-SHARED-5TH") with distinct orderNo ("ORD-1126-502")
          id: "2",
          "Nomor Order": "ORD-1126-502",
          "No Invoice": "INV-SHARED-5TH",
          "Nama Customer": "Pelanggan 5Th B",
          "Plat No": "B 5002 THN",
          "Jenis Pengurusan": "Perpanjangan 5 Tahun",
          "Tanggal Uang Masuk": "2026-11-25",
          "Uang Masuk dari Konsumen": 1800000,
          "Biaya Pokok Samsat": 1300000,
          Profit: 500000,
          "Status Pengerjaan": "Dalam Proses",
          "Status Pembayaran": "Lunas",
        },
        {
          // Row whose No Invoice equals Row D's Nomor Order (cross-namespace collision test)
          id: "3",
          "Nomor Order": "ORD-1126-503",
          "No Invoice": "ORD-CROSS-504",
          "Nama Customer": "Pelanggan 5Th C",
          "Plat No": "B 5003 THN",
          "Jenis Pengurusan": "Perpanjangan 5 Tahun",
          "Tanggal Uang Masuk": "2026-11-25",
          "Uang Masuk dari Konsumen": 1500000,
          "Biaya Pokok Samsat": 1100000,
          Profit: 400000,
          "Status Pengerjaan": "Dalam Proses",
          "Status Pembayaran": "Lunas",
        },
        {
          // Row D whose Nomor Order matches Row C's No Invoice ("ORD-CROSS-504")
          id: "4",
          "Nomor Order": "ORD-CROSS-504",
          "No Invoice": "INV-1126-504",
          "Nama Customer": "Pelanggan 5Th D",
          "Plat No": "B 5004 THN",
          "Jenis Pengurusan": "Perpanjangan 5 Tahun",
          "Tanggal Uang Masuk": "2026-11-25",
          "Uang Masuk dari Konsumen": 1200000,
          "Biaya Pokok Samsat": 900000,
          Profit: 300000,
          "Status Pengerjaan": "Dalam Proses",
          "Status Pembayaran": "Lunas",
        },
        {
          // Unverified payment must keep profit = 0 and never drop valid count
          id: "5",
          "Nomor Order": "ORD-1126-505",
          "No Invoice": "INV-1126-505",
          "Nama Customer": "Pelanggan Unverified 5Th",
          "Plat No": "B 5005 THN",
          "Jenis Pengurusan": "Perpanjangan 5 Tahun",
          "Uang Masuk dari Konsumen": 0,
          "Biaya Pokok Samsat": 1000000,
          Profit: 0,
          "Status Pengerjaan": "Dalam Proses",
          "Status Pembayaran": "Belum Lunas",
        },
        {
          // Cancelled order must be excluded
          id: "6",
          "Nomor Order": "ORD-1126-506",
          "No Invoice": "INV-1126-506",
          "Nama Customer": "Pelanggan Batal 5Th",
          "Plat No": "B 5006 THN",
          "Jenis Pengurusan": "Perpanjangan 5 Tahun",
          isCancelled: true,
          "Uang Masuk dari Konsumen": 0,
          "Biaya Pokok Samsat": 1000000,
          Profit: 0,
          "Status Pengerjaan": "Dibatalkan",
          "Status Pembayaran": "Dibatalkan",
        },
      ],
    };

    const profitSrc = [
      {
        id: 1,
        orderNo: "ORD-1126-501",
        invoice: "INV-SHARED-5TH",
        pengurusan: "Perpanjangan 5 Tahun",
        uangMasuk: 2000000,
        matchedCOGS: 1500000,
        profit: 500000,
        verifiedPaymentCount: 1,
        holdStatus: "NONE",
      },
      {
        id: 2,
        orderNo: "ORD-1126-502",
        invoice: "INV-SHARED-5TH",
        pengurusan: "Perpanjangan 5 Tahun",
        uangMasuk: 1800000,
        matchedCOGS: 1300000,
        profit: 500000,
        verifiedPaymentCount: 1,
        holdStatus: "NONE",
      },
      {
        // Profit row whose numeric id=4 and invoice="INV-1126-504"
        id: 4,
        orderNo: "ORD-CROSS-504",
        invoice: "INV-1126-504",
        pengurusan: "Perpanjangan 5 Tahun",
        uangMasuk: 1200000,
        matchedCOGS: 900000,
        profit: 300000,
        verifiedPaymentCount: 1,
        holdStatus: "NONE",
      },
    ];

    const { rows, dataExceptions } = reconcileSalesAndProfitRows({
      categories: CANONICAL_SALES_CATEGORIES,
      getCategoryRows: (cat) => duplicateSalesRows[cat] || [],
      profitSource: profitSrc,
      serviceMetadata: CANONICAL_SERVICES_METADATA,
      resolveRowPaymentInfo: (_src, uangMasukVal) => ({
        paymentMethodId: uangMasukVal > 0 ? bankPm.id : null,
        paymentMethodIds: uangMasukVal > 0 ? [bankPm.id] : [],
        paymentMethodLabel: uangMasukVal > 0 ? "Transfer Bank" : "Belum Bayar",
        paymentBreakdown: [],
        hasVerifiedPayment: uangMasukVal > 0,
      }),
    });

    const rows5Th = rows.filter((r) => r.categoryKey === "perpanjangan-5-tahun");
    assert.strictEqual(rows5Th.length, 5, "All 5 non-cancelled 5-year orders must be retained (no collision drop)");
    const sumProfit = rows5Th.reduce((s, r) => s + r.profit, 0);
    assert.strictEqual(sumProfit, 1700000, "Total Perpanjangan 5 Tahun profit must equal 500k+500k+400k+300k+0");
    assert.ok(
      dataExceptions.some((e) => e.type === "DUPLICATE_INVOICE_REFERENCE" && e.invoiceNo === "INV-SHARED-5TH"),
      "Duplicate invoice reference must be reported in dataExceptions"
    );

    // Filtering by payment method must exclude unpaid row (uangMasuk === 0)
    const methodFiltered = applyProfitRowFilters(rows5Th, { selectedMethod: bankPm.id });
    assert.strictEqual(methodFiltered.length, 4, "Method filter must exclude unverified/unpaid row");
  });

  await t.test("BUG-10C: End-to-end DB + Store Perpanjangan 5 Tahun parity (valid, multiple, cancelled, unverified, Lunas)", async () => {
    const created5ThValid = orderService.createOrder(
      {
        customer: "E2E 5Th Lunas",
        namaPemilik: "Owner 5Th 1",
        nomorHP: "081355500001",
        layanan: "Perpanjangan 5 Tahun",
        serviceId: "svc-perp-5th",
        nopol: "B 5501 TST",
        biayaSamsat: 1400000,
        biayaJasa: 500000,
        totalEstimasi: 1900000,
        payment: {
          tipePembayaran: "Bayar di Awal",
          metodePembayaran: bankPm.nama_metode,
          paymentMethodId: bankPm.id,
          totalBiaya: 1900000,
          dibayar: 1900000,
          nominalDibayarAwal: 1900000,
          isPaymentVerified: true,
        },
      },
      financeUser as any
    );

    const created5ThAlias = orderService.createOrder(
      {
        customer: "E2E 5Th Alias",
        namaPemilik: "Owner 5Th 2",
        nomorHP: "081355500002",
        layanan: "Perpanjangan Plat 5 Thn",
        serviceId: "svc-perp-5th",
        nopol: "B 5502 TST",
        biayaSamsat: 1100000,
        biayaJasa: 400000,
        totalEstimasi: 1500000,
        payment: {
          tipePembayaran: "Bayar di Awal",
          metodePembayaran: cashPm.nama_metode,
          paymentMethodId: cashPm.id,
          totalBiaya: 1500000,
          dibayar: 1500000,
          nominalDibayarAwal: 1500000,
          isPaymentVerified: true,
        },
      },
      financeUser as any
    );

    const created5ThUnverified = orderService.createOrder(
      {
        customer: "E2E 5Th Unverified",
        namaPemilik: "Owner 5Th 3",
        nomorHP: "081355500003",
        layanan: "Perpanjangan 5 Tahun",
        serviceId: "svc-perp-5th",
        nopol: "B 5503 TST",
        biayaSamsat: 1000000,
        biayaJasa: 500000,
        totalEstimasi: 1500000,
        payment: {
          tipePembayaran: "Bayar di Awal",
          metodePembayaran: bankPm.nama_metode,
          paymentMethodId: bankPm.id,
          totalBiaya: 1500000,
          nominalDibayarAwal: 1500000,
          isPaymentVerified: false,
        },
      },
      financeUser as any
    );

    const created5ThCancel = orderService.createOrder(
      {
        customer: "E2E 5Th Cancelled",
        namaPemilik: "Owner 5Th 4",
        nomorHP: "081355500004",
        layanan: "Perpanjangan 5 Tahun",
        serviceId: "svc-perp-5th",
        nopol: "B 5504 TST",
        biayaSamsat: 1000000,
        biayaJasa: 500000,
        totalEstimasi: 1500000,
      },
      financeUser as any
    );
    orderService.cancelOrder(created5ThCancel.orderNo, "Test cancel 5 tahun", svpUser as any);
    await apiOrder.initFromApi();
    await apiFinance.initFromApi();
    financeStore.syncFromRepository();

    const salesRows5Th = financeStore.getContractData("perpanjangan-5-tahun").filter(
      (r: any) =>
        [
          created5ThValid.orderNo,
          created5ThAlias.orderNo,
          created5ThUnverified.orderNo,
          created5ThCancel.orderNo,
        ].includes(r["Nomor Order"])
    );
    const activeSales5Th = salesRows5Th.filter((r: any) => r["Status Pengerjaan"] !== "Dibatalkan");
    assert.strictEqual(activeSales5Th.length, 3);

    const backendProfit5Th = dbFinanceRepository.getProfitList({ category: "perpanjangan-5-tahun" });
    const testProfitItems = backendProfit5Th.filter((p) =>
      [created5ThValid.orderNo, created5ThAlias.orderNo, created5ThUnverified.orderNo].includes(p.orderNo)
    );
    assert.strictEqual(testProfitItems.length, 3, "Backend category filter must include serviceId/alias 5-year orders");

    const { rows: reconciled } = reconcileSalesAndProfitRows({
      categories: ["perpanjangan-5-tahun"],
      getCategoryRows: () => activeSales5Th,
      profitSource: testProfitItems,
      serviceMetadata: CANONICAL_SERVICES_METADATA,
      resolveRowPaymentInfo: (_src, val) => ({
        paymentMethodId: val > 0 ? bankPm.id : null,
        paymentMethodIds: val > 0 ? [bankPm.id] : [],
        paymentMethodLabel: val > 0 ? "Transfer Bank" : "Belum Bayar",
        paymentBreakdown: [],
        hasVerifiedPayment: val > 0,
      }),
    });

    assert.strictEqual(reconciled.length, activeSales5Th.length, "Profit count must match non-cancelled Data Penjualan 5 Tahun");
    const salesTotalProfit = activeSales5Th.reduce((s: number, r: any) => s + Number(r.Profit || 0), 0);
    const reconciledTotalProfit = reconciled.reduce((s, r) => s + r.profit, 0);
    assert.strictEqual(reconciledTotalProfit, salesTotalProfit, "Reconciled 5-Year Profit total must match Data Penjualan");
    assert.strictEqual(reconciledTotalProfit, 900000);
  });

  await t.test("BUG-11: Payment method standardization, duplicate Transfer Bank disambiguation, inactive, missing bank & React keys", () => {
    // 1. Transfer Bank & Cash/Tunai canonical labels
    assert.strictEqual(formatPaymentMethodDisplayLabel("Transfer Bank"), "Transfer Bank");
    assert.strictEqual(formatPaymentMethodDisplayLabel({ nama_metode: "Transfer Bank", bank: "BCA" }), "Transfer BCA");
    assert.strictEqual(formatPaymentMethodDisplayLabel({ nama_metode: "Transfer Bank", bank: "" }), "Transfer Bank");
    assert.strictEqual(formatPaymentMethodDisplayLabel("Cash"), "Tunai");
    assert.strictEqual(formatPaymentMethodDisplayLabel("Tunai (Kas Fisik)"), "Tunai");
    assert.strictEqual(formatPaymentMethodDisplayLabel("-"), "-");

    // 2. QRIS unsupported by Master Data business rule (400 VALIDATION_ERROR)
    assert.throws(
      () => paymentMethodService.create({ nama_metode: "QRIS", bank: "QRIS" }, svpUser as any),
      (err: any) => err?.statusCode === 400 && err?.code === "VALIDATION_ERROR"
    );

    // 3. Duplicate "Transfer Bank" records + inactive method disambiguation & unique ID keys
    const duplicateMethods = [
      { id: "pm-bca-dup", nama_metode: "Transfer Bank", bank: "BCA", nama_rekening: "PT SUN89", nomor_rekening: "111-222", status: "Aktif" },
      { id: "pm-bca-old", nama_metode: "Transfer Bank", bank: "BCA", nama_rekening: "PT SUN89 Old", nomor_rekening: "333-444", status: "Nonaktif" },
      { id: "pm-mandiri-1", nama_metode: "Transfer Bank", bank: "Mandiri", nama_rekening: "PT SUN89", nomor_rekening: "555-666", status: "Aktif" },
      { id: "pm-cash-1", nama_metode: "Cash", bank: "Tunai", nama_rekening: "", nomor_rekening: "", status: "Aktif" },
    ];
    const labelMap = buildPaymentMethodLabelMap(duplicateMethods);
    assert.strictEqual(labelMap.get("pm-bca-dup")?.dropdownLabel, "Transfer BCA (111-222)");
    assert.strictEqual(labelMap.get("pm-bca-old")?.dropdownLabel, "Transfer BCA (333-444) (Nonaktif)");
    assert.strictEqual(labelMap.get("pm-mandiri-1")?.dropdownLabel, "Transfer Mandiri");
    assert.strictEqual(labelMap.get("pm-cash-1")?.dropdownLabel, "Tunai");

    assert.strictEqual(
      resolveCanonicalPaymentMethod({ id: "pm-bca-old", metode: "Transfer Bank" }, duplicateMethods)?.id,
      "pm-bca-old"
    );
    assert.strictEqual(
      formatPaymentMethodDropdownLabel({ nama_metode: "Cash", bank: "Tunai", status: "Aktif" }),
      "Tunai"
    );

    // 4. Empty / unlinked rendering & canonical Tunai Badge rendering
    assert.strictEqual(extractPlainTextFromNode(renderPaymentMethodCell({ paymentMethod: "-" })), "—");
    assert.strictEqual(formatPaymentMethodExportText({ paymentMethod: "-" }), "—");
    const tunaiCellHtml = renderToStaticMarkup(renderPaymentMethodCell({ paymentMethod: "CASH" }));
    assert.ok(tunaiCellHtml.includes('data-slot="badge"'), "Tunai cell must render standardized Badge component");
    assert.ok(tunaiCellHtml.includes("Tunai") && !tunaiCellHtml.includes("Cash"));

    // 5. Verify UI components bind unique method IDs in SelectItems (no value={m.nama_metode} collision)
    const buatOrderSrc = fs.readFileSync(path.resolve("src/app/components/BuatOrder.tsx"), "utf8");
    const financeContentSrc = fs.readFileSync(path.resolve("src/app/components/FinanceContent.tsx"), "utf8");
    assert.ok(!buatOrderSrc.includes('<SelectItem key={m.id} value={m.nama_metode}'), "BuatOrder must bind SelectItem by m.id");
    assert.ok(!financeContentSrc.includes('<SelectItem key={m.id} value={m.nama_metode}'), "FinanceContent Pelunasan/Cashback must bind SelectItem by m.id");
  });

  await t.test("BUG-12: FinanceStatusBadge single export, domain statuses, unknown fallback & unified styling", () => {
    // 1. No duplicate PlainTextStatus override exported as FinanceStatusBadge from financeFormatters
    assert.strictEqual(
      FormattersFinanceStatusBadge,
      FinanceStatusBadge,
      "financeFormatters.FinanceStatusBadge must reference canonical ui/badge FinanceStatusBadge"
    );

    // 2. Check all required domain statuses
    assert.strictEqual(getFinanceStatusVariant("Belum Lunas", "payment"), "danger");
    assert.strictEqual(getFinanceStatusVariant("Kurang Bayar", "payment"), "warning");
    assert.strictEqual(getFinanceStatusVariant("Lunas", "payment"), "success");
    assert.strictEqual(getFinanceStatusVariant("Menunggu Verifikasi", "payment"), "warning");
    assert.strictEqual(getFinanceStatusVariant("MENUNGGU_BUKTI", "payment"), "warning");
    assert.strictEqual(getFinanceStatusVariant("TERVERIFIKASI", "payment"), "success");
    assert.strictEqual(getFinanceStatusVariant("Profit Terpending", "general"), "warning");
    assert.strictEqual(getFinanceStatusVariant("Profit Realized", "general"), "success");
    assert.strictEqual(getFinanceStatusVariant("Cashback Terpending", "cashback"), "warning");
    assert.strictEqual(getFinanceStatusVariant("Pending", "cashback"), "warning");
    assert.strictEqual(getFinanceStatusVariant("Diajukan", "reimbursement"), "info");
    assert.strictEqual(getFinanceStatusVariant("Sedang Ditinjau", "reimbursement"), "warning");
    assert.strictEqual(getFinanceStatusVariant("Disetujui", "reimbursement"), "success");
    assert.strictEqual(getFinanceStatusVariant("Dibayar", "reimbursement"), "purple");
    assert.strictEqual(getFinanceStatusVariant("Ditolak", "reimbursement"), "danger");

    // 3. Unknown status falls back safely to neutral standardized Badge without crashing
    assert.strictEqual(getFinanceStatusVariant("UNKNOWN_CUSTOM_STATUS", "general"), "neutral");
    const unknownHtml = renderToStaticMarkup(
      React.createElement(FinanceStatusBadge, { status: "UNKNOWN_CUSTOM_STATUS" })
    );
    assert.ok(unknownHtml.includes('data-slot="badge"'));
    assert.ok(unknownHtml.includes("bg-status-neutral-bg"));
    assert.ok(unknownHtml.includes("rounded-md"));
    assert.ok(unknownHtml.includes("h-5 px-2 py-0 text-[11px] leading-none font-medium"));
    assert.ok(unknownHtml.includes("UNKNOWN_CUSTOM_STATUS"));

    const profitPendingHtml = renderToStaticMarkup(
      React.createElement(FinanceStatusBadge, { status: "Profit Terpending" })
    );
    assert.ok(profitPendingHtml.includes("bg-status-warning-bg"));
    const directBadgeHtml = renderToStaticMarkup(
      React.createElement(Badge, { variant: "neutral", preserveCase: true }, "Info")
    );
    assert.ok(directBadgeHtml.includes("h-5 px-2 py-0"));
  });
});
