import test from "node:test";
import assert from "node:assert/strict";
import { db } from "../server/src/database/db";
import { initializeSchema } from "../server/src/database/schema";
import { userService } from "../server/src/services/userService";
import { employeeService } from "../server/src/services/employeeService";
import { financeStore } from "../src/app/data/financeStore";
import { systemSettingsStore } from "../src/app/data/systemSettingsStore";
import { isQuarantinedInvoice } from "../src/domain/finance/labaRugiCanonical";

const adminActor: any = {
  userId: "usr-2n",
  nama: "SVP Tester 2N",
  role: "administrator",
  jabatan: "SVP",
  email: "svp2n@test.local",
};

test("PHASE 2N RESIDUAL HARDCODE DECISION, SECURITY HARDENING & SAFE RETIREMENT SUITE (Isolated DB)", async (t) => {
  initializeSchema(db);

  await t.test("1. Production environment blocks dev default/weak passwords on userService & employeeService provisioning", () => {
    const prevNodeEnv = process.env.NODE_ENV;
    process.env.NODE_ENV = "production";
    try {
      assert.throws(
        () =>
          userService.createUser(
            {
              nama: "Prod Missing Pass",
              jabatan: "ADMIN",
              email: `prod.missing.${Date.now()}@test.local`,
            },
            adminActor
          ),
        (err: any) => err?.code === "PASSWORD_REQUIRED" && err?.statusCode === 400
      );

      assert.throws(
        () =>
          userService.createUser(
            {
              nama: "Prod Weak Pass",
              jabatan: "ADMIN",
              email: `prod.weak.${Date.now()}@test.local`,
              password: "admin" + "123",
            },
            adminActor
          ),
        (err: any) => err?.code === "DISALLOWED_DEFAULT_PASSWORD" && err?.statusCode === 400
      );

      assert.throws(
        () =>
          employeeService.createEmployee(
            {
              nik_ktp: "3275010101900001",
              nama_lengkap: "Karyawan Tanpa DOB Prod",
              jabatan: "ADMIN",
              no_hp: "081355550001",
              email: `emp.nodob.${Date.now()}@test.local`,
              createAccount: true,
              tgl_lahir: "",
            },
            adminActor
          ),
        (err: any) => err?.code === "DOB_REQUIRED_FOR_ACCOUNT_PROVISIONING" && err?.statusCode === 400
      );

      // Creating user in production with strong password + resetting with valid DOB succeeds,
      // while resetting without DOB fails closed.
      const createdNoDob = userService.createUser(
        {
          nama: "Prod Strong User",
          jabatan: "ADMIN",
          email: `prod.strong.${Date.now()}@test.local`,
          password: "UniqueStrongPassword!2026",
        },
        adminActor
      );
      assert.throws(
        () => userService.resetPassword(createdNoDob.id, adminActor),
        (err: any) => err?.code === "DOB_REQUIRED_FOR_PASSWORD_RESET" && err?.statusCode === 400
      );
    } finally {
      process.env.NODE_ENV = prevNodeEnv;
    }
  });

  await t.test("2. Non-production environment retains isolated test provisioning compatibility", () => {
    const devCreated = userService.createUser(
      {
        nama: "Dev Compatible User",
        jabatan: "ADMIN",
        email: `dev.compat.${Date.now()}@test.local`,
      },
      adminActor
    );
    assert.ok(devCreated.id, "Dev/test environment preserves non-prod test compatibility");
  });

  await t.test("3. Finance pending drawers explicitly flag synthetic bank & cashback-percent fallbacks", () => {
    const inv = financeStore.addInvoice({
      orderNo: `ORD-2N-FB-${Date.now()}`,
      invoice: `INV-2N-FB-${Date.now()}`,
      customer: "Pending Metadata Client",
      nopol: "B 2026 PND",
      jenisLayanan: "Perpanjangan 1 Tahun",
      totalTagihan: 1_200_000,
      biayaSamsat: 800_000,
      terbayar: 1_500_000,
      status: "Kelebihan Bayar" as any,
      settlementCondition: "OVERPAID",
      cashback: 100_000,
      cashbackStatus: "PENDING",
      bank: "",
    });
    assert.ok(inv.id);
    // Simulate legacy record returned without resolved bank snapshot
    inv.bank = "";

    const cashbackPending = financeStore.getContractData("cashback-terpending");
    const row = cashbackPending.find((r) => r["No Invoice"] === inv.invoice);
    assert.ok(row, "Cashback pending row must be present");
    assert.strictEqual(row["Bank Uang Keluar"], "Belum Dikonfigurasi");
    assert.strictEqual((row as any).isSyntheticBankFallback, true, "Missing bank fallback flagged explicitly");
    assert.strictEqual(row["Cashback Persen"], "3.5%");
    assert.strictEqual(
      (row as any).isSyntheticCashbackPercentFallback,
      true,
      "Missing cashbackPersen fallback flagged explicitly"
    );
  });

  await t.test("4. Billing profile pending gate, quarantine priority, and legacy SQL zero-FK checks", () => {
    const profile = systemSettingsStore.resolveInvoiceBillingProfile();
    assert.strictEqual(
      profile.isPendingApproval,
      true,
      "Legacy fallback billing profile must NEVER be treated as APPROVED"
    );

    assert.strictEqual(
      isQuarantinedInvoice({ invoiceNo: "INV-NORMAL", isQuarantined: true, totalTagihan: 100_000 }),
      true,
      "DB isQuarantined flag triggers quarantine regardless of invoice number"
    );
    assert.strictEqual(
      isQuarantinedInvoice({ invoiceNo: "INV-1026-080", totalTagihan: 5_000_000_000 }),
      true,
      "Historical compatibility guard remains intact for unmigrated snapshots"
    );

    const allTables = db
      .prepare("SELECT name FROM sqlite_master WHERE type='table'")
      .all() as Array<{ name: string }>;
    const legacyFks: any[] = [];
    for (const tRow of allTables) {
      const fks = db.prepare(`PRAGMA foreign_key_list("${tRow.name}")`).all() as any[];
      for (const fk of fks) {
        if (["biaya_layanan", "harga_dasar_samsat", "aturan_estimasi"].includes(fk.table)) {
          legacyFks.push({ child: tRow.name, ...fk });
        }
      }
    }
    assert.strictEqual(legacyFks.length, 0, "Legacy SQL tables must have zero inbound FK dependencies");
  });
});
