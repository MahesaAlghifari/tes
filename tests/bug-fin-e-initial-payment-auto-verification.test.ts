import "./setup-test-portal-shim";
import test from "node:test";
import assert from "node:assert/strict";
import http from "node:http";
import React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { MemoryRouter } from "react-router";
import { createApp } from "../server/src/app";
import { getDb } from "../server/src/database/db";
import { reconcileHistoricalInitialPaymentSplitBrain } from "../server/src/database/schema";
import { orderService } from "../server/src/services/orderService";
import { financeService } from "../server/src/services/financeService";
import { dbOrderRepository } from "../server/src/repositories/dbOrderRepository";
import { dbFinanceRepository } from "../server/src/repositories/dbFinanceRepository";
import { dbDocumentRepository } from "../server/src/repositories/dbDocumentRepository";
import { dbPaymentMethodRepository } from "../server/src/repositories/dbPaymentMethodRepository";
import { dbPermissionRepository } from "../server/src/repositories/dbPermissionRepository";
import { generateToken, hashPassword } from "../server/src/utils/crypto";
import { financeStore } from "../src/app/data/financeStore";
import { orderRepository } from "../src/data/repositories/orderRepository";
import {
  buildTableColumnsFromContract,
  projectOrderToContractRow,
  resolveOrderSalesCategory,
} from "../src/app/data/penjualanContractData";
import { FinanceDetailPage } from "../src/app/components/FinanceDetailPage";
import { calculateCanonicalInvoiceTotals } from "../server/src/services/canonicalInvoiceCalculator";
import { extractActivePendingPaymentRecords } from "../src/domain/finance/paymentMethodCanonical";

const VALID_JPEG_BUFFER = Buffer.from([
  0xff, 0xd8, 0xff, 0xe0, 0x00, 0x10, 0x4a, 0x46, 0x49, 0x46, 0x00, 0x01, 0x01, 0x01, 0x00, 0x48,
  0x00, 0x48, 0x00, 0x00, 0xff, 0xdb, 0x00, 0x43, 0x00, 0x08, 0x06, 0x06, 0x07, 0x06, 0x05, 0x08,
  0x07, 0x07, 0x07, 0x09, 0x09, 0x08, 0x0a, 0x0c, 0x14, 0x0d, 0x0c, 0x0b, 0x0b, 0x0c, 0x19, 0x12,
  0x13, 0x0f, 0x14, 0x1d, 0x1a, 0x1f, 0x1e, 0x1d, 0x1a, 0x1c, 0x1c, 0x20, 0x24, 0x2e, 0x27, 0x20,
  0xff, 0xc0, 0x00, 0x0b, 0x08, 0x00, 0x01, 0x00, 0x01, 0x01, 0x01, 0x11, 0x00, 0xff, 0xc4, 0x00,
  0x1f, 0x00, 0x00, 0x01, 0x05, 0x01, 0x01, 0x01, 0x01, 0x01, 0x01, 0x00, 0x00, 0x00, 0x00, 0x00,
  0x00, 0x00, 0x00, 0x01, 0x02, 0x03, 0x04, 0x05, 0x06, 0x07, 0x08, 0x09, 0x0a, 0x0b, 0xff, 0xda,
  0x00, 0x08, 0x01, 0x01, 0x00, 0x00, 0x3f, 0x00, 0x37, 0xff, 0xd9,
]);

function buildMultipart(
  fields: Array<{ name: string; value: string }>,
  files: Array<{ name: string; filename: string; mime: string; content: Buffer }>
) {
  const boundary = "----Sun89FinEBoundary" + Date.now() + Math.random().toString(36).slice(2);
  const parts: Buffer[] = [];
  for (const f of fields) {
    parts.push(
      Buffer.from(`--${boundary}\r\nContent-Disposition: form-data; name="${f.name}"\r\n\r\n${f.value}\r\n`)
    );
  }
  for (const file of files) {
    parts.push(
      Buffer.from(
        `--${boundary}\r\nContent-Disposition: form-data; name="${file.name}"; filename="${file.filename}"\r\nContent-Type: ${file.mime}\r\n\r\n`
      )
    );
    parts.push(file.content);
    parts.push(Buffer.from("\r\n"));
  }
  parts.push(Buffer.from(`--${boundary}--\r\n`));
  return {
    contentType: `multipart/form-data; boundary=${boundary}`,
    body: Buffer.concat(parts),
  };
}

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

function renderPenjualanColumnsHtml(row: any): string {
  const cols = buildTableColumnsFromContract([
    "Uang Masuk dari Konsumen",
    "Metode Pembayaran Masuk",
    "Status Pembayaran",
  ]);
  const elements = cols.map((col, idx) =>
    React.createElement(
      "div",
      { key: col.key || idx, "data-col": col.key },
      col.render ? col.render(row[col.key], row) : String(row[col.key] ?? "")
    )
  );
  return renderToStaticMarkup(React.createElement("div", null, ...elements));
}

function setFrontendSessionRole(role: string, nama = "Finance Reviewer") {
  (globalThis as any).localStorage.setItem(
    "auth_user",
    JSON.stringify({ userId: `usr-ui-${role}`, nama, role })
  );
  (globalThis as any).localStorage.setItem("auth_token", process.env.AUTH_TOKEN || "test-jwt");
}

test("FIN-E: Initial Payment Auto-Verification, Projection, Customer Web Validation & Split-Brain Reconciliation", async (t) => {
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

  const adminUser = ensureUser("fine-admin@sun89.id", "Admin Buat Order FIN-E", "admin", "Admin");
  const financeUser = ensureUser("fine-finance@sun89.id", "Finance Staff FIN-E", "finance", "Finance");
  const messengerUser = ensureUser("fine-msg@sun89.id", "Messenger FIN-E", "messenger", "Messenger");

  const adminToken = generateToken(adminUser);
  const financeToken = generateToken(financeUser);
  const messengerToken = generateToken(messengerUser);

  const activeMethods = dbPaymentMethodRepository.getActive(db);
  const cashMethod =
    activeMethods.find(
      (m) =>
        String(m.nama_metode || "").toLowerCase().includes("tunai") ||
        String(m.nama_metode || "").toLowerCase().includes("cash")
    ) || activeMethods[0];
  const bankMethod =
    activeMethods.find((m) => String(m.nama_metode || "").toLowerCase().includes("transfer")) ||
    activeMethods[activeMethods.length - 1];
  assert.ok(cashMethod && bankMethod, "Active Master Data payment methods must exist in DB");

  const svc = db.prepare("SELECT id, nama_layanan FROM services WHERE status_aktif = 1 LIMIT 1").get() as any;
  const serviceId = svc?.id || "svc-perp-1th";
  const layananName = svc?.nama_layanan || "Perpanjangan 1 Tahun";

  try {
    // ───────────────────────────────────────────────────────────────
    // 1. BUAT ORDER (POST /api/orders)
    // ───────────────────────────────────────────────────────────────
    await t.test("1. Buat Order auto-verifies full & partial initial payment, leaves Rp 0 unverified, rejects messenger, and honors idempotency", async () => {
      const idemKey = `fine-bo-${Date.now()}`;
      const fullPayload = {
        customer: "FIN-E Full BO",
        namaPemilik: "Pemilik Full BO",
        nomorHP: "081200000101",
        layanan: layananName,
        serviceId,
        nopol: "B 1001 FNE",
        wilayahSamsatAsal: "Jakarta Timur",
        biayaSamsat: 500000,
        biayaJasa: 150000,
        totalEstimasi: 650000,
        payment: {
          tipePembayaran: "Bayar di Awal",
          paymentMethodId: cashMethod.id,
          metodePembayaran: cashMethod.nama_metode,
          totalBiaya: 650000,
          nominalDibayarAwal: 650000,
          isPaymentVerified: false,
        },
      };

      const resFull = await fetch(`${baseUrl}/api/orders`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${adminToken}`,
          "X-Idempotency-Key": idemKey,
        },
        body: JSON.stringify(fullPayload),
      });
      assert.strictEqual(resFull.status, 201);
      const bodyFull = (await resFull.json()) as any;
      const orderNoFull = bodyFull.data.orderNo;

      const invFull = dbFinanceRepository.getInvoiceByOrderNo(orderNoFull)!;
      const paysFull = dbFinanceRepository.getPaymentsByOrderNo(orderNoFull);
      const orderFull = dbOrderRepository.getByOrderNo(orderNoFull)!;
      const kasFull = db
        .prepare("SELECT * FROM kas_kantor WHERE order_no = ? AND debit > 0")
        .all(orderNoFull) as any[];

      assert.strictEqual(invFull.dibayar, 650000);
      assert.strictEqual((invFull as any).pendingPaid, 0);
      assert.strictEqual(invFull.status, "PAID");
      assert.strictEqual(paysFull.length, 1);
      assert.strictEqual(paysFull[0].status_verifikasi, "TERVERIFIKASI");
      assert.strictEqual(kasFull.length, 1);
      assert.strictEqual(Number(kasFull[0].debit), 650000);
      assert.strictEqual(orderFull.payment?.isPaymentVerified, true);
      assert.strictEqual(orderFull.payment?.paymentRecords?.[0]?.statusVerifikasi, "TERVERIFIKASI");

      const rowFull = projectOrderToContractRow(orderFull, invFull, false);
      const htmlFull = renderPenjualanColumnsHtml(rowFull);
      assert.ok(!htmlFull.includes("Pending:"), "Full BO should not display Pending:");
      assert.ok(!htmlFull.includes("Menunggu verifikasi"), "Full BO should not display Menunggu verifikasi");
      assert.ok(!htmlFull.includes("+ Pending:"), "Full BO should not display + Pending:");

      // Replay with same X-Idempotency-Key -> zero duplicate payments or kas_kantor
      const resReplay = await fetch(`${baseUrl}/api/orders`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${adminToken}`,
          "X-Idempotency-Key": idemKey,
        },
        body: JSON.stringify(fullPayload),
      });
      assert.strictEqual(resReplay.status, 200);
      assert.strictEqual(dbFinanceRepository.getPaymentsByOrderNo(orderNoFull).length, 1);
      assert.strictEqual(
        (db.prepare("SELECT * FROM kas_kantor WHERE order_no = ?").all(orderNoFull) as any[]).length,
        1
      );

      // Partial DP via Buat Order
      const resPartial = await fetch(`${baseUrl}/api/orders`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${adminToken}`,
        },
        body: JSON.stringify({
          customer: "FIN-E Partial BO",
          namaPemilik: "Pemilik Partial BO",
          nomorHP: "081200000102",
          layanan: layananName,
          serviceId,
          nopol: "B 1002 FNE",
          wilayahSamsatAsal: "Jakarta Timur",
          biayaSamsat: 1000000,
          biayaJasa: 500000,
          totalEstimasi: 1500000,
          payment: {
            tipePembayaran: "Bayar di Awal",
            paymentMethodId: bankMethod.id,
            metodePembayaran: bankMethod.nama_metode,
            totalBiaya: 1500000,
            nominalDibayarAwal: 500000,
          },
        }),
      });
      assert.strictEqual(resPartial.status, 201);
      const orderNoPartial = ((await resPartial.json()) as any).data.orderNo;
      const invPartial = dbFinanceRepository.getInvoiceByOrderNo(orderNoPartial)!;
      const paysPartial = dbFinanceRepository.getPaymentsByOrderNo(orderNoPartial);
      const orderPartial = dbOrderRepository.getByOrderNo(orderNoPartial)!;
      assert.strictEqual(invPartial.dibayar, 500000);
      assert.strictEqual((invPartial as any).pendingPaid, 0);
      assert.strictEqual(invPartial.sisa, 1000000);
      assert.strictEqual(invPartial.status, "PARTIAL");
      assert.strictEqual(paysPartial.length, 1);
      assert.strictEqual(paysPartial[0].status_verifikasi, "TERVERIFIKASI");

      const rowPartial = projectOrderToContractRow(orderPartial, invPartial, false);
      const htmlPartial = renderPenjualanColumnsHtml(rowPartial);
      assert.ok(!htmlPartial.includes("Pending:"));
      assert.ok(!htmlPartial.includes("Menunggu verifikasi"));
      assert.ok(!htmlPartial.includes("+ Pending:"));
      assert.ok(!htmlPartial.includes("Menunggu Verifikasi"));

      // Zero initial payment via Buat Order (Bayar Setelah Beres)
      const resZero = await fetch(`${baseUrl}/api/orders`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${adminToken}`,
        },
        body: JSON.stringify({
          customer: "FIN-E Zero BO",
          namaPemilik: "Pemilik Zero BO",
          nomorHP: "081200000103",
          layanan: layananName,
          serviceId,
          nopol: "B 1003 FNE",
          wilayahSamsatAsal: "Jakarta Timur",
          biayaSamsat: 400000,
          biayaJasa: 100000,
          totalEstimasi: 500000,
          payment: {
            tipePembayaran: "Bayar di Akhir",
            totalBiaya: 500000,
            nominalDibayarAwal: 0,
          },
        }),
      });
      assert.strictEqual(resZero.status, 201);
      const orderNoZero = ((await resZero.json()) as any).data.orderNo;
      const invZero = dbFinanceRepository.getInvoiceByOrderNo(orderNoZero)!;
      assert.strictEqual(invZero.dibayar, 0);
      assert.strictEqual((invZero as any).pendingPaid, 0);
      assert.strictEqual(dbFinanceRepository.getPaymentsByOrderNo(orderNoZero).length, 0);
      assert.strictEqual(
        (db.prepare("SELECT * FROM kas_kantor WHERE order_no = ?").all(orderNoZero) as any[]).length,
        0
      );

      // Unauthorized messenger blocked 403
      const beforeOrdersCount = (db.prepare("SELECT COUNT(*) as c FROM orders").get() as any).c;
      const resMsg = await fetch(`${baseUrl}/api/orders`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${messengerToken}`,
        },
        body: JSON.stringify(fullPayload),
      });
      assert.strictEqual(resMsg.status, 403);
      assert.strictEqual((db.prepare("SELECT COUNT(*) as c FROM orders").get() as any).c, beforeOrdersCount);
    });

    // ───────────────────────────────────────────────────────────────
    // 2. DATA PENJUALAN (POST /api/finance/penjualan + addContractData)
    // ───────────────────────────────────────────────────────────────
    await t.test("2. Data Penjualan auto-verifies full, partial, and overpaid initial payments, and addContractData sync parity matches", async () => {
      const createSales = async (label: string, plat: string, totalEstimasi: number, uangMasuk: number) => {
        const res = await fetch(`${baseUrl}/api/finance/penjualan`, {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            Authorization: `Bearer ${financeToken}`,
          },
          body: JSON.stringify({
            customer: label,
            namaPemilik: `Pemilik ${label}`,
            nomorHP: "081200000201",
            layanan: layananName,
            serviceId,
            nopol: plat,
            biayaSamsat: Math.max(0, totalEstimasi - 200000),
            biayaJasa: 200000,
            totalEstimasi,
            uangMasuk,
            uangKeluar: Math.max(0, totalEstimasi - 200000),
            paymentMethodIdMasuk: uangMasuk > 0 ? bankMethod.id : undefined,
            metodePembayaranMasuk: uangMasuk > 0 ? bankMethod.nama_metode : "",
            skemaPembayaran: uangMasuk > 0 ? "Bayar di Awal" : "Bayar Nanti",
          }),
        });
        assert.strictEqual(res.status, 201, `Expected 201 for ${label}`);
        return ((await res.json()) as any).data.orderNo as string;
      };

      const noFull = await createSales("FIN-E Sales Full", "B 2001 FNE", 1000000, 1000000);
      const noPartial = await createSales("FIN-E Sales Partial", "B 2002 FNE", 1200000, 400000);
      const noOver = await createSales("FIN-E Sales Over", "B 2003 FNE", 800000, 950000);
      const noZero = await createSales("FIN-E Sales Zero", "B 2004 FNE", 900000, 0);

      for (const [ordNo, expectedPaid, expectedStatus] of [
        [noFull, 1000000, "PAID"],
        [noPartial, 400000, "PARTIAL"],
        [noOver, 950000, "OVERPAID"],
      ] as Array<[string, number, string]>) {
        const inv = dbFinanceRepository.getInvoiceByOrderNo(ordNo)!;
        const pays = dbFinanceRepository.getPaymentsByOrderNo(ordNo);
        const kas = db.prepare("SELECT * FROM kas_kantor WHERE order_no = ? AND debit > 0").all(ordNo) as any[];
        assert.strictEqual(inv.dibayar, expectedPaid);
        assert.strictEqual((inv as any).pendingPaid, 0);
        assert.strictEqual(inv.status, expectedStatus);
        assert.strictEqual(pays.length, 1);
        assert.strictEqual(pays[0].status_verifikasi, "TERVERIFIKASI");
        assert.strictEqual(kas.length, 1);
        assert.strictEqual(Number(kas[0].debit), expectedPaid);

        const row = projectOrderToContractRow(dbOrderRepository.getByOrderNo(ordNo)!, inv, false);
        const html = renderPenjualanColumnsHtml(row);
        assert.ok(!html.includes("Pending:"));
        assert.ok(!html.includes("Menunggu verifikasi"));
        assert.ok(!html.includes("+ Pending:"));
        assert.ok(!html.includes("Menunggu Verifikasi"));
      }

      const invZero = dbFinanceRepository.getInvoiceByOrderNo(noZero)!;
      assert.strictEqual(invZero.dibayar, 0);
      assert.strictEqual((invZero as any).pendingPaid, 0);
      assert.strictEqual(dbFinanceRepository.getPaymentsByOrderNo(noZero).length, 0);

      // Sync fallback financeStore.addContractData parity
      const addedPaidOk = financeStore.addContractData("perpanjangan-1-tahun", [
        {
          "Nama Customer": "FIN-E Sync Contract Paid",
          "Nomor HP": "081200000299",
          "Plat No": "B 2099 FNE",
          "Alamat": "Jl. Test Sync 1, Jakarta",
          "Jenis Pengurusan": layananName,
          "Tanggal Order": "2026-11-22",
          "Tanggal Uang Masuk": "2026-11-22",
          "Harga Jual": 750000,
          "Uang Masuk dari Konsumen": 300000,
          "Metode Pembayaran Masuk": bankMethod.nama_metode,
          "Status Pengerjaan": "Dalam Proses",
          "Status Pembayaran": "Bayar di Awal",
          paymentMethodId: bankMethod.id,
        },
      ]);
      assert.strictEqual(addedPaidOk, true);
      const syncedPaidOrder = orderRepository.getAllFlat(true).find((o) => o.nopol === "B 2099 FNE")!;
      assert.ok(syncedPaidOrder, "Synced paid order must exist in orderRepository");
      assert.strictEqual(syncedPaidOrder.payment.tipePembayaran, "Bayar di Awal");
      assert.strictEqual(syncedPaidOrder.payment.dibayar, 300000);
      assert.strictEqual(syncedPaidOrder.payment.isPaymentVerified, true);
      assert.ok(
        !syncedPaidOrder.payment.paymentRecords?.some(
          (pr) => String(pr.statusVerifikasi || "").toUpperCase() !== "TERVERIFIKASI"
        ),
        "Synced paid order must not contain unverified paymentRecords"
      );

      const addedUnpaidOk = financeStore.addContractData("perpanjangan-1-tahun", [
        {
          "Nama Customer": "FIN-E Sync Contract Unpaid",
          "Nomor HP": "081200000298",
          "Plat No": "B 2098 FNE",
          "Alamat": "Jl. Test Sync 2, Jakarta",
          "Jenis Pengurusan": layananName,
          "Tanggal Order": "2026-11-22",
          "Harga Jual": 750000,
          "Uang Masuk dari Konsumen": 0,
        },
      ]);
      assert.strictEqual(addedUnpaidOk, true);
      const syncedUnpaidOrder = orderRepository.getAllFlat(true).find((o) => o.nopol === "B 2098 FNE")!;
      assert.ok(syncedUnpaidOrder, "Synced unpaid order must exist in orderRepository");
      assert.strictEqual(syncedUnpaidOrder.payment.isPaymentVerified, false);
      assert.ok(!syncedUnpaidOrder.payment.paymentRecords?.length);
    });

    // ───────────────────────────────────────────────────────────────
    // 3. CUSTOMER WEB (POST /api/v1/public/orders)
    // ───────────────────────────────────────────────────────────────
    await t.test("3. Customer Web treats proof upload as optional, NEVER auto-verifies initial payment on submission or proof upload, requires Finance verification once, and handles duplicate requests idempotently", async () => {
      const addressJson = JSON.stringify({
        kota: "Jakarta Timur",
        kecamatan: "Matraman",
        kelurahan: "Pisangan Baru",
        detail: "Jl. Customer Web FIN-E No. 1",
        rtRw: "001/002",
        nomor: "1",
        landmark: "Dekat Masjid",
      });

      // Case 1: Customer creates order WITH optional proof + nominal + active payment method -> SUCCEEDS (201),
      // document saved & linked to order, YET status remains UNVERIFIED (dibayar=0, kas_kantor=0, profit=0, Belum Lunas).
      const idemKeyWithProof = `WEB-FNE-OPTPROOF-${Date.now()}`;
      const buildPaidWithOptionalProof = () =>
        buildMultipart(
          [
            { name: "customer", value: "FIN-E Customer Web Optional Proof" },
            { name: "namaPemilik", value: "Pemilik Web Proof" },
            { name: "nomorHP", value: "081200000301" },
            { name: "serviceId", value: serviceId },
            { name: "layanan", value: layananName },
            { name: "nopol", value: "B 3001 FNE" },
            { name: "jenisKendaraan", value: "Mobil" },
            { name: "wilayahSamsatAsal", value: "Jakarta Timur" },
            { name: "samsatAsalId", value: "samsat-jakarta-timur" },
            { name: "metodeLayanan", value: "Antar Jemput" },
            { name: "alamatPenjemputan", value: addressJson },
            { name: "tipePembayaran", value: "Bayar di Awal" },
            { name: "paymentMethodId", value: bankMethod.id },
            { name: "metodePembayaran", value: bankMethod.nama_metode },
            { name: "nominalDibayarAwal", value: "250000" },
            { name: "documentSlots", value: JSON.stringify([{ key: "bukti_pembayaran", label: "Bukti Pembayaran" }]) },
            { name: "clientRequestId", value: idemKeyWithProof },
          ],
          [
            {
              name: "files",
              filename: "bukti_transfer_web.jpg",
              mime: "image/jpeg",
              content: VALID_JPEG_BUFFER,
            },
          ]
        );
      const validMp = buildPaidWithOptionalProof();
      const resValid = await fetch(`${baseUrl}/api/v1/public/orders`, {
        method: "POST",
        headers: { "Content-Type": validMp.contentType },
        body: validMp.body,
      });
      const jsonValid = (await resValid.json()) as any;
      assert.strictEqual(resValid.status, 201, `Expected 201 from public orders, got ${resValid.status}: ${JSON.stringify(jsonValid)}`);
      assert.strictEqual(jsonValid.data.isPaymentVerified, false, "Optional proof upload must NOT auto-verify payment");
      assert.strictEqual(jsonValid.data.dibayar, 0, "Verified paid amount must stay Rp 0 before Finance confirmation");
      assert.strictEqual(jsonValid.data.paymentStatus, "Belum Lunas", "Unconfirmed public order must NOT display Lunas");
      assert.strictEqual(jsonValid.data.documentsAttached, 1, "Optional proof must be attached and linked to order");

      const webOrdNo = jsonValid.data.orderNo as string;
      const webInv = dbFinanceRepository.getInvoiceByOrderNo(webOrdNo)!;
      const webPays = dbFinanceRepository.getPaymentsByOrderNo(webOrdNo);
      const webOrd = dbOrderRepository.getByOrderNo(webOrdNo)!;
      const webKasBefore = db
        .prepare("SELECT * FROM kas_kantor WHERE order_no = ? AND debit > 0")
        .all(webOrdNo) as any[];
      const linkedProofDocs = db
        .prepare("SELECT id, order_no, document_type FROM documents WHERE order_no = ? AND is_active = 1")
        .all(webOrdNo) as any[];

      assert.strictEqual(linkedProofDocs.length, 1);
      assert.strictEqual(linkedProofDocs[0].document_type, "BUKTI_PEMBAYARAN");
      assert.strictEqual(webInv.dibayar, 0);
      assert.strictEqual(webInv.status, "UNPAID");
      assert.strictEqual(webInv.profit, 0);
      assert.strictEqual((webInv as any).pendingPaid, 250000);
      assert.strictEqual(webPays.length, 1);
      assert.strictEqual(webPays[0].status_verifikasi, "MENUNGGU_VERIFIKASI");
      assert.strictEqual(webPays[0].kas_kantor_id, null);
      assert.strictEqual(webKasBefore.length, 0, "kas_kantor must NOT receive Debit before Finance confirmation");
      assert.strictEqual(webOrd.payment?.isPaymentVerified, false);
      assert.strictEqual(webOrd.payment?.dibayar, 0);
      assert.strictEqual(webOrd.payment?.statusPembayaran, "Belum Lunas");

      // Public tracking also must NOT expose unverified payment as Lunas or paid > 0
      const trackRes = await fetch(
        `${baseUrl}/api/v1/public/orders/${encodeURIComponent(webOrdNo)}/tracking?nopol=${encodeURIComponent("B 3001 FNE")}`
      );
      assert.strictEqual(trackRes.status, 200);
      const trackBody = ((await trackRes.json()) as any).data;
      assert.strictEqual(trackBody.dibayar, 0);
      assert.strictEqual(trackBody.paymentStatus, "Belum Lunas");

      // Case 2: Duplicate resend with exact same idempotency key does NOT create duplicate order, invoice_payments, kas_kantor, or orphan docs
      const docsCountBeforeRetry = (db.prepare("SELECT COUNT(*) as c FROM documents WHERE is_active = 1").get() as any).c;
      const retryMp = buildPaidWithOptionalProof();
      const resRetry = await fetch(`${baseUrl}/api/v1/public/orders`, {
        method: "POST",
        headers: { "Content-Type": retryMp.contentType },
        body: retryMp.body,
      });
      assert.strictEqual(resRetry.status, 201);
      const retryJson = (await resRetry.json()) as any;
      assert.strictEqual(retryJson.data.orderNo, webOrdNo);
      assert.strictEqual(dbFinanceRepository.getPaymentsByOrderNo(webOrdNo).length, 1);
      assert.strictEqual((db.prepare("SELECT COUNT(*) as c FROM kas_kantor WHERE order_no = ?").get(webOrdNo) as any).c, 0);
      assert.strictEqual((db.prepare("SELECT COUNT(*) as c FROM documents WHERE is_active = 1").get() as any).c, docsCountBeforeRetry);

      // Case 3: Finance confirms Customer Web payment -> NOW becomes TERVERIFIKASI and inserts kas_kantor Debit ONCE
      const verifRes = await fetch(`${baseUrl}/api/orders/${encodeURIComponent(webOrdNo)}/verify-payment`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${financeToken}`,
        },
        body: JSON.stringify({
          confirmedAmount: 250000,
          notes: "Mutasi bank terkonfirmasi oleh Finance",
        }),
      });
      assert.strictEqual(verifRes.status, 200, "Finance confirmation must verify Customer Web pending payment");
      const webInvAfter = dbFinanceRepository.getInvoiceByOrderNo(webOrdNo)!;
      const webPaysAfter = dbFinanceRepository.getPaymentsByOrderNo(webOrdNo);
      const webOrdAfter = dbOrderRepository.getByOrderNo(webOrdNo)!;
      const webKasAfter = db
        .prepare("SELECT * FROM kas_kantor WHERE order_no = ? AND debit > 0")
        .all(webOrdNo) as any[];
      assert.strictEqual(webInvAfter.dibayar, 250000);
      assert.strictEqual((webInvAfter as any).pendingPaid, 0);
      assert.strictEqual(webPaysAfter.length, 1);
      assert.strictEqual(webPaysAfter[0].status_verifikasi, "TERVERIFIKASI");
      assert.strictEqual(webKasAfter.length, 1);
      assert.strictEqual(Number(webKasAfter[0].debit), 250000);
      assert.strictEqual(webOrdAfter.payment?.isPaymentVerified, true);

      // Repeat verification attempt must fail cleanly without creating duplicate Kas Debit
      const verifDupRes = await fetch(`${baseUrl}/api/orders/${encodeURIComponent(webOrdNo)}/verify-payment`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${financeToken}`,
        },
        body: JSON.stringify({ confirmedAmount: 250000 }),
      });
      assert.strictEqual(verifDupRes.status, 400);
      assert.strictEqual(
        (db.prepare("SELECT COUNT(*) as c FROM kas_kantor WHERE order_no = ? AND debit > 0").get(webOrdNo) as any).c,
        1
      );

      // Case 4: Unpaid Customer Web order WITHOUT proof (Bayar di Akhir) -> succeeds (201), dibayar = 0, no auto-verify
      const resUnpaid = await fetch(`${baseUrl}/api/v1/public/orders`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          customer: "FIN-E Customer Web Unpaid",
          namaPemilik: "Pemilik Web Unpaid",
          nomorHP: "081200000302",
          serviceId,
          layanan: layananName,
          nopol: "B 3002 FNE",
          jenisKendaraan: "Mobil",
          wilayahSamsatAsal: "Jakarta Timur",
          samsatAsalId: "samsat-jakarta-timur",
          metodeLayanan: "Antar Jemput",
          alamatPenjemputan: JSON.parse(addressJson),
          tipePembayaran: "Bayar di Akhir",
          clientRequestId: `WEB-FNE-UNPAID-${Date.now()}`,
        }),
      });
      assert.strictEqual(resUnpaid.status, 201);
      const jsonUnpaid = (await resUnpaid.json()) as any;
      assert.strictEqual(jsonUnpaid.data.isPaymentVerified, false);
      assert.strictEqual(jsonUnpaid.data.dibayar, 0);
      assert.strictEqual(jsonUnpaid.data.paymentStatus, "Belum Lunas");
      assert.strictEqual(dbFinanceRepository.getPaymentsByOrderNo(jsonUnpaid.data.orderNo).length, 0);

      // Case 5: Customer fills nominal (even matching full totalEstimasiAwal!) + method WITHOUT proof -> SUCCEEDS (201),
      // stays UNVERIFIED (MENUNGGU_BUKTI, dibayar=0, Belum Lunas — NOT Lunas!), zero kas_kantor & zero profit!
      const nomWithoutProofIdem = `WEB-FNE-NOM-NOPROOF-${Date.now()}`;
      const resNomNoProof = await fetch(`${baseUrl}/api/v1/public/orders`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          customer: "Customer Nominal No Proof",
          namaPemilik: "Pemilik Nominal",
          nomorHP: "081200000303",
          serviceId,
          layanan: layananName,
          nopol: "B 3003 FNE",
          jenisKendaraan: "Mobil",
          wilayahSamsatAsal: "Jakarta Timur",
          samsatAsalId: "samsat-jakarta-timur",
          metodeLayanan: "Antar Jemput",
          alamatPenjemputan: JSON.parse(addressJson),
          tipePembayaran: "Bayar di Awal",
          paymentMethodId: bankMethod.id,
          nominalDibayarAwal: 5000000,
          clientRequestId: nomWithoutProofIdem,
        }),
      });
      assert.strictEqual(resNomNoProof.status, 201, "Order with nominal and no proof must succeed since proof is optional");
      const jsonNomNoProof = (await resNomNoProof.json()) as any;
      const ordNoNomNoProof = jsonNomNoProof.data.orderNo as string;
      assert.strictEqual(jsonNomNoProof.data.isPaymentVerified, false);
      assert.strictEqual(jsonNomNoProof.data.dibayar, 0);
      assert.strictEqual(jsonNomNoProof.data.paymentStatus, "Belum Lunas");
      const invNomNoProof = dbFinanceRepository.getInvoiceByOrderNo(ordNoNomNoProof)!;
      const paysNomNoProof = dbFinanceRepository.getPaymentsByOrderNo(ordNoNomNoProof);
      assert.strictEqual(invNomNoProof.dibayar, 0);
      assert.strictEqual(invNomNoProof.status, "UNPAID");
      assert.strictEqual(invNomNoProof.profit, 0);
      assert.strictEqual((invNomNoProof as any).pendingPaid, 5000000);
      assert.strictEqual(paysNomNoProof.length, 1);
      assert.strictEqual(paysNomNoProof[0].status_verifikasi, "MENUNGGU_BUKTI");
      assert.strictEqual(
        (db.prepare("SELECT COUNT(*) as c FROM kas_kantor WHERE order_no = ?").get(ordNoNomNoProof) as any).c,
        0
      );
      // Duplicate resend of JSON request without proof also remains idempotent
      const resNomNoProofDup = await fetch(`${baseUrl}/api/v1/public/orders`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          customer: "Customer Nominal No Proof",
          namaPemilik: "Pemilik Nominal",
          nomorHP: "081200000303",
          serviceId,
          layanan: layananName,
          nopol: "B 3003 FNE",
          jenisKendaraan: "Mobil",
          wilayahSamsatAsal: "Jakarta Timur",
          samsatAsalId: "samsat-jakarta-timur",
          metodeLayanan: "Antar Jemput",
          alamatPenjemputan: JSON.parse(addressJson),
          tipePembayaran: "Bayar di Awal",
          paymentMethodId: bankMethod.id,
          nominalDibayarAwal: 5000000,
          clientRequestId: nomWithoutProofIdem,
        }),
      });
      assert.strictEqual(resNomNoProofDup.status, 201);
      assert.strictEqual(((await resNomNoProofDup.json()) as any).data.orderNo, ordNoNomNoProof);
      assert.strictEqual(dbFinanceRepository.getPaymentsByOrderNo(ordNoNomNoProof).length, 1);

      // Tampered payloads rejected cleanly with ZERO DB mutations
      const countBefore = {
        orders: (db.prepare("SELECT COUNT(*) as c FROM orders").get() as any).c,
        pays: (db.prepare("SELECT COUNT(*) as c FROM invoice_payments").get() as any).c,
        kas: (db.prepare("SELECT COUNT(*) as c FROM kas_kantor").get() as any).c,
      };

      // A) Forged isPaymentVerified: true from public customer rejected 403
      const resForgedFlag = await fetch(`${baseUrl}/api/v1/public/orders`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          customer: "Attacker Forged Verified Flag",
          namaPemilik: "Pemilik",
          nomorHP: "081200000306",
          serviceId,
          layanan: layananName,
          nopol: "B 3006 FNE",
          jenisKendaraan: "Mobil",
          wilayahSamsatAsal: "Jakarta Timur",
          samsatAsalId: "samsat-jakarta-timur",
          metodeLayanan: "Antar Jemput",
          alamatPenjemputan: JSON.parse(addressJson),
          tipePembayaran: "Bayar di Awal",
          paymentMethodId: bankMethod.id,
          nominalDibayarAwal: 250000,
          isPaymentVerified: true,
        }),
      });
      assert.strictEqual(resForgedFlag.status, 403);

      // B) Negative / non-positive nominal
      const resNeg = await fetch(`${baseUrl}/api/v1/public/orders`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          customer: "Attacker Negative",
          namaPemilik: "Pemilik",
          nomorHP: "081200000304",
          serviceId,
          layanan: layananName,
          nopol: "B 3004 FNE",
          jenisKendaraan: "Mobil",
          wilayahSamsatAsal: "Jakarta Timur",
          samsatAsalId: "samsat-jakarta-timur",
          metodeLayanan: "Antar Jemput",
          alamatPenjemputan: JSON.parse(addressJson),
          tipePembayaran: "Bayar di Awal",
          paymentMethodId: bankMethod.id,
          nominalDibayarAwal: -50000,
        }),
      });
      assert.strictEqual(resNeg.status, 400);

      // C) Invalid / inactive paymentMethodId with uploaded proof (also verifies staged doc cleanup)
      const docsBeforeCleanup = (db.prepare("SELECT COUNT(*) as c FROM documents WHERE is_active = 1").get() as any).c;
      const badMethodMp = buildMultipart(
        [
          { name: "customer", value: "Attacker Bad Method" },
          { name: "namaPemilik", value: "Pemilik" },
          { name: "nomorHP", value: "081200000305" },
          { name: "serviceId", value: serviceId },
          { name: "layanan", value: layananName },
          { name: "nopol", value: "B 3005 FNE" },
          { name: "jenisKendaraan", value: "Mobil" },
          { name: "wilayahSamsatAsal", value: "Jakarta Timur" },
          { name: "samsatAsalId", value: "samsat-jakarta-timur" },
          { name: "metodeLayanan", value: "Antar Jemput" },
          { name: "alamatPenjemputan", value: addressJson },
          { name: "tipePembayaran", value: "Bayar di Awal" },
          { name: "paymentMethodId", value: "pm-nonexistent-fake" },
          { name: "nominalDibayarAwal", value: "250000" },
          { name: "documentSlots", value: JSON.stringify([{ key: "bukti_pembayaran", label: "Bukti Bayar" }]) },
        ],
        [
          {
            name: "files",
            filename: "forged_method.jpg",
            mime: "image/jpeg",
            content: VALID_JPEG_BUFFER,
          },
        ]
      );
      const resBadMethod = await fetch(`${baseUrl}/api/v1/public/orders`, {
        method: "POST",
        headers: { "Content-Type": badMethodMp.contentType },
        body: badMethodMp.body,
      });
      assert.strictEqual(resBadMethod.status, 400);
      assert.strictEqual((db.prepare("SELECT COUNT(*) as c FROM documents WHERE is_active = 1").get() as any).c, docsBeforeCleanup);

      assert.strictEqual((db.prepare("SELECT COUNT(*) as c FROM orders").get() as any).c, countBefore.orders);
      assert.strictEqual((db.prepare("SELECT COUNT(*) as c FROM invoice_payments").get() as any).c, countBefore.pays);
      assert.strictEqual((db.prepare("SELECT COUNT(*) as c FROM kas_kantor").get() as any).c, countBefore.kas);
    });

    // ───────────────────────────────────────────────────────────────
    // 4. STALE JSON VS CANONICAL pendingPaid === 0 + SUBSEQUENT PENDING SEPARATION
    // ───────────────────────────────────────────────────────────────
    await t.test("4. Canonical pendingPaid === 0 overrides stale JSON records while subsequent pending pelunasan remains visible", async () => {
      const resOrd = await fetch(`${baseUrl}/api/orders`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${adminToken}`,
        },
        body: JSON.stringify({
          customer: "FIN-E Projection Guard",
          namaPemilik: "Pemilik Projection",
          nomorHP: "081200000401",
          layanan: layananName,
          serviceId,
          nopol: "B 4001 FNE",
          wilayahSamsatAsal: "Jakarta Timur",
          biayaSamsat: 600000,
          biayaJasa: 200000,
          totalEstimasi: 800000,
          payment: {
            tipePembayaran: "Bayar di Awal",
            paymentMethodId: cashMethod.id,
            metodePembayaran: cashMethod.nama_metode,
            totalBiaya: 800000,
            nominalDibayarAwal: 500000,
          },
        }),
      });
      assert.strictEqual(resOrd.status, 201);
      const orderNo = ((await resOrd.json()) as any).data.orderNo as string;

      const canonicalOrder = dbOrderRepository.getByOrderNo(orderNo)!;
      const canonicalInvoice = dbFinanceRepository.getInvoiceByOrderNo(orderNo)!;
      assert.strictEqual((canonicalInvoice as any).pendingPaid, 0);
      assert.strictEqual(canonicalInvoice.dibayar, 500000);

      // Simulate stale data_json having an old MENUNGGU_VERIFIKASI record even though canonical invoice has pendingPaid === 0
      const staleOrder = {
        ...canonicalOrder,
        payment: {
          ...canonicalOrder.payment,
          isPaymentVerified: false,
          paymentRecords: [
            {
              id: "pay-stale-json",
              nominal: 500000,
              metodePembayaran: cashMethod.nama_metode,
              statusVerifikasi: "MENUNGGU_VERIFIKASI",
              tanggalBayar: canonicalOrder.tanggalOrder,
            },
          ],
        },
      } as any;

      const projectedStale = projectOrderToContractRow(staleOrder, canonicalInvoice, false);
      assert.strictEqual(projectedStale.pendingPaymentAmount, 0);
      assert.strictEqual(projectedStale.pendingPaymentMethod, "-");
      assert.strictEqual(projectedStale.pendingPaymentStatus, "");

      const htmlStale = renderPenjualanColumnsHtml(projectedStale);
      assert.ok(!htmlStale.includes("Pending:"));
      assert.ok(!htmlStale.includes("Menunggu verifikasi"));
      assert.ok(!htmlStale.includes("+ Pending:"));
      assert.ok(!htmlStale.includes("Menunggu Verifikasi"));

      // FinanceDetailPage must NOT render pending verification action when canonicalInvoice.pendingPaid === 0
      setFrontendSessionRole("finance");
      const detailHtmlNoPending = renderToStaticMarkup(
        React.createElement(
          MemoryRouter,
          null,
          React.createElement(FinanceDetailPage, {
            subTabTitle: "Data Penjualan",
            item: projectedStale,
            onBack: () => {},
          })
        )
      );
      assert.ok(!detailHtmlNoPending.includes("Menunggu Verifikasi"));

      // Promote order past Stage 5/6 cost & supervisi gates before recording subsequent pelunasan
      const storedRowJson = JSON.parse(
        (db.prepare("SELECT data_json FROM orders WHERE order_no = ?").get(orderNo) as any).data_json
      );
      storedRowJson.currentStep = 7;
      storedRowJson.stage5CostVerified = true;
      storedRowJson.isCostVerified = true;
      storedRowJson.finalCost = 800000;
      storedRowJson.approvedBySpv = true;
      db.prepare("UPDATE orders SET current_step = 7, data_json = ? WHERE order_no = ?").run(
        JSON.stringify(storedRowJson),
        orderNo
      );

      // Now add a legitimate SUBSEQUENT pelunasan (MENUNGGU_VERIFIKASI) -> MUST surface as pending!
      const pelunasanInv = financeService.recordPayment(
        canonicalInvoice.id,
        300000,
        {
          metodePembayaran: bankMethod.nama_metode,
          paymentMethodId: bankMethod.id,
          tanggalBayar: "2026-11-22",
          fileUrl: "/uploads/pelunasan-subseq.jpg",
          fileName: "pelunasan-subseq.jpg",
        },
        {
          userId: financeUser.userId,
          nama: financeUser.nama,
          role: financeUser.role,
          email: financeUser.email,
        }
      );
      assert.strictEqual(pelunasanInv.dibayar, 500000);
      assert.strictEqual((pelunasanInv as any).pendingPaid, 300000);

      const updatedOrder = dbOrderRepository.getByOrderNo(orderNo)!;
      const updatedInv = dbFinanceRepository.getInvoiceByOrderNo(orderNo)!;
      const projectedWithSubseq = projectOrderToContractRow(updatedOrder, updatedInv, false);
      assert.strictEqual(projectedWithSubseq.pendingPaymentAmount, 300000);
      assert.strictEqual(projectedWithSubseq["Uang Masuk dari Konsumen"], 500000);

      const htmlWithSubseq = renderPenjualanColumnsHtml(projectedWithSubseq);
      assert.ok(htmlWithSubseq.includes("Pending:"), "Subsequent pending pelunasan must show Pending:");
      assert.ok(htmlWithSubseq.includes("+ Pending:"), "Subsequent pending pelunasan must show + Pending:");
      assert.ok(htmlWithSubseq.includes("Menunggu Verifikasi"), "Subsequent pending pelunasan must show badge");
    });

    // ───────────────────────────────────────────────────────────────
    // 5. HISTORICAL SPLIT-BRAIN RECONCILIATION & 3x IDEMPOTENCY
    // ───────────────────────────────────────────────────────────────
    await t.test("5. Historical split-brain reconciliation heals ORD-1126-004 & ORD-1126-001 patterns deterministically, quarantines ambiguities, and is 3x idempotent", async () => {
      const ordA = await orderService.createOrderWithIdempotency(
        {
          customer: "Historical A (ORD-1126-004 pattern)",
          namaPemilik: "Pemilik Hist A",
          nomorHP: "081200000501",
          layanan: layananName,
          serviceId,
          nopol: "B 5001 FNE",
          biayaSamsat: 1000000,
          biayaJasa: 258000,
          totalEstimasi: 1258000,
          payment: {
            tipePembayaran: "Bayar di Awal",
            paymentMethodId: cashMethod.id,
            metodePembayaran: cashMethod.nama_metode,
            totalBiaya: 1258000,
            nominalDibayarAwal: 0,
            isPaymentVerified: false,
          },
        },
        adminUser
      );
      const ordNoA = ordA.order.orderNo;
      const invA = dbFinanceRepository.getInvoiceByOrderNo(ordNoA)!;
      // Corrupt OrdA into split-brain state: inv.dibayar = 1258000, 0 invoice_payments, 0 kas_kantor, stale data_json record[0] = MENUNGGU_VERIFIKASI
      db.prepare("UPDATE finance_invoices SET dibayar = 1258000, sisa = 0, status = 'PAID' WHERE id = ?").run(invA.id);
      const jsonA = JSON.parse((db.prepare("SELECT data_json FROM orders WHERE order_no = ?").get(ordNoA) as any).data_json);
      jsonA.payment = {
        ...jsonA.payment,
        tipePembayaran: "Bayar di Awal",
        paymentMethodId: cashMethod.id,
        metodePembayaran: cashMethod.nama_metode,
        nominalDibayarAwal: 1258000,
        isPaymentVerified: false,
        paymentRecords: [
          {
            id: "pay-hist-a-init",
            nominal: 1258000,
            metodePembayaran: cashMethod.nama_metode,
            paymentMethodId: cashMethod.id,
            statusVerifikasi: "MENUNGGU_VERIFIKASI",
            tanggalBayar: "2026-11-18T10:00:00.000Z",
          },
        ],
      };
      db.prepare("UPDATE orders SET data_json = ? WHERE order_no = ?").run(JSON.stringify(jsonA), ordNoA);

      // Pattern B (ORD-1126-001 style): inv.dibayar = 400k, initial record[0] missing from invoice_payments & kas_kantor,
      // while subsequent legitimate pending record[1] (90k) IS in invoice_payments as MENUNGGU_VERIFIKASI
      const ordB = await orderService.createOrderWithIdempotency(
        {
          customer: "Historical B (ORD-1126-001 pattern)",
          namaPemilik: "Pemilik Hist B",
          nomorHP: "081200000502",
          layanan: layananName,
          serviceId,
          nopol: "B 5002 FNE",
          biayaSamsat: 500000,
          biayaJasa: 200000,
          totalEstimasi: 700000,
          payment: {
            tipePembayaran: "Bayar di Awal",
            paymentMethodId: cashMethod.id,
            metodePembayaran: cashMethod.nama_metode,
            totalBiaya: 700000,
            nominalDibayarAwal: 0,
            isPaymentVerified: false,
          },
        },
        adminUser
      );
      const ordNoB = ordB.order.orderNo;
      const invB = dbFinanceRepository.getInvoiceByOrderNo(ordNoB)!;
      db.prepare("UPDATE finance_invoices SET dibayar = 400000, sisa = 300000, status = 'PARTIAL' WHERE id = ?").run(invB.id);
      db.prepare(
        `INSERT INTO invoice_payments (
           payment_id, invoice_no, order_no, nominal, metode_pembayaran, metode_pembayaran_id,
           tanggal_bayar, status_verifikasi, created_at, is_void
         ) VALUES (?, ?, ?, 90000, ?, ?, '2026-11-20', 'MENUNGGU_VERIFIKASI', datetime('now'), 0)`
      ).run("pay-hist-b-subseq", invB.invoiceNo, ordNoB, bankMethod.nama_metode, bankMethod.id);
      const jsonB = JSON.parse((db.prepare("SELECT data_json FROM orders WHERE order_no = ?").get(ordNoB) as any).data_json);
      jsonB.payment = {
        ...jsonB.payment,
        tipePembayaran: "Bayar di Awal",
        paymentMethodId: cashMethod.id,
        metodePembayaran: cashMethod.nama_metode,
        nominalDibayarAwal: 400000,
        isPaymentVerified: false,
        paymentRecords: [
          {
            id: "pay-hist-b-init",
            nominal: 400000,
            metodePembayaran: cashMethod.nama_metode,
            paymentMethodId: cashMethod.id,
            statusVerifikasi: "MENUNGGU_VERIFIKASI",
            tanggalBayar: "2026-11-18T10:00:00.000Z",
          },
          {
            id: "pay-hist-b-subseq",
            nominal: 90000,
            metodePembayaran: bankMethod.nama_metode,
            paymentMethodId: bankMethod.id,
            statusVerifikasi: "MENUNGGU_VERIFIKASI",
            tanggalBayar: "2026-11-20",
          },
        ],
      };
      db.prepare("UPDATE orders SET data_json = ? WHERE order_no = ?").run(JSON.stringify(jsonB), ordNoB);

      // Pattern D (Ambiguity Quarantine): inv.dibayar = 600k, but records[0].nominal = 250k (mismatch -> must quarantine!)
      const ordAmbig = await orderService.createOrderWithIdempotency(
        {
          customer: "Historical Ambiguous",
          namaPemilik: "Pemilik Ambig",
          nomorHP: "081200000503",
          layanan: layananName,
          serviceId,
          nopol: "B 5003 FNE",
          biayaSamsat: 800000,
          biayaJasa: 200000,
          totalEstimasi: 1000000,
          payment: {
            tipePembayaran: "Bayar di Akhir",
            totalBiaya: 1000000,
            nominalDibayarAwal: 0,
            isPaymentVerified: false,
          },
        },
        adminUser
      );
      const ordNoAmbig = ordAmbig.order.orderNo;
      const invAmbig = dbFinanceRepository.getInvoiceByOrderNo(ordNoAmbig)!;
      db.prepare("UPDATE finance_invoices SET dibayar = 600000, sisa = 400000 WHERE id = ?").run(invAmbig.id);
      const jsonAmbig = JSON.parse((db.prepare("SELECT data_json FROM orders WHERE order_no = ?").get(ordNoAmbig) as any).data_json);
      jsonAmbig.payment = {
        ...jsonAmbig.payment,
        nominalDibayarAwal: 250000,
        isPaymentVerified: false,
        paymentRecords: [
          {
            id: "pay-ambig-1",
            nominal: 250000,
            metodePembayaran: cashMethod.nama_metode,
            statusVerifikasi: "MENUNGGU_VERIFIKASI",
            tanggalBayar: "2026-11-18",
          },
        ],
      };
      db.prepare("UPDATE orders SET data_json = ? WHERE order_no = ?").run(JSON.stringify(jsonAmbig), ordNoAmbig);

      // Run reconciliation Pass 1
      const rec1 = reconcileHistoricalInitialPaymentSplitBrain(db);
      assert.ok(rec1.reconciledOrders >= 2, `Expected at least 2 reconciled orders, got ${rec1.reconciledOrders}`);
      assert.ok(
        rec1.quarantinedRecords.some((q) => q.order_no === ordNoAmbig),
        "Ambiguous order must be quarantined instead of guessing"
      );

      // Verify OrdA healed cleanly
      const paysAfterA = dbFinanceRepository.getPaymentsByOrderNo(ordNoA);
      const kasAfterA = db.prepare("SELECT * FROM kas_kantor WHERE order_no = ? AND debit > 0").all(ordNoA) as any[];
      const syncedOrdA = dbOrderRepository.getByOrderNo(ordNoA)!;
      assert.strictEqual(paysAfterA.length, 1);
      assert.strictEqual(paysAfterA[0].status_verifikasi, "TERVERIFIKASI");
      assert.strictEqual(Number(paysAfterA[0].nominal), 1258000);
      assert.strictEqual(kasAfterA.length, 1);
      assert.strictEqual(Number(kasAfterA[0].debit), 1258000);
      assert.strictEqual(syncedOrdA.payment?.isPaymentVerified, true);

      // Verify OrdB healed initial 400k AND preserved subsequent 90k pending!
      const invAfterB = dbFinanceRepository.getInvoiceByOrderNo(ordNoB)!;
      const paysAfterB = dbFinanceRepository.getPaymentsByOrderNo(ordNoB);
      const kasAfterB = db.prepare("SELECT * FROM kas_kantor WHERE order_no = ? AND debit > 0").all(ordNoB) as any[];
      assert.strictEqual(invAfterB.dibayar, 400000);
      assert.strictEqual((invAfterB as any).pendingPaid, 90000);
      assert.strictEqual(paysAfterB.length, 2);
      assert.strictEqual(paysAfterB.filter((p) => p.status_verifikasi === "TERVERIFIKASI").length, 1);
      assert.strictEqual(paysAfterB.filter((p) => p.status_verifikasi === "MENUNGGU_VERIFIKASI").length, 1);
      assert.strictEqual(kasAfterB.length, 1);
      assert.strictEqual(Number(kasAfterB[0].debit), 400000);

      // Verify Ambiguous untouched (0 payments, 0 kas_kantor)
      assert.strictEqual(dbFinanceRepository.getPaymentsByOrderNo(ordNoAmbig).length, 0);
      assert.strictEqual(
        (db.prepare("SELECT * FROM kas_kantor WHERE order_no = ?").all(ordNoAmbig) as any[]).length,
        0
      );

      // Run Pass 2 & Pass 3 -> strict idempotency (zero new inserts/reconciliations)
      const rec2 = reconcileHistoricalInitialPaymentSplitBrain(db);
      const rec3 = reconcileHistoricalInitialPaymentSplitBrain(db);
      assert.strictEqual(rec2.reconciledOrders, 0);
      assert.strictEqual(rec2.insertedPayments, 0);
      assert.strictEqual(rec2.upgradedPayments, 0);
      assert.strictEqual(rec2.insertedKasEntries, 0);
      assert.strictEqual(rec3.reconciledOrders, 0);
      assert.strictEqual(rec3.insertedPayments, 0);
      assert.strictEqual(rec3.insertedKasEntries, 0);
    });

    // ───────────────────────────────────────────────────────────────
    // 6. CONTRADICTORY LUNAS + LEGACY DUPLICATE BACKFILL / INIT-PAY / PAY-VERIF (ORD-1126-003 & ORD-1126-002 PATTERNS)
    // ───────────────────────────────────────────────────────────────
    await t.test("6. Eliminates contradictory Lunas + Menunggu Verifikasi on ORD-1126-003 & ORD-1126-002 legacy duplicates while preserving canonical totals", async () => {
      const docIdC = "DOC-DDFF6098";
      dbDocumentRepository.createDocument({
        id: docIdC,
        orderNo: null,
        documentType: "BUKTI_PEMBAYARAN",
        originalName: "bukti-frenkye.jpg",
        storageName: "bukti-frenkye.jpg",
        mimeType: "image/jpeg",
        sizeBytes: 128,
        sha256: "sha-frenkye-1",
        uploadedBy: adminUser.nama,
      });

      const resOrdC = await fetch(`${baseUrl}/api/orders`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${adminToken}`,
        },
        body: JSON.stringify({
          customer: "Frenkye Sitorus Pattern",
          namaPemilik: "Frenkye Sitorus",
          nomorHP: "081200000601",
          layanan: layananName,
          serviceId,
          nopol: "B 6001 FNE",
          wilayahSamsatAsal: "Jakarta Timur",
          biayaSamsat: 1000000,
          biayaJasa: 308000,
          totalEstimasi: 1308000,
          payment: {
            tipePembayaran: "Bayar di Awal",
            paymentMethodId: cashMethod.id,
            metodePembayaran: cashMethod.nama_metode,
            totalBiaya: 1308000,
            nominalDibayarAwal: 1258000,
            documentId: docIdC,
          },
        }),
      });
      assert.strictEqual(resOrdC.status, 201);
      const ordNoC = ((await resOrdC.json()) as any).data.orderNo as string;
      const invC = dbFinanceRepository.getInvoiceByOrderNo(ordNoC)!;

      // Add Stage 5/6 unlock & final verified pelunasan 50k -> total paid = 1,308,000 (PAID / Lunas)
      const jsonC = JSON.parse((db.prepare("SELECT data_json FROM orders WHERE order_no = ?").get(ordNoC) as any).data_json);
      jsonC.currentStep = 7;
      jsonC.stage5CostVerified = true;
      jsonC.isCostVerified = true;
      jsonC.finalCost = 1308000;
      jsonC.approvedBySpv = true;
      const existingRec0 = jsonC.payment?.paymentRecords?.[0] || { id: "pay-init-orig", nominal: 1258000 };
      jsonC.payment.paymentRecords = [
        {
          id: "pay-1794053685074",
          nominal: 1258000,
          metodePembayaran: cashMethod.nama_metode,
          statusVerifikasi: "MENUNGGU_VERIFIKASI",
          documentId: "DOC-DDFF6098",
          tanggalBayar: "2026-11-07",
        },
        {
          ...existingRec0,
          id: "pay-verif-1794053734438",
          paymentId: existingRec0.payment_id || existingRec0.id || "pay-verif-1794053734438",
          nominal: 1258000,
          metodePembayaran: cashMethod.nama_metode,
          statusVerifikasi: "TERVERIFIKASI",
          documentId: "DOC-DDFF6098",
          catatan: "Verifikasi Pembayaran Awal (ORD-1126-003 pattern)",
        },
      ];
      db.prepare("UPDATE orders SET current_step = 7, data_json = ? WHERE order_no = ?").run(
        JSON.stringify(jsonC),
        ordNoC
      );

      // Simulate verified 50k pelunasan + two orphaned legacy unlinked pending rows (BACKFILL-* & REQ-*-init-pay)
      const kas2 = db
        .prepare(
          `INSERT INTO kas_kantor (tanggal, keterangan, status, debit, kredit, saldo, penanggung_jawab, order_no, invoice_no, kategori, created_at)
           VALUES ('2026-11-08', 'Pelunasan 50k', 'Debit', 50000, 0, 0, 'Finance', ?, ?, 'PEMBAYARAN_INVOICE', datetime('now'))`
        )
        .run(ordNoC, invC.invoice);
      db.prepare(
        `INSERT INTO invoice_payments (payment_id, invoice_no, order_no, nominal, metode_pembayaran, tanggal_bayar, kas_kantor_id, status_verifikasi, idempotency_key, verified_by, verified_at, created_at)
         VALUES ('pay-pelunasan-50k', ?, ?, 50000, ?, '2026-11-08', ?, 'TERVERIFIKASI', 'PAY-PELUNASAN-50K', 'Finance', datetime('now'), datetime('now'))`
      ).run(invC.invoice, ordNoC, cashMethod.nama_metode, Number(kas2.lastInsertRowid));
      db.prepare("UPDATE finance_invoices SET dibayar = 1308000, sisa = 0, status = 'PAID' WHERE id = ?").run(invC.id);

      // Inject legacy unlinked pending duplicates matching ORD-1126-003 (BACKFILL-*) and ORD-1126-002 (REQ-*-init-pay)
      db.prepare(
        `INSERT INTO invoice_payments (payment_id, invoice_no, order_no, nominal, metode_pembayaran, tanggal_bayar, document_id, kas_kantor_id, status_verifikasi, idempotency_key, created_at)
         VALUES (NULL, ?, ?, 1258000, ?, '2026-11-07', 'DOC-DDFF6098', NULL, 'MENUNGGU_VERIFIKASI', ?, datetime('now'))`
      ).run(invC.invoice, ordNoC, cashMethod.nama_metode, `BACKFILL-${invC.invoice}-pay-1794053685074-2026-11-07`);
      db.prepare(
        `INSERT INTO invoice_payments (payment_id, invoice_no, order_no, nominal, metode_pembayaran, tanggal_bayar, kas_kantor_id, status_verifikasi, idempotency_key, created_at)
         VALUES (NULL, ?, ?, 1258000, ?, '2026-11-07', NULL, 'MENUNGGU_VERIFIKASI', ?, datetime('now'))`
      ).run(invC.invoice, ordNoC, cashMethod.nama_metode, `REQ-${ordNoC}-init-pay`);

      // Calculator itself must already quarantine both before reconciliation runs!
      const rawPaysC = db
        .prepare("SELECT * FROM invoice_payments WHERE order_no = ? AND COALESCE(is_void, 0) = 0")
        .all(ordNoC) as any[];
      const calcBeforeReconcile = calculateCanonicalInvoiceTotals({
        invoiceNo: invC.invoice,
        orderNo: ordNoC,
        totalTagihan: 1308000,
        payments: rawPaysC,
      });
      assert.strictEqual(calcBeforeReconcile.status, "PAID");
      assert.strictEqual(calcBeforeReconcile.verifiedPaid, 1308000);
      assert.strictEqual(calcBeforeReconcile.pendingPaid, 0);

      // Extract active pending from stale order JSON also yields []
      const orderBeforeReconcile = dbOrderRepository.getByOrderNo(ordNoC)!;
      assert.strictEqual(extractActivePendingPaymentRecords(orderBeforeReconcile.payment).length, 0);

      // Now run startup reconciler -> voids duplicate BACKFILL / init-pay rows & superseded records[0] in DB
      const recC = reconcileHistoricalInitialPaymentSplitBrain(db);
      assert.ok(recC.reconciledOrders >= 1);
      assert.ok(recC.upgradedPayments >= 2);

      const invAfterC = dbFinanceRepository.getInvoiceByOrderNo(ordNoC)!;
      const ordAfterC = dbOrderRepository.getByOrderNo(ordNoC)!;
      assert.strictEqual(invAfterC.status, "PAID");
      assert.strictEqual(invAfterC.dibayar, 1308000);
      assert.strictEqual((invAfterC as any).pendingPaid, 0);
      assert.strictEqual(ordAfterC.payment?.paymentRecords?.[0]?.isVoid, true);
      assert.strictEqual(ordAfterC.payment?.paymentRecords?.[0]?.statusVerifikasi, "VOID");

      // UI row & Data Penjualan + FinanceDetailPage HTML must show Lunas with ZERO Menunggu Verifikasi / Pending:
      const rowC = projectOrderToContractRow(ordAfterC, invAfterC, false);
      assert.strictEqual(rowC["Status Pembayaran"], "Lunas");
      assert.strictEqual(rowC.pendingPaymentAmount, 0);
      const colsHtmlC = renderPenjualanColumnsHtml(rowC);
      assert.ok(colsHtmlC.includes("Lunas"));
      assert.ok(!colsHtmlC.includes("Menunggu Verifikasi"));
      assert.ok(!colsHtmlC.includes("Pending:"));
      assert.ok(!colsHtmlC.includes("+ Pending:"));

      setFrontendSessionRole("finance");
      const detailHtmlC = renderToStaticMarkup(
        React.createElement(
          MemoryRouter,
          null,
          React.createElement(FinanceDetailPage, {
            subTabTitle: "Data Penjualan",
            item: rowC,
            onBack: () => {},
          })
        )
      );
      assert.ok(!detailHtmlC.includes("Menunggu Verifikasi"));
      assert.ok(!detailHtmlC.includes("Konfirmasi & Verifikasi Pembayaran"));

      // Reload / Pass 2 stays strictly idempotent
      const recC2 = reconcileHistoricalInitialPaymentSplitBrain(db);
      assert.strictEqual(recC2.reconciledOrders, 0);
      assert.strictEqual(recC2.upgradedPayments, 0);
    });

    // ───────────────────────────────────────────────────────────────
    // 7. ORPHAN VERIFIED ORDER + CROSS-ORDER INVOICE COLLISION + EQUAL SUBSEQUENT INSTALLMENT PRESERVATION (ORD-1126-001 PATTERN)
    // ───────────────────────────────────────────────────────────────
    await t.test("7. Prevents cross-order INV collision, cleans orphan records[0], and preserves equal subsequent pending installments", async () => {
      const ordD = await orderService.createOrderWithIdempotency(
        {
          customer: "Orphan Colliding Order",
          namaPemilik: "Pemilik Orphan",
          nomorHP: "081200000701",
          layanan: layananName,
          serviceId,
          nopol: "B 7001 FNE",
          biayaSamsat: 900000,
          biayaJasa: 300000,
          totalEstimasi: 1200000,
          payment: {
            tipePembayaran: "Bayar di Awal",
            paymentMethodId: cashMethod.id,
            metodePembayaran: cashMethod.nama_metode,
            totalBiaya: 1200000,
            nominalDibayarAwal: 563000,
          },
        },
        adminUser
      );
      const ordOwner = await orderService.createOrderWithIdempotency(
        {
          customer: "Other Collision Owner",
          namaPemilik: "Pemilik Collision",
          nomorHP: "081200000700",
          layanan: layananName,
          serviceId,
          nopol: "B 7000 FNE",
          biayaSamsat: 1000000,
          biayaJasa: 308000,
          totalEstimasi: 1308000,
          payment: {
            tipePembayaran: "Bayar di Awal",
            paymentMethodId: cashMethod.id,
            metodePembayaran: cashMethod.nama_metode,
            totalBiaya: 1308000,
            nominalDibayarAwal: 1308000,
          },
        },
        adminUser
      );
      const otherOrderNo = ordOwner.order.orderNo;
      const otherInv = dbFinanceRepository.getInvoiceByOrderNo(otherOrderNo)!;
      const collidingInvNo = otherInv.invoice;

      const ordNoD = ordD.order.orderNo;

      // Delete ordD's real invoice row & give it an order.payment.invoiceNo colliding with otherOrderNo's invoice
      db.prepare("DELETE FROM invoice_payments WHERE order_no = ?").run(ordNoD);
      db.prepare("DELETE FROM finance_invoices WHERE order_no = ?").run(ordNoD);

      const jsonD = JSON.parse((db.prepare("SELECT data_json FROM orders WHERE order_no = ?").get(ordNoD) as any).data_json);
      jsonD.payment = {
        ...jsonD.payment,
        invoiceNo: collidingInvNo,
        isPaymentVerified: true,
        dibayar: 563000,
        paymentRecords: [
          {
            id: "pay-1793803600982",
            nominal: 563000,
            metodePembayaran: cashMethod.nama_metode,
            statusVerifikasi: "MENUNGGU_VERIFIKASI",
            documentId: "DOC-ORPHAN-1",
            tanggalBayar: "2026-11-05",
          },
          {
            id: "pay-verif-1793803615534",
            nominal: 563000,
            metodePembayaran: cashMethod.nama_metode,
            statusVerifikasi: "TERVERIFIKASI",
            documentId: "DOC-ORPHAN-1",
            tanggalBayar: "2026-11-05",
            catatan: "Verifikasi Pembayaran Awal",
          },
          {
            id: "pay-subseq-equal-563k",
            payment_id: "pay-subseq-equal-563k",
            nominal: 563000,
            metodePembayaran: bankMethod.nama_metode,
            statusVerifikasi: "MENUNGGU_VERIFIKASI",
            tanggalBayar: "2026-11-06",
          },
        ],
      };
      db.prepare("UPDATE orders SET data_json = ? WHERE order_no = ?").run(JSON.stringify(jsonD), ordNoD);

      // Insert matching verified kas_kantor Debit + legacy BACKFILL pending row scoped strictly to ordNoD (real ORD-1126-001 state)
      db.prepare(
        `INSERT INTO kas_kantor (tanggal, keterangan, status, debit, kredit, saldo, penanggung_jawab, order_no, invoice_no, kategori, created_at)
         VALUES ('2026-11-05', 'Verifikasi Pembayaran Awal', 'Debit', 563000, 0, 0, 'Finance', ?, NULL, 'PEMBAYARAN_INVOICE', datetime('now'))`
      ).run(ordNoD);
      db.prepare(
        `INSERT INTO invoice_payments (payment_id, invoice_no, order_no, nominal, metode_pembayaran, tanggal_bayar, kas_kantor_id, status_verifikasi, idempotency_key, created_at)
         VALUES (NULL, ?, ?, 563000, ?, '2026-11-05', NULL, 'MENUNGGU_VERIFIKASI', ?, datetime('now'))`
      ).run(collidingInvNo, ordNoD, cashMethod.nama_metode, `BACKFILL-${collidingInvNo}-pay-1793803600982`);

      // Verify financeStore.getContractData NEVER cross-links another order's invoice even when invoiceNo collides!
      const origInvoices = [...((financeStore as any).invoices || [])];
      const origGetSalesFlat = orderRepository.getSalesFlat;
      try {
        const orphanOrderMem = dbOrderRepository.getByOrderNo(ordNoD)!;
        (orderRepository as any).getSalesFlat = () => [orphanOrderMem];
        (financeStore as any).invoices = [
          {
            id: 99999,
            invoice: collidingInvNo,
            invoiceNo: collidingInvNo,
            orderNo: otherOrderNo,
            status: "PAID",
            totalTagihan: 1308000,
            dibayar: 1308000,
            terbayar: 1308000,
            pendingPaid: 999999,
            sisa: 0,
            customer: "Other Customer",
            nopol: "B 9999 OTH",
            layanan: layananName,
          },
        ];
        const targetCat = resolveOrderSalesCategory(layananName, serviceId);
        const rowsFromStore = financeStore.getContractData(targetCat);
        const matchingRow = rowsFromStore.find((r) => r.orderNo === ordNoD);
        assert.ok(matchingRow, "Orphan order row must be returned by getContractData");
        // If cross-linked, totalTagihan would be 1,308,000 and status would be Lunas instead of ordD's 1,200,000 Kurang Bayar!
        assert.strictEqual(matchingRow["Total Tagihan Konsumen"], 1200000);
        assert.strictEqual(matchingRow["Status Pembayaran"], "Kurang Bayar");
        // Superseded records[0] ignored, equal subsequent records[2] (563,000) preserved!
        assert.strictEqual(matchingRow.pendingPaymentAmount, 563000);
      } finally {
        (financeStore as any).invoices = origInvoices;
        (orderRepository as any).getSalesFlat = origGetSalesFlat;
      }

      // Run orphan-order pass of startup reconciler -> marks records[0] VOID, voids ordNoD BACKFILL duplicate, leaves equal subsequent records[2] MENUNGGU_VERIFIKASI!
      const recOrphan = reconcileHistoricalInitialPaymentSplitBrain(db);
      assert.ok(recOrphan.reconciledOrders >= 1);
      const ordDAfter = dbOrderRepository.getByOrderNo(ordNoD)!;
      assert.strictEqual(ordDAfter.payment?.paymentRecords?.[0]?.isVoid, true);
      assert.strictEqual(ordDAfter.payment?.paymentRecords?.[0]?.statusVerifikasi, "VOID");
      assert.strictEqual(ordDAfter.payment?.paymentRecords?.[1]?.statusVerifikasi, "TERVERIFIKASI");
      assert.strictEqual(ordDAfter.payment?.paymentRecords?.[2]?.statusVerifikasi, "MENUNGGU_VERIFIKASI");
      assert.strictEqual(extractActivePendingPaymentRecords(ordDAfter.payment).length, 1);
      assert.strictEqual(extractActivePendingPaymentRecords(ordDAfter.payment)[0].id, "pay-subseq-equal-563k");

      const legacyRowD = db
        .prepare("SELECT is_void, status_verifikasi FROM invoice_payments WHERE order_no = ?")
        .get(ordNoD) as any;
      assert.strictEqual(legacyRowD.is_void, 1);
      assert.strictEqual(legacyRowD.status_verifikasi, "VOID");
    });

    // ───────────────────────────────────────────────────────────────
    // 8. MEDIUM-1 QUARANTINE ORDERING & HIGH-1 PUBLIC PROOF DOC ENFORCEMENT
    // ───────────────────────────────────────────────────────────────
    await t.test("8. Reconciler quarantines conflicting payment nominal before kas_kantor INSERT (MEDIUM-1) and Public API links/validates proof doc type (HIGH-1)", async () => {
      // A) MEDIUM-1 check
      const ordConflict = await orderService.createOrderWithIdempotency(
        {
          customer: "Nominal Conflict Quarantine",
          namaPemilik: "Pemilik Conflict",
          nomorHP: "081200000801",
          layanan: layananName,
          serviceId,
          nopol: "B 8001 FNE",
          biayaSamsat: 700000,
          biayaJasa: 200000,
          totalEstimasi: 900000,
          payment: {
            tipePembayaran: "Bayar di Akhir",
            totalBiaya: 900000,
            nominalDibayarAwal: 0,
            isPaymentVerified: false,
          },
        },
        adminUser
      );
      const ordNoConf = ordConflict.order.orderNo;
      const invConf = dbFinanceRepository.getInvoiceByOrderNo(ordNoConf)!;
      db.prepare("UPDATE finance_invoices SET dibayar = 500000, sisa = 400000 WHERE id = ?").run(invConf.id);
      const confPayId = "pay-11111111-1111-4111-8111-111111111111";
      const jsonConf = JSON.parse((db.prepare("SELECT data_json FROM orders WHERE order_no = ?").get(ordNoConf) as any).data_json);
      jsonConf.payment.paymentRecords = [
        {
          id: confPayId,
          payment_id: confPayId,
          nominal: 500000,
          metodePembayaran: cashMethod.nama_metode,
          statusVerifikasi: "MENUNGGU_VERIFIKASI",
          tanggalBayar: "2026-11-18",
        },
      ];
      db.prepare("UPDATE orders SET data_json = ? WHERE order_no = ?").run(JSON.stringify(jsonConf), ordNoConf);
      // Matching invoice_payments row has conflicting nominal 450000 != 500000
      db.prepare(
        `INSERT INTO invoice_payments (payment_id, invoice_no, order_no, nominal, metode_pembayaran, tanggal_bayar, status_verifikasi, idempotency_key, created_at)
         VALUES (?, ?, ?, 450000, ?, '2026-11-18', 'MENUNGGU_VERIFIKASI', 'CONFLICT-TEST-1', datetime('now'))`
      ).run(confPayId, invConf.invoice, ordNoConf, cashMethod.nama_metode);

      const recConf = reconcileHistoricalInitialPaymentSplitBrain(db);
      assert.ok(recConf.quarantinedRecords.some((q) => q.order_no === ordNoConf && q.reason.includes("PAYMENT_NOMINAL_CONFLICT")));
      const kasConfCount = (db.prepare("SELECT COUNT(*) as c FROM kas_kantor WHERE order_no = ?").get(ordNoConf) as any).c;
      assert.strictEqual(kasConfCount, 0, "MEDIUM-1: Quarantined order must NEVER leave a dangling kas_kantor entry");

      // B) HIGH-1 check: Non-BUKTI_PEMBAYARAN pre-staged document must be rejected as payment proof;
      // valid pre-staged BUKTI_PEMBAYARAN document must be linked to order.orderNo so it cannot be re-used.
      const ktpDocId = "doc-ktp-nonproof-" + Date.now();
      const proofDocId = "doc-valid-proof-" + Date.now();
      dbDocumentRepository.createDocument({
        id: ktpDocId,
        orderNo: null,
        documentType: "KTP",
        originalName: "ktp.jpg",
        storageName: "ktp.jpg",
        mimeType: "image/jpeg",
        sizeBytes: 128,
        sha256: "sha-ktp-" + Date.now(),
        uploadedBy: "Public Buyer",
      });
      dbDocumentRepository.createDocument({
        id: proofDocId,
        orderNo: null,
        documentType: "BUKTI_PEMBAYARAN",
        originalName: "proof.jpg",
        storageName: "proof.jpg",
        mimeType: "image/jpeg",
        sizeBytes: 128,
        sha256: "sha-proof-" + Date.now(),
        uploadedBy: "Public Buyer",
      });

      const addressPayload = JSON.stringify({
        alamatLengkap: "Jl. Raya Bogor KM 20",
        kotaKabupaten: "Jakarta Timur",
        provinsi: "DKI Jakarta",
      });
      const resWrongDocType = await fetch(`${baseUrl}/api/v1/public/orders`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          customer: "Public Wrong Doc",
          namaPemilik: "Public Wrong Doc",
          nomorHP: "081200000802",
          serviceId,
          layanan: layananName,
          nopol: "B 8002 FNE",
          jenisKendaraan: "Mobil",
          wilayahSamsatAsal: "Jakarta Timur",
          samsatAsalId: "samsat-jakarta-timur",
          metodeLayanan: "Antar Jemput",
          alamatPenjemputan: addressPayload,
          tipePembayaran: "Bayar di Awal",
          paymentMethodId: bankMethod.id,
          nominalDibayarAwal: 250000,
          paymentProofDocumentId: ktpDocId,
        }),
      });
      assert.strictEqual(resWrongDocType.status, 400);

      const resValidProofRef = await fetch(`${baseUrl}/api/v1/public/orders`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          customer: "Public Linked Proof",
          namaPemilik: "Public Linked Proof",
          nomorHP: "081200000803",
          serviceId,
          layanan: layananName,
          nopol: "B 8003 FNE",
          jenisKendaraan: "Mobil",
          wilayahSamsatAsal: "Jakarta Timur",
          samsatAsalId: "samsat-jakarta-timur",
          metodeLayanan: "Antar Jemput",
          alamatPenjemputan: addressPayload,
          tipePembayaran: "Bayar di Awal",
          paymentMethodId: bankMethod.id,
          nominalDibayarAwal: 250000,
          paymentProofDocumentId: proofDocId,
        }),
      });
      assert.strictEqual(resValidProofRef.status, 201);
      const validCreatedPayload = ((await resValidProofRef.json()) as any).data;
      const validCreatedOrderNo = validCreatedPayload.orderNo as string;
      assert.strictEqual(validCreatedPayload.isPaymentVerified, false, "Pre-staged optional proof doc must NOT auto-verify Customer Web payment");
      assert.strictEqual(validCreatedPayload.dibayar, 0);
      assert.strictEqual(validCreatedPayload.paymentStatus, "Belum Lunas");
      assert.strictEqual(
        (db.prepare("SELECT COUNT(*) as c FROM kas_kantor WHERE order_no = ?").get(validCreatedOrderNo) as any).c,
        0
      );
      const linkedDocAfter = db.prepare("SELECT order_no FROM documents WHERE id = ?").get(proofDocId) as any;
      assert.strictEqual(linkedDocAfter.order_no, validCreatedOrderNo, "HIGH-1: Pre-staged proof doc must be bound to orderNo");

      // Replay attempt reusing the already-linked proofDocId on another order must now fail with 400!
      const resReuseProofRef = await fetch(`${baseUrl}/api/v1/public/orders`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          customer: "Public Reuse Attacker",
          namaPemilik: "Public Reuse Attacker",
          nomorHP: "081200000804",
          serviceId,
          layanan: layananName,
          nopol: "B 8004 FNE",
          jenisKendaraan: "Mobil",
          wilayahSamsatAsal: "Jakarta Timur",
          samsatAsalId: "samsat-jakarta-timur",
          metodeLayanan: "Antar Jemput",
          alamatPenjemputan: addressPayload,
          tipePembayaran: "Bayar di Awal",
          paymentMethodId: bankMethod.id,
          nominalDibayarAwal: 250000,
          paymentProofDocumentId: proofDocId,
        }),
      });
      assert.strictEqual(resReuseProofRef.status, 400, "HIGH-1: Proof document cannot be reused across orders");
    });
  } finally {
    process.env.AUTH_TOKEN = prevAuthToken;
    server.close();
  }
});
