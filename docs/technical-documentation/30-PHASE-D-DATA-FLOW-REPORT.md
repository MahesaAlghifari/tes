# 30 — Laporan Penyelesaian Phase D (*Application Flow & Data Flow Documentation*)

> **Status Fase:** **Selesai (Phase D)**  
> **Metode:** Inspeksi statis source code Frontend (`src/`) dan Backend (`server/src/`) secara penuh tanpa membuka database SQLite, tanpa membaca `.env`/kredensial, dan tanpa menjalankan aplikasi, *test*, *build*, atau *lint*.

---

## 1. Ruang Lingkup & Berkas Sumber yang Diinspeksi

Phase D memetakan pergerakan data, transformasi, serialisasi, *layer bypass*, batas persistensi, sinkronisasi, transaksi, serta propagasi/pemulihan error pada seluruh sistem **Admin SUN89**:

- **Frontend Data & Transport Layer:** `src/app/App.tsx`, `src/app/hooks/useActionFeedback.ts`, `src/app/utils/{useLiveSync.tsx,actionErrorClassifier.ts,auditLog.ts,fileCompressor.ts}`, `src/data/storage/{storageTypes,memoryStorage}.ts`, `src/data/repositories/{order,finance,pricing,document,user}Repository.ts`, `src/data/api/api*Provider.ts`, `src/app/data/*.ts`, `src/domain/{order,finance,pricing,messenger}/*.ts`, serta komponen formulir/laporan utama (`BuatOrder`, `OrderTracking`, `FinanceContent`, `DataPenjualan`, `LabaRugiStatementView`, `ProfitReconciliationView`, `DocumentPreviewModal`).
- **Backend Pipeline, Storage & Repository Layer:** `server/src/{server,app}.ts`, `server/src/database/{db,schema}.ts`, `server/src/middleware/{securityHeaders,logger,rateLimiter,auth,validation,errorHandler}.ts`, `server/src/utils/{aliasNormalizer,canonicalHasher,dateNormalizer,timestampSerializer,fileValidation,pricingResolver,pricingSanityCheck,samsatComponentSync,serviceSnapshot}.ts`, `server/src/storage/{documentStorageAdapter,localDiskDocumentStorage}.ts`, seluruh controller dengan atau tanpa bypass (`order`, `finance`, `document`, `user`, `permission`, `wilayah`, `public`, dll.), seluruh service inti (`order`, `costRevisionTracker`, `orderCorrection`, `messenger`, `finance`, `canonicalInvoiceCalculator`, `cashLedgerCalculation`, `invoicePaymentVerification`, `permanentDelete`, `permanentErasure`, `document`, `documentTicket`, `notificationConfig`, `audit`, `pricing`), dan seluruh `server/src/repositories/db*.ts`.

---

## 2. Cakupan Dokumen, Trace & Diagram Phase D (`docs/technical-documentation/`)

| Dokumen | Cakupan Data Flow | Trace & Diagram Tersedia | Status |
|---|---|---|---|
| **[`21-APPLICATION-DATA-FLOW-OVERVIEW.md`](./21-APPLICATION-DATA-FLOW-OVERVIEW.md)** | Model 3 jalur aktual, *persistence boundaries* (SQLite, Disk, *In-Memory Map*, `localStorage`), dan peta bypass lintas sistem. | Overall Application Data Flow (Mermaid) | Selesai |
| **[`22-FRONTEND-DATA-FLOW.md`](./22-FRONTEND-DATA-FLOW.md)** | Hidrasi boot *fail-closed*, perbandingan transport Provider vs. *Direct Fetch*, token & timeout drift, *Optimistic vs. Pessimistic vs. Fire-and-Forget*, sinkronisasi antar-store. | Frontend Data Flow (Mermaid) | Selesai |
| **[`23-API-REQUEST-LIFECYCLE.md`](./23-API-REQUEST-LIFECYCLE.md)** | Urutan 18 langkah request–response, mutasi header struktural, variasi *response envelope*, dan pipeline *rate limiter* / `errorHandler`. | API Request Lifecycle (Mermaid) | Selesai |
| **[`24-BACKEND-DATA-FLOW.md`](./24-BACKEND-DATA-FLOW.md)** | Pipeline backend, peta bypass seluruh controller (`wilayah`, `permission`, `user[customer]`, `document[ticket]`, `public`), `BEGIN IMMEDIATE` / `SAVEPOINT` + karantina koneksi, dan transformasi WIB/UTC. | Backend Data Flow (Mermaid) | Selesai |
| **[`25-ORDER-DATA-FLOW.md`](./25-ORDER-DATA-FLOW.md)** | Pembuatan order, idempotensi `CREATE_ORDER::`, penulisan ganda 28/26 kolom SQL vs `orders.data_json`, `mapRowToOrder` override, revisi Stage 4–6, koreksi, arsip/hapus. | **Trace:** Order Create & Stage Transition + Order Data Flow (Mermaid) | Selesai |
| **[`26-MESSENGER-DATA-FLOW.md`](./26-MESSENGER-DATA-FLOW.md)** | Penurunan tugas dari `orders.data_json`, sanitasi `biayaJasa = 0`, 2 jalur API (`POST` spesifik vs `PUT` progres komponen), & reimbursement → `kas_messenger`. | **Trace:** Messenger Task Complete + Messenger Data Flow (Mermaid) | Selesai |
| **[`27-FINANCE-DATA-FLOW.md`](./27-FINANCE-DATA-FLOW.md)** | Komputasi server vs. klien (`canonicalInvoiceCalculator` vs. `computeCanonicalLabaRugi`), 2 jalur verifikasi bayar, OCC + `payoutIntentManager` (Web Locks), epoch map kas, & Void. | **Trace:** Invoice Payment & Cashback Refund + Finance Data Flow (Mermaid) | Selesai |
| **[`28-MASTER-DATA-AUTH-DOCUMENT-DATA-FLOW.md`](./28-MASTER-DATA-AUTH-DOCUMENT-DATA-FLOW.md)** | Resolusi tarif efektif 4-gerbang, antrean templat estimasi, validasi DB auth & `role_permissions` OCC, erasure `file_deletion_jobs`, upload *magic-bytes* → Disk → Ticket `Map` → Blob URL, notifikasi & audit. | **Trace:** Upload/Preview Dokumen & Update RBAC + 2 Mermaid Diagrams | Selesai |
| **[`29-SYNCHRONIZATION-ERROR-AND-RECOVERY-FLOW.md`](./29-SYNCHRONIZATION-ERROR-AND-RECOVERY-FLOW.md)** | `LiveSyncManager` (45s polling, focus, `BroadcastChannel`), *dead listener* `sun89_order_mutated`, propagasi/sanitasi error, `UNKNOWN_OUTCOME`, dan rollback/non-rollback. | 2 Mermaid Diagrams (Synchronization & Recovery) | Selesai |
| **[`30-PHASE-D-DATA-FLOW-REPORT.md`](./30-PHASE-D-DATA-FLOW-REPORT.md)** | Laporan penyelesaian Phase D, ringkasan temuan, diskrepansi lintas fase, *unknowns*, kepatuhan batasan, & rekomendasi Phase E. | — | Selesai |
| **[`README.md`](./README.md)** | Diperbarui dengan status Phase D, tautan `21`–`30`, observasi arsitektur, dan *Roadmap* terbaru (*Next: Phase E*). | — | Selesai |

---

## 3. Ringkasan Temuan Arsitektur & Aliran Data (*Confirmed*)

1. **Tiga Pola Transport Klien & Bypass Repository:** `Order`, `Finance`, `Pricing`, `Document`, dan `User` memakai `Repository → ApiProvider`, sementara `serviceStore`, `estimationStore`, `paymentMethodStore`, `notificationSettingsStore`, `permissionStore`, `auditLog`, aksi `verifyOrderCostAsync`/`approveDocumentsAsync` (`orderStore`), dan seluruh aksi reimbursement (`financeStore`) melakukan *direct `fetch`* langsung ke API.
2. **Peta Bypass Controller di Backend:** `permissionController` dan `wilayahController` tidak memiliki layer `Service`; `wilayahController`, `userController` (akun web pelanggan), `documentController` (`createAccessTicket`), dan `publicController` mengeksekusi repository atau SQL `db.prepare()` secara langsung (*plus* `wilayahController` menangani error dan memformat responsnya sendiri di luar `errorHandler.ts`).
3. **Model Persistensi Hibrida (Kolom Proyeksi + `data_json` + *Read-Time Enrichment*):**
   - `dbOrderRepository` menulis 28/26 kolom proyeksi SQL sekaligus `data_json` (setelah membuang `costChangeRevisions`), dan saat pembacaan kolom fisik SQL selalu menimpa `data_json` sebelum menempelkan ulang `order_cost_revisions`.
   - `DbFinanceRepository.applyCanonicalCalculation()` menghitung ulang saldo, status, dan proporsional profit invoice secara dinamis dari baris `invoice_payments` (`TERVERIFIKASI`, non-void) pada setiap pembacaan (kecuali status `CANCELLED`).
4. **Sinkronisasi Tanpa WebSocket/SSE:** `LiveSyncManager` bergantung pada polling visibilitas **45 detik**, refresh fokus tab (>10 detik), dan `BroadcastChannel("sun89_order_sync")` + `localStorage["sun89_sync_pulse"]`, ditambah penjaga anti-stale di `ApiOrderProvider` (`nextGetRequestId`), `ApiFinanceProvider` (`kasKantorEpoch`/`kasMessengerEpoch`), `pricingStore` (`operationalTariffFetchSeq`), dan `estimationStore` (`writeQueues`).
5. **Ketahanan Transaksi & Recovery Asimetris:** Backend memakai `BEGIN IMMEDIATE;` / `SAVEPOINT` sinkron + karantina koneksi korup (`_corruptedConnections`). Di klien, *Cashback/Refund* memakai **Web Locks + `localStorage` (`UNKNOWN_OUTCOME`) + OCC `X-Expected-Version`**, sedangkan pembayaran invoice hanya menyimpan `lunasIdempotencyKey` di state React (hilang saat refresh), dan beberapa form admin (`Karyawan`, `Pengguna`, `Profile`) memakai *fire-and-forget* tanpa rollback.

---

## 4. Analisis Diskrepansi Lintas Dokumen & Kode (*Discrepancy Analysis*)

| Finding | Source | Observation | Impact on Data Flow Documentation | Confidence |
|---|---|---|---|---|
| **InMemoryStorage & Token Keys Drift** | `memoryStorage.ts`; `apiOrderProvider.ts` vs `apiFinanceProvider.ts` & store lain | `InMemoryStorage` tidak dipakai oleh `Api*Provider`; fallback token `sun89_auth_token` hanya dibaca sebagian provider/store (`apiOrderProvider`, `apiDocumentProvider`, `serviceStore`, `permissionStore`, `verifyOrderCostAsync`), sedangkan `apiFinanceProvider`, `useLiveSync`, dll. hanya membaca `auth_token`. | Penjelasan penyimpanan klien dan resolusi header autentikasi harus membedakan kedua perilaku per modul. | **Confirmed** |
| **Dead Event Listener `sun89_order_mutated`** | `src/app/utils/useLiveSync.tsx:97, 266` vs seluruh `src/` | `LiveSyncManager` mendengarkan `sun89_order_mutated` untuk `broadcastMutationPulse()`, tetapi tidak ada kode di `src/` yang memancarkan event ini. | Siaran mutasi antar-tab dari aksi UI tidak terjadi otomatis via `window` event tersebut. | **Confirmed** |
| **Tooltip LiveSync `8 dtk` vs `45s` Poll** | `useLiveSync.tsx:6, 512` vs `useLiveSync.tsx:42` | Komentar & tooltip menampilkan `8 dtk`, sedangkan `HEARTBEAT_INTERVAL_MS` bernilai `45000` (45 detik). | Interval polling aktual di dokumentasi dicatat sebagai 45 detik. | **Confirmed** |
| **Client-Side Laba Rugi (`payoutHistory` vs `riwayatPembayaran`) & Post-Pay Refresh** | `labaRugiCanonical.ts:328–338`; `apiFinanceProvider.ts:929–936` | `computeCanonicalLabaRugi` mengecek `statusVerifikasi` di `inv.payoutHistory` (alih-alih `riwayatPembayaran`) sehingga jatuh ke `inv.terbayar`; `recordPayment` tidak me-refresh `/finance/kas-kantor` langsung pasca-bayar (berbeda dengan `payoutCashback` & `void*`). | Data Laba Rugi UI bergantung pada `inv.terbayar`; saldo kas kantor di cache UI baru segar setelah refresh/sync berikutnya. | **Confirmed** |
| **`updateInvoice` Profit Formula vs Read Enrichment** | `dbFinanceRepository.ts:1095–1101` vs `canonicalInvoiceCalculator.ts` | `updateInvoice` menulis `profit_final` non-proporsional (`recognizedRevenue - biayaSamsat`), sementara semua pembacaan menjalankan `applyCanonicalCalculation()` proporsional. | Respons API tetap proporsional kanonikal, namun nilai kolom `profit_final` tersimpan bisa berbeda sementara. | **Confirmed** |
| **Dua Jalur Verifikasi Bayar & Header Idempotensi** | `financeService.verifyPayment` vs `invoicePaymentVerificationService`; `recordPayment` | Jalur `/finance/invoices/:id/payments/:id/verify` tidak menyentuh `orders.data_json`; `ApiFinanceProvider.recordPayment` mengirim `"Idempotency-Key"` (tanpa `X-`), berbeda dari header `"X-Idempotency-Key"` di tempat lain. | Trace verifikasi & header wajib memisahkan jalur `/orders/:no/verify-payment` (UI aktif) vs `/finance/invoices/.../verify`. | **Confirmed** |
| **`CREATE_ORDER` Hash 6 Field vs 11 Field** | `orderService.ts:401–410` vs `canonicalHasher.ts:162–184` | `orderService` memakai `buildCanonicalOrderPayload` lokal (6 field) alih-alih `hashCreateOrderPayload` (11 field di `canonicalHasher.ts`), dan `reserveStmt` menyisipkan kunci tanpa prefix terlebih dahulu. | Menentukan cakupan persis payload yang dianggap konflik idempotensi pembuatan order. | **Confirmed** |
| **Enkapsulasi Error Non-Standar (`wilayahController` & `cors`)** | `wilayahController.ts`; `app.ts:71` | `wilayahController` bypass `errorHandler` dan mengembalikan `{ success: false, message }` tanpa `error` / `timestamp`; error origin `cors` memakai `new Error` tanpa `statusCode` (menjadi HTTP `500`). | Penanganan error klien melihat respons 4xx/500 yang tidak seragam untuk endpoint tersebut. | **Confirmed** |
| **`addContractDataAsync` & `FinanceRepository.setProvider`** | `financeStore.ts:3490`; `orderStore.ts:140`; `financeRepository.ts:135` | `orderStore` hanya mendaftarkan `setOrderCreator` sinkron (bukan `setOrderAsyncCreator`), sehingga `addContractDataAsync` selalu masuk cabang fallback; `FinanceRepository.subscribe` tidak membungkus listener jika `setProvider` dipanggil. | Menggambarkan jalur aktual pembuatan order dari *Data Penjualan*. | **Confirmed** |

---

## 5. Item Berstatus *Partially Confirmed* & *Unknown*

| Item | Status | Keterangan |
|---|---|---|
| Perilaku alur data frontend *Customer Web* eksternal | **Unknown** | Hanya API backend `/api/v1/public` yang berada di repositori ini; komponen UI web pelanggan publik tidak ada di `src/`. |
| Performa / latensi aktual *blocking* SQLite `WAL` & `Atomics.wait` di bawah beban produksi | **Unknown** | Mekanisme `busy_timeout = 5000` dan `Atomics.wait` (maks 3 detik) terkonfirmasi di kode, tetapi metrik runtime produksi berada di luar inspeksi statis. |
| Status eksis/tidaknya pemicu eksternal untuk event `"sun89_order_mutated"` | **Unknown *(kemungkinan Dead Listener)*** | Tidak ditemukan pemanggil di folder `src/`; hanya terverifikasi tidak ada `dispatchEvent` internal. |

---

## 6. Kepatuhan Batasan Ruang Lingkup Phase D

- **Tanpa Modifikasi Kode:** Seluruh perubahan hanya berupa berkas dokumentasi pada `docs/technical-documentation/`; `src/`, `server/`, konfigurasi, skema DB, migrasi, dan `docs/user-manual/` tidak disentuh.
- **Tanpa Akses DB & Rahasia:** Tidak membuka file SQLite operasional/staging, backup, maupun `.env`.
- **Tanpa Pengujian / Runtime:** Tidak menjalankan unit test, E2E/Playwright, build, lint, typecheck, ataupun eksekusi server.

---

## 7. Rekomendasi Fase Berikutnya (**Phase E**)

Tahap berikutnya sesuai peta jalan adalah **Phase E — API Documentation** untuk menyusun katalog referensi API lengkap berdasarkan implementasi aktual, mencakup:
1. Seluruh endpoint internal (`/api/*`) dan publik (`/api/v1/public`, `/api/public`) beserta metode HTTP, header, parameter path/query, schema request body, dan variasi response envelope aktual.
2. Pemetaan setiap endpoint ke middleware otorisasi (`requireRoles`, `requirePermission`, `requireStageAuthority`), kode error (`ApiError`), serta penyelarasan terhadap dokumen OpenAPI historis (bila ada di repositori).
