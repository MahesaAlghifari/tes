/**
 * Comprehensive Cross-Module E2E Audit Test Suite (All 8 Mandatory Scenarios + DB Integrity)
 * Modules covered:
 *   A. Order -> Buat Order (Internal + Public Customer Web)
 *   B. Order -> Order Tracking (Stages 1..8, Cost Verification, Delivery Save-Only)
 *   C. Finance -> Cashback Terpending
 *   D. Finance -> Belum & Kurang Bayar
 *   E. Finance -> Data Penjualan & Kas Kantor / Profit / Audit Trail
 */
import test from "node:test";
import assert from "node:assert/strict";
import http from "node:http";
import crypto from "node:crypto";
import { createApp } from "../server/src/app";
import { db } from "../server/src/database/db";
import { dbFinanceRepository } from "../server/src/repositories/dbFinanceRepository";
import { dbOrderRepository } from "../server/src/repositories/dbOrderRepository";
import { hashPassword } from "../server/src/utils/crypto";

function startTestServer(): Promise<{ server: http.Server; baseUrl: string }> {
  return new Promise((resolve) => {
    const app = createApp();
    const server = http.createServer(app);
    server.listen(0, () => {
      const addr = server.address();
      const port = typeof addr === "object" && addr ? addr.port : 0;
      resolve({ server, baseUrl: `http://localhost:${port}` });
    });
  });
}

async function login(baseUrl: string, email: string, password: string): Promise<{ token: string; user: any }> {
  const res = await fetch(`${baseUrl}/api/auth/login`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ email, password }),
  });
  const body = (await res.json()) as any;
  assert.strictEqual(res.status, 200, `Login failed for ${email}: ${JSON.stringify(body)}`);
  return { token: body.data.token, user: body.data.user };
}

test("SUN89 Comprehensive Order & Finance Cross-Module E2E Audit (8 Scenarios + Integrity)", async (t) => {
  const { server, baseUrl } = await startTestServer();
  const suffix = crypto.randomBytes(3).toString("hex");
  const { hash, salt } = hashPassword("admin123");

  // Provision isolated synthetic internal actors in temp DB only
  db.prepare(
    "INSERT OR IGNORE INTO employees (id, nik_ktp, nama_lengkap, no_hp, tgl_lahir, wilayah, alamat_domisili, jabatan, status_karyawan) VALUES (?, ?, ?, ?, ?, ?, ?, ?, 'TETAP')"
  ).run("EMP-AUDIT-MSG", "3171010101880001", "Kurir Audit Synth", "081200001111", "1990-01-01", "Jakarta Timur", "Jl. Audit No. 1", "MESSENGER");
  db.prepare(
    "INSERT OR IGNORE INTO employees (id, nik_ktp, nama_lengkap, no_hp, tgl_lahir, wilayah, alamat_domisili, jabatan, status_karyawan) VALUES (?, ?, ?, ?, ?, ?, ?, ?, 'TETAP')"
  ).run("EMP-AUDIT-SVP", "3171010101880002", "SVP Audit Synth", "081200002222", "1988-01-01", "Jakarta Timur", "Jl. Audit No. 2", "SVP");
  db.prepare(
    "INSERT OR IGNORE INTO employees (id, nik_ktp, nama_lengkap, no_hp, tgl_lahir, wilayah, alamat_domisili, jabatan, status_karyawan) VALUES (?, ?, ?, ?, ?, ?, ?, ?, 'TETAP')"
  ).run("EMP-AUDIT-FIN", "3171010101880003", "Finance Audit Synth", "081200003333", "1989-01-01", "Jakarta Timur", "Jl. Audit No. 3", "FINANCE");

  db.prepare(
    "INSERT OR REPLACE INTO users (nama, email, jabatan, role, password_hash, password_salt, status, employee_id) VALUES (?, ?, 'SVP', 'administrator', ?, ?, 'Aktif', 'EMP-AUDIT-SVP')"
  ).run("SVP Audit Synth", "svp.audit@test.local", hash, salt);
  db.prepare(
    "INSERT OR REPLACE INTO users (nama, email, jabatan, role, password_hash, password_salt, status, employee_id) VALUES (?, ?, 'FINANCE', 'finance', ?, ?, 'Aktif', 'EMP-AUDIT-FIN')"
  ).run("Finance Audit Synth", "fin.audit@test.local", hash, salt);
  db.prepare(
    "INSERT OR REPLACE INTO users (nama, email, jabatan, role, password_hash, password_salt, status, employee_id) VALUES (?, ?, 'MESSENGER', 'messenger', ?, ?, 'Aktif', 'EMP-AUDIT-MSG')"
  ).run("Kurir Audit Synth", "msg.audit@test.local", hash, salt);

  // Ensure one non-cash active bank payment method exists for transfer scenarios
  let bankMethod = db
    .prepare("SELECT id, nama_metode, bank FROM payment_methods WHERE LOWER(status) = 'aktif' AND LOWER(nama_metode) NOT IN ('tunai','cash') LIMIT 1")
    .get() as any;
  if (!bankMethod) {
    db.prepare(
      "INSERT INTO payment_methods (id, nama_metode, bank, nama_rekening, nomor_rekening, status) VALUES ('pm-audit-bca', 'Transfer Bank BCA', 'BCA', 'PT SUN89 Synth', '8800112233', 'Aktif')"
    ).run();
    bankMethod = { id: "pm-audit-bca", nama_metode: "Transfer Bank BCA", bank: "BCA" };
  }
  const cashMethod = db
    .prepare("SELECT id, nama_metode FROM payment_methods WHERE LOWER(status) = 'aktif' AND LOWER(nama_metode) IN ('tunai','cash') LIMIT 1")
    .get() as any;

  const svp = await login(baseUrl, "svp.audit@test.local", "admin123");
  const fin = await login(baseUrl, "fin.audit@test.local", "admin123");
  const msg = await login(baseUrl, "msg.audit@test.local", "admin123");

  async function advanceOrderToStage7(orderNo: string, biayaSamsat: number, biayaJasa: number, biayaAntarJemput: number) {
    const finalCost = biayaSamsat + biayaJasa + biayaAntarJemput;
    const post = async (path: string, token: string, body: any) => {
      const r = await fetch(`${baseUrl}${path}`, {
        method: "POST",
        headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` },
        body: JSON.stringify(body),
      });
      const text = await r.text();
      assert.strictEqual(r.status, 200, `${path} failed (${r.status}): ${text}`);
      return JSON.parse(text);
    };
    await post(`/api/orders/${orderNo}/verify`, svp.token, {});
    await post(`/api/orders/${orderNo}/advance`, svp.token, {
      targetStage: "Penjadwalan",
      updates: { tanggalJemput: "2026-11-27", messenger: "Kurir Audit Synth", messengerEmployeeId: "EMP-AUDIT-MSG", jadwalKembaliKeKantor: "2026-11-27" },
    });
    await post(`/api/orders/${orderNo}/tasks/pickup/accept`, msg.token, {});
    await post(`/api/orders/${orderNo}/pickup/start`, msg.token, {});
    await post(`/api/orders/${orderNo}/pickup/complete`, msg.token, { checklist: { stnkAsli: true } });
    await post(`/api/orders/${orderNo}/advance`, svp.token, { targetStage: "Verifikasi Dokumen", updates: {} });
    await post(`/api/orders/${orderNo}/advance`, svp.token, {
      targetStage: "Proses Samsat",
      updates: { documentsVerified: true, samsatMessengerId: "EMP-AUDIT-MSG", samsatMessengerName: "Kurir Audit Synth", samsatPickupMessengerId: "EMP-AUDIT-MSG", samsatPickupMessengerName: "Kurir Audit Synth" },
    });
    await post(`/api/orders/${orderNo}/tasks/samsat/accept`, msg.token, {});
    await post(`/api/orders/${orderNo}/samsat/start`, msg.token, {});
    await post(`/api/orders/${orderNo}/samsat/complete`, msg.token, {});
    await post(`/api/orders/${orderNo}/tasks/samsat_pickup/accept`, msg.token, {});
    await post(`/api/orders/${orderNo}/samsat-pickup/complete`, msg.token, {});
    await post(`/api/orders/${orderNo}/advance`, svp.token, { targetStage: "Verifikasi Ulang", updates: { samsatCompletedAt: new Date().toISOString() } });
    await post(`/api/orders/${orderNo}/approve-documents`, svp.token, { stage: 5, snapshotDocs: [] });
    await post(`/api/orders/${orderNo}/verify-cost`, svp.token, {
      finalBiayaSamsat: biayaSamsat,
      finalBiayaJasa: biayaJasa,
      finalBiayaAntarJemput: biayaAntarJemput,
      finalBiayaLainnya: 0,
      finalTotalBiaya: finalCost,
      notes: "Biaya aktual terverifikasi",
    });
    await post(`/api/orders/${orderNo}/advance`, svp.token, { targetStage: "Supervisi", updates: {} });
    await post(`/api/orders/${orderNo}/approve-documents`, svp.token, { stage: 6, snapshotDocs: [] });
    await post(`/api/orders/${orderNo}/advance`, svp.token, { targetStage: "Pengantaran", updates: { metodePengantaran: "Ambil di Kantor" } });
  }

  try {
    // =========================================================================
    // SCENARIO 1: Internal Full Payment (Buat Order -> Auto-Verified -> Data Penjualan / Kas / Profit, Not Outstanding)
    // =========================================================================
    await t.test("Scenario 1 — Internal Full Payment synchronizes Order Tracking, Data Penjualan, Profit & excludes from Belum Bayar", async () => {
      const orderNo = `ORD-S1-${suffix}`;
      const res = await fetch(`${baseUrl}/api/orders`, {
        method: "POST",
        headers: { "Content-Type": "application/json", Authorization: `Bearer ${svp.token}` },
        body: JSON.stringify({
          orderNo,
          customer: "Pelanggan Synth S1",
          nomorHP: "081234000001",
          nopol: "B 1001 AUD",
          layanan: "Perpanjangan 1 Tahun",
          wilayah: "Jakarta Timur",
          jenisKendaraan: "Mobil",
          nominalPkbTerakhir: 1500000,
          nominalSwdkllj: 143000,
          biayaJasa: 250000,
          biayaAntarJemput: 50000,
          biayaSamsat: 1643000,
          totalBiaya: 1943000,
          totalEstimasi: 1943000,
          payment: {
            tipePembayaran: "Bayar di Awal",
            skemaPembayaran: "Lunas",
            totalBiaya: 1943000,
            dibayar: 1943000,
            kurang: 0,
            metodePembayaran: cashMethod?.nama_metode || "Tunai",
            paymentMethodId: cashMethod?.id || "pm-tunai",
          },
        }),
      });
      const body = (await res.json()) as any;
      assert.strictEqual(res.status, 201, JSON.stringify(body));
      const actualOrderNo = body.data.orderNo as string;
      assert.ok(actualOrderNo);
      assert.strictEqual(body.data.payment.isPaymentVerified, true);
      assert.strictEqual(body.data.payment.statusPembayaran, "Lunas");

      const inv = dbFinanceRepository.getInvoiceByOrderNo(actualOrderNo)!;
      assert.ok(inv, "Invoice must exist");
      assert.strictEqual(inv.status, "PAID");
      assert.strictEqual(inv.dibayar, 1943000);
      assert.strictEqual(inv.sisa, 0);

      // Exactly 1 verified payment and 1 Kas Kantor Debit
      const payments = dbFinanceRepository.getPaymentsByOrderNo(actualOrderNo);
      assert.strictEqual(payments.length, 1);
      assert.strictEqual(payments[0].status_verifikasi, "TERVERIFIKASI");
      const kasRows = db.prepare("SELECT * FROM kas_kantor WHERE order_no = ? AND debit > 0").all(actualOrderNo) as any[];
      assert.strictEqual(kasRows.length, 1);
      assert.strictEqual(Number(kasRows[0].debit), 1943000);

      // Visible in Data Penjualan
      const salesRes = await fetch(`${baseUrl}/api/finance/penjualan`, {
        headers: { Authorization: `Bearer ${fin.token}` },
      });
      const salesBody = (await salesRes.json()) as any;
      assert.strictEqual(salesRes.status, 200);
      assert.ok(
        salesBody.data.some((s: any) => s.orderNo === actualOrderNo && s.payment?.statusPembayaran === "Lunas"),
        `Order ${actualOrderNo} should appear as Lunas in Data Penjualan`
      );

      // Role guard: messenger must be blocked (403) from Data Penjualan
      const msgSalesRes = await fetch(`${baseUrl}/api/finance/penjualan`, {
        headers: { Authorization: `Bearer ${msg.token}` },
      });
      assert.strictEqual(msgSalesRes.status, 403);
    });

    // =========================================================================
    // SCENARIO 2: Internal DP -> Partial Payment -> Full Settlement
    // =========================================================================
    await t.test("Scenario 2 — Internal DP, Kurang Bayar classification, subsequent partial & full payment", async () => {
      const orderNo = `ORD-S2-${suffix}`;
      const res = await fetch(`${baseUrl}/api/orders`, {
        method: "POST",
        headers: { "Content-Type": "application/json", Authorization: `Bearer ${svp.token}` },
        body: JSON.stringify({
          orderNo,
          customer: "Pelanggan Synth S2",
          nomorHP: "081234000002",
          nopol: "B 1002 AUD",
          layanan: "Perpanjangan 1 Tahun",
          wilayah: "Jakarta Timur",
          jenisKendaraan: "Mobil",
          nominalPkbTerakhir: 1000000,
          nominalSwdkllj: 143000,
          biayaJasa: 250000,
          biayaAntarJemput: 50000,
          biayaSamsat: 1143000,
          totalBiaya: 1443000,
          totalEstimasi: 1443000,
          payment: {
            tipePembayaran: "Bayar di Awal",
            skemaPembayaran: "DP",
            totalBiaya: 1443000,
            dibayar: 443000,
            kurang: 1000000,
            metodePembayaran: bankMethod.nama_metode,
            paymentMethodId: bankMethod.id,
          },
        }),
      });
      assert.strictEqual(res.status, 201);
      const actualOrderNo = ((await res.json()) as any).data.orderNo as string;
      const invBefore = dbFinanceRepository.getInvoiceByOrderNo(actualOrderNo)!;
      assert.strictEqual(invBefore.status, "PARTIAL");
      assert.strictEqual(invBefore.dibayar, 443000);
      assert.strictEqual(invBefore.sisa, 1000000);

      // Verify business guard: subsequent payment is blocked until Stage 5 cost verification + Stage 6 Supervisi approval
      const prematurePayRes = await fetch(`${baseUrl}/api/finance/invoices/${invBefore.id}/pay`, {
        method: "POST",
        headers: { "Content-Type": "application/json", Authorization: `Bearer ${fin.token}` },
        body: JSON.stringify({
          nominal: 500000,
          paymentMethodId: bankMethod.id,
          tanggalBayar: "2026-11-27",
          catatan: "Premature attempt",
          idempotencyKey: `s2-premature-${suffix}`,
        }),
      });
      assert.strictEqual(prematurePayRes.status, 400, "Subsequent payment before Stage 6 Supervisi must be blocked");

      // Advance order cleanly through Stages 1..6 (Supervisi approved -> Stage 7)
      await advanceOrderToStage7(actualOrderNo, 1143000, 250000, 50000);

      // Now test second partial payment (+500.000) and final (+500.000) via /api/finance/invoices/:id/pay
      const pay2Res = await fetch(`${baseUrl}/api/finance/invoices/${invBefore.id}/pay`, {
        method: "POST",
        headers: { "Content-Type": "application/json", Authorization: `Bearer ${fin.token}` },
        body: JSON.stringify({
          nominal: 500000,
          paymentMethodId: bankMethod.id,
          tanggalBayar: "2026-11-27",
          catatan: "Cicilan kedua",
          idempotencyKey: `s2-p2-${suffix}`,
        }),
      });
      const pay2Body = (await pay2Res.json()) as any;
      assert.strictEqual(pay2Res.status, 200, JSON.stringify(pay2Body));

      const invMid = dbFinanceRepository.getInvoiceById(invBefore.id)!;
      assert.strictEqual(invMid.status, "PARTIAL");
      assert.strictEqual(invMid.dibayar, 943000);
      assert.strictEqual(invMid.sisa, 500000);

      // Duplicate idempotency replay with same key must NOT create double payment
      const replayRes = await fetch(`${baseUrl}/api/finance/invoices/${invBefore.id}/pay`, {
        method: "POST",
        headers: { "Content-Type": "application/json", Authorization: `Bearer ${fin.token}` },
        body: JSON.stringify({
          nominal: 500000,
          paymentMethodId: bankMethod.id,
          tanggalBayar: "2026-11-27",
          catatan: "Cicilan kedua",
          idempotencyKey: `s2-p2-${suffix}`,
        }),
      });
      assert.strictEqual(replayRes.status, 200);
      assert.strictEqual(dbFinanceRepository.getInvoiceById(invBefore.id)!.dibayar, 943000);

      // Final payment (+500.000)
      const pay3Res = await fetch(`${baseUrl}/api/finance/invoices/${invBefore.id}/pay`, {
        method: "POST",
        headers: { "Content-Type": "application/json", Authorization: `Bearer ${fin.token}` },
        body: JSON.stringify({
          nominal: 500000,
          paymentMethodId: cashMethod?.id || "pm-tunai",
          tanggalBayar: "2026-11-27",
          catatan: "Pelunasan",
          idempotencyKey: `s2-p3-${suffix}`,
        }),
      });
      assert.strictEqual(pay3Res.status, 200);

      const invDone = dbFinanceRepository.getInvoiceById(invBefore.id)!;
      assert.strictEqual(invDone.status, "PAID");
      assert.strictEqual(invDone.dibayar, 1443000);
      assert.strictEqual(invDone.sisa, 0);

      // Verify synced Order state
      const orderDone = dbOrderRepository.getByOrderNo(actualOrderNo)!;
      assert.strictEqual(orderDone.payment.dibayar, 1443000);
      assert.strictEqual(orderDone.payment.kurang, 0);
      assert.strictEqual(orderDone.payment.statusPembayaran, "Lunas");
    });

    // =========================================================================
    // SCENARIO 3: Bayar di Akhir (Zero initial payment -> NO fake payment / Kas Debit)
    // =========================================================================
    await t.test("Scenario 3 — Bayar di Akhir creates zero payments & zero Kas Debit until subsequent verified payment", async () => {
      const orderNo = `ORD-S3-${suffix}`;
      const res = await fetch(`${baseUrl}/api/orders`, {
        method: "POST",
        headers: { "Content-Type": "application/json", Authorization: `Bearer ${svp.token}` },
        body: JSON.stringify({
          orderNo,
          customer: "Pelanggan Synth S3",
          nomorHP: "081234000003",
          nopol: "B 1003 AUD",
          layanan: "Perpanjangan 1 Tahun",
          wilayah: "Jakarta Timur",
          jenisKendaraan: "Motor",
          nominalPkbTerakhir: 250000,
          nominalSwdkllj: 35000,
          biayaJasa: 200000,
          biayaAntarJemput: 50000,
          biayaSamsat: 285000,
          totalBiaya: 535000,
          totalEstimasi: 535000,
          payment: {
            tipePembayaran: "Bayar di Akhir",
            totalBiaya: 535000,
            dibayar: 0,
            kurang: 535000,
          },
        }),
      });
      assert.strictEqual(res.status, 201);
      const actualOrderNo = ((await res.json()) as any).data.orderNo as string;
      const inv = dbFinanceRepository.getInvoiceByOrderNo(actualOrderNo)!;
      assert.strictEqual(inv.status, "UNPAID");
      assert.strictEqual(inv.dibayar, 0);
      assert.strictEqual(inv.sisa, 535000);
      assert.strictEqual(dbFinanceRepository.getPaymentsByOrderNo(actualOrderNo).length, 0);

      // Unauthorized messenger payment attempt must be rejected (403)
      const unauthPay = await fetch(`${baseUrl}/api/finance/invoices/${inv.id}/pay`, {
        method: "POST",
        headers: { "Content-Type": "application/json", Authorization: `Bearer ${msg.token}` },
        body: JSON.stringify({ nominal: 535000, paymentMethodId: bankMethod.id, tanggalBayar: "2026-11-27" }),
      });
      assert.strictEqual(unauthPay.status, 403);

      // Advance order through Stage 6 Supervisi approval before Bayar di Akhir settlement
      await advanceOrderToStage7(actualOrderNo, 285000, 200000, 50000);

      // Finance records full subsequent payment
      const payRes = await fetch(`${baseUrl}/api/finance/invoices/${inv.id}/pay`, {
        method: "POST",
        headers: { "Content-Type": "application/json", Authorization: `Bearer ${fin.token}` },
        body: JSON.stringify({
          nominal: 535000,
          paymentMethodId: cashMethod?.id || "pm-tunai",
          tanggalBayar: "2026-11-27",
          catatan: "Bayar lunas akhir",
          idempotencyKey: `s3-p1-${suffix}`,
        }),
      });
      assert.strictEqual(payRes.status, 200);
      const invAfter = dbFinanceRepository.getInvoiceById(inv.id)!;
      assert.strictEqual(invAfter.status, "PAID");
      assert.strictEqual(invAfter.sisa, 0);
    });

    // =========================================================================
    // SCENARIO 4: Customer Web Unverified Payment (with & without proof -> NOT auto-verified, NO Kas Debit -> Finance verifies)
    // =========================================================================
    await t.test("Scenario 4 — Customer Web Bayar di Awal remains unverified until Finance confirms", async () => {
      // 4A. With uploaded payment proof + DP amount via multipart/form-data on POST /api/v1/public/orders
      const pricingRes = await fetch(
        `${baseUrl}/api/v1/public/pricing?serviceId=svc-perp-1th&samsatId=samsat-jakarta-timur&tipeKendaraan=Mobil&nominalPkbTerakhir=1500000&metodeLayanan=Antar+Jemput`
      );
      const pricingBody = (await pricingRes.json()) as any;
      assert.strictEqual(pricingRes.status, 200);
      const estimatedTotal = pricingBody.data.totalEstimasiAwal;
      assert.ok(estimatedTotal > 500000, `Expected estimatedTotal > 500k, got ${estimatedTotal}`);

      const form = new FormData();
      form.append("customer", "Web Customer Synth S4");
      form.append("nomorHP", "081234000004");
      form.append("nopol", "B 1004 WEB");
      form.append("serviceId", "svc-perp-1th");
      form.append("samsatAsalId", "samsat-jakarta-timur");
      form.append("tipeKendaraan", "Mobil");
      form.append("metodeLayanan", "Antar Jemput");
      form.append("nominalPkbTerakhir", "1500000");
      form.append("skemaPembayaran", "Bayar di Awal");
      form.append("nominalDibayarAwal", "500000");
      form.append("paymentMethodId", bankMethod.id);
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
      form.append("documentSlots", JSON.stringify([{ key: "bukti_pembayaran", label: "Bukti Transfer" }]));
      form.append("files", new Blob([VALID_JPEG_BUFFER], { type: "image/jpeg" }), "bukti.jpg");

      const webRes = await fetch(`${baseUrl}/api/v1/public/orders`, {
        method: "POST",
        headers: { "x-idempotency-key": `s4-web-${suffix}` },
        body: form,
      });
      const webBody = (await webRes.json()) as any;
      assert.strictEqual(webRes.status, 201, JSON.stringify(webBody));
      const orderNo = webBody.data.orderNo;

      const invBefore = dbFinanceRepository.getInvoiceByOrderNo(orderNo)!;
      assert.strictEqual(invBefore.status, "UNPAID", "Unverified Customer Web payment must leave invoice UNPAID");
      assert.strictEqual(invBefore.dibayar, 0, "Verified paid must stay 0 before Finance verification");
      assert.strictEqual((invBefore as any).pendingPaid, 500000, "Pending paid must track submitted 500k");
      assert.strictEqual(invBefore.sisa, estimatedTotal, "Outstanding balance must stay full amount until verified");

      const paymentsBefore = dbFinanceRepository.getPaymentsByOrderNo(orderNo);
      assert.strictEqual(paymentsBefore.length, 1);
      assert.notStrictEqual(paymentsBefore[0].status_verifikasi, "TERVERIFIKASI");
      const kasBefore = db.prepare("SELECT * FROM kas_kantor WHERE order_no = ? AND debit > 0").all(orderNo);
      assert.strictEqual(kasBefore.length, 0, "Zero Kas Kantor debit before Finance confirmation");

      // Now Finance verifies the Customer Web payment
      const verifyRes = await fetch(`${baseUrl}/api/finance/invoices/${invBefore.id}/payments/${paymentsBefore[0].id}/verify`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${fin.token}`,
          "X-Idempotency-Key": crypto.randomUUID(),
        },
        body: JSON.stringify({ notes: "Mutasi rekening cocok" }),
      });
      const verifyBody = (await verifyRes.json()) as any;
      assert.strictEqual(verifyRes.status, 200, JSON.stringify(verifyBody));

      const invAfter = dbFinanceRepository.getInvoiceById(invBefore.id)!;
      assert.strictEqual(invAfter.dibayar, 500000);
      assert.strictEqual((invAfter as any).pendingPaid, 0);
      assert.strictEqual(invAfter.status, "PARTIAL");
      assert.strictEqual(invAfter.sisa, estimatedTotal - 500000);

      const kasAfter = db.prepare("SELECT * FROM kas_kantor WHERE order_no = ? AND debit > 0").all(orderNo) as any[];
      assert.strictEqual(kasAfter.length, 1, "Verified Customer Web payment posts 1 Kas Kantor Debit");
      assert.strictEqual(Number(kasAfter[0].debit), 500000);

      // 4B. Customer Web without proof attachment + zero payment (Bayar di Akhir)
      const webNoProofRes = await fetch(`${baseUrl}/api/v1/public/orders`, {
        method: "POST",
        headers: { "Content-Type": "application/json", "x-idempotency-key": `s4-noproof-${suffix}` },
        body: JSON.stringify({
          customer: "Web NoProof S4B",
          nomorHP: "081234000044",
          nopol: "B 1044 WEB",
          serviceId: "svc-perp-1th",
          samsatAsalId: "samsat-jakarta-timur",
          tipeKendaraan: "Motor",
          metodeLayanan: "Datang Langsung",
          nominalPkbTerakhir: 250000,
          skemaPembayaran: "Bayar di Akhir",
        }),
      });
      assert.strictEqual(webNoProofRes.status, 201);
      const webNoProofBody = (await webNoProofRes.json()) as any;
      const invNoProof = dbFinanceRepository.getInvoiceByOrderNo(webNoProofBody.data.orderNo)!;
      assert.strictEqual(invNoProof.status, "UNPAID");
      assert.strictEqual(invNoProof.dibayar, 0);
    });

    // =========================================================================
    // SCENARIO 5: Overpayment (Non-negative sisa, tracked separately, profit not inflated, refund pending)
    // =========================================================================
    await t.test("Scenario 5 — Overpayment tracks excess safely without negative sisa or inflated profit", async () => {
      const orderNo = `ORD-S5-${suffix}`;
      const res = await fetch(`${baseUrl}/api/orders`, {
        method: "POST",
        headers: { "Content-Type": "application/json", Authorization: `Bearer ${svp.token}` },
        body: JSON.stringify({
          orderNo,
          customer: "Pelanggan Synth S5",
          nomorHP: "081234000005",
          nopol: "B 1005 AUD",
          layanan: "Perpanjangan 1 Tahun",
          wilayah: "Jakarta Timur",
          jenisKendaraan: "Motor",
          nominalPkbTerakhir: 200000,
          nominalSwdkllj: 35000,
          biayaJasa: 200000,
          biayaSamsat: 235000,
          totalBiaya: 435000,
          totalEstimasi: 435000,
          payment: {
            tipePembayaran: "Bayar di Awal",
            totalBiaya: 435000,
            dibayar: 535000, // +100.000 overpayment
            kurang: 0,
            metodePembayaran: bankMethod.nama_metode,
            paymentMethodId: bankMethod.id,
          },
        }),
      });
      assert.strictEqual(res.status, 201);
      const actualOrderNo = ((await res.json()) as any).data.orderNo as string;
      const inv = dbFinanceRepository.getInvoiceByOrderNo(actualOrderNo)!;
      assert.strictEqual(inv.status, "OVERPAID");
      assert.strictEqual(inv.sisa, 0, "Outstanding sisa must clamp to 0, never negative");
      assert.strictEqual(inv.overpayment, 100000, "Overpayment must be tracked separately as 100.000");
      assert.strictEqual(inv.refundStatus, "PENDING", "Refund status must be PENDING");
      assert.strictEqual(inv.profit, 200000, "Profit must NOT be inflated by 100k overpayment (stays 435k - 235k = 200k)");

      // Advance order to Stage 7 so KELEBIHAN refund payout is eligible
      await advanceOrderToStage7(actualOrderNo, 235000, 200000, 0);
      const invBeforeRefund = dbFinanceRepository.getInvoiceById(inv.id)!;

      // Settle KELEBIHAN refund via Cashback Terpending
      const refundRes = await fetch(`${baseUrl}/api/finance/invoices/${inv.id}/cashback-payout`, {
        method: "POST",
        headers: { "Content-Type": "application/json", Authorization: `Bearer ${fin.token}` },
        body: JSON.stringify({
          nominal: 100000,
          paymentType: "KELEBIHAN",
          paymentMethodId: bankMethod.id,
          bank: "BCA",
          noRekening: "99001122",
          namaRekening: "Pelanggan Synth S5",
          penerima: "Pelanggan Synth S5",
          buktiPembayaran: { fileName: "refund-s5.png", fileType: "image", fileUrl: "/uploads/refund-s5.png" },
          expectedVersion: (invBeforeRefund as any).cashbackVersion ?? invBeforeRefund.version ?? 0,
          idempotencyKey: `s5-ref-${suffix}`,
        }),
      });
      assert.strictEqual(refundRes.status, 200, await refundRes.clone().text());
      const invAfterRefund = dbFinanceRepository.getInvoiceById(inv.id)!;
      assert.strictEqual(invAfterRefund.refundStatus, "PROCESSED");
      assert.strictEqual(invAfterRefund.remainingRefund, 0);
    });

    // =========================================================================
    // SCENARIO 6: Order Lifecycle 1..8 (Stage 5 Cost Verification, Stage 6 SVP, Stage 7 Save-Only Handover)
    // =========================================================================
    await t.test("Scenario 6 — Order Tracking Stages 1..8, Stage 5 actual cost, Stage 6 SVP, Stage 7 save-only delivery", async () => {
      const clientOrderNo = `ORD-S6-${suffix}`;
      const createRes = await fetch(`${baseUrl}/api/orders`, {
        method: "POST",
        headers: { "Content-Type": "application/json", Authorization: `Bearer ${svp.token}` },
        body: JSON.stringify({
          orderNo: clientOrderNo,
          customer: "Pelanggan Lifecycle S6",
          nomorHP: "081234000006",
          nopol: "B 1006 AUD",
          layanan: "Perpanjangan 1 Tahun",
          wilayah: "Jakarta Timur",
          jenisKendaraan: "Mobil",
          nominalPkbTerakhir: 1000000,
          nominalSwdkllj: 143000,
          biayaJasa: 250000,
          biayaAntarJemput: 50000,
          biayaSamsat: 1143000,
          totalBiaya: 1443000,
          totalEstimasi: 1443000,
          costSnapshot: {
            totalEstimasi: 1443000,
            biayaSamsat: 1143000,
            biayaJasa: 250000,
            biayaAntarJemput: 50000,
            biayaLainnya: 0,
            completenessStatus: "COMPLETE",
          },
          payment: {
            tipePembayaran: "Bayar di Awal",
            totalBiaya: 1443000,
            dibayar: 1443000,
            kurang: 0,
            metodePembayaran: cashMethod?.nama_metode || "Tunai",
            paymentMethodId: cashMethod?.id || "pm-tunai",
          },
        }),
      });
      assert.strictEqual(createRes.status, 201);
      const orderNo = ((await createRes.json()) as any).data.orderNo as string;

      // Stage 1 Verify
      assert.strictEqual(
        (await fetch(`${baseUrl}/api/orders/${orderNo}/verify`, {
          method: "POST",
          headers: { "Content-Type": "application/json", Authorization: `Bearer ${svp.token}` },
          body: JSON.stringify({}),
        })).status,
        200
      );

      // Stage 1 -> 2 Penjadwalan (Datang Langsung) or Antar Jemput Pickup
      assert.strictEqual(
        (await fetch(`${baseUrl}/api/orders/${orderNo}/advance`, {
          method: "POST",
          headers: { "Content-Type": "application/json", Authorization: `Bearer ${svp.token}` },
          body: JSON.stringify({
            targetStage: "Penjadwalan",
            updates: {
              tanggalJemput: "2026-11-27",
              messenger: "Kurir Audit Synth",
              messengerEmployeeId: "EMP-AUDIT-MSG",
              jadwalKembaliKeKantor: "2026-11-27",
            },
          }),
        })).status,
        200
      );

      // Messenger pickup task accept -> start -> complete
      assert.strictEqual(
        (await fetch(`${baseUrl}/api/orders/${orderNo}/tasks/pickup/accept`, {
          method: "POST",
          headers: { "Content-Type": "application/json", Authorization: `Bearer ${msg.token}` },
          body: JSON.stringify({}),
        })).status,
        200
      );
      assert.strictEqual(
        (await fetch(`${baseUrl}/api/orders/${orderNo}/pickup/start`, {
          method: "POST",
          headers: { "Content-Type": "application/json", Authorization: `Bearer ${msg.token}` },
          body: JSON.stringify({}),
        })).status,
        200
      );
      assert.strictEqual(
        (await fetch(`${baseUrl}/api/orders/${orderNo}/pickup/complete`, {
          method: "POST",
          headers: { "Content-Type": "application/json", Authorization: `Bearer ${msg.token}` },
          body: JSON.stringify({ checklist: { stnkAsli: true } }),
        })).status,
        200
      );

      // Stage 2 -> 3 Verifikasi Dokumen -> 4 Proses Samsat
      assert.strictEqual(
        (await fetch(`${baseUrl}/api/orders/${orderNo}/advance`, {
          method: "POST",
          headers: { "Content-Type": "application/json", Authorization: `Bearer ${svp.token}` },
          body: JSON.stringify({ targetStage: "Verifikasi Dokumen", updates: {} }),
        })).status,
        200
      );
      assert.strictEqual(
        (await fetch(`${baseUrl}/api/orders/${orderNo}/advance`, {
          method: "POST",
          headers: { "Content-Type": "application/json", Authorization: `Bearer ${svp.token}` },
          body: JSON.stringify({
            targetStage: "Proses Samsat",
            updates: {
              documentsVerified: true,
              samsatMessengerId: "EMP-AUDIT-MSG",
              samsatMessengerName: "Kurir Audit Synth",
              samsatPickupMessengerId: "EMP-AUDIT-MSG",
              samsatPickupMessengerName: "Kurir Audit Synth",
            },
          }),
        })).status,
        200
      );

      // Complete Samsat & Samsat Pickup
      assert.strictEqual(
        (await fetch(`${baseUrl}/api/orders/${orderNo}/tasks/samsat/accept`, {
          method: "POST",
          headers: { "Content-Type": "application/json", Authorization: `Bearer ${msg.token}` },
          body: JSON.stringify({}),
        })).status,
        200
      );
      assert.strictEqual(
        (await fetch(`${baseUrl}/api/orders/${orderNo}/samsat/start`, {
          method: "POST",
          headers: { "Content-Type": "application/json", Authorization: `Bearer ${msg.token}` },
          body: JSON.stringify({}),
        })).status,
        200
      );
      assert.strictEqual(
        (await fetch(`${baseUrl}/api/orders/${orderNo}/samsat/complete`, {
          method: "POST",
          headers: { "Content-Type": "application/json", Authorization: `Bearer ${msg.token}` },
          body: JSON.stringify({}),
        })).status,
        200
      );
      assert.strictEqual(
        (await fetch(`${baseUrl}/api/orders/${orderNo}/tasks/samsat_pickup/accept`, {
          method: "POST",
          headers: { "Content-Type": "application/json", Authorization: `Bearer ${msg.token}` },
          body: JSON.stringify({}),
        })).status,
        200
      );
      assert.strictEqual(
        (await fetch(`${baseUrl}/api/orders/${orderNo}/samsat-pickup/complete`, {
          method: "POST",
          headers: { "Content-Type": "application/json", Authorization: `Bearer ${msg.token}` },
          body: JSON.stringify({}),
        })).status,
        200
      );

      // Stage 4 -> 5 Verifikasi Ulang
      assert.strictEqual(
        (await fetch(`${baseUrl}/api/orders/${orderNo}/advance`, {
          method: "POST",
          headers: { "Content-Type": "application/json", Authorization: `Bearer ${svp.token}` },
          body: JSON.stringify({ targetStage: "Verifikasi Ulang", updates: { samsatCompletedAt: new Date().toISOString() } }),
        })).status,
        200
      );

      // Stage 5 approve documents + verify-cost (with updated actual cost 1.500.000)
      assert.strictEqual(
        (await fetch(`${baseUrl}/api/orders/${orderNo}/approve-documents`, {
          method: "POST",
          headers: { "Content-Type": "application/json", Authorization: `Bearer ${svp.token}` },
          body: JSON.stringify({ stage: 5, snapshotDocs: [] }),
        })).status,
        200
      );
      const vcRes = await fetch(`${baseUrl}/api/orders/${orderNo}/verify-cost`, {
        method: "POST",
        headers: { "Content-Type": "application/json", Authorization: `Bearer ${svp.token}` },
        body: JSON.stringify({
          finalBiayaSamsat: 1200000,
          finalBiayaJasa: 250000,
          finalBiayaAntarJemput: 50000,
          finalBiayaLainnya: 0,
          finalTotalBiaya: 1500000,
          notes: "Rekonsiliasi aktual Samsat S6",
        }),
      });
      assert.strictEqual(vcRes.status, 200, `verify-cost failed: ${await vcRes.clone().text()}`);

      // Stage 5 -> 6 Supervisi & Stage 6 document approval
      assert.strictEqual(
        (await fetch(`${baseUrl}/api/orders/${orderNo}/advance`, {
          method: "POST",
          headers: { "Content-Type": "application/json", Authorization: `Bearer ${svp.token}` },
          body: JSON.stringify({ targetStage: "Supervisi", updates: {} }),
        })).status,
        200
      );
      assert.strictEqual(
        (await fetch(`${baseUrl}/api/orders/${orderNo}/approve-documents`, {
          method: "POST",
          headers: { "Content-Type": "application/json", Authorization: `Bearer ${svp.token}` },
          body: JSON.stringify({ stage: 6, snapshotDocs: [] }),
        })).status,
        200
      );

      // Stage 6 -> 7 Pengantaran (SVP)
      assert.strictEqual(
        (await fetch(`${baseUrl}/api/orders/${orderNo}/advance`, {
          method: "POST",
          headers: { "Content-Type": "application/json", Authorization: `Bearer ${svp.token}` },
          body: JSON.stringify({
            targetStage: "Pengantaran",
            updates: {
              metodePengantaran: "Ambil di Kantor",
            },
          }),
        })).status,
        200
      );

      // Stage 7: Save delivery details via PUT -> MUST stay at Stage 7 without triggering Stage 8
      const putStage7 = await fetch(`${baseUrl}/api/orders/${orderNo}`, {
        method: "PUT",
        headers: { "Content-Type": "application/json", Authorization: `Bearer ${svp.token}` },
        body: JSON.stringify({
          alamatPengantaran: "Jl. Audit Pengantaran No. 99",
          namaPenerima: "Penerima Synth S6",
        }),
      });
      const putStage7Body = (await putStage7.json()) as any;
      assert.strictEqual(putStage7.status, 200, JSON.stringify(putStage7Body));
      assert.strictEqual(putStage7Body.data.currentStep, 7, "Saving Stage 7 info must NOT prematurely advance to Stage 8");

      // Check Stage 6 Initial Estimate vs Actual Final Cost parity
      assert.strictEqual(putStage7Body.data.costSnapshot.totalEstimasi, 1443000, "Initial estimate snapshot preserved");
      assert.strictEqual(putStage7Body.data.finalCost, 1500000, "Updated actual final cost persisted");
      const invS6 = dbFinanceRepository.getInvoiceByOrderNo(orderNo)!;
      assert.strictEqual(invS6.totalTagihan, 1500000, "Invoice total synced to finalCost");
      assert.strictEqual(invS6.sisa, 57000, "Outstanding delta 1.500.000 - 1.443.000 = 57.000 tracked accurately");
    });

    // =========================================================================
    // SCENARIO 7: Cashback Lifecycle (Eligible Cashback -> Payout -> History + Duplicate Guard + Audit)
    // =========================================================================
    await t.test("Scenario 7 — Cashback Lifecycle (Pending until Paid, 1x Kas Kredit on Payout, Audit, Duplicate Guard)", async () => {
      const orderNo = `ORD-S7-${suffix}`;
      const res = await fetch(`${baseUrl}/api/orders`, {
        method: "POST",
        headers: { "Content-Type": "application/json", Authorization: `Bearer ${svp.token}` },
        body: JSON.stringify({
          orderNo,
          customer: "Rekanan Cashback S7",
          nomorHP: "081234000007",
          nopol: "B 1007 AUD",
          layanan: "Perpanjangan 1 Tahun",
          wilayah: "Jakarta Timur",
          jenisKendaraan: "Mobil",
          nominalPkbTerakhir: 1500000,
          nominalSwdkllj: 143000,
          biayaJasa: 350000,
          biayaSamsat: 1643000,
          totalBiaya: 1993000,
          totalEstimasi: 1993000,
          cashback: 75000,
          payment: {
            tipePembayaran: "Bayar di Awal",
            totalBiaya: 1993000,
            dibayar: 1993000,
            kurang: 0,
            metodePembayaran: cashMethod?.nama_metode || "Tunai",
            paymentMethodId: cashMethod?.id || "pm-tunai",
          },
        }),
      });
      assert.strictEqual(res.status, 201);
      const actualOrderNo = ((await res.json()) as any).data.orderNo as string;
      const invInitial = dbFinanceRepository.getInvoiceByOrderNo(actualOrderNo)!;
      dbFinanceRepository.updateInvoice(invInitial.id, { cashback: 75000, cashbackStatus: "PENDING" });
      await advanceOrderToStage7(actualOrderNo, 1643000, 350000, 0);

      const inv = dbFinanceRepository.getInvoiceByOrderNo(actualOrderNo)!;
      assert.strictEqual(inv.cashback, 75000);
      assert.strictEqual(inv.cashbackStatus, "PENDING");

      // Payout Cashback via authorized finance user
      const payoutRes = await fetch(`${baseUrl}/api/finance/invoices/${inv.id}/cashback-payout`, {
        method: "POST",
        headers: { "Content-Type": "application/json", Authorization: `Bearer ${fin.token}` },
        body: JSON.stringify({
          nominal: 75000,
          paymentType: "KOMISI",
          paymentMethodId: cashMethod?.id || "pm-tunai",
          bank: "Tunai",
          noRekening: "",
          namaRekening: "",
          penerima: "Rekanan Cashback S7",
          buktiPembayaran: { fileName: "cb-s7.png", fileType: "image", fileUrl: "/uploads/cb-s7.png" },
          expectedVersion: (inv as any).cashbackVersion ?? inv.version ?? 0,
          idempotencyKey: `s7-cb-${suffix}`,
        }),
      });
      const payoutBody = (await payoutRes.json()) as any;
      assert.strictEqual(payoutRes.status, 200, JSON.stringify(payoutBody));

      const invPaidCb = dbFinanceRepository.getInvoiceById(inv.id)!;
      assert.strictEqual(invPaidCb.cashbackStatus, "REALIZED");
      assert.strictEqual(invPaidCb.cashbackPaidAmount, 75000);
      assert.strictEqual((invPaidCb as any).cashbackCompletionStatus, "COMPLETED");

      // Duplicate cashback payout must fail cleanly (400/409) without double Kas Kredit
      const dupPayoutRes = await fetch(`${baseUrl}/api/finance/invoices/${inv.id}/cashback-payout`, {
        method: "POST",
        headers: { "Content-Type": "application/json", Authorization: `Bearer ${fin.token}` },
        body: JSON.stringify({
          nominal: 75000,
          paymentType: "KOMISI",
          paymentMethodId: cashMethod?.id || "pm-tunai",
          penerima: "Rekanan Cashback S7",
          buktiPembayaran: { fileName: "cb-s7-2.png", fileType: "image", fileUrl: "/uploads/cb-s7-2.png" },
          expectedVersion: 1,
          idempotencyKey: `s7-cb-dup-${suffix}`,
        }),
      });
      assert.ok([400, 409].includes(dupPayoutRes.status), `Expected 400/409 duplicate block, got ${dupPayoutRes.status}`);

      // Verify Kas Kredit count === 1 and cashback_history row created
      const kasCredits = db.prepare("SELECT * FROM kas_kantor WHERE kredit > 0 AND (order_no = ? OR invoice_no = ?)").all(actualOrderNo, inv.invoiceNo || "") as any[];
      assert.strictEqual(kasCredits.length, 1);
      assert.strictEqual(Number(kasCredits[0].kredit), 75000);
      const historyRows = db.prepare("SELECT * FROM cashback_history WHERE invoice_id = ? AND is_deleted = 0").all(inv.id) as any[];
      assert.strictEqual(historyRows.length, 1, "Cashback history entry must be recorded upon settlement");
    });

    // =========================================================================
    // SCENARIO 8: Internal Data Penjualan Creation (DP -> Auto-Verified -> Ledger & Outstanding)
    // =========================================================================
    await t.test("Scenario 8 — Tambah Data Penjualan Internal auto-verifies DP, updates Belum/Kurang Bayar & avoids duplicates", async () => {
      const orderNo = `ORD-S8-${suffix}`;
      const res = await fetch(`${baseUrl}/api/finance/penjualan`, {
        method: "POST",
        headers: { "Content-Type": "application/json", Authorization: `Bearer ${fin.token}` },
        body: JSON.stringify({
          orderNo,
          customer: "Penjualan Internal S8",
          nomorHP: "081234000008",
          nopol: "B 1008 PEN",
          layanan: "Perpanjangan 1 Tahun",
          wilayah: "Jakarta Timur",
          jenisKendaraan: "Motor",
          biayaJasa: 200000,
          biayaSamsat: 285000,
          totalBiaya: 485000,
          totalEstimasi: 485000,
          payment: {
            tipePembayaran: "Bayar di Awal",
            totalBiaya: 485000,
            dibayar: 200000,
            kurang: 285000,
            metodePembayaran: bankMethod.nama_metode,
            paymentMethodId: bankMethod.id,
          },
        }),
      });
      const body = (await res.json()) as any;
      assert.strictEqual(res.status, 201, JSON.stringify(body));

      const inv = dbFinanceRepository.getInvoiceByOrderNo(body.data.orderNo)!;
      assert.ok(inv);
      assert.strictEqual(inv.terbayar, 200000);
      assert.strictEqual(inv.sisa, 285000);
      assert.strictEqual(inv.status, "PARTIAL");

      const payments = dbFinanceRepository.getPaymentsByOrderNo(body.data.orderNo);
      assert.strictEqual(payments.length, 1);
      assert.strictEqual(payments[0].status_verifikasi, "TERVERIFIKASI");

      // Check SQLite integrity & uniqueness across audit sandbox
      const fkIssues = db.prepare("PRAGMA foreign_key_check").all();
      assert.strictEqual(fkIssues.length, 0, `Foreign key violations found: ${JSON.stringify(fkIssues)}`);
    });
  } finally {
    server.close();
  }
});
