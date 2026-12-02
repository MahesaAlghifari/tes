# 51 — Integritas Transaksi, Idempotensi, OCC & Proteksi Mutasi

> **Basis Bukti:** Inspeksi statis [`server/src/database/db.ts`](file:///d:/Project%20Sun89Biro%20Jasa/Be/sun89-birojasa-be/server/src/database/db.ts), [`server/src/utils/canonicalHasher.ts`](file:///d:/Project%20Sun89Biro%20Jasa/Be/sun89-birojasa-be/server/src/utils/canonicalHasher.ts), `orderService.ts`, `financeService.ts`, `invoicePaymentVerificationService.ts`, `permanentDeleteService.ts`, `dbPermissionRepository.ts`, `estimationService.ts`, [`src/domain/finance/payoutIntentManager.ts`](file:///d:/Project%20Sun89Biro%20Jasa/Be/sun89-birojasa-be/src/domain/finance/payoutIntentManager.ts), `estimationStore.ts`, `apiOrderProvider.ts`, `apiFinanceProvider.ts`, `apiPricingProvider.ts`, `pricingStore.ts`, dan `useLiveSync.tsx`.

---

## 1. Diagram Siklus Hidup Mutasi & Perlindungan Konkurensi (*Mutation Protection Lifecycle*)

```mermaid
flowchart TB
    subgraph FE_COORD["Koordinasi Klien (Advisory / UX Safeguard)"]
        WL["Web Locks navigator.locks ('sun89_payout_lock_' + id) + localStorage sun89_cashback_intent_*"]
        WQ["Store Queues & Sequences (estimationStore writeQueues/writeSeq, apiOrderProvider inFlightMutationCount, apiFinanceProvider mergeLedgerSnapshot)"]
        SYNC["LiveSyncManager (BroadcastChannel + 45s poll + focus; listener sun89_order_mutated mati)"]
    end

    subgraph BE_TX["Perlindungan Transaksional Backend (Authoritative SQLite)"]
        IDEM["Cek idempotency_keys (key PK, request_hash, user_id; TANPA TTL/expires_at)"]
        TX["runInTransaction: BEGIN IMMEDIATE (write lock awal) atau SAVEPOINT bersarang + Karantina koneksi rusak"]
        OCC["Optimistic Concurrency Control: payoutVersion (payoutCashback wajib / completeCashback opsional) & role_permissions.version/lastUpdatedAt"]
        IN_LOCK["Validasi ulang di bawah lock: status aktor DB, taskAcceptance lock, saldo negatif, & status invoice"]
    end

    WL --> IDEM
    WQ --> TX
    IDEM -- "Payload/Actor Beda" --> ERR["409 IDEMPOTENCY_CONFLICT / 422 (POST /orders) / 403 USER_MISMATCH"]
    IDEM -- "Replay Identik" --> REP["200 OK (Zero DML Replay)"]
    IDEM -- "Kunci Baru" --> TX --> OCC
    OCC -- "Versi Tidak Cocok" --> C409["409 CONCURRENT_MODIFICATION / CONCURRENCY_CONFLICT"]
    OCC -- "Cocok" --> IN_LOCK --> CMT["COMMIT + Simpan idempotency_keys"]
    WL -. "Timeout / 5xx / 429 / 408" .-> UNK["Status UNKNOWN_OUTCOME (UUID dipertahankan) -> 7-Attribute reconcileWithInvoice"]
```

---

## 2. Batas Transaksi SQLite (`server/src/database/db.ts`) & Pengecualian (*Outliers*)

1. **Konfigurasi Koneksi (`L186–192`):** Menetapkan `PRAGMA journal_mode = WAL;`, `PRAGMA foreign_keys = ON;`, dan `PRAGMA busy_timeout = 5000;`. `PRAGMA synchronous` tidak disetel eksplisit (memakai bawaan WAL SQLite).
2. **`runInTransaction(fn, customDb)` (`L236–370`):**
   - **Isolasi Depth & Karantina Koneksi:** Melacak kedalaman per instance dengan `_txDepthMap` (`WeakMap`) dan menandai koneksi gagal rollback dengan `_corruptedConnections` (`WeakSet`, menolak penggunaan ulang dengan `[FATAL_TRANSACTION_CORRUPTION]`).
   - **Larangan Async Ketat:** Menolak `AsyncFunction` sebelum eksekusi (`[TRANSACTION_ASYNC_NOT_SUPPORTED]`) dan me-*rollback* bila nilai balik berupa *Promise/thenable*.
   - **Top-Level (`depth === 0`):** Membuka **`BEGIN IMMEDIATE;`** (mengambil *WAL write lock* sebelum bacaan/tulisan), baru menaikkan depth (`anti-poisoning`). Jika `ROLLBACK;` gagal, koneksi dikarantina, ditutup, dan `_db` dinolkan.
   - **Nested (`depth > 0`):** Memakai `SAVEPOINT sp_<depth>_<rand>` dan `RELEASE SAVEPOINT` / `ROLLBACK TO SAVEPOINT`.
3. **Penanganan `SQLITE_BUSY`:** Hanya `orderService.createOrderWithIdempotency` (`L1318–1320`) menangkap `SQLITE_BUSY` / kode `5` / `"database is locked"` menjadi **HTTP `503 SERVICE_UNAVAILABLE`**. Seluruh endpoint lain melemparkan error ke `errorHandler.ts` sehingga berujung **HTTP `500`** (`INTERNAL_SERVER_ERROR` di produksi).
4. **Pengecualian Transaksi (`Outliers`, `BL-DISC-24`):**
   - `permanentErasureService.ts:578, 866` mengeksekusi `BEGIN IMMEDIATE;` & `ROLLBACK;` mentah, melewati `_corruptedConnections` & `_txDepthMap`.
   - `transactionResetService.ts:535, 629` memakai `BEGIN TRANSACTION;` (deferred lock, bukan `BEGIN IMMEDIATE`).
   - `estimationService.ts:76–178`, `financeService.deleteKasMessenger` (`3096–3110`), dan `orderService.clearArchivedOrders` (`2866–2882`) melakukan tulisan repositori + audit log **di luar `runInTransaction`**.

---

## 3. Arsitektur Idempotensi & Occ (*Optimistic Concurrency Control*)

### 3.1 Perbandingan Idempotensi Lintas Endpoint (`idempotency_keys`)
Tabel `idempotency_keys` (`schema.ts:865–875`) menyimpan `(key PK, scope, user_id, request_hash, resource_id, response_json, created_at)` **tanpa kolom `expires_at`, tanpa TTL, dan tanpa job pembersihan berkala (`BL-DISC-23`)**.

| Endpoint | Wajib? | Format Key & Lookup | Hashing | Cek `user_id` | Kode Konflik | Catatan & Asimetri |
|---|---|---|---|---|---|---|
| `POST /api/orders` (`orderService.ts:473`) | Opsional (`X-Idempotency-Key` / `clientRequestId`) | Cek `CREATE_ORDER::${key}` lalu `key` tanpa prefiks. Pra-tx sisip `IN_PROGRESS` **tanpa prefiks**! | `buildCanonicalOrderPayload` SHA-256 *(beda dari `canonicalHasher.ts:162`)* | Ya (`403`), **tetapi dilewati pada cabang race polling `Atomics.wait`**! | **`422`** (`IDEMPOTENCY_CONFLICT`) | Asimetri kunci (`BL-DISC-22`): polling race `getStmt` tidak cocok jika baris awal berprefiks `CREATE_ORDER::`; transaksi menulis 2 baris sekaligus! |
| `POST /finance/invoices/:id/pay` | Opsional (`Idempotency-Key` / `X-` / body) | `PAYMENT_SUBMISSION::${key}` (+ fallback unprefixed) | `hashPaymentSubmissionPayload` SHA-256 | Ya (`403`, termasuk NULL untuk non-admin) | **`409`** | Replay nol-DML mengembalikan `getInvoiceById(id)`. |
| `POST /finance/.../verify` & `/verify-payment` | **Wajib UUID** (`400 MISSING_IDEMPOTENCY_KEY`) | Ketat `PAYMENT_VERIFICATION::${key}` di dalam transaksi | SHA-256 JSON 7 field termasuk `actorId` | Ya (`403`) + cek `resource_id === payment.id` | **`409`** | Mengembalikan `JSON.parse(response_json)` tersimpan. |
| `POST /orders/:orderNo/verify-payment` | Opsional (`idempotency-key` / body / `clientRequestId`) | `PAYMENT_VERIFICATION::${key}` | `hashPaymentVerificationPayload` SHA-256 | Cek `!==` bila terisi *(tidak tolak NULL `user_id`)* | **`409`** | Mengembalikan state live `{ order, invoice, payment, kasItem, isReplay: true }`. |
| `POST /finance/.../cashback-payout` | **Wajib** (`X-Idempotency-Key` / body) | Disimpan **tanpa prefiks** (`scope: "cashback_payout"`) | String mentah `${id}:${nom}:${pType}:...` *(bukan SHA-256)* | **Tidak dicek** (`BL-DISC-23`) | **`409`** | Re-query `getInvoiceById(id)`. |
| `POST /finance/.../cashback-complete` | Opsional | Disimpan **tanpa prefiks** (`scope: "cashback_complete"`) | String mentah `${id}:complete-cashback:${notes}` | **Tidak dicek** | **`409`** | Re-query `getInvoiceById(id)`. |
| `DELETE /finance/(kas-*\|pengeluaran)/:id` | **Wajib UUID** | `PERMANENT_DELETE::${TABLE}::${key}` | SHA-256 `{ table, id, reason, actorId }` | **`409 IDEMPOTENCY_KEY_ACTOR_MISMATCH`** | **`409`** | Replay nol-DML tanpa menulis audit log baru. |

### 3.2 Aturan Optimistic Concurrency Control (OCC)
- **`payoutCashback` (`financeService.ts:1479–1504`):** Wajib `expectedVersion` (body prioritas di atas header `X-Expected-Version`) dibandingkan terhadap `inv.payoutVersion ?? payoutHistory.length` -> `409 CONCURRENT_MODIFICATION`, lalu menaikkan `payoutVersion + 1`. *(Catatan: `voidCashbackPayout` tidak mengecek maupun menaikkan `payoutVersion`, `BL-DISC-23`.)*
- **`completeCashback` (`financeService.ts:1776–1789`):** OCC opsional (hanya jika `body.expectedVersion` dikirim; header `X-Expected-Version` tidak dibaca controller), menaikkan `payoutVersion + 1`.
- **`role_permissions` (`dbPermissionRepository.ts:310–381`):** OCC dual opsional (`expectedVersion !== currentVersion` dan fallback `lastUpdatedAt !== row.updated_at`) -> `409 CONCURRENCY_CONFLICT`.
- **Modul Tanpa OCC (`last-write-wins`):** `PUT /api/orders/:orderNo`, `estimation_templates`, dan `pricing` tidak memakai version lock.

---

## 4. Matriks Mekanisme Perlindungan Mutasi (*Protection Mechanism Matrix*)

| Lapisan | Mekanisme | Cakupan | Garansi Nyata vs Batasan (Static Verification) |
|---|---|---|---|
| **Backend SQLite** | `runInTransaction` (`BEGIN IMMEDIATE` / `SAVEPOINT`) + Karantina | Mutasi Order, Finance, RBAC, Permanent Delete | **Terbukti atomik & serialisasi penulisan SQLite** pada koneksi tunggal (`busy_timeout=5000`); *outlier* raw SQL / non-tx tetap ada (`BL-DISC-24`). |
| **Backend API** | `idempotency_keys` + OCC (`payoutVersion` & `role_permissions`) | Pembuatan Order, Bayar/Verifikasi, Payout/Complete Cashback, Delete Permanen, RBAC | **Terbukti anti-duplikasi & anti-lost-update** pada jalur terkait; kunci tanpa TTL, `CREATE_ORDER::` punya celah race `IN_PROGRESS`, cashback tanpa cek `user_id` (`BL-DISC-22`, `BL-DISC-23`). |
| **Frontend Cross-Tab Payout** | `PayoutIntentManager` (`navigator.locks` + `localStorage` + `UNKNOWN_OUTCOME` + 7-attribute `reconcileWithInvoice`) | Cashback Payout (`FinanceContent.tsx:534–888`) | **Koordinasi UX + Proteksi Retry Lintas Tab:** Mencegah rotasi UUID pada timeout/5xx/429/408; jatuh ke `sessionStorage`/`memoryStore` (tanpa proteksi lintas tab) bila `localStorage`/Web Locks tak tersedia. |
| **Frontend Single-Tab Serialization** | `estimationStore.writeQueues` + `writeSeq`; `apiOrderProvider` `inFlightMutationCount` / `latestAppliedGetId`; `apiFinanceProvider` `mergeLedgerSnapshot`; `apiPricingProvider` `servicePricingMutationSeq` | Store & Provider | **Mencegah race lokal dalam 1 tab** dan mencegah stale GET menimpa mutasi terbaru; **tidak** mengunci antar-tab browser. |
| **Frontend Sync & Wrapper Legacy** | `useLiveSync` (`BroadcastChannel` + `45000ms` heartbeat); Wrapper *fire-and-forget* & optimis tanpa rollback | Refresh UI & aksi legacy (`deleteArchivedOrder`, `clearArchivedOrders`, `financeStore.resolveInvoice`, `pricingStore` mutation wrappers) | `sun89_order_mutated` tidak pernah dikirim (`dead listener`); `deleteArchivedOrder`, `clearArchivedOrders`, `financeStore.resolveInvoice` (tidak di-`await` oleh `completeInvoice`), `updatePengeluaran` (memori lokal saja), dan `updateSamsatPrice` dapat menyimpang diam-diam dari server (`BL-DISC-25`). |
