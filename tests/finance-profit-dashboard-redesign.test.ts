import test from "node:test";
import assert from "node:assert/strict";
import React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { MemoryRouter } from "react-router";

import {
  PROFIT_CHART_METRIC_OPTIONS,
  aggregateProfitGroupsWithActiveServices,
  buildActiveServiceCatalogEntries,
  buildSalesTrendSeries,
  buildSalesVolumeTrendSeries,
  computeServiceMetricInsights,
  computeServiceVolumeInsights,
  formatChartMetricAxisTick,
  formatChartMetricValue,
  formatCustomPeriodRangeLabel,
  resolveMonthDateRange,
  validateCustomDateRange,
  validatePopupCustomDateRange,
} from "../src/domain/finance/profitAnalyticsHelpers";
import {
  applyProfitRowFilters,
  type ReconciledProfitRow,
} from "../src/domain/finance/profitReconciliationCanonical";
import {
  ProfitReconciliationView,
  resolveProfitPeriodSelection,
} from "../src/app/components/finance/ProfitReconciliationView";
import { SalesTrendChartPanel } from "../src/app/components/finance/SalesTrendChartPanel";

function makeRow(overrides: Partial<ReconciledProfitRow>): ReconciledProfitRow {
  return {
    id: overrides.id ?? "1",
    orderNo: overrides.orderNo ?? "ORD-001",
    categoryKey: overrides.categoryKey ?? "perpanjangan-1-tahun",
    serviceTitle: overrides.serviceTitle ?? "Perpanjangan 1 Tahun",
    tanggal: overrides.tanggal ?? "2026-12-01",
    nopol: overrides.nopol ?? "B1234XYZ",
    customer: overrides.customer ?? "Andi",
    namaBerkas: overrides.namaBerkas ?? "STNK",
    uangMasuk: overrides.uangMasuk ?? 500_000,
    uangKeluar: overrides.uangKeluar ?? 350_000,
    profit: overrides.profit ?? 150_000,
    paymentMethodId: overrides.paymentMethodId ?? "pm-cash",
    paymentMethodIds: overrides.paymentMethodIds ?? ["pm-cash"],
    paymentMethodLabel: overrides.paymentMethodLabel ?? "Tunai",
    paymentBreakdown: overrides.paymentBreakdown ?? [
      {
        paymentMethodId: overrides.paymentMethodId ?? "pm-cash",
        paymentMethodLabel: overrides.paymentMethodLabel ?? "Tunai",
        paymentMethodStatus: "Aktif",
        metodePencairan: "-",
        namaBank: "Tunai",
        nomorRekening: "",
        namaPemilikRekening: "",
        nominal: overrides.uangMasuk ?? 500_000,
        count: 1,
      },
    ],
    metodePembayaran: overrides.metodePembayaran ?? "Tunai",
    bankUangKeluar: overrides.bankUangKeluar ?? "Kas Kantor",
    invoice: overrides.invoice ?? "INV-001",
    hasAuthoritativeProfit: true,
    holdStatus: "NONE",
    profitStatus: "VERIFIED",
  };
}

const SAMPLE_MASTER_SERVICES = [
  { id: "svc-perp-1th", kode_layanan: "PERP_1THN", nama_layanan: "Perpanjangan 1 Tahun", status_aktif: 1, urutan: 1 },
  { id: "svc-perp-5th", kode_layanan: "PERP_5THN", nama_layanan: "Perpanjangan 5 Tahun", status_aktif: 1, urutan: 2 },
  { id: "svc-mut-asal", kode_layanan: "MUT_ASAL", nama_layanan: "Mutasi Antar Samsat", status_aktif: 1, urutan: 3 },
  { id: "svc-mut-antar", kode_layanan: "MUT_ANTAR", nama_layanan: "Mutasi Luar Daerah", status_aktif: 1, urutan: 4 },
  { id: "svc-balik-nama", kode_layanan: "BALIK_NAMA", nama_layanan: "Balik Nama", status_aktif: 1, urutan: 5 },
  { id: "svc-tarik-berkas", kode_layanan: "TARIK_BERKAS", nama_layanan: "Tarik Berkas", status_aktif: 1, urutan: 6 },
  { id: "svc-duplikat-stnk", kode_layanan: "DUPLIKAT_STNK", nama_layanan: "Duplikat STNK", status_aktif: 1, urutan: 7 },
  { id: "svc-lainnya", kode_layanan: "LAINNYA", nama_layanan: "Lainnya", status_aktif: 1, urutan: 8 },
  { id: "svc-custom-1", kode_layanan: "KONSULTASI", nama_layanan: "Cek Fisik Bantuan", status_aktif: 1, urutan: 9 },
  { id: "svc-inactive", kode_layanan: "ARSIP", nama_layanan: "Layanan Nonaktif", status_aktif: 0, urutan: 10 },
];

test("FINANCE -> PROFIT DASHBOARD REDESIGN VERIFICATION SUITE", async (t) => {
  await t.test("1. Master Layanan catalog keeps ALL active services (including 0-transaction rows) & excludes inactive services unless transacted", () => {
    const catalog = buildActiveServiceCatalogEntries(SAMPLE_MASTER_SERVICES);
    assert.strictEqual(catalog.length, 9, "All 9 active services must be included; inactive excluded");
    assert.ok(catalog.some((c) => c.serviceTitle === "Cek Fisik Bantuan"));
    assert.ok(!catalog.some((c) => c.serviceTitle === "Layanan Nonaktif"));

    const rows = [
      makeRow({ id: "1", orderNo: "ORD-1", categoryKey: "perpanjangan-1-tahun", serviceTitle: "Perpanjangan 1 Tahun", uangMasuk: 1_000_000, uangKeluar: 700_000, profit: 300_000 }),
      makeRow({ id: "2", orderNo: "ORD-2", categoryKey: "balik-nama", serviceTitle: "Balik Nama", uangMasuk: 2_000_000, uangKeluar: 1_500_000, profit: 500_000 }),
    ];

    const filtered = applyProfitRowFilters(rows, { startDate: "2026-12-01", endDate: "2026-12-31", selectedCategory: "ALL", selectedMethod: "ALL" });
    const agg = aggregateProfitGroupsWithActiveServices({
      activeCatalog: catalog,
      filteredSalesRows: filtered,
      selectedCategory: "ALL",
      normalizeOutflowBank: () => "Kas Kantor",
    });

    assert.strictEqual(agg.groups.length, 9, "All 9 active services must remain visible even when 7 of them have 0 transactions");
    const zeroService = agg.groups.find((g) => g.categoryKey === "duplikat-stnk")!;
    assert.strictEqual(zeroService.jumlahBerkas, 0);
    assert.strictEqual(zeroService.totalUangMasuk, 0);
    assert.strictEqual(zeroService.totalUangKeluar, 0);
    assert.strictEqual(zeroService.totalProfit, 0);
    assert.strictEqual(zeroService.marginPercent, 0);

    // Grand totals must reconcile identically with KPI sums
    assert.strictEqual(agg.grandTotals.totalBerkas, 2);
    assert.strictEqual(agg.grandTotals.totalUangMasuk, 3_000_000);
    assert.strictEqual(agg.grandTotals.totalUangKeluar, 2_200_000);
    assert.strictEqual(agg.grandTotals.totalProfit, 800_000);
    assert.ok(Math.abs(agg.grandTotals.marginPercent - (800_000 / 3_000_000) * 100) < 1e-9);

    // Category filter restricts to chosen service even if 0 transactions under payment filter
    const filteredMethodMiss = applyProfitRowFilters(rows, { selectedCategory: "duplikat-stnk", selectedMethod: "pm-bca" });
    const catOnlyAgg = aggregateProfitGroupsWithActiveServices({
      activeCatalog: catalog,
      filteredSalesRows: filteredMethodMiss,
      selectedCategory: "duplikat-stnk",
      normalizeOutflowBank: () => "Kas Kantor",
    });
    assert.strictEqual(catOnlyAgg.groups.length, 1);
    assert.strictEqual(catOnlyAgg.groups[0].serviceTitle, "Duplikat STNK");
    assert.strictEqual(catOnlyAgg.groups[0].jumlahBerkas, 0);
  });

  await t.test("2. Sales volume trend chart measures file counts (berkas), sorts chronologically, respects filters, & renders baseline 0 when empty", () => {
    const catalog = buildActiveServiceCatalogEntries(SAMPLE_MASTER_SERVICES);
    const rows = [
      makeRow({ id: "1", orderNo: "ORD-1", categoryKey: "perpanjangan-1-tahun", serviceTitle: "Perpanjangan 1 Tahun", tanggal: "2026-11-05", paymentMethodId: "pm-cash", uangMasuk: 9_999_999 }),
      makeRow({ id: "2", orderNo: "ORD-2", categoryKey: "perpanjangan-1-tahun", serviceTitle: "Perpanjangan 1 Tahun", tanggal: "2026-11-05", paymentMethodId: "pm-cash", uangMasuk: 100_000 }),
      makeRow({ id: "3", orderNo: "ORD-3", categoryKey: "balik-nama", serviceTitle: "Balik Nama", tanggal: "2026-11-02", paymentMethodId: "pm-bca", uangMasuk: 5_000_000 }),
    ];

    const trendAll = buildSalesVolumeTrendSeries({ filteredRows: rows, catalogEntries: catalog, granularity: "daily" });
    assert.strictEqual(trendAll.series.length, 9, "All scoped active service series must remain rendered");
    assert.strictEqual(trendAll.points.length, 2, "Only actual transaction dates appear when transactions exist");
    assert.strictEqual(trendAll.points[0].periodKey, "2026-11-02");
    assert.strictEqual(trendAll.points[0]["balik-nama"], 1, "Must count 1 berkas, NOT Rupiah amount");
    assert.strictEqual(trendAll.points[0]["perpanjangan-1-tahun"], 0);
    assert.strictEqual(trendAll.points[1].periodKey, "2026-11-05");
    assert.strictEqual(trendAll.points[1]["perpanjangan-1-tahun"], 2, "Must count 2 berkas");
    assert.strictEqual(trendAll.totalBerkas, 3);
    assert.strictEqual(trendAll.hasTransactions, true);

    // Filter by selectedCategory scopes chart series to that category
    const cashFiltered = applyProfitRowFilters(rows, { selectedMethod: "pm-cash" });
    const trendPerp1 = buildSalesVolumeTrendSeries({
      filteredRows: cashFiltered,
      catalogEntries: catalog,
      selectedCategory: "perpanjangan-1-tahun",
    });
    assert.strictEqual(trendPerp1.series.length, 1);
    assert.strictEqual(trendPerp1.series[0].key, "perpanjangan-1-tahun");
    assert.strictEqual(trendPerp1.totalBerkas, 2);

    // Empty period yields ALL scoped series with 0 values across period baseline points (NO empty-box replacement)
    const emptyMonthTrend = buildSalesVolumeTrendSeries({
      filteredRows: [],
      catalogEntries: catalog,
      startDate: "2026-12-01",
      endDate: "2026-12-05",
      granularity: "daily",
    });
    assert.strictEqual(emptyMonthTrend.hasTransactions, false);
    assert.strictEqual(emptyMonthTrend.series.length, 9, "All 9 active service series must render on 0-transaction period");
    assert.strictEqual(emptyMonthTrend.points.length, 5, "Should generate 5 daily baseline points for Dec 1-5");
    for (const pt of emptyMonthTrend.points) {
      assert.strictEqual(pt.totalBerkas, 0);
      for (const s of emptyMonthTrend.series) {
        assert.strictEqual(pt[s.key], 0);
      }
    }
  });

  await t.test("3. Pengurusan Terbanyak & Tersedikit accurately handles distinct counts, ties, 0-transaction equal-volume baseline, & category filters", () => {
    const catalog = buildActiveServiceCatalogEntries(SAMPLE_MASTER_SERVICES);

    // Empty period: keeps 0 berkas & does NOT declare any single exclusive winner
    const emptyInsight = computeServiceVolumeInsights({ filteredRows: [], catalogEntries: catalog });
    assert.strictEqual(emptyInsight.hasTransactions, false);
    assert.strictEqual(emptyInsight.highest?.count, 0);
    assert.strictEqual(emptyInsight.highest?.isAllZeroTie, true);
    assert.strictEqual(emptyInsight.highest?.services.length, 9);
    assert.strictEqual(emptyInsight.highest?.summaryText, "Seluruh layanan — 0 berkas");
    assert.strictEqual(emptyInsight.lowest?.count, 0);
    assert.strictEqual(emptyInsight.lowest?.isAllZeroTie, true);
    assert.strictEqual(emptyInsight.lowest?.summaryText, "Seluruh layanan — 0 berkas");

    // Tied highest (Perpanjangan 1 Tahun: 2, Balik Nama: 2) & tied lowest (Tarik Berkas: 1, Duplikat STNK: 1)
    const tiedRows = [
      makeRow({ id: "1", orderNo: "O1", categoryKey: "perpanjangan-1-tahun", serviceTitle: "Perpanjangan 1 Tahun" }),
      makeRow({ id: "2", orderNo: "O2", categoryKey: "perpanjangan-1-tahun", serviceTitle: "Perpanjangan 1 Tahun" }),
      makeRow({ id: "3", orderNo: "O3", categoryKey: "balik-nama", serviceTitle: "Balik Nama" }),
      makeRow({ id: "4", orderNo: "O4", categoryKey: "balik-nama", serviceTitle: "Balik Nama" }),
      makeRow({ id: "5", orderNo: "O5", categoryKey: "tarik-berkas", serviceTitle: "Tarik Berkas" }),
      makeRow({ id: "6", orderNo: "O6", categoryKey: "duplikat-stnk", serviceTitle: "Duplikat STNK" }),
    ];

    const tiedInsights = computeServiceVolumeInsights({ filteredRows: tiedRows, catalogEntries: catalog });
    assert.strictEqual(tiedInsights.hasTransactions, true);
    assert.strictEqual(tiedInsights.highest?.count, 2);
    assert.strictEqual(tiedInsights.highest?.isAllZeroTie, false);
    assert.deepStrictEqual(
      tiedInsights.highest?.services.map((s) => s.serviceTitle),
      ["Perpanjangan 1 Tahun", "Balik Nama"]
    );
    assert.strictEqual(tiedInsights.lowest?.count, 1);
    assert.deepStrictEqual(
      tiedInsights.lowest?.services.map((s) => s.serviceTitle),
      ["Tarik Berkas", "Duplikat STNK"]
    );
    assert.ok(tiedInsights.highest?.summaryText.includes("2 berkas"));
    assert.ok(!tiedInsights.highest?.summaryText.includes("Rp"));
    assert.strictEqual(tiedInsights.zeroTransactionServicesCount, 5);
  });

  await t.test("4. Multi-metric chart series & dynamic insights support Total Pemasukan, Total Pengeluaran, Jumlah Berkas, & Total Profit without changing scope", () => {
    const catalog = buildActiveServiceCatalogEntries(SAMPLE_MASTER_SERVICES);
    const rows = [
      makeRow({
        id: "1",
        orderNo: "ORD-1",
        categoryKey: "perpanjangan-1-tahun",
        serviceTitle: "Perpanjangan 1 Tahun",
        tanggal: "2026-11-10",
        uangMasuk: 1_200_000,
        uangKeluar: 900_000,
        profit: 300_000,
      }),
      makeRow({
        id: "2",
        orderNo: "ORD-2",
        categoryKey: "balik-nama",
        serviceTitle: "Balik Nama",
        tanggal: "2026-11-10",
        uangMasuk: 800_000,
        uangKeluar: 950_000,
        profit: -150_000,
      }),
    ];

    assert.deepStrictEqual(
      PROFIT_CHART_METRIC_OPTIONS.map((o) => o.label),
      ["Total Pemasukan", "Total Pengeluaran", "Jumlah Berkas", "Total Profit"]
    );

    const trendIn = buildSalesTrendSeries({ filteredRows: rows, catalogEntries: catalog, metric: "total_pemasukan" });
    assert.strictEqual(trendIn.series.length, 9);
    assert.strictEqual(trendIn.points[0]["perpanjangan-1-tahun"], 1_200_000);
    assert.strictEqual(trendIn.points[0]["balik-nama"], 800_000);
    assert.strictEqual(trendIn.totalValue, 2_000_000);

    const trendOut = buildSalesTrendSeries({ filteredRows: rows, catalogEntries: catalog, metric: "total_pengeluaran" });
    assert.strictEqual(trendOut.points[0]["balik-nama"], 950_000);
    assert.strictEqual(trendOut.totalValue, 1_850_000);

    const trendProfit = buildSalesTrendSeries({ filteredRows: rows, catalogEntries: catalog, metric: "total_profit" });
    assert.strictEqual(trendProfit.points[0]["perpanjangan-1-tahun"], 300_000);
    assert.strictEqual(trendProfit.points[0]["balik-nama"], -150_000);
    assert.strictEqual(trendProfit.totalValue, 150_000);

    // Formatters
    assert.strictEqual(formatChartMetricValue(3, "jumlah_berkas"), "3 berkas");
    assert.strictEqual(formatChartMetricValue(1_200_000, "total_pemasukan"), "Rp 1.200.000");
    assert.strictEqual(formatChartMetricValue(-150_000, "total_profit"), "-Rp 150.000");
    assert.strictEqual(formatChartMetricAxisTick(0, "total_profit"), "Rp 0");
    assert.strictEqual(formatChartMetricAxisTick(2, "jumlah_berkas"), "2");

    // Insights per metric & exact one-line format
    const insBerkas = computeServiceMetricInsights({ filteredRows: rows, catalogEntries: catalog, metric: "jumlah_berkas" });
    assert.strictEqual(insBerkas.highestTitle, "Jumlah Berkas Terbanyak");
    assert.strictEqual(insBerkas.lowestTitle, "Jumlah Berkas Terendah");
    assert.strictEqual(
      insBerkas.highest?.lineText,
      "Jumlah Berkas Terbanyak: Perpanjangan 1 Tahun, Balik Nama - 1 Berkas"
    );

    // 1 active service with transaction & 7 other active services at 0 (matches 8-service catalog example)
    const eightCatalog = catalog.slice(0, 8);
    const singleTxInsight = computeServiceMetricInsights({
      filteredRows: [
        makeRow({
          id: "single-1",
          orderNo: "ORD-S1",
          categoryKey: "perpanjangan-1-tahun",
          serviceTitle: "Perpanjangan 1 Tahun",
        }),
      ],
      catalogEntries: eightCatalog,
      metric: "jumlah_berkas",
    });
    assert.strictEqual(
      singleTxInsight.highest?.lineText,
      "Jumlah Berkas Terbanyak: Perpanjangan 1 Tahun - 1 Berkas"
    );
    assert.strictEqual(
      singleTxInsight.lowest?.lineText,
      "Jumlah Berkas Terendah: Perpanjangan 1 Tahun - 1 Berkas"
    );
    assert.strictEqual(singleTxInsight.zeroTransactionServicesCount, 7);

    // Zero-value metric row must NOT enter lowest competition when positive service exists
    const mixedExpenseRows = [
      makeRow({ id: "mx-1", orderNo: "ORD-MX1", categoryKey: "perpanjangan-1-tahun", serviceTitle: "Perpanjangan 1 Tahun", uangKeluar: 500_000 }),
      makeRow({ id: "mx-2", orderNo: "ORD-MX2", categoryKey: "balik-nama", serviceTitle: "Balik Nama", uangKeluar: 0 }),
    ];
    const mixedExpInsights = computeServiceMetricInsights({
      filteredRows: mixedExpenseRows,
      catalogEntries: eightCatalog,
      metric: "total_pengeluaran",
    });
    assert.strictEqual(mixedExpInsights.highest?.lineText, "Pengeluaran Tertinggi: Perpanjangan 1 Tahun - Rp 500.000");
    assert.strictEqual(mixedExpInsights.lowest?.lineText, "Pengeluaran Terendah: Perpanjangan 1 Tahun - Rp 500.000");
    assert.strictEqual(mixedExpInsights.zeroTransactionServicesCount, 7);

    const insIn = computeServiceMetricInsights({ filteredRows: rows, catalogEntries: catalog, metric: "total_pemasukan" });
    assert.strictEqual(insIn.highestTitle, "Pemasukan Tertinggi");
    assert.strictEqual(insIn.lowestTitle, "Pemasukan Terendah");
    assert.strictEqual(insIn.highest?.lineText, "Pemasukan Tertinggi: Perpanjangan 1 Tahun - Rp 1.200.000");
    assert.strictEqual(insIn.lowest?.lineText, "Pemasukan Terendah: Balik Nama - Rp 800.000");

    const insOut = computeServiceMetricInsights({ filteredRows: rows, catalogEntries: catalog, metric: "total_pengeluaran" });
    assert.strictEqual(insOut.highestTitle, "Pengeluaran Tertinggi");
    assert.strictEqual(insOut.lowestTitle, "Pengeluaran Terendah");
    assert.strictEqual(insOut.highest?.lineText, "Pengeluaran Tertinggi: Balik Nama - Rp 950.000");
    assert.strictEqual(insOut.lowest?.lineText, "Pengeluaran Terendah: Perpanjangan 1 Tahun - Rp 900.000");

    const insProfit = computeServiceMetricInsights({ filteredRows: rows, catalogEntries: catalog, metric: "total_profit" });
    assert.strictEqual(insProfit.highestTitle, "Profit Tertinggi");
    assert.strictEqual(insProfit.lowestTitle, "Profit Terendah");
    assert.strictEqual(insProfit.highest?.lineText, "Profit Tertinggi: Perpanjangan 1 Tahun - Rp 300.000");
    assert.strictEqual(insProfit.lowest?.lineText, "Profit Terendah: Balik Nama - -Rp 150.000");

    // Equal all-zero condition even when transactions exist (e.g. 0 pengeluaran across all services)
    const zeroExpenseRows = [
      makeRow({ id: "3", orderNo: "ORD-3", categoryKey: "perpanjangan-1-tahun", uangKeluar: 0 }),
      makeRow({ id: "4", orderNo: "ORD-4", categoryKey: "balik-nama", uangKeluar: 0 }),
    ];
    const insZeroExp = computeServiceMetricInsights({
      filteredRows: zeroExpenseRows,
      catalogEntries: catalog,
      metric: "total_pengeluaran",
    });
    assert.strictEqual(insZeroExp.highest?.isAllZeroTie, true);
    assert.strictEqual(insZeroExp.highest?.summaryText, "Seluruh layanan — Rp 0");
    assert.strictEqual(insZeroExp.lowest?.summaryText, "Seluruh layanan — Rp 0");

    // Equal non-zero tie condition across transacted services
    const equalProfitRows = [
      makeRow({ id: "5", orderNo: "ORD-5", categoryKey: "perpanjangan-1-tahun", serviceTitle: "Perpanjangan 1 Tahun", profit: 250_000 }),
      makeRow({ id: "6", orderNo: "ORD-6", categoryKey: "balik-nama", serviceTitle: "Balik Nama", profit: 250_000 }),
    ];
    const insEqualProfit = computeServiceMetricInsights({
      filteredRows: equalProfitRows,
      catalogEntries: catalog,
      metric: "total_profit",
    });
    assert.strictEqual(insEqualProfit.highest?.isAllEqual, true);
    assert.strictEqual(insEqualProfit.highest?.services.length, 2);
    assert.strictEqual(insEqualProfit.highest?.summaryText, "Perpanjangan 1 Tahun, Balik Nama — Rp 250.000");
  });

  await t.test("5. SSR Smoke Check: ProfitReconciliationView places insights directly under chart, removes Export CSV, keeps Export PDF & clean Table", () => {
    const html = renderToStaticMarkup(
      React.createElement(MemoryRouter, null, React.createElement(ProfitReconciliationView))
    );
    assert.ok(!html.includes(">Profit</h1>"), "Top Profit page header removed per user request");
    assert.ok(!html.includes("transaksi terverifikasi"), "Verified transaction header badge removed per user request");
    assert.ok(!html.includes("Belum ada tren penjualan"), "Must NOT replace zero-data chart with empty state box");
    assert.ok(!html.includes(">Otomatis</button>"), "Duplicate granularity filter in chart panel must be removed");
    assert.ok(!html.includes(">Harian</button>"), "Duplicate granularity filter in chart panel must be removed");
    assert.ok(!html.includes(">Bulanan</button>"), "Duplicate granularity filter in chart panel must be removed");

    // 1. Service legend chips & separate Ringkasan Keuangan / 3 KPI cards must be removed
    assert.ok(!html.includes("Sembunyikan seri"), "Service legend chips must be removed");
    assert.ok(!html.includes("(0 berkas)</button>"), "Service legend chips must be removed");
    assert.ok(!html.includes("(Rp 0)</button>"), "Service legend chips must be removed");
    assert.ok(!html.includes("Ringkasan Keuangan"), "Separate Ringkasan Keuangan KPI section must be removed");
    assert.ok(!html.includes("Total Profit Bersih"), "Separate 3 KPI cards must be removed");

    // 2. Period options include all 7 items; standard date inputs hidden unless Periode Kustom active
    assert.ok(html.includes(">Hari Ini</button>"));
    assert.ok(html.includes(">Minggu Ini</button>"));
    assert.ok(html.includes(">Bulan Ini</button>"));
    assert.ok(html.includes(">Bulan Lalu</button>"));
    assert.ok(html.includes(">Tahun Ini</button>"));
    assert.ok(html.includes(">Semua Data</button>"));
    assert.ok(html.includes(">Periode Kustom</button>"));
    assert.ok(html.includes("Reset Filter"));
    assert.ok(!html.includes('type="date"'), "Standard date inputs must NOT render when preset mode active");
    assert.ok(!html.includes("Tanggal Mulai"), "Tanggal Mulai must NOT show when preset mode active");
    assert.ok(!html.includes("Tanggal Selesai"), "Tanggal Selesai must NOT show when preset mode active");

    // 3. Inter font stack & minimal decorative badges
    assert.ok(html.includes("Inter"), "Inter font stack must be applied when available");
    assert.ok(!html.includes("Layanan Aktif</"), "Decorative primary Layanan Aktif badge must be removed");

    // 4. DOM Order: Filter -> Chart -> Insights -> Table (insights placed directly beneath chart, NOT inside table)
    const chartIdx = html.indexOf("Tren Penjualan per Jenis Pengurusan");
    const insightIdx = html.indexOf('aria-label="Insight Jenis Pengurusan"');
    const tableIdx = html.indexOf("Tabel Rekapitulasi Profit per Jenis Pengurusan");
    assert.ok(chartIdx >= 0 && insightIdx > chartIdx && tableIdx > insightIdx, "Insights must sit directly under Chart and before Table");

    assert.ok(html.includes('aria-label="Pilih metrik grafik"'), "Chart metric segmented control must render");
    assert.ok(html.includes(">Total Pemasukan</button>"));
    assert.ok(html.includes(">Total Pengeluaran</button>"));
    assert.ok(html.includes(">Jumlah Berkas</button>"));
    assert.ok(html.includes(">Total Profit</button>"));
    assert.ok(html.includes("Jumlah Berkas Terbanyak: Seluruh layanan - 0 Berkas"));
    assert.ok(html.includes("Jumlah Berkas Terendah: Seluruh layanan - 0 Berkas"));
    assert.ok(html.includes("Belum ada transaksi pada periode terpilih"));

    // 5. Table columns, Export CSV removed, Export PDF retained
    assert.ok(html.includes("Jumlah Uang Keluar"), "Column must be renamed to Jumlah Uang Keluar");
    assert.ok(!html.includes("Jumlah Uang Keluar (Samsat/Ops)"), "Old column label must be replaced");
    assert.ok(!html.includes("Export CSV"), "Export CSV button must be removed from Profit page");
    assert.ok(html.includes("Export PDF"), "Export PDF button must remain available");
    assert.ok(html.includes("Perpanjangan 1 Tahun"));
    assert.ok(html.includes("Duplikat STNK"));
    assert.ok(html.includes("0 Berkas"), "Zero-transaction services must appear in table");

    // Verify SalesTrendChartPanel SSR with 1 transacting service + 7 zero services shows description below BOTH insights
    const catalog = buildActiveServiceCatalogEntries(SAMPLE_MASTER_SERVICES.slice(0, 8));
    const singleRow = [
      makeRow({
        id: "sr-1",
        orderNo: "ORD-SR1",
        categoryKey: "perpanjangan-1-tahun",
        serviceTitle: "Perpanjangan 1 Tahun",
      }),
    ];
    const berkasTrend = buildSalesTrendSeries({ filteredRows: singleRow, catalogEntries: catalog, metric: "jumlah_berkas" });
    const berkasInsights = computeServiceMetricInsights({ filteredRows: singleRow, catalogEntries: catalog, metric: "jumlah_berkas" });
    const singleChartHtml = renderToStaticMarkup(
      React.createElement(SalesTrendChartPanel, {
        trend: berkasTrend,
        insights: berkasInsights,
        metric: "jumlah_berkas",
        onMetricChange: () => {},
        isLoading: false,
        error: null,
        onRetry: () => {},
        periodLabel: "Semua Data",
      })
    );
    assert.ok(singleChartHtml.includes("Jumlah Berkas Terbanyak: Perpanjangan 1 Tahun - 1 Berkas"));
    assert.ok(singleChartHtml.includes("Jumlah Berkas Terendah: Perpanjangan 1 Tahun - 1 Berkas"));
    const captionMatches = singleChartHtml.match(/Dari layanan bertransaksi \(7 layanan aktif lainnya 0 berkas\)\./g) || [];
    assert.strictEqual(captionMatches.length, 2, "Caption must render beneath BOTH highest and lowest insight panels");

    // Verify SalesTrendChartPanel SSR when switched to total_profit (all series retained, no chips)
    const profitTrend = buildSalesTrendSeries({ filteredRows: [], catalogEntries: catalog, metric: "total_profit" });
    assert.strictEqual(profitTrend.series.length, 8, "All 8 service series must remain in chart dataset");
    const profitInsights = computeServiceMetricInsights({ filteredRows: [], catalogEntries: catalog, metric: "total_profit" });
    const profitChartHtml = renderToStaticMarkup(
      React.createElement(SalesTrendChartPanel, {
        trend: profitTrend,
        insights: profitInsights,
        metric: "total_profit",
        onMetricChange: () => {},
        isLoading: false,
        error: null,
        onRetry: () => {},
        periodLabel: "Semua Data",
      })
    );
    assert.ok(profitChartHtml.includes("Baseline Rp 0"), "Must render baseline Rp 0 indicator for empty total_profit chart");
    assert.ok(profitChartHtml.includes("Profit Tertinggi: Seluruh layanan - Rp 0"));
    assert.ok(profitChartHtml.includes("Profit Terendah: Seluruh layanan - Rp 0"));
    assert.ok(profitChartHtml.includes("Belum ada transaksi pada periode terpilih"));
    assert.ok(!profitChartHtml.includes("Sembunyikan seri"), "Chart panel must not render chip legends");

    // Verify preset date switching & custom range validation/formatting
    const monthRange = resolveProfitPeriodSelection("month");
    assert.ok(monthRange.startDate.length === 10 && monthRange.endDate.length === 10);
    const customRange = resolveProfitPeriodSelection("custom");
    assert.deepStrictEqual(customRange, { startDate: "", endDate: "" });
    const todayRange = resolveProfitPeriodSelection("today");
    assert.strictEqual(todayRange.startDate, todayRange.endDate);
    const allRange = resolveProfitPeriodSelection("all");
    assert.deepStrictEqual(allRange, { startDate: "", endDate: "" });

    assert.strictEqual(
      formatCustomPeriodRangeLabel("2026-01-01", "2026-12-31"),
      "1 Jan 2026 – 31 Des 2026"
    );
    assert.strictEqual(formatCustomPeriodRangeLabel("2026-12-01", "2026-12-01"), "1 Des 2026");
    assert.strictEqual(validateCustomDateRange("2026-12-10", "2026-12-01").valid, false);
    assert.strictEqual(
      validateCustomDateRange("2026-12-10", "2026-12-01").error,
      "Tanggal mulai tidak boleh melebihi tanggal selesai."
    );
    assert.strictEqual(validateCustomDateRange("", "").valid, false);
    assert.strictEqual(validateCustomDateRange("2026-01-01", "2026-12-31").valid, true);

    // Month mode calculation & popup custom range validation
    const feb2026 = resolveMonthDateRange(2026, 2);
    assert.strictEqual(feb2026.startDate, "2026-02-01");
    assert.strictEqual(feb2026.endDate, "2026-02-28");
    assert.strictEqual(feb2026.monthLabel, "Februari 2026");
    assert.strictEqual(feb2026.longRangeText, "1 Februari 2026 – 28 Februari 2026");

    const feb2024 = resolveMonthDateRange(2024, 2);
    assert.strictEqual(feb2024.startDate, "2024-02-01");
    assert.strictEqual(feb2024.endDate, "2024-02-29");

    assert.strictEqual(validatePopupCustomDateRange("2026-02-10", "2026-02-01").valid, false);
    assert.strictEqual(
      validatePopupCustomDateRange("2026-02-10", "2026-02-01").error,
      "Tanggal selesai tidak boleh lebih awal dari tanggal mulai."
    );
    assert.strictEqual(validatePopupCustomDateRange("2026-02-01", "").valid, false);
    assert.strictEqual(validatePopupCustomDateRange("2026-02-01", "2026-02-28").valid, true);
  });
});
