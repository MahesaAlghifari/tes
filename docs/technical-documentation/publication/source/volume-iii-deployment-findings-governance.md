<!-- PUB_META:
title: SUN89 Admin — Technical Reference Volume III
subtitle: Deployment, Persistence, Infrastructure Boundaries, Consolidated Audits & Master Registries
volume: Volume III — Deployment, Technical Findings & Governance
version: 1.0
date: 2026-11-20
audience: DevOps/SRE Engineers, Release Managers, Technical Maintainers, Engineering Leadership
baseline: docs/technical-documentation/55–70 (Phases H–I)
scope: Deployment topology, complete env var catalog, SQLite/storage persistence, backup/DR, proxy boundaries, DEP-DISC-01–24, Cross-Document Audit (XDOC-01–16), and complete Master Registries (104 discrepancies & 44 unknowns/limitations).
-->


# Frontmatter: Evidence Classification & Registry Preservation

This volume consolidates **Phase H (Deployment & Environment Architecture, `55`–`63`)** and **Phase I (Technical Consolidation & Cross-Document Audit, `64`–`70`)**.

> [!IMPORTANT]
> **5-Tier Evidence Standard & Zero-Omission Guarantee:** Every deployment observation separates *(1) Repository-Defined Configuration*, *(2) Documented Deployment Intent*, *(3) Source-Inferred Configuration*, *(4) Unknown Deployment Configuration*, and *(5) Unverifiable Actual Deployed Infrastructure*. Appendices A and B preserve **all 104 Phase D–H discrepancies** (`PD-01`–`09`, `API-DISC-01`–`17`, `SEC-01`–`24`, `BL-DISC-01`–`30`, `DEP-DISC-01`–`24`) and **all 44 consolidated unknowns & limitations** (`UNK-REG-01`–`32`, `INFRA-UNK-01`–`12`).

<!-- PART_OPENER: Part I: Deployment, Environment & Build Workflows (Phase H) -->

# Chapter 1: Deployment Architecture Overview {#ch-55}

<div class="source-trace">Primary Source: docs/technical-documentation/55-DEPLOYMENT-ARCHITECTURE-OVERVIEW.md</div>


## 1. Tujuan & Klasifikasi Evidensi Infrastruktur

Dokumen ini merangkum keseluruhan arsitektur *deployment* Admin SUN89 berdasarkan artefak yang tersedia di repositori. Karena infrastruktur terpasang (*live host*, DNS, *systemd state*, berkas `.env` aktual, maupun penyimpanan cloud *off-site*) berada di luar repositori kode, seluruh fakta dalam Phase H dipisahkan secara ketat ke dalam lima kategori:

| Kategori Klasifikasi | Definisi Operasional | Contoh Representatif di Repositori |
| --- | --- | --- |
| **1. Repository-Defined Configuration** | Konfigurasi, skrip, unit layanan, atau aturan yang didefinisikan langsung dalam kode sumber maupun direktori `deploy/` dan `scripts/`. | `deploy/admin-sun89.service`, `deploy/nginx/admin-sun89.conf`, `deploy/caddy/Caddyfile`, `server/src/config/env.ts` |
| **2. Documented Deployment Intent** | Niat arsitektural, panduan prosedur, atau klaim topologi yang tertulis pada `docs/` dan komentar template, yang tidak selalu identik dengan skrip `deploy/`. | `docs/deployment.md`, `docs/production-runbook.md`, `deploy/.env.production.template` |
| **3. Source-Inferred Configuration** | Perilaku atau asumsi *runtime* yang terbentuk secara implisit oleh kode (misalnya fallback, port default, pemuatan `.env`, atau penyajian SPA di Express). | `server/src/app.ts#L168-L187`, `server/src/server.ts#L10-L52`, `src/app/config/appConfig.ts#L6-L19` |
| **4. Unknown Deployment Configuration** | Komponen pendukung yang dirujuk oleh dokumentasi/komentar tetapi definisi otomasi atau pengendalinya tidak ada di repositori (`cron`, *systemd timer*, CI/CD, DNS/SSL aktual). | Penjadwal `cron` harian untuk `backup-offsite.sh`, integrasi *rclone remote*, sertifikat TLS aktual (`INFRA-UNK-01` s.d. `INFRA-UNK-12`) |
| **5. Unverifiable Actual Deployed Infrastructure** | Keadaan host produksi/staging aktual yang tidak dapat diverifikasi dari inspeksi statis repositori. | Spesifikasi VPS/VM, status proses aktif, isi berkas `.env` produksi, ukuran disk & *uptime* (`INFRA-UNK-01` s.d. `INFRA-UNK-10`) |

---

## 2. Profil Sistem & Abstraksi *Deployment*

Berdasarkan `package.json#L1-L33` dan `server/src/server.ts#L1-L54`, Admin SUN89 didesain sebagai **aplikasi host tunggal (*single-server deployment*)** berbasis Node.js `>=22.0.0` (memanfaatkan modul bawaan `node:sqlite` dan `process.loadEnvFile()`):

- **Tidak ditemukan artefak kontainerisasi atau CI/CD di repositori:** Tidak ada `Dockerfile`, `docker-compose.yml` / `docker-compose.yaml`, `Procfile`, maupun `.github/workflows/*` di dalam repositori.
- **Tidak ditemukan orkestrasi multi-node / *clustering*:** Proses backend berjalan sebagai instance tunggal Express (`app.listen(CONFIG.PORT)`), menggunakan penyimpanan lokal SQLite WAL dan sistem berkas lokal, serta menyimpan *document access ticket* di memori lokal proses (`server/src/services/documentTicketService.ts`).
- **Paket Manager Ganda di Repositori:** Repositori memiliki `package-lock.json` dan `bun.lock`, namun skrip rilis & deploy (`deploy/deploy.sh`, `scripts/package-release.ts`) mengasumsikan `npm ci --omit=dev` dan `package-lock.json`.

---

## 3. Arsitektur *Deployment* Keseluruhan

Repositori mendefinisikan tiga jalur arsitektur *deployment*/*eksekusi*:
1. **Topologi Produksi Terpaket (*Repository-Defined*):** Reverse proxy (Nginx atau Caddy pada `:80/:443`) menyajikan bundel statis SPA dari `/opt/admin-sun89/current/dist`, memblokir akses publik ke `/uploads*` (`404`), dan meneruskan `/api/*` ke backend Express di `127.0.0.1:3001` yang disupervisi oleh `systemd` (`deploy/admin-sun89.service`).
2. **Topologi Monolitik Alternatif (*Source-Inferred*):** Jika `NODE_ENV=production`, `SERVE_ADMIN_SPA !== "false"`, dan `dist/index.html` tersedia, Express sendiri dapat menyajikan `dist/` dan *fallback* SPA secara langsung dari `server/src/app.ts#L168-L187`.
3. **Topologi Pengembangan & Staging Terisolasi (*Repository-Defined*):** Dikelola oleh `scripts/dev-orchestrator.cjs` (`:3000` -> `:3001`) dan `scripts/staging-orchestrator.cjs` (`:3100` -> `:3101` dengan direktori sementara `os.tmpdir()` dan `SUN89_STAGING_MODE=1`).

<!-- DIAGRAM: D-55-01 | Arsitektur *Deployment* Keseluruhan (Source: 55-DEPLOYMENT-ARCHITECTURE-OVERVIEW.md) -->


---

## 4. Topologi *Runtime* yang Dapat Dibuktikan

Diagram berikut menggambarkan komponen proses aktual yang berjalan di berbagai mode yang dapat dibuktikan dari kode sumber:

<!-- DIAGRAM: D-55-02 | Topologi *Runtime* yang Dapat Dibuktikan (Source: 55-DEPLOYMENT-ARCHITECTURE-OVERVIEW.md) -->


### Matriks Mode Eksekusi

| Mode | Titik Masuk / Perintah | Port Web / API | Basis Data & Storage | Isolasi |
| --- | --- | --- | --- | --- |
| **Production (Systemd)** | `deploy/admin-sun89.service` atau `npm run server:prod` | Proxy `:443` -> Express `:3001` | `DB_PATH`, `UPLOAD_DIR`, `BACKUP_DIR` (target `/opt/admin-sun89/shared/`) | `EnvironmentFile`, *sandboxing systemd* (`ProtectSystem=full`, `ProtectHome=true`) |
| **Development (`dev:all`)** | `node scripts/dev-orchestrator.cjs` | Vite `:3000` -> Express `:3001` | Default `server/data/database.sqlite`, `server/uploads` | `ALLOW_OPERATIONAL_WRITE=true` disuntikkan oleh orchestrator |
| **Staging Terisolasi** | `node scripts/staging-orchestrator.cjs` | Vite `:3100` -> Express `:3101` | `os.tmpdir()/sun89_manual_staging/*` | **Fail-closed** oleh `env.ts` & `db.ts`: menolak `:memory:`, port `3000/3001`, dan direktori operasional |
| **Sandbox Server** | `node scripts/run-sandbox-server.cjs` | `:3001` (atau `PORT`) | `os.tmpdir()` | Terisolasi untuk uji E2E / verifikasi |
| **Automated Test** | `npm test` (`run-test-isolated.cjs`) | Tanpa port tetap / per tes | `os.tmpdir()` | `db.ts` menolak eksekusi jika `DB_PATH` menunjuk ke DB operasional |

---

## 5. Hubungan *Deployment* Frontend dan Backend

Frontend (`src/` -> `dist/`) dan Backend (`server/src/` atau `dist-server/server.mjs`) memiliki kopling erat secara topologi *same-origin*, tetapi dipaketkan dengan batas terpisah:

<!-- DIAGRAM: D-55-03 | Hubungan *Deployment* Frontend dan Backend (Source: 55-DEPLOYMENT-ARCHITECTURE-OVERVIEW.md) -->


1. **Resolusi URL API di Frontend (`src/app/config/appConfig.ts#L6-L19`):**
   - Di browser tanpa `VITE_API_BASE_URL`, frontend selalu menggunakan path relatif `"/api"` agar mengikuti skema *same-origin* di balik reverse proxy (Nginx/Caddy/Vite proxy) maupun saat dilayani langsung oleh Express.
   - Di lingkungan Node.js/CLI/Test (`typeof window === "undefined"`), resolusi beralih ke `process.env.API_BASE_URL` atau fallback `"http://localhost:3001/api"`.
2. **Dampak ke Cookie/Auth/CORS:**
   - Autentikasi admin menggunakan `Authorization: Bearer <token>` (JWT HS256), sedangkan permintaan lintas origin (seperti Public Customer API dari website eksternal `sun89birojasa.com`) dikendalikan oleh `CORS_ORIGIN` di `server/src/app.ts#L62-L77`.
   - Layanan *preview* dokumen inline menggunakan iframe/redirect dengan header `Content-Security-Policy: frame-ancestors` yang bersumber dari `CONFIG.getAllowedOrigins()` (`server/src/controllers/documentController.ts#L249`).
3. **Sisi Monolitik Express vs Proxy Terpisah:**
   - Konfigurasi produksi di `deploy/` menempatkan **Nginx/Caddy** sebagai penyaji utama `dist/` dengan cache aset 1 tahun (`/assets/`) dan membatasi Express hanya menerima `/api/*`.
   - Meskipun demikian, Express tetap memiliki blok fallback penyajian statis `dist/` di `server/src/app.ts#L168-L187` kecuali `SERVE_ADMIN_SPA="false"`.

---

## 6. Peta Dokumen Phase H

Seluruh rincian teknis *deployment* dan konfigurasi lingkungan dijabarkan pada dokumen-dokumen berikut:

- [56-ENVIRONMENT-CONFIGURATION-ARCHITECTURE.md (Ch. 2)](#ch-56) — Pemuatan `.env`, perbandingan mode, katalog lengkap seluruh variabel `process.env.*` & `import.meta.env.*`, serta celah validasi.
- [57-BUILD-DEPLOYMENT-WORKFLOW.md (Ch. 3)](#ch-57) — Proses *build* Vite & esbuild, pengemasan `releases/<version>/`, `deploy.sh`, orkestrator, dan utilitas kesehatan/*smoke test*.
- [58-DATABASE-DEPLOYMENT-PERSISTENCE.md (Ch. 4)](#ch-58) — Persistensi SQLite WAL, konfigurasi *PRAGMA*, *safety guards*, *auto-schema/seed* di startup, migrasi manual vs *unwired*, serta siklus *shutdown*.
- [59-FILE-STORAGE-DOCUMENT-PERSISTENCE.md (Ch. 5)](#ch-59) — Penyimpanan disk `LocalDiskDocumentStorage`, pola tulis non-atomik, *orphan files*, `file_deletion_jobs`, tiket akses *in-memory*, dan batas ukuran file.
- [60-BACKUP-DISASTER-RECOVERY-ARCHITECTURE.md (Ch. 6)](#ch-60) — Alur backup `VACUUM INTO`, `backup-offsite.sh`, keterbatasan `verify-dr.ts`, absennya skrip restore CLI & cron terotomasi.
- [61-NETWORK-PROXY-INFRASTRUCTURE-BOUNDARIES.md (Ch. 7)](#ch-61) — Nginx vs Caddy vs Express, batas keamanan jaringan, `TRUST_PROXY`, CORS, *rate limiting*, header keamanan hilang/ganda, serta dependensi terhadap temuan Phase F.
- [62-DEPLOYMENT-CONFIGURATION-OPERATIONAL-DISCREPANCIES.md (Ch. 8)](#ch-62) — Katalog formal **24 diskrepansi (`DEP-DISC-01` s.d. `DEP-DISC-24`)** dan **12 hal yang belum terverifikasi (`INFRA-UNK-01` s.d. `INFRA-UNK-12`)**.
- [63-PHASE-H-DEPLOYMENT-ENVIRONMENT-REPORT.md (Ch. 9)](#ch-63) — Laporan penyelesaian Phase H, statistik cakupan, verifikasi kepatuhan, dan rekomendasi lanjutan untuk Phase I.

# Chapter 2: Environment Configuration Architecture & Variable Catalog {#ch-56}

<div class="source-trace">Primary Source: docs/technical-documentation/56-ENVIRONMENT-CONFIGURATION-ARCHITECTURE.md</div>


## 1. Mekanisme Pemuatan Konfigurasi & Resolusi Path

Konfigurasi inti backend berpusat pada `server/src/config/env.ts`, yang mengeksekusi `loadEnvironmentFile()` dan `CONFIG.validate()` secara otomatis pada saat modul diimpor (*import side-effect* pada baris `159` dan `356`).

### 1.1 Resolusi `PROJECT_ROOT` & Path (`env.ts:14-29, 161-177`)
- `DEFAULT_PROJECT_ROOT` memindai berturut-turut dari lokasi modul (`../../..` untuk layout `server/src/config/`, `..` untuk layout *bundled* `dist-server/`, lalu `process.cwd()`) untuk mencari direktori yang memiliki `package.json`.
- `PROJECT_ROOT` dapat ditimpa melalui `process.env.APP_ROOT`.
- `resolveConfigPath(configuredPath, defaultRelative)` memperluas prefiks `~`, `~/`, `~\`, `$HOME`, `$HOME/`, dan `$HOME\` menggunakan `process.env.HOME || os.homedir()`, lalu menyelesaikannya sebagai path absolut terhadap `PROJECT_ROOT`.

### 1.2 Prioritas `loadEnvironmentFile()` (`env.ts:99-159`)
Backend menggunakan API bawaan Node 22 `process.loadEnvFile(path)` tanpa pustaka eksternal `dotenv`:

<!-- DIAGRAM: D-56-01 | Prioritas `loadEnvironmentFile()` (`env.ts:99-159`) (Source: 56-ENVIRONMENT-CONFIGURATION-ARCHITECTURE.md) -->


> [!IMPORTANT]
> Ketika layanan produksi dijalankan melalui `deploy/admin-sun89.service#L11`, `systemd` menyuntikkan variabel melalui `EnvironmentFile=/opt/admin-sun89/shared/.env` sebelum proses Node dijalankan. Namun, jika terdapat `.env` liar di direktori rilis (`/opt/admin-sun89/current/.env`), `loadEnvironmentFile()` tetap akan membacanya karena `SUN89_SKIP_DOTENV` tidak diset oleh unit `systemd`.

---

## 2. Perbandingan Lingkungan (`development`, `production`, `test`, `staging`)

| Aspek Konfigurasi | `development` (Default) | `production` | `test` | `SUN89_STAGING_MODE=1` (Overlay) |
| --- | --- | --- | --- | --- |
| **Aktivasi** | `NODE_ENV=development`, kosong, atau nilai tak dikenal lainnya (`env.ts:309`). | `NODE_ENV=production` (diwajibkan juga oleh `scripts/start-production.cjs:24`). | `NODE_ENV=test` (diset `run-test-isolated.cjs:259` + `SUN89_TEST_ISOLATED=1`). | `SUN89_STAGING_MODE=1` (`staging-orchestrator.cjs` memakai `NODE_ENV=development` + `SUN89_SKIP_DOTENV=1`). |
| **Pemuatan `.env`** | Aktif (`ENV_FILE` -> `.env` -> `server/.env`). | Aktif (`EnvironmentFile` systemd + `ENV_FILE` -> `.env` -> `server/.env`). | Aktif kecuali `SUN89_SKIP_DOTENV=1`. | **Dinonaktifkan** kecuali `ENV_FILE` / `STAGING_ENV_FILE` diset eksplisit (`env.ts:129`). |
| **`JWT_SECRET`** | Fallback ke `DEFAULT_DEV_JWT` (`env.ts:179,318`). | **Wajib** (`>= 32` karakter, tidak boleh placeholder/lemah, `>= 8` karakter unik) (`env.ts:227-247`). | Fallback ke `DEFAULT_DEV_JWT`. | Mengikuti `NODE_ENV` (`development` di `staging-orchestrator.cjs`). |
| **`CORS_ORIGIN`** | `DEFAULT_DEV_CORS_ORIGINS` (`localhost:3000/5173/8443`, `127.0.0.1:*`, `sun89birojasa.com`) (`env.ts:311-312`). | **Wajib**, daftar origin terpisah koma; wildcard `*` ditolak (`env.ts:250-261`). | Sama dengan `development`. | Diset eksplisit oleh `staging-orchestrator.cjs:276` ke origin staging Web port. |
| **Database & Dir Storage** | Default ke `server/data/database.sqlite`, `server/uploads`, `server/backups`. | Default sama jika tidak ditimpa di `.env` (target produksi: `/opt/admin-sun89/shared/*`). | `db.ts:162-172` menolak jika `DB_PATH` menunjuk DB operasional. | **Fail-closed:** default kosong (`""`), wajib diset eksplisit, dilarang `:memory:` / `file:`, dan wajib di luar `server/{data,uploads,backups}` (`env.ts:291-305`). |
| **`TRUST_PROXY`** | `"1"` (`env.ts:333`). | `"false"` (`env.ts:333`) — wajib diset `"1"` di balik Nginx/Caddy. | `"1"`. | `"1"`. |
| **`RATE_LIMIT_API_MAX`** | `5000` / jendela (`env.ts:336`). | `3000` / jendela (`env.ts:336`). | `5000` (endpoint dengan `skipInTests: true` dilewati di `rateLimiter.ts:78`). | `5000`. |
| **Perilaku Middleware & Seed** | HTTP log aktif; error handler menampilkan pesan asli & `details`; HSTS mati; tidak melayani `dist/`; dev seed pakai password default (`admin123`, dll.). | HTTP log aktif; HSTS aktif jika HTTPS/forwarded-https; error 5xx & path disamarkan (`server/src/middleware/errorHandler.ts`); melayani `dist/` jika `SERVE_ADMIN_SPA!=="false"`; seed pakai password random 16B & `console.warn`. | HTTP log nonaktif (`logger.ts:46`); sebagian rate limit dilewati; DI `deps` di `financeService.ts:53` diizinkan. | UI Vite mengaktifkan `?theme=light\|dark` & `?demoDrafts=1` via `VITE_STAGING_MODE=1`; populasi `stagingInit.ts`. |

---

## 3. Katalog Lengkap Variabel Lingkungan (*Exhaustive Catalog*)

### 3.1 Variabel Inti Backend (`server/src/config/env.ts`)

| Variabel | Komponen | Status | Default (Source) | Aturan Validasi | Sensitif | Referensi Penggunaan |
| --- | --- | --- | --- | --- | --- | --- |
| `NODE_ENV` | Backend (`env.ts` & langsung) | Opsional (Disarankan Prod) | `"development"` (juga fallback diam-diam nilai invalid) | `validateEnv`: `'development'\|'production'\|'test'` (*dead code* via `CONFIG.validate()`) | Tidak | `env.ts:210-217,308-316`; langsung: `db.ts:163`, `seed.ts:20`, `logger.ts:46`, `rateLimiter.ts:78`, `financeService.ts:53`, `start-production.cjs:24` |
| `PORT` | Backend & Vite | Opsional | `"3001"` (Backend) / `"3000"` (Vite fallback) | Bilangan `1..65535` (`env.ts:220-223`) | Tidak | `env.ts:315`, `server.ts:18`, `vite.config.ts:22`, `monitor-health.ts:15`, orkestrator |
| `JWT_SECRET` | Backend | **Wajib di Prod** / Opsional di Dev | `""` (Prod) / `DEFAULT_DEV_JWT` (Dev/Test) | Di Prod: non-kosong, `!= DEFAULT_DEV_JWT`, `len >= 32`, bukan placeholder/weak substring, `>= 8` karakter unik (`env.ts:227-247`) | **Ya (Rahasia)** | `env.ts:179-190,227-247,318`, `crypto.ts:112,134`, `verify-production-runtime.cjs` |
| `DB_PATH` | Backend & Skrip | **Wajib di Staging** / Opsional lainnya | `""` (Staging) / `server/data/database.sqlite` | String non-kosong; di Staging: non-kosong, bukan `:memory:`/`file:`, di luar dir operasional (`env.ts:282-302`) | Path Internal | `env.ts:320-322`, `db.ts:153,202`, `backupRestore.ts:91`, `verify-dr.ts:13`, `monitor-health.ts:93` |
| `CORS_ORIGIN` | Backend | **Wajib di Prod** / Opsional lainnya | `""` (Prod) / `DEFAULT_DEV_CORS_ORIGINS` | Di Prod: daftar origin non-kosong, `*` dilarang (`env.ts:250-261`) | Tidak | `env.ts:311-312,324,342-345`, `app.ts:62-72`, `documentController.ts:249` |
| `UPLOAD_DIR` | Backend | **Wajib di Staging** / Opsional lainnya | `""` (Staging) / `server/uploads` | String non-kosong + *Staging isolation guard* (`env.ts:277-303`) | Path Internal | `env.ts:325-327`, `app.ts:122-125`, `localDiskDocumentStorage.ts:20`, `backupRestore.ts:117` |
| `BACKUP_DIR` | Backend | **Wajib di Staging** / Opsional lainnya | `""` (Staging) / `server/backups` | String non-kosong + *Staging isolation guard* (`env.ts:287-304`) | Path Internal | `env.ts:328-330`, `backupRestore.ts:44,110`, `monitor-health.ts:118` |
| `MAX_FILE_SIZE_BYTES` | Backend | Opsional | `5242880` (5 MB) | `> 0` dan `<= 52428800` (50 MB) (`env.ts:265-268`) | Tidak | `env.ts:331`, `documentRoutes.ts:31,54`, `publicRoutes.ts:46`, `fileValidation.ts:429` |
| `TRUST_PROXY` | Backend | Opsional | `"false"` (Prod) / `"1"` (Dev/Test) | **Tidak divalidasi** di `validateEnv` | Tidak | `env.ts:333`, `app.ts:52-56`, `verify-production-runtime.cjs` |
| `TICKET_TTL_SECONDS` | Backend | Opsional | `60` | Bilangan `10..300` (`env.ts:271-274`) | Tidak | `env.ts:334`, `documentTicketService.ts:36` |
| `RATE_LIMIT_LOGIN_MAX` | Backend | Opsional | `10` | **Tidak divalidasi** | Tidak | `env.ts:335`, `rateLimiter.ts:118` |
| `RATE_LIMIT_API_MAX` | Backend | Opsional | `3000` (Prod) / `5000` (Dev/Test) | **Tidak divalidasi** | Tidak | `env.ts:336`, `rateLimiter.ts:129` |
| `RATE_LIMIT_UPLOAD_MAX` | Backend | Opsional | `30` | **Tidak divalidasi** | Tidak | `env.ts:337`, `rateLimiter.ts:141` |
| `APP_ROOT` | Backend | Opsional | `DEFAULT_PROJECT_ROOT` | Tidak divalidasi | Path Internal | `env.ts:29` |
| `ENV_FILE` | Backend | Opsional | `undefined` | Harus eksis & valid saat parsing (`env.ts:113-125`) | Path Internal | `env.ts:113-125`, `staging-orchestrator.cjs:281` |
| `SUN89_STAGING_MODE` | Backend & Vite | Opsional | Tidak diset (`false`) | Dicek `=== "1"` | Tidak | `env.ts:32`, `db.ts:157,203`, `stagingInit.ts:23`, `vite.config.ts:20` |
| `SUN89_SKIP_DOTENV` | Backend | Opsional | Tidak diset | Dicek `=== "1"` | Tidak | `env.ts:129`, `staging-orchestrator.cjs:278` |
| `HOME` | Backend | Opsional | `os.homedir()` | Tidak divalidasi (ekspansi `~` / `$HOME`) | Path Internal | `env.ts:166` |

### 3.2 Variabel Backend yang Dibaca Langsung (`process.env.*` di Luar `env.ts`)

| Variabel | Lokasi Baca | Default Aktual | Validasi | Sensitif | Fungsi |
| --- | --- | --- | --- | --- | --- |
| `SERVE_ADMIN_SPA` | `server/src/app.ts#L173` | Aktif di Prod (`!== "false"`) | Tidak ada | Tidak | Menonaktifkan penyajian `dist/` dari Express jika diset `"false"`. |
| `LOG_FORMAT` | `server/src/middleware/logger.ts#L48` | Teks biasa | Tidak ada | Tidak | Mengubah format HTTP log menjadi JSON terstruktur jika `"json"`. |
| `ALLOW_OPERATIONAL_WRITE` | `server/src/database/db.ts#L121` | Tidak diset (`false`) | Dicek `=== "true"` | Tidak | Mengizinkan skrip/proses CLI menulis ke DB operasional default. |
| `SUN89_SERVER_RUNNING` | `server/src/database/db.ts#L122`, `server/src/utils/transactionResetService.ts#L314` | Tidak diset (`false`) | Dicek `=== "true"` | Tidak | Penanda proses server orkestrator; memengaruhi *operational guard*. |
| `SUN89_TEST_ISOLATED` | `server/src/database/db.ts#L164` | Tidak diset (`false`) | Dicek `=== "1"` | Tidak | Mengaktifkan penjagaan isolasi tes terhadap DB operasional. |
| `SMTP_HOST`, `SMTP_PORT`, `SMTP_USER`, `SMTP_PASS`, `SMTP_FROM`, `EMAIL_FROM` | `server/src/services/notificationConfigService.ts#L30-L34` | `null` (Port `587` jika host/user/pass ada) | `Boolean(host && user && pass)`, `parseInt` port | **Ya (`SMTP_USER`, `SMTP_PASS`)** | Mengevaluasi status `"ONLINE"`/`"OFFLINE"` di panel notifikasi (**catatan:** belum terhubung ke *mail transport* aktual). |
| `INITIAL_ADMIN_PASSWORD`, `INITIAL_FINANCE_PASSWORD`, `INITIAL_MESSENGER_PASSWORD` | `server/src/database/seed.ts#L16-L60` | Prod: `randomBytes(16)` (`base64url`); Dev: `admin123` / `finance123` / `messenger123` | Tidak ada | **Ya (Rahasia)** | Password seed awal saat tabel `users` masih kosong. |
| `INITIAL_SVP_EMAIL`, `INITIAL_ADMIN_EMAIL`, `INITIAL_FINANCE_EMAIL`, `INITIAL_MESSENGER1_EMAIL`, `INITIAL_MESSENGER2_EMAIL`, `INITIAL_MESSENGER_EMAIL` | `server/src/database/seed.ts#L64-L99` | `svp@birojasa.com`, `admin@birojasa.com`, dll. | Tidak ada | Tidak | Alamat email seed awal saat tabel `users` masih kosong. |

### 3.3 Variabel Frontend, Vite, Skrip & `deploy/`

| Variabel | Komponen / Skrip | Default | Validasi | Sensitif | Referensi |
| --- | --- | --- | --- | --- | --- |
| `VITE_API_BASE_URL` | Frontend (`import.meta.env`) | Browser: `"/api"`; Node: `API_BASE_URL` | Tidak ada | Tidak | `src/app/config/appConfig.ts#L7-L8` |
| `VITE_STAGING_MODE` | Frontend (`import.meta.env`) | Tidak diset | Dicek `=== "1"` | Tidak | `ThemeProvider.tsx:17`, `DataPenjualan.tsx:135`, `FinanceAddPage.tsx:740` |
| `VITE_STAGING_DEFAULT_THEME` | Frontend (`import.meta.env`) | Tidak diset | Dicek `"light" \| "dark"` | Tidak | `ThemeProvider.tsx:18,40-42` |
| `VITE_DEV_PORT` | `vite.config.ts#L22-L32` | `PORT` -> `3000` (Wajib di staging) | Integer `1..65535`; staging dilarang `3000/3001` | Tidak | `vite.config.ts:22-32,52`, `staging-orchestrator.cjs:359` |
| `VITE_API_PROXY_TARGET` | `vite.config.ts#L34-L56` | `http://localhost:3001` (Wajib di staging) | URL `http:`/`https:`; staging dilarang port `3000/3001` | Tidak | `vite.config.ts:34-56`, `staging-orchestrator.cjs:360` |
| `API_BASE_URL` | Frontend Node/CLI fallback | `http://localhost:3001/api` | Tidak ada | Tidak | `src/app/config/appConfig.ts:15-16` |
| `AUTH_TOKEN` | Frontend Stores & API Providers (Node/Test) | Tidak diset | Tidak ada | **Ya (JWT)** | `estimationStore.ts:142`, `financeStore.ts:204`, `apiOrderProvider.ts:325`, dll. |
| `SUN89_STAGING_DIR`, `STAGING_DB_PATH`, `STAGING_UPLOAD_DIR`, `STAGING_BACKUP_DIR`, `STAGING_WEB_PORT`, `STAGING_API_PORT`, `STAGING_ENV_FILE` | `scripts/staging-orchestrator.cjs` | `<tmpdir>/sun89_manual_staging`, port `3100`/`3101` | `assertSafeStagingPath`, port `1024..65535` `!= 3000/3001` | Path Internal | `staging-orchestrator.cjs:208-285` |
| `TARGET_DB_PATH` | `scripts/reconcile-invoices.ts` | `server/data/database.sqlite` | Tidak ada | Path Internal | `reconcile-invoices.ts:17-18` |
| `OFFSITE_RCLONE_REMOTE` | `deploy/backup-offsite.sh#L14` | `sun89-cloud-backup:admin-sun89-backups` | Tidak ada | Tidak | `backup-offsite.sh:14,54-59` |
| `BACKUP_ENCRYPTION_KEY` | `deploy/backup-offsite.sh#L15` | `""` (enkripsi dilewati jika kosong) | Cek `-n` | **Ya (Rahasia)** | `backup-offsite.sh:15,44-46` |
| `VITE_APP_DATA_PROVIDER`, `SUN89_DEV_ORCHESTRATED` | Orkestrator (`dev`/`staging`) | `"api"`, `"true"` | Tidak ada | Tidak | **Tidak pernah dibaca oleh kode (`DEP-DISC-09`)** |
| `RATE_LIMIT_WINDOW_MS`, `RATE_LIMIT_MAX_REQUESTS`, `AUTH_RATE_LIMIT_MAX_REQUESTS`, `UPLOAD_RATE_LIMIT_MAX_REQUESTS` | `deploy/.env.production.template#L40-L43` | `60000`, `3000`, `10`, `30` | Tidak ada | Tidak | **Variabel alias lama yang tidak pernah dibaca (`DEP-DISC-09`)** |

---

## 4. Celah Validasi & Perilaku Konfigurasi Penting

1. **Coercion Diam-Diam `NODE_ENV` (*Silent Coercion*, `DEP-DISC-07`):**
   - Di `server/src/config/env.ts#L308-L309`, nilai `process.env.NODE_ENV` selain `"production"` dan `"test"` (misalnya `"staging"` atau salah ketik `"prod"`) langsung diubah menjadi `normalizedNodeEnv = "development"`.
   - Karena `CONFIG.validate()` memanggil `validateEnv(this)` di baris `351`, blok penolakan `FATAL CONFIGURATION: Unrecognized NODE_ENV` di baris `210-216` **tidak pernah terjangkau**. Akibatnya, mode jatuh ke konfigurasi development (`DEFAULT_DEV_JWT`, `DEFAULT_DEV_CORS_ORIGINS`, `TRUST_PROXY="1"`).
   - Sementara itu, lima berkas lain (`db.ts:163`, `seed.ts:20`, `logger.ts:46`, `rateLimiter.ts:78`, `financeService.ts:53`) membaca `process.env.NODE_ENV` langsung alih-alih `CONFIG.NODE_ENV`.
2. **Parsing Angka `parseInt` vs `Number()`:**
   - Validasi di `validateEnv()` memakai `Number(...)` terhadap hasil `CONFIG` yang sudah di-`parseInt(..., 10)` di baris `315, 331, 334-337`. Input dengan akhiran tidak valid (seperti `"3001abc"`) lolos sebagai angka `3001`.
3. **Parameter Tidak Tervalidasi (`DEP-DISC-08`):**
   - `TRUST_PROXY`, `RATE_LIMIT_LOGIN_MAX`, `RATE_LIMIT_API_MAX`, dan `RATE_LIMIT_UPLOAD_MAX` tidak memiliki pemeriksaan di `validateEnv()`. Nilai `NaN` atau nol pada batas *rate limiter* diterima tanpa error startup.
4. **Ketidakpastian Nilai Produksi Aktual (`INFRA-UNK-03`):**
   - Apakah administrator di server produksi benar-benar menetapkan `TRUST_PROXY=1`, `DB_PATH`, `UPLOAD_DIR`, `BACKUP_DIR`, `JWT_SECRET`, dan `CORS_ORIGIN` yang sesuai pada `/opt/admin-sun89/shared/.env` adalah **tidak dapat diverifikasi** secara statis dari repositori.

# Chapter 3: Build, Packaging & Deployment Workflow {#ch-57}

<div class="source-trace">Primary Source: docs/technical-documentation/57-BUILD-DEPLOYMENT-WORKFLOW.md</div>


## 1. Alur *Build* & Pengemasan Artefak

Berdasarkan `package.json#L10-L33`, `vite.config.ts`, `scripts/build-server.mjs`, dan `scripts/package-release.ts`, proses build terbagi ke dalam dua jalur terpisah antara bundel eksekusi dan paket rilis:

<!-- DIAGRAM: D-57-01 | Alur *Build* & Pengemasan Artefak (Source: 57-BUILD-DEPLOYMENT-WORKFLOW.md) -->


### 1.1 *Build* Frontend (`build:client`)
- Dieksekusi via `node -r ./scripts/patch-realpath.cjs ./node_modules/vite/bin/vite.js build` (`patch-realpath.cjs` melakukan *monkey-patch* kompatibilitas `fs.realpathSync` lingkungan Windows/symlink tertentu).
- Konfigurasi Vite (`vite.config.ts:72-109`):
  - Plugin: `figmaAssetResolver()` (memetakan impor `figma:asset/*` ke `src/assets/*`), `@vitejs/plugin-react`, dan `@tailwindcss/vite`.
  - Pemisahan *chunk* (`manualChunks`): `vendor-charts` (`recharts`, `d3-*`), `vendor-motion` (`motion`), dan `vendor-react` (`react`, `react-dom`, `react-router`).
  - Menghasilkan artefak statis di `dist/`.
  - **Catatan dependensi (`DEP-DISC-05`):** Paket build (`vite`, `@vitejs/plugin-react`, `tailwindcss`, `@tailwindcss/vite`) terdaftar pada `dependencies` di `package.json`, bukan `devDependencies`.

### 1.2 *Build* Backend (`build:server`) vs Eksekusi Sumber (`tsx`)
- `scripts/build-server.mjs` menggunakan `esbuild` untuk membundel `server/src/server.ts` ke `dist-server/server.mjs` (`platform: "node"`, `format: "esm"`, `target: "node22"`, `packages: "external"`, `sourcemap: true`). Karena `packages: "external"`, `node_modules/` tetap wajib tersedia saat dijalankan dengan `npm start` (`node dist-server/server.mjs`).
- `scripts/start-production.cjs` memvalidasi `NODE_ENV=production` dan mengeksekusi `dist-server/server.mjs` apabila file tersebut ada, atau jatuh kembali (*fallback*) ke `tsx server/src/server.ts`.
- **Diskrepansi jalur eksekusi (`DEP-DISC-02`):** Meskipun `build:server` menghasilkan `dist-server/server.mjs`, `package-release.ts` tidak menyalin `dist-server/`, dan unit produksi `deploy/admin-sun89.service#L12` memanggil `/usr/bin/node /opt/admin-sun89/current/node_modules/tsx/dist/cli.mjs /opt/admin-sun89/current/server/src/server.ts` secara langsung.

### 1.3 Pengemasan Rilis (`scripts/package-release.ts`)
- Membaca versi dari `package.json` (`"0.0.1"`) dan menyusun direktori **unpacked** di `releases/<version>/` (tanpa tarball dan tanpa *git tag*).
- **Isi yang disalin:** `dist/`, `server/` (dengan mengecualikan `data`, `uploads`, `backups`, `testing`), `package.json`, `package-lock.json`, serta menghasilkan `release-manifest.json`.
- **Karakteristik `release-manifest.json`:** Berisi metadata commit (`git rev-parse HEAD`), timestamp, versi Node & lockfile, ukuran/jumlah berkas, tetapi hanya menghitung SHA-256 untuk dua berkas entri: `dist/index.html` (`entryHtmlSha256`) dan `server/src/server.ts` (`entryServerSha256`).
- **Artefak yang hilang dari paket rilis (`DEP-DISC-03`):** `scripts/`, `deploy/`, `docs/`, `dist-server/`, dan `node_modules/` **tidak ikut disalin** ke `releases/<version>/`.

---

## 2. Alur *Deployment* Produksi & Rollback (`deploy/deploy.sh`)

Skrip `deploy/deploy.sh` mengimplementasikan pembaruan berbasis symlink pada `/opt/admin-sun89` (`releases/<version>` -> `current`):

<!-- DIAGRAM: D-57-02 | Alur *Deployment* Produksi & Rollback (`deploy/deploy.sh`) (Source: 57-BUILD-DEPLOYMENT-WORKFLOW.md) -->


### Temuan Kritis pada Alur `deploy.sh` & `admin-sun89.service`
1. **`tsx` Absen dari `npm ci --omit=dev` (`DEP-DISC-01`):** `package.json` tidak mencantumkan `tsx` di `dependencies` maupun `devDependencies` (hanya berada di `package-lock.json` dengan versi `^4.8.1`). Karena `deploy.sh:71` mengeksekusi `npm ci --omit=dev`, `node_modules/tsx/dist/cli.mjs` tidak terpasang sehingga `ExecStart` pada `admin-sun89.service:12` berisiko gagal *module not found* kecuali dipasok secara eksternal.
2. **Hook `backup.ts` dan `smoke-test.ts` Terlewati (`DEP-DISC-03`):** Karena `package-release.ts` tidak menyertakan folder `scripts/`, kondisi `-f "$CURRENT_LINK/scripts/backup.ts"` (`deploy.sh:47`) dan `-f "$CURRENT_LINK/scripts/smoke-test.ts"` (`deploy.sh:117`) bernilai salah pada artefak hasil `npm run release:package`.
3. **Target Port *Smoke Test* Salah & Kredensial Hardcoded (`DEP-DISC-04`, `DEP-DISC-24`):** Baris `119` memanggil `smoke-test.ts http://127.0.0.1:3001 http://127.0.0.1:3000`. Port `3000` hanya ada pada Vite dev server, bukan lingkungan produksi. Selain itu, `smoke-test.ts` meng-hardcode login demo `svp@birojasa.com` / `admin123`.
4. **Direktori `shared/` Belum Dibuat & Izin Release Terkunci (`DEP-DISC-06`):** `deploy.sh` tidak menjalankan `mkdir -p /opt/admin-sun89/shared/{data,uploads,backups}`. Jika `.env` tidak mengonfigurasi tiga path tersebut secara eksplisit, proses berjalan sebagai `sun89` akan mencoba menulis ke `current/server/*` yang telah di-`chmod 750` dengan pemilik `root:sun89` serta dibatasi oleh `ProtectSystem=full`.
5. **Rollback Kode Tanpa Rollback Skema Database (`DEP-DISC-17`):** Saat rollback otomatis dieksekusi (`deploy.sh:106-111, 123-128`), hanya symlink `current` yang dikembalikan. Perubahan skema yang telah dijalankan `initializeSchema()` selama startup rilis baru tidak dipulihkan kembali dari backup DB.

---

## 3. Orkestrator Non-Produksi & Skrip Operasional

### 3.1 Orkestrator Development, Staging & Sandbox

| Skrip | Mekanisme Kerja & Keamanan | Perbedaan Konfigurasi Kunci |
| --- | --- | --- |
| `scripts/dev-orchestrator.cjs` | Menyalakan Express backend (`:3001`), melakukan polling `/api/health/live`, lalu menyalakan Vite (`:3000`). Menangani `SIGINT`/`SIGTERM` untuk menghentikan kedua proses anak. | Menyuntikkan `ALLOW_OPERATIONAL_WRITE=true`, `SUN89_SERVER_RUNNING=true`, `VITE_APP_DATA_PROVIDER=api`, `SUN89_DEV_ORCHESTRATED=true`. |
| `scripts/staging-orchestrator.cjs` | Mendukung `--init-only` dan `--reset`. Memvalidasi semua path staging berada di luar `PROJECT_ROOT` & direktori operasional, menyalin/menginisialisasi dataset sintetis (`stagingInit.ts`), lalu menyalakan API (`:3101`) & Vite (`:3100`). | Mengatur `SUN89_STAGING_MODE=1`, `NODE_ENV=development`, `SUN89_SKIP_DOTENV=1`, `CORS_ORIGIN=http://localhost:3100,http://127.0.0.1:3100`, `VITE_STAGING_MODE=1`. |
| `scripts/run-sandbox-server.cjs` | Menjalankan server backend terhadap direktori sementara terisolasi di `os.tmpdir()` untuk kebutuhan uji/sandbox tanpa menyentuh data lokal. | Mengatur `DB_PATH`, `UPLOAD_DIR`, dan `BACKUP_DIR` ke direktori temp. |
| `scripts/run-test-isolated.cjs` | Runner `npm test`; membuat direktori sementara `os.tmpdir()` unik per eksekusi dan membatalkan eksekusi jika `DB_PATH` mengarah ke DB operasional. | Mengatur `NODE_ENV=test` dan `SUN89_TEST_ISOLATED=1`. |

### 3.2 Utilitas Kesehatan, Verifikasi & Smoke Test

| Skrip | Fungsi & Cakupan | Keterbatasan Operasional |
| --- | --- | --- |
| `server/src/app.ts#L84-L139` | Endpoint HTTP terpasang **sebelum `apiRateLimiter`**: `GET /api/health` & `/api/health/live` (200 ok) serta `GET /api/health/ready` (`SELECT 1 AS alive` + `fs.accessSync(UPLOAD_DIR, W_OK)` -> `200`/`503`). | `/api/health/ready` mencoba membuat `UPLOAD_DIR` (`mkdirSync(..., { recursive: true })`) jika direktori tidak ada saat probe dipanggil. |
| `scripts/monitor-health.ts` | Memanggil `/api/health/live` & `/api/health/ready`, mengukur ukuran `DB_PATH`, `UPLOAD_DIR`, dan memeriksa usia snapshot terbaru di `BACKUP_DIR` (`< 24` jam). | **Tidak berjalan sebagai daemon.** Jika backup tidak ada atau > 24 jam, status berubah menjadi `DEGRADED`, namun skrip tetap keluar dengan **exit code `0`** (`DEP-DISC-23`). |
| `scripts/verify-production-runtime.cjs` | Memeriksa integritas kontrak startup produksi, validasi konfigurasi rahasia, `TRUST_PROXY`, dan isolasi jalur di kode sumber / *dry-run*. | Utilitas verifikasi lokal/audit; bukan bagian dari `deploy.sh`. |
| `scripts/smoke-test.ts` | Menguji HTML SPA frontend, liveness/readiness, login JWT, endpoint Orders, Finance, Pricing, Documents, serta tiket unduh byte file. | Kredensial demo (`svp@birojasa.com` / `admin123`) tertanam statis; dipanggil `deploy.sh` ke port `:3000`. |

---

## 4. Matriks Keterkaitan Dokumentasi vs Skrip Deployment

| Elemen | `docs/deployment.md` & `production-runbook.md` (Documented Intent) | `deploy/` & `scripts/` (Repository-Defined) | Keterangan / ID Diskrepansi |
| --- | --- | --- | --- |
| **Versi Node.js** | `deployment.md:63`: `>= 20.18.0 or 22.x LTS` | `package.json:7`: `>=22.0.0` (memakai `node:sqlite`) | `DEP-DISC-17` (Node 20 tidak memiliki `node:sqlite`) |
| **Direktori Root Produksi** | `/var/www/adminsunbirojasa` | `/opt/admin-sun89` (`current`, `releases`, `shared`) | `DEP-DISC-17` |
| **Nama Unit Systemd** | `sun89.service` (`ExecStart=/usr/bin/npx tsx ...`, `TimeoutStopSec=15`) | `admin-sun89.service` (`node .../tsx/dist/cli.mjs ...`, `TimeoutStopSec=10`) | `DEP-DISC-13`, `DEP-DISC-17` |
| **Domain Utama Proxy** | `admin.birojasa.com` | Nginx/Caddy memakai `admin.birojasa.com`; template `.env` memakai `admin.sun89birojasa.com` | `DEP-DISC-11` |
| **CI/CD & Otomasi Eksternal** | Disebut cron malam 02:00 AM | Hanya komentar di `backup-offsite.sh:7`; tanpa `.github/workflows` atau `.timer` | `DEP-DISC-22`, `DEP-DISC-24`, `INFRA-UNK-11` |

<!-- PART_OPENER: Part II: Persistence, Backup, Network & Deployment Discrepancies (Phase H) -->

# Chapter 4: Database Deployment & SQLite Persistence {#ch-58}

<div class="source-trace">Primary Source: docs/technical-documentation/58-DATABASE-DEPLOYMENT-PERSISTENCE.md</div>


## 1. Model Deployment & Persistensi SQLite (`server/src/database/db.ts`)

Sistem Admin SUN89 menggunakan **SQLite lokal tertanam (*embedded file-based RDBMS*)** melalui modul bawaan Node.js 22 `node:sqlite` (`DatabaseSync`) pada `server/src/database/db.ts#L148-L230`. Arsitektur ini mengikat database pada node tunggal (*single-writer host*):

<!-- DIAGRAM: D-58-01 | Model Deployment & Persistensi SQLite (`server/src/database/db.ts`) (Source: 58-DATABASE-DEPLOYMENT-PERSISTENCE.md) -->


### 1.1 Konfigurasi *PRAGMA* & Celah Persistensi (`db.ts:189-191`)
Setiap koneksi tulis dibuka dengan tiga *PRAGMA*:
1. `PRAGMA journal_mode = WAL;` — Mengaktifkan *Write-Ahead Logging* untuk pembacaan konkuren non-blocking dan penulisan terurut.
2. `PRAGMA foreign_keys = ON;` — Mengaktifkan penegakan integritas referensial antar-tabel yang memiliki FK eksplisit.
3. `PRAGMA busy_timeout = 5000;` — Memberikan jendela tunggu hingga 5.000 ms saat terjadi kontensi kunci tulis (`SQLITE_BUSY`).

**Temuan Persistensi Penting (`DEP-DISC-13`):**
- **`PRAGMA synchronous` tidak dikonfigurasi secara eksplisit** di `db.ts` (sehingga bergantung pada default build SQLite `FULL`/`NORMAL` di lingkungan target).
- **Ketiadaan `PRAGMA wal_checkpoint(TRUNCATE)` saat *shutdown*:** `closeDb()` di `server/src/database/db.ts#L380-L390` hanya memanggil `_db.close()`. Selain itu, `docs/production-runbook.md#L103` mengeklaim bahwa `closeDb()` *"flushing WAL buffers to disk"*, namun `server.ts:37` menggunakan timeout paksa 10 detik (`10000` ms) yang identik dengan `TimeoutStopSec=10` pada `deploy/admin-sun89.service#L15`, sehingga tidak ada margin waktu sebelum `SIGKILL` jika *HTTP server closing* memakan waktu.

### 1.2 Proteksi Koneksi & *Safety Guards* (`db.ts:120-180`)
`getDb()` memblokir akses tulis yang tidak sah dengan tiga penjaga berurutan:
- **Safety Guard 0 (Staging Isolation, `db.ts:157-159`):** Jika `SUN89_STAGING_MODE === "1"`, memanggil `assertSafeStagingDbPath(targetPath)` untuk menolak `:memory:`, URI `file:`, dan lokasi di dalam `server/{data,uploads,backups}`.
- **Safety Guard 1 (Test Isolation, `db.ts:162-172`):** Jika `NODE_ENV === "test"`, `SUN89_TEST_ISOLATED === "1"`, atau argumen proses mengandung `--test`, melarang keras pembukaan DB operasional `<PROJECT_ROOT>/server/data/database.sqlite`.
- **Safety Guard 2 (Operational Write Guard, `db.ts:120-128, 175-179`):** Penulisan ke DB operasional default (`getOperationalDbPath()`) ditolak kecuali memenuhi salah satu dari: `initDatabase({ allowOperationalWrite: true })`, `ALLOW_OPERATIONAL_WRITE === "true"`, atau `SUN89_SERVER_RUNNING === "true"`.
- **Inspeksi Baca-Saja (`getReadOnlyDb()`, `db.ts:201-207`):** Membuka `new DatabaseSync(targetPath, { readOnly: true })` untuk skrip audit/DR agar tidak mengubah file WAL atau header SQLite.

---

## 2. Siklus Startup, Migrasi Skema & Risiko Seeding Produksi

Sistem Admin SUN89 tidak memakai satu *migration engine* tunggal, melainkan kombinasi **auto-DDL startup (`schema.ts`)**, **skrip migrasi CLI manual (`server/src/database/migrations/`)**, dan **kerangka kerja migrasi *unwired* (`migrationFramework.ts`)**:

<!-- DIAGRAM: D-58-02 | Siklus Startup, Migrasi Skema & Risiko Seeding Produksi (Source: 58-DATABASE-DEPLOYMENT-PERSISTENCE.md) -->


### 2.1 Matriks Mekanisme Skema & Migrasi Database

| Mekanisme / Berkas | Jenis Eksekusi | Tracking / Idempotensi | Temuan & Risiko Deployment (`DEP-DISC-14`..`17`) |
| --- | --- | --- | --- |
| `server/src/database/schema.ts` (`initializeSchema`) | **Otomatis saat server start** (`server.ts:14` & `createApp()`) | Berbasis pengecekan kolom (`PRAGMA table_info`) / `IF NOT EXISTS`; tanpa tabel versi terpusat | Memanggil beberapa fungsi migrasi lebih dari sekali dalam satu kali start (`migratePaymentMethodsTable`, `runKasDomainSeparationMigration`); perubahan skema langsung terjadi pada DB live sebelum probe readiness selesai, dan tidak di-rollback oleh `deploy.sh` bila deploy gagal. |
| `server/src/database/migrations/migrationFramework.ts` | **Tidak terpasang (*Unwired*)** | Mendefinisikan tabel `schema_migrations` berbasis *checksum* SHA-256 | Kerangka kerja migrasi deterministik tersedia di kode sumber, namun tidak dipanggil oleh `server.ts`, `schema.ts`, maupun `deploy.sh` (`DEP-DISC-14`). |
| `2026-11-12-001-invoice-order-unique.ts` & `scripts/apply-operational-migrations.ts` | **CLI manual** | Backup pra-migrasi sebelum menambahkan indeks unik invoice/order | Harus dijalankan manual; `apply-operational-migrations.ts` tidak menyetel `PRAGMA busy_timeout=5000` dan memakai hash backup *hardcoded*. |
| `2026-11-15-001-normalize-svp-role-to-administrator.ts` & `runSvpRoleMigrationCli.ts` | **CLI manual** | Normalisasi peran `SVP` -> `Administrator` | Tidak dieksekusi otomatis saat *deployment* atau oleh `schema.ts`. |
| `001_add_nopol_clean_functional_index.sql` | **Proposal SQL statis** | Tidak dijalankan | Dokumen SQL statis untuk indeks fungsional `nopol_clean`; belum dihubungkan ke runtime. |
| `server/src/database/seed.ts` (`seedDatabase()`) | **Otomatis saat `createApp()` (termasuk produksi)** | Cek `COUNT(*) == 0` untuk `users`/`customers`, tetapi cek `COUNT(*) < 514` untuk `samsat_offices` | Pada produksi *fresh DB*, menghasilkan password acak 16-byte `base64url` dan mencetaknya ke stdout/journald via `console.warn`. Pada `samsat_offices`, jika jumlah baris `< 514`, menjalankan `INSERT OR REPLACE` (`DEP-DISC-15`). |
| `scripts/run_seed_phase1.ts` | **CLI manual** | Tidak menyetel `ALLOW_OPERATIONAL_WRITE=true` | Terblokir oleh Safety Guard 2 `db.ts` jika diarahkan ke DB operasional default dan merujuk tabel usang `employee_accounts` (`DEP-DISC-15`). |

### 2.2 Konflik *Safety Guard* dengan Skrip Operasional (`DEP-DISC-16`)
Skrip `scripts/backup.ts` mengimpor `db` secara langsung melalui `server/src/utils/backupRestore.ts#L14` dan mengeksekusi `VACUUM INTO` tanpa mengatur `ALLOW_OPERATIONAL_WRITE=true` maupun memanggil `initDatabase({ allowOperationalWrite: true })`.
- **Dampak:** Jika `DB_PATH` mengarah ke lokasi standar `/opt/admin-sun89/shared/data/database.sqlite` (di luar `<PROJECT_ROOT>/server/data/`), `getDb()` tidak terhalang Safety Guard 2. Namun jika dijalankan terhadap lokasi default pengembangan `<PROJECT_ROOT>/server/data/database.sqlite` tanpa `ALLOW_OPERATIONAL_WRITE=true`, `scripts/backup.ts` akan gagal ditolak oleh `FATAL DATABASE SAFETY GUARD`.
- Selain itu, `deploy/backup-offsite.sh#L22` memanggil `scripts/backup.ts` tanpa memuat `/opt/admin-sun89/shared/.env` (`DEP-DISC-10`), sehingga `CONFIG.DB_PATH` akan jatuh ke lokasi default `<PROJECT_ROOT>/server/data/database.sqlite` bila `.env` tidak ada di `current/`, yang pada gilirannya memicu penolakan *Operational Write Guard*.

---

## 3. Batasan Skalabilitas & Kapasitas yang Teramati vs Tidak Terverifikasi

1. **Terkonfirmasi dari Kode:** `db.ts` membuka satu singleton `_db`, mengandalkan `BEGIN IMMEDIATE` sinkron (`runInTransaction`), dan menggunakan berkas disk lokal tunggal. Arsitektur ini **tidak mendukung** skema multi-server horizontal (beberapa kontainer/VPS berbagi satu DB).
2. **Tidak Terverifikasi (`INFRA-UNK-09`):** Ukuran aktual `database.sqlite`, ukuran pertumbuhan file `-wal`, IOPS disk host produksi, dan frekuensi transaksi harian pada lingkungan terpasang tidak dapat diverifikasi dari repositori.

# Chapter 5: File Storage & Document Persistence {#ch-59}

<div class="source-trace">Primary Source: docs/technical-documentation/59-FILE-STORAGE-DOCUMENT-PERSISTENCE.md</div>


## 1. Arsitektur Penyimpanan Berkas Lokal (`LocalDiskDocumentStorage`)

Seluruh dokumen operasional (KTP, STNK, BPKB, bukti transfer, foto avatar) disimpan pada sistem berkas lokal melalui `server/src/storage/localDiskDocumentStorage.ts` di direktori `CONFIG.UPLOAD_DIR` (default dev: `server/uploads`; target produksi: `/opt/admin-sun89/shared/uploads`).

<!-- DIAGRAM: D-59-01 | Arsitektur Penyimpanan Berkas Lokal (`LocalDiskDocumentStorage`) (Source: 59-FILE-STORAGE-DOCUMENT-PERSISTENCE.md) -->


### 1.1 Mekanisme Keamanan Berkas & Isolasi Direktori (`localDiskDocumentStorage.ts:19-88`)
- **Nama Berkas Acak:** Nama berkas fisik dihasilkan dengan `crypto.randomUUID()` diikuti ekstensi hasil *whitelist* ketat (`Set([".pdf", ".jpg", ".jpeg", ".png", ".webp"])`), terpisah dari nama file asli pengguna yang hanya disimpan di metadata SQLite.
- **Pencegahan *Path Traversal* (`getFilePath`, `L33-56`):** Menolak string kosong, token `..`, `/`, `\`, dan null byte `\0`, serta memverifikasi `resolvedPath.startsWith(this.uploadDir + path.sep)`.
- **Permisi File & Direktori:** Direktori dibuat dengan mode `0o750` (`L26`), sedangkan berkas ditulis dengan mode `0o640` non-eksekutabel (`L80`). Reverse proxy Nginx (`location /uploads { deny all; return 404; }`) dan Caddy (`@denied_uploads path /uploads*; respond @denied_uploads 404`) memblokir akses HTTP langsung ke path `/uploads*`.

---

## 2. Alur Siklus Hidup Dokumen, Keatomikan & *Orphan Files*

<!-- DIAGRAM: D-59-02 | Alur Siklus Hidup Dokumen, Keatomikan & *Orphan Files* (Source: 59-FILE-STORAGE-DOCUMENT-PERSISTENCE.md) -->


### Temuan Operasional & Celah Persistensi Penyimpanan
1. **Penulisan Non-Atomik Meskipun Berkomentar Atomik (`DEP-DISC-18`):**
   - Komentar pada `server/src/storage/localDiskDocumentStorage.ts#L79` menyebut *"Write file atomically to disk"*, namun baris `80` mengeksekusi `fs.promises.writeFile(destinationPath, buffer, { mode: 0o640 })` secara langsung ke path tujuan akhir (tanpa pola tulis ke berkas sementara lalu `rename()`). Jika proses *crash* di tengah penulisan, berkas terpotong dapat berada di `UPLOAD_DIR`.
2. **Ketidakseimbangan *Cleanup* Berkas Yatim (`DEP-DISC-18`):**
   - Pada skenario kegagalan/rollback transaksi publik atau re-upload, mekanisme hanya menandai `softDelete` di database tanpa menghapus file fisik maupun menyediakan *worker garbage collection* berkas yatim di disk.
   - Antrean `file_deletion_jobs` di `server/src/services/permanentErasureService.ts#L483` hanya mencakup kategori dokumen `PERSONAL_AVATAR`, dijalankan secara sinkron setelah *erasure*, hanya memiliki endpoint retry manual, dan tidak menerapkan batas `max_retries` secara otomatis di background worker.

---

## 3. Mekanisme Tiket Akses In-Memory (`DocumentTicketService`)

`server/src/services/documentTicketService.ts#L30-L100` menerbitkan tiket akses sementara (`tkt_<64 hex chars>`) agar token JWT tidak pernah dikirim pada URL query string *preview* (`<iframe>`) maupun *download*:
- **TTL & Batas Penggunaan:** Default TTL `CONFIG.TICKET_TTL_SECONDS` (60 detik; rentang validasi 10–300 detik). Operasi `"preview"` diberi `maxUses = 30` (untuk PDF/range request), sedangkan `"download"` diberi `maxUses = 1` (`L58`).
- **Pembersihan Memori:** Interval `setInterval(..., 30 * 1000)` dengan `timer.unref()` membersihkan tiket kedaluwarsa.
- **Implikasi Deployment (`DEP-DISC-19`):** Tiket dan riwayat konsumsi (`tickets` & `usedTickets`) disimpan sepenuhnya di **`Map` memori per proses Node.js**. Setiap kali layanan *restart* (`deploy.sh` atau *systemd restart*), seluruh tiket aktif yang baru diterbitkan dalam 60 detik terakhir langsung hangus (*invalid*), dan arsitektur ini membatasi sistem pada **satu proses pekerja tunggal** (tidak kompatibel dengan *load balancer* multi-instance atau PM2 cluster mode tanpa *shared store* seperti Redis/SQLite).

---

## 4. Batas Ukuran Payload Lintas Lapisan (`DEP-DISC-20`)

Terdapat ketidakselarasan batas ukuran *payload* upload di antara konfigurasi backend, proxy, dan endpoint multi-berkas:

| Lapisan | Batas Ukuran | Lokasi Definisi | Dampak Operasional |
| --- | --- | --- | --- |
| **Nginx Reverse Proxy** | `client_max_body_size 10M;` | `deploy/nginx/admin-sun89.conf#L48` | Request multipart total > 10 MB langsung ditolak oleh Nginx dengan HTTP `413` sebelum menyentuh Express. |
| **Caddy Reverse Proxy** | `request_body { max_size 10MB }` | `deploy/caddy/Caddyfile#L20-L22` | Request multipart total > 10 MB langsung ditolak oleh Caddy sebelum menyentuh Express. |
| **Express JSON Parser** | `limit: "10mb"` | `server/src/app.ts#L80` | Hanya berlaku untuk body JSON (bukan multipart Multer). |
| **Backend Config (`MAX_FILE_SIZE_BYTES`)** | Default `5242880` (5 MB), divalidasi hingga **`52428800` (50 MB)** | `server/src/config/env.ts#L265-L268` | Apabila operator menyetel `MAX_FILE_SIZE_BYTES` di atas 10 MB (mis. 20–50 MB), upload tetap akan gagal di layer Nginx/Caddy (`10M`/`10MB`). |
| **Public Batch Upload Endpoint** | `upload.array("files", 12)` | `server/src/routes/publicRoutes.ts:46` | Unggahan publik hingga 12 berkas x 5 MB (maks 60 MB teoretis) atau 12 x 50 MB dapat menembus batas 10 MB proxy jika pengguna mengunggah beberapa dokumen sekaligus dalam 1 request. |

---

## 5. Ketidakpastian Infrastruktur Storage Aktual (`INFRA-UNK-10`)

Dari inspeksi statis repositori, kapasitas partisi disk target (`/opt/admin-sun89/shared/uploads`), jumlah total file pelanggan yang tersimpan, hak akses sistem berkas aktual, serta kecepatan pertumbuhan volume penyimpanan tidak dapat diverifikasi. Kesiapan direktori tulis hanya diuji saat runtime melalui `/api/health/ready` (`fs.accessSync(CONFIG.UPLOAD_DIR, fs.constants.W_OK)` di `server/src/app.ts#L125`).

# Chapter 6: Backup & Disaster Recovery Architecture {#ch-60}

<div class="source-trace">Primary Source: docs/technical-documentation/60-BACKUP-DISASTER-RECOVERY-ARCHITECTURE.md</div>


## 1. Arsitektur Backup Lokal & *Off-Site*

Repositori menyediakan mekanisme backup dua tahap yang menggabungkan utilitas TypeScript (`scripts/backup.ts` & `server/src/utils/backupRestore.ts`) dan skrip shell *off-site* (`deploy/backup-offsite.sh`):

<!-- DIAGRAM: D-60-01 | Arsitektur Backup Lokal & *Off-Site* (Source: 60-BACKUP-DISASTER-RECOVERY-ARCHITECTURE.md) -->


### 1.1 Mekanisme Snapshot (`server/src/utils/backupRestore.ts`)
- **`backupDatabase()` (`L42-66`):** Menggunakan perintah SQLite native `VACUUM INTO '<destination>';` untuk menghasilkan salinan tunggal mandiri (*crash-consistent*) yang sudah menggabungkan halaman WAL aktif.
- **`backupUploads()` (`L108-141`):** Membaca `CONFIG.UPLOAD_DIR` dengan `fs.readdirSync(sourceDir)` lalu menyalin setiap berkas dengan `stat.isFile()` ke `uploads_backup_<timestamp>/`.
  - **Celah Fungsional (`DEP-DISC-21`):** Penyalinan bersifat **non-rekursif** (subdirektori diabaikan jika suatu saat ada) dan **tidak menghasilkan manifest SHA-256** untuk paket backup.

---

## 2. Alur Pemulihan Bencana (*Disaster Recovery*) & Verifikasi

<!-- DIAGRAM: D-60-02 | Alur Pemulihan Bencana (*Disaster Recovery*) & Verifikasi (Source: 60-BACKUP-DISASTER-RECOVERY-ARCHITECTURE.md) -->


### Temuan Kritis pada Backup & Disaster Recovery

| ID Diskrepansi | Komponen | Fakta Statis yang Diverifikasi | Dampak Operasional |
| --- | --- | --- | --- |
| **`DEP-DISC-16`** & **`DEP-DISC-10`** | `scripts/backup.ts`, `deploy/backup-offsite.sh#L13-L22` | `scripts/backup.ts` tidak menyetel `ALLOW_OPERATIONAL_WRITE=true` saat memanggil `db`, dan `backup-offsite.sh` meng-hardcode `BACKUP_DIR="/opt/admin-sun89/shared/backups"` serta menjalankan `scripts/backup.ts` tanpa memuat `/opt/admin-sun89/shared/.env`. | Jika `.env` tidak ada di `current/`, `backup.ts` jatuh ke path default `<PROJECT_ROOT>/server/data/database.sqlite` dan berisiko ditolak oleh *Operational Write Guard* `db.ts:175`. |
| **`DEP-DISC-21`** | `deploy/backup-offsite.sh#L44-L63` | (1) Enkripsi OpenSSL melewati kunci lewat argumen CLI `-pass "pass:$BACKUP_ENCRYPTION_KEY"` (terlihat di daftar proses `ps`); (2) Enkripsi **dilewati diam-diam** jika `BACKUP_ENCRYPTION_KEY` kosong; (3) Script keluar dengan status **`0`** meski `rclone` tidak terpasang; (4) Pembersihan 14 hari hanya menargetkan `sun89_bundle_*`, sementara `db_backup_*.sqlite` dan `uploads_backup_*` mentah **tidak pernah dibersihkan**. | Potensi kebocoran kunci di tabel proses OS, backup *off-site* gagal secara senyap bila `rclone` absen, dan disk lokal dapat penuh oleh akumulasi snapshot mentah. |
| **`DEP-DISC-22`** | `server/src/utils/backupRestore.ts#L72-L103`, `docs/production-runbook.md#L249` | Tidak ada skrip CLI restore (`package.json` hanya punya `backup`, tidak ada `restore`); tidak ada berkas unit `.timer` `systemd` atau jadwal `cron` di repositori. Selain itu, baik `restoreDatabase()` maupun prosedur runbook menimpa `database.sqlite` secara langsung **tanpa menghapus berkas `-wal` dan `-shm` lama** dari database sebelumnya. | Pemulihan membutuhkan intervensi manual rentan kesalahan; file `-wal`/`-shm` sisa sebelum restore dapat merusak database hasil pemulihan saat dibuka ulang. |
| **`DEP-DISC-23`** | `scripts/verify-dr.ts#L16`, `scripts/monitor-health.ts#L141-L178` | `verify-dr.ts` memanggil `verifyDisasterRecovery(CONFIG.DB_PATH, CONFIG.UPLOAD_DIR)` pada **database dan direktori upload live** — sama sekali tidak menguji dekripsi `.tar.gz.enc`, ekstraksi arsip, maupun restorasi `restoreDatabase()` di direktori sementara. Sementara `monitor-health.ts` menandai status `DEGRADED` saat backup hilang atau > 24 jam namun tetap keluar dengan **exit code `0`**. | *Backup archive* aktual bisa saja korup atau kuncinya salah tanpa terdeteksi oleh `verify-dr.ts`; skrip pemantauan berbasis exit code tidak akan memicu alert ketika backup berhenti berjalan. |
| **`DEP-DISC-24`** | `docs/production-runbook.md#L226-L229` | Dokumentasi runbook menetapkan retensi bertingkat (*Hourly 24h*, *Daily 30d*, *Monthly 12m*), tetapi implementasi kode di `backup-offsite.sh:63` hanya menghapus arsip `sun89_bundle_*` > 14 hari. | Kebijakan retensi terdokumentasi tidak tercermin pada otomasi yang ada di repositori. |

---

## 3. Matriks Cakupan Backup & DR

| Aset / Komponen Sistem | Tercakup dalam `backup.ts` & `backup-offsite.sh`? | Teruji oleh `verify-dr.ts`? | Keterangan |
| --- | --- | --- | --- |
| **Database SQLite (`DB_PATH`)** | **Ya** (via `VACUUM INTO`) | Hanya *live* DB (`PRAGMA integrity_check`) | Snapshot bersifat konsisten; arsip `.tar.gz` tidak diuji ulang. |
| **Dokumen Fisik (`UPLOAD_DIR`)** | **Ya** (tingkat teratas saja) | Hanya file aktif di *live* `UPLOAD_DIR` vs hash SHA-256 tabel `documents` | Subdirektori (bila ada) terlewati. |
| **Berkas Konfigurasi (`.env`)** | **Tidak** | Tidak | Operator harus mencadangkan `/opt/admin-sun89/shared/.env` & `BACKUP_ENCRYPTION_KEY` terpisah. |
| **Konfigurasi Proxy & Systemd (`/etc/nginx`, `/etc/caddy`, `/etc/systemd`)** | **Tidak** | Tidak | Tersimpan di repositori (`deploy/`), bukan di runtime backup. |
| **Tiket Akses Dokumen & Rate Limiter** | **Tidak** (Ephemeral in-memory) | Tidak | Wajar bersifat sementara; hilang saat *restart*. |

---

## 4. Elemen Backup yang Tidak Dapat Diverifikasi Secara Statis

Sesuai kategori **4 (*Unknown*)** dan **5 (*Unverifiable*)**, status aktual di server produksi berikut berada di luar jangkauan inspeksi repositori:
- **`INFRA-UNK-06`:** Apakah `crontab` untuk user `sun89` atau *systemd timer* telah dipasang di server produksi, apakah `rclone` terkonfigurasi ke *bucket* tertentu (S3/B2/R2/SFTP), dan apakah `BACKUP_ENCRYPTION_KEY` diaktifkan.
- **`INFRA-UNK-10`:** Jumlah dan kesuksesan eksekusi backup historis di `OFFSITE_RCLONE_REMOTE` serta sisa kapasitas partisi lokal.

# Chapter 7: Network, Reverse Proxy & Infrastructure Boundaries {#ch-61}

<div class="source-trace">Primary Source: docs/technical-documentation/61-NETWORK-PROXY-INFRASTRUCTURE-BOUNDARIES.md</div>


## 1. Batas Jaringan & Zona Kepercayaan (*Trust Boundaries*)

<!-- DIAGRAM: D-61-01 | Batas Jaringan & Zona Kepercayaan (*Trust Boundaries*) (Source: 61-NETWORK-PROXY-INFRASTRUCTURE-BOUNDARIES.md) -->


### Temuan *Binding* Jaringan Backend (`DEP-DISC-11`)
- Pada komentar `deploy/.env.production.template#L15` tertulis *"Express Backend Port (Binds to loopback interface 127.0.0.1)"*, namun `server/src/server.ts#L18` memanggil `app.listen(CONFIG.PORT, ...)` **tanpa argumen host `"127.0.0.1"`**.
- Secara bawaan Node.js, proses mendengarkan pada seluruh antarmuka (`::` / `0.0.0.0:3001`). Isolasi port `3001` agar tidak terbuka langsung ke internet bergantung sepenuhnya pada *firewall* OS / *security group* cloud eksternal (`INFRA-UNK-07`).

---

## 2. Perbandingan Konfigurasi Reverse Proxy (Nginx vs Caddy vs Express)

| Aspek | Nginx (`deploy/nginx/admin-sun89.conf`) | Caddy (`deploy/caddy/Caddyfile`) | Express (`server/src/app.ts`) |
| --- | --- | --- | --- |
| **Domain / TLS** | `admin.birojasa.com`, Certbot `/etc/letsencrypt/live/admin.birojasa.com/`, TLS 1.2/1.3. Sintaks `listen 443 ssl http2;` (usang di Nginx >=1.25.1). | `admin.birojasa.com`, ACME otomatis (`tls admin@birojasa.com`). | HTTP polos di `:3001`; mendeteksi HTTPS via `req.secure \|\| x-forwarded-proto === "https"`. |
| **Penyajian Frontend SPA** | `root /opt/admin-sun89/current/dist`, `try_files $uri $uri/ /index.html;`, cache 1 tahun untuk `/assets/`. | `root * /opt/admin-sun89/current/dist`, `try_files {path} /index.html`, `file_server`. | Aktif sebagai fallback jika `NODE_ENV=production` & `SERVE_ADMIN_SPA !== "false"` & `dist/index.html` ada. |
| **Blokir `/uploads*`** | `location /uploads { deny all; return 404; }` | `@denied_uploads path /uploads*; respond @denied_uploads 404` | Tidak memaparkan folder upload statis; hanya endpoint terautentikasi/tiket `/api/documents/*`. |
| **Proxy `/api/*`** | `proxy_pass http://127.0.0.1:3001/api/;`, `proxy_buffering off;` (untuk *streaming* dokumen), timeout `60s`. | `reverse_proxy 127.0.0.1:3001` dengan `Host`, `X-Real-IP`, `X-Forwarded-For`, `X-Forwarded-Proto`. | Menerima request yang telah di-proxy. |
| **Batas Payload** | `client_max_body_size 10M;` | `request_body { max_size 10MB }` | `express.json({ limit: "10mb" })` + Multer `CONFIG.MAX_FILE_SIZE_BYTES` (default 5MB, maks env 50MB). |
| **Header Keamanan** | Blok `server {}` menetapkan HSTS `max-age=63072000`, `X-Content-Type-Options`, `X-Frame-Options`, `Referrer-Policy`, `Permissions-Policy`. **Hilang di `location /assets/`!** | Blok `header {}` menetapkan header keamanan yang sama + `-Server`. | `server/src/middleware/securityHeaders.ts` menyetel HSTS `max-age=31536000` saat HTTPS/`x-forwarded-proto=https`. |

---

## 3. Analisis Header Keamanan, `TRUST_PROXY`, CORS & *Rate Limiting*

### 3.1 Hilangnya Header Keamanan di Nginx `/assets/` & Duplikasi HSTS (`DEP-DISC-12`)
1. **Kehilangan Header Keamanan di Nginx `location /assets/` (`admin-sun89.conf:67-70`):**
   - Pada Nginx, penggunaan direktif `add_header` di dalam blok `location /assets/` (`add_header Cache-Control "public, no-transform, immutable";`) **secara otomatis menggugurkan seluruh pewarisan `add_header` dari level `server {}`**. Akibatnya, aset JS/CSS di `/assets/*` dikirim tanpa `Strict-Transport-Security`, `X-Content-Type-Options`, `X-Frame-Options`, `Referrer-Policy`, dan `Permissions-Policy`.
2. **Duplikasi Header HSTS Bertolak Belakang:**
   - Pada permintaan `/api/*` melalui HTTPS, Nginx maupun Caddy menambahkan `Strict-Transport-Security "max-age=63072000; includeSubDomains; preload"`, **sementara** Express (`securityHeaders.ts:26-28`) juga menyisipkan `Strict-Transport-Security "max-age=31536000; includeSubDomains; preload"` karena menerima `x-forwarded-proto: https`. Hasilnya adalah dua header HSTS dengan nilai `max-age` berbeda (`63072000` vs `31536000`) pada respons API yang sama.

### 3.2 Ketergantungan `TRUST_PROXY` pada Rate Limiter & Pelacakan IP (`DEP-DISC-10`)
- `server/src/config/env.ts#L333` menyetel default `TRUST_PROXY` ke **`"false"`** pada mode `production`.
- Jika operator lupa mengisi `TRUST_PROXY=1` di `/opt/admin-sun89/shared/.env`, Express akan mengabaikan header `X-Forwarded-For` dari Nginx/Caddy. Seluruh pengguna internet akan terdeteksi berasal dari satu IP yang sama (`127.0.0.1`), menyebabkan `loginRateLimiter` (10 req/menit), `apiRateLimiter`, dan `publicOrderRateLimiter` memblokir semua pengguna secara kolektif serta membuat `audit_logs` mencatat IP loopback alih-alih IP klien asli.

### 3.3 Konfigurasi CORS & Header Klien (`DEP-DISC-11`)
- **Ketidaksesuaian Nama Domain:** `DEFAULT_DEV_CORS_ORIGINS` (`env.ts:312`) dan `deploy/.env.production.template#L24` memakai domain `admin.sun89birojasa.com` dan `sun89birojasa.com`, sedangkan konfigurasi proxy (`admin-sun89.conf`, `Caddyfile`) dan dokumentasi `docs/` memakai `admin.birojasa.com`.
- **Header `allowedHeaders` di `app.ts:75`:** Daftar header yang diizinkan hanya mencakup `Content-Type`, `Authorization`, `X-Requested-With`, `X-Idempotency-Key`, `x-idempotency-key`, `Accept`, `Cache-Control`, `cache-control`. Header `Idempotency-Key` (tanpa prefiks `X-`) dan `X-Expected-Version` belum tercantum dalam `allowedHeaders` untuk permintaan *cross-origin* (mis. jika Public API atau admin diakses lintas domain).

---

## 4. Keterkaitan dengan Temuan Keamanan Phase F

Beberapa batas infrastruktur pada Phase H berinteraksi langsung dengan temuan audit keamanan pada `44-SECURITY-FINDINGS-DISCREPANCIES.md` *(Vol. II, Ch. 6)*:

| Temuan Infrastruktur Phase H | Kaitan Langsung dengan Phase F (`SEC-*`) | Implikasi Arsitektural |
| --- | --- | --- |
| `JWT_SECRET` dev fallback aktif bila `NODE_ENV` ter-coerce ke `development` (`DEP-DISC-07`) | **Terkait `SEC-01`–`SEC-05` (Auth/JWT Integrity)** | Salah ketik nilai `NODE_ENV` (mis. `NODE_ENV=prod`) tidak menghentikan server, melainkan diam-diam memakai `DEFAULT_DEV_JWT` yang statis di kode sumber. |
| `TRUST_PROXY="false"` default di produksi (`DEP-DISC-10`) & Rate limiter in-memory | **Terkait Rate Limiting & Public API Anti-Abuse (`SEC-18` / `SEC-19`)** | Salah konfigurasi `.env` menyebabkan seluruh *rate limiter* menganggap semua trafik berasal dari `127.0.0.1`; selain itu reset setiap *restart* proses. |
| Express bind ke `0.0.0.0:3001` tanpa host `127.0.0.1` (`DEP-DISC-11`) | **Bypass Proxy / Header Spoofing Boundary** | Jika firewall OS gagal memblokir port `3001`, klien eksternal bisa mengakses Express langsung dan berpotensi memalsukan header `X-Forwarded-Proto` / `X-Forwarded-For` apabila `TRUST_PROXY=1` diaktifkan. |
| `DocumentTicketService` & `RateLimiter` berbasis memori lokal (`DEP-DISC-19`) | **Session/Ticket Availability saat Restart & Skala Horizontal** | Restart layanan memutus tiket preview/download aktif dan mereset penghitung *brute-force login* (`loginRateLimiter`). |
| `CORS_ORIGIN` menerima request tanpa header `Origin` (`app.ts:67`) | **Terkait Public API & Origin Boundary (`SEC-17`)** | Permintaan server-to-server, CLI, atau `curl` tetap lolos pemeriksaan CORS sesuai desain standar HTTP, sehingga kontrol akses penuh harus tetap bertumpu pada autentikasi dan rate limiting. |

# Chapter 8: Deployment Discrepancies (DEP-DISC-01–24) & Infrastructure Unknowns (INFRA-UNK-01–12) {#ch-62}

<div class="source-trace">Primary Source: docs/technical-documentation/62-DEPLOYMENT-CONFIGURATION-OPERATIONAL-DISCREPANCIES.md</div>


## 1. Katalog Diskrepansi Deployment & Konfigurasi (`DEP-DISC-01` s.d. `DEP-DISC-24`)

### 1.1 Runtime, Build & Release Packaging (`DEP-DISC-01` s.d. `DEP-DISC-06`)

| ID | Sumber / Lokasi | Deskripsi Ketidaksesuaian Aktual | Dampak Operasional | Dokumen Terkait |
| --- | --- | --- | --- | --- |
| **`DEP-DISC-01`** | `package.json`, `package-lock.json`, `deploy/admin-sun89.service#L12`, `deploy/deploy.sh#L71` | `tsx` tidak tercantum pada `package.json` `dependencies` maupun `devDependencies` (hanya berada di `package-lock.json` `^4.8.1`), padahal `admin-sun89.service`, `deploy.sh`, `backup-offsite.sh`, dan skrip `package.json` mengeksekusinya. | `npm ci --omit=dev` pada `deploy.sh` tidak memasang `node_modules/tsx/dist/cli.mjs`, sehingga service `systemd` berpotensi gagal start kecuali `tsx` terpasang di luar proses rilis. | [57-BUILD-DEPLOYMENT-WORKFLOW.md (Ch. 3)](#ch-57) |
| **`DEP-DISC-02`** | `scripts/build-server.mjs`, `scripts/package-release.ts`, `scripts/start-production.cjs`, `deploy/admin-sun89.service#L12` | Jalur *build* backend (`dist-server/server.mjs`, `npm start`) tidak disalin oleh `package-release.ts` dan tidak dipanggil oleh `admin-sun89.service` (yang menjalankan sumber `server/src/server.ts` via `tsx`). Sebaliknya, `start-production.cjs` mengeksekusi `dist-server/server.mjs` apabila file tersebut ada di workspace meski usang. | Dua model eksekusi produksi berbeda (`dist-server` vs `tsx`), dan risiko menjalankan bundel backend lama saat memakai `npm run server:prod`. | [57-BUILD-DEPLOYMENT-WORKFLOW.md (Ch. 3)](#ch-57) |
| **`DEP-DISC-03`** | `scripts/package-release.ts`, `deploy/deploy.sh#L47`, `deploy/backup-offsite.sh#L22`, `deploy/admin-sun89.service#L3` | `package-release.ts` hanya menyalin `dist/`, `server/src/`, `package.json`, dan `package-lock.json`, sambil mengecualikan `scripts/` dan `docs/`. Namun `deploy.sh` memeriksa `$CURRENT_LINK/scripts/backup.ts` & `scripts/smoke-test.ts`, `backup-offsite.sh` menjalankan `scripts/backup.ts`, dan unit `systemd` menautkan `docs/deployment.md`. | Pada rilis hasil `release:package`, hook pre-upgrade backup dan post-deploy smoke test pada `deploy.sh` selalu terlewati, dan `backup-offsite.sh` gagal menemukan `scripts/backup.ts`. | [57-BUILD-DEPLOYMENT-WORKFLOW.md (Ch. 3)](#ch-57) |
| **`DEP-DISC-04`** | `deploy/deploy.sh#L119` | `deploy.sh` memanggil `smoke-test.ts` dengan argumen frontend `http://127.0.0.1:3000` (port dev Vite). | Jika `scripts/smoke-test.ts` tersedia pada host produksi, pengecekan frontend ke `:3000` akan gagal dan memicu rollback otomatis. | [57-BUILD-DEPLOYMENT-WORKFLOW.md (Ch. 3)](#ch-57) |
| **`DEP-DISC-05`** | `package.json#L73-L88` | `vite`, `@vitejs/plugin-react`, `tailwindcss`, dan `@tailwindcss/vite` ditempatkan pada `dependencies`, bukan `devDependencies`. | Perintah `npm ci --omit=dev` tetap mengunduh dan memasang toolchain build frontend ke lingkungan rilis produksi. | [57-BUILD-DEPLOYMENT-WORKFLOW.md (Ch. 3)](#ch-57) |
| **`DEP-DISC-06`** | `deploy/deploy.sh#L75-L76`, `deploy/admin-sun89.service#L19-L20`, `server/src/server.ts#L20` | `deploy.sh` tidak memprovision `/opt/admin-sun89/shared/{data,uploads,backups}` serta mengatur izin release `chown root:sun89` / `chmod 750` dengan `ProtectSystem=full`. Selain itu `server.ts:20` mencatat versi *hardcoded* `"1.0.0 (Phase 7.7 Baseline)"` berbeda dari `package.json:4` (`"0.0.1"`). | Jika `.env` tidak menetapkan path eksplisit di `shared/`, server yang berjalan sebagai `sun89` gagal menulis ke path fallback `current/server/*`. | [55 (Ch. 1)](#ch-55), [57 (Ch. 3)](#ch-57) |

### 1.2 Environment Configuration & Security Validation (`DEP-DISC-07` s.d. `DEP-DISC-12`)

| ID | Sumber / Lokasi | Deskripsi Ketidaksesuaian Aktual | Dampak Operasional | Dokumen Terkait |
| --- | --- | --- | --- | --- |
| **`DEP-DISC-07`** | `server/src/config/env.ts#L210-L216`, `db.ts`, `seed.ts`, `logger.ts`, `rateLimiter.ts`, `financeService.ts` | Validasi `NODE_ENV` di `validateEnv()` (`L210-216`) menjadi *dead code* saat dipanggil melalui `CONFIG.validate()`, karena `L309` lebih dulu memaksa nilai tak dikenal menjadi `"development"`. Sementara itu lima file lain membaca `process.env.NODE_ENV` langsung. | Salah ketik `NODE_ENV` (mis. `prod` / `staging`) tidak melempar fatal error melainkan diam-diam mengaktifkan fallback `DEFAULT_DEV_JWT` dan `DEFAULT_DEV_CORS_ORIGINS`. | [56-ENVIRONMENT-CONFIGURATION-ARCHITECTURE.md (Ch. 2)](#ch-56) |
| **`DEP-DISC-08`** | `server/src/config/env.ts#L265-L337`, `server/src/middleware/rateLimiter.ts#L125` | `TRUST_PROXY` dan ketiga variabel `RATE_LIMIT_*_MAX` tidak memiliki validasi di `validateEnv()`; parsing menggunakan `parseInt` (menerima suffix tidak valid); 20+ variabel (`SERVE_ADMIN_SPA`, `LOG_FORMAT`, `SMTP_*`, `INITIAL_*`, guard flags) membaca `process.env` langsung di luar `env.ts`; dan JSDoc `rateLimiter.ts:125` menyebut default prod `600` padahal `env.ts:336` memberi default `3000`. | Konfigurasi *rate limit* cacat (`NaN`/nol) diterima saat startup; sumber kebenaran kontrak env terpecah di luar `env.ts`. | [56-ENVIRONMENT-CONFIGURATION-ARCHITECTURE.md (Ch. 2)](#ch-56) |
| **`DEP-DISC-09`** | `deploy/.env.production.template#L40-L43`, `scripts/dev-orchestrator.cjs#L285`, `server/src/services/notificationConfigService.ts` | Variabel *dead/unused*: 4 alias rate limit di template `.env.production.template` (`RATE_LIMIT_WINDOW_MS`, `RATE_LIMIT_MAX_REQUESTS`, `AUTH_RATE_LIMIT_MAX_REQUESTS`, `UPLOAD_RATE_LIMIT_MAX_REQUESTS`), `VITE_APP_DATA_PROVIDER`, dan `SUN89_DEV_ORCHESTRATED` tidak pernah dibaca aplikasi. Variabel `SMTP_*` hanya mengevaluasi status `ONLINE/OFFLINE` tanpa *SMTP mailer client* nyata. | Kebingungan operator jika mengedit alias rate limit di `.env` atau menyangka notifikasi email sudah aktif mengirim email sungguhan. | [56-ENVIRONMENT-CONFIGURATION-ARCHITECTURE.md (Ch. 2)](#ch-56) |
| **`DEP-DISC-10`** | `server/src/config/env.ts#L333`, `deploy/backup-offsite.sh#L22` | `TRUST_PROXY` berdefault `"false"` pada mode produksi jika tidak diatur eksplisit di `.env`. Selain itu `backup-offsite.sh` menjalankan `scripts/backup.ts` tanpa memuat `/opt/admin-sun89/shared/.env` maupun meneruskan `ENV_FILE`. | Tanpa `TRUST_PROXY=1` di `.env`, IP semua klien terbaca sebagai `127.0.0.1`; `backup-offsite.sh` gagal memakai path `shared/` bila tidak ada `.env` di `current/`. | [56 (Ch. 2)](#ch-56), [60 (Ch. 6)](#ch-60), [61 (Ch. 7)](#ch-61) |
| **`DEP-DISC-11`** | `server/src/config/env.ts#L312`, `server/src/app.ts#L75`, `server/src/server.ts#L18`, `deploy/nginx/admin-sun89.conf`, `deploy/caddy/Caddyfile` | Ketidakcocokan nama domain (`sun89birojasa.com` / `admin.sun89birojasa.com` vs `admin.birojasa.com`); `app.ts:75` mengizinkan `X-Idempotency-Key` tetapi belum `Idempotency-Key` atau `X-Expected-Version`; serta `server.ts:18` memanggil `app.listen(CONFIG.PORT)` ke semua interface (bukan `127.0.0.1` seperti komentar template `.env:15`). | Risiko kesalahan konfigurasi CORS/TLS saat instalasi proxy dan keterpaparan port `3001` bila firewall OS tidak memblokirnya. | [61-NETWORK-PROXY-INFRASTRUCTURE-BOUNDARIES.md (Ch. 7)](#ch-61) |
| **`DEP-DISC-12`** | `deploy/nginx/admin-sun89.conf#L67-L70`, `deploy/caddy/Caddyfile#L11`, `server/src/middleware/securityHeaders.ts#L27-L28` | Nginx `location /assets/` mendefinisikan `add_header Cache-Control` yang meniadakan pewarisan seluruh header keamanan blok `server {}`; Nginx & Caddy mengirim HSTS `max-age=63072000` sementara Express juga mengirim HSTS `max-age=31536000` untuk API; Nginx memakai sintaks usang `listen 443 ssl http2;`. | Aset statis `/assets/*` kehilangan header keamanan; respons API mengandung dua header HSTS dengan nilai berbeda. | [61-NETWORK-PROXY-INFRASTRUCTURE-BOUNDARIES.md (Ch. 7)](#ch-61) |

### 1.3 Database Persistence, Migrations & Seeds (`DEP-DISC-13` s.d. `DEP-DISC-17`)

| ID | Sumber / Lokasi | Deskripsi Ketidaksesuaian Aktual | Dampak Operasional | Dokumen Terkait |
| --- | --- | --- | --- | --- |
| **`DEP-DISC-13`** | `server/src/database/db.ts#L189-L191`, `server/src/server.ts#L37`, `deploy/admin-sun89.service#L15` | `PRAGMA synchronous` tidak disetel eksplisit di `db.ts`; `closeDb()` tidak memanggil `PRAGMA wal_checkpoint(...)` meski `production-runbook.md:103` mengeklaim WAL di-flush ke disk; `forceTimeout` Node (`10000` ms) sama persis dengan `TimeoutStopSec=10` systemd (nol margin sebelum `SIGKILL`). | Ketahanan *fsync* bergantung pada default build SQLite; saat *shutdown* sibuk, systemd berpotensi mengirim `SIGKILL` sebelum `closeDb()` selesai. | [58-DATABASE-DEPLOYMENT-PERSISTENCE.md (Ch. 4)](#ch-58) |
| **`DEP-DISC-14`** | `server/src/database/schema.ts`, `server/src/database/migrations/*`, `scripts/apply-operational-migrations.ts` | Skema terpecah: `initializeSchema()` di startup memanggil beberapa fungsi migrasi dua kali tanpa tabel versi; `migrationFramework.ts` (berbasis `schema_migrations` + SHA-256) sepenuhnya *unwired*; migrasi `2026-11-12-001` & `2026-11-15-001` terpisah via CLI manual dan `apply-operational-migrations.ts` tidak menyetel `busy_timeout`; `001_add_nopol_clean_functional_index.sql` berupa proposal statis. | Risiko penyimpangan skema antara rilis jika operator lupa menjalankan skrip CLI manual sebelum/sesudah upgrade. | [58-DATABASE-DEPLOYMENT-PERSISTENCE.md (Ch. 4)](#ch-58) |
| **`DEP-DISC-15`** | `server/src/app.ts#L47`, `server/src/database/seed.ts#L20-L25`, `scripts/run_seed_phase1.ts` | `seedDatabase()` dipanggil pada setiap startup di semua mode termasuk produksi (mengecek `samsat_offices < 514` dengan `INSERT OR REPLACE` serta mencetak password acak ke `console.warn` jika `users` kosong). Sementara `scripts/run_seed_phase1.ts` diblokir oleh guard `db.ts` dan merujuk tabel lama `employee_accounts`. | Kredensial awal produksi tercetak ke log *journald* jika DB kosong, dan kustomisasi manual pada `samsat_offices` dapat tertimpa bila jumlah baris `< 514`. | [58-DATABASE-DEPLOYMENT-PERSISTENCE.md (Ch. 4)](#ch-58) |
| **`DEP-DISC-16`** | `scripts/backup.ts`, `server/src/database/db.ts#L120-L128` | `scripts/backup.ts` mengakses `db` untuk menjalankan `VACUUM INTO` tanpa mengatur `ALLOW_OPERATIONAL_WRITE=true` ataupun `initDatabase({ allowOperationalWrite: true })`. | Ditolak oleh Safety Guard 2 apabila `DB_PATH` menunjuk lokasi default `<PROJECT_ROOT>/server/data/database.sqlite`. | [58 (Ch. 4)](#ch-58), [60 (Ch. 6)](#ch-60) |
| **`DEP-DISC-17`** | `deploy/deploy.sh#L106-L128`, `docs/deployment.md`, `docs/production-runbook.md` | `deploy.sh` melakukan rollback symlink tanpa memulihkan backup DB pra-upgrade meski versi baru telah menjalankan `initializeSchema()`. Selain itu `docs/` menyebut Node `>=20.18.0`, `/var/www/adminsunbirojasa`, unit `sun89.service`, `chmod 550`, dan `TimeoutStopSec=15`, berbeda dari `package.json` (`>=22.0.0`) dan `deploy/` (`/opt/admin-sun89`, `admin-sun89.service`, `chmod 750`, `TimeoutStopSec=10`). | Rollback kode dapat menyisakan skema DB versi baru yang tidak kompatibel, dan operator dapat salah merujuk path/unit dari `docs/`. | [57 (Ch. 3)](#ch-57), [58 (Ch. 4)](#ch-58) |

### 1.4 File Storage, Backup & Operations (`DEP-DISC-18` s.d. `DEP-DISC-24`)

| ID | Sumber / Lokasi | Deskripsi Ketidaksesuaian Aktual | Dampak Operasional | Dokumen Terkait |
| --- | --- | --- | --- | --- |
| **`DEP-DISC-18`** | `server/src/storage/localDiskDocumentStorage.ts#L79-L80`, `server/src/services/permanentErasureService.ts#L483` | `saveFile()` menggunakan `writeFile` langsung (bukan *temp + rename* atomik sesuai komentar). Tidak ada *orphan cleanup worker* untuk kegagalan upload publik (`softDelete` saja), dan `file_deletion_jobs` hanya mencakup `PERSONAL_AVATAR` dengan retry manual serta mengabaikan `max_retries`. | Akumulasi file yatim di disk dari unggahan gagal atau penghapusan entitas non-avatar. | [59-FILE-STORAGE-DOCUMENT-PERSISTENCE.md (Ch. 5)](#ch-59) |
| **`DEP-DISC-19`** | `server/src/services/documentTicketService.ts#L30-L100` | Penyimpanan tiket sementara (`tkt_*`) dan `usedTickets` berada di `Map` memori proses lokal. | Seluruh tiket preview/download hangus tiap server *restart* dan membatasi arsitektur pada instance proses tunggal (*non-clusterable*). | [59 (Ch. 5)](#ch-59), [61 (Ch. 7)](#ch-61) |
| **`DEP-DISC-20`** | `deploy/nginx/admin-sun89.conf#L48`, `deploy/caddy/Caddyfile#L21`, `server/src/config/env.ts#L266`, `publicRoutes.ts:46` | Proxy membatasi body pada `10M`/`10MB`, sedangkan `MAX_FILE_SIZE_BYTES` dapat diset hingga `50MB` per file dan `publicRoutes` mengizinkan hingga `12` file dalam satu request. | Unggahan multi-berkas publik atau konfigurasi > 10 MB ditolak dengan HTTP `413` di reverse proxy sebelum mencapai aplikasi. | [59-FILE-STORAGE-DOCUMENT-PERSISTENCE.md (Ch. 5)](#ch-59) |
| **`DEP-DISC-21`** | `server/src/utils/backupRestore.ts#L122`, `deploy/backup-offsite.sh#L44-L63` | `backupUploads()` hanya menyalin file tingkat atas (non-rekursif) tanpa manifest SHA-256; `backup-offsite.sh` meneruskan kunci enkripsi via argumen `-pass` (terlihat di `ps`), melewatkan enkripsi secara senyap jika `BACKUP_ENCRYPTION_KEY` kosong, keluar `0` bila `rclone` absen, dan hanya merotasi `sun89_bundle_*` > 14 hari (bukan snapshot mentah `db_backup_*` / `uploads_backup_*`). | Potensi paparan kunci enkripsi di host bersama, backup tak terenkripsi/tidak terkirim ke cloud tanpa alarm kegagalan, serta penumpukan snapshot mentah. | [60-BACKUP-DISASTER-RECOVERY-ARCHITECTURE.md (Ch. 6)](#ch-60) |
| **`DEP-DISC-22`** | `server/src/utils/backupRestore.ts#L72-L103`, `docs/production-runbook.md#L249` | Tidak ada skrip CLI restore di `scripts/` maupun `package.json`; tidak ada berkas unit `.timer` / konfigurasi `cron` di repositori; dan `restoreDatabase()` serta runbook menimpa `database.sqlite` tanpa membersihkan file `-wal` / `-shm` lama. | Risiko korupsi database pasca-restore akibat *WAL frame* lama yang tertinggal saat DB dibuka kembali. | [60-BACKUP-DISASTER-RECOVERY-ARCHITECTURE.md (Ch. 6)](#ch-60) |
| **`DEP-DISC-23`** | `scripts/verify-dr.ts#L16`, `scripts/monitor-health.ts#L141-L178` | `verify-dr.ts` hanya memverifikasi DB & direktori upload *live*, bukan isi arsip `.tar.gz`/`.enc` ataupun uji `restoreDatabase()`. Selain itu `monitor-health.ts` keluar dengan **exit code `0`** pada status `DEGRADED` (backup hilang atau > 24 jam). | Integritas arsip backup tidak teruji secara rutin dan kegagalan jadwal backup tidak menaikkan non-zero exit alert. | [57 (Ch. 3)](#ch-57), [60 (Ch. 6)](#ch-60) |
| **`DEP-DISC-24`** | `docs/production-runbook.md#L226-L229`, `scripts/smoke-test.ts`, Repositori Root | Kebijakan retensi 24h/30d/12m di runbook tidak ada implementasinya; `smoke-test.ts` meng-hardcode kredensial demo `svp@birojasa.com` / `admin123` (tidak cocok untuk DB produksi berpassword acak); serta tidak terdapat `Dockerfile`, `docker-compose*`, atau definisi CI/CD di repositori. | Proses *deployment* dan retensi operasional masih sangat bergantung pada setup manual di luar repositori. | [55 (Ch. 1)](#ch-55), [57 (Ch. 3)](#ch-57), [60 (Ch. 6)](#ch-60) |

---

## 2. Katalog Infrastruktur yang Belum Diketahui / Tidak Dapat Diverifikasi (`INFRA-UNK-01` s.d. `INFRA-UNK-12`)

Seluruh item di bawah ini tidak terdapat di repositori atau sengaja tidak diperiksa sesuai batasan Phase H, sehingga berstatus **Unknown Deployment Configuration** atau **Unverifiable Actual Deployed Infrastructure**:

| ID | Domain Infrastruktur | Apa yang Tidak Diketahui / Tidak Dapat Diverifikasi Secara Statis |
| --- | --- | --- |
| **`INFRA-UNK-01`** | Topologi Server / Host | Jenis OS distro, spesifikasi CPU/RAM/disk, jumlah VM/VPS, dan apakah reverse proxy serta aplikasi berjalan pada satu host atau terpisah. |
| **`INFRA-UNK-02`** | Reverse Proxy Aktif | Apakah lingkungan produksi aktual menggunakan Nginx, Caddy, atau proxy eksternal lain beserta isi konfigurasi `/etc/nginx/` / `/etc/caddy/` yang aktif. |
| **`INFRA-UNK-03`** | Konfigurasi `.env` Produksi | Nilai aktual di `.env` produksi (`/opt/admin-sun89/shared/.env` atau path lain), termasuk `PORT`, `DB_PATH`, `UPLOAD_DIR`, `BACKUP_DIR`, `CORS_ORIGIN`, `TRUST_PROXY`, dan `MAX_FILE_SIZE_BYTES`. |
| **`INFRA-UNK-04`** | Toolchain & Binari Host | Versi eksak Node.js (`>=22.0.0`), npm/bun, OpenSSL, SQLite, serta ketersediaan global/lokal `tsx` dan `rclone` pada host produksi. |
| **`INFRA-UNK-05`** | Supervisi Process `systemd` | Nama unit terpasang (`admin-sun89.service` vs `sun89.service`), status aktif layanan, dan output log `journald` aktual. |
| **`INFRA-UNK-06`** | Otomasi Backup & Remote Storage | Keberadaan cron job atau systemd timer di host produksi, konfigurasi `OFFSITE_RCLONE_REMOTE` (S3/B2/R2/SFTP), dan apakah `BACKUP_ENCRYPTION_KEY` digunakan. |
| **`INFRA-UNK-07`** | TLS, DNS & Firewall | Domain produksi aktif (`admin.birojasa.com` vs `admin.sun89birojasa.com`), validitas sertifikat Let's Encrypt/ZeroSSL, serta aturan firewall / *security group* (khususnya proteksi port `:3001`). |
| **`INFRA-UNK-08`** | Observabilitas & Alerting Eksternal | Apakah ada sistem pemantauan eksternal (*uptime checker*, penjadwal `monitor-health.ts`, *log rotation*, atau *alerting* ke tim ops). |
| **`INFRA-UNK-09`** | Beban & Volume SQLite Aktual | Ukuran file `database.sqlite` dan `-wal`, frekuensi transaksi tulis konkuren, serta performa disk I/O pada lingkungan produksi. |
| **`INFRA-UNK-10`** | Kapasitas Disk & Volume Upload | Kapasitas partisi penyimpanan dokumen, jumlah berkas terunggah saat ini, dan status keberhasilan eksekusi backup historis. |
| **`INFRA-UNK-11`** | Pipeline Rilis / CI-CD | Apakah proses build (`npm run build`, `release:package`) dan eksekusi `deploy/deploy.sh` dijalankan secara manual dari mesin lokal atau melalui runner eksternal. |
| **`INFRA-UNK-12`** | Infrastruktur SMTP Eksternal | Keberadaan server/relay SMTP eksternal yang disiapkan untuk masa depan, mengingat modul notifikasi aplikasi saat ini belum mengirimkan email nyata. |

# Chapter 9: Phase H Deployment Architecture Summary {#ch-63}

<div class="source-trace">Primary Source: docs/technical-documentation/63-PHASE-H-DEPLOYMENT-ENVIRONMENT-REPORT.md</div>


## 1. Ringkasan Eksekutif & Cakupan Dokumen

Phase H mendokumentasikan arsitektur *deployment*, kontrak variabel lingkungan, alur *build* dan pengemasan rilis, persistensi basis data SQLite WAL serta penyimpanan berkas dokumen, mekanisme *backup* dan pemulihan bencana, serta batas jaringan dan *reverse proxy* secara apa adanya (*as-is*). Setiap temuan dipisahkan ke dalam kategori **Repository-Defined Configuration**, **Documented Deployment Intent**, **Source-Inferred Configuration**, **Unknown Deployment Configuration**, dan **Unverifiable Actual Deployed Infrastructure**.

### Artefak Phase H yang Dihasilkan (9 Dokumen Teknis + Pembaruan Indeks)

| Nomor | Dokumen | Cakupan Utama | Status |
| --- | --- | --- | --- |
| **55** | [55-DEPLOYMENT-ARCHITECTURE-OVERVIEW.md (Ch. 1)](#ch-55) | Klasifikasi evidensi 5-tingkat, profil *single-server*, topologi produksi vs dev/staging/test, dan hubungan *same-origin* Frontend–Backend. | Selesai |
| **56** | [56-ENVIRONMENT-CONFIGURATION-ARCHITECTURE.md (Ch. 2)](#ch-56) | Prioritas `loadEnvironmentFile()`, perbandingan 4 mode, katalog lengkap variabel `process.env.*` & `import.meta.env.*`, dan celah *dead validation*. | Selesai |
| **57** | [57-BUILD-DEPLOYMENT-WORKFLOW.md (Ch. 3)](#ch-57) | Vite + `build-server.mjs`, `package-release.ts`, alur `deploy/deploy.sh`, orkestrator non-produksi, dan utilitas `monitor-health.ts`/`smoke-test.ts`. | Selesai |
| **58** | [58-DATABASE-DEPLOYMENT-PERSISTENCE.md (Ch. 4)](#ch-58) | SQLite `node:sqlite`, *PRAGMA* (`WAL`, `foreign_keys`, `busy_timeout`), 3 *safety guards*, startup DDL + `seedDatabase()`, migrasi manual vs *unwired*. | Selesai |
| **59** | [59-FILE-STORAGE-DOCUMENT-PERSISTENCE.md (Ch. 5)](#ch-59) | `LocalDiskDocumentStorage`, tulis non-atomik, *orphan files*, `file_deletion_jobs`, tiket akses *in-memory* (`DocumentTicketService`), batas payload lintas layer. | Selesai |
| **60** | [60-BACKUP-DISASTER-RECOVERY-ARCHITECTURE.md (Ch. 6)](#ch-60) | `VACUUM INTO`, `backup-offsite.sh`, celah enkripsi/rotasi/rclone, keterbatasan `verify-dr.ts`, absennya skrip restore CLI & jadwal cron. | Selesai |
| **61** | [61-NETWORK-PROXY-INFRASTRUCTURE-BOUNDARIES.md (Ch. 7)](#ch-61) | Nginx vs Caddy vs Express (`0.0.0.0:3001`), hilangnya header keamanan `/assets/`, duplikasi HSTS, `TRUST_PROXY`, CORS, & keterkaitan dengan Phase F (`SEC-*`). | Selesai |
| **62** | [62-DEPLOYMENT-CONFIGURATION-OPERATIONAL-DISCREPANCIES.md (Ch. 8)](#ch-62) | Katalog lengkap **24 diskrepansi (`DEP-DISC-01` s.d. `DEP-DISC-24`)** dan **12 ketidaktahuan infrastruktur (`INFRA-UNK-01` s.d. `INFRA-UNK-12`)**. | Selesai |
| **63** | [63-PHASE-H-DEPLOYMENT-ENVIRONMENT-REPORT.md (Ch. 9)](#ch-63) | Laporan penyelesaian Phase H, statistik cakupan, verifikasi kepatuhan batasan, dan rekomendasi Phase I. | Selesai |

---

## 2. Statistik Cakupan Phase H

- **Dokumen Phase H dibuat:** 9 berkas (`55` s.d. `63`), sehingga total dokumentasi teknis pada `docs/technical-documentation/` *(Master Index)* menjadi **64 berkas Markdown** (`README.md` + `01` s.d. `63`).
- **Diagram Mermaid:** 13 diagram arsitektur/alur pada dokumen `55` s.d. `61` (*deployment architecture*, *runtime topology*, *FE-BE link*, *env resolution*, *build & release pipeline*, *deploy.sh sequence*, *database persistence*, *migration/seed lifecycle*, *storage pipeline*, *document lifecycle*, *backup flow*, *recovery flow*, serta *network trust boundary*).
- **Diskrepansi teridentifikasi:** **24 entri (`DEP-DISC-01` s.d. `DEP-DISC-24`)** terbagi dalam 5 kelompok (Runtime/Build `01`–`06`, Env/Security `07`–`12`, Database/Migration `13`–`17`, Storage/Limits `18`–`20`, Backup/DR/Ops `21`–`24`).
- **Ketidaktahuan / Unverifiable Infrastructure:** **12 entri (`INFRA-UNK-01` s.d. `INFRA-UNK-12`)** yang dipisahkan secara eksplisit dari diskrepansi kode.
- **Lingkup Variabel Lingkungan:** Mencakup seluruh variabel pada `server/src/config/env.ts`, pembacaan langsung `process.env.*` di backend (`SERVE_ADMIN_SPA`, `LOG_FORMAT`, `ALLOW_OPERATIONAL_WRITE`, `SUN89_*`, `SMTP_*`, `INITIAL_*`), variabel Vite/Frontend (`VITE_*`, `API_BASE_URL`, `AUTH_TOKEN`), skrip `scripts/`, `deploy/backup-offsite.sh`, serta variabel alias usang pada `deploy/.env.production.template`.

---

## 3. Kesimpulan Arsitektural Utama

1. **Arsitektur Single-Host dengan Beberapa Celah Integrasi Rilis:** Repositori telah menyiapkan fondasi *release symlink* (`/opt/admin-sun89`), unit `systemd`, konfigurasi Nginx/Caddy, isolasi staging/test yang kuat (`env.ts`, `db.ts`, `vite.config.ts`), dan *snapshot* SQLite `VACUUM INTO`. Namun terdapat celah nyata antara `package.json`, `scripts/package-release.ts`, dan `deploy/deploy.sh` (`DEP-DISC-01` s.d. `DEP-DISC-06`) — terutama absennya `tsx` di `package.json`, ketiadaan folder `scripts/` di paket rilis, port smoke test `:3000`, serta tidak digunakannya `dist-server/server.mjs` oleh unit `systemd`.
2. **Validasi Lingkungan & Proxy Memerlukan Disiplin `.env` Eksternal:** Karena *coercion* `NODE_ENV` di `env.ts:309` membuat validasi nilai `NODE_ENV` tak dikenal menjadi *dead code*, dan `TRUST_PROXY` default `"false"` di produksi (`env.ts:333`), keamanan dan pelacakan IP produksi sangat bergantung pada ketepatan pengisian `.env` produksi (`INFRA-UNK-03`) yang tidak dapat diverifikasi secara statis.
3. **Skema Hibrid & Ketahanan Backup/Restore Belum Penuh Terotomasi:** Startup aplikasi mengeksekusi DDL otomatis (`schema.ts`) dan `seedDatabase()` di produksi sementara `migrationFramework.ts` belum terpasang; *backup* lokal memiliki celah rotasi snapshot mentah serta konflik *safety guard* bila dijalankan pada path default; dan `verify-dr.ts` belum memverifikasi integritas arsip `.tar.gz`/`.enc` secara *end-to-end*.

---

## 4. Verifikasi Kepatuhan Batasan Phase H

| Aturan Batasan | Status Kepatuhan | Bukti / Catatan |
| --- | --- | --- |
| Hanya menulis dokumentasi pada `docs/technical-documentation/` | **Patuh** | Zero modifikasi pada `src/`, `server/`, `deploy/`, `scripts/`, `documentation/`, skema, migrasi, maupun konfigurasi. |
| Tidak membaca berkas `.env*` atau mengekspos rahasia/kredensial | **Patuh** | Hanya `deploy/.env.production.template` (template publik tanpa rahasia) dan *source code* yang diperiksa; zero rahasia atau token dibaca/dicatat. |
| Tidak menjalankan deploy, build, test, server, migrasi, backup, atau probing jaringan | **Patuh** | Seluruh fakta dikumpulkan melalui inspeksi statis; hanya skrip verifikasi tautan/sintaks dokumentasi di `docs/technical-documentation/` yang dijalankan. |
| Pemisahan tegas fakta terverifikasi vs *unknown/unverifiable* | **Patuh** | Setiap dokumen memisahkan konfigurasi repositori, niat dokumentasi, inferensi kode, dan katalog `INFRA-UNK-01` s.d. `INFRA-UNK-12`. |

---

## 5. Rekomendasi untuk Phase I — Technical Consolidation

Phase H merupakan fase analisis teknis domain terakhir sebelum konsolidasi akhir roadmap dokumentasi (`Phase I`):
1. **Glosarium Teknis Terpadu & Peta Terminologi A–H:** Menyatukan istilah peran (`SVP` vs `Administrator`), tahapan order (`Stage 1–8` vs `Datang Langsung`), status keuangan, dan istilah infrastruktur (`shared/`, `WAL`, *access ticket*).
2. **Indeks Arsitektur & Matriks Referensi Silang Lintas Fase (A–H):** Menghubungkan temuan antar-fase (misalnya pemetaan silang `SEC-01..24` dari Phase F, `BL-DISC-01..30` dari Phase G, dan `DEP-DISC-01..24` dari Phase H) untuk memudahkan prioritas remediasi di masa mendatang tanpa mencampuri kode.
3. **Panduan Pemeliharaan Dokumentasi (*Living Documentation Guide*):** Menjelaskan SOP pemutakhiran dokumentasi setiap kali ada perubahan skema, endpoint, aturan bisnis, atau konfigurasi *deployment*.

<!-- PART_OPENER: Part III: Consolidation, Audits & Governance (Phase I) -->

# Chapter 10: Technical Documentation Coverage & Navigation Audit {#ch-64}

<div class="source-trace">Primary Source: docs/technical-documentation/64-TECHNICAL-DOCUMENTATION-COVERAGE-MAP.md</div>


## 1. Statistik Cakupan Dokumentasi Phase A–H

| Fase | Rentang Berkas | Jumlah Dokumen | Diagram Mermaid | Fokus Utama |
| --- | --- | ---: | ---: | --- |
| **Index** | `README.md` *(Master Index)* | 1 | 0 | Indeks induk, prinsip penyusunan, dan *roadmap* Phase A–I |
| **Phase A** | `01-SYSTEM-ARCHITECTURE.md` *(Vol. I, Ch. 1)*–`05-PHASE-A-SYSTEM-MAPPING-REPORT.md` *(Vol. I, Ch. 5)* | 5 | 3 | Pemetaan sistem, inventaris teknis, arsitektur Frontend & Backend |
| **Phase B** | `06-DATABASE-OVERVIEW.md` *(Vol. I, Ch. 6)*–`11-PHASE-B-DATABASE-REPORT.md` *(Vol. I, Ch. 11)* | 6 | 6 | Struktur SQLite (43 tabel), ERD (lengkap + 5 domain), 19 kolom JSON, migrasi |
| **Phase C** | `12-USER-FLOW-OVERVIEW.md` *(Vol. I, Ch. 12)*–`20-PHASE-C-WORKFLOW-REPORT.md` *(Vol. I, Ch. 20)* | 9 | 10 | Alur 4 peran + portal publik, Stage 1–8, kurir, keuangan, master data, *handoff* |
| **Phase D** | `21-APPLICATION-DATA-FLOW-OVERVIEW.md` *(Vol. I, Ch. 21)*–`30-PHASE-D-DATA-FLOW-REPORT.md` *(Vol. I, Ch. 30)* | 10 | 11 | Aliran data UI-API-DB, bypass layer, transaksi `BEGIN IMMEDIATE`, `LiveSyncManager` |
| **Phase E** | `31-API-DOCUMENTATION-OVERVIEW.md` *(Vol. I, Ch. 31)*–`38-PHASE-E-API-DOCUMENTATION-REPORT.md` *(Vol. I, Ch. 38)* | 8 | 5 | Kontrak 183 endpoint kanonik (+22 alias = 205), validator, `API-DISC-01..17`, diff `openapi.yaml` |
| **Phase F** | `39-SECURITY-ARCHITECTURE-OVERVIEW.md` *(Vol. II, Ch. 1)*–`45-PHASE-F-SECURITY-AUDIT-REPORT.md` *(Vol. II, Ch. 7)* | 7 | 8 | PBKDF2 & JWT HS256, RBAC, IDOR/BOLA, *Public Boundary*, `SEC-01..24` |
| **Phase G** | `46-BUSINESS-LOGIC-OVERVIEW.md` *(Vol. II, Ch. 8)*–`54-PHASE-G-BUSINESS-LOGIC-REPORT.md` *(Vol. II, Ch. 16)* | 9 | 6 | Aturan bisnis Stage 1–8, 24 formula (`EST-*`, `COGS-*`, `FIN-*`), OCC/idempotensi, `BL-DISC-01..30` |
| **Phase H** | [55 (Ch. 1)](#ch-55)–[63 (Ch. 9)](#ch-63) | 9 | 13 | Topologi *single-host*, `.env` contract, build/`deploy.sh`, SQLite/storage, backup/DR, proxy, `DEP-DISC-01..24`, `INFRA-UNK-01..12` |
| **Total A–H** | **`README.md`, `01`–`63`** | **64** | **62** | **Cakupan *end-to-end* arsitektur, data, alur, API, keamanan, logika bisnis, & *deployment*** |

---

## 2. Peta Lengkap Dokumen `01`–`63`

> **Legenda Kolom Flag:** `F` = Berisi temuan/diskrepansi/celah (`Ya`/`Tidak`); `U` = Berisi *unknown*/keterbatasan/caveat eksplisit (`Ya`/`Tidak`); `Overlap` = Topik yang juga dibahas mendalam pada fase lain.

### 2.1 Phase A (`01`–`05`) & Phase B (`06`–`11`)

| No | Berkas & Judul | Subjek Utama | Domain Teknis | Dokumen Terkait | F | U | Potensi Overlap |
| --- | --- | --- | --- | --- | :---: | :---: | --- |
| **01** | `01-SYSTEM-ARCHITECTURE.md` *(Vol. I, Ch. 1)* | Arsitektur tinggi, *tech stack*, komunikasi | Sistem, Stack, Integrasi | `02`–`05`, `21`, `39`, `46`, `55` | Tdk | Ya | Ringkasan awal atas `03`, `04`, `55` |
| **02** | `02-TECHNICAL-INVENTORY.md` *(Vol. I, Ch. 2)* | Struktur direktori, modul, pustaka, akses DB | Inventaris Teknis | `01`, `05`, `56`, `57` | Tdk | Ya | Klaim deployment vs Phase H (`57`, `62`) |
| **03** | `03-FRONTEND-ARCHITECTURE.md` *(Vol. I, Ch. 3)* | React SPA, *stores*, routing, akses API hibrida | Frontend SPA | `01`, `05`, `22`, `40`, `41` | Ya | Ya | Direct `fetch` & `localStorage` vs `22`, `40` |
| **04** | `04-BACKEND-ARCHITECTURE.md` *(Vol. I, Ch. 4)* | Express 5, middleware, router, *layer bypass* | Backend API | `01`, `05`, `23`, `24`, `31` | Tdk | Ya | Pipeline & bypass vs `23`, `24`, `31` |
| **05** | `05-PHASE-A-SYSTEM-MAPPING-REPORT.md` *(Vol. I, Ch. 5)* | Laporan Phase A, celah dokumentasi awal | Governance A | `01`–`04`, `README.md` | Ya | Ya | Celah awal yang ditindaklanjuti di D–H |
| **06** | `06-DATABASE-OVERVIEW.md` *(Vol. I, Ch. 6)* | SQLite `WAL`, transaksi, 9 domain, 43 tabel | Database | `07`–`11`, `24`, `51`, `58` | Tdk | Ya | Transaksi & `PRAGMA` vs `24`, `51`, `58` |
| **07** | `07-ENTITY-RELATIONSHIP-DIAGRAM.md` *(Vol. I, Ch. 7)* | ERD lengkap + 5 ERD domain (*FK vs Logical*) | Database ERD | `06`, `08`, `11` | Tdk | Tdk | Anomali FK diringkas ulang di `11` |
| **08** | `08-DATA-DICTIONARY.md` *(Vol. I, Ch. 8)* | Kamus data lengkap 43 tabel (555 kolom) | Database Schema | `06`, `07`, `09` | Tdk | Tdk | — (referensi kamus kanonik) |
| **09** | `09-JSON-AND-SEMISTRUCTURED-DATA.md` *(Vol. I, Ch. 9)* | 19 kolom JSON pada 19 tabel & sinkronisasi | Database JSON | `06`, `08`, `25`, `26` | Tdk | Tdk | `orders.data_json` & task vs `25`, `26` |
| **10** | `10-DATABASE-MIGRATIONS.md` *(Vol. I, Ch. 10)* | 4 mekanisme migrasi, `schema_migrations`, M1–M5 | Database Migrasi | `06`, `11`, `58` | Tdk | Ya | Evolusi & CLI migrasi vs Phase H `58` |
| **11** | `11-PHASE-B-DATABASE-REPORT.md` *(Vol. I, Ch. 11)* | Laporan Phase B, temuan FK & tabel non-aktif | Governance B | `06`–`10`, `README.md` | Ya | Ya | Status *Partially confirmed* 4 tabel vs `20` |

### 2.2 Phase C (`12`–`20`) & Phase D (`21`–`30`)

| No | Berkas & Judul | Subjek Utama | Domain Teknis | Dokumen Terkait | F | U | Potensi Overlap |
| --- | --- | --- | --- | --- | :---: | :---: | --- |
| **12** | `12-USER-FLOW-OVERVIEW.md` *(Vol. I, Ch. 12)* | 4 peran + publik, menu UI, peta modul | User Flow | `13`–`20`, `41`, `46` | Ya | Ya | Peran & izin UI vs `41` |
| **13** | `13-AUTHENTICATION-AND-APPLICATION-FLOW.md` *(Vol. I, Ch. 13)* | Login, RBAC boot, `LiveSyncManager`, portal publik | Auth & Portal Publik | `12`, `22`, `29`, `40`, `43` | Tdk | Ya | Auth flow & publik vs `40`, `43` |
| **14** | `14-ORDER-WORKFLOW.md` *(Vol. I, Ch. 14)* | Siklus Order 8 tahap, `Datang Langsung`, Stage 6 | Order Workflow | `15`, `25`, `34`, `47` | Ya | Ya | Stage rules & koreksi vs `34`, `47` |
| **15** | `15-MESSENGER-WORKFLOW.md` *(Vol. I, Ch. 15)* | Tugas kurir `data_json`, `BD-WF-01`, reimbursement | Messenger Workflow | `14`, `26`, `34`, `52` | Ya | Tdk | Tugas kurir & reimbursement vs `26`, `52` |
| **16** | `16-FINANCE-WORKFLOW.md` *(Vol. I, Ch. 16)* | Tagihan, 2 jalur bayar, cashback, Void, kas, PnL | Finance Workflow | `27`, `35`, `50` | Ya | Ya | 2 jalur verifikasi & PnL vs `27`, `50` |
| **17** | `17-MASTER-DATA-AND-ADMIN-WORKFLOW.md` *(Vol. I, Ch. 17)* | Master layanan/tarif, HR/Users, RBAC, erasure | Master Data & RBAC | `28`, `36`, `41`, `52` | Ya | Tdk | HR sync & RBAC UI vs `41`, `52` |
| **18** | `18-DOCUMENT-NOTIFICATION-AND-AUDIT-WORKFLOW.md` *(Vol. I, Ch. 18)* | Upload, tiket `60s`, SMTP stub, audit `405` | Dokumen, Notif, Audit | `28`, `33`, `36`, `42`, `59` | Ya | Tdk | Tiket & SMTP stub vs `28`, `36`, `59` |
| **19** | `19-CROSS-ROLE-AND-EXCEPTION-WORKFLOW.md` *(Vol. I, Ch. 19)* | 7 *handoff* `H1–H7`, *exception*, `payoutIntentManager` | Cross-Role & Error | `14`–`18`, `29`, `51` | Ya | Ya | Exception & recovery vs `29`, `51` |
| **20** | `20-PHASE-C-WORKFLOW-REPORT.md` *(Vol. I, Ch. 20)* | Laporan Phase C, selisih UI vs backend/manual | Governance C | `12`–`19`, `README.md` | Ya | Ya | Hitungan file route (`18` vs `17`) vs `02`, `31` |
| **21** | `21-APPLICATION-DATA-FLOW-OVERVIEW.md` *(Vol. I, Ch. 21)* | 3 jalur data, batas persistensi, peta bypass | Data Flow | `22`–`30`, `03`, `04` | Ya | Ya | `"17 Router Mounts"` vs `31` (`20 app.use`) |
| **22** | `22-FRONTEND-DATA-FLOW.md` *(Vol. I, Ch. 22)* | Hidrasi *fail-closed*, direct fetch, token/timeout drift | Frontend Data | `03`, `21`, `29`, `40` | Tdk | Tdk | Token drift vs `40` (`SEC-17`) |
| **23** | `23-API-REQUEST-LIFECYCLE.md` *(Vol. I, Ch. 23)* | Siklus 18 langkah API, header, variasi *envelope* | API Lifecycle | `04`, `24`, `31`, `37` | Ya | Tdk | Header & envelope vs `31`, `37` |
| **24** | `24-BACKEND-DATA-FLOW.md` *(Vol. I, Ch. 24)* | Pipeline backend, bypass controller, `runInTransaction` | Backend Data | `04`, `06`, `23`, `51` | Tdk | Tdk | `runInTransaction` & WIB/UTC vs `51` |
| **25** | `25-ORDER-DATA-FLOW.md` *(Vol. I, Ch. 25)* | `CREATE_ORDER::`, 28/26 kolom SQL vs `data_json`, *Trace* | Order Data | `14`, `24`, `47`, `51` | Tdk | Tdk | Idempotensi 6 vs 11 field vs `51` (`BL-DISC-22`) |
| **26** | `26-MESSENGER-DATA-FLOW.md` *(Vol. I, Ch. 26)* | Penurunan tugas, `biayaJasa=0`, reimbursement, *Trace* | Messenger Data | `15`, `25`, `52` | Tdk | Tdk | — |
| **27** | `27-FINANCE-DATA-FLOW.md` *(Vol. I, Ch. 27)* | `canonicalInvoiceCalculator`, OCC, epoch kas, *Trace* | Finance Data | `16`, `35`, `49`, `50` | Ya | Ya | Dual path & PnL client vs `50` (`BL-DISC-15..21`) |
| **28** | `28-MASTER-DATA-AUTH-DOCUMENT-DATA-FLOW.md` *(Vol. I, Ch. 28)* | Tarif 4-gerbang, RBAC OCC, erasure, stream Blob, *Trace* | Master/Auth/Doc | `17`, `18`, `40`, `48`, `59` | Tdk | Tdk | Tarif & storage vs `48`, `59` |
| **29** | `29-SYNCHRONIZATION-ERROR-AND-RECOVERY-FLOW.md` *(Vol. I, Ch. 29)* | `LiveSyncManager` 45s vs `8 dtk`, `UNKNOWN_OUTCOME` | Sync & Recovery | `19`, `22`, `51` | Ya | Ya | `sun89_order_mutated` & error vs `37`, `51` |
| **30** | `30-PHASE-D-DATA-FLOW-REPORT.md` *(Vol. I, Ch. 30)* | Laporan Phase D, 9 diskrepansi lintas kode/dok | Governance D | `21`–`29`, `README.md` | Ya | Ya | 9 temuan dirinci ulang di E–G |

### 2.3 Phase E (`31`–`38`) & Phase F (`39`–`45`)

| No | Berkas & Judul | Subjek Utama | Domain Teknis | Dokumen Terkait | F | U | Potensi Overlap |
| --- | --- | --- | --- | --- | :---: | :---: | --- |
| **31** | `31-API-DOCUMENTATION-OVERVIEW.md` *(Vol. I, Ch. 31)* | Namespace router, middleware `app.ts`, auth ganda | API Overview | `32`–`38`, `23`, `39`, `61` | Ya | Ya | Hitungan alias internal `7` vs `9` (`32`, `38`) |
| **32** | `32-API-ENDPOINT-INVENTORY.md` *(Vol. I, Ch. 32)* | Katalog induk **183** kanonik + **22** alias (**205**) | API Inventory | `31`, `33`–`38`, `42` | Tdk | Tdk | Aritmetika ringkasan `~173` vs `183` |
| **33** | `33-AUTH-AUTHORIZATION-MIDDLEWARE-API.md` *(Vol. I, Ch. 33)* | Middleware, 12 validator, Health, Auth, Users, Audit | API Auth/Admin | `32`, `37`, `40`, `41` | Tdk | Ya | Rate limits & auth vs `40`, `41` |
| **34** | `34-ORDER-MESSENGER-API.md` *(Vol. I, Ch. 34)* | 39 Orders, 3 Corrections, 10 Messenger + *Trace* | API Order/Kurir | `32`, `14`, `15`, `47`, `52` | Tdk | Ya | Sub-judul `2.4`/`2.5B` selisih hitungan (`5`/`13`) |
| **35** | `35-FINANCE-API.md` *(Vol. I, Ch. 35)* | 32 endpoint Finance, OCC, `410` transfers + *Trace* | API Finance | `32`, `16`, `27`, `50` | Ya | Ya | Verifikasi ganda & `410` vs `50` |
| **36** | `36-MASTER-DATA-DOCUMENT-PUBLIC-API.md` *(Vol. I, Ch. 36)* | 46 Master/Dokumen & 17 Public API + *Trace* | API Master/Public | `32`, `17`, `18`, `43`, `59` | Ya | Tdk | `5 MB` vs `10 MB` public vs `43`, `59` |
| **37** | `37-API-ERRORS-CONTRACTS-DISCREPANCIES.md` *(Vol. I, Ch. 37)* | Katalog error, **`API-DISC-01`–`17`**, diff `openapi.yaml` | API Discrepancies | `31`–`36`, `38`, `44`, `66` | Ya | Ya | Overlap langsung dengan `SEC-*` & `BL-DISC-*` |
| **38** | `38-PHASE-E-API-DOCUMENTATION-REPORT.md` *(Vol. I, Ch. 38)* | Laporan Phase E, metrik & batas cakupan | Governance E | `31`–`37`, `README.md` | Ya | Ya | Alias count `9` vs `31` (`7`) |
| **39** | `39-SECURITY-ARCHITECTURE-OVERVIEW.md` *(Vol. II, Ch. 1)* | 6 aktor, 5 *Trust Boundaries*, model kontrol | Security Overview | `40`–`45`, `31`, `61` | Ya | Ya | Boundary & env vs `61` |
| **40** | `40-AUTHENTICATION-JWT-ARCHITECTURE.md` *(Vol. II, Ch. 2)* | PBKDF2-SHA512 (`600k`), JWT HS256, *Trace A–B* | Security Auth/JWT | `13`, `33`, `44`, `56` | Ya | Tdk | `NODE_ENV` coercion (`SEC-07`) vs `56` (`DEP-DISC-07`) |
| **41** | `41-AUTHORIZATION-RBAC-PERMISSION-ENFORCEMENT.md` *(Vol. II, Ch. 3)* | RBAC `role_permissions`, Stage 6 lock, *Trace C–D* | Security RBAC | `12`, `17`, `33`, `44` | Ya | Tdk | Guard UI vs Backend (`SEC-21`, `SEC-22`) |
| **42** | `42-ENDPOINT-ACCESS-CONTROL-SECURITY-REVIEW.md` *(Vol. II, Ch. 4)* | Cakupan middleware & IDOR/BOLA, *Trace F–G* | Security Endpoint | `32`, `39`, `44` | Ya | Tdk | Internal count `163` vs `166`; `Order 38` vs `36` |
| **43** | `43-PUBLIC-API-SECURITY-BOUNDARY.md` *(Vol. II, Ch. 5)* | Audit `/api/v1/public/*`, upload, rate limit, *Trace E* | Security Public API | `36`, `39`, `44`, `61` | Ya | Ya | Upload & rate limit vs `36`, `59`, `61` |
| **44** | `44-SECURITY-FINDINGS-DISCREPANCIES.md` *(Vol. II, Ch. 6)* | Katalog **`SEC-01` s.d. `SEC-24`** (7 High, 11 Med, 5 Low, 1 Info) | Security Findings | `39`–`43`, `45`, `61`, `66` | Ya | Tdk | Overlap dengan `API-DISC-*`, `BL-DISC-*`, `DEP-DISC-*` |
| **45** | `45-PHASE-F-SECURITY-AUDIT-REPORT.md` *(Vol. II, Ch. 7)* | Laporan Phase F, distribusi risiko, prioritas `SEC-01..07` | Governance F | `39`–`44`, `README.md` | Ya | Ya | — |

### 2.4 Phase G (`46`–`54`) & Phase H (`55`–`63`)

| No | Berkas & Judul | Subjek Utama | Domain Teknis | Dokumen Terkait | F | U | Potensi Overlap |
| --- | --- | --- | --- | --- | :---: | :---: | --- |
| **46** | `46-BUSINESS-LOGIC-OVERVIEW.md` *(Vol. II, Ch. 8)* | Arsitektur logika 3 lapis, ketergantungan domain | Business Logic | `47`–`54`, `01`, `06`, `12`, `21`, `31`, `39` | Ya | Ya | Peta ikhtisar `BL-DISC-*` |
| **47** | `47-ORDER-LIFECYCLE-BUSINESS-RULES.md` *(Vol. II, Ch. 9)* | Aturan Stage 1–8, `ORD`/`INV`, `Datang Langsung`, arsip | Order Logic | `14`, `25`, `34`, `53` | Ya | Ya | Koreksi `admin` `403` (`SEC-15`/`BL-DISC-06`) |
| **48** | `48-PRICING-ESTIMATION-COST-CALCULATION.md` *(Vol. II, Ch. 10)* | 4-gerbang tarif, **13 formula `EST-*`**, *sanity check* | Pricing & Estimation | `17`, `28`, `36`, `53` | Ya | Tdk | `biaya_layanan` legacy vs `11`, `53` |
| **49** | `49-SAMSAT-COGS-COST-RECONCILIATION.md` *(Vol. II, Ch. 11)* | Isolasi COGS, **4 aturan `COGS-*`**, `order_cost_revisions` | Samsat & COGS | `14`, `25`, `27`, `50`, `53` | Ya | Tdk | Rekonsiliasi biaya vs `50` (`BL-DISC-16`, `18`) |
| **50** | `50-FINANCE-BUSINESS-LOGIC.md` *(Vol. II, Ch. 12)* | **7 kelompok formula `FIN-*`**, verifikasi, kas, Laba Rugi | Finance Logic | `16`, `27`, `35`, `49`, `53` | Ya | Tdk | `BL-DISC-15,17..21` vs `27`, `35`, `37` |
| **51** | `51-TRANSACTION-INTEGRITY-MUTATION-PROTECTION.md` *(Vol. II, Ch. 13)* | `runInTransaction`, `idempotency_keys`, OCC, Web Locks | Transaction Integrity | `06`, `24`, `29`, `53`, `58` | Ya | Ya | SQLite `WAL`/`busy_timeout` vs `58` |
| **52** | `52-MASTER-DATA-MESSENGER-BUSINESS-RULES.md` *(Vol. II, Ch. 14)* | Master layanan/metode, `employees`, kurir `data_json` | Master & Messenger | `15`, `17`, `26`, `41`, `53` | Ya | Tdk | `BL-DISC-26..30` vs `API-DISC-04,17`, `SEC-11,14` |
| **53** | `53-BUSINESS-LOGIC-DISCREPANCIES-CANONICAL-RULES.md` *(Vol. II, Ch. 15)* | Katalog **`BL-DISC-01` s.d. `BL-DISC-30`** + aturan kanonis | BL Discrepancies | `46`–`52`, `54`, `66` | Ya | Ya | Beririsan dengan Phase D, `API-DISC-*`, `SEC-*` |
| **54** | `54-PHASE-G-BUSINESS-LOGIC-REPORT.md` *(Vol. II, Ch. 16)* | Laporan Phase G, 24 formula, 30 diskrepansi | Governance G | `46`–`53`, `README.md` | Ya | Ya | — |
| **55** | [55-DEPLOYMENT-ARCHITECTURE-OVERVIEW.md (Ch. 1)](#ch-55) | 5-level evidensi, *single-host*, mode prod/dev/staging | Deployment | `01`, `02`, `56`–`63` | Ya | Ya | Koreksi atas klaim `02`/`docs/deployment.md` |
| **56** | [56-ENVIRONMENT-CONFIGURATION-ARCHITECTURE.md (Ch. 2)](#ch-56) | `loadEnvironmentFile()`, matriks 4 mode, katalog `.env` var | Environment | `39`, `40`, `55`, `62` | Ya | Tdk | `SEC-07` (`40`) -> `DEP-DISC-07` |
| **57** | [57-BUILD-DEPLOYMENT-WORKFLOW.md (Ch. 3)](#ch-57) | Vite + esbuild, `package-release`, `deploy.sh`, orkestrator | Build & Deploy | `02`, `55`, `62` | Ya | Ya | `DEP-DISC-01..06, 17, 23, 24` |
| **58** | [58-DATABASE-DEPLOYMENT-PERSISTENCE.md (Ch. 4)](#ch-58) | SQLite `WAL`/PRAGMA, 3 guards, schema/seed, migrasi | DB Persistence | `06`, `10`, `51`, `60`, `62` | Ya | Tdk | Mengonfirmasi migrasi & WAL dari `10`, `30`, `51` |
| **59** | [59-FILE-STORAGE-DOCUMENT-PERSISTENCE.md (Ch. 5)](#ch-59) | `LocalDiskDocumentStorage`, non-atomik, tiket, batas 10M | File Storage | `18`, `28`, `36`, `43`, `62` | Ya | Tdk | Tiket `Map` & upload cap vs `18`, `36`, `43` |
| **60** | [60-BACKUP-DISASTER-RECOVERY-ARCHITECTURE.md (Ch. 6)](#ch-60) | `VACUUM INTO`, `backup-offsite.sh`, `verify-dr`, restore | Backup & DR | `55`, `58`, `59`, `62` | Ya | Ya | — |
| **61** | [61-NETWORK-PROXY-INFRASTRUCTURE-BOUNDARIES.md (Ch. 7)](#ch-61) | Nginx vs Caddy vs Express, HSTS, `TRUST_PROXY`, CORS | Network & Proxy | `31`, `39`, `43`, `44`, `62` | Ya | Tdk | Relasi langsung dengan `SEC-*` & `API-DISC-01` |
| **62** | [62-DEPLOYMENT-CONFIGURATION-OPERATIONAL-DISCREPANCIES.md (Ch. 8)](#ch-62) | Katalog **`DEP-DISC-01..24`** & **`INFRA-UNK-01..12`** | Deploy Discrepancies | `55`–`61`, `63`, `66`, `67` | Ya | Ya | — |
| **63** | [63-PHASE-H-DEPLOYMENT-ENVIRONMENT-REPORT.md (Ch. 9)](#ch-63) | Laporan Phase H, statistik & batas infrastruktur | Governance H | `55`–`62`, `README.md` | Ya | Ya | — |

---

## 3. Audit Navigasi, Kesenjangan & Duplikasi

### 3.1 Struktur Navigasi *Hub-and-Spoke* Satu Arah
Audit tautan internal terhadap seluruh 64 berkas menunjukkan pola navigasi **satu arah** (*hub-and-spoke*):
- **Dokumen hub dengan tautan keluar lengkap:** `README.md` *(Master Index)* serta dokumen *Overview* (`06`, `12`, `21`, `31`, `39`, `46`, `55`) dan dokumen *Report*/*Catalog* (`05`, `11`, `20`, `30`, `38`, `44`, `45`, `54`, `62`, `63`).
- **Dokumen daun (*leaf docs*) tanpa tautan keluar:** **44 dokumen** sub-topik (`01`–`04`, `07`, `09`–`10`, `13`–`19`, `22`–`29`, `32`–`37`, `40`–`41`, `43`, `47`–`53`, `56`–`60`) memiliki **0 tautan keluar `./`** di isinya (kecuali beberapa tautan ke `32` di `42` atau `44` di `61`). Akibatnya, pembaca yang membuka langsung `16`, `27`, `35`, atau `50` (sama-sama membahas Finance) tidak otomatis diarahkan ke dokumen pasangannya di fase lain tanpa kembali ke `README.md`. Masalah navigasi ini diselesaikan di [68-CANONICAL-TECHNICAL-REFERENCE-MAP.md (Ch. 12)](#ch-68).

### 3.2 Pemetaan Tumpang Tindih (*Overlapping Coverage*) yang Sah vs Berlebihan
Pembahasan berlapis antar-fase memang disengaja karena setiap fase memakai perspektif berbeda (*Workflow* C -> *Data Flow* D -> *API Contract* E -> *Security* F -> *Business Logic* G -> *Deployment* H). Meski demikian, ditemukan **5 area *overlap* padat** yang memerlukan titik rujukan kanonis tunggal:
1. **Transport Klien (*Direct Fetch* vs *ApiProvider*):** Dijelaskan berulang di `03`, `05`, `21`, `22`, `30`, `32`, `36`, dan `37`.
2. **Tiket Akses Dokumen *In-Memory* (`60s` TTL) & `document_tickets`:** Dijelaskan berulang di `06`, `11`, `18`, `20`, `28`, `36`, `42`, `59`, dan `61`.
3. **Dua Jalur Verifikasi Pembayaran (`verifyPayment` vs `verifyInvoicePaymentAtomic`):** Dibahas di `16`, `20`, `27`, `30`, `35`, `50`, dan `53`.
4. **SMTP Stub (`notificationConfigService` + `notification_logs`):** Dibahas di `01`, `02`, `05`, `18`, `20`, `28`, `33`, `37`, `41`, `42`, `56`, dan `62`.
5. **Konfigurasi Lingkungan & Reverse Proxy (`NODE_ENV`, `TRUST_PROXY`, `CORS_ORIGIN`, `MulterError`):** Dibahas di `31`, `37`, `39`, `40`, `43`, `44`, `56`, `59`, `61`, dan `62`.

### 3.3 Kesenjangan Dokumentasi yang Teridentifikasi (*Documentation Gaps*)
1. **Skrip Pemeliharaan DB Ad-Hoc di `scripts/`:** Skrip rekonsiliasi historis (`scripts/reconcile-historical-inv-1126.ts`, `scripts/reconcile-invoices.ts`, `scripts/verify_p0_stability.ts`, `scripts/verify_uploads_manifest.cjs`) sempat disentuh sekilas di Phase H, namun tidak dibahas mendetail karena di luar jalur runtime server utama.
2. **Frontend *Customer Portal* Eksternal:** Seluruh komponen UI publik yang mengonsumsi `/api/v1/public/*` tidak berada di repositori `sun89-birojasa-be` (status tetap **Unknown**).
3. **Ketiadaan Indeks Terpusat Aturan Internal (`BD-*`, `PF-*`, `M1–M5`):** Beberapa dokumen (`10`, `15`, `18`, `20`, `43`, `47`, `52`) mengutip kode aturan internal dari komentar kode/fase audit terdahulu tanpa kamus terpadu sebelum Phase I.

# Chapter 11: Cross-Document Consistency Audit (XDOC-01–XDOC-16) {#ch-65}

<div class="source-trace">Primary Source: docs/technical-documentation/65-CROSS-DOCUMENT-CONSISTENCY-AUDIT.md</div>


## 1. Ringkasan Matriks Audit 13 Dimensi Lintas-Fase

| No | Pasangan Dimensi Audit | Status Konsistensi | Temuan Terkait | Ringkasan Hasil |
| --- | --- | --- | --- | --- |
| **1** | System Architecture (`01`) vs FE/BE Architecture (`03`, `04`) | **Sebagian Konsisten** | `XDOC-01`, `XDOC-07` | Arsitektur tinggi konsisten, tetapi rincian jumlah modul route/controller & topologi deployment awal perlu diselaraskan terhadap Phase E & H. |
| **2** | Database Schema (`06`–`11`) vs Business Workflow (`12`–`20`) | **Inkonsistensi Ringan** | `XDOC-02`, `XDOC-04`, `XDOC-16` | Selisih label Domain 6 (`10` vs `11`); 4 tabel `Partially confirmed` di Phase B baru dipastikan *non-runtime* di Phase C; konsep `deletion_ledger` belum ada di DDL. |
| **3** | Database Relationships (`07`–`09`) vs Data Flow (`21`–`28`) | **Konsisten** | — | Pemisahan 55 DDL FK vs relasi logis (`data_json`, kolom teks kas, `order_no` invoice) konsisten dengan `mapRowToOrder` dan *read-time enrichment*. |
| **4** | User Flow (`12`–`20`) vs API Documentation (`31`–`38`) | **Inkonsistensi Sedang** | `XDOC-01`, `XDOC-03`, `XDOC-05`, `XDOC-16` | Rincian endpoint *dead-code* UI, `pricingStore` `/samsat/offices` direct fetch, serta hitungan sub-judul di `31`/`32`/`34` perlu penyelarasan angka. |
| **5** | API Contract (`31`–`37`) vs Business Logic (`46`–`53`) | **Konsisten + Overlap** | `XDOC-12` | Kedua fase sepakat pada kontrak aktual, termasuk `API-DISC-*` vs `BL-DISC-*`, namun referensi silang antar-ID belum terhubung dua arah. |
| **6** | Auth & Authz (`39`–`41`) vs API Permissions & Workflows (`12`, `33`, `47`) | **Inkonsistensi Nyata (Kode & Dok)** | `XDOC-03`, `XDOC-10` | Konflik `admin` vs `administrator (SVP)` pada koreksi order & Stage 6 rollback (`SEC-01`, `SEC-15`, `BL-DISC-06`), serta angka `163` vs `166` di `42`. |
| **7** | Business Logic (`46`–`53`) vs Transaction Integrity & DB (`06`, `24`, `51`, `58`) | **Konsisten** | `XDOC-14` | Seluruh fase sejalan pada `runInTransaction`, namun klaim runbook `closeDb()` *flush WAL* dibantah oleh `58`. |
| **8** | Security Findings (`39`–`45`) vs Deployment & Infra (`55`–`62`) | **Konsisten + Penguatan** | `XDOC-08`, `XDOC-09`, `XDOC-12` | Phase H memperkuat `SEC-07`, `SEC-18`, dan `API-DISC-01` dengan bukti Nginx/Caddy/systemd (`DEP-DISC-07`, `10`, `11`, `12`, `20`). |
| **9** | Environment Config (`56`) vs Documented Deployment (`02`, `docs/deployment.md`) | **Kontradiksi Nyata** | `XDOC-07`, `XDOC-08`, `XDOC-15` | `docs/deployment.md` & `production-runbook.md` tertinggal dibanding `deploy/`, `package.json`, dan `env.ts`. |
| **10** | File/Document Access (`18`, `28`, `36`) vs Storage & Security (`42`, `43`, `59`) | **Inkonsistensi Kecil** | `XDOC-09` | Konsisten pada tiket *in-memory* 60s & *non-atomic `writeFile`*, namun batas payload dikutip `5 MB` vs `10 MB` vs `50 MB`. |
| **11** | Finance Rules & Formulas (`50`) vs Business Logic (`48`, `49`) & DB (`08`, `27`) | **Konsisten** | `XDOC-16` | Seluruh formula `FIN-*`, dual payment verification (`BL-DISC-15`), & Laba Rugi diverifikasi konsisten hingga ke kolom tabel. |
| **12** | Messenger Workflow (`15`, `26`) vs Order & Finance Data (`14`, `16`, `52`) | **Konsisten** | `XDOC-11` | Sama-sama mencatat tugas kurir berasal dari `orders.data_json`, `biayaJasa=0`, `BD-WF-01`, dan reimbursement ke `kas_messenger`. |
| **13** | Discrepancy IDs vs References Across Phases | **Cukup Konsisten** | `XDOC-11`, `XDOC-12`, `XDOC-13` | ID unik terjaga di masing-masing katalog (`API-DISC`, `SEC`, `BL-DISC`, `DEP-DISC`), tetapi Phase D tidak memakai ID numerik dan tautan silang antar-fase masih parsial. |

---

## 2. Katalog Temuan Audit Lintas-Dokumen (`XDOC-01` s.d. `XDOC-16`)

### 2.1 Temuan Prioritas Tinggi & Sedang (`XDOC-01`, `03`, `06`–`10`, `12`–`15`)

| ID | Prioritas | Dokumen Terlibat | Ketidaksesuaian Spesifik | Bukti & Verifikasi Statis | Dampak & Resolusi Dokumentasi Disarankan | Status |
| --- | --- | --- | --- | --- | --- | --- |
| **`XDOC-01`** | **Medium** | `02-TECHNICAL-INVENTORY.md` *(Vol. I, Ch. 2)*, `04-BACKEND-ARCHITECTURE.md` *(Vol. I, Ch. 4)*, `05-PHASE-A-SYSTEM-MAPPING-REPORT.md` *(Vol. I, Ch. 5)*, `20-PHASE-C-WORKFLOW-REPORT.md` *(Vol. I, Ch. 20)*, `21-APPLICATION-DATA-FLOW-OVERVIEW.md` *(Vol. I, Ch. 21)*, `31-API-DOCUMENTATION-OVERVIEW.md` *(Vol. I, Ch. 31)* | Hitungan modul route/controller berbeda: `02` & `05` menyebut **17 route, 17 controller**, `04:88-89` diagram menulis `16 modul internal + publicController.ts`, `20:23` menulis **`18 berkas`** di `routes/*.ts` & `controllers/*.ts`, dan `21:47` menulis `17 Router Mounts`. | Inspeksi langsung direktori `server/src/routes/*.ts` & `server/src/controllers/*.ts` memverifikasi ada tepat **17 berkas route** (mengekspor **18 router** karena `wilayahRoutes.ts` mengekspor 2 router, dipasang via **20 `app.use()`**), **17 berkas controller**, **21 service**, **17 repository**. | Angka `18 berkas` di `20:23` merupakan kekeliruan hitung berkas vs jumlah router; rujukan kanonik ditetapkan ke `31:3,42` (`17 berkas / 18 router / 20 mount`). | **Verified** |
| **`XDOC-02`** | **Low** | `06-DATABASE-OVERVIEW.md` *(Vol. I, Ch. 6)*, `08-DATA-DICTIONARY.md` *(Vol. I, Ch. 8)* | `06:47` melabeli Domain 6 sebagai `(10 tabel)`, padahal daftar tabel di bawahnya dan `08:15` memuat **11 tabel** (`7 aktif + 4 legacy`). | Penjumlahan 9 domain: `3+3+5+3+8+11+3+4+3 = 43` tabel (jika `10`, jumlah menjadi `42`). | Gunakan angka **11 tabel** pada Domain 6 sebagai rujukan kanonik (selaras dengan total 43 tabel). | **Verified** |
| **`XDOC-03`** | **Medium** | `31-API-DOCUMENTATION-OVERVIEW.md` *(Vol. I, Ch. 31)*, `32-API-ENDPOINT-INVENTORY.md` *(Vol. I, Ch. 32)*, `34-ORDER-MESSENGER-API.md` *(Vol. I, Ch. 34)*, `38-PHASE-E-API-DOCUMENTATION-REPORT.md` *(Vol. I, Ch. 38)*, `42-ENDPOINT-ACCESS-CONTROL-SECURITY-REVIEW.md` *(Vol. II, Ch. 4)* | Ketidakkonsistenan aritmetika internal Phase E & F: (a) `31:25-27` menyebut 7 alias internal vs `32:347`/`38:29` menyebut **9**; (b) `32:11-19` baris ringkasan berjumlah `~173` meski tabel bernomor **183**; (c) `34:58` menulis `(6 Endpoints)` untuk 5 baris (`#18–#22`) & `34:79` `(12 Routes)` untuk 13 baris; (d) `42:44` menulis `163 route internal kanonik` sementara tabelnya `42:48-53` berjumlah **166** (memasukkan 3 health probe) dan diagram `42:14` menulis `Order (38 route)` vs tabel `36`. | Verifikasi langsung baris tabel `32`, `34`, dan `42`: total endpoint kanonik kode tetap **183** (`166 internal/health + 17 public`) + **22 alias mount** = **205**, dan alias path/method internal berjumlah **9**. | Catat selisih aritmetika editorial ini di `66`/`68` tanpa mengubah penomoran dokumen asli; rujuk angka kanonik **183 / 205**. | **Verified** |
| **`XDOC-04`** | **Low** | `11-PHASE-B-DATABASE-REPORT.md` *(Vol. I, Ch. 11)*, `20-PHASE-C-WORKFLOW-REPORT.md` *(Vol. I, Ch. 20)*, `26-MESSENGER-DATA-FLOW.md` *(Vol. I, Ch. 26)*, `27-FINANCE-DATA-FLOW.md` *(Vol. I, Ch. 27)*, `28-MASTER-DATA-AUTH-DOCUMENT-DATA-FLOW.md` *(Vol. I, Ch. 28)* | `11 §5` menandai `internal_transfers`, `laba_rugi_snapshots`, `messenger_tasks`, dan `document_tickets` sebagai *Partially confirmed*, sedangkan `20 §4.2` & Phase D menandainya **Confirmed Tidak Dipakai Runtime**. | Perbedaan mencerminkan progres inspeksi lintas-fase: Phase B meninjau DDL/skema, Phase C–D menelusuri seluruh controller/service/UI pemanggilnya. Isi data historis di DB live tetap berstatus **Unknown**. | Tetapkan status gabungan: DDL ada, **Confirmed tidak dipakai runtime**, isi DB live **Unknown**. | **Verified** |
| **`XDOC-05`** | **Low** | `22-FRONTEND-DATA-FLOW.md` *(Vol. I, Ch. 22)*, `28-MASTER-DATA-AUTH-DOCUMENT-DATA-FLOW.md` *(Vol. I, Ch. 28)*, `31-API-DOCUMENTATION-OVERVIEW.md` *(Vol. I, Ch. 31)*, `32-API-ENDPOINT-INVENTORY.md` *(Vol. I, Ch. 32)*, `36-MASTER-DATA-DOCUMENT-PUBLIC-API.md` *(Vol. I, Ch. 36)* | `22:34` menempatkan `samsat-offices` di bawah `pricingStore → ApiPricingProvider`, padahal `28`, `31`, `32`, dan `36` memisahkan `GET /api/samsat/offices` (`ApiPricingProvider`) vs `POST/PUT/DELETE` (direct `fetch` di `pricingStore`). | Diverifikasi oleh inventaris endpoint `32:241-243` dan `36:66-68`. | Rujuk `32` & `36` untuk pemisahan transport baca vs tulis `/api/samsat/offices`. | **Verified** |
| **`XDOC-06`** | **Low** | `02-TECHNICAL-INVENTORY.md` *(Vol. I, Ch. 2)*, `06-DATABASE-OVERVIEW.md` *(Vol. I, Ch. 6)*, `17-MASTER-DATA-AND-ADMIN-WORKFLOW.md` *(Vol. I, Ch. 17)*, [58 (Ch. 4)](#ch-58) | Dokumen A–C menyebut **514 kabupaten/kota** & **515 kantor Samsat**, sedangkan `58` mencatat kondisi `seedDatabase()` di `seed.ts` memicu `INSERT OR REPLACE` bila `COUNT(*) < 514`. | Jumlah data aktual di `wilayahData.ts` (`SAMSAT_OFFICES_514`) berisi > 514 entri dengan batas pengecekan `< 514`. | Pertahankan penjelasan dua angka tersebut: **514** batas ambang seed check di `seed.ts` dan **515** kantor pada daftar data master (`06`, `17`). | **Verified** |
| **`XDOC-07`** | **High** | `01-SYSTEM-ARCHITECTURE.md` *(Vol. I, Ch. 1)*, `02-TECHNICAL-INVENTORY.md` *(Vol. I, Ch. 2)*, `05-PHASE-A-SYSTEM-MAPPING-REPORT.md` *(Vol. I, Ch. 5)*, [55 (Ch. 1)](#ch-55), [57 (Ch. 3)](#ch-57), [58 (Ch. 4)](#ch-58), [62 (Ch. 8)](#ch-62) | `02` & `05` sempat menyimpulkan topologi *deployment* sebagai *Partially confirmed* dengan merujuk `docs/deployment.md`, `docs/production-runbook.md`, dan komentar Hostinger di `build-server.mjs`. Phase H mengonfirmasi kontradiksi tajam antara `docs/` (`/var/www/adminsunbirojasa`, `sun89.service`, Node `>=20.18.0`, retensi 24h/30d/12m) dengan `deploy/` & `package.json` (`/opt/admin-sun89`, `admin-sun89.service`, Node `>=22.0.0`, `tsx`, tanpa `scripts/` di paket rilis). | Diverifikasi langsung oleh Phase H pada `package.json`, `deploy/*`, `scripts/package-release.ts`, dan `docs/*` (`DEP-DISC-01..06, 17, 24`). | Gunakan Phase H (`55`–`62`) sebagai referensi aktual artefak `deploy/`, sementara infrastruktur host terpasang tetap berstatus `INFRA-UNK-01..12`. | **Verified** |
| **`XDOC-08`** | **High** | `31-API-DOCUMENTATION-OVERVIEW.md` *(Vol. I, Ch. 31)*, `37-API-ERRORS-CONTRACTS-DISCREPANCIES.md` *(Vol. I, Ch. 37)*, `43-PUBLIC-API-SECURITY-BOUNDARY.md` *(Vol. II, Ch. 5)*, [56 (Ch. 2)](#ch-56), [61 (Ch. 7)](#ch-61) | Domain produksi & CORS tidak selaras: `admin.sun89birojasa.com` / `sun89birojasa.com` (`env.ts`, `.env.production.template`) vs `admin.birojasa.com` (`admin-sun89.conf`, `Caddyfile`, `docs/`); selain itu `app.ts:75` menghilangkan `Idempotency-Key` & `X-Expected-Version` dari `allowedHeaders`. | Diverifikasi pada `env.ts:312`, `app.ts:75`, `deploy/nginx/admin-sun89.conf`, `deploy/caddy/Caddyfile`, `deploy/.env.production.template:24`. | Lacak sebagai temuan terkonfirmasi `API-DISC-01` & `DEP-DISC-11`; nilai produksi aktual tercatat di `INFRA-UNK-03` & `INFRA-UNK-07`. | **Verified** |
| **`XDOC-09`** | **Medium** | `36-MASTER-DATA-DOCUMENT-PUBLIC-API.md` *(Vol. I, Ch. 36)*, `37-API-ERRORS-CONTRACTS-DISCREPANCIES.md` *(Vol. I, Ch. 37)*, `43-PUBLIC-API-SECURITY-BOUNDARY.md` *(Vol. II, Ch. 5)*, [56 (Ch. 2)](#ch-56), [59 (Ch. 5)](#ch-59) | Batas ukuran upload dikutip berbeda: `36:74` & `37:63` menulis **5 MB** (`CONFIG.MAX_FILE_SIZE_BYTES`), `43:71` mengutip fallback inline `publicRoutes.ts:46` (**10 MB**), sedangkan `56`/`59` menunjukkan `env.ts:266` memvalidasi hingga **50 MB**, dan Nginx/Caddy memutus pada **10M/10MB** untuk payload total 12 berkas. | Pembacaan `publicRoutes.ts:45-47` mengonfirmasi `CONFIG.MAX_FILE_SIZE_BYTES \|\| 10 * 1024 * 1024` (sehingga jika env valid 5MB dipakai, batas per-file 5MB; hanya jika 0/falsy jatuh ke 10MB) + `files: 12`, sementara proxy membatasi total body 10M. | Dokumentasikan hierarki batas efektif: Proxy `10M/10MB` total request < `MAX_FILE_SIZE_BYTES` (default 5MB, plafon `env.ts` 50MB) per file. | **Verified** |
| **`XDOC-10`** | **Medium** | `08-DATA-DICTIONARY.md` *(Vol. I, Ch. 8)*, `12-USER-FLOW-OVERVIEW.md` *(Vol. I, Ch. 12)*, `14-ORDER-WORKFLOW.md` *(Vol. I, Ch. 14)*, `41-AUTHORIZATION-RBAC-PERMISSION-ENFORCEMENT.md` *(Vol. II, Ch. 3)*, `47-ORDER-LIFECYCLE-BUSINESS-RULES.md` *(Vol. II, Ch. 9)*, `52-MASTER-DATA-MESSENGER-BUSINESS-RULES.md` *(Vol. II, Ch. 14)*, [58 (Ch. 4)](#ch-58) | Penamaan peran beririsan antara `"administrator"` (role kanonik), `"SVP"` (`jabatan` & kode), `"SPV"` (UI Stage 6), dan `"svp"` (legacy DB menunggu migrasi manual `2026-11-15-001`), plus kontradiksi implementasi pada `SEC-01`, `SEC-10`, `SEC-11`, dan `SEC-15`/`BL-DISC-06`. | Diverifikasi di Phase B, C, F, G, H; status apakah migrasi `2026-11-15-001` sudah dijalankan di DB live tetap `Unknown`. | Gunakan `"administrator (SVP)"` saat merujuk peran puncak dalam dokumentasi teknis lintas-modul. | **Verified** |
| **`XDOC-11`** | **Low** | `10-DATABASE-MIGRATIONS.md` *(Vol. I, Ch. 10)*, `15-MESSENGER-WORKFLOW.md` *(Vol. I, Ch. 15)*, `18-DOCUMENT-NOTIFICATION-AND-AUDIT-WORKFLOW.md` *(Vol. I, Ch. 18)*, `20-PHASE-C-WORKFLOW-REPORT.md` *(Vol. I, Ch. 20)*, `43-PUBLIC-API-SECURITY-BOUNDARY.md` *(Vol. II, Ch. 5)*, `47-ORDER-LIFECYCLE-BUSINESS-RULES.md` *(Vol. II, Ch. 9)*, `52-MASTER-DATA-MESSENGER-BUSINESS-RULES.md` *(Vol. II, Ch. 14)* | Penggunaan ID aturan internal tanpa indeks induk (`BD-WF-01`, `BD-RBAC-01`, `BD-FIN-03`, `PUB-02`, `BD-01..09`, `PF-01..11`, `M1–M5`). | Tersebar di teks dokumen tanpa satu tabel indeks penyatu. | Dipetakan resmi pada [66-MASTER-DISCREPANCY-REGISTRY.md (Ch. 15)](#ch-66) dan [68-CANONICAL-TECHNICAL-REFERENCE-MAP.md (Ch. 12)](#ch-68). | **Verified** |
| **`XDOC-12`** | **Medium** | `30-PHASE-D-DATA-FLOW-REPORT.md` *(Vol. I, Ch. 30)*, `37-API-ERRORS-CONTRACTS-DISCREPANCIES.md` *(Vol. I, Ch. 37)*, `44-SECURITY-FINDINGS-DISCREPANCIES.md` *(Vol. II, Ch. 6)*, `53-BUSINESS-LOGIC-DISCREPANCIES-CANONICAL-RULES.md` *(Vol. II, Ch. 15)*, [62 (Ch. 8)](#ch-62) | Satu cacat aplikasi sering muncul dengan 2–3 ID berbeda lintas fase (mis. `API-DISC-14` vs `SEC-18`; `API-DISC-15` vs `SEC-12`; `API-DISC-16` vs `SEC-08`; `SEC-15` vs `BL-DISC-06,21,23`; `DEP-DISC-07` vs `SEC-07`; Phase D vs `BL-DISC-15,17,22,25`) tanpa matriks keterlacakan tunggal. | Teramati langsung saat membandingkan tabel `30 §4`, `37 §3.1`, `44`, `53`, dan `62`. | Disatukan lewat **Cross-Phase Traceability Clusters (`XREF-01` s.d. `XREF-14`)** di [66 (Ch. 15)](#ch-66). | **Verified** |
| **`XDOC-13`** | **Medium** | Seluruh `01`–`62` (khususnya 44 dokumen *leaf*) | Tautan silang antar-fase asimetris (*hub-and-spoke* satu arah): 44 berkas sub-topik memiliki `0` tautan keluar ke dokumen terkait di fase lain. | Hasil audit skrip struktural pada seluruh 64 berkas Markdown. | Dituntaskan melalui peta navigasi di [68 (Ch. 12)](#ch-68) dan standar di [69 (Ch. 13)](#ch-69). | **Verified** |
| **`XDOC-14`** | **Medium** | `docs/production-runbook.md:103` & referensi Phase A vs [58 (Ch. 4)](#ch-58), [62 (Ch. 8)](#ch-62) | Klaim runbook bahwa `closeDb()` mengeksekusi flush WAL ke disk bertolak belakang dengan temuan Phase H bahwa `closeDb()` hanya memanggil `_db.close()` tanpa `PRAGMA wal_checkpoint`, serta nol margin antara Node `10000ms` dan systemd `TimeoutStopSec=10`. | Diverifikasi di `db.ts:380-390`, `server.ts:37`, `deploy/admin-sun89.service:15` (`DEP-DISC-13`). | Tandai pernyataan runbook sebagai *outdated/unverified vs source*; rujuk `58` untuk perilaku aktual. | **Verified** |
| **`XDOC-15`** | **Medium** | `33-AUTH-AUTHORIZATION-MIDDLEWARE-API.md` *(Vol. I, Ch. 33)*, `35-FINANCE-API.md` *(Vol. I, Ch. 35)*, `43-PUBLIC-API-SECURITY-BOUNDARY.md` *(Vol. II, Ch. 5)*, [56 (Ch. 2)](#ch-56), [61 (Ch. 7)](#ch-61) | Inkonsistensi dokumentasi & komentar rate limit: JSDoc `rateLimiter.ts:125` menulis default prod `600`, sedangkan `env.ts:336` & Phase E/F/H mencatat `3000`; `.env.production.template` mencantumkan 4 variabel alias lama yang tidak dibaca aplikasi; `financialOperationLimiter` dipastikan tidak ada. | Diverifikasi pada `env.ts:336`, `rateLimiter.ts:125`, `deploy/.env.production.template:40-43` (`DEP-DISC-08`, `09`). | Tetapkan `3000` (prod) / `5000` (dev) per 15 menit pada `apiRateLimiter` sebagai perilaku kanonik kode. | **Verified** |
| **`XDOC-16`** | **Low** | `12-USER-FLOW-OVERVIEW.md` *(Vol. I, Ch. 12)*, `16-FINANCE-WORKFLOW.md` *(Vol. I, Ch. 16)*, `32-API-ENDPOINT-INVENTORY.md` *(Vol. I, Ch. 32)*, `37-API-ERRORS-CONTRACTS-DISCREPANCIES.md` *(Vol. I, Ch. 37)*, `50-FINANCE-BUSINESS-LOGIC.md` *(Vol. II, Ch. 12)*, `53-BUSINESS-LOGIC-DISCREPANCIES-CANONICAL-RULES.md` *(Vol. II, Ch. 15)* | Istilah/rute yang tidak berpasangan secara seragam: `12:29` menyebut `PUT /api/orders/:orderNo` di narasi alur; `16` menyinggung `deletion_ledger` sebelum `50` & `53` (`BL-DISC-21`) memastikan tabel tersebut tidak ada (memakai `audit_logs` + `idempotency_keys`); `openapi.yaml` memuat `PUT /pengeluaran/:id` yang tidak ada di kode. | Diverifikasi lintas Phase B, C, E, G. | Rujuk `08-DATA-DICTIONARY.md` *(Vol. I, Ch. 8)* (43 tabel) dan `32-API-ENDPOINT-INVENTORY.md` *(Vol. I, Ch. 32)* (183 endpoint) sebagai pagar kebenaran eksistensi entitas/rute. | **Verified** |

---

## 3. Kesimpulan Audit Konsistensi

Tidak ditemukan kontradiksi fatal yang membatalkan arsitektur utama sistem pada Phase A–H; **mayoritas besar (90%+) temuan antar-fase saling menguatkan** (misalnya bypass controller/provider yang dipetakan di A & D terbukti memicu *contract drift* di E, temuan otorisasi di F, inkonsistensi kalkulasi di G, dan risiko lingkungan di H). Inkonsistensi yang ada umumnya berupa:
1. **Pergeseran hitungan editorial/ringkasan** (`XDOC-01`–`03`) yang mudah ditambal lewat peta rujukan tunggal [68 (Ch. 12)](#ch-68).
2. **Keusangan dokumen operasional historis (`openapi.yaml`, `docs/deployment.md`, `docs/production-runbook.md`)** (`XDOC-07`, `XDOC-08`, `XDOC-14`, `XDOC-15`).
3. **Duplikasi pelaporan isu yang sama lintas perspektif** (`XDOC-12`), yang disatukan keterlacakannya dalam [66-MASTER-DISCREPANCY-REGISTRY.md (Ch. 15)](#ch-66).

# Chapter 12: Canonical Technical Reference Map {#ch-68}

<div class="source-trace">Primary Source: docs/technical-documentation/68-CANONICAL-TECHNICAL-REFERENCE-MAP.md</div>


## 1. Peta Hubungan Domain Teknis

<!-- DIAGRAM: D-68-01 | Peta Hubungan Domain Teknis (Source: 68-CANONICAL-TECHNICAL-REFERENCE-MAP.md) -->


---

## 2. Peta Rujukan Teknis per Domain Utama

| Domain Teknis | Dokumen Awal Direkomendasikan | Dokumen Pendukung Lintas-Fase | Catatan Penunjukan / Ruang Lingkup |
| --- | --- | --- | --- |
| **1. System Architecture** | `01-SYSTEM-ARCHITECTURE.md` *(Vol. I, Ch. 1)* | `02-TECHNICAL-INVENTORY.md` *(Vol. I, Ch. 2)*, `05-PHASE-A-SYSTEM-MAPPING-REPORT.md` *(Vol. I, Ch. 5)*, [55-DEPLOYMENT-ARCHITECTURE-OVERVIEW.md (Ch. 1)](#ch-55) | `01` memetakan stack & batas sistem tingkat tinggi; untuk realitas artefak `deploy/`, rujuk juga `55`. |
| **2. Frontend** | `03-FRONTEND-ARCHITECTURE.md` *(Vol. I, Ch. 3)* | `22-FRONTEND-DATA-FLOW.md` *(Vol. I, Ch. 22)*, `13-AUTHENTICATION-AND-APPLICATION-FLOW.md` *(Vol. I, Ch. 13)*, `29-SYNCHRONIZATION-ERROR-AND-RECOVERY-FLOW.md` *(Vol. I, Ch. 29)* | `03` menjelaskan struktur komponen & store; `22` & `29` mendetailkan transport *Repository vs Direct Fetch*, token drift, & `LiveSyncManager`. |
| **3. Backend** | `04-BACKEND-ARCHITECTURE.md` *(Vol. I, Ch. 4)* | `23-API-REQUEST-LIFECYCLE.md` *(Vol. I, Ch. 23)*, `24-BACKEND-DATA-FLOW.md` *(Vol. I, Ch. 24)*, `31-API-DOCUMENTATION-OVERVIEW.md` *(Vol. I, Ch. 31)* | Untuk hitungan tepat berkas & mount (`17` file / `18` router / `20` mount), utamakan `31-API-DOCUMENTATION-OVERVIEW.md` *(Vol. I, Ch. 31)* (`XDOC-01`). |
| **4. Database (Schema, ERD, JSON, Migrasi)** | `06-DATABASE-OVERVIEW.md` *(Vol. I, Ch. 6)* | `08-DATA-DICTIONARY.md` *(Vol. I, Ch. 8)* *(kamus 43 tabel)*, `07-ENTITY-RELATIONSHIP-DIAGRAM.md` *(Vol. I, Ch. 7)*, `09-JSON-AND-SEMISTRUCTURED-DATA.md` *(Vol. I, Ch. 9)*, `10-DATABASE-MIGRATIONS.md` *(Vol. I, Ch. 10)*, [58-DATABASE-DEPLOYMENT-PERSISTENCE.md (Ch. 4)](#ch-58) | `08` adalah referensi kolom/FK/indeks terdalam; untuk jumlah tabel Domain 6 gunakan **11** (`XDOC-02`); untuk runtime migrasi rujuk `10` + `58`. |
| **5. Order Lifecycle** | `47-ORDER-LIFECYCLE-BUSINESS-RULES.md` *(Vol. II, Ch. 9)* | `14-ORDER-WORKFLOW.md` *(Vol. I, Ch. 14)*, `25-ORDER-DATA-FLOW.md` *(Vol. I, Ch. 25)*, `34-ORDER-MESSENGER-API.md` *(Vol. I, Ch. 34)* | `47` memuat aturan bisnis Stage 1–8 & `Datang Langsung`; `14` memetakan alur UI; `25` memetakan 28/26 kolom SQL vs `data_json`; `34` memuat kontrak 39 HTTP endpoint. |
| **6. Business Workflow (Cross-Role)** | `12-USER-FLOW-OVERVIEW.md` *(Vol. I, Ch. 12)* | `19-CROSS-ROLE-AND-EXCEPTION-WORKFLOW.md` *(Vol. I, Ch. 19)*, `13-AUTHENTICATION-AND-APPLICATION-FLOW.md` *(Vol. I, Ch. 13)*, `14-ORDER-WORKFLOW.md` *(Vol. I, Ch. 14)*, `15-MESSENGER-WORKFLOW.md` *(Vol. I, Ch. 15)*, `16-FINANCE-WORKFLOW.md` *(Vol. I, Ch. 16)*, `17-MASTER-DATA-AND-ADMIN-WORKFLOW.md` *(Vol. I, Ch. 17)*, `18-DOCUMENT-NOTIFICATION-AND-AUDIT-WORKFLOW.md` *(Vol. I, Ch. 18)* | `12` & `19` memetakan 4 peran kanonik + 7 *handoff* `H1–H7` lintas modul. |
| **7. API** | `31-API-DOCUMENTATION-OVERVIEW.md` *(Vol. I, Ch. 31)* | `32-API-ENDPOINT-INVENTORY.md` *(Vol. I, Ch. 32)* *(katalog 183+22 endpoint)*, `33-AUTH-AUTHORIZATION-MIDDLEWARE-API.md` *(Vol. I, Ch. 33)*, `34-ORDER-MESSENGER-API.md` *(Vol. I, Ch. 34)*, `35-FINANCE-API.md` *(Vol. I, Ch. 35)*, `36-MASTER-DATA-DOCUMENT-PUBLIC-API.md` *(Vol. I, Ch. 36)*, `37-API-ERRORS-CONTRACTS-DISCREPANCIES.md` *(Vol. I, Ch. 37)* | Gunakan `32-API-ENDPOINT-INVENTORY.md` *(Vol. I, Ch. 32)* untuk mencari path endpoint spesifik; `37-API-ERRORS-CONTRACTS-DISCREPANCIES.md` *(Vol. I, Ch. 37)* untuk kontrak error & selisih `openapi.yaml`. |
| **8. Authentication & Authorization** | `40-AUTHENTICATION-JWT-ARCHITECTURE.md` *(Vol. II, Ch. 2)* & `41-AUTHORIZATION-RBAC-PERMISSION-ENFORCEMENT.md` *(Vol. II, Ch. 3)* | `13-AUTHENTICATION-AND-APPLICATION-FLOW.md` *(Vol. I, Ch. 13)*, `33-AUTH-AUTHORIZATION-MIDDLEWARE-API.md` *(Vol. I, Ch. 33)*, `28-MASTER-DATA-AUTH-DOCUMENT-DATA-FLOW.md` *(Vol. I, Ch. 28)* | `40` menelusuri PBKDF2-SHA512 & JWT HS256; `41` menelusuri `role_permissions`, `requireStageAuthority`, & kontradiksi guard FE vs BE. |
| **9. Security Architecture & Findings** | `39-SECURITY-ARCHITECTURE-OVERVIEW.md` *(Vol. II, Ch. 1)* | `42-ENDPOINT-ACCESS-CONTROL-SECURITY-REVIEW.md` *(Vol. II, Ch. 4)*, `43-PUBLIC-API-SECURITY-BOUNDARY.md` *(Vol. II, Ch. 5)*, `44-SECURITY-FINDINGS-DISCREPANCIES.md` *(Vol. II, Ch. 6)*, `45-PHASE-F-SECURITY-AUDIT-REPORT.md` *(Vol. II, Ch. 7)* | `44` berisi katalog resmi `SEC-01`–`SEC-24` lengkap dengan bukti baris kode. |
| **10. Business Logic (Ikhtisar)** | `46-BUSINESS-LOGIC-OVERVIEW.md` *(Vol. II, Ch. 8)* | `47-ORDER-LIFECYCLE-BUSINESS-RULES.md` *(Vol. II, Ch. 9)*–`53-BUSINESS-LOGIC-DISCREPANCIES-CANONICAL-RULES.md` *(Vol. II, Ch. 15)*, `54-PHASE-G-BUSINESS-LOGIC-REPORT.md` *(Vol. II, Ch. 16)* | Peta ketergantungan lintas domain dan pembeda aturan kanonis vs varian. |
| **11. Pricing & Service Fees** | `48-PRICING-ESTIMATION-COST-CALCULATION.md` *(Vol. II, Ch. 10)* | `17-MASTER-DATA-AND-ADMIN-WORKFLOW.md` *(Vol. I, Ch. 17)*, `28-MASTER-DATA-AUTH-DOCUMENT-DATA-FLOW.md` *(Vol. I, Ch. 28)*, `36-MASTER-DATA-DOCUMENT-PUBLIC-API.md` *(Vol. I, Ch. 36)* | `48` merinci 4-gerbang tarif, **13 formula `EST-*`**, dan pembulatan publik vs admin. |
| **12. Samsat Operations & Cost Tracking** | `49-SAMSAT-COGS-COST-RECONCILIATION.md` *(Vol. II, Ch. 11)* | `14-ORDER-WORKFLOW.md` *(Vol. I, Ch. 14)*, `15-MESSENGER-WORKFLOW.md` *(Vol. I, Ch. 15)*, `25-ORDER-DATA-FLOW.md` *(Vol. I, Ch. 25)*, `48-PRICING-ESTIMATION-COST-CALCULATION.md` *(Vol. II, Ch. 10)* | `49` merinci **4 aturan `COGS-*`**, Stage 4 subprogress vs `PUT`, `verifyOrderCost`, & `order_cost_revisions`. |
| **13. Finance** | `50-FINANCE-BUSINESS-LOGIC.md` *(Vol. II, Ch. 12)* | `16-FINANCE-WORKFLOW.md` *(Vol. I, Ch. 16)*, `27-FINANCE-DATA-FLOW.md` *(Vol. I, Ch. 27)*, `35-FINANCE-API.md` *(Vol. I, Ch. 35)* | `50` merinci **7 kelompok formula `FIN-*`** (invoice, kas berjalan WIB, cashback/refund OCC, Void, PnL); `27` & `35` memetakan alur & 32 endpoint-nya. |
| **14. Messenger** | `52-MASTER-DATA-MESSENGER-BUSINESS-RULES.md` *(Vol. II, Ch. 14)* | `15-MESSENGER-WORKFLOW.md` *(Vol. I, Ch. 15)*, `26-MESSENGER-DATA-FLOW.md` *(Vol. I, Ch. 26)*, `34-ORDER-MESSENGER-API.md` *(Vol. I, Ch. 34)* | `15` menjelaskan 4 tipe tugas & *Right of First Refusal*; `26` menelusuri `orders.data_json`; `52` mencatat aturan & penyimpangan adapter (`BL-DISC-26..29`). |
| **15. Master Data (Layanan, Wilayah, HR)** | `17-MASTER-DATA-AND-ADMIN-WORKFLOW.md` *(Vol. I, Ch. 17)* | `28-MASTER-DATA-AUTH-DOCUMENT-DATA-FLOW.md` *(Vol. I, Ch. 28)*, `36-MASTER-DATA-DOCUMENT-PUBLIC-API.md` *(Vol. I, Ch. 36)*, `52-MASTER-DATA-MESSENGER-BUSINESS-RULES.md` *(Vol. II, Ch. 14)* | Mencakup Layanan (`8` kanonik), Metode Bayar, Wilayah/Samsat (`514`/`515`), Karyawan/Users, & Permanent Erasure. |
| **16. Document & File Management** | [59-FILE-STORAGE-DOCUMENT-PERSISTENCE.md (Ch. 5)](#ch-59) | `18-DOCUMENT-NOTIFICATION-AND-AUDIT-WORKFLOW.md` *(Vol. I, Ch. 18)*, `28-MASTER-DATA-AUTH-DOCUMENT-DATA-FLOW.md` *(Vol. I, Ch. 28)*, `36-MASTER-DATA-DOCUMENT-PUBLIC-API.md` *(Vol. I, Ch. 36)*, `42-ENDPOINT-ACCESS-CONTROL-SECURITY-REVIEW.md` *(Vol. II, Ch. 4)* | `59` membahas persistensi disk, batas 10M, `file_deletion_jobs`, & tiket *in-memory*; `18` & `28` memetakan alur upload–preview–download. |
| **17. Transaction Integrity & Concurrency** | `51-TRANSACTION-INTEGRITY-MUTATION-PROTECTION.md` *(Vol. II, Ch. 13)* | `06-DATABASE-OVERVIEW.md` *(Vol. I, Ch. 6)*, `24-BACKEND-DATA-FLOW.md` *(Vol. I, Ch. 24)*, `29-SYNCHRONIZATION-ERROR-AND-RECOVERY-FLOW.md` *(Vol. I, Ch. 29)*, [58 (Ch. 4)](#ch-58) | `51` merangkum `runInTransaction` (`BEGIN IMMEDIATE`/`SAVEPOINT`), `idempotency_keys`, OCC, Web Locks, & karantina koneksi. |
| **18. Deployment & Build Pipeline** | [55-DEPLOYMENT-ARCHITECTURE-OVERVIEW.md (Ch. 1)](#ch-55) | [57-BUILD-DEPLOYMENT-WORKFLOW.md (Ch. 3)](#ch-57), [63-PHASE-H-DEPLOYMENT-ENVIRONMENT-REPORT.md (Ch. 9)](#ch-63) | Menggantikan pernyataan usang di `02`/`docs/deployment.md` berdasarkan pemeriksaan aktual `deploy/` & `scripts/`. |
| **19. Environment Configuration** | [56-ENVIRONMENT-CONFIGURATION-ARCHITECTURE.md (Ch. 2)](#ch-56) | `40-AUTHENTICATION-JWT-ARCHITECTURE.md` *(Vol. II, Ch. 2)*, [62 (Ch. 8)](#ch-62) | Katalog menyeluruh seluruh variabel `process.env.*` & `import.meta.env.*`, prioritas `loadEnvironmentFile()`, & celah `NODE_ENV`. |
| **20. Persistence (DB & Storage)** | [58-DATABASE-DEPLOYMENT-PERSISTENCE.md (Ch. 4)](#ch-58) & [59-FILE-STORAGE-DOCUMENT-PERSISTENCE.md (Ch. 5)](#ch-59) | `06-DATABASE-OVERVIEW.md` *(Vol. I, Ch. 6)*, `10-DATABASE-MIGRATIONS.md` *(Vol. I, Ch. 10)*, `51-TRANSACTION-INTEGRITY-MUTATION-PROTECTION.md` *(Vol. II, Ch. 13)* | Menggabungkan PRAGMA, *safety guards*, shutdown WAL, dan penyimpanan disk dokumen. |
| **21. Backup & Disaster Recovery** | [60-BACKUP-DISASTER-RECOVERY-ARCHITECTURE.md (Ch. 6)](#ch-60) | [57 (Ch. 3)](#ch-57), [58 (Ch. 4)](#ch-58), [62 (Ch. 8)](#ch-62) | Menjelaskan `VACUUM INTO`, `backup-offsite.sh`, `verify-dr.ts`, dan celah operasional restore. |
| **22. Infrastructure Boundaries & Proxy** | [61-NETWORK-PROXY-INFRASTRUCTURE-BOUNDARIES.md (Ch. 7)](#ch-61) | `39-SECURITY-ARCHITECTURE-OVERVIEW.md` *(Vol. II, Ch. 1)*, `43-PUBLIC-API-SECURITY-BOUNDARY.md` *(Vol. II, Ch. 5)*, [56 (Ch. 2)](#ch-56) | Perbandingan Nginx vs Caddy vs Express (`0.0.0.0:3001`), HSTS ganda, `TRUST_PROXY`, CORS, & relasi `SEC-*`. |
| **23. Discrepancies & Unknowns (Master)** | [66-MASTER-DISCREPANCY-REGISTRY.md (Ch. 15)](#ch-66) & [67-MASTER-UNKNOWN-LIMITATION-REGISTRY.md (Ch. 16)](#ch-67) | [65 (Ch. 11)](#ch-65), `30-PHASE-D-DATA-FLOW-REPORT.md` *(Vol. I, Ch. 30)*, `37-API-ERRORS-CONTRACTS-DISCREPANCIES.md` *(Vol. I, Ch. 37)*, `44-SECURITY-FINDINGS-DISCREPANCIES.md` *(Vol. II, Ch. 6)*, `53-BUSINESS-LOGIC-DISCREPANCIES-CANONICAL-RULES.md` *(Vol. II, Ch. 15)*, [62 (Ch. 8)](#ch-62) | `66` menyatukan 104 diskrepansi D–H; `67` menyatukan seluruh *unknowns* & batasan A–H; `65` mencatat 16 temuan inkonsistensi dokumen. |

---

## 3. Jalur Baca Cepat Berdasarkan Peran Pembaca

- **Backend / Full-Stack Developer Baru:** `01-SYSTEM-ARCHITECTURE.md` *(Vol. I, Ch. 1)* → `06-DATABASE-OVERVIEW.md` *(Vol. I, Ch. 6)* → `24-BACKEND-DATA-FLOW.md` *(Vol. I, Ch. 24)* → `32-API-ENDPOINT-INVENTORY.md` *(Vol. I, Ch. 32)* → `46-BUSINESS-LOGIC-OVERVIEW.md` *(Vol. II, Ch. 8)* → `51-TRANSACTION-INTEGRITY-MUTATION-PROTECTION.md` *(Vol. II, Ch. 13)*.
- **Security Reviewer / Auditor:** `39-SECURITY-ARCHITECTURE-OVERVIEW.md` *(Vol. II, Ch. 1)* → `40-AUTHENTICATION-JWT-ARCHITECTURE.md` *(Vol. II, Ch. 2)* → `41-AUTHORIZATION-RBAC-PERMISSION-ENFORCEMENT.md` *(Vol. II, Ch. 3)* → `42-ENDPOINT-ACCESS-CONTROL-SECURITY-REVIEW.md` *(Vol. II, Ch. 4)* → `43-PUBLIC-API-SECURITY-BOUNDARY.md` *(Vol. II, Ch. 5)* → `44-SECURITY-FINDINGS-DISCREPANCIES.md` *(Vol. II, Ch. 6)* → [61 (Ch. 7)](#ch-61).
- **DevOps / Release Maintainer:** [55 (Ch. 1)](#ch-55) → [56 (Ch. 2)](#ch-56) → [57 (Ch. 3)](#ch-57) → [58 (Ch. 4)](#ch-58) → [60 (Ch. 6)](#ch-60) → [62 (Ch. 8)](#ch-62).
- **Engineering Lead (Triage & Roadmap Perbaikan):** [65 (Ch. 11)](#ch-65) → [66 (Ch. 15)](#ch-66) *(fokus Klaster `XREF-01..14` & prioritas High)* → [67 (Ch. 16)](#ch-67).

# Chapter 13: Technical Documentation Quality & Maintenance Guideline {#ch-69}

<div class="source-trace">Primary Source: docs/technical-documentation/69-TECHNICAL-DOCUMENTATION-MAINTENANCE-GUIDELINE.md</div>


## 1. Evaluasi Kualitas Dokumentasi Teknis (Phase A–H)

| Dimensi Evaluasi | Kondisi Saat Ini | Kekuatan & Kelemahan Teramati |
| --- | --- | --- |
| **Penomoran & Konvensi Berkas** | **Sangat Baik** | Pola `NN-UPPER-KEBAB-CASE.md` berurutan rapi `01`–`70` + `README.md`; setiap fase ditutup dengan dokumen laporan penyelesaian (`05`, `11`, `20`, `30`, `38`, `45`, `54`, `63`, `70`). |
| **Konsistensi Terminologi** | **Baik (dengan catatan)** | Peran kanonik (`administrator`, `admin`, `finance`, `messenger`), 8 nama stage (`Stage 1–8`), serta 43 nama tabel SQL sudah seragam. Namun istilah `"administrator"` vs `"SVP"`/`"SPV"` dan `"Verifikasi Dokumen"` vs `"Verifikasi Fisik"` mewarisi dualitas dari kode sumber (`XDOC-10`). |
| **Kualitas Tautan Silang (*Cross-Reference*)** | **Perlu Perbaikan Navigasi** | Sebanyak **44 sub-dokumen** di Phase A–H berbentuk *leaf node* tanpa tautan keluar ke dokumen lintas-fase terkait (`XDOC-13`). [68 (Ch. 12)](#ch-68) kini menambal celah navigasi tersebut. |
| **Kualitas Diagram Mermaid** | **Baik** | Seluruh **62 blok Mermaid** di `01`–`63` bebas dari *unclosed fence* dan bebas tag HTML pada Phase H. Sebagian diagram lama tetap perlu dijaga agar label mengandung `()`/`[]` selalu diapit tanda kutip `"..."`. |
| **Konvensi ID Diskrepansi & Aturan** | **Baik (Hibrida di D)** | Phase E (`API-DISC-01..17`), F (`SEC-01..24`), G (`BL-DISC-01..30`), dan H (`DEP-DISC-01..24` + `INFRA-UNK-01..12`) memakai ID formal konsisten, sedangkan Phase D memakai judul tabel tanpa ID numerik (dinormalkan via indeks rujukan `PD-01..09` di [66 (Ch. 15)](#ch-66)). |
| **Ketergantungan Pembaruan Dokumen** | **Tinggi antar Fase** | Satu perubahan fitur (mis. penambahan endpoint + kolom tabel + aturan bisnis) menyentuh hingga 4–5 dokumen lintas fase sekaligus. |

---

## 2. Panduan Pemeliharaan Dokumentasi Praktis (*Living Documentation*)

Panduan ini dirancang ringan agar mudah diikuti saat *pull request* atau perubahan arsitektur tanpa menambah birokrasi berlebihan.

### 2.1 Matriks Ketergantungan Perubahan (*When X Changes, Update Y*)

| Jenis Perubahan pada Repositori | Dokumen Teknis yang Wajib Ditinjau & Diperbarui | Dokumen Ringkasan yang Ikut Terdampak |
| --- | --- | --- |
| **Perubahan skema SQLite, tabel, FK, JSON, atau skrip migrasi** (`schema.ts`, `migrations/*`) | `08-DATA-DICTIONARY.md` *(Vol. I, Ch. 8)*, `07-ENTITY-RELATIONSHIP-DIAGRAM.md` *(Vol. I, Ch. 7)*, `09-JSON-AND-SEMISTRUCTURED-DATA.md` *(Vol. I, Ch. 9)*, `10-DATABASE-MIGRATIONS.md` *(Vol. I, Ch. 10)*, [58 (Ch. 4)](#ch-58) | `06-DATABASE-OVERVIEW.md` *(Vol. I, Ch. 6)* |
| **Penambahan / perubahan / penghapusan endpoint HTTP atau validator** (`routes/*`, `controllers/*`, `validation.ts`) | `32-API-ENDPOINT-INVENTORY.md` *(Vol. I, Ch. 32)*, dokumen kontrak terkait (`33-AUTH-AUTHORIZATION-MIDDLEWARE-API.md` *(Vol. I, Ch. 33)* / `34-ORDER-MESSENGER-API.md` *(Vol. I, Ch. 34)* / `35-FINANCE-API.md` *(Vol. I, Ch. 35)* / `36-MASTER-DATA-DOCUMENT-PUBLIC-API.md` *(Vol. I, Ch. 36)*), `42-ENDPOINT-ACCESS-CONTROL-SECURITY-REVIEW.md` *(Vol. II, Ch. 4)* | `31-API-DOCUMENTATION-OVERVIEW.md` *(Vol. I, Ch. 31)*, `37-API-ERRORS-CONTRACTS-DISCREPANCIES.md` *(Vol. I, Ch. 37)* |
| **Perubahan autentikasi, JWT, RBAC, `defaultPermissions`, atau boundary publik** (`auth.ts`, `crypto.ts`, `publicController.ts`) | `40-AUTHENTICATION-JWT-ARCHITECTURE.md` *(Vol. II, Ch. 2)*, `41-AUTHORIZATION-RBAC-PERMISSION-ENFORCEMENT.md` *(Vol. II, Ch. 3)*, `43-PUBLIC-API-SECURITY-BOUNDARY.md` *(Vol. II, Ch. 5)*, `44-SECURITY-FINDINGS-DISCREPANCIES.md` *(Vol. II, Ch. 6)* | [66 (Ch. 15)](#ch-66) *(status `SEC-*`)* |
| **Perubahan aturan bisnis Stage 1–8, rumus estimasi, COGS, atau keuangan/kas** (`orderService`, `financeService`, `domain/*`) | `47-ORDER-LIFECYCLE-BUSINESS-RULES.md` *(Vol. II, Ch. 9)* / `48-PRICING-ESTIMATION-COST-CALCULATION.md` *(Vol. II, Ch. 10)* / `49-SAMSAT-COGS-COST-RECONCILIATION.md` *(Vol. II, Ch. 11)* / `50-FINANCE-BUSINESS-LOGIC.md` *(Vol. II, Ch. 12)* / `52-MASTER-DATA-MESSENGER-BUSINESS-RULES.md` *(Vol. II, Ch. 14)* | `53-BUSINESS-LOGIC-DISCREPANCIES-CANONICAL-RULES.md` *(Vol. II, Ch. 15)*, [66 (Ch. 15)](#ch-66) |
| **Perubahan `runInTransaction`, idempotensi, OCC, atau `useLiveSync`** | `51-TRANSACTION-INTEGRITY-MUTATION-PROTECTION.md` *(Vol. II, Ch. 13)*, `29-SYNCHRONIZATION-ERROR-AND-RECOVERY-FLOW.md` *(Vol. I, Ch. 29)* | [66 (Ch. 15)](#ch-66) |
| **Perubahan `env.ts`, `deploy/*`, `scripts/*`, storage, atau backup/DR** | [56 (Ch. 2)](#ch-56), [57 (Ch. 3)](#ch-57), [59 (Ch. 5)](#ch-59), [60 (Ch. 6)](#ch-60), [61 (Ch. 7)](#ch-61) | [62 (Ch. 8)](#ch-62), [66 (Ch. 15)](#ch-66) |
| **Temuan baru atau perbaikan diskrepansi (`API-DISC-*`, `SEC-*`, `BL-DISC-*`, `DEP-DISC-*`)** | Katalog fase asal (`37`, `44`, `53`, `62`) | [66 (Ch. 15)](#ch-66) & [68 (Ch. 12)](#ch-68) *(jika menambah file baru)* |

### 2.2 Aturan Praktis Penulisan & Pemutakhiran

1. **Standar Terminologi Lintas Dokumen:**
   - **Peran:** Gunakan `"administrator (SVP)"`, `"admin"`, `"finance"`, `"messenger"`, dan `"customer"` (Portal Publik).
   - **Tahap Order:** Sebut `Stage 1`–`Stage 8` dengan nama kanonis `src/domain/order/types.ts` (`Verifikasi`, `Penjadwalan`, `Verifikasi Dokumen`, `Proses Samsat`, `Verifikasi Ulang`, `Supervisi`, `Pengantaran`, `Dokumen Telah Diterima`).
   - **Tabel & Endpoint:** Selalu cocokkan nama tabel dengan `08-DATA-DICTIONARY.md` *(Vol. I, Ch. 8)* dan path HTTP dengan `32-API-ENDPOINT-INVENTORY.md` *(Vol. I, Ch. 32)*.
2. **Pemeliharaan Tautan Silang:**
   - Gunakan tautan relatif `./NN-NAMA-FILE.md` untuk dokumen di dalam `docs/technical-documentation/`, dan `file:///.../path#Lxx` untuk merujuk baris kode spesifik bila dibutuhkan.
   - Setiap dokumen baru wajib didaftarkan ke `README.md` *(Master Index)* dan [68-CANONICAL-TECHNICAL-REFERENCE-MAP.md (Ch. 12)](#ch-68).
3. **Mencatat Diskrepansi Baru vs Mengubah Status Diskrepansi Lama:**
   - **Jangan menghapus atau mengganti nomor ID yang sudah terbit** (`API-DISC-*`, `SEC-*`, `BL-DISC-*`, `DEP-DISC-*`). Jika satu isu selesai diperbaiki di kode, tambahkan kolom/catatan status perbaikan (*Verified Fixed* beserta referensi commit/PR atau hasil uji) sambil mempertahankan catatan historisnya.
   - Tambahkan ID baru secara berurutan di akhir katalog fase yang relevan (`API-DISC-18`, `SEC-25`, `BL-DISC-31`, `DEP-DISC-25`) lalu sinkronkan ke [66 (Ch. 15)](#ch-66).
4. **Standar Diagram Mermaid:**
   - Gunakan hanya tipe diagram terdukung (`flowchart`, `sequenceDiagram`, `stateDiagram-v2`, `classDiagram`, `erDiagram`).
   - Selalu apit teks label yang memakai tanda kurung `()` / `[]` / titik dua dengan kutip ganda (`node["Label (Info)"]`), dan **jangan pernah** menaruh tag HTML (`<br>`, `<b>`) atau placeholder `<...>` di dalam blok Mermaid.
5. **Memisahkan Fakta Terverifikasi, Inferensi, Perilaku Belum Diuji Runtime, dan *Unknown*:**
   - **Fakta terverifikasi statis:** Cantumkan berkas dan rentang baris kode sumber (*evidence*).
   - **Perilaku tidak teruji runtime:** Nyatakan eksplisit *"terverifikasi secara statis; belum diverifikasi saat runtime"*.
   - **Asumsi / Inferensi:** Tandai dengan label `[Inferred]` beserta dasar inferensinya.
   - **Unknown / Di luar jangkauan:** Masukkan ke [67-MASTER-UNKNOWN-LIMITATION-REGISTRY.md (Ch. 16)](#ch-67); **jangan menebak** isi `.env`, konfigurasi host produksi, atau klien eksternal yang berada di luar repositori.

# Chapter 14: Phase I Technical Consolidation Summary {#ch-70}

<div class="source-trace">Primary Source: docs/technical-documentation/70-PHASE-I-TECHNICAL-CONSOLIDATION-REPORT.md</div>


## 1. Dokumen yang Dihasilkan & Diperbarui

| Nomor | Dokumen | Tujuan & Isi Utama | Status |
| --- | --- | --- | --- |
| **64** | [64-TECHNICAL-DOCUMENTATION-COVERAGE-MAP.md (Ch. 10)](#ch-64) | Peta cakupan seluruh 64 dokumen (`README.md`, `01`–`63`), flag temuan/*unknown*, audit navigasi *hub-and-spoke* (44 *leaf docs*), tumpang tindih, & celah dokumentasi. | Selesai |
| **65** | [65-CROSS-DOCUMENT-CONSISTENCY-AUDIT.md (Ch. 11)](#ch-65) | Audit konsistensi lintas-fase pada 13 dimensi teknis serta **16 temuan inkonsistensi (`XDOC-01` s.d. `XDOC-16`)**. | Selesai |
| **66** | [66-MASTER-DISCREPANCY-REGISTRY.md (Ch. 15)](#ch-66) | Registri induk **104 diskrepansi Phase D–H** (`PD-01..09`, `API-DISC-01..17`, `SEC-01..24`, `BL-DISC-01..30`, `DEP-DISC-01..24`), **14 klaster `XREF-01..14`**, selisih `openapi.yaml`, & indeks aturan internal (`EST-*`, `COGS-*`, `FIN-*`, `BD-*`, `PF-*`, `M1–M5`, `PUB-02`). | Selesai |
| **67** | [67-MASTER-UNKNOWN-LIMITATION-REGISTRY.md (Ch. 16)](#ch-67) | Registri induk **44 item *unknown* & keterbatasan** (**32 `UNK-REG-01..32`** + **12 `INFRA-UNK-01..12`**) dalam 9 kategori dan 6 kelas epistemik. | Selesai |
| **68** | [68-CANONICAL-TECHNICAL-REFERENCE-MAP.md (Ch. 12)](#ch-68) | Peta navigasi kanonik untuk 23 domain utama beserta jalur baca cepat per peran. | Selesai |
| **69** | [69-TECHNICAL-DOCUMENTATION-MAINTENANCE-GUIDELINE.md (Ch. 13)](#ch-69) | Evaluasi kualitas/keterpeliharaan serta panduan praktis pembaruan dokumen, tautan, Mermaid, diskrepansi, & *unknowns*. | Selesai |
| **70** | [70-PHASE-I-TECHNICAL-CONSOLIDATION-REPORT.md (Ch. 14)](#ch-70) | Laporan penyelesaian Phase I, statistik konsolidasi, isu tak terselesaikan, verifikasi statis, & rekomendasi langkah berikut. | Selesai |
| **Index** | `README.md` *(Master Index)* | Diperbarui dengan status **Phase I (Selesai)**, Bagian **3I (`64`–`70`)**, & status final *Roadmap* A–I. | Selesai |

---

## 2. Penilaian Cakupan & Konsistensi Lintas-Dokumen

1. **Kelengkapan Cakupan Domain:** Seluruh aspek teknis utama yang dapat diverifikasi secara statis di repositori `sun89-birojasa-be` — arsitektur (`01`–`05`), basis data 43 tabel & 19 kolom JSON (`06`–`11`), alur kerja 4 peran + publik (`12`–`20`), aliran data & sinkronisasi (`21`–`30`), kontrak HTTP 183 endpoint kanonik + 22 mount alias = 205 endpoint (`31`–`38`), keamanan PBKDF2/JWT/RBAC/BOLA (`39`–`45`), logika bisnis & 24 formula (`46`–`54`), serta *deployment* & lingkungan (`55`–`63`) — kini terindeks dan tertaut secara menyeluruh.
2. **Hasil Audit Konsistensi (`65`):** Tidak ditemukan pertentangan fundamental atas perilaku kode yang diverifikasi statis; **16 temuan (`XDOC-01` s.d. `XDOC-16`)** terdiri atas 2 temuan High (`XDOC-07`, `XDOC-08` terkait keusangan `docs/deployment.md` & domain CORS vs artefak `deploy/`), 8 Medium (hitungan berkas/endpoint `XDOC-01`/`03`, terminologi peran `XDOC-10`, *overlap* ID lintas fase `XDOC-12`, navigasi *leaf* `XDOC-13`, `closeDb()` WAL `XDOC-14`, & rate limit JSDoc `XDOC-15`, batas upload `XDOC-09`), dan 6 Low (`XDOC-02`, `04`, `05`, `06`, `11`, `16`).
3. **Statistik Diskrepansi & Unknowns Terkonsolidasi:**
   - **Total diskrepansi kode/sistem (`66`):** **104 entri** (`9` Phase D `PD-01..09`, `17` Phase E `API-DISC-01..17`, `24` Phase F `SEC-01..24`, `30` Phase G `BL-DISC-01..30`, `24` Phase H `DEP-DISC-01..24`) seluruhnya berstatus **Confirmed** pada *baseline* statis dan belum diasumsikan selesai diperbaiki.
   - **Rincian Severity Asli (pada fase yang menetapkan severity):** Phase F (estimasi risiko statis): **0 Critical, 7 High, 11 Medium, 5 Low, 1 Informational**; Phase G: **3 High, 19 Medium, 8 Low**; sedangkan Phase D, E, & H tidak menetapkan label High/Medium/Low formal pada dokumen sumber.
   - **Total *unknowns* & keterbatasan (`67`):** **44 entri** (**32 `UNK-REG-01..32`** + **12 `INFRA-UNK-01..12`**).

---

## 3. Pertanyaan Arsitektural Utama yang Belum Terpecahkan (*Unresolved Questions*)

1. **Infrastruktur & Konfigurasi Produksi Aktual (`INFRA-UNK-01`–`12`):** Apa isi aktual `/opt/admin-sun89/shared/.env` (termasuk `TRUST_PROXY`, `JWT_SECRET`, `CORS_ORIGIN`, `MAX_FILE_SIZE_BYTES`), proxy mana yang aktif (Nginx vs Caddy vs lainnya), apakah jadwal cron backup dan `rclone` berjalan di server terpasang, serta apakah `deploy/deploy.sh` saat ini menghadapi kegagalan `tsx` / `scripts/` yang hilang dari paket rilis (`DEP-DISC-01`, `DEP-DISC-03`)?
2. **Keadaan Data & Skema SQLite Produksi (`UNK-REG-05`–`09`):** Apakah migrasi manual `2026-11-12-001` (*invoice order unique*), `2026-11-15-001` (*normalize svp*), dan `001_add_nopol_clean_functional_index.sql` sudah dijalankan pada database live, dan seberapa banyak data historis lama (seperti `role = 'svp'`, pembayaran `payment_method_id IS NULL`, atau tabel non-aktif) yang masih tersimpan?
3. **Klien Portal Pelanggan Eksternal (`UNK-REG-11`, `UNK-REG-14`):** Bagaimana implementasi portal web pelanggan eksternal mengonsumsi `/api/v1/public/*`, dan apakah berjalan *same-origin* atau *cross-origin* terhadap backend?
4. **Prioritas Remediasi vs Desain Produk (`XREF-01`–`14`):** Bagaimana rencana penyelesaian terhadap temuan berisiko tinggi (`SEC-01`–`SEC-07`, `BL-DISC-15`, `BL-DISC-18`, `BL-DISC-27`) dan fitur backend-only yang belum terhubung ke UI (`/order-corrections/*`, `/finance/laba-rugi`, `/finance/invoices/:id/payments/:pid/verify`)?

---

## 4. Penilaian Kualitas & Kepatuhan Batasan

- **Kualitas & Keterpeliharaan (`69`):** Konvensi penomoran `01`–`70`, pemisahan fakta vs inferensi vs *unknown*, serta keterlacakan ke berkas kode berada dalam kondisi kuat; kelemahan navigasi satu arah pada 44 *leaf docs* telah dimitigasi oleh [68 (Ch. 12)](#ch-68), sedangkan keusangan artefak di luar `docs/technical-documentation/` (`openapi.yaml`, `docs/deployment.md`) telah ditandai resmi.
- **Kepatuhan Batasan Phase I:**
  - Seluruh penulisan dan penyuntingan hanya dilakukan pada `docs/technical-documentation/` (`64`–`70` dan `README.md`).
  - Zero modifikasi pada `src/`, `server/`, `deploy/`, `scripts/`, `documentation/`, skema database, atau `docs/user-manual/`.
  - Zero akses ke `.env*`, rahasia, database live, server, maupun eksekusi build, test, lint, typecheck, atau runtime.

---

## 5. Rekomendasi Langkah Berikutnya (*Di Luar Lingkup Phase I*)

Roadmap dokumentasi teknis **Phase A–I telah selesai**. Langkah berikutnya yang direkomendasikan bagi tim engineering (tidak dimulai pada sesi ini):
1. **Verifikasi Operasional Terpandu di Lingkungan Host (Non-Statis):** Memeriksa konfigurasi server produksi aktual untuk menjawab `INFRA-UNK-01`–`12` dan memvalidasi apakah `2026-11-12-001` serta `2026-11-15-001` sudah diterapkan.
2. **Triage & Perencanaan Remediasi Teknis Terprioritas:** Menggunakan [66-MASTER-DISCREPANCY-REGISTRY.md (Ch. 15)](#ch-66) sebagai masukan backlog engineering — dimulai dari klaster berdampak tinggi (`SEC-01`–`07`, `BL-DISC-15`/`18`/`27`, serta celah paket rilis `DEP-DISC-01`–`04`).
3. **Penyelarasan Artefak Referensi di Luar Folder Ini:** Memperbarui `documentation/openapi.yaml`, `docs/deployment.md`, dan `docs/production-runbook.md` agar sejalan dengan kode dan `deploy/` saat kode mulai diperbaiki, sambil mengikuti panduan pemeliharaan pada [69 (Ch. 13)](#ch-69).

<!-- PART_OPENER: Appendices: Complete Master Registries (Phase I) -->

# Appendix A: Complete Master Discrepancy Registry (104 Entries & Traceability Clusters) {#ch-66}

<div class="source-trace">Primary Source: docs/technical-documentation/66-MASTER-DISCREPANCY-REGISTRY.md</div>


## 1. Ringkasan Kuantitatif & Keterlacakan Lintas-Fase

| Fase Asal | Sumber Dokumen | Pola ID Asli | Jumlah | Status Epistemik | Severity / Risiko Asli | Status Perbaikan |
| --- | --- | --- | ---: | --- | --- | --- |
| **Phase D** | `30-PHASE-D-DATA-FLOW-REPORT.md` *(Vol. I, Ch. 30)* §4 (`L49–59`) | *(Tanpa ID asli; dirujuk `PD-01..09`)* | **9** | **Confirmed** | Tidak ditetapkan di sumber | Belum diverifikasi / As-is |
| **Phase E** | `37-API-ERRORS-CONTRACTS-DISCREPANCIES.md` *(Vol. I, Ch. 37)* §3.1 (`L47–66`) | `API-DISC-01` s.d. `API-DISC-17` | **17** | **Confirmed** | Tidak ditetapkan di sumber | Belum diverifikasi / As-is |
| **Phase F** | `44-SECURITY-FINDINGS-DISCREPANCIES.md` *(Vol. II, Ch. 6)* (`L9–34`), `45-PHASE-F-SECURITY-AUDIT-REPORT.md` *(Vol. II, Ch. 7)* | `SEC-01` s.d. `SEC-24` | **24** | **Confirmed** | **0 Crit, 7 High, 11 Med, 5 Low, 1 Info** *(estimasi statis)* | Belum diverifikasi / As-is |
| **Phase G** | `53-BUSINESS-LOGIC-DISCREPANCIES-CANONICAL-RULES.md` *(Vol. II, Ch. 15)* (`L11–40`), `54-PHASE-G-BUSINESS-LOGIC-REPORT.md` *(Vol. II, Ch. 16)* | `BL-DISC-01` s.d. `BL-DISC-30` | **30** | **Confirmed** | **3 High, 19 Med, 8 Low** | Belum diverifikasi / As-is |
| **Phase H** | [62 (Ch. 8)](#ch-62) (`L13–70`), [63 (Ch. 9)](#ch-63) | `DEP-DISC-01` s.d. `DEP-DISC-24` | **24** | **Confirmed** | Tidak ditetapkan di sumber | Belum diverifikasi / As-is |
| **Total Induk** | **Phase D–H** | **`PD`, `API-DISC`, `SEC`, `BL-DISC`, `DEP-DISC`** | **104** | **104 Confirmed** | *Lihat rincian masing-masing tabel* | **As-is (Static Baseline)** |

### Klaster Keterlacakan Lintas-Fase (`XREF-01` s.d. `XREF-14`)

Beberapa cacat akar tunggal diamati dari berbagai sudut oleh lebih dari satu fase:

| ID Klaster | Topik Akar Masalah | ID Asli yang Terkait Lintas Fase |
| --- | --- | --- |
| **`XREF-01`** | Token `localStorage` (`auth_token` vs `sun89_auth_token`) & logout tidak tuntas | `PD-01` (D), `SEC-17` (F), `BL-DISC-30` (G) |
| **`XREF-02`** | `LiveSyncManager` dead event `sun89_order_mutated` & tooltip `8 dtk` vs `45s` + fire-and-forget | `PD-02` (D), `PD-03` (D), `API-DISC-10` (E), `BL-DISC-25` (G) |
| **`XREF-03`** | Dua jalur verifikasi bayar (`verifyPayment` vs `verifyInvoicePaymentAtomic`) & `orders.data_json` stale | `PD-06` (D), `API-DISC-05` (E), `BL-DISC-15` (G) |
| **`XREF-04`** | `Idempotency-Key` vs `X-Idempotency-Key`, `X-Expected-Version` & CORS `allowedHeaders` + HTTP 500 CORS | `PD-06` (D), `PD-08` (D), `API-DISC-01` (E), `API-DISC-02` (E), `SEC-18` (F), `DEP-DISC-11` (H) |
| **`XREF-05`** | `CREATE_ORDER::` pre-tx kunci unprefixed + hash 6 field vs 11 field & `idempotency_keys` tanpa TTL / user check | `PD-07` (D), `SEC-15` (F), `BL-DISC-22` (G), `BL-DISC-23` (G) |
| **`XREF-06`** | Laba Rugi UI (`payoutHistory` vs `riwayatPembayaran`) & divergensi profit (`S > T`, `updateInvoice`) | `PD-04` (D), `PD-05` (D), `BL-DISC-17` (G), `BL-DISC-18` (G), `BL-DISC-19` (G) |
| **`XREF-07`** | `wilayahController` bypass `errorHandler` + format error non-standar | `PD-08` (D), `API-DISC-08` (E) |
| **`XREF-08`** | Public `MulterError` (`HTTP 500`) & batas `5 MB` vs `10 MB` proxy vs `50 MB` config | `API-DISC-13` (E), `API-DISC-14` (E), `SEC-18` (F), `DEP-DISC-20` (H) |
| **`XREF-09`** | `NODE_ENV` coercion di `env.ts` -> bypass validasi produksi & `TRUST_PROXY` `"false"` | `SEC-07` (F), `SEC-18` (F), `DEP-DISC-07` (H), `DEP-DISC-10` (H) |
| **`XREF-10`** | Adapter kurir hardcoded ID & catatan bebas kurir (`BD-WF-01`) bocor ke `400/403` | `API-DISC-03` (E), `API-DISC-04` (E), `API-DISC-17` (E), `SEC-14` (F), `BL-DISC-26` (G), `BL-DISC-27` (G), `BL-DISC-28` (G), `BL-DISC-29` (G) |
| **`XREF-11`** | RBAC bypass `requirePermission`, `orderCorrectionService` `admin` `403`, Stage 6 & HR `jabatan` desync | `API-DISC-15` (E), `SEC-01` (F), `SEC-06` (F), `SEC-09` (F), `SEC-11` (F), `SEC-12` (F), `SEC-15` (F), `BL-DISC-06` (G) |
| **`XREF-12`** | `extractCustomerAuth` tanpa recheck DB & `token_version` absen | `API-DISC-16` (E), `SEC-08` (F), OpenAPI diff `#5` (E) |
| **`XREF-13`** | Tiket akses dokumen *in-memory Map* + `document_tickets` tidak terpakai + `DELETE /uploads` / `file_deletion_jobs` | `18`, `28`, `SEC-13` (F), `DEP-DISC-18` (H), `DEP-DISC-19` (H) |
| **`XREF-14`** | `NotificationConfigService` SMTP stub & kontrol kosmetik (`Auth`, `Settings`, `Profile`) | `05`, `18`, `API-DISC-08` (E), `SEC-24` (F), `DEP-DISC-09` (H) |

---

## 2. Registri Lengkap per Fase

### 2.1 Phase D — Application & Data Flow (`30-PHASE-D-DATA-FLOW-REPORT.md` *(Vol. I, Ch. 30)* §4)

| ID Indeks | Judul Asli pada `30 §4` | Kategori | Severity Asli | Ringkasan Deskripsi | Dokumen Terkait | Status | Klaster |
| --- | --- | --- | --- | --- | --- | --- | --- |
| **PD-01** | **InMemoryStorage & Token Keys Drift** | Frontend Storage / Auth | N/A | `InMemoryStorage` tak terpakai; hanya sebagian modul fallback ke `sun89_auth_token` selain `auth_token`. | `22-FRONTEND-DATA-FLOW.md` *(Vol. I, Ch. 22)*, `30-PHASE-D-DATA-FLOW-REPORT.md` *(Vol. I, Ch. 30)* | Confirmed | `XREF-01` |
| **PD-02** | **Dead Event Listener `sun89_order_mutated`** | Sync (`LiveSyncManager`) | N/A | `useLiveSync.tsx` mendengarkan `sun89_order_mutated`, tanpa `dispatchEvent` di `src/`. | `22-FRONTEND-DATA-FLOW.md` *(Vol. I, Ch. 22)*, `29-SYNCHRONIZATION-ERROR-AND-RECOVERY-FLOW.md` *(Vol. I, Ch. 29)*, `30-PHASE-D-DATA-FLOW-REPORT.md` *(Vol. I, Ch. 30)* | Confirmed | `XREF-02` |
| **PD-03** | **Tooltip LiveSync `8 dtk` vs `45s` Poll** | Sync / UI Copy | N/A | Tooltip & komentar menyebut `8 dtk`, `HEARTBEAT_INTERVAL_MS` bernilai `45000ms`. | `29-SYNCHRONIZATION-ERROR-AND-RECOVERY-FLOW.md` *(Vol. I, Ch. 29)*, `30-PHASE-D-DATA-FLOW-REPORT.md` *(Vol. I, Ch. 30)* | Confirmed | `XREF-02` |
| **PD-04** | **Client-Side Laba Rugi (`payoutHistory` vs `riwayatPembayaran`) & Post-Pay Refresh** | Finance Data Flow | N/A | `computeCanonicalLabaRugi` mengecek `payoutHistory` bukan `riwayatPembayaran`; `recordPayment` tidak refresh kas kantor/profit langsung. | `27-FINANCE-DATA-FLOW.md` *(Vol. I, Ch. 27)*, `30-PHASE-D-DATA-FLOW-REPORT.md` *(Vol. I, Ch. 30)* | Confirmed | `XREF-06` |
| **PD-05** | **`updateInvoice` Profit Formula vs Read Enrichment** | Finance Persistence | N/A | `updateInvoice` menulis `profit_final` non-proporsional sebelum ditimpa ulang oleh `applyCanonicalCalculation()` saat baca. | `27-FINANCE-DATA-FLOW.md` *(Vol. I, Ch. 27)*, `30-PHASE-D-DATA-FLOW-REPORT.md` *(Vol. I, Ch. 30)* | Confirmed | `XREF-06` |
| **PD-06** | **Dua Jalur Verifikasi Bayar & Header Idempotensi** | Finance / API Headers | N/A | Jalur `/finance/invoices/:id/payments/:id/verify` tak menyentuh `orders.data_json`; `recordPayment` kirim `Idempotency-Key` tanpa `X-`. | `23-API-REQUEST-LIFECYCLE.md` *(Vol. I, Ch. 23)*, `27-FINANCE-DATA-FLOW.md` *(Vol. I, Ch. 27)*, `30-PHASE-D-DATA-FLOW-REPORT.md` *(Vol. I, Ch. 30)* | Confirmed | `XREF-03`, `04` |
| **PD-07** | **`CREATE_ORDER` Hash 6 Field vs 11 Field** | Idempotency / Order | N/A | `orderService` hash 6 field (bukan `hashCreateOrderPayload` 11 field) + insert pre-tx tanpa prefix. | `25-ORDER-DATA-FLOW.md` *(Vol. I, Ch. 25)*, `30-PHASE-D-DATA-FLOW-REPORT.md` *(Vol. I, Ch. 30)* | Confirmed | `XREF-05` |
| **PD-08** | **Enkapsulasi Error Non-Standar (`wilayahController` & `cors`)** | Error Handling | N/A | `wilayahController` mengembalikan `{ success, message }` di luar `errorHandler`; penolakan CORS berujung HTTP `500`. | `23-API-REQUEST-LIFECYCLE.md` *(Vol. I, Ch. 23)*, `29-SYNCHRONIZATION-ERROR-AND-RECOVERY-FLOW.md` *(Vol. I, Ch. 29)*, `30-PHASE-D-DATA-FLOW-REPORT.md` *(Vol. I, Ch. 30)* | Confirmed | `XREF-04`, `07` |
| **PD-09** | **`addContractDataAsync` & `FinanceRepository.setProvider`** | Frontend Repository | N/A | `orderStore` tidak mendaftarkan `setOrderAsyncCreator`; `FinanceRepository.subscribe` tidak membungkus listener saat `setProvider`. | `22-FRONTEND-DATA-FLOW.md` *(Vol. I, Ch. 22)*, `30-PHASE-D-DATA-FLOW-REPORT.md` *(Vol. I, Ch. 30)* | Confirmed | — |

### 2.2 Phase E — API Contract Discrepancies (`37-API-ERRORS-CONTRACTS-DISCREPANCIES.md` *(Vol. I, Ch. 37)* §3.1)

> *Catatan:* Phase E menetapkan tingkat keyakinan **`Confirmed`** untuk seluruh `API-DISC-01`–`17` tanpa label High/Medium/Low formal. Selain 17 item di bawah, `37-API-ERRORS-CONTRACTS-DISCREPANCIES.md` *(Vol. I, Ch. 37)* juga mencatat ketidaksesuaian `documentation/openapi.yaml` (**29** endpoint *phantom*, **57** *undocumented canonical*, **22** *undocumented alias*, dan **8** *schema mismatch*).

| ID Asli | Kategori | Severity Asli | Deskripsi Singkat | Dokumen Terkait | Status | Klaster |
| --- | --- | --- | --- | --- | --- | --- |
| **API-DISC-01** | CORS / Headers | N/A | `app.ts:75` menghilangkan `Idempotency-Key` & `X-Expected-Version` dari `allowedHeaders`; `orderController.verifyPayment` hanya baca `Idempotency-Key`. | `31-API-DOCUMENTATION-OVERVIEW.md` *(Vol. I, Ch. 31)*, `35-FINANCE-API.md` *(Vol. I, Ch. 35)*, `37-API-ERRORS-CONTRACTS-DISCREPANCIES.md` *(Vol. I, Ch. 37)* | Confirmed | `XREF-04` |
| **API-DISC-02** | OCC / Finance | N/A | `completeCashback` mengirim header `X-Expected-Version` + body `expectedVersion`; controller hanya baca body. | `35-FINANCE-API.md` *(Vol. I, Ch. 35)*, `37-API-ERRORS-CONTRACTS-DISCREPANCIES.md` *(Vol. I, Ch. 37)* | Confirmed | `XREF-04` |
| **API-DISC-03** | Error Parsing / Kurir | N/A | 10 fungsi `messengerTaskAdapter` mengirim objek `ActionApiError` langsung tanpa `.message` pada field `error`. | `34-ORDER-MESSENGER-API.md` *(Vol. I, Ch. 34)*, `37-API-ERRORS-CONTRACTS-DISCREPANCIES.md` *(Vol. I, Ch. 37)* | Confirmed | `XREF-10` |
| **API-DISC-04** | Policy `BD-WF-01` / Kurir | N/A | 3 aksi adapter kurir tetap meneruskan `notes`/`note` walau `user.role === "messenger"`, memicu `400 MESSENGER_NOTES_NOT_ALLOWED`. | `34-ORDER-MESSENGER-API.md` *(Vol. I, Ch. 34)*, `37-API-ERRORS-CONTRACTS-DISCREPANCIES.md` *(Vol. I, Ch. 37)* | Confirmed | `XREF-10` |
| **API-DISC-05** | Payment Verification | N/A | `verifyPaymentAsync` tidak mengirim `paymentId`/`idempotencyKey`, gagal `422` bila order punya >=2 pembayaran pending. | `34-ORDER-MESSENGER-API.md` *(Vol. I, Ch. 34)*, `37-API-ERRORS-CONTRACTS-DISCREPANCIES.md` *(Vol. I, Ch. 37)* | Confirmed | `XREF-03` |
| **API-DISC-06** | Void Cashback | N/A | `FinanceContent.tsx:1398` hanya mengirim `{ reason }` tanpa `payoutId`/`payoutType` (`400 AMBIGUOUS_PAYOUT_TYPE` pada pencairan ganda). | `35-FINANCE-API.md` *(Vol. I, Ch. 35)*, `37-API-ERRORS-CONTRACTS-DISCREPANCIES.md` *(Vol. I, Ch. 37)* | Confirmed | — |
| **API-DISC-07** | Payment Pay | N/A | `FinanceContent.tsx:1053` selalu mengirim `autoVerify: true` tanpa `paymentMethodId`. | `35-FINANCE-API.md` *(Vol. I, Ch. 35)*, `37-API-ERRORS-CONTRACTS-DISCREPANCIES.md` *(Vol. I, Ch. 37)* | Confirmed | — |
| **API-DISC-08** | Response Envelopes | N/A | `wilayahController` bypass `errorHandler`; `paymentMethodController` `404` & `notificationController` `400` tanpa objek `error`; `sendTestEmail` return `200` `success:false`. | `33-AUTH-AUTHORIZATION-MIDDLEWARE-API.md` *(Vol. I, Ch. 33)*, `36-MASTER-DATA-DOCUMENT-PUBLIC-API.md` *(Vol. I, Ch. 36)*, `37-API-ERRORS-CONTRACTS-DISCREPANCIES.md` *(Vol. I, Ch. 37)* | Confirmed | `XREF-07`, `14` |
| **API-DISC-09** | Error Parsing / Finance | N/A | `paymentMethodStore` & `deletePengeluaran` membaca `payload.message` alih-alih `payload.error?.message`. | `35-FINANCE-API.md` *(Vol. I, Ch. 35)*, `37-API-ERRORS-CONTRACTS-DISCREPANCIES.md` *(Vol. I, Ch. 37)* | Confirmed | — |
| **API-DISC-10** | Archive Delete UX | N/A | `deleteArchivedOrder` & `clearArchivedOrders` memakai `fetch(...).catch(() => {})` tanpa memeriksa `res.ok`. | `34-ORDER-MESSENGER-API.md` *(Vol. I, Ch. 34)*, `37-API-ERRORS-CONTRACTS-DISCREPANCIES.md` *(Vol. I, Ch. 37)* | Confirmed | `XREF-02` |
| **API-DISC-11** | Stage Key Mapping | N/A | `messengerService.getMyTasks` memakai kunci `"Verifikasi Fisik"` dan menghilangkan `"Verifikasi Ulang"`. | `34-ORDER-MESSENGER-API.md` *(Vol. I, Ch. 34)*, `37-API-ERRORS-CONTRACTS-DISCREPANCIES.md` *(Vol. I, Ch. 37)* | Confirmed | — |
| **API-DISC-12** | Parameter Parsing | N/A | `financeController.getInvoiceById` memaksa `parseInt` padahal service mendukung `INV-...`/`ORD-...`. | `35-FINANCE-API.md` *(Vol. I, Ch. 35)*, `37-API-ERRORS-CONTRACTS-DISCREPANCIES.md` *(Vol. I, Ch. 37)* | Confirmed | — |
| **API-DISC-13** | Upload MIME / UI | N/A | `OrderDocumentListSection.tsx` mengizinkan `.heic` pada `<input accept>`, namun `fileValidation.ts` hanya menerima PDF/JPEG/PNG/WEBP. | `36-MASTER-DATA-DOCUMENT-PUBLIC-API.md` *(Vol. I, Ch. 36)*, `37-API-ERRORS-CONTRACTS-DISCREPANCIES.md` *(Vol. I, Ch. 37)* | Confirmed | `XREF-08` |
| **API-DISC-14** | Public Upload Error | N/A | `publicRoutes.ts:77-82` tidak membungkus `MulterError` sehingga >12 berkas / kebesaran melempar HTTP `500`. | `36-MASTER-DATA-DOCUMENT-PUBLIC-API.md` *(Vol. I, Ch. 36)*, `37-API-ERRORS-CONTRACTS-DISCREPANCIES.md` *(Vol. I, Ch. 37)* | Confirmed | `XREF-08` |
| **API-DISC-15** | RBAC Middleware | N/A | `GET /employees/operational-lookup`, `auditRoutes`, & `orderCorrectionRoutes` tidak memakai `requirePermission`. | `33-AUTH-AUTHORIZATION-MIDDLEWARE-API.md` *(Vol. I, Ch. 33)*, `34-ORDER-MESSENGER-API.md` *(Vol. I, Ch. 34)*, `37-API-ERRORS-CONTRACTS-DISCREPANCIES.md` *(Vol. I, Ch. 37)* | Confirmed | `XREF-11` |
| **API-DISC-16** | Customer Auth & Error Details | N/A | `extractCustomerAuth` tidak cek ulang `status_akun` di DB; `permissionController` memaparkan `error.details` di produksi. | `33-AUTH-AUTHORIZATION-MIDDLEWARE-API.md` *(Vol. I, Ch. 33)*, `36-MASTER-DATA-DOCUMENT-PUBLIC-API.md` *(Vol. I, Ch. 36)*, `37-API-ERRORS-CONTRACTS-DISCREPANCIES.md` *(Vol. I, Ch. 37)* | Confirmed | `XREF-12` |
| **API-DISC-17** | Hardcoded Messenger IDs | N/A | `resolveMessengerEmployeeId` memetakan statis nama kurir sebelum memanggil `/tasks/:taskType/reassign`. | `34-ORDER-MESSENGER-API.md` *(Vol. I, Ch. 34)*, `37-API-ERRORS-CONTRACTS-DISCREPANCIES.md` *(Vol. I, Ch. 37)* | Confirmed | `XREF-10` |

### 2.3 Phase F — Security Findings (`44-SECURITY-FINDINGS-DISCREPANCIES.md` *(Vol. II, Ch. 6)*)

| ID Asli | Domain | Risiko Statis | Deskripsi Singkat | Dokumen Terkait | Status | Klaster |
| --- | --- | --- | --- | --- | --- | --- |
| **SEC-01** | Authz / Orders | **High** | `admin` dapat melewati kunci Stage 6 `Supervisi` (SVP-only) lewat parameter `targetStep` pada rollback. | `39-SECURITY-ARCHITECTURE-OVERVIEW.md` *(Vol. II, Ch. 1)*, `41-AUTHORIZATION-RBAC-PERMISSION-ENFORCEMENT.md` *(Vol. II, Ch. 3)*, `42-ENDPOINT-ACCESS-CONTROL-SECURITY-REVIEW.md` *(Vol. II, Ch. 4)*, `44-SECURITY-FINDINGS-DISCREPANCIES.md` *(Vol. II, Ch. 6)* | Confirmed | `XREF-11` |
| **SEC-02** | Public Auth | **High** | Duplikasi / pembajakan akun pelanggan pada `/public/auth/register` via kecocokan WA/email tanpa OTP atau unique `customer_id`. | `39-SECURITY-ARCHITECTURE-OVERVIEW.md` *(Vol. II, Ch. 1)*, `43-PUBLIC-API-SECURITY-BOUNDARY.md` *(Vol. II, Ch. 5)*, `44-SECURITY-FINDINGS-DISCREPANCIES.md` *(Vol. II, Ch. 6)* | Confirmed | — |
| **SEC-03** | Public IDOR | **High** | IDOR horizontal pada `GET /public/customer/orders` berbasis `LOWER(customer)` & `nomor_hp` setelah `PUT /customer/me`. | `39-SECURITY-ARCHITECTURE-OVERVIEW.md` *(Vol. II, Ch. 1)*, `43-PUBLIC-API-SECURITY-BOUNDARY.md` *(Vol. II, Ch. 5)*, `44-SECURITY-FINDINGS-DISCREPANCIES.md` *(Vol. II, Ch. 6)* | Confirmed | — |
| **SEC-04** | Public Orders | **High** | Spoofing `customerId` & penimpaan data kendaraan pada `POST /public/orders` tanpa JWT pelanggan. | `39-SECURITY-ARCHITECTURE-OVERVIEW.md` *(Vol. II, Ch. 1)*, `43-PUBLIC-API-SECURITY-BOUNDARY.md` *(Vol. II, Ch. 5)*, `44-SECURITY-FINDINGS-DISCREPANCIES.md` *(Vol. II, Ch. 6)* | Confirmed | — |
| **SEC-05** | Documents Authz | **High** | `PATCH /documents/:id/link-order` & `POST /documents/upload` tanpa pembatasan peran/kepemilikan order; bisa me-reset approval Stage 5/6. | `39-SECURITY-ARCHITECTURE-OVERVIEW.md` *(Vol. II, Ch. 1)*, `42-ENDPOINT-ACCESS-CONTROL-SECURITY-REVIEW.md` *(Vol. II, Ch. 4)*, `44-SECURITY-FINDINGS-DISCREPANCIES.md` *(Vol. II, Ch. 6)* | Confirmed | — |
| **SEC-06** | Users Escalation | **High** | *Mass-assignment* `role` & `employee_id` di `userService.updateUser`; `admin` dapat memodifikasi `role` / mengikat `employee_id` kurir lain. | `41-AUTHORIZATION-RBAC-PERMISSION-ENFORCEMENT.md` *(Vol. II, Ch. 3)*, `42-ENDPOINT-ACCESS-CONTROL-SECURITY-REVIEW.md` *(Vol. II, Ch. 4)*, `44-SECURITY-FINDINGS-DISCREPANCIES.md` *(Vol. II, Ch. 6)* | Confirmed | `XREF-11` |
| **SEC-07** | Config / Secrets | **High** | Coercion `NODE_ENV` ke `"development"` sebelum `validateEnv()` melumpuhkan guard produksi `JWT_SECRET` & `CORS_ORIGIN`. | `39-SECURITY-ARCHITECTURE-OVERVIEW.md` *(Vol. II, Ch. 1)*, `40-AUTHENTICATION-JWT-ARCHITECTURE.md` *(Vol. II, Ch. 2)*, `44-SECURITY-FINDINGS-DISCREPANCIES.md` *(Vol. II, Ch. 6)* | Confirmed | `XREF-09` |
| **SEC-08** | Token Lifecycle | **Medium** | Tidak ada revokasi JWT (`token_version`/`jti`); `extractCustomerAuth` tidak cek ulang `status_akun` di DB. | `40-AUTHENTICATION-JWT-ARCHITECTURE.md` *(Vol. II, Ch. 2)*, `43-PUBLIC-API-SECURITY-BOUNDARY.md` *(Vol. II, Ch. 5)*, `44-SECURITY-FINDINGS-DISCREPANCIES.md` *(Vol. II, Ch. 6)* | Confirmed | `XREF-12` |
| **SEC-09** | RBAC Coverage | **Medium** | Rute Master Data & Estimation menulis tanpa `requirePermission`; `GET /estimation/templates*` mengizinkan akses anonim. | `41-AUTHORIZATION-RBAC-PERMISSION-ENFORCEMENT.md` *(Vol. II, Ch. 3)*, `42-ENDPOINT-ACCESS-CONTROL-SECURITY-REVIEW.md` *(Vol. II, Ch. 4)*, `44-SECURITY-FINDINGS-DISCREPANCIES.md` *(Vol. II, Ch. 6)* | Confirmed | `XREF-11` |
| **SEC-10** | Users / Erasure | **Medium** | Proteksi hapus diri sendiri rusak (`Number("usr-<id>") === NaN`) & `LAST_ADMINISTRATOR_PROTECTION` ikut menghitung `ADMIN`. | `41-AUTHORIZATION-RBAC-PERMISSION-ENFORCEMENT.md` *(Vol. II, Ch. 3)*, `42-ENDPOINT-ACCESS-CONTROL-SECURITY-REVIEW.md` *(Vol. II, Ch. 4)*, `44-SECURITY-FINDINGS-DISCREPANCIES.md` *(Vol. II, Ch. 6)* | Confirmed | — |
| **SEC-11** | HR / RBAC Sync | **Medium** | `dbEmployeeRepository.update` mengubah `users.jabatan` tanpa `users.role`; typo `"CLILEN"` diterima oleh validator `validation.ts:690`. | `41-AUTHORIZATION-RBAC-PERMISSION-ENFORCEMENT.md` *(Vol. II, Ch. 3)*, `44-SECURITY-FINDINGS-DISCREPANCIES.md` *(Vol. II, Ch. 6)*, `52-MASTER-DATA-MESSENGER-BUSINESS-RULES.md` *(Vol. II, Ch. 14)* | Confirmed | `XREF-11` |
| **SEC-12** | Endpoint Access | **Medium** | Rute kurang pembatasan: `GET /order-corrections*`, kurir `GET /cost-revisions`, `POST /audit-logs`, & `GET /permissions`. | `41-AUTHORIZATION-RBAC-PERMISSION-ENFORCEMENT.md` *(Vol. II, Ch. 3)*, `42-ENDPOINT-ACCESS-CONTROL-SECURITY-REVIEW.md` *(Vol. II, Ch. 4)*, `44-SECURITY-FINDINGS-DISCREPANCIES.md` *(Vol. II, Ch. 6)* | Confirmed | `XREF-11` |
| **SEC-13** | Document BOLA | **Medium** | `GET /documents/order/:orderNo` bocor ke kurir; `createAccessTicket` mengabaikan `samsatMessengerId`; stream tanpa recheck status aktif user. | `42-ENDPOINT-ACCESS-CONTROL-SECURITY-REVIEW.md` *(Vol. II, Ch. 4)*, `44-SECURITY-FINDINGS-DISCREPANCIES.md` *(Vol. II, Ch. 6)* | Confirmed | `XREF-13` |
| **SEC-14** | Messenger BOLA | **Medium** | Substring `.includes()` membocorkan riwayat kurir lain; reimbursement menerima `orderNo` tak ditugaskan; task terima `PENDING`. | `42-ENDPOINT-ACCESS-CONTROL-SECURITY-REVIEW.md` *(Vol. II, Ch. 4)*, `44-SECURITY-FINDINGS-DISCREPANCIES.md` *(Vol. II, Ch. 6)* | Confirmed | `XREF-10` |
| **SEC-15** | Finance Authz | **Medium** | `finance` dapat edit `MODAL_AWAL` (`id===1`); replay cashback tanpa cek `user_id`; approval koreksi oleh `admin` terkena `403` saat `voidInvoicePayment`. | `42-ENDPOINT-ACCESS-CONTROL-SECURITY-REVIEW.md` *(Vol. II, Ch. 4)*, `44-SECURITY-FINDINGS-DISCREPANCIES.md` *(Vol. II, Ch. 6)*, `50-FINANCE-BUSINESS-LOGIC.md` *(Vol. II, Ch. 12)* | Confirmed | `XREF-05`, `11` |
| **SEC-16** | Public Exposure | **Medium** | Pencarian `nopol` publik memaparkan `orderNo`, `noInvoice`, nominal, `kendala`, dan `currentStep` internal. | `43-PUBLIC-API-SECURITY-BOUNDARY.md` *(Vol. II, Ch. 5)*, `44-SECURITY-FINDINGS-DISCREPANCIES.md` *(Vol. II, Ch. 6)* | Confirmed | — |
| **SEC-17** | Client Token/CSP | **Medium** | Token `localStorage` tanpa CSP global, kunci ganda `sun89_auth_token`, logout parsial, tanpa sinkronisasi logout antar-tab. | `39-SECURITY-ARCHITECTURE-OVERVIEW.md` *(Vol. II, Ch. 1)*, `40-AUTHENTICATION-JWT-ARCHITECTURE.md` *(Vol. II, Ch. 2)*, `44-SECURITY-FINDINGS-DISCREPANCIES.md` *(Vol. II, Ch. 6)* | Confirmed | `XREF-01` |
| **SEC-18** | Infra / Rate Limit | **Medium** | Default `TRUST_PROXY="false"`, `rateLimiter` `Map` tanpa batas ukuran, serta `MulterError` publik & CORS error menghasilkan HTTP `500`. | `43-PUBLIC-API-SECURITY-BOUNDARY.md` *(Vol. II, Ch. 5)*, `44-SECURITY-FINDINGS-DISCREPANCIES.md` *(Vol. II, Ch. 6)*, [61 (Ch. 7)](#ch-61) | Confirmed | `XREF-04`, `08`, `09` |
| **SEC-19** | Validation / Log | **Low** | Pemindaian skrip PDF hanya 1 KB awal; redaksi query sensitif pada logger bersifat *case-sensitive*; `x-request-id` mentah dipantulkan. | `43-PUBLIC-API-SECURITY-BOUNDARY.md` *(Vol. II, Ch. 5)*, `44-SECURITY-FINDINGS-DISCREPANCIES.md` *(Vol. II, Ch. 6)* | Confirmed | — |
| **SEC-20** | Auth / Crypto | **Low** | Satu `JWT_SECRET` tanpa `iss`/`aud`; enumerasi `403 ACCOUNT_INACTIVE` sebelum cek password; `getMe` timpa klaim JWT; cek panjang `.trim()`. | `40-AUTHENTICATION-JWT-ARCHITECTURE.md` *(Vol. II, Ch. 2)*, `44-SECURITY-FINDINGS-DISCREPANCIES.md` *(Vol. II, Ch. 6)* | Confirmed | — |
| **SEC-21** | FE/BE Guard Drift | **Low** | Guard UI (`ManajemenPengguna`, `FinanceContent`, `NotificationHistory`) *fail-open* ke `"admin"`/`true`; error non-401 saat boot tak logout. | `40-AUTHENTICATION-JWT-ARCHITECTURE.md` *(Vol. II, Ch. 2)*, `41-AUTHORIZATION-RBAC-PERMISSION-ENFORCEMENT.md` *(Vol. II, Ch. 3)*, `44-SECURITY-FINDINGS-DISCREPANCIES.md` *(Vol. II, Ch. 6)* | Confirmed | — |
| **SEC-22** | RBAC Definitions | **Low** | `finance.stages.stage1_verifikasi: true` diblokir `auth.ts`; default FE vs BE `messenger` beda; `reassign` beda key izin; `currentKey === null` lolos. | `41-AUTHORIZATION-RBAC-PERMISSION-ENFORCEMENT.md` *(Vol. II, Ch. 3)*, `44-SECURITY-FINDINGS-DISCREPANCIES.md` *(Vol. II, Ch. 6)* | Confirmed | — |
| **SEC-23** | Password Policy | **Low** | Password provisioning default (`admin123`/DOB/`01011990`) tanpa wajib ganti; login pelanggan tak cek `needsRehash` & tak reset rate limit. | `40-AUTHENTICATION-JWT-ARCHITECTURE.md` *(Vol. II, Ch. 2)*, `43-PUBLIC-API-SECURITY-BOUNDARY.md` *(Vol. II, Ch. 5)*, `44-SECURITY-FINDINGS-DISCREPANCIES.md` *(Vol. II, Ch. 6)* | Confirmed | — |
| **SEC-24** | Security Design | **Informational** | Kontrol UI kosmetik (`Ingat saya`, toggle 2FA) tanpa backend; endpoint imutabel/nonaktif eksplisit (`405` audit clear, `410` transfer). | `40-AUTHENTICATION-JWT-ARCHITECTURE.md` *(Vol. II, Ch. 2)*, `41-AUTHORIZATION-RBAC-PERMISSION-ENFORCEMENT.md` *(Vol. II, Ch. 3)*, `44-SECURITY-FINDINGS-DISCREPANCIES.md` *(Vol. II, Ch. 6)* | Confirmed | `XREF-14` |

### 2.4 Phase G — Business Logic Discrepancies (`53-BUSINESS-LOGIC-DISCREPANCIES-CANONICAL-RULES.md` *(Vol. II, Ch. 15)*)

| ID Asli | Domain | Severity Asli | Deskripsi Singkat (Aturan Kanonis vs Varian) | Dokumen Terkait | Status | Klaster |
| --- | --- | --- | --- | --- | --- | --- |
| **BL-DISC-01** | Order / Dokumen | **Low** | Backend hanya menyimpan `approvedDocsSnapshot`; FE mengirim `notes` & menyimpan `stage5Notes`/`stage6Notes` lokal saja. | `47-ORDER-LIFECYCLE-BUSINESS-RULES.md` *(Vol. II, Ch. 9)*, `53-BUSINESS-LOGIC-DISCREPANCIES-CANONICAL-RULES.md` *(Vol. II, Ch. 15)* | Confirmed | — |
| **BL-DISC-02** | Order Stage 8 | **Low** | `advanceOrder` Stage 8 backend tak ubah `finance_invoices`; `orderStore` memutasi cache `collectionStatus` secara lokal. | `47-ORDER-LIFECYCLE-BUSINESS-RULES.md` *(Vol. II, Ch. 9)*, `53-BUSINESS-LOGIC-DISCREPANCIES-CANONICAL-RULES.md` *(Vol. II, Ch. 15)* | Confirmed | — |
| **BL-DISC-03** | Order Stage 5 | **Low** | `POST /verify-cost` sudah atomik; `OrderTracking` memanggil `syncFinalCostToFinance` -> `PUT` yang field sensitifnya dilucuti backend (no-op). | `47-ORDER-LIFECYCLE-BUSINESS-RULES.md` *(Vol. II, Ch. 9)*, `53-BUSINESS-LOGIC-DISCREPANCIES-CANONICAL-RULES.md` *(Vol. II, Ch. 15)* | Confirmed | — |
| **BL-DISC-04** | Order Create | **Medium** | `BuatOrder` tak kirim root `biayaLainnya` (`orders.biaya_lainnya = 0` di DB), memakai placeholder `ORD-`/`INV-` optimistik & handler Stage 1 `Datang Langsung`. | `47-ORDER-LIFECYCLE-BUSINESS-RULES.md` *(Vol. II, Ch. 9)*, `53-BUSINESS-LOGIC-DISCREPANCIES-CANONICAL-RULES.md` *(Vol. II, Ch. 15)* | Confirmed | — |
| **BL-DISC-05** | Order Lifecycle | **Medium** | Backend memakai `"Selesai (Arsip)"`, menolak reason kosong, & menormalisasi `"NOT_REQUIRED"` menjadi `"NOT_STARTED"` (menahan keluar Stage 4); koreksi/unarchive tak terhubung UI. | `47-ORDER-LIFECYCLE-BUSINESS-RULES.md` *(Vol. II, Ch. 9)*, `53-BUSINESS-LOGIC-DISCREPANCIES-CANONICAL-RULES.md` *(Vol. II, Ch. 15)* | Confirmed | — |
| **BL-DISC-06** | Order Correction | **Medium** | `reviewCorrection` mengizinkan `admin`, tetapi approval dengan pembayaran aktif memanggil `voidInvoicePayment` (SVP-only) -> `403`. | `47-ORDER-LIFECYCLE-BUSINESS-RULES.md` *(Vol. II, Ch. 9)*, `53-BUSINESS-LOGIC-DISCREPANCIES-CANONICAL-RULES.md` *(Vol. II, Ch. 15)* | Confirmed | `XREF-11` |
| **BL-DISC-07** | Estimation | **Medium** | Publik membulatkan total penuh via `Math.ceil` + `roundingDelta`; `BuatOrder` membulatkan template saja; `pricingStore` tidak membulatkan sama sekali. | `48-PRICING-ESTIMATION-COST-CALCULATION.md` *(Vol. II, Ch. 10)*, `53-BUSINESS-LOGIC-DISCREPANCIES-CANONICAL-RULES.md` *(Vol. II, Ch. 15)* | Confirmed | — |
| **BL-DISC-08** | Estimation | **Medium** | Estimator publik memasukkan semua item `ADMIN` & `nominalSwdkllj`; `BuatOrder` tahunan hanya memasukkan `cetak-skp` & melewatkan `nominalSwdkllj`. | `48-PRICING-ESTIMATION-COST-CALCULATION.md` *(Vol. II, Ch. 10)*, `53-BUSINESS-LOGIC-DISCREPANCIES-CANONICAL-RULES.md` *(Vol. II, Ch. 15)* | Confirmed | — |
| **BL-DISC-09** | Pricing Fallback | **Low** | Estimator publik menonaktifkan fallback lintas-Samsat & item Rp 0 (`allowExplicitZero: false`) plus deduplikasi; FE memakai fallback & mempertahankan Rp 0. | `48-PRICING-ESTIMATION-COST-CALCULATION.md` *(Vol. II, Ch. 10)*, `53-BUSINESS-LOGIC-DISCREPANCIES-CANONICAL-RULES.md` *(Vol. II, Ch. 15)* | Confirmed | — |
| **BL-DISC-10** | Master Tarif | **Low** | `dbPricingRepository` vs `pricingStore` berbeda pada evaluasi `isCustomOffice` (R2/khusus), `includesInTotal === false`, dan `PRESERVE_EXISTING_CUSTOM`. | `48-PRICING-ESTIMATION-COST-CALCULATION.md` *(Vol. II, Ch. 10)*, `53-BUSINESS-LOGIC-DISCREPANCIES-CANONICAL-RULES.md` *(Vol. II, Ch. 15)* | Confirmed | — |
| **BL-DISC-11** | Estimation Template | **Medium** | `DEFAULT_R2_MUTASI_AS_TEMPLATE` menghilangkan komponen `opsen-pkb`; simulator `Estimator*` memakai `template.biayaJasa`, bukan baseline standar. | `48-PRICING-ESTIMATION-COST-CALCULATION.md` *(Vol. II, Ch. 10)*, `53-BUSINESS-LOGIC-DISCREPANCIES-CANONICAL-RULES.md` *(Vol. II, Ch. 15)* | Confirmed | — |
| **BL-DISC-12** | Pricing Baselines | **Low** | `SERVICE_CANONICAL_BASELINES` hanya memuat R4 vs `SERVICE_STANDARD_BASELINES` (R4+R2); tabel legacy `biaya_layanan` masih disemai tetapi tak dibaca runtime. | `48-PRICING-ESTIMATION-COST-CALCULATION.md` *(Vol. II, Ch. 10)*, `53-BUSINESS-LOGIC-DISCREPANCIES-CANONICAL-RULES.md` *(Vol. II, Ch. 15)* | Confirmed | — |
| **BL-DISC-13** | Sanity Check | **Medium** | `pricingSanityCheck.ts` hanya mengeluarkan peringatan (*non-blocking*) meski docstring menyebut penolakan `PRICING_MANIPULATION_DETECTED`. | `48-PRICING-ESTIMATION-COST-CALCULATION.md` *(Vol. II, Ch. 10)*, `53-BUSINESS-LOGIC-DISCREPANCIES-CANONICAL-RULES.md` *(Vol. II, Ch. 15)* | Confirmed | — |
| **BL-DISC-14** | Promo / Antar | **Low** | `kodePromo` & `antarJemputMode` (`Antar Saja`/`Jemput Saja`) tidak memotong harga di FE maupun BE; tersimpan sebagai label metadata saja. | `48-PRICING-ESTIMATION-COST-CALCULATION.md` *(Vol. II, Ch. 10)*, `53-BUSINESS-LOGIC-DISCREPANCIES-CANONICAL-RULES.md` *(Vol. II, Ch. 15)* | Confirmed | — |
| **BL-DISC-15** | Finance Payment | **High** | Dua jalur verifikasi bayar tidak sinkron: `verifyInvoicePaymentAtomic` tidak memperbarui `finance_invoices` & `orders.data_json.payment`. | `49-SAMSAT-COGS-COST-RECONCILIATION.md` *(Vol. II, Ch. 11)*, `50-FINANCE-BUSINESS-LOGIC.md` *(Vol. II, Ch. 12)*, `53-BUSINESS-LOGIC-DISCREPANCIES-CANONICAL-RULES.md` *(Vol. II, Ch. 15)* | Confirmed | `XREF-03` |
| **BL-DISC-16** | Samsat Subprogress | **Medium** | `updateSamsatSubprogress` (`/samsat/subprogress`) membuang perubahan nominal biaya komponen (`actualOrderPrice`), tidak seperti `PUT /orders/:orderNo`. | `49-SAMSAT-COGS-COST-RECONCILIATION.md` *(Vol. II, Ch. 11)*, `53-BUSINESS-LOGIC-DISCREPANCIES-CANONICAL-RULES.md` *(Vol. II, Ch. 15)* | Confirmed | — |
| **BL-DISC-17** | Finance PnL | **Medium** | `computeCanonicalLabaRugi` cek `inv.payoutHistory` bukan `riwayatPembayaran`; `financeStore.recomputeLabaRugi` melewatkan `this.kasKantor`. | `49-SAMSAT-COGS-COST-RECONCILIATION.md` *(Vol. II, Ch. 11)*, `50-FINANCE-BUSINESS-LOGIC.md` *(Vol. II, Ch. 12)*, `53-BUSINESS-LOGIC-DISCREPANCIES-CANONICAL-RULES.md` *(Vol. II, Ch. 15)* | Confirmed | `XREF-06` |
| **BL-DISC-18** | Finance Profit | **High** | Divergensi aturan profit `S > T` (`HOLD_ANOMALY`) & `HOLD_COST_PENDING`: server menahan ke `0`, sedangkan UI/provider menurunkan angka negatif/mentah. | `49-SAMSAT-COGS-COST-RECONCILIATION.md` *(Vol. II, Ch. 11)*, `50-FINANCE-BUSINESS-LOGIC.md` *(Vol. II, Ch. 12)*, `53-BUSINESS-LOGIC-DISCREPANCIES-CANONICAL-RULES.md` *(Vol. II, Ch. 15)* | Confirmed | `XREF-06` |
| **BL-DISC-19** | Finance Reporting | **Medium** | `LabaRugiStatementView` memakai `Math.max` terhadap penjualan mentah; `getBelumBayarList` punya fallback sum manual lokal. | `50-FINANCE-BUSINESS-LOGIC.md` *(Vol. II, Ch. 12)*, `53-BUSINESS-LOGIC-DISCREPANCIES-CANONICAL-RULES.md` *(Vol. II, Ch. 15)* | Confirmed | `XREF-06` |
| **BL-DISC-20** | Void & Kas | **Medium** | `voidInvoicePayment` mencocokkan record `data_json` dengan fallback nominal jika ID beda; `dbFinanceRepository.deleteKasKantor` tanpa hitung ulang saldo berjalan. | `50-FINANCE-BUSINESS-LOGIC.md` *(Vol. II, Ch. 12)*, `53-BUSINESS-LOGIC-DISCREPANCIES-CANONICAL-RULES.md` *(Vol. II, Ch. 15)* | Confirmed | — |
| **BL-DISC-21** | Delete / Kas Guard | **Medium** | Tidak ada tabel `deletion_ledger` (memakai `audit_logs` + `idempotency_keys`); `updateKasKantor` memungkinkan `finance` mengedit `MODAL_AWAL` (`id===1`). | `50-FINANCE-BUSINESS-LOGIC.md` *(Vol. II, Ch. 12)*, `53-BUSINESS-LOGIC-DISCREPANCIES-CANONICAL-RULES.md` *(Vol. II, Ch. 15)* | Confirmed | `XREF-11` |
| **BL-DISC-22** | Idempotency Order | **Medium** | `CREATE_ORDER::` menulis kunci pre-tx unprefixed, status conflict `422` (bukan `409`), hash 6 field, & poll `Atomics.wait` tanpa cek `user_id`. | `51-TRANSACTION-INTEGRITY-MUTATION-PROTECTION.md` *(Vol. II, Ch. 13)*, `53-BUSINESS-LOGIC-DISCREPANCIES-CANONICAL-RULES.md` *(Vol. II, Ch. 15)* | Confirmed | `XREF-05` |
| **BL-DISC-23** | Idempotency / OCC | **Medium** | `idempotency_keys` tanpa `expires_at`; `payoutCashback`/`completeCashback` skip cek `user_id` saat replay; `voidCashbackPayout` tanpa cek `payoutVersion`. | `51-TRANSACTION-INTEGRITY-MUTATION-PROTECTION.md` *(Vol. II, Ch. 13)*, `53-BUSINESS-LOGIC-DISCREPANCIES-CANONICAL-RULES.md` *(Vol. II, Ch. 15)* | Confirmed | `XREF-05` |
| **BL-DISC-24** | SQLite Transactions | **Medium** | `permanentErasureService` & `transactionResetService` pakai `BEGIN TRANSACTION;` mentah; `estimationService`/`deleteKasMessenger`/`clearArchivedOrders` non-atomik; hanya `createOrder` memetakan `SQLITE_BUSY` -> `503`. | `51-TRANSACTION-INTEGRITY-MUTATION-PROTECTION.md` *(Vol. II, Ch. 13)*, `53-BUSINESS-LOGIC-DISCREPANCIES-CANONICAL-RULES.md` *(Vol. II, Ch. 15)* | Confirmed | — |
| **BL-DISC-25** | Sync / Mutation UX | **Medium** | Dead listener `sun89_order_mutated` & tooltip 8s vs 45s; fire-and-forget hapus arsip/`completeInvoice`; `updatePengeluaran` lokal saja; `pricingStore` tanpa rollback. | `51-TRANSACTION-INTEGRITY-MUTATION-PROTECTION.md` *(Vol. II, Ch. 13)*, `53-BUSINESS-LOGIC-DISCREPANCIES-CANONICAL-RULES.md` *(Vol. II, Ch. 15)* | Confirmed | `XREF-02` |
| **BL-DISC-26** | Messenger IDs | **Medium** | `messengerTaskAdapter` meng-hardcode 6 nama kurir (`"budi"->"EMP-0004"`) alih-alih query dinamis tabel `employees`. | `52-MASTER-DATA-MESSENGER-BUSINESS-RULES.md` *(Vol. II, Ch. 14)*, `53-BUSINESS-LOGIC-DISCREPANCIES-CANONICAL-RULES.md` *(Vol. II, Ch. 15)* | Confirmed | `XREF-10` |
| **BL-DISC-27** | Messenger Billing | **High** | Adapter kurir membaca `order.payment?.totalBayar \|\| tagihan` (salah properti + fallback ke tagihan), membuat order belum bayar terlihat `Lunas` di riwayat adapter. | `52-MASTER-DATA-MESSENGER-BUSINESS-RULES.md` *(Vol. II, Ch. 14)*, `53-BUSINESS-LOGIC-DISCREPANCIES-CANONICAL-RULES.md` *(Vol. II, Ch. 15)* | Confirmed | `XREF-10` |
| **BL-DISC-28** | Messenger Tasks | **Medium** | Ketidakcocokan cakupan pool tugas, Stage 3/8 riwayat, & `reassignMessengerTask` menimpa seluruh slot tanpa mereset `taskAcceptance`. | `52-MASTER-DATA-MESSENGER-BUSINESS-RULES.md` *(Vol. II, Ch. 14)*, `53-BUSINESS-LOGIC-DISCREPANCIES-CANONICAL-RULES.md` *(Vol. II, Ch. 15)* | Confirmed | `XREF-10` |
| **BL-DISC-29** | Messenger Notes/Takeover | **Medium** | 7 aksi `messengerTaskAdapter` mengirim `note` via `updateOrder` (`403` untuk kurir); `completeSamsatProcess` mengisi `samsatMessenger` walau `takeover: false`. | `52-MASTER-DATA-MESSENGER-BUSINESS-RULES.md` *(Vol. II, Ch. 14)*, `53-BUSINESS-LOGIC-DISCREPANCIES-CANONICAL-RULES.md` *(Vol. II, Ch. 15)* | Confirmed | `XREF-10` |
| **BL-DISC-30** | Master Data / Users | **Low** | `serviceStore` simpan `svc-blokir-stnk` mati; `paymentMethodStore` wajib `bank` TS param & tak cek `sun89_auth_token`; default reset password `"admin123"` vs `"01011990"`. | `52-MASTER-DATA-MESSENGER-BUSINESS-RULES.md` *(Vol. II, Ch. 14)*, `53-BUSINESS-LOGIC-DISCREPANCIES-CANONICAL-RULES.md` *(Vol. II, Ch. 15)* | Confirmed | `XREF-01` |

### 2.5 Phase H — Deployment, Environment & Infrastructure Discrepancies ([62 (Ch. 8)](#ch-62))

> *Catatan:* Phase H menetapkan kategori eksplisit (**Confirmed source-level**), memisahkan **24 diskrepansi (`DEP-DISC-01`–`24`)** dari **12 *unknowns* (`INFRA-UNK-01`–`12`)**, tanpa label High/Medium/Low formal pada tabel sumber.

| ID Asli | Kategori | Severity Asli | Deskripsi Singkat | Dokumen Terkait | Status | Klaster |
| --- | --- | --- | --- | --- | --- | --- |
| **DEP-DISC-01** | Runtime / Dependencies | N/A | `tsx` absen dari `package.json` walau `admin-sun89.service`, `deploy.sh`, & `backup-offsite.sh` menggunakannya pasca `npm ci --omit=dev`. | [57 (Ch. 3)](#ch-57), [62 (Ch. 8)](#ch-62) | Confirmed | — |
| **DEP-DISC-02** | Build / Entry Point | N/A | `build-server.mjs` menghasilkan `dist-server/server.mjs` yang diabaikan `package-release.ts` & `admin-sun89.service` (`tsx`), namun dijalankan `start-production.cjs`. | [57 (Ch. 3)](#ch-57), [62 (Ch. 8)](#ch-62) | Confirmed | — |
| **DEP-DISC-03** | Release Packaging | N/A | `package-release.ts` mengecualikan `scripts/` & `docs/`, mematahkan hook `backup.ts`/`smoke-test.ts` pada `deploy.sh` & `backup-offsite.sh`. | [57 (Ch. 3)](#ch-57), [62 (Ch. 8)](#ch-62) | Confirmed | — |
| **DEP-DISC-04** | Smoke Test Port | N/A | `deploy.sh:119` mengirim `http://127.0.0.1:3000` (port dev Vite) sebagai target frontend ke `smoke-test.ts`. | [57 (Ch. 3)](#ch-57), [62 (Ch. 8)](#ch-62) | Confirmed | — |
| **DEP-DISC-05** | Dependencies Hygiene | N/A | Toolchain build frontend (`vite`, `@vitejs/plugin-react`, `tailwindcss`, `@tailwindcss/vite`) tercantum di `dependencies`. | [57 (Ch. 3)](#ch-57), [62 (Ch. 8)](#ch-62) | Confirmed | — |
| **DEP-DISC-06** | Shared Dirs & Version | N/A | `deploy.sh` tidak membuat `shared/{data,uploads,backups}` dengan `ProtectSystem=full`/`chmod 750`; `server.ts:20` mencatat versi *hardcoded* `1.0.0` vs `package.json` `0.0.1`. | [55 (Ch. 1)](#ch-55), [57 (Ch. 3)](#ch-57), [62 (Ch. 8)](#ch-62) | Confirmed | — |
| **DEP-DISC-07** | Env Validation | N/A | Coercion `NODE_ENV` ke `"development"` (`env.ts:309`) membuat blok error `validateEnv` unreachable; 5 file baca `process.env.NODE_ENV` langsung. | [56 (Ch. 2)](#ch-56), [62 (Ch. 8)](#ch-62) | Confirmed | `XREF-09` |
| **DEP-DISC-08** | Env Contract Completeness | N/A | `TRUST_PROXY` & `RATE_LIMIT_*_MAX` tanpa validasi; `parseInt` terima suffix invalid; 20+ variabel dibaca di luar `env.ts`; JSDoc `600` vs default `3000`. | [56 (Ch. 2)](#ch-56), [62 (Ch. 8)](#ch-62) | Confirmed | — |
| **DEP-DISC-09** | Dead Env / Stubs | N/A | 4 alias rate limit `.env.production.template`, `VITE_APP_DATA_PROVIDER`, `SUN89_DEV_ORCHESTRATED` tidak terpakai; `SMTP_*` tanpa *mailer client* aktif. | [56 (Ch. 2)](#ch-56), [62 (Ch. 8)](#ch-62) | Confirmed | `XREF-14` |
| **DEP-DISC-10** | Proxy & Backup Env | N/A | `TRUST_PROXY` default `"false"` di produksi (`env.ts:333`); `backup-offsite.sh` memanggil `backup.ts` tanpa memuat `/opt/admin-sun89/shared/.env`. | [56 (Ch. 2)](#ch-56), [60 (Ch. 6)](#ch-60), [61 (Ch. 7)](#ch-61), [62 (Ch. 8)](#ch-62) | Confirmed | `XREF-09` |
| **DEP-DISC-11** | Domains, CORS & Bind | N/A | Ketidakselarasan domain (`sun89birojasa.com` vs `admin.birojasa.com`); `app.ts:75` tak izinkan `Idempotency-Key`/`X-Expected-Version`; `server.ts:18` listen pada `0.0.0.0`. | [61 (Ch. 7)](#ch-61), [62 (Ch. 8)](#ch-62) | Confirmed | `XREF-04` |
| **DEP-DISC-12** | Proxy Security Headers | N/A | Nginx `/assets/` meniadakan header keamanan blok `server {}`; HSTS duplikat beda umur (`63072000` vs `31536000`); sintaks usang `listen 443 ssl http2;`. | [61 (Ch. 7)](#ch-61), [62 (Ch. 8)](#ch-62) | Confirmed | — |
| **DEP-DISC-13** | SQLite Shutdown & Timeout | N/A | `PRAGMA synchronous` tak diset eksplisit; `closeDb()` tanpa `wal_checkpoint`; Node `10000ms` sama dengan `TimeoutStopSec=10` (nol margin). | [58 (Ch. 4)](#ch-58), [62 (Ch. 8)](#ch-62) | Confirmed | — |
| **DEP-DISC-14** | Hybrid Migrations | N/A | `schema.ts` auto-DDL memanggil fungsi tertentu 2x; `migrationFramework.ts` *unwired*; skrip CLI manual terpisah tanpa `busy_timeout`. | [58 (Ch. 4)](#ch-58), [62 (Ch. 8)](#ch-62) | Confirmed | — |
| **DEP-DISC-15** | Production Seeding | N/A | `seedDatabase()` berjalan tanpa syarat di produksi (`samsat_offices < 514` + log password acak ke stdout); `run_seed_phase1.ts` terblokir guard & usang. | [58 (Ch. 4)](#ch-58), [62 (Ch. 8)](#ch-62) | Confirmed | — |
| **DEP-DISC-16** | Backup Guard Conflict | N/A | `scripts/backup.ts` mengakses `db` tanpa `ALLOW_OPERATIONAL_WRITE=true` atau `initDatabase()`, gagal bila `DB_PATH` di lokasi default. | [58 (Ch. 4)](#ch-58), [60 (Ch. 6)](#ch-60), [62 (Ch. 8)](#ch-62) | Confirmed | — |
| **DEP-DISC-17** | Rollback & `docs/` Drift | N/A | Rollback `deploy.sh` tak memulihkan DB pra-upgrade; `docs/deployment.md` & `production-runbook.md` menyelisihi `package.json` (`>=22`) & `deploy/` (`/opt/admin-sun89`, `admin-sun89.service`). | [57 (Ch. 3)](#ch-57), [58 (Ch. 4)](#ch-58), [62 (Ch. 8)](#ch-62) | Confirmed | — |
| **DEP-DISC-18** | Non-Atomic Storage | N/A | `saveFile()` langsung `writeFile` (bukan temp+rename); tak ada orphan GC worker; `file_deletion_jobs` terbatas `PERSONAL_AVATAR` & manual. | [59 (Ch. 5)](#ch-59), [62 (Ch. 8)](#ch-62) | Confirmed | `XREF-13` |
| **DEP-DISC-19** | In-Memory Tickets | N/A | `DocumentTicketService` menyimpan tiket sementara di `Map` proses lokal (hilang saat restart, non-*clusterable*). | [59 (Ch. 5)](#ch-59), [61 (Ch. 7)](#ch-61), [62 (Ch. 8)](#ch-62) | Confirmed | `XREF-13` |
| **DEP-DISC-20** | Upload Payload Cap | N/A | Nginx/Caddy `10M/10MB` vs `MAX_FILE_SIZE_BYTES` hingga 50MB vs unggahan publik `upload.array("files", 12)`. | [59 (Ch. 5)](#ch-59), [62 (Ch. 8)](#ch-62) | Confirmed | `XREF-08` |
| **DEP-DISC-21** | Backup Gaps | N/A | `backupUploads()` non-rekursif & tanpa manifest SHA-256; `backup-offsite.sh` lewatkan `-pass` CLI, skip enkripsi/`rclone` senyap, & tak rotasi snapshot mentah. | [60 (Ch. 6)](#ch-60), [62 (Ch. 8)](#ch-62) | Confirmed | — |
| **DEP-DISC-22** | Restore & Scheduling Gaps | N/A | Tak ada skrip CLI restore maupun unit `.timer`/`cron` di repo; `restoreDatabase()` & runbook menimpa `database.sqlite` tanpa hapus `-wal`/`-shm` lama. | [60 (Ch. 6)](#ch-60), [62 (Ch. 8)](#ch-62) | Confirmed | — |
| **DEP-DISC-23** | DR Verify & Health Exit | N/A | `verify-dr.ts` hanya cek DB/upload *live* (bukan arsip `.tar.gz`/`.enc` / uji restore); `monitor-health.ts` keluar dengan kode `0` pada status `DEGRADED`. | [57 (Ch. 3)](#ch-57), [60 (Ch. 6)](#ch-60), [62 (Ch. 8)](#ch-62) | Confirmed | — |
| **DEP-DISC-24** | Retention, Smoke & Container Gaps | N/A | Retensi 24h/30d/12m di runbook tak ada implementasinya; `smoke-test.ts` hardcode password demo; tak ada `Dockerfile`/CI-CD di repo. | [55 (Ch. 1)](#ch-55), [57 (Ch. 3)](#ch-57), [60 (Ch. 6)](#ch-60), [62 (Ch. 8)](#ch-62) | Confirmed | — |

---

## 3. Indeks Tambahan: Aturan Terkode & Referensi Historis (`BD-*`, `PF-*`, `M1–M5`, `PUB-02`, Formula)

Untuk menyelesaikan [XDOC-11 (Ch. 11)](#ch-65), berikut pemetaan ID aturan internal & katalog formula yang dirujuk tersebar pada dokumen `10`–`54`:

| Kelompok ID | Lokasi Dokumen | Jumlah / Makna |
| --- | --- | --- |
| **`EST-*` (`EST-DUR-01` s.d. `EST-PRM-01`)** | `48-PRICING-ESTIMATION-COST-CALCULATION.md` *(Vol. II, Ch. 10)*, `54-PHASE-G-BUSINESS-LOGIC-REPORT.md` *(Vol. II, Ch. 16)* | **13** aturan & formula estimasi biaya/pajak/denda/admin/pembulatan/promo |
| **`COGS-*` (`COGS-EXC-01`, `TAX-01`, `RES-01`, `CLS-01`)** | `49-SAMSAT-COGS-COST-RECONCILIATION.md` *(Vol. II, Ch. 11)*, `54-PHASE-G-BUSINESS-LOGIC-REPORT.md` *(Vol. II, Ch. 16)* | **4** aturan pemisahan, resolusi, dan klasifikasi HPP/COGS Samsat |
| **`FIN-*` (`FIN-INV-01..03`, `CBK-01`, `KAS-01`, `PRF-01`, `PNL-01`)** | `50-FINANCE-BUSINESS-LOGIC.md` *(Vol. II, Ch. 12)*, `54-PHASE-G-BUSINESS-LOGIC-REPORT.md` *(Vol. II, Ch. 16)* | **7** kelompok formula penagihan, pembayaran, cashback, kas WIB, profit, & PnL |
| **`BD-WF-01`** | `15-MESSENGER-WORKFLOW.md` *(Vol. I, Ch. 15)*, `20-PHASE-C-WORKFLOW-REPORT.md` *(Vol. I, Ch. 20)*, `52-MASTER-DATA-MESSENGER-BUSINESS-RULES.md` *(Vol. II, Ch. 14)*, `54-PHASE-G-BUSINESS-LOGIC-REPORT.md` *(Vol. II, Ch. 16)* | Kebijakan *Zero Free-Text Notes* untuk kurir (hanya `waitingReason` terstruktur saat `WAITING`) |
| **`BD-FIN-03` / `FIN-03`**, **`BD-RBAC-01`** | `47-ORDER-LIFECYCLE-BUSINESS-RULES.md` *(Vol. II, Ch. 9)* (`BD-FIN-03`), `18-DOCUMENT-NOTIFICATION-AND-AUDIT-WORKFLOW.md` *(Vol. I, Ch. 18)* (`BD-RBAC-01`) | Penetapan server-only `noInvoice` & pemisahan izin audit/RBAC |
| **`PUB-02`** | `43-PUBLIC-API-SECURITY-BOUNDARY.md` *(Vol. II, Ch. 5)* | Generik `404 ORDER_NOT_FOUND` anti-enumerasi detail pelacakan publik |
| **`BD-01..BD-09`, `PF-01..PF-11`, `M1–M5`** | `10-DATABASE-MIGRATIONS.md` *(Vol. I, Ch. 10)*, `11-PHASE-B-DATABASE-REPORT.md` *(Vol. I, Ch. 11)* | Kode skenario pengujian migrasi/kontrak Phase 3B (`phase3bContracts.ts`, `M1–M5` berstatus `DEFERRED`) |

# Appendix B: Complete Master Unknown, Limitation & Verification Registry (44 Entries) {#ch-67}

<div class="source-trace">Primary Source: docs/technical-documentation/67-MASTER-UNKNOWN-LIMITATION-REGISTRY.md</div>


## 1. Taksonomi Status Epistemik

| Kode Kelas Epistemik | Definisi |
| --- | --- |
| **Unknown — Repo Lacks Evidence** | Tidak dapat diketahui karena artefak atau kode pemanggilnya tidak ada di dalam repositori `sun89-birojasa-be`. |
| **Unknown — Scope Prohibited** | Tidak dapat diketahui karena kebijakan inspeksi statis melarang pembacaan `.env`, database live/staging, infrastruktur host, atau eksekusi runtime. |
| **Inferred Behavior** | Perilaku yang ditarik secara logis dari struktur kode atau skrip, tetapi bergantung pada faktor eksternal saat dijalankan. |
| **Documented Not Runtime-Verified** | Perilaku yang tercantum di dokumentasi/kode sumber dan terverifikasi secara statis, tetapi belum diuji saat *runtime* (tidak ada test/E2E/server run). |
| **Known Limitation** | Keterbatasan desain atau mekanisme aktual yang terbukti di kode (bukan sekadar ketidaktahuan). |
| **Confirmed Discrepancy** | Ketidaksesuaian yang sudah berstatus dikonfirmasi pada katalog `PD-*`, `API-DISC-*`, `SEC-*`, `BL-DISC-*`, atau `DEP-DISC-*`. |

---

## 2. Registri Terpadu per Kategori (`UNK-REG-01` s.d. `UNK-REG-32` + `INFRA-UNK-01` s.d. `12`)

### 2.1 Application Behavior (`UNK-REG-01` s.d. `UNK-REG-04`)

| ID | Deskripsi Item | Asal Fase / Dokumen | Status Epistemik | Keterangan |
| --- | --- | --- | --- | --- |
| **`UNK-REG-01`** | Apakah terdapat skrip/ekstensi eksternal yang memicu event window `"sun89_order_mutated"` saat runtime | Phase D (`29-SYNCHRONIZATION-ERROR-AND-RECOVERY-FLOW.md` *(Vol. I, Ch. 29)*, `30-PHASE-D-DATA-FLOW-REPORT.md` *(Vol. I, Ch. 30)*) | **Unknown — Repo Lacks Evidence** | Terkonfirmasi tidak ada `dispatchEvent("sun89_order_mutated")` di `src/` (`PD-02` / `BL-DISC-25`), namun injeksi eksternal di browser tidak bisa disingkirkan secara statis. |
| **`UNK-REG-02`** | Nilai runtime `documentTicketService` (jumlah tiket serentak & tingkat keberhasilan *preview* `<= 30` *range requests*) | Phase C–E (`18-DOCUMENT-NOTIFICATION-AND-AUDIT-WORKFLOW.md` *(Vol. I, Ch. 18)*, `28-MASTER-DATA-AUTH-DOCUMENT-DATA-FLOW.md` *(Vol. I, Ch. 28)*, `36-MASTER-DATA-DOCUMENT-PUBLIC-API.md` *(Vol. I, Ch. 36)*) | **Documented Not Runtime-Verified** | Mekanisme `Map` lokal (`60s` TTL, sweep `30s`, `usedTickets` maks `5.000`) terbaca jelas di kode, belum diukur di trafik nyata. |
| **`UNK-REG-03`** | Keterbatasan skalabilitas *in-memory* pada `LiveSyncManager` (tanpa WebSocket/SSE), `DocumentTicketService`, dan `rateLimiter` (`Map` tanpa batas LRU) | Phase A, D, F, H (`04-BACKEND-ARCHITECTURE.md` *(Vol. I, Ch. 4)*, `29-SYNCHRONIZATION-ERROR-AND-RECOVERY-FLOW.md` *(Vol. I, Ch. 29)*, `43-PUBLIC-API-SECURITY-BOUNDARY.md` *(Vol. II, Ch. 5)*, [59 (Ch. 5)](#ch-59)) | **Known Limitation** | Mengharuskan arsitektur *single-process* (`SEC-18`, `DEP-DISC-19`). |
| **`UNK-REG-04`** | Perilaku aktual fallback Vite `figma:asset/` -> `src/assets` (direktori `src/assets` tidak ada di repo; logo berada di `src/app/assets/logoSun89Base64.ts`) | Phase A (`03-FRONTEND-ARCHITECTURE.md` *(Vol. I, Ch. 3)*, `05-PHASE-A-SYSTEM-MAPPING-REPORT.md` *(Vol. I, Ch. 5)*) | **Documented Not Runtime-Verified** | Terlihat di `vite.config.ts`, tidak diuji via `npm run build` selama inspeksi. |

### 2.2 Database and Data Integrity (`UNK-REG-05` s.d. `UNK-REG-10`)

| ID | Deskripsi Item | Asal Fase / Dokumen | Status Epistemik | Keterangan |
| --- | --- | --- | --- | --- |
| **`UNK-REG-05`** | Isi & status tabel historis di database live/staging (`internal_transfers`, `laba_rugi_snapshots`, `messenger_tasks`, `document_tickets`, `order_documents`, `biaya_layanan`) | Phase B, C, G (`11-PHASE-B-DATABASE-REPORT.md` *(Vol. I, Ch. 11)*, `20-PHASE-C-WORKFLOW-REPORT.md` *(Vol. I, Ch. 20)*, `53-BUSINESS-LOGIC-DISCREPANCIES-CANONICAL-RULES.md` *(Vol. II, Ch. 15)*) | **Unknown — Scope Prohibited** | Kode runtime terkonfirmasi tidak lagi memakai 4 tabel pertama untuk alur operasional utama (`20 §4.2`), tetapi isi baris historis di SQLite produksi tidak dibuka. |
| **`UNK-REG-06`** | Apakah migrasi manual `2026-11-12-001-invoice-order-unique.ts`, `2026-11-15-001-normalize-svp-role-to-administrator.ts`, dan `001_add_nopol_clean_functional_index.sql` sudah dieksekusi di DB produksi | Phase B, H (`10-DATABASE-MIGRATIONS.md` *(Vol. I, Ch. 10)*, `11-PHASE-B-DATABASE-REPORT.md` *(Vol. I, Ch. 11)*, [58 (Ch. 4)](#ch-58)) | **Unknown — Scope Prohibited** | Di repositori, ketiga berkas tersebut tidak berjalan otomatis saat startup server. |
| **`UNK-REG-07`** | Volume order lama di DB live tanpa `serviceRequirementsSnapshot`, baris `invoice_payments` dengan `payment_method_id IS NULL`, serta invoice berstatus `HOLD_ANOMALY` / `PARTIAL_ESTIMATE` | Phase G (`53-BUSINESS-LOGIC-DISCREPANCIES-CANONICAL-RULES.md` *(Vol. II, Ch. 15)*, `54-PHASE-G-BUSINESS-LOGIC-REPORT.md` *(Vol. II, Ch. 16)*) | **Unknown — Scope Prohibited** | Menentukan seberapa besar dampak nyata cabang fallback lama & proteksi `BL-DISC-18` di produksi. |
| **`UNK-REG-08`** | Latensi aktual dan perilaku antrean `SQLITE_BUSY` (`busy_timeout=5000ms`), `runInTransaction` (*single-writer*), dan `Atomics.wait` (`3000ms` pada `CREATE_ORDER`) di bawah beban konkuren | Phase D, G (`30-PHASE-D-DATA-FLOW-REPORT.md` *(Vol. I, Ch. 30)*, `53-BUSINESS-LOGIC-DISCREPANCIES-CANONICAL-RULES.md` *(Vol. II, Ch. 15)*, `54-PHASE-G-BUSINESS-LOGIC-REPORT.md` *(Vol. II, Ch. 16)*) | **Unknown — Scope Prohibited** | Mekanisme sinkronisasi tercatat di kode, belum diukur saat beban produksi. |
| **`UNK-REG-09`** | Keberadaan format hash PBKDF2 legacy (`1k`/`100k`), peran lama `"svp"`/`"kurir"`, duplikat `customer_accounts.customer_id`, atau kustomisasi tabel `role_permissions` di DB produksi | Phase C, F (`20-PHASE-C-WORKFLOW-REPORT.md` *(Vol. I, Ch. 20)*, `45-PHASE-F-SECURITY-AUDIT-REPORT.md` *(Vol. II, Ch. 7)*) | **Unknown — Scope Prohibited** | Berpengaruh langsung pada tingkat keterpaparan nyata `SEC-02`, `SEC-11`, dan `SEC-22`. |
| **`UNK-REG-10`** | Tabel referensi non-skema (`payroll_history`, `order_messenger_tasks`) & ketiadaan DDL `CHECK(json_valid(...))` serta `UNIQUE(order_no)` pada `schema.ts` | Phase B (`07-ENTITY-RELATIONSHIP-DIAGRAM.md` *(Vol. I, Ch. 7)*, `08-DATA-DICTIONARY.md` *(Vol. I, Ch. 8)*, `09-JSON-AND-SEMISTRUCTURED-DATA.md` *(Vol. I, Ch. 9)*, `11-PHASE-B-DATABASE-REPORT.md` *(Vol. I, Ch. 11)*) | **Known Limitation** | `M1–M5` (`phase3bContracts.ts`) berstatus `DEFERRED`. |

### 2.3 API and External Integrations (`UNK-REG-11` s.d. `UNK-REG-14`)

| ID | Deskripsi Item | Asal Fase / Dokumen | Status Epistemik | Keterangan |
| --- | --- | --- | --- | --- |
| **`UNK-REG-11`** | Bagaimana *Customer Web Portal* eksternal memanggil endpoint `/api/v1/public/*` (header, payload, penanganan error, & autentikasi pelanggan) | Phase C, D, E, F, G (`13-AUTHENTICATION-AND-APPLICATION-FLOW.md` *(Vol. I, Ch. 13)*, `30-PHASE-D-DATA-FLOW-REPORT.md` *(Vol. I, Ch. 30)*, `38-PHASE-E-API-DOCUMENTATION-REPORT.md` *(Vol. I, Ch. 38)*, `45-PHASE-F-SECURITY-AUDIT-REPORT.md` *(Vol. II, Ch. 7)*, `54-PHASE-G-BUSINESS-LOGIC-REPORT.md` *(Vol. II, Ch. 16)*) | **Unknown — Repo Lacks Evidence** | Repositori `sun89-birojasa-be` hanya berisi implementasi backend dan admin SPA `src/`; kode portal pelanggan publik berada di luar repositori. |
| **`UNK-REG-12`** | Keberadaan klien eksternal/integrasi terpisah yang masih mengonsumsi spesifikasi usang `documentation/openapi.yaml` | Phase E (`37-API-ERRORS-CONTRACTS-DISCREPANCIES.md` *(Vol. I, Ch. 37)*, `38-PHASE-E-API-DOCUMENTATION-REPORT.md` *(Vol. I, Ch. 38)*) | **Unknown — Repo Lacks Evidence** | Tercatat **29** endpoint *phantom* dan **57** endpoint kanonik tak terdokumentasi di `openapi.yaml`. |
| **`UNK-REG-13`** | Ketiadaan integrasi SMTP mailer aktif (`nodemailer` tidak ada di `package.json`) & status dummy `sendTestEmail` serta avatar DiceBear eksternal (`Profile.tsx`) | Phase A, C, E, H (`01-SYSTEM-ARCHITECTURE.md` *(Vol. I, Ch. 1)*, `02-TECHNICAL-INVENTORY.md` *(Vol. I, Ch. 2)*, `18-DOCUMENT-NOTIFICATION-AND-AUDIT-WORKFLOW.md` *(Vol. I, Ch. 18)*, `33-AUTH-AUTHORIZATION-MIDDLEWARE-API.md` *(Vol. I, Ch. 33)*, [56 (Ch. 2)](#ch-56)) | **Confirmed Discrepancy** (`DEP-DISC-09`, `API-DISC-08`) | `NotificationConfigService` hanya mencatat log ke `notification_logs`. |
| **`UNK-REG-14`** | Apakah deployment produksi menggunakan skema *same-origin* atau *cross-origin* (menentukan dampak runtime `API-DISC-01` terhadap header `Idempotency-Key` & `X-Expected-Version`) | Phase E (`37-API-ERRORS-CONTRACTS-DISCREPANCIES.md` *(Vol. I, Ch. 37)*, `38-PHASE-E-API-DOCUMENTATION-REPORT.md` *(Vol. I, Ch. 38)*) | **Unknown — Scope Prohibited** | Konfigurasi reverse proxy aktif dan origin aktual di `.env` tidak dapat diverifikasi secara statis. |

### 2.4 Security (`UNK-REG-15` s.d. `UNK-REG-17`)

| ID | Deskripsi Item | Asal Fase / Dokumen | Status Epistemik | Keterangan |
| --- | --- | --- | --- | --- |
| **`UNK-REG-15`** | Keterpakaitan/eksploitabilitas nyata 24 temuan `SEC-01`–`SEC-24` pada runtime produksi (termasuk apakah `SEC-01`–`SEC-07` High Risk dapat dieksploitasi dalam topologi terpasang) | Phase F (`39-SECURITY-ARCHITECTURE-OVERVIEW.md` *(Vol. II, Ch. 1)*, `44-SECURITY-FINDINGS-DISCREPANCIES.md` *(Vol. II, Ch. 6)*, `45-PHASE-F-SECURITY-AUDIT-REPORT.md` *(Vol. II, Ch. 7)*) | **Documented Not Runtime-Verified** | Klasifikasi `Critical: 0, High: 7, Med: 11, Low: 5, Info: 1` adalah estimasi risiko arsitektural statis tanpa penetration testing. |
| **`UNK-REG-16`** | Panjang dan entropi aktual `JWT_SECRET` produksi serta apakah `NODE_ENV` diset tepat `"production"` agar guard `env.ts` aktif (`SEC-07`) | Phase F, H (`40-AUTHENTICATION-JWT-ARCHITECTURE.md` *(Vol. II, Ch. 2)*, `45-PHASE-F-SECURITY-AUDIT-REPORT.md` *(Vol. II, Ch. 7)*, [56 (Ch. 2)](#ch-56)) | **Unknown — Scope Prohibited** | Berkas `.env*` dan rahasia sengaja tidak dibaca. |
| **`UNK-REG-17`** | Apakah reverse proxy produksi menyisipkan header global `Content-Security-Policy` (karena Express dan `deploy/nginx` maupun `Caddyfile` tidak mendefinisikan CSP global di luar iframe `/preview`) | Phase F, H (`39-SECURITY-ARCHITECTURE-OVERVIEW.md` *(Vol. II, Ch. 1)*, `45-PHASE-F-SECURITY-AUDIT-REPORT.md` *(Vol. II, Ch. 7)*, [61 (Ch. 7)](#ch-61)) | **Unknown — Scope Prohibited** | Konfigurasi aktif `/etc/nginx/` atau `/etc/caddy/` di host target tidak dapat diakses (`INFRA-UNK-02`). |

### 2.5 Business Logic (`UNK-REG-18` s.d. `UNK-REG-20`)

| ID | Deskripsi Item | Asal Fase / Dokumen | Status Epistemik | Keterangan |
| --- | --- | --- | --- | --- |
| **`UNK-REG-18`** | Perilaku runtime atas 24 formula `EST-*`/`COGS-*`/`FIN-*` terhadap dataset produksi aktual (termasuk pemakaian endpoint backend-only `/laba-rugi`, `/pnl`, `/cash-reconciliation`, `/order-corrections/*`) | Phase C, E, G (`16-FINANCE-WORKFLOW.md` *(Vol. I, Ch. 16)*, `38-PHASE-E-API-DOCUMENTATION-REPORT.md` *(Vol. I, Ch. 38)*, `54-PHASE-G-BUSINESS-LOGIC-REPORT.md` *(Vol. II, Ch. 16)*) | **Documented Not Runtime-Verified** | Diverifikasi melalui kode sumber saja; belum ada verifikasi eksekusi tes/E2E di lingkup dokumentasi. |
| **`UNK-REG-19`** | Pengaruh aktual flag `SUN89_STAGING_MODE` dan migrasi historis pada instance staging/prod terhadap tabel non-aktif seperti `biaya_layanan` | Phase G (`53-BUSINESS-LOGIC-DISCREPANCIES-CANONICAL-RULES.md` *(Vol. II, Ch. 15)*) | **Unknown — Scope Prohibited** | Konfigurasi runtime instance di luar repo tidak diinspeksi. |
| **`UNK-REG-20`** | Apakah fitur backend-only (`/api/order-corrections/*`, `/api/wilayah/*`, `/api/finance/invoices/:id/payments/:pid/verify`, `POST /invoices/:id/complete`) dipanggil oleh alat operasional / CLI eksternal | Phase C, E (`20-PHASE-C-WORKFLOW-REPORT.md` *(Vol. I, Ch. 20)*, `32-API-ENDPOINT-INVENTORY.md` *(Vol. I, Ch. 32)*, `38-PHASE-E-API-DOCUMENTATION-REPORT.md` *(Vol. I, Ch. 38)*) | **Unknown — Repo Lacks Evidence** | Tidak ditemukan pemanggil di `src/`, tetapi pemanggil eksternal di luar repo tidak bisa dipastikan. |

### 2.6 Deployment and Infrastructure (`INFRA-UNK-01` s.d. `INFRA-UNK-12`)

Seluruh **12 *infrastructure unknowns*** dari [62-DEPLOYMENT-CONFIGURATION-OPERATIONAL-DISCREPANCIES.md (Ch. 8)](#ch-62) dipertahankan dengan ID asli:

| ID Asli | Domain | Status Epistemik | Deskripsi Singkat |
| --- | --- | --- | --- |
| **`INFRA-UNK-01`** | Topologi Server / Host | **Unknown — Scope Prohibited** | OS distro, CPU/RAM/disk, jumlah VM/VPS, & ko-lokasi proxy vs backend. |
| **`INFRA-UNK-02`** | Reverse Proxy Aktif | **Unknown — Scope Prohibited** | Proxy aktual terpasang (Nginx vs Caddy vs lainnya) & konfigurasi aktifnya. |
| **`INFRA-UNK-03`** | Konfigurasi `.env` Produksi | **Unknown — Scope Prohibited** | Nilai aktual `.env` (`/opt/admin-sun89/shared/.env`: `PORT`, `DB_PATH`, `CORS_ORIGIN`, `TRUST_PROXY`, dll.). |
| **`INFRA-UNK-04`** | Toolchain & Binari Host | **Unknown — Scope Prohibited** | Versi eksak Node (`>=22`), npm/bun, OpenSSL, SQLite, & ketersediaan `tsx`/`rclone` di host. |
| **`INFRA-UNK-05`** | Supervisi `systemd` | **Unknown — Scope Prohibited** | Nama unit aktif (`admin-sun89` vs `sun89`), kebijakan restart, & log `journald`. |
| **`INFRA-UNK-06`** | Penjadwal Backup & Cloud | **Unknown — Scope Prohibited** | Keberadaan `cron`/`.timer` aktif, remote `OFFSITE_RCLONE_REMOTE`, & `BACKUP_ENCRYPTION_KEY`. |
| **`INFRA-UNK-07`** | TLS, DNS & Firewall | **Unknown — Scope Prohibited** | Domain aktif, validitas sertifikat ACME, & firewall (termasuk proteksi port `:3001`). |
| **`INFRA-UNK-08`** | Observabilitas Eksternal | **Unknown — Scope Prohibited** | Uptime checker, eksekusi berkala `monitor-health.ts`, rotasi log, & sistem alerting. |
| **`INFRA-UNK-09`** | Beban & Volume SQLite | **Unknown — Scope Prohibited** | Ukuran `database.sqlite`/`-wal`/`-shm`, ruang disk, & frekuensi tulis aktual. |
| **`INFRA-UNK-10`** | Kapasitas Disk & Upload | **Unknown — Scope Prohibited** | Partisi penyimpanan `UPLOAD_DIR`, jumlah file terunggah, & riwayat sukses backup. |
| **`INFRA-UNK-11`** | Pipeline Rilis / CI-CD | **Unknown — Repo Lacks Evidence** | Apakah build/release (`deploy.sh`) dijalankan manual operator atau pipeline eksternal. |
| **`INFRA-UNK-12`** | Infrastruktur SMTP Relay | **Unknown — Repo Lacks Evidence** | Ketersediaan host/relay SMTP eksternal untuk integrasi email masa depan. |

### 2.7 Operational Procedures (`UNK-REG-21` s.d. `UNK-REG-24`)

| ID | Deskripsi Item | Asal Fase / Dokumen | Status Epistemik | Keterangan |
| --- | --- | --- | --- | --- |
| **`UNK-REG-21`** | Kondisi aktual pelaksanaan skrip maintenance ad-hoc di `scripts/` (`reconcile-historical-inv-1126.ts`, `reconcile-invoices.ts`, `verify_p0_stability.ts`, `verify_uploads_manifest.cjs`) | Phase H ([58 (Ch. 4)](#ch-58), [64 (Ch. 10)](#ch-64)) | **Unknown — Scope Prohibited** | Tidak ada log eksekusi historis skrip operasional tersebut di repositori. |
| **`UNK-REG-22`** | Apakah tim operasional mengikuti `docs/deployment.md` / `docs/production-runbook.md` (`/var/www/adminsunbirojasa`, `sun89.service`) atau `deploy/` (`/opt/admin-sun89`, `admin-sun89.service`) | Phase A, H (`02-TECHNICAL-INVENTORY.md` *(Vol. I, Ch. 2)*, [57 (Ch. 3)](#ch-57), [62 (Ch. 8)](#ch-62)) | **Unknown — Scope Prohibited** | Konflik terdokumentasi di `XDOC-07` & `DEP-DISC-17`. |
| **`UNK-REG-23`** | Belum adanya prosedur restore CLI otomatis dan tidak terujinya dekripsi/ekstraksi arsip backup `.tar.gz.enc` pada `verify-dr.ts` | Phase H ([60 (Ch. 6)](#ch-60), [62 (Ch. 8)](#ch-62)) | **Confirmed Discrepancy** (`DEP-DISC-22`, `DEP-DISC-23`) | — |
| **`UNK-REG-24`** | Proses pembersihan berkas yatim di `UPLOAD_DIR` & retry manual `file_deletion_jobs` di produksi (apakah dijalankan berkala atau tidak) | Phase C, H (`18-DOCUMENT-NOTIFICATION-AND-AUDIT-WORKFLOW.md` *(Vol. I, Ch. 18)*, [59 (Ch. 5)](#ch-59)) | **Unknown — Scope Prohibited** | Di kode hanya tersedia untuk `PERSONAL_AVATAR` dan endpoint retry manual (`DEP-DISC-18`). |

### 2.8 External Dependencies (`UNK-REG-25` s.d. `UNK-REG-27`)

| ID | Deskripsi Item | Asal Fase / Dokumen | Status Epistemik | Keterangan |
| --- | --- | --- | --- | --- |
| **`UNK-REG-25`** | Keandalan dan lokasi CDN eksternal avatar fallback `api.dicebear.com` (`Profile.tsx`) serta ketersediaan akses internet keluar dari browser klien | Phase A, C (`02-TECHNICAL-INVENTORY.md` *(Vol. I, Ch. 2)*, `03-FRONTEND-ARCHITECTURE.md` *(Vol. I, Ch. 3)*, `17-MASTER-DATA-AND-ADMIN-WORKFLOW.md` *(Vol. I, Ch. 17)*) | **Inferred Behavior** | Gambar gagal dimuat apabila klien offline atau CDN terblokir. |
| **`UNK-REG-26`** | Konfigurasi bucket/provider cloud untuk `rclone` (`OFFSITE_RCLONE_REMOTE` S3/B2/R2/SFTP) & ketersediaan biner `tsx`/`rclone`/`openssl` di host | Phase H ([60 (Ch. 6)](#ch-60), [62 (Ch. 8)](#ch-62)) | **Unknown — Scope Prohibited** | Merujuk langsung pada `INFRA-UNK-04` dan `INFRA-UNK-06`. |
| **`UNK-REG-27`** | Perilaku paket pihak ketiga tertentu di runtime produksi (mis. konversi `heic2any` di browser untuk unggahan `.heic`, `multer`, & implementasi internal `node:sqlite` pada Node `>=22.0.0`) | Phase E, H (`37-API-ERRORS-CONTRACTS-DISCREPANCIES.md` *(Vol. I, Ch. 37)*, [57 (Ch. 3)](#ch-57), [58 (Ch. 4)](#ch-58)) | **Documented Not Runtime-Verified** | Dikenali dari `package.json` & kode pemanggil; tidak dijalankan saat inspeksi. |

### 2.9 Documentation and Verification Limitations (`UNK-REG-28` s.d. `UNK-REG-32`)

| ID | Deskripsi Batasan | Asal Fase / Dokumen | Status Epistemik | Implikasi terhadap Konsolidasi |
| --- | --- | --- | --- | --- |
| **`UNK-REG-28`** | **Inspeksi Statis Murni (Tanpa Runtime/Tests/Build):** Tidak ada server dijalankan, tidak ada eksekusi `npm test`, `test:e2e`, `vite build`, `eslint`, atau `tsc`. | Semua Fase A–I (`05`, `11`, `20`, `30`, `38`, `45`, `54`, `63`) | **Known Limitation** | Perilaku dinamis (*race condition*, *runtime memory*, eksekusi test `tests/` & `e2e/`) tidak diverifikasi. |
| **`UNK-REG-29`** | **Larangan Akses Rahasia & Data Nyata:** `.env*`, kredensial, file `.sqlite`, `uploads/`, `backups/`, dan infrastruktur remote tidak pernah dibuka. | Semua Fase A–I | **Known Limitation** | Seluruh parameter operasional aktual masuk kategori `Unknown — Scope Prohibited`. |
| **`UNK-REG-30`** | **Dokumen Historis di Luar Scope sebagai Sumber Kebenaran:** `documentation/openapi.yaml`, `docs/deployment.md`, `docs/production-runbook.md`, `docs/audit_arsitektur_data/`, dan `docs/user-manual/` tidak dijadikan kebenaran primer dan tidak disunting. | Phase A, E, H (`05-PHASE-A-SYSTEM-MAPPING-REPORT.md` *(Vol. I, Ch. 5)*, `37-API-ERRORS-CONTRACTS-DISCREPANCIES.md` *(Vol. I, Ch. 37)*, [62 (Ch. 8)](#ch-62)) | **Known Limitation** | Selisih terhadap `openapi.yaml` dan `docs/deployment.md` dicatat sebagai diskrepansi terkonfirmasi. |
| **`UNK-REG-31`** | **Tanpa Pelaksanaan Pemindai Keamanan / Pen-Test:** Tidak dilakukan fuzzing, DAST, atau eksploitasi terhadap 24 temuan `SEC-01`–`SEC-24`. | Phase F (`44-SECURITY-FINDINGS-DISCREPANCIES.md` *(Vol. II, Ch. 6)*, `45-PHASE-F-SECURITY-AUDIT-REPORT.md` *(Vol. II, Ch. 7)*) | **Known Limitation** | Tingkat risiko `SEC-*` merupakan estimasi statis. |
| **`UNK-REG-32`** | **Potensi Evolusi Kode Pasca-Fase:** Dokumentasi A–H merefleksikan *snapshot* statis repositori saat penyusunan; perubahan kode di masa depan akan membuat dokumen usang tanpa SOP pemeliharaan. | Phase I ([69 (Ch. 13)](#ch-69)) | **Known Limitation** | Dikelola melalui panduan pemeliharaan pada dokumen `69`. |
