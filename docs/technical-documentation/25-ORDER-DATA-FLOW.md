# 25 — Aliran Data Order (*Order Data Flow*)

> **Basis Bukti:** Inspeksi statis pada Frontend (`BuatOrder.tsx`, `OrderTracking.tsx`, `orderStore.ts`, `apiOrderProvider.ts`, `src/domain/order/*`) dan Backend (`orderRoutes.ts`, `orderController.ts`, `orderService.ts`, `costRevisionTracker.ts`, `orderCorrectionService.ts`, `dbOrderRepository.ts`, `dbOrderCostRevisionRepository.ts`, `dbOrderCorrectionRepository.ts`, `utils/aliasNormalizer.ts`, `utils/serviceSnapshot.ts`).

---

## 1. Aliran Pembuatan Order (*Order Creation Data Flow*)

1. **Form & Kalkulasi Klien (`BuatOrder.tsx` → `orderStore.addOrderAsync`):**
   - State formulir (`formData`, 3 bagian plat, & state estimator R4/R2/Extended) dihitung lewat `calculateCost()` (`estimationEngine` / `pricingStore`) menjadi `costBreakdown`, `cost.snapshot`, `biayaJasa`, `biayaSamsat`, `biayaAntarJemput`, `total`.
   - `handleConfirmCreateOrder()` membuat `submissionSignature` dan menyimpan kunci `idempotencyKeyRef.current` (`REQ-...`), lalu memanggil `orderStore.addOrderAsync()`.
   - `orderStore.buildOrderPayload()` (`L372–591`) menetapkan nomor sementara `ORD-MMYY-###`, menangkap `serviceRequirementsSnapshot`, dan jika `metodeLayanan` cocok `/datang\s*langsung/i` otomatis mengisi `currentStep: 3`, `currentStageName: "Verifikasi Dokumen"`, `pickupCompleted: true`, `isScheduled: true`.
2. **Optimistic Insert & Stripping (`ApiOrderProvider.syncOrderToBackend`, `L604–710`):**
   - Menyisipkan order sementara ke `activeOrders[targetStage]` dan invoice sementara ke `financeStore.addInvoice()`, menghapus `noInvoice`/`payment.invoiceNo` dari payload, lalu mengirim `POST /api/orders` dengan header `X-Idempotency-Key` dan timeout `15.000ms`.
3. **Normalisasi & Idempotensi Server (`orderService.ts:473–1323`):**
   - Middleware `validateOrderCreatePayload` menjalankan `normalizeOrderPayload()` dan `validateOrderPricingSanity()`.
   - `buildCanonicalOrderPayload()` (`L401–410`) menghitung hash SHA-256 atas **6 field** (`customer`, `nomorHP`, `layanan`, `nopol`, `wilayahSamsatAsal`, `totalEstimasi`). *(Catatan:* `canonicalHasher.ts:162–184` mendefinisikan `hashCreateOrderPayload` dengan 11 field tetapi `orderService.ts` memakai fungsi 6-field lokalnya).*
   - Cek idempotensi membaca kunci `CREATE_ORDER::<key>` (dengan fallback tanpa prefix), memverifikasi `user_id` & `request_hash`, lalu menyisipkan reservasi `resource_id = 'IN_PROGRESS'` di `idempotency_keys` (menunggu maksimal 3 detik dengan `Atomics.wait` jika konkuren; menghapus reservasi bila gagal).
4. **Persistensi Ganda Lintas Tabel & Rekonsiliasi Klien:**
   - Di dalam `runInTransaction` (`BEGIN IMMEDIATE`), server menghasilkan `ORD-MMYY-NNN` & `INV-MMYY-NNN` kanonikal, menulis `orders`, `order_status_history` (jika *Datang Langsung*), `finance_invoices`, `audit_logs`, `idempotency_keys` (menyimpan versi tanpa prefix & `CREATE_ORDER::<key>`), dan menautkan `DOC-*` ke `order_documents` via `linkOrderDocuments()`.
   - **Saat sukses:** Klien menghapus order sementara dan menggantinya dengan `payload.data` lalu memanggil `financeStore.reconcileOrderNo(tempOrderNo, canonicalOrderNo, invoiceNo)`.
   - **Saat gagal (*Anti-Ghost Rollback*):** `syncOrderToBackend` & `addOrderAsync` menghapus order & invoice sementara dari memori sambil tetap mempertahankan `idempotencyKeyRef` untuk retry aman (hanya di-reset bila `IDEMPOTENCY_CONFLICT`).

---

## 2. Mutasi `orders.data_json` vs. Kolom Proyeksi SQL (`dbOrderRepository.ts`)

| Operasi Repository | Data yang Ditulis ke Kolom SQL | Transformasi pada `orders.data_json` & *Field Precedence* |
|---|---|---|
| **`saveOrder` (`L341–464`)** | Menulis **28 kolom SQL eksplisit** (`order_no`, `customer`, `nomor_hp`, `layanan`, `nopol`, `current_step`, `current_stage_name`, `payment_status`, `total_biaya`, `is_archived`, `biaya_jasa`, `biaya_antar_jemput`, `nama_penerima_keluar`, `bank_uang_keluar`, `metode_pembayaran_keluar`, `alasan_pending`, `data_json`, `created_at`, `updated_at`, `service_id`, `tanggal_masuk_berkas`, `samsat_asal`, `samsat_tujuan`, `samsat_asal_id`, `samsat_tujuan_id`, `is_cost_verified`, `cost_completeness_status`, `cost_verified_at`, `cost_verified_by`). *(Kolom `customer_id`, `vehicle_id`, `cashback_mitra`, `channel_order`, `created_by_employee_id` hanya ditulis oleh `publicController`, bukan `saveOrder`).* | Membuang `costChangeRevisions` sebelum `JSON.stringify` (`_omitRevisions`, L449). |
| **`updateOrder` (`L466–702`)** | Menggabungkan `{ ...existing, ...updates }`, memperbarui **26 kolom SQL** + `updated_at`. | Mengunci imutabilitas `serviceRequirementsSnapshot` (L597) dan membuang `costChangeRevisions` sebelum `JSON.stringify` (L685). |
| **`mapRowToOrder` (`L79–223`)** | Membaca kolom fisik SQL terlebih dahulu lalu menimpa field duplikat dari `JSON.parse(row.data_json)`. | Menjalankan `serializeUtcTimestamp()` pada timestamp; memaksa `isCostVerified = false` bila `costCompletenessStatus === "PARTIAL_ESTIMATE"`; menormalisasi Stage 8/arsip; menempelkan ulang `costChangeRevisions` dari `order_cost_revisions`. |

---

## 3. Aliran Data Transisi Tahap, Revisi Biaya, Koreksi & Arsip

1. **Edit In-Place (`PUT /api/orders/:orderNo`):** `ApiOrderProvider.updateOrderAsync()` menyaring ~36 field root terproteksi + ~22 field `payment` melalui `sanitizeUpdatesForPut()`. Backend `validateOrderUpdatePayload` juga mengecek `assertNoProtectedFieldViolations` (`403`), lalu `orderService.updateOrder` menyinkronkan perubahan biaya/pelanggan ke `finance_invoices` secara atomik (mempertahankan `CANCELLED`).
2. **Transisi Tahap (`POST /api/orders/:orderNo/advance` & `/rollback`):**
   - `advanceOrder` mencabut seluruh flag status/verifikasi dari `updates` (dan field Stage 6 untuk non-SVP), mengevaluasi prasyarat di DB, menyinkronkan komponen Samsat aktif saat masuk Stage 4 (`syncOrderActiveSamsatComponents`), menulis `orders` + `order_status_history` + `order_cost_revisions` (bila 6→7). Di klien, order dipindah dari array tahap lama ke `activeOrders[serverOrder.currentStageName]`.
   - `rollbackOrder` mengembalikan flag tahap dan jika `targetStep <= 4` menaikkan `samsatCycle` + menandai `taskAcceptance["Jemput Hasil Samsat"]` sebagai `"SUPERSEDED"`, tanpa menghapus pembayaran pada `finance_invoices`.
3. **Revisi Biaya Stage 4–6 (`costRevisionTracker.ts` & `dbOrderCostRevisionRepository.ts`):**
   - Mutasi harga di `PUT /:orderNo` (`recordUpdateOrderCostRevisions` → `MESSENGER`/`ADMIN`) dan Stage 5 `POST /:orderNo/verify-cost` (`recordStage5VerificationRevisions` → `ADMIN`) menyisipkan baris ke `order_cost_revisions` (`MENUNGGU_PERSETUJUAN`). *(Catatan:* Di `OrderTracking.tsx`, `handleSaveReconciliationOnly` memanggil `verifyOrderCostAsync` yang mengaplikasikan snapshot server, lalu memanggil `syncFinalCostToFinance()` yang memicu `PUT` latar tambahan di mana field terproteksi disaring oleh `sanitizeUpdatesForPut`).*
   - Pada Stage 6 `approve-documents` / `advance` 6→7, `approvePendingRevisions()` mengubah seluruh baris pending order menjadi `DISETUJUI`.
4. **Koreksi & Arsip (`orderCorrectionService.ts`, `dbOrderRepository.ts`):**
   - `reviewCorrection("approve")` membatalkan order (`skipRefundPending: true`), mem-void `invoice_payments`, menolkan `finance_invoices` & `orders.data_json.payment`, serta menutup pengajuan di `order_corrections` dalam satu transaksi `BEGIN IMMEDIATE`.
   - `archiveOrder` menyetel `is_archived = 1`; `deleteArchivedOrder` melakukan soft-delete `is_archived = 2` (mempertahankan kontrak di *Data Penjualan*); `hardDeleteOrder` menghapus fisik baris order beserta relasinya (`invoice_payments`, `finance_invoices`, `order_documents`, `order_status_history`, `order_timeline_processes`, `order_messenger_tasks`, `pengeluaran`) dan mengosongkan `kas_kantor.order_no`.

---

## 4. Trace Table Pergerakan Data Order

### 4.1 Trace: Order Create (`BuatOrder.tsx` → `POST /api/orders` → SQLite → Reconcile)

| Step | Layer | Source | Action | Data | Destination | Persistence | Evidence |
|---|---|---|---|---|---|---|---|
| 1 | UI Component | `BuatOrder.tsx` | Validasi & submit konfirmasi | Form state (`customer`, `nopol`, `layanan`, `cost.snapshot`) + `REQ-...` key | `orderStore.addOrderAsync()` | Transient React Ref | `BuatOrder.tsx:1230–1432` |
| 2 | Store | `orderStore.ts` | Bangun payload + invoice optimistis | `OperationalOrder` (`ORD-MMYY-###`, `serviceRequirementsSnapshot`) | `financeStore.addInvoice()` & `ApiOrderProvider` | Memori Klien *(sementara)* | `orderStore.ts:372–591, 657–733` |
| 3 | API Provider | `apiOrderProvider.ts` | Hapus `noInvoice`, tulis ke cache stage, `POST` | JSON order + header `X-Idempotency-Key` | `/api/orders` (timeout 15s) | HTTP POST | `apiOrderProvider.ts:604–743` |
| 4 | Middleware | `orderRoutes.ts`, `validation.ts` | Auth, RBAC, normalisasi alias & sanity check | `req.user` + `req.body` dinormalisasi | `orderController.createOrder` | — | `orderRoutes.ts:105–112`, `validation.ts:47` |
| 5 | Service (Idemp.) | `orderService.ts` | Hash 6-field SHA-256 & reservasi key | `{ key, scope: 'CREATE_ORDER', request_hash, 'IN_PROGRESS' }` | `idempotency_keys` | SQLite (`idempotency_keys`) | `orderService.ts:488–575` |
| 6 | Service + DB TX | `orderService.ts`, `dbOrderRepository.ts`, `dbFinanceRepository.ts` | `BEGIN IMMEDIATE`, nomor monotonik, simpan lintas tabel | 28 kolom SQL + `data_json` (`orders`), `finance_invoices`, `audit_logs`, `order_documents`, `idempotency_keys` | SQLite WAL | Persisten SQLite | `orderService.ts:1121–1300`, `dbOrderRepository.ts:341–464` |
| 7 | Frontend Reconcile | `apiOrderProvider.ts` | Terima `ORD-MMYY-NNN` & `INV-...` kanonikal *(atau rollback bila gagal)* | `canonicalOrder` menimpa `tempOrderNo` | `activeOrders` & `financeStore.reconcileOrderNo` | Memori Klien + Re-render | `apiOrderProvider.ts:652–709` |

### 4.2 Trace: Order Stage Transition (`OrderTracking.tsx` → `POST /api/orders/:orderNo/advance`)

| Step | Layer | Source | Action | Data | Destination | Persistence | Evidence |
|---|---|---|---|---|---|---|---|
| 1 | UI Component | `OrderTracking.tsx` | Cek prasyarat & konfirmasi lanjut tahap | `orderNo`, `targetStage`, `updates` | `orderStore.advanceOrderAsync()` | Transient UI | `OrderTracking.tsx` (`confirmAndAdvance`) |
| 2 | Store & Provider | `orderStore.ts`, `apiOrderProvider.ts` | Backfill tanggal tahap + `POST /advance` | `{ targetStage, updates }` | `/api/orders/:orderNo/advance` (15s) | HTTP POST | `orderStore.ts:924–975`, `apiOrderProvider.ts:978–1036` |
| 3 | Auth & Validation | `auth.ts`, `validation.ts` | Cek `requireStageAuthority` (Stage 6 SVP-only) & larang key terproteksi | `req.user`, `targetStage` | `orderController.advanceOrder` | — | `auth.ts:237–428`, `validation.ts:244–288` |
| 4 | Service + DB TX | `orderService.ts`, `dbOrderRepository.ts`, `dbOrderCostRevisionRepository.ts` | Cek prasyarat DB, strip field terproteksi, `BEGIN IMMEDIATE` | Update `orders` (`current_step`, `current_stage_name`, `data_json`), insert `order_status_history`, approve `order_cost_revisions` (bila 6→7), `audit_logs` | SQLite WAL | Persisten SQLite | `orderService.ts:2060–2356` |
| 5 | Client State Update | `apiOrderProvider.ts` | Pindahkan `serverOrder` antar-bucket stage | `activeOrders[targetStage]` + sync status koleksi Stage 8 ke `financeStore` | Store listeners & UI | Memori Klien | `apiOrderProvider.ts:1011–1035` |

---

## 5. Diagram Aliran Data Order (Mermaid)

```mermaid
flowchart LR
    BO["BuatOrder / OrderTracking"] -->|"Form State / Stage Updates"| OS["orderStore (buildOrderPayload / verifyCost bypass)"]
    OS -->|"Optimistic Invoice + Rollback Hook"| FS["financeStore"]
    OS -->|"sanitizeUpdatesForPut / X-Idempotency-Key"| AOP["ApiOrderProvider (HTTP 15s)"]
    AOP -->|"POST /api/orders & /advance & PUT /:orderNo"| BE_O["orderRoutes -> Validation -> orderController -> orderService"]

    BE_O -->|"BEGIN IMMEDIATE"| TX_O[("SQLite Multi-Table Write")]
    TX_O --> T1["orders (28/26 cols + data_json tanpa revisions)"]
    TX_O --> T2["finance_invoices (Auto-create / Sync biaya & status)"]
    TX_O --> T3["order_cost_revisions (Stage 4/5 Insert, Stage 6 DISETUJUI)"]
    TX_O --> T4["order_status_history + idempotency_keys + order_documents + audit_logs"]

    T1 & T3 -->|"mapRowToOrder (SQL overrides JSON + join revisions)"| AOP
    AOP -->|"Reconcile / Apply Snapshot -> notify()"| BO
```
