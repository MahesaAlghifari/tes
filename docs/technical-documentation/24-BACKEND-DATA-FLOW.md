# 24 — Aliran Data Backend (*Backend Data Flow*)

> **Basis Bukti:** Inspeksi statis pada `server/src/server.ts`, `server/src/app.ts`, `server/src/database/db.ts`, `server/src/middleware/*`, `server/src/controllers/*`, `server/src/services/*`, `server/src/repositories/*`, serta utilitas transformasi di `server/src/utils/*`.

---

## 1. Alur Inisialisasi Server & Pemrosesan Request

### 1.1 Bootstrap Server (`server/src/server.ts`)
1. `CONFIG.validate()` memvalidasi konfigurasi lingkungan sebelum koneksi dibuka.
2. `initDatabase({ runSchema: true, allowOperationalWrite: true })` (`db.ts:214–230`) membuka koneksi tunggal *lazy singleton* (`_db`), menyetel `PRAGMA`, dan menjalankan `initializeSchema(database)`.
3. `createApp({ skipSchemaInit: true })` (`app.ts:41–205`) menjalankan `seedDatabase()`, lalu merakit seluruh middleware dan router Express 5 sebelum `app.listen(CONFIG.PORT)` serta mendaftarkan *graceful shutdown* (`SIGTERM`/`SIGINT`, `server.close()` → `closeDb()` dengan timeout `10.000ms`).

### 1.2 Pipeline Pemrosesan Request Internal
Setiap request yang lolos middleware global (`securityHeaders` → `cors` → `express.json(10mb)` → `requestLogger` → `apiRateLimiter`) memasuki jalur router spesifik:
- **Rute Terautentikasi (`/api/*`):** `requireAuth` (`validateTokenAndUser` melakukan kueri live `users`) → `requireRoles` / `requirePermission` / `requireStageAuthority` / `requireUserSelfOrAdmin` → `validation.ts` (`aliasNormalizer.ts`) → **Controller**.
- **Rute Publik (`/api/v1/public`, `/api/public`):** `publicGeneralRateLimiter` → limiter spesifik (`publicOrderRateLimiter`, `publicTrackingRateLimiter`, `loginRateLimiter`) → `multer.memoryStorage()` (khusus `POST /orders`) → `publicController` *(pengecekan JWT pelanggan `extractCustomerAuth` dilakukan di dalam handler controller, bukan sebagai middleware router)*.

---

## 2. Pola Pemrosesan & Peta *Layer Bypass* Controller → Persistence

Tidak semua modul mengikuti rantai standar `Controller → Service → Repository → SQLite`. Tabel berikut memetakan **pola aktual per controller**:

| Controller | Pola Aktual | Bypass Service? | Akses Langsung ke Repository / `db` & Catatan Penting |
|---|---|---|---|
| `authController`, `employeeController`, `estimationController`, `financeController`, `messengerController`, `notificationController`, `orderCorrectionController`, `paymentMethodController`, `serviceController`, `auditController` | `Controller → Service → Repository → db` | **Tidak** | Pola berlapis bersih. |
| `pricingController.ts` | `Controller → Service (+ normalizer repo)` | **Tidak** | Memanggil `pricingService` dan helper `normalizeSamsatVehicleType` dari `dbSamsatTariffRepository`. |
| `orderController.ts` | `Controller → Service (+ helper actor)` | **Minimal / Tidak** | Mendelegasikan penuh ke `orderService` & `orderCorrectionService` (impor `dbPermissionRepository` ada tetapi tidak dipakai pada handler). |
| `documentController.ts` | `Controller → Service + Repo` | **Sebagian** | `createAccessTicket()` memanggil `dbDocumentRepository.findById()` & `dbOrderRepository.getByOrderNo()` langsung di controller untuk verifikasi anti-IDOR sebelum memanggil `documentTicketService`. |
| `userController.ts` | `Controller → Service` *(staf)* + **Direct SQL** *(customer)* | **Ya (Customer Accounts)** | `getCustomerAccounts()` dan `updateCustomerAccountStatus()` mengeksekusi SQL mentah langsung pada `db` (`customers`, `customer_accounts`, `orders`, `vehicles`) serta memanggil `dbAuditRepository.save()`. |
| `permissionController.ts` | `Controller → Repository` | **Ya (Penuh)** | Tidak ada layer Service; controller langsung memanggil `dbPermissionRepository`, `validatePermissionPayload`, dan `dbAuditRepository.save()`. |
| `wilayahController.ts` | `Controller → Repository + Direct SQL` *(+ Bypass `errorHandler`)* | **Ya (Penuh)** | Tidak ada layer Service; `deleteSamsatOffice()` menjalankan SQL mentah ke `service_pricing_configs`, `samsat_operational_tariffs`, & `orders`. Controller juga menangkap error-nya sendiri dan mengembalikan `{ success: false, message }` secara langsung (melewati `errorHandler.ts`). |
| `publicController.ts` | `Controller → Partial Service + Repo + Direct SQL & TX` | **Ya (Ekstensif)** | Memakai `orderService`, `documentService`, & beberapa repository, tetapi menjalankan `db.prepare(...)` dan `runInTransaction(...)` langsung untuk auth/register/profil `customer_accounts`, CRUD `vehicles`, pelacakan & sinkronisasi `orders`/`finance_invoices`/`order_timeline_processes`. |

---

## 3. Batas Transaksi, Isolasi & Pengaman SQLite (`server/src/database/db.ts`)

1. **Pengaturan Koneksi `getDb()` (`db.ts:186–191`) & Mode Read-Only:**
   - Memasang `PRAGMA journal_mode = WAL;`, `PRAGMA foreign_keys = ON;`, `PRAGMA busy_timeout = 5000;`.
   - Menerapkan **3 penahan keamanan (*safety guards*)** sebelum membuka DB: (1) pemblokiran path operasional saat `SUN89_STAGING_MODE === "1"` (`assertSafeStagingDbPath`), (2) pemblokiran DB operasional saat test terisolasi, dan (3) penolakan penulisan DB operasional bila tidak dimulai melalui startup server/izin tulis eksplisit.
   - `getReadOnlyDb()` membuka instans `new DatabaseSync(targetPath, { readOnly: true })`.
2. **Mekanisme Transaksi `runInTransaction(fn, customDb?)` (`db.ts:282–370`):**
   - **Karantina Koneksi Rusak (`_corruptedConnections` `WeakSet`):** Jika transaksi sebelumnya gagal melakukan `ROLLBACK` atau `SAVEPOINT` release/rollback, koneksi ditandai rusak dan setiap panggilan berikutnya melempar `[FATAL_TRANSACTION_CORRUPTION]`.
   - **Penolakan Fungsi Asinkron:** Menolak `AsyncFunction` sebelum dieksekusi dan mendeteksi nilai balik `Promise`/thenable di dalam callback (memicu rollback segera dengan `[TRANSACTION_ASYNC_NOT_SUPPORTED]`) karena driver `node:sqlite` bekerja secara sinkron.
   - **Top-Level (`depth === 0`):** Mengeksekusi `BEGIN IMMEDIATE;` (langsung mengambil *WAL write lock*), baru menaikkan `_txDepthMap` setelah lock diperoleh → menjalankan `fn()` → `COMMIT;` (atau `ROLLBACK;` saat error).
   - **Transaksi Bersarang (`depth > 0`):** Memakai `SAVEPOINT sp_<depth>_<rand>;` dan `RELEASE SAVEPOINT` / `ROLLBACK TO SAVEPOINT`.

---

## 4. Lapisan Transformasi, Normalisasi & Serialisasi Data (`server/src/utils/*`)

| Utilitas Backend | Transformasi Data yang Dilakukan | Bukti & Lokasi |
|---|---|---|
| **`aliasNormalizer.ts`** | Memetakan alias *camelCase* / *snake_case* / nama lama ke kunci kanonikal; melempar `400 CONFLICTING_ALIASES` bila alias sensitif berbeda nilai; memblokir field terproteksi lewat `assertNoProtectedFieldViolations()`. | `middleware/validation.ts`, `utils/aliasNormalizer.ts` |
| **`dateNormalizer.ts`** | `normalizeToWibCalendarDate()` menormalkan tanggal ISO, `Date`, atau timestamp UTC SQLite (`YYYY-MM-DD HH:MM:SS`) ke kalender `YYYY-MM-DD` zona **`Asia/Jakarta` (WIB, UTC+7)** secara deterministik; nilai invalid ditolak `400 INVALID_BUSINESS_DATE`. | `utils/dateNormalizer.ts:45–123` |
| **`timestampSerializer.ts`** | `serializeUtcTimestamp()` mengubah format SQLite UTC (`YYYY-MM-DD HH:MM:SS[.mmm]`) menjadi ISO 8601 UTC `'...Z'`, sambil mempertahankan tanggal kalender murni `YYYY-MM-DD` tanpa pergeseran zona waktu. | `utils/timestampSerializer.ts:14–56` |
| **`canonicalHasher.ts`** | Menghasilkan UUID pembayaran `pay-<uuidv4>`, menormalkan nominal Rupiah bulat positif, dan menyusun digest SHA-256 deterministik untuk 4 scope idempotensi (`CREATE_ORDER`, `PAYMENT_SUBMISSION`, `PAYMENT_VERIFICATION`, `PAYMENT_VOID`). | `utils/canonicalHasher.ts` |
| **`pricingResolver.ts` & `samsatComponentSync.ts`** | Mengevaluasi harga efektif 4-gerbang (Master → Override → Nasional) serta menyinkronkan komponen aktif dari `service_pricing_configs` + `samsat_pricing` + `samsat_operational_tariffs` ke `orders.data_json` (skip untuk order terkunci pasca-Stage 4). | `utils/pricingResolver.ts`, `utils/samsatComponentSync.ts` |
| **`serviceSnapshot.ts`** | Membekukan snapshot syarat dokumen (`schemaVersion: 1`) ke `orders.data_json`; saat pembacaan order lama tanpa snapshot, fallback membaca master (`LEGACY_DERIVED`), tetapi jika snapshot ada dan rusak berlaku *fail-closed* (`MALFORMED_SNAPSHOT`). | `utils/serviceSnapshot.ts` |

---

## 5. Propagasi Error & Serialisasi Response (`errorHandler.ts`)

1. Seluruh error pada controller standar diteruskan via `next(err)` menuju `errorHandler` (`server/src/middleware/errorHandler.ts:38–107`). *(Pengecualian:* `wilayahController.ts` menangani `catch` sendiri dengan status 500/400/404/409 dan format `{ success: false, message }`; dan `cors` error tanpa `statusCode` menjadi HTTP `500`).*
2. Saat `CONFIG.NODE_ENV === "production"`, `errorHandler`:
   - Mengubah semua status `>= 500` menjadi `code = "INTERNAL_SERVER_ERROR"` dan pesan generik.
   - Memindai **seluruh** status terhadap pola SQLite/SQL (`sqlite`, `unique constraint failed`, `no such column/table`, dll.), path OS Windows/Unix, dan *stack frame*; bila cocok, pesan asli dibuang sebelum dikirim.
   - Menyembunyikan properti `details`, namun tetap menyertakan `field` dan `retryAfterSeconds`.

---

## 6. Diagram Aliran Data Backend (Mermaid)

```mermaid
flowchart TB
    IN["Express Incoming Request"] --> GLB["Global Pipeline (securityHeaders -> cors -> json 10mb -> logger -> apiRateLimiter)"]
    GLB --> GATE["Auth & Validation (validateTokenAndUser -> RBAC -> aliasNormalizer)"]

    GATE -->|"Standard Modules"| CTRL1["Controller (order, finance, auth, employee, user[staff], service, pricing, estimation, messenger, paymentMethod, notification, audit)"]
    GATE -->|"Bypass Modules"| CTRL2["Controller Bypass (permission, wilayah, user[customer], document[ticket], public)"]

    CTRL1 --> SVC["Service Layer (Validasi Bisnis, Hash Idempotensi, OCC, Snapshot)"]
    SVC --> REPO["DB Repository Layer (Prepared Statements, JSON.parse/stringify, Projection Override)"]

    CTRL2 -->|"Skip Service"| REPO
    CTRL2 -->|"Raw SQL + Direct TX"| TX

    REPO --> TX["db.ts: runInTransaction (BEGIN IMMEDIATE / SAVEPOINT + Async & Corruption Guard)"]
    TX --> SQLITE[("SQLite WAL + FK ON")]
    SVC -->|"Document Binary"| DISK[("LocalDiskDocumentStorage")]
    SVC -->|"Short-Lived Ticket"| TMEM[("DocumentTicketService Map")]

    SQLITE -->|"Row + JSON -> serializeUtcTimestamp"| RESP["JSON / Stream Response"]
    CTRL1 & CTRL2 & SVC -->|"next(err)"| ERR["errorHandler.ts (Prod Mask >=500 & SQL/Path)"] --> RESP
    CTRL2 -.->|"wilayahController catch lokal"| RESP
```
