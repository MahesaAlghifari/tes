import "./setup-test-portal-shim";
import test from "node:test";
import assert from "node:assert/strict";
import http from "node:http";
import crypto from "node:crypto";
import { createApp } from "../server/src/app";
import { getDb } from "../server/src/database/db";
import { orderService } from "../server/src/services/orderService";
import { financeService } from "../server/src/services/financeService";
import { verifyInvoicePaymentAtomic } from "../server/src/services/invoicePaymentVerificationService";
import { dbOrderRepository } from "../server/src/repositories/dbOrderRepository";
import { dbFinanceRepository } from "../server/src/repositories/dbFinanceRepository";
import { dbPaymentMethodRepository } from "../server/src/repositories/dbPaymentMethodRepository";
import { dbPermissionRepository } from "../server/src/repositories/dbPermissionRepository";
import { generateToken, hashPassword } from "../server/src/utils/crypto";
import { orderStore } from "../src/app/data/orderStore";
import { financeStore } from "../src/app/data/financeStore";
import { permissionStore } from "../src/app/data/permissionStore";
import { orderRepository } from "../src/data/repositories/orderRepository";
import { financeRepository } from "../src/data/repositories/financeRepository";
import { ApiOrderProvider } from "../src/data/api/apiOrderProvider";
import { ApiFinanceProvider } from "../src/data/api/apiFinanceProvider";
import { projectOrderToContractRow } from "../src/app/data/penjualanContractData";
import { resolvePendingPaymentAmount } from "../src/domain/finance/paymentMethodCanonical";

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

test("Batch 2 (BUG-09 Core Finance Sync + BUG-14 Pending Status): Full Invariant Verification", async (t) => {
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

  const svpUser = ensureUser("batch2-svp@sun89.id", "SVP Batch2", "administrator", "SVP");
  const financeUser = ensureUser("batch2-fin@sun89.id", "Finance Batch2", "finance", "Finance");
  const svpToken = generateToken(svpUser);
  const financeToken = generateToken(financeUser);

  process.env.AUTH_TOKEN = financeToken;
  (globalThis as any).localStorage.setItem(
    "auth_user",
    JSON.stringify({ userId: financeUser.userId, nama: financeUser.nama, role: "finance" })
  );
  (globalThis as any).localStorage.setItem("auth_token", financeToken);
  permissionStore.hydrateSession("finance", { notify: false });

  const apiOrder = new ApiOrderProvider(`${baseUrl}/api`);
  await apiOrder.initFromApi();
  orderRepository.setProvider(apiOrder);

  const apiFinance = new ApiFinanceProvider(`${baseUrl}/api`);
  await apiFinance.initFromApi();
  financeRepository.setProvider(apiFinance);
  financeStore.syncFromRepository();

  const activePms = dbPaymentMethodRepository.getActive(db);
  const bankPm =
    activePms.find((m) => !/tunai|cash/i.test(String(m.nama_metode || ""))) || activePms[0];
  assert.ok(bankPm, "Active bank payment method must exist in isolated DB");

  const svc = db.prepare("SELECT id, nama_layanan FROM services WHERE status_aktif = 1 LIMIT 1").get() as any;
  const serviceId = svc?.id || "svc-perp-1th";
  const layananName = svc?.nama_layanan || "Perpanjangan 1 Tahun";

  t.after(() => {
    process.env.AUTH_TOKEN = prevAuthToken;
    orderRepository.setProvider(new ApiOrderProvider());
    financeRepository.setProvider(new ApiFinanceProvider());
    server.close();
  });

  await t.test("BUG-09A: orderStore wires setOrderAsyncCreator and fallback fails closed without bogus auto-verify", async () => {
    assert.ok(orderStore, "orderStore must be initialized");
    assert.strictEqual(
      typeof (financeStore as any).orderAsyncCreator,
      "function",
      "orderStore constructor must wire financeStore.setOrderAsyncCreator"
    );
    const partialRes = await financeStore.addContractDataAsync("perpanjangan-1-tahun", [
      {
        "Nama Customer": "Batch2 Async Contract Partial",
        "Nomor HP": "081211110001",
        "Plat No": "B 9001 B2A",
        Alamat: "Jl. Batch2 Sync No. 1",
        "Jenis Pengurusan": layananName,
        serviceId,
        "Tanggal Masuk Berkas": "2026-11-24",
        "Tanggal Uang Masuk": "2026-11-24",
        "Biaya Pokok Samsat": 700000,
        "Biaya Jasa": 300000,
        "Total Tagihan Konsumen": 1000000,
        "Uang Masuk dari Konsumen": 400000,
        "Metode Pembayaran Masuk": bankPm.nama_metode,
        "Bank Uang Masuk": bankPm.bank || "",
        paymentMethodIdMasuk: bankPm.id,
      },
    ]);

    assert.strictEqual(
      partialRes.success,
      true,
      `addContractDataAsync must succeed through wired orderAsyncCreator: ${JSON.stringify(partialRes.error)}`
    );
    const createdOrderNo = partialRes.savedOrderNos?.[0];
    assert.ok(createdOrderNo, "Must return saved canonical orderNo");

    const dbOrder = dbOrderRepository.getByOrderNo(createdOrderNo)!;
    const dbInv = dbFinanceRepository.getInvoiceByOrderNo(createdOrderNo)!;
    assert.strictEqual(dbOrder.payment.tipePembayaran, "Bayar di Awal", "Partial payment must NOT default to Bayar di Akhir");
    assert.strictEqual(dbOrder.payment.isPaymentVerified, true);
    assert.strictEqual(dbOrder.payment.dibayar, 400000);
    assert.strictEqual(dbInv.dibayar, 400000);
    assert.strictEqual(dbInv.sisa, 600000);
    assert.strictEqual(dbInv.status, "PARTIAL");

    // Verify zero duplicate invoices for same order
    const matchingInvoices = financeStore.getInvoices().filter((i) => i.orderNo === createdOrderNo);
    assert.strictEqual(matchingInvoices.length, 1, "Must not create duplicate invoices in financeStore");

    // Fallback safety check: if orderAsyncCreator is cleared temporarily, fallback must NOT auto-verify
    const savedCreator = (financeStore as any).orderAsyncCreator;
    const prevOrdersInRepo = orderRepository.getAllFlat();
    let capturedFallbackOrder: any = null;
    try {
      (financeStore as any).orderAsyncCreator = null;
      (orderRepository as any).setProvider({
        ...apiOrder,
        getAllFlat: () => prevOrdersInRepo,
        getArchivedOrders: () => [],
        getByOrderNo: (no: string) =>
          capturedFallbackOrder?.orderNo === no ? capturedFallbackOrder : apiOrder.getByOrderNo(no),
        addOrderAsync: async (ord: any) => {
          capturedFallbackOrder = ord;
          return ord;
        },
      });
      const beforeKasCount = (db.prepare("SELECT COUNT(*) as c FROM kas_kantor").get() as any).c;
      const beforeLocalKasCount = financeStore.getKasKantorList().length;
      const fallbackRes = await financeStore.addContractDataAsync("perpanjangan-1-tahun", [
        {
          "Nama Customer": "Batch2 Fallback Unverified",
          "Nomor HP": "081211110002",
          "Plat No": "B 9002 B2A",
          Alamat: "Jl. Fallback No. 2",
          "Jenis Pengurusan": layananName,
          serviceId,
          "Biaya Pokok Samsat": 500000,
          "Biaya Jasa": 200000,
          "Total Tagihan Konsumen": 700000,
          "Uang Masuk dari Konsumen": 350000,
          "Metode Pembayaran Masuk": bankPm.nama_metode,
          "Bank Uang Masuk": bankPm.bank || "",
          paymentMethodIdMasuk: bankPm.id,
        },
      ]);
      assert.strictEqual(
        fallbackRes.success,
        true,
        `Fallback should return success on local provider: ${JSON.stringify(fallbackRes.error)}`
      );
      assert.ok(capturedFallbackOrder, "Fallback must pass constructed order to repository");
      assert.strictEqual(capturedFallbackOrder.payment.isPaymentVerified, false, "Fallback MUST NOT auto-verify unverified input");
      assert.strictEqual(capturedFallbackOrder.payment.dibayar, 0);
      assert.strictEqual(capturedFallbackOrder.payment.paymentRecords?.[0]?.statusVerifikasi, "MENUNGGU_BUKTI");
      const fbInv = financeStore.getInvoices().find((i) => i.orderNo === capturedFallbackOrder.orderNo)!;
      assert.strictEqual(fbInv.terbayar, 0);
      assert.strictEqual((fbInv as any).pendingPaid, 350000);
      assert.strictEqual(financeStore.getKasKantorList().length, beforeLocalKasCount, "Fallback unverified row must NOT push local Kas Kantor entry");
      const afterKasCount = (db.prepare("SELECT COUNT(*) as c FROM kas_kantor").get() as any).c;
      assert.strictEqual(afterKasCount, beforeKasCount, "Fallback unverified row must NOT write kas_kantor Debit");
    } finally {
      orderRepository.setProvider(apiOrder);
      (financeStore as any).orderAsyncCreator = savedCreator;
    }
  });

  await t.test("BUG-09B: Unverified internal initial payment never writes dibayar > 0 or Lunas to orders.data_json", () => {
    const created = orderService.createOrder(
      {
        customer: "Batch2 Unverified Internal",
        namaPemilik: "Pemilik Internal",
        nomorHP: "081211110003",
        layanan: layananName,
        serviceId,
        nopol: "B 9003 B2B",
        biayaSamsat: 700000,
        biayaJasa: 300000,
        totalEstimasi: 1000000,
        payment: {
          tipePembayaran: "Bayar di Awal",
          metodePembayaran: bankPm.nama_metode,
          paymentMethodId: bankPm.id,
          totalBiaya: 1000000,
          dibayar: 1000000,
          nominalDibayarAwal: 1000000,
          isPaymentVerified: false,
        },
      },
      financeUser as any
    );

    const dbOrd = dbOrderRepository.getByOrderNo(created.orderNo)!;
    const dbInv = dbFinanceRepository.getInvoiceByOrderNo(created.orderNo)!;
    const pays = dbFinanceRepository.getPaymentsByOrderNo(created.orderNo);
    const kasRows = db.prepare("SELECT * FROM kas_kantor WHERE order_no = ?").all(created.orderNo) as any[];

    assert.strictEqual(dbOrd.payment.isPaymentVerified, false);
    assert.strictEqual(dbOrd.payment.dibayar, 0, "orders.data_json.payment.dibayar MUST be 0 while unverified");
    assert.strictEqual(dbOrd.payment.kurang, 1000000);
    assert.strictEqual(dbOrd.payment.statusPembayaran, "Belum Lunas", "Unverified order MUST NOT be Lunas");
    assert.strictEqual(dbOrd.payment.nominalDibayarAwal, 1000000, "Pending nominal remains preserved for verification");
    assert.strictEqual(dbInv.dibayar, 0);
    assert.strictEqual(dbInv.status, "UNPAID");
    assert.strictEqual(dbInv.profit, 0);
    assert.strictEqual((dbInv as any).pendingPaid, 1000000);
    assert.strictEqual(pays.length, 1);
    assert.strictEqual(pays[0].status_verifikasi, "MENUNGGU_VERIFIKASI");
    assert.strictEqual(pays[0].kas_kantor_id, null);
    assert.strictEqual(kasRows.length, 0);
  });

  await t.test("BUG-09C + BUG-14A: verifyInvoicePaymentAtomic atomically syncs invoice_payments, kas_kantor, finance_invoices, orders, Data Penjualan & Belum Bayar", async () => {
    const ord = orderService.createOrder(
      {
        customer: "Batch2 Verify Atomic Customer",
        namaPemilik: "Pemilik Atomic",
        nomorHP: "081211110004",
        layanan: layananName,
        serviceId,
        nopol: "B 9004 B2C",
        biayaSamsat: 700000,
        biayaJasa: 300000,
        totalEstimasi: 1000000,
        payment: {
          tipePembayaran: "Bayar di Awal",
          metodePembayaran: bankPm.nama_metode,
          paymentMethodId: bankPm.id,
          totalBiaya: 1000000,
          nominalDibayarAwal: 400000,
          isPaymentVerified: false,
        },
      },
      financeUser as any
    );

    const invBefore = dbFinanceRepository.getInvoiceByOrderNo(ord.orderNo)!;
    const payRow1 = dbFinanceRepository.getPaymentsByOrderNo(ord.orderNo)[0];
    assert.strictEqual((invBefore as any).pendingPaid, 400000);

    // Projection before verify shows pendingPaymentAmount === 400000
    const rowBefore = projectOrderToContractRow(ord, invBefore, false);
    assert.strictEqual(rowBefore.pendingPaymentAmount, 400000);

    // 1) Partial verify via verifyInvoicePaymentAtomic (and idempotent replay)
    const idem1 = crypto.randomUUID();
    const res1 = verifyInvoicePaymentAtomic(
      payRow1.payment_id!,
      invBefore.invoiceNo!,
      svpUser.userId,
      svpUser.role,
      idem1,
      db
    );
    assert.strictEqual(res1.success, true);
    assert.strictEqual(res1.data.invoiceStatus, "PARTIAL");
    assert.strictEqual(res1.data.dibayar, 400000);
    assert.strictEqual(res1.data.sisa, 600000);
    assert.strictEqual(res1.data.pendingPaid, 0);

    // Replay same key succeeds without duplicate Kas Kantor
    const replay1 = verifyInvoicePaymentAtomic(
      payRow1.payment_id!,
      invBefore.invoiceNo!,
      svpUser.userId,
      svpUser.role,
      idem1,
      db
    );
    assert.strictEqual(replay1.data.kasKantorId, res1.data.kasKantorId);
    assert.strictEqual(
      (db.prepare("SELECT COUNT(*) as c FROM kas_kantor WHERE order_no = ? AND debit > 0").get(ord.orderNo) as any).c,
      1
    );

    // Finalize Stage 5 cost & Stage 6 supervision approval so subsequent pelunasan installment is eligible per assertOrderPaymentEligible
    orderService.verifyOrderCost(
      ord.orderNo,
      { finalBiayaSamsat: 700000, finalBiayaJasa: 300000, finalTotalBiaya: 1000000 },
      svpUser as any
    );
    orderService.approveOrderDocuments(ord.orderNo, 6, svpUser as any, ["Notice Pajak"]);

    // Different payment resource with same idempotency key -> 409 IDEMPOTENCY_CONFLICT
    financeService.recordPayment(
      invBefore.id,
      600000,
      {
        metodePembayaran: bankPm.nama_metode,
        paymentMethodId: bankPm.id,
        autoVerify: false,
        catatan: "Pelunasan sisa menunggu verifikasi",
      },
      financeUser as any
    );
    const allPaysMid = dbFinanceRepository.getPaymentsByOrderNo(ord.orderNo);
    const payRow2 = allPaysMid.find((p) => p.payment_id !== payRow1.payment_id)!;
    assert.ok(payRow2, "Second pending payment row must exist");

    assert.throws(
      () =>
        verifyInvoicePaymentAtomic(
          payRow2.payment_id!,
          invBefore.invoiceNo!,
          svpUser.userId,
          svpUser.role,
          idem1,
          db
        ),
      (err: any) => err?.statusCode === 409 && err?.code === "IDEMPOTENCY_CONFLICT"
    );

    // Inspect raw DB columns directly (BUG-09C fix): finance_invoices AND orders must BOTH already reflect PARTIAL 400,000!
    const rawInvAfter1 = db
      .prepare("SELECT status, dibayar, sisa, profit_final, profit_status, data_json FROM finance_invoices WHERE id = ?")
      .get(invBefore.id) as any;
    const rawOrdAfter1 = db
      .prepare("SELECT payment_status, data_json FROM orders WHERE order_no = ?")
      .get(ord.orderNo) as any;
    const parsedOrd1 = JSON.parse(rawOrdAfter1.data_json);

    assert.strictEqual(rawInvAfter1.status, "PARTIAL");
    assert.strictEqual(Number(rawInvAfter1.dibayar), 400000);
    assert.strictEqual(Number(rawInvAfter1.sisa), 600000);
    assert.strictEqual(rawInvAfter1.profit_status, "PENDING");
    assert.ok(Number(rawInvAfter1.profit_final) > 0, "Proportional profit must be computed on partial paid");
    assert.strictEqual(rawOrdAfter1.payment_status, "Kurang Bayar");
    assert.strictEqual(parsedOrd1.payment.isPaymentVerified, true);
    assert.strictEqual(parsedOrd1.payment.dibayar, 400000);
    assert.strictEqual(parsedOrd1.payment.kurang, 600000);
    assert.strictEqual(parsedOrd1.payment.statusPembayaran, "Kurang Bayar");
    assert.strictEqual(parsedOrd1.payment.paymentRecords[0].statusVerifikasi, "TERVERIFIKASI");

    // 2) Verify pelunasan (600,000) via HTTP route POST /api/finance/invoices/:id/payments/:paymentId/verify
    const httpVerifRes = await fetch(
      `${baseUrl}/api/finance/invoices/${encodeURIComponent(invBefore.invoiceNo!)}/payments/${encodeURIComponent(payRow2.payment_id!)}/verify`,
      {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${financeToken}`,
          "X-Idempotency-Key": crypto.randomUUID(),
        },
      }
    );
    assert.strictEqual(httpVerifRes.status, 200);

    const rawInvAfter2 = db
      .prepare("SELECT status, dibayar, sisa, profit_final, profit_status FROM finance_invoices WHERE id = ?")
      .get(invBefore.id) as any;
    const rawOrdAfter2 = db
      .prepare("SELECT payment_status, data_json FROM orders WHERE order_no = ?")
      .get(ord.orderNo) as any;
    const parsedOrd2 = JSON.parse(rawOrdAfter2.data_json);
    const kasAfter2 = db
      .prepare("SELECT * FROM kas_kantor WHERE order_no = ? AND debit > 0")
      .all(ord.orderNo) as any[];

    assert.strictEqual(rawInvAfter2.status, "PAID");
    assert.strictEqual(Number(rawInvAfter2.dibayar), 1000000);
    assert.strictEqual(Number(rawInvAfter2.sisa), 0);
    assert.strictEqual(Number(rawInvAfter2.profit_final), 300000);
    assert.strictEqual(rawInvAfter2.profit_status, "REALIZED");
    assert.strictEqual(rawOrdAfter2.payment_status, "Lunas");
    assert.strictEqual(parsedOrd2.payment.dibayar, 1000000);
    assert.strictEqual(parsedOrd2.payment.kurang, 0);
    assert.strictEqual(parsedOrd2.payment.statusPembayaran, "Lunas");
    assert.strictEqual(kasAfter2.length, 2, "Exactly two Debit entries in kas_kantor for two payments");

    // Sync stores and confirm Data Penjualan & Belum Bayar have pendingPaymentAmount === 0
    await apiOrder.initFromApi();
    await apiFinance.initFromApi();
    financeStore.syncFromRepository();
    const syncedOrd = dbOrderRepository.getByOrderNo(ord.orderNo)!;
    const syncedInv = dbFinanceRepository.getInvoiceByOrderNo(ord.orderNo)!;
    assert.strictEqual((syncedInv as any).pendingPaid, 0);
    const contractRowAfter = projectOrderToContractRow(syncedOrd, syncedInv, false);
    assert.strictEqual(contractRowAfter.pendingPaymentAmount, 0, "Data Penjualan pendingPaymentAmount must be 0 after verification");
    assert.strictEqual(contractRowAfter["Status Pembayaran"], "Lunas");
    assert.strictEqual(
      financeStore.getBelumBayarList().some((b) => b.orderNo === ord.orderNo),
      false,
      "Settled & verified order must not remain in Belum & Kurang Bayar"
    );

    // Double verification attempt with a new key fails cleanly with 409 PAYMENT_ALREADY_VERIFIED
    assert.throws(
      () =>
        verifyInvoicePaymentAtomic(
          payRow2.payment_id!,
          invBefore.invoiceNo!,
          svpUser.userId,
          svpUser.role,
          crypto.randomUUID(),
          db
        ),
      (err: any) => err?.statusCode === 409 && err?.code === "PAYMENT_ALREADY_VERIFIED"
    );
  });

  await t.test("BUG-14B & BUG-14C: Mutasi LD operational Pending stays separate from pending payment, cancelled resolves 0, and draft invoice remains protected", async () => {
    const mutasiRes = await financeStore.addContractDataAsync("mutasi-antar-daerah", [
      {
        "Nama Customer": "Batch2 Mutasi LD Operational Pending",
        "Nomor HP": "081211110005",
        "Plat No": "B 9005 B2M",
        Alamat: "Jl. Mutasi LD No. 5",
        "Jenis Pengurusan": "Mutasi Luar Daerah",
        "Biaya Pokok Samsat": 1000000,
        "Biaya Jasa": 500000,
        "Total Tagihan Konsumen": 1500000,
        "Uang Masuk dari Konsumen": 0,
      },
    ]);
    assert.strictEqual(
      mutasiRes.success,
      true,
      `Mutasi LD addContractDataAsync must succeed: ${JSON.stringify(mutasiRes.error)}`
    );
    const mutasiOrdNo = mutasiRes.savedOrderNos?.[0]!;
    await apiOrder.initFromApi();
    await apiFinance.initFromApi();
    financeStore.syncFromRepository();

    const mutasiOrd = dbOrderRepository.getByOrderNo(mutasiOrdNo)!;
    const mutasiInv = dbFinanceRepository.getInvoiceByOrderNo(mutasiOrdNo)!;
    const mutasiRow = projectOrderToContractRow(mutasiOrd, mutasiInv, false);
    assert.strictEqual(mutasiRow["Status Pengerjaan"], "Pending", "Mutasi LD default operational status is Pending");
    assert.strictEqual(mutasiRow["Status Pembayaran"], "Belum Bayar");
    assert.strictEqual(mutasiRow.pendingPaymentAmount, 0, "Operational Pending MUST NOT leak into pendingPaymentAmount");

    const belumMutasi = financeStore.getBelumBayarList().find((b) => b.orderNo === mutasiOrdNo);
    assert.ok(belumMutasi, "Unpaid Mutasi LD appears in Belum Bayar because sisa > 0");
    assert.strictEqual(belumMutasi.pendingPaymentAmount, 0, "Belum Bayar must NOT show Menunggu Verifikasi for operational Pending");

    // Cancelled row guard in resolvePendingPaymentAmount
    assert.strictEqual(
      resolvePendingPaymentAmount({
        payment: { tipePembayaran: "Bayar di Awal", isPaymentVerified: false, nominalDibayarAwal: 300000 },
        verifiedPaid: 0,
        isCancelled: true,
      }),
      0
    );

    // Draft estimate protection (is_draft_estimate === 1) stays enforced on verifyInvoicePaymentAtomic
    const draftOrdNo = `ORD-DRAFT-B2-${Date.now()}`;
    const draftInvNo = `INV-DRAFT-B2-${Date.now()}`;
    db.prepare(
      `INSERT INTO orders (order_no, customer, nomor_hp, layanan, nopol, data_json)
       VALUES (?, 'Draft Cust', '081211119999', ?, 'B 9009 DRF', '{}')`
    ).run(draftOrdNo, layananName);
    db.prepare(
      `INSERT INTO finance_invoices (invoice_no, order_no, customer, layanan, status, total_tagihan, dibayar, sisa, is_draft_estimate, data_json)
       VALUES (?, ?, 'Draft Cust', ?, 'UNPAID', 500000, 0, 500000, 1, '{}')`
    ).run(draftInvNo, draftOrdNo, layananName);
    const pmSnap = JSON.stringify({
      id: bankPm.id,
      nama_metode: bankPm.nama_metode,
      bank: bankPm.bank || "BCA",
      nama_rekening: bankPm.nama_rekening || "PT SUN89",
      nomor_rekening: bankPm.nomor_rekening || "0001",
    });
    const draftPayId = `pay-${crypto.randomUUID()}`;
    db.prepare(
      `INSERT INTO invoice_payments (payment_id, invoice_no, order_no, nominal, tanggal_bayar, metode_pembayaran, metode_pembayaran_id, payment_method_snapshot, status_verifikasi)
       VALUES (?, ?, ?, 500000, '2026-11-24', ?, ?, ?, 'MENUNGGU_VERIFIKASI')`
    ).run(draftPayId, draftInvNo, draftOrdNo, bankPm.nama_metode, bankPm.id, pmSnap);

    assert.throws(
      () =>
        verifyInvoicePaymentAtomic(
          draftPayId,
          draftInvNo,
          svpUser.userId,
          svpUser.role,
          crypto.randomUUID(),
          db
        ),
      (err: any) => err?.statusCode === 400 && err?.code === "INVOICE_IS_DRAFT"
    );
  });
});
