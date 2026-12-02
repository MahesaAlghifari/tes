import { describe, it } from 'node:test';
import assert from 'node:assert';
import fs from 'fs';
import path from 'path';

describe('MASTER LAYANAN + FINANCE PROFIT & LABA RUGI — UI/UX AND FUNCTIONAL IMPROVEMENT', () => {
  const masterLayananPath = path.resolve('src/app/components/MasterLayanan.tsx');
  const financeContentPath = path.resolve('src/app/components/FinanceContent.tsx');
  const profitViewPath = path.resolve('src/app/components/finance/ProfitReconciliationView.tsx');
  const labaRugiViewPath = path.resolve('src/app/components/finance/LabaRugiStatementView.tsx');

  const masterLayananCode = fs.readFileSync(masterLayananPath, 'utf8');
  const financeContentCode = fs.readFileSync(financeContentPath, 'utf8');
  const profitViewCode = fs.readFileSync(profitViewPath, 'utf8');
  const labaRugiViewCode = fs.readFileSync(labaRugiViewPath, 'utf8');

  // ==========================================
  // PHASE 1 — MASTER DATA > LAYANAN
  // ==========================================
  it('Phase 1: Master Layanan typography hierarchy and long text wrapping', () => {
    // 1. Service name: semibold
    assert.ok(
      masterLayananCode.includes('text-base font-semibold text-foreground'),
      'Service name must be font-semibold and primary card focal point'
    );

    // 2. Service description: regular, smaller, secondary color
    assert.ok(
      masterLayananCode.includes('text-xs font-normal text-muted-foreground mt-1 line-clamp-2 leading-relaxed'),
      'Service description must be regular text-xs secondary'
    );

    // 3. Document section heading: medium text-xs
    assert.ok(
      masterLayananCode.includes('font-medium text-xs text-foreground flex items-center gap-1.5'),
      'Document section heading must be font-medium'
    );

    // 4. Document chips: medium, break-words (no truncate cutting text off)
    assert.ok(
      masterLayananCode.includes('break-words') && !masterLayananCode.includes('truncate max-w-[200px]'),
      'Document chips must wrap long text with break-words instead of truncating at 200px'
    );

    // 5. Service ID: regular
    assert.ok(
      masterLayananCode.includes('text-[11px] font-normal text-muted-foreground'),
      'Service ID label must be regular visual secondary'
    );

    // 6. Status Aktif/Nonaktif: medium
    assert.ok(
      masterLayananCode.includes('font-medium px-2 py-0.5'),
      'Status badge must use font-medium'
    );

    // 7. Edit button: medium
    assert.ok(
      masterLayananCode.includes('h-8 text-xs font-medium gap-1.5'),
      'Edit button must use font-medium'
    );
  });

  // ==========================================
  // PHASE 2 — FINANCE > PROFIT
  // ==========================================
  it('Phase 2: Finance Profit layout, trend panel, and standardized reconciliation table', () => {
    // 1. FinanceContent delegates tab === "profit" to ProfitReconciliationView
    assert.ok(
      financeContentCode.includes('if (tab === "profit")') &&
        financeContentCode.includes('<ProfitReconciliationView />'),
      'FinanceContent must delegate profit tab to ProfitReconciliationView'
    );

    // 2. ProfitReconciliationView renders sales trend chart and table card
    assert.ok(
      profitViewCode.includes('<SalesTrendChartPanel'),
      'Profit view must include SalesTrendChartPanel'
    );
    assert.ok(
      profitViewCode.includes('Tabel Rekapitulasi Profit per Jenis Pengurusan'),
      'Profit view must render Tabel Rekapitulasi Profit per Jenis Pengurusan'
    );
    assert.ok(
      profitViewCode.includes('app-table-scroll overflow-x-auto overflow-y-auto max-h-[540px]'),
      'Profit table container must use standardized scrollable container'
    );

    // 3. Standardized .finance-table structure and footer grandTotals
    assert.ok(
      profitViewCode.includes('finance-table__header') &&
        profitViewCode.includes('finance-table__body') &&
        profitViewCode.includes('finance-table__footer'),
      'Profit table must use standardized .finance-table header/body/footer classes'
    );
    assert.ok(
      profitViewCode.includes('Jumlah Berkas') &&
        profitViewCode.includes('Jumlah Uang Masuk') &&
        profitViewCode.includes('Jumlah Uang Keluar') &&
        profitViewCode.includes('Total Profit') &&
        profitViewCode.includes('Margin %'),
      'Profit table must contain all required summary columns'
    );
    assert.ok(
      profitViewCode.includes('TOTAL KESELURUHAN (SESUAI FILTER)') &&
        profitViewCode.includes('grandTotals.totalUangMasuk') &&
        profitViewCode.includes('grandTotals.totalUangKeluar') &&
        profitViewCode.includes('grandTotals.totalProfit'),
      'Profit table footer must render grandTotals summary row'
    );

    // 4. Assert manual decorative ArrowUpRight icon cards are not in Profit view
    assert.ok(
      !profitViewCode.includes('<ArrowUpRight className="w-5 h-5" />'),
      'Decorative ArrowUpRight icon must not be in Profit view'
    );
  });

  // ==========================================
  // PHASE 3 — FINANCE > LABA RUGI
  // ==========================================
  it('Phase 3: Finance Laba Rugi waterfall, financial matrix, accrual toggles, and Net P&L summary', () => {
    // 1. FinanceContent delegates tab === "laba-rugi" to LabaRugiStatementView
    assert.ok(
      financeContentCode.includes('if (tab === "laba-rugi")') &&
        financeContentCode.includes('<LabaRugiStatementView />'),
      'FinanceContent must delegate laba-rugi tab to LabaRugiStatementView'
    );

    // 2. Waterfall panel & Rekapitulasi Finansial table with 3 sources and 6 columns
    assert.ok(
      labaRugiViewCode.includes('<LabaRugiWaterfallPanel'),
      'Laba Rugi view must render LabaRugiWaterfallPanel'
    );
    assert.ok(
      labaRugiViewCode.includes('Tabel Rekapitulasi Finansial'),
      'Must contain Tabel Rekapitulasi Finansial'
    );
    assert.ok(
      labaRugiViewCode.includes('Data Penjualan') &&
        labaRugiViewCode.includes('Kas Kantor') &&
        labaRugiViewCode.includes('Kas Messenger'),
      'Must contain all 3 transaction sources (Data Penjualan, Kas Kantor, Kas Messenger)'
    );
    assert.ok(
      labaRugiViewCode.includes('Uang Masuk') &&
        labaRugiViewCode.includes('Uang Keluar') &&
        labaRugiViewCode.includes('Profit Terpending') &&
        labaRugiViewCode.includes('Cashback Terpending') &&
        labaRugiViewCode.includes('Tagihan Customer'),
      'Must contain all financial matrix columns'
    );
    assert.ok(
      labaRugiViewCode.includes('finance-table__header') &&
        labaRugiViewCode.includes('finance-table__body') &&
        labaRugiViewCode.includes('finance-table__footer'),
      'Laba Rugi table must use standardized .finance-table classes'
    );

    // 3. Accrual component toggles (Komponen yang Diperhitungkan)
    assert.ok(
      labaRugiViewCode.includes('Komponen yang Diperhitungkan'),
      'Must contain Komponen yang Diperhitungkan section'
    );
    assert.ok(
      labaRugiViewCode.includes('includeProfitPending') &&
        labaRugiViewCode.includes('includeCashbackPending') &&
        labaRugiViewCode.includes('includeTagihanCustomer'),
      'Must wire toggles for Profit Terpending, Cashback Terpending, and Tagihan Customer'
    );

    // 4. Net P&L Summary & Drill-Down modal
    assert.ok(
      labaRugiViewCode.includes('Laba Rugi Bersih') &&
        labaRugiViewCode.includes('Surplus Usaha') &&
        labaRugiViewCode.includes('Defisit Operasional') &&
        labaRugiViewCode.includes('finalLabaBersih'),
      'Must contain bottom Laba Rugi Bersih summary card with surplus/deficit badge'
    );
  });

  // ==========================================
  // PHASE 4 — FUNCTIONAL AUDIT
  // ==========================================
  it('Phase 4: Functional controls across Master Layanan, Profit, and Laba Rugi are intact', () => {
    // Master Layanan controls
    assert.ok(masterLayananCode.includes('refreshServices()'), 'Segarkan must be wired');
    assert.ok(masterLayananCode.includes('handleOpenEdit(svc)'), 'Edit Layanan opener must be wired');
    assert.ok(masterLayananCode.includes('handleSave'), 'Save handler must be wired');
    assert.ok(masterLayananCode.includes('handleAddRequirement'), 'Add requirement handler must be wired');
    assert.ok(masterLayananCode.includes('handleRemoveRequirement'), 'Remove requirement handler must be wired');

    // Profit controls (in ProfitReconciliationView)
    assert.ok(
      profitViewCode.includes('value={selectedMethod} onValueChange={setSelectedMethod}'),
      'Payment method filter must be wired'
    );
    assert.ok(
      profitViewCode.includes('value={selectedCategory} onValueChange={setSelectedCategory}'),
      'Pengurusan filter must be wired'
    );
    assert.ok(
      profitViewCode.includes('handleSelectPeriodMode') &&
        profitViewCode.includes('handleApplyCustomPeriod') &&
        profitViewCode.includes('resetFilters'),
      'Period preset, custom period, and reset controls must be wired'
    );
    assert.ok(profitViewCode.includes('toggleBreakdown(group.categoryKey)'), 'Row payment breakdown toggle must be wired');
    assert.ok(profitViewCode.includes('handleExportPDF("download")'), 'Profit PDF export must be wired');

    // Laba Rugi controls (in LabaRugiStatementView)
    assert.ok(
      labaRugiViewCode.includes('activePreset') &&
        labaRugiViewCode.includes('handleSelectPreset') &&
        labaRugiViewCode.includes('handleApplyCustomPeriod') &&
        labaRugiViewCode.includes('resetPeriodFilter'),
      'Laba Rugi period selector, custom period, and reset controls must be wired'
    );
    assert.ok(labaRugiViewCode.includes('openDrillDown('), 'Transaction drill-down modal opener must be wired');
    assert.ok(
      labaRugiViewCode.includes('onCheckedChange={setIncludeProfitPending}') &&
        labaRugiViewCode.includes('onCheckedChange={setIncludeCashbackPending}') &&
        labaRugiViewCode.includes('onCheckedChange={setIncludeTagihanCustomer}'),
      'Accrual toggles must be wired'
    );
    assert.ok(labaRugiViewCode.includes('handleExportPDF("download")'), 'Laba Rugi PDF export must be wired');
  });
});
