import test, { before, after } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import http from "node:http";
import { createApp } from "../server/src/app";
import { db } from "../server/src/database/db";
import { dbOrderRepository } from "../server/src/repositories/dbOrderRepository";
import { orderService } from "../server/src/services/orderService";
import {
  autoFormatDDMMYYYYInput,
  dateObjectToIso,
  formatIsoToDDMMYYYY,
  isoToDateObject,
  parseDisplayDateToIso,
} from "../src/domain/order/buatOrderFormHelpers";

const BUAT_ORDER_PATH = path.resolve(process.cwd(), "src/app/components/BuatOrder.tsx");
const ORDER_TRACKING_PATH = path.resolve(process.cwd(), "src/app/components/OrderTracking.tsx");
const PRINT_DIALOG_PATH = path.resolve(process.cwd(), "src/app/components/DetailOrderPrintDialog.tsx");

let server: http.Server | null = null;
let baseUrl = "";
let authToken = "";

before(async () => {
  await new Promise<void>((resolve) => {
    const app = createApp();
    const s = http.createServer(app);
    s.listen(0, () => {
      const addr = s.address();
      const port = typeof addr === "object" && addr ? addr.port : 0;
      server = s;
      baseUrl = `http://localhost:${port}`;
      resolve();
    });
  });

  const loginRes = await fetch(`${baseUrl}/api/auth/login`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ email: "svp@birojasa.com", password: "admin123" }),
  });
  assert.strictEqual(loginRes.status, 200);
  const loginBody = (await loginRes.json()) as any;
  authToken = loginBody.data.token;
});

after(() => {
  server?.close();
});

test("BuatOrder Masa Berlaku STNK — pure helpers, UI contract, persistence, and historical compatibility (Isolated DB)", async (t) => {
  await t.test("1. Helper conversion & validation handles dd/mm/yyyy display and YYYY-MM-DD storage cleanly", () => {
    assert.strictEqual(formatIsoToDDMMYYYY("2031-11-28"), "28/11/2031");
    assert.strictEqual(formatIsoToDDMMYYYY("2031-02-31"), "");
    assert.strictEqual(formatIsoToDDMMYYYY(""), "");
    assert.strictEqual(formatIsoToDDMMYYYY(null), "");

    assert.strictEqual(parseDisplayDateToIso("28/11/2031"), "2031-11-28");
    assert.strictEqual(parseDisplayDateToIso("28-11-2031"), "2031-11-28");
    assert.strictEqual(parseDisplayDateToIso("2031-11-28"), "2031-11-28");
    assert.strictEqual(parseDisplayDateToIso(""), "");
    assert.strictEqual(parseDisplayDateToIso("   "), "");
    assert.strictEqual(parseDisplayDateToIso(null), "");
    assert.strictEqual(parseDisplayDateToIso("31/02/2031"), null);
    assert.strictEqual(parseDisplayDateToIso("15/13/2031"), null);
    assert.strictEqual(parseDisplayDateToIso("12/05"), null);

    assert.strictEqual(autoFormatDDMMYYYYInput("28112031"), "28/11/2031");
    assert.strictEqual(autoFormatDDMMYYYYInput("28/11/2031abc"), "28/11/2031");

    const dt = isoToDateObject("2031-11-28");
    assert.ok(dt instanceof Date);
    assert.strictEqual(dateObjectToIso(dt), "2031-11-28");
  });

  await t.test("1b. UI contract renders #field-masaBerlakuStnk with dd/mm/yyyy date picker alongside PKB S/D", () => {
    const buatOrderSrc = fs.readFileSync(BUAT_ORDER_PATH, "utf8");
    const trackingSrc = fs.readFileSync(ORDER_TRACKING_PATH, "utf8");
    const printSrc = fs.readFileSync(PRINT_DIALOG_PATH, "utf8");

    assert.match(buatOrderSrc, /id="field-pkbBerlakuSd"[\s\S]*id="field-masaBerlakuStnk"/);
    assert.match(buatOrderSrc, /Masa Berlaku STNK/);
    assert.match(buatOrderSrc, /inputId="input-masaBerlakuStnk"/);
    assert.match(buatOrderSrc, /placeholder="dd\/mm\/yyyy"/);
    assert.match(buatOrderSrc, /pickerButtonId="btn-picker-masaBerlakuStnk"/);
    assert.match(buatOrderSrc, /<CalendarPicker/);
    assert.match(buatOrderSrc, /masaBerlakuStnk:\s*formData\.masaBerlakuStnk \|\| ""/);

    assert.match(trackingSrc, /Masa Berlaku STNK/);
    assert.match(trackingSrc, /selectedOrder\.masaBerlakuStnk/);

    assert.match(printSrc, /masaBerlakuStnk/);
    assert.match(printSrc, /Masa Berlaku STNK/);
  });

  await t.test("2 & 3. PKB vs STNK independent dates persist in orders.data_json as ISO YYYY-MM-DD and read back cleanly", async () => {
    const createRes = await fetch(`${baseUrl}/api/orders`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${authToken}`,
      },
      body: JSON.stringify({
        customer: "PT Uji Masa Berlaku STNK",
        namaPemilik: "Budi Santoso",
        nomorHP: "081234567899",
        layanan: "Perpanjangan 5 Tahun",
        serviceId: "svc-perp-5th",
        metodeLayanan: "Datang Langsung",
        jenisKendaraan: "Mobil",
        tahunKendaraan: "2023",
        nopol: "B 8899 STK",
        wilayahSamsatAsal: "Jakarta Timur",
        samsatAsalId: "samsat-jakarta-timur",
        pkbBerlakuSd: "2027-06-15",
        masaBerlakuStnk: "28/11/2031",
        tahunPajak: "2027",
        bulanPajak: "Juni",
        biayaJasa: 150000,
        biayaSamsat: 2000000,
        biayaAntarJemput: 0,
        pkb: 2000000,
        swdkllj: 143000,
        totalEstimasi: 2150000,
        payment: {
          tipePembayaran: "Bayar di Akhir",
          metodePembayaran: "",
          totalBiaya: 2150000,
          dibayar: 0,
          kurang: 2150000,
          statusPembayaran: "Belum Lunas",
        },
      }),
    });

    assert.strictEqual(createRes.status, 201);
    const createdBody = (await createRes.json()) as any;
    const orderNo = createdBody.data.orderNo;

    assert.strictEqual(createdBody.data.pkbBerlakuSd, "2027-06-15");
    assert.strictEqual(createdBody.data.masaBerlakuStnk, "2031-11-28");

    // Verify raw SQLite storage in orders.data_json
    const row = db
      .prepare("SELECT data_json FROM orders WHERE order_no = ?")
      .get(orderNo) as { data_json: string };
    const storedJson = JSON.parse(row.data_json);
    assert.strictEqual(storedJson.pkbBerlakuSd, "2027-06-15");
    assert.strictEqual(storedJson.masaBerlakuStnk, "2031-11-28");

    // 4. Read back via GET /api/orders/:orderNo & repository
    const getRes = await fetch(`${baseUrl}/api/orders/${encodeURIComponent(orderNo)}`, {
      headers: { Authorization: `Bearer ${authToken}` },
    });
    assert.strictEqual(getRes.status, 200);
    const getBody = (await getRes.json()) as any;
    assert.strictEqual(getBody.data.pkbBerlakuSd, "2027-06-15");
    assert.strictEqual(getBody.data.masaBerlakuStnk, "2031-11-28");

    // 6. Updating another stage / Messenger / PKB preserves Masa Berlaku STNK untouched
    const stageUpdateRes = await fetch(`${baseUrl}/api/orders/${encodeURIComponent(orderNo)}`, {
      method: "PUT",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${authToken}`,
      },
      body: JSON.stringify({
        catatanOrder: "Update dari Stage 4 Messenger",
        pkbBerlakuSd: "2028-06-15",
      }),
    });
    assert.strictEqual(stageUpdateRes.status, 200);
    const stageUpdatedBody = (await stageUpdateRes.json()) as any;
    assert.strictEqual(stageUpdatedBody.data.pkbBerlakuSd, "2028-06-15");
    assert.strictEqual(stageUpdatedBody.data.masaBerlakuStnk, "2031-11-28");

    // Explicit update to Masa Berlaku STNK does not modify PKB expiry
    const stnkUpdateRes = await fetch(`${baseUrl}/api/orders/${encodeURIComponent(orderNo)}`, {
      method: "PUT",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${authToken}`,
      },
      body: JSON.stringify({
        masaBerlakuStnk: "10/01/2033",
      }),
    });
    assert.strictEqual(stnkUpdateRes.status, 200);
    const stnkUpdatedBody = (await stnkUpdateRes.json()) as any;
    assert.strictEqual(stnkUpdatedBody.data.masaBerlakuStnk, "2033-01-10");
    assert.strictEqual(stnkUpdatedBody.data.pkbBerlakuSd, "2028-06-15");
  });

  await t.test("5 & 4b. Empty or null Masa Berlaku STNK succeeds cleanly, while invalid calendar dates return 400", async () => {
    const emptyRes = await fetch(`${baseUrl}/api/orders`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${authToken}`,
      },
      body: JSON.stringify({
        customer: "Order Tanpa Tanggal STNK",
        namaPemilik: "Siti Rahma",
        nomorHP: "081298765432",
        layanan: "Perpanjangan 5 Tahun",
        serviceId: "svc-perp-5th",
        metodeLayanan: "Datang Langsung",
        jenisKendaraan: "Motor",
        tahunKendaraan: "2022",
        nopol: "B 4411 KOS",
        wilayahSamsatAsal: "Jakarta Timur",
        samsatAsalId: "samsat-jakarta-timur",
        pkbBerlakuSd: "2027-03-01",
        masaBerlakuStnk: null,
        biayaJasa: 100000,
        biayaSamsat: 350000,
        pkb: 350000,
        swdkllj: 35000,
        totalEstimasi: 450000,
      }),
    });
    assert.strictEqual(emptyRes.status, 201);
    const emptyBody = (await emptyRes.json()) as any;
    assert.strictEqual(emptyBody.data.pkbBerlakuSd, "2027-03-01");
    assert.strictEqual(emptyBody.data.masaBerlakuStnk, "");

    const invalidRes = await fetch(`${baseUrl}/api/orders`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${authToken}`,
      },
      body: JSON.stringify({
        customer: "Order Tanggal STNK Invalid",
        namaPemilik: "Dodi",
        nomorHP: "081200001111",
        layanan: "Perpanjangan 5 Tahun",
        serviceId: "svc-perp-5th",
        metodeLayanan: "Datang Langsung",
        jenisKendaraan: "Motor",
        tahunKendaraan: "2022",
        nopol: "B 4412 INV",
        wilayahSamsatAsal: "Jakarta Timur",
        samsatAsalId: "samsat-jakarta-timur",
        pkbBerlakuSd: "2027-03-01",
        masaBerlakuStnk: "31/02/2031",
        biayaJasa: 100000,
        biayaSamsat: 350000,
        pkb: 350000,
        swdkllj: 35000,
        totalEstimasi: 450000,
      }),
    });
    assert.strictEqual(invalidRes.status, 400);
  });

  await t.test("7. Historical compatibility: orders created before masaBerlakuStnk existed load and update safely", async () => {
    const legacyCreated = orderService.createOrder(
      {
        customer: "Order Historis Lama",
        namaPemilik: "Agus Lama",
        nomorHP: "081211112222",
        layanan: "Perpanjangan 5 Tahun",
        serviceId: "svc-perp-5th",
        metodeLayanan: "Datang Langsung",
        jenisKendaraan: "Mobil",
        tahunKendaraan: "2019",
        nopol: "B 1990 OLD",
        wilayahSamsatAsal: "Jakarta Timur",
        samsatAsalId: "samsat-jakarta-timur",
        pkbBerlakuSd: "2026-08-20",
        biayaJasa: 150000,
        biayaSamsat: 1800000,
        pkb: 1800000,
        swdkllj: 143000,
        totalEstimasi: 1950000,
      },
      { userId: "usr-1", role: "administrator", nama: "Mahesa Alghifari" }
    );

    // Strip masaBerlakuStnk from data_json to simulate historical pre-migration record
    const row = db
      .prepare("SELECT data_json FROM orders WHERE order_no = ?")
      .get(legacyCreated.orderNo) as { data_json: string };
    const rawJson = JSON.parse(row.data_json);
    delete rawJson.masaBerlakuStnk;
    db.prepare("UPDATE orders SET data_json = ? WHERE order_no = ?").run(
      JSON.stringify(rawJson),
      legacyCreated.orderNo
    );

    const legacyFetchedRes = await fetch(
      `${baseUrl}/api/orders/${encodeURIComponent(legacyCreated.orderNo)}`,
      { headers: { Authorization: `Bearer ${authToken}` } }
    );
    assert.strictEqual(legacyFetchedRes.status, 200);
    const legacyFetched = (await legacyFetchedRes.json()) as any;
    assert.strictEqual(legacyFetched.data.pkbBerlakuSd, "2026-08-20");
    assert.strictEqual(legacyFetched.data.masaBerlakuStnk, undefined);

    const repoOrder = dbOrderRepository.getByOrderNo(legacyCreated.orderNo);
    assert.ok(repoOrder);
    assert.strictEqual(repoOrder.pkbBerlakuSd, "2026-08-20");
    assert.strictEqual(repoOrder.masaBerlakuStnk, undefined);
  });
});
