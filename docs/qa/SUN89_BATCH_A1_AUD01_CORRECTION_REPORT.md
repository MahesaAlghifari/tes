# SUN89 — BATCH A1: AUD-01 Correction & Re-Verification Report

**Tanggal:** 2026-11-26  
**Branch / Baseline HEAD:** `main` @ `f6d0bbcb561846391ff1b8632dbe8508f810143e` (working tree, belum di-commit/push)  
**Referensi Audit:** `docs/qa/SUN89_BATCH_A1_AUD01_INDEPENDENT_REVIEW.md`  
**Keputusan Akhir:** **PASS (AUD-01 Scope Resolved; 0 AUD-01 Regressions, 0 New TypeScript Errors)**

> **Catatan Kejujuran Verifikasi:** Seluruh temuan khusus AUD-01 (Temuan 1 dan Temuan 2), 10/10 suite pricing & AUD-01, subtest `C-1`, build frontend/backend, dan verifikasi browser 4 mode (`empty`, `fail`, `fail_services_only`, `valid`) dinyatakan **PASS**. Dua suite regresi non-AUD-01 (`order-cost-verification-repository-consistency.test.ts` Test D & Test L; `batch2-order-invoice-cogs-profit-integrity.test.ts` D-1 & D-3) dan error TypeScript baseline tetap gagal dengan alasan **pre-existing** yang identik dengan baseline commit `f6d0bbcb561846391ff1b8632dbe8508f810143e`.

---

## 1. Ringkasan Perbaikan yang Dilakukan

### Temuan 1 (HIGH) — Partial API Failure Menghapus Error State
- **File:** `src/app/data/pricingStore.ts`
- **Masalah sebelumnya:** `refreshSamsatOperationalTariffs()` (serta beberapa path mutasi tarif setelah sukses parsial) mengatur `this.lastError = null` dan `this.isDataStale = false` secara langsung ketika `/api/pricing/samsat-tariffs` mengembalikan HTTP 200. Saat endpoint lain (mis. `/api/pricing/services`) gagal (HTTP 500), error state dan flag stale tertimpa menjadi kondisi kosong yang menyesatkan.
- **Perbaikan:**
  - Menambahkan helper `clearErrorIfRepoHealthy()` di `PricingStore` yang memeriksa `pricingRepository.getError?.()`.
  - Jika repository masih menyimpan error aktif dari endpoint lain (`/api/pricing/services`, `/api/pricing/samsat`, atau `/api/samsat/offices`), helper mempertahankan `this.lastError = repoError` dan `this.isDataStale = true`.
  - Error dan stale state hanya dibersihkan apabila seluruh sumber data terkait bebas error (`repoError === null`).
  - Mengganti reset error langsung pada `refreshSamsatOperationalTariffs()`, `setSamsatOverride()`, `resetSamsatOverride()`, `updateNationalDefault()`, `saveSamsatRowOverrides()`, dan `applyConfigToAllSamsats()` agar melalui `clearErrorIfRepoHealthy()`.
- **Unit Test Baru:** `tests/aud01-pricingstore-remediation.test.ts` — subtest `3b. Partial API failure (/pricing/services HTTP 500 while /pricing/samsat & /pricing/samsat-tariffs return 200 []) preserves error & stale state`:
  - Mensimulasikan `/api/pricing/services` HTTP 500 sementara `/api/pricing/samsat` dan `/api/pricing/samsat-tariffs` HTTP 200 `[]`.
  - Memastikan `pricingStore.getError()` tetap berisi pesan HTTP 500, `pricingStore.isStale() === true`, dan row kosong tidak menutupi kondisi error.

### Temuan 2 (MEDIUM) — Regresi Test `C-1` pada Suite Integritas COGS
- **File:** `tests/batch2-order-invoice-cogs-profit-integrity.test.ts`
- **Masalah sebelumnya:** Subtest `C-1` menguji `pricingStore.calculateOrderCost(...)` tanpa melakukan konfigurasi `ServiceFeeConfig` (`perpanjangan-1-tahun`) terlebih dahulu, karena sebelumnya test tersebut bergantung secara implisit pada dummy auto-seed di constructor `PricingStore`.
- **Perbaikan:**
  - Mengonfigurasi `perpanjangan-1-tahun:samsat-jakarta-timur` secara eksplisit di SQLite terisolasi milik test melalui `dbPricingRepository.upsertServicePricing(...)` serta menyinkronkan `pricingStore` menggunakan `IPricingDataProvider` terisolasi (dan merestorasi provider sebelumnya dalam blok `finally`).
  - Assertion `assert.ok(calc.biayaSamsat >= 678000, ...)` dan kontrak produksi `PricingStore` tanpa dummy auto-seed tetap dipertahankan sepenuhnya.

---

## 2. Verifikasi Automated Build, Test Suites & TypeScript (Pasca-Edit Terakhir)

### A. Build Produksi (`npm run build`)
- **Perintah:** `npm run build` (`vite build` + `node scripts/build-server.mjs`)
- **Hasil:** **PASS (exit 0)**
  - Client bundle: `✓ 4154 modules transformed`, output ke `dist/`.
  - Backend bundle: `dist-server\server.mjs 1.8mb`, compiled cleanly.

### B. 10 Suite Pricing & AUD-01 (`node scripts/run-test-isolated.cjs`)
Seluruh 10 suite dijalankan pada database SQLite sementara terisolasi (`run-test-isolated.cjs`) — **10/10 PASS (exit 0)**:

| No | Suite | Subtest / Assertion | Hasil | Durasi |
|---:|---|---|---|---:|
| 1 | `tests/aud01-pricingstore-remediation.test.ts` | 9/9 (`1..7` + baru `3b`) | **PASS** | 12.15s |
| 2 | `tests/pricing.test.ts` | 4/4 | **PASS** | 7.43s |
| 3 | `tests/pricing-samsat-final-verification.test.ts` | 6/6 | **PASS** | 6.10s |
| 4 | `tests/pricing-samsat-unified-matrix.test.ts` | 6/6 | **PASS** | 7.28s |
| 5 | `tests/biaya-layanan-tahap3-datalayer.test.ts` | 4/4 | **PASS** | 5.83s |
| 6 | `tests/biaya-layanan-readonly-header.test.ts` | 5/5 | **PASS** | 6.04s |
| 7 | `tests/biaya-layanan-general-rules-estimation.test.ts` | 6/6 | **PASS** | 6.91s |
| 8 | `tests/buat-order-r4-estimation.test.ts` | 7/7 | **PASS** | 5.92s |
| 9 | `tests/buat-order-r2-estimation.test.ts` | 3/3 | **PASS** | 6.28s |
| 10 | `tests/public-pricing-sync.test.ts` | 6/6 | **PASS** | 5.76s |

### C. 6 Suite Regresi Order, Estimasi & Startup (`node scripts/run-test-isolated.cjs`)
Dijalankan secara terisolasi — **4/6 PASS penuh, 2/6 FAIL karena temuan pre-existing non-AUD-01**:

| Suite | Hasil | Ringkasan | Status vs AUD-01 |
|---|---|---|---|
| `tests/e2e-pricing-order-verification-lifecycle.test.ts` | **PASS** (8/8) | Module A–G lulus | Bersih |
| `tests/order-cost-verification-repository-consistency.test.ts` | **FAIL** (10 pass, 2 subtest fail; exit 1) | `Test D` (`'UNCONFIGURED' !== 'ZERO_EXPLICIT'`) & `Test L` (`'UNPAID' !== 'PAID'`) | **Pre-existing** (identik baseline `f6d0bbc`) |
| `tests/estimation-extended.test.ts` | **PASS** (11/11) | Seluruh skenario R4, R2, BBN, Mutasi lulus | Bersih |
| `tests/startup-and-admin-provisioning-hardening.test.ts` | **PASS** (8/8) | Startup hardening & provisioning lulus | Bersih |
| `tests/buat-order-ui-redirect-regression.test.ts` | **PASS** (4/4) | UI contract & API submission lulus | Bersih |
| `tests/batch2-order-invoice-cogs-profit-integrity.test.ts` | **FAIL** (6 pass, 2 subtest fail; exit 1) | **`C-1` PASS**; gagal pada `D-1 & E-1` (`PAYMENT_METHOD_INACTIVE: 'Transfer CIMB NIAGA'`) dan `D-3` (`ProfitReconciliationView`) | **Regresi AUD-01 `C-1` teratasi**; sisa gagal **pre-existing** |

### D. TypeScript Typechecks (vs Baseline `f6d0bbcb561846391ff1b8632dbe8508f810143e`)
- `npm run typecheck:server`: exit `2` — `1` error baseline di `server/src/services/orderService.ts(3973,11)` (`"Terjadwal Antar"`). **0 error baru**.
- `npx tsc --noEmit`: exit `2` — `18` error baseline (`14` di `src/app/components/BuatOrder.tsx`, `3` di `src/app/components/DetailOrderPrintDialog.tsx`, `1` di `src/app/data/messengerTaskAdapter.ts`). **0 error baru**.

---

## 3. Verifikasi Browser Terisolasi (Bundle Produksi Pasca-Build)

Pengujian dijalankan terhadap `dist/` hasil build terbaru via server review terisolasi di `http://localhost:4189` (database sandbox `%TEMP%\sun89_aud01_browser_sandbox`). Fakta host (`BROWSER_HOST_FACTS`) mengonfirmasi `visited_origins: http://localhost:4189`, `blocked_origins: none`.

1. **Mode `empty` (`/master-data/biaya-layanan`, `/master-data/harga-dasar`, `/order/buat`):**
   - Biaya Layanan menampilkan 0 baris & empty state `"Belum ada tarif biaya layanan yang dikonfigurasi"`, tanpa dummy `Rp 200.000` / `Rp 300.000`.
   - Harga Dasar Samsat menampilkan `"Belum Dikonfigurasi"` pada 29 komponen, zero dummy prices.
   - Buat Order menampilkan peringatan `"Tarif Biaya Layanan Belum Dikonfigurasi..."` dan memblokir lanjut step dengan pesan `"Tarif Biaya Layanan \"Perpanjangan 1 Tahun\" di Samsat Jakarta Timur belum dikonfigurasi di Master Data."`.
2. **Mode `fail`:**
   - Banner error persisten muncul (`"Gagal menyinkronkan data biaya layanan"` / `"Simulasi gagal memuat API pricing (HTTP 500)"` dan `"Gagal menyinkronkan data harga dasar Samsat"`), tanpa fallback dummy.
3. **Mode `fail_services_only` (Retest Kritis Temuan 1 — `/api/pricing/services` HTTP 500, `/api/pricing/samsat` & `/api/pricing/samsat-tariffs` HTTP 200 `[]`):**
   - Setelah menunggu 2,5 detik pasca-load halaman (hingga `refreshSamsatOperationalTariffs` selesai):
     - Pada `/master-data/biaya-layanan`: banner tetap **persisten tampil** (`Heading: "Gagal menyinkronkan data biaya layanan"`, `Detail: "Gagal memuat konfigurasi biaya layanan dari server (HTTP 500)"`, tombol `"Coba Lagi"`), **tidak** hilang menjadi empty state menyesatkan.
     - Pada `/master-data/harga-dasar`: banner tetap **persisten tampil** (`Heading: "Gagal menyinkronkan data harga dasar Samsat"`, `Detail: "Gagal memuat konfigurasi biaya layanan dari server (HTTP 500)"`).
4. **Mode `valid`:**
   - Banner HTTP 500 hilang bersih (`0` error banner).
   - Biaya Layanan menampilkan tarif terkonfigurasi (`Biaya Jasa: Rp 250.000`, `Biaya Kurir: Rp 50.000`, `Total Biro: Rp 300.000`).
   - Harga Dasar Samsat membedakan komponen terkonfigurasi (`Legalisir: Rp 50.000`) vs `Belum Dikonfigurasi`.
   - Buat Order menghitung estimasi normal hingga Step 2 (`Total Estimasi Akhir (Pajak + Jasa): Rp 1.943.000`) tanpa fallback dummy ataupun error stale.

---

## 4. Integritas Database & Status Repository

Verifikasi read-only pasca seluruh pengujian memastikan tidak ada perubahan pada OPDB, Staging, maupun Dev Sandbox:

| Target | Path | SHA-256 | `samsat_pricing` | `biaya_layanan` |
|---|---|---|---:|---:|
| **OPDB** | `server/data/database.sqlite` | `32A9DDB324BA077B92059BEC5245E40813D85226E5E1F79E9998EE3360F9FAB8` | 29 | 7 |
| **Staging** | `%TEMP%\sun89_manual_staging\staging.sqlite` | `29218D44054400EC1CF2713D6B14B99F8A02059BB8F392363459963C0E36FFCF` | 29 | 7 |
| **Dev Sandbox** | `%TEMP%\sun89_dev_sandbox\isolated_database.sqlite` | `32A9DDB324BA077B92059BEC5245E40813D85226E5E1F79E9998EE3360F9FAB8` | 29 | 7 |

- Perubahan belum di-commit atau di-push sesuai instruksi.
- Status final AUD-01: **READY FOR COMMIT (Scope AUD-01 PASS)**.
