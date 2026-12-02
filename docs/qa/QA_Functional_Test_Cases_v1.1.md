# QA Functional Test Cases v1.1 — Sun89 Biro Jasa (`49` Test Cases)

- **Document Version**: `1.1` (Finalized for QA Approval Review — 2026-11-25)
- **Project**: Sun89 Biro Jasa Management System
- **Environment Target**: Staging Synthetic (`Web UI: http://localhost:3100`, `API: http://localhost:3101/api`, `DB: %TEMP%\sun89_manual_staging\staging.sqlite` pasca `npm run staging:reset` + `staging:start`).
- **Global Initial State Rule**: Seluruh `49` Test Case berstatus **`NOT RUN`** dengan `Evidence Reference: PENDING`.
- **Stage 6 Terminology Standard**: Hanya role **`administrator` (SVP)** yang berwenang menyetujui/meloloskan **Stage 6 (`Supervisi`)**. Role `admin` (Admin Operasional) ditolak `403`.
- **Credential Safety Rule**: Kredensial login mengambil nilai demo/bootstrap staging tanpa mencantumkan password maupun JWT secret di dokumen.
- **Global PASS/FAIL Rule**: Status `PASS` hanya sah bila **100%** HTTP, DB, file fisik, dan UI assertion terpenuhi (lihat [QA_Test_Coverage_Matrix_v1.1.md](./QA_Test_Coverage_Matrix_v1.1.md)).

---

## Module A: Authentication & Authorization (`TS-AUTH`)

### 1. `TC-AUTH-001`
- **Test Case ID**: `TC-AUTH-001` | **Test Scenario ID**: `TS-AUTH-01` | **Requirement / Traceability ID**: `BR-AUTH-01`
- **Module**: Authentication & Authorization | **Feature**: Login Multi-Role Staf & Profil Kanonikal
- **Test Case Title**: Login valid seluruh 4 role staf (`administrator`, `admin`, `finance`, `messenger`) & verifikasi `/api/auth/me`
- **Objective**: Memastikan autentikasi staf aktif menerbitkan token valid dan `/api/auth/me` mengembalikan role serta `employeeId` sinkron DB.
- **Test Type**: Positive | **Priority**: `P1`
- **Preconditions**: Staging `:3101` aktif; `TD-USER-001`..`005` berstatus `Aktif`.
- **Environment**: Staging API (`:3101`) | **User Role / Actor**: `administrator` (SVP), `admin`, `finance`, `messenger`
- **Test Data ID**: `TD-USER-001`, `TD-USER-002`, `TD-USER-003`, `TD-USER-004`
- **Test Steps**:
  1. Kirim `POST http://localhost:3101/api/auth/login` (`Content-Type: application/json`, body: `{"email":"<email TD-USER-001..004>","password":"<staging demo credential>"}`) secara terpisah untuk keempat akun (`svp.demo`, `admin.demo`, `finance.demo`, `kurir1.demo`).
  2. Panggil `GET http://localhost:3101/api/auth/me` memakai `Authorization: Bearer <token>` tiap akun.
- **Expected Result per Step**:
  - Step 1: HTTP `200`, `success: true`, objek `user` berisi `role` kanonikal tepat (`administrator`, `admin`, `finance`, `messenger`).
  - Step 2: HTTP `200`, mengembalikan `employeeId` tepat (`EMP-0001` s.d. `EMP-0004`) tanpa kebocoran field hash/salt password.
- **Overall Expected Result & Acceptance Criteria**: Keempat akun memperoleh token sah dengan klaim otoritatif sinkron DB dan zero secret leakage.
- **Initial Execution Status**: `NOT RUN` | **Evidence Reference**: `PENDING` | **Remarks**: —

### 2. `TC-AUTH-002`
- **Test Case ID**: `TC-AUTH-002` | **Test Scenario ID**: `TS-AUTH-02` | **Requirement / Traceability ID**: `BR-AUTH-02`
- **Module**: Authentication & Authorization | **Feature**: Auth Middleware Guard
- **Test Case Title**: Penolakan request anonim (`anonymous`) dan token JWT korup pada endpoint privat
- **Objective**: Memastikan endpoint privat menolak permintaan tanpa token valid dengan `401 UNAUTHENTICATED`.
- **Test Type**: Negative, Security | **Priority**: `P1`
- **Preconditions**: Staging API `:3101` aktif.
- **Environment**: Staging API (`:3101`) | **User Role / Actor**: `anonymous` | **Test Data ID**: `TD-USER-007`
- **Test Steps**:
  1. Tanpa header `Authorization`, kirim `GET /api/orders`, `GET /api/finance/invoices`, `GET /api/messenger/my-tasks`, `GET /api/users`, dan `GET /api/audit-logs`.
  2. Kirim `GET /api/orders` dengan `Authorization: Bearer invalid.token.signature`.
- **Expected Result per Step**:
  - Step 1: Semua endpoint mengembalikan HTTP `401` (`error.code = "UNAUTHENTICATED"`).
  - Step 2: HTTP `401` (`error.code = "UNAUTHENTICATED"`).
- **Overall Expected Result & Acceptance Criteria**: Zero data internal terekspos ke pemanggil tanpa autentikasi valid.
- **Initial Execution Status**: `NOT RUN` | **Evidence Reference**: `PENDING` | **Remarks**: —

### 3. `TC-AUTH-003`
- **Test Case ID**: `TC-AUTH-003` | **Test Scenario ID**: `TS-AUTH-02` | **Requirement / Traceability ID**: `BR-AUTH-02`
- **Module**: Authentication & Authorization | **Feature**: Real-Time Session Revocation
- **Test Case Title**: Pencabutan real-time token & penolakan login akun staf berstatus `Nonaktif`
- **Objective**: Memastikan staf yang diubah ke `Nonaktif` (`TD-USER-008`) ditolak memakai token lama (`401 ACCOUNT_INACTIVE`) dan ditolak saat login ulang.
- **Test Type**: Negative, Security | **Priority**: `P1`
- **Preconditions**: Token `administrator` (SVP) dan akun cadangan `messenger.demo@contoh.local` aktif; eksekusi pada Wave 5 Sub-Wave 5C.
- **Environment**: Staging API (`:3101`) | **User Role / Actor**: `administrator` (SVP) setup → `inactive staff` | **Test Data ID**: `TD-USER-001`, `TD-USER-008`
- **Test Steps**:
  1. Login sebagai `messenger.demo@contoh.local` dan verifikasi `GET /api/auth/me` sukses (`200`). Simpan token sesi tersebut.
  2. Sebagai `administrator` (SVP), panggil `GET /api/users` untuk memperoleh `<targetUserId>` milik `email === "messenger.demo@contoh.local"` secara dinamis (jangan hardcode ID), lalu kirim `PUT /api/users/<targetUserId>` dengan `{"status":"Nonaktif"}` (pastikan status di DB berubah ke `Nonaktif`).
  3. Ulangi `GET /api/auth/me` memakai token lama dari Step 1.
  4. Kirim `POST /api/auth/login` untuk `messenger.demo@contoh.local`.
- **Expected Result per Step**:
  - Step 1: HTTP `200`.
  - Step 2: HTTP `200`.
  - Step 3: HTTP `401` dengan `error.code = "ACCOUNT_INACTIVE"`.
  - Step 4: Ditolak (`401`/`403`, tidak menerbitkan token).
- **Overall Expected Result & Acceptance Criteria**: Token eksisting langsung dicabut pada request berikutnya & login ulang diblokir.
- **Initial Execution Status**: `NOT RUN` | **Evidence Reference**: `PENDING` | **Remarks**: Mutasi akun; wajib dijalankan di Wave 5 Sub-Wave 5C sebelum reset akhir.

### 4. `TC-AUTH-004`
- **Test Case ID**: `TC-AUTH-004` | **Test Scenario ID**: `TS-AUTH-02` | **Requirement / Traceability ID**: `BR-AUTH-02`
- **Module**: Authentication & Authorization | **Feature**: Customer Portal Account Active Check
- **Test Case Title**: Penolakan login Customer Portal yang dinonaktifkan / suspended (`403 ACCOUNT_INACTIVE`)
- **Objective**: Memastikan akun customer portal berstatus `NONAKTIF` ditolak pada `/api/v1/public/auth/login`.
- **Test Type**: Negative, Security | **Priority**: `P1`
- **Preconditions**: `ACCT-CUST-0002` aktif sebelum uji; dijalankan pada Wave 5 Sub-Wave 5C setelah `TC-CUST-001..004` selesai.
- **Environment**: Staging API (`:3101`) | **User Role / Actor**: `administrator` (SVP) setup → `inactive customer` | **Test Data ID**: `TD-USER-001`, `TD-USER-009`
- **Test Steps**:
  1. Sebagai `administrator` (SVP), kirim `PATCH /api/users/customers/CUST-0002/status` dengan `{"status":"NONAKTIF"}`.
  2. Kirim `POST /api/v1/public/auth/login` (`{"email":"siti.aminah@contoh.local","password":"<staging customer credential>"}`).
- **Expected Result per Step**:
  - Step 1: HTTP `200`, `customer_accounts.status_akun = 'NONAKTIF'` di DB.
  - Step 2: HTTP `403`, `error.code = "ACCOUNT_INACTIVE"`, pesan `"Akun pelanggan tidak aktif."`.
- **Overall Expected Result & Acceptance Criteria**: Customer portal nonaktif diblokir keras dan tidak menerima token portal.
- **Initial Execution Status**: `NOT RUN` | **Evidence Reference**: `PENDING` | **Remarks**: Jalankan di akhir Wave 5 lalu reset staging di Wave 6.

---

## Module B: User & Role Management (`TS-USER`)

### 5. `TC-USER-001`
- **Test Case ID**: `TC-USER-001` | **Test Scenario ID**: `TS-USER-01` | **Requirement / Traceability ID**: `BR-RBAC-01`
- **Module**: User & Role Management | **Feature**: Dynamic Role Permission & Baseline Restoration
- **Test Case Title**: Otoritas eksklusif `administrator` (SVP) atas `/api/permissions` & pemulihan baseline 100% pasca-reset
- **Objective**: Memastikan non-`administrator` ditolak `403`, `administrator` dapat mengubah lalu me-reset permission, dan seluruh matriks pasca-reset **100% identik** dengan baseline awal.
- **Test Type**: RBAC, Negative, Integration | **Priority**: `P1`
- **Preconditions**: Staging aktif dengan matriks `role_permissions` default (`Wave 1`).
- **Environment**: Staging API (`:3101`) & Read-Only DB Check | **User Role / Actor**: `administrator` (SVP), `admin`, `finance`, `messenger`
- **Test Data ID**: `TD-USER-001`..`004`
- **Test Steps**:
  1. **Record Baseline**: Sebagai `administrator` (SVP), panggil `GET /api/permissions` dan simpan snapshot lengkap JSON (`roles`, seluruh `modules`, seluruh `stages`) ke folder evidence eksternal.
  2. Sebagai `admin`, `finance`, dan `messenger`, kirim `PUT /api/permissions/admin` dan `POST /api/permissions/reset`.
  3. **Mutasi Sementara**: Sebagai `administrator` (SVP), kirim `PUT /api/permissions/finance` mengubah sementara 1 flag non-kritis (mis. `settings.manage: true`), lalu baca ulang `GET /api/permissions` untuk membuktikan mutasi tersimpan.
  4. **Reset & Deep-Diff**: Sebagai `administrator` (SVP), kirim `POST /api/permissions/reset`, panggil `GET /api/permissions` (serta query `SELECT role, permissions_json FROM role_permissions` read-only), lalu lakukan perbandingan **deep equality** terhadap seluruh role, module key, view/manage flag, dan stage flag antara snapshot Step 1 dengan hasil Step 4.
- **Expected Result per Step**:
  - Step 1: HTTP `200`, baseline penuh tersimpan (`admin.stage6_supervisi === false`, `admin.finance-tagihan.manage === false`, `admin.manajemen-pengguna.manage === false`).
  - Step 2: Ketiga non-`administrator` mendapat HTTP `403 FORBIDDEN`.
  - Step 3: HTTP `200`, flag perubahan sementara aktif di response & DB.
  - Step 4: HTTP `200` pada `/reset` **DAN deep-diff menunjukkan `0` perbedaan** di seluruh role/module/stage terhadap baseline Step 1.
- **Overall Expected Result & Acceptance Criteria**: HTTP `200` dari `/reset` saja **TIDAK CUKUP** untuk `PASS`. Jika ditemukan perbedaan sekecil apa pun terhadap baseline Step 1, **`TC-USER-001` wajib `FAIL` dan Wave 2–6 WAJIB DIHENTIKAN (`Hard Stop`)** hingga environment dipulihkan.
- **Initial Execution Status**: `NOT RUN` | **Evidence Reference**: `PENDING` | **Remarks**: Revisi Review Correction B.

### 6. `TC-USER-002`
- **Test Case ID**: `TC-USER-002` | **Test Scenario ID**: `TS-USER-02` | **Requirement / Traceability ID**: `BR-USER-01`
- **Module**: User & Role Management | **Feature**: User Directory & Customer Status RBAC (`/api/users`)
- **Test Case Title**: Enforcement `manajemen-pengguna` pada `/api/users` dan `/users/customers/:id/status`
- **Objective**: Memverifikasi hanya `administrator` (SVP) yang lolos pada konfigurasi default, sedangkan `admin` (default `manajemen-pengguna = false`), `finance`, dan `messenger` ditolak `403`.
- **Test Type**: Positive, Negative, RBAC | **Priority**: `P2`
- **Preconditions**: Matriks permission default aktif; token `TD-USER-001..004` tersedia.
- **Environment**: Staging API (`:3101`) | **User Role / Actor**: `administrator` (SVP), `admin`, `finance`, `messenger`
- **Test Data ID**: `TD-USER-001`..`004`, `TD-USER-006`
- **Test Steps**:
  1. Sebagai `administrator` (SVP), panggil `GET /api/users` dan `GET /api/users/customers`.
  2. Sebagai `admin` (Admin Operasional, dengan config default), panggil `GET /api/users` dan `PATCH /api/users/customers/CUST-0001/status` (`{"status":"AKTIF"}`).
  3. Sebagai `finance` dan `messenger`, panggil `POST /api/users` serta `PATCH /api/users/customers/CUST-0001/status`.
- **Expected Result per Step**:
  - Step 1: HTTP `200`, daftar user demo & akun customer `CUST-0001/0002` dikembalikan tanpa hash/salt password.
  - Step 2: Keduanya ditolak HTTP `403 FORBIDDEN` karena `admin.modules["manajemen-pengguna"]` default bernilai `false` (`userRoutes.ts:26-50`, `defaultPermissions.ts:150`).
  - Step 3: Ditolak HTTP `403 FORBIDDEN`.
- **Overall Expected Result & Acceptance Criteria**: Otoritas manajemen user sesuai persis `requireRoles` + `requirePermission("manajemen-pengguna")`.
- **Initial Execution Status**: `NOT RUN` | **Evidence Reference**: `PENDING` | **Remarks**: Selaras dengan perbaikan RBAC Matrix v1.1.

---

## Module C: Customer & Vehicle (`TS-CUST`)

### 7. `TC-CUST-001`
- **Test Case ID**: `TC-CUST-001` | **Test Scenario ID**: `TS-CUST-01` | **Requirement / Traceability ID**: `BR-CUST-01`
- **Module**: Customer & Vehicle | **Feature**: Profil Pelanggan, Multi-Kendaraan (`R2`/`R4`) & Normalisasi Nopol
- **Test Case Title**: Verifikasi multi-kendaraan perorangan/PT & normalisasi spasi/kapitalisasi tracking nopol
- **Objective**: Memastikan customer `CUST-0001` (4 kendaraan R2/R4), `CUST-0004` (`PERUSAHAAN_PT`), dan pencarian tracking menormalisasi nopol dengan benar.
- **Test Type**: Positive, Integration | **Priority**: `P2`
- **Preconditions**: `CUST-0001..006`, `VEH-001..016`, `ORD-1126-002` (`B 2345 ABC`) aktif di staging.
- **Environment**: Staging API (`:3101`) & UI (`:3100`) | **User Role / Actor**: `customer`, `anonymous`, `admin` | **Test Data ID**: `TD-CUST-001`..`004`, `TD-USER-006`, `007`
- **Test Steps**:
  1. Login Customer Portal sebagai `budi.santoso@contoh.local` (`CUST-0001`), lalu panggil `GET /api/v1/public/customer/vehicles`.
  2. Login UI `:3100` sebagai `admin.demo@contoh.local`, cek order `ORD-1126-004` (`PT Contoh Sejahtera`, `CUST-0004`) dan `ORD-1126-003` (`R2`, `VEH-003`).
  3. Sebagai `anonymous`, panggil `GET /api/v1/public/orders/tracking?nopol=b%20%202345%20%20abc` dan `GET /api/v1/public/orders/tracking?nopol=B2345ABC`.
- **Expected Result per Step**:
  - Step 1: HTTP `200`, mengembalikan tepat 4 kendaraan `CUST-0001` (`VEH-001 R4`, `VEH-007 R4`, `VEH-013 R2`, `VEH-016 R4`) tanpa data customer lain.
  - Step 2: Tipe pelanggan PT dan unit R2 terbaca akurat.
  - Step 3: Kedua varian query mengembalikan HTTP `200` berisi `ORD-1126-002` (`B 2345 ABC`).
- **Overall Expected Result & Acceptance Criteria**: Relasi customer–kendaraan dan normalisasi pencarian nopol konsisten.
- **Initial Execution Status**: `NOT RUN` | **Evidence Reference**: `PENDING` | **Remarks**: —

### 8. `TC-CUST-002`
- **Test Case ID**: `TC-CUST-002` | **Test Scenario ID**: `TS-CUST-02` | **Requirement / Traceability ID**: `BR-CUST-02`, `OQ-09`
- **Module**: Customer & Vehicle | **Feature**: Empty Vehicle State & Validasi Format Nopol Publik
- **Test Case Title**: Customer portal `0` kendaraan (`[]`) dan penolakan nopol invalid pada Public API (`400 VALIDATION_ERROR`)
- **Objective**: Memastikan akun customer baru tanpa kendaraan tidak crash dan regex nopol publik menolak input cacat.
- **Test Type**: Negative, Boundary, Validation | **Priority**: `P2`
- **Preconditions**: Staging `:3101` aktif.
- **Environment**: Staging API (`:3101`) | **User Role / Actor**: `customer` (`TD-CUST-005`), `anonymous` (`TD-CUST-006`)
- **Test Data ID**: `TD-CUST-005`, `TD-CUST-006`
- **Test Steps**:
  1. Daftarkan `eka.noveh@contoh.local` lewat `POST /api/v1/public/auth/register` lalu login dan panggil `GET /api/v1/public/customer/vehicles`.
  2. Kirim `POST /api/v1/public/orders` memakai daftar nopol invalid dari `TD-CUST-006` (`""`, `"   "`, `"1234 ABC"`, `"B ABC DEF"`, `"B 12345 ABCD"`, `"B 1234 !@#"`).
  3. Ulangi uji input ke `POST /api/v1/public/customer/vehicles` dengan `"1234 ABC"`.
- **Expected Result per Step**:
  - Step 1: HTTP `200`, `data: []` tanpa HTTP `500`.
  - Step 2 & 3: Semua variasi ditolak HTTP `400 VALIDATION_ERROR` (`publicController.ts:364,2687`) dan **0** row baru tercipta di `orders` atau `vehicles`.
- **Overall Expected Result & Acceptance Criteria**: Empty state aman dan seluruh input nopol invalid di Public API ditolak tanpa DML.
- **Initial Execution Status**: `NOT RUN` | **Evidence Reference**: `PENDING` | **Remarks**: Catat `OQ-09` — endpoint internal `/api/orders` (`validation.ts:88`) tidak menerapkan regex ini.

### 9. `TC-CUST-003`
- **Test Case ID**: `TC-CUST-003` | **Test Scenario ID**: `TS-CUST-02` | **Requirement / Traceability ID**: `BR-CUST-02`
- **Module**: Customer & Vehicle | **Feature**: Anti-Duplikasi Email & Nopol Antar-Customer
- **Test Case Title**: Penolakan email duplikat (`409 DUPLICATE_EMAIL`) & nopol milik pelanggan lain (`409 VEHICLE_EXISTS`)
- **Objective**: Memastikan registrasi/update email terdaftar dan klaim nopol customer lain ditolak dengan kode 409 spesifik tanpa menimpa pemilik sah.
- **Test Type**: Negative | **Priority**: `P2`
- **Preconditions**: `CUST-0001` (`budi.santoso@contoh.local`, `B 1234 XYZ`) & `CUST-0002` (`siti.aminah@contoh.local`) aktif.
- **Environment**: Staging API (`:3101`) & Read-Only DB Check | **User Role / Actor**: `anonymous`, `customer` (`CUST-0002`)
- **Test Data ID**: `TD-CUST-007`, `TD-USER-006`
- **Test Steps**:
  1. Kirim `POST /api/v1/public/auth/register` dengan `email: "budi.santoso@contoh.local"`.
  2. Login sebagai `siti.aminah@contoh.local` (`CUST-0002`), kirim `PUT /api/v1/public/customer/me` memakai `email: "budi.santoso@contoh.local"`.
  3. Masih sebagai `CUST-0002`, kirim `POST /api/v1/public/customer/vehicles` dengan `{"plateNumber":"B 1234 XYZ","vehicleType":"Mobil"}`.
- **Expected Result per Step**:
  - Step 1 & 2: Keduanya ditolak HTTP `409` dengan `error.code = "DUPLICATE_EMAIL"` (`publicController.ts:2290,2525`).
  - Step 3: Ditolak HTTP `409` dengan `error.code = "VEHICLE_EXISTS"` (`publicController.ts:2711`); query read-only `SELECT customer_id FROM vehicles WHERE nopol='B 1234 XYZ'` tetap `'CUST-0001'`.
- **Overall Expected Result & Acceptance Criteria**: Keunikan email dan kepemilikan nopol terlindungi ketat.
- **Initial Execution Status**: `NOT RUN` | **Evidence Reference**: `PENDING` | **Remarks**: —

### 10. `TC-CUST-004`
- **Test Case ID**: `TC-CUST-004` | **Test Scenario ID**: `TS-CUST-02` | **Requirement / Traceability ID**: `BR-CUST-02`
- **Module**: Customer & Vehicle | **Feature**: Anti-IDOR Customer Portal
- **Test Case Title**: Penolakan hapus kendaraan milik pelanggan lain (`403 FORBIDDEN`)
- **Objective**: Membuktikan `CUST-0002` tidak dapat menghapus `VEH-001` milik `CUST-0001`.
- **Test Type**: RBAC, Negative, Security | **Priority**: `P1`
- **Preconditions**: `ACCT-CUST-0002` aktif; `VEH-001` milik `CUST-0001`.
- **Environment**: Staging API (`:3101`) & Read-Only DB Check | **User Role / Actor**: `customer` (`CUST-0002`)
- **Test Data ID**: `TD-USER-006`, `TD-CUST-001`
- **Test Steps**:
  1. Login Customer Portal sebagai `siti.aminah@contoh.local` (`CUST-0002`).
  2. Kirim `DELETE /api/v1/public/customer/vehicles/VEH-001` dengan Bearer token `CUST-0002`.
- **Expected Result per Step**:
  - Step 1: Login berhasil (`200`).
  - Step 2: Ditolak HTTP `403` dengan `error.code = "FORBIDDEN"` (`publicController.ts:2758`); `VEH-001` tetap ada pada DB `vehicles`.
- **Overall Expected Result & Acceptance Criteria**: Tidak ada penghapusan/mutasi lintas kepemilikan akun pelanggan.
- **Initial Execution Status**: `NOT RUN` | **Evidence Reference**: `PENDING` | **Remarks**: —

---

## Module D: Customer Web (`TS-WEB`)

### 11. `TC-WEB-001`
- **Test Case ID**: `TC-WEB-001` | **Test Scenario ID**: `TS-WEB-01` | **Requirement / Traceability ID**: `BR-WEB-01`, `BR-WEB-05`, `BR-WEB-06`
- **Module**: Customer Web | **Feature**: Order Publik Tanpa Nominal & Tanpa Bukti Bayar
- **Test Case Title**: Customer Web membuat order tanpa nominal pembayaran maupun bukti bayar
- **Objective**: Memastikan customer dapat membuat order tanpa pembayaran/bukti; order tidak menjadi `Lunas` dan tidak memicu Kas Kantor maupun profit.
- **Test Type**: Positive, Functional | **Priority**: `P1`
- **Preconditions**: Staging `:3100/:3101` aktif; master layanan aktif ada.
- **Environment**: Staging UI (`:3100`), API (`:3101`), & Read-Only SQLite Check | **User Role / Actor**: `anonymous` / `customer`
- **Test Data ID**: `TD-PAY-011`, `TD-ORDER-014`
- **Test Steps**:
  1. Buka UI Customer Web (`:3100`) atau kirim `POST http://localhost:3101/api/v1/public/orders` (`X-Idempotency-Key: idem-web-nopay-<run>`) dengan customer sintetis baru, nopol `"B 9101 WEB"`, layanan `"Perpanjangan 1 Tahun"`, `metodePengambilan: "Antar Jemput"`, **tanpa** nominal bayar (`0`/tidak diisi) dan **tanpa** file bukti.
  2. Periksa `orders`, `finance_invoices`, `invoice_payments`, `kas_kantor`, dan `GET /api/finance/profit` (sebagai `finance`).
- **Expected Result per Step**:
  - Step 1: HTTP `201`; `channel_order = 'CUSTOMER_WEB'`; `statusPembayaran = 'Belum Lunas'`; `isPaymentVerified = false`; `dibayar = 0`.
  - Step 2: `finance_invoices.status = 'UNPAID'`, **0** entri `kas_kantor` terkait `order_no` baru, **0** realisasi profit, dan tidak pernah tampil sebagai `Lunas`.
- **Overall Expected Result & Acceptance Criteria**: Order berhasil dibuat tanpa bukti bayar dengan proyeksi keuangan `0` terbayar & `0` kas masuk.
- **Initial Execution Status**: `NOT RUN` | **Evidence Reference**: `PENDING` | **Remarks**: Aturan Customer Web #1, #5, #6, #8, #9.

### 12. `TC-WEB-002`
- **Test Case ID**: `TC-WEB-002` | **Test Scenario ID**: `TS-WEB-01` | **Requirement / Traceability ID**: `BR-WEB-01`, `BR-WEB-02`, `BR-WEB-05`, `BR-WEB-06`
- **Module**: Customer Web | **Feature**: Upload Bukti Opsional Saat Nominal Terisi
- **Test Case Title**: Order Customer Web dengan nominal terisi tetapi tanpa bukti pembayaran (`MENUNGGU_BUKTI`)
- **Objective**: Membuktikan upload bukti pembayaran bersifat opsional bahkan saat nominal & metode pembayaran diisi, serta pengisian nominal tersebut tidak mengonfirmasi penerimaan uang (`0` Kas Kantor, bukan `Lunas`).
- **Test Type**: Positive, Functional | **Priority**: `P1`
- **Preconditions**: Staging `:3100/:3101` aktif; ID metode transfer aktif dari `TC-MASTER-001` tersedia.
- **Environment**: Staging UI (`:3100`), API (`:3101`), & Read-Only SQLite Check | **User Role / Actor**: `anonymous` / `customer`
- **Test Data ID**: `TD-PAY-012`, `TD-ORDER-014`
- **Test Steps**:
  1. Kirim `POST /api/v1/public/orders` (`X-Idempotency-Key: idem-web-nobukti-<run>`) untuk `"Perpanjangan 1 Tahun"` (`"B 9102 WEB"`), mengisi `nominalPembayaran: 300000` dan `paymentMethodId: "<active-bank-id>"`, **tanpa upload file bukti**.
  2. Periksa respon JSON serta query read-only `invoice_payments`, `finance_invoices`, `kas_kantor`, dan `documents` di `staging.sqlite`.
  3. Login UI `:3100` sebagai `finance.demo` dan cek Data Penjualan / Tagihan untuk order `"B 9102 WEB"`.
- **Expected Result per Step**:
  - Step 1: HTTP `201` (tidak ditolak karena bukti kosong); `paymentRecords[0].statusVerifikasi = 'MENUNGGU_BUKTI'`; `isPaymentVerified = false`; `dibayar = 0`.
  - Step 2: `invoice_payments.status_verifikasi = 'MENUNGGU_BUKTI'`; `finance_invoices.status = 'UNPAID'`; **0** baris `kas_kantor`; **0** `BUKTI_PEMBAYARAN` di `documents`.
  - Step 3: Tidak berstatus `Lunas` di UI Finance & menampilkan kebutuhan konfirmasi/bukti.
- **Overall Expected Result & Acceptance Criteria**: Bukti opsional berhasil, status tetap `MENUNGGU_BUKTI`, dan 0 realisasi kas/profit.
- **Initial Execution Status**: `NOT RUN` | **Evidence Reference**: `PENDING` | **Remarks**: Simpan `orderNo`/`invoiceId`/`paymentId` untuk input `TC-WEB-004`.

### 13. `TC-WEB-003`
- **Test Case ID**: `TC-WEB-003` | **Test Scenario ID**: `TS-WEB-01` | **Requirement / Traceability ID**: `BR-WEB-03`, `BR-WEB-04`, `BR-WEB-05`
- **Module**: Customer Web | **Feature**: Bukti Opsional sebagai Lampiran & Anti-Tampering Client Flag
- **Test Case Title**: Upload bukti opsional + tampering `isPaymentVerified: true` tetap menghasilkan `MENUNGGU_VERIFIKASI` & `0` Kas Kantor
- **Objective**: Memastikan upload bukti pembayaran hanya menjadi lampiran tertaut order (`documents`), tidak otomatis menjadi `TERVERIFIKASI`, dan mengabaikan flag bypass dari sisi klien.
- **Test Type**: Negative, Security, Integration | **Priority**: `P1`
- **Preconditions**: PNG valid sintetis (`TD-DOC-005`) siap di memori runner.
- **Environment**: Staging API (`:3101`), UI (`:3100`), & Read-Only DB Check | **User Role / Actor**: `anonymous` / `customer`
- **Test Data ID**: `TD-PAY-013`, `TD-DOC-005`, `TD-ORDER-014`
- **Test Steps**:
  1. Kirim `POST /api/v1/public/orders` (`multipart/form-data`, `X-Idempotency-Key: idem-web-bukti-<run>`) dengan `"B 9103 WEB"`, `nominalPembayaran: 393000`, `documentSlots: '[{"key":"buktiPembayaran","label":"Bukti Pembayaran"}]'`, `files: <sample_bukti_opsional.png>`, plus field manipulasi klien `isPaymentVerified: "true"`, `statusPembayaran: "Lunas"`.
  2. Query read-only `documents`, `invoice_payments`, `finance_invoices`, `kas_kantor` di `staging.sqlite` dan cek file fisik di `%TEMP%\sun89_manual_staging\uploads`.
- **Expected Result per Step**:
  - Step 1: HTTP `201`; `paymentRecords[0].statusVerifikasi = 'MENUNGGU_VERIFIKASI'`; `isPaymentVerified = false`; `dibayar = 0` (flag klien diabaikan).
  - Step 2: `1` baris `documents` (`document_type = 'BUKTI_PEMBAYARAN'`, `order_no` cocok) + file fisik valid di disk; `invoice_payments.status_verifikasi = 'MENUNGGU_VERIFIKASI'`; `finance_invoices.status = 'UNPAID'`; **0** baris `kas_kantor`.
- **Overall Expected Result & Acceptance Criteria**: Lampiran tersimpan aman tertaut ke order, namun verifikasi & realisasi kas sepenuhnya ditahan.
- **Initial Execution Status**: `NOT RUN` | **Evidence Reference**: `PENDING` | **Remarks**: Simpan ID untuk `TC-WEB-004`.

### 14. `TC-WEB-004`
- **Test Case ID**: `TC-WEB-004` | **Test Scenario ID**: `TS-WEB-02` | **Requirement / Traceability ID**: `BR-WEB-04`, `BR-WEB-05`, `OQ-08`
- **Module**: Customer Web / Payment & Finance | **Feature**: Verifikasi Pembayaran Customer Web oleh Finance
- **Test Case Title**: Konfirmasi pembayaran Customer Web oleh `finance` → `TERVERIFIKASI` + Kas Kantor, serta tolakan role tak berwenang
- **Objective**: Memastikan pembayaran pending Customer Web baru menjadi `TERVERIFIKASI` & mencatat Kas Kantor setelah dikonfirmasi `finance`, sementara `admin` (pada default `finance-tagihan=false`) dan `messenger` ditolak `403`.
- **Test Type**: Integration, RBAC, Negative | **Priority**: `P1`
- **Preconditions**: Order dari `TC-WEB-002` & `TC-WEB-003` tersedia; permission default aktif (`OQ-08` belum diputuskan untuk `administrator` SVP / dynamic `admin`).
- **Environment**: Staging API (`:3101`), UI (`:3100`), & Read-Only DB Check | **User Role / Actor**: `finance`, `admin` (default `finance-tagihan=false`), `messenger`, *(serta `administrator` SVP & dynamic `admin` sebagai subjek `OQ-08` — `PENDING BUSINESS CONFIRMATION`)*
- **Test Data ID**: `TD-PAY-014`, `TD-USER-001`..`004`
- **Test Steps**:
  1. Sebagai `admin` (`admin.demo`) dan `messenger` (`kurir1.demo`), kirim `POST /api/finance/invoices/:invId/payments/:payId/verify` atas payment `TC-WEB-003`.
  2. Sebagai `finance` (`finance.demo`), kirim `POST /api/finance/invoices/:invId/payments/:payId/verify` atas payment `TC-WEB-003` (`393.000`) dan `TC-WEB-002` (`300.000`).
  3. Query read-only `invoice_payments`, `finance_invoices`, `kas_kantor`, dan inspeksi UI `Data Penjualan` (`:3100`).
- **Expected Result per Step**:
  - Step 1: Keduanya ditolak HTTP `403 FORBIDDEN` (untuk `admin` berlaku pada default `finance-tagihan.manage = false`; `0` perubahan DB).
  - Step 2: HTTP `200`, `status_verifikasi` menjadi `TERVERIFIKASI`.
  - Step 3: Terbentuk tepat `1` Debit `kas_kantor` per payment terverifikasi (`393.000` & `300.000`), status tagihan terupdate akurat, UI `Data Penjualan` menampilkan transaksi terverifikasi tanpa badge kontradiktif.
- **Overall Expected Result & Acceptance Criteria**: Memenuhi ke-6 assertion Finance/Payment Integration Criteria. *(Catatan `OQ-08`: aspek apakah `administrator` (SVP) atau `admin` dengan permission dinamis ON diperbolehkan memverifikasi Customer Web berstatus `PENDING BUSINESS CONFIRMATION`)*.
- **Initial Execution Status**: `NOT RUN` | **Evidence Reference**: `PENDING` | **Remarks**: Non-idempotent per `paymentId`.

### 15. `TC-WEB-005`
- **Test Case ID**: `TC-WEB-005` | **Test Scenario ID**: `TS-WEB-03` | **Requirement / Traceability ID**: `BR-WEB-07`
- **Module**: Customer Web | **Feature**: Idempotency Retry & Staged File Cleanup
- **Test Case Title**: Pengiriman ulang `POST /api/v1/public/orders` dengan `X-Idempotency-Key` sama & key konflik
- **Objective**: Membuktikan retry dengan key & payload sama mengembalikan order tunggal tanpa menggandakan payment atau file di disk, sedangkan payload beda pada key sama ditolak `422`.
- **Test Type**: Boundary, Idempotency, Negative | **Priority**: `P1`
- **Preconditions**: PNG valid `TD-DOC-005` siap di memori.
- **Environment**: Staging API (`:3101`) & Read-Only Disk/DB Check | **User Role / Actor**: `anonymous` | **Test Data ID**: `TD-PAY-015`, `TD-DOC-005`
- **Test Steps**:
  1. Hitung jumlah file saat ini di `%TEMP%\sun89_manual_staging\uploads`. Kirim `POST /api/v1/public/orders` (`X-Idempotency-Key: idem-retry-web-<run>`, `nopol: "B 9104 WEB"`) dengan lampiran PNG. Catat `orderNo`.
  2. Kirim ulang request identik **2 kali** lagi menggunakan `X-Idempotency-Key` yang sama.
  3. Kirim 1 request lagi dengan `X-Idempotency-Key` sama tetapi `nopol: "B 9105 WEB"`.
- **Expected Result per Step**:
  - Step 1: HTTP `201`, jumlah file disk bertambah tepat `1`.
  - Step 2: Respons mengembalikan `orderNo` yang sama persis; `SELECT COUNT(*) FROM orders WHERE nopol='B 9104 WEB'` = `1`; jumlah `invoice_payments` & `documents` = tetap, **0 file duplikat tersisa di disk** (`publicController.ts:988`).
  - Step 3: Ditolak HTTP `422 IDEMPOTENCY_CONFLICT` (`orderService.ts:684`) tanpa membuat order baru.
- **Overall Expected Result & Acceptance Criteria**: Zero duplikasi order/payment/dokumen serta bersihnya temporary staged uploads.
- **Initial Execution Status**: `NOT RUN` | **Evidence Reference**: `PENDING` | **Remarks**: —

### 16. `TC-WEB-006`
- **Test Case ID**: `TC-WEB-006` | **Test Scenario ID**: `TS-WEB-03` | **Requirement / Traceability ID**: `PUB-02`
- **Module**: Customer Web | **Feature**: Public Order Detail Tracking Anti-Enumeration
- **Test Case Title**: Validasi pasangan `orderNo + nopol` & sanitasi field pada `/api/v1/public/orders/:orderNo/tracking`
- **Objective**: Memastikan tracking detail menolak ketidaksesuaian `nopol` dengan `404 ORDER_NOT_FOUND` (anti-enumeration) dan hanya mereturn field aman.
- **Test Type**: Negative, Security | **Priority**: `P2`
- **Preconditions**: `ORD-1126-001` (`B 1234 XYZ`) ada di staging.
- **Environment**: Staging API (`:3101`) | **User Role / Actor**: `anonymous` | **Test Data ID**: `TD-ORDER-009`, `TD-CUST-001`, `TD-USER-007`
- **Test Steps**:
  1. Panggil `GET /api/v1/public/orders/ORD-1126-001/tracking` tanpa query `nopol`.
  2. Panggil `GET /api/v1/public/orders/ORD-1126-001/tracking?nopol=B%209999%20SALAH`.
  3. Panggil `GET /api/v1/public/orders/ORD-1126-001/tracking?nopol=B%201234%20XYZ`.
- **Expected Result per Step**:
  - Step 1: HTTP `400 VALIDATION_ERROR`.
  - Step 2: HTTP `404 ORDER_NOT_FOUND` (`publicController.ts:1652`, identik dengan order fiktif sehingga eksistensi order tidak bocor).
  - Step 3: HTTP `200`, mengembalikan field publik ter-sanitasi (`orderNo`, `nopol`, `layanan`, `statusPengerjaan`, `publicStageName`, `paymentStatus`, `totalBiaya`, `dibayar`, `sisa`, `timeline`) tanpa nama pegawai internal, margin profit, maupun catatan internal.
- **Overall Expected Result & Acceptance Criteria**: Anti-enumeration & data minimization terpenuhi penuh.
- **Initial Execution Status**: `NOT RUN` | **Evidence Reference**: `PENDING` | **Remarks**: —

---

## Module E: Order Management (`TS-ORD`)

### 17. `TC-ORD-001`
- **Test Case ID**: `TC-ORD-001` | **Test Scenario ID**: `TS-ORD-01` | **Requirement / Traceability ID**: `FIN-E`, `BR-ORD-01`
- **Module**: Order Management | **Feature**: Buat Order Server Authority & Auto-Verify Initial Payment
- **Test Case Title**: Enforcement `buat-order.manage` pada `POST /api/orders` & FIN-E auto-verification pembayaran awal
- **Objective**: Memastikan `POST /api/orders` menolak `finance`/`messenger`, mengizinkan `admin`/`administrator` (SVP), serta otomatis memverifikasi initial payment sah di Buat Order / Data Penjualan.
- **Test Type**: RBAC, Negative, Integration, Regression | **Priority**: `P1`
- **Preconditions**: Staging `:3100/:3101` aktif; metode pembayaran transfer aktif tersedia.
- **Environment**: Staging UI (`:3100`), API (`:3101`), & Read-Only DB Check | **User Role / Actor**: `finance`, `messenger`, `admin`, `administrator` (SVP)
- **Test Data ID**: `TD-USER-001`..`004`
- **Test Steps**:
  1. Sebagai `finance` & `messenger`, kirim `POST /api/orders` dengan payload order valid.
  2. Login UI `:3100` sebagai `admin.demo@contoh.local`, buka **Buat Order**, buat 1 order `Perpanjangan 1 Tahun` (nopol `"B 8801 ORD"`) dengan nominal initial payment parsial dan metode transfer aktif.
  3. Login UI sebagai `finance.demo@contoh.local`, periksa menu **Data Penjualan** dan query read-only `invoice_payments`, `finance_invoices`, `kas_kantor` untuk `"B 8801 ORD"`.
- **Expected Result per Step**:
  - Step 1: Keduanya ditolak HTTP `403 FORBIDDEN`.
  - Step 2: Order terbentuk (`channel_order = 'LOKET_ADMIN'`).
  - Step 3: Pada Data Penjualan & DB, pembayaran awal langsung `TERVERIFIKASI`, `finance_invoices.status = 'PARTIAL'`, terbentuk `1` Debit `kas_kantor`, dan **0** badge `Menunggu Verifikasi` atau `Pending: Rp` pada transaksi tersebut.
- **Overall Expected Result & Acceptance Criteria**: Otoritas Buat Order & regresi FIN-E memenuhi ke-6 kriteria Finance/Payment tanpa merusak jalur Customer Web.
- **Initial Execution Status**: `NOT RUN` | **Evidence Reference**: `PENDING` | **Remarks**: —

### 18. `TC-ORD-002`
- **Test Case ID**: `TC-ORD-002` | **Test Scenario ID**: `TS-ORD-02` | **Requirement / Traceability ID**: `BR-ORD-02`, `OQ-04`
- **Module**: Order Management | **Feature**: `Antar Jemput` vs `Datang Langsung`
- **Test Case Title**: Perbandingan workflow order metode `Antar Jemput` vs `Datang Langsung`
- **Objective**: Memverifikasi order `Datang Langsung` dan `Antar Jemput` tersimpan tepat dan tidak memaksakan penugasan pickup kurir untuk `Datang Langsung`.
- **Test Type**: Positive, Integration | **Priority**: `P2`
- **Preconditions**: Pasca `staging:reset`, periksa apakah seed punya order `Datang Langsung` (`OQ-04`); bila `0`, buat `1` order `Datang Langsung` via `POST /api/orders` oleh `admin.demo`.
- **Environment**: Staging UI (`:3100`) & API (`:3101`) | **User Role / Actor**: `admin` | **Test Data ID**: `TD-ORDER-002`, `TD-ORDER-003`
- **Test Steps**:
  1. Buka detail `ORD-1126-008` (`Antar Jemput`) di Order Tracking & cek respons `GET /api/orders/ORD-1126-008`.
  2. Buka/cek order `Datang Langsung` (hasil seed atau buatan setup) dan majukan Stage 1 → Stage 2 → Stage 3 sebagai `admin.demo`.
- **Expected Result per Step**:
  - Step 1: Metode `Antar Jemput` mendukung jadwal penugasan kurir pada Stage 2.
  - Step 2: Order `Datang Langsung` dapat diproses ke tahap verifikasi tanpa memaksa jemput berkas di alamat pelanggan.
- **Overall Expected Result & Acceptance Criteria**: Kedua metode layanan berperilaku konsisten di API & UI.
- **Initial Execution Status**: `NOT RUN` | **Evidence Reference**: `PENDING` | **Remarks**: Prasyarat data `Datang Langsung` terkait `OQ-04`.

### 19. `TC-ORD-003`
- **Test Case ID**: `TC-ORD-003` | **Test Scenario ID**: `TS-ORD-03` | **Requirement / Traceability ID**: `BR-ORD-03`
- **Module**: Order Management | **Feature**: Order Cancellation & Cancelled Guard
- **Test Case Title**: Pembatalan order baru & pemblokiran `/advance`, `/rollback`, `/verify` pada `ORD-1126-005` (`400 ORDER_CANCELLED`)
- **Objective**: Memastikan pembatalan order mengubah status menjadi `Dibatalkan` + `CANCELLED`, dan order batal tidak dapat diproses lagi.
- **Test Type**: Positive, Negative | **Priority**: `P1`
- **Preconditions**: `ORD-1126-005` (`Dibatalkan`) ada; 1 order Stage 1 aktif baru disiapkan untuk dibatalkan.
- **Environment**: Staging API (`:3101`) & Read-Only DB Check | **User Role / Actor**: `administrator` (SVP), `admin`
- **Test Data ID**: `TD-ORDER-010`, `TD-USER-001`, `TD-USER-002`
- **Test Steps**:
  1. Sebagai `administrator` (SVP), kirim `POST /api/orders/ORD-1126-005/advance`, `.../rollback`, dan `.../verify`.
  2. Buat order baru `POST /api/orders` (tanpa pembayaran), lalu kirim `POST /api/orders/<newOrderNo>/cancel` dengan alasan valid.
- **Expected Result per Step**:
  - Step 1: Ketiga panggilan ditolak HTTP `400` dengan `error.code = "ORDER_CANCELLED"` (`orderService.ts:2437,2533,2839`).
  - Step 2: HTTP `200`, `current_stage_name = 'Dibatalkan'` di `orders`, `finance_invoices.status = 'CANCELLED'`.
- **Overall Expected Result & Acceptance Criteria**: Order batal terkunci permanen dari mutasi workflow.
- **Initial Execution Status**: `NOT RUN` | **Evidence Reference**: `PENDING` | **Remarks**: —

### 20. `TC-ORD-004`
- **Test Case ID**: `TC-ORD-004` | **Test Scenario ID**: `TS-ORD-03` | **Requirement / Traceability ID**: `BR-ORD-03`
- **Module**: Order Management | **Feature**: Order Archiving & Archived Guard
- **Test Case Title**: Pengarsipan order Stage 8 `ORD-1126-014` & tolakan mutasi `ORD-1126-001` (`400 ORDER_ARCHIVED`)
- **Objective**: Memverifikasi order Stage 8 aktif dapat diarsipkan ke `/api/orders/archived` dan order arsip terkunci dari `/advance`, `/rollback`, `/verify`.
- **Test Type**: Positive, Negative | **Priority**: `P2`
- **Preconditions**: `ORD-1126-001` (`Arsip`, memiliki dokumen hasil `DOC-STG-HASIL-01`) & `ORD-1126-014` (Stage 8 aktif) tersedia; jalankan Wave 5 setelah `TC-STG-001`.
- **Environment**: Staging API (`:3101`), UI (`:3100`), & Read-Only DB Check | **User Role / Actor**: `admin`, `administrator` (SVP)
- **Test Data ID**: `TD-ORDER-008`, `TD-ORDER-009`, `TD-DOC-004`
- **Test Steps**:
  1. Sebagai `administrator` (SVP), kirim `POST /api/orders/ORD-1126-001/advance`, `.../rollback`, dan `.../verify`.
  2. Sebagai `admin`, kirim `POST /api/orders/ORD-1126-014/archive`, lalu cek `GET /api/orders/archived` dan UI Rekap/Arsip.
- **Expected Result per Step**:
  - Step 1: Ketiga panggilan ditolak HTTP `400` dengan `error.code = "ORDER_ARCHIVED"`.
  - Step 2: HTTP `200`, `orders.is_archived = 1`, dan `ORD-1126-014` tampil pada `/orders/archived` & hilang dari antrean aktif.
- **Overall Expected Result & Acceptance Criteria**: Siklus arsip Stage 8 berjalan bersih dan status arsip read-only.
- **Initial Execution Status**: `NOT RUN` | **Evidence Reference**: `PENDING` | **Remarks**: Single-use `ORD-1126-014` (Wave 5).

---

## Module F: Order Tracking Stage 1–8 (`TS-STG`)

### 21. `TC-STG-001`
- **Test Case ID**: `TC-STG-001` | **Test Scenario ID**: `TS-STG-01` | **Requirement / Traceability ID**: `BR-STG-01`
- **Module**: Order Tracking Stage 1–8 | **Feature**: Stage 1–8 UI Projection
- **Test Case Title**: Verifikasi kelengkapan tampilan & rincian order pada Stage 1 hingga Stage 8 di UI Order Tracking
- **Objective**: Memastikan seluruh tahapan 1–8 seed (`ORD-1126-001`..`016`) ter-render benar di antarmuka Order Tracking sebelum mutasi Wave 5.
- **Test Type**: Positive, UI Verification | **Priority**: `P2`
- **Preconditions**: Staging UI `:3100` aktif pasca-reset; dijalankan di Wave 1.
- **Environment**: Staging UI (`:3100`) | **User Role / Actor**: `administrator` (SVP) | **Test Data ID**: `TD-ORDER-001`..`008`
- **Test Steps**:
  1. Login UI `:3100` sebagai `svp.demo@contoh.local`, buka menu **Order Tracking**.
  2. Telusuri setiap tab/kolom stage dari Stage 1 (`007`), Stage 2 (`008`,`012`,`015`), Stage 3 (`010`), Stage 4 (`003`,`013`), Stage 5 (`006`), Stage 6 (`009`), Stage 7 (`002`,`004`,`016`), hingga Stage 8 (`014`).
- **Expected Result per Step**:
  - Step 1 & 2: Seluruh order tampil pada step & stage yang benar tanpa blank screen, error console, atau label `undefined`.
- **Overall Expected Result & Acceptance Criteria**: Visibilitas penuh 8 tahapan operasional terkonfirmasi.
- **Initial Execution Status**: `NOT RUN` | **Evidence Reference**: `PENDING` | **Remarks**: Harus dijalankan sebelum Wave 5.

### 22. `TC-STG-002`
- **Test Case ID**: `TC-STG-002` | **Test Scenario ID**: `TS-STG-01` | **Requirement / Traceability ID**: `BR-RBAC-02`
- **Module**: Order Tracking Stage 1–8 | **Feature**: Stage 6 `Supervisi` Authority Gate
- **Test Case Title**: Enforcement Stage 6 (`Supervisi`) eksklusif bagi role `administrator` (SVP); `admin`, `finance`, `messenger` ditolak `403`
- **Objective**: Membuktikan hanya role `administrator` (SVP) yang boleh menyetujui & memajukan `ORD-1126-009` dari Stage 6 (`Supervisi`) ke Stage 7 (`Pengantaran`), sedangkan `admin` (Admin Operasional), `finance`, dan `messenger` wajib ditolak `403`.
- **Test Type**: RBAC, Negative | **Priority**: `P1`
- **Preconditions**: `ORD-1126-009` berada di `current_step = 6` (`Supervisi`); dijalankan di Wave 5 Sub-Wave 5A.
- **Environment**: Staging API (`:3101`), UI (`:3100`), & Read-Only DB Check | **User Role / Actor**: `admin`, `finance`, `messenger`, `administrator` (SVP)
- **Test Data ID**: `TD-ORDER-006`, `TD-USER-001`..`004`
- **Test Steps**:
  1. Sebagai `admin` (`admin.demo`), `finance` (`finance.demo`), dan `messenger` (`kurir1.demo`), kirim `POST /api/orders/ORD-1126-009/advance` (`{"targetStage":"Pengantaran"}`) dan coba juga `POST /api/orders/ORD-1126-009/verify`.
  2. Sebagai `administrator` (SVP — `svp.demo`), setujui & majukan `ORD-1126-009` ke Stage 7 (`Pengantaran`).
  3. Verifikasi `orders` & `order_status_history` di DB staging secara read-only.
- **Expected Result per Step**:
  - Step 1: Ketiga role (`admin`, `finance`, `messenger`) mendapat HTTP `403 FORBIDDEN` (`auth.ts:372-383`, pesan Stage 6 eksklusif SVP) dan `0` perubahan di DB.
  - Step 2: HTTP `200`, `current_step = 7`, `current_stage_name = 'Pengantaran'`.
  - Step 3: `approvedBySpv = true`, `stage6Approved = true`, serta 1 baris baru di `order_status_history` dengan actor `EMP-0001`.
- **Overall Expected Result & Acceptance Criteria**: Role `admin` mutlak diblokir di Stage 6; hanya `administrator` (SVP) yang berhasil.
- **Initial Execution Status**: `NOT RUN` | **Evidence Reference**: `PENDING` | **Remarks**: Revisi Review Correction C; single-use `ORD-1126-009`.

### 23. `TC-STG-003`
- **Test Case ID**: `TC-STG-003` | **Test Scenario ID**: `TS-STG-02` | **Requirement / Traceability ID**: `BR-STG-02`, `OQ-02`
- **Module**: Order Tracking Stage 1–8 | **Feature**: Rollback Workflow & Approval Revocation
- **Test Case Title**: Rollback resmi (`/rollback`), pencabutan approval flags, penolakan backward `/advance`, & cek status payment
- **Objective**: Memastikan mundur lewat `/advance` ditolak, `finance`/`messenger` ditolak `403`, rollback target `>= current` ditolak `400 INVALID_ROLLBACK`, dan rollback sah mencabut flag Stage 6/5/1 serta mencatat histori.
- **Test Type**: Positive, Negative, RBAC | **Priority**: `P1`
- **Preconditions**: Order aktif di Stage 7 (`Pengantaran`) yang memiliki approval flags & histori pembayaran (mis. `ORD-1126-009` hasil `TC-STG-002` atau order Stage 7 cadangan).
- **Environment**: Staging API (`:3101`) & Read-Only DB Check | **User Role / Actor**: `finance`, `messenger`, `admin`, `administrator` (SVP)
- **Test Data ID**: `TD-ORDER-011`, `TD-USER-001`..`004`
- **Test Steps**:
  1. Kirim `POST /api/orders/<order-step-7>/advance` dengan `{"targetStage":"Verifikasi Ulang"}` sebagai `administrator` (SVP).
  2. Kirim `POST /api/orders/<order-step-7>/rollback` (`{"targetStage":"Verifikasi Ulang"}`) menggunakan token `finance` lalu `messenger`.
  3. Sebagai `administrator` (SVP), kirim `POST /api/orders/<order-step-7>/rollback` dengan `{"targetStage":"Dokumen Telah Diterima"}` (Step 8 >= 7).
  4. Sebagai `administrator` (SVP), kirim `POST /api/orders/<order-step-7>/rollback` dengan `{"targetStage":"Verifikasi Ulang"}` (Step 5), lalu query `orders`, `order_status_history`, `finance_invoices`, `invoice_payments`, dan `kas_kantor` di DB staging.
- **Expected Result per Step**:
  - Step 1: HTTP `400` mengarahkan penggunaan `/rollback`.
  - Step 2: Keduanya HTTP `403 FORBIDDEN`.
  - Step 3: HTTP `400 INVALID_ROLLBACK`.
  - Step 4 (*Verified Technical Contract*): HTTP `200`, `current_step = 5`, `stage6Approved = false`, `approvedBySpv = false`, `stage5Verified = false`, 1 baris rollback tercatat di `order_status_history`, dan pembayaran riil (`dibayar > 0`) dipertahankan pada `finance_invoices` (`billingStatus` dari `COMPLETED` kembali `"ACTIVE"`, `orderService.ts:2971-2985`). *Catatan*: Validasi bisnis apakah payment `TERVERIFIKASI` & Kas Kantor memang harus dipertahankan saat rollback berstatus **`PENDING BUSINESS CONFIRMATION` (`OQ-02`)**.
- **Overall Expected Result & Acceptance Criteria**: Ke-4 assertion Order Workflow terpenuhi secara teknis; sign-off final aspek finansial menunggu resolusi `OQ-02`.
- **Initial Execution Status**: `NOT RUN` | **Evidence Reference**: `PENDING` | **Remarks**: —

### 24. `TC-STG-004`
- **Test Case ID**: `TC-STG-004` | **Test Scenario ID**: `TS-STG-03` | **Requirement / Traceability ID**: `BR-STG-03`
- **Module**: Order Tracking Stage 1–8 | **Feature**: Verifikasi Dokumen Wajib Stage 3 & Stage 5
- **Test Case Title**: Kelengkapan dokumen wajib pada `/approve-documents` (lengkap vs kosong)
- **Objective**: Memastikan verifikasi dokumen fisik Stage 3/5 tertahan bila persyaratan wajib belum tersedia dan berhasil sesudah dokumen diunggah.
- **Test Type**: Validation, Negative | **Priority**: `P2`
- **Preconditions**: 1 order baru Stage 3 tanpa lampiran dokumen wajib (`TD-ORDER-012`) & spesimen dokumen sah (`TD-DOC-005`).
- **Environment**: Staging API (`:3101`) & UI (`:3100`) | **User Role / Actor**: `admin` (`TD-USER-002`)
- **Test Data ID**: `TD-ORDER-012`, `TD-DOC-005`
- **Test Steps**:
  1. Pada order baru Stage 3 tanpa dokumen di `documents`, panggil `POST /api/orders/<newOrderNo>/approve-documents` atau coba approve melalui UI Order Tracking.
  2. Upload dokumen persyaratan wajib (`TD-DOC-005`) tertaut ke `<newOrderNo>`, lalu ulangi `POST /api/orders/<newOrderNo>/approve-documents`.
- **Expected Result per Step**:
  - Step 1: Sistem menolak/menahan kelulusan dokumen lengkap bila syarat wajib belum terpenuhi.
  - Step 2: HTTP `200`, `documentsVerified = true` tersimpan di JSON order.
- **Overall Expected Result & Acceptance Criteria**: Gate kelengkapan dokumen mencegah pengesahan order tanpa berkas wajib.
- **Initial Execution Status**: `NOT RUN` | **Evidence Reference**: `PENDING` | **Remarks**: —

### 25. `TC-STG-005`
- **Test Case ID**: `TC-STG-005` | **Test Scenario ID**: `TS-STG-03` | **Requirement / Traceability ID**: `BR-STG-03`, `BUG-02`
- **Module**: Order Tracking Stage 1–8 | **Feature**: Cost Revision Approval & Stage 5 Biaya Aktual
- **Test Case Title**: Tampilan Biaya Aktual Stage 5 (regresi BUG-02) & persetujuan revisi `REV-DEMO-006`
- **Objective**: Memastikan field **Biaya Aktual** pada Stage 5 Order Tracking menampilkan nominal transaksi tepat dan `REV-DEMO-006` (`180.000 → 380.000`) beralih ke `DISETUJUI`.
- **Test Type**: Integration, UI Verification, Regression | **Priority**: `P2`
- **Preconditions**: `ORD-1126-006` (Step 5) + `REV-DEMO-006` (`MENUNGGU_PERSETUJUAN`); dijalankan Wave 5 Sub-Wave 5A.
- **Environment**: Staging UI (`:3100`), API (`:3101`), & Read-Only DB Check | **User Role / Actor**: `administrator` (SVP)
- **Test Data ID**: `TD-ORDER-005`, `TD-ORDER-013`, `TD-USER-001`
- **Test Steps**:
  1. Login UI `:3100` sebagai `svp.demo@contoh.local`, buka detail Stage 5 `ORD-1126-006` dan catat nilai **Biaya Aktual** serta item revisi `REV-DEMO-006`.
  2. Setujui `REV-DEMO-006` dan baca kembali `GET /api/orders/ORD-1126-006/cost-revisions` serta `finance_invoices`.
- **Expected Result per Step**:
  - Step 1: Field Biaya Aktual menampilkan angka Rupiah valid (bukan kosong/`undefined`/estimasi salah); revisi `180.000 → 380.000` tampil sebagai `MENUNGGU_PERSETUJUAN`.
  - Step 2: `approval_status = 'DISETUJUI'`, `approved_price = 380000`, dan biaya order/invoice terkait tersinkronisasi.
- **Overall Expected Result & Acceptance Criteria**: Zero regresi BUG-02 dan revisi biaya konsisten antara tabel revisi & tagihan.
- **Initial Execution Status**: `NOT RUN` | **Evidence Reference**: `PENDING` | **Remarks**: Single-use `REV-DEMO-006`.

---

## Module G: Document Management (`TS-DOC`)

### 26. `TC-DOC-001`
- **Test Case ID**: `TC-DOC-001` | **Test Scenario ID**: `TS-DOC-01` | **Requirement / Traceability ID**: `BR-DOC-01`, `OQ-09`
- **Module**: Document Management | **Feature**: Format Resmi & Batas Ukuran Upload
- **Test Case Title**: Upload 4 format sah (`.pdf`, `.jpg`, `.png`, `.webp`) & batas ukuran `MAX_FILE_SIZE_BYTES` (`/api/documents/upload`)
- **Objective**: Memastikan keempat format diizinkan lolos validasi biner dan file > batas ukuran (`5MB`) ditolak `400 FILE_TOO_LARGE` pada endpoint dokumen internal.
- **Test Type**: Positive, Boundary | **Priority**: `P2`
- **Preconditions**: Spesimen biner valid `TD-DOC-005` + buffer PNG `> 5242880` bytes di memori runner; `ORD-1126-008` ada.
- **Environment**: Staging API (`:3101`) & Read-Only Disk/DB Check | **User Role / Actor**: `admin` (`TD-USER-002`)
- **Test Data ID**: `TD-DOC-005`, `TD-ORDER-002`
- **Test Steps**:
  1. Unggah keempat file valid (`sample_syarat.pdf` ≥64B + `%%EOF`, `sample_ktp_opsional.jpg`, `sample_bukti_opsional.png`, `sample_stnk.webp`) via `POST /api/documents/upload` tertaut ke `ORD-1126-008`.
  2. Unggah 1 PNG dengan ukuran `5.242.881` bytes ke `POST /api/documents/upload`.
  3. *(Observasi `OQ-09`)* Uji batas ukuran file yang sama ke `POST /api/v1/public/orders` untuk mencatat perilaku `errorHandler` saat ini.
- **Expected Result per Step**:
  - Step 1: Keempat request HTTP `201`; `documents` mencatat `mime_type` & `sha256`; keempat file ada di `%TEMP%\sun89_manual_staging\uploads`.
  - Step 2: HTTP `400` dengan `error.code = "FILE_TOO_LARGE"` (`documentRoutes.ts:55`), **0** record/file tercipta di disk.
  - Step 3: Catat respons aktual endpoint publik untuk klarifikasi `OQ-09` (karena `publicRoutes.ts:80` tidak membungkus `MulterError`).
- **Overall Expected Result & Acceptance Criteria**: Ke-5 assertion Document Management terpenuhi untuk endpoint dokumen internal; perilaku endpoint publik dicatat dalam `OQ-09`.
- **Initial Execution Status**: `NOT RUN` | **Evidence Reference**: `PENDING` | **Remarks**: —

### 27. `TC-DOC-002`
- **Test Case ID**: `TC-DOC-002` | **Test Scenario ID**: `TS-DOC-02` | **Requirement / Traceability ID**: `BR-DOC-02`
- **Module**: Document Management | **Feature**: Filter Ekstensi & Double Extension
- **Test Case Title**: Penolakan ekstensi berbahaya (`.exe/.php/.js`), `.zip`/`.svg`, & double extension (`*.php.jpg`)
- **Objective**: Memastikan filter Multer maupun inspektor biner memblokir seluruh file berbahaya dan tidak meninggalkan file yatim di disk.
- **Test Type**: Negative, Security, Validation | **Priority**: `P1`
- **Preconditions**: Spesimen `TD-DOC-006` siap di memori runner.
- **Environment**: Staging API (`:3101`) & Read-Only Disk/DB Check | **User Role / Actor**: `admin` (`TD-USER-002`), `anonymous`
- **Test Data ID**: `TD-DOC-006`
- **Test Steps**:
  1. Kirim `malware_test.exe`, `shell_test.php`, `script.js`, `batch.bat` ke `POST /api/documents/upload` (dan `POST /api/v1/public/orders`).
  2. Kirim `archive.zip` (header `PK..`) dan `page.svg` (teks `<svg>`) ke `POST /api/documents/upload`.
  3. Kirim `ktp_palsu.php.jpg` dan `struk.exe.png` (diisi header PNG sah agar masuk sampai `sanitizeAndValidateFileName`) ke `POST /api/documents/upload`.
- **Expected Result per Step**:
  - Step 1: HTTP `400 DISALLOWED_FILE_EXTENSION` (`documentRoutes.ts:39`, `publicRoutes.ts:56`).
  - Step 2: HTTP `400 INVALID_FILE_SIGNATURE` (`fileValidation.ts:257,478`).
  - Step 3: HTTP `400 SUSPICIOUS_DOUBLE_EXTENSION` (`fileValidation.ts:307`); **0** record di `documents` & **0** file tersimpan di `uploads/`.
- **Overall Expected Result & Acceptance Criteria**: Seluruh payload ditolak dengan kode `400` eksak tanpa meninggalkan residu file/DB.
- **Initial Execution Status**: `NOT RUN` | **Evidence Reference**: `PENDING` | **Remarks**: —

### 28. `TC-DOC-003`
- **Test Case ID**: `TC-DOC-003` | **Test Scenario ID**: `TS-DOC-02` | **Requirement / Traceability ID**: `BR-DOC-02`
- **Module**: Document Management | **Feature**: Binary Magic Bytes & Structural PDF Validation
- **Test Case Title**: Penolakan magic bytes spoofing (`MZ` di `.pdf`, PNG di `.jpg`), MIME spoofing, PDF `<script>` polyglot & PDF truncated
- **Objective**: Memastikan inspektor biner mendeteksi manipulasi isi file terlepas dari nama ekstensi maupun `Content-Type` klien.
- **Test Type**: Negative, Validation, Boundary | **Priority**: `P1`
- **Preconditions**: Spesimen `TD-DOC-007` siap di memori runner.
- **Environment**: Staging API (`:3101`) & Read-Only Disk Check | **User Role / Actor**: `admin` (`TD-USER-002`)
- **Test Data ID**: `TD-DOC-007`
- **Test Steps**:
  1. Unggah `fake_pdf_is_exe.pdf` (byte awal `4D 5A` `MZ`) ke `POST /api/documents/upload`.
  2. Unggah `png_renamed_as_jpg.jpg` (byte awal PNG `89 50 4E 47`) dan `valid_png_with_pdf_mime.png` (header PNG sah, reported mimetype `application/pdf`).
  3. Unggah `xss_polyglot.pdf` (`%PDF-1.4\n<script>alert(1)</script>%%EOF` ≥64B), `too_small.pdf` (`%PDF-1.4%%EOF` <64B), dan `no_eof.pdf` (≥64B tanpa `%%EOF`).
- **Expected Result per Step**:
  - Step 1: HTTP `400 INVALID_FILE_SIGNATURE` (`fileValidation.ts:236`).
  - Step 2: `png_renamed_as_jpg.jpg` → `400 INVALID_FILE_SIGNATURE` (`fileValidation.ts:456`); `valid_png_with_pdf_mime.png` → `400 MIME_MISMATCH` (`:519`).
  - Step 3: `xss_polyglot.pdf` → `400 MALICIOUS_PDF_CONTENT` (`:93`); `too_small.pdf` → `400 CORRUPTED_PDF` (`:69`); `no_eof.pdf` → `400 TRUNCATED_PDF` (`:86`). **0** file tersimpan di `uploads/`.
- **Overall Expected Result & Acceptance Criteria**: Seluruh biner spoofed/polyglot/rusak ditolak tepat di validator struktural.
- **Initial Execution Status**: `NOT RUN` | **Evidence Reference**: `PENDING` | **Remarks**: —

### 29. `TC-DOC-004`
- **Test Case ID**: `TC-DOC-004` | **Test Scenario ID**: `TS-DOC-03` | **Requirement / Traceability ID**: `BR-DOC-03`
- **Module**: Document Management | **Feature**: Document Access Ticket & Role Isolation
- **Test Case Title**: Isolasi access ticket dokumen kurir (`403 FORBIDDEN_DOCUMENT_ACCESS`) & proteksi `/preview` (`401`)
- **Objective**: Memastikan preview dokumen membutuhkan auth/ticket sah dan kurir ditolak meminta ticket untuk order yang bukan penugasannya.
- **Test Type**: RBAC, Negative, Security | **Priority**: `P1`
- **Preconditions**: `DOC-STG-BUKTI-01` (`ORD-1126-001` tugas `MSG-0001`), `DOC-STG-HASIL-01` (`TD-DOC-004`); `kurir2` (`MSG-0002`) tidak ditugaskan ke `ORD-1126-001`.
- **Environment**: Staging API (`:3101`) | **User Role / Actor**: `anonymous`, `messenger` (`kurir2`), `finance`
- **Test Data ID**: `TD-DOC-002`, `TD-DOC-004`, `TD-USER-003`, `005`, `007`
- **Test Steps**:
  1. Tanpa token/ticket, panggil `GET /api/documents/DOC-STG-BUKTI-01/preview`.
  2. Sebagai `kurir2` (`TD-USER-005`), kirim `POST /api/documents/DOC-STG-BUKTI-01/ticket`.
  3. Sebagai `finance` (`TD-USER-003`), kirim `POST /api/documents/DOC-STG-BUKTI-01/ticket`, akses `/preview?ticket=<ticket>`, lalu coba pakai `<ticket>` tersebut untuk `GET /api/documents/DOC-STG-HASIL-01/preview?ticket=<ticket>`.
- **Expected Result per Step**:
  - Step 1: HTTP `401 UNAUTHENTICATED`.
  - Step 2: HTTP `403 FORBIDDEN_DOCUMENT_ACCESS`.
  - Step 3: Ticket valid untuk `DOC-STG-BUKTI-01` → HTTP `200` stream PNG; replay `<ticket>` ke `DOC-STG-HASIL-01` → ditolak HTTP `401`.
- **Overall Expected Result & Acceptance Criteria**: Document ticket terikat ketat ke user dan ID dokumen tunggal.
- **Initial Execution Status**: `NOT RUN` | **Evidence Reference**: `PENDING` | **Remarks**: —

### 30. `TC-DOC-005`
- **Test Case ID**: `TC-DOC-005` | **Test Scenario ID**: `TS-DOC-03` | **Requirement / Traceability ID**: `BR-DOC-03`
- **Module**: Document Management | **Feature**: Cross-Order Conflict & Re-Link Invalidation
- **Test Case Title**: Tolakan `INVOICE_ORDER_MISMATCH` (`DOC-STG-BUKTI-02`) & invalidasi approval order asal saat re-link dokumen non-invoice
- **Objective**: Memastikan dokumen terikat invoice tidak bisa ditautkan ke order berbeda, dan pemindahan dokumen non-invoice mencabut approval Stage 5/6 order asal.
- **Test Type**: Negative, Integration | **Priority**: `P1`
- **Preconditions**: `DOC-STG-BUKTI-02` (`INV-1126-002` milik `ORD-1126-002`) ada; 1 Order X baru disetujui Stage 5 + 1 dokumen non-invoice (`invoiceId=null`) diunggah ke Order X.
- **Environment**: Staging API (`:3101`) & Read-Only DB Check | **User Role / Actor**: `admin` (`TD-USER-002`)
- **Test Data ID**: `TD-DOC-001`, `TD-DOC-008`, `TD-DOC-009`
- **Test Steps**:
  1. Kirim `PATCH /api/documents/DOC-STG-BUKTI-02/link-order` dengan `{"orderNo":"ORD-1126-008"}`.
  2. Pada dokumen baru tanpa `invoiceId` milik Order X (yang `stage5Verified = true`), kirim `PATCH /api/documents/:newDocId/link-order` dengan `{"orderNo":"ORD-1126-008"}`, lalu inspeksi JSON Order X di DB.
- **Expected Result per Step**:
  - Step 1: Ditolak HTTP `400` dengan `error.code = "INVOICE_ORDER_MISMATCH"` (`documentService.ts:431-435`); `DOC-STG-BUKTI-02` tetap di `ORD-1126-002`.
  - Step 2: HTTP `200`, `documents.order_no` pindah ke `ORD-1126-008`, dan pada Order X `stage5Verified`, `stage6Approved`, `documentsVerified`, `approvedBySpv` seluruhnya tercabut ke `false` (`documentService.ts:456-465`).
- **Overall Expected Result & Acceptance Criteria**: Tidak ada kontaminasi silang invoice–order dan perubahan dokumen mencabut approval lama.
- **Initial Execution Status**: `NOT RUN` | **Evidence Reference**: `PENDING` | **Remarks**: —

---

## Module H: Payment & Finance (`TS-PAY`)

### 31. `TC-PAY-001`
- **Test Case ID**: `TC-PAY-001` | **Test Scenario ID**: `TS-PAY-01` | **Requirement / Traceability ID**: `FIN-E`, `BR-FIN-01`
- **Module**: Payment & Finance | **Feature**: UI Projection Status Tagihan & FIN-E Badge Parity
- **Test Case Title**: Verifikasi status tagihan `UNPAID`/`PARTIAL`/`PAID`/`OVERPAID`/`CANCELLED` & nol badge palsu `Menunggu Verifikasi` di `Data Penjualan`
- **Objective**: Memastikan transaksi dengan initial payment terverifikasi atau `Lunas` (`ORD-1126-001..016`) bebas dari badge kontradiktif `Menunggu Verifikasi` dan `Pending: Rp` di UI.
- **Test Type**: Regression, UI Verification | **Priority**: `P1`
- **Preconditions**: Staging UI `:3100` aktif pasca-reset (`Wave 1`); `INV-1126-001..016` utuh.
- **Environment**: Staging UI (`:3100`) & Read-Only DB Check | **User Role / Actor**: `finance` (`TD-USER-003`)
- **Test Data ID**: `TD-PAY-001`..`004`
- **Test Steps**:
  1. Login UI `:3100` sebagai `finance.demo@contoh.local` dan buka **Data Penjualan**.
  2. Inspeksi visual baris `ORD-1126-001`, `006`, `014`, `016` (`PAID`/`Lunas`); `002`, `010`, `012` (`PARTIAL`/`Kurang Bayar`); `008`, `015` (`UNPAID`/`Belum Bayar`); `004`, `009`, `011` (`OVERPAID`); `005` (`CANCELLED`).
  3. Buka **Tagihan** / **Belum Bayar** untuk memastikan `INV-1126-007` (`payment id=12`, pending `500.000`) tetap tampil sebagai `MENUNGGU_VERIFIKASI`.
- **Expected Result per Step**:
  - Step 1 & 2: Seluruh `PAID` tampil `Lunas` dengan **0** badge `Menunggu Verifikasi`, **0** `Pending: Rp ...`, **0** `+ Pending: ...`; `PARTIAL` terverifikasi awal juga bersih dari badge verifikasi palsu; nominal uang masuk cocok dengan DB.
  - Step 3: Hanya payment yang memang belum terverifikasi (`INV-1126-007`) yang menampilkan badge pending.
- **Overall Expected Result & Acceptance Criteria**: Tampilan UI Data Penjualan & Tagihan konsisten penuh dengan canonical finance ledger.
- **Initial Execution Status**: `NOT RUN` | **Evidence Reference**: `PENDING` | **Remarks**: Jalankan di Wave 1 sebelum mutasi Wave 5.

### 32. `TC-PAY-002`
- **Test Case ID**: `TC-PAY-002` | **Test Scenario ID**: `TS-PAY-02` | **Requirement / Traceability ID**: `BR-FIN-02`
- **Module**: Payment & Finance | **Feature**: Verifikasi Pembayaran Pending & Pelunasan Bertahap (`Subsequent Payment`)
- **Test Case Title**: Verifikasi `INV-1126-007` (`payment id=12`) menjadi `PARTIAL` + pelunasan lanjutan `PARTIAL` → `PAID`
- **Objective**: Memastikan verifikasi manual mengubah `MENUNGGU_VERIFIKASI` → `TERVERIFIKASI` + mencatat `kas_kantor`, dan pelunasan lanjutan melunasi tagihan tanpa menggandakan initial payment.
- **Test Type**: Positive, Integration | **Priority**: `P1`
- **Preconditions**: `INV-1126-007` (`800.000`, `payment id=12` pending `500.000`) pada Wave 5 Sub-Wave 5B, plus 1 order `PARTIAL` baru (`TD-PAY-006`).
- **Environment**: Staging API (`:3101`), UI (`:3100`), & Read-Only DB Check | **User Role / Actor**: `finance` (`TD-USER-003`)
- **Test Data ID**: `TD-PAY-005`, `TD-PAY-006`, `TD-USER-003`
- **Test Steps**:
  1. Cek baseline `INV-1126-007` via `GET /api/finance/invoices/INV-1126-007` (ambil `<payIdPending>` milik pembayaran `500.000` berstatus `MENUNGGU_VERIFIKASI` — jangan hardcode ID) dan catat `kas_kantor` count terkait `ORD-1126-007` (= `0`). Lalu sebagai `finance`, kirim `POST /api/finance/invoices/INV-1126-007/payments/<payIdPending>/verify` (`X-Idempotency-Key: idem-ver-007-<run>`).
  2. Pada order `PARTIAL` uji baru (`TD-PAY-006`), kirim `POST /api/finance/invoices/:invId/pay` sebesar sisa tagihan (`X-Idempotency-Key: idem-sub-006-<run>`), kemudian verifikasi payment baru tersebut lewat `POST .../verify` bila perlu.
  3. Query read-only `invoice_payments`, `finance_invoices`, `kas_kantor`, dan `orders` untuk kedua invoice.
- **Expected Result per Step**:
  - Step 1: HTTP `200`, `payment id=12` menjadi `TERVERIFIKASI`, `INV-1126-007.status = 'PARTIAL'` (`dibayar = 500.000`, `sisa = 300.000`), dan `1` Debit `kas_kantor` (`500.000`) tercatat.
  - Step 2 & 3: Invoice `TD-PAY-006` berubah menjadi `PAID` (`sisa = 0`), proyeksi `orders` = `Lunas`, dan jumlah entri kas & pembayaran tepat sesuai transaksi (0 duplikat).
- **Overall Expected Result & Acceptance Criteria**: Memenuhi ke-6 assertion Finance/Payment Integration Criteria.
- **Initial Execution Status**: `NOT RUN` | **Evidence Reference**: `PENDING` | **Remarks**: Single-use pada `INV-1126-007` #12 (Wave 5).

### 33. `TC-PAY-003`
- **Test Case ID**: `TC-PAY-003` | **Test Scenario ID**: `TS-PAY-02` | **Requirement / Traceability ID**: `BR-FIN-02`, `BR-RBAC-01`
- **Module**: Payment & Finance | **Feature**: Pembayaran `VOID` (`administrator` SVP-Only) & `PAYMENT_VOIDED` Guard
- **Test Case Title**: Pembatalan payment (`VOID`) eksklusif `administrator` (SVP) & penolakan verifikasi ulang (`400 PAYMENT_VOIDED`)
- **Objective**: Memastikan `POST .../void` dibatasi untuk `administrator` (SVP), mengoreksi sisa tagihan & Kas Kantor, dan status `VOID` bersifat terminal.
- **Test Type**: Negative, RBAC | **Priority**: `P1`
- **Preconditions**: `1` payment baru pending/terverifikasi pada order uji baru (`TD-PAY-007`, Wave 3).
- **Environment**: Staging API (`:3101`) & Read-Only DB Check | **User Role / Actor**: `finance`, `admin`, `administrator` (SVP)
- **Test Data ID**: `TD-PAY-007`, `TD-USER-001`..`003`
- **Test Steps**:
  1. Sebagai `finance` & `admin`, kirim `POST /api/finance/invoices/:invId/payments/:payId/void`.
  2. Sebagai `administrator` (SVP), kirim `POST /api/finance/invoices/:invId/payments/:payId/void` dengan payload `{"reason":"Uji void sintetik"}`.
  3. Sebagai `finance`, kirim `POST /api/finance/invoices/:invId/payments/:payId/verify` terhadap payment yang baru di-void.
- **Expected Result per Step**:
  - Step 1: Keduanya ditolak HTTP `403 FORBIDDEN`.
  - Step 2: HTTP `200`; `is_void = 1`, `status_verifikasi = 'VOID'`, total terbayar invoice & ledger terkoreksi akurat.
  - Step 3: Ditolak HTTP `400` dengan `error.code = "PAYMENT_VOIDED"` (`financeService.ts:678-679`).
- **Overall Expected Result & Acceptance Criteria**: Otoritas VOID terkunci bagi SVP (`administrator`) & payment VOID tidak dapat dihidupkan ulang.
- **Initial Execution Status**: `NOT RUN` | **Evidence Reference**: `PENDING` | **Remarks**: —

### 34. `TC-PAY-004`
- **Test Case ID**: `TC-PAY-004` | **Test Scenario ID**: `TS-PAY-03` | **Requirement / Traceability ID**: `BR-FIN-03`
- **Module**: Payment & Finance | **Feature**: Idempotency Pembayaran Invoice (`PAYMENT_SUBMISSION`)
- **Test Case Title**: Replay `X-Idempotency-Key` identik aman & reuse key dengan nominal berbeda ditolak `409 IDEMPOTENCY_CONFLICT`
- **Objective**: Memastikan mekanisme idempotency Finance mencegah pembayaran ganda dan menolak manipulasi nominal pada key yang sudah dipakai (`financeService.ts:240-268`).
- **Test Type**: Boundary, Negative, Idempotency | **Priority**: `P1`
- **Preconditions**: Order/invoice `PARTIAL` uji baru tersedia.
- **Environment**: Staging API (`:3101`) & Read-Only DB Check | **User Role / Actor**: `finance` (`TD-USER-003`)
- **Test Data ID**: `TD-PAY-008`
- **Test Steps**:
  1. Kirim `POST /api/finance/invoices/:invId/pay` memakai header/field `idempotencyKey: "idem-fin-pay-<run>"`, `nominal: 200000`, `paymentMethodId: "pm-cash"`, sebanyak **2 kali** identik.
  2. Kirim request ke-3 memakai `idempotencyKey: "idem-fin-pay-<run>"` yang sama dengan `nominal: 250000`.
  3. Periksa jumlah baris di `invoice_payments` untuk `invoice_id` terkait.
- **Expected Result per Step**:
  - Step 1: Kedua panggilan mengembalikan HTTP `200` dengan state invoice sama.
  - Step 2: Ditolak HTTP **`409` dengan `error.code = "IDEMPOTENCY_CONFLICT"`** (`financeService.ts:262-266`).
  - Step 3: Hanya terdapat tepat **1** payment baru sebesar `200.000` di `invoice_payments` (**0** duplikat).
- **Overall Expected Result & Acceptance Criteria**: Zero double-charging pada retry dan konflik parameter ditolak `409`.
- **Initial Execution Status**: `NOT RUN` | **Evidence Reference**: `PENDING` | **Remarks**: —

### 35. `TC-PAY-005`
- **Test Case ID**: `TC-PAY-005` | **Test Scenario ID**: `TS-PAY-04` | **Requirement / Traceability ID**: `BR-FIN-04`
- **Module**: Payment & Finance | **Feature**: Office Cash Negative Balance & Amount Guard
- **Test Case Title**: Penolakan pengeluaran melebihi saldo berjalan Kas Kantor (`INSUFFICIENT_OFFICE_BALANCE`) & nominal negatif
- **Objective**: Memastikan guard atomik Finance menolak transaksi kredit melebihi saldo dan nilai negatif (`financeService.ts:1281,1328,1553`).
- **Test Type**: Negative, Boundary | **Priority**: `P1`
- **Preconditions**: Staging `:3101` aktif; catat jumlah row dan saldo terakhir `kas_kantor`.
- **Environment**: Staging API (`:3101`) & Read-Only DB Check | **User Role / Actor**: `finance` (`TD-USER-003`)
- **Test Data ID**: `TD-PAY-010`
- **Test Steps**:
  1. Kirim `POST /api/finance/pengeluaran` (`nominal: 999999999`, `kategori: "Operasional Kantor & Utilitas"`, `keterangan: "Uji melebihi saldo"`).
  2. Kirim `POST /api/finance/kas-kantor` dengan `debit: -10000` (dan uji juga `kredit: -5000`).
  3. Query read-only `kas_kantor` & `pengeluaran`.
- **Expected Result per Step**:
  - Step 1: Ditolak HTTP `400 INSUFFICIENT_OFFICE_BALANCE`.
  - Step 2: Ditolak HTTP `400 INVALID_TRANSACTION_AMOUNTS`.
  - Step 3: Jumlah row dan saldo berjalan terakhir `kas_kantor` tidak berubah dan seluruh row memiliki `saldo >= 0`.
- **Overall Expected Result & Acceptance Criteria**: Saldo berjalan Kas Kantor tidak pernah menjadi negatif.
- **Initial Execution Status**: `NOT RUN` | **Evidence Reference**: `PENDING` | **Remarks**: —

### 36. `TC-PAY-006`
- **Test Case ID**: `TC-PAY-006` | **Test Scenario ID**: `TS-PAY-04` | **Requirement / Traceability ID**: `BR-FIN-04`
- **Module**: Payment & Finance | **Feature**: Internal Cash Transfers (`KAS_KANTOR` ↔ `KAS_MESSENGER`)
- **Test Case Title**: Konsistensi dua arah `office-to-messenger` & `messenger-to-office` pada 3 tabel ledger
- **Objective**: Memastikan transfer dana antara Kas Kantor dan Kas Messenger (`MSG-0002`) memperbarui `kas_kantor`, `kas_messenger`, dan `internal_transfers` secara seimbang.
- **Test Type**: Positive, Integration | **Priority**: `P2`
- **Preconditions**: `MSG-0002` (`Kurir Demo 02`) aktif; `TRF-DEMO-001` ada di baseline.
- **Environment**: Staging API (`:3101`) & Read-Only DB Check | **User Role / Actor**: `finance` (`TD-USER-003`)
- **Test Data ID**: `TD-PAY-009`
- **Test Steps**:
  1. Catat saldo berjalan terakhir `kas_kantor` dan saldo `kas_messenger` milik `MSG-0002` (`0`).
  2. Kirim `POST /api/finance/transfer/office-to-messenger` (`messengerId: "MSG-0002"`, `amount: 100000`, `paymentMethodId: "pm-cash"`).
  3. Kirim `POST /api/finance/transfer/messenger-to-office` (`messengerId: "MSG-0002"`, `amount: 50000`, `paymentMethodId: "pm-cash"`).
  4. Query read-only `kas_kantor`, `kas_messenger`, dan `internal_transfers`.
- **Expected Result per Step**:
  - Step 2 & 3: Keduanya HTTP `200`.
  - Step 4: Saldo `kas_kantor` neto `-50.000`, saldo `kas_messenger` `MSG-0002` neto `+50.000`, dan `2` baris baru tercatat di `internal_transfers` (`COMPLETED`).
- **Overall Expected Result & Acceptance Criteria**: Persamaan neraca antar-kas selaras penuh tanpa selisih.
- **Initial Execution Status**: `NOT RUN` | **Evidence Reference**: `PENDING` | **Remarks**: —

### 37. `TC-PAY-007`
- **Test Case ID**: `TC-PAY-007` | **Test Scenario ID**: `TS-PAY-05` | **Requirement / Traceability ID**: `BR-FIN-05`
- **Module**: Payment & Finance | **Feature**: Overpaid Cashback Payout & Double-Payout Guard
- **Test Case Title**: Pencairan kelebihan bayar `ORD-1126-004` (`OVERPAID` Rp 350rb) & verifikasi histori
- **Objective**: Memastikan kelebihan bayar pada `INV-1126-004` dicairkan tepat sekali ke `kas_kantor` kredit dan muncul di cashback history bersama `009`/`011`.
- **Test Type**: Integration, Negative | **Priority**: `P2`
- **Preconditions**: `INV-1126-004` (`total=4.650.000`, `paid=5.000.000`, Step 7) belum dicairkan serta lampiran refund `DOC-STG-REFUND-11` (`TD-DOC-003`) pada `ORD-1126-011` tersedia; jalankan di Wave 5 Sub-Wave 5B.
- **Environment**: Staging API (`:3101`), UI (`:3100`), & Read-Only DB Check | **User Role / Actor**: `finance` (`TD-USER-003`)
- **Test Data ID**: `TD-PAY-004`, `TD-DOC-003`
- **Test Steps**:
  1. Panggil `GET /api/finance/cashback-history` dan buka menu UI **Cashback Pending**.
  2. Eksekusi `POST /api/finance/invoices/INV-1126-004/cashback-payout` (dan `.../cashback-complete` jika alur 2 langkah) untuk nominal kelebihan `350.000`.
  3. Ulangi panggilan `POST /api/finance/invoices/INV-1126-004/cashback-payout` untuk memastikan tidak bisa dicairkan ganda, lalu cek `kas_kantor` & `cashback-history`.
- **Expected Result per Step**:
  - Step 1: `009` (`250rb`) & `011` (`200rb`) ada di histori; `004` tampil di antrean cashback `350.000`.
  - Step 2: Pencairan pertama HTTP `200`; `1` Kredit `kas_kantor` (`350.000`) tercatat.
  - Step 3: Percobaan kedua ditolak `400`; saldo `kas_kantor` tidak double-deduct.
- **Overall Expected Result & Acceptance Criteria**: Kelebihan bayar hanya bisa dicairkan sekali dan tercatat di Kas Kantor & histori.
- **Initial Execution Status**: `NOT RUN` | **Evidence Reference**: `PENDING` | **Remarks**: Single-use `ORD-1126-004` (Wave 5).

---

## Module I: Messenger & Task Management (`TS-MSG`)

### 38. `TC-MSG-001`
- **Test Case ID**: `TC-MSG-001` | **Test Scenario ID**: `TS-MSG-01` | **Requirement / Traceability ID**: `BUG-01`
- **Module**: Messenger & Task Management | **Feature**: Dashboard Messenger Terima Tugas UX
- **Test Case Title**: Klik "Terima Tugas" hanya menampilkan konfirmasi tanpa auto-open / auto-redirect ke detail task (Regresi BUG-01)
- **Objective**: Memastikan tombol **Terima Tugas** pada Dashboard Messenger tidak memindahkan navigasi user ke halaman detail task.
- **Test Type**: UI Verification, Regression | **Priority**: `P2`
- **Preconditions**: Staging UI `:3100` aktif; `kurir1.demo@contoh.local` memiliki `MTASK-003` (`ORD-1126-002`, `ANTAR_HASIL`, `DITUGASKAN`).
- **Environment**: Staging UI (`:3100`) | **User Role / Actor**: `messenger` (`TD-USER-004`)
- **Test Data ID**: `TD-MSG-002`, `TD-USER-004`
- **Test Steps**:
  1. Login UI `:3100` sebagai `kurir1.demo@contoh.local` pada Workspace/Dashboard Messenger. Catat URL halaman saat ini.
  2. Klik tombol **Terima Tugas** pada baris tugas `ORD-1126-002` (`MTASK-003`), tunggu 3 detik tanpa klik apa pun.
- **Expected Result per Step**:
  - Step 1: Tugas `ORD-1126-002` muncul dengan tombol **Terima Tugas**.
  - Step 2: Muncul notifikasi/konfirmasi diterima, status tugas diperbarui di daftar, dan URL & view **tetap berada di Dashboard / Daftar Tugas** (zero auto-redirect ke detail task).
- **Overall Expected Result & Acceptance Criteria**: Regresi QA Bug #01 tetap teratasi di UI Staging.
- **Initial Execution Status**: `NOT RUN` | **Evidence Reference**: `PENDING` | **Remarks**: Pakai `MTASK-003` agar `MTASK-001` utuh untuk `TC-MSG-005`.

### 39. `TC-MSG-002`
- **Test Case ID**: `TC-MSG-002` | **Test Scenario ID**: `TS-MSG-01` | **Requirement / Traceability ID**: `BR-MSG-01`
- **Module**: Messenger & Task Management | **Feature**: Pool Task Pre-Accept Guard, Idempotency & Ownership Lock
- **Test Case Title**: Blokir eksekusi pool sebelum `accept`, retry `accept` idempoten, & blokir curi tugas bertuan (`MTASK-001`)
- **Objective**: Memastikan tugas pool tidak dapat dimulai sebelum di-claim (`403`), retry klaim kurir sama bersifat idempoten, dan kurir2 ditolak `403` pada tugas khusus `kurir1`.
- **Test Type**: Positive, Negative, Security | **Priority**: `P1`
- **Preconditions**: `1` order pool unassigned baru di Stage 2 (`TD-MSG-001`) & `MTASK-001` (`ORD-1126-012` milik `MSG-0001`).
- **Environment**: Staging API (`:3101`) | **User Role / Actor**: `messenger` (`kurir1`, `kurir2`)
- **Test Data ID**: `TD-MSG-001`..`003`, `TD-USER-004`, `005`
- **Test Steps**:
  1. Sebagai `kurir1`, kirim `POST /api/orders/<poolOrderNo>/pickup/start` **sebelum** tugas diambil.
  2. Sebagai `kurir2`, kirim `POST /api/orders/ORD-1126-012/tasks/JEMPUT_BERKAS/accept` atas `MTASK-001` milik `MSG-0001`.
  3. Sebagai `kurir1`, kirim `POST /api/orders/<poolOrderNo>/tasks/JEMPUT_BERKAS/accept` sebanyak **2 kali** berturut-turut.
- **Expected Result per Step**:
  - Step 1: HTTP `403 FORBIDDEN` (`"masih berada di pool dan belum diambil"`, `orderService.ts:323`).
  - Step 2: HTTP `403 FORBIDDEN` (`orderService.ts:3520-3525`).
  - Step 3: Kedua request HTTP `200`, tugas terkunci untuk `EMP-0004` (`isLocked=true`), dan hanya ada **1** entri history `ACCEPTED` (idempoten).
- **Overall Expected Result & Acceptance Criteria**: Isolasi kepemilikan tugas & pool lock bekerja akurat.
- **Initial Execution Status**: `NOT RUN` | **Evidence Reference**: `PENDING` | **Remarks**: —

### 40. `TC-MSG-003`
- **Test Case ID**: `TC-MSG-003` | **Test Scenario ID**: `TS-MSG-02` | **Requirement / Traceability ID**: `BR-MSG-02`
- **Module**: Messenger & Task Management | **Feature**: Dual-Courier Concurrency Lock
- **Test Case Title**: Race condition dua kurir mengklaim pool task yang sama bersamaan (`409 TASK_ALREADY_ACCEPTED`)
- **Objective**: Memastikan locking SQLite mengizinkan tepat 1 kurir dan menolak kurir rival dengan `409 TASK_ALREADY_ACCEPTED` (`orderService.ts:3511-3515`).
- **Test Type**: Concurrency, Negative | **Priority**: `P1`
- **Preconditions**: `1` pool order `unassigned` baru di Stage 2 (`TD-MSG-004`).
- **Environment**: Staging API (`:3101`) & Read-Only DB Check | **User Role / Actor**: `messenger` (`kurir1`, `kurir2`)
- **Test Data ID**: `TD-MSG-004`, `TD-USER-004`, `005`
- **Test Steps**:
  1. Siapkan token `kurir1` (`EMP-0004`) dan `kurir2` (`EMP-0005`).
  2. Eksekusi serentak (`Promise.all`) `POST /api/orders/<poolRaceOrder>/tasks/JEMPUT_BERKAS/accept` menggunakan kedua token.
  3. Cek `orders.data_json` untuk `taskAcceptance.JEMPUT_BERKAS`.
- **Expected Result per Step**:
  - Step 2: Tepat `1` response HTTP `200` dan `1` response HTTP **`409` (`error.code = "TASK_ALREADY_ACCEPTED"`)**.
  - Step 3: `isLocked = true` dan `courierId` hanya terikat pada satu kurir pemenang yang memperoleh `200`.
- **Overall Expected Result & Acceptance Criteria**: Zero race condition / double-claim antar-kurir.
- **Initial Execution Status**: `NOT RUN` | **Evidence Reference**: `PENDING` | **Remarks**: —

### 41. `TC-MSG-004`
- **Test Case ID**: `TC-MSG-004` | **Test Scenario ID**: `TS-MSG-03` | **Requirement / Traceability ID**: `BR-MSG-03`
- **Module**: Messenger & Task Management | **Feature**: Task Completed Guard, Samsat Pickup Kendala & Recover
- **Test Case Title**: Blokir task `SELESAI` (`400 TASK_ALREADY_COMPLETED`), validasi `/samsat-pickup/kendala` & `/recover`
- **Objective**: Memastikan task `SELESAI` (`MTASK-004`) ditolak `400 TASK_ALREADY_COMPLETED`, `kendala` menolak `catatanKendala` free-text, dan `recover` memulihkan status kendala.
- **Test Type**: Positive, Negative, Validation | **Priority**: `P2`
- **Preconditions**: `MTASK-002` (`MENUJU_LOKASI`), `MTASK-004` (`SELESAI`), dan 1 order Samsat baru pada alur jemput hasil (`TD-MSG-007`).
- **Environment**: Staging API (`:3101`) | **User Role / Actor**: `messenger` (`kurir1`), `admin`
- **Test Data ID**: `TD-MSG-005`..`007`, `TD-USER-002`, `004`
- **Test Steps**:
  1. Verifikasi `MTASK-002` muncul pada `GET /api/messenger/my-tasks` sebagai `MENUJU_LOKASI`, lalu kirim `POST /api/orders/ORD-1126-001/tasks/ANTAR_HASIL/accept` atas `MTASK-004` (`SELESAI`).
  2. Pada order uji Samsat jemput hasil (`TD-MSG-007`), kirim `POST /api/orders/<orderSamsatUji>/samsat-pickup/kendala` dengan menyertakan `"catatanKendala":"alasan bebas"` (`orderController.ts:682-687`).
  3. Kirim ulang `/samsat-pickup/kendala` dengan payload terstruktur sah tanpa `catatanKendala`, lalu panggil `POST /api/orders/<orderSamsatUji>/samsat-pickup/recover`.
- **Expected Result per Step**:
  - Step 1: `MTASK-002` ada; `accept` atas `MTASK-004` ditolak HTTP **`400 TASK_ALREADY_COMPLETED`** (`orderService.ts:3468`).
  - Step 2: Ditolak HTTP `400` (`catatan operasional bebas tidak diizinkan`).
  - Step 3: Pelaporan kendala HTTP `200`, kemudian `/recover` HTTP `200` memulihkan state jemput hasil Samsat.
- **Overall Expected Result & Acceptance Criteria**: State terminal task & aturan protokol kendala terstruktur tervalidasi akurat.
- **Initial Execution Status**: `NOT RUN` | **Evidence Reference**: `PENDING` | **Remarks**: —

### 42. `TC-MSG-005`
- **Test Case ID**: `TC-MSG-005` | **Test Scenario ID**: `TS-MSG-03` | **Requirement / Traceability ID**: `BR-MSG-03`, `BR-RBAC-01`
- **Module**: Messenger & Task Management | **Feature**: Reassignment & Target Employee Validation
- **Test Case Title**: Reassign `MTASK-001` ke `EMP-0005` oleh Admin vs tolak target non-Messenger/nonaktif (`400 INVALID_COURIER`) & caller `finance`/`messenger`
- **Objective**: Memastikan `reassign` hanya dapat dipanggil `admin`/`administrator` (SVP) kepada pegawai Messenger yang `Aktif`.
- **Test Type**: RBAC, Negative, Validation | **Priority**: `P1`
- **Preconditions**: `MTASK-001` (`ORD-1126-012`) aktif; `EMP-0003` (`FINANCE`), `EMP-0005` (`Kurir Demo 02` Aktif), dan `TD-USER-008` (`messenger.demo` sudah dinonaktifkan di `TC-AUTH-003` pada Wave 5C).
- **Environment**: Staging API (`:3101`) | **User Role / Actor**: `finance`, `messenger`, `admin`
- **Test Data ID**: `TD-MSG-008`, `TD-USER-002`, `003`, `004`, `008`
- **Test Steps**:
  1. Sebagai `finance` & `messenger`, kirim `POST /api/orders/ORD-1126-012/tasks/JEMPUT_BERKAS/reassign` (`{"newCourierId":"EMP-0005","newCourierName":"Kurir Demo 02","reason":"Uji RBAC"}`).
  2. Sebagai `admin`, kirim `reassign` ke `newCourierId: "EMP-0003"` (FINANCE) dan `newCourierId: "EMP-0006"` (`TD-USER-008` yang berstatus Nonaktif).
  3. Sebagai `admin`, kirim `reassign` ke `newCourierId: "EMP-0005"` (`Kurir Demo 02`, Aktif), lalu cek `GET /api/messenger/my-tasks` milik `kurir2`.
- **Expected Result per Step**:
  - Step 1: Keduanya ditolak HTTP `403 FORBIDDEN`.
  - Step 2: Keduanya ditolak HTTP `400 INVALID_COURIER` (`orderService.ts:3803-3808`).
  - Step 3: HTTP `200`, tugas berpindah ke `EMP-0005` dan tampil di `/my-tasks` `kurir2`.
- **Overall Expected Result & Acceptance Criteria**: Otoritas dan validasi target employee kurir aktif terjaga ketat.
- **Initial Execution Status**: `NOT RUN` | **Evidence Reference**: `PENDING` | **Remarks**: Jalankan Wave 5 Sub-Wave 5C sesudah `TC-AUTH-003`.

---

## Module J: Reimbursement (`TS-REIMB`)

### 43. `TC-REIMB-001`
- **Test Case ID**: `TC-REIMB-001` | **Test Scenario ID**: `TS-REIMB-01` | **Requirement / Traceability ID**: `BR-REIMB-01`
- **Module**: Reimbursement | **Feature**: Lifecycle Approval & Disbursement ke Kas Messenger
- **Test Case Title**: Review `REIMB-DEMO-001` (`Diajukan` → `Disetujui`) & pencairan `REIMB-DEMO-002` (`Disetujui` → `Dibayar`)
- **Objective**: Memastikan siklus penuh pengajuan biaya operasional kurir berjalan hingga pencairan dan mengurangi saldo `kas_messenger` secara presisi.
- **Test Type**: Positive, Integration | **Priority**: `P2`
- **Preconditions**: `REIMB-DEMO-001` (`Diajukan`, `75.000`, terhubung ke struk `DOC-STG-STRUK-REIMB`), `REIMB-DEMO-002` (`Disetujui`, `45.000`), saldo awal `kas_messenger` `MSG-0001` = `440.000`; dijalankan di Wave 5 Sub-Wave 5B.
- **Environment**: Staging API (`:3101`), UI (`:3100`), & Read-Only DB Check | **User Role / Actor**: `finance` (`TD-USER-003`)
- **Test Data ID**: `TD-MSG-009`, `TD-PAY-009`, `TD-DOC-003`
- **Test Steps**:
  1. Sebagai `finance`, kirim `PATCH /api/messenger/reimbursements/REIMB-DEMO-001/review` dengan `{"decision":"Disetujui","reviewNotes":"Disetujui uji"}`.
  2. Sebagai `finance`, kirim `POST /api/messenger/reimbursements/REIMB-DEMO-002/pay` dengan metode pembayaran valid (`Tunai (Kas Messenger)` / `pm-cash`).
  3. Query read-only `messenger_reimbursements` & `kas_messenger` (`MSG-0001`).
- **Expected Result per Step**:
  - Step 1: HTTP `200`, `REIMB-DEMO-001.status = 'Disetujui'`, `approved_amount = 75000`.
  - Step 2 & 3: HTTP `200`, `REIMB-DEMO-002.status = 'Dibayar'`, muncul `1` entri kredit `45.000` pada `kas_messenger` `MSG-0001` sehingga saldo berjalan terakhir turun dari `440.000` menjadi `395.000`.
- **Overall Expected Result & Acceptance Criteria**: Status reimbursement dan mutasi saldo Kas Messenger konsisten.
- **Initial Execution Status**: `NOT RUN` | **Evidence Reference**: `PENDING` | **Remarks**: Single-use `REIMB-DEMO-001/002` (Wave 5).

### 44. `TC-REIMB-002`
- **Test Case ID**: `TC-REIMB-002` | **Test Scenario ID**: `TS-REIMB-02` | **Requirement / Traceability ID**: `BR-REIMB-02`
- **Module**: Reimbursement | **Feature**: Policy Rejection (Tax/Samsat), Terminal Guards & Inactive Courier Block
- **Test Case Title**: Blokir kurir nonaktif (`EMPLOYEE_INACTIVE`), kategori pajak/Samsat (`FORBIDDEN_REIMBURSEMENT_CATEGORY`), & terminal `Ditolak`/`Dibayar`
- **Objective**: Memastikan seluruh guard kebijakan reimbursement berjalan konsisten pada level role, kategori, status karyawan, dan state terminal.
- **Test Type**: Negative, Validation, RBAC | **Priority**: `P1`
- **Preconditions**: `REIMB-DEMO-003` (`Dibayar`) ada; akun nonaktif `TD-USER-008` tersedia (Wave 5C).
- **Environment**: Staging API (`:3101`) | **User Role / Actor**: `messenger`, `finance`
- **Test Data ID**: `TD-MSG-010`, `TD-MSG-009` (`003`), `TD-USER-003`, `004`, `008`
- **Test Steps**:
  1. Coba kirim `POST /api/messenger/reimbursements` menggunakan identitas akun/kurir nonaktif (`TD-USER-008`: token user nonaktif ditolak di `requireAuth`, atau user aktif dengan profil kurir nonaktif ditolak di handler reimbursement), dan sebagai `kurir1` aktif kirim `2` klaim baru: Klaim A (`category: "Pajak Kendaraan / PNBP Samsat"`, `amount: 50000`) & Klaim B (`category: "BBM / Transportasi"`, `amount: 40000`).
  2. Sebagai `kurir1`, coba `PATCH /api/messenger/reimbursements/<klaimB>/review`.
  3. Sebagai `finance`, coba `PATCH .../review` `"Disetujui"` pada Klaim A (Pajak) dan pada `REIMB-DEMO-003` (`Dibayar`).
  4. Sebagai `finance`, review Klaim B menjadi `"Ditolak"`, lalu coba review ulang Klaim B menjadi `"Disetujui"`.
- **Expected Result per Step**:
  - Step 1: Akun user nonaktif ditolak HTTP `401` (`ACCOUNT_INACTIVE`), dan profil karyawan/kurir nonaktif ditolak HTTP `403` (`EMPLOYEE_INACTIVE`); Klaim A & B oleh `kurir1` aktif HTTP `201` (`Diajukan`).
  - Step 2: `kurir1` ditolak HTTP `403 FORBIDDEN`.
  - Step 3: Klaim A ditolak HTTP **`400 FORBIDDEN_REIMBURSEMENT_CATEGORY`**; `REIMB-DEMO-003` ditolak HTTP **`400 INVALID_STATE`**.
  - Step 4: Review `"Ditolak"` HTTP `200`; upaya approve ulang setelah ditolak ditolak HTTP **`400 ALREADY_REJECTED`** (`messengerService.ts:551-570`).
- **Overall Expected Result & Acceptance Criteria**: Seluruh pembatasan kategori, otoritas review, status pegawai, dan state terminal berjalan penuh.
- **Initial Execution Status**: `NOT RUN` | **Evidence Reference**: `PENDING` | **Remarks**: —

### 45. `TC-REIMB-003`
- **Test Case ID**: `TC-REIMB-003` | **Test Scenario ID**: `TS-REIMB-02` | **Requirement / Traceability ID**: `OQ-03` *(Pending Business Confirmation)*
- **Module**: Reimbursement | **Feature**: Boundary Nominal & Partial Approval Review
- **Test Case Title**: Validasi batas `approvedAmount` (`<= 0`, `> amount`) & perilaku partial approval (`PENDING BUSINESS CONFIRMATION`)
- **Objective**: Memastikan nominal di luar rentang `(0, amount]` ditolak `400 INVALID_APPROVED_AMOUNT` serta mendokumentasikan kasus `0 < approvedAmount < amount` hingga keputusan `OQ-03` terbit.
- **Test Type**: Boundary, Validation | **Priority**: `P2`
- **Preconditions**: `1` pengajuan reimbursement baru (`Diajukan`, `amount: 100000`).
- **Environment**: Staging API (`:3101`) | **User Role / Actor**: `finance` (`TD-USER-003`)
- **Test Data ID**: `TD-MSG-010`, `TD-USER-003`
- **Test Steps**:
  1. Sebagai `finance`, kirim `PATCH /api/messenger/reimbursements/<id>/review` dengan `{"decision":"Disetujui","approvedAmount":150000}` lalu `{"decision":"Disetujui","approvedAmount":0}`.
  2. *(Hanya setelah atau sambil mencatat `OQ-03`)* Kirim `{"decision":"Disetujui","approvedAmount":60000,"rejectedAmount":40000}`.
- **Expected Result per Step**:
  - Step 1 (*Verified Technical Contract*): Keduanya ditolak HTTP `400 INVALID_APPROVED_AMOUNT` (`messengerService.ts:582-596`).
  - Step 2 (*`PENDING BUSINESS CONFIRMATION` — `OQ-03`*): Secara teknis service menerima `approvedAmount + rejectedAmount <= amount`, namun kesesuaian bisnisnya wajib dikonfirmasi melalui `OQ-03` sebelum diberi status akhir `PASS`/`FAIL`.
- **Overall Expected Result & Acceptance Criteria**: Batas nominal invalid ditolak; keputusan parsial ditahan pada `OQ-03`.
- **Initial Execution Status**: `NOT RUN` | **Evidence Reference**: `PENDING` | **Remarks**: —

---

## Module K: Master Data (`TS-MASTER`)

### 46. `TC-MASTER-001`
- **Test Case ID**: `TC-MASTER-001` | **Test Scenario ID**: `TS-MASTER-01` | **Requirement / Traceability ID**: `BR-MASTER-01`, `BR-RBAC-01`
- **Module**: Master Data | **Feature**: Katalog Aktif vs Nonaktif & CRUD Master Layanan
- **Test Case Title**: Penyaringan metode pembayaran `Aktif` vs `Nonaktif`, kelengkapan Samsat/Layanan & RBAC `/api/services`
- **Objective**: Memastikan katalog publik hanya menampilkan `4` payment method `Aktif` (`Transfer Bank Contoh Lama` berstatus `Nonaktif` tersembunyi) serta `finance`/`messenger` dilarang mengubah layanan.
- **Test Type**: Positive, Negative, RBAC | **Priority**: `P2`
- **Preconditions**: Staging `:3101` aktif; `8` services, `515` Samsat, `4` payment aktif + `1` nonaktif.
- **Environment**: Staging API (`:3101`) | **User Role / Actor**: `anonymous`, `finance`, `messenger`, `admin`
- **Test Data ID**: `TD-USER-002`..`004`, `TD-USER-007`
- **Test Steps**:
  1. Sebagai `anonymous`, panggil `GET /api/v1/public/payment-methods`, `GET /api/v1/public/services` (ambil `<serviceId>` aktif pertama dari response untuk Step 2 — jangan hardcode ID), `GET /api/v1/public/samsat`.
  2. Sebagai `finance` & `messenger`, kirim `PUT /api/services/<serviceId>` dan `DELETE /api/services/<serviceId>`.
- **Expected Result per Step**:
  - Step 1: `payment-methods` mengembalikan tepat `4` metode `Aktif` (tidak memuat `Transfer Bank Contoh Lama` yang `Nonaktif`); `services` mengembalikan `8` item aktif dengan `<serviceId>` valid; `samsat` mengembalikan daftar kantor aktif (`515` row di DB, tanpa `id = '-'`).
  - Step 2: Keduanya ditolak HTTP `403 FORBIDDEN` (`serviceRoutes.ts:20,28`).
- **Overall Expected Result & Acceptance Criteria**: Katalog master akurat dan mutasi layanan terproteksi RBAC.
- **Initial Execution Status**: `NOT RUN` | **Evidence Reference**: `PENDING` | **Remarks**: —

---

## Module L: Data Integrity (`TS-DATA`)

### 47. `TC-DATA-001`
- **Test Case ID**: `TC-DATA-001` | **Test Scenario ID**: `TS-DATA-01` | **Requirement / Traceability ID**: `BR-DATA-01`
- **Module**: Data Integrity | **Feature**: Cross-Table Ledger, Order, Invoice & Document Integrity
- **Test Case Title**: Audit integritas relasional lintas modul pasca-Wave 1–5 menggunakan SQLite Read-Only
- **Objective**: Membuktikan setelah seluruh pengujian mutasi berjalan, tidak terdapat selisih aritmetika keuangan, Kas Kantor fiktif dari payment pending, orphan document, maupun pelanggaran foreign key.
- **Test Type**: Data Integrity | **Priority**: `P1`
- **Preconditions**: Eksekusi Wave 1–5 selesai di `%TEMP%\sun89_manual_staging\staging.sqlite` (sebelum `staging:reset` akhir).
- **Environment**: Read-Only SQLite audit ke `staging.sqlite` (`{ readOnly: true }`) | **User Role / Actor**: `QA (Read-Only DB Audit)`
- **Test Data ID**: Seluruh `TD-*` hasil Wave 1–5
- **Test Steps**:
  1. Jalankan script Node `{ readOnly: true }` ke `staging.sqlite` dengan query berikut dan simpan hasilnya ke `docs/qa/evidence/<run-id>/`:
     - `PRAGMA integrity_check;`
     - `PRAGMA foreign_key_check;`
     - `SELECT i.order_no, i.total_tagihan, i.status, COALESCE(SUM(CASE WHEN p.is_void=0 AND UPPER(p.status_verifikasi)='TERVERIFIKASI' THEN p.nominal ELSE 0 END),0) AS verified_paid, COALESCE(SUM(CASE WHEN p.is_void=0 AND UPPER(p.status_verifikasi) IN ('MENUNGGU_VERIFIKASI','MENUNGGU_BUKTI') THEN p.nominal ELSE 0 END),0) AS pending_amt FROM finance_invoices i LEFT JOIN invoice_payments p ON p.order_no=i.order_no GROUP BY i.id;`
     - `SELECT kk.id, kk.order_no, kk.debit FROM kas_kantor kk WHERE kk.order_no IS NOT NULL AND kk.debit > 0 AND NOT EXISTS (SELECT 1 FROM invoice_payments p WHERE p.order_no=kk.order_no AND p.is_void=0 AND UPPER(p.status_verifikasi)='TERVERIFIKASI');`
     - `SELECT id, storage_name, order_no FROM documents WHERE is_active=1 AND order_no IS NOT NULL AND order_no NOT IN (SELECT order_no FROM orders);`
  2. Verifikasi setiap `storage_name` dari `SELECT storage_name FROM documents WHERE is_active=1` benar-benar ada secara fisik di `%TEMP%\sun89_manual_staging\uploads`.
- **Expected Result per Step**:
  - Step 1: `integrity_check = 'ok'`; `foreign_key_check` = `0` baris; setiap invoice cocok total vs `verified_paid`; **0** `kas_kantor` debit yang tidak memiliki payment `TERVERIFIKASI`; **0** orphan document.
  - Step 2: `100%` record dokumen aktif memiliki file fisik pada disk staging.
- **Overall Expected Result & Acceptance Criteria**: Konsistensi lintas tabel & disk terjaga sempurna.
- **Initial Execution Status**: `NOT RUN` | **Evidence Reference**: `PENDING` | **Remarks**: Jalankan **hanya** mode `{ readOnly: true }` dan simpan output ke folder evidence di luar `%TEMP%\sun89_manual_staging`.

### 48. `TC-DATA-002`
- **Test Case ID**: `TC-DATA-002` | **Test Scenario ID**: `TS-DATA-01` | **Requirement / Traceability ID**: `SAFE-OPDB-01`
- **Module**: Data Integrity | **Feature**: Operational DB Zero-Mutation Proof
- **Test Case Title**: Verifikasi hash SHA-256 Operational Database (`server/data/database.sqlite`) tetap utuh 100%
- **Objective**: Membuktikan Operational DB sama sekali tidak tersentuh operasi tulis sepanjang seluruh siklus pengujian.
- **Test Type**: Data Integrity | **Priority**: `P1`
- **Preconditions**: Baseline hash dicatat di Prep Gate; seluruh Wave + reset akhir selesai.
- **Environment**: Host Workspace | **User Role / Actor**: `QA` | **Test Data ID**: OPDB Baseline SHA-256
- **Test Steps**:
  1. Jalankan `(Get-FileHash server/data/database.sqlite -Algorithm SHA256).Hash` pada akhir Wave 6 (sesudah `staging:reset` final disetujui & dijalankan).
  2. Bandingkan dengan baseline hash Phase 2A–2D (`A67D8E55A34066CDB90736D743A2926FFB55C37BBEAD844D490746420E3455E3`).
- **Expected Result per Step**:
  - Step 1 & 2: Kedua hash SHA-256 identik 100% tanpa 1 bit perubahan.
- **Overall Expected Result & Acceptance Criteria**: Keamanan isolasi Operational DB terbukti terverifikasi.
- **Initial Execution Status**: `NOT RUN` | **Evidence Reference**: `PENDING` | **Remarks**: —

---

## Module M: Audit Log (`TS-AUDIT`)

### 49. `TC-AUDIT-001`
- **Test Case ID**: `TC-AUDIT-001` | **Test Scenario ID**: `TS-AUDIT-01` | **Requirement / Traceability ID**: `BD-RBAC-01`
- **Module**: Audit Log | **Feature**: View Authorization & Immutable Trail (`405`)
- **Test Case Title**: Kontrol baca `GET /api/audit-logs` & penolakan hapus/clear `405 AUDIT_LOG_IMMUTABLE` termasuk untuk `administrator` (SVP)
- **Objective**: Memastikan histori aksi Wave 1–5 tercatat, hanya terbaca `administrator`/`admin`, dan tidak bisa dihapus/dibersihkan oleh siapa pun (`auditRoutes.ts:29-56`).
- **Test Type**: Positive, Negative, RBAC | **Priority**: `P2`
- **Preconditions**: Staging API `:3101` aktif pada Wave 6; mutasi Wave 1–5 sudah berjalan.
- **Environment**: Staging API (`:3101`) | **User Role / Actor**: `administrator` (SVP), `admin`, `finance`, `messenger`
- **Test Data ID**: `TD-USER-001`..`004`
- **Test Steps**:
  1. Sebagai `finance` & `messenger`, panggil `GET /api/audit-logs`.
  2. Sebagai `administrator` (SVP) & `admin`, panggil `GET /api/audit-logs` dan periksa log dari aksi Wave 1–5.
  3. Sebagai `administrator` (SVP), kirim `DELETE /api/audit-logs`, `POST /api/audit-logs/clear`, dan `DELETE /api/audit-logs/clear`.
- **Expected Result per Step**:
  - Step 1: Keduanya ditolak HTTP `403 FORBIDDEN`.
  - Step 2: Keduanya HTTP `200`, memuat log aksi transaksi dengan metadata timestamp & aktor server valid.
  - Step 3: Ketiganya ditolak HTTP **`405` dengan `error.code = "AUDIT_LOG_IMMUTABLE"`**, dan jumlah baris `audit_logs` tetap utuh.
- **Overall Expected Result & Acceptance Criteria**: Audit trail tetap *immutable* dan terlindungi sesuai desain `BD-RBAC-01`.
- **Initial Execution Status**: `NOT RUN` | **Evidence Reference**: `PENDING` | **Remarks**: —
