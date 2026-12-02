/**
 * Comprehensive Verification Suite: Production Bug Remediation (Bug_Sun_Biro_Jasa)
 *
 * Verifies all 8 fixes:
 * 1a/1b/1c. Data Penjualan > Buat/Edit syncs Metode Pembayaran & Bank / Saluran & Nomor Rekening with Master Data.
 * 2a/2b.    Account labels renamed cleanly to "Nomor Rekening".
 * 2c.       Bank Uang Keluar persists across create, edit, SQLite storage, and projection into Data Penjualan table.
 * 2d.       Uploaded documents persist in Create AND Edit modes (`rekapDocuments` + `order_documents` linking).
 * 3.        Finance > Profit reflects Data Penjualan 1:1 immediately without requiring verified payment/COGS hold checks.
 * 4/5.      Rate-limiting threshold & heartbeat interval raised; Finance loads operational employee lookup (/employees/operational-lookup) with zero PII exposure while preserving strict RBAC on /employees.
 * 6.        Metode Pembayaran delete confirmation stays open on conflict and provides 1-click deactivation.
 */

import test from "node:test";
import assert from "node:assert/strict";
import http from "node:http";
import fs from "node:fs";
import path from "node:path";
import { createApp } from "../server/src/app";
import { generateToken } from "../server/src/utils/crypto";
import { db, initDatabase } from "../server/src/database/db";
import { projectOrderToContractRow } from "../src/app/data/penjualanContractData";

test("Bug Sun Biro Jasa Remediation — E2E Backend + Projection + UI Contract Verification", async (t) => {
  initDatabase({ runSchema: true });

  const app = createApp();
  const server = http.createServer(app);
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", () => resolve()));
  const address = server.address() as any;
  const baseUrl = `http://127.0.0.1:${address.port}`;

  const adminToken = generateToken({
    userId: "2",
    email: "admin@birojasa.com",
    nama: "Admin Operasional",
    role: "admin",
  });

  const financeToken = generateToken({
    userId: "3",
    email: "finance@birojasa.com",
    nama: "Finance Staff",
    role: "finance",
  });

  const messengerToken = generateToken({
    userId: "4",
    email: "budi.messenger@birojasa.com",
    nama: "Budi Messenger",
    role: "messenger" as any,
  });

  t.after(() => server.close());

  await t.test("1. Operational Employee Lookup (/api/employees/operational-lookup) allows Finance without exposing PII and preserves /api/employees RBAC", async () => {
    const existingEmp = db.prepare("SELECT id FROM employees WHERE id = ?").get("EMP-TEST-LOOKUP");
    if (!existingEmp) {
      db.prepare(`
        INSERT INTO employees (
          id, nik_ktp, nama_lengkap, no_hp, tgl_lahir, wilayah, alamat_domisili,
          jabatan, gaji_pokok, status_karyawan, created_at, updated_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, datetime('now'), datetime('now'))
      `).run(
        "EMP-TEST-LOOKUP",
        "3175000000009999",
        "Siti Finance Lookup",
        "081299990000",
        "1994-05-05",
        "Jakarta Timur",
        "Jl. Rahasia No. 99",
        "FINANCE",
        8500000,
        "Aktif"
      );
    }

    // Unauthenticated rejected (401)
    const unauthRes = await fetch(`${baseUrl}/api/employees/operational-lookup`);
    assert.strictEqual(unauthRes.status, 401);

    // Messenger rejected (403)
    const msgRes = await fetch(`${baseUrl}/api/employees/operational-lookup`, {
      headers: { Authorization: `Bearer ${messengerToken}` },
    });
    assert.strictEqual(msgRes.status, 403);

    // Full /api/employees STILL strictly blocks finance (403)
    const fullEmpForFinance = await fetch(`${baseUrl}/api/employees`, {
      headers: { Authorization: `Bearer ${financeToken}` },
    });
    assert.strictEqual(fullEmpForFinance.status, 403, "GET /api/employees must remain strictly locked against finance role");

    // Operational lookup succeeds for finance (200) with zero PII
    const lookupRes = await fetch(`${baseUrl}/api/employees/operational-lookup`, {
      headers: { Authorization: `Bearer ${financeToken}` },
    });
    assert.strictEqual(lookupRes.status, 200);
    const lookupJson = (await lookupRes.json()) as any;
    assert.strictEqual(lookupJson.success, true);
    assert.ok(Array.isArray(lookupJson.data) && lookupJson.data.length > 0);

    const matched = lookupJson.data.find((e: any) => e.id === "EMP-TEST-LOOKUP");
    assert.ok(matched, "Active employee must be present in operational-lookup");
    assert.strictEqual(matched.nama_lengkap, "Siti Finance Lookup");
    assert.strictEqual(matched.jabatan, "FINANCE");
    assert.strictEqual(matched.status_karyawan, "Aktif");
    assert.strictEqual(matched.nik_ktp, undefined, "PII nik_ktp must NOT be exposed");
    assert.strictEqual(matched.gaji_pokok, undefined, "PII gaji_pokok must NOT be exposed");
    assert.strictEqual(matched.alamat_domisili, undefined, "PII alamat_domisili must NOT be exposed");
    assert.strictEqual(matched.no_hp, undefined, "PII no_hp must NOT be exposed");
  });

  await t.test("2. Data Penjualan Order Create + Update preserves rekapDocuments, links order_documents, & persists Bank Uang Keluar + Metode Pembayaran", async () => {
    // Ensure Transfer Bank BRI & BCA exist as Aktif in isolated sandbox payment_methods
    for (const [pmId, bank, norek] of [
      ["pm-test-bri", "BRI", "0987654321"],
      ["pm-test-bca", "BCA", "1234567890"],
    ]) {
      const existingPm = db.prepare("SELECT id FROM payment_methods WHERE UPPER(bank) = UPPER(?) AND status = 'Aktif'").get(bank);
      if (!existingPm) {
        db.prepare(`
          INSERT OR REPLACE INTO payment_methods (id, nama_metode, bank, nama_rekening, nomor_rekening, status)
          VALUES (?, 'Transfer Bank', ?, 'PT SUN89 TEST', ?, 'Aktif')
        `).run(pmId, bank, norek);
      }
    }

    // 2A. Upload minimal valid PDF (>= 64 bytes for strict binary validator) during Create mode (no orderNo yet)
    const minimalPdf = Buffer.from(
      "%PDF-1.4\n%AdminSUN89Test\n1 0 obj\n<< /Type /Catalog /Pages 2 0 R >>\nendobj\ntrailer\n<< /Root 1 0 R >>\n%%EOF\n",
      "utf8"
    );
    const form = new FormData();
    form.append("file", new Blob([minimalPdf], { type: "application/pdf" }), "stnk-uji.pdf");
    form.append("documentType", "OTHER");
    form.append("metadata", JSON.stringify({ phase: "BEFORE", originalName: "stnk-uji.pdf", arahDokumen: "MASUK" }));

    const uploadRes = await fetch(`${baseUrl}/api/documents/upload`, {
      method: "POST",
      headers: { Authorization: `Bearer ${adminToken}` },
      body: form,
    });
    assert.strictEqual(uploadRes.status, 201, "Upload without orderNo during Create mode must succeed");
    const uploadJson = (await uploadRes.json()) as any;
    const uploadedDocId = uploadJson.data?.id;
    assert.ok(uploadedDocId && String(uploadedDocId).startsWith("DOC-"), "Server must issue canonical DOC- ID");

    // 2B. Create Order from Data Penjualan payload
    const createRes = await fetch(`${baseUrl}/api/orders`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${adminToken}`,
      },
      body: JSON.stringify({
        customer: "PT Karya Sentosa",
        namaPemilik: "PT Karya Sentosa",
        nomorHP: "081234567890",
        layanan: "Perpanjangan 1 Tahun",
        nopol: "B 7788 XYZ",
        wilayahSamsatAsal: "Samsat Jakarta Timur",
        totalEstimasi: 1250000,
        biayaJasa: 1150000,
        biayaAntarJemput: 0,
        biayaLainnya: 0,
        metodePembayaranMasuk: "Transfer Bank",
        bankUangMasuk: "BRI",
        noRekeningMasuk: "0987654321",
        noRekeningPengirim: "0987654321",
        metodePembayaranKeluar: "Transfer Bank",
        bankUangKeluar: "BCA",
        noRekeningPenerima: "1234567890",
        payment: {
          tipePembayaran: "Bayar di Awal",
          metodePembayaran: "Transfer Bank",
          namaBank: "BRI",
          noRekening: "0987654321",
          totalBiaya: 1250000,
          dibayar: 1250000,
          statusPembayaran: "Lunas",
        },
        rekapDocuments: [
          {
            id: uploadedDocId,
            documentId: uploadedDocId,
            phase: "BEFORE",
            documentType: "OTHER",
            label: "stnk-uji.pdf",
            fileType: "PDF",
            fileUrl: `/api/documents/${uploadedDocId}/preview`,
          },
        ],
      }),
    });
    assert.strictEqual(createRes.status, 201, "Order creation must succeed");
    const createdOrder = ((await createRes.json()) as any).data;
    assert.ok(createdOrder.orderNo);

    assert.strictEqual(createdOrder.bankUangKeluar, "BCA");
    assert.strictEqual(createdOrder.metodePembayaranKeluar, "Transfer Bank");
    assert.strictEqual(createdOrder.bankUangMasuk, "BRI");
    assert.strictEqual(createdOrder.metodePembayaranMasuk, "Transfer Bank");
    assert.strictEqual(createdOrder.noRekeningPengirim, "0987654321");
    assert.strictEqual(createdOrder.noRekeningPenerima, "1234567890");
    assert.ok(Array.isArray(createdOrder.rekapDocuments) && createdOrder.rekapDocuments.length === 1);
    assert.strictEqual(createdOrder.rekapDocuments[0].id, uploadedDocId);

    // 2C. Verify server linked document in order_documents
    const orderDocsRes = await fetch(`${baseUrl}/api/documents/order/${encodeURIComponent(createdOrder.orderNo)}`, {
      headers: { Authorization: `Bearer ${adminToken}` },
    });
    assert.strictEqual(orderDocsRes.status, 200);
    const orderDocsJson = (await orderDocsRes.json()) as any;
    assert.ok(
      Array.isArray(orderDocsJson.data) && orderDocsJson.data.some((d: any) => d.id === uploadedDocId),
      "Uploaded document must be linked to newly created orderNo in SQLite order_documents"
    );

    // 2D. Verify projection into Data Penjualan table preserves all channel & doc fields
    const projectedRow = projectOrderToContractRow(createdOrder, undefined);
    assert.strictEqual(projectedRow["Bank Uang Keluar"], "BCA");
    assert.strictEqual(projectedRow["Metode Pembayaran Keluar"], "Transfer Bank");
    assert.strictEqual(projectedRow["Metode Pembayaran Masuk"], "Transfer Bank");
    assert.strictEqual(projectedRow["Bank Uang Masuk"], "BRI");
    assert.strictEqual(projectedRow["Nomor Rekening Pengirim"], "0987654321");
    assert.strictEqual(projectedRow["Nomor Rekening Penerima"], "1234567890");
    assert.ok(projectedRow.attachedDocsCount >= 1);
    assert.ok(Array.isArray(projectedRow.dokumenAwal) && projectedRow.dokumenAwal.length === 1);

    // 2E. Update Order with new Bank Uang Keluar via PUT and verify persistence
    const updateRes = await fetch(`${baseUrl}/api/orders/${encodeURIComponent(createdOrder.orderNo)}`, {
      method: "PUT",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${adminToken}`,
      },
      body: JSON.stringify({
        bankUangKeluar: "Mandiri",
        metodePembayaranKeluar: "Transfer Bank",
        noRekeningPenerima: "9988776655",
      }),
    });
    assert.strictEqual(updateRes.status, 200);
    const updatedOrder = ((await updateRes.json()) as any).data;
    assert.strictEqual(updatedOrder.bankUangKeluar, "Mandiri");
    assert.strictEqual(updatedOrder.noRekeningPenerima, "9988776655");
    assert.strictEqual(projectOrderToContractRow(updatedOrder, undefined)["Bank Uang Keluar"], "Mandiri");
  });

  await t.test("3. UI & Config Static Contracts: Master Payment Sync, Labels, 1:1 Profit, Delete Guard, and Rate-Limit Relief", () => {
    const financeAddSrc = fs.readFileSync(path.resolve("src/app/components/FinanceAddPage.tsx"), "utf8");
    assert.ok(financeAddSrc.includes("metodeMasukOptions"), "FinanceAddPage must derive Metode Masuk options dynamically");
    assert.ok(financeAddSrc.includes("metodeKeluarOptions"), "FinanceAddPage must derive Metode Keluar options dynamically");
    assert.ok(!financeAddSrc.includes("Nomor Rekening Pengirim / Konsumen"), "Must rename inbound label to 'Nomor Rekening'");
    assert.ok(!financeAddSrc.includes("Nomor Rekening Penerima / Loket"), "Must rename outbound label to 'Nomor Rekening'");
    assert.ok(financeAddSrc.includes("shouldUploadToBackend"), "Must upload documents during both Create and Edit modes");
    assert.ok(financeAddSrc.includes("getDocumentsByOrder"), "Must hydrate server documents on Edit mode");

    const profitViewSrc = fs.readFileSync(path.resolve("src/app/components/finance/ProfitReconciliationView.tsx"), "utf8");
    assert.ok(profitViewSrc.includes("seenKeys") && profitViewSrc.includes("isCancelledRow"));
    assert.ok(profitViewSrc.includes("dropdownPaymentOptions.map"));
    assert.ok(
      !profitViewSrc.includes("if (uangMasukVal <= 0 || matchedProfit?.verifiedPaymentCount === 0)"),
      "Profit view must NOT filter out unverified Data Penjualan rows"
    );
    assert.ok(
      !profitViewSrc.includes("if (!payInfo.hasVerifiedPayment) return;"),
      "Profit view must NOT require payment verification to include Data Penjualan rows"
    );

    const pmMasterSrc = fs.readFileSync(path.resolve("src/app/components/MetodePembayaranMaster.tsx"), "utf8");
    assert.ok(pmMasterSrc.includes("handleDeactivateFromDelete"), "Delete confirmation must offer quick deactivation action");
    assert.ok(pmMasterSrc.includes("deleteError"), "Delete confirmation must render inline API error inside modal");
    assert.ok(!pmMasterSrc.includes("<AlertDialogAction"), "Delete button must not auto-close AlertDialog before async delete settles");

    const liveSyncSrc = fs.readFileSync(path.resolve("src/app/utils/useLiveSync.tsx"), "utf8");
    assert.ok(liveSyncSrc.includes("HEARTBEAT_INTERVAL_MS = 45000"), "Heartbeat polling interval must be raised to 45000ms");

    const envCfgSrc = fs.readFileSync(path.resolve("server/src/config/env.ts"), "utf8");
    assert.ok(envCfgSrc.includes('"3000"'), "Production RATE_LIMIT_API_MAX default must be raised to 3000");
  });
});
