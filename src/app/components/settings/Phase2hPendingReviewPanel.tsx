/**
 * Unified 7-Group Pending Business Configuration Review Panel (Phase 2H)
 *
 * Displays EVERY pending business configuration conflict transparently with:
 * - Nama & Identifier
 * - Nilai dari seluruh sumber lama (+ nilai DB aktual bila tersedia)
 * - Lokasi asal nilai (file/baris/tabel)
 * - Consumer terdampak
 * - Dampak terhadap kalkulasi / transaksi
 * - Status konfigurasi (PENDING APPROVAL / UNCONFIGURED / APPROVED)
 * - Konflik yang belum diselesaikan
 *
 * Strictly NEVER chooses a value automatically.
 */

import { useState } from "react";
import { Card } from "../ui/card";
import { Badge } from "../ui/badge";
import { Input } from "../ui/input";
import {
  AlertTriangle,
  Database,
  FileWarning,
  Layers,
  Search,
  ShieldAlert,
} from "lucide-react";
import type {
  SamsatRegionalTaxRuleItem,
  SsotActivePaymentMethodSummary,
  SsotDiagnosticsSummary,
  SystemSettingItem,
} from "../../data/systemSettingsStore";

interface Props {
  settings: SystemSettingItem[];
  regionalRules: SamsatRegionalTaxRuleItem[];
  diagnostics: SsotDiagnosticsSummary;
  activePaymentMethods: SsotActivePaymentMethodSummary[];
  onSwitchToApprovalEditor?: () => void;
}

interface PendingReviewItemSpec {
  id: string;
  groupNo: 1 | 2 | 3 | 4 | 5 | 6 | 7;
  groupTitle: string;
  nama: string;
  identifier: string;
  status: string;
  nilaiSumberLama: Array<{ sumber: string; lokasi: string; nilai: string }>;
  consumers: string[];
  dampakKalkulasi: string;
  konflikBelumSelesai: string;
}

const STATIC_REVIEW_ITEMS: PendingReviewItemSpec[] = [
  {
    id: "grp1-service-baselines",
    groupNo: 1,
    groupTitle: "1. Baseline Tarif 8 Layanan & Kurir",
    nama: "Baseline Tarif Jasa Standar & Biaya Kurir Lintas Kanal",
    identifier: "service_baseline_conflict_registry / service_standard_pricing",
    status: "PENDING APPROVAL (Konflik 5 Sumber Nominal)",
    nilaiSumberLama: [
      {
        sumber: "CANONICAL_SERVICE_DEFINITIONS",
        lokasi: "src/domain/pricing/serviceRegistry.ts:28-163,367",
        nilai: "BBN R4/R2 1.2jt/750rb | Mutasi AS 800rb/500rb | Mutasi LD 1.5jt/500rb | Kurir 50rb",
      },
      {
        sumber: "DEFAULT_TEMPLATES (Seed Template)",
        lokasi: "src/domain/estimation/defaultTemplates.ts:12-2599",
        nilai: "BBN R4/R2 750rb/500rb | Tax 1Th 250rb/200rb | 5Th 500rb/300rb",
      },
      {
        sumber: "seed.ts (tabel legacy biaya_layanan)",
        lokasi: "server/src/database/seed.ts:395-403",
        nilai: "Antar Saja / Jemput Saja 25rb | Opsen daerah 0.66 | Layanan 150rb..1.5jt",
      },
      {
        sumber: "BiayaLayanan.tsx & pricingStore.ts Draft",
        lokasi: "src/app/components/BiayaLayanan.tsx:400-439; pricingStore.ts:1067,2146",
        nilai: "Antar/Jemput Saja 30rb | jasaR2 fallback 50% jasaR4 | Khusus 60% | Fallback 250rb/50rb",
      },
      {
        sumber: "FinanceAddPage.tsx Fallback",
        lokasi: "src/app/components/FinanceAddPage.tsx:334,562",
        nilai: "initBiayaJasa = 150rb",
      },
      {
        sumber: "publicPricingEstimator.ts Fallback",
        lokasi: "server/src/utils/publicPricingEstimator.ts:140-175",
        nilai: "Fallback unconfigured: { jasa: 250rb, kurir: 50rb }",
      },
    ],
    consumers: [
      "pricingStore.ts",
      "dbPricingRepository.ts",
      "BiayaLayanan.tsx",
      "FinanceAddPage.tsx",
      "publicPricingEstimator.ts",
    ],
    dampakKalkulasi:
      "Menentukan nilai default saat layanan/Samsat baru ditambahkan atau ketika DB service_standard_pricing belum diisi.",
    konflikBelumSelesai:
      "Belum diputuskan 1 nominal resmi tunggal untuk R2/R4 serta kurir Antar Saja / Jemput Saja / Antar & Jemput.",
  },
  {
    id: "grp2-samsat-r2-null-and-tests",
    groupNo: 2,
    groupTitle: "2. 28 Tarif Mutasi R2 NULL & 3 Item Tes",
    nama: "Komponen Samsat R2 Belum Terkonfigurasi & Item Tes OPDB",
    identifier: "samsat_pricing (biaya_dasar_r2 IS NULL, mutasi-tes*)",
    status: "PENDING APPROVAL (Unconfigured R2 + Data Tes)",
    nilaiSumberLama: [
      {
        sumber: "Tabel DB samsat_pricing (kolom R2)",
        lokasi: "server/data/database.sqlite -> samsat_pricing",
        nilai: "28 komponen memiliki biaya_dasar_r2 = NULL (is_active_r2 = 1) + 3 baris mutasi-tes*",
      },
      {
        sumber: "resolveTariff() Fallback R2 -> R4",
        lokasi: "src/domain/pricing/pricingResolver.ts:67-70",
        nilai: "Jika R2 NULL dan isActiveR2 = 1, berisiko fallback ke biayaDasar (Mobil R4)",
      },
      {
        sumber: "estimationEngine.ts Built-in Fallbacks",
        lokasi: "src/domain/estimation/estimationEngine.ts:481-516",
        nilai: "TARIK_BERKAS 1jt/1.5jt | MUTASI_MASUK_BPKB 1jt/1.5jt | PROSES_DAN_JASA_MUTASI 1.5jt/750rb/500rb",
      },
    ],
    consumers: [
      "BiayaLayanan (Tab D & E)",
      "pricingResolver.ts",
      "BuatOrder.tsx (Motor R2 Mutasi)",
      "publicPricingEstimator.ts",
    ],
    dampakKalkulasi:
      "Order Motor (R2) yang memakai komponen Mutasi tanpa override per-Samsat dapat menampilkan harga Mobil R4 atau status UNCONFIGURED.",
    konflikBelumSelesai:
      "Menunggu input tarif Motor R2 resmi per item serta persetujuan menghapus/menonaktifkan 3 item uji coba (mutasi-tes, mutasi-tes2, mutasi-tes-2).",
  },
  {
    id: "grp3-public-vs-internal-parity",
    groupNo: 3,
    groupTitle: "3. Perbedaan Kalkulasi Public API dan Internal",
    nama: "Kebijakan Parity Rounding, OPSEN PKB, SWDKLLJ & Unconfigured Behavior",
    identifier: "system_settings.public_pricing_policy",
    status: "PENDING APPROVAL (Konflik Kontrak Kanal)",
    nilaiSumberLama: [
      {
        sumber: "Internal Admin (BuatOrder & Simulasi)",
        lokasi: "src/app/components/BuatOrder.tsx:1000; generalRulesHelpers.ts:1817",
        nilai:
          "Rounding SEPARATE_SAMSAT_AND_GRAND | opsenPkb dipisah dari pkb | hard-block UNCONFIGURED_TARIFF | 4 metode kurir | Boleh nominal explicit 0",
      },
      {
        sumber: "Public Customer API",
        lokasi: "server/src/utils/publicPricingEstimator.ts:160-575; publicController.ts:33-36,219-222",
        nilai:
          "Rounding SINGLE_GRAND_TOTAL_INTO_SAMSAT | opsenPkb digabung ke pkb | disableSwdklljWhenOpsenDisabled=true | Fallback 250rb/50rb | Antar Jemput / Datang Langsung saja | Non-R2 dipaksa 'Mobil'",
      },
    ],
    consumers: [
      "GET /api/v1/public/pricing",
      "POST /api/v1/public/orders",
      "BuatOrder.tsx",
      "WorkspaceSimulationPanel.tsx",
      "unifiedEstimator.ts",
    ],
    dampakKalkulasi:
      "Total estimasi & rincian komponen antara kalkulator Website Publik dan Admin Buat Order dapat berbeda ratusan hingga ribuan rupiah.",
    konflikBelumSelesai:
      "Perlu keputusan manajemen: apakah Website Publik disamakan persis dengan Admin (SEPARATE rounding, opsen terpisah, tolak unconfigured) atau mempertahankan perilaku khusus publik.",
  },
  {
    id: "grp4-freebbn-program-samsat",
    groupNo: 4,
    groupTitle: "4. freeBbn dan programSamsat",
    nama: "Kebijakan Penguncian Bebas BBN & Program Pemutihan Pajak",
    identifier: "system_settings.transaction_default_policy",
    status: "PENDING APPROVAL (Terkunci vs Toggleable)",
    nilaiSumberLama: [
      {
        sumber: "BuatOrder.tsx & publicPricingEstimator.ts",
        lokasi: "src/app/components/BuatOrder.tsx:689-692,1395-1399; publicPricingEstimator.ts:373,378",
        nilai: "freeBbn = true (terkunci) & programSamsat = 'NORMAL' (terkunci tanpa kontrol UI)",
      },
      {
        sumber: "BiayaLayanan Simulasi",
        lokasi: "src/app/components/BiayaLayanan.tsx:1140-1143,2954-2957",
        nilai: "programSamsat ('NORMAL' / 'FREE Biaya Denda') & freeBbn (false/true) dapat di-toggle bebas",
      },
    ],
    consumers: ["BuatOrder.tsx", "BiayaLayanan.tsx", "publicPricingEstimator.ts", "estimationEngine.ts"],
    dampakKalkulasi:
      "Mengubah hasil komponen BBN_POKOK (0 vs 1% NJKB / 2/3 PKB) serta DENDA_PKB / DENDA_SWDKLLJ saat pemutihan daerah aktif.",
    konflikBelumSelesai:
      "Apakah operator Buat Order dan API Publik harus diberi kontrol programSamsat / freeBbn sesuai kebijakan provinsi di DB?",
  },
  {
    id: "grp5-regional-tax-bbn-opsen-overdue",
    groupNo: 5,
    groupTitle: "5. Faktor Wilayah, BBN, Opsen & Keterlambatan",
    nama: "Koefisien Pajak Daerah, Offset Bulan Terlambat & Masa Tenggang",
    identifier: "samsat_regional_tax_rules (RULE-JABAR / RULE-DKI / RULE-NASIONAL)",
    status: "PENDING APPROVAL (Struktur DB Siap, Angka Menunggu Approval)",
    nilaiSumberLama: [
      {
        sumber: "estimationEngine.ts (Built-in Handlers)",
        lokasi: "src/domain/estimation/estimationEngine.ts:325-433,645-654",
        nilai:
          "Jabar: 0.6 * 1.2 bertahap + pembulatan 1000 | Opsen Jabar: 0.4 * 1.2 | BBN: 1% NJKB / 2/3 PKB | MonthOffset: Motor +5 / AS +1 / LD +2 / BBN Jabar +1 | rawSwd-1",
      },
      {
        sumber: "formulaBuilder.ts (Formula AST Operands)",
        lokasi: "src/domain/estimation/formulaBuilder.ts:806-809",
        nilai: "faktorWilayahPkbBaru = isJabar ? 0.72 : 1 | faktorWilayahOpsenPkb = isJabar ? 0.48 : 0",
      },
      {
        sumber: "excelDateUtils.ts (Perhitungan Terlambat)",
        lokasi: "src/domain/estimation/excelDateUtils.ts:96,117,125",
        nilai: "hasExtraDays > 0 hari langsung +1 bulan penuh (grace_days = 0)",
      },
      {
        sumber: "seed.ts (biaya_layanan legacy)",
        lokasi: "server/src/database/seed.ts:396-402",
        nilai: "opsen_pkb_daerah = 0.66",
      },
    ],
    consumers: [
      "estimationEngine.ts",
      "formulaBuilder.ts",
      "CalculationExplanationModal.tsx",
      "BuatOrder.tsx",
      "BiayaLayanan.tsx",
      "publicPricingEstimator.ts",
    ],
    dampakKalkulasi:
      "Berpengaruh langsung pada PKB Baru, OPSEN PKB, BBN2 Pokok, SWDKLLJ Tertunggak, dan jumlah bulan denda keterlambatan.",
    konflikBelumSelesai:
      "Perbedaan 0.6*1.2 vs 0.72 AST, Opsen 0.48 vs 0 vs 0.66, dasar hukum BBN2, grace days, serta overdueMonthOffset per provinsi belum disahkan SPV di tabel samsat_regional_tax_rules.",
  },
  {
    id: "grp6-bank-and-company-profile",
    groupNo: 6,
    groupTitle: "6. Rekening dan Profil Perusahaan",
    nama: "Rekening Transfer Tagihan & Identitas Perusahaan Cetak/WhatsApp",
    identifier: "system_settings.company_profile & primary_invoice_payment_method_id",
    status: "PENDING APPROVAL (Konflik Rekening + 3 Alamat/Telp)",
    nilaiSumberLama: [
      {
        sumber: "InvoiceA5Dialog.tsx & FinanceContent.tsx",
        lokasi: "src/app/components/InvoiceA5Dialog.tsx:485-782; FinanceContent.tsx:1288-1300,3063-3075",
        nilai:
          "Bank BCA: 7175095764 a/n ANISA SUSANTI | Jl. Muara Beres No.06, Sukahati, Kec. Cibinong, Bogor | 0812-1980-1888",
      },
      {
        sumber: "InvoiceDialog.tsx & AuditLog.tsx (Modal Preview)",
        lokasi: "src/app/components/InvoiceDialog.tsx:53-57,164; AuditLog.tsx:599-640",
        nilai:
          "SUN 89 BIRO JASA | BCA 7175095764 a/n ANISA SUSANTI | Jl. Raya Sukahati No. 6, Kel. Sukahati, Kec. Cibinong-Bogor | Tel: 021-83715981",
      },
      {
        sumber: "KwitansiA5Dialog, VoucherRefundDialog, documentSvgGenerator",
        lokasi: "KwitansiA5Dialog.tsx:202-209; VoucherRefundDialog.tsx:188-195; documentSvgGenerator.ts:26-89",
        nilai: "BIRO JASA SUN89 | Jl. Raya Sukahati No. 6 Cibinong | WA: 0812-3456-7890",
      },
      {
        sumber: "Master payment_methods DB / seed.ts",
        lokasi: "server/src/database/seed.ts:536-539 & tabel payment_methods",
        nilai: "pm-bca: BCA 772-019-2831 a/n PT Biro Jasa SUN89 Abadi (dan rekening aktif di DB)",
      },
    ],
    consumers: [
      "InvoiceA5Dialog.tsx",
      "InvoiceDialog.tsx",
      "KwitansiA5Dialog.tsx",
      "VoucherRefundDialog.tsx",
      "DetailOrderPrintDialog.tsx",
      "OrderHistoryDocumentDialog.tsx",
      "FinanceContent.tsx",
      "AuditLog.tsx",
    ],
    dampakKalkulasi:
      "Tidak mengubah nominal kalkulasi, namun sangat kritikal karena menentukan nomor rekening transfer dan alamat resmi pada faktur serta WhatsApp ke pelanggan.",
    konflikBelumSelesai:
      "Terdapat 3 versi alamat/nomor telepon serta konflik BCA 7175095764 ANISA SUSANTI vs master payment_methods DB.",
  },
  {
    id: "grp7-anomaly-placeholder-legacy",
    groupNo: 7,
    groupTitle: "7. Data Anomali, Placeholder Samsat & Tabel Legacy",
    nama: "Anomali Finansial Historis, Sentinel Samsat '-', & 3 Tabel Legacy",
    identifier: "finance_invoices.is_quarantined / invoice_payments.is_legacy_exempt / samsat_offices('-') / 3 legacy tables",
    status: "PENDING APPROVAL (Transisi Aman — Jangan Hapus Data)",
    nilaiSumberLama: [
      {
        sumber: "Karantina Anomali & Pengecualian Historis",
        lokasi: "dbFinanceRepository.ts:344-354; labaRugiCanonical.ts:165-171; financeService.ts:1197-1201",
        nilai: "INV-1026-080 / ORD-1026-080 / >= 5 Miliar | invoice_payments.id <= 7 tanpa snapshot",
      },
      {
        sumber: "Sentinel Samsat Placeholder",
        lokasi: "server/src/database/seed.ts:242-246; orderService.ts",
        nilai: "samsat_offices.id = '-' ('Bukan Layanan Mutasi') / '__STANDARD__'",
      },
      {
        sumber: "3 Tabel SQLite Legacy Non-Aktif",
        lokasi: "server/src/database/schema.ts:500-556; seed.ts:321-411; transactionResetService.ts:64-69",
        nilai: "biaya_layanan, harga_dasar_samsat, aturan_estimasi (hanya di DDL/seed/reset, nol reader aktif)",
      },
    ],
    consumers: [
      "dbFinanceRepository.ts",
      "financeService.ts",
      "LabaRugiStatementView.tsx",
      "orderService.ts",
      "transactionResetService.ts",
    ],
    dampakKalkulasi:
      "Mencegah tagihan anomali Rp 5 Miliar merusak laporan Laba Rugi; menjaga kompatibilitas order/payment historis sebelum migrasi DB penuh.",
    konflikBelumSelesai:
      "Menunggu otorisasi migrasi flag karantina ke OPDB, keputusan menonaktifkan sentinel '-', serta persetujuan eksplisit sebelum DROP TABLE 3 tabel legacy.",
  },
];

export function Phase2hPendingReviewPanel({
  settings,
  regionalRules,
  diagnostics,
  activePaymentMethods,
  onSwitchToApprovalEditor,
}: Props) {
  const [groupFilter, setGroupFilter] = useState<string>("ALL");
  const [search, setSearch] = useState("");
  const [showAllNullR2, setShowAllNullR2] = useState(false);

  const visibleItems = STATIC_REVIEW_ITEMS.filter((item) => {
    if (groupFilter !== "ALL" && String(item.groupNo) !== groupFilter) return false;
    if (search.trim()) {
      const q = search.toLowerCase();
      const hay = [
        item.groupTitle,
        item.nama,
        item.identifier,
        item.konflikBelumSelesai,
        item.dampakKalkulasi,
        item.consumers.join(" "),
        item.nilaiSumberLama.map((s) => `${s.sumber} ${s.lokasi} ${s.nilai}`).join(" "),
      ]
        .join(" ")
        .toLowerCase();
      if (!hay.includes(q)) return false;
    }
    return true;
  });

  const pendingSettingsCount = settings.filter((s) => s.approvalStatus === "PENDING_APPROVAL").length;
  const pendingRulesCount = regionalRules.filter((r) => r.approvalStatus === "PENDING_APPROVAL").length;

  return (
    <div className="space-y-4">
      {/* Header Summary */}
      <Card className="p-4 border border-amber-500/40 bg-amber-500/5 rounded-xl space-y-3">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="flex items-start gap-2.5">
            <ShieldAlert className="w-5 h-5 text-amber-600 dark:text-amber-400 shrink-0 mt-0.5" />
            <div>
              <h4 className="text-sm font-bold text-foreground">
                Audit Tujuh Kelompok Konfigurasi Bisnis Pending (Phase 2H)
              </h4>
              <p className="text-xs text-muted-foreground mt-0.5 leading-relaxed">
                Seluruh perbedaan sumber lama ditampilkan apa adanya untuk tinjauan SPV/Pemilik sebelum penetapan nilai tunggal.{" "}
                <strong>Tidak ada nilai konflik yang dipilih otomatis.</strong>
              </p>
            </div>
          </div>
          {onSwitchToApprovalEditor && (
            <button
              type="button"
              onClick={onSwitchToApprovalEditor}
              className="px-3 py-1.5 rounded-md text-xs font-medium bg-primary text-primary-foreground hover:opacity-90 transition cursor-pointer shrink-0"
            >
              Buka Editor Persetujuan SSOT →
            </button>
          )}
        </div>

        <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 text-xs">
          <div className="p-2.5 rounded-md bg-card border border-border/70">
            <div className="text-[11px] text-muted-foreground">Settings Pending DB</div>
            <div className="text-sm font-bold text-amber-700 dark:text-amber-400">
              {pendingSettingsCount} Konfigurasi
            </div>
          </div>
          <div className="p-2.5 rounded-md bg-card border border-border/70">
            <div className="text-[11px] text-muted-foreground">Aturan Wilayah Pending</div>
            <div className="text-sm font-bold text-amber-700 dark:text-amber-400">
              {pendingRulesCount} Provinsi/Scope
            </div>
          </div>
          <div className="p-2.5 rounded-md bg-card border border-border/70">
            <div className="text-[11px] text-muted-foreground">Tarif Samsat R2 = NULL</div>
            <div className="text-sm font-bold text-foreground">
              {diagnostics.samsatNullR2Count} Item (+{diagnostics.mutasiTestItems.length} tes)
            </div>
          </div>
          <div className="p-2.5 rounded-md bg-card border border-border/70">
            <div className="text-[11px] text-muted-foreground">Tabel Legacy Aktif</div>
            <div className="text-sm font-bold text-foreground">
              {diagnostics.legacyTablesPresent.length} Tabel
            </div>
          </div>
        </div>

        {/* Filter & Search Bar */}
        <div className="flex flex-col sm:flex-row gap-2 pt-1">
          <div className="relative flex-1">
            <Search className="w-3.5 h-3.5 text-muted-foreground absolute left-2.5 top-1/2 -translate-y-1/2" />
            <Input
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Cari nama, identifier, file asal, consumer, atau konflik..."
              className="h-8 pl-8 text-xs bg-background"
            />
          </div>
          <div className="flex flex-wrap gap-1">
            {["ALL", "1", "2", "3", "4", "5", "6", "7"].map((g) => (
              <button
                key={g}
                type="button"
                onClick={() => setGroupFilter(g)}
                className={`px-2.5 py-1 rounded text-[11px] font-medium border cursor-pointer transition ${
                  groupFilter === g
                    ? "bg-primary text-primary-foreground border-primary"
                    : "bg-background text-muted-foreground border-border hover:bg-muted"
                }`}
              >
                {g === "ALL" ? "Semua (7)" : `Kel. ${g}`}
              </button>
            ))}
          </div>
        </div>
      </Card>

      {/* 7-Group Structured Review Cards */}
      <div className="space-y-4">
        {visibleItems.map((item) => (
          <Card
            key={item.id}
            data-pending-group={item.groupNo}
            className="p-4 border border-border/80 bg-card rounded-xl space-y-3"
          >
            <div className="flex flex-wrap items-start justify-between gap-2 border-b border-border/50 pb-2.5">
              <div>
                <div className="flex items-center gap-2 flex-wrap">
                  <Badge variant="outline" className="text-[10px] font-semibold">
                    {item.groupTitle}
                  </Badge>
                  <Badge
                    variant="outline"
                    className="text-[10px] bg-amber-500/15 text-amber-800 dark:text-amber-300 border-amber-500/40"
                  >
                    {item.status}
                  </Badge>
                </div>
                <h5 className="text-sm font-bold text-foreground mt-1.5">{item.nama}</h5>
                <p className="text-[11px] font-mono text-muted-foreground">{item.identifier}</p>
              </div>
            </div>

            {/* Sumber Lama & Lokasi Asal */}
            <div className="space-y-1.5">
              <div className="text-[11px] font-semibold text-foreground flex items-center gap-1.5">
                <Layers className="w-3.5 h-3.5 text-primary" />
                <span>Nilai dari Seluruh Sumber Lama & Lokasi Asal</span>
              </div>
              <div className="space-y-1.5">
                {item.nilaiSumberLama.map((src, idx) => (
                  <div
                    key={idx}
                    className="p-2.5 rounded-md bg-secondary/20 border border-border/60 text-xs grid grid-cols-1 md:grid-cols-12 gap-2"
                  >
                    <div className="md:col-span-4">
                      <div className="font-semibold text-foreground">{src.sumber}</div>
                      <div className="text-[10px] font-mono text-muted-foreground break-all">
                        {src.lokasi}
                      </div>
                    </div>
                    <div className="md:col-span-8 text-foreground font-mono text-[11px] leading-relaxed">
                      {src.nilai}
                    </div>
                  </div>
                ))}
              </div>
            </div>

            {/* Metadata: Consumer, Dampak, Konflik */}
            <div className="grid grid-cols-1 md:grid-cols-2 gap-3 text-xs pt-1">
              <div className="p-2.5 rounded-md bg-secondary/10 border border-border/50 space-y-1">
                <span className="font-semibold text-muted-foreground block text-[11px]">
                  Consumer Terdampak
                </span>
                <div className="flex flex-wrap gap-1">
                  {item.consumers.map((c) => (
                    <Badge key={c} variant="secondary" className="text-[10px] font-mono">
                      {c}
                    </Badge>
                  ))}
                </div>
              </div>
              <div className="p-2.5 rounded-md bg-secondary/10 border border-border/50 space-y-1">
                <span className="font-semibold text-muted-foreground block text-[11px]">
                  Dampak terhadap Kalkulasi / Transaksi
                </span>
                <p className="text-[11px] text-foreground leading-relaxed">{item.dampakKalkulasi}</p>
              </div>
            </div>

            <div className="p-2.5 rounded-md bg-amber-500/10 border border-amber-500/30 text-[11px] text-amber-900 dark:text-amber-300 flex items-start gap-2">
              <AlertTriangle className="w-3.5 h-3.5 shrink-0 mt-0.5" />
              <div>
                <span className="font-semibold">Konflik Belum Diselesaikan: </span>
                <span>{item.konflikBelumSelesai}</span>
              </div>
            </div>

            {/* Live DB Evidence Injections per Group */}
            {item.groupNo === 1 && diagnostics.serviceStandards.length > 0 && (
              <div className="pt-2 border-t border-border/50 space-y-1.5">
                <div className="text-[11px] font-semibold text-foreground flex items-center gap-1.5">
                  <Database className="w-3.5 h-3.5 text-emerald-600" />
                  <span>Data DB Aktual Saat Ini (`service_standard_pricing` — {diagnostics.serviceStandards.length} baris)</span>
                </div>
                <div className="overflow-x-auto rounded border border-border/60">
                  <table className="w-full text-[11px] text-left">
                    <thead className="bg-muted/50 text-muted-foreground">
                      <tr>
                        <th className="px-2 py-1.5">Layanan</th>
                        <th className="px-2 py-1.5 text-right">Jasa R2</th>
                        <th className="px-2 py-1.5 text-right">Jasa R4</th>
                        <th className="px-2 py-1.5 text-right">Antar Saja</th>
                        <th className="px-2 py-1.5 text-right">Jemput Saja</th>
                        <th className="px-2 py-1.5 text-right">Antar &amp; Jemput</th>
                      </tr>
                    </thead>
                    <tbody>
                      {diagnostics.serviceStandards.map((std) => (
                        <tr key={std.serviceId} className="border-t border-border/40 font-mono">
                          <td className="px-2 py-1 font-sans font-medium">{std.serviceName}</td>
                          <td className="px-2 py-1 text-right">Rp {std.biayaJasaR2.toLocaleString("id-ID")}</td>
                          <td className="px-2 py-1 text-right">Rp {std.biayaJasaR4.toLocaleString("id-ID")}</td>
                          <td className="px-2 py-1 text-right">Rp {std.biayaAntarSaja.toLocaleString("id-ID")}</td>
                          <td className="px-2 py-1 text-right">Rp {std.biayaJemputSaja.toLocaleString("id-ID")}</td>
                          <td className="px-2 py-1 text-right">Rp {std.biayaAntarJemput.toLocaleString("id-ID")}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
            )}

            {item.groupNo === 2 && (
              <div className="pt-2 border-t border-border/50 space-y-2">
                {diagnostics.nullR2Items.length > 0 && (
                  <div className="space-y-1">
                    <div className="flex items-center justify-between">
                      <span className="text-[11px] font-semibold text-foreground">
                        Daftar Komponen `samsat_pricing` dengan `biaya_dasar_r2 = NULL` ({diagnostics.nullR2Items.length} item)
                      </span>
                      {diagnostics.nullR2Items.length > 6 && (
                        <button
                          type="button"
                          onClick={() => setShowAllNullR2((v) => !v)}
                          className="text-[11px] text-primary hover:underline cursor-pointer"
                        >
                          {showAllNullR2 ? "Ringkas (6 item)" : `Lihat Semua (${diagnostics.nullR2Items.length})`}
                        </button>
                      )}
                    </div>
                    <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-1.5">
                      {(showAllNullR2 ? diagnostics.nullR2Items : diagnostics.nullR2Items.slice(0, 6)).map((r2) => (
                        <div
                          key={r2.id}
                          className="px-2.5 py-1.5 rounded border border-border/60 bg-secondary/15 text-[11px] flex items-center justify-between gap-2"
                        >
                          <div className="min-w-0">
                            <div className="font-medium truncate">{r2.namaItem}</div>
                            <div className="font-mono text-[10px] text-muted-foreground truncate">
                              {r2.id} · R4: Rp {r2.biayaDasarR4.toLocaleString("id-ID")}
                            </div>
                          </div>
                          <Badge variant="outline" className="text-[9px] shrink-0 text-rose-700 border-rose-500/30">
                            R2=NULL
                          </Badge>
                        </div>
                      ))}
                    </div>
                  </div>
                )}

                {diagnostics.mutasiTestItems.length > 0 && (
                  <div className="space-y-1">
                    <span className="text-[11px] font-semibold text-foreground block">
                      Item Tes Ditemukan (`mutasi-tes*`: {diagnostics.mutasiTestItems.length} baris)
                    </span>
                    <div className="flex flex-wrap gap-1.5">
                      {diagnostics.mutasiTestItems.map((mt) => (
                        <Badge key={mt.id} variant="outline" className="text-[10px] font-mono">
                          {mt.id} ({mt.namaItem}) · R4:{mt.biayaDasar} · R2:{mt.biayaDasarR2 ?? "NULL"} · {mt.isActive ? "Aktif" : "Nonaktif"}
                        </Badge>
                      ))}
                    </div>
                  </div>
                )}
              </div>
            )}

            {item.groupNo === 6 && activePaymentMethods.length > 0 && (
              <div className="pt-2 border-t border-border/50 space-y-1">
                <span className="text-[11px] font-semibold text-foreground block">
                  Rekening Aktif Tersedia pada DB `payment_methods` ({activePaymentMethods.length} akun)
                </span>
                <div className="flex flex-wrap gap-1.5">
                  {activePaymentMethods.map((pm) => (
                    <Badge key={pm.id} variant="outline" className="text-[10px] font-mono">
                      [{pm.id}] {pm.namaBank || pm.namaMetode} {pm.nomorRekening || "-"} {pm.atasNama ? `a/n ${pm.atasNama}` : ""}
                    </Badge>
                  ))}
                </div>
              </div>
            )}

            {item.groupNo === 7 && (
              <div className="pt-2 border-t border-border/50 flex flex-wrap gap-2 text-[11px]">
                <Badge variant="outline" className="font-mono">
                  <FileWarning className="w-3 h-3 mr-1" />
                  Placeholder Samsat: {diagnostics.placeholderSamsatCount} baris
                </Badge>
                <Badge variant="outline" className="font-mono">
                  Karantina Flag DB: {diagnostics.quarantinedInvoicesCount} invoice
                </Badge>
                <Badge variant="outline" className="font-mono">
                  Legacy Exempt DB: {diagnostics.legacyExemptPaymentsCount} payment
                </Badge>
                {Object.entries(diagnostics.legacyTableCounts || {}).map(([tbl, cnt]) => (
                  <Badge key={tbl} variant="secondary" className="font-mono">
                    {tbl}: {cnt} baris
                  </Badge>
                ))}
              </div>
            )}
          </Card>
        ))}
      </div>
    </div>
  );
}
