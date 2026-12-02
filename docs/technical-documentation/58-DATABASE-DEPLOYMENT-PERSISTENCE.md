# 58 — Database Deployment & Persistence

> **Fase Dokumentasi:** Phase H — Deployment & Environment Architecture  
> **Cakupan:** Model persistensi SQLite (`node:sqlite` `DatabaseSync`), pengaturan `PRAGMA`, tiga lapisan *safety guard* database, eksekusi migrasi otomatis vs manual vs *unwired*, perilaku *seeding* di lingkungan produksi, serta mekanisme *graceful shutdown* dan *WAL checkpoint*.  
> **Catatan Kepatuhan:** Disusun murni dari inspeksi statis `server/src/database/`, `scripts/`, dan dokumentasi operasional; tidak ada eksekusi query atau akses terhadap file `.sqlite` aktual.

---

## 1. Model Deployment & Persistensi SQLite (`server/src/database/db.ts`)

Sistem Admin SUN89 menggunakan **SQLite lokal tertanam (*embedded file-based RDBMS*)** melalui modul bawaan Node.js 22 `node:sqlite` (`DatabaseSync`) pada [`server/src/database/db.ts`](file:///d:/Project%20Sun89Biro%20Jasa/Be/sun89-birojasa-be/server/src/database/db.ts#L148-L230). Arsitektur ini mengikat database pada node tunggal (*single-writer host*):

```mermaid
flowchart TB
    ServerBoot["server/src/server.ts"] -->|"1. initDatabase(runSchema: true, allowOperationalWrite: true)"| GetDb["getDb() Connection Factory"]
    GetDb --> Guards["Safety Guards 0..2 (Staging, Test, Operational Write)"]
    Guards -->|"Lolos"| SqliteOpen["new DatabaseSync(CONFIG.DB_PATH)"]
    SqliteOpen --> Pragmas["PRAGMA journal_mode=WAL; foreign_keys=ON; busy_timeout=5000"]
    Pragmas --> AutoSchema["initializeSchema() (~22 fungsi DDL & migrasi inline)"]
    AutoSchema --> SeedProd["createApp(): seedDatabase() (tanpa syarat di prod)"]
    SeedProd --> TxMgr["runInTransaction(): BEGIN IMMEDIATE + SAVEPOINT"]
    TxMgr --> DiskFiles["Files di Disk: database.sqlite, database.sqlite-wal, database.sqlite-shm"]
```

### 1.1 Konfigurasi *PRAGMA* & Celah Persistensi (`db.ts:189-191`)
Setiap koneksi tulis dibuka dengan tiga *PRAGMA*:
1. `PRAGMA journal_mode = WAL;` — Mengaktifkan *Write-Ahead Logging* untuk pembacaan konkuren non-blocking dan penulisan terurut.
2. `PRAGMA foreign_keys = ON;` — Mengaktifkan penegakan integritas referensial antar-tabel yang memiliki FK eksplisit.
3. `PRAGMA busy_timeout = 5000;` — Memberikan jendela tunggu hingga 5.000 ms saat terjadi kontensi kunci tulis (`SQLITE_BUSY`).

**Temuan Persistensi Penting (`DEP-DISC-13`):**
- **`PRAGMA synchronous` tidak dikonfigurasi secara eksplisit** di `db.ts` (sehingga bergantung pada default build SQLite `FULL`/`NORMAL` di lingkungan target).
- **Ketiadaan `PRAGMA wal_checkpoint(TRUNCATE)` saat *shutdown*:** `closeDb()` di [`db.ts`](file:///d:/Project%20Sun89Biro%20Jasa/Be/sun89-birojasa-be/server/src/database/db.ts#L380-L390) hanya memanggil `_db.close()`. Selain itu, [`docs/production-runbook.md`](file:///d:/Project%20Sun89Biro%20Jasa/Be/sun89-birojasa-be/docs/production-runbook.md#L103) mengeklaim bahwa `closeDb()` *"flushing WAL buffers to disk"*, namun `server.ts:37` menggunakan timeout paksa 10 detik (`10000` ms) yang identik dengan `TimeoutStopSec=10` pada [`deploy/admin-sun89.service`](file:///d:/Project%20Sun89Biro%20Jasa/Be/sun89-birojasa-be/deploy/admin-sun89.service#L15), sehingga tidak ada margin waktu sebelum `SIGKILL` jika *HTTP server closing* memakan waktu.

### 1.2 Proteksi Koneksi & *Safety Guards* (`db.ts:120-180`)
`getDb()` memblokir akses tulis yang tidak sah dengan tiga penjaga berurutan:
- **Safety Guard 0 (Staging Isolation, `db.ts:157-159`):** Jika `SUN89_STAGING_MODE === "1"`, memanggil `assertSafeStagingDbPath(targetPath)` untuk menolak `:memory:`, URI `file:`, dan lokasi di dalam `server/{data,uploads,backups}`.
- **Safety Guard 1 (Test Isolation, `db.ts:162-172`):** Jika `NODE_ENV === "test"`, `SUN89_TEST_ISOLATED === "1"`, atau argumen proses mengandung `--test`, melarang keras pembukaan DB operasional `<PROJECT_ROOT>/server/data/database.sqlite`.
- **Safety Guard 2 (Operational Write Guard, `db.ts:120-128, 175-179`):** Penulisan ke DB operasional default (`getOperationalDbPath()`) ditolak kecuali memenuhi salah satu dari: `initDatabase({ allowOperationalWrite: true })`, `ALLOW_OPERATIONAL_WRITE === "true"`, atau `SUN89_SERVER_RUNNING === "true"`.
- **Inspeksi Baca-Saja (`getReadOnlyDb()`, `db.ts:201-207`):** Membuka `new DatabaseSync(targetPath, { readOnly: true })` untuk skrip audit/DR agar tidak mengubah file WAL atau header SQLite.

---

## 2. Siklus Startup, Migrasi Skema & Risiko Seeding Produksi

Sistem Admin SUN89 tidak memakai satu *migration engine* tunggal, melainkan kombinasi **auto-DDL startup (`schema.ts`)**, **skrip migrasi CLI manual (`server/src/database/migrations/`)**, dan **kerangka kerja migrasi *unwired* (`migrationFramework.ts`)**:

```mermaid
flowchart TD
    Boot["Startup (server.ts / createApp)"] --> InitDB["initDatabase(runSchema: true)"]
    InitDB --> SchemaFile["schema.ts: initializeSchema(db)"]
    SchemaFile --> InlineMigrations["Eksekusi ~22 fungsi inline DDL & ALTER/backfill"]
    InlineMigrations --> SeedCall["createApp(): seedDatabase() tanpa filter NODE_ENV"]
    SeedCall --> UserCheck{"SELECT COUNT(*) FROM users == 0?"}
    UserCheck -->|"Ya (Fresh DB)"| CreateUsers["Buat 6 akun default (password acak di prod + console.warn)"]
    UserCheck -->|"Tidak"| SamsatCheck{"SELECT COUNT(*) FROM samsat_offices < 514?"}
    SamsatCheck -->|"Ya"| OverwriteSamsat["INSERT OR REPLACE 514 baris samsat_offices"]

    ManualPath["CLI Manual (Terpisah dari Boot)"] --> Mig112["apply-operational-migrations.ts (2026-11-12-001)"]
    ManualPath --> Mig115["runSvpRoleMigrationCli.ts (2026-11-15-001)"]
    Unwired["Dead/Unwired Code"] -.-> MigFw["migrationFramework.ts (schema_migrations table, tidak dipanggil)"]
    Unwired -.-> Sql001["001_add_nopol_clean_functional_index.sql (proposal belum terpasang)"]
```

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
Skrip [`scripts/backup.ts`](file:///d:/Project%20Sun89Biro%20Jasa/Be/sun89-birojasa-be/scripts/backup.ts) mengimpor `db` secara langsung melalui [`server/src/utils/backupRestore.ts`](file:///d:/Project%20Sun89Biro%20Jasa/Be/sun89-birojasa-be/server/src/utils/backupRestore.ts#L14) dan mengeksekusi `VACUUM INTO` tanpa mengatur `ALLOW_OPERATIONAL_WRITE=true` maupun memanggil `initDatabase({ allowOperationalWrite: true })`.
- **Dampak:** Jika `DB_PATH` mengarah ke lokasi standar `/opt/admin-sun89/shared/data/database.sqlite` (di luar `<PROJECT_ROOT>/server/data/`), `getDb()` tidak terhalang Safety Guard 2. Namun jika dijalankan terhadap lokasi default pengembangan `<PROJECT_ROOT>/server/data/database.sqlite` tanpa `ALLOW_OPERATIONAL_WRITE=true`, `scripts/backup.ts` akan gagal ditolak oleh `FATAL DATABASE SAFETY GUARD`.
- Selain itu, [`deploy/backup-offsite.sh`](file:///d:/Project%20Sun89Biro%20Jasa/Be/sun89-birojasa-be/deploy/backup-offsite.sh#L22) memanggil `scripts/backup.ts` tanpa memuat `/opt/admin-sun89/shared/.env` (`DEP-DISC-10`), sehingga `CONFIG.DB_PATH` akan jatuh ke lokasi default `<PROJECT_ROOT>/server/data/database.sqlite` bila `.env` tidak ada di `current/`, yang pada gilirannya memicu penolakan *Operational Write Guard*.

---

## 3. Batasan Skalabilitas & Kapasitas yang Teramati vs Tidak Terverifikasi

1. **Terkonfirmasi dari Kode:** `db.ts` membuka satu singleton `_db`, mengandalkan `BEGIN IMMEDIATE` sinkron (`runInTransaction`), dan menggunakan berkas disk lokal tunggal. Arsitektur ini **tidak mendukung** skema multi-server horizontal (beberapa kontainer/VPS berbagi satu DB).
2. **Tidak Terverifikasi (`INFRA-UNK-09`):** Ukuran aktual `database.sqlite`, ukuran pertumbuhan file `-wal`, IOPS disk host produksi, dan frekuensi transaksi harian pada lingkungan terpasang tidak dapat diverifikasi dari repositori.
