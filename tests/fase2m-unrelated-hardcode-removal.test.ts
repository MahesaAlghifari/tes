import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { db } from "../server/src/database/db";
import { initializeSchema } from "../server/src/database/schema";
import { dbOrderRepository } from "../server/src/repositories/dbOrderRepository";
import { dbSystemSettingsRepository } from "../server/src/repositories/dbSystemSettingsRepository";
import { orderStore } from "../src/app/data/orderStore";
import { MASTER_PRICING_CATALOG } from "../src/domain/pricing/masterCatalog";

test("PHASE 2M UNRELATED HARDCODE REMOVAL & CLEANUP VERIFICATION (Isolated DB)", async (t) => {
  initializeSchema(db);

  await t.test("1. orderStore.addOrder no longer injects dummy '081200000000' when nomorHP is omitted", () => {
    const order = orderStore.addOrder({
      customer: "Pelanggan Tanpa HP 2M",
      nopol: "B 2026 NOH",
      layanan: "Perpanjangan 1 Tahun",
      nomorHP: "",
      totalEstimasi: 500_000,
    });
    assert.strictEqual(order.nomorHP, "", "Empty nomorHP must stay empty instead of fabricating dummy phone");
  });

  await t.test("2. dbOrderRepository.saveOrder syncs SQL samsat_asal column with SSOT default_samsat_wilayah", () => {
    const prevSetting = dbSystemSettingsRepository.getSettingByKey("default_samsat_wilayah");
    dbSystemSettingsRepository.upsertSetting(
      "default_samsat_wilayah",
      { value: "Depok SSOT 2M", approvalStatus: "APPROVED" },
      "test-2m"
    );

    const orderNo = `ORD-2M-SSOT-${Date.now()}`;
    dbOrderRepository.saveOrder({
      orderNo,
      customer: "Tester Samsat SQL Parity",
      nomorHP: "081399990001",
      layanan: "Perpanjangan 1 Tahun",
      nopol: "B 2026 SQL",
      currentStep: 1,
      currentStageName: "Verifikasi",
      createdAt: "2026-12-01",
      biayaJasa: 250_000,
      biayaAntarJemput: 0,
      totalEstimasi: 250_000,
      payment: {
        tipePembayaran: "Bayar di Awal",
        metodePembayaran: "Transfer Bank",
        statusPembayaran: "Belum Bayar",
        totalBiaya: 250_000,
        dibayar: 0,
        kurang: 250_000,
      },
    } as any);

    const row = db
      .prepare("SELECT samsat_asal, data_json FROM orders WHERE order_no = ?")
      .get(orderNo) as { samsat_asal: string | null; data_json: string };
    assert.strictEqual(
      row.samsat_asal,
      "Depok SSOT 2M",
      "SQL column samsat_asal must persist SSOT default matching data_json"
    );
    const parsed = JSON.parse(row.data_json);
    assert.strictEqual(parsed.wilayahSamsatAsal, "Depok SSOT 2M");

    if (prevSetting) {
      dbSystemSettingsRepository.upsertSetting(
        "default_samsat_wilayah",
        { value: prevSetting.value, approvalStatus: prevSetting.approvalStatus },
        "test-2m-reset"
      );
    }
  });

  await t.test("3. Phase 2M UI SSOT source contracts & 7 Core Area / security / legacy SQL invariants", () => {
    const root = process.cwd();
    const financeAddSrc = fs.readFileSync(path.join(root, "src/app/components/FinanceAddPage.tsx"), "utf8");
    assert.strictEqual(
      financeAddSrc.includes('"Jakarta Timur"'),
      false,
      "FinanceAddPage must not retain redundant 'Jakarta Timur' literal fallback"
    );

    const masterDataSrc = fs.readFileSync(path.join(root, "src/app/components/MasterDataContent.tsx"), "utf8");
    assert.strictEqual(
      masterDataSrc.includes('"Tangerang Selatan"'),
      false,
      "MasterDataContent must derive employee wilayah options dynamically from SSOT instead of hardcoded array"
    );
    assert.ok(masterDataSrc.includes("usePricingStore"), "MasterDataContent uses dynamic pricingStore Samsat list");

    for (const dlgName of ["DetailOrderPrintDialog.tsx", "OrderHistoryDocumentDialog.tsx"]) {
      const src = fs.readFileSync(path.join(root, "src/app/components", dlgName), "utf8");
      assert.ok(src.includes("usePaymentMethods"), `${dlgName} must bind usePaymentMethods()`);
      assert.ok(
        src.includes("resolveInvoiceBillingProfile(paymentMethods)"),
        `${dlgName} must pass paymentMethods into resolveInvoiceBillingProfile()`
      );
      assert.ok(
        src.includes("PENDING APPROVAL SSOT"),
        `${dlgName} must surface PENDING APPROVAL SSOT warning when unapproved`
      );
    }

    const mkItems = MASTER_PRICING_CATALOG.filter((i) => i.category === "Mutasi Keluar");
    const mmItems = MASTER_PRICING_CATALOG.filter((i) => i.category === "Mutasi Masuk");
    assert.strictEqual(mkItems.length, 18, "Canonical Mutasi Keluar remains exact 18 business items");
    assert.strictEqual(mmItems.length, 11, "Canonical Mutasi Masuk remains exact 11 business items");

    const legacyTables = db
      .prepare(
        "SELECT name FROM sqlite_master WHERE type='table' AND name IN ('biaya_layanan', 'harga_dasar_samsat', 'aturan_estimasi')"
      )
      .all() as Array<{ name: string }>;
    assert.strictEqual(legacyTables.length, 0, "Legacy SQL tables retired in Phase 2P without re-creation on schema init");
  });
});
