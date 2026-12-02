# 17 — Alur Master Data, Karyawan, Pengguna & Hak Akses (*Master Data & Admin Workflow*)

> **Basis Bukti:** Inspeksi statis Frontend (`MasterData.tsx`, `MasterDataContent.tsx`, `MasterLayanan.tsx`, `HargaDasarSamsat.tsx`, `BiayaLayanan.tsx`, `WilayahSamsatManager.tsx`, `MetodePembayaranMaster.tsx`, `EstimationMasterManager.tsx`, `EstimatorR4Tahunan.tsx`, `EstimatorR2Tahunan.tsx`, `EstimatorExtended.tsx`, `ManajemenPengguna.tsx`, `AccessManagement.tsx`, `Settings.tsx`, `Profile.tsx`, `PermanentErasureDialog.tsx`, serta store terkait) dan Backend (`serviceRoutes.ts`, `pricingRoutes.ts`, `estimationRoutes.ts`, `wilayahRoutes.ts`, `paymentMethodRoutes.ts`, `employeeRoutes.ts`, `userRoutes.ts`, `permissionRoutes.ts`, beserta controller, service, dan repository terkait).

---

## 1. Catatan Otorisasi Umum Modul Master Data vs. Manajemen

Terdapat perbedaan pola otorisasi backend di area ini:
- **`serviceRoutes.ts`, `pricingRoutes.ts`, `estimationRoutes.ts`, `wilayahRoutes.ts`:** Mutasi (`POST`/`PUT`/`DELETE`) memeriksa `requireAuth` + `requireRoles("administrator", "admin")`, **tanpa** memanggil middleware `requirePermission(...)` dinamis per sub-modul.
- **`paymentMethodRoutes.ts`:** Mutasi memeriksa `requireRoles("administrator", "admin", "finance")` **dan** `requirePermission("master-metode-pembayaran", "manage")`.
- **`employeeRoutes.ts`, `userRoutes.ts`, `permissionRoutes.ts`:** Penegakan ganda (`requireRoles` + `requirePermission`, dengan `Permanent Erasure` dan ubah `role_permissions` khusus **`administrator` / SVP**).

---

## 2. Alur Master Data Operasional & Penetapan Tarif

### 2.1 Master Layanan (`MasterLayanan.tsx`, `serviceStore.ts`, `serviceService.ts`)
- **Akses:** Read untuk semua staff terautentikasi (`GET /api/services`), mutasi untuk `administrator` & `admin`.
- **Alur Edit & Status:**
  - Mengelola **8 layanan kanonikal** (`svc-perp-1th` s.d. `svc-lainnya`). `nama_layanan` dikunci baik di UI maupun server (`lockedNamaLayanan`).
  - Operator dapat mengubah `deskripsi`, daftar syarat dokumen (`requirements[]`, menaikkan `requirements_version`), serta mengaktifkan/menonaktifkan (`status_aktif`: `1`/`0`).
- **Exception Hapus (`serviceService.ts:122–125`):** Seluruh 8 ID layanan kanonikal dilindungi keras (**`400 CANONICAL_SERVICE_PROTECTED`**). Untuk ID non-kanonikal, `dbServiceRepository.delete` melakukan *soft-deactivate* jika pernah dipakai di `orders`, `finance_invoices`, atau `service_pricing_configs`.

### 2.2 Harga Dasar Samsat & Biaya Layanan (`HargaDasarSamsat.tsx`, `BiayaLayanan.tsx`, `pricingService.ts`)
- **Harga Dasar Samsat (`/api/pricing/samsat*`, `/samsat-tariffs`):**
  1. Memisahkan tarif kendaraan **Mobil (R4)** (`biaya_dasar`, `is_active`) dan **Motor (R2)** (`biaya_dasar_r2`, `is_active_r2`).
  2. **Tambah Komponen Nasional (`POST /api/pricing/samsat`):** Menghasilkan kode urut `MK-XX` / `MM-XX`, menolak duplikasi (`409 DUPLICATE_COMPONENT`).
  3. **Edit Tarif Nasional (`PUT /api/pricing/samsat/:id`):** Mengubah tarif acuan nasional.
  4. **Override Tarif Per-Samsat (`PUT` / `DELETE /api/pricing/samsat-tariffs`):** Nilai yang disamakan dengan tarif nasional atau dikosongkan (`null`) otomatis menghapus baris override di `samsat_operational_tariffs` (idempoten); nilai berbeda di-upsert per `(samsat_id, pricing_item_id, tipe_kendaraan)`.
- **Biaya Layanan (`/api/pricing/services*`):**
  - Mengelola konfigurasi biaya jasa & komponen per pasangan `(serviceId, samsatId)`. Menolak duplikasi (`409 DUPLICATE_CONFIG`) atau Samsat tidak ada (`404 SAMSAT_NOT_FOUND`).
  - **Batch Replicate (`POST /api/pricing/services/batch-replicate`):** Menyalin konfigurasi ke semua kantor Samsat dengan kebijakan `PRESERVE_EXISTING_CUSTOM` atau `OVERWRITE_ALL`.
  - Di UI `BiayaLayanan.tsx`, modal aturan estimasi mengirim 1 `PUT` templat per kendaraan (`Mobil` & `Motor`) lalu menjalankan `applyConfigToAllSamsats` (`applyBiayaLayanan: false, applyKomponenSamsat: true`).

### 2.3 Wilayah Administratif & Kantor Samsat (`WilayahSamsatManager.tsx`, `wilayahController.ts`)
- **Wilayah (`GET /api/wilayah`):** Referensi baca-saja **514 kabupaten/kota Kemendagri 2025**.
- **Kantor Samsat (`/api/samsat/offices`):**
  - Tambah/ubah memvalidasi keberadaan `kode_kabupaten_kota` (`404`), menormalisasi nama kantor (`normalizeSamsatOfficeName`), dan mensanitasi URL Google Maps (`sanitizeGoogleMapsUrl`).
  - Hapus menolak **`409 Conflict`** bila kantor Samsat masih dirujuk oleh `service_pricing_configs`, `samsat_operational_tariffs`, atau `orders`.
  - **Ketidaksesuaian In-Memory Seeding (`pricingStore.addSamsat`):** Penambahan kantor Samsat hanya memanggil `POST /api/samsat/offices`, lalu menyemai baris default 7 layanan hanya di memori Frontend (`this.biayaLayananRows`) tanpa memanggil `POST /api/pricing/services`, sehingga konfigurasi default tersebut hilang saat reload kecuali diedit eksplisit.

### 2.4 Master Metode Pembayaran (`MetodePembayaranMaster.tsx`, `paymentMethodService.ts`)
- **Jenis Saluran Diizinkan:** Hanya `"Tunai"` dan `"Transfer Bank"`.
- **Aturan Bisnis & Validasi:**
  1. **Single Active Tunai:** Sistem hanya mengizinkan maksimal **1 entri `Tunai` berstatus `Aktif`** (`409 DUPLICATE_TUNAI`).
  2. **Unik Rekening Bank:** Menolak pasangan `(LOWER(bank), nomor_rekening)` ganda (`409 DUPLICATE_ACCOUNT`).
  3. **Enable / Disable (`PATCH /api/payment-methods/:id/status`):** Mengubah `"Aktif"` ↔ `"Nonaktif"` (memblokir saluran nonaktif pada pembuatan order & pembayaran baru).
  4. **Hapus (`DELETE /api/payment-methods/:id`):** Ditolak **`409 CANNOT_DELETE_REFERENCED_PAYMENT_METHOD`** jika sudah dipakai di `kas_kantor`, `kas_messenger`, `pengeluaran`, atau `invoice_payments`; dialog UI menyediakan tombol fallback *"Nonaktifkan"*.

### 2.5 Master Estimasi & Kalkulator (`EstimationMasterManager.tsx`, `EstimatorR4Tahunan.tsx`, `EstimatorR2Tahunan.tsx`, `EstimatorExtended.tsx`)
- Mengelola **10 templat kanonikal** (5 jenis layanan × R4/R2) melalui `/api/estimation/templates`.
- `estimationStore.ts` menserialkan penulisan per `templateId` lewat `writeQueues` + nomor urut dan melakukan *rollback* state UI bila `PUT` backend gagal.
- Mendukung toggle aktif komponen, toggle `includesInTotal`, penambahan/penghapusan komponen manual (komponen `valueType === "formula"` atau memiliki `ruleId` dilindungi), serta reset per templat/massal.
- **Ketidaksesuaian Label UI:** `EstimatorR4Tahunan.tsx:642` masih menampilkan subjudul `"tersimpan otomatis di browser"`, padahal aksi simpan memanggil `PUT /api/estimation/templates/:id` ke backend.

### 2.6 Dampak Master Data terhadap Alur Operasional

```mermaid
flowchart LR
    SVC["Master Layanan (status_aktif, requirements)"] -->|"Filter layanan + snapshot syarat"| ORD["BuatOrder / Web Publik"]
    WIL["Wilayah & Kantor Samsat"] -->|"Pilihan Asal/Tujuan + Maps"| ORD
    PRICE["Harga Dasar Samsat + Tarif Operasional + Biaya Layanan"] -->|"Kalkulasi total estimasi & PARTIAL_ESTIMATE"| ORD
    EST["Estimation Templates (R4/R2)"] -->|"Rumus & parameter komponen"| ORD
    EST -.->|"Inline modal config"| BIAYA["Biaya Layanan UI"]
    PM["Metode Pembayaran (Aktif)"] -->|"Saluran bayar & snapshot transaksi"| PAY["Order Downpayment, Invoice Pay, Kas Kantor, Kas Messenger"]
```

---

## 3. Alur Manajemen Karyawan, Pengguna & Penghapusan Permanen

### 3.1 Manajemen Karyawan (`MasterDataContent.tsx`, `karyawanPenggunaAdapter.ts`, `employeeService.ts`)
- **Pemisahan Entitas:** Tabel `employees` menyimpan profil HR/operasional (NIK, jabatan, wilayah, gaji, status karyawan), terpisah dari kredensial autentikasi di `users` (`users.employee_id -> employees.id`).
- **Validasi Backend (`employeeService.ts:34–264`):**
  1. NIK KTP wajib tepat 16 digit (`/^\d{16}$/`, `400 INVALID_NIK`) dan unik (`409 NIK_ALREADY_EXISTS`); gaji pokok tidak boleh negatif (`400 INVALID_SALARY`).
  2. **Anti-Eskalasi SVP:** Membuat/mengubah/mempromosikan ke atau menghapus `jabatan === "SVP"` hanya boleh dilakukan **`administrator` (SVP)** (`403 FORBIDDEN`).
  3. **Provisioning Akun Otomatis:** Jika `createAccount && email` diberikan, transaksi `BEGIN IMMEDIATE` sekaligus membuat akun di `users` dengan kata sandi awal format `DDMMYYYY` dari `tgl_lahir` (fallback `"admin123"`).
  4. **Sinkronisasi Cermin (`employees` → `users`):** Memperbarui `nama_lengkap`, `jabatan`, atau `avatar_url` pada `employees` otomatis disinkronkan ke baris `users` tertaut.
  5. **Pemblokir Hapus (`ACTIVE_OPERATIONAL_BLOCKER`):** `DELETE /api/employees/:id` ditolak jika karyawan tercatat di `messenger_reimbursements`, `payroll_history`, atau `messengers`.
- **Ketidaksesuaian UX di Frontend (`MasterDataContent.tsx` & `karyawanPenggunaAdapter.ts`):**
  1. `addKaryawan()` & `updateKaryawan()` memutakhirkan array lokal dan menampilkan `toast.success` **secara sinkron tanpa `await`** terhadap `apiEmployeeProvider` — sehingga error backend (mis. NIK != 16 digit atau duplikat) hanya masuk `console.error`.
  2. Tombol hapus pada tab Karyawan di `MasterDataContent.tsx:210–213` membuka `PermanentErasureDialog` (khusus `administrator`), bukan memanggil `DELETE /api/employees/:id`, sehingga peran `admin` akan menerima `403`.

### 3.2 Manajemen Pengguna & Akun Portal Pelanggan (`ManajemenPengguna.tsx`, `userRoutes.ts`, `userService.ts`)
- **Akun Staf (`/api/users`):**
  - Hanya `administrator` & `admin` (`manajemen-pengguna:manage`), dengan proteksi mutlak bahwa akun SVP tidak dapat diubah/dihapus/di-reset oleh non-SVP (`403 FORBIDDEN`). Larangan hapus diri sendiri (`400`).
  - **Hapus Pengguna (`deleteUser`, `userService.ts:142–187`):** Memeriksa riwayat di `messenger_reimbursements`, `kas_messenger`, `audit_logs`, dan `orders.data_json`. Jika ada jejak riwayat → **soft-deactivate (`status = "Nonaktif"`)**; jika bersih → **hard delete**.
  - **Reset Password (`POST /api/users/:id/reset-password`):** Menetapkan sandi baru dari tanggal lahir `employees.tgl_lahir` (`DDMMYYYY`, fallback `"01011990"`) tanpa mengembalikan plaintext di response API (UI menampilkan hasil kalkulasi tanggal lahir lokal setelah server sukses).
- **Akun Portal Pelanggan Web (`GET /api/users/customers`, `PATCH /api/users/customers/:customerId/status`):**
  - Daftar akun `customers` + `customer_accounts` dapat dilihat oleh `administrator`, `admin`, `finance` (`manajemen-pengguna:view`); pengubahan status `AKTIF` ↔ `NONAKTIF` hanya oleh `administrator` & `admin` (`manage`).
- **Ketidaksesuaian UI Pengguna, Pengaturan & Profil:**
  - `ManajemenPengguna.tsx:213–230` memanggil `activateAccount`/`deactivateAccount` tanpa `await` dan menampilkan toast sukses langsung; baris `151` menganggap missing `auth_user` lokal sebagai `isAdministrator = true` (backend tetap memblokir).
  - `Settings.tsx:40, 543–554`: switch **2FA OTP** hanya state React lokal (`useState(false)`), belum tersambung ke backend.
  - `Profile.tsx:89–112, 328–352`: `handleSave` memanggil `PUT /api/users/:id` yang ditolak `403` untuk `finance`/`messenger` sambil tetap menampilkan `toast.success`; tombol kamera avatar belum memiliki handler; panel `"Aktivitas Terakhir"` memakai data statis placeholder.

### 3.3 Penghapusan Permanen Akun / PII (*Permanent Erasure* — `PermanentErasureDialog.tsx`, `permanentErasureService.ts`)
- **Otorisasi:** **Eksklusif `administrator` (SVP)** + wajib konfirmasi teks persis `"HAPUS PERMANEN"`.
- **Preflight & 6 Pemblokir Keras (`GET /api/users/:id/permanent-erasure-preflight` → `422 ERASURE_BLOCKED`):**
  1. `SELF_DELETION_PROHIBITED`
  2. `LAST_ADMINISTRATOR_PROTECTION` (harus menyisakan minimal 1 admin/SVP aktif lain)
  3. `ACTIVE_MESSENGER_TASKS` (`messenger_tasks` berstatus `DITUGASKAN`/`MENUJU_LOKASI`)
  4. `OUTSTANDING_PETTY_CASH` (`|saldo kas_messenger| > 0`)
  5. `UNFINISHED_REIMBURSEMENTS` (klaim belum `Dibayar`/`Ditolak`)
  6. `ACTIVE_ORDERS_ASSIGNED` (order aktif non-`Selesai`/non-`Batal` dengan kurir tertaut/terkunci)
- **Eksekusi Atomik (`POST /api/users/:id/permanent-erasure`):**
  1. Mengantrekan penghapusan file avatar pribadi (tidak pernah menyentuh dokumen pelanggan/transaksi) ke `file_deletion_jobs`.
  2. Dalam transaksi `BEGIN IMMEDIATE`: mengecek ulang 6 pemblokir (`422 ERASURE_BLOCKED_CONCURRENT`), menetralkan referensi & PII (`[Petugas Dihapus]` / `[Kurir Dihapus]` / `NULL`) di seluruh tabel transaksi serta melakukan *JSON cleansing* terstruktur pada `orders.data_json`, membersihkan `audit_logs` target & menganonimkan nama di log lain, menghapus baris `users`/`employees`/`messengers`, memeriksa `PRAGMA foreign_key_check`, lalu mencatat tepat 1 log keamanan bebas-PII (`PERMANENT_ERASURE_EXECUTED`).
  3. Pasca-commit: memproses `file_deletion_jobs`; jika ada file gagal di-unlink, mengembalikan `status: "DATABASE_COMPLETED"` (`fileCleanupPending: true`) yang dapat diulang lewat `POST /api/users/file-deletion-jobs/:jobId/retry`.

---

## 4. Alur Pengelolaan Hak Akses Dinamis (`AccessManagement.tsx`, `permissionController.ts`)

1. **Inisialisasi & Mode Baca-Saja:** `AccessManagement.tsx` memuat matriks terkini (`GET /api/permissions`), hanya menampilkan **2 kartu peran yang boleh diubah: `admin` dan `finance`** (peran `administrator`/SVP bersifat *non-editable*, sedangkan `messenger` tidak diekspos di kartu editor).
2. **Aturan Edit UI (`AccessManagement.tsx:198–238`):**
   - Mengklik *"Edit Hak Akses"* membuka checkbox.
   - Mematikan `view` otomatis mematikan `manage`; menyalakan `manage` otomatis menyalakan `view`.
   - Toggle `manage` pada `access-management` dikunci agar tidak ada eskalasi hak akses RBAC oleh non-SVP.
   - Berpindah peran saat ada perubahan belum disimpan memicu dialog konfirmasi.
3. **Penyimpanan & Reset (`PUT /api/permissions/:role`, `POST /api/permissions/reset`):**
   - Backend (`permissionController.ts`) wajib `administrator` (SVP), memvalidasi lewat `permissionValidator` (menolak `"svp"`/`"administrator"` dengan `403`, menolak `"messenger"` dengan `400`, memblokir `access-management.manage === true` dan `stage6_supervisi === true`), mencatat `UPDATE_PERMISSIONS` beserta *before/after diff* ke `audit_logs`.
   - **Celah OCC:** Backend mendukung `expectedVersion` / `lastUpdatedAt` (`409 CONCURRENCY_CONFLICT`), namun `AccessManagement.tsx:250` belum mengirimkan kedua field tersebut saat `saveRolePermissions()`.

---

## 5. Diagram Alur Manajemen Pengguna, RBAC & Permanent Erasure (Mermaid)

```mermaid
flowchart TD
    ADM_EMP["Karyawan Baru / Edit (employees)"] -->|"createAccount + email"| USR["Provisioning Akun (users) + Sandi tgl_lahir"]
    USR -->|"POST /users/:id/reset-password"| PWD["Reset Sandi ke DDMMYYYY tgl_lahir"]
    USR -->|"DELETE /users/:id"| CHK_HIST{Punya Riwayat Transaksi?}
    CHK_HIST -->|Ya| SOFT["Soft-Deactivate (status = Nonaktif)"]
    CHK_HIST -->|Tidak| HARD["Hard Delete Baris users"]

    USR -->|"SVP Only: Permanent Erasure Preflight"| BLK{Ada dari 6 Blocker?}
    BLK -->|Ya| BLOCKED["422 ERASURE_BLOCKED"]
    BLK -->|Tidak + Ketik HAPUS PERMANEN| EXEC["BEGIN IMMEDIATE: Anonimisasi PII + Audit + Delete User/Emp -> file_deletion_jobs"]

    SVP_RBAC["SVP di AccessManagement (/manajemen/hak-akses)"] -->|"Edit admin / finance (Stage 6 & access-management terkunci)"| PUT_PERM["PUT /api/permissions/:role -> UPDATE_PERMISSIONS Audit"]
```

---

## 6. Ringkasan Evidence & Kepercayaan

- **Status Keseluruhan:** **Confirmed** — seluruh alur Master Data, validasi tarif/rekening, karyawan/pengguna, RBAC, dan penghapusan permanen terverifikasi di source code.
- **Diskrepansi Kunci:**
  1. Mutasi di `MasterDataContent.tsx` (`addKaryawan`, `updateKaryawan`), `ManajemenPengguna.tsx` (`activateAccount`/`deactivateAccount`), dan `Profile.tsx` (`handleSave`) melakukan panggilan API tanpa menunggu respons sebelum menampilkan `toast.success`.
  2. Tombol hapus di tab Karyawan mengarah ke `PermanentErasureDialog` (`administrator`-only), memblokir `admin` memakai `DELETE /api/employees/:id`.
  3. `pricingStore.addSamsat` hanya menyemai default `biayaLayananRows` di memori klien tanpa persistensi ke `service_pricing_configs`.
  4. `AccessManagement.tsx` belum mengirim `expectedVersion` / `lastUpdatedAt` walau backend mendukung OCC `409 CONCURRENCY_CONFLICT`.
  5. Switch 2FA di `Settings.tsx` dan panel *"Aktivitas Terakhir"* di `Profile.tsx` belum terhubung ke backend.
