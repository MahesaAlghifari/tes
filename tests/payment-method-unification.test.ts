/**
 * Tahap 7 (Kategori 3) — Metode Pembayaran Data Source Unification Tests
 * Verifies all 10 mandatory Category 3 scenarios:
 *  1. Valid list from API /api/payment-methods via paymentMethodStore & backend endpoint
 *  2. API returns 200 [] -> hasSynced=true, error=null, methods=[] (zero dummy creation)
 *  3. API fails (HTTP 500 / 401) -> explicit error state, hasSynced=false, zero dummy fallback, 401 event dispatched
 *  4. Retry recovery via initFromApi() -> clears error & stale state cleanly
 *  5. Active payment methods (status === "Aktif") available in getActive() for new transactions
 *  6. Inactive payment methods (status === "Nonaktif") excluded from getActive() and rejected by backend guard
 *  7. Historical transactions using Nonaktif methods preserve paymentMethodSnapshot & read-only getById() display
 *  8. paymentMethodId / payment_method_id & snapshot consistency across Order, Verification/Kas Kantor, and Cashback Payout
 *  9. Zero dummy fallback or auto-created bank/QRIS methods in frontend store & UI consumers
 * 10. Payment verification (TERVERIFIKASI) and invoice Lunas / Bayar di Awal business rules remain intact
 */

import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import http from "node:http";
import { createApp } from "../server/src/app";
import { db, initDatabase } from "../server/src/database/db";
import { generateToken, TokenPayload } from "../server/src/utils/crypto";
import { paymentMethodService } from "../server/src/services/paymentMethodService";
import { orderService } from "../server/src/services/orderService";
import { financeService } from "../server/src/services/financeService";
import { dbFinanceRepository } from "../server/src/repositories/dbFinanceRepository";

function startStubServer(
  handler: (req: http.IncomingMessage, res: http.ServerResponse) => void
): Promise<{ server: http.Server; baseUrl: string }> {
  return new Promise((resolve) => {
    const server = http.createServer(handler);
    server.listen(0, "127.0.0.1", () => {
      const addr = server.address();
      const port = typeof addr === "object" && addr ? addr.port : 0;
      resolve({ server, baseUrl: `http://127.0.0.1:${port}` });
    });
  });
}

test("Metode Pembayaran Unification — Store Lifecycle, States, Guards & Historical Integrity", async (t) => {
  const storageMap = new Map<string, string>();
  const dispatchedEvents: string[] = [];
  const prevWindow = (globalThis as any).window;
  const prevAuthToken = process.env.AUTH_TOKEN;

  type StubMode = "fail500" | "fail401" | "empty" | "ok";
  let mode: StubMode = "fail500";
  let releaseResponse: (() => void) | null = null;

  const sampleMethods = [
    {
      id: "pm-bca-active",
      nama_metode: "Transfer Bank",
      bank: "BCA",
      nama_rekening: "PT Biro Jasa SUN89 Abadi",
      nomor_rekening: "7720192831",
      status: "Aktif" as const,
    },
    {
      id: "pm-tunai-active",
      nama_metode: "Tunai",
      bank: "Tunai",
      nama_rekening: "",
      nomor_rekening: "",
      status: "Aktif" as const,
    },
    {
      id: "pm-mandiri-legacy",
      nama_metode: "Transfer Bank",
      bank: "Mandiri",
      nama_rekening: "SUN89 Legacy",
      nomor_rekening: "13000999888",
      status: "Nonaktif" as const,
    },
  ];

  const stub = await startStubServer((req, res) => {
    if (req.url?.includes("/permissions")) {
      res.setHeader("Content-Type", "application/json");
      res.end(JSON.stringify({ success: true, data: {} }));
      return;
    }
    if (req.url?.includes("/payment-methods")) {
      const send = () => {
        res.setHeader("Content-Type", "application/json");
        if (mode === "fail500") {
          res.statusCode = 500;
          res.end(JSON.stringify({ success: false, message: "Master Metode Pembayaran DB down" }));
          return;
        }
        if (mode === "fail401") {
          res.statusCode = 401;
          res.end(JSON.stringify({ success: false, message: "Sesi berakhir" }));
          return;
        }
        if (mode === "empty") {
          res.end(JSON.stringify({ success: true, data: [] }));
          return;
        }
        res.end(JSON.stringify({ success: true, data: sampleMethods }));
      };

      if (releaseResponse) {
        const prevRelease = releaseResponse;
        releaseResponse = () => {
          prevRelease();
          send();
        };
        return;
      }
      send();
      return;
    }
    res.statusCode = 404;
    res.end(JSON.stringify({ success: false }));
  });

  try {
    (globalThis as any).window = {
      localStorage: {
        getItem: (k: string) => storageMap.get(k) ?? null,
        setItem: (k: string, v: string) => storageMap.set(k, String(v)),
        removeItem: (k: string) => storageMap.delete(k),
      },
      dispatchEvent: (ev: { type?: string }) => {
        if (ev?.type) dispatchedEvents.push(ev.type);
        return true;
      },
      CustomEvent: class {
        type: string;
        constructor(type: string) {
          this.type = type;
        }
      },
    };

    const { APP_CONFIG } = await import("../src/app/config/appConfig");
    const prevApiBase = APP_CONFIG.apiBaseUrl;
    APP_CONFIG.apiBaseUrl = stub.baseUrl;

    const { permissionStore } = await import("../src/app/data/permissionStore");
    const { paymentMethodStore } = await import("../src/app/data/paymentMethodStore");
    const { resolvePaymentMethodCellData } = await import(
      "../src/app/components/finance/PaymentMethodBadgeCell"
    );

    try {
      storageMap.clear();
      permissionStore.clearSession();
      storageMap.set("auth_token", "test-pm-unification-token");
      storageMap.set("auth_user", JSON.stringify({ role: "administrator", nama: "Tester" }));
      permissionStore.hydrateSession("administrator", { notify: false });

      await t.test("Scenario 3: API HTTP 500 exposes explicit error, hasSynced=false, methods=[] (no dummy fallback)", async () => {
        mode = "fail500";
        await paymentMethodStore.initFromApi();
        assert.deepEqual(paymentMethodStore.getAll(), []);
        assert.deepEqual(paymentMethodStore.getActive(), []);
        assert.equal(paymentMethodStore.hasSynced(), false);
        assert.ok(paymentMethodStore.getError()?.includes("Master Metode Pembayaran DB down"));
      });

      await t.test("Scenario 3b: API HTTP 401 dispatches sun89_auth_unauthorized and never seeds dummy data", async () => {
        dispatchedEvents.length = 0;
        mode = "fail401";
        await paymentMethodStore.initFromApi();
        assert.equal(paymentMethodStore.getAll().length, 0);
        assert.ok(dispatchedEvents.includes("sun89_auth_unauthorized"));
      });

      await t.test("Scenario 2: API HTTP 200 [] marks hasSynced=true with error=null and zero auto-created methods", async () => {
        mode = "empty";
        await paymentMethodStore.initFromApi();
        assert.deepEqual(paymentMethodStore.getAll(), []);
        assert.deepEqual(paymentMethodStore.getActive(), []);
        assert.equal(paymentMethodStore.hasSynced(), true);
        assert.equal(paymentMethodStore.getError(), null);
        assert.equal(paymentMethodStore.isStale(), false);
      });

      await t.test("Scenario 1 & 4 & 5 & 6: Retry recovers valid list, tracks loading, and splits Aktif vs Nonaktif cleanly", async () => {
        mode = "fail500";
        await paymentMethodStore.initFromApi();
        assert.equal(paymentMethodStore.isStale(), true, "Prior synced state should become stale after transient failure");

        mode = "ok";
        let resolvedPending = false;
        releaseResponse = () => {
          resolvedPending = true;
        };
        const retryPromise = paymentMethodStore.initFromApi();
        assert.equal(resolvedPending, false);
        releaseResponse!();
        releaseResponse = null;
        await retryPromise;

        assert.equal(paymentMethodStore.isLoading(), false);
        assert.equal(paymentMethodStore.hasSynced(), true);
        assert.equal(paymentMethodStore.getError(), null);
        assert.equal(paymentMethodStore.isStale(), false);

        const all = paymentMethodStore.getAll();
        const active = paymentMethodStore.getActive();
        assert.equal(all.length, 3);
        assert.equal(active.length, 2, "Only Aktif methods are exposed for new transactions");
        assert.deepEqual(
          active.map((m) => m.id).sort(),
          ["pm-bca-active", "pm-tunai-active"]
        );
        assert.equal(active.some((m) => m.id === "pm-mandiri-legacy"), false);
        assert.equal(paymentMethodStore.getById("pm-mandiri-legacy")?.status, "Nonaktif");
      });

      await t.test("Scenario 7: Historical records with Nonaktif method preserve snapshot and fallback lookup display", () => {
        // Explicit embedded snapshot takes precedence and preserves exact account info even when Nonaktif
        const withSnapshot = resolvePaymentMethodCellData({
          paymentMethodId: "pm-mandiri-legacy",
          paymentMethodSnapshot: JSON.stringify({
            id: "pm-mandiri-legacy",
            nama_metode: "Transfer Bank",
            bank: "Mandiri",
            nomor_rekening: "13000999888",
            nama_rekening: "SUN89 Legacy",
          }),
        });
        assert.equal(withSnapshot.hasMethod, true);
        assert.equal(withSnapshot.isCash, false);
        assert.equal(withSnapshot.methodLabel, "Transfer Bank");
        assert.equal(withSnapshot.bankLabel, "Mandiri");
        assert.equal(withSnapshot.nomorRekening, "13000999888");
        assert.equal(withSnapshot.namaPemilikRekening, "SUN89 Legacy");

        // Read-only fallback via paymentMethodStore.getById() works for Nonaktif historical IDs without snapshot
        const fallbackFromStore = resolvePaymentMethodCellData({
          paymentMethodId: "pm-mandiri-legacy",
        });
        assert.equal(fallbackFromStore.hasMethod, true);
        assert.equal(fallbackFromStore.methodLabel, "Transfer Bank");
        assert.equal(fallbackFromStore.bankLabel, "Mandiri");
        assert.equal(fallbackFromStore.nomorRekening, "13000999888");
      });
    } finally {
      APP_CONFIG.apiBaseUrl = prevApiBase;
      permissionStore.clearSession();
    }
  } finally {
    if (prevAuthToken === undefined) delete process.env.AUTH_TOKEN;
    else process.env.AUTH_TOKEN = prevAuthToken;
    if (prevWindow === undefined) delete (globalThis as any).window;
    else (globalThis as any).window = prevWindow;
    await new Promise<void>((resolve) => stub.server.close(() => resolve()));
  }
});

test("Metode Pembayaran Unification — Backend SSOT, Guards, IDs & Payment Verification", async (t) => {
  initDatabase({ runSchema: true });

  const adminUser: TokenPayload = {
    userId: "2",
    email: "admin@birojasa.com",
    nama: "Admin Operasional",
    role: "admin",
  };
  const adminToken = generateToken(adminUser);

  const app = createApp();
  const server = http.createServer(app);
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", () => resolve()));
  const addr = server.address() as any;
  const baseUrl = `http://127.0.0.1:${addr.port}`;

  try {
    // Create active BCA + legacy BNI (which will later be deactivated) on isolated DB
    const uniqueSuffix = Date.now().toString().slice(-6);
    const activeBca = paymentMethodService.create(
      {
        nama_metode: "Transfer Bank",
        bank: "BCA",
        nama_rekening: "PT SUN89 TEST",
        nomor_rekening: `772${uniqueSuffix}`,
        status: "Aktif",
      },
      adminUser
    );
    const legacyBni = paymentMethodService.create(
      {
        nama_metode: "Transfer Bank",
        bank: "BNI",
        nama_rekening: "PT SUN89 LEGACY",
        nomor_rekening: `889${uniqueSuffix}`,
        status: "Aktif",
      },
      adminUser
    );

    await t.test("Scenario 1 & 5: Express /api/payment-methods returns DB methods and activeOnly filters accurately", async () => {
      const resAll = await fetch(`${baseUrl}/api/payment-methods`, {
        headers: { Authorization: `Bearer ${adminToken}` },
      });
      assert.equal(resAll.status, 200);
      const bodyAll = (await resAll.json()) as any;
      assert.equal(bodyAll.success, true);
      assert.ok(bodyAll.data.some((m: any) => m.id === activeBca.id));
      assert.ok(bodyAll.data.some((m: any) => m.id === legacyBni.id));

      const resActive = await fetch(`${baseUrl}/api/payment-methods?activeOnly=true`, {
        headers: { Authorization: `Bearer ${adminToken}` },
      });
      assert.equal(resActive.status, 200);
      const bodyActive = (await resActive.json()) as any;
      assert.equal(bodyActive.success, true);
      assert.ok(bodyActive.data.every((m: any) => m.status === "Aktif"));
    });

    await t.test("Scenario 6, 7, 8 & 10: Order lifecycle, verification, historical snapshot after Nonaktif, and inactive guard", () => {
      // Create order using legacyBni while it is still Aktif (Bayar di Awal)
      const createdOrder = orderService.createOrder(
        {
          customer: "Customer PM Unification",
          nomorHP: "081299990001",
          layanan: "Perpanjangan 1 Tahun",
          nopol: "B 8989 PMU",
          biayaJasa: 350000,
          totalEstimasi: 1000000,
          paymentMethodIdMasuk: legacyBni.id,
          payment: {
            tipePembayaran: "Bayar di Awal",
            paymentMethodId: legacyBni.id,
            metodePembayaran: "Transfer Bank",
            namaBank: legacyBni.bank,
            nomorRekening: legacyBni.nomor_rekening,
            namaRekening: legacyBni.nama_rekening,
            totalBiaya: 1000000,
            dibayar: 1000000,
            buktiPembayaran: { fileName: "bukti_lunas_pm.jpg", fileType: "image" },
          },
        } as any,
        adminUser
      );

      assert.equal((createdOrder as any).paymentMethodIdMasuk, legacyBni.id);
      assert.equal(createdOrder.payment.paymentRecords?.[0]?.paymentMethodId, legacyBni.id);
      assert.ok(createdOrder.payment.paymentRecords?.[0]?.paymentMethodSnapshot);

      // Verify payment -> Scenario 10: must be TERVERIFIKASI / Lunas and persist metode_pembayaran_id + kas_kantor.payment_method_id
      const verifiedOrder = orderService.verifyPayment(createdOrder.orderNo, adminUser);
      assert.equal(verifiedOrder.payment.isPaymentVerified, true);
      assert.equal(verifiedOrder.payment.statusPembayaran, "Lunas");
      const invoicePayments = dbFinanceRepository.getPaymentsByOrderNo(createdOrder.orderNo);
      assert.equal(invoicePayments.length, 1);
      assert.equal(invoicePayments[0].status_verifikasi, "TERVERIFIKASI");
      assert.equal(invoicePayments[0].metode_pembayaran_id, legacyBni.id);
      assert.ok(invoicePayments[0].kas_kantor_id);

      const kasMasukRow = db
        .prepare("SELECT payment_method_id, payment_method_snapshot FROM kas_kantor WHERE id = ?")
        .get(invoicePayments[0].kas_kantor_id!) as
        | { payment_method_id?: string | null; payment_method_snapshot?: string | null }
        | undefined;
      assert.equal(kasMasukRow?.payment_method_id, legacyBni.id);
      assert.ok(String(kasMasukRow?.payment_method_snapshot || "").includes("BNI"));

      // Referenced payment method must block hard-delete (409 CANNOT_DELETE_REFERENCED_PAYMENT_METHOD),
      // and must be deactivated explicitly via update(..., { status: "Nonaktif" })
      assert.throws(
        () => paymentMethodService.delete(legacyBni.id, adminUser),
        (err: any) => err?.code === "CANNOT_DELETE_REFERENCED_PAYMENT_METHOD"
      );
      const deactivatedPm = paymentMethodService.update(legacyBni.id, { status: "Nonaktif" }, adminUser);
      assert.equal(deactivatedPm.status, "Nonaktif");
      assert.equal(paymentMethodService.getById(legacyBni.id)?.status, "Nonaktif");

      // Verify historical invoice payment still retains immutable snapshot & ID even though Nonaktif
      const histPayments = dbFinanceRepository.getPaymentsByOrderNo(createdOrder.orderNo);
      assert.equal(histPayments[0].metode_pembayaran_id, legacyBni.id);
      assert.ok(String(histPayments[0].payment_method_snapshot || "").includes("BNI"));

      // Attempt NEW order using Nonaktif legacyBni -> must fail cleanly (INVALID_PAYMENT_METHOD or PAYMENT_METHOD_INACTIVE)
      assert.throws(
        () =>
          orderService.createOrder(
            {
              customer: "Customer Reject Inactive",
              nomorHP: "081299990002",
              layanan: "Perpanjangan 1 Tahun",
              nopol: "B 8990 PMU",
              biayaJasa: 350000,
              totalEstimasi: 500000,
              payment: {
                tipePembayaran: "Bayar di Awal",
                paymentMethodId: legacyBni.id,
                metodePembayaran: "Transfer Bank",
                namaBank: "BNI",
                totalBiaya: 500000,
                dibayar: 500000,
                buktiPembayaran: { fileName: "bukti_reject.jpg", fileType: "image" },
              },
            },
            adminUser
          ),
        (err: any) => err?.code === "INVALID_PAYMENT_METHOD" || err?.code === "PAYMENT_METHOD_INACTIVE"
      );

      // Verify overpayment cashback payout rejects Nonaktif paymentMethodId and succeeds with activeBca ID
      const overpaymentOrder = orderService.createOrder(
        {
          customer: "Customer Cashback PM",
          nomorHP: "081299990003",
          layanan: "Perpanjangan 1 Tahun",
          nopol: "B 8991 PMU",
          biayaJasa: 300000,
          totalEstimasi: 800000,
          payment: {
            tipePembayaran: "Bayar di Awal",
            paymentMethodId: activeBca.id,
            metodePembayaran: "Transfer Bank",
            namaBank: activeBca.bank,
            nomorRekening: activeBca.nomor_rekening,
            namaRekening: activeBca.nama_rekening,
            totalBiaya: 800000,
            dibayar: 950000,
            buktiPembayaran: { fileName: "bukti_overpay.jpg", fileType: "image" },
          },
        },
        adminUser
      );
      orderService.verifyPayment(overpaymentOrder.orderNo, adminUser);
      const billingRow = db
        .prepare("SELECT id FROM finance_invoices WHERE order_no = ?")
        .get(overpaymentOrder.orderNo) as { id: number } | undefined;
      assert.ok(billingRow?.id, "Verified overpayment order should produce finance_invoices record");
      const billingInvoice = financeService.getInvoiceById(billingRow!.id)!;

      // Mark order as completed / SPV approved in sandbox DB so cashback payout security gate passes cleanly
      const orderRow = db
        .prepare("SELECT data_json FROM orders WHERE order_no = ?")
        .get(overpaymentOrder.orderNo) as { data_json: string };
      const parsedOrderData = JSON.parse(orderRow.data_json);
      parsedOrderData.currentStep = 8;
      parsedOrderData.currentStageName = "Selesai";
      parsedOrderData.approvedBySpv = true;
      parsedOrderData.stage5CostVerified = true;
      parsedOrderData.finalCost = 800000;
      db.prepare("UPDATE orders SET current_step = 8, data_json = ? WHERE order_no = ?").run(
        JSON.stringify(parsedOrderData),
        overpaymentOrder.orderNo
      );

      assert.throws(
        () =>
          financeService.payoutCashback(
            billingRow!.id,
            {
              nominal: 150000,
              paymentType: "KELEBIHAN",
              penerima: "Customer Cashback PM",
              bank: "BNI",
              noRekening: legacyBni.nomor_rekening || "",
              namaRekening: legacyBni.nama_rekening || "",
              buktiPembayaran: { fileName: "cb_reject.jpg", fileType: "image" },
              paymentMethodId: legacyBni.id,
              idempotencyKey: `cb-reject-${Date.now()}`,
            } as any,
            adminUser
          ),
        (err: any) => err?.code === "PAYMENT_METHOD_INACTIVE"
      );

      financeService.payoutCashback(
        billingRow!.id,
        {
          nominal: 150000,
          paymentType: "KELEBIHAN",
          penerima: "Customer Cashback PM",
          bank: activeBca.bank,
          noRekening: activeBca.nomor_rekening || "",
          namaRekening: activeBca.nama_rekening || "",
          buktiPembayaran: { fileName: "cb_ok.jpg", fileType: "image" },
          paymentMethodId: activeBca.id,
          idempotencyKey: `cb-ok-${Date.now()}`,
          expectedVersion: Number((billingInvoice as any).payoutVersion ?? 0),
        } as any,
        adminUser
      );

      const kasKeluarRow = db
        .prepare(
          "SELECT payment_method_id, payment_method_snapshot FROM kas_kantor WHERE kredit > 0 AND order_no = ? ORDER BY rowid DESC LIMIT 1"
        )
        .get(overpaymentOrder.orderNo) as
        | { payment_method_id?: string | null; payment_method_snapshot?: string | null }
        | undefined;
      assert.equal(kasKeluarRow?.payment_method_id, activeBca.id);
      assert.ok(String(kasKeluarRow?.payment_method_snapshot || "").includes(activeBca.id));
    });

    await t.test("Scenario 9: Source audit confirms zero DEFAULT_PAYMENT_METHODS or hardcoded QRIS fallback", () => {
      const repoRoot = process.cwd();
      const checkedFiles = [
        "src/app/data/paymentMethodStore.ts",
        "src/app/components/BuatOrder.tsx",
        "src/app/components/finance/TieredPaymentMethodSelect.tsx",
        "src/app/components/FinanceContent.tsx",
        "src/app/components/FinancePaymentMethodSummary.tsx",
      ];
      for (const rel of checkedFiles) {
        const content = fs.readFileSync(path.join(repoRoot, rel), "utf8");
        assert.equal(
          content.includes("DEFAULT_PAYMENT_METHODS"),
          false,
          `${rel} must not contain DEFAULT_PAYMENT_METHODS`
        );
      }
      const buatOrderContent = fs.readFileSync(
        path.join(repoRoot, "src/app/components/BuatOrder.tsx"),
        "utf8"
      );
      assert.equal(
        buatOrderContent.includes('.includes("BCA") ?'),
        false,
        "BuatOrder.tsx must resolve bank strictly via paymentMethodId instead of string heuristic"
      );
    });
  } finally {
    await new Promise<void>((resolve) => server.close(() => resolve()));
  }
});
