# SUN89 — Final Git Staging Plan (Read-Only)

**Tanggal:** 2026-11-28  
**Repository:** `D:/Project Sun89Biro Jasa/Be/sun89-birojasa-be`  
**Branch Aktif:** `chore/repository-cleanup`  
**HEAD Commit:** `747fca170e7a2412205d27520dd2efb81f68fd7e`  
**Mode Eksekusi:** **READ-ONLY AUDIT & PLAN** (Zero `git add`, zero `git commit`, zero `git push`, zero modifikasi kode/test/DB/runtime)

---

## 1. Snapshot Kondisi Git Terbaru

Pemeriksaan langsung sebelum penyusunan rencana mengonfirmasi kondisi working tree sama dengan akhir `SUN89_FULL_REGRESSION_AND_FINAL_READINESS_REPORT.md` (tidak ada perubahan baru kecuali pembuatan dokumen rencana ini):

| Metrik Repository | Nilai Aktual (Sebelum Pembuatan Laporan Ini) | Nilai Aktual (Sesudah Pembuatan Laporan Ini) |
| --- | --- | --- |
| **Branch Aktif** | `chore/repository-cleanup` | `chore/repository-cleanup` |
| **HEAD Commit** | `747fca170e7a2412205d27520dd2efb81f68fd7e` | `747fca170e7a2412205d27520dd2efb81f68fd7e` |
| **Staged Files** | `0` | `0` (tidak ada staging tanpa sepengetahuan user) |
| **Modified Files (`M`)** | `48` | `48` |
| **Untracked Files (`??`)** | `48` (`7` `src/`, `14` `tests/`, `27` `docs/qa/`) | `49` (`+1` `docs/qa/SUN89_OPDB_AND_COMMIT_DEPENDENCY_VALIDATION_REPORT.md` dari audit validasi) |
| **Total Kandidat Audit** | `96` file (`69` kode/test + `27` `docs/qa/`) | `97` file (`69` kode/test + `28` `docs/qa/`) |
| **OPDB SHA-256 (`server/data/database.sqlite`)** | `1A32BF462AE31D4B5B4795AD5DC887818378C3A2CB88CE63BB057B7051429EB2` | Identik (tidak tersentuh) |
| **Runtime Lokal (`npm run dev:all`)** | `task-24008` aktif pada `:3000` / `:3001` | Tetap berjalan tanpa gangguan |

> **Catatan Line Ending:** `git config core.autocrlf = true`. Enam file termodifikasi (`server/src/utils/samsatComponentSync.ts`, `src/app/components/DetailOrderPrintDialog.tsx`, `src/app/components/HargaDasarSamsat.tsx`, `src/domain/order/stageCostProjection.ts`, `tests/biaya-layanan-messenger-component-sync.test.ts`, `tests/phase4b-a-payment-profit-integrity.test.ts`) saat ini memakai LF di working copy; saat di-stage, Git akan menormalisasi LF ke CRLF sesuai config lokal.

---

## 2. Matriks File per Kelompok Fitur

> Catatan: Agar total penghitungan tepat **1 file = 1 commit kanonis** (tidak ada double-counting), setiap **Shared File** dicantumkan pada matriks kelompok tempat fitur utamanya berada, disertai penanda `[SHARED]` dan referensi silang ke Bagian 3.

### Kelompok 1 — Payment Methods (`4` file eksklusif; `+3` shared consumers di Kelompok 6 & 7)
| Path Lengkap | Status | Ringkasan Perubahan Aktual | Alasan Masuk Kelompok | Dependensi & Risiko Pemisahan | Aman Commit Bersama? |
| --- | --- | --- | --- | --- | --- |
| `src/app/data/paymentMethodStore.ts` | `M` | Tambah `activeMethodsCache`, dispatch event `sun89_auth_unauthorized` pada HTTP 401, `ensureLoaded()`, `hasSynced()`, handling soft-deactivation (`deactivated`), dan stable bound callbacks di `usePaymentMethods()`. | Store utama Metode Pembayaran (Kategori 3). | Dipakai `FinanceContent.tsx`, `ProfitReconciliationView.tsx`, `BuatOrder.tsx`, `TieredPaymentMethodSelect.tsx`, `FinancePaymentMethodSummary.tsx`. Jika di-commit belakangan, UI pemakai `ensureLoaded`/`error`/`refresh` akan error TypeScript. | **Ya** (Commit 1) |
| `src/app/components/finance/TieredPaymentMethodSelect.tsx` | `M` | Tampilkan error state (`pmError`), tombol retry `Muat Ulang` (`refresh`), dan indikator loading pada dropdown metode pembayaran tanpa fallback dummy. | Komponen pemilih metode pembayaran bertingkat. | Bergantung pada `usePaymentMethods().error` & `refresh` dari `paymentMethodStore.ts`. | **Ya** (Commit 1) |
| `src/app/components/FinancePaymentMethodSummary.tsx` | `M` | Tambah loading/error/retry UI pada `PaymentFilterBar` & `UnifiedProfitInflowSection`. | Filter & ringkasan metode pembayaran di Finance. | Bergantung pada `usePaymentMethods().error` & `refresh` dari `paymentMethodStore.ts`. | **Ya** (Commit 1) |
| `tests/payment-method-unification.test.ts` | `??` | 10 skenario test integrasi/kontrak unifikasi Payment Methods (API, empty state, error 401/500, retry, aktif vs nonaktif, histori snapshot). | Test regresi khusus Payment Methods. | Menguji `paymentMethodStore.ts` dan endpoint `/api/payment-methods`. | **Ya** (Commit 1) |

*(File terkait Payment Methods yang juga menyentuh fitur lain: `src/app/components/FinanceContent.tsx` -> Kelompok 6; `src/app/components/finance/ProfitReconciliationView.tsx` -> Kelompok 6; `src/app/components/BuatOrder.tsx` -> Kelompok 7 — lihat Bagian 3.)*

---

### Kelompok 2 — App Shell, React Hooks, dan Navigation (`7` file eksklusif; `+1` shared di Kelompok 6)
| Path Lengkap | Status | Ringkasan Perubahan Aktual | Alasan Masuk Kelompok | Dependensi & Risiko Pemisahan | Aman Commit Bersama? |
| --- | --- | --- | --- | --- | --- |
| `src/app/App.tsx` | `M` | Pindahkan `biayaServiceCatalog` `useMemo` ke atas early return (fix React Hooks order crash pasca-login), memoize `handleLogout`/`handleNavigate`, ekstrak `HeaderNotificationBell` (`React.memo`), hapus animasi berat `motion.aside`/`AnimatePresence` sidebar, tambah dukungan `navigationGuard.onSave/title/description`. | Shell aplikasi utama & root navigation/hooks safety. | Bergantung pada `NavigationGuardContext.tsx` (`onSave`, `title`, `description`) dan `notificationAdapter.ts`. Jika dipisah sebelum `NavigationGuardContext.tsx`, `tsc` gagal pada properti `onSave`/`title`/`description`. | **Ya** (Commit 2) |
| `src/app/context/NavigationGuardContext.tsx` | `M` | Tambah field opsional `onSave`, `title`, dan `description` pada `NavigationGuardConfig`. | Kontrak context dialog konfirmasi navigasi. | Diimpor langsung oleh `App.tsx` (dan opsional oleh halaman). | **Ya** (Commit 2) |
| `src/app/data/notificationAdapter.ts` | `M` | Tambah memoize `cachedNotifications` / `cachedUnreadCount`, `invalidateCache()`, dan referensi stabil `stableMarkAsRead`/`stableMarkAllAsRead`/`stableClearReadState` pada `useNotifications()`. | Optimasi performa render shell/header & mencegah churn re-render. | Dipakai `HeaderNotificationBell` di `App.tsx`. | **Ya** (Commit 2) |
| `src/app/components/Dashboard.tsx` | `M` | Hapus wrapper `motion.div`, ganti lookup tanggal kalender dengan `Set` `O(1)` (`reminderDateKeys`), batasi daftar reminder awal (`slice(0, 8)` + `showAllReminders`), matikan animasi chart (`isAnimationActive={false}`). | Optimasi performa navigasi Dashboard. | Independen; tidak bergantung pada kelompok lain. | **Ya** (Commit 2) |
| `src/app/components/MasterData.tsx` | `M` | Bungkus `<MasterDataContent>` dengan `<Suspense>` fallback spinner. | Lazy code splitting modul Master Data. | Berpasangan langsung dengan `MasterDataContent.tsx`. | **Ya** (Commit 2) |
| `src/app/components/MasterDataContent.tsx` | `M` | Ubah import 6 sub-tab berat (`BiayaLayanan`, `HargaDasarSamsat`, `MetodePembayaranMaster`, `MasterLayanan`, `WilayahSamsatManager`, `ManajemenPengguna`) menjadi `React.lazy(...)` dan hapus dead state/import. | Lazy loading perpindahan tab Master Data. | Berpasangan dengan `MasterData.tsx`; target path tab sudah ada di `HEAD`. | **Ya** (Commit 2) |
| `tests/app-hooks-consistency.test.ts` | `??` | Static AST/regex audit memastikan seluruh komponen/hook di `src/app` tidak memanggil React Hooks setelah early return / di dalam kondisi, dan `biayaServiceCatalog` di `App.tsx` aman. | Regression guard Rules of Hooks pada App Shell. | Menguji `App.tsx` dan seluruh komponen `src/app/`. | **Ya** (Commit 2) |

*(Shared file yang juga memuat optimasi performa navigasi: `src/app/components/OrderTracking.tsx` -> Kelompok 6; lihat Bagian 3.)*

---

### Kelompok 3 — Harga Dasar Samsat (`20` file, termasuk Shared Core Pricing Repo/Store/Types)
| Path Lengkap | Status | Ringkasan Perubahan Aktual | Alasan Masuk Kelompok | Dependensi & Risiko Pemisahan | Aman Commit Bersama? |
| --- | --- | --- | --- | --- | --- |
| `server/src/database/seed.ts` | `M` | Seed master `samsat_pricing` untuk `"Mobil & Motor"` dengan `biaya_dasar = 0`, `biaya_dasar_r2 = 0`, `is_active = isActive`, `is_active_r2 = isActive`, `is_configured = 0`. | Fondasi schema/seed Harga Dasar R4 & R2. | Prasyarat tes & store Harga Dasar R2/R4 (`harga-dasar-samsat-*`, `active-samsat-*`). | **Ya** (Commit 3) |
| `server/src/repositories/dbWilayahRepository.ts` | `M` | Sertakan kolom/field `jenis_wilayah` (`Kabupaten` \| `Kota`) pada query & mapping `SamsatOfficeRecord`. | Metadata wilayah Kemendagri untuk tabel Harga Dasar Samsat. | Dipakai `SamsatMasterItem` (`src/domain/pricing/types.ts`) dan `formatSamsatRegionParts`. | **Ya** (Commit 3) |
| `server/src/repositories/dbPricingRepository.ts` `[SHARED]` | `M` | Perbaikan flag `isConfigured` (`isUpdatingPrice`), serta propagasi `opsenPkb` R2/R4 saat general config sync. | Repository persistensi Harga Dasar & konfigurasi layanan. | **Shared Kelompok 3 & 4.** Wajib masuk di Commit 3 sebelum UI Harga Dasar (Commit 3) & Biaya Layanan General Rules (Commit 4). | **Ya** (Commit 3) |
| `server/src/services/pricingService.ts` `[SHARED]` | `M` | Tambah `updateSamsatItemStatus`, `applySamsatComponentToAll`, serta `assertNoNewlyEnabledInactiveServiceComponents` (menggunakan `isEligibleActiveSamsatComponent`). | Service layer status aktif & apply-all Harga Dasar Samsat. | Bergantung pada `hargaDasarHelpers.ts`; dipakai `pricingController.ts` dan penegakan komponen aktif Biaya Layanan/Messenger. | **Ya** (Commit 3) |
| `server/src/controllers/pricingController.ts` | `M` | Tambah handler `updateSamsatItemStatus` & `applySamsatComponentToAll`. | Controller endpoint baru Harga Dasar Samsat. | Bergantung pada `pricingService.ts`. | **Ya** (Commit 3) |
| `server/src/routes/pricingRoutes.ts` | `M` | Daftarkan route `PUT /samsat/:id/status` dan `POST /samsat/:id/apply-all`. | Routing REST API Harga Dasar Samsat. | Bergantung pada `pricingController.ts`. | **Ya** (Commit 3) |
| `src/domain/pricing/types.ts` `[SHARED]` | `M` | Tambah `nama_kabupaten_kota`/`jenis_wilayah` di `SamsatMasterItem`, `fromTemplateConfig` di `ResolvedActiveServiceComponent`, field R2 pada `ServiceFeeConfig.opsenPkb`/`swdkllj`, dan kontrak `IPricingDataProvider`. | Kontrak tipe domain pricing lintas Harga Dasar, General Rules, dan Messenger. | Dipakai bersama oleh Kelompok 3, 4, dan 5; wajib di Commit 3. | **Ya** (Commit 3) |
| `src/domain/pricing/pricingResolver.ts` `[SHARED]` | `M` | Tambah `isOpsenEnabledForVehicle` dan `resolveOpsenNominalForVehicle`. | Helper resolver domain pricing per tipe kendaraan. | Dipakai Kelompok 4 (`BiayaLayanan.tsx`, `publicPricingEstimator.ts`) & Kelompok 7 (`BuatOrder.tsx`); aman di Commit 3. | **Ya** (Commit 3) |
| `src/domain/pricing/hargaDasarHelpers.ts` `[SHARED]` | `??` | Helper murni `formatSamsatRegionParts`, `getSamsatSearchableText`, `isMasterComponentActive`, `getNationalPriceForVehicle`, `getNationalActiveForVehicle`, `isEligibleActiveSamsatComponent`, `parseIntegerTariffInput`, draft builders. | Pure helper kanonis Harga Dasar & active component eligibility. | Diimpor oleh `pricingStore.ts`, `pricingService.ts`, `HargaDasarSamsat.tsx`, `HargaDasarGroupedMatrix.tsx`, `ComponentConfigDialog.tsx`, `BiayaLayanan.tsx`, `orderService.ts`, `messengerTaskAdapter.ts`, `MessengerTask.tsx`. Wajib di Commit 3. | **Ya** (Commit 3) |
| `src/data/repositories/pricingRepository.ts` | `M` | Expose `updateSamsatItemStatus` dan `applySamsatComponentToAll`. | Layer abstraksi repository FE pricing. | Bergantung pada `src/domain/pricing/types.ts` dan `apiPricingProvider.ts`. | **Ya** (Commit 3) |
| `src/data/api/apiPricingProvider.ts` | `M` | Implementasi HTTP client `PUT /pricing/samsat/:id/status` dan `POST /pricing/samsat/:id/apply-all`. | Provider API Harga Dasar Samsat. | Bergantung pada `pricingRoutes.ts` (server) & `src/domain/pricing/types.ts`. | **Ya** (Commit 3) |
| `src/app/data/pricingStore.ts` `[SHARED]` | `M` | Sinkronisasi metadata wilayah Kemendagri, `inFlightComponentStatusIds`, `inFlightApplyAllIds`, `updateMasterComponentStatus`, `applyMasterComponentToAllSamsats`, `getActiveMasterPricingItems`, serta dukungan `opsenPkb` R2/R4. | Store pusat pricing FE. | **Shared Kelompok 3, 4, dan 5.** Tidak aman di-split per hunk karena method saling berbagi state internal `PricingStore`. Wajib di Commit 3. | **Ya** (Commit 3) |
| `src/app/components/ProvinsiFilterSelect.tsx` | `M` | Tambah props opsional `triggerSize` dan `resetButtonClassName`. | Komponen filter provinsi dipakai di UI Harga Dasar Samsat. | Dipakai `HargaDasarSamsat.tsx` & `HargaDasarGroupedMatrix.tsx`. | **Ya** (Commit 3) |
| `src/app/components/ComponentConfigDialog.tsx` | `??` | Modal kelola aktivasi/nonaktivasi komponen master Harga Dasar Samsat (`usePricingStore`). | Fitur aktivasi komponen Harga Dasar Samsat. | Bergantung pada `pricingStore.ts` & `hargaDasarHelpers.ts`; dipakai `HargaDasarSamsat.tsx`. | **Ya** (Commit 3) |
| `src/app/components/HargaDasarGroupedMatrix.tsx` | `??` | Mode tampilan Grouped Matrix untuk 515+ Samsat × 29 komponen (R4/R2). | Fitur hybrid view Harga Dasar Samsat. | Bergantung pada `hargaDasarHelpers.ts`, `ProvinsiFilterSelect.tsx`, `src/domain/pricing/types.ts`; dipakai `HargaDasarSamsat.tsx`. | **Ya** (Commit 3) |
| `src/app/components/HargaDasarSamsat.tsx` | `M` | Perombakan lengkap UI Harga Dasar Samsat: mode Master-Detail + Grouped Matrix, inline editing, apply-to-all, dan dialog status komponen. | Halaman utama Harga Dasar Samsat. | Bergantung pada `ComponentConfigDialog.tsx`, `HargaDasarGroupedMatrix.tsx`, `hargaDasarHelpers.ts`, `pricingStore.ts`. | **Ya** (Commit 3) |
| `tests/harga-dasar-samsat-add-component.test.ts` | `M` | Perbarui selector scroll (`scrollIntoView`) sesuai layout baru `HargaDasarSamsat.tsx`. | Test kontrak UI Harga Dasar Samsat. | Harus bersama revisi `HargaDasarSamsat.tsx`. | **Ya** (Commit 3) |
| `tests/harga-dasar-samsat-component-config.test.ts` | `??` | Verifikasi toggle status aktif/nonaktif komponen & apply-all endpoint. | Test integrasi status komponen Harga Dasar. | Menguji `ComponentConfigDialog`, `pricingStore`, dan endpoint `/samsat/:id/status` & `/apply-all`. | **Ya** (Commit 3) |
| `tests/harga-dasar-samsat-hybrid-views.test.ts` | `??` | Verifikasi kontrak 2-view mode (Master-Detail + Grouped Matrix) & dirty-state guard. | Test kontrak Hybrid Views Harga Dasar. | Menguji `HargaDasarSamsat.tsx` + `HargaDasarGroupedMatrix.tsx`. | **Ya** (Commit 3) |
| `tests/harga-dasar-samsat-master-detail.test.ts` | `??` | Verifikasi integrasi Master-Detail, `hargaDasarHelpers`, API, dan region parts. | Test integrasi Master-Detail Harga Dasar. | Menguji seluruh alur Kelompok 3. | **Ya** (Commit 3) |

---

### Kelompok 4 — Biaya Layanan, General Rules, OPSEN, NJKB, dan Mutasi (`15` file, termasuk Shared Helper `buatOrderFormHelpers.ts`)
| Path Lengkap | Status | Ringkasan Perubahan Aktual | Alasan Masuk Kelompok | Dependensi & Risiko Pemisahan | Aman Commit Bersama? |
| --- | --- | --- | --- | --- | --- |
| `src/domain/order/buatOrderFormHelpers.ts` `[SHARED]` | `??` | Helper murni pemformatan angka ribuan (`formatNominalThousands`, `parseNominalDigits`) + helper PKB duration & optional `Biaya Lainnya` (`formatPkbValidityStatus`, `resolveOptionalOtherCost`). | **Shared helper** antara `BiayaLayanan.tsx` + `GeneralEstimationRulesDialog.tsx` (Kelompok 4) dan `BuatOrder.tsx` (Kelompok 7). | **Temuan dependensi kritis:** `BiayaLayanan.tsx:46-49` dan `GeneralEstimationRulesDialog.tsx:41-44` mengimpor langsung dari file ini! Harus masuk di **Commit 4** (sebelum Commit 7) atau build Commit 4 gagal. | **Ya** (Commit 4) |
| `server/src/validators/estimationValidator.ts` | `M` | Validasi field konfigurasi General Rules / OPSEN / NJKB. | Validator backend General Rules. | Berpasangan dengan `estimationEngine.ts` & `src/domain/estimation/types.ts`. | **Ya** (Commit 4) |
| `server/src/utils/publicPricingEstimator.ts` | `M` | Dukungan `njkb`, `freeBbn`, `FIXED_ROUNDING_INCREMENT`, `isOpsenEnabledForVehicle`, dan `resolveOpsenNominalForVehicle` di kalkulator estimasi publik. | Sinkronisasi kalkulator publik dengan General Rules, OPSEN R2/R4, NJKB, dan pembulatan Rp 1.000. | Bergantung pada `pricingResolver.ts` (Commit 3) & `estimationEngine.ts` (Commit 4). | **Ya** (Commit 4) |
| `src/domain/estimation/types.ts` | `M` | Tambah `opsenPkbNominal`, `njkbMutasiMasuk`, `njkbMutasiKeluar` di `EstimationTemplateConfig`. | Kontrak tipe template estimasi. | Dipakai `estimationEngine.ts`, `BiayaLayanan.tsx`, `generalRulesHelpers.ts`, `publicPricingEstimator.ts`. | **Ya** (Commit 4) |
| `src/domain/estimation/templateSanitizer.ts` | `M` | Kunci `kelipatanPembulatan: 1000` saat sanitasi template. | Aturan pembulatan tetap Rp 1.000. | Berpasangan dengan `estimationEngine.ts`. | **Ya** (Commit 4) |
| `src/domain/estimation/estimationEngine.ts` | `M` | Tambah `FIXED_ROUNDING_INCREMENT = 1000`, `roundUpToRp1000`, `calculatePkbPenalty` (menyamakan pipeline `Denda PKB Tertunggak` & `Pajak Baru`), `opsenPkbNominal`, `njkbMutasiMasuk/Keluar`, serta `defaultValue` dinamis untuk aturan Mutasi & BBN. | Core engine perhitungan estimasi, denda, OPSEN, NJKB, dan pembulatan. | Bergantung pada `src/domain/estimation/types.ts`. Dipakai `BiayaLayanan.tsx`, `CalculationExplanationModal.tsx`, `publicPricingEstimator.ts`, dan `BuatOrder.tsx`. | **Ya** (Commit 4) |
| `src/domain/estimation/generalRulesHelpers.ts` | `??` | Helper murni unified R2/R4 General Rules: `GENERAL_PARAMETER_FIELDS`, `mergeVehicleGeneralComponentRows`, `buildUnifiedMutasiRows`, `buildVehicleEstimationSummary`. | Domain helper khusus unified R2/R4 General Rules. | Bergantung pada `hargaDasarHelpers.ts` (Commit 3) & `templateSanitizer.ts`; dipakai `GeneralEstimationRulesDialog.tsx` & `BiayaLayanan.tsx`. | **Ya** (Commit 4) |
| `src/app/components/GeneralEstimationRulesDialog.tsx` | `??` | Dialog 4-tab unified R2 & R4 Aturan Estimasi & Komponen General (`Parameter Rumus`, `Mutasi Masuk`, `Mutasi Keluar`, `Ringkasan`). | Komponen UI utama General Estimation Rules. | Bergantung pada `generalRulesHelpers.ts` & `buatOrderFormHelpers.ts`; dirender oleh `BiayaLayanan.tsx`. | **Ya** (Commit 4) |
| `src/app/components/BiayaLayanan.tsx` | `M` | Integrasi `GeneralEstimationRulesDialog`, pemakaian `getActiveMasterPricingItems`, perbaikan sinkronisasi R2/R4 `OPSEN PKB`, `NJKB Mutasi Masuk/Keluar`, dan revisi UI Biaya Layanan. | Halaman utama Biaya Layanan & General Rules. | Bergantung pada Commit 3 (`pricingStore`, `hargaDasarHelpers`, `ProvinsiFilterSelect`) + file-file Kelompok 4 (`GeneralEstimationRulesDialog`, `buatOrderFormHelpers`, `estimationEngine`). | **Ya** (Commit 4) |
| `src/app/components/estimation/CalculationExplanationModal.tsx` | `M` | Selaraskan formula tampilan penjelasan `Denda PKB Tertunggak` (`calculatePkbPenalty` / `FIXED_ROUNDING_INCREMENT`) dan keterangan `OPSEN PKB` R2/R4 dari General Rules. | Penjelasan rumus di Buat Order / Estimator sesuai aturan Kelompok 4. | Bergantung pada `estimationEngine.ts`. | **Ya** (Commit 4) |
| `tests/biaya-layanan-ui-revision-contracts.test.ts` | `??` | Verifikasi kontrak UI revisi Biaya Layanan. | Test kontrak UI Biaya Layanan. | Menguji `BiayaLayanan.tsx`. | **Ya** (Commit 4) |
| `tests/denda-pkb-tertunggak-calculation.test.ts` | `??` | Verifikasi kalkulasi `Denda PKB Tertunggak` di `estimationEngine.ts` & `CalculationExplanationModal.tsx`. | Test kalkulasi Denda PKB Tertunggak. | Menguji `estimationEngine.ts` + `CalculationExplanationModal.tsx`. | **Ya** (Commit 4) |
| `tests/general-estimation-unified-r2-r4.test.ts` | `??` | Verifikasi unified R2/R4 dialog, helper, dan persistensi SQLite. | Test integrasi unified R2/R4 General Rules. | Menguji `GeneralEstimationRulesDialog`, `generalRulesHelpers`, `BiayaLayanan`. | **Ya** (Commit 4) |
| `tests/general-rules-opsen-components-njkb.test.ts` | `??` | Verifikasi OPSEN R2/R4 independen, toggle komponen, dan NJKB Mutasi Masuk/Keluar. | Test integrasi koreksi OPSEN, komponen & NJKB. | Menguji Kelompok 4 end-to-end. | **Ya** (Commit 4) |
| `tests/opsen-general-rules-and-fixed-rounding.test.ts` | `??` | Verifikasi pembulatan tetap Rp 1.000 & OPSEN PKB 4-tab UI + backend estimator. | Test integrasi fixed rounding & OPSEN. | Menguji Kelompok 4 end-to-end. | **Ya** (Commit 4) |

---

### Kelompok 5 — Messenger Samsat (`11` file)
| Path Lengkap | Status | Ringkasan Perubahan Aktual | Alasan Masuk Kelompok | Dependensi & Risiko Pemisahan | Aman Commit Bersama? |
| --- | --- | --- | --- | --- | --- |
| `src/domain/order/types.ts` `[SHARED]` | `M` | Tambah `fromTemplateConfig` dan `isActualConfirmed` pada `SamsatProcessItem` serta `"Terjadwal Antar"` di `messengerTaskStatus`. | **Shared** tipe domain antara Kelompok 5 (`messengerTaskAdapter.ts`, `orderService.ts`) dan Kelompok 6 (`stageCostProjection.ts`). | **Wajib di Commit 5** (direvisi dari rencana awal Commit 6): `messengerTaskAdapter.ts(3899)` memakai `SamsatProcessItem.fromTemplateConfig`, dan menyertakannya di Commit 5 langsung menghilangkan error `TS2551` serta 2 baseline error `"Terjadwal Antar"`. | **Ya** (Commit 5) |
| `src/domain/estimation/samsatTemplateSync.ts` | `??` | Helper murni sinkronisasi komponen template Aturan Estimasi General -> Messenger Samsat (`extractActiveEstimationTemplateComponents`, `evaluateSamsatComponentValidation`, `resolveMandatoryEstimationBreakdownKeys`). | Shared pure domain helper backend (`samsatComponentSync.ts`, `orderService.ts`) dan frontend (`messengerTaskAdapter.ts`, `MessengerSamsatView.tsx`). | Tidak punya dependensi eksternal; harus di Commit 5 sebelum/bersama konsumennya. | **Ya** (Commit 5) |
| `src/domain/messenger/types.ts` | `M` | Tambah status `"Terjadwal Antar"` serta field `isActualConfirmed` dan `fromTemplateConfig` di `MessengerComponentProgress`. | Kontrak tipe komponen Messenger Samsat. | Dipakai `messengerTaskAdapter.ts`, `MessengerSamsatView.tsx`, `samsatComponentSync.ts`. | **Ya** (Commit 5) |
| `server/src/utils/samsatComponentSync.ts` | `M` | Sinkronisasi komponen layanan aktif + auto-load komponen aktif dari template Aturan Estimasi General per layanan & R2/R4. | Sinkronisasi backend komponen Samsat saat order dibuat/diproses. | Bergantung pada `samsatTemplateSync.ts` & `dbPricingRepository.ts` (Commit 3). | **Ya** (Commit 5) |
| `server/src/services/orderService.ts` `[SHARED]` | `M` | Tambah `assertNoNewInactiveSamsatComponents`, duplicate check, guard `ORDER_LOCKED` saat order selesai/terverifikasi Stage 5, `evaluateSamsatComponentValidation`, serta `allowPruneUnstartedBeforeSamsat`. | **Shared guard** penegakan komponen aktif Harga Dasar (Kelompok 3), completion rules Messenger Samsat (Kelompok 5), dan lock pasca-Stage 5 (Kelompok 6). | Bergantung pada `hargaDasarHelpers.ts` (Commit 3), `src/domain/order/types.ts` (Commit 5), dan `samsatTemplateSync.ts` (Commit 5). Tidak aman partial staging; paling aman commit utuh di Commit 5. | **Ya** (Commit 5) |
| `src/app/data/messengerTaskAdapter.ts` `[SHARED]` | `M` | Tambah `isMessengerActualConfirmed`, `isOrderSamsatLocked`, `hydrateCurrentMapFromMerged`, urutan validasi `matchedMaster` + `isEligibleActiveSamsatComponent` sebelum `isDuplicate` di `addSamsatComponentToOrder`, pemisahan template dari `customCostItems` di `calculateComponentSyncUpdates`, serta async mutations. | Adapter utama Messenger Samsat & sinkronisasi finansial ke order/Stage 5. | Bergantung pada Commit 3 (`hargaDasarHelpers.ts`, `pricingStore.ts`), `src/domain/order/types.ts` (Commit 5), & `samsatTemplateSync.ts`. | **Ya** (Commit 5) |
| `src/app/components/MessengerTask.tsx` | `M` | Filter komponen strictly dari `getActiveMasterPricingItems({ vehicleType })`, hapus state & input form `samsatGeneralNotes` (`Catatan`), tampilkan `"Tarif belum diatur"` jika belum dikonfigurasi. | UI popup/tugas Messenger & Ambil Alih Tugas. | Bergantung pada `hargaDasarHelpers.ts` & `pricingStore.ts` (Commit 3). | **Ya** (Commit 5) |
| `src/app/components/messenger/MessengerSamsatView.tsx` | `M` | Pisahkan bagian `Komponen Estimasi` vs `Biaya Tambahan Aktual`, ringkasan `Estimasi Awal Order` vs `Biaya Tambahan Aktual` vs `Total Biaya Aktual`, konfirmasi/edit harga aktual, proteksi lock Stage 5, hilangkan kode internal. | UI utama Proses Samsat Messenger. | Bergantung pada `samsatTemplateSync.ts`, `messengerTaskAdapter.ts`, `domain/messenger/types.ts`. | **Ya** (Commit 5) |
| `tests/active-samsat-component-sync.test.ts` | `??` | 4 subtest sinkronisasi status aktif/nonaktif komponen, penolakan duplikat vs nonaktif (`addSamsatComponentToOrder`), penghapusan `Catatan`, dan isolasi provider terisolasi. | Test regresi sinkronisasi komponen aktif & Messenger. | Menguji Commit 3 + Commit 5. | **Ya** (Commit 5) |
| `tests/biaya-layanan-messenger-component-sync.test.ts` | `M` | Sesuaikan ekspektasi `fromTemplateConfig` dan tambah Scenario 9 (pemisahan konfirmasi aktual vs estimasi & completion guard). | Test integrasi Biaya Layanan -> Messenger Samsat. | Menguji Commit 4 + Commit 5. | **Ya** (Commit 5) |
| `tests/messenger-samsat-estimation-component-sync.test.ts` | `??` | Test integrasi UI contract, service/vehicle auto-load, office fallback, async actual costs, imutabilitas snapshot estimasi, dan Stage 5 lock. | Test E2E/integrasi Messenger Samsat Estimation Sync. | Menguji Commit 5 menyeluruh. | **Ya** (Commit 5) |

---

### Kelompok 6 — Stage4/Stage5 Finance dan Financial Reconciliation (`8` file)
| Path Lengkap | Status | Ringkasan Perubahan Aktual | Alasan Masuk Kelompok | Dependensi & Risiko Pemisahan | Aman Commit Bersama? |
| --- | --- | --- | --- | --- | --- |
| `src/domain/order/stageCostProjection.ts` | `M` | Hilangkan double-counting komponen estimasi antara `editableBreakdown` & `customCostItems`, terapkan actual overrides terkonfirmasi tanpa mengubah snapshot estimasi awal. | Inti rekonsiliasi finansial Stage 5. | Berpasangan dengan `OrderTracking.tsx`, `src/domain/order/types.ts` (Commit 5), & `messengerTaskAdapter.ts` (Commit 5). | **Ya** (Commit 6) |
| `src/app/data/orderStore.ts` | `M` | Tambah `biayaLainnya` + status verifikasi eksplisit (`costVerificationStatus: "VERIFIED"`, `isDraftEstimate: false`, `isCostVerified: true`) saat `verifyOrderCost` + trigger `financeStore.initFromApi()`. | Sinkronisasi verifikasi biaya Stage 5 ke store & Finance. | Berpasangan dengan `financeStore.ts` dan `OrderTracking.tsx`. | **Ya** (Commit 6) |
| `src/app/data/financeStore.ts` | `M` | Simpan `biayaLainnya` + flag `costVerificationStatus` di `updateInvoiceFromOrder`, hitung `recDirectOutlay = recSamsat + recLainnya`, plus dedup refetch reimbursement (`skipIfRecent`). | Store rekonsiliasi Finance & optimasi fetch reimbursement. | Berpasangan dengan `orderStore.ts`. | **Ya** (Commit 6) |
| `src/app/components/OrderTracking.tsx` `[SHARED]` | `M` | Gunakan `resolveOrderStageCostDisplay(selectedOrder, buildStageMutasiBaseMaps(selectedOrder)).displayTotal` di Stage 5, kirim `undefined` alih-alih `finalBiayaJasa` yang belum diverifikasi di `L2247`, plus lazy-mounting 14 dialog & penggantian `motion.button` -> `<button>`. | **Shared** Stage 5 UI (`stageCostProjection.ts`) & navigasi/performa UI (Kelompok 2). | Bergantung pada `stageCostProjection.ts` (`resolveOrderStageCostDisplay`). Tidak aman di-split jika tanpa audit visual; di-commit utuh di Commit 6 (setelah Commit 2 & 5). | **Ya** (Commit 6) |
| `src/app/components/FinanceContent.tsx` `[SHARED]` | `M` | Delegasi `tab === "profit"` ke `<ProfitReconciliationView />`, plus pembenahan hook `usePaymentMethods` retry & state payout reimbursement. | **Shared** Finance Tab Routing (`ProfitReconciliationView`) & Payment Methods (Kelompok 1). | Bergantung pada `paymentMethodStore.ts` (Commit 1) dan `ProfitReconciliationView.tsx` (Commit 6). | **Ya** (Commit 6) |
| `src/app/components/finance/ProfitReconciliationView.tsx` | `M` | Panggil `ensurePaymentMethodsLoaded()` alih-alih `refreshPaymentMethods()` untuk cegah network refetch berulang. | Rekonsiliasi Profit + pengurangan duplicate fetch metode pembayaran. | Bergantung pada `paymentMethodStore.ts` (`ensureLoaded`, Commit 1). | **Ya** (Commit 6) |
| `tests/e2e-business-financial-reconciliation.test.ts` | `M` | Update `advanceOrderThroughStages` memakai alur resmi `verifyOrderCost` + `finalBiayaSamsat`/`Jasa`/`AntarJemput`/`Lainnya`/`TotalBiaya`. | Test rekonsiliasi finansial E2E Stage 5+. | Menguji Stage 5 & Finance Reconciliation. | **Ya** (Commit 6) |
| `tests/phase4b-a-payment-profit-integrity.test.ts` | `M` | Update transisi Stage 5 -> 6 memakai `approveOrderDocuments` + `verifyOrderCost` resmi. | Test integritas pembayaran & profit Stage 5 -> 6. | Menguji Stage 5 Verification & Profit. | **Ya** (Commit 6) |

---

### Kelompok 7 — Buat Order dan Print (`3` file eksklusif; `+1` shared helper `buatOrderFormHelpers.ts` di Kelompok 4)
| Path Lengkap | Status | Ringkasan Perubahan Aktual | Alasan Masuk Kelompok | Dependensi & Risiko Pemisahan | Aman Commit Bersama? |
| --- | --- | --- | --- | --- | --- |
| `src/app/components/BuatOrder.tsx` `[SHARED]` | `M` | **Gabungan 3 concern:** (1) UI retry/loading `usePaymentMethods`; (2) `isOpsenEnabledForVehicle` / `resolveOpsenNominalForVehicle` + reset manual maps kosong; (3) UI collapsible opsional `Biaya Lainnya` & indikator durasi/masa berlaku PKB (`buatOrderFormHelpers.ts`). | Komponen utama Buat Order. | Bergantung pada Commit 1 (`paymentMethodStore`), Commit 3 (`pricingResolver`), dan Commit 4 (`buatOrderFormHelpers.ts`, `estimationEngine.ts`). Tidak aman di-split dengan `git add -p`. | **Ya** (Commit 7) |
| `src/app/components/DetailOrderPrintDialog.tsx` | `M` | Perbaikan mapping field kanonis `canonicalOrder?.nomorHP` (sebelumnya `.phone`) dan `canonicalOrder?.catatanOrder` (sebelumnya `.catatan`) + fix 3 TS error (`TS2339`). | Dialog cetak Detail Order. | Independen; bebas error TypeScript (`npx tsc --noEmit`). | **Ya** (Commit 7) |
| `tests/buat-order-optional-cost-and-pkb-duration.test.ts` | `??` | Verifikasi helper & kontrak UI Buat Order untuk opsional `Biaya Lainnya` dan durasi PKB. | Test khusus fitur Buat Order baru. | Menguji `buatOrderFormHelpers.ts` & `BuatOrder.tsx`. | **Ya** (Commit 7) |

---

### Kelompok 8 — QA Documentation & Cross-Module Regression Test (`1` E2E test + `27` existing `docs/qa/` + `1` laporan rencana ini = `29` item)

1. **Cross-Module E2E Regression Suite (`1` file):**
   - `tests/e2e-order-finance-audit.test.ts` (`??`) — Menguji lintas modul Order (`BuatOrder`), `OrderTracking` (Stages 1..8, Cost Verification), dan Finance (`Cashback`, `Belum/Kurang Bayar`, `Data Penjualan`, `Kas Kantor`, `Profit`). Wajib dijalankan/di-commit **setelah** Kelompok 1–7 masuk (Commit 8).

2. **QA Documentation — Bersih / Siap Commit Dokumentasi Opsional (`11` file):**
   Bebas dari path workstation `C:/Users/mahes/...` maupun email operasional lokal:
   - `docs/qa/SUN89_ACTIVE_SAMSAT_COMPONENT_SYNCHRONIZATION_REPORT.md` (`??`)
   - `docs/qa/SUN89_BIAYA_LAYANAN_UI_REVISION_REPORT.md` (`??`)
   - `docs/qa/SUN89_GENERAL_RULES_OPSEN_COMPONENTS_NJKB_CORRECTION_REPORT.md` (`??`)
   - `docs/qa/SUN89_HARGA_DASAR_SAMSAT_MASTER_DETAIL_IMPLEMENTATION_REPORT.md` (`??`)
   - `docs/qa/SUN89_MESSENGER_SAMSAT_ESTIMATION_COMPONENT_SYNC_REPORT.md` (`??`)
   - `docs/qa/SUN89_ORDER_FINANCE_DEFECT_REPORT.md` (`??`)
   - `docs/qa/SUN89_ORDER_FINANCE_E2E_TEST_PLAN.md` (`??`)
   - `docs/qa/SUN89_ORDER_FINANCE_TEST_CASES.md` (`??`)
   - `docs/qa/SUN89_ORDER_FINANCE_TEST_DATA_SPEC.md` (`??`)
   - `docs/qa/SUN89_ORDER_FINANCE_TEST_SUMMARY.md` (`??`)
   - `docs/qa/SUN89_PHASE_C_CATEGORY_3_PAYMENT_METHODS_REPORT.md` (`??`)

3. **QA Documentation — Ditahan / Perlu Sanitasi Terlebih Dahulu (`17` file termasuk dokumen ini dan laporan validasi OPDB/commit):**
   Dirinci pada Bagian 5.

---

## 3. Daftar Shared Files & Keputusan Penanganannya

| File Shared | Fitur Terkait dalam Diff | Bisa Partial Staging (`git add -p`)? | Keputusan & Alasan |
| --- | --- | --- | --- |
| `src/domain/order/buatOrderFormHelpers.ts` | Kelompok 4 (`BiayaLayanan.tsx`, `GeneralEstimationRulesDialog.tsx` memakai `formatNominalThousands`/`parseNominalDigits`) & Kelompok 7 (`BuatOrder.tsx` memakai `formatPkbValidityStatus`/`resolveOptionalOtherCost`) | **Tidak** (file baru untracked) | Commit **utuh di Commit 4** sebelum `BiayaLayanan.tsx` & `GeneralEstimationRulesDialog.tsx`, agar Commit 4 langsung lolos `tsc --noEmit` & `npm run build`. |
| `src/domain/order/types.ts` | Kelompok 5 (`messengerTaskAdapter.ts` mengisi `fromTemplateConfig` & `"Terjadwal Antar"`, `orderService.ts` memakai `"Terjadwal Antar"`) & Kelompok 6 (`stageCostProjection.ts` memakai `fromTemplateConfig`/`isActualConfirmed`) | **Tidak perlu** (`3+/1-` non-breaking union & optional fields) | **Dipindahkan ke Commit 5** agar Commit 5 self-contained (mencegah `TS2551` di `messengerTaskAdapter.ts:3899` dan menyelesaikan 2 error `"Terjadwal Antar"`). |
| `src/app/data/pricingStore.ts` | Kelompok 3 (Wilayah Kemendagri, `updateMasterComponentStatus`, `applyMasterComponentToAllSamsats`, `getActiveMasterPricingItems`) + Kelompok 4 (`opsenPkb` R2/R4 sync) + Kelompok 5 (konsumsi `getActiveMasterPricingItems`) | **Tidak aman** (method dan map cache internal saling terkait) | Commit **utuh di Commit 3** (Pondasi Pricing) sebelum Commit 4 & 5. |
| `server/src/repositories/dbPricingRepository.ts` | Kelompok 3 (`isUpdatingPrice`/`isConfigured` fix) + Kelompok 4 (`opsenPkb` R2/R4 propagation) | **Tidak disarankan** (satu class/transaction pipeline) | Commit **utuh di Commit 3** sebelum Commit 4. |
| `server/src/services/pricingService.ts` | Kelompok 3 (`updateSamsatItemStatus`, `applySamsatComponentToAll`) + Kelompok 3/4/5 (`assertNoNewlyEnabledInactiveServiceComponents`) | **Tidak** (satu class service) | Commit **utuh di Commit 3** bersama controller & routes-nya. |
| `src/domain/pricing/types.ts` & `src/domain/pricing/pricingResolver.ts` & `src/domain/pricing/hargaDasarHelpers.ts` | Kelompok 3, 4, dan 5 | **Tidak perlu** (interface & pure functions non-breaking) | Commit **utuh di Commit 3** sebagai kontrak domain bersama. |
| `server/src/services/orderService.ts` | Kelompok 3/5 (`assertNoNewInactiveSamsatComponents`, duplicate check) + Kelompok 5 (`evaluateSamsatComponentValidation`, `allowPruneUnstartedBeforeSamsat`) + Kelompok 5/6 (`ORDER_LOCKED` pasca-Stage 5) | **Tidak aman** (hunk `updateOrder` & `createOrder` saling bergantung) | Commit **utuh di Commit 5** (Messenger Samsat) setelah Commit 3 & 4. |
| `src/app/data/messengerTaskAdapter.ts` | Kelompok 3/5 (`isEligibleActiveSamsatComponent`, `getMasterSamsatComponents`) + Kelompok 5 (`samsatTemplateSync`, `isMessengerActualConfirmed`, `addSamsatComponentToOrder`) + Kelompok 6 (`isOrderSamsatLocked`, `calculateComponentSyncUpdates`) | **Tidak aman** (satu flow mutasi komponen & sinkronisasi order) | Commit **utuh di Commit 5** bersama UI Messenger Samsat. |
| `src/app/components/FinanceContent.tsx` | Kelompok 1 (`usePaymentMethods` retry UI & payout method state) + Kelompok 6 (`tab === "profit"` ke `<ProfitReconciliationView />`) | **Tidak aman** (refactor `FinanceLegacyTabsContent` membungkus seluruh JSX & hook komponen) | Commit **utuh di Commit 6** setelah Commit 1 (`paymentMethodStore.ts`). |
| `src/app/components/OrderTracking.tsx` | Kelompok 2 (ganti `motion.button`, lazy-mount 14 dialog, guard `setOrderAttachedDocs`) + Kelompok 6 (`resolveOrderStageCostDisplay` total Stage 5, argumen `undefined` di `L2247`) | **Risiko tinggi** (file >8.400 baris; wrapper `<>...</>` modal mencakup dialog Stage 5/6/7) | Commit **utuh di Commit 6** setelah Commit 2 & Commit 5 (`stageCostProjection.ts`). |
| `src/app/data/financeStore.ts` | Kelompok 2/6 (dedup fetch reimbursement `skipIfRecent`) + Kelompok 6 (`biayaLainnya`, `costVerificationStatus`, `recDirectOutlay`) | **Tidak perlu** (perubahan sangat kecil `37+/6-` & terpusat di Finance) | Commit **utuh di Commit 6**. |
| `src/app/components/BuatOrder.tsx` | Kelompok 1 (`usePaymentMethods` loading/error/refresh) + Kelompok 4 (`isOpsenEnabledForVehicle`/`resolveOpsenNominalForVehicle`, blank manual maps) + Kelompok 7 (collapsible `Biaya Lainnya` & PKB validity pill) | **Tidak aman** (state, `useMemo`, dan JSX form terjalin di komponen yang sama) | Commit **utuh di Commit 7** setelah Commit 1 & Commit 4. |

---

## 4. Urutan Commit yang Direkomendasikan (8 Commit Sekuensial)

> **Prinsip urutan:** Setiap commit dari #1 hingga #8 harus dapat lolos `npx tsc --noEmit` & `npm run typecheck:server` secara bertahap tanpa broken import ke file dari commit sesudahnya.

### Commit 1 — `fix(finance): harden paymentMethodStore active cache, 401/error retry UI, and Category 3 unification` (`4` file)
- **Daftar path lengkap:**
  - `src/app/data/paymentMethodStore.ts`
  - `src/app/components/finance/TieredPaymentMethodSelect.tsx`
  - `src/app/components/FinancePaymentMethodSummary.tsx`
  - `tests/payment-method-unification.test.ts`
- **Tujuan & ruang lingkup:** Menyatukan sumber data metode pembayaran dari DB, menghilangkan silent fallback dummy, menyediakan error/retry UI di dropdown/filter Finance, dan menambah cache stabil + `ensureLoaded()`.
- **Dependensi commit sebelumnya:** Tidak ada (root baseline `HEAD`).
- **Tes minimum sebelum commit:**
  - `node scripts/run-test-isolated.cjs tests/payment-method-unification.test.ts`
  - `npx tsc --noEmit`

### Commit 2 — `perf(app-shell): fix post-login React Hooks order, lazy-load MasterData tabs, and reduce navigation re-renders` (`7` file)
- **Daftar path lengkap:**
  - `src/app/App.tsx`
  - `src/app/context/NavigationGuardContext.tsx`
  - `src/app/data/notificationAdapter.ts`
  - `src/app/components/Dashboard.tsx`
  - `src/app/components/MasterData.tsx`
  - `src/app/components/MasterDataContent.tsx`
  - `tests/app-hooks-consistency.test.ts`
- **Tujuan & ruang lingkup:** Memperbaiki urutan hook `biayaServiceCatalog` di `App.tsx`, memoize callback/notifikasi, mendukung `onSave` di `NavigationGuard`, menghapus animasi `motion` berat di sidebar/dashboard, serta lazy-load tab Master Data.
- **Dependensi commit sebelumnya:** Independen dari Commit 1 (aman langsung setelah Commit 1).
- **Tes minimum sebelum commit:**
  - `node scripts/run-test-isolated.cjs tests/app-hooks-consistency.test.ts`
  - `npx tsc --noEmit`

### Commit 3 — `feat(pricing): implement Harga Dasar Samsat hybrid views, component status toggle, apply-all, and R2/R4 pricing core` (`20` file)
- **Daftar path lengkap:**
  - `server/src/database/seed.ts`
  - `server/src/repositories/dbWilayahRepository.ts`
  - `server/src/repositories/dbPricingRepository.ts`
  - `server/src/services/pricingService.ts`
  - `server/src/controllers/pricingController.ts`
  - `server/src/routes/pricingRoutes.ts`
  - `src/domain/pricing/types.ts`
  - `src/domain/pricing/pricingResolver.ts`
  - `src/domain/pricing/hargaDasarHelpers.ts`
  - `src/data/repositories/pricingRepository.ts`
  - `src/data/api/apiPricingProvider.ts`
  - `src/app/data/pricingStore.ts`
  - `src/app/components/ProvinsiFilterSelect.tsx`
  - `src/app/components/ComponentConfigDialog.tsx`
  - `src/app/components/HargaDasarGroupedMatrix.tsx`
  - `src/app/components/HargaDasarSamsat.tsx`
  - `tests/harga-dasar-samsat-add-component.test.ts`
  - `tests/harga-dasar-samsat-component-config.test.ts`
  - `tests/harga-dasar-samsat-hybrid-views.test.ts`
  - `tests/harga-dasar-samsat-master-detail.test.ts`
- **Tujuan & ruang lingkup:** Menyelesaikan fitur Harga Dasar Samsat (Master-Detail + Grouped Matrix, filter provinsi Kemendagri, status aktif/nonaktif komponen, Terapkan ke Semua Samsat, R2/R4 national seed, serta pondasi `pricingStore` & `dbPricingRepository`).
- **Dependensi commit sebelumnya:** Commit 2 (test `harga-dasar-samsat-add-component` memverifikasi `<Toaster` di `App.tsx`).
- **Tes minimum sebelum commit:**
  - `node scripts/run-test-isolated.cjs tests/harga-dasar-samsat-add-component.test.ts tests/harga-dasar-samsat-component-config.test.ts tests/harga-dasar-samsat-hybrid-views.test.ts tests/harga-dasar-samsat-master-detail.test.ts`
  - `npx tsc --noEmit && npm run typecheck:server`

### Commit 4 — `feat(estimation): unify R2/R4 General Rules, OPSEN PKB, NJKB, fixed Rp 1.000 rounding, and Denda PKB Tertunggak` (`15` file)
- **Daftar path lengkap:**
  - `src/domain/order/buatOrderFormHelpers.ts` *(shared helper diimpor oleh `BiayaLayanan.tsx` & `GeneralEstimationRulesDialog.tsx`)*
  - `server/src/validators/estimationValidator.ts`
  - `server/src/utils/publicPricingEstimator.ts`
  - `src/domain/estimation/types.ts`
  - `src/domain/estimation/templateSanitizer.ts`
  - `src/domain/estimation/estimationEngine.ts`
  - `src/domain/estimation/generalRulesHelpers.ts`
  - `src/app/components/GeneralEstimationRulesDialog.tsx`
  - `src/app/components/BiayaLayanan.tsx`
  - `src/app/components/estimation/CalculationExplanationModal.tsx`
  - `tests/biaya-layanan-ui-revision-contracts.test.ts`
  - `tests/denda-pkb-tertunggak-calculation.test.ts`
  - `tests/general-estimation-unified-r2-r4.test.ts`
  - `tests/general-rules-opsen-components-njkb.test.ts`
  - `tests/opsen-general-rules-and-fixed-rounding.test.ts`
- **Tujuan & ruang lingkup:** Menyatukan UI 4-tab Aturan Estimasi & Komponen General R2/R4, memisahkan konfigurasi `OPSEN PKB` & `NJKB Mutasi Masuk/Keluar` per kendaraan, mengunci pembulatan Rp 1.000, menyamakan kalkulasi `Denda PKB Tertunggak`, dan merevisi UI `BiayaLayanan`.
- **Dependensi commit sebelumnya:** Commit 3 (`pricingStore`, `pricingResolver`, `hargaDasarHelpers`, `dbPricingRepository`, `ProvinsiFilterSelect`).
- **Tes minimum sebelum commit:**
  - `node scripts/run-test-isolated.cjs tests/biaya-layanan-ui-revision-contracts.test.ts tests/denda-pkb-tertunggak-calculation.test.ts tests/general-estimation-unified-r2-r4.test.ts tests/general-rules-opsen-components-njkb.test.ts tests/opsen-general-rules-and-fixed-rounding.test.ts`
  - `npx tsc --noEmit && npm run typecheck:server`

### Commit 5 — `feat(messenger): synchronize active Samsat & General Rules components, actual cost confirmation, and validation order` (`11` file)
- **Daftar path lengkap:**
  - `src/domain/order/types.ts` *(dipindahkan dari Commit 6 sesuai validasi dependensi agar `SamsatProcessItem.fromTemplateConfig` & `"Terjadwal Antar"` tersedia saat Commit 5)*
  - `src/domain/estimation/samsatTemplateSync.ts`
  - `src/domain/messenger/types.ts`
  - `server/src/utils/samsatComponentSync.ts`
  - `server/src/services/orderService.ts`
  - `src/app/data/messengerTaskAdapter.ts`
  - `src/app/components/MessengerTask.tsx`
  - `src/app/components/messenger/MessengerSamsatView.tsx`
  - `tests/active-samsat-component-sync.test.ts`
  - `tests/biaya-layanan-messenger-component-sync.test.ts`
  - `tests/messenger-samsat-estimation-component-sync.test.ts`
- **Tujuan & ruang lingkup:** Memisahkan `Komponen Estimasi` vs `Biaya Tambahan Aktual` di Messenger Samsat, menegakkan komponen aktif Harga Dasar di backend/adapter/UI, memperbaiki urutan validasi komponen nonaktif sebelum cek duplikat (`addSamsatComponentToOrder`) + hapus guard ganda, menyertakan kontrak `src/domain/order/types.ts` (`fromTemplateConfig`, `isActualConfirmed`, `"Terjadwal Antar"`), dan menghapus form `Catatan` pada popup Ambil Alih.
- **Dependensi commit sebelumnya:** Commit 3 (`hargaDasarHelpers`, `pricingStore`, `pricingService`) & Commit 4 (`BiayaLayanan` + `GeneralEstimationRulesDialog`); `src/domain/order/types.ts` dibundel langsung di Commit 5 sehingga zero error `TS2551` & zero error `"Terjadwal Antar"`.
- **Tes minimum sebelum commit:**
  - `node scripts/run-test-isolated.cjs tests/active-samsat-component-sync.test.ts tests/biaya-layanan-messenger-component-sync.test.ts tests/messenger-samsat-estimation-component-sync.test.ts`
  - `npx tsc --noEmit && npm run typecheck:server`

### Commit 6 — `fix(stage5-finance): prevent Stage 5 component double-counting, preserve snapshot immutability, and align Finance reconciliation` (`8` file)
- **Daftar path lengkap:**
  - `src/domain/order/stageCostProjection.ts`
  - `src/app/data/orderStore.ts`
  - `src/app/data/financeStore.ts`
  - `src/app/components/OrderTracking.tsx`
  - `src/app/components/FinanceContent.tsx`
  - `src/app/components/finance/ProfitReconciliationView.tsx`
  - `tests/e2e-business-financial-reconciliation.test.ts`
  - `tests/phase4b-a-payment-profit-integrity.test.ts`
- **Tujuan & ruang lingkup:** Menjaga rekonsiliasi biaya Stage 5 (`editableBreakdown` vs `customCostItems`), menyinkronkan `biayaLainnya` & status `VERIFIED` ke `FinanceStore`, merutekan tab Profit ke `ProfitReconciliationView`, mengurangi refetch duplicate metode pembayaran & reimbursement, dan membungkus modal `OrderTracking` agar lazy-mounted.
- **Dependensi commit sebelumnya:** Commit 1 (`paymentMethodStore`), Commit 2 (`App Shell`), dan Commit 5 (`src/domain/order/types.ts`, `messengerTaskAdapter`, `orderService`).
- **Tes minimum sebelum commit:**
  - `node scripts/run-test-isolated.cjs tests/order-cost-verification-invoice-guard.test.ts tests/e2e-business-financial-reconciliation.test.ts tests/phase4b-a-payment-profit-integrity.test.ts`
  - `npx tsc --noEmit && npm run typecheck:server`

### Commit 7 — `feat(order): add collapsible optional Biaya Lainnya, PKB validity indicator, and fix print field mapping` (`3` file)
- **Daftar path lengkap:**
  - `src/app/components/BuatOrder.tsx`
  - `src/app/components/DetailOrderPrintDialog.tsx`
  - `tests/buat-order-optional-cost-and-pkb-duration.test.ts`
- **Tujuan & ruang lingkup:** Menyelesaikan revisi `BuatOrder` (opsional `Biaya Lainnya`, durasi PKB dari `buatOrderFormHelpers`, error/retry `usePaymentMethods`, dan `OPSEN` per kendaraan) serta memperbaiki tampilan `nomorHP` dan `catatanOrder` pada cetak Detail Order (plus penghapusan 17 error TypeScript pada kedua file).
- **Dependensi commit sebelumnya:** Commit 1 (`paymentMethodStore`), Commit 3 (`pricingResolver`), dan Commit 4 (`buatOrderFormHelpers.ts`, `estimationEngine.ts`).
- **Tes minimum sebelum commit:**
  - `node scripts/run-test-isolated.cjs tests/buat-order-optional-cost-and-pkb-duration.test.ts`
  - `npx tsc --noEmit && npm run build`

### Commit 8 — `test(qa): add cross-module Order-Finance E2E audit suite and curated QA documentation` (`1` test + opsional `11` docs bersih)
- **Daftar path lengkap wajib di commit ini:**
  - `tests/e2e-order-finance-audit.test.ts`
- **Opsional (jika user memutuskan menyertakan dokumentasi QA yang sudah bersih ke branch):**
  - `11` file `docs/qa/*` yang bebas path lokal workstation (`SUN89_ACTIVE_SAMSAT_COMPONENT_SYNCHRONIZATION_REPORT.md`, `SUN89_BIAYA_LAYANAN_UI_REVISION_REPORT.md`, `SUN89_GENERAL_RULES_OPSEN_COMPONENTS_NJKB_CORRECTION_REPORT.md`, `SUN89_HARGA_DASAR_SAMSAT_MASTER_DETAIL_IMPLEMENTATION_REPORT.md`, `SUN89_MESSENGER_SAMSAT_ESTIMATION_COMPONENT_SYNC_REPORT.md`, `SUN89_ORDER_FINANCE_DEFECT_REPORT.md`, `SUN89_ORDER_FINANCE_E2E_TEST_PLAN.md`, `SUN89_ORDER_FINANCE_TEST_CASES.md`, `SUN89_ORDER_FINANCE_TEST_DATA_SPEC.md`, `SUN89_ORDER_FINANCE_TEST_SUMMARY.md`, `SUN89_PHASE_C_CATEGORY_3_PAYMENT_METHODS_REPORT.md`).
- **Dependensi commit sebelumnya:** Commit 1 s.d. Commit 7 (`e2e-order-finance-audit.test.ts` menguji `BuatOrder`, `OrderTracking`, dan `Finance`).
- **Tes minimum sebelum commit:**
  - `node scripts/run-test-isolated.cjs tests/e2e-order-finance-audit.test.ts`
  - `npx tsc --noEmit && npm run typecheck:server && npm run build`

---

## 5. Daftar File yang Harus Ditahan (Do Not Stage Yet)

### A. Wajib Ditahan (Jangan Di-Commit ke Branch)
1. **`docs/qa/SUN89_OPDB_LOCAL_RUNTIME_STARTUP_REPORT.md`** (`??`)
   - **Alasan:** Memuat alamat email akun operasional lokal nyata (`mahesaalghifari@sunbirojasa.id`), hash/ukuran OPDB lokal (`server/data/database.sqlite`, `-wal`, `-shm`), jumlah record OPDB, serta path lokal workstation (`D:\Project Sun89Biro Jasa\...` dan `C:/Users/mahes/.gemini/...`).
2. **`docs/qa/SUN89_HARGA_DASAR_SAMSAT_TABLE_UX_EXPLORATION.md`** (`??`)
   - **Alasan:** Dokumen eksplorasi/proposal UX pra-implementasi dan memuat link lokal ke artifact eksternal (`C:/Users/mahes/.gemini/.../harga_dasar_ux_prototypes.html`).

### B. Ditahan untuk Pemeriksaan / Sanitasi Manual sebelum Commit Dokumentasi (`15` file termasuk dokumen ini)
1. **Laporan QA berisi path bukti screenshot workstation lokal (`C:/Users/mahes/.gemini/...`) atau catatan CORS lokal (`10` file):**
   - `docs/qa/SUN89_BUAT_ORDER_OPTIONAL_COST_AND_PKB_DURATION_REPORT.md`
   - `docs/qa/SUN89_DENDA_PKB_TERTUNGGAK_CALCULATION_FIX_REPORT.md`
   - `docs/qa/SUN89_GENERAL_ESTIMATION_UNIFIED_R2_R4_UI_REPORT.md`
   - `docs/qa/SUN89_HARGA_DASAR_SAMSAT_FULL_REVISION_REPORT.md`
   - `docs/qa/SUN89_HARGA_DASAR_SAMSAT_UI_UX_REPORT.md`
   - `docs/qa/SUN89_MESSENGER_STAGE5_INTEGRATION_AUDIT_REPORT.md` *(catatan lokal CORS `127.0.0.1:4191` & verifikasi QA lokal)*
   - `docs/qa/SUN89_NAVIGATION_PERFORMANCE_AUDIT_REPORT.md`
   - `docs/qa/SUN89_OPSEN_GENERAL_RULES_AND_FIXED_ROUNDING_REPORT.md`
   - `docs/qa/SUN89_ORDER_FINANCE_TEST_EXECUTION_REPORT.md`
   - `docs/qa/SUN89_POST_LOGIN_HOOK_ORDER_FIX_REPORT.md`
   - **Rekomendasi:** Tahan atau hapus/relatifkan path `C:/Users/mahes/...` sebelum dimasukkan ke repository bersama.
2. **Meta-laporan audit/review sesi kerja (`5` file):**
   - `docs/qa/SUN89_FINAL_REPOSITORY_REVIEW_REPORT.md`
   - `docs/qa/SUN89_ACTIVE_SAMSAT_REGRESSION_FIX_REPORT.md`
   - `docs/qa/SUN89_FULL_REGRESSION_AND_FINAL_READINESS_REPORT.md`
   - `docs/qa/SUN89_FINAL_GIT_STAGING_PLAN.md` *(rencana ini sendiri)*
   - `docs/qa/SUN89_OPDB_AND_COMMIT_DEPENDENCY_VALIDATION_REPORT.md` *(audit validasi OPDB & dependensi commit)*
   - **Rekomendasi:** Tahan dari branch produksi/PR atau arsipkan terpisah sesuai kebijakan dokumentasi tim.

### C. File Terproteksi / Ter-Ignore yang Tidak Pernah Boleh Masuk Commit
- `server/data/database.sqlite`, `*-wal`, `*-shm`, `server/backups/`, `backups/`, `server/uploads/*`, `uploads/*`, `e2e/.auth-cache.json`, `dist/`, `dist-server/`, `.env*`, dan file sementara di `os.tmpdir()` (`sun89_dev_sandbox`, `sun89_test_run_*`). Semuanya terverifikasi ter-ignore oleh `.gitignore` dan `0` muncul di `git status --short`.

---

## 6. Risiko dan Catatan Dependensi

1. **Dependensi Lintas Commit (`buatOrderFormHelpers.ts` & `src/domain/order/types.ts`):**
   - Walaupun dibuat untuk fitur `Buat Order` (Kelompok 7), `src/domain/order/buatOrderFormHelpers.ts` juga diimpor oleh `BiayaLayanan.tsx` dan `GeneralEstimationRulesDialog.tsx` (Kelompok 4). Memindahkannya ke Commit 4 wajib dilakukan agar setiap commit kompilasi mandiri.
   - Berdasarkan validasi simulasi sekuensial di `SUN89_OPDB_AND_COMMIT_DEPENDENCY_VALIDATION_REPORT.md`, `src/domain/order/types.ts` dipakai langsung oleh `messengerTaskAdapter.ts(3899)` (`SamsatProcessItem.fromTemplateConfig`) dan `orderService.ts` (`"Terjadwal Antar"`), sehingga wajib ditempatkan di **Commit 5** (`11` file) bukan Commit 6 (`8` file).
2. **Ketergantungan Backend <-> Frontend di Commit 3, 4, 5:**
   - Commit 3 menyatukan `server/` + `src/domain/pricing/` + `src/app/data/pricingStore.ts` + UI Harga Dasar Samsat agar endpoint `/samsat/:id/status` dan `/samsat/:id/apply-all` tidak terpisah dari caller API-nya (`apiPricingProvider.ts`).
   - Commit 5 menyatukan `server/src/services/orderService.ts` + `samsatComponentSync.ts` + `messengerTaskAdapter.ts` + `MessengerSamsatView.tsx` + `MessengerTask.tsx` agar aturan `Komponen Estimasi` vs `Biaya Tambahan Aktual` & guard komponen nonaktif selaras di frontend dan backend dalam satu commit.
3. **Hutang 73 Legacy Test Suite & 3 Operational Suites (Belum Selesai):**
   - Rencana staging ini **tidak** menganggap 73 kegagalan test legacy (`10` unit + `63` integrasi pada file `CLEAN_BASELINE`, plus `3` `--operational` suites) telah terselesaikan. Sebagaimana didokumentasikan dalam `SUN89_FULL_REGRESSION_AND_FINAL_READINESS_REPORT.md`, kegagalan tersebut berasal dari perubahan fixture `seed-demo.ts`, penegakan guard keamanan/payment baru, private-field tests, serta kontrak UI lama, dan memerlukan sprint cleanup test baseline terpisah setelah commit fitur ini mendarat.
4. **Larangan `git add .` / `git add -A`:**
   - Selalu gunakan path eksplisit per commit agar `docs/qa/` yang ditahan tidak ikut ter-stage.
5. **Peringatan CRLF/LF:**
   - Saat men-stage 6 file ber-LF (`samsatComponentSync.ts`, `DetailOrderPrintDialog.tsx`, `HargaDasarSamsat.tsx`, `stageCostProjection.ts`, `biaya-layanan-messenger-component-sync.test.ts`, `phase4b-a-payment-profit-integrity.test.ts`), verifikasi `git diff --cached --stat` agar hanya perubahan fungsional yang masuk.

---

## 7. Pernyataan Eksplisit Read-Only

Selama penyusunan `docs/qa/SUN89_FINAL_GIT_STAGING_PLAN.md`:
- **ZERO `git add`** dijalankan.
- **ZERO `git commit`** dijalankan.
- **ZERO `git push`** dijalankan.
- **ZERO `git reset`, `checkout`, `stash`, `clean`, maupun `revert`** dijalankan.
- **ZERO perubahan** pada kode sumber (`src/`, `server/`), test (`tests/`), konfigurasi, database (`OPDB` / `Dev Sandbox` / `Staging`), maupun laporan QA sebelumnya.
- Runtime lokal `npm run dev:all` (`task-24008`) tetap aktif tanpa dihentikan atau di-restart.

**Menunggu persetujuan user sebelum menjalankan perintah Git apa pun.**
