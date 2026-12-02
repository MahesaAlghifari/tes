# 57 — Build & Deployment Workflow

> **Fase Dokumentasi:** Phase H — Deployment & Environment Architecture  
> **Cakupan:** Alur *build* Frontend (Vite 6.3.5) dan Backend (`esbuild`), pengemasan artefak rilis (`scripts/package-release.ts`), otomasi deployment produksi (`deploy/deploy.sh`), supervisi proses `systemd`, orkestrator dev/staging/sandbox, serta skrip *health monitoring* dan *smoke test*.

---

## 1. Alur *Build* & Pengemasan Artefak

Berdasarkan [`package.json`](file:///d:/Project%20Sun89Biro%20Jasa/Be/sun89-birojasa-be/package.json#L10-L33), [`vite.config.ts`](file:///d:/Project%20Sun89Biro%20Jasa/Be/sun89-birojasa-be/vite.config.ts), [`scripts/build-server.mjs`](file:///d:/Project%20Sun89Biro%20Jasa/Be/sun89-birojasa-be/scripts/build-server.mjs), dan [`scripts/package-release.ts`](file:///d:/Project%20Sun89Biro%20Jasa/Be/sun89-birojasa-be/scripts/package-release.ts), proses build terbagi ke dalam dua jalur terpisah antara bundel eksekusi dan paket rilis:

```mermaid
flowchart LR
    SrcFE["Frontend Source (src/)"] -->|"npm run build:client (vite.js + patch-realpath.cjs)"| DistFE["dist/ (SPA + manualChunks)"]
    SrcBE["Backend Source (server/src/server.ts)"] -->|"npm run build:server (esbuild node22 ESM)"| DistBE["dist-server/server.mjs"]

    DistFE --> PkgRelease["npm run release:package (package-release.ts)"]
    SrcBE --> PkgRelease
    PkgFiles["package.json + package-lock.json"] --> PkgRelease
    PkgRelease --> ReleaseDir["releases/{version}/ (tanpa dist-server, scripts, docs, .env)"]

    DistBE -->|"npm start / server:prod"| LocalProd["start-production.cjs"]
    ReleaseDir -->|"deploy/deploy.sh {version}"| ProdHost["/opt/admin-sun89/releases/{version}/"]
    ProdHost -->|"systemd ExecStart: node tsx server/src/server.ts"| SystemdRun["Live Service"]
```

### 1.1 *Build* Frontend (`build:client`)
- Dieksekusi via `node -r ./scripts/patch-realpath.cjs ./node_modules/vite/bin/vite.js build` (`patch-realpath.cjs` melakukan *monkey-patch* kompatibilitas `fs.realpathSync` lingkungan Windows/symlink tertentu).
- Konfigurasi Vite (`vite.config.ts:72-109`):
  - Plugin: `figmaAssetResolver()` (memetakan impor `figma:asset/*` ke `src/assets/*`), `@vitejs/plugin-react`, dan `@tailwindcss/vite`.
  - Pemisahan *chunk* (`manualChunks`): `vendor-charts` (`recharts`, `d3-*`), `vendor-motion` (`motion`), dan `vendor-react` (`react`, `react-dom`, `react-router`).
  - Menghasilkan artefak statis di `dist/`.
  - **Catatan dependensi (`DEP-DISC-05`):** Paket build (`vite`, `@vitejs/plugin-react`, `tailwindcss`, `@tailwindcss/vite`) terdaftar pada `dependencies` di `package.json`, bukan `devDependencies`.

### 1.2 *Build* Backend (`build:server`) vs Eksekusi Sumber (`tsx`)
- [`scripts/build-server.mjs`](file:///d:/Project%20Sun89Biro%20Jasa/Be/sun89-birojasa-be/scripts/build-server.mjs) menggunakan `esbuild` untuk membundel `server/src/server.ts` ke `dist-server/server.mjs` (`platform: "node"`, `format: "esm"`, `target: "node22"`, `packages: "external"`, `sourcemap: true`). Karena `packages: "external"`, `node_modules/` tetap wajib tersedia saat dijalankan dengan `npm start` (`node dist-server/server.mjs`).
- [`scripts/start-production.cjs`](file:///d:/Project%20Sun89Biro%20Jasa/Be/sun89-birojasa-be/scripts/start-production.cjs) memvalidasi `NODE_ENV=production` dan mengeksekusi `dist-server/server.mjs` apabila file tersebut ada, atau jatuh kembali (*fallback*) ke `tsx server/src/server.ts`.
- **Diskrepansi jalur eksekusi (`DEP-DISC-02`):** Meskipun `build:server` menghasilkan `dist-server/server.mjs`, `package-release.ts` tidak menyalin `dist-server/`, dan unit produksi [`deploy/admin-sun89.service`](file:///d:/Project%20Sun89Biro%20Jasa/Be/sun89-birojasa-be/deploy/admin-sun89.service#L12) memanggil `/usr/bin/node /opt/admin-sun89/current/node_modules/tsx/dist/cli.mjs /opt/admin-sun89/current/server/src/server.ts` secara langsung.

### 1.3 Pengemasan Rilis (`scripts/package-release.ts`)
- Membaca versi dari `package.json` (`"0.0.1"`) dan menyusun direktori **unpacked** di `releases/<version>/` (tanpa tarball dan tanpa *git tag*).
- **Isi yang disalin:** `dist/`, `server/` (dengan mengecualikan `data`, `uploads`, `backups`, `testing`), `package.json`, `package-lock.json`, serta menghasilkan `release-manifest.json`.
- **Karakteristik `release-manifest.json`:** Berisi metadata commit (`git rev-parse HEAD`), timestamp, versi Node & lockfile, ukuran/jumlah berkas, tetapi hanya menghitung SHA-256 untuk dua berkas entri: `dist/index.html` (`entryHtmlSha256`) dan `server/src/server.ts` (`entryServerSha256`).
- **Artefak yang hilang dari paket rilis (`DEP-DISC-03`):** `scripts/`, `deploy/`, `docs/`, `dist-server/`, dan `node_modules/` **tidak ikut disalin** ke `releases/<version>/`.

---

## 2. Alur *Deployment* Produksi & Rollback (`deploy/deploy.sh`)

Skrip [`deploy/deploy.sh`](file:///d:/Project%20Sun89Biro%20Jasa/Be/sun89-birojasa-be/deploy/deploy.sh) mengimplementasikan pembaruan berbasis symlink pada `/opt/admin-sun89` (`releases/<version>` -> `current`):

```mermaid
sequenceDiagram
    actor Ops as Operator
    participant Deploy as deploy/deploy.sh
    participant FS as Filesystem (/opt/admin-sun89)
    participant Systemd as systemd (admin-sun89.service)
    participant API as Express (:3001)
    participant Smoke as scripts/smoke-test.ts

    Ops->>Deploy: sudo ./deploy/deploy.sh {version}
    Deploy->>Deploy: Cek releases/{version} & release-manifest.json
    alt current/scripts/backup.ts tersedia
        Deploy->>FS: Jalankan sudo -u sun89 npx tsx scripts/backup.ts
    else Tidak ditemukan (terjadi pada paket rilis standar)
        Deploy-->>Deploy: Lewati pre-upgrade backup dengan Notice
    end
    Deploy->>FS: Copy releases/{version} -> /opt/admin-sun89/releases/{version}
    Deploy->>FS: npm ci --omit=dev --silent
    Deploy->>FS: chown -R root:sun89 & chmod -R 750
    Deploy->>FS: ln -sfn {target} /opt/admin-sun89/current
    Deploy->>Systemd: systemctl restart admin-sun89
    loop Maksimal 15x tiap 2 detik (30s)
        Deploy->>API: GET http://127.0.0.1:3001/api/health/ready
    end
    alt Probe gagal (bukan HTTP 200)
        Deploy->>FS: Kembalikan symlink current -> PREVIOUS_RELEASE
        Deploy->>Systemd: systemctl restart admin-sun89 (Rollback tanpa restore DB)
    else Probe berhasil
        opt current/scripts/smoke-test.ts tersedia
            Deploy->>Smoke: Uji API (:3001) dan Frontend (:3000)
            Note right of Smoke: Rollback jika exit code != 0
        end
    end
```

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
| [`scripts/dev-orchestrator.cjs`](file:///d:/Project%20Sun89Biro%20Jasa/Be/sun89-birojasa-be/scripts/dev-orchestrator.cjs) | Menyalakan Express backend (`:3001`), melakukan polling `/api/health/live`, lalu menyalakan Vite (`:3000`). Menangani `SIGINT`/`SIGTERM` untuk menghentikan kedua proses anak. | Menyuntikkan `ALLOW_OPERATIONAL_WRITE=true`, `SUN89_SERVER_RUNNING=true`, `VITE_APP_DATA_PROVIDER=api`, `SUN89_DEV_ORCHESTRATED=true`. |
| [`scripts/staging-orchestrator.cjs`](file:///d:/Project%20Sun89Biro%20Jasa/Be/sun89-birojasa-be/scripts/staging-orchestrator.cjs) | Mendukung `--init-only` dan `--reset`. Memvalidasi semua path staging berada di luar `PROJECT_ROOT` & direktori operasional, menyalin/menginisialisasi dataset sintetis (`stagingInit.ts`), lalu menyalakan API (`:3101`) & Vite (`:3100`). | Mengatur `SUN89_STAGING_MODE=1`, `NODE_ENV=development`, `SUN89_SKIP_DOTENV=1`, `CORS_ORIGIN=http://localhost:3100,http://127.0.0.1:3100`, `VITE_STAGING_MODE=1`. |
| [`scripts/run-sandbox-server.cjs`](file:///d:/Project%20Sun89Biro%20Jasa/Be/sun89-birojasa-be/scripts/run-sandbox-server.cjs) | Menjalankan server backend terhadap direktori sementara terisolasi di `os.tmpdir()` untuk kebutuhan uji/sandbox tanpa menyentuh data lokal. | Mengatur `DB_PATH`, `UPLOAD_DIR`, dan `BACKUP_DIR` ke direktori temp. |
| [`scripts/run-test-isolated.cjs`](file:///d:/Project%20Sun89Biro%20Jasa/Be/sun89-birojasa-be/scripts/run-test-isolated.cjs) | Runner `npm test`; membuat direktori sementara `os.tmpdir()` unik per eksekusi dan membatalkan eksekusi jika `DB_PATH` mengarah ke DB operasional. | Mengatur `NODE_ENV=test` dan `SUN89_TEST_ISOLATED=1`. |

### 3.2 Utilitas Kesehatan, Verifikasi & Smoke Test

| Skrip | Fungsi & Cakupan | Keterbatasan Operasional |
| --- | --- | --- |
| [`server/src/app.ts:84-139`](file:///d:/Project%20Sun89Biro%20Jasa/Be/sun89-birojasa-be/server/src/app.ts#L84-L139) | Endpoint HTTP terpasang **sebelum `apiRateLimiter`**: `GET /api/health` & `/api/health/live` (200 ok) serta `GET /api/health/ready` (`SELECT 1 AS alive` + `fs.accessSync(UPLOAD_DIR, W_OK)` -> `200`/`503`). | `/api/health/ready` mencoba membuat `UPLOAD_DIR` (`mkdirSync(..., { recursive: true })`) jika direktori tidak ada saat probe dipanggil. |
| [`scripts/monitor-health.ts`](file:///d:/Project%20Sun89Biro%20Jasa/Be/sun89-birojasa-be/scripts/monitor-health.ts) | Memanggil `/api/health/live` & `/api/health/ready`, mengukur ukuran `DB_PATH`, `UPLOAD_DIR`, dan memeriksa usia snapshot terbaru di `BACKUP_DIR` (`< 24` jam). | **Tidak berjalan sebagai daemon.** Jika backup tidak ada atau > 24 jam, status berubah menjadi `DEGRADED`, namun skrip tetap keluar dengan **exit code `0`** (`DEP-DISC-23`). |
| [`scripts/verify-production-runtime.cjs`](file:///d:/Project%20Sun89Biro%20Jasa/Be/sun89-birojasa-be/scripts/verify-production-runtime.cjs) | Memeriksa integritas kontrak startup produksi, validasi konfigurasi rahasia, `TRUST_PROXY`, dan isolasi jalur di kode sumber / *dry-run*. | Utilitas verifikasi lokal/audit; bukan bagian dari `deploy.sh`. |
| [`scripts/smoke-test.ts`](file:///d:/Project%20Sun89Biro%20Jasa/Be/sun89-birojasa-be/scripts/smoke-test.ts) | Menguji HTML SPA frontend, liveness/readiness, login JWT, endpoint Orders, Finance, Pricing, Documents, serta tiket unduh byte file. | Kredensial demo (`svp@birojasa.com` / `admin123`) tertanam statis; dipanggil `deploy.sh` ke port `:3000`. |

---

## 4. Matriks Keterkaitan Dokumentasi vs Skrip Deployment

| Elemen | `docs/deployment.md` & `production-runbook.md` (Documented Intent) | `deploy/` & `scripts/` (Repository-Defined) | Keterangan / ID Diskrepansi |
| --- | --- | --- | --- |
| **Versi Node.js** | `deployment.md:63`: `>= 20.18.0 or 22.x LTS` | `package.json:7`: `>=22.0.0` (memakai `node:sqlite`) | `DEP-DISC-17` (Node 20 tidak memiliki `node:sqlite`) |
| **Direktori Root Produksi** | `/var/www/adminsunbirojasa` | `/opt/admin-sun89` (`current`, `releases`, `shared`) | `DEP-DISC-17` |
| **Nama Unit Systemd** | `sun89.service` (`ExecStart=/usr/bin/npx tsx ...`, `TimeoutStopSec=15`) | `admin-sun89.service` (`node .../tsx/dist/cli.mjs ...`, `TimeoutStopSec=10`) | `DEP-DISC-13`, `DEP-DISC-17` |
| **Domain Utama Proxy** | `admin.birojasa.com` | Nginx/Caddy memakai `admin.birojasa.com`; template `.env` memakai `admin.sun89birojasa.com` | `DEP-DISC-11` |
| **CI/CD & Otomasi Eksternal** | Disebut cron malam 02:00 AM | Hanya komentar di `backup-offsite.sh:7`; tanpa `.github/workflows` atau `.timer` | `DEP-DISC-22`, `DEP-DISC-24`, `INFRA-UNK-11` |
