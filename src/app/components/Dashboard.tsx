import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useInRouterContext, useNavigate } from "react-router";
import { AlertCircle, Plus, RefreshCw } from "lucide-react";
import { Card } from "./ui/card";
import { Button } from "./ui/button";
import { useOrderStore } from "../data/orderStore";
import { useFinanceStore } from "../data/financeStore";
import { useServiceStore } from "../data/serviceStore";
import { permissionStore, usePermissionStore } from "../data/permissionStore";
import { auditLog } from "../utils/auditLog";
import { buildActiveServiceCatalogEntries } from "../../domain/finance/profitAnalyticsHelpers";
import {
  buildDashboardSalesAndServiceAnalytics,
  getDashboardActivityRows,
  getDashboardCapabilities,
  getDashboardFinanceReminders,
  getDashboardOrderPipeline,
  getDashboardPeriodPresetBounds,
  getDashboardReminderCalendarData,
  getKasMessengerSummary,
} from "../data/dashboardAdapter";
import { DashboardSalesTrendSection } from "./dashboard/DashboardSalesTrendSection";
import { DashboardServiceDistributionSection } from "./dashboard/DashboardServiceDistributionSection";
import { DashboardOrderPipelineSection } from "./dashboard/DashboardOrderPipelineSection";
import { DashboardActivityTableSection } from "./dashboard/DashboardActivityTableSection";
import { DashboardReminderCalendarSection } from "./dashboard/DashboardReminderCalendarSection";
import { DashboardFinanceReminderSection } from "./dashboard/DashboardFinanceReminderSection";

export interface DashboardProps {
  onNavigate?: (path: string) => void;
  roleOverride?: string | null;
}

function RouterNavigatorBinder({
  onBind,
}: {
  onBind: (navigateFn: (path: string) => void) => void;
}) {
  const navigate = useNavigate();
  useEffect(() => {
    onBind((path: string) => navigate(path));
  }, [navigate, onBind]);
  return null;
}

function DashboardLoadingSkeleton() {
  return (
    <div
      className="space-y-4"
      role="status"
      aria-live="polite"
      aria-label="Memuat ringkasan dashboard"
    >
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-4">
        <Card className="xl:col-span-7 p-4 sm:p-5 bg-card border-border h-[320px] animate-pulse shadow-none" />
        <Card className="xl:col-span-5 p-4 sm:p-5 bg-card border-border h-[320px] animate-pulse shadow-none" />
      </div>
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-4">
        <Card className="xl:col-span-8 p-4 sm:p-5 bg-card border-border h-[260px] animate-pulse shadow-none" />
        <Card className="xl:col-span-4 p-4 sm:p-5 bg-card border-border h-[260px] animate-pulse shadow-none" />
      </div>
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
        <Card className="lg:col-span-6 p-4 sm:p-5 bg-card border-border h-[280px] animate-pulse shadow-none" />
        <Card className="lg:col-span-6 p-4 sm:p-5 bg-card border-border h-[280px] animate-pulse shadow-none" />
      </div>
    </div>
  );
}

export function Dashboard({ onNavigate: onNavigateProp, roleOverride }: DashboardProps = {}) {
  const inRouter = useInRouterContext();
  const routerNavRef = useRef<((path: string) => void) | null>(null);

  const todayWibYmd = useMemo(
    () => getDashboardPeriodPresetBounds("today").todayYmd,
    []
  );

  const [selectedDate, setSelectedDate] = useState<Date | undefined>(() => new Date());
  const [auditTick, setAuditTick] = useState(0);
  const [isClientMounted, setIsClientMounted] = useState(false);
  const [prefersReducedMotion, setPrefersReducedMotion] = useState(false);
  const [isManualRefreshing, setIsManualRefreshing] = useState(false);

  useEffect(() => {
    setIsClientMounted(true);
    if (typeof window !== "undefined" && typeof window.matchMedia === "function") {
      const mql = window.matchMedia("(prefers-reduced-motion: reduce)");
      setPrefersReducedMotion(mql.matches);
      const handleChange = (e: MediaQueryListEvent) => setPrefersReducedMotion(e.matches);
      mql.addEventListener?.("change", handleChange);
      return () => mql.removeEventListener?.("change", handleChange);
    }
    return undefined;
  }, []);

  useEffect(() => {
    return auditLog.subscribe(() => setAuditTick((t) => t + 1));
  }, []);

  const {
    activeOrders,
    archivedOrders,
    isLoading: isOrdersLoading,
    isInitialized: isOrdersInitialized,
    error: ordersError,
    refresh: refreshOrders,
  } = useOrderStore();

  const {
    invoices,
    profitList,
    kasMessengerList,
    belumBayarList,
    cashbackPendingList,
    reimbursements,
    getContractData,
    isLoading: isFinanceLoading,
    error: financeError,
    refresh: refreshFinance,
  } = useFinanceStore();

  const { services: activeServices } = useServiceStore();
  const { canViewPage, canManageStage } = usePermissionStore();

  const resolvedRole = roleOverride !== undefined ? roleOverride : permissionStore.getSessionRole();
  const capabilities = useMemo(
    () => getDashboardCapabilities(resolvedRole, canViewPage, canManageStage),
    [resolvedRole, canViewPage, canManageStage]
  );

  const handleBindRouterNav = useCallback((fn: (path: string) => void) => {
    routerNavRef.current = fn;
  }, []);

  const handleNavigate = useCallback(
    (path: string) => {
      if (onNavigateProp) {
        onNavigateProp(path);
        return;
      }
      if (routerNavRef.current) {
        routerNavRef.current(path);
        return;
      }
      if (typeof window !== "undefined") {
        window.history.pushState({}, "", path);
      }
    },
    [onNavigateProp]
  );

  const handleRefresh = useCallback(async () => {
    setIsManualRefreshing(true);
    try {
      await Promise.allSettled([refreshOrders(), refreshFinance()]);
    } finally {
      setIsManualRefreshing(false);
    }
  }, [refreshOrders, refreshFinance]);

  const activeServiceCatalog = useMemo(
    () => buildActiveServiceCatalogEntries(activeServices),
    [activeServices]
  );

  // SECTION 1 & SECTION 2 DATA: Seluruh riwayat data historis (1:1 parity, tanpa filter periode)
  const historicalAnalytics = useMemo(
    () =>
      buildDashboardSalesAndServiceAnalytics({
        canReadSalesData:
          capabilities.canViewFinancePenjualan || capabilities.canViewFinanceProfit,
        getContractData,
        profitList,
        activeOrders,
        archivedOrders,
        activeServiceCatalog,
        todayYmd: todayWibYmd,
      }),
    [
      capabilities.canViewFinancePenjualan,
      capabilities.canViewFinanceProfit,
      getContractData,
      profitList,
      activeOrders,
      archivedOrders,
      activeServiceCatalog,
      todayWibYmd,
    ]
  );

  // SECTION 3 DATA: Alur Tahap Berkas / Order Tracking
  const orderPipeline = useMemo(
    () =>
      getDashboardOrderPipeline(activeOrders, {
        todayYmd: todayWibYmd,
      }),
    [activeOrders, todayWibYmd]
  );

  // SECTION 4 DATA: Riwayat Aktivitas (6 terbaru agar proporsional & ringkas)
  const activityRows = useMemo(() => {
    if (!capabilities.canViewAuditLog) return [];
    return getDashboardActivityRows(auditLog.getLogs(), 6);
  }, [auditTick, capabilities.canViewAuditLog]);

  // SECTION 5 DATA: Kalender Pengingat (Samsat & Jemput Dokumen aktual)
  const reminderCalendarData = useMemo(
    () => getDashboardReminderCalendarData(activeOrders),
    [activeOrders]
  );

  // SECTION 6 DATA: Reminder Keuangan (Belum & Kurang Bayar + Cashback Terpending)
  const financeReminders = useMemo(
    () => getDashboardFinanceReminders(belumBayarList, cashbackPendingList),
    [belumBayarList, cashbackPendingList]
  );

  const kasMessengerSummary = useMemo(
    () => getKasMessengerSummary(kasMessengerList, reimbursements),
    [kasMessengerList, reimbursements]
  );

  const showFinanceReminderSection =
    capabilities.canViewBelumBayar ||
    capabilities.canViewCashbackPending ||
    capabilities.canViewKasMessenger;

  const todayLabelWib = useMemo(() => {
    try {
      return new Intl.DateTimeFormat("id-ID", {
        weekday: "long",
        day: "numeric",
        month: "long",
        year: "numeric",
        timeZone: "Asia/Jakarta",
      }).format(new Date());
    } catch {
      return new Date().toLocaleDateString("id-ID");
    }
  }, []);

  const showInitialSkeleton =
    (isOrdersLoading || isFinanceLoading) &&
    !isOrdersInitialized &&
    orderPipeline.totalActiveCount === 0 &&
    invoices.length === 0;

  const rawError = ordersError || financeError;
  const combinedError =
    rawError instanceof Error ? rawError.message : rawError ? String(rawError) : null;

  return (
    <div
      style={{
        fontFamily: '"Inter", var(--font-family-sans)',
        ["--dashboard-accent" as string]: "var(--primary)",
      }}
      className="content-fluid space-y-4 pb-6 overflow-x-hidden antialiased"
    >
      {inRouter ? <RouterNavigatorBinder onBind={handleBindRouterNav} /> : null}

      {/* Compact Header */}
      <header className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
        <div className="flex flex-wrap items-center gap-2 min-w-0">
          <h1 className="typography-page-title text-foreground">Dashboard</h1>
          <span className="text-[11.5px] font-medium px-2.5 py-0.5 rounded-full border border-border bg-card text-muted-foreground">
            {todayLabelWib}
          </span>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={handleRefresh}
            disabled={isManualRefreshing || isOrdersLoading || isFinanceLoading}
            className="gap-1.5 h-8 text-xs shadow-none"
          >
            <RefreshCw
              className={`size-3.5 ${
                isManualRefreshing && !prefersReducedMotion ? "animate-spin" : ""
              }`}
              aria-hidden="true"
            />
            <span>{isManualRefreshing ? "Menyinkronkan..." : "Muat Ulang"}</span>
          </Button>

          {capabilities.canViewBuatOrder ? (
            <Button
              type="button"
              size="sm"
              onClick={() => handleNavigate("/order/buat")}
              className="gap-1.5 h-8 text-xs shadow-none"
            >
              <Plus className="size-3.5" aria-hidden="true" />
              <span>Buat Order</span>
            </Button>
          ) : null}
        </div>
      </header>

      {/* Recoverable Error Alert */}
      {combinedError ? (
        <div
          role="alert"
          className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 p-3.5 rounded-xl border"
          style={{
            backgroundColor: "var(--color-error-bg)",
            borderColor: "var(--color-error-border)",
            color: "var(--color-error-fg)",
          }}
        >
          <div className="flex items-start gap-2.5 min-w-0">
            <AlertCircle className="size-4 mt-0.5 shrink-0" aria-hidden="true" />
            <div className="min-w-0">
              <p className="text-xs sm:text-sm font-medium">
                Sebagian data gagal dimuat dari server
              </p>
              <p className="text-xs opacity-90 break-words">{combinedError}</p>
            </div>
          </div>
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={handleRefresh}
            disabled={isManualRefreshing}
            className="shrink-0 bg-card text-foreground"
          >
            Coba Lagi
          </Button>
        </div>
      ) : null}

      {showInitialSkeleton ? (
        <DashboardLoadingSkeleton />
      ) : (
        <>
          {/* Row 1: Tren Penjualan per Jenis Pengurusan + Total Berkas Layanan */}
          <section
            aria-label="Analitik Historis Penjualan dan Distribusi Layanan"
            className="grid grid-cols-1 xl:grid-cols-12 gap-4 items-stretch"
          >
            <div className="xl:col-span-7 min-w-0">
              <DashboardSalesTrendSection
                trend={historicalAnalytics.trend}
                insights={historicalAnalytics.insights}
                sourceMode={historicalAnalytics.sourceMode}
                capabilities={capabilities}
                isClientMounted={isClientMounted}
                prefersReducedMotion={prefersReducedMotion}
                onNavigate={handleNavigate}
              />
            </div>

            <div className="xl:col-span-5 min-w-0">
              <DashboardServiceDistributionSection
                distribution={historicalAnalytics.distribution}
                capabilities={capabilities}
                isClientMounted={isClientMounted}
                prefersReducedMotion={prefersReducedMotion}
                onNavigate={handleNavigate}
              />
            </div>
          </section>

          {/* Row 2: Alur Tahap Berkas / Order Tracking + Reminder Keuangan */}
          <section
            aria-label="Operasional Berkas dan Reminder Keuangan"
            className="grid grid-cols-1 xl:grid-cols-12 gap-4 items-stretch"
          >
            <div className={showFinanceReminderSection ? "xl:col-span-8 min-w-0" : "xl:col-span-12 min-w-0"}>
              <DashboardOrderPipelineSection
                pipeline={orderPipeline}
                capabilities={capabilities}
                onNavigate={handleNavigate}
              />
            </div>

            {showFinanceReminderSection ? (
              <div className="xl:col-span-4 min-w-0">
                <DashboardFinanceReminderSection
                  reminders={financeReminders}
                  kasMessengerSummary={kasMessengerSummary}
                  capabilities={capabilities}
                  onNavigate={handleNavigate}
                />
              </div>
            ) : null}
          </section>

          {/* Row 3: Riwayat Aktivitas + Kalender Pengingat */}
          <section
            aria-label="Riwayat Aktivitas dan Kalender Pengingat"
            className="grid grid-cols-1 lg:grid-cols-12 gap-4 items-stretch"
          >
            <div className="lg:col-span-6 min-w-0">
              <DashboardActivityTableSection
                rows={activityRows}
                capabilities={capabilities}
                onNavigate={handleNavigate}
              />
            </div>

            <div className="lg:col-span-6 min-w-0">
              <DashboardReminderCalendarSection
                reminderData={reminderCalendarData}
                selectedDate={selectedDate}
                onSelectDate={setSelectedDate}
                capabilities={capabilities}
                onNavigate={handleNavigate}
              />
            </div>
          </section>
        </>
      )}
    </div>
  );
}
