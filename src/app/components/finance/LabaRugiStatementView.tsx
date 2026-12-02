import { useState, useMemo } from "react";
import { Card } from "../ui/card";
import { FinanceStatusBadge } from "../ui/badge";
import { Button } from "../ui/button";
import { Input } from "../ui/input";
import { Label } from "../ui/label";
import { Switch } from "../ui/switch";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
} from "../ui/dialog";
import { formatRupiah, formatDateDDMMYYYY } from "../../utils/financeFormatters";
import {
  exportLabaRugiToPDF,
  LabaRugiExportParams,
} from "../../utils/financeExport";
import { useFinanceStore } from "../../data/financeStore";
import { toast } from "sonner";
import {
  CanonicalLabaRugiSummary,
  parseDateFlexible,
  isQuarantinedInvoice,
  isInternalTransferTransaction,
} from "../../../domain/finance/labaRugiCanonical";
import { classifyFinancialTransaction } from "../../../domain/finance/types";
import {
  DAY_MS,
  getWibPartsFromEpochMs,
  matchesPeriodWib,
} from "../../../domain/finance/datePeriod";
import {
  FileText,
  Search,
  RotateCcw,
  Loader2,
  AlertTriangle,
  AlertCircle,
  Calendar,
} from "lucide-react";
import {
  formatCustomPeriodRangeLabel,
  buildLabaRugiWaterfallSteps,
} from "../../../domain/finance/profitAnalyticsHelpers";
import {
  CustomPeriodPopupButton,
  CustomPeriodApplyPayload,
  CustomPeriodPopupMode,
} from "./CustomPeriodPopupButton";
import { LabaRugiWaterfallPanel } from "./LabaRugiWaterfallPanel";

type PeriodPreset = "today" | "this_week" | "this_month" | "last_month" | "this_year" | "all" | "custom";

const LABA_RUGI_PERIOD_OPTIONS: ReadonlyArray<{
  id: PeriodPreset;
  label: string;
}> = [
  { id: "today", label: "Hari Ini" },
  { id: "this_week", label: "Minggu Ini" },
  { id: "this_month", label: "Bulan Ini" },
  { id: "last_month", label: "Bulan Lalu" },
  { id: "this_year", label: "Tahun Ini" },
  { id: "all", label: "Semua Data" },
  { id: "custom", label: "Periode Kustom" },
];

interface GenericDrillDownRow {
  id: string | number;
  tanggal: string;
  invoiceOrOrder: string;
  keterangan: string;
  kategori: string;
  nominal: number;
  type: "in" | "out" | "neutral";
}

interface DrillDownModalState {
  isOpen: boolean;
  title: string;
  subtitle: string;
  totalNominal: number;
  rows: GenericDrillDownRow[];
}

export function LabaRugiStatementView() {
  const {
    getCanonicalLabaRugi,
    kasKantorList,
    kasMessengerList,
    invoices,
    belumBayarList,
  } = useFinanceStore();

  // 1. PERIOD FILTER STATES (Anchored in Asia/Jakarta WIB)
  const [activePreset, setActivePreset] = useState<PeriodPreset>("this_month");
  const today = useMemo(() => new Date(), []);

  const defaultDates = useMemo(() => {
    const wib = getWibPartsFromEpochMs(today.getTime()) || getWibPartsFromEpochMs(Date.now())!;
    const { year, month, day, dayOfWeek, ymd } = wib;
    const pad2 = (n: number) => String(n).padStart(2, "0");

    // This Week (Monday .. Sunday in WIB)
    const todayWibMidMs = Date.UTC(year, month - 1, day) - 7 * 3600 * 1000;
    const diffFromMon = (dayOfWeek + 6) % 7;
    const monStart = getWibPartsFromEpochMs(todayWibMidMs - diffFromMon * DAY_MS)!;
    const sunEnd = getWibPartsFromEpochMs(todayWibMidMs - diffFromMon * DAY_MS + 6 * DAY_MS)!;

    // This Month
    const lastDayThisMonth = new Date(Date.UTC(year, month, 0)).getUTCDate();
    const startThisMonth = `${year}-${pad2(month)}-01`;
    const endThisMonth = `${year}-${pad2(month)}-${pad2(lastDayThisMonth)}`;

    // Last Month
    const prevMonthYear = month === 1 ? year - 1 : year;
    const prevMonth = month === 1 ? 12 : month - 1;
    const lastDayPrevMonth = new Date(Date.UTC(prevMonthYear, prevMonth, 0)).getUTCDate();
    const startLastMonth = `${prevMonthYear}-${pad2(prevMonth)}-01`;
    const endLastMonth = `${prevMonthYear}-${pad2(prevMonth)}-${pad2(lastDayPrevMonth)}`;

    return {
      today: { start: ymd, end: ymd },
      thisWeek: { start: monStart.ymd, end: sunEnd.ymd },
      thisMonth: { start: startThisMonth, end: endThisMonth },
      lastMonth: { start: startLastMonth, end: endLastMonth },
      thisYear: { start: `${year}-01-01`, end: `${year}-12-31` },
    };
  }, [today]);

  const [startDate, setStartDate] = useState<string>(defaultDates.thisMonth.start);
  const [endDate, setEndDate] = useState<string>(defaultDates.thisMonth.end);
  const [customSubMode, setCustomSubMode] = useState<CustomPeriodPopupMode>("range");
  const [customMonthLabel, setCustomMonthLabel] = useState<string>("");

  const handleSelectPreset = (preset: PeriodPreset) => {
    setActivePreset(preset);
    setCustomMonthLabel("");
    if (preset === "today") {
      setStartDate(defaultDates.today.start);
      setEndDate(defaultDates.today.end);
    } else if (preset === "this_week") {
      setStartDate(defaultDates.thisWeek.start);
      setEndDate(defaultDates.thisWeek.end);
    } else if (preset === "this_month") {
      setStartDate(defaultDates.thisMonth.start);
      setEndDate(defaultDates.thisMonth.end);
    } else if (preset === "last_month") {
      setStartDate(defaultDates.lastMonth.start);
      setEndDate(defaultDates.lastMonth.end);
    } else if (preset === "this_year") {
      setStartDate(defaultDates.thisYear.start);
      setEndDate(defaultDates.thisYear.end);
    } else if (preset === "all" || preset === "custom") {
      setStartDate("");
      setEndDate("");
    }
  };

  const handleApplyCustomPeriod = (payload: CustomPeriodApplyPayload) => {
    setActivePreset("custom");
    setStartDate(payload.startDate);
    setEndDate(payload.endDate);
    setCustomSubMode(payload.mode);
    setCustomMonthLabel(payload.monthLabel || "");
  };

  const resetPeriodFilter = () => {
    setCustomSubMode("range");
    setCustomMonthLabel("");
    handleSelectPreset("this_month");
  };

  // Canonical period matcher (rejects null/empty/dash/invalid dates for any bounded period)
  const isDateInPeriod = (dateStr?: string | null): boolean => {
    if (activePreset === "all") return true;
    const d = parseDateFlexible(dateStr);
    if (!d) return false;
    return matchesPeriodWib(d, "custom", today, startDate, endDate);
  };

  // 2. RETRIEVE CANONICAL LABA RUGI SUMMARY
  const canonicalSummary: CanonicalLabaRugiSummary = useMemo(() => {
    if (activePreset === "all") {
      return getCanonicalLabaRugi("all");
    }
    return getCanonicalLabaRugi("custom", startDate, endDate);
  }, [getCanonicalLabaRugi, activePreset, startDate, endDate]);

  // 3. RETRIEVE KAS KANTOR & KAS MESSENGER MUTASI IN PERIOD (Aligned with Canonical P&L Exclusion Rules)
  const voidedKantorRefs = useMemo(() => {
    const refs = new Set<string>();
    (kasKantorList || []).forEach((item) => {
      const ket = String(item.keterangan || "");
      if (ket.includes("[VOID") || ket.includes("[BATAL")) {
        const m = ket.match(/\[Ref:\s*([^\]]+)\]/);
        if (m && m[1]) refs.add(m[1].trim());
      }
    });
    return refs;
  }, [kasKantorList]);

  const filteredKasKantor = useMemo(() => {
    return (kasKantorList || []).filter((item) => {
      const ket = String(item.keterangan || "");
      if (
        (item as any).is_void ||
        item.status === "VOIDED" ||
        ket.startsWith("[VOID") ||
        ket.startsWith("[BATAL")
      ) {
        return false;
      }
      const refMatch = ket.match(/\[Ref:\s*([^\]]+)\]/);
      if (refMatch && refMatch[1] && voidedKantorRefs.has(refMatch[1].trim())) {
        return false;
      }
      if (!isDateInPeriod(item.tanggal)) return false;

      if (isInternalTransferTransaction(item)) return false;
      const classification = classifyFinancialTransaction(item);
      if (
        classification === "INTERNAL_TRANSFER" ||
        classification === "CAPITAL_INJECTION" ||
        classification === "SAMSAT_PASS_THROUGH" ||
        classification === "CUSTOMER_REFUND"
      ) {
        return false;
      }
      return true;
    });
  }, [kasKantorList, voidedKantorRefs, startDate, endDate, activePreset]);

  const kasKantorUangMasuk = useMemo(() => {
    if (canonicalSummary.kasKantorDebitNonInternal !== undefined) {
      return canonicalSummary.kasKantorDebitNonInternal;
    }
    return filteredKasKantor.reduce((sum, item) => {
      const ket = String(item.keterangan || "").toLowerCase();
      const kat = String((item as any).kategori || "").toUpperCase();
      if (kat === "PEMBAYARAN_INVOICE" || ket.startsWith("penerimaan pembayaran invoice") || Boolean((item as any).invoiceNo)) {
        return sum;
      }
      return sum + Number(item.debit || 0);
    }, 0);
  }, [canonicalSummary, filteredKasKantor]);

  const kasKantorUangKeluar = useMemo(() => {
    return canonicalSummary.pengeluaranKantor + canonicalSummary.realizedCashback;
  }, [canonicalSummary]);

  const filteredKasMessenger = useMemo(() => {
    const voidedCounts = new Map<string, number>();
    (kasMessengerList || []).forEach((item) => {
      const ket = String(item.keterangan || "");
      if (ket.includes("[VOID") || ket.includes("[BATAL")) {
        const m = ket.match(/\[Ref:\s*([^\]]+)\]/);
        if (m && m[1]) {
          const ref = m[1].trim();
          voidedCounts.set(ref, (voidedCounts.get(ref) || 0) + 1);
        }
      }
    });
    const remainingCancel = new Map(voidedCounts);

    return (kasMessengerList || []).filter((item) => {
      const ket = String(item.keterangan || "");
      if ((item as any).is_void || ket.startsWith("[VOID") || ket.startsWith("[BATAL")) return false;
      const refMatch = ket.match(/\[Ref:\s*([^\]]+)\]/);
      const refId = ((item as any).reimbursementId || (refMatch && refMatch[1] ? refMatch[1].trim() : "")) || "";
      if (refId && (remainingCancel.get(refId) || 0) > 0) {
        remainingCancel.set(refId, (remainingCancel.get(refId) || 1) - 1);
        return false;
      }
      if (isInternalTransferTransaction(item)) return false;
      const classification = classifyFinancialTransaction(item);
      if (
        classification === "INTERNAL_TRANSFER" ||
        classification === "CAPITAL_INJECTION" ||
        classification === "SAMSAT_PASS_THROUGH"
      ) {
        return false;
      }
      return isDateInPeriod(item.tanggal);
    });
  }, [kasMessengerList, startDate, endDate, activePreset]);

  const kasMessengerUangMasuk = useMemo(() => {
    if (canonicalSummary.kasMessengerInNonInternal !== undefined) {
      return canonicalSummary.kasMessengerInNonInternal;
    }
    return filteredKasMessenger.reduce(
      (sum, item) => sum + Number(item.in ?? (item as any).masuk ?? (item as any).debit ?? 0),
      0
    );
  }, [canonicalSummary, filteredKasMessenger]);

  const kasMessengerUangKeluar = useMemo(() => {
    return canonicalSummary.pengeluaranMessenger;
  }, [canonicalSummary]);

  // Invoices filtered by period for Tagihan Customer & Pending Items (excludes quarantined & cancelled)
  const periodInvoices = useMemo(() => {
    return (invoices || []).filter((inv: any) => {
      if (isQuarantinedInvoice(inv)) return false;
      if (
        inv.status === "CANCELLED" ||
        inv.billingStatus === "CANCELLED" ||
        Boolean((inv as any).isCancelled) ||
        (inv as any).is_void === 1
      ) {
        return false;
      }
      const dStr = inv.tanggalBayar || inv.tanggal || inv.tanggalInvoice || (inv as any).createdAt || "";
      return isDateInPeriod(dStr);
    });
  }, [invoices, startDate, endDate, activePreset]);

  // Filtered unpaid invoices (Tagihan Customer)
  const filteredTagihanCustomer = useMemo(() => {
    return periodInvoices.filter((inv: any) => {
      const sisa = Number(inv.sisa ?? (inv as any).sisaTagihan ?? 0);
      return sisa > 0;
    });
  }, [periodInvoices]);

  const totalTagihanCustomer = useMemo(() => {
    return canonicalSummary.pendingUnpaidBalance;
  }, [canonicalSummary]);

  // Uncollected service profit margin portion of Tagihan Customer (Accrual service fee)
  const uncollectedServiceProfit = useMemo(() => {
    let sum = 0;
    filteredTagihanCustomer.forEach((inv: any) => {
      const total = Number(inv.totalTagihan ?? (inv as any).total_tagihan ?? 0);
      const sisa = Number(inv.sisa ?? (inv as any).sisaTagihan ?? 0);
      const samsat = Number(inv.biayaSamsat ?? (inv as any).biaya_samsat ?? 0);
      if (total > 0 && sisa > 0) {
        const profitPart = Math.max(0, total - samsat);
        sum += Math.round(profitPart * (sisa / total));
      }
    });
    return sum;
  }, [filteredTagihanCustomer]);

  // Helper: compute active overpayment on an invoice in period (customer Kelebihan Bayar)
  const computePendingOverpayment = (inv: any): number => {
    if (inv?.cashbackCompletionStatus === "COMPLETED" || Boolean(inv?.cashbackCompletedAt)) {
      return 0;
    }
    if (String(inv?.refundStatus || "").toUpperCase() === "PROCESSED") {
      return 0;
    }
    const explicit = Number(inv?.overpayment || 0);
    const total = Number(inv?.totalTagihan ?? inv?.total_tagihan ?? 0);
    const paid = Number(inv?.terbayar ?? inv?.dibayar ?? 0);
    const derived = total > 0 ? Math.max(0, paid - total) : 0;
    return Math.max(explicit, derived);
  };

  // Pending profit items from period
  const pendingProfitNominal = canonicalSummary.pendingProfit;

  // Cashback Terpending in Rekapitulasi table includes BOTH partner cashback pending AND customer Kelebihan Bayar pending
  const pendingCashbackNominal = useMemo(() => {
    let sum = 0;
    periodInvoices.forEach((inv: any) => {
      if (inv.cashbackCompletionStatus === "COMPLETED" || Boolean(inv.cashbackCompletedAt)) return;
      const cbNominal = Number(inv.cashback ?? inv.cashback_nominal ?? 0);
      const cbStatus = String(inv.cashbackStatus ?? inv.cashback_status ?? "PENDING").toUpperCase();
      if (cbNominal > 0 && cbStatus === "PENDING") {
        sum += cbNominal;
      }
      sum += computePendingOverpayment(inv);
    });
    return Math.max(sum, canonicalSummary.pendingCashback || 0);
  }, [periodInvoices, canonicalSummary.pendingCashback]);

  // Helper: real Data Penjualan inflows & outflows for Tabel Rekapitulasi Finansial
  // Includes active/unarchived or pre-verification receipts so Tabel Rekapitulasi reflects Data Penjualan values cleanly.
  const penjualanUangMasuk = useMemo(() => {
    const invoiceMasukSum = periodInvoices.reduce((sum: number, inv: any) => {
      const gross = Number(inv.terbayar ?? inv.dibayar ?? 0);
      const refunded = Number(inv.refundedAmount ?? (inv.refundStatus === "PROCESSED" ? (inv.overpayment || 0) : 0));
      return sum + Math.max(0, gross - refunded);
    }, 0);
    return Math.max(canonicalSummary.totalPemasukan, canonicalSummary.grossRevenue || 0, invoiceMasukSum);
  }, [periodInvoices, canonicalSummary.totalPemasukan, canonicalSummary.grossRevenue]);

  const penjualanUangKeluar = useMemo(() => {
    const invoiceKeluarSum = periodInvoices.reduce(
      (sum: number, inv: any) => sum + Math.max(0, Number(inv.biayaSamsat ?? inv.biaya_samsat ?? 0)),
      0
    );
    return Math.max(canonicalSummary.totalBiayaSamsat, invoiceKeluarSum);
  }, [periodInvoices, canonicalSummary.totalBiayaSamsat]);

  // 5. TOTAL ROW VALUES
  const totalColUangMasuk = penjualanUangMasuk + kasKantorUangMasuk + kasMessengerUangMasuk;
  const totalColUangKeluar = penjualanUangKeluar + kasKantorUangKeluar + kasMessengerUangKeluar;
  const totalColProfitPending = pendingProfitNominal;
  const totalColCashbackPending = pendingCashbackNominal;
  const totalColTagihanCustomer = totalTagihanCustomer;

  // 6. TOGGLE FILTERS FOR LABA RUGI BERSIH (DEFAULT: ALL OFF)
  const [includeProfitPending, setIncludeProfitPending] = useState<boolean>(false);
  const [includeCashbackPending, setIncludeCashbackPending] = useState<boolean>(false);
  const [includeTagihanCustomer, setIncludeTagihanCustomer] = useState<boolean>(false);

  // BASE LABA RUGI BERSIH (REALIZED TRANSACTIONS ONLY, WITHOUT DOUBLE COUNTING)
  const baseLabaBersih = canonicalSummary.labaRugiBersih;

  // FINAL LABA RUGI BERSIH BASED ON ACTIVE TOGGLES
  const finalLabaBersih = useMemo(() => {
    let result = baseLabaBersih;
    if (includeProfitPending) {
      result += pendingProfitNominal;
    }
    if (includeCashbackPending) {
      result -= pendingCashbackNominal;
    }
    if (includeTagihanCustomer) {
      result += uncollectedServiceProfit;
    }
    return result;
  }, [
    baseLabaBersih,
    includeProfitPending,
    includeCashbackPending,
    includeTagihanCustomer,
    pendingProfitNominal,
    pendingCashbackNominal,
    uncollectedServiceProfit,
  ]);

  const waterfallData = useMemo(
    () =>
      buildLabaRugiWaterfallSteps({
        totalPemasukan: canonicalSummary.totalPemasukan,
        totalPendapatanJasa: canonicalSummary.totalPendapatanJasa,
        pengeluaranKantor: canonicalSummary.pengeluaranKantor,
        pengeluaranMessenger: canonicalSummary.pengeluaranMessenger,
        realizedCashback: canonicalSummary.realizedCashback,
        baseLabaBersih,
        includeProfitPending,
        pendingProfitNominal,
        includeCashbackPending,
        pendingCashbackNominal,
        includeTagihanCustomer,
        uncollectedServiceProfit,
        finalLabaBersih,
      }),
    [
      canonicalSummary.totalPemasukan,
      canonicalSummary.totalPendapatanJasa,
      canonicalSummary.pengeluaranKantor,
      canonicalSummary.pengeluaranMessenger,
      canonicalSummary.realizedCashback,
      baseLabaBersih,
      includeProfitPending,
      pendingProfitNominal,
      includeCashbackPending,
      pendingCashbackNominal,
      includeTagihanCustomer,
      uncollectedServiceProfit,
      finalLabaBersih,
    ]
  );

  // 7. DRILL DOWN STATE & MODAL
  const [drillDown, setDrillDown] = useState<DrillDownModalState>({
    isOpen: false,
    title: "",
    subtitle: "",
    totalNominal: 0,
    rows: [],
  });

  const [drillDownSearch, setDrillDownSearch] = useState<string>("");

  const filteredDrillDownRows = useMemo(() => {
    if (!drillDownSearch.trim()) return drillDown.rows;
    const q = drillDownSearch.toLowerCase();
    return drillDown.rows.filter(
      (r) =>
        r.keterangan.toLowerCase().includes(q) ||
        r.invoiceOrOrder.toLowerCase().includes(q) ||
        r.tanggal.toLowerCase().includes(q) ||
        r.kategori.toLowerCase().includes(q)
    );
  }, [drillDown.rows, drillDownSearch]);

  const openDrillDown = (
    title: string,
    subtitle: string,
    rows: GenericDrillDownRow[],
    totalNominal: number
  ) => {
    setDrillDownSearch("");
    setDrillDown({
      isOpen: true,
      title,
      subtitle,
      totalNominal,
      rows,
    });
  };

  // Helper generators for drill-down rows
  const getPenjualanMasukRows = (): GenericDrillDownRow[] => {
    const canonicalRows = canonicalSummary.combinedTableData
      .filter((r) => r.type === "in")
      .map((r) => ({
        id: `pj-in-${r.id}`,
        tanggal: r.tanggal,
        invoiceOrOrder: r.invoice,
        keterangan: r.keterangan,
        kategori: "Penerimaan Customer",
        nominal: r.nominal,
        type: "in" as const,
      }));
    if (canonicalRows.length > 0 && canonicalSummary.totalPemasukan >= penjualanUangMasuk) {
      return canonicalRows;
    }
    return periodInvoices
      .filter((inv: any) => Number(inv.terbayar ?? inv.dibayar ?? 0) > 0)
      .map((inv: any) => {
        const gross = Number(inv.terbayar ?? inv.dibayar ?? 0);
        const refunded = Number(inv.refundedAmount ?? (inv.refundStatus === "PROCESSED" ? (inv.overpayment || 0) : 0));
        return {
          id: `pj-in-inv-${inv.id}`,
          tanggal: inv.tanggalBayar || inv.tanggal || "-",
          invoiceOrOrder: inv.invoice || inv.invoiceNo || inv.orderNo || "-",
          keterangan: `${inv.customer || "Customer"} - ${inv.jenisLayanan || inv.layanan || "Layanan Samsat"} (${inv.nopol || "-"})`,
          kategori: "Penerimaan Customer",
          nominal: Math.max(0, gross - refunded),
          type: "in" as const,
        };
      });
  };

  const getPenjualanKeluarRows = (): GenericDrillDownRow[] => {
    const canonicalRows = canonicalSummary.combinedTableData
      .filter((r) => r.type === "out" && r.kategori === "Biaya samsat")
      .map((r) => ({
        id: `pj-out-${r.id}`,
        tanggal: r.tanggal,
        invoiceOrOrder: r.invoice,
        keterangan: r.keterangan,
        kategori: "Biaya Pokok Samsat",
        nominal: r.nominal,
        type: "out" as const,
      }));
    if (canonicalRows.length > 0 && canonicalSummary.totalBiayaSamsat >= penjualanUangKeluar) {
      return canonicalRows;
    }
    return periodInvoices
      .filter((inv: any) => Number(inv.biayaSamsat ?? inv.biaya_samsat ?? 0) > 0)
      .map((inv: any) => ({
        id: `pj-out-inv-${inv.id}`,
        tanggal: inv.tanggal || "-",
        invoiceOrOrder: inv.invoice || inv.invoiceNo || inv.orderNo || "-",
        keterangan: `${inv.customer || "Customer"} - ${inv.jenisLayanan || inv.layanan || "Layanan Samsat"} (${inv.nopol || "-"})`,
        kategori: "Biaya Pokok Samsat",
        nominal: Number(inv.biayaSamsat ?? inv.biaya_samsat ?? 0),
        type: "out" as const,
      }));
  };

  const getKasKantorMasukRows = (): GenericDrillDownRow[] => {
    return filteredKasKantor
      .filter((k) => {
        const debit = Number(k.debit || 0);
        if (debit <= 0) return false;
        const ket = String(k.keterangan || "").toLowerCase();
        const kat = String((k as any).kategori || "").toUpperCase();
        if (kat === "PEMBAYARAN_INVOICE" || ket.startsWith("penerimaan pembayaran invoice") || Boolean((k as any).invoiceNo)) {
          return false;
        }
        return true;
      })
      .map((k) => ({
        id: `kk-in-${k.id}`,
        tanggal: k.tanggal,
        invoiceOrOrder: (k as any).invoiceNo || (k as any).orderNo || "-",
        keterangan: k.keterangan || "Uang Masuk Non-Invoice Kas Kantor",
        kategori: (k as any).kategori || "Debit Kas Kantor",
        nominal: Number(k.debit || 0),
        type: "in",
      }));
  };

  const getKasKantorKeluarRows = (): GenericDrillDownRow[] => {
    const officeOpex = canonicalSummary.combinedTableData
      .filter((r) => r.type === "out" && r.kategori === "Pengeluaran kantor")
      .map((r) => ({
        id: `kk-opex-${r.id}`,
        tanggal: r.tanggal,
        invoiceOrOrder: r.invoice || "-",
        keterangan: r.keterangan,
        kategori: "Pengeluaran Kantor",
        nominal: r.nominal,
        type: "out" as const,
      }));
    const cashbackRows = periodInvoices
      .filter((inv: any) => {
        const cb = Number(inv.cashback ?? inv.cashback_nominal ?? 0);
        const st = String(inv.cashbackStatus ?? inv.cashback_status ?? "").toUpperCase();
        return cb > 0 && (st === "REALIZED" || st === "PAID" || st === "PROCESSED");
      })
      .map((inv: any) => ({
        id: `kk-cb-${inv.id}`,
        tanggal: inv.cashbackPaidAt || inv.tanggalBayar || inv.tanggal || "-",
        invoiceOrOrder: inv.invoice || inv.invoiceNo || inv.orderNo || "-",
        keterangan: `Realisasi Cashback Rekanan - ${inv.customer || "-"}`,
        kategori: "Cashback Rekanan",
        nominal: Number(inv.cashbackPaidAmount || inv.cashback || inv.cashback_nominal || 0),
        type: "out" as const,
      }));
    return [...officeOpex, ...cashbackRows];
  };

  const getKasMessengerMasukRows = (): GenericDrillDownRow[] => {
    return filteredKasMessenger
      .filter((m) => Number(m.in ?? (m as any).masuk ?? (m as any).debit ?? 0) > 0)
      .map((m) => ({
        id: `km-in-${m.id}`,
        tanggal: m.tanggal,
        invoiceOrOrder: "-",
        keterangan: `${m.keterangan || "Penerimaan Eksternal Kas Messenger"} (${m.messenger || "Kurir"})`,
        kategori: m.jenis || "Debit Kas Messenger",
        nominal: Number(m.in ?? (m as any).masuk ?? (m as any).debit ?? 0),
        type: "in",
      }));
  };

  const getKasMessengerKeluarRows = (): GenericDrillDownRow[] => {
    return canonicalSummary.combinedTableData
      .filter((r) => r.type === "out" && r.kategori.startsWith("Pengeluaran messenger"))
      .map((r) => ({
        id: `km-out-${r.id}`,
        tanggal: r.tanggal,
        invoiceOrOrder: r.invoice || "-",
        keterangan: r.keterangan,
        kategori: r.kategori,
        nominal: r.nominal,
        type: "out",
      }));
  };

  const getProfitPendingRows = (): GenericDrillDownRow[] => {
    return periodInvoices
      .filter((inv: any) => {
        const costVer = String(inv.costVerificationStatus || (inv as any).cost_verification_status || "");
        const rawSamsat = Number(inv.biayaSamsat || (inv as any).biaya_samsat || 0);
        const total = Number(inv.totalTagihan || (inv as any).total_tagihan || 0);
        return costVer === "PENDING_VERIFICATION" || rawSamsat > total;
      })
      .map((inv: any) => ({
        id: `pp-${inv.id}`,
        tanggal: inv.tanggal || (inv as any).createdAt || "-",
        invoiceOrOrder: inv.invoice || (inv as any).invoice_no || inv.orderNo || "-",
        keterangan: `${inv.customer || "Customer"} - ${(inv as any).jenisLayanan || inv.layanan || "Layanan Samsat"} (Pending Verifikasi SKKP)`,
        kategori: "Profit Terpending",
        nominal: Math.max(0, Number(inv.totalTagihan || 0) - Number(inv.biayaSamsat || 0)),
        type: "neutral",
      }));
  };

  const getCashbackPendingRows = (): GenericDrillDownRow[] => {
    const rows: GenericDrillDownRow[] = [];
    periodInvoices.forEach((inv: any) => {
      if (inv.cashbackCompletionStatus === "COMPLETED" || Boolean(inv.cashbackCompletedAt)) return;
      const cbNominal = Number(inv.cashback ?? inv.cashback_nominal ?? 0);
      const cbStatus = String(inv.cashbackStatus ?? inv.cashback_status ?? "PENDING").toUpperCase();
      if (cbNominal > 0 && cbStatus === "PENDING") {
        rows.push({
          id: `cb-${inv.id}`,
          tanggal: inv.tanggal || (inv as any).createdAt || "-",
          invoiceOrOrder: inv.invoice || (inv as any).invoice_no || inv.orderNo || "-",
          keterangan: `${inv.customer || "Customer"} - Komitmen rabat/cashback kemitraan belum dicairkan`,
          kategori: "Cashback Terpending",
          nominal: cbNominal,
          type: "out",
        });
      }
      const overpaymentNominal = computePendingOverpayment(inv);
      if (overpaymentNominal > 0) {
        rows.push({
          id: `ovp-${inv.id}`,
          tanggal: inv.tanggalBayar || inv.tanggal || (inv as any).createdAt || "-",
          invoiceOrOrder: inv.invoice || (inv as any).invoice_no || inv.orderNo || "-",
          keterangan: `${inv.customer || "Customer"} - Kelebihan pembayaran pelanggan menunggu pengembalian`,
          kategori: "Kelebihan Bayar",
          nominal: overpaymentNominal,
          type: "out",
        });
      }
    });
    return rows;
  };

  const getTagihanCustomerRows = (): GenericDrillDownRow[] => {
    return filteredTagihanCustomer.map((inv: any) => ({
      id: `tc-${inv.id}`,
      tanggal: inv.tanggal || (inv as any).createdAt || "-",
      invoiceOrOrder: inv.invoice || (inv as any).invoice_no || inv.orderNo || "-",
      keterangan: `${inv.customer || "Customer"} - Sisa piutang tagihan berkas ${(inv as any).jenisLayanan || inv.layanan || "Samsat"}`,
      kategori: "Piutang Tagihan",
      nominal: Number(inv.sisa ?? (inv as any).sisaTagihan ?? 0),
      type: "neutral",
    }));
  };

  // 8. EXPORT STATE & HANDLER (Export PDF)
  const [isExporting, setIsExporting] = useState<"download" | "print" | null>(null);

  const getExportParams = (): LabaRugiExportParams => {
    const periodLabel =
      activePreset === "all"
        ? "Semua Data"
        : activePreset === "today"
        ? `Hari Ini (${formatDateDDMMYYYY(startDate)})`
        : activePreset === "this_week"
        ? `Minggu Ini (${formatDateDDMMYYYY(startDate)} s.d ${formatDateDDMMYYYY(endDate)})`
        : activePreset === "this_month"
        ? `Bulan Ini (${formatDateDDMMYYYY(startDate)} s.d ${formatDateDDMMYYYY(endDate)})`
        : activePreset === "last_month"
        ? `Bulan Lalu (${formatDateDDMMYYYY(startDate)} s.d ${formatDateDDMMYYYY(endDate)})`
        : activePreset === "this_year"
        ? `Tahun Ini (${formatDateDDMMYYYY(startDate)} s.d ${formatDateDDMMYYYY(endDate)})`
        : customSubMode === "month" && customMonthLabel && startDate && endDate
        ? `${customMonthLabel} (${formatCustomPeriodRangeLabel(startDate, endDate)})`
        : `${formatDateDDMMYYYY(startDate)} s.d ${formatDateDDMMYYYY(endDate)}`;

    const basisText =
      !includeProfitPending && !includeCashbackPending && !includeTagihanCustomer
        ? "Transaksi Aktual Terealisasi"
        : "Penyesuaian Komponen Pilihan";

    return {
      periodLabel,
      startDate,
      endDate,
      componentFilters: {
        includeProfitPending,
        includeCashbackPending,
        includeTagihanCustomer,
      },
      labaBersih: {
        amount: finalLabaBersih,
        baseAmount: baseLabaBersih,
        isSurplus: finalLabaBersih >= 0,
        basisText,
      },
      tableRows: [
        {
          sumber: "Data Penjualan",
          uangMasuk: penjualanUangMasuk,
          uangKeluar: penjualanUangKeluar,
          profitPending: pendingProfitNominal,
          cashbackPending: pendingCashbackNominal,
          tagihanCustomer: totalTagihanCustomer,
        },
        {
          sumber: "Kas Kantor",
          uangMasuk: kasKantorUangMasuk,
          uangKeluar: kasKantorUangKeluar,
          profitPending: 0,
          cashbackPending: 0,
          tagihanCustomer: 0,
        },
        {
          sumber: "Kas Messenger",
          uangMasuk: kasMessengerUangMasuk,
          uangKeluar: kasMessengerUangKeluar,
          profitPending: 0,
          cashbackPending: 0,
          tagihanCustomer: 0,
        },
        {
          sumber: "TOTAL",
          uangMasuk: totalColUangMasuk,
          uangKeluar: totalColUangKeluar,
          profitPending: totalColProfitPending,
          cashbackPending: totalColCashbackPending,
          tagihanCustomer: totalColTagihanCustomer,
        },
      ],
    };
  };

  const handleExportPDF = (action: "download" | "print") => {
    if (isExporting) return;
    setIsExporting(action);
    try {
      const params = getExportParams();
      exportLabaRugiToPDF(params, action);
      if (action === "download") {
        toast.success("Dokumen PDF Laba Rugi siap disimpan.");
      } else {
        toast.success("Membuka jendela cetak Laporan Laba Rugi.");
      }
    } catch (err: any) {
      toast.error(err.message || "Gagal memproses dokumen PDF.");
    } finally {
      setTimeout(() => setIsExporting(null), 600);
    }
  };

  const periodDisplayLabel = useMemo(() => {
    if (activePreset === "all") return "Semua Data";
    if (activePreset === "today") return `Hari Ini (${formatDateDDMMYYYY(startDate)})`;
    if (activePreset === "this_week") {
      return `Minggu Ini (${formatDateDDMMYYYY(startDate)} s.d ${formatDateDDMMYYYY(endDate)})`;
    }
    if (activePreset === "this_month") {
      return `Bulan Ini (${formatDateDDMMYYYY(startDate)} s.d ${formatDateDDMMYYYY(endDate)})`;
    }
    if (activePreset === "last_month") {
      return `Bulan Lalu (${formatDateDDMMYYYY(startDate)} s.d ${formatDateDDMMYYYY(endDate)})`;
    }
    if (activePreset === "this_year") {
      return `Tahun Ini (${formatDateDDMMYYYY(startDate)} s.d ${formatDateDDMMYYYY(endDate)})`;
    }
    if (customSubMode === "month" && customMonthLabel && startDate && endDate) {
      return `${customMonthLabel} (${formatCustomPeriodRangeLabel(startDate, endDate)})`;
    }
    if (startDate && endDate) {
      return `${formatDateDDMMYYYY(startDate)} s.d ${formatDateDDMMYYYY(endDate)}`;
    }
    if (startDate) return `Mulai ${formatDateDDMMYYYY(startDate)}`;
    if (endDate) return `Sampai ${formatDateDDMMYYYY(endDate)}`;
    return "Periode Kustom";
  }, [activePreset, customSubMode, customMonthLabel, startDate, endDate]);

  const isPeriodModifiedFromDefault = activePreset !== "this_month";

  return (
    <div
      style={{ fontFamily: '"Inter", var(--font-family-sans)' }}
      className="flex-1 flex flex-col min-h-0 min-w-0 w-full space-y-5 lg:space-y-6 pb-8 antialiased text-slate-700 dark:text-slate-200"
    >
      {/* ========================================================= */}
      {/* 1. FILTER PERIODE (KONSISTEN DENGAN HALAMAN PROFIT)       */}
      {/* ========================================================= */}
      <Card className="p-3.5 sm:p-4 rounded-xl border border-slate-200/80 dark:border-slate-800 bg-card shadow-none space-y-3">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
          {/* Preset Buttons + Popup Periode Kustom */}
          <div className="flex items-center gap-1.5 flex-wrap">
            <span className="text-[12px] font-medium text-slate-500 dark:text-slate-400 mr-1">
              Periode:
            </span>
            {LABA_RUGI_PERIOD_OPTIONS.map((preset) => {
              const isActive = activePreset === preset.id;
              const btnClass = `h-8 sm:h-7 px-2.5 rounded-lg text-[12px] sm:text-[12.5px] border transition-colors cursor-pointer ${
                isActive
                  ? "bg-slate-800 text-white border-slate-800 dark:bg-slate-100 dark:text-slate-900 dark:border-slate-100 font-medium"
                  : "bg-transparent border-slate-200/80 dark:border-slate-700/80 text-slate-600 dark:text-slate-300 hover:bg-slate-100/70 dark:hover:bg-slate-800/60 hover:text-slate-800 font-normal"
              }`;

              if (preset.id === "custom") {
                return (
                  <CustomPeriodPopupButton
                    key={preset.id}
                    isActive={isActive}
                    appliedStartDate={startDate}
                    appliedEndDate={endDate}
                    appliedSubMode={customSubMode}
                    onApply={handleApplyCustomPeriod}
                    buttonClassName={btnClass}
                  />
                );
              }

              return (
                <button
                  key={preset.id}
                  type="button"
                  aria-pressed={isActive}
                  onClick={() => handleSelectPreset(preset.id)}
                  className={btnClass}
                >
                  {preset.label}
                </button>
              );
            })}
          </div>

          <Button
            type="button"
            variant="ghost"
            size="sm"
            disabled={!isPeriodModifiedFromDefault}
            onClick={resetPeriodFilter}
            className="h-8 sm:h-7 px-2 text-[12px] font-normal gap-1.5 text-slate-500 hover:text-slate-800 dark:text-slate-400 dark:hover:text-slate-100 hover:bg-slate-100/80 dark:hover:bg-slate-800/70 disabled:opacity-45 self-start sm:self-auto shrink-0"
          >
            <RotateCcw className="w-3 h-3" />
            <span>Reset Filter</span>
          </Button>
        </div>

        {/* Indikator periode kustom aktif (hanya muncul setelah Terapkan ditekan) */}
        {activePreset === "custom" && (startDate || endDate) && (
          <div className="pt-2 border-t border-slate-200/70 dark:border-slate-800 flex items-center gap-2 text-[12px] text-slate-600 dark:text-slate-300">
            <Calendar className="w-3.5 h-3.5 text-slate-400 shrink-0" />
            <span>
              Periode aktif:{" "}
              <span className="font-medium text-slate-800 dark:text-slate-100">
                {periodDisplayLabel}
              </span>
            </span>
          </div>
        )}
      </Card>

      {/* ========================================================= */}
      {/* 2. DIAGRAM JEMBATAN LABA RUGI (WATERFALL)                 */}
      {/* ========================================================= */}
      <LabaRugiWaterfallPanel
        waterfall={waterfallData}
        periodLabel={periodDisplayLabel}
      />

      {/* ========================================================= */}
      {/* 3. TABEL UTAMA: 3 SUMBER TRANSAKSI & 6 KOLOM WAJIB        */}
      {/* ========================================================= */}
      <Card className="p-4 sm:p-5 lg:p-6 rounded-xl border border-slate-200/80 dark:border-slate-800 bg-card shadow-none flex flex-col shrink-0 min-w-0 overflow-hidden">
        <div className="mb-4 pb-3 border-b border-slate-200/70 dark:border-slate-800 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="space-y-1 min-w-0">
            <h2 className="text-[16px] sm:text-[17px] font-medium text-slate-800 dark:text-slate-100 leading-snug">
              Tabel Rekapitulasi Finansial
            </h2>
            <p className="text-[12.5px] sm:text-[13px] font-normal text-slate-500 dark:text-slate-400">
              Periode {periodDisplayLabel}
            </p>
          </div>

          <div className="flex items-center gap-2 shrink-0 self-start sm:self-auto">
            <Button
              variant="outline"
              size="sm"
              onClick={() => handleExportPDF("download")}
              disabled={isExporting !== null}
              className="h-8 text-[13px] font-medium gap-1.5 border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:bg-slate-100/70 dark:hover:bg-slate-800"
            >
              {isExporting === "download" ? (
                <Loader2 className="w-3.5 h-3.5 animate-spin" />
              ) : (
                <FileText className="w-3.5 h-3.5" />
              )}
              <span>Export PDF</span>
            </Button>
          </div>
        </div>

        <div className="app-table-scroll w-full max-w-full overflow-x-auto rounded-lg border border-slate-200/80 dark:border-slate-800 bg-white dark:bg-card">
          <table className="finance-table w-full min-w-[895px] text-[13px] sm:text-[14px] text-left border-collapse">
            <thead className="finance-table__header bg-slate-50/80 dark:bg-slate-900/70 text-slate-500 dark:text-slate-400 text-[12px] sm:text-[12.5px] tracking-wide border-b border-slate-200/80 dark:border-slate-800">
              <tr>
                <th className="py-3 px-3 font-medium min-w-[170px]">Sumber Transaksi</th>
                <th className="py-3 px-3 font-medium text-right min-w-[140px]">
                  Uang Masuk
                </th>
                <th className="py-3 px-3 font-medium text-right min-w-[140px]">
                  Uang Keluar
                </th>
                <th className="py-3 px-3 font-medium text-right min-w-[145px]">
                  Profit Terpending
                </th>
                <th className="py-3 px-3 font-medium text-right min-w-[155px]">
                  Cashback Terpending
                </th>
                <th className="py-3 px-3 font-medium text-right min-w-[145px]">
                  Tagihan Customer
                </th>
              </tr>
            </thead>
            <tbody className="finance-table__body divide-y divide-slate-200/70 dark:divide-slate-800 text-[13px] sm:text-[14px] font-normal text-slate-700 dark:text-slate-200 bg-white dark:bg-card">
              {/* BARIS 1: DATA PENJUALAN */}
              <tr className="bg-white dark:bg-card hover:bg-slate-50/55 dark:hover:bg-slate-900/30 transition-colors">
                <td className="py-3 px-3 font-medium text-slate-800 dark:text-slate-100">
                  Data Penjualan
                </td>
                {/* Uang Masuk */}
                <td className="py-3 px-3 text-right font-normal tabular-nums">
                  <button
                    type="button"
                    onClick={() =>
                      openDrillDown(
                        "Data Penjualan — Uang Masuk",
                        "Seluruh penerimaan pembayaran konsumen yang sah terverifikasi",
                        getPenjualanMasukRows(),
                        penjualanUangMasuk
                      )
                    }
                    className={`hover:underline focus:outline-none cursor-pointer tabular-nums ${
                      penjualanUangMasuk === 0
                        ? "text-slate-400 dark:text-slate-500"
                        : "text-slate-800 dark:text-slate-100"
                    }`}
                    title="Klik untuk rincian transaksi"
                  >
                    {formatRupiah(penjualanUangMasuk)}
                  </button>
                </td>
                {/* Uang Keluar */}
                <td className="py-3 px-3 text-right font-normal tabular-nums">
                  <button
                    type="button"
                    onClick={() =>
                      openDrillDown(
                        "Data Penjualan — Uang Keluar",
                        "Biaya pokok resmi Samsat yang diakui proporsional",
                        getPenjualanKeluarRows(),
                        penjualanUangKeluar
                      )
                    }
                    className={`hover:underline focus:outline-none cursor-pointer tabular-nums ${
                      penjualanUangKeluar === 0
                        ? "text-slate-400 dark:text-slate-500"
                        : "text-slate-800 dark:text-slate-100"
                    }`}
                    title="Klik untuk rincian transaksi"
                  >
                    {formatRupiah(penjualanUangKeluar)}
                  </button>
                </td>
                {/* Profit Terpending */}
                <td className="py-3 px-3 text-right font-normal tabular-nums">
                  <button
                    type="button"
                    onClick={() =>
                      openDrillDown(
                        "Data Penjualan — Profit Terpending",
                        "Estimasi margin berkas menunggu verifikasi biaya Samsat (SKKP)",
                        getProfitPendingRows(),
                        pendingProfitNominal
                      )
                    }
                    className={`hover:underline focus:outline-none cursor-pointer tabular-nums ${
                      pendingProfitNominal === 0
                        ? "text-slate-400 dark:text-slate-500"
                        : "text-slate-700 dark:text-slate-200"
                    }`}
                    title="Klik untuk rincian transaksi"
                  >
                    {formatRupiah(pendingProfitNominal)}
                  </button>
                </td>
                {/* Cashback Terpending */}
                <td className="py-3 px-3 text-right font-normal tabular-nums">
                  <button
                    type="button"
                    onClick={() =>
                      openDrillDown(
                        "Data Penjualan — Cashback Terpending",
                        "Komitmen rabat kemitraan yang belum dicairkan",
                        getCashbackPendingRows(),
                        pendingCashbackNominal
                      )
                    }
                    className={`hover:underline focus:outline-none cursor-pointer tabular-nums ${
                      pendingCashbackNominal === 0
                        ? "text-slate-400 dark:text-slate-500"
                        : "text-slate-700 dark:text-slate-200"
                    }`}
                    title="Klik untuk rincian transaksi"
                  >
                    {formatRupiah(pendingCashbackNominal)}
                  </button>
                </td>
                {/* Tagihan Customer */}
                <td className="py-3 px-3 text-right font-normal tabular-nums">
                  <button
                    type="button"
                    onClick={() =>
                      openDrillDown(
                        "Data Penjualan — Tagihan Customer",
                        "Sisa piutang tagihan pelanggan atas invoice yang belum lunas",
                        getTagihanCustomerRows(),
                        totalTagihanCustomer
                      )
                    }
                    className={`hover:underline focus:outline-none cursor-pointer tabular-nums ${
                      totalTagihanCustomer === 0
                        ? "text-slate-400 dark:text-slate-500"
                        : "text-slate-700 dark:text-slate-200"
                    }`}
                    title="Klik untuk rincian transaksi"
                  >
                    {formatRupiah(totalTagihanCustomer)}
                  </button>
                </td>
              </tr>

              {/* BARIS 2: KAS KANTOR */}
              <tr className="bg-white dark:bg-card hover:bg-slate-50/55 dark:hover:bg-slate-900/30 transition-colors">
                <td className="py-3 px-3 font-medium text-slate-800 dark:text-slate-100">
                  Kas Kantor
                </td>
                {/* Uang Masuk */}
                <td className="py-3 px-3 text-right font-normal tabular-nums">
                  <button
                    type="button"
                    onClick={() =>
                      openDrillDown(
                        "Kas Kantor — Uang Masuk",
                        "Mutasi debit kas kantor & penerimaan rekening bank",
                        getKasKantorMasukRows(),
                        kasKantorUangMasuk
                      )
                    }
                    className={`hover:underline focus:outline-none cursor-pointer tabular-nums ${
                      kasKantorUangMasuk === 0
                        ? "text-slate-400 dark:text-slate-500"
                        : "text-slate-800 dark:text-slate-100"
                    }`}
                    title="Klik untuk rincian mutasi kas kantor"
                  >
                    {formatRupiah(kasKantorUangMasuk)}
                  </button>
                </td>
                {/* Uang Keluar */}
                <td className="py-3 px-3 text-right font-normal tabular-nums">
                  <button
                    type="button"
                    onClick={() =>
                      openDrillDown(
                        "Kas Kantor — Uang Keluar",
                        "Pengeluaran operasional kantor & kredit rekening bank",
                        getKasKantorKeluarRows(),
                        kasKantorUangKeluar
                      )
                    }
                    className={`hover:underline focus:outline-none cursor-pointer tabular-nums ${
                      kasKantorUangKeluar === 0
                        ? "text-slate-400 dark:text-slate-500"
                        : "text-slate-800 dark:text-slate-100"
                    }`}
                    title="Klik untuk rincian mutasi kas kantor"
                  >
                    {formatRupiah(kasKantorUangKeluar)}
                  </button>
                </td>
                {/* Profit Terpending */}
                <td className="py-3 px-3 text-right text-slate-400 dark:text-slate-500 tabular-nums">
                  {formatRupiah(0)}
                </td>
                {/* Cashback Terpending */}
                <td className="py-3 px-3 text-right text-slate-400 dark:text-slate-500 tabular-nums">
                  {formatRupiah(0)}
                </td>
                {/* Tagihan Customer */}
                <td className="py-3 px-3 text-right text-slate-400 dark:text-slate-500 tabular-nums">
                  {formatRupiah(0)}
                </td>
              </tr>

              {/* BARIS 3: KAS MESSENGER */}
              <tr className="bg-white dark:bg-card hover:bg-slate-50/55 dark:hover:bg-slate-900/30 transition-colors">
                <td className="py-3 px-3 font-medium text-slate-800 dark:text-slate-100">
                  Kas Messenger
                </td>
                {/* Uang Masuk */}
                <td className="py-3 px-3 text-right font-normal tabular-nums">
                  <button
                    type="button"
                    onClick={() =>
                      openDrillDown(
                        "Kas Messenger — Uang Masuk",
                        "Penerimaan top up & panjar operasional kurir",
                        getKasMessengerMasukRows(),
                        kasMessengerUangMasuk
                      )
                    }
                    className={`hover:underline focus:outline-none cursor-pointer tabular-nums ${
                      kasMessengerUangMasuk === 0
                        ? "text-slate-400 dark:text-slate-500"
                        : "text-slate-800 dark:text-slate-100"
                    }`}
                    title="Klik untuk rincian mutasi kas messenger"
                  >
                    {formatRupiah(kasMessengerUangMasuk)}
                  </button>
                </td>
                {/* Uang Keluar */}
                <td className="py-3 px-3 text-right font-normal tabular-nums">
                  <button
                    type="button"
                    onClick={() =>
                      openDrillDown(
                        "Kas Messenger — Uang Keluar",
                        "Pengeluaran lapangan kurir (BBM, tol, parkir & samsat)",
                        getKasMessengerKeluarRows(),
                        kasMessengerUangKeluar
                      )
                    }
                    className={`hover:underline focus:outline-none cursor-pointer tabular-nums ${
                      kasMessengerUangKeluar === 0
                        ? "text-slate-400 dark:text-slate-500"
                        : "text-slate-800 dark:text-slate-100"
                    }`}
                    title="Klik untuk rincian mutasi kas messenger"
                  >
                    {formatRupiah(kasMessengerUangKeluar)}
                  </button>
                </td>
                {/* Profit Terpending */}
                <td className="py-3 px-3 text-right text-slate-400 dark:text-slate-500 tabular-nums">
                  {formatRupiah(0)}
                </td>
                {/* Cashback Terpending */}
                <td className="py-3 px-3 text-right text-slate-400 dark:text-slate-500 tabular-nums">
                  {formatRupiah(0)}
                </td>
                {/* Tagihan Customer */}
                <td className="py-3 px-3 text-right text-slate-400 dark:text-slate-500 tabular-nums">
                  {formatRupiah(0)}
                </td>
              </tr>
            </tbody>

            {/* BARIS 4: TOTAL KESELURUHAN */}
            <tfoot className="finance-table__footer bg-slate-50/80 dark:bg-slate-900/50 text-slate-800 dark:text-slate-100 border-t border-slate-200 dark:border-slate-800 text-[13px] sm:text-[14px]">
              <tr>
                <td className="py-3 px-3 text-left font-medium text-[12px] text-slate-500 dark:text-slate-400 uppercase tracking-wider">
                  TOTAL
                </td>
                <td className="py-3 px-3 text-right font-semibold text-emerald-700 dark:text-emerald-400 tabular-nums">
                  <button
                    type="button"
                    onClick={() =>
                      openDrillDown(
                        "Total Uang Masuk Keseluruhan",
                        "Gabungan seluruh penerimaan dari Penjualan, Kas Kantor, dan Kas Messenger",
                        [
                          ...getPenjualanMasukRows(),
                          ...getKasKantorMasukRows(),
                          ...getKasMessengerMasukRows(),
                        ],
                        totalColUangMasuk
                      )
                    }
                    className="hover:underline focus:outline-none cursor-pointer"
                  >
                    {formatRupiah(totalColUangMasuk)}
                  </button>
                </td>
                <td className="py-3 px-3 text-right font-semibold text-rose-700 dark:text-rose-400 tabular-nums">
                  <button
                    type="button"
                    onClick={() =>
                      openDrillDown(
                        "Total Uang Keluar Keseluruhan",
                        "Gabungan seluruh pengeluaran dari Biaya Samsat, Kas Kantor, dan Kas Messenger",
                        [
                          ...getPenjualanKeluarRows(),
                          ...getKasKantorKeluarRows(),
                          ...getKasMessengerKeluarRows(),
                        ],
                        totalColUangKeluar
                      )
                    }
                    className="hover:underline focus:outline-none cursor-pointer"
                  >
                    {formatRupiah(totalColUangKeluar)}
                  </button>
                </td>
                <td className="py-3 px-3 text-right font-medium text-slate-700 dark:text-slate-200 tabular-nums">
                  <button
                    type="button"
                    onClick={() =>
                      openDrillDown(
                        "Total Profit Terpending",
                        "Total estimasi margin profit yang masih menunggu verifikasi SKKP",
                        getProfitPendingRows(),
                        totalColProfitPending
                      )
                    }
                    className="hover:underline focus:outline-none cursor-pointer"
                  >
                    {formatRupiah(totalColProfitPending)}
                  </button>
                </td>
                <td className="py-3 px-3 text-right font-medium text-slate-700 dark:text-slate-200 tabular-nums">
                  <button
                    type="button"
                    onClick={() =>
                      openDrillDown(
                        "Total Cashback Terpending",
                        "Total komitmen rabat yang belum dicairkan ke pelanggan/mitra",
                        getCashbackPendingRows(),
                        totalColCashbackPending
                      )
                    }
                    className="hover:underline focus:outline-none cursor-pointer"
                  >
                    {formatRupiah(totalColCashbackPending)}
                  </button>
                </td>
                <td className="py-3 px-3 text-right font-medium text-slate-700 dark:text-slate-200 tabular-nums">
                  <button
                    type="button"
                    onClick={() =>
                      openDrillDown(
                        "Total Tagihan Customer",
                        "Total sisa piutang tagihan pelanggan dari invoice belum lunas",
                        getTagihanCustomerRows(),
                        totalColTagihanCustomer
                      )
                    }
                    className="hover:underline focus:outline-none cursor-pointer"
                  >
                    {formatRupiah(totalColTagihanCustomer)}
                  </button>
                </td>
              </tr>
            </tfoot>
          </table>
        </div>
      </Card>

      {/* ========================================================= */}
      {/* 4. KOMPONEN YANG DIPERHITUNGKAN (3 TOGGLES)               */}
      {/* ========================================================= */}
      <Card className="p-4 sm:p-5 lg:p-6 rounded-xl border border-slate-200/80 dark:border-slate-800 bg-card shadow-none space-y-4">
        <div className="space-y-1 pb-3 border-b border-slate-200/70 dark:border-slate-800">
          <h3 className="text-[16px] sm:text-[17px] font-medium text-slate-800 dark:text-slate-100 leading-snug">
            Komponen yang Diperhitungkan
          </h3>
          <p className="text-[12.5px] sm:text-[13px] font-normal text-slate-500 dark:text-slate-400">
            Sertakan komponen akrual di bawah untuk melihat pengaruhnya terhadap Laba Rugi Bersih (default tidak diperhitungkan).
          </p>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-3 gap-3 sm:gap-4">
          {/* TOGGLE 1: PROFIT TERPENDING */}
          <div className="p-3.5 rounded-lg border border-slate-200/80 dark:border-slate-800 bg-slate-50/40 dark:bg-slate-900/30 flex flex-col justify-between gap-2">
            <div className="flex items-center justify-between gap-2">
              <Label className="text-[13px] font-medium text-slate-700 dark:text-slate-200 cursor-pointer">
                Profit Terpending
              </Label>
              <Switch
                checked={includeProfitPending}
                onCheckedChange={setIncludeProfitPending}
              />
            </div>
            <div className="flex items-baseline justify-between gap-2">
              <span className="text-[15px] font-medium text-slate-800 dark:text-slate-100 tabular-nums">
                {formatRupiah(pendingProfitNominal)}
              </span>
              <span
                className={`text-[12px] font-normal ${
                  includeProfitPending
                    ? "text-emerald-700 dark:text-emerald-400"
                    : "text-slate-400 dark:text-slate-500"
                }`}
              >
                {includeProfitPending ? "+ Menambah Laba" : "Diabaikan"}
              </span>
            </div>
          </div>

          {/* TOGGLE 2: CASHBACK TERPENDING */}
          <div className="p-3.5 rounded-lg border border-slate-200/80 dark:border-slate-800 bg-slate-50/40 dark:bg-slate-900/30 flex flex-col justify-between gap-2">
            <div className="flex items-center justify-between gap-2">
              <Label className="text-[13px] font-medium text-slate-700 dark:text-slate-200 cursor-pointer">
                Cashback Terpending
              </Label>
              <Switch
                checked={includeCashbackPending}
                onCheckedChange={setIncludeCashbackPending}
              />
            </div>
            <div className="flex items-baseline justify-between gap-2">
              <span className="text-[15px] font-medium text-slate-800 dark:text-slate-100 tabular-nums">
                {formatRupiah(pendingCashbackNominal)}
              </span>
              <span
                className={`text-[12px] font-normal ${
                  includeCashbackPending
                    ? "text-rose-700 dark:text-rose-400"
                    : "text-slate-400 dark:text-slate-500"
                }`}
              >
                {includeCashbackPending ? "- Mengurangi Laba" : "Diabaikan"}
              </span>
            </div>
          </div>

          {/* TOGGLE 3: TAGIHAN CUSTOMER */}
          <div className="p-3.5 rounded-lg border border-slate-200/80 dark:border-slate-800 bg-slate-50/40 dark:bg-slate-900/30 flex flex-col justify-between gap-2">
            <div className="flex items-center justify-between gap-2">
              <Label className="text-[13px] font-medium text-slate-700 dark:text-slate-200 cursor-pointer">
                Tagihan Customer
              </Label>
              <Switch
                checked={includeTagihanCustomer}
                onCheckedChange={setIncludeTagihanCustomer}
              />
            </div>
            <div className="flex items-baseline justify-between gap-2">
              <span className="text-[15px] font-medium text-slate-800 dark:text-slate-100 tabular-nums">
                {formatRupiah(totalTagihanCustomer)}
              </span>
              <span
                className={`text-[12px] font-normal tabular-nums ${
                  includeTagihanCustomer
                    ? "text-slate-700 dark:text-slate-200"
                    : "text-slate-400 dark:text-slate-500"
                }`}
              >
                {includeTagihanCustomer
                  ? `+ Margin Jasa (${formatRupiah(uncollectedServiceProfit)})`
                  : "Diabaikan"}
              </span>
            </div>
          </div>
        </div>
      </Card>

      {/* ========================================================= */}
      {/* 5. HASIL AKHIR: LABA RUGI BERSIH (SECTION PALING BAWAH)   */}
      {/* ========================================================= */}
      <Card className="p-4 sm:p-5 lg:p-6 rounded-xl border border-slate-200/80 dark:border-slate-800 bg-card shadow-none space-y-3">
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-3">
          <div className="space-y-1 min-w-0">
            <div className="flex items-center gap-2.5 flex-wrap">
              <h2 className="text-[16px] sm:text-[17px] font-medium text-slate-800 dark:text-slate-100 leading-snug">
                Laba Rugi Bersih
              </h2>
              <FinanceStatusBadge
                status={finalLabaBersih >= 0 ? "Surplus Usaha" : "Defisit Operasional"}
                domain="ledger"
                isDeficit={finalLabaBersih < 0}
              />
            </div>
            <p className="text-[12.5px] sm:text-[13px] font-normal text-slate-500 dark:text-slate-400">
              Periode: {periodDisplayLabel}
            </p>
          </div>

          <div className="flex flex-col md:items-end shrink-0">
            <div
              className={`text-[24px] sm:text-[28px] font-semibold tracking-tight tabular-nums leading-tight ${
                finalLabaBersih >= 0
                  ? "text-slate-800 dark:text-slate-100"
                  : "text-rose-700 dark:text-rose-400"
              }`}
            >
              {finalLabaBersih < 0 ? "-" : ""}
              {formatRupiah(Math.abs(finalLabaBersih))}
            </div>
            {baseLabaBersih !== finalLabaBersih && (
              <span className="text-[12px] font-normal text-slate-500 dark:text-slate-400 mt-1 tabular-nums">
                Realisasi Dasar: {formatRupiah(baseLabaBersih)}
              </span>
            )}
          </div>
        </div>

        {(includeProfitPending ||
          includeCashbackPending ||
          includeTagihanCustomer ||
          (canonicalSummary.invalidDateCount && canonicalSummary.invalidDateCount > 0)) && (
          <div className="pt-3 border-t border-slate-200/70 dark:border-slate-800 flex items-center gap-x-4 gap-y-1.5 flex-wrap text-[12px] font-normal text-slate-500 dark:text-slate-400 tabular-nums">
            {includeProfitPending && (
              <span>
                Profit Pending:{" "}
                <span className="font-medium text-slate-700 dark:text-slate-200">
                  +{formatRupiah(pendingProfitNominal)}
                </span>
              </span>
            )}
            {includeCashbackPending && (
              <span>
                Cashback Pending:{" "}
                <span className="font-medium text-rose-700 dark:text-rose-400">
                  -{formatRupiah(pendingCashbackNominal)}
                </span>
              </span>
            )}
            {includeTagihanCustomer && (
              <span>
                Margin Jasa Tagihan:{" "}
                <span className="font-medium text-slate-700 dark:text-slate-200">
                  +{formatRupiah(uncollectedServiceProfit)}
                </span>
              </span>
            )}
            {canonicalSummary.invalidDateCount && canonicalSummary.invalidDateCount > 0 ? (
              <span className="inline-flex items-center gap-1.5 text-amber-700 dark:text-amber-400 ml-auto">
                <AlertTriangle className="w-3.5 h-3.5 shrink-0" />
                <span>
                  {canonicalSummary.invalidDateCount} data bertanggal tidak valid dikecualikan dari periode
                </span>
              </span>
            ) : null}
          </div>
        )}
      </Card>

      {/* ========================================================= */}
      {/* 6. MODAL RINCIAN TRANSAKSI (DRILL-DOWN)                   */}
      {/* ========================================================= */}
      <Dialog
        open={drillDown.isOpen}
        onOpenChange={(open) => setDrillDown((prev) => ({ ...prev, isOpen: open }))}
      >
        <DialogContent
          style={{ fontFamily: '"Inter", var(--font-family-sans)' }}
          className="max-w-4xl max-h-[85vh] flex flex-col p-5 bg-card border-slate-200/80 dark:border-slate-800 shadow-lg"
        >
          <DialogHeader className="border-b border-slate-200/70 dark:border-slate-800 pb-3">
            <div className="flex items-center justify-between gap-3 pr-6">
              <div>
                <DialogTitle className="text-[16px] sm:text-[17px] font-medium text-slate-800 dark:text-slate-100">
                  {drillDown.title}
                </DialogTitle>
                <DialogDescription className="text-[12.5px] font-normal text-slate-500 dark:text-slate-400 mt-0.5">
                  {drillDown.subtitle}
                </DialogDescription>
              </div>
              <span className="text-[12px] font-normal text-slate-500 dark:text-slate-400 tabular-nums shrink-0">
                {drillDown.rows.length} transaksi
              </span>
            </div>
          </DialogHeader>

          {/* Drill Down Controls */}
          <div className="py-2.5 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div className="relative flex-1 max-w-sm">
              <Search className="w-3.5 h-3.5 absolute left-2.5 top-2.5 text-slate-400" />
              <Input
                type="text"
                placeholder="Cari transaksi, invoice, tanggal..."
                value={drillDownSearch}
                onChange={(e) => setDrillDownSearch(e.target.value)}
                className="h-8 text-[13px] pl-8 bg-background font-normal border-slate-200 dark:border-slate-700"
              />
            </div>

            <div className="flex items-center gap-2 shrink-0">
              <span className="text-[12px] font-normal text-slate-500 dark:text-slate-400">
                Total Nominal:
              </span>
              <span className="text-[14px] font-semibold text-slate-800 dark:text-slate-100 tabular-nums">
                {formatRupiah(drillDown.totalNominal)}
              </span>
            </div>
          </div>

          {/* Drill Down Table */}
          <div className="app-table-scroll overflow-x-auto overflow-y-auto max-h-[50vh] rounded-lg border border-slate-200/80 dark:border-slate-800 bg-white dark:bg-card">
            <table className="finance-table w-full text-[13px] text-left border-collapse">
              <thead className="finance-table__header bg-slate-50/80 dark:bg-slate-900/70 text-slate-500 dark:text-slate-400 text-[12px] tracking-wide sticky top-0 z-10 border-b border-slate-200/80 dark:border-slate-800">
                <tr>
                  <th className="py-2.5 px-3 text-center w-12 font-medium">No.</th>
                  <th className="py-2.5 px-3 w-28 font-medium">Tanggal</th>
                  <th className="py-2.5 px-3 w-36 font-medium">No. Invoice / Order</th>
                  <th className="py-2.5 px-3 min-w-[200px] font-medium">Keterangan Transaksi</th>
                  <th className="py-2.5 px-3 w-36 font-medium">Kategori</th>
                  <th className="py-2.5 px-3 text-right w-32 font-medium">Nominal (Rp)</th>
                </tr>
              </thead>
              <tbody className="finance-table__body divide-y divide-slate-200/70 dark:divide-slate-800 font-normal text-slate-700 dark:text-slate-200 bg-white dark:bg-card">
                {filteredDrillDownRows.length > 0 ? (
                  filteredDrillDownRows.map((row, idx) => (
                    <tr
                      key={row.id || idx}
                      className="bg-white dark:bg-card hover:bg-slate-50/55 dark:hover:bg-slate-900/30 transition-colors"
                    >
                      <td className="py-2.5 px-3 text-center font-mono text-[12px] text-slate-400 tabular-nums">
                        {idx + 1}
                      </td>
                      <td className="py-2.5 px-3 text-[12.5px] text-slate-500 dark:text-slate-400 tabular-nums">
                        {formatDateDDMMYYYY(row.tanggal || "-")}
                      </td>
                      <td className="py-2.5 px-3 font-mono text-[12.5px] font-normal text-slate-700 dark:text-slate-200">
                        {row.invoiceOrOrder || "-"}
                      </td>
                      <td className="py-2.5 px-3 text-[13px] text-slate-700 dark:text-slate-200">
                        {row.keterangan || "-"}
                      </td>
                      <td className="py-2.5 px-3 text-[12.5px] text-slate-500 dark:text-slate-400">
                        {row.kategori}
                      </td>
                      <td
                        className={`py-2.5 px-3 text-right text-[13px] font-medium tabular-nums ${
                          row.type === "in"
                            ? "text-emerald-700 dark:text-emerald-400"
                            : row.type === "out"
                              ? "text-rose-700 dark:text-rose-400"
                              : "text-slate-800 dark:text-slate-100"
                        }`}
                      >
                        {row.type === "in" ? "+" : row.type === "out" ? "-" : ""}
                        {formatRupiah(row.nominal)}
                      </td>
                    </tr>
                  ))
                ) : (
                  <tr>
                    <td colSpan={6} className="py-8 text-center text-slate-500 dark:text-slate-400 text-[13px] font-normal">
                      Tidak ada transaksi yang sesuai dengan filter pencarian rincian.
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        </DialogContent>
      </Dialog>
    </div>
  );
}
