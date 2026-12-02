# 35 — Kontrak API Finance (`/api/finance/*` — 32 Endpoints)

> **Basis Bukti:** Inspeksi statis [`financeRoutes.ts`](file:///d:/Project%20Sun89Biro%20Jasa/Be/sun89-birojasa-be/server/src/routes/financeRoutes.ts), [`financeController.ts`](file:///d:/Project%20Sun89Biro%20Jasa/Be/sun89-birojasa-be/server/src/controllers/financeController.ts), [`financeService.ts`](file:///d:/Project%20Sun89Biro%20Jasa/Be/sun89-birojasa-be/server/src/services/financeService.ts), [`invoicePaymentVerificationService.ts`](file:///d:/Project%20Sun89Biro%20Jasa/Be/sun89-birojasa-be/server/src/services/invoicePaymentVerificationService.ts), [`permanentDeleteService.ts`](file:///d:/Project%20Sun89Biro%20Jasa/Be/sun89-birojasa-be/server/src/services/permanentDeleteService.ts), `dbFinanceRepository.ts`, `validation.ts`, `apiFinanceProvider.ts`, `financeStore.ts`, `payoutIntentManager.ts`, dan `FinanceContent.tsx`.

---

## 1. Catatan Arsitektur Penting Modul API Finance

1. **Tidak Ada *Rate Limiter* Khusus Finance:** Seluruh 32 *route* hanya tunduk pada global `apiRateLimiter` di [`app.ts:142`](file:///d:/Project%20Sun89Biro%20Jasa/Be/sun89-birojasa-be/server/src/app.ts#L142). Simbol `financialOperationLimiter` **tidak ada** di kode sumber.
2. **Perhitungan Laba Rugi, Cashback History, & Rekonsiliasi Kas Ganda (*Client vs Server*):**
   - Backend menyediakan `GET /api/finance/laba-rugi` (`/pnl`), `GET /api/finance/cashback-history`, `GET /api/finance/cash-reconciliation`, dan `GET /api/finance/invoices/:id`, namun **keempatnya tidak dipanggil oleh Frontend**. UI menghitung Laba Rugi, Riwayat Cashback, Rekonsiliasi Kas, dan pencarian `getInvoiceById` secara lokal di [`financeStore.ts`](file:///d:/Project%20Sun89Biro%20Jasa/Be/sun89-birojasa-be/src/app/data/financeStore.ts).
3. **Header CORS Tidak Sinkron untuk `Idempotency-Key` & `X-Expected-Version`:** `ApiFinanceProvider.recordPayment` mengirim `Idempotency-Key` dan `payoutCashback`/`completeCashback` mengirim `X-Expected-Version`, namun keduanya **tidak masuk daftar `cors.allowedHeaders`** di `app.ts:75`.
4. **Menu Pengeluaran Di-redirect:** `GET /api/finance/pengeluaran` tetap dipanggil saat hidrasi (`ApiFinanceProvider.initFromApi`), tetapi rute UI `/finance/pengeluaran` dialihkan ke `/finance/kas-kantor` (`App.tsx:506,883`), membuat pemanggil UI `POST /pengeluaran` & `DELETE /pengeluaran/:id` menjadi *dead code*.
5. **Penghentian Transfer Kas Langsung (`410 Gone`):** `POST /api/finance/transfer/messenger-to-office` dan `/office-to-messenger` selalu menolak dengan **`410 TRANSFERS_DISABLED`**.

---

## 2. Kontrak Endpoint Tagihan, Pembayaran, & Verifikasi

### 2.1 Daftar & Detail Tagihan, Pembayaran, Profit, & Laba Rugi
| Endpoint | Query / Path | Respons `200` & Error | Pemanggil & Catatan |
|---|---|---|---|
| `GET /api/finance/invoices` | — *(tanpa paginasi/filter)* | `200`: `{ success: true, message: "OK", data: InvoiceBillingRecord[], timestamp }`. | **Frontend-used:** `ApiFinanceProvider.initFromApi`. |
| `GET /api/finance/invoices/:id` | Path: `id` *(Controller memakai `parseInt(req.params.id, 10)`!)* | `200`: `data: InvoiceBillingRecord`; `404 INVOICE_NOT_FOUND`. | **Backend-only.** *Discrepancy:* Service menerima `INV-...`/`ORD-...`, tetapi controller memaksa `parseInt` sehingga ID non-numerik menjadi `NaN` -> `404`. |
| `GET /api/finance/invoices/:invoiceNo/payments` | Path: `invoiceNo` (`INV-...`) | `200`: `data: InvoicePaymentRow[]` (baris aktif non-void dari `invoice_payments` urut `id ASC`). | **Frontend-used:** `FinanceContent.tsx:932,1362` *(Direct `fetchWithTimeout`)*. |
| `GET /api/finance/profit` | Query opsional: `paymentMethodId`, `startDate`, `endDate`, `category` (`"ALL"` diabaikan) | `200`: `data: ProfitRow[]` (mencakup `uangMasuk`, `biayaSamsat`, `matchedCOGS`, `profit`, `grossProfit`, `paymentBreakdown`, `isFinancialAnomaly`, `holdStatus`). Error: `500 PROFIT_QUERY_FAILED`. | **Frontend-used:** `ApiFinanceProvider.initFromApi` & `fetchFilteredProfitList` (`ProfitReconciliationView.tsx:386`). |
| `GET /api/finance/laba-rugi` & alias `GET /api/finance/pnl` | Query opsional: `period` (def `"monthly"`), `startDate?`, `endDate?` | `200`: `data: CanonicalLabaRugiSummary` (`totalPemasukan`, `totalBiayaSamsat`, `grossRevenue`, `grossProfit`, `netProfit`, `pengeluaranKantor`, `pengeluaranMessenger`, `realizedCashback`, `labaRugiBersih`, `combinedTableData`, `chartData`, `quarantinedInvoices`, `anomalyInvoices`, `cashFlowReconciliation`). | **Backend-only** *(UI menghitung lokal di `financeStore.getCanonicalLabaRugi`)*. |

### 2.2 Pencatatan & Verifikasi Pembayaran Tagihan + Penyelesaian
1. **`POST /api/finance/invoices/:id/pay`** (`financeRoutes.ts:96`)
   - **Headers:** `Authorization: Bearer <token>`, `Content-Type: application/json`, opsional `Idempotency-Key` / `X-Idempotency-Key`.
   - **Path:** `id` (bilangan bulat positif ketat).
   - **Body:** `amount` (alias sensitif `nominal`, `jumlah` -> `400 CONFLICTING_ALIASES`), wajib finite `> 0`; opsional `details` (atau root): `paymentMethodId` (`metode_pembayaran_id`/`payment_method_id`) atau `metodePembayaran` (`metode`/`paymentMethod`), `bank`/`namaBank`, `nomorRekening`/`noRekening`, `namaRekening`, `tanggal`, `documentId`, `buktiPembayaran` (`fileUrl`, `fileName`, `fileType`, `documentId`), `catatan`/`notes`/`keterangan`, `idempotencyKey`/`clientRequestId`/`transactionRef`, `autoVerify` (boolean).
   - **Respons:** `200`: `{ success: true, message: "Pembayaran berhasil dicatat.", data: InvoiceBillingRecord, timestamp }` *(termasuk replay idempoten)*. Error: `400` (`VALIDATION_ERROR`, `CONFLICTING_ALIASES`, `INVOICE_ALREADY_PAID`, `ORDER_CANCELLED`, `COST_VERIFICATION_REQUIRED`, `FINAL_COST_NOT_SET`, `SUPERVISI_NOT_APPROVED`, `INVALID_PAYMENT_METHOD`), `403` (`FORBIDDEN`, `IDEMPOTENCY_USER_MISMATCH`, `IDEMPOTENCY_OWNERSHIP_UNVERIFIABLE`), `404` (`INVOICE_NOT_FOUND`, `ORDER_NOT_FOUND`), `409 IDEMPOTENCY_CONFLICT`.
   - **Pemanggil & Discrepancy:** `FinanceContent.tsx:1053` -> `ApiFinanceProvider.recordPayment` mengirim `autoVerify: true` (langsung `TERVERIFIKASI` + menjurnal `kas_kantor` Debit tanpa lewat antrean verifikasi) dan mengirim nama metode sebagai `paymentMethod`/`bank` tanpa `paymentMethodId`.

2. **`POST /api/finance/invoices/:id/payments/:paymentId/verify` & alias `POST /api/finance/invoices/:id/verify-payment`** (`financeRoutes.ts:106,115`)
   - **Headers Wajib:** `X-Idempotency-Key` / `Idempotency-Key` (atau `body.idempotencyKey`) — **wajib format UUID v4** (`/^[0-9a-f]{8}-...$/i`).
   - **Path / Body:** `:id` (ID numerik, `INV-...`, atau `ORD-...`); `:paymentId` pada path (atau `body.paymentId` / `payment_id` pada rute `/verify-payment`), berupa ID numerik atau `pay-<uuid>`.
   - **Respons:** `200`: `{ success: true, data: { paymentId, invoiceNo, orderNo, kasKantorId, nominal, status: "TERVERIFIKASI", paymentMethodId, hasSnapshot }, timestamp }`. Error: `400` (`MISSING_IDEMPOTENCY_KEY`, `INVALID_INVOICE_IDENTIFIER`, `INVALID_PAYMENT_IDENTIFIER`, `INVOICE_IS_DRAFT`, `INVOICE_CANCELLED`, `INVALID_INVOICE_STATUS`, `INVALID_PAYMENT_AMOUNT`, `PAYMENT_VOIDED`, `INVALID_PAYMENT_STATUS`, `INVALID_BUSINESS_DATE`, `PAYMENT_METHOD_SNAPSHOT_INVALID`), `403` (`FORBIDDEN*`, `IDEMPOTENCY_*`), `404` (`INVOICE_NOT_FOUND`, `PAYMENT_NOT_FOUND`), `409` (`INVOICE_IDENTIFIER_AMBIGUOUS`, `PAYMENT_IDENTIFIER_AMBIGUOUS`, `IDEMPOTENCY_CONFLICT`, `PAYMENT_ALREADY_VERIFIED`, `PAYMENT_ALREADY_LINKED`).
   - **Status Pemanggil:** **Backend-only** *(Frontend OrderTracking memanggil `POST /api/orders/:orderNo/verify-payment`)*.

3. **`POST /api/finance/invoices/:id/complete`** (`financeRoutes.ts:150`)
   - **Path:** `id` (`parseInt`). **Body:** Diabaikan server (provider mengirim `{ completedBy }`).
   - **Respons:** `200`: `{ success: true, message: "Tagihan berhasil diselesaikan dan diarsipkan.", data: InvoiceBillingRecord, timestamp }`. Error: `400` (`ORDER_CANCELLED`, `INVOICE_NOT_PAID`, `REFUND_NOT_COMPLETED`, `COST_VERIFICATION_REQUIRED`), `404 INVOICE_NOT_FOUND`, `500 UPDATE_FAILED`.
   - **Status Pemanggil:** **Store/Provider-only (`UI Unused`)** — `ApiFinanceProvider.completeInvoice` & `financeStore.completeInvoice` ada, `FinanceContent.tsx:312` hanya mendeklarasikan *state* mati `selesaiTargetItem`.

---

## 3. Kontrak Endpoint Cashback, Refund, & Void

| Endpoint | Header Wajib & Body | Respons `200` & Error Codes | Pemanggil & Catatan |
|---|---|---|---|
| `GET /api/finance/cashback-history` | — | `200`: `data: InvoiceBillingRecord[]` (`cashbackCompletionStatus === "COMPLETED"` / terealisasi). | **Backend-only** *(UI memakai filter lokal `financeStore.getCashbackHistoryList`)*. |
| `POST /api/finance/invoices/:id/cashback-payout` | **Header wajib:** `X-Idempotency-Key` (atau `body.idempotencyKey`), **Header wajib:** `X-Expected-Version` (atau `body.expectedVersion`, integer `>=0`).<br>**Body:** `{ nominal\|amount, paymentType? ("KELEBIHAN"\|"KOMISI"\|"ALL"), penerima, nomorHP?, bank, noRekening, namaRekening, paymentMethod?, buktiPembayaran, catatan?, tanggal?, payoutId? }`. | `200`: `data: InvoiceBillingRecord` (termasuk replay).<br>Error: `400` (`IDEMPOTENCY_KEY_REQUIRED`, `EXPECTED_VERSION_REQUIRED`, `INVALID_EXPECTED_VERSION`, `VALIDATION_ERROR`, `ORDER_CANCELLED`, `FINAL_COST_NOT_SET`, `SUPERVISI_NOT_APPROVED`, `ALREADY_PROCESSED`, `EXCEEDS_LIMIT`), `404` (`INVOICE_NOT_FOUND`, `ORDER_NOT_FOUND`), `409` (`IDEMPOTENCY_CONFLICT`, `CONCURRENT_MODIFICATION` + `details: { currentVersion, expectedVersion, invoiceId, remainingRefund }`), `500 PAYMENT_FAILED`. | **Frontend-used:** `FinanceContent.tsx:795` -> `financeStore.processCashbackPayment` -> `payoutIntentManager` (Web Locks `sun89_payout_lock_*` + `localStorage`) -> `ApiFinanceProvider.payoutCashback`. |
| `POST /api/finance/invoices/:id/cashback-complete` | Header opsional: `X-Idempotency-Key` / `Idempotency-Key`. Body: `{ catatan?, idempotencyKey?, expectedVersion? }`. *(Controller tidak membaca header `X-Expected-Version`, hanya membaca dari `body.expectedVersion`.)* | `200`: `data: InvoiceBillingRecord`. Error: `400` (`VALIDATION_ERROR`, `INVALID_EXPECTED_VERSION`, `NO_CASHBACK_LIABILITY`, `CASHBACK_NOT_PAID`, `REFUND_NOT_COMPLETED`), `404`, `409` (`IDEMPOTENCY_CONFLICT`, `CASHBACK_ALREADY_COMPLETED`, `CONCURRENT_MODIFICATION`), `500 UPDATE_FAILED`. | **Frontend-used:** `FinanceContent.tsx:5039` -> `financeStore.completeCashback` -> `ApiFinanceProvider.completeCashback`. |
| `POST /api/finance/invoices/:id/payments/:paymentId/void` | SVP `administrator` only. Path `:id` (int positif), `:paymentId` (int atau `pay-<uuid>`). Body: `{ reason }` (`voidReason`/`alasan`, `>= 10` char). | `200`: `data: InvoiceBillingRecord`. Error: `400` (`VALIDATION_ERROR`, `ORDER_CANCELLED`, `PAYMENT_ALREADY_VOIDED`, `PAYMENT_MISMATCH`), `403 FORBIDDEN`, `404` (`INVOICE_NOT_FOUND`, `PAYMENT_NOT_FOUND`). | **Frontend-used:** `FinanceContent.tsx:1352` -> `ApiFinanceProvider.voidInvoicePayment` *(hanya mengirim angka `paymentId`)*. |
| `POST /api/finance/invoices/:id/cashback-payout/void` | SVP `administrator` only. Body: `{ reason (>=10 char), payoutId?, payoutType? ("KELEBIHAN"\|"KOMISI") }`. | `200`: `data: InvoiceBillingRecord`. Error: `400` (`VALIDATION_ERROR`, `ALREADY_VOIDED`, `CASHBACK_NOT_PROCESSED`, **`AMBIGUOUS_PAYOUT_TYPE`**, `INVALID_NOMINAL`), `403`, `404`, `409 CASHBACK_ALREADY_COMPLETED`. | **Frontend-used:** `FinanceContent.tsx:1398` *(hanya mengirim `{ reason }` tanpa `payoutId`/`payoutType`)*. |
| `GET /api/finance/audit/void-history` | SVP `administrator` only. | `200`: `data: { payments: VoidPaymentRow[], cashbacks: VoidCashbackAuditRow[] }`. | **Frontend-used:** `FinanceContent.tsx:1420` -> `ApiFinanceProvider.getVoidAuditHistory`. |

---

## 4. Kontrak Endpoint Kas Kantor, Pengeluaran, Kas Messenger, Rekonsiliasi, & Transfer

| Endpoint | Input (Header / Query / Body) | Respons & Error Codes | Pemanggil & Status |
|---|---|---|---|
| `GET /api/finance/kas-kantor` | — | `200`: `data: KasKantorItem[]` (`id, tanggal, keterangan, status, debit, kredit, saldo, total, penanggungJawab, kategori, orderNo, invoiceNo, paymentMethodId, paymentMethodSnapshot, createdAt`). | **Frontend-used:** `ApiFinanceProvider` (`initFromApi`, `refreshKasKantor`, pasca *payout/void*). |
| `POST /api/finance/kas-kantor` | `{ tanggal, keterangan, status ("Debit"\|"Kredit"\|"Pemasukan"\|"Pengeluaran"), debit?, kredit?, nominal?, penanggungJawab?, kategori?, orderNo?, invoiceNo?, paymentMethodId?\|payment_method_id? (wajib kecuali kategori="MODAL_AWAL") }`. | `201`: `data: KasKantorItem`. Error: `400` (`VALIDATION_ERROR`, `INVALID_BUSINESS_DATE`, `INVALID_TRANSACTION_AMOUNTS`, `ZERO_TRANSACTION_AMOUNT`, `INVALID_PAYMENT_METHOD`, `INSUFFICIENT_OFFICE_BALANCE`), `403 FORBIDDEN` (`MODAL_AWAL` khusus SVP/admin), `404` (`ORDER_NOT_FOUND`, `INVOICE_NOT_FOUND`). | **Frontend-used:** `FinanceContent.tsx:2781` -> `addKasKantorAsync` *(catatan: jalur legacy `FinanceContent:2713` tidak mengirim `payment_method_id`)*. |
| `PUT /api/finance/kas-kantor/:id` & alias `PATCH` | Path: `id`; Body parsial `{ tanggal?, keterangan?, status?, debit?, kredit?, nominal?, penanggungJawab?, kategori?, orderNo?, invoiceNo?, paymentMethodId?, reason?\|editReason? }`. | `200`: `data: KasKantorItem`. Error: `400` (`INVALID_ID`, `INVALID_REASON`, `INVALID_BUSINESS_DATE`, `INVALID_PAYMENT_METHOD`...), `404 NOT_FOUND`, `409` (`SYSTEM_ENTRY_PROTECTED`, `NEGATIVE_BALANCE_VIOLATION`). | **Frontend-used (`PUT`):** `FinanceContent.tsx:2753`. `PATCH` **Backend-only**. |
| `DELETE /api/finance/kas-kantor/:id` | **Header wajib:** `X-Idempotency-Key`/`Idempotency-Key` (UUID). **Body wajib:** `{ reason (>=10 char) }`. *(SVP `administrator` only.)* | `200`: `{ success: true, message, targetId, deletedAt }` *(replay aman)*. Error: `400` (`INVALID_DELETE_REASON`, `MISSING_IDEMPOTENCY_KEY`, `CANNOT_DELETE_INITIAL_CAPITAL`), `403 FORBIDDEN_NOT_SVP`, `404`, `409` (`IDEMPOTENCY_KEY_*_MISMATCH`, `CANNOT_DELETE_VERIFIED_PAYMENT`, `NEGATIVE_BALANCE_VIOLATION`), `500 DELETE_FAILED`. | **Frontend-used:** `FinanceContent.tsx:2765` -> `ApiFinanceProvider.deleteKasKantor`. |
| `GET /api/finance/pengeluaran` | — | `200`: `data: PengeluaranItem[]`. | **Hydration-only** (`initFromApi:536`; tab UI di-redirect). |
| `POST /api/finance/pengeluaran` | `{ tanggal, keterangan, nominal (>0), penanggungJawab?, kategori?, orderNo?, invoiceNo? }`. | `201`: `data: PengeluaranItem`; `400 VALIDATION_ERROR`, `404`. | **Dead-code UI** (`FinanceContent.tsx:2869`, tab tidak terjangkau). |
| `DELETE /api/finance/pengeluaran/:id` | **Header wajib:** UUID idempotency key; **Body:** `{ reason (>=10 char) }`. *(SVP only.)* | `200`: `{ success, message, targetId, deletedAt }`; `409 CANNOT_DELETE_LINKED_REIMBURSEMENT`. | **Dead-code UI** (`ApiFinanceProvider.deletePengeluaran` salah membaca `errorData.message`). |
| `GET /api/finance/kas-messenger` | Query: `messengerId?` (kurir yg menanyakan ID kurir lain ditolak `403 FORBIDDEN_COURIER_ACCESS`). | `200`: `{ success: true, message: "OK", data: KasMessengerItem[], summary: { totalFloatingCash, byMessenger: Array<{ messengerId, nama, total }> }, timestamp }`. Error: `403` (`FORBIDDEN`, `NOT_A_MESSENGER`, `FORBIDDEN_COURIER_ACCESS`). | **Frontend-used:** `ApiFinanceProvider.initFromApi` & `refreshKasMessenger` *(mengabaikan `summary` dan tidak pernah mengirim `?messengerId`)*. |
| `POST /api/finance/kas-messenger` | `{ tanggal, jenis, messenger\|messengerId\|messenger_id, keterangan, in\|debit, out\|kredit, orderNo?, reimbursementId?, receiptUrl?, kategori?, paymentMethodId? (wajib jika in>0, dipaksa null jika out>0) }`. | `201`: `data: KasMessengerItem`. Error: `400` (`VALIDATION_ERROR`, `INVALID_BUSINESS_DATE`, `INVALID_PAYMENT_METHOD`, `INSUFFICIENT_MESSENGER_BALANCE`...), `403`, `404` (`MESSENGER_NOT_FOUND`, `ORDER_NOT_FOUND`, `REIMBURSEMENT_NOT_FOUND`). | **Frontend-used:** `FinanceContent.tsx:2030` -> `addKasMessengerAsync` *(legacy L1812 tanpa `payment_method_id`)*. |
| `PUT /api/finance/kas-messenger/:id` & alias `PATCH` | Path: `id`; Body parsial kas messenger + `reason?\|editReason?`. | `200`: `data: KasMessengerItem`. Error: `400`, `403`, `404`, `409` (`CANNOT_EDIT_LINKED_KAS_MESSENGER`, `SYSTEM_ENTRY_PROTECTED`, `NEGATIVE_BALANCE_VIOLATION`). | **Frontend-used (`PUT`):** `FinanceContent.tsx:2004`. `PATCH` **Backend-only**. |
| `GET /api/finance/cash-reconciliation` | — | `200`: `data: { kasKantor: {...}, kasMessenger: {...}, reimbursements: {...} }`. Error: `500 MISSING_MESSENGER_ID`. | **Backend-only** *(UI memakai `financeStore.getCashFlowReconciliation`)*. |
| `DELETE /api/finance/kas-messenger/:id` | **Header wajib:** UUID idempotency key; **Body:** `{ reason (>=10 char) }`. *(SVP only.)* | `200`: `{ success, message, targetId, deletedAt }`. Error: `400`, `403 FORBIDDEN_NOT_SVP`, `404`, `409` (`CANNOT_DELETE_LINKED_REIMBURSEMENT`, `NEGATIVE_BALANCE_VIOLATION`). | **Frontend-used:** `FinanceContent.tsx:2015`. |
| `POST /api/finance/transfer/messenger-to-office` & `/office-to-messenger` | `{ messengerId, amount, notes, idempotencyKey }` | Selalu **`410 GONE`**: `{ success: false, error: { code: "TRANSFERS_DISABLED", message: "Transfer langsung antar kas tidak lagi didukung..." }, timestamp }` (bila lolos `requireAuth`/`RBAC`). | **Disabled `410`** & tidak digunakan di UI. |

---

## 5. *Trace Table*: Alur *Cashback Payout* (Web Locks + OCC + Idempotency) & Pembayaran Tagihan

```mermaid
sequenceDiagram
    participant UI as "FinanceContent.tsx"
    participant PIM as "payoutIntentManager (Web Locks + localStorage)"
    participant Prov as "ApiFinanceProvider"
    participant BE as "financeController -> financeService"
    participant DB as "SQLite (finance_invoices, kas_kantor, idempotency_keys)"

    UI->>PIM: processCashbackPayment(invoiceId, payload)
    PIM->>PIM: navigator.locks.request("sun89_payout_lock_" + id)
    PIM->>Prov: payoutCashback(id, payload, expectedVersion, idempotencyKey)
    Prov->>BE: POST /api/finance/invoices/:id/cashback-payout
    BE->>DB: Cek idempotencyKey + payoutVersion === expectedVersion
    alt Konflik versi
        DB-->>UI: 409 CONCURRENT_MODIFICATION (currentVersion, remainingRefund)
    else Replay key & payload sama
        DB-->>UI: 200 OK (tanpa DML ulang)
    else Valid & cocok
        DB->>DB: INSERT kas_kantor (Kredit) + UPDATE finance_invoices & orders
        DB-->>UI: 200 OK (InvoiceBillingRecord) -> PIM clear intent
    end
```

| Alur | Langkah | Lapisan & Mekanisme | Hasil & Pemulihan |
|---|---|---|---|
| **Payout Cashback (`POST .../cashback-payout`)** | 1–4 | `FinanceContent` -> `financeStore` -> `payoutIntentManager` -> `ApiFinanceProvider` -> `financeService.payoutCashback` | Memegang *Web Lock* tab browser & menyimpan intent (`sun89_cashback_intent_*`) sebelum *fetch*. Jika timeout/5xx/429, intent berstatus `UNKNOWN_OUTCOME` dipertahankan agar tidak terjadi *double payout* saat rekonsiliasi 7 atribut (`reconcileWithInvoice`). |
| **Record Payment (`POST .../pay`)** | 1–4 | `FinanceContent.tsx:1053` -> `ApiFinanceProvider.recordPayment` -> `validateInvoicePaymentPayload` -> `financeService.recordPayment` | Membaca `Idempotency-Key` / `X-Idempotency-Key`. Karena UI mengirimkan `autoVerify: true`, status pembayaran langsung `TERVERIFIKASI` dan otomatis membukukan entri Debit pada `kas_kantor` di transaksi SQLite yang sama. |
