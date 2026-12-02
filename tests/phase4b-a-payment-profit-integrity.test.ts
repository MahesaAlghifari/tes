import "./setup-test-portal-shim";
import test from "node:test";
import assert from "node:assert/strict";
import React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { MemoryRouter } from "react-router";
import { getDb } from "../server/src/database/db";
import { orderService } from "../server/src/services/orderService";
import { financeService } from "../server/src/services/financeService";
import { dbOrderRepository } from "../server/src/repositories/dbOrderRepository";
import { dbFinanceRepository } from "../server/src/repositories/dbFinanceRepository";
import { dbPaymentMethodRepository } from "../server/src/repositories/dbPaymentMethodRepository";
import { projectOrderToContractRow, deriveStatusPembayaran } from "../src/app/data/penjualanContractData";
import { FinanceDetailPage } from "../src/app/components/FinanceDetailPage";

const spvUser: any = {
  userId: "usr-spv-p4ba",
  employeeId: "EMP-0001",
  nama: "SVP Remediation Tester",
  role: "administrator",
  jabatan: "SVP",
};

const courierUser: any = {
  userId: "usr-courier-p4ba",
  employeeId: "EMP-0004",
  nama: "Ahmad Kurir",
  role: "messenger",
};

function renderDetailMarkup(item: Record<string, any>): string {
  return renderToStaticMarkup(
    React.createElement(
      MemoryRouter,
      null,
      React.createElement(FinanceDetailPage, {
        subTabTitle: "Data Penjualan - Perpanjangan 1 Tahun",
        item,
        columns: [],
        onBack: () => {},
      })
    )
  );
}

test("Phase 4B-A (BUG-P2-A): Payment Verification, Metadata & Profit Projection Suite", async (t) => {
  const db = getDb();
  const activePms = dbPaymentMethodRepository.getActive();
  assert.ok(activePms.length >= 1, "Isolated DB must contain at least one active payment method");
  const activePm = activePms[0];

  const basePayload = (overrides: Record<string, any> = {}) => ({
    customer: "Customer Phase 4B-A",
    namaPemilik: "Pemilik Phase 4B-A",
    nomorHP: "081234567899",
    layanan: "Perpanjangan 1 Tahun",
    serviceId: "svc-perp-1th",
    wilayahSamsatAsal: "Jakarta Timur",
    samsatAsalId: "samsat-jakarta-timur",
    metodeLayanan: "Antar Jemput",
    jenisKendaraan: "Mobil",
    nopol: `B ${Math.floor(1000 + Math.random() * 8999)} PBA`,
    pkb: 300000,
    swdkllj: 143000,
    dendaSwdkllj: 0,
    biayaSamsat: 443000,
    biayaJasa: 250000,
    biayaAntarJemput: 50000,
    biayaLainnya: 0,
    totalEstimasi: 743000,
    ...overrides,
  });

  await t.test("Scenario 1 — Initial payment entered, evidence pending verification", () => {
    const order = orderService.createOrder(
      basePayload({
        customer: "Scenario 1 Pending Customer",
        paymentMethodIdMasuk: activePm.id,
        payment: {
          tipePembayaran: "Bayar di Awal",
          metodePembayaran: activePm.nama_metode,
          paymentMethodId: activePm.id,
          namaBank: activePm.bank || "",
          totalBiaya: 743000,
          dibayar: 250000,
          nominalDibayarAwal: 250000,
          isPaymentVerified: false,
          statusPembayaran: "Kurang Bayar",
          paymentRecords: [
            {
              id: `pay-s1-${Date.now()}`,
              nominal: 250000,
              tanggal: "2026-11-21T06:00:00.000Z",
              metodePembayaran: activePm.nama_metode,
              paymentMethodId: activePm.id,
              namaBank: activePm.bank || "",
              statusVerifikasi: "MENUNGGU_BUKTI",
              uploadedBy: "Admin Test",
            },
          ],
        },
      }),
      spvUser
    );

    const inv = dbFinanceRepository.getInvoiceByOrderNo(order.orderNo)!;
    assert.ok(inv, "Invoice must exist");
    assert.strictEqual(inv.dibayar, 0, "Pending initial payment MUST NOT count as verified dibayar");
    assert.strictEqual((inv as any).uangMasuk, 0, "Pending initial payment MUST NOT count as uangMasuk");
    assert.strictEqual((inv as any).pendingPaid, 250000, "Submitted nominal must be preserved as pendingPaid");
    assert.strictEqual(inv.status, "UNPAID");
    assert.strictEqual(inv.profit, 0, "Unverified payment must yield Rp 0 gross profit");
    assert.strictEqual((inv as any).tanggalBayar, undefined, "Pending date must NOT promote to inv.tanggalBayar");
    assert.strictEqual((inv as any).tanggalUangMasuk, "", "Pending date must NOT promote to inv.tanggalUangMasuk");

    const dbPayRows = dbFinanceRepository.getPaymentsByOrderNo(order.orderNo);
    assert.strictEqual(dbPayRows.length, 1, "Pending payment must exist in invoice_payments");
    assert.strictEqual(dbPayRows[0].status_verifikasi, "MENUNGGU_BUKTI");
    assert.strictEqual(dbPayRows[0].kas_kantor_id, null, "Pending payment must not post to kas_kantor");
    assert.strictEqual(dbPayRows[0].verified_at, null);

    assert.strictEqual(deriveStatusPembayaran(undefined, order), "Belum Bayar", "Fallback deriveStatusPembayaran must ignore unverified dibayar");
    const row = projectOrderToContractRow(order, inv, false);
    assert.strictEqual(row["Uang Masuk dari Konsumen"], 0);
    assert.strictEqual(row.pendingPaymentAmount, 250000);
    assert.strictEqual(row["Status Pembayaran"], "Belum Bayar");
    assert.strictEqual(row["Tanggal Uang Masuk"], "-");
    assert.strictEqual(row["Profit"], 0);

    const html = renderDetailMarkup(row);
    assert.ok(html.includes("Menunggu Verifikasi"), "FinanceDetailPage must distinguish pending verification");
    assert.ok(html.includes("250.000"), "FinanceDetailPage must show pending nominal clearly");
    assert.ok(!html.includes("(Defisit)"), "FinanceDetailPage must NEVER display false COGS deficit on pending order");
  });

  await t.test("Scenario 2 — No payment received", () => {
    const order = orderService.createOrder(
      basePayload({
        customer: "Scenario 2 Unpaid Customer",
        payment: {
          tipePembayaran: "Bayar di Akhir",
          metodePembayaran: "",
          totalBiaya: 743000,
          dibayar: 0,
          isPaymentVerified: false,
          statusPembayaran: "Belum Lunas",
        },
      }),
      spvUser
    );

    const inv = dbFinanceRepository.getInvoiceByOrderNo(order.orderNo)!;
    assert.strictEqual(inv.dibayar, 0);
    assert.strictEqual(inv.status, "UNPAID");
    assert.strictEqual(inv.profit, 0);

    const row = projectOrderToContractRow(order, inv, false);
    assert.strictEqual(row["Uang Masuk dari Konsumen"], 0);
    assert.strictEqual(row.pendingPaymentAmount, 0);
    assert.strictEqual(row["Status Pembayaran"], "Belum Bayar");
    assert.strictEqual(row["Tanggal Uang Masuk"], "-");
    assert.strictEqual(row["Metode Pembayaran Masuk"], "-");
    assert.strictEqual(row["Profit"], 0);

    const rowWithoutInv = projectOrderToContractRow(order, undefined, false);
    assert.strictEqual(rowWithoutInv["Profit"], 0, "Projection without linked invoice must not subtract full COGS into negative profit");

    const html = renderDetailMarkup(row);
    assert.ok(!html.includes("(Defisit)"), "Unpaid order must not render negative full-COGS deficit");
  });

  await t.test("Scenario 3 & 4 — Payment verified (partial payment)", () => {
    const order = orderService.createOrder(
      basePayload({
        customer: "Scenario 3-4 Partial Customer",
        totalEstimasi: 1000000,
        biayaSamsat: 600000,
        pkb: 457000,
        swdkllj: 143000,
        biayaJasa: 400000,
        biayaAntarJemput: 0,
        payment: {
          tipePembayaran: "Bayar di Awal",
          metodePembayaran: activePm.nama_metode,
          paymentMethodId: activePm.id,
          totalBiaya: 1000000,
          dibayar: 400000,
          nominalDibayarAwal: 400000,
          isPaymentVerified: false,
          statusPembayaran: "Kurang Bayar",
        },
      }),
      spvUser
    );

    const verifyRes = financeService.verifyPayment({
      orderNo: order.orderNo,
      confirmedAmount: 400000,
      verifierName: spvUser.nama,
      user: spvUser,
      proofPayload: { fileName: "dp.jpg", fileUrl: "/uploads/dp.jpg" },
    });

    assert.strictEqual(verifyRes.invoice.dibayar, 400000);
    assert.strictEqual(verifyRes.invoice.sisa, 600000);
    assert.strictEqual(verifyRes.invoice.status, "PARTIAL");
    assert.strictEqual((verifyRes.invoice as any).pendingPaid, 0);
    // Canonical proportional COGS: alpha = 0.6 -> matchedCOGS = 240k -> profit = 160k
    assert.strictEqual(verifyRes.invoice.profit, 160000);

    const row = projectOrderToContractRow(verifyRes.order, verifyRes.invoice, false);
    assert.strictEqual(row["Uang Masuk dari Konsumen"], 400000);
    assert.strictEqual(row["Sisa Tagihan"], 600000);
    assert.strictEqual(row["Status Pembayaran"], "Kurang Bayar");
    assert.notStrictEqual(row["Tanggal Uang Masuk"], "-", "Verified payment must show confirmed payment date");
    assert.strictEqual(row["Profit"], 160000);

    const html = renderDetailMarkup(row);
    assert.ok(html.includes("160.000"), "FinanceDetailPage must match canonical proportional partial profit (160.000)");
    assert.ok(!html.includes("(Defisit)"), "Partial payment with healthy margin must not show false deficit");
  });

  await t.test("Scenario 5 — Fully paid invoice", () => {
    const order = orderService.createOrder(
      basePayload({
        customer: "Scenario 5 Full Customer",
        totalEstimasi: 1000000,
        biayaSamsat: 600000,
        pkb: 457000,
        swdkllj: 143000,
        biayaJasa: 400000,
        biayaAntarJemput: 0,
        payment: {
          tipePembayaran: "Bayar di Awal",
          metodePembayaran: activePm.nama_metode,
          paymentMethodId: activePm.id,
          totalBiaya: 1000000,
          dibayar: 1000000,
          nominalDibayarAwal: 1000000,
          isPaymentVerified: false,
          statusPembayaran: "Lunas",
        },
      }),
      spvUser
    );

    const verifyRes = financeService.verifyPayment({
      orderNo: order.orderNo,
      confirmedAmount: 1000000,
      verifierName: spvUser.nama,
      user: spvUser,
      proofPayload: { fileName: "lunas.jpg", fileUrl: "/uploads/lunas.jpg" },
    });

    assert.strictEqual(verifyRes.invoice.dibayar, 1000000);
    assert.strictEqual(verifyRes.invoice.sisa, 0);
    assert.strictEqual(verifyRes.invoice.status, "PAID");
    assert.strictEqual(verifyRes.invoice.profit, 400000);

    const row = projectOrderToContractRow(verifyRes.order, verifyRes.invoice, false);
    assert.strictEqual(row["Uang Masuk dari Konsumen"], 1000000);
    assert.strictEqual(row["Sisa Tagihan"], 0);
    assert.strictEqual(row["Status Pembayaran"], "Lunas");
    assert.strictEqual(row["Profit"], 400000);

    const html = renderDetailMarkup(row);
    assert.ok(html.includes("400.000"), "FinanceDetailPage must render full canonical profit 400.000");
  });

  await t.test("Scenario 6 & 7 — Pending and verified payments coexist + Verification regression / anti-double-count", () => {
    const order = orderService.createOrder(
      basePayload({
        customer: "Scenario 6-7 Coexist Customer",
        totalEstimasi: 1000000,
        biayaSamsat: 600000,
        pkb: 457000,
        swdkllj: 143000,
        biayaJasa: 400000,
        biayaAntarJemput: 0,
        payment: {
          tipePembayaran: "Bayar di Awal",
          metodePembayaran: activePm.nama_metode,
          paymentMethodId: activePm.id,
          totalBiaya: 1000000,
          dibayar: 400000,
          nominalDibayarAwal: 400000,
          isPaymentVerified: false,
          statusPembayaran: "Kurang Bayar",
        },
      }),
      spvUser
    );

    // 1. Verify initial 400.000 payment
    const v1 = financeService.verifyPayment({
      orderNo: order.orderNo,
      confirmedAmount: 400000,
      verifierName: spvUser.nama,
      user: spvUser,
      proofPayload: { fileName: "p1.jpg", fileUrl: "/uploads/p1.jpg" },
    });
    const firstPayRows = dbFinanceRepository.getPaymentsByOrderNo(order.orderNo);
    assert.strictEqual(firstPayRows.length, 1);

    // 2. Repeated verification on the already verified payment MUST reject cleanly (no double-count)
    assert.throws(
      () =>
        financeService.verifyPayment({
          orderNo: order.orderNo,
          paymentId: firstPayRows[0].payment_id,
          confirmedAmount: 400000,
          verifierName: spvUser.nama,
          user: spvUser,
          proofPayload: { fileName: "p1.jpg", fileUrl: "/uploads/p1.jpg" },
        }),
      /sudah diverifikasi|PAYMENT_ALREADY_VERIFIED/i
    );

    // 3. Advance order through Stages 1 -> 7 cleanly so subsequent payment gating opens, then record a second UNVERIFIED payment (300.000)
    orderService.verifyOrder(order.orderNo, {}, spvUser);
    orderService.advanceOrder(order.orderNo, "Penjadwalan", { tanggalJemput: "2026-11-21", messenger: "Ahmad Kurir", messengerEmployeeId: "EMP-0004" }, spvUser);
    orderService.acceptMessengerTask(order.orderNo, "Jemput Dokumen", courierUser);
    orderService.startPickupTask(order.orderNo, courierUser);
    orderService.completePickupTask(order.orderNo, { checklist: { stnkAsli: true } }, courierUser);
    orderService.advanceOrder(order.orderNo, "Verifikasi Dokumen", {}, spvUser);
    orderService.advanceOrder(order.orderNo, "Proses Samsat", {
      documentsVerified: true,
      samsatMessengerId: "EMP-0004",
      samsatMessengerName: "Ahmad Kurir",
      samsatProcesses: [{ id: "comp-1", name: "Cek Fisik", status: "COMPLETED" }],
    }, spvUser);
    const oS4 = orderService.getByOrderNo(order.orderNo);
    const completedSamsat = (oS4.samsatProcesses || [{ id: "comp-1", name: "Cek Fisik" }]).map((p: any) => ({ ...p, status: "COMPLETED", isCompleted: true }));
    dbOrderRepository.updateOrder(order.orderNo, {
      samsatProcesses: completedSamsat,
      samsatMessengerId: "EMP-0004",
      samsatMessengerName: "Ahmad Kurir",
      samsatPickupMessengerId: "EMP-0004",
      samsatPickupMessengerName: "Ahmad Kurir",
    });
    orderService.acceptMessengerTask(order.orderNo, "Proses Samsat", courierUser);
    orderService.completeSamsatProcess(order.orderNo, {}, courierUser);
    orderService.acceptMessengerTask(order.orderNo, "Jemput Hasil Samsat", courierUser);
    orderService.completeSamsatPickupTask(order.orderNo, courierUser, {});
    orderService.advanceOrder(order.orderNo, "Verifikasi Ulang", { samsatCompletedAt: new Date().toISOString() }, spvUser);
    orderService.approveOrderDocuments(order.orderNo, 5, spvUser, ["stnk.jpg"]);
    orderService.verifyOrderCost(
      order.orderNo,
      {
        finalBiayaSamsat: 600000,
        finalBiayaJasa: 400000,
        finalBiayaAntarJemput: 0,
        finalTotalBiaya: 1000000,
      },
      spvUser
    );
    orderService.advanceOrder(order.orderNo, "Supervisi", {}, spvUser);
    orderService.advanceOrder(order.orderNo, "Pengantaran", {
      approvedBySpv: spvUser.nama,
      spvName: spvUser.nama,
      messengerPengantar: "Ahmad Kurir",
      deliveryMessengerId: "EMP-0004",
      documentApproval: { stage6Approved: true, stage6ApprovedAt: new Date().toISOString() } as any,
    }, spvUser);

    financeService.recordPayment(
      v1.invoice.id,
      300000,
      {
        paymentMethodId: activePm.id,
        metodePembayaran: activePm.nama_metode,
        autoVerify: false,
        idempotencyKey: `coexist-pending-${Date.now()}`,
        buktiBayar: { fileName: "p2-pending.jpg", fileUrl: "/uploads/p2-pending.jpg" },
      },
      spvUser
    );

    const invCoexist = dbFinanceRepository.getInvoiceByOrderNo(order.orderNo)!;
    const ordCoexist = orderService.getByOrderNo(order.orderNo);

    // Verified cash stays 400.000, pending stays 300.000, profit stays 160.000
    assert.strictEqual(invCoexist.dibayar, 400000, "Additional pending payment MUST NOT inflate recognized dibayar");
    assert.strictEqual((invCoexist as any).pendingPaid, 300000, "Additional pending payment must be tracked separately in pendingPaid");
    assert.strictEqual(invCoexist.sisa, 600000, "Sisa must exclude unverified pending payment");
    assert.strictEqual(invCoexist.status, "PARTIAL");
    assert.strictEqual(invCoexist.profit, 160000, "Profit must recognize only verified cash (400k -> 160k profit)");

    const rowCoexist = projectOrderToContractRow(ordCoexist, invCoexist, false);
    assert.strictEqual(rowCoexist["Uang Masuk dari Konsumen"], 400000);
    assert.strictEqual(rowCoexist.pendingPaymentAmount, 300000);
    assert.strictEqual(rowCoexist["Status Pembayaran"], "Kurang Bayar");
    assert.strictEqual(rowCoexist["Profit"], 160000);

    const htmlCoexist = renderDetailMarkup(rowCoexist);
    assert.ok(htmlCoexist.includes("400.000") && htmlCoexist.includes("300.000"), "Detail page must show both confirmed 400k and pending 300k distinctly");
    assert.ok(htmlCoexist.includes("160.000"), "Detail page must show verified partial profit 160k");

    // 4. Verify the pending 300.000 payment -> total recognized becomes 700.000, profit = 280.000, kas_kantor = 2 Debit rows
    const pendingRow = dbFinanceRepository.getPaymentsByOrderNo(order.orderNo).find((p: any) => p.status_verifikasi === "MENUNGGU_VERIFIKASI");
    assert.ok(pendingRow?.payment_id, "Second pending payment row must exist in invoice_payments");

    const v2 = financeService.verifyPayment({
      orderNo: order.orderNo,
      paymentId: pendingRow.payment_id,
      confirmedAmount: 300000,
      verifierName: spvUser.nama,
      user: spvUser,
      proofPayload: { fileName: "p2-pending.jpg", fileUrl: "/uploads/p2-pending.jpg" },
    });

    assert.strictEqual(v2.invoice.dibayar, 700000);
    assert.strictEqual((v2.invoice as any).pendingPaid, 0);
    assert.strictEqual(v2.invoice.sisa, 300000);
    assert.strictEqual(v2.invoice.profit, 280000, "700k recognized with 0.6 COGS ratio = 420k COGS -> 280k profit");

    const kasDebits = db.prepare("SELECT * FROM kas_kantor WHERE order_no = ? AND status = 'Debit'").all(order.orderNo) as any[];
    assert.strictEqual(kasDebits.length, 2, "Exactly 2 Debit Kas Kantor entries after verifying 2 payments");
  });
});
