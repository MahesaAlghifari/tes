# SUN89 PHASE 2Q — FINAL BUSINESS FALLBACK CLEANUP & SSOT COMPLETION REPORT

**Tanggal:** 2026-12-01  
**Branch / Commit Baseline:** `main` @ `2e469d6f3c0df0cb62ae20eddd48b967367e2abf` (dengan perubahan lokal Phase 2A–2Q; tanpa mutasi Git)  
**Database Target (OPDB):** `server/data/database.sqlite` (`6,688,768` bytes)  
**SHA-256 OPDB (Baseline & Pasca-Phase 2Q):** `E96FE392003AA9197090F62B539C6D6C3E85BDA45FAD96AA959B76BEE6D0F925` (tidak ada penulisan/migrasi/seed/delete ke OPDB)  
**Staging DB:** Tidak dibuat (`STAGING_EXISTS: False`)  
**Runtime Dev Server (`npm run dev:all`, `task-39195`):** Berjalan di sandbox terisolasi (`C:\Users\mahes\AppData\Local\Temp\sun89_dev_sandbox\isolated_database.sqlite`), tidak menulis ke OPDB.

---

## 1. Ringkasan Eksekutif

Phase 2Q menyelesaikan pembersihan fallback bisnis berisiko dan penyelarasan konfigurasi perusahaan serta rekening utama ke Single Source of Truth (SSOT) yang tervalidasi:

1. **Finance Contract / Batch Import Fail-Closed:** Menghapus seluruh fallback diam-diam nominal `1500000` (`totalTagihan`) dan bank `"BCA"` (`bankUangMasuk`) pada `financeStore.ts` (`addContractData`, `addContractDataAsync`, dan proyeksi pending). Import dengan `totalTagihan` kosong/`<= 0`/non-numerik atau `uangMasuk > 0` tanpa metode pembayaran/bank valid kini ditolak secara fail-closed sebelum satu pun write dijalankan (zero partial writes). Skema `Bayar di Akhir` (`uangMasuk === 0`) tetap diizinkan tanpa metode pembayaran/bank dan tidak lagi memfabrikasi `"BCA"`.
2. **Retirement `LEGACY_PENDING_BILLING_PROFILE` & Gate Dokumen/WA:** Menghapus PII/rekening legacy (`Jl. Muara Beres...`, `0812-1980-1888`, `Bank BCA 7175095764 ANISA SUSANTI`) dari `systemSettingsStore.ts` dan seluruh dialog cetak/WA/SVG. Saat `company_profile` atau `primary_invoice_payment_method_id` berstatus `PENDING_APPROVAL` atau tidak aktif, sistem menampilkan eksplisit `"Belum Dikonfigurasi"` + penanda `PENDING APPROVAL SSOT`, memblokir cetak resmi dan pengiriman pesan WA penagihan/rekening, sambil menjaga keterbacaan pratinjau dokumen historis.
3. **Backend Active-Method Enforcement:** `systemSettingsController.ts` menolak approval `company_profile` yang tidak lengkap (`400 INVALID_COMPANY_PROFILE`) maupun `primary_invoice_payment_method_id` yang merujuk rekening tidak ditemukan atau nonaktif (`400 INVALID_PRIMARY_PAYMENT_METHOD`). `paymentMethodService.ts` menolak penonaktifan (`Nonaktif`) maupun penghapusan (`409 PRIMARY_PAYMENT_METHOD_IN_USE`) metode pembayaran yang sedang aktif menjadi rekening utama invoice.
4. **Klasifikasi Preset Kurir:** `PRESET_DURATIONS` (`15 Menit`) pada `MessengerSamsatView.tsx` dipertahankan sebagai shortcut UX input cepat durasi di UI kurir dan didokumentasikan secara eksplisit (`Bukan SLA Resmi`), terpisah dari SSOT `default_process_duration_minutes`.
5. **Integritas Core A–G & Histori Terjaga:** Seluruh 7 area inti estimasi (`A–G`) serta snapshot order/invoice historis tetap utuh tanpa perubahan formula, pembulatan, maupun mutasi OPDB.

---

## 2. Preflight & Kondisi Database Baseline

- **OPDB:** `server/data/database.sqlite` (`6,688,768` bytes), SHA-256 terverifikasi identik sebelum dan sesudah implementasi & pengujian (`E96FE392003AA9197090F62B539C6D6C3E85BDA45FAD96AA959B76BEE6D0F925`).
- **Pemeriksaan Read-Only OPDB:**
  - `payment_methods`: 1 baris (`id: "pm-cash"`, `nama_metode: "Cash"`, `bank: "Tunai"`, `status: "Aktif"`).
  - `orders`: `1` baris historis tetap utuh.
  - Tabel `system_settings` belum dibuat di snapshot pra-boot OPDB (`no such table: system_settings` pada read-only check), sehingga pada runtime bersih `company_profile` dan `primary_invoice_payment_method_id` diinisialisasi otomatis dengan status `PENDING_APPROVAL` dan `configured: false` oleh `dbSystemSettingsRepository`.
- **Staging:** Tidak ada file database Staging di `server/data`.

---

## 3. Finance Import Fail-Closed (`addContractData` & `addContractDataAsync`)

### 3.1 Penghapusan Fallback Diam-Diam
- **File Utama:** `src/app/data/financeStore.ts`
- **Helper Kanonik Baru:** `validateAndParseOperationalContractRow(row, defaultLayanan)` (`src/app/data/financeStore.ts:3311-3520`).
- **Perilaku Sebelum:** Jika `totalTagihan` kosong/0, kode diam-diam mengisi `1500000`; jika `bankUangMasuk` kosong, kode diam-diam memfabrikasi `"BCA"`.
- **Perilaku Sesudah (Fail-Closed):**
  1. **Mandatory Fields:** `customer`, `nopol`, `layanan`, dan `phone` (`>= 9` digit, bukan placeholder `"081200000000"`) wajib valid.
  2. **Validasi `totalTagihan`:** Menggunakan nilai eksplisit (`Total Tagihan Konsumen` / `totalTagihan` / `Harga Jual` / `hargaJual`) yang harus berupa angka `> 0`; jika kosong, menjumlahkan komponen eksplisit (`Biaya Pokok Samsat + Biaya Jasa + Biaya Antar Jemput + Biaya Lainnya`) dan menolak jika total `<= 0` atau tidak valid (`field: "totalTagihan"`). Tidak ada lagi literal `1500000`.
  3. **Validasi Metode Pembayaran & Bank:**
     - Jika `uangMasuk > 0` (`Bayar di Awal`): menolak jika tidak ada `paymentMethodIdMasuk`, `metodePembayaranMasuk`, maupun `bankUangMasuk` (`field: "metodePembayaranMasuk"`). Untuk pembayaran transfer non-tunai tanpa `paymentMethodIdMasuk` dan tanpa bank spesifik pada nama metode, mewajibkan `bankUangMasuk` eksplisit (`field: "bankUangMasuk"`).
     - Jika `uangMasuk === 0` (`Bayar di Akhir`): metode pembayaran dan bank boleh tetap kosong tanpa fabrikasi `"BCA"`.
  4. **Zero Partial Writes (Atomik Pra-Validasi):** Baik `addContractData` maupun `addContractDataAsync` memvalidasi **seluruh** baris dalam batch menggunakan `validateAndParseOperationalContractRow` sebelum membuat order, invoice, payment, atau entri ledger apa pun. Jika baris ke-N gagal validasi, baris 1..N-1 tidak pernah ditulis.
  5. **Pending Drawer Fallback Display:** Pada `financeStore.ts:1480` dan `:1511`, fallback display bank pending diganti dari `"BCA"` menjadi `UNCONFIGURED_BILLING_VALUE` (`"Belum Dikonfigurasi"`) dengan penanda eksplisit `isSyntheticBankFallback: true`.
  6. **Audit `FinanceAddPage.tsx`:** Pemeriksaan `Select-String` mengonfirmasi tidak ada fallback `1500000` maupun `"BCA"` di `src/app/components/FinanceAddPage.tsx`; input halaman terhubung ke jalur kanonik.
  7. **Konsolidasi Profit/COGS & Idempotency:** Perhitungan profit tetap memanggil `resolveCanonicalInvoiceProfitAndHold(...)`, dan `clientRequestId` tetap dipertahankan pada jalur `addContractDataAsync`.

---

## 4. Retirement `LEGACY_PENDING_BILLING_PROFILE` & Gate Dokumen/WA

### 4.1 Frontend SSOT Store & Panel Pengaturan
- **`src/app/data/systemSettingsStore.ts` (`L87-105`, `L120-121`, `L449-535`):**
  - Menghapus objek `LEGACY_PENDING_BILLING_PROFILE` yang berisi alamat, telepon, dan rekening dummy (`Jl. Muara Beres...`, `0812-1980-1888`, `Bank BCA 7175095764 ANISA SUSANTI`).
  - Mengekspor konstanta eksplisit `UNCONFIGURED_BILLING_VALUE = "Belum Dikonfigurasi"`.
  - `resolveInvoiceBillingProfile(paymentMethods)` mengembalikan flag terpisah `isCompanyApproved` dan `isBankApproved` (selain `isConfigured`, `isPendingApproval`, `approvalStatus`).
  - `isBankApproved` hanya bernilai `true` apabila `primary_invoice_payment_method_id` berstatus `APPROVED`, memiliki `paymentMethodId`, dan cocok dengan baris di `payment_methods` yang berstatus `"Aktif"`. Jika tidak terpenuhi, seluruh field profil perusahaan / bank bernilai `"Belum Dikonfigurasi"`.
- **`src/app/components/settings/SystemSsotSettingsPanel.tsx` (`L79-86`, `L133-143`, `L276-288`, `L717-780`):**
  - Membersihkan nilai awal dan placeholder PII/rekening dummy menjadi string kosong & placeholder netral.
  - Menambahkan field input `Tagline` dan validasi wajib `namaBiro`, `alamat`, `telepon`, `kotaCetak` sebelum approval.

### 4.2 Consumers: Dialog Cetak, SVG Generator & WhatsApp Senders
Seluruh consumer profil biro & rekening utama kini memeriksa status approval SSOT tanpa menyisipkan fallback legacy:
- `src/app/components/InvoiceA5Dialog.tsx`
- `src/app/components/InvoiceDialog.tsx`
- `src/app/components/KwitansiA5Dialog.tsx`
- `src/app/components/VoucherRefundDialog.tsx`
- `src/app/components/DetailOrderPrintDialog.tsx`
- `src/app/components/OrderHistoryDocumentDialog.tsx`
- `src/app/utils/documentSvgGenerator.ts`
- `src/app/components/FinanceContent.tsx`

Perilaku konsisten pada seluruh consumer:
1. **Pratinjau & Keterbacaan Historis:** Dokumen/order historis tetap dapat dibuka dan dibaca di dialog pratinjau. Ketika profil perusahaan atau rekening utama belum `APPROVED`, UI dan SVG menampilkan `"Belum Dikonfigurasi"` serta banner/badge `PENDING APPROVAL SSOT` secara jelas tanpa menyisipkan alamat/telepon/rekening dummy.
2. **Blokir Aksi Resmi:** Aksi `handlePrint` pada dialog cetak dan aksi pengiriman pesan WhatsApp tagihan/pembayaran/notifikasi rekening pada `FinanceContent.tsx` dan `InvoiceA5Dialog.tsx` diblokir dengan toast peringatan bila `!billingProfile.isCompanyApproved` atau `!billingProfile.isBankApproved` (tergantung kebutuhan profil/bank pada aksi tersebut).

---

## 5. Backend SSOT & Active Payment Method Enforcement

1. **`server/src/controllers/systemSettingsController.ts` (`L91-125`):**
   - Saat `updateSystemSetting` menyimpan `key === "company_profile"` dengan `approvalStatus === "APPROVED"`, wajib menyertakan `namaBiro`, `alamat`, `telepon`, dan `kotaCetak` non-kosong; jika tidak lengkap, menolak fail-closed `400 INVALID_COMPANY_PROFILE`.
   - Saat `updateSystemSetting` menyimpan `key === "primary_invoice_payment_method_id"` dengan `approvalStatus === "APPROVED"`, wajib menyertakan `paymentMethodId` non-kosong yang merujuk pada baris `payment_methods` eksisting berstatus `"Aktif"`; jika tidak ditemukan atau nonaktif, menolak fail-closed `400 INVALID_PRIMARY_PAYMENT_METHOD`.
2. **`server/src/services/paymentMethodService.ts` (`L6-7`, `L172-176`, `L278-305`):**
   - Menambahkan guard `assertNotPrimaryInvoiceMethod(id)`.
   - Menonaktifkan (`status: "Nonaktif"`) atau menghapus (`delete`) metode pembayaran yang sedang aktif dirujuk oleh `primary_invoice_payment_method_id` berstatus `APPROVED` ditolak dengan `409 PRIMARY_PAYMENT_METHOD_IN_USE`.

---

## 6. Klasifikasi Courier Quick-Pick Preset

- **File:** `src/app/components/messenger/MessengerSamsatView.tsx` (`L88-98`)
- **Keputusan:** `PRESET_DURATIONS` (`[{ label: "15 Menit", minutes: 15 }, ...]`) dipertahankan sebagai shortcut UX input durasi di antarmuka kurir, dengan komentar JSDoc eksplisit yang menegaskan statusnya sebagai **UI quick-pick preset (`Bukan SLA Resmi`)** dan terpisah dari parameter SSOT `default_process_duration_minutes`.

---

## 7. Integritas 7 Area Inti (A–G) & Snapshots Historis

Verifikasi suite regresi menunjukkan seluruh 7 area inti tetap identik:
- **A. Master Parameter**
- **B. Input Buat Order (15/15)**
- **C. Detail Komponen Estimasi (19 komponen)**
- **D. Mutasi Masuk (11 komponen)**
- **E. Mutasi Keluar**
- **F. Tarif & Biaya Operasional**
- **G. Simulasi Real-Time**

Order, invoice, serta snapshot historis pada OPDB dan uji terisolasi tetap immutable.

---

## 8. Daftar File yang Diubah & Ditambahkan pada Phase 2Q

### 8.1 Backend
- `server/src/controllers/systemSettingsController.ts`
- `server/src/services/paymentMethodService.ts`

### 8.2 Frontend & Data Stores
- `src/app/data/systemSettingsStore.ts`
- `src/app/data/financeStore.ts`
- `src/app/components/settings/SystemSsotSettingsPanel.tsx`
- `src/app/components/InvoiceA5Dialog.tsx`
- `src/app/components/InvoiceDialog.tsx`
- `src/app/components/KwitansiA5Dialog.tsx`
- `src/app/components/VoucherRefundDialog.tsx`
- `src/app/components/DetailOrderPrintDialog.tsx`
- `src/app/components/OrderHistoryDocumentDialog.tsx`
- `src/app/utils/documentSvgGenerator.ts`
- `src/app/components/FinanceContent.tsx`
- `src/app/components/messenger/MessengerSamsatView.tsx`

### 8.3 Tests & Dokumentasi
- `tests/fase2q-fallback-cleanup-and-ssot-completion.test.ts` *(Baru — 4/4 test PASS)*
- `tests/canonical-identity-integration.test.ts` *(Pembaruan payload eksplisit `Total Tagihan Konsumen`, `Metode Pembayaran Masuk`, dan autentikasi SVP `svp@birojasa.com` untuk endpoint `/api/finance/penjualan`)*
- `tests/data-penjualan-feedback.test.ts` *(Pembaruan input eksplisit `Total Tagihan Konsumen` pada skenario tambah/simpan)*
- `tests/order-sales-projection.test.ts` *(Pembaruan input eksplisit `Total Tagihan Konsumen` & `Metode Pembayaran Masuk`)*
- `tests/fase2n-residual-hardcode-security-and-retirement.test.ts` *(Penyesuaian ekspektasi `Belum Dikonfigurasi` menggantikan fallback `"BCA"` pada pending drawer)*
- `docs/architecture/SUN89_PHASE_2Q_FINAL_BUSINESS_FALLBACK_CLEANUP.md` *(Laporan ini)*

---

## 9. Hasil Verifikasi Pasca-Edit Akhir

Seluruh verifikasi di bawah ini dijalankan **setelah edit kode dan test terakhir** tanpa menyentuh OPDB atau membuat Staging DB:

1. **Typecheck (`npm run typecheck`):** **PASS (`exit 0`)** — frontend (`tsc --noEmit`) & backend (`tsc -p server/tsconfig.json --noEmit`).
2. **Production Build (`npm run build`):** **PASS (`exit 0`)** — Vite bundle (`4175 modules transformed`) + server bundle (`dist-server/server.mjs 2.0mb`).
3. **Isolated Test Suites (`node scripts/run-test-isolated.cjs` pada 27 dari total 243 file `tests/*.test.ts`):**
   - **PASS: 26/27 suite**, meliputi:
     - `fase2q-fallback-cleanup-and-ssot-completion.test.ts` (4/4 PASS)
     - `canonical-identity-integration.test.ts` (5/5 PASS)
     - `data-penjualan-feedback.test.ts` (PASS)
     - `data-penjualan-field-persistence.test.ts` (PASS)
     - `data-penjualan-totals.test.ts` (PASS)
     - `order-sales-projection.test.ts` (PASS)
     - `bug-fin-e-initial-payment-auto-verification.test.ts` (PASS)
     - `batch2-bug09-bug14-sync.test.ts` (PASS)
     - `canonical-pnl-reconciliation.test.ts` (PASS)
     - `phase4b-a-payment-profit-integrity.test.ts` (PASS)
     - `phase4b-batch1-financial-integrity.test.ts` (PASS)
     - `phase4b-batch2c-invoice-ssot-rbac.test.ts` (PASS)
     - `ux-estimate-invoice-customer-communication.test.ts` (PASS)
     - `startup-and-admin-provisioning-hardening.test.ts` (PASS)
     - `estimation-extended.test.ts` (PASS)
     - `general-estimation-unified-r2-r4.test.ts` (PASS)
     - `public-api.test.ts` (PASS)
     - `tarif-standar-and-settings-integrity.test.ts` (PASS)
     - `buat-order-ui-redirect-regression.test.ts` (PASS)
     - `fase2g-ssot-implementation-and-parity.test.ts` (PASS)
     - `fase2h-pending-review-and-ssot-completion.test.ts` (PASS)
     - `fase2i-ssot-consumer-migration.test.ts` (PASS)
     - `fase2k-ssot-gap-closure-and-profit-consolidation.test.ts` (PASS)
     - `fase2m-unrelated-hardcode-removal.test.ts` (PASS)
     - `fase2n-residual-hardcode-security-and-retirement.test.ts` (PASS)
     - `fase2o-controlled-retirement-dryrun.test.ts` (PASS)
   - **FAIL (1/27, pre-existing unrelated to Phase 2Q):** `phase4b-batch2b-payment-methods-e2e.test.ts` gagal pada Subtest 1 (`L57`: `snap.nama_metode === 'Tunai'` sedangkan seed `pm-cash` OPDB bernilai `'Cash'`). Test dan seed ini tidak diubah agar integritas audit tetap objektif.
   - **Catatan Cakupan:** 216 file test lain dari total 243 file di `tests/` tidak dijalankan dalam batch final ini.

---

## 10. Keputusan Operasional yang Masih Menunggu Input Pemilik Bisnis

1. **Approval Profil Perusahaan (`company_profile`):** Masih `PENDING_APPROVAL` dan menampilkan `"Belum Dikonfigurasi"` sampai pemilik sistem mengisi serta menyetujui `namaBiro`, `alamat`, `telepon`, dan `kotaCetak` melalui Settings SSOT.
2. **Approval Rekening Utama Invoice (`primary_invoice_payment_method_id`):** Masih `PENDING_APPROVAL` sampai pemilik sistem memilih metode pembayaran aktif di Master Metode Pembayaran (selain dummy legacy) dan menyetujuinya.
3. **Seed `pm-cash` (`"Cash"` vs `"Tunai"`):** Terdapat ketidaksesuaian label pre-existing antara data `pm-cash` OPDB (`"Cash"`) dan asersi `phase4b-batch2b-payment-methods-e2e.test.ts:57` (`"Tunai"`); memerlukan sinkronisasi terpisah bila diperlukan.

---

## 11. Risiko Residual

- Pengguna belum dapat mencetak invoice/kwitansi resmi maupun mengirim template WhatsApp tagihan/rekening dari UI hingga `company_profile` dan `primary_invoice_payment_method_id` di-approve secara eksplisit melalui `SystemSsotSettingsPanel` (`APPROVED`). Perilaku ini memang disengaja untuk mencegah kebocoran data/rekening yang salah ke pelanggan.
- Batch impor Data Penjualan yang tidak mencantumkan `Total Tagihan Konsumen > 0` (atau rincian komponen `> 0`) serta metode/bank pada `uangMasuk > 0` akan ditolak penuh sampai input dilengkapi.

---

## 12. Pernyataan Penutup

Implementasi **Phase 2Q** telah selesai secara terverifikasi: tidak ada lagi fallback bisnis diam-diam `1500000` atau `"BCA"` pada jalur impor finance, tidak ada lagi kebocoran `LEGACY_PENDING_BILLING_PROFILE` pada consumer dokumen/WA/SVG, aturan validasi & proteksi metode pembayaran utama aktif di backend, preset UI kurir terdokumentasi terpisah dari SLA resmi, seluruh perubahan terkompilasi bersih (`typecheck` & `build`), OPDB (`E96FE392003AA9197090F62B539C6D6C3E85BDA45FAD96AA959B76BEE6D0F925`) dan Staging tetap utuh tanpa modifikasi.
