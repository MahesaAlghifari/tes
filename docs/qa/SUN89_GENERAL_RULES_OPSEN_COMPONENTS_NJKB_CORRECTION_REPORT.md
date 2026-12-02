# SUN89 — General Estimation Rules Correction Report (OPSEN Nominal, Unified R2/R4 Components & NJKB)

**Date:** 2026-11-27  
**Environment:** Isolated SQLite QA sandboxes (`node scripts/run-test-isolated.cjs`) & isolated Vite/Express QA runtime (`http://127.0.0.1:4191` / `127.0.0.1:4192`, operational DB `server/data/database.sqlite` untouched)  

---

## 1. Root Causes Identified & Fixed

1. **OPSEN PKB Downstream Leakage / Confusion (`BuatOrder.tsx` & `CalculationExplanationModal.tsx`):**
   - `GeneralEstimationRulesDialog.tsx` already rendered independent `OPSEN PKB (Pajak Daerah)` R2/R4 nominal inputs (`#param-r2-opsenPkbNominal`, `#param-r4-opsenPkbNominal`), but `BuatOrder.tsx` (`#input-nominalOpsenPkb`) previously rendered `totalSwdkllj` (`143.000` / `35.000`) and `CalculationExplanationModal.tsx` hardcoded `PKB Dasar × 40% × 1.2` / `Rp 0`.
   - **Fix:** `#input-nominalOpsenPkb` now displays the actual resolved `opsen-pkb` amount from the vehicle's estimation rules cleanly separated from `SWDKLLJ Pokok`. `CalculationExplanationModal.tsx` reflects `activeTemplate.opsenPkbNominal` when configured without double-counting SWDKLLJ.

2. **R2/R4 Component Controls & `"Nonaktif di Master"` / `—` Restrictions (`GeneralEstimationRulesDialog.tsx`, `BiayaLayanan.tsx`, `generalRulesHelpers.ts`, `estimationEngine.ts`, `seed.ts`):**
   - `#general-sec-komponen` previously showed only R2/R4 activation switches without editable per-vehicle nominal inputs (`defaultValue`), and fixed Mutasi rule handlers in `estimationEngine.ts` ignored `comp.defaultValue`. Furthermore, `BuatOrder.tsx` pre-initialized `r4ManualValues`/`r2ManualValues` with `0`, overriding edited manual `defaultValue`s.
   - `Mutasi Masuk` & `Mutasi Keluar` previously rendered `"Nonaktif di Master"` when `r2Eligible`/`r4Eligible` differed and lacked editable R2/R4 national price inputs, while `server/src/database/seed.ts` seeded `samsat_pricing` rows with `tipe_kendaraan = "Mobil"` and omitted `biaya_dasar_r2` / `is_active_r2`.
   - **Fix:**
     - `#general-sec-komponen` now renders independent R2 & R4 controls (`Rp` Rupiah input + `<Switch>` for editable/fixed/manual/param components; `"Otomatis (Rumus)"` + `<Switch>` for pure dynamic formula rules) with zero `—` placeholders.
     - `Mutasi Masuk` & `Mutasi Keluar` tabs (`renderMutasiCellControl`) now always render independent R2 and R4 editable Rupiah `<Input>` (`mutasi-price-r2-*`, `mutasi-price-r4-*`) and `<Switch>` (`switch-mutasi-r2-*`, `switch-mutasi-r4-*`), saving per-vehicle changes independently to `ServiceFeeConfig` and `samsat_pricing` without syncing R2 to R4.
     - `estimationEngine.ts` fixed/tariff rule handlers (`TARIK_BERKAS_MUTASI_*`, `MUTASI_MASUK_BPKB_*`, `BIAYA_PROSES_BBN`) honor configured `componentRule.defaultValue`.
     - `server/src/database/seed.ts` now seeds `MASTER_PRICING_CATALOG` with `tipe_kendaraan = "Mobil & Motor"`, `biaya_dasar_r2 = 0`, `is_active_r2 = isActive`, `activeR2`, and `isActiveR2`.

3. **Missing NJKB Inputs for Mutation Calculations (`types.ts`, `estimationValidator.ts`, `GeneralEstimationRulesDialog.tsx`, `estimationEngine.ts`, `BuatOrder.tsx`, `CalculationExplanationModal.tsx`, `publicPricingEstimator.ts`):**
   - **Fix:** Added `njkbMutasiMasuk` & `njkbMutasiKeluar` on `EstimationTemplateConfig`, backend bounds in `ESTIMATION_NUMERIC_BOUNDS`, dedicated independent R2 & R4 Rupiah inputs inside `Mutasi Masuk` (`#param-r2-njkbMutasiMasuk`, `#param-r4-njkbMutasiMasuk`) and `Mutasi Keluar` (`#param-r2-njkbMutasiKeluar`, `#param-r4-njkbMutasiKeluar`), wired into `calculateEstimation` (`BBN_POKOK` with `freeBbn: false`), `publicPricingEstimator`, `BuatOrder`, `CalculationExplanationModal`, and `Ringkasan` reference display (kept separate from Mutasi component totals).

---

## 2. Verification Summary

- **Production Build (`npm run build`):** Passed (`dist/` frontend bundle + `dist-server/server.mjs`).
- **Isolated Test Suites (`node scripts/run-test-isolated.cjs`):**
  - `tests/general-rules-opsen-components-njkb.test.ts`: **PASS (8/8 checks)** — UI contracts, editable component parity, NJKB `BBN_POKOK` calculations, Mutasi R2/R4 national price unlock & independent persistence, `publicPricingEstimator` sync, negative NJKB HTTP 400 validation, and historical order snapshot immutability.
  - `tests/estimation-extended.test.ts`: **PASS (11/11 checks)** — All legacy R4/R2/5-Tahunan/BBN/Mutasi AS/Mutasi LD formula benchmarks preserved intact.
  - `tests/general-estimation-unified-r2-r4.test.ts`: **PASS (6/6 checks)**.
  - `tests/opsen-general-rules-and-fixed-rounding.test.ts`: **PASS (7/7 checks)**.
  - `tests/biaya-layanan-ui-revision-contracts.test.ts`: **PASS**.
  - `tests/buat-order-optional-cost-and-pkb-duration.test.ts`: **PASS (19/19 checks)**.
  - `tests/public-pricing-sync.test.ts`: **PASS (6/6 checks)**.
- **Isolated Runtime Browser Verification (`http://127.0.0.1:4191`):**
  - Signed in as `Admin Super (SVP)` (`svp@birojasa.com`) on an isolated seeded SQLite DB.
  - Verified all 4 tabs (`Parameter Rumus`, `Mutasi Masuk`, `Mutasi Keluar`, `Ringkasan`) for `Mutasi Antar Samsat`, edited OPSEN R2/R4 (`55.000` / `125.000`), NJKB Masuk (`30.000.000` / `195.000.000`), NJKB Keluar (`22.000.000` / `150.000.000`), Tarik Berkas (`850.000` / `1.250.000`), and `Legalisir` R2 (`30.000` ON while R4 `0` OFF remained untouched).
  - Saved (`Simpan Aturan General`), reloaded the browser cleanly, confirmed all values persisted, and verified `Order -> Buat Order` updates `Nominal OPSEN PKB (Rp)` (`125.000` Mobil / `55.000` Motor) without SWDKLLJ confusion.
  - Screenshots verified via `read_file`: `step_42_shot_1_reqb_tab1_parameter.png`, `step_46_shot_1_reqb_tab2_mutasi_masuk.png`, `step_53_shot_1_reqb_tab3_mutasi_keluar.png`, `step_84_shot_1_reqb_tab4_ringkasan_fixed.png`, `step_82_shot_1_reqb_buat_order_opsen_fixed.png`.
