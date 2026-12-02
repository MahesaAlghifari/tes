# SUN89 PHASE 2S-B — MIGRATION 004 READINESS AUDIT

**Tanggal:** 2026-12-02  
**Target Audit:** [`server/src/database/migrations/2026-12-02-004-opsen-bbnkb-multiplier.ts`](file:///d:/Project%20Sun89Biro%20Jasa/Be/sun89-birojasa-be/server/src/database/migrations/2026-12-02-004-opsen-bbnkb-multiplier.ts) (`OPSEN_BBNKB_MULTIPLIER_MIGRATION_ID = "2026-12-02-004-opsen-bbnkb-multiplier"`)  
**Mode Audit:** Strictly READ-ONLY terhadap OPDB & Staging (pengujian dilakukan murni pada salinan/database disposable di `os.tmpdir()`)

---

## KEPUTUSAN AKHIR (FINAL VERDICT)

**`READY WITH CONDITIONS`**

Migrasi `2026-12-02-004-opsen-bbnkb-multiplier.ts` aman secara logika DDL, bersifat transaksional (`BEGIN IMMEDIATE ... COMMIT / ROLLBACK`), idempoten, fail-closed terhadap OPDB tanpa `{ allowOperationalWrite: true }`, mempertahankan seluruh nilai baris/approval status/indeks/foreign key, serta terverifikasi lulus pada seluruh suite uji terisolasi.  
Namun **tidak dapat dijalankan begitu saja (standalone) terhadap snapshot OPDB saat ini** sebelum prasyarat inisialisasi tabel SSOT Phase 2G dipenuhi dan syarat koordinasi rollback aplikasi dipatuhi.

---

## 1. Fresh Preflight State (Sebelum & Sesudah Audit)

| Item | Nilai Terverifikasi |
| :--- | :--- |
| Git Branch & `HEAD` | `main` (`c9bf7d8c88d6c1e8e62d25b909a2c81a7aba6026`) |
| Git Status Awal | Clean (tidak ada modified/untracked file sebelum pembuatan laporan ini) |
| OPDB Path | `D:\Project Sun89Biro Jasa\Be\sun89-birojasa-be\server\data\database.sqlite` |
| OPDB Size | `6,688,768` bytes |
| OPDB SHA-256 (Awal & Akhir) | `B489A274ABB0CDE818C9D3D23AA5B04321303909C93AE7D56A03AD534B9E281D` (**IDENTIK — 0 byte berubah**) |
| WAL / SHM Status | `WAL_LEN = 0`, `SHM_LEN = 32768` |
| Staging Database | `STAGING_COUNT = 0` (tidak ada database Staging) |
| Runtime SQLite Version | `3.50.4` |
| Proses Node Aktif | `npm run dev:all` (`scripts/dev-orchestrator.cjs`) berjalan pada database sandbox terisolasi di `%TEMP%\sun89_dev_sandbox\isolated_database.sqlite` (tidak mengakses OPDB) |
| `schema_migrations` di OPDB (5 baris) | `2026-11-14-001-admin-stage4-parity-rbac`, `2026-11-19-001-order-cost-revisions`, `2026-12-02-001-legacy-tables-retirement`, `2026-12-02-002-dummy-mutasi-retirement`, `2026-12-02-003-canonical-pm-cash-tunai` |
| Keberadaan Tabel Target di OPDB | `samsat_regional_tax_rules`: **TIDAK ADA** (`false`), `system_settings`: **TIDAK ADA** (`false`) |

### Inventaris File Migrasi (`server/src/database/migrations/`)
`001_add_nopol_clean_functional_index.sql`, `2026-11-11-001-kas-domain-separation.ts`, `2026-11-12-001-invoice-order-unique.ts`, `2026-11-14-001-admin-stage4-parity-rbac.ts`, `2026-11-15-001-normalize-svp-role-to-administrator.ts`, `2026-11-19-001-order-cost-revisions.ts`, `2026-12-01-001-fase2d-opdb-ssot-cleanup.ts`, `2026-12-02-001-legacy-tables-retirement.ts`, `2026-12-02-002-dummy-mutasi-retirement.ts`, `2026-12-02-003-canonical-pm-cash-tunai.ts`, `2026-12-02-004-opsen-bbnkb-multiplier.ts`, `migrationFramework.ts`, `phase3bContracts.ts`, `README.md`, `runSvpRoleMigrationCli.ts`.

---

## 2. Audit Isi & Arsitektur Migration 004

### A. Implementasi [`2026-12-02-004-opsen-bbnkb-multiplier.ts`](file:///d:/Project%20Sun89Biro%20Jasa/Be/sun89-birojasa-be/server/src/database/migrations/2026-12-02-004-opsen-bbnkb-multiplier.ts)
- **Safety Guard (`L106-110`, `L206-208`):** Memanggil [`assertOpenDatabaseIsNotOperational`](file:///d:/Project%20Sun89Biro%20Jasa/Be/sun89-birojasa-be/server/src/database/testing/isolatedDbHarness.ts#L240-L255) untuk menolak setiap penulisan ke OPDB (`server/data/database.sqlite`) kecuali caller secara eksplisit mengirim `{ allowOperationalWrite: true }`. Mode `dryRun: true` bebas dari mutasi.
- **Precondition Check (`L66-99`):** `planOpsenBbnkbMultiplierMigration` mengecek keberadaan `samsat_regional_tax_rules`, entri `schema_migrations`, kolom `opsen_bbnkb_multiplier`, dan `rowCountBefore`.
- **Eksekusi DDL & Transaksi (`L150-181`):** Menggunakan `BEGIN IMMEDIATE ... COMMIT / ROLLBACK`, memastikan tabel `schema_migrations`, menjalankan `ALTER TABLE samsat_regional_tax_rules ADD COLUMN opsen_bbnkb_multiplier REAL DEFAULT NULL;` hanya jika kolom belum ada (`!hasColumn`), lalu mencatat ke `schema_migrations` (`INSERT OR IGNORE`) dan memvalidasi `PRAGMA foreign_key_check` sebelum `COMMIT`.
- **Post-Check (`L183-199`):** Mengecek `PRAGMA integrity_check(1)`, `hasColumnAfter`, `rowCountAfter`, dan `foreignKeyViolationsAfter`.
- **Idempotency Fast-Path (`L134-147`):** Jika `alreadyAppliedInMigrations && hasColumnBefore`, langsung mengembalikan `applied: false, alreadyApplied: true` tanpa DDL.
- **Rollback (`L202-237`):** `rollbackOpsenBbnkbMultiplierMigration` menjalankan `BEGIN IMMEDIATE`, `ALTER TABLE samsat_regional_tax_rules DROP COLUMN opsen_bbnkb_multiplier;` (jika kolom ada), menghapus entri `schema_migrations`, dan `COMMIT` (atau `ROLLBACK` pada error).

### B. Registrasi Framework & Inisialisasi Runtime
- **Standalone Phase 2 Runner (bukan `migrationFramework.ts`):** `2026-12-02-004` mengikuti pola migrasi Phase 2P/2S (`2026-12-02-001` s.d. `003`) menggunakan tabel `schema_migrations(id, applied_at, description)` secara langsung dan **tidak terdaftar** pada [`migrationFramework.ts`](file:///d:/Project%20Sun89Biro%20Jasa/Be/sun89-birojasa-be/server/src/database/migrations/migrationFramework.ts) maupun [`phase3bContracts.ts`](file:///d:/Project%20Sun89Biro%20Jasa/Be/sun89-birojasa-be/server/src/database/migrations/phase3bContracts.ts).
- **Startup Schema Sync ([`app.ts:45`](file:///d:/Project%20Sun89Biro%20Jasa/Be/sun89-birojasa-be/server/src/app.ts#L45) -> [`schema.ts:1015`](file:///d:/Project%20Sun89Biro%20Jasa/Be/sun89-birojasa-be/server/src/database/schema.ts#L1015) -> [`dbSystemSettingsRepository.ts:358-411`](file:///d:/Project%20Sun89Biro%20Jasa/Be/sun89-birojasa-be/server/src/repositories/dbSystemSettingsRepository.ts#L358-L411)):** `ensurePhase2gSsotSchemaAndSeed(targetDb)` membuat tabel `samsat_regional_tax_rules` yang **sudah menyertakan** kolom `opsen_bbnkb_multiplier REAL DEFAULT NULL` sekaligus menjalankan `if (!hasColumn(..., "opsen_bbnkb_multiplier")) ALTER TABLE ...` tanpa menulis entri `2026-12-02-004` ke `schema_migrations`.

---

## 3. Daftar Temuan & Analisis Risiko

| ID | Level | Lokasi | Temuan | Rekomendasi / Kondisi |
| :--- | :--- | :--- | :--- | :--- |
| **F-01** | **HIGH (Blocker Standalone)** | OPDB `server/data/database.sqlite` & [`2026-12-02-004-opsen-bbnkb-multiplier.ts:68-71`](file:///d:/Project%20Sun89Biro%20Jasa/Be/sun89-birojasa-be/server/src/database/migrations/2026-12-02-004-opsen-bbnkb-multiplier.ts#L68-L71) | OPDB saat ini belum memiliki tabel `samsat_regional_tax_rules` dan `system_settings`. Menjalankan Migration 004 langsung pada snapshot OPDB saat ini gagal dengan error: `Tabel samsat_regional_tax_rules tidak ditemukan pada database target.` | Jalankan `ensurePhase2gSsotSchemaAndSeed(opdb)` / `initializeSchema(opdb)` terlebih dahulu (dengan backup OPDB terverifikasi), baru jalankan Migration 004 untuk pencatatan `schema_migrations` secara resmi. |
| **F-02** | **MEDIUM (Rollback Coupling & Schema Drift)** | [`dbSystemSettingsRepository.ts:409-411, 865`](file:///d:/Project%20Sun89Biro%20Jasa/Be/sun89-birojasa-be/server/src/repositories/dbSystemSettingsRepository.ts#L409-L411) & [`2026-12-02-004-opsen-bbnkb-multiplier.ts:216`](file:///d:/Project%20Sun89Biro%20Jasa/Be/sun89-birojasa-be/server/src/database/migrations/2026-12-02-004-opsen-bbnkb-multiplier.ts#L216) | 1) Jika `rollbackOpsenBbnkbMultiplierMigration` dijalankan (`DROP COLUMN opsen_bbnkb_multiplier`) sementara kode backend masih di versi Phase 2S-A, `upsertRegionalRule` (`PUT /api/settings/ssot/regional-rules/:id`) gagal dengan `SqliteError: no such column: opsen_bbnkb_multiplier`.<br>2) Saat server restart, `ensurePhase2gSsotSchemaAndSeed` di `initializeSchema` otomatis menambahkan kembali kolom `opsen_bbnkb_multiplier` tanpa mencatatnya ke `schema_migrations`. | Jangan menjalankan rollback `DROP COLUMN` secara terpisah di produksi tanpa mengembalikan kode backend ke sebelum Phase 2S-A terlebih dahulu (atau gunakan backup pre-migrasi sebagai prosedur rollback operasional). |
| **F-03** | **LOW** | [`2026-12-02-004-opsen-bbnkb-multiplier.ts:68-71`](file:///d:/Project%20Sun89Biro%20Jasa/Be/sun89-birojasa-be/server/src/database/migrations/2026-12-02-004-opsen-bbnkb-multiplier.ts#L68-L71) | `planOpsenBbnkbMultiplierMigration` hanya memeriksa `tableExists("samsat_regional_tax_rules")` tanpa memverifikasi kolom baseline lain (`opsen_pkb_multiplier`, `approval_status`, `conflict_notes`). Pada database dengan struktur tabel keliru bernama sama, `safeToProceed` bernilai `true`. | Untuk pengerjaan hardening lanjutan, tambahkan validasi kolom baseline inti `samsat_regional_tax_rules` pada `planOpsenBbnkbMultiplierMigration`. |
| **F-04** | **LOW** | [`2026-12-02-004-opsen-bbnkb-multiplier.ts:202-237`](file:///d:/Project%20Sun89Biro%20Jasa/Be/sun89-birojasa-be/server/src/database/migrations/2026-12-02-004-opsen-bbnkb-multiplier.ts#L202-L237) | `rollbackOpsenBbnkbMultiplierMigration` memakai `ALTER TABLE ... DROP COLUMN` (butuh SQLite `>= 3.35.0`, runtime terverifikasi `3.50.4`), tidak menjalankan `PRAGMA foreign_key_check` / `PRAGMA integrity_check` pasca-rollback, dan akan gagal bila ada index/view/trigger baru yang mereferensikan `opsen_bbnkb_multiplier` (tertangkap aman dengan `ROLLBACK`). | Pastikan tidak membuat index/view/trigger pada kolom `opsen_bbnkb_multiplier` tanpa menangani penghapusannya sebelum `DROP COLUMN`, dan tambahkan `PRAGMA foreign_key_check` & `integrity_check` bila dilakukan revisi rollback. |
| **F-05** | **INFO (Arsitektur)** | [`migrationFramework.ts`](file:///d:/Project%20Sun89Biro%20Jasa/Be/sun89-birojasa-be/server/src/database/migrations/migrationFramework.ts) | Migration 004 belum diadaptasi menjadi `MigrationDefinition` pada Phase 3B Migration Framework. | Eksekusi OPDB di masa depan harus memanggil `runOpsenBbnkbMultiplierMigration(opdb, { allowOperationalWrite: true })` secara eksplisit setelah backup dan preflight. |

---

## 4. Hasil Pengujian Database Terisolasi (Disposable DB — Non-OPDB)

Seluruh skenario berikut dieksekusi pada salinan/database sementara di `%TEMP%`, dan **hash OPDB tetap identik sebelum dan sesudah pengujian**:

1. **Scenario 1 — Salinan Eksak OPDB (`server/data/database.sqlite` clone):**
   - `hasRegionalTable = false`, `hasSystemSettings = false`, `schema_migrations` = 5 baris.
   - `planOpsenBbnkbMultiplierMigration` -> `safeToProceed = false`, `blockingIssues = ["Tabel samsat_regional_tax_rules tidak ditemukan pada database target."]`.
   - `runOpsenBbnkbMultiplierMigration` -> melempar error blokir; `rollbackOpsenBbnkbMultiplierMigration` -> `{ rolledBack: false, hasColumnAfter: false }`; `PRAGMA integrity_check = ok`.
2. **Scenario 2 — Salinan OPDB dengan `samsat_regional_tax_rules` Pra-004 (tanpa kolom `opsen_bbnkb_multiplier`, berisi 4 baris termasuk aturan `PENDING_APPROVAL` & `APPROVED` kustom):**
   - `dryRun: true` -> `applied = false`, `hasColumnAfter = false`, tidak memutasi schema/data.
   - `up #1` -> `applied = true`, `columnAdded = true`, `hasColumnAfter = true`, `foreignKeyViolationsAfter = 0`, `integrityCheckOk = true`. Seluruh baris lama **100% identik**, kolom baru seluruhnya `NULL`, status approval tidak berubah.
   - `up #2` (Idempotency) -> `applied = false`, `alreadyApplied = true`, `columnAdded = false`, tanpa duplikasi di `schema_migrations`.
   - `rollback` -> `rolledBack = true`, `hasColumnAfter = false`, entri `schema_migrations` terhapus, indeks (`idx_regional_rules_prov`, `idx_regional_rules_samsat`) tetap utuh, `rowsExactMatchPre004AfterRollback = true`, `fkViolationsAfterRollback = 0`, `integrityAfterRollback = ok`.
   - Cek kompatibilitas consumer pasca-rollback -> `UPDATE ... SET opsen_bbnkb_multiplier = ?` gagal dengan `no such column: opsen_bbnkb_multiplier` (terkonfirmasi sebagai Condition F-02).
3. **Scenario 3 — Salinan OPDB setelah `initializeSchema()` (kolom `opsen_bbnkb_multiplier` sudah ada dari `ensurePhase2gSsotSchemaAndSeed`, entri `schema_migrations` 004 belum ada):**
   - `planBefore`: `hasColumnBefore = true`, `alreadyAppliedInMigrations = false`, `safeToProceed = true`.
   - `up #1`: `applied = true`, `columnAdded = false` (tidak error `duplicate column name`), mencatat entri `2026-12-02-004-opsen-bbnkb-multiplier` di `schema_migrations`, `integrity = ok`.
   - `up #2`: `applied = false`, `alreadyApplied = true`.
4. **Scenario 4 — Struktur Tabel Malformed (`samsat_regional_tax_rules(id, unexpected_col)`):**
   - `plan` menghasilkan `safeToProceed = true` karena hanya mengecek `tableExists` (dicatat sebagai Temuan F-03).
5. **Scenario 5 — Atomisitas TX & Dependent Index saat Rollback:**
   - Saat ada FK violation di TX `up`, `ROLLBACK` membatalkan seluruh perubahan (`hasColAfterAbort = false`, `hasMigAfterAbort = null`).
   - Saat ada index `idx_dep_bbnkb` pada `opsen_bbnkb_multiplier`, `rollback` gagal bersih via `ROLLBACK` tanpa menghapus baris `schema_migrations` secara parsial (`migStillExistsAfterRbFail = true`, `colStillExistsAfterRbFail = true`).

---

## 5. Audit Kompatibilitas Consumer Aplikasi

1. **Baca (`SELECT *` via [`mapRegionalRuleRow`](file:///d:/Project%20Sun89Biro%20Jasa/Be/sun89-birojasa-be/server/src/repositories/dbSystemSettingsRepository.ts#L598-L639)):** Mengembalikan `null` bila kolom bernilai `NULL` maupun `undefined` (aman jika tabel pra-004).
2. **Tulis ([`upsertRegionalRule`](file:///d:/Project%20Sun89Biro%20Jasa/Be/sun89-birojasa-be/server/src/repositories/dbSystemSettingsRepository.ts#L827-L900) & [`systemSettingsController.ts:192-254`](file:///d:/Project%20Sun89Biro%20Jasa/Be/sun89-birojasa-be/server/src/controllers/systemSettingsController.ts#L192-L254)):** Menulis ke kolom `opsen_bbnkb_multiplier` dengan validasi range `[0, 1]`. Membutuhkan kolom tersedia (aman selama `ensurePhase2gSsotSchemaAndSeed` atau Migration 004 sudah aktif).
3. **Engine, Formula Builder, Public Estimator & UI ([`estimationEngine.ts:578-592`](file:///d:/Project%20Sun89Biro%20Jasa/Be/sun89-birojasa-be/src/domain/estimation/estimationEngine.ts#L578-L592), [`formulaBuilder.ts:829-835`](file:///d:/Project%20Sun89Biro%20Jasa/Be/sun89-birojasa-be/src/domain/estimation/formulaBuilder.ts#L829-L835), [`publicPricingEstimator.ts:448-495`](file:///d:/Project%20Sun89Biro%20Jasa/Be/sun89-birojasa-be/server/src/utils/publicPricingEstimator.ts#L448-L495), [`WorkspaceCategoryPanels.tsx:257-270`](file:///d:/Project%20Sun89Biro%20Jasa/Be/sun89-birojasa-be/src/app/components/estimation/WorkspaceCategoryPanels.tsx#L257-L270)):** Menangani `null | undefined` secara aman sebagai belum dikonfigurasi / Rp0 saat `BBN_POKOK = 0`.
4. **Historical Snapshots & Transaksi:** Tidak ada migrasi yang mengubah `orders`, `finance_invoices`, `invoice_payments`, atau `service_pricing_configs`.

---

## 6. Hasil Verifikasi Build, Typecheck & Regression Suite Terisolasi

1. `npm run typecheck` (`tsc --noEmit && tsc -p server/tsconfig.json --noEmit`): **PASS (exit 0)**
2. `npm run build` (`vite build && node scripts/build-server.mjs`): **PASS (exit 0)** — `dist/` & `dist-server/server.mjs` (`2.0mb`).
3. **18 Test Suite Terisolasi (`node scripts/run-test-isolated.cjs ...`):** **18 PASS / 0 FAIL / 0 SKIPPED** (`142.78s`):
   - `fase2s-a-opsen-njkb-ssot.test.ts` (5.45s) — PASS
   - `phase3b-02-migration-framework.test.ts` (3.77s) — PASS
   - `formula-builder-and-calculation-integrity.test.ts` (7.53s) — PASS
   - `general-rules-opsen-components-njkb.test.ts` (7.70s) — PASS
   - `opsen-general-rules-and-fixed-rounding.test.ts` (8.48s) — PASS
   - `stage1-general-estimation-integrity.test.ts` (8.05s) — PASS
   - `buat-order-general-cost-integration.test.ts` (8.20s) — PASS
   - `buat-order-unified-pkb-opsen.test.ts` (6.51s) — PASS
   - `tarif-standar-and-settings-integrity.test.ts` (6.76s) — PASS
   - `biaya-layanan-general-rules-estimation.test.ts` (7.94s) — PASS
   - `fase2e-biaya-layanan-alignment.test.ts` (6.49s) — PASS
   - `fase2g-ssot-implementation-and-parity.test.ts` (6.46s) — PASS
   - `fase2h-pending-review-and-ssot-completion.test.ts` (6.52s) — PASS
   - `fase2i-ssot-consumer-migration.test.ts` (6.33s) — PASS
   - `fase2k-ssot-gap-closure-and-profit-consolidation.test.ts` (5.62s) — PASS
   - `public-pricing-sync.test.ts` (6.05s) — PASS
   - `database-safety-backfill-idempotency.test.ts` (7.02s) — PASS
   - `fase2s-payment-method-canonicalization.test.ts` (14.46s) — PASS

---

## 7. Kondisi Wajib Sebelum Eksekusi OPDB di Jadwal Cutover Nanti

1. **Backup Offline & Hash Baseline:** Buat salinan backup konsisten OPDB (`WAL_LEN = 0`, tidak ada writer aktif) sebelum cutover.
2. **Provisioning Prasyarat Phase 2G SSOT:** Jalankan inisialisasi schema SSOT (`ensurePhase2gSsotSchemaAndSeed(opdb)` / `initializeSchema(opdb)`) terlebih dahulu pada jadwal maintenance yang disetujui sehingga `samsat_regional_tax_rules` & `system_settings` terbentuk di OPDB.
3. **Eksekusi Terkontrol Migration 004:** Jalankan `runOpsenBbnkbMultiplierMigration(opdb, { dryRun: true })`, verifikasi `safeToProceed === true`, lalu jalankan dengan `{ allowOperationalWrite: true }` untuk memastikan `schema_migrations` mencatat `2026-12-02-004-opsen-bbnkb-multiplier` dan `integrityCheckOk === true`.
4. **Kebijakan Rollback Terkoordinasi:** Jika diperlukan rollback pasca-cutover, pulihkan backup pra-cutover atau pastikan kode backend diturunkan sebelum memanggil `rollbackOpsenBbnkbMultiplierMigration`.
5. **Post-Cutover Gate:** Tetap pertahankan seluruh aturan wilayah pada status `PENDING_APPROVAL` dan `opsen_bbnkb_multiplier = NULL` sampai pemilik sistem menyetujui nilai resmi per wilayah.
