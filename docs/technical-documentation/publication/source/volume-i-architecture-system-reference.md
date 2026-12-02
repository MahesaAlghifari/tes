<!-- PUB_META:
title: SUN89 Admin — Technical Reference Volume I
subtitle: Architecture, Database Schema & ERD, Workflows, Data Flows, and API Reference
volume: Volume I — Architecture & System Reference
version: 1.0
date: 2026-11-20
audience: Software Architects, Backend/Frontend Engineers, API Integrators, Technical Maintainers
baseline: docs/technical-documentation/01–38 (Phases A–E)
scope: Comprehensive engineering reference covering system mapping, 43-table SQLite ERD & dictionary, role workflows, application data flows, and all 183+22 API endpoints.
-->


# Frontmatter: Scope & Editorial Conventions

This volume consolidates **Phases A through E** (`01`–`38`) of the SUN89 Admin static technical documentation baseline into a single architectural and API reference manual. All tables, trace flows, ERDs, and endpoint specifications are preserved directly from the primary Markdown documentation without omitting fields or discrepancies.

> [!IMPORTANT]
> **Cross-Document Editorial Notes (from Phase I Audit [`65`]):** Where earlier phases reported slightly differing file/table counts (e.g., `XDOC-01`: **17** route files exporting **18** routers across **20** `app.use()` mounts vs `20`'s editorial count of 18 files; `XDOC-02`: Domain 6 contains **11** tables totaling **43** tables; `XDOC-03`: **183** canonical endpoints + **22** alias mounts = **205** active endpoints and **9** internal aliases), inline `[Editorial Note]` callouts clarify the verified canonical count while preserving the original text.

<!-- PART_OPENER: Part I: System & Application Architecture (Phase A) -->

# Chapter 1: System Architecture Overview {#ch-01}

<div class="source-trace">Primary Source: docs/technical-documentation/01-SYSTEM-ARCHITECTURE.md</div>


## 1. Ikhtisar Sistem

**Admin SUN89** (`package.json` `"name": "Admin-SUN89"`) adalah aplikasi manajemen operasional biro jasa kendaraan bermotor berbasis web dengan arsitektur **Single Page Application (SPA) React** di sisi klien dan **REST API Express.js (Node.js)** berpenyimpanan **SQLite tertanam (`node:sqlite`)** di sisi server.

Berdasarkan kode sumber aktual, sistem melayani dua kelompok antarmuka dalam satu repositori terpadu:
1. **Aplikasi Internal Admin SUN89 (SPA):** Melayani 4 peran internal dengan dua pengalaman antarmuka berbeda di `src/app/App.tsx`:
   - **Desktop / Admin Shell:** Digunakan oleh peran `administrator` (SVP), `admin`, dan `finance` untuk Dashboard, Order Management (Buat Order, Tracking Stage 1–8, Rekap), Messenger Monitoring, Finance (8 submodul), Master Data, dan Manajemen Pengguna/Hak Akses.
   - **Dedicated Messenger Workspace (`/messenger/workspace` & `/messenger/dashboard`):** Antarmuka terpisah berorientasi seluler yang langsung dirender oleh `src/app/App.tsx` (baris 460–503) ketika `userRole === "messenger"` (juga mengizinkan akses mandiri ke `/settings`).
2. **Public Customer API (`/api/v1/public` & alias `/api/public`):** Antarmuka REST API *unauthenticated*/berbasis pelanggan yang dipasang di `server/src/app.ts` (baris 165–166) dan `server/src/routes/publicRoutes.ts` untuk dikonsumsi oleh aplikasi Website Pelanggan eksternal (katalog layanan/Samsat/wilayah, estimasi harga, pembuatan order publik dengan unggahan berkas, pelacakan order via nomor polisi, serta manajemen akun & kendaraan pelanggan).

---

## 2. Technology Stack Aktual (Terverifikasi dari Konfigurasi & Kode Sumber)

| Lapisan | Teknologi / Pustaka | Detail Terverifikasi | Referensi Sumber |
|---|---|---|---|
| **Runtime & Bahasa** | Node.js `>=22.0.0`, TypeScript `~5.7.3` (ESM `"type": "module"`) | Target kompilasi TS `ES2020` (frontend) dan `ES2022` (backend); memakai API bawaan Node.js `node:sqlite`, `node:crypto`, `node:fs`. | [`package.json`](../../package.json), [`tsconfig.json`](../../tsconfig.json), [`server/tsconfig.json`](../../server/tsconfig.json) |
| **Frontend Framework & Routing** | React (`^18.3.1 \|\| ^19.0.0`), `react-dom`, `react-router` | `BrowserRouter` di `main.tsx`; *route* berbasis `Routes`/`Route` dengan `React.lazy` & `Suspense`. | [`src/main.tsx`](../../src/main.tsx), [`src/app/App.tsx`](../../src/app/App.tsx) |
| **UI Styling & Komponen** | Tailwind CSS `4.1.12` (`@tailwindcss/vite`), Radix UI (`@radix-ui/react-*`), `lucide-react`, `recharts`, `motion`, `sonner`, `next-themes` | Utilitas CSS token pada `src/styles/`; komponen dasar shadcn/Radix di `src/app/components/ui/`; konversi gambar sisi klien memakai `heic2any`. | [`package.json`](../../package.json), [`vite.config.ts`](../../vite.config.ts), [`src/styles/index.css`](../../src/styles/index.css) |
| **State Management (Frontend)** | Custom Singleton Pub/Sub Stores + React Context (`NavigationGuardContext`) | Store singleton berbasis `Set<() => void>` listener di `src/app/data/*Store.ts` + *live-sync polling/BroadcastChannel* (`LiveSyncManager`). | [`src/app/utils/useLiveSync.tsx`](../../src/app/utils/useLiveSync.tsx), [`src/app/context/NavigationGuardContext.tsx`](../../src/app/context/NavigationGuardContext.tsx) |
| **Backend Framework** | Express `^5.2.1`, `cors` `^2.8.6`, `multer` `^2.4.0` | REST API JSON (`/api/*`) + *multipart form-data* dalam memori (`multer.memoryStorage()`). | [`package.json`](../../package.json), [`server/src/app.ts`](../../server/src/app.ts), [`server/src/routes/documentRoutes.ts`](../../server/src/routes/documentRoutes.ts) |
| **Database Engine & Akses** | SQLite via modul bawaan Node.js **`node:sqlite` (`DatabaseSync`)** | Mode WAL (`PRAGMA journal_mode = WAL`), `PRAGMA foreign_keys = ON`, `busy_timeout = 5000`, transaksi `BEGIN IMMEDIATE` & `SAVEPOINT` via `runInTransaction`. | [`server/src/database/db.ts`](../../server/src/database/db.ts) |
| **Kriptografi & Autentikasi** | Implementasi kustom berbasis **`node:crypto`** | Token JWT HMAC-SHA256 (`HS256`, default TTL `86400s` + *live DB user lookup*), hash kata sandi **PBKDF2-SHA512** (`600.000` iterasi dengan dukungan *legacy fallback*). | [`server/src/utils/crypto.ts`](../../server/src/utils/crypto.ts), [`server/src/middleware/auth.ts`](../../server/src/middleware/auth.ts) |
| **Penyimpanan Berkas** | Sistem berkas lokal (`LocalDiskDocumentStorage` di balik `IDocumentStorageAdapter`) | Nama berkas UUID + validasi ekstensi ketat + checksum SHA-256; tersimpan di `CONFIG.UPLOAD_DIR`. | [`server/src/storage/localDiskDocumentStorage.ts`](../../server/src/storage/localDiskDocumentStorage.ts), [`server/src/storage/documentStorageAdapter.ts`](../../server/src/storage/documentStorageAdapter.ts) |
| **Build Tooling** | Vite `6.3.5` (klien → `dist/`) & `esbuild` via Vite/`scripts/build-server.mjs` (server → `dist-server/server.mjs`) | Mode dev menjalankan Vite (`:3000`) mem-*proxy* `/api` ke Express (`:3001`); produksi mendukung Express menyajikan `dist/` langsung atau via reverse proxy. | [`vite.config.ts`](../../vite.config.ts), [`scripts/build-server.mjs`](../../scripts/build-server.mjs), [`server/src/app.ts`](../../server/src/app.ts) |
| **Reverse Proxy (Template Deploy)** | Nginx atau Caddy + `systemd` | Konfigurasi tersedia pada `deploy/nginx/admin-sun89.conf`, `deploy/caddy/Caddyfile`, dan `deploy/admin-sun89.service`. | [`deploy/nginx/admin-sun89.conf`](../../deploy/nginx/admin-sun89.conf), [`deploy/caddy/Caddyfile`](../../deploy/caddy/Caddyfile) |

---

## 3. Diagram Arsitektur Sistem Tingkat Tinggi

Diagram berikut menggambarkan komponen yang benar-benar ada berdasarkan kode sumber repositori:

<!-- DIAGRAM: D-01-01 | Diagram Arsitektur Sistem Tingkat Tinggi (Source: 01-SYSTEM-ARCHITECTURE.md) -->


---

## 4. Deskripsi Komponen Utama & Keterlacakan Kode Sumber

| Komponen pada Diagram | Peran Teknis Aktual | Referensi Berkas Utama |
|---|---|---|
| **Reverse Proxy / Static Delivery** | Pada pengembangan lokal, Vite dev server (`vite.config.ts`) mem-*proxy* `/api` ke `http://localhost:3001` (atau port *staging* terisolasi). Pada produksi, Nginx (`deploy/nginx/admin-sun89.conf`) atau Caddy (`deploy/caddy/Caddyfile`) melayani `dist/` dan meneruskan `/api/` ke `127.0.0.1:3001` sambil memblokir akses langsung ke `/uploads`. Express juga memiliki fallback menyajikan `dist/` bila `NODE_ENV=production` dan `SERVE_ADMIN_SPA !== "false"` (`server/src/app.ts:169–187`). | `vite.config.ts`, `deploy/nginx/admin-sun89.conf`, `deploy/caddy/Caddyfile`, `server/src/app.ts` |
| **React Router SPA (`src/`)** | Mengelola autentikasi token di `localStorage`, *lazy loading* halaman, *navigation guard*, tema terang/gelap, serta pemisahan tampilan antara **Admin/Desktop Shell** dan **MessengerWorkspace** (`src/app/App.tsx`). | `src/main.tsx`, `src/app/App.tsx`, `src/app/config/routeConfig.ts`, `src/app/config/navigationConfig.ts` |
| **Frontend Stores & Repositories** | Lapisan hibrida antara pola `Repository -> ApiProvider` (`src/data/repositories/`, `src/data/api/`) dengan *singleton store* reaktif di `src/app/data/` dan `LiveSyncManager` (`45s` polling + `BroadcastChannel`). Sebagian store memanggil `fetch()` langsung ke `/api/*`. | `src/data/api/*`, `src/data/repositories/*`, `src/app/data/*`, `src/app/utils/useLiveSync.tsx` |
| **Middleware & Routing Express** | Menyiapkan *trust proxy*, *security headers*, CORS whitelist dinamis, limit payload JSON `10mb`, logger tersanitasi, *in-memory sliding-window rate limiter*, 3 *health probe* (`/api/health`, `/api/health/live`, `/api/health/ready`), autentikasi JWT + DB real-time lookup, RBAC dinamis, dan *error handler* terpusat. | `server/src/app.ts`, `server/src/middleware/*`, `server/src/routes/*.ts` |
| **Controllers, Services & Repositories** | Menangani 17 grup *route* bisnis serta logika bersama dengan domain `src/domain/*`. Mayoritas mengikuti alur `Controller -> Service -> Repository`, namun beberapa modul (mis. `permissionController`, `wilayahController`, `publicController`, `userController`) mengakses repository atau `db` secara langsung. | `server/src/controllers/*`, `server/src/services/*`, `server/src/repositories/*` |
| **SQLite (`node:sqlite`) & Local Disk** | Satu berkas database SQLite per lingkungan (`DB_PATH`) dikelola dengan `DatabaseSync` (koneksi *lazy singleton*, mode WAL, proteksi *staging/test fail-closed*). Unggahan dokumen disimpan terpisah pada direktori disk lokal (`UPLOAD_DIR`) dengan nama UUID dan hash SHA-256. | `server/src/database/db.ts`, `server/src/database/schema.ts`, `server/src/storage/localDiskDocumentStorage.ts` |

---

## 5. Pola Komunikasi Lintas Lapisan

1. **Klien Internal → Backend:** Menggunakan HTTP `fetch` berbasis JSON (`Authorization: Bearer <JWT>`) dan *multipart form-data* untuk unggah dokumen ke `APP_CONFIG.apiBaseUrl` (default `/api` di browser, `http://localhost:3001/api` di lingkungan Node/CLI — `src/app/config/appConfig.ts`). Mendukung `X-Idempotency-Key` pada mutasi sensitif.
2. **Akses Media Terproteksi (*Ticket-Based Streaming*):** Untuk pratinjau/unduh dokumen, frontend meminta tiket akses berumur pendek (`POST /api/documents/:id/ticket`) sebelum membuka `GET /api/documents/:id/preview` atau `download` (`server/src/routes/documentRoutes.ts`, `documentTicketService.ts`).
3. **Sinkronisasi Multi-Tab & Polling:** Aplikasi tidak menggunakan WebSocket maupun Server-Sent Events (SSE). Indikator `LIVE` dan pembaruan berkala di frontend berjalan lewat **HTTP polling 45 detik**, *tab focus/visibility sync* (debounce 10 detik), serta sinyal lokal peramban via **`BroadcastChannel("sun89_order_sync")`** dan **`localStorage("sun89_sync_pulse")`** (`src/app/utils/useLiveSync.tsx`).
4. **Public Customer API:** Menggunakan REST endpoint `/api/v1/public/*` (serta `/api/public/*`) yang terpisah dari *middleware* `requireAuth` internal; autentikasi akun pelanggan portal ditangani khusus di `publicController.ts`.
5. **Integrasi Kode Bersama (`server/` ↔ `src/`):** Beberapa berkas TypeScript backend mengimpor langsung tipe dan utilitas domain dari `src/domain/*` (dan pada `seed.ts` juga dari `src/app/data/pricingStore.ts`), lalu dibundel ke `dist-server/server.mjs` lewat `esbuild`.

---

## 6. Keterbatasan & Ketidakpastian yang Diidentifikasi

1. **Tidak Ada Pengiriman Email SMTP Aktual:** `server/src/services/notificationConfigService.ts` membaca `SMTP_HOST`, `SMTP_PORT`, `SMTP_USER`, `SMTP_PASS`, `SMTP_FROM`/`EMAIL_FROM` hanya untuk memeriksa status konfigurasi dan mencatat `notification_logs`. Paket seperti `nodemailer` tidak ada di `package.json`, sehingga pengiriman email SMTP nyata belum terimplementasi (komentar di baris 120–121 secara eksplisit menyatakan *placeholder diagnostic*).
2. **Tidak Ada Integrasi API WhatsApp maupun SDK Google Maps Server-Side:** Keduanya berupa konstruksi tautan sisi klien (`https://wa.me/...` dan `https://www.google.com/maps/...`).
3. **Koeksistensi Pola Akses Data Frontend & Backend:** Terdeteksi ketidakselarasan batas lapisan baik di frontend (sebagian store lewat `Repository -> ApiProvider`, sebagian langsung memanggil `fetch()`) maupun di backend (beberapa controller mengakses repository atau `db` langsung tanpa service).
4. **Status Aktivasi Produksi Aktual Belum Terverifikasi:** Keberadaan templat `deploy/nginx`, `deploy/caddy`, `deploy/admin-sun89.service`, dan `deploy/backup-offsite.sh` (termasuk `rclone`) mengindikasikan pola deployment Linux/VPS maupun dukungan *shared hosting* Node (`scripts/build-server.mjs`), namun infrastruktur produksi aktif di luar repositori ini berstatus **Unknown** pada Phase A.
5. **Profil Avatar Eksternal Fallback:** `src/app/components/Profile.tsx` memuat referensi URL `api.dicebear.com` (perlu verifikasi pada fase lanjutan apakah masih aktif dirender atau sekadar nilai fallback/komponen lama).

# Chapter 2: Technical Inventory {#ch-02}

<div class="source-trace">Primary Source: docs/technical-documentation/02-TECHNICAL-INVENTORY.md</div>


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

# Chapter 3: Frontend Architecture {#ch-03}

<div class="source-trace">Primary Source: docs/technical-documentation/03-FRONTEND-ARCHITECTURE.md</div>


## 1. Entry Point & Inisialisasi Aplikasi

1. **Host HTML & Bootstrapping DOM:**
   - [`index.html`](../../index.html) memuat titik masuk [`src/main.tsx`](../../src/main.tsx), yang mengimpor CSS global (`./styles/index.css`) dan me-mount pohon React di dalam `<BrowserRouter>` menuju komponen utama `App` (`src/app/App.tsx`).
2. **Pembungkus Tingkat Atas (`App`):**
   - `App` (`src/app/App.tsx:1185–1193`) membungkus `AppContent` di dalam `ErrorBoundary` dan `ThemeProvider` (`next-themes` / custom theme context di `src/app/components/ThemeProvider.tsx`).
3. **Inisialisasi Sesi & Verifikasi Token (`AppContent`):**
   - State awal autentikasi dibaca secara sinkron dari `localStorage` (`auth_token` dan `auth_user`) pada baris 107–157 agar *refresh* atau *deep-link* tidak menimbulkan kilasan pengalihan ke `/login`.
   - Pada *mount* terautentikasi, `useEffect` (baris 306–372) memanggil `fetch("${APP_CONFIG.apiBaseUrl}/auth/me", { headers: { Authorization: "Bearer ..." } })`.
   - Jika `401`, sesi dibersihkan dan pengguna diarahkan ke `/login` (juga mendengarkan event global `window` `'sun89_auth_unauthorized'`).
   - Jika valid, `initializeAuthorizedStores(resolvedRole)` dijalankan secara **fail-closed**: terlebih dahulu menunggu `permissionStore.initFromApi()` memuat matriks hak akses otoritatif dari server, baru kemudian menginisialisasi store sesuai hak akses masing-masing (`pricingStore`, `serviceStore`, `paymentMethodStore`, `estimationStore`, serta `orderStore`, `financeStore`, `auditLog`, dan `karyawanPenggunaAdapter` bila endpoint diizinkan).

---

## 2. Struktur Routing & Pemisahan Shell Berbasis Peran

*Routing* dikendalikan menggunakan `react-router` (`Routes`, `Route`, `Navigate`) pada `src/app/App.tsx:445–930` yang didukung konfigurasi pusat di [`src/app/config/routeConfig.ts`](../../src/app/config/routeConfig.ts) dan [`src/app/config/navigationConfig.ts`](../../src/app/config/navigationConfig.ts):

1. **Alur Belum Terautentikasi (`!isAuthenticated`):** Seluruh path selain `/login` diarahkan ke `/login` dengan menyimpan asal lokasi di `location.state.from`.
2. **Pemisahan Khusus Peran `messenger` (`userRole === 'messenger'`):**
   - Sebelum memasuki Desktop Shell, `AppContent` langsung mencegat peran `messenger` (`src/app/App.tsx:460–503`).
   - Rute `/settings` dirender dalam tampilan mandiri sederhana lengkap dengan tombol kembali ke `/messenger/workspace`.
   - Rute lainnya (termasuk `/messenger/dashboard` atau `/messenger/workspace`) merender komponen **`MessengerWorkspace`** dengan `initialTab` (`"dashboard"` atau `"daftar-tugas"`), tanpa sidebar admin desktop.
3. **Desktop / Admin Shell (`administrator`, `admin`, `finance`):**
   - Memiliki *Responsive Sidebar* (bisa diperluas/diciutkan di desktop; *drawer* modal animasi `motion/react` di layar kecil), *Header Bar* (`HeaderReloadButton`/`LiveSyncBadge`, `ThemeToggle`, `NotificationPopover`, tombol profil), bilah *Breadcrumb* dari `getRouteMeta(location.pathname)`, serta `<main>` yang dilindungi `ErrorBoundary` per path dan `Suspense` (`PageLoadingFallback`) untuk *lazy-loaded page chunks*.
   - **Otorisasi Rute Sisi Klien:** Sebelum merender `<Routes>`, `AppContent` mengecek `permissionStore.canViewPage(userRole, routeMeta.id)` dan menampilkan layar **Akses Ditolak** bila tidak diizinkan.
   - **Rute Dinamis & Redirect Kompatibilitas:**
     - `/finance/data-penjualan/:category` dan `/master-data/biaya-layanan/:service` memetakan *slug* kategori/layanan beserta alias lama melalui `DATA_PENJUALAN_CATEGORIES` dan `BIAYA_LAYANAN_SERVICES_MAP` (`routeConfig.ts`).
     - Rute lama `/finance/pengeluaran` dialihkan langsung ke `/finance/kas-kantor`, dan `/finance/tagihan` ke `/finance/belum-bayar`.

---

## 3. Organisasi Komponen UI (`src/app/components/`)

| Kelompok Komponen | Lokasi | Fungsi Utama |
|---|---|---|
| **UI Primitives** | `src/app/components/ui/` | Komponen dasar bergaya shadcn/Radix (`button`, `card`, `dialog`, `alert-dialog`, `table`, `select`, `tabs`, dll.). |
| **Shell, Auth & Utilitas** | `Auth.tsx`, `ThemeProvider.tsx`, `ErrorBoundary.tsx`, `NotFoundPage.tsx`, `Profile.tsx`, `Settings.tsx`, `NotificationPopover.tsx`, `NotificationHistory.tsx` | Autentikasi, tema, error boundary, profil, pengaturan notifikasi/sandi, dan log notifikasi. |
| **Order & Tracking** | `Dashboard.tsx`, `BuatOrder.tsx`, `OrderTracking.tsx`, `OrderHistory.tsx`, `OrderDocumentListSection.tsx`, `OrderHistoryDocumentDialog.tsx`, `MutasiCostFields.tsx`, `CostItemRevisionInfo.tsx`, `PlateNumberInput.tsx`, `DocumentPreviewModal.tsx` | Form buat order, tracking 8 tahap, manajemen dokumen order, kalkulator selisih/revisi biaya, dan arsip cetak. |
| **Messenger (Admin & Mobile)** | `MessengerTask.tsx`, `MessengerHistory.tsx`, `components/messenger/*` (`MessengerWorkspace.tsx`, `MessengerDashboardView.tsx`, `MessengerPoolTasksView.tsx`, `MessengerDeliveryPickupView.tsx`, `MessengerSamsatView.tsx`, `MessengerJemputHasilDetailView.tsx`, `MessengerReimbursementView.tsx`, dll.) | Monitoring/penugasan kurir dari admin serta 4 tab + dashboard workspace khusus ponsel kurir. |
| **Finance & Cetak Dokumen** | `Finance.tsx`, `FinanceContent.tsx`, `FinanceAddPage.tsx`, `FinanceDetailPage.tsx`, `DataPenjualan.tsx`, `FinanceDateFilter.tsx`, `FinancePaymentMethodSummary.tsx`, `InvoiceDialog.tsx`, `InvoiceA5Dialog.tsx`, `KwitansiA5Dialog.tsx`, `VoucherRefundDialog.tsx`, `DetailOrderPrintDialog.tsx`, serta `components/finance/*` (`AddKasKantorModal.tsx`, `AddKasMessengerModal.tsx`, `CashLedgerDetailPage.tsx`, `LabaRugiStatementView.tsx`, `ProfitReconciliationView.tsx`, dll.) | Seluruh 8 modul Finance, form 3-tab multi-draft Data Penjualan, drill-down kas/Laba Rugi, serta dialog pratinjau/cetak dokumen A4/A5. |
| **Master Data, Estimasi & Manajemen** | `MasterData.tsx`, `MasterDataContent.tsx`, `MasterLayanan.tsx`, `WilayahSamsatManager.tsx`, `MetodePembayaranMaster.tsx`, `BiayaLayanan.tsx`, `HargaDasarSamsat.tsx`, `ManajemenPengguna.tsx`, `AccessManagement.tsx`, `AuditLog.tsx`, `PermanentErasureDialog.tsx`, `components/estimation/*` | Pengelolaan layanan, 514+ wilayah & Samsat, metode pembayaran, tarif, kalkulator estimasi, karyawan/pengguna, RBAC, dan audit log. |
| **Tabel Generik** | `EnhancedTable.tsx`, `EnhancedTableWithDialogs.tsx` | Abstraksi tabel pencarian, filter, paginasi, dan dialog standar. |

---

## 4. State Management, Context & Pola Interaksi API (Temuan Faktual Hibrida)

Aplikasi **tidak menggunakan** pustaka state eksternal seperti Redux atau Zustand, melainkan kombinasi berikut:

1. **React Context (`NavigationGuardContext`):**
   - Berada di `src/app/context/NavigationGuardContext.tsx`, menyediakan pengaturan `customHeader` dan `navigationGuard` (`isDirty` + `onDiscard`) sehingga halaman formulir dapat memblokir perpindahan menu tanpa simpan lewat dialog konfirmasi global di `App.tsx`.
2. **Singleton Pub/Sub Stores & Hooks (`src/app/data/`):**
   - Setiap modul memiliki store singleton (*observer pattern* dengan `Set<() => void>` + hook React seperti `usePermissionStore`, `useServiceStore`, `useLiveSync`).
   - Terdapat pula adapter UI khusus (`dashboardAdapter.ts`, `karyawanPenggunaAdapter.ts`, `messengerTaskAdapter.ts`, `notificationAdapter.ts`) untuk mentransformasi dan menggabungkan data antar-store.
   - `orderStore.ts` mendaftarkan sinkronisasi dua arah dengan `financeStore.ts` (`onPaymentSync`, baris 118–120).
3. **Lapisan Akses API Hibrida (Ketidakseragaman Terverifikasi):**
   - **Pola Berlapis (`Store -> Repository -> ApiProvider -> fetch`):** Digunakan oleh domain utama seperti Order (`orderStore` → `orderRepository` → `apiOrderProvider`), Finance (`financeStore` → `financeRepository` → `apiFinanceProvider`), Pricing (`pricingStore` → `pricingRepository` → `apiPricingProvider`), Document (`documentRepository` → `apiDocumentProvider`), dan User (`userRepository` → `apiUserProvider`). `InMemoryStorage` (`src/data/storage/memoryStorage.ts`) disediakan sebagai driver penyimpanan memori terisolasi untuk pengujian atau mode tanpa jaringan.
   - **Akses `fetch()` Langsung di Store / Adapter / Komponen:** Inspeksi kode menunjukkan `estimationStore.ts`, `serviceStore.ts`, `paymentMethodStore.ts`, `notificationSettingsStore.ts`, `permissionStore.ts`, serta sebagian metode dalam `financeStore.ts`, `orderStore.ts`, `pricingStore.ts`, `karyawanPenggunaAdapter.ts`, `messengerTaskAdapter.ts`, dan `App.tsx` melakukan panggilan `fetch` / `fetchWithTimeout` langsung ke endpoint `/api/*` dengan header `Bearer` dari `localStorage`.
4. **LiveSync & Cross-Tab Synchronization (`src/app/utils/useLiveSync.tsx`):**
   - `LiveSyncManager` melakukan polling periodik (`HEARTBEAT_INTERVAL_MS = 45000ms`), penyegaran saat tab kembali fokus/terlihat (`MIN_FOCUS_SYNC_DELAY_MS = 10000ms`), refresh katalog master setiap `300000ms`, serta penyiaran sinyal mutasi antartab melalui `BroadcastChannel("sun89_order_sync")` dan fallback event `storage` (`"sun89_sync_pulse"`).
5. **Domain Logic di Frontend (`src/domain/`):**
   - Berisi kontrak tipe dan fungsi kalkulasi/resolusi murni (seperti `estimationEngine.ts`, `labaRugiCanonical.ts`, `dataPenjualanTotals.ts`, `pricingResolver.ts`, `mapsUrl.ts`, `costRevisions.ts`), yang sebagian juga diimpor langsung oleh backend Node.js.

---

## 5. Diagram Arsitektur Frontend

<!-- DIAGRAM: D-03-01 | Diagram Arsitektur Frontend (Source: 03-FRONTEND-ARCHITECTURE.md) -->


---

## 6. Keterbatasan & Observasi Arsitektur Frontend

1. **Ketidakkonsistenan Jalur Data (*Repository Bypass*):** Tidak semua store melewati `src/data/repositories/` dan `src/data/api/`; store seperti `serviceStore.ts`, `paymentMethodStore.ts`, `estimationStore.ts`, dan `notificationSettingsStore.ts` tidak memiliki file provider/repository dan memanggil `fetch()` langsung, sementara `orderStore`/`financeStore` menggabungkan keduanya.
2. **State Cache di Memori + `localStorage` Token:** Token JWT disimpan di `localStorage` (`auth_token`) beserta snapshot `auth_user`, sehingga keamanan terhadap XSS bergantung penuh pada sanitasi React dan header keamanan HTTP.
3. **Derivasi Notifikasi Operasional di Klien:** Lonceng notifikasi (`/notifikasi` dan `NotificationPopover.tsx`) disusun oleh `notificationAdapter.ts` dari order/invoice di memori klien daripada endpoint antrean notifikasi tersendiri di backend, berbeda dari halaman tab SMTP di backend `/api/notifications/*`.
4. **Ketergantungan Vite Asset Resolver Kustom:** `vite.config.ts` masih menyertakan plugin `figmaAssetResolver()` (`figma:asset/` → `src/assets`), namun direktori `src/assets` tidak terlihat pada struktur `src/` saat ini (aset logo tersimpan di `src/app/assets/logoSun89Base64.ts`).

# Chapter 4: Backend Architecture {#ch-04}

<div class="source-trace">Primary Source: docs/technical-documentation/04-BACKEND-ARCHITECTURE.md</div>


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

<!-- DIAGRAM: D-04-01 | Diagram Arsitektur Backend (Source: 04-BACKEND-ARCHITECTURE.md) -->


---

## 6. Keterbatasan & Observasi Arsitektur Backend

1. **Bypass Lapisan pada Sebagian Controller:** `wilayahController.ts`, `permissionController.ts`, `userController.ts`, dan `publicController.ts` tidak seragam melewati lapisan Service dan sebagian memanggil `db` SQLite langsung. Hal ini perlu dipetakan lebih rinci pada fase dokumentasi *API* dan *Business Logic*.
2. **Ketergantungan Backend ke Struktur `src/`:** Karena backend mengimpor berkas dari `src/domain/*` dan `src/app/data/pricingStore.ts`, batas antara paket frontend dan backend belum terisolasi penuh pada tingkat direktori fisik (meski saat produksi dikompiling oleh `esbuild` menjadi `dist-server/server.mjs`).
3. **Rate Limiter In-Memory:** `rateLimiter.ts` menyimpan `Map` di memori proses Node.js (`server/src/middleware/rateLimiter.ts:40`). Ini bekerja untuk arsitektur *single-process* (`systemd`/satu instance Node), namun tidak terbagi jika kelak dijalankan multi-worker/klaster tanpa *store* terpusat.
4. **Sistem Migrasi Dual-Pattern:** Evolusi skema tersebar di dua tempat—fungsi *inline* di `server/src/database/schema.ts` dan skrip di `server/src/database/migrations/` (`migrationFramework.ts`). Selain itu, `001_add_nopol_clean_functional_index.sql` masih berstatus proposal belum dieksekusi ke DB operasional.
5. **Validasi Middleware Tidak Merata di Semua Router:** Sebagian router memakai middleware validasi khusus dari `middleware/validation.ts` atau `validators/`, sedangkan sebagian lainnya memvalidasi payload langsung di controller/service.

# Chapter 5: Phase A Assessment & Documentation Gaps {#ch-05}

<div class="source-trace">Primary Source: docs/technical-documentation/05-PHASE-A-SYSTEM-MAPPING-REPORT.md</div>


## 1. Cakupan yang Diselesaikan

Phase A berhasil memetakan arsitektur teknis aktual **Admin SUN89 — Biro Jasa Management System** secara menyeluruh di tingkat sistem, frontend, backend, database *(high-level)*, modul, serta integrasi eksternal berdasarkan bukti langsung dari kode sumber dan konfigurasi repositori, tanpa menjalankan aplikasi maupun pengujian dan tanpa memodifikasi kode sumber aplikasi.

---

## 2. Area Repositori yang Diinspeksi

- **Konfigurasi Root & Tooling:** `package.json`, `tsconfig.json`, `vite.config.ts`, `eslint.config.js`, `scripts/build-server.mjs`.
- **Frontend (`src/`):** `src/main.tsx`, `src/app/App.tsx`, `src/app/config/*`, `src/app/context/*`, `src/app/data/*`, `src/app/utils/useLiveSync.tsx`, `src/app/components/*`, `src/data/api/*`, `src/data/repositories/*`, `src/data/storage/*`, dan `src/domain/*`.
- **Backend (`server/src/`):** `server.ts`, `app.ts`, `config/env.ts`, `middleware/*`, daftar 17 file `routes/*`, daftar 17 `controllers/*`, daftar 21 `services/*`, daftar 17 `repositories/*`, `storage/*`, `database/db.ts`, `database/schema.ts`, `database/seed.ts`, `database/stagingInit.ts`, `database/migrations/migrationFramework.ts` & `README.md`, serta `utils/crypto.ts`.
- **Konfigurasi Deployment:** `deploy/nginx/admin-sun89.conf`, `deploy/caddy/Caddyfile`, dan `deploy/backup-offsite.sh`.

*(Berkas `.env`, kredensial operasional, isi file database SQLite operasional/staging, serta direktori `uploads/`/`backups/` sengaja **tidak diakses** sesuai batasan ruang lingkup).*

---

## 3. Dokumen yang Dihasilkan (`docs/technical-documentation/`)

1. `README.md` *(Master Index)* — Indeks dokumentasi teknis, prinsip penyusunan, daftar dokumen Phase A, dan peta jalan Phase A–I.
2. [01-SYSTEM-ARCHITECTURE.md (Ch. 1)](#ch-01) — Gambaran umum sistem, tech stack terverifikasi, diagram arsitektur sistem (Mermaid), komponen & pola komunikasi, serta keterbatasan.
3. [02-TECHNICAL-INVENTORY.md (Ch. 2)](#ch-02) — Peta direktori, tabel tech stack (*Confirmed* / *Partially confirmed* / *Unknown*), *entry point*, inventaris 10 modul utama, akses database tingkat tinggi, dan inventaris integrasi eksternal.
4. [03-FRONTEND-ARCHITECTURE.md (Ch. 3)](#ch-03) — Arsitektur Frontend React SPA, bootstrap autentikasi, pemisahan shell *Admin/Desktop* vs. *MessengerWorkspace*, organisasi komponen, state & akses API hibrida, serta diagram Frontend (Mermaid).
5. [04-BACKEND-ARCHITECTURE.md (Ch. 4)](#ch-04) — Arsitektur Backend Express 5 & `node:sqlite`, *middleware stack*, 17 router + Public API, variasi pola Controller/Service/Repository, *safety guards* DB, serta diagram Backend (Mermaid).
6. [05-PHASE-A-SYSTEM-MAPPING-REPORT.md (Ch. 5)](#ch-05) — Laporan penutupan Phase A ini.

---

## 4. Temuan Arsitektur Utama & Tech Stack Terkonfirmasi

### Tech Stack Terkonfirmasi
- **Frontend:** React (`^18.3.1 || ^19.0.0`), TypeScript (`~5.7.3`), `react-router`, Tailwind CSS `4.1.12`, Radix UI, `lucide-react`, `recharts`, `motion`, `sonner`, `next-themes`, `heic2any`, dibundel oleh **Vite `6.3.5`**.
- **Backend:** Node.js `>=22.0.0` (ESM), **Express `^5.2.1`**, `cors`, `multer`, dikompilasi menjadi `dist-server/server.mjs` menggunakan `esbuild` (`scripts/build-server.mjs`).
- **Database:** SQLite tertanam menggunakan modul bawaan **`node:sqlite` (`DatabaseSync`)** dalam mode WAL (`PRAGMA foreign_keys = ON`), dengan manajemen transaksi sinkron (`BEGIN IMMEDIATE` & `SAVEPOINT`).
- **Keamanan:** JWT HMAC-SHA256 kustom + PBKDF2-SHA512 (`600.000` iterasi) via `node:crypto`, validasi pengguna aktif SQLite pada setiap request, RBAC dinamis berbasis DB (`role_permissions`), *rate limiting in-memory*, dan penyimpanan dokumen disk lokal via UUID + SHA-256.

### Modul Utama Teridentifikasi (10 Kelompok)
1. **Auth & Session**
2. **Dashboard & LiveSync** *(agregasi sisi klien)*
3. **Order Management (Stage 1–8, Koreksi, Rekap)**
4. **Messenger (Monitoring Admin & Mobile Workspace)**
5. **Finance & Accounting (8 Submodul, Kas Terpisah, Laba Rugi, Void)**
6. **Master Data & Estimation (Layanan, Wilayah/Samsat, Metode Bayar, Tarif, Kalkulator)**
7. **Manajemen Karyawan, Pengguna & RBAC (`role_permissions`)**
8. **Document Storage & Short-Lived Ticket Streaming**
9. **Audit Log & Notifications (Konfigurasi/Log SMTP & Notifikasi Klien)**
10. **Public Customer API (`/api/v1/public` & `/api/public`)**

---

## 5. Kesenjangan Dokumentasi & Ketidakpastian (*Documentation Gaps & Uncertainties*)

Berikut adalah observasi kesenjangan teknis dan ketidakjelasan batas tanggung jawab yang ditemukan selama Phase A *(sekadar pencatatan faktual—tanpa modifikasi maupun rekomendasi refactor kode)*:

1. **Lapisan Akses Data Frontend Tidak Seragam:** Sebagian store menggunakan `Repository -> ApiProvider` (`orderStore`, `financeStore`, `pricingStore`), sedangkan `serviceStore.ts`, `paymentMethodStore.ts`, `estimationStore.ts`, `notificationSettingsStore.ts`, dan `permissionStore.ts` memanggil `fetch()` langsung ke API tanpa lapisan repository/provider.
2. **Bypass Lapisan Service pada Controller Backend:** `wilayahController.ts` dan `permissionController.ts` tidak memiliki Service dan langsung mengakses Repository/`db`; sementara `userController.ts`, `publicController.ts`, `orderController.ts`, `documentController.ts`, dan `pricingController.ts` mencampur pemanggilan Service dengan akses langsung Repository atau `db`.
3. **Coupling Direktori Backend (`server/`) ke Frontend (`src/`):** File backend seperti `dbOrderRepository.ts`, `publicController.ts`, dan `seed.ts` mengimpor modul langsung dari `src/domain/*` dan bahkan `src/app/data/pricingStore.ts`, sehingga batas kepemilikan modul *shared* vs. *frontend-only* belum dipisahkan secara fisik ke direktori bersama.
4. **Status Implementasi Email SMTP:** `notificationConfigService.ts` membaca konfigurasi lingkungan SMTP dan mencatat tabel `notification_logs`, tetapi tidak ada pustaka *mail transport* (seperti `nodemailer`) di `package.json`, sehingga pengiriman email aktual masih berstatus *stub/diagnostic*.
5. **Mekanisme Ganda Migrasi Database & Proposal Pending:** Perubahan skema terbagi antara `applySchemaMigrations` di `schema.ts` dan skrip di `server/src/database/migrations/` (`migrationFramework.ts`), disertai file proposal SQL (`001_add_nopol_clean_functional_index.sql`) yang belum dimigrasikan ke DB operasional.
6. **Batas Kepemilikan Data Notifikasi Operasional vs. Log SMTP:** Lonceng notifikasi operasional di UI diderivasi di sisi klien (`notificationAdapter.ts`) dari order/invoice di memori, sedangkan tabel backend `notification_settings` / `notification_logs` khusus untuk pengaturan dan diagnostik email.
7. **Topologi Deployment Produksi Aktual (`Unknown`):** Repositori memiliki templat VPS (`deploy/nginx`, `deploy/caddy`, `deploy/admin-sun89.service`, `backup-offsite.sh`) sekaligus catatan *shared hosting* (`scripts/build-server.mjs`), namun topologi produksi aktual yang berjalan di lingkungan nyata tidak dapat dipastikan hanya dari kode repositori.
8. **Konfigurasi Lingkungan & Aset Lama:** `vite.config.ts` memuat resolver `figma:asset/` ke `src/assets` meski folder tersebut tidak ditemukan di pohon `src/`; `Profile.tsx` masih menyertakan referensi URL `api.dicebear.com`.
9. **Keberadaan Artefak Audit & Dokumentasi Terdahulu:** Repositori sudah memiliki folder historis `docs/audit_arsitektur_data/` dan `documentation/`; konsistensi antara artefak terdahulu tersebut dengan kondisi kode terbaru belum diaudit penuh dan akan diverifikasi bertahap pada Phase B–E menggunakan kode sumber tetap sebagai *primary source of truth*.

---

## 6. Konfirmasi Pembatasan Ruang Lingkup & Kebijakan *No-Testing*

- **Integritas Kode & Data:** Tidak ada file aplikasi frontend/backend, file database, berkas `.env`, kredensial, aset upload/backup, infrastruktur staging, maupun riwayat Git yang dibaca (untuk `.env`/DB/rahasia) ataupun diubah. Seluruh berkas pada proyek manual pengguna (`docs/user-manual/`) tetap utuh 100%.
- **Kepatuhan *Strict No-Testing Policy*:** Tidak ada eksekusi *unit test*, *integration test*, *E2E test*, *Playwright*, *browser automation*, `vite build`, `build-server`, `eslint`, `tsc`, maupun startup server/runtime selama Phase A ini. Seluruh temuan berasal murni dari pembacaan statis kode sumber dan konfigurasi.

---

## 7. Rekomendasi Fase Dokumentasi Berikutnya

Melanjutkan ke **Phase B — Database Structure & ERD** dengan cakupan:
- Inspeksi mendalam seluruh definisi tabel pada `server/src/database/schema.ts`, skrip `server/src/database/migrations/*`, serta kolom SQL vs. kolom JSON terstruktur (`data_json`) yang ditemukan pada `dbOrderRepository.ts`.
- Pembuatan inventaris tabel lengkap, *primary key*, *foreign key*, relasi kardinalitas, ERD terverifikasi kode sumber, serta pemetaan kepemilikan data antar-modul *(tetap tanpa mengakses berkas DB operasional/staging secara langsung)*.

<!-- PART_OPENER: Part II: Database Structure, ERD & Migrations (Phase B) -->

# Chapter 6: Database Overview & Transaction Model {#ch-06}

<div class="source-trace">Primary Source: docs/technical-documentation/06-DATABASE-OVERVIEW.md</div>

> [!NOTE]
> **Editorial Note (`XDOC-02`):** Domain 6 lists **11 tables** (`7` active + `4` legacy) as correctly labeled in Chapter 8 (`08-DATA-DICTIONARY.md`); the `(10 tabel)` header label at line 47 of source `06` is an editorial count slip (the 9 domains sum to **43 tables**: `3+3+5+3+8+11+3+4+3`).


## 1. Teknologi Database & Pengaturan Koneksi

- **Engine:** SQLite lokal tertanam (*embedded relational database*) diakses langsung melalui modul standar Node.js **`node:sqlite` (`DatabaseSync`)** tanpa ORM (`server/src/database/db.ts:13`).
- **Lokasi File Database (`DB_PATH`):** Ditentukan oleh konfigurasi lingkungan di `server/src/config/env.ts` dengan nilai bawaan pengembangan lokal `server/data/database.sqlite` (`getOperationalDbPath()` di `db.ts:25–27`).
- **Konfigurasi Engine pada `getDb()` (`db.ts:186–191`):**
  - `PRAGMA journal_mode = WAL;` — mengaktifkan *Write-Ahead Logging* agar pembacaan berlangsung non-blocking saat penulisan terjadi.
  - `PRAGMA foreign_keys = ON;` — mengaktifkan penegakan integritas *foreign key* di level engine SQLite.
  - `PRAGMA busy_timeout = 5000;` — batas tunggu kunci hingga `5000ms`.

---

## 2. Arsitektur Skema & Inisialisasi Database

1. **Lifecycle Startup Resmi (`server/src/server.ts:14–16`):**
   - Server memanggil `initDatabase({ runSchema: true, allowOperationalWrite: true })` (`db.ts:214–230`), yang membuka koneksi tunggal *lazy singleton* (`_db`) lalu memanggil `initializeSchema(database)` (`schema.ts:233`).
   - Kemudian `createApp({ skipSchemaInit: true })` (`server/src/app.ts:47`) menjalankan `seedDatabase()` (`seed.ts:47`) untuk mengisi data referensi awal bila tabel kosong.
2. **Idempotensi Skema per Koneksi (`schema.ts:227–236`):**
   - `_initializedConnections` (`WeakSet<DatabaseSync>`) mencegah eksekusi ulang `initializeSchema()` berkali-kali pada koneksi yang sama.
3. **Mode *Read-Only* & Pengaman Isolasi (`db.ts:72–207`):**
   - `getReadOnlyDb()` membuka koneksi dengan `{ readOnly: true }`.
   - `getDb()` menolak eksekusi test/staging jika path DB mengarah ke `server/data/database.sqlite` (`assertSafeStagingDbPath()`).
   - Staging menggunakan `server/src/database/stagingInit.ts` (`SUN89_STAGING_MODE=1`).
4. **Manajemen Transaksi (`runInTransaction`, `db.ts:282–370`):**
   - Transaksi tingkat atas memakai `BEGIN IMMEDIATE;` untuk langsung mengunci *WAL write lock*.
   - Transaksi bersarang memakai `SAVEPOINT` & `RELEASE` / `ROLLBACK TO SAVEPOINT` dengan pelacakan kedalaman per koneksi (`WeakMap<DatabaseSync, number>`).
   - Menolak fungsi `async` secara ketat karena API `DatabaseSync` bersifat sinkron, serta mengkarantina koneksi rusak ke `_corruptedConnections` bila *rollback* gagal.

---

## 3. Pengelompokan Domain Database (43 Tabel Terdefinisi)

Berdasarkan definisi sumber (`41` tabel di `schema.ts:initializeSchema`, `1` tabel di `2026-11-19-001-order-cost-revisions.ts`, dan `1` tabel tracking migrasi di `migrationFramework.ts` / file migrasi):

| Domain Aktual | Daftar Tabel | Keterangan Penggunaan di Source |
|---|---|---|
| **1. Authentication, Users & Employees** (`3` tabel + `1` dropped) | `employees`, `users`, `role_permissions` *(legacy dropped: `employee_accounts`)* | Manajemen staf, kredensial PBKDF2-SHA512, sinkronisasi identitas ke `employees`, & matriks RBAC dinamis. |
| **2. Customer Portal & Vehicles** (`3` tabel) | `customers`, `customer_accounts`, `vehicles` | Data pelanggan, akun portal Website Pelanggan, dan registrasi kendaraan untuk order publik/internal. |
| **3. Orders & Operations** (`5` tabel) | `orders`, `order_status_history`, `order_timeline_processes`, `order_cost_revisions`, `order_corrections` | Inti siklus order 8 tahap, riwayat transisi stage, progres proses lokal, pengajuan revisi biaya Stage 4–6, & pengajuan koreksi order. |
| **4. Messenger & Disbursement** (`3` tabel) | `messengers`, `messenger_tasks`, `messenger_reimbursements` | Profil kurir lapangan, definisi relasional tugas kurir *(catatan: status tugas operasional aktif admin/messenger saat ini banyak disimpan di `orders.data_json`)*, dan klaim uang jalan kurir. |
| **5. Finance & Cash Ledgers** (`8` tabel) | `payment_methods`, `finance_invoices`, `invoice_payments`, `kas_kantor`, `pengeluaran`, `kas_messenger`, `internal_transfers`, `laba_rugi_snapshots` | Rekening/saluran pembayaran, invoice tagihan, cicilan/pelunasan & Void, dua buku kas utama terpisah, tabel `pengeluaran`, serta tabel transfer/snapshot Laba Rugi. |
| **6. Master Data, Pricing & Estimation** (`10` tabel) | `services`, `wilayah_administratif`, `samsat_offices`, `samsat_pricing`, `samsat_operational_tariffs`, `service_pricing_configs`, `estimation_templates`, *(legacy/non-aktif: `biaya_layanan`, `harga_dasar_samsat`, `aturan_estimasi`, `master_proses_samsat`)* | Katalog 8 layanan & syarat, 514+ wilayah Kepmendagri 2025, 515 kantor Samsat, katalog tarif dasar R4/R2, tarif khusus per Samsat, aturan jasa layanan, & templat estimasi. |
| **7. Documents & Ticket Streaming** (`3` tabel) | `documents`, `order_documents`, `document_tickets` | Metadata file dokumen di disk (`LocalDiskDocumentStorage`), daftar dokumen masuk/keluar order, dan tabel tiket dokumen terstruktur. |
| **8. Audit Logs & Notifications** (`4` tabel) | `audit_logs`, `security_audit_logs`, `notification_settings`, `notification_logs` | Log aktivitas imutabel, log keamanan (mis. reset/clear log), preferensi & log diagnostik pengiriman email SMTP. |
| **9. System, Idempotency & Migrations** (`3` tabel) | `idempotency_keys`, `file_deletion_jobs`, `schema_migrations` | Pencegahan eksekusi ganda mutasi API, antrean penghapusan file disk, serta pelacakan versi & checksum migrasi. |

---

## 4. Inventaris Lengkap 43 Tabel Database

| No. | Table Name | Domain | Source Definition | Kolom | FK | Status Penggunaan |
|---|---|---|---|---|---|---|
| 1 | `services` | Master Data | `schema.ts:238–251` | 12 | 0 | **Confirmed** (Aktif) |
| 2 | `employees` | Auth & HR | `schema.ts:256–272` | 15 | 0 | **Confirmed** (Aktif) |
| 3 | `users` | Auth & HR | `schema.ts:278–292`, `1494–1604` | 13 | 1 | **Confirmed** (Aktif) |
| 4 | `customers` | Customer Portal | `schema.ts:298–315` | 16 | 0 | **Confirmed** (Aktif via Public/User) |
| 5 | `customer_accounts` | Customer Portal | `schema.ts:321–332` | 9 | 1 | **Confirmed** (Aktif via Public/User) |
| 6 | `vehicles` | Customer Portal | `schema.ts:337–350` | 12 | 1 | **Confirmed** (Aktif via Public/User) |
| 7 | `orders` | Orders & Ops | `schema.ts:355–386`, `1275–1314` | 34 | 6 | **Confirmed** (Inti Aktif) |
| 8 | `order_status_history` | Orders & Ops | `schema.ts:392–401` | 8 | 2 | **Confirmed** (Aktif) |
| 9 | `order_timeline_processes` | Orders & Ops | `schema.ts:406–419` | 12 | 1 | **Confirmed** (Dipakai `publicController` & cleanup) |
| 10 | `order_cost_revisions` | Orders & Ops | `migrations/2026-11-19-001:26–49` | 21 | 1 | **Confirmed** (Aktif via `dbOrderCostRevisionRepository`) |
| 11 | `order_corrections` | Orders & Ops | `schema.ts:951–965` | 13 | 1 | **Confirmed** (Aktif) |
| 12 | `samsat_pricing` | Master Data | `schema.ts:424–438`, `1998`, `2119` | 13 | 0 | **Confirmed** (Aktif) |
| 13 | `wilayah_administratif` | Master Data | `schema.ts:442–453` | 10 | 0 | **Confirmed** (Aktif) |
| 14 | `samsat_offices` | Master Data | `schema.ts:458–470`, `1937–1951` | 14 | 1 | **Confirmed** (Aktif) |
| 15 | `samsat_operational_tariffs` | Master Data | `schema.ts:474–490`, `2138` | 10 | 4 | **Confirmed** (Aktif) |
| 16 | `service_pricing_configs` | Master Data | `schema.ts:850–860` | 9 | 0 | **Confirmed** (Aktif — menggantikan `biaya_layanan`) |
| 17 | `biaya_layanan` | Master Data (Legacy) | `schema.ts:502–516` | 12 | 1 | **Confirmed** *(Deprecated/Legacy — hanya seed & reset)* |
| 18 | `harga_dasar_samsat` | Master Data (Legacy) | `schema.ts:527–536` | 8 | 0 | **Confirmed** *(Deprecated/Legacy — hanya seed & reset)* |
| 19 | `aturan_estimasi` | Estimation (Legacy) | `schema.ts:541–551` | 8 | 1 | **Partially confirmed** *(Hanya seed & reset; tidak dipakai estimator aktif)* |
| 20 | `master_proses_samsat` | Master Data (Legacy) | `schema.ts:555–565` | 8 | 1 | **Partially confirmed** *(Hanya seed & reset; belum ada repo aktif)* |
| 21 | `estimation_templates` | Estimation | `schema.ts:569–577` | 7 | 0 | **Confirmed** (Aktif via `dbEstimationRepository`) |
| 22 | `payment_methods` | Finance | `schema.ts:627–636`, `1869–1907` | 8 | 0 | **Confirmed** (Aktif) |
| 23 | `finance_invoices` | Finance | `schema.ts:582–598`, `1224`, `1330–1383` | 34 | 2 | **Confirmed** (Inti Aktif) |
| 24 | `invoice_payments` | Finance | `schema.ts:877–899`, `1228–1236` + mig `2026-11-11` | 25 | 7 | **Confirmed** (Aktif) |
| 25 | `kas_kantor` | Finance | `schema.ts:604–615`, `1225`, `1412–1422` + mig | 15 | 2 | **Confirmed** (Aktif) |
| 26 | `pengeluaran` | Finance | `schema.ts:617–625`, `1226–1227`, `1436–1446` + mig | 12 | 3 | **Confirmed** *(Dipakai lookup/reimbursement & kas)* |
| 27 | `kas_messenger` | Finance | `schema.ts:829–845`, `1638–1648` + mig | 17 | 2 | **Confirmed** (Aktif) |
| 28 | `internal_transfers` | Finance | `schema.ts:928–945` | 16 | 3 | **Partially confirmed** *(Ada di schema, seed sintetis, & erasure; mutasi aktif via transfer controller/kas ledger perlu verifikasi di Phase E/G)* |
| 29 | `laba_rugi_snapshots` | Finance | `schema.ts:906–921` | 14 | 4 | **Partially confirmed** *(Schema & cleanup ada; Laba Rugi runtime dihitung dinamis di `labaRugiCanonical.ts`)* |
| 30 | `audit_logs` | Audit | `schema.ts:646–656` | 9 | 0 | **Confirmed** (Aktif) |
| 31 | `security_audit_logs` | Audit | `schema.ts:660–670` | 9 | 0 | **Confirmed** (Aktif) |
| 32 | `documents` | Documents | `schema.ts:674–693`, `1129–1148` | 16 | 2 | **Confirmed** (Aktif) |
| 33 | `order_documents` | Documents | `schema.ts:699–713` | 13 | 1 | **Partially confirmed** *(Schema, seed sintetis, & cleanup di `dbOrderRepository`; lampiran utama lewat `documents` + `orders.data_json`)* |
| 34 | `document_tickets` | Documents | `schema.ts:718–728` | 9 | 2 | **Partially confirmed** *(Schema & cleanup ada; tiket akses preview/download disimpan in-memory di `documentTicketService.ts`)* |
| 35 | `notification_settings` | Notifications | `schema.ts:733–742` | 8 | 0 | **Confirmed** (Aktif) |
| 36 | `notification_logs` | Notifications | `schema.ts:744–753` | 8 | 0 | **Confirmed** (Aktif) |
| 37 | `role_permissions` | RBAC | `schema.ts:757–762` | 4 | 0 | **Confirmed** (Aktif) |
| 38 | `messengers` | Messenger | `schema.ts:764–771` | 6 | 1 | **Confirmed** (Aktif) |
| 39 | `messenger_tasks` | Messenger | `schema.ts:776–787` | 10 | 2 | **Partially confirmed** *(Schema & seed sintetis ada; penugasan harian saat ini disimpan di `orders.data_json`)* |
| 40 | `messenger_reimbursements` | Messenger & Finance | `schema.ts:793–823`, `1663–1674` | 29 | 2 | **Confirmed** (Aktif) |
| 41 | `idempotency_keys` | System | `schema.ts:865–873`, `1690` | 7 | 0 | **Confirmed** (Aktif) |
| 42 | `file_deletion_jobs` | System / Storage | `schema.ts:970–980`, `1763` | 9 | 0 | **Confirmed** (Aktif di `permanentErasureService.ts`) |
| 43 | `schema_migrations` | System / Migrations | `migrationFramework.ts:230–254` | 13 | 0 | **Confirmed** (Dibuat saat migrasi RBAC/cost revisions/framework berjalan) |

> **Observasi Tabel Non-Schema & Tabel Terhapus:**
> - **`employee_accounts`**: Dihapus oleh `DROP TABLE IF EXISTS employee_accounts;` (`schema.ts:296`, `1597`), namun masih dicek secara defensif oleh `permanentErasureService.ts`.
> - **`payroll_history`**: Direferensikan dalam query `dbEmployeeRepository.ts:260` meskipun tidak ada definisi `CREATE TABLE payroll_history` di `schema.ts`.
> - **`order_messenger_tasks`**: Direferensikan dalam cleanup `dbOrderRepository.ts:936` meskipun tidak ada definisi `CREATE TABLE order_messenger_tasks` di `schema.ts`.

---

## 5. Keterbatasan & Dokumen Terkait

- **Status Data Operasional Aktual (`Unknown`):** Phase B murni menginspeksi definisi kode sumber dan tidak membuka berkas database operasional (`database.sqlite`), sehingga baris aktual serta keberhasilan migrasi manual pada DB produksi tidak diverifikasi.
- **Tautan Dokumen Phase B:**
  - [07-ENTITY-RELATIONSHIP-DIAGRAM.md (Ch. 7)](#ch-07) — ERD Lengkap & ERD per Domain (FK Enforced vs. Logical Relationships).
  - [08-DATA-DICTIONARY.md (Ch. 8)](#ch-08) — Kamus Data Lengkap 43 Tabel, Kolom, Constraint, & Indeks.
  - [09-JSON-AND-SEMISTRUCTURED-DATA.md (Ch. 9)](#ch-09) — Struktur Kolom JSON & Data Semi-Terstruktur.
  - [10-DATABASE-MIGRATIONS.md (Ch. 10)](#ch-10) — Dokumentasi Mekanisme, Kerangka & Daftar Migrasi Database.

# Chapter 7: Entity Relationship Diagrams (Full & Domain ERDs) {#ch-07}

<div class="source-trace">Primary Source: docs/technical-documentation/07-ENTITY-RELATIONSHIP-DIAGRAM.md</div>


## 1. Legenda Jenis Relasi

| Gaya Garis Mermaid | Arti Teknis | Pembuktian |
|---|---|---|
| **`\|\|--o{` / `\|\|--o\|`** *(garis utuh)* | **FK Enforced** — Foreign Key didefinisikan eksplisit pada DDL SQLite (`PRAGMA foreign_keys = ON`). | `REFERENCES ...` di `schema.ts` / `migrations/` |
| **`\|\|..o{` / `\|\|..o\|`** *(garis putus-putus)* | **Logical Relationship** — Tidak ada constraint `FOREIGN KEY` di DDL, tetapi berelasi di level query/aplikasi (pencocokan ID, `order_no`, `invoice_no`, `reimbursement_id`). | Repository SQL `WHERE`/`JOIN` & *backfill logic* |

---

## 2. Full Database ERD (Ringkasan Keterhubungan Lintas Domain)

Diagram berikut meringkas seluruh relasi kunci antardomain tanpa mencantumkan semua kolom atribut non-key agar tetap terbaca:

<!-- DIAGRAM: D-07-01 | Full Database ERD (Ringkasan Keterhubungan Lintas Domain) (Source: 07-ENTITY-RELATIONSHIP-DIAGRAM.md) -->


---

## 3. Domain ERD

### 3.1 User, Employees, Customers & RBAC ERD

<!-- DIAGRAM: D-07-02 | User, Employees, Customers & RBAC ERD (Source: 07-ENTITY-RELATIONSHIP-DIAGRAM.md) -->


### 3.2 Core Order & Operational ERD

<!-- DIAGRAM: D-07-03 | Core Order & Operational ERD (Source: 07-ENTITY-RELATIONSHIP-DIAGRAM.md) -->


### 3.3 Finance & Cash Ledger ERD

<!-- DIAGRAM: D-07-04 | Finance & Cash Ledger ERD (Source: 07-ENTITY-RELATIONSHIP-DIAGRAM.md) -->


### 3.4 Master Data & Pricing ERD

<!-- DIAGRAM: D-07-05 | Master Data & Pricing ERD (Source: 07-ENTITY-RELATIONSHIP-DIAGRAM.md) -->


*(Catatan: Tabel legacy `biaya_layanan`, `aturan_estimasi`, `master_proses_samsat` ber-FK ke `services(id)`, sedangkan `harga_dasar_samsat` berdiri sendiri tanpa FK).*

### 3.5 Messenger, Documents & Notifications/Audit ERD

<!-- DIAGRAM: D-07-06 | Messenger, Documents & Notifications/Audit ERD (Source: 07-ENTITY-RELATIONSHIP-DIAGRAM.md) -->


*(Tabel mandiri tanpa FK: `audit_logs`, `security_audit_logs`, `notification_settings`, `notification_logs`, `idempotency_keys`, `file_deletion_jobs`, `schema_migrations`, dan `harga_dasar_samsat` — terhubung hanya secara logis lewat ID aktor/entitas string).*

---

## 4. Ringkasan Perbedaan FK-Enforced vs. Logical Relationship & Batasan

| Pasangan Entitas | Jenis Relasi | Status Penegakan & Observasi Sumber |
|---|---|---|
| `orders` ↔ `finance_invoices` (`order_no`) | **Logical** | Tidak ada `FOREIGN KEY` maupun `UNIQUE` constraint default pada `finance_invoices.order_no` di `schema.ts:582–598` (`UNIQUE idx_invoices_order_unique` didefinisikan di migrasi `2026-11-12-001` terpisah). |
| `service_pricing_configs` ↔ `services` / `samsat_offices` | **Logical** | Tidak ada `FOREIGN KEY` di `schema.ts:850–860`; integritas diperiksa di kode `wilayahController.ts:260` & `dbServiceRepository.ts:212`. |
| `kas_kantor` / `pengeluaran` / `kas_messenger` ↔ `orders` / `finance_invoices` | **Logical** | Kolom `order_no` & `invoice_no` ditambahkan sebagai teks tanpa `FOREIGN KEY` (`schema.ts:1416–1442`). |
| `messenger_reimbursements` ↔ `pengeluaran` / `kas_messenger` | **Logical & Partial FK** | `pengeluaran.reimbursement_id` memiliki **FK ke `messenger_reimbursements(id)`** (`schema.ts:1226`), sedangkan `messenger_reimbursements.pengeluaran_id` & `kas_messenger_id` dan `kas_messenger.reimbursement_id` tidak memiliki FK eksplisit. |
| `order_cost_revisions.actor_employee_id` / `approved_by_employee_id` | **Logical** | Hanya `order_no` yang ber-FK (`ON DELETE CASCADE`), kolom employee ID berupa string bebas. |
| `audit_logs`, `security_audit_logs`, `documents.uploaded_by_id` | **Logical** | Menyimpan `user_id`/`uploaded_by_id` dalam string (mis. `"usr-1"` atau `"SYSTEM_MIGRATION"`), bukan integer FK. |

# Chapter 8: Complete Data Dictionary (43 Tables) {#ch-08}

<div class="source-trace">Primary Source: docs/technical-documentation/08-DATA-DICTIONARY.md</div>


## Daftar Isi Domain & Tabel

1. **Domain 1 — Authentication, Users & Employees (3 Tabel + 1 Dropped):** `employees`, `users`, `role_permissions` *(legacy dropped: `employee_accounts`)*
2. **Domain 2 — Customer Portal & Vehicles (3 Tabel):** `customers`, `customer_accounts`, `vehicles`
3. **Domain 3 — Orders & Operations (5 Tabel):** `orders`, `order_status_history`, `order_timeline_processes`, `order_cost_revisions`, `order_corrections`
4. **Domain 4 — Messenger & Disbursement (3 Tabel):** `messengers`, `messenger_tasks`, `messenger_reimbursements`
5. **Domain 5 — Finance & Cash Ledgers (8 Tabel):** `payment_methods`, `finance_invoices`, `invoice_payments`, `kas_kantor`, `pengeluaran`, `kas_messenger`, `internal_transfers`, `laba_rugi_snapshots`
6. **Domain 6 — Master Data, Pricing & Estimation (11 Tabel):** `services`, `wilayah_administratif`, `samsat_offices`, `samsat_pricing`, `samsat_operational_tariffs`, `service_pricing_configs`, `estimation_templates`, *(legacy/non-aktif)* `biaya_layanan`, `harga_dasar_samsat`, `aturan_estimasi`, `master_proses_samsat`
7. **Domain 7 — Documents & Ticket Streaming (3 Tabel):** `documents`, `order_documents`, `document_tickets`
8. **Domain 8 — Audit Logs & Notifications (4 Tabel):** `audit_logs`, `security_audit_logs`, `notification_settings`, `notification_logs`
9. **Domain 9 — System, Idempotency & Migrations (3 Tabel):** `idempotency_keys`, `file_deletion_jobs`, `schema_migrations`
10. **Catatan Khusus: Tabel Terhapus & Referensi Non-Schema:** `employee_accounts`, `payroll_history`, `order_messenger_tasks`

> **Catatan Konvensi Kamus Data:**
> - **Nullable:** `NOT NULL` vs `NULL` *(di SQLite kolom tanpa `NOT NULL` secara efektif nullable kecuali `INTEGER PRIMARY KEY`)*.
> - **Key:** `PK` (Primary Key), `FK` (Foreign Key dengan `REFERENCES`), `UQ` (Unique Constraint / Unique Index), `CHK` (Check Constraint).
> - **Indeks:** Indeks sekunder yang teridentifikasi dari source dicantumkan di bawah setiap tabel; indeks bawaan SQLite `sqlite_autoindex_*` untuk PK/`UNIQUE` tidak ditulis ulang terpisah.

---

## Domain 1 — Authentication, Users & Employees

### 1. `employees`

- **Definisi Sumber:** `server/src/database/schema.ts:256–272`
- **Jumlah Kolom:** 15 | **FK:** 0 | **Status Penggunaan:** **Confirmed (Aktif)**
- **Peran & Kepemilikan:** Data master karyawan (Admin, Finance, SVP/Administrator, Messenger) yang menjadi jangkar identitas ke `users`, `messengers`, `orders`, serta kolom relasional `*_employee_id`.

| Kolom | Tipe | Nullable | Key | Default | Deskripsi & Penggunaan | Evidence |
|---|---|---|---|---|---|---|
| `id` | `TEXT` | `NOT NULL` | `PK` | — | Identifier unik karyawan. | `schema.ts:257` |
| `nik_ktp` | `TEXT` | `NOT NULL` | `UQ` | — | Nomor Induk Kependudukan (KTP), unik per karyawan. | `schema.ts:258` |
| `nama_lengkap` | `TEXT` | `NOT NULL` | — | — | Nama lengkap karyawan. | `schema.ts:259` |
| `no_hp` | `TEXT` | `NOT NULL` | — | — | Nomor telepon / HP karyawan. | `schema.ts:260` |
| `tgl_lahir` | `TEXT` | `NOT NULL` | — | — | Tanggal lahir karyawan (format teks ISO/tanggal). | `schema.ts:261` |
| `wilayah` | `TEXT` | `NOT NULL` | — | — | Wilayah kerja atau penugasan karyawan. | `schema.ts:262` |
| `alamat_domisili` | `TEXT` | `NOT NULL` | — | — | Alamat tempat tinggal karyawan. | `schema.ts:263` |
| `jabatan` | `TEXT` | `NOT NULL` | — | — | Jabatan organisasi karyawan (mis. `ADMIN`, `FINANCE`, `MESSENGER`, `SVP`). | `schema.ts:264` |
| `avatar_url` | `TEXT` | `NULL` | — | — | URL atau path foto profil karyawan. | `schema.ts:265` |
| `gaji_pokok` | `REAL` | `NOT NULL` | — | `0` | Nominal gaji pokok karyawan. | `schema.ts:266` |
| `status_karyawan` | `TEXT` | `NOT NULL` | — | `'TETAP'` | Status kepegawaian (bawaan `'TETAP'`). | `schema.ts:267` |
| `tanggal_bergabung` | `TEXT` | `NULL` | — | — | Tanggal mulai bergabung karyawan. | `schema.ts:268` |
| `jenis_kelamin` | `TEXT` | `NULL` | — | `'Laki-laki'` | Jenis kelamin karyawan. | `schema.ts:269` |
| `created_at` | `TEXT` | `NOT NULL` | — | `(datetime('now'))` | Waktu pencatatan baris. | `schema.ts:270` |
| `updated_at` | `TEXT` | `NOT NULL` | — | `(datetime('now'))` | Waktu pembaruan terakhir baris. | `schema.ts:271` |

- **Constraints & Indexes:** `UNIQUE(nik_ktp)`, indeks `idx_employees_nik` (`nik_ktp`), `idx_employees_wilayah` (`wilayah`), `idx_employees_jabatan` (`jabatan`).

---

### 2. `users`

- **Definisi Sumber:** `server/src/database/schema.ts:278–292`, `1494–1604` (konsolidasi dari `employee_accounts`)
- **Jumlah Kolom:** 13 | **FK:** 1 | **Status Penggunaan:** **Confirmed (Aktif)**
- **Peran & Kepemilikan:** Akun autentikasi internal (JWT & PBKDF2-SHA512) untuk login panel SUN89 Admin dan Messenger Workspace.

| Kolom | Tipe | Nullable | Key | Default | Deskripsi & Penggunaan | Evidence |
|---|---|---|---|---|---|---|
| `id` | `INTEGER` | `NOT NULL` | `PK` | `AUTOINCREMENT` | ID numerik unik akun pengguna internal. | `schema.ts` |
| `employee_id` | `TEXT` | `NULL` | `FK`, `UQ` | — | Relasi 1:1 opsional ke `employees(id)` dengan `ON DELETE SET NULL`. | `schema.ts` |
| `email` | `TEXT` | `NOT NULL` | `UQ` | — | Email login unik akun internal. | `schema.ts` |
| `password_hash` | `TEXT` | `NOT NULL` | — | — | Hash kata sandi (PBKDF2-SHA512). | `schema.ts` |
| `password_salt` | `TEXT` | `NOT NULL` | — | — | Salt kriptografis per pengguna untuk verifikasi kata sandi. | `schema.ts` |
| `nama` | `TEXT` | `NOT NULL` | — | — | Nama tampilan akun pengguna. | `schema.ts` |
| `jabatan` | `TEXT` | `NOT NULL` | — | `'ADMIN'` | Label jabatan akun pengguna. | `schema.ts` |
| `role` | `TEXT` | `NOT NULL` | — | `'admin'` | Peran otorisasi RBAC (mis. `administrator`, `admin`, `finance`, `messenger`, atau historis `svp`). | `schema.ts`, `2026-11-15-001` |
| `status` | `TEXT` | `NOT NULL` | — | `'Aktif'` | Status aktif/nonaktif akun untuk verifikasi login real-time. | `schema.ts` |
| `avatar_url` | `TEXT` | `NULL` | — | — | URL/path avatar pengguna. | `schema.ts` |
| `last_login_at` | `TEXT` | `NULL` | — | — | Timestamp keberhasilan login terakhir. | `schema.ts` |
| `created_at` | `TEXT` | `NOT NULL` | — | `(datetime('now'))` | Waktu pembuatan akun. | `schema.ts` |
| `updated_at` | `TEXT` | `NOT NULL` | — | `(datetime('now'))` | Waktu pembaruan terakhir akun. | `schema.ts` |

- **Constraints & Indexes:** `FK employee_id -> employees(id) ON DELETE SET NULL`, `UNIQUE(employee_id)`, `UNIQUE(email)`; indeks `idx_users_email` (`email`, UNIQUE), `idx_users_employee_id` (`employee_id`, UNIQUE), `idx_users_role` (`role`), `idx_users_status` (`status`).

---

### 3. `role_permissions`

- **Definisi Sumber:** `server/src/database/schema.ts:757–762`
- **Jumlah Kolom:** 4 | **FK:** 0 | **Status Penggunaan:** **Confirmed (Aktif)**
- **Peran & Kepemilikan:** Menyimpan konfigurasi matriks hak akses dinamis (RBAC) per peran yang dikelola melalui `dbPermissionRepository.ts` dan dimutakhirkan oleh migrasi `2026-11-14-001`.

| Kolom | Tipe | Nullable | Key | Default | Deskripsi & Penggunaan | Evidence |
|---|---|---|---|---|---|---|
| `role` | `TEXT` | `NOT NULL` | `PK` | — | Nama peran RBAC (`admin`, `finance`, `messenger`, `administrator`, dll.). | `schema.ts:758` |
| `permissions_json` | `TEXT` | `NOT NULL` | — | — | Objek JSON berisi flag modul/aksi peran (lihat Dokumen `09`). | `schema.ts:759` |
| `updated_at` | `TEXT` | `NOT NULL` | — | `(datetime('now'))` | Timestamp perubahan izin terakhir. | `schema.ts:760` |
| `updated_by` | `TEXT` | `NULL` | — | — | Identitas aktor pengubah konfigurasi izin. | `schema.ts:761` |

- **Constraints & Indexes:** Primary key pada `role`; tidak terdapat indeks sekunder eksplisit tambahan.

---

## Domain 2 — Customer Portal & Vehicles

### 4. `customers`

- **Definisi Sumber:** `server/src/database/schema.ts:298–315`
- **Jumlah Kolom:** 16 | **FK:** 0 | **Status Penggunaan:** **Confirmed (Aktif)**
- **Peran & Kepemilikan:** Profil pelanggan perorangan atau korporat beserta alamat terstruktur untuk pembuatan order dan portal pelanggan publik.

| Kolom | Tipe | Nullable | Key | Default | Deskripsi & Penggunaan | Evidence |
|---|---|---|---|---|---|---|
| `id` | `TEXT` | `NOT NULL` | `PK` | — | Identifier unik pelanggan. | `schema.ts:299` |
| `tipe_pelanggan` | `TEXT` | `NOT NULL` | — | `'PERORANGAN'` | Klasifikasi tipe pelanggan (mis. `'PERORANGAN'`, korporat/mitra). | `schema.ts:300` |
| `nama_lengkap` | `TEXT` | `NOT NULL` | — | — | Nama lengkap pelanggan. | `schema.ts:301` |
| `nomor_wa` | `TEXT` | `NOT NULL` | — | — | Nomor WhatsApp utama pelanggan. | `schema.ts:302` |
| `email` | `TEXT` | `NULL` | — | — | Alamat email pelanggan (opsional). | `schema.ts:303` |
| `provinsi` | `TEXT` | `NULL` | — | — | Nama provinsi alamat pelanggan. | `schema.ts:304` |
| `kota_kabupaten` | `TEXT` | `NULL` | — | — | Nama kota/kabupaten alamat pelanggan. | `schema.ts:305` |
| `kecamatan` | `TEXT` | `NULL` | — | — | Nama kecamatan alamat pelanggan. | `schema.ts:306` |
| `desa_kelurahan` | `TEXT` | `NULL` | — | — | Nama desa/kelurahan alamat pelanggan. | `schema.ts:307` |
| `rt_rw` | `TEXT` | `NULL` | — | — | Informasi RT/RW alamat pelanggan. | `schema.ts:308` |
| `no_rumah` | `TEXT` | `NULL` | — | — | Nomor rumah alamat pelanggan. | `schema.ts:309` |
| `patokan` | `TEXT` | `NULL` | — | — | Patokan lokasi alamat penjemputan/pengantaran. | `schema.ts:310` |
| `detail_alamat` | `TEXT` | `NULL` | — | — | Alamat lengkap atau keterangan tambahan. | `schema.ts:311` |
| `link_google_maps` | `TEXT` | `NULL` | — | — | Tautan lokasi Google Maps pelanggan. | `schema.ts:312` |
| `created_at` | `TEXT` | `NOT NULL` | — | `(datetime('now'))` | Waktu pendaftaran data pelanggan. | `schema.ts:313` |
| `updated_at` | `TEXT` | `NOT NULL` | — | `(datetime('now'))` | Waktu pembaruan terakhir data pelanggan. | `schema.ts:314` |

- **Constraints & Indexes:** Indeks `idx_customers_wa` (`nomor_wa`), `idx_customers_nama` (`nama_lengkap`), `idx_customers_tipe` (`tipe_pelanggan`).

---

### 5. `customer_accounts`

- **Definisi Sumber:** `server/src/database/schema.ts:321–332`
- **Jumlah Kolom:** 9 | **FK:** 1 | **Status Penggunaan:** **Confirmed (Aktif via Public/User Portal)**
- **Peran & Kepemilikan:** Kredensial autentikasi akun pelanggan untuk akses portal publik (`/api/v1/public/*`).

| Kolom | Tipe | Nullable | Key | Default | Deskripsi & Penggunaan | Evidence |
|---|---|---|---|---|---|---|
| `id` | `TEXT` | `NOT NULL` | `PK` | — | Identifier unik akun portal pelanggan. | `schema.ts:322` |
| `customer_id` | `TEXT` | `NOT NULL` | `FK` | — | Referensi pemilik profil di `customers(id)`. | `schema.ts:323` |
| `email` | `TEXT` | `NOT NULL` | `UQ` | — | Email login unik pelanggan portal publik. | `schema.ts:324` |
| `password_hash` | `TEXT` | `NOT NULL` | — | — | Hash kata sandi akun pelanggan. | `schema.ts:325` |
| `password_salt` | `TEXT` | `NULL` | — | — | Salt kriptografis kata sandi (nullable pada skema). | `schema.ts:326` |
| `status_akun` | `TEXT` | `NOT NULL` | — | `'AKTIF'` | Status aktif akun portal pelanggan. | `schema.ts:327` |
| `last_login_at` | `TEXT` | `NULL` | — | — | Timestamp login terakhir portal pelanggan. | `schema.ts:328` |
| `created_at` | `TEXT` | `NOT NULL` | — | `(datetime('now'))` | Waktu pembuatan akun. | `schema.ts:329` |
| `updated_at` | `TEXT` | `NOT NULL` | — | `(datetime('now'))` | Waktu pembaruan terakhir akun. | `schema.ts:330` |

- **Constraints & Indexes:** `FK customer_id -> customers(id) ON DELETE CASCADE`, `UNIQUE(email)`; indeks `idx_cust_accounts_email` (`email`), `idx_cust_accounts_cust` (`customer_id`).

---

### 6. `vehicles`

- **Definisi Sumber:** `server/src/database/schema.ts:337–350`
- **Jumlah Kolom:** 12 | **FK:** 1 | **Status Penggunaan:** **Confirmed (Aktif via Public/Order)**
- **Peran & Kepemilikan:** Registrasi unit kendaraan (R4/R2) milik pelanggan yang dapat direferensikan oleh `orders`.

| Kolom | Tipe | Nullable | Key | Default | Deskripsi & Penggunaan | Evidence |
|---|---|---|---|---|---|---|
| `id` | `TEXT` | `NOT NULL` | `PK` | — | Identifier unik kendaraan. | `schema.ts:338` |
| `customer_id` | `TEXT` | `NOT NULL` | `FK` | — | Pemilik kendaraan di `customers(id)`. | `schema.ts:339` |
| `nopol` | `TEXT` | `NOT NULL` | `UQ` | — | Nomor polisi / plat kendaraan unik. | `schema.ts:340` |
| `r4_r2` | `TEXT` | `NOT NULL` | `CHK` | — | Klasifikasi roda kendaraan: `'R4'` atau `'R2'`. | `schema.ts:341` |
| `merk` | `TEXT` | `NULL` | — | — | Merek kendaraan. | `schema.ts:342` |
| `model` | `TEXT` | `NULL` | — | — | Model/tipe kendaraan. | `schema.ts:343` |
| `tahun_pembuatan` | `INTEGER` | `NULL` | — | — | Tahun pembuatan kendaraan. | `schema.ts:344` |
| `warna` | `TEXT` | `NULL` | — | — | Warna kendaraan. | `schema.ts:345` |
| `nomor_rangka` | `TEXT` | `NULL` | — | — | Nomor rangka kendaraan. | `schema.ts:346` |
| `nomor_mesin` | `TEXT` | `NULL` | — | — | Nomor mesin kendaraan. | `schema.ts:347` |
| `nama_pemilik_stnk` | `TEXT` | `NOT NULL` | — | — | Nama pemilik yang tertera di STNK. | `schema.ts:348` |
| `created_at` | `TEXT` | `NULL` | — | `(datetime('now'))` | Timestamp pencatatan kendaraan. | `schema.ts:349` |

- **Constraints & Indexes:** `FK customer_id -> customers(id)`, `UNIQUE(nopol)`, `CHECK(r4_r2 IN ('R4', 'R2'))`; indeks `idx_vehicles_customer` (`customer_id`), `idx_vehicles_nopol` (`nopol`).

---

## Domain 3 — Orders & Operations

### 7. `orders`

- **Definisi Sumber:** `server/src/database/schema.ts:355–386`, `1275–1314`
- **Jumlah Kolom:** 34 | **FK:** 6 | **Status Penggunaan:** **Confirmed (Inti Aktif)**
- **Peran & Kepemilikan:** Tabel transaksi utama seluruh operasional layanan biro jasa (siklus 8 tahap dari Verifikasi hingga Selesai, metadata biaya & status pembayaran, serta payload lengkap pada `data_json`).

| Kolom | Tipe | Nullable | Key | Default | Deskripsi & Penggunaan | Evidence |
|---|---|---|---|---|---|---|
| `order_no` | `TEXT` | `NOT NULL` | `PK` | — | Nomor order unik (kunci primer utama lintas sistem). | `schema.ts:356` |
| `customer` | `TEXT` | `NOT NULL` | — | — | Nama pelanggan terdenormalisasi untuk tampilan/pencarian cepat. | `schema.ts:357` |
| `nomor_hp` | `TEXT` | `NOT NULL` | — | — | Nomor HP/WhatsApp pelanggan terdenormalisasi. | `schema.ts:358` |
| `layanan` | `TEXT` | `NOT NULL` | — | — | Nama layanan yang dipesan. | `schema.ts:359` |
| `nopol` | `TEXT` | `NOT NULL` | — | — | Nomor polisi kendaraan pada order. | `schema.ts:360` |
| `current_step` | `INTEGER` | `NOT NULL` | — | `1` | Nomor langkah workflow aktif (`1` s.d. `8`). | `schema.ts:361` |
| `current_stage_name` | `TEXT` | `NOT NULL` | — | `'Verifikasi'` | Nama tahap workflow saat ini. | `schema.ts:362` |
| `payment_status` | `TEXT` | `NOT NULL` | — | `'Belum Lunas'` | Ringkasan status pembayaran order. | `schema.ts:363` |
| `total_biaya` | `REAL` | `NOT NULL` | — | `0` | Total biaya order keseluruhan. | `schema.ts:364` |
| `is_archived` | `INTEGER` | `NOT NULL` | — | `0` | Flag arsip order (`0` aktif, `1` terarsip). | `schema.ts:365` |
| `data_json` | `TEXT` | `NOT NULL` | — | — | Dokumen JSON lengkap objek `OrderData` (lihat Dokumen `09`). | `schema.ts:366` |
| `created_at` | `TEXT` | `NOT NULL` | — | `(datetime('now'))` | Waktu pembuatan order. | `schema.ts:367` |
| `updated_at` | `TEXT` | `NOT NULL` | — | `(datetime('now'))` | Waktu pembaruan terakhir order. | `schema.ts:368` |
| `service_id` | `TEXT` | `NULL` | `FK` | — | Referensi ke `services(id)`. | `schema.ts` |
| `tanggal_masuk_berkas` | `TEXT` | `NULL` | — | — | Tanggal masuk berkas fisik order. | `schema.ts` |
| `samsat_asal` | `TEXT` | `NULL` | — | — | Nama kantor Samsat asal terdenormalisasi. | `schema.ts` |
| `samsat_tujuan` | `TEXT` | `NULL` | — | `'-'` | Nama kantor Samsat tujuan terdenormalisasi (untuk layanan mutasi). | `schema.ts` |
| `customer_id` | `TEXT` | `NULL` | `FK` | — | Referensi ke `customers(id)`. | `schema.ts` |
| `vehicle_id` | `TEXT` | `NULL` | `FK` | — | Referensi ke `vehicles(id)`. | `schema.ts` |
| `samsat_asal_id` | `TEXT` | `NULL` | `FK` | — | Referensi ke `samsat_offices(id)` untuk Samsat asal. | `schema.ts` |
| `samsat_tujuan_id` | `TEXT` | `NULL` | `FK` | `'-'` | Referensi ke `samsat_offices(id)` untuk Samsat tujuan. *(Nilai default `'-'` perlu dijaga agar tidak memicu pelanggaran FK bila bukan `NULL`).* | `schema.ts` |
| `cashback_mitra` | `REAL` | `NULL` | — | `0` | Nominal cashback/komisi mitra terkait order. | `schema.ts` |
| `channel_order` | `TEXT` | `NULL` | — | `'LOKET_ADMIN'` | Kanal sumber masuk order (mis. `'LOKET_ADMIN'`, portal publik). | `schema.ts` |
| `created_by_employee_id` | `TEXT` | `NULL` | `FK` | — | Referensi ke `employees(id)` pembuat order. | `schema.ts` |
| `biaya_antar_jemput` | `REAL` | `NOT NULL` | — | `0` | Kolom proyeksi komponen biaya antar-jemput. | `schema.ts:1275–1314` |
| `biaya_jasa` | `REAL` | `NOT NULL` | — | `0` | Kolom proyeksi komponen biaya jasa biro jasa. | `schema.ts:1275–1314` |
| `nama_penerima_keluar` | `TEXT` | `NULL` | — | — | Nama penerima pengembalian/uang keluar terkait order. | `schema.ts:1275–1314` |
| `bank_uang_keluar` | `TEXT` | `NULL` | — | — | Nama bank tujuan pengembalian/uang keluar. | `schema.ts:1275–1314` |
| `metode_pembayaran_keluar` | `TEXT` | `NULL` | — | — | Metode pembayaran uang keluar (mis. transfer/tunai). | `schema.ts:1275–1314` |
| `alasan_pending` | `TEXT` | `NULL` | — | — | Alasan penundaan verifikasi/penyelesaian biaya order. | `schema.ts:1275–1314` |
| `is_cost_verified` | `INTEGER` | `NOT NULL` | — | `1` | Flag apakah komponen biaya order sudah terverifikasi (`0`/`1`). | `schema.ts:1275–1314` |
| `cost_completeness_status` | `TEXT` | `NOT NULL` | — | `'COMPLETE'` | Status kelengkapan rincian biaya order. | `schema.ts:1275–1314` |
| `cost_verified_at` | `TEXT` | `NULL` | — | — | Timestamp verifikasi biaya order. | `schema.ts:1275–1314` |
| `cost_verified_by` | `TEXT` | `NULL` | — | — | Nama/identitas aktor yang memverifikasi biaya. | `schema.ts:1275–1314` |

- **Constraints & Indexes:**
  - FKs: `service_id -> services(id)`, `customer_id -> customers(id)`, `vehicle_id -> vehicles(id)`, `samsat_asal_id -> samsat_offices(id)`, `samsat_tujuan_id -> samsat_offices(id)`, `created_by_employee_id -> employees(id)`.
  - Indeks aktif: `idx_orders_stage`, `idx_orders_archived`, `idx_orders_customer`, `idx_orders_customer_id`, `idx_orders_vehicle_id`, `idx_orders_service_id`, `idx_orders_samsat_asal_id`, `idx_orders_samsat_tujuan_id`, `idx_orders_created_by`.
  - Proposal indeks belum aktif: `idx_orders_nopol_clean` (`001_add_nopol_clean_functional_index.sql`, status `PROPOSAL READY`).

---

### 8. `order_status_history`

- **Definisi Sumber:** `server/src/database/schema.ts:392–401`
- **Jumlah Kolom:** 8 | **FK:** 2 | **Status Penggunaan:** **Confirmed (Aktif)**
- **Peran & Kepemilikan:** Riwayat perpindahan tahap (`current_step`) pada setiap order beserta aktor pengubahnya.

| Kolom | Tipe | Nullable | Key | Default | Deskripsi & Penggunaan | Evidence |
|---|---|---|---|---|---|---|
| `id` | `INTEGER` | `NOT NULL` | `PK` | `AUTOINCREMENT` | ID baris riwayat transisi. | `schema.ts:393` |
| `order_no` | `TEXT` | `NOT NULL` | `FK` | — | Nomor order terkait (`orders.order_no`). | `schema.ts:394` |
| `step_sebelumnya` | `INTEGER` | `NOT NULL` | — | — | Nomor tahap sebelum transisi. | `schema.ts:395` |
| `step_baru` | `INTEGER` | `NOT NULL` | — | — | Nomor tahap sesudah transisi. | `schema.ts:396` |
| `stage_name` | `TEXT` | `NOT NULL` | — | — | Nama tahap tujuan. | `schema.ts:397` |
| `catatan` | `TEXT` | `NULL` | — | — | Catatan transisi atau alasan perubahan tahap. | `schema.ts:398` |
| `diubah_oleh_employee_id` | `TEXT` | `NULL` | `FK` | — | Referensi ke `employees(id)` aktor pengubah tahap. | `schema.ts:399` |
| `waktu_transisi` | `TEXT` | `NULL` | — | `(datetime('now'))` | Timestamp terjadinya transisi tahap. | `schema.ts:400` |

- **Constraints & Indexes:** `FK order_no -> orders(order_no) ON DELETE CASCADE`, `FK diubah_oleh_employee_id -> employees(id)`; indeks `idx_order_status_history_order`, `idx_order_status_history_employee`.

---

### 9. `order_timeline_processes`

- **Definisi Sumber:** `server/src/database/schema.ts:406–419`
- **Jumlah Kolom:** 12 | **FK:** 1 | **Status Penggunaan:** **Confirmed (Dipakai `publicController` & cleanup order)**
- **Peran & Kepemilikan:** Menyimpan daftar langkah/proses timeline progres order untuk pelacakan status dan estimasi waktu pengerjaan.

| Kolom | Tipe | Nullable | Key | Default | Deskripsi & Penggunaan | Evidence |
|---|---|---|---|---|---|---|
| `id` | `INTEGER` | `NOT NULL` | `PK` | `AUTOINCREMENT` | ID unik entri proses timeline. | `schema.ts:407` |
| `order_no` | `TEXT` | `NOT NULL` | `FK` | — | Nomor order terkait (`orders.order_no`). | `schema.ts:408` |
| `nama_proses` | `TEXT` | `NOT NULL` | — | — | Nama sub-proses pengerjaan order. | `schema.ts:409` |
| `urutan` | `INTEGER` | `NOT NULL` | — | — | Urutan tampilan langkah proses. | `schema.ts:410` |
| `status` | `TEXT` | `NULL` | `CHK` | `'MENUNGGU'` | Status proses (`'MENUNGGU'`, `'SEDANG_DIPROSES'`, `'SELESAI'`, `'TERKENDALA'`). | `schema.ts:411` |
| `estimasi_durasi_menit` | `INTEGER` | `NOT NULL` | — | `30` | Estimasi durasi penyelesaian proses dalam menit. | `schema.ts:412` |
| `waktu_mulai` | `TEXT` | `NULL` | — | — | Timestamp mulai proses. | `schema.ts:413` |
| `estimasi_selesai` | `TEXT` | `NULL` | — | — | Perkiraan waktu selesai proses. | `schema.ts:414` |
| `waktu_selesai` | `TEXT` | `NULL` | — | — | Timestamp aktual selesainya proses. | `schema.ts:415` |
| `catatan_kendala` | `TEXT` | `NULL` | — | — | Catatan kendala jika status `'TERKENDALA'`. | `schema.ts:416` |
| `updated_by_messenger_id` | `TEXT` | `NULL` | — | — | ID kurir yang memperbarui proses *(relasi logis ke `messengers`, tanpa DDL FK)*. | `schema.ts:417` |
| `created_at` | `TEXT` | `NULL` | — | `(datetime('now'))` | Timestamp pembuatan baris. | `schema.ts:418` |

- **Constraints & Indexes:** `FK order_no -> orders(order_no) ON DELETE CASCADE`, `CHECK(status IN ('MENUNGGU', 'SEDANG_DIPROSES', 'SELESAI', 'TERKENDALA'))`; indeks `idx_order_timeline_order`, `idx_order_timeline_status`.

---

### 10. `order_cost_revisions`

- **Definisi Sumber:** `server/src/database/migrations/2026-11-19-001-order-cost-revisions.ts:26–49`
- **Jumlah Kolom:** 21 | **FK:** 1 | **Status Penggunaan:** **Confirmed (Aktif via `dbOrderCostRevisionRepository.ts`)**
- **Peran & Kepemilikan:** Mencatat riwayat pengajuan, persetujuan, dan pemisahan harga Samsat vs biaya jasa untuk revisi biaya item pada Stage 4–6 (`MESSENGER`, `ADMIN`, `SUPERVISOR`).

| Kolom | Tipe | Nullable | Key | Default | Deskripsi & Penggunaan | Evidence |
|---|---|---|---|---|---|---|
| `id` | `TEXT` | `NOT NULL` | `PK` | — | Identifier unik pengajuan revisi biaya. | `2026-11-19-001:27` |
| `order_no` | `TEXT` | `NOT NULL` | `FK` | — | Nomor order terkait (`orders.order_no`). | `2026-11-19-001:28` |
| `item_key` | `TEXT` | `NOT NULL` | — | — | Kunci identifikasi item biaya pada order. | `2026-11-19-001:29` |
| `item_name` | `TEXT` | `NOT NULL` | — | — | Nama item biaya yang direvisi. | `2026-11-19-001:30` |
| `item_category` | `TEXT` | `NOT NULL` | — | — | Kategori item biaya. | `2026-11-19-001:31` |
| `source_layer` | `TEXT` | `NOT NULL` | `CHK` | — | Lapisan sumber pengajuan: `'MESSENGER'`, `'ADMIN'`, atau `'SUPERVISOR'`. | `2026-11-19-001:32` |
| `samsat_base_price` | `REAL` | `NULL` | — | — | Harga dasar/modal Samsat pada item terkait. | `2026-11-19-001:33` |
| `service_fee_price` | `REAL` | `NULL` | — | — | Komponen biaya jasa pada item terkait. | `2026-11-19-001:34` |
| `previous_price` | `REAL` | `NULL` | — | — | Nominal harga sebelum revisi. | `2026-11-19-001:35` |
| `proposed_price` | `REAL` | `NOT NULL` | — | — | Nominal harga yang diajukan. | `2026-11-19-001:36` |
| `approved_price` | `REAL` | `NULL` | — | — | Nominal harga final yang disetujui. | `2026-11-19-001:37` |
| `actor_role` | `TEXT` | `NOT NULL` | — | — | Peran aktor pengaju revisi. | `2026-11-19-001:38` |
| `actor_employee_id` | `TEXT` | `NULL` | — | — | ID karyawan pengaju *(relasi logis ke `employees`, tanpa DDL FK)*. | `2026-11-19-001:39` |
| `actor_name` | `TEXT` | `NOT NULL` | — | — | Nama aktor pengaju revisi. | `2026-11-19-001:40` |
| `approval_status` | `TEXT` | `NOT NULL` | `CHK` | `'MENUNGGU_PERSETUJUAN'` | Status persetujuan (`'MENUNGGU_PERSETUJUAN'` atau `'DISETUJUI'`). | `2026-11-19-001:41` |
| `stage` | `INTEGER` | `NULL` | — | — | Nomor tahap order saat revisi diajukan. | `2026-11-19-001:42` |
| `note` | `TEXT` | `NULL` | — | — | Catatan atau alasan pengajuan revisi. | `2026-11-19-001:43` |
| `created_at` | `TEXT` | `NOT NULL` | — | — | Timestamp pengajuan revisi dibuat. | `2026-11-19-001:44` |
| `approved_at` | `TEXT` | `NULL` | — | — | Timestamp persetujuan revisi. | `2026-11-19-001:45` |
| `approved_by` | `TEXT` | `NULL` | — | — | Nama aktor penyetuju revisi. | `2026-11-19-001:46` |
| `approved_by_employee_id` | `TEXT` | `NULL` | — | — | ID karyawan penyetuju revisi *(relasi logis ke `employees`)*. | `2026-11-19-001:47` |

- **Constraints & Indexes:** `FK order_no -> orders(order_no) ON DELETE CASCADE`, `CHECK(source_layer IN ('MESSENGER', 'ADMIN', 'SUPERVISOR'))`, `CHECK(approval_status IN ('MENUNGGU_PERSETUJUAN', 'DISETUJUI'))`; indeks `idx_order_cost_rev_order` (`order_no, created_at`), `idx_order_cost_rev_item` (`order_no, item_key`).

---

### 11. `order_corrections`

- **Definisi Sumber:** `server/src/database/schema.ts:951–965`
- **Jumlah Kolom:** 13 | **FK:** 1 | **Status Penggunaan:** **Confirmed (Aktif)**
- **Peran & Kepemilikan:** Pengajuan koreksi/penanganan duplikat atau pembetulan data order oleh operator beserta persetujuan supervisor.

| Kolom | Tipe | Nullable | Key | Default | Deskripsi & Penggunaan | Evidence |
|---|---|---|---|---|---|---|
| `id` | `TEXT` | `NOT NULL` | `PK` | — | Identifier unik pengajuan koreksi. | `schema.ts:952` |
| `order_no` | `TEXT` | `NOT NULL` | `FK` | — | Nomor order yang diajukan koreksi (`orders.order_no`). | `schema.ts:953` |
| `category` | `TEXT` | `NOT NULL` | — | — | Kategori koreksi order. | `schema.ts:954` |
| `linked_duplicate_order_no` | `TEXT` | `NULL` | — | — | Nomor order duplikat terkait *(relasi logis ke `orders.order_no`)*. | `schema.ts:955` |
| `reason` | `TEXT` | `NOT NULL` | — | — | Alasan pengajuan koreksi. | `schema.ts:956` |
| `status` | `TEXT` | `NOT NULL` | `CHK` | `'Diajukan'` | Status alur koreksi (`'Diajukan'`, `'Disetujui'`, `'Ditolak'`). | `schema.ts:957` |
| `requested_by` | `TEXT` | `NOT NULL` | — | — | Nama/identitas pemohon koreksi. | `schema.ts:958` |
| `requested_at` | `TEXT` | `NOT NULL` | — | `(datetime('now'))` | Timestamp pengajuan koreksi. | `schema.ts:959` |
| `reviewed_by` | `TEXT` | `NULL` | — | — | Nama/identitas peninjau koreksi. | `schema.ts:960` |
| `reviewed_at` | `TEXT` | `NULL` | — | — | Timestamp peninjauan koreksi. | `schema.ts:961` |
| `review_notes` | `TEXT` | `NULL` | — | — | Catatan keputusan review koreksi. | `schema.ts:962` |
| `created_at` | `TEXT` | `NOT NULL` | — | `(datetime('now'))` | Waktu pembuatan baris. | `schema.ts:963` |
| `updated_at` | `TEXT` | `NOT NULL` | — | `(datetime('now'))` | Waktu pembaruan terakhir baris. | `schema.ts:964` |

- **Constraints & Indexes:** `FK order_no -> orders(order_no) ON DELETE CASCADE`, `CHECK(status IN ('Diajukan', 'Disetujui', 'Ditolak'))`; indeks `idx_order_corrections_order`, `idx_order_corrections_status`.

---

## Domain 4 — Messenger & Disbursement

### 12. `messengers`

- **Definisi Sumber:** `server/src/database/schema.ts:764–771`
- **Jumlah Kolom:** 6 | **FK:** 1 | **Status Penggunaan:** **Confirmed (Aktif)**
- **Peran & Kepemilikan:** Profil entitas kurir lapangan yang terhubung 1:1 dengan `employees` dan dirujuk oleh `messenger_reimbursements`, `kas_messenger`, `messenger_tasks`, dan `internal_transfers`.

| Kolom | Tipe | Nullable | Key | Default | Deskripsi & Penggunaan | Evidence |
|---|---|---|---|---|---|---|
| `id` | `TEXT` | `NOT NULL` | `PK` | — | Identifier unik profil kurir. | `schema.ts:765` |
| `employee_id` | `TEXT` | `NULL` | `FK`, `UQ` | — | Relasi 1:1 ke `employees(id)`. | `schema.ts:766` |
| `plat_motor_operasional` | `TEXT` | `NOT NULL` | — | — | Nomor polisi motor operasional kurir. | `schema.ts:767` |
| `wilayah_tugas_utama` | `TEXT` | `NOT NULL` | — | — | Area penugasan utama kurir. | `schema.ts:768` |
| `status_tugas` | `TEXT` | `NULL` | `CHK` | `'STANDBY'` | Status ketersediaan kurir (`'STANDBY'`, `'ON_DUTY'`, `'LIBUR'`). | `schema.ts:769` |
| `created_at` | `TEXT` | `NULL` | — | `(datetime('now'))` | Timestamp pembuatan profil kurir. | `schema.ts:770` |

- **Constraints & Indexes:** `FK employee_id -> employees(id)`, `UNIQUE(employee_id)`, `CHECK(status_tugas IN ('STANDBY', 'ON_DUTY', 'LIBUR'))`; indeks `idx_messengers_employee`, `idx_messengers_status`.

---

### 13. `messenger_tasks`

- **Definisi Sumber:** `server/src/database/schema.ts:776–787`
- **Jumlah Kolom:** 10 | **FK:** 2 | **Status Penggunaan:** **Partially confirmed** *(Schema dan seed sintetis tersedia; penugasan dan status tugas operasional admin/messenger aktif saat ini utamanya disimpan pada payload `orders.data_json`)*
- **Peran & Kepemilikan:** Definisi tabel relasional penugasan kurir per order.

| Kolom | Tipe | Nullable | Key | Default | Deskripsi & Penggunaan | Evidence |
|---|---|---|---|---|---|---|
| `id` | `TEXT` | `NOT NULL` | `PK` | — | Identifier unik tugas kurir. | `schema.ts:777` |
| `order_no` | `TEXT` | `NOT NULL` | `FK` | — | Order terkait penugasan (`orders.order_no`). | `schema.ts:778` |
| `messenger_id` | `TEXT` | `NOT NULL` | `FK` | — | Kurir yang ditugaskan (`messengers.id`). | `schema.ts:779` |
| `tipe_tugas` | `TEXT` | `NOT NULL` | `CHK` | — | Tipe penugasan: `'JEMPUT_BERKAS'`, `'PROSES_SAMSAT'`, atau `'ANTAR_HASIL'`. | `schema.ts:780` |
| `status` | `TEXT` | `NULL` | `CHK` | `'DITUGASKAN'` | Status tugas (`'DITUGASKAN'`, `'MENUJU_LOKASI'`, `'SELESAI'`, `'BATAL'`). | `schema.ts:781` |
| `waktu_penugasan` | `TEXT` | `NULL` | — | `(datetime('now'))` | Timestamp tugas dibuat/ditugaskan. | `schema.ts:782` |
| `waktu_selesai` | `TEXT` | `NULL` | — | — | Timestamp tugas diselesaikan. | `schema.ts:783` |
| `foto_bukti_url` | `TEXT` | `NULL` | — | — | URL/path foto bukti pelaksanaan tugas. | `schema.ts:784` |
| `catatan` | `TEXT` | `NULL` | — | — | Catatan lapangan kurir. | `schema.ts:785` |
| `created_at` | `TEXT` | `NULL` | — | `(datetime('now'))` | Timestamp pembuatan baris. | `schema.ts:786` |

- **Constraints & Indexes:** `FK order_no -> orders(order_no) ON DELETE CASCADE`, `FK messenger_id -> messengers(id)`, `CHECK(tipe_tugas IN ('JEMPUT_BERKAS', 'PROSES_SAMSAT', 'ANTAR_HASIL'))`, `CHECK(status IN ('DITUGASKAN', 'MENUJU_LOKASI', 'SELESAI', 'BATAL'))`; indeks `idx_messenger_tasks_order`, `idx_messenger_tasks_messenger`, `idx_messenger_tasks_status`.

---

### 14. `messenger_reimbursements`

- **Definisi Sumber:** `server/src/database/schema.ts:793–823`, `1663–1674`
- **Jumlah Kolom:** 29 | **FK:** 2 | **Status Penggunaan:** **Confirmed (Aktif)**
- **Peran & Kepemilikan:** Menyimpan pengajuan klaim/reimburse uang jalan dan operasional kurir, approval parsial/penuh, serta keterkaitan ke `pengeluaran` dan `kas_messenger`.

| Kolom | Tipe | Nullable | Key | Default | Deskripsi & Penggunaan | Evidence |
|---|---|---|---|---|---|---|
| `id` | `TEXT` | `NOT NULL` | `PK` | — | Identifier unik klaim reimbursement. | `schema.ts:794` |
| `employee_id` | `TEXT` | `NOT NULL` | — | — | ID karyawan kurir *(relasi logis ke `employees.id`, tanpa DDL FK)*. | `schema.ts:795` |
| `messenger_name` | `TEXT` | `NOT NULL` | — | — | Nama kurir pengaju. | `schema.ts:796` |
| `order_no` | `TEXT` | `NULL` | — | — | Nomor order terkait klaim bila relevan *(relasi logis ke `orders`)*. | `schema.ts:797` |
| `category` | `TEXT` | `NOT NULL` | — | — | Kategori biaya reimbursement. | `schema.ts:798` |
| `amount` | `REAL` | `NOT NULL` | — | `0` | Nominal total yang diajukan. | `schema.ts:799` |
| `approved_amount` | `REAL` | `NULL` | — | `0` | Nominal yang disetujui untuk dibayar. | `schema.ts:800` |
| `rejected_amount` | `REAL` | `NULL` | — | `0` | Nominal yang ditolak dari pengajuan. | `schema.ts:801` |
| `date` | `TEXT` | `NOT NULL` | — | — | Tanggal transaksi pengeluaran lapangan. | `schema.ts:802` |
| `note` | `TEXT` | `NULL` | — | — | Catatan pengajuan dari kurir. | `schema.ts:803` |
| `receipt_url` | `TEXT` | `NULL` | — | — | URL/referensi bukti struk pengeluaran. | `schema.ts:804` |
| `receipt_name` | `TEXT` | `NULL` | — | — | Nama berkas asli bukti struk. | `schema.ts:805` |
| `status` | `TEXT` | `NOT NULL` | — | `'Diajukan'` | Status alur reimbursement (bawaan `'Diajukan'`). | `schema.ts:806` |
| `items_json` | `TEXT` | `NULL` | — | — | Rincian item klaim berformat JSON array (lihat Dokumen `09`). | `schema.ts:807` |
| `submitted_at` | `TEXT` | `NOT NULL` | — | `(datetime('now'))` | Waktu pengajuan dikirim. | `schema.ts:808` |
| `reviewed_at` | `TEXT` | `NULL` | — | — | Waktu review oleh finance/supervisor. | `schema.ts:809` |
| `reviewed_by` | `TEXT` | `NULL` | — | — | Nama aktor peninjau. | `schema.ts:810` |
| `review_notes` | `TEXT` | `NULL` | — | — | Catatan persetujuan/penolakan. | `schema.ts:811` |
| `paid_at` | `TEXT` | `NULL` | — | — | Waktu pencairan dana reimbursement. | `schema.ts:812` |
| `paid_by` | `TEXT` | `NULL` | — | — | Nama aktor pencair dana. | `schema.ts:813` |
| `payment_method` | `TEXT` | `NULL` | — | — | Nama metode pembayaran pencairan. | `schema.ts:814` |
| `transaction_ref` | `TEXT` | `NULL` | — | — | Nomor referensi transaksi pembayaran. | `schema.ts:815` |
| `pengeluaran_id` | `INTEGER` | `NULL` | — | — | Referensi logis ke `pengeluaran.id` *(juga diacu balik oleh `pengeluaran.reimbursement_id`)*. | `schema.ts:816` |
| `kas_messenger_id` | `INTEGER` | `NULL` | — | — | Referensi logis ke `kas_messenger.id`. | `schema.ts:817` |
| `channel` | `TEXT` | `NULL` | — | — | Kanal asal/pencairan reimbursement (mis. kas/disbursement). | `schema.ts:818` |
| `messenger_id` | `TEXT` | `NULL` | `FK` | — | Referensi FK ke `messengers(id)`. | `schema.ts:1663–1674` |
| `approved_by_employee_id` | `TEXT` | `NULL` | `FK` | — | Referensi FK ke `employees(id)` penyetuju. | `schema.ts:1663–1674` |
| `created_at` | `TEXT` | `NOT NULL` | — | `(datetime('now'))` | Waktu pencatatan baris. | `schema.ts` |
| `updated_at` | `TEXT` | `NOT NULL` | — | `(datetime('now'))` | Waktu pembaruan terakhir baris. | `schema.ts` |

- **Constraints & Indexes:** `FK messenger_id -> messengers(id)`, `FK approved_by_employee_id -> employees(id)`; indeks `idx_reimb_employee`, `idx_reimb_order`, `idx_reimb_status`, `idx_reimb_kas_msg`, `idx_reimb_messenger_id`, `idx_reimb_approved_by`.

---

## Domain 5 — Finance & Cash Ledgers

### 15. `payment_methods`

- **Definisi Sumber:** `server/src/database/schema.ts:627–636`, `1869–1907`
- **Jumlah Kolom:** 8 | **FK:** 0 | **Status Penggunaan:** **Confirmed (Aktif)**
- **Peran & Kepemilikan:** Master daftar rekening bank dan saluran kas tunai untuk penerimaan pembayaran invoice maupun pencatatan kas.

| Kolom | Tipe | Nullable | Key | Default | Deskripsi & Penggunaan | Evidence |
|---|---|---|---|---|---|---|
| `id` | `TEXT` | `NOT NULL` | `PK` | — | Identifier unik metode pembayaran. | `schema.ts:628` |
| `nama_metode` | `TEXT` | `NOT NULL` | — | — | Jenis metode (mis. `'Tunai'`, `'Transfer Bank'`). | `schema.ts:629` |
| `bank` | `TEXT` | `NOT NULL` | — | `''` | Nama bank (kosong untuk tunai). | `schema.ts:630` |
| `nama_rekening` | `TEXT` | `NULL` | — | `''` | Nama pemilik rekening bank. | `schema.ts:631` |
| `nomor_rekening` | `TEXT` | `NULL` | — | `''` | Nomor rekening bank. | `schema.ts:632` |
| `status` | `TEXT` | `NOT NULL` | — | `'Aktif'` | Status aktif metode pembayaran (`'Aktif'`, dll.). | `schema.ts:633` |
| `created_at` | `TEXT` | `NOT NULL` | — | `(datetime('now'))` | Timestamp pembuatan data. | `schema.ts:634` |
| `updated_at` | `TEXT` | `NOT NULL` | — | `(datetime('now'))` | Timestamp pembaruan terakhir. | `schema.ts:635` |

- **Constraints & Indexes:** Partial unique index `idx_payment_methods_account` (`WHERE nama_metode = 'Transfer Bank' AND nomor_rekening != ''`) dan `idx_payment_methods_tunai_active` (`WHERE nama_metode = 'Tunai' AND status = 'Aktif'`).

---

### 16. `finance_invoices`

- **Definisi Sumber:** `server/src/database/schema.ts:582–598`, `1224`, `1330–1383` + `dbFinanceRepository.ts:37–54`
- **Jumlah Kolom:** 34 | **FK:** 2 | **Status Penggunaan:** **Confirmed (Inti Aktif)**
- **Peran & Kepemilikan:** Tabel tagihan/invoice keuangan per order, menyimpan status pelunasan, proyeksi komponen biaya & pendapatan jasa, status *settlement*/*overpayment*/*refund*, *cashback*, verifikasi biaya, serta snapshot JSON pada `data_json`.

| Kolom | Tipe | Nullable | Key | Default | Deskripsi & Penggunaan | Evidence |
|---|---|---|---|---|---|---|
| `id` | `INTEGER` | `NOT NULL` | `PK` | `AUTOINCREMENT` | ID numerik internal invoice. | `schema.ts:583` |
| `invoice_no` | `TEXT` | `NOT NULL` | `UQ` | — | Nomor invoice unik (mis. dirujuk `documents.invoice_id` dan `invoice_payments.invoice_no`). | `schema.ts:584` |
| `order_no` | `TEXT` | `NOT NULL` | — | — | Nomor order terkait *(relasi logis N:1/1:1 ke `orders.order_no`; opsional unik via `2026-11-12-001`)*. | `schema.ts:585` |
| `customer` | `TEXT` | `NOT NULL` | — | — | Nama pelanggan terdenormalisasi. | `schema.ts:586` |
| `layanan` | `TEXT` | `NOT NULL` | — | — | Nama layanan terdenormalisasi. | `schema.ts:587` |
| `status` | `TEXT` | `NOT NULL` | — | `'UNPAID'` | Status pembayaran invoice (`'UNPAID'`, parsial, lunas, dll.). | `schema.ts:588` |
| `total_tagihan` | `REAL` | `NOT NULL` | — | `0` | Nominal tagihan final kepada pelanggan. | `schema.ts:589` |
| `dibayar` | `REAL` | `NOT NULL` | — | `0` | Total nominal pembayaran terverifikasi yang sudah diterima. | `schema.ts:590` |
| `sisa` | `REAL` | `NOT NULL` | — | `0` | Sisa tagihan yang belum dibayar. | `schema.ts:591` |
| `data_json` | `TEXT` | `NOT NULL` | — | — | Dokumen JSON rincian item tagihan dan metadata invoice (lihat Dokumen `09`). | `schema.ts:592` |
| `created_at` | `TEXT` | `NOT NULL` | — | `(datetime('now'))` | Waktu invoice diterbitkan. | `schema.ts:593` |
| `updated_at` | `TEXT` | `NOT NULL` | — | `(datetime('now'))` | Waktu pembaruan terakhir invoice. | `schema.ts:594` |
| `service_id` | `TEXT` | `NULL` | `FK` | — | Referensi ke `services(id)`. | `schema.ts` |
| `is_explicit_zero` | `INTEGER` | `NOT NULL` | `CHK` | `0` | Flag bahwa nominal nol memang ditetapkan eksplisit (`0`/`1`). | `schema.ts` |
| `biaya_antar_jemput` | `REAL` | `NOT NULL` | — | `0` | Komponen biaya antar-jemput pada invoice. | `schema.ts:1330–1383` |
| `biaya_jasa` | `REAL` | `NOT NULL` | — | `0` | Komponen biaya jasa pada invoice. | `schema.ts:1330–1383` |
| `nama_penerima_keluar` | `TEXT` | `NULL` | — | — | Nama penerima uang keluar/refund. | `schema.ts:1330–1383` |
| `biaya_samsat` | `REAL` | `NOT NULL` | — | `0` | Total komponen biaya resmi/Samsat pada invoice. | `schema.ts:1330–1383` |
| `pendapatan_jasa` | `REAL` | `NOT NULL` | — | `0` | Komponen pendapatan jasa untuk perhitungan laba. | `schema.ts:1330–1383` |
| `overpayment` | `REAL` | `NOT NULL` | — | `0` | Nominal kelebihan pembayaran pelanggan. | `schema.ts:1330–1383` |
| `settlement_condition` | `TEXT` | `NOT NULL` | — | `'BALANCED'` | Kondisi rekonsiliasi settlement (bawaan `'BALANCED'`). | `schema.ts:1330–1383` |
| `refund_status` | `TEXT` | `NOT NULL` | — | `'NONE'` | Status pengembalian kelebihan bayar (bawaan `'NONE'`). | `schema.ts:1330–1383` |
| `cashback_nominal` | `REAL` | `NOT NULL` | — | `0` | Nominal cashback mitra/pelanggan. | `schema.ts:1330–1383` |
| `cashback_status` | `TEXT` | `NOT NULL` | — | `'PENDING'` | Status cashback pada tagihan. | `schema.ts:1330–1383` |
| `cashback_doc_id` | `TEXT` | `NULL` | — | — | Referensi logis ID dokumen bukti cashback (`documents.id`). | `schema.ts:1330–1383` |
| `profit_final` | `REAL` | `NOT NULL` | — | `0` | Nilai laba final invoice. | `schema.ts:1330–1383` |
| `profit_status` | `TEXT` | `NOT NULL` | — | `'PENDING'` | Status finalisasi laba. | `schema.ts:1330–1383` |
| `alasan_pending` | `TEXT` | `NULL` | — | — | Alasan status biaya/laba tertunda. | `schema.ts:1330–1383` |
| `cost_verification_status` | `TEXT` | `NOT NULL` | — | `'VERIFIED'` | Status verifikasi biaya (`'VERIFIED'`, dll.). | `schema.ts:1330–1383` |
| `is_draft_estimate` | `INTEGER` | `NOT NULL` | — | `0` | Flag invoice masih berstatus estimasi sementara (`0`/`1`). | `schema.ts:1330–1383` |
| `customer_id` | `TEXT` | `NULL` | `FK` | — | Referensi FK ke `customers(id)`. | `schema.ts` |
| `cashback_completion_status` | `TEXT` | `NULL` | — | `'PENDING'` | Status penyelesaian pencairan cashback (`ensureCashbackCompletionColumns`). | `schema.ts`, `dbFinanceRepository.ts` |
| `cashback_completed_at` | `TEXT` | `NULL` | — | — | Timestamp penyelesaian cashback. | `schema.ts`, `dbFinanceRepository.ts` |
| `cashback_completed_by` | `TEXT` | `NULL` | — | — | Nama/identitas aktor penyelesai cashback. | `schema.ts`, `dbFinanceRepository.ts` |

- **Constraints & Indexes:**
  - `FK service_id -> services(id)`, `FK customer_id -> customers(id)`, `UNIQUE(invoice_no)`, `CHECK(is_explicit_zero IN (0, 1))`.
  - Indeks: `idx_invoices_order` (`order_no` — hanya diganti menjadi `idx_invoices_order_unique` jika migrasi `2026-11-12-001` dijalankan), `idx_invoices_status`, `idx_invoices_composite` (`invoice_no, order_no`), `idx_invoices_customer_id`, `idx_invoices_service_id`, `idx_invoices_settlement`, `idx_invoices_profit_status`, `idx_invoices_cashback_status`.

---

### 17. `invoice_payments`

- **Definisi Sumber:** `server/src/database/schema.ts:877–899`, `1228–1236` + `2026-11-11-001-kas-domain-separation.ts`
- **Jumlah Kolom:** 25 | **FK:** 7 | **Status Penggunaan:** **Confirmed (Aktif)**
- **Peran & Kepemilikan:** Buku catatan transaksi pembayaran invoice (cicilan/pelunasan) yang mendukung idempotensi, bukti transfer, tautan ke buku kas (`kas_kantor`), serta mekanisme pembatalan (`void`) dan jurnal balik (`reversal_kas_id`).

| Kolom | Tipe | Nullable | Key | Default | Deskripsi & Penggunaan | Evidence |
|---|---|---|---|---|---|---|
| `id` | `INTEGER` | `NOT NULL` | `PK` | `AUTOINCREMENT` | ID numerik baris pembayaran. | `schema.ts:878` |
| `payment_id` | `TEXT` | `NULL` | `UQ` | — | Identifier bisnis unik pembayaran (diindeks UNIQUE oleh `idx_inv_payments_payment_id`). | `schema.ts` |
| `invoice_no` | `TEXT` | `NOT NULL` | `FK` | — | Referensi ke `finance_invoices(invoice_no) ON DELETE CASCADE`. | `schema.ts` |
| `order_no` | `TEXT` | `NOT NULL` | `FK` | — | Referensi ke `orders(order_no) ON DELETE RESTRICT`. | `schema.ts` |
| `nominal` | `REAL` | `NOT NULL` | `CHK` | — | Nominal pembayaran (`nominal > 0`). | `schema.ts` |
| `metode_pembayaran` | `TEXT` | `NOT NULL` | — | — | Label metode pembayaran saat transaksi. | `schema.ts` |
| `nama_bank` | `TEXT` | `NULL` | — | — | Nama bank pengirim/penerima. | `schema.ts` |
| `nomor_rekening` | `TEXT` | `NULL` | — | — | Nomor rekening tujuan/terkait. | `schema.ts` |
| `tanggal_bayar` | `TEXT` | `NOT NULL` | — | — | Tanggal pembayaran dicatat. | `schema.ts` |
| `document_id` | `TEXT` | `NULL` | `FK` | — | Referensi ke `documents(id) ON DELETE SET NULL` untuk bukti bayar. | `schema.ts` |
| `kas_kantor_id` | `INTEGER` | `NULL` | `FK` | — | Referensi ke `kas_kantor(id) ON DELETE SET NULL` atas mutasi kas masuk. | `schema.ts` |
| `status_verifikasi` | `TEXT` | `NOT NULL` | — | `'TERVERIFIKASI'` | Status verifikasi pembayaran. | `schema.ts` |
| `idempotency_key` | `TEXT` | `NULL` | `UQ` | — | Kunci idempotensi mencegah duplikasi pembayaran. | `schema.ts` |
| `verified_by` | `TEXT` | `NULL` | — | — | Nama aktor verifikator pembayaran. | `schema.ts` |
| `verified_at` | `TEXT` | `NULL` | — | — | Timestamp verifikasi pembayaran. | `schema.ts` |
| `catatan` | `TEXT` | `NULL` | — | — | Catatan transaksi pembayaran. | `schema.ts` |
| `created_at` | `TEXT` | `NOT NULL` | — | `(datetime('now'))` | Waktu pencatatan baris. | `schema.ts` |
| `metode_pembayaran_id` | `TEXT` | `NULL` | `FK` | — | Referensi ke `payment_methods(id)`. | `schema.ts` |
| `verified_by_employee_id` | `TEXT` | `NULL` | `FK` | — | Referensi ke `employees(id)` verifikator. | `schema.ts` |
| `is_void` | `INTEGER` | `NOT NULL` | — | `0` | Flag status void pembayaran (`0` aktif, `1` dibatalkan). | `schema.ts` |
| `void_reason` | `TEXT` | `NULL` | — | — | Alasan pembatalan (void). | `schema.ts` |
| `voided_by` | `TEXT` | `NULL` | — | — | Aktor yang membatalkan pembayaran. | `schema.ts` |
| `voided_at` | `TEXT` | `NULL` | — | — | Timestamp pembatalan pembayaran. | `schema.ts` |
| `reversal_kas_id` | `INTEGER` | `NULL` | `FK` | — | Referensi ke `kas_kantor(id)` untuk jurnal pembalik void. | `schema.ts` |
| `payment_method_snapshot` | `TEXT` | `NULL` | — | — | Snapshot JSON detail `payment_methods` saat bayar (lihat Dokumen `09`). | `2026-11-11-001` |

- **Constraints & Indexes:** 7 FK (`invoice_no`, `order_no`, `document_id`, `kas_kantor_id`, `metode_pembayaran_id`, `verified_by_employee_id`, `reversal_kas_id`), `UNIQUE(idempotency_key)`, `CHECK(nominal > 0)`; indeks `idx_inv_payments_invoice`, `idx_inv_payments_order`, `idx_inv_payments_composite`, `idx_inv_payments_idempotency`, `idx_inv_payments_method`, `idx_inv_payments_verified_by`, `idx_inv_payments_void`, `idx_inv_payments_payment_id` (UNIQUE).

---

### 18. `kas_kantor`

- **Definisi Sumber:** `server/src/database/schema.ts:604–615`, `1225`, `1412–1422` + `2026-11-11-001-kas-domain-separation.ts`
- **Jumlah Kolom:** 15 | **FK:** 2 | **Status Penggunaan:** **Confirmed (Aktif)**
- **Peran & Kepemilikan:** Buku kas utama operasional kantor (debit/kredit dan saldo berjalan), terpisah secara domain dari `kas_messenger`.

| Kolom | Tipe | Nullable | Key | Default | Deskripsi & Penggunaan | Evidence |
|---|---|---|---|---|---|---|
| `id` | `INTEGER` | `NOT NULL` | `PK` | `AUTOINCREMENT` | ID numerik entri kas kantor. | `schema.ts:605` |
| `tanggal` | `TEXT` | `NOT NULL` | — | — | Tanggal pencatatan transaksi kas. | `schema.ts:606` |
| `keterangan` | `TEXT` | `NOT NULL` | — | — | Deskripsi transaksi kas kantor. | `schema.ts:607` |
| `status` | `TEXT` | `NOT NULL` | — | — | Arah/jenis status arus kas (mis. masuk/keluar). | `schema.ts:608` |
| `debit` | `REAL` | `NOT NULL` | — | `0` | Nominal pemasukan kas. | `schema.ts:609` |
| `kredit` | `REAL` | `NOT NULL` | — | `0` | Nominal pengeluaran kas. | `schema.ts:610` |
| `saldo` | `REAL` | `NOT NULL` | — | `0` | Saldo berjalan setelah transaksi. | `schema.ts:611` |
| `penanggung_jawab` | `TEXT` | `NULL` | — | — | Nama penanggung jawab transaksi. | `schema.ts:612` |
| `kategori` | `TEXT` | `NULL` | — | — | Kategori mutasi kas kantor. | `schema.ts:613` |
| `created_at` | `TEXT` | `NOT NULL` | — | `(datetime('now'))` | Timestamp pencatatan baris. | `schema.ts:614` |
| `order_no` | `TEXT` | `NULL` | — | — | Nomor order terkait *(relasi logis ke `orders.order_no`)*. | `schema.ts:1412–1422` |
| `invoice_no` | `TEXT` | `NULL` | — | — | Nomor invoice terkait *(relasi logis ke `finance_invoices.invoice_no`)*. | `schema.ts:1412–1422` |
| `penanggung_jawab_employee_id` | `TEXT` | `NULL` | `FK` | — | Referensi ke `employees(id)` penanggung jawab. | `schema.ts` |
| `payment_method_id` | `TEXT` | `NULL` | `FK` | — | Referensi ke `payment_methods(id)` rekening/metode transaksi. | `2026-11-11-001` |
| `payment_method_snapshot` | `TEXT` | `NULL` | — | — | Snapshot JSON metode pembayaran saat transaksi (lihat Dokumen `09`). | `2026-11-11-001` |

- **Constraints & Indexes:** `FK penanggung_jawab_employee_id -> employees(id)`, `FK payment_method_id -> payment_methods(id)`; indeks `idx_kas_kantor_order`, `idx_kas_kantor_penanggung_jawab`, `idx_kas_kantor_payment_method`.

---

### 19. `pengeluaran`

- **Definisi Sumber:** `server/src/database/schema.ts:617–625`, `1226–1227`, `1436–1446` + `2026-11-11-001-kas-domain-separation.ts`
- **Jumlah Kolom:** 12 | **FK:** 3 | **Status Penggunaan:** **Confirmed (Dipakai lookup/reimbursement & kas)**
- **Peran & Kepemilikan:** Mencatat rincian transaksi pengeluaran operasional, biaya order, maupun pencairan reimbursement.

| Kolom | Tipe | Nullable | Key | Default | Deskripsi & Penggunaan | Evidence |
|---|---|---|---|---|---|---|
| `id` | `INTEGER` | `NOT NULL` | `PK` | `AUTOINCREMENT` | ID numerik entri pengeluaran. | `schema.ts:618` |
| `tanggal` | `TEXT` | `NOT NULL` | — | — | Tanggal pengeluaran. | `schema.ts:619` |
| `keterangan` | `TEXT` | `NOT NULL` | — | — | Keterangan/deskripsi pengeluaran. | `schema.ts:620` |
| `nominal` | `REAL` | `NOT NULL` | — | `0` | Nominal pengeluaran. | `schema.ts:621` |
| `penanggung_jawab` | `TEXT` | `NULL` | — | — | Nama penanggung jawab pengeluaran. | `schema.ts:622` |
| `kategori` | `TEXT` | `NULL` | — | — | Kategori pengeluaran. | `schema.ts:623` |
| `created_at` | `TEXT` | `NOT NULL` | — | `(datetime('now'))` | Timestamp pencatatan baris. | `schema.ts:624` |
| `order_no` | `TEXT` | `NULL` | — | — | Nomor order terkait *(relasi logis ke `orders`)*. | `schema.ts:1436–1446` |
| `invoice_no` | `TEXT` | `NULL` | — | — | Nomor invoice terkait *(relasi logis ke `finance_invoices`)*. | `schema.ts:1436–1446` |
| `reimbursement_id` | `TEXT` | `NULL` | `FK` | — | Referensi ke `messenger_reimbursements(id)`. | `schema.ts` |
| `penanggung_jawab_employee_id` | `TEXT` | `NULL` | `FK` | — | Referensi ke `employees(id)`. | `schema.ts` |
| `payment_method_id` | `TEXT` | `NULL` | `FK` | — | Referensi ke `payment_methods(id)`. | `2026-11-11-001` |

- **Constraints & Indexes:** `FK reimbursement_id -> messenger_reimbursements(id)`, `FK penanggung_jawab_employee_id -> employees(id)`, `FK payment_method_id -> payment_methods(id)`; indeks `idx_pengeluaran_order`, `idx_pengeluaran_reimbursement`, `idx_pengeluaran_penanggung_jawab`, `idx_pengeluaran_payment_method`.

---

### 20. `kas_messenger`

- **Definisi Sumber:** `server/src/database/schema.ts:829–845`, `1638–1648` + `2026-11-11-001-kas-domain-separation.ts`
- **Jumlah Kolom:** 17 | **FK:** 2 | **Status Penggunaan:** **Confirmed (Aktif)**
- **Peran & Kepemilikan:** Buku kas khusus kurir (*Kas Messenger*) untuk top-up uang jalan, pengeluaran lapangan, pengembalian saldo, dan keterkaitan ke `messenger_reimbursements`.

| Kolom | Tipe | Nullable | Key | Default | Deskripsi & Penggunaan | Evidence |
|---|---|---|---|---|---|---|
| `id` | `INTEGER` | `NOT NULL` | `PK` | `AUTOINCREMENT` | ID numerik entri kas messenger. | `schema.ts:830` |
| `tanggal` | `TEXT` | `NOT NULL` | — | — | Tanggal mutasi kas messenger. | `schema.ts:831` |
| `jenis` | `TEXT` | `NOT NULL` | — | — | Jenis mutasi kas messenger. | `schema.ts:832` |
| `messenger` | `TEXT` | `NOT NULL` | — | — | Nama kurir terkait. | `schema.ts:833` |
| `keterangan` | `TEXT` | `NOT NULL` | — | — | Deskripsi transaksi kas messenger. | `schema.ts:834` |
| `debit` | `REAL` | `NOT NULL` | — | `0` | Nominal debit (penambahan saldo kurir). | `schema.ts:835` |
| `kredit` | `REAL` | `NOT NULL` | — | `0` | Nominal kredit (pemakaian/pengeluaran kurir). | `schema.ts:836` |
| `total` | `REAL` | `NOT NULL` | — | `0` | Nilai total atau posisi saldo entri. | `schema.ts:837` |
| `penanggung_jawab` | `TEXT` | `NULL` | — | — | Nama admin/finance penanggung jawab. | `schema.ts:838` |
| `order_no` | `TEXT` | `NULL` | — | — | Nomor order terkait *(relasi logis ke `orders`)*. | `schema.ts:839` |
| `reimbursement_id` | `TEXT` | `NULL` | — | — | Referensi logis ke `messenger_reimbursements(id)`. | `schema.ts:840` |
| `receipt_url` | `TEXT` | `NULL` | — | — | URL bukti transaksi kas messenger. | `schema.ts:841` |
| `kategori` | `TEXT` | `NULL` | — | — | Kategori mutasi kas messenger. | `schema.ts:842` |
| `messenger_id` | `TEXT` | `NULL` | `FK` | — | Referensi ke `messengers(id)`. | `schema.ts:1638–1648` |
| `created_at` | `TEXT` | `NOT NULL` | — | `(datetime('now'))` | Timestamp pencatatan baris. | `schema.ts:843` |
| `payment_method_id` | `TEXT` | `NULL` | `FK` | — | Referensi ke `payment_methods(id)`. | `2026-11-11-001` |
| `payment_method_snapshot` | `TEXT` | `NULL` | — | — | Snapshot JSON metode pembayaran saat transaksi (lihat Dokumen `09`). | `2026-11-11-001` |

- **Constraints & Indexes:** `FK messenger_id -> messengers(id)`, `FK payment_method_id -> payment_methods(id)`; indeks `idx_kas_messenger_messenger`, `idx_kas_messenger_tanggal`, `idx_kas_messenger_reimb`, `idx_kas_messenger_messenger_id`, `idx_kas_messenger_payment_method`.

---

### 21. `internal_transfers`

- **Definisi Sumber:** `server/src/database/schema.ts:928–945`
- **Jumlah Kolom:** 16 | **FK:** 3 | **Status Penggunaan:** **Partially confirmed** *(Definisi skema, seed sintetis, dan penanganan penghapusan tersedia; pemakaian mutasi aktif di runtime controller/service akan diverifikasi lebih lanjut di Phase E/G)*
- **Peran & Kepemilikan:** Tabel pencatatan transfer dana internal lintas buku kas (`kas_kantor` dan `kas_messenger`) dengan kunci idempotensi dan dukungan pembatalan (`REVERSED`).

| Kolom | Tipe | Nullable | Key | Default | Deskripsi & Penggunaan | Evidence |
|---|---|---|---|---|---|---|
| `id` | `TEXT` | `NOT NULL` | `PK` | — | Identifier unik transfer internal. | `schema.ts:929` |
| `transfer_date` | `TEXT` | `NOT NULL` | — | — | Tanggal eksekusi transfer. | `schema.ts:930` |
| `transfer_type` | `TEXT` | `NOT NULL` | — | — | Tipe perpindahan kas internal. | `schema.ts:931` |
| `from_account` | `TEXT` | `NOT NULL` | — | — | Nama akun sumber transfer. | `schema.ts:932` |
| `to_account` | `TEXT` | `NOT NULL` | — | — | Nama akun tujuan transfer. | `schema.ts:933` |
| `amount` | `INTEGER` | `NOT NULL` | `CHK` | — | Nominal transfer integer (`> 0` dan `<= 9007199254740991`). | `schema.ts:934` |
| `messenger_id` | `TEXT` | `NOT NULL` | `FK` | — | Referensi ke `messengers(id)`. | `schema.ts:935` |
| `messenger_name` | `TEXT` | `NOT NULL` | — | — | Nama kurir terdenormalisasi. | `schema.ts:936` |
| `kas_messenger_id` | `INTEGER` | `NOT NULL` | `FK` | — | Referensi ke `kas_messenger(id)`. | `schema.ts:937` |
| `kas_kantor_id` | `INTEGER` | `NOT NULL` | `FK` | — | Referensi ke `kas_kantor(id)`. | `schema.ts:938` |
| `status` | `TEXT` | `NOT NULL` | `CHK` | `'COMPLETED'` | Status transfer (`'COMPLETED'` atau `'REVERSED'`). | `schema.ts:939` |
| `idempotency_key` | `TEXT` | `NOT NULL` | `UQ` | — | Kunci idempotensi unik transfer. | `schema.ts:940` |
| `reversal_ref_id` | `TEXT` | `NULL` | — | — | Referensi ID transfer terkait saat status `'REVERSED'`. | `schema.ts:941` |
| `notes` | `TEXT` | `NULL` | — | — | Catatan transfer internal. | `schema.ts:942` |
| `created_by` | `TEXT` | `NOT NULL` | — | — | Aktor pencatat transfer. | `schema.ts:943` |
| `created_at` | `TEXT` | `NOT NULL` | — | `(datetime('now'))` | Timestamp pembuatan baris. | `schema.ts:944` |

- **Constraints & Indexes:** `FK messenger_id -> messengers(id)`, `FK kas_messenger_id -> kas_messenger(id)`, `FK kas_kantor_id -> kas_kantor(id)`, `UNIQUE(idempotency_key)`, `CHECK(amount > 0 AND amount <= 9007199254740991)`, `CHECK(status IN ('COMPLETED', 'REVERSED'))`; indeks `idx_transfers_type_date`, `idx_transfers_messenger`, `idx_transfers_idemp`.

---

### 22. `laba_rugi_snapshots`

- **Definisi Sumber:** `server/src/database/schema.ts:906–921`
- **Jumlah Kolom:** 14 | **FK:** 4 | **Status Penggunaan:** **Partially confirmed** *(Skema & cleanup order terdefinisi; perhitungan laporan Laba Rugi runtime saat ini dihitung dinamis di `labaRugiCanonical.ts`)*
- **Peran & Kepemilikan:** Rancangan tabel snapshot pembukuan laba-rugi terkunci per order (`1:1` dengan `orders`).

| Kolom | Tipe | Nullable | Key | Default | Deskripsi & Penggunaan | Evidence |
|---|---|---|---|---|---|---|
| `id` | `INTEGER` | `NOT NULL` | `PK` | `AUTOINCREMENT` | ID numerik snapshot laba-rugi. | `schema.ts:907` |
| `order_no` | `TEXT` | `NOT NULL` | `FK`, `UQ` | — | Order terkait (`orders.order_no`, unik 1:1). | `schema.ts:908` |
| `tanggal_pembukuan` | `TEXT` | `NOT NULL` | — | — | Tanggal pencatatan pembukuan. | `schema.ts:909` |
| `customer_id` | `TEXT` | `NOT NULL` | `FK` | — | Referensi ke `customers(id)`. | `schema.ts:910` |
| `service_id` | `TEXT` | `NOT NULL` | `FK` | — | Referensi ke `services(id)`. | `schema.ts:911` |
| `omzet_tagihan` | `REAL` | `NOT NULL` | — | — | Nilai omzet tagihan order. | `schema.ts:912` |
| `modal_samsat_riil` | `REAL` | `NOT NULL` | — | — | Realisasi modal resmi Samsat. | `schema.ts:913` |
| `biaya_taktis_lapangan` | `REAL` | `NULL` | — | `0` | Biaya taktis lapangan kurir. | `schema.ts:914` |
| `cashback_mitra` | `REAL` | `NULL` | — | `0` | Nilai cashback mitra pada order. | `schema.ts:915` |
| `laba_kotor` | `REAL` | `NOT NULL` | — | — | Nilai laba kotor. | `schema.ts:916` |
| `laba_bersih` | `REAL` | `NOT NULL` | — | — | Nilai laba bersih. | `schema.ts:917` |
| `is_locked` | `INTEGER` | `NULL` | — | `1` | Flag kunci pembukuan (`1` terkunci). | `schema.ts:918` |
| `locked_by_employee_id` | `TEXT` | `NULL` | `FK` | — | Referensi ke `employees(id)` pengunci pembukuan. | `schema.ts:919` |
| `created_at` | `TEXT` | `NULL` | — | `(datetime('now'))` | Timestamp pembuatan snapshot. | `schema.ts:920` |

- **Constraints & Indexes:** `FK order_no -> orders(order_no) ON DELETE CASCADE`, `FK customer_id -> customers(id)`, `FK service_id -> services(id)`, `FK locked_by_employee_id -> employees(id)`, `UNIQUE(order_no)`; indeks `idx_pnl_order`, `idx_pnl_customer`, `idx_pnl_service`, `idx_pnl_locked_by`.

---

## Domain 6 — Master Data, Pricing & Estimation

### 23. `services`

- **Definisi Sumber:** `server/src/database/schema.ts:238–251`
- **Jumlah Kolom:** 12 | **FK:** 0 | **Status Penggunaan:** **Confirmed (Aktif)**
- **Peran & Kepemilikan:** Katalog resmi 8 jenis layanan biro jasa beserta konfigurasi persyaratan dokumen (`requirements`).

| Kolom | Tipe | Nullable | Key | Default | Deskripsi & Penggunaan | Evidence |
|---|---|---|---|---|---|---|
| `id` | `TEXT` | `NOT NULL` | `PK` | — | Identifier unik layanan. | `schema.ts:239` |
| `kode_layanan` | `TEXT` | `NOT NULL` | `UQ` | — | Kode unik layanan. | `schema.ts:240` |
| `nama_layanan` | `TEXT` | `NOT NULL` | `UQ` | — | Nama resmi layanan yang tampil di aplikasi. | `schema.ts:241` |
| `kategori` | `TEXT` | `NOT NULL` | — | — | Kategori pengelompokan layanan. | `schema.ts:242` |
| `memerlukan_samsat_tujuan` | `INTEGER` | `NOT NULL` | — | `0` | Flag apakah layanan membutuhkan pemilihan Samsat tujuan (`0`/`1`, mis. Mutasi). | `schema.ts:243` |
| `deskripsi` | `TEXT` | `NULL` | — | — | Penjelasan layanan. | `schema.ts:244` |
| `status_aktif` | `INTEGER` | `NOT NULL` | — | `1` | Flag status aktif layanan (`0`/`1`). | `schema.ts:245` |
| `urutan` | `INTEGER` | `NOT NULL` | — | `1` | Urutan tampilan layanan pada UI. | `schema.ts:246` |
| `created_at` | `TEXT` | `NOT NULL` | — | `(datetime('now'))` | Timestamp pembuatan layanan. | `schema.ts:247` |
| `updated_at` | `TEXT` | `NOT NULL` | — | `(datetime('now'))` | Timestamp pembaruan terakhir. | `schema.ts:248` |
| `requirements` | `TEXT` | `NOT NULL` | — | `'[]'` | JSON array syarat dokumen/berkas per layanan (lihat Dokumen `09`). | `schema.ts:249` |
| `requirements_version` | `INTEGER` | `NOT NULL` | — | `1` | Nomor versi skema persyaratan layanan. | `schema.ts:250` |

- **Constraints & Indexes:** `UNIQUE(kode_layanan)`, `UNIQUE(nama_layanan)`; indeks `idx_services_kode` (`kode_layanan`), `idx_services_status_urutan` (`status_aktif, urutan`).

---

### 24. `wilayah_administratif`

- **Definisi Sumber:** `server/src/database/schema.ts:442–453`
- **Jumlah Kolom:** 10 | **FK:** 0 | **Status Penggunaan:** **Confirmed (Aktif)**
- **Peran & Kepemilikan:** Referensi wilayah kabupaten/kota di Indonesia (Kepmendagri 2025) yang memetakan kantor Samsat (`samsat_offices`).

| Kolom | Tipe | Nullable | Key | Default | Deskripsi & Penggunaan | Evidence |
|---|---|---|---|---|---|---|
| `kode_kabupaten_kota` | `TEXT` | `NOT NULL` | `PK` | — | Kode wilayah administratif tingkat II (PK). | `schema.ts:443` |
| `kode_provinsi` | `TEXT` | `NOT NULL` | — | — | Kode provinsi. | `schema.ts:444` |
| `nama_provinsi` | `TEXT` | `NOT NULL` | — | — | Nama provinsi. | `schema.ts:445` |
| `nama_kabupaten_kota` | `TEXT` | `NOT NULL` | — | — | Nama kabupaten atau kota. | `schema.ts:446` |
| `jenis_wilayah` | `TEXT` | `NOT NULL` | `CHK` | — | Klasifikasi: `'Kabupaten'` atau `'Kota'`. | `schema.ts:447` |
| `status_aktif` | `INTEGER` | `NOT NULL` | — | `1` | Flag aktif wilayah (`0`/`1`). | `schema.ts:448` |
| `sumber_referensi` | `TEXT` | `NOT NULL` | — | `'Kepmendagri No. 300.2.2-2138 Tahun 2025'` | Sumber regulasi referensi wilayah. | `schema.ts:449` |
| `tahun_referensi` | `INTEGER` | `NOT NULL` | — | `2025` | Tahun data referensi. | `schema.ts:450` |
| `created_at` | `TEXT` | `NOT NULL` | — | `(datetime('now'))` | Timestamp pembuatan baris. | `schema.ts:451` |
| `updated_at` | `TEXT` | `NOT NULL` | — | `(datetime('now'))` | Timestamp pembaruan terakhir baris. | `schema.ts:452` |

- **Constraints & Indexes:** `CHECK(jenis_wilayah IN ('Kabupaten', 'Kota'))`; indeks `idx_wilayah_provinsi`, `idx_wilayah_nama`.

---

### 25. `samsat_offices`

- **Definisi Sumber:** `server/src/database/schema.ts:458–470`, `1937–1951`
- **Jumlah Kolom:** 14 | **FK:** 1 | **Status Penggunaan:** **Confirmed (Aktif)**
- **Peran & Kepemilikan:** Master daftar kantor Samsat di seluruh wilayah untuk penentuan Samsat asal/tujuan order dan tarif operasional per kantor.

| Kolom | Tipe | Nullable | Key | Default | Deskripsi & Penggunaan | Evidence |
|---|---|---|---|---|---|---|
| `id` | `TEXT` | `NOT NULL` | `PK` | — | Identifier unik kantor Samsat. | `schema.ts:459` |
| `name` | `TEXT` | `NOT NULL` | — | — | Nama kantor Samsat (kolom utama). | `schema.ts:460` |
| `wilayah` | `TEXT` | `NOT NULL` | — | — | Nama wilayah kantor Samsat. | `schema.ts:461` |
| `alamat` | `TEXT` | `NULL` | — | — | Alamat kantor Samsat. | `schema.ts:462` |
| `maps_url` | `TEXT` | `NULL` | — | — | Tautan Google Maps kantor Samsat. | `schema.ts:463` |
| `kode_kabupaten_kota` | `TEXT` | `NULL` | `FK` | — | Referensi ke `wilayah_administratif(kode_kabupaten_kota)`. | `schema.ts:464` |
| `is_verified` | `INTEGER` | `NOT NULL` | — | `1` | Flag apakah data kantor sudah terverifikasi (`0`/`1`). | `schema.ts:465` |
| `status_aktif` | `INTEGER` | `NOT NULL` | — | `1` | Flag status aktif kantor (`0`/`1`). | `schema.ts:466` |
| `created_at` | `TEXT` | `NOT NULL` | — | `(datetime('now'))` | Timestamp pembuatan baris. | `schema.ts:467` |
| `updated_at` | `TEXT` | `NOT NULL` | — | `(datetime('now'))` | Timestamp pembaruan terakhir. | `schema.ts:468` |
| `id_biaya_layanan` | `TEXT` | `NULL` | — | — | Kolom tambahan migrasi (`ALTER`); keterkaitan ke `biaya_layanan` bersifat historis/relasi longgar (*belum terkonfirmasi dipakai aktif*). | `schema.ts:1937–1951` |
| `nama_kantor` | `TEXT` | `NULL` | — | — | Kolom tambahan migrasi nama kantor *(duplikat historis dari `name`)*. | `schema.ts:1937–1951` |
| `provinsi` | `TEXT` | `NULL` | — | — | Kolom tambahan migrasi nama provinsi. | `schema.ts:1937–1951` |
| `alamat_lengkap` | `TEXT` | `NULL` | — | — | Kolom tambahan migrasi alamat lengkap *(duplikat historis dari `alamat`)*. | `schema.ts:1937–1951` |

- **Constraints & Indexes:** `FK kode_kabupaten_kota -> wilayah_administratif(kode_kabupaten_kota)`; indeks `idx_samsat_wilayah` (`kode_kabupaten_kota`), `idx_samsat_biaya` (`id_biaya_layanan`).

---

### 26. `samsat_pricing`

- **Definisi Sumber:** `server/src/database/schema.ts:424–438`, `1998`, `2119`
- **Jumlah Kolom:** 13 | **FK:** 0 | **Status Penggunaan:** **Confirmed (Aktif)**
- **Peran & Kepemilikan:** Katalog item biaya dasar Samsat yang mendukung pemisahan tarif kendaraan R4 (`biaya_dasar`, `is_active`) dan R2 (`biaya_dasar_r2`, `is_active_r2`) serta metadata JSON di `data_json`.

| Kolom | Tipe | Nullable | Key | Default | Deskripsi & Penggunaan | Evidence |
|---|---|---|---|---|---|---|
| `id` | `TEXT` | `NOT NULL` | `PK` | — | Identifier unik item tarif Samsat. | `schema.ts:425` |
| `nama_item` | `TEXT` | `NOT NULL` | — | — | Nama komponen biaya Samsat. | `schema.ts:426` |
| `kategori` | `TEXT` | `NOT NULL` | — | — | Kategori biaya (mis. pajak, PNBP, pengurusan). | `schema.ts:427` |
| `tipe_kendaraan` | `TEXT` | `NOT NULL` | — | — | Cakupan tipe kendaraan item. | `schema.ts:428` |
| `biaya_dasar` | `INTEGER` | `NOT NULL` | `CHK` | `0` | Tarif dasar R4/umum dalam rupiah (`>= 0`). | `schema.ts:429` |
| `biaya_dasar_r2` | `INTEGER` | `NULL` | `CHK` | `NULL` | Tarif dasar khusus kendaraan roda 2 (`IS NULL OR >= 0`). | `schema.ts:2119` |
| `deskripsi` | `TEXT` | `NULL` | — | — | Penjelasan item tarif. | `schema.ts` |
| `is_active` | `INTEGER` | `NOT NULL` | `CHK` | `1` | Status aktif item untuk R4 (`0`/`1`). | `schema.ts` |
| `is_active_r2` | `INTEGER` | `NOT NULL` | `CHK` | `1` | Status aktif item untuk R2 (`0`/`1`). | `schema.ts:2119` |
| `is_configured` | `INTEGER` | `NOT NULL` | `CHK` | `0` | Flag apakah item sudah dikonfigurasi penuh (`0`/`1`). | `schema.ts` |
| `data_json` | `TEXT` | `NOT NULL` | — | — | Payload JSON atribut tambahan item pricing (lihat Dokumen `09`). | `schema.ts` |
| `created_at` | `TEXT` | `NOT NULL` | — | `(datetime('now'))` | Timestamp pembuatan baris. | `schema.ts` |
| `updated_at` | `TEXT` | `NOT NULL` | — | `(datetime('now'))` | Timestamp pembaruan terakhir. | `schema.ts` |

- **Constraints & Indexes:** 5 CHECK constraint (`biaya_dasar >= 0`, `biaya_dasar_r2 IS NULL OR biaya_dasar_r2 >= 0`, `is_active IN (0, 1)`, `is_active_r2 IN (0, 1)`, `is_configured IN (0, 1)`); indeks `idx_samsat_pricing_lookup` (`kategori, tipe_kendaraan`), `idx_samsat_pricing_active` (`is_active`).

---

### 27. `samsat_operational_tariffs`

- **Definisi Sumber:** `server/src/database/schema.ts:474–490`, `2138`
- **Jumlah Kolom:** 10 | **FK:** 4 | **Status Penggunaan:** **Confirmed (Aktif)**
- **Peran & Kepemilikan:** Matriks tarif operasional aktual per kombinasi `(samsat_id, pricing_item_id, tipe_kendaraan)` dengan pemisahan kendaraan `'Mobil'` dan `'Motor'`.

| Kolom | Tipe | Nullable | Key | Default | Deskripsi & Penggunaan | Evidence |
|---|---|---|---|---|---|---|
| `id` | `TEXT` | `NOT NULL` | `PK` | — | Identifier unik tarif operasional. | `schema.ts:475` |
| `samsat_id` | `TEXT` | `NOT NULL` | `FK`, `UQ` | — | Referensi ke `samsat_offices(id) ON DELETE RESTRICT`. | `schema.ts:476` |
| `pricing_item_id` | `TEXT` | `NOT NULL` | `FK`, `UQ` | — | Referensi ke `samsat_pricing(id) ON DELETE RESTRICT`. | `schema.ts:477` |
| `tipe_kendaraan` | `TEXT` | `NOT NULL` | `UQ`, `CHK` | `'Mobil'` | Tipe kendaraan tarif: `'Mobil'` atau `'Motor'`. | `schema.ts:2138` |
| `nominal` | `INTEGER` | `NOT NULL` | `CHK` | — | Nominal tarif operasional dalam rupiah (`>= 0`). | `schema.ts` |
| `is_active` | `INTEGER` | `NOT NULL` | `CHK` | `1` | Status aktif tarif (`0`/`1`). | `schema.ts` |
| `created_by_employee_id` | `TEXT` | `NULL` | `FK` | — | Referensi ke `employees(id) ON DELETE SET NULL` pembuat tarif. | `schema.ts` |
| `updated_by_employee_id` | `TEXT` | `NULL` | `FK` | — | Referensi ke `employees(id) ON DELETE SET NULL` pengubah terakhir. | `schema.ts` |
| `created_at` | `TEXT` | `NOT NULL` | — | `(datetime('now'))` | Timestamp pembuatan baris. | `schema.ts` |
| `updated_at` | `TEXT` | `NOT NULL` | — | `(datetime('now'))` | Timestamp pembaruan terakhir. | `schema.ts` |

- **Constraints & Indexes:** 4 FK (`samsat_id`, `pricing_item_id`, `created_by_employee_id`, `updated_by_employee_id`), `UNIQUE(samsat_id, pricing_item_id, tipe_kendaraan)`, `CHECK(tipe_kendaraan IN ('Mobil', 'Motor'))`, `CHECK(nominal >= 0)`, `CHECK(is_active IN (0, 1))`; indeks `idx_samsat_tariffs_office`, `idx_samsat_tariffs_item`, `idx_samsat_tariffs_active`, `idx_samsat_tariffs_lookup` (`samsat_id, pricing_item_id, tipe_kendaraan`).

---

### 28. `service_pricing_configs`

- **Definisi Sumber:** `server/src/database/schema.ts:850–860`
- **Jumlah Kolom:** 9 | **FK:** 0 | **Status Penggunaan:** **Confirmed (Aktif — menggantikan `biaya_layanan`)**
- **Peran & Kepemilikan:** Konfigurasi tarif jasa layanan dan antar-jemput aktif per kombinasi layanan dan kantor Samsat/wilayah.

| Kolom | Tipe | Nullable | Key | Default | Deskripsi & Penggunaan | Evidence |
|---|---|---|---|---|---|---|
| `id` | `TEXT` | `NOT NULL` | `PK` | — | Identifier unik konfigurasi harga layanan. | `schema.ts:851` |
| `service_id` | `TEXT` | `NOT NULL` | — | — | ID layanan *(relasi logis ke `services.id`, tanpa DDL FK)*. | `schema.ts:852` |
| `service_name` | `TEXT` | `NOT NULL` | — | — | Nama layanan terdenormalisasi. | `schema.ts:853` |
| `samsat_id` | `TEXT` | `NOT NULL` | — | — | ID kantor Samsat *(relasi logis ke `samsat_offices.id`, tanpa DDL FK)*. | `schema.ts:854` |
| `wilayah` | `TEXT` | `NOT NULL` | — | — | Nama wilayah cakupan. | `schema.ts:855` |
| `biaya_jasa` | `REAL` | `NOT NULL` | — | `0` | Tarif jasa standar untuk kombinasi ini. | `schema.ts:856` |
| `biaya_antar_jemput` | `REAL` | `NOT NULL` | — | `50000` | Tarif standar antar-jemput berkas. | `schema.ts:857` |
| `data_json` | `TEXT` | `NOT NULL` | — | — | Payload JSON aturan harga tambahan/rincian konfigurasi (lihat Dokumen `09`). | `schema.ts:858` |
| `updated_at` | `TEXT` | `NOT NULL` | — | `(datetime('now'))` | Timestamp pembaruan terakhir. | `schema.ts:859` |

- **Constraints & Indexes:** Indeks `idx_service_pricing_service` (`service_id`), `idx_service_pricing_samsat` (`samsat_id`).

---

### 29. `estimation_templates`

- **Definisi Sumber:** `server/src/database/schema.ts:569–577`
- **Jumlah Kolom:** 7 | **FK:** 0 | **Status Penggunaan:** **Confirmed (Aktif via `dbEstimationRepository`)**
- **Peran & Kepemilikan:** Menyimpan templat perhitungan estimasi biaya dan formulasi komponen tagihan per jenis layanan dan tipe kendaraan.

| Kolom | Tipe | Nullable | Key | Default | Deskripsi & Penggunaan | Evidence |
|---|---|---|---|---|---|---|
| `id` | `TEXT` | `NOT NULL` | `PK` | — | Identifier unik templat estimasi. | `schema.ts:570` |
| `name` | `TEXT` | `NOT NULL` | — | — | Nama templat estimasi. | `schema.ts:571` |
| `service_type` | `TEXT` | `NOT NULL` | — | — | Jenis layanan yang menggunakan templat *(relasi logis ke layanan)*. | `schema.ts:572` |
| `tipe_kendaraan` | `TEXT` | `NOT NULL` | — | — | Klasifikasi kendaraan target templat. | `schema.ts:573` |
| `koefisien_denda` | `REAL` | `NOT NULL` | — | `0.48` | Koefisien perhitungan denda pajak. | `schema.ts:574` |
| `data_json` | `TEXT` | `NOT NULL` | — | — | Dokumen JSON rincian item dan rumus estimasi (lihat Dokumen `09`). | `schema.ts:575` |
| `updated_at` | `TEXT` | `NOT NULL` | — | `(datetime('now'))` | Timestamp pembaruan terakhir templat. | `schema.ts:576` |

- **Constraints & Indexes:** Indeks `idx_estimation_service`, `idx_estimation_vehicle`.

---

### 30. `biaya_layanan` *(Legacy / Deprecated)*

- **Definisi Sumber:** `server/src/database/schema.ts:502–516`
- **Jumlah Kolom:** 12 | **FK:** 1 | **Status Penggunaan:** **Confirmed *(Deprecated/Legacy — hanya ditemukan pada seed & reset)***
- **Peran & Kepemilikan:** Tabel skema biaya jasa generasi awal per layanan; perannya digantikan oleh `service_pricing_configs`.

| Kolom | Tipe | Nullable | Key | Default | Deskripsi & Penggunaan | Evidence |
|---|---|---|---|---|---|---|
| `id` | `TEXT` | `NOT NULL` | `PK` | — | Identifier unik skema biaya layanan. | `schema.ts:503` |
| `service_id` | `TEXT` | `NOT NULL` | `FK` | — | Referensi ke `services(id)`. | `schema.ts:504` |
| `nama_skema` | `TEXT` | `NOT NULL` | — | — | Nama skema biaya layanan. | `schema.ts:505` |
| `biaya_jasa_reguler` | `REAL` | `NOT NULL` | — | `0` | Nominal jasa reguler. | `schema.ts:506` |
| `biaya_pengurusan_khusus` | `REAL` | `NOT NULL` | — | `0` | Nominal pengurusan khusus. | `schema.ts:507` |
| `biaya_antar_jemput` | `REAL` | `NOT NULL` | — | `50000` | Nominal antar-jemput pulang-pergi. | `schema.ts:508` |
| `biaya_antar_saja` | `REAL` | `NOT NULL` | — | `25000` | Nominal layanan antar saja. | `schema.ts:509` |
| `biaya_jemput_saja` | `REAL` | `NOT NULL` | — | `25000` | Nominal layanan jemput saja. | `schema.ts:510` |
| `opsen_pkb_daerah` | `REAL` | `NOT NULL` | — | `0` | Parameter opsen PKB daerah. | `schema.ts:511` |
| `biaya_lainnya_json` | `TEXT` | `NULL` | — | `'{}'` | JSON komponen biaya tambahan (lihat Dokumen `09`). | `schema.ts:512` |
| `created_at` | `TEXT` | `NOT NULL` | — | `(datetime('now'))` | Timestamp pembuatan baris. | `schema.ts:513` |
| `updated_at` | `TEXT` | `NOT NULL` | — | `(datetime('now'))` | Timestamp pembaruan terakhir. | `schema.ts:514` |

- **Constraints & Indexes:** `FK service_id -> services(id)`; indeks `idx_biaya_layanan_svc` (`service_id`).

---

### 31. `harga_dasar_samsat` *(Legacy / Deprecated)*

- **Definisi Sumber:** `server/src/database/schema.ts:527–536`
- **Jumlah Kolom:** 8 | **FK:** 0 | **Status Penggunaan:** **Confirmed *(Deprecated/Legacy — hanya seed & reset)***
- **Peran & Kepemilikan:** Tabel tarif dasar Samsat versi lama yang telah digantikan oleh `samsat_pricing`.

| Kolom | Tipe | Nullable | Key | Default | Deskripsi & Penggunaan | Evidence |
|---|---|---|---|---|---|---|
| `id` | `TEXT` | `NOT NULL` | `PK` | — | Identifier unik item tarif dasar lama. | `schema.ts:528` |
| `nama_item` | `TEXT` | `NOT NULL` | — | — | Nama komponen biaya dasar. | `schema.ts:529` |
| `kategori` | `TEXT` | `NOT NULL` | — | — | Kategori item biaya. | `schema.ts:530` |
| `tipe_kendaraan` | `TEXT` | `NOT NULL` | — | — | Tipe kendaraan terkait. | `schema.ts:531` |
| `biaya_dasar` | `REAL` | `NOT NULL` | — | `0` | Nominal biaya dasar. | `schema.ts:532` |
| `deskripsi` | `TEXT` | `NULL` | — | — | Keterangan item biaya. | `schema.ts:533` |
| `created_at` | `TEXT` | `NOT NULL` | — | `(datetime('now'))` | Timestamp pembuatan baris. | `schema.ts:534` |
| `updated_at` | `TEXT` | `NOT NULL` | — | `(datetime('now'))` | Timestamp pembaruan terakhir. | `schema.ts:535` |

- **Constraints & Indexes:** Indeks `idx_harga_dasar_kat` (`kategori`), `idx_harga_dasar_tipe` (`tipe_kendaraan`).

---

### 32. `aturan_estimasi` *(Legacy)*

- **Definisi Sumber:** `server/src/database/schema.ts:541–551`
- **Jumlah Kolom:** 8 | **FK:** 1 | **Status Penggunaan:** **Partially confirmed** *(Hanya ditemukan pada seed & reset; tidak digunakan oleh estimator runtime aktif)*
- **Peran & Kepemilikan:** Definisi formula denda dan aturan pemutihan per layanan versi awal.

| Kolom | Tipe | Nullable | Key | Default | Deskripsi & Penggunaan | Evidence |
|---|---|---|---|---|---|---|
| `id` | `TEXT` | `NOT NULL` | `PK` | — | Identifier unik aturan estimasi. | `schema.ts:542` |
| `nama_formula` | `TEXT` | `NOT NULL` | — | — | Nama formula estimasi. | `schema.ts:543` |
| `service_id` | `TEXT` | `NOT NULL` | `FK` | — | Referensi ke `services(id)`. | `schema.ts:544` |
| `koefisien_denda` | `REAL` | `NOT NULL` | — | `0.48` | Koefisien perhitungan denda. | `schema.ts:545` |
| `denda_swdkllj_formula` | `TEXT` | `NULL` | — | — | Ekspresi/deskripsi formula denda SWDKLLJ *(penggunaan runtime belum terkonfirmasi)*. | `schema.ts:546` |
| `aturan_pemutihan_json` | `TEXT` | `NULL` | — | `'{}'` | JSON aturan pemutihan pajak (lihat Dokumen `09`). | `schema.ts:547` |
| `created_at` | `TEXT` | `NOT NULL` | — | `(datetime('now'))` | Timestamp pembuatan baris. | `schema.ts:548` |
| `updated_at` | `TEXT` | `NOT NULL` | — | `(datetime('now'))` | Timestamp pembaruan terakhir. | `schema.ts:549` |

- **Constraints & Indexes:** `FK service_id -> services(id)`; indeks `idx_aturan_estimasi_svc` (`service_id`).

---

### 33. `master_proses_samsat` *(Legacy)*

- **Definisi Sumber:** `server/src/database/schema.ts:555–565`
- **Jumlah Kolom:** 8 | **FK:** 1 | **Status Penggunaan:** **Partially confirmed** *(Hanya ditemukan pada seed & reset; belum terkonfirmasi dikonsumsi repository aktif)*
- **Peran & Kepemilikan:** Definisi master tahapan proses Samsat beserta estimasi durasi per layanan.

| Kolom | Tipe | Nullable | Key | Default | Deskripsi & Penggunaan | Evidence |
|---|---|---|---|---|---|---|
| `id` | `TEXT` | `NOT NULL` | `PK` | — | Identifier unik langkah proses master. | `schema.ts:556` |
| `service_id` | `TEXT` | `NOT NULL` | `FK` | — | Referensi ke `services(id)`. | `schema.ts:557` |
| `nama_proses` | `TEXT` | `NOT NULL` | — | — | Nama tahapan proses Samsat. | `schema.ts:558` |
| `urutan` | `INTEGER` | `NOT NULL` | — | `1` | Urutan langkah proses. | `schema.ts:559` |
| `estimasi_durasi_menit` | `INTEGER` | `NOT NULL` | — | `30` | Estimasi durasi proses dalam menit. | `schema.ts:560` |
| `deskripsi_klien` | `TEXT` | `NULL` | — | — | Penjelasan proses untuk ditampilkan kepada pelanggan *(konsumsi aktif belum terkonfirmasi)*. | `schema.ts:561` |
| `created_at` | `TEXT` | `NOT NULL` | — | `(datetime('now'))` | Timestamp pembuatan baris. | `schema.ts:562` |
| `updated_at` | `TEXT` | `NOT NULL` | — | `(datetime('now'))` | Timestamp pembaruan terakhir. | `schema.ts:563` |

- **Constraints & Indexes:** `FK service_id -> services(id)`; indeks `idx_master_proses_svc` (`service_id, urutan`).

---

## Domain 7 — Documents & Ticket Streaming

### 34. `documents`

- **Definisi Sumber:** `server/src/database/schema.ts:674–693`, `1129–1148`
- **Jumlah Kolom:** 16 | **FK:** 2 | **Status Penggunaan:** **Confirmed (Aktif)**
- **Peran & Kepemilikan:** Registri utama metadata berkas yang disimpan di disk (`LocalDiskDocumentStorage`), mencakup bukti pembayaran, dokumen order, bukti cashback, dengan checksum SHA-256 dan flag soft-delete (`is_active`).

| Kolom | Tipe | Nullable | Key | Default | Deskripsi & Penggunaan | Evidence |
|---|---|---|---|---|---|---|
| `id` | `TEXT` | `NOT NULL` | `PK` | — | Identifier unik dokumen. | `schema.ts:675` |
| `order_no` | `TEXT` | `NULL` | `FK` | — | Referensi ke `orders(order_no) ON DELETE SET NULL`. | `schema.ts:676` |
| `invoice_id` | `TEXT` | `NULL` | `FK` | — | Referensi ke `finance_invoices(invoice_no) ON DELETE SET NULL`. | `schema.ts:677` |
| `document_type` | `TEXT` | `NOT NULL` | — | — | Klasifikasi jenis dokumen (mis. bukti bayar, dokumen order, cashback). | `schema.ts:678` |
| `original_name` | `TEXT` | `NOT NULL` | — | — | Nama file asli saat diunggah. | `schema.ts:679` |
| `storage_name` | `TEXT` | `NOT NULL` | `UQ` | — | Nama/kunci penyimpanan file unik di sistem berkas lokal. | `schema.ts:680` |
| `mime_type` | `TEXT` | `NOT NULL` | — | — | MIME type file (gambar/PDF/dll.). | `schema.ts:681` |
| `size_bytes` | `INTEGER` | `NOT NULL` | — | — | Ukuran file dalam byte. | `schema.ts:682` |
| `sha256` | `TEXT` | `NOT NULL` | — | — | Digest SHA-256 integritas file. | `schema.ts:683` |
| `uploaded_by` | `TEXT` | `NOT NULL` | — | — | Nama pengunggah dokumen. | `schema.ts:684` |
| `uploaded_by_id` | `TEXT` | `NULL` | — | — | ID aktor pengunggah. | `schema.ts:685` |
| `uploaded_by_role` | `TEXT` | `NULL` | — | — | Peran aktor pengunggah. | `schema.ts:686` |
| `metadata_json` | `TEXT` | `NULL` | — | — | Metadata tambahan dokumen berformat JSON (lihat Dokumen `09`). | `schema.ts:687` |
| `is_active` | `INTEGER` | `NOT NULL` | — | `1` | Flag aktif dokumen (`1` aktif, `0` nonaktif/soft-deleted). | `schema.ts:688` |
| `created_at` | `TEXT` | `NOT NULL` | — | `(datetime('now'))` | Waktu unggah dokumen. | `schema.ts:689` |
| `updated_at` | `TEXT` | `NOT NULL` | — | `(datetime('now'))` | Waktu pembaruan terakhir metadata dokumen. | `schema.ts:690` |

- **Constraints & Indexes:** `FK order_no -> orders(order_no) ON DELETE SET NULL`, `FK invoice_id -> finance_invoices(invoice_no) ON DELETE SET NULL`, `UNIQUE(storage_name)`; indeks `idx_documents_order`, `idx_documents_invoice`, `idx_documents_storage_name`, `idx_documents_active`.

---

### 35. `order_documents`

- **Definisi Sumber:** `server/src/database/schema.ts:699–713`
- **Jumlah Kolom:** 13 | **FK:** 1 | **Status Penggunaan:** **Partially confirmed** *(Schema, seed sintetis, dan cleanup pada `dbOrderRepository` terkonfirmasi; lampiran berkas order aktif utamanya melalui `documents` + `orders.data_json`)*
- **Peran & Kepemilikan:** Definisi relasional daftar dokumen masuk/keluar order beserta status verifikasi.

| Kolom | Tipe | Nullable | Key | Default | Deskripsi & Penggunaan | Evidence |
|---|---|---|---|---|---|---|
| `id` | `TEXT` | `NOT NULL` | `PK` | — | Identifier unik dokumen order. | `schema.ts:700` |
| `order_no` | `TEXT` | `NOT NULL` | `FK` | — | Order pemilik dokumen (`orders.order_no`). | `schema.ts:701` |
| `arah_dokumen` | `TEXT` | `NOT NULL` | `CHK` | — | Arah dokumen: `'MASUK'` atau `'KELUAR'`. | `schema.ts:702` |
| `kategori_dokumen` | `TEXT` | `NOT NULL` | — | — | Kategori dokumen order. | `schema.ts:703` |
| `nama_file_asli` | `TEXT` | `NOT NULL` | — | — | Nama berkas asli. | `schema.ts:704` |
| `storage_path` | `TEXT` | `NOT NULL` | — | — | Path lokasi berkas tersimpan. | `schema.ts:705` |
| `mime_type` | `TEXT` | `NOT NULL` | — | — | MIME type file. | `schema.ts:706` |
| `file_size` | `INTEGER` | `NOT NULL` | — | — | Ukuran berkas (byte). | `schema.ts:707` |
| `sha256_hash` | `TEXT` | `NOT NULL` | — | — | Hash SHA-256 berkas. | `schema.ts:708` |
| `status_verifikasi` | `TEXT` | `NULL` | `CHK` | `'PENDING'` | Status verifikasi (`'PENDING'`, `'VALID'`, `'DITOLAK'`). | `schema.ts:709` |
| `keterangan` | `TEXT` | `NULL` | — | — | Catatan verifikasi dokumen. | `schema.ts:710` |
| `uploaded_by_id` | `TEXT` | `NOT NULL` | — | — | ID aktor pengunggah. | `schema.ts:711` |
| `created_at` | `TEXT` | `NULL` | — | `(datetime('now'))` | Timestamp pencatatan baris. | `schema.ts:712` |

- **Constraints & Indexes:** `FK order_no -> orders(order_no) ON DELETE CASCADE`, `CHECK(arah_dokumen IN ('MASUK', 'KELUAR'))`, `CHECK(status_verifikasi IN ('PENDING', 'VALID', 'DITOLAK'))`; indeks `idx_order_documents_order`, `idx_order_documents_arah`.

---

### 36. `document_tickets`

- **Definisi Sumber:** `server/src/database/schema.ts:718–728`
- **Jumlah Kolom:** 9 | **FK:** 2 | **Status Penggunaan:** **Partially confirmed** *(Skema & cleanup order ada; tiket streaming preview/download aktif pada `documentTicketService.ts` saat ini disimpan di memori `Map`, bukan membaca tabel ini)*
- **Peran & Kepemilikan:** Rancangan tabel tiket pengambilan/akses dokumen terkait order.

| Kolom | Tipe | Nullable | Key | Default | Deskripsi & Penggunaan | Evidence |
|---|---|---|---|---|---|---|
| `ticket_code` | `TEXT` | `NOT NULL` | `PK` | — | Kode unik tiket dokumen. | `schema.ts:719` |
| `order_no` | `TEXT` | `NOT NULL` | `FK` | — | Referensi ke `orders(order_no) ON DELETE CASCADE`. | `schema.ts:720` |
| `ticket_type` | `TEXT` | `NOT NULL` | — | — | Jenis tiket dokumen *(penggunaan runtime di SQLite belum terkonfirmasi)*. | `schema.ts:721` |
| `purpose` | `TEXT` | `NOT NULL` | — | — | Tujuan penerbitan tiket *(penggunaan runtime belum terkonfirmasi)*. | `schema.ts:722` |
| `issued_by` | `TEXT` | `NULL` | `FK` | — | Referensi ke `employees(id)` penerbit tiket. | `schema.ts:723` |
| `recipient_name` | `TEXT` | `NOT NULL` | — | — | Nama penerima tiket. | `schema.ts:724` |
| `is_redeemed` | `INTEGER` | `NOT NULL` | — | `0` | Status penukaran tiket (`0`/`1`). | `schema.ts:725` |
| `expires_at` | `TEXT` | `NULL` | — | — | Batas waktu kedaluwarsa tiket. | `schema.ts:726` |
| `created_at` | `TEXT` | `NULL` | — | `(datetime('now'))` | Timestamp pembuatan baris. | `schema.ts:727` |

- **Constraints & Indexes:** `FK order_no -> orders(order_no) ON DELETE CASCADE`, `FK issued_by -> employees(id)`; indeks `idx_doc_tickets_order`, `idx_doc_tickets_redeemed`.

---

## Domain 8 — Audit Logs & Notifications

### 37. `audit_logs`

- **Definisi Sumber:** `server/src/database/schema.ts:646–656`
- **Jumlah Kolom:** 9 | **FK:** 0 | **Status Penggunaan:** **Confirmed (Aktif)**
- **Peran & Kepemilikan:** Menyimpan jejak aktivitas pengguna pada modul aplikasi. Secara default bersifat *append-only* melalui `dbAuditRepository.ts`, dengan mekanisme clear terkontrol yang dicatat ke `security_audit_logs`.

| Kolom | Tipe | Nullable | Key | Default | Deskripsi & Penggunaan | Evidence |
|---|---|---|---|---|---|---|
| `id` | `TEXT` | `NOT NULL` | `PK` | — | Identifier unik entri log audit. | `schema.ts:647` |
| `user_id` | `TEXT` | `NOT NULL` | — | — | ID aktor pelaksana aksi *(relasi logis ke `users.id`)*. | `schema.ts:648` |
| `user_name` | `TEXT` | `NOT NULL` | — | — | Nama pengguna snapshot saat aksi terjadi. | `schema.ts:649` |
| `user_role` | `TEXT` | `NOT NULL` | — | — | Peran pengguna snapshot saat aksi terjadi. | `schema.ts:650` |
| `action` | `TEXT` | `NOT NULL` | — | — | Nama atau kode aksi yang dilakukan. | `schema.ts:651` |
| `module` | `TEXT` | `NOT NULL` | — | — | Modul sumber peristiwa audit. | `schema.ts:652` |
| `details` | `TEXT` | `NOT NULL` | — | — | Ringkasan tekstual detail peristiwa. | `schema.ts:653` |
| `metadata_json` | `TEXT` | `NULL` | — | — | Payload JSON metadata peristiwa audit (lihat Dokumen `09`). | `schema.ts:654` |
| `created_at` | `TEXT` | `NOT NULL` | — | `(datetime('now'))` | Timestamp peristiwa audit. | `schema.ts:655` |

- **Constraints & Indexes:** Indeks `idx_audit_created` (`created_at`).

---

### 38. `security_audit_logs`

- **Definisi Sumber:** `server/src/database/schema.ts:660–670`
- **Jumlah Kolom:** 9 | **FK:** 0 | **Status Penggunaan:** **Confirmed (Aktif)**
- **Peran & Kepemilikan:** Log audit keamanan terpisah yang tidak ikut terhapus oleh aksi pembersihan `audit_logs`, dipakai antara lain oleh operasi sensitif `auditController`, penghapusan permanen, dan peristiwa keamanan.

| Kolom | Tipe | Nullable | Key | Default | Deskripsi & Penggunaan | Evidence |
|---|---|---|---|---|---|---|
| `id` | `TEXT` | `NOT NULL` | `PK` | — | Identifier unik log keamanan. | `schema.ts:661` |
| `user_id` | `TEXT` | `NOT NULL` | — | — | ID aktor pelaksana. | `schema.ts:662` |
| `user_name` | `TEXT` | `NOT NULL` | — | — | Nama aktor snapshot. | `schema.ts:663` |
| `user_role` | `TEXT` | `NOT NULL` | — | — | Peran aktor snapshot. | `schema.ts:664` |
| `action` | `TEXT` | `NOT NULL` | — | — | Jenis aksi keamanan. | `schema.ts:665` |
| `module` | `TEXT` | `NOT NULL` | — | — | Modul sumber peristiwa keamanan. | `schema.ts:666` |
| `details` | `TEXT` | `NOT NULL` | — | — | Deskripsi peristiwa keamanan. | `schema.ts:667` |
| `metadata_json` | `TEXT` | `NULL` | — | — | Payload JSON metadata peristiwa keamanan (lihat Dokumen `09`). | `schema.ts:668` |
| `created_at` | `TEXT` | `NOT NULL` | — | `(datetime('now'))` | Timestamp peristiwa keamanan. | `schema.ts:669` |

- **Constraints & Indexes:** Indeks `idx_security_audit_created` (`created_at`).

---

### 39. `notification_settings`

- **Definisi Sumber:** `server/src/database/schema.ts:733–742`
- **Jumlah Kolom:** 8 | **FK:** 0 | **Status Penggunaan:** **Confirmed (Aktif)**
- **Peran & Kepemilikan:** Pengaturan konfigurasi global pemicu notifikasi email SMTP dan daftar email penerima.

| Kolom | Tipe | Nullable | Key | Default | Deskripsi & Penggunaan | Evidence |
|---|---|---|---|---|---|---|
| `id` | `TEXT` | `NOT NULL` | `PK` | `'global'` | Kunci konfigurasi tunggal (bawaan `'global'`). | `schema.ts:734` |
| `recipient_emails` | `TEXT` | `NOT NULL` | — | `'[]'` | JSON array alamat email penerima notifikasi (lihat Dokumen `09`). | `schema.ts:735` |
| `notify_tagihan_reminder` | `INTEGER` | `NOT NULL` | — | `1` | Toggle notifikasi pengingat tagihan (`0`/`1`). | `schema.ts:736` |
| `notify_tagihan_perubahan` | `INTEGER` | `NOT NULL` | — | `1` | Toggle notifikasi perubahan tagihan (`0`/`1`). | `schema.ts:737` |
| `notify_order_update` | `INTEGER` | `NOT NULL` | — | `1` | Toggle notifikasi pembaruan order (`0`/`1`). | `schema.ts:738` |
| `notify_proses_gagal` | `INTEGER` | `NOT NULL` | — | `1` | Toggle notifikasi proses gagal/terkendala (`0`/`1`). | `schema.ts:739` |
| `updated_at` | `TEXT` | `NOT NULL` | — | `(datetime('now'))` | Timestamp pembaruan pengaturan. | `schema.ts:740` |
| `updated_by` | `TEXT` | `NULL` | — | — | Identitas pengubah pengaturan terakhir. | `schema.ts:741` |

- **Constraints & Indexes:** Primary key pada `id`; tidak ada indeks sekunder tambahan.

---

### 40. `notification_logs`

- **Definisi Sumber:** `server/src/database/schema.ts:744–753`
- **Jumlah Kolom:** 8 | **FK:** 0 | **Status Penggunaan:** **Confirmed (Aktif)**
- **Peran & Kepemilikan:** Riwayat pengiriman email SMTP beserta status berhasil/gagal dan pesan error diagnostik.

| Kolom | Tipe | Nullable | Key | Default | Deskripsi & Penggunaan | Evidence |
|---|---|---|---|---|---|---|
| `id` | `TEXT` | `NOT NULL` | `PK` | — | Identifier unik log pengiriman email. | `schema.ts:745` |
| `type` | `TEXT` | `NOT NULL` | — | — | Tipe notifikasi email. | `schema.ts:746` |
| `recipient` | `TEXT` | `NOT NULL` | — | — | Alamat email penerima. | `schema.ts:747` |
| `title` | `TEXT` | `NOT NULL` | — | — | Judul/subjek notifikasi. | `schema.ts:748` |
| `reference_no` | `TEXT` | `NULL` | — | — | Nomor referensi order/invoice terkait *(relasi logis)*. | `schema.ts:749` |
| `status` | `TEXT` | `NOT NULL` | — | — | Status pengiriman email (berhasil/gagal). | `schema.ts:750` |
| `error_message` | `TEXT` | `NULL` | — | — | Pesan kesalahan jika pengiriman gagal. | `schema.ts:751` |
| `created_at` | `TEXT` | `NOT NULL` | — | `(datetime('now'))` | Timestamp upaya pengiriman email. | `schema.ts:752` |

- **Constraints & Indexes:** Indeks `idx_notif_logs_created` (`created_at`).

---

## Domain 9 — System, Idempotency & Migrations

### 41. `idempotency_keys`

- **Definisi Sumber:** `server/src/database/schema.ts:865–873`, `1690` + `2026-11-11-001`
- **Jumlah Kolom:** 7 | **FK:** 0 | **Status Penggunaan:** **Confirmed (Aktif)**
- **Peran & Kepemilikan:** Menyimpan respons ter-cache berbasis kunci idempotensi dan hash payload agar pengulangan request API mutasi tidak menggandakan data finansial/operasional.

| Kolom | Tipe | Nullable | Key | Default | Deskripsi & Penggunaan | Evidence |
|---|---|---|---|---|---|---|
| `key` | `TEXT` | `NOT NULL` | `PK` | — | Kunci idempotensi dari header/request klien. | `schema.ts:866` |
| `scope` | `TEXT` | `NOT NULL` | — | — | Ruang lingkup endpoint/operasi idempoten. | `schema.ts:867` |
| `user_id` | `TEXT` | `NULL` | — | — | ID pengguna pemanggil (nullable). | `schema.ts:868` |
| `request_hash` | `TEXT` | `NOT NULL` | — | — | Hash isi permintaan untuk mendeteksi konflik payload pada key yang sama. | `schema.ts:869` |
| `resource_id` | `TEXT` | `NULL` | — | — | Identifier resource hasil operasi (ditambahkan di `migrateIdempotencyKeysTable`). | `schema.ts:1690` |
| `response_json` | `TEXT` | `NOT NULL` | — | — | Respons HTTP/JSON tersimpan untuk replay idempoten (lihat Dokumen `09`). | `schema.ts:870` |
| `created_at` | `TEXT` | `NOT NULL` | — | `(datetime('now'))` | Timestamp pembuatan entri idempotensi. | `schema.ts:871` |

- **Constraints & Indexes:** Indeks `idx_idempotency_scope` (`scope, key`), `idx_idempotency_scope_resource` (`scope, resource_id`, dari `2026-11-11-001`).

---

### 42. `file_deletion_jobs`

- **Definisi Sumber:** `server/src/database/schema.ts:970–980`, `1763`
- **Jumlah Kolom:** 9 | **FK:** 0 | **Status Penggunaan:** **Confirmed (Aktif di `permanentErasureService.ts`)**
- **Peran & Kepemilikan:** Antrean penghapusan fisik berkas dokumen di disk (`storage`) secara andal dan mendukung mekanisme retry saat penghapusan permanen order/dokumen gagal karena lock OS.

| Kolom | Tipe | Nullable | Key | Default | Deskripsi & Penggunaan | Evidence |
|---|---|---|---|---|---|---|
| `id` | `TEXT` | `NOT NULL` | `PK` | — | Identifier unik job penghapusan berkas. | `schema.ts:971` |
| `file_path` | `TEXT` | `NOT NULL` | — | — | Path file yang harus dihapus dari disk. | `schema.ts:972` |
| `category` | `TEXT` | `NOT NULL` | — | — | Kategori pekerjaan/jenis berkas yang dihapus. | `schema.ts:973` |
| `status` | `TEXT` | `NOT NULL` | `CHK` | `'PENDING'` | Status job (`'PENDING'`, `'PROCESSING'`, `'COMPLETED'`, `'FAILED'`). | `schema.ts:974` |
| `retry_count` | `INTEGER` | `NOT NULL` | — | `0` | Jumlah percobaan ulang yang telah dilakukan. | `schema.ts:975` |
| `max_retries` | `INTEGER` | `NOT NULL` | — | `3` | Batas maksimal percobaan ulang. | `schema.ts:976` |
| `last_error` | `TEXT` | `NULL` | — | — | Pesan error percobaan penghapusan terakhir. | `schema.ts:977` |
| `created_at` | `TEXT` | `NOT NULL` | — | `(datetime('now'))` | Timestamp antrean dibuat. | `schema.ts:978` |
| `updated_at` | `TEXT` | `NOT NULL` | — | `(datetime('now'))` | Timestamp pembaruan terakhir status job. | `schema.ts:979` |

- **Constraints & Indexes:** `CHECK(status IN ('PENDING', 'PROCESSING', 'COMPLETED', 'FAILED'))`; indeks `idx_file_del_status` (`status`).

---

### 43. `schema_migrations`

- **Definisi Sumber:** `server/src/database/migrations/migrationFramework.ts:230–254`, serta `2026-11-14-001`, `2026-11-15-001`, `2026-11-19-001`
- **Jumlah Kolom:** 13 | **FK:** 0 | **Status Penggunaan:** **Confirmed** *(Dibuat secara aditif saat migrasi bertanggal/framework dijalankan)*
- **Peran & Kepemilikan:** Menyimpan riwayat versi migrasi skema yang telah dijalankan, checksum SHA-256 integritas skrip, status rollback, dan metadata kontrak.

| Kolom | Tipe | Nullable | Key | Default | Deskripsi & Penggunaan | Evidence |
|---|---|---|---|---|---|---|
| `id` | `TEXT` | `NOT NULL` | `PK` | — | Identifier unik migrasi (mis. `'2026-11-19-001-order-cost-revisions'`). | `migrationFramework.ts:231` |
| `applied_at` | `TEXT` | `NOT NULL` | — | `(datetime('now'))` | Timestamp migrasi dijalankan. | `migrationFramework.ts:232` |
| `description` | `TEXT` | `NULL` | — | — | Deskripsi ringkas perubahan migrasi. | `migrationFramework.ts:233` |
| `version_order` | `INTEGER` | `NULL` | — | — | Nomor urut versi migrasi *(ditambahkan aditif oleh framework)*. | `migrationFramework.ts` |
| `name` | `TEXT` | `NULL` | — | — | Nama manusiawi migrasi *(kolom framework)*. | `migrationFramework.ts` |
| `checksum` | `TEXT` | `NULL` | — | — | Checksum SHA-256 skrip migrasi *(kolom framework)*. | `migrationFramework.ts` |
| `status` | `TEXT` | `NOT NULL` | — | `'APPLIED'` | Status eksekusi (`'APPLIED'`, `'FAILED'`, `'ROLLED_BACK'`). | `migrationFramework.ts` |
| `requires_fk_disabled` | `INTEGER` | `NOT NULL` | — | `0` | Flag apakah migrasi membutuhkan `PRAGMA foreign_keys = OFF`. | `migrationFramework.ts` |
| `is_reversible` | `INTEGER` | `NOT NULL` | — | `0` | Flag apakah migrasi mendukung rollback. | `migrationFramework.ts` |
| `execution_ms` | `INTEGER` | `NULL` | — | — | Lama waktu eksekusi migrasi dalam milidetik. | `migrationFramework.ts` |
| `error_message` | `TEXT` | `NULL` | — | — | Pesan error bila eksekusi migrasi berstatus `'FAILED'`. | `migrationFramework.ts` |
| `rolled_back_at` | `TEXT` | `NULL` | — | — | Timestamp apabila migrasi di-rollback. | `migrationFramework.ts` |
| `contract_json` | `TEXT` | `NULL` | — | — | Snapshot JSON kontrak dependensi migrasi (lihat Dokumen `09`). | `migrationFramework.ts` |

- **Constraints & Indexes:** Primary key pada `id`; indeks `idx_schema_migrations_status_order` (`status, version_order, applied_at`, `migrationFramework.ts:263`).

---

## 10. Catatan Khusus: Tabel Terhapus & Referensi Non-Schema

Selain **43 tabel** aktif/terdefinisi di atas, inspeksi statis menemukan 3 nama tabel lain dalam kode sumber yang penting dicatat untuk menghindari kebingungan saat pemeliharaan skema:

1. **`employee_accounts` (Dihapus / Dropped):**
   - Dihapus secara eksplisit lewat `DROP TABLE IF EXISTS employee_accounts;` (`schema.ts:296`, `1597`) setelah datanya dikonsolidasikan ke `users`.
   - Masih diperiksa keberadaannya secara defensif oleh `permanentErasureService.ts`.
2. **`payroll_history` (Referensi Tanpa DDL `CREATE TABLE`):**
   - Direferensikan oleh query penghapusan/pembersihan pada `server/src/repositories/dbEmployeeRepository.ts:260`, namun tidak ditemukan definisi `CREATE TABLE payroll_history` pada `schema.ts` maupun `migrations/`.
3. **`order_messenger_tasks` (Referensi Tanpa DDL `CREATE TABLE`):**
   - Direferensikan pada operasi cleanup di `server/src/repositories/dbOrderRepository.ts:936`, namun tidak ditemukan definisi `CREATE TABLE order_messenger_tasks` pada `schema.ts` maupun `migrations/`.

# Chapter 9: JSON & Semi-Structured Columns {#ch-09}

<div class="source-trace">Primary Source: docs/technical-documentation/09-JSON-AND-SEMISTRUCTURED-DATA.md</div>


## 1. Ringkasan Kolom JSON / Serialized di Database SQLite

Terdapat **19 kolom** pada **19 tabel** yang menyimpan data JSON atau nilai ter-serialisasi bertipe `TEXT`:

| No. | Tabel | Kolom | Tipe & Pola | Konsumen & Produsen Utama | Status |
|---|---|---|---|---|---|
| 1 | `orders` | `data_json` | JSON Object (`OperationalOrder`) | `dbOrderRepository.ts`, `orderService.ts`, `publicController.ts`, `financeService.ts` | **Confirmed** |
| 2 | `finance_invoices` | `data_json` | JSON Object (`InvoiceBillingRecord` / metadata tagihan) | `dbFinanceRepository.ts`, `financeService.ts`, `orderService.ts` | **Confirmed** |
| 3 | `services` | `requirements` | JSON Array (`string[]` syarat dokumen) | `dbServiceRepository.ts`, `schema.ts:seedCanonicalServices` | **Confirmed** |
| 4 | `samsat_pricing` | `data_json` | JSON Object (`SamsatCostItem` + atribut dinamis) | `dbPricingRepository.ts` (`mapRowToSamsatItem`) | **Confirmed** |
| 5 | `service_pricing_configs` | `data_json` | JSON Object (aturan estimasi, tarif khusus, `components`) | `dbPricingRepository.ts`, `publicPricingEstimator.ts`, `samsatComponentSync.ts` | **Confirmed** |
| 6 | `estimation_templates` | `data_json` | JSON Object (`EstimationTemplateConfig`) | `dbEstimationRepository.ts`, `seed.ts`, `schema.ts:2210` | **Confirmed** |
| 7 | `role_permissions` | `permissions_json` | JSON Object (`version`, `modules`, `stages`) | `dbPermissionRepository.ts`, `middleware/auth.ts`, `2026-11-14-001` | **Confirmed** |
| 8 | `documents` | `metadata_json` | JSON Object / `null` (slot dokumen, fase, info upload) | `dbDocumentRepository.ts`, `documentController.ts` | **Confirmed** |
| 9 | `audit_logs` | `metadata_json` | JSON Object / `null` (payload konteks audit) | `dbAuditRepository.ts`, `auditService.ts`, `financeService.ts` | **Confirmed** |
| 10 | `security_audit_logs` | `metadata_json` | JSON Object / `null` (detail event keamanan/hapus log) | `dbAuditRepository.ts` | **Confirmed** |
| 11 | `notification_settings` | `recipient_emails` | JSON Array (`string[]` email penerima) | `dbNotificationSettingsRepository.ts`, `notificationConfigService.ts` | **Confirmed** |
| 12 | `messenger_reimbursements` | `items_json` | JSON Array / `null` (rincian butir klaim kurir) | `dbMessengerRepository.ts` | **Confirmed** |
| 13 | `idempotency_keys` | `response_json` | JSON Object (respons HTTP tersimpan untuk replay idempoten) | `dbFinanceRepository.ts`, `orderService.ts`, `invoicePaymentVerificationService.ts`, `permanentDeleteService.ts` | **Confirmed** |
| 14 | `kas_kantor` | `payment_method_snapshot` | JSON Object / `null` (snapshot saluran bayar saat transaksi) | `2026-11-11-001`, `financeService.ts`, `orderService.ts` | **Confirmed** |
| 15 | `kas_messenger` | `payment_method_snapshot` | JSON Object / `null` | `2026-11-11-001`, `financeService.ts`, `messengerService.ts` | **Confirmed** |
| 16 | `invoice_payments` | `payment_method_snapshot` | JSON Object / `null` | `2026-11-11-001`, `invoicePaymentVerificationService.ts`, `dbFinanceRepository.ts` | **Confirmed** |
| 17 | `biaya_layanan` *(Legacy)* | `biaya_lainnya_json` | JSON Object (`DEFAULT '{}'`) | `seed.ts:579` *(legacy non-aktif)* | **Confirmed** |
| 18 | `aturan_estimasi` *(Legacy)* | `aturan_pemutihan_json` | JSON Object (`DEFAULT '{}'`) | `seed.ts:549` *(legacy non-aktif)* | **Confirmed** |
| 19 | `schema_migrations` | `contract_json` | JSON Object / `null` (ringkasan kontrak migrasi Phase 3B) | `migrationFramework.ts:365–378` | **Confirmed** |

---

## 2. Rincian Struktur & Contoh Rekonstruksi (Berbasis Kode Sumber)

*(Seluruh contoh payload di bawah ini direkonstruksi murni dari interface TypeScript dan kode repository tanpa mengambil data nyata DB).*

### 2.1 `orders.data_json` (`OperationalOrder`)
- **Sumber Tipe & Konsumen:** `src/domain/order/types.ts:201–460`, `server/src/repositories/dbOrderRepository.ts`.
- **Pola Sinkronisasi (`dbOrderRepository.ts:89–463`):** Kolom SQL fisik (`order_no`, `customer`, `current_step`, `total_biaya`, `is_archived`, `is_cost_verified`, dll.) menjadi *Single Source of Truth* saat pembacaan (`mapRowToOrder`), menimpa properti duplikat di dalam `data_json` hasil `JSON.parse`. Sebaliknya `costChangeRevisions` dihilangkan sebelum serialisasi ke `data_json` karena telah dipisah ke tabel `order_cost_revisions` (`dbOrderRepository.ts:449`).
- **Validasi:** Validasi payload masuk oleh `middleware/validation.ts` & `orderService.ts`; fallback *catch* dengan `console.warn` jika `JSON.parse` gagal.
- **Rekonstruksi Struktur Anonim:**
```json
{
  "orderNo": "ORD-1126-001",
  "customer": "Pelanggan Contoh",
  "nomorHP": "081200000000",
  "layanan": "Perpanjangan 1 Tahun",
  "metodeLayanan": "Antar Jemput",
  "alamatPenjemputan": { "kota": "Jakarta Timur", "detail": "Jl. Contoh No. 1", "mapsUrl": "" },
  "alamatPengantaran": { "kota": "Jakarta Timur", "detail": "Jl. Contoh No. 1" },
  "clientDocuments": { "ktp": { "name": "KTP", "status": "Sudah Diunggah", "documentId": "DOC-001", "phase": "BEFORE" } },
  "samsatProcesses": [{ "id": "pkb", "name": "PKB Tahunan", "category": "Layanan Standar", "status": "Belum Diproses", "basePrice": 1500000 }],
  "payment": { "tipePembayaran": "Bayar di Awal", "totalBiaya": 1800000, "dibayar": 500000, "kurang": 1300000, "paymentRecords": [] },
  "taskAcceptance": { "pickup": { "status": "PENDING", "courierId": "EMP-0004" } },
  "costSnapshot": { "completenessStatus": "COMPLETE", "hasUnconfiguredTariff": false }
}
```

### 2.2 `finance_invoices.data_json`
- **Sumber & Konsumen:** `src/domain/finance/types.ts:33–136`, `server/src/repositories/dbFinanceRepository.ts:57–138`.
- **Isi Semi-Terstruktur:** Menyimpan metadata pelengkap invoice di luar kolom SQL fisik, seperti detail kontak pelanggan (`phone`, `email`, `alamat`), saluran keluar/masuk, `payoutHistory` *(array transaksi pencairan refund/cashback)*, `payoutVersion`, `cashbackCompletionNotes`, `costClassification`, `tanggal`, `jatuhTempo`, serta fallback flag (`isExplicitZero`).
- **Rekonstruksi Struktur Anonim:**
```json
{
  "tanggal": "2026-11-19",
  "jatuhTempo": "2026-11-26",
  "nopol": "B 0000 XXX",
  "r4r2": "R4",
  "costClassification": "ACTUAL_COST",
  "payoutVersion": 1,
  "payoutHistory": [
    { "id": "PAYOUT-001", "amount": 100000, "paidAt": "2026-11-19T10:00:00Z", "paidBy": "Finance Demo", "type": "CASHBACK" }
  ],
  "cashbackCompletionNotes": "Dikonfirmasi diterima pelanggan"
}
```

### 2.3 `service_pricing_configs.data_json` & `samsat_pricing.data_json`
- **`service_pricing_configs.data_json` (`dbPricingRepository.ts:355–469`, `samsatComponentSync.ts`, `publicPricingEstimator.ts`):** Menyimpan konfigurasi rinci per kombinasi `(service, samsat/wilayah)` atau aturan estimasi global, termasuk `biayaJasa`, `biayaAntarJemput`, variasi tarif khusus `R2`/`R4`, serta daftar komponen aktif (`components`). Kolom SQL (`biaya_jasa`, `biaya_antar_jemput`) diprioritaskan di `getAllServicePricing()`.
- **`samsat_pricing.data_json` (`dbPricingRepository.ts:36–127`):** Menyimpan properti `SamsatCostItem` berikut alias bilingual dan atribut dinamis seperti `code`, `vehicleScope` (`"ALL" | "Mobil" | "Motor"`), serta cerminan nilai SQL (`basePrice`, `basePriceR2`, `active`, `isActiveR2`, `isConfigured`).

### 2.4 `estimation_templates.data_json` (`EstimationTemplateConfig`)
- **Sumber:** `src/domain/estimation/types.ts:72–91`, `server/src/repositories/dbEstimationRepository.ts`.
- **Struktur:** Menyimpan koefisien denda, `pembagiBulan`, `kelipatanPembulatan`, `biayaJasa`, `swdklljPokok`, `dendaSwdklljPokok`, `biayaCetakSkp`, `adminStnk`, `adminTnkb`, `accIdRates` (`Record<string, number>`), serta array `components` (`EstimationComponentRule[]`).

### 2.5 `role_permissions.permissions_json`
- **Sumber & Validasi Ketat:** `server/src/repositories/dbPermissionRepository.ts:48–130` (`validateAndNormalizeRolePermissions`).
- **Validasi:** Memaksa boolean ketat untuk `modules[key].view` dan `modules[key].manage`, memaksa seluruh key kanonikal terisi, dan mengunci invariant **`stages.stage6_supervisi === false`** untuk seluruh role non-administrator (`admin`, `finance`, `messenger`).
- **Rekonstruksi Struktur Anonim:**
```json
{
  "version": 1,
  "modules": {
    "dashboard": { "view": true, "manage": false },
    "order-tracking": { "view": true, "manage": true }
  },
  "stages": {
    "stage1_verifikasi": true,
    "stage4_prosesSamsat": true,
    "stage6_supervisi": false
  }
}
```

### 2.6 Kolom JSON Pendukung Lainnya
- **`services.requirements`:** Array string JSON (`["KTP asli + fotokopi (2 rangkap)", ...]`), diparse di `dbServiceRepository.ts:38–49`.
- **`notification_settings.recipient_emails`:** Array string email tervalidasi `EMAIL_REGEX` (`notificationConfigService.ts:23,66–75`).
- **`messenger_reimbursements.items_json`:** Array opsional objek rincian pengeluaran pada satu klaim (`dbMessengerRepository.ts:80,180`).
- **`documents.metadata_json`:** Objek JSON opsional slot/konteks dokumen (`dbDocumentRepository.ts:60,95`).
- **`audit_logs.metadata_json` & `security_audit_logs.metadata_json`:** Payload JSON opsional berisi rincian perubahan, IP, atau `updatedUserIds` (`financeService.ts:3167`, `2026-11-15-001:172`).
- **`idempotency_keys.response_json`:** Objek JSON respons sukses tersimpan untuk *idempotent replay* pada mutasi order/payment/delete.
- **`payment_method_snapshot` (`kas_kantor`, `kas_messenger`, `invoice_payments`):** JSON/teks beku yang menyimpan identitas rekening/saluran pembayaran (`id`, `nama_metode`, `bank`, `nomor_rekening`, `nama_rekening`) saat transaksi dicatat (`invoicePaymentVerificationService.ts:375`, `financeService.ts:370`).
- **`schema_migrations.contract_json`:** JSON ringkasan `MigrationContract` Phase 3B (`migrationFramework.ts:365–378`).
- **`biaya_layanan.biaya_lainnya_json` & `aturan_estimasi.aturan_pemutihan_json`:** Kolom JSON legacy pada tabel master non-aktif (`DEFAULT '{}'`).

---

## 3. Ketidakpastian / Observasi Semi-Terstruktur

- **Fleksibilitas `orders.data_json` dan `finance_invoices.data_json`:** Karena mapper menggunakan *spread operator* (`...parsed` di `dbOrderRepository.ts` dan `dbFinanceRepository.ts`), properti lama atau dinamis di JSON dapat terbawa ke respons API meski tidak semuanya memiliki kolom SQL eksplisit.
- **Tidak Ada Validasi JSON Engine SQLite:** Kolom bertipe `TEXT` tanpa constraint `CHECK(json_valid(...))` pada definisi tabel `schema.ts` saat ini (`json_valid` baru direncanakan sebagai preflight/migration M2 di `phase3bContracts.ts:32`).

# Chapter 10: Database Migrations & Schema Evolution {#ch-10}

<div class="source-trace">Primary Source: docs/technical-documentation/10-DATABASE-MIGRATIONS.md</div>


## 1. Mekanisme Evolusi Skema Hibrida di Source Code

Berdasarkan source code aktual, manajemen perubahan skema tidak berada di satu tempat tunggal, melainkan terbagi ke dalam **empat mekanisme berbeda**:

1. **Migrasi *Inline* Otomatis di `initializeSchema(targetDb)` (`server/src/database/schema.ts:986–1010`):**
   - Berjalan otomatis setiap startup server resmi (`server/src/server.ts:14`) atau inisialisasi test.
   - Menggunakan pola: (a) `CREATE TABLE IF NOT EXISTS ...`, (b) `PRAGMA table_info` + `ALTER TABLE ... ADD COLUMN` (`addColumnIfNotExists`, `migrateOrdersTable`, `migrateFinanceInvoicesTable`, `migrateKasKantorTable`, `migratePengeluaranTable`, `migrateKasMessengerTable`, `migrateMessengerReimbursementsTable`, `migrateIdempotencyKeysTable`, `migrateSamsatOfficesTable`, `migrateSamsatVehicleSplitColumns`), serta (c) **SQLite Table Rebuild** dengan `PRAGMA foreign_keys = OFF;` di luar transaksi (`migrateDocumentsTable`, `consolidateEmployeesAndUsersMigration`, `migrateFileDeletionJobsTable`, `migratePaymentMethodsTable`, `migratePricingTables`, `migrateSamsatVehicleSplitColumns`) dan `PRAGMA foreign_key_check;` sebelum commit.
   - Juga menyertakan migrasi isi data idempoten: `migrateEstimationSkpRenameAndRemoveOldAccId`, `cleanupLegacyStandardPricingItems`, `seedCanonicalServices`, `reconcileLegacyDocuments`, dan `backfillHistoricalFinanceData`.
2. **Migrasi Skrip Terpisah yang Dipanggil Otomatis dari `schema.ts`:**
   - `2026-11-11-001-kas-domain-separation.ts` (`runKasDomainSeparationMigration`) — dipanggil di `schema.ts:1008` & `1262`.
   - `2026-11-19-001-order-cost-revisions.ts` (`runOrderCostRevisionsMigration`) — dipanggil di `schema.ts:1009` dan dicatat di tabel `schema_migrations`.
   - `2026-11-14-001-admin-stage4-parity-rbac.ts` (`runAdminStage4ParityRbacMigration`) — dipanggil di `seed.ts:45` pasca-seeding `role_permissions` dan dicatat di `schema_migrations`.
3. **Migrasi Skrip Manual / Belum Terhubung ke Startup:**
   - `2026-11-15-001-normalize-svp-role-to-administrator.ts` (dijalankan **manual** via `runSvpRoleMigrationCli.ts`, secara eksplisit melarang auto-startup).
   - `2026-11-12-001-invoice-order-unique.ts` (`runInvoiceOrderUniqueMigration`) — terdefinisi di `migrations/`, namun tidak diimpor/dipanggil oleh `schema.ts` maupun modul runtime `server/src/` lainnya.
   - `migrationFramework.ts` & `phase3bContracts.ts` — kerangka kerja versi deterministik ber-checksum SHA-256 + daftar rencana kontrak `M1–M5` berstatus **`DEFERRED`** (*metadata kontrak saja, belum berisi DDL aktif*).
4. **Penambahan Kolom Defensif di Repository (`ALTER TABLE` pada runtime):**
   - `dbFinanceRepository.ts:37–54` (`ensureCashbackCompletionColumns`) dan `dbWilayahRepository.ts:21` menjalankan `ALTER TABLE ... ADD COLUMN` secara defensif jika kolom belum ada.

---

## 2. Kerangka Tracking `schema_migrations` (`migrationFramework.ts`)

Tabel `schema_migrations` tidak dibuat di `initializeSchema` (`schema.ts:238–984`), melainkan dibuat/di-upgrade secara aditif oleh skrip migrasi bertanggal (`2026-11-14-001`, `2026-11-15-001`, `2026-11-19-001`) serta fungsi `ensureSchemaMigrationsTable()` di `migrationFramework.ts:228–265`:
- Mendukung kolom tracking dasar (`id`, `applied_at`, `description`) maupun kolom lengkap kerangka Phase 3B (`version_order`, `name`, `checksum`, `status` [`APPLIED`/`FAILED`/`ROLLED_BACK`], `requires_fk_disabled`, `is_reversible`, `execution_ms`, `error_message`, `rolled_back_at`, `contract_json`).
- `runMigrations()` (`migrationFramework.ts:428–598`) melakukan validasi kontrak, verifikasi checksum SHA-256 untuk migrasi berstatus `APPLIED`, dry-run preview, penahanan *fail-closed* bila ada baris `FAILED`, pengecekan `PRAGMA foreign_key_check` diferensial, dan dukungan `rollbackMigration()`.

---

## 3. Inventaris Lengkap Migrasi di Source Code

| Migration | Source | Change | Dependency | Status Eksekusi Sumber vs. Operasional | Evidence |
|---|---|---|---|---|---|
| **Inline Table Migrations & Backfills (`migrate*`, `applySchemaMigrations`)** | `server/src/database/schema.ts:986–1007` | Menambah kolom & rebuild tabel (`documents`, `orders`, `payment_methods`, `users`, `finance_invoices`, `kas_kantor`, `pengeluaran`, `kas_messenger`, `messenger_reimbursements`, `idempotency_keys`, `samsat_offices`, `file_deletion_jobs`, `security_audit_logs`, `samsat_pricing`, `samsat_operational_tariffs`, `estimation_templates`) + backfill data. | `initializeSchema()` | **Auto-run saat startup server**; idempoten via `PRAGMA table_info`/`index_list`; status DB operasional aktual **Unknown**. | `schema.ts:986–1007`, `server.ts:14` |
| **`2026-11-11-001-kas-domain-separation`** | `database/migrations/2026-11-11-001-kas-domain-separation.ts` | Menambah `payment_method_id` & `payment_method_snapshot` + indeks pada `kas_kantor`, `pengeluaran`, `kas_messenger`, `invoice_payments`, serta indeks `idempotency_keys`. | `PRAGMA foreign_keys = 1` + tabel prasyarat keuangan | **Auto-run saat startup** (dipanggil di `schema.ts:1008, 1262`); tidak dicatat di `schema_migrations`; status DB operasional **Unknown**. | `schema.ts:1008`, `2026-11-11-001:30–122` |
| **`2026-11-12-001-invoice-order-unique`** | `database/migrations/2026-11-12-001-invoice-order-unique.ts` | Membuat `UNIQUE INDEX idx_invoices_order_unique ON finance_invoices(order_no)` setelah 6 precondition check & drop `idx_invoices_order`. | `finance_invoices`, `orders` | **Source-defined only** (tidak terhubung ke `schema.ts`/`server.ts`; tersedia fungsi rollback). Status operasional **Unknown**. | `2026-11-12-001:26–144` |
| **`2026-11-14-001-admin-stage4-parity-rbac`** | `database/migrations/2026-11-14-001-admin-stage4-parity-rbac.ts` | Menyelaraskan JSON `role_permissions` agar `admin` memiliki Stage 4 parity & mengunci `stage6_supervisi: false` untuk non-SVP; dicatat di `schema_migrations`. | `role_permissions` sudah terisi | **Auto-run saat `seedDatabase()`** (`seed.ts:45` & akhir seeding); status operasional **Unknown**. | `seed.ts:45`, `2026-11-14-001:17–140` |
| **`2026-11-15-001-normalize-svp-role-to-administrator`** | `database/migrations/2026-11-15-001-normalize-svp-role-to-administrator.ts` & `runSvpRoleMigrationCli.ts` | Mengubah `users.role = 'svp'` (dengan `jabatan = 'SVP'`) menjadi `'administrator'` secara transaksi + log di `schema_migrations` & `audit_logs`. | `users`, `audit_logs` (opsional) | **Manual CLI Only** (eksplisit dilarang auto-startup; wajib `--db`, `--execute`, `--approve`, `--confirm-operational-db`). Status operasional **Unknown**. | `runSvpRoleMigrationCli.ts:1–73` |
| **`2026-11-19-001-order-cost-revisions`** | `database/migrations/2026-11-19-001-order-cost-revisions.ts` | Membuat tabel baru `order_cost_revisions` + 2 indeks & mencatat ke `schema_migrations`. | `orders` (`order_no`) | **Auto-run saat startup** (dipanggil di `schema.ts:1009`); idempoten; status operasional **Unknown**. | `schema.ts:1009`, `2026-11-19-001:15–75` |
| **`001_add_nopol_clean_functional_index.sql`** | `database/migrations/001_add_nopol_clean_functional_index.sql` & `migrations/README.md` | Membuat functional index `idx_orders_nopol_clean` pada ekspresi normalisasi plat `nopol` tabel `orders`. | `orders` | **Proposal SQL Only (`PROPOSAL READY`)** — secara eksplisit didokumentasikan `Operational DB unmigrated` di `migrations/README.md`. | `migrations/README.md:12`, `001_*.sql:1–28` |
| **`M1` s.d. `M5` (`PHASE_3B_PLANNED_CONTRACTS`)** | `database/migrations/phase3bContracts.ts` | Rencana 5 fase pengerasan estimasi versioning (`M1`), rebuild finance (`M2`), event ledger (`M3`), backfill (`M4`), cutover trigger (`M5`). | `BD-01..BD-09` & `PF-01..PF-11` | **DEFERRED (Metadata Kontrak Saja)** — tidak berisi kode DDL eksekusi. | `phase3bContracts.ts:50–153` |

# Chapter 11: Phase B Assessment & Relational Findings {#ch-11}

<div class="source-trace">Primary Source: docs/technical-documentation/11-PHASE-B-DATABASE-REPORT.md</div>


## 1. Ringkasan Cakupan yang Diselesaikan

Phase B memetakan seluruh struktur database Admin SUN89 berdasarkan kode sumber aktual di repositori dan menghasilkan dokumentasi relasional serta kamus data lengkap pada direktori `docs/technical-documentation/`:

- Inventarisasi dan pengelompokan **43 tabel** SQLite aktual ke dalam **9 domain** fungsional.
- Pemetaan **Entity Relationship Diagram (ERD)** lengkap beserta 5 diagram per domain dengan pembedaan ketat antara relasi **FK Enforced** (`REFERENCES ...` pada DDL) dan **Logical Relationship** (keterhubungan pada query SQL/repository tanpa DDL FK).
- Penyusunan **Data Dictionary** lengkap untuk seluruh 43 tabel (kolom, tipe data SQLite, nullability, PK/FK/UQ/CHK, nilai default, indeks sekunder, dan rujukan baris sumber).
- Dokumentasi struktur dan aturan sinkronisasi untuk **19 kolom JSON / semi-terstruktur** pada **19 tabel**.
- Pemetaan mekanisme evolusi skema hibrida, kerangka `schema_migrations`, serta status keterhubungan seluruh migrasi yang ada di kode sumber.

---

## 2. Daftar Deliverable Phase B (`docs/technical-documentation/`)

| Dokumen | Cakupan Utama | Status |
|---|---|---|
| **[06-DATABASE-OVERVIEW.md (Ch. 6)](#ch-06)** | Pengaturan koneksi `node:sqlite`, `PRAGMA`, manajemen transaksi `BEGIN IMMEDIATE`/`SAVEPOINT`, 9 domain database, dan inventaris 43 tabel. | Selesai |
| **[07-ENTITY-RELATIONSHIP-DIAGRAM.md (Ch. 7)](#ch-07)** | 1 Full Database ERD + 5 Domain ERDs (Mermaid), legenda **FK Enforced** vs **Logical**, dan tabel ketidakkonsistenan FK. | Selesai |
| **[08-DATA-DICTIONARY.md (Ch. 8)](#ch-08)** | Kamus data lengkap seluruh 43 tabel beserta kolom, constraint, indeks sekunder, dan observasi tabel terhapus/non-schema. | Selesai |
| **[09-JSON-AND-SEMISTRUCTURED-DATA.md (Ch. 9)](#ch-09)** | Inventaris 19 kolom JSON/serialized, aturan sinkronisasi kolom SQL vs `data_json`, validasi, dan contoh struktur anonim hasil rekonstruksi kode. | Selesai |
| **[10-DATABASE-MIGRATIONS.md (Ch. 10)](#ch-10)** | 4 mekanisme evolusi skema hibrida, struktur `schema_migrations`, inventaris migrasi auto-run vs manual CLI vs proposal/`DEFERRED`. | Selesai |
| **[11-PHASE-B-DATABASE-REPORT.md (Ch. 11)](#ch-11)** | Laporan penyelesaian Phase B, temuan utama, keterbatasan/ketidakpastian, kepatuhan batasan, dan rekomendasi Phase C. | Selesai |
| **`README.md` *(Master Index)*** | Indeks utama diperbarui dengan tautan dokumen `06`–`11` dan pembaruan status Roadmap Phase A–I. | Selesai |

---

## 3. Berkas Sumber Utama yang Diinspeksi

- **Database Core & Schema:** `server/src/database/db.ts`, `server/src/database/schema.ts` (3.045 baris), `server/src/database/schemaInventory.ts`.
- **Migrasi:** `server/src/database/migrations/migrationFramework.ts`, `phase3bContracts.ts`, `2026-11-11-001-kas-domain-separation.ts`, `2026-11-12-001-invoice-order-unique.ts`, `2026-11-14-001-admin-stage4-parity-rbac.ts`, `2026-11-15-001-normalize-svp-role-to-administrator.ts`, `runSvpRoleMigrationCli.ts`, `2026-11-19-001-order-cost-revisions.ts`, `001_add_nopol_clean_functional_index.sql`, serta `migrations/README.md`.
- **Repositories & Domain Types:** `server/src/repositories/db*.ts` (`dbOrderRepository.ts`, `dbFinanceRepository.ts`, `dbOrderCostRevisionRepository.ts`, `dbPricingRepository.ts`, `dbEstimationRepository.ts`, `dbServiceRepository.ts`, `dbPermissionRepository.ts`, `dbDocumentRepository.ts`, `dbMessengerRepository.ts`, `dbAuditRepository.ts`, `dbEmployeeRepository.ts`, `dbWilayahRepository.ts`) dan `src/domain/{order,finance,estimation}/types.ts`.

---

## 4. Temuan Teknis Utama Database

1. **Konektivitas & Konkurensi SQLite (`db.ts`):**
   - Backend menggunakan modul built-in Node.js **`node:sqlite` (`DatabaseSync`)** tanpa ORM.
   - `getDb()` menerapkan `PRAGMA journal_mode = WAL`, `PRAGMA foreign_keys = ON`, dan `PRAGMA busy_timeout = 5000`.
   - `runInTransaction()` mewajibkan eksekusi sinkron (menolak `async`), memakai `BEGIN IMMEDIATE` di level teratas serta `SAVEPOINT` untuk transaksi bersarang, dan mengkarantina koneksi ke `_corruptedConnections` apabila rollback gagal.
   - Mode staging diisolasi melalui `assertSafeStagingDbPath()` agar tidak menulis ke database operasional (`server/data/database.sqlite`).

2. **Komposisi 43 Tabel & Pola Semi-Terstruktur (`06`, `08`, `09`):**
   - Terdapat **41 tabel** dari `initializeSchema()` (`schema.ts`), **1 tabel** dari migrasi `2026-11-19-001` (`order_cost_revisions`), dan **1 tabel tracking** (`schema_migrations`).
   - Sebanyak **19 kolom** di **19 tabel** memakai JSON/serialized text, terutama `orders.data_json` dan `finance_invoices.data_json`. Saat membaca baris (`mapRowToOrder`), kolom proyeksi SQL (`current_step`, `total_biaya`, `is_archived`, dll.) menjadi sumber kebenaran yang menimpa field duplikat dari `data_json`, sedangkan riwayat revisi biaya pada Stage 4–6 telah dinormalisasi keluar ke tabel `order_cost_revisions`.

3. **Kesenjangan Integritas Relasional (FK Enforced vs. Logical Relationship):**
   - Sebagian relasi inti tidak ditegakkan di level DDL (mis. `orders` ↔ `finance_invoices` melalui `order_no` bersifat logis pada `schema.ts`, `service_pricing_configs` ↔ `services`/`samsat_offices` bersifat logis, serta `kas_kantor`/`pengeluaran`/`kas_messenger` ↔ `orders`/`finance_invoices` menggunakan kolom teks tanpa FK).
   - Sebaliknya, terdapat anomali DDL pada `orders.samsat_tujuan_id` yang memiliki constraint `FOREIGN KEY (samsat_tujuan_id) REFERENCES samsat_offices(id)` sekaligus `DEFAULT '-'` di definisi tabel awal (`schema.ts`), sehingga nilai non-null `'-'` bergantung pada penanganan aplikasi/seed atau nullifikasi agar tidak melanggar FK ketika `PRAGMA foreign_keys = ON`.
   - Hubungan antara `messenger_reimbursements` dan `pengeluaran`/`kas_messenger` asimetris di DDL: hanya `pengeluaran.reimbursement_id` yang memiliki FK ke `messenger_reimbursements(id)`.

4. **Arsitektur Migrasi Hibrida & Fragmentasi Kontrol Versi (`10`):**
   - Perubahan skema tersebar antara migrasi inline idempoten di `schema.ts`, migrasi terpisah yang auto-run (`2026-11-11-001`, `2026-11-19-001`, `2026-11-14-001`), migrasi manual CLI (`2026-11-15-001`), skrip SQL/TS yang belum terhubung ke startup (`2026-11-12-001-invoice-order-unique.ts`, `001_add_nopol_clean_functional_index.sql`), kontrak `DEFERRED` `M1–M5` (`phase3bContracts.ts`), serta `ALTER TABLE ADD COLUMN` defensif di runtime repository (`dbFinanceRepository.ts`, `dbWilayahRepository.ts`).

5. **Tabel Legacy, Tabel Tidak Dikonsumsi Penuh, dan Referensi Non-Schema:**
   - **Legacy / Deprecated:** `biaya_layanan`, `harga_dasar_samsat`, `aturan_estimasi`, dan `master_proses_samsat` hanya ditemukan dalam konteks seed/reset atau belum memiliki konsumen runtime aktif.
   - **Skema Terdefinisi namun Alur Aktif Berbeda:** `document_tickets` tidak dipakai oleh `documentTicketService.ts` (tiket preview/download memakai `Map` in-memory); penugasan kurir operasional aktif disimpan di `orders.data_json` alih-alih tabel relasional `messenger_tasks`; dan laporan laba-rugi runtime dihitung dinamis di `labaRugiCanonical.ts` alih-alih membaca `laba_rugi_snapshots`.
   - **Tabel Terhapus & Non-Schema:** `employee_accounts` telah di-`DROP` ke `users` namun masih dicek defensif oleh `permanentErasureService.ts`, sedangkan `payroll_history` (`dbEmployeeRepository.ts:260`) dan `order_messenger_tasks` (`dbOrderRepository.ts:936`) dirujuk dalam query kode tanpa definisi `CREATE TABLE` di `schema.ts`/`migrations/`.

---

## 5. Keterbatasan & Item Berstatus `Unknown` / `Partially confirmed`

| Item | Status | Penjelasan Singkat |
|---|---|---|
| Status migrasi & isi data pada DB operasional nyata | **Unknown** | Tidak dilakukan akses/query ke file SQLite produksi atau staging sesuai aturan Phase B. |
| Status eksekusi `2026-11-12-001` & `2026-11-15-001` di produksi | **Unknown** | `2026-11-12-001` tidak dipanggil di startup dan `2026-11-15-001` bersifat CLI manual; eksekusinya di DB live tidak diketahui. |
| Status `internal_transfers`, `order_documents`, `messenger_tasks`, `laba_rugi_snapshots`, `document_tickets` | **Partially confirmed** | Definisi DDL/seed/cleanup terverifikasi, namun keterlibatan endpoint/mutasi runtime penuhnya berada di luar cakupan mendalam Phase B dan perlu dicek pada Phase D/E/G. |
| Beberapa kolom historis/duplikat (`samsat_offices.id_biaya_layanan`, `nama_kantor`, `alamat_lengkap`, `aturan_estimasi.denda_swdkllj_formula`, `master_proses_samsat.deskripsi_klien`) | **Partially confirmed** | Definisi kolom terverifikasi di DDL, namun makna dan pemakaian aktifnya di alur bisnis modern belum sepenuhnya terkonfirmasi. |

---

## 6. Kepatuhan Batasan Ruang Lingkup Phase B

- **Tanpa Akses Database Nyata:** Tidak ada file `.sqlite`, `.db`, dump, maupun data operasional/staging yang dibuka atau di-query.
- **Tanpa Eksekusi Test / Build / Runtime:** Tidak menjalankan server, migrasi, seeding, unit test, `tsc`, maupun `eslint`.
- **Tanpa Eksposur Informasi Sensitif:** Tidak membaca berkas `.env`, token, kredensial admin, atau secret konfigurasi.
- **Tanpa Modifikasi Kode Aplikasi:** Tidak ada berkas pada `src/`, `server/`, atau `docs/user-manual/` yang diubah.

---

## 7. Rekomendasi Fase Berikutnya (**Phase C**)

Langkah logis berikutnya adalah mengeksekusi **Phase C — User Flow & Business Workflow** guna memetakan secara end-to-end:
1. Perjalanan pengguna per peran aktual (`administrator`, `admin`, `finance`, `messenger`) serta portal pelanggan publik.
2. Siklus order 8 tahap (`Verifikasi` hingga `Selesai`) termasuk mekanisme pending, koreksi duplikat, revisi biaya Stage 4–6, serta penugasan kurir.
3. Siklus transaksi keuangan (`Invoice` → `Payment Verification` → `Void` / `Settlement` / `Cashback` / `Kas Kantor` vs `Kas Messenger` → `Reimbursement`).
4. Diagram alur proses bisnis (*swimlane* / *flowchart* Mermaid) berbasis perilaku UI dan layanan backend aktual.

<!-- PART_OPENER: Part III: User Roles & Business Workflows (Phase C) -->

# Chapter 12: User Flow & Role Overview {#ch-12}

<div class="source-trace">Primary Source: docs/technical-documentation/12-USER-FLOW-OVERVIEW.md</div>


## 1. Ruang Lingkup (*Scope*)

Dokumentasi Phase C memetakan alur pengguna (*user flow*) dan alur bisnis (*business workflow*) aktual pada ekosistem **Admin SUN89 — Biro Jasa Management System**, mencakup:

1. **Panel Operasional Desktop (`administrator`, `admin`, `finance`):** Antarmuka React SPA di balik *Desktop Shell* (`src/app/App.tsx:510–936`).
2. **Workspace Khusus Kurir (`messenger`):** Antarmuka terpisah bebas *sidebar* admin (`MessengerWorkspace.tsx` di `src/app/App.tsx:460–503`).
3. **Portal & API Pelanggan Publik (`/api/v1/public`, `/api/public`):** Titik integrasi pembuatan order web pelanggan, pelacakan status tanpa login, dan manajemen akun/kendaraan pelanggan (`server/src/routes/publicRoutes.ts`, `server/src/controllers/publicController.ts`).

---

## 2. Identifikasi Aktor & Peran (*Actors & Roles*)

### 2.1 Peran Kanonikal Internal (4 Peran Resmi)

Backend menegakkan tepat **4 peran kanonikal** melalui `JABATAN_TO_CANONICAL_ROLE` dan `resolveCanonicalRoleFromUser()` (`server/src/utils/canonicalIdentity.ts:60–197`) serta `normalizeRole()` pada Frontend (`src/app/data/permissionStore.ts:63–71`):

| Peran (`role`) | Pemetaan `jabatan` | Identifikasi UI & Sistem | Mekanisme Gating di Kode | Status |
|---|---|---|---|---|
| **`administrator`** | `SVP` | Super User / Supervisor (pemegang otoritas penuh non-editable; tidak muncul sebagai kartu edit di `AccessManagement.tsx`). | `requireRoles("administrator")` dan bypass penuh pada `requirePermission` (`auth.ts:525`) serta `requireStageAuthority` (`auth.ts:255`). Di Frontend, `permissionStore` selalu memaksa seluruh modul & Stage 1–8 `true` (`permissionStore.ts:588`). | **Confirmed** |
| **`admin`** | `ADMIN` | Staf Administrasi Operasional (order, tugas kurir, master data, karyawan, kas messenger). | Dibatasi matriks `role_permissions` di SQLite. **Stage 6 (`stage6_supervisi`) dikunci permanen `false`** di backend (`auth.ts:373`, `defaultPermissions.ts:170`) dan validator (`permissionValidator.ts`), namun dapat memajukan Stage 5 → Stage 6 (`auth.ts:399–400`). | **Confirmed** |
| **`finance`** | `FINANCE` | Staf Keuangan & Kasir (invoice, verifikasi pembayaran, kas kantor, pengeluaran, kas messenger, penjualan, laba rugi, cashback). | Dibatasi matriks `role_permissions`. Diblokir total dari mutasi tahap operasional via `requireStageAuthority` (`auth.ts:270`), namun diizinkan memverifikasi pembayaran melalui `/api/orders/:orderNo/verify-payment` (`orderRoutes.ts:189`) dan modul `/api/finance/*`. | **Confirmed** |
| **`messenger`** | `MESSENGER` / `KURIR` | Kurir Lapangan (penjemputan berkas, proses Samsat, pengantaran hasil, pengajuan reimbursement). | Login mewajibkan relasi valid ke baris aktif di tabel `employees` (`authService.ts:17–69, 115–122`). UI langsung dialihkan ke `MessengerWorkspace` (`App.tsx:460`). Diblokir dari mutasi tahap via `requireStageAuthority` (`auth.ts:260`), namun diizinkan pada endpoint tugas kurir (`/tasks/:taskType/*`, `/pickup/*`, `/samsat/*`, `/delivery/*`, `PUT /api/orders/:orderNo`, `/api/messenger/*`). | **Confirmed** |

> **Catatan Legacy Role (`svp`, `spv`, `supervisor`):** `normalizeCanonicalRole` menolak string `"svp"`, `"spv"`, `"supervisor"`, kecuali jalur kompatibilitas historis `jabatan = "SVP"` + `storedRole = "svp"` pada `resolveCanonicalRoleFromUser()` yang dipetakan menjadi `"administrator"` sampai migrasi manual `2026-11-15-001` dijalankan.

### 2.2 Aktor Eksternal (Portal Pelanggan Publik)

| Aktor | Sumber Bukti | Ruang Lingkup Akses | Status |
|---|---|---|---|
| **Pelanggan Publik Terautentikasi (`role: "customer"`)** | `publicRoutes.ts:93–101`, `publicController.ts:1598–2383` | Login/register akun portal (`customer_accounts`), kelola profil & daftar kendaraan (`vehicles`), lihat riwayat order sendiri, dan buat order web terikat `customer_id`. | **Confirmed** |
| **Pengunjung Anonim Publik** | `publicRoutes.ts:68–88`, `publicController.ts:44–1314` | Baca katalog layanan, Samsat, wilayah, metode pembayaran, estimasi tarif (`GET /pricing`), buat order publik (`POST /orders`), dan lacak order dengan `nopol` (`GET /orders/tracking`). | **Confirmed** |

### 2.3 Matriks Ringkas Peran vs. Kemampuan Default (`CANONICAL_PERMISSIONS` + Middleware)

Penting untuk membedakan **konfigurasi default di database (`server/src/config/defaultPermissions.ts:75–275`)** dengan **kebijakan keras di kode backend (`middleware/auth.ts` & `routes/*.ts`)** dan **visibilitas UI (`App.tsx` & `permissionStore.ts`)**:

| Domain / Kemampuan | `administrator` (SVP) | `admin` (Default) | `finance` (Default) | `messenger` (Default) |
|---|---|---|---|---|
| **Dashboard** | `view` + `manage` | `view` + `manage` | `view` | `view` *(via `MessengerDashboardView`)* |
| **Order — Buat Order** | `view` + `manage` | `view` + `manage` | Tidak | Tidak |
| **Order — Tracking Stage 1–5 & 7–8** | Penuh | Penuh *(dinamis)* | `view` + `verify-payment` | Tidak lewat `/advance`; lewat aksi task lapangan |
| **Order — Stage 6 (`Supervisi`)** | **Eksklusif Penuh** | **Terkunci (`false` permanen)** | Tidak | Tidak |
| **Order — Rekap / Arsip** | Penuh + Hard Delete + Erasure | Penuh + Hard Delete *(tanpa Erasure user)* | `view` | Tidak |
| **Messenger Task & History** | Penuh | Penuh | `messenger-history` `view` | Penuh (tugas kurir & klaim) |
| **Finance — Kas Messenger** | Penuh + Void + Delete | `view` + `manage` + Transfer kas | `view` + `manage` + Transfer kas | `GET /kas-messenger` (`view` via `messenger-task`) |
| **Finance — Invoice, Profit, Kas Kantor, Laba Rugi, Cashback** | Penuh + **Void (`administrator`-only)** + Delete | Tidak *(dapat diubah via `AccessManagement`, kecuali Void & Delete ledger tetap SVP-only)* | `view` + `manage` *(tanpa Void & Delete ledger)* | Tidak |
| **Master Data (Layanan, Samsat, Harga, Estimasi)** | Penuh | Penuh *(route hanya cek `requireRoles`)* | Tidak *(kecuali `master-metode-pembayaran`)* | Tidak |
| **Manajemen Karyawan** | Penuh | Penuh | Operational Lookup saja (`/employees/operational-lookup`) | Tidak |
| **Manajemen Pengguna, Hak Akses, Audit Log, Notifikasi SMTP** | Penuh (+ Immutable `audit_logs` = HTTP `405` saat clear) | Tidak default *(pengguna & audit dapat diaktifkan; Hak Akses, Permanent Erasure, & ubah Pengaturan SMTP tetap SVP-only)* | Hanya `GET /users/customers` jika `manajemen-pengguna` diaktifkan; read-only `/settings` | Read-only `/settings` & `/profile` |

---

## 3. Titik Masuk Aplikasi & Ringkasan Navigasi (*Entry & Navigation Overview*)

1. **Titik Masuk Auth (`/` atau rute mana saja saat `!isAuthenticated`):**
   - `App.tsx:445–452` mengarahkan seluruh rute ke `/login` (`Auth.tsx`) sambil menyimpan asal rute di `location.state.from`.
2. **Pemisahan Setelah Login (`App.tsx:419–420, 460–514`):**
   - Jika `role === "messenger"`: diarahkan ke `/messenger/workspace` (`MessengerWorkspace.tsx`), kecuali rute `/settings` (`App.tsx:461–486`) dan `/messenger/dashboard`. Sidebar desktop admin tidak pernah dirender untuk kurir.
   - Jika `role` adalah `administrator`, `admin`, atau `finance`: masuk ke *Desktop Shell* dan secara default menuju `/dashboard` (atau rute tujuan awal di `location.state.from`).
3. **Konfigurasi Navigasi & Rute (`navigationConfig.ts` & `routeConfig.ts`):**
   - Sidebar desktop merender **6 kelompok menu**: `Dashboard`, `Finance` (8 sub-menu), `Master Data` (5 sub-menu), `Manajemen` (4 sub-menu), `Messenger` (2 sub-menu), dan `Order` (3 sub-menu), yang disaring secara dinamis oleh `permissionStore.getFilteredMenuItems(userRole, menuItems)` (`App.tsx:511`).
   - Pengalihan kompatibilitas rute: `/finance/pengeluaran` → `/finance/kas-kantor` (`App.tsx:506, 883`) dan `/finance/tagihan` → `/finance/belum-bayar` (`App.tsx:889`).
   - **Navigation Guard (`NavigationGuardContext.tsx`):** Formulir yang menandai `isDirty: true` menahan perpindahan rute sidebar atau tombol kembali header lewat dialog konfirmasi *"Tinggalkan Halaman?"* (`App.tsx:530–570, 939–969`).
4. **Sinkronisasi Otomatis (`LiveSyncManager` di `useLiveSync.tsx`):**
   - Berjalan di latar dengan polling 45 detik saat tab aktif, sinkronisasi saat fokus tab (>10 detik), pengecekan online/offline (`/api/health/live`), dan penyiaran mutasi lintas tab (`BroadcastChannel("sun89_order_sync")` + `localStorage` event `"sun89_sync_pulse"`). Detail lengkap ada di [13-AUTHENTICATION-AND-APPLICATION-FLOW.md (Ch. 13)](#ch-13).

---

## 4. Inventaris Workflow & Peta Hubungan Antarmodul

| Kode Alur | Domain Workflow | Aktor Utama | Dokumen Detail |
|---|---|---|---|
| **WF-01** | Autentikasi, Verifikasi DB Real-Time, Inisialisasi Store, Navigasi, Dashboard & LiveSync | Semua Staff (4 Role) + Pelanggan Portal | [13-AUTHENTICATION-AND-APPLICATION-FLOW.md (Ch. 13)](#ch-13) |
| **WF-02** | Siklus Order 8 Tahap, Buat Order, Validasi Biaya, Revisi Stage 4–6, Koreksi, Arsip & Erasure | `admin`, `administrator` (SVP), `finance` (payment) | [14-ORDER-WORKFLOW.md (Ch. 14)](#ch-14) |
| **WF-03** | Daftar Tugas Pool/Terassign, Jemput/Antar Berkas, Proses Samsat & Kendala, Reimbursement | `messenger`, `admin`, `administrator`, `finance` | [15-MESSENGER-WORKFLOW.md (Ch. 15)](#ch-15) |
| **WF-04** | Billing Invoice, Pembayaran & Verifikasi, Data Penjualan 3-Tab, Kas Kantor & Kas Messenger, Transfer Internal, Void, Cashback, Laba Rugi | `finance`, `administrator`, `admin` | [16-FINANCE-WORKFLOW.md (Ch. 16)](#ch-16) |
| **WF-05** | Master Layanan, Wilayah & Samsat, Harga Dasar & Tarif Operasional, Biaya Layanan, Metode Pembayaran, Estimator, Karyawan, Pengguna & RBAC | `administrator`, `admin`, `finance` *(metode bayar)* | [17-MASTER-DATA-AND-ADMIN-WORKFLOW.md (Ch. 17)](#ch-17) |
| **WF-06** | Upload/Validasi Magic-Bytes Dokumen, Tiket In-Memory Preview/Download, Notifikasi UI & SMTP, Audit Log Imutabel | Semua Staff + Pelanggan Web | [18-DOCUMENT-NOTIFICATION-AND-AUDIT-WORKFLOW.md (Ch. 18)](#ch-18) |
| **WF-07** | Handoff Lintas Role (Admin ↔ Messenger ↔ SVP ↔ Finance ↔ Public Web) & Peta Exception Global | Lintas Peran | [19-CROSS-ROLE-AND-EXCEPTION-WORKFLOW.md (Ch. 19)](#ch-19) |

---

## 5. Diagram Gambaran Umum Lintas Sistem (Mermaid)

<!-- DIAGRAM: D-12-01 | Diagram Gambaran Umum Lintas Sistem (Mermaid) (Source: 12-USER-FLOW-OVERVIEW.md) -->


---

## 6. Navigasi Dokumen Phase C

1. [13-AUTHENTICATION-AND-APPLICATION-FLOW.md (Ch. 13)](#ch-13) — Alur Autentikasi, Sesi, Inisialisasi, Navigasi, Dashboard, LiveSync, & Portal Publik.
2. [14-ORDER-WORKFLOW.md (Ch. 14)](#ch-14) — Siklus Order Lengkap (Stage 1–8), Revisi Biaya, Koreksi, & Penghapusan.
3. [15-MESSENGER-WORKFLOW.md (Ch. 15)](#ch-15) — Workflow Messenger Workspace, Pool Tasks, Antar/Jemput, Samsat, & Reimbursement.
4. [16-FINANCE-WORKFLOW.md (Ch. 16)](#ch-16) — Invoice, Pembayaran, Void, Data Penjualan, Kas Kantor, Kas Messenger, Cashback, & Laba Rugi.
5. [17-MASTER-DATA-AND-ADMIN-WORKFLOW.md (Ch. 17)](#ch-17) — Master Data, Estimator/Pricing, Karyawan, Pengguna, & RBAC.
6. [18-DOCUMENT-NOTIFICATION-AND-AUDIT-WORKFLOW.md (Ch. 18)](#ch-18) — Dokumen, Tiket Streaming, Notifikasi SMTP/UI, & Audit Trail.
7. [19-CROSS-ROLE-AND-EXCEPTION-WORKFLOW.md (Ch. 19)](#ch-19) — Matriks Handoff Lintas Peran & Alur Exception Menyeluruh.
8. [20-PHASE-C-WORKFLOW-REPORT.md (Ch. 20)](#ch-20) — Laporan Penyelesaian Phase C, Diskrepansi, & Item Unknown.

# Chapter 13: Authentication, Initialization & Portal Flows {#ch-13}

<div class="source-trace">Primary Source: docs/technical-documentation/13-AUTHENTICATION-AND-APPLICATION-FLOW.md</div>


## 1. Alur Autentikasi & Manajemen Sesi Internal (*Staff / Admin*)

### 1.1 Alur Login (`Auth.tsx` → `POST /api/auth/login`)

- **Trigger:** Pengguna mengunjungi aplikasi saat `!isAuthenticated` (seluruh rute diarahkan ke `/login`, `App.tsx:445–452`) lalu mengisi email dan kata sandi pada `Auth.tsx`.
- **Langkah Aktual:**
  1. `handleLogin(e)` di `Auth.tsx:45–175` mencegah *double submit* lewat guard `isLoading`, melakukan trim `email`, serta memvalidasi tidak kosong dan cocok regex `/^[^\s@]+@[^\s@]+\.[^\s@]+$/`. *(Catatan: checkbox `#remember-me` di `Auth.tsx:338` bersifat visual/UI-only dan tidak terikat state atau handler).*
  2. Memanggil `userRepository.authenticateDetailed(cleanEmail, password)` → `ApiUserProvider.authenticateDetailed()` (`apiUserProvider.ts:245–360`) ke `POST ${baseUrl}/auth/login` dengan `AbortController` timeout **15.000 ms**.
  3. Di Backend (`authRoutes.ts:15`): melewati `loginRateLimiter` dan `validateLoginPayload` (`middleware/validation.ts:20–42`) menuju `authController.login` → `AuthService.login()` (`authService.ts:72–163`):
     - Mencari akun via `dbUserRepository.getByEmailWithCredentials(email.trim().toLowerCase())` (`401 INVALID_CREDENTIALS` jika tidak ada).
     - Memeriksa `userEntity.status === "Aktif"` (`403 ACCOUNT_INACTIVE` jika tidak aktif).
     - Memverifikasi kata sandi via `verifyPassword()` (`crypto.ts:34–71`, PBKDF2-SHA512 600k/100k atau legacy 1k iterasi + `timingSafeEqual`), dan melakukan *transparent rehash upgrade* jika `needsRehash === true` (`authService.ts:99–106`).
     - Menetapkan peran kanonikal *fail-closed* lewat `resolveCanonicalRoleFromUser(jabatan, role)` (`403 UNASSIGNED_ROLE` bila gagal).
     - **Khusus peran `messenger`:** Menjalankan `resolveAndVerifyMessengerEmployee(userEntity)` (`authService.ts:17–69, 115–122`) untuk memastikan terdapat `employee_id` valid (dengan fallback pencarian `employees.nama_lengkap` case-insensitive), baris ada di tabel `employees`, dan `status_karyawan` tidak bernilai `"NONAKTIF"`/`"Nonaktif"` (`403 MESSENGER_NO_EMPLOYEE_ID` | `EMPLOYEE_NOT_FOUND` | `EMPLOYEE_INACTIVE`).
     - Memperbarui `users.last_login_at`, membuat JWT HS256 berdurasi **24 jam** (`exp = iat + 86400`, `crypto.ts:104–117`), mencatat audit log `LOGIN` (`authService.ts:139–148`), dan me-reset counter `loginRateLimiter` pada IP pemanggil (`authController.ts:17–18`).
  4. Frontend `ApiUserProvider` menyimpan `auth_token` dan `auth_user` ke `localStorage`, lalu `AppContent.handleLogin()` (`App.tsx:383–421`):
     - Meningkatkan `initSessionGenerationRef.current` dan menyetel `skipBootAuthMeRef.current = true` agar `useEffect` mount tidak langsung memanggil `/api/auth/me` ulang.
     - Memanggil `permissionStore.hydrateSession(role, { notify: false, requireAuthoritativeSync: true })`.
     - Menjalankan `initializeAuthorizedStores(role)` secara asinkron.
     - Menavigasikan pengguna ke `(location.state as any)?.from?.pathname || (role === 'messenger' ? '/messenger/workspace' : '/dashboard')`.

### 1.2 Inisialisasi Sesi, Verifikasi Token & Penanganan Refresh (`App.tsx`)

- **Pembacaan Sinkron Saat Boot (`App.tsx:107–157`):**
  - State `isAuthenticated`, `userRole`, `userName`, `userId`, dan `employeeId` diinisialisasi langsung secara sinkron dari `localStorage.getItem("auth_token")` dan `"auth_user"` agar halaman terlindungi tidak berkedip ke `/login` saat browser di-refresh.
- **Validasi Mount `/api/auth/me` (`App.tsx:306–372`):**
  - Saat `isAuthenticated === true` (dan bukan tepat setelah login interaktif):
    1. Jika `auth_token` hilang → panggil `handleLogout()`.
    2. Menyetel `permissionStore.hydrateSession(userRole, { notify: false, requireAuthoritativeSync: true })` (non-SVP masuk ke status `"hydrating"` *fail-closed*).
    3. Memanggil `GET /api/auth/me` dengan header `Authorization: Bearer <token>`.
    4. Jika respons `401` → memanggil `handleLogout()`.
    5. Jika `res.ok` → menyinkronkan jika ada perubahan `role` dari server ke state & `localStorage.auth_user`, lalu memanggil `initializeAuthorizedStores(resolvedRole)`.
    6. Jika gagal secara jaringan (`.catch`), `orderStore.initFromApi()` hanya dipanggil apabila matriks otoritatif sudah pernah termuat (`hasInitializedFromApi() && !hasHydrationFailed()`).
- **Inisialisasi Store Bertahap & Fail-Closed (`initializeAuthorizedStores`, `App.tsx:244–303`):**
  1. Wajib menunggu `permissionStore.initFromApi()` (`GET /api/permissions`) terlebih dahulu.
  2. Memverifikasi `sessionGen` masih sama, token masih ada, dan `permissionStore` tidak gagal (`!hasHydrationFailed() && hasInitializedFromApi()`). Jika gagal, fungsi langsung berhenti (tidak memakai default permissions untuk non-SVP).
  3. Memuat katalog referensi (`pricingStore`, `serviceStore`, `paymentMethodStore`, `estimationStore`) dan memuat `orderStore`, `financeStore`, `auditLog`, serta `karyawanPenggunaAdapter` secara selektif hanya jika `permissionStore.canAccessApiEndpoint(...)` mengizinkan.

### 1.3 Validasi Token Real-Time di Backend & Ketiadaan Token Blacklist

- **Setiap Request API Terproteksi (`validateTokenAndUser` di `server/src/middleware/auth.ts:38–103`):**
  1. Memverifikasi tanda tangan HMAC-SHA256 (`HS256`) dan masa berlaku `exp` / `iat` via `verifyToken()` (`crypto.ts:119–157`).
  2. Mem-parsing `userId` (`usr-<id>`) dan **membaca ulang tabel `users` secara real-time (`dbUserRepository.getByIdWithCredentials`)**:
     - Jika baris akun tidak ada / terhapus → `401 REVOKED_IDENTITY`.
     - Jika `dbUser.status !== "Aktif"` → `401 ACCOUNT_INACTIVE`.
     - Peran kanonikal (`role`), `jabatan`, `nama`, dan `employeeId` di-override dari nilai terkini SQLite untuk mencegah JWT *role staleness*.
- **Logout & Kedaluwarsa Sesi (`App.tsx:375–381, 423–442`):**
  - Tidak ada endpoint `/api/auth/logout` maupun tabel token blacklist di backend; JWT tetap sah hingga `exp` (24 jam) kecuali akun dihapus atau dinonaktifkan di tabel `users`.
  - Di Frontend, `handleLogout()` menghapus `auth_token` & `auth_user`, membersihkan cache `permissionStore`, `orderStore`, `karyawanPenggunaAdapter`, dan `apiEmployeeProvider`, mereset state React, lalu mengarahkan ke `/login`.
  - `handleLogout()` juga terpanggil otomatis ketika mana saja API provider menerima HTTP `401` dan memicu event global `window` `'sun89_auth_unauthorized'`.

<!-- DIAGRAM: D-13-01 | Validasi Token Real-Time di Backend & Ketiadaan Token Blacklist (Source: 13-AUTHENTICATION-AND-APPLICATION-FLOW.md) -->


---

## 2. Alur Navigasi, Pemisahan Shell & Penjaga Formulir (*Navigation Flow*)

1. **Percabangan Utama pada `AppContent` (`App.tsx:444–936`):**
   - **Belum Login (`!isAuthenticated`):** Semua path selain `/login` redirect ke `/login` dengan menyimpan `state: { from: location }`.
   - **Sudah Login di `/login`:** Redirect ke `/messenger/workspace` (untuk `messenger`) atau `/dashboard` (untuk peran lain).
   - **Peran `messenger` (`userRole === "messenger"`):**
     - Tidak pernah memuat Desktop Shell maupun sidebar admin.
     - Path `/settings` membuka tampilan `SettingsPage` mandiri dengan tombol *"Kembali ke Workspace"*.
     - Path `/messenger/dashboard` membuka tab `"dashboard"`; path lain membuka `<MessengerWorkspace initialTab="daftar-tugas" />`.
   - **Peran Desktop (`administrator`, `admin`, `finance`):**
     - Redirect kompatibilitas: `/finance/pengeluaran` → `/finance/kas-kantor`, `/finance/tagihan` → `/finance/belum-bayar`.
     - Menu sidebar disaring oleh `permissionStore.getFilteredMenuItems(userRole, menuItems)`.
     - Halaman dicek dengan `permissionStore.canViewPage(userRole, routeMeta.id)`. Jika `false` dan bukan rute `unknown`, halaman menampilkan layar *"Akses Ditolak"* beserta tombol *"Kembali ke Dashboard"*.
     - Rute tidak terdaftar menampilkan `<NotFoundPage />` (404).
2. **Global Navigation Guard (`NavigationGuardContext.tsx`, `App.tsx:530–570, 939–969`):**
   - Halaman formulir (seperti `BuatOrder`, edit `DataPenjualan`) mendaftarkan `setNavigationGuard({ isDirty: true, onDiscard })`.
   - Saat user mengklik menu sidebar atau tombol kembali header (`__BACK__`) sementara `isDirty === true`, navigasi ditahan dan `AlertDialog` *"Tinggalkan Halaman?"* muncul. Hanya setelah user memilih *"Tinggalkan Halaman"*, `onDiscard()` dipanggil lalu rute berpindah.

---

## 3. Alur Dashboard & Pembaruan Data (*Dashboard & LiveSync*)

### 3.1 Dashboard Operasional (`Dashboard.tsx` & `dashboardAdapter.ts`)

- **Trigger Masuk:** Pengguna `administrator`, `admin`, atau `finance` membuka `/` atau `/dashboard`. *(Kurir memakai `MessengerDashboardView` tersendiri di `/messenger/dashboard`).*
- **Data yang Digabungkan Secara Reaktif:** `useOrderStore()` (`activeOrders`, `archivedOrders`), `useFinanceStore()` (`invoices`, `kasKantorList`, `profitList`), serta listener `auditLog`.
- **Komponen Alur Informasi di Dashboard:**
  1. **3 Kartu KPI Operasional (`Dashboard.tsx:109–134`):** *Berkas Aktif* (dengan filter `"hari" | "minggu" | "bulan" | "tahun"`), *Total Client* (nama pelanggan unik dari order aktif + arsip), dan *Task Pending* (`currentStep <= 2` tanpa kurir atau `messengerTaskStatus === "Pending"`). *(Catatan: `financialKPIs` dihitung di baris 58–61 namun tidak dirender dalam 3 kartu statistik ini).*
  2. **Grafik Tren Profit & Order 6 Bulan (`AreaChart`) & Distribusi Layanan (`PieChart`)**: dihitung dari `getMonthlyTrend()` dan `getServiceDistribution()`.
  3. **Kalender Pengingat Operasional (`getCalendarReminders`):** Mengagregasi item pengingat tagihan belum lunas, penjemputan (Stage 2/3), dan pengantaran (Stage 7/8). Memilih tanggal pada kalender menyaring daftar pengingat hari tersebut.
  4. **Aktivitas Terbaru (`getRecentActivities`):** Mengambil 5 entri teratas `auditLog`.

### 3.2 Sinkronisasi Realtime & Lintas-Tab (`LiveSyncManager` di `src/app/utils/useLiveSync.tsx`)

- **Mekanisme Pemicu (`LiveSyncManager`):**
  - **Heartbeat Periodik:** Interval **45.000 ms** (`HEARTBEAT_INTERVAL_MS`, `useLiveSync.tsx:42`) saat `document.visibilityState === "visible"`. *(Catatan ketidaksesuaian teks UI: tooltip `LiveSyncBadge` di baris 512 masih tertulis `"Auto-sync setiap 8 dtk"`).*
  - **Tab Focus / Visibility Change:** Memicu `sync({ silent: true })` bila jarak sinkronisasi terakhir > **10.000 ms** (`MIN_FOCUS_SYNC_DELAY_MS`).
  - **Online / Offline Browser Event:** Event `offline`/`online` memanggil `GET /api/health/live`; jika hidup, memulihkan status `"connected"` dan menyinkronkan data.
  - **Cross-Tab Sync:** Event lokal `window` `'sun89_order_mutated'` mengirim payload ke tab lain lewat `BroadcastChannel("sun89_order_sync")` dan fallback `localStorage` (`"sun89_sync_pulse"`) dengan throttle 300 ms.
- **Eksekusi `sync()`:**
  - Membatalkan sinkronisasi bila `auth_token` tidak ada atau `getSessionAuthStatus()` berada di status `"unauthenticated"`, `"hydrating"`, atau `"forbidden"`.
  - Mencegah tumpang tindih request via `inFlightSync`.
  - Mengecek `/api/health/live`; bila gagal, mengubah status ke `"offline"` dan mempertahankan cache lokal.
  - Menyegarkan hanya store yang diizinkan (`orderStore`, `financeRepository`, serta master `pricingStore`/`estimationStore`/`serviceStore` yang dibatasi minimal 5 menit sekali kecuali saat manual reload atau remote pulse).

---

## 4. Alur Autentikasi & Portal Pelanggan Publik (`/api/v1/public`)

Berbeda dari staf internal, pelanggan memakai namespace `/api/v1/public` (atau `/api/public`) yang dilindungi `publicGeneralRateLimiter` (`300 req / 15 menit / IP`):

1. **Akses Tanpa Login (Guest / Anonim):**
   - Membaca katalog aktif (`GET /services`, `/samsat`, `/wilayah`, `/payment-methods`, `/pricing`).
   - Membuat order baru via `POST /orders` (`publicOrderRateLimiter`, maksimal 12 berkas via `multer.memoryStorage()`).
   - Melacak order via `GET /orders/tracking?nopol=...` dan `GET /orders/:orderNo/tracking?nopol=...` (`publicTrackingRateLimiter` + `mapInternalStageToPublicWorkflow` yang memetakan 8 tahap internal menjadi **6 milestone publik** dan menyembunyikan langkah internal seperti Stage 5 *Verifikasi Ulang* serta Stage 6 *Supervisi* sampai siap pengantaran).
2. **Registrasi & Login Akun Portal (`customer_accounts`):**
   - `POST /auth/register` (`loginRateLimiter`): memvalidasi nama, email, no. HP (`08...`), sandi >= 6 karakter, mencegah email ganda (`409`), menghubungkan/membuat data di `customers`, menautkan order lama berdasarkan nomor HP, dan menerbitkan JWT (`role: "customer"`).
   - `POST /auth/login` (`loginRateLimiter`): memverifikasi `status_akun === "AKTIF"` dan sandi di `customer_accounts`, memperbarui `last_login_at`, dan mengembalikan JWT `role: "customer"`. *(Catatan: berbeda dengan staf internal, `loginPublicCustomer` tidak memanggil reset rate limiter setelah login berhasil).*
   - Endpoint terproteksi pelanggan (`/customer/me`, `/customer/password`, `/customer/vehicles`, `/customer/orders`) divalidasi oleh `extractCustomerAuth()` yang memeriksa JWT dan `payload.role === "customer"`. *(Catatan: `extractCustomerAuth` tidak melakukan query ulang `status_akun` pada middleware, meskipun kueri profil membaca tabel `customer_accounts`).*

---

## 5. Exception Flows & Ketidaksesuaian Autentikasi / Sesi

| Kondisi Exception / Error | Kode & Sumber | Penanganan Sistem | Confidence |
|---|---|---|---|
| Password salah / email tidak terdaftar | `401 INVALID_CREDENTIALS` (`authService.ts:84`) | UI `Auth.tsx` menampilkan pesan error & dialog modal; IP tercatat pada `loginRateLimiter`. | **Confirmed** |
| Akun nonaktif / terhapus saat sesi aktif | `401 ACCOUNT_INACTIVE` / `REVOKED_IDENTITY` (`auth.ts:54–70`) | Request ditolak; API provider memicu event `'sun89_auth_unauthorized'` → `handleLogout()` otomatis. | **Confirmed** |
| Kurir login tanpa `employee_id` valid / karyawan nonaktif | `403 MESSENGER_NO_EMPLOYEE_ID` / `EMPLOYEE_INACTIVE` (`authService.ts:17–69`) | Login ditolak di backend sebelum token diterbitkan. | **Confirmed** |
| Terlalu banyak percobaan login | `429 TOO_MANY_REQUESTS` (`rateLimiter.ts`) | Mengembalikan header `Retry-After`; `loginRateLimiter` tetap aktif bahkan pada mode test. | **Confirmed** |
| Gagal memuat `/api/permissions` saat inisialisasi non-SVP | `hasHydrationFailedState = true` (`permissionStore.ts:598–608`) | Non-SVP dikunci *fail-closed* (tidak memakai matrix default lokal); `App.tsx:261` menghentikan boot store dan menampilkan layar akses ditolak / banner retry. | **Confirmed** |
| Role `admin` / `finance` membuka halaman tanpa hak `view` | `isAllowed === false` (`App.tsx:853–870`) | Halaman diblokir di UI (*Akses Ditolak*) sambil tetap memblokir API via `requirePermission` / `requireRoles` di backend. | **Confirmed** |
| Perpindahan rute saat formulir `isDirty` | `navigationGuard.isDirty === true` (`App.tsx:531, 664`) | Dialog konfirmasi *"Tinggalkan Halaman?"* menahan perpindahan hingga pengguna konfirmasi buang perubahan. | **Confirmed** |
| Drift Default Permission vs Backend (`permissionStore.ts` vs `defaultPermissions.ts`) | Frontend `admin.settings.manage: true`, `messenger.master-metode-pembayaran: view/manage true` vs Backend `false` | Setelah `initFromApi()` sukses, nilai server menimpa matriks non-SVP; namun drift memengaruhi perilaku sebelum sinkronisasi atau pembacaan fallback `DEFAULT_PERMISSIONS`. | **Confirmed** |

---

## 6. Ringkasan Evidence & Kepercayaan

- **Status Keseluruhan:** **Confirmed** — seluruh titik masuk, validasi token per-request, mekanisme RBAC *fail-closed*, *navigation guard*, `LiveSyncManager`, Dashboard, dan API portal pelanggan publik dapat ditelusuri baris per baris di kode sumber.
- **Keterbatasan Teridentifikasi:** Halaman UI Portal Pelanggan Eksternal (frontend publik terpisah, bila ada di repositori lain) tidak berada di folder `src/` repositori ini; yang terkonfirmasi di repositori ini adalah **API Backend Portal Pelanggan** (`publicRoutes.ts` & `publicController.ts`).

# Chapter 14: Order Management Workflow (Stages 1–8) {#ch-14}

<div class="source-trace">Primary Source: docs/technical-documentation/14-ORDER-WORKFLOW.md</div>


## 1. Gambaran Umum Siklus Hidup Order (8 Tahap Kanonikal)

Tahapan order didefinisikan pada `STAGES` (`src/domain/order/types.ts:457–468`), `trackingSteps` (`OrderTracking.tsx:142–151`), dan `STAGE_NAME_TO_KEY` (`server/src/middleware/auth.ts:195–216, 310–320`):

| Step | `StageName` Kanonikal | Tampilan UI / Alias Backend | Aktor Utama | Keterangan Transisi |
|---|---|---|---|---|
| **1** | `Verifikasi` | Verifikasi Order Baru | `admin`, `administrator` *(serta `finance` hanya untuk `verify-payment`)* | Order baru masuk via `BuatOrder` (`LOKET_ADMIN`) atau web publik (`CUSTOMER_WEB`). Jika `metodeLayanan === "Datang Langsung"`, order langsung dibuat di **Step 3**. |
| **2** | `Penjadwalan` | Penjadwalan Penjemputan | `admin`, `administrator` + `messenger` (`Jemput Dokumen`) | **Dilewati otomatis** untuk `Datang Langsung`. Menugaskan kurir untuk `Jemput Dokumen` sebelum lanjut ke Step 3. |
| **3** | `Verifikasi Dokumen` | `Verifikasi Fisik` *(alias di `auth.ts:201`)* | `admin`, `administrator` | Pemeriksaan kelengkapan berkas fisik masuk (`BEFORE`). Wajib `documentsVerified = true` untuk masuk Step 4. |
| **4** | `Proses Samsat` | Proses Samsat + Jemput Hasil Samsat | `admin`, `administrator`, `messenger` | Terdiri dari 2 sub-siklus lapangan: pengerjaan komponen Samsat lalu tugas **`Jemput Hasil Samsat`**. |
| **5** | `Verifikasi Ulang` | Verifikasi Ulang Biaya & Dokumen | `admin`, `administrator` | Pemeriksaan dokumen hasil (`AFTER`) via `approve-documents` (`stage: 5`) dan rekonsiliasi biaya riil via `verify-cost`. |
| **6** | `Supervisi` | Supervisi & Review SPV | **Eksklusif `administrator` (SVP)** | Review akhir SVP (`approve-documents` stage 6) & persetujuan otomatis pending `order_cost_revisions`. `admin` hanya boleh mendorong order dari Stage 5 masuk antrean Stage 6. |
| **7** | `Pengantaran` | Pengantaran Dokumen | `admin`, `administrator` + `messenger` (`Pengantaran Dokumen`) | Kurir mengantar dokumen hasil ke pelanggan (`deliveryStatus = "Dokumen Diserahkan"`). |
| **8** | `Dokumen Telah Diterima` | `Pengurusan Selesai` (`OrderTracking.tsx:150`) / `Selesai` | `admin`, `administrator` | Tahap operasional terminal sebelum diarsipkan menjadi `Selesai (Arsip)` (`is_archived = 1`). |

---

## 2. Alur Pembuatan Order (*Order Creation & Validation*)

### 2.1 Formulir Frontend 2 Langkah (`BuatOrder.tsx`)

1. **Langkah 1 — Data Klien, Kendaraan, Layanan, Pajak & Alamat (`BuatOrder.tsx:1082–1120`):**
   - `validateStep1Fields()` mewajibkan: `customer`, `nomorHP` (`>= 9` digit), `layanan`, `plateNumber`, `wilayahSamsatTujuan` (jika `layanan.includes("Mutasi")`), `jemputDetail` (jika `metodeLayanan === "Antar Jemput"`), dan tanggal `pkbBerlakuSd` valid (`1900 <= tahun <= 2100`).
2. **Langkah 2 — Persyaratan Dokumen & Skema Pembayaran (`BuatOrder.tsx:1149–1219`):**
   - Menampilkan checklist persyaratan layanan (*read-only* dari `serviceStore` / `serviceRequirementsSnapshot`).
   - Jika `tipePembayaran === "Bayar di Awal"`: mewajibkan `metodePembayaran` aktif dan `nominalDibayarAwal > 0`.
3. **Konfirmasi & Idempotent Submit (`BuatOrder.tsx:1222–1432`, `orderStore.ts:657–733`, `apiOrderProvider.ts:604–710`):**
   - Menekan Submit membuka modal konfirmasi, lalu mengunci pengiriman via `isSubmittingRef` dan menghasilkan `clientRequestId` berbasis *signature payload* (dipakai ulang jika retry).
   - `apiOrderProvider.ts:615–620` menghapus nilai `noInvoice` / `payment.invoiceNo` sisi klien dan mengirim `POST /api/orders` dengan header `X-Idempotency-Key`.
   - Jika API gagal, `apiOrderProvider.ts:685–709` dan `orderStore.ts:727–732` membatalkan entri order & invoice optimistis dari state (*anti-ghost cleanup*).

### 2.2 Validasi & Persistensi Backend (`orderRoutes.ts:105–112`, `orderService.ts:473–1323`)

1. **Middleware Auth & Validasi:** `requireRoles("administrator", "admin")` + `requirePermission("buat-order", "manage")` + `validateOrderCreatePayload` (`validation.ts:47–112`):
   - `normalizeOrderPayload()` menolak alias field yang bentrok (`400 CONFLICTING_ALIASES`).
   - `validateOrderPricingSanity()` (`pricingSanityCheck.ts:62–212`) mewajibkan `totalBiaya > 0` (`400 INVALID_PRICING`) serta komponen biaya `>= 0`. *(Catatan: batas bawah `totalBiaya < pkb * 0.9` maupun `MIN_OFFICE_FEE = 20.000` hanya menghasilkan `warningMessage` non-blocking).*
2. **Proteksi Idempotensi (`orderService.ts:488–594, 1268–1295, 1309–1317`):**
   - Membentuk kunci ter-scope `CREATE_ORDER::<key>` (mendukung baca balik kunci lama tanpa prefix).
   - Memverifikasi kepemilikan `user_id` (`403 IDEMPOTENCY_USER_MISMATCH` / `IDEMPOTENCY_OWNERSHIP_UNVERIFIABLE`) dan mencocokkan hash SHA-256 `buildCanonicalOrderPayload()` (`422 IDEMPOTENCY_CONFLICT` jika payload berubah pada key sama).
   - Menandai baris reservasi `IN_PROGRESS` (permintaan kembar konkuren menunggu hingga 3 detik); membersihkan baris `IN_PROGRESS` jika gagal. Error `SQLITE_BUSY` dipetakan ke `503 SERVICE_UNAVAILABLE`.
3. **Validasi Master Data & Snapshotting (`orderService.ts:696–1119`):**
   - Memastikan layanan ada & `status_aktif === 1` (`400 INVALID_SERVICE` / `SERVICE_INACTIVE`), membekukan `serviceRequirementsSnapshot`.
   - Memastikan `samsatAsalId` & `samsatTujuanId` (untuk mutasi/`memerlukan_samsat_tujuan === 1`) aktif (`400 INVALID_SAMSAT` / `SAMSAT_INACTIVE`).
   - Untuk metode non-tunai/non-deferred, memvalidasi status aktif di `payment_methods` (`400 PAYMENT_METHOD_INACTIVE` / `INVALID_PAYMENT_METHOD`).
   - Jika terdapat uang muka awal (`Bayar di Awal`), membekukan `paymentMethodSnapshot` JSON dan menerbitkan `payment_id` kanonikal.
4. **Penomoran Otoritatif & Penyimpanan Transaksional (`orderService.ts:1121–1300`):**
   - Di dalam `runInTransaction` (`BEGIN IMMEDIATE`), menghasilkan `ORD-MMYY-NNN` dan `INV-MMYY-NNN` secara monotonik, menyimpan baris `orders` + `finance_invoices` (`costVerificationStatus`: `"DEFINITIVE"` | `"PENDING_VERIFICATION"` | `"VERIFIED"`, `isDraftEstimate: isPartialEstimateOrder`).
   - Jika `metodeLayanan === "Datang Langsung"`, order langsung diset ke Step 3 (`Verifikasi Dokumen`, `pickupCompleted: true`, `isScheduled: true`) dan mencatat transisi awal `1 -> 3` di `order_status_history`.

---

## 3. Progresi Tahap, Prasyarat & Mekanisme Rollback

### 3.1 Transisi Maju (`POST /api/orders/:orderNo/advance`, `orderService.ts:2060–2356`)

- **Aturan Global (`L2077–2132`):**
  - Ditolak bila order sudah dibatalkan (`400 ORDER_CANCELLED`), sudah diarsipkan (`400 ORDER_ARCHIVED`), atau sudah pada Step 8 (`400 INVALID_STAGE_TRANSITION`).
  - Target mundur (`targetStep < currentStep`) ditolak pada `/advance` (wajib memakai `/rollback`).
  - Wajib berurutan `targetStep === currentStep + 1`, **kecuali** jalur `Datang Langsung` (`currentStep === 1 && targetStep === 3 && isDatangLangsung`).
- **Prasyarat Per Tahap (Diverifikasi di Database):**
  1. **Stage 1 → Stage 2 *(atau Stage 3 jika `Datang Langsung`)* (`L2135–2144`):** Wajib `stage1Verified || isVerified` (`400 ORDER_NOT_VERIFIED`). Aktor terlebih dahulu memanggil `POST /api/orders/:orderNo/verify` (`verifyOrder`, `L1957–2050`, melempar `409 ALREADY_VERIFIED` jika sudah diverifikasi). Di UI (`OrderTracking.tsx:1050–1099`), tombol verifikasi Stage 1 untuk skema `Bayar di Awal` yang belum terverifikasi otomatis memanggil `verifyPaymentAsync()` terlebih dahulu sebelum `verifyOrderAsync()`.
  2. **Stage 2 → Stage 3 (`L2154–2170`):** Wajib `isDatangLangsung || pickupCompleted || messengerTaskStatus === "Dokumen Sudah Tersedia"` **dan** kurir penjemputan telah ditugaskan (`400 PREREQUISITE_NOT_MET`).
  3. **Stage 3 → Stage 4 (`L2173–2184`):** Wajib `documentsVerified === true` (`400 PREREQUISITE_NOT_MET`).
  4. **Stage 4 → Stage 5 (`L2187–2203`):**
     - `validateSamsatCompletion(existing)` (`L149–228`): seluruh komponen di `samsatProcesses` + `messengerComponentProgress` wajib berstatus `COMPLETED` / `Selesai` (`400 SAMSAT_COMPONENTS_INCOMPLETE`; daftar komponen kosong diizinkan).
     - Wajib `samsatPickupStatus === "Dokumen Samsat Diterima di Kantor"` (`400 PREREQUISITE_NOT_MET`).
  5. **Stage 5 → Stage 6 (`L2207–2236`):**
     - Wajib `documentApproval?.stage5Verified` melalui `POST /:orderNo/approve-documents` (`stage: 5`, `400 DOCUMENTS_NOT_VERIFIED`).
     - Wajib `stage5CostVerified || costCompletenessStatus === "VERIFIED" || (costVerifiedAt && costVerifiedBy)` melalui `POST /:orderNo/verify-cost` (`400 COST_NOT_VERIFIED`).
     - Penjaga UI tambahan (`OrderTracking.tsx:2256–2270`): memblokir lanjut jika `stage5DirtyOrders[orderNo] === true` (*"Perlu Simpan Ulang"*).
  6. **Stage 6 → Stage 7 (`L2147–2151, 2281–2299`):**
     - Wajib peran **`administrator`** (`403 FORBIDDEN` untuk `admin`).
     - Wajib `documentApproval?.stage6Approved || approvedBySpv` (`400 DOCUMENTS_NOT_APPROVED`).
     - Menyetujui seluruh revisi biaya pending secara atomik lewat `dbOrderCostRevisionRepository.approvePendingRevisions`.
  7. **Stage 7 → Stage 8 (`L2302–2313`):**
     - Wajib `deliveryStatus === "Dokumen Diserahkan" || isReceived` (`400 PREREQUISITE_NOT_MET`). Foto serah terima bersifat opsional.

### 3.2 Perlindungan Field Terlarang (*Protected Field Guards*)

- Baik `PUT /api/orders/:orderNo` (`validateOrderUpdatePayload` → `assertNoProtectedFieldViolations`, `aliasNormalizer.ts:136–300`) maupun `POST /api/orders/:orderNo/advance` (`validateStageTransitionPayload`, `validation.ts:244–288`) menolak payload yang mencoba memanipulasi field siklus hidup, aktor verifikasi, status pembayaran/invoice, atau snapshot secara langsung dengan **`403 PROTECTED_FIELD_VIOLATION`**. `advanceOrder` (`L2240–2278`) juga men-strip field Stage 6 SVP kecuali pemanggil adalah `administrator`.

### 3.3 Transisi Mundur / Rollback (`POST /api/orders/:orderNo/rollback`, `orderService.ts:2358–2570`)

- **Otorisasi:** `messenger` & `finance` ditolak (`403`). Jika `currentStep >= 6` (atau `stage6Approved === true`) dan `targetStep <= 6`, **hanya `administrator` (SVP)** yang diizinkan (`auth.ts:325–339`).
- **Dampak Reset Berjenjang (`orderService.ts:2407–2496`):**
  - `targetStep <= 6`: mencabut `stage6Approved`, `approvedBySpv`, `spvApprovedAt`, `spvName`, serta mereset flag pengantaran Stage 7 (`isDeliveryScheduled: false`, `deliveryStartedAt: null`, `deliveryStatus: null`).
  - `targetStep <= 5`: mencabut `stage5Verified`, `documentsVerified: false`, `isVerified: false`, `stage5CostVerified: false`.
  - `targetStep === 1`: membersihkan seluruh flag `stage1Verified*` / `verified*`.
  - `targetStep <= 7`: mereset `isReceived: false`, `tanggalDiterima: null`, `receiverName: null`.
  - `targetStep <= 4`: menaikkan `samsatCycle` (`nextCycle`), mengembalikan `samsatStatus` dari `"Selesai"` ke `"Sedang Proses Samsat"`, mereset `samsatPickupStatus` ke `"Belum Dijadwal"`, membersihkan kurir penjemput hasil, serta menandai `taskAcceptance["Jemput Hasil Samsat"]` menjadi **`"SUPERSEDED"`** (`isLocked: true`) untuk isolasi siklus.
- **Pelestarian Finansial (`L2517–2540`):** Rollback operasional **tidak pernah menghapus** riwayat pembayaran tercatat pada `finance_invoices`; bila `billingStatus` sempat `"COMPLETED"`, status dipulihkan ke `"ACTIVE"`.

---

## 4. Perbedaan Alur Admin vs. SPV (`administrator`)

| Aktivitas Operasional | `admin` | `administrator` (SVP) | Evidence |
|---|---|---|---|
| Buat Order, Verifikasi Stage 1–3, Penjadwalan, Stage 4, Stage 5 (`approve-documents` 5, `verify-cost`), Stage 7–8 | Ya *(sesuai `role_permissions`)* | Ya *(permanen penuh)* | `defaultPermissions.ts`, `auth.ts` |
| Mendorong Stage 5 → masuk antrean Stage 6 | **Ya** *(pengecualian `isValidStage5ToSupervisiSubmission`)* | Ya | `auth.ts:399–400` |
| Approve dokumen Stage 6 (`stage: 6`), aksi di dalam Stage 6, & Stage 6 → Stage 7 | **Diblokir (`403`)** *(permanen)* | **Ya (Eksklusif)** | `auth.ts:372–412`, `orderController.ts:224` |
| Rollback melewati Stage 6 (`currentStep >= 6` ke `<= 6`) | **Diblokir (`403`)** | **Ya (Eksklusif)** | `auth.ts:325–339` |
| Takeover tugas kurir (`pickup`, `samsat`, `samsat-pickup`, `delivery`) & recovery `Terkendala` | Ya | Ya | `orderRoutes.ts:247,363`, `MessengerTask.tsx` |
| Arsip Stage 8, soft-delete arsip, & hard-delete order | Ya *(sesuai izin `order-history` / `order-menu`)* | Ya | `orderRoutes.ts:147–186` |
| **Permanent Erasure** akun staf / retry file deletion jobs | **Diblokir (`403`)** | **Ya (Eksklusif)** | `userRoutes.ts:97–121`, `permanentErasureService.ts` |

---

## 5. Kondisi Data Kurang, Pending & Revisi Biaya Stage 4–6

### 5.1 Estimasi Biaya Parsial (`PARTIAL_ESTIMATE` & Pending Verification)

- Ketika salah satu item tarif Samsat belum dikonfigurasi untuk kantor Samsat tujuan/asal (`dbOrderRepository.ts:18–76`, `orderService.ts:1205–1253`), order ditandai `costCompletenessStatus: "PARTIAL_ESTIMATE"`, `isCostVerified: false`, serta invoice ditandai `isDraftEstimate: true` dan `costVerificationStatus: "PENDING_VERIFICATION"`.
- Status ini diselesaikan pada Stage 5 melalui `POST /api/orders/:orderNo/verify-cost` (`verifyOrderCost`, `orderService.ts:4790–5005`) sebelum order dapat dikirim ke Stage 6.

### 5.2 Revisi Biaya Lintas Lapisan (`order_cost_revisions`)

- **Pencatatan (`server/src/services/costRevisionTracker.ts`):**
  - Saat `PUT /api/orders/:orderNo` (`recordUpdateOrderCostRevisions`, L75–201): mencatat perubahan harga pada `messengerComponentProgress` (`sourceLayer: "MESSENGER"` bila dilakukan kurir, else `"ADMIN"`) dan `customCostItems`.
  - Saat `POST /api/orders/:orderNo/verify-cost` (`recordStage5VerificationRevisions`, L203–407): mencatat perubahan komponen standar (`finalPkb`, `finalSwdkllj`, `finalDendaSwdkllj`, `finalBiayaJasa`, `finalBiayaAntarJemput`, `finalBiayaLainnya`) dan `itemReconciliations` (`sourceLayer: "ADMIN"`, `stage: 5`).
  - Mengabaikan simpan bernominal `Rp 0` jika harga sebelumnya juga `null` / `<= 0` (L116) dan men-deduplikasi revisi identik berturut-turut untuk `sourceLayer` yang sama.
  - Setiap revisi baru berstatus **`"MENUNGGU_PERSETUJUAN"`**.
- **Tampilan UI & Persetujuan (`src/domain/order/costRevisions.ts`, `CostItemRevisionInfo.tsx`):**
  - `CostItemRevisionInfo` hanya muncul ketika `buildCostItemChangeSummary()` mendeteksi perubahan (`summary.hasChange === true`) dan mengabaikan item `Rp 0` yang belum disetujui.
  - Seluruh revisi pending berstatus `"MENUNGGU_PERSETUJUAN"` otomatis berubah menjadi **`"DISETUJUI"`** saat SVP melakukan approve dokumen Stage 6 atau advance Stage 6 → Stage 7 (`dbOrderCostRevisionRepository.ts:124–171`, `orderService.ts:2293, 2631`).

---

## 6. Alur Koreksi & Pembatalan Order (`orderCorrectionService` & `cancelOrder`)

### 6.1 Pembatalan Order (`POST /api/orders/:orderNo/cancel`, `orderService.ts:2784–2864`)
- Dapat dipicu oleh `administrator`, `admin`, `finance` dengan izin `manage` pada `order-menu` atau `order-tracking`.
- Mengubah stage ke status dibatalkan, menyinkronkan invoice terkait (atau memicu penanganan refund bila tidak dijalankan dengan `{ skipRefundPending: true }`).

### 6.2 Koreksi Order / Duplikat (`orderCorrectionRoutes.ts`, `orderCorrectionService.ts`)
1. **Pengajuan (`POST /api/orders/:orderNo/request-correction` → `requestCorrection`, L40–120):**
   - Diizinkan untuk `administrator`, `admin`, `finance`. Menolak order yang tidak ada (`404`), sudah dibatalkan (`400 ORDER_ALREADY_CANCELLED`), atau sudah memiliki pengajuan berstatus `"Diajukan"` (`400 DUPLICATE_CORRECTION_REQUEST`).
   - Menyimpan entri di `order_corrections` (`status: "Diajukan"`), **tanpa** langsung mengubah order atau pembayaran.
2. **Review Keputusan (`POST /api/order-corrections/:id/review` → `reviewCorrection`, L126–281):**
   - **Khusus `administrator` dan `admin`** (`403 FORBIDDEN` bagi `finance`/`messenger`).
   - Keputusan `"reject"` mengubah status koreksi menjadi `"Ditolak"`.
   - Keputusan `"approve"` mengeksekusi transaksi atomik (`BEGIN IMMEDIATE`):
     1. Memanggil `orderService.cancelOrder(orderNo, ..., { skipRefundPending: true })`.
     2. Mem-void seluruh `invoice_payments` non-void via `financeService.voidInvoicePayment(..., { allowCancelledOrderCorrection: true })`.
     3. Memperbarui `finance_invoices` ke `status: "CANCELLED"`, `billingStatus: "CANCELLED"`, `dibayar: 0`, `sisa: 0`, `overpayment: 0`, `refundStatus: "NONE"`.
     4. Menyelaraskan field pembayaran pada `orders` dan mengubah `order_corrections.status = "Disetujui"`.

> **Catatan Diskrepansi UI vs Backend:** Seluruh endpoint koreksi (`POST /api/orders/:orderNo/request-correction`, `GET /api/order-corrections`, `POST /api/order-corrections/:id/review`) terimplementasi lengkap di backend, namun hasil inspeksi statis menunjukkan **belum ada komponen UI di `src/` yang memanggil endpoint ini**.

---

## 7. Arsip, Soft-Delete, Hard Delete & Ketiadaan Restore (`OrderHistory.tsx`)

- **Arsip (`POST /api/orders/:orderNo/archive`, `orderService.ts:2689–2742`):**
  - Hanya sah bila order berada pada **Step 8 (`Dokumen Telah Diterima`)** dan belum dibatalkan/dihapus (`400 INVALID_ARCHIVE_STAGE`). Mengubah `is_archived = 1`, `currentStageName = "Selesai (Arsip)"`. Idempoten bila sudah `is_archived = 1`.
- **Ketiadaan Fitur Unarchive / Restore (`Unknown / Not Found`):**
  - Tidak ada endpoint maupun fungsi di `orderRoutes.ts`, `orderService.ts`, `dbOrderRepository.ts`, atau `OrderHistory.tsx` untuk mengembalikan order yang sudah berstatus `is_archived = 1` menjadi order aktif kembali (`rollbackOrder` juga menolak `400 ORDER_ARCHIVED`).
- **Hapus dari Rekap (`DELETE /api/orders/:orderNo/archive` & `DELETE /api/orders/archive/clear-all`, `OrderHistory.tsx:973–1066`):**
  - Melakukan **soft-delete** `is_archived = 2` pada tabel `orders` sehingga tersembunyi dari UI *Rekap Order* namun tetap mempertahankan data invoice/pembayaran pada *Data Penjualan* (`financeStore.preserveOrderInContractDataset`).
- **Hard Delete Order (`DELETE /api/orders/:orderNo`, `dbOrderRepository.ts:893–957`):**
  - Menghapus fisik baris pada `invoice_payments`, `finance_invoices`, `order_documents`, `order_status_history`, `order_timeline_processes`, `order_messenger_tasks`, `pengeluaran`, dan `orders`, serta mengosongkan (`NULL`) kolom `kas_kantor.order_no`.
  - *(Berbeda dengan `permanentDeleteService.ts` untuk mutasi kas/reimbursement dan `permanentErasureService.ts` untuk penghapusan PII akun karyawan/staf yang khusus `administrator`).*

---

## 8. Matriks Transisi Stage & Diagram Alur Order

### 8.1 Matriks Transisi State Order

| State Awal | Trigger | Kondisi / Prasyarat Utama | State Berikutnya | Aktor | Evidence |
|---|---|---|---|---|---|
| *(Baru)* | `POST /api/orders` (`Antar Jemput`) | Payload & master data valid; idempotency aman | Step 1 (`Verifikasi`) | `admin`, `administrator` *(atau Web Publik)* | `orderService.ts:473`, `publicController.ts:330` |
| *(Baru)* | `POST /api/orders` (`Datang Langsung`) | `metodeLayanan === "Datang Langsung"` | Step 3 (`Verifikasi Dokumen`) | `admin`, `administrator` *(atau Web Publik)* | `BuatOrder.tsx`, `orderService.ts:1121` |
| Step 1 (`Verifikasi`) | `POST /:orderNo/verify` | Belum terverifikasi (`409` jika sudah) | Step 1 (`stage1Verified: true`) | `admin`, `administrator` | `orderService.ts:1957–2050` |
| Step 1 (`stage1Verified`) | `POST /:orderNo/advance` | `Antar Jemput` | Step 2 (`Penjadwalan`) | `admin`, `administrator` | `orderService.ts:2135–2144` |
| Step 1 (`stage1Verified`) | `POST /:orderNo/advance` | `Datang Langsung` (`targetStep === 3`) | Step 3 (`Verifikasi Dokumen`) | `admin`, `administrator` | `orderService.ts:2125–2127` |
| Step 2 (`Penjadwalan`) | `POST /:orderNo/advance` | `pickupCompleted` / `"Dokumen Sudah Tersedia"` + kurir valid | Step 3 (`Verifikasi Dokumen`) | `admin`, `administrator` | `orderService.ts:2154–2170` |
| Step 3 (`Verifikasi Dokumen`) | `POST /:orderNo/advance` | `documentsVerified === true` | Step 4 (`Proses Samsat`) | `admin`, `administrator` | `orderService.ts:2173–2184` |
| Step 4 (`Proses Samsat`) | `POST /:orderNo/advance` | Semua komponen `COMPLETED` + `samsatPickupStatus === "Dokumen Samsat Diterima di Kantor"` | Step 5 (`Verifikasi Ulang`) | `admin`, `administrator` | `orderService.ts:2187–2203` |
| Step 5 (`Verifikasi Ulang`) | `POST /:orderNo/advance` | `stage5Verified` (`approve-documents`) + `stage5CostVerified` (`verify-cost`) | Step 6 (`Supervisi`) | `admin`, `administrator` | `orderService.ts:2207–2236`, `auth.ts:399` |
| Step 6 (`Supervisi`) | `POST /:orderNo/advance` | `stage6Approved` (`approve-documents` stage 6) | Step 7 (`Pengantaran`) | **`administrator` (SVP) only** | `orderService.ts:2147, 2281` |
| Step 7 (`Pengantaran`) | `POST /:orderNo/advance` | `deliveryStatus === "Dokumen Diserahkan"` / `isReceived` | Step 8 (`Dokumen Telah Diterima`) | `admin`, `administrator` | `orderService.ts:2302–2313` |
| Step 8 | `POST /:orderNo/archive` | `currentStep === 8`, belum batal/hapus | `Selesai (Arsip)` (`is_archived=1`) | `admin`, `administrator` | `orderService.ts:2689–2742` |
| Step 2–8 | `POST /:orderNo/rollback` | Belum diarsipkan; jika dari `>=6` ke `<=6` wajib `administrator` | `targetStep` (`1..7`) | `admin` *(max 5→1 / 7→7)* / `administrator` *(semua)* | `orderService.ts:2358`, `auth.ts:325` |
| Step 1–8 *(aktif)* | `POST /:orderNo/cancel` atau `reviewCorrection("approve")` | Belum dibatalkan | Dibatalkan (`CANCELLED`) | `admin`, `administrator`, `finance` *(cancel)*; `admin`/`administrator` *(review koreksi)* | `orderService.ts:2784`, `orderCorrectionService.ts:126` |

### 8.2 Diagram Alur Siklus Hidup Order (Mermaid)

<!-- DIAGRAM: D-14-01 | Diagram Alur Siklus Hidup Order (Mermaid) (Source: 14-ORDER-WORKFLOW.md) -->


---

## 9. Ringkasan Evidence & Kepercayaan

- **Status Keseluruhan:** **Confirmed** — seluruh endpoint, prasyarat transisi, rollback, proteksi field, pelacakan revisi biaya, dan alur arsip/hapus terverifikasi di source code.
- **Diskrepansi Kunci yang Tercatat:**
  1. Fitur koreksi order (`order_corrections`) sudah lengkap di backend, tetapi belum memiliki komponen UI pemanggil di `src/`.
  2. Tidak terdapat fitur/endpoint *unarchive* untuk mengembalikan order yang sudah berstatus `is_archived = 1`.
  3. Di UI (`BuatOrder` & `OrderTracking`), batas bawah estimasi `totalBiaya` vs `pkb * 0.9` bersifat *warning non-blocking* di backend (`pricingSanityCheck.ts`), bukan blokir keras.

# Chapter 15: Messenger Workflow & Reimbursement {#ch-15}

<div class="source-trace">Primary Source: docs/technical-documentation/15-MESSENGER-WORKFLOW.md</div>


## 1. Arsitektur Sumber Data: `orders.data_json` vs. Tabel `messenger_tasks`

Hasil inspeksi membuktikan fakta arsitektural penting mengenai bagaimana tugas kurir bekerja di runtime aktual:

1. **Sumber Kebenaran Operasional Tugas (`orders.data_json` + `OrderService`):**
   - Seluruh tugas kurir (`Jemput Dokumen`, `Proses Samsat`, `Jemput Hasil Samsat`, `Pengantaran Dokumen`) **diturunkan secara dinamis dari baris tabel `orders` (`orders.data_json`)**, bukan dari tabel relasional `messenger_tasks`.
   - **Di Backend:** `MessengerService.getMyTasks()` (`server/src/services/messengerService.ts:1180–1254`) membaca `dbOrderRepository.getActiveOrders()`, menyaring tugas milik kurir + tugas *open pool* (`isOrderEligibleForMessengerOpenPool`, `L1122–1173`), dan men-strip nilai `biayaJasa`/`finalBiayaJasa` menjadi `0` sebelum dikirim ke kurir. Riwayat tugas kurir (`getAllCompletedTasksInternal`, `L897–1091`) juga ditarik dari `orders` aktif & arsip. Seluruh mutasi tugas dieksekusi di `OrderService` (`orderService.ts:2955–5495`).
   - **Di Frontend:** Saat peran adalah `"messenger"`, `apiOrderProvider` memanggil `GET /api/messenger/my-tasks` (`apiOrderProvider.ts:232–265`), lalu `messengerTaskAdapter.ts` (`deriveSingleTaskFromOrder`, `deriveMessengerTasksFromOrders`, `getMessengerTasksForEmployee`, `getAvailableUnassignedTasks`) membentuk daftar tugas.
2. **Tabel SQLite `messenger_tasks` & `order_messenger_tasks` (Tidak Dipakai Runtime Operasional):**
   - Tabel `messenger_tasks` terdefinisi di `schema.ts:776–791`, namun **tidak ada service/controller/repository operasional yang membaca atau menulisnya** (hanya dipakai saat synthetic seed, `transactionResetService.ts`, dan `permanentErasureService.ts`). `dbOrderRepository.hardDeleteOrder()` (`dbOrderRepository.ts:936`) juga melakukan cleanup `DELETE FROM order_messenger_tasks` dalam blok `try/catch` walau tabelnya tidak ada di `schema.ts`.
3. **Tabel Khusus Reimbursement & Kas Kurir (`Confirmed Active`):**
   - Klaim biaya operasional kurir menggunakan tabel SQLite `messenger_reimbursements` dan `kas_messenger` melalui `dbMessengerRepository.ts` dan `messengerService.ts`.

---

## 2. Permukaan UI & Pemisahan Workspace Kurir vs. Monitoring Admin

- **Workspace Khusus Kurir (`src/app/components/messenger/MessengerWorkspace.tsx`, `App.tsx:460–503`):**
  - Antarmuka *mobile-first* terisolasi tanpa sidebar admin.
  - Terdiri dari header atas (`HeaderReloadButton`, Dashboard `MessengerDashboardView`, Settings, Profile `MessengerProfileView`) dan **4 tab navigasi bawah** (disembunyikan otomatis saat membuka detail penuh Samsat atau Jemput Hasil, `L260`):
    1. **`daftar-tugas`** → `MessengerPoolTasksView.tsx` (tugas ditugaskan langsung & kolam terbuka).
    2. **`antar-jemput`** → `MessengerDeliveryPickupView.tsx` + `MessengerMobileTaskDetail.tsx` + `MessengerJemputHasilDetailView.tsx`.
    3. **`samsat`** → `MessengerSamsatView.tsx` (daftar & detail eksekusi proses Samsat).
    4. **`reimbursement`** → `MessengerReimbursementView.tsx` (pengajuan & riwayat klaim biaya kurir).
- **Monitoring & Kendali Admin/SVP (`MessengerTask.tsx` & `MessengerHistory.tsx`):**
  - Admin/SVP melihat seluruh tugas lapangan dari `MessengerTask.tsx` (`/messenger/tasks`) untuk melakukan penugasan (*Assign*), penugasan ulang (*Reassign*), dan pengambilalihan (*Takeover*), serta meninjau riwayat per kurir di `MessengerHistory.tsx` (`/messenger/history`).

---

## 3. Jenis Tugas, Enum Status & Aturan Penerimaan

### 3.1 Empat Jenis Tugas Kurir (`MessengerTaskType`, `src/domain/messenger/types.ts:8`)

| Jenis Tugas | Tahap Order Terkait | Kondisi Kemunculan di Adapter / Pool |
|---|---|---|
| **`Jemput Dokumen`** | Step 2 (`Penjadwalan`) | Order `Antar Jemput` belum selesai penjemputan (`!pickupCompleted`). |
| **`Proses Samsat`** | Step 4 (`Proses Samsat`) | Order di Step 4 dengan `samsatStatus !== "Selesai"`. |
| **`Jemput Hasil Samsat`** | Step 4 (`Proses Samsat`) | Muncul otomatis segera setelah `samsatStatus === "Selesai"` untuk mengantar hasil dari Samsat kembali ke kantor. |
| **`Pengantaran Dokumen`** | Step 7 (`Pengantaran`) | Order di Step 7 menunggu/sedang diantar ke pelanggan. |

### 3.2 Status Acceptance, Siklus Tugas & Komponen Samsat

- **Acceptance Status (`order.taskAcceptance[taskType]`, `types.ts:11`):** `"PENDING" | "ACCEPTED" | "DECLINED" | "SUPERSEDED"` (plus `"COMPLETED"` saat tugas selesai).
  - Penugasan baru / release ke pool → `PENDING` (`isLocked: false`).
  - Kurir klik Terima/Ambil → `ACCEPTED` (`isLocked: true`; untuk `Jemput Hasil Samsat`, otomatis mengubah `samsatPickupStatus = "Sedang Jemput Dokumen Samsat"`).
  - Kurir klik Tolak → `DECLINED` (`isLocked: false`, menghapus ID/nama kurir dari order sehingga kembali ke pool).
  - Rollback Stage ke `<= Step 4` → menandai `Jemput Hasil Samsat` sebagai **`SUPERSEDED`** (`isLocked: true`) demi isolasi siklus (`orderService.ts:2479–2491`).
- **Task Lifecycle Status (`TaskLifecycleStatus`, `types.ts:14–21`):** `MENUNGGU_PENUGASAN` → `MENUNGGU_DITERIMA` → `DITERIMA` → `SEDANG_DIKERJAKAN` → `SELESAI` / `DIBATALKAN`. *(Catatan: nilai `MENUNGGU_TAHAPAN_BERIKUTNYA` didefinisikan di union type baris 19, namun tidak pernah dihasilkan oleh `deriveSingleTaskFromOrder`).*
- **Canonical Status Code (`MessengerTaskStatusCode`, `types.ts:24–29`):** `NOT_STARTED` / `READY` → `IN_PROGRESS` → `WAITING` (`"Pending"`, wajib `waitingReason`) → `COMPLETED`.
  - Endpoint generik `POST|PATCH /api/orders/:orderNo/tasks/:taskType/status` secara ketat **memblokir** loncat ke status terminal (`SELESAI`, `COMPLETED`, `DOKUMEN_SUDAH_TERSEDIA`, `DOKUMEN_DISERAHKAN`, `DOKUMEN_SAMSAT_DITERIMA_DI_KANTOR`, `DIBATALKAN`, `CANCELLED` → `400 INVALID_STATUS_TRANSITION`, `orderService.ts:5267–5305`). Penyelesaian wajib melalui endpoint `/pickup/complete`, `/samsat/complete`, `/samsat-pickup/complete`, atau `/delivery/complete`.
- **Samsat Component Status (`MessengerComponentStatus`, `types.ts:41–46`):** `NOT_STARTED` | `IN_PROGRESS` | `WAITING` *(wajib memilih `SAMSAT_WAITING_REASONS` lewat `MessengerWaitingReasonDialog.tsx`)* | `COMPLETED` | `NOT_REQUIRED`.

---

## 4. Alur Kerja Terpisah per Sub-Domain Messenger

### 4.1 Daftar Tugas (*Pool & Direct Assignment* — `MessengerPoolTasksView.tsx`)

1. Menggabungkan tugas langsung yang menunggu penerimaan (`directPendingTasks`) dan tugas tanpa kurir di kolam terbuka (`openAvailableTasks`), dengan filter chip (`ALL`, `Jemput Dokumen` [termasuk `Jemput Hasil Samsat`], `Proses Samsat`, `Pengantaran Dokumen`).
2. Membuka detail tugas menampilkan info klien, tautan Google Maps (`resolveTaskMapsLocation`), daftar syarat dokumen layanan (*read-only*), serta jadwal/tenggat.
3. **Aksi Kurir:**
   - **`Tolak Tugas`** (jika status `PENDING` langsung ditugaskan kepadanya) → `POST /api/orders/:orderNo/tasks/:taskType/decline`.
   - **`Terima Tugas Ini` / `Ambil Tugas Ini`** → `POST /api/orders/:orderNo/tasks/:taskType/accept` (`409 TASK_ALREADY_ACCEPTED` jika diambil kurir lain lebih dulu). Setelah diterima, UI otomatis berpindah ke tab **`samsat`** atau **`antar-jemput`** (`MessengerPoolTasksView.tsx:128–135`).

### 4.2 Antar / Jemput Berkas (`MessengerDeliveryPickupView`, `MessengerMobileTaskDetail`, `MessengerJemputHasilDetailView`)

#### A. Jemput Dokumen (Stage 2)
1. **Mulai Jemput (`POST /api/orders/:orderNo/pickup/start`):** Mengubah `messengerTaskStatus = "Sedang Dijemput"` dan mencatat `startedAt`.
2. **Release / Batal (`POST /api/orders/:orderNo/pickup/release`):** Mengembalikan tugas ke pool (`messenger = "Belum Ditugaskan"`, `acceptance = PENDING`).
3. **Selesai Jemput (`POST /api/orders/:orderNo/pickup/complete`):** Mengubah `pickupCompleted = true` dan `messengerTaskStatus = "Dokumen Sudah Tersedia"`. *(Catatan: UI kurir di `MessengerMobileTaskDetail.tsx` tidak merender checklist verifikasi maupun input foto, dan mengirim payload kosong `{}` sesuai kebijakan anti-catatan bebas).*

#### B. Jemput Hasil Samsat (Stage 4 Pasca-Samsat — `MessengerJemputHasilDetailView.tsx`)
Tampilan layar penuh terdedikasi dengan tepat **2 tombol aksi footer** tanpa kolom catatan teks:
1. **`Kendala` (`POST /api/orders/:orderNo/samsat-pickup/kendala`):** Mengubah `samsatPickupStatus = "Terkendala"` dan mengunci tombol penyelesaian hingga Admin/SVP memulihkannya.
2. **`Dokumen Diserahkan ke Kantor` (`POST /api/orders/:orderNo/samsat-pickup/complete`):** Mengubah `samsatPickupStatus = "Dokumen Samsat Diterima di Kantor"`, mencatat `samsatPickupCompletedAt`, dan menandai `taskAcceptance["Jemput Hasil Samsat"] = "COMPLETED"`. **Tidak otomatis memajukan order ke Stage 5** (`orderService.ts:4651`).

#### C. Pengantaran Dokumen (Stage 7)
1. **Mulai Antar (`POST /api/orders/:orderNo/delivery/start`):** Mengubah `deliveryStatus = "Sedang Diantar"` dan `messengerTaskStatus = "Dalam Proses"`.
2. **Release (`POST /api/orders/:orderNo/delivery/release`):** Mengembalikan tugas ke pool.
3. **Selesai Antar (`POST /api/orders/:orderNo/delivery/complete`):** Mengubah `deliveryStatus = "Dokumen Diserahkan"`, `isReceived = true`, `messengerTaskStatus = "Selesai"`, dan mengisi `tanggalDiterima`. Di `orderService.ts:4185`, karena UI kurir mengirim `{}`, `receiverName` otomatis jatuh ke `existing.receiverName || existing.customer`.

### 4.3 Proses Samsat (`MessengerSamsatView.tsx`)

1. **Mulai Proses Samsat (`POST /api/orders/:orderNo/samsat/start`):** Sebelum dimulai, komponen berstatus `"Menunggu Mulai Samsat"`. Memulai proses mengubah `samsatStatus = "Sedang Proses Samsat"` dan menyinkronkan daftar komponen aktif (`syncOrderActiveSamsatComponents`).
2. **Eksekusi Per Komponen:**
   - **Mulai Komponen + Estimasi Durasi (`POST /api/orders/:orderNo/samsat/subprogress`):** Kurir memilih preset (`< 30 Menit` s.d. `3 Hari` atau kustom `1–365` hari), memperbarui `messengerComponentProgress[id]` (`IN_PROGRESS`, `estimatedCompletedAt`).
   - **Kendala/Menunggu (`MessengerWaitingReasonDialog.tsx`):** Wajib memilih alasan terstruktur dari `SAMSAT_WAITING_REASONS` untuk menandai komponen `WAITING`.
   - **Tambah / Ubah Harga / Hapus Komponen (`PUT /api/orders/:orderNo`):** Perubahan harga oleh kurir memicu pencatatan ke `order_cost_revisions` dengan `sourceLayer: "MESSENGER"` dan `approvalStatus: "MENUNGGU_PERSETUJUAN"`.
   - **Selesai Komponen:** Mengubah komponen ke `COMPLETED` melalui `updateMessengerComponent` → `orderStore.updateOrder`.
3. **Simpan Progres atau Serahkan ke Tim (`POST /api/orders/:orderNo/samsat/release`):** Dapat mempertahankan penugasan (checkpoint timeline) atau melepaskan kembali ke pool tanpa menghilangkan progres komponen yang telah selesai.
4. **Selesaikan Proses Samsat & *Right of First Refusal* (`POST /api/orders/:orderNo/samsat/complete`):**
   - Backend memvalidasi via `validateSamsatCompletion()` (`orderService.ts:149–228`): seluruh komponen yang ada harus `COMPLETED` (`400 SAMSAT_COMPONENTS_INCOMPLETE` jika ada yang belum selesai).
   - Menetapkan `samsatStatus = "Selesai"`, `samsatCompletedCycle = currentCycle`, dan **secara atomik melahirkan tugas baru `"Jemput Hasil Samsat"` (`PENDING`)**.
   - Dialog konfirmasi di `MessengerSamsatView.tsx:585–636` memberi kurir **2 pilihan (*Right of First Refusal*)**:
     - **`"Saya Bawa ke Kantor"`:** Langsung memanggil `acceptMessengerTaskAction(orderNo, "Jemput Hasil Samsat")` lalu membuka tab `antar-jemput`.
     - **`"Biarkan di Kolam Tugas (Kurir Lain)"`:** Membiarkan tugas `Jemput Hasil Samsat` terbuka di pool untuk kurir lain.

### 4.4 Pengajuan Biaya / Reimbursement (`MessengerReimbursementView.tsx` + `messengerService.ts`)

1. **Pengajuan Kurir (`POST /api/messenger/reimbursements`):**
   - Kategori yang diizinkan (`types.ts:152–157`): `Bensin`, `Parkir`, `Tol`, `Transportasi`, `Biaya Operasional Lainnya`.
   - **Pemblokiran Kategori Pajak/Samsat (`isSamsatOrTaxCategory`, `messengerService.ts:112–133`):** Sistem menolak kategori terkait pajak/resmi Samsat (`samsat`, `pajak`, `pkb`, `swdkllj`, `pnbp`, `stnk`, `bpkb`, `tnkb`, `plat`, `mutasi`, `baliknama`, `bbn`, `denda pajak`) di tahap submit, review, dan payout (`400 FORBIDDEN_REIMBURSEMENT_CATEGORY`).
   - Bukti struk diunggah dari perangkat sebagai data URL base64 lewat `FileReader.readAsDataURL` ke `receipt_url`. Status awal = **`"Diajukan"`**.
2. **Review oleh Non-Kurir (`PATCH /api/messenger/reimbursements/:id/review`):**
   - Peran `administrator`, `admin`, `finance` dapat mengubah status menjadi `"Sedang Ditinjau"`, `"Disetujui"` (penuh atau parsial `approvedAmount <= amount`), atau `"Ditolak"`. Pengajuan yang sudah `"Dibayar"` atau `"Ditolak"` terkunci.
3. **Pencairan Dana (`POST /api/messenger/reimbursements/:id/pay`):**
   - Hanya dari status `"Disetujui"`. Mencatat mutasi **Kredit (`out`)** di tabel **`kas_messenger`** (`payment_method_id = NULL`, **tidak pernah memotong `kas_kantor`**), lalu mengubah status menjadi **`"Dibayar"`** dan menautkan `kas_messenger_id`.
4. **Void Reimbursement (`POST /api/messenger/reimbursements/:id/void`):**
   - **Khusus `administrator` (SVP)**. Mencatat jurnal balik **Debit (`in`)** pada `kas_messenger` dan mengembalikan status klaim menjadi `"Disetujui"`. *(Juga tersedia `DELETE /api/messenger/reimbursements/:id` khusus `administrator`)*.

---

## 5. Bukti Lapangan & Serah Terima Kembali ke Admin (*Handoff*)

### 5.1 Bukti Dokumen (*Evidence Upload*)
- Data domain mendukung `pickupProof.photoProofUrl`, `deliveryHandover.photoProofUrl`, `samsatPickupProof`, serta `MessengerComponentProgress.evidence`, dan seluruhnya dirender jika tersedia di detail riwayat `MessengerHistory.tsx` (`607–662`).
- **Realitas Implementasi UI Kurir Saat Ini:** Di tampilan mobile `MessengerMobileTaskDetail.tsx`, `MessengerSamsatView.tsx`, dan `MessengerJemputHasilDetailView.tsx`, **tidak ada input unggah berkas/foto** saat penyelesaian tugas kurir (hanya `MessengerReimbursementView.tsx` yang menyediakan input file gambar base64 untuk struk). Unggahan dokumen resmi `POST /api/documents/upload` saat ini dipicu dari antarmuka desktop (`OrderTracking.tsx`, `FinanceAddPage.tsx`, `FinanceContent.tsx`).

### 5.2 Handoff Kembali ke Admin & Takeover (`MessengerTask.tsx`)
- **Penyelesaian kurir tidak otomatis memajukan Stage order:**
  - `completePickupTask` → tetap di Stage 2 hingga Admin menekan *Lanjut* (`POST /advance` ke Stage 3 `Verifikasi Dokumen`).
  - `completeSamsatPickupTask` → tetap di Stage 4 hingga Admin menekan *Lanjut* (`POST /advance` ke Stage 5 `Verifikasi Ulang`).
  - `completeDeliveryTask` → menandai `deliveryStatus = "Dokumen Diserahkan"`, Admin menekan *Lanjut* (`POST /advance` ke Stage 8).
- **Pengecualian Admin Takeover (`MessengerTask.tsx:480–836`):** Admin/SVP yang mengambil alih dan menyelesaikan tugas jemput (Stage 2) atau antar (Stage 7, wajib isi `recipientName`) langsung memanggil `advanceOrderAsync()` untuk memajukan stage. Untuk tugas `Jemput Hasil Samsat` yang `Terkendala`, hanya Admin/SVP yang berwenang memulihkannya melalui `POST /api/orders/:orderNo/samsat-pickup/recover`.

---

## 6. Kebijakan & Exception Flows Khusus Messenger

| Exception / Aturan | Kode Error / Mekanisme | Efek pada Alur | Evidence |
|---|---|---|---|
| **Kebijakan Nol Catatan Bebas (`BD-WF-01`)** | `400 MESSENGER_NOTES_NOT_ALLOWED` / `403 FORBIDDEN` | Controller & `orderService` menolak setiap `note`/`notes`/`reason`/`catatanKendala` dari peran `messenger`. | `orderController.ts:361,500,563`, `orderService.ts:1410,3204,3671` |
| **Status `WAITING`/`Pending` tanpa Alasan Terstruktur** | `400 VALIDATION_ERROR` | Kurir wajib memilih alasan terstruktur (`waitingReason`) sebelum status `WAITING`/`Pending` diterima. | `MessengerWaitingReasonDialog.tsx`, `orderService.ts:5107,5328` |
| **Kendala `Jemput Hasil Samsat`** | `samsatPickupStatus = "Terkendala"`, `400 TASK_TERKENDALA` | Penyelesaian diblokir sampai Admin/SVP menjalankan `/samsat-pickup/recover`. | `orderService.ts:4464–4645, 4697` |
| **Rollback Order ke Stage `<= 4` (Isolasi Siklus)** | `taskAcceptance["Jemput Hasil Samsat"] = "SUPERSEDED"`, `400 TASK_SUPERSEDED` | `samsatCycle` bertambah +1; tugas siklus lama dikunci permanen agar kurir tidak menyelesaikan tugas usang. | `orderService.ts:2479–2491` |
| **Rebutan Pool / Klaim Ganda** | `409 TASK_ALREADY_ACCEPTED`, `403 FORBIDDEN` | Mencegah dua kurir mengklaim tugas sama atau memutasi tugas yang belum di-accept. | `orderService.ts:3055–3061` |
| **Komponen Samsat Belum Lengkap** | `400 SAMSAT_COMPONENTS_INCOMPLETE` | Memblokir `completeSamsatProcess` & `advance` Stage 4→5. | `orderService.ts:214, 3728` |
| **Klaim Kategori Pajak/Samsat di Reimbursement** | `400 FORBIDDEN_REIMBURSEMENT_CATEGORY` | Memblokir klaim uang jalan apabila berisi item/kategori biaya resmi Samsat atau pajak. | `messengerService.ts:426, 552, 790` |

---

## 7. Diagram Alur Siklus Tugas Kurir & Reimbursement (Mermaid)

<!-- DIAGRAM: D-15-01 | Diagram Alur Siklus Tugas Kurir & Reimbursement (Mermaid) (Source: 15-MESSENGER-WORKFLOW.md) -->


---

## 8. Ringkasan Evidence & Kepercayaan

- **Status Keseluruhan:** **Confirmed** — seluruh alur tugas kurir, aturan isolasi siklus, pelarangan catatan bebas, proses Samsat, dan reimbursement terverifikasi langsung pada source code.
- **Diskrepansi Kunci:**
  1. Tabel SQLite `messenger_tasks` dan `order_messenger_tasks` tidak digunakan oleh alur runtime operasional; seluruh tugas kurir berasal dari `orders.data_json`.
  2. UI kurir mobile saat ini tidak merender input unggah foto bukti jemput/Samsat/antar (`{} ` dikirim), kecuali foto struk base64 pada reimbursement.
  3. Nilai enum `MENUNGGU_TAHAPAN_BERIKUTNYA` didefinisikan di `src/domain/messenger/types.ts:19` namun tidak pernah dihasilkan di `messengerTaskAdapter.ts`.

# Chapter 16: Finance & Accounting Workflow {#ch-16}

<div class="source-trace">Primary Source: docs/technical-documentation/16-FINANCE-WORKFLOW.md</div>


## 1. Pemetaan Implementasi Aktual vs. Flow Terpasang-Tapi-Tak-Terpakai / Dinonaktifkan

Sebelum menelusuri detail transaksi, kode sumber memisahkan modul keuangan ke dalam **tiga status kenyataan**:

| Kategori | Alur / Fitur | Fakta Implementasi Aktual |
|---|---|---|
| **Aktif End-to-End** | Invoice & Belum/Kurang Bayar, `Bayar / Lunasi` (`/invoices/:id/pay`), Verifikasi Pembayaran Order (`/orders/:orderNo/verify-payment`), Cashback/Refund Payout & Complete, Void Payment/Cashback & Void History (`administrator`), Kas Kantor CRUD, Pengeluaran Create/List, Kas Messenger CRUD + Reimbursement Payout/Void, Profit & Rekonsiliasi, Cetak Invoice/Kwitansi A4/A5. | Terhubung penuh UI ↔ API ↔ Service ↔ SQLite. |
| **Aktif di Backend, Tidak Dipanggil UI (*Client-Computed / Unused*)** | `GET /api/finance/laba-rugi` (`/pnl`), `GET /api/finance/cash-reconciliation`, `GET /api/finance/cashback-history`, `POST /api/finance/invoices/:id/complete`, dan `POST /api/finance/invoices/:id/payments/:paymentId/verify` (`/verify-payment`). | `LabaRugiStatementView.tsx` menghitung `computeCanonicalLabaRugi()`, `financeStore` menghitung `computeCashFlowReconciliation()` dan memfilter `cashbackHistory` di klien dari array yang sudah ditarik. Tidak ada tombol UI aktif ke `/invoices/:id/complete` maupun endpoint verify di router finance. |
| **Struktur Data Saja / Dinonaktifkan (*Disabled / Unused*)** | **`internal_transfers`** (`POST /api/finance/transfer/messenger-to-office` & `/office-to-messenger`) dan tabel **`laba_rugi_snapshots`**. | `financeService.ts:3113–3125` melempar **`410 TRANSFERS_DISABLED`** secara eksplisit pada kedua route transfer. Tabel `laba_rugi_snapshots` tidak pernah dibaca/ditulis oleh `financeService` maupun `dbFinanceRepository`. |

---

## 2. Alur Invoice, Tagihan (`Belum & Kurang Bayar`) & Kalkulasi Kanonis

### 2.1 Penciptaan & Sinkronisasi Invoice
- Invoice (`INV-MMYY-NNN`) dibuat otomatis dalam transaksi pembuatan order (`orderService.ts:1220–1253`).
- Pembaruan order via `PUT /api/orders/:orderNo` menyinkronkan pelanggan, total biaya, komponen Samsat/jasa, dan status ke `finance_invoices` sambil tetap mempertahankan status `CANCELLED` bila invoice sudah dibatalkan (`orderService.ts:1801–1933`).
- Tahap Stage 5 `verifyOrderCost` memperbarui `biayaSamsat`, `biayaJasa`, `totalTagihan`, `sisa`, `overpayment`, mengubah `costVerificationStatus = "VERIFIED"` dan `isDraftEstimate = false`.

### 2.2 Perhitungan Kanonis Invoice (`canonicalInvoiceCalculator.ts:73–269` & `paymentMapping.ts:13–63`)
1. `partitionInvoicePayments()` mengisolasi pembayaran per `(order_no, invoice_no)`, mengkarantina baris `is_void === 1` / `VOID`, men-deduplikasi `kas_kantor_id` & `idempotency_key`, lalu membagi pembayaran `TERVERIFIKASI` (*verified*) vs `MENUNGGU_VERIFIKASI` / `MENUNGGU_BUKTI` / `TERCATAT` (*pending*).
2. `verifiedPaid` = jumlah pembayaran `TERVERIFIKASI` (hanya fallback ke `basePaid` bila belum ada baris verifikasi).
3. `sisaTagihan = max(0, totalTagihan - verifiedPaid)` dan `overpayment = max(0, verifiedPaid - totalTagihan)`.
4. **Status Invoice (`paymentMapping.ts`):**
   - `OVERPAID` → *Kelebihan Bayar*
   - `PAID` (`sisa === 0 && (totalTagihan > 0 || isExplicitZero)`) → *Lunas* (`BALANCED`)
   - `PARTIAL` (`verifiedPaid > 0`) → *Kurang Bayar* (`UNDERPAID`)
   - `UNPAID` → *Belum Bayar* (`UNDERPAID`)
5. **Pengakuan Laba & Hold Anomali:** `recognizedRevenue = min(verifiedPaid, totalTagihan)`. Jika `totalTagihan > 0 && biayaSamsat > totalTagihan`, status menjadi **`HOLD_ANOMALY`** (`grossProfit = 0`). Jika normal, COGS dicocokkan proporsional dan `profitStatus` menjadi `REALIZED` saat `sisa === 0 || overpayment > 0`.
6. **Gating Cetak Dokumen (`validateDocumentFinancialData`, `types.ts:639–760`):** `InvoiceDialog.tsx`, `InvoiceA5Dialog.tsx`, dan `KwitansiA5Dialog.tsx` memblokir pratinjau cetak atau kirim ringkasan bila data invoice tidak valid, belum termuat, atau total bernilai nol tanpa snapshot eksplisit. *(Rute `/finance/tagihan` dan tab `"tagihan"` di `FinanceContent.tsx:2964` dialihkan ke `/finance/belum-bayar`).*

---

## 3. Alur Pembayaran & Verifikasi Pembayaran

### 3.1 Pencatatan Pembayaran (`POST /api/finance/invoices/:id/pay`)
- **Aktor:** `administrator`, `finance` dengan izin `finance-tagihan:manage` + `validateInvoicePaymentPayload`.
- **Prasyarat & Penjagaan (`financeService.ts:102–260`):**
  1. Ditolak (`400 INVOICE_ALREADY_PAID`) jika sudah `PAID`/`OVERPAID` dan `sisa <= 0`.
  2. `assertOrderPaymentEligible(order, "PAYMENT")`: kecuali order sudah selesai (`Selesai`, `isArchived`, `currentStep >= 8`), sistem mewajibkan `!isPartialEstimate || isCostVerified` (`COST_VERIFICATION_REQUIRED`), biaya final terisi (`FINAL_COST_NOT_SET`), dan **Stage 6 Supervisi disetujui** (`approvedBySpv || stage6Approved || currentStep >= 7`, `SUPERVISI_NOT_APPROVED`). Order batal ditolak (`ORDER_CANCELLED`).
  3. **Idempotency (`PAYMENT_SUBMISSION`):** Validasi kepemilikan `user_id` (`403`) dan `request_hash`; replay aman tanpa DML ulang atau `409 IDEMPOTENCY_CONFLICT` jika payload berubah.
  4. Validasi metode bayar aktif di `payment_methods` & pembekuan `payment_method_snapshot`.
- **Cabang `autoVerify`:**
  - `FinanceContent.tsx:1060` mengirim `autoVerify: true` → mencatat `invoice_payments` (`TERVERIFIKASI`), **langsung menulis Debit ke `kas_kantor` (`PEMBAYARAN_INVOICE`)**, menghitung ulang invoice, dan menyinkronkan `orders.data_json.payment`.
  - Jika `autoVerify: false` → `MENUNGGU_VERIFIKASI` / `MENUNGGU_BUKTI` tanpa menulis `kas_kantor` atau mengurangi `sisa`.

### 3.2 Dua Jalur Verifikasi Pembayaran di Backend
1. **Jalur Aktif UI (`POST /api/orders/:orderNo/verify-payment` → `financeService.verifyPayment`):**
   - Diizinkan untuk `administrator`, `admin`, `finance` (`finance-tagihan:manage`), dipanggil dari `OrderTracking.tsx`.
   - Otomatis membuat `finance_invoices` bila belum ada, memakai idempotency `PAYMENT_VERIFICATION`, mewajibkan bukti bayar jika nominal `> 0`, menolak target pembayaran ambigu (`422 AMBIGUOUS_PAYMENT_TARGET`), lalu dalam transaksi menyetel `TERVERIFIKASI`, menulis Debit tunggal ke `kas_kantor`, dan menyinkronkan `orders.data_json.payment`.
2. **Jalur Ketat Finance (`POST /api/finance/invoices/:id/payments/:paymentId/verify` & `/verify-payment` → `invoicePaymentVerificationService.verifyInvoicePaymentAtomic`):**
   - Belum dipanggil komponen UI. Mewajibkan UUID `X-Idempotency-Key`, verifikasi ulang aktor DB di dalam transaksi (anti-TOCTOU), menolak invoice draft (`INVOICE_IS_DRAFT`) maupun batal (`INVOICE_CANCELLED`), memvalidasi `payment_method_snapshot`, menulis ke `kas_kantor`, dan menjalankan `recalculateKasKantorRunningBalances()`. *(Tidak langsung memperbarui `orders.data_json`)*.

---

## 4. Alur Data Penjualan (`DataPenjualan.tsx`, `FinanceAddPage.tsx`, `FinanceDetailPage.tsx`)

- **Proyeksi Berbasis Order:** `DataPenjualan.tsx` mengelompokkan seluruh order menjadi kategori layanan kanonis (`perpanjangan-1-tahun` s.d. `lainnya` plus alias lama) melalui `projectOrderToContractRow()`.
- **Form Multi-Draft 3 Tab (`FinanceAddPage.tsx`):** Memungkinkan input hingga beberapa draft transaksi baru (tab `Informasi Order`, `Biaya & Estimasi`, `Pembayaran`) yang menghasilkan order kanonis baru di `orderStore.addOrderFromContract()` dan sekaligus membuat invoice terkait di `financeStore`.
- **Detail Penjualan (`FinanceDetailPage.tsx`):** Menampilkan rincian proyeksi kontrak, komponen Samsat, status pengerjaan, dan status pembayaran per berkas.

---

## 5. Alur Cashback, Refund Kelebihan Bayar & Client Intent Manager

### 5.1 Payout (`POST /api/finance/invoices/:id/cashback-payout`)
- **Aktor:** `administrator`, `finance` (`finance-cashback-pending:manage`).
- **Mekanisme Keamanan (`financeService.ts:1320–1727`):**
  1. Wajib `X-Idempotency-Key` (scope `cashback_payout`) **dan** `expectedVersion` (Optimistic Concurrency Control → `409 CONCURRENT_MODIFICATION` bila `payoutVersion` berubah).
  2. Order batal hanya boleh dipayout jika memiliki `overpayment > 0` (`CUSTOMER_REFUND`); order aktif wajib memiliki biaya final dan Stage 6 Supervisi.
  3. Memvalidasi pagu refund `KELEBIHAN` vs komisi `KOMISI` agar tidak melebihi batas (`ALREADY_PROCESSED` / `EXCEEDS_LIMIT`).
  4. Di dalam `runInTransaction`: mencatat **Kredit di `kas_kantor`** (`CUSTOMER_REFUND` / `PARTNER_COMMISSION`), menambah entri ke `payoutHistory`, menaikkan `payoutVersion`, mengubah `refundStatus` (`PARTIALLY_REFUNDED` | `PROCESSED`) atau `cashbackStatus` (`REALIZED`), menetapkan `cashbackCompletionStatus = "PAID"`, dan menyinkronkan ke `orders.data_json.payment`.

### 5.2 Ketahanan Klien (`payoutIntentManager.ts`) & Penyelesaian (`cashback-complete`)
- **`payoutIntentManager.ts`:** Menyimpan state intent di `localStorage` dengan koordinasi **Web Locks API** (`getOrCreateIntentAsync`) dalam siklus: `DRAFT` → `IN_FLIGHT` → `UNKNOWN_OUTCOME` *(UUID dipertahankan melintasi timeout/refresh)* | `DEFINITIVE_SUCCESS` | `DEFINITIVE_FAILED`, lalu melakukan rekonsiliasi 7 atribut dengan server (`reconcileWithInvoice`) dan cetak bukti via `VoucherRefundDialog.tsx`.
- **Completion (`POST /api/finance/invoices/:id/cashback-complete`):** Mengunci entri yang sudah `"PAID"` menjadi `"COMPLETED"` (`cashbackCompletionStatus = "COMPLETED"`) untuk dipindahkan ke riwayat.

---

## 6. Alur Void (Eksklusif `administrator` / SVP)

- **Void Pembayaran (`POST /api/finance/invoices/:id/payments/:paymentId/void`, `financeService.ts:2055–2238`):**
  - Hanya peran **`administrator`** (`403` bagi `finance`/`admin`) dengan alasan minimal 10 karakter. *(Pengecualian internal: `orderCorrectionService.reviewCorrection("approve")` memanggilnya dengan opsi `{ allowCancelledOrderCorrection: true }` saat menyetujui koreksi pembatalan).*
  - Menulis jurnal pembalik **Kredit `[BATAL/VOID]` ke `kas_kantor`**, menandai `invoice_payments.is_void = 1, status_verifikasi = 'VOID'`, menghitung ulang total invoice, mengembalikan `billingStatus = 'ACTIVE'`, menyinkronkan `orders.data_json.payment`, dan mencatat `VOID_INVOICE_PAYMENT` di `audit_logs`.
- **Void Cashback/Refund (`POST /api/finance/invoices/:id/cashback-payout/void`, `financeService.ts:2246–2445`):**
  - Hanya **`administrator`**; ditolak (`409 CASHBACK_ALREADY_COMPLETED`) jika sudah `"COMPLETED"`. Menulis jurnal pembalik **Debit `[BATAL/VOID]` ke `kas_kantor`**, menandai baris `payoutHistory` sebagai `VOIDED`, memulihkan status `refundStatus`/`cashbackStatus` menjadi `PENDING` / `PARTIALLY_REFUNDED`, dan mencatat audit log.
- **Riwayat Audit Void:** `GET /api/finance/audit/void-history` (`administrator` + `audit-log:view`).

---

## 7. Buku Kas Terpisah, Pengeluaran & Permanent Delete Ledger

### 7.1 Kas Kantor (`kas_kantor`) & Pengeluaran (`pengeluaran`)
- **Tambah Mutasi (`POST /api/finance/kas-kantor`):** Wajib Debit atau Kredit saling eksklusif (`> 0`). `MODAL_AWAL` khusus `administrator`/`admin`. Selain `MODAL_AWAL`, wajib memilih `paymentMethodId` aktif. Mutasi Kredit menolak jika saldo kas kantor akan negatif (`400 INSUFFICIENT_OFFICE_BALANCE`). Setiap mutasi menghitung ulang kolom `saldo` berjalan secara kronologis (`cashLedgerCalculationService.ts`).
- **Edit Mutasi (`PUT|PATCH /api/finance/kas-kantor/:id`):** Memblokir mutasi sistem (`invoice_payments` FK atau auto-entry → `409 SYSTEM_ENTRY_PROTECTED`) dan menolak perubahan yang membuat baris mana pun memiliki saldo negatif (`409 NEGATIVE_BALANCE_VIOLATION`).
- **Pengeluaran (`GET/POST /api/finance/pengeluaran`):** Mencatat pengeluaran umum terkait/tanpa order. *(Catatan: helper lokal `financeStore.updatePengeluaran` tidak memiliki endpoint `PUT` di backend).*

### 7.2 Kas Messenger (`kas_messenger`)
- **Isolasi Akses:** `messenger` hanya boleh membaca mutasi milik `messenger_id`-nya sendiri (`GET /api/finance/kas-messenger`, `403 FORBIDDEN_COURIER_ACCESS`), tanpa hak mutasi.
- **Mutasi (`POST/PUT/PATCH /api/finance/kas-messenger`):** Untuk `admin`, `finance`, `administrator`. Pemasukan (`in` / top-up) wajib `paymentMethodId` aktif; pengeluaran (`out`) memaksa `payment_method_id = NULL` dan mewajibkan saldo kurir cukup (`400 INSUFFICIENT_MESSENGER_BALANCE`). Baris terhubung `reimbursement_id` atau bertanda `[VOID`/`[BATAL` terkunci dari edit (`409 CANNOT_EDIT_LINKED_KAS_MESSENGER`).

### 7.3 Transfer Internal Kas (`TRANSFERS_DISABLED`)
- Meskipun `financeRoutes.ts:301–316` mendaftarkan `POST /api/finance/transfer/messenger-to-office` dan `/office-to-messenger`, implementasi aktif di `financeService.ts:3113–3125` **mengembalikan error `410 TRANSFERS_DISABLED`** (*"Transfer internal langsung antara Kas Kantor dan Kas Messenger telah dinonaktifkan. Catat masing-masing mutasi secara terpisah di domain kas terkait."*).

### 7.4 Penghapusan Permanen Ledger (`DELETE /api/finance/{kas-kantor|kas-messenger|pengeluaran}/:id`)
- Dilayani oleh `permanentDeleteService.ts:42–250`:
  - **Eksklusif `administrator`** (diverifikasi ulang ke SQLite di dalam transaksi write lock).
  - Wajib header `X-Idempotency-Key` (UUID) dan `reason >= 10` karakter.
  - **Pemblokir Fail-Closed:** Menolak hapus `MODAL_AWAL` (`id=1`), baris tertaut `invoice_payments` / `messenger_reimbursements`, maupun penghapusan yang menyebabkan saldo berjalan baris berikutnya turun di bawah nol (`assertNoSubsequentNegativeBalance`). Mencatat snapshot `SELECT *` ke `audit_logs` lalu menghitung ulang saldo berjalan.

---

## 8. Laba Rugi & Rekonsiliasi Kas (`labaRugiCanonical.ts`)

- **`computeCanonicalLabaRugi` (`src/domain/finance/labaRugiCanonical.ts:250–992`):**
  - Mengkarantina invoice anomali ekstrem (`INV-1026-080`, `ORD-1026-080`, `>= 5_000_000_000`) dan invoice batal.
  - Menerapkan pencocokan proporsional COGS Samsat, menahan pengakuan biaya belum terverifikasi/`HOLD_ANOMALY` (`biayaSamsat > totalTagihan`), serta mengecualikan mutasi non-beban (`SAMSAT_PASS_THROUGH`, `CAPITAL_INJECTION`, `CUSTOMER_REFUND`, `PARTNER_COMMISSION`, transfer internal) agar menghasilkan **`labaRugiBersih = totalPendapatanJasa - totalBebanOperasional`**.
- **Rekonsiliasi (`computeCashFlowReconciliation` & `ProfitReconciliationView`):** Menguji konsistensi saldo awal-akhir `kas_kantor` dan `kas_messenger`, serta di endpoint backend (`GET /api/finance/cash-reconciliation`) memeriksa kesesuaian nilai `messenger_reimbursements` (`Dibayar`) terhadap mutasi `kas_messenger`.

---

## 9. Matriks Transisi Status & Diagram Alur Keuangan

### 9.1 Matriks Transisi Billing, Payment & Cashback

| State Awal | Trigger | Kondisi Utama | State Berikutnya | Aktor | Evidence |
|---|---|---|---|---|---|
| *(Order Baru)* | `POST /api/orders` | Order + skema biaya terbentuk | `UNPAID` *(atau `PENDING_VERIFICATION` jika partial)* | Sistem | `orderService.ts:1220` |
| `UNPAID` / `PARTIAL` | `POST /invoices/:id/pay` (`autoVerify=false`) | Order layak bayar (`Stage 6 approved` bila belum selesai) | Payment `MENUNGGU_VERIFIKASI` (sisa belum turun) | `finance`, `administrator` | `financeService.ts:168` |
| Payment `MENUNGGU_*` | `POST /orders/:orderNo/verify-payment` *(atau `/pay` `autoVerify=true`)* | Bukti ada (jika >0), metode aktif | Payment `TERVERIFIKASI` + Debit `kas_kantor` + Invoice `PARTIAL`/`PAID`/`OVERPAID` | `admin`, `finance`, `administrator` | `financeService.ts:512` |
| `PAID` / `PARTIAL` / `OVERPAID` | `POST /payments/:paymentId/void` | `voidReason >= 10` char | Payment `VOID` + Kredit reversal `kas_kantor` + Invoice dihitung ulang | **`administrator` only** | `financeService.ts:2055` |
| `OVERPAID` / ada komisi | `POST /invoices/:id/cashback-payout` | `X-Idempotency-Key` + OCC `expectedVersion` cocok | `PARTIALLY_REFUNDED` / `PROCESSED` / `REALIZED` + Kredit `kas_kantor` + `PAID` | `finance`, `administrator` | `financeService.ts:1320` |
| Cashback `PAID` | `POST /cashback-payout/void` | Belum `COMPLETED`, alasan >= 10 char | Jurnal Debit reversal `kas_kantor` + `PENDING` / `PARTIALLY_REFUNDED` | **`administrator` only** | `financeService.ts:2246` |
| Cashback `PAID` | `POST /invoices/:id/cashback-complete` | Seluruh kewajiban lunas dibayar + OCC cocok | `cashbackCompletionStatus = "COMPLETED"` *(Riwayat)* | `finance`, `administrator` | `financeService.ts:1733` |

### 9.2 Diagram Alur Keuangan & Kontrol Void (Mermaid)

<!-- DIAGRAM: D-16-01 | Diagram Alur Keuangan & Kontrol Void (Mermaid) (Source: 16-FINANCE-WORKFLOW.md) -->


---

## 10. Ringkasan Evidence & Kepercayaan

- **Status Keseluruhan:** **Confirmed** — seluruh endpoint finance, idempotensi, OCC versi, kontrol saldo kas, rekonsiliasi laba rugi, dan aturan eksklusif Void SVP diverifikasi langsung di source code.
- **Diskrepansi Kunci:**
  1. Endpoint transfer kas (`/transfer/*`) ada di router namun sengaja dinonaktifkan permanen dengan `410 TRANSFERS_DISABLED`.
  2. Tabel `laba_rugi_snapshots` ada di skema tanpa kode baca/tulis aktif; UI `LabaRugiStatementView` menghitung `computeCanonicalLabaRugi()` di klien.
  3. Endpoint backend `GET /api/finance/laba-rugi`, `GET /cash-reconciliation`, `GET /cashback-history`, `POST /invoices/:id/complete`, dan `POST /finance/invoices/:id/payments/:paymentId/verify` tersedia di backend tetapi saat ini tidak memiliki pemanggil dari UI `src/`.

# Chapter 17: Master Data, HR, Users & RBAC Workflow {#ch-17}

<div class="source-trace">Primary Source: docs/technical-documentation/17-MASTER-DATA-AND-ADMIN-WORKFLOW.md</div>


## 1. Catatan Otorisasi Umum Modul Master Data vs. Manajemen

Terdapat perbedaan pola otorisasi backend di area ini:
- **`serviceRoutes.ts`, `pricingRoutes.ts`, `estimationRoutes.ts`, `wilayahRoutes.ts`:** Mutasi (`POST`/`PUT`/`DELETE`) memeriksa `requireAuth` + `requireRoles("administrator", "admin")`, **tanpa** memanggil middleware `requirePermission(...)` dinamis per sub-modul.
- **`paymentMethodRoutes.ts`:** Mutasi memeriksa `requireRoles("administrator", "admin", "finance")` **dan** `requirePermission("master-metode-pembayaran", "manage")`.
- **`employeeRoutes.ts`, `userRoutes.ts`, `permissionRoutes.ts`:** Penegakan ganda (`requireRoles` + `requirePermission`, dengan `Permanent Erasure` dan ubah `role_permissions` khusus **`administrator` / SVP**).

---

## 2. Alur Master Data Operasional & Penetapan Tarif

### 2.1 Master Layanan (`MasterLayanan.tsx`, `serviceStore.ts`, `serviceService.ts`)
- **Akses:** Read untuk semua staff terautentikasi (`GET /api/services`), mutasi untuk `administrator` & `admin`.
- **Alur Edit & Status:**
  - Mengelola **8 layanan kanonikal** (`svc-perp-1th` s.d. `svc-lainnya`). `nama_layanan` dikunci baik di UI maupun server (`lockedNamaLayanan`).
  - Operator dapat mengubah `deskripsi`, daftar syarat dokumen (`requirements[]`, menaikkan `requirements_version`), serta mengaktifkan/menonaktifkan (`status_aktif`: `1`/`0`).
- **Exception Hapus (`serviceService.ts:122–125`):** Seluruh 8 ID layanan kanonikal dilindungi keras (**`400 CANONICAL_SERVICE_PROTECTED`**). Untuk ID non-kanonikal, `dbServiceRepository.delete` melakukan *soft-deactivate* jika pernah dipakai di `orders`, `finance_invoices`, atau `service_pricing_configs`.

### 2.2 Harga Dasar Samsat & Biaya Layanan (`HargaDasarSamsat.tsx`, `BiayaLayanan.tsx`, `pricingService.ts`)
- **Harga Dasar Samsat (`/api/pricing/samsat*`, `/samsat-tariffs`):**
  1. Memisahkan tarif kendaraan **Mobil (R4)** (`biaya_dasar`, `is_active`) dan **Motor (R2)** (`biaya_dasar_r2`, `is_active_r2`).
  2. **Tambah Komponen Nasional (`POST /api/pricing/samsat`):** Menghasilkan kode urut `MK-XX` / `MM-XX`, menolak duplikasi (`409 DUPLICATE_COMPONENT`).
  3. **Edit Tarif Nasional (`PUT /api/pricing/samsat/:id`):** Mengubah tarif acuan nasional.
  4. **Override Tarif Per-Samsat (`PUT` / `DELETE /api/pricing/samsat-tariffs`):** Nilai yang disamakan dengan tarif nasional atau dikosongkan (`null`) otomatis menghapus baris override di `samsat_operational_tariffs` (idempoten); nilai berbeda di-upsert per `(samsat_id, pricing_item_id, tipe_kendaraan)`.
- **Biaya Layanan (`/api/pricing/services*`):**
  - Mengelola konfigurasi biaya jasa & komponen per pasangan `(serviceId, samsatId)`. Menolak duplikasi (`409 DUPLICATE_CONFIG`) atau Samsat tidak ada (`404 SAMSAT_NOT_FOUND`).
  - **Batch Replicate (`POST /api/pricing/services/batch-replicate`):** Menyalin konfigurasi ke semua kantor Samsat dengan kebijakan `PRESERVE_EXISTING_CUSTOM` atau `OVERWRITE_ALL`.
  - Di UI `BiayaLayanan.tsx`, modal aturan estimasi mengirim 1 `PUT` templat per kendaraan (`Mobil` & `Motor`) lalu menjalankan `applyConfigToAllSamsats` (`applyBiayaLayanan: false, applyKomponenSamsat: true`).

### 2.3 Wilayah Administratif & Kantor Samsat (`WilayahSamsatManager.tsx`, `wilayahController.ts`)
- **Wilayah (`GET /api/wilayah`):** Referensi baca-saja **514 kabupaten/kota Kemendagri 2025**.
- **Kantor Samsat (`/api/samsat/offices`):**
  - Tambah/ubah memvalidasi keberadaan `kode_kabupaten_kota` (`404`), menormalisasi nama kantor (`normalizeSamsatOfficeName`), dan mensanitasi URL Google Maps (`sanitizeGoogleMapsUrl`).
  - Hapus menolak **`409 Conflict`** bila kantor Samsat masih dirujuk oleh `service_pricing_configs`, `samsat_operational_tariffs`, atau `orders`.
  - **Ketidaksesuaian In-Memory Seeding (`pricingStore.addSamsat`):** Penambahan kantor Samsat hanya memanggil `POST /api/samsat/offices`, lalu menyemai baris default 7 layanan hanya di memori Frontend (`this.biayaLayananRows`) tanpa memanggil `POST /api/pricing/services`, sehingga konfigurasi default tersebut hilang saat reload kecuali diedit eksplisit.

### 2.4 Master Metode Pembayaran (`MetodePembayaranMaster.tsx`, `paymentMethodService.ts`)
- **Jenis Saluran Diizinkan:** Hanya `"Tunai"` dan `"Transfer Bank"`.
- **Aturan Bisnis & Validasi:**
  1. **Single Active Tunai:** Sistem hanya mengizinkan maksimal **1 entri `Tunai` berstatus `Aktif`** (`409 DUPLICATE_TUNAI`).
  2. **Unik Rekening Bank:** Menolak pasangan `(LOWER(bank), nomor_rekening)` ganda (`409 DUPLICATE_ACCOUNT`).
  3. **Enable / Disable (`PATCH /api/payment-methods/:id/status`):** Mengubah `"Aktif"` ↔ `"Nonaktif"` (memblokir saluran nonaktif pada pembuatan order & pembayaran baru).
  4. **Hapus (`DELETE /api/payment-methods/:id`):** Ditolak **`409 CANNOT_DELETE_REFERENCED_PAYMENT_METHOD`** jika sudah dipakai di `kas_kantor`, `kas_messenger`, `pengeluaran`, atau `invoice_payments`; dialog UI menyediakan tombol fallback *"Nonaktifkan"*.

### 2.5 Master Estimasi & Kalkulator (`EstimationMasterManager.tsx`, `EstimatorR4Tahunan.tsx`, `EstimatorR2Tahunan.tsx`, `EstimatorExtended.tsx`)
- Mengelola **10 templat kanonikal** (5 jenis layanan × R4/R2) melalui `/api/estimation/templates`.
- `estimationStore.ts` menserialkan penulisan per `templateId` lewat `writeQueues` + nomor urut dan melakukan *rollback* state UI bila `PUT` backend gagal.
- Mendukung toggle aktif komponen, toggle `includesInTotal`, penambahan/penghapusan komponen manual (komponen `valueType === "formula"` atau memiliki `ruleId` dilindungi), serta reset per templat/massal.
- **Ketidaksesuaian Label UI:** `EstimatorR4Tahunan.tsx:642` masih menampilkan subjudul `"tersimpan otomatis di browser"`, padahal aksi simpan memanggil `PUT /api/estimation/templates/:id` ke backend.

### 2.6 Dampak Master Data terhadap Alur Operasional

<!-- DIAGRAM: D-17-01 | Dampak Master Data terhadap Alur Operasional (Source: 17-MASTER-DATA-AND-ADMIN-WORKFLOW.md) -->


---

## 3. Alur Manajemen Karyawan, Pengguna & Penghapusan Permanen

### 3.1 Manajemen Karyawan (`MasterDataContent.tsx`, `karyawanPenggunaAdapter.ts`, `employeeService.ts`)
- **Pemisahan Entitas:** Tabel `employees` menyimpan profil HR/operasional (NIK, jabatan, wilayah, gaji, status karyawan), terpisah dari kredensial autentikasi di `users` (`users.employee_id -> employees.id`).
- **Validasi Backend (`employeeService.ts:34–264`):**
  1. NIK KTP wajib tepat 16 digit (`/^\d{16}$/`, `400 INVALID_NIK`) dan unik (`409 NIK_ALREADY_EXISTS`); gaji pokok tidak boleh negatif (`400 INVALID_SALARY`).
  2. **Anti-Eskalasi SVP:** Membuat/mengubah/mempromosikan ke atau menghapus `jabatan === "SVP"` hanya boleh dilakukan **`administrator` (SVP)** (`403 FORBIDDEN`).
  3. **Provisioning Akun Otomatis:** Jika `createAccount && email` diberikan, transaksi `BEGIN IMMEDIATE` sekaligus membuat akun di `users` dengan kata sandi awal format `DDMMYYYY` dari `tgl_lahir` (fallback `"admin123"`).
  4. **Sinkronisasi Cermin (`employees` → `users`):** Memperbarui `nama_lengkap`, `jabatan`, atau `avatar_url` pada `employees` otomatis disinkronkan ke baris `users` tertaut.
  5. **Pemblokir Hapus (`ACTIVE_OPERATIONAL_BLOCKER`):** `DELETE /api/employees/:id` ditolak jika karyawan tercatat di `messenger_reimbursements`, `payroll_history`, atau `messengers`.
- **Ketidaksesuaian UX di Frontend (`MasterDataContent.tsx` & `karyawanPenggunaAdapter.ts`):**
  1. `addKaryawan()` & `updateKaryawan()` memutakhirkan array lokal dan menampilkan `toast.success` **secara sinkron tanpa `await`** terhadap `apiEmployeeProvider` — sehingga error backend (mis. NIK != 16 digit atau duplikat) hanya masuk `console.error`.
  2. Tombol hapus pada tab Karyawan di `MasterDataContent.tsx:210–213` membuka `PermanentErasureDialog` (khusus `administrator`), bukan memanggil `DELETE /api/employees/:id`, sehingga peran `admin` akan menerima `403`.

### 3.2 Manajemen Pengguna & Akun Portal Pelanggan (`ManajemenPengguna.tsx`, `userRoutes.ts`, `userService.ts`)
- **Akun Staf (`/api/users`):**
  - Hanya `administrator` & `admin` (`manajemen-pengguna:manage`), dengan proteksi mutlak bahwa akun SVP tidak dapat diubah/dihapus/di-reset oleh non-SVP (`403 FORBIDDEN`). Larangan hapus diri sendiri (`400`).
  - **Hapus Pengguna (`deleteUser`, `userService.ts:142–187`):** Memeriksa riwayat di `messenger_reimbursements`, `kas_messenger`, `audit_logs`, dan `orders.data_json`. Jika ada jejak riwayat → **soft-deactivate (`status = "Nonaktif"`)**; jika bersih → **hard delete**.
  - **Reset Password (`POST /api/users/:id/reset-password`):** Menetapkan sandi baru dari tanggal lahir `employees.tgl_lahir` (`DDMMYYYY`, fallback `"01011990"`) tanpa mengembalikan plaintext di response API (UI menampilkan hasil kalkulasi tanggal lahir lokal setelah server sukses).
- **Akun Portal Pelanggan Web (`GET /api/users/customers`, `PATCH /api/users/customers/:customerId/status`):**
  - Daftar akun `customers` + `customer_accounts` dapat dilihat oleh `administrator`, `admin`, `finance` (`manajemen-pengguna:view`); pengubahan status `AKTIF` ↔ `NONAKTIF` hanya oleh `administrator` & `admin` (`manage`).
- **Ketidaksesuaian UI Pengguna, Pengaturan & Profil:**
  - `ManajemenPengguna.tsx:213–230` memanggil `activateAccount`/`deactivateAccount` tanpa `await` dan menampilkan toast sukses langsung; baris `151` menganggap missing `auth_user` lokal sebagai `isAdministrator = true` (backend tetap memblokir).
  - `Settings.tsx:40, 543–554`: switch **2FA OTP** hanya state React lokal (`useState(false)`), belum tersambung ke backend.
  - `Profile.tsx:89–112, 328–352`: `handleSave` memanggil `PUT /api/users/:id` yang ditolak `403` untuk `finance`/`messenger` sambil tetap menampilkan `toast.success`; tombol kamera avatar belum memiliki handler; panel `"Aktivitas Terakhir"` memakai data statis placeholder.

### 3.3 Penghapusan Permanen Akun / PII (*Permanent Erasure* — `PermanentErasureDialog.tsx`, `permanentErasureService.ts`)
- **Otorisasi:** **Eksklusif `administrator` (SVP)** + wajib konfirmasi teks persis `"HAPUS PERMANEN"`.
- **Preflight & 6 Pemblokir Keras (`GET /api/users/:id/permanent-erasure-preflight` → `422 ERASURE_BLOCKED`):**
  1. `SELF_DELETION_PROHIBITED`
  2. `LAST_ADMINISTRATOR_PROTECTION` (harus menyisakan minimal 1 admin/SVP aktif lain)
  3. `ACTIVE_MESSENGER_TASKS` (`messenger_tasks` berstatus `DITUGASKAN`/`MENUJU_LOKASI`)
  4. `OUTSTANDING_PETTY_CASH` (`|saldo kas_messenger| > 0`)
  5. `UNFINISHED_REIMBURSEMENTS` (klaim belum `Dibayar`/`Ditolak`)
  6. `ACTIVE_ORDERS_ASSIGNED` (order aktif non-`Selesai`/non-`Batal` dengan kurir tertaut/terkunci)
- **Eksekusi Atomik (`POST /api/users/:id/permanent-erasure`):**
  1. Mengantrekan penghapusan file avatar pribadi (tidak pernah menyentuh dokumen pelanggan/transaksi) ke `file_deletion_jobs`.
  2. Dalam transaksi `BEGIN IMMEDIATE`: mengecek ulang 6 pemblokir (`422 ERASURE_BLOCKED_CONCURRENT`), menetralkan referensi & PII (`[Petugas Dihapus]` / `[Kurir Dihapus]` / `NULL`) di seluruh tabel transaksi serta melakukan *JSON cleansing* terstruktur pada `orders.data_json`, membersihkan `audit_logs` target & menganonimkan nama di log lain, menghapus baris `users`/`employees`/`messengers`, memeriksa `PRAGMA foreign_key_check`, lalu mencatat tepat 1 log keamanan bebas-PII (`PERMANENT_ERASURE_EXECUTED`).
  3. Pasca-commit: memproses `file_deletion_jobs`; jika ada file gagal di-unlink, mengembalikan `status: "DATABASE_COMPLETED"` (`fileCleanupPending: true`) yang dapat diulang lewat `POST /api/users/file-deletion-jobs/:jobId/retry`.

---

## 4. Alur Pengelolaan Hak Akses Dinamis (`AccessManagement.tsx`, `permissionController.ts`)

1. **Inisialisasi & Mode Baca-Saja:** `AccessManagement.tsx` memuat matriks terkini (`GET /api/permissions`), hanya menampilkan **2 kartu peran yang boleh diubah: `admin` dan `finance`** (peran `administrator`/SVP bersifat *non-editable*, sedangkan `messenger` tidak diekspos di kartu editor).
2. **Aturan Edit UI (`AccessManagement.tsx:198–238`):**
   - Mengklik *"Edit Hak Akses"* membuka checkbox.
   - Mematikan `view` otomatis mematikan `manage`; menyalakan `manage` otomatis menyalakan `view`.
   - Toggle `manage` pada `access-management` dikunci agar tidak ada eskalasi hak akses RBAC oleh non-SVP.
   - Berpindah peran saat ada perubahan belum disimpan memicu dialog konfirmasi.
3. **Penyimpanan & Reset (`PUT /api/permissions/:role`, `POST /api/permissions/reset`):**
   - Backend (`permissionController.ts`) wajib `administrator` (SVP), memvalidasi lewat `permissionValidator` (menolak `"svp"`/`"administrator"` dengan `403`, menolak `"messenger"` dengan `400`, memblokir `access-management.manage === true` dan `stage6_supervisi === true`), mencatat `UPDATE_PERMISSIONS` beserta *before/after diff* ke `audit_logs`.
   - **Celah OCC:** Backend mendukung `expectedVersion` / `lastUpdatedAt` (`409 CONCURRENCY_CONFLICT`), namun `AccessManagement.tsx:250` belum mengirimkan kedua field tersebut saat `saveRolePermissions()`.

---

## 5. Diagram Alur Manajemen Pengguna, RBAC & Permanent Erasure (Mermaid)

<!-- DIAGRAM: D-17-02 | Diagram Alur Manajemen Pengguna, RBAC & Permanent Erasure (Mermaid) (Source: 17-MASTER-DATA-AND-ADMIN-WORKFLOW.md) -->


---

## 6. Ringkasan Evidence & Kepercayaan

- **Status Keseluruhan:** **Confirmed** — seluruh alur Master Data, validasi tarif/rekening, karyawan/pengguna, RBAC, dan penghapusan permanen terverifikasi di source code.
- **Diskrepansi Kunci:**
  1. Mutasi di `MasterDataContent.tsx` (`addKaryawan`, `updateKaryawan`), `ManajemenPengguna.tsx` (`activateAccount`/`deactivateAccount`), dan `Profile.tsx` (`handleSave`) melakukan panggilan API tanpa menunggu respons sebelum menampilkan `toast.success`.
  2. Tombol hapus di tab Karyawan mengarah ke `PermanentErasureDialog` (`administrator`-only), memblokir `admin` memakai `DELETE /api/employees/:id`.
  3. `pricingStore.addSamsat` hanya menyemai default `biayaLayananRows` di memori klien tanpa persistensi ke `service_pricing_configs`.
  4. `AccessManagement.tsx` belum mengirim `expectedVersion` / `lastUpdatedAt` walau backend mendukung OCC `409 CONCURRENCY_CONFLICT`.
  5. Switch 2FA di `Settings.tsx` dan panel *"Aktivitas Terakhir"* di `Profile.tsx` belum terhubung ke backend.

# Chapter 18: Document, Notification & Audit Workflows {#ch-18}

<div class="source-trace">Primary Source: docs/technical-documentation/18-DOCUMENT-NOTIFICATION-AND-AUDIT-WORKFLOW.md</div>


## 1. Alur Unggah, Penyimpanan & Penghapusan Dokumen (`documents`)

### 1.1 Unggah Berkas (`POST /api/documents/upload`)
- **Trigger:** Operator mengunggah dokumen order/pembayaran/cashback dari UI desktop (`OrderTracking.tsx`, `FinanceAddPage.tsx`, `FinanceContent.tsx`), atau pelanggan mengunggah lampiran via `POST /api/v1/public/orders` (hingga 12 berkas).
- **Pipeline Validasi & Penyimpanan (`documentRoutes.ts:28–66`, `documentService.ts:42–160`, `localDiskDocumentStorage.ts:16–125`):**
  1. **Middleware Filter:** `requireAuth` + `uploadRateLimiter` + `multer.memoryStorage()` (batas 1 file, `CONFIG.MAX_FILE_SIZE_BYTES` → `400 FILE_TOO_LARGE`). Ekstensi berbahaya (`.exe`, `.dll`, `.bat`, `.cmd`, `.sh`, `.php`, `.js`, `.mjs`, `.vbs`, `.ps1`, `.jar`, `.msi`, `.scr`, `.com`, `.phtml`) langsung ditolak (`400 DISALLOWED_FILE_EXTENSION`).
  2. **Validasi Konten & Relasi (`documentService.ts`):** Memeriksa integritas referensi `orderNo` / `invoiceId` (`404 ORDER_NOT_FOUND`, `404 INVOICE_NOT_FOUND`, `400 INVOICE_ORDER_MISMATCH`) serta memvalidasi *magic bytes* file lewat `validateUploadedDocument()`.
  3. **Penulisan ke Disk (`LocalDiskDocumentStorage.saveFile`):** Mengizinkan ekstensi `.pdf`, `.jpg`, `.jpeg`, `.png`, `.webp`, menghasilkan nama unik `${UUID}${ext}` dengan izin file `0o640` di `CONFIG.UPLOAD_DIR` (dilindungi *path traversal guard* `getFilePath`), dan menghitung hash **SHA-256**.
  4. **Transaksi DB & Orphan Cleanup:** Di dalam `runInTransaction`, menyisipkan baris ke tabel `documents` (`is_active = 1`) dan me-reset persetujuan dokumen order (`stage5Verified: false`, `stage6Approved: false`). Apabila transaksi database gagal (`L113–133`), file yang baru ditulis di disk langsung dihapus oleh `storage.deleteFile(stored.storageName)` sebelum melempar `500 STORAGE_ERROR`.

### 1.2 Penautan & Soft-Delete Dokumen
- **Penautan Ulang (`PATCH /api/documents/:id/link-order`, `documentService.ts:409–521`):** Memvalidasi konsistensi dokumen-order-invoice secara idempoten, memperbarui `documents.order_no`, membatalkan approval Stage 5/6 pada order lama & baru, serta mencatat `DOCUMENT_LINK_UPDATED`.
- **Hapus Dokumen (`DELETE /api/documents/:id`, `documentService.ts:263–319`):** Diizinkan untuk `administrator`, `admin`, atau pengunggah awal (`doc.uploadedById === uid`). Melakukan **soft-delete (`is_active = 0`)** dengan **mempertahankan file fisik di disk** demi integritas audit, lalu membatalkan status `documentApproval` pada order terkait. *(Pengecualian penghapusan fisik disk hanya terjadi untuk file avatar pribadi pada `permanentErasureService.ts` melalui `file_deletion_jobs`).*

---

## 2. Alur Akses Dokumen & Siklus Tiket *In-Memory* (`documentTicketService.ts`)

### 2.1 Mekanisme Penerbitan & Konsumsi Tiket (`POST /api/documents/:id/ticket`)
Untuk menghindari penyisipan token JWT di URL query string (`<img>` / `<iframe>`), sistem memakai tiket sementara berumur pendek:

1. **Penerbitan (`POST /api/documents/:id/ticket`, `documentController.ts:74–143`):**
   - Wajib autentikasi (`requireAuth`) + **cek anti-IDOR ketat**:
     - `administrator` dan `finance`: akses penuh.
     - `admin`: hanya jika dokumen terkait `orderNo` atau diunggah oleh dirinya sendiri (`doc.uploadedById === uid`).
     - `messenger`: hanya jika `doc.orderNo` tertaut ke tugas kurir miliknya (`assignedMessengerId`, `deliveryMessengerId`, atau pencocokan nama bila ID kosong).
   - `documentTicketService.createTicket()` (`L49–76`) membuat token acak `tkt_<64 hex char>`, dengan **TTL bawaan 60 detik** (`CONFIG.TICKET_TTL_SECONDS`) serta batas pemakaian:
     - **`operation === "preview"` → `maxUses = 30`** (mendukung permintaan parsial / range PDF).
     - **`operation === "download"` → `maxUses = 1`** (sekali pakai).
2. **Validasi Streaming (`GET /api/documents/:id/preview` & `/download`, `documentController.ts:17–54, 237–313`):**
   - Kedua rute ini **tidak** memasang middleware `requireAuth`, melainkan memanggil `resolveDocumentUser()` yang menerima **Bearer JWT ATAU parameter `?ticket=...`**.
   - `validateTicket()` (`documentTicketService.ts:82–143`) memeriksa format `tkt_*`, belum masuk `usedTickets`, belum kedaluwarsa (`Date.now() <= expiresAt`), cocok `documentId`, serta cocok `operation`. Saat `usedCount >= maxUses`, tiket dipindahkan ke `usedTickets` (`TICKET_ALREADY_USED`).
   - Background interval tiap **30 detik** (`sweepExpired`, `.unref()`) membersihkan tiket kedaluwarsa dan membatasi ukuran `usedTickets` maksimal 5.000 entri.
   - Header keamanan: `/preview` mengirim `Content-Disposition: inline`, `Accept-Ranges: bytes`, `X-Content-Type-Options: nosniff`, dan CSP `frame-ancestors`; `/download` mengirim `Content-Disposition: attachment` dan `Content-Security-Policy: default-src 'none'; sandbox;`.
3. **Alur di Frontend (`DocumentPreviewModal.tsx` & `OrderHistoryDocumentDialog.tsx`):**
   - `DocumentPreviewModal.tsx:98–112` memanggil `getAuthenticatedPreviewUrl(docId)` (`POST /:id/ticket` → `/preview?ticket=...`), namun tetap mengirim header `Authorization: Bearer <token>` pada `fetch`, mengonversi hasil menjadi Blob Object URL (dan me-revoke URL saat modal ditutup).

### 2.2 Ketidaksesuaian Skema vs. Runtime pada Tiket Dokumen
- **In-Memory Only vs. Tabel `document_tickets`:** Seluruh siklus tiket aktif di `documentTicketService.ts` berjalan **100% di memori (`Map`)** — hilang saat server restart dan tidak dibagikan lintas proses. Sementara itu, tabel `document_tickets` yang ada di `schema.ts:718–731` **tidak pernah dibaca maupun ditulis** oleh `documentTicketService.ts` atau controller mana pun (hanya disentuh oleh erasure/reset utility).

<!-- DIAGRAM: D-18-01 | Ketidaksesuaian Skema vs. Runtime pada Tiket Dokumen (Source: 18-DOCUMENT-NOTIFICATION-AND-AUDIT-WORKFLOW.md) -->


---

## 3. Alur Notifikasi (*In-App* vs. Pengaturan & Log SMTP)

Inspeksi kode membedakan secara tegas dua mekanisme notifikasi yang terpisah:

### 3.1 Notifikasi *In-App* Berbasis Klien (`NotificationPopover.tsx`, `notificationAdapter.ts`)
- Tidak berasal dari endpoint backend. `notificationAdapter.ts:96–170` menurunkan daftar notifikasi secara dinamis di browser dari:
  1. `financeStore.getTagihanList()` dengan `status !== "Lunas" && billingStatus !== "COMPLETED"` (`type: "tagihan"`, prioritas `"high"` jika `sisa >= 3.000.000` atau jatuh tempo > 3 hari).
  2. `orderStore.getOrdersByStage("Verifikasi")` dengan `tipePembayaran === "Bayar di Awal" && !isPaymentVerified` (`type: "reminder"`, prioritas `"high"`).
- **Status Dibaca / Belum Dibaca:** Disimpan lokal di `localStorage` browser (`sun89_read_notification_ids`, `notificationAdapter.ts:31–63`), tidak disinkronkan ke server atau antar-perangkat.

### 3.2 Pengaturan Notifikasi & Riwayat Pengiriman Email SMTP (`notificationRoutes.ts`, `notificationConfigService.ts`)
- **Hak Akses (`notificationRoutes.ts:18–47`):**
  - `GET /api/notifications/settings`: semua peran (`administrator`, `admin`, `finance`, `messenger`) dapat melihat status.
  - `PUT /api/notifications/settings`, `POST /api/notifications/test-email`, `GET /api/notifications/logs`: **eksklusif `administrator` (SVP)**.
- **Temuan Kritis Pengiriman Email SMTP (`notificationConfigService.ts:29–136`):**
  1. **`package.json` tidak memiliki `nodemailer` atau library SMTP apa pun.** `notificationConfigService.ts` hanya mengecek keberadaan `process.env.SMTP_HOST`, `SMTP_PORT`, `SMTP_USER`, `SMTP_PASS`, `SMTP_FROM`/`EMAIL_FROM` untuk status `"ONLINE"` / `"OFFLINE"`.
  2. **`sendTestEmail` (`L87–136`) tidak mengirimkan email nyata:** Jika variabel SMTP kosong, ia menulis log `"GAGAL"` ke `notification_logs`; jika variabel terisi, ia langsung menulis log `"BERHASIL"` ke `notification_logs` tanpa koneksi SMTP aktual.
  3. **Tidak Ada Pemicu Otomatis Event Bisnis:** `notificationConfigService` dan `dbNotificationSettingsRepository.addLog()` **tidak pernah dipanggil** oleh `orderService`, `financeService`, atau scheduler latar belakang apa pun.

---

## 4. Alur Audit Log & Immutability (`auditRoutes.ts`, `auditService.ts`, `AuditLog.tsx`)

1. **Pencatatan Server-Side (`auditService.ts:14–30`):**
   - Service bisnis (`orderService`, `financeService`, `messengerService`, `employeeService`, `userService`, `pricingService`, `serviceService`, `estimationService`, `permissionController`, `permanentDeleteService`, `permanentErasureService`) langsung menulis ke `audit_logs`.
   - Pada endpoint `POST /api/audit-logs`, `auditService.recordLog()` mengganti identitas aktor (`userId`, `userName`, `userRole`) dari token terverifikasi `req.user` (`L15–18`).
2. **Penegakan Immutability (`auditRoutes.ts:27–56`, `BD-RBAC-01`):**
   - Seluruh jalur penghapusan riwayat aktivitas (`DELETE /api/audit-logs`, `POST /api/audit-logs/clear`, `DELETE /api/audit-logs/clear`) **ditolak keras dengan HTTP `405 AUDIT_LOG_IMMUTABLE`** bagi **semua peran termasuk `administrator` (SVP)**.
   - Di Frontend, `AuditLog.tsx` menampilkan badge *"Audit Trail Imutabel"* beserta fitur ekspor CSV & cetak PDF, serta `auditLog.clearLogsOnServer()` (`auditLog.ts:214–215`) langsung melempar error penolakan sebelum mencapai kode fetch legacy.
3. **Kode Mati / Anomali yang Teridentifikasi:**
   - **Dead Code Clear & Security Logs Backend:** `auditRoutes.ts:7` masih mengimpor `clearAuditLogs` (yang menulis `ACTIVITY_HISTORY_CLEARED` ke `security_audit_logs`), namun tidak pernah me-mount handler tersebut. `dbAuditRepository.getSecurityLogs()` (`L119–127`) juga belum memiliki endpoint HTTP untuk dibaca UI.
   - **Duplikasi Log Client-Side:** Beberapa store frontend (`pricingStore.ts`, `estimationStore.ts`, `karyawanPenggunaAdapter.ts`, `AccessManagement.tsx`) masih memanggil `auditLog.log(...)` secara terpisah dengan metadata/aktor statis (seperti `"usr-admin"` di cache optimistis) padahal endpoint backend terkait sudah mencatat audit log otoritatif di server.
   - **Dialog Placeholder di `AuditLog.tsx:524–653`:** Tombol *"Lihat Dokumen PDF"* dan *"Cetak Invoice"* pada modal detail log order membuka dialog contoh statis (`"BP DEDE"` / `BJ_25-09_1915`), bukan data PDF/invoice dinamis milik log terkait.

---

## 5. Ringkasan Evidence & Kepercayaan

- **Status Keseluruhan:** **Confirmed** — perilaku upload, magic-bytes, penyimpanan lokal, tiket in-memory, notifikasi, serta immutability audit log dibuktikan langsung dari kode sumber.
- **Diskrepansi Kunci:**
  1. Tiket dokumen runtime memakai `Map` in-memory (`documentTicketService.ts`), bukan tabel SQLite `document_tickets`.
  2. Notifikasi in-app bersifat 100% client-derived dengan status baca di `localStorage`, sedangkan SMTP test email/logs belum menggunakan `nodemailer` maupun dipicu oleh event order/finance otomatis.
  3. `security_audit_logs` ada di skema dan repository tanpa route GET aktif, sementara `AuditLog.tsx` masih menyisakan tombol preview/invoice contoh statis pada modal detail.

# Chapter 19: Cross-Role Handoffs & Exception Flows {#ch-19}

<div class="source-trace">Primary Source: docs/technical-documentation/19-CROSS-ROLE-AND-EXCEPTION-WORKFLOW.md</div>


## 1. Peta Handoff Lintas Peran (*Cross-Role Handoffs*)

Daftar berikut hanya mencatat *handoff* yang **terbukti secara langsung pada rute, service, dan struktur state aplikasi**:

### H1 — Pelanggan Publik (`CUSTOMER_WEB`) → Admin / SVP
- **Trigger & Sumber:** `POST /api/v1/public/orders` (`publicController.ts:330–878`).
- **Tujuan & Aktor Penerima:** Masuk ke modul `Order Tracking` (`orders` Stage 1 `Verifikasi` atau Stage 3 jika `Datang Langsung`) serta `Finance` (`finance_invoices`), ditangani oleh **`admin` / `administrator`**.
- **Data Ditransfer:** Identitas pelanggan (`customer_id`), kendaraan (`vehicle_id`), `serviceRequirementsSnapshot`, kalkulasi harga sisi server (`calculatePublicOrderPricing`), serta lampiran `documents` yang ditautkan ke `order_no`.
- **Kriteria Selesai / Exception:** Order tampil di antrean Verifikasi Admin; kegagalan tulis order memicu kompensasi `softDelete` atas dokumen yang terlanjur terunggah.

### H2 — Admin / SVP → Messenger (Penugasan & Open Pool)
- **Trigger & Sumber:** Pengisian kurir di `BuatOrder.tsx`, `OrderTracking.tsx`, atau aksi *Assign* / *Reassign* di `MessengerTask.tsx` (`POST /api/orders/:orderNo/tasks/:taskType/reassign`).
- **Tujuan & Aktor Penerima:** Masuk ke `MessengerWorkspace` (`GET /api/messenger/my-tasks` pada tab `daftar-tugas`), diterima oleh **`messenger`** (baik penugasan langsung `PENDING` maupun kolam terbuka tanpa kurir).
- **Data Ditransfer:** Tugas turunan `orders.data_json` (`Jemput Dokumen`, `Proses Samsat`, `Jemput Hasil Samsat`, atau `Pengantaran Dokumen`) dengan **`biayaJasa` & `finalBiayaJasa` di-strip menjadi `0`** sebelum dikirim ke kurir (`messengerService.ts:1241–1247`).
- **Exception:** Klaim bersamaan memicu `409 TASK_ALREADY_ACCEPTED`; kurir tanpa `employeeId` kanonikal diblokir (`403`).

### H3 — Messenger → Admin / SVP (Hasil Lapangan, Release, Kendala & Revisi Biaya)
- **Trigger & Sumber:** Aksi di `MessengerWorkspace`: `pickup/complete`, `samsat/complete`, `samsat-pickup/complete`, `delivery/complete`, `*/release`, `samsat-pickup/kendala`, atau perubahan harga komponen Samsat (`PUT /api/orders/:orderNo`).
- **Tujuan & Aktor Penerima:** `OrderTracking.tsx` & `MessengerTask.tsx` dikelola **`admin` / `administrator`**.
- **Perubahan State Kunci:**
  - Penyelesaian tugas kurir **tidak otomatis** memajukan Stage 2→3, 4→5, atau 7→8; Admin wajib menekan *Lanjut* (`POST /advance`).
  - Laporan `Kendala` mengunci `samsatPickupStatus = "Terkendala"` hingga **`admin`/`administrator`** mengeksekusi `POST /samsat-pickup/recover`.
  - Perubahan harga komponen oleh kurir tercatat sebagai revisi `sourceLayer: "MESSENGER"` (`approvalStatus: "MENUNGGU_PERSETUJUAN"`) di `order_cost_revisions`.

### H4 — Admin → SVP (`administrator`) → Admin (Stage 5 ↔ Stage 6 Supervisi)
- **Trigger & Sumber:** `admin` menyelesaikan Stage 5 via `POST /:orderNo/approve-documents` (`stage: 5`) + `POST /:orderNo/verify-cost`, lalu memanggil `POST /:orderNo/advance` ke Stage 6 (`isValidStage5ToSupervisiSubmission`, `auth.ts:399–400`).
- **Aktor Penerima & Otorisasi Keras:** Masuk antrean **`administrator` (SVP)** di Stage 6 (`Supervisi`). `admin` diblokir (`403`) di dalam Stage 6 maupun saat mencoba rollback melewati Stage 6 (`auth.ts:325–412`).
- **Handoff Balik SVP:**
  - **Disetujui (`approve-documents(6)` + `advance` Stage 6→7):** Menyetujui seluruh revisi biaya `order_cost_revisions` menjadi `DISETUJUI`, membuka kelayakan pembayaran invoice (`assertOrderPaymentEligible`), dan meneruskan order ke Stage 7 (`Pengantaran`) untuk dikelola Admin/Kurir.
  - **Ditolak / Rollback (`rollbackOrder` ke Stage `<= 4`):** SVP mengembalikan order ke Stage 4/5, menaikkan `samsatCycle++`, dan mengunci tugas lama `Jemput Hasil Samsat` menjadi `SUPERSEDED`.

### H5 — Order (Admin / SVP) ↔ Finance (Invoice, Verifikasi Biaya, Pembayaran & Refund)
- **Order → Finance:**
  1. Pembuatan order (`POST /api/orders`) langsung membentuk `finance_invoices` (`UNPAID` / `PENDING_VERIFICATION` jika `PARTIAL_ESTIMATE`).
  2. Stage 5 `verifyOrderCost` mengunci biaya final (`costVerificationStatus = "VERIFIED"`, `isDraftEstimate = false`).
  3. `cancelOrder` untuk order yang sudah memiliki `paidAmount > 0` otomatis mengalihkan tagihan menjadi `OVERPAID` + `refundStatus = "PENDING"` untuk ditindaklanjuti Finance pada antrean *Cashback / Refund*.
- **Finance / Admin → Order:**
  - `POST /api/orders/:orderNo/verify-payment` (`admin`, `finance`, `administrator`), `POST /api/finance/invoices/:id/pay` (`finance`, `administrator`), `cashback-payout`, dan `voidInvoicePayment` menyinkronkan `orders.data_json.payment`. *(Catatan: jalur ketat `verifyInvoicePaymentAtomic` pada `/api/finance/invoices/:id/payments/:paymentId/verify` belum dipakai UI dan tidak memutasi `orders.data_json`).*

### H6 — Messenger → Admin / Finance → SVP (Reimbursement & Kas Messenger)
- **Trigger:** Kurir (`messenger`) mengajukan klaim non-pajak via `POST /api/messenger/reimbursements` (`"Diajukan"`).
- **Handoff Review & Pencairan:** **`admin`, `finance`, atau `administrator`** meninjau (`PATCH /review` → `"Disetujui"`/`"Ditolak"`) dan mencairkan dana (`POST /pay` → `"Dibayar"`), yang menulis Kredit secara eksklusif ke **`kas_messenger`** (`payment_method_id = NULL`, tanpa menyentuh `kas_kantor`).
- **Eskalasi Void:** Hanya **`administrator` (SVP)** yang dapat membatalkan pencairan via `POST /reimbursements/:id/void`.

### H7 — Finance / Admin → SVP (`administrator`) (Eskalasi Aksi Destruktif & Sistem)
- Tindakan berikut membutuhkan eskalasi penuh ke **`administrator` (SVP)**:
  - **Void Pembayaran & Void Cashback** (`financeRoutes.ts:155–170`),
  - **Permanent Delete** entri `kas_kantor` / `kas_messenger` / `pengeluaran` / reimbursement (`permanentDeleteService.ts`),
  - **Permanent Erasure** akun karyawan/pengguna (`permanentErasureService.ts`),
  - **Ubah Matriks RBAC** (`PUT /api/permissions/:role`), dan
  - **Ubah Pengaturan / Uji SMTP / Baca Log Email** (`notificationRoutes.ts`).

> **Clarification — Handoff yang TIDAK Ada:** Tidak terdapat handoff transfer dana langsung antar kas (`POST /api/finance/transfer/*` mengembalikan `410 TRANSFERS_DISABLED`) maupun mekanisme delegasi balik terpisah dari SVP selain rollback order.

---

## 2. Diagram Handoff Lintas Peran (Mermaid)

<!-- DIAGRAM: D-19-01 | Diagram Handoff Lintas Peran (Mermaid) (Source: 19-CROSS-ROLE-AND-EXCEPTION-WORKFLOW.md) -->


---

## 3. Peta Global Penanganan Exception & Jalur Alternatif (*Exception Flows*)

| Kategori Exception | Contoh Kondisi & Kode Error | Mekanisme Penanganan Sistem | Evidence |
|---|---|---|---|
| **Validasi Input & Integritas File** | NIK != 16 digit (`INVALID_NIK`), alias bentrok (`CONFLICTING_ALIASES`), ekstensi berbahaya (`DISALLOWED_FILE_EXTENSION`), melebihi ukuran (`FILE_TOO_LARGE`), `totalBiaya <= 0` (`INVALID_PRICING`), catatan bebas kurir (`MESSENGER_NOTES_NOT_ALLOWED`), status `WAITING` tanpa `waitingReason` (`VALIDATION_ERROR`). | Ditolak di middleware/service (`400 Bad Request`). Catatan: anomali tax-floor (`totalBiaya < pkb * 0.9`) hanya berupa *warning* non-blocking di backend (`pricingSanityCheck.ts`). | `validation.ts`, `documentRoutes.ts`, `orderController.ts`, `pricingSanityCheck.ts` |
| **Otorisasi & Proteksi Field** | Token expired/akun nonaktif (`401 ACCOUNT_INACTIVE` / `REVOKED_IDENTITY`), pelanggaran stage/SVP (`403 FORBIDDEN`), manipulasi field terlarang (`403 PROTECTED_FIELD_VIOLATION`), akses tugas/kas kurir lain (`403 FORBIDDEN_TASK_ACCESS` / `FORBIDDEN_COURIER_ACCESS`). | Request ditolak; jika HTTP `401`, API provider memicu event `'sun89_auth_unauthorized'` untuk logout otomatis. | `auth.ts`, `aliasNormalizer.ts`, `messengerController.ts`, `financeService.ts` |
| **Duplikasi, Konkurensi & Idempotensi** | Payload berbeda pada `X-Idempotency-Key` sama (`422` / `409 IDEMPOTENCY_CONFLICT`), pemilik key beda (`403`), OCC versi payout/RBAC tidak cocok (`409 CONCURRENT_MODIFICATION` / `CONCURRENCY_CONFLICT`), double-accept tugas (`409 TASK_ALREADY_ACCEPTED`), rekening/komponen/Tunai ganda (`409`). | Replay respons aman untuk request identik; tolak payload bertabrakan. `BuatOrder` melakukan rollback memori (*anti-ghost*) jika `POST /orders` gagal. `payoutIntentManager` mempertahankan UUID lintas timeout/reload via status `UNKNOWN_OUTCOME`. | `orderService.ts`, `financeService.ts`, `permissionController.ts`, `payoutIntentManager.ts`, `apiOrderProvider.ts` |
| **Pelanggaran Siklus & Saldo** | Advance tanpa prasyarat (`400 PREREQUISITE_NOT_MET`, `SAMSAT_COMPONENTS_INCOMPLETE`, `SUPERVISI_NOT_APPROVED`), tugas siklus lama (`400 TASK_SUPERSEDED`), tugas `Terkendala`, hapus yang membuat saldo kas negatif (`409 NEGATIVE_BALANCE_VIOLATION`), hapus permanen dengan tanggungan aktif (`422 ERASURE_BLOCKED`). | Transaksi dibatalkan (`ROLLBACK` atomik di `runInTransaction`), menjaga konsistensi kas, order, dan FK. | `orderService.ts`, `cashLedgerCalculationService.ts`, `permanentDeleteService.ts`, `permanentErasureService.ts` |
| **Immutability & Fitur Dinonaktifkan** | Upaya hapus audit log (`DELETE /api/audit-logs`, `POST /clear`) atau transfer antar kas (`/api/finance/transfer/*`). | Ditolak deterministik dengan **`405 AUDIT_LOG_IMMUTABLE`** dan **`410 TRANSFERS_DISABLED`**. | `auditRoutes.ts:29–56`, `financeService.ts:3113–3125` |
| **Rate Limit, Timeout, & Sanitasi Error** | Burst API/login/upload (`429 TOO_MANY_REQUESTS`), timeout fetch klien 15s (`408 TIMEOUT`), offline (`0 NETWORK_ERROR`), DB terkunci (`503 SERVICE_UNAVAILABLE`), error tak terduga (`500 INTERNAL_SERVER_ERROR`). | `errorHandler.ts` menyamarkan error 500+, pesan SQLite, & path sistem di produksi. Di klien, `actionErrorClassifier.ts` mensanitasi token Bearer, JWT, path Windows/Unix, dan SQLite error sebelum tampil ke pengguna. | `rateLimiter.ts`, `errorHandler.ts`, `actionErrorClassifier.ts` |

### 3.1 Alur Penanganan Intent & Retry Payout (Exception Recovery Klien)

<!-- DIAGRAM: D-19-02 | Alur Penanganan Intent & Retry Payout (Exception Recovery Klien) (Source: 19-CROSS-ROLE-AND-EXCEPTION-WORKFLOW.md) -->


---

## 4. Ringkasan Evidence & Kepercayaan

- **Status Keseluruhan:** **Confirmed** — seluruh jalur *handoff* antarperan, pembatasan akses di setiap gerbang, dan jalur *exception* dari validasi input hingga transaksi database serta sanitasi klien ditelusuri langsung pada kode sumber.
- **Catatan Khusus UX Error Handling:** Berbeda dengan modul `Order` dan `Finance` yang mengimplementasikan pembatalan optimistis (*anti-ghost*) dan klasifikasi error penuh, beberapa aksi pada `MasterDataContent.tsx` (`addKaryawan`, `updateKaryawan`), `ManajemenPengguna.tsx` (`activate`/`deactivate`), dan `Profile.tsx` (`handleSave`) masih memakai pola *fire-and-forget* yang menampilkan `toast.success` tanpa menunggu error dari backend.

# Chapter 20: Phase C Assessment & UI–Backend Gaps {#ch-20}

<div class="source-trace">Primary Source: docs/technical-documentation/20-PHASE-C-WORKFLOW-REPORT.md</div>

> [!NOTE]
> **Editorial Note (`XDOC-01`):** Section 3 of source `20` refers to `18 berkas` in `server/src/routes/*.ts` and `controllers/*.ts`. Source verification confirms **17** route files (exporting **18** `Router` objects, mounted via **20** `app.use()` calls) and **17** controller files (`16` internal + `publicController.ts`), matching `02` and `31`.


## 1. Ruang Lingkup Phase C

Phase C memetakan alur penggunaan aplikasi (*user flow*), alur bisnis (*business workflow*), penegakan otorisasi berbasis peran (*role-based workflow*), *cross-role handoffs*, matriks transisi status, serta *exception flows* pada seluruh sistem **Admin SUN89**, meliputi:

1. Panel Operasional Desktop (`administrator`, `admin`, `finance`).
2. Workspace Lapangan Khusus Kurir (`messenger`).
3. API Portal Pelanggan Publik (`/api/v1/public`, `/api/public`).

---

## 2. Berkas Sumber Utama yang Diinspeksi

- **Frontend Core, Config & Sync:** `src/app/App.tsx`, `src/app/config/{appConfig,navigationConfig,routeConfig}.ts`, `src/app/context/NavigationGuardContext.tsx`, `src/app/utils/{useLiveSync.tsx,actionErrorClassifier.ts,auditLog.ts}`.
- **Frontend Auth, Dashboard & Pages:** `src/app/components/{Auth,Dashboard,NotFoundPage,BuatOrder,OrderTracking,OrderHistory,CostItemRevisionInfo,MutasiCostFields,OrderDocumentListSection,PermanentErasureDialog,MessengerTask,MessengerHistory,Finance,FinanceContent,FinanceAddPage,FinanceDetailPage,DataPenjualan,VoucherRefundDialog,InvoiceDialog,InvoiceA5Dialog,KwitansiA5Dialog,MasterData,MasterDataContent,MasterLayanan,HargaDasarSamsat,BiayaLayanan,WilayahSamsatManager,MetodePembayaranMaster,ManajemenPengguna,AccessManagement,Settings,Profile,DocumentPreviewModal,OrderHistoryDocumentDialog,AuditLog,NotificationHistory,NotificationPopover}.tsx`, `src/app/components/messenger/*.tsx`, `src/app/components/finance/*.tsx`, `src/app/components/estimation/*.tsx`.
- **Frontend Stores, Providers & Domain Logic:** `src/app/data/{permissionStore,orderStore,financeStore,messengerTaskAdapter,dashboardAdapter,karyawanPenggunaAdapter,serviceStore,pricingStore,estimationStore,paymentMethodStore,notificationAdapter,notificationSettingsStore}.ts`, `src/data/api/api*Provider.ts`, `src/domain/{order,messenger,finance}/*`.
- **Backend Routes, Middleware & Controllers:** `server/src/app.ts`, `server/src/config/defaultPermissions.ts`, `server/src/middleware/{auth,errorHandler,rateLimiter,validation}.ts`, serta 18 berkas di `server/src/routes/*.ts` dan `server/src/controllers/*.ts`.
- **Backend Services, Storage & Repositories:** `server/src/services/*.ts` (`authService`, `orderService`, `costRevisionTracker`, `orderCorrectionService`, `messengerService`, `financeService`, `canonicalInvoiceCalculator`, `cashLedgerCalculationService`, `invoicePaymentVerificationService`, `permanentDeleteService`, `permanentErasureService`, `documentService`, `documentTicketService`, `notificationConfigService`, `auditService`, `employeeService`, `userService`, `serviceService`, `pricingService`, `estimationService`, `paymentMethodService`), `server/src/storage/localDiskDocumentStorage.ts`, dan `server/src/repositories/db*.ts`.

---

## 3. Cakupan Deliverable & Workflow Phase C (`docs/technical-documentation/`)

| Dokumen | Cakupan Workflow | Status |
|---|---|---|
| **[12-USER-FLOW-OVERVIEW.md (Ch. 12)](#ch-12)** | Ruang lingkup, identifikasi 4 peran kanonikal + aktor portal publik, perbandingan matriks UI vs. backend, entry routing, dan peta lintas sistem. | Selesai |
| **[13-AUTHENTICATION-AND-APPLICATION-FLOW.md (Ch. 13)](#ch-13)** | Login PBKDF2-SHA512, validasi DB per-request, RBAC *fail-closed*, *Navigation Guard*, Dashboard, `LiveSyncManager`, & API portal publik. | Selesai |
| **[14-ORDER-WORKFLOW.md (Ch. 14)](#ch-14)** | Pembuatan order 2-langkah, idempotensi `CREATE_ORDER::`, Stage 1–8 (`Datang Langsung` → Stage 3), Stage 6 SVP-only, rollback & isolasi siklus `samsatCycle`, revisi biaya Stage 4–6, koreksi order, arsip & erasure. | Selesai |
| **[15-MESSENGER-WORKFLOW.md (Ch. 15)](#ch-15)** | Penurunan tugas dari `orders.data_json`, `Daftar Tugas` Pool vs. Terassign, `Jemput Dokumen`, `Proses Samsat` & *Right of First Refusal*, `Jemput Hasil Samsat` & `Kendala`, `Pengantaran Dokumen`, reimbursement via `kas_messenger`, & handoff ke Admin/SVP. | Selesai |
| **[16-FINANCE-WORKFLOW.md (Ch. 16)](#ch-16)** | Kalkulasi kanonikal invoice, `pay` vs. dua jalur `verifyPayment`, Data Penjualan 3-tab, Cashback/Refund + `payoutIntentManager` OCC, Void SVP-only, Kas Kantor, Pengeluaran, Kas Messenger, Permanent Delete Ledger, & Laba Rugi. | Selesai |
| **[17-MASTER-DATA-AND-ADMIN-WORKFLOW.md (Ch. 17)](#ch-17)** | CRUD Master Layanan, Harga Dasar R4/R2 & Tarif Samsat, Biaya Layanan, Wilayah & Samsat, Metode Pembayaran, Estimation Master, Karyawan, Pengguna, Akun Web Pelanggan, RBAC `AccessManagement`, & Permanent Erasure. | Selesai |
| **[18-DOCUMENT-NOTIFICATION-AND-AUDIT-WORKFLOW.md (Ch. 18)](#ch-18)** | Upload & magic-bytes, penyimpanan disk + orphan cleanup, tiket streaming in-memory 60s, notifikasi UI vs. log SMTP, & audit trail imutabel (`405`). | Selesai |
| **[19-CROSS-ROLE-AND-EXCEPTION-WORKFLOW.md (Ch. 19)](#ch-19)** | 7 jalur handoff lintas peran terverifikasi (`H1–H7`), peta klasifikasi exception global, dan alur recovery intent klien. | Selesai |
| **[20-PHASE-C-WORKFLOW-REPORT.md (Ch. 20)](#ch-20)** | Laporan penyelesaian Phase C, temuan, diskrepansi, *unknowns*, kepatuhan batasan, dan rekomendasi Phase D. | Selesai |
| **`README.md` *(Master Index)*** | Indeks diperbarui dengan status Phase C, tautan `12`–`20`, ringkasan cakupan, dan *Roadmap* terbaru (*Next: Phase D*). | Selesai |

---

## 4. Ringkasan Temuan Terkonfirmasi, *Partially Confirmed* & *Unknown*

### 4.1 Temuan Utama (*Confirmed*)
1. **Otorisasi Berlapis & Stage 6 SVP-Only Invariant:** Backend memverifikasi keberadaan user aktif SQLite di setiap request (`validateTokenAndUser`), menjaga `stage6_supervisi` terkunci untuk non-SVP (dengan izin khusus `admin` mendorong Stage 5 → antrean Stage 6), serta melarang `finance`/`messenger` dari `/advance` & `/rollback`.
2. **Isolasi Tugas & Kebijakan Anti-Catatan Kurir (`BD-WF-01`):** Tugas kurir diturunkan langsung dari `orders.data_json`; setiap penyelesaian oleh kurir menandai status tugas namun menunggu aksi eksplisit Admin untuk memajukan stage. Rollback `<= Step 4` menaikkan `samsatCycle` dan mengunci tugas lama menjadi `SUPERSEDED`. Seluruh input teks bebas dari kurir ditolak dengan `400 MESSENGER_NOTES_NOT_ALLOWED`.
3. **Pengaman Finansial Ketat:** Pembuatan order & pembayaran dilindungi `X-Idempotency-Key`, cashback memakai kombinasi idempotensi + OCC `expectedVersion` + Web Locks di klien (`payoutIntentManager`), pencairan reimbursement kurir hanya memotong `kas_messenger`, dan penghapusan permanen ledger/PII serta seluruh operasi `Void` terkunci eksklusif untuk `administrator` (SVP).

### 4.2 Item Berstatus *Partially Confirmed* & *Unknown*

| Item | Status | Keterangan |
|---|---|---|
| Perilaku UI Portal Pelanggan Publik (*Customer Web*) | **Unknown** | Hanya API backend `/api/v1/public` (`publicRoutes.ts`, `publicController.ts`) yang berada di repositori ini; antarmuka frontend publik tidak terdapat di folder `src/` ini. |
| Status runtime tabel `internal_transfers`, `laba_rugi_snapshots`, `messenger_tasks`, `document_tickets` pada DB produksi | **Confirmed Tidak Dipakai Runtime** *(isi historis DB: **Unknown**)* | Di kode sumber, `/finance/transfer/*` melempar `410 TRANSFERS_DISABLED`, sementara 3 tabel lainnya tidak memiliki operasi baca/tulis pada workflow operasional aktif. |
| Dampak konfigurasi `role_permissions` kustom yang telah diubah SVP di server live | **Unknown** | Nilai matriks default di `defaultPermissions.ts` terverifikasi; nilai aktual di database produksi tidak diperiksa sesuai batasan tanpa akses DB. |

---

## 5. Tabel Analisis Diskrepansi (*Discrepancy Analysis*)

| Finding | Source A | Source B | Observation | Confidence |
|---|---|---|---|---|
| **Transfer Antar Kas (`internal_transfers`)** | `financeRoutes.ts:301–316` & Phase B (`06`/`08`) | `financeService.ts:3113–3125` | Route `/transfer/messenger-to-office` dan `/office-to-messenger` terpasang di router, namun service secara eksplisit melempar `410 TRANSFERS_DISABLED` (*fitur dinonaktifkan*). | **Confirmed** |
| **Sumber Tugas Kurir (`messenger_tasks` vs. `orders.data_json`)** | Skema DDL `schema.ts:776` (`messenger_tasks`) & cleanup `dbOrderRepository:936` (`order_messenger_tasks`) | `messengerService.ts`, `orderService.ts`, `messengerTaskAdapter.ts` | Seluruh operasi baca/tulis tugas kurir runtime memakai `orders.data_json`, bukan tabel `messenger_tasks`; nilai `MENUNGGU_TAHAPAN_BERIKUTNYA` di `types.ts:19` juga tidak pernah dipancarkan. | **Confirmed** |
| **Tiket Dokumen (`document_tickets` vs. In-Memory `Map`)** | Skema DDL `schema.ts:718` (`document_tickets`) | `documentTicketService.ts:30–204` | Tiket preview (max 30 kali) dan download (1 kali, TTL 60 detik) disimpan 100% di `Map` memori dan hilang saat restart; tabel SQLite `document_tickets` tidak digunakan runtime. | **Confirmed** |
| **Notifikasi SMTP & Email Logs** | `Settings.tsx`, `NotificationHistory.tsx`, `notificationRoutes.ts` | `package.json`, `notificationConfigService.ts:87–136` | Tidak ada pustaka `nodemailer`/SMTP; `sendTestEmail` hanya mengecek env var dan menulis status ke `notification_logs` tanpa mengirim email; tidak ada modul bisnis yang memicu notifikasi email otomatis. | **Confirmed** |
| **Order Corrections Backend vs. UI** | `orderCorrectionRoutes.ts` & `orderCorrectionService.ts` | Komponen UI `src/` | Endpoint pengajuan & review koreksi order lengkap di backend, tetapi belum ada komponen UI di `src/` yang memanggilnya. | **Confirmed** |
| **Endpoint Finance Tanpa Pemanggil UI** | `financeRoutes.ts:55,106,122,146,284` | `FinanceContent.tsx`, `LabaRugiStatementView.tsx`, `financeStore.ts` | Endpoint `/laba-rugi`, `/cash-reconciliation`, `/cashback-history`, `/invoices/:id/complete`, dan `/finance/invoices/:id/payments/:id/verify` ada di backend, tetapi UI memakai kalkulasi klien atau jalur `/orders/:orderNo/verify-payment`. | **Confirmed** |
| **Audit Log Clear, Security Logs & Placeholder UI** | `auditRoutes.ts:29–56` (`405 AUDIT_LOG_IMMUTABLE`) | `auditController.clearAuditLogs`, `dbAuditRepository.getSecurityLogs`, `AuditLog.tsx:524–653` | Clear audit ditolak `405` dan `clearAuditLogs` tidak di-mount; `security_audit_logs` tak punya endpoint baca; `AuditLog.tsx` masih menyimpan modal contoh statis (`"BP DEDE"` / `BJ_25-09_1915`) dan beberapa store memicu `POST /api/audit-logs` ganda. | **Confirmed** |
| **Fire-and-Forget UX & Non-Persistent Settings** | `employeeService.ts`, `userRoutes.ts`, `permissionController.ts` | `MasterDataContent.tsx`, `ManajemenPengguna.tsx`, `Profile.tsx`, `Settings.tsx`, `AccessManagement.tsx` | Mutasi karyawan/aktivasi/profil menampilkan `toast.success` tanpa menunggu error API; tombol hapus karyawan mengarah ke `PermanentErasureDialog` (`administrator`-only); switch 2FA di `Settings` & *"Aktivitas Terakhir"* di `Profile` bersifat lokal/statis; `AccessManagement` belum mengirim `expectedVersion`. | **Confirmed** |
| **Drift Matriks Default & Label LiveSync / Estimator** | `permissionStore.ts`, `useLiveSync.tsx:512`, `EstimatorR4Tahunan.tsx:642`, `pricingStore.addSamsat` | `defaultPermissions.ts`, `useLiveSync.tsx:42`, `estimationRoutes.ts`, `wilayahController.ts` | Perbedaan kecil default `admin.settings` & `messenger.master-metode-pembayaran` (ditimpa setelah `/api/permissions`); tooltip LiveSync masih menyebut `8 dtk` padahal polling `45s`; `EstimatorR4Tahunan` masih menulis `"tersimpan otomatis di browser"`; `pricingStore.addSamsat` hanya menyemai 7 layanan di memori UI. | **Confirmed** |

---

## 6. Kepatuhan Batasan Ruang Lingkup Phase C

- **Tanpa Modifikasi Kode Aplikasi:** Tidak ada perubahan pada `src/`, `server/`, konfigurasi, skema database, migrasi, maupun `docs/user-manual/`.
- **Tanpa Akses Database & Rahasia:** Tidak membaca berkas `.sqlite`, `.db`, backup, `.env`, atau kredensial pengguna nyata.
- **Tanpa Eksekusi Test / Build / Runtime:** Tidak menjalankan unit test, E2E/Playwright, build, lint, typecheck, atau startup server.

---

## 7. Rekomendasi Fase Berikutnya (**Phase D**)

Tahap berikutnya adalah **Phase D — Application Flow & Data Flow Documentation** untuk memetakan secara rinci:
1. Perjalanan request–response & aliran data internal pada setiap lapisan (`UI Component` ↔ `Store / Adapter` ↔ `Provider / Direct fetch` ↔ `Middleware` ↔ `Controller` ↔ `Service` ↔ `Repository` ↔ `SQLite / Disk`).
2. Kontrak sinkronisasi dua arah (`orderStore` ↔ `financeStore`, `LiveSyncManager` `BroadcastChannel` + `localStorage`), mekanisme konsistensi transaksi (`BEGIN IMMEDIATE`), serta penanganan optimistik vs. pesimistik di seluruh modul.

<!-- PART_OPENER: Part IV: Application Flow & Data Flow (Phase D) -->

# Chapter 21: Application & Data Flow Overview {#ch-21}

<div class="source-trace">Primary Source: docs/technical-documentation/21-APPLICATION-DATA-FLOW-OVERVIEW.md</div>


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

<!-- DIAGRAM: D-21-01 | Diagram Gambaran Umum Aliran Data Aplikasi (Mermaid) (Source: 21-APPLICATION-DATA-FLOW-OVERVIEW.md) -->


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

1. **[22-FRONTEND-DATA-FLOW.md (Ch. 22)](#ch-22)** — Arsitektur state klien, pub/sub store, pola provider vs *direct fetch*, *optimistic vs pessimistic mutation*, *fire-and-forget*, sinkronisasi antar-store, dan batas cache `localStorage`.
2. **[23-API-REQUEST-LIFECYCLE.md (Ch. 23)](#ch-23)** — Urutan lengkap *request lifecycle* dari trigger UI → headers (`Authorization`, `X-Idempotency-Key`, `X-Expected-Version`) → rantai middleware Express → normalisasi & validasi → eksekusi & response envelope → parsing error klien.
3. **[24-BACKEND-DATA-FLOW.md (Ch. 24)](#ch-24)** — Pemrosesan internal backend, rantai transaksi `BEGIN IMMEDIATE`/`SAVEPOINT` & karantina koneksi, peta lengkap bypass controller/repository/raw SQL, serta serialisasi tanggal WIB & UTC.
4. **[25-ORDER-DATA-FLOW.md (Ch. 25)](#ch-25)** — Pergerakan data pembuatan order, idempotensi `CREATE_ORDER::`, penulisan ganda kolom proyeksi SQL vs `orders.data_json` (dan aturan *override* `mapRowToOrder`), transisi Stage 1–8, `order_cost_revisions`, `order_corrections`, arsip, & *trace table*.
5. **[26-MESSENGER-DATA-FLOW.md (Ch. 26)](#ch-26)** — Penurunan tugas dinamis dari `orders.data_json`, sanitasi `biayaJasa`, isolasi siklus `samsatCycle`, pemetaan `messengerTaskAdapter`, alur reimbursement ke `kas_messenger`, & *trace table*.
6. **[27-FINANCE-DATA-FLOW.md (Ch. 27)](#ch-27)** — Kalkulasi kanonikal server vs kalkulasi klien (`LabaRugi`, `CashReconciliation`), siklus bayar & 2 jalur verifikasi pembayaran, OCC + `payoutIntentManager`, kas berjalan, Void, & *trace table*.
7. **[28-MASTER-DATA-AUTH-DOCUMENT-DATA-FLOW.md (Ch. 28)](#ch-28)** — Resolusi tarif efektif 2-tahap, antrean tulis templat estimasi, hidrasi RBAC *fail-closed*, alur biner dokumen (`FormData` → magic bytes → Disk → Ticket Map → Blob URL), penghapusan permanen PII, notifikasi, & audit log.
8. **[29-SYNCHRONIZATION-ERROR-AND-RECOVERY-FLOW.md (Ch. 29)](#ch-29)** — Detail `LiveSyncManager` (45s poll, *focus debounce*, `BroadcastChannel`, dead listener `sun89_order_mutated`), klasifikasi & sanitasi error (`actionErrorClassifier` + `errorHandler`), mekanisme retry/OCC/Web Locks/`UNKNOWN_OUTCOME`, & batasan sinkronisasi.
9. **[30-PHASE-D-DATA-FLOW-REPORT.md (Ch. 30)](#ch-30)** — Laporan penyelesaian Phase D, ringkasan temuan arsitektur & bypass, tabel diskrepansi Phase A–D, item `Unknown`, kepatuhan batasan, & rekomendasi Phase E.

# Chapter 22: Frontend Data Flow & State Hydration {#ch-22}

<div class="source-trace">Primary Source: docs/technical-documentation/22-FRONTEND-DATA-FLOW.md</div>

> [!NOTE]
> **Editorial Note (`XDOC-05`):** While source `22` groups `samsat-offices` under `pricingStore → ApiPricingProvider`, Chapters 28, 31, 32, and 36 clarify that `GET /api/samsat/offices` uses `ApiPricingProvider` whereas `POST`/`PUT`/`DELETE /api/samsat/offices` use direct `fetch` inside `pricingStore`.


## 1. Siklus Inisialisasi State Frontend (*Boot & Hydration Flow*)

1. **Inisialisasi Sinkron (`src/app/App.tsx:107–157`):** Saat komponen `AppContent` di-mount, state awal (`isAuthenticated`, `userRole`, `userName`, `userId`, `employeeId`) dibaca langsung dari `localStorage.getItem("auth_token")` dan `localStorage.getItem("auth_user")` untuk mencegah pengalihan ke `/login` saat refresh halaman.
2. **Hidrasi Otoritatif & Pemuatan Store (`App.tsx:244–372`):**
   - `useEffect` memanggil `permissionStore.hydrateSession(userRole, { requireAuthoritativeSync: true })` (memasang status `"hydrating"` *fail-closed* untuk non-SVP) lalu `GET /api/auth/me`.
   - Jika valid, `initializeAuthorizedStores()` meningkatkan `initSessionGenerationRef.current` (mencegah *stale async race*), menunggu `permissionStore.initFromApi()`, lalu hanya memanggil `initFromApi()` / `initFromBackend()` / `refresh()` untuk store yang lolos `permissionStore.canAccessApiEndpoint(...)`.
3. **Pembersihan Sesi (`handleLogout`, `App.tsx:423–442` & `permissionStore.subscribe`):**
   - Saat logout atau `401` (`sun89_auth_unauthorized`), `auth_token` & `auth_user` dihapus; `orderStore`, `karyawanPenggunaAdapter`, `apiEmployeeProvider`, dan `permissionStore` dibersihkan.
   - `ApiOrderProvider`, `ApiFinanceProvider`, `ApiPricingProvider`, `serviceStore`, `estimationStore`, `paymentMethodStore`, dan `financeStore` (bagian reimbursement) berlangganan `permissionStore.subscribe(...)` untuk menunda *fetch* saat `"hydrating"` dan mengosongkan cache memori saat status berubah menjadi `"unauthenticated"` atau `"forbidden"`.
   - *(Pengecualian:* `ApiUserProvider`, `ApiEmployeeProvider`, `notificationSettingsStore`, dan `auditLog` tidak berlangganan `permissionStore.subscribe` secara reaktif pasca-konstruksi).*

---

## 2. Pola Penyimpanan Memori, Repository & Transport Klien

### 2.1 Storage Driver & Repository Wrappers (`src/data/`)
- **`InMemoryStorage<T>` (`src/data/storage/memoryStorage.ts`):** Kelas berdasar `Map` dengan *pub/sub* tersedia di repositori, **namun tidak digunakan** oleh kelas `Api*Provider` mana pun; seluruh `Api*Provider` mengelola array/map privat secara internal.
- **Perilaku Listener pada Repository:**
  - `OrderRepository` (`orderRepository.ts:55–65`) me-rewire `provider.subscribe()` ke `Set<() => void>` miliknya sendiri sehingga pergantian provider via `setProvider()` tetap mempertahankan subscriber UI.
  - `FinanceRepository`, `PricingRepository`, dan `UserRepository` meneruskan `subscribe()` langsung ke `this.provider.subscribe(...)` tanpa himpunan perantara; akibatnya pemanggilan `setProvider()` tidak otomatis memindahkan subscriber lama.

### 2.2 Perbandingan Pola Transport (`Repository + ApiProvider` vs. `Direct Fetch`)

| Store / Adapter Klien | Jalur Transport Aktual | Header Auth Dibaca | Mekanisme Timeout / Abort | Evidence |
|---|---|---|---|---|
| **`orderStore` → `orderRepository` → `ApiOrderProvider`** | `Repository` + `ApiProvider`, **kecuali** `verifyOrderCostAsync` & `approveDocumentsAsync` memanggil `fetchWithTimeout` langsung di `orderStore.ts` (`L1376, L1429`) dan memanggil `provider.applyServerOrderSnapshot()`. | `apiOrderProvider` & `verifyOrderCostAsync`: `auth_token` \|\| `sun89_auth_token`; `approveDocumentsAsync`: **`auth_token` saja**. | `GET refresh`/`init`: `AbortController` tanpa timeout; Aksi async (`addOrderAsync`, `updateOrderAsync`, `advance`, dll.): `fetchWithTimeout(..., 15000)`; `updateOrder` & `deleteArchivedOrder`: raw `fetch` tanpa timeout. | `apiOrderProvider.ts:214–1482`, `orderStore.ts:1376–1538` |
| **`financeStore` → `financeRepository` → `ApiFinanceProvider`** | `Repository` + `ApiProvider` untuk invoice/kas/profit/void, **kecuali** modul *Reimbursement* (`L4032–4283`) yang melakukan `fetch` langsung di `financeStore.ts`. | **`auth_token` saja** (tidak membaca `sun89_auth_token`). | `recordPayment`, `payoutCashback`, `void*`, `updateKas*`, `*Async`: `fetchWithTimeout(..., 15000)`; refresh sekunder: `10000ms`; `initFromApi`, `addKasKantor`, `addPengeluaran`, `deleteKas*`, & seluruh reimbursement: raw `fetch` tanpa timeout. | `apiFinanceProvider.ts:256–1715`, `financeStore.ts:4032–4283` |
| **`pricingStore` → `pricingRepository` → `ApiPricingProvider`** | `Repository` + `ApiProvider` (+ `batchReplicate`, `samsat-offices`, `samsat-tariffs`). | **`auth_token` saja**. | **Tidak ada timeout/abort** (semua raw `fetch`). | `apiPricingProvider.ts:72–599` |
| **`documentRepository` → `ApiDocumentProvider`** | `Repository` + `ApiProvider`. | `auth_token` \|\| `sun89_auth_token`. | `uploadDocument`: `fetchWithTimeout(..., 25000)`; `delete`, `ticket`, `linkOrder`: `15000ms`; `GET` metadata: raw `fetch`. | `apiDocumentProvider.ts:21–210` |
| **`karyawanPenggunaAdapter` → `userRepository` / `ApiEmployeeProvider`** | Gabungan `UserRepository` (`ApiUserProvider`) + `ApiEmployeeProvider`. | **`auth_token` saja**. | `authenticateDetailed`: manual `AbortController` `15000ms`; seluruh metode lain: raw `fetch`. | `apiUserProvider.ts:36–366`, `apiEmployeeProvider.ts:43–229` |
| **`serviceStore`, `estimationStore`, `paymentMethodStore`, `notificationSettingsStore`, `permissionStore`, `auditLog`** | **Bypass Penuh (Direct Fetch):** Tanpa `Repository` maupun `ApiProvider`. | `serviceStore` & `permissionStore`: `auth_token` \|\| `sun89_auth_token`; lainnya **`auth_token` saja**. | **Tidak ada timeout** (semua raw `fetch`); `estimationStore` mengurutkan request mutasi lewat `writeQueues` per `templateId`. | `serviceStore.ts:259`, `estimationStore.ts:258`, `paymentMethodStore.ts:106`, `permissionStore.ts:560` |

---

## 3. Klasifikasi Pola Mutasi Klien (*Optimistic, Pessimistic & Fire-and-Forget*)

### 3.1 *Optimistic WITH Rollback* (Ubah Memori → Request → Pulihkan bila Gagal)
- **`ApiOrderProvider.syncOrderToBackend` & `orderStore.addOrderAsync`:** Menyisipkan order sementara ke `activeOrders` dan invoice sementara ke `financeStore.addInvoice`; jika `POST /api/orders` gagal, entri sementara dihapus (*anti-ghost rollback*); jika sukses, nomor sementara (`tempOrderNo`) direkonsiliasi ke nomor server (`canonicalOrderNo`).
- **`ApiFinanceProvider.addKasKantor` & `addKasMessenger`:** Menyisipkan item ber-ID negatif sementara (`nextOptimisticId--`) ke `pendingKas*`, mengonfirmasi via `commitOptimisticAddition()`, atau mengembalikan via `rollbackOptimisticAddition()` saat error HTTP maupun `payload.success === false`.
- **`ApiPricingProvider.updateSamsatItem` & `updateServicePricing`, serta `ApiUserProvider.createUser/updateUser/deleteUser`:** Memutakhirkan array lokal terlebih dahulu dan mengembalikan snapshot lama di blok `catch` *(catatan: pada respons HTTP 200 dengan `payload.success === false` di `addPengeluaran` & `ApiUserProvider`, rollback `.catch` tidak terpicu)*.
- **`estimationStore` (wrapper sinkron seperti `toggleComponent`, `updateTemplateParams`):** Memutakhirkan cache lokal lalu menaruh tugas ke `enqueueTemplateWrite()`, melakukan rollback hanya bila `this.writeSeq.get(templateId) === expectedSeq` agar rollback permintaan usang tidak menimpa editan terbaru.

### 3.2 *Optimistic WITHOUT Rollback* & *Fire-and-Forget*
- **`ApiOrderProvider.updateOrder` (jalur non-async):** Memutakhirkan memori seketika, mengirim `PUT /api/orders/:orderNo` tanpa *rollback* bila gagal (hanya `toast.error`).
- **`ApiOrderProvider.deleteArchivedOrder` & `clearArchivedOrders`:** Menghapus data memori lalu menelan error (`.catch(() => {})`).
- **`financeStore.deleteContractData` & `updateContractData`:** Memutasi langsung `contractDatasets`, `invoices`, dan `provider.activeOrders`/`archivedOrders` sebelum menjalankan `orderRepository.deleteOrder` / `updateOrder` tanpa *rollback*.
- **`karyawanPenggunaAdapter.addKaryawan`/`updateKaryawan` & `ManajemenPengguna.tsx` (`activate`/`deactivate`) & `Profile.handleSave`:** Menjalankan mutasi API tanpa `await` dan langsung menampilkan `toast.success` di UI.
- **`auditLog.log()` (`auditLog.ts:148–159`):** Mengirim `POST /api/audit-logs` secara *fire-and-forget* dengan `.catch(() => {})`.

### 3.3 *Pessimistic* (Ubah State Klien Hanya Setelah Konfirmasi Server)
- Seluruh operasi `*Async` di `ApiOrderProvider` (`updateOrderAsync`, `verifyOrderAsync`, `advanceOrderAsync`, `rollbackOrderAsync`, `archiveOrderAsync`, `deleteOrder`, `cancelOrder`, `verifyPaymentAsync`), `orderStore.verifyOrderCostAsync`/`approveDocumentsAsync`, aksi keuangan di `ApiFinanceProvider` (`recordPayment`, `payoutCashback`, `completeCashback`, `voidInvoicePayment`, `voidCashbackPayout`, `addKas*Async`, `updateKas*`, `deleteKas*`, `deletePengeluaran`), seluruh mutasi `ApiEmployeeProvider`, `serviceStore`, `paymentMethodStore`, `permissionStore`, `notificationSettingsStore`, `financeStore` (*reimbursements*), serta `estimationStore.*Async`.

### 3.4 Operasi Lokal-Saja (*No Backend Persistence*)
- `financeStore.processRefund`, `addInvoice`, `updateInvoice`, `deleteInvoice`, dan `updatePengeluaran` (hanya mengubah array di memori frontend), serta toggle **2FA OTP** di `Settings.tsx` (`useState(false)` lokal).

---

## 4. Sinkronisasi Antar-Store, Transformasi & Penyimpanan Browser

1. **Sinkronisasi Dua Arah `orderStore` ↔ `financeStore`:**
   - `OrderStore` mendaftar pada `financeStore.onPaymentSync()` (`orderStore.ts:118–134`) untuk meneruskan pembaruan pembayaran ke order lokal.
   - `OrderStore.syncFinalCostToFinance()` memperbarui invoice di `financeStore.updateInvoiceFromOrder()` secara langsung tanpa memicu ulang `notifyPaymentSync` agar tidak terjadi *echo-back PUT* (`financeStore.ts:1654–1655`).
   - `FinanceStore` berlangganan `orderRepository.subscribe()` (`financeStore.ts:176–178`) agar halaman *Data Penjualan* memproyeksikan perubahan order via `projectOrderToContractRow()` secara reaktif. *(Catatan:* `financeStore.addContractDataAsync` mengecek `orderAsyncCreator`, namun `orderStore` hanya mendaftarkan `setOrderCreator` sinkron sehingga jalur async selalu jatuh ke cabang fallback `orderRepository.saveOrderAsync` + `this.addInvoice`).
2. **State `localStorage`, `BroadcastChannel` & `CustomEvent`:**
   - **`localStorage`:** `"auth_token"`, `"sun89_auth_token"` *(hanya dibaca sebagian modul)*, `"auth_user"`, `"sun89_sync_pulse"`, `"sun89_read_notification_ids"`, dan `"payout_intents"`.
   - **`BroadcastChannel("sun89_order_sync")`:** Menyiarkan `MUTATION_PULSE` (throttle `300ms`, proteksi `CLIENT_TAB_ID` & `isReceivingRemotePulse`).
   - **`CustomEvent`:** `"sun89_auth_unauthorized"` (dipicu pada HTTP `401` oleh API provider & `parseApiErrorResponse`, didengarkan oleh `App.tsx:379`); sementara `"sun89_order_mutated"` didengarkan oleh `LiveSyncManager` (`useLiveSync.tsx:97, 266`), namun inspeksi statis tidak menemukan pemanggil `dispatchEvent(new CustomEvent("sun89_order_mutated"))` di folder `src/` (*dead listener*).

---

## 5. Diagram Aliran Data Frontend (Mermaid)

<!-- DIAGRAM: D-22-01 | Diagram Aliran Data Frontend (Mermaid) (Source: 22-FRONTEND-DATA-FLOW.md) -->

# Chapter 23: API Request Lifecycle & Envelope Variations {#ch-23}

<div class="source-trace">Primary Source: docs/technical-documentation/23-API-REQUEST-LIFECYCLE.md</div>


## 1. Gambaran Langkah Eksekusi Lengkap (*End-to-End Request Lifecycle*)

Setiap permintaan dari antarmuka React ke API Express melewati **18 tahapan aktual** (dengan beberapa variasi untuk rute publik, streaming dokumen, dan *bypass* controller tertentu):

1. **Trigger UI & Penguncian Duplikat (`useActionFeedback` / `isSubmittingRef`):** Komponen memanggil fungsi aksi; `runAction()` (`useActionFeedback.ts:131–169`) memeriksa `inFlightKeysRef.current.has(key)` dan langsung menolak klik ganda lokal dengan sintetik `409 CONCURRENT_GUARD`.
2. **Penyiapan Payload & Header Klien:** Store atau `Api*Provider` memetakan data UI ke DTO, menghapus field terlarang (`sanitizeUpdatesForPut`, strip `noInvoice`), dan merakit header dari `localStorage` (`auth_token` atau `sun89_auth_token`).
3. **Pengiriman HTTP (`fetchWithTimeout` vs. Raw `fetch`):** Mutasi utama memakai `fetchWithTimeout(..., 15000)` (`25000ms` untuk upload dokumen); pembacaan latar dan *direct-fetch store* memakai raw `fetch` (sebagian dengan `AbortController`). Base URL diselesaikan oleh `resolveApiBaseUrl()` (`VITE_API_BASE_URL` → `"/api"` di browser → `http://localhost:3001/api`).
4. **`trust proxy` & Security Headers (`app.ts:52–59`, `securityHeaders.ts:9–35`):** Express mengatur IP resolusi proxy, menghapus `X-Powered-By`, dan memasang `X-Content-Type-Options: nosniff`, `X-Frame-Options: SAMEORIGIN`, `X-XSS-Protection: 0`, `Referrer-Policy`, `Permissions-Policy`, serta `Strict-Transport-Security` bila mode produksi HTTPS.
5. **CORS Gate (`app.ts:62–77`):** Mengizinkan request tanpa `origin` atau yang berada dalam `CONFIG.getAllowedOrigins()`, mengizinkan header `Authorization`, `X-Idempotency-Key`, `Content-Type`, dll. *(Catatan: origin tak diizinkan memanggil `callback(new Error(...))` tanpa `statusCode`, sehingga berujung HTTP `500` di `errorHandler`)*.
6. **Body Parsing (`app.ts:80`):** `express.json({ limit: "10mb" })` mem-parse JSON body *(kecuali rute `multipart/form-data` di `/documents/upload` dan `/public/orders` yang diproses oleh `multer.memoryStorage()`)*.
7. **Request Logging & Correlation ID (`logger.ts:36–67`):** Membaca `X-Request-Id` / `X-Correlation-Id` atau membuat `req-<timestamp>-<rand>`, memasangnya ke header respons `X-Request-Id`, lalu mencatat log saat `res.on("finish")` dengan menyensor parameter sensitif (`ticket`, `token`, `password`, `secret`, `key`, `authorization` → `[REDACTED]`).
8. **Health Probes (`app.ts:85–139`, Bebas Rate Limiter):** `GET /api/health` dan `/api/health/live` merespons langsung; `/api/health/ready` mengeksekusi `SELECT 1 AS alive` serta `fs.accessSync(CONFIG.UPLOAD_DIR, W_OK)`.
9. **Rate Limiting Global & Spesifik (`app.ts:142`, `rateLimiter.ts`):**
   - `apiRateLimiter` dipasang di `/api` (berlaku untuk rute internal maupun `/api/v1/public/*`), dengan `skipInTests: true` saat `NODE_ENV === "test"`.
   - Limiter spesifik per rute: `loginRateLimiter` (**tetap aktif** meski `NODE_ENV === "test"`), `uploadRateLimiter`, `publicGeneralRateLimiter`, `publicOrderRateLimiter`, `publicTrackingRateLimiter`.
   - Menginjeksi header `X-RateLimit-Limit`, `X-RateLimit-Remaining`, `X-RateLimit-Reset`, dan bila melampaui batas menyetel `Retry-After` + HTTP `429 TOO_MANY_REQUESTS`.
10. **Routing & Autentikasi (`auth.ts`):**
    - Rute terproteksi internal menjalankan `requireAuth` (`validateTokenAndUser`) yang memverifikasi HS256 JWT dan melakukan kueri real-time ke tabel `users` (`status === 'Aktif'`, `jabatan`/`role`/`employeeId` terbaru), menyuntikkan hasilnya ke `req.user`.
    - Pengecualian: `GET /estimation/templates` memakai `authenticateToken` (opsional); `GET /documents/:id/preview|download` mengecek JWT atau `?ticket=...` di dalam controller; `/api/v1/public/*` tanpa `requireAuth` (profil pelanggan mengecek `extractCustomerAuth()` di controller).
11. **Otorisasi RBAC (`auth.ts:153–580`):** `requireRoles(...)` memeriksa peran kanonikal (`administrator` bypass), `requirePermission(target, action)` memeriksa matriks JSON SQLite `role_permissions`, `requireStageAuthority` memeriksa Stage 1–8 (`stage6_supervisi` dikunci untuk non-SVP), dan `requireUserSelfOrAdmin` mengecek identitas diri.
12. **Normalisasi & Validasi Payload (`validation.ts` & `aliasNormalizer.ts`):** Memutasi `req.body` *in-place* untuk menyatukan alias, menolak konflik (`400 CONFLICTING_ALIASES`), mengonversi angka, menjalankan `assertNoProtectedFieldViolations` (`403 PROTECTED_FIELD_VIOLATION`), dan memeriksa aturan angka (`pricingSanityCheck`).
13. **Eksekusi Controller → Service → Repository / Direct DB:** Controller mengekstrak `req.user`, `req.params`, `req.body`, dan header `X-Idempotency-Key` / `X-Expected-Version`, lalu meneruskannya ke Service (atau langsung ke Repository/`db` pada controller tertentu).
14. **Persistensi & Transaksi (`db.ts`, `localDiskDocumentStorage.ts`, `documentTicketService.ts`):** Operasi multi-tabel dibungkus `runInTransaction()` (`BEGIN IMMEDIATE;` / `SAVEPOINT`).
15. **Pembentukan Response Envelope:** Mengembalikan JSON standar (atau binary stream pada download/preview dokumen).
16. **Penanganan Error Terpusat (`errorHandler.ts`):** Menangkap `next(err)`; di produksi menyamarkan error `>= 500` dan pesan yang mengandung pola SQLite/SQL/path OS/stack trace, sambil mempertahankan `field` & `retryAfterSeconds`.
17. **Parsing Respons & Error Klien (`parseApiErrorResponse`, `actionErrorClassifier.ts`):** Respons HTTP `401` langsung memancarkan `window` `CustomEvent("sun89_auth_unauthorized")` untuk logout otomatis; pesan error disanitasi dari token/SQL/path dan diklasifikasikan ke `ActionErrorCode`.
18. **Pembaruan State Store & UI:** Store memperbarui cache internal (optimistis dengan rollback atau pesimistis), memicu *listener* React (`notify()`), dan menandai error atau loading per tombol.

---

## 2. Spesifikasi Header Struktural & Response Envelopes

### 2.1 Header Permintaan & Respons Struktural (Tanpa Nilai Rahasia)

| Nama Header | Arah | Fungsi & Catatan Implementasi | Evidence |
|---|---|---|---|
| `Authorization` | Request | Pembawa `Bearer <JWT>` (dibaca oleh `extractToken` di `auth.ts:105`). | `auth.ts:105`, `api*Provider.ts` |
| `Content-Type` | Request | `application/json` untuk JSON; sengaja **dikosongkan** saat upload `FormData` agar browser mengisi boundary multipart. | `apiDocumentProvider.ts:88` |
| `X-Idempotency-Key` *(dan `Idempotency-Key`)* | Request | Kunci UUID mencegah eksekusi ganda pada buat order, cashback, hapus ledger, verifikasi bayar. *(Catatan: `apiFinanceProvider.recordPayment` mengirim `"Idempotency-Key"`, sementara lainnya `"X-Idempotency-Key"`).* | `apiOrderProvider.ts:628`, `apiFinanceProvider.ts:908, 1002` |
| `X-Expected-Version` | Request | Versi integer OCC pada `cashback-payout` & `cashback-complete`. | `apiFinanceProvider.ts:1005, 1053` |
| `X-Request-Id` / `X-Correlation-Id` | Req / Res | Pelacakan log request; backend menghasilkan `req-<ms>-<rand>` jika kosong dan mengembalikannya di response. | `logger.ts:38–42` |
| `X-RateLimit-Limit`, `-Remaining`, `-Reset`, `Retry-After` | Response | Metadata sliding-window rate limiter per IP. | `rateLimiter.ts:74–83` |
| `Content-Security-Policy`, `Content-Disposition`, `Accept-Ranges` | Response *(Dokumen)* | Streaming `/preview` menghapus `X-Frame-Options` & memasang CSP `frame-ancestors`; `/download` memasang `default-src 'none'; sandbox;`. | `documentController.ts:248–307` |

### 2.2 Variasi Bentuk *Response Envelope* Aktual

| Bentuk Envelope | Struktur JSON | Dipakai Oleh |
|---|---|---|
| **Standard Success** | `{ success: true, message?, data?, timestamp }` | `orderController`, `financeController`, `userController`, `documentController`, `pricingController`, `publicController` |
| **Paginated Success** | `{ success: true, message: "OK", data: [...], pagination: {...}, timestamp }` | `orderController.getOrders` & `getArchivedOrders` |
| **Permission Variants** | `GET`: `{ success: true, data, metadata, timestamp }` · `PUT`: `{ success: true, message, data, version, updatedAt, timestamp }` | `permissionController.ts` |
| **Non-Standard Success (`wilayah`)** | `{ success: true, meta?: {...}, data }` *(tanpa `timestamp`)* | `wilayahController.ts` |
| **Standard Error** | `{ success: false, error: { code, message, field?, retryAfterSeconds?, details? }, timestamp }` | `errorHandler.ts`, `auth.ts`, `rateLimiter.ts`, `app.ts` (404) *(Catatan: `details` disembunyikan bila `NODE_ENV === "production"`)* |
| **Non-Standard Error (`wilayah`)** | `{ success: false, message }` *(tanpa objek `error` maupun `timestamp`)* | `wilayahController.ts` (menangani error di controller, mem-bypass `errorHandler.ts`) |

---

## 3. Diagram Siklus Hidup Request API (Mermaid)

<!-- DIAGRAM: D-23-01 | Diagram Siklus Hidup Request API (Mermaid) (Source: 23-API-REQUEST-LIFECYCLE.md) -->


---

## 4. Ringkasan Evidence & Kepercayaan

- **Status Keseluruhan:** **Confirmed** — seluruh urutan middleware, mutasi header/`req.body`, variasi amplop respons, sanitasi `errorHandler`, dan klasifikasi error klien diverifikasi langsung dari kode sumber.
- **Diskrepansi yang Tercatat:**
  1. `wilayahController.ts` tidak menggunakan envelope standar `error: { code, message }` + `timestamp`, dan melewati `errorHandler.ts`.
  2. `cors` error pada origin ditolak memakai `new Error(...)` tanpa `statusCode`, sehingga menjadi HTTP `500` saat mencapai `errorHandler`.
  3. Header idempotensi di `ApiFinanceProvider.recordPayment` (`"Idempotency-Key"`) berbeda penulisan dengan aksi lain (`"X-Idempotency-Key"`).
  4. `apiRateLimiter` dipasang global di `/api`, sehingga ikut membungkus `/api/v1/public/*` bersama limiter publik per router/endpoint.

# Chapter 24: Backend Data Flow & Controller Bypasses {#ch-24}

<div class="source-trace">Primary Source: docs/technical-documentation/24-BACKEND-DATA-FLOW.md</div>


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

<!-- DIAGRAM: D-24-01 | Diagram Aliran Data Backend (Mermaid) (Source: 24-BACKEND-DATA-FLOW.md) -->

# Chapter 25: Order Data Flow & Projection Sync {#ch-25}

<div class="source-trace">Primary Source: docs/technical-documentation/25-ORDER-DATA-FLOW.md</div>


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

<!-- DIAGRAM: D-25-01 | Diagram Aliran Data Order (Mermaid) (Source: 25-ORDER-DATA-FLOW.md) -->

# Chapter 26: Messenger Data Flow & Task Derivation {#ch-26}

<div class="source-trace">Primary Source: docs/technical-documentation/26-MESSENGER-DATA-FLOW.md</div>


## 1. Sumber Data & Pipeline Pengambilan Tugas (`getMyTasks` & Adapter)

1. **Rute Ambil Data Berbasis Peran (`apiOrderProvider.ts:232–265`):**
   - Ketika `getCurrentUserRole() === "messenger"`, `ApiOrderProvider` memanggil **`GET /api/messenger/my-tasks`** (bukan `GET /api/orders`).
   - Untuk riwayat & daftar kurir, `MessengerHistory.tsx` & adapter memanggil `ApiMessengerProvider` (`GET /api/messenger/history` & `GET /api/messenger/messengers`).
2. **Transformasi Backend pada `MessengerService.getMyTasks()` (`messengerService.ts:1180–1254`):**
   - Membaca seluruh order aktif dari `dbOrderRepository.getActiveOrders()` (yang mem-parse `orders.data_json` + kolom proyeksi SQL). *(Tabel `messenger_tasks` tidak dibaca maupun ditulis di runtime operasional).*
   - Menyaring order berdasarkan kepemilikan `user.employeeId` (`assignedMessengerId`, `samsatMessengerId`, `samsatPickupMessengerId`, `deliveryMessengerId`) atau kelayakan open pool (`isOrderEligibleForMessengerOpenPool`, Stage 2, 4, 7 tanpa kurir/lock).
   - Untuk Stage 4 (`samsatStatus !== "Selesai"`), menjalankan `syncOrderActiveSamsatComponents()` **di memori** untuk menghidrasi komponen aktif bila belum lengkap.
   - **Sanitasi Pendapatan Perusahaan (`L1241–1247`):** Memaksa `biayaJasa = 0` dan `finalBiayaJasa = 0` sebelum mengirim payload JSON ke klien kurir.
3. **Transformasi Klien (`messengerTaskAdapter.ts:124–481, 3296–3415`):**
   - `deriveSingleTaskFromOrder()` memetakan `OperationalOrder` → `MessengerTaskItem` (`keteranganTugas` berdasar `currentStep` & `samsatStatus`, `resolveStageMessengerIdentity()`, `statusCode`, `acceptanceStatus`, `lifecycleStatus`, `componentProgress`).
   - `calculateComponentSyncUpdates()` mengagregasi `messengerComponentProgress` ke `finalMutasiKeluar`, `finalMutasiMasuk`, dan `customCostItems`.

---

## 2. Aliran Mutasi Tugas Kurir pada `orders.data_json`

Aplikasi menerapkan **dua jalur API berbeda** tergantung jenis mutasi tugas kurir:

| Jenis Aksi | Jalur Frontend → Endpoint | Pola State Klien | Mutasi Data pada `orders` (`data_json` & Relasi) | Evidence |
|---|---|---|---|---|
| **Accept / Decline / Reassign / Status** | `messengerTaskAdapter.*Action` → `POST /api/orders/:orderNo/tasks/:taskType/{accept,decline,reassign,status}` | **Pesimistis** saat ada token → `applyServerSnapshot()` *(fallback lokal jika offline/tanpa auth)* | Memutasi `taskAcceptance[taskType]` (`PENDING` / `ACCEPTED` + `isLocked` / `DECLINED`), ID/nama kurir tahap terkait, & `messengerTimeline`. | `orderService.ts:3017–3499, 5232` |
| **Start / Release / Complete Pickup, Samsat, Jemput Hasil & Delivery** | `messengerTaskAdapter.*Action` → `POST /api/orders/:orderNo/{pickup,samsat,samsat-pickup,delivery}/{start,release,complete,kendala,recover,subprogress}` | **Pesimistis** → tunggu HTTP 200 → `applyServerSnapshot()` | Memutasi flag lapangan di `data_json` (`pickupCompleted`, `samsatStatus`, `samsatCompletedCycle`, auto-spawn `Jemput Hasil Samsat` di `taskAcceptance`, `samsatPickupStatus`, `deliveryStatus`, `isReceived`), `messengerTimeline`, & `audit_logs`. **Tidak memajukan `current_step` order.** | `orderService.ts:3544–4780, 5012` |
| **Ubah Harga / Tambah / Hapus / Selesai Komponen Samsat & Checklist** | `updateMessengerComponent`, `addSamsatComponentToOrder`, `updateMessengerComponentPrice`, `deleteSamsatComponentFromOrder` → `orderStore.updateOrder` → `PUT /api/orders/:orderNo` | **Optimistik tanpa rollback** (*background PUT*) | Server menjalankan whitelist `allowedMessengerFields`, memblokir catatan bebas (`400`/`403`), menulis `messengerComponentProgress` + `customCostItems` ke `data_json`, serta mencatat perubahan harga ke `order_cost_revisions` (`sourceLayer: "MESSENGER"`). | `messengerTaskAdapter.ts:3420–4209`, `orderService.ts:1376–1796` |

---

## 3. Aliran Data Pengajuan Biaya & Reimbursement (`messenger_reimbursements` → `kas_messenger`)

1. **Direct Fetch Store (`financeStore.ts:4032–4283`):** Seluruh operasi reimbursement (`refreshReimbursements`, `submitReimbursement`, `reviewReimbursement`, `payReimbursement`, `voidReimbursement`) memanggil raw `fetch()` langsung ke `/api/messenger/reimbursements*` (melewati `FinanceRepository` & `ApiFinanceProvider`).
2. **Submit (`POST /api/messenger/reimbursements`):** Lampiran foto struk dikodekan di browser melalui `FileReader.readAsDataURL` dan dikirim pada JSON body (`receiptUrl`). Server menolak kategori pajak/Samsat (`isSamsatOrTaxCategory`), men-serialize `items` ke kolom `items_json` pada `messenger_reimbursements` (`dbMessengerRepository.ts:80, 138, 180`), dan memberi ID `REIMB-NNN`.
3. **Review (`PATCH /api/messenger/reimbursements/:id/review`):** Memperbarui `status` (`Disetujui`/`Ditolak`/`Sedang Ditinjau`), `approved_amount`, `rejected_amount`, dan `approved_by_employee_id`.
4. **Pencairan Dana (`POST /api/messenger/reimbursements/:id/pay`) & Void (`POST .../void`):**
   - Inside `runInTransaction` (`messengerService.ts:752–891`): memeriksa idempotensi net `SUM(kredit) - SUM(debit) <= 0` di `kas_messenger`, lalu memanggil `dbFinanceRepository.addKasMessenger()` untuk menyisipkan baris **Kredit (`out = amountToPay`, `payment_method_id = NULL`, `reimbursement_id = id`)** ke `kas_messenger`, menghitung ulang kolom `total` (saldo berjalan per `messenger_id`), dan menyinkronkan `status = "Dibayar"` + `kas_messenger_id` pada `messenger_reimbursements`. **`kas_kantor` tidak disentuh.**
   - `voidReimbursement` (`administrator`-only) menulis baris **Debit pembalik** (`in = amountPaid`, kategori `Reimbursement Reversal`) ke `kas_messenger` dan mengembalikan status klaim ke `"Disetujui"`.

---

## 4. Trace Table: Penyelesaian Tugas Kurir (*Messenger Task Complete*)

| Step | Layer | Source | Action | Data | Destination | Persistence | Evidence |
|---|---|---|---|---|---|---|---|
| 1 | UI Component | `MessengerMobileTaskDetail` / `MessengerSamsatView` / `MessengerJemputHasilDetailView` | Klik tombol selesai tugas | `orderNo`, `(tak ada note bebas untuk messenger)` | Fungsi adapter terkait | Transient UI State | `MessengerSamsatView.tsx`, `MessengerJemputHasilDetailView.tsx` |
| 2 | Adapter | `messengerTaskAdapter.ts` | Cek ownership, komponen Samsat / status kendala, kirim `POST` | `{}` *(kurir)* atau `{ note, takeover, receiverName }` *(Admin)* | `/api/orders/:orderNo/{pickup,samsat,samsat-pickup,delivery}/complete` | HTTP POST | `messengerTaskAdapter.ts:1438, 1763, 2963, 4434` |
| 3 | Route & Controller | `orderRoutes.ts`, `orderController.ts` | Auth + `requireRoles` + `requirePermission` + tolak catatan bebas kurir (`400`) | Verified `req.user` | `orderService.complete*` | — | `orderRoutes.ts:312–376`, `orderController.ts:558–739` |
| 4 | Service + DB TX | `orderService.ts`, `dbOrderRepository.ts` | `BEGIN IMMEDIATE`, cek idempoten & `samsatCycle`, update `data_json` | `pickupCompleted` / `samsatStatus='Selesai'` + spawn `Jemput Hasil` / `samsatPickupStatus` / `deliveryStatus='Dokumen Diserahkan'` + `messengerTimeline` + `audit_logs` | SQLite (`orders.data_json`, `audit_logs`) *(bukan `messenger_tasks`)* | Persisten SQLite WAL | `orderService.ts:3656–4278, 4654–4780` |
| 5 | Client Sync | `messengerTaskAdapter.ts`, `apiOrderProvider.ts` | Terima `data.data` (`OperationalOrder`) & timpa snapshot order | `applyServerSnapshot(orderNo, serverOrder)` → `notify()` | Cache `ApiOrderProvider` & UI | Memori Klien | `apiOrderProvider.ts` |

---

## 5. Diagram Aliran Data Messenger (Mermaid)

<!-- DIAGRAM: D-26-01 | Diagram Aliran Data Messenger (Mermaid) (Source: 26-MESSENGER-DATA-FLOW.md) -->

# Chapter 27: Finance Data Flow & Read-Time Enrichment {#ch-27}

<div class="source-trace">Primary Source: docs/technical-documentation/27-FINANCE-DATA-FLOW.md</div>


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

<!-- DIAGRAM: D-27-01 | Diagram Aliran Data Keuangan (Mermaid) (Source: 27-FINANCE-DATA-FLOW.md) -->

# Chapter 28: Master Data, Auth & Document Binary Flow {#ch-28}

<div class="source-trace">Primary Source: docs/technical-documentation/28-MASTER-DATA-AUTH-DOCUMENT-DATA-FLOW.md</div>


## 1. Aliran Master Data & Resolusi Tarif Efektif 2-Tahap

1. **Aliran CRUD & Propagasi Master Data:**
   - **Services (`dbServiceRepository.ts`, `serviceStore.ts`):** Direct `fetch` di klien; saat `nama_layanan` diubah, repository mempropagandakan (*cascade*) pembaruan ke `service_pricing_configs`, `orders` non-arsip, dan `finance_invoices` belum lunas; perubahan syarat menaikkan `requirements_version`. Hapus layanan non-kanonikal mem-soft-deactivate jika masih dipakai.
   - **Wilayah & Kantor Samsat (`dbWilayahRepository.ts`, `pricingStore.ts`):** `wilayahController` mengakses `db` & `dbWilayahRepository` tanpa Service; `pricingStore` juga melakukan direct `fetch` ke `/api/samsat/offices` sambil menyemai `biayaLayananRows` lokal saja.
   - **Estimation Templates (`estimationStore.ts`, `dbEstimationRepository.ts`):** Mutasi diurutkan oleh `writeQueues` per `templateId` + `writeSeq` guna mencegah rollback out-of-order.
   - **Pricing & Tarif Samsat (`pricingStore.ts`, `dbPricingRepository.ts`, `dbSamsatTariffRepository.ts`):** `samsat_pricing` menggabungkan kolom SQL sebagai SSoT dengan `data_json`; `samsat_operational_tariffs` menyimpan *sparse override* per `(samsat_id, pricing_item_id, tipe_kendaraan)` (`'Mobil' | 'Motor'`). `pricingStore` menjaga konsistensi fetch asinkron dengan pencacah `operationalTariffFetchSeq`.
2. **Pipeline Resolusi Tarif Efektif (`src/domain/pricing/pricingResolver.ts::resolveTariff`):**
   Digunakan identik di Backend (`pricingService.getEffectivePricing`) dan Frontend (`pricingStore.calculateOrderCost`):
   - **Gate 1 (Tujuan Mutasi):** Jika `jurisdiction === "TUJUAN"` dan `samsatId` kosong/`"-"` → `effectivePrice: null` (`PENDING_DESTINATION`).
   - **Gate 2 (Master Catalog Gate):** Jika item tidak ada → `NOT_CONFIGURED`; jika `isMasterActive === false` (`is_active` / `is_active_r2`) → **`DISABLED_ITEM`** *(mematikan override per-Samsat di bawahnya)*.
   - **Gate 3 (Per-Samsat Override Gate):** Jika nominal tidak valid/negatif → *fail-closed* `CORRUPTED_OVERRIDE`; jika `is_active === 1` → `CONFIGURED_OVERRIDE` (`isExplicitZero` bila 0); jika non-aktif → lanjut ke Gate 4.
   - **Gate 4 (National Default Gate):** Jika `isConfigured !== false` dan default valid → `CONFIGURED_DEFAULT` (untuk `"Motor"`, memilih `biaya_dasar_r2` jika non-null, fallback ke R4); selain itu → `NOT_CONFIGURED`.
   - Pencarian ID Samsat di `pricingStore` menggunakan indeks berjenjang (`byId` → `byKode` → `byName` → `Kota/Kab` → `byWilayah` → Jabodetabek → parsial) dengan cache memori hingga **4.000 entri**.

---

## 2. Aliran Autentikasi, Matriks RBAC, Karyawan/Pengguna & Permanent Erasure

### 2.1 Autentikasi Per-Request & Matriks RBAC Dinamis
- **Backend (`validateTokenAndUser`, `auth.ts`):** Setiap request terproteksi memverifikasi tanda tangan HS256 JWT, lalu melakukan kueri langsung ke `users` (`dbUserRepository.getByIdWithCredentials`) guna memperbarui `nama`, `jabatan`, `role`, dan `employeeId` dari SQLite serta menolak akun yang dihapus/nonaktif.
- **Matriks `role_permissions` (`dbPermissionRepository.ts`, `permissionController.ts`):**
  - `administrator` selalu dikembalikan dari konstanta `CANONICAL_PERMISSIONS.administrator` yang tidak dapat diubah.
  - Peran lain (`admin`, `finance`, `messenger`) disaring oleh `validateAndNormalizeRolePermissions()` (*fail-closed* ke `false` untuk nilai rusak, mengunci `stage6_supervisi: false`).
  - `updateRoleTransactional()` menjalankan OCC berbasis `expectedVersion` dan `lastUpdatedAt` (`409 CONCURRENCY_CONFLICT`), menaikkan `version`, menyimpan ke `role_permissions`, dan menulis diff sebelum/sesudah ke `audit_logs`. *(Catatan: UI `AccessManagement.tsx` & `permissionStore.saveRolePermissions` membatasi edit hanya `admin` & `finance` dan tidak mengirim `expectedVersion`, walau backend juga mendukung `"messenger"` dan OCC).*
- **Pemisahan & Cermin `employees` ↔ `users` (`karyawanPenggunaAdapter.ts`):**
  - `dbEmployeeRepository` menyinkronkan pembaruan `nama`, `jabatan`, `avatar_url` ke `users`; `dbUserRepository` menyinkronkan data demografis (`no_hp`, `wilayah`, `tgl_lahir`, `gaji_pokok`, dll.) ke `employees`.
  - Di klien, `karyawanPenggunaAdapter` memisahkan `karyawanList` (dari `apiEmployeeProvider`) dan `penggunaList` (dari `userRepository`) agar respons `403` pada `/api/users` untuk peran `admin` tidak mengosongkan tabel karyawan.

### 2.2 Aliran Data Permanent Erasure & Antrean `file_deletion_jobs` (`permanentErasureService.ts`)
1. **Preflight & Re-check Terkunci:** Mengevaluasi 6 pemblokir (`SELF_DELETION_PROHIBITED`, `LAST_ADMINISTRATOR_PROTECTION`, `ACTIVE_MESSENGER_TASKS`, `OUTSTANDING_PETTY_CASH`, `UNFINISHED_REIMBURSEMENTS`, `ACTIVE_ORDERS_ASSIGNED` dari parse `orders.data_json`).
2. **Antrean Berkas Pribadi (`identifyPersonalFiles`):** Hanya memilih file avatar milik target di `CONFIG.UPLOAD_DIR` (dilindungi anti *path traversal*; dokumen transaksi/pelanggan tidak pernah disentuh), memasukkannya ke `file_deletion_jobs` (`status = 'PENDING'`).
3. **Transaksi Atomik SQLite (`BEGIN IMMEDIATE`):**
   - Menetralkan referensi FK/nama (`[Petugas Dihapus]` / `[Kurir Dihapus]` / `NULL`) pada 13 tabel serta menjalankan `cleanseEmbeddedOrdersJson()` pada `orders.data_json` (`assignedMessenger*`, `verifiedBy`, `messengerTimeline`, `messengerComponentProgress`).
   - Menghapus `audit_logs` buatan target dan menganonimkan penyebutan nama/email target di log lain menjadi `'[Identitas Dihapus]'`, menghapus baris `users`/`employees` (dan menghapus atau memensiunkan `messengers`), menjalankan `PRAGMA foreign_key_check`, serta menulis tepat 1 log keamanan bebas-PII (`PERMANENT_ERASURE_EXECUTED`).
4. **Pasca-Commit Disk Unlink:** Mengeksekusi `fs.unlinkSync()` per baris `file_deletion_jobs`; jika gagal menaikkan `retry_count` & menandai `'FAILED'` (`status: "DATABASE_COMPLETED"`, `fileCleanupPending: true`) yang dapat diulang via `POST /api/users/file-deletion-jobs/:jobId/retry`.

---

## 3. Aliran Data Biner Dokumen, Validasi *Magic Bytes* & Tiket Streaming

1. **Kompresi Klien (`fileCompressor.ts`):** Foto HEIC/HEIF dikonversi ke JPEG via `heic2any` (`quality 0.85`), gambar diperkecil maksimal `1920px` lewat HTML5 `<canvas>`, dan dibatasi `<= 5MB` (`processDocumentUpload`) sebelum dikirim lewat `FormData` (`ApiDocumentProvider.uploadDocument`, timeout `25.000ms`).
2. **Ingesti & Validasi Biner Server (`documentRoutes.ts`, `fileValidation.ts`):**
   - `multer.memoryStorage()` menampung biner di RAM (batas `CONFIG.MAX_FILE_SIZE_BYTES`, `files: 1`) setelah menolak ekstensi skrip/eksekusi.
   - `validateUploadedDocument(buffer, originalName, reportedMime)` memeriksa:
     - Ukuran `> 0` & blokir tanda tangan biner berbahaya (`PE`, `ELF`, `Mach-O`, `Java class`, `ZIP`, `RAR`, `7z`, `#!` shebang).
     - Identifikasi *magic bytes* (`%PDF`, PNG `89 50 4E 47`, JPEG `FF D8 FF`, WEBP `RIFF+WEBP`).
     - Validasi struktural (PDF `%%EOF` & bebas `<script`/`<?php`/`<svg>`, PNG `IHDR`+`IEND`, JPEG marker + `FF D9`, WEBP `VP8*` size bounds), kecocokan MIME & ekstensi ganda mencurigakan (`SUSPICIOUS_DOUBLE_EXTENSION`).
3. **Penulisan Disk & Kompensasi Yatiman (`localDiskDocumentStorage.ts`, `documentService.ts`):**
   - `saveFile()` membangkitkan `${UUID}${ext}` (`0o640`), menghitung SHA-256 hex, dan menulis ke `CONFIG.UPLOAD_DIR` (divalidasi terhadap *path traversal*).
   - Di dalam `runInTransaction`: menyisipkan baris `documents` dan mereset `order.documentApproval` (`stage5Verified: false, stage6Approved: false`). Bila transaksi DB gagal, `storage.deleteFile()` langsung menghapus file biner dari disk (*orphan cleanup*).
4. **Siklus Tiket *In-Memory* & Blob Streaming (`documentTicketService.ts`, `documentController.ts`, `DocumentPreviewModal.tsx`):**
   - `POST /api/documents/:id/ticket` (anti-IDOR per peran) menyimpan `tkt_<64 hex>` di `Map<string, DocumentAccessTicket>` **memori Node.js** (TTL `60s`, `maxUses = 30` untuk `"preview"`, `maxUses = 1` untuk `"download"`, sweep setiap `30s`, `usedTickets` dibatasi 5.000 entri). *(Tabel SQLite `document_tickets` tidak dipakai runtime).*
   - `GET /api/documents/:id/preview` | `/download` memvalidasi Bearer JWT atau `?ticket=`, memanggil `fs.createReadStream()`, dan menyetel header CSP (`frame-ancestors` vs `sandbox`).
   - `DocumentPreviewModal.tsx` menukar ID dokumen ke URL `?ticket=...`, men-`fetch` biner (sambil tetap menyertakan Bearer token), membentuk `URL.createObjectURL(blob)`, merendernya ke `<img>`/`<iframe>`, dan memanggil `URL.revokeObjectURL()` saat ditutup.

---

## 4. Aliran Data Notifikasi & Audit Trail

- **Notifikasi Konfigurasi & Log SMTP (`notificationConfigService.ts`, `notificationSettingsStore.ts`):**
  - `notificationSettingsStore` langsung memanggil `GET /api/notifications/settings` (dan `/logs?limit=50` khusus `administrator`) saat konstruktor jika `auth_token` ada.
  - Backend membaca `notification_settings` (`id = 'global'`), menghitung status `ONLINE`/`OFFLINE` dari `process.env.SMTP_*`, dan pada `sendTestEmail` menulis baris `"GAGAL"`/`"BERHASIL"` langsung ke `notification_logs` tanpa mengirim email melalui pustaka SMTP.
- **Notifikasi Header In-App (`notificationAdapter.ts`):** Dihitung reaktif di memori browser dari `financeStore.getTagihanList()` & `orderStore.getOrdersByStage("Verifikasi")`; ID terbaca disimpan lokal di `localStorage["sun89_read_notification_ids"]`.
- **Audit Log (`auditRoutes.ts`, `auditService.ts`, `auditLog.ts`):**
  - Service backend menulis langsung ke `audit_logs` dalam transaksi masing-masing; `POST /api/audit-logs` mengganti aktor dengan `req.user` terverifikasi (mengabaikan identitas palsu dari klien).
  - Rute `DELETE /`, `POST /clear`, dan `DELETE /clear` diblokir oleh `rejectAuditMutation` (`405 AUDIT_LOG_IMMUTABLE`), menyisakan `clearAuditLogs` & `security_audit_logs` tanpa rute baca aktif.

---

## 5. Trace Tables Aliran Data Dokumen & RBAC

### 5.1 Trace: Unggah & Pratinjau Dokumen (`Upload → Disk → Ticket Map → Blob URL`)

| Step | Layer | Source | Action | Data | Destination | Persistence | Evidence |
|---|---|---|---|---|---|---|---|
| 1 | UI Utility | `fileCompressor.ts` | Konversi HEIC→JPEG & kompresi Canvas (<=1920px, <=5MB) | `File` → compressed `File` | `ApiDocumentProvider.uploadDocument()` | Browser RAM | `fileCompressor.ts:77–282` |
| 2 | API Provider | `apiDocumentProvider.ts` | Bungkus `FormData` (tanpa manual `Content-Type`) | `file`, `documentType`, `orderNo`, `invoiceId`, `metadata` | `POST /api/documents/upload` (25s) | HTTP Multipart | `apiDocumentProvider.ts:80–106` |
| 3 | Middleware & Validation | `documentRoutes.ts`, `fileValidation.ts` | `multer.memoryStorage()` + tolak signature berbahaya + cek *magic bytes* & struktur | `Buffer` tervalidasi + ekstensi kanonikal | `documentService.uploadDocument()` | RAM Server | `documentRoutes.ts:28–66`, `fileValidation.ts` |
| 4 | Storage & DB TX | `localDiskDocumentStorage.ts`, `dbDocumentRepository.ts` | Tulis `${UUID}${ext}` + SHA-256; `BEGIN IMMEDIATE` insert `documents` & reset approval order *(atau hapus file bila gagal)* | File biner + baris `documents` + `orders.data_json` + `audit_logs` | Disk `UPLOAD_DIR` & SQLite WAL | Disk + SQLite | `localDiskDocumentStorage.ts:58–88`, `documentService.ts:42–160` |
| 5 | Ticket & Stream | `documentController.ts`, `documentTicketService.ts` | `POST /:id/ticket` (anti-IDOR) → simpan `tkt_...` di `Map`; `GET /:id/preview` stream file | `DocumentAccessTicket` (`ttl=60s`, `maxUses=30`) + binary stream + CSP | `DocumentPreviewModal.tsx` | **In-Memory `Map`** Server | `documentTicketService.ts:30–143`, `documentController.ts:74–313` |
| 6 | Client Render | `DocumentPreviewModal.tsx` | `fetch` stream → `blob` → `URL.createObjectURL(blob)` (revoke saat tutup) | `Blob` Object URL | `<img>` / `<iframe>` | Memori Browser *(sementara)* | `DocumentPreviewModal.tsx:91–150` |

### 5.2 Trace: Pembaruan Matriks RBAC (`AccessManagement` → `PUT /api/permissions/:role` → `permissionStore`)

| Step | Layer | Source | Action | Data | Destination | Persistence | Evidence |
|---|---|---|---|---|---|---|---|
| 1 | UI | `AccessManagement.tsx` | Ubah checkbox modul/stage (`admin` atau `finance`), klik Simpan | `draftPermissions` *(tanpa `expectedVersion`/`lastUpdatedAt`)* | `permissionStore.saveRolePermissions()` | React State | `AccessManagement.tsx:246–273` |
| 2 | Store | `permissionStore.ts` | Validasi non-SVP klien & kirim `PUT` langsung *(bypass Repository)* | `{ modules, stages }` | `PUT /api/permissions/:role` | HTTP PUT | `permissionStore.ts:882–939` |
| 3 | Route & Validator | `permissionRoutes.ts`, `permissionController.ts`, `permissionValidator.ts` | `requireRoles("administrator")` + tolak `stage6_supervisi` & `access-management.manage` | Normalized `RolePermissions` | `dbPermissionRepository.updateRoleTransactional()` | — | `permissionRoutes.ts:20`, `permissionController.ts:57–179` |
| 4 | DB Repository TX | `dbPermissionRepository.ts` | `BEGIN IMMEDIATE`, cek OCC (jika dikirim), naikkan `version`, simpan JSON + `audit_logs` | `role_permissions.permissions_json`, `updated_at`, diff audit | SQLite WAL | Persisten SQLite | `dbPermissionRepository.ts` |
| 5 | Client Refresh | `permissionStore.ts` | Panggil `initFromApi()` ulang (`GET /api/permissions`), perbarui matriks & notify sidebar/UI | Authoritative `PermissionMatrix` | `permissionStore` listeners | Memori Klien | `permissionStore.ts:554–609, 930` |

---

## 6. Diagram Aliran Data Dokumen & Resolusi Tarif (Mermaid)

<!-- DIAGRAM: D-28-01 | Diagram Aliran Data Dokumen & Resolusi Tarif (Mermaid) (Source: 28-MASTER-DATA-AUTH-DOCUMENT-DATA-FLOW.md) -->


<!-- DIAGRAM: D-28-02 | Diagram Aliran Data Dokumen & Resolusi Tarif (Mermaid) (Source: 28-MASTER-DATA-AUTH-DOCUMENT-DATA-FLOW.md) -->

# Chapter 29: Synchronization, Error Propagation & Recovery {#ch-29}

<div class="source-trace">Primary Source: docs/technical-documentation/29-SYNCHRONIZATION-ERROR-AND-RECOVERY-FLOW.md</div>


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

<!-- DIAGRAM: D-29-01 | Diagram Sinkronisasi, Error & Pemulihan (Mermaid) (Source: 29-SYNCHRONIZATION-ERROR-AND-RECOVERY-FLOW.md) -->


<!-- DIAGRAM: D-29-02 | Diagram Sinkronisasi, Error & Pemulihan (Mermaid) (Source: 29-SYNCHRONIZATION-ERROR-AND-RECOVERY-FLOW.md) -->

# Chapter 30: Phase D Assessment & Data Flow Discrepancies {#ch-30}

<div class="source-trace">Primary Source: docs/technical-documentation/30-PHASE-D-DATA-FLOW-REPORT.md</div>


## 1. Ruang Lingkup & Berkas Sumber yang Diinspeksi

Phase D memetakan pergerakan data, transformasi, serialisasi, *layer bypass*, batas persistensi, sinkronisasi, transaksi, serta propagasi/pemulihan error pada seluruh sistem **Admin SUN89**:

- **Frontend Data & Transport Layer:** `src/app/App.tsx`, `src/app/hooks/useActionFeedback.ts`, `src/app/utils/{useLiveSync.tsx,actionErrorClassifier.ts,auditLog.ts,fileCompressor.ts}`, `src/data/storage/{storageTypes,memoryStorage}.ts`, `src/data/repositories/{order,finance,pricing,document,user}Repository.ts`, `src/data/api/api*Provider.ts`, `src/app/data/*.ts`, `src/domain/{order,finance,pricing,messenger}/*.ts`, serta komponen formulir/laporan utama (`BuatOrder`, `OrderTracking`, `FinanceContent`, `DataPenjualan`, `LabaRugiStatementView`, `ProfitReconciliationView`, `DocumentPreviewModal`).
- **Backend Pipeline, Storage & Repository Layer:** `server/src/{server,app}.ts`, `server/src/database/{db,schema}.ts`, `server/src/middleware/{securityHeaders,logger,rateLimiter,auth,validation,errorHandler}.ts`, `server/src/utils/{aliasNormalizer,canonicalHasher,dateNormalizer,timestampSerializer,fileValidation,pricingResolver,pricingSanityCheck,samsatComponentSync,serviceSnapshot}.ts`, `server/src/storage/{documentStorageAdapter,localDiskDocumentStorage}.ts`, seluruh controller dengan atau tanpa bypass (`order`, `finance`, `document`, `user`, `permission`, `wilayah`, `public`, dll.), seluruh service inti (`order`, `costRevisionTracker`, `orderCorrection`, `messenger`, `finance`, `canonicalInvoiceCalculator`, `cashLedgerCalculation`, `invoicePaymentVerification`, `permanentDelete`, `permanentErasure`, `document`, `documentTicket`, `notificationConfig`, `audit`, `pricing`), dan seluruh `server/src/repositories/db*.ts`.

---

## 2. Cakupan Dokumen, Trace & Diagram Phase D (`docs/technical-documentation/`)

| Dokumen | Cakupan Data Flow | Trace & Diagram Tersedia | Status |
|---|---|---|---|
| **[21-APPLICATION-DATA-FLOW-OVERVIEW.md (Ch. 21)](#ch-21)** | Model 3 jalur aktual, *persistence boundaries* (SQLite, Disk, *In-Memory Map*, `localStorage`), dan peta bypass lintas sistem. | Overall Application Data Flow (Mermaid) | Selesai |
| **[22-FRONTEND-DATA-FLOW.md (Ch. 22)](#ch-22)** | Hidrasi boot *fail-closed*, perbandingan transport Provider vs. *Direct Fetch*, token & timeout drift, *Optimistic vs. Pessimistic vs. Fire-and-Forget*, sinkronisasi antar-store. | Frontend Data Flow (Mermaid) | Selesai |
| **[23-API-REQUEST-LIFECYCLE.md (Ch. 23)](#ch-23)** | Urutan 18 langkah request–response, mutasi header struktural, variasi *response envelope*, dan pipeline *rate limiter* / `errorHandler`. | API Request Lifecycle (Mermaid) | Selesai |
| **[24-BACKEND-DATA-FLOW.md (Ch. 24)](#ch-24)** | Pipeline backend, peta bypass seluruh controller (`wilayah`, `permission`, `user[customer]`, `document[ticket]`, `public`), `BEGIN IMMEDIATE` / `SAVEPOINT` + karantina koneksi, dan transformasi WIB/UTC. | Backend Data Flow (Mermaid) | Selesai |
| **[25-ORDER-DATA-FLOW.md (Ch. 25)](#ch-25)** | Pembuatan order, idempotensi `CREATE_ORDER::`, penulisan ganda 28/26 kolom SQL vs `orders.data_json`, `mapRowToOrder` override, revisi Stage 4–6, koreksi, arsip/hapus. | **Trace:** Order Create & Stage Transition + Order Data Flow (Mermaid) | Selesai |
| **[26-MESSENGER-DATA-FLOW.md (Ch. 26)](#ch-26)** | Penurunan tugas dari `orders.data_json`, sanitasi `biayaJasa = 0`, 2 jalur API (`POST` spesifik vs `PUT` progres komponen), & reimbursement → `kas_messenger`. | **Trace:** Messenger Task Complete + Messenger Data Flow (Mermaid) | Selesai |
| **[27-FINANCE-DATA-FLOW.md (Ch. 27)](#ch-27)** | Komputasi server vs. klien (`canonicalInvoiceCalculator` vs. `computeCanonicalLabaRugi`), 2 jalur verifikasi bayar, OCC + `payoutIntentManager` (Web Locks), epoch map kas, & Void. | **Trace:** Invoice Payment & Cashback Refund + Finance Data Flow (Mermaid) | Selesai |
| **[28-MASTER-DATA-AUTH-DOCUMENT-DATA-FLOW.md (Ch. 28)](#ch-28)** | Resolusi tarif efektif 4-gerbang, antrean templat estimasi, validasi DB auth & `role_permissions` OCC, erasure `file_deletion_jobs`, upload *magic-bytes* → Disk → Ticket `Map` → Blob URL, notifikasi & audit. | **Trace:** Upload/Preview Dokumen & Update RBAC + 2 Mermaid Diagrams | Selesai |
| **[29-SYNCHRONIZATION-ERROR-AND-RECOVERY-FLOW.md (Ch. 29)](#ch-29)** | `LiveSyncManager` (45s polling, focus, `BroadcastChannel`), *dead listener* `sun89_order_mutated`, propagasi/sanitasi error, `UNKNOWN_OUTCOME`, dan rollback/non-rollback. | 2 Mermaid Diagrams (Synchronization & Recovery) | Selesai |
| **[30-PHASE-D-DATA-FLOW-REPORT.md (Ch. 30)](#ch-30)** | Laporan penyelesaian Phase D, ringkasan temuan, diskrepansi lintas fase, *unknowns*, kepatuhan batasan, & rekomendasi Phase E. | — | Selesai |
| **`README.md` *(Master Index)*** | Diperbarui dengan status Phase D, tautan `21`–`30`, observasi arsitektur, dan *Roadmap* terbaru (*Next: Phase E*). | — | Selesai |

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

<!-- PART_OPENER: Part V: API Architecture & Complete Reference (Phase E) -->

# Chapter 31: API Documentation Overview & Middleware Pipeline {#ch-31}

<div class="source-trace">Primary Source: docs/technical-documentation/31-API-DOCUMENTATION-OVERVIEW.md</div>

> [!NOTE]
> **Editorial Note (`XDOC-03`):** The bullet summary in source `31` lists 7 internal aliases; the authoritative inventory in Chapter 32 (`32-API-ENDPOINT-INVENTORY.md`) & Chapter 38 confirms **9** internal path/method aliases (`3` Order + `4` Finance + `2` Pricing) within the **183** canonical endpoints.


## 1. Ruang Lingkup & Posisi Phase E

Dokumen ini menjadi pintu masuk **Phase E — API Documentation** pada peta jalan `README.md` *(Master Index)*, melengkapi arsitektur ([01-SYSTEM-ARCHITECTURE.md (Ch. 1)](#ch-01), [04-BACKEND-ARCHITECTURE.md (Ch. 4)](#ch-04)), struktur DB ([06-DATABASE-OVERVIEW.md (Ch. 6)](#ch-06)), alur bisnis ([12-USER-FLOW-OVERVIEW.md (Ch. 12)](#ch-12)), serta aliran data ([21-APPLICATION-DATA-FLOW-OVERVIEW.md (Ch. 21)](#ch-21), [23-API-REQUEST-LIFECYCLE.md (Ch. 23)](#ch-23)).

Fokus Phase E adalah kontrak HTTP aktual: metode, *path*, *header*, *middleware*, parameter, *request body*, struktur respons, kode status HTTP, kode error, serta pemetaan pemanggil Frontend vs. *endpoint* yang hanya ada di Backend (*Backend-only*), *disabled* (`410`), atau *immutable* (`405`).

---

## 2. Inventaris Ringkas & Namespace API

Hasil inspeksi statis `server/src/app.ts` dan `server/src/routes/*.ts` membuktikan komposisi *endpoint* berikut:

| Kategori / Namespace | Sumber Mount (`app.ts`) | Jumlah Route Kanonik | Mount Alias | Catatan Status Khusus |
|---|---|---:|---:|---|
| **Health Probes** (`/api/health*`) | `app.get(...)` langsung (`L85–139`) | 3 | — | Dipasang **sebelum** `apiRateLimiter` (bebas autentikasi & *rate limit*); hanya `/api/health/live` yang dipanggil Frontend (`useLiveSync.tsx`). |
| **Auth** (`/api/auth/*`) | `authRouter` (`L145`) | 3 | — | `loginRateLimiter` pada `POST /login`; `requireAuth` pada `GET /me` & `POST /change-password`. |
| **Orders** (`/api/orders/*`) | `orderRouter` (`L146`) | 39 | *(2 path alias internal)* | Mencakup Stage 1–8, aksi kurir *pickup/samsat/delivery*, verifikasi biaya/pembayaran, & arsip. 2 *path alias* internal: `GET /archive` (`archived`) & `DELETE /archived/clear-all` (`archive/clear-all`). |
| **Pricing** (`/api/pricing/*`) | `pricingRouter` (`L147`) | 15 | *(2 alias method/path)* | Tarif dasar Samsat, konfigurasi biaya layanan (`batch-replicate`), & tarif operasional per Samsat (`PUT`/`POST`, `DELETE` query vs `:id`). |
| **Finance** (`/api/finance/*`) | `financeRouter` (`L148`) | 32 | *(3 alias internal)* | Tagihan, pembayaran, verifikasi pembayaran, profit, laba-rugi/PnL, cashback/refund, void, kas kantor, pengeluaran, kas messenger, rekonsiliasi, & 2 *route* transfer `410 TRANSFERS_DISABLED`. |
| **Users & Customer Accounts** (`/api/users/*`) | `userRouter` (`L149`) | 11 | — | Akun staf internal CRUD + reset password + *Permanent Erasure* (`preflight`, eksekusi, `file-deletion-jobs/:jobId/retry`) + daftar/status akun web pelanggan (`customers`). |
| **Employees** (`/api/employees/*`) | `employeeRouter` (`L150`) | 7 | — | Termasuk `GET /operational-lookup` (lookup minimal untuk Finance) & `GET /next-id`. |
| **Audit Logs** (`/api/audit-logs*` & `/api/audit*`) | `auditRouter` (`L151–152`) | 5 | +5 (`/api/audit/*`) | `GET` & `POST` aktif; 3 *route* mutasi/hapus (`DELETE /`, `POST /clear`, `DELETE /clear`) mengembalikan **405 `AUDIT_LOG_IMMUTABLE`**. |
| **Documents** (`/api/documents/*`) | `documentRouter` (`L153`) | 9 | — | Upload *multipart* (`multer` memory, maks. `5 MB` default), *in-memory single/multi-use ticket*, & *streaming* biner dengan `CSP` & `Content-Disposition`. |
| **Estimation** (`/api/estimation/*`) | `estimationRouter` (`L154`) | 5 | — | **Pengecualian Auth**: `GET /templates` & `GET /templates/:id` memakai `authenticateToken` (*optional auth*, mengizinkan anonim). |
| **Wilayah Administratif** (`/api/wilayah/*`) | `wilayahRouter` (`L155`) | 3 | — | *Non-standard envelope* (memakai `meta`, tanpa `timestamp`, error lokal `{ success: false, message }`). Seluruhnya *Backend-only*. |
| **Kantor Samsat** (`/api/samsat/offices/*`) | `samsatOfficeRouter` (`L156`) | 4 | — | Satu berkas `wilayahRoutes.ts`; *non-standard envelope*; UI memanggil `POST`/`PUT`/`DELETE` langsung dari `pricingStore` (bypass `ApiPricingProvider`). |
| **Notifications** (`/api/notifications/*`) | `notificationRouter` (`L157`) | 4 | — | Pengaturan SMTP & uji kirim email (`POST /test-email` memiliki penyimpangan *error envelope* pada status `400`). |
| **Permissions (RBAC)** (`/api/permissions/*`) | `permissionRouter` (`L158`) | 3 | — | `GET` terbuka untuk semua staf terautentikasi; `PUT /:role` (hanya `"admin"` / `"finance"`) & `POST /reset` khusus `administrator`. |
| **Payment Methods** (`/api/payment-methods/*`) | `paymentMethodRouter` (`L159`) | 6 | — | Master metode pembayaran; `GET /:id` `404` mengembalikan *envelope* tanpa objek `error`. |
| **Messenger** (`/api/messenger/*`) | `messengerRouter` (`L160`) | 10 | — | Tugas kurir, riwayat kurir, statistik kurir, & siklus penuh *reimbursement* (termasuk *void* & *permanent delete* UUID). |
| **Services** (`/api/services/*`) | `serviceRouter` (`L161`) | 4 | — | Layanan kanonik (8 layanan dilindungi dari `DELETE`). `POST /api/services` tidak ada. |
| **Order Corrections** (`/api/order-corrections/*`) | `orderCorrectionRouter` (`L162`) | 3 | — | Hanya memakai `requireAuth` (dan `requireRoles` di `/review`), tanpa `requirePermission`. Seluruhnya *Backend-only*. |
| **Public API** (`/api/v1/public/*` & `/api/public/*`) | `publicRouter` (`L165–166`) | 17 | +17 (`/api/public/*`) | Katalog publik, estimator biaya publik, pengajuan order publik + upload maks. 12 berkas, *tracking* ter-masking, serta auth/profil/kendaraan/pesanan pelanggan (`role: "customer"`). **Tidak ada pemanggil di SPA internal `src/`**. |
| **TOTAL** | **3 App Probes + 18 Routers (20 `app.use`)** | **183** | **+22** *(Total mounted: 205)* | Bandingkan dengan `documentation/openapi.yaml` yang berisi **155** operasi (mengklaim 148) dan menyimpan **29 *endpoint* hantu** (*stale*). |

---

## 3. Arsitektur Request Pipeline & Middleware Global

Seluruh permintaan HTTP yang masuk ke Express 5 (`server/src/app.ts`) melewati urutan eksekusi tetap sebelum menyentuh *router* modul:

<!-- DIAGRAM: D-31-01 | Arsitektur Request Pipeline & Middleware Global (Source: 31-API-DOCUMENTATION-OVERVIEW.md) -->


---

## 4. Konvensi Header, Autentikasi, & Skema Respons Standar

### 4.1 Mekanisme Autentikasi Aktual (Dua Domain JWT Terpisah)
Kedua domain menggunakan JWT HS256 yang ditandatangani oleh `JWT_SECRET` yang sama (`server/src/utils/crypto.ts`), dibedakan oleh nilai klaim `role`:
1. **API Internal (`/api/*` kecuali `/api/health*`, `/api/auth/login`, `/api/estimation/templates*`, serta `?ticket=` pada dokumen):**
   - Header wajib: `Authorization: Bearer <token>` (atau token mentah tanpa prefiks `Bearer ` yang tetap diterima oleh `requireAuth` di `server/src/middleware/auth.ts:105–108`).
   - `requireAuth` memverifikasi tanda tangan + masa berlaku JWT (24 jam / `86400s`) **dan** menanyakan tabel `users` di SQLite pada setiap *request* untuk memastikan akun masih ada (`401 REVOKED_IDENTITY`) dan `status === "Aktif"` (`401 ACCOUNT_INACTIVE`), serta menyinkronkan `role`, `jabatan`, dan `employeeId` terbaru dari database.
   - **Pengecualian:** `GET /api/estimation/templates` dan `GET /api/estimation/templates/:id` memakai `authenticateToken` (opsional; request anonim lolos dengan `req.user = null`). `GET /api/documents/:id/preview` dan `download` mengizinkan substitusi header JWT dengan *query string* `?ticket=tkt_<64-hex>`.
2. **Public API (`/api/v1/public/*` & `/api/public/*`):**
   - Endpoint katalog, estimasi, pembuatan order (`POST /orders`), serta *tracking* (`GET /orders/tracking`, `GET /orders/:orderNo/tracking`) **tidak memerlukan token**. (`POST /orders` dapat menerima JWT pelanggan secara opsional untuk mengaitkan `customer_id`).
   - Endpoint portal akun pelanggan (`/customer/me`, `/customer/password`, `/customer/orders`, `/customer/vehicles*`) menggunakan `extractCustomerAuth` yang mewajibkan `Authorization: Bearer <customer_jwt>` dengan `payload.role === "customer"`. Berbeda dengan staf internal, `extractCustomerAuth` **tidak** melakukan *re-query* ke tabel `customer_accounts.status_akun` pada setiap permintaan.
   - **Catatan Penting:** Header `X-Public-Api-Key` yang tercatat di `documentation/openapi.yaml` **tidak ada** di kode sumber mana pun dan **tidak diizinkan** oleh konfigurasi CORS `app.ts`.

### 4.2 Konvensi Header Permintaan & CORS *Whitelist*
Konfigurasi `cors` di `server/src/app.ts#L75` hanya mengizinkan `allowedHeaders`:
`Content-Type`, `Authorization`, `X-Requested-With`, `X-Idempotency-Key`, `x-idempotency-key`, `Accept`, `Cache-Control`, `cache-control`.

Implikasi penting yang terdeteksi dari inspeksi silang *Frontend-Backend*:
- Header `Idempotency-Key` (tanpa prefiks `X-`, digunakan oleh `ApiFinanceProvider.recordPayment` dan dibaca oleh `orderController.verifyPayment`) **tidak tercantum** di `cors.allowedHeaders` dan berpotensi memblokir *preflight* `OPTIONS` pada deployment lintas-origin (*cross-origin*).
- Header `X-Expected-Version` (dikirim oleh `ApiFinanceProvider.payoutCashback` dan `completeCashback`) juga **tidak tercantum** di `cors.allowedHeaders` (nilai tetap terbaca jika dikirim melalui *body* `expectedVersion` dan tidak terblokir *preflight* pada *same-origin*).

### 4.3 Struktur Envelope Sukses & Error Standar
Sebagian besar *controller* mengikuti bentuk *envelope* berikut:

- **Sukses Standar:**
  ```json
  {
    "success": true,
    "message": "OK",
    "data": {},
    "timestamp": "2026-11-20T00:00:00.000Z"
  }
  ```
  *(Variasi terverifikasi: endpoint paginasi `/api/orders` menambahkan `pagination`; `/api/messenger/*` & `/api/finance/kas-messenger` menambahkan `total` atau `summary` dan kadang menghilangkan `message`; `/api/permissions` menambahkan `metadata`; beberapa `DELETE` menghilangkan `data` atau `timestamp`.)*

- **Error Standar (`errorHandler.ts` & `validation.ts`):**
  ```json
  {
    "success": false,
    "error": {
      "code": "VALIDATION_ERROR",
      "message": "Pesan kesalahan berbahasa Indonesia yang aman untuk pengguna.",
      "field": "opsionalNamaField",
      "retryAfterSeconds": 60
    },
    "timestamp": "2026-11-20T00:00:00.000Z"
  }
  ```
  *(Penyimpangan besar terdapat pada `server/src/controllers/wilayahController.ts`, `server/src/controllers/paymentMethodController.ts#L26`, dan `server/src/controllers/notificationController.ts#L87-L91` yang mengembalikan `{ success: false, message }` tanpa objek `error` — dibahas tuntas di [37-API-ERRORS-CONTRACTS-DISCREPANCIES.md (Ch. 37)](#ch-37).)*

---

## 5. Peta Rujukan Dokumen Phase E

| Berkas | Fokus Pembahasan |
|---|---|
| **[31-API-DOCUMENTATION-OVERVIEW.md (Ch. 31)](#ch-31)** *(dokumen ini)* | Arsitektur global API, *namespace*, *pipeline* middleware, model autentikasi ganda, header, & konvensi *envelope*. |
| **[32-API-ENDPOINT-INVENTORY.md (Ch. 32)](#ch-32)** | Katalog induk **seluruh 183 *endpoint* kanonik + 22 mount alias** beserta hak akses, pemanggil Frontend, handler, & status aktualitas. |
| **[33-AUTH-AUTHORIZATION-MIDDLEWARE-API.md (Ch. 33)](#ch-33)** | Kontrak lengkap middleware keamanan, `validation.ts`, `/api/health*`, `/api/auth/*`, `/api/users/*`, `/api/employees/*`, `/api/permissions/*`, `/api/audit-logs`, & `/api/notifications/*` + *Trace Table*. |
| **[34-ORDER-MESSENGER-API.md (Ch. 34)](#ch-34)** | Kontrak rinci 39 *endpoint* `/api/orders/*`, 3 `/api/order-corrections/*`, & 10 `/api/messenger/*` + aturan *free-text notes*, Stage 6 SVP, *workflow tasks*, & *Trace Table*. |
| **[35-FINANCE-API.md (Ch. 35)](#ch-35)** | Kontrak rinci 32 *endpoint* `/api/finance/*` (termasuk OCC `payoutCashback`, *idempotency* UUID `delete`/`verify`, *void*, serta `410 TRANSFERS_DISABLED`) + *Trace Table*. |
| **[36-MASTER-DATA-DOCUMENT-PUBLIC-API.md (Ch. 36)](#ch-36)** | Kontrak 46 *endpoint* Master Data & Dokumen (*multipart* + *ticket streaming*) serta 17 *endpoint* Public API (`/api/v1/public/*`) + *Trace Table* & diagram alur publik. |
| **[37-API-ERRORS-CONTRACTS-DISCREPANCIES.md (Ch. 37)](#ch-37)** | Katalog lengkap status & kode error HTTP (`400`–`503`), mekanisme sanitasi produksi & `actionErrorClassifier`, penyimpangan kontrak kode vs Frontend vs `documentation/openapi.yaml`. |
| **[38-PHASE-E-API-DOCUMENTATION-REPORT.md (Ch. 38)](#ch-38)** | Laporan penyelesaian Phase E: statistik terverifikasi, daftar *confirmed/unknown*, kepatuhan batasan, & rekomendasi menuju Phase F. |

# Chapter 32: Complete API Endpoint Inventory (183 Canonical + 22 Aliases) {#ch-32}

<div class="source-trace">Primary Source: docs/technical-documentation/32-API-ENDPOINT-INVENTORY.md</div>


## Ringkasan Status Penggunaan Endpoint (183 Kanonik)

| Status Klasifikasi | Jumlah | Makna Operasional |
|---|---:|---|
| **`Frontend-used`** | ~94 | Dipanggil aktif dari antarmuka pengguna atau inisialisasi store (`initFromApi`, `useLiveSync`, komponen UI). Termasuk **2 *hydration-only/dead-code UI*** di `pengeluaran`. |
| **`Provider/Store-only (UI Unused)`** | ~9 | Fungsi pemanggil sudah ditulis di `Api*Provider` atau `*Store`, namun belum dipanggil oleh komponen UI mana pun (`rollback`, `cancel`, `messengers`, `voidReimbursement`, `completeInvoice`, `next-id`, `createUser`, `deleteUser`, `deleteService`, `reset-all`, `samsat-tariffs/:id`). |
| **`Backend-only`** | ~48 | Ada di Backend, namun tidak pernah dipanggil oleh kode Frontend `src/` (mencakup beberapa utilitas lookup, laporan Finance server-side, `order-corrections`, `wilayah`, dan *path/method alias* internal). |
| **`Public (No Internal SPA Caller)`** | 17 | Endpoint portal pelanggan `/api/v1/public/*` yang tidak memiliki pemanggil di SPA Admin internal `src/`. |
| **`Immutable 405`** | 3 | `DELETE /api/audit-logs`, `POST /api/audit-logs/clear`, `DELETE /api/audit-logs/clear` (selalu membalas `405 AUDIT_LOG_IMMUTABLE`). |
| **`Disabled 410`** | 2 | `POST /api/finance/transfer/messenger-to-office`, `POST /api/finance/transfer/office-to-messenger` (selalu membalas `410 TRANSFERS_DISABLED`). |
| **`Alias Mounts (+22)`** | +22 | `/api/audit/*` (`5` route, alias `/api/audit-logs/*`) dan `/api/public/*` (`17` route, alias `/api/v1/public/*`) — dicatat terpisah di Bagian 19. |

*(Catatan: Untuk mempermudah keterlacakan, kolom **Pemanggil Frontend** selalu menyebutkan apakah jalur melewati `Repo -> ApiProvider` atau **Direct Fetch (Bypass)** dari Store/Komponen.)*

---

## 1. Health Probes (`server/src/app.ts` — 3 Endpoints)

| # | Method | Path | Auth | Role / Permission | Middleware | Pemanggil Frontend & Layer | Controller / Handler | Status | Bukti |
|---:|---|---|---|---|---|---|---|---|---|
| 1 | `GET` | `/api/health` | Tidak | — | *(Sebelum `apiRateLimiter`)* | — | Inline handler (`app.ts:85–95`) | **Backend-only / Infra** | `app.ts:85` |
| 2 | `GET` | `/api/health/live` | Tidak | — | *(Sebelum `apiRateLimiter`)* | `useLiveSync.tsx:204` *(Direct `fetch`)* | Inline handler (`app.ts:85–95`) | **Frontend-used** | `app.ts:85`, `useLiveSync.tsx:204` |
| 3 | `GET` | `/api/health/ready` | Tidak | — | *(Sebelum `apiRateLimiter`)* | — | Inline handler + DB/Storage check (`app.ts:98–139`) | **Backend-only / Infra** | `app.ts:98` |

---

## 2. Authentication (`server/src/routes/authRoutes.ts` — 3 Endpoints)

| # | Method | Path | Auth | Role / Permission | Middleware | Pemanggil Frontend & Layer | Controller -> Service | Status | Bukti |
|---:|---|---|---|---|---|---|---|---|---|
| 4 | `POST` | `/api/auth/login` | Tidak | — | `apiRateLimiter`, `loginRateLimiter`, `validateLoginPayload` | `Auth.tsx` -> `userRepository` -> `ApiUserProvider.authenticateDetailed` | `authController.login` -> `authService.login` | **Frontend-used** | `authRoutes.ts:15` |
| 5 | `GET` | `/api/auth/me` | `requireAuth` | Semua staf aktif | `apiRateLimiter`, `requireAuth` | `App.tsx:325` *(Direct `fetch`)* | `authController.me` -> `authService.getMe` | **Frontend-used** | `authRoutes.ts:18` |
| 6 | `POST` | `/api/auth/change-password` | `requireAuth` | Semua staf aktif | `apiRateLimiter`, `requireAuth` | `Settings.tsx:78` *(Direct `fetch`)* | `authController.changePassword` -> `authService.changePassword` | **Frontend-used** | `authRoutes.ts:21` |

---

## 3. Orders (`server/src/routes/orderRoutes.ts` — 39 Endpoints)

| # | Method | Path | Auth | Role / Permission | Middleware | Pemanggil Frontend & Layer | Controller -> Service | Status | Bukti |
|---:|---|---|---|---|---|---|---|---|---|
| 7 | `GET` | `/api/orders` | `requireAuth` | `administrator, admin, finance` / `order-menu \| finance-penjualan (view)` | `apiRateLimiter`, Auth, RBAC | `ApiOrderProvider.initFromApi` & `refresh` | `orderController.getOrders` -> `orderService.getOrdersPaginated/getAllFlat/getActiveOrders` | **Frontend-used** *(query paginasi Backend-only)* | `orderRoutes.ts:56` |
| 8 | `GET` | `/api/orders/archived` | `requireAuth` | `administrator, admin, finance` / `order-history \| finance-penjualan (view)` | `apiRateLimiter`, Auth, RBAC | `ApiOrderProvider.initFromApi` & `refresh` | `orderController.getArchivedOrders` -> `orderService.getArchivedOrders*` | **Frontend-used** | `orderRoutes.ts:64` |
| 9 | `GET` | `/api/orders/archive` | `requireAuth` | `administrator, admin, finance` / `order-history \| finance-penjualan (view)` | `apiRateLimiter`, Auth, RBAC | — | `orderController.getArchivedOrders` | **Alias (Backend-only)** | `orderRoutes.ts:72` |
| 10 | `GET` | `/api/orders/:orderNo` | `requireAuth` | `administrator, admin, finance` / `order-menu \| order-tracking (view)` | `apiRateLimiter`, Auth, RBAC | — *(Provider pakai cache lokal)* | `orderController.getOrderByNo` -> `orderService.getByOrderNo` | **Backend-only** | `orderRoutes.ts:80` |
| 11 | `GET` | `/api/orders/:orderNo/status-history` | `requireAuth` | `administrator, admin, finance` / `order-menu \| order-tracking (view)` | `apiRateLimiter`, Auth, RBAC | — | `orderController.getOrderStatusHistory` -> `orderService.getStatusHistory` | **Backend-only** | `orderRoutes.ts:88` |
| 12 | `GET` | `/api/orders/:orderNo/cost-revisions` | `requireAuth` | `administrator, admin, finance, messenger` / `order-menu \| order-tracking \| messenger-task (view)` | `apiRateLimiter`, Auth, RBAC | — *(Embedded via GET `/api/orders`)* | `orderController.getOrderCostRevisions` -> `orderService.getCostRevisions` | **Backend-only** | `orderRoutes.ts:96` |
| 13 | `POST` | `/api/orders` | `requireAuth` | `administrator, admin` / `buat-order (manage)` | `apiRateLimiter`, Auth, RBAC, `validateOrderCreatePayload` | `BuatOrder.tsx` -> `orderStore.addOrderAsync` -> `ApiOrderProvider.syncOrderToBackend` | `orderController.createOrder` -> `orderService.createOrderWithIdempotency` | **Frontend-used** | `orderRoutes.ts:105` |
| 14 | `PUT` | `/api/orders/:orderNo` | `requireAuth` | `administrator, admin, messenger` / `order-tracking \| messenger-task (manage)` | `apiRateLimiter`, Auth, RBAC, `validateOrderUpdatePayload` | `OrderTracking.tsx`, `MessengerTask.tsx`, `FinanceContent.tsx` -> `ApiOrderProvider.updateOrder*` | `orderController.updateOrder` -> `orderService.updateOrder` | **Frontend-used** | `orderRoutes.ts:114` |
| 15 | `POST` | `/api/orders/:orderNo/verify` | `requireAuth` | `administrator, admin` / `requireStageAuthority` | `apiRateLimiter`, `requireAuth`, `requireStageAuthority` | `OrderTracking.tsx` -> `orderStore.verifyOrderAsync` -> `ApiOrderProvider.verifyOrderAsync` | `orderController.verifyOrder` -> `orderService.verifyOrder` | **Frontend-used** | `orderRoutes.ts:123` |
| 16 | `POST` | `/api/orders/:orderNo/advance` | `requireAuth` | `administrator, admin, [messenger*]` / `requireStageAuthority` | `apiRateLimiter`, `requireAuth`, `requireStageAuthority`, `validateStageTransitionPayload` | `OrderTracking.tsx`, `MessengerTask.tsx` -> `ApiOrderProvider.advanceOrderAsync` | `orderController.advanceOrder` -> `orderService.advanceOrder` | **Frontend-used** | `orderRoutes.ts:130` |
| 17 | `POST` | `/api/orders/:orderNo/rollback` | `requireAuth` | `administrator, admin` / `requireStageAuthority` *(Stage 6 khusus SVP)* | `apiRateLimiter`, `requireAuth`, `requireStageAuthority`, `validateStageTransitionPayload` | `orderStore.rollbackOrderAsync` -> `ApiOrderProvider.rollbackOrderAsync` *(UI tdk memanggil)* | `orderController.rollbackOrder` -> `orderService.rollbackOrder` | **Store/Provider-only (UI Unused)** | `orderRoutes.ts:138` |
| 18 | `DELETE` | `/api/orders/archive/clear-all` | `requireAuth` | `administrator, admin` / `order-history (manage)` | `apiRateLimiter`, Auth, RBAC | `OrderHistory.tsx` -> `orderStore` -> `ApiOrderProvider.clearArchivedOrders` *(fire-and-forget)* | `orderController.clearArchivedOrders` -> `orderService.clearArchivedOrders` | **Frontend-used** | `orderRoutes.ts:147` |
| 19 | `DELETE` | `/api/orders/archived/clear-all` | `requireAuth` | `administrator, admin` / `order-history (manage)` | `apiRateLimiter`, Auth, RBAC | — | `orderController.clearArchivedOrders` | **Alias (Backend-only)** | `orderRoutes.ts:156` |
| 20 | `POST` | `/api/orders/:orderNo/archive` | `requireAuth` | `administrator, admin` / `order-history (manage)` | `apiRateLimiter`, Auth, RBAC | `OrderTracking.tsx` -> `orderStore` -> `ApiOrderProvider.archiveOrderAsync` | `orderController.archiveOrder` -> `orderService.archiveOrder` | **Frontend-used** | `orderRoutes.ts:164` |
| 21 | `DELETE` | `/api/orders/:orderNo/archive` | `requireAuth` | `administrator, admin` / `order-history (manage)` | `apiRateLimiter`, Auth, RBAC | `OrderHistory.tsx` -> `orderStore` -> `ApiOrderProvider.deleteArchivedOrder` *(fire-and-forget)* | `orderController.deleteArchivedOrder` -> `orderService.deleteArchivedOrder` | **Frontend-used** | `orderRoutes.ts:172` |
| 22 | `DELETE` | `/api/orders/:orderNo` | `requireAuth` | `administrator, admin` / `order-menu (manage)` | `apiRateLimiter`, Auth, RBAC | `DataPenjualan.tsx` -> `financeStore` -> `orderRepository` -> `ApiOrderProvider.deleteOrder` | `orderController.hardDeleteOrder` -> `orderService.hardDeleteOrder` | **Frontend-used** | `orderRoutes.ts:180` |
| 23 | `POST` | `/api/orders/:orderNo/verify-payment` | `requireAuth` | `administrator, admin, finance` / `finance-tagihan (manage)` | `apiRateLimiter`, Auth, RBAC | `OrderTracking.tsx` -> `orderStore` -> `ApiOrderProvider.verifyPaymentAsync` | `orderController.verifyPayment` -> `orderService.verifyPayment` | **Frontend-used** | `orderRoutes.ts:188` |
| 24 | `POST` | `/api/orders/:orderNo/cancel` | `requireAuth` | `administrator, admin, finance` / `order-menu \| order-tracking (manage)` | `apiRateLimiter`, Auth, RBAC | `financeStore.cancelSalesOrder` / `orderStore.cancelOrder` -> `ApiOrderProvider.cancelOrder` *(UI tidak memanggil)* | `orderController.cancelOrder` -> `orderService.cancelOrder` | **Store/Provider-only (UI Unused)** | `orderRoutes.ts:196` |
| 25 | `POST` | `/api/orders/:orderNo/request-correction` | `requireAuth` | `administrator, admin, finance` / `order-menu \| order-tracking (manage)` | `apiRateLimiter`, Auth, RBAC | — | `orderController.requestOrderCorrection` -> `orderCorrectionService.requestCorrection` | **Backend-only** | `orderRoutes.ts:204` |
| 26 | `POST` | `/api/orders/:orderNo/verify-cost` | `requireAuth` | `administrator, admin` / `order-tracking (manage)` | `apiRateLimiter`, Auth, RBAC, `validateOrderCostVerificationPayload` | `OrderTracking.tsx:2194` -> `orderStore.verifyOrderCostAsync` *(Direct `fetch` bypass)* | `orderController.verifyOrderCost` -> `orderService.verifyOrderCost` | **Frontend-used** | `orderRoutes.ts:212` |
| 27 | `POST` | `/api/orders/:orderNo/approve-documents` | `requireAuth` | `administrator, admin` *(Stage 6 SVP only)* / `order-tracking (manage)` | `apiRateLimiter`, Auth, RBAC | `OrderTracking.tsx:1813,1880` -> `orderStore.approveDocumentsAsync` *(Direct `fetch` bypass)* | `orderController.approveOrderDocuments` -> `orderService.approveOrderDocuments` | **Frontend-used** | `orderRoutes.ts:221` |
| 28 | `POST` | `/api/orders/:orderNo/tasks/:taskType/accept` | `requireAuth` | `administrator, admin, messenger` / `messenger-task \| order-tracking (manage)` | `apiRateLimiter`, Auth, RBAC | `MessengerMobileTaskDetail`, `MessengerPoolTasksView`, `MessengerSamsatView` -> `messengerTaskAdapter` *(Direct `fetch`)* | `orderController.acceptMessengerTask` -> `orderService.acceptMessengerTask` | **Frontend-used** | `orderRoutes.ts:230` |
| 29 | `POST` | `/api/orders/:orderNo/tasks/:taskType/decline` | `requireAuth` | `administrator, admin, messenger` / `messenger-task \| order-tracking (manage)` | `apiRateLimiter`, Auth, RBAC | `MessengerMobileTaskDetail`, `MessengerPoolTasksView` -> `messengerTaskAdapter` *(Direct `fetch`)* | `orderController.declineMessengerTask` -> `orderService.declineMessengerTask` | **Frontend-used** | `orderRoutes.ts:238` |
| 30 | `POST` | `/api/orders/:orderNo/tasks/:taskType/reassign` | `requireAuth` | `administrator, admin` / `order-tracking (manage)` | `apiRateLimiter`, Auth, RBAC | `MessengerTask.tsx:455` -> `messengerTaskAdapter.reassignMessengerTaskAction` *(Direct `fetch`)* | `orderController.reassignMessengerTask` -> `orderService.reassignMessengerTask` | **Frontend-used** | `orderRoutes.ts:246` |
| 31 | `POST` | `/api/orders/:orderNo/tasks/:taskType/status` | `requireAuth` | `administrator, admin, messenger` / `messenger-task \| order-tracking (manage)` | `apiRateLimiter`, Auth, RBAC | `MessengerMobileTaskDetail.tsx:254` -> `messengerTaskAdapter.updateMessengerTaskStatusAction` *(Direct `fetch`)* | `orderController.updateMessengerTaskStatus` -> `orderService.updateMessengerTaskStatus` | **Frontend-used** | `orderRoutes.ts:254` |
| 32 | `PATCH` | `/api/orders/:orderNo/tasks/:taskType/status` | `requireAuth` | `administrator, admin, messenger` / `messenger-task \| order-tracking (manage)` | `apiRateLimiter`, Auth, RBAC | — | `orderController.updateMessengerTaskStatus` | **Alias (Backend-only)** | `orderRoutes.ts:262` |
| 33 | `POST` | `/api/orders/:orderNo/samsat/start` | `requireAuth` | `administrator, admin, messenger` / `order-tracking \| messenger-task (manage)` | `apiRateLimiter`, Auth, RBAC | `MessengerSamsatView`, `MessengerMobileTaskDetail`, `MessengerDeliveryPickupView` -> `messengerTaskAdapter` | `orderController.startSamsatProcess` -> `orderService.startSamsatProcess` | **Frontend-used** | `orderRoutes.ts:271` |
| 34 | `POST` | `/api/orders/:orderNo/samsat/subprogress` | `requireAuth` | `administrator, admin, messenger` / `order-tracking \| messenger-task (manage)` | `apiRateLimiter`, Auth, RBAC | `MessengerSamsatView.tsx:270` -> `messengerTaskAdapter.updateSamsatSubprogressAction` | `orderController.updateSamsatSubprogress` -> `orderService.updateSamsatSubprogress` | **Frontend-used** | `orderRoutes.ts:279` |
| 35 | `POST` | `/api/orders/:orderNo/samsat/complete` | `requireAuth` | `administrator, admin, messenger` / `order-tracking \| messenger-task (manage)` | `apiRateLimiter`, Auth, RBAC | `MessengerSamsatView.tsx:598`, `MessengerTask.tsx:770` -> `messengerTaskAdapter` | `orderController.completeSamsatProcess` -> `orderService.completeSamsatProcess` | **Frontend-used** | `orderRoutes.ts:287` |
| 36 | `POST` | `/api/orders/:orderNo/samsat/release` | `requireAuth` | `administrator, admin, messenger` / `order-tracking \| messenger-task (manage)` | `apiRateLimiter`, Auth, RBAC | `MessengerSamsatView.tsx:540` -> `messengerTaskAdapter` | `orderController.releaseSamsatTask` -> `orderService.releaseSamsatTask` | **Frontend-used** | `orderRoutes.ts:295` |
| 37 | `POST` | `/api/orders/:orderNo/pickup/start` | `requireAuth` | `administrator, admin, messenger` / `order-tracking \| messenger-task (manage)` | `apiRateLimiter`, Auth, RBAC | `MessengerMobileTaskDetail`, `MessengerDeliveryPickupView` -> `messengerTaskAdapter` | `orderController.startPickupTask` -> `orderService.startPickupTask` | **Frontend-used** | `orderRoutes.ts:304` |
| 38 | `POST` | `/api/orders/:orderNo/pickup/complete` | `requireAuth` | `administrator, admin, messenger` / `order-tracking \| messenger-task (manage)` | `apiRateLimiter`, Auth, RBAC | `MessengerMobileTaskDetail`, `MessengerTask` -> `messengerTaskAdapter` | `orderController.completePickupTask` -> `orderService.completePickupTask` | **Frontend-used** | `orderRoutes.ts:312` |
| 39 | `POST` | `/api/orders/:orderNo/pickup/release` | `requireAuth` | `administrator, admin, messenger` / `order-tracking \| messenger-task (manage)` | `apiRateLimiter`, Auth, RBAC | `MessengerMobileTaskDetail.tsx` -> `messengerTaskAdapter` | `orderController.releasePickupTask` -> `orderService.releasePickupTask` | **Frontend-used** | `orderRoutes.ts:320` |
| 40 | `POST` | `/api/orders/:orderNo/delivery/start` | `requireAuth` | `administrator, admin, messenger` / `order-tracking \| messenger-task (manage)` | `apiRateLimiter`, Auth, RBAC | `MessengerMobileTaskDetail`, `MessengerDeliveryPickupView` -> `messengerTaskAdapter` | `orderController.startDeliveryTask` -> `orderService.startDeliveryTask` | **Frontend-used** | `orderRoutes.ts:329` |
| 41 | `POST` | `/api/orders/:orderNo/delivery/complete` | `requireAuth` | `administrator, admin, messenger` / `order-tracking \| messenger-task (manage)` | `apiRateLimiter`, Auth, RBAC | `OrderTracking.tsx:2415` -> `ApiOrderProvider`; `MessengerMobileTaskDetail` -> `messengerTaskAdapter` | `orderController.completeDeliveryTask` -> `orderService.completeDeliveryTask` | **Frontend-used** | `orderRoutes.ts:337` |
| 42 | `POST` | `/api/orders/:orderNo/delivery/release` | `requireAuth` | `administrator, admin, messenger` / `order-tracking \| messenger-task (manage)` | `apiRateLimiter`, Auth, RBAC | `MessengerMobileTaskDetail.tsx:179` -> `messengerTaskAdapter` | `orderController.releaseDeliveryTask` -> `orderService.releaseDeliveryTask` | **Frontend-used** | `orderRoutes.ts:345` |
| 43 | `POST` | `/api/orders/:orderNo/samsat-pickup/kendala` | `requireAuth` | `administrator, admin, messenger` / `order-tracking \| messenger-task (manage)` | `apiRateLimiter`, Auth, RBAC | `MessengerJemputHasilDetailView.tsx:57` -> `messengerTaskAdapter` | `orderController.reportSamsatPickupKendala` -> `orderService.reportSamsatPickupKendala` | **Frontend-used** | `orderRoutes.ts:354` |
| 44 | `POST` | `/api/orders/:orderNo/samsat-pickup/recover` | `requireAuth` | `administrator, admin` / `order-tracking (manage)` | `apiRateLimiter`, Auth, RBAC | `OrderTracking.tsx:2717` -> `messengerTaskAdapter` | `orderController.recoverSamsatPickupKendala` -> `orderService.recoverSamsatPickupKendala` | **Frontend-used** | `orderRoutes.ts:362` |
| 45 | `POST` | `/api/orders/:orderNo/samsat-pickup/complete` | `requireAuth` | `administrator, admin, messenger` / `order-tracking \| messenger-task (manage)` | `apiRateLimiter`, Auth, RBAC | `MessengerJemputHasilDetailView.tsx:75` -> `messengerTaskAdapter` | `orderController.completeSamsatPickupTask` -> `orderService.completeSamsatPickupTask` | **Frontend-used** | `orderRoutes.ts:370` |

---

## 4. Pricing (`server/src/routes/pricingRoutes.ts` — 15 Endpoints)

| # | Method | Path | Auth | Role / Permission | Middleware | Pemanggil Frontend & Layer | Controller -> Service / Repo | Status | Bukti |
|---:|---|---|---|---|---|---|---|---|---|
| 46 | `GET` | `/api/pricing/effective` | `requireAuth` | Semua staf aktif *(tanpa `requireRoles`/`requirePermission`)* | `apiRateLimiter`, `requireAuth` | — *(Store menghitung di klien)* | `pricingController.getEffectivePricing` -> `pricingService.getEffectivePricing` | **Backend-only** | `pricingRoutes.ts:33` |
| 47 | `GET` | `/api/pricing/samsat` | `requireAuth` | Semua staf aktif | `apiRateLimiter`, `requireAuth` | `pricingStore` -> `ApiPricingProvider.initFromApi` | `pricingController.getSamsatItems` -> `pricingService.getAllSamsatItems` | **Frontend-used** | `pricingRoutes.ts:36` |
| 48 | `GET` | `/api/pricing/samsat/:id` | `requireAuth` | Semua staf aktif | `apiRateLimiter`, `requireAuth` | — | `pricingController.getSamsatItemById` -> `pricingService.getSamsatItemById` | **Backend-only** | `pricingRoutes.ts:39` |
| 49 | `POST` | `/api/pricing/samsat` | `requireAuth` | `administrator, admin` | `apiRateLimiter`, Auth, `requireRoles`, `validatePricingCreatePayload` | `HargaDasarSamsat.tsx` -> `pricingStore` -> `ApiPricingProvider.addSamsatItem` | `pricingController.createSamsatItem` -> `pricingService.createSamsatItem` | **Frontend-used** | `pricingRoutes.ts:43` |
| 50 | `PUT` | `/api/pricing/samsat/:id` | `requireAuth` | `administrator, admin` | `apiRateLimiter`, Auth, `requireRoles`, `validatePricingUpdatePayload` | `HargaDasarSamsat.tsx` -> `pricingStore` -> `ApiPricingProvider.updateSamsatItem` | `pricingController.updateSamsatItem` -> `pricingService.updateSamsatItem` | **Frontend-used** | `pricingRoutes.ts:51` |
| 51 | `GET` | `/api/pricing/services` | `requireAuth` | Semua staf aktif | `apiRateLimiter`, `requireAuth` | `pricingStore` -> `ApiPricingProvider.initFromApi` | `pricingController.getAllServicePricing` -> `pricingService.getAllServicePricing` | **Frontend-used** | `pricingRoutes.ts:58` |
| 52 | `POST` | `/api/pricing/services/batch-replicate` | `requireAuth` | `administrator, admin` | `apiRateLimiter`, Auth, `requireRoles` | `BiayaLayanan.tsx` -> `pricingStore` -> `ApiPricingProvider.batchReplicateServicePricing` | `pricingController.batchReplicateServicePricing` -> `pricingService` | **Frontend-used** | `pricingRoutes.ts:62` |
| 53 | `POST` | `/api/pricing/services` | `requireAuth` | `administrator, admin` | `apiRateLimiter`, Auth, `requireRoles`, `validateServicePricingPayload` | `BiayaLayanan.tsx` -> `pricingStore` -> `ApiPricingProvider.createServicePricing` | `pricingController.createServicePricing` -> `pricingService.createServicePricing` | **Frontend-used** | `pricingRoutes.ts:70` |
| 54 | `PUT` | `/api/pricing/services/:id` | `requireAuth` | `administrator, admin` | `apiRateLimiter`, Auth, `requireRoles`, `validateServicePricingPayload` | `BiayaLayanan.tsx` -> `pricingStore` -> `ApiPricingProvider.updateServicePricing` | `pricingController.updateServicePricing` -> `pricingService.updateServicePricing` | **Frontend-used** | `pricingRoutes.ts:78` |
| 55 | `DELETE` | `/api/pricing/services/:id` | `requireAuth` | `administrator, admin` | `apiRateLimiter`, Auth, `requireRoles` | `BiayaLayanan.tsx` -> `pricingStore` -> `ApiPricingProvider.deleteServicePricing` | `pricingController.deleteServicePricing` -> `pricingService.deleteServicePricing` | **Frontend-used** | `pricingRoutes.ts:86` |
| 56 | `GET` | `/api/pricing/samsat-tariffs` | `requireAuth` | Semua staf aktif | `apiRateLimiter`, `requireAuth` | `pricingStore` -> `ApiPricingProvider.getSamsatOperationalTariffs` | `pricingController.getSamsatOperationalTariffs` -> `pricingService` | **Frontend-used** | `pricingRoutes.ts:95` |
| 57 | `PUT` | `/api/pricing/samsat-tariffs` | `requireAuth` | `administrator, admin` | `apiRateLimiter`, Auth, `requireRoles` | `HargaDasarSamsat.tsx` -> `pricingStore` -> `ApiPricingProvider.updateSamsatOperationalTariff*` | `pricingController.updateSamsatOperationalTariffs` -> `pricingService` | **Frontend-used** | `pricingRoutes.ts:99` |
| 58 | `POST` | `/api/pricing/samsat-tariffs` | `requireAuth` | `administrator, admin` | `apiRateLimiter`, Auth, `requireRoles` | — | `pricingController.updateSamsatOperationalTariffs` | **Alias (Backend-only)** | `pricingRoutes.ts:107` |
| 59 | `DELETE` | `/api/pricing/samsat-tariffs` | `requireAuth` | `administrator, admin` | `apiRateLimiter`, Auth, `requireRoles` | `HargaDasarSamsat.tsx` -> `pricingStore` -> `ApiPricingProvider.deleteSamsatOperationalTariff(obj)` | `pricingController.deleteSamsatOperationalTariff` -> `pricingService` | **Frontend-used** | `pricingRoutes.ts:115` |
| 60 | `DELETE` | `/api/pricing/samsat-tariffs/:id` | `requireAuth` | `administrator, admin` | `apiRateLimiter`, Auth, `requireRoles` | `ApiPricingProvider.deleteSamsatOperationalTariff(str)` *(Store selalu kirim objek)* | `pricingController.deleteSamsatOperationalTariff` -> `pricingService` | **Provider-only (UI Unused)** | `pricingRoutes.ts:123` |

---

## 5. Finance (`server/src/routes/financeRoutes.ts` — 32 Endpoints)

| # | Method | Path | Auth | Role / Permission | Middleware | Pemanggil Frontend & Layer | Controller -> Service | Status | Bukti |
|---:|---|---|---|---|---|---|---|---|---|
| 61 | `GET` | `/api/finance/invoices` | `requireAuth` | `administrator, finance, admin` / `finance-tagihan \| finance-penjualan (view)` | `apiRateLimiter`, Auth, RBAC | `ApiFinanceProvider.initFromApi` | `financeController.getInvoices` -> `financeService.getAllInvoices` | **Frontend-used** | `financeRoutes.ts:44` |
| 62 | `GET` | `/api/finance/laba-rugi` | `requireAuth` | `administrator, finance` / `finance-laba-rugi (view)` | `apiRateLimiter`, Auth, RBAC | — *(UI hitung di `financeStore.getCanonicalLabaRugi`)* | `financeController.getLabaRugiSummary` -> `financeService.getCanonicalLabaRugiSummary` | **Backend-only** | `financeRoutes.ts:55` |
| 63 | `GET` | `/api/finance/pnl` | `requireAuth` | `administrator, finance` / `finance-laba-rugi (view)` | `apiRateLimiter`, Auth, RBAC | — | `financeController.getLabaRugiSummary` | **Alias (Backend-only)** | `financeRoutes.ts:63` |
| 64 | `GET` | `/api/finance/profit` | `requireAuth` | `administrator, finance` / `finance-profit (view)` | `apiRateLimiter`, Auth, RBAC | `ApiFinanceProvider.initFromApi` & `fetchFilteredProfitList` (`ProfitReconciliationView.tsx`) | `financeController.getProfitList` -> `dbFinanceRepository.getProfitList` | **Frontend-used** | `financeRoutes.ts:71` |
| 65 | `GET` | `/api/finance/invoices/:id` | `requireAuth` | `administrator, finance, admin` / `finance-tagihan (view)` | `apiRateLimiter`, Auth, RBAC | — *(`getInvoiceById` baca cache array lokal)* | `financeController.getInvoiceById` -> `financeService.getInvoiceById` | **Backend-only** | `financeRoutes.ts:80` |
| 66 | `GET` | `/api/finance/invoices/:invoiceNo/payments` | `requireAuth` | `administrator, finance, admin` / `finance-tagihan (view)` | `apiRateLimiter`, Auth, RBAC | `FinanceContent.tsx:932,1362` *(Direct `fetchWithTimeout`)* | `financeController.getInvoicePayments` -> `dbFinanceRepository.getPaymentsByInvoiceNo` | **Frontend-used** | `financeRoutes.ts:88` |
| 67 | `POST` | `/api/finance/invoices/:id/pay` | `requireAuth` | `administrator, finance` / `finance-tagihan (manage)` | `apiRateLimiter`, Auth, RBAC, `validateInvoicePaymentPayload` | `FinanceContent.tsx:1053` -> `ApiFinanceProvider.recordPayment` | `financeController.payInvoice` -> `financeService.recordPayment` | **Frontend-used** | `financeRoutes.ts:96` |
| 68 | `POST` | `/api/finance/invoices/:id/payments/:paymentId/verify` | `requireAuth` | `administrator, finance, admin` / `finance-tagihan (manage)` | `apiRateLimiter`, Auth, RBAC | — *(UI memakai `POST /api/orders/:orderNo/verify-payment`)* | `financeController.verifyInvoicePayment` -> `verifyInvoicePaymentAtomic` | **Backend-only** | `financeRoutes.ts:106` |
| 69 | `POST` | `/api/finance/invoices/:id/verify-payment` | `requireAuth` | `administrator, finance, admin` / `finance-tagihan (manage)` | `apiRateLimiter`, Auth, RBAC | — | `financeController.verifyInvoicePayment` -> `verifyInvoicePaymentAtomic` | **Alias (Backend-only)** | `financeRoutes.ts:115` |
| 70 | `GET` | `/api/finance/cashback-history` | `requireAuth` | `administrator, finance` / `finance-cashback-pending (view)` | `apiRateLimiter`, Auth, RBAC | — *(UI filter di `financeStore.getCashbackHistoryList`)* | `financeController.getCashbackHistory` -> `financeService.getCashbackHistory` | **Backend-only** | `financeRoutes.ts:124` |
| 71 | `POST` | `/api/finance/invoices/:id/cashback-payout` | `requireAuth` | `administrator, finance` / `finance-cashback-pending (manage)` | `apiRateLimiter`, Auth, RBAC | `FinanceContent.tsx` -> `financeStore` (`payoutIntentManager`) -> `ApiFinanceProvider.payoutCashback` | `financeController.payoutCashback` -> `financeService.payoutCashback` | **Frontend-used** | `financeRoutes.ts:132` |
| 72 | `POST` | `/api/finance/invoices/:id/cashback-complete` | `requireAuth` | `administrator, finance` / `finance-cashback-pending (manage)` | `apiRateLimiter`, Auth, RBAC | `FinanceContent.tsx:5039` -> `financeStore` -> `ApiFinanceProvider.completeCashback` | `financeController.completeCashback` -> `financeService.completeCashback` | **Frontend-used** | `financeRoutes.ts:141` |
| 73 | `POST` | `/api/finance/invoices/:id/complete` | `requireAuth` | `administrator, finance` / `finance-tagihan (manage)` | `apiRateLimiter`, Auth, RBAC | `financeStore.completeInvoice` -> `ApiFinanceProvider.completeInvoice` *(UI tidak memanggil)* | `financeController.completeInvoice` -> `financeService.completeInvoice` | **Store/Provider-only (UI Unused)** | `financeRoutes.ts:150` |
| 74 | `POST` | `/api/finance/invoices/:id/payments/:paymentId/void` | `requireAuth` | `administrator` *(SVP only)* / `finance-tagihan (manage)` | `apiRateLimiter`, Auth, RBAC | `FinanceContent.tsx:1352` -> `ApiFinanceProvider.voidInvoicePayment` | `financeController.voidInvoicePayment` -> `financeService.voidInvoicePayment` | **Frontend-used** | `financeRoutes.ts:158` |
| 75 | `POST` | `/api/finance/invoices/:id/cashback-payout/void` | `requireAuth` | `administrator` *(SVP only)* / `finance-cashback-pending (manage)` | `apiRateLimiter`, Auth, RBAC | `FinanceContent.tsx:1398` -> `ApiFinanceProvider.voidCashbackPayout` | `financeController.voidCashbackPayout` -> `financeService.voidCashbackPayout` | **Frontend-used** | `financeRoutes.ts:166` |
| 76 | `GET` | `/api/finance/audit/void-history` | `requireAuth` | `administrator` *(SVP only)* / `audit-log (view)` | `apiRateLimiter`, Auth, RBAC | `FinanceContent.tsx:1420` -> `ApiFinanceProvider.getVoidAuditHistory` | `financeController.getVoidAuditHistory` -> `financeService.getVoidAuditHistory` | **Frontend-used** | `financeRoutes.ts:174` |
| 77 | `GET` | `/api/finance/kas-kantor` | `requireAuth` | `administrator, finance` / `finance-kas-kantor (view)` | `apiRateLimiter`, Auth, RBAC | `ApiFinanceProvider.initFromApi` & `refreshKasKantor` | `financeController.getKasKantor` -> `financeService.getAllKasKantor` | **Frontend-used** | `financeRoutes.ts:183` |
| 78 | `POST` | `/api/finance/kas-kantor` | `requireAuth` | `administrator, finance` / `finance-kas-kantor (manage)` | `apiRateLimiter`, Auth, RBAC, `validateKasKantorPayload` | `FinanceContent.tsx:2781` -> `ApiFinanceProvider.addKasKantorAsync` | `financeController.addKasKantor` -> `financeService.addKasKantor` | **Frontend-used** | `financeRoutes.ts:191` |
| 79 | `PUT` | `/api/finance/kas-kantor/:id` | `requireAuth` | `administrator, finance` / `finance-kas-kantor (manage)` | `apiRateLimiter`, Auth, RBAC | `FinanceContent.tsx:2753` -> `ApiFinanceProvider.updateKasKantor` | `financeController.updateKasKantor` -> `financeService.updateKasKantor` | **Frontend-used** | `financeRoutes.ts:200` |
| 80 | `PATCH` | `/api/finance/kas-kantor/:id` | `requireAuth` | `administrator, finance` / `finance-kas-kantor (manage)` | `apiRateLimiter`, Auth, RBAC | — | `financeController.updateKasKantor` | **Alias (Backend-only)** | `financeRoutes.ts:209` |
| 81 | `DELETE` | `/api/finance/kas-kantor/:id` | `requireAuth` | `administrator` *(SVP only)* / `finance-kas-kantor (manage)` | `apiRateLimiter`, Auth, RBAC | `FinanceContent.tsx:2765` -> `ApiFinanceProvider.deleteKasKantor` | `financeController.deleteKasKantor` -> `permanentDeleteService` | **Frontend-used** | `financeRoutes.ts:218` |
| 82 | `GET` | `/api/finance/pengeluaran` | `requireAuth` | `administrator, finance` / `finance-pengeluaran (view)` | `apiRateLimiter`, Auth, RBAC | `ApiFinanceProvider.initFromApi:536` *(Rute UI `/finance/pengeluaran` redirect ke kas-kantor)* | `financeController.getPengeluaran` -> `financeService.getAllPengeluaran` | **Frontend-used (Hydration-only)** | `financeRoutes.ts:227` |
| 83 | `POST` | `/api/finance/pengeluaran` | `requireAuth` | `administrator, finance` / `finance-pengeluaran (manage)` | `apiRateLimiter`, Auth, RBAC, `validatePengeluaranPayload` | `FinanceContent.tsx:2869` -> `ApiFinanceProvider.addPengeluaran` *(UI tidak terjangkau karena redirect)* | `financeController.addPengeluaran` -> `financeService.addPengeluaran` | **Frontend Dead-Code UI** | `financeRoutes.ts:235` |
| 84 | `DELETE` | `/api/finance/pengeluaran/:id` | `requireAuth` | `administrator` *(SVP only)* / `finance-pengeluaran (manage)` | `apiRateLimiter`, Auth, RBAC | `FinanceContent.tsx:2907` -> `ApiFinanceProvider.deletePengeluaran` *(UI tidak terjangkau)* | `financeController.deletePengeluaran` -> `permanentDeleteService` | **Frontend Dead-Code UI** | `financeRoutes.ts:244` |
| 85 | `GET` | `/api/finance/kas-messenger` | `requireAuth` | `administrator, admin, finance, messenger` / dinamis (`messenger-task` / `finance-kas-messenger`, `view`) | `apiRateLimiter`, Auth, RBAC | `ApiFinanceProvider.initFromApi` & `refreshKasMessenger` | `financeController.getKasMessenger` -> `financeService.getAllKasMessenger` | **Frontend-used** | `financeRoutes.ts:253` |
| 86 | `POST` | `/api/finance/kas-messenger` | `requireAuth` | `administrator, finance, admin` / `finance-kas-messenger (manage)` | `apiRateLimiter`, Auth, RBAC | `FinanceContent.tsx:2030` -> `ApiFinanceProvider.addKasMessengerAsync` | `financeController.addKasMessenger` -> `financeService.addKasMessenger` | **Frontend-used** | `financeRoutes.ts:265` |
| 87 | `PUT` | `/api/finance/kas-messenger/:id` | `requireAuth` | `administrator, finance, admin` / `finance-kas-messenger (manage)` | `apiRateLimiter`, Auth, RBAC | `FinanceContent.tsx:2004` -> `ApiFinanceProvider.updateKasMessenger` | `financeController.updateKasMessenger` -> `financeService.updateKasMessenger` | **Frontend-used** | `financeRoutes.ts:273` |
| 88 | `PATCH` | `/api/finance/kas-messenger/:id` | `requireAuth` | `administrator, finance, admin` / `finance-kas-messenger (manage)` | `apiRateLimiter`, Auth, RBAC | — | `financeController.updateKasMessenger` | **Alias (Backend-only)** | `financeRoutes.ts:281` |
| 89 | `GET` | `/api/finance/cash-reconciliation` | `requireAuth` | `administrator, finance` / `finance-kas-kantor (view)` | `apiRateLimiter`, Auth, RBAC | — *(UI hitung di `financeStore.getCashFlowReconciliation`)* | `financeController.getCashReconciliation` -> `financeService.getCashLedgerReconciliation` | **Backend-only** | `financeRoutes.ts:289` |
| 90 | `DELETE` | `/api/finance/kas-messenger/:id` | `requireAuth` | `administrator` *(SVP only)* / `finance-kas-messenger (manage)` | `apiRateLimiter`, Auth, RBAC | `FinanceContent.tsx:2015` -> `ApiFinanceProvider.deleteKasMessenger` | `financeController.deleteKasMessenger` -> `permanentDeleteService` | **Frontend-used** | `financeRoutes.ts:297` |
| 91 | `POST` | `/api/finance/transfer/messenger-to-office` | `requireAuth` | `administrator, finance, admin` / `finance-kas-messenger (manage)` | `apiRateLimiter`, Auth, RBAC | — | `financeController.transferMessengerToOffice` -> `financeService` | **Disabled `410`** | `financeRoutes.ts:306` |
| 92 | `POST` | `/api/finance/transfer/office-to-messenger` | `requireAuth` | `administrator, finance, admin` / `finance-kas-kantor (manage)` | `apiRateLimiter`, Auth, RBAC | — | `financeController.transferOfficeToMessenger` -> `financeService` | **Disabled `410`** | `financeRoutes.ts:314` |

---

## 6. Users & Customer Accounts (`server/src/routes/userRoutes.ts` — 11 Endpoints)

| # | Method | Path | Auth | Role / Permission | Middleware | Pemanggil Frontend & Layer | Controller -> Service | Status | Bukti |
|---:|---|---|---|---|---|---|---|---|---|
| 93 | `GET` | `/api/users` | `requireAuth` | `administrator, admin` / `manajemen-pengguna (view)` | `apiRateLimiter`, Auth, RBAC | `karyawanPenggunaAdapter`, `App.tsx` -> `ApiUserProvider.initFromApi` | `userController.getUsers` -> `userService.getAll` | **Frontend-used** | `userRoutes.ts:26` |
| 94 | `GET` | `/api/users/customers` | `requireAuth` | `administrator, admin, finance` / `manajemen-pengguna (view)` | `apiRateLimiter`, Auth, RBAC | `ManajemenPengguna.tsx:64` *(Direct `fetch`)* | `userController.getCustomerAccounts` *(SQL langsung — Service Bypass)* | **Frontend-used** | `userRoutes.ts:35` |
| 95 | `PATCH` | `/api/users/customers/:customerId/status` | `requireAuth` | `administrator, admin` / `manajemen-pengguna (manage)` | `apiRateLimiter`, Auth, RBAC | `ManajemenPengguna.tsx:91` *(Direct `fetch`)* | `userController.updateCustomerAccountStatus` *(SQL langsung)* | **Frontend-used** | `userRoutes.ts:44` |
| 96 | `GET` | `/api/users/:id` | `requireAuth` | Self (`userId === id`) atau SVP/Admin berizin `manajemen-pengguna` | `apiRateLimiter`, `requireAuth`, `requireUserSelfOrAdmin` | — *(Provider pakai array cache)* | `userController.getUserById` -> `userService.getById` | **Backend-only** | `userRoutes.ts:53` |
| 97 | `POST` | `/api/users` | `requireAuth` | `administrator, admin` / `manajemen-pengguna (manage)` | `apiRateLimiter`, Auth, RBAC, `validateUserMutationPayload` | `userRepository` -> `ApiUserProvider.createUser` *(UI membuat akun via `POST /api/employees`)* | `userController.createUser` -> `userService.create` | **Provider-only (UI Unused)** | `userRoutes.ts:61` |
| 98 | `PUT` | `/api/users/:id` | `requireAuth` | `administrator, admin` / `manajemen-pengguna (manage)` | `apiRateLimiter`, Auth, RBAC, `validateUserMutationPayload` | `Profile.tsx:92`, `karyawanPenggunaAdapter` -> `ApiUserProvider.updateUser` | `userController.updateUser` -> `userService.update` | **Frontend-used** | `userRoutes.ts:70` |
| 99 | `DELETE` | `/api/users/:id` | `requireAuth` | `administrator, admin` / `manajemen-pengguna (manage)` | `apiRateLimiter`, Auth, RBAC | `userRepository` -> `ApiUserProvider.deleteUser` *(UI pakai Permanent Erasure)* | `userController.deleteUser` -> `userService.delete` | **Provider-only (UI Unused)** | `userRoutes.ts:79` |
| 100 | `POST` | `/api/users/:id/reset-password` | `requireAuth` | `administrator, admin` / `manajemen-pengguna (manage)` | `apiRateLimiter`, Auth, RBAC | `ManajemenPengguna.tsx:239` -> `karyawanPenggunaAdapter` -> `ApiUserProvider.resetPassword` | `userController.resetUserPassword` -> `userService.resetPassword` | **Frontend-used** | `userRoutes.ts:88` |
| 101 | `GET` | `/api/users/:id/permanent-erasure-preflight` | `requireAuth` | `administrator` *(SVP only)* / `manajemen-pengguna (manage)` | `apiRateLimiter`, Auth, RBAC | `PermanentErasureDialog.tsx:82` -> `karyawanPenggunaAdapter` *(Direct `fetch`)* | `userController.preflightPermanentErasure` -> `permanentErasureService` | **Frontend-used** | `userRoutes.ts:97` |
| 102 | `POST` | `/api/users/:id/permanent-erasure` | `requireAuth` | `administrator` *(SVP only)* / `manajemen-pengguna (manage)` | `apiRateLimiter`, Auth, RBAC | `PermanentErasureDialog.tsx:104` -> `karyawanPenggunaAdapter` *(Direct `fetch`)* | `userController.permanentErasureUser` -> `permanentErasureService` | **Frontend-used** | `userRoutes.ts:106` |
| 103 | `POST` | `/api/users/file-deletion-jobs/:jobId/retry` | `requireAuth` | `administrator` *(SVP only)* / `manajemen-pengguna (manage)` | `apiRateLimiter`, Auth, RBAC | — | `userController.retryFileDeletionJob` -> `permanentErasureService` | **Backend-only** | `userRoutes.ts:115` |

---

## 7. Employees (`server/src/routes/employeeRoutes.ts` — 7 Endpoints)

| # | Method | Path | Auth | Role / Permission | Middleware | Pemanggil Frontend & Layer | Controller -> Service | Status | Bukti |
|---:|---|---|---|---|---|---|---|---|---|
| 104 | `GET` | `/api/employees/operational-lookup` | `requireAuth` | `administrator, admin, finance` *(tanpa `requirePermission`)* | `apiRateLimiter`, Auth, `requireRoles` | `ApiEmployeeProvider.initFromApi:73` *(saat user punya Finance tapi tdk punya `employees`)* | `employeeController.getOperationalEmployeesLookup` -> `employeeService` | **Frontend-used** | `employeeRoutes.ts:22` |
| 105 | `GET` | `/api/employees` | `requireAuth` | `administrator, admin` / `manajemen-karyawan (view)` | `apiRateLimiter`, Auth, RBAC | `App.tsx`, `karyawanPenggunaAdapter` -> `ApiEmployeeProvider.initFromApi:73` | `employeeController.getEmployees` -> `employeeService.getAll` | **Frontend-used** | `employeeRoutes.ts:30` |
| 106 | `GET` | `/api/employees/next-id` | `requireAuth` | `administrator, admin` / `manajemen-karyawan (view)` | `apiRateLimiter`, Auth, RBAC | `ApiEmployeeProvider.getNextId` *(UI tidak memanggil)* | `employeeController.getNextEmployeeId` -> `employeeService.getNextId` | **Provider-only (UI Unused)** | `employeeRoutes.ts:39` |
| 107 | `GET` | `/api/employees/:id` | `requireAuth` | `administrator, admin` / `manajemen-karyawan (view)` | `apiRateLimiter`, Auth, RBAC | — *(Provider pakai array cache)* | `employeeController.getEmployeeById` -> `employeeService.getById` | **Backend-only** | `employeeRoutes.ts:48` |
| 108 | `POST` | `/api/employees` | `requireAuth` | `administrator, admin` / `manajemen-karyawan (manage)` | `apiRateLimiter`, Auth, RBAC | `karyawanPenggunaAdapter.addKaryawan` -> `ApiEmployeeProvider.createEmployee` | `employeeController.createEmployee` -> `employeeService.create` | **Frontend-used** | `employeeRoutes.ts:57` |
| 109 | `PUT` | `/api/employees/:id` | `requireAuth` | `administrator, admin` / `manajemen-karyawan (manage)` | `apiRateLimiter`, Auth, RBAC | `karyawanPenggunaAdapter.updateKaryawan` -> `ApiEmployeeProvider.updateEmployee` | `employeeController.updateEmployee` -> `employeeService.update` | **Frontend-used** | `employeeRoutes.ts:66` |
| 110 | `DELETE` | `/api/employees/:id` | `requireAuth` | `administrator, admin` / `manajemen-karyawan (manage)` | `apiRateLimiter`, Auth, RBAC | `karyawanPenggunaAdapter.deleteKaryawan` -> `ApiEmployeeProvider.deleteEmployee` | `employeeController.deleteEmployee` -> `employeeService.delete` | **Frontend-used** | `employeeRoutes.ts:75` |

---

## 8. Audit Logs (`server/src/routes/auditRoutes.ts` — 5 Kanonik + 5 Alias)

| # | Method | Path | Auth | Role / Permission | Middleware | Pemanggil Frontend & Layer | Controller -> Service | Status | Bukti |
|---:|---|---|---|---|---|---|---|---|---|
| 111 | `GET` | `/api/audit-logs` | `requireAuth` | `administrator, admin` *(tanpa `requirePermission`)* | `apiRateLimiter`, Auth, `requireRoles` | `App.tsx`, `AuditLog.tsx` -> `auditLog.initFromApi` *(Direct `fetch`)* | `auditController.getAuditLogs` -> `auditService.getLogs` | **Frontend-used** | `auditRoutes.ts:13` |
| 112 | `POST` | `/api/audit-logs` | `requireAuth` | Semua staf aktif | `apiRateLimiter`, `requireAuth` | `auditLog.log(...)` *(Direct `fetch`)* | `auditController.recordAuditLog` -> `auditService.recordLog` | **Frontend-used** | `auditRoutes.ts:21` |
| 113 | `DELETE` | `/api/audit-logs` | `requireAuth` | Semua staf aktif | `apiRateLimiter`, `requireAuth`, `rejectAuditMutation` | *Dead fallback di `auditLog.ts:218`* | `rejectAuditMutation` *(status `405`)* | **Immutable 405** | `auditRoutes.ts:40` |
| 114 | `POST` | `/api/audit-logs/clear` | `requireAuth` | Semua staf aktif | `apiRateLimiter`, `requireAuth`, `rejectAuditMutation` | *Dead fallback di `auditLog.ts:224`* | `rejectAuditMutation` *(status `405`)* | **Immutable 405** | `auditRoutes.ts:46` |
| 115 | `DELETE` | `/api/audit-logs/clear` | `requireAuth` | Semua staf aktif | `apiRateLimiter`, `requireAuth`, `rejectAuditMutation` | — | `rejectAuditMutation` *(status `405`)* | **Immutable 405** | `auditRoutes.ts:52` |

*(Seluruh 5 route ini juga tersedia di *alias mount* `/api/audit/*` — lihat Bagian 19.)*

---

## 9. Documents (`server/src/routes/documentRoutes.ts` — 9 Endpoints)

| # | Method | Path | Auth | Role / Permission | Middleware | Pemanggil Frontend & Layer | Controller -> Service | Status | Bukti |
|---:|---|---|---|---|---|---|---|---|---|
| 116 | `POST` | `/api/documents/upload` | `requireAuth` | Semua staf aktif | `apiRateLimiter`, `requireAuth`, `uploadRateLimiter`, `upload.single("file")` | `FinanceContent`, `FinanceAddPage`, `OrderTracking` -> `documentRepository` -> `ApiDocumentProvider.uploadDocument` | `documentController.uploadDocument` -> `documentService.uploadDocument` | **Frontend-used** | `documentRoutes.ts:45` |
| 117 | `GET` | `/api/documents/order/:orderNo` | `requireAuth` | Semua staf *(kurir dibatasi ke order yg ditugaskan/kosong)* | `apiRateLimiter`, `requireAuth` | `OrderTracking`, `FinanceDetailPage` -> `documentRepository` -> `ApiDocumentProvider.getDocumentsByOrder` | `documentController.getDocumentsByOrder` -> `documentService` | **Frontend-used** | `documentRoutes.ts:58` |
| 118 | `GET` | `/api/documents/invoice/:invoiceId` | `requireAuth` | Semua staf selain `messenger` | `apiRateLimiter`, `requireAuth` | `ApiDocumentProvider.getDocumentsByInvoice` *(UI tidak memanggil)* | `documentController.getDocumentsByInvoice` -> `documentService` | **Provider-only (UI Unused)** | `documentRoutes.ts:61` |
| 119 | `POST` | `/api/documents/:id/ticket` | `requireAuth` | Semua staf *(akses sesuai matriks dokumen)* | `apiRateLimiter`, `requireAuth` | `DocumentPreviewModal`, `OrderHistoryDocumentDialog`, `FinanceContent`, `FinanceAddPage` -> `ApiDocumentProvider.createAccessTicket` | `documentController.createAccessTicket` -> `documentTicketService` | **Frontend-used** | `documentRoutes.ts:64` |
| 120 | `GET` | `/api/documents/:id/preview` | JWT **atau** `?ticket=` | Sesuai matriks dokumen | `apiRateLimiter` *(tanpa route-level `requireAuth`)* | `DocumentPreviewModal`, `OrderHistoryDocumentDialog`, `FinanceContent` | `documentController.previewDocument` -> `documentService` | **Frontend-used** | `documentRoutes.ts:67` |
| 121 | `GET` | `/api/documents/:id/download` | JWT **atau** `?ticket=` | Sesuai matriks dokumen | `apiRateLimiter` *(tanpa route-level `requireAuth`)* | `FinanceAddPage.tsx:1546` -> `documentRepository.getAuthenticatedDownloadUrl` | `documentController.downloadDocument` -> `documentService` | **Frontend-used** | `documentRoutes.ts:70` |
| 122 | `GET` | `/api/documents/:id` | `requireAuth` | Sesuai matriks dokumen | `apiRateLimiter`, `requireAuth` | `ApiDocumentProvider.getDocumentById` *(UI tidak memanggil)* | `documentController.getDocumentById` -> `documentService` | **Provider-only (UI Unused)** | `documentRoutes.ts:73` |
| 123 | `DELETE` | `/api/documents/:id` | `requireAuth` | `administrator, admin`, atau pengunggah asli | `apiRateLimiter`, `requireAuth` | `FinanceAddPage`, `OrderTracking` -> `documentRepository` -> `ApiDocumentProvider.deleteDocument` | `documentController.deleteDocument` -> `documentService` | **Frontend-used** | `documentRoutes.ts:76` |
| 124 | `PATCH` | `/api/documents/:id/link-order` | `requireAuth` | Semua staf aktif | `apiRateLimiter`, `requireAuth` | `financeStore.ts` -> `documentRepository` -> `ApiDocumentProvider.linkOrder` | `documentController.linkDocumentToOrder` -> `documentService` | **Frontend-used** | `documentRoutes.ts:79` |

---

## 10. Estimation Templates (`server/src/routes/estimationRoutes.ts` — 5 Endpoints)

| # | Method | Path | Auth | Role / Permission | Middleware | Pemanggil Frontend & Layer | Controller -> Service | Status | Bukti |
|---:|---|---|---|---|---|---|---|---|---|
| 125 | `GET` | `/api/estimation/templates` | **Opsional** (`authenticateToken`) | Publik / Semua staf | `apiRateLimiter`, `authenticateToken` | `estimationStore.initFromBackend` *(Direct `fetch`)* | `estimationController.getTemplates` -> `estimationService` | **Frontend-used** | `estimationRoutes.ts:13` |
| 126 | `GET` | `/api/estimation/templates/:id` | **Opsional** (`authenticateToken`) | Publik / Semua staf | `apiRateLimiter`, `authenticateToken` | — *(Store pakai map lokal)* | `estimationController.getTemplateById` -> `estimationService` | **Backend-only** | `estimationRoutes.ts:14` |
| 127 | `PUT` | `/api/estimation/templates/:id` | `requireAuth` | `administrator, admin` | `apiRateLimiter`, Auth, `requireRoles` | `EstimationMasterManager`, `Estimator*`, `BiayaLayanan` -> `estimationStore.performTemplatePut` | `estimationController.updateTemplate` -> `estimationService` | **Frontend-used** | `estimationRoutes.ts:17` |
| 128 | `POST` | `/api/estimation/templates/:id/reset` | `requireAuth` | `administrator, admin` | `apiRateLimiter`, Auth, `requireRoles` | `EstimationMasterManager`, `Estimator*` -> `estimationStore.resetToDefaultAsync(id)` | `estimationController.resetTemplate` -> `estimationService` | **Frontend-used** | `estimationRoutes.ts:18` |
| 129 | `POST` | `/api/estimation/reset-all` | `requireAuth` | `administrator, admin` | `apiRateLimiter`, Auth, `requireRoles` | `estimationStore.resetToDefaultAsync()` *(Cabang tanpa ID tidak pernah dipanggil UI)* | `estimationController.resetAllTemplates` -> `estimationService` | **Store-only (UI Unused)** | `estimationRoutes.ts:19` |

---

## 11. Wilayah Administratif (`server/src/routes/wilayahRoutes.ts` `wilayahRouter` — 3 Endpoints)

| # | Method | Path | Auth | Role / Permission | Middleware | Pemanggil Frontend & Layer | Controller -> Service / Repo | Status | Bukti |
|---:|---|---|---|---|---|---|---|---|---|
| 130 | `GET` | `/api/wilayah` | `requireAuth` | Semua staf aktif | `apiRateLimiter`, `requireAuth` | — *(UI baca file statis `wilayahIndonesiaData.ts`)* | `wilayahController.getWilayahList` -> `wilayahRepo` | **Backend-only** | `wilayahRoutes.ts:14` |
| 131 | `GET` | `/api/wilayah/provinces` | `requireAuth` | Semua staf aktif | `apiRateLimiter`, `requireAuth` | — | `wilayahController.getProvinces` -> `wilayahRepo` | **Backend-only** | `wilayahRoutes.ts:15` |
| 132 | `GET` | `/api/wilayah/:kode` | `requireAuth` | Semua staf aktif | `apiRateLimiter`, `requireAuth` | — | `wilayahController.getWilayahByKode` -> `wilayahRepo` | **Backend-only** | `wilayahRoutes.ts:16` |

---

## 12. Samsat Offices (`server/src/routes/wilayahRoutes.ts` `samsatOfficeRouter` — 4 Endpoints)

| # | Method | Path | Auth | Role / Permission | Middleware | Pemanggil Frontend & Layer | Controller -> Service / Repo | Status | Bukti |
|---:|---|---|---|---|---|---|---|---|---|
| 133 | `GET` | `/api/samsat/offices` | `requireAuth` | Semua staf aktif | `apiRateLimiter`, `requireAuth` | `pricingStore` -> `ApiPricingProvider.initFromApi` | `wilayahController.getSamsatOffices` -> `wilayahRepo` | **Frontend-used** | `wilayahRoutes.ts:22` |
| 134 | `POST` | `/api/samsat/offices` | `requireAuth` | `administrator, admin` | `apiRateLimiter`, Auth, `requireRoles` | `WilayahSamsatManager` -> `pricingStore.addSamsat` *(Direct `fetch` bypass)* | `wilayahController.createSamsatOffice` -> `wilayahRepo` | **Frontend-used** | `wilayahRoutes.ts:23` |
| 135 | `PUT` | `/api/samsat/offices/:id` | `requireAuth` | `administrator, admin` | `apiRateLimiter`, Auth, `requireRoles` | `WilayahSamsatManager` -> `pricingStore.updateSamsat` / `linkSamsatToWilayah` *(Direct `fetch`)* | `wilayahController.updateSamsatOffice` -> `wilayahRepo` | **Frontend-used** | `wilayahRoutes.ts:24` |
| 136 | `DELETE` | `/api/samsat/offices/:id` | `requireAuth` | `administrator, admin` | `apiRateLimiter`, Auth, `requireRoles` | `WilayahSamsatManager` -> `pricingStore.deleteSamsat` *(Direct `fetch`)* | `wilayahController.deleteSamsatOffice` -> `wilayahRepo` + DB SQL | **Frontend-used** | `wilayahRoutes.ts:25` |

---

## 13. Notifications (`server/src/routes/notificationRoutes.ts` — 4 Endpoints)

| # | Method | Path | Auth | Role / Permission | Middleware | Pemanggil Frontend & Layer | Controller -> Service | Status | Bukti |
|---:|---|---|---|---|---|---|---|---|---|
| 137 | `GET` | `/api/notifications/settings` | `requireAuth` | `administrator, admin, finance, messenger` | `apiRateLimiter`, Auth, `requireRoles` | `notificationSettingsStore.fetchFromApi` *(Direct `fetch`)* | `notificationController.getNotificationSettings` -> `notificationConfigService` | **Frontend-used** | `notificationRoutes.ts:18` |
| 138 | `PUT` | `/api/notifications/settings` | `requireAuth` | `administrator` *(SVP only)* | `apiRateLimiter`, Auth, `requireRoles` | `Settings.tsx:58` -> `notificationSettingsStore.saveSettings` *(Direct `fetch`)* | `notificationController.updateNotificationSettings` -> `notificationConfigService` | **Frontend-used** | `notificationRoutes.ts:26` |
| 139 | `POST` | `/api/notifications/test-email` | `requireAuth` | `administrator` *(SVP only)* | `apiRateLimiter`, Auth, `requireRoles` | `Settings` -> `notificationSettingsStore.sendTestEmail` *(Direct `fetch`)* | `notificationController.sendTestEmail` -> `notificationConfigService` | **Frontend-used** | `notificationRoutes.ts:34` |
| 140 | `GET` | `/api/notifications/logs` | `requireAuth` | `administrator` *(SVP only)* | `apiRateLimiter`, Auth, `requireRoles` | `NotificationHistory.tsx:534`, `notificationSettingsStore.fetchLogs` | `notificationController.getNotificationLogs` -> `notificationConfigService` | **Frontend-used** | `notificationRoutes.ts:42` |

---

## 14. Permissions (`server/src/routes/permissionRoutes.ts` — 3 Endpoints)

| # | Method | Path | Auth | Role / Permission | Middleware | Pemanggil Frontend & Layer | Controller -> Repo | Status | Bukti |
|---:|---|---|---|---|---|---|---|---|---|
| 141 | `GET` | `/api/permissions` | `requireAuth` | Semua staf aktif | `apiRateLimiter`, `requireAuth` | `App.tsx:251`, `permissionStore.initFromApi` *(Direct `fetch`)* | `permissionController.getPermissions` -> `dbPermissionRepository` | **Frontend-used** | `permissionRoutes.ts:17` |
| 142 | `PUT` | `/api/permissions/:role` | `requireAuth` | `administrator` *(SVP only)* | `apiRateLimiter`, Auth, `requireRoles` | `AccessManagement.tsx:250` -> `permissionStore.saveRolePermissions` | `permissionController.updateRolePermissions` -> `dbPermissionRepository` | **Frontend-used** | `permissionRoutes.ts:20` |
| 143 | `POST` | `/api/permissions/reset` | `requireAuth` | `administrator` *(SVP only)* | `apiRateLimiter`, Auth, `requireRoles` | `AccessManagement.tsx:278` -> `permissionStore.resetToDefaults` | `permissionController.resetPermissions` -> `dbPermissionRepository` | **Frontend-used** | `permissionRoutes.ts:23` |

---

## 15. Payment Methods (`server/src/routes/paymentMethodRoutes.ts` — 6 Endpoints)

| # | Method | Path | Auth | Role / Permission | Middleware | Pemanggil Frontend & Layer | Controller -> Service | Status | Bukti |
|---:|---|---|---|---|---|---|---|---|---|
| 144 | `GET` | `/api/payment-methods` | `requireAuth` | Semua staf aktif | `apiRateLimiter`, `requireAuth` | `paymentMethodStore.initFromApi` *(Direct `fetch`)* | `paymentMethodController.getPaymentMethods` -> `paymentMethodService` | **Frontend-used** | `paymentMethodRoutes.ts:18` |
| 145 | `GET` | `/api/payment-methods/:id` | `requireAuth` | Semua staf aktif | `apiRateLimiter`, `requireAuth` | — | `paymentMethodController.getPaymentMethodById` -> `paymentMethodService` | **Backend-only** | `paymentMethodRoutes.ts:19` |
| 146 | `POST` | `/api/payment-methods` | `requireAuth` | `administrator, admin, finance` / `master-metode-pembayaran (manage)` | `apiRateLimiter`, Auth, RBAC | `MetodePembayaranMaster` -> `paymentMethodStore.addPaymentMethod` | `paymentMethodController.createPaymentMethod` -> `paymentMethodService` | **Frontend-used** | `paymentMethodRoutes.ts:22` |
| 147 | `PUT` | `/api/payment-methods/:id` | `requireAuth` | `administrator, admin, finance` / `master-metode-pembayaran (manage)` | `apiRateLimiter`, Auth, RBAC | `MetodePembayaranMaster` -> `paymentMethodStore.updatePaymentMethod` | `paymentMethodController.updatePaymentMethod` -> `paymentMethodService` | **Frontend-used** | `paymentMethodRoutes.ts:30` |
| 148 | `PATCH` | `/api/payment-methods/:id/status` | `requireAuth` | `administrator, admin, finance` / `master-metode-pembayaran (manage)` | `apiRateLimiter`, Auth, RBAC | — *(UI toggle via `PUT /:id`)* | `paymentMethodController.updatePaymentMethodStatus` -> `paymentMethodService` | **Backend-only** | `paymentMethodRoutes.ts:38` |
| 149 | `DELETE` | `/api/payment-methods/:id` | `requireAuth` | `administrator, admin, finance` / `master-metode-pembayaran (manage)` | `apiRateLimiter`, Auth, RBAC | `MetodePembayaranMaster` -> `paymentMethodStore.deletePaymentMethod` | `paymentMethodController.deletePaymentMethod` -> `paymentMethodService` | **Frontend-used** | `paymentMethodRoutes.ts:46` |

---

## 16. Messenger (`server/src/routes/messengerRoutes.ts` — 10 Endpoints)

| # | Method | Path | Auth | Role / Permission | Middleware | Pemanggil Frontend & Layer | Controller -> Service | Status | Bukti |
|---:|---|---|---|---|---|---|---|---|---|
| 150 | `GET` | `/api/messenger/my-tasks` | `requireAuth` | `messenger, administrator, admin` / `messenger-task (view)` | `apiRateLimiter`, Auth, RBAC | `ApiOrderProvider.initFromApi` & `refresh` *(saat `role === "messenger"`)* | `messengerController.getMyTasks` -> `messengerService.getMyTasks` | **Frontend-used** | `messengerRoutes.ts:24` |
| 151 | `GET` | `/api/messenger/messengers` | `requireAuth` | `administrator, admin, finance, messenger` / dinamis (`view`) | `apiRateLimiter`, Auth, RBAC | `ApiMessengerProvider.getMessengers` *(UI tdk memanggil)* | `messengerController.getMessengersWithStats` -> `messengerService` | **Provider-only (UI Unused)** | `messengerRoutes.ts:33` |
| 152 | `GET` | `/api/messenger/history` | `requireAuth` | `administrator, admin, finance, messenger` / `messenger-history (view)` | `apiRateLimiter`, Auth, RBAC | `MessengerHistory.tsx:124` -> `apiMessengerProvider.getMessengerHistory` | `messengerController.getMessengerHistory` -> `messengerService` | **Frontend-used** | `messengerRoutes.ts:50` |
| 153 | `GET` | `/api/messenger/tasks/:orderNo` | `requireAuth` | `administrator, admin, finance, messenger` / dinamis (`view`) | `apiRateLimiter`, Auth, RBAC | — | `messengerController.getTaskDetail` -> `messengerService.getTaskDetail` | **Backend-only** | `messengerRoutes.ts:59` |
| 154 | `GET` | `/api/messenger/reimbursements` | `requireAuth` | `administrator, admin, finance, messenger` / dinamis (`view`) | `apiRateLimiter`, Auth, RBAC | `FinanceContent`, `MessengerReimbursementView` -> `financeStore.refreshReimbursements` *(Direct `fetch`)* | `messengerController.getReimbursements` -> `messengerService` | **Frontend-used** | `messengerRoutes.ts:74` |
| 155 | `POST` | `/api/messenger/reimbursements` | `requireAuth` | `administrator, admin, messenger` / `messenger-task \| finance-kas-messenger (manage)` | `apiRateLimiter`, Auth, RBAC | `MessengerReimbursementView:170` -> `financeStore.submitReimbursement` | `messengerController.createReimbursement` -> `messengerService` | **Frontend-used** | `messengerRoutes.ts:89` |
| 156 | `PATCH` | `/api/messenger/reimbursements/:id/review` | `requireAuth` | `administrator, admin, finance` / `finance-kas-messenger (manage)` | `apiRateLimiter`, Auth, RBAC | `FinanceContent.tsx:1877` -> `financeStore.reviewReimbursement` | `messengerController.reviewReimbursement` -> `messengerService` | **Frontend-used** | `messengerRoutes.ts:98` |
| 157 | `POST` | `/api/messenger/reimbursements/:id/pay` | `requireAuth` | `administrator, finance, admin` / `finance-kas-messenger (manage)` | `apiRateLimiter`, Auth, RBAC | `FinanceContent.tsx:1914` -> `financeStore.payReimbursement` | `messengerController.payReimbursement` -> `messengerService` | **Frontend-used** | `messengerRoutes.ts:107` |
| 158 | `POST` | `/api/messenger/reimbursements/:id/void` | `requireAuth` | `administrator` *(SVP only)* / `finance-kas-messenger (manage)` | `apiRateLimiter`, Auth, RBAC | `financeStore.voidReimbursement` *(UI tidak memanggil)* | `messengerController.voidReimbursement` -> `messengerService` | **Store-only (UI Unused)** | `messengerRoutes.ts:116` |
| 159 | `DELETE` | `/api/messenger/reimbursements/:id` | `requireAuth` | `administrator` *(SVP only)* / `finance-kas-messenger (manage)` | `apiRateLimiter`, Auth, RBAC | — | `messengerController.deleteReimbursementPermanently` -> `permanentDeleteService` | **Backend-only** | `messengerRoutes.ts:125` |

---

## 17. Services (`server/src/routes/serviceRoutes.ts` — 4 Endpoints)

| # | Method | Path | Auth | Role / Permission | Middleware | Pemanggil Frontend & Layer | Controller -> Service | Status | Bukti |
|---:|---|---|---|---|---|---|---|---|---|
| 160 | `GET` | `/api/services` | `requireAuth` | Semua staf aktif | `apiRateLimiter`, `requireAuth` | `serviceStore.initFromApi:259` *(Direct `fetch`)* | `serviceController.getServices` -> `serviceService.getAll/getActive` | **Frontend-used** | `serviceRoutes.ts:16` |
| 161 | `GET` | `/api/services/:id` | `requireAuth` | Semua staf aktif | `apiRateLimiter`, `requireAuth` | — *(Store pakai array lokal)* | `serviceController.getServiceById` -> `serviceService.getById` | **Backend-only** | `serviceRoutes.ts:17` |
| 162 | `PUT` | `/api/services/:id` | `requireAuth` | `administrator, admin` | `apiRateLimiter`, Auth, `requireRoles` | `MasterLayanan.tsx:97` -> `serviceStore.updateService` | `serviceController.updateService` -> `serviceService.update` | **Frontend-used** | `serviceRoutes.ts:20` |
| 163 | `DELETE` | `/api/services/:id` | `requireAuth` | `administrator, admin` | `apiRateLimiter`, Auth, `requireRoles` | `serviceStore.deleteService` *(UI tidak memanggil; 8 kanonik dilindungi)* | `serviceController.deleteService` -> `serviceService.delete` | **Store-only (UI Unused)** | `serviceRoutes.ts:27` |

---

## 18. Order Corrections (`server/src/routes/orderCorrectionRoutes.ts` — 3 Endpoints)

| # | Method | Path | Auth | Role / Permission | Middleware | Pemanggil Frontend & Layer | Controller -> Service | Status | Bukti |
|---:|---|---|---|---|---|---|---|---|---|
| 164 | `GET` | `/api/order-corrections` | `requireAuth` | Semua staf aktif *(tanpa `requireRoles`/`requirePermission`)* | `apiRateLimiter`, `requireAuth` | — | `orderCorrectionController.listOrderCorrections` -> `dbOrderCorrectionRepo` | **Backend-only** | `orderCorrectionRoutes.ts:16` |
| 165 | `GET` | `/api/order-corrections/:id` | `requireAuth` | Semua staf aktif | `apiRateLimiter`, `requireAuth` | — | `orderCorrectionController.getOrderCorrectionById` -> `dbOrderCorrectionRepo` | **Backend-only** | `orderCorrectionRoutes.ts:17` |
| 166 | `POST` | `/api/order-corrections/:id/review` | `requireAuth` | `administrator, admin` *(tanpa `requirePermission`)* | `apiRateLimiter`, Auth, `requireRoles` | — | `orderCorrectionController.reviewOrderCorrection` -> `orderCorrectionService` | **Backend-only** | `orderCorrectionRoutes.ts:18` |

---

## 19. Public API (`/api/v1/public/*` — 17 Kanonik + 17 Alias)

Seluruh *endpoint* di bawah menggunakan `apiRateLimiter` + `publicGeneralRateLimiter` (300 req / 15 mnt / IP) di tingkat *router*, tidak memiliki pemanggil di SPA Admin internal `src/`, dan dipublikasikan ganda pada *mount alias* `/api/public/*`.

| # | Method | Path (`/api/v1/public/...`) | Auth | Limiter Khusus / Middleware Tambahan | Controller (`publicController.ts`) | Status | Bukti |
|---:|---|---|---|---|---|---|---|
| 167 | `GET` | `/api/v1/public/services` | Tidak | — | `getPublicServices` *(SQLite via repo)* | **Public** | `publicRoutes.ts:68` |
| 168 | `GET` | `/api/v1/public/samsat` | Tidak | — | `getPublicSamsatOffices` | **Public** | `publicRoutes.ts:69` |
| 169 | `GET` | `/api/v1/public/wilayah` | Tidak | — | `getPublicWilayah` | **Public** | `publicRoutes.ts:70` |
| 170 | `GET` | `/api/v1/public/payment-methods` | Tidak | — | `getPublicPaymentMethods` | **Public** | `publicRoutes.ts:71` |
| 171 | `GET` | `/api/v1/public/pricing` | Tidak | — | `getPublicPricingEstimate` | **Public** | `publicRoutes.ts:72` |
| 172 | `POST` | `/api/v1/public/orders` | Opsional (`customer` JWT) | `publicOrderRateLimiter` (30/15m), `upload.array("files", 12)` | `createPublicOrder` | **Public** | `publicRoutes.ts:77` |
| 173 | `GET` | `/api/v1/public/orders/tracking` | Tidak | `publicTrackingRateLimiter` (60/1m) | `trackOrderByNopol` | **Public** | `publicRoutes.ts:87` |
| 174 | `GET` | `/api/v1/public/orders/:orderNo/tracking` | Tidak | `publicTrackingRateLimiter` (60/1m) | `getPublicOrderDetailTracking` | **Public** | `publicRoutes.ts:88` |
| 175 | `POST` | `/api/v1/public/auth/login` | Tidak | `loginRateLimiter` (10/1m) | `loginPublicCustomer` | **Public** | `publicRoutes.ts:93` |
| 176 | `POST` | `/api/v1/public/auth/register` | Tidak | `loginRateLimiter` (10/1m) | `registerPublicCustomer` | **Public** | `publicRoutes.ts:94` |
| 177 | `GET` | `/api/v1/public/customer/me` | `extractCustomerAuth` | — | `getPublicCustomerMe` | **Public** | `publicRoutes.ts:95` |
| 178 | `PUT` | `/api/v1/public/customer/me` | `extractCustomerAuth` | — | `updatePublicCustomerMe` | **Public** | `publicRoutes.ts:96` |
| 179 | `PUT` | `/api/v1/public/customer/password` | `extractCustomerAuth` | — | `changePublicCustomerPassword` | **Public** | `publicRoutes.ts:97` |
| 180 | `GET` | `/api/v1/public/customer/orders` | `extractCustomerAuth` | — | `getPublicCustomerOrders` | **Public** | `publicRoutes.ts:98` |
| 181 | `GET` | `/api/v1/public/customer/vehicles` | `extractCustomerAuth` | — | `getPublicCustomerVehicles` | **Public** | `publicRoutes.ts:99` |
| 182 | `POST` | `/api/v1/public/customer/vehicles` | `extractCustomerAuth` | — | `upsertPublicCustomerVehicle` | **Public** | `publicRoutes.ts:100` |
| 183 | `DELETE` | `/api/v1/public/customer/vehicles/:vehicleId` | `extractCustomerAuth` | — | `deletePublicCustomerVehicle` | **Public** | `publicRoutes.ts:101` |

---

## 20. Daftar *Alias Mounts* (`app.ts:152,166` — +22 Endpoints Terpasang)

Selain ke-183 *endpoint* kanonik di atas (termasuk 9 *path/method alias* internal di `orderRoutes`, `financeRoutes`, dan `pricingRoutes`), `server/src/app.ts` memasang dua *router* ke dua prefiks sekaligus:

1. **Alias `/api/audit/*` (`app.ts:152` -> `auditRouter`, +5 routes):**
   - `GET /api/audit` *(alias `GET /api/audit-logs`)*
   - `POST /api/audit` *(alias `POST /api/audit-logs`)*
   - `DELETE /api/audit` *(Immutable `405`)*
   - `POST /api/audit/clear` *(Immutable `405`)*
   - `DELETE /api/audit/clear` *(Immutable `405`)*
2. **Alias `/api/public/*` (`app.ts:166` -> `publicRouter`, +17 routes):**
   - Seluruh ke-17 *endpoint* `/api/v1/public/*` (nomor `#167` s.d. `#183`) dapat dipanggil melalui prefiks `/api/public/*` tanpa perubahan perilaku maupun *rate limiter*.

# Chapter 33: Auth, Users, Employees, Permissions, Audit & Health API {#ch-33}

<div class="source-trace">Primary Source: docs/technical-documentation/33-AUTH-AUTHORIZATION-MIDDLEWARE-API.md</div>


## 1. Middleware Lintas API (*Cross-Cutting Middleware*)

### 1.1 *Security Headers*, CORS, & *Rate Limiting*
| Komponen | Sumber Kode | Parameter / Aturan Aktual |
|---|---|---|
| **Security Headers** | `server/src/middleware/securityHeaders.ts#L9-L35` | Mengatur `X-Content-Type-Options: nosniff`, `X-Frame-Options: SAMEORIGIN`, `X-XSS-Protection: 0`, `Referrer-Policy: strict-origin-when-cross-origin`, `Permissions-Policy: camera=(), microphone=(), geolocation=()`, `Strict-Transport-Security` (jika `NODE_ENV === "production"` & HTTPS), serta menghapus `X-Powered-By`. |
| **CORS** | `server/src/app.ts#L62-L77` | `credentials: true`; `methods`: `GET, POST, PUT, PATCH, DELETE, OPTIONS`; `allowedHeaders`: `["Content-Type", "Authorization", "X-Requested-With", "X-Idempotency-Key", "x-idempotency-key", "Accept", "Cache-Control", "cache-control"]`. Permintaan tanpa `Origin` diizinkan; *origin* lain diperiksa terhadap `CONFIG.getAllowedOrigins()`. |
| **`apiRateLimiter`** | `server/src/middleware/rateLimiter.ts#L127-L132` | Dipasang pada `/api` (`app.ts:142`, **sesudah** `/api/health*`). *Sliding window* 15 menit; maks. `CONFIG.RATE_LIMIT_API_MAX` (**3000** prod / **5000** dev); `skipInTests: true`. |
| **`loginRateLimiter`** | `server/src/middleware/rateLimiter.ts#L116-L120` | Window 1 menit (`60s`); maks. `CONFIG.RATE_LIMIT_LOGIN_MAX` (**10** / IP); `skipInTests: false`. Dipakai pada `POST /api/auth/login`, `POST /api/v1/public/auth/login`, & `/register`. Di-*reset* saat login internal sukses (`authController.ts:17`). |
| **`uploadRateLimiter`** | `server/src/middleware/rateLimiter.ts#L139-L143` | Window 1 menit (`60s`); maks. `CONFIG.RATE_LIMIT_UPLOAD_MAX` (**30** / IP). Dipakai pada `POST /api/documents/upload`. |
| **`public*RateLimiter`** | `server/src/middleware/rateLimiter.ts#L150-L179` | `publicGeneralRateLimiter` (**300** / 15m); `publicOrderRateLimiter` (**30** / 15m); `publicTrackingRateLimiter` (**60** / 1m). |
| **Header & Respons Limit** | `server/src/middleware/rateLimiter.ts#L74-L94` | Menulis `X-RateLimit-Limit`, `X-RateLimit-Remaining`, `X-RateLimit-Reset`. Bila melewati batas: header `Retry-After` + status `429` dengan kode `TOO_MANY_REQUESTS`. |

### 1.2 Middleware Autentikasi & Otorisasi (`server/src/middleware/auth.ts`)
- **`requireAuth` (`L129–147`):** Ekstraksi `Authorization: Bearer <token>` (atau nilai mentah `L105–108`), verifikasi HS256 JWT, dan *lookup* langsung ke tabel SQLite `users`: menolak token tak valid (`401 UNAUTHENTICATED`), user terhapus (`401 REVOKED_IDENTITY`), user nonaktif (`401 ACCOUNT_INACTIVE`), serta menyinkronkan `role` kanonik (`administrator`, `admin`, `finance`, `messenger`) dan `employeeId`.
- **`authenticateToken` (`L490–500`):** Versi opsional (untuk `/api/estimation/templates*`); jika token tidak ada/tidak valid, mengisi `req.user = null` dan meneruskan *request*.
- **`requireRoles(...allowedRoles)` (`L153–189`):** `administrator` (SVP) **selalu lolos bypass**; peran lain wajib cocok dengan `allowedRoles` (`403 FORBIDDEN`).
- **`requirePermission(target, action)` (`L502–580`):** `administrator` (SVP) **selalu lolos bypass**; peran lain membaca matriks `role_permissions` di SQLite (*fail-closed*, `403 FORBIDDEN`). Mendukung argumen dinamis berbentuk fungsi `(req) => string | string[]` serta *fallback* key lama (`finance-cashback-pending`/`finance-belum-bayar` -> `finance-tagihan`, `finance-profit-pending` -> `finance-profit`).
- **`requireStageAuthority` (`L290–420`):** Melarang `messenger` & `finance`, mewajibkan izin `order-tracking` / `order-menu` (`manage`), mengunci **Stage 6 (`Supervisi`)** dan *rollback* melintasi Stage 6 khusus untuk `administrator`, serta memeriksa izin `stages[stageKey]`.
- **`requireUserSelfOrAdmin` (`L430–488`):** Khusus `GET /api/users/:id` — mengizinkan pemilik sendiri (`parsePositiveDbUserId`), `administrator`, atau `admin` dengan izin modul `manajemen-pengguna`.

### 1.3 Ringkasan Validator Payload (`server/src/middleware/validation.ts`)
| Fungsi Validator | Route Pengguna | Validasi Utama & Kode Error |
|---|---|---|
| `validateLoginPayload` (`L20–42`) | `POST /api/auth/login` | `email` & `password` wajib non-empty string -> `400 VALIDATION_ERROR`. |
| `validateOrderCreatePayload` (`L47–112`) | `POST /api/orders` | Memanggil `normalizeOrderPayload` (`CONFLICTING_ALIASES`), wajib `customer`, `nomorHP`, `layanan`, `nopol`, serta `validateOrderPricingSanity` (`400 INVALID_PRICING`). |
| `validateOrderUpdatePayload` (`L121–208`) | `PUT /api/orders/:orderNo` | Kecocokan `:orderNo` vs body (`400 CONFLICTING_ALIASES`), `assertNoProtectedFieldViolations` (catatan bebas kurir -> `403 FORBIDDEN`; field terkunci -> `403 PROTECTED_FIELD_VIOLATION`), normalisasi alias. |
| `validateStageTransitionPayload` (`L215–292`) | `POST /api/orders/:orderNo/advance`, `/rollback` | `targetStage` wajib anggota `STAGES`; menolak 43 kunci terlarang di `updates` -> `403 PROTECTED_FIELD_VIOLATION`. |
| `validateOrderCostVerificationPayload` (`L301–424`) | `POST /api/orders/:orderNo/verify-cost` | Menolak properti verifikasi otomatis (`403 FORBIDDEN_PROPERTY`), mengecek angka `>= 0` (`400 INVALID_COST_PAYLOAD`), `finalTotalBiaya >= finalBiayaSamsat` (`INCONSISTENT_COST_PAYLOAD`), `notes <= 1000` (`NOTES_TOO_LONG`). |
| `validateInvoicePaymentPayload` (`L426–464`) | `POST /api/finance/invoices/:id/pay` | `normalizeInvoicePaymentPayload` (`CONFLICTING_ALIASES`), `amount` wajib angka finite `> 0` (`400 VALIDATION_ERROR`). |
| `validateKasKantorPayload` (`L469–508`) | `POST /api/finance/kas-kantor` | `keterangan` wajib string, `status` di `["Pemasukan", "Pengeluaran", "Debit", "Kredit"]`, `debit/kredit >= 0`. |
| `validatePengeluaranPayload` (`L513–541`) | `POST /api/finance/pengeluaran` | `keterangan` wajib string, `nominal > 0`. |
| `validatePricingUpdatePayload` (`L546–591`) | `PUT /api/pricing/samsat/:id` | `normalizeSamsatPricingPayload`, `basePrice` & `basePriceR2` angka `>= 0`. |
| `validatePricingCreatePayload` (`L596–661`) | `POST /api/pricing/samsat` | `namaItem` (`>= 2` char), `kategori` (`"Mutasi Keluar" | "Mutasi Masuk"`), `basePrice`/`basePriceR2` integer `>= 0`. |
| `validateUserMutationPayload` (`L666–714`) | `POST /api/users`, `PUT /api/users/:id` | Regex `email`, `nama` non-empty, `jabatan` dalam `["ADMIN", "FINANCE", "SVP", "MESSENGER", "CLILEN"]`, `status` dalam `["Aktif", "Nonaktif"]`. |
| `validateServicePricingPayload` (`L719–781`) | `POST /api/pricing/services`, `PUT /:id` | `normalizeServicePricingPayload` (`isSensitive: true` -> `CONFLICTING_ALIASES`), `POST` mewajibkan `serviceName` & `wilayah`, `biayaJasa` & `biayaAntarJemput >= 0`. |

---

## 2. Health Probes (`/api/health*` — 3 Endpoints)

| Endpoint | Respons `200` (atau `503`) | Pemanggil & Catatan |
|---|---|---|
| `GET /api/health` & `GET /api/health/live` | `200`: `{ status: "ok", uptime: number, timestamp: string, service: "admin-sun89-api", database: "sqlite-connected" }` | Bebas `apiRateLimiter`. `/api/health/live` dipanggil `useLiveSync.tsx:204` dengan fallback `${resolveApiBaseUrl()}/health/live`. |
| `GET /api/health/ready` | `200` (`ready`) / `503` (`not_ready`): `{ status, uptime, timestamp, checks: { database: "healthy"\|"degraded"\|"unhealthy", storage: "healthy"\|"unhealthy", config: "healthy" } }` | Menguji `SELECT 1 AS alive` dan izin tulis `CONFIG.UPLOAD_DIR` (otomatis membuat direktori jika belum ada). |

---

## 3. Kontrak API Authentication (`/api/auth/*` — 3 Endpoints)

### 3.1 `POST /api/auth/login`
- **Request Header:** `Content-Type: application/json`
- **Request Body:** `{ "email": "string (wajib)", "password": "string (wajib)" }` *(Catatan: `email` di-trim & lowercase; `username` / `identifier` tidak diterima.)*
- **Respons:**
  - `200`: `{ success: true, message: "Login berhasil.", data: { token: "<JWT HS256 24h>", user: { id, userId: "usr-<id>", email, nama, jabatan, role, employeeId?, status } }, timestamp }`
  - `400 VALIDATION_ERROR`: `email` atau `password` kosong.
  - `401 INVALID_CREDENTIALS`: Email tidak ditemukan atau PBKDF2-SHA512 tidak cocok.
  - `403`: `ACCOUNT_INACTIVE`, `UNASSIGNED_ROLE`, `MESSENGER_NO_EMPLOYEE_ID`, `EMPLOYEE_INACTIVE`, `EMPLOYEE_NOT_FOUND`.
  - `429 TOO_MANY_REQUESTS`: Melebihi `loginRateLimiter` (10/mnt) atau `apiRateLimiter`.
- **Pemanggil:** `Auth.tsx` -> `userRepository` -> `ApiUserProvider.authenticateDetailed()`.

### 3.2 `GET /api/auth/me`
- **Request Header:** `Authorization: Bearer <token>`
- **Respons:** `200`: `{ success: true, message: "Sesi valid.", data: { ...SystemUser?, userId, email, nama, jabatan, role, employeeId?, iat?, exp }, timestamp }`; `401` (`UNAUTHENTICATED`, `REVOKED_IDENTITY`, `ACCOUNT_INACTIVE`).
- **Pemanggil:** `App.tsx:325` saat mount aplikasi.

### 3.3 `POST /api/auth/change-password`
- **Request Header:** `Authorization: Bearer <token>`, `Content-Type: application/json`
- **Request Body:** `{ "oldPassword": "string", "newPassword": "string (>=8 char, != oldPassword)", "confirmPassword": "string (=== newPassword)" }`
- **Respons:**
  - `200`: `{ success: true, message: "Kata sandi berhasil diperbarui. Perubahan berlaku pada sesi berikutnya.", data: { token: "<JWT baru>" }, timestamp }`
  - `400 VALIDATION_ERROR` | `INVALID_CURRENT_PASSWORD`; `401`; `403` (`ACCOUNT_INACTIVE` / `UNASSIGNED_ROLE` / `EMPLOYEE_*`); `404 USER_NOT_FOUND`; `500 DATABASE_ERROR`.
  - **Catatan Keamanan:** Server **tidak** memiliki kolom `token_version`; JWT lama tetap berlaku hingga `exp` (24 jam).
- **Pemanggil:** `Settings.tsx:78` (memperbarui `localStorage.auth_token` dengan `data.token` baru).

---

## 4. Kontrak API Users & Customer Accounts (`/api/users/*` — 11 Endpoints)

| Endpoint | Request (Params / Query / Body) | Respons Sukses & Status Error | Pemanggil |
|---|---|---|---|
| `GET /api/users` | — | `200`: `{ success: true, message: "OK", data: SystemUser[], timestamp }`; `401`, `403`. | `ApiUserProvider.initFromApi` (`App.tsx`, `ManajemenPengguna`) |
| `GET /api/users/customers` | — | `200`: `data: Array<{ id, accountId, customerType, fullName, phone, email, provinsi, kotaKabupaten, kecamatan, desaKelurahan, rtRw, noRumah, patokan, detailAlamat, linkGoogleMaps, statusAkun, lastLoginAt, createdAt, orderCount, vehicleCount }>`. | `ManajemenPengguna.tsx:64` *(Direct `fetch`)* |
| `PATCH /api/users/customers/:customerId/status` | Path: `customerId`; Body: `{ statusAkun: "AKTIF" \| "NONAKTIF" }` | `200`: `data: { customerId, accountId, statusAkun }`; `400 VALIDATION_ERROR`, `404 CUSTOMER_ACCOUNT_NOT_FOUND`. | `ManajemenPengguna.tsx:91` *(Direct `fetch`)* |
| `GET /api/users/:id` | Path: `id` (angka atau `"usr-<id>"`) | `200`: `data: SystemUser`; `401`, `403 FORBIDDEN`, `404 USER_NOT_FOUND`. | **Backend-only** |
| `POST /api/users` | Body: `{ nama, email, jabatan ("ADMIN"\|"FINANCE"\|"SVP"\|"MESSENGER"\|"CLILEN"), password? ("admin123"), status?, role?, employee_id?, phone?, wilayah?, alamat?, tanggal_lahir?, gaji_pokok?, tanggal_bergabung?, jenis_kelamin? }` | `201`: `data: SystemUser`; `400 VALIDATION_ERROR`, `403 FORBIDDEN` (non-SVP membuat SVP), `409 EMAIL_EXISTS`. | `ApiUserProvider.createUser` *(UI tidak memakai)* |
| `PUT /api/users/:id` | Path: `id`; Body: field opsional `SystemUser` (`email`, `nama`, `jabatan`, `status`, `role`, `employeeId`, `avatar_url`/`avatarUrl`, `phone`/`noHp`/`telepon`, dll.) | `200`: `data: SystemUser`; `400 VALIDATION_ERROR`, `403 FORBIDDEN` (proteksi SVP), `404 USER_NOT_FOUND`, `500 UPDATE_FAILED`. | `Profile.tsx`, `karyawanPenggunaAdapter` -> `ApiUserProvider` |
| `DELETE /api/users/:id` | Path: `id` | `200`: `{ success, message: "User berhasil dihapus.", timestamp }` (*soft-deactivate* ke `"Nonaktif"` bila `hasUserHistory` true, selain itu *hard-delete*); `400 FORBIDDEN` (hapus akun sendiri pakai HTTP 400!), `403 FORBIDDEN` (SVP), `404 USER_NOT_FOUND`. | `ApiUserProvider.deleteUser` *(UI pakai Erasure)* |
| `POST /api/users/:id/reset-password` | Path: `id` | `200`: `data: { userId, nama, email }` (reset ke DOB karyawan `DDMMYYYY` atau `"01011990"`); `400 INVALID_USER_ID`, `403 FORBIDDEN`, `404 USER_NOT_FOUND`, `500 DATABASE_ERROR`. | `ManajemenPengguna.tsx:239` |
| `GET /api/users/:id/permanent-erasure-preflight` | Path: `id` (`userId` / `"usr-<id>"` / `"EMP-..."`) | `200`: `data: { allowed, target, blockers: Array<{ code, message, details? }>, summary: { personalFilesCount, financialTransactionsPreserved, auditLogsToPurge, auditLogsToAnonymize } }`; `403 FORBIDDEN`, `404 TARGET_NOT_FOUND`. | `PermanentErasureDialog.tsx:82` *(Direct `fetch`)* |
| `POST /api/users/:id/permanent-erasure` | Path: `id`; Body: `{ confirmationText: "HAPUS PERMANEN", reason? }` | `200`: `data: { success, status: "COMPLETED" \| "DATABASE_COMPLETED", fileCleanupPending, targetId, neutralizedSummary }`; `400 INVALID_CONFIRMATION_TEXT`, `404 TARGET_NOT_FOUND`, `422 ERASURE_BLOCKED` \| `ERASURE_BLOCKED_CONCURRENT`. | `PermanentErasureDialog.tsx:104` *(Direct `fetch`)* |
| `POST /api/users/file-deletion-jobs/:jobId/retry` | Path: `jobId` | `200`: `{ success: true, message, data: FileDeletionJobRecord, timestamp }`; `403 FORBIDDEN`, `404 JOB_NOT_FOUND`. | **Backend-only** |

---

## 5. Kontrak API Employees (`/api/employees/*` — 7 Endpoints)

| Endpoint | Request | Respons Sukses & Status Error | Pemanggil |
|---|---|---|---|
| `GET /api/employees/operational-lookup` | — | `200`: `data: Array<{ id, nama_lengkap, jabatan, wilayah, status_karyawan }>`; `401`, `403 FORBIDDEN`. | `ApiEmployeeProvider.initFromApi:73` *(role Finance)* |
| `GET /api/employees` | — | `200`: `data: EmployeeEntity[]` (termasuk join `user_id`, `user_email`, `user_role`, `account_status`, `last_login_at`). | `ApiEmployeeProvider.initFromApi:73` |
| `GET /api/employees/next-id` | — | `200`: `data: { nextId: "EMP-XXXX" }`. | `ApiEmployeeProvider.getNextId` *(UI Unused)* |
| `GET /api/employees/:id` | Path: `id` | `200`: `data: EmployeeEntity`; `404 EMPLOYEE_NOT_FOUND`. | **Backend-only** |
| `POST /api/employees` | Body: `{ nik_ktp (16 digit wajib), nama_lengkap (wajib), id?, no_hp?, tgl_lahir?, wilayah?, alamat_domisili?, jabatan?, avatar_url?, gaji_pokok?, status_karyawan?, tanggal_bergabung?, jenis_kelamin?, createAccount?, email?, role? }` | `201`: `data: EmployeeEntity`; `400` (`VALIDATION_ERROR`, `INVALID_NIK`, `INVALID_SALARY`, `INVALID_ROLE`), `403 FORBIDDEN`, `409` (`NIK_ALREADY_EXISTS`, `EMAIL_EXISTS`). | `karyawanPenggunaAdapter.addKaryawan` -> `ApiEmployeeProvider` |
| `PUT /api/employees/:id` | Path: `id`; Body: field parsial (`nik_ktp`, `nama_lengkap`/`nama`, `no_hp`/`noHp`, `tgl_lahir`/`tanggalLahir`, `gaji_pokok`/`gajiPokok`, `status_karyawan`/`status`, `role`, dll.) | `200`: `data: EmployeeEntity`; `400` (`INVALID_NIK`, `INVALID_SALARY`), `403 FORBIDDEN` (proteksi SVP), `404 EMPLOYEE_NOT_FOUND`, `409 NIK_ALREADY_EXISTS`. | `karyawanPenggunaAdapter.updateKaryawan` -> `ApiEmployeeProvider` |
| `DELETE /api/employees/:id` | Path: `id` | `200`: `{ success, message: "Karyawan berhasil dihapus.", timestamp }`; `400 ACTIVE_OPERATIONAL_BLOCKER` (terikat reimbursement/payroll/messenger), `403 FORBIDDEN` (SVP), `404 EMPLOYEE_NOT_FOUND`. | `karyawanPenggunaAdapter.deleteKaryawan` -> `ApiEmployeeProvider` |

---

## 6. Kontrak API Permissions, Audit Logs, & Notifications

### 6.1 Permissions (`/api/permissions/*` — 3 Endpoints)
| Endpoint | Request | Respons Sukses & Error |
|---|---|---|
| `GET /api/permissions` | Header JWT | `200`: `{ success: true, data: Record<Role, { modules, stages }>, metadata: Record<Role, { version, updatedAt, updatedBy }>, timestamp }`. |
| `PUT /api/permissions/:role` | Path: `role` (`"admin"` \| `"finance"`); Body allowlist: `{ modules?, stages?, expectedVersion?, lastUpdatedAt? }` | `200`: `{ success: true, message, data: RolePermissions, version, updatedAt, timestamp }`.<br>`400 VALIDATION_ERROR` (role `"messenger"`/lainnya, unknown keys, `access-management.manage === true`, atau `stage6_supervisi === true` — menyertakan `error.details[]`); `403 FORBIDDEN` (target SVP/non-SVP); `409 CONCURRENCY_CONFLICT` (`{ success: false, error: { code, message, currentVersion, expectedVersion } }`). |
| `POST /api/permissions/reset` | Body kosong | `200`: `{ success: true, message, data, metadata, timestamp }`; `403 FORBIDDEN`. |

### 6.2 Audit Logs (`/api/audit-logs*` & alias `/api/audit*` — 5 Kanonik)
- `GET /api/audit-logs`: Query opsional `userId`, `module`, `action`, `limit` (`parseInt`). Respons `200`: `data: AuditLogRecord[]`. Dipanggil `auditLog.initFromApi()` dengan `?limit=200`.
- `POST /api/audit-logs`: Body `{ action, module, details, metadata? }` (`userId`, `userName`, `userRole` ditimpa server dari `req.user`). Respons `201`: `data: AuditLogRecord`.
- `DELETE /api/audit-logs`, `POST /api/audit-logs/clear`, `DELETE /api/audit-logs/clear`: Seluruhnya mengembalikan **`405 AUDIT_LOG_IMMUTABLE`** untuk setiap peran termasuk `administrator`.

### 6.3 Notifications (`/api/notifications/*` — 4 Endpoints)
- `GET /api/notifications/settings`: `200`: `data: { settings: { id: "global", recipientEmails, notifyTagihanReminder, notifyTagihanPerubahan, notifyOrderUpdate, notifyProsesGagal, updatedAt, updatedBy }, smtpStatus: { isConfigured, status: "ONLINE"\|"OFFLINE", statusText, host, port, senderEmail, hasCredentials, lastChecked } }`.
- `PUT /api/notifications/settings`: Body `{ recipientEmails?: string[], notifyTagihanReminder?, notifyTagihanPerubahan?, notifyOrderUpdate?, notifyProsesGagal? }`. Respons `200` atau `400 VALIDATION_ERROR`.
- `POST /api/notifications/test-email`: Body `{ email? }`. Respons `200` (`data: { log, smtpStatus }` — **catatan:** bila SMTP belum terkonfigurasi tetap mengembalikan HTTP `200` dengan `success: false`!). Error `400` mengembalikan `{ success: false, message, timestamp }` **tanpa** objek `error`.
- `GET /api/notifications/logs`: Query `limit?` (default `50`). Respons `200`: `data: NotificationLogRecord[]`.

---

## 7. *Trace Table*: Alur Login & Eksekusi Permintaan Terotorisasi (`requireAuth` + `requirePermission`)

| Langkah | Komponen / File | Aksi & Transformasi Data | Output / Status |
|---:|---|---|---|
| 1 | `Auth.tsx` -> `ApiUserProvider.authenticateDetailed` | Kirim `POST /api/auth/login` dengan `{ email, password }`. | HTTP Request + JSON |
| 2 | `rateLimiter.ts:loginRateLimiter` -> `validation.ts:validateLoginPayload` | Cek kuota 10 req/menit/IP; validasi `email` & `password` non-kosong. | `429` / `400` atau lolos |
| 3 | `authController.login` -> `authService.login` | Verifikasi PBKDF2-SHA512 di SQLite `users`, cek status `"Aktif"`, status karyawan (`employees`), terbitkan JWT HS256 (24 jam), reset `loginRateLimiter`. | `200` `{ token, user }` |
| 4 | Frontend Store / Component berikutnya | Simpan `auth_token` ke `localStorage`; kirim `Authorization: Bearer <token>` ke *endpoint* internal. | HTTP Request terautentikasi |
| 5 | `auth.ts:requireAuth` -> `validateTokenAndUser` | Verifikasi signature JWT & `exp`, lalu `SELECT` tabel `users` untuk memastikan akun masih ada & `"Aktif"`. | `401` (`UNAUTHENTICATED` / `REVOKED_IDENTITY` / `ACCOUNT_INACTIVE`) atau isi `req.user` |
| 6 | `auth.ts:requireRoles` -> `requirePermission` | Jika `req.user.role === "administrator"`, *bypass* langsung. Selain itu cocokkan `allowedRoles` dan muat `role_permissions` SQLite. | `403 FORBIDDEN` atau lanjut ke *Controller* |

# Chapter 34: Order, Order Corrections & Messenger API {#ch-34}

<div class="source-trace">Primary Source: docs/technical-documentation/34-ORDER-MESSENGER-API.md</div>


## 1. Gambaran Umum & Aturan Lintas Endpoint Order / Messenger

1. **Idempotency Pembuatan Order (`POST /api/orders`):** Membaca `X-Idempotency-Key` atau `body.clientRequestId` / `body.idempotencyKey`.
2. **Idempotency Verifikasi Pembayaran (`POST /api/orders/:orderNo/verify-payment`):** `orderController.ts:304` **hanya** membaca header `Idempotency-Key` (bukan `X-Idempotency-Key`) dan `body.idempotencyKey`. Padahal CORS `allowedHeaders` (`app.ts:75`) tidak mencantumkan `Idempotency-Key`.
3. **Proteksi Mutasi Bidang Terlarang (`PUT /api/orders/:orderNo`, `POST /advance`, `POST /rollback`):**
   - `assertNoProtectedFieldViolations` (`aliasNormalizer.ts:468–651`) menolak mutasi langsung *field* *workflow*, verifikasi, *approval*, identitas, biaya/refund, atau penulisan catatan bebas oleh kurir (`messenger`).
   - `validateStageTransitionPayload` menolak 43 *forbidden lifecycle/snapshot keys* di dalam `updates` dengan **`403 PROTECTED_FIELD_VIOLATION`**.
4. **Kebijakan Zero Free-Text Notes untuk `messenger` (`BD-MSG` / `validation`):** Pada *route* `PUT /api/orders/:orderNo` serta seluruh aksi `decline`, `tasks/:taskType/status`, `samsat/subprogress`, `samsat/complete`, `samsat/release`, `pickup/complete`, `pickup/release`, `delivery/complete`, `delivery/release`, `samsat-pickup/kendala`, dan `samsat-pickup/complete`, jika `req.user.role === "messenger"` mengirim catatan teks tidak kosong (`note`/`notes`/`reason`/`catatanKendala`/`keterangan`), *backend* menolak dengan **`400 MESSENGER_NOTES_NOT_ALLOWED`** (kecuali `PUT` yang mengembalikan **`403 FORBIDDEN`**).
5. **Kunci Stage 6 (`Supervisi`):** `requireStageAuthority` (`auth.ts:325–338`) mewajibkan peran `administrator` (SVP) untuk *advance/approve/rollback* Stage 6.

---

## 2. Kontrak API Orders (`/api/orders/*` — 39 Endpoints)

### 2.1 Query & Pembacaan Order (6 Endpoints)
| Endpoint | Query / Path | Respons `200` & Error | Pemanggil & Catatan |
|---|---|---|---|
| `GET /api/orders` | Query mode paginasi (jika ada `page`, `pageSize`, atau `limit`): `page` (def `1`), `pageSize`/`limit` (`1..100`, def `20`), `stage?`, `search?` (`order_no`, `customer`, `nopol`).<br>Mode flat: `flat=true`. | Paginasi: `{ success: true, message: "OK", data: OperationalOrder[], pagination: { page, pageSize, total, totalPages }, timestamp }`<br>Flat: `{ data: OperationalOrder[] }`<br>Default: `{ data: Record<StageName, OperationalOrder[]> }` (8 kunci Stage). | **Frontend-used:** `ApiOrderProvider.initFromApi` & `refresh` *(selalu mode default tanpa paginasi)*. Paginasi & `flat` bersifat *Backend-only*. |
| `GET /api/orders/archived` & alias `GET /api/orders/archive` | Query paginasi sama seperti `/api/orders` (`page`, `pageSize`, `limit`, `search`). | Paginasi: `{ data: OperationalOrder[], pagination }`; Tanpa paginasi: `{ data: OperationalOrder[] }`. | `ApiOrderProvider` memakai `/orders/archived`; `/orders/archive` tidak dipanggil UI. |
| `GET /api/orders/:orderNo` | Path: `orderNo` | `200`: `{ data: OperationalOrder }`; `404 ORDER_NOT_FOUND`. | **Backend-only** *(Frontend mencari di array cache)*. |
| `GET /api/orders/:orderNo/status-history` | Path: `orderNo` | `200`: `{ success: true, message, data: Array<{ id, order_no, step_sebelumnya, step_baru, stage_name, catatan, diubah_oleh_employee_id, waktu_transisi, actor_nama, actor_jabatan }>, timestamp }`. | **Backend-only** |
| `GET /api/orders/:orderNo/cost-revisions` | Path: `orderNo` | `200`: `{ data: OrderCostRevisionRecord[] }`; `404 ORDER_NOT_FOUND`. | **Backend-only** *(sudah tertanam di `OperationalOrder.costChangeRevisions`)*. |

### 2.2 Pembuatan & Pembaruan Order (2 Endpoints)
1. **`POST /api/orders`** (`orderRoutes.ts:105`)
   - **Headers:** `Authorization: Bearer <token>`, `Content-Type: application/json`, `X-Idempotency-Key?` (fallback `body.clientRequestId` / `body.idempotencyKey`).
   - **Body Wajib:** `customer` (`customerName`), `nomorHP` (`nomorHp`/`phone`/`noHp`), `layanan` (`serviceType`), `nopol` (`platNomor`), plus nominal positif (`payment.totalBiaya`/`totalBiaya`/`totalEstimasi`/`biayaJasa`).
   - **Body Opsional Utama:** `serviceId`, `samsatAsalId`, `samsatTujuanId`, `wilayahSamsatAsal`, `wilayahSamsatTujuan`, `metodeLayanan`, `tanggalMasukBerkas`, `namaPemilik`, `jenisKendaraan`, `tahunKendaraan`, `kepemilikanKendaraan`, `pkbBerlakuSd`, `nominalPkbTerakhir`, `nominalSwdkllj`, `kodePromo`, `biayaJasa`, `biayaAntarJemput`, `biayaLainnya`, `biayaSamsat`, `alamatPenjemputan`, `alamatPengantaran`, `clientDocuments`, `samsatProcesses`, `costSnapshot`, `costBreakdown`, `estimationResult`, `payment`, `rejectDuplicateOrder`. *(Catatan: `serviceRequirementsSnapshot` dan `noInvoice` dari klien dihapus/diabaikan server.)*
   - **Respons:** `201 Created` (atau `200 OK` saat *idempotent replay*) `{ success: true, message, data: OperationalOrder, timestamp }`.
   - **Error Codes:** `400` (`VALIDATION_ERROR`, `CONFLICTING_ALIASES`, `INVALID_PRICING`, `INVALID_SERVICE`, `SERVICE_INACTIVE`, `INVALID_SAMSAT`, `SAMSAT_INACTIVE`, `PAYMENT_METHOD_INACTIVE`, `INVALID_PAYMENT_METHOD`), `403` (`FORBIDDEN`, `IDEMPOTENCY_USER_MISMATCH`, `IDEMPOTENCY_OWNERSHIP_UNVERIFIABLE`), `409 DUPLICATE_RECORD`, **`422 IDEMPOTENCY_CONFLICT`**, `500 MALFORMED_SERVICE_REQUIREMENTS`, `503 SERVICE_UNAVAILABLE`.
   - **Pemanggil:** `BuatOrder.tsx:1327` -> `orderStore.addOrderAsync` -> `ApiOrderProvider.syncOrderToBackend`.

2. **`PUT /api/orders/:orderNo`** (`orderRoutes.ts:114`)
   - **Path Params:** `orderNo` (jika `body.orderNo` dikirim, wajib sama -> `400 CONFLICTING_ALIASES`).
   - **Body:** Field parsial `OperationalOrder`. Untuk `role === "messenger"`, dibatasi ketat hanya `allowedMessengerFields` (`orderService.ts:1376–1401`) dan `mutasiKeluar*`/`mutasiMasuk*` tanpa catatan bebas.
   - **Respons:** `200`: `{ success: true, message: "Order berhasil diperbarui.", data: OperationalOrder, timestamp }`.
   - **Error Codes:** `400` (`VALIDATION_ERROR`, `CONFLICTING_ALIASES`, `ORDER_CANCELLED`, `SAMSAT_NOT_STARTED`, `PICKUP_NOT_STARTED`, `DELIVERY_NOT_STARTED`), `403` (`PROTECTED_FIELD_VIOLATION`, `FORBIDDEN`), `404 ORDER_NOT_FOUND`, `409 DUPLICATE_RECORD`, `500 UPDATE_FAILED`.
   - **Pemanggil:** `OrderTracking.tsx`, `FinanceContent.tsx:657`, `MessengerTask.tsx`, `MessengerSamsatView.tsx`, `messengerTaskAdapter.ts` -> `ApiOrderProvider.updateOrder*`.

### 2.3 Transisi Stage, Verifikasi Biaya, Dokumen, & Pembayaran (8 Endpoints)
| Endpoint | Body & Aturan Utama | Respons `200` & Error | Pemanggil |
|---|---|---|---|
| `POST /api/orders/:orderNo/verify` | `{ notes? }` (hanya valid pada Step 1 `"Verifikasi"`). | `200`: `data: OperationalOrder`. Error: `400` (`ORDER_CANCELLED`, `ORDER_ARCHIVED`, `INVALID_STAGE`), `403 FORBIDDEN`, `404 ORDER_NOT_FOUND`, `409 ALREADY_VERIFIED`, `500 VERIFY_FAILED`. | `OrderTracking.tsx:1076` -> `ApiOrderProvider.verifyOrderAsync` |
| `POST /api/orders/:orderNo/advance` | `{ targetStage: StageName, updates?: Partial<OperationalOrder> }`. | `200`: `data: OperationalOrder`. Error: `400` (`INVALID_STAGE`, `ORDER_CANCELLED`, `ORDER_ARCHIVED`, `INVALID_STAGE_TRANSITION`, `ORDER_NOT_VERIFIED`, `PREREQUISITE_NOT_MET`, `SAMSAT_COMPONENTS_INCOMPLETE`, `DOCUMENTS_NOT_VERIFIED`, `COST_NOT_VERIFIED`, `DOCUMENTS_NOT_APPROVED`), `403` (`FORBIDDEN`, `PROTECTED_FIELD_VIOLATION`), `404 ORDER_NOT_FOUND`, `500 ADVANCE_FAILED`. | `OrderTracking.tsx`, `MessengerTask.tsx` -> `ApiOrderProvider.advanceOrderAsync` |
| `POST /api/orders/:orderNo/rollback` | `{ targetStage: StageName, updates? }`. Stage 6 lintas/dari hanya `administrator`. | `200`: `data: OperationalOrder`. Error: `400` (`INVALID_STAGE`, `ORDER_CANCELLED`, `ORDER_ARCHIVED`, `INVALID_ROLLBACK`), `403` (`FORBIDDEN`, `PROTECTED_FIELD_VIOLATION`), `404 ORDER_NOT_FOUND`, `500 ROLLBACK_FAILED`. | `OrderTracking.tsx:215` *(hanya destructure, UI tdk memanggil)* |
| `POST /api/orders/:orderNo/verify-payment` | Header opsional: `Idempotency-Key`. Body: `{ verifierName?, confirmedAmount?, notes?\|catatan?, buktiPembayaran?\|proofPayload?\|proof?, paymentId?\|payment_id?, idempotencyKey? }`. | `200`: `data: OperationalOrder`. Error: `400` (`ORDER_CANCELLED`, `PAYMENT_VOIDED`, `NO_PENDING_PAYMENT`, `PAYMENT_PROOF_REQUIRED`, `PAYMENT_ALREADY_VERIFIED`), `403` (`FORBIDDEN`, `IDEMPOTENCY_USER_MISMATCH`), `404` (`ORDER_NOT_FOUND`, `PAYMENT_NOT_FOUND`), `409 IDEMPOTENCY_CONFLICT`, **`422 AMBIGUOUS_PAYMENT_TARGET`** *(bila >1 pending tanpa `paymentId`)*. | `OrderTracking.tsx:986` -> `ApiOrderProvider.verifyPaymentAsync` |
| `POST /api/orders/:orderNo/cancel` | `{ reason \| alasan }` (wajib tidak kosong). | `200`: `data: OperationalOrder` *(idempoten bila sudah batal)*. Error: `400 VALIDATION_ERROR`, `403 FORBIDDEN`, `404 ORDER_NOT_FOUND`. | `ApiOrderProvider.cancelOrder` / `financeStore.cancelSalesOrder` *(UI Unused)* |
| `POST /api/orders/:orderNo/request-correction` | `{ category, linkedDuplicateOrderNo?, reason }`. | `201`: `{ success: true, message, data: OrderCorrectionRecord, timestamp }`. Error: `400` (`VALIDATION_ERROR`, `ORDER_ALREADY_CANCELLED`, `DUPLICATE_CORRECTION_REQUEST`), `404 NOT_FOUND`. | **Backend-only** |
| `POST /api/orders/:orderNo/verify-cost` | `{ finalBiayaSamsat (>=0), finalTotalBiaya?, finalBiayaJasa?, finalBiayaAntarJemput?, finalBiayaLainnya?, notes? (<=1000 char), ...detailRincian }`. | `200`: `data: OperationalOrder`. Error: `400` (`INVALID_COST_PAYLOAD`, `INCONSISTENT_COST_PAYLOAD`, `INVALID_NOTES`, `NOTES_TOO_LONG`, `ORDER_CANCELLED`), `403` (`FORBIDDEN`, `FORBIDDEN_PROPERTY`), `404 ORDER_NOT_FOUND`. | `OrderTracking.tsx:2194` -> `orderStore.verifyOrderCostAsync` *(Direct `fetch`)* |
| `POST /api/orders/:orderNo/approve-documents` | `{ stage: 5 \| 6, snapshotDocs?: string[] }`. (`stage: 6` strictly `administrator`/SVP). | `200`: `data: OperationalOrder`. Error: `400` (`VALIDATION_ERROR`, `ORDER_CANCELLED`), `403 FORBIDDEN`, `404 ORDER_NOT_FOUND`. | `OrderTracking.tsx:1813,1880` -> `orderStore.approveDocumentsAsync` *(Direct `fetch`)* |

### 2.4 Pengarsipan & Penghapusan Order (6 Endpoints)
| Endpoint | Respons & Status Error | Pemanggil & Catatan |
|---|---|---|
| `POST /api/orders/:orderNo/archive` | `200`: `{ success: true, message: "Order berhasil diarsipkan.", timestamp }` *(tanpa `data`, idempoten; wajib Stage 8)*. Error: `400` (`ORDER_CANCELLED`, `INVALID_ARCHIVE_STAGE`), `404 ORDER_NOT_FOUND`. | `OrderTracking.tsx:2447` -> `ApiOrderProvider.archiveOrderAsync` |
| `DELETE /api/orders/:orderNo/archive` | `200`: `{ success: true, message: "Rekap order berhasil dihapus", timestamp }` (*set `is_archived = 2`*). `404 NOT_FOUND`. | `OrderHistory.tsx:1001` -> `ApiOrderProvider.deleteArchivedOrder` *(fire-and-forget!)* |
| `DELETE /api/orders/archive/clear-all` & alias `DELETE /api/orders/archived/clear-all` | `200`: `{ success: true, message: "Rekap Order berhasil dibersihkan.", data: { clearedCount }, timestamp }`. | `OrderHistory.tsx:1047` -> `ApiOrderProvider.clearArchivedOrders` *(fire-and-forget!)* |
| `DELETE /api/orders/:orderNo` | `200`: `{ success: true, message: "Data order ... berhasil dihapus permanen", timestamp }`. `404 NOT_FOUND`. | `DataPenjualan.tsx:284` -> `financeStore.deleteContractDataAsync` -> `ApiOrderProvider.deleteOrder` |

### 2.5 Manajemen Tugas Kurir pada Order (17 Endpoints)

#### A. Task Pool & Status Umum (`/api/orders/:orderNo/tasks/:taskType/*` — 5 Routes)
- Nilai `taskType` untuk `accept` / `decline` / `reassign` mendukung kanonik maupun alias (`"Jemput Dokumen"`/`"pickup"`, `"Proses Samsat"`/`"samsat"`, `"Jemput Hasil Samsat"`/`"jemput hasil"`/`"samsat_pickup"`, `"Pengantaran Dokumen"`/`"delivery"`).
- **Pengecualian:** `POST` & `PATCH .../tasks/:taskType/status` **hanya** menerima nama kanonik (`"Jemput Dokumen"`, `"Proses Samsat"`, `"Jemput Hasil Samsat"`, `"Pengantaran Dokumen"`); alias pendek memicu `400 INVALID_TASK_TYPE`.

| Endpoint | Body & Aturan | Error Codes Khusus | Pemanggil |
|---|---|---|---|
| `POST /api/orders/:orderNo/tasks/:taskType/accept` | Kosong. Idempoten jika sudah `ACCEPTED` oleh kurir sama. | `400` (`INVALID_TASK_TYPE`, `ORDER_CANCELLED`, `ORDER_ARCHIVED`, `TASK_ALREADY_COMPLETED`, `INVALID_STAGE`, `SAMSAT_NOT_COMPLETED`, `TASK_SUPERSEDED`), `403 FORBIDDEN`, `404`, **`409 TASK_ALREADY_ACCEPTED`**. | `messengerTaskAdapter.acceptMessengerTaskAction` |
| `POST /api/orders/:orderNo/tasks/:taskType/decline` | `{ reason? }` (kurir dilarang isi -> `400 MESSENGER_NOTES_NOT_ALLOWED`). | `400` (`MESSENGER_NOTES_NOT_ALLOWED`, `INVALID_TASK_TYPE`, `ORDER_CANCELLED`, `ORDER_ARCHIVED`, `TASK_ALREADY_COMPLETED`), `403`, `404`. | `messengerTaskAdapter.declineMessengerTaskAction` |
| `POST /api/orders/:orderNo/tasks/:taskType/reassign` | `{ newCourierId, newCourierName?, reason? }` (khusus `administrator, admin`). | `400` (`INVALID_TASK_TYPE`, `INVALID_COURIER`, `COURIER_REQUIRED`, `ORDER_CANCELLED`, `ORDER_ARCHIVED`, `TASK_ALREADY_COMPLETED`, `TASK_SUPERSEDED`), `403`, `404`. | `MessengerTask.tsx:455` -> `messengerTaskAdapter.reassignMessengerTaskAction` |
| `POST .../tasks/:taskType/status` & `PATCH .../tasks/:taskType/status` | `{ status\|newStatus ("Belum Diambil"\|"Dalam Proses"\|"Pending"\|"WAITING"), waitingReason?\|reason?, note?\|notes?\|keterangan? }`. Menolak status terminal (`SELESAI`, `COMPLETED`, `DIBATALKAN`) -> `400 INVALID_STATUS_TRANSITION`. | `400` (`INVALID_TASK_TYPE`, `VALIDATION_ERROR`, `INVALID_STATUS_TRANSITION`, `MESSENGER_NOTES_NOT_ALLOWED`, `ORDER_CANCELLED`, `ORDER_ARCHIVED`), `403 FORBIDDEN`, `404`. | `MessengerMobileTaskDetail.tsx:254` -> `messengerTaskAdapter` *(only `POST`; `PATCH` unused)* |

#### B. Eksekusi Sub-Siklus Samsat, Pickup, Delivery & Jemput Hasil (12 Routes)
Seluruh *endpoint* di bawah mengembalikan `200`: `{ success: true, message, data: OperationalOrder, timestamp }` dan menolak catatan bebas kurir dengan `400 MESSENGER_NOTES_NOT_ALLOWED`:

| Kelompok & Endpoint | Body & Perilaku | Error Codes | Pemanggil (`messengerTaskAdapter.ts`) |
|---|---|---|---|
| `POST .../samsat/start` | Kosong. Wajib Stage 4. Idempoten. | `400` (`INVALID_STAGE`, `TASK_SUPERSEDED`, `SAMSAT_ALREADY_COMPLETED`), `403`, `404`. | `startSamsatProcessAction` |
| `POST .../samsat/subprogress` | `{ subprogress?, componentId?, componentUpdate?, note?\|notes? }`. Jika `componentUpdate.status === "WAITING"`, `waitingReason` wajib. | `400` (`MESSENGER_NOTES_NOT_ALLOWED`, `INVALID_STAGE`, `TASK_SUPERSEDED`, `SAMSAT_ALREADY_COMPLETED`, `SAMSAT_NOT_STARTED`, `VALIDATION_ERROR`). | `updateSamsatSubprogressAction` |
| `POST .../samsat/complete` | `{ note?, takeover? }` (`takeover: true` hanya `admin/administrator`). Memicu pembuatan tugas `Jemput Hasil Samsat`. | `400` (`MESSENGER_NOTES_NOT_ALLOWED`, `INVALID_STAGE`, `TASK_SUPERSEDED`, `SAMSAT_COMPONENTS_INCOMPLETE`). | `completeSamsatProcess` *(bug baca `errorMsg` tanpa `.message`)* |
| `POST .../samsat/release` | `{ notes? }`. | `400` (`MESSENGER_NOTES_NOT_ALLOWED`, `ORDER_CANCELLED`, `ORDER_ARCHIVED`, `TASK_ALREADY_COMPLETED`). | `releaseSamsatTaskAction` |
| `POST .../pickup/start` | Kosong. Wajib Stage 2. | `400` (`ORDER_CANCELLED`, `INVALID_STAGE`). | `startPickupTaskAction` |
| `POST .../pickup/complete` | `{ checklist?: Record<string, boolean>, photoUrl?, notes?\|note? }`. | `400` (`MESSENGER_NOTES_NOT_ALLOWED`, `ORDER_CANCELLED`, `INVALID_STAGE`). | `completePickupTaskAction` |
| `POST .../pickup/release` | `{ notes? }`. | `400` (`MESSENGER_NOTES_NOT_ALLOWED`, `ORDER_CANCELLED`). | `releasePickupTaskAction` |
| `POST .../delivery/start` | Kosong. Wajib Stage 7. | `400` (`ORDER_CANCELLED`, `INVALID_STAGE`). | `startDeliveryTaskAction` |
| `POST .../delivery/complete` | `{ receiverName?\|recipientName?, relationship?, photoUrl?, notes?\|note? }`. | `400` (`MESSENGER_NOTES_NOT_ALLOWED`, `ORDER_CANCELLED`, `INVALID_STAGE`). | `completeDeliveryTaskAction` & `OrderTracking.tsx:2415` |
| `POST .../delivery/release` | `{ notes? }`. | `400` (`MESSENGER_NOTES_NOT_ALLOWED`, `ORDER_CANCELLED`). | `releaseDeliveryTaskAction` |
| `POST .../samsat-pickup/kendala` | `{ note?\|notes?\|catatanKendala? }`. Wajib Stage 4 + Samsat selesai. | `400` (`MESSENGER_NOTES_NOT_ALLOWED`, `INVALID_STAGE`, `SAMSAT_NOT_COMPLETED`, `TASK_SUPERSEDED`, `INVALID_STATE`). | `reportSamsatPickupKendalaAction` |
| `POST .../samsat-pickup/recover` | Kosong (`administrator, admin` only). Memulihkan status `"Terkendala"`. | `400` (`ORDER_CANCELLED`, `INVALID_STAGE`, `INVALID_STATE`). | `OrderTracking.tsx:2717` -> `recoverSamsatPickupKendalaAction` |
| `POST .../samsat-pickup/complete` | `{ note?\|notes?, photoUrl? }`. Memblokir kurir (`400 TASK_TERKENDALA`) bila berstatus `"Terkendala"`. | `400` (`MESSENGER_NOTES_NOT_ALLOWED`, `INVALID_STAGE`, `SAMSAT_NOT_COMPLETED`, `TASK_SUPERSEDED`, `TASK_TERKENDALA`). | `completeSamsatPickupTaskAction` |

*(Catatan: `Samsat` + `Pickup` + `Delivery` + `Samsat-Pickup` di atas berjumlah `4 + 3 + 3 + 3 = 13` route; ditambah `5` route `tasks/:taskType/*`, total rute manajemen tugas pada `orderRoutes.ts` adalah 18 dari 39 route order.)*

---

## 3. Kontrak API Order Corrections (`/api/order-corrections/*` — 3 Endpoints)

Seluruhnya berstatus **Backend-only** (belum ada UI pemanggil) dan **tidak** memakai `requirePermission`:

| Endpoint | Middleware | Request | Respons & Error |
|---|---|---|---|
| `GET /api/order-corrections` | `requireAuth` *(semua role)* | Query: `status?` (`"Diajukan"\|"Disetujui"\|"Ditolak"`), `orderNo?` | `200`: `data: OrderCorrectionRecord[]` (`{ id, order_no, category, linked_duplicate_order_no, reason, status, requested_by, requested_at, reviewed_by, reviewed_at, review_notes, created_at, updated_at }`). |
| `GET /api/order-corrections/:id` | `requireAuth` | Path: `id` | `200`: `data: OrderCorrectionRecord`; `404 NOT_FOUND`. |
| `POST /api/order-corrections/:id/review` | `requireAuth`, `requireRoles("administrator", "admin")` | Path: `id`; Body: `{ decision: "approve"\|"reject", reviewNotes? }` | `200`: `data: OrderCorrectionRecord` (jika `approve`, membatalkan order transaksi penuh + void seluruh `invoice_payments`). Error: `400` (`VALIDATION_ERROR`, `CORRECTION_ALREADY_REVIEWED`), `403 FORBIDDEN`, `404 NOT_FOUND`. |

---

## 4. Kontrak API Messenger (`/api/messenger/*` — 10 Endpoints)

| Endpoint | Query / Body & Aturan | Respons `200`/`201` & Error Codes | Pemanggil Frontend |
|---|---|---|---|
| `GET /api/messenger/my-tasks` | — | `200`: `{ success: true, message: "OK", data: Record<string, OperationalOrder[]>, timestamp }`. **Catatan:** Menginisialisasi kunci `"Verifikasi Fisik"` dan menghilangkan `Verifikasi Ulang` sebagai kunci default, serta menyembunyikan `biayaJasa=0`/`finalBiayaJasa=0`. | `ApiOrderProvider.initFromApi` & `refresh` *(role `messenger`)* |
| `GET /api/messenger/messengers` | Query: `dateFrom?`, `dateTo?` (`YYYY-MM-DD`). | `200`: `{ success: true, data: MessengerSummaryStats[], total: number, timestamp }` *(tanpa `message`)*. | `ApiMessengerProvider.getMessengers` *(UI Unused)* |
| `GET /api/messenger/history` | Query: `messenger\|messengerName\|messenger_name`, `employeeId\|employee_id`, `taskType?`, `dateFrom?`, `dateTo?`, `search?`. *(Role `messenger` dikunci ke identitas sendiri.)* | `200`: `{ success: true, data: Array<MessengerHistoryItem & { reimbursementSummary }>, total: number, timestamp }`. Error: `403 FORBIDDEN`. | `MessengerHistory.tsx:124` -> `apiMessengerProvider.getMessengerHistory` |
| `GET /api/messenger/tasks/:orderNo` | Path: `orderNo`; Query: `taskType?`. | `200`: `{ success: true, data: { task, timeline, attachments, reimbursements: { summary, items } }, timestamp }`. Error: `403` (`FORBIDDEN`, `FORBIDDEN_TASK_ACCESS`), `404 TASK_NOT_FOUND`. | **Backend-only** |
| `GET /api/messenger/reimbursements` | Query: `employeeId\|employee_id`, `orderNo\|order_no`, `status?`. *(Role `messenger` dikunci ke tugas sendiri.)* | `200`: `{ success: true, data: ReimbursementRequest[], total: number, timestamp }`. | `financeStore.refreshReimbursements` *(Direct `fetch`)* |
| `POST /api/messenger/reimbursements` | Body (`normalizeReimbursementPayload`): wajib `employeeId`, `messengerName`, `category` (kata kunci Samsat/pajak ditolak!), `amount (>0)`, `date`; opsional `orderNo`, `note`, `receiptUrl`, `receiptName`, `items`. *(Identity ditimpa server jika role `messenger`.)* | `201`: `{ success: true, data: ReimbursementRequest, message, timestamp }`. Error: `400` (`CONFLICTING_ALIASES`, `FORBIDDEN_REIMBURSEMENT_CATEGORY`, `VALIDATION_ERROR`), `403` (`EMPLOYEE_INACTIVE`, `FORBIDDEN`), `404` (`ORDER_NOT_FOUND`, `USER_NOT_FOUND`). | `MessengerReimbursementView.tsx:170` -> `financeStore.submitReimbursement` |
| `PATCH /api/messenger/reimbursements/:id/review` | Path: `id`; Body: `{ decision ("Disetujui"\|"Ditolak"\|"Sedang Ditinjau"), reviewNotes?, approvedAmount?, rejectedAmount? }`. | `200`: `{ success: true, data: ReimbursementRequest, message, timestamp }`. Error: `400` (`INVALID_DECISION`, `FORBIDDEN_REIMBURSEMENT_CATEGORY`, `INVALID_STATE`, `ALREADY_REJECTED`, `ALREADY_APPROVED`, `INVALID_REIMBURSEMENT_AMOUNT`, `INVALID_APPROVED_AMOUNT`), `404 NOT_FOUND`. | `FinanceContent.tsx:1877` -> `financeStore.reviewReimbursement` |
| `POST /api/messenger/reimbursements/:id/pay` | Path: `id`; Body: `{ amount?\|nominal?, paymentMethod?, transactionRef?, channel? }`. Mencairkan dari `kas_messenger` Kredit (tidak pernah menyentuh `kas_kantor`). | `200`: `{ success: true, data: ReimbursementRequest, message, timestamp }`. Error: `400` (`INVALID_PAYOUT_AMOUNT`, `ALREADY_PAID`, `INVALID_STATUS`, `FORBIDDEN_REIMBURSEMENT_CATEGORY`, `INVALID_APPROVED_AMOUNT`, `PAYOUT_EXCEEDS_APPROVED_AMOUNT`, `ALREADY_DISBURSED`), `404 NOT_FOUND`. | `FinanceContent.tsx:1914` -> `financeStore.payReimbursement` |
| `POST /api/messenger/reimbursements/:id/void` | Path: `id`; Body: `{ voidReason }` *(SVP `administrator` only)*. | `200`: `{ success: true, data: ReimbursementRequest, message, timestamp }`. Error: `400` (`MISSING_VOID_REASON`, `INVALID_STATUS`, `ALREADY_REVERSED`), `403`, `404`. | `financeStore.voidReimbursement` *(UI Unused)* |
| `DELETE /api/messenger/reimbursements/:id` | Header **wajib**: `X-Idempotency-Key` / `Idempotency-Key` (UUID). Body **wajib**: `{ reason (>=10 char) }`. *(SVP `administrator` only; hanya status `draft`/`rejected`/`Ditolak`.)* | `200`: `{ success: true, message, targetId, deletedAt }` *(tanpa `timestamp`)*. Error: `400` (`INVALID_DELETE_REASON`, `MISSING_IDEMPOTENCY_KEY`), `403` (`FORBIDDEN_NOT_SVP` dll.), `404`, `409` (`IDEMPOTENCY_KEY_ACTOR_MISMATCH`, `IDEMPOTENCY_KEY_PAYLOAD_MISMATCH`, `CANNOT_DELETE_ACTIVE_REIMBURSEMENT`, `CANNOT_DELETE_LINKED_REIMBURSEMENT`). | **Backend-only** |

---

## 5. *Trace Table*: Alur API Penciptaan Order, Perubahan Stage, & Aksi Kurir

<!-- DIAGRAM: D-34-01 | *Trace Table*: Alur API Penciptaan Order, Perubahan Stage, & Aksi Kurir (Source: 34-ORDER-MESSENGER-API.md) -->


| Alur API | Langkah | Lapisan & Berkas | Mutasi / Validasi Kunci | Hasil & Fallback Klien |
|---|---|---|---|---|
| **Order Creation** | 1–4 | `BuatOrder.tsx` -> `orderStore` -> `ApiOrderProvider` -> `POST /api/orders` | Menyisipkan `X-Idempotency-Key` & `clientRequestId`. `aliasNormalizer` menghapus `serviceRequirementsSnapshot` dan meregenerasi dari tabel `services`. | `201 Created` (`200` pada replay), atau `422 IDEMPOTENCY_CONFLICT` bila payload berbeda. |
| **Stage Advance** | 1–4 | `OrderTracking.tsx` -> `ApiOrderProvider` -> `POST /api/orders/:orderNo/advance` | `requireStageAuthority` menjaga Stage 6; `validateStageTransitionPayload` memblokir 43 properti sensitif; `orderService` mengecek syarat tahapan. | `200 OK` memperbarui store, atau `400` (`PREREQUISITE_NOT_MET` / `COST_NOT_VERIFIED` / `DOCUMENTS_NOT_APPROVED`). |
| **Messenger Task** | 1–4 | `MessengerMobileTaskDetail` / `MessengerSamsatView` -> `messengerTaskAdapter` -> `POST /api/orders/:orderNo/(pickup\|samsat\|delivery)/*` | Backend memverifikasi kepemilikan kurir via `actorEmployeeId`, status tahap order, dan larangan catatan bebas kurir (`400 MESSENGER_NOTES_NOT_ALLOWED`). | `200 OK` mengembalikan `OperationalOrder` lengkap; **perhatian:** 10 fungsi adapter mengirim objek `ActionApiError` mentah bukan `.message` saat gagal. |

# Chapter 35: Finance API Contracts {#ch-35}

<div class="source-trace">Primary Source: docs/technical-documentation/35-FINANCE-API.md</div>


## 1. Catatan Arsitektur Penting Modul API Finance

1. **Tidak Ada *Rate Limiter* Khusus Finance:** Seluruh 32 *route* hanya tunduk pada global `apiRateLimiter` di `server/src/app.ts#L142`. Simbol `financialOperationLimiter` **tidak ada** di kode sumber.
2. **Perhitungan Laba Rugi, Cashback History, & Rekonsiliasi Kas Ganda (*Client vs Server*):**
   - Backend menyediakan `GET /api/finance/laba-rugi` (`/pnl`), `GET /api/finance/cashback-history`, `GET /api/finance/cash-reconciliation`, dan `GET /api/finance/invoices/:id`, namun **keempatnya tidak dipanggil oleh Frontend**. UI menghitung Laba Rugi, Riwayat Cashback, Rekonsiliasi Kas, dan pencarian `getInvoiceById` secara lokal di `src/app/data/financeStore.ts`.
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

<!-- DIAGRAM: D-35-01 | *Trace Table*: Alur *Cashback Payout* (Web Locks + OCC + Idempotency) & Pembayaran Tagihan (Source: 35-FINANCE-API.md) -->


| Alur | Langkah | Lapisan & Mekanisme | Hasil & Pemulihan |
|---|---|---|---|
| **Payout Cashback (`POST .../cashback-payout`)** | 1–4 | `FinanceContent` -> `financeStore` -> `payoutIntentManager` -> `ApiFinanceProvider` -> `financeService.payoutCashback` | Memegang *Web Lock* tab browser & menyimpan intent (`sun89_cashback_intent_*`) sebelum *fetch*. Jika timeout/5xx/429, intent berstatus `UNKNOWN_OUTCOME` dipertahankan agar tidak terjadi *double payout* saat rekonsiliasi 7 atribut (`reconcileWithInvoice`). |
| **Record Payment (`POST .../pay`)** | 1–4 | `FinanceContent.tsx:1053` -> `ApiFinanceProvider.recordPayment` -> `validateInvoicePaymentPayload` -> `financeService.recordPayment` | Membaca `Idempotency-Key` / `X-Idempotency-Key`. Karena UI mengirimkan `autoVerify: true`, status pembayaran langsung `TERVERIFIKASI` dan otomatis membukukan entri Debit pada `kas_kantor` di transaksi SQLite yang sama. |

# Chapter 36: Master Data, Documents & Public Customer API {#ch-36}

<div class="source-trace">Primary Source: docs/technical-documentation/36-MASTER-DATA-DOCUMENT-PUBLIC-API.md</div>


## 1. API Master Pricing (`/api/pricing/*` — 15 Endpoints)

Semua *route* membutuhkan `requireAuth`; mutasi (`POST`, `PUT`, `DELETE`) membutuhkan `requireRoles("administrator", "admin")` tanpa `requirePermission`.

| Endpoint | Input (Query / Path / Body) | Respons & Error Codes | Pemanggil & Catatan |
|---|---|---|---|
| `GET /api/pricing/effective` | Query: `samsatId?`, `jurisdiction?` (`"ASAL"\|"TUJUAN"\|"STANDARD"`), `tipeKendaraan?` (`"Motor"`/`"Mobil"`). | `200`: `data: ResolvedTariff[]` (`effectivePrice`, `source: "OVERRIDE"\|"DEFAULT"\|"NONE"`, `status`, `isExplicitZero`, `overrideId`, `nationalDefaultPrice`, `overridePrice`). | **Backend-only** *(Store menghitung lokal)*. |
| `GET /api/pricing/samsat` | — | `200`: `data: SamsatCostItem[]`. | **Frontend-used:** `ApiPricingProvider.initFromApi`. |
| `GET /api/pricing/samsat/:id` | Path: `id` | `200`: `data: SamsatCostItem`; `404 ITEM_NOT_FOUND`. | **Backend-only**. |
| `POST /api/pricing/samsat` | Body (`normalizeSamsatPricingPayload`): wajib `namaItem\|name\|nama_item` (`2..80` char), `kategori\|category` (`"Mutasi Keluar"\|"Mutasi Masuk"`); opsional `vehicleScope\|tipeKendaraan`, `code` (`^[A-Z0-9._-]{2,20}$`), `basePrice\|biayaDasar` (`int >=0`), `basePriceR2\|biayaDasarR2` (`int >=0`), `active`, `activeR2`, `deskripsi`. | `201`: `data: SamsatCostItem`; `400` (`VALIDATION_ERROR`, `CONFLICTING_ALIASES`), `403`, `409 DUPLICATE_COMPONENT`. | **Frontend-used:** `HargaDasarSamsat.tsx` -> `pricingStore` -> `ApiPricingProvider.addSamsatItem`. |
| `PUT /api/pricing/samsat/:id` | Path: `id`; Body parsial `SamsatCostItem` + validasi harga `>=0`. | `200`: `data: SamsatCostItem`; `400`, `403`, `404 ITEM_NOT_FOUND`, `500 UPDATE_FAILED`. | **Frontend-used:** `HargaDasarSamsat.tsx` -> `ApiPricingProvider.updateSamsatItem`. |
| `GET /api/pricing/services` | — | `200`: `data: ServiceFeeConfigWithId[]`. | **Frontend-used:** `ApiPricingProvider.initFromApi`. |
| `POST /api/pricing/services/batch-replicate` | Body: `{ serviceId, serviceName?, sourceConfig, scope: { applyBiayaLayanan, applyBiayaTambahan, applyBiayaLainnya, applyKomponenSamsat? }, overridePolicy ("PRESERVE_EXISTING_CUSTOM"\|"OVERWRITE_ALL") }`. | `200`: `{ success: true, message, data: { updatedCount, preservedCount, totalCount }, timestamp }`. `400 VALIDATION_ERROR`. | **Frontend-used:** `BiayaLayanan.tsx` -> `ApiPricingProvider.batchReplicateServicePricing`. |
| `POST /api/pricing/services` | Body (`normalizeServicePricingPayload`, *sensitive aliases*): wajib `serviceName\|layanan\|service_name` & `wilayah\|namaSamsat`; opsional `serviceId`, `samsatId`, `biayaJasa`, `biayaAntarJemput`, + objek konfigurasi lengkap (`data_json`). | `201`: `data: ServiceFeeConfigWithId`; `400` (`VALIDATION_ERROR`, `CONFLICTING_ALIASES`), `404 SAMSAT_NOT_FOUND`, `409 DUPLICATE_CONFIG`. | **Frontend-used:** `BiayaLayanan.tsx:1502` -> `ApiPricingProvider.createServicePricing`. |
| `PUT /api/pricing/services/:id` | Path: `id` (`<serviceId>:<samsatId>`); Body sama (`serviceName` & `wilayah` opsional; *upsert* `ON CONFLICT(id) DO UPDATE`). | `200`: `data: ServiceFeeConfigWithId`; `400`, `500 UPDATE_FAILED`. | **Frontend-used:** `BiayaLayanan.tsx:1304` *(Provider menghapus alias lama sebelum mengirim `PUT`)*. |
| `DELETE /api/pricing/services/:id` | Path: `id` | `200`: `{ success: true, message, timestamp }` *(tanpa `data`)*; `404 NOT_FOUND`. | **Frontend-used:** `BiayaLayanan.tsx:1087`. |
| `GET /api/pricing/samsat-tariffs` | Query: `samsatId?`, `tipeKendaraan?` (`"Mobil"`/`"Motor"`). | `200`: `data: SamsatOperationalTariffRecord[]` (`is_active = 1`). | **Frontend-used:** `ApiPricingProvider.getSamsatOperationalTariffs`. |
| `PUT /api/pricing/samsat-tariffs` & alias `POST` | Body single: `{ samsatId, pricingItemId, nominal (>=0), tipeKendaraan? }`; atau batch `{ samsatId, tariffs: [...], tipeKendaraan? }`. | `200` *(pada `PUT` & `POST`)*: `data: SamsatOperationalTariffRecord \| SamsatOperationalTariffRecord[]`; `400`, `404` (`SAMSAT_NOT_FOUND`, `PRICING_ITEM_NOT_FOUND`). | **Frontend-used (`PUT`):** `HargaDasarSamsat.tsx`. `POST` **Backend-only**. |
| `DELETE /api/pricing/samsat-tariffs` & `DELETE /api/pricing/samsat-tariffs/:id` | Query: `samsatId`, `pricingItemId`, `tipeKendaraan?` (def `"Mobil"`); atau Path: `id`. | `200`: `data: { success, reverted, alreadyDefault, fallbackDefault }` *(idempoten reset ke default nasional)*. | **Frontend-used (query):** `HargaDasarSamsat.tsx` -> `pricingStore`. Path `:id` **Provider-only (UI Unused)**. |

---

## 2. API Master Services, Estimation Templates, & Payment Methods

### 2.1 Services (`/api/services/*` — 4 Endpoints)
| Endpoint | Input & Aturan | Respons & Error | Pemanggil |
|---|---|---|---|
| `GET /api/services` | Query: `activeOnly?` (`"true"` filter `status_aktif = 1`). | `200`: `data: ServiceEntity[]`. | `serviceStore.initFromApi` *(tidak kirim `activeOnly`)*. |
| `GET /api/services/:id` | Path: `id` | `200`: `data: ServiceEntity`; `404 SERVICE_NOT_FOUND`. | **Backend-only**. |
| `PUT /api/services/:id` | Path: `id` (wajib 1 dari 8 `CANONICAL_SERVICE_IDS`). Body: `{ deskripsi?, requirements?, status_aktif?, urutan?, nama_layanan? }` *(`nama_layanan` dikunci server, ubah `requirements` menaikkan `requirements_version`)*. | `200`: `data: ServiceEntity`; `400` (`INVALID_SERVICE_ID`, `INVALID_REQUIREMENTS`), `404 SERVICE_NOT_FOUND`. | `MasterLayanan.tsx:97` -> `serviceStore.updateService`. |
| `DELETE /api/services/:id` | Path: `id` | `200`: `data: { success, softDeactivated?, message? }`; **`400 CANONICAL_SERVICE_PROTECTED`** untuk 8 ID kanonik! | `serviceStore.deleteService` *(UI Unused)*. |

### 2.2 Estimation Templates (`/api/estimation/*` — 5 Endpoints)
- **Pengecualian Autentikasi:** `GET /templates` & `GET /templates/:id` menggunakan `authenticateToken` (*opsional auth* — permintaan anonim diizinkan).
- **`GET /api/estimation/templates` (`initFromBackend`) & `GET /api/estimation/templates/:id` (`Backend-only`):** Mengembalikan `EstimationTemplateConfig[]` / tunggal (fallback 10 `CANONICAL_DEFAULT_TEMPLATES`; `404 TEMPLATE_NOT_FOUND`).
- **`PUT /api/estimation/templates/:id`** (`administrator, admin`): Validasi ketat di `server/src/validators/estimationValidator.ts` — `serviceType`/`vehicleType` *immutable* (`400 IMMUTABLE_FIELD`), rentang angka (`koefisienDenda 0..5`, `pembagiBulan 1..60`, `kelipatanPembulatan 1..10M`, dll.), `components[]` tervalidasi terhadap `BUILTIN_RULE_HANDLERS` (`400 INVALID_RULE_REFERENCE`, `DUPLICATE_COMPONENT_ID`), & `accIdRates` (`400 INVALID_ACC_ID_RATES`). Dipanggil oleh `EstimationMasterManager`, `Estimator*`, `BiayaLayanan` -> `estimationStore.performTemplatePut`.
- **`POST /api/estimation/templates/:id/reset` (`Frontend-used`) & `POST /api/estimation/reset-all` (`Store-only / UI Unused`):** Mengembalikan konfigurasi template ke acuan *workbook* resmi (`200`).

### 2.3 Payment Methods (`/api/payment-methods/*` — 6 Endpoints)
- **`GET /api/payment-methods`** (`requireAuth`): Query `status?`, `activeOnly?`. Dipanggil `paymentMethodStore.initFromApi`.
- **`GET /api/payment-methods/:id`** (`requireAuth`, **Backend-only**): **Penyimpangan Envelope 404** (`paymentMethodController.ts:26`) mengembalikan `{ success: false, message: "Metode pembayaran tidak ditemukan" }` tanpa objek `error` dan `timestamp`.
- **`POST /api/payment-methods` (`201`), `PUT /:id` (`200`), `PATCH /:id/status` (`200`, *Backend-only*), `DELETE /:id` (`200`):** Memerlukan `administrator, admin, finance` + `requirePermission("master-metode-pembayaran", "manage")`.
  - `"Tunai"` memaksa `bank="Tunai"`, mengosongkan rekening, dan memblokir duplikat aktif (`409 DUPLICATE_TUNAI`).
  - `"Transfer Bank"` mewajibkan `bank`, `nama_rekening`, `nomor_rekening` dan menolak duplikat `(bank, nomor_rekening)` (`409 DUPLICATE_ACCOUNT`).
  - `DELETE /:id` menolak jika masih dirujuk di `kas_kantor`, `kas_messenger`, `pengeluaran`, atau `invoice_payments` (`409 CANNOT_DELETE_REFERENCED_PAYMENT_METHOD`).
  - *Discrepancy Frontend:* `paymentMethodStore.addPaymentMethod` (`L186`) & `updatePaymentMethod` (`L207`) membaca `payload.message` bukan `payload.error?.message`.

---

## 3. API Wilayah Administratif & Kantor Samsat (`/api/wilayah/*` & `/api/samsat/offices/*` — 7 Endpoints)

> **Catatan Envelope Khusus `server/src/controllers/wilayahController.ts`:** Seluruh 7 handler **tidak** memanggil `next(err)` / `errorHandler.ts` dan **tidak** menyertakan `timestamp`. Seluruh error 4xx/500 memakai format flat `{ success: false, message }` (tanpa `error.code`).

| Endpoint | Input & Middleware | Respons & Status Error | Pemanggil & Catatan |
|---|---|---|---|
| `GET /api/wilayah` | `requireAuth`. Query: `provinsi?`, `jenis?` (`"Kabupaten"\|"Kota"`), `search?`, `hasSamsat?` (`"true"\|"false"`). *(Param `kabupaten`/`kecamatan` tidak didukung.)* | `200`: `{ success: true, meta: { total, sumber: "Keputusan Menteri Dalam Negeri Nomor 300.2.2-2138 Tahun 2025", tahun: 2025 }, data: WilayahRecord[] }`. | **Backend-only** *(UI baca file statis `wilayahIndonesiaData.ts`)*. |
| `GET /api/wilayah/provinces` | `requireAuth`. | `200`: `{ success: true, meta: {...}, data: ProvinceSummary[] }`. | **Backend-only**. |
| `GET /api/wilayah/:kode` | `requireAuth`. Path: `kode`. | `200`: `{ success: true, data: WilayahRecord }` *(tanpa `meta`)*. `404`: `{ success: false, message }`. | **Backend-only**. |
| `GET /api/samsat/offices` | `requireAuth`. | `200`: `{ success: true, meta: { total }, data: SamsatOfficeRecord[] }`. | `ApiPricingProvider.initFromApi:160`. |
| `POST /api/samsat/offices` | `requireAuth`, `requireRoles("administrator", "admin")`. Body: `{ name (wajib), wilayah (wajib), kode_kabupaten_kota (wajib), alamat?, maps_url?\|mapsUrl? }`. | `201`: `{ success: true, data: SamsatOfficeRecord }`; `400` (field wajib / `maps_url` tidak valid via `sanitizeGoogleMapsUrl`); `404` (`kode_kabupaten_kota` tidak ditemukan). | `WilayahSamsatManager` -> `pricingStore.addSamsat` *(Direct `fetch` bypass `ApiPricingProvider`)*. |
| `PUT /api/samsat/offices/:id` | `requireAuth`, `requireRoles("administrator", "admin")`. Body parsial `{ name?, wilayah?, alamat?, maps_url?, kode_kabupaten_kota?, is_verified?, status_aktif? }`. | `200`: `{ success: true, data: SamsatOfficeRecord }`; `400`, `404`. *(Field `nama_provinsi` dari `linkSamsatToWilayah` diabaikan backend.)* | `pricingStore.updateSamsat` & `linkSamsatToWilayah` *(Direct `fetch`)*. |
| `DELETE /api/samsat/offices/:id` | `requireAuth`, `requireRoles("administrator", "admin")`. | `200`: `{ success: true, message: "Kantor Samsat berhasil dihapus" }`; `404`; `409` (jika dirujuk `service_pricing_configs`, `samsat_operational_tariffs`, atau `orders`). | `pricingStore.deleteSamsat` *(Direct `fetch`)*. |

---

## 4. API Manajemen Dokumen & *Streaming* Berkas (`/api/documents/*` — 9 Endpoints)

- **Aturan Upload (`POST /api/documents/upload`):** `uploadRateLimiter` (**30 req/mnt**), `multer.memoryStorage()`, field `"file"` (`files: 1`), batas ukuran `CONFIG.MAX_FILE_SIZE_BYTES` (default **5 MB** / `5,242,880` B, maksimal 50 MB). Melewati batas dikembalikan sebagai **`400 FILE_TOO_LARGE`** (bukan `413`).
- **Validasi Biner (`fileValidation.ts`):** Hanya menerima **PDF, JPEG, PNG, WEBP** dengan pemeriksaan *magic bytes*, struktur internal (`%%EOF`, `FF D9`, `IHDR/IEND`, `RIFF..WEBP`), kecocokan ekstensi, pencegahan ekstensi ganda (`SUSPICIOUS_DOUBLE_EXTENSION`), dan anti-XSS SVG/HTML/PHP di header PDF. *(Discrepancy UI: `OrderDocumentListSection.tsx:178` menyertakan `.heic` pada `<input accept>` namun ditolak backend `400 INVALID_FILE_SIGNATURE`.)*
- **Tiket Akses In-Memory (`documentTicketService.ts`):** Format `tkt_<64 hex>`, disimpan di `Map` memori server dengan TTL `CONFIG.TICKET_TTL_SECONDS` (default `60`s). Tiket `preview` mengizinkan **`maxUses = 30`** (untuk *PDF range requests*), sedangkan `download` bersifat **single-use (`maxUses = 1`)**. Tiket kadaluarsa/habis jatuh ke **`401 UNAUTHENTICATED`**.

| Endpoint | Input & Auth | Header Streaming / Respons | Pemanggil |
|---|---|---|---|
| `POST /api/documents/upload` | `requireAuth`, `uploadRateLimiter`. Multipart `FormData`: `file` (wajib), `documentType\|type\|tipe_dokumen`, `orderNo\|order_no`, `invoiceId\|invoice_id`, `metadata` (JSON string/obj). | `201`: `data: DocumentEntity`. Error: `400` (`MISSING_FILE`, `DISALLOWED_FILE_EXTENSION`, `FILE_TOO_LARGE`, `CONFLICTING_ALIASES`, `INVALID_METADATA`, `INVOICE_ORDER_MISMATCH`, error biner), `404` (`ORDER_NOT_FOUND`, `INVOICE_NOT_FOUND`), `429`, `500 STORAGE_ERROR`. | `FinanceContent`, `FinanceAddPage`, `OrderTracking` -> `ApiDocumentProvider.uploadDocument`. |
| `GET /api/documents/order/:orderNo` | `requireAuth` (`messenger` dibatasi order sendiri/kosong). | `200`: `data: DocumentEntity[]` (`is_active = 1`); `403 FORBIDDEN`. | `OrderTracking`, `FinanceDetailPage` -> `ApiDocumentProvider`. |
| `GET /api/documents/invoice/:invoiceId` | `requireAuth` (menolak `messenger` -> `403`). | `200`: `data: DocumentEntity[]`. | `ApiDocumentProvider` *(UI Unused)*. |
| `POST /api/documents/:id/ticket` | `requireAuth` + matriks kepemilikan dokumen. Body: `{ operation?: "preview" \| "download" }`. | `201`: `data: { ticket, expiresInSeconds: 60, documentId, operation }`; `403 FORBIDDEN_DOCUMENT_ACCESS`, `404 DOCUMENT_NOT_FOUND`. | `DocumentPreviewModal`, `OrderHistoryDocumentDialog`, `FinanceContent`, `FinanceAddPage`. |
| `GET /api/documents/:id/preview` | Header JWT **atau** `?ticket=` (`preview`/`any`, maks. 30 hit). | `200` stream biner. Menghapus `X-Frame-Options`, set `Content-Security-Policy` (PDF vs image + `frame-ancestors`), `Content-Disposition: inline`, `Accept-Ranges: bytes`, `Cache-Control: private, no-cache, no-store, must-revalidate`. Error: `401`, `403`, `404`. | `DocumentPreviewModal.tsx:112`, `OrderHistoryDocumentDialog.tsx:127`, `FinanceContent.tsx:390`. |
| `GET /api/documents/:id/download` | Header JWT **atau** `?ticket=` (`download`/`any`, single-use). | `200` stream biner. Set `Content-Disposition: attachment`, `Content-Security-Policy: default-src 'none'; sandbox;`, `X-Content-Type-Options: nosniff`, `Cache-Control: private, no-cache, no-store, must-revalidate`. | `FinanceAddPage.tsx:1546`. |
| `GET /api/documents/:id` | `requireAuth` + matriks dokumen. | `200`: `data: DocumentEntity`; `403`, `404`. | `ApiDocumentProvider` *(UI Unused)*. |
| `PATCH /api/documents/:id/link-order` | `requireAuth`. Body: `{ orderNo \| order_no }`. Menginvalidasi `documentApproval` order lama & baru. | `200`: `{ success: true, message, timestamp }`; `400`, `404`. *(Provider menelan error non-OK.)* | `financeStore.ts` -> `ApiDocumentProvider.linkOrder`. |
| `DELETE /api/documents/:id` | `requireAuth` (`administrator`, `admin`, atau pengunggah asli). *Soft delete* (`is_active = 0`). | `200`: `{ success: true, message, timestamp }`; `403`, `404`. | `FinanceAddPage`, `OrderTracking` -> `ApiDocumentProvider`. |

---

## 5. Kontrak Public API (`/api/v1/public/*` & Alias `/api/public/*` — 17 Endpoints)

Seluruh 17 *endpoint* berada di bawah `publicGeneralRateLimiter` (**300 req / 15 menit / IP**). **Tidak satu pun dipanggil oleh SPA Admin `src/`.** Autentikasi pelanggan memakai `extractCustomerAuth` (`Authorization: Bearer <customer_jwt>` dengan `role === "customer"`, **tanpa** *re-query* `status_akun` pada permintaan lanjutan).

### 5.1 Katalog Publik, Estimasi, Pengajuan Order, & Tracking (8 Endpoints)
| Endpoint | Limit / Auth | Input (Query / Path / Body) & Validasi | Respons & Error |
|---|---|---|---|
| `GET /api/v1/public/services` | Public | — | `200`: `Array<{ serviceId, serviceName, kodeLayanan, kategori, memerlukanSamsatTujuan, deskripsi, persyaratan, urutan }>` (`status_aktif = 1`). |
| `GET /api/v1/public/samsat` | Public | Query: `search?`, `provinsi?` | `200`: `Array<{ samsatId, namaSamsat, wilayah, alamat, mapsUrl, kabupatenKota, provinsi, jenisWilayah }>`. |
| `GET /api/v1/public/wilayah` | Public | Query: `provinsi?` *(hanya memfilter `regencies`)* | `200`: `{ provinces: [...], regencies: [...] }`. |
| `GET /api/v1/public/payment-methods` | Public | — | `200`: `Array<{ paymentMethodId, namaMetode, bank, namaRekening, nomorRekening }>` (`status = 'aktif'`). |
| `GET /api/v1/public/pricing` | Public | Query opsional: `serviceId`, `samsatId`, `samsatTujuanId\|samsatDestinationId`, `metodeLayanan`, `tipeKendaraan`, `pkbBerlakuSd\|taxDueDate`, `nominalPkbTerakhir\|pkbAmount`, `nominalSwdkllj\|swdklljAmount`. | `200`: katalog seluruh layanan (jika tanpa `serviceId`) atau rincian estimasi awal publik (tanpa `costSnapshot` / margin internal). `404 SERVICE_NOT_FOUND`, `400 VALIDATION_ERROR`. |
| `POST /api/v1/public/orders` | `publicOrderRateLimiter` (**30/15m**); JWT pelanggan opsional; `upload.array("files", 12)` | Header: `X-Idempotency-Key?`. Body (`multipart` atau JSON): wajib `customer` (3–100 char), `nomorHP\|nomor_hp` (`/^08\d{7,13}$/`), `nopol` (regex plat RI), `serviceId\|layanan`, `samsatAsalId\|wilayahSamsatAsal`, (`samsatTujuanId` jika wajib). Harga dihitung ulang penuh oleh server (`Bayar di Akhir`, `CUSTOMER_WEB`). | **`201`** *(selalu `201` termasuk replay idempoten)*: `{ orderNo, noInvoice, customer, ..., documentsAttached, createdAt }`. Error: `400` (`VALIDATION_ERROR`, validasi biner), `403 IDEMPOTENCY_*`, **`422 IDEMPOTENCY_CONFLICT`**, `500` (`DOCUMENT_STORAGE_FAILED` dengan kompensasi soft-delete, **atau `MulterError` >12 file / >MAX_FILE_SIZE karena `upload.array` tidak dibungkus handler custom di `publicRoutes.ts`!**). |
| `GET /api/v1/public/orders/tracking` | `publicTrackingRateLimiter` (**60/1m**) | Query wajib: `nopol` (spasi/dash/titik dihapus & uppercase). **PII Masked:** nama, HP, email, alamat, catatan, & berkas disembunyikan. | `200`: array ringkasan (mengembalikan `[]` bila tidak cocok — tidak pernah `404`); `400 VALIDATION_ERROR`. |
| `GET /api/v1/public/orders/:orderNo/tracking` | `publicTrackingRateLimiter` (**60/1m**) | Path: `orderNo`; Query wajib: `nopol` *(PUB-02 anti-enumeration)*. 8 Stage internal dipetakan ke 6 *milestone* publik (Stage 5 & 6 tetap non-delivery/in-progress). | `200`: ringkasan biaya + `timeline` publik + `samsatProcesses` (tanpa PII & dokumen); `400 VALIDATION_ERROR`; **`404 ORDER_NOT_FOUND`** (identik untuk order tidak ada maupun `nopol` salah). |

### 5.2 Autentikasi Pelanggan & Portal Pelanggan Terautentikasi (9 Endpoints)
| Endpoint | Limit / Auth | Input | Respons & Error |
|---|---|---|---|
| `POST /api/v1/public/auth/login` | `loginRateLimiter` (**10/1m**) | Body: `{ email, password }`. *(Tidak memanggil `loginRateLimiter.reset()` saat sukses.)* | `200`: `{ token, customer: PublicCustomerProfile }`; `400 VALIDATION_ERROR`; `401 INVALID_CREDENTIALS`; `403 ACCOUNT_INACTIVE`. |
| `POST /api/v1/public/auth/register` | `loginRateLimiter` (**10/1m**) | Body wajib: `fullName (>=3)`, `email`, `phone` (`08\d{7,13}`), `password (>=6)`. Opsional: `customerType`, alamat lengkap, `linkGoogleMaps` (`http/https`). Mengaitkan `customers` & *backfill* `orders.customer_id`. | `201`: `{ token, customer }`; `400 VALIDATION_ERROR`; `409 DUPLICATE_EMAIL`. |
| `GET /api/v1/public/customer/me` | `extractCustomerAuth` | Header `Authorization: Bearer <customer_jwt>` | `200`: `PublicCustomerProfile`; `401 UNAUTHENTICATED`, `404 CUSTOMER_NOT_FOUND`. |
| `PUT /api/v1/public/customer/me` | `extractCustomerAuth` | Body parsial `PublicCustomerProfile` (`customerType`, `fullName`, `email`, `phone`, rincian alamat, `linkGoogleMaps`). | `200`: `PublicCustomerProfile`; `400`, `401`, `404`, `409 DUPLICATE_EMAIL`. |
| `PUT /api/v1/public/customer/password` | `extractCustomerAuth` | Body: `{ currentPassword, newPassword (>=6 char) }`. | `200`: `{ success: true, message, timestamp }` *(tanpa `data`)*; `400 VALIDATION_ERROR`; `401 INVALID_CREDENTIALS`; `404`. |
| `GET /api/v1/public/customer/orders` | `extractCustomerAuth` | — *(cocokkan `customer_id`, `nomor_hp`, atau `LOWER(customer)`)*. | `200`: `Array<PublicOrderDetail & { documents }>` *(tanpa `costSnapshot` / margin internal)*; `401`, `404`. |
| `GET /api/v1/public/customer/vehicles` | `extractCustomerAuth` | — | `200`: `Array<{ id, customerId, plateNumber, vehicleType, merk, model, vehicleYear, warna, ownerName, createdAt }>`; `401`, `404`. |
| `POST /api/v1/public/customer/vehicles` | `extractCustomerAuth` | Body: wajib `plateNumber\|nopol`; opsional `vehicleType\|r4R2`, `ownerName`, `merk`, `model`, `warna`, `vehicleYear (>=1950)`. | **`201`** *(termasuk update)*: `VehicleRecord`; `400`, `401`, `404`, `409 VEHICLE_EXISTS` *(plat dimiliki pelanggan lain)*. |
| `DELETE /api/v1/public/customer/vehicles/:vehicleId` | `extractCustomerAuth` | Path: `vehicleId`. Menjadikan `orders.vehicle_id = NULL` lalu menghapus kendaraan. | `200`: `{ success: true, message, timestamp }` *(tanpa `data`)*; `401`, `403 FORBIDDEN`, `404` (`CUSTOMER_NOT_FOUND`, `VEHICLE_NOT_FOUND`). |

---

## 6. *Trace Table* & Diagram: Upload/Preview Dokumen & Alur Order Publik

<!-- DIAGRAM: D-36-01 | *Trace Table* & Diagram: Upload/Preview Dokumen & Alur Order Publik (Source: 36-MASTER-DATA-DOCUMENT-PUBLIC-API.md) -->


| Alur | Langkah | Komponen & File | Transformasi & Keamanan Kunci | Output |
|---|---|---|---|---|
| **Document Preview (`GET /documents/:id/preview`)** | 1–3 | `DocumentPreviewModal` -> `POST /api/documents/:id/ticket` -> `GET /api/documents/:id/preview?ticket=...` | Server menerbitkan `tkt_<64 hex>` in-memory (`maxUses: 30`, TTL `60s`), memverifikasi matriks akses, menghapus `X-Frame-Options`, mengirim `CSP` ketat (`frame-ancestors`), dan men-*stream* berkas dari `UPLOAD_DIR`. | `200` stream biner (`blob:` / `<img>`) atau `401 UNAUTHENTICATED` bila tiket kadaluarsa. |
| **Public Order + Tracking** | 1–3 | `POST /api/v1/public/orders` -> `GET /api/v1/public/orders/:orderNo/tracking?nopol=` | Harga klien ditimpa `calculatePublicOrderPricing()`. Lampiran diuji *magic bytes* (`validateUploadedDocument`). Pada *tracking*, pasangan `(orderNo, nopol)` wajib cocok dan Stage 5/6 di-masking dari tampilan selesai. | `201` (order) & `200` (tracking masked) atau `404 ORDER_NOT_FOUND`. |

# Chapter 37: API Error Catalog, Code Discrepancies & OpenAPI Drift {#ch-37}

<div class="source-trace">Primary Source: docs/technical-documentation/37-API-ERRORS-CONTRACTS-DISCREPANCIES.md</div>


## 1. Alur Penanganan & Sanitasi Error (*Backend -> Frontend*)

<!-- DIAGRAM: D-37-01 | Alur Penanganan & Sanitasi Error (*Backend -> Frontend*) (Source: 37-API-ERRORS-CONTRACTS-DISCREPANCIES.md) -->


---

## 2. Katalog Status HTTP & Kode Error Terverifikasi

| HTTP Status | Sumber Utama | Kode Error kanonik (`error.code`) | Perilaku / Arti Operasional |
|---|---|---|---|
| **`400 Bad Request`** | `validation.ts`, `aliasNormalizer`, `fileValidation`, `documentRoutes`, *services* | `VALIDATION_ERROR`, `CONFLICTING_ALIASES`, `INVALID_PRICING`, `INVALID_COST_PAYLOAD`, `INCONSISTENT_COST_PAYLOAD`, `INVALID_NOTES`, `NOTES_TOO_LONG`, `MISSING_IDEMPOTENCY_KEY`, `IDEMPOTENCY_KEY_REQUIRED`, `EXPECTED_VERSION_REQUIRED`, `INVALID_EXPECTED_VERSION`, `INVALID_STAGE`, `INVALID_STAGE_TRANSITION`, `INVALID_ROLLBACK`, `INVALID_TASK_TYPE`, `INVALID_STATUS_TRANSITION`, `MESSENGER_NOTES_NOT_ALLOWED`, `INVOICE_ALREADY_PAID`, `COST_VERIFICATION_REQUIRED`, `SUPERVISI_NOT_APPROVED`, `MISSING_FILE`, `FILE_TOO_LARGE`, `DISALLOWED_FILE_EXTENSION`, `INVALID_FILE_SIGNATURE`, `MIME_MISMATCH`, `EXTENSION_MISMATCH`, `SUSPICIOUS_DOUBLE_EXTENSION`, `CANONICAL_SERVICE_PROTECTED`, `ACTIVE_OPERATIONAL_BLOCKER`, `INVALID_DELETE_REASON`, `AMBIGUOUS_PAYOUT_TYPE` | Input tidak valid, konflik alias sensitif, file melebihi batas (`FILE_TOO_LARGE` tidak memakai `413`), prasyarat alur order/finance belum terpenuhi, atau kurir mengirim catatan teks bebas. *(Catatan anomaly: `userService` melempar HTTP `400` dengan `code: "FORBIDDEN"` saat hapus diri sendiri via `DELETE /users/:id`.)* |
| **`401 Unauthorized`** | `requireAuth`, `authService`, `publicController`, `documentTicketService` | `UNAUTHENTICATED`, `UNAUTHORIZED`, `REVOKED_IDENTITY`, `ACCOUNT_INACTIVE`, `INVALID_CREDENTIALS` | JWT tidak ada/tidak valid/kedaluwarsa, akun internal terhapus atau nonaktif di SQLite, login gagal, atau tiket preview/download dokumen kedaluwarsa/habis. Memicu event `sun89_auth_unauthorized` di Frontend. |
| **`403 Forbidden`** | `requireRoles`, `requirePermission`, `requireStageAuthority`, *services* | `FORBIDDEN`, `FORBIDDEN_PROPERTY`, `PROTECTED_FIELD_VIOLATION`, `FORBIDDEN_NOT_SVP`, `FORBIDDEN_USER_NOT_FOUND`, `FORBIDDEN_USER_INACTIVE`, `FORBIDDEN_DOCUMENT_ACCESS`, `FORBIDDEN_TASK_ACCESS`, `FORBIDDEN_COURIER_ACCESS`, `IDEMPOTENCY_USER_MISMATCH`, `IDEMPOTENCY_OWNERSHIP_UNVERIFIABLE`, `UNASSIGNED_ROLE`, `EMPLOYEE_INACTIVE`, `ACCOUNT_INACTIVE` | Role/izin modul kurang, non-SVP menyentuh Stage 6 atau *Permanent Erasure/Void*, mutasi 43 *protected fields*, akses dokumen/tugas kurir lain, atau klaim ulang kunci idempotensi oleh pengguna berbeda. |
| **`404 Not Found`** | `app.ts` 404 handler & *controllers/services* | `NOT_FOUND`, `ORDER_NOT_FOUND`, `INVOICE_NOT_FOUND`, `PAYMENT_NOT_FOUND`, `USER_NOT_FOUND`, `EMPLOYEE_NOT_FOUND`, `TARGET_NOT_FOUND`, `CUSTOMER_NOT_FOUND`, `CUSTOMER_ACCOUNT_NOT_FOUND`, `VEHICLE_NOT_FOUND`, `DOCUMENT_NOT_FOUND`, `FILE_NOT_FOUND`, `SERVICE_NOT_FOUND`, `SAMSAT_NOT_FOUND`, `TEMPLATE_NOT_FOUND`, `ITEM_NOT_FOUND`, `TASK_NOT_FOUND`, `JOB_NOT_FOUND`, `MESSENGER_NOT_FOUND`, `REIMBURSEMENT_NOT_FOUND` | Entitas atau rute tidak ditemukan. Pada `GET /api/v1/public/orders/:orderNo/tracking`, ketidakcocokan `nopol` juga mengembalikan `404 ORDER_NOT_FOUND` generik (PUB-02). |
| **`405 Method Not Allowed`** | `auditRoutes.ts` (`rejectAuditMutation`) | `AUDIT_LOG_IMMUTABLE` | Selalu dikembalikan pada `DELETE /api/audit-logs`, `POST /api/audit-logs/clear`, `DELETE /api/audit-logs/clear` (+ `/api/audit/*`) untuk seluruh peran termasuk `administrator`. |
| **`408 Request Timeout`** | Frontend `fetchWithTimeout` (`actionErrorClassifier.ts:175`) | `TIMEOUT` | Dihasilkan di sisi klien saat batas waktu permintaan/abort terlampaui; memicu status `UNKNOWN_OUTCOME` pada *cashback payout*. |
| **`409 Conflict`** | `orderService`, `financeService`, `permissionController`, `permanentDeleteService`, master services | `DUPLICATE_RECORD`, `EMAIL_EXISTS`, `DUPLICATE_EMAIL`, `NIK_ALREADY_EXISTS`, `VEHICLE_EXISTS`, `ALREADY_VERIFIED`, `TASK_ALREADY_ACCEPTED`, `CASHBACK_ALREADY_COMPLETED`, `CONCURRENT_MODIFICATION`, `CONCURRENCY_CONFLICT`, `IDEMPOTENCY_CONFLICT`, `IDEMPOTENCY_KEY_ACTOR_MISMATCH`, `IDEMPOTENCY_KEY_PAYLOAD_MISMATCH`, `PAYMENT_ALREADY_VERIFIED`, `PAYMENT_ALREADY_LINKED`, `CANNOT_DELETE_VERIFIED_PAYMENT`, `CANNOT_DELETE_LINKED_REIMBURSEMENT`, `CANNOT_DELETE_ACTIVE_REIMBURSEMENT`, `SYSTEM_ENTRY_PROTECTED`, `NEGATIVE_BALANCE_VIOLATION`, `DUPLICATE_TUNAI`, `DUPLICATE_ACCOUNT`, `CANNOT_DELETE_REFERENCED_PAYMENT_METHOD` | Konflik OCC (`expectedVersion`), duplikasi unik, kunci idempotensi terpakai pada payload/resource berbeda, atau proteksi integritas referensial & saldo negatif kas. |
| **`410 Gone`** | `financeRoutes.ts` (`306, 314`) -> `financeService` | `TRANSFERS_DISABLED` | `POST /api/finance/transfer/messenger-to-office` dan `/office-to-messenger` dihentikan permanen. |
| **`422 Unprocessable Entity`** | `orderService`, `financeService`, `permanentErasureService` | `IDEMPOTENCY_CONFLICT` *(pada `POST /api/orders` & `POST /api/v1/public/orders`)*, `AMBIGUOUS_PAYMENT_TARGET`, `ERASURE_BLOCKED`, `ERASURE_BLOCKED_CONCURRENT` | Payload valid secara sintaks, tetapi bertentangan secara semantik (*idempotency conflict* pada pembuatan order, target pembayaran ganda pada `verify-payment`, atau *blocker* penghapusan akun). |
| **`429 Too Many Requests`** | `rateLimiter.ts` | `TOO_MANY_REQUESTS` | Melewati kuota *sliding window* (`apiRateLimiter`, `loginRateLimiter`, `uploadRateLimiter`, `public*RateLimiter`); menyertakan `Retry-After` & `error.retryAfterSeconds`. |
| **`500 Internal Server Error`** | `errorHandler.ts` & *repositories* | `INTERNAL_SERVER_ERROR`, `DATABASE_ERROR`, `PROFIT_QUERY_FAILED`, `MISSING_MESSENGER_ID`, `DELETE_FAILED`, `UPDATE_FAILED`, `STORAGE_ERROR`, `DOCUMENT_STORAGE_FAILED`, `MALFORMED_SERVICE_REQUIREMENTS` | Kegagalan SQLite/disk tak terduga (disanitasi di `production`), atau `MulterError` pada `POST /api/v1/public/orders` yang tidak terbungkus handler custom. |
| **`503 Service Unavailable`** | `/api/health/ready`, `orderService` (`SQLITE_BUSY`) | `SERVICE_UNAVAILABLE` *(atau JSON readiness `status: "not_ready"`)* | Database atau direktori upload tidak siap tulis (`503` pada readiness probe) atau kontensi `SQLITE_BUSY` pada pembuatan order. |

---

## 3. Daftar Diskrepansi Kode Aktual vs Frontend vs Dokumentasi Historis

### 3.1 Diskrepansi Kontrak Backend & Frontend (Kode Sumber)
| ID | Endpoint / Area | Diskrepansi Terverifikasi | Bukti Kode | Dampak / Risiko | Confidence |
|---|---|---|---|---|---|
| **API-DISC-01** | CORS `allowedHeaders` vs `Idempotency-Key` & `X-Expected-Version` | `app.ts:75` tidak mendaftarkan `Idempotency-Key` dan `X-Expected-Version` di `allowedHeaders`, padahal `ApiFinanceProvider.recordPayment` mengirim `Idempotency-Key`, `ApiFinanceProvider.payoutCashback`/`completeCashback` mengirim `X-Expected-Version`, dan `orderController.verifyPayment` hanya membaca `Idempotency-Key` (bukan `X-Idempotency-Key`). | `server/src/app.ts:75`, `orderController.ts:304`, `apiFinanceProvider.ts` | Preflight CORS `OPTIONS` dapat gagal pada deployment lintas-*origin* (berbeda host/port antara UI dan API). | **Confirmed** |
| **API-DISC-02** | `completeCashback` membaca `expectedVersion` | `ApiFinanceProvider.completeCashback` mengirim `X-Expected-Version` di header dan `expectedVersion` di body; controller hanya membaca `body.expectedVersion` (mengabaikan header). | `financeController.ts`, `apiFinanceProvider.ts` | Aman selama body dikirim, namun membingungkan bila pemanggil lain hanya mengirim header. | **Confirmed** |
| **API-DISC-03** | Error Parser di 10 Aksi `messengerTaskAdapter` | `parseApiErrorResponse()` mengembalikan `Promise<ActionApiError>`, tetapi 10 fungsi (`startPickupTaskAction`, `completePickupTaskAction`, `releasePickupTaskAction`, `startDeliveryTaskAction`, `completeDeliveryTaskAction`, `releaseDeliveryTaskAction`, `reportSamsatPickupKendalaAction`, `completeSamsatPickupTaskAction`, `completeSamsatProcess`, `releaseSamsatTaskAction`) meneruskan objek `errorMsg` langsung ke `{ success: false, error: errorMsg }` tanpa `.message`. | `src/app/data/messengerTaskAdapter.ts:1413,1562,1647,1738,1892,1976,2799,3068,4593,4700`, `actionErrorClassifier.ts:223` | UI berpotensi menampilkan objek/teks salah atau `[object Object]` saat aksi kurir gagal di server. | **Confirmed** |
| **API-DISC-04** | *Zero Free-Text Notes* bocor di 3 Aksi Adapter Kurir | `releasePickupTaskAction`, `releaseDeliveryTaskAction`, dan `updateMessengerTaskStatusAction` masih meneruskan `notes`/`note` walau `user.role === "messenger"`, sehingga memicu `400 MESSENGER_NOTES_NOT_ALLOWED` jika terisi. | `messengerTaskAdapter.ts:1643,1972,3207`, `orderService.ts:4013,4283,5232` | Kegagalan validasi `400` jika UI memanggil dengan parameter catatan. | **Confirmed** |
| **API-DISC-05** | `POST /api/orders/:orderNo/verify-payment` | `ApiOrderProvider.verifyPaymentAsync` tidak mengirim `paymentId` maupun `idempotencyKey`. | `apiOrderProvider.ts:1431–1440`, `orderController.ts:296–319` | Order dengan >=2 pembayaran `MENUNGGU_VERIFIKASI` gagal dengan `422 AMBIGUOUS_PAYMENT_TARGET`. | **Confirmed** |
| **API-DISC-06** | `POST /api/finance/invoices/:id/cashback-payout/void` | Frontend hanya mengirim `{ reason }` tanpa `payoutId`/`payoutType`. | `FinanceContent.tsx:1398`, `financeService.ts` | Invoice yang memiliki pencairan `KELEBIHAN` sekaligus `KOMISI` akan ditolak server dengan `400 AMBIGUOUS_PAYOUT_TYPE`. | **Confirmed** |
| **API-DISC-07** | `POST /api/finance/invoices/:id/pay` | `FinanceContent.tsx:1053` selalu mengirim `autoVerify: true` tanpa `paymentMethodId` (hanya string nama). | `FinanceContent.tsx:1053` | Melewati fase `MENUNGGU_VERIFIKASI` dan berisiko tidak terikat FK metode pembayaran. | **Confirmed** |
| **API-DISC-08** | Envelope Non-Standar Controller | `wilayahController` mengembalikan `{ success: false, message }` (tanpa `error` & `timestamp`) + *bypass* `errorHandler`; `paymentMethodController.getPaymentMethodById` `404` dan `notificationController.sendTestEmail` `400` menghilangkan objek `error`; `sendTestEmail` mengembalikan HTTP `200` dengan `success: false` saat SMTP belum terkonfigurasi. | `wilayahController.ts`, `paymentMethodController.ts:26`, `notificationController.ts:77–91` | Parser generik yang mengharapkan `payload.error.code` harus memakai *fallback*. | **Confirmed** |
| **API-DISC-09** | Error Parser di `paymentMethodStore` & `deletePengeluaran` | `paymentMethodStore` (`L186,207`) dan `ApiFinanceProvider.deletePengeluaran` (`L1679`) membaca `payload.message` alih-alih `payload.error?.message`. | `paymentMethodStore.ts:186,207`, `apiFinanceProvider.ts:1679` | Pesan error spesifik dari `ApiError` tersembunyi oleh pesan fallback generik. | **Confirmed** |
| **API-DISC-10** | *Fire-and-Forget* Hapus Arsip Order | `deleteArchivedOrder` (`apiOrderProvider.ts:1211`) dan `clearArchivedOrders` (`L1265`) memanggil `fetch(...).catch(() => {})` tanpa memeriksa `res.ok`. | `apiOrderProvider.ts:1211,1265` | Error `401`/`403`/`404` diabaikan diam-diam; state lokal terhapus meski DB belum berubah. | **Confirmed** |
| **API-DISC-11** | *Stage Key* `messengerService.getMyTasks` vs `STAGES` | `messengerService.getMyTasks` menginisialisasi kunci `"Verifikasi Fisik"` (dan tidak menginisialisasi `"Verifikasi Ulang"`), berbeda dari `STAGES` (`"Verifikasi Dokumen"` & `"Verifikasi Ulang"`). | `messengerService.ts:1182–1191`, `src/domain/order/types.ts:457–466` | Ketidakcocokan kunci bucket pengelompokan Stage 3/5 pada respons `/messenger/my-tasks`. | **Confirmed** |
| **API-DISC-12** | `GET /api/finance/invoices/:id` `parseInt` | Service mendukung `INV-...` & `ORD-...`, tetapi `financeController.getInvoiceById` memaksa `parseInt(req.params.id, 10)`. | `financeController.ts:67`, `financeService.ts` | Permintaan non-numerik langsung menjadi `NaN` -> `404 INVOICE_NOT_FOUND`. | **Confirmed** |
| **API-DISC-13** | Ekstensi `.heic` pada Input UI Upload | `OrderDocumentListSection.tsx:178` menyertakan `.heic/.HEIC` di `accept`, sedangkan `fileValidation.ts` hanya menerima PDF/JPEG/PNG/WEBP. | `OrderDocumentListSection.tsx:178`, `fileValidation.ts` | Pengguna bisa memilih file `.heic` lalu ditolak backend `400 INVALID_FILE_SIGNATURE`. | **Confirmed** |
| **API-DISC-14** | `MulterError` pada `POST /api/v1/public/orders` | Tidak seperti `documentRoutes.ts`, `publicRoutes.ts` tidak membungkus `upload.array("files", 12)` dengan callback error, dan `MulterError` tidak punya `statusCode`. | `publicRoutes.ts:77–82`, `documentRoutes.ts:28–43` | Upload >12 berkas atau >5MB pada endpoint publik mengembalikan HTTP `500` alih-alih `400 FILE_TOO_LARGE`. | **Confirmed** |
| **API-DISC-15** | `GET /api/employees/operational-lookup` vs `audit-logs` & `order-corrections` | Route ini tidak memakai `requirePermission` (hanya `requireRoles` atau bahkan `requireAuth` saja untuk `order-corrections`). | `employeeRoutes.ts:22`, `auditRoutes.ts:13`, `orderCorrectionRoutes.ts:16–23` | Perubahan izin granular modul pada `role_permissions` tidak memblokir route tersebut secara langsung di server. | **Confirmed** |
| **API-DISC-16** | `extractCustomerAuth` & `permissionController.details` | `extractCustomerAuth` tidak me-*re-query* `customer_accounts.status_akun` di DB; `permissionController.ts:81` menyertakan `error.details` di luar `errorHandler` meski `NODE_ENV=production`. | `publicController.ts:1598–1609`, `permissionController.ts:81–89` | Akun pelanggan yang baru dinonaktifkan tetap bisa memakai JWT hingga kedaluwarsa. | **Confirmed** |
| **API-DISC-17** | Hardcode ID Kurir di `messengerTaskAdapter` & `resolveError` | `resolveMessengerEmployeeId` memetakan `"budi"->"EMP-0004"`, `"andi"->"EMP-0005"` secara statis sebelum memanggil `/tasks/:taskType/reassign`, padahal backend memakai tabel `employees` dinamis. | `messengerTaskAdapter.ts:791–800,2275`, `orderService.ts:3316` | Kurir baru di luar daftar statis dapat gagal validasi sisi klien sebelum dikirim. | **Confirmed** |

### 3.2 Diskrepansi Spesifikasi Historis `documentation/openapi.yaml` vs Kode Aktual

Perbandingan mekanis seluruh blok jalur di `documentation/openapi.yaml` terhadap `server/src/app.ts` & `server/src/routes/*.ts` membuktikan spesifikasi OpenAPI tersebut **sudah usang (*stale*)**:

| Metrik Perbandingan | Jumlah | Rincian |
|---|---:|---|
| Klaim di `openapi.yaml` (`info.description` L7) | **148** | Menyebut *"148 canonical endpoints"*, tidak konsisten dengan isi file YAML sendiri. |
| Operasi aktual terdefinisi di `openapi.yaml` | **155** | Banyak masih berpola lama sebelum restrukturisasi API Order & Finance. |
| Endpoint kanonik aktual di kode backend | **183** | 3 *health* + 180 *router route* (+ **22** *alias mount* = **205** total terpasang). |
| **Cocok (`openapi.yaml` ∩ Kode Kanonik)** | **126** | Path & HTTP method cocok *(meski beberapa skema request/response tetap berbeda)*. |
| **Hanya di `openapi.yaml` (*Phantom / Stale*)** | **29** | **19 Order** (`GET /stats`, `vehicle-lookup`, `customers/lookup`, `check-duplicate`, `history`, `PATCH /status`, `/payment`, `/assign-messenger`, `/costs`, `/verify-costs`, `finalize-estimate`, `cashback`, `restore`, `unarchive`, `bulk-archive`, `bulk-status`, `POST/GET /:orderNo/corrections`, `cancel-with-refund`) + **10 Finance** (`GET /summary`, `POST /invoices`, `PUT /invoices/:id`, `POST /invoices/:id/payments`, `cashback/pay`, `refund`, `PUT /pengeluaran/:id`, `GET/POST /internal-transfers`, `internal-transfers/:id/reverse`). |
| **Hanya di Kode Kanonik (*Undocumented in YAML*)** | **57** | **27 Order** (`status-history`, `cost-revisions`, `verify`, `advance`, `rollback`, `DELETE /archive`, `verify-payment`, `cancel`, `request-correction`, `verify-cost`, `approve-documents`, `accept/decline/reassign`, serta seluruh sub-aksi `samsat/*`, `pickup/*`, `delivery/*`, `samsat-pickup/*`), **15 Finance** (`profit`, `invoices/:invoiceNo/payments`, `pay`, `cashback-history`, `cashback-payout`, `cashback-complete`, `complete`, `payments/:paymentId/void`, `cashback-payout/void`, `audit/void-history`, `PATCH kas-kantor/:id`, `PATCH kas-messenger/:id`, `cash-reconciliation`, 2 `transfer/*` `410`), **11 Public** (`wilayah`, `payment-methods`, `auth/*`, `customer/*`), **2 Users** (`customers*`), **1 Employee** (`operational-lookup`), **1 Pricing** (`POST /pricing/samsat`). |
| **Hanya di Mount Alias (*Undocumented*)** | **22** | `5` (`/api/audit/*`) + `17` (`/api/public/*`). |

Selain selisih *endpoint*, terdapat **8 ketidakcocokan kontrak skema** di `openapi.yaml`:
1. **`X-Public-Api-Key` (`L19–22, 4660`):** Mendefinisikan `securitySchemes.publicApiKey`, padahal tidak ada di kode dan tidak diizinkan CORS.
2. **`StandardErrorResponse` (`L33–41`):** Menulis `error: string`, padahal backend selalu mengirim objek `{ code, message, field?, retryAfterSeconds? }`.
3. **`StandardSuccessResponse` (`L24–32`):** Menghilangkan `message`, `timestamp`, `pagination`, dan memaksa `data: object` (banyak endpoint mengembalikan `Array` atau menghilangkan `data`).
4. **`POST /api/auth/login` (`L104–112`):** Menulis `email | username | identifier` & limit `20/15m`; kode mewajibkan `email` (`400` jika lain) & limit **10/1m**.
5. **`token_version` & `change-password` (`L155–165, 3949, 4017`):** Mengklaim ada mekanisme `token_version` dan payload `{ currentPassword, newPassword }`; kode **tidak punya `token_version`** dan `POST /api/auth/change-password` mewajibkan `{ oldPassword, newPassword, confirmPassword }` (min 8 char).
6. **`POST /api/v1/public/orders` (`L4712–4725`):** Menulis JSON `{ customerName, customerPhone, samsatId }` & limit `10/15m`; kode memakai `multipart/form-data` (atau JSON) dengan `customer`, `nomorHP`, `samsatAsalId`, serta limit **30/15m**.
7. **Public Tracking (`L4738–4781`):** Menulis param `orderNo` + `phone/nopol` & limit `30/5m`; kode **hanya** membaca query `nopol` (mengabaikan `phone`/`orderNo` di `/tracking`) dengan limit **60/1m**.
8. **Public General Rate Limit:** Menulis `60/min`; kode memakai **300/15m** (`publicGeneralRateLimiter`).

# Chapter 38: Phase E Assessment & Coverage Summary {#ch-38}

<div class="source-trace">Primary Source: docs/technical-documentation/38-PHASE-E-API-DOCUMENTATION-REPORT.md</div>


## 1. Ringkasan Cakupan Dokumen yang Dihasilkan

Phase E menghasilkan **8 dokumen baru** (`31`–`38`) serta memperbarui indeks `README.md` *(Master Index)* di `docs/technical-documentation/`:

| Dokumen | Fokus & Cakupan Konten |
|---|---|
| [31-API-DOCUMENTATION-OVERVIEW.md (Ch. 31)](#ch-31) | Arsitektur global API, *namespace*, *pipeline* middleware (`trust proxy` -> `securityHeaders` -> `cors` -> `json` -> `requestLogger` -> `/api/health*` -> `apiRateLimiter`), model JWT ganda, konvensi header, dan diagram *flowchart* pipeline. |
| [32-API-ENDPOINT-INVENTORY.md (Ch. 32)](#ch-32) | Katalog induk **183 *endpoint* kanonik** (3 *health* + 180 definisi *router*) dan **22 *endpoint* pada mount alias** (`/api/audit/*` & `/api/public/*`), lengkap dengan *middleware*, pemanggil Frontend, handler, & klasifikasi status. |
| [33-AUTH-AUTHORIZATION-MIDDLEWARE-API.md (Ch. 33)](#ch-33) | Detail lengkap `auth.ts`, `rateLimiter.ts`, `validation.ts` (12 validator), `/api/health*` (3), `/api/auth/*` (3), `/api/users/*` (11), `/api/employees/*` (7), `/api/permissions/*` (3), `/api/audit-logs` (5), & `/api/notifications/*` (4) + *Trace Table*. |
| [34-ORDER-MESSENGER-API.md (Ch. 34)](#ch-34) | Kontrak penuh 39 *endpoint* `/api/orders/*`, 3 `/api/order-corrections/*`, & 10 `/api/messenger/*`, kebijakan *zero free-text notes* kurir, kunci Stage 6 SVP, diagram *sequence*, & *Trace Table*. |
| [35-FINANCE-API.md (Ch. 35)](#ch-35) | Kontrak penuh 32 *endpoint* `/api/finance/*`, mekanisme OCC + Idempotency + Web Locks (`payoutCashback`), `verify-payment`, *void* SVP, status `410 TRANSFERS_DISABLED`, & *Trace Table*. |
| [36-MASTER-DATA-DOCUMENT-PUBLIC-API.md (Ch. 36)](#ch-36) | Kontrak 46 *endpoint* Master Data & Dokumen (`/api/pricing/*`, `/api/services/*`, `/api/estimation/*`, `/api/payment-methods/*`, `/api/wilayah/*`, `/api/samsat/offices/*`, `/api/documents/*`) + 17 *endpoint* Public API (`/api/v1/public/*`) + diagram & *Trace Table*. |
| [37-API-ERRORS-CONTRACTS-DISCREPANCIES.md (Ch. 37)](#ch-37) | Katalog status HTTP (`400`–`503`), sanitasi error (`errorHandler` & `actionErrorClassifier`), diagram alur error, **17 diskrepansi kode sumber**, dan audit selisih menyeluruh terhadap `documentation/openapi.yaml`. |
| [38-PHASE-E-API-DOCUMENTATION-REPORT.md (Ch. 38)](#ch-38) | Laporan penyelesaian Phase E *(dokumen ini)*. |

---

## 2. Statistik Terverifikasi Inventaris Endpoint

- **Total Endpoint Kanonik Terdefinisi:** **183** (`3` *health probes* langsung di `server/src/app.ts` + `180` definisi *route* pada 18 *router* di 17 berkas `server/src/routes/*.ts`).
- **Total Endpoint pada *Alias Mounts*:** **+22** (`5` di `/api/audit/*` + `17` di `/api/public/*`), sehingga terdapat **205 *endpoint* HTTP** yang aktif terpasang di Express runtime. *(Selain itu, terdapat 9 *path/method alias* internal di `orderRoutes`, `financeRoutes`, dan `pricingRoutes` yang sudah termasuk dalam angka 183 kanonik.)*
- **Endpoint Khusus:**
  - *Immutable Audit (`405 AUDIT_LOG_IMMUTABLE`):* **3** *route* kanonik (+3 alias).
  - *Disabled (`410 TRANSFERS_DISABLED`):* **2** *route* (`/api/finance/transfer/messenger-to-office`, `/office-to-messenger`).
  - *Optional Auth (`authenticateToken`):* **2** *route* (`GET /api/estimation/templates`, `GET /api/estimation/templates/:id`).
  - *Public API tanpa pemanggil SPA Internal:* **17** *route* kanonik (+17 alias).
- **Perbandingan terhadap `documentation/openapi.yaml`:**
  - YAML berisi **155** operasi (mengklaim 148).
  - **126** cocok path+method, **29** endpoint *phantom/stale* hanya ada di YAML, **57** endpoint kanonik (+**22** mount alias) tidak terdokumentasi di YAML, dan ditemukan **8 ketidakcocokan kontrak** (`X-Public-Api-Key`, `StandardErrorResponse`, `token_version`, field login/change-password, format multipart order publik, parameter tracking, dan angka *rate limit*).

---

## 3. Ringkasan Kepastian Bukti (*Confirmed* vs *Unknown*)

### 3.1 Temuan Kunci Berstatus *Confirmed*
1. **Tidak ada `financialOperationLimiter`:** Seluruh endpoint Finance hanya memakai global `apiRateLimiter`, bukan limiter khusus finance.
2. **Keberadaan `Idempotency-Key` & `X-Expected-Version` di Luar Whitelist CORS:** `app.ts:75` belum mencantumkan kedua header ini di `allowedHeaders` meskipun digunakan/dikirim oleh provider & controller.
3. **10 Bug Penanganan Error di `messengerTaskAdapter.ts`:** Memasukkan objek `ActionApiError` mentah (tanpa `.message`) saat gagal memanggil *endpoint* kurir.
4. **Ketidakseragaman *Error Envelope*:** `wilayahController.ts` (7 *route*), `paymentMethodController.ts:26` (`404`), dan `notificationController.ts:87–91` (`400`) membalas JSON tanpa objek `error` maupun `timestamp`.
5. **Fitur Backend yang Belum Tersambung UI:** `/api/order-corrections/*` (3), `POST /api/orders/:orderNo/request-correction`, `/api/wilayah/*` (3), serta laporan Finance server-side (`/laba-rugi`, `/pnl`, `/cash-reconciliation`, `/cashback-history`, `GET /invoices/:id`) dan seluruh 17 endpoint `/api/v1/public/*` tidak memiliki pemanggil di SPA `src/`.

### 3.2 Hal yang Tidak Dapat Diverifikasi Secara Statis (*Unknown / Out of Scope Phase E*)
1. **Konfigurasi Lingkungan Deployment & Reverse Proxy:** Nilai aktual variabel `.env` produksi/staging (`CORS_ORIGIN`, `TRUST_PROXY`, `RATE_LIMIT_API_MAX`, `MAX_FILE_SIZE_BYTES`, `TICKET_TTL_SECONDS`) serta apakah deployment menggunakan *same-origin reverse proxy* atau lintas-origin (yang menentukan apakah diskrepansi CORS `allowedHeaders` berdampak nyata saat runtime).
2. **Konsumsi Eksternal `/api/v1/public/*`:** Karena repo ini tidak memanggil `/api/v1/public/*` dari `src/`, klien portal web pelanggan eksternal berada di luar lingkup repositori yang diinspeksi.

---

## 4. Kepatuhan Batasan Proyek
- **Hanya mengubah dokumentasi target:** Perubahan hanya dilakukan pada `docs/technical-documentation/31`–`38` serta `README.md`.
- **Kode aplikasi & dokumentasi manual bersih:** `src/`, `server/`, `documentation/`, dan `docs/user-manual/` tidak disentuh sama sekali.
- **Tanpa *runtime/testing/DB access*:** Seluruh fakta API ditarik 100% dari inspeksi statis kode sumber TypeScript dan YAML.

---

## 5. Rekomendasi Fase Berikutnya (**Phase F — Authentication & Authorization**)
1. Menjadikan **Phase F — Authentication & Authorization** sebagai fokus lanjutan di roadmap, membedah implementasi internal JWT HS256, PBKDF2-SHA512, sinkronisasi klaim DB real-time di `requireAuth`, matriks `role_permissions` dinamis (34 modul & 8 stage), *bypass* `administrator`, proteksi `StageActionPermissions`, `extractCustomerAuth` portal pelanggan, dan analisis celah keamanan yang ditemukan di Phase E (ketiadaan `token_version`, ketidakkonsistenan `status_akun` pada token pelanggan, dan *route* tanpa `requirePermission` seperti `/operational-lookup`, `/audit-logs`, `/order-corrections`).
2. Menjadikan temuan **API-DISC-01 s.d. API-DISC-17** sebagai daftar referensi perbaikan ketika tim pengembangan melakukan sinkronisasi ulang kontrak API atau memperbarui `documentation/openapi.yaml`.
