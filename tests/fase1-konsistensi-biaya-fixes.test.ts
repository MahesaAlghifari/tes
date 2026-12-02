import test, { before, after } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import http from "node:http";
import React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { createApp } from "../server/src/app";
import { db } from "../server/src/database/db";
import { dbFinanceRepository } from "../server/src/repositories/dbFinanceRepository";
import { dbOrderRepository } from "../server/src/repositories/dbOrderRepository";
import { dbOrderCostRevisionRepository } from "../server/src/repositories/dbOrderCostRevisionRepository";
import { orderService } from "../server/src/services/orderService";
import {
  InvoiceA5Dialog,
  resolveInvoiceA5LineItems,
} from "../src/app/components/InvoiceA5Dialog";
import { resolveFallbackStep2OpsenPkb } from "../src/domain/order/generalCostVariables";
import { findRevisionsForCostItem } from "../src/domain/order/costRevisions";
import {
  buildStage5BreakdownReconciliations,
  hydrateStage56CostFields,
  mergeStage5CostBreakdown,
  resolveStage5ScalarTaxLookup,
  type StageMutasiBaseMaps,
} from "../src/domain/order/stageCostProjection";
import type { OrderCostBreakdownItem } from "../src/domain/pricing/types";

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
  server?.closeAllConnections?.();
  server?.close();
});

test("FASE 1 Verification — Groups A, B, C, and D (Isolated DB)", async (t) => {
  await t.test("Group A1: InvoiceA5Dialog modern order/invoice with explicit biayaSamsat + swdkllj avoids double-render of SWDKLLJ", () => {
    const modernOrderPayload = {
      orderNo: "ORD-A5-MOD-01",
      invoice: "INV/A5-MOD-01",
      customer: "Pelanggan Modern",
      nopol: "B 1001 MOD",
      layanan: "Perpanjangan 1 Tahun",
      totalTagihan: 2793000,
      dibayar: 2793000,
      biayaJasa: 250000,
      biayaSamsat: 2543000, // Already includes PKB 2.400.000 + SWDKLLJ 143.000
      pkb: 2400000,
      swdkllj: 143000,
      costSnapshot: { biayaSamsat: 2543000, biayaJasa: 250000, totalEstimasi: 2793000 },
    };

    const resolved = resolveInvoiceA5LineItems(modernOrderPayload, 2793000);
    assert.strictEqual(resolved.hasExplicitBiayaSamsat, true);
    assert.strictEqual(resolved.biayaJasa, 250000);
    assert.strictEqual(resolved.pkb, 2400000);
    assert.strictEqual(resolved.swdkllj, 143000);
    assert.strictEqual(resolved.showSwdklljRow, true);
    assert.strictEqual(
      resolved.biayaJasa + resolved.pkb + resolved.swdkllj + resolved.otherSamsat + resolved.biayaAntarJemput + resolved.biayaLainnya,
      2793000
    );

    const html = renderToStaticMarkup(
      React.createElement(InvoiceA5Dialog, {
        open: true,
        onOpenChange: () => {},
        data: modernOrderPayload,
      })
    );
    assert.ok(html.includes("2.400.000"), "Row PKB Pokok must decompose cleanly inside Biaya Pokok Samsat");
    assert.ok(html.includes("250.000"), "Row 1 must show Biaya Jasa");
    assert.ok(html.includes("SWDKLLJ / Jasa Raharja"), "SWDKLLJ row must stay visible when swdkllj > 0 without double-counting");
    assert.ok(html.includes("143.000"), "SWDKLLJ 143.000 must render once without double-counting total");
    assert.ok(html.includes("2.793.000"), "Canonical Total must remain 2.793.000");
  });

  await t.test("Group A2: InvoiceA5Dialog legacy format without explicit biayaSamsat preserves separate SWDKLLJ row and sums cleanly", () => {
    const legacyPayload = {
      orderNo: "ORD-A5-LEG-01",
      invoice: "INV/A5-LEG-01",
      customer: "Pelanggan Legacy",
      nopol: "B 2002 LEG",
      layanan: "Perpanjangan 1 Tahun",
      totalTagihan: 2793000,
      dibayar: 2793000,
      biayaJasa: 250000,
      pkb: 2400000,
      swdkllj: 143000,
      costSnapshot: { totalEstimasi: 2793000 },
    };

    const resolved = resolveInvoiceA5LineItems(legacyPayload, 2793000);
    assert.strictEqual(resolved.hasExplicitBiayaSamsat, false);
    assert.strictEqual(resolved.biayaJasa, 250000);
    assert.strictEqual(resolved.pkb, 2400000);
    assert.strictEqual(resolved.swdkllj, 143000);
    assert.strictEqual(resolved.showSwdklljRow, true);
    assert.strictEqual(
      resolved.biayaJasa + resolved.pkb + resolved.swdkllj + resolved.biayaAntarJemput + resolved.biayaLainnya,
      2793000
    );

    const html = renderToStaticMarkup(
      React.createElement(InvoiceA5Dialog, {
        open: true,
        onOpenChange: () => {},
        data: legacyPayload,
      })
    );
    assert.ok(html.includes("SWDKLLJ / Jasa Raharja"), "Legacy invoice without biayaSamsat must show Row 3 SWDKLLJ");
    assert.ok(html.includes("2.400.000"), "Legacy invoice must show PKB separately");
    assert.ok(html.includes("143.000"), "Legacy invoice must show SWDKLLJ 143.000");

    // Legacy without pkb field infers pkb = total - jasa - swdkllj
    const legacyInferred = resolveInvoiceA5LineItems(
      { totalTagihan: 2793000, biayaJasa: 250000, swdkllj: 143000 },
      2793000
    );
    assert.strictEqual(legacyInferred.pkb, 2400000);
    assert.strictEqual(legacyInferred.swdkllj, 143000);
  });

  await t.test("Group B: BuatOrder fallback Step 2 resolves OPSEN PKB strictly from opsenPkb and never reads cost.swdkllj", () => {
    const buatOrderSrc = fs.readFileSync(
      path.resolve(process.cwd(), "src/app/components/BuatOrder.tsx"),
      "utf8"
    );
    // Must not render cost.swdkllj directly inside the fallback OPSEN PKB row
    assert.match(buatOrderSrc, /resolveFallbackStep2OpsenPkb/);
    const opsenBlockIdx = buatOrderSrc.indexOf("const fallbackOpsenAmount = resolveFallbackStep2OpsenPkb");
    assert.ok(opsenBlockIdx > 0);
    const opsenBlockSlice = buatOrderSrc.slice(opsenBlockIdx, opsenBlockIdx + 360);
    assert.ok(!opsenBlockSlice.includes("cost.swdkllj"), "Fallback OPSEN PKB row must never read cost.swdkllj");

    // Unit behavior checks
    assert.strictEqual(resolveFallbackStep2OpsenPkb({ opsenPkb: 50000, swdkllj: 143000 }, 50000), 50000);
    assert.strictEqual(resolveFallbackStep2OpsenPkb({ swdkllj: 143000 }, undefined), 0);
    assert.strictEqual(
      resolveFallbackStep2OpsenPkb(
        {
          swdkllj: 143000,
          generalCostVariables: { items: { opsenPkb: { estimatedAmount: 85000 } } },
        },
        null
      ),
      85000
    );
  });

  await t.test("Group C: dbFinanceRepository.updateInvoicePayment maps voidAt, voidBy, and voidKasKantorId to schema columns voided_at, voided_by, reversal_kas_id", () => {
    const orderNo = "ORD-FASE1-VOID-001";
    const invoiceNo = "INV-FASE1-VOID-001";
    const payId = "pay-11111111-1111-4111-8111-111111111111";

    db.prepare(
      "INSERT INTO orders (order_no, customer, nomor_hp, layanan, nopol, total_biaya, data_json) VALUES (?, ?, ?, ?, ?, ?, '{}')"
    ).run(orderNo, "Uji Void Map", "081211112222", "Perpanjangan 1 Tahun", "B 4444 VDM", 1000000);

    db.prepare(
      "INSERT INTO finance_invoices (invoice_no, order_no, customer, layanan, status, total_tagihan, dibayar, sisa, data_json, biaya_samsat, biaya_jasa, biaya_lainnya) VALUES (?, ?, ?, ?, 'PARTIAL', 1000000, 500000, 500000, '{}', 750000, 250000, 0)"
    ).run(invoiceNo, orderNo, "Uji Void Map", "Perpanjangan 1 Tahun");

    const rec = dbFinanceRepository.recordInvoicePayment({
      paymentId: payId,
      invoiceNo,
      orderNo,
      nominal: 500000,
      metodePembayaran: "Transfer",
      statusVerifikasi: "TERVERIFIKASI",
    });
    assert.strictEqual(rec.paymentId, payId);

    const kasInsert = db
      .prepare("INSERT INTO kas_kantor (tanggal, keterangan, status, debit, kredit, saldo) VALUES (?, ?, ?, 0, 500000, 0)")
      .run("2026-11-28", "Reversal Uji Void FASE 1", "Verified");
    const reversalKasId = Number(kasInsert.lastInsertRowid);

    const updatedOk = dbFinanceRepository.updateInvoicePayment(payId, {
      isVoid: 1,
      voidReason: "Koreksi input",
      voidAt: "2026-11-28T13:10:00.000Z",
      voidBy: "Mahesa Alghifari",
      voidKasKantorId: reversalKasId,
    });
    assert.strictEqual(updatedOk, true);

    const row = db
      .prepare("SELECT is_void, void_reason, voided_at, voided_by, reversal_kas_id FROM invoice_payments WHERE payment_id = ?")
      .get(payId) as any;
    assert.strictEqual(row.is_void, 1);
    assert.strictEqual(row.void_reason, "Koreksi input");
    assert.strictEqual(row.voided_at, "2026-11-28T13:10:00.000Z");
    assert.strictEqual(row.voided_by, "Mahesa Alghifari");
    assert.strictEqual(row.reversal_kas_id, reversalKasId);
  });

  await t.test("Group D: Stage 5 records canonical revisions (pkb-tertunggak, pajak-baru, opsen-pkb, cetak-skp), preserves Mutasi & Biaya Lainnya in costBreakdown, keeps costSnapshot intact, and skips unchanged revisons", async () => {
    const initialBreakdown: OrderCostBreakdownItem[] = [
      { itemId: "pkb-tertunggak", code: "PKB-T", name: "PKB Tertunggak", amount: 51000, category: "Pajak", source: "Kendaraan", isRequired: true },
      { itemId: "pajak-baru", code: "PKB-B", name: "Pajak Baru", amount: 51000, category: "Pajak", source: "Kendaraan", isRequired: true },
      { itemId: "denda-pkb-tertunggak", code: "DPKB-T", name: "Denda PKB Tertunggak", amount: 25000, category: "Pajak", source: "Kendaraan", isRequired: false },
      { itemId: "denda-pkb-pajak-baru", code: "DPKB-B", name: "Denda PKB Pajak Baru", amount: 17000, category: "Pajak", source: "Kendaraan", isRequired: false },
      { itemId: "opsen-pkb", code: "OPKB", name: "OPSEN PKB", amount: 50000, category: "Pajak", source: "Kendaraan", isRequired: true },
      { itemId: "swdkllj-tertunggak", code: "SWD-T", name: "SWDKLLJ Tertunggak", amount: 35000, category: "Pajak", source: "Kendaraan", isRequired: true },
      { itemId: "swdkllj-pajak-baru", code: "SWD-B", name: "SWDKLLJ Pajak Baru", amount: 35000, category: "Pajak", source: "Kendaraan", isRequired: true },
      { itemId: "cetak-skp", code: "ADM-04", name: "Proses dan ACC ID", amount: 100000, category: "Samsat", source: "Kendaraan", isRequired: true },
      { itemId: "mutasi-cabut-berkas", code: "MK-01", name: "Cabut Berkas", amount: 300000, category: "Mutasi Keluar", source: "HargaDasarSamsat", isRequired: true },
      { itemId: "jasa", code: "FEE-01", name: "Biaya Jasa", amount: 250000, category: "Jasa", source: "BiayaLayanan", isRequired: true },
      { itemId: "fee-biaya-lainnya", code: "BIAYA-LAIN", name: "Biaya Lainnya (Materai)", amount: 25000, category: "Operasional", source: "Operasional", isRequired: false },
    ];
    // Total: 51k + 51k + 25k + 17k + 50k + 35k + 35k + 100k + 300k + 250k + 25k = 939.000
    const samsatInitial = 939000 - 250000 - 25000; // 664.000

    const svcRow = db
      .prepare("SELECT id, nama_layanan FROM services WHERE nama_layanan LIKE '%Mutasi%' LIMIT 1")
      .get() as { id: string; nama_layanan: string } | undefined;
    const svcId = svcRow?.id || "svc-mutasi-antar-samsat";
    const svcName = svcRow?.nama_layanan || "Mutasi Antar Samsat";

    const createRes = await fetch(`${baseUrl}/api/orders`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${authToken}`,
      },
      body: JSON.stringify({
        customer: "PT Uji Stage5 D",
        namaPemilik: "PT Uji Stage5 D",
        nomorHP: "081988887777",
        layanan: svcName,
        serviceId: svcId,
        metodeLayanan: "Datang Langsung",
        jenisKendaraan: "Motor",
        tahunKendaraan: "2021",
        nopol: "B 9999 STP",
        wilayahSamsatAsal: "Jakarta Timur",
        samsatAsalId: "samsat-jakarta-timur",
        wilayahSamsatTujuan: "Bekasi",
        samsatTujuanId: "samsat-bekasi",
        pkbBerlakuSd: "2025-09-15",
        nominalPkbTerakhir: 51000,
        nominalSwdkllj: 70000,
        biayaJasa: 250000,
        biayaSamsat: samsatInitial,
        biayaAntarJemput: 0,
        biayaLainnya: 25000,
        pkb: 144000,
        swdkllj: 70000,
        dendaSwdkllj: 0,
        totalEstimasi: 939000,
        costBreakdown: initialBreakdown,
        costSnapshot: {
          serviceId: "svc-mutasi-as",
          serviceName: "Mutasi Antar Samsat",
          biayaJasa: 250000,
          biayaSamsat: samsatInitial,
          biayaAntarJemput: 0,
          biayaLainnya: 25000,
          pkb: 144000,
          opsenPkb: 50000,
          swdkllj: 70000,
          totalEstimasi: 939000,
          breakdown: initialBreakdown,
          createdAt: "2026-11-28T13:00:00.000Z",
        },
        payment: {
          tipePembayaran: "Bayar di Akhir",
          metodePembayaran: "",
          totalBiaya: 939000,
          dibayar: 0,
          kurang: 939000,
          statusPembayaran: "Belum Lunas",
        },
      }),
    });
    if (createRes.status !== 201) {
      throw new Error(`POST /api/orders failed (${createRes.status}): ${await createRes.text()}`);
    }
    assert.strictEqual(createRes.status, 201);
    const createdOrder = ((await createRes.json()) as any).data;

    // 1. Hydrate Stage 5
    const mutasiMaps: StageMutasiBaseMaps = {
      keluarItems: [
        {
          key: "mutasiKeluarCabutBerkas",
          pricingId: "mutasi-cabut-berkas",
          name: "Cabut Berkas",
          basePrice: 300000,
        },
      ],
      masukItems: [],
      mutasiPricingIdSet: new Set(["mutasi-cabut-berkas"]),
    };
    const hydrated = hydrateStage56CostFields(createdOrder, mutasiMaps);
    // Simulate Admin edits on canonical engine items:
    // - pkb-tertunggak: 51k -> 55k (+4k)
    // - pajak-baru: 51k -> 61k (+10k)
    // - opsen-pkb: 50k -> 60k (+10k)
    // - cetak-skp: 100k -> 125k (+25k)
    // - swdkllj-pajak-baru: 35k -> 45k (+10k)
    // - mutasiKeluarCabutBerkas: 300k -> 350k (+50k)
    // - finalBiayaLainnya: 25k -> 40k (+15k)
    const editedBreakdown = hydrated.editableBreakdown.map((it) => {
      if (it.itemId === "pkb-tertunggak") return { ...it, actualCost: 55000 };
      if (it.itemId === "pajak-baru") return { ...it, actualCost: 61000 };
      if (it.itemId === "opsen-pkb") return { ...it, actualCost: 60000 };
      if (it.itemId === "cetak-skp") return { ...it, actualCost: 125000 };
      if (it.itemId === "swdkllj-pajak-baru") return { ...it, actualCost: 45000 };
      return it;
    });

    const scalarTaxes = resolveStage5ScalarTaxLookup(editedBreakdown);
    assert.strictEqual(scalarTaxes.finalPkb, 55000 + 61000 + 25000 + 17000); // 158.000
    assert.strictEqual(scalarTaxes.finalSwdkllj, 35000 + 45000); // 80.000

    const coreReconciliations = buildStage5BreakdownReconciliations({
      selectedOrder: createdOrder,
      editableBreakdown: editedBreakdown,
    });
    const recKeys = coreReconciliations.map((r) => r.itemKey).sort();
    assert.deepStrictEqual(recKeys, [
      "cetak-skp",
      "opsen-pkb",
      "pajak-baru",
      "pkb-tertunggak",
      "swdkllj-pajak-baru",
    ]);

    const mergedBreakdown = mergeStage5CostBreakdown({
      selectedOrder: createdOrder,
      editableBreakdown: editedBreakdown,
      mutasiMaps,
      finalCostData: {
        mutasiKeluarCabutBerkas: "350000",
        finalBiayaLainnya: "40000",
      },
    })!;
    // Must NOT lose Mutasi or Biaya Lainnya from costBreakdown!
    assert.strictEqual(mergedBreakdown.find((i) => i.itemId === "mutasi-cabut-berkas")?.actualCost, 350000);
    assert.strictEqual(mergedBreakdown.find((i) => i.itemId === "fee-biaya-lainnya")?.actualCost, 40000);
    assert.strictEqual(mergedBreakdown.find((i) => i.itemId === "pajak-baru")?.actualCost, 61000);

    // 939k + 4k + 10k + 10k + 25k + 10k + 50k + 15k = 1.063.000
    const nextTotal = 1063000;
    const nextSamsat = nextTotal - 250000 - 40000; // 773.000

    orderService.verifyOrderCost(
      createdOrder.orderNo,
      {
        finalPkb: scalarTaxes.finalPkb,
        finalSwdkllj: scalarTaxes.finalSwdkllj,
        finalBiayaJasa: 250000,
        finalBiayaAntarJemput: 0,
        finalBiayaLainnya: 40000,
        finalMutasiKeluar: 350000,
        finalBiayaSamsat: nextSamsat,
        finalTotalBiaya: nextTotal,
        costBreakdown: mergedBreakdown,
        mutasiKeluarCabutBerkas: 350000,
        itemReconciliations: [
          ...coreReconciliations,
          {
            itemKey: "mutasikeluarcabutberkas",
            itemName: "Cabut Berkas",
            itemCategory: "Mutasi Keluar",
            samsatBasePrice: 300000,
            serviceFeePrice: 300000,
            previousPrice: 300000,
            proposedPrice: 350000,
          },
        ],
      } as any,
      { userId: "usr-1", role: "administrator", nama: "Mahesa Alghifari" }
    );

    const storedAfter1 = dbOrderRepository.getByOrderNo(createdOrder.orderNo)! as any;
    assert.strictEqual(storedAfter1.finalPkb, 158000);
    assert.strictEqual(storedAfter1.finalSwdkllj, 80000);
    assert.ok(storedAfter1.costBreakdown.some((i: any) => i.itemId === "mutasi-cabut-berkas"));
    assert.ok(storedAfter1.costBreakdown.some((i: any) => i.itemId === "fee-biaya-lainnya"));
    // Initial costSnapshot.breakdown remains untouched at original amounts!
    assert.strictEqual(
      storedAfter1.costSnapshot.breakdown.find((i: any) => i.itemId === "pajak-baru")?.amount,
      51000
    );

    const revsAfter1 = dbOrderCostRevisionRepository.getByOrderNo(createdOrder.orderNo);
    const revKeysAfter1 = revsAfter1.map((r) => r.itemKey);
    assert.ok(revKeysAfter1.includes("pkb-tertunggak"));
    assert.ok(revKeysAfter1.includes("pajak-baru"));
    assert.ok(revKeysAfter1.includes("opsen-pkb"));
    assert.ok(revKeysAfter1.includes("cetak-skp"));
    assert.ok(revKeysAfter1.includes("swdkllj-pajak-baru"));
    assert.ok(revKeysAfter1.includes("biaya-lainnya"));
    assert.ok(!revKeysAfter1.includes("pkb-pokok"), "Must not emit duplicate aggregate pkb-pokok when granular items are tracked");
    assert.ok(!revKeysAfter1.includes("swdkllj"), "Must not emit duplicate aggregate swdkllj when granular items are tracked");

    // 2. Saving AGAIN with exact SAME unchanged nominals must NOT create new revisions!
    const reHydrated = hydrateStage56CostFields(storedAfter1, mutasiMaps);
    const coreReconciliationsUnchanged = buildStage5BreakdownReconciliations({
      selectedOrder: storedAfter1,
      editableBreakdown: reHydrated.editableBreakdown,
    });
    assert.strictEqual(coreReconciliationsUnchanged.length, 0);

    orderService.verifyOrderCost(
      createdOrder.orderNo,
      {
        finalPkb: 158000,
        finalSwdkllj: 80000,
        finalBiayaJasa: 250000,
        finalBiayaAntarJemput: 0,
        finalBiayaLainnya: 40000,
        finalMutasiKeluar: 350000,
        finalBiayaSamsat: nextSamsat,
        finalTotalBiaya: nextTotal,
        costBreakdown: reHydrated.editableBreakdown.length > 0 ? mergeStage5CostBreakdown({
          selectedOrder: storedAfter1,
          editableBreakdown: reHydrated.editableBreakdown,
          mutasiMaps,
          finalCostData: { mutasiKeluarCabutBerkas: "350000", finalBiayaLainnya: "40000" },
        }) : storedAfter1.costBreakdown,
        itemReconciliations: coreReconciliationsUnchanged,
      } as any,
      { userId: "usr-1", role: "administrator", nama: "Mahesa Alghifari" }
    );

    const revsAfter2 = dbOrderCostRevisionRepository.getByOrderNo(createdOrder.orderNo);
    assert.strictEqual(revsAfter2.length, revsAfter1.length, "Unchanged values must NOT insert new revisions");

    // 3. Regression check for legacy order without granular engine IDs (`pajak-pkb`, `pajak-opsen-pkb`)
    const legacyEditable: OrderCostBreakdownItem[] = [
      { itemId: "pajak-pkb", code: "PAJAK-PKB", name: "PKB", amount: 2400000, actualCost: 2450000, category: "Pajak", source: "Kendaraan", isRequired: true },
      { itemId: "pajak-opsen-pkb", code: "PAJAK-SWD", name: "SWDKLLJ", amount: 143000, actualCost: 150000, category: "Pajak", source: "Kendaraan", isRequired: true },
    ];
    const legacyScalars = resolveStage5ScalarTaxLookup(legacyEditable);
    assert.strictEqual(legacyScalars.finalPkb, 2450000);
    assert.strictEqual(legacyScalars.finalSwdkllj, 150000);
  });

  await t.test("Group E (FASE 1-FIX): Stage 5 hydration prioritizes Admin/SPV actuals over Messenger overrides and syncs Biaya Lainnya (master + ad-hoc) without double-counting", () => {
    const empRow = db.prepare("SELECT id FROM employees LIMIT 1").get() as { id: string } | undefined;
    const msgEmpId = empRow?.id || "EMP-MSG-E1";
    const adminActor: any = { userId: "usr-admin-f1fix", employeeId: msgEmpId, nama: "Admin FASE1-FIX", role: "admin" };
    const msgActor: any = { userId: "usr-msg-f1fix", employeeId: msgEmpId, nama: "Kurir FASE1-FIX", role: "messenger" };
    const spvActor: any = { userId: "usr-spv-f1fix", employeeId: msgEmpId, nama: "SVP FASE1-FIX", role: "administrator" };

    const initBreakdown: OrderCostBreakdownItem[] = [
      { itemId: "pkb-tertunggak", code: "PKB-T", name: "PKB Tertunggak", amount: 51000, category: "Pajak", source: "Kendaraan", isRequired: true },
      { itemId: "opsen-pkb", code: "OPKB", name: "OPSEN PKB", amount: 50000, category: "Pajak", source: "Kendaraan", isRequired: true },
      { itemId: "cetak-skp", code: "ADM-04", name: "Proses dan ACC ID", amount: 100000, category: "Samsat", source: "Kendaraan", isRequired: true },
      { itemId: "mutasi-cabut-berkas", code: "MK-01", name: "Cabut Berkas", amount: 300000, category: "Mutasi Keluar", source: "HargaDasarSamsat", isRequired: true },
      { itemId: "bl-materai", code: "BIAYA-LAIN", name: "Materai Master", amount: 10000, category: "Operasional", source: "BiayaLayanan", isRequired: false },
      { itemId: "biaya-lainnya-order", code: "BIAYA-LAIN", name: "Biaya Lainnya (Parkir)", amount: 15000, category: "Operasional", source: "Operasional", isRequired: false },
      { itemId: "fee-jasa", code: "FEE-JASA", name: "Biaya Jasa", amount: 250000, category: "Jasa", source: "BiayaLayanan", isRequired: true },
    ];

    const created = orderService.createOrder({
      customer: "FASE 1-FIX Stage5 Customer",
      namaPemilik: "FASE 1-FIX Stage5 Customer",
      nomorHP: "081255556666",
      layanan: "Perpanjangan 1 Tahun",
      serviceId: "svc-perp-1th",
      metodeLayanan: "Datang Langsung",
      jenisKendaraan: "Motor",
      tahunKendaraan: "2022",
      nopol: "B 7123 FIX",
      wilayahSamsatAsal: "Jakarta Timur",
      samsatAsalId: "samsat-jakarta-timur",
      pkbBerlakuSd: "2026-06-01",
      biayaJasa: 250000,
      biayaSamsat: 501000,
      biayaAntarJemput: 0,
      biayaLainnya: 25000,
      totalEstimasi: 776000,
      costBreakdown: initBreakdown as any,
      costSnapshot: {
        biayaJasa: 250000,
        biayaSamsat: 501000,
        biayaAntarJemput: 0,
        biayaLainnya: 25000,
        totalEstimasi: 776000,
        breakdown: initBreakdown,
      } as any,
    }, adminActor);

    const mutasiMaps = {
      keluarItems: [{ key: "mutasiKeluarCabutBerkas", pricingId: "mutasi-cabut-berkas", name: "Cabut Berkas", basePrice: 300000 }],
      masukItems: [],
      mutasiPricingIdSet: new Set(["mutasi-cabut-berkas"]),
    };

    // 1. Move to Stage 4 and Messenger reports cetak-skp = 125000 and opsen-pkb = 55000
    dbOrderRepository.updateOrder(created.orderNo, {
      currentStageName: "Proses Samsat",
      currentStep: 4,
      samsatStatus: "Sedang Proses Samsat",
      samsatMessengerId: msgActor.employeeId,
    } as any);
    orderService.updateOrder(created.orderNo, {
      messengerComponentProgress: {
        "cetak-skp": { componentId: "cetak-skp", code: "ADM-04", name: "Proses dan ACC ID", category: "Komponen Samsat", masterPrice: 100000, actualOrderPrice: 125000, status: "COMPLETED" },
        "opsen-pkb": { componentId: "opsen-pkb", code: "OPKB", name: "OPSEN PKB", category: "Komponen Samsat", masterPrice: 50000, actualOrderPrice: 55000, status: "COMPLETED" },
      },
    } as any, msgActor);
    dbOrderRepository.updateOrder(created.orderNo, { currentStageName: "Verifikasi Biaya", currentStep: 5 } as any);

    // Pre-Stage-5 hydration: Messenger fallback applies (cetak-skp=125k, opsen-pkb=55k, Biaya Lainnya NOT double-counted)
    const preStage5Ord = dbOrderRepository.getByOrderNo(created.orderNo)!;
    const preHyd = hydrateStage56CostFields(preStage5Ord, mutasiMaps);
    assert.strictEqual(preHyd.editableBreakdown.find((i) => i.itemId === "cetak-skp")?.actualCost, 125000);
    assert.strictEqual(preHyd.editableBreakdown.find((i) => i.itemId === "opsen-pkb")?.actualCost, 55000);
    assert.ok(!preHyd.editableBreakdown.some((i) => i.itemId === "bl-materai" || i.itemId === "biaya-lainnya-order"));
    assert.strictEqual(preHyd.biayaLainnyaTotal, 25000);

    // 2. Admin saves Stage 5: cetak-skp -> 140000, opsen-pkb -> 60000, biayaLainnya 25000 -> 75000 (master 10k + ad-hoc 65k)
    const runVerify = (editFn: (bd: OrderCostBreakdownItem[], fc: Record<string, string>) => void) => {
      const latest = dbOrderRepository.getByOrderNo(created.orderNo)!;
      const hyd = hydrateStage56CostFields(latest, mutasiMaps);
      editFn(hyd.editableBreakdown, hyd.populated);
      const scalar = resolveStage5ScalarTaxLookup(hyd.editableBreakdown);
      const recs = buildStage5BreakdownReconciliations({ selectedOrder: latest, editableBreakdown: hyd.editableBreakdown });
      const mergedBd = mergeStage5CostBreakdown({ selectedOrder: latest, editableBreakdown: hyd.editableBreakdown, mutasiMaps, finalCostData: hyd.populated });
      const coreSum = hyd.editableBreakdown.reduce((s, it) => s + Number(it.actualCost ?? it.amount ?? 0), 0);
      const jasa = hyd.editableBreakdown.filter((i) => i.category === "Jasa").reduce((s, i) => s + Number(i.actualCost ?? i.amount ?? 0), 0);
      const mkVal = parseFloat(hyd.populated.mutasiKeluarCabutBerkas || "0") || 0;
      const lainnya = parseFloat(hyd.populated.finalBiayaLainnya || "0") || 0;
      const samsat = (coreSum - jasa) + mkVal;
      const total = coreSum + mkVal + lainnya;
      return orderService.verifyOrderCost(created.orderNo, {
        ...hyd.populated,
        mutasiKeluarCabutBerkas: mkVal,
        finalMutasiKeluar: mkVal,
        finalBiayaJasa: jasa,
        finalBiayaAntarJemput: 0,
        finalBiayaLainnya: lainnya,
        finalBiayaSamsat: samsat,
        finalTotalBiaya: total,
        ...scalar,
        costBreakdown: mergedBd,
        itemReconciliations: recs,
      }, adminActor);
    };

    const afterAdmin1 = runVerify((bd, fc) => {
      bd.find((i) => i.itemId === "cetak-skp")!.actualCost = 140000;
      bd.find((i) => i.itemId === "opsen-pkb")!.actualCost = 60000;
      fc.finalBiayaLainnya = "75000";
    });
    assert.strictEqual((afterAdmin1.costBreakdown || []).find((i: any) => i.itemId === "bl-materai")?.actualCost, 10000);
    assert.strictEqual((afterAdmin1.costBreakdown || []).find((i: any) => i.itemId === "biaya-lainnya-order")?.actualCost, 65000);
    assert.strictEqual((afterAdmin1.costSnapshot as any).breakdown.find((i: any) => i.itemId === "cetak-skp")?.amount, 100000);

    // Re-open Stage 5: Admin values 140k & 60k MUST win over Messenger 125k & 55k
    const rereadAfter1 = dbOrderRepository.getByOrderNo(created.orderNo)!;
    const rehyd1 = hydrateStage56CostFields(rereadAfter1, mutasiMaps);
    assert.strictEqual(rehyd1.editableBreakdown.find((i) => i.itemId === "cetak-skp")?.actualCost, 140000);
    assert.strictEqual(rehyd1.editableBreakdown.find((i) => i.itemId === "opsen-pkb")?.actualCost, 60000);
    assert.strictEqual(rehyd1.biayaLainnyaTotal, 75000);

    // 3. Re-save with NO edits -> ZERO new revisions!
    const revCountAfterAdmin1 = dbOrderCostRevisionRepository.getByOrderNo(created.orderNo).length;
    runVerify(() => {});
    assert.strictEqual(
      dbOrderCostRevisionRepository.getByOrderNo(created.orderNo).length,
      revCountAfterAdmin1,
      "Re-opening & re-saving Stage 5 without changes must create 0 spurious revisions"
    );

    // 4. Actual change: cetak-skp 140k -> 150k, biayaLainnya 75k -> 25k -> save 25k again (idempotent)
    runVerify((bd, fc) => {
      bd.find((i) => i.itemId === "cetak-skp")!.actualCost = 150000;
      fc.finalBiayaLainnya = "25000";
    });
    const revCountAfter150 = dbOrderCostRevisionRepository.getByOrderNo(created.orderNo).length;
    assert.ok(revCountAfter150 > revCountAfterAdmin1, "Actual change 140k -> 150k and 75k -> 25k must record revisions");
    const afterBiaya25 = dbOrderRepository.getByOrderNo(created.orderNo)!;
    assert.strictEqual((afterBiaya25.costBreakdown || []).find((i: any) => i.itemId === "biaya-lainnya-order")?.actualCost, 15000);
    assert.strictEqual(dbFinanceRepository.getInvoiceByOrderNo(created.orderNo)!.totalTagihan, afterBiaya25.finalCost);

    runVerify(() => {});
    assert.strictEqual(
      dbOrderCostRevisionRepository.getByOrderNo(created.orderNo).length,
      revCountAfter150,
      "Re-saving Biaya Lainnya Rp25.000 unchanged creates 0 new revisions"
    );

    // 5. SPV approves Stage 6 -> re-open stays Rp150.000, NEVER reverts to Messenger Rp125.000
    dbOrderCostRevisionRepository.approvePendingRevisions({
      orderNo: created.orderNo,
      approvedBy: spvActor.nama,
      approvedByEmployeeId: spvActor.employeeId,
      approvedAt: new Date().toISOString(),
    });
    dbOrderRepository.updateOrder(created.orderNo, {
      approvedBySpv: true,
      documentApproval: { stage5Verified: true, stage6Approved: true, stage6ApprovedBy: spvActor.nama },
    } as any);
    const rereadAfterSpv = dbOrderRepository.getByOrderNo(created.orderNo)!;
    const rehydAfterSpv = hydrateStage56CostFields(rereadAfterSpv, mutasiMaps);
    assert.strictEqual(rehydAfterSpv.editableBreakdown.find((i) => i.itemId === "cetak-skp")?.actualCost, 150000);
    assert.strictEqual(rehydAfterSpv.editableBreakdown.find((i) => i.itemId === "opsen-pkb")?.actualCost, 60000);
    const skpRevs = findRevisionsForCostItem(
      dbOrderCostRevisionRepository.getByOrderNo(created.orderNo),
      ["cetak-skp", "adm-04"],
      "Proses dan ACC ID"
    );
    assert.deepStrictEqual(
      skpRevs.map((r) => [r.sourceLayer, r.proposedPrice, r.approvalStatus]),
      [
        ["MESSENGER", 125000, "DISETUJUI"],
        ["ADMIN", 140000, "DISETUJUI"],
        ["ADMIN", 150000, "DISETUJUI"],
      ]
    );
  });

  await t.test("Group F (FASE 1-FIX): InvoiceA5Dialog distinguishes explicit zero from synthetic fallback zero across modern & legacy shapes", () => {
    // 1. Legacy synthetic zero ("Biaya Pokok Samsat": 0 from fallback, with PKB 607k + SWDKLLJ 143k, no explicit zero declaration)
    const legacySyntheticZero = resolveInvoiceA5LineItems(
      {
        "Biaya Jasa": 250000,
        "Biaya Pokok Samsat": 0,
        pkb: 607000,
        swdkllj: 143000,
      },
      1000000
    );
    assert.strictEqual(legacySyntheticZero.hasExplicitBiayaSamsat, false);
    assert.strictEqual(legacySyntheticZero.showSwdklljRow, true);
    assert.strictEqual(legacySyntheticZero.pkb, 607000);
    assert.strictEqual(legacySyntheticZero.swdkllj, 143000);

    // 2. Explicit synthetic flag (no pkb, total 1M, jasa 250k) -> still resolves PKB 750k instead of Rp0
    const legacyFlagSynthetic = resolveInvoiceA5LineItems(
      {
        biayaJasa: 250000,
        "Biaya Pokok Samsat": 0,
        isSyntheticBiayaSamsatFallback: true,
        swdkllj: 0,
      },
      1000000
    );
    assert.strictEqual(legacyFlagSynthetic.hasExplicitBiayaSamsat, false);
    assert.strictEqual(legacyFlagSynthetic.showSwdklljRow, true);
    assert.strictEqual(legacyFlagSynthetic.pkb, 750000);

    // 3. True explicit zero from source (costClassification = EXPLICIT_ZERO or zero PKB/SWDKLLJ) -> keeps Rp0 and hides SWDKLLJ row
    const declaredExplicitZero = resolveInvoiceA5LineItems(
      {
        biayaJasa: 250000,
        biayaSamsat: 0,
        isExplicitZero: true,
        swdkllj: 0,
      },
      250000
    );
    assert.strictEqual(declaredExplicitZero.hasExplicitBiayaSamsat, true);
    assert.strictEqual(declaredExplicitZero.showSwdklljRow, false);
    assert.strictEqual(declaredExplicitZero.pkb, 0);

    const cleanZeroNoSplit = resolveInvoiceA5LineItems(
      {
        biayaJasa: 250000,
        biaya_samsat: 0,
      },
      250000
    );
    assert.strictEqual(cleanZeroNoSplit.hasExplicitBiayaSamsat, true);
    assert.strictEqual(cleanZeroNoSplit.showSwdklljRow, false);
    assert.strictEqual(cleanZeroNoSplit.pkb, 0);
  });
});
