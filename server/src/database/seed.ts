/**
 * Database Seeder
 * Admin SUN89 — Biro Jasa Management System
 */

import { DatabaseSync } from "node:sqlite";
import { db, runInTransaction } from "./db";
import { hashPassword } from "../utils/crypto";
import crypto from "crypto";
import { isStagingMode } from "../config/env";

/**
 * Resolves a bootstrap credential from environment variables.
 * In production mode, if the environment variable is not supplied,
 * a cryptographically secure random password is generated and logged once.
 * In non-production (dev/test), falls back to default test credentials.
 */
function resolveBootstrapCredential(envVar: string, devFallback: string): string {
  if (process.env[envVar]) {
    return process.env[envVar]!;
  }
  if (process.env.NODE_ENV === "production") {
    const generated = crypto.randomBytes(16).toString("base64url");
    console.warn(`[SECURITY WARNING] Initial bootstrap credential generated for ${envVar}: ${generated}`);
    console.warn(`[SECURITY WARNING] Record this initial credential immediately. It will only be shown once during bootstrap.`);
    return generated;
  }
  return devFallback;
}
import { MASTER_PRICING_CATALOG } from "../../../src/domain/pricing/masterCatalog";
import {
  DEFAULT_R4_ANNUAL_TEMPLATE,
  DEFAULT_R2_ANNUAL_TEMPLATE,
  DEFAULT_R4_5YEAR_TEMPLATE,
  DEFAULT_R2_5YEAR_TEMPLATE,
  DEFAULT_R4_BBN_TEMPLATE,
  DEFAULT_R2_BBN_TEMPLATE,
  DEFAULT_R4_MUTASI_AS_TEMPLATE,
  DEFAULT_R2_MUTASI_AS_TEMPLATE,
  DEFAULT_R4_MUTASI_LD_TEMPLATE,
  DEFAULT_R2_MUTASI_LD_TEMPLATE,
} from "../../../src/domain/estimation/defaultTemplates";
import { sanitizeEstimationTemplate } from "../../../src/domain/estimation/templateSanitizer";
import { WILAYAH_ADMINISTRATIF_LIST, SAMSAT_OFFICES_514 } from "./wilayahData";
import { CANONICAL_PERMISSIONS } from "../config/defaultPermissions";
import { CANONICAL_SERVICES, seedCanonicalServices } from "./schema";
import { seedSsotBaselineData } from "../repositories/dbSystemSettingsRepository";
import { runAdminStage4ParityRbacMigration } from "./migrations/2026-11-14-001-admin-stage4-parity-rbac";

export interface SeedDatabaseOptions {
  includeDemo?: boolean;
  targetDb?: DatabaseSync;
}

/**
 * Resolves explicit developer/test opt-in for demo data seeding.
 * NEVER enabled in production or staging environments.
 */
export function isExplicitDemoSeedAllowed(): boolean {
  const rawEnv = (process.env.NODE_ENV || "").toLowerCase().trim();
  if (rawEnv === "production" || isStagingMode()) {
    return false;
  }
  return (
    process.env.SUN89_ALLOW_DEMO_SEED === "1" ||
    process.env.SUN89_ALLOW_DEMO_SEED === "true"
  );
}

/**
 * Seeds ONLY non-demo canonical static reference data, RBAC defaults, Cash payment method,
 * and neutral system settings when empty. Safe across all environments including production.
 * Never creates users, employees, messengers, customers, orders, invoices, or bank accounts.
 */
export function seedMasterData(targetDb?: DatabaseSync): void {
  const activeDb = targetDb ?? db;

  // 1. Seed Samsat Pricing if table is empty
  const pricingCountStmt = activeDb.prepare("SELECT COUNT(*) as count FROM samsat_pricing");
  const pricingCount = (pricingCountStmt.get() as { count: number }).count;

  if (pricingCount === 0) {
    const insertPricing = activeDb.prepare(`
      INSERT INTO samsat_pricing (id, nama_item, kategori, tipe_kendaraan, biaya_dasar, biaya_dasar_r2, deskripsi, is_active, is_active_r2, is_configured, data_json)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `);

    for (const item of MASTER_PRICING_CATALOG) {
      const isActive = item.active !== false ? 1 : 0;
      const unconfiguredPayload = {
        id: item.id,
        code: item.code,
        name: item.name,
        namaItem: item.name,
        category: item.category,
        kategori: item.category,
        basePrice: 0,
        biayaDasar: 0,
        basePriceR2: 0,
        biayaDasarR2: 0,
        active: item.active !== false,
        isActive: item.active !== false,
        activeR2: item.active !== false,
        isActiveR2: item.active !== false,
        isConfigured: false,
        vehicleScope: item.vehicleScope || "ALL",
        description: item.description || "",
      };
      insertPricing.run(
        item.id,
        item.name,
        item.category,
        "Mobil & Motor",
        0,
        0,
        item.description || "",
        isActive,
        isActive,
        0,
        JSON.stringify(unconfiguredPayload)
      );
    }
  }

  // 2. Seed Estimation Templates if table is empty, or sanitize existing templates
  const estimationCountStmt = activeDb.prepare("SELECT COUNT(*) as count FROM estimation_templates");
  const estimationCount = (estimationCountStmt.get() as { count: number }).count;

  if (estimationCount === 0) {
    const templatesToSeed = [
      DEFAULT_R4_ANNUAL_TEMPLATE,
      DEFAULT_R2_ANNUAL_TEMPLATE,
      DEFAULT_R4_5YEAR_TEMPLATE,
      DEFAULT_R2_5YEAR_TEMPLATE,
      DEFAULT_R4_BBN_TEMPLATE,
      DEFAULT_R2_BBN_TEMPLATE,
      DEFAULT_R4_MUTASI_AS_TEMPLATE,
      DEFAULT_R2_MUTASI_AS_TEMPLATE,
      DEFAULT_R4_MUTASI_LD_TEMPLATE,
      DEFAULT_R2_MUTASI_LD_TEMPLATE,
    ].map(sanitizeEstimationTemplate);

    const insertTemplate = activeDb.prepare(`
      INSERT INTO estimation_templates (id, name, service_type, tipe_kendaraan, koefisien_denda, data_json, updated_at)
      VALUES (?, ?, ?, ?, ?, ?, datetime('now'))
    `);

    for (const tpl of templatesToSeed) {
      insertTemplate.run(
        tpl.id,
        tpl.name,
        tpl.serviceType,
        tpl.vehicleType,
        tpl.koefisienDenda,
        JSON.stringify(tpl)
      );
    }
  } else {
    try {
      const selectStmt = activeDb.prepare("SELECT id, data_json FROM estimation_templates");
      const rows = selectStmt.all() as { id: string; data_json: string }[];
      const updateStmt = activeDb.prepare("UPDATE estimation_templates SET data_json = ?, updated_at = datetime('now') WHERE id = ?");

      for (const row of rows) {
        try {
          const parsed = JSON.parse(row.data_json);
          const sanitized = sanitizeEstimationTemplate(parsed);
          const cleanJson = JSON.stringify(sanitized);
          if (cleanJson !== row.data_json) {
            updateStmt.run(cleanJson, row.id);
          }
        } catch {
          // ignore individual parse errors
        }
      }
    } catch {
      // non-fatal
    }
  }

  // 3. Seed Wilayah Administratif (514 Kabupaten/Kota di 38 Provinsi) idempotently when incomplete
  const wilayahCountStmt = activeDb.prepare("SELECT COUNT(*) as count FROM wilayah_administratif");
  const wilayahCount = (wilayahCountStmt.get() as { count: number }).count;

  if (wilayahCount < WILAYAH_ADMINISTRATIF_LIST.length) {
    const insertWilayah = activeDb.prepare(`
      INSERT OR IGNORE INTO wilayah_administratif (
        kode_kabupaten_kota, kode_provinsi, nama_provinsi, nama_kabupaten_kota,
        jenis_wilayah, status_aktif, sumber_referensi, tahun_referensi, updated_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, datetime('now'))
    `);

    runInTransaction(() => {
      for (const item of WILAYAH_ADMINISTRATIF_LIST) {
        insertWilayah.run(
          item.kode_kabupaten_kota,
          item.kode_provinsi,
          item.nama_provinsi,
          item.nama_kabupaten_kota,
          item.jenis_wilayah,
          item.status_aktif ? 1 : 0,
          item.sumber_referensi,
          item.tahun_referensi
        );
      }
    }, activeDb);
  }

  // 4. Seed Samsat Offices (514 Samsat linked to Kemendagri codes)
  const samsatOfficeCountStmt = activeDb.prepare("SELECT COUNT(*) as count FROM samsat_offices");
  const samsatOfficeCount = (samsatOfficeCountStmt.get() as { count: number }).count;

  if (samsatOfficeCount < 514) {
    const insertSamsatOffice = activeDb.prepare(`
      INSERT INTO samsat_offices (
        id, name, wilayah, alamat, kode_kabupaten_kota, is_verified, status_aktif, updated_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, datetime('now'))
      ON CONFLICT(id) DO UPDATE SET
        name = excluded.name,
        wilayah = excluded.wilayah,
        alamat = COALESCE(NULLIF(samsat_offices.alamat, ''), excluded.alamat),
        kode_kabupaten_kota = COALESCE(samsat_offices.kode_kabupaten_kota, excluded.kode_kabupaten_kota),
        is_verified = excluded.is_verified,
        updated_at = datetime('now')
    `);

    runInTransaction(() => {
      for (const office of SAMSAT_OFFICES_514) {
        insertSamsatOffice.run(
          office.id,
          office.name,
          office.wilayah,
          office.alamat,
          office.kode_kabupaten_kota,
          1,
          1
        );
      }
    }, activeDb);
  }

  // Ensure fallback samsat office placeholder exists for non-mutasi orders
  activeDb.prepare(`
    INSERT OR IGNORE INTO samsat_offices (
      id, name, wilayah, alamat, kode_kabupaten_kota, is_verified, status_aktif, updated_at
    ) VALUES ('-', 'Bukan Layanan Mutasi', 'Nasional', '-', '31.75', 1, 1, datetime('now'))
  `).run();

  // 5. Seed neutral notification_settings if empty (no hardcoded demo emails)
  const notifCountStmt = activeDb.prepare("SELECT COUNT(*) as count FROM notification_settings");
  const notifCount = (notifCountStmt.get() as { count: number }).count;
  if (notifCount === 0) {
    activeDb.prepare(`
      INSERT INTO notification_settings (id, recipient_emails, notify_tagihan_reminder, notify_tagihan_perubahan, notify_order_update, notify_proses_gagal, updated_by)
      VALUES ('global', ?, 1, 1, 1, 1, 'system')
    `).run(JSON.stringify([]));
  }

  // 6. Seed default role_permissions if empty
  const permCountStmt = activeDb.prepare("SELECT COUNT(*) as count FROM role_permissions");
  const permCount = (permCountStmt.get() as { count: number }).count;
  if (permCount === 0) {
    const insertPerm = activeDb.prepare(`
      INSERT INTO role_permissions (role, permissions_json, updated_by)
      VALUES (?, ?, 'system')
    `);
    const seedRoles = ["admin", "finance", "messenger"];
    for (const roleKey of seedRoles) {
      if (CANONICAL_PERMISSIONS[roleKey]) {
        insertPerm.run(roleKey, JSON.stringify(CANONICAL_PERMISSIONS[roleKey]));
      }
    }
  } else {
    runAdminStage4ParityRbacMigration(activeDb);
  }

  // 7. Seed ONLY Cash payment method if payment_methods is empty (no demo bank/QRIS accounts)
  try {
    const pmCountStmt = activeDb.prepare("SELECT COUNT(*) as count FROM payment_methods");
    const pmCount = (pmCountStmt.get() as { count: number }).count;
    if (pmCount === 0) {
      activeDb.prepare(`
        INSERT OR IGNORE INTO payment_methods (id, nama_metode, bank, nama_rekening, nomor_rekening, status, created_at, updated_at)
        VALUES ('pm-cash', 'Tunai', 'Tunai', '', '', 'Aktif', datetime('now'), datetime('now'))
      `).run();
    }
  } catch (err) {
    console.error("Error seeding default Cash payment method:", err);
  }

  // 8. Seed canonical services if empty
  try {
    const svcCountStmt = activeDb.prepare("SELECT COUNT(*) as count FROM services");
    const svcCount = (svcCountStmt.get() as { count: number }).count;
    if (svcCount === 0) {
      const insertSvc = activeDb.prepare(`
        INSERT INTO services (
          id, kode_layanan, nama_layanan, kategori, memerlukan_samsat_tujuan, deskripsi, status_aktif, urutan, created_at, updated_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, datetime('now'), datetime('now'))
      `);
      for (const svc of CANONICAL_SERVICES) {
        insertSvc.run(
          svc.id,
          svc.kode_layanan,
          svc.nama_layanan,
          svc.kategori,
          svc.memerlukan_samsat_tujuan,
          svc.deskripsi,
          svc.status_aktif,
          svc.urutan
        );
      }
    } else {
      seedCanonicalServices(activeDb);
    }
  } catch (err) {
    console.error("Error seeding services in seed.ts:", err);
  }

  // 9-11. Legacy tables (harga_dasar_samsat, aturan_estimasi, biaya_layanan) retired in Phase 2P.

  // 12. Seed Master Proses Samsat if empty
  try {
    const mpsCountStmt = activeDb.prepare("SELECT COUNT(*) as count FROM master_proses_samsat");
    const mpsCount = (mpsCountStmt.get() as { count: number }).count;
    if (mpsCount === 0) {
      const insertMps = activeDb.prepare(`
        INSERT OR IGNORE INTO master_proses_samsat (
          id, service_id, nama_proses, urutan, estimasi_durasi_menit, deskripsi_klien, created_at, updated_at
        ) VALUES (?, ?, ?, ?, ?, ?, datetime('now'), datetime('now'))
      `);

      const processes = [
        { id: "PRC-P1T-01", svc: "svc-perp-1th", nama: "Cek Kelengkapan Berkas & Validasi Nopol", urutan: 1, durasi: 15, desc: "Pengecekan kelengkapan STNK dan KTP asli pemohon" },
        { id: "PRC-P1T-02", svc: "svc-perp-1th", nama: "Pendaftaran Loket Penetapan Pajak PKB", urutan: 2, durasi: 30, desc: "Penyerahan berkas ke loket pendaftaran dan penetapan pokok PKB" },
        { id: "PRC-P1T-03", svc: "svc-perp-1th", nama: "Pembayaran Kasir Bank Samsat", urutan: 3, durasi: 20, desc: "Realisasi pembayaran PKB dan SWDKLLJ di loket kasir Samsat" },
        { id: "PRC-P1T-04", svc: "svc-perp-1th", nama: "Pencetakan Notice Pajak & Pengesahan STNK", urutan: 4, durasi: 15, desc: "Pencetakan lembar SKKP / Notice Pajak dan stempel pengesahan STNK" },
        { id: "PRC-P1T-05", svc: "svc-perp-1th", nama: "Pengambilan Berkas Selesai", urutan: 5, durasi: 10, desc: "Pengambilan berkas pengesahan di loket serah terima Samsat" },
        { id: "PRC-P5T-01", svc: "svc-perp-5th", nama: "Cek Fisik Kendaraan & Gesek Nomor Rangka/Mesin", urutan: 1, durasi: 25, desc: "Pelaksanaan cek fisik kendaraan dan legalisir stiker gesek" },
        { id: "PRC-P5T-02", svc: "svc-perp-5th", nama: "Pendaftaran Loket 5 Tahunan & Penetapan", urutan: 2, durasi: 35, desc: "Pendaftaran berkas 5 tahunan di loket penetapan Samsat" },
        { id: "PRC-P5T-03", svc: "svc-perp-5th", nama: "Pembayaran Kasir Bank Samsat & PNBP", urutan: 3, durasi: 20, desc: "Pembayaran PKB, SWDKLLJ, PNBP STNK, dan PNBP TNKB di kasir" },
        { id: "PRC-P5T-04", svc: "svc-perp-5th", nama: "Pencetakan Lembar STNK Baru & SKKP", urutan: 4, durasi: 25, desc: "Penerbitan dan pencetakan buku lembar STNK baru 5 tahunan" },
        { id: "PRC-P5T-05", svc: "svc-perp-5th", nama: "Pencetakan Plat Nomor TNKB Baru di Workshop", urutan: 5, durasi: 30, desc: "Pencetakan sepasang plat nomor TNKB baru di workshop Samsat" },
        { id: "PRC-P5T-06", svc: "svc-perp-5th", nama: "Serah Terima Berkas & Plat Nomor Selesai", urutan: 6, durasi: 10, desc: "Pemeriksaan akhir dan penyerahan STNK baru beserta plat nomor" },
        { id: "PRC-MUT-01", svc: "svc-mut-antar", nama: "Cek Fisik Bantuan & Pengambilan Arsip Induk", urutan: 1, durasi: 40, desc: "Penggesekan nomor mesin/rangka dan pencabutan berkas arsip induk" },
        { id: "PRC-MUT-02", svc: "svc-mut-antar", nama: "Pendaftaran Loket Mutasi Keluar / Cabut Berkas", urutan: 2, durasi: 45, desc: "Pendaftaran mutasi keluar dan verifikasi surat jalan" },
        { id: "PRC-MUT-03", svc: "svc-mut-antar", nama: "Penerbitan Surat Keterangan Fiskal Antar Daerah", urutan: 3, durasi: 30, desc: "Penerbitan lembar fiskal pelunasan pajak daerah" },
        { id: "PRC-MUT-04", svc: "svc-mut-antar", nama: "Penerbitan Surat Pengantar Mutasi Polda / Samsat Tujuan", urutan: 4, durasi: 30, desc: "Penyerahan amplop bersegel berkas mutasi keluar untuk Samsat tujuan" },
      ];

      for (const p of processes) {
        insertMps.run(p.id, p.svc, p.nama, p.urutan, p.durasi, p.desc);
      }
    }
  } catch (err) {
    console.error("Error seeding master_proses_samsat:", err);
  }

  // 13. Pure idempotent SSOT baseline seed & metadata backfill (zero DDL)
  seedSsotBaselineData(activeDb);
}

/**
 * Seeds demo accounts, demo customers, demo messengers, and demo bank payment methods.
 * STRICTLY FORBIDDEN in production and staging environments.
 * Only intended for explicit developer seeding or isolated test fixtures.
 */
export function seedDemoData(targetDb?: DatabaseSync): void {
  const rawEnv = (process.env.NODE_ENV || "").toLowerCase().trim();
  if (rawEnv === "production" || isStagingMode()) {
    throw new Error(
      `[FATAL SEED GUARD] Demo data seeding is strictly forbidden in '${isStagingMode() ? "staging" : "production"}' environment.`
    );
  }

  const activeDb = targetDb ?? db;

  // 1. Seed Demo Users if empty
  const userCount = (activeDb.prepare("SELECT COUNT(*) as count FROM users").get() as { count: number }).count;
  if (userCount === 0) {
    const insertUser = activeDb.prepare(`
      INSERT INTO users (email, password_hash, password_salt, nama, jabatan, status)
      VALUES (?, ?, ?, ?, ?, ?)
    `);

    const defaultAdminPass = resolveBootstrapCredential("INITIAL_ADMIN_PASSWORD", "admin123");
    const defaultFinancePass = resolveBootstrapCredential("INITIAL_FINANCE_PASSWORD", "finance123");
    const defaultMessengerPass = resolveBootstrapCredential("INITIAL_MESSENGER_PASSWORD", "messenger123");

    const usersToSeed = [
      {
        email: process.env.INITIAL_SVP_EMAIL || "svp@birojasa.com",
        password: defaultAdminPass,
        nama: "Admin Super (SVP)",
        jabatan: "SVP",
        status: "Aktif",
      },
      {
        email: process.env.INITIAL_ADMIN_EMAIL || "admin@birojasa.com",
        password: defaultAdminPass,
        nama: "Adrian Adhari",
        jabatan: "ADMIN",
        status: "Aktif",
      },
      {
        email: process.env.INITIAL_FINANCE_EMAIL || "finance@birojasa.com",
        password: defaultFinancePass,
        nama: "Finance User",
        jabatan: "FINANCE",
        status: "Aktif",
      },
      {
        email: process.env.INITIAL_MESSENGER1_EMAIL || "budi.messenger@birojasa.com",
        password: defaultMessengerPass,
        nama: "Budi Santoso",
        jabatan: "MESSENGER",
        status: "Aktif",
      },
      {
        email: process.env.INITIAL_MESSENGER2_EMAIL || "andi.messenger@birojasa.com",
        password: defaultMessengerPass,
        nama: "Andi Pratama",
        jabatan: "MESSENGER",
        status: "Aktif",
      },
      {
        email: process.env.INITIAL_MESSENGER_EMAIL || "messenger@birojasa.com",
        password: defaultMessengerPass,
        nama: "Budi Santoso",
        jabatan: "MESSENGER",
        status: "Aktif",
      },
    ];

    for (const u of usersToSeed) {
      const { hash, salt } = hashPassword(u.password);
      insertUser.run(u.email, hash, salt, u.nama, u.jabatan, u.status);
    }
  }

  // 2. Seed Demo Bank Payment Methods (Cash is seeded in seedMasterData)
  try {
    const insertPm = activeDb.prepare(`
      INSERT OR IGNORE INTO payment_methods (id, nama_metode, bank, nama_rekening, nomor_rekening, status, created_at, updated_at)
      VALUES (?, ?, ?, ?, ?, ?, datetime('now'), datetime('now'))
    `);
    const demoMethods = [
      { id: "pm-bca", nama_metode: "Transfer BCA", bank: "BCA", nama_rekening: "PT Biro Jasa SUN89 Abadi", nomor_rekening: "772-019-2831", status: "Aktif" },
      { id: "pm-bri", nama_metode: "Transfer BRI", bank: "BRI", nama_rekening: "PT Biro Jasa SUN89 Abadi", nomor_rekening: "0123-01-001234-56-7", status: "Aktif" },
      { id: "pm-mandiri", nama_metode: "Transfer Mandiri", bank: "Mandiri", nama_rekening: "PT Biro Jasa SUN89 Abadi", nomor_rekening: "133-00-1928374-1", status: "Aktif" },
      { id: "pm-cash", nama_metode: "Tunai", bank: "Tunai", nama_rekening: "", nomor_rekening: "", status: "Aktif" },
    ];
    for (const m of demoMethods) {
      insertPm.run(m.id, m.nama_metode, m.bank, m.nama_rekening, m.nomor_rekening, m.status);
    }
  } catch (err) {
    console.error("Error seeding demo payment_methods:", err);
  }

  // 3. Seed Employees linked to demo users if empty
  try {
    const empCount = (activeDb.prepare("SELECT COUNT(*) as count FROM employees").get() as { count: number }).count;
    if (empCount === 0) {
      const userRows = activeDb
        .prepare("SELECT id, email, password_hash, password_salt, nama, jabatan, status FROM users")
        .all() as any[];

      const insertEmp = activeDb.prepare(`
        INSERT OR IGNORE INTO employees (
          id, nik_ktp, nama_lengkap, no_hp, tgl_lahir, wilayah, alamat_domisili, jabatan, gaji_pokok, status_karyawan, created_at, updated_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, datetime('now'), datetime('now'))
      `);
      const updateUserStmt = activeDb.prepare(`UPDATE users SET employee_id = ?, role = ? WHERE id = ?`);

      for (const u of userRows) {
        const empId = `EMP-${String(u.id).padStart(4, "0")}`;
        const nik = `317508${String(100000 + u.id)}0001`;
        const phone = `0812${String(80000000 + u.id)}`;
        const gaji = u.jabatan === "SVP" ? 12000000 : u.jabatan === "FINANCE" ? 7500000 : u.jabatan === "MESSENGER" ? 5000000 : 6500000;
        const role = u.jabatan === "SVP" ? "administrator" : (u.jabatan || "admin").toLowerCase();

        insertEmp.run(
          empId,
          nik,
          u.nama,
          phone,
          "1990-05-12",
          "DKI Jakarta",
          `Jl. Radjiman Widyodiningrat No. ${u.id * 10}, Cakung, Jakarta Timur`,
          u.jabatan || "Staff",
          gaji,
          u.status === "Aktif" ? "TETAP" : "NONAKTIF"
        );
        updateUserStmt.run(empId, role, u.id);
      }
    }
  } catch (err) {
    console.error("Error migrating/seeding demo employees:", err);
  }

  // 4. Seed Demo Customers & Portal Account if empty
  try {
    const custCount = (activeDb.prepare("SELECT COUNT(*) as count FROM customers").get() as { count: number }).count;
    if (custCount === 0) {
      const insertCust = activeDb.prepare(`
        INSERT OR IGNORE INTO customers (
          id, tipe_pelanggan, nama_lengkap, nomor_wa, email,
          provinsi, kota_kabupaten, kecamatan, desa_kelurahan, rt_rw, no_rumah, patokan, detail_alamat, link_google_maps,
          created_at, updated_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, datetime('now'), datetime('now'))
      `);

      insertCust.run(
        "CUST-0001",
        "PERUSAHAAN_PT",
        "PT Mitra Graha Sentosa",
        "081298765432",
        "procurement@mitragraha.co.id",
        "DKI Jakarta",
        "Kota Adm. Jakarta Timur",
        "Jatinegara",
        "Bidara Cina",
        "004/007",
        "No. 45",
        "Seberang Halte Busway Bidara Cina",
        "Gedung Graha Sentosa Lantai 3, Jl. Otto Iskandardinata",
        "https://maps.google.com/?q=-6.2341,106.8672"
      );

      insertCust.run(
        "CUST-0002",
        "PERORANGAN",
        "Hendrawan Pratama",
        "081311223344",
        "hendrawan.pratama@gmail.com",
        "DKI Jakarta",
        "Kota Adm. Jakarta Selatan",
        "Tebet",
        "Tebet Barat",
        "002/005",
        "No. 18B",
        "Dekat Pintu Barat Tebet Eco Park",
        "Rumah pagar hitam samping warung kopi",
        "https://maps.google.com/?q=-6.2392,106.8524"
      );

      const defaultCustPass = resolveBootstrapCredential("INITIAL_CUSTOMER_PASSWORD", "klien123");
      const { hash: custHash, salt: custSalt } = hashPassword(defaultCustPass);
      activeDb.prepare(`
        INSERT OR IGNORE INTO customer_accounts (
          id, customer_id, email, password_hash, password_salt, status_akun, created_at, updated_at
        ) VALUES (?, ?, ?, ?, ?, 'AKTIF', datetime('now'), datetime('now'))
      `).run("ACCT-CUST-0002", "CUST-0002", "hendrawan.pratama@gmail.com", custHash, custSalt);
    }
  } catch (err) {
    console.error("Error seeding demo customers:", err);
  }

  // 5. Seed Demo Messengers if empty (linking to EMP-0004 & EMP-0005)
  try {
    const msgCount = (activeDb.prepare("SELECT COUNT(*) as count FROM messengers").get() as { count: number }).count;
    if (msgCount === 0) {
      const insertMsg = activeDb.prepare(`
        INSERT OR IGNORE INTO messengers (
          id, employee_id, plat_motor_operasional, wilayah_tugas_utama, status_tugas, created_at
        ) VALUES (?, ?, ?, ?, ?, datetime('now'))
      `);
      insertMsg.run("MSG-0001", "EMP-0004", "B 3456 TAA", "Jakarta Timur & Bekasi", "STANDBY");
      insertMsg.run("MSG-0002", "EMP-0005", "B 6789 TBB", "Jakarta Selatan & Depok", "STANDBY");
    }
  } catch (err) {
    console.error("Error seeding demo messengers:", err);
  }
}

/**
 * Seeds static master data unconditionally and demo data ONLY when explicitly opted in
 * (never in production or staging).
 */
export function seedDatabase(options?: SeedDatabaseOptions): void {
  const activeDb = options?.targetDb;
  seedMasterData(activeDb);

  const rawEnv = (process.env.NODE_ENV || "").toLowerCase().trim();
  if (options?.includeDemo === true) {
    if (rawEnv === "production" || isStagingMode()) {
      throw new Error(
        `[FATAL SEED GUARD] Demo data seeding is strictly forbidden in '${isStagingMode() ? "staging" : "production"}' environment.`
      );
    }
    seedDemoData(activeDb);
  } else if (isExplicitDemoSeedAllowed()) {
    seedDemoData(activeDb);
  }
}
