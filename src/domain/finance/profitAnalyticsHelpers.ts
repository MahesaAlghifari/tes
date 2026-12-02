/**
 * Finance -> Profit Analytics & Active Service Reconciliation Helpers
 * Admin SUN89 — Biro Jasa Management System
 *
 * Pure helpers layered on top of existing canonical profit reconciliation
 * (`reconcileSalesAndProfitRows`, `applyProfitRowFilters`, `toWibDateYmd`).
 * Does NOT recalculate or override backend/engine profit formulas.
 */

import {
  ProfitPaymentBreakdownEntry,
  normalizeProfitCategoryKey,
  toWibDateYmd,
} from "./paymentMethodCanonical";
import type { ReconciledProfitRow } from "./profitReconciliationCanonical";

export interface MasterServiceInput {
  id: string;
  kode_layanan?: string;
  nama_layanan: string;
  status_aktif?: number;
  urutan?: number;
}

export interface ActiveServiceCatalogEntry {
  serviceId: string;
  categoryKey: string;
  serviceTitle: string;
  urutan: number;
  isActiveMaster: boolean;
}

export interface ServiceProfitAggregationRow {
  id: string;
  serviceId?: string;
  categoryKey: string;
  serviceTitle: string;
  jumlahBerkas: number;
  totalUangMasuk: number;
  breakdownUangMasuk: Record<string, { nominal: number; count: number }>;
  totalUangKeluar: number;
  breakdownUangKeluar: Record<string, { nominal: number; count: number }>;
  totalProfit: number;
  marginPercent: number;
  isActiveMaster: boolean;
  items: ReconciledProfitRow[];
}

export interface ProfitGrandTotalsSummary {
  totalBerkas: number;
  totalUangMasuk: number;
  totalUangKeluar: number;
  totalProfit: number;
  marginPercent: number;
}

export type ProfitChartMetric =
  | "total_pemasukan"
  | "total_pengeluaran"
  | "jumlah_berkas"
  | "total_profit";

export const PROFIT_CHART_METRIC_OPTIONS: ReadonlyArray<{
  id: ProfitChartMetric;
  label: string;
}> = [
  { id: "total_pemasukan", label: "Total Pemasukan" },
  { id: "total_pengeluaran", label: "Total Pengeluaran" },
  { id: "jumlah_berkas", label: "Jumlah Berkas" },
  { id: "total_profit", label: "Total Profit" },
];

export interface SalesTrendSeriesMeta {
  key: string;
  label: string;
  color: string;
  totalValue: number;
  totalBerkas: number;
}

export interface SalesTrendDataPoint {
  periodKey: string;
  label: string;
  tooltipLabel: string;
  totalValue: number;
  totalBerkas: number;
  [seriesKey: string]: string | number;
}

export type TrendGranularity = "auto" | "daily" | "monthly";

export interface SalesVolumeTrendResult {
  metric: ProfitChartMetric;
  granularity: "daily" | "monthly";
  series: SalesTrendSeriesMeta[];
  points: SalesTrendDataPoint[];
  totalValue: number;
  totalBerkas: number;
  hasTransactions: boolean;
  hasNonZeroValues: boolean;
}

export type SalesTrendResult = SalesVolumeTrendResult;

export interface ServiceVolumeRankGroup {
  value: number;
  count: number;
  services: Array<{
    categoryKey: string;
    serviceTitle: string;
    value: number;
    count: number;
    berkasCount: number;
  }>;
  summaryText: string;
  lineText: string;
  isAllZeroTie: boolean;
  isAllEqual: boolean;
}

export type ServiceMetricRankGroup = ServiceVolumeRankGroup;

export interface ServiceVolumeInsights {
  metric: ProfitChartMetric;
  highestTitle: string;
  lowestTitle: string;
  zeroValueLabel: string;
  hasTransactions: boolean;
  totalTransactions: number;
  activeScopeCount: number;
  zeroTransactionServicesCount: number;
  highest: ServiceVolumeRankGroup | null;
  lowest: ServiceVolumeRankGroup | null;
}

export type ServiceMetricInsights = ServiceVolumeInsights;

export function isCurrencyChartMetric(metric: ProfitChartMetric): boolean {
  return metric !== "jumlah_berkas";
}

export function formatChartMetricValue(value: number, metric: ProfitChartMetric): string {
  const num = Number.isFinite(value) ? Number(value) : 0;
  if (metric === "jumlah_berkas") {
    return `${Math.round(num).toLocaleString("id-ID")} berkas`;
  }
  const rounded = Math.round(num);
  const absFormatted = Math.abs(rounded).toLocaleString("id-ID");
  return rounded < 0 ? `-Rp ${absFormatted}` : `Rp ${absFormatted}`;
}

export function formatInsightMetricValue(value: number, metric: ProfitChartMetric): string {
  const num = Number.isFinite(value) ? Number(value) : 0;
  if (metric === "jumlah_berkas") {
    return `${Math.round(num).toLocaleString("id-ID")} Berkas`;
  }
  return formatChartMetricValue(num, metric);
}

export function formatChartMetricAxisTick(value: number, metric: ProfitChartMetric): string {
  const num = Number.isFinite(value) ? Number(value) : 0;
  if (metric === "jumlah_berkas") {
    return String(Math.round(num));
  }
  if (num === 0) return "Rp 0";
  const sign = num < 0 ? "-" : "";
  const abs = Math.abs(num);
  if (abs >= 1_000_000_000) {
    return `${sign}Rp ${(abs / 1_000_000_000).toLocaleString("id-ID", { maximumFractionDigits: 1 })} M`;
  }
  if (abs >= 1_000_000) {
    return `${sign}Rp ${(abs / 1_000_000).toLocaleString("id-ID", { maximumFractionDigits: 1 })} jt`;
  }
  if (abs >= 1_000) {
    return `${sign}Rp ${(abs / 1_000).toLocaleString("id-ID", { maximumFractionDigits: 0 })} rb`;
  }
  return `${sign}Rp ${Math.round(abs).toLocaleString("id-ID")}`;
}

export function extractRowMetricValue(row: ReconciledProfitRow, metric: ProfitChartMetric): number {
  switch (metric) {
    case "total_pemasukan":
      return Number(row.uangMasuk || 0);
    case "total_pengeluaran":
      return Number(row.uangKeluar || 0);
    case "total_profit":
      return Number(row.profit || 0);
    case "jumlah_berkas":
    default:
      return 1;
  }
}

export function getInsightTitlesForMetric(metric: ProfitChartMetric): {
  highestTitle: string;
  lowestTitle: string;
} {
  switch (metric) {
    case "total_pemasukan":
      return {
        highestTitle: "Pemasukan Tertinggi",
        lowestTitle: "Pemasukan Terendah",
      };
    case "total_pengeluaran":
      return {
        highestTitle: "Pengeluaran Tertinggi",
        lowestTitle: "Pengeluaran Terendah",
      };
    case "total_profit":
      return {
        highestTitle: "Profit Tertinggi",
        lowestTitle: "Profit Terendah",
      };
    case "jumlah_berkas":
    default:
      return {
        highestTitle: "Jumlah Berkas Terbanyak",
        lowestTitle: "Jumlah Berkas Terendah",
      };
  }
}

const CANONICAL_ID_TO_SALES_KEY: Record<string, string> = {
  "svc-perp-1th": "perpanjangan-1-tahun",
  "svc-perp-5th": "perpanjangan-5-tahun",
  "svc-mut-asal": "mutasi-asal",
  "svc-mut-antar": "mutasi-antar-daerah",
  "svc-balik-nama": "balik-nama",
  "svc-tarik-berkas": "tarik-berkas",
  "svc-duplikat-stnk": "duplikat-stnk",
  "svc-lainnya": "lainnya",
};

/**
 * Consistent colorblind-safe analytics palette for chart series across the session.
 */
export const PROFIT_TREND_SERIES_COLORS: readonly string[] = [
  "#2563eb", // Primary Blue
  "#059669", // Emerald Green
  "#7c3aed", // Violet
  "#d97706", // Amber
  "#0891b2", // Cyan
  "#e11d48", // Rose
  "#4f46e5", // Indigo
  "#0d9488", // Teal
  "#c026d3", // Fuchsia
  "#475569", // Slate
];

export function resolveSeriesColor(categoryKey: string, indexHint: number): string {
  const canonicalOrder = [
    "perpanjangan-1-tahun",
    "perpanjangan-5-tahun",
    "mutasi-asal",
    "mutasi-antar-daerah",
    "balik-nama",
    "tarik-berkas",
    "duplikat-stnk",
    "lainnya",
  ];
  const canonicalIdx = canonicalOrder.indexOf(categoryKey);
  if (canonicalIdx >= 0) {
    return PROFIT_TREND_SERIES_COLORS[canonicalIdx % PROFIT_TREND_SERIES_COLORS.length];
  }
  let hash = 0;
  for (let i = 0; i < categoryKey.length; i++) {
    hash = (hash * 31 + categoryKey.charCodeAt(i)) >>> 0;
  }
  return PROFIT_TREND_SERIES_COLORS[(hash + indexHint) % PROFIT_TREND_SERIES_COLORS.length];
}

export function resolveMasterServiceCategoryKey(svc: MasterServiceInput): string {
  if (CANONICAL_ID_TO_SALES_KEY[svc.id]) {
    return CANONICAL_ID_TO_SALES_KEY[svc.id];
  }
  const normalizedKnown = normalizeProfitCategoryKey(svc.nama_layanan, svc.id);
  const slug = String(svc.nama_layanan || svc.kode_layanan || svc.id)
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "");
  // Keep custom services distinct unless explicitly mapped to the canonical `lainnya` id
  if (normalizedKnown !== "lainnya" || svc.id === "svc-lainnya") {
    return normalizedKnown;
  }
  return slug || svc.id;
}

/**
 * Builds ordered active service entries strictly from Master Data -> Layanan (`activeServices`),
 * appending canonical metadata only if a category exists with zero store hydration gap.
 */
export function buildActiveServiceCatalogEntries(
  activeServices: readonly MasterServiceInput[]
): ActiveServiceCatalogEntry[] {
  const seenKeys = new Set<string>();
  const sorted = [...activeServices]
    .filter((s) => s && (s.status_aktif === undefined || Number(s.status_aktif) === 1))
    .sort((a, b) => (Number(a.urutan ?? 999) - Number(b.urutan ?? 999)) || a.nama_layanan.localeCompare(b.nama_layanan));

  const entries: ActiveServiceCatalogEntry[] = [];
  for (const svc of sorted) {
    const categoryKey = resolveMasterServiceCategoryKey(svc);
    if (seenKeys.has(categoryKey)) continue;
    seenKeys.add(categoryKey);
    entries.push({
      serviceId: svc.id,
      categoryKey,
      serviceTitle: String(svc.nama_layanan || categoryKey).trim(),
      urutan: Number(svc.urutan ?? entries.length + 1),
      isActiveMaster: true,
    });
  }
  return entries;
}

/**
 * Aggregates reconciled filtered sales rows across ALL active Master Data services
 * (including services with 0 transactions in the active period/payment filter).
 */
export function aggregateProfitGroupsWithActiveServices(params: {
  activeCatalog: readonly ActiveServiceCatalogEntry[];
  filteredSalesRows: readonly ReconciledProfitRow[];
  selectedCategory: string;
  normalizeOutflowBank: (row: any) => string;
  fallbackServiceTitle?: (categoryKey: string) => string;
}): {
  groups: ServiceProfitAggregationRow[];
  grandTotals: ProfitGrandTotalsSummary;
} {
  const { activeCatalog, filteredSalesRows, selectedCategory, normalizeOutflowBank, fallbackServiceTitle } = params;
  const map = new Map<string, ServiceProfitAggregationRow>();

  for (const svc of activeCatalog) {
    map.set(svc.categoryKey, {
      id: svc.categoryKey,
      serviceId: svc.serviceId,
      categoryKey: svc.categoryKey,
      serviceTitle: svc.serviceTitle,
      jumlahBerkas: 0,
      totalUangMasuk: 0,
      breakdownUangMasuk: {},
      totalUangKeluar: 0,
      breakdownUangKeluar: {},
      totalProfit: 0,
      marginPercent: 0,
      isActiveMaster: true,
      items: [],
    });
  }

  for (const row of filteredSalesRows) {
    const catKey = row.categoryKey || "lainnya";
    let g = map.get(catKey);
    if (!g) {
      g = {
        id: catKey,
        categoryKey: catKey,
        serviceTitle: row.serviceTitle || fallbackServiceTitle?.(catKey) || catKey,
        jumlahBerkas: 0,
        totalUangMasuk: 0,
        breakdownUangMasuk: {},
        totalUangKeluar: 0,
        breakdownUangKeluar: {},
        totalProfit: 0,
        marginPercent: 0,
        isActiveMaster: false,
        items: [],
      };
      map.set(catKey, g);
    }

    g.jumlahBerkas += 1;
    g.totalUangMasuk += Number(row.uangMasuk || 0);
    g.totalUangKeluar += Number(row.uangKeluar || 0);
    g.totalProfit += Number(row.profit || 0);
    g.items.push(row);

    const breakdown: ProfitPaymentBreakdownEntry[] = Array.isArray(row.paymentBreakdown)
      ? row.paymentBreakdown
      : [];
    if (breakdown.length > 0) {
      const totalB = breakdown.reduce((s, b) => s + Number(b.nominal || 0), 0);
      let allocatedSoFar = 0;
      breakdown.forEach((b, bIdx) => {
        const isLast = bIdx === breakdown.length - 1;
        const allocNominal =
          breakdown.length === 1
            ? Number(row.uangMasuk || 0)
            : isLast
              ? Math.max(0, Number(row.uangMasuk || 0) - allocatedSoFar)
              : totalB > 0
                ? Math.round(Number(row.uangMasuk || 0) * (Number(b.nominal || 0) / totalB))
                : 0;
        allocatedSoFar += allocNominal;
        const lbl = b.paymentMethodLabel || row.paymentMethodLabel || "Belum Terhubung";
        if (!g!.breakdownUangMasuk[lbl]) {
          g!.breakdownUangMasuk[lbl] = { nominal: 0, count: 0 };
        }
        g!.breakdownUangMasuk[lbl].nominal += allocNominal;
        g!.breakdownUangMasuk[lbl].count += b.count || 1;
      });
    } else {
      const methodIn = row.paymentMethodLabel || row.metodePembayaran || "Belum Terhubung";
      if (!g.breakdownUangMasuk[methodIn]) {
        g.breakdownUangMasuk[methodIn] = { nominal: 0, count: 0 };
      }
      g.breakdownUangMasuk[methodIn].nominal += Number(row.uangMasuk || 0);
      g.breakdownUangMasuk[methodIn].count += 1;
    }

    const bankOut = normalizeOutflowBank(row.bankUangKeluar);
    if (!g.breakdownUangKeluar[bankOut]) {
      g.breakdownUangKeluar[bankOut] = { nominal: 0, count: 0 };
    }
    g.breakdownUangKeluar[bankOut].nominal += Number(row.uangKeluar || 0);
    g.breakdownUangKeluar[bankOut].count += 1;
  }

  const allGroups = Array.from(map.values())
    .map((g) => ({
      ...g,
      marginPercent: g.totalUangMasuk > 0 ? (g.totalProfit / g.totalUangMasuk) * 100 : 0,
    }))
    .filter((g) => {
      if (selectedCategory !== "ALL") {
        return g.categoryKey === selectedCategory && (g.isActiveMaster || g.jumlahBerkas > 0);
      }
      return g.isActiveMaster || g.jumlahBerkas > 0;
    });

  let totalBerkas = 0;
  let totalUangMasuk = 0;
  let totalUangKeluar = 0;
  let totalProfit = 0;
  for (const g of allGroups) {
    totalBerkas += g.jumlahBerkas;
    totalUangMasuk += g.totalUangMasuk;
    totalUangKeluar += g.totalUangKeluar;
    totalProfit += g.totalProfit;
  }

  return {
    groups: allGroups,
    grandTotals: {
      totalBerkas,
      totalUangMasuk,
      totalUangKeluar,
      totalProfit,
      marginPercent: totalUangMasuk > 0 ? (totalProfit / totalUangMasuk) * 100 : 0,
    },
  };
}

const MONTH_SHORT_ID = ["Jan", "Feb", "Mar", "Apr", "Mei", "Jun", "Jul", "Agt", "Sep", "Okt", "Nov", "Des"];
const MONTH_FULL_ID = [
  "Januari",
  "Februari",
  "Maret",
  "April",
  "Mei",
  "Juni",
  "Juli",
  "Agustus",
  "September",
  "Oktober",
  "November",
  "Desember",
];

export const MONTH_OPTIONS_ID: ReadonlyArray<{ value: number; label: string }> =
  MONTH_FULL_ID.map((label, idx) => ({
    value: idx + 1,
    label,
  }));

export function formatShortIndonesianDate(ymd: string): string {
  const parts = String(ymd || "").trim().split("-");
  if (parts.length !== 3) return ymd;
  const year = parts[0];
  const monthIdx = parseInt(parts[1], 10) - 1;
  const day = parseInt(parts[2], 10);
  if (!year || Number.isNaN(monthIdx) || Number.isNaN(day) || monthIdx < 0 || monthIdx > 11) {
    return ymd;
  }
  return `${day} ${MONTH_SHORT_ID[monthIdx]} ${year}`;
}

export function formatLongIndonesianDate(ymd: string): string {
  const parts = String(ymd || "").trim().split("-");
  if (parts.length !== 3) return ymd;
  const year = parts[0];
  const monthIdx = parseInt(parts[1], 10) - 1;
  const day = parseInt(parts[2], 10);
  if (!year || Number.isNaN(monthIdx) || Number.isNaN(day) || monthIdx < 0 || monthIdx > 11) {
    return ymd;
  }
  return `${day} ${MONTH_FULL_ID[monthIdx]} ${year}`;
}

export function resolveMonthDateRange(
  year: number,
  month1To12: number
): {
  startDate: string;
  endDate: string;
  monthLabel: string;
  longRangeText: string;
} {
  const safeYear = Number.isFinite(year) ? Math.trunc(year) : new Date().getUTCFullYear();
  const safeMonth = Number.isFinite(month1To12)
    ? Math.min(12, Math.max(1, Math.trunc(month1To12)))
    : 1;
  const pad2 = (n: number) => String(n).padStart(2, "0");
  const lastDay = new Date(Date.UTC(safeYear, safeMonth, 0)).getUTCDate();
  const startDate = `${safeYear}-${pad2(safeMonth)}-01`;
  const endDate = `${safeYear}-${pad2(safeMonth)}-${pad2(lastDay)}`;
  const monthName = MONTH_FULL_ID[safeMonth - 1] || String(safeMonth);
  return {
    startDate,
    endDate,
    monthLabel: `${monthName} ${safeYear}`,
    longRangeText: `${formatLongIndonesianDate(startDate)} – ${formatLongIndonesianDate(endDate)}`,
  };
}

export function validatePopupCustomDateRange(
  startDate?: string,
  endDate?: string
): { valid: boolean; error: string | null } {
  const start = String(startDate || "").trim();
  const end = String(endDate || "").trim();
  if (!start || !end) {
    return {
      valid: false,
      error: "Pilih tanggal mulai dan tanggal selesai terlebih dahulu.",
    };
  }
  if (start > end) {
    return {
      valid: false,
      error: "Tanggal selesai tidak boleh lebih awal dari tanggal mulai.",
    };
  }
  return { valid: true, error: null };
}

export function formatCustomPeriodRangeLabel(startDate?: string, endDate?: string): string {
  const start = String(startDate || "").trim();
  const end = String(endDate || "").trim();
  if (start && end) {
    if (start === end) {
      return formatShortIndonesianDate(start);
    }
    return `${formatShortIndonesianDate(start)} – ${formatShortIndonesianDate(end)}`;
  }
  if (start) {
    return `Mulai ${formatShortIndonesianDate(start)}`;
  }
  if (end) {
    return `s.d. ${formatShortIndonesianDate(end)}`;
  }
  return "Periode Kustom";
}

export function validateCustomDateRange(
  startDate?: string,
  endDate?: string
): { valid: boolean; error: string | null } {
  const start = String(startDate || "").trim();
  const end = String(endDate || "").trim();
  if (!start && !end) {
    return {
      valid: false,
      error: "Pilih tanggal mulai atau tanggal selesai terlebih dahulu.",
    };
  }
  if (start && end && start > end) {
    return {
      valid: false,
      error: "Tanggal mulai tidak boleh melebihi tanggal selesai.",
    };
  }
  return { valid: true, error: null };
}

function formatDailyShortLabel(ymd: string): string {
  const parts = ymd.split("-");
  if (parts.length !== 3) return ymd;
  const m = parseInt(parts[1], 10);
  const d = parseInt(parts[2], 10);
  return `${d} ${MONTH_SHORT_ID[m - 1] || parts[1]}`;
}

function formatDailyTooltipLabel(ymd: string): string {
  const parts = ymd.split("-");
  if (parts.length !== 3) return ymd;
  const y = parts[0];
  const m = parseInt(parts[1], 10);
  const d = parseInt(parts[2], 10);
  return `${d} ${MONTH_FULL_ID[m - 1] || parts[1]} ${y}`;
}

function formatMonthShortLabel(ym: string): string {
  const parts = ym.split("-");
  if (parts.length !== 2) return ym;
  const m = parseInt(parts[1], 10);
  return `${MONTH_SHORT_ID[m - 1] || parts[1]} ${parts[0]}`;
}

function formatMonthTooltipLabel(ym: string): string {
  const parts = ym.split("-");
  if (parts.length !== 2) return ym;
  const m = parseInt(parts[1], 10);
  return `${MONTH_FULL_ID[m - 1] || parts[1]} ${parts[0]}`;
}

function getWibTodayYmdFallback(): string {
  return new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Jakarta",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(new Date());
}

function addUtcDaysYmd(ymd: string, deltaDays: number): string {
  const [y, m, d] = ymd.split("-").map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d + deltaDays));
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${dt.getUTCFullYear()}-${pad(dt.getUTCMonth() + 1)}-${pad(dt.getUTCDate())}`;
}

function diffDaysInclusive(startYmd: string, endYmd: string): number {
  const [sy, sm, sd] = startYmd.split("-").map(Number);
  const [ey, em, ed] = endYmd.split("-").map(Number);
  const sMs = Date.UTC(sy, sm - 1, sd);
  const eMs = Date.UTC(ey, em - 1, ed);
  return Math.max(1, Math.round((eMs - sMs) / 86400000) + 1);
}

function buildBaselinePeriodKeys(params: {
  startDate?: string;
  endDate?: string;
  todayYmd: string;
  granularity: TrendGranularity;
}): { resolvedGranularity: "daily" | "monthly"; periodKeys: string[] } {
  const { startDate = "", endDate = "", todayYmd, granularity } = params;

  let rangeStart = startDate || "";
  let rangeEnd = endDate || "";

  if (!rangeStart && !rangeEnd) {
    // All-time scope with zero transactions: 7-day rolling window ending today so chart shows baseline zero line & axis labels
    rangeEnd = todayYmd;
    rangeStart = addUtcDaysYmd(todayYmd, -6);
  } else if (rangeStart && !rangeEnd) {
    rangeEnd = rangeStart >= todayYmd ? rangeStart : todayYmd;
  } else if (!rangeStart && rangeEnd) {
    rangeStart = addUtcDaysYmd(rangeEnd, -6);
  }

  if (rangeStart > rangeEnd) {
    rangeEnd = rangeStart;
  }

  const totalDays = diffDaysInclusive(rangeStart, rangeEnd);
  const resolvedGranularity: "daily" | "monthly" =
    granularity === "daily"
      ? totalDays > 62
        ? "monthly"
        : "daily"
      : granularity === "monthly"
        ? "monthly"
        : totalDays > 45
          ? "monthly"
          : "daily";

  if (resolvedGranularity === "monthly") {
    const [sy, sm] = rangeStart.slice(0, 7).split("-").map(Number);
    const [ey, em] = rangeEnd.slice(0, 7).split("-").map(Number);
    const keys: string[] = [];
    let cy = sy;
    let cm = sm;
    while (cy < ey || (cy === ey && cm <= em)) {
      keys.push(`${cy}-${String(cm).padStart(2, "0")}`);
      cm += 1;
      if (cm > 12) {
        cm = 1;
        cy += 1;
      }
      if (keys.length >= 60) break;
    }
    return { resolvedGranularity, periodKeys: keys.length > 0 ? keys : [todayYmd.slice(0, 7)] };
  }

  const keys: string[] = [];
  for (let i = 0; i < totalDays && i < 62; i++) {
    keys.push(addUtcDaysYmd(rangeStart, i));
  }
  return {
    resolvedGranularity,
    periodKeys: keys.length > 0 ? keys : [todayYmd],
  };
}

/**
 * Builds multi-series trend data from filtered Data Penjualan rows and available services
 * for the selected metric (`jumlah_berkas`, `total_pemasukan`, `total_pengeluaran`, or `total_profit`).
 * Switching metrics only changes the visualized values, never the filtered transaction scope.
 * When zero transactions exist in the selected period, renders all scoped service series on baseline 0.
 */
export function buildSalesTrendSeries(params: {
  filteredRows: readonly ReconciledProfitRow[];
  catalogEntries?: readonly ActiveServiceCatalogEntry[];
  selectedCategory?: string;
  startDate?: string;
  endDate?: string;
  todayYmd?: string;
  granularity?: TrendGranularity;
  metric?: ProfitChartMetric;
}): SalesTrendResult {
  const {
    filteredRows,
    catalogEntries = [],
    selectedCategory = "ALL",
    startDate = "",
    endDate = "",
    todayYmd = getWibTodayYmdFallback(),
    granularity = "auto",
    metric = "jumlah_berkas",
  } = params;

  const titleByKey = new Map<string, string>();
  const orderByKey = new Map<string, number>();
  catalogEntries.forEach((c, idx) => {
    titleByKey.set(c.categoryKey, c.serviceTitle);
    orderByKey.set(c.categoryKey, c.urutan ?? idx + 1);
  });

  const scopedCatalog =
    selectedCategory && selectedCategory !== "ALL"
      ? catalogEntries.filter((c) => c.categoryKey === selectedCategory)
      : catalogEntries;

  const datedRows: Array<{
    ymd: string;
    categoryKey: string;
    serviceTitle: string;
    metricVal: number;
  }> = [];
  const distinctDays = new Set<string>();
  const seriesTotals = new Map<
    string,
    { label: string; totalBerkas: number; totalValue: number }
  >();

  // Pre-seed all scoped service series from Master Layanan / available data so zero-value lines render cleanly
  for (const svc of scopedCatalog) {
    seriesTotals.set(svc.categoryKey, {
      label: svc.serviceTitle,
      totalBerkas: 0,
      totalValue: 0,
    });
  }

  let overallMetricTotal = 0;
  for (const row of filteredRows) {
    const catKey = row.categoryKey || "lainnya";
    const title = titleByKey.get(catKey) || row.serviceTitle || catKey;
    const metricVal = extractRowMetricValue(row, metric);
    overallMetricTotal += metricVal;

    const prev = seriesTotals.get(catKey);
    seriesTotals.set(catKey, {
      label: title,
      totalBerkas: (prev?.totalBerkas || 0) + 1,
      totalValue: (prev?.totalValue || 0) + metricVal,
    });

    const ymd = toWibDateYmd(row.tanggal);
    if (!ymd) continue;
    distinctDays.add(ymd);
    datedRows.push({ ymd, categoryKey: catKey, serviceTitle: title, metricVal });
  }

  const seriesList: SalesTrendSeriesMeta[] = Array.from(seriesTotals.entries())
    .sort(([kA], [kB]) => {
      const oA = orderByKey.get(kA) ?? 999;
      const oB = orderByKey.get(kB) ?? 999;
      if (oA !== oB) return oA - oB;
      return kA.localeCompare(kB);
    })
    .map(([key, info], idx) => ({
      key,
      label: info.label,
      color: resolveSeriesColor(key, idx),
      totalValue: info.totalValue,
      totalBerkas: info.totalBerkas,
    }));

  // If zero dated transactions exist, build baseline zero points for the selected period
  if (datedRows.length === 0) {
    const { resolvedGranularity, periodKeys } = buildBaselinePeriodKeys({
      startDate,
      endDate,
      todayYmd,
      granularity,
    });

    const points: SalesTrendDataPoint[] = periodKeys.map((periodKey) => {
      const point: SalesTrendDataPoint = {
        periodKey,
        label:
          resolvedGranularity === "monthly"
            ? formatMonthShortLabel(periodKey)
            : formatDailyShortLabel(periodKey),
        tooltipLabel:
          resolvedGranularity === "monthly"
            ? formatMonthTooltipLabel(periodKey)
            : formatDailyTooltipLabel(periodKey),
        totalValue: 0,
        totalBerkas: 0,
      };
      for (const s of seriesList) {
        point[s.key] = 0;
      }
      return point;
    });

    return {
      metric,
      granularity: resolvedGranularity,
      series: seriesList,
      points,
      totalValue: 0,
      totalBerkas: 0,
      hasTransactions: false,
      hasNonZeroValues: false,
    };
  }

  const resolvedGranularity: "daily" | "monthly" =
    granularity === "daily"
      ? "daily"
      : granularity === "monthly"
        ? "monthly"
        : distinctDays.size > 45
          ? "monthly"
          : "daily";

  const bucketMap = new Map<
    string,
    { values: Record<string, number>; berkasCounts: Record<string, number> }
  >();
  for (const item of datedRows) {
    const periodKey = resolvedGranularity === "monthly" ? item.ymd.slice(0, 7) : item.ymd;
    if (!bucketMap.has(periodKey)) {
      bucketMap.set(periodKey, { values: {}, berkasCounts: {} });
    }
    const bucket = bucketMap.get(periodKey)!;
    bucket.values[item.categoryKey] = (bucket.values[item.categoryKey] || 0) + item.metricVal;
    bucket.berkasCounts[item.categoryKey] = (bucket.berkasCounts[item.categoryKey] || 0) + 1;
  }

  let hasNonZeroValues = false;
  const sortedPeriodKeys = Array.from(bucketMap.keys()).sort((a, b) => a.localeCompare(b));
  const points: SalesTrendDataPoint[] = sortedPeriodKeys.map((periodKey) => {
    const bucket = bucketMap.get(periodKey)!;
    const point: SalesTrendDataPoint = {
      periodKey,
      label:
        resolvedGranularity === "monthly"
          ? formatMonthShortLabel(periodKey)
          : formatDailyShortLabel(periodKey),
      tooltipLabel:
        resolvedGranularity === "monthly"
          ? formatMonthTooltipLabel(periodKey)
          : formatDailyTooltipLabel(periodKey),
      totalValue: 0,
      totalBerkas: 0,
    };
    let periodMetricTotal = 0;
    let periodBerkasTotal = 0;
    for (const s of seriesList) {
      const val = bucket.values[s.key] || 0;
      const cnt = bucket.berkasCounts[s.key] || 0;
      if (val !== 0) hasNonZeroValues = true;
      point[s.key] = val;
      periodMetricTotal += val;
      periodBerkasTotal += cnt;
    }
    point.totalValue = periodMetricTotal;
    point.totalBerkas = periodBerkasTotal;
    return point;
  });

  return {
    metric,
    granularity: resolvedGranularity,
    series: seriesList,
    points,
    totalValue: overallMetricTotal,
    totalBerkas: filteredRows.length,
    hasTransactions: filteredRows.length > 0,
    hasNonZeroValues,
  };
}

export function buildSalesVolumeTrendSeries(params: {
  filteredRows: readonly ReconciledProfitRow[];
  catalogEntries?: readonly ActiveServiceCatalogEntry[];
  selectedCategory?: string;
  startDate?: string;
  endDate?: string;
  todayYmd?: string;
  granularity?: TrendGranularity;
  metric?: ProfitChartMetric;
}): SalesVolumeTrendResult {
  return buildSalesTrendSeries(params);
}

/**
 * Computes highest & lowest service insights strictly from services with active positive
 * (or non-zero deficit on profit) values under the active filter scope.
 * Never lets Rp 0 / 0-berkas services win or appear as lowest when positive services exist.
 */
export function computeServiceMetricInsights(params: {
  filteredRows: readonly ReconciledProfitRow[];
  catalogEntries?: readonly ActiveServiceCatalogEntry[];
  selectedCategory?: string;
  metric?: ProfitChartMetric;
}): ServiceMetricInsights {
  const {
    filteredRows,
    catalogEntries = [],
    selectedCategory = "ALL",
    metric = "jumlah_berkas",
  } = params;

  const { highestTitle, lowestTitle } = getInsightTitlesForMetric(metric);
  const zeroValueLabel = formatChartMetricValue(0, metric);
  const zeroInsightUnit = formatInsightMetricValue(0, metric);

  const scopedCatalog =
    selectedCategory && selectedCategory !== "ALL"
      ? catalogEntries.filter((c) => c.categoryKey === selectedCategory)
      : catalogEntries;

  const titleByKey = new Map<string, string>();
  const orderByKey = new Map<string, number>();
  catalogEntries.forEach((c, idx) => {
    titleByKey.set(c.categoryKey, c.serviceTitle);
    orderByKey.set(c.categoryKey, c.urutan ?? idx + 1);
  });

  const totalsMap = new Map<
    string,
    { categoryKey: string; serviceTitle: string; value: number; count: number; berkasCount: number }
  >();
  for (const row of filteredRows) {
    const catKey = row.categoryKey || "lainnya";
    const deltaVal = extractRowMetricValue(row, metric);
    const existing = totalsMap.get(catKey);
    if (existing) {
      existing.value += deltaVal;
      existing.count = existing.value;
      existing.berkasCount += 1;
    } else {
      totalsMap.set(catKey, {
        categoryKey: catKey,
        serviceTitle: titleByKey.get(catKey) || row.serviceTitle || catKey,
        value: deltaVal,
        count: deltaVal,
        berkasCount: 1,
      });
    }
  }

  // Filter strictly to services with positive (or non-zero deficit on profit) activity on the selected metric
  const qualifyingList = Array.from(totalsMap.values())
    .filter((item) => (metric === "total_profit" ? item.value !== 0 : item.value > 0))
    .sort((a, b) => {
      if (b.value !== a.value) return b.value - a.value;
      const oA = orderByKey.get(a.categoryKey) ?? 999;
      const oB = orderByKey.get(b.categoryKey) ?? 999;
      if (oA !== oB) return oA - oB;
      return a.serviceTitle.localeCompare(b.serviceTitle);
    });

  // Zero-value state: no qualifying positive/non-zero service on the active metric
  if (qualifyingList.length === 0) {
    const zeroServices = scopedCatalog.map((c) => ({
      categoryKey: c.categoryKey,
      serviceTitle: c.serviceTitle,
      value: 0,
      count: 0,
      berkasCount: 0,
    }));
    const zeroSubject =
      zeroServices.length === 1 ? zeroServices[0].serviceTitle : "Seluruh layanan";
    const zeroSummary = `${zeroSubject} — ${zeroValueLabel}`;

    return {
      metric,
      highestTitle,
      lowestTitle,
      zeroValueLabel,
      hasTransactions: false,
      totalTransactions: filteredRows.length,
      activeScopeCount: scopedCatalog.length,
      zeroTransactionServicesCount: scopedCatalog.length,
      highest: {
        value: 0,
        count: 0,
        services: zeroServices,
        summaryText: zeroSummary,
        lineText: `${highestTitle}: ${zeroSubject} - ${zeroInsightUnit}`,
        isAllZeroTie: true,
        isAllEqual: true,
      },
      lowest: {
        value: 0,
        count: 0,
        services: zeroServices,
        summaryText: zeroSummary,
        lineText: `${lowestTitle}: ${zeroSubject} - ${zeroInsightUnit}`,
        isAllZeroTie: true,
        isAllEqual: true,
      },
    };
  }

  const qualifyingKeys = new Set(qualifyingList.map((q) => q.categoryKey));
  const zeroServicesCount = scopedCatalog.filter((c) => !qualifyingKeys.has(c.categoryKey)).length;

  const maxVal = Math.max(...qualifyingList.map((s) => s.value));
  const minVal = Math.min(...qualifyingList.map((s) => s.value));

  const highestServices = qualifyingList.filter((s) => s.value === maxVal);
  const lowestServices = qualifyingList.filter((s) => s.value === minVal);
  const isAllEqualQualifying =
    maxVal === minVal &&
    (qualifyingList.length > 1 || scopedCatalog.length <= 1);

  const formatTieSummary = (
    items: Array<{ serviceTitle: string }>,
    val: number
  ) => `${items.map((i) => i.serviceTitle).join(", ")} — ${formatChartMetricValue(val, metric)}`;

  const formatLineText = (
    title: string,
    items: Array<{ serviceTitle: string }>,
    val: number
  ) => `${title}: ${items.map((i) => i.serviceTitle).join(", ")} - ${formatInsightMetricValue(val, metric)}`;

  return {
    metric,
    highestTitle,
    lowestTitle,
    zeroValueLabel,
    hasTransactions: true,
    totalTransactions: filteredRows.length,
    activeScopeCount: Math.max(scopedCatalog.length, qualifyingList.length),
    zeroTransactionServicesCount: zeroServicesCount,
    highest: {
      value: maxVal,
      count: maxVal,
      services: highestServices,
      summaryText: formatTieSummary(highestServices, maxVal),
      lineText: formatLineText(highestTitle, highestServices, maxVal),
      isAllZeroTie: false,
      isAllEqual: isAllEqualQualifying,
    },
    lowest: {
      value: minVal,
      count: minVal,
      services: lowestServices,
      summaryText: formatTieSummary(lowestServices, minVal),
      lineText: formatLineText(lowestTitle, lowestServices, minVal),
      isAllZeroTie: false,
      isAllEqual: isAllEqualQualifying,
    },
  };
}

export function computeServiceVolumeInsights(params: {
  filteredRows: readonly ReconciledProfitRow[];
  catalogEntries?: readonly ActiveServiceCatalogEntry[];
  selectedCategory?: string;
  metric?: ProfitChartMetric;
}): ServiceVolumeInsights {
  return computeServiceMetricInsights(params);
}

export type LabaRugiWaterfallStepKind =
  | "inflow"
  | "deduction"
  | "adjustment_in"
  | "adjustment_out"
  | "total_profit"
  | "total_loss"
  | "total_zero";

export interface LabaRugiWaterfallStep {
  key: string;
  label: string;
  shortLabel: string;
  axisLines: [string, string?];
  delta: number;
  start: number;
  end: number;
  range: [number, number];
  kind: LabaRugiWaterfallStepKind;
  isTotal: boolean;
}

export interface LabaRugiWaterfallData {
  steps: LabaRugiWaterfallStep[];
  finalLabaBersih: number;
  baseLabaBersih: number;
  reconciledRunningTotal: number;
  reconcilesToFinal: boolean;
  hasTransactions: boolean;
  outcome: "profit" | "loss" | "zero";
}

export interface BuildLabaRugiWaterfallInput {
  totalPemasukan: number;
  totalPendapatanJasa: number;
  pengeluaranKantor: number;
  pengeluaranMessenger: number;
  realizedCashback: number;
  baseLabaBersih: number;
  includeProfitPending: boolean;
  pendingProfitNominal: number;
  includeCashbackPending: boolean;
  pendingCashbackNominal: number;
  includeTagihanCustomer: boolean;
  uncollectedServiceProfit: number;
  finalLabaBersih: number;
}

export function buildLabaRugiWaterfallSteps(
  input: BuildLabaRugiWaterfallInput
): LabaRugiWaterfallData {
  const totalPemasukan = Number(input.totalPemasukan || 0);
  const totalPendapatanJasa = Number(input.totalPendapatanJasa || 0);
  const pengeluaranKantor = Math.max(0, Number(input.pengeluaranKantor || 0));
  const pengeluaranMessenger = Math.max(0, Number(input.pengeluaranMessenger || 0));
  const realizedCashback = Math.max(0, Number(input.realizedCashback || 0));
  const baseLabaBersih = Number(input.baseLabaBersih || 0);
  const pendingProfitNominal = Math.max(0, Number(input.pendingProfitNominal || 0));
  const pendingCashbackNominal = Math.max(0, Number(input.pendingCashbackNominal || 0));
  const uncollectedServiceProfit = Math.max(0, Number(input.uncollectedServiceProfit || 0));
  const finalLabaBersih = Number(input.finalLabaBersih || 0);

  const accrualAdjustment =
    (input.includeProfitPending ? pendingProfitNominal : 0) -
    (input.includeCashbackPending ? pendingCashbackNominal : 0) +
    (input.includeTagihanCustomer ? uncollectedServiceProfit : 0);

  // 1. Data Penjualan = realized margin jasa (totalPendapatanJasa) + active Data Penjualan accrual toggles
  const penjualanDelta = totalPendapatanJasa + accrualAdjustment;
  // 2. Kas Kantor = office operating outflow + realized cashback payout (matches Tabel Kas Kantor Keluar)
  const kasKantorDelta = -(pengeluaranKantor + realizedCashback);
  // 3. Kas Messenger = courier operating outflow (matches Tabel Kas Messenger Keluar)
  const kasMessengerDelta = -pengeluaranMessenger;

  const steps: LabaRugiWaterfallStep[] = [];
  let running = 0;

  const pushDeltaStep = (
    key: string,
    label: string,
    shortLabel: string,
    axisLines: [string, string?],
    delta: number,
    kind: LabaRugiWaterfallStepKind
  ) => {
    const start = running;
    const end = running + delta;
    running = end;
    steps.push({
      key,
      label,
      shortLabel,
      axisLines,
      delta,
      start,
      end,
      range: [Math.min(start, end), Math.max(start, end)],
      kind,
      isTotal: false,
    });
  };

  pushDeltaStep(
    "data-penjualan",
    "Data Penjualan",
    "Penjualan",
    ["Data", "Penjualan"],
    penjualanDelta,
    penjualanDelta >= 0 ? "inflow" : "deduction"
  );
  pushDeltaStep(
    "kas-kantor",
    "Kas Kantor",
    "Kas Kantor",
    ["Kas", "Kantor"],
    kasKantorDelta,
    "deduction"
  );
  pushDeltaStep(
    "kas-messenger",
    "Kas Messenger",
    "Messenger",
    ["Kas", "Messenger"],
    kasMessengerDelta,
    "deduction"
  );

  const totalKind: LabaRugiWaterfallStepKind =
    finalLabaBersih > 0 ? "total_profit" : finalLabaBersih < 0 ? "total_loss" : "total_zero";

  steps.push({
    key: "laba-rugi-bersih",
    label: "Laba Rugi Bersih",
    shortLabel: "Laba Bersih",
    axisLines: ["Laba Rugi", "Bersih"],
    delta: finalLabaBersih,
    start: 0,
    end: finalLabaBersih,
    range: [Math.min(0, finalLabaBersih), Math.max(0, finalLabaBersih)],
    kind: totalKind,
    isTotal: true,
  });

  const hasTransactions =
    totalPemasukan !== 0 ||
    steps.some((s) => s.delta !== 0);
  const outcome: "profit" | "loss" | "zero" =
    finalLabaBersih > 0 ? "profit" : finalLabaBersih < 0 ? "loss" : "zero";

  return {
    steps,
    finalLabaBersih,
    baseLabaBersih,
    reconciledRunningTotal: running,
    reconcilesToFinal: Math.abs(running - finalLabaBersih) < 0.001,
    hasTransactions,
    outcome,
  };
}
