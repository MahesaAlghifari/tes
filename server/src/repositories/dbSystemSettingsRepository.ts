/**
 * Canonical Database SSOT Repository:
 * - `system_settings`: Operational, billing/company profile, SLA, and policy flags
 * - `samsat_regional_tax_rules`: Province/Samsat-scoped tax multipliers, BBN2 & overdue offsets
 *
 * Strictly guarantees:
 * - Additive & idempotent schema setup (`ensureSsotSchemaAndBaseline`) without mutating OPDB/Staging unless initialized cleanly.
 * - Explicit `PENDING_APPROVAL` status & `conflict_notes` for conflicting business rules (never silently picks a value).
 * - Explicit unconfigured markers when DB is absent or a setting has not been configured.
 */

import { DatabaseSync } from "node:sqlite";
import { db, isDbConnected, isOperationalWriteAllowed, runInTransaction } from "../database/db";
import { runCanonicalSsotMigrations } from "../database/migrations/ssotLifecycle";
import {
  DEFAULT_ESTIMATION_SLA_BY_SERVICE_ID,
  getDefaultServiceSla,
} from "./ssotDefaultsCatalog";

export type SsotApprovalStatus = "APPROVED" | "PENDING_APPROVAL";
export type SsotValueType = "number" | "boolean" | "string" | "json";

export interface SystemSettingRecord<T = any> {
  key: string;
  value: T;
  valueJson: string;
  valueType: SsotValueType;
  category: string;
  label: string;
  description: string;
  approvalStatus: SsotApprovalStatus;
  conflictNotes: string | null;
  isActive: boolean;
  isConfigured: boolean;
  version: number;
  updatedBy: string | null;
  updatedAt: string;
}

export interface SamsatRegionalTaxRuleRecord {
  id: string;
  kodeProvinsi: string | null;
  namaProvinsi: string;
  samsatId: string | null;
  vehicleType: "ALL" | "Mobil" | "Motor";
  serviceSlug: string;
  pkbSplitRatio: number | null;
  pkbBaruMultiplier: number | null;
  opsenPkbMultiplier: number | null;
  opsenBbnkbMultiplier: number | null;
  bbn2NjkbRate: number | null;
  bbn2PkbFallbackRatio: number | null;
  isBbn2ExemptDefault: boolean | null;
  overdueMonthOffset: number | null;
  graceDays: number | null;
  roundUpPartialMonth: boolean;
  swdklljBbnFeeSplit: number | null;
  approvalStatus: SsotApprovalStatus;
  conflictNotes: string | null;
  isActive: boolean;
  version: number;
  updatedBy: string | null;
  updatedAt: string;
}

interface SettingSeedDef {
  key: string;
  value: any;
  valueType: SsotValueType;
  category: string;
  label: string;
  description: string;
  approvalStatus: SsotApprovalStatus;
  conflictNotes: string | null;
}

const CANONICAL_SYSTEM_SETTINGS_SEED: readonly SettingSeedDef[] = [
  // === Unambiguous Approved Operational Rules (MIGRATE) ===
  {
    key: "min_office_fee",
    value: 20000,
    valueType: "number",
    category: "finance",
    label: "Ambang Biaya Operasional Loket Minimum (Rp)",
    description:
      "Batas minimum total biaya pada layanan tanpa PKB sebelum memicu peringatan sanity pricing order.",
    approvalStatus: "APPROVED",
    conflictNotes: null,
  },
  {
    key: "tax_floor_tolerance_ratio",
    value: 0.9,
    valueType: "number",
    category: "finance",
    label: "Rasio Toleransi Floor Pajak PKB",
    description:
      "Rasio batas bawah total order terhadap nominal PKB Samsat (0.9 = 90%) sebelum peringatan sanity muncul.",
    approvalStatus: "APPROVED",
    conflictNotes: null,
  },
  {
    key: "invoice_due_days",
    value: 7,
    valueType: "number",
    category: "finance",
    label: "Batas Jatuh Tempo Invoice (Hari)",
    description:
      "Jumlah hari dari tanggal pembuatan order hingga jatuh tempo otomatis pada invoice tagihan baru.",
    approvalStatus: "APPROVED",
    conflictNotes: null,
  },
  {
    key: "finance_high_bill_threshold_rp",
    value: 3000000,
    valueType: "number",
    category: "finance",
    label: "Ambang Tagihan Tinggi Finance Reminder (Rp)",
    description:
      "Nominal minimal sisa tagihan yang diprioritaskan pada notifikasi pengingat tagihan belum lunas.",
    approvalStatus: "APPROVED",
    conflictNotes: null,
  },
  {
    key: "finance_high_bill_aging_days",
    value: 3,
    valueType: "number",
    category: "finance",
    label: "Ambang Aging Tagihan Reminder (Hari)",
    description:
      "Umur invoice (hari sejak dibuat) sebelum memicu pengingat tagihan belum lunas.",
    approvalStatus: "APPROVED",
    conflictNotes: null,
  },
  {
    key: "default_process_duration_minutes",
    value: 30,
    valueType: "number",
    category: "messenger",
    label: "Durasi Default Proses Samsat (Menit)",
    description:
      "Durasi default per langkah proses checklist Samsat bila belum diisi nilai khusus per layanan.",
    approvalStatus: "APPROVED",
    conflictNotes: null,
  },
  {
    key: "task_sla_warning_hours",
    value: 6,
    valueType: "number",
    category: "messenger",
    label: "Ambang Peringatan SLA Tugas Kurir (Jam)",
    description:
      "Sisa waktu (jam) sebelum deadline tugas kurir memicu notifikasi urgensi SLA.",
    approvalStatus: "APPROVED",
    conflictNotes: null,
  },
  {
    key: "default_samsat_id",
    value: "samsat-jakarta-timur",
    valueType: "string",
    category: "order",
    label: "Default Samsat Form Order & Simulasi",
    description:
      "ID Samsat awal yang dipilih pada form Buat Order baru dan Simulasi Biaya Layanan sebelum diubah operator.",
    approvalStatus: "APPROVED",
    conflictNotes: null,
  },
  {
    key: "default_samsat_wilayah",
    value: "Jakarta Timur",
    valueType: "string",
    category: "order",
    label: "Label Wilayah Samsat Default",
    description:
      "Nama wilayah default pendamping default_samsat_id agar label form & cetak konsisten.",
    approvalStatus: "APPROVED",
    conflictNotes: null,
  },
  {
    key: "default_plate_prefix",
    value: "B",
    valueType: "string",
    category: "order",
    label: "Prefix Kode Plat Default",
    description:
      "Huruf awal nomor polisi kendaraan bawaan pada form Buat Order baru.",
    approvalStatus: "APPROVED",
    conflictNotes: null,
  },

  // === Conflicting Business Decisions (PENDING_APPROVAL — DO NOT GUESS) ===
  {
    key: "company_profile",
    value: {
      configured: false,
      namaBiro: null,
      tagline: null,
      alamat: null,
      telepon: null,
      kotaCetak: null,
      penandatangan: null,
    },
    valueType: "json",
    category: "billing",
    label: "Profil Perusahaan & Alamat Cetak Invoice / Kwitansi",
    description:
      "Identitas resmi biro jasa untuk cetak Invoice, Kwitansi, Voucher, Detail Order, dan header WhatsApp pelanggan.",
    approvalStatus: "PENDING_APPROVAL",
    conflictNotes:
      "Konflik 3 sumber alamat/telepon ditemukan: (1) InvoiceA5Dialog.tsx ('Biro Jasa SUN89', 'Jl. Muara Beres No.06, Sukahati, Kec. Cibinong, Bogor', '0812-1980-1888'); (2) InvoiceDialog.tsx & AuditLog.tsx ('SUN 89 BIRO JASA', 'Jl. Raya Sukahati No. 6, Kel. Sukahati, Kec. Cibinong-Bogor', 'Tel: 021-83715981'); (3) KwitansiA5Dialog.tsx, VoucherRefundDialog.tsx & documentSvgGenerator.ts ('Jl. Raya Sukahati No. 6 Cibinong', 'WA: 0812-3456-7890'). Pilih/konfirmasi nilai resmi di sini agar menjadi SSOT tunggal.",
  },
  {
    key: "primary_invoice_payment_method_id",
    value: {
      configured: false,
      paymentMethodId: null,
    },
    valueType: "json",
    category: "billing",
    label: "Rekening Utama Tagihan Invoice & WhatsApp",
    description:
      "Mengaitkan tagihan Invoice A5 & template WhatsApp langsung ke 1 rekening aktif pada master payment_methods.",
    approvalStatus: "PENDING_APPROVAL",
    conflictNotes:
      "Konflik terdeteksi: InvoiceA5Dialog.tsx & FinanceContent.tsx masih mencetak hardcoded 'Bank BCA: 7175095764 a/n ANISA SUSANTI', sedangkan seed.ts menyiapkan 'BCA 772-019-2831'. Pilih rekening aktif dari master payment_methods setelah disetujui SPV.",
  },
  {
    key: "public_pricing_policy",
    value: {
      configured: false,
      roundingPlacementPolicy: null,
      includeOpsenInPkb: null,
      disableSwdklljWhenOpsenDisabled: null,
      allowUnconfiguredFallback: null,
      allowPartialCourierMethods: null,
    },
    valueType: "json",
    category: "pricing_policy",
    label: "Kebijakan Parity Kalkulasi Publik vs Internal",
    description:
      "Menyatukan aturan pembulatan, pemisahan OPSEN PKB, perilaku layanan belum terkonfigurasi, dan metode kurir publik.",
    approvalStatus: "PENDING_APPROVAL",
    conflictNotes:
      "Konflik Internal vs Publik: (1) Rounding SEPARATE_SAMSAT_AND_GRAND (BuatOrder/Simulasi) vs SINGLE_GRAND_TOTAL_INTO_SAMSAT (Publik); (2) Publik menggabung PKB+Opsen & menonaktifkan SWDKLLJ jika Opsen mati; (3) Publik fallback Rp250k/50k vs hard-block UNCONFIGURED_TARIFF di BuatOrder; (4) Publik hanya Antar Jemput / Datang Langsung vs 4 metode Admin.",
  },
  {
    key: "transaction_default_policy",
    value: {
      configured: false,
      freeBbnLocked: null,
      defaultProgramSamsat: null,
    },
    valueType: "json",
    category: "pricing_policy",
    label: "Kebijakan Default freeBbn & programSamsat Order",
    description:
      "Mengatur apakah transaksi nyata (Buat Order & Publik) tetap mengunci Bebas BBN & program NORMAL atau mengikuti aturan wilayah.",
    approvalStatus: "PENDING_APPROVAL",
    conflictNotes:
      "Konflik: BuatOrder & Public Estimator mengunci freeBbn=true dan programSamsat='NORMAL', sedangkan Simulasi Biaya Layanan menyediakan toggle bebas (termasuk Pemutihan & BBN NJKB).",
  },
  {
    key: "service_baseline_conflict_registry",
    value: {
      configured: false,
      authoritativeSource: null,
    },
    valueType: "json",
    category: "pricing_policy",
    label: "Rekonsiliasi Baseline Tarif Standar 8 Layanan & Kurir",
    description:
      "Penetapan 1 baseline tarif standar resmi menggantikan angka berbeda lintas modul.",
    approvalStatus: "PENDING_APPROVAL",
    conflictNotes:
      "Konflik 5 sumber nominal berbeda: CANONICAL_SERVICE_DEFINITIONS (serviceRegistry.ts) vs defaultTemplates.ts vs biaya_layanan seed (25rb) vs BiayaLayanan draft (30rb/0.5x/0.6x) vs FinanceAddPage fallback (150rb) vs Public fallback (250rb/50rb).",
  },
];

const CANONICAL_REGIONAL_TAX_RULES_SEED: ReadonlyArray<
  Omit<SamsatRegionalTaxRuleRecord, "version" | "updatedBy" | "updatedAt">
> = [
  {
    id: "RULE-JABAR-ALL-DEFAULT",
    kodeProvinsi: "32",
    namaProvinsi: "Jawa Barat",
    samsatId: null,
    vehicleType: "ALL",
    serviceSlug: "ALL",
    pkbSplitRatio: null,
    pkbBaruMultiplier: null,
    opsenPkbMultiplier: null,
    opsenBbnkbMultiplier: null,
    bbn2NjkbRate: null,
    bbn2PkbFallbackRatio: null,
    isBbn2ExemptDefault: null,
    overdueMonthOffset: null,
    graceDays: null,
    roundUpPartialMonth: true,
    swdklljBbnFeeSplit: null,
    approvalStatus: "PENDING_APPROVAL",
    conflictNotes:
      "Konflik Jawa Barat: estimationEngine.ts memakai split 0.6*1.2 bertahap vs formulaBuilder.ts 0.72 langsung; Opsen 0.4*1.2 (0.48) vs seed.ts 0.66; BBN Mobil Jabar monthOffset +1; SWDKLLJ BBN non-Jabar rawSwd-1; BBN 1% NJKB vs 2/3 PKB. Setujui nilai resmi per kolom di sini.",
    isActive: true,
  },
  {
    id: "RULE-DKI-ALL-DEFAULT",
    kodeProvinsi: "31",
    namaProvinsi: "DKI Jakarta",
    samsatId: null,
    vehicleType: "ALL",
    serviceSlug: "ALL",
    pkbSplitRatio: null,
    pkbBaruMultiplier: null,
    opsenPkbMultiplier: null,
    opsenBbnkbMultiplier: null,
    bbn2NjkbRate: null,
    bbn2PkbFallbackRatio: null,
    isBbn2ExemptDefault: null,
    overdueMonthOffset: null,
    graceDays: null,
    roundUpPartialMonth: true,
    swdklljBbnFeeSplit: null,
    approvalStatus: "PENDING_APPROVAL",
    conflictNotes:
      "Menunggu persetujuan resmi: Opsen DKI Jakarta (formulaBuilder mengembalikan 0 luar Jabar), overdue monthOffset Motor (+5 Tahunan/5Th, +1 Mutasi AS, +2 Mutasi LD), dan BBN2 exempt default.",
    isActive: true,
  },
  {
    id: "RULE-NASIONAL-LUAR-JABAR",
    kodeProvinsi: "*",
    namaProvinsi: "Nasional / Luar Jawa Barat",
    samsatId: null,
    vehicleType: "ALL",
    serviceSlug: "ALL",
    pkbSplitRatio: null,
    pkbBaruMultiplier: null,
    opsenPkbMultiplier: null,
    opsenBbnkbMultiplier: null,
    bbn2NjkbRate: null,
    bbn2PkbFallbackRatio: null,
    isBbn2ExemptDefault: null,
    overdueMonthOffset: null,
    graceDays: null,
    roundUpPartialMonth: true,
    swdklljBbnFeeSplit: null,
    approvalStatus: "PENDING_APPROVAL",
    conflictNotes:
      "Menunggu persetujuan resmi: Aturan Nasional luar Jawa Barat (non-Opsen vs Opsen 0.66, BBN2 NJKB 1% / 2/3 PKB, grace days 0 vs toleransi daerah, rawSwd - 1).",
    isActive: true,
  },
];

const _ensuredSsotDbs = new WeakSet<DatabaseSync>();

function hasColumn(targetDb: DatabaseSync, table: string, column: string): boolean {
  const cols = targetDb.prepare(`PRAGMA table_info(${table})`).all() as { name: string }[];
  return cols.some((c) => c.name === column);
}

function tableExists(targetDb: DatabaseSync, tableName: string): boolean {
  const row = targetDb
    .prepare("SELECT name FROM sqlite_master WHERE type = 'table' AND name = ?")
    .get(tableName) as { name?: string } | undefined;
  return Boolean(row?.name);
}

/**
 * Pure idempotent SSOT seed & baseline backfill (DML ONLY — zero DDL).
 * Schema provisioning is handled strictly by canonical migrations:
 * `2026-11-20-001-phase2g-ssot-foundation` -> `2026-12-02-004-opsen-bbnkb-multiplier`.
 */
export function seedSsotBaselineData(targetDb: DatabaseSync): void {
  runInTransaction(() => {
    // 1. Backfill `services` unambiguous template & SLA columns only where NULL
    if (
      tableExists(targetDb, "services") &&
      hasColumn(targetDb, "services", "estimasi_hari_min") &&
      hasColumn(targetDb, "services", "estimation_template_r4_id")
    ) {
      const svcRows = targetDb
        .prepare(
          "SELECT id, kode_layanan, nama_layanan, estimasi_hari_min, estimasi_hari_max, estimasi_durasi_label, estimation_template_r4_id, estimation_template_r2_id FROM services"
        )
        .all() as any[];

      const updateSvcSsotStmt = targetDb.prepare(`
        UPDATE services
        SET estimasi_hari_min = COALESCE(estimasi_hari_min, ?),
            estimasi_hari_max = COALESCE(estimasi_hari_max, ?),
            estimasi_durasi_label = COALESCE(estimasi_durasi_label, ?),
            estimation_template_r4_id = COALESCE(estimation_template_r4_id, ?),
            estimation_template_r2_id = COALESCE(estimation_template_r2_id, ?)
        WHERE id = ?
      `);

      for (const row of svcRows) {
        const def = DEFAULT_ESTIMATION_SLA_BY_SERVICE_ID[row.id] || getDefaultServiceSla(row.id, row.nama_layanan);
        if (def) {
          const needsUpdate =
            row.estimasi_hari_min == null ||
            row.estimasi_hari_max == null ||
            row.estimasi_durasi_label == null ||
            (def.templateR4Id && row.estimation_template_r4_id == null) ||
            (def.templateR2Id && row.estimation_template_r2_id == null);
          if (needsUpdate) {
            updateSvcSsotStmt.run(
              def.estimasiHariMin,
              def.estimasiHariMax,
              def.estimasiDurasiLabel,
              def.templateR4Id,
              def.templateR2Id,
              row.id
            );
          }
        }
      }
    }

    // 2. Backfill quarantine flag & legacy payment exemption flag cleanly without dropping historical records
    if (tableExists(targetDb, "finance_invoices") && hasColumn(targetDb, "finance_invoices", "is_quarantined")) {
      targetDb.exec(`
        UPDATE finance_invoices
        SET is_quarantined = 1,
            quarantine_reason = COALESCE(quarantine_reason, 'Karantina otomatis anomali baseline INV-1026-080 / >= 5 Miliar')
        WHERE is_quarantined = 0
          AND (
            UPPER(COALESCE(invoice_no, '')) = 'INV-1026-080'
            OR UPPER(COALESCE(order_no, '')) = 'ORD-1026-080'
            OR COALESCE(total_tagihan, 0) >= 5000000000
          );
      `);
    }

    if (tableExists(targetDb, "invoice_payments") && hasColumn(targetDb, "invoice_payments", "is_legacy_exempt")) {
      const hasPmSnap = hasColumn(targetDb, "invoice_payments", "payment_method_snapshot");
      const hasMetodeId = hasColumn(targetDb, "invoice_payments", "metode_pembayaran_id");
      const snapCond = hasPmSnap ? "TRIM(COALESCE(payment_method_snapshot, '')) = ''" : "1=1";
      const metodeCond = hasMetodeId ? "TRIM(COALESCE(metode_pembayaran_id, '')) = ''" : "1=1";
      targetDb.exec(`
        UPDATE invoice_payments
        SET is_legacy_exempt = 1
        WHERE is_legacy_exempt = 0
          AND id <= 7
          AND ${snapCond}
          AND ${metodeCond};
      `);
    }

    // 3. Seed system_settings via INSERT OR IGNORE (preserves any SPV edits!)
    if (tableExists(targetDb, "system_settings")) {
      const insertSetting = targetDb.prepare(`
        INSERT OR IGNORE INTO system_settings (
          key, value_json, value_type, category, label, description, approval_status, conflict_notes, is_active, version, updated_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, 1, 1, datetime('now'))
      `);
      for (const s of CANONICAL_SYSTEM_SETTINGS_SEED) {
        insertSetting.run(
          s.key,
          JSON.stringify(s.value),
          s.valueType,
          s.category,
          s.label,
          s.description,
          s.approvalStatus,
          s.conflictNotes
        );
      }
    }

    // 4. Seed regional tax rules via INSERT OR IGNORE (schema-agnostic baseline columns; opsen_bbnkb_multiplier defaults NULL)
    if (tableExists(targetDb, "samsat_regional_tax_rules")) {
      const insertRule = targetDb.prepare(`
        INSERT OR IGNORE INTO samsat_regional_tax_rules (
          id, kode_provinsi, nama_provinsi, samsat_id, vehicle_type, service_slug,
          pkb_split_ratio, pkb_baru_multiplier, opsen_pkb_multiplier,
          bbn2_njkb_rate, bbn2_pkb_fallback_ratio, is_bbn2_exempt_default,
          overdue_month_offset, grace_days, round_up_partial_month, swdkllj_bbn_fee_split,
          approval_status, conflict_notes, is_active, version, updated_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 1, datetime('now'))
      `);
      for (const r of CANONICAL_REGIONAL_TAX_RULES_SEED) {
        insertRule.run(
          r.id,
          r.kodeProvinsi,
          r.namaProvinsi,
          r.samsatId,
          r.vehicleType,
          r.serviceSlug,
          r.pkbSplitRatio,
          r.pkbBaruMultiplier,
          r.opsenPkbMultiplier,
          r.bbn2NjkbRate,
          r.bbn2PkbFallbackRatio,
          r.isBbn2ExemptDefault === null ? null : r.isBbn2ExemptDefault ? 1 : 0,
          r.overdueMonthOffset,
          r.graceDays,
          r.roundUpPartialMonth ? 1 : 0,
          r.swdklljBbnFeeSplit,
          r.approvalStatus,
          r.conflictNotes,
          r.isActive ? 1 : 0
        );
      }
    }
  }, targetDb);
}

/**
 * Compatibility facade delegating schema creation to canonical SSOT migrations
 * (`schema_migrations`) followed by pure idempotent seeding (`seedSsotBaselineData`).
 * Contains ZERO unrecorded DDL.
 */
export function ensurePhase2gSsotSchemaAndSeed(targetDb: DatabaseSync): void {
  runCanonicalSsotMigrations(targetDb, {
    allowOperationalWrite: isOperationalWriteAllowed(),
  });
  seedSsotBaselineData(targetDb);
}

function mapSystemSettingRow(row: any): SystemSettingRecord {
  let parsed: any = row.value_json;
  try {
    parsed = JSON.parse(row.value_json);
  } catch {
    parsed = row.value_json;
  }
  const approvalStatus: SsotApprovalStatus =
    row.approval_status === "PENDING_APPROVAL" ? "PENDING_APPROVAL" : "APPROVED";

  let isConfigured = true;
  if (approvalStatus !== "APPROVED") {
    isConfigured = false;
  } else if (parsed === null || parsed === undefined || parsed === "") {
    isConfigured = false;
  } else if (typeof parsed === "object" && parsed !== null && "configured" in parsed) {
    isConfigured = Boolean(parsed.configured);
  }

  return {
    key: String(row.key),
    value: parsed,
    valueJson: String(row.value_json),
    valueType: (row.value_type || "json") as SsotValueType,
    category: String(row.category || "general"),
    label: String(row.label || row.key),
    description: String(row.description || ""),
    approvalStatus,
    conflictNotes: row.conflict_notes ? String(row.conflict_notes) : null,
    isActive: Number(row.is_active) === 1,
    isConfigured,
    version: Number(row.version || 1),
    updatedBy: row.updated_by ? String(row.updated_by) : null,
    updatedAt: String(row.updated_at || ""),
  };
}

function mapRegionalRuleRow(row: any): SamsatRegionalTaxRuleRecord {
  return {
    id: String(row.id),
    kodeProvinsi: row.kode_provinsi ? String(row.kode_provinsi) : null,
    namaProvinsi: String(row.nama_provinsi),
    samsatId: row.samsat_id ? String(row.samsat_id) : null,
    vehicleType: (row.vehicle_type || "ALL") as "ALL" | "Mobil" | "Motor",
    serviceSlug: String(row.service_slug || "ALL"),
    pkbSplitRatio: row.pkb_split_ratio !== null && row.pkb_split_ratio !== undefined ? Number(row.pkb_split_ratio) : null,
    pkbBaruMultiplier:
      row.pkb_baru_multiplier !== null && row.pkb_baru_multiplier !== undefined ? Number(row.pkb_baru_multiplier) : null,
    opsenPkbMultiplier:
      row.opsen_pkb_multiplier !== null && row.opsen_pkb_multiplier !== undefined ? Number(row.opsen_pkb_multiplier) : null,
    opsenBbnkbMultiplier:
      row.opsen_bbnkb_multiplier !== null && row.opsen_bbnkb_multiplier !== undefined ? Number(row.opsen_bbnkb_multiplier) : null,
    bbn2NjkbRate: row.bbn2_njkb_rate !== null && row.bbn2_njkb_rate !== undefined ? Number(row.bbn2_njkb_rate) : null,
    bbn2PkbFallbackRatio:
      row.bbn2_pkb_fallback_ratio !== null && row.bbn2_pkb_fallback_ratio !== undefined
        ? Number(row.bbn2_pkb_fallback_ratio)
        : null,
    isBbn2ExemptDefault:
      row.is_bbn2_exempt_default === null || row.is_bbn2_exempt_default === undefined
        ? null
        : Number(row.is_bbn2_exempt_default) === 1,
    overdueMonthOffset:
      row.overdue_month_offset !== null && row.overdue_month_offset !== undefined
        ? Number(row.overdue_month_offset)
        : null,
    graceDays: row.grace_days !== null && row.grace_days !== undefined ? Number(row.grace_days) : null,
    roundUpPartialMonth: Number(row.round_up_partial_month ?? 1) === 1,
    swdklljBbnFeeSplit:
      row.swdkllj_bbn_fee_split !== null && row.swdkllj_bbn_fee_split !== undefined
        ? Number(row.swdkllj_bbn_fee_split)
        : null,
    approvalStatus: row.approval_status === "APPROVED" ? "APPROVED" : "PENDING_APPROVAL",
    conflictNotes: row.conflict_notes ? String(row.conflict_notes) : null,
    isActive: Number(row.is_active ?? 1) === 1,
    version: Number(row.version || 1),
    updatedBy: row.updated_by ? String(row.updated_by) : null,
    updatedAt: String(row.updated_at || ""),
  };
}

export class DbSystemSettingsRepository {
  private ensureReady(): boolean {
    if (!isDbConnected()) return false;
    try {
      if (!_ensuredSsotDbs.has(db)) {
        const tableRow = db
          .prepare("SELECT name FROM sqlite_master WHERE type = 'table' AND name = 'system_settings'")
          .get() as { name?: string } | undefined;
        if (!tableRow?.name) {
          return false;
        }
        _ensuredSsotDbs.add(db);
      }
      return true;
    } catch {
      return false;
    }
  }

  public getAllSettings(): SystemSettingRecord[] {
    if (!this.ensureReady()) return [];
    const rows = db
      .prepare("SELECT * FROM system_settings ORDER BY category ASC, key ASC")
      .all() as any[];
    return rows.map(mapSystemSettingRow);
  }

  public getSettingByKey(key: string): SystemSettingRecord | null {
    if (!this.ensureReady()) return null;
    const row = db
      .prepare("SELECT * FROM system_settings WHERE key = ?")
      .get(key) as any;
    return row ? mapSystemSettingRow(row) : null;
  }

  public getNumericSetting(key: string): { value: number | null; fromDb: boolean; isConfigured: boolean } {
    const rec = this.getSettingByKey(key);
    if (!rec || !rec.isActive || !rec.isConfigured) {
      return { value: null, fromDb: Boolean(rec), isConfigured: false };
    }
    const num = Number(rec.value);
    if (!Number.isFinite(num)) {
      return { value: null, fromDb: true, isConfigured: false };
    }
    return { value: num, fromDb: true, isConfigured: true };
  }

  public getStringSetting(key: string): { value: string | null; fromDb: boolean; isConfigured: boolean } {
    const rec = this.getSettingByKey(key);
    if (!rec || !rec.isActive || !rec.isConfigured) {
      return { value: null, fromDb: Boolean(rec), isConfigured: false };
    }
    const str = String(rec.value || "").trim();
    return { value: str || null, fromDb: true, isConfigured: Boolean(str) };
  }

  public getPolicySetting<T = Record<string, any>>(key: string): {
    approvalStatus: SsotApprovalStatus;
    isApproved: boolean;
    isConfigured: boolean;
    value: T | null;
    conflictNotes: string | null;
  } {
    const rec = this.getSettingByKey(key);
    if (!rec || !rec.isActive) {
      return {
        approvalStatus: "PENDING_APPROVAL",
        isApproved: false,
        isConfigured: false,
        value: null,
        conflictNotes: rec?.conflictNotes ?? null,
      };
    }
    const valObj = rec.value && typeof rec.value === "object" ? (rec.value as T) : null;
    const isConfigured = Boolean(rec.isConfigured && (valObj ? (valObj as any).configured !== false : true));
    const isApproved = rec.approvalStatus === "APPROVED" && isConfigured;
    return {
      approvalStatus: rec.approvalStatus,
      isApproved,
      isConfigured,
      value: valObj,
      conflictNotes: rec.conflictNotes,
    };
  }

  public upsertSetting(
    key: string,
    payload: {
      value: any;
      approvalStatus?: SsotApprovalStatus;
      conflictNotes?: string | null;
      isActive?: boolean;
    },
    updatedBy: string
  ): SystemSettingRecord | null {
    if (!this.ensureReady()) return null;
    const existing = this.getSettingByKey(key);
    if (!existing) return null;

    const nextValueJson = JSON.stringify(payload.value);
    const nextStatus: SsotApprovalStatus = payload.approvalStatus ?? "APPROVED";
    const nextNotes =
      payload.conflictNotes !== undefined ? payload.conflictNotes : existing.conflictNotes;
    const nextActive = payload.isActive !== undefined ? (payload.isActive ? 1 : 0) : existing.isActive ? 1 : 0;

    db.prepare(`
      UPDATE system_settings
      SET value_json = ?,
          approval_status = ?,
          conflict_notes = ?,
          is_active = ?,
          version = version + 1,
          updated_by = ?,
          updated_at = datetime('now')
      WHERE key = ?
    `).run(nextValueJson, nextStatus, nextNotes, nextActive, updatedBy, key);

    return this.getSettingByKey(key);
  }

  public getAllRegionalRules(): SamsatRegionalTaxRuleRecord[] {
    if (!this.ensureReady()) return [];
    const hasTable = db
      .prepare("SELECT name FROM sqlite_master WHERE type = 'table' AND name = 'samsat_regional_tax_rules'")
      .get();
    if (!hasTable) return [];
    const rows = db
      .prepare("SELECT * FROM samsat_regional_tax_rules ORDER BY nama_provinsi ASC, id ASC")
      .all() as any[];
    return rows.map(mapRegionalRuleRow);
  }

  public getRegionalRuleById(id: string): SamsatRegionalTaxRuleRecord | null {
    if (!this.ensureReady()) return null;
    const row = db
      .prepare("SELECT * FROM samsat_regional_tax_rules WHERE id = ?")
      .get(id) as any;
    return row ? mapRegionalRuleRow(row) : null;
  }

  public resolveApprovedRegionalRule(params: {
    kodeProvinsi?: string | null;
    namaProvinsi?: string | null;
    samsatId?: string | null;
    vehicleType?: "Mobil" | "Motor";
    serviceSlug?: string | null;
  }): SamsatRegionalTaxRuleRecord | null {
    const rules = this.getAllRegionalRules().filter(
      (r) => r.isActive && r.approvalStatus === "APPROVED"
    );
    if (rules.length === 0) return null;

    const normProv = String(params.namaProvinsi || "").trim().toLowerCase();
    const normKode = String(params.kodeProvinsi || "").trim();
    const normSamsat = String(params.samsatId || "").trim();
    const normVeh = params.vehicleType || "Mobil";
    const normSvc = String(params.serviceSlug || "").trim().toLowerCase();

    const candidates = rules.filter((r) => {
      const matchVehicle = r.vehicleType === "ALL" || r.vehicleType === normVeh;
      const matchSvc = r.serviceSlug === "ALL" || r.serviceSlug.toLowerCase() === normSvc;
      if (!matchVehicle || !matchSvc) return false;

      if (r.samsatId && normSamsat && r.samsatId === normSamsat) return true;
      if (r.samsatId) return false;

      if (normKode && r.kodeProvinsi && r.kodeProvinsi === normKode) return true;
      if (normProv && r.namaProvinsi.toLowerCase() === normProv) return true;
      if (r.kodeProvinsi === "*") return true;
      return false;
    });

    if (candidates.length === 0) return null;

    // Specificity sort: exact samsat > exact service > exact vehicle > province match over wildcard
    candidates.sort((a, b) => {
      const score = (r: SamsatRegionalTaxRuleRecord) =>
        (r.samsatId ? 8 : 0) +
        (r.serviceSlug !== "ALL" ? 4 : 0) +
        (r.vehicleType !== "ALL" ? 2 : 0) +
        (r.kodeProvinsi && r.kodeProvinsi !== "*" ? 1 : 0);
      return score(b) - score(a);
    });
    return candidates[0];
  }

  public upsertRegionalRule(
    id: string,
    updates: Partial<{
      pkbSplitRatio: number | null;
      pkbBaruMultiplier: number | null;
      opsenPkbMultiplier: number | null;
      opsenBbnkbMultiplier: number | null;
      bbn2NjkbRate: number | null;
      bbn2PkbFallbackRatio: number | null;
      isBbn2ExemptDefault: boolean | null;
      overdueMonthOffset: number | null;
      graceDays: number | null;
      roundUpPartialMonth: boolean;
      swdklljBbnFeeSplit: number | null;
      approvalStatus: SsotApprovalStatus;
      conflictNotes: string | null;
      isActive: boolean;
    }>,
    updatedBy: string
  ): SamsatRegionalTaxRuleRecord | null {
    const existing = this.getRegionalRuleById(id);
    if (!existing) return null;

    const toNullableReal = (val: number | null | undefined, prev: number | null) =>
      val === undefined ? prev : val === null ? null : Number.isFinite(Number(val)) ? Number(val) : prev;
    const toNullableInt = (val: number | null | undefined, prev: number | null) =>
      val === undefined ? prev : val === null ? null : Number.isFinite(Number(val)) ? Math.round(Number(val)) : prev;

    const nextExempt =
      updates.isBbn2ExemptDefault === undefined
        ? existing.isBbn2ExemptDefault
        : updates.isBbn2ExemptDefault;

    db.prepare(`
      UPDATE samsat_regional_tax_rules
      SET pkb_split_ratio = ?,
          pkb_baru_multiplier = ?,
          opsen_pkb_multiplier = ?,
          opsen_bbnkb_multiplier = ?,
          bbn2_njkb_rate = ?,
          bbn2_pkb_fallback_ratio = ?,
          is_bbn2_exempt_default = ?,
          overdue_month_offset = ?,
          grace_days = ?,
          round_up_partial_month = ?,
          swdkllj_bbn_fee_split = ?,
          approval_status = ?,
          conflict_notes = ?,
          is_active = ?,
          version = version + 1,
          updated_by = ?,
          updated_at = datetime('now')
      WHERE id = ?
    `).run(
      toNullableReal(updates.pkbSplitRatio, existing.pkbSplitRatio),
      toNullableReal(updates.pkbBaruMultiplier, existing.pkbBaruMultiplier),
      toNullableReal(updates.opsenPkbMultiplier, existing.opsenPkbMultiplier),
      toNullableReal(updates.opsenBbnkbMultiplier, existing.opsenBbnkbMultiplier),
      toNullableReal(updates.bbn2NjkbRate, existing.bbn2NjkbRate),
      toNullableReal(updates.bbn2PkbFallbackRatio, existing.bbn2PkbFallbackRatio),
      nextExempt === null ? null : nextExempt ? 1 : 0,
      toNullableInt(updates.overdueMonthOffset, existing.overdueMonthOffset),
      toNullableInt(updates.graceDays, existing.graceDays),
      updates.roundUpPartialMonth !== undefined ? (updates.roundUpPartialMonth ? 1 : 0) : existing.roundUpPartialMonth ? 1 : 0,
      toNullableInt(updates.swdklljBbnFeeSplit, existing.swdklljBbnFeeSplit),
      updates.approvalStatus ?? existing.approvalStatus,
      updates.conflictNotes !== undefined ? updates.conflictNotes : existing.conflictNotes,
      updates.isActive !== undefined ? (updates.isActive ? 1 : 0) : existing.isActive ? 1 : 0,
      updatedBy,
      id
    );

    return this.getRegionalRuleById(id);
  }

  public getSsotDiagnosticsSummary(): {
    samsatNullR2Count: number;
    nullR2Items: Array<{
      id: string;
      namaItem: string;
      kategori: string;
      biayaDasarR4: number;
      biayaDasarR2: number | null;
    }>;
    mutasiTestItems: Array<{
      id: string;
      namaItem: string;
      kategori: string;
      biayaDasar: number;
      biayaDasarR2: number | null;
      isActive: boolean;
      isActiveR2: boolean;
    }>;
    serviceStandards: Array<{
      serviceId: string;
      serviceName: string;
      biayaJasaR2: number;
      biayaJasaR4: number;
      biayaAntarSaja: number;
      biayaJemputSaja: number;
      biayaAntarJemput: number;
    }>;
    legacyTablesPresent: string[];
    legacyTableCounts: Record<string, number>;
    placeholderSamsatCount: number;
    quarantinedInvoicesCount: number;
    legacyExemptPaymentsCount: number;
  } {
    if (!isDbConnected()) {
      return {
        samsatNullR2Count: 0,
        nullR2Items: [],
        mutasiTestItems: [],
        serviceStandards: [],
        legacyTablesPresent: [],
        legacyTableCounts: {},
        placeholderSamsatCount: 0,
        quarantinedInvoicesCount: 0,
        legacyExemptPaymentsCount: 0,
      };
    }

    const nullR2Rows = db
      .prepare(
        "SELECT id, nama_item, kategori, biaya_dasar, biaya_dasar_r2 FROM samsat_pricing WHERE biaya_dasar_r2 IS NULL AND COALESCE(is_active_r2, 1) = 1 ORDER BY kategori ASC, nama_item ASC"
      )
      .all() as Array<{
      id: string;
      nama_item: string;
      kategori: string;
      biaya_dasar: number;
      biaya_dasar_r2: number | null;
    }>;

    const testRows = db
      .prepare(
        "SELECT id, nama_item, kategori, biaya_dasar, biaya_dasar_r2, is_active, is_active_r2 FROM samsat_pricing WHERE LOWER(id) LIKE 'mutasi-tes%' ORDER BY id ASC"
      )
      .all() as Array<{
      id: string;
      nama_item: string;
      kategori: string;
      biaya_dasar: number;
      biaya_dasar_r2: number | null;
      is_active: number;
      is_active_r2: number;
    }>;

    let serviceStandards: Array<{
      serviceId: string;
      serviceName: string;
      biayaJasaR2: number;
      biayaJasaR4: number;
      biayaAntarSaja: number;
      biayaJemputSaja: number;
      biayaAntarJemput: number;
    }> = [];
    try {
      const stdRows = db
        .prepare(
          "SELECT service_id, service_name, biaya_jasa_r2, biaya_jasa_r4, biaya_antar_saja, biaya_jemput_saja, biaya_antar_jemput FROM service_standard_pricing ORDER BY service_name ASC"
        )
        .all() as any[];
      serviceStandards = stdRows.map((s) => ({
        serviceId: String(s.service_id),
        serviceName: String(s.service_name),
        biayaJasaR2: Number(s.biaya_jasa_r2 || 0),
        biayaJasaR4: Number(s.biaya_jasa_r4 || 0),
        biayaAntarSaja: Number(s.biaya_antar_saja || 0),
        biayaJemputSaja: Number(s.biaya_jemput_saja || 0),
        biayaAntarJemput: Number(s.biaya_antar_jemput || 0),
      }));
    } catch {
      // ignore if table absent
    }

    const legacyTables = db
      .prepare(
        "SELECT name FROM sqlite_master WHERE type = 'table' AND name IN ('biaya_layanan', 'harga_dasar_samsat', 'aturan_estimasi') ORDER BY name ASC"
      )
      .all() as Array<{ name: string }>;

    const legacyTableCounts: Record<string, number> = {};
    for (const t of legacyTables) {
      try {
        legacyTableCounts[t.name] = Number(
          (db.prepare(`SELECT COUNT(*) as cnt FROM ${t.name}`).get() as any)?.cnt || 0
        );
      } catch {
        legacyTableCounts[t.name] = 0;
      }
    }

    let placeholderSamsatCount = 0;
    try {
      placeholderSamsatCount = Number(
        (
          db
            .prepare("SELECT COUNT(*) as cnt FROM samsat_offices WHERE id IN ('-', '__STANDARD__')")
            .get() as any
        )?.cnt || 0
      );
    } catch {
      // ignore
    }

    let quarantinedCount = 0;
    let legacyExemptCount = 0;
    try {
      quarantinedCount = Number(
        (db.prepare("SELECT COUNT(*) as cnt FROM finance_invoices WHERE is_quarantined = 1").get() as any)?.cnt || 0
      );
      legacyExemptCount = Number(
        (db.prepare("SELECT COUNT(*) as cnt FROM invoice_payments WHERE is_legacy_exempt = 1").get() as any)?.cnt || 0
      );
    } catch {
      // Optional columns not yet present on unmigrated read-only connection
    }

    return {
      samsatNullR2Count: nullR2Rows.length,
      nullR2Items: nullR2Rows.map((r) => ({
        id: r.id,
        namaItem: r.nama_item,
        kategori: r.kategori,
        biayaDasarR4: Number(r.biaya_dasar || 0),
        biayaDasarR2: r.biaya_dasar_r2 === null || r.biaya_dasar_r2 === undefined ? null : Number(r.biaya_dasar_r2),
      })),
      mutasiTestItems: testRows.map((r) => ({
        id: r.id,
        namaItem: r.nama_item,
        kategori: r.kategori,
        biayaDasar: Number(r.biaya_dasar || 0),
        biayaDasarR2: r.biaya_dasar_r2 === null || r.biaya_dasar_r2 === undefined ? null : Number(r.biaya_dasar_r2),
        isActive: Number(r.is_active) === 1,
        isActiveR2: Number(r.is_active_r2 ?? 1) === 1,
      })),
      serviceStandards,
      legacyTablesPresent: legacyTables.map((t) => t.name),
      legacyTableCounts,
      placeholderSamsatCount,
      quarantinedInvoicesCount: quarantinedCount,
      legacyExemptPaymentsCount: legacyExemptCount,
    };
  }
}

export const dbSystemSettingsRepository = new DbSystemSettingsRepository();
