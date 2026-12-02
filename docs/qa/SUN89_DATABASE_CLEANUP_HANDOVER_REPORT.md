# SUN89 — DATABASE CLEANUP & CLIENT HANDOVER REPORT

**Final Status:** **CLEANUP SUCCESSFUL WITH CONDITIONS**
**Tanggal Eksekusi:** 2026-11-26 (WIB)
**Commit Baseline:** `a5f7c9e93ccf6fedd174d4fc1de410d14b7bfe05` (`main`, tanpa perubahan source code dan tanpa commit/push baru)

---

## 1. Database Path Aktual

| Lingkungan | Database Path Aktual | Uploads Directory Aktual | Ukuran Akhir | SHA-256 Akhir |
| :--- | :--- | :--- | ---: | :--- |
| **Operational Database (OPDB)** | `D:\Project Sun89Biro Jasa\Be\sun89-birojasa-be\server\data\database.sqlite` | `D:\Project Sun89Biro Jasa\Be\sun89-birojasa-be\server\uploads` | `1.191.936` B | `32A9DDB324BA077B92059BEC5245E40813D85226E5E1F79E9998EE3360F9FAB8` |
| **Staging Database** | `C:\Users\mahes\AppData\Local\Temp\sun89_manual_staging\staging.sqlite` | `C:\Users\mahes\AppData\Local\Temp\sun89_manual_staging\uploads` | `1.187.840` B | `29218D44054400EC1CF2713D6B14B99F8A02059BB8F392363459963C0E36FFCF` |
| **Dev Sandbox (`npm run dev:all`)** | `C:\Users\mahes\AppData\Local\Temp\sun89_dev_sandbox\isolated_database.sqlite` | `C:\Users\mahes\AppData\Local\Temp\sun89_dev_sandbox\uploads` | `1.191.936` B | `32A9DDB324BA077B92059BEC5245E40813D85226E5E1F79E9998EE3360F9FAB8` |

---

## 2. Backup Locations & Retention

Seluruh backup pre-cleanup / pre-reset **tetap dipertahankan** (tidak dihapus maupun ditimpa):

- **OPDB Pre-Cleanup + Uploads**:
  `D:\Project Sun89Biro Jasa\Be\sun89-birojasa-be\server\backups\pre-handover-opdb_2026-11-26T02-39-06-609Z\`
  (`database.sqlite`, `uploads/`, `schema_metadata.json`, `backup_manifest.json`)
- **Staging Pre-Cleanup + Uploads**:
  `C:\Users\mahes\AppData\Local\Temp\sun89_staging_backups\pre-cleanup_2026-11-26T02-39-06-609Z\`
  (`staging.sqlite`, `uploads/`, `schema_metadata.json`, `backup_manifest.json`)
- **Dev Sandbox Pre-Reset + Uploads**:
  `C:\Users\mahes\AppData\Local\Temp\sun89_dev_sandbox_backups\pre-reset_2026-11-26T02-39-06-609Z\`
  (`isolated_database.sqlite`, `uploads/`, `schema_metadata.json`, `backup_manifest.json`)

**Prosedur Restore Singkat (jika diperlukan pemulihan):**
1. Hentikan proses backend/frontend yang mengakses database target.
2. Hapus/arsipkan file DB target beserta `-wal` dan `-shm`.
3. Salin file `.sqlite` dan folder `uploads/` dari folder backup di atas (atau gunakan `restoreDatabase` & `restoreUploads` di `server/src/utils/backupRestore.ts`).
4. Verifikasi dengan `PRAGMA integrity_check;`, `PRAGMA foreign_key_check;`, dan kecocokan checksum SHA-256 pada `backup_manifest.json`.

---

## 3. Backup SHA-256 dan Restore Verification (Hard Gate)

Seluruh snapshot dibuat dengan SQLite `VACUUM INTO` (crash-consistent dan mencakup halaman WAL aktif):

| Target | Source Size / SHA-256 | Backup Size / SHA-256 | Uploads Backup | Hasil Restore Verification (Terisolasi) |
| :--- | :--- | :--- | :--- | :--- |
| **OPDB** | `6.139.904` B<br>`A67D8E55A34066CDB90736D743A2926FFB55C37BBEAD844D490746420E3455E3` | `5.054.464` B<br>`DDD37BB190801F99A2B7030974A69A92C707CEFFFA4F7F5044A78BFDF12F134D` | 5 file (`1.196.986` B) | **PASS** (`integrity_check=ok`, `foreign_key_check=0`, 41 tabel & 5 file identik) |
| **Staging DB** | `1.302.528` B (+ WAL `894.072` B)<br>`1FBEA4553AF614DB54113B21080B65776ED5A25886D0540612F7D8BA3FAD8BFA` | `1.323.008` B<br>`B7BFC39EFE422B55DC182424E756625A99C68316CB8F3316F2299F462F24F745` | 9 file (`25.645` B) | **PASS** (`integrity_check=ok`, `foreign_key_check=0`, 43 tabel & 9 file identik) |
| **Dev Sandbox** | `3.936.256` B (+ WAL `4.808.072` B)<br>`E40590874384CDB066B36DD5562991906775975FCF58F90EDC24443E5029B4C3` | `4.005.888` B<br>`87B2A00A7C5F118D254D49D8AFB430C6FD0816E6E2739187767C8105EFE4BF67` | 13 file (`3.671.679` B) | **PASS** (`integrity_check=ok`, `foreign_key_check=0`, 44 tabel & 13 file identik) |

---

## 4. Record Count Sebelum dan Sesudah per Tabel

*(Kolom "Sebelum" mencatat baseline awal sebelum migrasi/cleanup; seluruh database pasca-cleanup memiliki 44 tabel.)*

| Tabel | OPDB Sebelum -> Sesudah | Staging Sebelum -> Sesudah | Dev Sandbox Sebelum -> Sesudah |
| :--- | ---: | ---: | ---: |
| `orders` | 5 -> **0** | 18 -> **0** | 7 -> **0** |
| `order_status_history` | 22 -> **0** | 5 -> **0** | 42 -> **0** |
| `order_documents` | 0 -> **0** | 3 -> **0** | 0 -> **0** |
| `order_timeline_processes` | 0 -> **0** | 0 -> **0** | 0 -> **0** |
| `order_corrections` | 0 -> **0** | 0 -> **0** | 0 -> **0** |
| `order_cost_revisions` | *(baru)* -> **0** | 1 -> **0** | 66 -> **0** |
| `document_tickets` | 0 -> **0** | 0 -> **0** | 0 -> **0** |
| `vehicles` | 0 -> **0** | 16 -> **0** | 0 -> **0** |
| `finance_invoices` | 5 -> **0** | 18 -> **0** | 6 -> **0** |
| `invoice_payments` | 4 *(6 pasca-migrasi)* -> **0** | 14 -> **0** | 14 -> **0** |
| `kas_kantor` | 1 *(3 pasca-migrasi)* -> **0** | 21 -> **0** | 10 -> **0** |
| `kas_messenger` | 0 -> **0** | 2 -> **0** | 0 -> **0** |
| `pengeluaran` | 0 -> **0** | 3 -> **0** | 0 -> **0** |
| `internal_transfers` | 0 -> **0** | 1 -> **0** | 0 -> **0** |
| `laba_rugi_snapshots` | 0 -> **0** | 1 -> **0** | 0 -> **0** |
| `cashback_history` | *(baru)* -> **0** | *(baru)* -> **0** | 1 -> **0** |
| `messenger_tasks` | 0 -> **0** | 5 -> **0** | 0 -> **0** |
| `messenger_reimbursements` | 0 -> **0** | 3 -> **0** | 0 -> **0** |
| `documents` | 4 -> **0** | 9 -> **0** | 25 -> **0** |
| `file_deletion_jobs` | 0 -> **0** | 0 -> **0** | 0 -> **0** |
| `customers` | 2 -> **0** | 6 -> **0** | 2 -> **0** |
| `customer_accounts` | 1 -> **0** | 2 -> **0** | 1 -> **0** |
| `users` | 6 -> **0** | 6 -> **0** | 5 -> **0** |
| `employees` | 6 -> **0** | 6 -> **0** | 5 -> **0** |
| `messengers` | 2 -> **0** | 3 -> **0** | 2 -> **0** |
| `audit_logs` | 261 -> **0** | 17 -> **0** | 420 -> **0** |
| `security_audit_logs` | 0 -> **0** | 0 -> **0** | 1 -> **0** |
| `notification_logs` | 23 -> **0** | 6 -> **0** | 92 -> **0** |
| `idempotency_keys` | 15 -> **0** | 2 -> **0** | 13 -> **0** |
| `service_pricing_configs` | 515 -> **0** | 16 -> **0** | 1031 -> **0** |
| `samsat_operational_tariffs` | 0 -> **0** | 4 -> **0** | 5 -> **0** |
| `payment_methods` | 5 -> **1** | 5 -> **1** | 4 -> **1** |
| `notification_settings` | 1 -> **1** (`[]`) | 1 -> **1** (`[]`) | 1 -> **1** (`[]`) |
| `role_permissions` | 3 -> **3** | 3 -> **3** | 3 -> **3** |
| `services` | 8 -> **8** | 8 -> **8** | 8 -> **8** |
| `biaya_layanan` | 7 -> **7** | 7 -> **7** | 7 -> **7** |
| `harga_dasar_samsat` | 12 -> **12** | 12 -> **12** | 12 -> **12** |
| `aturan_estimasi` | 7 -> **7** | 7 -> **7** | 7 -> **7** |
| `estimation_templates` | 10 -> **10** | 10 -> **10** | 10 -> **10** |
| `master_proses_samsat` | 15 -> **15** | 15 -> **15** | 15 -> **15** |
| `samsat_pricing` | 29 -> **29** | 29 -> **29** | 29 -> **29** |
| `samsat_offices` | 515 -> **515** | 515 -> **515** | 515 -> **515** |
| `wilayah_administratif` | 514 -> **514** | 514 -> **514** | 514 -> **514** |
| `schema_migrations` | *(0)* -> **1** | 2 -> **2** | 2 -> **1** |

---

## 5. Daftar Tabel yang Dibersihkan

Seluruh data transaksi/demo dibersihkan dalam 1 transaksi atomik dengan `PRAGMA foreign_keys = ON` (urutan Child -> Parent):
- `file_deletion_jobs`, `idempotency_keys`, `audit_logs`, `security_audit_logs`, `notification_logs`
- `cashback_history`, `invoice_payments`, `internal_transfers`, `pengeluaran`
- `order_cost_revisions`, `order_corrections`, `order_documents`, `order_timeline_processes`, `order_status_history`, `document_tickets`, `laba_rugi_snapshots`, `messenger_tasks`
- `messenger_reimbursements`, `kas_messenger`, `kas_kantor`
- `documents`, `finance_invoices`, `orders`
- `vehicles`, `customer_accounts`, `customers`
- `messengers`, `users`, `employees`
- `service_pricing_configs` (515 baris legacy `'perpanjangan-1-tahun'` di OPDB; seluruh 16 baris sintetis di Staging), `samsat_operational_tariffs` (Staging)
- `payment_methods` (seluruh rekening bank & QRIS SUN89 / contoh; mempertahankan `pm-cash`)
- `notification_settings` (`recipient_emails` dikosongkan menjadi `'[]'`)
- `sqlite_sequence` direset untuk tabel transaksi yang dikosongkan.

---

## 6. Master Data yang Dipertahankan

Seluruh master data & RBAC terverifikasi utuh 100% di OPDB, Staging, dan Dev Sandbox:
- `services` (8), `biaya_layanan` (7), `harga_dasar_samsat` (12), `aturan_estimasi` (7), `estimation_templates` (10), `master_proses_samsat` (15), `samsat_pricing` (29), `samsat_offices` (515 termasuk placeholder `'-'`), `wilayah_administratif` (514), `role_permissions` (3: `admin`, `finance`, `messenger`), dan `notification_settings` (`id='global'`, email dikosongkan `[]`).

---

## 7. Akun yang Dihapus

- **OPDB (6 `users`, 6 `employees`, 2 `messengers`, 2 `customers`, 1 `customer_accounts`)**:
  - Users: `svp@birojasa.com` (`EMP-0001`), `admin@birojasa.com` (`EMP-0002`), `finance@birojasa.com` (`EMP-0003`), `budi.messenger@birojasa.com` (`EMP-0004`, `MSG-0001`), `andi.messenger@birojasa.com` (`EMP-0005`, `MSG-0002`), dan akun duplikat `messenger@birojasa.com` (`EMP-0006` / Budi Santoso).
  - Customers demo: `CUST-0001` (`PT Mitra Graha Sentosa`), `CUST-0002` (`Hendrawan Pratama`), dan `ACCT-CUST-0002`.
- **Staging DB**: Seluruh 6 akun `*.demo@contoh.local` (`EMP-0001..0006`, `MSG-0001..0003`), 6 customer demo, dan 2 akun portal demo.
- **Dev Sandbox**: Direset penuh dari OPDB bersih (seluruh 5 user, 5 employee, 2 messenger, dan 2 customer demo sandbox lama dihapus).

---

## 8. Payment Methods yang Dihapus dan Dipertahankan

- **Dihapus pada OPDB**: `pm-bca` (`Transfer BCA`), `pm-bri` (`Transfer BRI`), `pm-mandiri` (`Transfer Mandiri`), `pm-qris` (`QRIS`).
- **Dihapus pada Staging**: `pm-contoh-a`, `pm-contoh-b`, `pm-qris-contoh`, `pm-contoh-nonaktif`.
- **Dipertahankan**: `pm-cash` (`Cash` / `Tunai`, status `Aktif` di OPDB & Dev Sandbox; `Tunai (Kas Kantor)` / `Tunai`, status `Aktif` di Staging DB).

---

## 9. Upload Files yang Dihapus

- **OPDB (`server/uploads/`, 4 file dihapus, `.gitkeep` dipertahankan)**:
  - `a43de230-8a4e-46a0-aea6-8b2d6f64ca16.pdf` (`1.130.010` B)
  - `ba9baa04-dc5d-4257-9906-cd6319f52836.jpg` (`24.501` B)
  - `c5bb1524-ab3a-4ab7-b0f3-869459fe915a.jpg` (`24.501` B)
  - `dba72a9c-5acc-4aab-a379-53638853c8e6.jpg` (`17.974` B)
- **Staging (`%TEMP%\sun89_manual_staging\uploads\`, 9 file dihapus)**:
  - `1f1aa663-b7e7-4b05-987d-b39895957115.jpg`, `ff9b3cbd-9862-408e-957b-8eaf48799d86.jpg`, serta 7 file `stg-sample-*`.
- **Dev Sandbox**: Seluruh 13 file upload sandbox lama dihapus bersih saat reset direktori (tersisa `.gitkeep`).

---

## 10. Schema Migration Status

- `initDatabase({ runSchema: true, allowOperationalWrite: true })` dijalankan resmi pada **OPDB** dan **Staging DB** pasca-backup.
- Kedua database (plus Dev Sandbox hasil salinan OPDB) kini memiliki **44 tabel** lengkap termasuk `cashback_history`, `order_cost_revisions`, dan `schema_migrations` (`2026-11-19-001-order-cost-revisions` tercatat diterapkan pada `2026-11-26 02:40:46 UTC` pada OPDB).

---

## 11. OPDB, Staging, Dev Sandbox Integrity

- **OPDB**: `PRAGMA integrity_check = ok`, `PRAGMA foreign_key_check = 0 rows`, WAL truncated + `VACUUM` bersih (`1.191.936` B).
- **Staging DB**: `PRAGMA integrity_check = ok`, `PRAGMA foreign_key_check = 0 rows`, WAL truncated + `VACUUM` bersih (`1.187.840` B).
- **Dev Sandbox DB**: `PRAGMA integrity_check = ok`, `PRAGMA foreign_key_check = 0 rows`, identik byte-per-byte dengan OPDB bersih (`32A9DDB324BA077B92059BEC5245E40813D85226E5E1F79E9998EE3360F9FAB8`).

---

## 12. Application Smoke Test (Terisolasi pada Salinan Sementara)

Dijalankan terhadap salinan sementara OPDB bersih di `%TEMP%` agar **OPDB, Staging DB, dan Dev Sandbox DB tetap 0 transaksi dan 0 user**:
- **Backend Health**: `/api/health/live` -> `200` (`status: "ok"`), `/api/health/ready` -> `200` (`status: "ready"`, DB & storage `healthy`).
- **Frontend Loading**: Vite dev server merespons `200 OK` dengan shell HTML aplikasi.
- **Data Master & Status Kosong**:
  - `GET /api/services` (`200`): `8` layanan kanonik tampil.
  - `GET /api/samsat/offices` (`200`): `515` kantor Samsat tampil.
  - `GET /api/pricing/samsat` (`200`): `29` komponen Samsat tampil.
  - `GET /api/pricing/services` (`200`): `0` (konfigurasi tarif wilayah lama sudah bersih).
  - `GET /api/payment-methods` (`200`): `1` (`pm-cash` Cash/Tunai Aktif).
  - `GET /api/orders` (`200`): 8 stage seluruhnya `Array(0)` (kosong).
  - `GET /api/finance/invoices` (`200`), `GET /api/finance/kas-kantor` (`200`), `GET /api/finance/kas-messenger` (`200`): seluruhnya `0` transaksi (kosong).
- **Temuan Kritis Uji Login Saat Boot (`Condition`)**:
  - `server/src/app.ts` baris 47 memanggil `seedDatabase()` **tanpa kondisi** setiap kali server start. Ketika backend dinyalakan pada salinan DB bersih yang berisi `0` `users` & `0` `customers`, `seedDatabase()` otomatis mengisi kembali 6 user default (`svp@birojasa.com` dengan password `admin123`) serta 2 customer demo (`CUST-0001`, `CUST-0002`), sehingga login default berhasil alih-alih ditolak.
  - Karena aturan cleanup melarang modifikasi source code tanpa persetujuan terpisah, temuan ini dicatat sebagai **prasyarat wajib sebelum server dinyalakan di lingkungan klien**. OPDB, Staging DB, dan Dev Sandbox DB sendiri tidak terpengaruh dan tetap memiliki `0` user & `0` customer.

---

## 13. Provisioning Checklist Akun Klien Baru

**PENTING — Lakukan urutan ini SEBELUM menyalakan aplikasi backend untuk klien** (kecuali `seedDatabase()` telah dinonaktifkan lewat patch kode terpisah):

1. **Konfigurasi Environment Produksi (`.env`)**:
   - Buat `.env` dari `.env.example` / `deploy/.env.production.template`.
   - Atur `NODE_ENV=production`, `DB_PATH`, `UPLOAD_DIR`, `BACKUP_DIR`, `CORS_ORIGIN`.
   - Set `JWT_SECRET` acak minimal 32–64 byte (`openssl rand -hex 32`).
   - Atur konfigurasi SMTP jika notifikasi email diaktifkan, lalu isi alamat email admin klien di `notification_settings`.
2. **Buat Administrator Pertama (`employees` + `users`)**:
   - Insert 1 baris ke `employees` (misal `EMP-0001` dengan `jabatan = 'SVP'`, `status_karyawan = 'TETAP'`).
   - Generate `password_salt` dan `password_hash` PBKDF2-SHA512 menggunakan `hashPassword()` dari `server/src/utils/crypto.ts` (jangan gunakan `admin123`).
   - Insert user administrator ke `users` dengan **`role = 'administrator'`** (wajib `'administrator'`, bukan `'svp'`, agar lolos semua guard RBAC seperti `requireRoles("administrator", ...)`), `jabatan = 'SVP'`, `employee_id = 'EMP-0001'`, `status = 'Aktif'`.
3. **Tangani Auto-Seed `customers` (`seed.ts`)**:
   - Karena `seedDatabase()` di `app.ts` juga memeriksa `customers.count === 0` saat boot, disarankan **menonaktifkan panggilan auto-seed demo `customers`/`users` pada mode produksi** lewat persetujuan patch kode terpisah, atau memasukkan minimal 1 record customer resmi klien ke `customers` sebelum boot pertama.
4. **Provisioning Staff & Rekening Resmi Klien (via Admin UI setelah login Admin Pertama)**:
   - Buat akun staff (`Admin`, `Finance`, `Messenger`) melalui menu Manajemen User & Karyawan sesuai `role_permissions` (`admin`, `finance`, `messenger`).
   - Tambahkan rekening bank / QRIS resmi perusahaan klien melalui Master Metode Pembayaran (saat ini hanya `Cash` yang aktif).
   - Atur tarif wilayah `service_pricing_configs` memakai `service_id` kanonik (`svc-perp-1th`, dst.) dan tetapkan `notification_settings.recipient_emails`.

---

## 14. Risiko & Pekerjaan yang Belum Selesai (Conditions)

1. **`server/src/app.ts:47` & `server/src/database/seed.ts` (Kondisi Utama)**:
   - Startup server masih menjalankan `seedDatabase()` otomatis ketika `users === 0` atau `customers === 0`. Belum dimodifikasi karena larangan mengubah source code pada tahap cleanup. Wajib diselesaikan lewat provisioning akun + customer sebelum boot **atau** patch terpisah untuk menonaktifkan demo seed.
2. **File `.env` Produksi & `JWT_SECRET`**: Belum tersedia di root repo (hanya `.env.example`), harus dibuat saat deployment server klien.
3. **Konfigurasi Tarif Layanan Wilayah & Rekening Bank Klien**: Sengaja dikosongkan (`service_pricing_configs = 0`, hanya `pm-cash` aktif) untuk diisi konfigurasi resmi milik klien.
4. **Sisa Direktori Temp QA/Debug di `$env:TEMP`**: Folder lama seperti `sun89_dbg_*` / `sun89_rehearsal_*` di `%TEMP%` tidak termasuk target cleanup database klien dan masih ada di disk lokal developer jika ingin dibersihkan manual.
