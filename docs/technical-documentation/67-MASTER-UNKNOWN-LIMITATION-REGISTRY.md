# 67 — Master Unknown, Limitation & Verification Registry (Phase A–H)

> **Fase Dokumentasi:** Phase I — Technical Consolidation & Cross-Document Audit  
> **Cakupan:** Konsolidasi seluruh hal yang tidak diketahui (*unknowns*), kondisi *partially confirmed*, asumsi, keterbatasan yang diketahui (*known limitations*), dan batas verifikasi (*verification boundaries*) dari Phase A hingga Phase H ke dalam **9 domain utama**.  
> **Aturan Epistemik:** Setiap entri dibedakan secara ketat ke dalam enam kelas status di bawah ini. Tidak ada *unknown* yang diubah menjadi fakta terkonfirmasi.

---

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
| **`UNK-REG-01`** | Apakah terdapat skrip/ekstensi eksternal yang memicu event window `"sun89_order_mutated"` saat runtime | Phase D ([`29`](./29-SYNCHRONIZATION-ERROR-AND-RECOVERY-FLOW.md), [`30 §5`](./30-PHASE-D-DATA-FLOW-REPORT.md)) | **Unknown — Repo Lacks Evidence** | Terkonfirmasi tidak ada `dispatchEvent("sun89_order_mutated")` di `src/` (`PD-02` / `BL-DISC-25`), namun injeksi eksternal di browser tidak bisa disingkirkan secara statis. |
| **`UNK-REG-02`** | Nilai runtime `documentTicketService` (jumlah tiket serentak & tingkat keberhasilan *preview* `<= 30` *range requests*) | Phase C–E ([`18`](./18-DOCUMENT-NOTIFICATION-AND-AUDIT-WORKFLOW.md), [`28`](./28-MASTER-DATA-AUTH-DOCUMENT-DATA-FLOW.md), [`36`](./36-MASTER-DATA-DOCUMENT-PUBLIC-API.md)) | **Documented Not Runtime-Verified** | Mekanisme `Map` lokal (`60s` TTL, sweep `30s`, `usedTickets` maks `5.000`) terbaca jelas di kode, belum diukur di trafik nyata. |
| **`UNK-REG-03`** | Keterbatasan skalabilitas *in-memory* pada `LiveSyncManager` (tanpa WebSocket/SSE), `DocumentTicketService`, dan `rateLimiter` (`Map` tanpa batas LRU) | Phase A, D, F, H ([`04`](./04-BACKEND-ARCHITECTURE.md), [`29`](./29-SYNCHRONIZATION-ERROR-AND-RECOVERY-FLOW.md), [`43`](./43-PUBLIC-API-SECURITY-BOUNDARY.md), [`59`](./59-FILE-STORAGE-DOCUMENT-PERSISTENCE.md)) | **Known Limitation** | Mengharuskan arsitektur *single-process* (`SEC-18`, `DEP-DISC-19`). |
| **`UNK-REG-04`** | Perilaku aktual fallback Vite `figma:asset/` -> `src/assets` (direktori `src/assets` tidak ada di repo; logo berada di `src/app/assets/logoSun89Base64.ts`) | Phase A ([`03 §6.4`](./03-FRONTEND-ARCHITECTURE.md), [`05 §5.8`](./05-PHASE-A-SYSTEM-MAPPING-REPORT.md)) | **Documented Not Runtime-Verified** | Terlihat di `vite.config.ts`, tidak diuji via `npm run build` selama inspeksi. |

### 2.2 Database and Data Integrity (`UNK-REG-05` s.d. `UNK-REG-10`)

| ID | Deskripsi Item | Asal Fase / Dokumen | Status Epistemik | Keterangan |
| --- | --- | --- | --- | --- |
| **`UNK-REG-05`** | Isi & status tabel historis di database live/staging (`internal_transfers`, `laba_rugi_snapshots`, `messenger_tasks`, `document_tickets`, `order_documents`, `biaya_layanan`) | Phase B, C, G ([`11 §5`](./11-PHASE-B-DATABASE-REPORT.md), [`20 §4.2`](./20-PHASE-C-WORKFLOW-REPORT.md), [`53`](./53-BUSINESS-LOGIC-DISCREPANCIES-CANONICAL-RULES.md)) | **Unknown — Scope Prohibited** | Kode runtime terkonfirmasi tidak lagi memakai 4 tabel pertama untuk alur operasional utama (`20 §4.2`), tetapi isi baris historis di SQLite produksi tidak dibuka. |
| **`UNK-REG-06`** | Apakah migrasi manual `2026-11-12-001-invoice-order-unique.ts`, `2026-11-15-001-normalize-svp-role-to-administrator.ts`, dan `001_add_nopol_clean_functional_index.sql` sudah dieksekusi di DB produksi | Phase B, H ([`10`](./10-DATABASE-MIGRATIONS.md), [`11 §5`](./11-PHASE-B-DATABASE-REPORT.md), [`58`](./58-DATABASE-DEPLOYMENT-PERSISTENCE.md)) | **Unknown — Scope Prohibited** | Di repositori, ketiga berkas tersebut tidak berjalan otomatis saat startup server. |
| **`UNK-REG-07`** | Volume order lama di DB live tanpa `serviceRequirementsSnapshot`, baris `invoice_payments` dengan `payment_method_id IS NULL`, serta invoice berstatus `HOLD_ANOMALY` / `PARTIAL_ESTIMATE` | Phase G ([`53 §3`](./53-BUSINESS-LOGIC-DISCREPANCIES-CANONICAL-RULES.md), [`54 §4`](./54-PHASE-G-BUSINESS-LOGIC-REPORT.md)) | **Unknown — Scope Prohibited** | Menentukan seberapa besar dampak nyata cabang fallback lama & proteksi `BL-DISC-18` di produksi. |
| **`UNK-REG-08`** | Latensi aktual dan perilaku antrean `SQLITE_BUSY` (`busy_timeout=5000ms`), `runInTransaction` (*single-writer*), dan `Atomics.wait` (`3000ms` pada `CREATE_ORDER`) di bawah beban konkuren | Phase D, G ([`30 §5`](./30-PHASE-D-DATA-FLOW-REPORT.md), [`53 §3`](./53-BUSINESS-LOGIC-DISCREPANCIES-CANONICAL-RULES.md), [`54 §4`](./54-PHASE-G-BUSINESS-LOGIC-REPORT.md)) | **Unknown — Scope Prohibited** | Mekanisme sinkronisasi tercatat di kode, belum diukur saat beban produksi. |
| **`UNK-REG-09`** | Keberadaan format hash PBKDF2 legacy (`1k`/`100k`), peran lama `"svp"`/`"kurir"`, duplikat `customer_accounts.customer_id`, atau kustomisasi tabel `role_permissions` di DB produksi | Phase C, F ([`20 §4.2`](./20-PHASE-C-WORKFLOW-REPORT.md), [`45 §4`](./45-PHASE-F-SECURITY-AUDIT-REPORT.md)) | **Unknown — Scope Prohibited** | Berpengaruh langsung pada tingkat keterpaparan nyata `SEC-02`, `SEC-11`, dan `SEC-22`. |
| **`UNK-REG-10`** | Tabel referensi non-skema (`payroll_history`, `order_messenger_tasks`) & ketiadaan DDL `CHECK(json_valid(...))` serta `UNIQUE(order_no)` pada `schema.ts` | Phase B ([`07`](./07-ENTITY-RELATIONSHIP-DIAGRAM.md), [`08 §10`](./08-DATA-DICTIONARY.md), [`09`](./09-JSON-AND-SEMISTRUCTURED-DATA.md), [`11 §4`](./11-PHASE-B-DATABASE-REPORT.md)) | **Known Limitation** | `M1–M5` (`phase3bContracts.ts`) berstatus `DEFERRED`. |

### 2.3 API and External Integrations (`UNK-REG-11` s.d. `UNK-REG-14`)

| ID | Deskripsi Item | Asal Fase / Dokumen | Status Epistemik | Keterangan |
| --- | --- | --- | --- | --- |
| **`UNK-REG-11`** | Bagaimana *Customer Web Portal* eksternal memanggil endpoint `/api/v1/public/*` (header, payload, penanganan error, & autentikasi pelanggan) | Phase C, D, E, F, G ([`13`](./13-AUTHENTICATION-AND-APPLICATION-FLOW.md), [`30`](./30-PHASE-D-DATA-FLOW-REPORT.md), [`38`](./38-PHASE-E-API-DOCUMENTATION-REPORT.md), [`45`](./45-PHASE-F-SECURITY-AUDIT-REPORT.md), [`54`](./54-PHASE-G-BUSINESS-LOGIC-REPORT.md)) | **Unknown — Repo Lacks Evidence** | Repositori `sun89-birojasa-be` hanya berisi implementasi backend dan admin SPA `src/`; kode portal pelanggan publik berada di luar repositori. |
| **`UNK-REG-12`** | Keberadaan klien eksternal/integrasi terpisah yang masih mengonsumsi spesifikasi usang `documentation/openapi.yaml` | Phase E ([`37 §3.2`](./37-API-ERRORS-CONTRACTS-DISCREPANCIES.md), [`38`](./38-PHASE-E-API-DOCUMENTATION-REPORT.md)) | **Unknown — Repo Lacks Evidence** | Tercatat **29** endpoint *phantom* dan **57** endpoint kanonik tak terdokumentasi di `openapi.yaml`. |
| **`UNK-REG-13`** | Ketiadaan integrasi SMTP mailer aktif (`nodemailer` tidak ada di `package.json`) & status dummy `sendTestEmail` serta avatar DiceBear eksternal (`Profile.tsx`) | Phase A, C, E, H ([`01`](./01-SYSTEM-ARCHITECTURE.md), [`02`](./02-TECHNICAL-INVENTORY.md), [`18`](./18-DOCUMENT-NOTIFICATION-AND-AUDIT-WORKFLOW.md), [`33`](./33-AUTH-AUTHORIZATION-MIDDLEWARE-API.md), [`56`](./56-ENVIRONMENT-CONFIGURATION-ARCHITECTURE.md)) | **Confirmed Discrepancy** (`DEP-DISC-09`, `API-DISC-08`) | `NotificationConfigService` hanya mencatat log ke `notification_logs`. |
| **`UNK-REG-14`** | Apakah deployment produksi menggunakan skema *same-origin* atau *cross-origin* (menentukan dampak runtime `API-DISC-01` terhadap header `Idempotency-Key` & `X-Expected-Version`) | Phase E ([`37`](./37-API-ERRORS-CONTRACTS-DISCREPANCIES.md), [`38 §3.2`](./38-PHASE-E-API-DOCUMENTATION-REPORT.md)) | **Unknown — Scope Prohibited** | Konfigurasi reverse proxy aktif dan origin aktual di `.env` tidak dapat diverifikasi secara statis. |

### 2.4 Security (`UNK-REG-15` s.d. `UNK-REG-17`)

| ID | Deskripsi Item | Asal Fase / Dokumen | Status Epistemik | Keterangan |
| --- | --- | --- | --- | --- |
| **`UNK-REG-15`** | Keterpakaitan/eksploitabilitas nyata 24 temuan `SEC-01`–`SEC-24` pada runtime produksi (termasuk apakah `SEC-01`–`SEC-07` High Risk dapat dieksploitasi dalam topologi terpasang) | Phase F ([`39`](./39-SECURITY-ARCHITECTURE-OVERVIEW.md), [`44`](./44-SECURITY-FINDINGS-DISCREPANCIES.md), [`45 §4`](./45-PHASE-F-SECURITY-AUDIT-REPORT.md)) | **Documented Not Runtime-Verified** | Klasifikasi `Critical: 0, High: 7, Med: 11, Low: 5, Info: 1` adalah estimasi risiko arsitektural statis tanpa penetration testing. |
| **`UNK-REG-16`** | Panjang dan entropi aktual `JWT_SECRET` produksi serta apakah `NODE_ENV` diset tepat `"production"` agar guard `env.ts` aktif (`SEC-07`) | Phase F, H ([`40`](./40-AUTHENTICATION-JWT-ARCHITECTURE.md), [`45 §4`](./45-PHASE-F-SECURITY-AUDIT-REPORT.md), [`56`](./56-ENVIRONMENT-CONFIGURATION-ARCHITECTURE.md)) | **Unknown — Scope Prohibited** | Berkas `.env*` dan rahasia sengaja tidak dibaca. |
| **`UNK-REG-17`** | Apakah reverse proxy produksi menyisipkan header global `Content-Security-Policy` (karena Express dan `deploy/nginx` maupun `Caddyfile` tidak mendefinisikan CSP global di luar iframe `/preview`) | Phase F, H ([`39`](./39-SECURITY-ARCHITECTURE-OVERVIEW.md), [`45`](./45-PHASE-F-SECURITY-AUDIT-REPORT.md), [`61`](./61-NETWORK-PROXY-INFRASTRUCTURE-BOUNDARIES.md)) | **Unknown — Scope Prohibited** | Konfigurasi aktif `/etc/nginx/` atau `/etc/caddy/` di host target tidak dapat diakses (`INFRA-UNK-02`). |

### 2.5 Business Logic (`UNK-REG-18` s.d. `UNK-REG-20`)

| ID | Deskripsi Item | Asal Fase / Dokumen | Status Epistemik | Keterangan |
| --- | --- | --- | --- | --- |
| **`UNK-REG-18`** | Perilaku runtime atas 24 formula `EST-*`/`COGS-*`/`FIN-*` terhadap dataset produksi aktual (termasuk pemakaian endpoint backend-only `/laba-rugi`, `/pnl`, `/cash-reconciliation`, `/order-corrections/*`) | Phase C, E, G ([`16`](./16-FINANCE-WORKFLOW.md), [`38`](./38-PHASE-E-API-DOCUMENTATION-REPORT.md), [`54`](./54-PHASE-G-BUSINESS-LOGIC-REPORT.md)) | **Documented Not Runtime-Verified** | Diverifikasi melalui kode sumber saja; belum ada verifikasi eksekusi tes/E2E di lingkup dokumentasi. |
| **`UNK-REG-19`** | Pengaruh aktual flag `SUN89_STAGING_MODE` dan migrasi historis pada instance staging/prod terhadap tabel non-aktif seperti `biaya_layanan` | Phase G ([`53 §3`](./53-BUSINESS-LOGIC-DISCREPANCIES-CANONICAL-RULES.md)) | **Unknown — Scope Prohibited** | Konfigurasi runtime instance di luar repo tidak diinspeksi. |
| **`UNK-REG-20`** | Apakah fitur backend-only (`/api/order-corrections/*`, `/api/wilayah/*`, `/api/finance/invoices/:id/payments/:pid/verify`, `POST /invoices/:id/complete`) dipanggil oleh alat operasional / CLI eksternal | Phase C, E ([`20`](./20-PHASE-C-WORKFLOW-REPORT.md), [`32`](./32-API-ENDPOINT-INVENTORY.md), [`38`](./38-PHASE-E-API-DOCUMENTATION-REPORT.md)) | **Unknown — Repo Lacks Evidence** | Tidak ditemukan pemanggil di `src/`, tetapi pemanggil eksternal di luar repo tidak bisa dipastikan. |

### 2.6 Deployment and Infrastructure (`INFRA-UNK-01` s.d. `INFRA-UNK-12`)

Seluruh **12 *infrastructure unknowns*** dari [`62-DEPLOYMENT-CONFIGURATION-OPERATIONAL-DISCREPANCIES.md`](./62-DEPLOYMENT-CONFIGURATION-OPERATIONAL-DISCREPANCIES.md) dipertahankan dengan ID asli:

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
| **`UNK-REG-21`** | Kondisi aktual pelaksanaan skrip maintenance ad-hoc di `scripts/` (`reconcile-historical-inv-1126.ts`, `reconcile-invoices.ts`, `verify_p0_stability.ts`, `verify_uploads_manifest.cjs`) | Phase H ([`58`](./58-DATABASE-DEPLOYMENT-PERSISTENCE.md), [`64`](./64-TECHNICAL-DOCUMENTATION-COVERAGE-MAP.md)) | **Unknown — Scope Prohibited** | Tidak ada log eksekusi historis skrip operasional tersebut di repositori. |
| **`UNK-REG-22`** | Apakah tim operasional mengikuti `docs/deployment.md` / `docs/production-runbook.md` (`/var/www/adminsunbirojasa`, `sun89.service`) atau `deploy/` (`/opt/admin-sun89`, `admin-sun89.service`) | Phase A, H ([`02`](./02-TECHNICAL-INVENTORY.md), [`57`](./57-BUILD-DEPLOYMENT-WORKFLOW.md), [`62`](./62-DEPLOYMENT-CONFIGURATION-OPERATIONAL-DISCREPANCIES.md)) | **Unknown — Scope Prohibited** | Konflik terdokumentasi di `XDOC-07` & `DEP-DISC-17`. |
| **`UNK-REG-23`** | Belum adanya prosedur restore CLI otomatis dan tidak terujinya dekripsi/ekstraksi arsip backup `.tar.gz.enc` pada `verify-dr.ts` | Phase H ([`60`](./60-BACKUP-DISASTER-RECOVERY-ARCHITECTURE.md), [`62`](./62-DEPLOYMENT-CONFIGURATION-OPERATIONAL-DISCREPANCIES.md)) | **Confirmed Discrepancy** (`DEP-DISC-22`, `DEP-DISC-23`) | — |
| **`UNK-REG-24`** | Proses pembersihan berkas yatim di `UPLOAD_DIR` & retry manual `file_deletion_jobs` di produksi (apakah dijalankan berkala atau tidak) | Phase C, H ([`18`](./18-DOCUMENT-NOTIFICATION-AND-AUDIT-WORKFLOW.md), [`59`](./59-FILE-STORAGE-DOCUMENT-PERSISTENCE.md)) | **Unknown — Scope Prohibited** | Di kode hanya tersedia untuk `PERSONAL_AVATAR` dan endpoint retry manual (`DEP-DISC-18`). |

### 2.8 External Dependencies (`UNK-REG-25` s.d. `UNK-REG-27`)

| ID | Deskripsi Item | Asal Fase / Dokumen | Status Epistemik | Keterangan |
| --- | --- | --- | --- | --- |
| **`UNK-REG-25`** | Keandalan dan lokasi CDN eksternal avatar fallback `api.dicebear.com` (`Profile.tsx`) serta ketersediaan akses internet keluar dari browser klien | Phase A, C ([`02 §6`](./02-TECHNICAL-INVENTORY.md), [`03 §6.4`](./03-FRONTEND-ARCHITECTURE.md), [`17`](./17-MASTER-DATA-AND-ADMIN-WORKFLOW.md)) | **Inferred Behavior** | Gambar gagal dimuat apabila klien offline atau CDN terblokir. |
| **`UNK-REG-26`** | Konfigurasi bucket/provider cloud untuk `rclone` (`OFFSITE_RCLONE_REMOTE` S3/B2/R2/SFTP) & ketersediaan biner `tsx`/`rclone`/`openssl` di host | Phase H ([`60`](./60-BACKUP-DISASTER-RECOVERY-ARCHITECTURE.md), [`62`](./62-DEPLOYMENT-CONFIGURATION-OPERATIONAL-DISCREPANCIES.md)) | **Unknown — Scope Prohibited** | Merujuk langsung pada `INFRA-UNK-04` dan `INFRA-UNK-06`. |
| **`UNK-REG-27`** | Perilaku paket pihak ketiga tertentu di runtime produksi (mis. konversi `heic2any` di browser untuk unggahan `.heic`, `multer`, & implementasi internal `node:sqlite` pada Node `>=22.0.0`) | Phase E, H ([`37`](./37-API-ERRORS-CONTRACTS-DISCREPANCIES.md), [`57`](./57-BUILD-DEPLOYMENT-WORKFLOW.md), [`58`](./58-DATABASE-DEPLOYMENT-PERSISTENCE.md)) | **Documented Not Runtime-Verified** | Dikenali dari `package.json` & kode pemanggil; tidak dijalankan saat inspeksi. |

### 2.9 Documentation and Verification Limitations (`UNK-REG-28` s.d. `UNK-REG-32`)

| ID | Deskripsi Batasan | Asal Fase / Dokumen | Status Epistemik | Implikasi terhadap Konsolidasi |
| --- | --- | --- | --- | --- |
| **`UNK-REG-28`** | **Inspeksi Statis Murni (Tanpa Runtime/Tests/Build):** Tidak ada server dijalankan, tidak ada eksekusi `npm test`, `test:e2e`, `vite build`, `eslint`, atau `tsc`. | Semua Fase A–I (`05`, `11`, `20`, `30`, `38`, `45`, `54`, `63`) | **Known Limitation** | Perilaku dinamis (*race condition*, *runtime memory*, eksekusi test `tests/` & `e2e/`) tidak diverifikasi. |
| **`UNK-REG-29`** | **Larangan Akses Rahasia & Data Nyata:** `.env*`, kredensial, file `.sqlite`, `uploads/`, `backups/`, dan infrastruktur remote tidak pernah dibuka. | Semua Fase A–I | **Known Limitation** | Seluruh parameter operasional aktual masuk kategori `Unknown — Scope Prohibited`. |
| **`UNK-REG-30`** | **Dokumen Historis di Luar Scope sebagai Sumber Kebenaran:** `documentation/openapi.yaml`, `docs/deployment.md`, `docs/production-runbook.md`, `docs/audit_arsitektur_data/`, dan `docs/user-manual/` tidak dijadikan kebenaran primer dan tidak disunting. | Phase A, E, H ([`05`](./05-PHASE-A-SYSTEM-MAPPING-REPORT.md), [`37`](./37-API-ERRORS-CONTRACTS-DISCREPANCIES.md), [`62`](./62-DEPLOYMENT-CONFIGURATION-OPERATIONAL-DISCREPANCIES.md)) | **Known Limitation** | Selisih terhadap `openapi.yaml` dan `docs/deployment.md` dicatat sebagai diskrepansi terkonfirmasi. |
| **`UNK-REG-31`** | **Tanpa Pelaksanaan Pemindai Keamanan / Pen-Test:** Tidak dilakukan fuzzing, DAST, atau eksploitasi terhadap 24 temuan `SEC-01`–`SEC-24`. | Phase F ([`44`](./44-SECURITY-FINDINGS-DISCREPANCIES.md), [`45`](./45-PHASE-F-SECURITY-AUDIT-REPORT.md)) | **Known Limitation** | Tingkat risiko `SEC-*` merupakan estimasi statis. |
| **`UNK-REG-32`** | **Potensi Evolusi Kode Pasca-Fase:** Dokumentasi A–H merefleksikan *snapshot* statis repositori saat penyusunan; perubahan kode di masa depan akan membuat dokumen usang tanpa SOP pemeliharaan. | Phase I ([`69`](./69-TECHNICAL-DOCUMENTATION-MAINTENANCE-GUIDELINE.md)) | **Known Limitation** | Dikelola melalui panduan pemeliharaan pada dokumen `69`. |
