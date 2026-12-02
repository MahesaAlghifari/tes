import React from "react";
import { Column } from "../components/EnhancedTableWithDialogs";
import { FieldConfig } from "../components/FinanceAddPage";
import { FinanceStatusBadge } from "../components/ui/badge";
import {
  extractPenjualanPaymentDisplay,
  formatDateDDMMYYYY,
  formatPenjualanPaymentSummary,
  formatRupiah,
  PenjualanPaymentCell,
  PenjualanPaymentDirectionCell,
  PlainTextStatus,
} from "../utils/financeFormatters";
import type { OperationalOrder } from "../../domain/order/types";
import type { InvoiceBillingRecord, PenjualanContractCategory } from "../../domain/finance/types";
import { pricingStore } from "./pricingStore";
import { paymentMethodStore } from "./paymentMethodStore";
import {
  extractActivePendingPaymentRecords,
  formatPaymentMethodDisplayLabel,
  isCashPaymentString,
  resolvePendingPaymentAmount,
} from "../../domain/finance/paymentMethodCanonical";
import { resolveCanonicalInvoiceProfitAndHold } from "../../domain/finance/canonicalProfitEngine";

/**
 * EXACT DATA PENJUALAN COLUMN CONTRACT (Requirements 11 & 12)
 * Schema definition - strictly preserved without alterations, translations, abbreviations, or reordering.
 */

/**
 * CANONICAL UNIFIED DATA PENJUALAN COLUMN CONTRACT (31 Columns)
 * Ordered logically: Identitas Transaksi -> Customer & Kendaraan -> Pengurusan -> Status -> Finansial (Masuk, Keluar, Profit) -> Dokumentasi & Catatan.
 */
export const CANONICAL_PENJUALAN_COLUMNS_CONTRACT = [
  // 1. Identitas Transaksi
  "Nomor Order",
  "No Invoice",
  "Tanggal Masuk Berkas",
  // 2. Customer & Kendaraan
  "Nama Customer",
  "Nama Pemilik (STNK/BPKB)",
  "Plat No",
  "R4 / R2",
  // 3. Informasi Pengurusan & Wilayah
  "Jenis Pengurusan",
  "Samsat Asal",
  "Samsat Tujuan",
  // 4. Status
  "Status Pengerjaan",
  "Status Pembayaran",
  // 5. Informasi Finansial (Kas Masuk -> Kas Keluar -> Rincian Biaya & Profit)
  "Skema Pembayaran",
  "Total Tagihan Konsumen",
  "Uang Masuk dari Konsumen",
  "Sisa Tagihan",
  "Metode Pembayaran Masuk",
  "Tanggal Uang Masuk",
  "Biaya Pokok Samsat",
  "Metode Pembayaran Keluar",
  "Tanggal Uang Keluar",
  "Biaya Jasa",
  "Biaya Antar Jemput",
  "Biaya Lainnya",
  "Profit",
  // 6. Dokumentasi & Catatan
  "Tanda Terima",
  "Nomor Tanda Terima",
  "Dokumen BPKB",
  "Keterangan Dokumen BPKB",
  "TTB BPKB",
  "Keterangan",
] as const;

// Backward-compatible aliases for legacy imports
export const MUTASI_LD_COLUMNS_CONTRACT = CANONICAL_PENJUALAN_COLUMNS_CONTRACT;
export const MUTASI_AS_COLUMNS_CONTRACT = CANONICAL_PENJUALAN_COLUMNS_CONTRACT;
export const BBN_COLUMNS_CONTRACT = CANONICAL_PENJUALAN_COLUMNS_CONTRACT;
export const PERPANJANGAN_PAJAK_COLUMNS_CONTRACT = CANONICAL_PENJUALAN_COLUMNS_CONTRACT;
export const LAIN_LAIN_COLUMNS_CONTRACT = CANONICAL_PENJUALAN_COLUMNS_CONTRACT;

/**
 * Helper to build EnhancedTable Columns for a given contract schema
 */
export function buildTableColumnsFromContract(columnList: readonly string[]): Column[] {
  return columnList.map((colName) => {
    const isDate = colName.toLowerCase().includes("tanggal");
    const isFilterableText =
      colName === "Plat No" ||
      colName === "Nama Customer" ||
      colName === "Nama Pemilik (STNK/BPKB)" ||
      colName === "Nama" ||
      colName === "Jenis Pengurusan" ||
      colName === "No Invoice" ||
      colName === "Tanda Terima" ||
      colName === "Nomor Tanda Terima" ||
      colName === "Samsat Asal" ||
      colName === "Samsat Tujuan" ||
      colName === "Samsat" ||
      colName === "TTB BPKB" ||
      colName === "Keterangan" ||
      colName === "Keterangan Dokumen BPKB" ||
      colName === "Nomor Order" ||
      colName === "Bank Uang Masuk" ||
      colName === "Bank Uang Keluar" ||
      colName === "Nama Rekening Masuk" ||
      colName === "Nomor Rekening Masuk" ||
      colName === "Nama Rekening Keluar" ||
      colName === "Nomor Rekening Keluar";

    const isR4R2 = colName === "R4 / R2";
    const isSkemaBayar = colName === "Skema Pembayaran" || colName === "Jenis Bayar";
    const isMetodeBayar =
      colName === "Metode Pembayaran" ||
      colName === "Metode Pembayaran Masuk" ||
      colName === "Metode Pembayaran Keluar";
    const isPhone = colName === "No HP" || colName === "Nomor HP";
    const isStatusPengerjaan = colName === "Status Pengerjaan";
    const isStatusPembayaran = colName === "Status Pembayaran" || colName === "Status";
    const isStatusBPKB = colName === "Status BPKB";
    const isBPKB = colName === "BPKB" || colName === "Dokumen BPKB";

    const displayLabel =
      colName === "Plat No"
        ? "Nomor Polisi"
        : colName === "Nomor Order"
          ? "No Order"
          : colName === "Tanggal Masuk Berkas"
            ? "Masuk Berkas"
            : colName;

    const baseCol: Column = {
      key: colName,
      label: displayLabel,
    };

    if (isDate) {
      baseCol.filterable = true;
      baseCol.filterType = "text";
      if (colName === "Tanggal Uang Masuk") {
        baseCol.render = (val, item) => {
          const verifiedMasuk = Number(item?.["Uang Masuk dari Konsumen"] ?? item?.uangMasuk ?? 0) || 0;
          const pendingAmt = Number(item?.pendingPaymentAmount ?? 0) || 0;
          const pendingDate = item?.pendingPaymentDate;
          if (verifiedMasuk <= 0) {
            return React.createElement(
              "div",
              { className: "flex flex-col leading-tight" },
              React.createElement("span", { className: "text-[11px] text-muted-foreground" }, "-"),
              pendingAmt > 0 && pendingDate && pendingDate !== "-"
                ? React.createElement(
                    "span",
                    { className: "text-[10px] text-amber-600 dark:text-amber-400 whitespace-nowrap" },
                    `Diajukan: ${pendingDate}`
                  )
                : null
            );
          }
          return React.createElement("span", { className: "font-mono text-[11px] whitespace-nowrap" }, String(val || "-"));
        };
      }
    } else if (colName === "Uang Masuk dari Konsumen") {
      baseCol.render = (val, item) => {
        const verifiedAmt = Number(val ?? 0) || 0;
        const pendingAmt = Number(item?.pendingPaymentAmount ?? 0) || 0;
        return React.createElement(
          "div",
          { className: "flex flex-col items-end leading-tight" },
          React.createElement(
            "span",
            {
              className:
                verifiedAmt > 0
                  ? "finance-table__currency font-mono tabular-nums text-emerald-600 dark:text-emerald-400 font-medium"
                  : "finance-table__currency font-mono tabular-nums text-foreground font-medium",
            },
            formatRupiah(verifiedAmt)
          ),
          pendingAmt > 0
            ? React.createElement(
                "span",
                { className: "text-[10px] font-medium text-amber-600 dark:text-amber-400 whitespace-nowrap tabular-nums" },
                `Pending: ${formatRupiah(pendingAmt)}`
              )
            : null
        );
      };
      baseCol.exportValue = (_val, item) => Number(item?.["Uang Masuk dari Konsumen"] ?? 0);
    } else if (colName === "Profit") {
      baseCol.align = "right";
      baseCol.render = (val, item) => {
        const profitNum = Number(val ?? item?.["Profit"] ?? 0) || 0;
        const isHoldCost =
          item?.profitStatus === "HOLD_COST_PENDING" ||
          item?.holdStatus === "HOLD_COST_PENDING" ||
          Boolean(item?.isCostPendingHold);
        return React.createElement(
          "div",
          { className: "flex flex-col items-end leading-tight gap-0.5" },
          React.createElement(
            "span",
            {
              className:
                profitNum > 0
                  ? "finance-table__currency font-mono tabular-nums text-emerald-600 dark:text-emerald-400 font-medium"
                  : "finance-table__currency font-mono tabular-nums text-foreground font-medium",
            },
            formatRupiah(isHoldCost ? 0 : profitNum)
          ),
          isHoldCost
            ? React.createElement(
                FinanceStatusBadge,
                { status: "HOLD_COST_PENDING", domain: "general" },
                "HOLD_COST_PENDING"
              )
            : null
        );
      };
      baseCol.exportValue = (_val, item) =>
        item?.profitStatus === "HOLD_COST_PENDING" || item?.holdStatus === "HOLD_COST_PENDING" || item?.isCostPendingHold
          ? 0
          : Number(item?.["Profit"] ?? 0);
    } else if (isR4R2) {
      baseCol.filterable = true;
      baseCol.filterType = "select";
      baseCol.filterOptions = ["R4", "R2"];
    } else if (isPhone) {
      baseCol.filterable = true;
      baseCol.filterType = "text";
    } else if (isSkemaBayar) {
      baseCol.filterable = true;
      baseCol.filterType = "select";
      baseCol.filterOptions = ["Bayar di Awal", "Bayar di Akhir", "Tempo"];
    } else if (colName === "Metode Pembayaran Masuk") {
      baseCol.filterable = true;
      baseCol.filterType = "select";
      const allMethods = Array.from(
        new Set(
          paymentMethodStore
            .getAll()
            .map((m) => formatPaymentMethodDisplayLabel(m, { fallback: "" }))
            .filter(Boolean)
        )
      );
      baseCol.filterOptions = allMethods.length > 0 ? [...allMethods, "-"] : ["-"];
      baseCol.render = (_val, item) => {
        const masukText = extractPenjualanPaymentDisplay(item).masukText;
        const verifiedMasuk = Number(item?.["Uang Masuk dari Konsumen"] ?? item?.uangMasuk ?? 0) || 0;
        const pendingAmt = Number(item?.pendingPaymentAmount ?? 0) || 0;
        if (verifiedMasuk <= 0 && pendingAmt > 0 && masukText) {
          return React.createElement(PenjualanPaymentDirectionCell, {
            text: "-",
            pendingLabel: `Menunggu verifikasi (${masukText})`,
          });
        }
        if (verifiedMasuk <= 0 && pendingAmt <= 0) {
          return React.createElement(PenjualanPaymentDirectionCell, { text: "" });
        }
        const pendingDisplay = item?.pendingPaymentMethod
          ? formatPaymentMethodDisplayLabel(item.pendingPaymentMethod, { fallback: "" })
          : "";
        return React.createElement(PenjualanPaymentDirectionCell, {
          text: masukText,
          paymentInput: {
            paymentMethodId: item?.paymentMethodIdMasuk ?? item?.paymentMethodId,
            paymentMethodSnapshot: item?.paymentMethodSnapshot,
            metodePembayaran: item?.["Metode Pembayaran Masuk"] ?? item?.metodePembayaranMasuk,
            namaBank: item?.["Bank Uang Masuk"] ?? item?.bankUangMasuk,
            namaRekening: item?.["Nama Rekening Masuk"] ?? item?.namaRekeningMasuk,
            nomorRekening: item?.["Nomor Rekening Masuk"] ?? item?.noRekeningMasuk ?? item?.noRekeningPengirim,
          },
          ...(pendingAmt > 0 && pendingDisplay
            ? { pendingLabel: `+ Pending: ${pendingDisplay}` }
            : {}),
        });
      };
      baseCol.exportValue = (_val, item) => extractPenjualanPaymentDisplay(item).masukText || "-";
      baseCol.sortValue = (item) => extractPenjualanPaymentDisplay(item).masukText || "-";
      baseCol.filterMatch = (item, filterVal) => {
        const needle = filterVal.trim().toLowerCase();
        const { masukText } = extractPenjualanPaymentDisplay(item);
        if (needle === "-") {
          return !masukText;
        }
        const rawMasuk = String(item?.["Metode Pembayaran Masuk"] ?? "").trim();
        const rawMasukDisplay = formatPaymentMethodDisplayLabel(rawMasuk, { fallback: "" }).toLowerCase();
        const needleCanonical = formatPaymentMethodDisplayLabel(filterVal, { fallback: "" }).toLowerCase();
        if (isCashPaymentString(filterVal) && (isCashPaymentString(rawMasuk) || isCashPaymentString(masukText))) {
          return true;
        }
        return (
          rawMasuk.toLowerCase() === needle ||
          rawMasukDisplay === needleCanonical ||
          masukText.toLowerCase().includes(needle) ||
          (Boolean(needleCanonical) && masukText.toLowerCase().includes(needleCanonical))
        );
      };
    } else if (colName === "Metode Pembayaran Keluar") {
      baseCol.filterable = true;
      baseCol.filterType = "select";
      const allMethods = Array.from(
        new Set(
          paymentMethodStore
            .getAll()
            .map((m) => formatPaymentMethodDisplayLabel(m, { fallback: "" }))
            .filter(Boolean)
        )
      );
      baseCol.filterOptions = allMethods.length > 0 ? [...allMethods, "-"] : ["-"];
      baseCol.render = (_val, item) => {
        const keluarText = extractPenjualanPaymentDisplay(item).keluarText;
        if (!keluarText) {
          return React.createElement(PenjualanPaymentDirectionCell, { text: "" });
        }
        return React.createElement(PenjualanPaymentDirectionCell, {
          text: keluarText,
          paymentInput: {
            paymentMethodId: item?.paymentMethodIdKeluar,
            metodePembayaran: item?.["Metode Pembayaran Keluar"] ?? item?.metodePembayaranKeluar,
            namaBank: item?.["Bank Uang Keluar"] ?? item?.bankUangKeluar,
            namaRekening: item?.["Nama Rekening Keluar"] ?? item?.namaRekeningKeluar ?? item?.namaPenerimaKeluar,
            nomorRekening: item?.["Nomor Rekening Keluar"] ?? item?.noRekeningKeluar,
          },
        });
      };
      baseCol.exportValue = (_val, item) => extractPenjualanPaymentDisplay(item).keluarText || "-";
      baseCol.sortValue = (item) => extractPenjualanPaymentDisplay(item).keluarText || "-";
      baseCol.filterMatch = (item, filterVal) => {
        const needle = filterVal.trim().toLowerCase();
        const { keluarText } = extractPenjualanPaymentDisplay(item);
        if (needle === "-") {
          return !keluarText;
        }
        const rawKeluar = String(item?.["Metode Pembayaran Keluar"] ?? "").trim();
        const rawKeluarDisplay = formatPaymentMethodDisplayLabel(rawKeluar, { fallback: "" }).toLowerCase();
        const needleCanonical = formatPaymentMethodDisplayLabel(filterVal, { fallback: "" }).toLowerCase();
        if (isCashPaymentString(filterVal) && (isCashPaymentString(rawKeluar) || isCashPaymentString(keluarText))) {
          return true;
        }
        return (
          rawKeluar.toLowerCase() === needle ||
          rawKeluarDisplay === needleCanonical ||
          keluarText.toLowerCase().includes(needle) ||
          (Boolean(needleCanonical) && keluarText.toLowerCase().includes(needleCanonical))
        );
      };
    } else if (colName === "Metode Pembayaran") {
      baseCol.filterable = true;
      baseCol.filterType = "select";
      const allMethods = Array.from(
        new Set(
          paymentMethodStore
            .getAll()
            .map((m) => formatPaymentMethodDisplayLabel(m, { fallback: "" }))
            .filter(Boolean)
        )
      );
      baseCol.filterOptions = allMethods.length > 0 ? [...allMethods, "-"] : ["-"];
      baseCol.render = (_val, item) => React.createElement(PenjualanPaymentCell, { item });
      baseCol.exportValue = (_val, item) => formatPenjualanPaymentSummary(item);
      baseCol.sortValue = (item) => formatPenjualanPaymentSummary(item);
      baseCol.filterMatch = (item, filterVal) => {
        const needle = filterVal.trim().toLowerCase();
        const { masukText, keluarText } = extractPenjualanPaymentDisplay(item);
        if (needle === "-") {
          return !masukText && !keluarText;
        }
        const rawMasuk = String(item?.["Metode Pembayaran Masuk"] ?? "").trim();
        const rawKeluar = String(item?.["Metode Pembayaran Keluar"] ?? "").trim();
        const needleCanonical = formatPaymentMethodDisplayLabel(filterVal, { fallback: "" }).toLowerCase();
        if (
          isCashPaymentString(filterVal) &&
          (isCashPaymentString(rawMasuk) ||
            isCashPaymentString(rawKeluar) ||
            isCashPaymentString(masukText) ||
            isCashPaymentString(keluarText))
        ) {
          return true;
        }
        return (
          rawMasuk.toLowerCase() === needle ||
          rawKeluar.toLowerCase() === needle ||
          formatPaymentMethodDisplayLabel(rawMasuk, { fallback: "" }).toLowerCase() === needleCanonical ||
          formatPaymentMethodDisplayLabel(rawKeluar, { fallback: "" }).toLowerCase() === needleCanonical ||
          masukText.toLowerCase().includes(needle) ||
          keluarText.toLowerCase().includes(needle) ||
          (Boolean(needleCanonical) &&
            (masukText.toLowerCase().includes(needleCanonical) ||
              keluarText.toLowerCase().includes(needleCanonical)))
        );
      };
    } else if (isMetodeBayar) {
      baseCol.filterable = true;
      baseCol.filterType = "select";
      const allMethods = Array.from(
        new Set(
          paymentMethodStore
            .getAll()
            .map((m) => formatPaymentMethodDisplayLabel(m, { fallback: "" }))
            .filter(Boolean)
        )
      );
      baseCol.filterOptions = allMethods.length > 0 ? [...allMethods, "-"] : ["-"];
    } else if (isStatusPengerjaan) {
      baseCol.filterable = true;
      baseCol.filterType = "select";
      baseCol.filterOptions = ["Dalam Proses", "Menunggu Arsip", "Selesai", "Pending", "Dibatalkan", "-"];
    } else if (isStatusPembayaran) {
      baseCol.filterable = true;
      baseCol.filterType = "select";
      baseCol.filterOptions = ["Belum Bayar", "Kurang Bayar", "Lunas", "Kelebihan Bayar", "Dibatalkan"];
      if (colName === "Status Pembayaran") {
        baseCol.render = (val, item) => {
          const statusStr = String(val || "-");
          const pendingAmt = Number(item?.pendingPaymentAmount ?? 0) || 0;
          const isCancelled = statusStr.toLowerCase().includes("batal");
          return React.createElement(
            "div",
            { className: "flex flex-col leading-tight gap-0.5" },
            React.createElement(PlainTextStatus, { status: statusStr }),
            !isCancelled && pendingAmt > 0
              ? React.createElement(
                  FinanceStatusBadge,
                  { status: "Menunggu Verifikasi", domain: "payment" }
                )
              : null
          );
        };
      }
    } else if (isStatusBPKB) {
      baseCol.filterable = true;
      baseCol.filterType = "select";
      baseCol.filterOptions = ["Selesai", "Proses", "-"];
    } else if (isBPKB) {
      baseCol.filterable = true;
      baseCol.filterType = "select";
      baseCol.filterOptions = ["Ada", "Belum", "-"];
    } else if (isFilterableText) {
      baseCol.filterable = true;
      baseCol.filterType = "text";
    }

    return baseCol;
  });
}

const CANONICAL_SERVICES_OPTIONS = [
  "Perpanjangan 1 Tahun",
  "Perpanjangan 5 Tahun",
  "Mutasi Asal Samsat",
  "Mutasi Antar Daerah",
  "Balik Nama",
  "Tarik Berkas",
  "Duplikat STNK",
  "Lainnya",
];

/**
 * Helper to build FieldConfig for add/edit pages matching exact contract
 */
export function buildFieldsFromContract(
  columnList: readonly string[],
  category?: PenjualanContractCategory | string
): FieldConfig[] {
  const fields: FieldConfig[] = columnList.map((colName) => {
    const isDate = colName.toLowerCase().includes("tanggal");
    const isNumber =
      colName.toLowerCase().includes("uang") ||
      colName.toLowerCase().includes("profit") ||
      colName.toLowerCase().includes("cashback") ||
      colName.toLowerCase().includes("kekurangan") ||
      colName.toLowerCase().includes("tagihan") ||
      colName.toLowerCase().includes("biaya");
    const label = colName === "Plat No" ? "Nomor Polisi" : colName;

    if (colName === "Plat No" || colName === "Nomor Polisi") {
      return {
        key: colName,
        label,
        type: "plate-number" as any,
        placeholder: "B 1234 ABC",
        helpText: "Nomor polisi standar 3 kotak: [Plat Depan] [Nomor] [Plat Belakang]",
      };
    }
    if (colName === "Samsat" || colName === "Samsat Asal" || colName === "Wilayah Samsat") {
      return {
        key: colName,
        label: colName === "Samsat" ? "Samsat Asal" : label,
        type: "samsat-select" as any,
        placeholder: "Pilih kantor Samsat asal...",
        helpText: "Kantor Samsat asal sesuai STNK/BPKB (data master resmi)",
      };
    }
    if (colName === "Samsat Tujuan") {
      return {
        key: colName,
        label,
        type: "samsat-select" as any,
        placeholder: "Pilih kantor Samsat tujuan...",
        helpText: "Kantor Samsat tujuan untuk berkas mutasi (data master resmi)",
      };
    }
    if (colName === "Jenis Pengurusan" || colName === "Layanan") {
      if (category === "lainnya") {
        return {
          key: colName,
          label,
          type: "text",
          placeholder: "Masukkan jenis pengurusan (contoh: Blokir STNK, Ganti Warna, Cek Fisik, dll)",
          helpText: "Ketik nama layanan/pengurusan khusus secara bebas",
        };
      }
      const availServices = typeof pricingStore.getAvailableServices === "function"
        ? pricingStore.getAvailableServices()
        : [];
      const options = availServices.length > 0 ? availServices : CANONICAL_SERVICES_OPTIONS;
      return {
        key: colName,
        label,
        type: "select",
        options,
        placeholder: "Pilih jenis pengurusan",
        helpText: "Pilih jenis layanan resmi biro jasa",
      };
    }

    if (colName === "Nomor Order" || colName === "No Order") {
      return {
        key: colName,
        label,
        type: "text",
        readOnly: true,
        placeholder: "(Dibuat otomatis oleh sistem saat simpan)",
        helpText: "Nomor order kanonis terhubung dengan Order Tracking (otomatis dibuat oleh sistem)",
      };
    }
    if (colName === "Sisa Tagihan" || colName === "Kekurangan") {
      return {
        key: colName,
        label,
        type: "number",
        readOnly: true,
        helpText: "Dihitung otomatis dari Total Tagihan - Uang Masuk Terverifikasi (read-only)",
      };
    }
    if (colName === "Uang Masuk dari Konsumen") {
      return {
        key: colName,
        label,
        type: "number",
        placeholder: "0",
        helpText: "Nominal uang masuk yang telah diterima dari konsumen",
      };
    }
    if (colName === "Total Tagihan Konsumen") {
      return {
        key: colName,
        label,
        type: "number",
        placeholder: "0",
        helpText: "Total estimasi biaya tagihan konsumen keseluruhan",
      };
    }
    if (colName === "Nama Pemilik (STNK/BPKB)" || colName === "Nama") {
      return {
        key: colName,
        label,
        type: "text",
        placeholder: "Nama pemilik kendaraan sesuai STNK/BPKB",
        helpText: "Nama wajib pajak yang tertera pada dokumen legal kendaraan",
      };
    }
    if (colName === "Biaya Pokok Samsat" || colName === "Uang Keluar Biro Jasa" || colName === "Uang Keluar dari Biro Jasa") {
      return {
        key: colName,
        label,
        type: "number",
        placeholder: "0",
        helpText: "Biaya pokok resmi Samsat (PKB, PNBP, SWDKLLJ)",
      };
    }
    if (colName === "Biaya Jasa") {
      return {
        key: colName,
        label,
        type: "number",
        placeholder: "0",
        helpText: "Tarif jasa pengurusan resmi biro jasa",
      };
    }
    if (colName === "Biaya Antar Jemput") {
      return {
        key: colName,
        label,
        type: "number",
        placeholder: "0",
        helpText: "Biaya penjemputan dan pengantaran dokumen",
      };
    }
    if (colName === "Biaya Lainnya") {
      return {
        key: colName,
        label,
        type: "number",
        placeholder: "0",
        helpText: "Biaya operasional lainnya (opsional)",
      };
    }
    if (colName === "Jumlah Cashback") {
      return {
        key: colName,
        label,
        type: "number",
        readOnly: true,
        placeholder: "0",
        helpText: "Dihitung otomatis dari kelebihan uang masuk terhadap total tagihan konsumen (read-only)",
      };
    }
    if (colName === "Profit") {
      return {
        key: colName,
        label,
        type: "number",
        readOnly: true,
        helpText: "Dihitung otomatis dari selisih penerimaan dan biaya riil (read-only)",
      };
    }
    if (colName === "No HP" || colName === "Nomor HP") {
      return {
        key: colName,
        label,
        type: "text",
        placeholder: "Contoh: 081289123456",
        helpText: "Nomor kontak / WhatsApp pelanggan",
      };
    }
    if (colName === "Metode Pembayaran") {
      const dynamicOptions = Array.from(
        new Set(
          paymentMethodStore
            .getAll()
            .filter((m) => m.status === "Aktif")
            .map((m) => formatPaymentMethodDisplayLabel(m, { fallback: "" }))
            .filter(Boolean)
        )
      );
      return {
        key: colName,
        label,
        type: "select",
        options: dynamicOptions,
        helpText: "Metode atau rekening pembayaran",
      };
    }
    if (colName === "Status Pengerjaan") {
      return {
        key: colName,
        label,
        type: "select",
        readOnly: true,
        options: ["Dalam Proses", "Menunggu Arsip", "Selesai", "Pending", "Dibatalkan", "-"],
        helpText: "Status tahapan pemrosesan berkas ditentukan oleh Order Tracking (read-only)",
      };
    }
    if (colName === "Status Pembayaran" || colName === "Status") {
      return {
        key: colName,
        label,
        type: "select",
        readOnly: true,
        options: ["Belum Bayar", "Kurang Bayar", "Lunas", "Kelebihan Bayar"],
        helpText: "Status pelunasan pembayaran customer ditentukan oleh kas masuk (read-only)",
      };
    }
    if (colName === "No Invoice") {
      return {
        key: colName,
        label,
        type: "text",
        readOnly: true,
        placeholder: "Contoh: INV/2024/001",
        helpText: "Nomor faktur invoice penjualan kanonis (read-only)",
      };
    }
    if (colName === "Tanda Terima" || colName === "Nomor Tanda Terima") {
      return {
        key: colName,
        label,
        type: "text",
        placeholder: "Nomor tanda terima berkas",
        helpText: "Nomor tanda terima invoice/dokumen",
      };
    }
    if (colName === "Dokumen BPKB" || colName === "BPKB") {
      return {
        key: colName,
        label,
        type: "select",
        options: ["Ada", "Belum", "-"],
        helpText: "Status keberadaan fisik buku BPKB",
      };
    }
    if (colName === "Keterangan Dokumen BPKB") {
      return {
        key: colName,
        label,
        type: "text",
        placeholder: "Catatan BPKB (contoh: di leasing/finance, dll.)",
        helpText: "Keterangan status atau lokasi penyimpanan BPKB",
      };
    }
    if (colName === "Status BPKB") {
      return {
        key: colName,
        label,
        type: "select",
        options: ["Selesai", "Proses", "Sudah Diambil", "Belum Diambil"],
        helpText: "Status dokumen BPKB",
      };
    }
    if (colName === "TTB BPKB") {
      return {
        key: colName,
        label,
        type: "text",
        placeholder: "Nomor tanda terima berkas BPKB",
        helpText: "Nomor tanda terima BPKB",
      };
    }
    if (colName === "Keterangan") {
      return {
        key: colName,
        label,
        type: "text",
        placeholder: "Catatan transaksi pengurusan...",
        helpText: "Catatan tambahan untuk transaksi penjualan ini",
      };
    }

    if (isDate) {
      return { key: colName, label, type: "date" };
    }
    if (colName === "R4 / R2") {
      return { key: colName, label, type: "select", options: ["R4", "R2"] };
    }
    if (colName === "Skema Pembayaran" || colName === "Jenis Bayar") {
      return { key: colName, label, type: "select", options: ["Bayar di Awal", "Bayar di Akhir", "Tempo"] };
    }
    if (colName === "Bank Uang Keluar") {
      const activeMethods = paymentMethodStore.getActive().map((m) => m.nama_metode).filter(Boolean);
      const options = Array.from(new Set([...activeMethods, "Kas Kantor", "Kas Messenger"]));
      return {
        key: colName,
        label,
        type: "select",
        options,
        placeholder: "Pilih metode pembayaran / kas...",
        helpText: "Metode pembayaran atau kas perbankan keluar",
      };
    }
    if (isNumber) {
      return { key: colName, label, type: "number", placeholder: "0" };
    }
    return { key: colName, label, type: "text" };
  });

  // Complete historical fields: ensure contact, destination, and cashback are accessible
  if (!columnList.includes("Jumlah Cashback" as any)) {
    fields.push({
      key: "Jumlah Cashback",
      label: "Jumlah Cashback (Rp)",
      type: "number",
      placeholder: "0",
      helpText: "Nilai cashback yang dijanjikan/terpending (jika ada)",
    });
  }
  if (!columnList.some(c => c.toLowerCase().includes("telepon") || c.toLowerCase().includes("hp"))) {
    fields.push({
      key: "Nomor HP",
      label: "Nomor HP / WhatsApp Customer",
      type: "text",
      placeholder: "0812...",
      helpText: "Kontak customer untuk konfirmasi & tagihan (wajib)",
    });
  }
  if (!columnList.some(c => c.toLowerCase().includes("alamat"))) {
    fields.push({
      key: "Alamat",
      label: "Alamat Lengkap Customer",
      type: "text",
      placeholder: "Contoh: Jl. Pajajaran No. 12, Bogor",
      helpText: "Alamat aktual domisili/kantor customer (wajib)",
    });
  }
  if (!columnList.includes("Samsat Tujuan" as any)) {
    fields.push({
      key: "Samsat Tujuan",
      label: "Samsat Tujuan (Mutasi)",
      type: "samsat-select" as any,
      placeholder: "Pilih kantor Samsat tujuan (jika mutasi)...",
      helpText: "Kantor Samsat tujuan untuk mutasi berkas (data master resmi)",
    });
  }

  return fields;
}

/**
 * Resolves an operational order's service name to its canonical Data Penjualan tab category (7 Canonical Services).
 * Phase 9.0 Order-to-Sales Projection Architecture.
 */
export function resolveOrderSalesCategory(layanan?: string, serviceId?: string): PenjualanContractCategory {
  if (serviceId) {
    const sId = serviceId.toLowerCase();
    if (sId.includes("1th") || sId.includes("perp_1thn")) return "perpanjangan-1-tahun";
    if (sId.includes("5th") || sId.includes("perp_5thn")) return "perpanjangan-5-tahun";
    if (sId.includes("mut-as") || sId.includes("mut_as")) return "mutasi-asal";
    if (sId.includes("mut-ad") || sId.includes("mut_ad") || sId.includes("mut-antar") || sId.includes("mut_antar") || sId.includes("mutasi-ld") || sId.includes("mutasi_ld")) return "mutasi-antar-daerah";
    if (sId.includes("bbn")) return "balik-nama";
    if (sId.includes("tarik") || sId.includes("tb")) return "tarik-berkas";
    if (sId.includes("dup") || sId.includes("stnk")) return "duplikat-stnk";
    if (sId.includes("lain") || sId.includes("other")) return "lainnya";
  }

  if (!layanan) return "perpanjangan-1-tahun";
  const normalized = layanan.toLowerCase().trim();

  // 1. Duplikat STNK
  if (normalized.includes("duplikat") || normalized.includes("hilang")) {
    return "duplikat-stnk";
  }

  // 2. Tarik Berkas / Cabut Berkas (without mutasi)
  if (normalized.includes("tarik berkas") || normalized.includes("cabut berkas")) {
    return "tarik-berkas";
  }

  // 3. Mutasi Asal Samsat
  if (
    normalized.includes("mutasi asal") ||
    normalized.includes("antar samsat") ||
    normalized === "mutasi as" ||
    normalized.includes("mutasi as ") ||
    normalized.endsWith("mutasi as")
  ) {
    return "mutasi-asal";
  }

  // 4. Mutasi Antar Daerah / Mutasi Luar Daerah
  if (
    normalized.includes("antar daerah") ||
    normalized.includes("luar daerah") ||
    normalized === "mutasi ld" ||
    normalized.includes("mutasi ld ") ||
    normalized.endsWith("mutasi ld") ||
    normalized.includes("mutasi")
  ) {
    return "mutasi-antar-daerah";
  }

  // 5. Balik Nama (BBN)
  if (normalized.includes("balik nama") || normalized.includes("bbn")) {
    return "balik-nama";
  }

  // 6. Perpanjangan 5 Tahun (check 5 tahun before generic perpanjangan)
  if (
    normalized.includes("5 tahun") ||
    normalized.includes("5 thn") ||
    normalized.includes("lima tahun") ||
    normalized.includes("ganti plat") ||
    normalized.includes("ganti kaleng")
  ) {
    return "perpanjangan-5-tahun";
  }

  // 7. Pengurusan Khusus / Lainnya (check before generic "stnk" rule so "Blokir STNK" stays in Lainnya)
  if (
    normalized.includes("blokir") ||
    normalized.includes("ganti warna") ||
    normalized.includes("ubah bentuk") ||
    normalized.includes("ganti mesin") ||
    normalized.includes("cek fisik") ||
    normalized === "lainnya"
  ) {
    return "lainnya";
  }

  // 8. Perpanjangan 1 Tahun (or generic perpanjangan / pajak)
  if (
    normalized.includes("1 tahun") ||
    normalized.includes("1 thn") ||
    normalized.includes("satu tahun") ||
    normalized.includes("perpanjangan") ||
    normalized.includes("pajak") ||
    normalized.includes("stnk")
  ) {
    return "perpanjangan-1-tahun";
  }

  // 8. Layanan Lainnya (or any other custom service)
  return "lainnya";
}

/**
 * Authoritatively derives Status Pengerjaan from an operational order.
 * - "Dalam Proses": currentStep 1..7
 * - "Menunggu Arsip": currentStep >= 8 and not archived
 * - "Selesai": currentStep >= 8 and archived
 * - "-": non-order fixture, invalid step, NaN, or undefined
 * Phase 9.1 Dual Status Integration.
 */
export function deriveStatusPengerjaan(
  order?: Partial<OperationalOrder> | null,
  isArchived: boolean = false
): string {
  if (!order) {
    return "-";
  }
  if ((order as any).isCancelled || order.currentStageName === "Dibatalkan" || (order as any).status === "Dibatalkan") {
    return "Dibatalkan";
  }
  if (typeof order.currentStep !== "number" || isNaN(order.currentStep)) {
    return "-";
  }
  const step = order.currentStep;
  if (step >= 1 && step <= 7) {
    return "Dalam Proses";
  }
  if (step >= 8) {
    const archived = isArchived || Boolean((order as any).isArchived);
    return archived ? "Selesai" : "Menunggu Arsip";
  }
  return "-";
}

/**
 * Authoritatively derives Status Pembayaran from a linked invoice and optional order context.
 * Strict Accounting Rule:
 * Status Pembayaran ONLY reflects payment received vs. total obligation:
 * - "Belum Bayar": 0 paid, total > 0
 * - "Kurang Bayar": 0 < paid < total
 * - "Lunas": paid >= total (or explicitly marked Lunas)
 * - "Kelebihan Bayar": Overpayment with refund pending
 * - "Tagihan Tidak Tersedia": Missing totals or unlinked
 *
 * NOTE: Status pengerjaan, Profit Terpending, and Cashback Terpending are strictly separated!
 * Transactions paid in full MUST remain "Lunas" even if Samsat work is not yet finished.
 */
export function deriveStatusPembayaran(
  invoice?: InvoiceBillingRecord | null,
  order?: Partial<OperationalOrder> | null
): "Belum Bayar" | "Kurang Bayar" | "Lunas" | "Kelebihan Bayar" | "Tagihan Tidak Tersedia" {
  if (!invoice && !order) {
    return "Tagihan Tidak Tersedia";
  }

  const toValidNumber = (val: any): number => {
    if (val === null || val === undefined) return NaN;
    if (typeof val === "number") return isNaN(val) ? NaN : val;
    if (typeof val === "string") {
      const trimmed = val.trim();
      if (trimmed === "") return NaN;
      const num = Number(trimmed);
      return isNaN(num) ? NaN : num;
    }
    return NaN;
  };

  const totalCandidate = toValidNumber(invoice?.totalTagihan);
  const totalOrderPay = toValidNumber(order?.payment?.totalBiaya);
  const totalOrderEst = toValidNumber(order?.totalEstimasi);

  const total = !isNaN(totalCandidate)
    ? totalCandidate
    : !isNaN(totalOrderPay)
    ? totalOrderPay
    : !isNaN(totalOrderEst)
    ? totalOrderEst
    : NaN;

  const paidCandidate = toValidNumber(invoice?.terbayar);
  const paidInvDibayar = toValidNumber(invoice?.dibayar);
  const verifiedRecordsPaid = Array.isArray(order?.payment?.paymentRecords)
    ? order.payment.paymentRecords
        .filter(
          (pr: any) =>
            !pr.isVoid &&
            !pr.is_void &&
            String(pr.statusVerifikasi || pr.status_verifikasi || "").trim().toUpperCase() === "TERVERIFIKASI"
        )
        .reduce((sum: number, pr: any) => sum + (Number(pr.nominal) || 0), 0)
    : 0;
  const rawOrderDibayar = toValidNumber(order?.payment?.dibayar);
  const paidOrderDibayar =
    order?.payment?.isPaymentVerified === false
      ? verifiedRecordsPaid
      : rawOrderDibayar;

  const paid = !isNaN(paidCandidate)
    ? paidCandidate
    : !isNaN(paidInvDibayar)
    ? paidInvDibayar
    : !isNaN(paidOrderDibayar)
    ? paidOrderDibayar
    : invoice?.status === "Lunas" && !isNaN(total) && total > 0
    ? total
    : 0;

  if (
    order?.currentStageName === "Dibatalkan" ||
    (order as any)?.isCancelled ||
    (order as any)?.status === "Dibatalkan" ||
    (invoice?.billingStatus as any) === "CANCELLED" ||
    (invoice?.status as any) === "CANCELLED" ||
    (invoice as any)?.isCancelled
  ) {
    return "Dibatalkan" as any;
  }

  if (isNaN(total) || total <= 0 || isNaN(paid) || paid < 0) {
    return "Tagihan Tidak Tersedia";
  }

  // Decision 5: Canonical 4 payment statuses (refund status is separated)
  // 1. Kelebihan Bayar: pembayaran terverifikasi melebihi total tagihan
  if (paid > total || (invoice as any)?.settlementCondition === "OVERPAID") {
    return "Kelebihan Bayar";
  }

  // 2. Lunas: pembayaran terverifikasi sama dengan total tagihan
  if (paid === total && total > 0) {
    return "Lunas";
  }

  // If explicit Lunas status
  if (invoice?.status === "Lunas" || ((order?.payment as any)?.status && ((order?.payment as any).status.toLowerCase() === "lunas"))) {
    return "Lunas";
  }

  // 3. Kurang Bayar: pembayaran terverifikasi lebih dari nol tetapi masih kurang dari total tagihan
  if (paid > 0 && paid < total) {
    return "Kurang Bayar";
  }

  // 4. Belum Bayar: belum ada pembayaran terverifikasi
  if (paid === 0) {
    return "Belum Bayar";
  }

  return "Tagihan Tidak Tersedia";
}

/**
 * Pure projection function converting an OperationalOrder (with optional linked InvoiceBillingRecord)
 * into a canonical Data Penjualan row matching the table contract schema.
 * Phase 9.0 & 9.1 Dual Status Projection Architecture.
 */
export function projectOrderToContractRow(
  order: OperationalOrder,
  invoice?: InvoiceBillingRecord,
  isArchived: boolean = false
): Record<string, any> {
  // R4 / R2 classification
  let r4r2: "R4" | "R2" = "R4";
  if (invoice?.r4r2) {
    r4r2 = invoice.r4r2;
  } else if (order.jenisKendaraan) {
    const jk = order.jenisKendaraan.toLowerCase();
    if (jk.includes("r2") || jk.includes("motor") || jk.includes("sepeda")) {
      r4r2 = "R2";
    } else {
      r4r2 = "R4";
    }
  }

  // Samsat location: category-aware resolution (Phase 9.4 Finding 2)
  const category = resolveOrderSalesCategory(order.layanan, (order as any).serviceId);
  const isMutasi = category === "mutasi-antar-daerah" || category === "mutasi-asal" || (category as any) === "mutasi-ld" || (category as any) === "mutasi-as";

  const isValidSamsat = (val?: string | null): boolean => {
    if (!val) return false;
    const trimmed = val.trim();
    return trimmed !== "" && trimmed !== "-";
  };

  let samsatAsal = "-";
  if (isValidSamsat(order.wilayahSamsatAsal)) {
    samsatAsal = order.wilayahSamsatAsal.trim();
  } else if (invoice?.samsat && isValidSamsat(invoice.samsat)) {
    samsatAsal = invoice.samsat.trim();
  } else {
    samsatAsal = "Samsat";
  }

  let samsatTujuan = "-";
  if (isValidSamsat(order.wilayahSamsatTujuan)) {
    samsatTujuan = order.wilayahSamsatTujuan!.trim();
  }

  let samsat: string;
  if (isMutasi && isValidSamsat(order.wilayahSamsatTujuan)) {
    samsat = order.wilayahSamsatTujuan!.trim();
  } else {
    samsat = samsatAsal;
  }

  // Financial calculations
  // Tanggal Masuk Berkas: actual document intake date, NOT order creation date
  let tanggalBerkas = "-";
  if (order.tanggalMasukBerkas) {
    tanggalBerkas = formatDateDDMMYYYY(order.tanggalMasukBerkas);
  } else if (order.metodeLayanan === "Datang Langsung") {
    tanggalBerkas = formatDateDDMMYYYY(order.createdAt);
  } else if (order.currentStep >= 3) {
    tanggalBerkas = formatDateDDMMYYYY(order.pickupCompletedAt || (order as any).updatedAt || order.createdAt);
  }

  // Financial calculations
  const totalBiaya = order.payment?.totalBiaya ?? invoice?.totalTagihan ?? order.totalEstimasi ?? 0;
  const verifiedOrderRecordsPaid = Array.isArray(order.payment?.paymentRecords)
    ? order.payment.paymentRecords
        .filter(
          (pr: any) =>
            !pr.isVoid &&
            !pr.is_void &&
            String(pr.statusVerifikasi || pr.status_verifikasi || "").trim().toUpperCase() === "TERVERIFIKASI"
        )
        .reduce((sum: number, pr: any) => sum + (Number(pr.nominal) || 0), 0)
    : 0;
  const hasInvoicePaid = invoice?.terbayar !== undefined || (invoice as any)?.dibayar !== undefined || (invoice as any)?.uangMasuk !== undefined;
  const grossPaid = hasInvoicePaid
    ? Number((invoice as any)?.uangMasuk ?? invoice?.terbayar ?? (invoice as any)?.dibayar ?? 0)
    : (order.payment?.isPaymentVerified === false
        ? verifiedOrderRecordsPaid
        : (order.payment?.dibayar ?? 0));
  const refundedAmt = Number(
    (invoice as any)?.refundedAmount ??
      (order.payment as any)?.refundAmount ??
      0
  );
  const uangMasuk =
    (invoice as any)?.uangMasuk !== undefined
      ? Number((invoice as any).uangMasuk)
      : (order.payment as any)?.uangMasuk !== undefined
        ? Number((order.payment as any).uangMasuk)
        : Math.max(0, grossPaid - refundedAmt);

  // Pending verification payment tracking (strictly separated from verified Uang Masuk)
  const isCancelledRowForPending = Boolean(
    (order as any).isCancelled ||
      order.currentStageName === "Dibatalkan" ||
      (order as any).status === "Dibatalkan" ||
      (invoice?.billingStatus as any) === "CANCELLED" ||
      (invoice?.status as any) === "CANCELLED" ||
      (invoice as any)?.isCancelled
  );
  const pendingOrderRecords = extractActivePendingPaymentRecords(order.payment);
  const pendingPaymentAmount = resolvePendingPaymentAmount({
    payment: order.payment,
    invoice,
    verifiedPaid: uangMasuk,
    isCancelled: isCancelledRowForPending,
  });
  const latestPendingRecord =
    pendingOrderRecords.length > 0 ? pendingOrderRecords[pendingOrderRecords.length - 1] : undefined;
  const invoicePendingMeta = (invoice as any)?.pendingPaymentMeta;
  const pendingPaymentDate =
    pendingPaymentAmount > 0
      ? formatDateDDMMYYYY(
          invoicePendingMeta?.tanggal ?? latestPendingRecord?.tanggal ?? undefined
        )
      : "-";
  const pendingPaymentMethod =
    pendingPaymentAmount > 0
      ? (invoicePendingMeta?.metodePembayaran ||
          latestPendingRecord?.metodePembayaran ||
          order.payment?.metodePembayaran ||
          "-")
      : "-";
  const pendingPaymentBank =
    pendingPaymentAmount > 0
      ? (invoicePendingMeta?.namaBank ||
          latestPendingRecord?.namaBank ||
          (order.payment as any)?.namaBank ||
          "-")
      : "-";
  const pendingPaymentStatus =
    pendingPaymentAmount > 0
      ? (invoicePendingMeta?.statusVerifikasi || latestPendingRecord?.statusVerifikasi || "MENUNGGU_VERIFIKASI")
      : "";
  
  // Distinguish payment scheme (Jenis Bayar) from payment method (Metode Pembayaran)
  const jenisBayar = order.payment?.tipePembayaran || (invoice as any)?.tipePembayaran || (invoice?.metodePembayaran === "Tempo" ? "Tempo" : "Bayar di Akhir");
  const metodePembayaran = order.payment?.metodePembayaran || invoice?.metodePembayaran || "-";
  const noHp = order.nomorHP || (invoice as any)?.phone || "-";

  // Tanggal Uang Masuk: strictly requires verified uangMasuk > 0 (never fabricate or promote pending date)
  const tanggalUangMasuk =
    uangMasuk > 0
      ? ((order as any).tanggalUangMasuk
          ? formatDateDDMMYYYY((order as any).tanggalUangMasuk)
          : formatDateDDMMYYYY(
              (invoice as any)?.tanggalBayar ||
                (invoice as any)?.tanggalUangMasuk ||
                order.payment?.paymentVerifiedAt ||
                order.payment?.tanggalBayar ||
                (order.payment?.paymentRecords?.find(
                  (pr: any) =>
                    !pr.isVoid &&
                    !pr.is_void &&
                    String(pr.statusVerifikasi || pr.status_verifikasi || "").toUpperCase() === "TERVERIFIKASI"
                )?.tanggal) ||
                (invoice?.status === "Lunas" ? invoice?.tanggal : null) ||
                order.createdAt
            ))
      : "-";

  const bankUangKeluar =
    (order as any).bankUangKeluar ||
    (order as any).bank_uang_keluar ||
    (order as any).metodePembayaranKeluar ||
    "-";
  const metodePembayaranKeluar = (order as any).metodePembayaranKeluar || "-";
  const namaRekeningKeluar =
    (order as any).namaRekeningKeluar ||
    (order as any).namaPenerimaKeluar ||
    (order as any).namaPemilikRekeningKeluar ||
    (order as any).namaPenerima ||
    "-";
  const noRekeningKeluar =
    (order as any).noRekeningKeluar ||
    (order as any).noRekeningPenerima ||
    "-";

  const metodePembayaranMasuk =
    (order as any).metodePembayaranMasuk ||
    order.payment?.metodePembayaran ||
    (invoice as any)?.metodePembayaranMasuk ||
    invoice?.metodePembayaran ||
    "-";
  const bankUangMasuk =
    (order as any).bankUangMasuk ||
    order.payment?.namaBank ||
    (invoice as any)?.bankUangMasuk ||
    (invoice as any)?.namaBank ||
    "-";
  const noRekeningMasuk =
    (order as any).noRekeningMasuk ||
    (order as any).noRekeningPengirim ||
    (order as any).payment?.noRekening ||
    (invoice as any)?.noRekeningMasuk ||
    (invoice as any)?.noRekening ||
    "-";
  const namaRekeningMasuk =
    (order as any).namaRekeningMasuk ||
    (order as any).payment?.namaRekening ||
    (invoice as any)?.namaRekeningMasuk ||
    (invoice as any)?.namaRekening ||
    "-";
  
  // Tanggal Uang Keluar: based on actual Samsat / kas disbursement expenditure ONLY
  let tanggalUangKeluar = "-";
  if (order.tanggalPengeluaranSamsat) {
    tanggalUangKeluar = formatDateDDMMYYYY(order.tanggalPengeluaranSamsat);
  } else if ((order as any).tanggalUangKeluar) {
    tanggalUangKeluar = formatDateDDMMYYYY((order as any).tanggalUangKeluar);
  }

  // Uang Keluar dari Biro Jasa (biaya samsat)
  let uangKeluar = 0;
  if (invoice?.biayaSamsat !== undefined && invoice.biayaSamsat !== null) {
    uangKeluar = invoice.biayaSamsat;
  } else if ((order as any).biayaSamsat !== undefined && (order as any).biayaSamsat !== null) {
    uangKeluar = Number((order as any).biayaSamsat);
  } else if ((order as any).uangKeluar !== undefined && (order as any).uangKeluar !== null) {
    uangKeluar = Number((order as any).uangKeluar);
  } else {
    uangKeluar =
      Number((order as any).pkb || 0) +
      Number((order as any).opsenPkb || 0) +
      Number((order as any).bbnkb || 0) +
      Number((order as any).opsenBbnkb || 0) +
      Number((order as any).swdkllj || 0) +
      Number((order as any).dendaSwdkllj || 0) +
      Number((order as any).penerbitanStnk || 0) +
      Number((order as any).penerbitanTnkb || 0) +
      Number((order as any).mutasiKeluar || 0) +
      Number((order as any).mutasiMasuk || 0);
  }

  const biayaLainnya = (order as any).biayaLainnya ?? (order as any).biaya_lainnya ?? (invoice as any)?.biayaLainnya ?? 0;

  // Profit: aligned with canonical backend calculation (0 when recognized uangMasuk === 0; proportional COGS when partial)
  const isCancelledForProfit = Boolean(
    (order as any).isCancelled ||
    order.currentStageName === "Dibatalkan" ||
    (order as any).status === "Dibatalkan" ||
    (invoice?.billingStatus as any) === "CANCELLED" ||
    (invoice?.status as any) === "CANCELLED" ||
    (invoice as any)?.isCancelled
  );
  let profit = 0;
  const invExplicitZero = Boolean(
    (invoice as any)?.isExplicitZero ||
    (invoice as any)?.is_explicit_zero ||
    (invoice as any)?.isZeroCostPromotion ||
    (order as any)?.isExplicitZero
  );
  const invCostVerif = String(
    (invoice as any)?.costVerificationStatus || (invoice as any)?.cost_verification_status || ""
  )
    .trim()
    .toUpperCase();
  const invCostClass = String(
    (invoice as any)?.costClassification || (invoice as any)?.cost_classification || ""
  )
    .trim()
    .toUpperCase();
  const invProfitStatus = String(
    (invoice as any)?.profitStatus || (invoice as any)?.profit_status || ""
  )
    .trim()
    .toUpperCase();
  const ordCostCompl = String(
    (order as any)?.costCompletenessStatus || (order as any)?.cost_completeness_status || ""
  )
    .trim()
    .toUpperCase();
  const isDraftCostPending =
    !invExplicitZero &&
    (Boolean((invoice as any)?.isDraftEstimate || (invoice as any)?.is_draft_estimate) ||
      invProfitStatus === "HOLD_COST_PENDING" ||
      invCostVerif === "PENDING_VERIFICATION" ||
      invCostVerif === "ESTIMATED" ||
      invCostVerif === "UNCONFIGURED" ||
      invCostClass === "ESTIMATED" ||
      invCostClass === "ESTIMATED_COST" ||
      invCostClass === "UNCONFIGURED" ||
      (order as any)?.isCostVerified === false ||
      ordCostCompl === "PARTIAL_ESTIMATE");

  if (isCancelledForProfit || uangMasuk <= 0 || isDraftCostPending) {
    profit = 0;
  } else if (invoice?.profit !== undefined && invoice.profit !== null) {
    profit = invoice.profit;
  } else {
    profit = resolveCanonicalInvoiceProfitAndHold({
      totalTagihan: totalBiaya,
      verifiedPaid: uangMasuk,
      biayaSamsat: uangKeluar,
      biayaLainnya,
      isExplicitZero: Boolean((invoice as any)?.isExplicitZero || (order as any)?.isExplicitZero),
      isDraftEstimate: isDraftCostPending,
      isCostVerified: (order as any)?.isCostVerified,
      costVerificationStatus: invCostVerif,
      costClassification: invCostClass,
      costCompletenessStatus: ordCostCompl,
    }).grossProfit;
  }
  const resolvedProfitStatus = isCancelledForProfit
    ? "CANCELLED"
    : isDraftCostPending
      ? "HOLD_COST_PENDING"
      : (invoice?.profitStatus || (uangMasuk > 0 && uangMasuk >= totalBiaya && totalBiaya > 0 ? "REALIZED" : "PENDING"));
  const resolvedHoldStatus = isDraftCostPending ? "HOLD_COST_PENDING" : ((invoice as any)?.holdStatus || "NONE");

  // Phase 9.1: Authoritative dual statuses
  const isOrderCancelled = Boolean(
    (order as any).isCancelled ||
    order.currentStageName === "Dibatalkan" ||
    (order as any).status === "Dibatalkan" ||
    (invoice?.billingStatus as any) === "CANCELLED" ||
    (invoice?.status as any) === "CANCELLED" ||
    (invoice as any)?.isCancelled
  );
  const statusPengerjaan = isOrderCancelled
    ? "Dibatalkan"
    : ((order as any).statusPengerjaan || (order as any).salesSnapshotStatus || deriveStatusPengerjaan(order, isArchived));
  const statusPembayaran = isOrderCancelled
    ? "Dibatalkan"
    : ((order as any).statusPembayaran || deriveStatusPembayaran(invoice, order));

  // Requirement 8: Honor explicit manual values without forced fallback generation for newly added rows
  const noInvoice = (order as any).noInvoice !== undefined
    ? ((order as any).noInvoice || "-")
    : (order.payment?.invoiceNo || invoice?.invoice || (invoice as any)?.invoiceNo || "-");

  // Phase 9.4 Finding 3: Tanggal Invoice strictly prioritizes invoice issuance date, NEVER payment date
  const rawInvoiceDate = (invoice as any)?.tanggalInvoice || invoice?.tanggal || order.createdAt;
  const tanggalInvoice = formatDateDDMMYYYY(rawInvoiceDate);

  const tandaTerima = (order as any).tandaTerima !== undefined
    ? ((order as any).tandaTerima || "-")
    : (invoice?.tandaTerima || "-");
  const nomorTandaTerima = (order as any).nomorTandaTerima || tandaTerima;

  // BPKB fields: honor explicit manual values, never force fake defaults
  const bpkbDoc = order.clientDocuments?.["BPKB"];
  const bpkb = (order as any).bpkb !== undefined
    ? ((order as any).bpkb || "-")
    : (bpkbDoc?.status === "Sudah Tersedia" ? "Ada" : (order.currentStep >= 5 ? "Ada" : "-"));
  const dokumenBPKB = (order as any).dokumenBPKB || bpkb;
  const keteranganDokumenBPKB = (order as any).keteranganDokumenBPKB || (order as any).keteranganBPKB || "-";

  const statusBPKB = (order as any).statusBPKB !== undefined
    ? ((order as any).statusBPKB || "-")
    : (order.currentStep >= 7 ? "Selesai" : "-");

  const ttbBPKB = (order as any).ttbBPKB !== undefined
    ? ((order as any).ttbBPKB || "-")
    : (invoice?.ttbBPKB || "-");

  const keterangan = order.catatanOrder || (order as any).catatan || (order as any).keterangan || "-";

  // Real digital documents count
  let attachedDocsCount = 0;
  if (order.clientDocuments) {
    Object.values(order.clientDocuments).forEach((d: any) => {
      if (d && (d.fileUrl || (d.name && !d.name.toLowerCase().includes("belum")))) {
        attachedDocsCount++;
      }
    });
  }
  if (order.rekapDocuments) {
    attachedDocsCount += order.rekapDocuments.length;
  }
  if ((order as any).uploadedDocs) {
    attachedDocsCount += (order as any).uploadedDocs.length;
  }
  if (order.deliveryHandover?.photoProofUrl) {
    attachedDocsCount++;
  }

  // Decision 2: Nama Pemilik (STNK/BPKB) strictly from vehicle document, NEVER falling back to customer name!
  const namaPemilik = (order.namaPemilik && order.namaPemilik.trim()) ? order.namaPemilik.trim() : "-";
  const cashback = Math.max(0, uangMasuk - totalBiaya);
  const formattedAlamat = (order as any).alamat || (order.alamatPenjemputan?.detail ? [order.alamatPenjemputan.detail, order.alamatPenjemputan.nomor ? `No. ${order.alamatPenjemputan.nomor}` : '', order.alamatPenjemputan.rtRw ? `RT/RW ${order.alamatPenjemputan.rtRw}` : '', order.alamatPenjemputan.kelurahan ? `Kel. ${order.alamatPenjemputan.kelurahan}` : '', order.alamatPenjemputan.kecamatan ? `Kec. ${order.alamatPenjemputan.kecamatan}` : '', order.alamatPenjemputan.kota].filter(Boolean).join(', ') : "-");

  return {
    id: `ord:${order.orderNo}`,
    orderNo: order.orderNo,
    // 30 Uniform Columns (CANONICAL_PENJUALAN_COLUMNS_CONTRACT):
    "Tanggal Masuk Berkas": tanggalBerkas,
    "Nomor Order": order.orderNo,
    "R4 / R2": r4r2,
    "Plat No": order.nopol,
    "Nama Customer": order.customer,
    "Nama Pemilik (STNK/BPKB)": namaPemilik,
    "Jenis Pengurusan": order.layanan,
    "Samsat Asal": samsatAsal,
    "Samsat Tujuan": samsatTujuan,
    "Skema Pembayaran": jenisBayar,
    "Metode Pembayaran Masuk": metodePembayaranMasuk,
    "Bank Uang Masuk": bankUangMasuk,
    "Nama Rekening Masuk": namaRekeningMasuk,
    "Nomor Rekening Masuk": noRekeningMasuk,
    "Tanggal Uang Masuk": tanggalUangMasuk,
    "Uang Masuk dari Konsumen": uangMasuk,
    pendingPaymentAmount,
    pendingPaymentDate,
    pendingPaymentMethod,
    pendingPaymentBank,
    pendingPaymentStatus,
    "Total Tagihan Konsumen": totalBiaya,
    "Sisa Tagihan": Math.max(0, totalBiaya - uangMasuk),
    "Metode Pembayaran Keluar": metodePembayaranKeluar,
    "Bank Uang Keluar": bankUangKeluar,
    "Nama Rekening Keluar": namaRekeningKeluar,
    "Nomor Rekening Keluar": noRekeningKeluar,
    "Tanggal Uang Keluar": tanggalUangKeluar,
    "Biaya Pokok Samsat": uangKeluar,
    "Biaya Jasa": (order as any).finalBiayaJasa ?? (order as any).biayaJasa ?? (invoice as any)?.biayaJasa ?? profit,
    "Biaya Antar Jemput": (order as any).finalBiayaAntarJemput ?? (order as any).biayaAntarJemput ?? (invoice as any)?.biayaAntarJemput ?? 0,
    "Biaya Lainnya": (order as any).biayaLainnya ?? (invoice as any)?.biayaLainnya ?? 0,
    "Profit": profit,
    profitStatus: resolvedProfitStatus,
    holdStatus: resolvedHoldStatus,
    isCostPendingHold: isDraftCostPending,
    isDraftEstimate: Boolean((invoice as any)?.isDraftEstimate || (invoice as any)?.is_draft_estimate),
    isExplicitZero: invExplicitZero,
    costVerificationStatus: (invoice as any)?.costVerificationStatus || (invoice as any)?.cost_verification_status || (isDraftCostPending ? "PENDING_VERIFICATION" : "VERIFIED"),
    costClassification: (invoice as any)?.costClassification || "",
    isCostVerified: (order as any)?.isCostVerified,
    costCompletenessStatus: (order as any)?.costCompletenessStatus,
    "Status Pengerjaan": statusPengerjaan,
    "Status Pembayaran": statusPembayaran,
    "No Invoice": noInvoice,
    "Tanggal Invoice": tanggalInvoice,
    "Tanda Terima": tandaTerima,
    "Nomor Tanda Terima": nomorTandaTerima,
    "Dokumen BPKB": dokumenBPKB,
    "Keterangan Dokumen BPKB": keteranganDokumenBPKB,
    "TTB BPKB": ttbBPKB,
    "Keterangan": keterangan,

    // Backward-compatibility keys:
    "Status Kepemilikan": order.kepemilikanKendaraan || (order as any).statusKepemilikan || "Pribadi",
    kepemilikanKendaraan: order.kepemilikanKendaraan || (order as any).statusKepemilikan || "Pribadi",
    provinsi: (order.alamatPenjemputan as any)?.provinsi || "",
    "Samsat": samsat,
    "Nama": namaPemilik,
    "No HP": noHp,
    "Nomor HP": noHp,
    "Alamat": formattedAlamat,
    alamatPenjemputan: order.alamatPenjemputan,
    alamatPengantaran: order.alamatPengantaran,
    "Jenis Bayar": jenisBayar,
    "Metode Pembayaran": metodePembayaran,
    "Uang Keluar Biro Jasa": uangKeluar,
    "Uang Keluar dari Biro Jasa": uangKeluar,
    "Nama Rekening/Penerima": (order as any).namaPenerima || (order as any).namaPenerimaKeluar || (order as any).namaPemilikRekeningKeluar || "-",
    "Nama Rekening / Penerima": (order as any).namaPenerima || (order as any).namaPenerimaKeluar || (order as any).namaPemilikRekeningKeluar || "-",
    "Nama Penerima": (order as any).namaPenerima || (order as any).namaPenerimaKeluar || "-",
    namaPenerima: (order as any).namaPenerima || (order as any).namaPenerimaKeluar || "-",
    "Staf Pengirim": (order as any).stafPengirim || "",
    stafPengirim: (order as any).stafPengirim || "",
    "Nomor Rekening Pengirim": (order as any).noRekeningPengirim || (order as any).payment?.noRekening || "",
    noRekeningPengirim: (order as any).noRekeningPengirim || (order as any).payment?.noRekening || "",
    "Nomor Rekening Penerima": (order as any).noRekeningPenerima || "",
    noRekeningPenerima: (order as any).noRekeningPenerima || "",
    biayaJasa: (order as any).biayaJasa ?? profit,
    biayaAntarJemput: (order as any).biayaAntarJemput ?? 0,
    biayaLainnya: (order as any).biayaLainnya ?? (invoice as any)?.biayaLainnya ?? 0,
    ...(order.pkb !== undefined ? { pkb: order.pkb } : {}),
    ...(order.swdkllj !== undefined ? { swdkllj: order.swdkllj } : {}),
    ...(order.dendaSwdkllj !== undefined ? { dendaSwdkllj: order.dendaSwdkllj } : {}),
    ...((order as any).opsenPkb !== undefined ? { opsenPkb: (order as any).opsenPkb } : {}),
    ...((order as any).bbnkb !== undefined ? { bbnkb: (order as any).bbnkb } : {}),
    ...((order as any).opsenBbnkb !== undefined ? { opsenBbnkb: (order as any).opsenBbnkb } : {}),
    ...((order as any).penerbitanStnk !== undefined ? { penerbitanStnk: (order as any).penerbitanStnk } : {}),
    ...((order as any).penerbitanTnkb !== undefined ? { penerbitanTnkb: (order as any).penerbitanTnkb } : {}),
    ...(order.finalPkb !== undefined ? { finalPkb: order.finalPkb } : {}),
    ...(order.finalSwdkllj !== undefined ? { finalSwdkllj: order.finalSwdkllj } : {}),
    ...(order.finalDendaSwdkllj !== undefined ? { finalDendaSwdkllj: order.finalDendaSwdkllj } : {}),
    ...((order as any).generalCostVariables ? { generalCostVariables: (order as any).generalCostVariables } : {}),
    ...(Array.isArray(order.costBreakdown) && order.costBreakdown.length > 0 ? { costBreakdown: order.costBreakdown } : {}),
    ...(order.costSnapshot ? { costSnapshot: order.costSnapshot } : {}),
    namaPenerimaKeluar: (order as any).namaPenerimaKeluar || (order as any).namaPemilikRekeningKeluar || "-",
    metodePembayaranKeluar,
    namaRekeningKeluar,
    noRekeningKeluar,
    metodePembayaranMasuk,
    bankUangMasuk,
    noRekeningMasuk,
    "Nama Pemilik Rekening Masuk": namaRekeningMasuk,
    namaRekeningMasuk,
    paymentMethodIdMasuk: (order as any).paymentMethodIdMasuk || (order.payment as any)?.paymentMethodId || (invoice as any)?.paymentMethodId || undefined,
    paymentMethodIdKeluar: (order as any).paymentMethodIdKeluar || undefined,
    paymentMethodSnapshot: (order.payment as any)?.paymentMethodSnapshot || (invoice as any)?.paymentMethodSnapshot || undefined,
    "Jumlah Cashback": cashback,
    "Status": statusPengerjaan,
    "BPKB": bpkb,
    "Status BPKB": statusBPKB,
    "Dokumen": attachedDocsCount > 0 ? `${attachedDocsCount} Berkas` : "Belum Ada",
    attachedDocsCount,
    dokumenAwal: (order as any).dokumenAwal || order.rekapDocuments?.filter((d: any) => d.phase === "BEFORE" || d.phase === "INBOUND" || !d.phase) || [],
    dokumenAkhir: (order as any).dokumenAkhir || order.rekapDocuments?.filter((d: any) => d.phase === "AFTER" || d.category === "Dokumen Hasil") || [],
  };
}

