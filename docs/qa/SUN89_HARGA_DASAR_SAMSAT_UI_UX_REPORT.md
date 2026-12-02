# SUN89 — UI/UX Improvement: Harga Dasar Samsat Report

**Date:** 2026-11-26  
**Repository:** `sun89-birojasa-be`  
**Branch:** `chore/repository-cleanup`  
**HEAD Baseline:** `747fca170e7a2412205d27520dd2efb81f68fd7e` (uncommitted, preserving prior Category 3 working-tree changes)  
**Target:** UI/UX Improvement for **Harga Dasar Samsat** (`Master Data -> Harga Dasar Samsat`)  
**Status:** **PASS**

---

## 1. Summary of UI/UX Changes

Refined the **Harga Dasar Samsat** administrative interface in [HargaDasarSamsat.tsx](file:///d:/Project%20Sun89Biro%20Jasa/Be/sun89-birojasa-be/src/app/components/HargaDasarSamsat.tsx) (alongside an optional non-breaking prop extension on [ProvinsiFilterSelect.tsx](file:///d:/Project%20Sun89Biro%20Jasa/Be/sun89-birojasa-be/src/app/components/ProvinsiFilterSelect.tsx)) to:
1. Merge the page header/summary/actions card and filter/search card into **one unified panel** (`[data-slot="harga-dasar-unified-panel"]`) with a single outer card border, consistent padding, Row 1 (page info & actions), a subtle `border-t` divider, and Row 2 (filters & expanding search bar) with zero nested cards.
2. Resolve table cramping, clipped column headers, inconsistent filter control heights (standardized to `36px`), invisible Tier-1 group labels when scrolled to the start, and narrow mobile horizontal scroll windows — while keeping 100% of existing pricing logic, calculations, R4/R2 separation, filters, dialogs, API calls, loading/error/empty/retry states, and database records unchanged.

---

## 2. Files Modified

1. `src/app/components/HargaDasarSamsat.tsx` *(388 insertions, 218 deletions total across UI/UX + unified panel refinement)*
2. `src/app/components/ProvinsiFilterSelect.tsx` *(non-breaking `triggerSize` & `resetButtonClassName` optional props)*
3. `docs/qa/SUN89_HARGA_DASAR_SAMSAT_UI_UX_REPORT.md` *(this report)*

All unrelated Category 3 changes already present on `chore/repository-cleanup` (`BuatOrder.tsx`, `FinanceContent.tsx`, `FinancePaymentMethodSummary.tsx`, `TieredPaymentMethodSelect.tsx`, `paymentMethodStore.ts`, `tests/payment-method-unification.test.ts`, `docs/qa/SUN89_PHASE_C_CATEGORY_3_PAYMENT_METHODS_REPORT.md`) remain intact and uncommitted.

---

## 3. Before-and-After Layout Improvements

| Area | Before | After |
| --- | --- | --- |
| **Header & Filter Container** | Two separate stacked `<Card>` containers (`Header & Stats` card + separate `Search & Filter` card) adding duplicate borders and vertical gap. | **One unified `<Card data-slot="harga-dasar-unified-panel">`** with single outer border, zero nested cards, Row 1 (title/description/summary stats/actions), subtle horizontal `border-t border-border/70` divider, and Row 2 (filters + expanding search) directly underneath. |
| **Page Header (Row 1)** | Taller padding (`p-4 sm:p-5`), stats pill hidden below `sm` (`hidden sm:flex`), uneven spacing around header buttons. | Compact vertical footprint (`px-3.5 py-3 sm:px-4 sm:py-3.5`), aligned icon + title + description, compact inline summary pill (`515 Samsat • 29 Komponen • N Tarif Khusus`) visible across all screen widths, consistent `h-9` (`36px`) outline + blue primary action buttons (`Tambah Komponen` & `Atur Harga Standar`) wrapping cleanly without overlap. |
| **Filter & Control Bar (Row 2)** | Mixed control heights (`h-7.5`, `h-8`, `h-9`) and border radii (`rounded-md`, `rounded-lg`), fixed `xl:w-72` search width, `ProvinsiFilterSelect` locked to `h-8`. | Uniform `36px` (`h-9 rounded-lg`) controls inside Row 2 across Vehicle Switcher (`Mobil (R4)` / `Motor (R2)` with strong primary active pill), `ProvinsiFilterSelect` (`triggerSize="default"`), `Hanya Tarif Khusus` toggle chip (distinct amber highlight when checked), and flexible Search `<Input>` (`flex-1`) with 1-click clear (`X`) button. |
| **Matrix Shell & Scroll** | `<Card>` with `flex flex-col` inside `[data-slot="table-container"]` and `w-full` table. | Wrapped in shared `DataTableShell` with context bar (`Menampilkan N Samsat`, component counts, active `Reset filter` shortcut, `Tarif Khusus` dot legend, horizontal scroll hint) and `TablePagination` in `footer`. Scroll container uses `block w-full max-w-full overflow-x-auto overflow-y-auto overscroll-x-contain touch-pan-x touch-pan-y` with `table class="w-max min-w-full"` so scrolling is isolated strictly to the table with zero page horizontal overflow. |
| **Column Headers & Alignment** | Component headers inherited base `TableHead` `whitespace-nowrap uppercase tracking-wider` inside narrow `min-w-[105px]` / `min-w-[115px]` columns causing clipped headers; Tier-1 group titles (`Mutasi Keluar` / `Mutasi Masuk`) were horizontally centered across 18 columns (off-screen on initial load). | Uniform pricing columns (`w-[136px] min-w-[136px] sm:w-[148px] sm:min-w-[148px]`) with `normal-case whitespace-normal break-words leading-snug text-right align-bottom` headers (`>= 11px`–`12px`) right-aligned directly above `font-mono tabular-nums` currency cells. Tier-1 group labels use left-aligned `sticky` inner spans so group context (`Mutasi Keluar (18 Komponen) — Mobil (R4)`) stays visible inside the viewport. |
| **Sticky Columns & Mobile Window** | Fixed `240px` left + `90px` right (`330px` total) left only `~28px` of middle pricing area on `390px` mobile screens; `useEffect` scroll target hardcoded `240`/`90`. | Responsive opaque sticky widths (`152px` left / `56px` right on mobile -> `232px` / `88px` tablet -> `256px` / `88px` desktop) with crisp shadows and opaque hover/surface backgrounds; `useEffect` dynamically reads `[data-sticky-left]` and `[data-sticky-right]` DOM widths so newly created component auto-scroll stays centered at all breakpoints. |
| **Standar Nasional Row** | Heavy black circular `★` badge + plain slate tint. | Distinct opaque blue-tinted reference row (`#eff6ff` light / `#172554` dark), blue `SlidersHorizontal` reference icon, crisp two-line wrapping on mobile (`STANDAR NASIONAL (Mobil)` / `Acuan standar nasional`), clear `Atur` button, and unclipped `Belum Dikonfigurasi` badge wrapping. |
| **Row & Price Readability** | Override distinction relied mainly on slightly darker font weight without visual legend. | Standard tariffs use restrained `text-foreground/75`; custom override cells display an inline amber indicator dot paired with `font-semibold` and tabular numerals; override Samsat rows display a subtle `Khusus` pill; consistent row hover (`bg-slate-50` / `dark:bg-slate-900`) matched across sticky and scrolling cells. |

---

## 4. Browser Verification Results (Desktop, Laptop, Tablet & Mobile)

Live verification of the final unified panel was conducted across all 4 viewports on the **isolated ephemeral server (`http://127.0.0.1:4191`)** backed by a temporary SQLite sandbox database in `os.tmpdir()` (`seedMasterData` with 515 Samsat offices and 29 components + canonical administrator account `qa-hds-admin@sun89.local`), without touching OPDB, Staging, or Dev Sandbox. DOM inspection confirmed **`[data-slot="harga-dasar-unified-panel"]` count = 1**, **`[data-slot="card"]` count in `<main>` = 1**, and **nested card count = 0**, with zero console or runtime errors.

| Viewport | Page Horizontal Overflow | Unified Panel & Layout Verification | Sticky Columns & Clipped Headers |
| --- | --- | --- | --- |
| **Desktop (`1440x900`)** | **None** (`html`/`body`: `1440x900`, `main`: `1160x811.16`, wheel X delta `0`) | Single unified panel (`1100.8x164.4`); Row 1 buttons (`145.35x36`, `142.89x36`) at `y=146.64`; Row 2 aligned single row (`y=228.44`) at uniform **`36px`** height (`tablist` `198.55x36`, `Semua Provinsi` `208x36`, `Hanya Tarif Khusus`, expanded Search `446.05x36`). | **0 clipped headers** across 31 columns. Sticky `thead`, left `Nama Samsat` (`256px`), and right `Aksi` (`88px`) pinned cleanly while scrolling; Tier-1 group label `"Mutasi Keluar (18 Komponen) — Mobil (R4)"` visible at left boundary. |
| **Laptop (`1280x800`)** | **None** (`html`/`body`: `1280x800`, `main`: `1000x711.16`) | Single unified panel (`942.4x164.4`); Row 2 aligned single row (`y=228.44`) at uniform **`36px`** height (`tablist` `198.55x36`, `Semua Provinsi` `208x36`, Search `286.05x36`) with zero compression or overlap. | Sticky left (`256px`) and right (`88px`) pinned cleanly across horizontal/vertical table scroll. |
| **Tablet (`768x1024`)** | **None** (`html`/`body`: `768x1024`, `main`: `768x935.16`, wheel X delta `0`) | Sidebar collapsed to drawer trigger; single unified panel (`710.4x225.4`) wraps Row 2 cleanly onto 2 lines inside the same card (`tablist` + `Semua Provinsi` + `Hanya Tarif Khusus` at `y=243.44`, full-width Search `676.8x36` at `y=289.44`). | Container leaves `375.2px` middle pricing window between sticky `Nama Samsat` (`232px`) and `Aksi` (`88px`). |
| **Mobile (`390x844`)** | **None** (`htmlAfterWheelX: 0`, `pageOverflowX: false`) | Single unified panel (`354.98x385.9`) stacks Row 1 (title + stats pill + side-by-side `160.04x36` & `158.8x36` buttons) and Row 2 (full-width `327.2x36` tabs, province dropdown, override chip, and search) with clean `border-t` divider and zero overlap. | Container (`355.2x549`) keeps sticky `Nama Samsat` (`152px`) and `Aksi` (`56px`) pinned, leaving **`147.2px` visible** middle area (`Legalisir`, `Belum Dikonfigurasi`, and `STANDAR NASIONAL (Mobil)` unclipped). |

### Captured Browser Screenshots (Updated Post-Unified Panel)
- **Desktop (`1440x900` — single unified header + filter panel):**  
  `C:\Users\mahes\.gemini\antigravity\brain\6b050e0a-ee44-46bb-ae89-e90946379e0a\browser_sandbox\screenshots\step_81_shot_1.png`
- **Mobile (`390x844` — stacked single unified panel):**  
  `C:\Users\mahes\.gemini\antigravity\brain\6b050e0a-ee44-46bb-ae89-e90946379e0a\browser_sandbox\screenshots\step_94_shot_1.png`

---

## 5. Functional & Regression Verification Results

### Live Browser Interactive Checks (Isolated Server)
- **R4 / R2 Switching:** Switched `Mobil (R4)` -> `Motor (R2)` (`STANDAR NASIONAL (Motor)` / `R2` badge updated cleanly) and switched back to `Mobil (R4)`.
- **Province Filter:** Selected `Jawa Barat` (filtered cleanly to **27 Samsat**), then clicked `Reset filter provinsi` restoring **515 Samsat**.
- **Special Tariff Filter (`Hanya Tarif Khusus`):** Checked filter (`0` custom tariffs in fresh temp seed -> clean empty message / 1 `STANDAR NASIONAL` reference row), unchecked restoring **515 Samsat**.
- **Search Behavior:** Typed `Bekasi` (filtered to **2 Samsat**: `Samsat Bekasi Jawa Barat`), then cleared search restoring **515 Samsat**.
- **Pricing Dialogs:** Verified `Tambah Komponen`, `Atur Harga Standar`, and Samsat row `Edit` (`Ubah Tarif: Samsat Aceh Barat`) each open and close cleanly without runtime errors.

### Automated Isolated Pricing & Samsat Suites (Re-run Latest Verification)
Executed via `node scripts/run-test-isolated.cjs` (`os.tmpdir()` isolated DB per suite):
- `tests/harga-dasar-samsat-add-component.test.ts` — **PASS** (`3/3`, 4.42s) — verifies component creation, toast global mounting, `data-component-col-id` targeting, and horizontal scroll auto-focus.
- `tests/pricing-samsat-final-verification.test.ts` — **PASS** (`6/6`, 4.31s)
- `tests/pricing-samsat-unified-matrix.test.ts` — **PASS** (`6/6`, 4.62s)
- `tests/pricing-performance-regression.test.ts` — **PASS** (`4/4`, 2.56s)
- `tests/samsat-tariffs-api.test.ts` — **PASS** (`1/1`, 4.09s)
- `tests/samsat-wilayah-unification.test.ts` — **PASS** (`5/5`, 3.17s)
- `tests/harga-dasar-samsat-vehicle-split.test.ts` — Subtests 1, 2, and 4 (`UI Component Contract: HargaDasarSamsat exposes explicit Mobil (R4) and Motor (R2) separation`) **PASS** (`3/4` subtests passed; Subtest 3 fails with `null !== 45000` — **proven pre-existing**, see Section 9 below).

---

## 6. TypeScript & Production Build Results (Latest Re-run)

- **`npx tsc --noEmit`:** **0 new errors** (`HargaDasarSamsat.tsx` and `ProvinsiFilterSelect.tsx` compiled with zero TypeScript errors; remaining baseline errors are untouched pre-existing items in `BuatOrder.tsx`, `DetailOrderPrintDialog.tsx`, and `messengerTaskAdapter.ts`).
- **`npm run build`:** **PASS**
  - Vite client bundle: `4153 modules transformed`, built in `17.20s` (`dist/`).
  - Server bundle: `dist-server\server.mjs` (`1.8mb`, compiled in `172ms`).

---

## 7. Remaining Visual / Usability Notes

- On narrow Mobile (`390px`) when viewing column 1 without scrolling right, the Tier-1 group header text `"Mutasi Keluar (18 Komponen) — Mobil (R4)"` clips cleanly at the right boundary of the `133.6px` middle viewport window (`"Mutasi Keluar (18 Kom"`), because `29` components span `~4,000px` horizontally across a compact phone width. Component column headers (`Legalisir`, etc.), values (`Belum Dikonfigurasi`), `STANDAR NASIONAL (Mobil)`, and `Aksi` (`Atur`/`Edit`) remain completely unclipped.

---

## 8. Database, Business Logic & Git Safety Confirmation

- **Database Integrity:** Confirmed zero changes to OPDB, Staging, or Dev Sandbox; zero migrations, seeders, or pricing database records were modified.
- **Pricing Business Rules:** Confirmed zero changes to tariff calculation formulas, vehicle split persistence (`basePrice` / `basePriceR2`), override resolution, API contracts, or store logic.
- **Git Status:** Stayed on `chore/repository-cleanup` (`HEAD` `747fca170e7a2412205d27520dd2efb81f68fd7e`); no commit, merge, push, or branch switch was performed, and all existing working-tree edits were preserved.

---

## 9. Final Regression Investigation: `tests/harga-dasar-samsat-vehicle-split.test.ts` (Subtest 3)

### 9.1 Baseline vs Current Working Tree Comparison

| Aspect | Clean Baseline Worktree (`747fca1` before Harga Dasar UI & Category 3 edits) | Current Working Tree (`chore/repository-cleanup` with uncommitted UI + Category 3 edits) |
| --- | --- | --- |
| **Execution Environment** | Isolated temporary `git worktree --detach 747fca1` run via `node scripts/run-test-isolated.cjs tests/harga-dasar-samsat-vehicle-split.test.ts` | Main workspace run via `node scripts/run-test-isolated.cjs tests/harga-dasar-samsat-vehicle-split.test.ts` |
| **Database Fixture** | Fresh schema + `seedMasterData(db)` inside `os.tmpdir()` isolated DB (`8.26s`) | Isolated `os.tmpdir()` DB (`4.36s`) |
| **Subtest 1 (Schema Migration)** | **PASS** (`ok 1`) | **PASS** (`ok 1`) |
| **Subtest 2 (API R4/R2 Isolation)** | **PASS** (`ok 2`) | **PASS** (`ok 2`) |
| **Subtest 3 (`pricingStore` & Public Estimator)** | **FAIL** at `tests/harga-dasar-samsat-vehicle-split.test.ts:297:14` (`null !== 45000`) | **FAIL** at `tests/harga-dasar-samsat-vehicle-split.test.ts:297:14` (`null !== 45000`) |
| **Subtest 4 (`HargaDasarSamsat` UI Contract)** | **PASS** (`ok 4`) | **PASS** (`ok 4`) |

### 9.2 Root-Cause Analysis (Why `null !== 45000` Occurs)

1. In `server/src/database/seed.ts` (`seedMasterData`), seeded `samsat_pricing` master items default to `isConfigured = false` (`is_configured = 0`).
2. In `tests/harga-dasar-samsat-vehicle-split.test.ts` lines 224–229, Subtest 3 calls `pricingStore.updateNationalDefault("mutasi-cf", { basePrice: 120000, biayaDasar: 120000, basePriceR2: 45000, biayaDasarR2: 45000 })` **without passing `isConfigured: true`**.
3. Lines 231–292 still succeed because `"samsat-bekasi"` has explicit `OVERRIDE` rows (`155000` Mobil / `60000` Motor), which bypass national `isConfigured` status in `resolveTariff()`.
4. At line 295, `pricingStore.resetAllSamsatOverrides("samsat-bekasi", "Motor")` deletes the Motor override for `"samsat-bekasi"`.
5. At line 297, `pricingStore.getSamsatPrice("samsat-bekasi", "mutasi-cf", "STANDARD", "Motor")` falls back to `masterItem` (`mutasi-cf`), whose `isConfigured` remains `false`, causing `resolveEffectiveTariff()` -> `resolveTariff()` to return `{ status: "NOT_CONFIGURED", effectivePrice: null }` instead of `45000`.
6. The assertion in `tests/harga-dasar-samsat-vehicle-split.test.ts` was **not altered**, and neither `pricingStore.ts` nor pricing rules were touched.

### 9.3 Objective Regression Verdict

- **Classification:** **PRE-EXISTING TEST FIXTURE ISSUE** (identical `null !== 45000` failure at line `297:14` reproduces cleanly on `747fca1` prior to all Category 3 and Harga Dasar Samsat UI changes).
- **UI Regression Verdict:** **PASS (Zero Regressions Introduced)** — All 6 core pricing/Samsat suites pass `100%`, `HargaDasarSamsat` Subtest 4 UI contract passes, TypeScript checks show `0` new errors, Vite client & server production builds succeed cleanly, and all 4 viewports pass live isolated browser checks.

