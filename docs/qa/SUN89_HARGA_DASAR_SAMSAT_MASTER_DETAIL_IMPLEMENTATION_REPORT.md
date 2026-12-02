# SUN89 — Harga Dasar Samsat: Master-Detail UI, Simultaneous R4/R2, Konfigurasi Komponen & Apply-All Report

**Verdict:** `PASS`  
**Branch:** `chore/repository-cleanup` (`HEAD`: `747fca170e7a2412205d27520dd2efb81f68fd7e`)  
**Workspace Policy:** Uncommitted working tree (no commits, merges, pushes, or deploys performed; Category 3 Payment Methods and all prior QA deliverables preserved intact).

---

## 1. Existing Changes Preserved

All pre-existing uncommitted files in `chore/repository-cleanup` were verified and preserved:
- Category 3 Payment Methods files: `src/app/components/BuatOrder.tsx`, `src/app/components/FinanceContent.tsx`, `src/app/components/FinancePaymentMethodSummary.tsx`, `src/app/components/finance/TieredPaymentMethodSelect.tsx`, `src/app/data/paymentMethodStore.ts`, `tests/payment-method-unification.test.ts`, and `docs/qa/SUN89_PHASE_C_CATEGORY_3_PAYMENT_METHODS_REPORT.md`.
- Prior Harga Dasar Samsat deliverables: `docs/qa/SUN89_HARGA_DASAR_SAMSAT_TABLE_UX_EXPLORATION.md`, `docs/qa/SUN89_HARGA_DASAR_SAMSAT_UI_UX_REPORT.md`, and `src/app/components/ProvinsiFilterSelect.tsx`.

---

## 2. Corrective Changes Implemented

### Reverted Office-Activation Misunderstanding (Region Metadata Retained)
- Removed `SamsatConfigDialog.tsx`, `tests/samsat-region-and-activation.test.ts`, `PATCH /api/samsat/offices/:id/status`, `updateSamsatOfficeStatus`, `pricingStore.getActiveSamsats()`, and all `Konfigurasi Samsat` references across `src/`.
- Retained authoritative Kepmendagri 2025 region metadata joins (`w.nama_kabupaten_kota`, `w.jenis_wilayah`, `w.nama_provinsi`) in `server/src/repositories/dbWilayahRepository.ts`, `pricingStore.ts`, and `formatSamsatRegionParts` in `src/domain/pricing/hargaDasarHelpers.ts` (e.g. `Kabupaten Bogor · Jawa Barat`, `Kota Bogor · Jawa Barat`, `Kota Bandung · Jawa Barat`, `Kota Administrasi Jakarta Selatan · Daerah Khusus Ibukota Jakarta`).

### Simultaneous Mobil (R4) & Motor (R2) Detail Tables (`src/app/components/HargaDasarSamsat.tsx`)
- Removed the vehicle category switcher (`selectedVehicle` toggle) from the Detail Header.
- Both **`Tarif Mobil (R4)`** and **`Tarif Motor (R2)`** tables render simultaneously inside **`MUTASI KELUAR`** and **`MUTASI MASUK`**.
- Each table renders **`Nama Komponen`** (with internal `comp.code` / `MK-*` / `MM-*` codes hidden), **`Standar Nasional`** (comparison column when viewing a specific Samsat), **`Tarif Berlaku`**, and **`Sumber`** (`Standar`, `Khusus`, or `Belum Diatur`, distinguishing unconfigured `Belum dikonfigurasi` from explicit `Rp 0`).
- Unified **`Edit Tarif`** supports editing both R4 and R2 values in one session (`DualDraftMap`, `buildDualDraftMapForTarget`, `areDualDraftMapsEqual`) with save-time validation, dirty-state navigation protection (`Perubahan Tarif Belum Disimpan`), and rollback on API failure.

### Konfigurasi Komponen (`src/app/components/ComponentConfigDialog.tsx` + Backend API)
- Added **`Konfigurasi Komponen`** trigger in the Left Panel header near the active Samsat count (`515 Samsat`).
- `ComponentConfigDialog.tsx` provides live **Total**, **Aktif**, and **Nonaktif** counts, search input, filter pills (`Semua`, `Aktif`, `Nonaktif`, `Mutasi Keluar`, `Mutasi Masuk`), and explicit confirmation dialogs:
  - **`Nonaktifkan Komponen?`** (`Batal` / `Ya, Nonaktifkan`)
  - **`Aktifkan Komponen?`** (`Batal` / `Ya, Aktifkan`)
- Added **`PATCH /api/pricing/samsat/:id/status`** (`server/src/routes/pricingRoutes.ts`, `pricingController.ts`, `pricingService.ts`) protected by `requireAuth` and `requireRoles("administrator", "admin")`, with strict boolean (`400`), missing component (`404`), and redundant-transition (`409`) checks plus `DEACTIVATE_COMPONENT` / `ACTIVATE_COMPONENT` audit logging.
- Deactivation hides the component from active pricing tables and new order creation (`pricingResolver.ts` `DISABLED_ITEM`, `samsatComponentSync.ts` `buildInitialSamsatProcessesForOrder`, and `orderService.ts` `400 COMPONENT_INACTIVE` guard) while keeping the 515 Samsat office list, saved R4/R2 overrides (`samsat_operational_tariffs`), and historical orders completely intact. Reactivation restores exact prior prices and availability.

### Simplified Tambah Komponen & Atomic Apply-to-All (`POST /api/pricing/samsat/:id/apply-all`)
- Simplified **`Tambah Komponen Samsat Baru`** modal in `HargaDasarSamsat.tsx` to 4 required fields only: **`Nama Komponen`**, **`Kategori Mutasi`**, **`Tarif Standar Mobil (R4)`**, and **`Tarif Standar Motor (R2)`** (removed `Cakupan Kendaraan` and `Keterangan`).
- After creation succeeds, displays follow-up alert **`Terapkan Komponen ke Seluruh Samsat?`** with **`Tidak, Selesai`** (national catalog only) and **`Ya, Terapkan ke Seluruh Samsat`**.
- Added **`POST /api/pricing/samsat/:id/apply-all`** backed by `dbPricingRepository.applyComponentTariffsToAllSamsatOffices` inside an atomic SQLite `BEGIN ... COMMIT` transaction across all eligible active Samsats (`status_aktif = 1 AND id != '-'`), rejecting inactive components (`400`), duplicate identical applies (`409 ALREADY_APPLIED`), and unauthorized roles (`403`), with `APPLY_COMPONENT_ALL_SAMSAT` audit logging.

---

## 3. Verification Results (Executed After Final Code Edit)

### TypeScript & Production Build
- `npx tsc --noEmit`: **0 errors** across all pricing, Samsat, and component-config frontend files (`HargaDasarSamsat.tsx`, `ComponentConfigDialog.tsx`, `pricingStore.ts`, `hargaDasarHelpers.ts`, `apiPricingProvider.ts`, `pricingRepository.ts`, `types.ts`, `App.tsx`, `NavigationGuardContext.tsx`). *(Pre-existing unrelated errors remain in untouched `BuatOrder.tsx`, `DetailOrderPrintDialog.tsx`, and `messengerTaskAdapter.ts`.)*
- `npm run typecheck:server`: **0 errors** across modified pricing/wilayah backend files (`dbPricingRepository.ts`, `pricingService.ts`, `pricingController.ts`, `pricingRoutes.ts`, `dbWilayahRepository.ts`, `wilayahController.ts`, `wilayahRoutes.ts`, `samsatComponentSync.ts`). *(Pre-existing unrelated error remains in `orderService.ts` line 4016.)*
- `npm run build`: **PASS** (`vite build` `4155` modules -> `dist/`, `build-server.mjs` -> `dist-server/server.mjs`).

### Isolated Automated Test Suites (`node scripts/run-test-isolated.cjs ...`)
All suites ran against temporary `os.tmpdir()` SQLite DBs (**OPDB/Staging/Dev Sandbox untouched**):

| Suite | Result | Notes |
| :--- | :--- | :--- |
| `tests/harga-dasar-samsat-component-config.test.ts` | **PASS (6/6 subtests)** | Verifies simultaneous R4/R2 layout, zero detail switcher, zero internal codes, zero `Konfigurasi Samsat`, `Konfigurasi Komponen` filters, `PATCH /api/pricing/samsat/:id/status` + RBAC `403`, historical preservation, `400 COMPONENT_INACTIVE` on new order, reactivation override restore, 4-field `Tambah Komponen`, `Terapkan Komponen ke Seluruh Samsat?` (`Tidak` vs `Ya` atomic fan-out), `409` duplicate guard, region labels, dual draft dirty guard, and rollback. |
| `tests/harga-dasar-samsat-master-detail.test.ts` | **PASS (20/20)** | All Master-Detail layout, pricing, filter, Edit/Save/Cancel, dirty guard, rollback, race-guard, and RBAC checks passed. |
| `tests/harga-dasar-samsat-add-component.test.ts` | **PASS (3/3)** | Add component persistence, audit log, and Master-Detail row scroll contract passed. |
| `tests/pricing-samsat-final-verification.test.ts` | **PASS (6/6)** | Resolver parity and order snapshot immutability passed. |
| `tests/pricing-samsat-unified-matrix.test.ts` | **PASS (6/6)** | Overrides, revert to standard, reset, and national propagation passed. |
| `tests/pricing-performance-regression.test.ts` | **PASS (4/4)** | Lookup performance and fail-closed wilayah behavior passed. |
| `tests/samsat-tariffs-api.test.ts` | **PASS (1/1)** | Samsat operational tariff CRUD API passed. |
| `tests/samsat-wilayah-unification.test.ts` | **PASS (5/5)** | Wilayah API SSOT without mock fallback passed. |
| `tests/admin-table-standardization.test.ts` | **FAIL (5/6)** | Pre-existing failure only in out-of-scope `FinanceContent.tsx` (`text-[9px]`). |
| `tests/harga-dasar-samsat-vehicle-split.test.ts` | **FAIL (3/4 subtests)** | Subtests 1, 2, 4 passed; pre-existing baseline failure in Subtest 3 (`null !== 45000` at line 297). |

### Isolated Browser Verification (`http://127.0.0.1:4191`)
- Verified end-to-end as `qa-hds-admin@sun89.local` (`0` failed HTTP `>= 400` responses, `0` console errors):
  - **1440x900 (Desktop):** `Daftar Samsat` (`515 Samsat`) + `Konfigurasi Komponen` (zero `Konfigurasi Samsat`); `Bogor` search disambiguated `Kota Bogor · Jawa Barat` and `Kabupaten Bogor · Jawa Barat`; `STANDAR NASIONAL` and specific Samsat headers have no R4/R2 toggle; `Tarif Mobil (R4)` and `Tarif Motor (R2)` display simultaneously under `MUTASI KELUAR` and `MUTASI MASUK` with zero `MK-`/`MM-` codes; deactivated `Legalisir` (`Aktif (28)`, `Nonaktif (1)`) preserving `515 Samsat` then reactivated (`Aktif (29)`, `Rp 0` intact); created `Uji UI Browser Komponen` via 4-field modal (`90000` / `45000`), applied via `Ya, Terapkan ke Seluruh Samsat` (`514` Samsats updated cleanly -> `Rp 90.000` R4 / `Rp 45.000` R2 on `Samsat Aceh Barat Daya`); verified `Edit Tarif` `Batal`, `Simpan Perubahan`, and `Hanya Tarif Khusus` filter.
  - **1280x800 (Laptop):** Zero clipped buttons/controls and zero horizontal overflow (`width <= 1280`).
  - **768x1024 (Tablet):** Side-by-side responsive master-detail panels (`272px` + `436.8px`) and internal table horizontal scroll with zero page-level overflow (`width <= 768`).
  - **390x844 (Mobile):** Mobile list view (`355.2px`), clean detail transition via tapping Samsat showing simultaneous R4/R2 tables and `← Daftar Samsat` back button, dark-mode readable labels, zero horizontal overflow.

---

## 4. Database Integrity & Pre-Existing Out-of-Scope Notes

- **Database Integrity:** Zero schema migrations required; OPDB, Staging, Dev Sandbox, and `main` branch remain untouched.
- **Pre-Existing Out-of-Scope Baseline Items:**
  1. `tests/harga-dasar-samsat-vehicle-split.test.ts` Subtest 3 (`null !== 45000`).
  2. `tests/admin-table-standardization.test.ts` Subtest 5 (`FinanceContent.tsx` `text-[9px]`).
  3. Unrelated TypeScript errors in `BuatOrder.tsx`, `DetailOrderPrintDialog.tsx`, `messengerTaskAdapter.ts`, and `orderService.ts` (line 4016).
