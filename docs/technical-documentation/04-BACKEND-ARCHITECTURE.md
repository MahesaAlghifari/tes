# 04 — Arsitektur Backend (*Backend Architecture*)

> **Basis Bukti:** Disusun langsung dari inspeksi kode sumber pada `server/src/server.ts`, `server/src/app.ts`, `server/src/config/*`, `server/src/middleware/*`, `server/src/routes/*`, `server/src/controllers/*`, `server/src/services/*`, `server/src/repositories/*`, `server/src/storage/*`, `server/src/database/*`, `server/src/utils/*`, `server/src/validators/*`, serta `scripts/build-server.mjs`.

---

## 1. Entry Point & Siklus Inisialisasi Server

1. **Bootstrap (`server/src/server.ts`):**
   - Mengeksekusi `CONFIG.validate()` untuk memvalidasi `NODE_ENV`, `PORT`, `JWT_SECRET` (di mode produksi menolak placeholder dan panjang `< 32` karakter), serta `CORS_ORIGIN`.
   - Memanggil `initDatabase({ runSchema: true, allowOperationalWrite: true })` secara eksplisit sebelum perakitan Express agar akses tulis operasional hanya sah dari alur startup resmi server.
   - Memanggil `createApp({ skipSchemaInit: true })` lalu menjalankan `app.listen(CONFIG.PORT)`.
   - Mendaftarkan penanganan *Graceful Shutdown* pada sinyal `SIGTERM` dan `SIGINT` (menutup HTTP server, memanggil `closeDb()`, dan timeout paksa `10.000ms`).
2. **Konfigurasi Lingkungan (`server/src/config/env.ts`):**
   - Memuat berkas `.env` secara deterministik via `process.loadEnvFile` dengan urutan prioritas: `ENV_FILE` eksplisit → dilewati jika `SUN89_STAGING_MODE === "1"` atau `SUN89_SKIP_DOTENV === "1"` → `<PROJECT_ROOT>/.env` → `<PROJECT_ROOT>/server/.env`.
   - Menyediakan penjaga isolasi *staging* (`assertStagingPathNotOperational`) yang menolak jalur `DB_PATH`, `UPLOAD_DIR`, dan `BACKUP_DIR` apabila mengarah ke `server/data`, `server/uploads`, atau `server/backups`.
3. **Bundling Produksi (`scripts/build-server.mjs`):**
   - Mengompilasi `server/src/server.ts` menjadi bundel ESM tunggal `dist-server/server.mjs` melalui `esbuild` (`platform: "node"`, `format: "esm"`, `target: "node22"`, `packages: "external"`).

---

## 2. Alur Middleware & Registrasi Route (`server/src/app.ts`)

`createApp()` merakit aplikasi Express 5 dengan urutan *pipeline* sebagai berikut:

1. **Inisialisasi Skema & Seed:** Menjalankan `initializeSchema(db)` *(jika `!options?.skipSchemaInit`)* lalu `seedDatabase()`.
2. **Trust Proxy:** Mengatur `app.set("trust proxy", ...)` dari `CONFIG.TRUST_PROXY` untuk resolusi IP akurat di balik Nginx/Caddy.
3. **Security Headers (`middleware/securityHeaders.ts`):** Menetapkan `X-Content-Type-Options: nosniff`, `X-Frame-Options: SAMEORIGIN`, `X-XSS-Protection: 0`, `Referrer-Policy`, `Permissions-Policy`, HSTS (jika HTTPS di produksi), dan menghapus `X-Powered-By`.
4. **CORS (`cors`):** Membaca origin terizinkan dari `CONFIG.getAllowedOrigins()`, mengizinkan metode `GET, POST, PUT, PATCH, DELETE, OPTIONS` dan header `Authorization`, `Content-Type`, `X-Idempotency-Key`, dll.
5. **Body Parser & Request Logger:** `express.json({ limit: "10mb" })` dan `requestLogger` (`middleware/logger.ts`) dengan sanitasi URL dari parameter sensitif.
6. **Health Probes (Dikecualikan dari Rate Limiter):**
   - `GET /api/health` dan `GET /api/health/live`: *Liveness probe* ringan status proses & DB string statis.
   - `GET /api/health/ready`: *Readiness probe* memeriksa kueri `SELECT 1 AS alive` pada SQLite dan keterulisan (`W_OK`) pada `CONFIG.UPLOAD_DIR` (mengembalikan HTTP `200` atau `503`).
7. **Rate Limiter Global (`/api`):** Memasang `apiRateLimiter` (*sliding window in-memory* per IP dari `middleware/rateLimiter.ts`), ditambah limiter spesifik per endpoint sensitif (`loginRateLimiter`, `uploadRateLimiter`, `publicGeneralRateLimiter`, `publicOrderRateLimiter`, `publicTrackingRateLimiter`).
8. **Mounting Feature Routers (17 Router Internal + Public API):**
   - `/api/auth` (`authRouter`), `/api/orders` (`orderRouter`), `/api/pricing` (`pricingRouter`), `/api/finance` (`financeRouter`), `/api/users` (`userRouter`), `/api/employees` (`employeeRouter`), `/api/audit-logs` & `/api/audit` (`auditRouter`), `/api/documents` (`documentRouter`), `/api/estimation` (`estimationRouter`), `/api/wilayah` (`wilayahRouter`), `/api/samsat/offices` (`samsatOfficeRouter`), `/api/notifications` (`notificationRouter`), `/api/permissions` (`permissionRouter`), `/api/payment-methods` (`paymentMethodRouter`), `/api/messenger` (`messengerRouter`), `/api/services` (`serviceRouter`), `/api/order-corrections` (`orderCorrectionRouter`).
   - `/api/v1/public` dan alias `/api/public` (`publicRouter`).
9. **SPA Fallback Produksi & Error Handling:** Jika `NODE_ENV=production`, `SERVE_ADMIN_SPA !== "false"`, dan `dist/index.html` tersedia, menyajikan file statis frontend. Permintaan tak cocok mengembalikan JSON `404 NOT_FOUND`, diikuti *centralized* `errorHandler` (`middleware/errorHandler.ts`) yang mensanitasi pesan SQLite/path internal pada lingkungan produksi.

---

## 3. Struktur Organisasi Lapisan Backend (Aktual & Pengecualian)

Meskipun sebagian besar fitur mengikuti pola berlapis **`Route → Middleware → Controller → Service → Repository → SQLite`**, inspeksi kode membuktikan adanya **variasi pola di beberapa modul**:

| Kategori Pola | Modul / Controller | Struktur Nyata dalam Kode |
|---|---|---|
| **Pola Standar Lengkap (`Route → Controller → Service → Repository`)** | `audit`, `auth`, `employee`, `estimation`, `finance`, `messenger`, `notification`, `orderCorrection`, `paymentMethod`, `service` | Controller hanya memanggil Service terkait; Service mengorkestrasi logika domain, transaksi, & pemanggilan satu atau beberapa Repository SQLite. |
| **Controller Memanggil Service & Repository** | `documentController.ts`, `orderController.ts`, `pricingController.ts` | Controller memanggil Service sekaligus mengimpor Repository secara langsung untuk sebagian operasi query/lookup. |
| **Controller Tanpa Service (Langsung ke Repository / `db`)** | `permissionController.ts` (`dbPermissionRepository`), `wilayahController.ts` (`dbWilayahRepository` + `db`) | Tidak memiliki file di `server/src/services/`; controller langsung memanggil repository atau `db`. |
| **Controller Hibrida (`Service + Repository + db` langsung)** | `publicController.ts`, `userController.ts` | Selain memanggil service & repository, controller juga mengeksekusi transaksi/query `db` dan `runInTransaction` secara langsung. |
| **Middleware Mengakses Repository** | `middleware/auth.ts` (`requireAuth`, `requirePermission`, `requireStageAuthority`) | Mengimpor `dbUserRepository`, `dbPermissionRepository`, dan `dbOrderRepository` untuk verifikasi status user aktif, peran kanonikal, serta matriks RBAC DB secara real-time di setiap request. |

### Ringkasan Utilitas & Layanan Khusus Backend
- **Kalkulator & Integritas Keuangan (`services/`):** `canonicalInvoiceCalculator.ts`, `cashLedgerCalculationService.ts`, `invoicePaymentVerificationService.ts`, `costRevisionTracker.ts`.
- **Penghapusan Permanen & Reset:** `permanentErasureService.ts`, `permanentDeleteService.ts`, `transactionResetService.ts` (utamanya untuk aksi administratif SVP & pengujian/maintenance).
- **Penyimpanan Berkas (`storage/` & `utils/fileValidation.ts`):** `documentRoutes.ts` dan `publicRoutes.ts` menerima unggahan via `multer.memoryStorage()`, memvalidasi ekstensi terlarang dan *magic bytes* (`fileValidation.ts`), lalu `LocalDiskDocumentStorage` (`localDiskDocumentStorage.ts`) menulis buffer ke `UPLOAD_DIR` dengan nama `<UUID>.<ext>` dan checksum `sha256`.
- **Coupling ke `src/`:** Sejumlah modul backend (`dbOrderRepository.ts`, `publicController.ts`, `seed.ts`, dll.) mengimpor kode langsung dari `src/domain/*` dan bahkan `src/app/data/pricingStore.ts` (`seed.ts:28`).

---

## 4. Arsitektur Akses Database Tingkat Tinggi

- **Driver:** `DatabaseSync` dari modul standar `node:sqlite` (`server/src/database/db.ts`). Tidak menggunakan ORM seperti Prisma/TypeORM/Knex.
- **Safety Guards pada `getDb()`:**
  1. Memblokir pengujian (`NODE_ENV=test`, `SUN89_TEST_ISOLATED=1`, `--test`) jika `DB_PATH` menunjuk ke `server/data/database.sqlite`.
  2. Memblokir penulisan ke DB operasional dari konteks CLI tanpa izin eksplisit (`isOperationalWriteAllowed()`).
  3. Memblokir *staging mode* (`SUN89_STAGING_MODE=1`) jika path menyentuh direktori operasional via *realpath traversal check*.
- **Manajemen Transaksi (`runInTransaction`):**
  - Menggunakan `BEGIN IMMEDIATE;` agar *write lock* WAL langsung didapatkan sejak awal transaksi.
  - Mendukung transaksi bersarang via `SAVEPOINT` & `RELEASE`/`ROLLBACK TO SAVEPOINT`.
  - Melacak kedalaman per koneksi via `WeakMap<DatabaseSync, number>` dan mengkarantina koneksi rusak (*corrupted*) lewat `WeakSet`. Menolak callback `async` karena operasi `node:sqlite` berjalan sinkron.

---

## 5. Diagram Arsitektur Backend

```mermaid
flowchart TB
    START["server/src/server.ts (CONFIG.validate + initDatabase)"] --> APP["server/src/app.ts (createApp)"]

    APP --> GLOBAL_MW["Global Middleware (securityHeaders -> cors -> express.json 10mb -> requestLogger -> apiRateLimiter)"]
    APP --> HEALTH["Health Endpoints (/api/health, /api/health/live, /api/health/ready)"]

    GLOBAL_MW -->|"Internal Routes (/api/*)"| AUTH_MW["Auth & RBAC Middleware (requireAuth, requireRoles, requirePermission, requireStageAuthority)"]
    GLOBAL_MW -->|"/api/v1/public & /api/public"| PUB_RL["Public Rate Limiters + Multer Upload"]

    AUTH_MW --> INT_CTRL["Controllers (16 modul internal)"]
    PUB_RL --> PUB_CTRL["publicController.ts"]

    INT_CTRL -->|"Standard Path"| SVCS["Services (21 layanan domain, kalkulator kanonis, auth, audit, erasure)"]
    INT_CTRL -.->|"Direct Call pada permission, wilayah, user, order, doc, pricing"| REPOS
    PUB_CTRL --> SVCS
    PUB_CTRL -.->|"Direct Repository & DB"| REPOS
    AUTH_MW -->|"Real-time User & RBAC Check"| REPOS

    SVCS --> REPOS["Repositories (17 db*Repository.ts dengan SQL Prepared Statements)"]
    SVCS --> STORAGE["LocalDiskDocumentStorage (IDocumentStorageAdapter)"]

    REPOS <-->|"getDb() + runInTransaction (BEGIN IMMEDIATE / SAVEPOINT)"| SQLITE[("SQLite Database (WAL, FK ON)")]
    STORAGE <-->|"UUID Files + SHA-256"| UPLOADS[("Local Upload Disk (CONFIG.UPLOAD_DIR)")]

    SCHEMA["database/schema.ts + migrations/ + seed.ts"] -->|"Startup Schema & Seeds"| SQLITE
```

---

## 6. Keterbatasan & Observasi Arsitektur Backend

1. **Bypass Lapisan pada Sebagian Controller:** `wilayahController.ts`, `permissionController.ts`, `userController.ts`, dan `publicController.ts` tidak seragam melewati lapisan Service dan sebagian memanggil `db` SQLite langsung. Hal ini perlu dipetakan lebih rinci pada fase dokumentasi *API* dan *Business Logic*.
2. **Ketergantungan Backend ke Struktur `src/`:** Karena backend mengimpor berkas dari `src/domain/*` dan `src/app/data/pricingStore.ts`, batas antara paket frontend dan backend belum terisolasi penuh pada tingkat direktori fisik (meski saat produksi dikompiling oleh `esbuild` menjadi `dist-server/server.mjs`).
3. **Rate Limiter In-Memory:** `rateLimiter.ts` menyimpan `Map` di memori proses Node.js (`server/src/middleware/rateLimiter.ts:40`). Ini bekerja untuk arsitektur *single-process* (`systemd`/satu instance Node), namun tidak terbagi jika kelak dijalankan multi-worker/klaster tanpa *store* terpusat.
4. **Sistem Migrasi Dual-Pattern:** Evolusi skema tersebar di dua tempat—fungsi *inline* di `server/src/database/schema.ts` dan skrip di `server/src/database/migrations/` (`migrationFramework.ts`). Selain itu, `001_add_nopol_clean_functional_index.sql` masih berstatus proposal belum dieksekusi ke DB operasional.
5. **Validasi Middleware Tidak Merata di Semua Router:** Sebagian router memakai middleware validasi khusus dari `middleware/validation.ts` atau `validators/`, sedangkan sebagian lainnya memvalidasi payload langsung di controller/service.
