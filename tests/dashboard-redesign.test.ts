import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import {
  allocateIntegerPercentages,
  buildDashboardSalesAndServiceAnalytics,
  formatCurrencyCompactIdr,
  formatCurrencyFullIdr,
  getCalendarReminders,
  getDashboardActivityRows,
  getDashboardCapabilities,
  getDashboardFinanceReminders,
  getDashboardOrderPipeline,
  getDashboardPeriodPresetBounds,
  getDashboardReminderCalendarData,
  getFinancialKPIs,
  getKasMessengerSummary,
  getServiceDistribution,
} from "../src/app/data/dashboardAdapter";
import { Dashboard } from "../src/app/components/Dashboard";
import { DashboardSalesTrendSection } from "../src/app/components/dashboard/DashboardSalesTrendSection";
import { DashboardServiceDistributionSection } from "../src/app/components/dashboard/DashboardServiceDistributionSection";
import { DashboardOrderPipelineSection } from "../src/app/components/dashboard/DashboardOrderPipelineSection";
import { DashboardActivityTableSection } from "../src/app/components/dashboard/DashboardActivityTableSection";
import { DashboardReminderCalendarSection } from "../src/app/components/dashboard/DashboardReminderCalendarSection";
import { DashboardFinanceReminderSection } from "../src/app/components/dashboard/DashboardFinanceReminderSection";
import { permissionStore } from "../src/app/data/permissionStore";
import { OperationalOrder, STAGES, StageName } from "../src/domain/order/types";
import type { AuditLogEntry } from "../src/app/utils/auditLog";

function makeEmptyStages(): Record<StageName, OperationalOrder[]> {
  return {
    "Verifikasi": [],
    "Penjadwalan": [],
    "Verifikasi Dokumen": [],
    "Proses Samsat": [],
    "Verifikasi Ulang": [],
    "Supervisi": [],
    "Pengantaran": [],
    "Dokumen Telah Diterima": [],
  };
}

test("allocateIntegerPercentages: always sums to exactly 100% when total > 0, and 0% when total === 0", () => {
  const equalThree = allocateIntegerPercentages([1, 1, 1]);
  assert.deepEqual(equalThree, [34, 33, 33]);
  assert.equal(equalThree.reduce((a, b) => a + b, 0), 100);

  const mixed = allocateIntegerPercentages([120, 90, 60, 30, 0]);
  assert.deepEqual(mixed, [40, 30, 20, 10, 0]);
  assert.equal(mixed.reduce((a, b) => a + b, 0), 100);

  const tricky = allocateIntegerPercentages([7, 7, 7, 1]);
  assert.equal(tricky.reduce((a, b) => a + b, 0), 100);

  const zeros = allocateIntegerPercentages([0, 0, 0]);
  assert.deepEqual(zeros, [0, 0, 0]);
});

test("Section 1 & 2 Unified Analytics: full historical data, 1:1 count parity, sorted desc, consistent colors & active 0-tx services", () => {
  const catalog = [
    {
      serviceId: "svc-1y",
      categoryKey: "perpanjangan-1-tahun",
      serviceTitle: "Perpanjangan 1 Tahun",
      urutan: 1,
      isActiveMaster: true,
    },
    {
      serviceId: "svc-bbn",
      categoryKey: "balik-nama",
      serviceTitle: "Balik Nama",
      urutan: 2,
      isActiveMaster: true,
    },
    {
      serviceId: "svc-mut",
      categoryKey: "mutasi-asal",
      serviceTitle: "Mutasi",
      urutan: 3,
      isActiveMaster: true,
    },
  ];

  // Multi-year historical rows to ensure Dashboard never filters by current month/week
  const getContractData = (catKey: string) => {
    if (catKey === "perpanjangan-1-tahun") {
      return [
        { orderNo: "ORD-2024-1", tanggal: "2024-03-10", customer: "Budi", statusPengerjaan: "Selesai" },
        { orderNo: "ORD-2025-2", tanggal: "2025-07-14", customer: "Sari", statusPengerjaan: "Selesai" },
        { orderNo: "ORD-2026-3", tanggal: "2026-12-02", customer: "Dian", statusPengerjaan: "Aktif" },
      ];
    }
    if (catKey === "balik-nama") {
      return [
        { orderNo: "ORD-2025-4", tanggal: "2025-11-20", customer: "Raka", statusPengerjaan: "Selesai" },
      ];
    }
    return [];
  };

  const analytics = buildDashboardSalesAndServiceAnalytics({
    canReadSalesData: true,
    getContractData: getContractData as any,
    profitList: [],
    activeOrders: makeEmptyStages(),
    archivedOrders: [],
    activeServiceCatalog: catalog,
    todayYmd: "2026-12-02",
  });

  assert.equal(analytics.sourceMode, "sales");
  assert.equal(analytics.trend.totalBerkas, 4, "Must aggregate across entire history (2024..2026)");
  assert.equal(analytics.distribution.totalBerkas, analytics.trend.totalBerkas, "Donut total MUST match Trend total");
  assert.equal(analytics.distribution.hasTransactions, true);

  // Sorted descending by count & active 0-transaction service preserved
  assert.equal(analytics.distribution.items.length, 3);
  assert.equal(analytics.distribution.items[0].key, "perpanjangan-1-tahun");
  assert.equal(analytics.distribution.items[0].count, 3);
  assert.equal(analytics.distribution.items[0].percentage, 75);
  assert.equal(analytics.distribution.items[1].key, "balik-nama");
  assert.equal(analytics.distribution.items[1].count, 1);
  assert.equal(analytics.distribution.items[1].percentage, 25);
  assert.equal(analytics.distribution.items[2].key, "mutasi-asal");
  assert.equal(analytics.distribution.items[2].count, 0);
  assert.equal(analytics.distribution.items[2].percentage, 0);

  const pctSum = analytics.distribution.items.reduce((sum, i) => sum + i.percentage, 0);
  assert.equal(pctSum, 100);

  // Color consistency between Section 1 & Section 2
  for (const distItem of analytics.distribution.items) {
    const trendSeries = analytics.trend.series.find((s) => s.key === distItem.key);
    assert.ok(trendSeries);
    assert.equal(distItem.color, trendSeries!.color);
  }

  // Empty data handling
  const emptyAnalytics = buildDashboardSalesAndServiceAnalytics({
    canReadSalesData: true,
    getContractData: () => [],
    profitList: [],
    activeOrders: makeEmptyStages(),
    archivedOrders: [],
    activeServiceCatalog: catalog,
    todayYmd: "2026-12-02",
  });
  assert.equal(emptyAnalytics.distribution.totalBerkas, 0);
  assert.equal(emptyAnalytics.distribution.hasTransactions, false);
});

test("Section 3, 4, 5, 6 Adapters: Order pipeline, Activity table, Reminder calendar (no fake dates) & Finance reminders", () => {
  const active = makeEmptyStages();
  active["Verifikasi"].push({
    orderNo: "ORD-LATE-1",
    customer: "Budi",
    nopol: "B 1111 XX",
    layanan: "Balik Nama",
    currentStep: 1,
    currentStageName: "Verifikasi",
    createdAt: "2026-11-28",
    estimasiSelesaiOrder: "2026-12-01",
  } as unknown as OperationalOrder);
  active["Proses Samsat"].push({
    orderNo: "ORD-SAMSAT-2",
    customer: "Dewi",
    nopol: "B 2222 YY",
    layanan: "Mutasi",
    currentStep: 4,
    currentStageName: "Proses Samsat",
    createdAt: "2026-12-01",
    tanggalProsesSamsat: "2026-12-04",
    messengerTaskStatus: "Pending",
  } as unknown as OperationalOrder);

  const pipeline = getDashboardOrderPipeline(active, {
    todayYmd: "2026-12-02",
    nowMs: new Date("2026-12-02T10:00:00+07:00").getTime(),
  });
  assert.equal(pipeline.stages.length, STAGES.length);
  assert.equal(pipeline.totalActiveCount, 2);
  assert.equal(pipeline.lateCount, 1);
  assert.equal(pipeline.stuckCount, 1);
  assert.equal(pipeline.unassignedCount, 1);

  const calendarData = getDashboardReminderCalendarData(active);
  assert.equal(calendarData.events.filter((e) => e.category === "pickup").length, 0);
  assert.equal(calendarData.missingPickupScheduleCount, 1);
  assert.equal(calendarData.missingSamsatEstimateCount, 1);
  assert.ok(calendarData.events.some((e) => e.category === "samsat_estimate" && e.orderNo === "ORD-LATE-1"));
  assert.ok(calendarData.events.some((e) => e.category === "samsat_process" && e.orderNo === "ORD-SAMSAT-2"));

  const logs: AuditLogEntry[] = [
    {
      id: "log-1",
      timestamp: new Date("2026-12-02T09:30:00+07:00"),
      userId: "usr-1",
      userName: "Raka Admin",
      userRole: "admin",
      action: "UPDATE",
      module: "Order Tracking",
      details: "Memajukan berkas ORD-LATE-1 ke tahap verifikasi dokumen",
    },
  ];
  const actRows = getDashboardActivityRows(logs, 6);
  assert.equal(actRows.length, 1);
  assert.equal(actRows[0].objectRef, "ORD-LATE-1");
  assert.equal(actRows[0].targetHref, "/order/tracking");

  const finRem = getDashboardFinanceReminders(
    [{ id: 1, orderNo: "ORD-1", customer: "Andi", status: "Kurang Bayar", remaining: 250000 }],
    [{ id: 2, orderNo: "ORD-2", customer: "Sinta", totalKewajiban: 100000, isPayoutGated: true, statusCashback: "Pending" }]
  );
  assert.equal(finRem.unpaid.totalCount, 1);
  assert.equal(finRem.unpaid.kurangBayarCount, 1);
  assert.equal(finRem.unpaid.totalNominal, 250000);
  assert.equal(finRem.cashback.totalCount, 1);
  assert.equal(finRem.cashback.gatedCount, 1);
  assert.equal(finRem.cashback.totalNominal, 100000);
});

test("Full Dashboard SSR & Revisi Phase 2 UI: zero Waterfall, zero period filter, renders Total Berkas Layanan Donut + CTA /finance/profit", () => {
  const canView = (r: string | null | undefined, pageId: string) => permissionStore.canViewPage(r, pageId);
  const canStage = (r: string | null | undefined, stage: number) => permissionStore.canManageStage(r, stage);
  const svpCaps = getDashboardCapabilities("administrator", canView, canStage);

  const navigatedPaths: string[] = [];
  const svpHtml = renderToStaticMarkup(
    React.createElement(Dashboard, {
      roleOverride: "administrator",
      onNavigate: (p) => navigatedPaths.push(p),
    })
  );

  // Required sections present
  assert.ok(svpHtml.includes("Tren Penjualan per Jenis Pengurusan"));
  assert.ok(svpHtml.includes("Total Berkas Layanan"));
  assert.ok(svpHtml.includes("Alur Tahap Berkas"));
  assert.ok(svpHtml.includes("Riwayat Aktivitas"));
  assert.ok(svpHtml.includes("Kalender Pengingat"));
  assert.ok(svpHtml.includes("Reminder Keuangan"));
  assert.ok(svpHtml.includes("Lihat Detail"));

  // Removed Waterfall & period controls MUST NOT appear on Dashboard
  assert.equal(svpHtml.includes("Jembatan Laba Rugi"), false);
  assert.equal(svpHtml.includes("Laba Rugi Bersih"), false);
  assert.equal(svpHtml.includes("Periode Kustom"), false);

  const adminHtml = renderToStaticMarkup(React.createElement(Dashboard, { roleOverride: "admin" }));
  assert.ok(adminHtml.includes("Tren Penjualan per Jenis Pengurusan"));
  assert.ok(adminHtml.includes("Total Berkas Layanan"));
  assert.ok(adminHtml.includes("Alur Tahap Berkas"));
  assert.ok(adminHtml.includes("Kalender Pengingat"));
  assert.ok(adminHtml.includes("Reminder Kas Messenger"));

  // Donut empty state vs populated state
  const emptyDonutHtml = renderToStaticMarkup(
    React.createElement(DashboardServiceDistributionSection, {
      distribution: { totalBerkas: 0, hasTransactions: false, items: [] },
      capabilities: svpCaps,
      isClientMounted: false,
      prefersReducedMotion: true,
      onNavigate: () => {},
    })
  );
  assert.ok(emptyDonutHtml.includes("Belum ada berkas layanan"));
  assert.equal(emptyDonutHtml.includes("0%"), false, "Empty state must not show fake 0% slices");

  const populatedDonutHtml = renderToStaticMarkup(
    React.createElement(DashboardServiceDistributionSection, {
      distribution: {
        totalBerkas: 300,
        hasTransactions: true,
        items: [
          { key: "perpanjangan-1-tahun", label: "Perpanjangan 1 Tahun", count: 120, percentage: 40, color: "#2563eb" },
          { key: "balik-nama", label: "Balik Nama", count: 180, percentage: 60, color: "#16a34a" },
        ],
      },
      capabilities: svpCaps,
      isClientMounted: false,
      prefersReducedMotion: true,
      onNavigate: () => {},
    })
  );
  assert.ok(populatedDonutHtml.includes("300"));
  assert.ok(populatedDonutHtml.includes("Total Berkas"));
  assert.ok(populatedDonutHtml.includes("120 berkas"));
  assert.ok(populatedDonutHtml.includes("40%"));
  assert.ok(populatedDonutHtml.includes("Lihat Detail"));

  // Other sections empty states
  const pipelineHtml = renderToStaticMarkup(
    React.createElement(DashboardOrderPipelineSection, {
      pipeline: getDashboardOrderPipeline(makeEmptyStages()),
      capabilities: svpCaps,
      onNavigate: () => {},
    })
  );
  assert.ok(pipelineHtml.includes("Tidak ada berkas terlambat, tertahan, atau menunggu penugasan"));

  const activityEmptyHtml = renderToStaticMarkup(
    React.createElement(DashboardActivityTableSection, {
      rows: [],
      capabilities: svpCaps,
      onNavigate: () => {},
    })
  );
  assert.ok(activityEmptyHtml.includes("Belum ada aktivitas tercatat"));

  const financeEmptyHtml = renderToStaticMarkup(
    React.createElement(DashboardFinanceReminderSection, {
      reminders: getDashboardFinanceReminders([], []),
      kasMessengerSummary: getKasMessengerSummary([], []),
      capabilities: svpCaps,
      onNavigate: () => {},
    })
  );
  assert.ok(financeEmptyHtml.includes("Semua tagihan customer sudah lunas."));

  const calHtml = renderToStaticMarkup(
    React.createElement(DashboardReminderCalendarSection, {
      reminderData: getDashboardReminderCalendarData(makeEmptyStages()),
      selectedDate: new Date(2026, 11, 2),
      onSelectDate: () => {},
      capabilities: svpCaps,
      onNavigate: () => {},
    })
  );
  assert.ok(calHtml.includes("Kalender Pengingat"));

  assert.equal(typeof formatCurrencyFullIdr, "function");
  assert.equal(typeof formatCurrencyCompactIdr, "function");
  assert.equal(typeof getCalendarReminders, "function");
  assert.equal(typeof getFinancialKPIs, "function");
  assert.equal(typeof getServiceDistribution, "function");
  assert.equal(typeof getDashboardPeriodPresetBounds, "function");
  assert.equal(typeof DashboardSalesTrendSection, "function");
});

test("Design System, Layout & Reduced Motion Contracts: CSS variables, Inter font, zero period bar, zero #2563eb hardcode", () => {
  const files = [
    "src/app/components/Dashboard.tsx",
    "src/app/components/dashboard/DashboardSalesTrendSection.tsx",
    "src/app/components/dashboard/DashboardServiceDistributionSection.tsx",
    "src/app/components/dashboard/DashboardOrderPipelineSection.tsx",
    "src/app/components/dashboard/DashboardActivityTableSection.tsx",
    "src/app/components/dashboard/DashboardReminderCalendarSection.tsx",
    "src/app/components/dashboard/DashboardFinanceReminderSection.tsx",
    "src/app/data/dashboardAdapter.ts",
  ];

  for (const rel of files) {
    const content = fs.readFileSync(path.resolve(rel), "utf8");
    assert.equal(content.includes("#2563eb"), false, `${rel} must not hardcode #2563eb`);
    assert.equal(content.includes("#3b82f6"), false, `${rel} must not hardcode #3b82f6`);
  }

  const dashSrc = fs.readFileSync(path.resolve("src/app/components/Dashboard.tsx"), "utf8");
  assert.ok(dashSrc.includes("var(--primary)"), "Dashboard.tsx must consume var(--primary)");
  assert.ok(dashSrc.includes("Inter"), "Dashboard.tsx must prioritize Inter font");
  assert.equal(dashSrc.includes("CustomPeriodPopupButton"), false, "Dashboard must not include period popup filter");
  assert.equal(dashSrc.includes("LabaRugiWaterfallPanel"), false, "Dashboard must not mount LabaRugi Waterfall");

  // Confirm LabaRugiWaterfallPanel still exists & intact for /finance/laba-rugi
  assert.ok(fs.existsSync(path.resolve("src/app/components/finance/LabaRugiWaterfallPanel.tsx")));

  const tokensCss = fs.readFileSync(path.resolve("src/styles/design-tokens.css"), "utf8");
  assert.ok(tokensCss.includes("prefers-reduced-motion: reduce"), "design-tokens.css must respect prefers-reduced-motion");
});
