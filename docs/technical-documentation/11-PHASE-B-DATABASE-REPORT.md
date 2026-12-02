# 11 — Laporan Penyelesaian Phase B (*Database Structure, Schema Documentation & ERD*)

> **Status Fase:** **Selesai (Phase B)**  
> **Metode:** Inspeksi statis source code dan skrip migrasi secara penuh (tanpa membuka file SQLite operasional, tanpa membaca `.env`/kredensial, dan tanpa menjalankan server, *test*, *build*, atau *lint*).

---

## 1. Ringkasan Cakupan yang Diselesaikan

Phase B memetakan seluruh struktur database Admin SUN89 berdasarkan kode sumber aktual di repositori dan menghasilkan dokumentasi relasional serta kamus data lengkap pada direktori `docs/technical-documentation/`:

- Inventarisasi dan pengelompokan **43 tabel** SQLite aktual ke dalam **9 domain** fungsional.
- Pemetaan **Entity Relationship Diagram (ERD)** lengkap beserta 5 diagram per domain dengan pembedaan ketat antara relasi **FK Enforced** (`REFERENCES ...` pada DDL) dan **Logical Relationship** (keterhubungan pada query SQL/repository tanpa DDL FK).
- Penyusunan **Data Dictionary** lengkap untuk seluruh 43 tabel (kolom, tipe data SQLite, nullability, PK/FK/UQ/CHK, nilai default, indeks sekunder, dan rujukan baris sumber).
- Dokumentasi struktur dan aturan sinkronisasi untuk **19 kolom JSON / semi-terstruktur** pada **19 tabel**.
- Pemetaan mekanisme evolusi skema hibrida, kerangka `schema_migrations`, serta status keterhubungan seluruh migrasi yang ada di kode sumber.

---

## 2. Daftar Deliverable Phase B (`docs/technical-documentation/`)

| Dokumen | Cakupan Utama | Status |
|---|---|---|
| **[`06-DATABASE-OVERVIEW.md`](./06-DATABASE-OVERVIEW.md)** | Pengaturan koneksi `node:sqlite`, `PRAGMA`, manajemen transaksi `BEGIN IMMEDIATE`/`SAVEPOINT`, 9 domain database, dan inventaris 43 tabel. | Selesai |
| **[`07-ENTITY-RELATIONSHIP-DIAGRAM.md`](./07-ENTITY-RELATIONSHIP-DIAGRAM.md)** | 1 Full Database ERD + 5 Domain ERDs (Mermaid), legenda **FK Enforced** vs **Logical**, dan tabel ketidakkonsistenan FK. | Selesai |
| **[`08-DATA-DICTIONARY.md`](./08-DATA-DICTIONARY.md)** | Kamus data lengkap seluruh 43 tabel beserta kolom, constraint, indeks sekunder, dan observasi tabel terhapus/non-schema. | Selesai |
| **[`09-JSON-AND-SEMISTRUCTURED-DATA.md`](./09-JSON-AND-SEMISTRUCTURED-DATA.md)** | Inventaris 19 kolom JSON/serialized, aturan sinkronisasi kolom SQL vs `data_json`, validasi, dan contoh struktur anonim hasil rekonstruksi kode. | Selesai |
| **[`10-DATABASE-MIGRATIONS.md`](./10-DATABASE-MIGRATIONS.md)** | 4 mekanisme evolusi skema hibrida, struktur `schema_migrations`, inventaris migrasi auto-run vs manual CLI vs proposal/`DEFERRED`. | Selesai |
| **[`11-PHASE-B-DATABASE-REPORT.md`](./11-PHASE-B-DATABASE-REPORT.md)** | Laporan penyelesaian Phase B, temuan utama, keterbatasan/ketidakpastian, kepatuhan batasan, dan rekomendasi Phase C. | Selesai |
| **[`README.md`](./README.md)** | Indeks utama diperbarui dengan tautan dokumen `06`–`11` dan pembaruan status Roadmap Phase A–I. | Selesai |

---

## 3. Berkas Sumber Utama yang Diinspeksi

- **Database Core & Schema:** `server/src/database/db.ts`, `server/src/database/schema.ts` (3.045 baris), `server/src/database/schemaInventory.ts`.
- **Migrasi:** `server/src/database/migrations/migrationFramework.ts`, `phase3bContracts.ts`, `2026-11-11-001-kas-domain-separation.ts`, `2026-11-12-001-invoice-order-unique.ts`, `2026-11-14-001-admin-stage4-parity-rbac.ts`, `2026-11-15-001-normalize-svp-role-to-administrator.ts`, `runSvpRoleMigrationCli.ts`, `2026-11-19-001-order-cost-revisions.ts`, `001_add_nopol_clean_functional_index.sql`, serta `migrations/README.md`.
- **Repositories & Domain Types:** `server/src/repositories/db*.ts` (`dbOrderRepository.ts`, `dbFinanceRepository.ts`, `dbOrderCostRevisionRepository.ts`, `dbPricingRepository.ts`, `dbEstimationRepository.ts`, `dbServiceRepository.ts`, `dbPermissionRepository.ts`, `dbDocumentRepository.ts`, `dbMessengerRepository.ts`, `dbAuditRepository.ts`, `dbEmployeeRepository.ts`, `dbWilayahRepository.ts`) dan `src/domain/{order,finance,estimation}/types.ts`.

---

## 4. Temuan Teknis Utama Database

1. **Konektivitas & Konkurensi SQLite (`db.ts`):**
   - Backend menggunakan modul built-in Node.js **`node:sqlite` (`DatabaseSync`)** tanpa ORM.
   - `getDb()` menerapkan `PRAGMA journal_mode = WAL`, `PRAGMA foreign_keys = ON`, dan `PRAGMA busy_timeout = 5000`.
   - `runInTransaction()` mewajibkan eksekusi sinkron (menolak `async`), memakai `BEGIN IMMEDIATE` di level teratas serta `SAVEPOINT` untuk transaksi bersarang, dan mengkarantina koneksi ke `_corruptedConnections` apabila rollback gagal.
   - Mode staging diisolasi melalui `assertSafeStagingDbPath()` agar tidak menulis ke database operasional (`server/data/database.sqlite`).

2. **Komposisi 43 Tabel & Pola Semi-Terstruktur (`06`, `08`, `09`):**
   - Terdapat **41 tabel** dari `initializeSchema()` (`schema.ts`), **1 tabel** dari migrasi `2026-11-19-001` (`order_cost_revisions`), dan **1 tabel tracking** (`schema_migrations`).
   - Sebanyak **19 kolom** di **19 tabel** memakai JSON/serialized text, terutama `orders.data_json` dan `finance_invoices.data_json`. Saat membaca baris (`mapRowToOrder`), kolom proyeksi SQL (`current_step`, `total_biaya`, `is_archived`, dll.) menjadi sumber kebenaran yang menimpa field duplikat dari `data_json`, sedangkan riwayat revisi biaya pada Stage 4–6 telah dinormalisasi keluar ke tabel `order_cost_revisions`.

3. **Kesenjangan Integritas Relasional (FK Enforced vs. Logical Relationship):**
   - Sebagian relasi inti tidak ditegakkan di level DDL (mis. `orders` ↔ `finance_invoices` melalui `order_no` bersifat logis pada `schema.ts`, `service_pricing_configs` ↔ `services`/`samsat_offices` bersifat logis, serta `kas_kantor`/`pengeluaran`/`kas_messenger` ↔ `orders`/`finance_invoices` menggunakan kolom teks tanpa FK).
   - Sebaliknya, terdapat anomali DDL pada `orders.samsat_tujuan_id` yang memiliki constraint `FOREIGN KEY (samsat_tujuan_id) REFERENCES samsat_offices(id)` sekaligus `DEFAULT '-'` di definisi tabel awal (`schema.ts`), sehingga nilai non-null `'-'` bergantung pada penanganan aplikasi/seed atau nullifikasi agar tidak melanggar FK ketika `PRAGMA foreign_keys = ON`.
   - Hubungan antara `messenger_reimbursements` dan `pengeluaran`/`kas_messenger` asimetris di DDL: hanya `pengeluaran.reimbursement_id` yang memiliki FK ke `messenger_reimbursements(id)`.

4. **Arsitektur Migrasi Hibrida & Fragmentasi Kontrol Versi (`10`):**
   - Perubahan skema tersebar antara migrasi inline idempoten di `schema.ts`, migrasi terpisah yang auto-run (`2026-11-11-001`, `2026-11-19-001`, `2026-11-14-001`), migrasi manual CLI (`2026-11-15-001`), skrip SQL/TS yang belum terhubung ke startup (`2026-11-12-001-invoice-order-unique.ts`, `001_add_nopol_clean_functional_index.sql`), kontrak `DEFERRED` `M1–M5` (`phase3bContracts.ts`), serta `ALTER TABLE ADD COLUMN` defensif di runtime repository (`dbFinanceRepository.ts`, `dbWilayahRepository.ts`).

5. **Tabel Legacy, Tabel Tidak Dikonsumsi Penuh, dan Referensi Non-Schema:**
   - **Legacy / Deprecated:** `biaya_layanan`, `harga_dasar_samsat`, `aturan_estimasi`, dan `master_proses_samsat` hanya ditemukan dalam konteks seed/reset atau belum memiliki konsumen runtime aktif.
   - **Skema Terdefinisi namun Alur Aktif Berbeda:** `document_tickets` tidak dipakai oleh `documentTicketService.ts` (tiket preview/download memakai `Map` in-memory); penugasan kurir operasional aktif disimpan di `orders.data_json` alih-alih tabel relasional `messenger_tasks`; dan laporan laba-rugi runtime dihitung dinamis di `labaRugiCanonical.ts` alih-alih membaca `laba_rugi_snapshots`.
   - **Tabel Terhapus & Non-Schema:** `employee_accounts` telah di-`DROP` ke `users` namun masih dicek defensif oleh `permanentErasureService.ts`, sedangkan `payroll_history` (`dbEmployeeRepository.ts:260`) dan `order_messenger_tasks` (`dbOrderRepository.ts:936`) dirujuk dalam query kode tanpa definisi `CREATE TABLE` di `schema.ts`/`migrations/`.

---

## 5. Keterbatasan & Item Berstatus `Unknown` / `Partially confirmed`

| Item | Status | Penjelasan Singkat |
|---|---|---|
| Status migrasi & isi data pada DB operasional nyata | **Unknown** | Tidak dilakukan akses/query ke file SQLite produksi atau staging sesuai aturan Phase B. |
| Status eksekusi `2026-11-12-001` & `2026-11-15-001` di produksi | **Unknown** | `2026-11-12-001` tidak dipanggil di startup dan `2026-11-15-001` bersifat CLI manual; eksekusinya di DB live tidak diketahui. |
| Status `internal_transfers`, `order_documents`, `messenger_tasks`, `laba_rugi_snapshots`, `document_tickets` | **Partially confirmed** | Definisi DDL/seed/cleanup terverifikasi, namun keterlibatan endpoint/mutasi runtime penuhnya berada di luar cakupan mendalam Phase B dan perlu dicek pada Phase D/E/G. |
| Beberapa kolom historis/duplikat (`samsat_offices.id_biaya_layanan`, `nama_kantor`, `alamat_lengkap`, `aturan_estimasi.denda_swdkllj_formula`, `master_proses_samsat.deskripsi_klien`) | **Partially confirmed** | Definisi kolom terverifikasi di DDL, namun makna dan pemakaian aktifnya di alur bisnis modern belum sepenuhnya terkonfirmasi. |

---

## 6. Kepatuhan Batasan Ruang Lingkup Phase B

- **Tanpa Akses Database Nyata:** Tidak ada file `.sqlite`, `.db`, dump, maupun data operasional/staging yang dibuka atau di-query.
- **Tanpa Eksekusi Test / Build / Runtime:** Tidak menjalankan server, migrasi, seeding, unit test, `tsc`, maupun `eslint`.
- **Tanpa Eksposur Informasi Sensitif:** Tidak membaca berkas `.env`, token, kredensial admin, atau secret konfigurasi.
- **Tanpa Modifikasi Kode Aplikasi:** Tidak ada berkas pada `src/`, `server/`, atau `docs/user-manual/` yang diubah.

---

## 7. Rekomendasi Fase Berikutnya (**Phase C**)

Langkah logis berikutnya adalah mengeksekusi **Phase C — User Flow & Business Workflow** guna memetakan secara end-to-end:
1. Perjalanan pengguna per peran aktual (`administrator`, `admin`, `finance`, `messenger`) serta portal pelanggan publik.
2. Siklus order 8 tahap (`Verifikasi` hingga `Selesai`) termasuk mekanisme pending, koreksi duplikat, revisi biaya Stage 4–6, serta penugasan kurir.
3. Siklus transaksi keuangan (`Invoice` → `Payment Verification` → `Void` / `Settlement` / `Cashback` / `Kas Kantor` vs `Kas Messenger` → `Reimbursement`).
4. Diagram alur proses bisnis (*swimlane* / *flowchart* Mermaid) berbasis perilaku UI dan layanan backend aktual.
