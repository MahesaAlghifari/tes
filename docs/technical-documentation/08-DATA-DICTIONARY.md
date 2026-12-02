# 08 — Kamus Data Lengkap (*Data Dictionary*)

> **Basis Bukti:** Inspeksi statis definisi skema efektif pada `server/src/database/schema.ts`, skrip migrasi di `server/src/database/migrations/*.ts`, serta referensi tabel pada `server/src/repositories/*.ts`.  
> **Cakupan:** Seluruh **43 tabel** yang terdefinisi di source code (`41` tabel dari `initializeSchema`, `1` tabel dari `2026-11-19-001-order-cost-revisions.ts`, dan `1` tabel tracking `schema_migrations`), dikelompokkan menjadi **9 domain** agar selaras dengan [`06-DATABASE-OVERVIEW.md`](./06-DATABASE-OVERVIEW.md). Untuk struktur JSON pada kolom bertipe `*_json` / `data_json` / `requirements`, lihat [`09-JSON-AND-SEMISTRUCTURED-DATA.md`](./09-JSON-AND-SEMISTRUCTURED-DATA.md).

---

## Daftar Isi Domain & Tabel

1. **Domain 1 — Authentication, Users & Employees (3 Tabel + 1 Dropped):** `employees`, `users`, `role_permissions` *(legacy dropped: `employee_accounts`)*
2. **Domain 2 — Customer Portal & Vehicles (3 Tabel):** `customers`, `customer_accounts`, `vehicles`
3. **Domain 3 — Orders & Operations (5 Tabel):** `orders`, `order_status_history`, `order_timeline_processes`, `order_cost_revisions`, `order_corrections`
4. **Domain 4 — Messenger & Disbursement (3 Tabel):** `messengers`, `messenger_tasks`, `messenger_reimbursements`
5. **Domain 5 — Finance & Cash Ledgers (8 Tabel):** `payment_methods`, `finance_invoices`, `invoice_payments`, `kas_kantor`, `pengeluaran`, `kas_messenger`, `internal_transfers`, `laba_rugi_snapshots`
6. **Domain 6 — Master Data, Pricing & Estimation (11 Tabel):** `services`, `wilayah_administratif`, `samsat_offices`, `samsat_pricing`, `samsat_operational_tariffs`, `service_pricing_configs`, `estimation_templates`, *(legacy/non-aktif)* `biaya_layanan`, `harga_dasar_samsat`, `aturan_estimasi`, `master_proses_samsat`
7. **Domain 7 — Documents & Ticket Streaming (3 Tabel):** `documents`, `order_documents`, `document_tickets`
8. **Domain 8 — Audit Logs & Notifications (4 Tabel):** `audit_logs`, `security_audit_logs`, `notification_settings`, `notification_logs`
9. **Domain 9 — System, Idempotency & Migrations (3 Tabel):** `idempotency_keys`, `file_deletion_jobs`, `schema_migrations`
10. **Catatan Khusus: Tabel Terhapus & Referensi Non-Schema:** `employee_accounts`, `payroll_history`, `order_messenger_tasks`

> **Catatan Konvensi Kamus Data:**
> - **Nullable:** `NOT NULL` vs `NULL` *(di SQLite kolom tanpa `NOT NULL` secara efektif nullable kecuali `INTEGER PRIMARY KEY`)*.
> - **Key:** `PK` (Primary Key), `FK` (Foreign Key dengan `REFERENCES`), `UQ` (Unique Constraint / Unique Index), `CHK` (Check Constraint).
> - **Indeks:** Indeks sekunder yang teridentifikasi dari source dicantumkan di bawah setiap tabel; indeks bawaan SQLite `sqlite_autoindex_*` untuk PK/`UNIQUE` tidak ditulis ulang terpisah.

---

## Domain 1 — Authentication, Users & Employees

### 1. `employees`

- **Definisi Sumber:** `server/src/database/schema.ts:256–272`
- **Jumlah Kolom:** 15 | **FK:** 0 | **Status Penggunaan:** **Confirmed (Aktif)**
- **Peran & Kepemilikan:** Data master karyawan (Admin, Finance, SVP/Administrator, Messenger) yang menjadi jangkar identitas ke `users`, `messengers`, `orders`, serta kolom relasional `*_employee_id`.

| Kolom | Tipe | Nullable | Key | Default | Deskripsi & Penggunaan | Evidence |
|---|---|---|---|---|---|---|
| `id` | `TEXT` | `NOT NULL` | `PK` | — | Identifier unik karyawan. | `schema.ts:257` |
| `nik_ktp` | `TEXT` | `NOT NULL` | `UQ` | — | Nomor Induk Kependudukan (KTP), unik per karyawan. | `schema.ts:258` |
| `nama_lengkap` | `TEXT` | `NOT NULL` | — | — | Nama lengkap karyawan. | `schema.ts:259` |
| `no_hp` | `TEXT` | `NOT NULL` | — | — | Nomor telepon / HP karyawan. | `schema.ts:260` |
| `tgl_lahir` | `TEXT` | `NOT NULL` | — | — | Tanggal lahir karyawan (format teks ISO/tanggal). | `schema.ts:261` |
| `wilayah` | `TEXT` | `NOT NULL` | — | — | Wilayah kerja atau penugasan karyawan. | `schema.ts:262` |
| `alamat_domisili` | `TEXT` | `NOT NULL` | — | — | Alamat tempat tinggal karyawan. | `schema.ts:263` |
| `jabatan` | `TEXT` | `NOT NULL` | — | — | Jabatan organisasi karyawan (mis. `ADMIN`, `FINANCE`, `MESSENGER`, `SVP`). | `schema.ts:264` |
| `avatar_url` | `TEXT` | `NULL` | — | — | URL atau path foto profil karyawan. | `schema.ts:265` |
| `gaji_pokok` | `REAL` | `NOT NULL` | — | `0` | Nominal gaji pokok karyawan. | `schema.ts:266` |
| `status_karyawan` | `TEXT` | `NOT NULL` | — | `'TETAP'` | Status kepegawaian (bawaan `'TETAP'`). | `schema.ts:267` |
| `tanggal_bergabung` | `TEXT` | `NULL` | — | — | Tanggal mulai bergabung karyawan. | `schema.ts:268` |
| `jenis_kelamin` | `TEXT` | `NULL` | — | `'Laki-laki'` | Jenis kelamin karyawan. | `schema.ts:269` |
| `created_at` | `TEXT` | `NOT NULL` | — | `(datetime('now'))` | Waktu pencatatan baris. | `schema.ts:270` |
| `updated_at` | `TEXT` | `NOT NULL` | — | `(datetime('now'))` | Waktu pembaruan terakhir baris. | `schema.ts:271` |

- **Constraints & Indexes:** `UNIQUE(nik_ktp)`, indeks `idx_employees_nik` (`nik_ktp`), `idx_employees_wilayah` (`wilayah`), `idx_employees_jabatan` (`jabatan`).

---

### 2. `users`

- **Definisi Sumber:** `server/src/database/schema.ts:278–292`, `1494–1604` (konsolidasi dari `employee_accounts`)
- **Jumlah Kolom:** 13 | **FK:** 1 | **Status Penggunaan:** **Confirmed (Aktif)**
- **Peran & Kepemilikan:** Akun autentikasi internal (JWT & PBKDF2-SHA512) untuk login panel SUN89 Admin dan Messenger Workspace.

| Kolom | Tipe | Nullable | Key | Default | Deskripsi & Penggunaan | Evidence |
|---|---|---|---|---|---|---|
| `id` | `INTEGER` | `NOT NULL` | `PK` | `AUTOINCREMENT` | ID numerik unik akun pengguna internal. | `schema.ts` |
| `employee_id` | `TEXT` | `NULL` | `FK`, `UQ` | — | Relasi 1:1 opsional ke `employees(id)` dengan `ON DELETE SET NULL`. | `schema.ts` |
| `email` | `TEXT` | `NOT NULL` | `UQ` | — | Email login unik akun internal. | `schema.ts` |
| `password_hash` | `TEXT` | `NOT NULL` | — | — | Hash kata sandi (PBKDF2-SHA512). | `schema.ts` |
| `password_salt` | `TEXT` | `NOT NULL` | — | — | Salt kriptografis per pengguna untuk verifikasi kata sandi. | `schema.ts` |
| `nama` | `TEXT` | `NOT NULL` | — | — | Nama tampilan akun pengguna. | `schema.ts` |
| `jabatan` | `TEXT` | `NOT NULL` | — | `'ADMIN'` | Label jabatan akun pengguna. | `schema.ts` |
| `role` | `TEXT` | `NOT NULL` | — | `'admin'` | Peran otorisasi RBAC (mis. `administrator`, `admin`, `finance`, `messenger`, atau historis `svp`). | `schema.ts`, `2026-11-15-001` |
| `status` | `TEXT` | `NOT NULL` | — | `'Aktif'` | Status aktif/nonaktif akun untuk verifikasi login real-time. | `schema.ts` |
| `avatar_url` | `TEXT` | `NULL` | — | — | URL/path avatar pengguna. | `schema.ts` |
| `last_login_at` | `TEXT` | `NULL` | — | — | Timestamp keberhasilan login terakhir. | `schema.ts` |
| `created_at` | `TEXT` | `NOT NULL` | — | `(datetime('now'))` | Waktu pembuatan akun. | `schema.ts` |
| `updated_at` | `TEXT` | `NOT NULL` | — | `(datetime('now'))` | Waktu pembaruan terakhir akun. | `schema.ts` |

- **Constraints & Indexes:** `FK employee_id -> employees(id) ON DELETE SET NULL`, `UNIQUE(employee_id)`, `UNIQUE(email)`; indeks `idx_users_email` (`email`, UNIQUE), `idx_users_employee_id` (`employee_id`, UNIQUE), `idx_users_role` (`role`), `idx_users_status` (`status`).

---

### 3. `role_permissions`

- **Definisi Sumber:** `server/src/database/schema.ts:757–762`
- **Jumlah Kolom:** 4 | **FK:** 0 | **Status Penggunaan:** **Confirmed (Aktif)**
- **Peran & Kepemilikan:** Menyimpan konfigurasi matriks hak akses dinamis (RBAC) per peran yang dikelola melalui `dbPermissionRepository.ts` dan dimutakhirkan oleh migrasi `2026-11-14-001`.

| Kolom | Tipe | Nullable | Key | Default | Deskripsi & Penggunaan | Evidence |
|---|---|---|---|---|---|---|
| `role` | `TEXT` | `NOT NULL` | `PK` | — | Nama peran RBAC (`admin`, `finance`, `messenger`, `administrator`, dll.). | `schema.ts:758` |
| `permissions_json` | `TEXT` | `NOT NULL` | — | — | Objek JSON berisi flag modul/aksi peran (lihat Dokumen `09`). | `schema.ts:759` |
| `updated_at` | `TEXT` | `NOT NULL` | — | `(datetime('now'))` | Timestamp perubahan izin terakhir. | `schema.ts:760` |
| `updated_by` | `TEXT` | `NULL` | — | — | Identitas aktor pengubah konfigurasi izin. | `schema.ts:761` |

- **Constraints & Indexes:** Primary key pada `role`; tidak terdapat indeks sekunder eksplisit tambahan.

---

## Domain 2 — Customer Portal & Vehicles

### 4. `customers`

- **Definisi Sumber:** `server/src/database/schema.ts:298–315`
- **Jumlah Kolom:** 16 | **FK:** 0 | **Status Penggunaan:** **Confirmed (Aktif)**
- **Peran & Kepemilikan:** Profil pelanggan perorangan atau korporat beserta alamat terstruktur untuk pembuatan order dan portal pelanggan publik.

| Kolom | Tipe | Nullable | Key | Default | Deskripsi & Penggunaan | Evidence |
|---|---|---|---|---|---|---|
| `id` | `TEXT` | `NOT NULL` | `PK` | — | Identifier unik pelanggan. | `schema.ts:299` |
| `tipe_pelanggan` | `TEXT` | `NOT NULL` | — | `'PERORANGAN'` | Klasifikasi tipe pelanggan (mis. `'PERORANGAN'`, korporat/mitra). | `schema.ts:300` |
| `nama_lengkap` | `TEXT` | `NOT NULL` | — | — | Nama lengkap pelanggan. | `schema.ts:301` |
| `nomor_wa` | `TEXT` | `NOT NULL` | — | — | Nomor WhatsApp utama pelanggan. | `schema.ts:302` |
| `email` | `TEXT` | `NULL` | — | — | Alamat email pelanggan (opsional). | `schema.ts:303` |
| `provinsi` | `TEXT` | `NULL` | — | — | Nama provinsi alamat pelanggan. | `schema.ts:304` |
| `kota_kabupaten` | `TEXT` | `NULL` | — | — | Nama kota/kabupaten alamat pelanggan. | `schema.ts:305` |
| `kecamatan` | `TEXT` | `NULL` | — | — | Nama kecamatan alamat pelanggan. | `schema.ts:306` |
| `desa_kelurahan` | `TEXT` | `NULL` | — | — | Nama desa/kelurahan alamat pelanggan. | `schema.ts:307` |
| `rt_rw` | `TEXT` | `NULL` | — | — | Informasi RT/RW alamat pelanggan. | `schema.ts:308` |
| `no_rumah` | `TEXT` | `NULL` | — | — | Nomor rumah alamat pelanggan. | `schema.ts:309` |
| `patokan` | `TEXT` | `NULL` | — | — | Patokan lokasi alamat penjemputan/pengantaran. | `schema.ts:310` |
| `detail_alamat` | `TEXT` | `NULL` | — | — | Alamat lengkap atau keterangan tambahan. | `schema.ts:311` |
| `link_google_maps` | `TEXT` | `NULL` | — | — | Tautan lokasi Google Maps pelanggan. | `schema.ts:312` |
| `created_at` | `TEXT` | `NOT NULL` | — | `(datetime('now'))` | Waktu pendaftaran data pelanggan. | `schema.ts:313` |
| `updated_at` | `TEXT` | `NOT NULL` | — | `(datetime('now'))` | Waktu pembaruan terakhir data pelanggan. | `schema.ts:314` |

- **Constraints & Indexes:** Indeks `idx_customers_wa` (`nomor_wa`), `idx_customers_nama` (`nama_lengkap`), `idx_customers_tipe` (`tipe_pelanggan`).

---

### 5. `customer_accounts`

- **Definisi Sumber:** `server/src/database/schema.ts:321–332`
- **Jumlah Kolom:** 9 | **FK:** 1 | **Status Penggunaan:** **Confirmed (Aktif via Public/User Portal)**
- **Peran & Kepemilikan:** Kredensial autentikasi akun pelanggan untuk akses portal publik (`/api/v1/public/*`).

| Kolom | Tipe | Nullable | Key | Default | Deskripsi & Penggunaan | Evidence |
|---|---|---|---|---|---|---|
| `id` | `TEXT` | `NOT NULL` | `PK` | — | Identifier unik akun portal pelanggan. | `schema.ts:322` |
| `customer_id` | `TEXT` | `NOT NULL` | `FK` | — | Referensi pemilik profil di `customers(id)`. | `schema.ts:323` |
| `email` | `TEXT` | `NOT NULL` | `UQ` | — | Email login unik pelanggan portal publik. | `schema.ts:324` |
| `password_hash` | `TEXT` | `NOT NULL` | — | — | Hash kata sandi akun pelanggan. | `schema.ts:325` |
| `password_salt` | `TEXT` | `NULL` | — | — | Salt kriptografis kata sandi (nullable pada skema). | `schema.ts:326` |
| `status_akun` | `TEXT` | `NOT NULL` | — | `'AKTIF'` | Status aktif akun portal pelanggan. | `schema.ts:327` |
| `last_login_at` | `TEXT` | `NULL` | — | — | Timestamp login terakhir portal pelanggan. | `schema.ts:328` |
| `created_at` | `TEXT` | `NOT NULL` | — | `(datetime('now'))` | Waktu pembuatan akun. | `schema.ts:329` |
| `updated_at` | `TEXT` | `NOT NULL` | — | `(datetime('now'))` | Waktu pembaruan terakhir akun. | `schema.ts:330` |

- **Constraints & Indexes:** `FK customer_id -> customers(id) ON DELETE CASCADE`, `UNIQUE(email)`; indeks `idx_cust_accounts_email` (`email`), `idx_cust_accounts_cust` (`customer_id`).

---

### 6. `vehicles`

- **Definisi Sumber:** `server/src/database/schema.ts:337–350`
- **Jumlah Kolom:** 12 | **FK:** 1 | **Status Penggunaan:** **Confirmed (Aktif via Public/Order)**
- **Peran & Kepemilikan:** Registrasi unit kendaraan (R4/R2) milik pelanggan yang dapat direferensikan oleh `orders`.

| Kolom | Tipe | Nullable | Key | Default | Deskripsi & Penggunaan | Evidence |
|---|---|---|---|---|---|---|
| `id` | `TEXT` | `NOT NULL` | `PK` | — | Identifier unik kendaraan. | `schema.ts:338` |
| `customer_id` | `TEXT` | `NOT NULL` | `FK` | — | Pemilik kendaraan di `customers(id)`. | `schema.ts:339` |
| `nopol` | `TEXT` | `NOT NULL` | `UQ` | — | Nomor polisi / plat kendaraan unik. | `schema.ts:340` |
| `r4_r2` | `TEXT` | `NOT NULL` | `CHK` | — | Klasifikasi roda kendaraan: `'R4'` atau `'R2'`. | `schema.ts:341` |
| `merk` | `TEXT` | `NULL` | — | — | Merek kendaraan. | `schema.ts:342` |
| `model` | `TEXT` | `NULL` | — | — | Model/tipe kendaraan. | `schema.ts:343` |
| `tahun_pembuatan` | `INTEGER` | `NULL` | — | — | Tahun pembuatan kendaraan. | `schema.ts:344` |
| `warna` | `TEXT` | `NULL` | — | — | Warna kendaraan. | `schema.ts:345` |
| `nomor_rangka` | `TEXT` | `NULL` | — | — | Nomor rangka kendaraan. | `schema.ts:346` |
| `nomor_mesin` | `TEXT` | `NULL` | — | — | Nomor mesin kendaraan. | `schema.ts:347` |
| `nama_pemilik_stnk` | `TEXT` | `NOT NULL` | — | — | Nama pemilik yang tertera di STNK. | `schema.ts:348` |
| `created_at` | `TEXT` | `NULL` | — | `(datetime('now'))` | Timestamp pencatatan kendaraan. | `schema.ts:349` |

- **Constraints & Indexes:** `FK customer_id -> customers(id)`, `UNIQUE(nopol)`, `CHECK(r4_r2 IN ('R4', 'R2'))`; indeks `idx_vehicles_customer` (`customer_id`), `idx_vehicles_nopol` (`nopol`).

---

## Domain 3 — Orders & Operations

### 7. `orders`

- **Definisi Sumber:** `server/src/database/schema.ts:355–386`, `1275–1314`
- **Jumlah Kolom:** 34 | **FK:** 6 | **Status Penggunaan:** **Confirmed (Inti Aktif)**
- **Peran & Kepemilikan:** Tabel transaksi utama seluruh operasional layanan biro jasa (siklus 8 tahap dari Verifikasi hingga Selesai, metadata biaya & status pembayaran, serta payload lengkap pada `data_json`).

| Kolom | Tipe | Nullable | Key | Default | Deskripsi & Penggunaan | Evidence |
|---|---|---|---|---|---|---|
| `order_no` | `TEXT` | `NOT NULL` | `PK` | — | Nomor order unik (kunci primer utama lintas sistem). | `schema.ts:356` |
| `customer` | `TEXT` | `NOT NULL` | — | — | Nama pelanggan terdenormalisasi untuk tampilan/pencarian cepat. | `schema.ts:357` |
| `nomor_hp` | `TEXT` | `NOT NULL` | — | — | Nomor HP/WhatsApp pelanggan terdenormalisasi. | `schema.ts:358` |
| `layanan` | `TEXT` | `NOT NULL` | — | — | Nama layanan yang dipesan. | `schema.ts:359` |
| `nopol` | `TEXT` | `NOT NULL` | — | — | Nomor polisi kendaraan pada order. | `schema.ts:360` |
| `current_step` | `INTEGER` | `NOT NULL` | — | `1` | Nomor langkah workflow aktif (`1` s.d. `8`). | `schema.ts:361` |
| `current_stage_name` | `TEXT` | `NOT NULL` | — | `'Verifikasi'` | Nama tahap workflow saat ini. | `schema.ts:362` |
| `payment_status` | `TEXT` | `NOT NULL` | — | `'Belum Lunas'` | Ringkasan status pembayaran order. | `schema.ts:363` |
| `total_biaya` | `REAL` | `NOT NULL` | — | `0` | Total biaya order keseluruhan. | `schema.ts:364` |
| `is_archived` | `INTEGER` | `NOT NULL` | — | `0` | Flag arsip order (`0` aktif, `1` terarsip). | `schema.ts:365` |
| `data_json` | `TEXT` | `NOT NULL` | — | — | Dokumen JSON lengkap objek `OrderData` (lihat Dokumen `09`). | `schema.ts:366` |
| `created_at` | `TEXT` | `NOT NULL` | — | `(datetime('now'))` | Waktu pembuatan order. | `schema.ts:367` |
| `updated_at` | `TEXT` | `NOT NULL` | — | `(datetime('now'))` | Waktu pembaruan terakhir order. | `schema.ts:368` |
| `service_id` | `TEXT` | `NULL` | `FK` | — | Referensi ke `services(id)`. | `schema.ts` |
| `tanggal_masuk_berkas` | `TEXT` | `NULL` | — | — | Tanggal masuk berkas fisik order. | `schema.ts` |
| `samsat_asal` | `TEXT` | `NULL` | — | — | Nama kantor Samsat asal terdenormalisasi. | `schema.ts` |
| `samsat_tujuan` | `TEXT` | `NULL` | — | `'-'` | Nama kantor Samsat tujuan terdenormalisasi (untuk layanan mutasi). | `schema.ts` |
| `customer_id` | `TEXT` | `NULL` | `FK` | — | Referensi ke `customers(id)`. | `schema.ts` |
| `vehicle_id` | `TEXT` | `NULL` | `FK` | — | Referensi ke `vehicles(id)`. | `schema.ts` |
| `samsat_asal_id` | `TEXT` | `NULL` | `FK` | — | Referensi ke `samsat_offices(id)` untuk Samsat asal. | `schema.ts` |
| `samsat_tujuan_id` | `TEXT` | `NULL` | `FK` | `'-'` | Referensi ke `samsat_offices(id)` untuk Samsat tujuan. *(Nilai default `'-'` perlu dijaga agar tidak memicu pelanggaran FK bila bukan `NULL`).* | `schema.ts` |
| `cashback_mitra` | `REAL` | `NULL` | — | `0` | Nominal cashback/komisi mitra terkait order. | `schema.ts` |
| `channel_order` | `TEXT` | `NULL` | — | `'LOKET_ADMIN'` | Kanal sumber masuk order (mis. `'LOKET_ADMIN'`, portal publik). | `schema.ts` |
| `created_by_employee_id` | `TEXT` | `NULL` | `FK` | — | Referensi ke `employees(id)` pembuat order. | `schema.ts` |
| `biaya_antar_jemput` | `REAL` | `NOT NULL` | — | `0` | Kolom proyeksi komponen biaya antar-jemput. | `schema.ts:1275–1314` |
| `biaya_jasa` | `REAL` | `NOT NULL` | — | `0` | Kolom proyeksi komponen biaya jasa biro jasa. | `schema.ts:1275–1314` |
| `nama_penerima_keluar` | `TEXT` | `NULL` | — | — | Nama penerima pengembalian/uang keluar terkait order. | `schema.ts:1275–1314` |
| `bank_uang_keluar` | `TEXT` | `NULL` | — | — | Nama bank tujuan pengembalian/uang keluar. | `schema.ts:1275–1314` |
| `metode_pembayaran_keluar` | `TEXT` | `NULL` | — | — | Metode pembayaran uang keluar (mis. transfer/tunai). | `schema.ts:1275–1314` |
| `alasan_pending` | `TEXT` | `NULL` | — | — | Alasan penundaan verifikasi/penyelesaian biaya order. | `schema.ts:1275–1314` |
| `is_cost_verified` | `INTEGER` | `NOT NULL` | — | `1` | Flag apakah komponen biaya order sudah terverifikasi (`0`/`1`). | `schema.ts:1275–1314` |
| `cost_completeness_status` | `TEXT` | `NOT NULL` | — | `'COMPLETE'` | Status kelengkapan rincian biaya order. | `schema.ts:1275–1314` |
| `cost_verified_at` | `TEXT` | `NULL` | — | — | Timestamp verifikasi biaya order. | `schema.ts:1275–1314` |
| `cost_verified_by` | `TEXT` | `NULL` | — | — | Nama/identitas aktor yang memverifikasi biaya. | `schema.ts:1275–1314` |

- **Constraints & Indexes:**
  - FKs: `service_id -> services(id)`, `customer_id -> customers(id)`, `vehicle_id -> vehicles(id)`, `samsat_asal_id -> samsat_offices(id)`, `samsat_tujuan_id -> samsat_offices(id)`, `created_by_employee_id -> employees(id)`.
  - Indeks aktif: `idx_orders_stage`, `idx_orders_archived`, `idx_orders_customer`, `idx_orders_customer_id`, `idx_orders_vehicle_id`, `idx_orders_service_id`, `idx_orders_samsat_asal_id`, `idx_orders_samsat_tujuan_id`, `idx_orders_created_by`.
  - Proposal indeks belum aktif: `idx_orders_nopol_clean` (`001_add_nopol_clean_functional_index.sql`, status `PROPOSAL READY`).

---

### 8. `order_status_history`

- **Definisi Sumber:** `server/src/database/schema.ts:392–401`
- **Jumlah Kolom:** 8 | **FK:** 2 | **Status Penggunaan:** **Confirmed (Aktif)**
- **Peran & Kepemilikan:** Riwayat perpindahan tahap (`current_step`) pada setiap order beserta aktor pengubahnya.

| Kolom | Tipe | Nullable | Key | Default | Deskripsi & Penggunaan | Evidence |
|---|---|---|---|---|---|---|
| `id` | `INTEGER` | `NOT NULL` | `PK` | `AUTOINCREMENT` | ID baris riwayat transisi. | `schema.ts:393` |
| `order_no` | `TEXT` | `NOT NULL` | `FK` | — | Nomor order terkait (`orders.order_no`). | `schema.ts:394` |
| `step_sebelumnya` | `INTEGER` | `NOT NULL` | — | — | Nomor tahap sebelum transisi. | `schema.ts:395` |
| `step_baru` | `INTEGER` | `NOT NULL` | — | — | Nomor tahap sesudah transisi. | `schema.ts:396` |
| `stage_name` | `TEXT` | `NOT NULL` | — | — | Nama tahap tujuan. | `schema.ts:397` |
| `catatan` | `TEXT` | `NULL` | — | — | Catatan transisi atau alasan perubahan tahap. | `schema.ts:398` |
| `diubah_oleh_employee_id` | `TEXT` | `NULL` | `FK` | — | Referensi ke `employees(id)` aktor pengubah tahap. | `schema.ts:399` |
| `waktu_transisi` | `TEXT` | `NULL` | — | `(datetime('now'))` | Timestamp terjadinya transisi tahap. | `schema.ts:400` |

- **Constraints & Indexes:** `FK order_no -> orders(order_no) ON DELETE CASCADE`, `FK diubah_oleh_employee_id -> employees(id)`; indeks `idx_order_status_history_order`, `idx_order_status_history_employee`.

---

### 9. `order_timeline_processes`

- **Definisi Sumber:** `server/src/database/schema.ts:406–419`
- **Jumlah Kolom:** 12 | **FK:** 1 | **Status Penggunaan:** **Confirmed (Dipakai `publicController` & cleanup order)**
- **Peran & Kepemilikan:** Menyimpan daftar langkah/proses timeline progres order untuk pelacakan status dan estimasi waktu pengerjaan.

| Kolom | Tipe | Nullable | Key | Default | Deskripsi & Penggunaan | Evidence |
|---|---|---|---|---|---|---|
| `id` | `INTEGER` | `NOT NULL` | `PK` | `AUTOINCREMENT` | ID unik entri proses timeline. | `schema.ts:407` |
| `order_no` | `TEXT` | `NOT NULL` | `FK` | — | Nomor order terkait (`orders.order_no`). | `schema.ts:408` |
| `nama_proses` | `TEXT` | `NOT NULL` | — | — | Nama sub-proses pengerjaan order. | `schema.ts:409` |
| `urutan` | `INTEGER` | `NOT NULL` | — | — | Urutan tampilan langkah proses. | `schema.ts:410` |
| `status` | `TEXT` | `NULL` | `CHK` | `'MENUNGGU'` | Status proses (`'MENUNGGU'`, `'SEDANG_DIPROSES'`, `'SELESAI'`, `'TERKENDALA'`). | `schema.ts:411` |
| `estimasi_durasi_menit` | `INTEGER` | `NOT NULL` | — | `30` | Estimasi durasi penyelesaian proses dalam menit. | `schema.ts:412` |
| `waktu_mulai` | `TEXT` | `NULL` | — | — | Timestamp mulai proses. | `schema.ts:413` |
| `estimasi_selesai` | `TEXT` | `NULL` | — | — | Perkiraan waktu selesai proses. | `schema.ts:414` |
| `waktu_selesai` | `TEXT` | `NULL` | — | — | Timestamp aktual selesainya proses. | `schema.ts:415` |
| `catatan_kendala` | `TEXT` | `NULL` | — | — | Catatan kendala jika status `'TERKENDALA'`. | `schema.ts:416` |
| `updated_by_messenger_id` | `TEXT` | `NULL` | — | — | ID kurir yang memperbarui proses *(relasi logis ke `messengers`, tanpa DDL FK)*. | `schema.ts:417` |
| `created_at` | `TEXT` | `NULL` | — | `(datetime('now'))` | Timestamp pembuatan baris. | `schema.ts:418` |

- **Constraints & Indexes:** `FK order_no -> orders(order_no) ON DELETE CASCADE`, `CHECK(status IN ('MENUNGGU', 'SEDANG_DIPROSES', 'SELESAI', 'TERKENDALA'))`; indeks `idx_order_timeline_order`, `idx_order_timeline_status`.

---

### 10. `order_cost_revisions`

- **Definisi Sumber:** `server/src/database/migrations/2026-11-19-001-order-cost-revisions.ts:26–49`
- **Jumlah Kolom:** 21 | **FK:** 1 | **Status Penggunaan:** **Confirmed (Aktif via `dbOrderCostRevisionRepository.ts`)**
- **Peran & Kepemilikan:** Mencatat riwayat pengajuan, persetujuan, dan pemisahan harga Samsat vs biaya jasa untuk revisi biaya item pada Stage 4–6 (`MESSENGER`, `ADMIN`, `SUPERVISOR`).

| Kolom | Tipe | Nullable | Key | Default | Deskripsi & Penggunaan | Evidence |
|---|---|---|---|---|---|---|
| `id` | `TEXT` | `NOT NULL` | `PK` | — | Identifier unik pengajuan revisi biaya. | `2026-11-19-001:27` |
| `order_no` | `TEXT` | `NOT NULL` | `FK` | — | Nomor order terkait (`orders.order_no`). | `2026-11-19-001:28` |
| `item_key` | `TEXT` | `NOT NULL` | — | — | Kunci identifikasi item biaya pada order. | `2026-11-19-001:29` |
| `item_name` | `TEXT` | `NOT NULL` | — | — | Nama item biaya yang direvisi. | `2026-11-19-001:30` |
| `item_category` | `TEXT` | `NOT NULL` | — | — | Kategori item biaya. | `2026-11-19-001:31` |
| `source_layer` | `TEXT` | `NOT NULL` | `CHK` | — | Lapisan sumber pengajuan: `'MESSENGER'`, `'ADMIN'`, atau `'SUPERVISOR'`. | `2026-11-19-001:32` |
| `samsat_base_price` | `REAL` | `NULL` | — | — | Harga dasar/modal Samsat pada item terkait. | `2026-11-19-001:33` |
| `service_fee_price` | `REAL` | `NULL` | — | — | Komponen biaya jasa pada item terkait. | `2026-11-19-001:34` |
| `previous_price` | `REAL` | `NULL` | — | — | Nominal harga sebelum revisi. | `2026-11-19-001:35` |
| `proposed_price` | `REAL` | `NOT NULL` | — | — | Nominal harga yang diajukan. | `2026-11-19-001:36` |
| `approved_price` | `REAL` | `NULL` | — | — | Nominal harga final yang disetujui. | `2026-11-19-001:37` |
| `actor_role` | `TEXT` | `NOT NULL` | — | — | Peran aktor pengaju revisi. | `2026-11-19-001:38` |
| `actor_employee_id` | `TEXT` | `NULL` | — | — | ID karyawan pengaju *(relasi logis ke `employees`, tanpa DDL FK)*. | `2026-11-19-001:39` |
| `actor_name` | `TEXT` | `NOT NULL` | — | — | Nama aktor pengaju revisi. | `2026-11-19-001:40` |
| `approval_status` | `TEXT` | `NOT NULL` | `CHK` | `'MENUNGGU_PERSETUJUAN'` | Status persetujuan (`'MENUNGGU_PERSETUJUAN'` atau `'DISETUJUI'`). | `2026-11-19-001:41` |
| `stage` | `INTEGER` | `NULL` | — | — | Nomor tahap order saat revisi diajukan. | `2026-11-19-001:42` |
| `note` | `TEXT` | `NULL` | — | — | Catatan atau alasan pengajuan revisi. | `2026-11-19-001:43` |
| `created_at` | `TEXT` | `NOT NULL` | — | — | Timestamp pengajuan revisi dibuat. | `2026-11-19-001:44` |
| `approved_at` | `TEXT` | `NULL` | — | — | Timestamp persetujuan revisi. | `2026-11-19-001:45` |
| `approved_by` | `TEXT` | `NULL` | — | — | Nama aktor penyetuju revisi. | `2026-11-19-001:46` |
| `approved_by_employee_id` | `TEXT` | `NULL` | — | — | ID karyawan penyetuju revisi *(relasi logis ke `employees`)*. | `2026-11-19-001:47` |

- **Constraints & Indexes:** `FK order_no -> orders(order_no) ON DELETE CASCADE`, `CHECK(source_layer IN ('MESSENGER', 'ADMIN', 'SUPERVISOR'))`, `CHECK(approval_status IN ('MENUNGGU_PERSETUJUAN', 'DISETUJUI'))`; indeks `idx_order_cost_rev_order` (`order_no, created_at`), `idx_order_cost_rev_item` (`order_no, item_key`).

---

### 11. `order_corrections`

- **Definisi Sumber:** `server/src/database/schema.ts:951–965`
- **Jumlah Kolom:** 13 | **FK:** 1 | **Status Penggunaan:** **Confirmed (Aktif)**
- **Peran & Kepemilikan:** Pengajuan koreksi/penanganan duplikat atau pembetulan data order oleh operator beserta persetujuan supervisor.

| Kolom | Tipe | Nullable | Key | Default | Deskripsi & Penggunaan | Evidence |
|---|---|---|---|---|---|---|
| `id` | `TEXT` | `NOT NULL` | `PK` | — | Identifier unik pengajuan koreksi. | `schema.ts:952` |
| `order_no` | `TEXT` | `NOT NULL` | `FK` | — | Nomor order yang diajukan koreksi (`orders.order_no`). | `schema.ts:953` |
| `category` | `TEXT` | `NOT NULL` | — | — | Kategori koreksi order. | `schema.ts:954` |
| `linked_duplicate_order_no` | `TEXT` | `NULL` | — | — | Nomor order duplikat terkait *(relasi logis ke `orders.order_no`)*. | `schema.ts:955` |
| `reason` | `TEXT` | `NOT NULL` | — | — | Alasan pengajuan koreksi. | `schema.ts:956` |
| `status` | `TEXT` | `NOT NULL` | `CHK` | `'Diajukan'` | Status alur koreksi (`'Diajukan'`, `'Disetujui'`, `'Ditolak'`). | `schema.ts:957` |
| `requested_by` | `TEXT` | `NOT NULL` | — | — | Nama/identitas pemohon koreksi. | `schema.ts:958` |
| `requested_at` | `TEXT` | `NOT NULL` | — | `(datetime('now'))` | Timestamp pengajuan koreksi. | `schema.ts:959` |
| `reviewed_by` | `TEXT` | `NULL` | — | — | Nama/identitas peninjau koreksi. | `schema.ts:960` |
| `reviewed_at` | `TEXT` | `NULL` | — | — | Timestamp peninjauan koreksi. | `schema.ts:961` |
| `review_notes` | `TEXT` | `NULL` | — | — | Catatan keputusan review koreksi. | `schema.ts:962` |
| `created_at` | `TEXT` | `NOT NULL` | — | `(datetime('now'))` | Waktu pembuatan baris. | `schema.ts:963` |
| `updated_at` | `TEXT` | `NOT NULL` | — | `(datetime('now'))` | Waktu pembaruan terakhir baris. | `schema.ts:964` |

- **Constraints & Indexes:** `FK order_no -> orders(order_no) ON DELETE CASCADE`, `CHECK(status IN ('Diajukan', 'Disetujui', 'Ditolak'))`; indeks `idx_order_corrections_order`, `idx_order_corrections_status`.

---

## Domain 4 — Messenger & Disbursement

### 12. `messengers`

- **Definisi Sumber:** `server/src/database/schema.ts:764–771`
- **Jumlah Kolom:** 6 | **FK:** 1 | **Status Penggunaan:** **Confirmed (Aktif)**
- **Peran & Kepemilikan:** Profil entitas kurir lapangan yang terhubung 1:1 dengan `employees` dan dirujuk oleh `messenger_reimbursements`, `kas_messenger`, `messenger_tasks`, dan `internal_transfers`.

| Kolom | Tipe | Nullable | Key | Default | Deskripsi & Penggunaan | Evidence |
|---|---|---|---|---|---|---|
| `id` | `TEXT` | `NOT NULL` | `PK` | — | Identifier unik profil kurir. | `schema.ts:765` |
| `employee_id` | `TEXT` | `NULL` | `FK`, `UQ` | — | Relasi 1:1 ke `employees(id)`. | `schema.ts:766` |
| `plat_motor_operasional` | `TEXT` | `NOT NULL` | — | — | Nomor polisi motor operasional kurir. | `schema.ts:767` |
| `wilayah_tugas_utama` | `TEXT` | `NOT NULL` | — | — | Area penugasan utama kurir. | `schema.ts:768` |
| `status_tugas` | `TEXT` | `NULL` | `CHK` | `'STANDBY'` | Status ketersediaan kurir (`'STANDBY'`, `'ON_DUTY'`, `'LIBUR'`). | `schema.ts:769` |
| `created_at` | `TEXT` | `NULL` | — | `(datetime('now'))` | Timestamp pembuatan profil kurir. | `schema.ts:770` |

- **Constraints & Indexes:** `FK employee_id -> employees(id)`, `UNIQUE(employee_id)`, `CHECK(status_tugas IN ('STANDBY', 'ON_DUTY', 'LIBUR'))`; indeks `idx_messengers_employee`, `idx_messengers_status`.

---

### 13. `messenger_tasks`

- **Definisi Sumber:** `server/src/database/schema.ts:776–787`
- **Jumlah Kolom:** 10 | **FK:** 2 | **Status Penggunaan:** **Partially confirmed** *(Schema dan seed sintetis tersedia; penugasan dan status tugas operasional admin/messenger aktif saat ini utamanya disimpan pada payload `orders.data_json`)*
- **Peran & Kepemilikan:** Definisi tabel relasional penugasan kurir per order.

| Kolom | Tipe | Nullable | Key | Default | Deskripsi & Penggunaan | Evidence |
|---|---|---|---|---|---|---|
| `id` | `TEXT` | `NOT NULL` | `PK` | — | Identifier unik tugas kurir. | `schema.ts:777` |
| `order_no` | `TEXT` | `NOT NULL` | `FK` | — | Order terkait penugasan (`orders.order_no`). | `schema.ts:778` |
| `messenger_id` | `TEXT` | `NOT NULL` | `FK` | — | Kurir yang ditugaskan (`messengers.id`). | `schema.ts:779` |
| `tipe_tugas` | `TEXT` | `NOT NULL` | `CHK` | — | Tipe penugasan: `'JEMPUT_BERKAS'`, `'PROSES_SAMSAT'`, atau `'ANTAR_HASIL'`. | `schema.ts:780` |
| `status` | `TEXT` | `NULL` | `CHK` | `'DITUGASKAN'` | Status tugas (`'DITUGASKAN'`, `'MENUJU_LOKASI'`, `'SELESAI'`, `'BATAL'`). | `schema.ts:781` |
| `waktu_penugasan` | `TEXT` | `NULL` | — | `(datetime('now'))` | Timestamp tugas dibuat/ditugaskan. | `schema.ts:782` |
| `waktu_selesai` | `TEXT` | `NULL` | — | — | Timestamp tugas diselesaikan. | `schema.ts:783` |
| `foto_bukti_url` | `TEXT` | `NULL` | — | — | URL/path foto bukti pelaksanaan tugas. | `schema.ts:784` |
| `catatan` | `TEXT` | `NULL` | — | — | Catatan lapangan kurir. | `schema.ts:785` |
| `created_at` | `TEXT` | `NULL` | — | `(datetime('now'))` | Timestamp pembuatan baris. | `schema.ts:786` |

- **Constraints & Indexes:** `FK order_no -> orders(order_no) ON DELETE CASCADE`, `FK messenger_id -> messengers(id)`, `CHECK(tipe_tugas IN ('JEMPUT_BERKAS', 'PROSES_SAMSAT', 'ANTAR_HASIL'))`, `CHECK(status IN ('DITUGASKAN', 'MENUJU_LOKASI', 'SELESAI', 'BATAL'))`; indeks `idx_messenger_tasks_order`, `idx_messenger_tasks_messenger`, `idx_messenger_tasks_status`.

---

### 14. `messenger_reimbursements`

- **Definisi Sumber:** `server/src/database/schema.ts:793–823`, `1663–1674`
- **Jumlah Kolom:** 29 | **FK:** 2 | **Status Penggunaan:** **Confirmed (Aktif)**
- **Peran & Kepemilikan:** Menyimpan pengajuan klaim/reimburse uang jalan dan operasional kurir, approval parsial/penuh, serta keterkaitan ke `pengeluaran` dan `kas_messenger`.

| Kolom | Tipe | Nullable | Key | Default | Deskripsi & Penggunaan | Evidence |
|---|---|---|---|---|---|---|
| `id` | `TEXT` | `NOT NULL` | `PK` | — | Identifier unik klaim reimbursement. | `schema.ts:794` |
| `employee_id` | `TEXT` | `NOT NULL` | — | — | ID karyawan kurir *(relasi logis ke `employees.id`, tanpa DDL FK)*. | `schema.ts:795` |
| `messenger_name` | `TEXT` | `NOT NULL` | — | — | Nama kurir pengaju. | `schema.ts:796` |
| `order_no` | `TEXT` | `NULL` | — | — | Nomor order terkait klaim bila relevan *(relasi logis ke `orders`)*. | `schema.ts:797` |
| `category` | `TEXT` | `NOT NULL` | — | — | Kategori biaya reimbursement. | `schema.ts:798` |
| `amount` | `REAL` | `NOT NULL` | — | `0` | Nominal total yang diajukan. | `schema.ts:799` |
| `approved_amount` | `REAL` | `NULL` | — | `0` | Nominal yang disetujui untuk dibayar. | `schema.ts:800` |
| `rejected_amount` | `REAL` | `NULL` | — | `0` | Nominal yang ditolak dari pengajuan. | `schema.ts:801` |
| `date` | `TEXT` | `NOT NULL` | — | — | Tanggal transaksi pengeluaran lapangan. | `schema.ts:802` |
| `note` | `TEXT` | `NULL` | — | — | Catatan pengajuan dari kurir. | `schema.ts:803` |
| `receipt_url` | `TEXT` | `NULL` | — | — | URL/referensi bukti struk pengeluaran. | `schema.ts:804` |
| `receipt_name` | `TEXT` | `NULL` | — | — | Nama berkas asli bukti struk. | `schema.ts:805` |
| `status` | `TEXT` | `NOT NULL` | — | `'Diajukan'` | Status alur reimbursement (bawaan `'Diajukan'`). | `schema.ts:806` |
| `items_json` | `TEXT` | `NULL` | — | — | Rincian item klaim berformat JSON array (lihat Dokumen `09`). | `schema.ts:807` |
| `submitted_at` | `TEXT` | `NOT NULL` | — | `(datetime('now'))` | Waktu pengajuan dikirim. | `schema.ts:808` |
| `reviewed_at` | `TEXT` | `NULL` | — | — | Waktu review oleh finance/supervisor. | `schema.ts:809` |
| `reviewed_by` | `TEXT` | `NULL` | — | — | Nama aktor peninjau. | `schema.ts:810` |
| `review_notes` | `TEXT` | `NULL` | — | — | Catatan persetujuan/penolakan. | `schema.ts:811` |
| `paid_at` | `TEXT` | `NULL` | — | — | Waktu pencairan dana reimbursement. | `schema.ts:812` |
| `paid_by` | `TEXT` | `NULL` | — | — | Nama aktor pencair dana. | `schema.ts:813` |
| `payment_method` | `TEXT` | `NULL` | — | — | Nama metode pembayaran pencairan. | `schema.ts:814` |
| `transaction_ref` | `TEXT` | `NULL` | — | — | Nomor referensi transaksi pembayaran. | `schema.ts:815` |
| `pengeluaran_id` | `INTEGER` | `NULL` | — | — | Referensi logis ke `pengeluaran.id` *(juga diacu balik oleh `pengeluaran.reimbursement_id`)*. | `schema.ts:816` |
| `kas_messenger_id` | `INTEGER` | `NULL` | — | — | Referensi logis ke `kas_messenger.id`. | `schema.ts:817` |
| `channel` | `TEXT` | `NULL` | — | — | Kanal asal/pencairan reimbursement (mis. kas/disbursement). | `schema.ts:818` |
| `messenger_id` | `TEXT` | `NULL` | `FK` | — | Referensi FK ke `messengers(id)`. | `schema.ts:1663–1674` |
| `approved_by_employee_id` | `TEXT` | `NULL` | `FK` | — | Referensi FK ke `employees(id)` penyetuju. | `schema.ts:1663–1674` |
| `created_at` | `TEXT` | `NOT NULL` | — | `(datetime('now'))` | Waktu pencatatan baris. | `schema.ts` |
| `updated_at` | `TEXT` | `NOT NULL` | — | `(datetime('now'))` | Waktu pembaruan terakhir baris. | `schema.ts` |

- **Constraints & Indexes:** `FK messenger_id -> messengers(id)`, `FK approved_by_employee_id -> employees(id)`; indeks `idx_reimb_employee`, `idx_reimb_order`, `idx_reimb_status`, `idx_reimb_kas_msg`, `idx_reimb_messenger_id`, `idx_reimb_approved_by`.

---

## Domain 5 — Finance & Cash Ledgers

### 15. `payment_methods`

- **Definisi Sumber:** `server/src/database/schema.ts:627–636`, `1869–1907`
- **Jumlah Kolom:** 8 | **FK:** 0 | **Status Penggunaan:** **Confirmed (Aktif)**
- **Peran & Kepemilikan:** Master daftar rekening bank dan saluran kas tunai untuk penerimaan pembayaran invoice maupun pencatatan kas.

| Kolom | Tipe | Nullable | Key | Default | Deskripsi & Penggunaan | Evidence |
|---|---|---|---|---|---|---|
| `id` | `TEXT` | `NOT NULL` | `PK` | — | Identifier unik metode pembayaran. | `schema.ts:628` |
| `nama_metode` | `TEXT` | `NOT NULL` | — | — | Jenis metode (mis. `'Tunai'`, `'Transfer Bank'`). | `schema.ts:629` |
| `bank` | `TEXT` | `NOT NULL` | — | `''` | Nama bank (kosong untuk tunai). | `schema.ts:630` |
| `nama_rekening` | `TEXT` | `NULL` | — | `''` | Nama pemilik rekening bank. | `schema.ts:631` |
| `nomor_rekening` | `TEXT` | `NULL` | — | `''` | Nomor rekening bank. | `schema.ts:632` |
| `status` | `TEXT` | `NOT NULL` | — | `'Aktif'` | Status aktif metode pembayaran (`'Aktif'`, dll.). | `schema.ts:633` |
| `created_at` | `TEXT` | `NOT NULL` | — | `(datetime('now'))` | Timestamp pembuatan data. | `schema.ts:634` |
| `updated_at` | `TEXT` | `NOT NULL` | — | `(datetime('now'))` | Timestamp pembaruan terakhir. | `schema.ts:635` |

- **Constraints & Indexes:** Partial unique index `idx_payment_methods_account` (`WHERE nama_metode = 'Transfer Bank' AND nomor_rekening != ''`) dan `idx_payment_methods_tunai_active` (`WHERE nama_metode = 'Tunai' AND status = 'Aktif'`).

---

### 16. `finance_invoices`

- **Definisi Sumber:** `server/src/database/schema.ts:582–598`, `1224`, `1330–1383` + `dbFinanceRepository.ts:37–54`
- **Jumlah Kolom:** 34 | **FK:** 2 | **Status Penggunaan:** **Confirmed (Inti Aktif)**
- **Peran & Kepemilikan:** Tabel tagihan/invoice keuangan per order, menyimpan status pelunasan, proyeksi komponen biaya & pendapatan jasa, status *settlement*/*overpayment*/*refund*, *cashback*, verifikasi biaya, serta snapshot JSON pada `data_json`.

| Kolom | Tipe | Nullable | Key | Default | Deskripsi & Penggunaan | Evidence |
|---|---|---|---|---|---|---|
| `id` | `INTEGER` | `NOT NULL` | `PK` | `AUTOINCREMENT` | ID numerik internal invoice. | `schema.ts:583` |
| `invoice_no` | `TEXT` | `NOT NULL` | `UQ` | — | Nomor invoice unik (mis. dirujuk `documents.invoice_id` dan `invoice_payments.invoice_no`). | `schema.ts:584` |
| `order_no` | `TEXT` | `NOT NULL` | — | — | Nomor order terkait *(relasi logis N:1/1:1 ke `orders.order_no`; opsional unik via `2026-11-12-001`)*. | `schema.ts:585` |
| `customer` | `TEXT` | `NOT NULL` | — | — | Nama pelanggan terdenormalisasi. | `schema.ts:586` |
| `layanan` | `TEXT` | `NOT NULL` | — | — | Nama layanan terdenormalisasi. | `schema.ts:587` |
| `status` | `TEXT` | `NOT NULL` | — | `'UNPAID'` | Status pembayaran invoice (`'UNPAID'`, parsial, lunas, dll.). | `schema.ts:588` |
| `total_tagihan` | `REAL` | `NOT NULL` | — | `0` | Nominal tagihan final kepada pelanggan. | `schema.ts:589` |
| `dibayar` | `REAL` | `NOT NULL` | — | `0` | Total nominal pembayaran terverifikasi yang sudah diterima. | `schema.ts:590` |
| `sisa` | `REAL` | `NOT NULL` | — | `0` | Sisa tagihan yang belum dibayar. | `schema.ts:591` |
| `data_json` | `TEXT` | `NOT NULL` | — | — | Dokumen JSON rincian item tagihan dan metadata invoice (lihat Dokumen `09`). | `schema.ts:592` |
| `created_at` | `TEXT` | `NOT NULL` | — | `(datetime('now'))` | Waktu invoice diterbitkan. | `schema.ts:593` |
| `updated_at` | `TEXT` | `NOT NULL` | — | `(datetime('now'))` | Waktu pembaruan terakhir invoice. | `schema.ts:594` |
| `service_id` | `TEXT` | `NULL` | `FK` | — | Referensi ke `services(id)`. | `schema.ts` |
| `is_explicit_zero` | `INTEGER` | `NOT NULL` | `CHK` | `0` | Flag bahwa nominal nol memang ditetapkan eksplisit (`0`/`1`). | `schema.ts` |
| `biaya_antar_jemput` | `REAL` | `NOT NULL` | — | `0` | Komponen biaya antar-jemput pada invoice. | `schema.ts:1330–1383` |
| `biaya_jasa` | `REAL` | `NOT NULL` | — | `0` | Komponen biaya jasa pada invoice. | `schema.ts:1330–1383` |
| `nama_penerima_keluar` | `TEXT` | `NULL` | — | — | Nama penerima uang keluar/refund. | `schema.ts:1330–1383` |
| `biaya_samsat` | `REAL` | `NOT NULL` | — | `0` | Total komponen biaya resmi/Samsat pada invoice. | `schema.ts:1330–1383` |
| `pendapatan_jasa` | `REAL` | `NOT NULL` | — | `0` | Komponen pendapatan jasa untuk perhitungan laba. | `schema.ts:1330–1383` |
| `overpayment` | `REAL` | `NOT NULL` | — | `0` | Nominal kelebihan pembayaran pelanggan. | `schema.ts:1330–1383` |
| `settlement_condition` | `TEXT` | `NOT NULL` | — | `'BALANCED'` | Kondisi rekonsiliasi settlement (bawaan `'BALANCED'`). | `schema.ts:1330–1383` |
| `refund_status` | `TEXT` | `NOT NULL` | — | `'NONE'` | Status pengembalian kelebihan bayar (bawaan `'NONE'`). | `schema.ts:1330–1383` |
| `cashback_nominal` | `REAL` | `NOT NULL` | — | `0` | Nominal cashback mitra/pelanggan. | `schema.ts:1330–1383` |
| `cashback_status` | `TEXT` | `NOT NULL` | — | `'PENDING'` | Status cashback pada tagihan. | `schema.ts:1330–1383` |
| `cashback_doc_id` | `TEXT` | `NULL` | — | — | Referensi logis ID dokumen bukti cashback (`documents.id`). | `schema.ts:1330–1383` |
| `profit_final` | `REAL` | `NOT NULL` | — | `0` | Nilai laba final invoice. | `schema.ts:1330–1383` |
| `profit_status` | `TEXT` | `NOT NULL` | — | `'PENDING'` | Status finalisasi laba. | `schema.ts:1330–1383` |
| `alasan_pending` | `TEXT` | `NULL` | — | — | Alasan status biaya/laba tertunda. | `schema.ts:1330–1383` |
| `cost_verification_status` | `TEXT` | `NOT NULL` | — | `'VERIFIED'` | Status verifikasi biaya (`'VERIFIED'`, dll.). | `schema.ts:1330–1383` |
| `is_draft_estimate` | `INTEGER` | `NOT NULL` | — | `0` | Flag invoice masih berstatus estimasi sementara (`0`/`1`). | `schema.ts:1330–1383` |
| `customer_id` | `TEXT` | `NULL` | `FK` | — | Referensi FK ke `customers(id)`. | `schema.ts` |
| `cashback_completion_status` | `TEXT` | `NULL` | — | `'PENDING'` | Status penyelesaian pencairan cashback (`ensureCashbackCompletionColumns`). | `schema.ts`, `dbFinanceRepository.ts` |
| `cashback_completed_at` | `TEXT` | `NULL` | — | — | Timestamp penyelesaian cashback. | `schema.ts`, `dbFinanceRepository.ts` |
| `cashback_completed_by` | `TEXT` | `NULL` | — | — | Nama/identitas aktor penyelesai cashback. | `schema.ts`, `dbFinanceRepository.ts` |

- **Constraints & Indexes:**
  - `FK service_id -> services(id)`, `FK customer_id -> customers(id)`, `UNIQUE(invoice_no)`, `CHECK(is_explicit_zero IN (0, 1))`.
  - Indeks: `idx_invoices_order` (`order_no` — hanya diganti menjadi `idx_invoices_order_unique` jika migrasi `2026-11-12-001` dijalankan), `idx_invoices_status`, `idx_invoices_composite` (`invoice_no, order_no`), `idx_invoices_customer_id`, `idx_invoices_service_id`, `idx_invoices_settlement`, `idx_invoices_profit_status`, `idx_invoices_cashback_status`.

---

### 17. `invoice_payments`

- **Definisi Sumber:** `server/src/database/schema.ts:877–899`, `1228–1236` + `2026-11-11-001-kas-domain-separation.ts`
- **Jumlah Kolom:** 25 | **FK:** 7 | **Status Penggunaan:** **Confirmed (Aktif)**
- **Peran & Kepemilikan:** Buku catatan transaksi pembayaran invoice (cicilan/pelunasan) yang mendukung idempotensi, bukti transfer, tautan ke buku kas (`kas_kantor`), serta mekanisme pembatalan (`void`) dan jurnal balik (`reversal_kas_id`).

| Kolom | Tipe | Nullable | Key | Default | Deskripsi & Penggunaan | Evidence |
|---|---|---|---|---|---|---|
| `id` | `INTEGER` | `NOT NULL` | `PK` | `AUTOINCREMENT` | ID numerik baris pembayaran. | `schema.ts:878` |
| `payment_id` | `TEXT` | `NULL` | `UQ` | — | Identifier bisnis unik pembayaran (diindeks UNIQUE oleh `idx_inv_payments_payment_id`). | `schema.ts` |
| `invoice_no` | `TEXT` | `NOT NULL` | `FK` | — | Referensi ke `finance_invoices(invoice_no) ON DELETE CASCADE`. | `schema.ts` |
| `order_no` | `TEXT` | `NOT NULL` | `FK` | — | Referensi ke `orders(order_no) ON DELETE RESTRICT`. | `schema.ts` |
| `nominal` | `REAL` | `NOT NULL` | `CHK` | — | Nominal pembayaran (`nominal > 0`). | `schema.ts` |
| `metode_pembayaran` | `TEXT` | `NOT NULL` | — | — | Label metode pembayaran saat transaksi. | `schema.ts` |
| `nama_bank` | `TEXT` | `NULL` | — | — | Nama bank pengirim/penerima. | `schema.ts` |
| `nomor_rekening` | `TEXT` | `NULL` | — | — | Nomor rekening tujuan/terkait. | `schema.ts` |
| `tanggal_bayar` | `TEXT` | `NOT NULL` | — | — | Tanggal pembayaran dicatat. | `schema.ts` |
| `document_id` | `TEXT` | `NULL` | `FK` | — | Referensi ke `documents(id) ON DELETE SET NULL` untuk bukti bayar. | `schema.ts` |
| `kas_kantor_id` | `INTEGER` | `NULL` | `FK` | — | Referensi ke `kas_kantor(id) ON DELETE SET NULL` atas mutasi kas masuk. | `schema.ts` |
| `status_verifikasi` | `TEXT` | `NOT NULL` | — | `'TERVERIFIKASI'` | Status verifikasi pembayaran. | `schema.ts` |
| `idempotency_key` | `TEXT` | `NULL` | `UQ` | — | Kunci idempotensi mencegah duplikasi pembayaran. | `schema.ts` |
| `verified_by` | `TEXT` | `NULL` | — | — | Nama aktor verifikator pembayaran. | `schema.ts` |
| `verified_at` | `TEXT` | `NULL` | — | — | Timestamp verifikasi pembayaran. | `schema.ts` |
| `catatan` | `TEXT` | `NULL` | — | — | Catatan transaksi pembayaran. | `schema.ts` |
| `created_at` | `TEXT` | `NOT NULL` | — | `(datetime('now'))` | Waktu pencatatan baris. | `schema.ts` |
| `metode_pembayaran_id` | `TEXT` | `NULL` | `FK` | — | Referensi ke `payment_methods(id)`. | `schema.ts` |
| `verified_by_employee_id` | `TEXT` | `NULL` | `FK` | — | Referensi ke `employees(id)` verifikator. | `schema.ts` |
| `is_void` | `INTEGER` | `NOT NULL` | — | `0` | Flag status void pembayaran (`0` aktif, `1` dibatalkan). | `schema.ts` |
| `void_reason` | `TEXT` | `NULL` | — | — | Alasan pembatalan (void). | `schema.ts` |
| `voided_by` | `TEXT` | `NULL` | — | — | Aktor yang membatalkan pembayaran. | `schema.ts` |
| `voided_at` | `TEXT` | `NULL` | — | — | Timestamp pembatalan pembayaran. | `schema.ts` |
| `reversal_kas_id` | `INTEGER` | `NULL` | `FK` | — | Referensi ke `kas_kantor(id)` untuk jurnal pembalik void. | `schema.ts` |
| `payment_method_snapshot` | `TEXT` | `NULL` | — | — | Snapshot JSON detail `payment_methods` saat bayar (lihat Dokumen `09`). | `2026-11-11-001` |

- **Constraints & Indexes:** 7 FK (`invoice_no`, `order_no`, `document_id`, `kas_kantor_id`, `metode_pembayaran_id`, `verified_by_employee_id`, `reversal_kas_id`), `UNIQUE(idempotency_key)`, `CHECK(nominal > 0)`; indeks `idx_inv_payments_invoice`, `idx_inv_payments_order`, `idx_inv_payments_composite`, `idx_inv_payments_idempotency`, `idx_inv_payments_method`, `idx_inv_payments_verified_by`, `idx_inv_payments_void`, `idx_inv_payments_payment_id` (UNIQUE).

---

### 18. `kas_kantor`

- **Definisi Sumber:** `server/src/database/schema.ts:604–615`, `1225`, `1412–1422` + `2026-11-11-001-kas-domain-separation.ts`
- **Jumlah Kolom:** 15 | **FK:** 2 | **Status Penggunaan:** **Confirmed (Aktif)**
- **Peran & Kepemilikan:** Buku kas utama operasional kantor (debit/kredit dan saldo berjalan), terpisah secara domain dari `kas_messenger`.

| Kolom | Tipe | Nullable | Key | Default | Deskripsi & Penggunaan | Evidence |
|---|---|---|---|---|---|---|
| `id` | `INTEGER` | `NOT NULL` | `PK` | `AUTOINCREMENT` | ID numerik entri kas kantor. | `schema.ts:605` |
| `tanggal` | `TEXT` | `NOT NULL` | — | — | Tanggal pencatatan transaksi kas. | `schema.ts:606` |
| `keterangan` | `TEXT` | `NOT NULL` | — | — | Deskripsi transaksi kas kantor. | `schema.ts:607` |
| `status` | `TEXT` | `NOT NULL` | — | — | Arah/jenis status arus kas (mis. masuk/keluar). | `schema.ts:608` |
| `debit` | `REAL` | `NOT NULL` | — | `0` | Nominal pemasukan kas. | `schema.ts:609` |
| `kredit` | `REAL` | `NOT NULL` | — | `0` | Nominal pengeluaran kas. | `schema.ts:610` |
| `saldo` | `REAL` | `NOT NULL` | — | `0` | Saldo berjalan setelah transaksi. | `schema.ts:611` |
| `penanggung_jawab` | `TEXT` | `NULL` | — | — | Nama penanggung jawab transaksi. | `schema.ts:612` |
| `kategori` | `TEXT` | `NULL` | — | — | Kategori mutasi kas kantor. | `schema.ts:613` |
| `created_at` | `TEXT` | `NOT NULL` | — | `(datetime('now'))` | Timestamp pencatatan baris. | `schema.ts:614` |
| `order_no` | `TEXT` | `NULL` | — | — | Nomor order terkait *(relasi logis ke `orders.order_no`)*. | `schema.ts:1412–1422` |
| `invoice_no` | `TEXT` | `NULL` | — | — | Nomor invoice terkait *(relasi logis ke `finance_invoices.invoice_no`)*. | `schema.ts:1412–1422` |
| `penanggung_jawab_employee_id` | `TEXT` | `NULL` | `FK` | — | Referensi ke `employees(id)` penanggung jawab. | `schema.ts` |
| `payment_method_id` | `TEXT` | `NULL` | `FK` | — | Referensi ke `payment_methods(id)` rekening/metode transaksi. | `2026-11-11-001` |
| `payment_method_snapshot` | `TEXT` | `NULL` | — | — | Snapshot JSON metode pembayaran saat transaksi (lihat Dokumen `09`). | `2026-11-11-001` |

- **Constraints & Indexes:** `FK penanggung_jawab_employee_id -> employees(id)`, `FK payment_method_id -> payment_methods(id)`; indeks `idx_kas_kantor_order`, `idx_kas_kantor_penanggung_jawab`, `idx_kas_kantor_payment_method`.

---

### 19. `pengeluaran`

- **Definisi Sumber:** `server/src/database/schema.ts:617–625`, `1226–1227`, `1436–1446` + `2026-11-11-001-kas-domain-separation.ts`
- **Jumlah Kolom:** 12 | **FK:** 3 | **Status Penggunaan:** **Confirmed (Dipakai lookup/reimbursement & kas)**
- **Peran & Kepemilikan:** Mencatat rincian transaksi pengeluaran operasional, biaya order, maupun pencairan reimbursement.

| Kolom | Tipe | Nullable | Key | Default | Deskripsi & Penggunaan | Evidence |
|---|---|---|---|---|---|---|
| `id` | `INTEGER` | `NOT NULL` | `PK` | `AUTOINCREMENT` | ID numerik entri pengeluaran. | `schema.ts:618` |
| `tanggal` | `TEXT` | `NOT NULL` | — | — | Tanggal pengeluaran. | `schema.ts:619` |
| `keterangan` | `TEXT` | `NOT NULL` | — | — | Keterangan/deskripsi pengeluaran. | `schema.ts:620` |
| `nominal` | `REAL` | `NOT NULL` | — | `0` | Nominal pengeluaran. | `schema.ts:621` |
| `penanggung_jawab` | `TEXT` | `NULL` | — | — | Nama penanggung jawab pengeluaran. | `schema.ts:622` |
| `kategori` | `TEXT` | `NULL` | — | — | Kategori pengeluaran. | `schema.ts:623` |
| `created_at` | `TEXT` | `NOT NULL` | — | `(datetime('now'))` | Timestamp pencatatan baris. | `schema.ts:624` |
| `order_no` | `TEXT` | `NULL` | — | — | Nomor order terkait *(relasi logis ke `orders`)*. | `schema.ts:1436–1446` |
| `invoice_no` | `TEXT` | `NULL` | — | — | Nomor invoice terkait *(relasi logis ke `finance_invoices`)*. | `schema.ts:1436–1446` |
| `reimbursement_id` | `TEXT` | `NULL` | `FK` | — | Referensi ke `messenger_reimbursements(id)`. | `schema.ts` |
| `penanggung_jawab_employee_id` | `TEXT` | `NULL` | `FK` | — | Referensi ke `employees(id)`. | `schema.ts` |
| `payment_method_id` | `TEXT` | `NULL` | `FK` | — | Referensi ke `payment_methods(id)`. | `2026-11-11-001` |

- **Constraints & Indexes:** `FK reimbursement_id -> messenger_reimbursements(id)`, `FK penanggung_jawab_employee_id -> employees(id)`, `FK payment_method_id -> payment_methods(id)`; indeks `idx_pengeluaran_order`, `idx_pengeluaran_reimbursement`, `idx_pengeluaran_penanggung_jawab`, `idx_pengeluaran_payment_method`.

---

### 20. `kas_messenger`

- **Definisi Sumber:** `server/src/database/schema.ts:829–845`, `1638–1648` + `2026-11-11-001-kas-domain-separation.ts`
- **Jumlah Kolom:** 17 | **FK:** 2 | **Status Penggunaan:** **Confirmed (Aktif)**
- **Peran & Kepemilikan:** Buku kas khusus kurir (*Kas Messenger*) untuk top-up uang jalan, pengeluaran lapangan, pengembalian saldo, dan keterkaitan ke `messenger_reimbursements`.

| Kolom | Tipe | Nullable | Key | Default | Deskripsi & Penggunaan | Evidence |
|---|---|---|---|---|---|---|
| `id` | `INTEGER` | `NOT NULL` | `PK` | `AUTOINCREMENT` | ID numerik entri kas messenger. | `schema.ts:830` |
| `tanggal` | `TEXT` | `NOT NULL` | — | — | Tanggal mutasi kas messenger. | `schema.ts:831` |
| `jenis` | `TEXT` | `NOT NULL` | — | — | Jenis mutasi kas messenger. | `schema.ts:832` |
| `messenger` | `TEXT` | `NOT NULL` | — | — | Nama kurir terkait. | `schema.ts:833` |
| `keterangan` | `TEXT` | `NOT NULL` | — | — | Deskripsi transaksi kas messenger. | `schema.ts:834` |
| `debit` | `REAL` | `NOT NULL` | — | `0` | Nominal debit (penambahan saldo kurir). | `schema.ts:835` |
| `kredit` | `REAL` | `NOT NULL` | — | `0` | Nominal kredit (pemakaian/pengeluaran kurir). | `schema.ts:836` |
| `total` | `REAL` | `NOT NULL` | — | `0` | Nilai total atau posisi saldo entri. | `schema.ts:837` |
| `penanggung_jawab` | `TEXT` | `NULL` | — | — | Nama admin/finance penanggung jawab. | `schema.ts:838` |
| `order_no` | `TEXT` | `NULL` | — | — | Nomor order terkait *(relasi logis ke `orders`)*. | `schema.ts:839` |
| `reimbursement_id` | `TEXT` | `NULL` | — | — | Referensi logis ke `messenger_reimbursements(id)`. | `schema.ts:840` |
| `receipt_url` | `TEXT` | `NULL` | — | — | URL bukti transaksi kas messenger. | `schema.ts:841` |
| `kategori` | `TEXT` | `NULL` | — | — | Kategori mutasi kas messenger. | `schema.ts:842` |
| `messenger_id` | `TEXT` | `NULL` | `FK` | — | Referensi ke `messengers(id)`. | `schema.ts:1638–1648` |
| `created_at` | `TEXT` | `NOT NULL` | — | `(datetime('now'))` | Timestamp pencatatan baris. | `schema.ts:843` |
| `payment_method_id` | `TEXT` | `NULL` | `FK` | — | Referensi ke `payment_methods(id)`. | `2026-11-11-001` |
| `payment_method_snapshot` | `TEXT` | `NULL` | — | — | Snapshot JSON metode pembayaran saat transaksi (lihat Dokumen `09`). | `2026-11-11-001` |

- **Constraints & Indexes:** `FK messenger_id -> messengers(id)`, `FK payment_method_id -> payment_methods(id)`; indeks `idx_kas_messenger_messenger`, `idx_kas_messenger_tanggal`, `idx_kas_messenger_reimb`, `idx_kas_messenger_messenger_id`, `idx_kas_messenger_payment_method`.

---

### 21. `internal_transfers`

- **Definisi Sumber:** `server/src/database/schema.ts:928–945`
- **Jumlah Kolom:** 16 | **FK:** 3 | **Status Penggunaan:** **Partially confirmed** *(Definisi skema, seed sintetis, dan penanganan penghapusan tersedia; pemakaian mutasi aktif di runtime controller/service akan diverifikasi lebih lanjut di Phase E/G)*
- **Peran & Kepemilikan:** Tabel pencatatan transfer dana internal lintas buku kas (`kas_kantor` dan `kas_messenger`) dengan kunci idempotensi dan dukungan pembatalan (`REVERSED`).

| Kolom | Tipe | Nullable | Key | Default | Deskripsi & Penggunaan | Evidence |
|---|---|---|---|---|---|---|
| `id` | `TEXT` | `NOT NULL` | `PK` | — | Identifier unik transfer internal. | `schema.ts:929` |
| `transfer_date` | `TEXT` | `NOT NULL` | — | — | Tanggal eksekusi transfer. | `schema.ts:930` |
| `transfer_type` | `TEXT` | `NOT NULL` | — | — | Tipe perpindahan kas internal. | `schema.ts:931` |
| `from_account` | `TEXT` | `NOT NULL` | — | — | Nama akun sumber transfer. | `schema.ts:932` |
| `to_account` | `TEXT` | `NOT NULL` | — | — | Nama akun tujuan transfer. | `schema.ts:933` |
| `amount` | `INTEGER` | `NOT NULL` | `CHK` | — | Nominal transfer integer (`> 0` dan `<= 9007199254740991`). | `schema.ts:934` |
| `messenger_id` | `TEXT` | `NOT NULL` | `FK` | — | Referensi ke `messengers(id)`. | `schema.ts:935` |
| `messenger_name` | `TEXT` | `NOT NULL` | — | — | Nama kurir terdenormalisasi. | `schema.ts:936` |
| `kas_messenger_id` | `INTEGER` | `NOT NULL` | `FK` | — | Referensi ke `kas_messenger(id)`. | `schema.ts:937` |
| `kas_kantor_id` | `INTEGER` | `NOT NULL` | `FK` | — | Referensi ke `kas_kantor(id)`. | `schema.ts:938` |
| `status` | `TEXT` | `NOT NULL` | `CHK` | `'COMPLETED'` | Status transfer (`'COMPLETED'` atau `'REVERSED'`). | `schema.ts:939` |
| `idempotency_key` | `TEXT` | `NOT NULL` | `UQ` | — | Kunci idempotensi unik transfer. | `schema.ts:940` |
| `reversal_ref_id` | `TEXT` | `NULL` | — | — | Referensi ID transfer terkait saat status `'REVERSED'`. | `schema.ts:941` |
| `notes` | `TEXT` | `NULL` | — | — | Catatan transfer internal. | `schema.ts:942` |
| `created_by` | `TEXT` | `NOT NULL` | — | — | Aktor pencatat transfer. | `schema.ts:943` |
| `created_at` | `TEXT` | `NOT NULL` | — | `(datetime('now'))` | Timestamp pembuatan baris. | `schema.ts:944` |

- **Constraints & Indexes:** `FK messenger_id -> messengers(id)`, `FK kas_messenger_id -> kas_messenger(id)`, `FK kas_kantor_id -> kas_kantor(id)`, `UNIQUE(idempotency_key)`, `CHECK(amount > 0 AND amount <= 9007199254740991)`, `CHECK(status IN ('COMPLETED', 'REVERSED'))`; indeks `idx_transfers_type_date`, `idx_transfers_messenger`, `idx_transfers_idemp`.

---

### 22. `laba_rugi_snapshots`

- **Definisi Sumber:** `server/src/database/schema.ts:906–921`
- **Jumlah Kolom:** 14 | **FK:** 4 | **Status Penggunaan:** **Partially confirmed** *(Skema & cleanup order terdefinisi; perhitungan laporan Laba Rugi runtime saat ini dihitung dinamis di `labaRugiCanonical.ts`)*
- **Peran & Kepemilikan:** Rancangan tabel snapshot pembukuan laba-rugi terkunci per order (`1:1` dengan `orders`).

| Kolom | Tipe | Nullable | Key | Default | Deskripsi & Penggunaan | Evidence |
|---|---|---|---|---|---|---|
| `id` | `INTEGER` | `NOT NULL` | `PK` | `AUTOINCREMENT` | ID numerik snapshot laba-rugi. | `schema.ts:907` |
| `order_no` | `TEXT` | `NOT NULL` | `FK`, `UQ` | — | Order terkait (`orders.order_no`, unik 1:1). | `schema.ts:908` |
| `tanggal_pembukuan` | `TEXT` | `NOT NULL` | — | — | Tanggal pencatatan pembukuan. | `schema.ts:909` |
| `customer_id` | `TEXT` | `NOT NULL` | `FK` | — | Referensi ke `customers(id)`. | `schema.ts:910` |
| `service_id` | `TEXT` | `NOT NULL` | `FK` | — | Referensi ke `services(id)`. | `schema.ts:911` |
| `omzet_tagihan` | `REAL` | `NOT NULL` | — | — | Nilai omzet tagihan order. | `schema.ts:912` |
| `modal_samsat_riil` | `REAL` | `NOT NULL` | — | — | Realisasi modal resmi Samsat. | `schema.ts:913` |
| `biaya_taktis_lapangan` | `REAL` | `NULL` | — | `0` | Biaya taktis lapangan kurir. | `schema.ts:914` |
| `cashback_mitra` | `REAL` | `NULL` | — | `0` | Nilai cashback mitra pada order. | `schema.ts:915` |
| `laba_kotor` | `REAL` | `NOT NULL` | — | — | Nilai laba kotor. | `schema.ts:916` |
| `laba_bersih` | `REAL` | `NOT NULL` | — | — | Nilai laba bersih. | `schema.ts:917` |
| `is_locked` | `INTEGER` | `NULL` | — | `1` | Flag kunci pembukuan (`1` terkunci). | `schema.ts:918` |
| `locked_by_employee_id` | `TEXT` | `NULL` | `FK` | — | Referensi ke `employees(id)` pengunci pembukuan. | `schema.ts:919` |
| `created_at` | `TEXT` | `NULL` | — | `(datetime('now'))` | Timestamp pembuatan snapshot. | `schema.ts:920` |

- **Constraints & Indexes:** `FK order_no -> orders(order_no) ON DELETE CASCADE`, `FK customer_id -> customers(id)`, `FK service_id -> services(id)`, `FK locked_by_employee_id -> employees(id)`, `UNIQUE(order_no)`; indeks `idx_pnl_order`, `idx_pnl_customer`, `idx_pnl_service`, `idx_pnl_locked_by`.

---

## Domain 6 — Master Data, Pricing & Estimation

### 23. `services`

- **Definisi Sumber:** `server/src/database/schema.ts:238–251`
- **Jumlah Kolom:** 12 | **FK:** 0 | **Status Penggunaan:** **Confirmed (Aktif)**
- **Peran & Kepemilikan:** Katalog resmi 8 jenis layanan biro jasa beserta konfigurasi persyaratan dokumen (`requirements`).

| Kolom | Tipe | Nullable | Key | Default | Deskripsi & Penggunaan | Evidence |
|---|---|---|---|---|---|---|
| `id` | `TEXT` | `NOT NULL` | `PK` | — | Identifier unik layanan. | `schema.ts:239` |
| `kode_layanan` | `TEXT` | `NOT NULL` | `UQ` | — | Kode unik layanan. | `schema.ts:240` |
| `nama_layanan` | `TEXT` | `NOT NULL` | `UQ` | — | Nama resmi layanan yang tampil di aplikasi. | `schema.ts:241` |
| `kategori` | `TEXT` | `NOT NULL` | — | — | Kategori pengelompokan layanan. | `schema.ts:242` |
| `memerlukan_samsat_tujuan` | `INTEGER` | `NOT NULL` | — | `0` | Flag apakah layanan membutuhkan pemilihan Samsat tujuan (`0`/`1`, mis. Mutasi). | `schema.ts:243` |
| `deskripsi` | `TEXT` | `NULL` | — | — | Penjelasan layanan. | `schema.ts:244` |
| `status_aktif` | `INTEGER` | `NOT NULL` | — | `1` | Flag status aktif layanan (`0`/`1`). | `schema.ts:245` |
| `urutan` | `INTEGER` | `NOT NULL` | — | `1` | Urutan tampilan layanan pada UI. | `schema.ts:246` |
| `created_at` | `TEXT` | `NOT NULL` | — | `(datetime('now'))` | Timestamp pembuatan layanan. | `schema.ts:247` |
| `updated_at` | `TEXT` | `NOT NULL` | — | `(datetime('now'))` | Timestamp pembaruan terakhir. | `schema.ts:248` |
| `requirements` | `TEXT` | `NOT NULL` | — | `'[]'` | JSON array syarat dokumen/berkas per layanan (lihat Dokumen `09`). | `schema.ts:249` |
| `requirements_version` | `INTEGER` | `NOT NULL` | — | `1` | Nomor versi skema persyaratan layanan. | `schema.ts:250` |

- **Constraints & Indexes:** `UNIQUE(kode_layanan)`, `UNIQUE(nama_layanan)`; indeks `idx_services_kode` (`kode_layanan`), `idx_services_status_urutan` (`status_aktif, urutan`).

---

### 24. `wilayah_administratif`

- **Definisi Sumber:** `server/src/database/schema.ts:442–453`
- **Jumlah Kolom:** 10 | **FK:** 0 | **Status Penggunaan:** **Confirmed (Aktif)**
- **Peran & Kepemilikan:** Referensi wilayah kabupaten/kota di Indonesia (Kepmendagri 2025) yang memetakan kantor Samsat (`samsat_offices`).

| Kolom | Tipe | Nullable | Key | Default | Deskripsi & Penggunaan | Evidence |
|---|---|---|---|---|---|---|
| `kode_kabupaten_kota` | `TEXT` | `NOT NULL` | `PK` | — | Kode wilayah administratif tingkat II (PK). | `schema.ts:443` |
| `kode_provinsi` | `TEXT` | `NOT NULL` | — | — | Kode provinsi. | `schema.ts:444` |
| `nama_provinsi` | `TEXT` | `NOT NULL` | — | — | Nama provinsi. | `schema.ts:445` |
| `nama_kabupaten_kota` | `TEXT` | `NOT NULL` | — | — | Nama kabupaten atau kota. | `schema.ts:446` |
| `jenis_wilayah` | `TEXT` | `NOT NULL` | `CHK` | — | Klasifikasi: `'Kabupaten'` atau `'Kota'`. | `schema.ts:447` |
| `status_aktif` | `INTEGER` | `NOT NULL` | — | `1` | Flag aktif wilayah (`0`/`1`). | `schema.ts:448` |
| `sumber_referensi` | `TEXT` | `NOT NULL` | — | `'Kepmendagri No. 300.2.2-2138 Tahun 2025'` | Sumber regulasi referensi wilayah. | `schema.ts:449` |
| `tahun_referensi` | `INTEGER` | `NOT NULL` | — | `2025` | Tahun data referensi. | `schema.ts:450` |
| `created_at` | `TEXT` | `NOT NULL` | — | `(datetime('now'))` | Timestamp pembuatan baris. | `schema.ts:451` |
| `updated_at` | `TEXT` | `NOT NULL` | — | `(datetime('now'))` | Timestamp pembaruan terakhir baris. | `schema.ts:452` |

- **Constraints & Indexes:** `CHECK(jenis_wilayah IN ('Kabupaten', 'Kota'))`; indeks `idx_wilayah_provinsi`, `idx_wilayah_nama`.

---

### 25. `samsat_offices`

- **Definisi Sumber:** `server/src/database/schema.ts:458–470`, `1937–1951`
- **Jumlah Kolom:** 14 | **FK:** 1 | **Status Penggunaan:** **Confirmed (Aktif)**
- **Peran & Kepemilikan:** Master daftar kantor Samsat di seluruh wilayah untuk penentuan Samsat asal/tujuan order dan tarif operasional per kantor.

| Kolom | Tipe | Nullable | Key | Default | Deskripsi & Penggunaan | Evidence |
|---|---|---|---|---|---|---|
| `id` | `TEXT` | `NOT NULL` | `PK` | — | Identifier unik kantor Samsat. | `schema.ts:459` |
| `name` | `TEXT` | `NOT NULL` | — | — | Nama kantor Samsat (kolom utama). | `schema.ts:460` |
| `wilayah` | `TEXT` | `NOT NULL` | — | — | Nama wilayah kantor Samsat. | `schema.ts:461` |
| `alamat` | `TEXT` | `NULL` | — | — | Alamat kantor Samsat. | `schema.ts:462` |
| `maps_url` | `TEXT` | `NULL` | — | — | Tautan Google Maps kantor Samsat. | `schema.ts:463` |
| `kode_kabupaten_kota` | `TEXT` | `NULL` | `FK` | — | Referensi ke `wilayah_administratif(kode_kabupaten_kota)`. | `schema.ts:464` |
| `is_verified` | `INTEGER` | `NOT NULL` | — | `1` | Flag apakah data kantor sudah terverifikasi (`0`/`1`). | `schema.ts:465` |
| `status_aktif` | `INTEGER` | `NOT NULL` | — | `1` | Flag status aktif kantor (`0`/`1`). | `schema.ts:466` |
| `created_at` | `TEXT` | `NOT NULL` | — | `(datetime('now'))` | Timestamp pembuatan baris. | `schema.ts:467` |
| `updated_at` | `TEXT` | `NOT NULL` | — | `(datetime('now'))` | Timestamp pembaruan terakhir. | `schema.ts:468` |
| `id_biaya_layanan` | `TEXT` | `NULL` | — | — | Kolom tambahan migrasi (`ALTER`); keterkaitan ke `biaya_layanan` bersifat historis/relasi longgar (*belum terkonfirmasi dipakai aktif*). | `schema.ts:1937–1951` |
| `nama_kantor` | `TEXT` | `NULL` | — | — | Kolom tambahan migrasi nama kantor *(duplikat historis dari `name`)*. | `schema.ts:1937–1951` |
| `provinsi` | `TEXT` | `NULL` | — | — | Kolom tambahan migrasi nama provinsi. | `schema.ts:1937–1951` |
| `alamat_lengkap` | `TEXT` | `NULL` | — | — | Kolom tambahan migrasi alamat lengkap *(duplikat historis dari `alamat`)*. | `schema.ts:1937–1951` |

- **Constraints & Indexes:** `FK kode_kabupaten_kota -> wilayah_administratif(kode_kabupaten_kota)`; indeks `idx_samsat_wilayah` (`kode_kabupaten_kota`), `idx_samsat_biaya` (`id_biaya_layanan`).

---

### 26. `samsat_pricing`

- **Definisi Sumber:** `server/src/database/schema.ts:424–438`, `1998`, `2119`
- **Jumlah Kolom:** 13 | **FK:** 0 | **Status Penggunaan:** **Confirmed (Aktif)**
- **Peran & Kepemilikan:** Katalog item biaya dasar Samsat yang mendukung pemisahan tarif kendaraan R4 (`biaya_dasar`, `is_active`) dan R2 (`biaya_dasar_r2`, `is_active_r2`) serta metadata JSON di `data_json`.

| Kolom | Tipe | Nullable | Key | Default | Deskripsi & Penggunaan | Evidence |
|---|---|---|---|---|---|---|
| `id` | `TEXT` | `NOT NULL` | `PK` | — | Identifier unik item tarif Samsat. | `schema.ts:425` |
| `nama_item` | `TEXT` | `NOT NULL` | — | — | Nama komponen biaya Samsat. | `schema.ts:426` |
| `kategori` | `TEXT` | `NOT NULL` | — | — | Kategori biaya (mis. pajak, PNBP, pengurusan). | `schema.ts:427` |
| `tipe_kendaraan` | `TEXT` | `NOT NULL` | — | — | Cakupan tipe kendaraan item. | `schema.ts:428` |
| `biaya_dasar` | `INTEGER` | `NOT NULL` | `CHK` | `0` | Tarif dasar R4/umum dalam rupiah (`>= 0`). | `schema.ts:429` |
| `biaya_dasar_r2` | `INTEGER` | `NULL` | `CHK` | `NULL` | Tarif dasar khusus kendaraan roda 2 (`IS NULL OR >= 0`). | `schema.ts:2119` |
| `deskripsi` | `TEXT` | `NULL` | — | — | Penjelasan item tarif. | `schema.ts` |
| `is_active` | `INTEGER` | `NOT NULL` | `CHK` | `1` | Status aktif item untuk R4 (`0`/`1`). | `schema.ts` |
| `is_active_r2` | `INTEGER` | `NOT NULL` | `CHK` | `1` | Status aktif item untuk R2 (`0`/`1`). | `schema.ts:2119` |
| `is_configured` | `INTEGER` | `NOT NULL` | `CHK` | `0` | Flag apakah item sudah dikonfigurasi penuh (`0`/`1`). | `schema.ts` |
| `data_json` | `TEXT` | `NOT NULL` | — | — | Payload JSON atribut tambahan item pricing (lihat Dokumen `09`). | `schema.ts` |
| `created_at` | `TEXT` | `NOT NULL` | — | `(datetime('now'))` | Timestamp pembuatan baris. | `schema.ts` |
| `updated_at` | `TEXT` | `NOT NULL` | — | `(datetime('now'))` | Timestamp pembaruan terakhir. | `schema.ts` |

- **Constraints & Indexes:** 5 CHECK constraint (`biaya_dasar >= 0`, `biaya_dasar_r2 IS NULL OR biaya_dasar_r2 >= 0`, `is_active IN (0, 1)`, `is_active_r2 IN (0, 1)`, `is_configured IN (0, 1)`); indeks `idx_samsat_pricing_lookup` (`kategori, tipe_kendaraan`), `idx_samsat_pricing_active` (`is_active`).

---

### 27. `samsat_operational_tariffs`

- **Definisi Sumber:** `server/src/database/schema.ts:474–490`, `2138`
- **Jumlah Kolom:** 10 | **FK:** 4 | **Status Penggunaan:** **Confirmed (Aktif)**
- **Peran & Kepemilikan:** Matriks tarif operasional aktual per kombinasi `(samsat_id, pricing_item_id, tipe_kendaraan)` dengan pemisahan kendaraan `'Mobil'` dan `'Motor'`.

| Kolom | Tipe | Nullable | Key | Default | Deskripsi & Penggunaan | Evidence |
|---|---|---|---|---|---|---|
| `id` | `TEXT` | `NOT NULL` | `PK` | — | Identifier unik tarif operasional. | `schema.ts:475` |
| `samsat_id` | `TEXT` | `NOT NULL` | `FK`, `UQ` | — | Referensi ke `samsat_offices(id) ON DELETE RESTRICT`. | `schema.ts:476` |
| `pricing_item_id` | `TEXT` | `NOT NULL` | `FK`, `UQ` | — | Referensi ke `samsat_pricing(id) ON DELETE RESTRICT`. | `schema.ts:477` |
| `tipe_kendaraan` | `TEXT` | `NOT NULL` | `UQ`, `CHK` | `'Mobil'` | Tipe kendaraan tarif: `'Mobil'` atau `'Motor'`. | `schema.ts:2138` |
| `nominal` | `INTEGER` | `NOT NULL` | `CHK` | — | Nominal tarif operasional dalam rupiah (`>= 0`). | `schema.ts` |
| `is_active` | `INTEGER` | `NOT NULL` | `CHK` | `1` | Status aktif tarif (`0`/`1`). | `schema.ts` |
| `created_by_employee_id` | `TEXT` | `NULL` | `FK` | — | Referensi ke `employees(id) ON DELETE SET NULL` pembuat tarif. | `schema.ts` |
| `updated_by_employee_id` | `TEXT` | `NULL` | `FK` | — | Referensi ke `employees(id) ON DELETE SET NULL` pengubah terakhir. | `schema.ts` |
| `created_at` | `TEXT` | `NOT NULL` | — | `(datetime('now'))` | Timestamp pembuatan baris. | `schema.ts` |
| `updated_at` | `TEXT` | `NOT NULL` | — | `(datetime('now'))` | Timestamp pembaruan terakhir. | `schema.ts` |

- **Constraints & Indexes:** 4 FK (`samsat_id`, `pricing_item_id`, `created_by_employee_id`, `updated_by_employee_id`), `UNIQUE(samsat_id, pricing_item_id, tipe_kendaraan)`, `CHECK(tipe_kendaraan IN ('Mobil', 'Motor'))`, `CHECK(nominal >= 0)`, `CHECK(is_active IN (0, 1))`; indeks `idx_samsat_tariffs_office`, `idx_samsat_tariffs_item`, `idx_samsat_tariffs_active`, `idx_samsat_tariffs_lookup` (`samsat_id, pricing_item_id, tipe_kendaraan`).

---

### 28. `service_pricing_configs`

- **Definisi Sumber:** `server/src/database/schema.ts:850–860`
- **Jumlah Kolom:** 9 | **FK:** 0 | **Status Penggunaan:** **Confirmed (Aktif — menggantikan `biaya_layanan`)**
- **Peran & Kepemilikan:** Konfigurasi tarif jasa layanan dan antar-jemput aktif per kombinasi layanan dan kantor Samsat/wilayah.

| Kolom | Tipe | Nullable | Key | Default | Deskripsi & Penggunaan | Evidence |
|---|---|---|---|---|---|---|
| `id` | `TEXT` | `NOT NULL` | `PK` | — | Identifier unik konfigurasi harga layanan. | `schema.ts:851` |
| `service_id` | `TEXT` | `NOT NULL` | — | — | ID layanan *(relasi logis ke `services.id`, tanpa DDL FK)*. | `schema.ts:852` |
| `service_name` | `TEXT` | `NOT NULL` | — | — | Nama layanan terdenormalisasi. | `schema.ts:853` |
| `samsat_id` | `TEXT` | `NOT NULL` | — | — | ID kantor Samsat *(relasi logis ke `samsat_offices.id`, tanpa DDL FK)*. | `schema.ts:854` |
| `wilayah` | `TEXT` | `NOT NULL` | — | — | Nama wilayah cakupan. | `schema.ts:855` |
| `biaya_jasa` | `REAL` | `NOT NULL` | — | `0` | Tarif jasa standar untuk kombinasi ini. | `schema.ts:856` |
| `biaya_antar_jemput` | `REAL` | `NOT NULL` | — | `50000` | Tarif standar antar-jemput berkas. | `schema.ts:857` |
| `data_json` | `TEXT` | `NOT NULL` | — | — | Payload JSON aturan harga tambahan/rincian konfigurasi (lihat Dokumen `09`). | `schema.ts:858` |
| `updated_at` | `TEXT` | `NOT NULL` | — | `(datetime('now'))` | Timestamp pembaruan terakhir. | `schema.ts:859` |

- **Constraints & Indexes:** Indeks `idx_service_pricing_service` (`service_id`), `idx_service_pricing_samsat` (`samsat_id`).

---

### 29. `estimation_templates`

- **Definisi Sumber:** `server/src/database/schema.ts:569–577`
- **Jumlah Kolom:** 7 | **FK:** 0 | **Status Penggunaan:** **Confirmed (Aktif via `dbEstimationRepository`)**
- **Peran & Kepemilikan:** Menyimpan templat perhitungan estimasi biaya dan formulasi komponen tagihan per jenis layanan dan tipe kendaraan.

| Kolom | Tipe | Nullable | Key | Default | Deskripsi & Penggunaan | Evidence |
|---|---|---|---|---|---|---|
| `id` | `TEXT` | `NOT NULL` | `PK` | — | Identifier unik templat estimasi. | `schema.ts:570` |
| `name` | `TEXT` | `NOT NULL` | — | — | Nama templat estimasi. | `schema.ts:571` |
| `service_type` | `TEXT` | `NOT NULL` | — | — | Jenis layanan yang menggunakan templat *(relasi logis ke layanan)*. | `schema.ts:572` |
| `tipe_kendaraan` | `TEXT` | `NOT NULL` | — | — | Klasifikasi kendaraan target templat. | `schema.ts:573` |
| `koefisien_denda` | `REAL` | `NOT NULL` | — | `0.48` | Koefisien perhitungan denda pajak. | `schema.ts:574` |
| `data_json` | `TEXT` | `NOT NULL` | — | — | Dokumen JSON rincian item dan rumus estimasi (lihat Dokumen `09`). | `schema.ts:575` |
| `updated_at` | `TEXT` | `NOT NULL` | — | `(datetime('now'))` | Timestamp pembaruan terakhir templat. | `schema.ts:576` |

- **Constraints & Indexes:** Indeks `idx_estimation_service`, `idx_estimation_vehicle`.

---

### 30. `biaya_layanan` *(Legacy / Deprecated)*

- **Definisi Sumber:** `server/src/database/schema.ts:502–516`
- **Jumlah Kolom:** 12 | **FK:** 1 | **Status Penggunaan:** **Confirmed *(Deprecated/Legacy — hanya ditemukan pada seed & reset)***
- **Peran & Kepemilikan:** Tabel skema biaya jasa generasi awal per layanan; perannya digantikan oleh `service_pricing_configs`.

| Kolom | Tipe | Nullable | Key | Default | Deskripsi & Penggunaan | Evidence |
|---|---|---|---|---|---|---|
| `id` | `TEXT` | `NOT NULL` | `PK` | — | Identifier unik skema biaya layanan. | `schema.ts:503` |
| `service_id` | `TEXT` | `NOT NULL` | `FK` | — | Referensi ke `services(id)`. | `schema.ts:504` |
| `nama_skema` | `TEXT` | `NOT NULL` | — | — | Nama skema biaya layanan. | `schema.ts:505` |
| `biaya_jasa_reguler` | `REAL` | `NOT NULL` | — | `0` | Nominal jasa reguler. | `schema.ts:506` |
| `biaya_pengurusan_khusus` | `REAL` | `NOT NULL` | — | `0` | Nominal pengurusan khusus. | `schema.ts:507` |
| `biaya_antar_jemput` | `REAL` | `NOT NULL` | — | `50000` | Nominal antar-jemput pulang-pergi. | `schema.ts:508` |
| `biaya_antar_saja` | `REAL` | `NOT NULL` | — | `25000` | Nominal layanan antar saja. | `schema.ts:509` |
| `biaya_jemput_saja` | `REAL` | `NOT NULL` | — | `25000` | Nominal layanan jemput saja. | `schema.ts:510` |
| `opsen_pkb_daerah` | `REAL` | `NOT NULL` | — | `0` | Parameter opsen PKB daerah. | `schema.ts:511` |
| `biaya_lainnya_json` | `TEXT` | `NULL` | — | `'{}'` | JSON komponen biaya tambahan (lihat Dokumen `09`). | `schema.ts:512` |
| `created_at` | `TEXT` | `NOT NULL` | — | `(datetime('now'))` | Timestamp pembuatan baris. | `schema.ts:513` |
| `updated_at` | `TEXT` | `NOT NULL` | — | `(datetime('now'))` | Timestamp pembaruan terakhir. | `schema.ts:514` |

- **Constraints & Indexes:** `FK service_id -> services(id)`; indeks `idx_biaya_layanan_svc` (`service_id`).

---

### 31. `harga_dasar_samsat` *(Legacy / Deprecated)*

- **Definisi Sumber:** `server/src/database/schema.ts:527–536`
- **Jumlah Kolom:** 8 | **FK:** 0 | **Status Penggunaan:** **Confirmed *(Deprecated/Legacy — hanya seed & reset)***
- **Peran & Kepemilikan:** Tabel tarif dasar Samsat versi lama yang telah digantikan oleh `samsat_pricing`.

| Kolom | Tipe | Nullable | Key | Default | Deskripsi & Penggunaan | Evidence |
|---|---|---|---|---|---|---|
| `id` | `TEXT` | `NOT NULL` | `PK` | — | Identifier unik item tarif dasar lama. | `schema.ts:528` |
| `nama_item` | `TEXT` | `NOT NULL` | — | — | Nama komponen biaya dasar. | `schema.ts:529` |
| `kategori` | `TEXT` | `NOT NULL` | — | — | Kategori item biaya. | `schema.ts:530` |
| `tipe_kendaraan` | `TEXT` | `NOT NULL` | — | — | Tipe kendaraan terkait. | `schema.ts:531` |
| `biaya_dasar` | `REAL` | `NOT NULL` | — | `0` | Nominal biaya dasar. | `schema.ts:532` |
| `deskripsi` | `TEXT` | `NULL` | — | — | Keterangan item biaya. | `schema.ts:533` |
| `created_at` | `TEXT` | `NOT NULL` | — | `(datetime('now'))` | Timestamp pembuatan baris. | `schema.ts:534` |
| `updated_at` | `TEXT` | `NOT NULL` | — | `(datetime('now'))` | Timestamp pembaruan terakhir. | `schema.ts:535` |

- **Constraints & Indexes:** Indeks `idx_harga_dasar_kat` (`kategori`), `idx_harga_dasar_tipe` (`tipe_kendaraan`).

---

### 32. `aturan_estimasi` *(Legacy)*

- **Definisi Sumber:** `server/src/database/schema.ts:541–551`
- **Jumlah Kolom:** 8 | **FK:** 1 | **Status Penggunaan:** **Partially confirmed** *(Hanya ditemukan pada seed & reset; tidak digunakan oleh estimator runtime aktif)*
- **Peran & Kepemilikan:** Definisi formula denda dan aturan pemutihan per layanan versi awal.

| Kolom | Tipe | Nullable | Key | Default | Deskripsi & Penggunaan | Evidence |
|---|---|---|---|---|---|---|
| `id` | `TEXT` | `NOT NULL` | `PK` | — | Identifier unik aturan estimasi. | `schema.ts:542` |
| `nama_formula` | `TEXT` | `NOT NULL` | — | — | Nama formula estimasi. | `schema.ts:543` |
| `service_id` | `TEXT` | `NOT NULL` | `FK` | — | Referensi ke `services(id)`. | `schema.ts:544` |
| `koefisien_denda` | `REAL` | `NOT NULL` | — | `0.48` | Koefisien perhitungan denda. | `schema.ts:545` |
| `denda_swdkllj_formula` | `TEXT` | `NULL` | — | — | Ekspresi/deskripsi formula denda SWDKLLJ *(penggunaan runtime belum terkonfirmasi)*. | `schema.ts:546` |
| `aturan_pemutihan_json` | `TEXT` | `NULL` | — | `'{}'` | JSON aturan pemutihan pajak (lihat Dokumen `09`). | `schema.ts:547` |
| `created_at` | `TEXT` | `NOT NULL` | — | `(datetime('now'))` | Timestamp pembuatan baris. | `schema.ts:548` |
| `updated_at` | `TEXT` | `NOT NULL` | — | `(datetime('now'))` | Timestamp pembaruan terakhir. | `schema.ts:549` |

- **Constraints & Indexes:** `FK service_id -> services(id)`; indeks `idx_aturan_estimasi_svc` (`service_id`).

---

### 33. `master_proses_samsat` *(Legacy)*

- **Definisi Sumber:** `server/src/database/schema.ts:555–565`
- **Jumlah Kolom:** 8 | **FK:** 1 | **Status Penggunaan:** **Partially confirmed** *(Hanya ditemukan pada seed & reset; belum terkonfirmasi dikonsumsi repository aktif)*
- **Peran & Kepemilikan:** Definisi master tahapan proses Samsat beserta estimasi durasi per layanan.

| Kolom | Tipe | Nullable | Key | Default | Deskripsi & Penggunaan | Evidence |
|---|---|---|---|---|---|---|
| `id` | `TEXT` | `NOT NULL` | `PK` | — | Identifier unik langkah proses master. | `schema.ts:556` |
| `service_id` | `TEXT` | `NOT NULL` | `FK` | — | Referensi ke `services(id)`. | `schema.ts:557` |
| `nama_proses` | `TEXT` | `NOT NULL` | — | — | Nama tahapan proses Samsat. | `schema.ts:558` |
| `urutan` | `INTEGER` | `NOT NULL` | — | `1` | Urutan langkah proses. | `schema.ts:559` |
| `estimasi_durasi_menit` | `INTEGER` | `NOT NULL` | — | `30` | Estimasi durasi proses dalam menit. | `schema.ts:560` |
| `deskripsi_klien` | `TEXT` | `NULL` | — | — | Penjelasan proses untuk ditampilkan kepada pelanggan *(konsumsi aktif belum terkonfirmasi)*. | `schema.ts:561` |
| `created_at` | `TEXT` | `NOT NULL` | — | `(datetime('now'))` | Timestamp pembuatan baris. | `schema.ts:562` |
| `updated_at` | `TEXT` | `NOT NULL` | — | `(datetime('now'))` | Timestamp pembaruan terakhir. | `schema.ts:563` |

- **Constraints & Indexes:** `FK service_id -> services(id)`; indeks `idx_master_proses_svc` (`service_id, urutan`).

---

## Domain 7 — Documents & Ticket Streaming

### 34. `documents`

- **Definisi Sumber:** `server/src/database/schema.ts:674–693`, `1129–1148`
- **Jumlah Kolom:** 16 | **FK:** 2 | **Status Penggunaan:** **Confirmed (Aktif)**
- **Peran & Kepemilikan:** Registri utama metadata berkas yang disimpan di disk (`LocalDiskDocumentStorage`), mencakup bukti pembayaran, dokumen order, bukti cashback, dengan checksum SHA-256 dan flag soft-delete (`is_active`).

| Kolom | Tipe | Nullable | Key | Default | Deskripsi & Penggunaan | Evidence |
|---|---|---|---|---|---|---|
| `id` | `TEXT` | `NOT NULL` | `PK` | — | Identifier unik dokumen. | `schema.ts:675` |
| `order_no` | `TEXT` | `NULL` | `FK` | — | Referensi ke `orders(order_no) ON DELETE SET NULL`. | `schema.ts:676` |
| `invoice_id` | `TEXT` | `NULL` | `FK` | — | Referensi ke `finance_invoices(invoice_no) ON DELETE SET NULL`. | `schema.ts:677` |
| `document_type` | `TEXT` | `NOT NULL` | — | — | Klasifikasi jenis dokumen (mis. bukti bayar, dokumen order, cashback). | `schema.ts:678` |
| `original_name` | `TEXT` | `NOT NULL` | — | — | Nama file asli saat diunggah. | `schema.ts:679` |
| `storage_name` | `TEXT` | `NOT NULL` | `UQ` | — | Nama/kunci penyimpanan file unik di sistem berkas lokal. | `schema.ts:680` |
| `mime_type` | `TEXT` | `NOT NULL` | — | — | MIME type file (gambar/PDF/dll.). | `schema.ts:681` |
| `size_bytes` | `INTEGER` | `NOT NULL` | — | — | Ukuran file dalam byte. | `schema.ts:682` |
| `sha256` | `TEXT` | `NOT NULL` | — | — | Digest SHA-256 integritas file. | `schema.ts:683` |
| `uploaded_by` | `TEXT` | `NOT NULL` | — | — | Nama pengunggah dokumen. | `schema.ts:684` |
| `uploaded_by_id` | `TEXT` | `NULL` | — | — | ID aktor pengunggah. | `schema.ts:685` |
| `uploaded_by_role` | `TEXT` | `NULL` | — | — | Peran aktor pengunggah. | `schema.ts:686` |
| `metadata_json` | `TEXT` | `NULL` | — | — | Metadata tambahan dokumen berformat JSON (lihat Dokumen `09`). | `schema.ts:687` |
| `is_active` | `INTEGER` | `NOT NULL` | — | `1` | Flag aktif dokumen (`1` aktif, `0` nonaktif/soft-deleted). | `schema.ts:688` |
| `created_at` | `TEXT` | `NOT NULL` | — | `(datetime('now'))` | Waktu unggah dokumen. | `schema.ts:689` |
| `updated_at` | `TEXT` | `NOT NULL` | — | `(datetime('now'))` | Waktu pembaruan terakhir metadata dokumen. | `schema.ts:690` |

- **Constraints & Indexes:** `FK order_no -> orders(order_no) ON DELETE SET NULL`, `FK invoice_id -> finance_invoices(invoice_no) ON DELETE SET NULL`, `UNIQUE(storage_name)`; indeks `idx_documents_order`, `idx_documents_invoice`, `idx_documents_storage_name`, `idx_documents_active`.

---

### 35. `order_documents`

- **Definisi Sumber:** `server/src/database/schema.ts:699–713`
- **Jumlah Kolom:** 13 | **FK:** 1 | **Status Penggunaan:** **Partially confirmed** *(Schema, seed sintetis, dan cleanup pada `dbOrderRepository` terkonfirmasi; lampiran berkas order aktif utamanya melalui `documents` + `orders.data_json`)*
- **Peran & Kepemilikan:** Definisi relasional daftar dokumen masuk/keluar order beserta status verifikasi.

| Kolom | Tipe | Nullable | Key | Default | Deskripsi & Penggunaan | Evidence |
|---|---|---|---|---|---|---|
| `id` | `TEXT` | `NOT NULL` | `PK` | — | Identifier unik dokumen order. | `schema.ts:700` |
| `order_no` | `TEXT` | `NOT NULL` | `FK` | — | Order pemilik dokumen (`orders.order_no`). | `schema.ts:701` |
| `arah_dokumen` | `TEXT` | `NOT NULL` | `CHK` | — | Arah dokumen: `'MASUK'` atau `'KELUAR'`. | `schema.ts:702` |
| `kategori_dokumen` | `TEXT` | `NOT NULL` | — | — | Kategori dokumen order. | `schema.ts:703` |
| `nama_file_asli` | `TEXT` | `NOT NULL` | — | — | Nama berkas asli. | `schema.ts:704` |
| `storage_path` | `TEXT` | `NOT NULL` | — | — | Path lokasi berkas tersimpan. | `schema.ts:705` |
| `mime_type` | `TEXT` | `NOT NULL` | — | — | MIME type file. | `schema.ts:706` |
| `file_size` | `INTEGER` | `NOT NULL` | — | — | Ukuran berkas (byte). | `schema.ts:707` |
| `sha256_hash` | `TEXT` | `NOT NULL` | — | — | Hash SHA-256 berkas. | `schema.ts:708` |
| `status_verifikasi` | `TEXT` | `NULL` | `CHK` | `'PENDING'` | Status verifikasi (`'PENDING'`, `'VALID'`, `'DITOLAK'`). | `schema.ts:709` |
| `keterangan` | `TEXT` | `NULL` | — | — | Catatan verifikasi dokumen. | `schema.ts:710` |
| `uploaded_by_id` | `TEXT` | `NOT NULL` | — | — | ID aktor pengunggah. | `schema.ts:711` |
| `created_at` | `TEXT` | `NULL` | — | `(datetime('now'))` | Timestamp pencatatan baris. | `schema.ts:712` |

- **Constraints & Indexes:** `FK order_no -> orders(order_no) ON DELETE CASCADE`, `CHECK(arah_dokumen IN ('MASUK', 'KELUAR'))`, `CHECK(status_verifikasi IN ('PENDING', 'VALID', 'DITOLAK'))`; indeks `idx_order_documents_order`, `idx_order_documents_arah`.

---

### 36. `document_tickets`

- **Definisi Sumber:** `server/src/database/schema.ts:718–728`
- **Jumlah Kolom:** 9 | **FK:** 2 | **Status Penggunaan:** **Partially confirmed** *(Skema & cleanup order ada; tiket streaming preview/download aktif pada `documentTicketService.ts` saat ini disimpan di memori `Map`, bukan membaca tabel ini)*
- **Peran & Kepemilikan:** Rancangan tabel tiket pengambilan/akses dokumen terkait order.

| Kolom | Tipe | Nullable | Key | Default | Deskripsi & Penggunaan | Evidence |
|---|---|---|---|---|---|---|
| `ticket_code` | `TEXT` | `NOT NULL` | `PK` | — | Kode unik tiket dokumen. | `schema.ts:719` |
| `order_no` | `TEXT` | `NOT NULL` | `FK` | — | Referensi ke `orders(order_no) ON DELETE CASCADE`. | `schema.ts:720` |
| `ticket_type` | `TEXT` | `NOT NULL` | — | — | Jenis tiket dokumen *(penggunaan runtime di SQLite belum terkonfirmasi)*. | `schema.ts:721` |
| `purpose` | `TEXT` | `NOT NULL` | — | — | Tujuan penerbitan tiket *(penggunaan runtime belum terkonfirmasi)*. | `schema.ts:722` |
| `issued_by` | `TEXT` | `NULL` | `FK` | — | Referensi ke `employees(id)` penerbit tiket. | `schema.ts:723` |
| `recipient_name` | `TEXT` | `NOT NULL` | — | — | Nama penerima tiket. | `schema.ts:724` |
| `is_redeemed` | `INTEGER` | `NOT NULL` | — | `0` | Status penukaran tiket (`0`/`1`). | `schema.ts:725` |
| `expires_at` | `TEXT` | `NULL` | — | — | Batas waktu kedaluwarsa tiket. | `schema.ts:726` |
| `created_at` | `TEXT` | `NULL` | — | `(datetime('now'))` | Timestamp pembuatan baris. | `schema.ts:727` |

- **Constraints & Indexes:** `FK order_no -> orders(order_no) ON DELETE CASCADE`, `FK issued_by -> employees(id)`; indeks `idx_doc_tickets_order`, `idx_doc_tickets_redeemed`.

---

## Domain 8 — Audit Logs & Notifications

### 37. `audit_logs`

- **Definisi Sumber:** `server/src/database/schema.ts:646–656`
- **Jumlah Kolom:** 9 | **FK:** 0 | **Status Penggunaan:** **Confirmed (Aktif)**
- **Peran & Kepemilikan:** Menyimpan jejak aktivitas pengguna pada modul aplikasi. Secara default bersifat *append-only* melalui `dbAuditRepository.ts`, dengan mekanisme clear terkontrol yang dicatat ke `security_audit_logs`.

| Kolom | Tipe | Nullable | Key | Default | Deskripsi & Penggunaan | Evidence |
|---|---|---|---|---|---|---|
| `id` | `TEXT` | `NOT NULL` | `PK` | — | Identifier unik entri log audit. | `schema.ts:647` |
| `user_id` | `TEXT` | `NOT NULL` | — | — | ID aktor pelaksana aksi *(relasi logis ke `users.id`)*. | `schema.ts:648` |
| `user_name` | `TEXT` | `NOT NULL` | — | — | Nama pengguna snapshot saat aksi terjadi. | `schema.ts:649` |
| `user_role` | `TEXT` | `NOT NULL` | — | — | Peran pengguna snapshot saat aksi terjadi. | `schema.ts:650` |
| `action` | `TEXT` | `NOT NULL` | — | — | Nama atau kode aksi yang dilakukan. | `schema.ts:651` |
| `module` | `TEXT` | `NOT NULL` | — | — | Modul sumber peristiwa audit. | `schema.ts:652` |
| `details` | `TEXT` | `NOT NULL` | — | — | Ringkasan tekstual detail peristiwa. | `schema.ts:653` |
| `metadata_json` | `TEXT` | `NULL` | — | — | Payload JSON metadata peristiwa audit (lihat Dokumen `09`). | `schema.ts:654` |
| `created_at` | `TEXT` | `NOT NULL` | — | `(datetime('now'))` | Timestamp peristiwa audit. | `schema.ts:655` |

- **Constraints & Indexes:** Indeks `idx_audit_created` (`created_at`).

---

### 38. `security_audit_logs`

- **Definisi Sumber:** `server/src/database/schema.ts:660–670`
- **Jumlah Kolom:** 9 | **FK:** 0 | **Status Penggunaan:** **Confirmed (Aktif)**
- **Peran & Kepemilikan:** Log audit keamanan terpisah yang tidak ikut terhapus oleh aksi pembersihan `audit_logs`, dipakai antara lain oleh operasi sensitif `auditController`, penghapusan permanen, dan peristiwa keamanan.

| Kolom | Tipe | Nullable | Key | Default | Deskripsi & Penggunaan | Evidence |
|---|---|---|---|---|---|---|
| `id` | `TEXT` | `NOT NULL` | `PK` | — | Identifier unik log keamanan. | `schema.ts:661` |
| `user_id` | `TEXT` | `NOT NULL` | — | — | ID aktor pelaksana. | `schema.ts:662` |
| `user_name` | `TEXT` | `NOT NULL` | — | — | Nama aktor snapshot. | `schema.ts:663` |
| `user_role` | `TEXT` | `NOT NULL` | — | — | Peran aktor snapshot. | `schema.ts:664` |
| `action` | `TEXT` | `NOT NULL` | — | — | Jenis aksi keamanan. | `schema.ts:665` |
| `module` | `TEXT` | `NOT NULL` | — | — | Modul sumber peristiwa keamanan. | `schema.ts:666` |
| `details` | `TEXT` | `NOT NULL` | — | — | Deskripsi peristiwa keamanan. | `schema.ts:667` |
| `metadata_json` | `TEXT` | `NULL` | — | — | Payload JSON metadata peristiwa keamanan (lihat Dokumen `09`). | `schema.ts:668` |
| `created_at` | `TEXT` | `NOT NULL` | — | `(datetime('now'))` | Timestamp peristiwa keamanan. | `schema.ts:669` |

- **Constraints & Indexes:** Indeks `idx_security_audit_created` (`created_at`).

---

### 39. `notification_settings`

- **Definisi Sumber:** `server/src/database/schema.ts:733–742`
- **Jumlah Kolom:** 8 | **FK:** 0 | **Status Penggunaan:** **Confirmed (Aktif)**
- **Peran & Kepemilikan:** Pengaturan konfigurasi global pemicu notifikasi email SMTP dan daftar email penerima.

| Kolom | Tipe | Nullable | Key | Default | Deskripsi & Penggunaan | Evidence |
|---|---|---|---|---|---|---|
| `id` | `TEXT` | `NOT NULL` | `PK` | `'global'` | Kunci konfigurasi tunggal (bawaan `'global'`). | `schema.ts:734` |
| `recipient_emails` | `TEXT` | `NOT NULL` | — | `'[]'` | JSON array alamat email penerima notifikasi (lihat Dokumen `09`). | `schema.ts:735` |
| `notify_tagihan_reminder` | `INTEGER` | `NOT NULL` | — | `1` | Toggle notifikasi pengingat tagihan (`0`/`1`). | `schema.ts:736` |
| `notify_tagihan_perubahan` | `INTEGER` | `NOT NULL` | — | `1` | Toggle notifikasi perubahan tagihan (`0`/`1`). | `schema.ts:737` |
| `notify_order_update` | `INTEGER` | `NOT NULL` | — | `1` | Toggle notifikasi pembaruan order (`0`/`1`). | `schema.ts:738` |
| `notify_proses_gagal` | `INTEGER` | `NOT NULL` | — | `1` | Toggle notifikasi proses gagal/terkendala (`0`/`1`). | `schema.ts:739` |
| `updated_at` | `TEXT` | `NOT NULL` | — | `(datetime('now'))` | Timestamp pembaruan pengaturan. | `schema.ts:740` |
| `updated_by` | `TEXT` | `NULL` | — | — | Identitas pengubah pengaturan terakhir. | `schema.ts:741` |

- **Constraints & Indexes:** Primary key pada `id`; tidak ada indeks sekunder tambahan.

---

### 40. `notification_logs`

- **Definisi Sumber:** `server/src/database/schema.ts:744–753`
- **Jumlah Kolom:** 8 | **FK:** 0 | **Status Penggunaan:** **Confirmed (Aktif)**
- **Peran & Kepemilikan:** Riwayat pengiriman email SMTP beserta status berhasil/gagal dan pesan error diagnostik.

| Kolom | Tipe | Nullable | Key | Default | Deskripsi & Penggunaan | Evidence |
|---|---|---|---|---|---|---|
| `id` | `TEXT` | `NOT NULL` | `PK` | — | Identifier unik log pengiriman email. | `schema.ts:745` |
| `type` | `TEXT` | `NOT NULL` | — | — | Tipe notifikasi email. | `schema.ts:746` |
| `recipient` | `TEXT` | `NOT NULL` | — | — | Alamat email penerima. | `schema.ts:747` |
| `title` | `TEXT` | `NOT NULL` | — | — | Judul/subjek notifikasi. | `schema.ts:748` |
| `reference_no` | `TEXT` | `NULL` | — | — | Nomor referensi order/invoice terkait *(relasi logis)*. | `schema.ts:749` |
| `status` | `TEXT` | `NOT NULL` | — | — | Status pengiriman email (berhasil/gagal). | `schema.ts:750` |
| `error_message` | `TEXT` | `NULL` | — | — | Pesan kesalahan jika pengiriman gagal. | `schema.ts:751` |
| `created_at` | `TEXT` | `NOT NULL` | — | `(datetime('now'))` | Timestamp upaya pengiriman email. | `schema.ts:752` |

- **Constraints & Indexes:** Indeks `idx_notif_logs_created` (`created_at`).

---

## Domain 9 — System, Idempotency & Migrations

### 41. `idempotency_keys`

- **Definisi Sumber:** `server/src/database/schema.ts:865–873`, `1690` + `2026-11-11-001`
- **Jumlah Kolom:** 7 | **FK:** 0 | **Status Penggunaan:** **Confirmed (Aktif)**
- **Peran & Kepemilikan:** Menyimpan respons ter-cache berbasis kunci idempotensi dan hash payload agar pengulangan request API mutasi tidak menggandakan data finansial/operasional.

| Kolom | Tipe | Nullable | Key | Default | Deskripsi & Penggunaan | Evidence |
|---|---|---|---|---|---|---|
| `key` | `TEXT` | `NOT NULL` | `PK` | — | Kunci idempotensi dari header/request klien. | `schema.ts:866` |
| `scope` | `TEXT` | `NOT NULL` | — | — | Ruang lingkup endpoint/operasi idempoten. | `schema.ts:867` |
| `user_id` | `TEXT` | `NULL` | — | — | ID pengguna pemanggil (nullable). | `schema.ts:868` |
| `request_hash` | `TEXT` | `NOT NULL` | — | — | Hash isi permintaan untuk mendeteksi konflik payload pada key yang sama. | `schema.ts:869` |
| `resource_id` | `TEXT` | `NULL` | — | — | Identifier resource hasil operasi (ditambahkan di `migrateIdempotencyKeysTable`). | `schema.ts:1690` |
| `response_json` | `TEXT` | `NOT NULL` | — | — | Respons HTTP/JSON tersimpan untuk replay idempoten (lihat Dokumen `09`). | `schema.ts:870` |
| `created_at` | `TEXT` | `NOT NULL` | — | `(datetime('now'))` | Timestamp pembuatan entri idempotensi. | `schema.ts:871` |

- **Constraints & Indexes:** Indeks `idx_idempotency_scope` (`scope, key`), `idx_idempotency_scope_resource` (`scope, resource_id`, dari `2026-11-11-001`).

---

### 42. `file_deletion_jobs`

- **Definisi Sumber:** `server/src/database/schema.ts:970–980`, `1763`
- **Jumlah Kolom:** 9 | **FK:** 0 | **Status Penggunaan:** **Confirmed (Aktif di `permanentErasureService.ts`)**
- **Peran & Kepemilikan:** Antrean penghapusan fisik berkas dokumen di disk (`storage`) secara andal dan mendukung mekanisme retry saat penghapusan permanen order/dokumen gagal karena lock OS.

| Kolom | Tipe | Nullable | Key | Default | Deskripsi & Penggunaan | Evidence |
|---|---|---|---|---|---|---|
| `id` | `TEXT` | `NOT NULL` | `PK` | — | Identifier unik job penghapusan berkas. | `schema.ts:971` |
| `file_path` | `TEXT` | `NOT NULL` | — | — | Path file yang harus dihapus dari disk. | `schema.ts:972` |
| `category` | `TEXT` | `NOT NULL` | — | — | Kategori pekerjaan/jenis berkas yang dihapus. | `schema.ts:973` |
| `status` | `TEXT` | `NOT NULL` | `CHK` | `'PENDING'` | Status job (`'PENDING'`, `'PROCESSING'`, `'COMPLETED'`, `'FAILED'`). | `schema.ts:974` |
| `retry_count` | `INTEGER` | `NOT NULL` | — | `0` | Jumlah percobaan ulang yang telah dilakukan. | `schema.ts:975` |
| `max_retries` | `INTEGER` | `NOT NULL` | — | `3` | Batas maksimal percobaan ulang. | `schema.ts:976` |
| `last_error` | `TEXT` | `NULL` | — | — | Pesan error percobaan penghapusan terakhir. | `schema.ts:977` |
| `created_at` | `TEXT` | `NOT NULL` | — | `(datetime('now'))` | Timestamp antrean dibuat. | `schema.ts:978` |
| `updated_at` | `TEXT` | `NOT NULL` | — | `(datetime('now'))` | Timestamp pembaruan terakhir status job. | `schema.ts:979` |

- **Constraints & Indexes:** `CHECK(status IN ('PENDING', 'PROCESSING', 'COMPLETED', 'FAILED'))`; indeks `idx_file_del_status` (`status`).

---

### 43. `schema_migrations`

- **Definisi Sumber:** `server/src/database/migrations/migrationFramework.ts:230–254`, serta `2026-11-14-001`, `2026-11-15-001`, `2026-11-19-001`
- **Jumlah Kolom:** 13 | **FK:** 0 | **Status Penggunaan:** **Confirmed** *(Dibuat secara aditif saat migrasi bertanggal/framework dijalankan)*
- **Peran & Kepemilikan:** Menyimpan riwayat versi migrasi skema yang telah dijalankan, checksum SHA-256 integritas skrip, status rollback, dan metadata kontrak.

| Kolom | Tipe | Nullable | Key | Default | Deskripsi & Penggunaan | Evidence |
|---|---|---|---|---|---|---|
| `id` | `TEXT` | `NOT NULL` | `PK` | — | Identifier unik migrasi (mis. `'2026-11-19-001-order-cost-revisions'`). | `migrationFramework.ts:231` |
| `applied_at` | `TEXT` | `NOT NULL` | — | `(datetime('now'))` | Timestamp migrasi dijalankan. | `migrationFramework.ts:232` |
| `description` | `TEXT` | `NULL` | — | — | Deskripsi ringkas perubahan migrasi. | `migrationFramework.ts:233` |
| `version_order` | `INTEGER` | `NULL` | — | — | Nomor urut versi migrasi *(ditambahkan aditif oleh framework)*. | `migrationFramework.ts` |
| `name` | `TEXT` | `NULL` | — | — | Nama manusiawi migrasi *(kolom framework)*. | `migrationFramework.ts` |
| `checksum` | `TEXT` | `NULL` | — | — | Checksum SHA-256 skrip migrasi *(kolom framework)*. | `migrationFramework.ts` |
| `status` | `TEXT` | `NOT NULL` | — | `'APPLIED'` | Status eksekusi (`'APPLIED'`, `'FAILED'`, `'ROLLED_BACK'`). | `migrationFramework.ts` |
| `requires_fk_disabled` | `INTEGER` | `NOT NULL` | — | `0` | Flag apakah migrasi membutuhkan `PRAGMA foreign_keys = OFF`. | `migrationFramework.ts` |
| `is_reversible` | `INTEGER` | `NOT NULL` | — | `0` | Flag apakah migrasi mendukung rollback. | `migrationFramework.ts` |
| `execution_ms` | `INTEGER` | `NULL` | — | — | Lama waktu eksekusi migrasi dalam milidetik. | `migrationFramework.ts` |
| `error_message` | `TEXT` | `NULL` | — | — | Pesan error bila eksekusi migrasi berstatus `'FAILED'`. | `migrationFramework.ts` |
| `rolled_back_at` | `TEXT` | `NULL` | — | — | Timestamp apabila migrasi di-rollback. | `migrationFramework.ts` |
| `contract_json` | `TEXT` | `NULL` | — | — | Snapshot JSON kontrak dependensi migrasi (lihat Dokumen `09`). | `migrationFramework.ts` |

- **Constraints & Indexes:** Primary key pada `id`; indeks `idx_schema_migrations_status_order` (`status, version_order, applied_at`, `migrationFramework.ts:263`).

---

## 10. Catatan Khusus: Tabel Terhapus & Referensi Non-Schema

Selain **43 tabel** aktif/terdefinisi di atas, inspeksi statis menemukan 3 nama tabel lain dalam kode sumber yang penting dicatat untuk menghindari kebingungan saat pemeliharaan skema:

1. **`employee_accounts` (Dihapus / Dropped):**
   - Dihapus secara eksplisit lewat `DROP TABLE IF EXISTS employee_accounts;` (`schema.ts:296`, `1597`) setelah datanya dikonsolidasikan ke `users`.
   - Masih diperiksa keberadaannya secara defensif oleh `permanentErasureService.ts`.
2. **`payroll_history` (Referensi Tanpa DDL `CREATE TABLE`):**
   - Direferensikan oleh query penghapusan/pembersihan pada `server/src/repositories/dbEmployeeRepository.ts:260`, namun tidak ditemukan definisi `CREATE TABLE payroll_history` pada `schema.ts` maupun `migrations/`.
3. **`order_messenger_tasks` (Referensi Tanpa DDL `CREATE TABLE`):**
   - Direferensikan pada operasi cleanup di `server/src/repositories/dbOrderRepository.ts:936`, namun tidak ditemukan definisi `CREATE TABLE order_messenger_tasks` pada `schema.ts` maupun `migrations/`.
