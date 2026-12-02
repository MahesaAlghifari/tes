# SUN89 — BATCH A1: AUD-01 Remediation Report
## PricingStore Auto-Seed, Silent Dummy Fallback & Unconfigured Tariff Hardening

**Tanggal:** 2026-11-26  
**Branch:** `main`  
**Baseline HEAD:** `f6d0bbcb561846391ff1b8632dbe8508f810143e` (belum ada commit/push baru)  
**Referensi Audit:** `docs/qa/SUN89_COMPREHENSIVE_TEST_DATA_AUDIT.md` (Temuan `AUD-01`)

---

## 1. Ringkasan Eksekutif

Remediasi **AUD-01** telah diselesaikan untuk menghilangkan seluruh mekanisme auto-seed harga dummy di browser (`PricingStore.seed()`), silent fallback ke angka contoh hardcoded (`50000`, `143000`, `STATIC_HARGA_DASAR_MUTASI_*`, default formulir/order), serta ketergantungan backend seeder (`server/src/database/seed.ts`) terhadap browser `pricingStore` singleton.

Seluruh perubahan menjaga keutuhan katalog resmi 29 item komponen Samsat, struktur master wilayah Samsat, formula kalkulasi estimasi (`estimationEngine.ts`), dan tidak mengubah OPDB (`server/data/database.sqlite`), Staging, maupun 29 baris `samsat_pricing` / 7 baris `biaya_layanan` yang sudah ada.

---

## 2. Akar Masalah yang Diperbaiki

1. **`PricingStore` Constructor Auto-Seed Dummy (`src/app/data/pricingStore.ts`)**:
   - Konstruktor sebelumnya memanggil `this.seed()` yang mengisi `nationalPricing` dengan harga hardcoded (`25000..250000`, `isConfigured: true`), ribuan baris dummy `biayaLayananRows` dan `serviceConfigs`, serta mengisi `samsatPricing` untuk seluruh Samsat.
   - Akibatnya, saat database kosong atau API belum sinkron, aplikasi seolah-olah memiliki tarif aktif. Selain itu, pengisian `samsatPricing` pada `syncFromRepository()` dan `resetSamsatOverride()` menyebabkan `resolveEffectiveTariff()` salah mengklasifikasikan tarif standar/reset sebagai `OVERRIDE`.
2. **Sinkronisasi & Penanganan Error API (`src/data/api/apiPricingProvider.ts`, `src/app/data/pricingStore.ts`)**:
   - `syncFromRepository()` hanya memperbarui data ketika `length > 0`, sehingga respons array kosong `[]` tidak membersihkan cache lama/dummy.
   - `ApiPricingProvider.initFromApi()` menelan kegagalan HTTP/jaringan pada `/pricing/services` dan `/samsat/offices` dengan `console.warn` tanpa meneruskan status error/stale.
3. **Silent Dummy Fallback (`src/app/data/pricingReference.ts`, `BiayaLayanan.tsx`, `BuatOrder.tsx`)**:
   - `getHargaDasarItem()` mengembalikan `STATIC_HARGA_DASAR_MUTASI_KELUAR` / `MASUK` ketika `pricingStore.getSamsatPrice()` bernilai `null`.
   - `BuatOrder.tsx` menetapkan default `courierFee = 50000`, `nominalSwdkllj = "143000"`, memakai fallback jasa pada estimator saat `ServiceFeeConfig` (`!cfg`) belum ada, dan memanggil `pricingStore.calculateOrderCost()` saat render tanpa guard sehingga berpotensi melempar error yang tidak tertangani ketika konfigurasi layanan belum ada.
4. **Coupling Backend Seeder ke Browser Store (`server/src/database/seed.ts`)**:
   - `seedMasterData()` mengimpor `pricingStore` dari frontend dan mengisi `samsat_pricing` kosong dengan harga dummy (`is_configured = 1`).

---

## 3. Perubahan Implementasi

### A. Pemisahan Katalog Domain & Backend Seeder
- **[NEW]** `src/domain/pricing/masterCatalog.ts` — Menyimpan `MASTER_PRICING_CATALOG` (29 komponen resmi Mutasi Keluar `MK-01..MK-18` dan Mutasi Masuk `MM-01..MM-11`) sebagai metadata katalog murni tanpa harga rupiah.
- **[MOD]** `server/src/database/seed.ts` — Menghapus `import { pricingStore }`, menggunakan `MASTER_PRICING_CATALOG`, dan saat tabel `samsat_pricing` kosong hanya menyisipkan katalog dengan `biaya_dasar = 0`, `biaya_dasar_r2 = NULL`, `is_configured = 0`, serta `isConfigured: false`.

### B. Data Layer, Provider & Pricing Store
- **[MOD]** `src/domain/pricing/types.ts` — Menambahkan kontrak opsional `hasSynced?(): boolean` pada `IPricingDataProvider`.
- **[MOD]** `src/data/repositories/pricingRepository.ts` — Menambahkan metode `hasSynced()` yang mendelegasikan ke provider.
- **[MOD]** `src/data/api/apiPricingProvider.ts` — Menambahkan `hasSynced()`, mereset `lastError` saat auth di-reset, dan menghentikan silent-swallow error pada `/pricing/services` dan `/samsat/offices` agar error masuk ke `lastError` dan diumumkan melalui `notify()`.
- **[MOD]** `src/app/data/pricingStore.ts`:
  - Mengganti `this.seed()` dengan `this.initializeCatalogOnly()` (menginisialisasi katalog metadata `isConfigured: false`, `basePrice: 0` dan membiarkan `biayaLayananRows`, `serviceConfigs`, `samsatPricing`, `samsatOverrides` kosong sampai data valid diterima).
  - Memperbarui `syncFromRepository()` agar memeriksa `pricingRepository.getError()`, menandai `isDataStale`, dan membersihkan/membangun ulang `nationalPricing`, `serviceConfigs`, dan `biayaLayananRows` secara penuh saat `repoHasSynced === true` (termasuk saat server mengembalikan `[]`), serta tidak menyisipkan nilai default dummy (`50000` / `143000`).
  - Memperbaiki `resetSamsatOverride()` agar menghapus entri dari `samsatPricing` (bukan menuliskan `nationalDefault` yang memicu status `OVERRIDE` palsu).
  - Memperbaiki `getServiceFeeConfig()` dengan menghapus kloning diam-diam antar-Samsat dan injeksi `143000` diam-diam, serta menambahkan `hasConfiguredServiceFee()`.
  - Memperbarui `applyConfigToAllSamsats()` agar me-resolve nama tampilan layanan kanonis walau `biayaLayananRows` awal kosong dan menyinkronkan ulang dari API setelah `batchReplicateServicePricing`.
  - Memperbaiki urutan deklarasi `existing` pada `updateBiayaLayananRow()` (mencegah TS2448 / runtime TDZ error).
- **[MOD]** `src/app/data/pricingReference.ts` — Menghapus harga dummy `STATIC_HARGA_DASAR_MUTASI_*` sehingga `getHargaDasarItem()` mengembalikan `0` saat tarif belum dikonfigurasi, sambil tetap mempertahankan struktur kunci `MUTASI_KELUAR_KEYS` / `MUTASI_MASUK_KEYS` dan `Object.keys(...)`.

### C. Pembaruan UI & Validasi Transaksi
- **[MOD]** `src/app/components/HargaDasarSamsat.tsx` — Menambahkan banner loading & error/stale beserta tombol `Coba Lagi`, serta menampilkan status eksplisit `Belum Dikonfigurasi` pada baris pinned `STANDAR NASIONAL` bila `!item.isConfigured`.
- **[MOD]** `src/app/components/BiayaLayanan.tsx` — Menambahkan banner loading & error/stale beserta tombol `Coba Lagi`, menghapus fallback dummy `500000`/`300000`/`50000`/`143000` pada `handleAddClick()` dan fallback `50000` pada tabel/detector custom, serta memperjelas pesan `EmptyState` saat konfigurasi DB masih kosong.
- **[MOD]** `src/app/components/BuatOrder.tsx`:
  - Menghapus prefill default `nominalSwdkllj: "143000"` dan fallback `courierFee = 50000` saat `ServiceFeeConfig` belum tersedia.
  - Menjaga agar `calculateCost()` tidak melempar crash saat `currentConfig` kosong maupun jatuh kembali ke jasa baseline saat `!cfg`; menghasilkan status eksplisit `hasUnconfiguredServiceFee` / `UNCONFIGURED`.
  - Menampilkan banner error/stale API dan banner `"Tarif Biaya Layanan Belum Dikonfigurasi"` pada Step 1 maupun Ringkasan Biaya Step 2.
  - Memblokir navigasi/submit (`validateStep1Fields()`, `validateOrderForSubmission()`, dan `disabled` pada tombol `Buat Order`) bila data tarif gagal dimuat atau `Biaya Layanan` layanan+Samsat terpilih belum dikonfigurasi.

---

## 4. Dampak terhadap `publicPricingEstimator.ts`

- Pemeriksaan terhadap `server/src/utils/publicPricingEstimator.ts` menunjukkan modul ini menggunakan `SERVICE_CANONICAL_BASELINES` dari `server/src/repositories/dbPricingRepository.ts` (bukan frontend `pricingStore`), sehingga tidak terpengaruh oleh penghapusan `PricingStore.seed()`.
- Sesuai aturan keselamatan batch ini, kebijakan fallback estimasi publik pada `publicPricingEstimator.ts` **tidak diubah** dan dicatat sebagai item terpisah apabila keputusan bisnis mengharuskan endpoint publik ikut menolak atau menandai estimasi saat `service_pricing_configs` kosong.

---

## 5. Penyesuaian & Penambahan Test

- **[NEW]** `tests/aud01-pricingstore-remediation.test.ts` (7/7 subtest PASS):
  1. DB kosong -> `PricingStore` tidak memunculkan harga dummy dan seluruh item berstatus `NOT_CONFIGURED` / `0`.
  2. API mengembalikan `[]` -> cache `biayaLayananRows`, `serviceConfigs`, dan harga Samsat dibersihkan.
  3. API gagal / HTTP 500 pada `/pricing/services` dan `/pricing/samsat-tariffs` -> `getError()` non-null, `isStale() === true`, tanpa fallback dummy.
  4. Harga Samsat `Rp 0` eksplisit (`CONFIGURED_DEFAULT`, `isExplicitZero: true`) vs belum dikonfigurasi (`NOT_CONFIGURED`, `effectivePrice: null`) dibedakan konsisten.
  5. Tarif belum dikonfigurasi diblokir pada `calculateOrderCost()`, guard UI `BuatOrder.tsx`, dan backend order completeness (`isCostVerified: false`, `costCompletenessStatus: "PARTIAL_ESTIMATE"`).
  6. Data DB yang sudah dikonfigurasi tampil identik setelah reload `ApiPricingProvider`.
  7. `seedMasterData()` pada DB bersih mengisi 29 entri katalog dengan `biaya_dasar = 0`, `biaya_dasar_r2 IS NULL`, `is_configured = 0`, dan `seed.ts` tidak mengimpor `pricingStore`.
- **[MOD] Setup test eksisting yang sebelumnya bergantung pada auto-seed dummy konstruktor:**
  - `tests/pricing.test.ts` — Memverifikasi `0` saat belum dikonfigurasi, lalu mengonfigurasi tarif uji pada DB terisolasi sebelum menguji Proxy & override.
  - `tests/pricing-samsat-final-verification.test.ts` — Mengonfigurasi standar nasional item uji melalui `PUT /api/pricing/samsat/:id` sebelum menguji isolasi override dan reset.
  - `tests/pricing-samsat-unified-matrix.test.ts` — Mengonfigurasi tarif nasional awal pada DB terisolasi sebelum subtest override/reset; sekaligus memvalidasi perbaikan bug `resetSamsatOverride` sehingga seluruh 5 subtest lulus (`PASS`).
  - `tests/biaya-layanan-tahap3-datalayer.test.ts` — Memanggil `pricingStore.initFromApi()` dan mengisi konfigurasi awal `Perpanjangan 1 Tahun` melalui `applyConfigToAllSamsats` pada DB terisolasi.
  - `tests/biaya-layanan-readonly-header.test.ts` — Menginisialisasi skema, master katalog, serta replikasi konfigurasi layanan pada DB terisolasi lalu menyinkronkan ke `pricingStore`.
  - `tests/buat-order-r4-estimation.test.ts` & `tests/buat-order-r2-estimation.test.ts` — Mengisi konfigurasi `Perpanjangan 1 Tahun` / `Balik Nama` yang diperlukan subtest isolasi ke DB terisolasi sebelum `calculateOrderCost`.

---

## 6. Hasil Verifikasi Akhir (Setelah Edit Terakhir)

### A. Test Suite Terisolasi (`node scripts/run-test-isolated.cjs`)
Dijalankan setelah edit terakhir (`task-16429`, exit code `0`):
- **Total: 10/10 suite PASS (0 gagal, 100% database isolation)**
  1. `tests/aud01-pricingstore-remediation.test.ts` — **PASS** (7/7 subtest)
  2. `tests/pricing.test.ts` — **PASS** (4/4)
  3. `tests/pricing-samsat-final-verification.test.ts` — **PASS** (6/6)
  4. `tests/pricing-samsat-unified-matrix.test.ts` — **PASS** (5/5)
  5. `tests/biaya-layanan-tahap3-datalayer.test.ts` — **PASS** (3/3)
  6. `tests/biaya-layanan-readonly-header.test.ts` — **PASS** (4/4)
  7. `tests/biaya-layanan-general-rules-estimation.test.ts` — **PASS** (5/5)
  8. `tests/buat-order-r4-estimation.test.ts` — **PASS** (7/7)
  9. `tests/buat-order-r2-estimation.test.ts` — **PASS** (3/3)
  10. `tests/public-pricing-sync.test.ts` — **PASS** (5/5)

*Catatan pengujian tambahan sebelumnya (`task-16402`, sebelum perbaikan dua tipe TS kecil di `pricingStore.ts` & `BuatOrder.tsx`):*
- `tests/e2e-pricing-order-verification-lifecycle.test.ts`: **PASS** (7/7 modul)
- `tests/estimation-extended.test.ts`: **PASS** (11/11)
- `tests/buat-order-ui-redirect-regression.test.ts`: **PASS** (4/4)
- Kegagalan non-AUD-01/pre-existing terobservasi pada suite di luar scope: `tests/order-cost-verification-repository-consistency.test.ts` (`Test D` menyuntikkan item legacy `swdkllj-motor` non-katalog langsung ke map internal `samsatPricing`, dan `Test L` payment assertion `'UNPAID' !== 'PAID'`), serta `tests/batch2-order-invoice-cogs-profit-integrity.test.ts` (`C-1` memanggil `calculateOrderCost` tanpa seed `ServiceFeeConfig` di DB terisolasi, `D-1` `PAYMENT_METHOD_INACTIVE: Transfer CIMB NIAGA`, `D-3` static assertion `ProfitReconciliationView`).

### B. Build & TypeScript Verification
- **`npm run build` (`task-16430`)**: **PASS** (exit code `0`; frontend Vite `dist/` dan backend `dist-server/server.mjs` terkompilasi bersih).
- **`npm run typecheck:server` (`task-16431`)**: **0 error baru** pada file yang diubah; tersisa **1 pre-existing error** di `server/src/services/orderService.ts(3973,11)` (`"Terjadwal Antar"`).
- **`npx tsc --noEmit` (`task-16431`)**: **0 error baru** pada `masterCatalog.ts`, `pricingStore.ts`, `pricingReference.ts`, `apiPricingProvider.ts`, `pricingRepository.ts`, `types.ts`, `HargaDasarSamsat.tsx`, `BiayaLayanan.tsx`, dan baris perubahan di `BuatOrder.tsx`; tersisa **pre-existing errors** pada `BuatOrder.tsx(2363..2764)` (`r4Result`/`r2Result`/`extTemplate` possibly undefined), `DetailOrderPrintDialog.tsx(76,198)`, dan `messengerTaskAdapter.ts(2372)`.

---

## 7. Integritas Database & Status Git

- **OPDB (`server/data/database.sqlite`) SHA-256:**  
  - Sebelum: `32A9DDB324BA077B92059BEC5245E40813D85226E5E1F79E9998EE3360F9FAB8`  
  - Sesudah: `32A9DDB324BA077B92059BEC5245E40813D85226E5E1F79E9998EE3360F9FAB8` (**TIDAK BERUBAH**)
- **Staging (`%TEMP%\sun89_manual_staging\staging.sqlite`) SHA-256:**  
  - Sebelum: `29218D44054400EC1CF2713D6B14B99F8A02059BB8F392363459963C0E36FFCF`  
  - Sesudah: `29218D44054400EC1CF2713D6B14B99F8A02059BB8F392363459963C0E36FFCF` (**TIDAK BERUBAH**)
- **Git status:** Hanya perubahan terlingkup AUD-01 pada working tree (`16` modified files + `masterCatalog.ts` + `aud01-pricingstore-remediation.test.ts` + laporan ini + `SUN89_COMPREHENSIVE_TEST_DATA_AUDIT.md`), **belum ada commit atau push**.
