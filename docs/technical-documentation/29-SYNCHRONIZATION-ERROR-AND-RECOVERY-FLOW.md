# 29 — Aliran Sinkronisasi, Propagasi Error & Pemulihan (*Synchronization, Error & Recovery Flow*)

> **Basis Bukti:** Inspeksi statis pada Frontend (`src/app/utils/{useLiveSync.tsx,actionErrorClassifier.ts}`, `src/app/hooks/useActionFeedback.ts`, `src/domain/finance/payoutIntentManager.ts`, `src/data/api/{apiOrderProvider,apiFinanceProvider}.ts`, `src/app/data/{orderStore,financeStore,permissionStore,pricingStore,estimationStore}.ts`) dan Backend (`server/src/middleware/{errorHandler,rateLimiter,logger}.ts`, `server/src/database/db.ts`, `server/src/utils/canonicalHasher.ts`, `server/src/services/{order,finance,invoicePaymentVerification,permanentDelete,permanentErasure}Service.ts`).

---

## 1. Mekanisme Sinkronisasi Data Aktual (*No WebSocket / No SSE*)

Inspeksi kode sumber mengonfirmasi bahwa **aplikasi tidak menggunakan WebSocket maupun Server-Sent Events (SSE)**. Sinkronisasi klien–server dan lintas-tab digerakkan oleh mekanisme berikut (`src/app/utils/useLiveSync.tsx`):

1. **Heartbeat Polling Periodik (`HEARTBEAT_INTERVAL_MS = 45000`):**
   - `LiveSyncManager` mengeksekusi `sync({ silent: true })` setiap **45 detik** hanya ketika `document.visibilityState === "visible"` (`useLiveSync.tsx:42, 279–284`). *(Ketidaksesuaian teks kode: komentar baris 6 & tooltip UI baris 512 masih tertulis `8 dtk`)*.
   - Katalog master berat (`pricingStore`, `estimationStore`, `serviceStore`) dibatasi minimal tiap **`300.000ms` (5 menit)** (`MASTER_SYNC_INTERVAL_MS`), kecuali saat klik Reload manual (`!isSilent`) atau sinyal lintas-tab (`includeMaster: true`).
2. **Focus, Visibility & Online/Offline Events (`L221–271`):**
   - Event `focus` dan `visibilitychange` (`visible`) memicu `sync({ silent: true })` dengan *debounce* minimal **10 detik** (`MIN_FOCUS_SYNC_DELAY_MS = 10000`).
   - Event browser `online` / `offline` memanggil `GET /api/health/live` untuk memperbarui status koneksi (`"connected"` vs `"offline"`).
3. **Sinkronisasi Lintas-Tab (`BroadcastChannel` + `localStorage`):**
   - Membuka `BroadcastChannel("sun89_order_sync")` dan fallback event `storage` pada `localStorage["sun89_sync_pulse"]`, memfilter `senderId === CLIENT_TAB_ID` agar tidak memicu tab pengirim, dengan throttle `300ms` dan guard `isReceivingRemotePulse` (`100ms`).
   - **Temuan *Dead Listener* (`useLiveSync.tsx:97, 266`):** `LiveSyncManager` mendaftarkan listener `window.addEventListener("sun89_order_mutated", ...)` untuk menjalankan `broadcastMutationPulse()`, **namun hasil pencarian statis menunjukkan tidak ada satu pun file di `src/` yang memanggil `dispatchEvent` untuk `"sun89_order_mutated"`** — sehingga siaran lintas-tab otomatis dari mutasi lokal tidak terpicu kecuali dikirim manual.
4. **Pengaman *Race Condition* & *Stale Data* per Lapisan:**
   - **`LiveSyncManager`:** `inFlightSync` mencegah dua polling berjalan bersamaan; berhenti bila `!auth_token` atau `permissionStore.getSessionAuthStatus()` berada di `"unauthenticated"`, `"hydrating"`, atau `"forbidden"`.
   - **`ApiOrderProvider`:** Memakai `sessionGeneration`, `currentDataVersion`, `nextGetRequestId` / `latestAppliedGetId` (membuang respons `GET` usang), serta menahan penimpaan saat `inFlightMutationCount > 0`.
   - **`ApiFinanceProvider`:** Memakai `authGeneration` dan pasangan epoch + peta `pending*`/`confirmed*` (`kasKantorEpoch` / `kasMessengerEpoch`) agar `GET` latar tidak menimpa item kas optimistik.
   - **`pricingStore` / `ProfitReconciliationView` / `estimationStore`:** Memakai `operationalTariffFetchSeq`, `AbortController` + `fetchSeqRef`, serta antrean tulis serial `writeQueues` + `writeSeq`.
5. **Sinkronisasi Antar-Store & Reaktivitas Sesi:** `OrderStore` ↔ `FinanceStore` tersinkron via `onPaymentSync` dan `orderRepository.subscribe()`. Sebagian besar store utama berlangganan `permissionStore.subscribe()` untuk membersihkan cache saat sesi berubah/berakhir (kecuali `ApiUserProvider`, `ApiEmployeeProvider`, `notificationSettingsStore`, dan `auditLog`).

---

## 2. Alur Propagasi & Klasifikasi Error (*Error Propagation*)

1. **Sisi Server (`errorHandler.ts:38–107`):**
   - Error bisnis melempar `ApiError(statusCode, code, message, details, { field, retryAfterSeconds })`.
   - Pada `NODE_ENV === "production"`, error `>= 500` disamarkan ke `INTERNAL_SERVER_ERROR`, `details` dihapus, dan **seluruh** status dipindai terhadap pola SQLite/SQL, path file OS, dan *stack frame* agar bocoran internal diganti pesan aman.
   - *(Pengecualian:* `wilayahController.ts` menangkap error di handler dan mengembalikan `{ success: false, message }` secara langsung; error penolakan origin `cors` di `app.ts:71` memakai `new Error(...)` tanpa `statusCode` sehingga menjadi `500`).*
2. **Sisi Klien (`fetchWithTimeout` → `parseApiErrorResponse` → `classifyActionError` → `useActionFeedback`):**
   - `fetchWithTimeout` (`actionErrorClassifier.ts:140–202`) mengubah abort timeout `15s`/`25s` menjadi `ActionApiError(408, "TIMEOUT")` dan kegagalan jaringan menjadi `ActionApiError(0, "NETWORK_ERROR")`. *(Catatan: metode yang masih memakai raw `fetch()` tidak mendapat proteksi timeout ini).*
   - `parseApiErrorResponse` (`L223–300`) langsung memicu `window.dispatchEvent(new CustomEvent("sun89_auth_unauthorized"))` pada **HTTP `401`** (ditangkap `App.tsx:379` untuk `handleLogout`), membaca header `Retry-After`, menyamarkan 5xx, dan mensanitasi pesan via `sanitizeActionMessage()` (menghapus token `Bearer`/`eyJ...`, SQL, stack, & path).
   - `useActionFeedback.runAction()` (`useActionFeedback.ts:131–169`) menjaga tombol dari klik ganda lewat `inFlightKeysRef` (mengembalikan sintetik `409 CONCURRENT_GUARD`) dan memetakan error per kunci tombol tanpa mengganggu tombol/form lain.

---

## 3. Transaksi, Idempotensi, OCC, Web Locks & Pemulihan (*Recovery*)

| Mekanisme | Komponen | Cara Kerja & Perilaku Saat Gagal |
|---|---|---|
| **SQLite Write Lock & Karantina Koneksi** | `db.ts:runInTransaction` | `BEGIN IMMEDIATE;` di top-level, `SAVEPOINT` untuk bersarang; menolak `AsyncFunction`/`Promise`; jika `ROLLBACK` atau `SAVEPOINT` gagal, koneksi dikarantina ke `_corruptedConnections` (`WeakSet`) & `_db` ditutup. |
| **Idempotency Keys (`idempotency_keys`)** | `orderService`, `financeService`, `invoicePaymentVerificationService`, `permanentDeleteService` | Hash SHA-256 payload pada scope `CREATE_ORDER`, `PAYMENT_SUBMISSION`, `PAYMENT_VERIFICATION`, `PERMANENT_DELETE::<TABLE>` (dan pencocokan string untuk `cashback_payout`/`cashback_complete`). Pada `CREATE_ORDER`, reservasi `'IN_PROGRESS'` membuat duplikat konkuren menunggu 3 detik (`Atomics.wait`) dan dihapus bila pembuatan order gagal. |
| **Optimistic Concurrency Control (OCC)** | `payoutCashback`, `completeCashback`, `updateRoleTransactional` | Memeriksa `payoutVersion === expectedVersion` (plus `lastUpdatedAt` pada RBAC) di dalam `BEGIN IMMEDIATE`; melempar `409 CONCURRENT_MODIFICATION` / `CONCURRENCY_CONFLICT` jika berubah. *(Celah UI: `AccessManagement.tsx` belum mengirim `expectedVersion`).* |
| **Web Locks + State `UNKNOWN_OUTCOME`** | `payoutIntentManager.ts` (Cashback/Refund) | Mengakuisisi kunci eksklusif `sun89_payout_lock_${invoiceId}` lalu menyimpan UUID intent ke `localStorage["sun89_cashback_intent_${invoiceId}"]`. Saat timeout / 408 / 429 / 5xx, status menjadi `UNKNOWN_OUTCOME` (UUID dipertahankan melintasi refresh) dan direkonsiliasi 7-atribut oleh `reconcileWithInvoice()`. *(Sebaliknya, `lunasIdempotencyKey` pembayaran invoice hanya hidup di React state sehingga hilang saat refresh).* |
| **Optimistic Rollback vs. Non-Rollback** | `ApiOrderProvider`, `ApiFinanceProvider`, `estimationStore` vs. Adapter Karyawan/Profil | `syncOrderToBackend`, `addKasKantor`, `addKasMessenger`, dan `estimationStore` (`writeSeq` guard) memulihkan state lokal bila request gagal. Sebaliknya, `updateOrder`, `deleteArchivedOrder`, `deleteContractData`, `addKaryawan`/`updateKaryawan`, `ManajemenPengguna`, & `Profile.handleSave` tidak melakukan rollback otomatis ketika backend menolak. |

---

## 4. Diagram Sinkronisasi, Error & Pemulihan (Mermaid)

```mermaid
flowchart LR
    subgraph SYNC_T["Pemicu LiveSyncManager (Tanpa WebSocket/SSE)"]
        T1["Interval 45s (visibilityState=visible)"]
        T2["Tab Focus / Visible (debounce 10s)"]
        T3["Browser Online / Offline (/api/health/live)"]
        T4["BroadcastChannel sun89_order_sync + localStorage sun89_sync_pulse"]
        T5["window 'sun89_order_mutated' (Dead Listener — tak terpicu di src/)"]
    end

    T1 & T2 & T3 & T4 --> SYNC["LiveSyncManager.sync() (inFlightSync lock + Role Endpoint Check)"]
    T5 -.-> SYNC
    SYNC -->|"Silent Refresh"| STORES["orderStore & financeRepository (+ Master tiap 5 menit)"]
    STORES -->|"Epoch / RequestId Guard"| UI_U["React Re-render"]
```

```mermaid
flowchart TD
    ACT["Mutasi API via fetchWithTimeout(15s/25s)"] --> RES_CHK{Status Respons?}
    RES_CHK -->|"200 / 201"| OK["Reconcile Optimistic / Update Cache + Clear Intent"]
    RES_CHK -->|401| EV401["Dispatch 'sun89_auth_unauthorized' -> App.handleLogout()"]
    RES_CHK -->|"400 / 403 / 404 / 422 / 409"| ERR4XX["Sanitize & classifyActionError() -> Rollback Optimistic (jika didukung)"]
    RES_CHK -->|"408 / 429 / 5xx / Network Drop"| UNK["Payout: payoutIntentManager -> UNKNOWN_OUTCOME (Web Lock + localStorage UUID)"]
    UNK -->|"Retry Operator / Reload"| REC["Kirim X-Idempotency-Key + X-Expected-Version sama -> Replay / Reconcile 7-Atribut"]
```
