# Phase 3.6A — Isolated Staging Infrastructure Report

**Document ID:** `15-PHASE3-6A-STAGING-INFRASTRUCTURE-REPORT.md`  
**Phase:** `Phase 3.6A — Isolated Staging Infrastructure`  
**Reference:** [14-PHASE3-5-STAGING-ENVIRONMENT-PREPARATION-REPORT.md](./14-PHASE3-5-STAGING-ENVIRONMENT-PREPARATION-REPORT.md)  
**Scope:** Infrastructure & Database Isolation Only (No synthetic finance seeding, no feature logic changes, no screenshot capture, no runtime execution in this phase)

---

## 1. Ringkasan Eksekutif & Status Verifikasi

Phase 3.6A mengimplementasikan infrastruktur staging terisolasi minimum yang diperlukan untuk persiapan **Phase 3.6B (Synthetic Data Seeding)** dan **Phase 3 (Screenshot Production)** pada sistem **Admin SUN89 — Biro Jasa**.

Seluruh perubahan dirancang dengan prinsip **fail-closed isolation** sehingga environment staging:
- Tidak pernah menyalin, membaca sebagai sumber data, memodifikasi, atau jatuh kembali (*fallback*) ke database operasional `server/data/database.sqlite` maupun file `.env` operasional.
- Menginisialisasi skema SQLite dan baseline seed statis langsung di lokasi temporer terisolasi (`os.tmpdir()/sun89_manual_staging`).
- Berjalan pada port frontend/backend terpisah (`3100` / `3101` secara default) dan secara eksplisit menolak port default dev/operasional (`3000` / `3001`).

> [!IMPORTANT]
> **Status Verifikasi Phase 3.6A:** Sesuai kebijakan ketat **No-Testing Policy** pada Phase 3.6A, tidak ada eksekusi runtime, unit/integration/E2E test, Playwright, `npm run build`, `npm run lint`, typecheck, maupun startup staging yang dijalankan. Seluruh implementasi dalam laporan ini diverifikasi melalui **inspeksi kode statis** saja dan **belum terverifikasi secara operasional (*not operationally verified*)**.

---

## 2. Arsitektur Infrastruktur Staging yang Diimplementasikan

```text
npm run staging:start / staging:init / staging:reset
  │
  ▼
scripts/staging-orchestrator.cjs
  ├── Validasi path non-operasional (harus di luar repo & server/data|uploads|backups)
  ├── Validasi port staging explicit (default Web 3100, API 3101; tolak 3000/3001)
  ├── Optional --reset: hapus stagingDir + artifact DB (-wal/-shm/-journal) + uploads/backups
  ├── Stage 1: Init DB (npx tsx server/src/database/stagingInit.ts)
  │     ├── Set SUN89_STAGING_MODE="1", SUN89_SKIP_DOTENV="1", ALLOW_OPERATIONAL_WRITE="false"
  │     ├── CONFIG.validate() + assertSafeStagingDbPath(CONFIG.DB_PATH)
  │     └── initDatabase({ runSchema: true, allowOperationalWrite: false, targetPath }) + seedDatabase() + closeDb()
  ├── Stage 2 (jika bukan --init-only): Preflight cek ketersediaan port 3101 & 3100
  ├── Stage 3: Spawn Express backend (server/src/server.ts) -> http://localhost:3101/api
  │            Tunggu readiness check GET /api/health/ready
  └── Stage 4: Spawn Vite dev server (Port 3100, strictPort: true)
               Proxy /api -> http://localhost:3101 via vite.config.ts
```

Perbedaan kunci dibanding orkestrator dev eksisting (`scripts/dev-orchestrator.cjs` & `scripts/run-sandbox-server.cjs`):
- Orkestrator dev eksisting menyalin `server/data/database.sqlite` via `copyFileSync` dan memakai port `3000` / `3001`. File-file tersebut **tidak diubah** agar workflow dev harian tetap utuh.
- Orkestrator staging baru (`scripts/staging-orchestrator.cjs`) **sama sekali tidak memanggil `copyFileSync`** dan hanya menginisialisasi database baru dari skema aplikasi (`initializeSchema` melalui `initDatabase`) dan static baseline seed (`seedDatabase()`).

---

## 3. Lokasi Database Staging & Mekanisme Isolasi Path

Secara default, orkestrator menempatkan seluruh artifact staging di direktori temporer sistem operasi (di luar repository root):

| Artifact | Path Default | Environment Variable Override |
|---|---|---|
| **Staging Root** | `os.tmpdir()/sun89_manual_staging` | `SUN89_STAGING_DIR` |
| **Staging SQLite DB** | `<Staging Root>/staging.sqlite` | `STAGING_DB_PATH` (diteruskan sebagai `DB_PATH`) |
| **Staging Uploads** | `<Staging Root>/uploads` | `STAGING_UPLOAD_DIR` (diteruskan sebagai `UPLOAD_DIR`) |
| **Staging Backups** | `<Staging Root>/backups` | `STAGING_BACKUP_DIR` (diteruskan sebagai `BACKUP_DIR`) |

Mekanisme isolasi di layer konfigurasi & database:
1. **`SUN89_SKIP_DOTENV=1` & `SUN89_STAGING_MODE=1` di [env.ts](file:///d:/Project%20Sun89Biro%20Jasa/Be/sun89-birojasa-be/server/src/config/env.ts):**
   - `loadEnv()` tidak memuat root `.env` maupun `server/.env` ketika `SUN89_STAGING_MODE === "1"` atau `SUN89_SKIP_DOTENV === "1"` (kecuali `ENV_FILE` diset secara eksplisit, misalnya lewat `STAGING_ENV_FILE`).
   - Pada mode staging, getter `CONFIG.DB_PATH`, `CONFIG.UPLOAD_DIR`, dan `CONFIG.BACKUP_DIR` **menghapus fallback default** ke `server/data/database.sqlite`, `server/uploads`, dan `server/backups` (mengembalikan string kosong jika env tidak diset, sehingga validasi fail-closed menolak startup).
2. **`assertSafeStagingDbPath()` di [db.ts](file:///d:/Project%20Sun89Biro%20Jasa/Be/sun89-birojasa-be/server/src/database/db.ts):**
   - Menormalisasi path melalui ancestor `fs.realpathSync` dan perbandingan case-insensitive pada Windows (`win32`).
   - Dijalankan sebagai **`Safety Guard 0`** baik di `getDb()` maupun `getReadOnlyDb()` setiap kali `SUN89_STAGING_MODE === "1"`, mendahului seluruh guard lain dan berlaku terlepas dari nilai `allowOperationalWrite`.

---

## 4. Mekanisme Startup, Inisialisasi & Reset

Tiga script npm ditambahkan pada [package.json](file:///d:/Project%20Sun89Biro%20Jasa/Be/sun89-birojasa-be/package.json):

| Command | Eksekusi | Fungsi |
|---|---|---|
| `npm run staging:init` | `node scripts/staging-orchestrator.cjs --init-only` | Menginisialisasi skema & baseline seed ke database staging terisolasi lalu keluar bersih. |
| `npm run staging:reset` | `node scripts/staging-orchestrator.cjs --init-only --reset` | Menghapus direktori/artifact staging (`stagingDir`, `stagingDbPath` + `-wal`/`-shm`/`-journal`, `stagingUploadDir`, `stagingBackupDir`), lalu inisialisasi ulang DB staging bersih. |
| `npm run staging:start` | `node scripts/staging-orchestrator.cjs` | Inisialisasi DB staging, verifikasi port bebas, menyalakan API staging (`3101`) sampai `/api/health/ready` siap, lalu menyalakan Vite staging (`3100`). |

Inisialisasi dilakukan oleh modul khusus [stagingInit.ts](file:///d:/Project%20Sun89Biro%20Jasa/Be/sun89-birojasa-be/server/src/database/stagingInit.ts) yang memanggil:
- `CONFIG.validate()`
- `assertSafeStagingDbPath(CONFIG.DB_PATH)`
- `initDatabase({ runSchema: true, allowOperationalWrite: false, targetPath: safeDbPath })`
- `seedDatabase()`
- `closeDb()`

Backend server [server.ts](file:///d:/Project%20Sun89Biro%20Jasa/Be/sun89-birojasa-be/server/src/server.ts) & [app.ts](file:///d:/Project%20Sun89Biro%20Jasa/Be/sun89-birojasa-be/server/src/app.ts) tidak perlu dimodifikasi karena `createApp()` sudah menggunakan `CONFIG.DB_PATH` dan `CONFIG.UPLOAD_DIR`, memanggil `CONFIG.getAllowedOrigins()`, serta `resolveApiBaseUrl()` di frontend (`src/app/config/appConfig.ts`) selalu mengarahkan request browser ke path relatif `"/api"`.

---

## 5. Konfigurasi Port Frontend/Backend & Vite Proxy

Perubahan pada [vite.config.ts](file:///d:/Project%20Sun89Biro%20Jasa/Be/sun89-birojasa-be/vite.config.ts) memperkenalkan helper `resolveViteServerConfig()`:

| Parameter | Default Non-Staging (`npm run dev`) | Default Staging (`SUN89_STAGING_MODE=1`) | Perilaku Fail-Closed Staging |
|---|---|---|---|
| **Frontend Port (`VITE_DEV_PORT`)** | `3000` | `3100` (`STAGING_WEB_PORT`) | Wajib integer valid `1024..65535`; **ditolak** jika kosong, `3000`, atau `3001`. |
| **Backend Port (`PORT` / API)** | `3001` | `3101` (`STAGING_API_PORT`) | **Ditolak** oleh orkestrator jika `3000`, `3001`, atau sama dengan port frontend. |
| **API Proxy Target (`VITE_API_PROXY_TARGET`)** | `http://localhost:3001` | `http://localhost:3101` | Wajib URL `http:`/`https:` valid; port target **ditolak** jika `3000` atau `3001`. |
| **Port Binding (`server.strictPort`)** | `false` | `true` | Gagal langsung jika port `3100` terpakai (tidak auto-increment ke port lain). |
| **CORS Origin Backend (`CORS_ORIGIN`)** | `http://localhost:3000,...` | `http://localhost:3100,http://127.0.0.1:3100` | Dibatasi eksplisit oleh orkestrator ke origin staging. |

---

## 6. Fail-Closed Safeguards

Ringkasan pengaman yang aktif pada `SUN89_STAGING_MODE=1`:
1. **Path & Directory Guards (`env.ts`, `db.ts`, `staging-orchestrator.cjs`):**
   - Menolak `DB_PATH`, `UPLOAD_DIR`, atau `BACKUP_DIR` yang kosong, `:memory:`, atau URI SQLite `file:...`.
   - Menolak target yang mengarah ke `server/data/database.sqlite` beserta file sibling `-wal`, `-shm`, `-journal`.
   - Menolak setiap path yang berujung di dalam `server/data`, `server/uploads`, atau `server/backups` (termasuk jika melewati symlink/junction via ancestor realpath resolution).
   - Orkestrator juga menolak seluruh path staging yang berada di dalam `projectRoot`.
2. **Environment Isolation Guard (`env.ts`):**
   - Menonaktifkan pembacaan `.env` operasional secara otomatis di staging mode (`SUN89_SKIP_DOTENV=1` atau `SUN89_STAGING_MODE=1`).
3. **Port & Proxy Conflict Guard (`vite.config.ts`, `staging-orchestrator.cjs`):**
   - Menolak port `3000` dan `3001` baik di orkestrator maupun konfigurasi Vite staging.
   - Preflight TCP availability check pada port frontend dan backend sebelum spawn child process.
   - `strictPort: true` mencegah Vite berpindah port secara diam-diam.

---

## 7. Daftar File yang Dibuat & Dimodifikasi

| Status | File | Ringkasan Perubahan |
|---|---|---|
| **Modified** | [server/src/config/env.ts](file:///d:/Project%20Sun89Biro%20Jasa/Be/sun89-birojasa-be/server/src/config/env.ts) | Menambahkan `isStagingMode()`, bypass loading `.env` operasional di staging, penghapusan fallback operasional di `CONFIG`, serta blok validasi `validateEnv()` untuk `DB_PATH`, `UPLOAD_DIR`, dan `BACKUP_DIR`. |
| **Modified** | [server/src/database/db.ts](file:///d:/Project%20Sun89Biro%20Jasa/Be/sun89-birojasa-be/server/src/database/db.ts) | Menambahkan `assertSafeStagingDbPath()` dan menerapkannya sebagai `Safety Guard 0` di `getDb()` dan `getReadOnlyDb()`. |
| **Created** | [server/src/database/stagingInit.ts](file:///d:/Project%20Sun89Biro%20Jasa/Be/sun89-birojasa-be/server/src/database/stagingInit.ts) | Entrypoint inisialisasi database staging dari skema bersih dan static `seedDatabase()` tanpa menyalin database operasional. |
| **Modified** | [vite.config.ts](file:///d:/Project%20Sun89Biro%20Jasa/Be/sun89-birojasa-be/vite.config.ts) | Menambahkan `resolveViteServerConfig()` untuk mendukung `VITE_DEV_PORT`, `VITE_API_PROXY_TARGET`, penolakan port `3000`/`3001` pada staging mode, dan `strictPort: true`. |
| **Created** | [scripts/staging-orchestrator.cjs](file:///d:/Project%20Sun89Biro%20Jasa/Be/sun89-birojasa-be/scripts/staging-orchestrator.cjs) | Orkestrator khusus staging dengan dukungan `--init-only` dan `--reset`, validasi path/port, init DB terisolasi, health check backend, serta spawn Vite staging. |
| **Modified** | [package.json](file:///d:/Project%20Sun89Biro%20Jasa/Be/sun89-birojasa-be/package.json) | Menambahkan script `staging:init`, `staging:reset`, dan `staging:start`. |
| **Created** | [docs/user-manual/15-PHASE3-6A-STAGING-INFRASTRUCTURE-REPORT.md](file:///d:/Project%20Sun89Biro%20Jasa/Be/sun89-birojasa-be/docs/user-manual/15-PHASE3-6A-STAGING-INFRASTRUCTURE-REPORT.md) | Laporan resmi implementasi Phase 3.6A. |
| **Modified** | [docs/user-manual/README.md](file:///d:/Project%20Sun89Biro%20Jasa/Be/sun89-birojasa-be/docs/user-manual/README.md) | Menambahkan tautan indeks dokumen `15-PHASE3-6A-STAGING-INFRASTRUCTURE-REPORT.md`. |

File yang **secara eksplisit tidak disentuh**: `server/data/database.sqlite`, `scripts/dev-orchestrator.cjs`, `scripts/run-sandbox-server.cjs`, modul transaksi/Finance/Messenger UI, dan konfigurasi Git.

---

## 8. Prasyarat Tersisa Sebelum Produksi Screenshot (Phase 3.6B & Lanjutan)

Infrastruktur Phase 3.6A baru menyediakan wadah staging yang bersih dan aman. Hal berikut masih harus diselesaikan pada fase berikutnya:
1. **Phase 3.6B — Synthetic Transaction Seeder (`FIN-SCN-01`..`FIN-SCN-10`):**
   - `seedDatabase()` saat ini hanya mengisi Master Data, 6 akun autentikasi default, dan 2 customer statis (`CUST-0001`, `CUST-0002`), dengan **0 order, 0 invoice, 0 kas record, dan 0 reimbursement**.
   - Diperlukan seeder sintetis terpisah (idempotent, hanya berjalan pada DB staging) serta lampiran dokumen dummy ber-watermark untuk kebutuhan visual modul Order, Finance, dan Kurir.
2. **Perbaikan Aplikasi Terkait Blocker Screenshot Phase 3 (Di Luar Scope 3.6A):**
   - **Messenger Open Pool & Hybrid UI (`SS-017`, `SS-018`):** Penyesuaian query `messengerService.getMyTasks` agar mendukung Open Pool (`NBC-02 Option A`) dan tampilan status yang relevan.
   - **Light Mode Pra-Login (`SS-001`):** Dukungan aktivasi tema Light Mode secara deterministik pada halaman `/login` sebelum login admin dilakukan (`NBC-11 Option A`).
3. **Verifikasi Operasional Staging (`Phase 3.6B / Pre-Capture`):**
   - Menjalankan `npm run staging:init` dan `npm run staging:start` untuk memverifikasi startup end-to-end serta memastikan data staging benar-benar terpisah dari `server/data/database.sqlite` sebelum capture dimulai.

---

## 9. Limitasi yang Diketahui

1. **Belum Diverifikasi Secara Runtime:** Sesuai instruksi Phase 3.6A, tidak ada pengujian command, compilation check, build, lint, ataupun eksekusi `staging:init` / `staging:start` yang dijalankan. Keabsahan implementasi saat ini hanya berdasarkan pembacaan kode statis.
2. **Ketergantungan Baseline `seedDatabase()`:** Karena database staging baru tidak menyalin DB operasional, seluruh akun pengguna, master harga dasar samsat, dan mitra awal berasal dari `server/src/database/seed.ts`.
3. **Database Kosong Transaksi:** Pada akhir Phase 3.6A, database staging belum memiliki transaksi operasional maupun data riwayat Finance (`FIN-SCN-01`..`10` ditunda ke Phase 3.6B).
