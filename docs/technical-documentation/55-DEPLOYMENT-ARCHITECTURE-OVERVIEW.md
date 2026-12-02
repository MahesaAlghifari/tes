# 55 — Deployment Architecture Overview

> **Fase Dokumentasi:** Phase H — Deployment & Environment Architecture  
> **Cakupan:** Arsitektur *deployment* statis, klasifikasi tingkat kejelasan infrastruktur, topologi *runtime* yang dapat dibuktikan, serta hubungan *deployment* antara Frontend dan Backend pada sistem Admin SUN89.  
> **Metode:** Inspeksi statis *source code*, skrip operasional, berkas konfigurasi `deploy/`, dan dokumentasi operasional repositori (tanpa akses `.env*`, *runtime probing*, atau pengujian infrastruktur langsung).

---

## 1. Tujuan & Klasifikasi Evidensi Infrastruktur

Dokumen ini merangkum keseluruhan arsitektur *deployment* Admin SUN89 berdasarkan artefak yang tersedia di repositori. Karena infrastruktur terpasang (*live host*, DNS, *systemd state*, berkas `.env` aktual, maupun penyimpanan cloud *off-site*) berada di luar repositori kode, seluruh fakta dalam Phase H dipisahkan secara ketat ke dalam lima kategori:

| Kategori Klasifikasi | Definisi Operasional | Contoh Representatif di Repositori |
| --- | --- | --- |
| **1. Repository-Defined Configuration** | Konfigurasi, skrip, unit layanan, atau aturan yang didefinisikan langsung dalam kode sumber maupun direktori `deploy/` dan `scripts/`. | [`deploy/admin-sun89.service`](file:///d:/Project%20Sun89Biro%20Jasa/Be/sun89-birojasa-be/deploy/admin-sun89.service), [`deploy/nginx/admin-sun89.conf`](file:///d:/Project%20Sun89Biro%20Jasa/Be/sun89-birojasa-be/deploy/nginx/admin-sun89.conf), [`deploy/caddy/Caddyfile`](file:///d:/Project%20Sun89Biro%20Jasa/Be/sun89-birojasa-be/deploy/caddy/Caddyfile), [`server/src/config/env.ts`](file:///d:/Project%20Sun89Biro%20Jasa/Be/sun89-birojasa-be/server/src/config/env.ts) |
| **2. Documented Deployment Intent** | Niat arsitektural, panduan prosedur, atau klaim topologi yang tertulis pada `docs/` dan komentar template, yang tidak selalu identik dengan skrip `deploy/`. | [`docs/deployment.md`](file:///d:/Project%20Sun89Biro%20Jasa/Be/sun89-birojasa-be/docs/deployment.md), [`docs/production-runbook.md`](file:///d:/Project%20Sun89Biro%20Jasa/Be/sun89-birojasa-be/docs/production-runbook.md), [`deploy/.env.production.template`](file:///d:/Project%20Sun89Biro%20Jasa/Be/sun89-birojasa-be/deploy/.env.production.template) |
| **3. Source-Inferred Configuration** | Perilaku atau asumsi *runtime* yang terbentuk secara implisit oleh kode (misalnya fallback, port default, pemuatan `.env`, atau penyajian SPA di Express). | [`server/src/app.ts`](file:///d:/Project%20Sun89Biro%20Jasa/Be/sun89-birojasa-be/server/src/app.ts#L168-L187), [`server/src/server.ts`](file:///d:/Project%20Sun89Biro%20Jasa/Be/sun89-birojasa-be/server/src/server.ts#L10-L52), [`src/app/config/appConfig.ts`](file:///d:/Project%20Sun89Biro%20Jasa/Be/sun89-birojasa-be/src/app/config/appConfig.ts#L6-L19) |
| **4. Unknown Deployment Configuration** | Komponen pendukung yang dirujuk oleh dokumentasi/komentar tetapi definisi otomasi atau pengendalinya tidak ada di repositori (`cron`, *systemd timer*, CI/CD, DNS/SSL aktual). | Penjadwal `cron` harian untuk `backup-offsite.sh`, integrasi *rclone remote*, sertifikat TLS aktual (`INFRA-UNK-01` s.d. `INFRA-UNK-12`) |
| **5. Unverifiable Actual Deployed Infrastructure** | Keadaan host produksi/staging aktual yang tidak dapat diverifikasi dari inspeksi statis repositori. | Spesifikasi VPS/VM, status proses aktif, isi berkas `.env` produksi, ukuran disk & *uptime* (`INFRA-UNK-01` s.d. `INFRA-UNK-10`) |

---

## 2. Profil Sistem & Abstraksi *Deployment*

Berdasarkan [`package.json`](file:///d:/Project%20Sun89Biro%20Jasa/Be/sun89-birojasa-be/package.json#L1-L33) dan [`server/src/server.ts`](file:///d:/Project%20Sun89Biro%20Jasa/Be/sun89-birojasa-be/server/src/server.ts#L1-L54), Admin SUN89 didesain sebagai **aplikasi host tunggal (*single-server deployment*)** berbasis Node.js `>=22.0.0` (memanfaatkan modul bawaan `node:sqlite` dan `process.loadEnvFile()`):

- **Tidak ditemukan artefak kontainerisasi atau CI/CD di repositori:** Tidak ada `Dockerfile`, `docker-compose.yml` / `docker-compose.yaml`, `Procfile`, maupun `.github/workflows/*` di dalam repositori.
- **Tidak ditemukan orkestrasi multi-node / *clustering*:** Proses backend berjalan sebagai instance tunggal Express (`app.listen(CONFIG.PORT)`), menggunakan penyimpanan lokal SQLite WAL dan sistem berkas lokal, serta menyimpan *document access ticket* di memori lokal proses ([`DocumentTicketService`](file:///d:/Project%20Sun89Biro%20Jasa/Be/sun89-birojasa-be/server/src/services/documentTicketService.ts)).
- **Paket Manager Ganda di Repositori:** Repositori memiliki `package-lock.json` dan `bun.lock`, namun skrip rilis & deploy (`deploy/deploy.sh`, `scripts/package-release.ts`) mengasumsikan `npm ci --omit=dev` dan `package-lock.json`.

---

## 3. Arsitektur *Deployment* Keseluruhan

Repositori mendefinisikan tiga jalur arsitektur *deployment*/*eksekusi*:
1. **Topologi Produksi Terpaket (*Repository-Defined*):** Reverse proxy (Nginx atau Caddy pada `:80/:443`) menyajikan bundel statis SPA dari `/opt/admin-sun89/current/dist`, memblokir akses publik ke `/uploads*` (`404`), dan meneruskan `/api/*` ke backend Express di `127.0.0.1:3001` yang disupervisi oleh `systemd` ([`deploy/admin-sun89.service`](file:///d:/Project%20Sun89Biro%20Jasa/Be/sun89-birojasa-be/deploy/admin-sun89.service)).
2. **Topologi Monolitik Alternatif (*Source-Inferred*):** Jika `NODE_ENV=production`, `SERVE_ADMIN_SPA !== "false"`, dan `dist/index.html` tersedia, Express sendiri dapat menyajikan `dist/` dan *fallback* SPA secara langsung dari [`server/src/app.ts`](file:///d:/Project%20Sun89Biro%20Jasa/Be/sun89-birojasa-be/server/src/app.ts#L168-L187).
3. **Topologi Pengembangan & Staging Terisolasi (*Repository-Defined*):** Dikelola oleh [`scripts/dev-orchestrator.cjs`](file:///d:/Project%20Sun89Biro%20Jasa/Be/sun89-birojasa-be/scripts/dev-orchestrator.cjs) (`:3000` -> `:3001`) dan [`scripts/staging-orchestrator.cjs`](file:///d:/Project%20Sun89Biro%20Jasa/Be/sun89-birojasa-be/scripts/staging-orchestrator.cjs) (`:3100` -> `:3101` dengan direktori sementara `os.tmpdir()` dan `SUN89_STAGING_MODE=1`).

```mermaid
flowchart TB
    Internet["Klien Web dan Publik (HTTPS :443)"] --> Proxy["Reverse Proxy: Nginx / Caddy (:80 redirect, :443 TLS)"]
    PubSite["Website Publik Eksternal (CORS_ORIGIN)"] --> Proxy

    subgraph HostNode["Single Host Server (Repository-Defined: /opt/admin-sun89)"]
        Proxy -->|"/assets/* dan SPA /"| DistStatic["Static Frontend SPA (current/dist/)"]
        Proxy -->|"/uploads* -> HTTP 404"| Blocked["Direct Upload Access Denied"]
        Proxy -->|"/api/* -> 127.0.0.1:3001"| Express["Node.js >=22 Express Backend (admin-sun89.service)"]

        subgraph SharedState["Shared Persistent State (/opt/admin-sun89/shared/)"]
            EnvFile["Secret Config (.env chmod 600)"]
            SqliteDB["SQLite WAL Database (data/database.sqlite)"]
            UploadsDir["Physical Documents (uploads/ chmod 640)"]
            BackupsDir["Snapshots & Tarballs (backups/)"]
        end

        EnvFile -.->|"EnvironmentFile systemd / loadEnvFile"| Express
        Express <-->|"node:sqlite + runInTransaction"| SqliteDB
        Express <-->|"LocalDiskDocumentStorage"| UploadsDir
    end

    BackupJob["Off-Site Backup Workflow (deploy/backup-offsite.sh via Cron Eksternal)"] --> SqliteDB
    BackupJob --> UploadsDir
    BackupJob --> BackupsDir
    BackupJob -.->|"rclone copy (opsional)"| OffsiteCloud["Cloud Storage Remote (OFFSITE_RCLONE_REMOTE)"]
```

---

## 4. Topologi *Runtime* yang Dapat Dibuktikan

Diagram berikut menggambarkan komponen proses aktual yang berjalan di berbagai mode yang dapat dibuktikan dari kode sumber:

```mermaid
flowchart LR
    subgraph ModeProd["Mode Produksi (deploy/ + server.ts)"]
        P_Proxy["Nginx / Caddy (:443)"] -->|"/api/*"| P_Node["systemd: node + tsx server/src/server.ts (:3001)"]
        P_Node -.->|"Fallback SPA jika SERVE_ADMIN_SPA != false"| P_Dist["dist/index.html"]
        P_Node --> P_Mem["In-Memory State: DocumentTicketService Map & RateLimiter Map"]
        P_Node --> P_Disk["SQLite WAL + UPLOAD_DIR"]
    end

    subgraph ModeDev["Mode Dev Orchestrated (dev-orchestrator.cjs)"]
        D_Vite["Vite Dev Server (:3000)"] -->|"/api proxy"| D_Be["tsx server/src/server.ts (:3001)"]
        D_Be --> D_Disk["server/data/database.sqlite + server/uploads"]
    end

    subgraph ModeStaging["Mode Staging Terisolasi (staging-orchestrator.cjs)"]
        S_Vite["Vite Staging (:3100, strictPort)"] -->|"/api proxy"| S_Be["tsx server/src/server.ts (:3101, SUN89_STAGING_MODE=1)"]
        S_Be --> S_Tmp["os.tmpdir()/sun89_manual_staging (staging.sqlite, uploads, backups)"]
    end

    subgraph ModeTest["Mode Test Terisolasi (run-test-isolated.cjs)"]
        T_Runner["Node Test Runner (NODE_ENV=test, SUN89_TEST_ISOLATED=1)"] --> T_Tmp["os.tmpdir() Ephemeral DB/Uploads"]
    end
```

### Matriks Mode Eksekusi

| Mode | Titik Masuk / Perintah | Port Web / API | Basis Data & Storage | Isolasi |
| --- | --- | --- | --- | --- |
| **Production (Systemd)** | [`deploy/admin-sun89.service`](file:///d:/Project%20Sun89Biro%20Jasa/Be/sun89-birojasa-be/deploy/admin-sun89.service) atau `npm run server:prod` | Proxy `:443` -> Express `:3001` | `DB_PATH`, `UPLOAD_DIR`, `BACKUP_DIR` (target `/opt/admin-sun89/shared/`) | `EnvironmentFile`, *sandboxing systemd* (`ProtectSystem=full`, `ProtectHome=true`) |
| **Development (`dev:all`)** | `node scripts/dev-orchestrator.cjs` | Vite `:3000` -> Express `:3001` | Default `server/data/database.sqlite`, `server/uploads` | `ALLOW_OPERATIONAL_WRITE=true` disuntikkan oleh orchestrator |
| **Staging Terisolasi** | `node scripts/staging-orchestrator.cjs` | Vite `:3100` -> Express `:3101` | `os.tmpdir()/sun89_manual_staging/*` | **Fail-closed** oleh `env.ts` & `db.ts`: menolak `:memory:`, port `3000/3001`, dan direktori operasional |
| **Sandbox Server** | `node scripts/run-sandbox-server.cjs` | `:3001` (atau `PORT`) | `os.tmpdir()` | Terisolasi untuk uji E2E / verifikasi |
| **Automated Test** | `npm test` (`run-test-isolated.cjs`) | Tanpa port tetap / per tes | `os.tmpdir()` | `db.ts` menolak eksekusi jika `DB_PATH` menunjuk ke DB operasional |

---

## 5. Hubungan *Deployment* Frontend dan Backend

Frontend (`src/` -> `dist/`) dan Backend (`server/src/` atau `dist-server/server.mjs`) memiliki kopling erat secara topologi *same-origin*, tetapi dipaketkan dengan batas terpisah:

```mermaid
flowchart LR
    Browser["Browser Pengguna / Admin"] -->|"1. Request HTML/JS/CSS"| StaticLayer["Proxy Root (/opt/admin-sun89/current/dist) atau Express Static"]
    StaticLayer -->|"2. Memuat appConfig.ts"| ResolveURL{"VITE_API_BASE_URL terisi?"}
    ResolveURL -->|"Ya (Build-Time Injected)"| CustomURL["Gunakan VITE_API_BASE_URL"]
    ResolveURL -->|"Tidak & window != undefined (Default Prod)"| RelativeAPI["Gunakan '/api' (Same-Origin)"]
    RelativeAPI -->|"3. Fetch XHR/Download"| RouterLayer{"Proxy Aktif?"}
    RouterLayer -->|"Nginx / Caddy / Vite Dev Proxy"| BackendAPI["Express /api/* (:3001)"]
    RouterLayer -->|"Express Monolithic Mode"| BackendAPI
```

1. **Resolusi URL API di Frontend ([`src/app/config/appConfig.ts`](file:///d:/Project%20Sun89Biro%20Jasa/Be/sun89-birojasa-be/src/app/config/appConfig.ts#L6-L19)):**
   - Di browser tanpa `VITE_API_BASE_URL`, frontend selalu menggunakan path relatif `"/api"` agar mengikuti skema *same-origin* di balik reverse proxy (Nginx/Caddy/Vite proxy) maupun saat dilayani langsung oleh Express.
   - Di lingkungan Node.js/CLI/Test (`typeof window === "undefined"`), resolusi beralih ke `process.env.API_BASE_URL` atau fallback `"http://localhost:3001/api"`.
2. **Dampak ke Cookie/Auth/CORS:**
   - Autentikasi admin menggunakan `Authorization: Bearer <token>` (JWT HS256), sedangkan permintaan lintas origin (seperti Public Customer API dari website eksternal `sun89birojasa.com`) dikendalikan oleh `CORS_ORIGIN` di [`server/src/app.ts`](file:///d:/Project%20Sun89Biro%20Jasa/Be/sun89-birojasa-be/server/src/app.ts#L62-L77).
   - Layanan *preview* dokumen inline menggunakan iframe/redirect dengan header `Content-Security-Policy: frame-ancestors` yang bersumber dari `CONFIG.getAllowedOrigins()` ([`documentController.ts`](file:///d:/Project%20Sun89Biro%20Jasa/Be/sun89-birojasa-be/server/src/controllers/documentController.ts#L249)).
3. **Sisi Monolitik Express vs Proxy Terpisah:**
   - Konfigurasi produksi di `deploy/` menempatkan **Nginx/Caddy** sebagai penyaji utama `dist/` dengan cache aset 1 tahun (`/assets/`) dan membatasi Express hanya menerima `/api/*`.
   - Meskipun demikian, Express tetap memiliki blok fallback penyajian statis `dist/` di [`server/src/app.ts`](file:///d:/Project%20Sun89Biro%20Jasa/Be/sun89-birojasa-be/server/src/app.ts#L168-L187) kecuali `SERVE_ADMIN_SPA="false"`.

---

## 6. Peta Dokumen Phase H

Seluruh rincian teknis *deployment* dan konfigurasi lingkungan dijabarkan pada dokumen-dokumen berikut:

- [`56-ENVIRONMENT-CONFIGURATION-ARCHITECTURE.md`](./56-ENVIRONMENT-CONFIGURATION-ARCHITECTURE.md) — Pemuatan `.env`, perbandingan mode, katalog lengkap seluruh variabel `process.env.*` & `import.meta.env.*`, serta celah validasi.
- [`57-BUILD-DEPLOYMENT-WORKFLOW.md`](./57-BUILD-DEPLOYMENT-WORKFLOW.md) — Proses *build* Vite & esbuild, pengemasan `releases/<version>/`, `deploy.sh`, orkestrator, dan utilitas kesehatan/*smoke test*.
- [`58-DATABASE-DEPLOYMENT-PERSISTENCE.md`](./58-DATABASE-DEPLOYMENT-PERSISTENCE.md) — Persistensi SQLite WAL, konfigurasi *PRAGMA*, *safety guards*, *auto-schema/seed* di startup, migrasi manual vs *unwired*, serta siklus *shutdown*.
- [`59-FILE-STORAGE-DOCUMENT-PERSISTENCE.md`](./59-FILE-STORAGE-DOCUMENT-PERSISTENCE.md) — Penyimpanan disk `LocalDiskDocumentStorage`, pola tulis non-atomik, *orphan files*, `file_deletion_jobs`, tiket akses *in-memory*, dan batas ukuran file.
- [`60-BACKUP-DISASTER-RECOVERY-ARCHITECTURE.md`](./60-BACKUP-DISASTER-RECOVERY-ARCHITECTURE.md) — Alur backup `VACUUM INTO`, `backup-offsite.sh`, keterbatasan `verify-dr.ts`, absennya skrip restore CLI & cron terotomasi.
- [`61-NETWORK-PROXY-INFRASTRUCTURE-BOUNDARIES.md`](./61-NETWORK-PROXY-INFRASTRUCTURE-BOUNDARIES.md) — Nginx vs Caddy vs Express, batas keamanan jaringan, `TRUST_PROXY`, CORS, *rate limiting*, header keamanan hilang/ganda, serta dependensi terhadap temuan Phase F.
- [`62-DEPLOYMENT-CONFIGURATION-OPERATIONAL-DISCREPANCIES.md`](./62-DEPLOYMENT-CONFIGURATION-OPERATIONAL-DISCREPANCIES.md) — Katalog formal **24 diskrepansi (`DEP-DISC-01` s.d. `DEP-DISC-24`)** dan **12 hal yang belum terverifikasi (`INFRA-UNK-01` s.d. `INFRA-UNK-12`)**.
- [`63-PHASE-H-DEPLOYMENT-ENVIRONMENT-REPORT.md`](./63-PHASE-H-DEPLOYMENT-ENVIRONMENT-REPORT.md) — Laporan penyelesaian Phase H, statistik cakupan, verifikasi kepatuhan, dan rekomendasi lanjutan untuk Phase I.
