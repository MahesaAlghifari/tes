import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { MemoryRouter } from "react-router";

import { LabaRugiStatementView } from "../src/app/components/finance/LabaRugiStatementView";
import { LabaRugiWaterfallPanel } from "../src/app/components/finance/LabaRugiWaterfallPanel";
import { buildLabaRugiWaterfallSteps } from "../src/domain/finance/profitAnalyticsHelpers";
import { getPeriodBoundsWib } from "../src/domain/finance/datePeriod";

test("FINANCE -> LAPORAN LABA RUGI REDESIGN & PARITY VERIFICATION SUITE", async (t) => {
  const labaRugiSrc = fs.readFileSync(
    path.resolve("src/app/components/finance/LabaRugiStatementView.tsx"),
    "utf8"
  );
  const profitSrc = fs.readFileSync(
    path.resolve("src/app/components/finance/ProfitReconciliationView.tsx"),
    "utf8"
  );

  await t.test("1. Clean Minimalist visual alignment with Finance -> Profit reference", () => {
    // Shared Inter font stack fallback & slate neutral palette
    assert.ok(labaRugiSrc.includes('"Inter", var(--font-family-sans)'));
    assert.ok(profitSrc.includes('"Inter", var(--font-family-sans)'));

    // Removed decorative primary pill, heavy hero borders, & verbose boilerplate text
    assert.ok(!labaRugiSrc.includes("Ringkasan Finansial"), "Decorative Ringkasan Finansial pill badge must be removed");
    assert.ok(!labaRugiSrc.includes("border-2 border-primary/30 bg-primary/5"), "Heavy hero box border/tint must be removed");
    assert.ok(!labaRugiSrc.includes("(Semua komponen pending dinonaktifkan"), "Redundant italic empty-toggle boilerplate must be removed");
    assert.ok(!labaRugiSrc.includes("OFF / Diabaikan"), "Loud OFF badges replaced with subtle text");
    assert.ok(!labaRugiSrc.includes("Aturan Pengakuan Akuntansi:"), "Verbose bold bottom alert banner replaced with concise note");

    // Table standard hooks retained with clean Profit-matched typography & white rows
    assert.ok(labaRugiSrc.includes("finance-table"));
    assert.ok(labaRugiSrc.includes("finance-table__header"));
    assert.ok(labaRugiSrc.includes("finance-table__body"));
    assert.ok(labaRugiSrc.includes("finance-table__footer"));
    assert.ok(labaRugiSrc.includes("FinanceStatusBadge"), "Surplus/Defisit status badge contract preserved");
  });

  await t.test("2. SSR Smoke Check: Filter -> Waterfall -> Tabel (Export PDF) -> Komponen -> Laba Rugi Bersih (tanpa Basis)", () => {
    const html = renderToStaticMarkup(
      React.createElement(MemoryRouter, null, React.createElement(LabaRugiStatementView))
    );

    // 1. Redundant page title/subtitle, Basis text & Export CSV removed from page view
    assert.ok(!html.includes("<h1"), "Page h1 title must be removed");
    assert.ok(!html.includes("Laporan Laba Rugi"), "Redundant page heading text must be removed");
    assert.ok(!html.includes("Konsolidasi Data Penjualan"), "Redundant subtitle must be removed");
    assert.ok(!html.includes("Export CSV"), "Export CSV button must be removed from Laba Rugi view");
    assert.ok(!html.includes("Basis:"), "Basis text must be removed from page view");
    assert.ok(!html.includes("Transaksi Aktual Terealisasi"), "Basis: Transaksi Aktual Terealisasi must not render on page");
    assert.ok(html.includes("Export PDF"), "Export PDF button must remain present");
    assert.ok(!html.includes("Ringkasan Finansial"));

    // 2. Period filter matches Profit: 7 options & hides date inputs when preset active (default Bulan Ini)
    assert.ok(html.includes(">Hari Ini</button>"));
    assert.ok(html.includes(">Minggu Ini</button>"));
    assert.ok(html.includes(">Bulan Ini</button>"));
    assert.ok(html.includes(">Bulan Lalu</button>"));
    assert.ok(html.includes(">Tahun Ini</button>"));
    assert.ok(html.includes(">Semua Data</button>"));
    assert.ok(html.includes(">Periode Kustom</button>"));
    assert.ok(html.includes("Reset Filter"));
    assert.ok(!html.includes('type="date"'), "Date inputs must remain hidden unless Periode Kustom is active");

    // 3. Waterfall section & Laba Rugi Bersih result section
    assert.ok(html.includes("Jembatan Laba Rugi"), "Waterfall diagram panel must be mounted");
    assert.ok(html.includes("Baseline Rp 0"), "Empty period must render Rp 0 baseline");
    assert.ok(html.includes("Laba Rugi Bersih"));
    assert.ok(html.includes("Surplus Usaha"));
    assert.ok(html.includes("Rp 0"));

    // 4. Financial summary table rows, required columns, horizontal scroll & no click instruction
    assert.ok(html.includes("Tabel Rekapitulasi Finansial"));
    assert.ok(!html.includes("Klik angka nominal untuk meninjau rincian transaksi."), "Click nominal instruction text must be removed");
    assert.ok(html.includes("app-table-scroll"), "Table wrapper must enable scoped horizontal scrolling");
    assert.ok(html.includes("overflow-x-auto"), "Table wrapper must enable overflow-x-auto");
    assert.ok(html.includes("min-w-[895px]"), "Table must define min-width for responsive horizontal scroll");
    assert.ok(html.includes("Sumber Transaksi"));
    assert.ok(html.includes("Uang Masuk"));
    assert.ok(html.includes("Uang Keluar"));
    assert.ok(html.includes("Profit Terpending"));
    assert.ok(html.includes("Cashback Terpending"));
    assert.ok(html.includes("Tagihan Customer"));
    assert.ok(html.includes("Data Penjualan"));
    assert.ok(html.includes("Kas Kantor"));
    assert.ok(html.includes("Kas Messenger"));
    assert.ok(html.includes("TOTAL"));

    // Empty pending/billing cells on Kas Kantor & Kas Messenger render Rp 0 instead of —
    const tbodySegment = html.slice(html.indexOf("<tbody"), html.indexOf("</tbody"));
    assert.ok(!tbodySegment.includes(">—<"), "Financial table rows must render Rp 0 instead of dash —");

    // 5. Exact DOM order: Filter -> Waterfall -> Tabel (Export PDF -> tbody) -> Komponen yang Diperhitungkan -> Laba Rugi Bersih
    const filterIdx = html.indexOf("Periode:");
    const waterfallIdx = html.indexOf("Jembatan Laba Rugi");
    const tableIdx = html.indexOf("Tabel Rekapitulasi Finansial");
    const exportPdfIdx = html.indexOf("Export PDF");
    const tbodyIdx = html.indexOf("<tbody");
    const componentsIdx = html.indexOf("Komponen yang Diperhitungkan");
    const labaBersihIdx = html.lastIndexOf("Surplus Usaha");
    assert.ok(
      filterIdx !== -1 &&
        waterfallIdx !== -1 &&
        tableIdx !== -1 &&
        exportPdfIdx !== -1 &&
        tbodyIdx !== -1 &&
        componentsIdx !== -1 &&
        labaBersihIdx !== -1
    );
    assert.ok(
      filterIdx < waterfallIdx &&
        waterfallIdx < tableIdx &&
        tableIdx < exportPdfIdx &&
        exportPdfIdx < tbodyIdx &&
        tbodyIdx < componentsIdx &&
        componentsIdx < labaBersihIdx,
      "Expected DOM order: Filter -> Waterfall -> Tabel (Export PDF -> tbody) -> Komponen -> Laba Rugi Bersih"
    );

    // 6. Adjustment toggles preserved while verbose explanation texts removed
    assert.ok(html.includes("Komponen yang Diperhitungkan"));
    assert.ok(!html.includes("Estimasi margin berkas yang masih menunggu verifikasi tarif Samsat."));
    assert.ok(!html.includes("Komitmen rabat/cashback dan kelebihan bayar yang belum dicairkan."));
    assert.ok(!html.includes("Piutang margin jasa biro; biaya titipan Samsat tidak diakui sebagai laba."));
    assert.ok(!html.includes("Aturan pengakuan: transfer internal antarkas dieliminasi penuh dan penerimaan kas tidak diakui ganda."));
  });

  await t.test("3. Underlying canonical WIB date period & accounting formula calls remain completely untouched", () => {
    const financeExportSrc = fs.readFileSync(
      path.resolve("src/app/utils/financeExport.ts"),
      "utf8"
    );
    const waterfallSrc = fs.readFileSync(
      path.resolve("src/app/components/finance/LabaRugiWaterfallPanel.tsx"),
      "utf8"
    );

    // Domain calculation hooks & global CSV util preserved; page CSV integration removed
    assert.ok(labaRugiSrc.includes("getCanonicalLabaRugi("));
    assert.ok(labaRugiSrc.includes("finalLabaBersih"));
    assert.ok(labaRugiSrc.includes("<LabaRugiWaterfallPanel"), "Waterfall panel must be mounted in LabaRugiStatementView");
    assert.ok(waterfallSrc.includes("recharts"), "Waterfall panel must use installed Recharts library");
    assert.ok(waterfallSrc.includes("ReferenceLine"), "Waterfall panel must draw Rp 0 reference line");
    assert.ok(!labaRugiSrc.includes("exportLabaRugiToCSV"), "Page-level Export CSV integration must be removed");
    assert.ok(financeExportSrc.includes("export function exportLabaRugiToCSV"), "Global exportLabaRugiToCSV utility must stay intact");
    assert.ok(labaRugiSrc.includes("exportLabaRugiToPDF(params, action)"));
    assert.ok(labaRugiSrc.includes("isInternalTransferTransaction("));
    assert.ok(labaRugiSrc.includes("isQuarantinedInvoice("));

    // Custom date bounds fail closed when start > end
    const validRange = getPeriodBoundsWib("custom", new Date(), "2026-12-01", "2026-12-15");
    assert.strictEqual(validRange.isValid, true);
    const invertedRange = getPeriodBoundsWib("custom", new Date(), "2026-12-20", "2026-12-05");
    assert.strictEqual(invertedRange.isValid, false);

    // Shared CustomPeriodPopupButton wired without permanent date inputs
    const popupSrc = fs.readFileSync(
      path.resolve("src/app/components/finance/CustomPeriodPopupButton.tsx"),
      "utf8"
    );
    assert.ok(labaRugiSrc.includes("<CustomPeriodPopupButton"), "Laba Rugi must reuse CustomPeriodPopupButton");
    assert.ok(!labaRugiSrc.includes('type="date"'), "Laba Rugi must not render permanent date inputs on main view");
    assert.ok(popupSrc.includes("Rentang Tanggal") && popupSrc.includes("Pilih Bulan"));
    assert.ok(popupSrc.includes("Terapkan") && popupSrc.includes("Batal"));
    assert.ok(!financeExportSrc.includes(': "—"'), "PDF export must render Rp 0 instead of dash —");
  });

  await t.test("4. Waterfall reconciliation: 4 kategori (Data Penjualan, Kas Kantor, Kas Messenger, Laba Rugi Bersih) across positive, negative, zero, empty & toggle scenarios", () => {
    // Scenario A: Positive Laba (all accrual toggles OFF -> 4 bars total)
    // Data Penjualan = 1,200,000; Kas Kantor = -(300,000 + 100,000) = -400,000; Kas Messenger = -150,000 -> Laba Rugi Bersih = 650,000
    const positive = buildLabaRugiWaterfallSteps({
      totalPemasukan: 2_000_000,
      totalPendapatanJasa: 1_200_000,
      pengeluaranKantor: 300_000,
      pengeluaranMessenger: 150_000,
      realizedCashback: 100_000,
      baseLabaBersih: 650_000,
      includeProfitPending: false,
      pendingProfitNominal: 250_000,
      includeCashbackPending: false,
      pendingCashbackNominal: 50_000,
      includeTagihanCustomer: false,
      uncollectedServiceProfit: 120_000,
      finalLabaBersih: 650_000,
    });
    assert.strictEqual(positive.reconcilesToFinal, true);
    assert.strictEqual(positive.reconciledRunningTotal, 650_000);
    assert.strictEqual(positive.outcome, "profit");
    assert.strictEqual(positive.hasTransactions, true);
    assert.deepStrictEqual(
      positive.steps.map((s) => s.label),
      ["Data Penjualan", "Kas Kantor", "Kas Messenger", "Laba Rugi Bersih"]
    );
    assert.deepStrictEqual(positive.steps[0].range, [0, 1_200_000]);
    assert.deepStrictEqual(positive.steps[1].range, [800_000, 1_200_000]);
    assert.deepStrictEqual(positive.steps[2].range, [650_000, 800_000]);
    assert.deepStrictEqual(positive.steps[3].range, [0, 650_000]);

    // Scenario B: Negative Rugi crossing 0 + SSR Loss presentation
    // Data Penjualan = 700,000; Kas Kantor = -(600,000 + 50,000) = -650,000; Kas Messenger = -250,000 (50,000 -> -200,000)
    const negative = buildLabaRugiWaterfallSteps({
      totalPemasukan: 1_000_000,
      totalPendapatanJasa: 700_000,
      pengeluaranKantor: 600_000,
      pengeluaranMessenger: 250_000,
      realizedCashback: 50_000,
      baseLabaBersih: -200_000,
      includeProfitPending: false,
      pendingProfitNominal: 0,
      includeCashbackPending: false,
      pendingCashbackNominal: 0,
      includeTagihanCustomer: false,
      uncollectedServiceProfit: 0,
      finalLabaBersih: -200_000,
    });
    assert.strictEqual(negative.reconcilesToFinal, true);
    assert.strictEqual(negative.reconciledRunningTotal, -200_000);
    assert.strictEqual(negative.outcome, "loss");
    assert.deepStrictEqual(negative.steps[2].range, [-200_000, 50_000]);
    assert.deepStrictEqual(negative.steps[3].range, [-200_000, 0]);
    const lossHtml = renderToStaticMarkup(
      React.createElement(LabaRugiWaterfallPanel, {
        waterfall: negative,
        periodLabel: "Bulan Ini",
      })
    );
    assert.ok(lossHtml.includes("Rugi"));
    assert.ok(lossHtml.includes("Rugi Bersih:"));
    assert.ok(lossHtml.includes("-Rp 200.000"));
    assert.ok(lossHtml.includes("Data Penjualan"));
    assert.ok(lossHtml.includes("Kas Kantor"));
    assert.ok(lossHtml.includes("Kas Messenger"));
    assert.ok(lossHtml.includes("Laba Rugi Bersih"));

    // Scenario C: Net Zero with transactions
    const zeroNet = buildLabaRugiWaterfallSteps({
      totalPemasukan: 500_000,
      totalPendapatanJasa: 300_000,
      pengeluaranKantor: 200_000,
      pengeluaranMessenger: 100_000,
      realizedCashback: 0,
      baseLabaBersih: 0,
      includeProfitPending: false,
      pendingProfitNominal: 0,
      includeCashbackPending: false,
      pendingCashbackNominal: 0,
      includeTagihanCustomer: false,
      uncollectedServiceProfit: 0,
      finalLabaBersih: 0,
    });
    assert.strictEqual(zeroNet.reconcilesToFinal, true);
    assert.strictEqual(zeroNet.outcome, "zero");
    assert.strictEqual(zeroNet.hasTransactions, true);
    assert.deepStrictEqual(zeroNet.steps[3].range, [0, 0]);

    // Scenario D: No transactions (baseline zero, no dummy values)
    const emptyTx = buildLabaRugiWaterfallSteps({
      totalPemasukan: 0,
      totalPendapatanJasa: 0,
      pengeluaranKantor: 0,
      pengeluaranMessenger: 0,
      realizedCashback: 0,
      baseLabaBersih: 0,
      includeProfitPending: false,
      pendingProfitNominal: 0,
      includeCashbackPending: false,
      pendingCashbackNominal: 0,
      includeTagihanCustomer: false,
      uncollectedServiceProfit: 0,
      finalLabaBersih: 0,
    });
    assert.strictEqual(emptyTx.hasTransactions, false);
    assert.strictEqual(emptyTx.reconcilesToFinal, true);
    assert.strictEqual(emptyTx.outcome, "zero");
    const emptyHtml = renderToStaticMarkup(
      React.createElement(LabaRugiWaterfallPanel, {
        waterfall: emptyTx,
        periodLabel: "Hari Ini",
      })
    );
    assert.ok(emptyHtml.includes("Baseline Rp 0"));

    // Scenario E: All 3 accrual toggles active -> reflected inside Data Penjualan & reconciles to finalLabaBersih (970,000)
    const withToggles = buildLabaRugiWaterfallSteps({
      totalPemasukan: 2_000_000,
      totalPendapatanJasa: 1_200_000,
      pengeluaranKantor: 300_000,
      pengeluaranMessenger: 150_000,
      realizedCashback: 100_000,
      baseLabaBersih: 650_000,
      includeProfitPending: true,
      pendingProfitNominal: 250_000,
      includeCashbackPending: true,
      pendingCashbackNominal: 50_000,
      includeTagihanCustomer: true,
      uncollectedServiceProfit: 120_000,
      finalLabaBersih: 970_000,
    });
    assert.strictEqual(withToggles.reconcilesToFinal, true);
    assert.strictEqual(withToggles.reconciledRunningTotal, 970_000);
    assert.strictEqual(withToggles.steps.length, 4);
    assert.deepStrictEqual(
      withToggles.steps.map((s) => s.label),
      ["Data Penjualan", "Kas Kantor", "Kas Messenger", "Laba Rugi Bersih"]
    );
    assert.strictEqual(withToggles.steps[0].delta, 1_520_000);
    assert.strictEqual(withToggles.steps[3].delta, 970_000);
  });
});
