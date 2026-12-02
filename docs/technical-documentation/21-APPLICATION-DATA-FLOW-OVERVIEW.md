# 21 — Gambaran Umum Aliran Data Aplikasi (*Application & Data Flow Overview*)

> **Basis Bukti:** Inspeksi statis lintas lapisan Frontend (`src/main.tsx`, `src/app/App.tsx`, `src/app/data/*`, `src/data/repositories/*`, `src/data/api/*`, `src/data/storage/*`, `src/domain/*`, `src/app/utils/*`) dan Backend (`server/src/server.ts`, `server/src/app.ts`, `server/src/middleware/*`, `server/src/routes/*`, `server/src/controllers/*`, `server/src/services/*`, `server/src/repositories/*`, `server/src/database/db.ts`, `server/src/storage/*`).

---

## 1. Ruang Lingkup & Model Arsitektur Aliran Data Aktual

Dokumen ini memetakan **bagaimana data dan permintaan HTTP benar-benar bergerak** di dalam sistem **Admin SUN89** — mencakup Frontend React SPA, Backend Express.js, penyimpanan SQLite + Disk + *In-Memory State*, sinkronisasi latar belakang, propagasi *error*, serta pengecualian di mana modul **melewati (*bypass*) lapisan arsitektur standar**.

Secara konseptual, aplikasi dirancang menuju alur berlapis:
`UI Component → Store/Hook → Repository → ApiProvider → HTTP → Middleware → Route → Controller → Service → DB Repository → SQLite/Disk → Response → Store Update → UI`.

Namun inspeksi kode sumber membuktikan adanya **tiga pola pergerakan data yang berjalan berdampingan** di repositori ini:

| Jalur Aliran Aktual | Modul Pengguna | Lapisan yang Dilewati (*Bypass*) | Sumber Bukti |
|---|---|---|---|
| **Pola Berlapis Penuh** | `Order` (aksi async standar), `Finance` (invoice/kas/profit/void), `Pricing` (komponen/tarif), `Documents` (upload/ticket), `User` (staf CRUD) | Tidak ada bypass *(catatan: `documentController.createAccessTicket` tetap menyentuh DB repo langsung untuk cek kepemilikan)* | `orderStore.ts`, `financeStore.ts`, `pricingStore.ts`, `orderRepository.ts`, `financeRepository.ts` |
| **Bypass Layer Klien (*Direct Fetch* dari Store/Adapter)** | `serviceStore`, `estimationStore`, `paymentMethodStore`, `notificationSettingsStore`, `permissionStore`, `auditLog`, `orderStore` (`verifyOrderCostAsync`, `approveDocumentsAsync`), `financeStore` (*reimbursement*), `LiveSyncManager` | Melewati `src/data/repositories/*` & `src/data/api/*Provider.ts`; Store langsung memanggil `fetch` / `fetchWithTimeout` ke `/api/*` | `permissionStore.ts:560`, `serviceStore.ts:259`, `estimationStore.ts:197`, `orderStore.ts:1376, 1429`, `financeStore.ts:4032` |
| **Bypass Layer Server (*Direct DB / Repo / Error Handling* dari Controller)** | `permissionController`, `wilayahController`, `userController` (akun web pelanggan), `publicController` (auth/profil/kendaraan/tracking), `documentController` (cek tiket) | Melewati `server/src/services/*`; `wilayahController` juga mengeksekusi SQL mentah di controller dan menangani error secara lokal (*bypass* `errorHandler.ts`) | `permissionController.ts`, `wilayahController.ts:259–290`, `userController.ts:23–124`, `publicController.ts` |

---

## 2. Diagram Gambaran Umum Aliran Data Aplikasi (Mermaid)

```mermaid
flowchart TB
    UI["Frontend UI Components & Pages (React 18/19)"]

    subgraph FE_STATE["Lapisan State & Adapter Klien"]
        STORES["Pub/Sub Stores (orderStore, financeStore, pricingStore, serviceStore, estimationStore, paymentMethodStore, permissionStore, notificationSettingsStore)"]
        ADAPTERS["Adapters & Domain (dashboardAdapter, messengerTaskAdapter, penjualanContractData, notificationAdapter, labaRugiCanonical, payoutIntentManager)"]
        SYNC["LiveSyncManager (45s Poll, Focus, BroadcastChannel + localStorage)"]
    end

    subgraph FE_DATA["Lapisan Transport Klien (2 Jalur)"]
        REPOS["Repositories -> Api*Providers (Order, Finance, Pricing, Document, User, Employee, Messenger)"]
        DFETCH["Direct fetch() / fetchWithTimeout (serviceStore, estimationStore, permissionStore, paymentMethodStore, reimbursements, verify-cost)"]
    end

    HTTP["HTTP / JSON / Multipart (/api/* & /api/v1/public/*)"]

    subgraph BE_PIPE["Backend Express 5 Request Pipeline"]
        MW["Global Middleware (trust proxy -> securityHeaders -> cors -> json 10mb -> requestLogger -> apiRateLimiter)"]
        AUTH["Auth & RBAC (requireAuth / validateTokenAndUser -> requireRoles -> requirePermission / requireStageAuthority)"]
        VAL["Payload Normalization & Validation (validation.ts -> aliasNormalizer -> pricingSanityCheck)"]
        CTRL["Controllers (17 Router Mounts)"]
        SVC["Services (21 Domain & Calculator Services)"]
        DBREPO["DB Repositories (17 db*Repository.ts) + runInTransaction (BEGIN IMMEDIATE / SAVEPOINT)"]
    end

    subgraph PERSIST["Penyimpanan & State Persisten / Sementara"]
        SQLITE[("SQLite WAL + FK ON (43 Tabel + orders.data_json)")]
        DISK[("Local Disk File Storage (CONFIG.UPLOAD_DIR)")]
        MEM["Backend In-Memory Map (documentTicketService, rateLimiter)"]
        LOCAL["Browser localStorage (auth_token, auth_user, read_notif, payout_intents, sync_pulse)"]
    end

    UI <--> ADAPTERS <--> STORES
    UI --> DFETCH
    STORES --> REPOS --> HTTP
    STORES --> DFETCH --> HTTP
    SYNC --> STORES
    SYNC --> LOCAL

    HTTP --> MW --> AUTH --> VAL --> CTRL
    CTRL -->|"Standard Path"| SVC --> DBREPO
    CTRL -.->|"Bypass Service (permission, wilayah, public, customer users, doc ticket)"| DBREPO
    CTRL -.->|"Raw SQL Bypass (wilayahController, userController customers, publicController)"| SQLITE
    DBREPO --> SQLITE
    SVC --> DISK
    SVC --> MEM

    BE_PIPE -->|"JSON Envelope / Binary Stream / errorHandler"| HTTP --> FE_DATA
```

---

## 3. Ringkasan Batas Persistensi (*Persistence Boundaries*)

| Media Penyimpanan | Data yang Disimpan | Sifat & Umur Data | Sumber Bukti |
|---|---|---|---|
| **SQLite (`DatabaseSync`, `WAL`, `FK=ON`)** | 43 tabel relasional + dokumen JSON tersemat (`orders.data_json`, `finance_invoices.data_json`, dll.). | Persisten di disk; mutasi multi-langkah dibungkus `BEGIN IMMEDIATE` / `SAVEPOINT` via `runInTransaction()`. | `db.ts:186–370`, `schema.ts` |
| **Sistem Berkas Lokal (`CONFIG.UPLOAD_DIR`)** | Biner file unggahan (`<UUID>.<ext>`, izin `0o640`, checksum SHA-256 dicatat ke tabel `documents`). | Persisten; *soft delete* dokumen (`is_active = 0`) tidak menghapus file fisik; penghapusan fisik hanya untuk avatar pribadi lewat antrean `file_deletion_jobs`. | `localDiskDocumentStorage.ts`, `documentService.ts`, `permanentErasureService.ts` |
| **In-Memory Backend (`Map`)** | Tiket akses dokumen sementara (`documentTicketService`: TTL 60s, *maxUses* 30/1) dan jendela *rate limiter* (`rateLimiter.ts`). | **Sementara (*transient*)** — hilang saat proses Node.js restart, tidak dibagikan antar worker/instance. | `documentTicketService.ts:30–43`, `rateLimiter.ts:40` |
| **In-Memory Frontend (`Store` / `Provider` / `InMemoryStorage`)** | Cache array/map di tiap Store/Provider (`activeOrders`, `invoices`, `samsatPricing`, `permissions`, dll.). | **Sementara** — dibersihkan saat logout/401 atau tab ditutup; disinkronkan oleh `LiveSyncManager`. *(Kelas `InMemoryStorage` ada tetapi tidak dipakai oleh `Api*Provider`)*. | `memoryStorage.ts`, `apiOrderProvider.ts`, `apiFinanceProvider.ts` |
| **Browser `localStorage` & Web APIs** | `auth_token`, `sun89_auth_token`, `auth_user`, `sun89_sync_pulse`, `sun89_read_notification_ids`, `payout_intents` (+ Web Locks API & `BroadcastChannel`). | Persisten di browser klien; dihapus sebagian oleh `handleLogout()` (`auth_token`, `auth_user`). | `App.tsx`, `useLiveSync.tsx`, `payoutIntentManager.ts`, `notificationAdapter.ts` |

---

## 4. Inventaris & Navigasi Dokumen Phase D

1. **[`22-FRONTEND-DATA-FLOW.md`](./22-FRONTEND-DATA-FLOW.md)** — Arsitektur state klien, pub/sub store, pola provider vs *direct fetch*, *optimistic vs pessimistic mutation*, *fire-and-forget*, sinkronisasi antar-store, dan batas cache `localStorage`.
2. **[`23-API-REQUEST-LIFECYCLE.md`](./23-API-REQUEST-LIFECYCLE.md)** — Urutan lengkap *request lifecycle* dari trigger UI → headers (`Authorization`, `X-Idempotency-Key`, `X-Expected-Version`) → rantai middleware Express → normalisasi & validasi → eksekusi & response envelope → parsing error klien.
3. **[`24-BACKEND-DATA-FLOW.md`](./24-BACKEND-DATA-FLOW.md)** — Pemrosesan internal backend, rantai transaksi `BEGIN IMMEDIATE`/`SAVEPOINT` & karantina koneksi, peta lengkap bypass controller/repository/raw SQL, serta serialisasi tanggal WIB & UTC.
4. **[`25-ORDER-DATA-FLOW.md`](./25-ORDER-DATA-FLOW.md)** — Pergerakan data pembuatan order, idempotensi `CREATE_ORDER::`, penulisan ganda kolom proyeksi SQL vs `orders.data_json` (dan aturan *override* `mapRowToOrder`), transisi Stage 1–8, `order_cost_revisions`, `order_corrections`, arsip, & *trace table*.
5. **[`26-MESSENGER-DATA-FLOW.md`](./26-MESSENGER-DATA-FLOW.md)** — Penurunan tugas dinamis dari `orders.data_json`, sanitasi `biayaJasa`, isolasi siklus `samsatCycle`, pemetaan `messengerTaskAdapter`, alur reimbursement ke `kas_messenger`, & *trace table*.
6. **[`27-FINANCE-DATA-FLOW.md`](./27-FINANCE-DATA-FLOW.md)** — Kalkulasi kanonikal server vs kalkulasi klien (`LabaRugi`, `CashReconciliation`), siklus bayar & 2 jalur verifikasi pembayaran, OCC + `payoutIntentManager`, kas berjalan, Void, & *trace table*.
7. **[`28-MASTER-DATA-AUTH-DOCUMENT-DATA-FLOW.md`](./28-MASTER-DATA-AUTH-DOCUMENT-DATA-FLOW.md)** — Resolusi tarif efektif 2-tahap, antrean tulis templat estimasi, hidrasi RBAC *fail-closed*, alur biner dokumen (`FormData` → magic bytes → Disk → Ticket Map → Blob URL), penghapusan permanen PII, notifikasi, & audit log.
8. **[`29-SYNCHRONIZATION-ERROR-AND-RECOVERY-FLOW.md`](./29-SYNCHRONIZATION-ERROR-AND-RECOVERY-FLOW.md)** — Detail `LiveSyncManager` (45s poll, *focus debounce*, `BroadcastChannel`, dead listener `sun89_order_mutated`), klasifikasi & sanitasi error (`actionErrorClassifier` + `errorHandler`), mekanisme retry/OCC/Web Locks/`UNKNOWN_OUTCOME`, & batasan sinkronisasi.
9. **[`30-PHASE-D-DATA-FLOW-REPORT.md`](./30-PHASE-D-DATA-FLOW-REPORT.md)** — Laporan penyelesaian Phase D, ringkasan temuan arsitektur & bypass, tabel diskrepansi Phase A–D, item `Unknown`, kepatuhan batasan, & rekomendasi Phase E.
