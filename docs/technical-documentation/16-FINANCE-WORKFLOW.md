# 16 — Alur Keuangan & Pembukuan (*Finance Workflow*)

> **Basis Bukti:** Inspeksi statis Frontend (`src/app/components/Finance.tsx`, `FinanceContent.tsx`, `FinanceAddPage.tsx`, `FinanceDetailPage.tsx`, `DataPenjualan.tsx`, `VoucherRefundDialog.tsx`, `InvoiceDialog.tsx`, `InvoiceA5Dialog.tsx`, `KwitansiA5Dialog.tsx`, `src/app/components/finance/*`, `src/app/data/financeStore.ts`, `src/data/api/apiFinanceProvider.ts`, `src/domain/finance/*`) dan Backend (`server/src/routes/financeRoutes.ts`, `server/src/routes/orderRoutes.ts`, `server/src/controllers/financeController.ts`, `server/src/services/financeService.ts`, `canonicalInvoiceCalculator.ts`, `cashLedgerCalculationService.ts`, `invoicePaymentVerificationService.ts`, `permanentDeleteService.ts`, `server/src/repositories/dbFinanceRepository.ts`).

---

## 1. Pemetaan Implementasi Aktual vs. Flow Terpasang-Tapi-Tak-Terpakai / Dinonaktifkan

Sebelum menelusuri detail transaksi, kode sumber memisahkan modul keuangan ke dalam **tiga status kenyataan**:

| Kategori | Alur / Fitur | Fakta Implementasi Aktual |
|---|---|---|
| **Aktif End-to-End** | Invoice & Belum/Kurang Bayar, `Bayar / Lunasi` (`/invoices/:id/pay`), Verifikasi Pembayaran Order (`/orders/:orderNo/verify-payment`), Cashback/Refund Payout & Complete, Void Payment/Cashback & Void History (`administrator`), Kas Kantor CRUD, Pengeluaran Create/List, Kas Messenger CRUD + Reimbursement Payout/Void, Profit & Rekonsiliasi, Cetak Invoice/Kwitansi A4/A5. | Terhubung penuh UI ↔ API ↔ Service ↔ SQLite. |
| **Aktif di Backend, Tidak Dipanggil UI (*Client-Computed / Unused*)** | `GET /api/finance/laba-rugi` (`/pnl`), `GET /api/finance/cash-reconciliation`, `GET /api/finance/cashback-history`, `POST /api/finance/invoices/:id/complete`, dan `POST /api/finance/invoices/:id/payments/:paymentId/verify` (`/verify-payment`). | `LabaRugiStatementView.tsx` menghitung `computeCanonicalLabaRugi()`, `financeStore` menghitung `computeCashFlowReconciliation()` dan memfilter `cashbackHistory` di klien dari array yang sudah ditarik. Tidak ada tombol UI aktif ke `/invoices/:id/complete` maupun endpoint verify di router finance. |
| **Struktur Data Saja / Dinonaktifkan (*Disabled / Unused*)** | **`internal_transfers`** (`POST /api/finance/transfer/messenger-to-office` & `/office-to-messenger`) dan tabel **`laba_rugi_snapshots`**. | `financeService.ts:3113–3125` melempar **`410 TRANSFERS_DISABLED`** secara eksplisit pada kedua route transfer. Tabel `laba_rugi_snapshots` tidak pernah dibaca/ditulis oleh `financeService` maupun `dbFinanceRepository`. |

---

## 2. Alur Invoice, Tagihan (`Belum & Kurang Bayar`) & Kalkulasi Kanonis

### 2.1 Penciptaan & Sinkronisasi Invoice
- Invoice (`INV-MMYY-NNN`) dibuat otomatis dalam transaksi pembuatan order (`orderService.ts:1220–1253`).
- Pembaruan order via `PUT /api/orders/:orderNo` menyinkronkan pelanggan, total biaya, komponen Samsat/jasa, dan status ke `finance_invoices` sambil tetap mempertahankan status `CANCELLED` bila invoice sudah dibatalkan (`orderService.ts:1801–1933`).
- Tahap Stage 5 `verifyOrderCost` memperbarui `biayaSamsat`, `biayaJasa`, `totalTagihan`, `sisa`, `overpayment`, mengubah `costVerificationStatus = "VERIFIED"` dan `isDraftEstimate = false`.

### 2.2 Perhitungan Kanonis Invoice (`canonicalInvoiceCalculator.ts:73–269` & `paymentMapping.ts:13–63`)
1. `partitionInvoicePayments()` mengisolasi pembayaran per `(order_no, invoice_no)`, mengkarantina baris `is_void === 1` / `VOID`, men-deduplikasi `kas_kantor_id` & `idempotency_key`, lalu membagi pembayaran `TERVERIFIKASI` (*verified*) vs `MENUNGGU_VERIFIKASI` / `MENUNGGU_BUKTI` / `TERCATAT` (*pending*).
2. `verifiedPaid` = jumlah pembayaran `TERVERIFIKASI` (hanya fallback ke `basePaid` bila belum ada baris verifikasi).
3. `sisaTagihan = max(0, totalTagihan - verifiedPaid)` dan `overpayment = max(0, verifiedPaid - totalTagihan)`.
4. **Status Invoice (`paymentMapping.ts`):**
   - `OVERPAID` → *Kelebihan Bayar*
   - `PAID` (`sisa === 0 && (totalTagihan > 0 || isExplicitZero)`) → *Lunas* (`BALANCED`)
   - `PARTIAL` (`verifiedPaid > 0`) → *Kurang Bayar* (`UNDERPAID`)
   - `UNPAID` → *Belum Bayar* (`UNDERPAID`)
5. **Pengakuan Laba & Hold Anomali:** `recognizedRevenue = min(verifiedPaid, totalTagihan)`. Jika `totalTagihan > 0 && biayaSamsat > totalTagihan`, status menjadi **`HOLD_ANOMALY`** (`grossProfit = 0`). Jika normal, COGS dicocokkan proporsional dan `profitStatus` menjadi `REALIZED` saat `sisa === 0 || overpayment > 0`.
6. **Gating Cetak Dokumen (`validateDocumentFinancialData`, `types.ts:639–760`):** `InvoiceDialog.tsx`, `InvoiceA5Dialog.tsx`, dan `KwitansiA5Dialog.tsx` memblokir pratinjau cetak atau kirim ringkasan bila data invoice tidak valid, belum termuat, atau total bernilai nol tanpa snapshot eksplisit. *(Rute `/finance/tagihan` dan tab `"tagihan"` di `FinanceContent.tsx:2964` dialihkan ke `/finance/belum-bayar`).*

---

## 3. Alur Pembayaran & Verifikasi Pembayaran

### 3.1 Pencatatan Pembayaran (`POST /api/finance/invoices/:id/pay`)
- **Aktor:** `administrator`, `finance` dengan izin `finance-tagihan:manage` + `validateInvoicePaymentPayload`.
- **Prasyarat & Penjagaan (`financeService.ts:102–260`):**
  1. Ditolak (`400 INVOICE_ALREADY_PAID`) jika sudah `PAID`/`OVERPAID` dan `sisa <= 0`.
  2. `assertOrderPaymentEligible(order, "PAYMENT")`: kecuali order sudah selesai (`Selesai`, `isArchived`, `currentStep >= 8`), sistem mewajibkan `!isPartialEstimate || isCostVerified` (`COST_VERIFICATION_REQUIRED`), biaya final terisi (`FINAL_COST_NOT_SET`), dan **Stage 6 Supervisi disetujui** (`approvedBySpv || stage6Approved || currentStep >= 7`, `SUPERVISI_NOT_APPROVED`). Order batal ditolak (`ORDER_CANCELLED`).
  3. **Idempotency (`PAYMENT_SUBMISSION`):** Validasi kepemilikan `user_id` (`403`) dan `request_hash`; replay aman tanpa DML ulang atau `409 IDEMPOTENCY_CONFLICT` jika payload berubah.
  4. Validasi metode bayar aktif di `payment_methods` & pembekuan `payment_method_snapshot`.
- **Cabang `autoVerify`:**
  - `FinanceContent.tsx:1060` mengirim `autoVerify: true` → mencatat `invoice_payments` (`TERVERIFIKASI`), **langsung menulis Debit ke `kas_kantor` (`PEMBAYARAN_INVOICE`)**, menghitung ulang invoice, dan menyinkronkan `orders.data_json.payment`.
  - Jika `autoVerify: false` → `MENUNGGU_VERIFIKASI` / `MENUNGGU_BUKTI` tanpa menulis `kas_kantor` atau mengurangi `sisa`.

### 3.2 Dua Jalur Verifikasi Pembayaran di Backend
1. **Jalur Aktif UI (`POST /api/orders/:orderNo/verify-payment` → `financeService.verifyPayment`):**
   - Diizinkan untuk `administrator`, `admin`, `finance` (`finance-tagihan:manage`), dipanggil dari `OrderTracking.tsx`.
   - Otomatis membuat `finance_invoices` bila belum ada, memakai idempotency `PAYMENT_VERIFICATION`, mewajibkan bukti bayar jika nominal `> 0`, menolak target pembayaran ambigu (`422 AMBIGUOUS_PAYMENT_TARGET`), lalu dalam transaksi menyetel `TERVERIFIKASI`, menulis Debit tunggal ke `kas_kantor`, dan menyinkronkan `orders.data_json.payment`.
2. **Jalur Ketat Finance (`POST /api/finance/invoices/:id/payments/:paymentId/verify` & `/verify-payment` → `invoicePaymentVerificationService.verifyInvoicePaymentAtomic`):**
   - Belum dipanggil komponen UI. Mewajibkan UUID `X-Idempotency-Key`, verifikasi ulang aktor DB di dalam transaksi (anti-TOCTOU), menolak invoice draft (`INVOICE_IS_DRAFT`) maupun batal (`INVOICE_CANCELLED`), memvalidasi `payment_method_snapshot`, menulis ke `kas_kantor`, dan menjalankan `recalculateKasKantorRunningBalances()`. *(Tidak langsung memperbarui `orders.data_json`)*.

---

## 4. Alur Data Penjualan (`DataPenjualan.tsx`, `FinanceAddPage.tsx`, `FinanceDetailPage.tsx`)

- **Proyeksi Berbasis Order:** `DataPenjualan.tsx` mengelompokkan seluruh order menjadi kategori layanan kanonis (`perpanjangan-1-tahun` s.d. `lainnya` plus alias lama) melalui `projectOrderToContractRow()`.
- **Form Multi-Draft 3 Tab (`FinanceAddPage.tsx`):** Memungkinkan input hingga beberapa draft transaksi baru (tab `Informasi Order`, `Biaya & Estimasi`, `Pembayaran`) yang menghasilkan order kanonis baru di `orderStore.addOrderFromContract()` dan sekaligus membuat invoice terkait di `financeStore`.
- **Detail Penjualan (`FinanceDetailPage.tsx`):** Menampilkan rincian proyeksi kontrak, komponen Samsat, status pengerjaan, dan status pembayaran per berkas.

---

## 5. Alur Cashback, Refund Kelebihan Bayar & Client Intent Manager

### 5.1 Payout (`POST /api/finance/invoices/:id/cashback-payout`)
- **Aktor:** `administrator`, `finance` (`finance-cashback-pending:manage`).
- **Mekanisme Keamanan (`financeService.ts:1320–1727`):**
  1. Wajib `X-Idempotency-Key` (scope `cashback_payout`) **dan** `expectedVersion` (Optimistic Concurrency Control → `409 CONCURRENT_MODIFICATION` bila `payoutVersion` berubah).
  2. Order batal hanya boleh dipayout jika memiliki `overpayment > 0` (`CUSTOMER_REFUND`); order aktif wajib memiliki biaya final dan Stage 6 Supervisi.
  3. Memvalidasi pagu refund `KELEBIHAN` vs komisi `KOMISI` agar tidak melebihi batas (`ALREADY_PROCESSED` / `EXCEEDS_LIMIT`).
  4. Di dalam `runInTransaction`: mencatat **Kredit di `kas_kantor`** (`CUSTOMER_REFUND` / `PARTNER_COMMISSION`), menambah entri ke `payoutHistory`, menaikkan `payoutVersion`, mengubah `refundStatus` (`PARTIALLY_REFUNDED` | `PROCESSED`) atau `cashbackStatus` (`REALIZED`), menetapkan `cashbackCompletionStatus = "PAID"`, dan menyinkronkan ke `orders.data_json.payment`.

### 5.2 Ketahanan Klien (`payoutIntentManager.ts`) & Penyelesaian (`cashback-complete`)
- **`payoutIntentManager.ts`:** Menyimpan state intent di `localStorage` dengan koordinasi **Web Locks API** (`getOrCreateIntentAsync`) dalam siklus: `DRAFT` → `IN_FLIGHT` → `UNKNOWN_OUTCOME` *(UUID dipertahankan melintasi timeout/refresh)* | `DEFINITIVE_SUCCESS` | `DEFINITIVE_FAILED`, lalu melakukan rekonsiliasi 7 atribut dengan server (`reconcileWithInvoice`) dan cetak bukti via `VoucherRefundDialog.tsx`.
- **Completion (`POST /api/finance/invoices/:id/cashback-complete`):** Mengunci entri yang sudah `"PAID"` menjadi `"COMPLETED"` (`cashbackCompletionStatus = "COMPLETED"`) untuk dipindahkan ke riwayat.

---

## 6. Alur Void (Eksklusif `administrator` / SVP)

- **Void Pembayaran (`POST /api/finance/invoices/:id/payments/:paymentId/void`, `financeService.ts:2055–2238`):**
  - Hanya peran **`administrator`** (`403` bagi `finance`/`admin`) dengan alasan minimal 10 karakter. *(Pengecualian internal: `orderCorrectionService.reviewCorrection("approve")` memanggilnya dengan opsi `{ allowCancelledOrderCorrection: true }` saat menyetujui koreksi pembatalan).*
  - Menulis jurnal pembalik **Kredit `[BATAL/VOID]` ke `kas_kantor`**, menandai `invoice_payments.is_void = 1, status_verifikasi = 'VOID'`, menghitung ulang total invoice, mengembalikan `billingStatus = 'ACTIVE'`, menyinkronkan `orders.data_json.payment`, dan mencatat `VOID_INVOICE_PAYMENT` di `audit_logs`.
- **Void Cashback/Refund (`POST /api/finance/invoices/:id/cashback-payout/void`, `financeService.ts:2246–2445`):**
  - Hanya **`administrator`**; ditolak (`409 CASHBACK_ALREADY_COMPLETED`) jika sudah `"COMPLETED"`. Menulis jurnal pembalik **Debit `[BATAL/VOID]` ke `kas_kantor`**, menandai baris `payoutHistory` sebagai `VOIDED`, memulihkan status `refundStatus`/`cashbackStatus` menjadi `PENDING` / `PARTIALLY_REFUNDED`, dan mencatat audit log.
- **Riwayat Audit Void:** `GET /api/finance/audit/void-history` (`administrator` + `audit-log:view`).

---

## 7. Buku Kas Terpisah, Pengeluaran & Permanent Delete Ledger

### 7.1 Kas Kantor (`kas_kantor`) & Pengeluaran (`pengeluaran`)
- **Tambah Mutasi (`POST /api/finance/kas-kantor`):** Wajib Debit atau Kredit saling eksklusif (`> 0`). `MODAL_AWAL` khusus `administrator`/`admin`. Selain `MODAL_AWAL`, wajib memilih `paymentMethodId` aktif. Mutasi Kredit menolak jika saldo kas kantor akan negatif (`400 INSUFFICIENT_OFFICE_BALANCE`). Setiap mutasi menghitung ulang kolom `saldo` berjalan secara kronologis (`cashLedgerCalculationService.ts`).
- **Edit Mutasi (`PUT|PATCH /api/finance/kas-kantor/:id`):** Memblokir mutasi sistem (`invoice_payments` FK atau auto-entry → `409 SYSTEM_ENTRY_PROTECTED`) dan menolak perubahan yang membuat baris mana pun memiliki saldo negatif (`409 NEGATIVE_BALANCE_VIOLATION`).
- **Pengeluaran (`GET/POST /api/finance/pengeluaran`):** Mencatat pengeluaran umum terkait/tanpa order. *(Catatan: helper lokal `financeStore.updatePengeluaran` tidak memiliki endpoint `PUT` di backend).*

### 7.2 Kas Messenger (`kas_messenger`)
- **Isolasi Akses:** `messenger` hanya boleh membaca mutasi milik `messenger_id`-nya sendiri (`GET /api/finance/kas-messenger`, `403 FORBIDDEN_COURIER_ACCESS`), tanpa hak mutasi.
- **Mutasi (`POST/PUT/PATCH /api/finance/kas-messenger`):** Untuk `admin`, `finance`, `administrator`. Pemasukan (`in` / top-up) wajib `paymentMethodId` aktif; pengeluaran (`out`) memaksa `payment_method_id = NULL` dan mewajibkan saldo kurir cukup (`400 INSUFFICIENT_MESSENGER_BALANCE`). Baris terhubung `reimbursement_id` atau bertanda `[VOID`/`[BATAL` terkunci dari edit (`409 CANNOT_EDIT_LINKED_KAS_MESSENGER`).

### 7.3 Transfer Internal Kas (`TRANSFERS_DISABLED`)
- Meskipun `financeRoutes.ts:301–316` mendaftarkan `POST /api/finance/transfer/messenger-to-office` dan `/office-to-messenger`, implementasi aktif di `financeService.ts:3113–3125` **mengembalikan error `410 TRANSFERS_DISABLED`** (*"Transfer internal langsung antara Kas Kantor dan Kas Messenger telah dinonaktifkan. Catat masing-masing mutasi secara terpisah di domain kas terkait."*).

### 7.4 Penghapusan Permanen Ledger (`DELETE /api/finance/{kas-kantor|kas-messenger|pengeluaran}/:id`)
- Dilayani oleh `permanentDeleteService.ts:42–250`:
  - **Eksklusif `administrator`** (diverifikasi ulang ke SQLite di dalam transaksi write lock).
  - Wajib header `X-Idempotency-Key` (UUID) dan `reason >= 10` karakter.
  - **Pemblokir Fail-Closed:** Menolak hapus `MODAL_AWAL` (`id=1`), baris tertaut `invoice_payments` / `messenger_reimbursements`, maupun penghapusan yang menyebabkan saldo berjalan baris berikutnya turun di bawah nol (`assertNoSubsequentNegativeBalance`). Mencatat snapshot `SELECT *` ke `audit_logs` lalu menghitung ulang saldo berjalan.

---

## 8. Laba Rugi & Rekonsiliasi Kas (`labaRugiCanonical.ts`)

- **`computeCanonicalLabaRugi` (`src/domain/finance/labaRugiCanonical.ts:250–992`):**
  - Mengkarantina invoice anomali ekstrem (`INV-1026-080`, `ORD-1026-080`, `>= 5_000_000_000`) dan invoice batal.
  - Menerapkan pencocokan proporsional COGS Samsat, menahan pengakuan biaya belum terverifikasi/`HOLD_ANOMALY` (`biayaSamsat > totalTagihan`), serta mengecualikan mutasi non-beban (`SAMSAT_PASS_THROUGH`, `CAPITAL_INJECTION`, `CUSTOMER_REFUND`, `PARTNER_COMMISSION`, transfer internal) agar menghasilkan **`labaRugiBersih = totalPendapatanJasa - totalBebanOperasional`**.
- **Rekonsiliasi (`computeCashFlowReconciliation` & `ProfitReconciliationView`):** Menguji konsistensi saldo awal-akhir `kas_kantor` dan `kas_messenger`, serta di endpoint backend (`GET /api/finance/cash-reconciliation`) memeriksa kesesuaian nilai `messenger_reimbursements` (`Dibayar`) terhadap mutasi `kas_messenger`.

---

## 9. Matriks Transisi Status & Diagram Alur Keuangan

### 9.1 Matriks Transisi Billing, Payment & Cashback

| State Awal | Trigger | Kondisi Utama | State Berikutnya | Aktor | Evidence |
|---|---|---|---|---|---|
| *(Order Baru)* | `POST /api/orders` | Order + skema biaya terbentuk | `UNPAID` *(atau `PENDING_VERIFICATION` jika partial)* | Sistem | `orderService.ts:1220` |
| `UNPAID` / `PARTIAL` | `POST /invoices/:id/pay` (`autoVerify=false`) | Order layak bayar (`Stage 6 approved` bila belum selesai) | Payment `MENUNGGU_VERIFIKASI` (sisa belum turun) | `finance`, `administrator` | `financeService.ts:168` |
| Payment `MENUNGGU_*` | `POST /orders/:orderNo/verify-payment` *(atau `/pay` `autoVerify=true`)* | Bukti ada (jika >0), metode aktif | Payment `TERVERIFIKASI` + Debit `kas_kantor` + Invoice `PARTIAL`/`PAID`/`OVERPAID` | `admin`, `finance`, `administrator` | `financeService.ts:512` |
| `PAID` / `PARTIAL` / `OVERPAID` | `POST /payments/:paymentId/void` | `voidReason >= 10` char | Payment `VOID` + Kredit reversal `kas_kantor` + Invoice dihitung ulang | **`administrator` only** | `financeService.ts:2055` |
| `OVERPAID` / ada komisi | `POST /invoices/:id/cashback-payout` | `X-Idempotency-Key` + OCC `expectedVersion` cocok | `PARTIALLY_REFUNDED` / `PROCESSED` / `REALIZED` + Kredit `kas_kantor` + `PAID` | `finance`, `administrator` | `financeService.ts:1320` |
| Cashback `PAID` | `POST /cashback-payout/void` | Belum `COMPLETED`, alasan >= 10 char | Jurnal Debit reversal `kas_kantor` + `PENDING` / `PARTIALLY_REFUNDED` | **`administrator` only** | `financeService.ts:2246` |
| Cashback `PAID` | `POST /invoices/:id/cashback-complete` | Seluruh kewajiban lunas dibayar + OCC cocok | `cashbackCompletionStatus = "COMPLETED"` *(Riwayat)* | `finance`, `administrator` | `financeService.ts:1733` |

### 9.2 Diagram Alur Keuangan & Kontrol Void (Mermaid)

```mermaid
flowchart TD
    ORD_INV["Invoice Order (UNPAID / PARTIAL)"] -->|"POST /invoices/:id/pay"| PAY_MODE{autoVerify?}
    PAY_MODE -->|false| PEND_PAY["Payment: MENUNGGU_VERIFIKASI (Belum masuk Kas)"]
    PEND_PAY -->|"POST /orders/:orderNo/verify-payment"| VER_PAY["Payment: TERVERIFIKASI + Debit kas_kantor"]
    PAY_MODE -->|true| VER_PAY

    VER_PAY --> RECALC{Hitung Sisa Tagihan}
    RECALC -->|"sisa > 0"| PARTIAL["Invoice: PARTIAL (Belum & Kurang Bayar)"]
    RECALC -->|"sisa === 0"| PAID["Invoice: PAID (Lunas)"]
    RECALC -->|"dibayar > totalTagihan"| OVER["Invoice: OVERPAID -> Antrean Cashback/Refund"]

    OVER -->|"Finance/SVP: cashback-payout (Idempotent + OCC)"| CB_PAID["Kredit kas_kantor + Status PAID"]
    CB_PAID -->|"Finance/SVP: cashback-complete"| CB_DONE["COMPLETED (Arsip Riwayat)"]

    VER_PAY -.->|"SVP Only: /payments/:id/void"| VOID_P["Payment VOID + Kredit Reversal kas_kantor"]
    CB_PAID -.->|"SVP Only: /cashback-payout/void"| VOID_C["Debit Reversal kas_kantor -> Status PENDING"]
```

---

## 10. Ringkasan Evidence & Kepercayaan

- **Status Keseluruhan:** **Confirmed** — seluruh endpoint finance, idempotensi, OCC versi, kontrol saldo kas, rekonsiliasi laba rugi, dan aturan eksklusif Void SVP diverifikasi langsung di source code.
- **Diskrepansi Kunci:**
  1. Endpoint transfer kas (`/transfer/*`) ada di router namun sengaja dinonaktifkan permanen dengan `410 TRANSFERS_DISABLED`.
  2. Tabel `laba_rugi_snapshots` ada di skema tanpa kode baca/tulis aktif; UI `LabaRugiStatementView` menghitung `computeCanonicalLabaRugi()` di klien.
  3. Endpoint backend `GET /api/finance/laba-rugi`, `GET /cash-reconciliation`, `GET /cashback-history`, `POST /invoices/:id/complete`, dan `POST /finance/invoices/:id/payments/:paymentId/verify` tersedia di backend tetapi saat ini tidak memiliki pemanggil dari UI `src/`.
