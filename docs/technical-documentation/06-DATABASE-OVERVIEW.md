# 06 — Gambaran Umum Database (*Database Overview*)

> **Basis Bukti:** Inspeksi statis kode sumber pada `server/src/database/db.ts`, `server/src/database/schema.ts`, `server/src/database/seed.ts`, `server/src/database/stagingInit.ts`, `server/src/database/migrations/*.ts`, serta repositori pada `server/src/repositories/*.ts`.

---

## 1. Teknologi Database & Pengaturan Koneksi

- **Engine:** SQLite lokal tertanam (*embedded relational database*) diakses langsung melalui modul standar Node.js **`node:sqlite` (`DatabaseSync`)** tanpa ORM (`server/src/database/db.ts:13`).
- **Lokasi File Database (`DB_PATH`):** Ditentukan oleh konfigurasi lingkungan di `server/src/config/env.ts` dengan nilai bawaan pengembangan lokal `server/data/database.sqlite` (`getOperationalDbPath()` di `db.ts:25–27`).
- **Konfigurasi Engine pada `getDb()` (`db.ts:186–191`):**
  - `PRAGMA journal_mode = WAL;` — mengaktifkan *Write-Ahead Logging* agar pembacaan berlangsung non-blocking saat penulisan terjadi.
  - `PRAGMA foreign_keys = ON;` — mengaktifkan penegakan integritas *foreign key* di level engine SQLite.
  - `PRAGMA busy_timeout = 5000;` — batas tunggu kunci hingga `5000ms`.

---

## 2. Arsitektur Skema & Inisialisasi Database

1. **Lifecycle Startup Resmi (`server/src/server.ts:14–16`):**
   - Server memanggil `initDatabase({ runSchema: true, allowOperationalWrite: true })` (`db.ts:214–230`), yang membuka koneksi tunggal *lazy singleton* (`_db`) lalu memanggil `initializeSchema(database)` (`schema.ts:233`).
   - Kemudian `createApp({ skipSchemaInit: true })` (`server/src/app.ts:47`) menjalankan `seedDatabase()` (`seed.ts:47`) untuk mengisi data referensi awal bila tabel kosong.
2. **Idempotensi Skema per Koneksi (`schema.ts:227–236`):**
   - `_initializedConnections` (`WeakSet<DatabaseSync>`) mencegah eksekusi ulang `initializeSchema()` berkali-kali pada koneksi yang sama.
3. **Mode *Read-Only* & Pengaman Isolasi (`db.ts:72–207`):**
   - `getReadOnlyDb()` membuka koneksi dengan `{ readOnly: true }`.
   - `getDb()` menolak eksekusi test/staging jika path DB mengarah ke `server/data/database.sqlite` (`assertSafeStagingDbPath()`).
   - Staging menggunakan `server/src/database/stagingInit.ts` (`SUN89_STAGING_MODE=1`).
4. **Manajemen Transaksi (`runInTransaction`, `db.ts:282–370`):**
   - Transaksi tingkat atas memakai `BEGIN IMMEDIATE;` untuk langsung mengunci *WAL write lock*.
   - Transaksi bersarang memakai `SAVEPOINT` & `RELEASE` / `ROLLBACK TO SAVEPOINT` dengan pelacakan kedalaman per koneksi (`WeakMap<DatabaseSync, number>`).
   - Menolak fungsi `async` secara ketat karena API `DatabaseSync` bersifat sinkron, serta mengkarantina koneksi rusak ke `_corruptedConnections` bila *rollback* gagal.

---

## 3. Pengelompokan Domain Database (43 Tabel Terdefinisi)

Berdasarkan definisi sumber (`41` tabel di `schema.ts:initializeSchema`, `1` tabel di `2026-11-19-001-order-cost-revisions.ts`, dan `1` tabel tracking migrasi di `migrationFramework.ts` / file migrasi):

| Domain Aktual | Daftar Tabel | Keterangan Penggunaan di Source |
|---|---|---|
| **1. Authentication, Users & Employees** (`3` tabel + `1` dropped) | `employees`, `users`, `role_permissions` *(legacy dropped: `employee_accounts`)* | Manajemen staf, kredensial PBKDF2-SHA512, sinkronisasi identitas ke `employees`, & matriks RBAC dinamis. |
| **2. Customer Portal & Vehicles** (`3` tabel) | `customers`, `customer_accounts`, `vehicles` | Data pelanggan, akun portal Website Pelanggan, dan registrasi kendaraan untuk order publik/internal. |
| **3. Orders & Operations** (`5` tabel) | `orders`, `order_status_history`, `order_timeline_processes`, `order_cost_revisions`, `order_corrections` | Inti siklus order 8 tahap, riwayat transisi stage, progres proses lokal, pengajuan revisi biaya Stage 4–6, & pengajuan koreksi order. |
| **4. Messenger & Disbursement** (`3` tabel) | `messengers`, `messenger_tasks`, `messenger_reimbursements` | Profil kurir lapangan, definisi relasional tugas kurir *(catatan: status tugas operasional aktif admin/messenger saat ini banyak disimpan di `orders.data_json`)*, dan klaim uang jalan kurir. |
| **5. Finance & Cash Ledgers** (`8` tabel) | `payment_methods`, `finance_invoices`, `invoice_payments`, `kas_kantor`, `pengeluaran`, `kas_messenger`, `internal_transfers`, `laba_rugi_snapshots` | Rekening/saluran pembayaran, invoice tagihan, cicilan/pelunasan & Void, dua buku kas utama terpisah, tabel `pengeluaran`, serta tabel transfer/snapshot Laba Rugi. |
| **6. Master Data, Pricing & Estimation** (`10` tabel) | `services`, `wilayah_administratif`, `samsat_offices`, `samsat_pricing`, `samsat_operational_tariffs`, `service_pricing_configs`, `estimation_templates`, *(legacy/non-aktif: `biaya_layanan`, `harga_dasar_samsat`, `aturan_estimasi`, `master_proses_samsat`)* | Katalog 8 layanan & syarat, 514+ wilayah Kepmendagri 2025, 515 kantor Samsat, katalog tarif dasar R4/R2, tarif khusus per Samsat, aturan jasa layanan, & templat estimasi. |
| **7. Documents & Ticket Streaming** (`3` tabel) | `documents`, `order_documents`, `document_tickets` | Metadata file dokumen di disk (`LocalDiskDocumentStorage`), daftar dokumen masuk/keluar order, dan tabel tiket dokumen terstruktur. |
| **8. Audit Logs & Notifications** (`4` tabel) | `audit_logs`, `security_audit_logs`, `notification_settings`, `notification_logs` | Log aktivitas imutabel, log keamanan (mis. reset/clear log), preferensi & log diagnostik pengiriman email SMTP. |
| **9. System, Idempotency & Migrations** (`3` tabel) | `idempotency_keys`, `file_deletion_jobs`, `schema_migrations` | Pencegahan eksekusi ganda mutasi API, antrean penghapusan file disk, serta pelacakan versi & checksum migrasi. |

---

## 4. Inventaris Lengkap 43 Tabel Database

| No. | Table Name | Domain | Source Definition | Kolom | FK | Status Penggunaan |
|---|---|---|---|---|---|---|
| 1 | `services` | Master Data | `schema.ts:238–251` | 12 | 0 | **Confirmed** (Aktif) |
| 2 | `employees` | Auth & HR | `schema.ts:256–272` | 15 | 0 | **Confirmed** (Aktif) |
| 3 | `users` | Auth & HR | `schema.ts:278–292`, `1494–1604` | 13 | 1 | **Confirmed** (Aktif) |
| 4 | `customers` | Customer Portal | `schema.ts:298–315` | 16 | 0 | **Confirmed** (Aktif via Public/User) |
| 5 | `customer_accounts` | Customer Portal | `schema.ts:321–332` | 9 | 1 | **Confirmed** (Aktif via Public/User) |
| 6 | `vehicles` | Customer Portal | `schema.ts:337–350` | 12 | 1 | **Confirmed** (Aktif via Public/User) |
| 7 | `orders` | Orders & Ops | `schema.ts:355–386`, `1275–1314` | 34 | 6 | **Confirmed** (Inti Aktif) |
| 8 | `order_status_history` | Orders & Ops | `schema.ts:392–401` | 8 | 2 | **Confirmed** (Aktif) |
| 9 | `order_timeline_processes` | Orders & Ops | `schema.ts:406–419` | 12 | 1 | **Confirmed** (Dipakai `publicController` & cleanup) |
| 10 | `order_cost_revisions` | Orders & Ops | `migrations/2026-11-19-001:26–49` | 21 | 1 | **Confirmed** (Aktif via `dbOrderCostRevisionRepository`) |
| 11 | `order_corrections` | Orders & Ops | `schema.ts:951–965` | 13 | 1 | **Confirmed** (Aktif) |
| 12 | `samsat_pricing` | Master Data | `schema.ts:424–438`, `1998`, `2119` | 13 | 0 | **Confirmed** (Aktif) |
| 13 | `wilayah_administratif` | Master Data | `schema.ts:442–453` | 10 | 0 | **Confirmed** (Aktif) |
| 14 | `samsat_offices` | Master Data | `schema.ts:458–470`, `1937–1951` | 14 | 1 | **Confirmed** (Aktif) |
| 15 | `samsat_operational_tariffs` | Master Data | `schema.ts:474–490`, `2138` | 10 | 4 | **Confirmed** (Aktif) |
| 16 | `service_pricing_configs` | Master Data | `schema.ts:850–860` | 9 | 0 | **Confirmed** (Aktif — menggantikan `biaya_layanan`) |
| 17 | `biaya_layanan` | Master Data (Legacy) | `schema.ts:502–516` | 12 | 1 | **Confirmed** *(Deprecated/Legacy — hanya seed & reset)* |
| 18 | `harga_dasar_samsat` | Master Data (Legacy) | `schema.ts:527–536` | 8 | 0 | **Confirmed** *(Deprecated/Legacy — hanya seed & reset)* |
| 19 | `aturan_estimasi` | Estimation (Legacy) | `schema.ts:541–551` | 8 | 1 | **Partially confirmed** *(Hanya seed & reset; tidak dipakai estimator aktif)* |
| 20 | `master_proses_samsat` | Master Data (Legacy) | `schema.ts:555–565` | 8 | 1 | **Partially confirmed** *(Hanya seed & reset; belum ada repo aktif)* |
| 21 | `estimation_templates` | Estimation | `schema.ts:569–577` | 7 | 0 | **Confirmed** (Aktif via `dbEstimationRepository`) |
| 22 | `payment_methods` | Finance | `schema.ts:627–636`, `1869–1907` | 8 | 0 | **Confirmed** (Aktif) |
| 23 | `finance_invoices` | Finance | `schema.ts:582–598`, `1224`, `1330–1383` | 34 | 2 | **Confirmed** (Inti Aktif) |
| 24 | `invoice_payments` | Finance | `schema.ts:877–899`, `1228–1236` + mig `2026-11-11` | 25 | 7 | **Confirmed** (Aktif) |
| 25 | `kas_kantor` | Finance | `schema.ts:604–615`, `1225`, `1412–1422` + mig | 15 | 2 | **Confirmed** (Aktif) |
| 26 | `pengeluaran` | Finance | `schema.ts:617–625`, `1226–1227`, `1436–1446` + mig | 12 | 3 | **Confirmed** *(Dipakai lookup/reimbursement & kas)* |
| 27 | `kas_messenger` | Finance | `schema.ts:829–845`, `1638–1648` + mig | 17 | 2 | **Confirmed** (Aktif) |
| 28 | `internal_transfers` | Finance | `schema.ts:928–945` | 16 | 3 | **Partially confirmed** *(Ada di schema, seed sintetis, & erasure; mutasi aktif via transfer controller/kas ledger perlu verifikasi di Phase E/G)* |
| 29 | `laba_rugi_snapshots` | Finance | `schema.ts:906–921` | 14 | 4 | **Partially confirmed** *(Schema & cleanup ada; Laba Rugi runtime dihitung dinamis di `labaRugiCanonical.ts`)* |
| 30 | `audit_logs` | Audit | `schema.ts:646–656` | 9 | 0 | **Confirmed** (Aktif) |
| 31 | `security_audit_logs` | Audit | `schema.ts:660–670` | 9 | 0 | **Confirmed** (Aktif) |
| 32 | `documents` | Documents | `schema.ts:674–693`, `1129–1148` | 16 | 2 | **Confirmed** (Aktif) |
| 33 | `order_documents` | Documents | `schema.ts:699–713` | 13 | 1 | **Partially confirmed** *(Schema, seed sintetis, & cleanup di `dbOrderRepository`; lampiran utama lewat `documents` + `orders.data_json`)* |
| 34 | `document_tickets` | Documents | `schema.ts:718–728` | 9 | 2 | **Partially confirmed** *(Schema & cleanup ada; tiket akses preview/download disimpan in-memory di `documentTicketService.ts`)* |
| 35 | `notification_settings` | Notifications | `schema.ts:733–742` | 8 | 0 | **Confirmed** (Aktif) |
| 36 | `notification_logs` | Notifications | `schema.ts:744–753` | 8 | 0 | **Confirmed** (Aktif) |
| 37 | `role_permissions` | RBAC | `schema.ts:757–762` | 4 | 0 | **Confirmed** (Aktif) |
| 38 | `messengers` | Messenger | `schema.ts:764–771` | 6 | 1 | **Confirmed** (Aktif) |
| 39 | `messenger_tasks` | Messenger | `schema.ts:776–787` | 10 | 2 | **Partially confirmed** *(Schema & seed sintetis ada; penugasan harian saat ini disimpan di `orders.data_json`)* |
| 40 | `messenger_reimbursements` | Messenger & Finance | `schema.ts:793–823`, `1663–1674` | 29 | 2 | **Confirmed** (Aktif) |
| 41 | `idempotency_keys` | System | `schema.ts:865–873`, `1690` | 7 | 0 | **Confirmed** (Aktif) |
| 42 | `file_deletion_jobs` | System / Storage | `schema.ts:970–980`, `1763` | 9 | 0 | **Confirmed** (Aktif di `permanentErasureService.ts`) |
| 43 | `schema_migrations` | System / Migrations | `migrationFramework.ts:230–254` | 13 | 0 | **Confirmed** (Dibuat saat migrasi RBAC/cost revisions/framework berjalan) |

> **Observasi Tabel Non-Schema & Tabel Terhapus:**
> - **`employee_accounts`**: Dihapus oleh `DROP TABLE IF EXISTS employee_accounts;` (`schema.ts:296`, `1597`), namun masih dicek secara defensif oleh `permanentErasureService.ts`.
> - **`payroll_history`**: Direferensikan dalam query `dbEmployeeRepository.ts:260` meskipun tidak ada definisi `CREATE TABLE payroll_history` di `schema.ts`.
> - **`order_messenger_tasks`**: Direferensikan dalam cleanup `dbOrderRepository.ts:936` meskipun tidak ada definisi `CREATE TABLE order_messenger_tasks` di `schema.ts`.

---

## 5. Keterbatasan & Dokumen Terkait

- **Status Data Operasional Aktual (`Unknown`):** Phase B murni menginspeksi definisi kode sumber dan tidak membuka berkas database operasional (`database.sqlite`), sehingga baris aktual serta keberhasilan migrasi manual pada DB produksi tidak diverifikasi.
- **Tautan Dokumen Phase B:**
  - [`07-ENTITY-RELATIONSHIP-DIAGRAM.md`](./07-ENTITY-RELATIONSHIP-DIAGRAM.md) — ERD Lengkap & ERD per Domain (FK Enforced vs. Logical Relationships).
  - [`08-DATA-DICTIONARY.md`](./08-DATA-DICTIONARY.md) — Kamus Data Lengkap 43 Tabel, Kolom, Constraint, & Indeks.
  - [`09-JSON-AND-SEMISTRUCTURED-DATA.md`](./09-JSON-AND-SEMISTRUCTURED-DATA.md) — Struktur Kolom JSON & Data Semi-Terstruktur.
  - [`10-DATABASE-MIGRATIONS.md`](./10-DATABASE-MIGRATIONS.md) — Dokumentasi Mekanisme, Kerangka & Daftar Migrasi Database.
