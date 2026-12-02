# SUN89 — Active Samsat Component Synchronization QA & Verification Report

## 1. Summary

Synchronized component eligibility across **Harga Dasar Samsat** and all three Mutasi Masuk / Mutasi Keluar selection surfaces (plus backend order and service configuration validation), and removed the `Catatan` form from **Ambil Alih Tugas Messenger**.

- **Authoritative Eligibility Rule (`src/domain/pricing/hargaDasarHelpers.ts`):** Added `isEligibleActiveSamsatComponent`, enforcing `isMasterComponentActive` (`active !== false && isActive !== false` and R2 flags when `vehicleType === "Motor"`), vehicle scope compatibility (`vehicleScope`), and exact category matching (`"Mutasi Masuk"` / `"Mutasi Keluar"`). Tariff unconfiguration (`isConfigured === false` / `null`) is kept separate from activation status.
- **Store Method (`src/app/data/pricingStore.ts`):** Added `pricingStore.getActiveMasterPricingItems({ category?, vehicleType? })` backed by `isEligibleActiveSamsatComponent`, while retaining `getMasterPricingItems()` for full-catalog administration in **Harga Dasar Samsat**.

---

## 2. Updated Areas & Behavior

| Area | Files Modified | Key Changes Implemented |
| :--- | :--- | :--- |
| **1. Master Data → Biaya Layanan → Aturan Estimasi & Komponen General** | `src/app/components/BiayaLayanan.tsx` | Filtered `Mutasi Masuk`, `Mutasi Keluar`, sidebar active counts, summary simulation (`estimationSummaryData`), and general draft initializers via `getActiveMasterPricingItems`; preserved unconfigured tariff labeling (`Belum dikonfigurasi`); added empty-category and API error + retry (`Muat Ulang`) states. |
| **2. Dashboard Messenger → Proses Samsat → Tambah Komponen** | `src/app/data/messengerTaskAdapter.ts`, `src/app/components/messenger/MessengerSamsatView.tsx` | Switched `getMasterSamsatComponents` and `AVAILABLE_SAMSAT_COMPONENTS` to `getActiveMasterPricingItems`, resolved jurisdiction (`ASAL` / `TUJUAN`) against order context, surfaced unconfigured tariffs (`Tarif belum diatur`) without substituting fake zero prices, marked already-added items (`Sudah Ada`), added empty-category & API retry states, and blocked inactive/unconfigured additions in `addSamsatComponentToOrder`. |
| **3. Messenger Task → Ambil Alih Tugas Messenger** | `src/app/components/MessengerTask.tsx` | Populated `Mutasi Keluar` and `Mutasi Masuk` lists strictly from active master items and excluded deactivated master items from `extraNonCustom`; added empty-category and API retry UI; completely removed `samsatGeneralNotes` state, `"Catatan Pelaksanaan di Kantor Samsat"` textarea, and `catatanSamsat` / free-text note submission from `Ambil Alih` while preserving read-only `Instruksi Admin Kantor Sebelumnya` and `Catatan Operasional` views. |
| **4. Backend Enforcement** | `server/src/services/orderService.ts`, `server/src/services/pricingService.ts` | Added `assertNoNewInactiveSamsatComponents` across order creation, `updateOrder`, and `updateSamsatSubprogress`, and added `assertNoNewlyEnabledInactiveServiceComponents` across `createServicePricing`, `updateServicePricing`, and `batchReplicateServicePricing` (rejecting inactive selections with HTTP `400 COMPONENT_INACTIVE` while keeping historical saved order snapshots intact). |

---

## 3. Verification Results

### TypeScript & Production Build
- `npx tsc --noEmit` (filtered to all modified files: `BiayaLayanan.tsx`, `MessengerSamsatView.tsx`, `MessengerTask.tsx`, `hargaDasarHelpers.ts`, `pricingStore.ts`, `messengerTaskAdapter.ts` additions, `orderService.ts`, `pricingService.ts`): **0 errors** in all modified files (`messengerTaskAdapter.ts(2373,7)` is pre-existing outside this change; full exit code `1` due to pre-existing errors in unrelated/unchanged lines of `BuatOrder.tsx`, `DetailOrderPrintDialog.tsx`, and `messengerTaskAdapter.ts:2373`).
- `npm run build` (`vite build && node scripts/build-server.mjs`): **PASSED** (exit code `0`, `✓ built in 22.65s`, `dist-server/server.mjs` compiled cleanly).

### Isolated Test Suites (`node scripts/run-test-isolated.cjs`)
All 5 scheduled suites passed with 100% SQLite sandbox isolation (`0` failures):
1. `tests/active-samsat-component-sync.test.ts` — **4/4 subtests passed** (eligibility & unconfigured separation, UI source & `Catatan` removal checks, end-to-end deactivate/reactivate sync, duplicate protection, historical snapshot preservation, HTTP `400` API blocks, and takeover without note).
2. `tests/harga-dasar-samsat-component-config.test.ts` — **6/6 subtests passed**.
3. `tests/biaya-layanan-general-rules-estimation.test.ts` — **6/6 subtests passed**.
4. `tests/patch-b-zero-free-text-notes.test.ts` — **13/13 subtests passed**.
5. `tests/app-hooks-consistency.test.ts` — **3/3 subtests passed**.

### Browser Verification (Isolated Server `http://127.0.0.1:4191`)
Using a disposable copy of the database with `Legalisir Mutmas` (`MM-01`) and `Legalisir` (`MK-01`) deactivated and `Cek Fisik` (`MK-04`) / `Daftar Mutmas Normal` (`MK-17`) active:
1. **Master Data → Biaya Layanan → Aturan Estimasi & Komponen General:** Confirmed `Mutasi Masuk` showed `0 Dari 10 Aktif` (`MM-02..MM-11`, excluding `MM-01 Legalisir Mutmas`) and `Mutasi Keluar` showed `0 Dari 17 Aktif` (including `Cek Fisik`, excluding exact `Legalisir`).
   - Host-verified screenshot: `browser_evidence/c7b8f0ce-abf2-48fe-9d24-b5932df8a9d2/final_step_24.png`
2. **Messenger Task → Ambil Alih Tugas Messenger (`ORD-1126-001`):** Confirmed `Mutasi Keluar` (`1/17 Dipilih`, `Rp 75.000`) excluded `Legalisir`, `Mutasi Masuk` (`0/10 Dipilih`, `Rp 0`) excluded `Legalisir Mutmas`, `Total Komponen` displayed `Rp 75.000`, and no `Catatan` textarea form existed inside the dialog.
   - Host-verified screenshot: `browser_evidence/c7b8f0ce-abf2-48fe-9d24-b5932df8a9d2/final_step_36.png`
3. **Dashboard Messenger → Proses Samsat → Tambah Komponen (`ORD-1126-001`):** Logged in as courier `courier.qa@birojasa.com`; confirmed `Mutasi Masuk` listed only the 10 active components (`Mm-02..Mm-11`, excluding `Legalisir Mutmas`) and `Mutasi Keluar` listed 17 active components (including `Cek Fisik` badged `Sudah Ada`, excluding exact `Legalisir`).
   - Host-verified screenshot: `browser_evidence/c7b8f0ce-abf2-48fe-9d24-b5932df8a9d2/final_step_57.png`

### OPDB Integrity Check
`post_startup_opdb_verify.ts` confirmed OPDB (`server/data/database.sqlite` SHA-256 `8750de6bd1ad889e5fa3d6a44abbb57f64b84c791109d73cc3415bbe07219048`, schema hash `3855c06444ab29fac109bb27707e66e71c882bd819103bd6ece854893beb7808`, 44 tables) and the live OPDB runtime on ports `3000`/`3001` remain healthy (`200 ok` / `ready`) and untouched.
