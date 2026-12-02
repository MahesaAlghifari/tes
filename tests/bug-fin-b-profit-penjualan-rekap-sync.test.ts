import "./setup-test-portal-shim";
import test from "node:test";
import assert from "node:assert/strict";
import http from "node:http";
import React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { MemoryRouter } from "react-router";
import { createApp } from "../server/src/app";
import { getDb } from "../server/src/database/db";
import { orderService } from "../server/src/services/orderService";
import { financeService } from "../server/src/services/financeService";
import { dbFinanceRepository } from "../server/src/repositories/dbFinanceRepository";
import { dbOrderRepository } from "../server/src/repositories/dbOrderRepository";
import { dbPaymentMethodRepository } from "../server/src/repositories/dbPaymentMethodRepository";
import { dbPermissionRepository } from "../server/src/repositories/dbPermissionRepository";
import { generateToken, hashPassword } from "../server/src/utils/crypto";
import { orderStore } from "../src/app/data/orderStore";
import { financeStore } from "../src/app/data/financeStore";
import { permissionStore } from "../src/app/data/permissionStore";
import { paymentMethodStore } from "../src/app/data/paymentMethodStore";
import { orderRepository } from "../src/data/repositories/orderRepository";
import { financeRepository } from "../src/data/repositories/financeRepository";
import { ApiOrderProvider } from "../src/data/api/apiOrderProvider";
import { ApiFinanceProvider } from "../src/data/api/apiFinanceProvider";
import { ProfitReconciliationView } from "../src/app/components/finance/ProfitReconciliationView";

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

function setFrontendSessionRole(role: string, nama = "Finance Verifier", token?: string) {
  (globalThis as any).localStorage.setItem(
    "auth_user",
    JSON.stringify({ userId: `usr-ui-${role}`, nama, role })
  );
  if (token) {
    (globalThis as any).localStorage.setItem("auth_token", token);
    process.env.AUTH_TOKEN = token;
  }
  permissionStore.hydrateSession(role);
}

test("BUG-FIN-B: Restore Data Penjualan visibility for is_archived = 2 orders in parity with Profit", async (t) => {
  const prevAuthToken = process.env.AUTH_TOKEN;
  const origFetch = globalThis.fetch;
  const { server, baseUrl } = await startTestServer();
  let apiOrder: ApiOrderProvider | undefined;
  globalThis.fetch = (input: any, init?: any) => {
    if (typeof input === "string" && input.startsWith("/api")) {
      return origFetch(`${baseUrl}${input}`, init);
    }
    return origFetch(input, init);
  };
  t.after(() => {
    globalThis.fetch = origFetch;
    dbPermissionRepository.resetToDefaults();
    process.env.AUTH_TOKEN = prevAuthToken;
    apiOrder?.destroy();
    orderRepository.setProvider(new ApiOrderProvider());
    financeRepository.setProvider(new ApiFinanceProvider());
    server.close();
  });

  const db = getDb();
  dbPermissionRepository.resetToDefaults();

  const ensureUser = (email: string, nama: string, role: string, jabatan: string) => {
    const existing = db.prepare("SELECT id FROM users WHERE email = ?").get(email) as any;
    let userIdStr = existing ? `usr-${existing.id}` : "";
    if (!existing) {
      const { hash, salt } = hashPassword("Test123456!");
      const ins = db
        .prepare(
          `INSERT INTO users (email, password_hash, password_salt, nama, jabatan, role, status, created_at)
           VALUES (?, ?, ?, ?, ?, ?, 'Aktif', datetime('now'))`
        )
        .run(email, hash, salt, nama, jabatan, role);
      userIdStr = `usr-${ins.lastInsertRowid}`;
    }
    return {
      userId: userIdStr,
      nama,
      role,
      jabatan,
      token: generateToken({ userId: userIdStr, email, nama, role, jabatan }),
    };
  };

  const svpSession = ensureUser("svp.finb@test.local", "Admin Super (SVP)", "administrator", "SVP");
  const adminSession = ensureUser("admin.finb@test.local", "Admin Operasional", "admin", "ADMIN");
  const finSession = ensureUser("finance.finb@test.local", "Finance Staff", "finance", "FINANCE");
  const courierSession = ensureUser("courier.finb@test.local", "Courier Staff", "messenger", "MESSENGER");

  const svpActor: any = {
    userId: svpSession.userId,
    employeeId: "EMP-0001",
    nama: svpSession.nama,
    role: "administrator",
    jabatan: "SVP",
  };

  const activePms = dbPaymentMethodRepository.getActive();
  assert.ok(activePms.length >= 1, "Isolated DB must contain at least one active payment method");
  const cashPm = activePms.find((pm) => /tunai|cash/i.test(pm.nama_metode || "")) || activePms[0];
  const bankPm = activePms.find((pm) => !/tunai|cash/i.test(pm.nama_metode || "")) || activePms[0];

  // Clear isolated DB order/invoice/payment/kas ledger tables for deterministic 3 vs 2 reproduction
  // (Operational DB is NEVER touched because run-test-isolated copies DB to a temp sandbox)
  for (const tbl of [
    "invoice_payments",
    "finance_invoices",
    "order_status_history",
    "order_timeline_processes",
    "order_documents",
    "order_corrections",
    "messenger_tasks",
    "orders",
  ]) {
    db.prepare(`DELETE FROM ${tbl}`).run();
  }
  db.prepare("DELETE FROM kas_kantor WHERE order_no IS NOT NULL").run();

  // Create 3 Perpanjangan 5 Tahun orders + 1 archived Perpanjangan 1 Tahun order:
  // 1) ORD_5TH_REKAP_CLEARED -> completed Stage 8, archived (1), then cleared from Rekap Order (is_archived = 2)
  const ordRekapCleared = orderService.createOrder(
    {
      customer: "Gibran Rakabuming Raka FIN-B",
      namaPemilik: "Gibran",
      nomorHP: "081381129744",
      layanan: "Perpanjangan 5 Tahun",
      serviceId: "svc-perp-5th",
      nopol: "B 1231 FINB",
      jenisKendaraan: "Motor",
      wilayahSamsatAsal: "Jakarta Timur",
      biayaSamsat: 210000,
      biayaJasa: 500000,
      biayaAntarJemput: 0,
      totalEstimasi: 710000,
      payment: {
        tipePembayaran: "Bayar di Awal",
        metodePembayaran: cashPm.nama_metode,
        paymentMethodId: cashPm.id,
        totalBiaya: 710000,
        dibayar: 710000,
        nominalDibayarAwal: 710000,
        isPaymentVerified: true,
      },
    },
    svpActor
  );
  // Move through Stage 8 + archive (1) + deleteArchivedOrder (is_archived = 2) cleanly in isolated fixture
  dbOrderRepository.updateOrder(ordRekapCleared.orderNo, {
    currentStep: 8,
    currentStageName: "Dokumen Telah Diterima",
  });
  assert.strictEqual(orderService.archiveOrder(ordRekapCleared.orderNo, svpActor), true);
  assert.strictEqual(orderService.deleteArchivedOrder(ordRekapCleared.orderNo, svpActor), true);
  const sqlRekapRow = db
    .prepare("SELECT is_archived, current_step, current_stage_name FROM orders WHERE order_no = ?")
    .get(ordRekapCleared.orderNo) as any;
  assert.strictEqual(sqlRekapRow.is_archived, 2, "Fixture order must be in is_archived = 2 state");

  // 2) Active Perpanjangan 5 Tahun #1 (is_archived = 0)
  const ord5thActiveA = orderService.createOrder(
    {
      customer: "Hadyadeen Adhari FIN-B",
      namaPemilik: "Hadyadeen",
      nomorHP: "081234567505",
      layanan: "Perpanjangan 5 Tahun",
      serviceId: "svc-perp-5th",
      nopol: "B 5435 FINB",
      wilayahSamsatAsal: "Jakarta Timur",
      biayaSamsat: 80000,
      biayaJasa: 500000,
      biayaAntarJemput: 50000,
      totalEstimasi: 630000,
      payment: {
        tipePembayaran: "Bayar di Awal",
        metodePembayaran: bankPm.nama_metode,
        paymentMethodId: bankPm.id,
        totalBiaya: 630000,
        dibayar: 630000,
        nominalDibayarAwal: 630000,
        isPaymentVerified: true,
      },
    },
    svpActor
  );

  // 3) Active Perpanjangan 5 Tahun #2 (is_archived = 0)
  const ord5thActiveB = orderService.createOrder(
    {
      customer: "Adrian Sabila FIN-B",
      namaPemilik: "Adrian",
      nomorHP: "081234567506",
      layanan: "Perpanjangan 5 Tahun",
      serviceId: "svc-perp-5th",
      nopol: "B 53453 FINB",
      wilayahSamsatAsal: "Jakarta Timur",
      biayaSamsat: 80000,
      biayaJasa: 500000,
      biayaAntarJemput: 50000,
      totalEstimasi: 630000,
      payment: {
        tipePembayaran: "Bayar di Awal",
        metodePembayaran: bankPm.nama_metode,
        paymentMethodId: bankPm.id,
        totalBiaya: 630000,
        dibayar: 630000,
        nominalDibayarAwal: 630000,
        isPaymentVerified: true,
      },
    },
    svpActor
  );

  // 4) Normal archived (is_archived = 1) order in Perpanjangan 1 Tahun for non-regression check
  const ord1thArchived = orderService.createOrder(
    {
      customer: "Arsip Normal FIN-B",
      namaPemilik: "Arsip",
      nomorHP: "081234567111",
      layanan: "Perpanjangan 1 Tahun",
      serviceId: "svc-perp-1th",
      nopol: "B 1111 ARSB",
      wilayahSamsatAsal: "Jakarta Timur",
      biayaSamsat: 400000,
      biayaJasa: 250000,
      biayaAntarJemput: 50000,
      totalEstimasi: 700000,
      payment: {
        tipePembayaran: "Bayar di Awal",
        metodePembayaran: cashPm.nama_metode,
        paymentMethodId: cashPm.id,
        totalBiaya: 700000,
        dibayar: 700000,
        nominalDibayarAwal: 700000,
        isPaymentVerified: true,
      },
    },
    svpActor
  );
  dbOrderRepository.updateOrder(ord1thArchived.orderNo, {
    currentStep: 8,
    currentStageName: "Dokumen Telah Diterima",
  });
  assert.strictEqual(orderService.archiveOrder(ord1thArchived.orderNo, svpActor), true);

  setFrontendSessionRole("administrator", svpSession.nama, svpSession.token);
  apiOrder = new ApiOrderProvider(`${baseUrl}/api`);
  await apiOrder.initFromApi();
  orderRepository.setProvider(apiOrder);

  const apiFinance = new ApiFinanceProvider(`${baseUrl}/api`);
  await apiFinance.initFromApi();
  financeRepository.setProvider(apiFinance);
  financeStore.syncFromRepository();

  await t.test("T1-T11 — Data Penjualan & Profit both show 3 valid Perpanjangan 5 Tahun rows, while OrderTracking & OrderHistory exclude is_archived = 2", async () => {
    // Capture DB financial ledger snapshot BEFORE loading Data Penjualan / Profit
    const invCountBefore = (db.prepare("SELECT COUNT(*) as c FROM finance_invoices").get() as any).c;
    const payCountBefore = (db.prepare("SELECT COUNT(*) as c FROM invoice_payments").get() as any).c;
    const kasCountBefore = (db.prepare("SELECT COUNT(*) as c FROM kas_kantor").get() as any).c;
    const invSumBefore = (db.prepare("SELECT SUM(total_tagihan) as t, SUM(dibayar) as d, SUM(profit_final) as p FROM finance_invoices").get() as any);

    // Refresh provider & store
    await apiOrder!.refresh();
    await apiFinance.initFromApi();
    await paymentMethodStore.initFromApi();
    financeStore.syncFromRepository();

    // T4: OrderTracking (getActiveOrders) MUST NOT contain is_archived = 2 or is_archived = 1
    const activeOrdersMap = orderStore.getActiveOrders();
    const flatActive = Object.values(activeOrdersMap).flat();
    assert.strictEqual(
      flatActive.some((o) => o.orderNo === ordRekapCleared.orderNo),
      false,
      "is_archived = 2 order must NEVER appear in OrderTracking"
    );
    assert.strictEqual(
      flatActive.some((o) => o.orderNo === ord1thArchived.orderNo),
      false,
      "is_archived = 1 order must NOT appear in OrderTracking"
    );
    assert.strictEqual(
      flatActive.some((o) => o.orderNo === ord5thActiveA.orderNo),
      true,
      "Active is_archived = 0 order must appear in OrderTracking"
    );

    // T5 & T14: OrderHistory (getArchivedOrders) MUST contain only is_archived = 1, NOT is_archived = 2
    const archivedList = orderStore.getArchivedOrders();
    assert.strictEqual(
      archivedList.some((o) => o.orderNo === ordRekapCleared.orderNo),
      false,
      "is_archived = 2 order must NEVER appear in OrderHistory"
    );
    assert.strictEqual(
      archivedList.some((o) => o.orderNo === ord1thArchived.orderNo),
      true,
      "Normal is_archived = 1 order must still appear in OrderHistory"
    );

    // T1, T2, T3, T6, T7, T8, T9, T10: Data Penjualan Perpanjangan 5 Tahun has 3 non-duplicated rows
    const perp5Rows = financeStore.getContractData("perpanjangan-5-tahun");
    assert.strictEqual(
      perp5Rows.length,
      3,
      "Data Penjualan Perpanjangan 5 Tahun count must be 3 (including valid is_archived = 2 order)"
    );

    const uniqueOrderNos = new Set(perp5Rows.map((r: any) => r["Nomor Order"] || r.orderNo));
    assert.strictEqual(uniqueOrderNos.size, 3, "Orders in Data Penjualan must not duplicate");
    assert.ok(uniqueOrderNos.has(ordRekapCleared.orderNo));
    assert.ok(uniqueOrderNos.has(ord5thActiveA.orderNo));
    assert.ok(uniqueOrderNos.has(ord5thActiveB.orderNo));

    // Verify invoice mapping & Status Pengerjaan = "Selesai" on is_archived = 2 row
    const clearedContractRow = perp5Rows.find((r: any) => (r["Nomor Order"] || r.orderNo) === ordRekapCleared.orderNo)!;
    const expectedInv = dbFinanceRepository.getInvoiceByOrderNo(ordRekapCleared.orderNo)!;
    assert.strictEqual(clearedContractRow["No Invoice"], expectedInv.invoiceNo);
    assert.strictEqual(clearedContractRow["Jenis Pengurusan"], "Perpanjangan 5 Tahun");
    assert.strictEqual(clearedContractRow["Status Pengerjaan"], "Selesai", "is_archived = 2 order must retain Status Pengerjaan = 'Selesai'");
    assert.strictEqual(clearedContractRow["Status Pembayaran"], "Lunas");
    assert.strictEqual(Number(clearedContractRow["Uang Masuk dari Konsumen"]), 710000);
    assert.strictEqual(Number(clearedContractRow["Biaya Pokok Samsat"]), 210000);
    assert.strictEqual(Number(clearedContractRow["Profit"]), 500000);

    // T2: is_archived = 1 in Perpanjangan 1 Tahun also remains visible in Data Penjualan
    const perp1Rows = financeStore.getContractData("perpanjangan-1-tahun");
    assert.ok(
      perp1Rows.some((r: any) => (r["Nomor Order"] || r.orderNo) === ord1thArchived.orderNo),
      "Normal is_archived = 1 order must remain visible in Data Penjualan"
    );

    // T11: Profit shows 3 berkas for Perpanjangan 5 Tahun (unchanged values)
    const profitApi5th = financeService.getProfitList({ category: "perpanjangan-5-tahun" });
    assert.strictEqual(profitApi5th.length, 3, "Backend Profit API for Perpanjangan 5 Tahun must return 3");

    const profitHtml = renderToStaticMarkup(
      React.createElement(MemoryRouter, null, React.createElement(ProfitReconciliationView))
    );
    assert.ok(profitHtml.includes("Perpanjangan 5 Tahun"), "Profit view must render Perpanjangan 5 Tahun category");
    const tbodyStart = profitHtml.indexOf("<tbody");
    const idx5 = profitHtml.indexOf("Perpanjangan 5 Tahun", tbodyStart > -1 ? tbodyStart : 0);
    const trEnd = profitHtml.indexOf("</tr>", idx5);
    const rowHtml = profitHtml.slice(idx5, trEnd);
    assert.ok(rowHtml.includes("3 Berkas"), `Profit Perpanjangan 5 Tahun row must show 3 Berkas; got: ${rowHtml}`);

    // T12: Zero unintended DB mutations or archive state changes from reading Data Penjualan & Profit
    assert.strictEqual((db.prepare("SELECT COUNT(*) as c FROM finance_invoices").get() as any).c, invCountBefore);
    assert.strictEqual((db.prepare("SELECT COUNT(*) as c FROM invoice_payments").get() as any).c, payCountBefore);
    assert.strictEqual((db.prepare("SELECT COUNT(*) as c FROM kas_kantor").get() as any).c, kasCountBefore);
    const invSumAfter = (db.prepare("SELECT SUM(total_tagihan) as t, SUM(dibayar) as d, SUM(profit_final) as p FROM finance_invoices").get() as any);
    assert.deepStrictEqual(invSumAfter, invSumBefore);
    assert.strictEqual(
      (db.prepare("SELECT is_archived FROM orders WHERE order_no = ?").get(ordRekapCleared.orderNo) as any).is_archived,
      2
    );
  });

  await t.test("T6 & T14 — Edit lookup, deduplication, and in-session deleteArchivedOrder preserve Data Penjualan visibility without duplicating or dropping", async () => {
    // Standard getAllFlat() & getByOrderNo() must NOT leak is_archived = 2
    assert.strictEqual(
      orderRepository.getAllFlat().some((o) => o.orderNo === ordRekapCleared.orderNo),
      false,
      "Standard getAllFlat() must continue to exclude is_archived = 2"
    );
    assert.strictEqual(
      orderRepository.getByOrderNo(ordRekapCleared.orderNo),
      undefined,
      "Standard getByOrderNo() must continue to exclude is_archived = 2"
    );

    // Edit an attribute of the is_archived = 2 order via updateContractDataAsync -> must find order, update DB, and keep is_archived = 2
    const editRes = await financeStore.updateContractDataAsync("perpanjangan-5-tahun", ordRekapCleared.orderNo, {
      "Nama Customer": "Gibran Rakabuming Edited",
    });
    assert.strictEqual(
      editRes.success,
      true,
      `Editing is_archived = 2 order from Data Penjualan must succeed: ${JSON.stringify(editRes)}`
    );
    const afterEditDb = db
      .prepare("SELECT customer, is_archived FROM orders WHERE order_no = ?")
      .get(ordRekapCleared.orderNo) as any;
    assert.strictEqual(afterEditDb.customer, "Gibran Rakabuming Edited");
    assert.strictEqual(afterEditDb.is_archived, 2, "Editing Data Penjualan row must NOT reset is_archived state");

    // In-session archive clearing on ord1thArchived keeps it visible in Data Penjualan immediately & removes from OrderHistory
    assert.strictEqual(apiOrder.deleteArchivedOrder(ord1thArchived.orderNo), true);
    assert.strictEqual(
      apiOrder.getArchivedOrders().some((o) => o.orderNo === ord1thArchived.orderNo),
      false,
      "Cleared archived order must vanish from OrderHistory cache immediately"
    );
    assert.strictEqual(
      apiOrder.getSalesFlat().some((o) => o.orderNo === ord1thArchived.orderNo),
      true,
      "Cleared archived order must remain in sales cache immediately"
    );
    const perp1After = financeStore.getContractData("perpanjangan-1-tahun");
    const matched1After = perp1After.filter((r: any) => (r["Nomor Order"] || r.orderNo) === ord1thArchived.orderNo);
    assert.strictEqual(matched1After.length, 1);
    assert.strictEqual(matched1After[0]["Status Pengerjaan"], "Selesai");
  });

  await t.test("T13 — RBAC enforcement on GET /api/finance/penjualan while preserving standard /api/orders endpoints", async () => {
    // 1. Unauthenticated -> 401
    const unauthRes = await fetch(`${baseUrl}/api/finance/penjualan`);
    assert.strictEqual(unauthRes.status, 401);

    // 2. Courier -> 403
    const courierRes = await fetch(`${baseUrl}/api/finance/penjualan`, {
      headers: { Authorization: `Bearer ${courierSession.token}` },
    });
    assert.strictEqual(courierRes.status, 403);

    // 3. Admin default (even with order-menu.view & order-history.view, but WITHOUT finance-penjualan.view) -> 403
    const adminDefaultMatrix = dbPermissionRepository.getByRole("admin");
    assert.strictEqual(adminDefaultMatrix.modules["finance-penjualan"]?.view, false);
    const adminDeniedRes = await fetch(`${baseUrl}/api/finance/penjualan`, {
      headers: { Authorization: `Bearer ${adminSession.token}` },
    });
    assert.strictEqual(adminDeniedRes.status, 403, "Role without finance-penjualan:view must get 403 on GET /api/finance/penjualan");

    // 4. Grant finance-penjualan.view to admin -> 200 and includes is_archived = 2
    const updatedAdminMatrix = JSON.parse(JSON.stringify(adminDefaultMatrix));
    updatedAdminMatrix.modules["finance-penjualan"] = {
      ...updatedAdminMatrix.modules["finance-penjualan"],
      view: true,
    };
    dbPermissionRepository.saveRole("admin", updatedAdminMatrix, "test-fin-b");
    const adminAllowedRes = await fetch(`${baseUrl}/api/finance/penjualan`, {
      headers: { Authorization: `Bearer ${adminSession.token}` },
    });
    assert.strictEqual(adminAllowedRes.status, 200);
    const adminAllowedJson = (await adminAllowedRes.json()) as any;
    assert.ok(
      adminAllowedJson.data.some((o: any) => o.orderNo === ordRekapCleared.orderNo),
      "GET /api/finance/penjualan must return is_archived = 2 order when finance-penjualan.view is granted"
    );

    // 5. Finance role (has finance-penjualan.view by default) -> 200
    const finRes = await fetch(`${baseUrl}/api/finance/penjualan`, {
      headers: { Authorization: `Bearer ${finSession.token}` },
    });
    assert.strictEqual(finRes.status, 200);

    // 6. Standard GET /api/orders & GET /api/orders/archived still exclude is_archived = 2
    const stdActiveRes = await fetch(`${baseUrl}/api/orders?flat=true`, {
      headers: { Authorization: `Bearer ${svpSession.token}` },
    });
    assert.strictEqual(stdActiveRes.status, 200);
    const stdActiveJson = (await stdActiveRes.json()) as any;
    assert.strictEqual(
      stdActiveJson.data.some((o: any) => o.orderNo === ordRekapCleared.orderNo),
      false,
      "Standard GET /api/orders must still exclude is_archived = 2"
    );

    const stdArchRes = await fetch(`${baseUrl}/api/orders/archived`, {
      headers: { Authorization: `Bearer ${svpSession.token}` },
    });
    assert.strictEqual(stdArchRes.status, 200);
    const stdArchJson = (await stdArchRes.json()) as any;
    assert.strictEqual(
      stdArchJson.data.some((o: any) => o.orderNo === ordRekapCleared.orderNo),
      false,
      "Standard GET /api/orders/archived must still exclude is_archived = 2"
    );
  });

  await t.test("T15 (FIN-B Medium Fix) — Partial failure when GET /api/orders succeeds but GET /api/finance/penjualan fails (HTTP 500 & network error) surfaces error, preserves cache, and recovers on retry", async () => {
    setFrontendSessionRole("administrator", svpSession.nama, svpSession.token);
    await apiOrder!.initFromApi();
    orderRepository.setProvider(apiOrder!);
    financeStore.syncFromRepository();

    assert.strictEqual(orderStore.getError(), null, "Healthy baseline must have null error");
    const baselineRows = financeStore.getContractData("perpanjangan-5-tahun");
    assert.strictEqual(baselineRows.length, 3, "Baseline cache must hold 3 Perpanjangan 5 Tahun rows");

    let salesMode: "normal" | "http500" | "networkError" = "normal";
    const activeFetch = globalThis.fetch;
    globalThis.fetch = async (input: any, init?: any) => {
      const urlStr = typeof input === "string" ? input : String(input?.url || "");
      if (urlStr.includes("/finance/penjualan") && (!init?.method || init.method.toUpperCase() === "GET")) {
        if (salesMode === "http500") {
          return new Response(
            JSON.stringify({ success: false, message: "Internal Server Error" }),
            { status: 500, headers: { "Content-Type": "application/json" } }
          );
        }
        if (salesMode === "networkError") {
          throw new TypeError("Simulated network failure on /finance/penjualan");
        }
      }
      return activeFetch(input, init);
    };

    try {
      // 1. Partial failure via initFromApi(): /api/orders 200 OK + /api/finance/penjualan HTTP 500
      salesMode = "http500";
      await apiOrder!.initFromApi();
      const err500Init = orderStore.getError();
      assert.ok(
        err500Init && err500Init.includes("500"),
        `initFromApi must surface HTTP 500 from /finance/penjualan even when /orders succeeds; got: ${err500Init}`
      );
      assert.strictEqual(
        orderRepository.getError(),
        err500Init,
        "orderRepository.getError() must expose sales fetch error to Data Penjualan consumers"
      );
      const cachedAfter500Init = financeStore.getContractData("perpanjangan-5-tahun");
      assert.strictEqual(
        cachedAfter500Init.length,
        3,
        "Cached Perpanjangan 5 Tahun rows (including is_archived = 2) must be preserved on HTTP 500"
      );
      assert.ok(
        cachedAfter500Init.some((r: any) => (r["Nomor Order"] || r.orderNo) === ordRekapCleared.orderNo),
        "is_archived = 2 cached row must NOT be wiped on HTTP 500"
      );

      // 2. Partial failure via silent refresh(true): /api/orders 200 OK + /api/finance/penjualan HTTP 500
      await apiOrder!.refresh(true);
      const err500Silent = orderStore.getError();
      assert.ok(
        err500Silent && err500Silent.includes("500"),
        `refresh(true) must also surface HTTP 500 consistently; got: ${err500Silent}`
      );
      assert.strictEqual(financeStore.getContractData("perpanjangan-5-tahun").length, 3);

      // 3. Partial failure via initFromApi() + refresh(true): /api/orders 200 OK + /api/finance/penjualan network error
      salesMode = "networkError";
      await apiOrder!.initFromApi();
      const errNetInit = orderStore.getError();
      assert.ok(
        errNetInit && errNetInit.includes("Simulated network failure"),
        `initFromApi must surface network error on /finance/penjualan; got: ${errNetInit}`
      );
      assert.strictEqual(financeStore.getContractData("perpanjangan-5-tahun").length, 3);

      await apiOrder!.refresh(true);
      const errNetSilent = orderStore.getError();
      assert.ok(
        errNetSilent && errNetSilent.includes("Simulated network failure"),
        `refresh(true) must surface network error on /finance/penjualan; got: ${errNetSilent}`
      );
      assert.strictEqual(financeStore.getContractData("perpanjangan-5-tahun").length, 3);

      // 4. Fresh cold-start provider without prior cache also surfaces HTTP 500 when /orders succeeds
      salesMode = "http500";
      const coldProvider = new ApiOrderProvider(`${baseUrl}/api`);
      await coldProvider.initFromApi();
      try {
        assert.ok(
          coldProvider.getError()?.includes("500"),
          `Cold-start provider must surface /finance/penjualan HTTP 500 despite /orders succeeding; got: ${coldProvider.getError()}`
        );
      } finally {
        coldProvider.destroy();
      }

      // 5. Recovery: /api/finance/penjualan succeeds again -> error resets to null across silent refresh & initFromApi
      salesMode = "normal";
      await apiOrder!.refresh(true);
      assert.strictEqual(orderStore.getError(), null, "Error must clear after successful silent refresh(true)");
      assert.strictEqual(financeStore.getContractData("perpanjangan-5-tahun").length, 3);

      salesMode = "http500";
      await apiOrder!.initFromApi();
      assert.ok(orderStore.getError()?.includes("500"));

      salesMode = "normal";
      await apiOrder!.initFromApi();
      assert.strictEqual(orderStore.getError(), null, "Error must clear after successful initFromApi()");
      assert.strictEqual(financeStore.getContractData("perpanjangan-5-tahun").length, 3);
    } finally {
      globalThis.fetch = activeFetch;
    }
  });
});
