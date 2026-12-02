import "./setup-test-portal-shim";
import test from "node:test";
import assert from "node:assert/strict";
import http from "node:http";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { createApp } from "../server/src/app";
import { db } from "../server/src/database/db";
import { permissionStore } from "../src/app/data/permissionStore";
import { orderRepository } from "../src/data/repositories/orderRepository";
import { financeRepository } from "../src/data/repositories/financeRepository";
import { ApiOrderProvider } from "../src/data/api/apiOrderProvider";
import { ApiFinanceProvider } from "../src/data/api/apiFinanceProvider";
import { orderStore } from "../src/app/data/orderStore";
import { financeStore } from "../src/app/data/financeStore";
import {
  resolveOrderSalesCategory,
  projectOrderToContractRow,
} from "../src/app/data/penjualanContractData";

function startTestServer(): Promise<{ server: http.Server; baseUrl: string }> {
  return new Promise((resolve) => {
    const app = createApp();
    const server = http.createServer(app);
    server.listen(0, () => {
      const addr = server.address();
      const port = typeof addr === "object" && addr ? addr.port : 0;
      resolve({ server, baseUrl: `http://127.0.0.1:${port}` });
    });
  });
}

test("Data Penjualan Field Persistence & Round-Trip Integrity Suite", async (t) => {
  const { server, baseUrl } = await startTestServer();
  const prevToken = process.env.AUTH_TOKEN;
  const originalFetch = globalThis.fetch;

  globalThis.fetch = ((input: RequestInfo | URL, init?: RequestInit) => {
    const rawUrl = typeof input === "string" ? input : input instanceof URL ? input.toString() : input.url;
    const rewritten = rawUrl.startsWith("/api")
      ? `${baseUrl}${rawUrl}`
      : rawUrl.replace(/^https?:\/\/(localhost|127\.0\.0\.1):(3000|3001)/, baseUrl);
    return originalFetch(rewritten, init);
  }) as typeof fetch;

  let svpToken = "";

  try {
    const loginRes = await fetch(`${baseUrl}/api/auth/login`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ email: "svp@birojasa.com", password: "admin123" }),
    });
    assert.strictEqual(loginRes.status, 200);
    const loginBody = (await loginRes.json()) as any;
    svpToken = loginBody.data.token as string;
    process.env.AUTH_TOKEN = svpToken;
    globalThis.localStorage.setItem("sun89_auth_token", svpToken);

    permissionStore.hydrateSession("administrator", { notify: false });
    orderRepository.setProvider?.(new ApiOrderProvider(`${baseUrl}/api`));
    financeRepository.setProvider?.(new ApiFinanceProvider(`${baseUrl}/api`));
    await orderRepository.refresh?.(true);
    await financeRepository.initFromApi?.();

    const pmRes = await fetch(`${baseUrl}/api/payment-methods`, {
      headers: { Authorization: `Bearer ${svpToken}` },
    });
    assert.strictEqual(pmRes.status, 200);
    const pmBody = (await pmRes.json()) as any;
    const activePms = (pmBody.data || []).filter((m: any) => m.is_active !== 0);
    assert.ok(activePms.length >= 1, "Database seed must contain at least one active payment method");
    const pmMasuk1 = activePms[0];
    const pmKeluar1 = activePms[activePms.length > 1 ? 1 : 0];
    const pmMasuk2 = pmKeluar1;
    const pmKeluar2 = pmMasuk1;

    let createdOrderNo = "";
    let originalInvoiceNo = "";

    await t.test("1. Create Perpanjangan 1 Tahun preserves dates, partial payment, Biaya Lainnya, Provinsi, Status Kepemilikan, and BPKB/Keterangan fields", async () => {
      const addRes = await financeStore.addContractDataAsync("perpanjangan-1-tahun", [
        {
          "Tanggal Masuk Berkas": "15/11/2026",
          "Tanggal Uang Masuk": "16/11/2026",
          "Tanggal Uang Keluar": "17/11/2026",
          "Nama Customer": "PT Uji Persisten",
          "Nama Pemilik": "Budi Direktur",
          "Nomor HP": "081234567890",
          "No HP": "081234567890",
          "Status Kepemilikan": "Perusahaan",
          Alamat: "Jl. Sudirman No. 89, Karet, Setiabudi, Jakarta Selatan, DKI Jakarta",
          Provinsi: "DKI Jakarta",
          "Kota/Kabupaten": "Jakarta Selatan",
          Kecamatan: "Setiabudi",
          "Kelurahan/Desa": "Karet",
          structuredAddress: {
            kota: "Jakarta Selatan",
            kecamatan: "Setiabudi",
            kelurahan: "Karet",
            provinsi: "DKI Jakarta",
            detail: "Jl. Sudirman",
            rtRw: "001/002",
            nomor: "89",
            landmark: "Depan Halte",
          },
          Samsat: "Polda Metro Jaya",
          "Samsat Asal": "Polda Metro Jaya",
          "Samsat Tujuan": "Samsat Jaksel",
          "Plat No": "B 8989 TEST",
          Nopol: "B 8989 TEST",
          "Jenis Kendaraan": "Mobil",
          "R4 / R2": "R4",
          "Jenis Pengurusan": "Perpanjangan STNK 1 Tahun",
          "Status Pengerjaan": "Dalam Proses",
          "Dokumen BPKB": "Ada",
          BPKB: "Ada",
          "Keterangan Dokumen BPKB": "BPKB asli dititip di brankas",
          "Status BPKB": "Disimpan Kantor",
          "Tanda Terima": "TT-2026-001",
          "Nomor Tanda Terima": "TT-2026-001",
          "TTB BPKB": "TTB-2026-001",
          "Skema Pembayaran": "Bayar di Awal",
          "Uang Masuk dari Konsumen": 500000,
          "Metode Pembayaran Masuk": pmMasuk1.nama_metode,
          "Bank Uang Masuk": pmMasuk1.bank || pmMasuk1.nama_metode,
          "Nama Rekening Masuk": pmMasuk1.nama_rekening || "PT SUN89",
          "Nomor Rekening Masuk": pmMasuk1.nomor_rekening || "1234567890",
          paymentMethodIdMasuk: pmMasuk1.id,
          "Biaya Pokok Samsat": 300000,
          "Biaya Jasa": 250000,
          "Biaya Antar Jemput": 50000,
          "Biaya Lainnya": 25000,
          "Nama Penerima": "Andi Messenger",
          "Bank Uang Keluar": pmKeluar1.bank || pmKeluar1.nama_metode,
          "Metode Pembayaran Keluar": pmKeluar1.nama_metode,
          "Staf Pengirim": "Siti",
          "Nomor Rekening Pengirim": "111222333",
          "Nomor Rekening Penerima": pmKeluar1.nomor_rekening || "444555666",
          paymentMethodIdKeluar: pmKeluar1.id,
          Keterangan: "Catatan audit penjualan lengkap",
        },
      ]);

      assert.strictEqual(addRes.success, true, `Expected addRes success, got: ${JSON.stringify(addRes)}`);
      assert.strictEqual(addRes.savedOrderNos.length, 1);
      createdOrderNo = addRes.savedOrderNos[0];

      // Fetch directly from backend API (backed by SQLite)
      const orderApiRes = await fetch(`${baseUrl}/api/orders/${encodeURIComponent(createdOrderNo)}`, {
        headers: { Authorization: `Bearer ${svpToken}` },
      });
      assert.strictEqual(orderApiRes.status, 200);
      const orderJson = (await orderApiRes.json()) as any;
      const savedOrder = orderJson.data;

      assert.strictEqual(savedOrder.tanggalMasukBerkas, "2026-11-15", "Tanggal Masuk Berkas must normalize DD/MM/YYYY -> YYYY-MM-DD");
      assert.match(String(savedOrder.createdAt || ""), /^\d{4}-\d{2}-\d{2}/, "createdAt must remain record creation date");
      assert.strictEqual(savedOrder.statusKepemilikan || savedOrder.kepemilikanKendaraan, "Perusahaan");
      assert.strictEqual(savedOrder.alamatPenjemputan?.provinsi, "DKI Jakarta");
      assert.strictEqual(savedOrder.biayaSamsat, 300000);
      assert.strictEqual(savedOrder.biayaJasa, 250000);
      assert.strictEqual(savedOrder.biayaAntarJemput, 50000);
      assert.strictEqual(savedOrder.biayaLainnya, 25000);
      assert.strictEqual(savedOrder.totalEstimasi, 625000);
      assert.strictEqual(savedOrder.payment?.dibayar, 500000, "Partial payment uangMasuk must persist without being zeroed");
      assert.strictEqual(savedOrder.payment?.tipePembayaran, "Bayar di Awal");
      assert.strictEqual(savedOrder.payment?.tanggalBayar, "2026-11-16");
      assert.strictEqual(savedOrder.tanggalPengeluaranSamsat, "2026-11-17");
      assert.strictEqual(savedOrder.dokumenBPKB || savedOrder.bpkb, "Ada");
      assert.strictEqual(savedOrder.keteranganDokumenBPKB, "BPKB asli dititip di brankas");
      assert.strictEqual(savedOrder.nomorTandaTerima || savedOrder.tandaTerima, "TT-2026-001");
      assert.strictEqual(savedOrder.ttbBPKB, "TTB-2026-001");
      assert.strictEqual(savedOrder.catatanOrder, "Catatan audit penjualan lengkap");

      originalInvoiceNo = savedOrder.noInvoice || savedOrder.payment?.invoiceNo || "";
      assert.ok(originalInvoiceNo.length > 0, "Backend must assign an authoritative invoice number");

      // Check SQLite finance_invoices directly
      const invRow = db
        .prepare(
          "SELECT invoice_no, status, total_tagihan, dibayar, sisa, biaya_samsat, biaya_jasa, biaya_antar_jemput, biaya_lainnya, data_json FROM finance_invoices WHERE order_no = ?"
        )
        .get(createdOrderNo) as any;

      assert.ok(invRow, "finance_invoices row must exist for created order");
      assert.strictEqual(invRow.invoice_no, originalInvoiceNo);
      assert.strictEqual(Number(invRow.total_tagihan), 625000);
      assert.strictEqual(Number(invRow.dibayar), 500000);
      assert.strictEqual(Number(invRow.sisa), 125000);
      assert.strictEqual(invRow.status, "PARTIAL");
      assert.strictEqual(Number(invRow.biaya_samsat), 300000);
      assert.strictEqual(Number(invRow.biaya_jasa), 250000);
      assert.strictEqual(Number(invRow.biaya_antar_jemput), 50000);
      assert.strictEqual(Number(invRow.biaya_lainnya), 25000);
      const invDataJson = JSON.parse(invRow.data_json || "{}");
      assert.strictEqual(invDataJson.tanggalUangMasuk, "2026-11-16");
      assert.strictEqual(invDataJson.tandaTerima, "TT-2026-001");
      assert.strictEqual(invDataJson.ttbBPKB, "TTB-2026-001");

      // Re-hydrate stores & verify round-trip UI projection
      await orderRepository.refresh?.(true);
      await financeRepository.initFromApi?.();
      const hydratedOrder = orderRepository.getByOrderNo(createdOrderNo);
      const hydratedInv = financeRepository.getInvoiceByOrderNo(createdOrderNo);
      assert.ok(hydratedOrder && hydratedInv);

      const projected = projectOrderToContractRow(hydratedOrder, hydratedInv);
      assert.strictEqual(projected["Status Pembayaran"], "Kurang Bayar");
      assert.strictEqual(projected["Tanggal Masuk Berkas"], "15/11/2026");
      assert.strictEqual(projected["Tanggal Uang Masuk"], "16/11/2026");
      assert.strictEqual(projected["Tanggal Uang Keluar"], "17/11/2026");
      assert.strictEqual(projected["Status Kepemilikan"], "Perusahaan");
      assert.strictEqual(projected.provinsi, "DKI Jakarta");
      assert.strictEqual(projected["Uang Masuk dari Konsumen"], 500000);
      assert.strictEqual(projected["Biaya Pokok Samsat"], 300000);
      assert.strictEqual(projected["Biaya Jasa"], 250000);
      assert.strictEqual(projected["Biaya Antar Jemput"], 50000);
      assert.strictEqual(projected["Biaya Lainnya"], 25000);
      assert.strictEqual(projected["Keterangan Dokumen BPKB"], "BPKB asli dititip di brankas");
      assert.strictEqual(projected["Keterangan"], "Catatan audit penjualan lengkap");
      assert.strictEqual(projected["No Invoice"], originalInvoiceNo);
    });

    await t.test("2. Explicit Biaya Pokok Samsat = 0 & Biaya Jasa = 0 do not revert to SWDKLLJ 143000 or profit fallback, and Blokir STNK routes to lainnya", async () => {
      assert.strictEqual(resolveOrderSalesCategory("Blokir STNK"), "lainnya");
      assert.strictEqual(resolveOrderSalesCategory("Ganti Warna"), "lainnya");
      assert.strictEqual(resolveOrderSalesCategory("Perpanjangan STNK 1 Tahun"), "perpanjangan-1-tahun");

      const addRes = await financeStore.addContractDataAsync("lainnya", [
        {
          "Tanggal Masuk Berkas": "18/11/2026",
          "Tanggal Uang Masuk": "18/11/2026",
          "Nama Customer": "Zero Fee Customer",
          "Nomor HP": "081999888777",
          "No HP": "081999888777",
          Samsat: "Samsat Depok",
          "Samsat Asal": "Samsat Depok",
          "Plat No": "B 0000 ZERO",
          Nopol: "B 0000 ZERO",
          "Jenis Kendaraan": "Mobil",
          "R4 / R2": "R4",
          "Jenis Pengurusan": "Blokir STNK",
          "Status Pengerjaan": "Dalam Proses",
          "Dokumen BPKB": "Tidak Ada",
          "Skema Pembayaran": "Bayar di Awal",
          "Uang Masuk dari Konsumen": 150000,
          "Metode Pembayaran Masuk": pmMasuk1.nama_metode,
          "Bank Uang Masuk": pmMasuk1.bank || pmMasuk1.nama_metode,
          paymentMethodIdMasuk: pmMasuk1.id,
          "Biaya Pokok Samsat": 0,
          "Biaya Jasa": 0,
          "Biaya Antar Jemput": 0,
          "Biaya Lainnya": 150000,
        },
      ]);

      assert.strictEqual(addRes.success, true, `Zero-fee create failed: ${JSON.stringify(addRes)}`);
      const zeroOrderNo = addRes.savedOrderNos[0];

      await orderRepository.refresh?.(true);
      await financeRepository.initFromApi?.();
      const hydratedOrder = orderRepository.getByOrderNo(zeroOrderNo);
      const hydratedInv = financeRepository.getInvoiceByOrderNo(zeroOrderNo);
      assert.ok(hydratedOrder && hydratedInv);

      assert.strictEqual(hydratedOrder.biayaSamsat, 0, "Explicit 0 Biaya Pokok Samsat must not inflate to 143000");
      assert.strictEqual(hydratedOrder.swdkllj, 0, "Explicit 0 Biaya Pokok Samsat must keep swdkllj at 0");
      assert.strictEqual(hydratedOrder.biayaJasa, 0, "Explicit 0 Biaya Jasa must remain 0, not profit");
      assert.strictEqual(hydratedOrder.biayaLainnya, 150000);
      assert.strictEqual(hydratedOrder.totalEstimasi, 150000);

      const projected = projectOrderToContractRow(hydratedOrder, hydratedInv);
      assert.strictEqual(projected["Biaya Pokok Samsat"], 0);
      assert.strictEqual(projected["Biaya Jasa"], 0);
      assert.strictEqual(projected["Biaya Lainnya"], 150000);
      assert.strictEqual(resolveOrderSalesCategory(projected["Jenis Pengurusan"]), "lainnya");
    });

    await t.test("3. Edit order via updateContractDataAsync preserves explicit 0 Samsat, Biaya Lainnya, Skema Pembayaran, paymentMethodId, dates, BPKB notes, and invoice immutability", async () => {
      assert.ok(createdOrderNo, "Prerequisite order from test 1 must exist");

      const updated = await financeStore.updateContractDataAsync("perpanjangan-1-tahun", createdOrderNo, {
        "Tanggal Masuk Berkas": "20/11/2026",
        "Tanggal Uang Masuk": "21/11/2026",
        "Tanggal Uang Keluar": "22/11/2026",
        "Biaya Pokok Samsat": 0,
        "Biaya Jasa": 250000,
        "Biaya Antar Jemput": 50000,
        "Biaya Lainnya": 40000,
        "Skema Pembayaran": "Bayar di Akhir",
        "Uang Masuk dari Konsumen": 340000,
        paymentMethodIdMasuk: pmMasuk2.id,
        paymentMethodIdKeluar: pmKeluar2.id,
        "Keterangan Dokumen BPKB": "BPKB sudah diserahkan ke pemilik",
        "No Invoice": "INV-FORGED-9999",
      });

      assert.strictEqual(updated.success, true, `updateContractDataAsync must succeed, got: ${JSON.stringify(updated)}`);

      // Check SQLite + API state after refresh
      const orderApiRes = await fetch(`${baseUrl}/api/orders/${encodeURIComponent(createdOrderNo)}`, {
        headers: { Authorization: `Bearer ${svpToken}` },
      });
      assert.strictEqual(orderApiRes.status, 200);
      const savedOrder = ((await orderApiRes.json()) as any).data;

      assert.strictEqual(savedOrder.tanggalMasukBerkas, "2026-11-20");
      assert.strictEqual(savedOrder.tanggalPengeluaranSamsat, "2026-11-22");
      assert.strictEqual(savedOrder.biayaSamsat, 0, "Edited Biaya Pokok Samsat = 0 must persist");
      assert.strictEqual(savedOrder.swdkllj, 0);
      assert.strictEqual(savedOrder.biayaLainnya, 40000);
      assert.strictEqual(savedOrder.payment?.tipePembayaran, "Bayar di Akhir");
      assert.strictEqual(savedOrder.payment?.tanggalBayar, "2026-11-21");
      assert.strictEqual(savedOrder.paymentMethodIdMasuk || savedOrder.payment?.paymentMethodId, pmMasuk2.id);
      assert.strictEqual(savedOrder.paymentMethodIdKeluar, pmKeluar2.id);
      assert.strictEqual(savedOrder.keteranganDokumenBPKB, "BPKB sudah diserahkan ke pemilik");
      assert.strictEqual(
        savedOrder.noInvoice || savedOrder.payment?.invoiceNo,
        originalInvoiceNo,
        "No Invoice must remain immutable across Data Penjualan edits"
      );

      const invRow = db
        .prepare("SELECT invoice_no, biaya_samsat, biaya_lainnya, data_json FROM finance_invoices WHERE order_no = ?")
        .get(createdOrderNo) as any;
      assert.strictEqual(invRow.invoice_no, originalInvoiceNo, "finance_invoices.invoice_no must match orders.no_invoice");
      assert.strictEqual(Number(invRow.biaya_samsat), 0);
      assert.strictEqual(Number(invRow.biaya_lainnya), 40000);
      const invEditJson = JSON.parse(invRow.data_json || "{}");
      assert.strictEqual(invEditJson.tanggalUangMasuk, "2026-11-21");

      await orderRepository.refresh?.(true);
      await financeRepository.initFromApi?.();
      const hydratedOrder = orderRepository.getByOrderNo(createdOrderNo);
      const hydratedInv = financeRepository.getInvoiceByOrderNo(createdOrderNo);
      assert.ok(hydratedOrder && hydratedInv);

      const projected = projectOrderToContractRow(hydratedOrder, hydratedInv);
      assert.strictEqual(projected["Tanggal Masuk Berkas"], "20/11/2026");
      assert.strictEqual(projected["Tanggal Uang Masuk"], "21/11/2026");
      assert.strictEqual(projected["Tanggal Uang Keluar"], "22/11/2026");
      assert.strictEqual(projected["Biaya Pokok Samsat"], 0);
      assert.strictEqual(projected["Biaya Lainnya"], 40000);
      assert.strictEqual(projected["Skema Pembayaran"], "Bayar di Akhir");
      assert.strictEqual(projected["Keterangan Dokumen BPKB"], "BPKB sudah diserahkan ke pemilik");
      assert.strictEqual(projected["No Invoice"], originalInvoiceNo);
    });

    await t.test("4. FinanceAddPage UI contract has read-only No. Invoice, renamed Dokumen BPKB label, and Keterangan Dokumen BPKB field", () => {
      const currentDir = path.dirname(fileURLToPath(import.meta.url));
      const addPageSrc = fs.readFileSync(
        path.resolve(currentDir, "../src/app/components/FinanceAddPage.tsx"),
        "utf8"
      );
      assert.ok(addPageSrc.includes("Keterangan Dokumen BPKB"), "Tab 3 must expose Keterangan Dokumen BPKB");
      assert.ok(addPageSrc.includes("Otomatis oleh sistem"), "No. Invoice input must show server-generated hint");
    });

    await t.test("5. Buat Order flow via orderStore.addOrderAsync auto-projects to Data Penjualan with Biaya Lainnya, paymentMethodId, statusKepemilikan, provinsi, and unverified payment isolation", async () => {
      const createdOrder = await orderStore.addOrderAsync({
        customer: "PT Buat Order Terintegrasi",
        namaPemilik: "Andi Pemilik",
        nomorHP: "081277788899",
        layanan: "Perpanjangan 1 Tahun",
        serviceId: "svc-perp-1th",
        samsatAsalId: "samsat-jakarta-timur",
        metodeLayanan: "Antar Jemput",
        kepemilikanKendaraan: "Perusahaan",
        statusKepemilikan: "Perusahaan",
        jenisKendaraan: "Mobil",
        tahunKendaraan: "2023",
        nopol: "B 8901 BUAT",
        wilayahSamsatAsal: "Jakarta Timur",
        wilayahSamsatTujuan: "Jakarta Timur",
        pkbBerlakuSd: "2027-11-20",
        tahunPajak: "2026",
        bulanPajak: "November",
        nominalPkbTerakhir: 300000,
        nominalSwdkllj: 143000,
        pkb: 300000,
        swdkllj: 143000,
        dendaSwdkllj: 0,
        biayaJasa: 250000,
        biayaSamsat: 443000,
        biayaAntarJemput: 50000,
        biayaLainnya: 35000,
        totalEstimasi: 778000,
        paymentMethodId: pmMasuk1.id,
        paymentMethodIdMasuk: pmMasuk1.id,
        costBreakdown: [
          { itemId: "pajak-pkb", code: "PAJAK-PKB", name: "PKB", amount: 300000, category: "Pajak", source: "Kendaraan", isRequired: true },
          { itemId: "pajak-opsen", code: "PAJAK-OPSEN-PKB", name: "OPSEN PKB", amount: 143000, category: "Pajak", source: "Kendaraan", isRequired: true },
          { itemId: "fee-jasa", code: "FEE-01", name: "Biaya Jasa", amount: 250000, category: "Jasa", source: "BiayaLayanan", isRequired: true },
          { itemId: "fee-antar-jemput", code: "OPS-ANTARJEMPUT", name: "Layanan Antar Jemput Dokumen", amount: 50000, category: "Operasional", source: "Operasional", isRequired: false },
          { itemId: "bl-materai", code: "BIAYA-LAIN", name: "Biaya Materai & Map", amount: 35000, category: "Operasional", source: "BiayaLayanan", isRequired: false },
        ],
        costSnapshot: {
          serviceId: "svc-perp-1th",
          serviceName: "Perpanjangan 1 Tahun",
          samsatId: "samsat-jakarta-timur",
          samsatName: "Jakarta Timur",
          metodeLayanan: "Antar Jemput",
          biayaJasa: 250000,
          biayaSamsat: 443000,
          biayaAntarJemput: 50000,
          pkb: 300000,
          swdkllj: 143000,
          dendaSwdkllj: 0,
          totalEstimasi: 778000,
          breakdown: [
            { itemId: "pajak-pkb", code: "PAJAK-PKB", name: "PKB", amount: 300000, category: "Pajak", source: "Kendaraan", isRequired: true },
            { itemId: "pajak-opsen", code: "PAJAK-OPSEN-PKB", name: "OPSEN PKB", amount: 143000, category: "Pajak", source: "Kendaraan", isRequired: true },
            { itemId: "fee-jasa", code: "FEE-01", name: "Biaya Jasa", amount: 250000, category: "Jasa", source: "BiayaLayanan", isRequired: true },
            { itemId: "fee-antar-jemput", code: "OPS-ANTARJEMPUT", name: "Layanan Antar Jemput Dokumen", amount: 50000, category: "Operasional", source: "Operasional", isRequired: false },
            { itemId: "bl-materai", code: "BIAYA-LAIN", name: "Biaya Materai & Map", amount: 35000, category: "Operasional", source: "BiayaLayanan", isRequired: false },
          ],
          createdAt: new Date().toISOString(),
        } as any,
        alamatPenjemputan: {
          kota: "Jakarta Timur",
          kecamatan: "Matraman",
          kelurahan: "Pisangan Baru",
          provinsi: "Daerah Khusus Ibukota Jakarta",
          detail: "Jl. Matraman Raya No. 89",
          rtRw: "002/003",
          nomor: "89",
          landmark: "Dekat Pasar",
        },
        alamatPengantaran: {
          kota: "Jakarta Timur",
          kecamatan: "Matraman",
          kelurahan: "Pisangan Baru",
          provinsi: "Daerah Khusus Ibukota Jakarta",
          detail: "Jl. Matraman Raya No. 89",
          rtRw: "002/003",
          nomor: "89",
          landmark: "Dekat Pasar",
        },
        clientDocuments: {
          stnk: { name: "", label: "STNK Asli", status: "Belum Diunggah", isOptional: false },
        },
        orderSource: "Offline / Loket",
        createdBy: "Admin Loket",
        createdById: "usr-admin",
        createdByRole: "administrator",
        payment: {
          tipePembayaran: "Bayar di Awal",
          metodePembayaran: pmMasuk1.nama_metode,
          paymentMethodId: pmMasuk1.id,
          namaBank: pmMasuk1.bank || "BCA",
          namaRekening: pmMasuk1.nama_rekening || "",
          noRekening: pmMasuk1.nomor_rekening || "",
          statusPembayaran: "Kurang Bayar",
          totalBiaya: 778000,
          dibayar: 250000,
          kurang: 528000,
          overpayment: 0,
          nominalDibayarAwal: 250000,
          isPaymentVerified: false,
          paymentRecords: [
            {
              id: `pay-${Date.now()}`,
              nominal: 250000,
              tanggal: new Date().toISOString(),
              metodePembayaran: pmMasuk1.nama_metode,
              paymentMethodId: pmMasuk1.id,
              namaBank: pmMasuk1.bank || "BCA",
              statusVerifikasi: "MENUNGGU_BUKTI",
              uploadedBy: "Admin Loket",
            },
          ],
        } as any,
      } as any);

      assert.ok(createdOrder?.orderNo, "Buat Order must return canonical orderNo");

      // Verify SQLite orders + finance_invoices persistence (authorized internal staff auto-verifies initial Bayar di Awal)
      const invRow = db
        .prepare(
          "SELECT invoice_no, status, total_tagihan, dibayar, sisa, biaya_samsat, biaya_jasa, biaya_antar_jemput, biaya_lainnya FROM finance_invoices WHERE order_no = ?"
        )
        .get(createdOrder.orderNo) as any;

      assert.ok(invRow, "finance_invoices row must be created automatically for Buat Order");
      assert.strictEqual(Number(invRow.total_tagihan), 778000);
      assert.strictEqual(Number(invRow.dibayar), 250000, "Authorized staff Bayar di Awal auto-verifies initial payment dibayar=250000 in finance_invoices");
      assert.strictEqual(invRow.status, "PARTIAL");
      assert.strictEqual(Number(invRow.biaya_samsat), 443000, "Biaya Pokok Samsat must exclude BIAYA-LAIN (35.000)");
      assert.strictEqual(Number(invRow.biaya_jasa), 250000);
      assert.strictEqual(Number(invRow.biaya_antar_jemput), 50000);
      assert.strictEqual(Number(invRow.biaya_lainnya), 35000, "Biaya Lainnya from Buat Order must persist in finance_invoices");

      // Refresh repositories and inspect Data Penjualan live projection via financeStore.getContractData
      await orderRepository.refresh?.(true);
      await financeStore.initFromApi();

      const salesRows = financeStore.getContractData("perpanjangan-1-tahun");
      const projected = salesRows.find((r) => r.orderNo === createdOrder.orderNo || r["Nomor Order"] === createdOrder.orderNo);
      assert.ok(projected, "Order from Buat Order must automatically appear in Data Penjualan Perpanjangan 1 Tahun");
      assert.strictEqual(projected["No Invoice"], invRow.invoice_no);
      assert.strictEqual(projected["Status Kepemilikan"], "Perusahaan");
      assert.strictEqual(projected.provinsi, "Daerah Khusus Ibukota Jakarta");
      assert.strictEqual(projected["Biaya Pokok Samsat"], 443000);
      assert.strictEqual(projected["Biaya Jasa"], 250000);
      assert.strictEqual(projected["Biaya Antar Jemput"], 50000);
      assert.strictEqual(projected["Biaya Lainnya"], 35000);
      assert.strictEqual(projected["Total Tagihan Konsumen"], 778000);
      assert.strictEqual(projected["Metode Pembayaran Masuk"], pmMasuk1.nama_metode);
      assert.strictEqual(projected["Uang Masuk dari Konsumen"], 250000, "Auto-verified internal staff payment reflects 250.000 Uang Masuk in Data Penjualan");
      assert.strictEqual(projected["Status Pembayaran"], "Kurang Bayar");
      assert.match(String(projected["Tanggal Uang Masuk"] || ""), /^\d{2}\/\d{2}\/\d{4}$/);
      assert.strictEqual(projected["Status Pengerjaan"], "Dalam Proses");

      // Unverified payment isolation: public submission CANNOT self-verify initial payment
      const publicCreateRes = await fetch(`${baseUrl}/api/public/orders`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          customer: "Public Unverified Customer",
          nomorHP: "081200009999",
          layanan: "Perpanjangan 1 Tahun",
          jenisKendaraan: "Mobil",
          nopol: "B 9999 PUB",
          wilayahSamsatAsal: "Jakarta Timur",
          metodeLayanan: "Antar Jemput",
          payment: {
            tipePembayaran: "Bayar di Awal",
            dibayar: 250000,
            nominalDibayarAwal: 250000,
            isPaymentVerified: true,
          },
        }),
      });
      if (publicCreateRes.status === 201) {
        const pubData = ((await publicCreateRes.json()) as any).data;
        const pubInv = db.prepare("SELECT dibayar, status FROM finance_invoices WHERE order_no = ?").get(pubData.orderNo) as any;
        if (pubInv) {
          assert.strictEqual(Number(pubInv.dibayar), 0, "Public order must NEVER self-verify initial payment");
        }
      }

      const hydratedOrder = orderRepository.getByOrderNo(createdOrder.orderNo) as any;
      assert.strictEqual(hydratedOrder.payment?.paymentMethodId, pmMasuk1.id);
      assert.strictEqual(hydratedOrder.paymentMethodIdMasuk, pmMasuk1.id);
    });
  } finally {
    globalThis.fetch = originalFetch;
    process.env.AUTH_TOKEN = prevToken;
    globalThis.localStorage.removeItem("sun89_auth_token");
    permissionStore.clearSession();
    orderRepository.clearSessionData?.();
    financeStore.clearSessionData?.();
    await new Promise<void>((resolve) => server.close(() => resolve()));
  }
});
