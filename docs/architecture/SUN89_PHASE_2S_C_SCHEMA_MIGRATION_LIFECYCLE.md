# SUN89 PHASE 2S-C — SCHEMA PROVISIONING & MIGRATION LIFECYCLE CONSOLIDATION

**Tanggal:** 2026-12-02  
**Referensi Audit Sebelumnya:** [`docs/architecture/SUN89_PHASE_2S_B_MIGRATION_004_READINESS_AUDIT.md`](file:///d:/Project%20Sun89Biro%20Jasa/Be/sun89-birojasa-be/docs/architecture/SUN89_PHASE_2S_B_MIGRATION_004_READINESS_AUDIT.md)  
**Verdict Teknis:** **`READY FOR OPDB MIGRATION`** *(catatan: Phase 2S-C menentukan kesiapan teknis saja; eksekusi nyata pada OPDB tetap membutuhkan persetujuan operasional terpisah dan backup pre-cutover yang terverifikasi)*

---

## 1. Fresh Preflight

| Item | Nilai Terverifikasi |
| :--- | :--- |
| Git Branch & `HEAD` | `main` (`c9bf7d8c88d6c1e8e62d25b909a2c81a7aba6026`) |
| Perubahan Lokal Dipertahankan | `docs/architecture/SUN89_PHASE_2S_B_MIGRATION_004_READINESS_AUDIT.md` (dipertahankan utuh; tidak menjalankan git write command) |
| OPDB Path | `D:\Project Sun89Biro Jasa\Be\sun89-birojasa-be\server\data\database.sqlite` |
| OPDB Size | `6,688,768` bytes |
| OPDB SHA-256 (Sebelum & Sesudah) | `B489A274ABB0CDE818C9D3D23AA5B04321303909C93AE7D56A03AD534B9E281D` (**IDENTIK — tidak diubah**) |
| WAL / SHM Status | `WAL_LEN = 0` |
| Staging Status | `STAGING_COUNT = 0` (Staging tidak dibuat atau disentuh) |
| Nilai Opsen Regional & Historical Data | Tidak ada perubahan formula, tarif bisnis, status `PENDING_APPROVAL`, order, invoice, payment, maupun historical snapshots |

---

## 2. Arsitektur Sebelum dan Sesudah

### A. Sebelum Phase 2S-C (Temuan Phase 2S-B)
```text
Application Startup (server.ts / app.ts / test harness)
  └─> getDb() -> WAL dulu sebelum busy_timeout (rawan SQLITE_BUSY bila startup paralel!)
  └─> initializeSchema(db)
        ├─> Core DDL + legacy ad-hoc helpers
        └─> ensurePhase2gSsotSchemaAndSeed(db)  [TERSEMBUNYI & CAMPUR-ADUK]
              ├─ CREATE TABLE system_settings & samsat_regional_tax_rules (SUDAH berisi opsen_bbnkb_multiplier!)
              ├─ ALTER TABLE tanpa schema_migrations (`opsen_bbnkb_multiplier`, `services`, `finance_invoices`, `invoice_payments`)
              └─ Backfill + Seed data SSOT sekaligus
  [TERPISAH] 2026-12-02-004-opsen-bbnkb-multiplier.ts (hanya cek tableExists, tidak ikut jalur startup)
```
**Masalah utama:** DDL `opsen_bbnkb_multiplier` dan SSOT terjadi diam-diam pada DB baru tanpa tercatat di `schema_migrations`, sedangkan pada OPDB (pra-2G) tabel target belum diprovisioning sehingga Migration 004 terblokir.

### B. Sesudah Phase 2S-C (Satu Sumber Kebenaran Kanonik)
```text
Application Startup (initDatabase -> initializeSchema)
  │
  ├─ 1. Connection & Lock Hardening (`server/src/database/db.ts`)
  │     └─ PRAGMA busy_timeout = 10000 -> runWithBusyRetry(PRAGMA journal_mode = WAL) -> PRAGMA foreign_keys = ON
  │
  ├─ 2. Core Baseline Schema Provisioning (`server/src/database/schema.ts`)
  │     └─ runWithBusyRetry(...) untuk tabel inti & migrasi legacy pra-SSOT
  │
  ├─ 3. Canonical SSOT Migration Pipeline (`server/src/database/migrations/ssotLifecycle.ts`)
  │     │  └─ Berjalan melalui `migrationFramework.ts#runMigrations` (BEGIN IMMEDIATE + in-TX status re-check + checksum + FK check)
  │     ├─ [order: 20] `2026-11-20-001-phase2g-ssot-foundation` (CREATE system_settings & samsat_regional_tax_rules pra-004 + kolom SSOT services/invoices/payments)
  │     └─ [order: 40] `2026-12-02-004-opsen-bbnkb-multiplier` (ALTER TABLE samsat_regional_tax_rules ADD COLUMN opsen_bbnkb_multiplier REAL DEFAULT NULL)
  │
  ├─ 4. Separated Idempotent Seeding (`seedSsotBaselineData` & `seedMasterData`)
  │     └─ Pure DML (`INSERT OR IGNORE` / backfill kondisional, ZERO DDL)
  │
  └─ 5. Fail-Closed Startup Readiness Validator (`validateStartupSchemaIntegrity`)
        └─ Verifikasi tabel wajib, status APPLIED tanpa FAILED, & definisi kolom -> throw eksplisit jika tidak valid -> Application Ready
```

---

## 3. Migration Lifecycle yang Dipilih

Konsolidasi dilakukan secara **incremental** di atas [`migrationFramework.ts`](file:///d:/Project%20Sun89Biro%20Jasa/Be/sun89-birojasa-be/server/src/database/migrations/migrationFramework.ts) tanpa mengganti konvensi `schema_migrations` yang sudah kompatibel dengan migrasi `2026-11-14-001` sampai `2026-12-02-003`:
1. **Satu Jalur Pencatatan:** Baik startup aplikasi ([`schema.ts`](file:///d:/Project%20Sun89Biro%20Jasa/Be/sun89-birojasa-be/server/src/database/schema.ts)) maupun eksekusi manual/terjadwal [`runOpsenBbnkbMultiplierMigration`](file:///d:/Project%20Sun89Biro%20Jasa/Be/sun89-birojasa-be/server/src/database/migrations/2026-12-02-004-opsen-bbnkb-multiplier.ts) menulis ke tabel `schema_migrations` melalui `runMigrations(...)` dengan kolom kanonik (`id`, `applied_at`, `description`, `version_order`, `name`, `checksum`, `status`, `requires_fk_disabled`, `is_reversible`, `execution_ms`, `error_message`, `rolled_back_at`, `contract_json`).
2. **Database Baru & Lama Menempuh Jalur Identik:** Baik fresh DB, cloned OPDB (pra-2G), DB dengan `system_settings` saja, maupun DB pra-004 semuanya melewati `2026-11-20-001-phase2g-ssot-foundation` -> `2026-12-02-004-opsen-bbnkb-multiplier`.
3. **Proteksi OPDB:** Seluruh pipeline menggunakan [`assertOpenDatabaseIsNotOperational`](file:///d:/Project%20Sun89Biro%20Jasa/Be/sun89-birojasa-be/server/src/database/testing/isolatedDbHarness.ts#L240-L255) agar OPDB tetap gagal-tertutup kecuali caller resmi secara eksplisit memberi otorisasi (`allowOperationalWrite: true`).

---

## 4. Startup Flow & Keamanan Concurrency

1. **Perbaikan Concurrency SQLite di [`db.ts`](file:///d:/Project%20Sun89Biro%20Jasa/Be/sun89-birojasa-be/server/src/database/db.ts):**
   - Menemukan & menutup bug race condition startup paralel: sebelumnya `PRAGMA journal_mode = WAL;` dipanggil *sebelum* `PRAGMA busy_timeout` diset (saat `busy_timeout = 0`), memicu `Error: database is locked` pada startup dua proses paralel.
   - Sekarang `PRAGMA busy_timeout = 10000;` dijalankan **pertama**, diikuti `runWithBusyRetry(..., PRAGMA journal_mode = WAL;)` lalu `PRAGMA foreign_keys = ON;`.
2. **Locking & Re-Check di [`migrationFramework.ts`](file:///d:/Project%20Sun89Biro%20Jasa/Be/sun89-birojasa-be/server/src/database/migrations/migrationFramework.ts):**
   - `ensureMinimumBusyTimeout(targetDb, 10000)` + `runWithBusyRetry` membungkus akuisisi `BEGIN IMMEDIATE`.
   - Saat `!requiresFkDisabled`, `runMigrations` membaca ulang status `schema_migrations` **di dalam `BEGIN IMMEDIATE`** sebelum menjalankan `mig.up()`. Jika proses kompetitor sudah lebih dulu menuntaskan `mig.id` (`status = 'APPLIED'`), proses kedua memverifikasi checksum lalu langsung melakukan skip tanpa eksekusi DDL ganda.
3. **Validasi Startup Fail-Closed ([`validateStartupSchemaIntegrity`](file:///d:/Project%20Sun89Biro%20Jasa/Be/sun89-birojasa-be/server/src/database/migrations/ssotLifecycle.ts)):**
   - Memastikan tidak ada baris `FAILED` di `schema_migrations`, migrasi `2026-11-20-001` & `2026-12-02-004` berstatus `APPLIED`, seluruh tabel wajib tersedia, dan struktur `opsen_bbnkb_multiplier` (`REAL`, nullable, default `NULL`) valid sebelum aplikasi siap melayani request.

---

## 5. Seed Lifecycle

- Semua DDL (`CREATE TABLE`, `CREATE INDEX`, `ALTER TABLE`) dihapus total dari [`dbSystemSettingsRepository.ts`](file:///d:/Project%20Sun89Biro%20Jasa/Be/sun89-birojasa-be/server/src/repositories/dbSystemSettingsRepository.ts).
- Fungsi baru [`seedSsotBaselineData(targetDb)`](file:///d:/Project%20Sun89Biro%20Jasa/Be/sun89-birojasa-be/server/src/repositories/dbSystemSettingsRepository.ts#L371) murni melakukan DML idempoten (`INSERT OR IGNORE` untuk `system_settings` dan 21 kolom baseline `samsat_regional_tax_rules`, serta backfill metadata `services`, `finance_invoices`, `invoice_payments` hanya bila kolom ada). Jika dijalankan pada database kosong tanpa tabel SSOT, fungsi ini tidak menyentuh atau membuat DDL apa pun.
- [`ensurePhase2gSsotSchemaAndSeed(targetDb)`](file:///d:/Project%20Sun89Biro%20Jasa/Be/sun89-birojasa-be/server/src/repositories/dbSystemSettingsRepository.ts) dipertahankan sebagai compatibility façade yang memanggil `runCanonicalSsotMigrations(...)` lalu `seedSsotBaselineData(...)`.
- [`seedMasterData`](file:///d:/Project%20Sun89Biro%20Jasa/Be/sun89-birojasa-be/server/src/database/seed.ts) ikut memanggil `seedSsotBaselineData(activeDb)` secara idempoten.

---

## 6. Perubahan Migration 004 ([`2026-12-02-004-opsen-bbnkb-multiplier.ts`](file:///d:/Project%20Sun89Biro%20Jasa/Be/sun89-birojasa-be/server/src/database/migrations/2026-12-02-004-opsen-bbnkb-multiplier.ts))

1. **Integrasi `MigrationDefinition` (`OPSEN_BBNKB_MULTIPLIER_MIGRATION_DEF`, `order: 40`):** Tercatat penuh melalui `runMigrations` di `schema_migrations`.
2. **Klasifikasi Eksplisit `action` & `schemaState`:**
   - `BLOCKED` (`MISSING_TARGET_TABLE`, `FAILED_MIGRATION_RECORD`): tabel tidak ada atau ada record `FAILED` sebelumnya.
   - `NEEDS_REPAIR` (`MISSING_BASELINE_COLUMNS`, `INVALID_COLUMN_DEFINITION`, `APPLIED_RECORD_MISSING_COLUMN`): tabel ada tetapi kehilangan kolom baseline wajib, tipe/nullability/default `opsen_bbnkb_multiplier` salah (wajib `REAL`, `notnull = 0`, default `NULL`), atau terjadi drift (`APPLIED` tercatat namun kolom hilang). **Tidak pernah melakukan auto-repair destruktif.**
   - `SAFE_TO_MIGRATE` (`READY_TO_ADD_COLUMN`, `SCHEMA_READY_UNTRACKED`): siap menambah kolom atau merekonsiliasi kolom valid eksisting ke `schema_migrations` secara non-destruktif.
   - `ALREADY_APPLIED` (`APPLIED_AND_VALID`): sudah tercatat `APPLIED` dan struktur kolom tervalidasi penuh.
3. **Pelestarian Data:** Kolom baru nullable (`REAL DEFAULT NULL`), nol default persentase bisnis, baris eksisting `approval_status`, `conflict_notes`, `version`, `updated_by`, dan nilai lainnya terjaga 100%.

---

## 7. Rollback & Strategi Recovery

| Mekanisme | Kapan Dipakai | Jaminan & Prosedur |
| :--- | :--- | :--- |
| **1. Backup & Restore Database (Prioritas Utama Produksi)** | Sebelum cutover & bila rollback DDL berisiko/ada dependency atau perubahan kode besar | Checkpoint WAL (`WAL_LEN=0`), salin backup konsisten + hash SHA-256 sebelum cutover; restore file backup utuh bila cutover dibatalkan (`PRAGMA integrity_check = ok`). |
| **2. Rollback Migration (`rollbackOpsenBbnkbMultiplierMigration`)** | Hanya bila nol dependency DB & kode backend kompatibel/diturunkan | [`inspectOpsenBbnkbRollbackSafety`](file:///d:/Project%20Sun89Biro%20Jasa/Be/sun89-birojasa-be/server/src/database/migrations/2026-12-02-004-opsen-bbnkb-multiplier.ts) memeriksa versi SQLite (`>= 3.35.0`), dependent **indexes**, **triggers**, **views**, serta **table constraints** sebelum `ALTER TABLE ... DROP COLUMN`, menandai `status = 'ROLLED_BACK'` di `schema_migrations`, memverifikasi `PRAGMA foreign_key_check = 0` & `PRAGMA integrity_check = ok`, dan mengembalikan `consumerCompatibilityWarning` (couplings ke `dbSystemSettingsRepository.upsertRegionalRule`). |
| **3. Roll-Forward Recovery** | Bila kegagalan terjadi pada transaksi migration (`status = 'FAILED'`) atau saat upgrade pra-2G parsial | Perbaiki akar masalah (atau jalankan prasyarat `2026-11-20-001`), lalu eksekusi `runOpsenBbnkbMultiplierMigration(db, { retryFailedIds: ["2026-12-02-004-opsen-bbnkb-multiplier"] })` untuk menuntaskan migrasi menuju `APPLIED`. |

---

## 8. Test Matrix & Hasil Regresi

### A. Disposable DB Matrix ([`tests/fase2s-c-schema-migration-lifecycle.test.ts`](file:///d:/Project%20Sun89Biro%20Jasa/Be/sun89-birojasa-be/tests/fase2s-c-schema-migration-lifecycle.test.ts))
- **A. Fresh DB:** Pure seed tanpa DDL tersembunyi (PASS), startup #1 (001 -> 004 tercatat dengan checksum + seed `PENDING_APPROVAL` / `NULL`), startup #2 idempoten & menjaga edit SPV (PASS).
- **B. Legacy DB Matrix:** Cloned snapshot OPDB pra-2G (blokir standalone -> upgrade kanonik -> data bisnis `orders`/`finance_invoices`/`invoice_payments`/`payment_methods` identik!), DB dengan `system_settings` saja (PASS), DB pra-004 dengan data kustom (PASS).
- **C. Inconsistent DB Matrix:** Missing baseline cols -> `NEEDS_REPAIR` (PASS), wrong column type `TEXT NOT NULL DEFAULT '0.66'` -> `NEEDS_REPAIR` (PASS), `APPLIED` record tapi kolom hilang -> `NEEDS_REPAIR` + startup fail-closed (PASS), kolom valid tanpa record -> rekonsiliasi non-destruktif `SCHEMA_READY_UNTRACKED` (PASS).
- **D. Kegagalan, Recovery, Rollback Dependencies & Concurrency:** Kegagalan FK mid-TX -> atomic `ROLLBACK` + status `FAILED` memblokir startup -> `retryFailedIds` recovery (PASS), rollback terblokir oleh dependent index/view/trigger & sukses saat bersih + `restoreDatabase` backup pre-004 (PASS), 2 proses OS paralel boot bersamaan terhadap 1 DB file -> exit 0 tanpa `SQLITE_BUSY` & exact 1 record per migrasi (PASS), fail-closed OPDB safety guard (PASS).

### B. Build, Typecheck & 28 Regression Test Suites (Pasca Edit Terakhir)
- `npm run typecheck` (`tsc --noEmit && tsc -p server/tsconfig.json --noEmit`): **PASS (exit 0)**.
- `npm run build` (`vite build && node scripts/build-server.mjs`): **PASS (exit 0)** — `dist/` & `dist-server/server.mjs` (`2.0mb`).
- **28 Isolated Suites (`node scripts/run-test-isolated.cjs ...`): 28 PASS, 0 FAIL, 0 SKIPPED (`174.89s`):**
  1. `fase2s-c-schema-migration-lifecycle.test.ts` (4.68s) — **PASS**
  2. `phase3b-01-db-infrastructure.test.ts` (2.48s) — **PASS**
  3. `phase3b-02-migration-framework.test.ts` (2.39s) — **PASS**
  4. `phase3b-03-schema-inventory.test.ts` (2.73s) — **PASS**
  5. `database-safety-backfill-idempotency.test.ts` (4.03s) — **PASS**
  6. `startup-and-admin-provisioning-hardening.test.ts` (50.48s) — **PASS**
  7. `fase2o-controlled-retirement-dryrun.test.ts` (2.71s) — **PASS**
  8. `fase2s-payment-method-canonicalization.test.ts` (7.20s) — **PASS**
  9. `fase2s-a-opsen-njkb-ssot.test.ts` (3.42s) — **PASS**
  10. `fase2g-ssot-implementation-and-parity.test.ts` (4.29s) — **PASS**
  11. `fase2h-pending-review-and-ssot-completion.test.ts` (3.98s) — **PASS**
  12. `fase2i-ssot-consumer-migration.test.ts` (3.85s) — **PASS**
  13. `fase2k-ssot-gap-closure-and-profit-consolidation.test.ts` (3.46s) — **PASS**
  14. `fase2q-fallback-cleanup-and-ssot-completion.test.ts` (3.95s) — **PASS**
  15. `fase2r-payment-method-and-billing-regression.test.ts` (4.10s) — **PASS**
  16. `phase4b-batch2b-payment-methods-e2e.test.ts` (2.49s) — **PASS**
  17. `formula-builder-and-calculation-integrity.test.ts` (4.70s) — **PASS**
  18. `general-rules-opsen-components-njkb.test.ts` (4.97s) — **PASS**
  19. `opsen-general-rules-and-fixed-rounding.test.ts` (5.20s) — **PASS**
  20. `stage1-general-estimation-integrity.test.ts` (4.97s) — **PASS**
  21. `buat-order-general-cost-integration.test.ts` (3.96s) — **PASS**
  22. `buat-order-unified-pkb-opsen.test.ts` (3.93s) — **PASS**
  23. `tarif-standar-and-settings-integrity.test.ts` (4.02s) — **PASS**
  24. `biaya-layanan-general-rules-estimation.test.ts` (4.96s) — **PASS**
  25. `fase2e-biaya-layanan-alignment.test.ts` (4.14s) — **PASS**
  26. `public-pricing-sync.test.ts` (4.00s) — **PASS**
  27. `public-api.test.ts` (8.80s) — **PASS**
  28. `release-engineering.test.ts` (7.75s) — **PASS**

---

## 9. Daftar File yang Diubah & Ditambahkan

### Ditambahkan
1. [`server/src/database/migrations/2026-11-20-001-phase2g-ssot-foundation.ts`](file:///d:/Project%20Sun89Biro%20Jasa/Be/sun89-birojasa-be/server/src/database/migrations/2026-11-20-001-phase2g-ssot-foundation.ts)
2. [`server/src/database/migrations/ssotLifecycle.ts`](file:///d:/Project%20Sun89Biro%20Jasa/Be/sun89-birojasa-be/server/src/database/migrations/ssotLifecycle.ts)
3. [`tests/fase2s-c-schema-migration-lifecycle.test.ts`](file:///d:/Project%20Sun89Biro%20Jasa/Be/sun89-birojasa-be/tests/fase2s-c-schema-migration-lifecycle.test.ts)
4. [`docs/architecture/SUN89_PHASE_2S_C_SCHEMA_MIGRATION_LIFECYCLE.md`](file:///d:/Project%20Sun89Biro%20Jasa/Be/sun89-birojasa-be/docs/architecture/SUN89_PHASE_2S_C_SCHEMA_MIGRATION_LIFECYCLE.md)

### Diubah
5. [`server/src/database/db.ts`](file:///d:/Project%20Sun89Biro%20Jasa/Be/sun89-birojasa-be/server/src/database/db.ts)
6. [`server/src/database/migrations/migrationFramework.ts`](file:///d:/Project%20Sun89Biro%20Jasa/Be/sun89-birojasa-be/server/src/database/migrations/migrationFramework.ts)
7. [`server/src/database/migrations/2026-12-02-004-opsen-bbnkb-multiplier.ts`](file:///d:/Project%20Sun89Biro%20Jasa/Be/sun89-birojasa-be/server/src/database/migrations/2026-12-02-004-opsen-bbnkb-multiplier.ts)
8. [`server/src/repositories/dbSystemSettingsRepository.ts`](file:///d:/Project%20Sun89Biro%20Jasa/Be/sun89-birojasa-be/server/src/repositories/dbSystemSettingsRepository.ts)
9. [`server/src/database/schema.ts`](file:///d:/Project%20Sun89Biro%20Jasa/Be/sun89-birojasa-be/server/src/database/schema.ts)
10. [`server/src/database/seed.ts`](file:///d:/Project%20Sun89Biro%20Jasa/Be/sun89-birojasa-be/server/src/database/seed.ts)
11. [`tests/fase2s-a-opsen-njkb-ssot.test.ts`](file:///d:/Project%20Sun89Biro%20Jasa/Be/sun89-birojasa-be/tests/fase2s-a-opsen-njkb-ssot.test.ts)

---

## 10. OPDB Hash & Staging Status

- **OPDB Path:** `D:\Project Sun89Biro Jasa\Be\sun89-birojasa-be\server\data\database.sqlite`
- **OPDB SHA-256 Sebelum Audit/Konsolidasi:** `B489A274ABB0CDE818C9D3D23AA5B04321303909C93AE7D56A03AD534B9E281D`
- **OPDB SHA-256 Sesudah Audit/Konsolidasi:** `B489A274ABB0CDE818C9D3D23AA5B04321303909C93AE7D56A03AD534B9E281D` (`WAL_LEN = 0`)
- **Staging Status:** `STAGING_COUNT = 0` (tidak ada Staging DB yang dibuat atau diubah)

---

## 11. Remaining Risks & Catatan Operasional

1. **Rollback vs App Version Coupling:** Kode aplikasi `dbSystemSettingsRepository.upsertRegionalRule` mengakses kolom `opsen_bbnkb_multiplier`. Bila melakukan rollback `DROP COLUMN` setelah cutover, kode backend wajib ikut dikembalikan ke pra-Phase 2S-A (atau gunakan strategi backup & restore penuh).
2. **Legacy Pre-SSOT Ad-Hoc Helpers di `schema.ts`:** Helper lama (`migrateOrdersTable`, `applySchemaMigrations`, `runKasDomainSeparationMigration`, dll) berada di luar lingkup Phase 2G/004 dan tidak diubah untuk menjaga stabilitas Phase 2A–2S; tetap dilindungi `runWithBusyRetry` dan kontrak historis.
3. **Eksekusi OPDB Butuh Persetujuan Terpisah:** Pada jadwal cutover OPDB yang disetujui nanti, jalankan `runCanonicalSsotMigrations(opdb, { allowOperationalWrite: true })` (atau startup server terotorisasi dengan backup offline `WAL_LEN = 0` terlebih dahulu) sehingga `2026-11-20-001` dan `2026-12-02-004` berjalan berurutan secara resmi.

---

## 12. Verdict Akhir

**`READY FOR OPDB MIGRATION`**
