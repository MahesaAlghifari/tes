/**
 * FASE 2D — FULL ARCHITECTURE CONSOLIDATION REGRESSION SUITE
 * Progressively verifies Workstreams 1..5 on isolated sandbox DBs.
 */

import "./setup-test-portal-shim";
import test from "node:test";
import assert from "node:assert/strict";
import crypto from "node:crypto";
import http from "node:http";
import { createApp } from "../server/src/app";
import { db } from "../server/src/database/db";
import { orderService } from "../server/src/services/orderService";
import { financeService } from "../server/src/services/financeService";
import { verifyInvoicePaymentAtomic } from "../server/src/services/invoicePaymentVerificationService";
import { calculateCanonicalInvoiceTotals } from "../server/src/services/canonicalInvoiceCalculator";
import { dbFinanceRepository } from "../server/src/repositories/dbFinanceRepository";
import { dbOrderRepository } from "../server/src/repositories/dbOrderRepository";
import { dbPaymentMethodRepository } from "../server/src/repositories/dbPaymentMethodRepository";
import { computeCanonicalLabaRugi } from "../src/domain/finance/labaRugiCanonical";
import { reconcileSalesAndProfitRows } from "../src/domain/finance/profitReconciliationCanonical";
import { resolveCanonicalInvoiceProfitAndHold } from "../src/domain/finance/canonicalProfitEngine";
import { generateToken } from "../server/src/utils/crypto";

test("WORKSTREAM 1: Single Payment Verification Write Path & Unified Profit/COGS/Hold SSOT", async (t) => {
  const app = createApp();
  const activePm =
    dbPaymentMethodRepository
      .getActive()
      .find((m: any) => m.nama_metode === "Tunai" || (m.bank && m.nama_rekening && m.nomor_rekening)) ||
    dbPaymentMethodRepository.getActive()[0];
  assert.ok(activePm?.id, "Active payment method fixture required");

  const adminUserRow = db.prepare("SELECT id, nama, email, role, jabatan, employee_id FROM users WHERE role = 'administrator' LIMIT 1").get() as any;
  assert.ok(adminUserRow?.id, "Administrator user fixture required");
  const adminToken = generateToken({
    userId: String(adminUserRow.id),
    employeeId: adminUserRow.employee_id || "EMP-0001",
    email: adminUserRow.email || "admin@sun89.local",
    nama: adminUserRow.nama || "Admin",
    role: "administrator",
    jabatan: adminUserRow.jabatan || "SVP",
  } as any);
  const adminActor: any = {
    userId: String(adminUserRow.id),
    employeeId: adminUserRow.employee_id || "EMP-0001",
    nama: adminUserRow.nama || "Admin",
    role: "administrator",
    jabatan: adminUserRow.jabatan || "SVP",
  };

  await t.test("W1-1: verifyInvoicePaymentAtomic (finance route) & order verify-payment share canonical kategori 'PEMBAYARAN_INVOICE' and audit trail", async () => {
    const server = http.createServer(app);
    await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", () => resolve()));
    const port = (server.address() as any).port;
    const baseUrl = `http://127.0.0.1:${port}`;
    try {
      const order = orderService.createOrder(
        {
          customer: "W1 Unify Verify Customer",
          namaPemilik: "Pemilik W1",
          nomorHP: "081200001122",
          layanan: "Perpanjangan 1 Tahun",
          serviceId: "svc-perp-1th",
          wilayahSamsatAsal: "Jakarta Timur",
          samsatAsalId: "samsat-jakarta-timur",
          metodeLayanan: "Datang Langsung",
          jenisKendaraan: "Mobil",
          nopol: "B 7101 W1A",
          pkb: 300000,
          swdkllj: 143000,
          dendaSwdkllj: 0,
          biayaSamsat: 443000,
          biayaJasa: 250000,
          biayaAntarJemput: 0,
          biayaLainnya: 50000,
          totalEstimasi: 743000,
          costSnapshot: {
            serviceId: "perpanjangan-1-tahun",
            serviceName: "Perpanjangan 1 Tahun",
            biayaJasa: 250000,
            biayaSamsat: 443000,
            biayaAntarJemput: 0,
            biayaLainnya: 50000,
            totalEstimasi: 743000,
            breakdown: [
              { itemId: "pajak-pkb", code: "PKB", name: "PKB", amount: 300000, category: "Pajak" },
              { itemId: "pajak-swdkllj", code: "SWD", name: "SWDKLLJ", amount: 143000, category: "Pajak" },
              { itemId: "biaya-jasa", code: "JASA", name: "Jasa", amount: 250000, category: "Jasa" },
              { itemId: "biaya-lain", code: "BIAYA-LAIN", name: "Lain", amount: 50000, category: "Operasional" },
            ],
          },
          payment: {
            tipePembayaran: "Bayar di Awal",
            metodePembayaran: activePm.nama_metode,
            paymentMethodId: activePm.id,
            totalBiaya: 743000,
            nominalDibayarAwal: 371500,
            isPaymentVerified: false,
          },
        },
        adminActor
      );

      const inv = dbFinanceRepository.getInvoiceByOrderNo(order.orderNo)!;
      const payRow = dbFinanceRepository.getPaymentsByOrderNo(order.orderNo)[0];
      assert.ok(payRow?.payment_id, "Pending payment must exist");

      // Verify payment 1 via HTTP POST /api/finance/invoices/:id/verify-payment (unified canonical engine)
      const idemKey = crypto.randomUUID();
      const resFinHttp = await fetch(`${baseUrl}/api/finance/invoices/${encodeURIComponent(inv.invoiceNo!)}/verify-payment`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${adminToken}`,
          "X-Idempotency-Key": idemKey,
        },
        body: JSON.stringify({ paymentId: payRow.payment_id }),
      });
      const resFinBody: any = await resFinHttp.json();
      assert.strictEqual(resFinHttp.status, 200, `Unexpected status ${resFinHttp.status}: ${JSON.stringify(resFinBody)}`);
      assert.strictEqual(resFinBody.success, true);
      assert.strictEqual(resFinBody.data.invoiceStatus, "PARTIAL");
      assert.strictEqual(resFinBody.data.profit, 125000);

      const kasRow = db.prepare("SELECT * FROM kas_kantor WHERE id = ?").get(resFinBody.data.kasKantorId) as any;
      assert.strictEqual(kasRow.kategori, "PEMBAYARAN_INVOICE", "Unified verification must always write canonical kategori 'PEMBAYARAN_INVOICE'");

      const auditEntry = db
        .prepare("SELECT * FROM audit_logs WHERE action = 'VERIFY_PAYMENT' AND details LIKE ?")
        .get(`%${inv.invoiceNo}%`) as any;
      assert.ok(auditEntry, "Unified verify-payment must persist VERIFY_PAYMENT audit log");

      // Replay same idempotency key is zero-DML identical
      const replayHttp = await fetch(`${baseUrl}/api/finance/invoices/${encodeURIComponent(inv.invoiceNo!)}/verify-payment`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${adminToken}`,
          "X-Idempotency-Key": idemKey,
        },
        body: JSON.stringify({ paymentId: payRow.payment_id }),
      });
      const replayBody: any = await replayHttp.json();
      assert.strictEqual(replayHttp.status, 200);
      assert.strictEqual(replayBody.data.kasKantorId, resFinBody.data.kasKantorId);

      // Advance order past Stage 5 & Stage 6 supervision approval so pelunasan can verify via POST /api/orders/:orderNo/verify-payment
      orderService.verifyOrderCost(
        order.orderNo,
        { finalBiayaSamsat: 443000, finalBiayaJasa: 250000, finalBiayaLainnya: 50000, finalTotalBiaya: 743000 },
        adminActor
      );
      dbOrderRepository.updateOrder(order.orderNo, {
        currentStep: 7,
        currentStageName: "Supervisi",
        approvedBySpv: true,
      });
      financeService.recordPayment(
        inv.id,
        371500,
        {
          paymentMethodId: activePm.id,
          metodePembayaran: activePm.nama_metode,
          namaBank: activePm.bank || "",
          tanggal: "2026-11-27",
          buktiPembayaran: { fileName: "lunas.jpg", fileType: "image", fileUrl: "/uploads/lunas.jpg" },
        },
        adminActor
      );
      const pending2 = dbFinanceRepository
        .getPaymentsByOrderNo(order.orderNo)
        .find((p: any) => String(p.status_verifikasi).toUpperCase() !== "TERVERIFIKASI");

      const resOrdHttp = await fetch(`${baseUrl}/api/orders/${encodeURIComponent(order.orderNo)}/verify-payment`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${adminToken}`,
          "X-Idempotency-Key": crypto.randomUUID(),
        },
        body: JSON.stringify({ paymentId: pending2.payment_id, confirmedAmount: 371500 }),
      });
      const resOrdBody: any = await resOrdHttp.json();
      assert.strictEqual(resOrdHttp.status, 200, `Unexpected status ${resOrdHttp.status}: ${JSON.stringify(resOrdBody)}`);
      assert.strictEqual(resOrdBody.data.payment.dibayar, 743000);
      assert.strictEqual(resOrdBody.data.payment.statusPembayaran, "Lunas");
    } finally {
      server.close();
    }
  });

  await t.test("W1-2: orderService.updateOrder never overwrites HOLD_COST_PENDING profit_final on partial estimate invoice", () => {
    const order = orderService.createOrder(
      {
        customer: "W1 Draft Guard Customer",
        namaPemilik: "Draft Pemilik",
        nomorHP: "081200001133",
        layanan: "Perpanjangan 1 Tahun",
        serviceId: "svc-perp-1th",
        wilayahSamsatAsal: "Jakarta Timur",
        samsatAsalId: "samsat-jakarta-timur",
        metodeLayanan: "Datang Langsung",
        jenisKendaraan: "Mobil",
        nopol: "B 7102 W1B",
        pkb: 0,
        swdkllj: 0,
        biayaSamsat: 0,
        biayaJasa: 250000,
        totalEstimasi: 250000,
        costCompletenessStatus: "PARTIAL_ESTIMATE",
        isCostVerified: false,
      } as any,
      adminActor
    );

    // Simulate Customer Web initial DP verified while invoice remains PARTIAL_ESTIMATE
    db.prepare("UPDATE finance_invoices SET dibayar = 100000, sisa = 150000, status = 'PARTIAL', profit_final = 0, profit_status = 'HOLD_COST_PENDING' WHERE order_no = ?")
      .run(order.orderNo);

    // Non-cost field update via updateOrder must NOT bypass HOLD_COST_PENDING to realize profit!
    orderService.updateOrder(order.orderNo, { catatanOrder: "Catatan tambahan" }, adminActor);

    const rawInv = db.prepare("SELECT profit_final, profit_status, is_draft_estimate FROM finance_invoices WHERE order_no = ?").get(order.orderNo) as any;
    assert.strictEqual(Number(rawInv.profit_final), 0, "updateOrder must never overwrite HOLD_COST_PENDING profit_final with non-zero profit");
    assert.strictEqual(rawInv.profit_status, "HOLD_COST_PENDING");
    assert.strictEqual(Number(rawInv.is_draft_estimate), 1);
  });

  await t.test("W1-3: Shared canonicalProfitEngine reconciles COGS & Profit identically across Calculator, ProfitList, LabaRugi, and ProfitReconciliation (with Biaya Lainnya)", () => {
    const evalRes = resolveCanonicalInvoiceProfitAndHold({
      totalTagihan: 800000,
      verifiedPaid: 400000,
      biayaSamsat: 500000,
      biayaLainnya: 100000,
      isCostVerified: true,
    });
    assert.strictEqual(evalRes.matchedCOGS, 300000);
    assert.strictEqual(evalRes.grossProfit, 100000);

    const calc = calculateCanonicalInvoiceTotals({
      invoiceNo: "INV-SIM-W1",
      orderNo: "ORD-SIM-W1",
      totalTagihan: 800000,
      biayaSamsat: 500000,
      biayaLainnya: 100000,
      basePaid: 400000,
      payments: [],
    });
    assert.strictEqual(calc.matchedCOGS, 300000);
    assert.strictEqual(calc.grossProfit, 100000);

    const pnl = computeCanonicalLabaRugi(
      [
        {
          id: 999,
          invoiceNo: "INV-SIM-W1",
          orderNo: "ORD-SIM-W1",
          tanggal: "2026-11-27",
          totalTagihan: 800000,
          dibayar: 400000,
          biayaSamsat: 500000,
          biayaLainnya: 100000,
          costVerificationStatus: "VERIFIED",
          costClassification: "ACTUAL_COST",
        } as any,
      ],
      [],
      [],
      "all"
    );
    assert.strictEqual(pnl.totalBiayaSamsat, 300000);
    assert.strictEqual(pnl.grossProfit, 100000);

    const reconciled = reconcileSalesAndProfitRows({
      categories: ["pajak-1thn"],
      getCategoryRows: () => [
        {
          "Nomor Order": "ORD-SIM-W1",
          "No Invoice": "INV-SIM-W1",
          "Total Tagihan Konsumen": 800000,
          "Uang Masuk dari Konsumen": 400000,
          "Biaya Pokok Samsat": 500000,
          "Biaya Lainnya": 100000,
        },
      ],
      profitSource: [],
      serviceMetadata: { "pajak-1thn": { title: "Perpanjangan 1 Tahun" } },
      resolveRowPaymentInfo: () => ({
        paymentMethodId: null,
        paymentMethodIds: [],
        paymentMethodLabel: "Transfer",
        paymentBreakdown: [],
        hasVerifiedPayment: true,
      }),
    });
    assert.strictEqual(reconciled.rows.length, 1);
    assert.strictEqual(reconciled.rows[0].uangKeluar, 300000);
    assert.strictEqual(reconciled.rows[0].profit, 100000);
  });
});

test("WORKSTREAM 2 — Estimation & Pricing SSOT", async (t) => {
  await t.test("W2-1: Canonical Service Registry maps IDs, codes, slugs, and R2/R4 template IDs consistently", async () => {
    const {
      resolveCanonicalPricingSlug,
      resolveCanonicalEstimationTemplateId,
      getCanonicalStandardJasa,
    } = await import("../src/domain/pricing/serviceRegistry");

    assert.strictEqual(
      resolveCanonicalPricingSlug({ id: "svc-perp-1th", kode_layanan: "PERP_1THN", nama_layanan: "Perpanjangan 1 Tahun" }),
      "perpanjangan-1-tahun"
    );
    assert.strictEqual(
      resolveCanonicalPricingSlug({ nama_layanan: "Mutasi Luar Daerah" }),
      "mutasi-luar-daerah"
    );
    assert.strictEqual(
      resolveCanonicalEstimationTemplateId({ id: "svc-bbn" }, "Mobil"),
      "template-bbn-r4"
    );
    assert.strictEqual(
      resolveCanonicalEstimationTemplateId({ nama_layanan: "Balik Nama" }, "Motor"),
      "template-bbn-r2"
    );
    assert.strictEqual(getCanonicalStandardJasa("Mutasi Luar Daerah", "Mobil"), 1500000);
    assert.strictEqual(getCanonicalStandardJasa("Mutasi Luar Daerah", "Motor"), 500000);
  });

  await t.test("W2-2: dbPricingRepository.findServicePricingConfigForEstimation enforces SQL column precedence over stale data_json", async () => {
    const { dbPricingRepository } = await import("../server/src/repositories/dbPricingRepository");

    const cfgId = "perpanjangan-1-tahun:samsat-w2-test";
    const officeId = "samsat-w2-test";
    db.prepare(`DELETE FROM service_pricing_configs WHERE id = ?`).run(cfgId);
    db.prepare(
      `INSERT INTO samsat_offices (id, name, wilayah, kode_kabupaten_kota, status_aktif)
       VALUES (?, 'Samsat W2 Test', 'Bekasi', '32.75', 1)
       ON CONFLICT(id) DO UPDATE SET name = excluded.name`
    ).run(officeId);

    const staleJson = JSON.stringify({
      id: cfgId,
      serviceId: "perpanjangan-1-tahun",
      serviceName: "Perpanjangan 1 Tahun",
      samsatId: officeId,
      wilayah: "Bekasi",
      biayaJasa: 999999,
      biayaJasaR4: 999999,
      biayaAntarJemput: 88888,
      opsenPkb: { nominal: 12000, nominalR2: 8000, enabled: true, enabledR2: true, isGeneralNominalConfigured: true },
    });

    db.prepare(
      `INSERT INTO service_pricing_configs (
         id, service_id, service_name, samsat_id, wilayah,
         biaya_jasa, biaya_antar_jemput, biaya_antar_saja, biaya_jemput_saja, data_json
       ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
    ).run(cfgId, "perpanjangan-1-tahun", "Perpanjangan 1 Tahun", officeId, "Bekasi", 325000, 45000, 25000, 30000, staleJson);

    const resolved = dbPricingRepository.findServicePricingConfigForEstimation({
      serviceId: "svc-perp-1th",
      serviceName: "Perpanjangan 1 Tahun",
      serviceSlug: "perpanjangan-1-tahun",
      samsatId: officeId,
    });
    assert.ok(resolved);
    assert.strictEqual(resolved.biayaJasa, 325000);
    assert.strictEqual(resolved.biayaAntarJemput, 45000);
    assert.strictEqual(resolved.biayaAntarSaja, 25000);
    assert.strictEqual(resolved.biayaJemputSaja, 30000);

    db.prepare(`DELETE FROM service_pricing_configs WHERE id = ?`).run(cfgId);
    db.prepare(`DELETE FROM samsat_offices WHERE id = ?`).run(officeId);
  });

  await t.test("W2-3: Unified Estimator & Public Estimator keep showInBreakdown=false items out of customer rincianResmi yet reconciled in costSnapshot.breakdown", async () => {
    const { estimationService } = await import("../server/src/services/estimationService");
    const { calculatePublicOrderPricing } = await import("../server/src/utils/publicPricingEstimator");

    const origTpl = estimationService.getTemplateById("template-pajak-tahunan-r4")!;
    assert.ok(origTpl);
    const modifiedTpl = {
      ...origTpl,
      kelipatanPembulatan: 1000,
      components: origTpl.components.map((c) =>
        c.id === "cetak-skp" ? { ...c, defaultValue: 50300, isActive: true, includesInTotal: true, showInBreakdown: false } : c
      ),
    };
    const origGetTemplate = estimationService.getTemplateById.bind(estimationService);
    (estimationService as any).getTemplateById = (id: string) =>
      id === "template-pajak-tahunan-r4" ? modifiedTpl : origGetTemplate(id);

    try {
      const pubRes = calculatePublicOrderPricing({
        masterService: {
          id: "svc-perp-1th",
          kode_layanan: "PERP_1THN",
          nama_layanan: "Perpanjangan 1 Tahun",
          kategori: "Pajak",
          memerlukan_samsat_tujuan: 0,
        } as any,
        officeAsal: null,
        officeTujuan: null,
        metodeLayanan: "Datang Langsung",
        tipeKendaraan: "Mobil",
        pkbDasar: 1000300,
        pkbBerlakuSd: "2024-01-01",
        nominalSwdkllj: 143000,
      });

      assert.strictEqual(
        pubRes.rincianResmi.some((r) => /cetak skp|proses dan acc/i.test(r.namaItem)),
        false,
        "Hidden showInBreakdown=false item must be hidden from public rincianResmi"
      );
      const hiddenInSnapshot = pubRes.costSnapshot.breakdown.find((b) => /cetak skp|proses dan acc/i.test(b.name));
      assert.ok(hiddenInSnapshot, "Hidden item must still exist in costSnapshot.breakdown for COGS/reconciliation");
      assert.strictEqual(hiddenInSnapshot.showInBreakdown, false);
      assert.ok(hiddenInSnapshot.amount > 0);
      assert.ok(
        pubRes.costSnapshot.breakdown.some((b) => b.itemId === "pembulatan-estimasi" && b.amount > 0),
        "Non-multiple total should preserve roundingDelta in costSnapshot.breakdown"
      );

      const snapshotSum = pubRes.costSnapshot.breakdown.reduce(
        (sum, b) => sum + (b.includesInTotal === false ? 0 : b.amount),
        0
      );
      assert.strictEqual(
        snapshotSum,
        pubRes.totalEstimasiAwal,
        "Sum of costSnapshot.breakdown (including hidden & roundingDelta) must reconcile exactly to totalEstimasiAwal"
      );
    } finally {
      (estimationService as any).getTemplateById = origGetTemplate;
    }
  });
});

test("WORKSTREAM 3 — Public API & Repository Integrity", async (t) => {
  const app = createApp();
  const httpServer = http.createServer(app);
  await new Promise<void>((resolve) => httpServer.listen(0, "127.0.0.1", resolve));
  const address = httpServer.address() as any;
  const baseUrl = `http://127.0.0.1:${address.port}`;

  try {
    await t.test("W3-1: POST /api/v1/public/orders normalizes 'motor'/'r2' case-insensitively matching GET /public/pricing", async () => {
      const quoteRes = await fetch(
        `${baseUrl}/api/v1/public/pricing?serviceId=svc-perp-1th&samsatId=samsat-jakarta-timur&tipeKendaraan=motor`
      );
      assert.strictEqual(quoteRes.status, 200);
      const quoteJson = (await quoteRes.json()) as any;
      const expectedTotal = quoteJson.data.totalEstimasiAwal;
      assert.strictEqual(quoteJson.data.tipeKendaraan, "Motor");

      const postRes = await fetch(`${baseUrl}/api/v1/public/orders`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "x-idempotency-key": `w3-motor-${Date.now()}`,
        },
        body: JSON.stringify({
          customer: "Budi Motor Test",
          nomorHP: "081234567890",
          serviceId: "svc-perp-1th",
          samsatAsalId: "samsat-jakarta-timur",
          nopol: "B 4321 XYZ",
          namaPemilikStnk: "Budi Motor",
          tipeKendaraan: "motor",
          metodeLayanan: "Antar Jemput",
        }),
      });
      assert.strictEqual(postRes.status, 201);
      const postJson = (await postRes.json()) as any;
      assert.strictEqual(postJson.data.totalEstimasiAwal, expectedTotal);

      const postR2Res = await fetch(`${baseUrl}/api/v1/public/orders`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "x-idempotency-key": `w3-r2-${Date.now()}`,
        },
        body: JSON.stringify({
          customer: "Budi R2 Test",
          nomorHP: "081234567891",
          serviceId: "svc-perp-1th",
          samsatAsalId: "samsat-jakarta-timur",
          nopol: "B 4322 XYZ",
          namaPemilikStnk: "Budi R2",
          tipeKendaraan: "r2",
          metodeLayanan: "Antar Jemput",
        }),
      });
      assert.strictEqual(postR2Res.status, 201);
      const postR2Json = (await postR2Res.json()) as any;
      assert.strictEqual(postR2Json.data.totalEstimasiAwal, expectedTotal);
    });

    await t.test("W3-2: Deactivated customer JWT is rejected immediately on /public/customer/* endpoints & vehicle repo works cleanly", async () => {
      const email = `w3.cust.${Date.now()}@example.com`;
      const regRes = await fetch(`${baseUrl}/api/v1/public/auth/register`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          customerType: "PERORANGAN",
          fullName: "Pelanggan W3 Test",
          email,
          phone: "081299988877",
          password: "password123",
        }),
      });
      assert.strictEqual(regRes.status, 201);
      const regJson = (await regRes.json()) as any;
      const token = regJson.data.token;
      const accountId = regJson.data.customer.accountId;

      const meOk = await fetch(`${baseUrl}/api/v1/public/customer/me`, {
        headers: { Authorization: `Bearer ${token}` },
      });
      assert.strictEqual(meOk.status, 200);

      const addVehRes = await fetch(`${baseUrl}/api/v1/public/customer/vehicles`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({ plateNumber: "B 8899 WTY", vehicleType: "motor", merk: "Honda", model: "Vario" }),
      });
      assert.strictEqual(addVehRes.status, 201);
      const addVehJson = (await addVehRes.json()) as any;
      assert.strictEqual(addVehJson.data.vehicleType, "Motor");

      // Deactivate account directly via repository
      const { dbCustomerRepository } = await import("../server/src/repositories/dbCustomerRepository");
      dbCustomerRepository.updateAccountStatus(accountId, "NONAKTIF");

      const meBlocked = await fetch(`${baseUrl}/api/v1/public/customer/me`, {
        headers: { Authorization: `Bearer ${token}` },
      });
      assert.strictEqual(meBlocked.status, 403);
      const blockedBody = (await meBlocked.json()) as any;
      assert.strictEqual(blockedBody.error?.code, "ACCOUNT_INACTIVE");
    });
  } finally {
    await new Promise<void>((resolve) => httpServer.close(() => resolve()));
  }
});

test("WORKSTREAM 4 — Schema, Security, Controllers & Prepared Migrations", async (t) => {
  const fs = await import("node:fs");
  const os = await import("node:os");
  const path = await import("node:path");
  const { DatabaseSync } = await import("node:sqlite");
  const { messengerService } = await import("../server/src/services/messengerService");
  const { recordStage5VerificationRevisions } = await import("../server/src/services/costRevisionTracker");
  const { resolveInvoiceA5LineItems } = await import("../src/app/components/InvoiceA5Dialog");
  const {
    planFase2dOpdbCleanup,
    runFase2dOpdbCleanup,
  } = await import("../server/src/database/migrations/2026-12-01-001-fase2d-opdb-ssot-cleanup");

  const app = createApp();
  const httpServer = http.createServer(app);
  await new Promise<void>((resolve) => httpServer.listen(0, "127.0.0.1", resolve));
  const address = httpServer.address() as any;
  const baseUrl = `http://127.0.0.1:${address.port}`;

  const adminToken = generateToken({
    userId: "usr-1",
    email: "svp@sun89.local",
    nama: "SVP Test",
    jabatan: "SVP",
    role: "administrator",
  });
  const messengerUserRow = db
    .prepare("SELECT id, email, nama, jabatan, employee_id FROM users WHERE UPPER(jabatan) = 'MESSENGER' AND status = 'Aktif' LIMIT 1")
    .get() as any;
  const messengerToken = messengerUserRow
    ? generateToken({
        userId: `usr-${messengerUserRow.id}`,
        email: messengerUserRow.email,
        nama: messengerUserRow.nama,
        jabatan: messengerUserRow.jabatan,
        role: "messenger",
        employeeId: messengerUserRow.employee_id || undefined,
      })
    : null;

  try {
    await t.test("W4-1: messengerService.getMessengersWithStats reads phone & wilayah via employees join without SQLite column error", () => {
      const empId = `EMP-W4-${Date.now()}`;
      db.prepare(
        `INSERT INTO employees (id, nik_ktp, nama_lengkap, no_hp, tgl_lahir, wilayah, alamat_domisili, jabatan, status_karyawan)
         VALUES (?, ?, 'Kurir W4 Test', '081233344455', '1992-05-05', 'Depok', 'Jl W4', 'MESSENGER', 'TETAP')`
      ).run(empId, `9999${Date.now()}`.slice(0, 16));
      db.prepare(
        `INSERT INTO users (employee_id, email, password_hash, password_salt, nama, jabatan, role, status)
         VALUES (?, ?, 'hash', 'salt', 'Kurir W4 Test', 'MESSENGER', 'messenger', 'Aktif')`
      ).run(empId, `kurir.w4.${Date.now()}@sun89.local`);

      const list = messengerService.getMessengersWithStats();
      const found = list.find((m) => m.employeeId === empId);
      assert.ok(found, "Messenger user joined with employee record must appear");
      assert.strictEqual(found.phone, "081233344455");
      assert.strictEqual(found.wilayah, "Depok");
    });

    await t.test("W4-2: costRevisionTracker handles flat breakdown arrays & isolates SWDKLLJ vs OPSEN PKB", () => {
      const orderNo = `ORD-W4-REV-${Date.now()}`;
      db.prepare(
        `INSERT INTO orders (
           order_no, customer, nomor_hp, layanan, nopol, current_step, current_stage_name,
           payment_status, data_json
         ) VALUES (?, 'Cust W4', '081200011122', 'Perpanjangan 1 Tahun', 'B 1234 W4', 5, 'Verifikasi Ulang', 'Belum Lunas', '{}')`
      ).run(orderNo);

      recordStage5VerificationRevisions({
        existing: {
          orderNo,
          jenisKendaraan: "Mobil",
          nominalSwdkllj: 143000,
          costSnapshot: {
            serviceId: "perpanjangan-1-tahun",
            serviceName: "Perpanjangan 1 Tahun",
            samsatId: "samsat-jakarta-timur",
            samsatName: "Samsat Jaktim",
            metodeLayanan: "Datang Langsung",
            biayaJasa: 250000,
            biayaSamsat: 1143000,
            biayaAntarJemput: 0,
            pkb: 1000000,
            swdkllj: 143000,
            dendaSwdkllj: 0,
            totalEstimasi: 1393000,
            createdAt: new Date().toISOString(),
            breakdown: [
              { itemId: "pajak-opsen-pkb", name: "OPSEN PKB", amount: 66000, category: "Pajak", source: "Kendaraan" },
              { itemId: "swdkllj", name: "SWDKLLJ", amount: 143000, category: "Pajak", source: "Kendaraan" },
            ],
          },
          costBreakdown: [],
        } as any,
        payload: { finalSwdkllj: 175000 },
        resolvedBiayaJasa: 250000,
        resolvedBiayaAntarJemput: 0,
        resolvedBiayaLainnya: 0,
        user: { userId: "usr-1", nama: "Admin W4", role: "admin" } as any,
        actorEmployeeId: null,
        nowIso: new Date().toISOString(),
      });

      const revs = db
        .prepare("SELECT item_key, item_name, previous_price, proposed_price FROM order_cost_revisions WHERE order_no = ?")
        .all(orderNo) as any[];
      const swdRev = revs.find((r) => r.item_key === "swdkllj");
      assert.ok(swdRev, "SWDKLLJ revision must be recorded");
      assert.strictEqual(swdRev.previous_price, 143000, "Must use SWDKLLJ 143k baseline, NOT OPSEN 66k");
      assert.strictEqual(swdRev.proposed_price, 175000);
      assert.strictEqual(swdRev.item_name, "SWDKLLJ");
    });

    await t.test("W4-3: Estimation read requires auth (401), order-corrections GET restricts messenger (403), validation blocks CLILEN & fractional currency", async () => {
      const estAnon = await fetch(`${baseUrl}/api/estimation/templates`);
      assert.strictEqual(estAnon.status, 401);

      const estAuth = await fetch(`${baseUrl}/api/estimation/templates`, {
        headers: { Authorization: `Bearer ${adminToken}` },
      });
      assert.strictEqual(estAuth.status, 200);

      if (messengerToken) {
        const corrMsg = await fetch(`${baseUrl}/api/order-corrections`, {
          headers: { Authorization: `Bearer ${messengerToken}` },
        });
        assert.strictEqual(corrMsg.status, 403);
      }

      const corrAdmin = await fetch(`${baseUrl}/api/order-corrections`, {
        headers: { Authorization: `Bearer ${adminToken}` },
      });
      assert.strictEqual(corrAdmin.status, 200);

      const clilenUserRes = await fetch(`${baseUrl}/api/users`, {
        method: "POST",
        headers: { "Content-Type": "application/json", Authorization: `Bearer ${adminToken}` },
        body: JSON.stringify({
          nama: "Test Invalid Jabatan",
          email: `clilen.${Date.now()}@sun89.local`,
          jabatan: "CLILEN",
          password: "password123",
        }),
      });
      assert.strictEqual(clilenUserRes.status, 400);

      const decPengRes = await fetch(`${baseUrl}/api/finance/pengeluaran`, {
        method: "POST",
        headers: { "Content-Type": "application/json", Authorization: `Bearer ${adminToken}` },
        body: JSON.stringify({ keterangan: "Test Decimal", nominal: 1234.56 }),
      });
      assert.strictEqual(decPengRes.status, 400);
    });

    await t.test("W4-4: InvoiceA5Dialog preserves granular historical Samsat breakdown alongside general totals", () => {
      const historicalResolved = resolveInvoiceA5LineItems(
        {
          biayaJasa: 200000,
          biayaSamsat: 678000,
          costSnapshot: {
            biayaSamsat: 678000,
            biayaJasa: 200000,
            totalEstimasi: 878000,
            pkb: 144000,
            swdkllj: 134000,
            breakdown: [
              { itemId: "cetak-skp", code: "ADM-04", name: "Proses dan ACC ID", amount: 350000, category: "Samsat", source: "HargaDasarSamsat" },
              { itemId: "mutasi-cetak-skp", code: "SAMSAT-01", name: "Cetak SKP Mutasi", amount: 50000, category: "Samsat", source: "HargaDasarSamsat" },
            ],
          },
          generalCostVariables: {
            items: {
              pkb: { isActive: true, includesInTotal: true, effectiveAmount: 144000 },
              swdkllj: { isActive: true, includesInTotal: true, effectiveAmount: 134000 },
            },
          },
        },
        878000
      );
      assert.ok(historicalResolved.samsatLineItems.some((i) => i.label === "Proses dan ACC ID" && i.amount === 350000));
      assert.ok(historicalResolved.samsatLineItems.some((i) => i.label === "Cetak SKP Mutasi" && i.amount === 50000));
    });

    await t.test("W4-5: Prepared OPDB cleanup migration dry-runs & executes idempotently on disposable DB copy", () => {
      const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "sun89-w4-mig-"));
      const copyPath = path.join(tmpDir, "disposable.sqlite");
      fs.copyFileSync(process.env.DB_PATH!, copyPath);
      const copyDb = new DatabaseSync(copyPath);

      try {
        copyDb.prepare(
          `INSERT INTO service_pricing_configs (id, service_id, service_name, samsat_id, wilayah, biaya_jasa, biaya_antar_jemput, data_json)
           VALUES ('w4:mig', 'perpanjangan-1-tahun', 'Perpanjangan 1 Tahun', '-', 'Global', 250000, 50000, ?)`
        ).run(JSON.stringify({ id: "w4:mig", service_id: "perpanjangan-1-tahun", data_json: "legacy", accIdRates: { adaBpkb: 1 } }));

        const tpl = copyDb.prepare("SELECT id, data_json FROM estimation_templates LIMIT 1").get() as any;
        const tplParsed = JSON.parse(tpl.data_json);
        tplParsed.accIdRates = { adaBpkb: 350000 };
        copyDb.prepare("UPDATE estimation_templates SET data_json = ? WHERE id = ?").run(JSON.stringify(tplParsed), tpl.id);

        copyDb.prepare(
          `INSERT OR IGNORE INTO samsat_pricing (id, nama_item, kategori, tipe_kendaraan, biaya_dasar, is_active, is_configured, data_json)
           VALUES ('mutasi-tes-w4', 'mutasi-tes-w4', 'Mutasi Keluar', 'Mobil', 10000, 1, 1, '{"code":"MT-W4"}')`
        ).run();

        const planBefore = planFase2dOpdbCleanup(copyDb);
        assert.ok(planBefore.servicePricingRowsNeedingSanitization >= 1);
        assert.ok(planBefore.estimationTemplatesWithAccIdRates.includes(tpl.id));
        assert.ok(planBefore.mutasiTestPricingIds.includes("mutasi-tes-w4"));

        const dryRes = runFase2dOpdbCleanup(copyDb, { dryRun: true });
        assert.strictEqual(dryRes.dryRun, true);
        assert.strictEqual(dryRes.sanitizedServicePricingCount, 0);

        const applyRes = runFase2dOpdbCleanup(copyDb, {
          dryRun: false,
          removeUnreferencedMutasiTest: true,
        });
        assert.ok(applyRes.sanitizedServicePricingCount >= 1);
        assert.ok(applyRes.cleanedEstimationTemplateCount >= 1);
        assert.strictEqual(applyRes.removedMutasiTestPricingCount, 1);

        const applyAgain = runFase2dOpdbCleanup(copyDb, {
          dryRun: false,
          removeUnreferencedMutasiTest: true,
        });
        assert.strictEqual(applyAgain.sanitizedServicePricingCount, 0);
        assert.strictEqual(applyAgain.cleanedEstimationTemplateCount, 0);
        assert.strictEqual(applyAgain.removedMutasiTestPricingCount, 0);
      } finally {
        copyDb.close();
        fs.rmSync(tmpDir, { recursive: true, force: true });
      }
    });

    await t.test("W4-6: Staging synthetic dataset runs cleanly on isolated sandbox & seeds both Mobil & Motor R2 tariffs", async () => {
      const { populateStagingSyntheticDataset } = await import("../server/src/database/stagingSyntheticDataset");
      const tmpStgDir = fs.mkdtempSync(path.join(os.tmpdir(), "sun89-w4-stg-"));
      const prevMode = process.env.SUN89_STAGING_MODE;
      const prevUpload = process.env.UPLOAD_DIR;
      const prevBackup = process.env.BACKUP_DIR;
      process.env.SUN89_STAGING_MODE = "1";
      process.env.UPLOAD_DIR = path.join(tmpStgDir, "uploads");
      process.env.BACKUP_DIR = path.join(tmpStgDir, "backups");

      try {
        const summary = populateStagingSyntheticDataset({
          dbPath: process.env.DB_PATH!,
          uploadDir: process.env.UPLOAD_DIR,
          backupDir: process.env.BACKUP_DIR,
        });
        assert.ok(summary.ordersCount > 0);
        assert.ok(summary.samsatTariffOverridesCount >= 8, "Must seed both Mobil & Motor R2 tariffs");
        const r2Count = (db
          .prepare("SELECT COUNT(*) as cnt FROM samsat_operational_tariffs WHERE tipe_kendaraan = 'Motor'")
          .get() as { cnt: number }).cnt;
        assert.ok(r2Count >= 4);
      } finally {
        process.env.SUN89_STAGING_MODE = prevMode;
        if (prevUpload === undefined) delete process.env.UPLOAD_DIR;
        else process.env.UPLOAD_DIR = prevUpload;
        if (prevBackup === undefined) delete process.env.BACKUP_DIR;
        else process.env.BACKUP_DIR = prevBackup;
        fs.rmSync(tmpStgDir, { recursive: true, force: true });
      }
    });
  } finally {
    await new Promise<void>((resolve) => httpServer.close(() => resolve()));
  }
});

test("WORKSTREAM 5 — Missing Route Coverage: Notifications, Internal Transfer Guard & Order Deletion RBAC", async (t) => {
  const { hashPassword } = await import("../server/src/utils/crypto");
  const app = createApp();
  const httpServer = http.createServer(app);
  await new Promise<void>((resolve) => httpServer.listen(0, "127.0.0.1", resolve));
  const address = httpServer.address() as any;
  const baseUrl = `http://127.0.0.1:${address.port}`;

  const { hash, salt } = hashPassword("pass1234");
  const insertUserStmt = db.prepare(`
    INSERT INTO users (email, password_hash, password_salt, nama, jabatan, role, status)
    VALUES (?, ?, ?, ?, ?, ?, 'Aktif')
  `);

  const ensureActorToken = (email: string, nama: string, jabatan: string, role: string) => {
    let row = db.prepare("SELECT id, email, nama, jabatan, role FROM users WHERE LOWER(email) = LOWER(?) LIMIT 1").get(email) as any;
    if (!row) {
      const ins = insertUserStmt.run(email, hash, salt, nama, jabatan, role);
      row = { id: Number(ins.lastInsertRowid), email, nama, jabatan, role };
    }
    return generateToken({
      userId: `usr-${row.id}`,
      email: row.email,
      nama: row.nama,
      jabatan: row.jabatan,
      role: row.role,
    } as any);
  };

  const svpToken = ensureActorToken("svp@birojasa.com", "SVP W5", "SVP", "administrator");
  const adminToken = ensureActorToken(`admin.w5.${Date.now()}@sun89.local`, "Admin W5", "ADMIN", "admin");
  const financeToken = ensureActorToken(`finance.w5.${Date.now()}@sun89.local`, "Finance W5", "FINANCE", "finance");
  const messengerToken = ensureActorToken(`msg.w5.${Date.now()}@sun89.local`, "Messenger W5", "MESSENGER", "messenger");

  try {
    await t.test("W5-1: /api/notifications enforces auth & SVP-only mutation/log access cleanly without throwing raw HTML", async () => {
      const anonRes = await fetch(`${baseUrl}/api/notifications/settings`);
      assert.strictEqual(anonRes.status, 401);

      const adminSettings = await fetch(`${baseUrl}/api/notifications/settings`, {
        headers: { Authorization: `Bearer ${adminToken}` },
      });
      assert.strictEqual(adminSettings.status, 200);
      const adminBody = (await adminSettings.json()) as any;
      assert.strictEqual(adminBody.success, true);

      const adminPutSettings = await fetch(`${baseUrl}/api/notifications/settings`, {
        method: "PUT",
        headers: { "Content-Type": "application/json", Authorization: `Bearer ${adminToken}` },
        body: JSON.stringify({ enableEmailNotifications: false }),
      });
      assert.strictEqual(adminPutSettings.status, 403);

      const adminLogs = await fetch(`${baseUrl}/api/notifications/logs`, {
        headers: { Authorization: `Bearer ${adminToken}` },
      });
      assert.strictEqual(adminLogs.status, 403);

      const svpLogs = await fetch(`${baseUrl}/api/notifications/logs`, {
        headers: { Authorization: `Bearer ${svpToken}` },
      });
      assert.strictEqual(svpLogs.status, 200);
      const logsBody = (await svpLogs.json()) as any;
      assert.strictEqual(logsBody.success, true);
      assert.ok(Array.isArray(logsBody.data));
    });

    await t.test("W5-2: POST /api/finance/transfer/office-to-messenger enforces RBAC & HTTP 410 TRANSFERS_DISABLED", async () => {
      const anonRes = await fetch(`${baseUrl}/api/finance/transfer/office-to-messenger`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ nominal: 100000, messengerId: "MSG-0001" }),
      });
      assert.strictEqual(anonRes.status, 401);

      const msgRes = await fetch(`${baseUrl}/api/finance/transfer/office-to-messenger`, {
        method: "POST",
        headers: { "Content-Type": "application/json", Authorization: `Bearer ${messengerToken}` },
        body: JSON.stringify({ nominal: 100000, messengerId: "MSG-0001" }),
      });
      assert.strictEqual(msgRes.status, 403);

      const finRes = await fetch(`${baseUrl}/api/finance/transfer/office-to-messenger`, {
        method: "POST",
        headers: { "Content-Type": "application/json", Authorization: `Bearer ${financeToken}` },
        body: JSON.stringify({ nominal: 100000, messengerId: "MSG-0001", keterangan: "Uji W5" }),
      });
      assert.strictEqual(finRes.status, 410);
      const finBody = (await finRes.json()) as any;
      assert.strictEqual(finBody.error?.code, "TRANSFERS_DISABLED");
    });

    await t.test("W5-3: DELETE /api/orders/:orderNo enforces auth/role RBAC & hard-deletes disposable test order with audit log", async () => {
      const created = orderService.createOrder(
        {
          customer: "Pelanggan W5 Delete",
          namaPemilik: "Pemilik W5",
          nomorHP: "081200009988",
          layanan: "Perpanjangan 1 Tahun",
          serviceId: "svc-perp-1th",
          wilayahSamsatAsal: "Jakarta Timur",
          jenisKendaraan: "Mobil",
          nopol: `B ${String(Date.now()).slice(-4)} W5D`,
          metodeLayanan: "Datang Langsung",
          biayaJasa: 250000,
          pkb: 500000,
          swdkllj: 143000,
          biayaSamsat: 643000,
          totalEstimasi: 893000,
          payment: { tipePembayaran: "Bayar di Akhir" },
        },
        { userId: "usr-1", role: "administrator", nama: "SVP W5" } as any
      );
      const orderNo = created.orderNo;

      // Finance and Messenger cannot DELETE /api/orders/:orderNo
      const finDel = await fetch(`${baseUrl}/api/orders/${orderNo}`, {
        method: "DELETE",
        headers: { Authorization: `Bearer ${financeToken}` },
      });
      assert.strictEqual(finDel.status, 403);

      const msgDel = await fetch(`${baseUrl}/api/orders/${orderNo}`, {
        method: "DELETE",
        headers: { Authorization: `Bearer ${messengerToken}` },
      });
      assert.strictEqual(msgDel.status, 403);

      // Administrator / SVP hard-deletes cleanly
      const svpDel = await fetch(`${baseUrl}/api/orders/${orderNo}`, {
        method: "DELETE",
        headers: { Authorization: `Bearer ${svpToken}` },
      });
      assert.strictEqual(svpDel.status, 200);
      const svpDelBody = (await svpDel.json()) as any;
      assert.strictEqual(svpDelBody.success, true);
      assert.strictEqual(dbOrderRepository.getByOrderNo(orderNo), undefined);

      // Second delete on non-existent order returns clean 404
      const secondDel = await fetch(`${baseUrl}/api/orders/${orderNo}`, {
        method: "DELETE",
        headers: { Authorization: `Bearer ${adminToken}` },
      });
      assert.strictEqual(secondDel.status, 404);
    });
  } finally {
    await new Promise<void>((resolve) => httpServer.close(() => resolve()));
  }
});
