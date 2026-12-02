# SUN89 — COMPREHENSIVE SEEDER, MOCK, FIXTURE & TEST RESIDUE AUDIT

**Tanggal Audit:** 2026-11-26 (WIB)  
**Branch / Commit:** `main` (`f6d0bbcb561846391ff1b8632dbe8508f810143e`)  
**Mode Audit:** **100% READ-ONLY** (tanpa modifikasi kode, tanpa penulisan database, tanpa penghapusan file, tanpa menghentikan daemon `npm run dev:all` yang berjalan di `localhost:3000` / `localhost:3001`)

---

## 1. Executive Summary

Repository **SUN89** (`Admin-SUN89`) telah diaudit secara menyeluruh mencakup seluruh mekanisme *seeding*, *mock/dummy data* frontend dan backend, *test fixtures*, *empty-state/fallback UI*, residu database (`OPDB`, `Staging`, `Dev Sandbox`), residu file storage (`workspace` dan `%TEMP%`), serta klasifikasi seluruh *master data*.

### Ringkasan Kondisi Kesiapan Handover

1. **Startup & Operational Database (`OPDB`) — SIAP (Terhardening):**
   - Server operasional (`server/src/server.ts` → `server/src/app.ts`) **tidak lagi melakukan auto-seed demo** saat startup.
   - `OPDB` (`server/data/database.sqlite`), `Staging` (`%TEMP%\sun89_manual_staging\staging.sqlite`), dan `Dev Sandbox` (`%TEMP%\sun89_dev_sandbox\isolated_database.sqlite`) seluruhnya memiliki **0 akun user, 0 employee, 0 messenger, 0 customer, 0 order, 0 invoice, 0 ledger kas**.
2. **Temuan Kritis / Tinggi yang Perlu Ditindaklanjuti Sebelum Handover Final (Di Luar Scope Audit Read-Only Ini):**
   - **`PricingStore` Constructor Auto-Seed & Fallback (`HIGH`, Kategori D/C):** `src/app/data/pricingStore.ts:456-458, 816+` selalu menjalankan `this.seed()` berisi tarif mutasi/biaya layanan hardcoded di browser, dan `syncFromRepository()` hanya menimpa jika API mengembalikan array tidak kosong (`length > 0`). Akibatnya, saat `service_pricing_configs = 0` di OPDB atau saat API gagal, UI `BiayaLayanan`, `HargaDasarSamsat`, dan `BuatOrder` tetap terlihat memiliki daftar harga default. Selain itu `server/src/database/seed.ts:30, 78-106` mengimpor `pricingStore` sehingga `samsat_pricing` terisi `29` harga hardcoded dengan `is_configured = 1` saat boot awal.
   - **Data Hardcoded di Halaman Profil Admin & Messenger (`HIGH`, Kategori D):** `src/app/components/Profile.tsx:26-79, 328-352` memuat `getDefaultProfile()`, alamat dummy `"Jl. Sudirman No. 123, Jakarta Selatan"`, perusahaan `"PT. Biro Jasa Indonesia"`, avatar eksternal Dicebear, badge statistik palsu (`"Januari 2020"`, `"⭐ 4.9/5.0"`), serta 4 kartu `"Aktivitas Terakhir"` hardcoded; dan `src/app/components/messenger/MessengerProfileView.tsx:155-161` menampilkan string literal `"v2.4-MOCK"` dan `"Admin SUN89 v2.4 • In-Memory Operational Store"`.
   - **Cache Token/Kredensial E2E Ter-commit di Git (`HIGH`, Kategori E):** `e2e/.auth-cache.json` ter-track di Git dan menyimpan kunci email demo beserta JWT token lama hasil `e2e/helpers/authHelper.ts`.
   - **Script Legacy Pembuka OPDB Tanpa Guard & `smoke-test.ts` Kredensial Lama (`MEDIUM–HIGH`, Kategori C/E):** Sejumlah script legacy (`scripts/verify_phase2_completion.ts`, `verify_phase3_completion.ts`, `verify_phase4_completion.ts`, `verify_order_documents.ts`, `verify_data_penjualan_e2e.ts`, `reconcile-invoices.ts --execute`, `run_seed_phase1.ts`) membuka OPDB langsung lewat `new DatabaseSync(...)` tanpa melewati guard `db.ts`; `scripts/smoke-test.ts:77` (dipanggil oleh `deploy/deploy.sh`) masih menguji login menggunakan `"svp@birojasa.com"` / `"admin123"`; dan `tests/pricing-persistence-live-verification.test.ts:34-35` memakai fallback `process.env.DB_PATH || "server/data/database.sqlite"` dalam mode read-write apabila dijalankan langsung tanpa `run-test-isolated.cjs`.

---

## 2. Inventaris Seluruh Seeder, Initializer & Migrasi Berisi Data

### A. Seeder & Initializer Inti

| File & Baris | Tujuan | Tabel Ditulis | Jenis Data | Environment Diizinkan | Opt-in / Otomatis | Bisa Target OPDB? | Jalan Otomatis di Startup? |
|---|---|---|---|---|---|---|---|
| `server/src/database/seed.ts:74-426` (`seedMasterData`) | Menanamkan data referensi statis, master layanan, wilayah, RBAC, dan metode Cash | `samsat_pricing`, `estimation_templates`, `wilayah_administratif`, `samsat_offices`, `notification_settings`, `role_permissions`, `payment_methods` (`pm-cash`), `services`, `harga_dasar_samsat`, `aturan_estimasi`, `biaya_layanan`, `master_proses_samsat` | Master data, konfigurasi bisnis, data referensi | Semua (`dev`, `test`, `staging`, `prod`) | **Otomatis** (`app.ts:48`) | **Ya** (hanya menulis jika kosong / idempotent `seedCanonicalServices` & migrasi RBAC) | **Ya** (`server/src/app.ts:48`) |
| `server/src/database/seed.ts:433-639` (`seedDemoData`) | Menanamkan user demo, rekening bank demo, karyawan demo, customer demo, messenger demo | `users` (6 demo), `payment_methods` (`pm-bca`, `pm-bri`, `pm-mandiri`, `pm-cash`), `employees` (`EMP-0001..0006`), `customers` (`CUST-0001..0002`), `customer_accounts`, `messengers` (`MSG-0001..0002`) | Data demo | Hanya `development` & `test` (`FATAL SEED GUARD` di `production` & `staging`) | **Wajib opt-in** (`SUN89_ALLOW_DEMO_SEED=1\|true` atau `includeDemo: true`) | Terblokir `db.ts` Guard 2 kecuali `ALLOW_OPERATIONAL_WRITE=true`/`SUN89_SERVER_RUNNING=true` + opt-in | **Tidak** (terkunci di balik opt-in dev) |
| `server/src/database/seed.ts:645-660` (`seedDatabase`) | Wrapper master + opsional demo | Gabungan `seedMasterData` + `seedDemoData` (jika opt-in) | Master + opsional demo | Master: semua; Demo: hanya `dev`/`test` | Master otomatis; Demo opt-in | Sesuai guard masing-masing fungsi | Tidak dipanggil langsung di `app.ts` / `server.ts` / `stagingInit.ts` |
| `scripts/seed-demo.ts:16-38` (`npm run seed:demo`) | CLI seed demo untuk sandbox lokal/test | Seluruh tabel di `seedMasterData` + `seedDemoData` | Master + demo fixture | Hanya `development` & `test` (blokir `production` & `staging`) | **Opt-in** (CLI manual / `run-test-isolated.cjs`) | **Tidak** — blokir eksplisit `CONFIG.DB_PATH === getOperationalDbPath()` (`[FATAL SEED GUARD]`, L24-28) & `allowOperationalWrite: false` | **Tidak** |
| `server/src/database/stagingInit.ts:22-69` | Inisialisasi DB staging terisolasi (`--baseline-only` atau `--synthetic`) | DDL + `seedMasterData()` (+ `populateStagingSyntheticDataset` jika `--synthetic`) | Master data; atau dataset sintetis jika `--synthetic` | Hanya `SUN89_STAGING_MODE=1` | Explicit CLI / orchestrator | **Tidak** (`assertSafeStagingDbPath`, `allowOperationalWrite: false`) | **Tidak** |
| `server/src/database/stagingSyntheticDataset.ts:365-2484` | Dataset fiktif Layer A/B/C + file sampel watermarked untuk screenshot manual | Menghapus & mengisi hampir seluruh tabel transaksi/user (`*.demo@contoh.local`, `ORD-1126-*`, `REIMB-DEMO-*`, dll.) | Synthetic QA dataset | Hanya `SUN89_STAGING_MODE=1` | Explicit `--synthetic` | **Tidak** (`assertStagingTargetSafe` L96-138 memblokir `PROJECT_ROOT` & `server/data|uploads|backups`) | **Tidak** |
| `scripts/staging-orchestrator.cjs:208-392` | Orchestrator direktori staging temp + jalankan server port `3100/3101` | Mendelegasikan DB ke `stagingInit.ts` | Staging isolated DB | Staging (`NODE_ENV=development`, `SUN89_STAGING_MODE=1`) | Explicit (`npm run staging:*`) | **Tidak** (blokir `PROJECT_ROOT`, `server/data`, port `3000/3001`) | **Tidak** |
| `scripts/dev-orchestrator.cjs:317-771` (`npm run dev:all`) | Menyiapkan sandbox di `%TEMP%\sun89_dev_sandbox` + start API `3001` & Web `3000` | Menyalin OPDB (read-only source) ke `isolated_database.sqlite` bila belum ada; sinkronisasi upload | Salinan terisolasi OPDB | `development` | Explicit (`npm run dev:all`) | **Tidak** untuk write (read-only copy + verifikasi SHA-256 OPDB saat shutdown) | **Tidak** |
| `scripts/provision-admin.ts:1-158` & `server/src/services/adminProvisioningService.ts:122-196` | CLI & service provisioning administrator pertama oleh operator | `employees` (`SVP`), `users` (`role='administrator'`), `audit_logs` (`PROVISION_FIRST_ADMIN`) | Akun administrator klien | Semua | **Opt-in CLI** (`npm run provision:admin`, menolak flag `--password`, menolak jika admin sudah ada) | **Ya** (memang target resminya, `allowOperationalWrite: true`) | **Tidak** |
| `server/src/repositories/dbNotificationSettingsRepository.ts:31-43` | Fallback pembuatan baris `'global'` `notification_settings` saat dibaca | `notification_settings` (`recipient_emails = '["admin@sunbirojasa.com"]'`) | Fallback konfigurasi lama | Semua | Otomatis jika baris `'global'` tidak ada saat `getSettings()` dipanggil | **Ya** jika `seedMasterData()` dilewati/baris dihapus | Hanya pada panggilan endpoint/service (startup `seedMasterData` mengisi `'[]'` lebih dulu) |
| `server/src/utils/transactionResetService.ts:501-672` | Reset data transaksi terotorisasi + arsip pra-reset + modal awal `kas_kantor` (`id=1`) | Mengosongkan `TRANSACTIONAL_TABLES`, menyisipkan 1 baris `MODAL_AWAL` | Utilitas reset bisnis | Offline DB (`confirmOperationalReset === "YES_I_AM_SURE"` untuk OPDB) | Explicit | Terkunci guard ketat (`validateResetTarget` L303-324) | **Tidak** |

### B. Startup Hooks & Migrasi yang Melakukan `INSERT` / `UPDATE` / `DELETE`

| File & Baris | Fungsi / Trigger | Operasi Data | Jenis Data | Keterangan |
|---|---|---|---|---|
| `server/src/server.ts:14` → `server/src/app.ts:43-73` | Startup resmi backend | `initializeSchema()` → `seedMasterData()` → cek opt-in `seedDemoData()` → cek `administrator`/`svp` count | Skema + master data | Terhardening; OPDB tidak pernah terisi demo saat startup |
| `server/src/database/schema.ts:187-227` (`seedCanonicalServices`) | Dipanggil dari `initializeSchema()` (startup) & `seedMasterData()` | Rename nama layanan lama & `INSERT OR IGNORE` 8 `CANONICAL_SERVICES` | Master data resmi | Aman dan idempotent |
| `server/src/database/schema.ts:1494-1670` (`consolidateEmployeesAndUsersMigration`) | Dipanggil dari `initializeSchema()` saat struktur lama `users` terdeteksi | Migrasi `users` ke `users_consolidated`, mapping `EMP-0001..0006` untuk email legacy | Migrasi skema historis | Hanya aktif jika tabel `users` masih berformat pra-konsolidasi |
| `server/src/database/schema.ts:2332-2392` (`cleanupLegacyStandardPricingItems`) | Dipanggil dari `initializeSchema()` | Menghapus item `std-*` lama di `samsat_pricing` + mencatat `audit_logs` (`SYSTEM_MIGRATION`) | Cleanup data master legacy | Sudah aman & idempotent |
| `server/src/database/schema.ts:1054-1131, 2569-3709` (`reconcileLegacyDocuments`, `backfillHistoricalFinanceData`, `reconcileHistoricalInitialPaymentSplitBrain`) | Dipanggil dari `initializeSchema()` | Reconcile/backfill data transaksi historis yang belum lengkap (`invoices`, `payments`, `kas_kantor`, `documents`) | Backfill data transaksional | Tidak menulis apa pun jika tabel transaksi kosong (`0` orders/invoices) |
| `server/src/database/migrations/2026-11-14-001-admin-stage4-parity-rbac.ts:17-140` | Dipanggil otomatis via `seedMasterData` (`seed.ts:250`) | `INSERT` ke `schema_migrations`, `UPDATE role_permissions` untuk `admin` (`stage4` parity & kunci `stage6_supervisi=false`) | Migrasi metadata + RBAC | Idempotent |
| `server/src/database/migrations/2026-11-19-001-order-cost-revisions.ts:15-75` | Dipanggil otomatis dari `schema.ts:1045` | `CREATE TABLE order_cost_revisions` + `INSERT` ke `schema_migrations` | Migrasi metadata + DDL | Idempotent |
| `server/src/database/migrations/2026-11-15-001-normalize-svp-role-to-administrator.ts` | CLI manual (`runSvpRoleMigrationCli.ts`) | Normalisasi `role='svp'` → `'administrator'` + `audit_logs` + `schema_migrations` | Migrasi role legacy | Tidak berjalan di startup; perlu `--execute --approve` & `--confirm-operational-db` |

### C. Pemanggil `seedDatabase()`, `seedMasterData()`, `seedDemoData()`, `initDatabase()`, & Script `scripts/`

- **Pemanggil di luar `tests/` untuk `seedDatabase()`:** `scripts/seed-demo.ts:33`, serta **3 script legacy**: `scripts/run_seed_phase1.ts:10`, `scripts/verify_phase3_completion.ts:17`, `scripts/verify_phase4_completion.ts:17`.
- **Script `scripts/` dengan akses DB langsung tanpa guard `db.ts` (`new DatabaseSync("server/data/database.sqlite")`):**
  - `scripts/run_seed_phase1.ts` (L7–13): memanggil `seedDatabase()` (terlindungi `db.ts` Guard 2 jika tanpa `ALLOW_OPERATIONAL_WRITE=true`) dan membuka OPDB read-write langsung (`new DatabaseSync(dbPath)`).
  - `scripts/verify_phase2_completion.ts` (L7–14), `scripts/verify_phase3_completion.ts` (L8–17), `scripts/verify_phase4_completion.ts` (L8–17): membuka OPDB langsung read-write dan memanggil `initializeSchema(db)` / `applySchemaMigrations(db)` tanpa guard `db.ts`.
  - `scripts/verify_order_documents.ts` (L6–29) & `scripts/verify_data_penjualan_e2e.ts` (L38–40, 305–345, 609–612): menulis DDL/DML pengujian langsung ke OPDB jika dijalankan.
  - `scripts/reconcile-invoices.ts` (L17–27, 131–202): aman secara default (`readOnly: true`), namun dengan flag `--execute` tanpa `TARGET_DB_PATH` menulis langsung ke OPDB (berbeda dengan `reconcile-historical-inv-1126.ts` yang sudah memblokir OPDB).
  - `scripts/start-test-backend.cjs:4, 9`: menyalakan backend tes ke `server/data/database-functional-test.sqlite` (di dalam `server/data/`, meskipun bukan `database.sqlite`).
  - `scripts/smoke-test.ts:77` (dipanggil oleh `deploy/deploy.sh`): masih melakukan `POST /api/auth/login` hardcoded menggunakan `{ email: "svp@birojasa.com", password: "admin123" }`.

---

## 3. Inventaris Mock, Dummy Data & Hardcoded Fallback (`src/` & `server/src/`)

Seluruh repository telah dipindai untuk `mock`, `mockData`, `dummy`, `sample`, `fake`, `placeholder`, `demo`, `seed`, `fixture`, `fallback`, `localStorage`, `sessionStorage`, dan array objek statis.

- **Status Provider & Store Utama (`ORDER` & `FINANCE`):**
  - `VITE_APP_DATA_PROVIDER` hanya tersisa di `.env.example:87` dan komentar JSDoc `src/data/repositories/*.ts`. Tidak ada `providerFactory` maupun *in-memory mock repository*; `OrderRepository`, `FinanceRepository`, `PricingRepository`, `UserRepository`, dan `DocumentRepository` seluruhnya langsung menginstansiasi `Api*Provider`.
  - `SEED_ORDERS`, `SEED_FINANCE`, dan `customerData.ts` **tidak ada** (`0` hasil). `orderStore.ts` dan `financeStore.ts` menginisialisasi seluruh koleksi transaksi sebagai `[]`.

### Temuan Mock, Dummy, dan Fallback per Modul

| Lokasi & Baris | Simbol / Pola | Klasifikasi | Dampak pada DB Kosong / API Gagal |
|---|---|---|---|
| `src/app/data/pricingStore.ts:456-458, 558-604, 816-1193` | `PricingStore.seed()`, `mutasiASRows`, `biayaLayananRows`, `nationalPricing` | **(3) Fallback saat API gagal / DB kosong + (2) Data dummy di UI** | `seed()` mengisi tarif hardcoded saat konstruktor; `syncFromRepository()` hanya meng-update jika API mengembalikan `length > 0`. Saat `service_pricing_configs=0` atau API error, `BiayaLayanan.tsx`, `HargaDasarSamsat.tsx`, dan `BuatOrder.tsx` tetap menampilkan harga default (`Rp 150.000`, `Rp 50.000`, `Rp 250.000`, dst.). |
| `src/app/components/Profile.tsx:26-79, 128-131, 154-164, 328-352` | `getDefaultProfile()`, Dicebear avatar URL, statistik & `"Aktivitas Terakhir"` hardcoded | **(2) Data demo hardcoded di UI** | Selalu menampilkan `"admin@birojasa.com"`, `"08123456789"`, `"Jl. Sudirman No. 123, Jakarta Selatan"`, `"PT. Biro Jasa Indonesia"`, `"Januari 2020"`, `"⭐ 4.9/5.0"`, avatar Dicebear eksternal, dan 4 aktivitas palsu bila field profil kosong / belum sinkron. |
| `src/app/components/messenger/MessengerProfileView.tsx:155-161` | `"Admin SUN89 v2.4 • In-Memory Operational Store"`, `"v2.4-MOCK"` | **(2) Teks dummy di UI** | Tampil langsung kepada pengguna Messenger pada halaman profil. |
| `src/app/data/estimationStore.ts:89-92, 112-118, 197-226` | `EstimationStore.seedDefaultsInMemory()` (`ALL_DEFAULT_TEMPLATES`) | **(4) Baseline formula resmi / (3) Fallback in-memory** | Jika `/api/estimation/templates` gagal atau DB kosong, estimator tetap memuat 10 formula dasar resmi sambil menandai `isDataStale = true`. |
| `src/app/data/pricingReference.ts:17-52, 92-133` | `STATIC_HARGA_DASAR_MUTASI_KELUAR`, `STATIC_HARGA_DASAR_MUTASI_MASUK`, `getHargaDasarItem()` | **(3) Fallback statis saat harga tidak ditemukan** | Mengembalikan angka statis `30000`–`120000` alih-alih `0` saat `pricingStore.getSamsatPrice` tidak menemukan tarif DB. |
| `src/app/data/serviceStore.ts:37-162, 165` | `DEFAULT_SERVICES` | **(1) Fallback khusus lingkungan Node test** | Di browser (`typeof window !== "undefined"`), `this.services = []` sehingga aman; tidak memunculkan layanan palsu di UI browser. |
| `src/app/data/orderStore.ts:233-236, 266` & `financeStore.ts:2064` | `nomorHP: "081200000000"`, `wilayahSamsatAsal: "Jakarta Timur"`, `nopol: "B 0000 XXX"` | **(3) Nilai default fallback field form** | Mengisi placeholder nilai sintetis jika input kontrak/order dipanggil tanpa field tersebut (inkonsisten dengan validator di `financeStore.ts:3163` yang menolak `"081200000000"`). |
| `src/app/components/FinanceDateFilter.tsx:67, 77` | `defaultYear = 2025`, `new Date(defaultYear, 7, 1)` | **(2) Default tanggal periode sample** | Kalender filter tanggal Finance terbuka ke Agustus 2025 alih-alih bulan/tahun berjalan saat ini. |
| `src/app/components/FinanceAddPage.tsx:319-321, 676-747` & `DataPenjualan.tsx:134-139` | `initialSamsat = "Samsat Jakarta Timur"`, `initBiayaJasa = 150000`, `createStagingDemoDraftRows()` (`?demoDrafts=1`) | **(1) Staging QA flag + (2) Default nilai form draft** | `?demoDrafts=1` terkunci di balik `VITE_STAGING_MODE === "1"`. Namun `initialSamsat` & `150000` selalu terisi saat tambah draft Data Penjualan jika tarif belum dikonfigurasi. |
| `src/app/components/FinanceContent.tsx:1593, 1596` | Fallback label `"Supervisor"` / `"spv"` pada histori cashback yang di-void | **(5) Label fallback minor** | Muncul hanya jika data void lama tidak memiliki kolom `voided_by`/`user_role`. |
| `src/app/components/MessengerHistory.tsx:118-145` | Catch `/api/messenger/history` lalu fallback ke `deriveAllMessengerHistory()` | **(3) Silent fallback saat API gagal** | Menyembunyikan kegagalan API `/api/messenger/history` (`console.debug` saja) dan beralih ke turunan memori lokal. |
| `src/data/api/apiEmployeeProvider.ts:149-163` | `getNextId()` fallback ke `"EMP-0001"` saat `/employees/next-id` gagal | **(3) Fallback ID lokal saat API gagal** | Jika API error dan cache kosong, menyarankan `EMP-0001` meski ID tersebut bisa sudah dipakai di DB. |
| `server/src/utils/publicPricingEstimator.ts:270-282` | `SERVICE_CANONICAL_BASELINES` fallback di estimator publik | **(3) Fallback tarif baseline publik** | `POST /api/public/estimate` tetap mengembalikan harga estimasi jasa/kurir walau `service_pricing_configs` kosong (OPDB bersih saat ini memiliki `service_pricing_configs = 0`). |
| `src/app/components/Auth.tsx`, `BuatOrder.tsx`, `PlateNumberInput.tsx`, `MasterDataContent.tsx`, `Estimator*.tsx`, `BiayaLayanan.tsx`, `AuditLog.tsx`, `NotificationHistory.tsx` | Atribut `placeholder="..."` pada form input & filter | **(5) UI Input Placeholder resmi** | Hanya hint teks input HTML, tidak masuk ke state nilai atau database. |

---

## 4. Inventaris Test Fixtures & Evaluasi Isolasi

Total terdapat **198 file di `tests/`** (`196` `*.test.ts` + `2` helper `setup-test-portal-shim.ts` & `phase3b/testRegistry.ts`) dan **22 file di `e2e/`** (`19` spec Playwright, `e2e/helpers/authHelper.ts`, `e2e/fixtures/sample_ktp.pdf`, `e2e/.auth-cache.json`).

### A. Ringkasan Isolasi Runner `scripts/run-test-isolated.cjs`
- **Proteksi OPDB:** `run-test-isolated.cjs:24-32` menolak start apabila `DB_PATH` menunjuk `server/data/database.sqlite`.
- **Sumber Fixture Baseline (Pasca-Hardening):** Tidak lagi menyalin OPDB. Membangun `os.tmpdir()/sun89_test_fixture_base_*/baseline.sqlite` dari nol menggunakan `scripts/seed-demo.ts` (`NODE_ENV=test`, `SUN89_TEST_ISOLATED=1`, `SUN89_ALLOW_DEMO_SEED=1`), lalu tiap suite mendapat salinan unik di `os.tmpdir()/sun89_test_run_*/isolated_database.sqlite`.
- **Celah Isolasi & Cleanup Test yang Ditemukan:**
  1. **`tests/pricing-persistence-live-verification.test.ts:34-35` (Kategori B/C):** Mengandung fallback `const dbPath = process.env.DB_PATH || "server/data/database.sqlite"; const directDb = new DatabaseSync(dbPath, { readOnly: false });`. Aman jika lewat `run-test-isolated.cjs`, **tetapi berisiko menulis langsung ke OPDB** jika dijalankan manual dengan `npx tsx --test` tanpa `DB_PATH`.
  2. **`tests/biaya-layanan-readonly-header.test.ts:12-13` (Kategori B):** Fallback ke OPDB `{ readOnly: true }` jika `DB_PATH` tidak disetel.
  3. **`tests/dev-orchestration.test.ts:11-21` (Kategori B):** Meng-assert hash SHA-256 hardcoded OPDB lama (`D560674C...`) melalui `fs.readFileSync(OPDB)` sehingga kini out-of-date terhadap OPDB pasca-cleanup (`32A9DDB3...`).
  4. **Pembersihan Temp Directory Test (`%TEMP%`):**
     - `run-test-isolated.cjs` membuat `sun89_test_fixture_base_*` tanpa marker `.sun89_owner.json`, dan `sweepStaleTempDirs` hanya menyapu direktori ber-marker `> 1 jam`. Bila proses dihentikan paksa, folder base tertinggal.
     - Test individual (`phase4b-batch2b-stepD-startup-backfill-safety.test.ts`, `phase8-1-blocker-resolution.test.ts`, `pre-reset-hardening.test.ts`, `operational-readiness-verification.test.ts`, `database-safety-backfill-idempotency.test.ts`) tidak selalu membersihkan `-journal` atau kurang `try/finally`/`EBUSY` retry di Windows sehingga meninggalkan residu di `%TEMP%`.
  5. **Playwright E2E (`playwright.config.ts` & `e2e/`):**
     - Tidak memakai `run-test-isolated.cjs`; mengarah langsung ke server aktif di `http://localhost:3000` & `http://localhost:3001/api`.
     - `e2e/helpers/authHelper.ts` memakai kredensial demo hardcoded (`admin@birojasa.com` / `admin123`, `svp@...`, `finance@...`), menyimpan token ke **`e2e/.auth-cache.json`** (ter-track Git), dan `e2e/document-flow.spec.ts` menulis **`e2e/fixtures/sample_ktp.pdf`** serta menuliskan path hardcode bukti di `C:\Users\mahes\.gemini\antigravity\brain\4869b8c1-...` pada 2 spec toolbar/responsive.

---

## 5. Database Residue Audit (Read-Only)

### A. Ringkasan Hash & Ukuran File SQLite

| Lingkungan | Path Database Aktual | Ukuran File Utama | WAL / SHM Saat Audit | SHA-256 File Utama | Status Mutasi |
|---|---|---:|---:|---|---|
| **OPDB** | `D:\Project Sun89Biro Jasa\Be\sun89-birojasa-be\server\data\database.sqlite` | `1.191.936` B | WAL `0` B / SHM `32.768` B | `32A9DDB324BA077B92059BEC5245E40813D85226E5E1F79E9998EE3360F9FAB8` | Read-only (identik baseline cleanup) |
| **Staging DB** | `C:\Users\mahes\AppData\Local\Temp\sun89_manual_staging\staging.sqlite` | `1.187.840` B | WAL `0` B / SHM `32.768` B | `29218D44054400EC1CF2713D6B14B99F8A02059BB8F392363459963C0E36FFCF` | Read-only (identik baseline cleanup) |
| **Dev Sandbox** | `C:\Users\mahes\AppData\Local\Temp\sun89_dev_sandbox\isolated_database.sqlite` | `1.191.936` B | WAL `8.272` B / SHM `32.768` B | `32A9DDB324BA077B92059BEC5245E40813D85226E5E1F79E9998EE3360F9FAB8` | Server aktif membaca dari sandbox ini |

### B. Jumlah Baris Seluruh 44 Tabel (`OPDB`, `Staging`, `Dev Sandbox`)

| Kategori Tabel | Nama Tabel | OPDB | Staging | Dev Sandbox | Status Residu |
|---|---|---:|---:|---:|---|
| **Auth, Staff & Customers** | `users`, `employees`, `messengers`, `customers`, `customer_accounts` | `0` | `0` | `0` | Bersih (`0` user, `0` customer, `0` orphan) |
| **Orders & Dokumen** | `orders`, `order_status_history`, `order_documents`, `order_timeline_processes`, `order_corrections`, `order_cost_revisions`, `document_tickets`, `documents`, `vehicles`, `messenger_tasks` | `0` | `0` | `0` | Bersih (`0` transaksi) |
| **Finance & Ledger** | `finance_invoices`, `invoice_payments`, `kas_kantor`, `kas_messenger`, `pengeluaran`, `internal_transfers`, `cashback_history`, `messenger_reimbursements`, `laba_rugi_snapshots` | `0` | `0` | `0` | Bersih (`0` saldo/transaksi) |
| **Audit, Log & Queue** | `audit_logs`, `security_audit_logs`, `notification_logs`, `idempotency_keys`, `file_deletion_jobs` | `0` | `0` | `0` | Bersih (`0` log sisa) |
| **Tarif Wilayah & Klien** | `service_pricing_configs`, `samsat_operational_tariffs` | `0` | `0` | `0` | Kosong siap diisi klien |
| **Config & Master Data** | `services` | `8` | `8` | `8` | Master resmi |
| | `biaya_layanan` | `7` | `7` | `7` | **Perlu konfirmasi klien** (lihat Bagian 7) |
| | `harga_dasar_samsat` | `12` | `12` | `12` | Referensi PNBP/SWDKLLJ resmi |
| | `aturan_estimasi` | `7` | `7` | `7` | Aturan estimasi resmi |
| | `estimation_templates` | `10` | `10` | `10` | Template estimasi resmi |
| | `master_proses_samsat` | `15` | `15` | `15` | Langkah timeline proses resmi |
| | `samsat_pricing` | `29` | `29` | `29` | **Perlu keputusan** (`biaya_dasar` dari `pricingStore.seed()`, `is_configured=1`) |
| | `samsat_offices` | `515` | `515` | `515` | 514 kantor + `'-'` (`Bukan Layanan Mutasi`) |
| | `wilayah_administratif` | `514` | `514` | `514` | Referensi Kepmendagri 2025 |
| | `payment_methods` | `1` | `1` | `1` | Hanya `pm-cash` (`Cash` / `Tunai`, `Aktif`) |
| | `role_permissions` | `3` | `3` | `3` | `admin`, `finance`, `messenger` |
| | `notification_settings` | `1` | `1` | `1` | `id='global'`, `recipient_emails='[]'` |
| **Migration Tracking** | `schema_migrations` | `1` | `2` | `2` | Metadata migrasi (`2026-11-19-001` + `2026-11-14-001` saat start) |

---

## 6. File Storage Residue Audit (Workspace & `%TEMP%`)

### A. Direktori di Dalam Repository (`D:\Project Sun89Biro Jasa\Be\sun89-birojasa-be`)

| Lokasi | Isi / Ukuran Aktual | Ter-track Git / Gitignored | Klasifikasi |
|---|---|---|---|
| `server/data/` | `database.sqlite` (`1.191.936` B), `-wal` (`0` B), `-shm` (`32.768` B) | `.gitignore` L104 | **OPDB Resmi** (SHM tercipta saat inspeksi SQLite WAL; `wal=0`, hash OPDB utuh) |
| `server/uploads/` | Hanya `.gitkeep` (`0` B) | Tracked `.gitkeep`; isi lain `.gitignore` L105 | **Bersih** (0 lampiran demo/test) |
| `server/backups/pre-handover-opdb_2026-11-26T02-39-06-609Z/` | `database.sqlite` (`5.054.464` B), `backup_manifest.json`, `schema_metadata.json`, `uploads/` (5 file termasuk 4 lampiran pra-cleanup) | `.gitignore` L103 | **Backup Pra-Handover Resmi** — **WAJIB DIPERTAHANKAN** selama masa transisi handover |
| `dist/` & `dist-server/` | Hasil build Vite (27 file di `dist/assets/` + `index.html`) & `server.mjs` (`2.238.813` B) | `.gitignore` L12-13 | **Artefak Build Produksi** (siap deploy; aman di-rebuild) |
| `playwright-report/`, `test-results/`, `logs/` | Tidak ada di disk (`exists=false`) | `.gitignore` L32, 53-54 | **Bersih** |
| `e2e/.auth-cache.json` | `2.482` B — berisi 4 kunci kredensial demo (`finance@birojasa.com:***`, `admin@...`, `svp@...`, `budi.messenger@...`) beserta JWT token lama | **TER-TRACK DI GIT!** (tidak ada di `.gitignore`) | **Residu Pengujian E2E (Kategori E — Risiko Tinggi)** |
| `e2e/fixtures/sample_ktp.pdf` | `114` B PDF dummy untuk `e2e/document-flow.spec.ts` | Tidak di `.gitignore` (untracked/test asset) | **Fixture Khusus Test E2E (Kategori B)** |
| `docs/audits/screenshots/` | 30 PNG (`01-dashboard-desktop.png`..`25-notifikasi-desktop.png`) + `audit-metrics.json` | Tracked docs audit | Dokumentasi/bukti QA historis |
| `docs/user-manual/` & `docs/technical-documentation/publication/pdf/` | Panduan pengguna PDF (`SUN89-Admin-User-Manual-v1.0-Final*.pdf`, `SUN89-Panduan-Praktis-*.pdf`), 46 screenshot raw/anotasi, handbook teknis PDF | Tracked docs (sebagian besar PDF dibuat dari dataset QA staging) | Dokumentasi serah terima & manual |
| `docs/qa/` | 7 dokumen QA termasuk `SUN89_DATABASE_CLEANUP_HANDOVER_REPORT.md` | Tracked docs | Dokumentasi QA & Handover — **PERTAHANKAN** |
| `portfolio-output/` | 2 DOCX + 2 PDF (`Sun89_Functional_Test_Case_Portfolio.*`, `Sun89_QA_Portfolio_Case_Study.*`) | Untracked (tidak di `.gitignore`) | **Artefak Non-Aplikasi / Portofolio** — perlu konfirmasi owner sebelum distribusi klien |

### B. Residu Direktori Sementara di `%TEMP%` (`C:\Users\mahes\AppData\Local\Temp\sun89*`)

- **Aktif / Backup Sah (PERTAHANKAN):**
  - `sun89_dev_sandbox` (Dev Sandbox aktif berjalan)
  - `sun89_dev_sandbox_backups` (`pre-reset_2026-11-26T02-39-06-609Z` & `pre-orphan-reset_2026-11-26T03-48-48-022Z`)
  - `sun89_manual_staging` & `sun89_staging_backups` (`pre-cleanup_2026-11-26T02-39-06-609Z`)
- **Residu Test / Debug / Rehearsal Lama di `%TEMP%` (Total >25 item — Kategori E):**
  - `sun89_test_fixture_base_cVhHRi`, `sun89_test_run_wb2XiA` (26 Nov)
  - `sun89-stepD-d7-2a-1795661810858-5k6sn.sqlite`, `sun89-stepD-d7-2b-1795661810858-czvhn.sqlite` + `-journal` (26 Nov)
  - `sun89_rehearsal_J34KUU` (`rehearsal_database.sqlite`, 26 Nov) serta 6 folder `sun89_rehearsal_*` lama (15–22 Nov)
  - `sun89_dbg_eLKKij`, `sun89_dbg_qFSHjI`, `sun89_dbg_XWFcil` (`db.sqlite*`, 22 Nov)
  - `sun89_browser_sandbox` & 4 folder `sun89_browser_verify_*` (15–18 Nov)
  - `sun89_acceptance_*` (3), `sun89_b3_ro_scan_*` (2), `sun89_evidence_extract_*`, `sun89_fin_audit_*`, `sun89_repro_b2_*` (2), `sun89_rt_verify_*`, `sun89-gate1-wal-*`, `sun89-smoke-*`, dan `sun89_repro_proof.png`.

---

## 7. Master Data Classification (Pemeriksaan Isi Aktual)

| Tabel / Sumber | Jumlah Baris | Klasifikasi | Bukti & Evaluasi Bisnis |
|---|---:|---|---|
| `services` | 8 | **F — Master data resmi** | 8 layanan inti SUN89 (`svc-perp-1th` s.d. `svc-lainnya`) + syarat dokumen resmi |
| `wilayah_administratif` | 514 | **F — Data referensi resmi** | Kepmendagri No. 300.2.2-2138 Tahun 2025 (38 provinsi, 514 kab/kota) |
| `samsat_offices` | 515 | **F — Master data resmi** | 514 kantor Samsat + placeholder kanonik `id='-'` (`Bukan Layanan Mutasi`), **0 baris `contoh/test/dummy`** |
| `harga_dasar_samsat` | 12 | **F — Data referensi regulasi resmi** | PNBP (PP RI No. 76/2020), SWDKLLJ (PMK No. 16/2017), dan Cek Fisik (`10.000`–`375.000`) |
| `aturan_estimasi` | 7 | **F — Konfigurasi bisnis resmi** | Formula denda PKB `koefisien_denda = 0.48`, `pemutihanAktif: false` |
| `estimation_templates` | 10 | **F — Konfigurasi bisnis resmi** | 10 template perhitungan R2/R4 (Tahunan, 5 Tahunan, BBN, Mutasi AS/LD) |
| `master_proses_samsat` | 15 | **F — Master data resmi** | Tahapan proses standar (`PRC-MUT-*`, `PRC-P1T-*`, `PRC-P5T-*`) |
| `payment_methods` | 1 | **F — Master data resmi** | Hanya `pm-cash` (`Cash` / `Tunai`, `Aktif`); semua rekening bank & QRIS SUN89 sudah dihapus |
| `role_permissions` | 3 | **F — Konfigurasi keamanan resmi** | Matriks modul & stage untuk `admin`, `finance`, `messenger` |
| `notification_settings` | 1 | **F — Konfigurasi resmi bersih** | `id='global'`, `recipient_emails='[]'`, `updated_by='handover_cleanup'` |
| `biaya_layanan` | 7 | **G — Belum dapat dipastikan (Perlu konfirmasi klien)** | Berisi 7 skema default legacy (`BL-PERP-1TH` jasa reguler `150.000`, `BL-MUT-ANTAR` `1.000.000`, `opsen_pkb_daerah = 0.66`, dll.) yang di-seed `seedMasterData()` saat kosong. Meski tabel transaksi `service_pricing_configs = 0`, 7 angka default ini masih ada di DB. Perlu konfirmasi apakah dipakai sebagai tarif awal klien atau di-nolkan/disesuaikan. |
| `samsat_pricing` | 29 | **G — Belum dapat dipastikan / Mengandung harga uji coba internal** | Seluruh 29 item mutasi terisi `biaya_dasar` (`25.000`–`250.000`) dan `is_configured = 1` yang disalin otomatis oleh `seedMasterData()` dari `pricingStore.seed()` (`src/app/data/pricingStore.ts`). Nama item & kategori adalah katalog bisnis mutasi, tetapi **nilai rupiah & flag `is_configured=1` berasal dari seed developer**, bukan tarif terkonfigurasi klien. |

---

## 8. UI Fallback dan Empty-State Audit

| Modul / Halaman | Saat DB Kosong (`0` transaksi / master kosong) | Saat API Gagal (`500` / jaringan putus) | Evaluasi |
|---|---|---|---|
| **Dashboard** (`Dashboard.tsx`, `dashboardAdapter.ts`) | Seluruh KPI `0`, grafik bucket `0`, jadwal & aktivitas menampilkan pesan kosong | Menampilkan state kosong/error tanpa data palsu | **AMAN** |
| **Order (`BuatOrder`, `OrderTracking`, `OrderHistory`)** | Tabel order menampilkan `"Tidak ada data order"` | Menampilkan error state; namun `BuatOrder.tsx` mengambil daftar komponen/tarif dari `pricingStore` | **PARSIAL** — `BuatOrder` terpengaruh fallback `pricingStore.seed()` |
| **Finance (`FinanceContent`, `DataPenjualan`, dll.)** | Tabel invoice, kas, penjualan, reimbursement, cashback menampilkan `EmptyState` (`0`) | Menampilkan `ordersError`/`financeError`; hanya `FinanceDateFilter` default ke Agustus 2025 | **AMAN** (minor di `FinanceDateFilter` & draft default `FinanceAddPage`) |
| **Messenger (`MessengerTask`, `MessengerHistory`, `MessengerProfileView`)** | Task aktif & pool menampilkan empty state resmi | `MessengerHistory.tsx` diam-diam fallback ke `deriveAllMessengerHistory()` saat API gagal; `MessengerProfileView` menampilkan `"v2.4-MOCK"` | **PERLU PERBAIKAN** |
| **Manajemen (`ManajemenPengguna`, `MasterDataContent`, `AccessManagement`, `AuditLog`)** | Menampilkan empty state `DataTableEmptyRow` (`0`) | Menampilkan status loading/error; `apiEmployeeProvider.getNextId()` fallback ke `EMP-0001` jika `/next-id` gagal | **AMAN** (minor di `getNextId`) |
| **Master Data — Metode Pembayaran & Wilayah** | `MetodePembayaran` menampilkan hanya `Cash`; Wilayah menampilkan 514 region resmi | Menampilkan loading/error state | **AMAN** |
| **Master Data — Layanan (`MasterLayanan.tsx`)** | Tidak memakai mock di browser (`0 Layanan`), namun tidak memiliki komponen empty-state eksplisit | Merender grid kosong + `"0 Layanan"` tanpa banner error API | **PERLU PERBAIKAN UX** |
| **Master Data — Biaya Layanan & Harga Dasar Samsat (`BiayaLayanan.tsx`, `HargaDasarSamsat.tsx`)** | **Menampilkan tarif default hardcoded** dari `PricingStore.seed()` walaupun `service_pricing_configs = 0` | **Menyembunyikan database kosong / kegagalan API** karena `syncFromRepository()` tidak mengosongkan `this.biayaLayananRows` / `serviceConfigs` / `nationalPricing` | **KRITIS — MASKING EMPTY DB** |
| **Profil (`Profile.tsx`)** | Menampilkan `"admin@birojasa.com"`, `"08123456789"`, `"Jl. Sudirman No. 123"`, `"PT. Biro Jasa Indonesia"`, `"Januari 2020"`, `"4.9/5.0"`, avatar Dicebear, 4 aktivitas palsu | Sama — selalu menampilkan profil & aktivitas mock bila session/user field kosong | **KRITIS — DATA DUMMY DI UI LIVE** |
| **Public Website Estimator (`publicPricingEstimator.ts`)** | Tetap mengembalikan harga estimasi baseline (`250.000`–`1.500.000`) saat `service_pricing_configs = 0` | Error ditangani HTTP route | **PERLU KEPUTUSAN BISNIS** |

---

## 9. Daftar Temuan Berdasarkan Severity & Kategori (A–G)

*Kode Kategori: **A** Seeder aman & diperlukan · **B** Mock/fixture khusus test · **C** Demo data harus dinonaktifkan pada operational · **D** Dummy dapat muncul di UI · **E** Residu pengujian perlu dibersihkan · **F** Master data resmi dipertahankan · **G** Perlu keputusan bisnis.*

### Critical / High

| ID | Kat | File / Tabel & Lokasi | Jenis Data & Trigger | Environment | Dampak | Rekomendasi & Jenis Aksi |
|---|---|---|---|---|---|---|
| **AUD-01** | **D / C** | `src/app/data/pricingStore.ts:456-458, 558-604, 816-1193` & `server/src/database/seed.ts:30, 78-106` & tabel `samsat_pricing` | Harga mutasi hardcoded & `biayaLayananRows` di-seed oleh konstruktor `PricingStore.seed()`, dan diimpor `seedMasterData()` ke `samsat_pricing` (`is_configured=1`). | Semua (UI Browser + Server Boot) | DB kosong / gagal fetch `/api/pricing/*` tetap menampilkan harga default; OPDB terisi 29 harga `is_configured=1` buatan dev. | **Perubahan kode + Cleanup/Konfigurasi data:** Hapus eksekusi `this.seed()` bernominal hardcoded di browser; kosongkan/replace rows saat sync API; pisahkan `seedMasterData()` dari `pricingStore.seed()` (`biaya_dasar=0, is_configured=0`). |
| **AUD-02** | **D** | `src/app/components/Profile.tsx:26-79, 128-131, 154-164, 328-352` | `getDefaultProfile()`, alamat/telepon/PT fiktif, avatar Dicebear, `"Januari 2020"`, `"⭐ 4.9/5.0"`, 4 kartu `"Aktivitas Terakhir"` palsu. | Semua (UI Live `/profile`) | Pengguna klien melihat identitas perusahaan, kontak, statistik, dan log aktivitas palsu. | **Perubahan kode:** Ambil penuh dari `/api/auth/me` + employee, tampilkan `"-"` jika kosong, hapus Dicebear & statistik/aktivitas statis palsu (atau hubungkan ke `/api/audit-logs`). |
| **AUD-03** | **E** | `e2e/.auth-cache.json` & `e2e/helpers/authHelper.ts:6, 29-68` | File cache E2E ter-track Git berisi email demo & JWT token lama. | Repository Git (`main`) | Kredensial demo & artefak token QA ikut terkirim ke repo produksi klien. | **Cleanup data + Perubahan konfigurasi:** Hapus `e2e/.auth-cache.json` dari repo/tracking & tambahkan ke `.gitignore`. |
| **AUD-04** | **D** | `src/app/components/messenger/MessengerProfileView.tsx:155-161` | Literal teks `"Admin SUN89 v2.4 • In-Memory Operational Store"` dan `"v2.4-MOCK"`. | Semua (UI Live Messenger) | Menampilkan label `"v2.4-MOCK"` dan `"In-Memory"` di aplikasi klien produksi. | **Perubahan kode:** Ganti ke versi/label aplikasi produksi sebenarnya (`API & SQLite`). |
| **AUD-05** | **C / E** | `scripts/verify_phase2_completion.ts`, `verify_phase3_completion.ts`, `verify_phase4_completion.ts`, `verify_order_documents.ts`, `verify_data_penjualan_e2e.ts`, `run_seed_phase1.ts`, `reconcile-invoices.ts` | Membuka `server/data/database.sqlite` langsung lewat `new DatabaseSync(...)` tanpa guard `db.ts` dan sebagian memanggil `initializeSchema`/`seedDatabase`/DML ke OPDB. | Manual CLI (`scripts/`) | Eksekusi tidak sengaja terhadap OPDB dapat mengubah/mengisi data pengujian ke OPDB. | **Perubahan kode / Cleanup script:** Tambahkan guard `allowOperationalWrite` / tolak OPDB (seperti `reconcile-historical-inv-1126.ts`) atau arsipkan/hapus script verifikasi fase lama. |
| **AUD-06** | **B / C** | `tests/pricing-persistence-live-verification.test.ts:34-35` | Fallback `process.env.DB_PATH || "server/data/database.sqlite"` pada `new DatabaseSync(dbPath, { readOnly: false })`. | Manual `tsx --test` tanpa `run-test-isolated.cjs` | Dapat membuka/menulis OPDB jika dijalankan langsung di luar runner terisolasi. | **Perubahan kode:** Wajibkan `DB_PATH` di `os.tmpdir()` dan gagalkan langsung bila mengarah ke OPDB. |

### Medium

| ID | Kat | File / Tabel & Lokasi | Jenis Data & Trigger | Environment | Dampak | Rekomendasi & Jenis Aksi |
|---|---|---|---|---|---|---|
| **AUD-07** | **C** | `scripts/smoke-test.ts:77` (dipanggil `deploy/deploy.sh`) | Hardcoded login test `{ email: "svp@birojasa.com", password: "admin123" }`. | Post-deploy script | Gagal di produksi bersih dan menyimpan referensi kredensial demo lama di deploy script. | **Perubahan kode:** Gunakan env/secret opsional untuk smoke login atau uji endpoint auth negatif (`401`) saja secara default. |
| **AUD-08** | **G** | Tabel `biaya_layanan` (7 baris) & `samsat_pricing` (29 baris) di OPDB | Skema tarif dasar layanan & 29 harga mutasi internal default terisi di OPDB bersih (`service_pricing_configs = 0`). | OPDB / Staging / Dev | Klien bisa mengira angka default tersebut tarif resmi SUN89. | **Keputusan bisnis (+ cleanup data jika ditolak):** Konfirmasikan ke klien apakah 7 skema `biaya_layanan` & 29 harga `samsat_pricing` dipakai atau di-reset ke `0` / diisi ulang oleh klien. |
| **AUD-09** | **C** | `server/src/repositories/dbNotificationSettingsRepository.ts:31-43` | Fallback lazy insert `recipient_emails = '["admin@sunbirojasa.com"]'` jika baris `'global'` tidak ada saat `getSettings()`. | Runtime backend | Berpotensi memasukkan alamat email dummy lama jika tabel `notification_settings` terhapus. | **Perubahan kode:** Ganti fallback menjadi `'[]'`. |
| **AUD-10** | **C** | `src/app/components/MessengerHistory.tsx:118-145` | Menelan error `/api/messenger/history` di `.catch()` dan fallback diam-diam ke turunan lokal. | Frontend Browser | Menyembunyikan gangguan API backend dari pengguna. | **Perubahan kode:** Tampilkan pesan error API eksplisit. |
| **AUD-11** | **D** | `src/app/data/orderStore.ts:233-236, 266`, `financeStore.ts:2064`, `FinanceAddPage.tsx:319-321`, `pricingReference.ts:17-52` | Default field form (`"081200000000"`, `"Jakarta Timur"`, `"B 0000 XXX"`, `150000`, harga mutasi statis). | Frontend Store / Form | Mengisi data default semu jika field wajib/tarif tidak tersedia. | **Perubahan kode:** Gunakan validasi eksplisit / `""` / `0` (unconfigured). |
| **AUD-12** | **G** | `server/src/utils/publicPricingEstimator.ts:270-282` | `getBaselineForService()` saat `service_pricing_configs` kosong. | Public API (`POST /api/public/estimate`) | Mengembalikan estimasi harga dasar meski klien belum mengatur tarif wilayah. | **Keputusan bisnis:** Pastikan apakah estimator publik boleh memakai tarif dasar kanonik atau harus mewajibkan `service_pricing_configs`. |
| **AUD-13** | **B / E** | `scripts/start-test-backend.cjs:4, 9` & `tests/biaya-layanan-readonly-header.test.ts:12-13` & `tests/dev-orchestration.test.ts:11-21` | Path DB tes di `server/data/database-functional-test.sqlite`, fallback OPDB read-only, dan assertion hash OPDB lama (`D560674C...`). | CLI / Test standalone | DB tes berada di folder data operasional; `dev-orchestration.test.ts` gagal terhadap OPDB pasca-cleanup. | **Perubahan kode:** Pindahkan `start-test-backend.cjs` ke `os.tmpdir()`, blokir fallback OPDB di test, perbarui/isolasi test hash `dev-orchestration.test.ts`. |
| **AUD-14** | **E** | Direktori `%TEMP%\sun89_*` lama (>25 folder/file) & `portfolio-output/` & `e2e/fixtures/sample_ktp.pdf` & `run-test-isolated.cjs` sweeper | Residu DB sementara QA/debug/rehearsal lama di `%TEMP%`, fixture PDF E2E di workspace, dokumen portofolio pribadi, serta celah sweeper `sun89_test_fixture_base_*`. | Lokal Developer / Workspace | Membebani ruang disk lokal & menyisakan file portofolio/fixture di paket repo. | **Cleanup data + Perubahan kode:** Bersihkan temp `%TEMP%\sun89_*` lama (pertahankan `sun89_dev_sandbox*`, `sun89_manual_staging`, `sun89_staging_backups`), evaluasi hapus `portfolio-output/` dari paket klien, perbaiki cleanup sweeper. |

### Low / Aman & Dipertahankan

| ID | Kat | File / Tabel & Lokasi | Jenis Data | Keterangan |
|---|---|---|---|---|
| **AUD-15** | **D** | `src/app/components/FinanceDateFilter.tsx:67, 77` | `defaultYear = 2025`, bulan Agustus 2025 | Kalender filter periodik membuka tahun 2025 alih-alih tahun berjalan (perubahan kode ringan disarankan). |
| **AUD-16** | **D** | `src/app/components/MasterLayanan.tsx:128, 148` & `FinanceContent.tsx:1593, 1596` & `apiEmployeeProvider.ts:149-163` | Blank grid tanpa empty/error UI (`MasterLayanan`), label `"Supervisor"`/`"spv"`, fallback `EMP-0001` | Perbaikan UX/konsistensi disarankan saat API gagal atau kolom audit lama kosong. |
| **AUD-17** | **A** | `server/src/app.ts:48`, `seedMasterData()`, `stagingInit.ts`, `dev-orchestrator.cjs`, `provision-admin.ts` | Hardened master seed, CLI provisioning, sandbox/staging isolated orchestrator | **Aman & Dipertahankan**. |
| **AUD-18** | **B** | `tests/` (198 file), `scripts/run-test-isolated.cjs`, `e2e/*.spec.ts`, `stagingSyntheticDataset.ts`, `?demoDrafts=1`, `DEFAULT_SERVICES` (Node-only) | Suite verifikasi & data sintetis terisolasi | **Aman khusus test/staging QA** (catatan: hardening sweeper & path screenshot `e2e/data-penjualan-toolbar-ux.spec.ts` / `responsive-regression-audit.spec.ts` bersifat opsional). |
| **AUD-19** | **F** | `services`, `wilayah_administratif`, `samsat_offices`, `harga_dasar_samsat`, `aturan_estimasi`, `estimation_templates`, `master_proses_samsat`, `payment_methods` (`pm-cash`), `role_permissions`, `notification_settings` | Master data resmi & konfigurasi dasar aplikasi | **Wajib Dipertahankan 100%**. |

---

## 10. Rekomendasi Cleanup & Hardening Lanjutan *(Menunggu Persetujuan)*

Urutan tindakan yang direkomendasikan sebelum serah terima final kepada klien:

1. **Perbaikan Kode UI & Fallback Kritis (Prioritas Tinggi):**
   - Hilangkan `PricingStore.seed()` dari runtime browser dan pisahkan `seedMasterData()` agar `samsat_pricing` di-seed dengan `biaya_dasar = 0, is_configured = 0`.
   - Bersihkan data/statistik/aktivitas hardcoded & URL Dicebear di `Profile.tsx` serta label `"v2.4-MOCK"` di `MessengerProfileView.tsx`.
   - Ganti fallback `"admin@sunbirojasa.com"` di `dbNotificationSettingsRepository.ts`, perbaiki `FinanceDateFilter.tsx` ke tahun berjalan, hapus silent fallback di `MessengerHistory.tsx`, dan tambah empty/error state pada `MasterLayanan.tsx`.
2. **Keputusan Bisnis Master Tarif Klien (`AUD-08`, `AUD-12`):**
   - Konfirmasikan dengan owner/klien apakah 7 skema `biaya_layanan` dan 29 tarif `samsat_pricing` di OPDB akan dipertahankan sebagai tarif awal atau dikosongkan/direset ke `0` untuk diinput oleh klien, serta kebijakan fallback `publicPricingEstimator.ts`.
3. **Cleanup Residu Repo & Test Hygiene (Prioritas Tinggi):**
   - Hapus `e2e/.auth-cache.json` dan tambahkan ke `.gitignore`; bersihkan/refactor kredensial hardcoded di `scripts/smoke-test.ts` dan script legacy `scripts/verify_phase*` / `run_seed_phase1.ts` / `reconcile-invoices.ts`.
   - Tambahkan fail-closed OPDB guard di `tests/pricing-persistence-live-verification.test.ts` dan pindahkan `scripts/start-test-backend.cjs` ke `os.tmpdir()`.
   - Tentukan apakah folder `portfolio-output/` dan `e2e/fixtures/sample_ktp.pdf` dikeluarkan dari repositori penyerahan klien.
   - Bersihkan folder temp lama di `%TEMP%\sun89_*` (kecuali `sun89_dev_sandbox`, `sun89_dev_sandbox_backups`, `sun89_manual_staging`, dan `sun89_staging_backups`).

---

## 11. Daftar File, Direktori & Tabel yang Harus Dipertahankan

- **Database & Backup Kritis:**
  - `server/data/database.sqlite` (`OPDB` bersih — `0` user/customer/order)
  - `server/backups/pre-handover-opdb_2026-11-26T02-39-06-609Z/` (backup penuh OPDB + uploads pra-cleanup)
  - `%TEMP%\sun89_staging_backups\pre-cleanup_2026-11-26T02-39-06-609Z\` & `%TEMP%\sun89_dev_sandbox_backups\`
- **Tabel Master Database (Wajib Utuh):**
  - `services` (8), `wilayah_administratif` (514), `samsat_offices` (515), `harga_dasar_samsat` (12), `aturan_estimasi` (7), `estimation_templates` (10), `master_proses_samsat` (15), `payment_methods` (`pm-cash`, 1), `role_permissions` (3), `notification_settings` (`'global'`, `[]`), `schema_migrations` (`1` di OPDB).
- **Kode Hardening Inti & Laporan QA:**
  - `server/src/app.ts`, `server/src/config/env.ts`, `server/src/database/db.ts`, `server/src/database/seed.ts`, `server/src/database/stagingInit.ts`, `server/src/services/adminProvisioningService.ts`, `scripts/provision-admin.ts`, `scripts/seed-demo.ts`, `scripts/dev-orchestrator.cjs`, `scripts/staging-orchestrator.cjs`, `scripts/run-test-isolated.cjs`
  - `docs/qa/SUN89_DATABASE_CLEANUP_HANDOVER_REPORT.md` & `docs/qa/SUN89_COMPREHENSIVE_TEST_DATA_AUDIT.md`

---

## 12. Kesimpulan Kesiapan Project untuk Handover Klien

- **Status Database & Startup Hardening:** **SIAP (`OPDB`, `Staging`, dan `Dev Sandbox` bersih `0` akun/customer/transaksi, `0` auto-seed demo saat boot).**
- **Status Kode Aplikasi & Kebersihan Repo Menyeluruh:** **BELUM SEPENUHNYA BERSIH — PERLU REMEDIASI TERARAH (`READY WITH CONDITIONS`).**  
  Penutupan temuan **`AUD-01`** (`PricingStore.seed()` & `samsat_pricing`), **`AUD-02`** (`Profile.tsx` hardcoded/mock), **`AUD-03`** (`e2e/.auth-cache.json`), **`AUD-04`** (`MessengerProfileView.tsx` `"v2.4-MOCK"`), serta keputusan atas **`AUD-08`** (`biaya_layanan` / `samsat_pricing`) akan membuat aplikasi 100% bebas data dummy/test di UI maupun repo saat diserahkan kepada klien.
