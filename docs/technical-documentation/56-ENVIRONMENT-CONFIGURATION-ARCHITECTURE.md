# 56 — Environment Configuration Architecture

> **Fase Dokumentasi:** Phase H — Deployment & Environment Architecture  
> **Cakupan:** Mekanisme pemuatan berkas `.env`, perbandingan konfigurasi lintas lingkungan (`development`, `production`, `test`, `SUN89_STAGING_MODE=1`), katalog menyeluruh variabel lingkungan di Backend/Frontend/Scripts/`deploy/`, serta celah validasi dan *dead configuration*.  
> **Catatan Kepatuhan:** Dokumen ini disusun murni dari inspeksi statis *source code* dan [`deploy/.env.production.template`](file:///d:/Project%20Sun89Biro%20Jasa/Be/sun89-birojasa-be/deploy/.env.production.template). Tidak ada berkas `.env*` aktual atau nilai rahasia yang dibaca maupun dicatat.

---

## 1. Mekanisme Pemuatan Konfigurasi & Resolusi Path

Konfigurasi inti backend berpusat pada [`server/src/config/env.ts`](file:///d:/Project%20Sun89Biro%20Jasa/Be/sun89-birojasa-be/server/src/config/env.ts), yang mengeksekusi `loadEnvironmentFile()` dan `CONFIG.validate()` secara otomatis pada saat modul diimpor (*import side-effect* pada baris `159` dan `356`).

### 1.1 Resolusi `PROJECT_ROOT` & Path (`env.ts:14-29, 161-177`)
- `DEFAULT_PROJECT_ROOT` memindai berturut-turut dari lokasi modul (`../../..` untuk layout `server/src/config/`, `..` untuk layout *bundled* `dist-server/`, lalu `process.cwd()`) untuk mencari direktori yang memiliki `package.json`.
- `PROJECT_ROOT` dapat ditimpa melalui `process.env.APP_ROOT`.
- `resolveConfigPath(configuredPath, defaultRelative)` memperluas prefiks `~`, `~/`, `~\`, `$HOME`, `$HOME/`, dan `$HOME\` menggunakan `process.env.HOME || os.homedir()`, lalu menyelesaikannya sebagai path absolut terhadap `PROJECT_ROOT`.

### 1.2 Prioritas `loadEnvironmentFile()` (`env.ts:99-159`)
Backend menggunakan API bawaan Node 22 `process.loadEnvFile(path)` tanpa pustaka eksternal `dotenv`:

```mermaid
flowchart TD
    Start["Import server/src/config/env.ts"] --> HasFn{"typeof process.loadEnvFile === 'function'?"}
    HasFn -->|"Tidak"| NoLoad["Return { loaded: false }"]
    HasFn -->|"Ya"| HasEnvFile{"process.env.ENV_FILE terisi?"}
    HasEnvFile -->|"Ya"| ExistsCustom{"File ENV_FILE ada?"}
    ExistsCustom -->|"Tidak"| ThrowMissing["FATAL CONFIGURATION: throw Error"]
    ExistsCustom -->|"Ya"| LoadCustom["process.loadEnvFile(ENV_FILE)"]
    HasEnvFile -->|"Tidak"| IsStagingSkip{"SUN89_STAGING_MODE=1 atau SUN89_SKIP_DOTENV=1?"}
    IsStagingSkip -->|"Ya"| NoLoad
    IsStagingSkip -->|"Tidak"| HasRootEnv{"{PROJECT_ROOT}/.env ada?"}
    HasRootEnv -->|"Ya"| LoadRoot["process.loadEnvFile({PROJECT_ROOT}/.env)"]
    HasRootEnv -->|"Tidak"| HasServerEnv{"{PROJECT_ROOT}/server/.env ada?"}
    HasServerEnv -->|"Ya"| LoadServer["process.loadEnvFile({PROJECT_ROOT}/server/.env)"]
    HasServerEnv -->|"Tidak"| NoLoad
    LoadCustom --> BuildConfig["Evaluasi CONFIG & CONFIG.validate()"]
    LoadRoot --> BuildConfig
    LoadServer --> BuildConfig
    NoLoad --> BuildConfig
```

> [!IMPORTANT]
> Ketika layanan produksi dijalankan melalui [`deploy/admin-sun89.service`](file:///d:/Project%20Sun89Biro%20Jasa/Be/sun89-birojasa-be/deploy/admin-sun89.service#L11), `systemd` menyuntikkan variabel melalui `EnvironmentFile=/opt/admin-sun89/shared/.env` sebelum proses Node dijalankan. Namun, jika terdapat `.env` liar di direktori rilis (`/opt/admin-sun89/current/.env`), `loadEnvironmentFile()` tetap akan membacanya karena `SUN89_SKIP_DOTENV` tidak diset oleh unit `systemd`.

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
| **Perilaku Middleware & Seed** | HTTP log aktif; error handler menampilkan pesan asli & `details`; HSTS mati; tidak melayani `dist/`; dev seed pakai password default (`admin123`, dll.). | HTTP log aktif; HSTS aktif jika HTTPS/forwarded-https; error 5xx & path disamarkan ([`errorHandler.ts`](file:///d:/Project%20Sun89Biro%20Jasa/Be/sun89-birojasa-be/server/src/middleware/errorHandler.ts)); melayani `dist/` jika `SERVE_ADMIN_SPA!=="false"`; seed pakai password random 16B & `console.warn`. | HTTP log nonaktif (`logger.ts:46`); sebagian rate limit dilewati; DI `deps` di `financeService.ts:53` diizinkan. | UI Vite mengaktifkan `?theme=light\|dark` & `?demoDrafts=1` via `VITE_STAGING_MODE=1`; populasi `stagingInit.ts`. |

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
| `SERVE_ADMIN_SPA` | [`app.ts:173`](file:///d:/Project%20Sun89Biro%20Jasa/Be/sun89-birojasa-be/server/src/app.ts#L173) | Aktif di Prod (`!== "false"`) | Tidak ada | Tidak | Menonaktifkan penyajian `dist/` dari Express jika diset `"false"`. |
| `LOG_FORMAT` | [`logger.ts:48`](file:///d:/Project%20Sun89Biro%20Jasa/Be/sun89-birojasa-be/server/src/middleware/logger.ts#L48) | Teks biasa | Tidak ada | Tidak | Mengubah format HTTP log menjadi JSON terstruktur jika `"json"`. |
| `ALLOW_OPERATIONAL_WRITE` | [`db.ts:121`](file:///d:/Project%20Sun89Biro%20Jasa/Be/sun89-birojasa-be/server/src/database/db.ts#L121) | Tidak diset (`false`) | Dicek `=== "true"` | Tidak | Mengizinkan skrip/proses CLI menulis ke DB operasional default. |
| `SUN89_SERVER_RUNNING` | [`db.ts:122`](file:///d:/Project%20Sun89Biro%20Jasa/Be/sun89-birojasa-be/server/src/database/db.ts#L122), [`transactionResetService.ts:314`](file:///d:/Project%20Sun89Biro%20Jasa/Be/sun89-birojasa-be/server/src/utils/transactionResetService.ts#L314) | Tidak diset (`false`) | Dicek `=== "true"` | Tidak | Penanda proses server orkestrator; memengaruhi *operational guard*. |
| `SUN89_TEST_ISOLATED` | [`db.ts:164`](file:///d:/Project%20Sun89Biro%20Jasa/Be/sun89-birojasa-be/server/src/database/db.ts#L164) | Tidak diset (`false`) | Dicek `=== "1"` | Tidak | Mengaktifkan penjagaan isolasi tes terhadap DB operasional. |
| `SMTP_HOST`, `SMTP_PORT`, `SMTP_USER`, `SMTP_PASS`, `SMTP_FROM`, `EMAIL_FROM` | [`notificationConfigService.ts:30-34`](file:///d:/Project%20Sun89Biro%20Jasa/Be/sun89-birojasa-be/server/src/services/notificationConfigService.ts#L30-L34) | `null` (Port `587` jika host/user/pass ada) | `Boolean(host && user && pass)`, `parseInt` port | **Ya (`SMTP_USER`, `SMTP_PASS`)** | Mengevaluasi status `"ONLINE"`/`"OFFLINE"` di panel notifikasi (**catatan:** belum terhubung ke *mail transport* aktual). |
| `INITIAL_ADMIN_PASSWORD`, `INITIAL_FINANCE_PASSWORD`, `INITIAL_MESSENGER_PASSWORD` | [`seed.ts:16-27,58-60`](file:///d:/Project%20Sun89Biro%20Jasa/Be/sun89-birojasa-be/server/src/database/seed.ts#L16-L60) | Prod: `randomBytes(16)` (`base64url`); Dev: `admin123` / `finance123` / `messenger123` | Tidak ada | **Ya (Rahasia)** | Password seed awal saat tabel `users` masih kosong. |
| `INITIAL_SVP_EMAIL`, `INITIAL_ADMIN_EMAIL`, `INITIAL_FINANCE_EMAIL`, `INITIAL_MESSENGER1_EMAIL`, `INITIAL_MESSENGER2_EMAIL`, `INITIAL_MESSENGER_EMAIL` | [`seed.ts:64-99`](file:///d:/Project%20Sun89Biro%20Jasa/Be/sun89-birojasa-be/server/src/database/seed.ts#L64-L99) | `svp@birojasa.com`, `admin@birojasa.com`, dll. | Tidak ada | Tidak | Alamat email seed awal saat tabel `users` masih kosong. |

### 3.3 Variabel Frontend, Vite, Skrip & `deploy/`

| Variabel | Komponen / Skrip | Default | Validasi | Sensitif | Referensi |
| --- | --- | --- | --- | --- | --- |
| `VITE_API_BASE_URL` | Frontend (`import.meta.env`) | Browser: `"/api"`; Node: `API_BASE_URL` | Tidak ada | Tidak | [`src/app/config/appConfig.ts:7-8`](file:///d:/Project%20Sun89Biro%20Jasa/Be/sun89-birojasa-be/src/app/config/appConfig.ts#L7-L8) |
| `VITE_STAGING_MODE` | Frontend (`import.meta.env`) | Tidak diset | Dicek `=== "1"` | Tidak | `ThemeProvider.tsx:17`, `DataPenjualan.tsx:135`, `FinanceAddPage.tsx:740` |
| `VITE_STAGING_DEFAULT_THEME` | Frontend (`import.meta.env`) | Tidak diset | Dicek `"light" \| "dark"` | Tidak | `ThemeProvider.tsx:18,40-42` |
| `VITE_DEV_PORT` | [`vite.config.ts:22-32`](file:///d:/Project%20Sun89Biro%20Jasa/Be/sun89-birojasa-be/vite.config.ts#L22-L32) | `PORT` -> `3000` (Wajib di staging) | Integer `1..65535`; staging dilarang `3000/3001` | Tidak | `vite.config.ts:22-32,52`, `staging-orchestrator.cjs:359` |
| `VITE_API_PROXY_TARGET` | [`vite.config.ts:34-56`](file:///d:/Project%20Sun89Biro%20Jasa/Be/sun89-birojasa-be/vite.config.ts#L34-L56) | `http://localhost:3001` (Wajib di staging) | URL `http:`/`https:`; staging dilarang port `3000/3001` | Tidak | `vite.config.ts:34-56`, `staging-orchestrator.cjs:360` |
| `API_BASE_URL` | Frontend Node/CLI fallback | `http://localhost:3001/api` | Tidak ada | Tidak | `src/app/config/appConfig.ts:15-16` |
| `AUTH_TOKEN` | Frontend Stores & API Providers (Node/Test) | Tidak diset | Tidak ada | **Ya (JWT)** | `estimationStore.ts:142`, `financeStore.ts:204`, `apiOrderProvider.ts:325`, dll. |
| `SUN89_STAGING_DIR`, `STAGING_DB_PATH`, `STAGING_UPLOAD_DIR`, `STAGING_BACKUP_DIR`, `STAGING_WEB_PORT`, `STAGING_API_PORT`, `STAGING_ENV_FILE` | `scripts/staging-orchestrator.cjs` | `<tmpdir>/sun89_manual_staging`, port `3100`/`3101` | `assertSafeStagingPath`, port `1024..65535` `!= 3000/3001` | Path Internal | `staging-orchestrator.cjs:208-285` |
| `TARGET_DB_PATH` | `scripts/reconcile-invoices.ts` | `server/data/database.sqlite` | Tidak ada | Path Internal | `reconcile-invoices.ts:17-18` |
| `OFFSITE_RCLONE_REMOTE` | [`deploy/backup-offsite.sh:14`](file:///d:/Project%20Sun89Biro%20Jasa/Be/sun89-birojasa-be/deploy/backup-offsite.sh#L14) | `sun89-cloud-backup:admin-sun89-backups` | Tidak ada | Tidak | `backup-offsite.sh:14,54-59` |
| `BACKUP_ENCRYPTION_KEY` | [`deploy/backup-offsite.sh:15,44-46`](file:///d:/Project%20Sun89Biro%20Jasa/Be/sun89-birojasa-be/deploy/backup-offsite.sh#L15) | `""` (enkripsi dilewati jika kosong) | Cek `-n` | **Ya (Rahasia)** | `backup-offsite.sh:15,44-46` |
| `VITE_APP_DATA_PROVIDER`, `SUN89_DEV_ORCHESTRATED` | Orkestrator (`dev`/`staging`) | `"api"`, `"true"` | Tidak ada | Tidak | **Tidak pernah dibaca oleh kode (`DEP-DISC-09`)** |
| `RATE_LIMIT_WINDOW_MS`, `RATE_LIMIT_MAX_REQUESTS`, `AUTH_RATE_LIMIT_MAX_REQUESTS`, `UPLOAD_RATE_LIMIT_MAX_REQUESTS` | [`deploy/.env.production.template:40-43`](file:///d:/Project%20Sun89Biro%20Jasa/Be/sun89-birojasa-be/deploy/.env.production.template#L40-L43) | `60000`, `3000`, `10`, `30` | Tidak ada | Tidak | **Variabel alias lama yang tidak pernah dibaca (`DEP-DISC-09`)** |

---

## 4. Celah Validasi & Perilaku Konfigurasi Penting

1. **Coercion Diam-Diam `NODE_ENV` (*Silent Coercion*, `DEP-DISC-07`):**
   - Di [`server/src/config/env.ts`](file:///d:/Project%20Sun89Biro%20Jasa/Be/sun89-birojasa-be/server/src/config/env.ts#L308-L309), nilai `process.env.NODE_ENV` selain `"production"` dan `"test"` (misalnya `"staging"` atau salah ketik `"prod"`) langsung diubah menjadi `normalizedNodeEnv = "development"`.
   - Karena `CONFIG.validate()` memanggil `validateEnv(this)` di baris `351`, blok penolakan `FATAL CONFIGURATION: Unrecognized NODE_ENV` di baris `210-216` **tidak pernah terjangkau**. Akibatnya, mode jatuh ke konfigurasi development (`DEFAULT_DEV_JWT`, `DEFAULT_DEV_CORS_ORIGINS`, `TRUST_PROXY="1"`).
   - Sementara itu, lima berkas lain (`db.ts:163`, `seed.ts:20`, `logger.ts:46`, `rateLimiter.ts:78`, `financeService.ts:53`) membaca `process.env.NODE_ENV` langsung alih-alih `CONFIG.NODE_ENV`.
2. **Parsing Angka `parseInt` vs `Number()`:**
   - Validasi di `validateEnv()` memakai `Number(...)` terhadap hasil `CONFIG` yang sudah di-`parseInt(..., 10)` di baris `315, 331, 334-337`. Input dengan akhiran tidak valid (seperti `"3001abc"`) lolos sebagai angka `3001`.
3. **Parameter Tidak Tervalidasi (`DEP-DISC-08`):**
   - `TRUST_PROXY`, `RATE_LIMIT_LOGIN_MAX`, `RATE_LIMIT_API_MAX`, dan `RATE_LIMIT_UPLOAD_MAX` tidak memiliki pemeriksaan di `validateEnv()`. Nilai `NaN` atau nol pada batas *rate limiter* diterima tanpa error startup.
4. **Ketidakpastian Nilai Produksi Aktual (`INFRA-UNK-03`):**
   - Apakah administrator di server produksi benar-benar menetapkan `TRUST_PROXY=1`, `DB_PATH`, `UPLOAD_DIR`, `BACKUP_DIR`, `JWT_SECRET`, dan `CORS_ORIGIN` yang sesuai pada `/opt/admin-sun89/shared/.env` adalah **tidak dapat diverifikasi** secara statis dari repositori.
