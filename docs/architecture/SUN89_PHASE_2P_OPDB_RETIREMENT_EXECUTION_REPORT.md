# SUN89 PHASE 2P — APPROVED OPDB LEGACY & DUMMY DATA RETIREMENT EXECUTION REPORT

**Tanggal Eksekusi:** 2026-12-01  
**Branch / HEAD:** `main` (`2e469d6f3c0df0cb62ae20eddd48b967367e2abf`)  
**Status Eksekusi:** **COMPLETED & VERIFIED (100% Scope Match, 0 Foreign Key Violations, `PRAGMA integrity_check = ok`)**

---

## 1. Fresh Preflight & Target Database

Sebelum backup maupun eksekusi migrasi:
1. **Runtime Path Verifikasi:** Berdasarkan `server/src/config/env.ts:322-332` dan `server/src/database/db.ts:25-27`:
   - `CONFIG.DB_PATH` = `D:\Project Sun89Biro Jasa\Be\sun89-birojasa-be\server\data\database.sqlite` (identik dengan `getOperationalDbPath()`).
   - `CONFIG.BACKUP_DIR` = `D:\Project Sun89Biro Jasa\Be\sun89-birojasa-be\server\backups` (terdaftar pada `.gitignore:106`).
   - `isStagingMode()` = `false`.
2. **Active Writer Shutdown:** Pada preflight terdeteksi proses background `task-38608` (`npm run dev:all` / `dev-orchestrator.cjs` / `server.ts` / `vite`) memiliki koneksi aktif dan WAL (`7.597.312` bytes) pada OPDB. Proses tersebut dihentikan terlebih dahulu (`manage_task kill`) dan dikonfirmasi via `Win32_Process` serta `Get-NetTCPConnection -LocalPort 3000,3001` bahwa nol writer/server aktif menyentuh OPDB sebelum maintenance dimulai.
3. **Preflight Git & OPDB Hashes (Pre-Execution):**
   - `git status`: `M=146`, `D=5`, `??=61` (nol perintah mutatif Git).
   - `server/data/database.sqlite` (`6.033.408` bytes): `1A32BF462AE31D4B5B4795AD5DC887818378C3A2CB88CE63BB057B7051429EB2`
   - `server/data/database.sqlite-shm` (`32.768` bytes): `442F8C6C8004BA2C03D026E04735DAD80B8495CC7EC14ED93F9EF53B2395C8D1`
   - `server/data/database.sqlite-wal` (`7.597.312` bytes): `4A3DF4B4F42856B6E1239A9CB1EBDA8C6E57F402C8FE9E897E183009ECAB6BE3`
   - `STAGING_EXISTS`: `False`.

---

## 2. Persetujuan Scope (Exact Scope Enforcement)

Eksekusi hanya menargetkan objek berikut sesuai otorisasi pemilik sistem:
- **A. Legacy Tables:** `biaya_layanan` (`7` rows), `harga_dasar_samsat` (`12` rows), `aturan_estimasi` (`7` rows).
- **B. Dummy Mutasi:**
  - `3` parent rows di `samsat_pricing`: `mutasi-tes`, `mutasi-tes2`, `mutasi-tes-2`.
  - `1.028` child rows di `samsat_operational_tariffs` milik `mutasi-tes-2` (`514` Mobil `@15000` + `514` Motor `@1200`).
  - `515` JSON component refs (`"pricingItemId": "mutasi-tes"`) di `service_pricing_configs.data_json.components`.

Nol data bisnis aktif, tarif bisnis `samsat_pricing`, `orders`, `finance_invoices`, `invoice_payments`, `payment_methods`, maupun konfigurasi `PENDING_APPROVAL` yang diubah atau dihapus.

---

## 3. Backup Path, Ukuran, Checksum & Integrity Check

Dibuat sebelum penulisan apa pun menggunakan mekanisme SQLite konsisten `VACUUM INTO` (menggabungkan DB utama + active WAL secara transaksional):

| Artefak | Lokasi | Ukuran (Bytes) | SHA-256 | Verifikasi |
| :--- | :--- | :---: | :--- | :--- |
| **Consistent SQLite Backup** | `server/backups/phase2p_2026-12-01/opdb_consistent_backup.sqlite` | `6.012.928` | `9A4E25C7B6632F9178F1B941361C4BD6FE5EFB5D5D4EE84D9FD1C5C922C0D733` | Dibuka read-only; `PRAGMA integrity_check = ok`; `PRAGMA foreign_key_check = 0` violations |
| **Backup Manifest** | `server/backups/phase2p_2026-12-01/backup_manifest.json` | `5.114` | — | Menyimpan digest SHA-256 baseline `27` tabel |

---

## 4. Archive Path & Verifikasi

Dibuat arsip eksternal JSON terpisah sebelum perubahan **plus** tabel arsip in-DB untuk rollback deterministik:

| Jenis Arsip | Path File | Ukuran (Bytes) | SHA-256 | Isi & Verifikasi |
| :--- | :--- | :---: | :--- | :--- |
| **Archive Legacy Tables** | `server/backups/phase2p_2026-12-01/archive_legacy_tables.json` | `13.774` | `1890B5663393B146476BA2BD2816C7B8EE44D48FDDDB4F43E774A456242280BA` | DDL + indexes + seluruh baris `biaya_layanan` (`7`), `harga_dasar_samsat` (`12`), `aturan_estimasi` (`7`) |
| **Archive Dummy Mutasi** | `server/backups/phase2p_2026-12-01/archive_dummy_mutasi.json` | `591.265` | `BC3A99681FFBCC36E2EECA19A5BD9B41B832FD6E5A4D440516B970D183AA859C` | `3` parents `samsat_pricing`, `1.028` children `samsat_operational_tariffs`, `515` `spcRefs` + `originalDataJsonSha256` |
| **In-DB Archive Tables** | `_archive_phase2o_legacy_tables` & `_archive_phase2o_dummy_mutasi` (di dalam OPDB) | — | — | `3` record tabel legacy (`7+12+7` rows) + `1.546` record dummy (`3+1.028+515`) |

---

## 5. Row Count Sebelum dan Sesudah

| Tabel / Entitas | Sebelum | Sesudah | Delta | Keterangan |
| :--- | :---: | :---: | :---: | :--- |
| `biaya_layanan` *(dropped)* | `7` | **Tidak Ada** | `-7` | Diarsip lalu `DROP TABLE` |
| `harga_dasar_samsat` *(dropped)* | `12` | **Tidak Ada** | `-12` | Diarsip lalu `DROP TABLE` |
| `aturan_estimasi` *(dropped)* | `7` | **Tidak Ada** | `-7` | Diarsip lalu `DROP TABLE` |
| `samsat_pricing` | `32` | **`29`** | `-3` | Hanya `mutasi-tes`, `mutasi-tes2`, `mutasi-tes-2` dihapus; `29` item bisnis 100% identik |
| `samsat_operational_tariffs` | `1.028` | **`0`** | `-1.028` | Seluruh `1.028` baris terbukti auto-backfill milik `mutasi-tes-2` |
| `service_pricing_configs` | `515` | **`515`** | `0` baris *(515 JSON refs `mutasi-tes` dihapus)* | Seluruh komponen & nominal bisnis non-dummy 100% identik |
| `schema_migrations` | `2` | **`4`** | `+2` | Tercatat `2026-12-02-001` & `2026-12-02-002` |
| `_archive_phase2o_legacy_tables` | `0` | **`3`** | `+3` | Arsip in-DB untuk deterministic rollback |
| `_archive_phase2o_dummy_mutasi` | `0` | **`1.546`** | `+1.546` | Arsip in-DB (`3 + 1.028 + 515`) untuk rollback |
| `orders` / `finance_invoices` / `services` / `samsat_offices` / `estimation_templates` / `users` / `employees` / `documents` / `payment_methods` (+14 tabel lain) | Sama | **Sama persis** | `0` | `23/23` tabel di luar scope terverifikasi SHA-256 identik |

---

## 6. Migration yang Dijalankan

Seluruh migrasi dijalankan berurutan setelah penyesuaian dependensi `schema.ts`, `seed.ts`, `transactionResetService.ts`, dan suite uji kompatibilitas:

1. **Tahap 1:** `2026-12-02-001-legacy-tables-retirement` (`server/src/database/migrations/2026-12-02-001-legacy-tables-retirement.ts`) — `applied: true`, `applied_at: 2026-12-01 15:55:31` (UTC) / `22:55:31` WIB.
2. **Tahap 2:** `2026-12-02-002-dummy-mutasi-retirement` (`server/src/database/migrations/2026-12-02-002-dummy-mutasi-retirement.ts`) — `applied: true`, `applied_at: 2026-12-01 15:55:31` (UTC) / `22:55:31` WIB.
3. **WAL Flush:** `PRAGMA wal_checkpoint(TRUNCATE)` -> `busy: 0, log: 0, checkpointed: 0`.

---

## 7. Hasil DROP dan DELETE

- **DROP:** `biaya_layanan`, `harga_dasar_samsat`, `aturan_estimasi` berhasil didrop bersih; kueri `sqlite_master` mengembalikan `0` kecocokan; verifikasi startup ulang pada salinan DB pasca-cleanup membuktikan `initializeSchema` tidak lagi membuat ulang ketiga tabel (`legacyTablesAfterStartup: 0`).
- **DELETE & JSON Sanitization:**
  - `515` baris `service_pricing_configs.data_json.components` dibersihkan dari objek `"mutasi-tes"`.
  - `1.028` baris anak `samsat_operational_tariffs` milik `mutasi-tes-2` dihapus terlebih dahulu (`PRAGMA foreign_keys = ON` aktif).
  - `3` baris induk `samsat_pricing` (`mutasi-tes`, `mutasi-tes2`, `mutasi-tes-2`) dihapus tanpa error FK `ON DELETE RESTRICT`.
  - Pemindaian ulang seluruh baris `samsat_pricing`, `samsat_operational_tariffs`, dan `service_pricing_configs` memastikan `0` sisa token `mutasi-tes`.

---

## 8. Foreign Key & SQLite Integrity Check

- `PRAGMA foreign_key_check` pasca Tahap 1: **`0` violations**.
- `PRAGMA foreign_key_check` pasca Tahap 2: **`0` violations**.
- `PRAGMA integrity_check`: **`ok`**.
- Verifikasi boot aplikasi + `dbSystemSettingsRepository` pada salinan OPDB pasca-cleanup (`phase2p_3_app_ssot_verify.ts`): `legacyTablesAfterStartup: 0`, `ssotSettingsCount: 15`, `regionalRulesCount: 3`, `diagnosticsLegacyTablesPresent: []`, `diagnosticsMutasiTestItems: []`, `company_profile` & `primary_invoice_payment_method_id` tetap `PENDING_APPROVAL`, `fkViolations: 0`.

---

## 9. Historical Transaction & Business Data Parity

Dibandingkan langsung terhadap `opdb_consistent_backup.sqlite`:
- **23 dari 23 tabel operasional/historis di luar scope** (`orders` `1`, `order_status_history` `2`, `order_timeline_processes` `0`, `order_documents` `0`, `order_corrections` `0`, `order_cost_revisions` `0`, `finance_invoices` `1`, `invoice_payments` `0`, `kas_kantor` `0`, `kas_messenger` `0`, `pengeluaran` `0`, `cashback_history` `0`, `internal_transfers` `0`, `laba_rugi_snapshots` `0`, `samsat_offices` `515`, `estimation_templates` `10`, `services` `8`, `users` `2`, `employees` `2`, `customers` `0`, `vehicles` `0`, `documents` `2`, `payment_methods` `1`) menunjukkan **row count dan SHA-256 digest 100% IDENTIK**.
- **29 item bisnis aktif di `samsat_pricing`** menunjukkan **SHA-256 digest 100% IDENTIK**.
- **515 baris `service_pricing_configs`** menunjukkan **kesamaan struktur/komponen/tarif 100% IDENTIK** kecuali penghapusan objek dummy `mutasi-tes`.

---

## 10. Typecheck, Build & Test Verification

Seluruh verifikasi di bawah dijalankan **setelah perubahan kode/test final Phase 2P selesai**:

| Pemeriksaan | Hasil | Detail |
| :--- | :---: | :--- |
| **`npm run typecheck`** | **PASS (`exit 0`)** | `tsc --noEmit && tsc -p server/tsconfig.json --noEmit` bersih (`task-39167`). |
| **`npm run build`** | **PASS (`exit 0`)** | Vite frontend (`4175 modules transformed`) + esbuild backend (`dist-server/server.mjs 2.0mb`, `task-39167`). |
| **App Boot & SSOT Read Check (Salinan OPDB pasca-2P)** | **PASS (`exit 0`)** | `initDatabase`, `createApp`, & `dbSystemSettingsRepository` baca konfigurasi & diagnostik SSOT (`0` legacy tables, `0` mutasi-tes, `PENDING_APPROVAL` utuh). |
| **15 Suite Uji Terisolasi (`node scripts/run-test-isolated.cjs`, `task-39179`)** | **15/15 PASS (`0` Fail)** | `startup-and-admin-provisioning-hardening.test.ts` (8/8), `fase2o-controlled-retirement-dryrun.test.ts` (5/5), `fase2n`, `fase2m`, `fase2k`, `fase2i`, `fase2h`, `fase2g`, `fase2d`, `batch2-bug09-bug14-sync`, `phase4b-batch2b-stepC-payment-lifecycle`, `pricing-samsat-architecture`, `tarif-standar-and-settings-integrity`, `order-sales-projection`, `public-api.test.ts` (31/31). |
| **Cakupan Total Test Suite** | **`242` file `*.test.ts`** | `15` suite terkait dieksekusi & seluruhnya PASS; `227` suite lain tidak dijalankan pada putaran ini. |

---

## 11. File Lokal yang Berubah (Phase 2P Scope-Only)

- **Backend Dependensi Legacy Retirement:**
  1. `server/src/database/schema.ts` — Penghapusan DDL pembuatan ulang `biaya_layanan`, `harga_dasar_samsat`, `aturan_estimasi` (+ komentar retirement Phase 2P).
  2. `server/src/database/seed.ts` — Penghapusan seeding `harga_dasar_samsat`, `aturan_estimasi`, dan `biaya_layanan`.
  3. `server/src/utils/transactionResetService.ts` — Penghapusan ketiga nama tabel legacy dari `MASTER_DATA_TABLES`.
- **Suite Uji Kompatibilitas (Disesuaikan ke Post-Retirement Assertion):**
  4. `tests/startup-and-admin-provisioning-hardening.test.ts` — Memantau `samsat_pricing`/`service_pricing_configs` & menguji preservasi kustomisasi pada tabel master `services`.
  5. `tests/fase2i-ssot-consumer-migration.test.ts` — Assertion memastikan 3 tabel legacy tetap tidak dibuat ulang pasca-Phase 2P.
  6. `tests/fase2k-ssot-gap-closure-and-profit-consolidation.test.ts` — Assertion ketiadaan 3 tabel legacy pasca-Phase 2P.
  7. `tests/fase2m-unrelated-hardcode-removal.test.ts` — Assertion ketiadaan 3 tabel legacy pasca-Phase 2P.
  8. `tests/fase2o-controlled-retirement-dryrun.test.ts` — Subtest 1 membuat fixture legacy sendiri & Subtest 3 mendukung validasi salinan OPDB baik pre- maupun post-Phase 2P.
- **Laporan Eksekusi:**
  9. `docs/architecture/SUN89_PHASE_2P_OPDB_RETIREMENT_EXECUTION_REPORT.md` *(laporan ini)*.

Status working tree pasca perubahan Phase 2P (sebelum laporan ini ditulis): `M=148`, `D=5`, `??=61` (nol perintah Git mutatif).

---

## 12. Kondisi Akhir OPDB

- Path: `D:\Project Sun89Biro Jasa\Be\sun89-birojasa-be\server\data\database.sqlite`
- Ukuran: `6.688.768` bytes (`-wal` dan `-shm` sudah checkpointed bersih `TRUNCATE` dan tertutup).
- SHA-256 Final: **`E96FE392003AA9197090F62B539C6D6C3E85BDA45FAD96AA959B76BEE6D0F925`**
- Status: Konsisten, `PRAGMA integrity_check = ok`, `PRAGMA foreign_key_check = 0`, nol writer aktif.

---

## 13. Status Staging

- `server/data/staging_database.sqlite`: **`False` (tidak ada, tidak dibuat, tidak disentuh selama Phase 2P)**.

---

## 14. Rollback Readiness

Dua mekanisme pemulihan penuh tersedia siap-pakai jika sewaktu-waktu diperlukan:
1. **Point-in-Time Snapshot Restore (Tercepat & Utuh):** Hentikan proses backend, lalu restore `server/backups/phase2p_2026-12-01/opdb_consistent_backup.sqlite` (`6.012.928` bytes, SHA-256 `9A4E25C7B6632F9178F1B941361C4BD6FE5EFB5D5D4EE84D9FD1C5C922C0D733`) menggantikan `server/data/database.sqlite` (hapus `-wal`/`-shm` jika ada).
2. **Deterministic In-DB Reverse Migrations:** Menjalankan `rollbackDummyMutasiRetirementMigration` lalu `rollbackLegacyTablesRetirementMigration` terhadap OPDB (dengan `{ allowOperationalWrite: true }`) yang membaca langsung `_archive_phase2o_dummy_mutasi` dan `_archive_phase2o_legacy_tables` untuk mengembalikan `3` parent, `1.028` child, `515` komponen `service_pricing_configs`, serta `3` tabel legacy (`7+12+7` baris + index + hapus record `schema_migrations`).
