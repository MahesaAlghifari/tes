import "./setup-test-portal-shim";
import test from "node:test";
import assert from "node:assert/strict";
import crypto from "node:crypto";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { DatabaseSync } from "node:sqlite";
import { db } from "../server/src/database/db";
import { initializeSchema } from "../server/src/database/schema";
import { seedMasterData } from "../server/src/database/seed";
import {
  CANONICAL_PM_CASH_TUNAI_MIGRATION_ID,
  planCanonicalPmCashTunaiMigration,
  runCanonicalPmCashTunaiMigration,
} from "../server/src/database/migrations/2026-12-02-003-canonical-pm-cash-tunai";
import { dbPaymentMethodRepository } from "../server/src/repositories/dbPaymentMethodRepository";
import { dbOrderRepository } from "../server/src/repositories/dbOrderRepository";
import { dbFinanceRepository } from "../server/src/repositories/dbFinanceRepository";
import { dbSystemSettingsRepository } from "../server/src/repositories/dbSystemSettingsRepository";
import { paymentMethodService } from "../server/src/services/paymentMethodService";
import { financeService, validatePaymentMethodSnapshot } from "../server/src/services/financeService";
import { orderService } from "../server/src/services/orderService";
import { updateSystemSetting } from "../server/src/controllers/systemSettingsController";
import { formatPaymentMethodDisplayLabel } from "../src/domain/finance/paymentMethodCanonical";

const svpActor: any = {
  userId: "usr-2s",
  nama: "SVP Canonical Audit 2S",
  role: "administrator",
  jabatan: "SVP",
  email: "svp2s@test.local",
};

function tableDigest(targetDb: DatabaseSync, tableName: string): string {
  const rows = targetDb.prepare(`SELECT * FROM ${tableName} ORDER BY 1 ASC`).all();
  return crypto.createHash("sha256").update(JSON.stringify(rows)).digest("hex");
}

test("PHASE 2S CANONICAL PAYMENT METHOD (pm-cash -> Tunai) & HISTORICAL SAFETY SUITE", async (t) => {
  initializeSchema(db);

  await t.test("1. Canonical migration on isolated OPDB copy normalizes pm-cash to 'Tunai', preserves historical data identically, & is 100% idempotent", () => {
    const beforeDigests = {
      orders: tableDigest(db, "orders"),
      finance_invoices: tableDigest(db, "finance_invoices"),
      invoice_payments: tableDigest(db, "invoice_payments"),
      kas_kantor: tableDigest(db, "kas_kantor"),
      kas_messenger: tableDigest(db, "kas_messenger"),
      cashback_history: tableDigest(db, "cashback_history"),
    };

    // Dry-run validates cleanly without modifying pm-cash
    const dryRes = runCanonicalPmCashTunaiMigration(db, { dryRun: true });
    assert.strictEqual(dryRes.dryRun, true);
    assert.strictEqual(dryRes.planBefore.safeToProceed, true);

    // Apply on isolated sandbox DB
    const applyRes = runCanonicalPmCashTunaiMigration(db, { dryRun: false });
    assert.strictEqual(applyRes.planBefore.safeToProceed, true);
    assert.strictEqual(applyRes.pmCashAfter?.id, "pm-cash");
    assert.strictEqual(applyRes.pmCashAfter?.nama_metode, "Tunai");
    assert.strictEqual(applyRes.pmCashAfter?.bank, "Tunai");
    assert.strictEqual(applyRes.pmCashAfter?.status, "Aktif");
    assert.strictEqual(applyRes.activeTunaiCountAfter, 1);
    assert.strictEqual(applyRes.foreignKeyViolationsAfter, 0);
    assert.strictEqual(applyRes.integrityCheckOk, true);

    // Migration recorded in schema_migrations
    const migRow = db.prepare("SELECT id FROM schema_migrations WHERE id = ?").get(CANONICAL_PM_CASH_TUNAI_MIGRATION_ID);
    assert.ok(migRow, "Migration must be recorded in schema_migrations");

    // Historical tables SHA-256 unchanged
    for (const [tbl, digestBefore] of Object.entries(beforeDigests)) {
      assert.strictEqual(tableDigest(db, tbl), digestBefore, `${tbl} must remain 100% identical across migration`);
    }

    // Re-running migration is safely idempotent
    const secondRes = runCanonicalPmCashTunaiMigration(db, { dryRun: false });
    assert.strictEqual(secondRes.alreadyApplied, true);
    assert.strictEqual(secondRes.updatedRows, 0);
    assert.strictEqual(secondRes.pmCashAfter?.nama_metode, "Tunai");
    assert.strictEqual(secondRes.integrityCheckOk, true);
  });

  await t.test("2. Seed parity, unique active Tunai enforcement, alias Cash compatibility, new canonical payment tipe='CASH', & primary bank guard", () => {
    // Only 1 active Tunai exists; creating duplicate 'Cash' or 'Tunai' throws 409 DUPLICATE_TUNAI
    assert.throws(
      () => paymentMethodService.create({ nama_metode: "Cash", status: "Aktif" }, svpActor),
      (err: any) => err?.code === "DUPLICATE_TUNAI" && err?.statusCode === 409
    );
    assert.throws(
      () => paymentMethodService.create({ nama_metode: "Tunai", status: "Aktif" }, svpActor),
      (err: any) => err?.code === "DUPLICATE_TUNAI" && err?.statusCode === 409
    );

    // Fresh DB seed inserts pm-cash directly as 'Tunai'
    const tmpSeedFile = path.join(os.tmpdir(), `sun89-seed-2s-${Date.now()}.sqlite`);
    try {
      const seedDb = new DatabaseSync(tmpSeedFile);
      initializeSchema(seedDb);
      seedMasterData(seedDb);
      const seededPmCash = seedDb.prepare("SELECT * FROM payment_methods WHERE id = 'pm-cash'").get() as any;
      assert.strictEqual(seededPmCash.nama_metode, "Tunai");
      assert.strictEqual(seededPmCash.bank, "Tunai");
      assert.strictEqual(seededPmCash.status, "Aktif");
      seedDb.close();
    } finally {
      try {
        fs.unlinkSync(tmpSeedFile);
      } catch {}
    }

    // Historical 'Cash' snapshot remains valid & formats to canonical 'Tunai'
    const legacyCashSnap = JSON.stringify({ id: "pm-cash", nama_metode: "Cash", tipe: "CASH", bank: "Tunai" });
    assert.strictEqual(validatePaymentMethodSnapshot(legacyCashSnap, "pm-cash", false), legacyCashSnap);
    assert.strictEqual(formatPaymentMethodDisplayLabel("Cash"), "Tunai");

    // New transaction via canonical 'Tunai' AND legacy alias 'Cash' stores canonical pm-cash 'Tunai' + tipe='CASH'
    const ord = orderService.createOrder(
      {
        customer: "Phase 2S Canonical Tunai Order",
        namaPemilik: "Owner 2S",
        nomorHP: "081277778888",
        layanan: "Perpanjangan 1 Tahun",
        nopol: `B ${String(Date.now()).slice(-4)} TUN`,
        biayaSamsat: 200000,
        biayaJasa: 100000,
        totalEstimasi: 300000,
        payment: {
          tipePembayaran: "Bayar di Awal",
          metodePembayaran: "Tunai",
          totalBiaya: 300000,
          nominalDibayarAwal: 150000,
        },
      } as any,
      svpActor,
      `IDEM-2S-TUN-${Date.now()}`
    );
    assert.strictEqual(ord.payment.metodePembayaran, "Tunai");
    const ordSnap = JSON.parse((ord.payment as any).paymentMethodSnapshot);
    assert.strictEqual(ordSnap.id, "pm-cash");
    assert.strictEqual(ordSnap.nama_metode, "Tunai");
    assert.strictEqual(ordSnap.tipe, "CASH");

    // Record subsequent payment via legacy alias 'Cash' and verify strict mode -> resolves canonical 'Tunai' & tipe='CASH'
    dbOrderRepository.updateOrder(ord.orderNo, {
      currentStep: 7,
      isVerified: true,
      approvedBySpv: true,
      documentApproval: { stage5Verified: true, stage6Approved: true } as any,
    });
    const inv = dbFinanceRepository.getInvoiceByOrderNo(ord.orderNo)!;
    const updInv = financeService.recordPayment(
      inv.id,
      150000,
      { metodePembayaran: "Cash", tanggal: "2026-12-02" },
      { fileName: "cash.jpg", fileUrl: "/uploads/cash.jpg" },
      svpActor,
      `IDEM-2S-CASH-ALIAS-${Date.now()}`
    );
    const pays = dbFinanceRepository.getPaymentsByOrderNo(ord.orderNo);
    const lastPay = pays[pays.length - 1];
    assert.strictEqual(lastPay.metode_pembayaran, "Tunai");
    assert.strictEqual(JSON.parse(lastPay.payment_method_snapshot!).tipe, "CASH");
    financeService.verifyPayment({
      orderNo: ord.orderNo,
      invoiceNo: updInv.invoice,
      paymentId: pays[0].payment_id,
      verifierName: svpActor.nama,
      user: svpActor,
      proofPayload: { fileName: "dp.jpg", fileUrl: "/uploads/dp.jpg" },
    });
    const verified = financeService.verifyPayment({
      orderNo: ord.orderNo,
      invoiceNo: updInv.invoice,
      paymentId: lastPay.payment_id,
      verifierName: svpActor.nama,
      user: svpActor,
      proofPayload: { fileName: "cash.jpg", fileUrl: "/uploads/cash.jpg" },
    });
    assert.strictEqual(verified.invoice.status, "PAID");

    // Tunai (pm-cash) cannot be approved as primary_invoice_payment_method_id, and approved bank cannot be deactivated/deleted
    const callUpdateSetting = (key: string, body: any) => {
      let capturedErr: any = null;
      let capturedJson: any = null;
      updateSystemSetting(
        { params: { key }, body, user: svpActor } as any,
        { json: (p: any) => { capturedJson = p; } } as any,
        (err?: any) => { capturedErr = err; }
      );
      return { capturedErr, capturedJson };
    };
    const tunaiPrimary = callUpdateSetting("primary_invoice_payment_method_id", {
      value: { configured: true, paymentMethodId: "pm-cash" },
      approvalStatus: "APPROVED",
    });
    assert.strictEqual(tunaiPrimary.capturedErr?.code, "INVALID_PRIMARY_PAYMENT_METHOD");

    const bankPm = dbPaymentMethodRepository.create({
      nama_metode: "Transfer Bank",
      bank: "BRI",
      nama_rekening: "PT Resmi Test 2S",
      nomor_rekening: "011122233344",
      status: "Aktif",
    });
    const okPrimary = callUpdateSetting("primary_invoice_payment_method_id", {
      value: { configured: true, paymentMethodId: bankPm.id },
      approvalStatus: "APPROVED",
    });
    assert.strictEqual(okPrimary.capturedErr, null);
    assert.throws(
      () => paymentMethodService.update(bankPm.id, { status: "Nonaktif" }, svpActor),
      (err: any) => err?.code === "PRIMARY_PAYMENT_METHOD_IN_USE" && err?.statusCode === 409
    );
    assert.throws(
      () => paymentMethodService.delete(bankPm.id, svpActor),
      (err: any) => err?.code === "PRIMARY_PAYMENT_METHOD_IN_USE" && err?.statusCode === 409
    );
    callUpdateSetting("primary_invoice_payment_method_id", {
      value: { configured: false, paymentMethodId: null },
      approvalStatus: "PENDING_APPROVAL",
    });
    assert.strictEqual(dbSystemSettingsRepository.getSettingByKey("primary_invoice_payment_method_id")?.approvalStatus, "PENDING_APPROVAL");
  });

  await t.test("3. Migration fails closed on precondition mismatches (missing pm-cash, duplicate active cash, wrong status/bank)", () => {
    const mkDisposable = (name: string) => {
      const p = path.join(os.tmpdir(), `sun89-2s-pre-${name}-${Date.now()}.sqlite`);
      const d = new DatabaseSync(p);
      initializeSchema(d);
      return {
        db: d,
        cleanup: () => {
          try {
            d.close();
          } catch {}
          try {
            fs.unlinkSync(p);
          } catch {}
        },
      };
    };

    // Case A: Conflicting active Cash/Tunai row blocks migration without deleting/merging
    const envConflict = mkDisposable("conflict");
    try {
      envConflict.db.prepare(
        "INSERT INTO payment_methods (id, nama_metode, bank, nama_rekening, nomor_rekening, status) VALUES ('pm-cash', 'Cash', 'Tunai', '', '', 'Aktif')"
      ).run();
      envConflict.db.prepare(
        "INSERT INTO payment_methods (id, nama_metode, bank, nama_rekening, nomor_rekening, status) VALUES ('pm-dup-cash', 'Cash', 'Tunai', '', '', 'Aktif')"
      ).run();
      const plan = planCanonicalPmCashTunaiMigration(envConflict.db);
      assert.strictEqual(plan.safeToProceed, false);
      assert.throws(() => runCanonicalPmCashTunaiMigration(envConflict.db, { dryRun: false }), /CANONICAL_PM_CASH_TUNAI_BLOCKED/);
      const row = envConflict.db.prepare("SELECT nama_metode FROM payment_methods WHERE id = 'pm-cash'").get() as any;
      assert.strictEqual(row.nama_metode, "Cash", "Failed migration must not mutate pm-cash");
    } finally {
      envConflict.cleanup();
    }

    // Case B: Missing pm-cash blocks migration
    const envMissing = mkDisposable("missing");
    try {
      assert.throws(() => runCanonicalPmCashTunaiMigration(envMissing.db, { dryRun: false }), /CANONICAL_PM_CASH_TUNAI_BLOCKED/);
    } finally {
      envMissing.cleanup();
    }

    // Case C: Non-Aktif or non-Tunai bank on pm-cash blocks migration
    const envBadState = mkDisposable("badstate");
    try {
      envBadState.db.prepare(
        "INSERT INTO payment_methods (id, nama_metode, bank, nama_rekening, nomor_rekening, status) VALUES ('pm-cash', 'Cash', 'Tunai', '', '', 'Nonaktif')"
      ).run();
      assert.throws(() => runCanonicalPmCashTunaiMigration(envBadState.db, { dryRun: false }), /CANONICAL_PM_CASH_TUNAI_BLOCKED/);
    } finally {
      envBadState.cleanup();
    }
  });
});
