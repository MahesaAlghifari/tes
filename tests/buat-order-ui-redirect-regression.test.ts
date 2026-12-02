/**
 * Regression Tests: Buat Order Calculation Detail Button Removal & Post-Create Modal Navigation
 * Admin SUN89 — Biro Jasa Management System
 *
 * Executed via `scripts/run-test-isolated.cjs` against a disposable `os.tmpdir()` SQLite database.
 */

import test, { before, after } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import http from "node:http";
import { createApp } from "../server/src/app";
import { db } from "../server/src/database/db";
import { orderRepository } from "../src/data/repositories/orderRepository";
import { financeRepository } from "../src/data/repositories/financeRepository";
import { pricingRepository } from "../src/data/repositories/pricingRepository";
import { ApiOrderProvider } from "../src/data/api/apiOrderProvider";
import { ApiFinanceProvider } from "../src/data/api/apiFinanceProvider";
import { ApiPricingProvider } from "../src/data/api/apiPricingProvider";
import { orderStore } from "../src/app/data/orderStore";
import { financeStore } from "../src/app/data/financeStore";
import { pricingStore } from "../src/app/data/pricingStore";
import { classifyActionError, ActionApiError } from "../src/app/utils/actionErrorClassifier";

let server: http.Server | null = null;
const prevToken = process.env.AUTH_TOKEN;

before(async () => {
  const started = await new Promise<{ server: http.Server; baseUrl: string }>((resolve) => {
    const app = createApp();
    const s = http.createServer(app);
    s.listen(0, () => {
      const addr = s.address();
      const port = typeof addr === "object" && addr ? addr.port : 0;
      resolve({ server: s, baseUrl: `http://localhost:${port}` });
    });
  });
  server = started.server;

  const loginRes = await fetch(`${started.baseUrl}/api/auth/login`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ email: "svp@birojasa.com", password: "admin123" }),
  });
  assert.strictEqual(loginRes.status, 200);
  const loginBody = (await loginRes.json()) as { data?: { token?: string } };
  assert.ok(loginBody.data?.token, "Auth login must return JWT token");
  process.env.AUTH_TOKEN = loginBody.data.token;

  orderRepository.setProvider(new ApiOrderProvider(`${started.baseUrl}/api`));
  financeRepository.setProvider(new ApiFinanceProvider(`${started.baseUrl}/api`));
  pricingRepository.setProvider(new ApiPricingProvider(`${started.baseUrl}/api`));

  await Promise.all([
    pricingStore.initFromApi(),
    financeStore.initFromApi(),
    orderStore.initFromApi(),
  ]);
});

after(() => {
  if (prevToken === undefined) {
    delete process.env.AUTH_TOKEN;
  } else {
    process.env.AUTH_TOKEN = prevToken;
  }
  orderRepository.setProvider(new ApiOrderProvider());
  financeRepository.setProvider(new ApiFinanceProvider());
  pricingRepository.setProvider(new ApiPricingProvider());
  server?.close();
});

test("1. UI Contract: 'Detail Penjelasan Hitungan' button is removed while summaries and per-item explanations remain", () => {
  const buatOrderSrc = fs.readFileSync(
    path.resolve(process.cwd(), "src/app/components/BuatOrder.tsx"),
    "utf8"
  );

  assert.strictEqual(
    buatOrderSrc.includes("Detail Penjelasan Hitungan"),
    false,
    "The 'Detail Penjelasan Hitungan' button must be removed from BuatOrder.tsx"
  );

  assert.ok(
    buatOrderSrc.includes("Durasi Keterlambatan:") && buatOrderSrc.includes("effectiveOrderProgramSamsat"),
    "Duration summary banners and SSOT-driven Program Samsat resolver must remain intact"
  );
  assert.ok(
    buatOrderSrc.includes("<CalculationExplanationModal") && buatOrderSrc.includes("handleOpenExplanation("),
    "Underlying CalculationExplanationModal and line-item help triggers must remain intact"
  );
  assert.ok(
    buatOrderSrc.includes("Template R4 Tahunan") && buatOrderSrc.includes("Template R2 Tahunan"),
    "Template badges next to duration banner must remain intact"
  );
});

test("2. Routing & Modal Contract: App.tsx must not auto-redirect on order creation; BuatOrder modal owns explicit navigation", () => {
  const appSrc = fs.readFileSync(
    path.resolve(process.cwd(), "src/app/App.tsx"),
    "utf8"
  );
  const buatOrderSrc = fs.readFileSync(
    path.resolve(process.cwd(), "src/app/components/BuatOrder.tsx"),
    "utf8"
  );

  const buatOrderRouteMatch = appSrc.match(/<Route\s+path="\/order\/buat"[\s\S]*?\/>/);
  assert.ok(buatOrderRouteMatch, "App.tsx must contain /order/buat route");
  assert.strictEqual(
    buatOrderRouteMatch[0].includes("onOrderCreated"),
    false,
    "App.tsx /order/buat route must not pass premature auto-redirecting onOrderCreated callback"
  );

  assert.ok(
    buatOrderSrc.includes("setCreatedOrderSuccess(createdOrder);"),
    "BuatOrder.tsx must open the confirmation modal after order creation succeeds"
  );
  assert.ok(
    buatOrderSrc.includes("Order Berhasil Dibuat"),
    "BuatOrder.tsx must render the 'Order Berhasil Dibuat' confirmation dialog"
  );
  assert.ok(
    buatOrderSrc.includes("Buat Order Baru") && buatOrderSrc.includes("Lihat Tracking Order"),
    "Confirmation dialog must preserve both user choices"
  );
  assert.ok(
    buatOrderSrc.includes('navigate("/order/tracking", { state: { orderNo: ord } })'),
    "Navigation to /order/tracking must happen explicitly on user click of 'Lihat Tracking Order'"
  );
  assert.ok(
    buatOrderSrc.includes("if (!open) {\n            setCreatedOrderSuccess(null);\n            handleReset();") ||
      buatOrderSrc.includes("if (!open) {\r\n            setCreatedOrderSuccess(null);\r\n            handleReset();"),
    "Dismissing confirmation dialog via overlay/Esc/X must reset the already-submitted form to prevent duplicate submission"
  );
  assert.ok(
    buatOrderSrc.includes("if (isSubmitting || isSubmittingRef.current) return;") &&
      buatOrderSrc.includes("isSubmittingRef.current = true;"),
    "Synchronous double-submit lock must guard handleSubmitOrder"
  );
});

test("3. API Integration (Isolated DB): Successful submission creates order & invoice, repeated idempotency key does not duplicate", async () => {
  const initialCountRow = db.prepare("SELECT COUNT(*) as cnt FROM orders").get() as { cnt: number };
  const initialCount = initialCountRow.cnt;
  const reqId = `REQ-REG-${Date.now()}`;

  const payload = {
    clientRequestId: reqId,
    customer: "PT Regression Test",
    namaPemilik: "Budi Regression",
    nomorHP: "081211112222",
    nopol: "B 8899 REG",
    jenisKendaraan: "Mobil",
    layanan: "Perpanjangan 1 Tahun",
    wilayahSamsatAsal: "Jakarta Timur",
    wilayahSamsatTujuan: "Jakarta Timur",
    metodeLayanan: "Antar Jemput",
    biayaJasa: 250000,
    biayaSamsat: 1143000,
    biayaAntarJemput: 0,
    pkb: 1000000,
    swdkllj: 143000,
    dendaSwdkllj: 0,
    totalEstimasi: 1393000,
    createdBy: "Tester",
    createdById: "USR-001",
    createdByRole: "admin",
    payment: {
      tipePembayaran: "Bayar di Akhir" as const,
      metodePembayaran: "",
      statusPembayaran: "Belum Lunas",
      totalBiaya: 1393000,
      dibayar: 0,
      kurang: 1393000,
    },
  };

  const first = await orderStore.addOrderAsync(payload);
  assert.ok(first.orderNo, "First submission must succeed and return canonical orderNo");

  // Retry / duplicate submission using the same clientRequestId
  const second = await orderStore.addOrderAsync(payload);
  assert.strictEqual(
    second.orderNo,
    first.orderNo,
    "Duplicate submission with identical clientRequestId must resolve to the same orderNo"
  );

  const afterCountRow = db.prepare("SELECT COUNT(*) as cnt FROM orders").get() as { cnt: number };
  assert.strictEqual(
    afterCountRow.cnt,
    initialCount + 1,
    "Database orders table must increment by exactly 1 order"
  );
});

test("4. API Integration (Isolated DB): Failed submission surfaces classified error and preserves clean store/DB state", async () => {
  const beforeCountRow = db.prepare("SELECT COUNT(*) as cnt FROM orders").get() as { cnt: number };
  const beforeOrdersLen = orderStore.getAllOrders().length;
  const beforeInvoicesLen = financeStore.getInvoices().length;

  await assert.rejects(
    async () => {
      await orderStore.addOrderAsync({
        clientRequestId: `REQ-FAIL-${Date.now()}`,
        customer: "", // invalid required customer field -> HTTP 400
        namaPemilik: "",
        nomorHP: "081200000000",
        nopol: "B 1111 ERR",
        jenisKendaraan: "Mobil",
        layanan: "Perpanjangan 1 Tahun",
        wilayahSamsatAsal: "Jakarta Timur",
        wilayahSamsatTujuan: "Jakarta Timur",
        metodeLayanan: "Antar Jemput",
        biayaJasa: 150000,
        totalEstimasi: 500000,
      });
    },
    (err: unknown) => {
      assert.ok(err instanceof ActionApiError || err instanceof Error);
      const classified = classifyActionError(err, { entityLabel: "Order" });
      assert.ok(classified.message.length > 0, "Failure must produce user-readable feedback message");
      return true;
    }
  );

  const afterCountRow = db.prepare("SELECT COUNT(*) as cnt FROM orders").get() as { cnt: number };
  assert.strictEqual(afterCountRow.cnt, beforeCountRow.cnt, "Failed submission must not write order to DB");
  assert.strictEqual(orderStore.getAllOrders().length, beforeOrdersLen, "Failed submission must clean up optimistic order in store");
  assert.strictEqual(financeStore.getInvoices().length, beforeInvoicesLen, "Failed submission must clean up optimistic invoice in financeStore");
});
