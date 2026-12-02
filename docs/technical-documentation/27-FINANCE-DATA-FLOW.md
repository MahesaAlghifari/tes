# 27 — Aliran Data Keuangan (*Finance Data Flow*)

> **Basis Bukti:** Inspeksi statis pada Backend (`financeRoutes.ts`, `financeController.ts`, `financeService.ts`, `canonicalInvoiceCalculator.ts`, `cashLedgerCalculationService.ts`, `invoicePaymentVerificationService.ts`, `permanentDeleteService.ts`, `dbFinanceRepository.ts`) dan Frontend (`FinanceContent.tsx`, `DataPenjualan.tsx`, `LabaRugiStatementView.tsx`, `ProfitReconciliationView.tsx`, `financeStore.ts`, `apiFinanceProvider.ts`, `src/app/data/penjualanContractData.ts`, `src/domain/finance/{payoutIntentManager,labaRugiCanonical,samsatCogs,dataPenjualanTotals,paymentMapping}.ts`).

---

## 1. Pemetaan Sumber Kalkulasi & Status Persistensi

Modul Keuangan membagi pemrosesan datanya antara komputasi otoritatif di backend dan agregasi/derivasi ulang di frontend:

| Jenis Data / Metrik | Dihitung / Diolah di Mana | Sumber Input & Mekanisme | Status Persistensi | Evidence |
|---|---|---|---|---|
| **Saldo Invoice (`dibayar`, `sisa`, `overpayment`, `status`, `profitStatus`)** | **Server (Read-Time Enrichment)** | `DbFinanceRepository.applyCanonicalCalculation()` menimpa kolom invoice saat kueri lewat `calculateCanonicalInvoiceTotals()` atas baris `invoice_payments` (`TERVERIFIKASI` saja, non-void, deduplikasi `kas_kantor_id` & `idempotency_key`). Dikecualikan bila `status === "CANCELLED"`. | Kolom & `data_json` tersimpan di `finance_invoices`, *di-enrich dinamis saat read*. *(Catatan: `updateInvoice()` sempat menulis `profit_final` non-proporsional, namun semua pembacaan memakai rumus proporsional kanonikal)*. | `canonicalInvoiceCalculator.ts:73–269`, `dbFinanceRepository.ts` |
| **Daftar Profit & Attribution Multi-Metode** | **Server** *(+ Fallback Klien)* | `GET /api/finance/profit` (`dbFinanceRepository.getProfitList`) mengkarantina `INV-1026-080` / `ORD-1026-080` / `>= 5_000_000_000`, menghitung pembagian pembayaran proporsional & rentang WIB. Jika belum termuat, `ApiFinanceProvider.deriveProfitFromInvoices()` membentuk estimasi lokal. | Transient cache di `ApiFinanceProvider.profitData` & `FinanceStore.cachedProfitList`. | `dbFinanceRepository.ts:251–638`, `apiFinanceProvider.ts:691–766` |
| **Saldo Berjalan Kas (`saldo` / `total`)** | **Server (`runInTransaction`)** | `recalculateKasKantorRunningBalances()` & `recalculateKasMessengerRunningBalances()` mengurutkan `ORDER BY substr(tanggal, 1, 10) ASC, created_at ASC, id ASC`. | Kolom `kas_kantor.saldo` & `kas_messenger.total` di SQLite. | `cashLedgerCalculationService.ts:10–122` |
| **Antrean Belum Bayar, Profit Pending & Cashback Pending** | **Klien (`FinanceStore`)** | Dihitung di memori lewat join `this.invoices` × `orderRepository.getByOrderNo()` (`hasFinalCost`, `isSupervisiApproved`, `isPaymentGated`, `nominalKelebihan`). | **Transient** (turunan reaktif di `FinanceStore`). | `financeStore.ts` |
| **Data Penjualan (`projectOrderToContractRow` & Totals)** | **Klien (`penjualanContractData.ts`)** | `FinanceStore.getContractData()` memproyeksikan `orders` + `invoices`; `DataPenjualan.tsx` menjumlahkan footer via `computeDataPenjualanTotals()`. | **Transient** (React + `FinanceStore.contractDatasets`). | `penjualanContractData.ts:883–1203`, `dataPenjualanTotals.ts` |
| **Laporan Laba Rugi (`LabaRugiStatementView`)** | **Klien (`computeCanonicalLabaRugi`)** | Dihitung di browser atas array `invoices`, `pengeluaran`, `kasMessenger`, & `kasKantor` lewat `financeStore.getCanonicalLabaRugi()` (endpoint `GET /api/finance/laba-rugi` & tabel `laba_rugi_snapshots` tidak dipanggil UI). *(Catatan kode: `labaRugiCanonical.ts:328–338` mengecek `statusVerifikasi` di `inv.payoutHistory` alih-alih `riwayatPembayaran`, sehingga selalu jatuh ke fallback `inv.terbayar ?? inv.dibayar`).* | **Transient** (`useMemo` pada `LabaRugiStatementView.tsx`). | `LabaRugiStatementView.tsx`, `labaRugiCanonical.ts:250–992` |
| **Rekonsiliasi Profit (`ProfitReconciliationView`)** | **Hibrida Server + Klien** | Memanggil `GET /api/finance/profit` saat filter aktif (dilindungi `AbortController` + `fetchSeqRef`), lalu digabung 1:1 dengan `getContractData()` & diagregasi di klien. | **Transient** (`serverFilteredProfit`). | `ProfitReconciliationView.tsx:349–412` |
| **Payout Intent (`payoutIntentManager`)** | **Klien (Web Storage + Web Locks)** | Menyimpan intent `DRAFT` / `IN_FLIGHT` / `UNKNOWN_OUTCOME` di kunci `sun89_cashback_intent_${invoiceId}`. | Persisten di browser (`localStorage` → fallback `sessionStorage` → `Map`). | `payoutIntentManager.ts:40–415` |

---

## 2. Aliran Data Pembayaran & Verifikasi Invoice

### 2.1 Pencatatan Pembayaran (`POST /api/finance/invoices/:id/pay`)
1. `FinanceContent.tsx:894–1133` membuat `lunasIdempotencyKey` **hanya pada React component state** *(hilang jika browser di-refresh di tengah `UNKNOWN_OUTCOME`)*.
2. `ApiFinanceProvider.recordPayment()` (`L885–938`) mengirim header **`Idempotency-Key`** *(tanpa prefix `X-`)* dan payload `{ amount, details: { ..., autoVerify: true } }` dengan timeout `15.000ms`.
3. Di dalam `runInTransaction` (`financeService.ts:168–504`): memeriksa `idempotency_keys` (`PAYMENT_SUBMISSION::<key>` & hash SHA-256), validasi kelayakan order (`assertOrderPaymentEligible`), membekukan `payment_method_snapshot`, menyisipkan Debit ke `kas_kantor` (bila `autoVerify: true`) + hitung ulang saldo, menyisipkan `invoice_payments` (`pay-<uuid>`), menghitung ulang `finance_invoices`, menyinkronkan `orders.data_json.payment`, serta mencatat `idempotency_keys` dan `audit_logs`.
4. **Celah Refresh Pasca-Bayar (`apiFinanceProvider.ts:929–936`):** Klien memperbarui `this.invoices[idx]` & `deriveProfitFromInvoices(true)`, **namun tidak otomatis me-refresh `/finance/kas-kantor` atau `/finance/profit`** sampai `initFromApi()`/`refresh()` berjalan.

### 2.2 Perbandingan Dua Jalur Verifikasi Pembayaran Backend
- **Jalur A (`POST /api/orders/:orderNo/verify-payment` → `FinanceService.verifyPayment`):** Dipanggil UI (`OrderTracking.tsx`); memperbarui `invoice_payments`, menyisipkan Debit ke `kas_kantor`, memperbarui `finance_invoices`, dan menulis balik `orders.data_json.payment` + `riwayatKoreksiPembayaran`.
- **Jalur B (`POST /api/finance/invoices/:id/payments/:paymentId/verify` → `verifyInvoicePaymentAtomic`):** Wajib UUID `X-Idempotency-Key`, re-validasi aktor DB di dalam transaksi (*anti-TOCTOU*), validasi `payment_method_snapshot` (mengecualikan baris historis `payment.id <= 7`), menulis ke `kas_kantor` + `invoice_payments`, **tanpa menulis langsung ke `finance_invoices` atau `orders.data_json`** (mengandalkan *read-time enrichment* di `DbFinanceRepository`). Tidak ada komponen UI pemanggil saat ini.

---

## 3. Aliran Data Cashback / Refund, OCC, Web Locks & Void

1. **Web Locks & Intent Klien (`payoutIntentManager.ts:181–388`):**
   - Sebelum mengeksekusi payout, `handleOpenCashbackConfirm()` memanggil `reconcileWithInvoice()` (mencocokkan 7 atribut ke `inv.payoutHistory`) lalu `getOrCreateIntentAsync()` yang mengunci tab dengan `navigator.locks.request("sun89_payout_lock_${invoiceId}", { mode: "exclusive" })` dan menyimpan UUID pada `localStorage["sun89_cashback_intent_${invoiceId}"]`.
   - Siklus state: `DRAFT` → `IN_FLIGHT` → `DEFINITIVE_SUCCESS` *(hapus storage)* | `DEFINITIVE_FAILED` *(hapus storage pada error 4xx)* | `UNKNOWN_OUTCOME` *(pertahankan UUID melintasi timeout/408/429/5xx atau refresh)*.
2. **Eksekusi Payout & OCC Server (`POST /api/finance/invoices/:id/cashback-payout` → `financeService.ts:1320–1727`):**
   - Klien mengirim `X-Idempotency-Key` dan `X-Expected-Version`.
   - Server mengecek `idempotency_keys` (`scope = 'cashback_payout'`, disimpan tanpa prefix scope namun terbaca via fallback lookup `getIdempotencyRecord`), lalu memverifikasi **`expectedVersion === Number(inv.payoutVersion ?? payoutHistory.length)`** → `409 CONCURRENT_MODIFICATION` jika meleset.
   - Di dalam `BEGIN IMMEDIATE`: menyisipkan Kredit ke `kas_kantor`, menambah `PayoutTransactionRecord` (`payout-<uuid>`) ke `finance_invoices.data_json.payoutHistory`, menaikkan `payoutVersion`, memperbarui `refund_status`/`cashback_status`/`cashback_completion_status`, serta menyinkronkan `orders.data_json.payment`. Saat sukses, klien turut me-refresh `GET /finance/kas-kantor`.
3. **Completion (`POST /api/finance/invoices/:id/cashback-complete`):** Mengubah `cashback_completion_status = 'COMPLETED'`, menaikkan `payoutVersion`.
4. **Void (`voidInvoicePayment` & `voidCashbackPayout`, Eksklusif `administrator`):**
   - `voidInvoicePayment`: menyisipkan Kredit `[BATAL/VOID]` ke `kas_kantor`, menandai `invoice_payments.is_void = 1, status_verifikasi = 'VOID'`, menghitung ulang invoice, memulihkan `orders.data_json.payment`.
   - `voidCashbackPayout`: menyisipkan Debit `[BATAL/VOID]` ke `kas_kantor`, menandai entri `payoutHistory` sebagai `VOIDED`, mereset `refund_status` / `cashback_status`.

---

## 4. Aliran Data Buku Kas, Epoch Protection & Permanent Delete

- **Anti-Stale Snapshot di Klien (`ApiFinanceProvider`):** Untuk `kas_kantor` dan `kas_messenger`, provider menyimpan pasangan `pending*` (`Map<tempId, item>`) + `confirmed*` (`Map<id, item>`) serta `kasKantorEpoch` / `kasMessengerEpoch` (`mergeLedgerSnapshot`) sehingga respons `GET` latar yang tertinggal tidak menimpa mutasi optimistik yang baru berjalan.
- **Proteksi Saldo Negatif Berantai (`cashLedgerCalculationService.ts` & `permanentDeleteService.ts`):** Edit mutasi dan hapus permanen (`administrator`-only, wajib UUID `X-Idempotency-Key` + `reason >= 10` char) mengecek `assertNoSubsequentNegativeBalance()` sebelum `COMMIT` dan menulis snapshot penuh `SELECT *` ke `audit_logs`. *(Sementara itu `dbFinanceRepository.deleteKasKantor()` memakai baris pembalik lunak yang dilewati oleh `financeController` yang memanggil `permanentDeleteService`).*
- **Transfer Internal (`internal_transfers`):** Kedua route `/transfer/*` tetap melempar `410 TRANSFERS_DISABLED`.

---

## 5. Trace Tables Aliran Data Keuangan

### 5.1 Trace: Pembayaran Invoice (`FinanceContent.tsx` → `POST /api/finance/invoices/:id/pay`)

| Step | Layer | Source | Action | Data | Destination | Persistence | Evidence |
|---|---|---|---|---|---|---|---|
| 1 | UI | `FinanceContent.tsx` | Validasi gating order, buat `lunasIdempotencyKey` | `invoiceId`, `amount`, `paymentMethod`, `documentId` | `financeStore.recordPayment()` | React State *(transient)* | `FinanceContent.tsx:894–1133` |
| 2 | API Provider | `apiFinanceProvider.ts` | Kirim `POST` dengan timeout 15s | Header `Idempotency-Key`, body `{ amount, details: { autoVerify: true } }` | `/api/finance/invoices/:id/pay` | HTTP POST | `apiFinanceProvider.ts:885–938` |
| 3 | Middleware | `financeRoutes.ts`, `validation.ts` | Auth + `requireRoles("administrator","finance")` + validasi nominal | `req.user`, normalized payment body | `financeController.payInvoice` | — | `financeRoutes.ts:96–103`, `validation.ts:426` |
| 4 | Service + DB TX | `financeService.ts`, `dbFinanceRepository.ts`, `canonicalInvoiceCalculator.ts` | `BEGIN IMMEDIATE`, cek idempotency `PAYMENT_SUBMISSION::`, freeze snapshot metode bayar | Insert Debit `kas_kantor` (+ recalc `saldo`), insert `invoice_payments` (`pay-<uuid>`), update `finance_invoices`, sync `orders.data_json.payment`, `idempotency_keys`, `audit_logs` | SQLite WAL | Persisten SQLite | `financeService.ts:168–504` |
| 5 | Client Update | `apiFinanceProvider.ts` | Update `this.invoices[idx]` & `deriveProfitFromInvoices(true)` *(kasKantor belum di-refresh)* | Normalized `InvoiceBillingRecord` | Store & UI Re-render | Memori Klien | `apiFinanceProvider.ts:920–936` |

### 5.2 Trace: Payout Cashback / Refund (`payoutIntentManager` + OCC → `POST /cashback-payout`)

| Step | Layer | Source | Action | Data | Destination | Persistence | Evidence |
|---|---|---|---|---|---|---|---|
| 1 | UI + Domain | `FinanceContent.tsx`, `payoutIntentManager.ts` | Akuisisi Web Lock `sun89_payout_lock_${id}` & intent `DRAFT → IN_FLIGHT` | UUID `idempotencyKey`, `expectedVersion`, nominal, akun tujuan | `localStorage["sun89_cashback_intent_${id}"]` & `financeStore.payoutCashback()` | `localStorage` + Web Locks | `payoutIntentManager.ts:181–270` |
| 2 | API Provider | `apiFinanceProvider.ts` | Kirim `POST` dengan 2 header pengaman | Header `X-Idempotency-Key` & `X-Expected-Version` | `/api/finance/invoices/:id/cashback-payout` | HTTP POST (15s) | `apiFinanceProvider.ts:1042–1132` |
| 3 | Service + DB TX | `financeService.ts`, `cashLedgerCalculationService.ts` | Cek idempotency `cashback_payout` + OCC `expectedVersion === currentVersion`, `BEGIN IMMEDIATE` | Insert Kredit `kas_kantor` (+ recalc `saldo`), update `finance_invoices` (`payoutHistory[]`, `payoutVersion++`, `refund_status`/`cashback_status`), sync `orders.data_json.payment`, `idempotency_keys`, `audit_logs` | SQLite WAL | Persisten SQLite | `financeService.ts:1320–1727` |
| 4 | Client Recovery / Commit | `apiFinanceProvider.ts`, `payoutIntentManager.ts` | Sukses → `markDefinitiveSuccess` (hapus storage) + refresh `kas-kantor`; Timeout/5xx → `markUnknownOutcome` | `InvoiceBillingRecord` + `kasKantor[]` *(atau retain UUID di storage)* | UI Re-render / `VoucherRefundDialog` | Memori Klien + `localStorage` | `apiFinanceProvider.ts:1096–1130`, `payoutIntentManager.ts:272–388` |

---

## 6. Diagram Aliran Data Keuangan (Mermaid)

```mermaid
flowchart TB
    UI_F["FinanceContent / ProfitReconciliation / LabaRugiStatementView"]
    PIM["payoutIntentManager (Web Lock + localStorage intent)"]

    UI_F <--> FS["FinanceStore (Queues client-side + projectOrderToContractRow)"]
    UI_F <--> PIM
    FS --> AFP["ApiFinanceProvider (Epoch Maps + Timeout 15s / raw fetch)"]

    AFP -->|"POST /pay, /cashback-payout (OCC), /void, /kas-*"| BE_F["FinanceService / verifyInvoicePaymentAtomic / PermanentDeleteService"]

    BE_F -->|"BEGIN IMMEDIATE"| DB_F[("SQLite WAL")]
    DB_F --> IP["invoice_payments"]
    DB_F --> KK["kas_kantor (+ Recalc Saldo)"]
    DB_F --> FI["finance_invoices (Cols + data_json.payoutHistory)"]
    DB_F --> ORD_P["orders.data_json.payment"]
    DB_F --> KM["kas_messenger (+ Recalc Total)"]
    DB_F --> IDEM["idempotency_keys + audit_logs"]

    IP -->|"applyCanonicalCalculation() on read"| AFP
    FS -->|"computeCanonicalLabaRugi() Client-Side"| UI_F
```
