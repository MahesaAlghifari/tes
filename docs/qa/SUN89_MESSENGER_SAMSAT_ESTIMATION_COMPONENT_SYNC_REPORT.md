# SUN89 — Messenger Samsat Component Synchronization Report

**Date:** 2026-11-27  
**Environment:** Isolated SQLite QA sandboxes (`node scripts/run-test-isolated.cjs`) & isolated Vite/Express QA runtime (`http://127.0.0.1:4191` / `127.0.0.1:4192`, operational DB `server/data/database.sqlite` untouched)  

---

## 1. Key Changes Implemented

1. **Service- & Vehicle-Specific Component Sync (`src/domain/estimation/samsatTemplateSync.ts`, `server/src/utils/samsatComponentSync.ts`, `src/app/data/pricingStore.ts`, `src/app/data/messengerTaskAdapter.ts`):**
   - Added pure shared `extractActiveEstimationTemplateComponents` + `hasGeneralEstimationTemplate` resolver so **Tab 1 (`estimation_templates` R2 vs R4 rules)** and **Tabs 2–3 (`ServiceFeeConfig` Mutasi Masuk/Keluar rules)** unify symmetrically in both backend (`resolveOrderActiveSamsatComponents`) and frontend (`buildMergedSamsatComponentsForTask`), strictly isolating `Motor (R2)` vs `Mobil (R4)`, excluding disabled (`isActive: false`) and internal fee items (`JASA`, `ACC_ID`), and eliminating static/legacy component fallbacks.
   - Propagated `costBreakdown` into `buildInitialSamsatProcessesForOrder` so template estimation components (`Pajak Baru`, `SWDKLLJ Pajak Baru`, `Proses dan ACC ID`, etc.) receive accurate snapshot amounts from order creation.
   - Marked untouched `fromTemplateConfig: true` estimation checklist rows as non-blocking during `validateSamsatCompletion` / `validateSamsatComponents` while still enforcing completion for started/paused (`IN_PROGRESS` / `WAITING`) items and all workflow/Mutasi/custom items.
   - Preserved `ServiceFeeConfig` service-wide fallback when an office config has `components: []`, `allowPruneUnstartedBeforeSamsat: !existing.samsatStartedAt`, and Stage 5 lock rules (`isHistoricalOrLockedOrder`, `isOrderSamsatLocked`).

2. **Separated `Komponen Estimasi` vs `Biaya Tambahan Aktual`, Explicit Actual Confirmation & Stage 5 Anti-Double-Counting (`src/app/components/messenger/MessengerSamsatView.tsx`, `src/domain/order/stageCostProjection.ts`):**
   - Removed `{comp.code}` and `{item.code}` badge rendering from component rows and `+ Tambah Komponen` picker modal.
   - Initialized estimation components with `isActualConfirmed: false` and `actualOrderPrice: undefined` until Messenger clicks 1-tap `Konfirmasi` or edits `Ubah Biaya` (`updateMessengerComponentPriceAsync`), preventing initial estimates from silently masquerading as confirmed actuals or triggering false `REPORTED_ACTUAL` states.
   - Updated `calculateComponentSyncUpdates` and `hydrateStage56CostFields` (`stageCostProjection.ts`) so `fromTemplateConfig` breakdown items update matching `editableBreakdown` actual costs without duplicating into `customCostItems`.
   - Grouped initial components under `Komponen Estimasi` and manually added catalog/custom items under `Biaya Tambahan Aktual`, with live `Ringkasan Biaya Samsat` (`Estimasi Awal Order`, `Biaya Tambahan Aktual`, `Total Biaya Aktual`).

3. **Real-World Field Additions & Async Backend Persistence (`messengerTaskAdapter.ts`, `MessengerSamsatView.tsx`, `messenger/types.ts`):**
   - Renamed the add button to `+ Tambah Komponen`, added an editable `Nominal Aktual (Rp)` input for catalog picks (alongside `+ Kustom`), and gated optional note inputs cleanly behind `currentUser.role !== "messenger"` (Patch-B compliance).
   - Added `updateMessengerComponentAsync`, `addSamsatComponentToOrderAsync`, `updateMessengerComponentPriceAsync`, and `deleteSamsatComponentFromOrderAsync` persisting `messengerComponentProgress`, `samsatProcesses`, `customCostItems`, and `messengerTimeline` to SQLite while leaving `order.costSnapshot` and `order.payment.totalBiaya` immutable.
   - Prevented `deleteSamsatComponentFromOrder` from adding manually added items (`addedManually || isCustom`) to `deletedMasterComponentIds`.

---

## 2. Verification Summary

- **Production Build (`npm run build`):** Passed cleanly (`✓ built in 14.37s`, `[SUN89 Build] Backend compiled cleanly -> dist-server/server.mjs`).
- **Filtered TypeScript Check (`npx tsc --noEmit`):** Zero errors across all modified files (`samsatTemplateSync.ts`, `samsatComponentSync.ts`, `stageCostProjection.ts`, `MessengerSamsatView.tsx`, `orderService.ts`, `messenger-samsat-estimation-component-sync.test.ts`). Note: 1 pre-existing unrelated `TS2322` error remains on untouched line `src/app/data/messengerTaskAdapter.ts:2378` (`"Terjadwal Antar"`).
- **7-Suite Isolated Regression Run (`node scripts/run-test-isolated.cjs`):** All **7/7 suites passed (0 failures, Duration: 37.49s)**:
  - `tests/messenger-samsat-estimation-component-sync.test.ts` (2/2 pass — covering Mutasi + `Perpanjangan 1 Tahun` R2/R4 sync, disabled component exclusion, `isActualConfirmed`, `+ Tambah Komponen` catalog & custom, edit/delete, locks, and Stage 5 projection `2.568.000` with zero double-counting)
  - `tests/active-samsat-component-sync.test.ts` (pass)
  - `tests/patch-b-zero-free-text-notes.test.ts` (pass)
  - `tests/batch1-stage56-financial-alignment.test.ts` (pass)
  - `tests/e2e-order-finance-audit.test.ts` (8/8 pass)
  - `tests/general-rules-opsen-components-njkb.test.ts` (8/8 pass)
  - `tests/estimation-extended.test.ts` (11/11 pass)
  - *(Note: Earlier superseded `tests/biaya-layanan-messenger-component-sync.test.ts` asserted legacy `{comp.code}` badges and `samsatProcesses.length === 1` on `Perpanjangan 1 Tahun` prior to general template synchronization and was not re-run after this change.)*
- **Isolated Runtime Browser E2E Verification (`http://localhost:4191` proxying to `127.0.0.1:4192`, temp DB `%TEMP%\sun89_qa_messenger_e2e\db.sqlite`, Messenger `budi.messenger@birojasa.com`):**
  - Opened `ORD-QA-R2-1TH` (`Perpanjangan 1 Tahun`, `Motor` R2): verified R2 components loaded (`14` items including `REQ NOPOL GANJIL ACAK`, `Pajak Baru` `Rp 350.000`, `SWDKLLJ Pajak Baru` `Rp 35.000`, `Proses dan ACC ID` `Rp 50.000`), excluded R4-only `JR`, disabled `ETLE`, and `Jasa`, with zero internal codes.
  - Opened `ORD-QA-R4-1TH` (`Perpanjangan 1 Tahun`, `Mobil` R4): verified R4 components loaded (`15` items including `JR`, `ETLE`, `Pajak Baru` `Rp 2.000.000`, `SWDKLLJ Pajak Baru` `Rp 143.000`, `Proses dan ACC ID` `Rp 100.000`), excluded `REQ NOPOL Ganjil/Acak`, disabled `PNBP Nopil`, and `Jasa`.
  - Confirmed initial state showed `Aktual: Belum dikonfirmasi`, `Total Biaya Aktual = Rp 0`, `Estimasi Awal Order = Rp 2.493.000`.
  - Confirmed `Proses dan ACC ID` (`Rp 100.000`) -> `Total Biaya Aktual = Rp 100.000`; edited `Pajak Baru` to `Rp 2.050.000` -> `Total Biaya Aktual = Rp 2.150.000` (`Estimasi Awal Order` unchanged at `Rp 2.493.000`).
  - Added catalog `Cek Fisik` (`Rp 85.000`, no note field shown for Messenger) and custom `Fotokopi & Map Samsat` (`Rp 25.000`, no note field) under `Biaya Tambahan Aktual`; edited `Fotokopi & Map Samsat` to `Rp 30.000`; deleted `Cek Fisik`.
  - Executed full browser reload and verified persistence in SQLite (`Estimasi Awal Order = Rp 2.493.000`, `Biaya Tambahan Aktual = Rp 30.000`, `Total Biaya Aktual = Rp 2.180.000`, `13 komponen estimasi menunggu konfirmasi aktual`, zero deleted item resurrection or duplicates; host screenshot `final_step_30.png`).
- **Operational DB Integrity (`server/data/database.sqlite`):** SHA-256 confirmed unchanged (`1A32BF462AE31D4B5B4795AD5DC887818378C3A2CB88CE63BB057B7051429EB2`).
