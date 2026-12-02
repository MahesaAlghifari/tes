# 01 — Gambaran Arsitektur Sistem (*System Architecture Overview*)

> **Basis Bukti:** Disusun langsung dari inspeksi kode sumber pada `package.json`, `vite.config.ts`, `tsconfig.json`, `scripts/build-server.mjs`, `src/main.tsx`, `src/app/App.tsx`, `server/src/server.ts`, `server/src/app.ts`, `server/src/database/db.ts`, `server/src/storage/`, dan `deploy/`.

---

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

```mermaid
flowchart LR
    subgraph Users["Pengguna & Klien"]
        U_INT["Pengguna Internal (SVP, Admin, Finance, Messenger)"]
        U_WEB["Aplikasi Website Pelanggan Eksternal"]
    end

    subgraph Edge["Dev Proxy / Production Reverse Proxy"]
        PROXY["Vite Dev Proxy (:3000 -> :3001) / Nginx or Caddy (:443 -> :3001)"]
    end

    subgraph Frontend["Frontend SPA (src/)"]
        SPA["React Router SPA + App Shell / Messenger Workspace"]
        FE_STATE["Frontend Stores & Repositories + LiveSyncManager"]
        SPA --> FE_STATE
    end

    subgraph Backend["Backend REST API (server/src/)"]
        MW["Middleware (SecurityHeaders, CORS, Logger, RateLimiter, JWT/RBAC Auth)"]
        ROUTES["17 Express Routers (/api/* & /api/v1/public/*)"]
        CTRL_SVC["Controllers & Domain Services"]
        REPOS["SQLite Repositories & Storage Adapter"]
        MW --> ROUTES --> CTRL_SVC --> REPOS
    end

    subgraph Storage["Persistensi Lokal"]
        SQLITE[("SQLite Database (node:sqlite WAL)")]
        DISK[("Local Disk Storage (Uploads & Backups)")]
    end

    subgraph External["Tautan & Layanan Eksternal"]
        WA["WhatsApp Deep-Link (wa.me di Browser)"]
        GMAPS["Google Maps URL Link (Browser)"]
        RCLONE["Rclone Off-Site Backup (Skrip Opsional)"]
        SMTP_STUB["Status/Log SMTP (Tanpa Library Transport Email)"]
    end

    U_INT -->|"HTTPS / Browser"| PROXY
    U_WEB -->|"REST JSON / Multipart"| PROXY
    PROXY -->|"Static dist/ (Produksi)"| SPA
    FE_STATE -->|"/api/* (fetch + Bearer JWT)"| PROXY
    PROXY -->|"/api/*"| MW
    REPOS -->|"SQL Prepared Statements"| SQLITE
    REPOS -->|"Stream / Binary I/O"| DISK
    SPA -.->|"Client Link"| WA
    SPA -.->|"Client Link"| GMAPS
    CTRL_SVC -.->|"Diagnostic Log Only"| SMTP_STUB
    DISK -.->|"deploy/backup-offsite.sh"| RCLONE
```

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
