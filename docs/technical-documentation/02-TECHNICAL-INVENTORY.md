# 02 — Inventaris Teknis (*Technical Inventory*)

> **Basis Bukti:** Inspeksi berkas konfigurasi root, `src/`, `server/src/`, `scripts/`, dan `deploy/`. Seluruh status diklasifikasikan sebagai **Confirmed** (terbukti langsung di sumber), **Partially confirmed** (ada di kode/skrip namun pemakaian operasional/produksinya tidak dapat dipastikan dari repo), atau **Unknown**.

---

## 1. Peta Struktur Direktori Repositori (Tingkat Arsitektural)

```text
sun89-birojasa-be/
├── package.json, tsconfig.json, vite.config.ts, eslint.config.js, playwright.config.ts, index.html
├── src/                               # Aplikasi Frontend React + Modul Domain Bersama
│   ├── main.tsx                       # Entry point React DOM + BrowserRouter
│   ├── styles/                        # Design tokens CSS & Tailwind v4 entry (index.css, globals.css)
│   ├── domain/                        # Tipe & logika domain murni (customer, document, employee, estimation, finance, messenger, order, pricing, user, vehicle)
│   ├── data/                          # Abstraksi akses data Frontend
│   │   ├── api/                       # API Provider per modul (fetch ke /api/*)
│   │   ├── providers/                 # Provider tambahan (documentProvider.ts)
│   │   ├── repositories/              # Interface & wrapper Repository (document, finance, order, pricing, user)
│   │   └── storage/                   # InMemoryStorage fallback/test driver
│   └── app/                           # Shell aplikasi, konfigurasi UI, store, hooks, utilitas & halaman
│       ├── App.tsx                    # Root shell, auth bootstrap, routing, role split (Desktop vs Messenger)
│       ├── assets/                    # Aset statis logo SVG/Base64 (logoSun89Base64.ts)
│       ├── config/                    # appConfig.ts, navigationConfig.ts, routeConfig.ts
│       ├── context/                   # NavigationGuardContext.tsx
│       ├── data/                      # State stores singleton & adapter UI (*Store.ts, *Adapter.ts)
│       ├── hooks/                     # Custom React hooks (useActionFeedback.ts)
│       ├── utils/                     # Ekspor CSV/PDF/A5 print, kompresi file, LiveSyncManager, error classifier
│       └── components/                # Halaman/fitur UI + subdirektori finance/, messenger/, estimation/, ui/ (Radix/shadcn)
├── server/                            # Aplikasi Backend Express.js & Persistensi
│   ├── tsconfig.json                  # Konfigurasi TypeScript khusus server
│   ├── data/                          # Direktori data SQLite default (isinya tidak diinspeksi sesuai batasan)
│   └── src/
│       ├── server.ts                  # Runner HTTP server, validasi ENV, init DB, graceful shutdown
│       ├── app.ts                     # Perakitan Express app, middleware, health check, mount 17 routers, SPA fallback
│       ├── config/                    # env.ts (loader .env, validasi prod/staging), defaultPermissions.ts (SSoT RBAC)
│       ├── routes/                    # 17 file router domain & public API
│       ├── controllers/               # 17 controller HTTP request/response
│       ├── services/                  # 21 service logika bisnis, kalkulator kanonikal, tiket dokumen, Void/erasure
│       ├── repositories/              # 17 repository SQLite (db*Repository.ts)
│       ├── middleware/                # auth.ts (JWT/RBAC), errorHandler.ts, logger.ts, rateLimiter.ts, securityHeaders.ts, validation.ts
│       ├── validators/                # Validator spesifik (estimationValidator.ts, permissionValidator.ts)
│       ├── storage/                   # IDocumentStorageAdapter & LocalDiskDocumentStorage
│       ├── database/                  # db.ts, schema.ts, seed.ts, stagingInit.ts, stagingSyntheticDataset.ts, wilayahData.ts, migrations/
│       ├── utils/                     # crypto.ts (PBKDF2/JWT), pricingResolver.ts, canonicalIdentity.ts, dateNormalizer.ts, dll.
│       ├── types/                     # Deklarasi tipe tambahan (sqlite-shims.d.ts)
│       └── testing/                   # Helper isolasi DB pengujian (testIsolationHelper.ts)
├── dist-server/                       # Hasil bundel server ESM (server.mjs) dari scripts/build-server.mjs
├── scripts/                           # Skrip utilitas build, dev/staging orchestrator, backup, smoke-test, migrasi/rekonsiliasi
├── deploy/                            # Templat deployment Linux (systemd, deploy.sh, backup-offsite.sh, nginx/, caddy/)
├── tests/ & e2e/                      # Suite unit/integrasi (170+ file) & Playwright E2E (tidak dijalankan pada Phase A)
├── docs/                              # Arsip audit terdahulu, runbook deployment, User Manual v1.0 Final, Practical Guides
│   └── technical-documentation/       # Direktori proyek dokumentasi teknis ini (Phase A)
└── documentation/                     # Artefak dokumentasi/ERD historis terdahulu (tidak dijadikan sumber bukti utama)
```

---

## 2. Inventaris Technology Stack

| Category | Technology / Component | Purpose | Source Reference | Status |
|---|---|---|---|---|
| **Runtime** | Node.js `>=22.0.0` (ESM `"type": "module"`) | Lingkungan eksekusi backend & skrip tooling; menyediakan `node:sqlite`, `node:crypto`, `process.loadEnvFile`. | `package.json`, `server/src/database/db.ts`, `server/src/config/env.ts` | **Confirmed** |
| **Language** | TypeScript `~5.7.3` | Pengetikan statis Frontend & Backend. | `package.json`, `tsconfig.json`, `server/tsconfig.json` | **Confirmed** |
| **Frontend Framework** | React (`^18.3.1 \|\| ^19.0.0`), `react-dom` | Pembangunan antarmuka pengguna SPA. | `package.json`, `src/main.tsx` | **Confirmed** |
| **Frontend Routing** | `react-router` (`BrowserRouter`, `Routes`, `Route`) | Navigasi sisi klien, redirect peran, parameter kategori/layanan. | `package.json`, `src/main.tsx`, `src/app/App.tsx` | **Confirmed** |
| **UI & Styling** | Tailwind CSS `4.1.12` (`@tailwindcss/vite`), Radix UI, `lucide-react`, `recharts`, `motion`, `sonner`, `next-themes`, `vaul`, `cmdk`, `input-otp`, `react-day-picker` | Sistem desain responsif, dialog/popover aksesibel, grafik dashboard, animasi, toast, dan tema terang/gelap. | `package.json`, `vite.config.ts`, `src/styles/index.css` | **Confirmed** |
| **Client File Utility** | `heic2any` `^0.0.4` + utilitas kompresi internal | Konversi gambar HEIC di browser sebelum unggah. | `package.json`, `src/app/utils/fileCompressor.ts` | **Confirmed** |
| **Backend Framework** | Express `^5.2.1` + `cors` `^2.8.6` | HTTP REST server, middleware pipeline, routing API, & CORS. | `package.json`, `server/src/app.ts` | **Confirmed** |
| **Upload Handler** | `multer` `^2.4.0` (`memoryStorage`) | Parsing unggahan `multipart/form-data` di memori sebelum validasi magic bytes & simpan ke disk. | `package.json`, `server/src/routes/documentRoutes.ts`, `server/src/routes/publicRoutes.ts` | **Confirmed** |
| **Database Engine** | SQLite via `node:sqlite` (`DatabaseSync`) | Penyimpanan relasional tunggal tertanam dengan mode WAL & `FOREIGN KEYS = ON`. | `server/src/database/db.ts`, `server/src/database/schema.ts` | **Confirmed** |
| **Security & Auth** | Custom JWT (`HS256` HMAC-SHA256) & `PBKDF2-SHA512` (`node:crypto`), Security Headers, In-Memory Rate Limiter | Autentikasi stateless bertanda tangan + validasi user aktif SQLite per request & pembatasan brute-force/upload. | `server/src/utils/crypto.ts`, `server/src/middleware/auth.ts`, `server/src/middleware/rateLimiter.ts`, `server/src/middleware/securityHeaders.ts` | **Confirmed** |
| **Build Tooling** | Vite `6.3.5` (klien) + `esbuild` via `scripts/build-server.mjs` (server) | Bundling produksi `dist/` dan `dist-server/server.mjs` serta dev proxy `/api`. | `package.json`, `vite.config.ts`, `scripts/build-server.mjs` | **Confirmed** |
| **Testing Tooling (In Repo)** | Node test runner (`tests/`), `@playwright/test` `^1.63.0` (`e2e/`), ESLint `^10.11.0` | Didefinisikan di `package.json` & `eslint.config.js` *(tidak dijalankan pada Phase A)*. | `package.json`, `eslint.config.js`, `playwright.config.ts` | **Confirmed** *(Konfigurasi ada; eksekusi tidak diuji)* |
| **Deployment Infra** | `systemd`, Nginx / Caddy, `rclone` backup | Templat konfigurasi produksi tersedia di `deploy/`. | `deploy/admin-sun89.service`, `deploy/nginx/admin-sun89.conf`, `deploy/caddy/Caddyfile`, `deploy/backup-offsite.sh` | **Partially confirmed** *(Templat repo ada; host produksi aktual tidak diverifikasi)* |
| **Shared Hosting Mode** | Hostinger Node.js Web App | Disebutkan dalam komentar `scripts/build-server.mjs` sebagai alasan kompilasi `dist-server/server.mjs`. | `scripts/build-server.mjs` | **Partially confirmed** *(Tidak jelas apakah produksi memakai VPS Nginx/Caddy atau shared hosting)* |

---

## 3. Inventaris Entry Points

| Sisi | Peran Entry Point | Berkas Sumber | Keterangan |
|---|---|---|---|
| **Frontend** | HTML Host & Mount DOM | `index.html`, `src/main.tsx` | Me-mount `<BrowserRouter><App /></BrowserRouter>` ke `#root`. |
| **Frontend** | Shell, Routing & Role Switcher | `src/app/App.tsx` | Menangani `/login`, validasi `/api/auth/me`, memisahkan tampilan `messenger` ke `MessengerWorkspace`, dan merender Desktop Shell + `<Routes>` untuk peran internal lain. |
| **Frontend** | Konfigurasi API & Menu | `src/app/config/appConfig.ts`, `src/app/config/navigationConfig.ts`, `src/app/config/routeConfig.ts` | Resolusi `apiBaseUrl`, daftar item Sidebar, dan metadata rute + pemetaan permission ID. |
| **Backend** | Server Bootstrap & Lifecycle | `server/src/server.ts` *(atau `dist-server/server.mjs` saat produksi)* | Menjalankan `CONFIG.validate()`, `initDatabase({ runSchema: true, allowOperationalWrite: true })`, `createApp({ skipSchemaInit: true })`, `app.listen(CONFIG.PORT)`, dan sinyal shutdown `SIGTERM`/`SIGINT`. |
| **Backend** | Express App Factory | `server/src/app.ts` (`createApp`) | Mendaftarkan middleware global, probe `/api/health*`, 17 router internal `/api/*`, router publik `/api/v1/public` & `/api/public`, fallback SPA produksi, 404 JSON, & `errorHandler`. |
| **Backend** | Inisialisasi Staging | `server/src/database/stagingInit.ts` | Inisialisasi DB & data sintetis terisolasi bila `SUN89_STAGING_MODE === "1"`. |

---

## 4. Inventaris Modul Bisnis & Teknis Utama

| Module | Frontend Location | Backend Location | Responsibility | Evidence | Notes |
|---|---|---|---|---|---|
| **Auth & Session** | `src/app/components/Auth.tsx`, `src/app/App.tsx`, `src/app/components/Profile.tsx`, `src/app/components/Settings.tsx` | `routes/authRoutes.ts`, `controllers/authController.ts`, `services/authService.ts`, `middleware/auth.ts`, `utils/crypto.ts` | Login JWT, cek sesi `/api/auth/me`, ganti kata sandi sendiri (PBKDF2-SHA512), logout klien, verifikasi status pengguna `Aktif` secara real-time. | `server/src/routes/authRoutes.ts`, `server/src/middleware/auth.ts` | Frontend juga menyimpan state user di `localStorage` (`auth_token`, `auth_user`). |
| **Dashboard & Sync** | `src/app/components/Dashboard.tsx`, `src/app/data/dashboardAdapter.ts`, `src/app/utils/useLiveSync.tsx` | Mengonsumsi endpoint dari modul `orders`, `finance`, `pricing`, `audit` | Menampilkan KPI ringkas, grafik tren profit/order (`recharts`), kalender operasional, serta mekanisme sinkronisasi polling/cross-tab `LiveSyncManager`. | `src/app/components/Dashboard.tsx`, `src/app/utils/useLiveSync.tsx` | Tidak ada *backend controller/route* khusus `/api/dashboard`; data diagregasi di klien dari store modul lain. |
| **Order Management (Stage 1–8 & Rekap)** | `BuatOrder.tsx`, `OrderTracking.tsx`, `OrderHistory.tsx`, `src/app/data/orderStore.ts`, `src/data/api/apiOrderProvider.ts`, `src/domain/order/` | `routes/orderRoutes.ts`, `orderCorrectionRoutes.ts`, `controllers/orderController.ts`, `services/orderService.ts`, `orderCorrectionService.ts`, `repositories/dbOrderRepository.ts`, `dbOrderCostRevisionRepository.ts` | Pembuatan order, snapshot persyaratan dokumen, alur Stage 1–8, rollback, pembatalan, koreksi order, revisi biaya Samsat, arsip & rekap. | `server/src/routes/orderRoutes.ts`, `server/src/services/orderService.ts` | Memiliki relasi erat ke `finance_invoices`, `messenger_tasks`, `documents`, dan `pricing`. |
| **Messenger (Admin View & Mobile Workspace)** | `MessengerTask.tsx`, `MessengerHistory.tsx`, `components/messenger/*`, `src/app/data/messengerTaskAdapter.ts`, `src/domain/messenger/` | `routes/messengerRoutes.ts`, `controllers/messengerController.ts`, `services/messengerService.ts`, `repositories/dbMessengerRepository.ts` *(plus endpoint tugas pada `orderRoutes.ts`)* | Penugasan kurir (*Direct* & *Open Pool*), eksekusi Jemput/Samsat/Antar, pengajuan biaya kurir (*reimbursement*), persetujuan/pencairan klaim, & riwayat tugas. | `server/src/routes/messengerRoutes.ts`, `server/src/routes/orderRoutes.ts` | Endpoint eksekusi tugas (`/orders/:orderNo/messenger/*`, `start-pickup`, `samsat/*`, dll.) berada di `orderRoutes.ts`, sedangkan klaim/history di `messengerRoutes.ts`. |
| **Finance & Accounting** | `Finance.tsx`, `FinanceContent.tsx`, `FinanceAddPage.tsx`, `FinanceDetailPage.tsx`, `components/finance/*`, `src/app/data/financeStore.ts`, `src/data/api/apiFinanceProvider.ts`, `src/domain/finance/` | `routes/financeRoutes.ts`, `controllers/financeController.ts`, `services/financeService.ts`, `canonicalInvoiceCalculator.ts`, `cashLedgerCalculationService.ts`, `invoicePaymentVerificationService.ts`, `repositories/dbFinanceRepository.ts` | Penjualan 8 kategori, invoice & pembayaran, *Profit*, *Profit Terpending*, *Cashback Terpending*, buku kas terpisah (`kas_kantor`, `kas_messenger`), `internal_transfers`, Laba Rugi kanonis, serta *Void*. | `server/src/routes/financeRoutes.ts`, `server/src/services/financeService.ts` | Mendukung kunci idempotensi (`idempotency_keys`) & pencatatan audit Void. |
| **Master Data & Estimation** | `MasterData.tsx`, `MasterLayanan.tsx`, `WilayahSamsatManager.tsx`, `MetodePembayaranMaster.tsx`, `BiayaLayanan.tsx`, `HargaDasarSamsat.tsx`, `components/estimation/*`, `src/app/data/pricingStore.ts`, `serviceStore.ts`, `estimationStore.ts`, `paymentMethodStore.ts` | `routes/serviceRoutes.ts`, `wilayahRoutes.ts`, `paymentMethodRoutes.ts`, `pricingRoutes.ts`, `estimationRoutes.ts` + controller, service & repo terkait | Pengaturan 8 layanan & syarat dokumen, 514+ wilayah & 515 kantor Samsat, metode pembayaran, tarif jasa/Samsat (`biaya_layanan`, `harga_dasar_samsat`, `samsat_operational_tariffs`), serta templat kalkulator estimasi. | `server/src/app.ts`, `server/src/routes/*` | `wilayahController.ts` mengelola wilayah & kantor Samsat langsung lewat repository/`db` tanpa lapisan service. |
| **Manajemen Karyawan, Pengguna & RBAC** | `ManajemenPengguna.tsx`, `AccessManagement.tsx`, `PermanentErasureDialog.tsx`, `src/app/data/permissionStore.ts`, `karyawanPenggunaAdapter.ts`, `src/data/api/apiUserProvider.ts`, `apiEmployeeProvider.ts` | `routes/employeeRoutes.ts`, `userRoutes.ts`, `permissionRoutes.ts`, `controllers/*`, `services/employeeService.ts`, `userService.ts`, `permanentErasureService.ts`, `config/defaultPermissions.ts`, `repositories/dbPermissionRepository.ts` | Data karyawan internal (`employees`), akun pengguna internal & pelanggan portal (`users`, `customer_accounts`), matriks izin dinamis `ADMIN`/`FINANCE` (`role_permissions`), serta hapus permanen SVP. | `server/src/config/defaultPermissions.ts`, `server/src/routes/permissionRoutes.ts` | `permissionController.ts` memanggil `dbPermissionRepository` langsung; otorisasi backend membaca SSoT yang sama via `middleware/auth.ts`. |
| **Document Storage & Streaming** | `OrderDocumentListSection.tsx`, `DocumentPreviewModal.tsx`, `src/data/api/apiDocumentProvider.ts`, `src/domain/document/` | `routes/documentRoutes.ts`, `controllers/documentController.ts`, `services/documentService.ts`, `documentTicketService.ts`, `repositories/dbDocumentRepository.ts`, `storage/localDiskDocumentStorage.ts`, `utils/fileValidation.ts` | Unggah berkas aman (`multer`, validasi *magic bytes*, batas ukuran), penyimpanan disk UUID + SHA-256, dan penerbitan tiket akses pendek untuk streaming `/preview` & `/download`. | `server/src/routes/documentRoutes.ts`, `server/src/storage/localDiskDocumentStorage.ts` | Mendukung *job* pembersihan file (`file_deletion_jobs`). |
| **Audit Log & Notifications** | `AuditLog.tsx`, `NotificationPopover.tsx`, `NotificationHistory.tsx`, `Settings.tsx`, `src/app/data/notificationAdapter.ts`, `notificationSettingsStore.ts` | `routes/auditRoutes.ts`, `notificationRoutes.ts`, `controllers/*`, `services/auditService.ts`, `notificationConfigService.ts`, `repositories/dbAuditRepository.ts`, `dbNotificationSettingsRepository.ts` | Audit trail imutabel (`audit_logs`, `security_audit_logs`), notifikasi operasional klien (berbasis invoice/order aktif), serta pengaturan & log diagnostik SMTP. | `server/src/routes/auditRoutes.ts`, `server/src/services/notificationConfigService.ts` | Notifikasi operasional *belum* memiliki tabel notifikasi in-app khusus; diderivasi di klien via `notificationAdapter.ts` (sementara tabel DB menyimpan `notification_settings` & log SMTP). |
| **Public Customer API** | *(Dikonsumsi oleh aplikasi Website Pelanggan terpisah; akunnya dipantau di `ManajemenPengguna.tsx`)* | `routes/publicRoutes.ts`, `controllers/publicController.ts`, `utils/publicPricingEstimator.ts` | API `/api/v1/public/*` (dan `/api/public/*`): master katalog publik, kalkulator estimasi aman, order pelanggan + upload, tracking nopol, serta auth/profil/kendaraan akun pelanggan. | `server/src/routes/publicRoutes.ts`, `server/src/controllers/publicController.ts` | Terbuka di backend dengan pembatasan *rate limit* ketat; `customer_accounts` terpisah dari tabel staf `users`. |

---

## 5. Ringkasan Teknologi Database & Pola Akses (Tingkat Tinggi)

- **Teknologi:** SQLite lokal tunggal per lingkungan (`DB_PATH`, default `server/data/database.sqlite` pada pengembangan lokal) diakses memakai driver bawaan Node.js **`node:sqlite` (`DatabaseSync`)** tanpa ORM eksternal (*raw SQL prepared statements* di repository).
- **Konfigurasi Koneksi (`server/src/database/db.ts`):**
  - *Lazy connection singleton* (`getDb()`) dengan opsi *read-only* terpisah (`getReadOnlyDb()`) serta proteksi *fail-closed* terhadap penulisan operasional dari konteks CLI/test/staging (`SUN89_STAGING_MODE=1`, `SUN89_TEST_ISOLATED=1`).
  - `PRAGMA journal_mode = WAL`, `PRAGMA foreign_keys = ON`, dan `PRAGMA busy_timeout = 5000`.
  - Helper `runInTransaction(fn)` menggunakan `BEGIN IMMEDIATE` serta dukungan transaksi bersarang melalui `SAVEPOINT` (menolak fungsi *async* secara ketat karena API `DatabaseSync` bersifat sinkron).
- **Manajemen Skema & Migrasi (Hibrida):**
  1. `initializeSchema(db)` di `server/src/database/schema.ts` membuat seluruh tabel (`CREATE TABLE IF NOT EXISTS ...`) beserta fungsi migrasi/backfill internal (`applySchemaMigrations` dll.).
  2. Skrip migrasi terpisah bertanggal berada di `server/src/database/migrations/` beserta kerangka versi `migrationFramework.ts` (`schema_migrations` ber-checksum).
  3. Di `server/src/database/migrations/README.md`, terdapat usulan indeks fungsional SQL (`001_add_nopol_clean_functional_index.sql`) berstatus *PROPOSAL READY* (belum dijalankan ke DB operasional).
- **Seeding Data:** `seedDatabase()` (`server/src/database/seed.ts`) dijalankan di awal inisialisasi app untuk mengisi data awal apabila tabel kosong (layanan kanonikal, wilayah/Samsat, templat estimasi, izin default, serta akun bootstrap awal). Detail skema dan ERD akan didokumentasikan pada **Phase B**.

---

## 6. Inventaris Integrasi Eksternal

| Integrasi / Jenis | Tujuan | Lokasi Sumber | Pola Interaksi | Status |
|---|---|---|---|---|
| **Website Pelanggan Eksternal (Consumer API)** | Memungkinkan pelanggan eksternal memesan layanan, melihat estimasi/master data publik, melacak nopol, dan mengelola akun `customer_accounts`. | `server/src/app.ts`, `server/src/routes/publicRoutes.ts`, `server/src/controllers/publicController.ts` | HTTP REST JSON & *multipart/form-data* pada `/api/v1/public/*` & `/api/public/*` dengan *rate limiting*. | **Confirmed** *(Sisi API penyedia di repo ini terbukti; aplikasi klien Website Pelanggan berada di luar repo ini)* |
| **WhatsApp (`https://wa.me/...`)** | Membuka jendela pesan WhatsApp langsung ke nomor pelanggan dari penagihan Finance, dialog A5, notifikasi, dan detail tugas kurir. | `src/app/components/FinanceContent.tsx`, `InvoiceA5Dialog.tsx`, `KwitansiA5Dialog.tsx`, `VoucherRefundDialog.tsx`, `NotificationHistory.tsx`, `NotificationPopover.tsx`, `messenger/MessengerMobileTaskDetail.tsx` | Tautan URL sisi klien (`https://wa.me/<phone>?text=...`) yang dibuka browser pengguna. Tidak ada integrasi WhatsApp Business API di backend. | **Confirmed** |
| **Google Maps (URL & Pencarian Lokasi)** | Menyimpan tautan lokasi kantor Samsat atau alamat jemput/antar dan membukanya di aplikasi peta kurir/admin. | `src/domain/messenger/mapsUrl.ts`, `src/app/components/WilayahSamsatManager.tsx`, `BuatOrder.tsx`, `FinanceAddPage.tsx`, `server/src/controllers/wilayahController.ts` | Validasi URL di frontend/backend dan pembukaan tautan `https://maps.google.com/...` atau `https://www.google.com/maps/search/?api=1&query=...` di browser. Tidak ada SDK/API key Google Maps. | **Confirmed** |
| **Layanan Email SMTP** | Mengevaluasi variabel `SMTP_HOST`, `SMTP_PORT`, `SMTP_USER`, `SMTP_PASS`, `SMTP_FROM`/`EMAIL_FROM` untuk status pengaturan & tes diagnostik admin. | `server/src/services/notificationConfigService.ts`, `server/src/routes/notificationRoutes.ts` | Evaluasi status `ONLINE`/`OFFLINE` dan pencatatan `notification_logs` tanpa modul transport SMTP aktual (tidak ada `nodemailer` di `package.json`). | **Partially confirmed** *(Antarmuka pengaturan & log ada, mekanisme pengiriman email nyata belum ada di source code)* |
| **Cloud Object Storage (`rclone` Off-Site Backup)** | Menyinkronkan arsip backup terenkripsi (`tar.gz` / AES-256 OpenSSL) ke *remote* cloud (`S3/B2/R2/SFTP`). | `deploy/backup-offsite.sh`, `scripts/backup.ts` | Skrip shell Linux memanggil `rclone copy` bila biner `rclone` terpasang pada server produksi. | **Partially confirmed** *(Ada di skrip deployment; eksekusi pada infrastruktur aktual tidak diverifikasi)* |
| **Dicebear Avatar URL (Komponen Profil)** | URL avatar bawaan pada elemen UI profil (`https://api.dicebear.com/7.x/avataaars/svg?seed=admin`). | `src/app/components/Profile.tsx` | Referensi URL gambar eksternal statis di komponen UI profil. | **Confirmed** *(Ada di kode sumber; pemakaian/kebutuhan produksinya perlu tinjauan)* |
