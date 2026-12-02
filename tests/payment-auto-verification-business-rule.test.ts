import "./setup-test-portal-shim";
import test from "node:test";
import assert from "node:assert/strict";
import http from "node:http";
import crypto from "node:crypto";
import { createApp } from "../server/src/app";
import { getDb, runInTransaction } from "../server/src/database/db";
import { orderService } from "../server/src/services/orderService";
import { financeService } from "../server/src/services/financeService";
import { verifyInvoicePaymentAtomic } from "../server/src/services/invoicePaymentVerificationService";
import { dbOrderRepository } from "../server/src/repositories/dbOrderRepository";
import { dbFinanceRepository } from "../server/src/repositories/dbFinanceRepository";
import { dbPaymentMethodRepository } from "../server/src/repositories/dbPaymentMethodRepository";
import { dbPermissionRepository } from "../server/src/repositories/dbPermissionRepository";
import { generateToken, hashPassword } from "../server/src/utils/crypto";
import { projectOrderToContractRow } from "../src/app/data/penjualanContractData";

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
  const boundary = "----Sun89AutoVerifBoundary" + Date.now() + Math.random().toString(36).slice(2);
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

test("Payment Business Rule: Internal Auto-Verification, Draft Alignment, Customer Web Guard & Atomic Consistency (15 Mandatory Scenarios)", async (t) => {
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

  const svpUser = ensureUser("br-svp@sun89.id", "SVP Test BR", "administrator", "SVP");
  const adminUser = ensureUser("br-admin@sun89.id", "Admin Loket BR", "admin", "Admin");
  const financeUser = ensureUser("br-finance@sun89.id", "Finance Officer BR", "finance", "Finance");
  const messengerUser = ensureUser("br-msg@sun89.id", "Messenger BR", "messenger", "Messenger");

  const svpToken = generateToken(svpUser);
  const adminToken = generateToken(adminUser);
  const financeToken = generateToken(financeUser);
  const messengerToken = generateToken(messengerUser);

  const activeMethods = dbPaymentMethodRepository.getActive(db);
  const bankMethod =
    activeMethods.find((m) => !/tunai|cash/i.test(String(m.nama_metode || ""))) || activeMethods[0];
  const cashMethod =
    activeMethods.find((m) => /tunai|cash/i.test(String(m.nama_metode || ""))) || activeMethods[0];
  assert.ok(bankMethod && cashMethod, "Active payment methods must exist");

  const svc = db.prepare("SELECT id, nama_layanan FROM services WHERE status_aktif = 1 LIMIT 1").get() as any;
  const serviceId = svc?.id || "svc-perp-1th";
  const layananName = svc?.nama_layanan || "Perpanjangan 1 Tahun";

  const publicAddress = {
    kota: "Jakarta Timur",
    kecamatan: "Matraman",
    kelurahan: "Pisangan Baru",
    detail: "Jl. Test AutoVerif No. 10",
    rtRw: "001/002",
    nomor: "10",
    landmark: "Seberang Taman",
  };

  t.after(() => {
    server.close();
  });

  // 1. Buat Order internal dengan DP
  await t.test("1. Buat Order internal dengan DP otomatis TERVERIFIKASI & Kas Kantor Debit 1x", async () => {
    const res = await fetch(`${baseUrl}/api/orders`, {
      method: "POST",
      headers: { "Content-Type": "application/json", Authorization: `Bearer ${adminToken}` },
      body: JSON.stringify({
        customer: "Test1 BuatOrder DP",
        namaPemilik: "Pemilik Test1",
        nomorHP: "081200010001",
        serviceId,
        layanan: layananName,
        nopol: "B 1001 BRV",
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
    assert.strictEqual(res.status, 201);
    const body = (await res.json()) as any;
    const orderNo = body.data.orderNo as string;

    const dbOrd = dbOrderRepository.getByOrderNo(orderNo)!;
    const dbInv = dbFinanceRepository.getInvoiceByOrderNo(orderNo)!;
    const pays = dbFinanceRepository.getPaymentsByOrderNo(orderNo);
    const kasRows = db.prepare("SELECT * FROM kas_kantor WHERE order_no = ? AND debit > 0").all(orderNo) as any[];
    const rawOrdRow = db.prepare("SELECT payment_status FROM orders WHERE order_no = ?").get(orderNo) as any;

    assert.strictEqual(dbOrd.payment.isPaymentVerified, true);
    assert.strictEqual(dbOrd.payment.dibayar, 500000);
    assert.strictEqual(dbOrd.payment.kurang, 1000000);
    assert.strictEqual(dbOrd.payment.statusPembayaran, "Kurang Bayar");
    assert.strictEqual(rawOrdRow.payment_status, "Kurang Bayar");
    assert.strictEqual(pays.length, 1);
    assert.strictEqual(pays[0].status_verifikasi, "TERVERIFIKASI");
    assert.ok(pays[0].verified_by && pays[0].verified_at, "verified_by & verified_at must be populated");
    assert.strictEqual(kasRows.length, 1);
    assert.strictEqual(Number(kasRows[0].debit), 500000);
    assert.strictEqual(pays[0].kas_kantor_id, kasRows[0].id);
    assert.strictEqual(dbInv.dibayar, 500000);
    assert.strictEqual((dbInv as any).pendingPaid, 0);
    assert.strictEqual(dbInv.sisa, 1000000);
    assert.strictEqual(dbInv.status, "PARTIAL");
  });

  // 2. Buat Order internal tanpa pembayaran
  await t.test("2. Buat Order internal tanpa pembayaran tidak membuat payment/Kas Debit palsu & status tetap Belum Lunas", async () => {
    const res = await fetch(`${baseUrl}/api/orders`, {
      method: "POST",
      headers: { "Content-Type": "application/json", Authorization: `Bearer ${adminToken}` },
      body: JSON.stringify({
        customer: "Test2 BuatOrder Zero",
        namaPemilik: "Pemilik Test2",
        nomorHP: "081200010002",
        serviceId,
        layanan: layananName,
        nopol: "B 1002 BRV",
        wilayahSamsatAsal: "Jakarta Timur",
        biayaSamsat: 700000,
        biayaJasa: 300000,
        totalEstimasi: 1000000,
        payment: {
          tipePembayaran: "Bayar di Akhir",
          statusPembayaran: "Lunas", // attempted contradictory status must be rejected/overridden
          totalBiaya: 1000000,
          nominalDibayarAwal: 0,
        },
      }),
    });
    assert.strictEqual(res.status, 201);
    const orderNo = ((await res.json()) as any).data.orderNo as string;

    const dbOrd = dbOrderRepository.getByOrderNo(orderNo)!;
    const dbInv = dbFinanceRepository.getInvoiceByOrderNo(orderNo)!;
    const pays = dbFinanceRepository.getPaymentsByOrderNo(orderNo);
    const kasRows = db.prepare("SELECT * FROM kas_kantor WHERE order_no = ?").all(orderNo) as any[];
    const rawOrdRow = db.prepare("SELECT payment_status FROM orders WHERE order_no = ?").get(orderNo) as any;

    assert.strictEqual(dbOrd.payment.isPaymentVerified, false);
    assert.strictEqual(dbOrd.payment.dibayar, 0);
    assert.strictEqual(dbOrd.payment.statusPembayaran, "Belum Lunas");
    assert.strictEqual(rawOrdRow.payment_status, "Belum Lunas");
    assert.strictEqual(dbInv.status, "UNPAID");
    assert.strictEqual(dbInv.dibayar, 0);
    assert.strictEqual(dbInv.sisa, 1000000);
    assert.strictEqual(dbInv.profit, 0);
    assert.strictEqual(pays.length, 0);
    assert.strictEqual(kasRows.length, 0);
  });

  // 3. Buat Order internal dengan pembayaran lunas
  await t.test("3. Buat Order internal dengan pembayaran lunas langsung PAID/Lunas, TERVERIFIKASI & profit REALIZED", async () => {
    const res = await fetch(`${baseUrl}/api/orders`, {
      method: "POST",
      headers: { "Content-Type": "application/json", Authorization: `Bearer ${adminToken}` },
      body: JSON.stringify({
        customer: "Test3 BuatOrder Lunas",
        namaPemilik: "Pemilik Test3",
        nomorHP: "081200010003",
        serviceId,
        layanan: layananName,
        nopol: "B 1003 BRV",
        wilayahSamsatAsal: "Jakarta Timur",
        biayaSamsat: 800000,
        biayaJasa: 400000,
        totalEstimasi: 1200000,
        payment: {
          tipePembayaran: "Bayar di Awal",
          paymentMethodId: cashMethod.id,
          metodePembayaran: cashMethod.nama_metode,
          totalBiaya: 1200000,
          nominalDibayarAwal: 1200000,
        },
      }),
    });
    assert.strictEqual(res.status, 201);
    const orderNo = ((await res.json()) as any).data.orderNo as string;

    const dbOrd = dbOrderRepository.getByOrderNo(orderNo)!;
    const dbInv = dbFinanceRepository.getInvoiceByOrderNo(orderNo)!;
    const pays = dbFinanceRepository.getPaymentsByOrderNo(orderNo);
    const kasRows = db.prepare("SELECT * FROM kas_kantor WHERE order_no = ? AND debit > 0").all(orderNo) as any[];

    assert.strictEqual(dbOrd.payment.isPaymentVerified, true);
    assert.strictEqual(dbOrd.payment.statusPembayaran, "Lunas");
    assert.strictEqual(dbInv.status, "PAID");
    assert.strictEqual(dbInv.dibayar, 1200000);
    assert.strictEqual(dbInv.sisa, 0);
    assert.strictEqual(dbInv.profit, 400000);
    assert.strictEqual(dbInv.profitStatus, "REALIZED");
    assert.strictEqual(pays.length, 1);
    assert.strictEqual(pays[0].status_verifikasi, "TERVERIFIKASI");
    assert.strictEqual(kasRows.length, 1);
    assert.strictEqual(Number(kasRows[0].debit), 1200000);
  });

  // 4. Tambah Data Penjualan dengan pembayaran
  await t.test("4. Tambah Data Penjualan dengan pembayaran otomatis TERVERIFIKASI & tersinkron", async () => {
    const res = await fetch(`${baseUrl}/api/finance/penjualan`, {
      method: "POST",
      headers: { "Content-Type": "application/json", Authorization: `Bearer ${financeToken}` },
      body: JSON.stringify({
        customer: "Test4 Sales Paid",
        namaPemilik: "Pemilik Test4",
        nomorHP: "081200010004",
        serviceId,
        layanan: layananName,
        nopol: "B 1004 BRV",
        wilayahSamsatAsal: "Jakarta Timur",
        biayaSamsat: 600000,
        biayaJasa: 300000,
        totalEstimasi: 900000,
        uangMasuk: 900000,
        paymentMethodIdMasuk: bankMethod.id,
        metodePembayaranMasuk: bankMethod.nama_metode,
        tanggalUangMasuk: "2026-11-25",
      }),
    });
    assert.strictEqual(res.status, 201);
    const orderNo = ((await res.json()) as any).data.orderNo as string;
    const dbOrd = dbOrderRepository.getByOrderNo(orderNo)!;
    const dbInv = dbFinanceRepository.getInvoiceByOrderNo(orderNo)!;
    const pays = dbFinanceRepository.getPaymentsByOrderNo(orderNo);
    const kasRows = db.prepare("SELECT * FROM kas_kantor WHERE order_no = ? AND debit > 0").all(orderNo) as any[];

    assert.strictEqual(dbOrd.payment.isPaymentVerified, true);
    assert.strictEqual(dbOrd.payment.statusPembayaran, "Lunas");
    assert.strictEqual(dbInv.status, "PAID");
    assert.strictEqual(dbInv.dibayar, 900000);
    assert.strictEqual(dbInv.profit, 300000);
    assert.strictEqual(pays.length, 1);
    assert.strictEqual(pays[0].status_verifikasi, "TERVERIFIKASI");
    assert.strictEqual(kasRows.length, 1);
  });

  // 5. Tambah Data Penjualan tanpa pembayaran
  await t.test("5. Tambah Data Penjualan tanpa pembayaran tidak menjadi Lunas & nol Kas Debit", async () => {
    const res = await fetch(`${baseUrl}/api/finance/penjualan`, {
      method: "POST",
      headers: { "Content-Type": "application/json", Authorization: `Bearer ${financeToken}` },
      body: JSON.stringify({
        customer: "Test5 Sales Zero",
        namaPemilik: "Pemilik Test5",
        nomorHP: "081200010005",
        serviceId,
        layanan: layananName,
        nopol: "B 1005 BRV",
        wilayahSamsatAsal: "Jakarta Timur",
        biayaSamsat: 500000,
        biayaJasa: 250000,
        totalEstimasi: 750000,
        uangMasuk: 0,
        statusPembayaran: "Lunas",
      }),
    });
    assert.strictEqual(res.status, 201);
    const orderNo = ((await res.json()) as any).data.orderNo as string;
    const dbOrd = dbOrderRepository.getByOrderNo(orderNo)!;
    const dbInv = dbFinanceRepository.getInvoiceByOrderNo(orderNo)!;
    const pays = dbFinanceRepository.getPaymentsByOrderNo(orderNo);
    const kasRows = db.prepare("SELECT * FROM kas_kantor WHERE order_no = ?").all(orderNo) as any[];

    assert.strictEqual(dbOrd.payment.isPaymentVerified, false);
    assert.strictEqual(dbOrd.payment.statusPembayaran, "Belum Lunas");
    assert.strictEqual(dbInv.status, "UNPAID");
    assert.strictEqual(dbInv.dibayar, 0);
    assert.strictEqual(pays.length, 0);
    assert.strictEqual(kasRows.length, 0);
  });

  // 6 & 7. Pembayaran parsial & Pembayaran lanjutan sampai lunas (HTTP Finance endpoint TANPA autoVerify flag di body)
  await t.test("6 & 7. Pembayaran parsial lalu pembayaran lanjutan sampai lunas melalui Finance otomatis TERVERIFIKASI", async () => {
    const createRes = await fetch(`${baseUrl}/api/orders`, {
      method: "POST",
      headers: { "Content-Type": "application/json", Authorization: `Bearer ${adminToken}` },
      body: JSON.stringify({
        customer: "Test67 Staged Settlement",
        namaPemilik: "Pemilik Test67",
        nomorHP: "081200010067",
        serviceId,
        layanan: layananName,
        nopol: "B 1067 BRV",
        wilayahSamsatAsal: "Jakarta Timur",
        biayaSamsat: 700000,
        biayaJasa: 300000,
        totalEstimasi: 1000000,
        payment: { tipePembayaran: "Bayar di Akhir", totalBiaya: 1000000, nominalDibayarAwal: 0 },
      }),
    });
    assert.strictEqual(createRes.status, 201);
    const orderNo = ((await createRes.json()) as any).data.orderNo as string;
    const inv = dbFinanceRepository.getInvoiceByOrderNo(orderNo)!;

    // Lolos Stage 5 & 6 agar eligible untuk pembayaran Finance
    dbOrderRepository.updateOrder(orderNo, {
      currentStep: 7,
      isVerified: true,
      stage5CostVerified: true,
      finalCost: 1000000,
      approvedBySpv: true,
    });

    // Unauthorized messenger mencoba hit Finance pay -> 403
    const msgPayRes = await fetch(`${baseUrl}/api/finance/invoices/${inv.id}/pay`, {
      method: "POST",
      headers: { "Content-Type": "application/json", Authorization: `Bearer ${messengerToken}` },
      body: JSON.stringify({ amount: 400000, paymentMethodId: bankMethod.id, metodePembayaran: bankMethod.nama_metode }),
    });
    assert.strictEqual(msgPayRes.status, 403);

    // 6) Pembayaran parsial Rp 400.000 (TANPA mengirim autoVerify flag, bahkan mencoba autoVerify: false diabaikan endpoint resmi Finance)
    const pay1Res = await fetch(`${baseUrl}/api/finance/invoices/${inv.id}/pay`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${financeToken}`,
        "Idempotency-Key": `pay67-p1-${Date.now()}`,
      },
      body: JSON.stringify({
        amount: 400000,
        details: {
          paymentMethodId: bankMethod.id,
          metodePembayaran: bankMethod.nama_metode,
          autoVerify: false,
          catatan: "Cicilan 1 Finance",
        },
      }),
    });
    assert.strictEqual(pay1Res.status, 200);
    const invMid = dbFinanceRepository.getInvoiceById(inv.id)!;
    const ordMid = dbOrderRepository.getByOrderNo(orderNo)!;
    const paysMid = dbFinanceRepository.getPaymentsByOrderNo(orderNo);
    assert.strictEqual(invMid.status, "PARTIAL");
    assert.strictEqual(invMid.dibayar, 400000);
    assert.strictEqual((invMid as any).pendingPaid, 0);
    assert.strictEqual(invMid.sisa, 600000);
    assert.strictEqual(ordMid.payment.statusPembayaran, "Kurang Bayar");
    assert.strictEqual(ordMid.payment.isPaymentVerified, true);
    assert.strictEqual(paysMid.length, 1);
    assert.strictEqual(paysMid[0].status_verifikasi, "TERVERIFIKASI");

    // 7) Pembayaran lanjutan Rp 600.000 sampai Lunas
    const pay2Res = await fetch(`${baseUrl}/api/finance/invoices/${inv.id}/pay`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${financeToken}`,
        "Idempotency-Key": `pay67-p2-${Date.now()}`,
      },
      body: JSON.stringify({
        amount: 600000,
        details: {
          paymentMethodId: cashMethod.id,
          metodePembayaran: cashMethod.nama_metode,
          catatan: "Pelunasan Finance",
        },
      }),
    });
    assert.strictEqual(pay2Res.status, 200);
    const invFull = dbFinanceRepository.getInvoiceById(inv.id)!;
    const ordFull = dbOrderRepository.getByOrderNo(orderNo)!;
    const kasFull = db.prepare("SELECT * FROM kas_kantor WHERE order_no = ? AND debit > 0").all(orderNo) as any[];
    assert.strictEqual(invFull.status, "PAID");
    assert.strictEqual(invFull.dibayar, 1000000);
    assert.strictEqual(invFull.sisa, 0);
    assert.strictEqual(invFull.profit, 300000);
    assert.strictEqual(invFull.profitStatus, "REALIZED");
    assert.strictEqual(ordFull.payment.statusPembayaran, "Lunas");
    assert.strictEqual(kasFull.length, 2);
    assert.strictEqual(kasFull.reduce((s, r) => s + Number(r.debit), 0), 1000000);
  });

  // 8. Overpayment
  await t.test("8. Overpayment menghasilkan status OVERPAID / Kelebihan Bayar, refundStatus PENDING & tidak menggembungkan profit", async () => {
    const createRes = await fetch(`${baseUrl}/api/orders`, {
      method: "POST",
      headers: { "Content-Type": "application/json", Authorization: `Bearer ${adminToken}` },
      body: JSON.stringify({
        customer: "Test8 Overpayment",
        namaPemilik: "Pemilik Test8",
        nomorHP: "081200010008",
        serviceId,
        layanan: layananName,
        nopol: "B 1008 BRV",
        wilayahSamsatAsal: "Jakarta Timur",
        biayaSamsat: 500000,
        biayaJasa: 200000,
        totalEstimasi: 700000,
        payment: { tipePembayaran: "Bayar di Akhir", totalBiaya: 700000, nominalDibayarAwal: 0 },
      }),
    });
    assert.strictEqual(createRes.status, 201);
    const orderNo = ((await createRes.json()) as any).data.orderNo as string;
    const inv = dbFinanceRepository.getInvoiceByOrderNo(orderNo)!;
    dbOrderRepository.updateOrder(orderNo, {
      currentStep: 7,
      isVerified: true,
      stage5CostVerified: true,
      finalCost: 700000,
      approvedBySpv: true,
    });

    const overRes = await fetch(`${baseUrl}/api/finance/invoices/${inv.id}/pay`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${financeToken}`,
        "Idempotency-Key": `pay8-over-${Date.now()}`,
      },
      body: JSON.stringify({
        amount: 950000,
        details: { paymentMethodId: bankMethod.id, metodePembayaran: bankMethod.nama_metode },
      }),
    });
    assert.strictEqual(overRes.status, 200);
    const invOver = dbFinanceRepository.getInvoiceById(inv.id)!;
    const ordOver = dbOrderRepository.getByOrderNo(orderNo)!;
    const rawOrdOver = db.prepare("SELECT payment_status FROM orders WHERE order_no = ?").get(orderNo) as any;

    assert.strictEqual(invOver.status, "OVERPAID");
    assert.strictEqual(invOver.dibayar, 950000);
    assert.strictEqual(invOver.sisa, 0);
    assert.strictEqual(invOver.overpayment, 250000);
    assert.strictEqual(invOver.settlementCondition, "OVERPAID");
    assert.strictEqual(invOver.refundStatus, "PENDING");
    assert.strictEqual(invOver.profit, 200000, "Profit must cap at recognized revenue minus COGS (never include overpayment)");
    assert.strictEqual(ordOver.payment.statusPembayaran, "Kelebihan Bayar");
    assert.strictEqual(rawOrdOver.payment_status, "Kelebihan Bayar");
  });

  // 9. Duplicate request dan idempotency
  await t.test("9. Duplicate request dengan Idempotency-Key tidak membuat pembayaran atau Kas Debit ganda", async () => {
    const orderIdem = `idem-ord9-${Date.now()}`;
    const orderBody = {
      customer: "Test9 Idem",
      namaPemilik: "Pemilik Test9",
      nomorHP: "081200010009",
      serviceId,
      layanan: layananName,
      nopol: "B 1009 BRV",
      wilayahSamsatAsal: "Jakarta Timur",
      biayaSamsat: 600000,
      biayaJasa: 300000,
      totalEstimasi: 900000,
      payment: {
        tipePembayaran: "Bayar di Awal",
        paymentMethodId: bankMethod.id,
        metodePembayaran: bankMethod.nama_metode,
        totalBiaya: 900000,
        nominalDibayarAwal: 300000,
      },
    };
    const r1 = await fetch(`${baseUrl}/api/orders`, {
      method: "POST",
      headers: { "Content-Type": "application/json", Authorization: `Bearer ${adminToken}`, "X-Idempotency-Key": orderIdem },
      body: JSON.stringify(orderBody),
    });
    const r2 = await fetch(`${baseUrl}/api/orders`, {
      method: "POST",
      headers: { "Content-Type": "application/json", Authorization: `Bearer ${adminToken}`, "X-Idempotency-Key": orderIdem },
      body: JSON.stringify(orderBody),
    });
    assert.strictEqual(r1.status, 201);
    assert.strictEqual(r2.status, 200);
    const ordNo = ((await r1.json()) as any).data.orderNo as string;
    assert.strictEqual(((await r2.json()) as any).data.orderNo, ordNo);
    assert.strictEqual(dbFinanceRepository.getPaymentsByOrderNo(ordNo).length, 1);
    assert.strictEqual((db.prepare("SELECT COUNT(*) as c FROM kas_kantor WHERE order_no = ?").get(ordNo) as any).c, 1);

    const inv = dbFinanceRepository.getInvoiceByOrderNo(ordNo)!;
    dbOrderRepository.updateOrder(ordNo, { currentStep: 7, isVerified: true, stage5CostVerified: true, finalCost: 900000, approvedBySpv: true });

    const payIdem = `idem-pay9-${Date.now()}`;
    const p1 = await fetch(`${baseUrl}/api/finance/invoices/${inv.id}/pay`, {
      method: "POST",
      headers: { "Content-Type": "application/json", Authorization: `Bearer ${financeToken}`, "Idempotency-Key": payIdem },
      body: JSON.stringify({ amount: 200000, details: { paymentMethodId: cashMethod.id, metodePembayaran: cashMethod.nama_metode } }),
    });
    const p2 = await fetch(`${baseUrl}/api/finance/invoices/${inv.id}/pay`, {
      method: "POST",
      headers: { "Content-Type": "application/json", Authorization: `Bearer ${financeToken}`, "Idempotency-Key": payIdem },
      body: JSON.stringify({ amount: 200000, details: { paymentMethodId: cashMethod.id, metodePembayaran: cashMethod.nama_metode } }),
    });
    const pConflict = await fetch(`${baseUrl}/api/finance/invoices/${inv.id}/pay`, {
      method: "POST",
      headers: { "Content-Type": "application/json", Authorization: `Bearer ${financeToken}`, "Idempotency-Key": payIdem },
      body: JSON.stringify({ amount: 250000, details: { paymentMethodId: cashMethod.id, metodePembayaran: cashMethod.nama_metode } }),
    });
    assert.strictEqual(p1.status, 200);
    assert.strictEqual(p2.status, 200);
    assert.strictEqual(pConflict.status, 409);
    const invAfterDup = dbFinanceRepository.getInvoiceById(inv.id)!;
    assert.strictEqual(invAfterDup.dibayar, 500000);
    assert.strictEqual(dbFinanceRepository.getPaymentsByOrderNo(ordNo).length, 2);
    assert.strictEqual((db.prepare("SELECT COUNT(*) as c FROM kas_kantor WHERE order_no = ? AND debit > 0").get(ordNo) as any).c, 2);
  });

  // 10. Dua request pembayaran yang bersamaan
  await t.test("10. Dua request pembayaran bersamaan hanya menerima satu pelunasan & menolak yang kedua", async () => {
    const createRes = await fetch(`${baseUrl}/api/orders`, {
      method: "POST",
      headers: { "Content-Type": "application/json", Authorization: `Bearer ${adminToken}` },
      body: JSON.stringify({
        customer: "Test10 Concurrent Pay",
        namaPemilik: "Pemilik Test10",
        nomorHP: "081200010010",
        serviceId,
        layanan: layananName,
        nopol: "B 1010 BRV",
        wilayahSamsatAsal: "Jakarta Timur",
        biayaSamsat: 400000,
        biayaJasa: 200000,
        totalEstimasi: 600000,
        payment: { tipePembayaran: "Bayar di Akhir", totalBiaya: 600000, nominalDibayarAwal: 0 },
      }),
    });
    assert.strictEqual(createRes.status, 201);
    const orderNo = ((await createRes.json()) as any).data.orderNo as string;
    const inv = dbFinanceRepository.getInvoiceByOrderNo(orderNo)!;
    dbOrderRepository.updateOrder(orderNo, { currentStep: 7, isVerified: true, stage5CostVerified: true, finalCost: 600000, approvedBySpv: true });

    const [resA, resB] = await Promise.all([
      fetch(`${baseUrl}/api/finance/invoices/${inv.id}/pay`, {
        method: "POST",
        headers: { "Content-Type": "application/json", Authorization: `Bearer ${financeToken}`, "Idempotency-Key": `conc-a-${Date.now()}` },
        body: JSON.stringify({ amount: 600000, details: { paymentMethodId: bankMethod.id, metodePembayaran: bankMethod.nama_metode } }),
      }),
      fetch(`${baseUrl}/api/finance/invoices/${inv.id}/pay`, {
        method: "POST",
        headers: { "Content-Type": "application/json", Authorization: `Bearer ${financeToken}`, "Idempotency-Key": `conc-b-${Date.now()}` },
        body: JSON.stringify({ amount: 600000, details: { paymentMethodId: bankMethod.id, metodePembayaran: bankMethod.nama_metode } }),
      }),
    ]);

    const statuses = [resA.status, resB.status].sort((a, b) => a - b);
    assert.deepStrictEqual(statuses, [200, 400], "Exactly one concurrent request succeeds (200) and the second rejects (400 INVOICE_ALREADY_PAID)");
    const invAfter = dbFinanceRepository.getInvoiceById(inv.id)!;
    assert.strictEqual(invAfter.dibayar, 600000);
    assert.strictEqual(invAfter.overpayment, 0);
    assert.strictEqual(invAfter.status, "PAID");
    assert.strictEqual((db.prepare("SELECT COUNT(*) as c FROM kas_kantor WHERE order_no = ? AND debit > 0").get(orderNo) as any).c, 1);
  });

  // 11 & 12 & 13. Customer Web tetap pending, upload bukti nol kas, forged isPaymentVerified ditolak 403
  await t.test("11, 12 & 13. Customer Web tetap pending, upload bukti tanpa Kas Debit & payload isPaymentVerified:true ditolak 403", async () => {
    // 13) Forged payload ditolak 403 tanpa mutasi DB
    const countsBefore = {
      orders: (db.prepare("SELECT COUNT(*) as c FROM orders").get() as any).c,
      pays: (db.prepare("SELECT COUNT(*) as c FROM invoice_payments").get() as any).c,
      kas: (db.prepare("SELECT COUNT(*) as c FROM kas_kantor").get() as any).c,
    };
    const forgedRes = await fetch(`${baseUrl}/api/v1/public/orders`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        customer: "Attacker Web BR",
        namaPemilik: "Attacker",
        nomorHP: "081200010013",
        serviceId,
        layanan: layananName,
        nopol: "B 1013 BRV",
        jenisKendaraan: "Mobil",
        wilayahSamsatAsal: "Jakarta Timur",
        samsatAsalId: "samsat-jakarta-timur",
        metodeLayanan: "Antar Jemput",
        alamatPenjemputan: publicAddress,
        tipePembayaran: "Bayar di Awal",
        paymentMethodId: bankMethod.id,
        nominalDibayarAwal: 300000,
        isPaymentVerified: true,
      }),
    });
    assert.strictEqual(forgedRes.status, 403);
    assert.strictEqual((db.prepare("SELECT COUNT(*) as c FROM orders").get() as any).c, countsBefore.orders);
    assert.strictEqual((db.prepare("SELECT COUNT(*) as c FROM invoice_payments").get() as any).c, countsBefore.pays);
    assert.strictEqual((db.prepare("SELECT COUNT(*) as c FROM kas_kantor").get() as any).c, countsBefore.kas);

    // 11 & 12) Multipart upload bukti + nominal tetap MENUNGGU_VERIFIKASI & 0 Kas Debit
    const mp = buildMultipart(
      [
        { name: "customer", value: "Test11 Web Pending" },
        { name: "namaPemilik", value: "Pemilik Web Pending" },
        { name: "nomorHP", value: "081200010011" },
        { name: "serviceId", value: serviceId },
        { name: "layanan", value: layananName },
        { name: "nopol", value: "B 1011 BRV" },
        { name: "jenisKendaraan", value: "Mobil" },
        { name: "wilayahSamsatAsal", value: "Jakarta Timur" },
        { name: "samsatAsalId", value: "samsat-jakarta-timur" },
        { name: "metodeLayanan", value: "Antar Jemput" },
        { name: "alamatPenjemputan", value: JSON.stringify(publicAddress) },
        { name: "tipePembayaran", value: "Bayar di Awal" },
        { name: "paymentMethodId", value: bankMethod.id },
        { name: "nominalDibayarAwal", value: "250000" },
        { name: "documentSlots", value: JSON.stringify([{ key: "bukti_pembayaran", label: "Bukti Pembayaran" }]) },
        { name: "clientRequestId", value: `web11-${Date.now()}` },
      ],
      [{ name: "files", filename: "bukti_web.jpg", mime: "image/jpeg", content: VALID_JPEG_BUFFER }]
    );

    const webRes = await fetch(`${baseUrl}/api/v1/public/orders`, {
      method: "POST",
      headers: { "Content-Type": mp.contentType },
      body: mp.body,
    });
    assert.strictEqual(webRes.status, 201);
    const webJson = (await webRes.json()) as any;
    const webOrdNo = webJson.data.orderNo as string;

    const webOrd = dbOrderRepository.getByOrderNo(webOrdNo)!;
    const webInv = dbFinanceRepository.getInvoiceByOrderNo(webOrdNo)!;
    const webPays = dbFinanceRepository.getPaymentsByOrderNo(webOrdNo);
    const webKas = db.prepare("SELECT * FROM kas_kantor WHERE order_no = ?").all(webOrdNo) as any[];

    assert.strictEqual(webJson.data.isPaymentVerified, false);
    assert.strictEqual(webOrd.payment.isPaymentVerified, false);
    assert.strictEqual(webOrd.payment.dibayar, 0);
    assert.strictEqual(webInv.dibayar, 0);
    assert.strictEqual((webInv as any).pendingPaid, 250000);
    assert.strictEqual(webInv.profit, 0);
    assert.strictEqual(webPays.length, 1);
    assert.strictEqual(webPays[0].status_verifikasi, "MENUNGGU_VERIFIKASI");
    assert.strictEqual(webPays[0].kas_kantor_id, null);
    assert.strictEqual(webKas.length, 0);

    // Kedua jalur verifikasi Finance (verifyInvoicePaymentAtomic via HTTP /verify-payment) memverifikasi DP Customer Web secara sah
    const verifHttp = await fetch(
      `${baseUrl}/api/finance/invoices/${encodeURIComponent(webInv.invoiceNo!)}/verify-payment`,
      {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${financeToken}`,
          "X-Idempotency-Key": crypto.randomUUID(),
        },
        body: JSON.stringify({ paymentId: webPays[0].payment_id }),
      }
    );
    assert.strictEqual(verifHttp.status, 200, `Customer Web payment can be verified via atomic invoice verify endpoint, got ${verifHttp.status}: ${JSON.stringify(await verifHttp.clone().json().catch(() => null))}`);
    const webInvAfter = dbFinanceRepository.getInvoiceByOrderNo(webOrdNo)!;
    assert.strictEqual(webInvAfter.dibayar, 250000);
    assert.strictEqual((webInvAfter as any).pendingPaid, 0);
    assert.strictEqual(webInvAfter.status, "PARTIAL");
    assert.strictEqual((db.prepare("SELECT COUNT(*) as c FROM kas_kantor WHERE order_no = ? AND debit > 0").get(webOrdNo) as any).c, 1);
  });

  // 14. Konsistensi seluruh tabel & Invoice Draft alignment setelah transaksi & verifyOrderCost
  await t.test("14. Invoice Draft DP langsung TERVERIFIKASI dengan profit tertahan, lalu verifyOrderCost memicu sinkronisasi penuh & konsistensi semua tabel", async () => {
    const resDraft = await fetch(`${baseUrl}/api/orders`, {
      method: "POST",
      headers: { "Content-Type": "application/json", Authorization: `Bearer ${adminToken}` },
      body: JSON.stringify({
        customer: "Test14 Draft Sync",
        namaPemilik: "Pemilik Test14",
        nomorHP: "081200010014",
        serviceId,
        layanan: layananName,
        nopol: "B 1014 BRV",
        wilayahSamsatAsal: "Jakarta Timur",
        biayaSamsat: 0,
        biayaJasa: 300000,
        totalEstimasi: 1000000,
        completenessStatus: "PARTIAL_ESTIMATE",
        costSnapshot: {
          totalEstimasi: 1000000,
          biayaJasa: 300000,
          biayaSamsat: 0,
          completenessStatus: "PARTIAL_ESTIMATE",
          hasUnconfiguredTariff: true,
          breakdown: [{ name: "Pajak", amount: 0, status: "UNCONFIGURED", isEstimated: true }],
        },
        payment: {
          tipePembayaran: "Bayar di Awal",
          paymentMethodId: bankMethod.id,
          metodePembayaran: bankMethod.nama_metode,
          totalBiaya: 1000000,
          nominalDibayarAwal: 900000,
        },
      }),
    });
    assert.strictEqual(resDraft.status, 201);
    const orderNo = ((await resDraft.json()) as any).data.orderNo as string;

    const invDraft = dbFinanceRepository.getInvoiceByOrderNo(orderNo)!;
    const ordDraft = dbOrderRepository.getByOrderNo(orderNo)!;
    assert.strictEqual((invDraft as any).isDraftEstimate, true);
    assert.strictEqual(invDraft.dibayar, 900000);
    assert.strictEqual(invDraft.totalTagihan, 1000000, "Total tagihan tidak diubah otomatis tanpa verifikasi biaya");
    assert.strictEqual(invDraft.profit, 0, "DP pada draft estimate tidak mengakui profit sebelum biaya valid tersedia");
    assert.strictEqual(invDraft.profitStatus, "HOLD_COST_PENDING");

    // Kedua modul (Data Penjualan & Profit) sama-sama menampilkan profit = 0 saat HOLD_COST_PENDING
    const rowDraft = projectOrderToContractRow(ordDraft, invDraft, false);
    const profitRowDraft = financeService.getProfitList().find((r: any) => r.orderNo === orderNo)!;
    assert.strictEqual(rowDraft["Profit"], 0);
    assert.strictEqual(profitRowDraft.profit, 0);

    // Pelunasan lanjutan saat masih draft ditolak
    assert.throws(
      () =>
        financeService.recordPayment(
          invDraft.id,
          100000,
          { paymentMethodId: bankMethod.id, metodePembayaran: bankMethod.nama_metode, autoVerify: true },
          financeUser as any
        ),
      (err: any) => err?.code === "COST_VERIFICATION_REQUIRED"
    );

    // Konsistensi jalur kedua verification (verifyPayment) juga menolak verifikasi lanjutan di draft
    const dummyPendingId = `pay-${crypto.randomUUID()}`;
    dbFinanceRepository.recordInvoicePayment({
      paymentId: dummyPendingId,
      invoiceNo: invDraft.invoiceNo!,
      orderNo,
      nominal: 100000,
      metodePembayaran: bankMethod.nama_metode,
      metode_pembayaran_id: bankMethod.id,
      payment_method_snapshot: JSON.stringify({
        id: bankMethod.id,
        nama_metode: bankMethod.nama_metode,
        bank: bankMethod.bank || "BCA",
        nama_rekening: bankMethod.nama_rekening || "SUN89",
        nomor_rekening: bankMethod.nomor_rekening || "123",
      }),
      tanggalBayar: "2026-11-25",
      statusVerifikasi: "MENUNGGU_VERIFIKASI",
    });
    assert.throws(
      () =>
        verifyInvoicePaymentAtomic(
          dummyPendingId,
          invDraft.invoiceNo!,
          svpUser.userId,
          svpUser.role,
          crypto.randomUUID(),
          db
        ),
      (err: any) => err?.code === "INVOICE_IS_DRAFT"
    );
    assert.throws(
      () =>
        financeService.verifyPayment({
          orderNo,
          paymentId: dummyPendingId,
          confirmedAmount: 100000,
          proofPayload: { fileName: "b.jpg", fileUrl: "/uploads/b.jpg" },
          user: svpUser as any,
        }),
      (err: any) => err?.code === "INVOICE_IS_DRAFT"
    );
    // Void row uji pending agar bersih sebelum verifyOrderCost
    db.prepare("UPDATE invoice_payments SET is_void = 1, status_verifikasi = 'VOID' WHERE payment_id = ?").run(dummyPendingId);

    // Verify order cost final menurunkan total tagihan menjadi 800.000 -> DP 900.000 otomatis jadi OVERPAID 100.000!
    orderService.verifyOrderCost(
      orderNo,
      { finalBiayaSamsat: 500000, finalBiayaJasa: 300000, finalBiayaAntarJemput: 0, finalBiayaLainnya: 0, finalTotalBiaya: 800000 },
      svpUser as any
    );

    const invFinal = dbFinanceRepository.getInvoiceByOrderNo(orderNo)!;
    const ordFinal = dbOrderRepository.getByOrderNo(orderNo)!;
    const rawOrdFinal = db.prepare("SELECT payment_status FROM orders WHERE order_no = ?").get(orderNo) as any;
    const profitRowFinal = financeService.getProfitList().find((r: any) => r.orderNo === orderNo)!;
    const pnlFinal = financeService.getCanonicalLabaRugiSummary("all");

    assert.strictEqual((invFinal as any).isDraftEstimate, false);
    assert.strictEqual(invFinal.totalTagihan, 800000);
    assert.strictEqual(invFinal.dibayar, 900000);
    assert.strictEqual(invFinal.sisa, 0);
    assert.strictEqual(invFinal.overpayment, 100000);
    assert.strictEqual(invFinal.status, "OVERPAID");
    assert.strictEqual(invFinal.refundStatus, "PENDING");
    assert.strictEqual(invFinal.profit, 300000);
    assert.strictEqual(invFinal.profitStatus, "REALIZED");
    assert.strictEqual(ordFinal.payment.statusPembayaran, "Kelebihan Bayar");
    assert.strictEqual(rawOrdFinal.payment_status, "Kelebihan Bayar");
    assert.strictEqual(profitRowFinal.profit, 300000);
    assert.ok(pnlFinal.totalOverpayment >= 100000, "Total overpayment liability in Laba Rugi summary must include overpayment");
  });

  // 15. Rollback seluruh perubahan jika transaksi gagal
  await t.test("15. Rollback seluruh perubahan apabila transaksi createOrder atau recordPayment gagal di tengah jalan", () => {
    const snapshotCounts = () => ({
      orders: (db.prepare("SELECT COUNT(*) as c FROM orders").get() as any).c,
      invoices: (db.prepare("SELECT COUNT(*) as c FROM finance_invoices").get() as any).c,
      payments: (db.prepare("SELECT COUNT(*) as c FROM invoice_payments").get() as any).c,
      kas: (db.prepare("SELECT COUNT(*) as c FROM kas_kantor").get() as any).c,
    });

    const beforeOrderFail = snapshotCounts();
    // Paksa kegagalan atomik di tengah transaksi (trigger FK/constraint setelah write)
    db.exec(`
      CREATE TEMP TRIGGER fail_inv_insert_br BEFORE INSERT ON finance_invoices
      WHEN NEW.customer = 'Trigger Rollback Order'
      BEGIN
        SELECT RAISE(ABORT, 'SIMULATED_MID_TX_FAILURE');
      END;
    `);
    try {
      assert.throws(() => {
        orderService.createOrder(
          {
            customer: "Trigger Rollback Order",
            namaPemilik: "Rollback Owner",
            nomorHP: "081200010015",
            serviceId,
            layanan: layananName,
            nopol: "B 1015 BRV",
            wilayahSamsatAsal: "Jakarta Timur",
            biayaSamsat: 500000,
            biayaJasa: 200000,
            totalEstimasi: 700000,
            payment: {
              tipePembayaran: "Bayar di Awal",
              paymentMethodId: bankMethod.id,
              metodePembayaran: bankMethod.nama_metode,
              totalBiaya: 700000,
              nominalDibayarAwal: 700000,
            },
          },
          adminUser as any,
          `rollback-ord-${Date.now()}`,
          { enforcePaymentVerificationAuthority: true, allowBuatOrderAuthority: true, autoVerifyValidInitialPayment: true }
        );
      });
    } finally {
      db.exec("DROP TRIGGER IF EXISTS fail_inv_insert_br;");
    }
    assert.deepStrictEqual(snapshotCounts(), beforeOrderFail, "Failed createOrder must rollback orders, invoices, payments & kas");

    // Uji rollback pada recordPayment (gagal saat INSERT invoice_payments setelah addKasKantor Debit)
    const ordOk = orderService.createOrder(
      {
        customer: "Rollback Pay Target",
        namaPemilik: "Pemilik Rollback Pay",
        nomorHP: "081200010115",
        serviceId,
        layanan: layananName,
        nopol: "B 1115 BRV",
        wilayahSamsatAsal: "Jakarta Timur",
        biayaSamsat: 400000,
        biayaJasa: 200000,
        totalEstimasi: 600000,
        payment: { tipePembayaran: "Bayar di Akhir", totalBiaya: 600000, nominalDibayarAwal: 0 },
      },
      adminUser as any
    );
    const invOk = dbFinanceRepository.getInvoiceByOrderNo(ordOk.orderNo)!;
    dbOrderRepository.updateOrder(ordOk.orderNo, { currentStep: 7, isVerified: true, stage5CostVerified: true, finalCost: 600000, approvedBySpv: true });

    const beforePayFail = snapshotCounts();
    db.exec(`
      CREATE TEMP TRIGGER fail_pay_insert_br BEFORE INSERT ON invoice_payments
      WHEN NEW.order_no = '${ordOk.orderNo}'
      BEGIN
        SELECT RAISE(ABORT, 'SIMULATED_PAYMENT_TX_FAILURE');
      END;
    `);
    try {
      assert.throws(() => {
        financeService.recordPayment(
          invOk.id,
          300000,
          { paymentMethodId: bankMethod.id, metodePembayaran: bankMethod.nama_metode, autoVerify: true },
          financeUser as any
        );
      });
    } finally {
      db.exec("DROP TRIGGER IF EXISTS fail_pay_insert_br;");
    }
    assert.deepStrictEqual(snapshotCounts(), beforePayFail, "Failed recordPayment must rollback kas_kantor Debit added earlier in same tx");
    const invAfterFail = dbFinanceRepository.getInvoiceById(invOk.id)!;
    assert.strictEqual(invAfterFail.dibayar, 0);
    assert.strictEqual(invAfterFail.status, "UNPAID");
  });
});
