import "./setup-test-portal-shim";
import test from "node:test";
import assert from "node:assert/strict";
import React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { MemoryRouter } from "react-router";
import { createApp } from "../server/src/app";
import { orderService } from "../server/src/services/orderService";
import { financeService } from "../server/src/services/financeService";
import { calculateCanonicalInvoiceTotals } from "../server/src/services/canonicalInvoiceCalculator";
import { dbOrderRepository } from "../server/src/repositories/dbOrderRepository";
import { dbFinanceRepository } from "../server/src/repositories/dbFinanceRepository";
import { dbPaymentMethodRepository } from "../server/src/repositories/dbPaymentMethodRepository";
import { validateOrderPricingSanity } from "../server/src/utils/pricingSanityCheck";
import { resolveCanonicalSamsatCogs } from "../src/domain/finance/samsatCogs";
import { extractRowUangKeluar } from "../src/domain/finance/dataPenjualanTotals";
import { projectOrderToContractRow } from "../src/app/data/penjualanContractData";
import { FinanceDetailPage } from "../src/app/components/FinanceDetailPage";
import { InvoiceA5Dialog } from "../src/app/components/InvoiceA5Dialog";

const spvUser: any = {
  userId: "usr-spv-p4bb",
  employeeId: "EMP-0001",
  nama: "SVP Remediation Tester 4B-B",
  role: "administrator",
  jabatan: "SVP",
};

function renderFinanceDetailHtml(item: Record<string, any>): string {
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

function renderInvoiceA5Html(data: Record<string, any>): string {
  return renderToStaticMarkup(
    React.createElement(InvoiceA5Dialog, {
      open: true,
      onOpenChange: () => {},
      data,
    })
  );
}

test("Phase 4B-B (BUG-P2-B): Biaya Lainnya End-to-End Integrity Suite", async (t) => {
  createApp();
  const activePms = dbPaymentMethodRepository.getActive();
  assert.ok(activePms.length >= 1, "Isolated DB must contain at least one active payment method");
  const activePm = activePms[0];

  const makePayload = (overrides: Record<string, any> = {}) => ({
    customer: "Customer Phase 4B-B",
    namaPemilik: "Pemilik Phase 4B-B",
    nomorHP: "081299988877",
    layanan: "Perpanjangan 1 Tahun",
    serviceId: "svc-perp-1th",
    wilayahSamsatAsal: "Jakarta Timur",
    samsatAsalId: "samsat-jakarta-timur",
    metodeLayanan: "Antar Jemput",
    jenisKendaraan: "Mobil",
    nopol: `B ${Math.floor(1000 + Math.random() * 8999)} PBB`,
    pkb: 300000,
    swdkllj: 143000,
    dendaSwdkllj: 0,
    biayaSamsat: 443000,
    biayaJasa: 250000,
    biayaAntarJemput: 50000,
    biayaLainnya: 50000,
    keteranganBiayaLainnya: "Parkir & Materai",
    totalEstimasi: 793000,
    costSnapshot: {
      serviceId: "perpanjangan-1-tahun",
      serviceName: "Perpanjangan 1 Tahun",
      biayaJasa: 250000,
      biayaSamsat: 443000,
      biayaAntarJemput: 50000,
      biayaLainnya: 50000,
      keteranganBiayaLainnya: "Parkir & Materai",
      pkb: 300000,
      swdkllj: 143000,
      dendaSwdkllj: 0,
      totalEstimasi: 793000,
      breakdown: [
        { itemId: "pajak-pkb", code: "PKB", name: "PKB Pokok", amount: 300000, category: "Pajak", source: "Kendaraan" },
        { itemId: "pajak-swdkllj", code: "SWDKLLJ", name: "SWDKLLJ", amount: 143000, category: "Pajak", source: "Kendaraan" },
        { itemId: "biaya-jasa", code: "JASA", name: "Biaya Jasa", amount: 250000, category: "Jasa", source: "BiayaLayanan" },
        { itemId: "fee-antar-jemput", code: "OPS-ANTARJEMPUT", name: "Layanan Kurir Antar-Jemput", amount: 50000, category: "Operasional", source: "Operasional" },
        { itemId: "biaya-lainnya-order", code: "BIAYA-LAIN", name: "Biaya Lainnya (Parkir & Materai)", amount: 50000, category: "Operasional", source: "Operasional" },
      ],
    },
    ...overrides,
  });

  await t.test("Scenario 1 — Ad hoc Biaya Lainnya persists cleanly in order, invoice, and Data Penjualan without polluting biayaSamsat", () => {
    const order = orderService.createOrder(makePayload(), spvUser);
    assert.ok(order.orderNo);

    const savedOrder = dbOrderRepository.getByOrderNo(order.orderNo)! as any;
    const savedInv = dbFinanceRepository.getInvoiceByOrderNo(order.orderNo)! as any;
    assert.ok(savedOrder && savedInv);

    assert.strictEqual(Number(savedOrder.biayaLainnya), 50000);
    assert.strictEqual(savedOrder.keteranganBiayaLainnya, "Parkir & Materai");
    assert.strictEqual(Number(savedOrder.biayaSamsat), 443000, "Biaya Lainnya must NOT be folded into biayaSamsat");
    assert.strictEqual(Number(savedOrder.totalEstimasi), 793000);

    assert.strictEqual(Number(savedInv.biayaLainnya ?? savedInv.biaya_lainnya), 50000);
    assert.strictEqual(Number(savedInv.biayaSamsat), 443000);
    assert.strictEqual(Number(savedInv.totalTagihan), 793000);
    assert.strictEqual(Number(savedInv.profit), 0, "Unpaid order with Biaya Lainnya must stay profit=0");

    const projected = projectOrderToContractRow(savedOrder, savedInv);
    assert.strictEqual(projected["Biaya Pokok Samsat"], 443000);
    assert.strictEqual(projected["Biaya Jasa"], 250000);
    assert.strictEqual(projected["Biaya Antar Jemput"], 50000);
    assert.strictEqual(projected["Biaya Lainnya"], 50000);
    assert.strictEqual(projected["Total Tagihan Konsumen"], 793000);
    assert.strictEqual(projected["Profit"], 0);
    assert.strictEqual(extractRowUangKeluar(projected), 493000, "Uang Keluar must equal Samsat (443k) + Biaya Lainnya (50k)");
  });

  await t.test("Scenario 2 — COGS resolver excludes BIAYA-LAIN (regional + ad hoc order item) from biayaSamsat", () => {
    const cogs = resolveCanonicalSamsatCogs({
      biayaJasa: 250000,
      biayaAntarJemput: 50000,
      biayaLainnya: 85000,
      totalTagihan: 828000,
      pkb: 300000,
      swdkllj: 143000,
      costSnapshot: {
        biayaJasa: 250000,
        biayaSamsat: 443000,
        biayaLainnya: 85000,
        breakdown: [
          { itemId: "pkb", name: "PKB", amount: 300000, category: "Pajak" },
          { itemId: "swd", name: "SWDKLLJ", amount: 143000, category: "Pajak" },
          { itemId: "bl-wilayah-1", code: "BIAYA-LAIN", name: "Biaya Wilayah", amount: 35000, category: "Operasional", source: "BiayaLayanan" },
          { itemId: "biaya-lainnya-order", code: "BIAYA-LAIN", name: "Biaya Lainnya (Materai)", amount: 50000, category: "Operasional", source: "Operasional" },
        ],
      },
    });
    assert.strictEqual(cogs.biayaSamsat, 443000);
    assert.strictEqual(cogs.samsatAdminTotal, 0);
  });

  await t.test("Scenario 3 — Partial & full verified payments deduct proportional Biaya Lainnya consistently across Calculator, Revenue Analytics, Data Penjualan, and Finance Detail", () => {
    const order = orderService.createOrder(
      makePayload({
        customer: "Partial To Full Biaya Lainnya",
        paymentMethodIdMasuk: activePm.id,
      }),
      spvUser
    );
    dbOrderRepository.updateOrder(order.orderNo, {
      currentStep: 7,
      currentStageName: "Supervisi",
      approvedBySpv: true,
      isVerified: true,
      finalCost: 793000,
    });
    const inv = dbFinanceRepository.getInvoiceByOrderNo(order.orderNo)! as any;

    // 3a. Half verified payment: 396,500 of 793,000
    // Direct outlay = 443,000 + 50,000 = 493,000 => proportional outlay = 246,500 => profit = 150,000
    financeService.recordPayment(
      inv.id,
      396500,
      {
        paymentMethodId: activePm.id,
        metodePembayaran: activePm.nama_metode,
        namaBank: activePm.bank || "",
        tanggal: "2026-11-21",
        buktiPembayaran: {
          fileName: "dp-half.jpg",
          fileType: "image",
          fileUrl: "/uploads/dp-half.jpg",
        },
      },
      spvUser
    );
    const pending1 = dbFinanceRepository
      .getPaymentsByOrderNo(order.orderNo)
      .find((p: any) => String(p.status_verifikasi || "").toUpperCase() !== "TERVERIFIKASI");
    assert.ok(pending1?.payment_id || pending1?.id, "First payment row must exist");
    financeService.verifyPayment({
      orderNo: order.orderNo,
      paymentId: pending1.payment_id || pending1.id,
      invoiceId: inv.id,
      confirmedAmount: 396500,
      user: spvUser,
    });

    const afterHalfInv = dbFinanceRepository.getInvoiceByOrderNo(order.orderNo)! as any;
    const afterHalfOrder = dbOrderRepository.getByOrderNo(order.orderNo)! as any;
    const analyticsHalf = dbFinanceRepository.getProfitList().find((r: any) => r.orderNo === order.orderNo);
    assert.strictEqual(Number(afterHalfInv.dibayar), 396500);
    assert.strictEqual(Number(afterHalfInv.profit), 150000);
    assert.strictEqual(Number(analyticsHalf?.profit), 150000);

    const projectedHalf = projectOrderToContractRow(afterHalfOrder, afterHalfInv);
    assert.strictEqual(projectedHalf["Profit"], 150000);

    // 3b. Remaining verified payment: 396,500 -> Lunas (793,000)
    // Total outlay = 493,000 => Final Profit = 793,000 - 493,000 = 300,000 (Jasa 250k + Kurir 50k)
    financeService.recordPayment(
      inv.id,
      396500,
      {
        paymentMethodId: activePm.id,
        metodePembayaran: activePm.nama_metode,
        namaBank: activePm.bank || "",
        tanggal: "2026-11-21",
        buktiPembayaran: {
          fileName: "lunas.jpg",
          fileType: "image",
          fileUrl: "/uploads/lunas.jpg",
        },
      },
      spvUser
    );
    const pending2 = dbFinanceRepository
      .getPaymentsByOrderNo(order.orderNo)
      .find((p: any) => String(p.status_verifikasi || "").toUpperCase() !== "TERVERIFIKASI");
    assert.ok(pending2?.payment_id || pending2?.id, "Second payment row must exist");
    financeService.verifyPayment({
      orderNo: order.orderNo,
      paymentId: pending2.payment_id || pending2.id,
      invoiceId: inv.id,
      confirmedAmount: 396500,
      user: spvUser,
    });

    const afterFullInv = dbFinanceRepository.getInvoiceByOrderNo(order.orderNo)! as any;
    const afterFullOrder = dbOrderRepository.getByOrderNo(order.orderNo)! as any;
    const analyticsFull = dbFinanceRepository.getProfitList().find((r: any) => r.orderNo === order.orderNo);

    assert.strictEqual(afterFullInv.status, "PAID");
    assert.strictEqual(Number(afterFullInv.profit), 300000, "Final Profit must exclude Biaya Lainnya (50k) + Biaya Samsat (443k)");
    assert.strictEqual(Number(analyticsFull?.profit), 300000);
    assert.strictEqual(Number(analyticsFull?.biayaLainnya), 50000);

    const projectedFull = projectOrderToContractRow(afterFullOrder, afterFullInv);
    assert.strictEqual(projectedFull["Profit"], 300000);
    assert.strictEqual(projectedFull["Biaya Lainnya"], 50000);

    const detailHtml = renderFinanceDetailHtml(projectedFull);
    assert.ok(detailHtml.includes("Biaya Lainnya"), "FinanceDetailPage faktur must list Biaya Lainnya");
    assert.ok(detailHtml.includes("50.000"), "FinanceDetailPage faktur must display Rp 50.000");

    const invoiceHtml = renderInvoiceA5Html(projectedFull);
    assert.ok(invoiceHtml.includes("Biaya Lainnya"), "InvoiceA5Dialog must display Biaya Lainnya line item");
    assert.ok(invoiceHtml.includes("50.000"), "InvoiceA5Dialog must display Biaya Lainnya nominal Rp 50.000");
    assert.ok(invoiceHtml.includes("793.000"), "InvoiceA5Dialog must show full Total Tagihan Konsumen");
  });

  await t.test("Scenario 4 — Stage 5 verifyOrderCost preserves existing biayaLainnya when omitted, and updates order/invoice/profit when changed", () => {
    const order = orderService.createOrder(
      makePayload({
        customer: "Stage 5 Preserve & Edit Biaya Lainnya",
        currentStep: 5,
        currentStageName: "Verifikasi Dokumen & Biaya",
      }),
      spvUser
    );

    // 4a. Omit finalBiayaLainnya -> must preserve 50,000 rather than wiping to 0
    const preserved = orderService.verifyOrderCost(
      order.orderNo,
      {
        finalBiayaJasa: 250000,
        finalBiayaAntarJemput: 50000,
        finalBiayaSamsat: 443000,
        finalTotalBiaya: 793000,
      },
      spvUser
    ) as any;
    assert.strictEqual(Number(preserved.biayaLainnya), 50000, "Stage 5 verifyOrderCost without finalBiayaLainnya must preserve initial 50,000");
    const invPreserved = dbFinanceRepository.getInvoiceByOrderNo(order.orderNo)! as any;
    assert.strictEqual(Number(invPreserved.biayaLainnya ?? invPreserved.biaya_lainnya), 50000);

    // 4b. Change finalBiayaLainnya from 50,000 -> 80,000 (total 823,000)
    const edited = orderService.verifyOrderCost(
      order.orderNo,
      {
        finalBiayaJasa: 250000,
        finalBiayaAntarJemput: 50000,
        finalBiayaLainnya: 80000,
        keteranganBiayaLainnya: "Revisi Materai + Parkir Samsat",
        finalBiayaSamsat: 443000,
        finalTotalBiaya: 823000,
      },
      spvUser
    ) as any;
    assert.strictEqual(Number(edited.biayaLainnya), 80000);
    assert.strictEqual(Number(edited.finalBiayaLainnya), 80000);
    assert.strictEqual(Number(edited.totalEstimasi), 823000);
    const invEdited = dbFinanceRepository.getInvoiceByOrderNo(order.orderNo)! as any;
    assert.strictEqual(Number(invEdited.biayaLainnya ?? invEdited.biaya_lainnya), 80000);
    assert.strictEqual(Number(invEdited.totalTagihan), 823000);

    const calc = calculateCanonicalInvoiceTotals({
      invoiceNo: invEdited.invoiceNo,
      orderNo: order.orderNo,
      totalTagihan: 823000,
      biayaSamsat: 443000,
      biayaLainnya: 80000,
      basePaid: 823000,
      payments: [],
    });
    assert.strictEqual(calc.grossProfit, 300000);
  });

  await t.test("Scenario 5 — Negative Biaya Lainnya is rejected by server pricing validator & non-annual service preserves Biaya Lainnya", () => {
    const invalidPricing = validateOrderPricingSanity({
      totalBiaya: 500000,
      biayaJasa: 250000,
      biayaSamsat: 250000,
      biayaLainnya: -10000,
    });
    assert.strictEqual(invalidPricing.isValid, false);
    assert.strictEqual(invalidPricing.errorCode, "INVALID_PRICING");

    // Generic service without PKB (e.g., Blokir STNK) with Biaya Lainnya
    const genericOrder = orderService.createOrder(
      {
        customer: "Generic Service Biaya Lainnya",
        namaPemilik: "Generic Owner",
        nomorHP: "081211122233",
        layanan: "Blokir STNK",
        metodeLayanan: "Datang Langsung",
        jenisKendaraan: "Mobil",
        nopol: "B 4444 BLK",
        pkb: 0,
        swdkllj: 0,
        biayaSamsat: 0,
        biayaJasa: 150000,
        biayaAntarJemput: 0,
        biayaLainnya: 25000,
        keteranganBiayaLainnya: "Fotokopi Berkas",
        totalEstimasi: 175000,
        isExplicitZero: true,
      } as any,
      spvUser
    );
    const savedGeneric = dbOrderRepository.getByOrderNo(genericOrder.orderNo)! as any;
    const savedGenericInv = dbFinanceRepository.getInvoiceByOrderNo(genericOrder.orderNo)! as any;
    assert.strictEqual(Number(savedGeneric.biayaLainnya), 25000);
    assert.strictEqual(Number(savedGenericInv.biayaLainnya ?? savedGenericInv.biaya_lainnya), 25000);
    assert.strictEqual(Number(savedGenericInv.totalTagihan), 175000);
  });
});
