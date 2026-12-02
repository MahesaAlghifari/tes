# 33 — API Autentikasi, Pengguna, Admin, Middleware Keamanan & Health

> **Basis Bukti:** Inspeksi statis [`server/src/app.ts`](file:///d:/Project%20Sun89Biro%20Jasa/Be/sun89-birojasa-be/server/src/app.ts), [`server/src/middleware/auth.ts`](file:///d:/Project%20Sun89Biro%20Jasa/Be/sun89-birojasa-be/server/src/middleware/auth.ts), [`server/src/middleware/validation.ts`](file:///d:/Project%20Sun89Biro%20Jasa/Be/sun89-birojasa-be/server/src/middleware/validation.ts), [`server/src/middleware/rateLimiter.ts`](file:///d:/Project%20Sun89Biro%20Jasa/Be/sun89-birojasa-be/server/src/middleware/rateLimiter.ts), `securityHeaders.ts`, `errorHandler.ts`, `authRoutes.ts`, `userRoutes.ts`, `employeeRoutes.ts`, `permissionRoutes.ts`, `auditRoutes.ts`, `notificationRoutes.ts`, serta *controller/service* terkait.

---

## 1. Middleware Lintas API (*Cross-Cutting Middleware*)

### 1.1 *Security Headers*, CORS, & *Rate Limiting*
| Komponen | Sumber Kode | Parameter / Aturan Aktual |
|---|---|---|
| **Security Headers** | [`securityHeaders.ts:9–35`](file:///d:/Project%20Sun89Biro%20Jasa/Be/sun89-birojasa-be/server/src/middleware/securityHeaders.ts#L9-L35) | Mengatur `X-Content-Type-Options: nosniff`, `X-Frame-Options: SAMEORIGIN`, `X-XSS-Protection: 0`, `Referrer-Policy: strict-origin-when-cross-origin`, `Permissions-Policy: camera=(), microphone=(), geolocation=()`, `Strict-Transport-Security` (jika `NODE_ENV === "production"` & HTTPS), serta menghapus `X-Powered-By`. |
| **CORS** | [`app.ts:62–77`](file:///d:/Project%20Sun89Biro%20Jasa/Be/sun89-birojasa-be/server/src/app.ts#L62-L77) | `credentials: true`; `methods`: `GET, POST, PUT, PATCH, DELETE, OPTIONS`; `allowedHeaders`: `["Content-Type", "Authorization", "X-Requested-With", "X-Idempotency-Key", "x-idempotency-key", "Accept", "Cache-Control", "cache-control"]`. Permintaan tanpa `Origin` diizinkan; *origin* lain diperiksa terhadap `CONFIG.getAllowedOrigins()`. |
| **`apiRateLimiter`** | [`rateLimiter.ts:127–132`](file:///d:/Project%20Sun89Biro%20Jasa/Be/sun89-birojasa-be/server/src/middleware/rateLimiter.ts#L127-L132) | Dipasang pada `/api` (`app.ts:142`, **sesudah** `/api/health*`). *Sliding window* 15 menit; maks. `CONFIG.RATE_LIMIT_API_MAX` (**3000** prod / **5000** dev); `skipInTests: true`. |
| **`loginRateLimiter`** | [`rateLimiter.ts:116–120`](file:///d:/Project%20Sun89Biro%20Jasa/Be/sun89-birojasa-be/server/src/middleware/rateLimiter.ts#L116-L120) | Window 1 menit (`60s`); maks. `CONFIG.RATE_LIMIT_LOGIN_MAX` (**10** / IP); `skipInTests: false`. Dipakai pada `POST /api/auth/login`, `POST /api/v1/public/auth/login`, & `/register`. Di-*reset* saat login internal sukses (`authController.ts:17`). |
| **`uploadRateLimiter`** | [`rateLimiter.ts:139–143`](file:///d:/Project%20Sun89Biro%20Jasa/Be/sun89-birojasa-be/server/src/middleware/rateLimiter.ts#L139-L143) | Window 1 menit (`60s`); maks. `CONFIG.RATE_LIMIT_UPLOAD_MAX` (**30** / IP). Dipakai pada `POST /api/documents/upload`. |
| **`public*RateLimiter`** | [`rateLimiter.ts:150–179`](file:///d:/Project%20Sun89Biro%20Jasa/Be/sun89-birojasa-be/server/src/middleware/rateLimiter.ts#L150-L179) | `publicGeneralRateLimiter` (**300** / 15m); `publicOrderRateLimiter` (**30** / 15m); `publicTrackingRateLimiter` (**60** / 1m). |
| **Header & Respons Limit** | [`rateLimiter.ts:74–94`](file:///d:/Project%20Sun89Biro%20Jasa/Be/sun89-birojasa-be/server/src/middleware/rateLimiter.ts#L74-L94) | Menulis `X-RateLimit-Limit`, `X-RateLimit-Remaining`, `X-RateLimit-Reset`. Bila melewati batas: header `Retry-After` + status `429` dengan kode `TOO_MANY_REQUESTS`. |

### 1.2 Middleware Autentikasi & Otorisasi ([`server/src/middleware/auth.ts`](file:///d:/Project%20Sun89Biro%20Jasa/Be/sun89-birojasa-be/server/src/middleware/auth.ts))
- **`requireAuth` (`L129–147`):** Ekstraksi `Authorization: Bearer <token>` (atau nilai mentah `L105–108`), verifikasi HS256 JWT, dan *lookup* langsung ke tabel SQLite `users`: menolak token tak valid (`401 UNAUTHENTICATED`), user terhapus (`401 REVOKED_IDENTITY`), user nonaktif (`401 ACCOUNT_INACTIVE`), serta menyinkronkan `role` kanonik (`administrator`, `admin`, `finance`, `messenger`) dan `employeeId`.
- **`authenticateToken` (`L490–500`):** Versi opsional (untuk `/api/estimation/templates*`); jika token tidak ada/tidak valid, mengisi `req.user = null` dan meneruskan *request*.
- **`requireRoles(...allowedRoles)` (`L153–189`):** `administrator` (SVP) **selalu lolos bypass**; peran lain wajib cocok dengan `allowedRoles` (`403 FORBIDDEN`).
- **`requirePermission(target, action)` (`L502–580`):** `administrator` (SVP) **selalu lolos bypass**; peran lain membaca matriks `role_permissions` di SQLite (*fail-closed*, `403 FORBIDDEN`). Mendukung argumen dinamis berbentuk fungsi `(req) => string | string[]` serta *fallback* key lama (`finance-cashback-pending`/`finance-belum-bayar` -> `finance-tagihan`, `finance-profit-pending` -> `finance-profit`).
- **`requireStageAuthority` (`L290–420`):** Melarang `messenger` & `finance`, mewajibkan izin `order-tracking` / `order-menu` (`manage`), mengunci **Stage 6 (`Supervisi`)** dan *rollback* melintasi Stage 6 khusus untuk `administrator`, serta memeriksa izin `stages[stageKey]`.
- **`requireUserSelfOrAdmin` (`L430–488`):** Khusus `GET /api/users/:id` — mengizinkan pemilik sendiri (`parsePositiveDbUserId`), `administrator`, atau `admin` dengan izin modul `manajemen-pengguna`.

### 1.3 Ringkasan Validator Payload ([`server/src/middleware/validation.ts`](file:///d:/Project%20Sun89Biro%20Jasa/Be/sun89-birojasa-be/server/src/middleware/validation.ts))
| Fungsi Validator | Route Pengguna | Validasi Utama & Kode Error |
|---|---|---|
| `validateLoginPayload` (`L20–42`) | `POST /api/auth/login` | `email` & `password` wajib non-empty string -> `400 VALIDATION_ERROR`. |
| `validateOrderCreatePayload` (`L47–112`) | `POST /api/orders` | Memanggil `normalizeOrderPayload` (`CONFLICTING_ALIASES`), wajib `customer`, `nomorHP`, `layanan`, `nopol`, serta `validateOrderPricingSanity` (`400 INVALID_PRICING`). |
| `validateOrderUpdatePayload` (`L121–208`) | `PUT /api/orders/:orderNo` | Kecocokan `:orderNo` vs body (`400 CONFLICTING_ALIASES`), `assertNoProtectedFieldViolations` (catatan bebas kurir -> `403 FORBIDDEN`; field terkunci -> `403 PROTECTED_FIELD_VIOLATION`), normalisasi alias. |
| `validateStageTransitionPayload` (`L215–292`) | `POST /api/orders/:orderNo/advance`, `/rollback` | `targetStage` wajib anggota `STAGES`; menolak 43 kunci terlarang di `updates` -> `403 PROTECTED_FIELD_VIOLATION`. |
| `validateOrderCostVerificationPayload` (`L301–424`) | `POST /api/orders/:orderNo/verify-cost` | Menolak properti verifikasi otomatis (`403 FORBIDDEN_PROPERTY`), mengecek angka `>= 0` (`400 INVALID_COST_PAYLOAD`), `finalTotalBiaya >= finalBiayaSamsat` (`INCONSISTENT_COST_PAYLOAD`), `notes <= 1000` (`NOTES_TOO_LONG`). |
| `validateInvoicePaymentPayload` (`L426–464`) | `POST /api/finance/invoices/:id/pay` | `normalizeInvoicePaymentPayload` (`CONFLICTING_ALIASES`), `amount` wajib angka finite `> 0` (`400 VALIDATION_ERROR`). |
| `validateKasKantorPayload` (`L469–508`) | `POST /api/finance/kas-kantor` | `keterangan` wajib string, `status` di `["Pemasukan", "Pengeluaran", "Debit", "Kredit"]`, `debit/kredit >= 0`. |
| `validatePengeluaranPayload` (`L513–541`) | `POST /api/finance/pengeluaran` | `keterangan` wajib string, `nominal > 0`. |
| `validatePricingUpdatePayload` (`L546–591`) | `PUT /api/pricing/samsat/:id` | `normalizeSamsatPricingPayload`, `basePrice` & `basePriceR2` angka `>= 0`. |
| `validatePricingCreatePayload` (`L596–661`) | `POST /api/pricing/samsat` | `namaItem` (`>= 2` char), `kategori` (`"Mutasi Keluar" | "Mutasi Masuk"`), `basePrice`/`basePriceR2` integer `>= 0`. |
| `validateUserMutationPayload` (`L666–714`) | `POST /api/users`, `PUT /api/users/:id` | Regex `email`, `nama` non-empty, `jabatan` dalam `["ADMIN", "FINANCE", "SVP", "MESSENGER", "CLILEN"]`, `status` dalam `["Aktif", "Nonaktif"]`. |
| `validateServicePricingPayload` (`L719–781`) | `POST /api/pricing/services`, `PUT /:id` | `normalizeServicePricingPayload` (`isSensitive: true` -> `CONFLICTING_ALIASES`), `POST` mewajibkan `serviceName` & `wilayah`, `biayaJasa` & `biayaAntarJemput >= 0`. |

---

## 2. Health Probes (`/api/health*` — 3 Endpoints)

| Endpoint | Respons `200` (atau `503`) | Pemanggil & Catatan |
|---|---|---|
| `GET /api/health` & `GET /api/health/live` | `200`: `{ status: "ok", uptime: number, timestamp: string, service: "admin-sun89-api", database: "sqlite-connected" }` | Bebas `apiRateLimiter`. `/api/health/live` dipanggil `useLiveSync.tsx:204` dengan fallback `${resolveApiBaseUrl()}/health/live`. |
| `GET /api/health/ready` | `200` (`ready`) / `503` (`not_ready`): `{ status, uptime, timestamp, checks: { database: "healthy"\|"degraded"\|"unhealthy", storage: "healthy"\|"unhealthy", config: "healthy" } }` | Menguji `SELECT 1 AS alive` dan izin tulis `CONFIG.UPLOAD_DIR` (otomatis membuat direktori jika belum ada). |

---

## 3. Kontrak API Authentication (`/api/auth/*` — 3 Endpoints)

### 3.1 `POST /api/auth/login`
- **Request Header:** `Content-Type: application/json`
- **Request Body:** `{ "email": "string (wajib)", "password": "string (wajib)" }` *(Catatan: `email` di-trim & lowercase; `username` / `identifier` tidak diterima.)*
- **Respons:**
  - `200`: `{ success: true, message: "Login berhasil.", data: { token: "<JWT HS256 24h>", user: { id, userId: "usr-<id>", email, nama, jabatan, role, employeeId?, status } }, timestamp }`
  - `400 VALIDATION_ERROR`: `email` atau `password` kosong.
  - `401 INVALID_CREDENTIALS`: Email tidak ditemukan atau PBKDF2-SHA512 tidak cocok.
  - `403`: `ACCOUNT_INACTIVE`, `UNASSIGNED_ROLE`, `MESSENGER_NO_EMPLOYEE_ID`, `EMPLOYEE_INACTIVE`, `EMPLOYEE_NOT_FOUND`.
  - `429 TOO_MANY_REQUESTS`: Melebihi `loginRateLimiter` (10/mnt) atau `apiRateLimiter`.
- **Pemanggil:** `Auth.tsx` -> `userRepository` -> `ApiUserProvider.authenticateDetailed()`.

### 3.2 `GET /api/auth/me`
- **Request Header:** `Authorization: Bearer <token>`
- **Respons:** `200`: `{ success: true, message: "Sesi valid.", data: { ...SystemUser?, userId, email, nama, jabatan, role, employeeId?, iat?, exp }, timestamp }`; `401` (`UNAUTHENTICATED`, `REVOKED_IDENTITY`, `ACCOUNT_INACTIVE`).
- **Pemanggil:** `App.tsx:325` saat mount aplikasi.

### 3.3 `POST /api/auth/change-password`
- **Request Header:** `Authorization: Bearer <token>`, `Content-Type: application/json`
- **Request Body:** `{ "oldPassword": "string", "newPassword": "string (>=8 char, != oldPassword)", "confirmPassword": "string (=== newPassword)" }`
- **Respons:**
  - `200`: `{ success: true, message: "Kata sandi berhasil diperbarui. Perubahan berlaku pada sesi berikutnya.", data: { token: "<JWT baru>" }, timestamp }`
  - `400 VALIDATION_ERROR` | `INVALID_CURRENT_PASSWORD`; `401`; `403` (`ACCOUNT_INACTIVE` / `UNASSIGNED_ROLE` / `EMPLOYEE_*`); `404 USER_NOT_FOUND`; `500 DATABASE_ERROR`.
  - **Catatan Keamanan:** Server **tidak** memiliki kolom `token_version`; JWT lama tetap berlaku hingga `exp` (24 jam).
- **Pemanggil:** `Settings.tsx:78` (memperbarui `localStorage.auth_token` dengan `data.token` baru).

---

## 4. Kontrak API Users & Customer Accounts (`/api/users/*` — 11 Endpoints)

| Endpoint | Request (Params / Query / Body) | Respons Sukses & Status Error | Pemanggil |
|---|---|---|---|
| `GET /api/users` | — | `200`: `{ success: true, message: "OK", data: SystemUser[], timestamp }`; `401`, `403`. | `ApiUserProvider.initFromApi` (`App.tsx`, `ManajemenPengguna`) |
| `GET /api/users/customers` | — | `200`: `data: Array<{ id, accountId, customerType, fullName, phone, email, provinsi, kotaKabupaten, kecamatan, desaKelurahan, rtRw, noRumah, patokan, detailAlamat, linkGoogleMaps, statusAkun, lastLoginAt, createdAt, orderCount, vehicleCount }>`. | `ManajemenPengguna.tsx:64` *(Direct `fetch`)* |
| `PATCH /api/users/customers/:customerId/status` | Path: `customerId`; Body: `{ statusAkun: "AKTIF" \| "NONAKTIF" }` | `200`: `data: { customerId, accountId, statusAkun }`; `400 VALIDATION_ERROR`, `404 CUSTOMER_ACCOUNT_NOT_FOUND`. | `ManajemenPengguna.tsx:91` *(Direct `fetch`)* |
| `GET /api/users/:id` | Path: `id` (angka atau `"usr-<id>"`) | `200`: `data: SystemUser`; `401`, `403 FORBIDDEN`, `404 USER_NOT_FOUND`. | **Backend-only** |
| `POST /api/users` | Body: `{ nama, email, jabatan ("ADMIN"\|"FINANCE"\|"SVP"\|"MESSENGER"\|"CLILEN"), password? ("admin123"), status?, role?, employee_id?, phone?, wilayah?, alamat?, tanggal_lahir?, gaji_pokok?, tanggal_bergabung?, jenis_kelamin? }` | `201`: `data: SystemUser`; `400 VALIDATION_ERROR`, `403 FORBIDDEN` (non-SVP membuat SVP), `409 EMAIL_EXISTS`. | `ApiUserProvider.createUser` *(UI tidak memakai)* |
| `PUT /api/users/:id` | Path: `id`; Body: field opsional `SystemUser` (`email`, `nama`, `jabatan`, `status`, `role`, `employeeId`, `avatar_url`/`avatarUrl`, `phone`/`noHp`/`telepon`, dll.) | `200`: `data: SystemUser`; `400 VALIDATION_ERROR`, `403 FORBIDDEN` (proteksi SVP), `404 USER_NOT_FOUND`, `500 UPDATE_FAILED`. | `Profile.tsx`, `karyawanPenggunaAdapter` -> `ApiUserProvider` |
| `DELETE /api/users/:id` | Path: `id` | `200`: `{ success, message: "User berhasil dihapus.", timestamp }` (*soft-deactivate* ke `"Nonaktif"` bila `hasUserHistory` true, selain itu *hard-delete*); `400 FORBIDDEN` (hapus akun sendiri pakai HTTP 400!), `403 FORBIDDEN` (SVP), `404 USER_NOT_FOUND`. | `ApiUserProvider.deleteUser` *(UI pakai Erasure)* |
| `POST /api/users/:id/reset-password` | Path: `id` | `200`: `data: { userId, nama, email }` (reset ke DOB karyawan `DDMMYYYY` atau `"01011990"`); `400 INVALID_USER_ID`, `403 FORBIDDEN`, `404 USER_NOT_FOUND`, `500 DATABASE_ERROR`. | `ManajemenPengguna.tsx:239` |
| `GET /api/users/:id/permanent-erasure-preflight` | Path: `id` (`userId` / `"usr-<id>"` / `"EMP-..."`) | `200`: `data: { allowed, target, blockers: Array<{ code, message, details? }>, summary: { personalFilesCount, financialTransactionsPreserved, auditLogsToPurge, auditLogsToAnonymize } }`; `403 FORBIDDEN`, `404 TARGET_NOT_FOUND`. | `PermanentErasureDialog.tsx:82` *(Direct `fetch`)* |
| `POST /api/users/:id/permanent-erasure` | Path: `id`; Body: `{ confirmationText: "HAPUS PERMANEN", reason? }` | `200`: `data: { success, status: "COMPLETED" \| "DATABASE_COMPLETED", fileCleanupPending, targetId, neutralizedSummary }`; `400 INVALID_CONFIRMATION_TEXT`, `404 TARGET_NOT_FOUND`, `422 ERASURE_BLOCKED` \| `ERASURE_BLOCKED_CONCURRENT`. | `PermanentErasureDialog.tsx:104` *(Direct `fetch`)* |
| `POST /api/users/file-deletion-jobs/:jobId/retry` | Path: `jobId` | `200`: `{ success: true, message, data: FileDeletionJobRecord, timestamp }`; `403 FORBIDDEN`, `404 JOB_NOT_FOUND`. | **Backend-only** |

---

## 5. Kontrak API Employees (`/api/employees/*` — 7 Endpoints)

| Endpoint | Request | Respons Sukses & Status Error | Pemanggil |
|---|---|---|---|
| `GET /api/employees/operational-lookup` | — | `200`: `data: Array<{ id, nama_lengkap, jabatan, wilayah, status_karyawan }>`; `401`, `403 FORBIDDEN`. | `ApiEmployeeProvider.initFromApi:73` *(role Finance)* |
| `GET /api/employees` | — | `200`: `data: EmployeeEntity[]` (termasuk join `user_id`, `user_email`, `user_role`, `account_status`, `last_login_at`). | `ApiEmployeeProvider.initFromApi:73` |
| `GET /api/employees/next-id` | — | `200`: `data: { nextId: "EMP-XXXX" }`. | `ApiEmployeeProvider.getNextId` *(UI Unused)* |
| `GET /api/employees/:id` | Path: `id` | `200`: `data: EmployeeEntity`; `404 EMPLOYEE_NOT_FOUND`. | **Backend-only** |
| `POST /api/employees` | Body: `{ nik_ktp (16 digit wajib), nama_lengkap (wajib), id?, no_hp?, tgl_lahir?, wilayah?, alamat_domisili?, jabatan?, avatar_url?, gaji_pokok?, status_karyawan?, tanggal_bergabung?, jenis_kelamin?, createAccount?, email?, role? }` | `201`: `data: EmployeeEntity`; `400` (`VALIDATION_ERROR`, `INVALID_NIK`, `INVALID_SALARY`, `INVALID_ROLE`), `403 FORBIDDEN`, `409` (`NIK_ALREADY_EXISTS`, `EMAIL_EXISTS`). | `karyawanPenggunaAdapter.addKaryawan` -> `ApiEmployeeProvider` |
| `PUT /api/employees/:id` | Path: `id`; Body: field parsial (`nik_ktp`, `nama_lengkap`/`nama`, `no_hp`/`noHp`, `tgl_lahir`/`tanggalLahir`, `gaji_pokok`/`gajiPokok`, `status_karyawan`/`status`, `role`, dll.) | `200`: `data: EmployeeEntity`; `400` (`INVALID_NIK`, `INVALID_SALARY`), `403 FORBIDDEN` (proteksi SVP), `404 EMPLOYEE_NOT_FOUND`, `409 NIK_ALREADY_EXISTS`. | `karyawanPenggunaAdapter.updateKaryawan` -> `ApiEmployeeProvider` |
| `DELETE /api/employees/:id` | Path: `id` | `200`: `{ success, message: "Karyawan berhasil dihapus.", timestamp }`; `400 ACTIVE_OPERATIONAL_BLOCKER` (terikat reimbursement/payroll/messenger), `403 FORBIDDEN` (SVP), `404 EMPLOYEE_NOT_FOUND`. | `karyawanPenggunaAdapter.deleteKaryawan` -> `ApiEmployeeProvider` |

---

## 6. Kontrak API Permissions, Audit Logs, & Notifications

### 6.1 Permissions (`/api/permissions/*` — 3 Endpoints)
| Endpoint | Request | Respons Sukses & Error |
|---|---|---|
| `GET /api/permissions` | Header JWT | `200`: `{ success: true, data: Record<Role, { modules, stages }>, metadata: Record<Role, { version, updatedAt, updatedBy }>, timestamp }`. |
| `PUT /api/permissions/:role` | Path: `role` (`"admin"` \| `"finance"`); Body allowlist: `{ modules?, stages?, expectedVersion?, lastUpdatedAt? }` | `200`: `{ success: true, message, data: RolePermissions, version, updatedAt, timestamp }`.<br>`400 VALIDATION_ERROR` (role `"messenger"`/lainnya, unknown keys, `access-management.manage === true`, atau `stage6_supervisi === true` — menyertakan `error.details[]`); `403 FORBIDDEN` (target SVP/non-SVP); `409 CONCURRENCY_CONFLICT` (`{ success: false, error: { code, message, currentVersion, expectedVersion } }`). |
| `POST /api/permissions/reset` | Body kosong | `200`: `{ success: true, message, data, metadata, timestamp }`; `403 FORBIDDEN`. |

### 6.2 Audit Logs (`/api/audit-logs*` & alias `/api/audit*` — 5 Kanonik)
- `GET /api/audit-logs`: Query opsional `userId`, `module`, `action`, `limit` (`parseInt`). Respons `200`: `data: AuditLogRecord[]`. Dipanggil `auditLog.initFromApi()` dengan `?limit=200`.
- `POST /api/audit-logs`: Body `{ action, module, details, metadata? }` (`userId`, `userName`, `userRole` ditimpa server dari `req.user`). Respons `201`: `data: AuditLogRecord`.
- `DELETE /api/audit-logs`, `POST /api/audit-logs/clear`, `DELETE /api/audit-logs/clear`: Seluruhnya mengembalikan **`405 AUDIT_LOG_IMMUTABLE`** untuk setiap peran termasuk `administrator`.

### 6.3 Notifications (`/api/notifications/*` — 4 Endpoints)
- `GET /api/notifications/settings`: `200`: `data: { settings: { id: "global", recipientEmails, notifyTagihanReminder, notifyTagihanPerubahan, notifyOrderUpdate, notifyProsesGagal, updatedAt, updatedBy }, smtpStatus: { isConfigured, status: "ONLINE"\|"OFFLINE", statusText, host, port, senderEmail, hasCredentials, lastChecked } }`.
- `PUT /api/notifications/settings`: Body `{ recipientEmails?: string[], notifyTagihanReminder?, notifyTagihanPerubahan?, notifyOrderUpdate?, notifyProsesGagal? }`. Respons `200` atau `400 VALIDATION_ERROR`.
- `POST /api/notifications/test-email`: Body `{ email? }`. Respons `200` (`data: { log, smtpStatus }` — **catatan:** bila SMTP belum terkonfigurasi tetap mengembalikan HTTP `200` dengan `success: false`!). Error `400` mengembalikan `{ success: false, message, timestamp }` **tanpa** objek `error`.
- `GET /api/notifications/logs`: Query `limit?` (default `50`). Respons `200`: `data: NotificationLogRecord[]`.

---

## 7. *Trace Table*: Alur Login & Eksekusi Permintaan Terotorisasi (`requireAuth` + `requirePermission`)

| Langkah | Komponen / File | Aksi & Transformasi Data | Output / Status |
|---:|---|---|---|
| 1 | `Auth.tsx` -> `ApiUserProvider.authenticateDetailed` | Kirim `POST /api/auth/login` dengan `{ email, password }`. | HTTP Request + JSON |
| 2 | `rateLimiter.ts:loginRateLimiter` -> `validation.ts:validateLoginPayload` | Cek kuota 10 req/menit/IP; validasi `email` & `password` non-kosong. | `429` / `400` atau lolos |
| 3 | `authController.login` -> `authService.login` | Verifikasi PBKDF2-SHA512 di SQLite `users`, cek status `"Aktif"`, status karyawan (`employees`), terbitkan JWT HS256 (24 jam), reset `loginRateLimiter`. | `200` `{ token, user }` |
| 4 | Frontend Store / Component berikutnya | Simpan `auth_token` ke `localStorage`; kirim `Authorization: Bearer <token>` ke *endpoint* internal. | HTTP Request terautentikasi |
| 5 | `auth.ts:requireAuth` -> `validateTokenAndUser` | Verifikasi signature JWT & `exp`, lalu `SELECT` tabel `users` untuk memastikan akun masih ada & `"Aktif"`. | `401` (`UNAUTHENTICATED` / `REVOKED_IDENTITY` / `ACCOUNT_INACTIVE`) atau isi `req.user` |
| 6 | `auth.ts:requireRoles` -> `requirePermission` | Jika `req.user.role === "administrator"`, *bypass* langsung. Selain itu cocokkan `allowedRoles` dan muat `role_permissions` SQLite. | `403 FORBIDDEN` atau lanjut ke *Controller* |
