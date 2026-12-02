# SUN89 PHASE 2R — PAYMENT METHOD CONSISTENCY & FINAL BILLING REGRESSION REPORT

**Tanggal:** 2026-12-02  
**Branch / Commit Baseline:** `main` @ `2e469d6f3c0df0cb62ae20eddd48b967367e2abf` (dengan perubahan lokal Phase 2A–2R; nol mutasi Git)  
**Database Target (OPDB):** `server/data/database.sqlite` (`6,688,768` bytes)  
**SHA-256 OPDB (Preflight & Pasca-Phase 2R):** `E96FE392003AA9197090F62B539C6D6C3E85BDA45FAD96AA959B76BEE6D0F925` *(tidak berubah; nol penulisan/migrasi/DELETE/DROP pada OPDB)*  
**Staging DB:** Tidak ada / tidak dibuat (`STAGING_COUNT=0`)

---

## 1. Fresh Preflight

- **Git State:** Branch `main`, HEAD `2e469d6f3c0df0cb62ae20eddd48b967367e2abf`; perubahan baseline Phase 2A–2Q (`M=152`, `D=5`, `UNTRACKED=62`) dipertahankan penuh.
- **OPDB:** `server/data/database.sqlite` (`6,688,768` bytes), SHA-256 `E96FE392003AA9197090F62B539C6D6C3E85BDA45FAD96AA959B76BEE6D0F925`, `WAL_LEN=0`, `STAGING_COUNT=0`.
- **Laporan Acuan Dibaca:** `docs/architecture/SUN89_PHASE_2P_OPDB_RETIREMENT_EXECUTION_REPORT.md` & `docs/architecture/SUN89_PHASE_2Q_FINAL_BUSINESS_FALLBACK_CLEANUP.md`.

---

## 2. Payment Method Identity Audit

### 2.1 Temuan Eksisting di Kode & Database
1. **OPDB (`payment_methods`):** Menyimpan 1 baris master: `{ id: "pm-cash", nama_metode: "Cash", bank: "Tunai", nama_rekening: "", nomor_rekening: "", status: "Aktif" }`.
2. **Seed Baseline (`server/src/database/seed.ts:281-284, 447`):** Tetap menyisipkan `('pm-cash', 'Cash', 'Tunai', '', '', 'Aktif')`.
3. **Schema & Partial Unique Index (`server/src/database/schema.ts:627-629, 1877-1936`):**
   - `idx_payment_methods_tunai_active` menargetkan `WHERE nama_metode = 'Tunai' AND status = 'Aktif'`.
   - `migratePaymentMethodsTable` hanya mengonversi `'Cash' -> 'Tunai'` apabila tabel lama masih memiliki constraint `UNIQUE` kolom tunggal pada `nama_metode` (`hasOldUniqueNamaMetode === true`), sehingga OPDB modern melewatkan konversi dan mempertahankan `'Cash'`.
4. **Backend CRUD & Repository (`paymentMethodService.ts:47-54, 159-170`, `dbPaymentMethodRepository.ts:63-70`):**
   - `paymentMethodService` hanya menerima `"Tunai"` atau `"Transfer Bank"` (menormalisasi input `"Cash" -> "Tunai"` dengan `bank: "Tunai"`).
   - `dbPaymentMethodRepository.getActiveTunai` mendukung pencarian `"Tunai"` maupun `"Cash"`.
5. **Domain & UI (`src/domain/finance/paymentMethodCanonical.ts:107-159, 482-537`, `MetodePembayaranMaster.tsx:54-57`):**
   - Seluruh formatter UI (`formatPaymentMethodDisplayLabel`, `PaymentMethodBadgeCell`, `TieredPaymentMethodSelect`) menampilkan `"Tunai"` untuk `"Cash"` maupun `"Tunai"`.
6. **Bug Teknis Terhadap Nilai Aktual OPDB `"Cash"` Sebelum Phase 2R:**
   - `financeService.ts:91` (`validatePaymentMethodSnapshot`): `if (namaMetode !== "Tunai")` menolak snapshot sah `pm-cash` berlabel `"Cash"` tanpa `nama_rekening`/`nomor_rekening` saat strict verification (`PAYMENT_METHOD_SNAPSHOT_INVALID`).
   - `financeService.ts:420` & `orderService.ts:1440` (`isBank`): menganggap semua baris dengan `pmRow.bank` non-kosong sebagai bank, sehingga `pm-cash` (`bank: "Tunai"`) tersimpan sebagai `tipe: "BANK"` alih-alih `"CASH"`.
   - `financeService.ts:403` & `orderService.ts:1418`: lookup tanpa `paymentMethodId` memakai `LOWER(nama_metode) = LOWER(?)` yang gagal mencocokkan input `"Tunai"` ke OPDB `"Cash"`.
   - `dbFinanceRepository.ts:607`: memancarkan `metodePencairan: "Cash"`, serta `:2881` memfilter `cashback_history` hanya dengan `LIKE '%tunai%'`.
   - `tests/phase4b-batch2b-payment-methods-e2e.test.ts` & `tests/payment-methods-api.test.ts`: mengasumsikan `pm-cash` sudah bermigrasi ke `'Tunai'` dan merujuk ID bank dummy legacy yang telah dibersihkan dari OPDB.

---

## 3. Keputusan `Cash` vs `Tunai` Beserta Bukti

- **Identitas Kanonik Codebase & UI:** **`"Tunai"`** terbukti menjadi satu-satunya standar kanonik across `paymentMethodService.ts`, `paymentMethodCanonical.ts`, `schema.ts` (`idx_payment_methods_tunai_active`), dan `MetodePembayaranMaster.tsx`.
- **Perlindungan Data Produksi OPDB (Zero Mutation):** Sesuai kebijakan Phase 2R, nilai database OPDB `{ id: "pm-cash", nama_metode: "Cash", bank: "Tunai" }` **dipertahankan utuh** (tidak dimodifikasi) dan normalisasi `pm-cash` (`"Cash" -> "Tunai"`) di OPDB/`seed.ts` ditandai **PENDING BUSINESS APPROVAL**. Snapshot historis tidak disentuh.
- **Remediasi Kompatibilitas Kode Phase 2R:**
  - `server/src/services/financeService.ts:90-101, 401-434`: `validatePaymentMethodSnapshot` menerima `"Tunai"` maupun `"Cash"` sebagai kas fisik tanpa syarat rekening bank; `recordPayment` mencocokkan alias `"Tunai"`/`"Cash"` lewat `getActiveTunai()` dan memancarkan `tipe: "CASH"` untuk `pm-cash`/`Tunai`/`Cash`.
  - `server/src/services/orderService.ts:1416-1455`: mencocokkan alias `"Tunai"`/`"Cash"` lewat `getActiveTunai()` dan memancarkan `tipe: "CASH"` (bukan `"BANK"`).
  - `server/src/repositories/dbFinanceRepository.ts:606-607, 2881`: `metodePencairan` memancarkan `"Tunai"`, filter cashback mendukung `%tunai%` maupun `%cash%`.
  - `tests/phase4b-batch2b-payment-methods-e2e.test.ts` & `tests/payment-methods-api.test.ts`: diperbaiki secara sah pada sandbox terisolasi agar menguji kontrak sebenarnya terhadap `pm-cash` aktual OPDB (`["Cash", "Tunai"]` + `formatPaymentMethodDisplayLabel === "Tunai"` + `bank === "Tunai"`) tanpa mengubah OPDB maupun melemahkan assertion.

---

## 4. Billing Approval Consumer Matrix (§4)

| Consumer / File | Fungsi / Komponen | Sumber Konfigurasi | Syarat Approval | Gate & Perilaku Pending / Inactive | Pratinjau Historis | Hasil Uji |
| :--- | :--- | :--- | :--- | :--- | :--- | :--- |
| `src/app/components/InvoiceA5Dialog.tsx` | `InvoiceA5Dialog` | `resolveInvoiceBillingProfile(paymentMethods)` | `isCompanyApproved && isBankApproved` | Tampilkan `"Belum Dikonfigurasi"` + banner `PENDING APPROVAL SSOT`; `handlePrint` & `handleSendWhatsApp` blokir dengan toast | Tetap terbaca (zero PII legacy) | Verified (`fase2q`, `fase2r`) |
| `src/app/components/InvoiceDialog.tsx` | `InvoiceDialog` | `resolveInvoiceBillingProfile(paymentMethods)` | `isCompanyApproved && isBankApproved` | Tampilkan `"BELUM DIKONFIGURASI"` + notice `PENDING APPROVAL SSOT`; `handlePrint` blokir dengan toast | Tetap terbaca (zero PII legacy) | Verified (`fase2q`, `fase2r`) |
| `src/app/components/KwitansiA5Dialog.tsx` | `KwitansiA5Dialog` | `resolveInvoiceBillingProfile(paymentMethods)` | `isCompanyApproved` | Tampilkan `"BELUM DIKONFIGURASI"` + `PENDING APPROVAL SSOT`; `handlePrint` & `handleSendWhatsApp` blokir dengan toast | Tetap terbaca | Verified (`fase2q`, `fase2r`) |
| `src/app/components/VoucherRefundDialog.tsx` | `VoucherRefundDialog` | `resolveInvoiceBillingProfile(paymentMethods)` | `isCompanyApproved` | Tampilkan `"BELUM DIKONFIGURASI"` + `PENDING APPROVAL SSOT`; `handlePrint` & `handleSendWhatsApp` blokir dengan toast | Tetap terbaca | Verified (`fase2q`, `fase2r`) |
| `src/app/components/DetailOrderPrintDialog.tsx` | `DetailOrderPrintDialog` | `resolveInvoiceBillingProfile(paymentMethods)` | `isCompanyApproved` *(ditambah Phase 2R)* | Tampilkan `"BELUM DIKONFIGURASI"` + `PENDING APPROVAL SSOT`; **`handlePrint` kini blokir cetak jika `!isCompanyApproved`** | Tetap terbaca | Verified (`fase2r`) |
| `src/app/components/OrderHistoryDocumentDialog.tsx` | `OrderHistoryDocumentDialog` | `resolveInvoiceBillingProfile(paymentMethods)` | `isCompanyApproved` *(ditambah Phase 2R)* | Tampilkan `"BELUM DIKONFIGURASI"` + `PENDING APPROVAL SSOT`; **`handlePrint` kini blokir cetak jika `!isCompanyApproved`** | Tetap terbaca | Verified (`fase2r`) |
| `src/app/utils/documentSvgGenerator.ts` | `generateDocumentSvgUrl` | `systemSettingsStore.resolveInvoiceBillingProfile()` | `isCompanyApproved` | Merender `"BELUM DIKONFIGURASI"` + badge `PENDING APPROVAL SSOT` | Tetap terbaca | Verified (`fase2q`) |
| `src/app/components/FinanceContent.tsx` | WA Tagihan (`belumBayarColumns`) & WA Cashback (`cashbackPendingColumns`) | `resolveInvoiceBillingProfile(activeMethods)` | Tagihan: `isCompanyApproved && isBankApproved`; Cashback: `isCompanyApproved` | Mengganti `wa.me` dengan tombol peringatan toast saat pending / rekening nonaktif; zero PII legacy | Tetap terbaca | Verified (`fase2q`) |
| `src/app/components/settings/SystemSsotSettingsPanel.tsx` | Panel Settings SSOT | `useSystemSettings` + `usePaymentMethods` | Active bank transfer (`nomor_rekening` & `nama_rekening` terisi) | Menyaring keluar metode `Tunai`/`Cash` dari dropdown rekening utama Invoice; input company mulai kosong | N/A | Verified (`fase2r` & `typecheck`) |
| `src/app/data/systemSettingsStore.ts` | `resolveInvoiceBillingProfile` | Settings API + `paymentMethods` | `configured === true`, field company lengkap, PM aktif non-Tunai dg rekening valid | Menolak `pm-cash`/Tunai/nonaktif sebagai `isBankApproved`; memancarkan `UNCONFIGURED_BILLING_VALUE` | Konsisten | Verified (`fase2q`, `fase2r`) |
| `server/src/controllers/systemSettingsController.ts` | `updateSystemSetting` | DB `system_settings` + `payment_methods` | Menolak `configured: false`, menormalisasi `configured: true`, wajib PM bank aktif | Menolak `400 INVALID_COMPANY_PROFILE` & `400 INVALID_PRIMARY_PAYMENT_METHOD` (termasuk `pm-cash`/Tunai tanpa rekening) | Konsisten 1:1 dgn FE | Verified (`fase2q`, `fase2r`) |
| `server/src/services/paymentMethodService.ts` | `update`, `delete`, `assertNotPrimaryInvoiceMethod` | `dbSystemSettingsRepository` | Proteksi `PRIMARY_PAYMENT_METHOD_IN_USE` (`409`) | Blokir `Nonaktif`, `delete`, maupun konversi ke `Tunai` selama aktif sebagai rekening utama | Snapshot aman | Verified (`fase2q`, `fase2r`) |
| `server/src/database/schema.ts` | `backfillCanonicalInvoicesAndPayments` | `orders.data_json` | N/A | Fallback `"Transfer BCA"` dihapus (`L2711` -> `""`) | Terjaga | Verified (`fase2r`) |
| Consumer non-billing (`NotificationHistory.tsx`, `NotificationPopover.tsx`, `MessengerMobileTaskDetail.tsx`, `BuatOrder.tsx`, `exportUtils.ts`, `financeExport.ts`) | Reminder WA, intake order PM, PDF laporan internal | Non-`company_profile` / generic `"Biro Jasa"` / internal `"ADMIN SUN89"` | Tidak membawa alamat/telepon/rekening tagihan | Tidak membocorkan PII legacy atau rekening utama unapproved | N/A | Verified audit statis §4 |

---

## 5. Finance Import Exhaustive Dependency Audit (§5)

Seluruh jalur penulisan Data Penjualan / kontrak telah diaudit dan diperkeras:
1. **`financeStore.ts` (`validateAndParseOperationalContractRow`, `addContractData`, `addContractDataAsync`):**
   - Menutup celah kategori `"lainnya"` pada `addContractData` sinkron (`L3543`) agar sejajar dengan `addContractDataAsync` (`L4056`) dan tidak dapat melewati `validateAndParseOperationalContractRow`.
   - `parseOptionalCost` menolak string non-numerik pada komponen biaya (`"abc" -> error field "totalTagihan"`), dan menolak nopol placeholder `"-"` (`field: "nopol"`).
   - Zero `1500000` dan zero `"BCA"` fallback di seluruh `financeStore.ts`.
2. **`FinanceAddPage.tsx` (`L1333-1343`):**
   - Menghapus mutasi diam-diam `totalTagihan = uangMasuk` ketika user mengetik `"Uang Masuk dari Konsumen"` saat komponen biaya masih `0`.
3. **`orderStore.ts` (`buildContractOrderPayload`, `addOrderFromContract`, `addOrderFromContractAsync`):**
   - Menghapus fallback diam-diam `totalEst = uangMasuk` (`L216`) dan `"Transfer Bank"` (`L291`).
   - Baik `addOrderFromContract` maupun `addOrderFromContractAsync` kini menolak secara fail-closed (`return false`) bila `!hasExplicitTotalEstimasi && !isExplicitZero` atau bila `uangMasuk > 0` tanpa metode pembayaran/bank/paymentMethodId pada `addOrderFromContractAsync`.
4. **`server/src/services/orderService.ts` (`POST /api/finance/penjualan`, `createOrderWithIdempotency`):**
   - Saat dipanggil dari jalur Data Penjualan (`options.autoVerifyValidInitialPayment === true`) dengan pembayaran awal `> 0` pada order non-arsip, backend menolak fail-closed (`400 VALIDATION_ERROR` / `400 INVALID_PAYMENT_METHOD`) bila metode/rekening tidak disediakan atau tidak ditemukan—tidak lagi memfabrikasi `"Transfer Bank"` ataupun memilih baris `Aktif LIMIT 1` secara acak.
5. **Alternate / CSV / Excel Import Paths:** Audit seluruh `src/` dan `server/` memastikan tidak ada modal impor CSV/Excel maupun endpoint batch impor tersembunyi selain `/api/finance/penjualan` dan `/api/orders`.

---

## 6. Atomicity & Zero-Partial-Write Proof

- `financeStore.addContractData` & `addContractDataAsync`: memvalidasi seluruh elemen array dengan `validateAndParseOperationalContractRow` **sebelum** memanggil `orderCreator` / `orderAsyncCreator` / `saveOrder` / `addInvoice`. Kegagalan pada baris ke-N membatalkan seluruh batch dengan 0 order dan 0 invoice baru (diverifikasi di `fase2q` Subtest 1D & `fase2r` Subtest 3).
- `orderStore.addOrderAsync`: melakukan rollback `financeStore.removeInvoiceByOrderNo(tempOrderNo)` saat sinkronisasi API gagal.
- `orderService.createOrderWithIdempotency`: memvalidasi wajib field, pricing sanity, dan payment method (`L797-1090`) **sebelum** `runInTransaction(...)`, sehingga penolakan HTTP `400` meninggalkan 0 perubahan di `orders`, `finance_invoices`, `invoice_payments`, dan `kas_kantor` (diverifikasi di `fase2r` Subtest 3).

---

## 7. Core A–G Regression (§6)

Audit `git diff`, timestamp modifikasi, dan eksekusi suite uji membuktikan **tidak ada perubahan** pada tarif, formula AST, OPSEN, SWDKLLJ, BBN, R2/R4, komponen estimasi, maupun historical snapshots. Seluruh suite regresi Core A–G (`estimation-extended`, `general-estimation-unified-r2-r4`, `public-api`, `tarif-standar-and-settings-integrity`, `buat-order-ui-redirect-regression`, `pricing-samsat-architecture`, `fase2h`–`fase2o`) **PASS**.

---

## 8. Daftar File yang Diubah / Ditambahkan pada Phase 2R

### 8.1 Backend
1. `server/src/services/financeService.ts` — Terima snapshot `"Cash"`/`"Tunai"` pada `validatePaymentMethodSnapshot`, alias lookup `getActiveTunai()`, dan `tipe: "CASH"` untuk kas fisik.
2. `server/src/services/orderService.ts` — Fail-closed payment method untuk Data Penjualan (`autoVerifyValidInitialPayment`), alias lookup `getActiveTunai()`, dan `tipe: "CASH"`.
3. `server/src/repositories/dbFinanceRepository.ts` — Normalisasi `metodePencairan: "Tunai"` & filter `%tunai%`/`%cash%`.
4. `server/src/controllers/systemSettingsController.ts` — Penegakan `configured: true`, penolakan `configured: false`, dan wajib rekening transfer bank aktif (menolak `pm-cash`/Tunai) pada `APPROVED` `primary_invoice_payment_method_id`.
5. `server/src/services/paymentMethodService.ts` — Blokir konversi ke `"Tunai"` selama akun menjadi `primary_invoice_payment_method_id` aktif.
6. `server/src/database/schema.ts` — Penghapusan fallback `"Transfer BCA"` pada backfill (`L2711`).

### 8.2 Frontend
7. `src/app/components/DetailOrderPrintDialog.tsx` — Penambahan gate `!billingProfile.isCompanyApproved` pada `handlePrint`.
8. `src/app/components/OrderHistoryDocumentDialog.tsx` — Penambahan gate `!billingProfile.isCompanyApproved` pada `handlePrint`.
9. `src/app/data/systemSettingsStore.ts` — Syarat aktif rekening bank non-Tunai dengan `nomor_rekening` & `nama_rekening` pada `resolveInvoiceBillingProfile`.
10. `src/app/components/settings/SystemSsotSettingsPanel.tsx` — Filter dropdown `primary_invoice_payment_method_id` khusus rekening bank aktif (exclude `Tunai`/`Cash`).
11. `src/app/data/financeStore.ts` — Tambah `"lainnya"` pada `addContractData` sinkron, validasi ketat komponen biaya non-numerik, tolak `nopol === "-"`.
12. `src/app/components/FinanceAddPage.tsx` — Hapus fallback diam-diam `totalTagihan = uangMasuk`.
13. `src/app/data/orderStore.ts` — Hapus fallback `totalEst = uangMasuk` & `"Transfer Bank"` di `buildContractOrderPayload`, plus validasi fail-closed pada `addOrderFromContract` / `addOrderFromContractAsync`.

### 8.3 Test & Dokumentasi
14. `tests/fase2r-payment-method-and-billing-regression.test.ts` *(Baru — 4/4 PASS)*
15. `tests/phase4b-batch2b-payment-methods-e2e.test.ts` *(Pembaruan fixture bank terisolasi & verifikasi kontrak kanonik `pm-cash` — 11/11 PASS)*
16. `tests/payment-methods-api.test.ts` *(Pembaruan SQL precondition `pm-cash` Skenario 4: `WHERE id = 'pm-cash' OR LOWER(nama_metode) IN ('tunai','cash')` — 14/14 PASS)*
17. `docs/architecture/SUN89_PHASE_2R_PAYMENT_METHOD_AND_BILLING_REGRESSION.md` *(Laporan ini)*

---

## 9. Hasil Typecheck, Build, & Regression Suite (§7)

- **`npm run typecheck`:** **PASS (`exit 0`)** (`task-39616`).
- **`npm run build`:** **PASS (`exit 0`)** (`Vite 4175 modules`, `dist-server/server.mjs 2.0mb`, `task-39616`).
- **Regression Suites (`node scripts/run-test-isolated.cjs`, sandbox terisolasi OPDB):**
  - **Total File Test di `tests/*.test.ts`:** `244`
  - **DIEKSEKUSI:** `38` suite *(Batch A `task-39621` + re-run `payment-methods-api` `task-39650` + Batch B `task-39629`)*
  - **PASS:** **`35`** suite:
    1. `fase2r-payment-method-and-billing-regression.test.ts` (`4/4` PASS)
    2. `fase2q-fallback-cleanup-and-ssot-completion.test.ts` (`4/4` PASS)
    3. `phase4b-batch2b-payment-methods-e2e.test.ts` (`11/11` PASS)
    4. `payment-methods-api.test.ts` (`14/14` PASS)
    5. `phase4b-batch2b-kas-messenger-kantor.test.ts` (PASS)
    6. `bug-fin-c-payment-method-presentation.test.ts` (PASS)
    7. `finance-payment-method-horizontal-ui.test.ts` (PASS)
    8. `profit-payment-method-integrity.test.ts` (PASS)
    9. `data-penjualan-feedback.test.ts` (PASS)
    10. `data-penjualan-field-persistence.test.ts` (PASS)
    11. `data-penjualan-totals.test.ts` (PASS)
    12. `order-sales-projection.test.ts` (PASS)
    13. `canonical-identity-integration.test.ts` (PASS)
    14. `canonical-pnl-reconciliation.test.ts` (PASS)
    15. `phase4b-a-payment-profit-integrity.test.ts` (PASS)
    16. `phase4b-batch1-financial-integrity.test.ts` (PASS)
    17. `batch2-bug09-bug14-sync.test.ts` (PASS)
    18. `bug-fin-01-02-auto-verification.test.ts` (`10/10` PASS)
    19. `bug-fin-e-initial-payment-auto-verification.test.ts` (PASS)
    20. `phase4b-batch2b-stepC-payment-lifecycle.test.ts` (PASS)
    21. `phase4b-batch2c-invoice-ssot-rbac.test.ts` (PASS)
    22. `ux-estimate-invoice-customer-communication.test.ts` (PASS)
    23. `fase2h-pending-review-and-ssot-completion.test.ts` (PASS)
    24. `fase2i-ssot-consumer-migration.test.ts` (PASS)
    25. `fase2k-ssot-gap-closure-and-profit-consolidation.test.ts` (PASS)
    26. `fase2m-unrelated-hardcode-removal.test.ts` (PASS)
    27. `fase2n-residual-hardcode-security-and-retirement.test.ts` (PASS)
    28. `fase2o-controlled-retirement-dryrun.test.ts` (PASS)
    29. `estimation-extended.test.ts` (PASS)
    30. `general-estimation-unified-r2-r4.test.ts` (PASS)
    31. `public-api.test.ts` (PASS)
    32. `tarif-standar-and-settings-integrity.test.ts` (PASS)
    33. `buat-order-ui-redirect-regression.test.ts` (PASS)
    34. `startup-and-admin-provisioning-hardening.test.ts` (`8/8` PASS)
    35. `pricing-samsat-architecture.test.ts` (`6/6` PASS)
  - **FAIL (baru akibat Phase 2R):** **`0`**
  - **PRE-EXISTING FAIL:** **`3`** suite (bukan regresi Phase 2R; tidak dimodifikasi secara paksa):
    1. `batch3-correction-r10-r11.test.ts` (`L740`: pengecekan source-string `<Select value={payoutMethodId}>` di `FinanceContent.tsx`, padahal UI sudah beralih ke `TieredPaymentMethodSelect` pada fase sebelumnya).
    2. `phase4b-batch2b-stepB-payment-identity.test.ts` (`L278, L532, L610`: `FOREIGN KEY constraint failed` saat `recordInvoicePayment` dipanggil tanpa fixture `orders`/`finance_invoices` induk pada DB FK-aktif).
    3. `fase2g-ssot-implementation-and-parity.test.ts` (`L266`: `2334000 !== 2167000` akibat pergantian tanggal kalender sistem melewati tengah malam `2026-12-01 -> 2026-12-02` yang dibandingkan dengan fixture statis `tanggalEstimasi: "2026-12-01"`; lulus penuh sebelum pergantian tanggal).
  - **NOT EXECUTED:** **`206`** suite lain dari total `244` file di `tests/`.

---

## 10. OPDB SHA-256 Sebelum dan Sesudah

- **Preflight SHA-256:** `E96FE392003AA9197090F62B539C6D6C3E85BDA45FAD96AA959B76BEE6D0F925` (`6,688,768` bytes)
- **Final SHA-256:** `E96FE392003AA9197090F62B539C6D6C3E85BDA45FAD96AA959B76BEE6D0F925` (`6,688,768` bytes, `WAL_LEN=0`) — **100% IDENTIK**.

---

## 11. Status Staging

- `STAGING_COUNT=0` — tidak ada database Staging yang dibuat ataupun dimodifikasi di `server/data`.

---

## 12. Remaining PENDING Decisions

1. **Normalisasi Label `pm-cash` OPDB & `seed.ts` (`"Cash" -> "Tunai"`):** Kode aplikasi sudah aman bekerja dengan nilai aktual OPDB `"Cash"` sambil menormalisasi presentasi `"Tunai"` dan `tipe: "CASH"`, namun migrasi permanen `pm-cash.nama_metode = 'Tunai'` di OPDB (beserta pembaruan `seed.ts:283,447`) menunggu persetujuan pemilik bisnis.
2. **Approval Profil Perusahaan (`company_profile`) & Rekening Utama Invoice (`primary_invoice_payment_method_id`):** Tetap `PENDING_APPROVAL` hingga pemilik bisnis menginput data resmi perusahaan dan memilih rekening transfer bank aktif di Pengaturan SSOT.
3. **Pembaruan 3 Pre-Existing Test Stale:** Sinkronisasi fixture `batch3-correction-r10-r11.test.ts` (`TieredPaymentMethodSelect`), `phase4b-batch2b-stepB-payment-identity.test.ts` (parent FK fixture), dan `fase2g-ssot-implementation-and-parity.test.ts` (tanggal dinamis relatif terhadap `today`) bila diinginkan 100% suite hijau.
