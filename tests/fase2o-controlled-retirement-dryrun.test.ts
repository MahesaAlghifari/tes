import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { DatabaseSync } from "node:sqlite";
import { db } from "../server/src/database/db";
import { initializeSchema } from "../server/src/database/schema";
import { orderService } from "../server/src/services/orderService";
import { financeService } from "../server/src/services/financeService";
import { dbFinanceRepository } from "../server/src/repositories/dbFinanceRepository";
import {
  planLegacyTablesRetirement,
  runLegacyTablesRetirementMigration,
  rollbackLegacyTablesRetirementMigration,
  LEGACY_TABLES_TO_RETIRE,
} from "../server/src/database/migrations/2026-12-02-001-legacy-tables-retirement";
import {
  planDummyMutasiRetirement,
  runDummyMutasiRetirementMigration,
  rollbackDummyMutasiRetirementMigration,
} from "../server/src/database/migrations/2026-12-02-002-dummy-mutasi-retirement";

const adminActor: any = {
  userId: "usr-2o",
  nama: "SVP Tester 2O",
  role: "administrator",
  jabatan: "SVP",
  email: "svp2o@test.local",
};

test("PHASE 2O CONTROLLED RETIREMENT & LIFECYCLE CONTRACT VERIFICATION (Disposable DBs)", async (t) => {
  initializeSchema(db);

  await t.test("1. Legacy tables retirement plan, up, idempotency, and rollback parity on isolated DB", () => {
    // Seed temporary legacy tables fixture (schema.ts no longer creates them by default after Phase 2P)
    db.exec(`
      CREATE TABLE IF NOT EXISTS biaya_layanan (
        id TEXT PRIMARY KEY, service_id TEXT NOT NULL, nama_skema TEXT NOT NULL,
        biaya_jasa_reguler REAL NOT NULL DEFAULT 0, created_at TEXT NOT NULL DEFAULT (datetime('now'))
      );
      CREATE INDEX IF NOT EXISTS idx_biaya_layanan_svc ON biaya_layanan(service_id);
      CREATE TABLE IF NOT EXISTS harga_dasar_samsat (
        id TEXT PRIMARY KEY, nama_item TEXT NOT NULL, kategori TEXT NOT NULL,
        tipe_kendaraan TEXT NOT NULL, biaya_dasar REAL NOT NULL DEFAULT 0
      );
      CREATE INDEX IF NOT EXISTS idx_harga_dasar_kat ON harga_dasar_samsat(kategori);
      CREATE TABLE IF NOT EXISTS aturan_estimasi (
        id TEXT PRIMARY KEY, nama_formula TEXT NOT NULL, service_id TEXT NOT NULL, koefisien_denda REAL NOT NULL DEFAULT 0.48
      );
      CREATE INDEX IF NOT EXISTS idx_aturan_estimasi_svc ON aturan_estimasi(service_id);
      INSERT OR IGNORE INTO biaya_layanan (id, service_id, nama_skema, biaya_jasa_reguler) VALUES ('BL-FIX-1', 'svc-perp-1th', 'Test Skema', 150000);
      INSERT OR IGNORE INTO harga_dasar_samsat (id, nama_item, kategori, tipe_kendaraan, biaya_dasar) VALUES ('HDS-FIX-1', 'Test PNBP', 'PNBP_STNK', 'R4', 200000);
      INSERT OR IGNORE INTO aturan_estimasi (id, nama_formula, service_id, koefisien_denda) VALUES ('EST-FIX-1', 'Test Rule', 'svc-perp-1th', 0.48);
    `);

    const plan = planLegacyTablesRetirement(db);
    assert.strictEqual(plan.blockingIssues.length, 0);
    assert.strictEqual(plan.safeToProceed, true);
    assert.deepStrictEqual(
      [...plan.presentTables].sort(),
      [...LEGACY_TABLES_TO_RETIRE].sort(),
      "All 3 legacy tables must exist in baseline isolated schema before retirement"
    );

    const dryRes = runLegacyTablesRetirementMigration(db, { dryRun: true });
    assert.strictEqual(dryRes.dryRun, true);
    assert.strictEqual(dryRes.applied, false);
    assert.strictEqual(dryRes.droppedTables.length, 0);

    const upRes = runLegacyTablesRetirementMigration(db, { dryRun: false });
    assert.strictEqual(upRes.applied, true);
    assert.strictEqual(upRes.droppedTables.length, 3);
    assert.strictEqual(upRes.foreignKeyViolationsAfter, 0);
    assert.strictEqual(upRes.integrityCheckOk, true);

    const idemRes = runLegacyTablesRetirementMigration(db, { dryRun: false });
    assert.strictEqual(idemRes.applied, false);
    assert.strictEqual(idemRes.alreadyApplied, true);

    const rollbackRes = rollbackLegacyTablesRetirementMigration(db);
    assert.strictEqual(rollbackRes.rolledBack, true);
    assert.strictEqual(rollbackRes.restoredTables.length, 3);
    assert.strictEqual(rollbackRes.foreignKeyViolationsAfter, 0);
    assert.strictEqual(rollbackRes.integrityCheckOk, true);

    const planAfterRb = planLegacyTablesRetirement(db);
    assert.deepStrictEqual([...planAfterRb.presentTables].sort(), [...LEGACY_TABLES_TO_RETIRE].sort());
    assert.strictEqual(planAfterRb.alreadyAppliedInMigrations, false);
  });

  await t.test("2. Dummy Mutasi retirement blocks when referenced by orders/invoices", () => {
    db.prepare(
      `INSERT OR IGNORE INTO samsat_pricing (id, nama_item, kategori, tipe_kendaraan, biaya_dasar, is_active, data_json)
       VALUES ('mutasi-tes-ref', 'Tes Referenced', 'Mutasi Keluar', 'Mobil', 5000, 1, '{}')`
    ).run();

    orderService.createOrder(
      {
        customer: "Order Ref Dummy 2O",
        nomorHP: "081233334444",
        layanan: "Mutasi Keluar",
        nopol: "B 2026 REF",
        costBreakdown: [
          {
            name: "Tes Referenced",
            category: "Mutasi Keluar",
            pricingItemId: "mutasi-tes-ref",
            source: "HargaDasarSamsat",
            nominal: 5000,
          },
        ] as any,
        payment: {
          tipePembayaran: "Bayar di Akhir",
          metodePembayaran: "Transfer Bank",
          totalBiaya: 500_000,
          dibayar: 0,
        },
      },
      adminActor
    );

    assert.throws(
      () => runDummyMutasiRetirementMigration(db, { dryRun: false, targetIds: ["mutasi-tes-ref"] }),
      /DUMMY_MUTASI_RETIREMENT_BLOCKED.*MUTASI_TEST_REFERENCED_BY_ORDERS/
    );
  });

  await t.test("3. Disposable OPDB copy validates full Legacy (7/12/7) & Dummy Mutasi (3 parents + 1,028 children + 515 SPC) retirement & rollback", () => {
    const opdbSource = path.resolve(process.cwd(), "server/data/database.sqlite");
    if (!fs.existsSync(opdbSource)) {
      return;
    }

    const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "sun89_phase2o_opdb_copy_"));
    let copyDb: DatabaseSync | null = null;
    try {
      for (const fname of ["database.sqlite", "database.sqlite-wal", "database.sqlite-shm"]) {
        const src = path.resolve(process.cwd(), "server/data", fname);
        if (fs.existsSync(src)) {
          fs.copyFileSync(src, path.join(tmpDir, fname));
        }
      }

      copyDb = new DatabaseSync(path.join(tmpDir, "database.sqlite"));
      copyDb.exec("PRAGMA foreign_keys = ON;");

      const totalPricingBefore = (copyDb.prepare("SELECT COUNT(*) AS c FROM samsat_pricing").get() as any).c;
      const totalTariffsBefore = (copyDb.prepare("SELECT COUNT(*) AS c FROM samsat_operational_tariffs").get() as any).c;
      const totalOrdersBefore = (copyDb.prepare("SELECT COUNT(*) AS c FROM orders").get() as any).c;

      // 3A. Inspect OPDB copy state (pre-retirement 7/12/7 + 3/1028/515 OR post-Phase-2P retired clean 0/0)
      const legacyPlan = planLegacyTablesRetirement(copyDb);
      const dummyPlan = planDummyMutasiRetirement(copyDb);
      assert.strictEqual(legacyPlan.safeToProceed, true);
      assert.strictEqual(dummyPlan.safeToProceed, true);

      if (legacyPlan.presentTables.length === 0 && dummyPlan.parentRowCount === 0) {
        // Post-Phase 2P state: assert retired invariants, 0 residual refs, FK=0, integrity=ok
        assert.strictEqual(legacyPlan.alreadyAppliedInMigrations, true);
        assert.strictEqual(dummyPlan.alreadyAppliedInMigrations, true);
        assert.strictEqual(dummyPlan.totalChildTariffCount, 0);
        assert.strictEqual(dummyPlan.referencingSpcConfigCount, 0);
        assert.strictEqual((copyDb.prepare("PRAGMA foreign_key_check").all() as any[]).length, 0);
        const intRows = copyDb.prepare("PRAGMA integrity_check").all() as Array<{ integrity_check: string }>;
        assert.strictEqual(intRows.length, 1);
        assert.strictEqual(intRows[0].integrity_check, "ok");
        return;
      }

      assert.deepStrictEqual(
        legacyPlan.tables.map((x) => [x.tableName, x.rowCount, x.inboundFkCount]),
        [
          ["biaya_layanan", 7, 0],
          ["harga_dasar_samsat", 12, 0],
          ["aturan_estimasi", 7, 0],
        ]
      );
      assert.strictEqual(dummyPlan.parentRowCount, 3);
      assert.strictEqual(dummyPlan.totalChildTariffCount, 1028);
      assert.strictEqual(dummyPlan.referencingSpcConfigCount, 515);
      assert.strictEqual(dummyPlan.referencingOrdersCount, 0);
      assert.strictEqual(dummyPlan.referencingInvoicesCount, 0);

      // 3B. Apply both controlled retirements with PRAGMA foreign_keys = ON
      const legacyUp = runLegacyTablesRetirementMigration(copyDb, { dryRun: false });
      assert.strictEqual(legacyUp.applied, true);
      assert.strictEqual(legacyUp.droppedTables.length, 3);
      assert.strictEqual(legacyUp.foreignKeyViolationsAfter, 0);
      assert.strictEqual(legacyUp.integrityCheckOk, true);

      const dummyUp = runDummyMutasiRetirementMigration(copyDb, { dryRun: false });
      assert.strictEqual(dummyUp.applied, true);
      assert.strictEqual(dummyUp.removedParentPricingCount, 3);
      assert.strictEqual(dummyUp.removedChildTariffCount, 1028);
      assert.strictEqual(dummyUp.cleanedServicePricingConfigCount, 515);
      assert.strictEqual(dummyUp.foreignKeyViolationsAfter, 0);
      assert.strictEqual(dummyUp.integrityCheckOk, true);

      // Verify post-migration OPDB copy state keeps all non-dummy rows & orders intact
      assert.strictEqual((copyDb.prepare("SELECT COUNT(*) AS c FROM samsat_pricing").get() as any).c, totalPricingBefore - 3);
      assert.strictEqual((copyDb.prepare("SELECT COUNT(*) AS c FROM samsat_operational_tariffs").get() as any).c, totalTariffsBefore - 1028);
      assert.strictEqual((copyDb.prepare("SELECT COUNT(*) AS c FROM orders").get() as any).c, totalOrdersBefore);

      // Verify idempotency
      assert.strictEqual(runLegacyTablesRetirementMigration(copyDb, { dryRun: false }).alreadyApplied, true);
      assert.strictEqual(runDummyMutasiRetirementMigration(copyDb, { dryRun: false }).alreadyApplied, true);

      // 3C. Verify Rollback parity
      const dummyRb = rollbackDummyMutasiRetirementMigration(copyDb);
      assert.strictEqual(dummyRb.rolledBack, true);
      assert.strictEqual(dummyRb.restoredParentCount, 3);
      assert.strictEqual(dummyRb.restoredChildTariffCount, 1028);
      assert.strictEqual(dummyRb.restoredServicePricingConfigCount, 515);
      assert.strictEqual(dummyRb.foreignKeyViolationsAfter, 0);
      assert.strictEqual(dummyRb.integrityCheckOk, true);

      const legacyRb = rollbackLegacyTablesRetirementMigration(copyDb);
      assert.strictEqual(legacyRb.rolledBack, true);
      assert.strictEqual(legacyRb.restoredTables.length, 3);
      assert.strictEqual(legacyRb.foreignKeyViolationsAfter, 0);
      assert.strictEqual(legacyRb.integrityCheckOk, true);

      assert.strictEqual((copyDb.prepare("SELECT COUNT(*) AS c FROM samsat_pricing").get() as any).c, totalPricingBefore);
      assert.strictEqual((copyDb.prepare("SELECT COUNT(*) AS c FROM samsat_operational_tariffs").get() as any).c, totalTariffsBefore);
    } finally {
      if (copyDb) {
        try {
          copyDb.close();
        } catch {}
      }
      try {
        fs.rmSync(tmpDir, { recursive: true, force: true });
      } catch {}
    }
  });

  await t.test("4. Lifecycle status contract parity: createOrder defaults MENUNGGU_VERIFIKASI while recordPayment without proof defaults MENUNGGU_BUKTI", () => {
    const orderDefaultPending = orderService.createOrder(
      {
        customer: "Lifecycle Contract Default",
        nomorHP: "081266667777",
        layanan: "Perpanjangan STNK Tahunan",
        nopol: "B 2026 LFC",
        payment: {
          tipePembayaran: "Bayar di Awal",
          metodePembayaran: "Transfer Bank",
          totalBiaya: 600_000,
          dibayar: 300_000,
        },
      },
      adminActor
    );

    const initPayRows = db
      .prepare("SELECT status_verifikasi, kas_kantor_id FROM invoice_payments WHERE order_no = ?")
      .all(orderDefaultPending.orderNo) as Array<{ status_verifikasi: string; kas_kantor_id: number | null }>;
    assert.strictEqual(initPayRows.length, 1);
    assert.strictEqual(initPayRows[0].status_verifikasi, "MENUNGGU_VERIFIKASI");
    assert.strictEqual(initPayRows[0].kas_kantor_id, null);

    // Downstream verification transitions MENUNGGU_VERIFIKASI -> TERVERIFIKASI and posts single Debit to kas_kantor
    orderService.verifyPayment(
      orderDefaultPending.orderNo,
      adminActor.nama,
      adminActor,
      300_000,
      "Phase 2O DP Verified",
      { fileUrl: "/uploads/proof_2o.jpg", fileName: "proof_2o.jpg" }
    );
    const verifiedPayRow = db
      .prepare("SELECT status_verifikasi, kas_kantor_id FROM invoice_payments WHERE order_no = ?")
      .get(orderDefaultPending.orderNo) as { status_verifikasi: string; kas_kantor_id: number | null };
    assert.strictEqual(verifiedPayRow.status_verifikasi, "TERVERIFIKASI");
    assert.ok(verifiedPayRow.kas_kantor_id, "Verified payment must link to kas_kantor");

    // Second payment recorded via financeService.recordPayment without proof defaults MENUNGGU_BUKTI (distinct endpoint contract)
    const orderSecond = orderService.createOrder(
      {
        customer: "RecordPayment Unproven Test",
        nomorHP: "081266668888",
        layanan: "Perpanjangan STNK Tahunan",
        nopol: "B 2026 REC",
        payment: {
          tipePembayaran: "Bayar di Akhir",
          metodePembayaran: "Transfer Bank",
          totalBiaya: 400_000,
          dibayar: 0,
        },
      },
      adminActor
    );
    const secondOrdRow = db.prepare("SELECT data_json FROM orders WHERE order_no = ?").get(orderSecond.orderNo) as {
      data_json: string;
    };
    const secondOrdJson = JSON.parse(secondOrdRow.data_json);
    secondOrdJson.isVerified = true;
    secondOrdJson.finalCost = 400_000;
    secondOrdJson.approvedBySpv = true;
    secondOrdJson.currentStep = 7;
    db.prepare("UPDATE orders SET data_json = ? WHERE order_no = ?").run(
      JSON.stringify(secondOrdJson),
      orderSecond.orderNo
    );

    const invSecond = dbFinanceRepository.getInvoiceByOrderNo(orderSecond.orderNo);
    assert.ok(invSecond?.id, "Invoice for second lifecycle order must exist");
    financeService.recordPayment(
      invSecond.id,
      100_000,
      {
        metodePembayaran: "Transfer Bank",
        namaBank: "BCA",
      },
      adminActor
    );
    const twoPayRows = db
      .prepare("SELECT nominal, status_verifikasi FROM invoice_payments WHERE order_no = ? ORDER BY id ASC")
      .all(orderSecond.orderNo) as Array<{ nominal: number; status_verifikasi: string }>;
    assert.strictEqual(twoPayRows.length, 1);
    assert.strictEqual(twoPayRows[0].status_verifikasi, "MENUNGGU_BUKTI");
  });
});
