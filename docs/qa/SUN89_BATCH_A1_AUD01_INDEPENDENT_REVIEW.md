# SUN89 — AUD-01 Independent Final Review & Regression Verification

**Tanggal Review:** 2026-11-26  
**Branch:** `main`  
**HEAD:** `f6d0bbcb561846391ff1b8632dbe8508f810143e`  
**Status Review Akhir:** **FAIL — REQUIRES FIX**  
**Referensi Audit / Remediasi:** `docs/qa/SUN89_COMPREHENSIVE_TEST_DATA_AUDIT.md`, `docs/qa/SUN89_BATCH_A1_AUD01_REMEDIATION_REPORT.md`

---

## Ringkasan Keputusan

Secara umum, penghapusan dummy auto-seed di konstruktor `PricingStore`, pemisahan katalog metadata murni ke `masterCatalog.ts` + `seed.ts`, guard `BuatOrder.tsx`, dan status `Belum Dikonfigurasi` pada UI bekerja baik pada skenario DB kosong dan API gagal menyeluruh.

Namun, review independen dan verifikasi browser terisolasi menemukan **1 bug error/stale masking berprioritas tinggi pada partial API failure** (terkonfirmasi langsung di UI `/master-data/biaya-layanan`) dan **1 kegagalan regresi test pada `batch2-order-invoice-cogs-profit-integrity.test.ts` (`C-1`)** yang belum disesuaikan setelah penghapusan auto-seed dummy. Kedua temuan tersebut perlu ditutup sebelum perubahan disetujui untuk commit.

---

## 1. Hasil Review Independen Kode & Git Diff

File yang ditinjau langsung via `git diff` dan sumber:
- `src/domain/pricing/masterCatalog.ts`
- `server/src/database/seed.ts`
- `src/domain/pricing/types.ts`
- `src/data/repositories/pricingRepository.ts`
- `src/data/api/apiPricingProvider.ts`
- `src/app/data/pricingStore.ts`
- `src/app/data/pricingReference.ts`
- `src/app/components/HargaDasarSamsat.tsx`
- `src/app/components/BiayaLayanan.tsx`
- `src/app/components/BuatOrder.tsx`
- 7 file test yang diubah (`pricing.test.ts`, `pricing-samsat-final-verification.test.ts`, `pricing-samsat-unified-matrix.test.ts`, `biaya-layanan-tahap3-datalayer.test.ts`, `biaya-layanan-readonly-header.test.ts`, `buat-order-r4-estimation.test.ts`, `buat-order-r2-estimation.test.ts`) dan `tests/aud01-pricingstore-remediation.test.ts`.

### Temuan Review Independen

1. **[HIGH — Bug Sync / Stale Error Clearing pada Partial API Failure]**  
   **Lokasi:** `src/app/data/pricingStore.ts` baris `511–513` (`refreshSamsatOperationalTariffs`) & `763–764` (`initFromApi`).  
   **Masalah:** Pada `PricingStore.initFromApi()`:
   - Baris `763` menjalankan `this.syncFromRepository({ skipOperationalFetch: true })`, yang mendeteksi error dari `pricingRepository.getError()` (mis. `/api/pricing/services` atau `/api/samsat/offices` gagal HTTP 500) dan menetapkan `this.lastError = ...` serta `this.isDataStale = true`.
   - Tepat di baris `764`, `initFromApi()` menjalankan `await this.refreshSamsatOperationalTariffs()`.
   - Jika endpoint `/api/pricing/samsat-tariffs` mengembalikan HTTP 200 OK `[]`, baris `511–512` mengeksekusi `this.lastError = null; this.isDataStale = false; this.notify();` secara tanpa syarat—**menghapus error/stale state yang berasal dari kegagalan `/pricing/services`, `/pricing/samsat`, atau `/samsat/offices`!**
   - **Terkonfirmasi live di browser (`mode=fail_services_only`):** Banner merah `"Gagal menyinkronkan data biaya layanan"` hanya berkedip sesaat lalu hilang setelah fetch selesai, sehingga kegagalan server tersamarkan sebagai DB kosong (`"Belum ada tarif biaya layanan yang dikonfigurasi"`).
   - **Cakupan Test Sebelumnya:** Tidak tertangkap oleh `tests/aud01-pricingstore-remediation.test.ts` subtest 3 karena mock server subtest 3 me-return HTTP 500 pada `/pricing/services` DAN `/pricing/samsat-tariffs` secara bersamaan.

2. **[MEDIUM — Test Regression Belum Disesuaikan pada Batch 2 COGS Suite]**  
   **Lokasi:** `tests/batch2-order-invoice-cogs-profit-integrity.test.ts` baris `223` (`C-1`).  
   **Masalah:** Subtest `C-1` memanggil `pricingStore.calculateOrderCost({ serviceId: "svc-perp-1th", ... })` pada DB terisolasi yang bersih (0 baris `service_pricing_configs`) tanpa mengonfigurasi layanan uji di DB/store. Sebelum AUD-01 (`f6d0bbc`), subtest ini **PASS** karena konstruktor `PricingStore.seed()` mengisi konfigurasi dummy; setelah AUD-01, subtest ini **FAIL**. Berbeda dengan 6 suite pricing lain yang sudah diperbarui setup test-nya, `batch2-order-invoice-cogs-profit-integrity.test.ts` terlewat.

3. **[LOW / Verifikasi Positif — Area Tanpa Regresi Fungsional]**
   - **Katalog Domain vs Backend (`masterCatalog.ts` vs `seed.ts`):** Sinkron sempurna (29 item: 18 Mutasi Keluar `MK-01..MK-18`, 11 Mutasi Masuk `MM-01..MM-11`). `seed.ts` tidak lagi mengimpor `pricingStore` dan mengisi `biaya_dasar = 0, biaya_dasar_r2 = NULL, is_configured = 0`.
   - **Kontrak API Backend:** Tidak ada breaking change pada endpoint Express `/api/pricing/*` maupun `/api/orders`.
   - **Keamanan Transaksi `BuatOrder`:** Tanpa `ServiceFeeConfig` (`!cfg`), `BuatOrder.tsx` tidak lagi menyuntikkan kurir `Rp 50.000`, `SWDKLLJ 143.000`, atau `Biaya Jasa` baseline estimasi (`250.000`); tombol submit & validasi Step 1/Step 2 memblokir pembuatan order hingga konfigurasi layanan tersedia.
   - **Catatan minor UI:** Saat R4/R2 annual estimator aktif dan `Biaya Layanan` belum dikonfigurasi, input `Nominal OPSEN PKB` tampil disabled bernilai `0` (`Nonaktif Di Master`), sementara teks bantu statis di bawahnya masih menyebut `"SWDKLLJ Pokok Rp 143.000..."`.

---

## 2. Hasil Eksekusi 6 Regression & Startup Suites

Dijalankan terisolasi (`node scripts/run-test-isolated.cjs`) terhadap working tree AUD-01, dibandingkan langsung dengan eksekusi worktree terpisah pada baseline HEAD `f6d0bbcb561846391ff1b8632dbe8508f810143e`:

| # | Nama Suite | Total Subtest | PASS | FAIL | Penyebab Kegagalan | Klasifikasi |
|---|-----------|:---:|:---:|:---:|---|---|
| 1 | `tests/e2e-pricing-order-verification-lifecycle.test.ts` | 7 modul | 7 | 0 | — | PASS |
| 2 | `tests/order-cost-verification-repository-consistency.test.ts` | 12 | 10 | 2 | **Test D:** menyuntikkan item legacy non-katalog `swdkllj-motor` langsung ke map internal `samsatPricing` (`resolveTariff` -> `UNCONFIGURED`); **Test L:** assertion `'UNPAID' !== 'PAID'` | **Pre-existing** *(hasil identik 10/12 PASS pada baseline `f6d0bbc`)* |
| 3 | `tests/estimation-extended.test.ts` | 11 | 11 | 0 | — | PASS |
| 4 | `tests/startup-and-admin-provisioning-hardening.test.ts` | 7 | 7 | 0 | — | PASS *(catatan: file bernama `startup-and-admin-provisioning-hardening.test.ts`, bukan `startup-hardening-zero-demo-seed.test.ts`)* |
| 5 | `tests/buat-order-ui-redirect-regression.test.ts` | 4 | 4 | 0 | — | PASS |
| 6 | `tests/batch2-order-invoice-cogs-profit-integrity.test.ts` | 8 | 5 | 3 | **C-1:** `Konfigurasi Biaya Layanan untuk layanan "perpanjangan-1-tahun" ... tidak ditemukan` (baris `223`); **D-1 & E-1:** `PAYMENT_METHOD_INACTIVE: Transfer CIMB NIAGA`; **D-3:** static assertion `ProfitReconciliationView` | **Campuran:** `D-1 & E-1` dan `D-3` **Pre-existing** *(gagal identik di `f6d0bbc`)*; **`C-1` akibat AUD-01** *(PASS di `f6d0bbc`)* |

---

## 3. Hasil Browser Verification (Terisolasi di `http://localhost:4189`)

Pengujian UI dilakukan pada server review terisolasi (`dist/` + Express + SQLite sementara `%TEMP%\sun89_aud01_browser_sandbox` tanpa menyentuh OPDB, Staging, maupun Dev Sandbox). Kredensial review sintetis (`aud01.reviewer@sun89.local`).

### Kondisi 1 — API Pricing Mengembalikan Array Kosong (`mode=empty`)
- **`GET /api/pricing/samsat`, `/pricing/services`, `/pricing/samsat-tariffs` -> `200 OK []`:**
- **`/master-data/harga-dasar`:** Baris `STANDAR NASIONAL (Mobil)` menampilkan `Belum Dikonfigurasi` pada 29 kolom dan `—` pada baris Samsat (`0 Tarif Khusus`), tanpa harga dummy. *(Catatan rute: URL aplikasi adalah `/master-data/harga-dasar`, `/master-data/harga-dasar-samsat` mengembalikan 404).*
- **`/master-data/biaya-layanan`:** Menampilkan `Belum ada tarif biaya layanan yang dikonfigurasi` (`Total Wilayah 0`, `Rata-rata Biaya Jasa Rp 0`), nol baris dummy.
- **`/order/buat`:** Memilih `Perpanjangan 1 Tahun` (Jakarta Timur) memunculkan banner `Tarif Biaya Layanan Belum Dikonfigurasi`, menonaktifkan default `Rp 50.000` kurir / `143.000` OPSEN PKB (`0`), dan memblokir klik `"Lanjut ke Dokumen & Pembayaran"` pada Step 1 dengan error eksplisit `Tarif Biaya Layanan "Perpanjangan 1 Tahun" di Samsat Jakarta Timur belum dikonfigurasi di Master Data.`

### Kondisi 2 — API Pricing Gagal (`mode=fail` & `mode=fail_services_only`)
- **`mode=fail` (ketiga endpoint `/pricing/*` HTTP 500):**
  - `/master-data/harga-dasar`, `/master-data/biaya-layanan`, dan `/order/buat` menampilkan banner destruktif kegagalan sinkronisasi API beserta tombol `Coba Lagi` / `Muat Ulang`, tanpa angka dummy.
- **`mode=fail_services_only` (`/api/pricing/services` HTTP 500, sedangkan `/api/pricing/samsat` & `/api/pricing/samsat-tariffs` HTTP 200 OK):**
  - **GAGAL:** Pada `/master-data/biaya-layanan`, banner error merah sempat tampil singkat lalu **hilang** setelah request lain selesai, hanya menyisakan empty state `Belum ada tarif biaya layanan yang dikonfigurasi`. Hal ini mengonfirmasi bug penghapusan `lastError` pada `refreshSamsatOperationalTariffs()`.

### Kondisi 3 — API Pricing Memiliki Konfigurasi Valid (`mode=valid`)
- Konfigurasi sintetis (`mutasi-legalisir` = `Rp 50.000`, `Perpanjangan 1 Tahun` = `Jasa Rp 250.000`, `Kurir Rp 50.000`, `SWDKLLJ 143.000`) dimuat penuh tanpa fallback dummy.
- `/master-data/harga-dasar` menampilkan `Legalisir Rp 50.000`.
- `/master-data/biaya-layanan` menampilkan 515 wilayah dengan `Rp 250.000` / `Rp 50.000` / `Rp 300.000`.
- `/order/buat` menghitung `PKB Rp 1.000.000 + SWDKLLJ Rp 143.000 + Jasa Rp 250.000 + Kurir Rp 50.000 = Rp 1.443.000` tanpa banner error dan berhasil membuat order (`POST /api/orders` -> **HTTP 201 Created**, `ORD-1126-001`) di database sandbox browser sementara.

---

## 4. Hasil Verifikasi Database (Read-Only)

| Database | SHA-256 Hash | Jumlah `samsat_pricing` | Nilai `biaya_dasar` & `is_configured` |
|---|---|---|---|
| **OPDB** (`server/data/database.sqlite`) | `32A9DDB324BA077B92059BEC5245E40813D85226E5E1F79E9998EE3360F9FAB8` | `29` baris | `29` baris berstatus `is_configured = 1` dengan nilai `biaya_dasar > 0` (contoh: `mutasi-acak: 40000`, `mutasi-bantuan: 60000`, `mutasi-cek-blokir: 25000`, `mutasi-cek-progresif: 50000`, `mutasi-cetak-fiskal: 25000`; `biaya_dasar_r2 = null`) |
| **Staging** (`%TEMP%\sun89_manual_staging\staging.sqlite`) | `29218D44054400EC1CF2713D6B14B99F8A02059BB8F392363459963C0E36FFCF` | `29` baris | `29` baris `is_configured = 1`, `biaya_dasar > 0` (identik dengan OPDB pada sampel 5 komponen pertama) |
| **Dev Sandbox** (`%TEMP%\sun89_dev_sandbox\isolated_database.sqlite`) | `32A9DDB324BA077B92059BEC5245E40813D85226E5E1F79E9998EE3360F9FAB8` | `29` baris | `29` baris `is_configured = 1`, `biaya_dasar > 0` (identik dengan OPDB) |

> **Catatan Kebijakan Bisnis:** Tarif lama `biaya_dasar > 0` (`is_configured = 1`) pada 29 baris `samsat_pricing` di OPDB, Staging, dan Dev Sandbox **tidak diubah** dan masih **memerlukan keputusan bisnis** tersendiri apakah akan dipertahankan sebagai tarif awal atau di-reset menjadi belum dikonfigurasi sebelum rilis.

---

## 5. Perbandingan TypeScript Baseline vs Working Tree AUD-01

Pembandingan dijalankan identik menggunakan worktree bersih detached HEAD `f6d0bbcb561846391ff1b8632dbe8508f810143e` vs working tree saat ini:

| Check | Baseline HEAD (`f6d0bbc`) | Working Tree AUD-01 | Delta Error Baru |
|---|---|---|---|
| **Server (`npm run typecheck:server`)** | Exit `2` — **1 error**: `server/src/services/orderService.ts(3973,11)` (`"Terjadwal Antar"`) | Exit `2` — **1 error** identik: `server/src/services/orderService.ts(3973,11)` | **0 error baru** |
| **Client (`npx tsc --noEmit`)** | Exit `2` — **18 error** (`14` di `BuatOrder.tsx` baris `2199..2600`, `3` di `DetailOrderPrintDialog.tsx` baris `76,198`, `1` di `messengerTaskAdapter.ts` baris `2372`) | Exit `2` — **18 error** identik (`14` di `BuatOrder.tsx` tergeser ke `2363..2764`, `3` di `DetailOrderPrintDialog.tsx`, `1` di `messengerTaskAdapter.ts`) | **0 error baru** |

---

## 6. Item Perbaikan yang Diperlukan Sebelum Commit (`FAIL — REQUIRES FIX`)

1. **Perbaiki `refreshSamsatOperationalTariffs()` di `src/app/data/pricingStore.ts` (`L511–512`):**  
   Jangan menghapus `this.lastError` dan `this.isDataStale` apabila `pricingRepository.getError?.()` masih menyimpan kegagalan dari `/pricing/samsat`, `/pricing/services`, atau `/samsat/offices` (misalnya hanya membersihkan error bila `!pricingRepository.getError?.()`). Tambahkan juga test skenario partial API failure (`/pricing/services` HTTP 500 + `/pricing/samsat-tariffs` HTTP 200) ke `tests/aud01-pricingstore-remediation.test.ts` dan verifikasi kembali UI browser.
2. **Perbarui test setup `C-1` pada `tests/batch2-order-invoice-cogs-profit-integrity.test.ts`:**  
   Tambahkan setup konfigurasi `perpanjangan-1-tahun` pada DB/store terisolasi sebelum pemanggilan `pricingStore.calculateOrderCost(...)` di baris `223` (tanpa mengubah assertion COGS `>= 678000`) agar suite tersebut tidak mengalami regresi akibat AUD-01.

---

**Keputusan Akhir:** **FAIL — REQUIRES FIX**  
Belum diizinkan commit/push sampai dua item perbaikan di atas diselesaikan dan diverifikasi ulang.
