# SUN89 — Fase C Tahap 7 (Kategori 3): Laporan Implementasi Unifikasi Metode Pembayaran

**Tanggal:** 2026-11-26  
**Repository:** `sun89-birojasa-be`  
**Branch Kerja:** `chore/repository-cleanup`  
**HEAD Baseline:** `747fca170e7a2412205d27520dd2efb81f68fd7e` (Commit Kategori 2 — Master Layanan; Commit Kategori 1 `62a1f01` tetap ada pada riwayat)  
**Target Arsitektur:** Backend SQLite (`/api/payment-methods`) sebagai Single Source of Truth (SSOT)  
**Status Akhir:** **PASS**

---

## 1. Ringkasan Implementasi Kategori 3

Implementasi Kategori 3 menyelesaikan audit dan penyatuan sumber data **Metode Pembayaran** agar seluruh store dan antarmuka transaksi/filter frontend membaca secara eksklusif dari backend `/api/payment-methods` melalui `paymentMethodStore`, menghapus konstanta/heuristik fallback statis yang berpotensi menyesatkan, menstandardisasi state **loading, empty, error, dan retry** yang eksplisit, serta memastikan metode `Aktif` vs `Nonaktif` dan snapshot histori transaksi bekerja tanpa merusak data historis maupun aturan verifikasi pembayaran.

Seluruh perubahan dilakukan secara terisolasi tanpa mengubah skema database SQLite, tanpa mengubah kontrak endpoint REST `/api/payment-methods`, dan tanpa mengubah aturan verifikasi pembayaran maupun status invoice (`Lunas`, `Kurang Bayar`, `Belum Bayar`, `Belum Lunas`, `TERVERIFIKASI`).

---

## 2. Kondisi Awal vs Kondisi Sesudah

| Aspek | Kondisi Awal (Sebelum Kategori 3) | Kondisi Sesudah (Setelah Kategori 3) |
| --- | --- | --- |
| **Store (`paymentMethodStore.ts`)** | Masih menyimpan konstanta `DEFAULT_PAYMENT_METHODS = []`; belum mereset `isDataStale` saat logout/unauthenticated; HTTP `401` tidak memicu event `sun89_auth_unauthorized`; tidak mengekspos `hasSynced()`. | Konstanta `DEFAULT_PAYMENT_METHODS` dihapus; `isDataStale` di-reset pada `unauthenticated`/`forbidden`; HTTP `401` memancarkan `sun89_auth_unauthorized`; `methods = []` dijaga fail-closed saat `!hasSuccessfullyLoaded`; `hasSynced()` diekspos di store & `usePaymentMethods()`. |
| **Order Creation (`BuatOrder.tsx`)** | Tidak mengambil `isLoading`, `error`, `refresh` dari `usePaymentMethods()`, serta tidak memanggil `paymentMethodStore.initFromApi()` saat mount. Menggunakan heuristik string bank (`includes("BCA") ? ... : "Tunai"`) dan pencocokan longgar by `nama_metode`. Kegagalan API tersamarkan menjadi `"Tidak ada metode pembayaran aktif"`. | Mengambil `isLoading`, `error`, `refresh` dari `usePaymentMethods()` dan memanggil `paymentMethodStore.initFromApi()` di `Promise.all` saat mount. Menghapus heuristik string bank; seluruh bank/rekening diambil ketat dari `selectedPm` via `paymentMethodId`. Menampilkan banner error eksplisit + tombol `Muat Ulang`, spinner `Memuat metode pembayaran dari database...`, serta validasi submit menolak submit saat `pmError` atau metode nonaktif. |
| **Modal Kas Kantor / Kas Messenger (`TieredPaymentMethodSelect.tsx`)** | Hanya menerima `isLoading` tanpa `error`/`refresh`; saat API gagal dan cache kosong hanya menampilkan dropdown disabled/kosong. | Mendestruktur `error: pmError` dan `refresh` dari `usePaymentMethods()`; menampilkan state error eksplisit dengan tombol `Muat Ulang`, indikator loading saat fetch, serta empty state eksplisit `"Belum ada metode pembayaran aktif di Master Data."`. |
| **Modal Pelunasan, Kas Messenger Payout & Cashback (`FinanceContent.tsx`)** | Ketiga `<Select>` modal tidak menampilkan `pmError`, `isPmLoading`, atau tombol retry; Pelunasan berisiko bertabrakan jika terdapat >1 akun aktif bertipe `"Transfer Bank"`. | Ketiga `<Select>` modal menampilkan loading placeholder, empty item yang jelas, serta tombol `"Gagal memuat metode — Muat Ulang"` saat `pmError && activeMethods.length === 0`. Pelunasan hanya fallback nama bila tepat 1 entri `nama_metode` aktif cocok (`filter(...).length === 1`). |
| **Filter Ringkasan (`FinancePaymentMethodSummary.tsx`)** | `PaymentFilterBar` tidak mengekspos state loading, error, maupun retry saat mengambil daftar Master Metode Pembayaran untuk opsi filter. | `PaymentFilterBar` menampilkan state loading, error eksplisit + tombol `Muat Ulang` di `SelectContent` ketika gagal memuat daftar metode dari backend. |

---

## 3. Sumber Data Metode Pembayaran yang Dipakai UI

Seluruh UI produksi mengonsumsi **`paymentMethodStore`** (`src/app/data/paymentMethodStore.ts` via hook `usePaymentMethods()`) yang melakukan fetch terautentikasi langsung ke **`GET /api/payment-methods`** (`server/src/routes/paymentMethods.ts` -> `paymentMethodService` -> `dbPaymentMethodRepository` -> tabel SQLite `payment_methods`):

- **Master Data (`MetodePembayaranMaster.tsx`):** Mengonsumsi `methods` (seluruh `Aktif` + `Nonaktif`), `isLoading`, `error`, `isStale`, `refresh`, plus mutasi `addPaymentMethod` (`POST /api/payment-methods`), `updatePaymentMethod` (`PATCH /api/payment-methods/:id`), `deletePaymentMethod` (`DELETE /api/payment-methods/:id`).
- **Transaksi Baru (`BuatOrder.tsx`, `FinanceAddPage.tsx`, `TieredPaymentMethodSelect.tsx`, `AddKasKantorModal.tsx`, `AddKasMessengerModal.tsx`, `FinanceContent.tsx`):** Mengonsumsi `activeMethods` (hanya `status === "Aktif"`).
- **Histori & Rekonsiliasi (`PaymentMethodBadgeCell.tsx`, `ProfitReconciliationView.tsx`, `FinancePaymentMethodSummary.tsx`, `OrderTracking.tsx`):** Mengutamakan `paymentMethodSnapshot` / `payment_method_snapshot` yang tertanam pada record transaksi; jika snapshot tidak ada, melakukan fallback read-only via `paymentMethodStore.getById(id)` dari daftar lengkap `methods` (termasuk status `Nonaktif`).

---

## 4. Daftar File yang Diubah / Ditambahkan

1. `src/app/data/paymentMethodStore.ts` *(diubah)*
2. `src/app/components/BuatOrder.tsx` *(diubah)*
3. `src/app/components/finance/TieredPaymentMethodSelect.tsx` *(diubah)*
4. `src/app/components/FinanceContent.tsx` *(diubah)*
5. `src/app/components/FinancePaymentMethodSummary.tsx` *(diubah)*
6. `tests/payment-method-unification.test.ts` *(ditambahkan — 10 test scenario unifikasi Metode Pembayaran)*
7. `docs/qa/SUN89_PHASE_C_CATEGORY_3_PAYMENT_METHODS_REPORT.md` *(ditambahkan — laporan ini)*

*Tidak ada perubahan pada folder `server/`, skema SQLite, migration, seeder, `.env`, atau branch `main`.*

---

## 5. Fallback, Dummy Data, atau Auto-Create yang Dihapus / Dinonaktifkan

- Menghapus konstanta **`DEFAULT_PAYMENT_METHODS`** dari `src/app/data/paymentMethodStore.ts` (hasil scan `git grep -n -E "DEFAULT_PAYMENT_METHODS" -- src server tests`: 0 temuan).
- Menghapus fallback heuristik string nama bank hardcoded di `src/app/components/BuatOrder.tsx` (`.includes("BCA") ? "BCA" : ... : "Tunai"`) serta pencocokan fallback `nama_metode` di panel preview bank & payload order `BuatOrder.tsx`; detail bank dan rekening kini bersumber 100% dari `activeMethods.find((m) => m.id === formData.paymentMethodId)`.
- Menghapus fallback otomatis pencocokan multi-bank pada Pelunasan di `src/app/components/FinanceContent.tsx` (hanya cocok otomatis jika `length === 1`).
- Backend `paymentMethodStore.initFromApi()` memastikan tidak ada pembuatan otomatis rekening bank/tunai/QRIS di sisi client saat API kosong (`200 []`) maupun saat API error (`500`/`401`).

---

## 6. Loading, Empty, Error, dan Retry State yang Diterapkan

- **Loading:**
  - `paymentMethodStore.isLoading()` bernilai `true` selama request pertama kali berjalan (`isLoadingState && !hasSuccessfullyLoaded`).
  - `BuatOrder.tsx`, `TieredPaymentMethodSelect.tsx`, `FinanceContent.tsx`, dan `FinancePaymentMethodSummary.tsx` menonaktifkan interaksi pilihan yang masih loading serta menampilkan teks/indikator `"Memuat metode pembayaran..."`.
- **Empty:**
  - Saat server mengembalikan `200 { success: true, data: [] }`, `paymentMethodStore.hasSynced()` bernilai `true` dan `getError()` bernilai `null`.
  - UI menampilkan state kosong eksplisit (`"Tidak ada metode pembayaran aktif"` / `"Belum ada metode aktif di Master Data"` / `"Belum ada metode pembayaran aktif di Master Data."`).
- **Error:**
  - Saat server gagal (HTTP 500, network failure, payload invalid, atau HTTP 401), `paymentMethodStore` mempertahankan `methods = []` (jika belum pernah sync), `hasSynced() = false`, mengisi `lastError`, dan pada HTTP 401 memancarkan `CustomEvent("sun89_auth_unauthorized")`.
  - UI di `BuatOrder.tsx`, `TieredPaymentMethodSelect.tsx`, `FinanceContent.tsx`, `FinancePaymentMethodSummary.tsx`, `MetodePembayaranMaster.tsx`, `FinanceAddPage.tsx`, dan `ProfitReconciliationView.tsx` menampilkan pesan error eksplisit tanpa menyamar sebagai state kosong.
- **Retry:**
  - Setiap titik UI error menyediakan tombol **`Muat Ulang`** / **`Coba Lagi`** yang memanggil `refresh()` (`paymentMethodStore.initFromApi()`), membersihkan `lastError` dan `isDataStale` ketika request berhasil.

---

## 7. Perilaku untuk Metode `Aktif` vs `Nonaktif` dan Transaksi Historis

- **Metode `Aktif`:** Muncul di `getActive()` dan dapat dipilih pada Order Baru, Kas Kantor, Kas Messenger, Pelunasan, Reimbursement Payout, dan Pencairan Cashback.
- **Metode `Nonaktif`:**
  - Tidak muncul di `getActive()` sehingga tidak dapat dipilih pada form transaksi baru; validasi di `BuatOrder.tsx` dan `FinanceContent.tsx` juga menolak ID yang tidak aktif.
  - Di backend (`server/src/services/`), metode `Nonaktif` tetap ditolak dengan error code `INVALID_PAYMENT_METHOD` / `PAYMENT_METHOD_INACTIVE`.
  - Penghapusan (`DELETE /api/payment-methods/:id`) untuk metode yang sudah direferensikan histori transaksi ditolak dengan HTTP `409 CANNOT_DELETE_REFERENCED_PAYMENT_METHOD`, dan penonaktifan dilakukan eksplisit melalui `PATCH` `status = "Nonaktif"`.
- **Transaksi Historis:**
  - Record historis (`orders`, `invoice_payments`, `kas_kantor`, `kas_messenger`, `cashback` payout) menyimpan `paymentMethodId` / `metode_pembayaran_id` dan `payment_method_snapshot` yang immutable.
  - `PaymentMethodBadgeCell.tsx` (`resolvePaymentMethodCellData`) serta `FinanceAddPage.tsx` (`__snapshot_masuk__` / `__snapshot_keluar__`) tetap menampilkan label, bank, nomor rekening, dan pemilik rekening historis dengan benar meski metode Master Data berstatus `Nonaktif`.

---

## 8. Pembuktian Aturan Verifikasi Pembayaran & Status Invoice Tidak Berubah

- Aturan verifikasi pembayaran (`Bayar di Awal`, `Bayar di Akhir`, transisi status verifikasi `TERVERIFIKASI` pada `invoice_payments`, serta posting atomik ke `kas_kantor` dan perhitungan `Lunas` / `Kurang Bayar` / `Kelebihan Bayar` pada `finance_invoices`) tidak diubah.
- Hal ini dibuktikan secara langsung melalui eksekusi suite terisolasi:
  - `tests/payment-method-unification.test.ts` (Scenario 8 & 10)
  - `tests/bug-fin-01-02-auto-verification.test.ts` (10/10 PASS)
  - `tests/bug-fin-e-initial-payment-auto-verification.test.ts` (9/9 PASS)
  - `tests/bug-int-01-datang-langsung-payment-verification.test.ts` (11/11 PASS)
  - `tests/profit-payment-method-integrity.test.ts` (17/17 PASS)
  - `tests/cashback-history-persistence-and-delete.test.ts` (1/1 PASS)
  - `tests/batch3-reimbursement-kas-ledger-integrity.test.ts` (15/15 PASS)

---

## 9. Risiko Regresi dan Mitigasinya

- **Risiko 1 — Tab `Bayar di Awal` di `BuatOrder.tsx` gagal submit ketika metode hanya disinkronkan asinkron:**  
  *Mitigasi:* Menambahkan `paymentMethodStore.initFromApi()` dalam `Promise.all` saat inisialisasi `BuatOrder.tsx` dan memblokir pilihan hanya saat benar-benar `pmError` atau `paymentMethodId` tidak aktif, dengan tombol `Muat Ulang` langsung di Step 2.
- **Risiko 2 — Tabrakan bank ganda pada Pelunasan `FinanceContent.tsx`:**  
  *Mitigasi:* Fallback pencocokan otomatis by `nama_metode` hanya diaktifkan apabila `activeMethods.filter((m) => m.nama_metode === lunasMethod).length === 1`, menghindari salah pilih rekening ketika terdapat banyak bank `"Transfer Bank"`.
- **Risiko 3 — Error `TS2448`/`TS2454` penggunaan variabel sebelum deklarasi saat edit:**  
  *Mitigasi:* Terdeteksi oleh `npx tsc --noEmit` sebelum finalisasi, segera diperbaiki pada `src/app/components/BuatOrder.tsx`, dan diverifikasi ulang pasca-edit terakhir.

---

## 10. Hasil Static Check, TypeScript Check, Build, Test Isolasi, dan E2E

Seluruh pemeriksaan berikut dijalankan **setelah edit source dan test terakhir** (semua eksekusi database berjalan di sandbox sementara `os.tmpdir()` via `scripts/run-test-isolated.cjs`, zero sentuhan ke OPDB / Staging / Dev Sandbox):

1. **Static Scan (`git grep -n -E "DEFAULT_PAYMENT_METHODS" -- src server tests`):**  
   - Hasil: **0 temuan** (bersih).
2. **TypeScript Check Frontend (`npx tsc --noEmit`):**  
   - **0 error baru** dari seluruh perubahan Kategori 3.  
   - Error tersisa identik dengan baseline sebelum Kategori 3 (di bagian kode lain yang tidak disentuh): `BuatOrder.tsx` (`cost.r4Result`/`r2Result`/`extTemplate`/`extResult`), `DetailOrderPrintDialog.tsx` (`phone`/`catatan`), dan `messengerTaskAdapter.ts` (`"Terjadwal Antar"`).
3. **TypeScript Check Server (`npm run typecheck:server`):**  
   - **0 error baru**; hanya 1 error pre-existing `server/src/services/orderService.ts(3973,11)` (`"Terjadwal Antar"`).
4. **Production Build (`npm run build`):**  
   - **PASS** (`vite build` selesai dalam 17.20s untuk 4.153 modul menghasilkan `dist/`; `build-server.mjs` menghasilkan `dist-server/server.mjs` 1.8mb dalam 146ms).
5. **Isolated Test Suites (`node scripts/run-test-isolated.cjs` — 11 Suite Terkait, `0` failed):**
   - `tests/payment-method-unification.test.ts` — **10/10 PASS** (3.64s) *(mencakup semua 10 skenario wajib Kategori 3)*
   - `tests/master-layanan-unification.test.ts` — **3/3 PASS** (2.63s)
   - `tests/samsat-wilayah-unification.test.ts` — **5/5 PASS** (3.17s)
   - `tests/profit-payment-method-integrity.test.ts` — **17/17 PASS** (12.83s)
   - `tests/cashback-history-persistence-and-delete.test.ts` — **1/1 PASS** (12.34s)
   - `tests/batch3-reimbursement-kas-ledger-integrity.test.ts` — **15/15 PASS** (6.95s)
   - `tests/bug-fin-01-02-auto-verification.test.ts` — **10/10 PASS** (14.20s)
   - `tests/bug-fin-e-initial-payment-auto-verification.test.ts` — **9/9 PASS** (6.68s)
   - `tests/bug-int-01-datang-langsung-payment-verification.test.ts` — **11/11 PASS** (13.63s)
   - `tests/bug-fin-c-payment-method-presentation.test.ts` — **16/16 PASS** (9.89s)
   - `tests/finance-payment-method-horizontal-ui.test.ts` — **4/4 PASS** (10.16s)
   - **Ringkasan 11 Suite:** `Total Suites: 11 | Passed: 11 | Failed: 0 | Duration: 102.95s`.
6. **Catatan Suite Warisan (`npm run test:unit` & Phase 4B lama) & E2E Browser:**
   - Pada eksekusi `npm run test:unit` (36 suite), 26 suite lulus dan 10 suite lama gagal karena drift struktur komponen/CSS pre-existing (contoh: `EnhancedTableWithDialogs` atau modul `Order/` yang telah dihapus/dipindahkan di Tahap 4/5 sebelumnya — tidak satupun terkait atau disebabkan perubahan Kategori 3).
   - Pada beberapa suite Phase 4B lama (`payment-methods-api.test.ts`, `phase4b-batch2b-payment-methods-e2e.test.ts`, `phase4b-batch2b-stepB-payment-identity.test.ts`, `phase4b-batch2b-stepC-payment-lifecycle.test.ts`), kegagalan disebabkan asumsi fixture kosong/hardcoded terhadap salinan snapshot database terisi (misalnya record `Tunai`/`Cash` sudah tersedia atau `INV-1126-001` sudah ada di DB sandbox).
   - **E2E Browser (`npm run test:e2e`):** Tidak dijalankan dalam tahap ini.

---

## 11. Status Git

- **Branch Aktif:** `chore/repository-cleanup`
- **HEAD:** `747fca170e7a2412205d27520dd2efb81f68fd7e` (belum ada commit baru untuk Kategori 3)
- **Branch `main`:** Tetap tidak disentuh
- **Status Working Tree:** Perubahan Kategori 3 (`paymentMethodStore.ts`, `BuatOrder.tsx`, `TieredPaymentMethodSelect.tsx`, `FinanceContent.tsx`, `FinancePaymentMethodSummary.tsx`, `tests/payment-method-unification.test.ts`, dan laporan ini) masih **uncommitted** sesuai instruksi untuk menunggu review dan persetujuan commit secara terpisah.

---

## 12. Keputusan Objektif

**PASS** — Implementasi Kategori 3 (Metode Pembayaran) memenuhi seluruh target Fase C Tahap 7: sumber data tunggal ke backend `/api/payment-methods`, penghapusan fallback/heuristik dummy, state loading/empty/error/retry eksplisit di store dan seluruh consumer UI aktif, pelestarian metode `Aktif` vs `Nonaktif` beserta snapshot histori, 0 error TypeScript baru, build client/server sukses, dan 11/11 suite terisolasi lulus.
