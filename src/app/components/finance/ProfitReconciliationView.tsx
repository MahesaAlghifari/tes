import { useState, useMemo, useEffect, useRef } from "react";
import { Card } from "../ui/card";
import { FinanceStatusBadge } from "../ui/badge";
import { Button } from "../ui/button";
import { Label } from "../ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "../ui/select";
import { formatRupiah, formatDateDDMMYYYY } from "../../utils/financeFormatters";
import {
  exportProfitToPDF,
  ProfitExportGroup,
  ProfitExportParams,
} from "../../utils/financeExport";
import { useFinanceStore, PenjualanContractCategory, ProfitItem } from "../../data/financeStore";
import { usePaymentMethods } from "../../data/paymentMethodStore";
import { useServiceStore } from "../../data/serviceStore";
import {
  CanonicalPaymentMethodRecord,
  ProfitPaymentBreakdownEntry,
  buildPaymentMethodLabelMap,
  resolveCanonicalPaymentMethod,
  formatPaymentMethodDisplayLabel,
  matchesWibDateRange,
  normalizeProfitCategoryKey,
} from "../../../domain/finance/paymentMethodCanonical";
import {
  reconcileSalesAndProfitRows,
  applyProfitRowFilters,
} from "../../../domain/finance/profitReconciliationCanonical";
import {
  ProfitChartMetric,
  ServiceProfitAggregationRow,
  aggregateProfitGroupsWithActiveServices,
  buildActiveServiceCatalogEntries,
  buildSalesTrendSeries,
  computeServiceMetricInsights,
  formatCustomPeriodRangeLabel,
} from "../../../domain/finance/profitAnalyticsHelpers";
import {
  CustomPeriodPopupButton,
  CustomPeriodApplyPayload,
  CustomPeriodPopupMode,
} from "./CustomPeriodPopupButton";
import { SalesTrendChartPanel } from "./SalesTrendChartPanel";
import { toast } from "sonner";
import {
  CANONICAL_SALES_CATEGORIES,
  CANONICAL_SERVICES_METADATA,
} from "../DataPenjualan";
import {
  Calendar,
  CreditCard,
  Layers,
  RotateCcw,
  ChevronDown,
  ChevronUp,
  FileText,
  Loader2,
  AlertCircle,
  RefreshCw,
} from "lucide-react";

export type ProfitPeriodPreset =
  | "today"
  | "week"
  | "month"
  | "last_month"
  | "year"
  | "all"
  | "custom";

export function resolveProfitPeriodSelection(mode: ProfitPeriodPreset): {
  startDate: string;
  endDate: string;
} {
  if (mode === "custom") {
    return { startDate: "", endDate: "" };
  }
  return getProfitPeriodPresetRange(mode);
}

const PROFIT_PERIOD_OPTIONS: ReadonlyArray<{
  id: ProfitPeriodPreset;
  label: string;
}> = [
  { id: "today", label: "Hari Ini" },
  { id: "week", label: "Minggu Ini" },
  { id: "month", label: "Bulan Ini" },
  { id: "last_month", label: "Bulan Lalu" },
  { id: "year", label: "Tahun Ini" },
  { id: "all", label: "Semua Data" },
  { id: "custom", label: "Periode Kustom" },
];

function getWibTodayIso(): string {
  return new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Jakarta",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(new Date());
}

function getProfitPeriodPresetRange(
  preset: "today" | "week" | "month" | "last_month" | "year" | "all"
): { startDate: string; endDate: string } {
  if (preset === "all") {
    return { startDate: "", endDate: "" };
  }
  const todayStr = getWibTodayIso();
  const [yStr, mStr, dStr] = todayStr.split("-");
  const y = Number(yStr);
  const m = Number(mStr);
  const d = Number(dStr);
  const pad = (n: number) => String(n).padStart(2, "0");
  const fmt = (dt: Date) =>
    `${dt.getUTCFullYear()}-${pad(dt.getUTCMonth() + 1)}-${pad(dt.getUTCDate())}`;

  if (preset === "today") {
    return { startDate: todayStr, endDate: todayStr };
  }
  if (preset === "week") {
    const base = new Date(Date.UTC(y, m - 1, d));
    const dayOfWeek = base.getUTCDay();
    const diffToMon = dayOfWeek === 0 ? -6 : 1 - dayOfWeek;
    const start = new Date(base);
    start.setUTCDate(base.getUTCDate() + diffToMon);
    const end = new Date(start);
    end.setUTCDate(start.getUTCDate() + 6);
    return { startDate: fmt(start), endDate: fmt(end) };
  }
  if (preset === "month") {
    const lastDay = new Date(Date.UTC(y, m, 0)).getUTCDate();
    return {
      startDate: `${y}-${pad(m)}-01`,
      endDate: `${y}-${pad(m)}-${pad(lastDay)}`,
    };
  }
  if (preset === "last_month") {
    const prevDate = new Date(Date.UTC(y, m - 2, 1));
    const py = prevDate.getUTCFullYear();
    const pm = prevDate.getUTCMonth() + 1;
    const lastDay = new Date(Date.UTC(py, pm, 0)).getUTCDate();
    return {
      startDate: `${py}-${pad(pm)}-01`,
      endDate: `${py}-${pad(pm)}-${pad(lastDay)}`,
    };
  }
  return {
    startDate: `${y}-01-01`,
    endDate: `${y}-12-31`,
  };
}

/**
 * Normalizes payment method name to a clean, canonical string without decorative icons.
 * Strictly filters out payment schemes/timing such as "Bayar di Awal", "Bayar di Akhir", "Tempo".
 * Never defaults NULL/empty strings to "Tunai".
 */
export function normalizeBankMethodName(raw?: string | null): string {
  return formatPaymentMethodDisplayLabel(raw, { fallback: "" });
}

/**
 * Normalizes outflow bank/cash channel without decorative icons.
 */
export function normalizeOutflowBankName(raw?: string | null): string {
  if (!raw || typeof raw !== "string") return "Kas Kantor";
  const s = raw.toLowerCase().trim();
  if (
    s.includes("cash") ||
    s.includes("tunai") ||
    s.includes("kas fisik") ||
    s.includes("kas messenger") ||
    s.includes("kas kantor")
  ) {
    return "Kas Kantor";
  }
  if (s.includes("cimb")) return "Bank CIMB Niaga";
  if (s.includes("bca")) return "Bank BCA";
  if (s.includes("muamalat")) return "Bank Muamalat";
  if (s.includes("mandiri")) return "Bank Mandiri";
  if (s.includes("bri")) return "Bank BRI";
  if (s.includes("bni")) return "Bank BNI";
  return raw;
}

/**
 * Extracts true payment method from order/invoice/contract row.
 * Strictly ignores "Skema Pembayaran" and NEVER falls back NULL/empty values to "Tunai".
 */
export function extractRealPaymentMethod(
  item: any,
  paymentMethods: CanonicalPaymentMethodRecord[] = []
): string {
  if (!item) return "";

  if (paymentMethods.length > 0) {
    const resolved = resolveCanonicalPaymentMethod(
      {
        id: item.paymentMethodId || item.metodePembayaranId || item.payment?.paymentMethodId,
        snapshot: item.paymentMethodSnapshot || item.payment_method_snapshot || item.payment?.paymentMethodSnapshot,
        metode: item.metodePembayaran || item["Metode Pembayaran"] || item.payment?.metodePembayaran,
        namaBank: item.namaBank || item.bank || item["Nama Bank"] || item.payment?.namaBank || item.payment?.bank,
        nomorRekening: item.nomorRekening || item.noRekening || item["Nomor Rekening"],
      },
      paymentMethods
    );
    if (resolved) {
      return buildPaymentMethodLabelMap(paymentMethods).get(resolved.id)?.displayLabel || resolved.nama_metode;
    }
  }

  if (
    typeof item.paymentMethodLabel === "string" &&
    item.paymentMethodLabel.trim() &&
    item.paymentMethodLabel !== "-" &&
    item.paymentMethodLabel !== "Belum Dibayar"
  ) {
    return item.paymentMethodLabel.trim();
  }

  const candidates = [
    item["Metode Pembayaran"],
    item.metodePembayaran,
    item.payment?.metodePembayaran,
    item.payment?.bank,
    item.payment?.namaBank,
    item.invoice?.metodePembayaran,
    item.invoice?.bank,
    item["Nama Bank"],
    item.namaBank,
    item.bank,
    item.rekening,
    item.paymentMethod,
    item.payment_method,
    item.metodePencairan,
  ];

  for (const c of candidates) {
    if (typeof c === "string" && c.trim()) {
      const norm = normalizeBankMethodName(c);
      if (norm) return norm;
    }
  }

  const snap =
    item.paymentMethodSnapshot ||
    item.payment_method_snapshot ||
    item.payment?.paymentMethodSnapshot;
  if (snap) {
    try {
      const parsed = typeof snap === "string" ? JSON.parse(snap) : snap;
      const b = parsed.bank || parsed.nama_metode;
      if (b) {
        const norm = normalizeBankMethodName(b);
        if (norm) return norm;
      }
    } catch {}
  }

  return "";
}

function matchesDateRange(dateStr?: string | null, start?: string, end?: string): boolean {
  return matchesWibDateRange(dateStr, start, end);
}

export type ServiceProfitGroup = ServiceProfitAggregationRow;

export interface ProfitFilterQueryParams {
  paymentMethodId?: string;
  startDate?: string;
  endDate?: string;
  category?: string;
}

/**
 * Coordinates one authoritative filtered-profit fetch cycle with AbortController
 * cancellation, stale-response sequence protection, and deterministic loading cleanup.
 */
export async function executeProfitFilterFetch(params: {
  filters: ProfitFilterQueryParams;
  seq: number;
  getCurrentSeq: () => number;
  isCancelled: () => boolean;
  signal?: AbortSignal;
  fetcher: (
    filters?: ProfitFilterQueryParams,
    options?: { signal?: AbortSignal }
  ) => Promise<ProfitItem[] | null>;
  onLoading: (loading: boolean) => void;
  onSuccess: (rows: ProfitItem[]) => void;
  onError: (message: string) => void;
}): Promise<void> {
  const {
    filters,
    seq,
    getCurrentSeq,
    isCancelled,
    signal,
    fetcher,
    onLoading,
    onSuccess,
    onError,
  } = params;

  onLoading(true);
  try {
    const data = await fetcher(filters, signal ? { signal } : undefined);
    if (!isCancelled() && seq === getCurrentSeq()) {
      if (Array.isArray(data)) {
        onSuccess(data);
      } else {
        onError("Respons filter profit dari server tidak valid.");
      }
    }
  } catch (err: any) {
    if (err?.name === "AbortError" || isCancelled() || seq !== getCurrentSeq()) {
      return;
    }
    onError(err?.message || "Gagal memuat data profit terfilter dari server.");
  } finally {
    if (!isCancelled() && seq === getCurrentSeq()) {
      onLoading(false);
    }
  }
}

export function ProfitReconciliationView() {
  const {
    profitList: storeProfitData,
    fetchFilteredProfitList,
    getContractData,
    profitPendingList,
    cashbackPendingList,
    belumBayarList,
    isLoading: isFinanceLoading,
    profitError,
    error: financeError,
    refresh: refreshFinanceStore,
  } = useFinanceStore();
  const {
    methods: allPaymentMethods,
    refresh: refreshPaymentMethods,
    ensureLoaded: ensurePaymentMethodsLoaded,
    isLoading: isPaymentMethodsLoading,
    error: pmError,
  } = usePaymentMethods();
  const {
    activeServices,
    isLoading: isServicesLoading,
    error: servicesError,
    refreshServices,
  } = useServiceStore();

  // SECTION 1: FILTER & VIEW STATES
  const [periodMode, setPeriodMode] = useState<ProfitPeriodPreset>("all");
  const [startDate, setStartDate] = useState<string>("");
  const [endDate, setEndDate] = useState<string>("");
  const [customSubMode, setCustomSubMode] = useState<CustomPeriodPopupMode>("range");
  const [customMonthLabel, setCustomMonthLabel] = useState<string>("");
  const [selectedMethod, setSelectedMethod] = useState<string>("ALL");
  const [selectedCategory, setSelectedCategory] = useState<string>("ALL");
  const [chartMetric, setChartMetric] = useState<ProfitChartMetric>("jumlah_berkas");
  const [serverFilteredProfit, setServerFilteredProfit] = useState<ProfitItem[] | null>(null);
  const [isFilterLoading, setIsFilterLoading] = useState<boolean>(false);
  const [filterError, setFilterError] = useState<string | null>(null);
  const [retryCounter, setRetryCounter] = useState<number>(0);
  const fetchSeqRef = useRef(0);

  useEffect(() => {
    void ensurePaymentMethodsLoaded();
  }, [ensurePaymentMethodsLoaded]);

  const hasActiveFilter =
    selectedMethod !== "ALL" ||
    Boolean(startDate) ||
    Boolean(endDate) ||
    selectedCategory !== "ALL";

  const effectiveProfitError =
    (hasActiveFilter ? filterError : null) ||
    profitError?.message ||
    financeError?.message ||
    pmError ||
    servicesError ||
    null;

  const isProfitLoading =
    isFinanceLoading ||
    isPaymentMethodsLoading ||
    isServicesLoading ||
    (hasActiveFilter && isFilterLoading);

  useEffect(() => {
    if (!hasActiveFilter) {
      setServerFilteredProfit(null);
      setIsFilterLoading(false);
      setFilterError(null);
      return;
    }

    const seq = ++fetchSeqRef.current;
    const controller = typeof AbortController !== "undefined" ? new AbortController() : null;
    let cancelled = false;
    setFilterError(null);

    void executeProfitFilterFetch({
      filters: {
        paymentMethodId: selectedMethod !== "ALL" ? selectedMethod : undefined,
        startDate: startDate || undefined,
        endDate: endDate || undefined,
        category: selectedCategory !== "ALL" ? selectedCategory : undefined,
      },
      seq,
      getCurrentSeq: () => fetchSeqRef.current,
      isCancelled: () => cancelled,
      signal: controller?.signal,
      fetcher: fetchFilteredProfitList,
      onLoading: setIsFilterLoading,
      onSuccess: (rows) => {
        setServerFilteredProfit(rows);
        setFilterError(null);
      },
      onError: (message) => {
        setServerFilteredProfit([]);
        setFilterError(message);
      },
    });

    return () => {
      cancelled = true;
      controller?.abort();
    };
  }, [hasActiveFilter, selectedMethod, startDate, endDate, selectedCategory, storeProfitData, retryCounter]);

  const handleRetryProfit = async () => {
    setFilterError(null);
    await Promise.all([
      refreshFinanceStore().catch(() => undefined),
      refreshPaymentMethods().catch(() => undefined),
      refreshServices().catch(() => undefined),
    ]);
    if (hasActiveFilter) {
      setRetryCounter((c) => c + 1);
    }
  };

  // SECTION 2: EXPANDABLE ROW STATE
  const [expandedBreakdown, setExpandedBreakdown] = useState<Record<string, boolean>>({});
  const toggleBreakdown = (catKey: string) => {
    setExpandedBreakdown((prev) => ({
      ...prev,
      [catKey]: !prev[catKey],
    }));
  };

  const handleSelectPeriodMode = (mode: ProfitPeriodPreset) => {
    setPeriodMode(mode);
    setCustomMonthLabel("");
    const range = resolveProfitPeriodSelection(mode);
    setStartDate(range.startDate);
    setEndDate(range.endDate);
  };

  const handleApplyCustomPeriod = (payload: CustomPeriodApplyPayload) => {
    setPeriodMode("custom");
    setStartDate(payload.startDate);
    setEndDate(payload.endDate);
    setCustomSubMode(payload.mode);
    setCustomMonthLabel(payload.monthLabel || "");
  };

  const resetFilters = () => {
    setPeriodMode("all");
    setStartDate("");
    setEndDate("");
    setCustomSubMode("range");
    setCustomMonthLabel("");
    setSelectedMethod("ALL");
    setSelectedCategory("ALL");
    setServerFilteredProfit(null);
  };

  const paymentLabelMap = useMemo(
    () => buildPaymentMethodLabelMap(allPaymentMethods),
    [allPaymentMethods]
  );

  // Authoritative active service catalog sourced from Master Data -> Layanan
  const activeServiceCatalog = useMemo(
    () => buildActiveServiceCatalogEntries(activeServices),
    [activeServices]
  );

  // Helper to resolve canonical payment method ID & breakdown for a row
  const resolveRowPaymentInfo = (
    src: any,
    uangMasukVal: number
  ): {
    paymentMethodId: string | null;
    paymentMethodIds: string[];
    paymentMethodLabel: string;
    paymentBreakdown: ProfitPaymentBreakdownEntry[];
    hasVerifiedPayment: boolean;
  } => {
    const rawBreakdown: ProfitPaymentBreakdownEntry[] = Array.isArray(src?.paymentBreakdown)
      ? src.paymentBreakdown
      : [];

    if (rawBreakdown.length > 0) {
      const normalizedBreakdown = rawBreakdown.map((b) => {
        const matchedPm =
          (b.paymentMethodId && allPaymentMethods.find((m) => m.id === b.paymentMethodId)) ||
          resolveCanonicalPaymentMethod(
            {
              id: b.paymentMethodId,
              metode: b.paymentMethodLabel,
              namaBank: b.namaBank,
              nomorRekening: b.nomorRekening,
            },
            allPaymentMethods
          );
        const id = matchedPm ? matchedPm.id : b.paymentMethodId || null;
        const label = matchedPm
          ? paymentLabelMap.get(matchedPm.id)?.displayLabel || matchedPm.nama_metode
          : b.paymentMethodLabel || "Belum Terhubung";
        return {
          ...b,
          paymentMethodId: id,
          paymentMethodLabel: label,
        };
      });

      const primary = normalizedBreakdown[normalizedBreakdown.length - 1];
      const ids = Array.from(
        new Set(normalizedBreakdown.map((b) => b.paymentMethodId).filter((id): id is string => Boolean(id)))
      );
      return {
        paymentMethodId: primary.paymentMethodId,
        paymentMethodIds: ids,
        paymentMethodLabel: primary.paymentMethodLabel,
        paymentBreakdown: normalizedBreakdown,
        hasVerifiedPayment: true,
      };
    }

    const matchedPm = resolveCanonicalPaymentMethod(
      {
        id: src?.paymentMethodId || src?.metodePembayaranId,
        snapshot: src?.paymentMethodSnapshot || src?.payment_method_snapshot,
        metode:
          src?.metodePembayaran ||
          src?.["Metode Pembayaran"] ||
          src?.["Metode Pembayaran Masuk"] ||
          src?.metodePembayaranMasuk,
        namaBank:
          src?.namaBank ||
          src?.bank ||
          src?.["Nama Bank"] ||
          src?.["Bank Uang Masuk"] ||
          src?.bankUangMasuk,
        nomorRekening:
          src?.nomorRekening ||
          src?.noRekening ||
          src?.["Nomor Rekening"] ||
          src?.["Nomor Rekening Masuk"] ||
          src?.["Nomor Rekening Pengirim"] ||
          src?.noRekeningPengirim,
      },
      allPaymentMethods
    );
    const label = matchedPm
      ? paymentLabelMap.get(matchedPm.id)?.displayLabel || matchedPm.nama_metode
      : extractRealPaymentMethod(src, allPaymentMethods) ||
        (uangMasukVal <= 0 ? "Belum Bayar" : "Belum Terhubung");

    const id = matchedPm ? matchedPm.id : src?.paymentMethodId || null;
    const singleEntry: ProfitPaymentBreakdownEntry = {
      paymentMethodId: id,
      paymentMethodLabel: label,
      paymentMethodStatus: matchedPm ? matchedPm.status : null,
      metodePencairan: src?.metodePencairan || "-",
      namaBank: matchedPm ? matchedPm.bank || "" : src?.namaBank || src?.["Bank Uang Masuk"] || "",
      nomorRekening: matchedPm
        ? matchedPm.nomor_rekening || ""
        : src?.nomorRekening || src?.["Nomor Rekening Pengirim"] || src?.["Nomor Rekening Masuk"] || "",
      namaPemilikRekening: matchedPm ? matchedPm.nama_rekening || "" : src?.namaPemilikRekening || "",
      nominal: uangMasukVal,
      count: 1,
    };

    return {
      paymentMethodId: id,
      paymentMethodIds: id ? [id] : [],
      paymentMethodLabel: label,
      paymentBreakdown: [singleEntry],
      hasVerifiedPayment: Boolean(id || uangMasukVal > 0),
    };
  };

  const unfilteredUsedMethodIds = useMemo(() => {
    const ids = new Set<string>();
    (storeProfitData || []).forEach((p: any) => {
      if (!p) return;
      if (p?.paymentMethodId) ids.add(String(p.paymentMethodId));
      if (Array.isArray(p?.paymentMethodIds)) {
        p.paymentMethodIds.forEach((id: string) => {
          if (id) ids.add(String(id));
        });
      }
      if (Array.isArray(p?.paymentBreakdown)) {
        p.paymentBreakdown.forEach((b: any) => {
          if (b?.paymentMethodId) ids.add(String(b.paymentMethodId));
        });
      }
    });
    return ids;
  }, [storeProfitData]);

  const dropdownPaymentOptions = useMemo(() => {
    const active = allPaymentMethods.filter(
      (m) => String(m.status || "").trim().toLowerCase() === "aktif"
    );
    const inactiveUsed = allPaymentMethods.filter(
      (m) =>
        String(m.status || "").trim().toLowerCase() !== "aktif" &&
        unfilteredUsedMethodIds.has(m.id)
    );
    return [...active, ...inactiveUsed].map((m) => ({
      id: m.id,
      label: paymentLabelMap.get(m.id)?.dropdownLabel || m.nama_metode,
      status: m.status,
    }));
  }, [allPaymentMethods, unfilteredUsedMethodIds, paymentLabelMap]);

  // 1. GATHER ALL VERIFIED SALES DATA FROM AUTHORITATIVE BACKEND / DATA PENJUALAN
  const { rows: allRawSalesRows, dataExceptions } = useMemo(() => {
    if (effectiveProfitError) {
      return { rows: [], dataExceptions: [] };
    }
    const activeProfitSource = serverFilteredProfit !== null ? serverFilteredProfit : storeProfitData;
    return reconcileSalesAndProfitRows({
      categories: CANONICAL_SALES_CATEGORIES,
      getCategoryRows: (catKey) => getContractData(catKey as PenjualanContractCategory) || [],
      profitSource: activeProfitSource || [],
      serviceMetadata: CANONICAL_SERVICES_METADATA,
      resolveRowPaymentInfo,
    });
  }, [storeProfitData, serverFilteredProfit, getContractData, allPaymentMethods, paymentLabelMap, effectiveProfitError]);

  // 2. APPLY ACTIVE FILTERS
  const filteredSalesRows = useMemo(() => {
    return applyProfitRowFilters(allRawSalesRows, {
      startDate,
      endDate,
      selectedCategory,
      selectedMethod,
    });
  }, [allRawSalesRows, startDate, endDate, selectedMethod, selectedCategory]);

  // Dynamic category filter options combining active Master Data services + any historical category keys
  const categoryFilterOptions = useMemo(() => {
    const map = new Map<string, string>();
    for (const svc of activeServiceCatalog) {
      map.set(svc.categoryKey, svc.serviceTitle);
    }
    for (const row of allRawSalesRows) {
      if (row.categoryKey && !map.has(row.categoryKey)) {
        map.set(
          row.categoryKey,
          row.serviceTitle ||
            CANONICAL_SERVICES_METADATA[row.categoryKey as keyof typeof CANONICAL_SERVICES_METADATA]?.title ||
            row.categoryKey
        );
      }
    }
    return Array.from(map.entries()).map(([key, label]) => ({ key, label }));
  }, [activeServiceCatalog, allRawSalesRows]);

  // 3. AGGREGATE ACROSS ALL ACTIVE MASTER SERVICES (including 0-transaction rows)
  const { groups: serviceGroups, grandTotals } = useMemo(() => {
    return aggregateProfitGroupsWithActiveServices({
      activeCatalog: activeServiceCatalog,
      filteredSalesRows,
      selectedCategory,
      normalizeOutflowBank: normalizeOutflowBankName,
      fallbackServiceTitle: (catKey) =>
        CANONICAL_SERVICES_METADATA[catKey as keyof typeof CANONICAL_SERVICES_METADATA]?.title || catKey,
    });
  }, [activeServiceCatalog, filteredSalesRows, selectedCategory]);

  // 4. CHART TREND SERIES & DYNAMIC TABLE INSIGHTS (Ikuti metrik grafik aktif & filter utama)
  const salesTrendData = useMemo(
    () =>
      buildSalesTrendSeries({
        filteredRows: filteredSalesRows,
        catalogEntries: activeServiceCatalog,
        selectedCategory,
        startDate,
        endDate,
        todayYmd: getWibTodayIso(),
        granularity: "auto",
        metric: chartMetric,
      }),
    [filteredSalesRows, activeServiceCatalog, selectedCategory, startDate, endDate, chartMetric]
  );

  const chartMetricInsights = useMemo(
    () =>
      computeServiceMetricInsights({
        filteredRows: filteredSalesRows,
        catalogEntries: activeServiceCatalog,
        selectedCategory,
        metric: chartMetric,
      }),
    [filteredSalesRows, activeServiceCatalog, selectedCategory, chartMetric]
  );

  // 5. RESOLVE PENDING BALANCES PER SERVICE CATEGORY (preserved for canonical exports)
  const resolveCategoryKey = (pengRaw?: string | null, serviceId?: string | null): string =>
    normalizeProfitCategoryKey(pengRaw, serviceId);

  const pendingByCategory = useMemo(() => {
    const map: Record<string, { profit: number; cashback: number; tagihan: number }> = {};
    CANONICAL_SALES_CATEGORIES.forEach((cat) => {
      map[cat] = { profit: 0, cashback: 0, tagihan: 0 };
    });
    map["lainnya"] = { profit: 0, cashback: 0, tagihan: 0 };

    (profitPendingList || []).forEach((item: any) => {
      const d = item.tanggal || item["Tanggal Masuk Berkas"] || item["Tanggal Uang Masuk"] || "";
      if (!matchesDateRange(d, startDate, endDate)) return;
      const cat = resolveCategoryKey(item.pengurusan || item["Jenis Pengurusan"]);
      if (!map[cat]) map[cat] = { profit: 0, cashback: 0, tagihan: 0 };
      map[cat].profit += Number(item.profit || item.estimasiProfit || 0);
    });

    (cashbackPendingList || []).forEach((item: any) => {
      const d = item.tanggal || item["Tanggal Masuk Berkas"] || item["Tanggal Uang Masuk"] || "";
      if (!matchesDateRange(d, startDate, endDate)) return;
      const cat = resolveCategoryKey(item.pengurusan || item["Jenis Pengurusan"]);
      if (!map[cat]) map[cat] = { profit: 0, cashback: 0, tagihan: 0 };
      map[cat].cashback += Number(item.jumlahCashback || item["Jumlah Cashback"] || 0);
    });

    (belumBayarList || []).forEach((item: any) => {
      const d = item.tanggal || item["Tanggal Masuk Berkas"] || item["Tanggal Uang Masuk"] || "";
      if (!matchesDateRange(d, startDate, endDate)) return;
      const cat = resolveCategoryKey(item.pengurusan || item["Jenis Pengurusan"]);
      if (!map[cat]) map[cat] = { profit: 0, cashback: 0, tagihan: 0 };
      map[cat].tagihan += Number(item.sisaTagihan ?? item.sisa ?? item.kekurangan ?? 0);
    });

    return map;
  }, [profitPendingList, cashbackPendingList, belumBayarList, startDate, endDate]);

  const pendingGrandTotals = useMemo(() => {
    let profit = 0;
    let cashback = 0;
    let tagihan = 0;

    serviceGroups.forEach((g) => {
      const p = pendingByCategory[g.categoryKey] || { profit: 0, cashback: 0, tagihan: 0 };
      profit += p.profit;
      cashback += p.cashback;
      tagihan += p.tagihan;
    });

    return {
      profitPending: profit,
      cashbackPending: cashback,
      tagihanCustomer: tagihan,
    };
  }, [serviceGroups, pendingByCategory]);

  const exportGroups: ProfitExportGroup[] = useMemo(() => {
    return serviceGroups.map((g) => {
      const p = pendingByCategory[g.categoryKey] || { profit: 0, cashback: 0, tagihan: 0 };
      return {
        id: g.id,
        categoryKey: g.categoryKey,
        serviceTitle: g.serviceTitle,
        jumlahBerkas: g.jumlahBerkas,
        totalUangMasuk: g.totalUangMasuk,
        breakdownUangMasuk: g.breakdownUangMasuk,
        totalUangKeluar: g.totalUangKeluar,
        breakdownUangKeluar: g.breakdownUangKeluar,
        totalProfit: g.totalProfit,
        marginPercent: g.marginPercent,
        profitPending: p.profit,
        cashbackPending: p.cashback,
        tagihanCustomer: p.tagihan,
      };
    });
  }, [serviceGroups, pendingByCategory]);

  // 6. EXPORT ACTION HANDLER (Export PDF)
  const [isExporting, setIsExporting] = useState<"download" | null>(null);

  const periodLabel = useMemo(() => {
    if (periodMode === "custom" && customSubMode === "month" && customMonthLabel && startDate && endDate) {
      return `${customMonthLabel} (${formatCustomPeriodRangeLabel(startDate, endDate)})`;
    }
    if (startDate && endDate) {
      return `${formatDateDDMMYYYY(startDate)} s.d ${formatDateDDMMYYYY(endDate)}`;
    }
    if (startDate) return `Mulai ${formatDateDDMMYYYY(startDate)}`;
    if (endDate) return `Sampai ${formatDateDDMMYYYY(endDate)}`;
    return "Semua Data";
  }, [periodMode, customSubMode, customMonthLabel, startDate, endDate]);

  const getExportParams = (): ProfitExportParams => {
    const filterMethodLabel =
      selectedMethod === "ALL"
        ? "Semua Metode Pembayaran"
        : dropdownPaymentOptions.find((o) => o.id === selectedMethod)?.label ||
          paymentLabelMap.get(selectedMethod)?.displayLabel ||
          selectedMethod;

    const filterCategoryLabel =
      selectedCategory === "ALL"
        ? "Semua Pengurusan"
        : categoryFilterOptions.find((o) => o.key === selectedCategory)?.label ||
          CANONICAL_SERVICES_METADATA[selectedCategory as keyof typeof CANONICAL_SERVICES_METADATA]?.title ||
          selectedCategory;

    return {
      periodLabel,
      filterMethodLabel,
      filterCategoryLabel,
      grandTotals,
      pendingTotals: pendingGrandTotals,
      groups: exportGroups,
    };
  };

  const handleExportPDF = (action: "download" = "download") => {
    if (isExporting) return;
    if (isProfitLoading) {
      toast.warning("Data profit masih dimuat, tunggu hingga selesai sebelum ekspor.");
      return;
    }
    if (effectiveProfitError) {
      toast.error("Gagal memuat data profit. Muat ulang data terlebih dahulu sebelum ekspor.");
      return;
    }
    if (serviceGroups.length === 0) {
      toast.warning("Tidak ada data transaksi profit untuk diekspor pada filter yang dipilih.");
      return;
    }
    setIsExporting(action);
    try {
      exportProfitToPDF(getExportParams(), "download");
      toast.success("Dokumen PDF Profit siap disimpan.");
    } catch (err: any) {
      toast.error(err.message || "Gagal memproses dokumen PDF Profit.");
    } finally {
      setTimeout(() => setIsExporting(null), 600);
    }
  };

  const isFiltered =
    periodMode !== "all" ||
    startDate !== "" ||
    endDate !== "" ||
    selectedMethod !== "ALL" ||
    selectedCategory !== "ALL";

  return (
    <div
      style={{ fontFamily: '"Inter", var(--font-family-sans)' }}
      className="flex-1 flex flex-col min-h-0 min-w-0 w-full space-y-5 lg:space-y-6 antialiased text-slate-700 dark:text-slate-200"
    >
      {/* ========================================================= */}
      {/* 1. FILTER GLOBAL PERIODE DAN TRANSAKSI                    */}
      {/* ========================================================= */}
      <Card className="p-3.5 sm:p-4 rounded-xl border border-slate-200/80 dark:border-slate-800 bg-card shadow-none space-y-3">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
          {/* Quick Period Presets + Popup Periode Kustom */}
          <div className="flex flex-wrap items-center gap-1.5">
            <span className="text-[12px] font-medium text-slate-500 dark:text-slate-400 mr-1">
              Periode:
            </span>
            {PROFIT_PERIOD_OPTIONS.map((preset) => {
              const isActive = periodMode === preset.id;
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
                  onClick={() => handleSelectPeriodMode(preset.id)}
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
            disabled={!isFiltered}
            onClick={resetFilters}
            className="h-8 sm:h-7 px-2 text-[12px] font-normal gap-1.5 text-slate-500 hover:text-slate-800 dark:text-slate-400 dark:hover:text-slate-100 hover:bg-slate-100/80 dark:hover:bg-slate-800/70 disabled:opacity-45 self-start sm:self-auto shrink-0"
          >
            <RotateCcw className="w-3 h-3" />
            <span>Reset Filter</span>
          </Button>
        </div>

        {/* Indikator periode kustom aktif (hanya tampil setelah Terapkan ditekan) */}
        {periodMode === "custom" && (startDate || endDate) && (
          <div className="pt-2 border-t border-slate-200/70 dark:border-slate-800 flex items-center gap-2 text-[12px] text-slate-600 dark:text-slate-300">
            <Calendar className="w-3.5 h-3.5 text-slate-400 shrink-0" />
            <span>
              Periode aktif:{" "}
              <span className="font-medium text-slate-800 dark:text-slate-100">
                {periodLabel}
              </span>
            </span>
          </div>
        )}

        {/* Metode Pembayaran & Jenis Pengurusan */}
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-2.5 border-t border-slate-200/70 dark:border-slate-800">
          <div className="space-y-1">
            <Label className="text-[12px] font-medium text-slate-500 dark:text-slate-400 flex items-center gap-1.5">
              <CreditCard className="w-3.5 h-3.5 text-slate-400" />
              <span>Metode Pembayaran</span>
            </Label>
            <Select value={selectedMethod} onValueChange={setSelectedMethod}>
              <SelectTrigger className="h-9 sm:h-8 text-[13px] font-normal text-slate-700 dark:text-slate-200 bg-background border-slate-200/90 dark:border-slate-700">
                <SelectValue placeholder="Semua Metode Pembayaran" />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="ALL" className="text-[13px] font-normal">
                  Semua Metode Pembayaran
                </SelectItem>
                {dropdownPaymentOptions.map((m) => (
                  <SelectItem key={m.id} value={m.id} className="text-[13px] font-normal">
                    {m.label}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>

          <div className="space-y-1">
            <Label className="text-[12px] font-medium text-slate-500 dark:text-slate-400 flex items-center gap-1.5">
              <Layers className="w-3.5 h-3.5 text-slate-400" />
              <span>Jenis Pengurusan</span>
            </Label>
            <Select value={selectedCategory} onValueChange={setSelectedCategory}>
              <SelectTrigger className="h-9 sm:h-8 text-[13px] font-normal text-slate-700 dark:text-slate-200 bg-background border-slate-200/90 dark:border-slate-700">
                <SelectValue placeholder="Semua Pengurusan" />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="ALL" className="text-[13px] font-normal">
                  Semua Pengurusan ({categoryFilterOptions.length} Layanan)
                </SelectItem>
                {categoryFilterOptions.map((cat) => (
                  <SelectItem key={cat.key} value={cat.key} className="text-[13px] font-normal">
                    {cat.label}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
        </div>
      </Card>

      {/* ========================================================= */}
      {/* ERROR & DATA TRANSPARENCY BANNERS                         */}
      {/* ========================================================= */}
      {effectiveProfitError && !isProfitLoading && (
        <div
          role="alert"
          className="rounded-lg border border-rose-200 dark:border-rose-900/50 bg-rose-50/70 dark:bg-rose-950/25 px-4 py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-rose-700 dark:text-rose-300"
        >
          <div className="flex items-start gap-2.5">
            <AlertCircle className="w-4 h-4 shrink-0 mt-0.5 text-rose-600 dark:text-rose-400" />
            <div className="space-y-0.5">
              <p className="text-[13px] font-medium">Gagal Memuat Data Profit</p>
              <p className="text-[12.5px] font-normal opacity-90">{effectiveProfitError}</p>
            </div>
          </div>
          <Button
            variant="outline"
            size="sm"
            onClick={() => void handleRetryProfit()}
            className="h-8 text-[13px] font-medium gap-1.5 border-rose-300 dark:border-rose-800 bg-background hover:bg-rose-50 text-rose-700 dark:text-rose-300 shrink-0 self-start sm:self-auto"
          >
            <RefreshCw className="w-3.5 h-3.5" />
            <span>Muat Ulang Data</span>
          </Button>
        </div>
      )}

      {!effectiveProfitError && !isProfitLoading && dataExceptions.length > 0 && (
        <div
          role="status"
          className="rounded-lg border border-amber-200 dark:border-amber-900/50 bg-amber-50/70 dark:bg-amber-950/25 px-4 py-2.5 flex items-start gap-2.5 text-amber-800 dark:text-amber-300"
        >
          <AlertCircle className="w-4 h-4 shrink-0 mt-0.5 text-amber-600 dark:text-amber-400" />
          <div className="space-y-0.5 text-[12.5px]">
            <p className="font-medium">
              Terdeteksi {dataExceptions.length} Catatan Anomali Identitas / Referensi Data Profit
            </p>
            <p className="font-normal opacity-90">
              {dataExceptions[0]?.message}
              {dataExceptions.length > 1 ? ` (+${dataExceptions.length - 1} catatan lainnya)` : ""}
            </p>
          </div>
        </div>
      )}

      {/* ========================================================= */}
      {/* 2. GRAFIK TREN PENJUALAN & INSIGHT TERTINGGI / TERENDAH   */}
      {/* ========================================================= */}
      <SalesTrendChartPanel
        trend={salesTrendData}
        insights={chartMetricInsights}
        metric={chartMetric}
        onMetricChange={setChartMetric}
        isLoading={isProfitLoading}
        error={effectiveProfitError}
        onRetry={() => void handleRetryProfit()}
        periodLabel={periodLabel}
      />

      {/* ========================================================= */}
      {/* 3. TABEL REKAPITULASI PROFIT PER JENIS PENGURUSAN         */}
      {/* ========================================================= */}
      <Card className="p-4 sm:p-5 lg:p-6 rounded-xl border border-slate-200/80 dark:border-slate-800 bg-card shadow-none flex flex-col shrink-0 overflow-hidden">
        <div className="mb-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-3 border-b border-slate-200/70 dark:border-slate-800">
          <div className="space-y-1 min-w-0">
            <h2 className="text-[16px] sm:text-[17px] font-medium text-slate-800 dark:text-slate-100 leading-snug">
              Tabel Rekapitulasi Profit per Jenis Pengurusan
            </h2>
            <p className="text-[12.5px] sm:text-[13px] font-normal text-slate-500 dark:text-slate-400">
              Menampilkan {serviceGroups.length} layanan aktif Master Data beserta jumlah berkas, uang masuk, uang keluar, profit bersih, dan margin.
            </p>
          </div>

          <div className="flex items-center gap-2 flex-wrap self-start sm:self-auto shrink-0">
            <Button
              variant="outline"
              size="sm"
              onClick={() => handleExportPDF("download")}
              disabled={isExporting !== null || isProfitLoading || Boolean(effectiveProfitError)}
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

        <div className="app-table-scroll overflow-x-auto overflow-y-auto max-h-[540px] rounded-lg border border-slate-200/80 dark:border-slate-800 bg-white dark:bg-card">
          <table className="finance-table w-full text-[13px] sm:text-[14px] text-left border-collapse">
            <thead className="finance-table__header bg-slate-50/80 dark:bg-slate-900/70 text-slate-500 dark:text-slate-400 text-[12px] sm:text-[12.5px] tracking-wide sticky top-0 z-10 border-b border-slate-200/80 dark:border-slate-800">
              <tr>
                <th className="py-3 px-3 text-center w-12 font-medium">No.</th>
                <th className="py-3 px-3 min-w-[200px] font-medium">Jenis Pengurusan</th>
                <th className="py-3 px-3 text-center w-32 font-medium">Jumlah Berkas</th>
                <th className="py-3 px-3 min-w-[180px] text-right font-medium">
                  Jumlah Uang Masuk
                </th>
                <th className="py-3 px-3 min-w-[180px] text-right font-medium">
                  Jumlah Uang Keluar
                </th>
                <th className="py-3 px-3 min-w-[140px] text-right font-medium">Total Profit</th>
                <th className="py-3 px-3 text-center w-24 font-medium">Margin %</th>
              </tr>
            </thead>
            <tbody className="finance-table__body divide-y divide-slate-200/70 dark:divide-slate-800 text-[13px] sm:text-[14px] font-normal text-slate-700 dark:text-slate-200 bg-white dark:bg-card">
              {isProfitLoading ? (
                <tr>
                  <td colSpan={7} className="py-10 text-center text-slate-500 dark:text-slate-400 text-[13px] font-normal">
                    <div className="inline-flex items-center gap-2">
                      <Loader2 className="w-4 h-4 animate-spin text-slate-500" />
                      <span>Memuat data profit dari server...</span>
                    </div>
                  </td>
                </tr>
              ) : effectiveProfitError ? (
                <tr>
                  <td colSpan={7} className="py-10 text-center text-rose-600 dark:text-rose-400 text-[13px] font-normal">
                    <div className="flex flex-col items-center justify-center gap-2">
                      <div className="inline-flex items-center gap-1.5 font-medium">
                        <AlertCircle className="w-4 h-4" />
                        <span>{effectiveProfitError}</span>
                      </div>
                      <Button
                        variant="outline"
                        size="sm"
                        onClick={() => void handleRetryProfit()}
                        className="h-8 text-[13px] font-medium gap-1.5 border-slate-200 dark:border-slate-700"
                      >
                        <RefreshCw className="w-3.5 h-3.5" />
                        <span>Muat Ulang Data</span>
                      </Button>
                    </div>
                  </td>
                </tr>
              ) : serviceGroups.length > 0 ? (
                serviceGroups.map((group, idx) => {
                  const isExpanded = !!expandedBreakdown[group.categoryKey];
                  const isDeficit = group.totalProfit < 0;
                  const isZeroRow = group.jumlahBerkas === 0;

                  const sortedInflow = Object.entries(group.breakdownUangMasuk).sort(
                    ([, a], [, b]) => b.nominal - a.nominal
                  );
                  const sortedOutflow = Object.entries(group.breakdownUangKeluar).sort(
                    ([, a], [, b]) => b.nominal - a.nominal
                  );
                  const canExpand = !isZeroRow && (sortedInflow.length > 0 || sortedOutflow.length > 0);

                  return (
                    <tr
                      key={group.categoryKey}
                      className={`bg-white dark:bg-card hover:bg-slate-50/55 dark:hover:bg-slate-900/30 transition-colors ${
                        isExpanded ? "bg-slate-50/40 dark:bg-slate-900/20" : ""
                      }`}
                    >
                      <td className="py-3 px-3 align-top text-center font-mono text-[12px] font-normal text-slate-400 dark:text-slate-500 tabular-nums">
                        {idx + 1}
                      </td>

                      <td className="py-3 px-3 align-top">
                        <span
                          className={`text-[13px] sm:text-[14px] ${
                            isZeroRow
                              ? "font-normal text-slate-500 dark:text-slate-400"
                              : "font-medium text-slate-800 dark:text-slate-100"
                          }`}
                        >
                          {group.serviceTitle}
                        </span>
                      </td>

                      <td className="py-3 px-3 align-top text-center">
                        <span
                          className={`text-[13px] sm:text-[14px] font-normal tabular-nums ${
                            isZeroRow
                              ? "text-slate-400 dark:text-slate-500"
                              : "text-slate-700 dark:text-slate-200"
                          }`}
                        >
                          {group.jumlahBerkas} Berkas
                        </span>
                      </td>

                      <td className="py-3 px-3 align-top text-right">
                        <div className="flex flex-col items-end">
                          <div className="flex items-center justify-end gap-1.5">
                            <span
                              className={`text-[13px] sm:text-[14px] font-normal tabular-nums ${
                                isZeroRow
                                  ? "text-slate-400 dark:text-slate-500"
                                  : "text-emerald-700 dark:text-emerald-400"
                              }`}
                            >
                              {formatRupiah(group.totalUangMasuk)}
                            </span>
                            {canExpand && (
                              <button
                                type="button"
                                onClick={() => toggleBreakdown(group.categoryKey)}
                                aria-expanded={isExpanded}
                                aria-label={`${isExpanded ? "Sembunyikan" : "Tampilkan"} rincian metode pembayaran ${group.serviceTitle}`}
                                className="p-1 rounded-md hover:bg-slate-100 dark:hover:bg-slate-800 text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 transition-colors focus:outline-none focus:ring-1 focus:ring-slate-300"
                                title={isExpanded ? "Tutup rincian metode" : "Buka rincian metode pembayaran"}
                              >
                                {isExpanded ? (
                                  <ChevronUp className="w-3.5 h-3.5" />
                                ) : (
                                  <ChevronDown className="w-3.5 h-3.5" />
                                )}
                              </button>
                            )}
                          </div>

                          {canExpand && isExpanded && (
                            <div className="mt-2 pt-1.5 border-t border-slate-200/70 dark:border-slate-800 flex flex-col items-end space-y-1 w-full max-w-[240px]">
                              {sortedInflow.map(([mName, data]) => (
                                <div key={mName} className="flex items-center justify-between text-[12px] w-full">
                                  <span className="font-normal text-slate-500 dark:text-slate-400 text-left">{mName}</span>
                                  <span className="font-normal text-slate-700 dark:text-slate-200 tabular-nums text-right ml-2">
                                    {formatRupiah(data.nominal)}
                                  </span>
                                </div>
                              ))}
                            </div>
                          )}
                        </div>
                      </td>

                      <td className="py-3 px-3 align-top text-right">
                        <div className="flex flex-col items-end">
                          <span
                            className={`text-[13px] sm:text-[14px] font-normal tabular-nums ${
                              isZeroRow
                                ? "text-slate-400 dark:text-slate-500"
                                : "text-rose-700 dark:text-rose-400"
                            }`}
                          >
                            {formatRupiah(group.totalUangKeluar)}
                          </span>

                          {canExpand && isExpanded && sortedOutflow.length > 0 && (
                            <div className="mt-2 pt-1.5 border-t border-slate-200/70 dark:border-slate-800 flex flex-col items-end space-y-1 w-full max-w-[240px]">
                              {sortedOutflow.map(([bName, data]) => (
                                <div key={bName} className="flex items-center justify-between text-[12px] w-full">
                                  <span className="font-normal text-slate-500 dark:text-slate-400 text-left">{bName}</span>
                                  <span className="font-normal text-slate-700 dark:text-slate-200 tabular-nums text-right ml-2">
                                    {formatRupiah(data.nominal)}
                                  </span>
                                </div>
                              ))}
                            </div>
                          )}
                        </div>
                      </td>

                      <td className="py-3 px-3 align-top text-right">
                        <div className="flex flex-col items-end gap-1">
                          <span
                            className={`text-[13px] sm:text-[14px] font-normal tabular-nums ${
                              isZeroRow
                                ? "text-slate-400 dark:text-slate-500"
                                : isDeficit
                                  ? "text-rose-700 dark:text-rose-400"
                                  : "text-slate-800 dark:text-slate-100"
                            }`}
                          >
                            {isDeficit
                              ? `-${formatRupiah(Math.abs(group.totalProfit))}`
                              : formatRupiah(group.totalProfit)}
                          </span>
                          {group.items.some(
                            (it: any) =>
                              it?.holdStatus === "HOLD_COST_PENDING" ||
                              it?.profitStatus === "HOLD_COST_PENDING"
                          ) && (
                            <FinanceStatusBadge status="HOLD_COST_PENDING" domain="general">
                              HOLD_COST_PENDING
                            </FinanceStatusBadge>
                          )}
                        </div>
                      </td>

                      <td className="py-3 px-3 align-top text-center">
                        <span
                          className={`inline-block text-[13px] tabular-nums ${
                            isDeficit
                              ? "px-2 py-0.5 rounded bg-rose-50/80 dark:bg-rose-950/40 text-rose-700 dark:text-rose-400 font-medium"
                              : isZeroRow
                                ? "text-slate-400 dark:text-slate-500 font-normal"
                                : "text-slate-600 dark:text-slate-300 font-normal"
                          }`}
                        >
                          {group.marginPercent.toFixed(1)}%
                        </span>
                      </td>
                    </tr>
                  );
                })
              ) : (
                <tr>
                  <td colSpan={7} className="py-10 text-center text-slate-500 dark:text-slate-400 text-[13px] font-normal">
                    Tidak ada data penjualan atau transaksi profit yang sesuai dengan filter pencarian.
                  </td>
                </tr>
              )}
            </tbody>

            {!isProfitLoading && !effectiveProfitError && serviceGroups.length > 0 && (
              <tfoot className="finance-table__footer bg-slate-50/80 dark:bg-slate-900/50 text-slate-800 dark:text-slate-100 border-t border-slate-200 dark:border-slate-800 text-[13px] sm:text-[14px]">
                <tr>
                  <td colSpan={2} className="py-3 px-3 text-left font-medium text-[12px] text-slate-500 dark:text-slate-400 uppercase tracking-wider">
                    TOTAL KESELURUHAN (SESUAI FILTER)
                  </td>
                  <td className="py-3 px-3 text-center font-medium text-slate-700 dark:text-slate-200 tabular-nums">
                    {grandTotals.totalBerkas} Berkas
                  </td>
                  <td className="py-3 px-3 text-right font-medium text-emerald-700 dark:text-emerald-400 tabular-nums">
                    {formatRupiah(grandTotals.totalUangMasuk)}
                  </td>
                  <td className="py-3 px-3 text-right font-medium text-rose-700 dark:text-rose-400 tabular-nums">
                    {formatRupiah(grandTotals.totalUangKeluar)}
                  </td>
                  <td
                    className={`py-3 px-3 text-right font-semibold tabular-nums ${
                      grandTotals.totalProfit < 0
                        ? "text-rose-700 dark:text-rose-400"
                        : "text-slate-800 dark:text-slate-100"
                    }`}
                  >
                    {grandTotals.totalProfit < 0
                      ? `-${formatRupiah(Math.abs(grandTotals.totalProfit))}`
                      : formatRupiah(grandTotals.totalProfit)}
                  </td>
                  <td className="py-3 px-3 text-center font-medium text-slate-700 dark:text-slate-200 tabular-nums">
                    {grandTotals.marginPercent.toFixed(1)}%
                  </td>
                </tr>
              </tfoot>
            )}
          </table>
        </div>
      </Card>
    </div>
  );
}
