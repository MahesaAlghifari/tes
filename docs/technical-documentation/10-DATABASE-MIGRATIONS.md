# 10 — Migrasi Database & Evolusi Skema (*Database Migrations*)

> **Basis Bukti:** Inspeksi `server/src/database/schema.ts`, seluruh berkas di `server/src/database/migrations/`, `server/src/repositories/dbFinanceRepository.ts`, `server/src/repositories/dbWilayahRepository.ts`, serta `server/src/server.ts`. Status eksekusi pada database operasional nyata tidak diperiksa dan berstatus **Unknown**.

---

## 1. Mekanisme Evolusi Skema Hibrida di Source Code

Berdasarkan source code aktual, manajemen perubahan skema tidak berada di satu tempat tunggal, melainkan terbagi ke dalam **empat mekanisme berbeda**:

1. **Migrasi *Inline* Otomatis di `initializeSchema(targetDb)` (`server/src/database/schema.ts:986–1010`):**
   - Berjalan otomatis setiap startup server resmi (`server/src/server.ts:14`) atau inisialisasi test.
   - Menggunakan pola: (a) `CREATE TABLE IF NOT EXISTS ...`, (b) `PRAGMA table_info` + `ALTER TABLE ... ADD COLUMN` (`addColumnIfNotExists`, `migrateOrdersTable`, `migrateFinanceInvoicesTable`, `migrateKasKantorTable`, `migratePengeluaranTable`, `migrateKasMessengerTable`, `migrateMessengerReimbursementsTable`, `migrateIdempotencyKeysTable`, `migrateSamsatOfficesTable`, `migrateSamsatVehicleSplitColumns`), serta (c) **SQLite Table Rebuild** dengan `PRAGMA foreign_keys = OFF;` di luar transaksi (`migrateDocumentsTable`, `consolidateEmployeesAndUsersMigration`, `migrateFileDeletionJobsTable`, `migratePaymentMethodsTable`, `migratePricingTables`, `migrateSamsatVehicleSplitColumns`) dan `PRAGMA foreign_key_check;` sebelum commit.
   - Juga menyertakan migrasi isi data idempoten: `migrateEstimationSkpRenameAndRemoveOldAccId`, `cleanupLegacyStandardPricingItems`, `seedCanonicalServices`, `reconcileLegacyDocuments`, dan `backfillHistoricalFinanceData`.
2. **Migrasi Skrip Terpisah yang Dipanggil Otomatis dari `schema.ts`:**
   - `2026-11-11-001-kas-domain-separation.ts` (`runKasDomainSeparationMigration`) — dipanggil di `schema.ts:1008` & `1262`.
   - `2026-11-19-001-order-cost-revisions.ts` (`runOrderCostRevisionsMigration`) — dipanggil di `schema.ts:1009` dan dicatat di tabel `schema_migrations`.
   - `2026-11-14-001-admin-stage4-parity-rbac.ts` (`runAdminStage4ParityRbacMigration`) — dipanggil di `seed.ts:45` pasca-seeding `role_permissions` dan dicatat di `schema_migrations`.
3. **Migrasi Skrip Manual / Belum Terhubung ke Startup:**
   - `2026-11-15-001-normalize-svp-role-to-administrator.ts` (dijalankan **manual** via `runSvpRoleMigrationCli.ts`, secara eksplisit melarang auto-startup).
   - `2026-11-12-001-invoice-order-unique.ts` (`runInvoiceOrderUniqueMigration`) — terdefinisi di `migrations/`, namun tidak diimpor/dipanggil oleh `schema.ts` maupun modul runtime `server/src/` lainnya.
   - `migrationFramework.ts` & `phase3bContracts.ts` — kerangka kerja versi deterministik ber-checksum SHA-256 + daftar rencana kontrak `M1–M5` berstatus **`DEFERRED`** (*metadata kontrak saja, belum berisi DDL aktif*).
4. **Penambahan Kolom Defensif di Repository (`ALTER TABLE` pada runtime):**
   - `dbFinanceRepository.ts:37–54` (`ensureCashbackCompletionColumns`) dan `dbWilayahRepository.ts:21` menjalankan `ALTER TABLE ... ADD COLUMN` secara defensif jika kolom belum ada.

---

## 2. Kerangka Tracking `schema_migrations` (`migrationFramework.ts`)

Tabel `schema_migrations` tidak dibuat di `initializeSchema` (`schema.ts:238–984`), melainkan dibuat/di-upgrade secara aditif oleh skrip migrasi bertanggal (`2026-11-14-001`, `2026-11-15-001`, `2026-11-19-001`) serta fungsi `ensureSchemaMigrationsTable()` di `migrationFramework.ts:228–265`:
- Mendukung kolom tracking dasar (`id`, `applied_at`, `description`) maupun kolom lengkap kerangka Phase 3B (`version_order`, `name`, `checksum`, `status` [`APPLIED`/`FAILED`/`ROLLED_BACK`], `requires_fk_disabled`, `is_reversible`, `execution_ms`, `error_message`, `rolled_back_at`, `contract_json`).
- `runMigrations()` (`migrationFramework.ts:428–598`) melakukan validasi kontrak, verifikasi checksum SHA-256 untuk migrasi berstatus `APPLIED`, dry-run preview, penahanan *fail-closed* bila ada baris `FAILED`, pengecekan `PRAGMA foreign_key_check` diferensial, dan dukungan `rollbackMigration()`.

---

## 3. Inventaris Lengkap Migrasi di Source Code

| Migration | Source | Change | Dependency | Status Eksekusi Sumber vs. Operasional | Evidence |
|---|---|---|---|---|---|
| **Inline Table Migrations & Backfills (`migrate*`, `applySchemaMigrations`)** | `server/src/database/schema.ts:986–1007` | Menambah kolom & rebuild tabel (`documents`, `orders`, `payment_methods`, `users`, `finance_invoices`, `kas_kantor`, `pengeluaran`, `kas_messenger`, `messenger_reimbursements`, `idempotency_keys`, `samsat_offices`, `file_deletion_jobs`, `security_audit_logs`, `samsat_pricing`, `samsat_operational_tariffs`, `estimation_templates`) + backfill data. | `initializeSchema()` | **Auto-run saat startup server**; idempoten via `PRAGMA table_info`/`index_list`; status DB operasional aktual **Unknown**. | `schema.ts:986–1007`, `server.ts:14` |
| **`2026-11-11-001-kas-domain-separation`** | `database/migrations/2026-11-11-001-kas-domain-separation.ts` | Menambah `payment_method_id` & `payment_method_snapshot` + indeks pada `kas_kantor`, `pengeluaran`, `kas_messenger`, `invoice_payments`, serta indeks `idempotency_keys`. | `PRAGMA foreign_keys = 1` + tabel prasyarat keuangan | **Auto-run saat startup** (dipanggil di `schema.ts:1008, 1262`); tidak dicatat di `schema_migrations`; status DB operasional **Unknown**. | `schema.ts:1008`, `2026-11-11-001:30–122` |
| **`2026-11-12-001-invoice-order-unique`** | `database/migrations/2026-11-12-001-invoice-order-unique.ts` | Membuat `UNIQUE INDEX idx_invoices_order_unique ON finance_invoices(order_no)` setelah 6 precondition check & drop `idx_invoices_order`. | `finance_invoices`, `orders` | **Source-defined only** (tidak terhubung ke `schema.ts`/`server.ts`; tersedia fungsi rollback). Status operasional **Unknown**. | `2026-11-12-001:26–144` |
| **`2026-11-14-001-admin-stage4-parity-rbac`** | `database/migrations/2026-11-14-001-admin-stage4-parity-rbac.ts` | Menyelaraskan JSON `role_permissions` agar `admin` memiliki Stage 4 parity & mengunci `stage6_supervisi: false` untuk non-SVP; dicatat di `schema_migrations`. | `role_permissions` sudah terisi | **Auto-run saat `seedDatabase()`** (`seed.ts:45` & akhir seeding); status operasional **Unknown**. | `seed.ts:45`, `2026-11-14-001:17–140` |
| **`2026-11-15-001-normalize-svp-role-to-administrator`** | `database/migrations/2026-11-15-001-normalize-svp-role-to-administrator.ts` & `runSvpRoleMigrationCli.ts` | Mengubah `users.role = 'svp'` (dengan `jabatan = 'SVP'`) menjadi `'administrator'` secara transaksi + log di `schema_migrations` & `audit_logs`. | `users`, `audit_logs` (opsional) | **Manual CLI Only** (eksplisit dilarang auto-startup; wajib `--db`, `--execute`, `--approve`, `--confirm-operational-db`). Status operasional **Unknown**. | `runSvpRoleMigrationCli.ts:1–73` |
| **`2026-11-19-001-order-cost-revisions`** | `database/migrations/2026-11-19-001-order-cost-revisions.ts` | Membuat tabel baru `order_cost_revisions` + 2 indeks & mencatat ke `schema_migrations`. | `orders` (`order_no`) | **Auto-run saat startup** (dipanggil di `schema.ts:1009`); idempoten; status operasional **Unknown**. | `schema.ts:1009`, `2026-11-19-001:15–75` |
| **`001_add_nopol_clean_functional_index.sql`** | `database/migrations/001_add_nopol_clean_functional_index.sql` & `migrations/README.md` | Membuat functional index `idx_orders_nopol_clean` pada ekspresi normalisasi plat `nopol` tabel `orders`. | `orders` | **Proposal SQL Only (`PROPOSAL READY`)** — secara eksplisit didokumentasikan `Operational DB unmigrated` di `migrations/README.md`. | `migrations/README.md:12`, `001_*.sql:1–28` |
| **`M1` s.d. `M5` (`PHASE_3B_PLANNED_CONTRACTS`)** | `database/migrations/phase3bContracts.ts` | Rencana 5 fase pengerasan estimasi versioning (`M1`), rebuild finance (`M2`), event ledger (`M3`), backfill (`M4`), cutover trigger (`M5`). | `BD-01..BD-09` & `PF-01..PF-11` | **DEFERRED (Metadata Kontrak Saja)** — tidak berisi kode DDL eksekusi. | `phase3bContracts.ts:50–153` |
