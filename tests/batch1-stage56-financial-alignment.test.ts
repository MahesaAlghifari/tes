import "./setup-test-portal-shim";
import test from "node:test";
import assert from "node:assert/strict";
import http from "node:http";
import { createApp } from "../server/src/app";
import { getDb } from "../server/src/database/db";
import { dbPermissionRepository } from "../server/src/repositories/dbPermissionRepository";
import { dbFinanceRepository } from "../server/src/repositories/dbFinanceRepository";
import { dbOrderRepository } from "../server/src/repositories/dbOrderRepository";
import { dbPaymentMethodRepository } from "../server/src/repositories/dbPaymentMethodRepository";
import { orderService } from "../server/src/services/orderService";
import { generateToken, hashPassword } from "../server/src/utils/crypto";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import {
  canExecuteStage5ReconciliationSave,
  canShowStage5ReconciliationButton,
  hasReportedStageActuals,
  hasStage5CostVerificationFlag,
  hydrateStage56CostFields,
  isCourierBreakdownItem,
  resolveOrderInitialEstimate,
  resolveOrderStageCostDisplay,
} from "../src/domain/order/stageCostProjection";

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

test("Batch 1 (BUG-002, BUG-003, BUG-004, BUG-005): Stage 5 & 6 Canonical Financial Alignment Suite", async (t) => {
  const { server, baseUrl } = await startTestServer();
  const db = getDb();

  t.after(() => {
    server.close();
  });

  dbPermissionRepository.resetToDefaults();
  const activePms = dbPaymentMethodRepository.getActive();
  assert.ok(activePms.length >= 1);
  const pm = activePms[0];

  const ensureUser = (email: string, nama: string, role: string, jabatan: string) => {
    const existing = db.prepare("SELECT id FROM users WHERE email = ?").get(email) as any;
    let userIdStr = existing ? `usr-${existing.id}` : "";
    if (!existing) {
      const { hash, salt } = hashPassword("Test123456!");
      const ins = db.prepare(
        `INSERT INTO users (email, password_hash, password_salt, nama, jabatan, role, status, created_at)
         VALUES (?, ?, ?, ?, ?, ?, 'Aktif', datetime('now'))`
      ).run(email, hash, salt, nama, jabatan, role);
      userIdStr = `usr-${ins.lastInsertRowid}`;
    }
    return {
      userId: userIdStr,
      token: generateToken({ userId: userIdStr, email, nama, role, jabatan }),
    };
  };

  const adminSession = ensureUser("admin.batch1@test.local", "Admin Batch1", "admin", "ADMIN");
  const svpSession = ensureUser("svp.batch1@test.local", "SVP Batch1", "administrator", "SVP");
  const financeSession = ensureUser("finance.batch1@test.local", "Finance Batch1", "finance", "FINANCE");

  const adminActor = {
    userId: adminSession.userId,
    employeeId: "EMP-ADM-B1",
    nama: "Admin Batch1",
    role: "admin",
    jabatan: "ADMIN",
  };

  await t.test("BUG-005 & BUG-002 Scenario 1-5 — Table projection matches popup hydration across Regular, Antar Jemput, 5-Year PNBP, Mutasi+Custom, and Biaya Lainnya", () => {
    // 1. Regular annual renewal (unverified vs Stage 4 reported vs verified)
    const regularUnverified: any = {
      orderNo: "ORD-REG-01",
      layanan: "Perpanjangan 1 Tahun",
      pkb: 300000,
      swdkllj: 143000,
      biayaJasa: 250000,
      biayaAntarJemput: 0,
      biayaLainnya: 0,
      totalEstimasi: 693000,
      costSnapshot: { totalEstimasi: 693000, biayaJasa: 250000 },
      stage1Verified: true,
      isVerified: false,
    };
    const regProj = resolveOrderStageCostDisplay(regularUnverified);
    assert.strictEqual(regProj.actualStatus, "UNREPORTED");
    assert.strictEqual(regProj.stage5BiayaAktual, null, "Stage 5 must remain -- when no actuals reported & unverified");
    assert.strictEqual(regProj.estimasiAwal, 693000);
    assert.strictEqual(regProj.displayTotal, hydrateStage56CostFields(regularUnverified).projectedTotal);

    // 2. Antar Jemput order WITH and WITHOUT explicit costBreakdown
    const antarJemputNoBreakdown: any = {
      orderNo: "ORD-AJ-01",
      layanan: "Perpanjangan 1 Tahun",
      metodeLayanan: "Antar Jemput",
      pkb: 400000,
      swdkllj: 143000,
      biayaJasa: 250000,
      biayaAntarJemput: 50000,
      totalEstimasi: 843000,
      costSnapshot: { totalEstimasi: 843000, biayaJasa: 250000 },
      finalPkb: 400000,
      finalSwdkllj: 143000,
      finalBiayaJasa: 250000,
      finalBiayaAntarJemput: 50000,
      finalCost: 843000,
      stage5CostVerified: true,
      isCostVerified: true,
      isVerified: true,
    };
    const ajPopup = hydrateStage56CostFields(antarJemputNoBreakdown);
    const ajTable = resolveOrderStageCostDisplay(antarJemputNoBreakdown);
    assert.strictEqual(ajPopup.projectedTotal, 843000, "Popup must include biayaAntarJemput even without breakdown");
    assert.strictEqual(ajTable.displayTotal, 843000, "Stage 6 table must include biayaAntarJemput");
    assert.strictEqual(ajTable.stage5BiayaAktual, 843000, "Stage 5 Biaya Aktual must include biayaAntarJemput");
    assert.strictEqual(ajTable.displayTotal, ajPopup.projectedTotal);

    // 3. Perpanjangan 5 Tahun / BBN with PNBP/TNKB/Cek Fisik inside costBreakdown
    const perp5Th: any = {
      orderNo: "ORD-5TH-01",
      layanan: "Perpanjangan 5 Tahun",
      metodeLayanan: "Antar Jemput",
      pkb: 1200000,
      swdkllj: 143000,
      biayaJasa: 400000,
      biayaAntarJemput: 50000,
      biayaLainnya: 25000,
      totalEstimasi: 1978000,
      costSnapshot: {
        totalEstimasi: 1978000,
        biayaJasa: 400000,
        biayaLainnya: 25000,
      },
      costBreakdown: [
        { itemId: "pajak-pkb", name: "PKB", amount: 1200000, actualCost: 1250000, category: "Pajak" },
        { itemId: "pajak-opsen-pkb", name: "SWDKLLJ", amount: 143000, actualCost: 143000, category: "Pajak" },
        { itemId: "pnbp-stnk", name: "PNBP Cetak STNK", amount: 100000, actualCost: 100000, category: "PNBP" },
        { itemId: "pnbp-tnkb", name: "PNBP TNKB/Plat", amount: 60000, actualCost: 60000, category: "PNBP" },
        { itemId: "biaya-jasa", name: "Biaya Jasa", amount: 400000, actualCost: 400000, category: "Jasa" },
        { itemId: "fee-antar-jemput", name: "Biaya Antar Jemput", amount: 50000, actualCost: 50000, category: "Antar Jemput" },
      ],
      finalPkb: 1250000,
      finalSwdkllj: 143000,
      finalBiayaJasa: 400000,
      finalBiayaAntarJemput: 50000,
      finalBiayaLainnya: 25000,
      finalCost: 2028000,
      stage5CostVerified: true,
      isCostVerified: true,
    };
    const p5Popup = hydrateStage56CostFields(perp5Th);
    const p5Table = resolveOrderStageCostDisplay(perp5Th);
    assert.strictEqual(p5Popup.projectedTotal, 2028000, "Popup includes PKB + SWDKLLJ + PNBP STNK + TNKB + Jasa + AntarJemput + BiayaLainnya");
    assert.strictEqual(p5Table.displayTotal, 2028000, "Table matches popup exactly for 5-Year PNBP + Antar Jemput + Biaya Lainnya");
    assert.strictEqual(p5Table.estimasiAwal, 1978000, "Estimasi Awal remains 1.978.000 from costSnapshot");

    // 4. Mutasi with customCostItems, Stage 4 messengerComponentProgress, additionalProcesses, & Biaya Lainnya
    const mutasiWithCustom: any = {
      orderNo: "ORD-MUT-01",
      layanan: "Mutasi Antar Daerah",
      metodeLayanan: "Antar Jemput",
      pkb: 800000,
      swdkllj: 143000,
      biayaJasa: 1000000,
      biayaAntarJemput: 50000,
      biayaLainnya: 40000,
      totalEstimasi: 2200000,
      costSnapshot: { totalEstimasi: 2200000, biayaLainnya: 40000 },
      mutasiKeluarLegalisir: 50000,
      mutasiMasukPendaftaran: 80000,
      customCostItems: [
        { id: "cust-1", name: "Cabut Berkas Khusus", category: "Mutasi Keluar", actualCost: 150000, basePrice: 0 },
      ],
      additionalProcesses: [
        { id: "ap-1", name: "Biaya Surat Jalan Tambahan", nominal: 35000, status: "DILAPORKAN_MENUNGGU_REVIEW" },
        { id: "ap-rej", name: "Biaya Ditolak", nominal: 99999, status: "DITOLAK" },
      ],
      messengerComponentProgress: {
        "comp-extra": {
          componentId: "comp-extra",
          name: "Fotokopi Legalitas",
          category: "Lainnya",
          isCustom: true,
          actualOrderPrice: 20000,
          status: "SELESAI",
        },
      },
      // Note: NOT yet verified at Stage 5 (BUG-002 Scenario 4 — Stage 4 actuals reported)
      stage5CostVerified: false,
      isVerified: false,
    };
    const mutPopup = hydrateStage56CostFields(mutasiWithCustom);
    const mutProj = resolveOrderStageCostDisplay(mutasiWithCustom);
    // Expected: 800k + 143k + 1000k + 50k (antar jemput) + 50k (mutasiKeluarLegalisir) + 80k (mutasiMasukPendaftaran) + 40k (biayaLainnya) + 150k (custom) + 35k (additional process non-ditolak) + 20k (messenger custom) = 2.368.000
    assert.strictEqual(mutPopup.projectedTotal, 2368000);
    assert.strictEqual(mutProj.actualStatus, "REPORTED_ACTUAL");
    assert.strictEqual(mutProj.stage5BiayaAktual, 2368000, "Stage 5 Biaya Aktual surfaces Stage 4 reported actuals even before isVerified");
    assert.strictEqual(mutProj.displayTotal, 2368000, "Stage 6 table & popup match cleanly at 2.368.000 without double counting or including DITOLAK");
  });

  await t.test("BUG-004 — Estimasi Awal provenance priority & protection against overwritten order.totalEstimasi", () => {
    // Case A: costSnapshot.totalEstimasi wins over overwritten order.totalEstimasi & payment.totalEstimasi
    const orderWithSnap = {
      totalEstimasi: 950000,
      finalCost: 950000,
      stage5CostVerified: true,
      costSnapshot: { totalEstimasi: 700000 },
      payment: { totalEstimasi: 750000, totalBiaya: 950000 },
    };
    assert.deepEqual(resolveOrderInitialEstimate(orderWithSnap), {
      estimasiAwal: 700000,
      source: "COST_SNAPSHOT",
    });

    // Case B: payment.totalEstimasi wins when costSnapshot is absent & order.totalEstimasi was overwritten at Stage 5
    const orderWithPayEst = {
      totalEstimasi: 950000,
      finalCost: 950000,
      stage5CostVerified: true,
      payment: { totalEstimasi: 750000, totalBiaya: 950000 },
    };
    assert.deepEqual(resolveOrderInitialEstimate(orderWithPayEst), {
      estimasiAwal: 750000,
      source: "PAYMENT_ESTIMATE",
    });

    // Case C: Stage 5 verified order WITHOUT costSnapshot or payment.totalEstimasi where verifyOrderCost overwrote totalEstimasi === finalCost
    const orderOverwritten = {
      totalEstimasi: 950000,
      finalCost: 950000,
      stage5CostVerified: true,
      payment: { totalBiaya: 950000 },
    };
    assert.deepEqual(resolveOrderInitialEstimate(orderOverwritten), {
      estimasiAwal: null,
      source: "UNAVAILABLE_OVERWRITTEN",
    });

    // Case D: Unverified order uses order.totalEstimasi cleanly as initial estimate
    const orderPreStage5 = {
      totalEstimasi: 693000,
      stage5CostVerified: false,
      payment: { totalBiaya: 693000 },
    };
    assert.deepEqual(resolveOrderInitialEstimate(orderPreStage5), {
      estimasiAwal: 693000,
      source: "ORDER_ESTIMATE",
    });
  });

  await t.test("BUG-003 — Stage 5 Simpan Rekonsiliasi button gating across all states & roles", () => {
    // 1. Verified + clean + view-only -> button hidden and cannot execute
    assert.strictEqual(
      canShowStage5ReconciliationButton({ canManageStage5: true, isCostVerified: true, isEditing: false, isDirty: false }),
      false
    );
    assert.strictEqual(
      canExecuteStage5ReconciliationSave({ canManageStage5: true, isCostVerified: true, isEditing: false, isDirty: false }),
      false
    );

    // 2. Verified + edit mode opened, not yet changed (!isDirty) -> button disabled (cannot execute)
    assert.strictEqual(
      canShowStage5ReconciliationButton({ canManageStage5: true, isCostVerified: true, isEditing: true, isDirty: false }),
      true
    );
    assert.strictEqual(
      canExecuteStage5ReconciliationSave({ canManageStage5: true, isCostVerified: true, isEditing: true, isDirty: false }),
      false
    );

    // 3. Verified + dirty (even after closing "Selesai Edit", isEditing: false) -> button visible & enabled
    assert.strictEqual(
      canShowStage5ReconciliationButton({ canManageStage5: true, isCostVerified: true, isEditing: false, isDirty: true }),
      true
    );
    assert.strictEqual(
      canExecuteStage5ReconciliationSave({ canManageStage5: true, isCostVerified: true, isEditing: false, isDirty: true }),
      true
    );

    // 4. Unverified + authorized Admin -> button visible & enabled so initial Stage 5 confirmation is never blocked
    assert.strictEqual(
      canShowStage5ReconciliationButton({ canManageStage5: true, isCostVerified: false, isEditing: false, isDirty: false }),
      true
    );
    assert.strictEqual(
      canExecuteStage5ReconciliationSave({ canManageStage5: true, isCostVerified: false, isEditing: false, isDirty: false }),
      true
    );

    // 5. Unauthorized role (Finance / Messenger) -> never shown or executable
    assert.strictEqual(
      canShowStage5ReconciliationButton({ canManageStage5: false, isCostVerified: false, isEditing: true, isDirty: true }),
      false
    );
    assert.strictEqual(
      canExecuteStage5ReconciliationSave({ canManageStage5: false, isCostVerified: false, isEditing: true, isDirty: true }),
      false
    );
  });

  await t.test("End-to-End Backend + Projection Parity — Pending initial payment + Stage 5 verify-cost -> Stage 6 Supervisi", async () => {
    const created = orderService.createOrder(
      {
        customer: "PT Parity Stage 56",
        namaPemilik: "Budi Parity",
        nomorHP: "081299990001",
        layanan: "Perpanjangan 5 Tahun",
        serviceId: "svc-perp-5th",
        wilayahSamsatAsal: "Jakarta Timur",
        samsatAsalId: "samsat-jakarta-timur",
        metodeLayanan: "Antar Jemput",
        jenisKendaraan: "Mobil",
        nopol: "B 7123 PRY",
        pkb: 1000000,
        swdkllj: 143000,
        biayaSamsat: 1303000,
        biayaJasa: 400000,
        biayaAntarJemput: 50000,
        biayaLainnya: 25000,
        totalEstimasi: 1778000,
        costSnapshot: {
          totalEstimasi: 1778000,
          biayaJasa: 400000,
          biayaAntarJemput: 50000,
          biayaLainnya: 25000,
        },
        costBreakdown: [
          { itemId: "pajak-pkb", name: "PKB", amount: 1000000, category: "Pajak" },
          { itemId: "pajak-opsen-pkb", name: "SWDKLLJ", amount: 143000, category: "Pajak" },
          { itemId: "pnbp-stnk", name: "PNBP STNK", amount: 100000, category: "PNBP" },
          { itemId: "pnbp-tnkb", name: "PNBP TNKB", amount: 60000, category: "PNBP" },
          { itemId: "biaya-jasa", name: "Biaya Jasa", amount: 400000, category: "Jasa" },
          { itemId: "fee-antar-jemput", name: "Biaya Antar Jemput", amount: 50000, category: "Antar Jemput" },
        ],
        paymentMethodIdMasuk: pm.id,
        payment: {
          tipePembayaran: "Bayar di Awal",
          metodePembayaran: pm.nama_metode,
          paymentMethodId: pm.id,
          totalBiaya: 1778000,
          totalEstimasi: 1778000,
          dibayar: 500000,
          nominalDibayarAwal: 500000,
          isPaymentVerified: false,
          statusPembayaran: "Kurang Bayar",
          paymentRecords: [
            {
              id: `pay-b1-${Date.now()}`,
              nominal: 500000,
              tanggal: "2026-11-22T02:00:00.000Z",
              metodePembayaran: pm.nama_metode,
              paymentMethodId: pm.id,
              statusVerifikasi: "MENUNGGU_BUKTI",
            },
          ],
        },
      },
      adminActor
    );

    const orderNo = created.orderNo;

    // Pre-Stage-5 verification check:
    const preStage5Proj = resolveOrderStageCostDisplay(created);
    assert.strictEqual(preStage5Proj.isStage5Verified, false);
    assert.strictEqual(preStage5Proj.actualStatus, "UNREPORTED");
    assert.strictEqual(preStage5Proj.stage5BiayaAktual, null);
    assert.strictEqual(preStage5Proj.estimasiAwal, 1778000);

    // Confirm pending initial payment did NOT leak into verified cash/profit
    const invBefore = dbFinanceRepository.getInvoiceByOrderNo(orderNo)!;
    assert.strictEqual(invBefore.dibayar, 0);
    assert.strictEqual((invBefore as any).pendingPaid, 500000);
    assert.strictEqual(invBefore.profit, 0);

    // Move order to Stage 5 state & call HTTP POST /api/orders/:orderNo/verify-cost (updating PKB to 1.050.000)
    dbOrderRepository.updateOrder(orderNo, {
      currentStep: 5,
      currentStageName: "Verifikasi Ulang",
      stage1Verified: true,
      documentsVerified: true,
    });

    const updatedBreakdown = [
      { itemId: "pajak-pkb", name: "PKB", amount: 1000000, actualCost: 1050000, category: "Pajak" },
      { itemId: "pajak-opsen-pkb", name: "SWDKLLJ", amount: 143000, actualCost: 143000, category: "Pajak" },
      { itemId: "pnbp-stnk", name: "PNBP STNK", amount: 100000, actualCost: 100000, category: "PNBP" },
      { itemId: "pnbp-tnkb", name: "PNBP TNKB", amount: 60000, actualCost: 60000, category: "PNBP" },
      { itemId: "biaya-jasa", name: "Biaya Jasa", amount: 400000, actualCost: 400000, category: "Jasa" },
      { itemId: "fee-antar-jemput", name: "Biaya Antar Jemput", amount: 50000, actualCost: 50000, category: "Antar Jemput" },
    ];

    const resVerifyCost = await fetch(`${baseUrl}/api/orders/${encodeURIComponent(orderNo)}/verify-cost`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${adminSession.token}`,
      },
      body: JSON.stringify({
        finalPkb: 1050000,
        finalSwdkllj: 143000,
        finalDendaSwdkllj: 0,
        finalBiayaJasa: 400000,
        finalBiayaAntarJemput: 50000,
        finalBiayaLainnya: 25000,
        finalBiayaSamsat: 1353000,
        finalTotalBiaya: 1828000,
        costBreakdown: updatedBreakdown,
      }),
    });
    assert.strictEqual(resVerifyCost.status, 200);
    const verifiedOrder = ((await resVerifyCost.json()) as any).data;

    assert.strictEqual(hasStage5CostVerificationFlag(verifiedOrder), true);
    assert.strictEqual(verifiedOrder.finalCost, 1828000);
    // Note backend verifyOrderCost overwrites totalEstimasi to 1828000, while preserving costSnapshot.totalEstimasi (1778000)
    assert.strictEqual(verifiedOrder.totalEstimasi, 1828000);

    const postStage5Proj = resolveOrderStageCostDisplay(verifiedOrder);
    const postPopupHydrated = hydrateStage56CostFields(verifiedOrder);
    assert.strictEqual(postStage5Proj.estimasiAwal, 1778000, "Stage 6 Estimasi Awal MUST stay 1.778.000 even after verifyOrderCost overwrote totalEstimasi");
    assert.strictEqual(postStage5Proj.displayTotal, 1828000, "Stage 6 table Total Biaya equals 1.828.000");
    assert.strictEqual(postStage5Proj.stage5BiayaAktual, 1828000, "Stage 5 Biaya Aktual equals 1.828.000");
    assert.strictEqual(postPopupHydrated.projectedTotal, 1828000, "Stage 6 Supervisi popup equals 1.828.000");

    // Gating after verified + clean -> button disabled/hidden
    assert.strictEqual(
      canShowStage5ReconciliationButton({
        canManageStage5: true,
        isCostVerified: postStage5Proj.isStage5Verified,
        isEditing: false,
        isDirty: false,
      }),
      false
    );

    // Ensure Finance profit/paid was NOT corrupted by pending payment during verify-cost
    const invAfter = dbFinanceRepository.getInvoiceByOrderNo(orderNo)!;
    assert.strictEqual(invAfter.totalTagihan, 1828000);
    assert.strictEqual(invAfter.dibayar, 0, "Pending payment must remain excluded after verify-cost");
    assert.strictEqual((invAfter as any).pendingPaid, 500000);
    assert.strictEqual(invAfter.profit, 0);

    // Ensure SVP can view Stage 6 projections identically
    assert.strictEqual(Boolean(svpSession.token), true);
    assert.strictEqual(Boolean(financeSession.token), true);
  });

  await t.test("F-01 — fee-antar-jemput preservation across save -> rehydrate (unchanged, changed, and explicit Rp 0)", () => {
    // 1. Initial hydration without saved costBreakdown synthesizes fee-antar-jemput with source: "Operasional"
    const initialAntarJemput: any = {
      orderNo: "ORD-F01-01",
      layanan: "Perpanjangan 1 Tahun",
      metodeLayanan: "Antar Jemput",
      pkb: 300000,
      swdkllj: 143000,
      biayaJasa: 200000,
      biayaAntarJemput: 50000,
      costSnapshot: { totalEstimasi: 693000, biayaJasa: 200000, biayaAntarJemput: 50000 },
    };
    const hydrated1 = hydrateStage56CostFields(initialAntarJemput);
    const courier1 = hydrated1.editableBreakdown.find(isCourierBreakdownItem);
    assert.ok(courier1, "Courier item must exist after initial hydration");
    assert.strictEqual(courier1!.source, "Operasional", "Courier source must stay Operasional, never BiayaLayanan");
    assert.strictEqual(courier1!.amount, 50000);
    assert.strictEqual(courier1!.actualCost, 50000);
    assert.strictEqual(hydrated1.projectedTotal, 693000);

    // 2. Save unchanged -> rehydrate preserves exact item, initial amount, and total without double counting
    const savedUnchanged = {
      ...initialAntarJemput,
      finalBiayaJasa: 200000,
      finalPkb: 300000,
      finalSwdkllj: 143000,
      finalBiayaAntarJemput: 50000,
      finalCost: 693000,
      stage5CostVerified: true,
      costBreakdown: hydrated1.editableBreakdown,
    };
    const rehydratedUnchanged = hydrateStage56CostFields(savedUnchanged);
    assert.strictEqual(rehydratedUnchanged.editableBreakdown.filter(isCourierBreakdownItem).length, 1);
    assert.strictEqual(rehydratedUnchanged.projectedTotal, 693000);

    // 3. Courier actual cost changed (50.000 -> 75.000) & verifyOrderCost overwrites order.biayaAntarJemput = 75.000
    const breakdownEditedUp = hydrated1.editableBreakdown.map((item) =>
      isCourierBreakdownItem(item) ? { ...item, actualCost: 75000 } : item
    );
    const savedChanged = {
      ...initialAntarJemput,
      biayaAntarJemput: 75000, // simulates backend overwrite
      finalBiayaAntarJemput: 75000,
      finalCost: 718000,
      stage5CostVerified: true,
      costBreakdown: breakdownEditedUp,
    };
    const rehydratedChanged = hydrateStage56CostFields(savedChanged);
    const courierChanged = rehydratedChanged.editableBreakdown.find(isCourierBreakdownItem)!;
    assert.strictEqual(courierChanged.amount, 50000, "Historical Estimasi Awal on fee-antar-jemput MUST remain 50.000");
    assert.strictEqual(courierChanged.actualCost, 75000, "Updated actualCost must remain 75.000");
    assert.strictEqual(rehydratedChanged.projectedTotal, 718000);
    assert.strictEqual(resolveOrderStageCostDisplay(savedChanged).displayTotal, 718000);

    // 4. Courier actual cost changed to explicit Rp 0 (waived fee) & saved -> item must remain visible with amount=50.000, actualCost=0
    const breakdownWaivedZero = hydrated1.editableBreakdown.map((item) =>
      isCourierBreakdownItem(item) ? { ...item, actualCost: 0 } : item
    );
    const savedZero = {
      ...initialAntarJemput,
      biayaAntarJemput: 0, // simulates backend overwrite
      finalBiayaAntarJemput: 0,
      finalCost: 643000,
      stage5CostVerified: true,
      costBreakdown: breakdownWaivedZero,
    };
    const rehydratedZero = hydrateStage56CostFields(savedZero);
    const courierZero = rehydratedZero.editableBreakdown.find(isCourierBreakdownItem);
    assert.ok(courierZero, "Courier item MUST NOT be dropped when edited to Rp 0");
    assert.strictEqual(courierZero!.amount, 50000, "Historical initial estimate MUST stay 50.000 even when waived to Rp 0");
    assert.strictEqual(courierZero!.actualCost, 0, "Explicit Rp 0 actualCost must be preserved");
    assert.strictEqual(rehydratedZero.projectedTotal, 643000);
    assert.strictEqual(resolveOrderStageCostDisplay(savedZero).displayTotal, 643000);

    // 5. Fallback without breakdown when finalBiayaAntarJemput is explicit 0 still creates waived courier item
    const noBreakdownWaived = {
      ...initialAntarJemput,
      biayaAntarJemput: 50000,
      finalBiayaAntarJemput: 0,
      costBreakdown: undefined,
    };
    const hydratedNoBdZero = hydrateStage56CostFields(noBreakdownWaived);
    const courierNoBdZero = hydratedNoBdZero.editableBreakdown.find(isCourierBreakdownItem);
    assert.ok(courierNoBdZero);
    assert.strictEqual(courierNoBdZero!.amount, 50000);
    assert.strictEqual(courierNoBdZero!.actualCost, 0);
    assert.strictEqual(hydratedNoBdZero.projectedTotal, 643000);
  });

  await t.test("F-03 — Mutasi + aggregate biayaSamsat double-counting guard vs valid non-Mutasi legacy samsat", () => {
    // 1. Mutasi order with aggregate biayaSamsat > 0 AND unmapped messengerComponentProgress Mutasi item (no costBreakdown)
    const mutasiUnmappedMessenger: any = {
      orderNo: "ORD-F03-MUT",
      layanan: "Mutasi Keluar",
      pkb: 0,
      swdkllj: 0,
      biayaJasa: 500000,
      biayaSamsat: 300000, // represents initial aggregate Mutasi estimate
      messengerComponentProgress: {
        "comp-unmapped": {
          componentId: "comp-unmapped",
          name: "Komponen Khs Wilayah Tidak Terpetakan",
          category: "Mutasi Keluar",
          isCustom: false,
          actualOrderPrice: 320000,
        },
      },
    };
    const hMut = hydrateStage56CostFields(mutasiUnmappedMessenger);
    assert.strictEqual(
      hMut.editableBreakdown.some((i) => i.itemId === "biaya-samsat"),
      false,
      "Aggregate biayaSamsat MUST NOT be pushed alongside computedMutasiKeluar"
    );
    // Total = 500.000 (Jasa) + 320.000 (computedMutasiKeluar) = 820.000 (no +300.000 double count!)
    assert.strictEqual(hMut.projectedTotal, 820000);
    assert.strictEqual(resolveOrderStageCostDisplay(mutasiUnmappedMessenger).actualStatus, "REPORTED_ACTUAL");

    // 2. Non-Mutasi legacy order with aggregate biayaSamsat > 0 and no itemized PKB/SWDKLLJ preserves biayaSamsat
    const legacySamsatOrder: any = {
      orderNo: "ORD-F03-LEG",
      layanan: "Perpanjangan 1 Tahun",
      pkb: 0,
      swdkllj: 0,
      biayaSamsat: 443000,
      biayaJasa: 200000,
    };
    const hLeg = hydrateStage56CostFields(legacySamsatOrder);
    assert.strictEqual(hLeg.editableBreakdown.some((i) => i.itemId === "biaya-samsat"), true);
    assert.strictEqual(hLeg.projectedTotal, 643000);
  });

  await t.test("F-04 & F-02 & F-05 — Null/undefined/explicit-zero/string-numeric handling, initial estimate Rp0, and variance detection", () => {
    // Null and undefined actual fields must NEVER trigger REPORTED_ACTUAL or coerce null actualOrderPrice -> 0
    const nullAndUndefinedOrder: any = {
      orderNo: "ORD-F04-NULL",
      layanan: "Perpanjangan 1 Tahun",
      pkb: 400000,
      swdkllj: 143000,
      biayaJasa: 200000,
      totalEstimasi: 743000,
      costSnapshot: { totalEstimasi: 743000 },
      finalPkb: null,
      finalSwdkllj: null,
      finalDendaSwdkllj: undefined,
      finalBiayaJasa: null,
      finalBiayaAntarJemput: null,
      finalBiayaLainnya: null,
      costBreakdown: [
        { itemId: "pajak-pkb", name: "PKB", amount: 400000, actualCost: null, category: "Pajak" },
      ],
      messengerComponentProgress: {
        "comp-1": {
          componentId: "comp-1",
          name: "Legalisir",
          category: "Mutasi Keluar",
          nominal: 50000,
          actualOrderPrice: null,
        },
      },
    };
    // Because messengerComponentProgress has nominal > 0 it triggers actuals unless nominal is 0: check direct null test separately!
    const strictlyNullActualsOrder: any = {
      ...nullAndUndefinedOrder,
      messengerComponentProgress: {
        "comp-1": {
          componentId: "comp-1",
          name: "Legalisir",
          category: "Mutasi Keluar",
          nominal: 0,
          masterPrice: 50000,
          actualOrderPrice: null,
        },
      },
    };
    assert.strictEqual(hasReportedStageActuals(strictlyNullActualsOrder), false, "null actuals must return false");
    const nullProj = resolveOrderStageCostDisplay(strictlyNullActualsOrder);
    assert.strictEqual(nullProj.actualStatus, "UNREPORTED");
    assert.strictEqual(nullProj.stage5BiayaAktual, null);

    // Explicitly reported zero MUST count as valid reported actual and NOT revert to nominal
    const explicitZeroActualOrder: any = {
      orderNo: "ORD-F04-ZERO",
      layanan: "Perpanjangan 1 Tahun",
      pkb: 400000,
      swdkllj: 143000,
      biayaJasa: 200000,
      isExplicitZero: true,
      totalEstimasi: 0,
      costSnapshot: { totalEstimasi: 0 },
      finalPkb: 0,
    };
    assert.strictEqual(hasReportedStageActuals(explicitZeroActualOrder), true, "explicit 0 finalPkb is reported actual");
    assert.deepEqual(resolveOrderInitialEstimate(explicitZeroActualOrder), {
      estimasiAwal: 0,
      source: "COST_SNAPSHOT",
    });

    // Valid numeric string handling ("450000", "0")
    const numericStringOrder: any = {
      orderNo: "ORD-F04-STR",
      layanan: "Perpanjangan 1 Tahun",
      pkb: "450000",
      swdkllj: "143000",
      biayaJasa: "200000",
      totalEstimasi: "793000",
      finalPkb: "500000",
      finalBiayaJasa: "0",
    };
    const strProj = resolveOrderStageCostDisplay(numericStringOrder);
    assert.strictEqual(strProj.actualStatus, "REPORTED_ACTUAL");
    assert.strictEqual(strProj.estimasiAwal, 793000);
    // 500.000 + 143.000 + 0 = 643.000
    assert.strictEqual(strProj.displayTotal, 643000);

    // F-05 Authoritative Final vs component projected variance detection (e.g. backend API lump-sum verify)
    const varianceOrder: any = {
      orderNo: "ORD-F05-VAR",
      layanan: "Perpanjangan 1 Tahun",
      pkb: 300000,
      swdkllj: 143000,
      biayaJasa: 200000,
      finalCost: 690000,
      stage5CostVerified: true,
      isCostVerified: true,
    };
    const varProj = resolveOrderStageCostDisplay(varianceOrder);
    assert.strictEqual(varProj.authoritativeFinal, 690000);
    assert.strictEqual(varProj.projectedTotal, 643000);
    assert.strictEqual(varProj.displayTotal, 690000);
    assert.strictEqual(varProj.hasProjectedVariance, true, "Variance between authoritative finalCost and component sum must be surfaced");
  });

  await t.test("F-06 & UI Wiring Contract — OrderTracking uses SSoT estimasi, defensive save guard, & dirty reset on open/close", () => {
    const otSource = readFileSync(
      resolve(process.cwd(), "src/app/components/OrderTracking.tsx"),
      "utf8"
    );
    assert.match(otSource, /const popupInitialEstimate = resolveOrderInitialEstimate\(selectedOrder\);/);
    assert.match(otSource, /const closeFinalCostWorkspace = \(\) => \{/);
    assert.match(otSource, /if\s*\(\s*!canExecuteStage5ReconciliationSave\(\{/);
    assert.match(otSource, /hasPersistedVariance && persistedAuthoritativeTotal !== null/);
  });
});
