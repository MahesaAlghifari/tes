/**
 * Dashboard Adapter & Selectors
 * Derives operational and financial metrics strictly from OrderStore and FinanceStore
 * Admin SUN89 — Biro Jasa Management System
 */

import { OperationalOrder, StageName, STAGES } from "../../domain/order/types";
import {
  InvoiceBillingRecord,
  KasKantorItem,
  KasMessengerItem,
  PenjualanContractCategory,
  ProfitItem,
} from "../../domain/finance/types";
import type { ReimbursementRequest } from "../../domain/messenger/types";
import { AuditLogEntry } from "../utils/auditLog";
import { isFullyPaid } from "../../domain/finance/paymentMapping";
import {
  DAY_MS,
  getWibPartsFromEpochMs,
  matchesPeriodWib,
  parseDateFlexibleWib,
} from "../../domain/finance/datePeriod";
import {
  CanonicalLabaRugiSummary,
  isQuarantinedInvoice,
} from "../../domain/finance/labaRugiCanonical";
import {
  normalizeProfitCategoryKey,
  toWibDateYmd,
} from "../../domain/finance/paymentMethodCanonical";
import {
  ActiveServiceCatalogEntry,
  LabaRugiWaterfallData,
  SalesTrendResult,
  ServiceMetricInsights,
  TrendGranularity,
  buildLabaRugiWaterfallSteps,
  buildSalesTrendSeries,
  computeServiceMetricInsights,
} from "../../domain/finance/profitAnalyticsHelpers";
import {
  ResolvedRowPaymentInfo,
  ReconciledProfitRow,
  applyProfitRowFilters,
  reconcileSalesAndProfitRows,
} from "../../domain/finance/profitReconciliationCanonical";
import {
  CANONICAL_SALES_CATEGORIES,
  CANONICAL_SERVICES_METADATA,
} from "../components/DataPenjualan";

export interface DashboardStats {
  berkasAktifCount: number;
  totalClientCount: number;
  taskPendingCount: number;
  totalOrderCount: number;
  orderSelesaiCount: number;
  revenueTotal: number;
  outstandingTotal: number;
  realizedProfitTotal: number;
  saldoKasKantor: number;
}

export interface ServiceDistributionItem {
  name: string;
  value: number;
  count: number;
  color: string;
}

export interface MonthlyTrendItem {
  name: string;
  profit: number;
  orders: number;
}

export interface CalendarReminderItem {
  id: string;
  date: Date;
  type: "payment" | "pickup" | "delivery" | "salary";
  title: string;
  client?: string;
  messenger?: string;
  department?: string;
  location?: string;
  amount?: string;
  orderNo?: string;
}

export interface DashboardActivityItem {
  id: string;
  type: "success" | "pending" | "warning";
  message: string;
  time: string;
  rawDate?: Date;
  href?: string;
}

export interface DashboardActionItem {
  id: string;
  title: string;
  subtitle: string;
  count: number;
  amountLabel?: string;
  severity: "warning" | "danger" | "info" | "primary";
  href: string;
  badgeText: string;
}

export interface StagePipelineItem {
  stage: StageName;
  step: number;
  count: number;
  sharePct: number;
  isBottleneck: boolean;
}

export interface DashboardCapabilities {
  role: string | null;
  canViewBuatOrder: boolean;
  canViewOrderTracking: boolean;
  canViewOrderRekap: boolean;
  canManageStage6: boolean;
  canViewFinanceProfit: boolean;
  canViewFinancePenjualan: boolean;
  canViewKasKantor: boolean;
  canViewKasMessenger: boolean;
  canViewBelumBayar: boolean;
  canViewProfitPending: boolean;
  canViewCashbackPending: boolean;
  canViewLabaRugi: boolean;
  canViewAuditLog: boolean;
  canViewAnyFinance: boolean;
}

export interface KasMessengerSummary {
  saldoAkhir: number;
  pendingReimbursementCount: number;
  pendingReimbursementAmount: number;
}

export interface DashboardAttentionOrderItem {
  orderNo: string;
  customer: string;
  nopol: string;
  layanan: string;
  stage: StageName;
  step: number;
  messenger: string;
  reasons: Array<"Terlambat" | "Tertahan" | "Belum Ditugaskan" | "Supervisi" | "Anomali">;
  severity: "danger" | "warning" | "info";
  deadlineLabel?: string;
}

export interface DashboardOrderStageSummary {
  stage: StageName;
  step: number;
  count: number;
  attentionCount: number;
  lateCount: number;
  stuckCount: number;
  unassignedCount: number;
  orders: OperationalOrder[];
}

export interface DashboardOrderPipelineResult {
  stages: DashboardOrderStageSummary[];
  totalActiveCount: number;
  totalAttentionCount: number;
  lateCount: number;
  stuckCount: number;
  unassignedCount: number;
  supervisiCount: number;
  attentionOrders: DashboardAttentionOrderItem[];
}

export type OperationalReminderCategory =
  | "samsat_estimate"
  | "samsat_process"
  | "pickup"
  | "delivery";

export interface OperationalReminderEvent {
  id: string;
  date: Date;
  ymd: string;
  category: OperationalReminderCategory;
  title: string;
  orderNo: string;
  customer: string;
  nopol: string;
  layanan: string;
  stage: string;
  messenger?: string;
  location?: string;
}

export interface DashboardReminderCalendarData {
  events: OperationalReminderEvent[];
  missingPickupScheduleCount: number;
  missingSamsatEstimateCount: number;
}

export interface DashboardActivityRow {
  id: string;
  timestamp: Date;
  formattedTime: string;
  relativeTime: string;
  userName: string;
  userRole: string;
  action: string;
  module: string;
  details: string;
  objectRef: string | null;
  targetHref: string | null;
  severity: "success" | "pending" | "warning";
  metadata?: Record<string, any>;
}

export interface DashboardServiceDistributionSlice {
  key: string;
  label: string;
  count: number;
  percentage: number;
  color: string;
}

export interface DashboardServiceDistributionResult {
  totalBerkas: number;
  hasTransactions: boolean;
  items: DashboardServiceDistributionSlice[];
}

export interface DashboardFinanceRemindersSummary {
  unpaid: {
    totalCount: number;
    belumBayarCount: number;
    kurangBayarCount: number;
    totalNominal: number;
    items: Array<{
      id: string | number;
      orderNo: string;
      customer: string;
      nopol: string;
      pengurusan: string;
      status: string;
      remaining: number;
      alasanPending: string;
    }>;
  };
  cashback: {
    totalCount: number;
    readyCount: number;
    gatedCount: number;
    cancelledRefundCount: number;
    totalNominal: number;
    items: Array<{
      id: string | number;
      orderNo: string;
      customer: string;
      nopol: string;
      pengurusan: string;
      nominal: number;
      statusCashback: string;
      isPayoutGated: boolean;
      gatingReason: string;
      isCancelled: boolean;
    }>;
  };
}

/**
 * Parse standard or Indonesian dates safely without throwing (delegates to Asia/Jakarta canonical parser)
 */
export function parseDateSafe(dateInput?: string | Date): Date | null {
  return parseDateFlexibleWib(dateInput);
}

/**
 * Format relative time in Indonesian without fake hardcoded timestamps
 */
export function formatRelativeTime(date: Date): string {
  const now = new Date();
  const diffMs = now.getTime() - date.getTime();
  const diffMinutes = Math.floor(diffMs / (1000 * 60));
  const diffHours = Math.floor(diffMs / (1000 * 60 * 60));
  const diffDays = Math.floor(diffMs / (1000 * 60 * 60 * 24));

  if (diffMinutes < 1) return "Baru saja";
  if (diffMinutes < 60) return `${diffMinutes} menit lalu`;
  if (diffHours < 24) return `${diffHours} jam lalu`;
  if (diffDays === 1) return "Kemarin";
  if (diffDays < 7) return `${diffDays} hari lalu`;

  return date.toLocaleDateString("id-ID", {
    day: "numeric",
    month: "short",
    year: "numeric",
  });
}

/**
 * Calculates operational KPIs from OrderStore
 */
export function getOperationalKPIs(
  activeOrders: Record<StageName, OperationalOrder[]>,
  archivedOrders: OperationalOrder[]
) {
  let activeCount = 0;
  const stageCounts: Record<StageName, number> = {
    "Verifikasi": 0,
    "Penjadwalan": 0,
    "Verifikasi Dokumen": 0,
    "Proses Samsat": 0,
    "Verifikasi Ulang": 0,
    "Supervisi": 0,
    "Pengantaran": 0,
    "Dokumen Telah Diterima": 0,
  };

  const clientSet = new Set<string>();

  for (const stage of STAGES) {
    const orders = activeOrders[stage] || [];
    stageCounts[stage] = orders.length;
    activeCount += orders.length;
    orders.forEach((o) => {
      if (o.customer) clientSet.add(o.customer.trim().toLowerCase());
    });
  }

  archivedOrders.forEach((o) => {
    if (o.customer) clientSet.add(o.customer.trim().toLowerCase());
  });

  // Pending tasks: orders awaiting assignment, in verification, or with pending status
  let pendingTasksCount = 0;
  for (const stage of STAGES) {
    for (const order of activeOrders[stage] || []) {
      if (
        order.currentStep <= 2 &&
        (!order.messenger || order.messenger === "Belum Ditugaskan")
      ) {
        pendingTasksCount++;
      } else if (order.messengerTaskStatus === "Pending") {
        pendingTasksCount++;
      }
    }
  }

  const orderSelesaiCount = (activeOrders["Dokumen Telah Diterima"]?.length || 0) + archivedOrders.length;
  const totalOrderCount = activeCount + archivedOrders.length;

  return {
    activeOrdersCount: activeCount,
    totalOrderCount,
    orderSelesaiCount,
    totalClientCount: clientSet.size,
    pendingTasksCount,
    stageCounts,
  };
}

/**
 * Calculates active orders matching a given timeframe filter
 */
export function getBerkasCountByFilter(
  activeOrders: Record<StageName, OperationalOrder[]>,
  filter: "hari" | "minggu" | "bulan" | "tahun"
): number {
  let allActive: OperationalOrder[] = [];
  for (const stage of STAGES) {
    allActive = allActive.concat(activeOrders[stage] || []);
  }

  if (filter === "tahun") {
    return allActive.length;
  }

  const now = new Date();
  const startOfDay = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  const startOfWeek = new Date(now.getFullYear(), now.getMonth(), now.getDate() - 7);
  const startOfMonth = new Date(now.getFullYear(), now.getMonth(), 1);

  return allActive.filter((o) => {
    const d = parseDateSafe(o.createdAt);
    if (!d) return true; // if date unparsed, count as active

    if (filter === "hari") return d >= startOfDay;
    if (filter === "minggu") return d >= startOfWeek;
    if (filter === "bulan") return d >= startOfMonth;
    return true;
  }).length;
}

/**
 * Calculates financial KPIs from FinanceStore
 */
export function getFinancialKPIs(
  invoices: InvoiceBillingRecord[],
  kasKantor: KasKantorItem[],
  profitData: ProfitItem[]
) {
  let revenueTotal = 0;
  let outstandingTotal = 0;

  invoices.forEach((inv) => {
    // Exclude cancelled invoices/orders from revenue and outstanding totals
    const rawInv = inv as unknown as Record<string, unknown>;
    if (
      inv.status === "CANCELLED" ||
      rawInv.status === "Dibatalkan" ||
      inv.billingStatus === "CANCELLED" ||
      rawInv.billingStatus === "Dibatalkan" ||
      Boolean(rawInv.isCancelled)
    ) {
      return;
    }

    revenueTotal += inv.terbayar || 0;
    if (!isFullyPaid(inv.status)) {
      outstandingTotal += inv.sisa || 0;
    }
  });

  const saldoKasKantor = kasKantor.length > 0 ? kasKantor[kasKantor.length - 1].total : 0;
  const realizedProfitTotal = profitData.reduce((sum, p) => sum + (p.profit || 0), 0);

  return {
    revenueTotal,
    outstandingTotal,
    realizedProfitTotal,
    saldoKasKantor,
  };
}

/**
 * Computes Service Distribution from real active & archived orders
 */
export function getServiceDistribution(
  activeOrders: Record<StageName, OperationalOrder[]>,
  archivedOrders: OperationalOrder[]
): ServiceDistributionItem[] {
  let perpanjanganCount = 0;
  let balikNamaCount = 0;
  let mutasiCount = 0;
  let lainnyaCount = 0;

  const countOrder = (order: OperationalOrder) => {
    const s = (order.layanan || "").toLowerCase();
    if (s.includes("perpanjang") || s.includes("stnk")) {
      perpanjanganCount++;
    } else if (s.includes("balik nama") || s.includes("bbn")) {
      balikNamaCount++;
    } else if (s.includes("mutasi")) {
      mutasiCount++;
    } else {
      lainnyaCount++;
    }
  };

  for (const stage of STAGES) {
    (activeOrders[stage] || []).forEach(countOrder);
  }
  archivedOrders.forEach(countOrder);

  const total = perpanjanganCount + balikNamaCount + mutasiCount + lainnyaCount;

  if (total === 0) {
    return [
      { name: "Perpanjang STNK", value: 0, count: 0, color: "var(--chart-1)" },
      { name: "Balik Nama", value: 0, count: 0, color: "var(--chart-2)" },
      { name: "Mutasi", value: 0, count: 0, color: "var(--chart-3)" },
      { name: "Lainnya", value: 0, count: 0, color: "var(--chart-5)" },
    ];
  }

  return [
    {
      name: "Perpanjang STNK",
      value: Math.round((perpanjanganCount / total) * 100),
      count: perpanjanganCount,
      color: "var(--chart-1)",
    },
    {
      name: "Balik Nama",
      value: Math.round((balikNamaCount / total) * 100),
      count: balikNamaCount,
      color: "var(--chart-2)",
    },
    {
      name: "Mutasi",
      value: Math.round((mutasiCount / total) * 100),
      count: mutasiCount,
      color: "var(--chart-3)",
    },
    {
      name: "Lainnya",
      value: Math.round((lainnyaCount / total) * 100),
      count: lainnyaCount,
      color: "var(--chart-5)",
    },
  ];
}

/**
 * Computes Monthly Trend from real orders & profit data
 * Builds 6 rolling month buckets
 */
export function getMonthlyTrend(
  activeOrders: Record<StageName, OperationalOrder[]>,
  archivedOrders: OperationalOrder[],
  profitData: ProfitItem[]
): MonthlyTrendItem[] {
  const monthNames = ["Jan", "Feb", "Mar", "Apr", "Mei", "Jun", "Jul", "Ags", "Sep", "Okt", "Nov", "Des"];
  
  // Construct 6-month window ending with current month
  const now = new Date();
  const buckets: { year: number; month: number; name: string; profit: number; orders: number }[] = [];

  for (let i = 5; i >= 0; i--) {
    const d = new Date(now.getFullYear(), now.getMonth() - i, 1);
    buckets.push({
      year: d.getFullYear(),
      month: d.getMonth(),
      name: monthNames[d.getMonth()],
      profit: 0,
      orders: 0,
    });
  }

  // Aggregate orders by creation month
  const tallyOrder = (order: OperationalOrder) => {
    const d = parseDateSafe(order.createdAt);
    if (!d) return;
    const bucket = buckets.find((b) => b.year === d.getFullYear() && b.month === d.getMonth());
    if (bucket) {
      bucket.orders++;
    }
  };

  for (const stage of STAGES) {
    (activeOrders[stage] || []).forEach(tallyOrder);
  }
  archivedOrders.forEach(tallyOrder);

  // Aggregate realized profits by transaction month
  profitData.forEach((p) => {
    const d = parseDateSafe(p.tanggal);
    if (!d) return;
    const bucket = buckets.find((b) => b.year === d.getFullYear() && b.month === d.getMonth());
    if (bucket) {
      bucket.profit += p.profit || 0;
    }
  });

  return buckets.map((b) => ({
    name: b.name,
    profit: b.profit,
    orders: b.orders,
  }));
}

/**
 * Derives Calendar Reminders from real operational stages and unpaid invoices
 */
export function getCalendarReminders(
  activeOrders: Record<StageName, OperationalOrder[]>,
  invoices: InvoiceBillingRecord[]
): CalendarReminderItem[] {
  const reminders: CalendarReminderItem[] = [];

  // 1. Unpaid invoices needing payment reminder (exclude cancelled invoices)
  invoices
    .filter((inv) => {
      const rawInv = inv as unknown as Record<string, unknown>;
      if (
        inv.status === "CANCELLED" ||
        rawInv.status === "Dibatalkan" ||
        inv.billingStatus === "CANCELLED" ||
        rawInv.billingStatus === "Dibatalkan" ||
        Boolean(rawInv.isCancelled)
      ) {
        return false;
      }
      return !isFullyPaid(inv.status) && inv.billingStatus !== "COMPLETED";
    })
    .forEach((inv) => {
      const d = parseDateSafe(inv.jatuhTempo || inv.tanggal);
      if (d) {
        reminders.push({
          id: `pay-${inv.id}`,
          date: d,
          type: "payment",
          title: inv.status === "Kurang Bayar" ? "Pelunasan Tagihan (Kurang Bayar)" : "Tagihan Belum Lunas",
          client: inv.customer,
          amount: `Rp ${(inv.sisa || 0).toLocaleString("id-ID")}`,
          orderNo: inv.orderNo || inv.invoice,
        });
      }
    });

  // 2. Scheduled Pickups (Stage 2/3)
  const pickupOrders = (activeOrders["Penjadwalan"] || []).concat(activeOrders["Verifikasi Dokumen"] || []);
  pickupOrders.forEach((o) => {
    const d = parseDateSafe(o.tanggalJemput || o.createdAt);
    if (d) {
      reminders.push({
        id: `pickup-${o.orderNo}`,
        date: d,
        type: "pickup",
        title: "Jadwal Penjemputan Dokumen",
        messenger: o.messenger || "Belum Ditugaskan",
        location: o.alamatPenjemputan?.detail || o.alamatPenjemputan?.kota || o.wilayahSamsatAsal || "Jakarta",
        orderNo: o.orderNo,
      });
    }
  });

  // 3. Scheduled Deliveries (Stage 7/8)
  const deliveryOrders = (activeOrders["Pengantaran"] || []).concat(activeOrders["Dokumen Telah Diterima"] || []);
  deliveryOrders.forEach((o) => {
    const d = parseDateSafe(o.tanggalPengantaran || o.tanggalDiterima || o.createdAt);
    if (d) {
      reminders.push({
        id: `deliv-${o.orderNo}`,
        date: d,
        type: "delivery",
        title: o.currentStep === 8 ? "Dokumen Telah Diterima Klien" : "Jadwal Pengantaran Dokumen",
        messenger: o.messengerPengantar || o.messenger || "Belum Ditugaskan",
        location: o.alamatPengantaran?.detail || o.alamatPengantaran?.kota || o.wilayahSamsatAsal || "Jakarta",
        orderNo: o.orderNo,
      });
    }
  });

  return reminders;
}

/**
 * Filter reminders for a specific selected date
 */
export function getRemindersForDate(
  reminders: CalendarReminderItem[],
  selectedDate?: Date
): CalendarReminderItem[] {
  if (!selectedDate) return [];
  const targetYear = selectedDate.getFullYear();
  const targetMonth = selectedDate.getMonth();
  const targetDay = selectedDate.getDate();

  return reminders.filter((r) => {
    return (
      r.date.getFullYear() === targetYear &&
      r.date.getMonth() === targetMonth &&
      r.date.getDate() === targetDay
    );
  });
}

/**
 * Derives Recent Activities from AuditLog (authoritative source of real system activities)
 */
export function getRecentActivities(
  auditLogs: AuditLogEntry[],
  activeOrders?: Record<StageName, OperationalOrder[]>,
  invoices?: InvoiceBillingRecord[]
): DashboardActivityItem[] {
  // Map real audit logs to Dashboard activities
  if (auditLogs.length > 0) {
    return auditLogs.slice(0, 6).map((log) => {
      const actionUpper = (log.action || "").toUpperCase();
      const type: "success" | "pending" | "warning" =
        actionUpper === "CREATE" || actionUpper === "APPROVE" || actionUpper === "ARCHIVE"
          ? "success"
          : actionUpper === "UPDATE"
          ? "pending"
          : "warning";

      return {
        id: `audit-${log.id}`,
        type,
        message: `${log.module}: ${log.details}`,
        time: formatRelativeTime(log.timestamp),
        rawDate: log.timestamp,
      };
    });
  }

  return getOperationalRecentActivities(activeOrders, invoices);
}

/**
 * Safe operational activity feed derived from orders & non-cancelled invoices
 * Used when audit logs are empty or restricted by role permission.
 */
export function getOperationalRecentActivities(
  activeOrders?: Record<StageName, OperationalOrder[]>,
  invoices?: InvoiceBillingRecord[],
  options?: { includeFinancialDetails?: boolean }
): DashboardActivityItem[] {
  const items: DashboardActivityItem[] = [];
  const includeFinancial = options?.includeFinancialDetails ?? false;

  if (activeOrders) {
    for (const stage of STAGES) {
      for (const order of activeOrders[stage] || []) {
        const d = parseDateSafe(order.createdAt);
        if (!d) continue;
        items.push({
          id: `ord-${order.orderNo}`,
          type: order.currentStep >= 7 ? "success" : order.currentStep <= 2 ? "warning" : "pending",
          message: `Order ${order.orderNo} (${order.nopol || order.customer}) berada di tahap ${order.currentStageName}`,
          time: formatRelativeTime(d),
          rawDate: d,
          href: "/order/tracking",
        });
      }
    }
  }

  if (includeFinancial && invoices) {
    for (const inv of invoices) {
      const rawInv = inv as unknown as Record<string, unknown>;
      if (inv.status === "CANCELLED" || inv.billingStatus === "CANCELLED" || Boolean(rawInv.isCancelled)) {
        continue;
      }
      const d = parseDateSafe(inv.tanggalBayar || inv.tanggal);
      if (!d) continue;
      const paid = isFullyPaid(inv.status);
      items.push({
        id: `inv-${inv.id}`,
        type: paid ? "success" : "pending",
        message: `${inv.invoice || inv.orderNo || "Tagihan"} — ${inv.customer} (${inv.status})`,
        time: formatRelativeTime(d),
        rawDate: d,
        href: paid ? "/finance/profit" : "/finance/belum-bayar",
      });
    }
  }

  return items
    .sort((a, b) => (b.rawDate?.getTime() || 0) - (a.rawDate?.getTime() || 0))
    .slice(0, 6);
}

/**
 * Formats Indonesian Rupiah cleanly (supports negatives cleanly for axes & KPIs)
 */
export function formatCurrencyFullIdr(amount: number): string {
  const num = Number.isFinite(amount) ? Math.round(amount) : 0;
  const absFormatted = Math.abs(num).toLocaleString("id-ID");
  return num < 0 ? `-Rp ${absFormatted}` : `Rp ${absFormatted}`;
}

export function formatCurrencyCompactIdr(amount: number): string {
  const num = Number.isFinite(amount) ? amount : 0;
  if (num === 0) return "Rp 0";
  const sign = num < 0 ? "-" : "";
  const abs = Math.abs(num);
  if (abs >= 1_000_000_000) {
    return `${sign}Rp ${(abs / 1_000_000_000).toFixed(1).replace(/\.0$/, "")} M`;
  }
  if (abs >= 1_000_000) {
    return `${sign}Rp ${(abs / 1_000_000).toFixed(1).replace(/\.0$/, "")} Jt`;
  }
  if (abs >= 1_000) {
    return `${sign}Rp ${Math.round(abs / 1_000)} rb`;
  }
  return `${sign}Rp ${Math.round(abs).toLocaleString("id-ID")}`;
}

/**
 * Builds RBAC capability flags for Dashboard widgets and navigation links
 */
export function getDashboardCapabilities(
  role: string | null | undefined,
  canViewPageFn: (role: string | null | undefined, pageId: string) => boolean,
  canManageStageFn?: (role: string | null | undefined, stageNumber: number) => boolean
): DashboardCapabilities {
  const canViewFinanceProfit = canViewPageFn(role, "finance-profit");
  const canViewFinancePenjualan = canViewPageFn(role, "finance-penjualan");
  const canViewKasKantor = canViewPageFn(role, "finance-kas-kantor");
  const canViewKasMessenger = canViewPageFn(role, "finance-kas-messenger");
  const canViewBelumBayar = canViewPageFn(role, "finance-belum-bayar");
  const canViewProfitPending = canViewPageFn(role, "finance-profit-pending");
  const canViewCashbackPending = canViewPageFn(role, "finance-cashback-pending");
  const canViewLabaRugi = canViewPageFn(role, "finance-laba-rugi");

  return {
    role: role ?? null,
    canViewBuatOrder: canViewPageFn(role, "buat-order"),
    canViewOrderTracking: canViewPageFn(role, "order-tracking"),
    canViewOrderRekap: canViewPageFn(role, "order-history"),
    canManageStage6: canManageStageFn ? canManageStageFn(role, 6) : role === "administrator",
    canViewFinanceProfit,
    canViewFinancePenjualan,
    canViewKasKantor,
    canViewKasMessenger,
    canViewBelumBayar,
    canViewProfitPending,
    canViewCashbackPending,
    canViewLabaRugi,
    canViewAuditLog: canViewPageFn(role, "audit-log"),
    canViewAnyFinance:
      canViewFinanceProfit ||
      canViewFinancePenjualan ||
      canViewKasKantor ||
      canViewBelumBayar ||
      canViewProfitPending ||
      canViewCashbackPending ||
      canViewLabaRugi,
  };
}

/**
 * Computes Kas Messenger balance & pending reimbursement metrics
 */
export function getKasMessengerSummary(
  kasMessengerList: KasMessengerItem[],
  reimbursements: ReimbursementRequest[]
): KasMessengerSummary {
  const saldoAkhir = kasMessengerList.length > 0 ? kasMessengerList[kasMessengerList.length - 1].total || 0 : 0;
  const pendingReimbursements = reimbursements.filter(
    (r) => r.status === "Diajukan" || r.status === "Sedang Ditinjau"
  );
  const pendingReimbursementAmount = pendingReimbursements.reduce((sum, r) => sum + (Number(r.amount) || 0), 0);
  return {
    saldoAkhir,
    pendingReimbursementCount: pendingReimbursements.length,
    pendingReimbursementAmount,
  };
}

/**
 * Derives 8-stage pipeline breakdown from stageCounts
 */
export function getDashboardStagePipeline(
  stageCounts: Record<StageName, number>
): StagePipelineItem[] {
  const totalActive = STAGES.reduce((sum, s) => sum + (stageCounts[s] || 0), 0);
  return STAGES.map((stage, index) => {
    const count = stageCounts[stage] || 0;
    const sharePct = totalActive > 0 ? Math.round((count / totalActive) * 100) : 0;
    const isBottleneck = index < 6 && totalActive > 0 && count >= Math.max(3, Math.ceil(totalActive * 0.35));
    return {
      stage,
      step: index + 1,
      count,
      sharePct,
      isBottleneck,
    };
  });
}

/**
 * Derives prioritized operational & financial action queue respecting RBAC capabilities
 */
export function getDashboardActionQueue(params: {
  activeOrders: Record<StageName, OperationalOrder[]>;
  belumBayarList: Array<{ sisa?: number; remaining?: number; totalTagihan?: number; terbayar?: number; status?: string; billingStatus?: string; isCancelled?: boolean }>;
  profitPendingList: Array<{ profit?: number; pendingProfit?: number }>;
  cashbackPendingList: Array<{ cashback?: number }>;
  reimbursements: ReimbursementRequest[];
  capabilities: DashboardCapabilities;
}): DashboardActionItem[] {
  const { activeOrders, belumBayarList, profitPendingList, cashbackPendingList, reimbursements, capabilities } = params;
  const queue: DashboardActionItem[] = [];

  if (capabilities.canViewOrderTracking) {
    const stage1And2 = [...(activeOrders["Verifikasi"] || []), ...(activeOrders["Penjadwalan"] || [])];
    const unassigned = stage1And2.filter(
      (o) => !o.messenger || o.messenger === "Belum Ditugaskan"
    );
    if (unassigned.length > 0) {
      queue.push({
        id: "action-unassigned-orders",
        title: "Berkas Belum Ditugaskan",
        subtitle: "Tahap Verifikasi & Penjadwalan menunggu penugasan messenger",
        count: unassigned.length,
        severity: "warning",
        href: "/order/tracking",
        badgeText: `${unassigned.length} Berkas`,
      });
    }

    const supervisiOrders = activeOrders["Supervisi"] || [];
    if (supervisiOrders.length > 0) {
      queue.push({
        id: "action-stage6-supervisi",
        title: "Menunggu Supervisi (Tahap 6)",
        subtitle: capabilities.canManageStage6
          ? "Berkas siap diperiksa dan disetujui SVP sebelum pengantaran"
          : "Sedang dalam antrean persetujuan SVP",
        count: supervisiOrders.length,
        severity: "info",
        href: "/order/tracking",
        badgeText: `${supervisiOrders.length} Berkas`,
      });
    }
  }

  if (capabilities.canViewKasMessenger) {
    const pendingReimb = reimbursements.filter(
      (r) => r.status === "Diajukan" || r.status === "Sedang Ditinjau"
    );
    if (pendingReimb.length > 0) {
      const totalReimb = pendingReimb.reduce((sum, r) => sum + (Number(r.amount) || 0), 0);
      queue.push({
        id: "action-reimbursement",
        title: "Pengajuan Biaya Messenger",
        subtitle: "Menunggu tinjauan atau persetujuan pencairan kas",
        count: pendingReimb.length,
        amountLabel: formatCurrencyFullIdr(totalReimb),
        severity: "warning",
        href: "/finance/kas-messenger",
        badgeText: `${pendingReimb.length} Pengajuan`,
      });
    }
  }

  if (capabilities.canViewBelumBayar) {
    const activeUnpaid = belumBayarList.filter(
      (inv) => inv.status !== "CANCELLED" && inv.billingStatus !== "CANCELLED" && !inv.isCancelled
    );
    if (activeUnpaid.length > 0) {
      const unpaidTotal = activeUnpaid.reduce((sum, inv) => {
        const rem = inv.remaining ?? inv.sisa ?? Math.max(0, (inv.totalTagihan || 0) - (inv.terbayar || 0));
        return sum + (Number(rem) || 0);
      }, 0);
      queue.push({
        id: "action-belum-bayar",
        title: "Tagihan Belum & Kurang Bayar",
        subtitle: "Perlu penagihan atau verifikasi pelunasan customer",
        count: activeUnpaid.length,
        amountLabel: formatCurrencyFullIdr(unpaidTotal),
        severity: "danger",
        href: "/finance/belum-bayar",
        badgeText: `${activeUnpaid.length} Tagihan`,
      });
    }
  }

  if (capabilities.canViewProfitPending && profitPendingList.length > 0) {
    queue.push({
      id: "action-profit-pending",
      title: "Profit Terpending",
      subtitle: "Pembayaran lunas menunggu penyelesaian berkas Samsat",
      count: profitPendingList.length,
      severity: "primary",
      href: "/finance/profit-pending",
      badgeText: `${profitPendingList.length} Berkas`,
    });
  }

  if (capabilities.canViewCashbackPending && cashbackPendingList.length > 0) {
    const cashbackTotal = cashbackPendingList.reduce((sum, c) => sum + (Number(c.cashback) || 0), 0);
    queue.push({
      id: "action-cashback-pending",
      title: "Cashback Terpending",
      subtitle: "Komitmen cashback menunggu pencairan atau konfirmasi",
      count: cashbackPendingList.length,
      amountLabel: cashbackTotal > 0 ? formatCurrencyFullIdr(cashbackTotal) : undefined,
      severity: "info",
      href: "/finance/cashback-pending",
      badgeText: `${cashbackPendingList.length} Antrean`,
    });
  }

  return queue;
}

/**
 * Returns Asia/Jakarta (WIB) YYYY-MM-DD and preset bounds aligned with Profit / Laba Rugi
 */
export type DashboardPeriodPreset =
  | "today"
  | "this_week"
  | "this_month"
  | "last_month"
  | "this_year"
  | "all"
  | "custom";

export function getDashboardPeriodPresetBounds(
  preset: Exclude<DashboardPeriodPreset, "custom">,
  refDate: Date = new Date()
): { startDate: string; endDate: string; todayYmd: string } {
  const parts = getWibPartsFromEpochMs(refDate.getTime())!;
  const pad2 = (n: number) => String(n).padStart(2, "0");
  const { year, month, day, dayOfWeek, ymd } = parts;

  if (preset === "all") {
    return { startDate: "", endDate: "", todayYmd: ymd };
  }
  if (preset === "today") {
    return { startDate: ymd, endDate: ymd, todayYmd: ymd };
  }
  if (preset === "this_week") {
    const todayWibMidMs = Date.UTC(year, month - 1, day) - 7 * 3600 * 1000;
    const diffFromMon = (dayOfWeek + 6) % 7;
    const monStart = getWibPartsFromEpochMs(todayWibMidMs - diffFromMon * DAY_MS)!;
    const sunEnd = getWibPartsFromEpochMs(todayWibMidMs - diffFromMon * DAY_MS + 6 * DAY_MS)!;
    return { startDate: monStart.ymd, endDate: sunEnd.ymd, todayYmd: ymd };
  }
  if (preset === "this_month") {
    const lastDay = new Date(Date.UTC(year, month, 0)).getUTCDate();
    return {
      startDate: `${year}-${pad2(month)}-01`,
      endDate: `${year}-${pad2(month)}-${pad2(lastDay)}`,
      todayYmd: ymd,
    };
  }
  if (preset === "last_month") {
    const prevYear = month === 1 ? year - 1 : year;
    const prevMonth = month === 1 ? 12 : month - 1;
    const lastDay = new Date(Date.UTC(prevYear, prevMonth, 0)).getUTCDate();
    return {
      startDate: `${prevYear}-${pad2(prevMonth)}-01`,
      endDate: `${prevYear}-${pad2(prevMonth)}-${pad2(lastDay)}`,
      todayYmd: ymd,
    };
  }
  return {
    startDate: `${year}-01-01`,
    endDate: `${year}-12-31`,
    todayYmd: ymd,
  };
}

/**
 * Section 1: Builds multi-series service trend (jumlah berkas per jenis pengurusan)
 * sourced from canonical Data Penjualan reconciliation (`reconcileSalesAndProfitRows`),
 * falling back cleanly to operational orders only if Data Penjualan is RBAC-restricted.
 */
export function buildDashboardSalesTrend(params: {
  canReadSalesData: boolean;
  getContractData: (catKey: PenjualanContractCategory) => any[];
  profitList: ProfitItem[];
  activeOrders: Record<StageName, OperationalOrder[]>;
  archivedOrders: OperationalOrder[];
  activeServiceCatalog: readonly ActiveServiceCatalogEntry[];
  startDate: string;
  endDate: string;
  todayYmd: string;
  granularity?: TrendGranularity;
}): {
  trend: SalesTrendResult;
  insights: ServiceMetricInsights;
  sourceMode: "sales" | "orders";
} {
  const {
    canReadSalesData,
    getContractData,
    profitList,
    activeOrders,
    archivedOrders,
    activeServiceCatalog,
    startDate,
    endDate,
    todayYmd,
    granularity = "auto",
  } = params;

  const emptyPaymentInfo = (): ResolvedRowPaymentInfo => ({
    paymentMethodId: null,
    paymentMethodIds: [],
    paymentMethodLabel: "-",
    paymentBreakdown: [],
    hasVerifiedPayment: false,
  });

  let rawRows: ReconciledProfitRow[] = [];
  let sourceMode: "sales" | "orders" = "sales";

  if (canReadSalesData) {
    const reconciled = reconcileSalesAndProfitRows({
      categories: CANONICAL_SALES_CATEGORIES,
      getCategoryRows: (catKey) => getContractData(catKey as PenjualanContractCategory) || [],
      profitSource: profitList || [],
      serviceMetadata: CANONICAL_SERVICES_METADATA,
      resolveRowPaymentInfo: () => emptyPaymentInfo(),
    });
    rawRows = reconciled.rows;
  } else {
    sourceMode = "orders";
    const allOrders: OperationalOrder[] = [];
    for (const stage of STAGES) {
      allOrders.push(...(activeOrders[stage] || []));
    }
    allOrders.push(...(archivedOrders || []));
    rawRows = allOrders
      .filter((ord) => ord && ord.currentStageName !== "Dibatalkan" && !(ord as any).isCancelled)
      .map((ord) => {
        const catKey = normalizeProfitCategoryKey(ord.layanan, ord.serviceId || ord.service_id);
        const title =
          CANONICAL_SERVICES_METADATA[catKey as keyof typeof CANONICAL_SERVICES_METADATA]?.title ||
          ord.layanan ||
          catKey;
        return {
          id: ord.orderNo,
          orderNo: ord.orderNo,
          categoryKey: catKey,
          serviceTitle: title,
          tanggal: ord.tanggalMasukBerkas || ord.createdAt || "",
          nopol: ord.nopol || "-",
          customer: ord.customer || "-",
          namaBerkas: ord.orderNo,
          uangMasuk: 0,
          uangKeluar: 0,
          profit: 0,
          paymentMethodId: null,
          paymentMethodIds: [],
          paymentMethodLabel: "-",
          paymentBreakdown: [],
          metodePembayaran: "-",
          bankUangKeluar: "-",
          invoice: "-",
        };
      });
  }

  const filteredRows = applyProfitRowFilters(rawRows, {
    startDate,
    endDate,
    selectedCategory: "ALL",
    selectedMethod: "ALL",
  });

  const trend = buildSalesTrendSeries({
    filteredRows,
    catalogEntries: activeServiceCatalog,
    selectedCategory: "ALL",
    startDate,
    endDate,
    todayYmd,
    granularity,
    metric: "jumlah_berkas",
  });

  const insights = computeServiceMetricInsights({
    filteredRows,
    catalogEntries: activeServiceCatalog,
    selectedCategory: "ALL",
    metric: "jumlah_berkas",
  });

  return { trend, insights, sourceMode };
}

/**
 * Largest-remainder integer rounding guaranteeing sum === 100% when total > 0.
 */
export function allocateIntegerPercentages(counts: readonly number[]): number[] {
  const safeCounts = counts.map((c) => Math.max(0, Number(c) || 0));
  const total = safeCounts.reduce((sum, c) => sum + c, 0);
  if (total <= 0) {
    return safeCounts.map(() => 0);
  }

  const shares = safeCounts.map((count, idx) => {
    const exact = (count / total) * 100;
    const floored = count > 0 ? Math.floor(exact) : 0;
    return {
      idx,
      count,
      floored,
      remainder: count > 0 ? exact - floored : -1,
    };
  });

  const currentSum = shares.reduce((sum, s) => sum + s.floored, 0);
  const deficit = Math.max(0, 100 - currentSum);

  const ranked = [...shares]
    .filter((s) => s.count > 0)
    .sort((a, b) => {
      if (b.remainder !== a.remainder) return b.remainder - a.remainder;
      if (b.count !== a.count) return b.count - a.count;
      return a.idx - b.idx;
    });

  const result = shares.map((s) => s.floored);
  for (let i = 0; i < deficit && ranked.length > 0; i++) {
    const target = ranked[i % ranked.length];
    result[target.idx] += 1;
  }

  return result;
}

/**
 * Section 1 & Section 2 Unified Historical Analytics:
 * Uses ALL historical data (unfiltered by period) so Tren Penjualan & Total Berkas Layanan
 * share 1:1 identical totalBerkas, per-service counts, labels, and series colors.
 */
export function buildDashboardSalesAndServiceAnalytics(params: {
  canReadSalesData: boolean;
  getContractData: (catKey: PenjualanContractCategory) => any[];
  profitList: ProfitItem[];
  activeOrders: Record<StageName, OperationalOrder[]>;
  archivedOrders: OperationalOrder[];
  activeServiceCatalog: readonly ActiveServiceCatalogEntry[];
  todayYmd: string;
}): {
  trend: SalesTrendResult;
  insights: ServiceMetricInsights;
  distribution: DashboardServiceDistributionResult;
  sourceMode: "sales" | "orders";
} {
  const { trend, insights, sourceMode } = buildDashboardSalesTrend({
    ...params,
    startDate: "",
    endDate: "",
    granularity: "auto",
  });

  const sortedSeries = [...trend.series].sort((a, b) => {
    if (b.totalBerkas !== a.totalBerkas) return b.totalBerkas - a.totalBerkas;
    return a.label.localeCompare(b.label, "id-ID");
  });

  const percentages = allocateIntegerPercentages(sortedSeries.map((s) => s.totalBerkas));
  const items: DashboardServiceDistributionSlice[] = sortedSeries.map((s, idx) => ({
    key: s.key,
    label: s.label,
    count: s.totalBerkas,
    percentage: percentages[idx] ?? 0,
    color: s.color,
  }));

  return {
    trend,
    insights,
    distribution: {
      totalBerkas: trend.totalBerkas,
      hasTransactions: trend.totalBerkas > 0,
      items,
    },
    sourceMode,
  };
}

/**
 * Section 2: Computes Dashboard Laba Rugi Waterfall using the exact canonical
 * calculation & accrual rules of LabaRugiStatementView (100% Rp parity).
 */
export function buildDashboardLabaRugiWaterfall(params: {
  canonicalSummary: CanonicalLabaRugiSummary;
  invoices: InvoiceBillingRecord[];
  activePreset: DashboardPeriodPreset;
  startDate: string;
  endDate: string;
  includeProfitPending: boolean;
  includeCashbackPending: boolean;
  includeTagihanCustomer: boolean;
  today?: Date;
}): {
  waterfall: LabaRugiWaterfallData;
  pendingProfitNominal: number;
  pendingCashbackNominal: number;
  uncollectedServiceProfit: number;
  finalLabaBersih: number;
  baseLabaBersih: number;
} {
  const {
    canonicalSummary,
    invoices,
    activePreset,
    startDate,
    endDate,
    includeProfitPending,
    includeCashbackPending,
    includeTagihanCustomer,
    today = new Date(),
  } = params;

  const isDateInPeriod = (dateStr?: string | null): boolean => {
    if (activePreset === "all") return true;
    const d = parseDateFlexibleWib(dateStr);
    if (!d) return false;
    return matchesPeriodWib(d, "custom", today, startDate, endDate);
  };

  const periodInvoices = (invoices || []).filter((inv: any) => {
    if (isQuarantinedInvoice(inv)) return false;
    if (
      inv.status === "CANCELLED" ||
      inv.billingStatus === "CANCELLED" ||
      Boolean(inv.isCancelled) ||
      inv.is_void === 1
    ) {
      return false;
    }
    const dStr = inv.tanggalBayar || inv.tanggal || inv.tanggalInvoice || inv.createdAt || "";
    return isDateInPeriod(dStr);
  });

  const filteredTagihanCustomer = periodInvoices.filter((inv: any) => {
    const sisa = Number(inv.sisa ?? inv.sisaTagihan ?? 0);
    return sisa > 0;
  });

  let uncollectedServiceProfit = 0;
  filteredTagihanCustomer.forEach((inv: any) => {
    const total = Number(inv.totalTagihan ?? inv.total_tagihan ?? 0);
    const sisa = Number(inv.sisa ?? inv.sisaTagihan ?? 0);
    const samsat = Number(inv.biayaSamsat ?? inv.biaya_samsat ?? 0);
    if (total > 0 && sisa > 0) {
      const profitPart = Math.max(0, total - samsat);
      uncollectedServiceProfit += Math.round(profitPart * (sisa / total));
    }
  });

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

  let rawPendingCb = 0;
  periodInvoices.forEach((inv: any) => {
    if (inv.cashbackCompletionStatus === "COMPLETED" || Boolean(inv.cashbackCompletedAt)) return;
    const cbNominal = Number(inv.cashback ?? inv.cashback_nominal ?? 0);
    const cbStatus = String(inv.cashbackStatus ?? inv.cashback_status ?? "PENDING").toUpperCase();
    if (cbNominal > 0 && cbStatus === "PENDING") {
      rawPendingCb += cbNominal;
    }
    rawPendingCb += computePendingOverpayment(inv);
  });

  const pendingProfitNominal = canonicalSummary.pendingProfit;
  const pendingCashbackNominal = Math.max(rawPendingCb, canonicalSummary.pendingCashback || 0);
  const baseLabaBersih = canonicalSummary.labaRugiBersih;

  let finalLabaBersih = baseLabaBersih;
  if (includeProfitPending) finalLabaBersih += pendingProfitNominal;
  if (includeCashbackPending) finalLabaBersih -= pendingCashbackNominal;
  if (includeTagihanCustomer) finalLabaBersih += uncollectedServiceProfit;

  const waterfall = buildLabaRugiWaterfallSteps({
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
  });

  return {
    waterfall,
    pendingProfitNominal,
    pendingCashbackNominal,
    uncollectedServiceProfit,
    finalLabaBersih,
    baseLabaBersih,
  };
}

/**
 * Section 3: Audits active order stages against actual deadline/estimate/obstacle metadata
 * without creating artificial workflow stages.
 */
export function getDashboardOrderPipeline(
  activeOrders: Record<StageName, OperationalOrder[]>,
  options?: { nowMs?: number; todayYmd?: string }
): DashboardOrderPipelineResult {
  const nowMs = options?.nowMs ?? Date.now();
  const todayYmd = options?.todayYmd ?? getWibPartsFromEpochMs(nowMs)!.ymd;

  const stages: DashboardOrderStageSummary[] = [];
  const attentionOrders: DashboardAttentionOrderItem[] = [];
  let totalActiveCount = 0;
  let totalAttentionCount = 0;
  let lateCount = 0;
  let stuckCount = 0;
  let unassignedCount = 0;
  let supervisiCount = 0;

  STAGES.forEach((stage, idx) => {
    const step = idx + 1;
    const stageOrders = (activeOrders[stage] || []).filter(
      (o) => o && o.currentStageName !== "Dibatalkan" && !(o as any).isCancelled
    );
    totalActiveCount += stageOrders.length;

    let stageLate = 0;
    let stageStuck = 0;
    let stageUnassigned = 0;
    let stageAttention = 0;

    for (const order of stageOrders) {
      const reasons: DashboardAttentionOrderItem["reasons"] = [];

      // Check real deadlineAt or estimasiSelesaiOrder strictly on unfinished stages (< 8)
      let isLate = false;
      let deadlineLabel: string | undefined;
      if (step < 8) {
        if (order.deadlineAt) {
          const dlMs = new Date(order.deadlineAt).getTime();
          if (Number.isFinite(dlMs) && dlMs < nowMs) {
            isLate = true;
            deadlineLabel = toWibDateYmd(order.deadlineAt) || order.deadlineAt;
          }
        }
        if (!isLate && order.estimasiSelesaiOrder) {
          const estYmd = toWibDateYmd(order.estimasiSelesaiOrder);
          if (estYmd && estYmd < todayYmd) {
            isLate = true;
            deadlineLabel = estYmd;
          }
        }
      }
      if (isLate) {
        reasons.push("Terlambat");
        stageLate++;
        lateCount++;
      }

      const isUnassigned =
        step <= 2 && (!order.messenger || order.messenger === "Belum Ditugaskan");
      if (isUnassigned) {
        reasons.push("Belum Ditugaskan");
        stageUnassigned++;
        unassignedCount++;
      }

      const hasAnomaly = Boolean(order.isFinancialAnomaly);
      if (hasAnomaly) {
        reasons.push("Anomali");
      }

      const isStuck =
        order.messengerTaskStatus === "Pending" ||
        Boolean(order.catatanKendala && order.catatanKendala.trim()) ||
        order.samsatPickupStatus === "Terkendala" ||
        hasAnomaly;
      if (isStuck) {
        reasons.push("Tertahan");
        stageStuck++;
        stuckCount++;
      }

      if (step === 6) {
        reasons.push("Supervisi");
        supervisiCount++;
      }

      if (reasons.length > 0) {
        stageAttention++;
        totalAttentionCount++;
        attentionOrders.push({
          orderNo: order.orderNo,
          customer: order.customer || "-",
          nopol: order.nopol || "-",
          layanan: order.layanan || "-",
          stage,
          step,
          messenger: order.messenger || "Belum Ditugaskan",
          reasons,
          severity: isLate || hasAnomaly ? "danger" : isStuck || isUnassigned ? "warning" : "info",
          deadlineLabel,
        });
      }
    }

    stages.push({
      stage,
      step,
      count: stageOrders.length,
      attentionCount: stageAttention,
      lateCount: stageLate,
      stuckCount: stageStuck,
      unassignedCount: stageUnassigned,
      orders: stageOrders,
    });
  });

  // Prioritize delayed & anomaly items first
  const sevRank: Record<DashboardAttentionOrderItem["severity"], number> = {
    danger: 0,
    warning: 1,
    info: 2,
  };
  attentionOrders.sort((a, b) => sevRank[a.severity] - sevRank[b.severity]);

  return {
    stages,
    totalActiveCount,
    totalAttentionCount,
    lateCount,
    stuckCount,
    unassignedCount,
    supervisiCount,
    attentionOrders,
  };
}

/**
 * Section 4: Formats recent audit logs into concise table rows with extracted object reference & target link.
 */
export function getDashboardActivityRows(
  logs: AuditLogEntry[],
  limit: number = 10
): DashboardActivityRow[] {
  const resolveTargetHref = (moduleName: string, ref: string | null): string | null => {
    const m = (moduleName || "").toLowerCase();
    if (ref && ref.startsWith("ORD-")) return "/order/tracking";
    if (m.includes("order") || m.includes("tracking")) return "/order/tracking";
    if (m.includes("laba rugi") || m.includes("laba-rugi")) return "/finance/laba-rugi";
    if (m.includes("kas kantor") || m.includes("pengeluaran")) return "/finance/kas-kantor";
    if (m.includes("kas messenger") || m.includes("reimbursement")) return "/finance/kas-messenger";
    if (m.includes("belum bayar") || m.includes("tagihan")) return "/finance/belum-bayar";
    if (m.includes("cashback")) return "/finance/cashback-pending";
    if (m.includes("profit")) return "/finance/profit";
    if (m.includes("penjualan")) return "/finance/data-penjualan";
    if (m.includes("layanan")) return "/master-data/layanan";
    if (m.includes("samsat")) return "/master-data/samsat";
    return "/manajemen/riwayat-aktivitas";
  };

  return (logs || []).slice(0, limit).map((log) => {
    const metaRef =
      log.metadata?.orderNo ||
      log.metadata?.order_no ||
      log.metadata?.invoiceNo ||
      log.metadata?.invoice_no ||
      log.metadata?.nopol ||
      null;
    const textMatch = !metaRef
      ? /\b((?:ORD|INV)-[A-Z0-9-]+)\b/i.exec(log.details || "")
      : null;
    const objectRef = metaRef ? String(metaRef) : textMatch ? textMatch[1] : null;

    const actionUpper = (log.action || "").toUpperCase();
    const severity: DashboardActivityRow["severity"] =
      actionUpper === "CREATE" || actionUpper === "APPROVE" || actionUpper === "ARCHIVE"
        ? "success"
        : actionUpper === "UPDATE"
        ? "pending"
        : "warning";

    const ts = log.timestamp instanceof Date ? log.timestamp : new Date(log.timestamp);
    const formattedTime = Number.isNaN(ts.getTime())
      ? "-"
      : ts.toLocaleString("id-ID", {
          day: "2-digit",
          month: "short",
          hour: "2-digit",
          minute: "2-digit",
          timeZone: "Asia/Jakarta",
        });

    return {
      id: String(log.id),
      timestamp: ts,
      formattedTime,
      relativeTime: Number.isNaN(ts.getTime()) ? "-" : formatRelativeTime(ts),
      userName: log.userName || "Sistem",
      userRole: log.userRole || "admin",
      action: log.action || "-",
      module: log.module || "-",
      details: log.details || "-",
      objectRef,
      targetHref: resolveTargetHref(log.module || "", objectRef),
      severity,
      metadata: log.metadata,
    };
  });
}

/**
 * Section 5: Builds Operational Reminder Calendar ONLY from real populated order dates
 * (Estimasi Selesai Samsat, Jadwal Proses Samsat, Jadwal Jemput Dokumen, Pengantaran).
 * Explicitly counts missing dates instead of fabricating estimates.
 */
export function getDashboardReminderCalendarData(
  activeOrders: Record<StageName, OperationalOrder[]>
): DashboardReminderCalendarData {
  const events: OperationalReminderEvent[] = [];
  let missingPickupScheduleCount = 0;
  let missingSamsatEstimateCount = 0;

  for (const stage of STAGES) {
    for (const order of activeOrders[stage] || []) {
      if (!order || order.currentStageName === "Dibatalkan" || (order as any).isCancelled) {
        continue;
      }

      const baseInfo = {
        orderNo: order.orderNo,
        customer: order.customer || "-",
        nopol: order.nopol || "-",
        layanan: order.layanan || "-",
        stage: order.currentStageName || stage,
      };

      // 1. Estimasi Proses / Target Selesai Samsat (field aktual: estimasiSelesaiOrder)
      if (order.currentStep < 8) {
        const estDate = parseDateSafe(order.estimasiSelesaiOrder);
        if (estDate) {
          events.push({
            id: `est-${order.orderNo}`,
            date: estDate,
            ymd: toWibDateYmd(order.estimasiSelesaiOrder) || "",
            category: "samsat_estimate",
            title: "Estimasi Selesai Samsat",
            messenger: order.samsatMessenger || order.messenger,
            location: order.wilayahSamsatAsal || undefined,
            ...baseInfo,
          });
        } else {
          missingSamsatEstimateCount++;
        }
      }

      // 2. Jadwal Proses / Pengambilan Hasil Samsat (Stage 3..6)
      if (order.currentStep >= 3 && order.currentStep <= 6) {
        const samsatRaw = order.samsatPickupDate || order.tanggalProsesSamsat;
        const samsatDate = parseDateSafe(samsatRaw);
        if (samsatDate) {
          events.push({
            id: `samsat-${order.orderNo}`,
            date: samsatDate,
            ymd: toWibDateYmd(samsatRaw) || "",
            category: "samsat_process",
            title: order.samsatPickupDate ? "Jadwal Ambil Hasil Samsat" : "Proses Samsat",
            messenger: order.samsatPickupMessenger || order.samsatMessenger || order.messenger,
            location: order.wilayahSamsatAsal || undefined,
            ...baseInfo,
          });
        }
      }

      // 3. Jadwal Jemput Dokumen (Stage 1..3, STRICTLY real tanggalJemput — no createdAt fallback)
      if (order.currentStep <= 3) {
        const pickupDate = parseDateSafe(order.tanggalJemput);
        if (pickupDate) {
          events.push({
            id: `pickup-${order.orderNo}`,
            date: pickupDate,
            ymd: toWibDateYmd(order.tanggalJemput) || "",
            category: "pickup",
            title: "Jadwal Jemput Dokumen",
            messenger: order.messenger || "Belum Ditugaskan",
            location:
              order.alamatPenjemputan?.detail ||
              order.alamatPenjemputan?.kota ||
              order.wilayahSamsatAsal ||
              undefined,
            ...baseInfo,
          });
        } else {
          missingPickupScheduleCount++;
        }
      }

      // 4. Jadwal Pengantaran (Stage 7..8, STRICTLY real tanggalPengantaran)
      if (order.currentStep >= 7 && order.tanggalPengantaran) {
        const deliveryDate = parseDateSafe(order.tanggalPengantaran);
        if (deliveryDate) {
          events.push({
            id: `deliv-${order.orderNo}`,
            date: deliveryDate,
            ymd: toWibDateYmd(order.tanggalPengantaran) || "",
            category: "delivery",
            title: "Jadwal Pengantaran Dokumen",
            messenger: order.messengerPengantar || order.messenger || "Belum Ditugaskan",
            location:
              order.alamatPengantaran?.detail ||
              order.alamatPengantaran?.kota ||
              order.wilayahSamsatAsal ||
              undefined,
            ...baseInfo,
          });
        }
      }
    }
  }

  events.sort((a, b) => a.date.getTime() - b.date.getTime());

  return {
    events,
    missingPickupScheduleCount,
    missingSamsatEstimateCount,
  };
}

/**
 * Section 6: Consumes authoritative Belum & Kurang Bayar and Cashback Terpending queues
 * directly from FinanceStore without duplicating billing/cashback math.
 */
export function getDashboardFinanceReminders(
  belumBayarList: any[],
  cashbackPendingList: any[]
): DashboardFinanceRemindersSummary {
  const unpaidRows = (belumBayarList || []).filter(
    (item) =>
      item &&
      item.status !== "CANCELLED" &&
      item.billingStatus !== "CANCELLED" &&
      !item.isCancelled
  );

  let belumBayarCount = 0;
  let kurangBayarCount = 0;
  let unpaidNominal = 0;

  const unpaidItems = unpaidRows.map((item) => {
    const remaining = Math.max(
      0,
      Number(item.remaining ?? item.sisa ?? Math.max(0, (item.total || item.totalTagihan || 0) - (item.paid || item.terbayar || 0)))
    );
    const statusLabel = String(item.status || "Belum Bayar");
    if (statusLabel.toLowerCase().includes("kurang")) {
      kurangBayarCount++;
    } else {
      belumBayarCount++;
    }
    unpaidNominal += remaining;
    return {
      id: item.id ?? item.orderNo ?? item.invoice ?? Math.random().toString(),
      orderNo: String(item.orderNo || item.invoice || "-"),
      customer: String(item.customer || "-"),
      nopol: String(item.nopol || "-"),
      pengurusan: String(item.pengurusan || item.jenisLayanan || "Layanan Samsat"),
      status: statusLabel,
      remaining,
      alasanPending: String(item.alasanPending || item.alasan || "Sisa tagihan belum lunas"),
    };
  });

  const cashbackRows = cashbackPendingList || [];
  let readyCount = 0;
  let gatedCount = 0;
  let cancelledRefundCount = 0;
  let cashbackNominal = 0;

  const cashbackItems = cashbackRows.map((item) => {
    const nominal = Math.max(
      0,
      Number(item.totalKewajiban ?? item.overpayment ?? item.komisi ?? item.cashback ?? 0)
    );
    const isPayoutGated = Boolean(item.isPayoutGated);
    const isCancelled = Boolean(item.isCancelled);
    if (isCancelled) {
      cancelledRefundCount++;
    } else if (isPayoutGated) {
      gatedCount++;
    } else {
      readyCount++;
    }
    cashbackNominal += nominal;

    return {
      id: item.id ?? item.orderNo ?? Math.random().toString(),
      orderNo: String(item.orderNo || item.invoice || "-"),
      customer: String(item.customer || "-"),
      nopol: String(item.nopol || "-"),
      pengurusan: String(item.pengurusan || item.jenisLayanan || "Layanan Samsat"),
      nominal,
      statusCashback: String(item.statusCashback || "Pending"),
      isPayoutGated,
      gatingReason: String(item.payoutGatingReason || ""),
      isCancelled,
    };
  });

  return {
    unpaid: {
      totalCount: unpaidItems.length,
      belumBayarCount,
      kurangBayarCount,
      totalNominal: unpaidNominal,
      items: unpaidItems,
    },
    cashback: {
      totalCount: cashbackItems.length,
      readyCount,
      gatedCount,
      cancelledRefundCount,
      totalNominal: cashbackNominal,
      items: cashbackItems,
    },
  };
}
