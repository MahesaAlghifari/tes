<!-- PUB_META:
title: SUN89 Admin — Technical Reference Volume II
subtitle: Security Architecture, Access Control Findings, and Business Logic Specifications
volume: Volume II — Security & Business Logic
version: 1.0
date: 2026-11-20
audience: Security Reviewers, Backend & Domain Engineers, Financial Auditors, Technical Leads
baseline: docs/technical-documentation/39–54 (Phases F–G)
scope: Complete static security audit (PBKDF2, JWT, RBAC, IDOR/BOLA, Public API, SEC-01–24) and canonical business rules, 24 formula groups, transaction integrity, and BL-DISC-01–30.
-->


# Frontmatter: Scope & Epistemic Caveats

This volume consolidates **Phase F (Security Architecture & Auth/Authz Audit, `39`–`45`)** and **Phase G (Business Logic Documentation, `46`–`54`)**.

> [!CAUTION]
> **Non-Pentest & As-Is Preservation Notice:** Security severities (`SEC-01`–`SEC-24`: **0 Critical, 7 High, 11 Medium, 5 Low, 1 Informational**) represent **static architectural risk estimates**, not runtime exploitation or penetration testing results. Business logic discrepancies (`BL-DISC-01`–`BL-DISC-30`: **3 High, 19 Medium, 8 Low**) document actual divergent paths in code as-is.

<!-- PART_OPENER: Part I: Security Architecture, Authentication & Authorization (Phase F) -->

# Chapter 1: Security Architecture Overview & Trust Boundaries {#ch-39}

<div class="source-trace">Primary Source: docs/technical-documentation/39-SECURITY-ARCHITECTURE-OVERVIEW.md</div>


## 1. Ruang Lingkup & Model Aktor Keamanan

Sistem **Admin SUN89** mengoperasikan **satu aplikasi Backend Express 5** (`server/src/app.ts`) yang melayani dua domain aktor yang sangat berbeda:

| Kategori Aktor | Identitas & Domain | Peran Kanonik / Tipe Akun | Penyimpanan Identitas | Konteks Transport |
|---|---|---|---|---|
| **Administrator / SVP** | Staf internal tertinggi (`usr-<id>`) | `"administrator"` (jabatan `"SVP"`, alias lama `"svp"` hanya di DB) | Tabel SQLite `users` | React SPA (`/dashboard`, `/orders`, `/finance`, `/settings`, `/access-management`, dll.) |
| **Admin Operasional** | Staf administrasi (`usr-<id>`) | `"admin"` (jabatan `"ADMIN"`) | Tabel SQLite `users` | React SPA |
| **Finance** | Staf keuangan (`usr-<id>`) | `"finance"` (jabatan `"FINANCE"`) | Tabel SQLite `users` | React SPA (`finance-*`) |
| **Messenger / Kurir** | Kurir lapangan (`usr-<id>` + wajib `EMP-XXXX`) | `"messenger"` (jabatan `"MESSENGER"` / `"KURIR"`) | Tabel `users` + `employees` | React SPA (`MessengerWorkspace` + `/settings`) |
| **Pelanggan Portal Web** | Pengguna eksternal (`CA-xxxx` + `CUST-xxxx`) | `"customer"` (`jabatan: "Customer"`) | Tabel `customer_accounts` + `customers` | API `/api/v1/public/*` & `/api/public/*` *(tidak ada pemanggil di SPA `src/`)* |
| **Anonim Publik** | Klien internet tanpa token | Tidak terautentikasi (`req.user` kosong/null) | Tidak ada | `/api/health*`, `/api/auth/login`, `/api/estimation/templates*`, katalog & *tracking* publik |

---

## 2. Arsitektur Keamanan Menyeluruh & *Trust Boundaries*

### 2.1 Diagram Arsitektur Keamanan (*Overall Security Architecture*)

<!-- DIAGRAM: D-39-01 | Diagram Arsitektur Keamanan (*Overall Security Architecture*) (Source: 39-SECURITY-ARCHITECTURE-OVERVIEW.md) -->


### 2.2 Peta *Trust Boundaries* & Permukaan Ancaman (*Security Trust Boundary Overview*)

<!-- DIAGRAM: D-39-02 | Peta *Trust Boundaries* & Permukaan Ancaman (*Security Trust Boundary Overview*) (Source: 39-SECURITY-ARCHITECTURE-OVERVIEW.md) -->


Lima batas kepercayaan (*trust boundaries*) utama yang terverifikasi di repositori:
1. **TB-1 (Klien React Browser <-> API):** Backend tidak pernah mempercayai `localStorage.auth_user` atau harga yang dihitung klien (`POST /api/orders`, `POST /api/v1/public/orders` menimpa/menghitung ulang di server). Namun di sisi UI, komponen masih membaca `auth_user` untuk menampilkan tombol dan menyembunyikan menu.
2. **TB-2 (Jaringan / Reverse Proxy <-> Express):** `rateLimiter.ts` menggunakan `req.ip`, sedangkan `securityHeaders.ts` membaca `req.secure` dan `x-forwarded-proto`. Keduanya sangat bergantung pada kecocokan `CONFIG.TRUST_PROXY` (`"false"` di prod vs `"1"` di dev) dengan topologi *reverse proxy* aktual.
3. **TB-3 (Namespace Publik <-> Namespace Internal):** Meskipun jalur URL dipisah (`/api/v1/public/*` + `/api/public/*` vs `/api/*`), **keduanya berbagi `JWT_SECRET` dan fungsi `generateToken`/`verifyToken` yang sama**, tanpa klaim `iss`/`aud`. Pemisahan semata-mata bertumpu pada format `userId` (`usr-<id>` vs `CA-xxxx`) dan pemeriksaan `role === "customer"`.
4. **TB-4 (Router Middleware <-> Controller/Service):** Sebagian *route* memiliki perlindungan penuh (`requireAuth` + `requireRoles` + `requirePermission`), sementara *route* master data/estimasi hanya memakai `requireRoles`, `GET /api/estimation/templates*` memakai `authenticateToken` (anonim boleh), dan beberapa *route* dokumen/koreksi hanya memakai `requireAuth`.
5. **TB-5 (Business Logic <-> SQLite & Disk):** Akses dokumen biner dipisahkan melalui `documentTicketService` (tiket *in-memory* 60s), validasi *magic bytes* (`fileValidation.ts`), dan sanitasi *path traversal* (`localDiskDocumentStorage.ts`).

---

## 3. Gambaran Umum Autentikasi & Otorisasi

1. **Autentikasi (`server/src/utils/crypto.ts`, `authService.ts`, `middleware/auth.ts`):**
   - Kredensial disimpan memakai **PBKDF2-SHA512** (`600.000` iterasi, salt acak 16-byte) dengan *transparent rehash* otomatis saat login internal (tidak berlaku saat login pelanggan publik).
   - Token sesi berupa **JWT HS256** berdurasi 24 jam (`86400s`), tanpa `token_version`, tanpa `jti` revocation list, dan tanpa *endpoint* `/api/auth/logout` atau `/refresh`.
   - Untuk staf internal, `requireAuth` melakukan *lookup* `users` ke SQLite pada **setiap** permintaan (mencabut akses seketika bila user dihapus atau `status !== "Aktif"`). Untuk pelanggan publik, `extractCustomerAuth` hanya memverifikasi tanda tangan JWT tanpa mengecek `customer_accounts.status_akun` di DB.
2. **Otorisasi (`server/src/middleware/auth.ts`, `dbPermissionRepository.ts`, `permissionStore.ts`):**
   - Menggunakan model **RBAC Hibrida 4 lapis**: peran kanonik (`administrator`, `admin`, `finance`, `messenger`), matriks izin dinamis berbasis DB pada tabel `role_permissions` (34 kunci modul + 8 kunci Stage), *bypass* absolut untuk `administrator` (SVP), serta validasi kepemilikan objek per sumber daya (`assertMessengerOwnership`, `requireUserSelfOrAdmin`, `documentService.authorizeAccess`).
   - Matriks Frontend di `permissionStore.ts` **tidak** disimpan di `localStorage` dan menerapkan mode *fail-closed* saat gagal memuat `/api/permissions`, namun mekanisme boot non-401/network failure serta fallback lokal `auth_user` pada beberapa komponen menimbulkan ketidakseragaman (*UI vs Backend drift*).

---

## 4. Pola Desain & Keterbatasan Keamanan Kunci (*Confirmed* vs *Unknown*)

### 4.1 Pola Kontrol Keamanan Positif (*Confirmed*)
- **Per-Request User Sync (Staf):** `validateTokenAndUser` selalu menimpa klaim `role`, `jabatan`, dan `employeeId` dari SQLite sehingga promosi/demosi/nonaktifasi akun staf langsung berdampak pada permintaan berikutnya.
- **Anti-Tampering Stage & Field Terlarang:** `validateStageTransitionPayload` menolak 43 properti sensitif (`403 PROTECTED_FIELD_VIOLATION`), sementara `aliasNormalizer` menolak modifikasi catatan oleh kurir (`400 MESSENGER_NOTES_NOT_ALLOWED`).
- **Isolasi Staging & Produksi di `env.ts`:** `SUN89_STAGING_MODE=1` dan `NODE_ENV=production` memiliki validasi ketat terhadap `JWT_SECRET` lemah, `CORS_ORIGIN=*`, dan kebocoran path DB/upload produksi.
- **Hardening File Biner & Path Traversal:** Whitelist *magic bytes* + verifikasi integritas struktur PDF/PNG/JPEG/WebP + penamaan file UUID + pengecekan `resolvedPath.startsWith(uploadDir + path.sep)`.

### 4.2 Keterbatasan Arsitektural Utama (*Confirmed*)
1. **Ketidakselarasan `NODE_ENV` Coercion (`env.ts:308–316`):** Mengubah nilai `NODE_ENV` tak dikenal menjadi `"development"` sebelum `validateEnv()` sempat menolaknya.
2. **Celah *Bypass* Rollback Stage 6 (`auth.ts:322`):** Memercayai `req.body.targetStep` daripada menghitung ulang dari `targetStage`.
3. **Celah Boundary Portal Pelanggan (`publicController.ts`):** Registrasi berdasar nomor WA tanpa verifikasi + tidak adanya `UNIQUE` pada `customer_accounts.customer_id`, serta IDOR nama `LOWER(customer)` di `GET /customer/orders` dan *spoofing* `customerId` anonim di `POST /public/orders`.
4. **Celah Kepemilikan Dokumen (`documentRoutes.ts` & `documentService.ts`):** `PATCH /api/documents/:id/link-order` dan `POST /api/documents/upload` tidak memeriksa hak akses terhadap `orderNo` target.

### 4.3 Kondisi Tidak Diketahui secara Statis (*Unknown*)
- Nilai aktual variabel lingkungan produksi/staging (kekuatan `JWT_SECRET` terpasang, daftar `CORS_ORIGIN`, nilai `TRUST_PROXY`, apakah *reverse proxy* menyetel `X-Forwarded-Proto` dan CSP header di level nginx/Caddy).
- Implementasi klien eksternal yang mengonsumsi `/api/v1/public/*` (tidak ada di repositori ini).

---

## 5. Peta Referensi Silang Dokumen Phase F

| Dokumen | Fokus Audit Keamanan |
|---|---|
| **[39-SECURITY-ARCHITECTURE-OVERVIEW.md (Ch. 1)](#ch-39)** *(dokumen ini)* | Arsitektur keamanan menyeluruh, model aktor, *trust boundaries*, dan ringkasan kontrol vs keterbatasan. |
| **[40-AUTHENTICATION-JWT-ARCHITECTURE.md (Ch. 2)](#ch-40)** | Bedah mendalam PBKDF2-SHA512, siklus JWT HS256, sesi internal vs publik, logout, *revocation*, `env.ts`, + *Trace Table A & B*. |
| **[41-AUTHORIZATION-RBAC-PERMISSION-ENFORCEMENT.md (Ch. 3)](#ch-41)** | Normalisasi peran/jabatan, `role_permissions`, *stage authority*, perbandingan guard Frontend vs Backend, pola *fail-closed/open*, + *Trace Table C & D*. |
| **[42-ENDPOINT-ACCESS-CONTROL-SECURITY-REVIEW.md (Ch. 4)](#ch-42)** | Audit cakupan middleware 183+22 *endpoint*, review IDOR/BOLA per entitas (`Document`, `Order`, `Task`, `Reimbursement`, `Invoice`, `KasMessenger`, `User`), + *Trace Table F & G*. |
| **[43-PUBLIC-API-SECURITY-BOUNDARY.md (Ch. 5)](#ch-43)** | Audit boundary `/api/v1/public/*` & `/api/public/*`, hijacking registrasi, IDOR nama/HP, file upload `MulterError`, rate limiter IP, & + *Trace Table E*. |
| **[44-SECURITY-FINDINGS-DISCREPANCIES.md (Ch. 6)](#ch-44)** | Katalog resmi **24 temuan keamanan (`SEC-01` s.d. `SEC-24`)** lengkap dengan bukti baris kode, klasifikasi, *confidence*, & arah investigasi. |
| **[45-PHASE-F-SECURITY-AUDIT-REPORT.md (Ch. 7)](#ch-45)** | Ringkasan eksekutif Phase F, statistik distribusi risiko & keyakinan, *unknowns*, kepatuhan ruang lingkup, & rekomendasi Phase G. |

# Chapter 2: Authentication Architecture & JWT Lifecycle {#ch-40}

<div class="source-trace">Primary Source: docs/technical-documentation/40-AUTHENTICATION-JWT-ARCHITECTURE.md</div>


## 1. Penyimpanan & Verifikasi Kredensial (*Password Hashing*)

### 1.1 Implementasi Kriptografi (`server/src/utils/crypto.ts`)
- **Algoritma Standar Modern:** PBKDF2-HMAC-SHA512 (`DIGEST = "sha512"`, `KEY_LEN = 64` byte, `MODERN_ITERATIONS = 600000`, `L9–13`).
- **`hashPassword(password)` (`L19–24`):** Membuat *salt* acak 16 byte (`crypto.randomBytes(16).toString("hex")`), menjalankan `crypto.pbkdf2Sync(password, salt, 600000, 64, "sha512")`, dan menyimpan string berversi:
  `$pbkdf2-sha512$i=600000$<salt>$<hexHash>` ke kolom `password_hash` bersama `password_salt` (`users` & `customer_accounts`).
- **`verifyPassword(password, storedHash, salt)` (`L34–71`):**
  - Mendukung format modern `$pbkdf2-sha512$i=...`, format transisi `$pbkdf2$i=...` (*fallback* `LEGACY_ITERATIONS = 1000`, tetap memakai `sha512`), dan hash hex mentah tanpa prefiks (memakai kolom `salt` dengan `1000` iterasi).
  - Pembandingan hasil memakai **`timingSafeCompare(a, b)`** (`L83–90`) berbasis `crypto.timingSafeEqual` (mengembalikan `false` jika panjang UTF-8 *buffer* berbeda).
- **`needsRehash(storedHash)` (`L76–78`):** Mengembalikan `true` apabila hash tidak berawalan `$pbkdf2-sha512$i=600000$`.

### 1.2 *Transparent Rehash* & Anomali Provisioning / Validasi Sandi
- **Staf vs Pelanggan:** Saat login staf (`authService.ts:98–106`), hash lama otomatis di-*upgrade* ke `600.000` iterasi di SQLite. Sebaliknya, `loginPublicCustomer` (`publicController.ts:1725–1730`) **tidak** memanggil `needsRehash`.
- **Sandi Bawaan Lemah:** `userService.createUser` (`L64–65`) memakai *default* `"admin123"` bila password kosong; `employeeService.createEmployee` (`L99–112`) memakai tanggal lahir `DDMMYYYY` atau `"admin123"`; dan `userService.resetPassword` (`L204–258`) mereset sandi ke `DDMMYYYY` (fallback `"01011990"`). Tidak ada mekanisme *force change password on first login*.
- **Inkonsistensi `.trim()` pada Password (`authService.ts:78, 193, 201, 234`):** `changePassword` menguji panjang minimum 8 karakter dengan `newPassword.trim().length >= 8`, tetapi menandatangani/memverifikasi hash terhadap nilai `newPassword` **tanpa** `.trim()` (spasi tepi tetap ikut ter-hash).
- **Pre-Auth Account Status Enumeration (`authService.ts:88–96`):** `authService.login` memeriksa `userEntity.status !== "Aktif"` (`403 ACCOUNT_INACTIVE`) **sebelum** menjalankan `verifyPassword` (`401 INVALID_CREDENTIALS`), sehingga pihak eksternal dapat membedakan email akun nonaktif dari email yang tidak ada.

---

## 2. Alur Autentikasi End-to-End (*Authentication Flow*)

<!-- DIAGRAM: D-40-01 | Alur Autentikasi End-to-End (*Authentication Flow*) (Source: 40-AUTHENTICATION-JWT-ARCHITECTURE.md) -->


---

## 3. Anatomi & Siklus Hidup JWT (*JWT Lifecycle*)

<!-- DIAGRAM: D-40-02 | Anatomi & Siklus Hidup JWT (*JWT Lifecycle*) (Source: 40-AUTHENTICATION-JWT-ARCHITECTURE.md) -->


### 3.1 Struktur Klaim, Penandatanganan & Verifikasi (`server/src/utils/crypto.ts`)
- **Header (`L109`):** `{"alg":"HS256","typ":"JWT"}`.
- **Algoritma & Kunci (`L111–116`):** HMAC-SHA256 menggunakan `CONFIG.JWT_SECRET`. Baik token **staf internal** maupun token **pelanggan publik** menggunakan fungsi & secret yang **sama**!
- **Perbandingan Struktur Payload:**

| Atribut / Klaim | Token Staf Internal (`authService.ts:129–136`) | Token Pelanggan Publik (`publicController.ts:1732–1739`) |
|---|---|---|
| `userId` | `"usr-<numericId>"` *(wajib cocok regex `parseStrictUserId`)* | `"CA-xxxx"` (`customer_accounts.id`) |
| `id` | *(tidak selalu disetel pada payload token, ada di objek `user`)* | `"CUST-xxxx"` (`customers.id`) |
| `email`, `nama` | Dari baris `users` | Dari baris `customer_accounts` / `customers` |
| `jabatan` | `"SVP"`, `"ADMIN"`, `"FINANCE"`, `"MESSENGER"` | `"Customer"` |
| `role` | `"administrator" \| "admin" \| "finance" \| "messenger"` | `"customer"` |
| `employeeId` | Opsional (`"EMP-xxxx"`, wajib bagi `messenger`) | Tidak ada |
| `iat`, `exp` | `now` & `now + 86400` (24 jam) | `now` & `now + 86400` (24 jam) |
| **Klaim Standar yang Tidak Ada** | **Tidak ada** `sub`, `jti`, `iss`, `aud`, `nbf`, `token_version` | **Tidak ada** `sub`, `jti`, `iss`, `aud`, `nbf`, `token_version` |

- **Aturan Verifikasi (`verifyToken`, `L119–157`):**
  1. Memecah 3 segmen Base64URL.
  2. Memastikan `header.alg === "HS256" && header.typ === "JWT"` (mencegah serangan `alg: none`).
  3. Menguji HMAC signature dengan `timingSafeCompare`.
  4. Mengecek `typeof payload.exp === "number" && payload.exp >= now` (`exp < now` ditolak).
  5. Mengecek `iat` dengan toleransi masa depan 60 detik (`payload.iat <= now + 60`; dilewati bila `iat` tidak bertipe number).

### 3.2 Penanganan *Logout*, *Password Change*, & *Revocation*
- **Tidak Ada Revokasi Token Aktif:** Kolom `token_version` dan `password_changed_at` **tidak ada** pada tabel `users` (`schema.ts:278–292`) maupun `customer_accounts` (`L321–332`), bertentangan dengan klaim historis `documentation/openapi.yaml`. Akibatnya, JWT yang dicuri tetap berlaku hingga `exp` (24 jam) meskipun:
  - Pengguna melakukan *logout* di browser (`handleLogout` hanya menghapus `localStorage`, tanpa endpoint `/api/auth/logout`).
  - Pengguna mengganti sandi (`POST /api/auth/change-password` — pesan server `"Perubahan berlaku pada sesi berikutnya"` di `authService.ts:279` berlawanan dengan teks UI `Settings.tsx:493` *"sesi Anda akan tetap aktif"*).
  - Admin/SVP menjalankan `POST /api/users/:id/reset-password`.
- **Revokasi Seketika yang Benar-Benar Berfungsi (Hanya Staf Internal):** `validateTokenAndUser` (`middleware/auth.ts:38–103`) membaca tabel `users` pada setiap *request*. Menghapus akun (`401 REVOKED_IDENTITY`) atau mengubah `users.status = "Nonaktif"` (`401 ACCOUNT_INACTIVE`) memutus akses token staf secara *real-time*.

---

## 4. Penyimpanan Token, Pengiriman, & Sinkronisasi Sesi Frontend

1. **Penyimpanan di `localStorage` & Dua Kunci Token yang Tidak Konsisten:**
   - Seluruh token disimpan di `localStorage` (rentan terhadap XSS bila ada celah skrip, tidak memakai `HttpOnly` cookie).
   - Sebagian besar kode (`App.tsx`, `permissionStore.initFromApi`, `apiUserProvider`, `apiFinanceProvider`, `Settings.tsx`, dll.) **hanya** membaca/menulis `"auth_token"`, namun 7 modul (`permissionStore.hasAuthToken/getSessionRole`, `apiOrderProvider`, `apiDocumentProvider`, `serviceStore`, `orderStore`, `messengerTaskAdapter`, `FinanceContent.tsx`) ikut membaca *fallback* `"sun89_auth_token"`.
   - `handleLogout()` (`App.tsx:423–442`) menghapus `"auth_token"` & `"auth_user"`, **tetapi lupa menghapus `"sun89_auth_token"`**, serta tidak membersihkan cache memori `auditLog` dan `notificationSettingsStore`. Selain itu `App.tsx` tidak menyimak *event* `"storage"` untuk menyinkronkan *logout* antar-tab browser.
2. **Kelemahan Boot Session & Penanganan `401` (`App.tsx:306–381`):**
   - Pada muat ulang halaman, jika `/api/auth/me` gagal karena jaringan atau mengembalikan status selain `401` (mis. `403 UNASSIGNED_ROLE` atau `503`), `App.tsx` **tidak memanggil `handleLogout()`**, membiarkan `isAuthenticated = true` berbasis `localStorage.auth_user`.
   - Dispatch event `sun89_auth_unauthorized` pada HTTP `401` hanya terjadi di jalur `parseApiErrorResponse` (`actionErrorClassifier.ts:227`) dan beberapa fungsi `initFromApi`; mutasi di `apiUserProvider`, `permissionStore.initFromApi`, `Settings.tsx`, `FinanceContent` kas, dan `notificationSettingsStore` tidak memicu *auto-logout* saat menerima `401`.
3. **Fitur Keamanan UI Tanpa Implementasi Backend:**
   - Checkbox **"Ingat saya"** (`Auth.tsx:337–340`) tidak mengubah perilaku (selalu menyimpan token 24 jam di `localStorage`).
   - Switch **"Autentikasi Dua Faktor (2FA)"** (`Settings.tsx:40, 543–554`) hanya mengubah *React local state* tanpa endpoint atau OTP di backend.

---

## 5. Konfigurasi Lingkungan & *Fail-Closed / Fail-Open* (`server/src/config/env.ts`)

- **Guard Produksi (`validateEnv`, `L210–290`):** Dalam mode produksi, aplikasi *fail-closed* bila `JWT_SECRET` kosong, sama dengan `DEFAULT_DEV_JWT`, `< 32` karakter, memakai teks *placeholder* (`"change-this"`, dll.), `< 8` karakter unik, atau bila `CORS_ORIGIN` kosong / berisi `"*"`. Mode *staging* (`SUN89_STAGING_MODE=1`) mencegah pemuatan `.env` utama dan memaksa `DB_PATH`/`UPLOAD_DIR`/`BACKUP_DIR` berada di luar direktori operasional.
- **Kelemahan Kritis Koersi `NODE_ENV` (`L308–316, 351`):**
  Sebelum `CONFIG.validate()` dipanggil pada `L356`, baris `308–310` melakukan:
  ```ts
  const normalizedNodeEnv =
    rawNodeEnv === "production" ? "production" : rawNodeEnv === "test" ? "test" : "development";
  ```
  Akibatnya, nilai `NODE_ENV` yang salah ketik (seperti `"staging"`, `"prod"`, `"production "` sebelum trim — catatan: line 308 tidak trim?) langsung berubah menjadi `"development"` di `CONFIG.NODE_ENV`, sehingga pengecekan `validEnvs` di `validateEnv()` terlewati dan server jatuh ke mode **fail-open** memakai `DEFAULT_DEV_JWT` serta `DEFAULT_DEV_CORS_ORIGINS`!

---

## 6. Trace Tables Keamanan Autentikasi (A & B)

### A. Login & Token Issuance (`POST /api/auth/login`)
| Step | Component | Action | Identity / Token State | Security Control | Source |
|---:|---|---|---|---|---|
| 1 | `Auth.tsx` -> `ApiUserProvider` | Validasi email regex & kirim kredensial | Belum ada token | Client format guard + timeout 15s | `Auth.tsx:56–106`, `apiUserProvider.ts:245` |
| 2 | `rateLimiter.ts` & `validation.ts` | Cek kuota IP & validasi non-empty `email`/`password` | Unauthenticated IP | `loginRateLimiter` (10 req/mnt/IP); `400 VALIDATION_ERROR` | `rateLimiter.ts:116`, `validation.ts:20–42` |
| 3 | `authService.login` | Cek `users.status === "Aktif"`, lalu verifikasi PBKDF2-SHA512 + *rehash* | Resolved user SQLite *(status dibocorkan sebelum sandi!)* | `timingSafeCompare`, `600k` PBKDF2, `resolveCanonicalRoleFromUser`, cek karyawan kurir aktif | `authService.ts:72–123` |
| 4 | `crypto.generateToken` & `authController` | Terbitkan JWT HS256 (24 jam), audit `LOGIN`, reset rate limiter IP | JWT payload: `{ userId: "usr-...", role, employeeId? }` | HMAC-SHA256 `JWT_SECRET` (tanpa `jti`/`iss`/`aud`/`token_version`) | `crypto.ts:104`, `authController.ts:17` |
| 5 | `ApiUserProvider` & `App.tsx` | Simpan `auth_token` & `auth_user`, hidrasi `permissionStore` | Terautentikasi di browser | `requireAuthoritativeSync: true` menuju `/api/permissions` | `apiUserProvider.ts:259`, `App.tsx:394–420` |

### B. Authenticated API Request (`requireAuth` -> Handler)
| Step | Component | Action | Authentication | Authorization | Source |
|---:|---|---|---|---|---|
| 1 | Frontend Provider / Store | Ambil token (`auth_token` / `sun89_auth_token`) & set header `Bearer` | Pembawa token klien | UI visibility dari `permissionStore` *(bukan otoritatif)* | `apiOrderProvider.ts:30`, `App.tsx:513` |
| 2 | `app.ts` Global Pipeline | Evaluasi `trust proxy`, `securityHeaders`, `cors`, `requestLogger`, `apiRateLimiter` | Belum diverifikasi | Origin whitelist + sliding-window IP quota | `app.ts:52–142` |
| 3 | `auth.ts:requireAuth` | `extractToken` + `validateTokenAndUser(token)` | Verifikasi HS256 + `exp` + `usr-<id>` + query SQLite `users` (`Aktif`) | Sync `role`, `jabatan`, `employeeId` terbaru dari DB (`req.user`) | `auth.ts:38–147` |
| 4 | `auth.ts:requireRoles` / `requirePermission` / `requireStageAuthority` | Evaluasi hak peran & izin modul (`administrator` selalu bypass) | Sudah terverifikasi DB | *Fail-closed* ke `role_permissions` & `403 FORBIDDEN` | `auth.ts:153–580` |
| 5 | Controller / Service | Validasi *body* (`validation.ts`) + cek kepemilikan objek | Terikat `req.user` | Contoh: `assertMessengerOwnership`, `authorizeAccess` | `orderService.ts:263`, `documentService.ts:324` |
| 6 | Frontend Response Handler | Tangani `200`/`401`/`403` | Jika `401` di `parseApiErrorResponse` -> `sun89_auth_unauthorized` | `handleLogout()` (tidak seragam di seluruh *fetch*) | `actionErrorClassifier.ts:227`, `App.tsx:375` |

# Chapter 3: Authorization, RBAC & Permission Enforcement {#ch-41}

<div class="source-trace">Primary Source: docs/technical-documentation/41-AUTHORIZATION-RBAC-PERMISSION-ENFORCEMENT.md</div>


## 1. Arsitektur Peran, Alias & Normalisasi (*Role Architecture*)

### 1.1 Peran Kanonik vs Alias (`canonicalIdentity.ts`)
- **4 Peran Kanonik (`CANONICAL_ROLES`, `L15`):** `"administrator"`, `"admin"`, `"finance"`, `"messenger"`. *(Untuk API publik, terdapat peran terpisah `"customer"` di luar `CANONICAL_ROLES`).*
- **Pemetaan Jabatan -> Peran (`JABATAN_TO_CANONICAL_ROLE`, `L60–66`):** `SVP -> "administrator"`, `ADMIN -> "admin"`, `FINANCE -> "finance"`, `MESSENGER -> "messenger"`, `KURIR -> "messenger"`.
- **Aturan Normalisasi:**
  - `normalizeCanonicalRole(role)` (`L129–140`) menerima `"administrator"`, `"admin"`, `"finance"`, `"messenger"`, serta `"kurir"` (dipetakan ke `"messenger"`), dan **secara eksplisit mengembalikan `null`** untuk `"svp"`, `"spv"`, `"supervisor"`, atau nilai asing.
  - `resolveCanonicalRoleFromUser(jabatan, storedRole)` (`L163–188`) bersifat **fail-closed**: jika `jabatan` tidak dikenal di `JABATAN_TO_CANONICAL_ROLE` maka mengembalikan `null`. Jika `jabatan` dan `storedRole` sama-sama ada, keduanya wajib konsisten (kecuali transisi warisan `SVP` + `"svp"` dan `MESSENGER`/`KURIR` + `"kurir"`).
  - `isCanonicalAdministrator(user)` (`L194–197`) hanya menguji `normalizeCanonicalRole(user.role) === "administrator"`.

### 1.2 Desinkronisasi `role` & `jabatan` di Database (`schema.ts`, `dbEmployeeRepository.ts`, `dbUserRepository.ts`)
- Tabel `users` (`schema.ts:278–292`) dan `employees` (`L256–272`) **tidak** memiliki SQL `CHECK` constraint pada kolom `role` maupun `jabatan`.
- **Temuan Kritis — Desinkronisasi Saat Edit Karyawan (`dbEmployeeRepository.ts:227–242`):** Saat profil karyawan diubah via `PUT /api/employees/:id`, repositori menyalin `nama`, `jabatan`, dan `avatar_url` ke baris `users WHERE employee_id = ?`, **tetapi tidak memperbarui `users.role`**. Selain itu `employeeService.updateEmployee` tidak membatasi nilai `jabatan` ke daftar kanonik. Mengubah `jabatan` karyawan (mis. `ADMIN` -> `FINANCE`) membuat `users.jabatan` dan `users.role` bertentangan, sehingga akun langsung terkunci (`401 UNAUTHENTICATED` / `403 UNASSIGNED_ROLE`) saat diperiksa `resolveCanonicalRoleFromUser`.
- **Typo `"CLILEN"` & Mass-Assignment di Users (`validation.ts:690`, `dbUserRepository.ts:308–327`):** `validateUserMutationPayload` menetapkan `validJabatan = ["ADMIN", "FINANCE", "SVP", "MESSENGER", "CLILEN"]`. Nilai `"CLILEN"` tidak terdaftar di `JABATAN_TO_CANONICAL_ROLE`, memicu `500` saat `POST /api/users` atau penguncian akun saat `PUT /api/users/:id`. Selain itu `userService.updateUser` menyebarkan `...updates` langsung dari `req.body` dan `dbUserRepository.updateUser` menormalisasi `role` tanpa memverifikasi kesesuaiannya dengan `jabatan`.

---

## 2. Arsitektur Izin Granular (`role_permissions`, Modul & Stage)

### 2.1 Sumber & Struktur Matriks Izin
- Tabel SQLite **`role_permissions`** (`schema.ts:757–762`) menyimpan JSON izin per peran untuk `"admin"`, `"finance"`, `"messenger"` (`seed.ts:329–342`), serta melacak `version`, `updated_at`, dan `updated_by`.
- Terdapat **34 kunci modul kanonik** (`CANONICAL_MODULE_KEYS`, `permissionValidator.ts:16–57`) dan **8 kunci Stage** (`CANONICAL_STAGE_KEYS`, `L59–68`: `stage1_verifikasi` s.d. `stage8_selesai`).
- **SVP (`administrator`) Selalu Statis/Bypass:** `dbPermissionRepository.getAll()` (`L156–178`) dan `getByRole()` (`L215–233`) selalu mengembalikan `CANONICAL_PERMISSIONS.administrator` yang *immutable* di kode, bukan dari tabel `role_permissions`.

### 2.2 Alur Resolusi & Penegakan Otorisasi (*Authorization Resolution Flow*)

<!-- DIAGRAM: D-41-01 | Alur Resolusi & Penegakan Otorisasi (*Authorization Resolution Flow*) (Source: 41-AUTHORIZATION-RBAC-PERMISSION-ENFORCEMENT.md) -->


### 2.3 Alur Penegakan RBAC & Pembaruan Matriks (`PUT /api/permissions/:role`)

<!-- DIAGRAM: D-41-02 | Alur Penegakan RBAC & Pembaruan Matriks (`PUT /api/permissions/:role`) (Source: 41-AUTHORIZATION-RBAC-PERMISSION-ENFORCEMENT.md) -->


- **Kontradiksi Ruang Lingkup Validator vs Repository:** `permissionValidator.ts` (`L70, 113–124`) membatasi `EDITABLE_ROLES = ["admin", "finance"]` dan menolak `"messenger"` (`400`), padahal `dbPermissionRepository.ts` (`L306, 418`) masih mencantumkan `"messenger"` dan `defaultPermissions` memiliki profil messenger.

---

## 3. Penegakan per Lapisan & Mekanisme Khusus

### 3.1 *Fail-Closed* vs *Fail-Open* Behavior
| Komponen / Kondisi | Perilaku | Klasifikasi & Sumber |
|---|---|---|
| `requireAuth`, `requirePermission`, `requireStageAuthority` saat DB `role_permissions` tidak ada atau flag non-boolean | Menolak dengan `401`/`403` dan mengubah flag non-boolean menjadi `false` | **Confirmed Fail-Closed** (`auth.ts:530–562`, `dbPermissionRepository.ts:48–149`) |
| `permissionStore.initFromApi()` gagal saat boot browser (non-SVP) | Menghapus matriks `admin`, `finance`, `messenger` ke `modules: {}`, `stages: false` (`applyFailClosedNonSvpMatrix`) | **Confirmed Fail-Closed** (`permissionStore.ts:600–603, 670–674`) |
| `permissionStore` ketika `role === "administrator"` dan `/api/permissions` gagal | `getSessionAuthStatus()` menjadi `"forbidden"`, **tetapi** `canViewPage`/`canManageModule` mengembalikan `true` | **Mixed / Inconsistent** (`permissionStore.ts:397, 769`) |
| `ManajemenPengguna.tsx` (`isAdministrator`), `FinanceContent.tsx`, `MessengerTask.tsx`, `OrderHistory.tsx` saat `localStorage.auth_user` hilang/rusak | Melakukan *fallback* ke `"admin"` atau `return true` | **Confirmed Fail-Open di UI** (`ManajemenPengguna.tsx:146–155`, `FinanceContent.tsx:1178–1191`) |
| `permissionStore` di Node/SSR (`typeof window === "undefined"`) | `getSessionAuthStatus()` return `"authenticated"`, `canAccessApiEndpoint()` return `true` | **Fail-Open di Non-Browser** (`permissionStore.ts:780–800`) |

### 3.2 *Stage Authority*, *Self-Access*, & Proteksi Eskalasi
- **`requireStageAuthority` (`auth.ts:237–428`):**
  - Menolak keras peran `messenger` (`L260`) dan `finance` (`L270`) — kontradiksi dengan `stage1_verifikasi: true` milik `finance` di `defaultPermissions.ts:215`.
  - Mewajibkan `(modules["order-tracking"] || modules["order-menu"])?.manage === true` (`L290`). Karena operator `||` pada objek `{ view: false, manage: false }` tetap bernilai *truthy* di JS jika objeknya ada... *(koreksi tepat sesuai kode `auth.ts:290`: `const mod = perms.modules?.["order-tracking"] || perms.modules?.["order-menu"];`, yang artinya bila `"order-tracking"` ada meskipun `manage: false`, `mod` merujuk ke `"order-tracking"` sehingga gagal — namun di `OrderTracking` & store beberapa izin memakai key ganda; selain itu apabila `currentKey` bernilai `null` pada `L386`, pemeriksaan izin tahap saat ini dilewati)*.
  - **Celah Bypass Stage 6 pada Rollback (`auth.ts:322–339` vs `orderService.ts:2358–2425`):** `requireStageAuthority` membaca `typeof req.body?.targetStep === "number" ? req.body.targetStep : stepMap[targetStage]`. Seorang `admin` yang mengirim `{ "targetStage": "Verifikasi Ulang", "targetStep": 7 }` lolos dari `if (targetStep <= 6)` dan `orderService.rollbackOrder` langsung mencabut persetujuan Stage 6 SVP!
- **`requireUserSelfOrAdmin` (`auth.ts:430–488`):** Hanya mengecek `modules["manajemen-pengguna"]` (tidak mengecek `"master-pengguna"`), mengizinkan diri sendiri (`isSelf`) dan `administrator`.
- **`PermanentErasureService` (`permanentErasureService.ts:181, 198–203`):** Check *self-deletion* memakai `Number(executorUser.userId)` atas string `"usr-<id>"` sehingga menghasilkan `NaN` (blocker tidak pernah aktif), sedangkan penghitungan `LAST_ADMINISTRATOR_PROTECTION` ikut menghitung `ADMIN` biasa.
- **Proteksi SVP di `employeeService.ts` (`L47, 172`):** Berbeda dari `userService.ts` (`L55, 111`), pemeriksaan pembatasan peran di `employeeService` hanya menolak `role === "administrator"`, belum memblokir literal `"svp"` secara eksplisit (walau `normalizeCanonicalRole("svp")` mengembalikan `null`).

---

## 4. Perbandingan Frontend vs Backend Guard & Matriks Penegakan Izin

### 4.1 Diagram Alur Perbandingan Guard (*Frontend vs Backend Guard Flow*)

<!-- DIAGRAM: D-41-03 | Diagram Alur Perbandingan Guard (*Frontend vs Backend Guard Flow*) (Source: 41-AUTHORIZATION-RBAC-PERMISSION-ENFORCEMENT.md) -->


### 4.2 Matriks Penegakan Izin (*Permission Enforcement Matrix*)

| Domain / Kelompok Endpoint | Syarat Role | Syarat Permission | Lapisan Penegakan | Backend-Enforced | Frontend Guard | Catatan & Diskrepansi |
|---|---|---|---|---|---|---|
| **Auth & Profil Diri** (`/api/auth/me`, `/change-password`, `GET /users/:id`) | Semua staf aktif (`/:id` self/admin/SVP) | `manajemen-pengguna` (untuk `admin` akses user lain) | Middleware (`requireAuth`, `requireUserSelfOrAdmin`) | **Ya** | Route Settings/Profile terbuka | Token lama tidak dicabut saat ganti sandi. |
| **Users & Permanent Erasure** (`/api/users/*`) | `administrator, admin` (`finance` baca `/customers`; Erasure: `administrator` only) | `manajemen-pengguna` (`view`/`manage`) | Middleware + Service (`userService`, `permanentErasureService`) | **Ya** *(kecuali mass-assignment `PUT` & bug `NaN` self-erasure)* | `ManajemenPengguna.tsx` *fail-open* ke `true`; menu hapus karyawan tidak cek SVP | UI menampilkan tombol hapus permanen untuk `admin` yang kemudian ditolak `403` oleh backend. |
| **Employees** (`/api/employees/*`) | `administrator, admin` (`/operational-lookup` +`finance`) | `manajemen-karyawan` (`/operational-lookup` **tanpa** `requirePermission`) | Middleware + Service (`employeeService`) | **Sebagian** *(`/operational-lookup` bypass modul; edit karyawan desinkronkan `users.role`)* | Sidebar & `MasterDataContent` | `GET /employees/:id` backend-only; UI tidak membatasi tombol delete non-SVP ke dialog erasure. |
| **Permissions RBAC** (`/api/permissions/*`) | `GET`: semua staf; `PUT`/`reset`: `administrator` | Tidak pakai `requirePermission` | Middleware + Controller + Validator + Repo OCC | **Ya** untuk mutasi (`PUT`/`reset`); `GET` terbuka untuk semua staf | `AccessManagement.tsx` dijaga `canViewPage` di `App.tsx` | UI membungkam tombol tidak valid; default FE & BE berbeda pada izin `messenger` `master-metode-pembayaran`. |
| **Orders & Stage** (`/api/orders/*`) | `administrator, admin` (`GET` +`finance`; `PUT` & task +`messenger`; `cost-revisions` +`messenger`) | `order-menu`, `order-tracking`, `buat-order`, `order-history`, `finance-penjualan`, `finance-tagihan`, atau `stages.*` | Middleware + `requireStageAuthority` + `validation.ts` + Service | **Ya** *(kecuali celah `targetStep` rollback Stage 6, `verify-cost`/Stage 5 tidak cek `stage5_verifikasiUlang`, & `cost-revisions` kurir tanpa ownership)* | `OrderTracking.tsx` cek `canManageStage` (default prop `"administrator"`) | `reassign` di UI cek `messenger-task: manage`, sedangkan Backend mewajibkan `order-tracking: manage`. `finance` punya `stage1_verifikasi: true` di config tapi ditolak keras di `auth.ts:270`. |
| **Order Corrections** (`/api/order-corrections/*`) | `GET`: semua staf; `POST /review`: `administrator, admin` | **Tidak ada** `requirePermission` | `requireAuth` / `requireRoles` + `orderCorrectionService` | **Lemah** (`GET` terbuka ke `messenger`/`finance`; `review` panggil `voidInvoicePayment` khusus SVP) | Tidak ada UI *(Backend-only)* | Konflik privilege separation ketika `admin` menyetujui koreksi order berbayar (`403` saat void). |
| **Messenger & Reimbursements** (`/api/messenger/*`) | `messenger, admin, administrator` (+`finance` untuk rekap/reimbursement; `void`/`delete`: SVP only) | `messenger-task`, `messenger-history`, `finance-kas-messenger` (`view`/`manage`) | Middleware + Controller + Service ownership | **Ya** *(kecuali substring `getMessengerTaskHistory` & `createReimbursement` `orderNo`)* | `MessengerTask.tsx`, `MessengerHistory`, `MessengerReimbursementView` | 10 fungsi adapter error memakai objek `ActionApiError` tanpa `.message`. |
| **Finance** (`/api/finance/*`) | `administrator, finance` (+`admin` pada `invoices GET`, `kas-messenger`, `verify`; `void`/`delete`: SVP only) | `finance-tagihan`, `finance-penjualan`, `finance-profit`, `finance-laba-rugi`, `finance-kas-kantor`, `finance-pengeluaran`, `finance-kas-messenger`, `audit-log` | Middleware + Service + `permanentDeleteService` | **Ya** *(kecuali `updateKasKantor` pada `MODAL_AWAL` & idempotency cashback tanpa cek `user_id`)* | `FinanceContent.tsx` hanya guard tombol Void Cashback; tombol Delete Kas/Pengeluaran & Log Audit Void **terbuka di UI** | `finance` & `admin` melihat tombol delete/audit void di UI lalu mendapat `403` dari server; mutasi `view=true, manage=false` tidak menyembunyikan tombol edit di Finance. |
| **Documents** (`/api/documents/*`) | `requireAuth` (atau `?ticket=` pada `preview`/`download`) | **Tidak ada** `requirePermission` | Controller + Service `authorizeAccess` + `DocumentTicketService` | **Sebagian** (`upload` & `link-order` tanpa cek otoritas order; `GET /order/:no` bocorkan order unassigned ke kurir) | `DocumentPreviewModal`, `OrderTracking`, `Finance*` | Tiket 60s tidak mengecek status aktif DB saat streaming; `getAccessTicket` abaikan `samsatMessengerId`. |
| **Master Data & Estimation** (`/api/pricing/*`, `/services/*`, `/samsat/offices/*`, `/estimation/*`) | Baca: semua staf (`estimation GET` **anonim**!); Tulis: `administrator, admin` (`payment-methods`: +`finance`) | **Hanya** `payment-methods` mutasi yg memakai `requirePermission("master-metode-pembayaran", "manage")` | Middleware `requireRoles` + Validator (`estimationValidator`, `validation.ts`) | **Sebagian** *(pencabutan izin `master-*` di RBAC tidak memblokir API tulis)* | `MasterDataContent`, `WilayahSamsatManager`, `BiayaLayanan` hanya bergantung guard rute `App.tsx` | `wilayah` dan `payment-methods` punya penyimpangan format error envelope. |
| **Notifications & Audit Logs** (`/api/notifications/*`, `/api/audit-logs*`) | Notif `PUT`/`test`/`logs`: `administrator`; Audit `GET`: `administrator, admin`; `POST`: semua staf; `DELETE/clear`: `405` | **Tidak ada** `requirePermission` | `requireRoles` / `rejectAuditMutation` / `auditService` (paksa identitas dari `req.user`) | **Ya** *(kecuali `POST /audit-logs` izinkan payload sembarang dari peran apa pun)* | `NotificationHistory.tsx` tampilkan tab & tombol Refresh Log Email ke semua role; `Settings.tsx` cek `isSvp` | Non-SVP memicu `403` saat klik Segarkan di Log Email Notifikasi. |
| **Public API** (`/api/v1/public/*`, `/api/public/*`) | Publik (tanpa login) vs Pelanggan (`role: "customer"`) | Tidak ada (berbasis `extractCustomerAuth`) | `publicRoutes` rate limit + `publicController` | **Lemah pada beberapa titik** *(hijacking `register`, IDOR nama/HP di `/customer/orders`, spoof `customerId` di `POST /orders`)* | Tidak ada di SPA internal `src/` | Berbagi `JWT_SECRET` dengan internal; tidak ada *re-check* `status_akun`. |

---

## 5. Trace Tables Otorisasi & Mutasi RBAC (C & D)

### C. Permission Resolution (`requirePermission` & `permissionStore`)
| Step | Component | Role / Permission State | Resolution | Enforcement | Source |
|---:|---|---|---|---|---|
| 1 | `App.tsx` + `permissionStore.initFromApi` | Non-SVP mulai dalam mode *fail-closed* (`hydrating`) | `GET /api/permissions` mengambil matriks DB dan menghapus kunci `svp` / memaksa `stage6_supervisi: false` | Sidebar & `canViewPage` menyembunyikan rute tanpa izin `view` | `permissionStore.ts:554–609`, `App.tsx:251–263` |
| 2 | `auth.ts:validateTokenAndUser` | JWT membawa peran lama atau baru | `resolveCanonicalRoleFromUser(dbUser.jabatan, dbUser.role)` menimpa peran dari SQLite | Tolak `401` bila peran/jabatan tidak sinkron atau akun nonaktif | `auth.ts:73–100` |
| 3 | `auth.ts:requirePermission` | `req.user.role` tervalidasi | Jika `"administrator"`, bypass. Selain itu baca `dbPermissionRepository.getByRole(role)` | Cek `modules[mod].manage` atau `view\|manage`; gagal -> `403 FORBIDDEN` | `auth.ts:502–580` |

### D. User / Role / Permission Mutation (`PUT /api/permissions/:role`, `PUT /api/users/:id`, `POST /api/employees`)
| Step | Component | Mutation | Restriction | Enforcement | Source |
|---:|---|---|---|---|---|
| 1 | `permissionRoutes` -> `permissionValidator` -> `dbPermissionRepository` | Ubah modul / stage `admin` atau `finance` (`PUT /api/permissions/:role`) | Hanya `"administrator"`; `"svp"`/`"administrator"` -> `403`, `"messenger"` -> `400`, `access-management.manage` & `stage6_supervisi` dilarang, OCC `expectedVersion` | Ditegakkan penuh di middleware, validator, controller, & transaksi SQLite | `permissionRoutes.ts:20`, `permissionValidator.ts:100–298`, `dbPermissionRepository.ts:288–402` |
| 2 | `userController.updateUser` -> `userService` -> `dbUserRepository` | Ubah profil, status, jabatan, atau `role` user (`PUT /api/users/:id`) | Non-SVP dilarang menyentuh/membuat akun SVP (`403`) | **Gap:** `req.body` di-spread bebas; `role` vs `jabatan` tidak divalidasi berpasangan pada update | `userService.ts:99–118`, `dbUserRepository.ts:308–327` |
| 3 | `employeeController.updateEmployee` -> `dbEmployeeRepository.update` | Ubah data & `jabatan` karyawan (`PUT /api/employees/:id`) | Non-SVP dilarang edit/promosi ke SVP | **Gap:** `users.jabatan` diperbarui di DB tanpa ikut mengubah `users.role` (mengunci akun terkait) | `employeeService.ts:160–209`, `dbEmployeeRepository.ts:227–242` |

# Chapter 4: Endpoint Access Control & IDOR/BOLA Review {#ch-42}

<div class="source-trace">Primary Source: docs/technical-documentation/42-ENDPOINT-ACCESS-CONTROL-SECURITY-REVIEW.md</div>

> [!NOTE]
> **Editorial Note (`XDOC-03`):** Section 2.1 of source `42` mentions `163 route internal kanonik` and diagram `42:14` shows `Order (38)`; the full inventory table in `42` and Chapter 32 confirms **166** internal/health endpoints + **17** public = **183** canonical (**205** total with 22 alias mounts).


## 1. Batas Keamanan API Internal & Alur Akses Dokumen (Mermaid)

### 1.1 Internal API Security Boundary
<!-- DIAGRAM: D-42-01 | Internal API Security Boundary (Source: 42-ENDPOINT-ACCESS-CONTROL-SECURITY-REVIEW.md) -->


### 1.2 Document Access Security Flow
<!-- DIAGRAM: D-42-02 | Document Access Security Flow (Source: 42-ENDPOINT-ACCESS-CONTROL-SECURITY-REVIEW.md) -->


---

## 2. Audit Cakupan Middleware & Klasifikasi Jalur Tanpa `requirePermission`

Sebanyak **163 *route* internal kanonik** (+ **5** mount alias `/api/audit/*`) beroperasi di luar namespace publik:

| Kelompok Cakupan Middleware | Jumlah Kanonik | Endpoint yang Termasuk | Evaluasi Penegakan Aktual |
|---|---:|---|---|
| **Tanpa Auth Route *(Memang Publik/Infra/Tiket)*** | **8** | `/api/health`, `/health/live`, `/health/ready` (`3`); `POST /api/auth/login` (`1`); `GET /api/documents/:id/preview` & `/download` (`2`); `GET /api/estimation/templates` & `/:id` (`2`). | **Health & Login:** *Public by design* (health sengaja bebas `apiRateLimiter`).<br>**Document preview/download:** Dijaga alternatif via `resolveDocumentUser` (JWT atau `?ticket=`) + `authorizeAccess`.<br>**Estimation GET (`authenticateToken`):** **Potential authorization gap** — *endpoint* dapat dibaca secara anonim tanpa login. |
| **Hanya `requireAuth` *(Tanpa `requireRoles` & `requirePermission`)*** | **29** | `auth/me`, `auth/change-password` (`2`); `GET /permissions` (`1`); `audit-logs POST` + `3` *route `405`* (`4`); `GET /order-corrections` & `/:id` (`2`); `GET` *read-only* `pricing` (`5`), `services` (`2`), `payment-methods` (`2`), `wilayah` (`3`), `samsat/offices` (`1`); `POST /documents/upload`, `GET /order/:no`, `GET /invoice/:id`, `POST /:id/ticket`, `GET /:id`, `PATCH /:id/link-order`, `DELETE /:id` (`7`). | **Self-service / Lookup / Immutable:** `auth/*`, `DELETE/clear audit-logs` (`405`), & `GET` master data merupakan bacaan/aksi internal yang disengaja (`GET /permissions` membuka matriks ke seluruh staf).<br>**Gap Teridentifikasi:**<br>1. `PATCH /api/documents/:id/link-order` & `POST /api/documents/upload`: **Tidak ada cek peran maupun kepemilikan order**.<br>2. `GET /api/order-corrections*`: **Terbuka ke seluruh peran** (termasuk `messenger`).<br>3. `POST /api/audit-logs`: Identitas aktor dikunci ke `req.user`, tetapi **semua peran bebas menulis entri log**. |
| **`requireAuth` + `requireUserSelfOrAdmin`** | **1** | `GET /api/users/:id` | **Confirmed authorization control** (`self`, `administrator`, atau `admin` berizin `manajemen-pengguna`). |
| **`requireAuth` + `requireStageAuthority`** | **3** | `POST /api/orders/:orderNo/verify`, `/advance`, `/rollback` | **Confirmed authorization control** *(kecuali celah bypass `req.body.targetStep` pada `/rollback` dan fallback `currentKey === null`)*. |
| **`requireAuth` + `requireRoles` *(Tanpa `requirePermission`)*** | **27** | Write `pricing` (`10`), `services` (`2`), `samsat/offices` (`3`), `estimation` (`3`); `notifications` (`4`); `permissions PUT/reset` (`2`); `GET /audit-logs` (`1`); `POST /order-corrections/:id/review` (`1`); `GET /employees/operational-lookup` (`1`). *(Catatan tambahan: di Order, `verify-cost` & `approve-documents` memakai `order-tracking: manage` bukan `stage5_verifikasiUlang`.)* | **Privilege/RBAC Bypass terhadap Matriks Dinamis:** Jika SVP menonaktifkan izin modul `master-*` atau `audit-log` untuk `admin` di `AccessManagement`, API tulis Master Data, Estimasi, dan baca Audit Log **tetap mengizinkan `admin`** selama rolenya memenuhi `requireRoles`. |
| **Penuh (`requireAuth` + `requireRoles` + `requirePermission`)** | **98** | Order (`36` route selain `verify`/`advance`/`rollback`), Finance (`32`, termasuk `2` route `410`), Users (`10` selain `GET /:id`), Employees (`6` selain `operational-lookup`), Payment Methods write (`4`), Messenger (`10`). | **Confirmed authorization control** *(total 166 internal/health kanonik: `8 + 29 + 1 + 3 + 27 + 98 = 166`; ditambah `17` Public = **183** kanonik)*. |

---

## 3. Tinjauan Akses Tingkat Objek (*Static IDOR / BOLA Pattern Review*)

### 3.1 `Document` (`documentController.ts`, `documentService.ts`, `documentTicketService.ts`, `localDiskDocumentStorage.ts`)
- **Kontrol Terkonfirmasi (`Confirmed security control`):**
  - *Path traversal* diblokir ketat di `localDiskDocumentStorage.ts:33–56` (tolak `..`, `/`, `\`, `\0`, cek `resolvedPath.startsWith(uploadDir + path.sep)`), nama simpanan pakai UUID, ekstensi terbatas `.pdf/.jpg/.jpeg/.png/.webp`.
  - `DocumentTicketService.validateTicket` (`L82–133`) memvalidasi entropi `tkt_<64 hex>`, `expiresAt`, `maxUses` (`30` preview, `1` download), `entry.documentId === documentId`, dan `operation`.
  - `DELETE /api/documents/:id` (`documentService.ts:272–278`) membatasi hapus ke `administrator`, `admin`, atau `doc.uploadedById === uid`.
- **Celah Akses Objek (`Potential access-control gap`):**
  1. **`PATCH /api/documents/:id/link-order` (`documentRoutes.ts:81`, `documentService.ts:409–521`):** Tidak memeriksa peran atau kepemilikan sama sekali (`user` hanya dicatat ke audit log `L494`). Siapa pun yang login (termasuk `messenger` / `finance`) dapat memindahkan dokumen ke order lain dan mereset status `documentApproval` (Stage 5 & Stage 6) pada kedua order (`L455–491`).
  2. **`POST /api/documents/upload` (`documentRoutes.ts:46–66`, `documentService.ts:42–160`):** Tidak memeriksa otorisasi terhadap `orderNo` atau `invoiceId` tujuan; unggahan yang menautkan `orderNo` otomatis mereset flag `documentApproval` pada order tersebut (`L101–111`).
  3. **`GET /api/documents/order/:orderNo` (`documentService.ts:218–244`):** Untuk `messenger`, `if (!isUnassigned && !matches) throw 403` — karena `!isUnassigned` lolos bila kurir *pickup/delivery* belum terisi, seorang `messenger` dapat membaca daftar dokumen milik order yang belum ditugaskan sekalipun bukan di *open pool*, dan pengecekan ini tidak memeriksa `samsatMessengerId` / `samsatPickupMessengerId` serta lolos bila `!order`.
  4. **`createAccessTicket` (`documentController.ts:113–132`) vs `authorizeAccess` (`documentService.ts:324–407`):** `createAccessTicket` mengabaikan `samsatMessengerId` & `samsatPickupMessengerId` dan jatuh ke pencocokan nama string persis (`ordMessenger === uName`); selain itu `resolveDocumentUser` (`documentController.ts:37–51`) memercayai data pengguna di tiket memori tanpa mengecek ulang `users.status === "Aktif"` di DB saat `preview`/`download`, sedangkan `GET /documents/invoice/:invoiceId` mengizinkan `admin` membaca metadata meski `authorizeAccess` menolak dokumen *invoice-only* bagi `admin`.

### 3.2 `Order` & `Task` (`orderService.ts`, `messengerController.ts`, `messengerService.ts`)
- **Kontrol Terkonfirmasi (`Confirmed security control`):**
  - `assertMessengerOwnership` (`orderService.ts:263–357`) menegakkan isolasi kurir secara ketat berdasarkan ID kanonik (`samsatMessengerId`, `assignedMessengerId`, `deliveryMessengerId`, `samsatPickupMessengerId`, dan `taskAcceptance`) pada seluruh aksi mutasi `PUT /orders/:orderNo`, `decline`, `updateMessengerTaskStatus`, `samsat/*`, `pickup/*`, `delivery/*`, dan `samsat-pickup/*` (tolak tugas milik kurir lain maupun pool yang belum diklaim).
  - `GET /api/messenger/my-tasks` (`messengerService.ts:1180–1254`) & `GET /api/messenger/tasks/:orderNo` (`messengerController.ts:107–160`) menyaring tegas kurir memakai `employeeId` dan menyembunyikan `biayaJasa`.
- **Celah Akses Objek (`Potential access-control gap`):**
  1. **`GET /api/orders/:orderNo/cost-revisions` (`orderRoutes.ts:96–102`, `orderService.ts:2052–2058`):** Route membuka akses bagi `messenger`, namun tidak memanggil `assertMessengerOwnership`. Kurir mana pun dapat membaca riwayat revisi biaya pada sembarang `orderNo`.
  2. **`GET /api/messenger/history` (`messengerService.ts:290–297`):** Controller menetapkan filter `employeeId` dan `messenger` sekaligus, lalu `getMessengerTaskHistory` menguji `OR` dengan `t.messenger.toLowerCase().includes(target)`. Jika nama kurir merupakan *substring* dari nama kurir lain, riwayat tugas dan ringkasan reimbursement kurir lain ikut terbuka.
  3. **Inkonsistensi `assertMessengerTaskAcceptanceValid`:** Aksi `samsat/*` dan `updateMessengerTaskStatus` wajib melalui verifikasi penerimaan tugas (`ACCEPTED`), sementara `PUT /orders/:orderNo`, `pickup/*`, `delivery/*`, dan `samsat-pickup/*` mengizinkan kurir tertugaskan yang berstatus `PENDING` langsung memutasi progres tanpa `/accept`.

### 3.3 `Reimbursement`, `Invoice`, `Payment`, `KasMessenger`, `KasKantor` & `User`
- **`Reimbursement` (`messengerService.ts:443–449`):** Identitas pengaju dikunci paksa ke `authMessenger` (**Confirmed**), namun saat menyertakan `orderNo`, backend hanya mengecek keberadaan order tersebut dan **tidak** memverifikasi bahwa kurir memang ditugaskan pada order tersebut (**Potential gap**).
- **`Invoice` & `Payment` (`invoicePaymentVerificationService.ts:254–323`, `financeService.ts:231–260, 584–622, 1464–1477, 1753–1765`):** Relasi `payment.invoice_no` & `order_no` divalidasi ketat dan `recordPayment` + `verifyInvoicePaymentAtomic` menegakkan `IDEMPOTENCY_USER_MISMATCH`. Namun `payoutCashback` dan `completeCashback` **tidak** memeriksa kepemilikan `user_id` atas `idempotency_keys` saat *replay* (**Potential gap**).
- **`KasMessenger` (`financeService.ts:2583–2621`):** Kurir dibatasi ketat ke `ownMessengerId` lewat `resolveAuthenticatedMessenger`, dan kueri ID kurir lain menghasilkan `403 FORBIDDEN_COURIER_ACCESS` (**Confirmed**).
- **`KasKantor` (`financeService.ts:1029–1034, 1113–1208`):** `addKasKantor` membatasi `MODAL_AWAL` agar hanya dibuat oleh `administrator` (karena `admin` terblokir di route), tetapi **`updateKasKantor` tidak melindungi baris `MODAL_AWAL` (`id === 1`) maupun melarang perubahan `kategori` menjadi `MODAL_AWAL` oleh `finance`** (**Potential gap**).
- **`User` (`auth.ts:requireUserSelfOrAdmin`, `userService.ts`):** Kontrol akses diri sendiri, isolasi akun SVP, dan anti-hapus akun sendiri di `deleteUser` bekerja dengan baik (**Confirmed**), kecuali pada `PermanentErasureService` (`L181` gagal karena `Number("usr-id") === NaN`) dan *mass-assignment* `updateUser` (`SEC-06`).

---

## 4. Trace Tables: Object-Level Access Control & Document Access (F & G)

### F. Object-Level Access Control
| Resource | Endpoint / Handler | Resource Identifier | Ownership / Access Check | Enforcement | Confidence |
|---|---|---|---|---|---|
| `Order Task` | `POST /orders/:orderNo/(samsat\|pickup\|delivery)/*` (`orderService.ts`) | `:orderNo` + peran `messenger` | `assertMessengerOwnership` memeriksa `employeeId` pada 4 field tugas + `taskAcceptance` | **Confirmed security control** *(minor: pickup/delivery tanpa cek `PENDING` accept)* | **Confirmed** |
| `Order History` | `GET /messenger/history` (`messengerService.ts:290`) | `employeeId` & `messenger` query | Kondisi `employeeId === id OR name.includes(target)` | **Potential access-control gap** (*substring name match*) | **Confirmed** |
| `Order Cost Revisions` | `GET /orders/:orderNo/cost-revisions` | `:orderNo` | Hanya `requireRoles(... "messenger")` + `requirePermission("messenger-task", "view")`, tanpa cek penugasan | **Potential access-control gap** | **Confirmed** |
| `Document` | `PATCH /documents/:id/link-order` & `POST /upload` | `:id` & `orderNo` / `invoiceId` | Hanya `requireAuth` + cek eksistensi order/invoice (tanpa cek peran atau kepemilikan order) | **Potential access-control gap** *(bisa reset `documentApproval`)* | **Confirmed** |
| `KasMessenger` | `GET /finance/kas-messenger` (`financeService.ts:2598`) | Query `messengerId` | Role `messenger` dikunci ke `ownMessengerId`; akses ID lain -> `403 FORBIDDEN_COURIER_ACCESS` | **Confirmed security control** | **Confirmed** |
| `KasKantor` | `PUT /finance/kas-kantor/:id` (`financeService.ts:1113`) | `:id` | Memeriksa `SYSTEM_ENTRY_PROTECTED` untuk jurnal sistem, **tanpa** proteksi `MODAL_AWAL`/`id === 1` dari editan `finance` | **Potential access-control gap** | **Confirmed** |
| `User` | `GET /api/users/:id` (`requireUserSelfOrAdmin`) | `:id` (`usr-<n>` / angka) | `self` (`authNumericId === targetNumericId`), `administrator`, atau `admin` berizin `manajemen-pengguna` | **Confirmed security control** | **Confirmed** |

### G. Document Access (`POST /ticket` -> `GET /preview` & `/download`)
| Step | Component | Access Boundary | Validation | Storage / Ticket | Source |
|---:|---|---|---|---|---|
| 1 | `POST /api/documents/upload` | `requireAuth` + `uploadRateLimiter` (30/m) | `validateUploadedDocument` (*magic bytes* PDF/JPG/PNG/WEBP, anti *double-ext* & XSS header 1KB) | Disimpan dengan nama UUID di `CONFIG.UPLOAD_DIR`; order approval ter-reset | `documentRoutes.ts:46`, `fileValidation.ts:419` |
| 2 | `POST /api/documents/:id/ticket` | `requireAuth` + cek peran (`createAccessTicket`) | `administrator`/`finance` penuh; `admin` jika ber-`orderNo` atau pengunggah; `messenger` jika pickup/delivery cocok | Terbit `tkt_<64 hex>` in-memory (`TTL 60s`, preview 30x, download 1x) | `documentController.ts:56–160`, `documentTicketService.ts:49` |
| 3 | `GET /api/documents/:id/preview` / `/download` | Tanpa middleware; cek `JWT` **atau** `?ticket=` | `validateTicket` (`docId` + `operation`) -> `authorizeAccess` *(tanpa re-check status DB `users` untuk jalur tiket)* | `localDiskDocumentStorage.getFilePath` (`startsWith uploadDir`) -> stream + `CSP` ketat | `documentController.ts:27–51`, `localDiskDocumentStorage.ts:33` |

# Chapter 5: Public Customer API Security Boundary {#ch-43}

<div class="source-trace">Primary Source: docs/technical-documentation/43-PUBLIC-API-SECURITY-BOUNDARY.md</div>


## 1. Arsitektur Namespace Publik & Perbandingan Internal vs Publik

Router publik (`publicRouter`, 17 *endpoint*) dipasang di **dua jalur** secara bersamaan pada `server/src/app.ts#L165-L166`: `/api/v1/public` (kanonik) dan `/api/public` (alias). **Tidak ada satu pun *endpoint* publik ini yang dipanggil oleh kode Frontend SPA internal `src/`.**

### Diagram Boundary Keamanan API Publik (Mermaid)
<!-- DIAGRAM: D-43-01 | Diagram Boundary Keamanan API Publik (Mermaid) (Source: 43-PUBLIC-API-SECURITY-BOUNDARY.md) -->


### Perbandingan Kontrol Keamanan: Internal vs Publik
| Aspek Keamanan | Domain Internal (`/api/*`) | Domain Publik (`/api/v1/public/*` & `/api/public/*`) |
|---|---|---|
| **Signing Secret & Algoritma JWT** | HS256 memakai `CONFIG.JWT_SECRET`, masa berlaku `86400s` (tanpa `iss`/`aud`/`jti`). | HS256 memakai **`CONFIG.JWT_SECRET` yang sama**, masa berlaku `86400s` (`role: "customer"`, `userId: "CA-xxxx"`). |
| **Autentikasi API Key** | Tidak ada. | **Tidak ada** (`X-Public-Api-Key` di `openapi.yaml` hanyalah artefak dokumentasi usang; tidak ada di kode maupun CORS). |
| **Validasi Status Akun per Request** | `requireAuth` mengkueri `users.status === "Aktif"` dan menyinkronkan peran pada setiap *request* (**Fail-closed**). | `extractCustomerAuth` (`L1598–1609`) hanya memverifikasi JWT dan `role === "customer"`. **Tidak pernah memeriksa `customer_accounts.status_akun` pada permintaan lanjutan** (meski login memeriksa `AKTIF`). |
| **Hashing & Rehash Password** | PBKDF2-SHA512 `600k` iterasi; *auto-upgrade* hash lama (`needsRehash`) saat login; minimal ganti sandi 8 char. | PBKDF2-SHA512 `600k` iterasi; **tidak ada `needsRehash`** saat login; registrasi & ganti sandi mengizinkan **6 karakter**; tidak menerbitkan token baru / cabut token lama saat ganti sandi. |
| **Rate Limiter Reset & Audit** | Login sukses memanggil `loginRateLimiter.reset(ip)` dan menulis `audit_logs`. | Login/register sukses **tidak** me-reset `loginRateLimiter` dan tidak menulis ke `audit_logs`; endpoint `PUT /customer/password` tidak memakai `loginRateLimiter`. |

---

## 2. Temuan Kritis pada Boundary Pelanggan & Kepemilikan Sumber Daya

### 2.1 *Account Hijacking* / Duplikasi Akun pada `POST /api/v1/public/auth/register` (`L1759–1923`)
- Di skema `server/src/database/schema.ts#L321-L335`, `customer_accounts.customer_id` **tidak** memiliki `UNIQUE` *constraint* (`idx_cust_accounts_cust` hanya indeks biasa).
- Saat registrasi, `publicController.ts:1790–1793` hanya mengecek keunikan `email` di `customer_accounts`. Kemudian di `L1799–1839`, ia mencari `customers` dengan `REPLACE(REPLACE(nomor_wa, ' ', ''), '-', '') = ? OR LOWER(email) = LOWER(?) LIMIT 1`, **tanpa OTP maupun pengecekan apakah pelanggan tersebut sudah punya akun**.
- Jika ditemukan baris `customers`, handler **langsung menimpa data pelanggan** (`nama_lengkap`, `email`, alamat), menyisipkan baris `customer_accounts` baru yang tertaut ke `customer_id` lama, mengklaim order ber-`nomor_hp` sama (`L1892–1896`), dan menerbitkan JWT yang membuka seluruh riwayat order dan kendaraan pelanggan asli.

### 2.2 *Horizontal IDOR* via Nama & HP di `GET /api/v1/public/customer/orders` (`L2282–2383`)
- Kueri pencocokan order pelanggan pada `publicController.ts:2293–2303`:
  ```sql
  WHERE customer_id = ?
     OR REPLACE(REPLACE(nomor_hp, ' ', ''), '-', '') = ?
     OR LOWER(customer) = LOWER(?)
  ```
- Handler pembaruan profil `PUT /api/v1/public/customer/me` (`updatePublicCustomerMe`, `L1953–2085`) memperbolehkan pelanggan mengubah `fullName` (`customers.nama_lengkap`, minimal 3 huruf) dan `phone` (`customers.nomor_wa`, regex `^08\d{7,13}$`) **tanpa batasan keunikan maupun verifikasi**.
- Akibatnya, siapa pun yang memiliki akun pelanggan dapat menyetel `fullName` atau `phone` menyerupai pelanggan lain untuk membaca rincian pesanan, `noInvoice`, rincian tagihan/pembayaran, `samsatProcesses`, dan metadata dokumen (`id`, `name`, `documentType`, `mimeType`, `sizeBytes`) milik orang lain lewat `GET /customer/orders`. *(Catatan tambahan: `normalizePhoneIndonesia` menormalisasi `+62`/`62` ke `0`, sedangkan SQL `REPLACE` hanya membuang spasi dan tanda hubung `-`.)*

### 2.3 *Unauthenticated `customerId` Spoofing* & Timpa Data Kendaraan pada `POST /api/v1/public/orders` (`L727–772`)
- Bila klien tidak menyertakan JWT `customer` yang valid, baris `L739–742` memercayai `rawBody.customerId` dari payload HTTP tanpa autentikasi apa pun (`SELECT id FROM customers WHERE id = ?`).
- Pengirim anonim yang mencantumkan `customerId` milik pelanggan lain mengaitkan order baru ke akun korban (`L764–770`) **dan** memanggil `upsertVehicleForCustomer` (`L751–762`) — yang jika `nopol` cocok milik `customerId` tersebut (`L1538–1562`), menimpa kolom `r4_r2`, `merk`, `model`, `tahun_pembuatan`, `warna`, dan `nama_pemilik_stnk` pada tabel `vehicles`.

### 2.4 Kepemilikan Kendaraan & *Concurrency* ID Sekuensial
- `vehicles.nopol` bersifat `UNIQUE` secara global (`schema.ts:340`). `POST /customer/vehicles` mengembalikan `409 VEHICLE_EXISTS` bila `nopol` terikat ke `customer_id` lain (berfungsi sebagai *nopol existence oracle* lintas akun).
- `DELETE /customer/vehicles/:vehicleId` (`L2254–2266`) menegakkan pemeriksaan `existing.customer_id === cust.customer_id` (`403 FORBIDDEN`) dan men-*null*-kan `orders.vehicle_id` di dalam transaksi.
- Pembuatan ID berurutan (`VEH-XXXX`, `CUST-XXXX`, `CA-XXXX`) pada `upsertPublicCustomerVehicle` berjalan tanpa pembungkus transaksi sehingga rentan bentrok PK saat permintaan konkuren.

---

## 3. Batasan *Masking* Tracking Publik, Upload File, Rate Limiting, & Infrastruktur HTTP

### 3.1 *Data Exposure* & *Masking* pada Tracking Publik
- `GET /api/v1/public/orders/tracking?nopol=...` (`L1144–1222`): Mengembalikan `200` dengan `data: []` bila tidak ditemukan; menyembunyikan nama pelanggan, nomor HP, email, alamat, catatan, biaya, & dokumen, namun **mengungkapkan `orderNo`** bagi siapa saja yang memasukkan nomor polisi kendaraan.
- `GET /api/v1/public/orders/:orderNo/tracking?nopol=...` (`L1230–1314`): Menerapkan pertahanan anti-enumerasi PUB-02 (mengembalikan `404 ORDER_NOT_FOUND` yang identik bila `orderNo` tidak ada atau `nopol` tidak cocok) serta menyembunyikan PII pribadi dan daftar dokumen (`includeDocuments: false`). Namun demikian, karena `nopol` bersifat publik fisik dan `orderNo` dapat diperoleh dari `/orders/tracking?nopol=`, pihak ketiga tetap bisa membaca `noInvoice`, `biayaJasa`, `biayaAntarJemput`, `totalBiaya`, `dibayar`, `sisa`, serta catatan kendala operasional (`kendalaCatatan`, `catatanKendala`). Selain itu, respons JSON tetap menyertakan `currentStep` & `currentStageName` internal di sebelah `publicStageName`.

### 3.2 Keamanan Upload Biner & Celah Penanganan `MulterError`
- **Bug `500` pada `publicRoutes.ts:80`:** Berbeda dari `documentRoutes.ts`, `upload.array("files", 12)` (`limits: { fileSize: CONFIG.MAX_FILE_SIZE_BYTES || 10MB, files: 12 }`) di `publicRoutes.ts` tidak dibungkus *error callback*. Karena `MulterError` tidak mempunyai `statusCode`/`status`, pelanggaran ukuran atau jumlah file (>12) jatuh ke `errorHandler.ts:45` dan dikembalikan sebagai **HTTP `500`** (`INTERNAL_SERVER_ERROR` di `production`).
- **Validasi Biner (`fileValidation.ts`):** Menerima hanya **PDF, JPEG, PNG, WebP** dengan pengecekan *magic bytes*, anti ekstensi ganda berbahaya (`39` ekstensi blokir di `L47–54`), anti *executable/archive signatures* (`MZ`, `ELF`, `Mach-O`, `PK`, `Rar!`, `#!`), dan sanitasi nama file. **Catatan keterbatasan:** Pemindaian skrip PDF (`validatePdfStructure`, `L89–94`) hanya mengecek `<script`, `<?php`, `<html`, `<svg` pada **1024 byte pertama**, tanpa mendeteksi `/JavaScript`, `/JS`, `/OpenAction`, `/AA`, atau `/Launch` di badan dokumen PDF. Dokumen publik diunggah menggunakan `publicSystemUser` (`usr-public-web`, `rawBody.email` tanpa validasi masuk ke field email konteks user) dan hanya dapat diakses lewat rute internal terautentikasi `/api/documents/:id/preview`.

### 3.3 Rate Limiting, `TRUST_PROXY`, CORS, & Log/Error Sanitasi
- **Ketergantungan `TRUST_PROXY` (`env.ts:333`, `app.ts:52–56`, `rateLimiter.ts:18–31`):** Produksi men-*default*-kan `TRUST_PROXY = "false"`. Jika server berada di belakang Nginx/Caddy dengan setting ini, seluruh pengguna internet berbagi satu IP proxy (`req.ip`) di `rateLimiter` (*collateral DoS*). Sebaliknya, menyetel `"true"` tanpa reverse proxy yang membersihkan `X-Forwarded-For` memungkinkan klien memalsukan IP untuk melewati rate limiter.
- **Pertumbuhan Memori `rateLimiter.ts:40–66`:** `Map<string, RateLimitRecord>` tidak memiliki batas jumlah kunci (*max entries* / *LRU eviction*) dan dibersihkan setiap `Math.max(60000, windowMs)` (15 menit untuk limiter umum), serta `X-RateLimit-Remaining` dihitung satu langkah sebelum timestamp dicatat (*off-by-one*).
- **Penolakan CORS (`app.ts:71`) & Log (`logger.ts:11–67`):** Penolakan origin CORS melempar `Error` polos tanpa `statusCode` sehingga dibalas **`500 INTERNAL_SERVER_ERROR`** alih-alih `403`. `sanitizeUrlForLogging` hanya me-redact parameter query *lowercase* (`ticket`, `token`, `password`, `secret`, `key`, `authorization` — parameter huruf besar `Token` atau `nopol` tidak di-redact), sedangkan header `x-request-id` disalin mentah ke log dan header respons tanpa validasi karakter/panjang. `securityHeaders.ts` tidak menyetel `Content-Security-Policy` global untuk aplikasi SPA (CSP hanya dipasang pada stream preview/download dokumen).

---

## 4. Trace Table: Public API Access (E)

| Step | Component | Actor | Access Mechanism | Validation | Source |
|---:|---|---|---|---|---|
| 1 | `app.ts` + `publicRoutes.ts` | Klien Anonim / Pelanggan Web | `/api/v1/public/*` atau alias `/api/public/*` | `apiRateLimiter` (3000/15m) + `publicGeneralRateLimiter` (300/15m) + limiter spesifik endpoint | `app.ts:165–166`, `publicRoutes.ts:63–101` |
| 2 | `publicController.registerPublicCustomer` / `loginPublicCustomer` | Pelanggan Baru / Eksisting | `POST /auth/register` & `POST /auth/login` | `loginRateLimiter` (10/1m); PBKDF2-SHA512 (`register` menimpa profil `customers` & duplikasi `customer_accounts` bila nomor WA cocok tanpa OTP!) | `publicController.ts:1704–1923`, `schema.ts:321` |
| 3 | `publicController.createPublicOrder` | Anonim atau Pelanggan (`Bearer`) | `POST /orders` (`multipart/form-data` maks. 12 files) | Hitung harga penuh di server; validasi biner `fileValidation.ts`; **gap:** tanpa JWT memercayai `rawBody.customerId` & timpa `vehicles`; `MulterError` -> `500` | `publicController.ts:330–878`, `publicRoutes.ts:80` |
| 4 | `publicController.extractCustomerAuth` | Pelanggan Web (`CA-xxxx`) | `GET/PUT /customer/me`, `GET /customer/orders`, `/vehicles*` | Verifikasi JWT HS256 + `role === "customer"` (**tanpa** cek `status_akun` DB); `/customer/orders` mencocokkan `LOWER(customer)` & `nomor_hp` | `publicController.ts:1598–1609, 2293–2303` |
| 5 | `publicController.trackOrderByNopol` & `getPublicOrderDetailTracking` | Publik Anonim | `GET /orders/tracking?nopol=` & `/:orderNo/tracking?nopol=` | `publicTrackingRateLimiter` (60/1m); PUB-02 *generic 404*; mask PII & dokumen; masih ekspos `orderNo`, `noInvoice`, nominal biaya, & `currentStep` | `publicController.ts:1144–1314` |

# Chapter 6: Security Findings & Discrepancies Catalog (SEC-01–SEC-24) {#ch-44}

<div class="source-trace">Primary Source: docs/technical-documentation/44-SECURITY-FINDINGS-DISCREPANCIES.md</div>


## 1. Ringkasan Matriks Temuan Keamanan (24 Temuan)

| ID | Finding | Domain | Classification | Confidence | Source Evidence | Potential Impact |
|---|---|---|---|---|---|---|
| **SEC-01** | Stage 6 Supervisi Rollback Bypass via `req.body.targetStep` | Authorization / Orders | **High** | **Confirmed** | `auth.ts:322–339`, `validation.ts:215–292`, `orderService.ts:2358–2425` | `admin` dapat melewati kunci SVP Stage 6 dan mencabut `stage6Approved` pada order Stage 7/8. |
| **SEC-02** | Duplikasi / Pengambilalihan Akun Pelanggan saat `POST /public/auth/register` | Public API / Authentication | **High** | **Confirmed** | `publicController.ts:1759–1923`, `schema.ts:321–335` | Pendaftar anonim berbekal nomor WA pelanggan lama dapat menimpa profil `customers`, membuat akun kedua, & mengakses order/kendaraan korban. |
| **SEC-03** | Horizontal IDOR `LOWER(customer)` & `nomor_hp` di `GET /public/customer/orders` | Public API / Object-Level Access | **High** | **Confirmed** | `publicController.ts:1953–2085, 2293–2303` | Pelanggan yang mengubah `fullName`/`phone` via `PUT /customer/me` berpotensi membaca order, invoice, & metadata dokumen milik pelanggan lain. |
| **SEC-04** | *Unauthenticated* `customerId` Spoofing & Overwrite Kendaraan pada `POST /public/orders` | Public API / Object-Level Access | **High** | **Confirmed** | `publicController.ts:727–772, 1508–1562` | Klien tanpa token yang mengirim `customerId` korban dapat mengaitkan order baru & menimpa data kendaraan korban. |
| **SEC-05** | `PATCH /documents/:id/link-order` & `POST /documents/upload` Tanpa Otorisasi Order | Documents / Middleware Coverage | **High** | **Confirmed** | `documentRoutes.ts:46–66, 81`, `documentService.ts:42–160, 409–521` | Staf apa pun (termasuk `messenger`/`finance`) dapat menautkan dokumen ke sembarang `orderNo` & mereset `documentApproval` Stage 5/6. |
| **SEC-06** | Mass-Assignment `role`, `employee_id`, & Profil di `userService.updateUser` | Users / Privilege Escalation | **High** | **Confirmed** | `userController.ts:148`, `userService.ts:99–118`, `dbUserRepository.ts:308–327`, `validation.ts:666–714` | `admin` dapat mengubah `role` ke `"admin"` atau mengaitkan `employee_id` kurir lain pada akun staf. |
| **SEC-07** | Koersi `NODE_ENV` Menetralkan Guard Produksi `validateEnv` | Configuration | **High** | **Confirmed** | `env.ts:210–217, 308–316, 351` | Nilai `NODE_ENV` salah ketik (mis. `"staging"`) berubah ke `"development"`, melewati validasi `JWT_SECRET` & `CORS_ORIGIN`. |
| **SEC-08** | Tidak Ada Revokasi JWT (`token_version`/`jti`/Logout) & Tidak Ada Cek `status_akun` Pelanggan | Token Lifecycle | **Medium** | **Confirmed** | `crypto.ts`, `authService.ts:182–282`, `publicController.ts:1598–1609`, `schema.ts:278–335` | JWT lama tetap berlaku 24 jam pasca logout/ganti sandi/reset; akun pelanggan nonaktif tetap bisa mengakses `/customer/*`. |
| **SEC-09** | Master Data & Estimation Write Tanpa `requirePermission` + `GET /estimation/templates*` Anonim | RBAC / Middleware Coverage | **Medium** | **Confirmed** | `pricingRoutes.ts`, `serviceRoutes.ts`, `wilayahRoutes.ts`, `estimationRoutes.ts:19–41` | Pencabutan izin `master-*` di UI tetap mengizinkan `admin` memanggil API tulis; konfigurasi estimasi terbaca tanpa login. |
| **SEC-10** | Rusaknya Blocker *Self-Deletion* (`NaN`) & *Last-Administrator* di `PermanentErasureService` | Privilege Escalation / Users | **Medium** | **Confirmed** | `permanentErasureService.ts:181, 198–203, 843` | `Number("usr-<id>")` menjadi `NaN`; SVP berpotensi menghapus dirinya sendiri atau SVP terakhir selama masih ada `ADMIN`. |
| **SEC-11** | Desinkronisasi `users.jabatan` vs `users.role` Saat Update Karyawan & Typo `"CLILEN"` | Authorization / HR Sync | **Medium** | **Confirmed** | `dbEmployeeRepository.ts:227–242`, `employeeService.ts:47, 172`, `validation.ts:690` | Edit `jabatan` karyawan tidak mengubah `users.role` sehingga mengunci akun terkait; `"CLILEN"` memicu `500`/lockout. |
| **SEC-12** | Endpoint Tanpa Batasan Peran/Ownership (`order-corrections`, `cost-revisions` Kurir, `POST /audit-logs`, `GET /permissions`) | Middleware Coverage / Object Access | **Medium** | **Confirmed** | `orderCorrectionRoutes.ts:16–23`, `orderRoutes.ts:96–102`, `auditRoutes.ts:21–25`, `permissionRoutes.ts:17` | Sembarang staf/kurir dapat membaca koreksi order, histori biaya order lain, matriks izin, atau menulis payload audit log bebas. |
| **SEC-13** | Celah Akses `GET /documents/order/:orderNo`, Inkonsistensi Tiket & Tidak Ada DB Check di Streaming | Documents / Object-Level Access | **Medium** | **Confirmed** | `documentService.ts:218–244, 348–395`, `documentController.ts:37–51, 113–132` | Kurir dapat membaca daftar dokumen order *unassigned*; `createAccessTicket` mengabaikan kurir Samsat & fallback nama; tiket tak cek DB aktif. |
| **SEC-14** | Substring Name Leak di Riwayat Kurir, `createReimbursement` `orderNo`, & Cek `PENDING` Kurir | Messenger / Object-Level Access | **Medium** | **Confirmed** | `messengerService.ts:290–297, 443–449`, `orderService.ts` (`PUT`, `pickup/*`, `delivery/*`) | Pencocokan `|| .includes()` membocorkan riwayat kurir lain; kurir bisa ajukan reimbursement pada `orderNo` bukan miliknya atau mutasi tugas `PENDING`. |
| **SEC-15** | Proteksi `MODAL_AWAL` di `updateKasKantor`, Idempotency Cashback, & Konflik Void `orderCorrectionService` | Finance / Privilege Separation | **Medium** | **Confirmed** | `financeService.ts:1029, 1113–1208, 1464, 1753`, `orderCorrectionService.ts:133–219` | `finance` dapat mengedit baris `MODAL_AWAL` (`id === 1`); `payoutCashback` tak cek `user_id` saat replay; approval koreksi `admin` gagal `403` saat void payment. |
| **SEC-16** | Eksposur Invoice, Saldo, Kendala, & Raw `currentStep` via `nopol` Publik | Public API / Data Exposure | **Medium** | **Confirmed** | `publicController.ts:1144–1314, 2353` | Plat nomor publik cukup untuk mengambil `orderNo`, lalu `noInvoice`, nominal biaya/sisa, catatan kendala, dan *step* internal. |
| **SEC-17** | Token di `localStorage` Tanpa CSP Global, Kunci Ganda `sun89_auth_token`, & Logout Incomplete | Frontend / Token Lifecycle | **Medium** | **Confirmed** | `App.tsx:423–442`, `permissionStore.ts:646–719`, `securityHeaders.ts`, `auditLog.ts`, `notificationSettingsStore.ts` | Risiko XSS token; `sun89_auth_token`, `auditLog`, & `notificationSettingsStore` tertinggal saat logout; tanpa sinkronisasi antar-tab. |
| **SEC-18** | Dependensi `TRUST_PROXY`, Rate Limiter Map Tanpa Batas, & `MulterError`/CORS Mengembalikan `500` | Configuration / Infra | **Medium** | **Confirmed** | `env.ts:333`, `app.ts:52–77`, `rateLimiter.ts:40–96`, `publicRoutes.ts:80` | Salah set `TRUST_PROXY` melumpuhkan rate limit per IP; `Map` tumbuh tanpa eviction; `MulterError` publik & CORS error dibalas `500`. |
| **SEC-19** | Pemindaian Skrip PDF Terbatas 1 KB, Redaksi Log Case-Sensitive, & `x-request-id` Mentah | Validation / Logging | **Low** | **Confirmed** | `fileValidation.ts:89–94`, `logger.ts:11–61` | Objek `/JavaScript` atau tag HTML di luar 1024 byte pertama PDF tidak terdeteksi; query huruf besar (`Token`) tidak ter-redact di log. |
| **SEC-20** | Shared `JWT_SECRET` Tanpa `iss`/`aud`, Pre-Auth Status Enumeration, & Trim vs Hash Mismatch | Authentication / Crypto | **Low** | **Confirmed** | `crypto.ts:104–157`, `authService.ts:78–106, 168–175, 193–234` | `403 ACCOUNT_INACTIVE` mendahului cek sandi; `getMe` menimpa field dengan klaim JWT; panjang sandi dicek dengan `.trim()` sebelum hash mentah. |
| **SEC-21** | Guard UI vs Backend Drift & Fail-Open Parser `auth_user` pada Komponen | Frontend/Backend Discrepancy | **Low** | **Confirmed** | `ManajemenPengguna.tsx:146–155`, `FinanceContent.tsx:1178–1212, 2015, 2765, 3255`, `NotificationHistory.tsx:530`, `App.tsx:335–371` | Komponen UI fallback ke `"admin"`/`true`, memicu tombol yang ditolak `403` oleh backend; boot non-401/network gagal tidak memaksa logout. |
| **SEC-22** | Kontradiksi Config RBAC (`finance.stages.stage1_verifikasi`, `messenger`, `order-menu` Fallback, `reassign`) | RBAC Consistency | **Low** | **Confirmed** | `defaultPermissions.ts:215, 246`, `permissionStore.ts:230, 264, 409–416`, `auth.ts:270–290, 386` | `stage1_verifikasi: true` milik `finance` diblokir keras `auth.ts:270`; drift default FE vs BE; mismatch izin `reassign` UI (`messenger-task`) vs API (`order-tracking`). |
| **SEC-23** | Sandi Provisioning Default & Ketidakseragaman Kebijakan Password Pelanggan | Authentication Policy | **Low** | **Confirmed** | `userService.ts:64`, `employeeService.ts:99–112`, `publicController.ts:1725, 1786` | Provisioning staf memakai `"admin123"`/`DDMMYYYY` tanpa paksa ubah; login pelanggan tidak me-*rehash* hash lama dan tidak me-reset `loginRateLimiter`. |
| **SEC-24** | Kontrol UI Kosmetik ("Ingat saya", 2FA) & Dokumentasi Rute Nonaktif (`405`, `410`) | Security Architecture | **Informational** | **Confirmed** | `Auth.tsx:337–340`, `Settings.tsx:40, 543–554`, `auditRoutes.ts:29–56`, `financeRoutes.ts:306–322` | Opsi "Ingat saya" & switch 2FA di UI tidak memiliki implementasi backend; pembatasan audit (`405`) dan transfer (`410`) sengaja eksplisit. |

---

## 2. Detail Analitik & Arah Investigasi per Kategori Utama

### 2.1 Temuan *High Severity* (`SEC-01` – `SEC-07`)
- **`SEC-01` (Bypass Rollback Stage 6):** `validateStageTransitionPayload` harusnya tidak mengizinkan `req.body.targetStep` menjadi penentu alur di `server/src/middleware/auth.ts#L322`, dan `orderService.rollbackOrder` (`L2358–2425`) wajib memverifikasi sendiri bahwa peran selain `administrator` dilarang memundurkan Stage `>= 6`.
- **`SEC-02`, `SEC-03`, `SEC-04` (Boundary Portal Pelanggan di `server/src/controllers/publicController.ts`):** Disarankan untuk menambahkan `UNIQUE(customer_id)` pada `customer_accounts`, mewajibkan verifikasi kepemilikan (OTP/penolakan registrasi ganda) sebelum menautkan nomor telepon pada `registerPublicCustomer`, menghapus kondisi pencocokan order berbasis nama teks (`LOWER(customer)`) di `getPublicCustomerOrders`, dan melarang penerimaan `rawBody.customerId` tanpa autentikasi JWT pada `createPublicOrder`.
- **`SEC-05` (Otorisasi Dokumen di `server/src/services/documentService.ts`):** `uploadDocument` dan `linkOrder` perlu menerapkan matriks otorisasi terhadap `orderNo` tujuan agar kurir atau pengguna tanpa hak kelola order tidak dapat mengubah lampiran maupun mereset status `documentApproval`.
- **`SEC-06` (Mass-Assignment `userService.updateUser`) & `SEC-07` (`NODE_ENV`):** Terapkan *strict field allowlist* pada `userController.updateUser` (larang perubahan `role` dan `employee_id` di luar mekanisme yang valid) serta validasi `process.env.NODE_ENV` mentah **sebelum** normalisasi ke `"development"` di `server/src/config/env.ts#L308`.

### 2.2 Temuan *Medium & Low* serta Area Penguatan Lanjutan (`SEC-08` – `SEC-24`)
- **Siklus Token (`SEC-08`, `SEC-17`, `SEC-20`):** Penambahan kolom `token_version` + `iss`/`aud` pada JWT, pengecekan `status_akun` pada `extractCustomerAuth`, penghapusan kunci lama `sun89_auth_token`, serta pembersihan `auditLog`/`notificationSettingsStore` saat logout akan menutup celah ketidakkonsistenan sesi.
- **RBAC & Konsistensi Middleware (`SEC-09`, `SEC-11`, `SEC-12`, `SEC-22`):** Menambahkan `requirePermission` pada mutasi Master Data, menjaga `GET /estimation/templates*` dengan `requireAuth`, menyinkronkan `users.role` saat `dbEmployeeRepository.update`, menghapus typo `"CLILEN"`, serta menyelaraskan check `order-tracking` vs `messenger-task` dan `stage5_verifikasiUlang`.
- **Integritas Ledger & Kurir (`SEC-10`, `SEC-13`, `SEC-14`, `SEC-15`):** Memperbaiki `Number("usr-id")` pada `PermanentErasureService`, melarang edit `MODAL_AWAL` oleh `finance` di `updateKasKantor`, memeriksa `user_id` saat replay idempotency cashback, serta mengganti pencocokan nama *substring* dengan `employeeId` ketat di riwayat kurir.
- **Boundary Publik & Infrastruktur (`SEC-16`, `SEC-18`, `SEC-19`, `SEC-21`, `SEC-23`, `SEC-24`):** Membungkus `upload.array` di `publicRoutes.ts` dan CORS rejection dengan status HTTP `400`/`403` yang tepat, menyetel batas ukuran `Map` pada `rateLimiter.ts`, memverifikasi kesesuaian `TRUST_PROXY` dengan arsitektur proxy, serta menyelaraskan guard UI pada komponen Finance/Admin.

# Chapter 7: Phase F Security Audit Summary & Remediation Priorities {#ch-45}

<div class="source-trace">Primary Source: docs/technical-documentation/45-PHASE-F-SECURITY-AUDIT-REPORT.md</div>


## 1. Tujuan, Ruang Lingkup, & Berkas yang Dihasilkan

Phase F memetakan dan mengaudit secara statis arsitektur keamanan **Admin SUN89** — meliputi autentikasi staf & pelanggan publik, siklus hidup JWT HS256, konfigurasi keamanan `env.ts`, mekanisme RBAC & `role_permissions`, konsistensi *guard* Frontend vs Backend, cakupan *middleware* pada seluruh **183 *endpoint* kanonik + 22 mount alias**, pola risiko IDOR/BOLA, serta pola eskalasi hak akses.

| Dokumen | Cakupan Utama |
|---|---|
| [39-SECURITY-ARCHITECTURE-OVERVIEW.md (Ch. 1)](#ch-39) | Model 6 tipe aktor, *Overall Security Architecture*, 5 *Trust Boundaries*, pola kontrol vs keterbatasan, & daftar `Unknown`. |
| [40-AUTHENTICATION-JWT-ARCHITECTURE.md (Ch. 2)](#ch-40) | PBKDF2-SHA512 (`600k`), struktur & verifikasi JWT HS256, siklus sesi internal vs publik, penyimpanan `localStorage`, konfigurasi `env.ts`, & *Trace Tables A–B*. |
| [41-AUTHORIZATION-RBAC-PERMISSION-ENFORCEMENT.md (Ch. 3)](#ch-41) | Peran kanonik & alias (`canonicalIdentity.ts`), `role_permissions`, *fail-closed vs fail-open*, `requireStageAuthority`, perbandingan guard UI vs Backend, & *Trace Tables C–D*. |
| [42-ENDPOINT-ACCESS-CONTROL-SECURITY-REVIEW.md (Ch. 4)](#ch-42) | Audit cakupan middleware 166 *route* internal (+5 alias) & tinjauan IDOR/BOLA per sumber daya (`Document`, `Order`, `Task`, `Reimbursement`, `Invoice`, `KasKantor`, `KasMessenger`, `User`), & *Trace Tables F–G*. |
| [43-PUBLIC-API-SECURITY-BOUNDARY.md (Ch. 5)](#ch-43) | Audit boundary `/api/v1/public/*` & `/api/public/*` (17+17 *route*), *customer portal auth*, *file upload* (`fileValidation.ts` + `MulterError`), *rate limiting* & `TRUST_PROXY`, & *Trace Table E*. |
| [44-SECURITY-FINDINGS-DISCREPANCIES.md (Ch. 6)](#ch-44) | Katalog lengkap **24 temuan keamanan (`SEC-01` s.d. `SEC-24`)** lengkap dengan baris kode sumber, klasifikasi risiko statis, *confidence*, dan arah investigasi. |
| [45-PHASE-F-SECURITY-AUDIT-REPORT.md (Ch. 7)](#ch-45) | Laporan ringkasan penyelesaian Phase F *(dokumen ini)*. |

---

## 2. Statistik Temuan Keamanan, Distribusi Risiko & Keyakinan

Seluruh temuan pada [44-SECURITY-FINDINGS-DISCREPANCIES.md (Ch. 6)](#ch-44) diklasifikasikan secara konservatif berdasarkan bukti kode sumber statis:

### 2.1 Distribusi Tingkat Risiko (*Static Risk Classification*)
| Klasifikasi | Jumlah | Persentase | Daftar Finding ID |
|---|---:|---:|---|
| **Critical** | **0** | 0,0% | *(Tidak ditetapkan tanpa verifikasi eksploitasibilitas runtime)* |
| **High** | **7** | 29,2% | `SEC-01`, `SEC-02`, `SEC-03`, `SEC-04`, `SEC-05`, `SEC-06`, `SEC-07` |
| **Medium** | **11** | 45,8% | `SEC-08`, `SEC-09`, `SEC-10`, `SEC-11`, `SEC-12`, `SEC-13`, `SEC-14`, `SEC-15`, `SEC-16`, `SEC-17`, `SEC-18` |
| **Low** | **5** | 20,8% | `SEC-19`, `SEC-20`, `SEC-21`, `SEC-22`, `SEC-23` |
| **Informational** | **1** | 4,2% | `SEC-24` |
| **Total Temuan** | **24** | **100%** | `SEC-01` s.d. `SEC-24` |

### 2.2 Distribusi Keyakinan (*Confidence Distribution*)
| Tingkat Confidence | Jumlah | Makna |
|---|---:|---|
| **Confirmed** | **24** | Seluruh mekanisme, kondisi cabang, dan ketiadaan pengecekan terverifikasi langsung pada berkas kode sumber. |
| **High / Medium / Low / Unknown** *(untuk temuan)* | **0** | Aspek konfigurasi runtime/proxy yang belum dapat diamati dicatat terpisah pada Bagian 4 (*Unknowns*). |

### 2.3 Cakupan Audit *Access Control* Endpoint (183 Kanonik + 22 Alias)
- **Internal & Health (166 kanonik + 5 `/api/audit/*`):** 98 *route* dilindungi penuh (`requireAuth` + `requireRoles` + `requirePermission`), 3 *route* memakai `requireStageAuthority`, 1 *route* memakai `requireUserSelfOrAdmin`, 27 *route* memakai `requireAuth` + `requireRoles` tanpa `requirePermission`, 29 *route* hanya memakai `requireAuth`, serta 8 *route* khusus tanpa auth wajib (3 health, 1 login, 2 tiket dokumen, dan 2 `GET /api/estimation/templates*` dengan `authenticateToken` opsional).
- **Publik & Portal Pelanggan (17 kanonik + 17 `/api/public/*`):** 8 *route* katalog/order/tracking publik, 2 *route* auth pelanggan, dan 7 *route* `/customer/*` dengan `extractCustomerAuth`.

---

## 3. Ringkasan Temuan Inti per Area

1. **Autentikasi & JWT:** Kredensial internal maupun publik sudah memakai **PBKDF2-SHA512 (`600.000` iterasi)** dengan `timingSafeEqual` dan lookup DB *real-time* pada staf (`requireAuth`). Kelemahan utama terletak pada **ketiadaan revokasi token aktif** (`token_version`/`jti`/endpoint logout), pembagian `JWT_SECRET` staf & publik tanpa klaim `iss`/`aud`, tidak adanya pengecekan ulang `customer_accounts.status_akun` pada `extractCustomerAuth`, kebocoran status `403 ACCOUNT_INACTIVE` sebelum cek sandi di login internal, serta koersi `NODE_ENV` di `server/src/config/env.ts#L308-L316` yang menetralkan validasi produksi (`SEC-07`).
2. **RBAC, Privilege Escalation & Sinkronisasi Guard:** Meskipun `administrator` (SVP), `permissionValidator.ts`, dan `requireStageAuthority` membangun pagar ketat, ditemukan celah bypass kunci Stage 6 pada `POST /rollback` lewat `req.body.targetStep` (`SEC-01`), *mass-assignment* pada `userService.updateUser` (`SEC-06`), rusaknya *blocker* self-deletion & last-administrator di `PermanentErasureService` (`SEC-10`), serta desinkronisasi `users.jabatan` vs `users.role` saat edit karyawan (`SEC-11`). Di sisi UI, beberapa komponen memiliki *fallback* *fail-open* ke `"admin"` atau menampilkan aksi khusus SVP ke role lain (`SEC-21`).
3. **Kontrol Akses Objek (IDOR/BOLA) & Public Boundary:** Jalur tugas kurir dan kas messenger terisolasi ketat via `assertMessengerOwnership` dan `resolveAuthenticatedMessenger`, namun terdapat celah tingkat objek pada `PATCH /api/documents/:id/link-order` dan `POST /api/documents/upload` (`SEC-05`), akses `orderNo` *unassigned* / riwayat kurir via substring nama (`SEC-13`, `SEC-14`), dan **3 celah *High* di `publicController.ts`** yakni *account hijacking* saat registrasi berbasis nomor WA tanpa OTP (`SEC-02`), IDOR nama/HP di `GET /customer/orders` (`SEC-03`), dan *spoofing* `customerId` anonim pada `POST /public/orders` (`SEC-04`).

---

## 4. Keterbatasan Audit Statis & Daftar *Unknowns*

1. **Topologi Proxy & Variabel Lingkungan Operasional (*Unknown*):** Tidak memeriksa berkas `.env` sehingga nilai terpasang `NODE_ENV`, panjang/entropi `JWT_SECRET`, daftar `CORS_ORIGIN`, pengaturan `TRUST_PROXY` (`true` vs `false` vs hop), serta header keamanan tambahan di layer reverse proxy (Nginx/Caddy) tidak diketahui.
2. **Data Database Aktual (*Unknown*):** Tidak mengkueri database operasional/staging, sehingga keberadaan akun warisan dengan hash PBKDF2 lama, peran `"svp"`/`"kurir"`, duplikasi `customer_accounts.customer_id`, maupun isi aktual `role_permissions` di produksi tidak diketahui.
3. **Klien Eksternal Public API (*Unknown*):** Implementasi portal pelanggan yang mengakses `/api/v1/public/*` tidak berada di repositori ini.
4. **Dampak Runtime Tanpa Pengujian:** Sesuai batasan fase, kerentanan diukur sebagai risiko arsitektural statis dan tidak diuji dengan permintaan HTTP nyata maupun *security scanner*.

---

## 5. Kepatuhan Ruang Lingkup

- **Read-Only terhadap Kode Aplikasi:** `git status` memastikan `src/`, `server/`, `documentation/`, dan `docs/user-manual/` tidak dimodifikasi sama sekali.
- **Tanpa Eksposur Rahasia & Eksekusi Runtime:** Tidak membaca `.env`, tidak mengakses database operasional, tidak menyentuh riwayat Git untuk rahasia, dan tidak menjalankan test, build, lint, typecheck, browser, ataupun pemindai kerentanan.
- **Dokumentasi Terkurung:** Perubahan hanya berada di `docs/technical-documentation/39`–`45` serta pembaruan `README.md` *(Master Index)*.

---

## 6. Rekomendasi Fase Berikutnya (**Phase G — Business Logic Documentation**)

1. Melanjutkan ke **Phase G — Business Logic Documentation** untuk membedah aturan bisnis kalkulasi biaya & estimasi (`pricingResolver`, `estimationEngine`, `publicPricingEstimator`), rekonsiliasi COGS/Samsat vs tagihan (`canonicalInvoiceCalculator`), akuntansi kas terpisah & *Laba Rugi kanonis*, *idempotency key* vs OCC, transaksi *Void*, serta validasi siklus hidup Order 8 tahap.
2. Sebelum perbaikan teknis dieksekusi oleh tim rekayasa, memprioritaskan peninjauan temuan **`SEC-01` s.d. `SEC-07`** sebagai fokus remediasi tahap awal beserta pemutakhiran `documentation/openapi.yaml`.

<!-- PART_OPENER: Part II: Order, Pricing & Samsat Business Logic (Phase G) -->

# Chapter 8: Business Logic Overview & 3-Layer Model {#ch-46}

<div class="source-trace">Primary Source: docs/technical-documentation/46-BUSINESS-LOGIC-OVERVIEW.md</div>


## 1. Arsitektur Logika Bisnis & Pemisahan Domain

Logika bisnis **Admin SUN89** tidak sepenuhnya terpusat di satu lapisan (*single-tier domain*), melainkan tersebar di antara:
1. **Shared Domain Modules (`src/domain/*`)** yang diimpor langsung oleh Backend maupun Frontend (`pricingResolver.ts`, `estimationEngine.ts`, `samsatCogs.ts`, `labaRugiCanonical.ts`, `payoutIntentManager.ts`, `costRevisions.ts`), namun sering dipanggil dengan parameter atau *fallback* yang berbeda.
2. **Backend Authoritative Services (`server/src/services/*` & `server/src/utils/*`)** yang menegakkan aturan siklus order 8 tahap (`orderService.ts`), kalkulasi publik (`publicPricingEstimator.ts`), invoice & jurnal kas (`financeService.ts`, `canonicalInvoiceCalculator.ts`, `invoicePaymentVerificationService.ts`), komisi/reimbursement kurir (`messengerService.ts`), transaksi SQLite (`db.ts`), serta penghapusan permanen teraudit (`permanentDeleteService.ts`).
3. **Frontend Stores & Adapters (`src/app/data/*`, `src/app/components/BuatOrder.tsx`, `src/app/components/FinanceContent.tsx`)** yang melakukan kalkulasi interaktif sisi klien, antrean tulis (`writeQueues`), sinkronisasi optimis, serta dalam beberapa kasus menjalankan rumus alternatif atau *fallback* offline yang menyimpang dari Backend.

---

## 2. Peta Interaksi Domain & Dependensi Utama (Mermaid)

<!-- DIAGRAM: D-46-01 | Peta Interaksi Domain & Dependensi Utama (Mermaid) (Source: 46-BUSINESS-LOGIC-OVERVIEW.md) -->


---

## 3. Peta Logika Kanonis vs Alternatif Antar-Lapisan

| Domain Bisnis | Sumber / Lokasi Kanonis yang Teridentifikasi | Lokasi Alternatif / Duplikat / Divergen | Dampak Utama |
|---|---|---|---|
| **Kalkulasi Harga Publik vs Order Admin** | `server/src/utils/publicPricingEstimator.ts` (server menghitung ulang penuh) | `src/app/components/BuatOrder.tsx`, `Estimator*`, `src/app/data/pricingStore.ts` (`POST /api/orders` menerima angka klien) | Selisih pembulatan (`roundingDelta`), item `ADMIN` (`jr`/`stnk-hilang`), dan *fallback* lintas Samsat (`BL-DISC-07`–`BL-DISC-11`). |
| **Status & Saldo Tagihan (*Invoice*)** | `server/src/services/canonicalInvoiceCalculator.ts` & `server/src/repositories/dbFinanceRepository.ts` | Kolom statis `finance_invoices`, `orders.data_json.payment`, `src/app/data/penjualanContractData.ts`, `src/app/data/financeStore.ts` | `verifyInvoicePaymentAtomic` tidak memperbarui kolom `finance_invoices`/`orders.data_json` (`BL-DISC-15`). |
| **COGS Samsat & Profit** | `src/domain/finance/samsatCogs.ts` + `dbFinanceRepository.getProfitList` | `src/app/components/finance/ProfitReconciliationView.tsx`, `ApiFinanceProvider.deriveProfitFromInvoices`, `financeStore.getProfitList` | Server menahan `S > T` (`profit = 0`), sedangkan UI mengubahnya menjadi profit negatif atau jatuh ke pengurangan mentah (`BL-DISC-18`). |
| **Laba Rugi (*P&L*)** | `src/domain/finance/labaRugiCanonical.ts` (`computeCanonicalLabaRugi` WIB) | `src/app/data/financeStore.ts` `recomputeLabaRugi` (tanpa `kasKantor`) & `src/app/components/finance/LabaRugiStatementView.tsx` | UI *Data Penjualan* memakai `Math.max` terhadap invoice mentah sementara `baseLabaBersih` memakai ringkasan kanonis (`BL-DISC-17`, `BL-DISC-19`). |
| **Riwayat & Kelayakan Tugas Kurir** | `server/src/services/messengerService.ts` & `server/src/services/orderService.ts` | `src/app/data/messengerTaskAdapter.ts` | Bug properti `totalBayar \|\| tagihan` pada adapter, *hardcode* 6 ID kurir, & mutasi lokal tanpa API (`BL-DISC-26`–`BL-DISC-29`). |

---

## 4. Indeks Dokumen Phase G (`46`–`54`)

| Dokumen | Ruang Lingkup Pembahasan |
|---|---|
| **[46-BUSINESS-LOGIC-OVERVIEW.md (Ch. 8)](#ch-46)** *(dokumen ini)* | Peta arsitektur *business logic*, dependensi lintas domain, dan matriks sumber kanonis vs alternatif. |
| **[47-ORDER-LIFECYCLE-BUSINESS-RULES.md (Ch. 9)](#ch-47)** | Aturan Stage 1–8, prasyarat transisi, `Datang Langsung`, *rollback* & `samsatCycle`, *order correction*, arsip/hapus, & perbedaan FE vs BE (`BL-DISC-01`–`06`). |
| **[48-PRICING-ESTIMATION-COST-CALCULATION.md (Ch. 10)](#ch-48)** | Precedence tarif 4-gerbang, `batchReplicateServicePricing`, **katalog formula lengkap** (PKB, Denda, Opsen Jabar, SWDKLLJ, BBN, PNBP, Rounding), `MIN_OFFICE_FEE`, & perbedaan rumus (`BL-DISC-07`–`14`). |
| **[49-SAMSAT-COGS-COST-RECONCILIATION.md (Ch. 11)](#ch-49)** | Isolasi komponen Samsat (`samsatCogs`), Stage 4 subprogress vs `PUT /orders`, Stage 5 `verifyOrderCost`, imutabilitas `costSnapshot`, `costChangeRevisions` & approval Stage 6 (`BL-DISC-16`, `BL-DISC-18`). |
| **[50-FINANCE-BUSINESS-LOGIC.md (Ch. 12)](#ch-50)** | Katalog formula Invoice, 2 jalur verifikasi bayar, Cashback/Refund OCC, saldo berjalan Kas Kantor & Kas Messenger, Void, Permanent Delete via `audit_logs`, & Laba Rugi WIB (`BL-DISC-15`, `BL-DISC-17`–`21`). |
| **[51-TRANSACTION-INTEGRITY-MUTATION-PROTECTION.md (Ch. 13)](#ch-51)** | `BEGIN IMMEDIATE`/`SAVEPOINT`/karantina koneksi, arsitektur `idempotency_keys` & asimetri `CREATE_ORDER::`, OCC, `payoutIntentManager` Web Locks + `UNKNOWN_OUTCOME`, antrean `writeQueues`, & celah *fire-and-forget* (`BL-DISC-22`–`25`). |
| **[52-MASTER-DATA-MESSENGER-BUSINESS-RULES.md (Ch. 14)](#ch-52)** | Aturan Services, Payment Methods, Wilayah/Samsat, Employee/User, serta penugasan/biaya kurir, `biayaJasa=0`, `takeover`, `Mutasi`, 15 kata kunci terlarang reimbursement, & diskrepansi adapter (`BL-DISC-26`–`30`). |
| **[53-BUSINESS-LOGIC-DISCREPANCIES-CANONICAL-RULES.md (Ch. 15)](#ch-53)** | Katalog terpadu **30 diskrepansi (`BL-DISC-01` s.d. `BL-DISC-30`)**, perilaku kanonis vs alternatif, dampak bisnis, & *Unknowns*. |
| **[54-PHASE-G-BUSINESS-LOGIC-REPORT.md (Ch. 16)](#ch-54)** | Laporan penyelesaian Phase G, cakupan formula & aturan, hasil pemeriksaan statis, & rekomendasi menuju Phase H. |

# Chapter 9: Order Lifecycle Business Rules (Stages 1–8 & Datang Langsung) {#ch-47}

<div class="source-trace">Primary Source: docs/technical-documentation/47-ORDER-LIFECYCLE-BUSINESS-RULES.md</div>


## 1. Diagram Siklus Hidup Order, Jalur Khusus, & *Rollback / Correction*

### 1.1 Order Lifecycle Diagram (Stage 1–8 & `Datang Langsung`)
<!-- DIAGRAM: D-47-01 | Order Lifecycle Diagram (Stage 1–8 & `Datang Langsung`) (Source: 47-ORDER-LIFECYCLE-BUSINESS-RULES.md) -->


### 1.2 Rollback, `samsatCycle`, & Order Correction Diagram
<!-- DIAGRAM: D-47-02 | Rollback, `samsatCycle`, & Order Correction Diagram (Source: 47-ORDER-LIFECYCLE-BUSINESS-RULES.md) -->


---

## 2. Aturan Penomoran, Idempotensi, & Jalur *Creation* (`createOrderWithIdempotency`)

1. **Penomoran Otoritatif (`orderService.ts:614–685, 1122–1184`):**
   - Periode `MMYY` diturunkan dari `tanggalMasukBerkas` atau tanggal WIB saat ini.
   - `noInvoice` / `payment.invoiceNo` dari klien **selalu diabaikan** (`BD-FIN-03`); server memaksa `INV-${targetMMYY}-${seqSuffix}`.
   - **Aturan `rejectDuplicateOrder` (`L661–663, 1162–1164`):** Jika klien mengirim `orderNo` yang cocok pola `^ORD-${targetMMYY}-\d+$` namun nomor tersebut sudah ada di `orders` dan `rejectDuplicateOrder` bernilai *truthy*, server melempar `409 DUPLICATE_RECORD`. Jika `rejectDuplicateOrder` *falsy*, nomor bentrok atau format salah otomatis diganti nomor urut baru (`maxSeq + 1` memindai `orders` dan `finance_invoices`).
2. **Validasi Master & Metode Pembayaran (`L697–845`):**
   - Layanan wajib aktif (`status_aktif === 1` -> `400 SERVICE_INACTIVE`); kantor Samsat wajib aktif (`status_aktif !== 0` -> `400 SAMSAT_INACTIVE`); `requiresSamsatTujuan` aktif jika `memerlukan_samsat_tujuan === 1` atau nama layanan mengandung `"mutasi"`.
   - Metode `"Tunai"`, `"Cash"`, `"Bayar di Akhir"`, `"Konfirmasi Admin / Tunai"`, atau `"Transfer Bank"` saat `Bayar di Akhir` dengan `initialPaidAmount <= 0` melewati pemeriksaan DB `payment_methods`; selain itu wajib cocok metode aktif di DB (`400 PAYMENT_METHOD_INACTIVE`).
   - `ServiceRequirementsSnapshot` dibangun server dari master `services`, menimpa snapshot apa pun dari klien.
3. **Pembayaran Awal vs Status Tagihan (`L1014–1119, 1205–1253`):**
   - Hanya pembayaran berstatus terverifikasi (`isInitialPaymentVerified === true`) yang masuk ke `dibayar`. `Bayar di Awal` belum terverifikasi mencatat baris `invoice_payments` (`MENUNGGU_VERIFIKASI`) dengan snapshot metode beku sementara `finance_invoices.dibayar = 0, status = "UNPAID"`.
4. **Jalur Khusus `Datang Langsung` (`L687–693, 865–890, 1187–1203`):**
   - Jika bukan order arsip Step 8 dan `metodeLayanan` cocok regex `/datang\s*langsung/i`, order **langsung diciptakan pada Stage 3 (`Verifikasi Dokumen`)**, melewatkan Stage 1 & Stage 2, menandai `pickupCompleted: true`, `isScheduled: true`, `messenger: "Datang Langsung (Loket)"`, `messengerTaskStatus: "Dokumen Sudah Tersedia"`, dan menulis histori transisi `1 -> 3`. Catatan: `stage1Verified` tidak disetel pada mode ini.

---

## 3. Matriks Aturan Bisnis & Otoritas per Stage (Stage 1–8)

| Stage | Nama Kanonik | Syarat Masuk / Keluar (*Prerequisites*) | Otoritas (`requireStageAuthority` & Service) | Efek Samping Penting |
|---:|---|---|---|---|
| **1** | `Verifikasi` | **Verifikasi awal (`POST /verify`):** Tidak batal/arsip, berada di Step 1, belum terverifikasi (`409 ALREADY_VERIFIED`).<br>**Keluar ke Step 2 (atau Step 3 `Datang Langsung`):** Wajib `stage1Verified \|\| isVerified` (`400 ORDER_NOT_VERIFIED`). | `administrator`, `admin` (dengan izin `stage1_verifikasi`). `finance` & `messenger` ditolak `403`. | `POST /verify` menyetel `stage1Verified: true` **tanpa memajukan Step**, dan sengaja tidak menyetel `isVerified`. |
| **2** | `Penjadwalan` | **Keluar ke Step 3:** Wajib `pickupCompleted \|\| messengerTaskStatus === "Dokumen Sudah Tersedia"` DAN memiliki kurir ditugaskan (`400 PREREQUISITE_NOT_MET`, menggunakan state DB saja, bukan `updates`). | `administrator`, `admin` (`stage2_penjadwalan`). | Jika `Datang Langsung` masih berada di Step 1, `advanceOrder` mengizinkan *shortcut* `1 -> 3`. |
| **3** | `Verifikasi Dokumen` | **Keluar ke Step 4:** Wajib `updates.documentsVerified \|\| existing.documentsVerified` (`400 PREREQUISITE_NOT_MET`). | `administrator`, `admin` (`stage3_verifikasiDokumen`). | Memasuki Step 4 otomatis menjalankan `syncOrderActiveSamsatComponents` (menambah komponen baru, memangkas yang belum mulai). |
| **4** | `Proses Samsat` | **Keluar ke Step 5:**<br>1. `validateSamsatCompletion`: list kosong diizinkan (`allowed: true`), bila tidak kosong seluruh komponen wajib `"COMPLETED"` (`"NOT_REQUIRED"` dinormalisasi ke `"NOT_STARTED"` -> **memblokir** `400 SAMSAT_COMPONENTS_INCOMPLETE`!).<br>2. DB `samsatPickupStatus === "Dokumen Samsat Diterima di Kantor"`. | Transisi stage oleh `administrator`/`admin` (`stage4_prosesSamsat`); sub-aksi lapangan oleh kurir pemilik slot (`samsat/*`, `samsat-pickup/*`). | Menyelesaikan Samsat (`completeSamsatProcess`) otomatis menciptakan tugas `"Jemput Hasil Samsat"` untuk `currentCycle`. |
| **5** | `Verifikasi Ulang` | **Verifikasi Biaya (`POST /verify-cost`):** `finalBiayaSamsat >= 0`, `finalTotalBiaya === resolvedBiayaJasa + resolvedAntarJemput + resolvedLainnya + finalBiayaSamsat`.<br>**Approval Doc (`POST /approve-documents` stage 5).**<br>**Keluar ke Step 6:** Wajib `documentApproval.stage5Verified` (`DOCUMENTS_NOT_VERIFIED`) DAN bukti biaya Stage 5 terverifikasi (`COST_NOT_VERIFIED`). | `administrator`, `admin` (`stage5_verifikasiUlang` pada `advance`; `verify-cost` & `approve-documents` stage 5 hanya cek `order-tracking: manage`). | `verifyOrderCost` menandai `costVerificationStatus = "VERIFIED"`, `isDraftEstimate = false`, mencatat revisi Stage 5, dan mendeteksi anomali `S > T`. |
| **6** | `Supervisi` | **Approval Doc (`stage: 6`) & Keluar ke Step 7:** Wajib `documentApproval.stage6Approved \|\| approvedBySpv` (`400 DOCUMENTS_NOT_APPROVED`). | **Mutlak SVP (`administrator`) only** (`403 FORBIDDEN`). Field Stage 6 dibersihkan dari payload non-SVP. | Menyetujui revisi biaya tertunda (`approvePendingRevisions`) di `order_cost_revisions`. |
| **7** | `Pengantaran` | **Keluar ke Step 8:** Wajib DB `deliveryStatus === "Dokumen Diserahkan" \|\| isReceived` (`400 PREREQUISITE_NOT_MET`). Upload foto bukti opsional. | Transisi oleh `administrator`/`admin` (`stage7_pengantaran`); kurir melalui `delivery/complete`. | Frontend `orderStore` ikut memicu pembaruan `collectionStatus` pada `financeStore` (`BL-DISC-02`). |
| **8** | `Dokumen Telah Diterima` | **Terminal Stage:** Tidak dapat maju ke stage lain. **Arsip (`POST /archive`):** Mutlak `currentStep === 8 && currentStageName === "Dokumen Telah Diterima"` (`400 INVALID_ARCHIVE_STAGE`). | `administrator`, `admin` (`order-history: manage` untuk arsip). | `archiveOrder` mengubah `is_archived = 1` dan `currentStageName = "Selesai (Arsip)"`. |

---

## 4. Matriks Keputusan Transisi, Pembatalan & Koreksi (*Transition & Exception Matrix*)

| Aksi / Kondisi | Aturan Keputusan & Guard | Kode Error / Hasil | Catatan & Sumber |
|---|---|---|---|
| **Advance Berurutan / Sama Stage** | `targetStep === currentStep + 1` (atau `1 -> 3` untuk `Datang Langsung`). `targetStep < currentStep` ditolak (`INVALID_STAGE_TRANSITION`). | `200 OK` atau `400` (`PREREQUISITE_NOT_MET`, `COST_NOT_VERIFIED`, dll.) | `safeAdvanceUpdates` membuang flag penyelesaian tugas agar `/advance` tidak memalsukan status selesai (`orderService.ts:2240`). |
| **Invalidasi Approval via `PUT /orders/:orderNo`** | Jika `existing.approvedBySpv === true` dan nilai `customer`, `nopol`, atau `layanan` berubah -> panggil `invalidateDocumentApproval`. | Reset `stage5Verified: false`, `stage6Approved: false`, `approvedDocsSnapshot: []`, `documentsVerified: false`, `approvedBySpv: false` | Juga terjadi otomatis bila dokumen diunggah/ditautkan ulang ke order via `documentService` (`BL-DISC-01`). |
| **Rollback & `samsatCycle`** | Wajib `targetStep < currentStep`. Non-SVP diblokir bila `currentStep >= 6 \|\| stage6Approved` dan `targetStep <= 6`. `targetStep <= 4` & `samsatStatus === "Selesai"` menaikkan `samsatCycle + 1` dan menandai `Jemput Hasil Samsat` sebagai `SUPERSEDED`. | `200 OK` (pembayaran invoice **tidak pernah** dihapus saat rollback); atau `400 INVALID_ROLLBACK` / `403 FORBIDDEN` | Celah statis `targetStep` (`SEC-01`) dapat meloloskan non-SVP di middleware; slot `samsatCycle` mencegah penyelesaian tugas lama dari siklus sebelumnya. |
| **Pembatalan (`cancelOrder`)** | Wajib `reason` non-kosong & `actorEmployeeId`. Menyimpan `stageBeforeCancel`. | `isCancelled: true`, `finance_invoices.status = "CANCELLED"`; jika `paid > 0` dan bukan koreksi -> `overpayment = paid, refundStatus = "PENDING"` | Idempoten bila sudah berstatus `"Dibatalkan"` (`orderService.ts:2784–2864`). |
| **Pengajuan & Review Koreksi (`orderCorrectionService`)** | Tidak boleh pada order sudah batal (`ORDER_ALREADY_CANCELLED`) atau bila ada `Diajukan` aktif (`DUPLICATE_CORRECTION_REQUEST`). Review `approve` membatalkan order (`skipRefundPending`), mem-*void* semua `invoice_payments` aktif, menolkan saldo invoice, lalu menandai `Disetujui`. | `400`, `403`, `404`, atau `200 OK` | `reviewCorrection` mengizinkan `admin`, tetapi `voidInvoicePayment` hanya mengizinkan `administrator` — menimbulkan jebakan `403` untuk koreksi order berbayar (`BL-DISC-06`). |
| **Hapus Arsip vs *Hard Delete*** | `DELETE /archive` & `clear-all` mengubah `is_archived` `1 -> 2` (tidak tercantum di list aktif/arsip, tetap ada di DB). `DELETE /orders/:orderNo` menghapus permanen di transaksi lintas 7 tabel + `UPDATE kas_kantor SET order_no = NULL`. | `200 OK` atau `404 NOT_FOUND` | `is_archived = 2` masih terambil oleh `dbOrderRepository.getByOrderNo` jika dipanggil langsung kecuali dicek service. |

---

## 5. Derivasi Status & Ketidakcocokan Aturan Frontend vs Backend

1. **Derivasi Status Pengerjaan & Pembayaran (`dbOrderRepository` vs `penjualanContractData`):**
   - Backend (`dbOrderRepository.ts:145–158`): Active Step >= 8 non-batal -> `"Dokumen Telah Diterima"`; `is_archived = 1` non-batal -> `"Selesai (Arsip)"`; order batal di active pool dikelompokkan di bawah `stageBeforeCancel`.
   - Frontend (`penjualanContractData.ts:751–876`): Step 8 belum diarsip -> `"Menunggu Arsip"`, sudah diarsip -> `"Selesai"`, `1..7` -> `"Dalam Proses"`; pembayaran memakai label `"Belum Bayar"`, `"Kurang Bayar"`, `"Lunas"`, `"Kelebihan Bayar"` (berbeda istilah dari `"Belum Lunas"` milik `order.payment.statusPembayaran` dan `"UNPAID"/"PARTIAL"/"PAID"/"OVERPAID"` milik `finance_invoices`).
2. **Ringkasan Divergensi Frontend vs Backend (`BL-DISC-01` s.d. `BL-DISC-06`):**
   - `approveDocumentsAsync` mengirim `notes`/`approvedBy`/`snapshotDocs` yang diabaikan/diganti nama fieldnya menjadi `approvedDocsSnapshot` (`BL-DISC-01`).
   - Penyetelan `collectionStatus` Stage 8 terjadi hanya di `orderStore` -> `financeStore` klien (`BL-DISC-02`).
   - Optimistic `ORD-`/`INV-`/snapshot/`totalEstimasi = 0` di `orderStore` ditimpa saat sinkron ke Backend (`BL-DISC-04`), sementara `approveOrderDocuments`, `rollbackOrder`, `cancelOrder`, dan `order-corrections` sebagian belum tersambung atau dipotong oleh *sanitizer* klien (`BL-DISC-03`, `BL-DISC-05`).

# Chapter 10: Pricing, Estimation & 13 Calculation Formulas (EST-*) {#ch-48}

<div class="source-trace">Primary Source: docs/technical-documentation/48-PRICING-ESTIMATION-COST-CALCULATION.md</div>


## 1. Sumber Harga, *Precedence* Tarif 4-Gerbang, & Biaya Layanan

### 1.1 Diagram Alur Resolusi Harga & Kalkulasi (*Calculation Flow*)
<!-- DIAGRAM: D-48-01 | Diagram Alur Resolusi Harga & Kalkulasi (*Calculation Flow*) (Source: 48-PRICING-ESTIMATION-COST-CALCULATION.md) -->


### 1.2 *Precedence* Tarif Operasional Samsat (`resolveTariff`, `pricingResolver.ts:40–240`)
Untuk setiap komponen di `samsat_pricing`, harga diselesaikan berurutan melewati gerbang berikut:
1. **Ekstraksi Default & Flag Kendaraan (`L51–77`):** Untuk `"Motor"` (R2), memakai `basePriceR2`/`biayaDasarR2` bila ada; jika `null`/`undefined`, jatuh (*fallback*) ke `basePrice`/`biayaDasar` milik `"Mobil"` (R4). Hal sama berlaku untuk `activeR2`/`isActiveR2` terhadap `active`/`isActive`.
2. **Gerbang Tujuan (`PENDING_DESTINATION`, `L80–101`):** Untuk kategori `"Mutasi Masuk"` (`TUJUAN`) ketika `samsatTujuanId` kosong/`"-"`, mengembalikan `effectivePrice: null, source: "NONE"`.
3. **Gerbang Master Katalog (`L104–142`):** Jika item tidak ada (`NOT_CONFIGURED`) atau nonaktif (`!isMasterActive` -> `DISABLED_ITEM`), menimpa/mengabaikan seluruh *override* daerah.
4. **Gerbang Override Operasional Samsat (`L145–196`):** Bila terdapat baris `samsat_operational_tariffs` untuk `(samsat_id, pricing_item_id, tipe_kendaraan)`:
   - Non-finite / negatif / non-integer -> *fail-closed* `CORRUPTED_OVERRIDE` (`effectivePrice: null`).
   - Jika `is_active === 1`, memakai `nominal` override (`source: "OVERRIDE"`, `isExplicitZero: nominal === 0`). Jika `is_active === 0`, lanjut ke Default Nasional.
5. **Gerbang Default Nasional (`L199–239`):** Jika `isConfigured !== false` dan `nationalDefaultPrice >= 0`, memakai nilai nasional (`source: "DEFAULT"`), selain itu `NOT_CONFIGURED`.

### 1.3 Resolusi Biaya Jasa (`resolveServiceFee`, `pricingResolver.ts:266–385`) & Replikasi Massal
- **Baseline Standar R4/R2 (`SERVICE_STANDARD_BASELINES`, `L266–278`):** Tahunan (`250k`/`200k`), 5 Tahunan (`500k`/`300k`), Mutasi Antar Samsat (`800k`/`500k`), Mutasi Luar Daerah (`1.500k`/`500k`), Balik Nama (`1.200k`/`750k`), Tarik Berkas (`600k`/`400k`), Duplikat STNK (`350k`/`200k`), Lainnya (`300k`/`200k`); kurir standar semua `50.000`. Jika tidak cocok, *fallback* `1.500k` (Mobil) / `500k` (Motor). *(Catatan: `SERVICE_CANONICAL_BASELINES` di `dbPricingRepository.ts` & `pricingStore.ts` hanya menyimpan nilai R4, sedangkan tabel `biaya_layanan` di `seed.ts:584–592` adalah warisan mati dengan angka lama dan `opsen_pkb_daerah: 0.66`.)*
- **Prioritas `resolveServiceFee`:** Khusus `"TIDAK ADA KTP"` -> pakai nominal/toggle Pengurusan Khusus -> cek toggle aktif jasa R2/R4 (`0` jika nonaktif) -> `isCustom` / nilai berbeda dari baseline (`OVERRIDE`) -> `cfgJasa ?? baseline ?? templateBiayaJasa ?? 0`. Jika `biayaJasaR2` tidak diisi pada *custom config*, dihitung `Math.round(biayaJasa * 0.5)`.
- **Mode Antar Jemput & Replikasi Massal (`batchReplicateServicePricing`, `dbPricingRepository.ts:482–752`):**
  - `antarJemputMode` (`"Antar & Jemput" | "Antar Saja" | "Jemput Saja"`) murni **label operasional** dan **tidak membagi atau mengubah nominal `biayaAntarJemput`**.
  - Kebijakan `"PRESERVE_EXISTING_CUSTOM"` melewati setiap Samsat di mana `isCustomOffice` bernilai true (terkecuali replikasi hanya mencentang `applyKomponenSamsat`).

---

## 2. Katalog Lengkap Formula Estimasi & Pajak (`estimationEngine.ts` & Estimators)

Seluruh formula di bawah diverifikasi langsung dari `excelDateUtils.ts`, `estimationEngine.ts`, `defaultTemplates.ts`, `BuatOrder.tsx`, `pricingStore.ts`, `publicPricingEstimator.ts`, dan `pricingSanityCheck.ts`:

| Formula ID | Formula Aktual | Input Utama | Source Evidence | Condition / Catatan |
|---|---|---|---|---|
| **`EST-DUR-01`** | `years` & `months` via kalender penuh `DATEDIF`, jika `hasExtraDays` (`MD > 0`) maka `totalMonths = months + 1`; jika `12`, `years += 1, months = 0`. `isDelay = years > 0 \|\| months > 0`.<br>`bulanTunggakan = isDelay ? months + monthOffset : 0` (`monthOffset`: `5` Tahunan/5Th Motor, `1` Mutasi AS Motor / BBN Mobil Jabar, `2` Mutasi LD Motor, else `0`). | `pkbBerlakuSd`, `today`, `serviceType`, `vehicleType`, `wilayahAsal/Tujuan` | `excelDateUtils.ts:90–153`, `estimationEngine.ts:341–364` | `Tepat jika dueIso >= today`. `isJabar` = false bila mengandung `"dki"`/`"jakarta"`, true bila mengandung `"jabar" \| "jawa barat" \| "bogor" \| "bekasi" \| "depok"` (`checkIsJabar` cek tujuan dulu baru asal). |
| **`EST-PKB-01`** | `PKB_TERTUNGGAK`: `pkbDasar * tahunTunggakan`<br>`PAJAK_BARU`: `pkbDasar` | `pkbDasar`, `tahunTunggakan` | `estimationEngine.ts:69–76` | Berlaku pada template Tahunan & 5 Tahunan. |
| **`EST-PKB-02`** | `PKB_TERTUNGGAK_BBN_MUTASI`:<br>- Jika `Mutasi & Motor`: `Math.ceil((pkbDasar*Y + pkbDasar*k*Y + (pkbDasar/12)*M + (pkbDasar*k/12)*M) / 1000) * 1000`<br>- Lainnya: `Math.ceil((pkbDasar*Y + (pkbDasar/12)*M) / 1000) * 1000` | `pkbDasar`, `Y = tahunTunggakan`, `M = bulanTunggakan`, `k = koefisienDenda` | `estimationEngine.ts:152–168` | `0` jika `pkbDasar === 0` atau `(Y===0 && M===0)`. Pada `Mutasi & Motor`, denda PKB digabung ke pos ini! |
| **`EST-PKB-03`** | `PKB_BARU_BBN_MUTASI` & `OPSEN_PKB`:<br>- `isJabar === true`:<br>`pkbBaru = ceil(ceil(pkbDasar*0.6 / 1000)*1000 * 1.2 / 1000) * 1000`<br>`opsenPkb = ceil(ceil(pkbDasar*0.4 / 1000)*1000 * 1.2 / 1000) * 1000`<br>- Non-Jabar: `pkbBaru = pkbDasar`, `opsenPkb = 0` | `pkbDasar`, `isJabar` | `estimationEngine.ts:246–263` | **Anomali:** `DEFAULT_R2_MUTASI_AS_TEMPLATE` tidak memiliki komponen `opsen-pkb` (`defaultTemplates.ts:1773–1985`). |
| **`EST-DND-01`** | `DENDA_PKB_TERTUNGGAK`: `ceil(((pkbDasar * Y) * k) / P) * P`<br>`DENDA_PKB_PAJAK_BARU`: `ceil(((pkbDasar * k / pembagiBulan) * M) / P) * P`<br>`DENDA_PKB_BBN_MUTASI`: `(pkbDasar * k)*Y + (monthBase * k / pembagiBulan)*M` dibulatkan ke atas kelipatan `P` (`monthBase = isJabar ? pkbBaru_60_12 : pkbDasar`) | `pkbDasar`, `k = 0.48` (def), `pembagiBulan = 12`, `P = kelipatanPembulatan` (`1000`) | `estimationEngine.ts:79–96, 171–194` | `0` bila `programSamsat === "FREE Biaya Denda"`, atau `Mutasi & Motor` pada handler BBN/Mutasi (sudah masuk `EST-PKB-02`). |
| **`EST-SWD-01`** | `SWDKLLJ_TERTUNGGAK`: `swdklljPokok * Y` (`143k` R4, `35k` R2)<br>`SWDKLLJ_PAJAK_BARU`: `swdklljPokok` (`143k/35k` atau `205k/97k` BBN/Mutasi)<br>`SWDKLLJ_TERTUNGGAK_BBN_MUTASI`: jika `Mutasi` (`Mobil ? 0 : (Y===0 ? 1 : Y+(M>0?1:0)) * rate`); jika `Balik Nama` (`rawSwd = Y+(M>0?1:0)`, `telatSwd = Mobil && isJabar ? rawSwd : max(0, rawSwd-1)`, hasil `rate * telatSwd`) | `swdklljPokok`, `Y`, `M = bulanKalender`, `serviceType`, `vehicleType`, `isJabar` | `estimationEngine.ts:99–106, 197–215` | `rate = Mobil ? 143000 : 35000`. |
| **`EST-SWD-02`** | `DENDA_SWDKLLJ_TERTUNGGAK`: `Y > 0 ? dendaSwdPokok * Y : 0`<br>`DENDA_SWDKLLJ_PAJAK_BARU`: `M > 0 ? dendaSwdPokok : 0`<br>`DENDA_SWDKLLJ_BBN_MUTASI`: `telatSwd * (Mobil ? 100000 : 32000)` | `dendaSwdklljPokok` (`100k` R4, `32k` R2), `Y`, `M`, `telatSwd` | `estimationEngine.ts:109–116, 218–235` | **Tidak dihapuskan** oleh program `"FREE Biaya Denda"`. |
| **`EST-ADM-01`** | `ADMIN_STNK`: `Tahunan ? 0 : (adminStnk ?? 200k/100k)`<br>`ADMIN_TNKB`: `Tahunan ? 0 : (adminTnkb ?? 100k/60k)`<br>`CETAK_SKP`: `(Y + M) > 0 ? biayaCetakSkp : 0` (`100k/50k`, `0` BBN/Mutasi)<br>`BBN_POKOK`: `freeBbn !== false ? 0 : (njkb > 0 ? ceil(njkb*0.01) : ceil((pkbDasar*2/3)/1000)*1000)` | `serviceType`, `vehicleType`, `Y`, `M`, `freeBbn`, `njkb` | `estimationEngine.ts:119–139, 238–243` | Konstanta proses: `TARIK_BERKAS_MUTASI_AS=1000k`, `_LD=1500k`, `MUTASI_MASUK_BPKB_AS=1000k`, `_LD=1500k`, `BIAYA_PROSES_BBN=1000k`, `ACC_ID` dievaluasi terpisah (`TIDAK ADA KTP`) & **tidak masuk** `totalEstimasi`. |
| **`EST-TOT-TMPL`** | `totalEstimasi = Math.ceil(sum(active & includesInTotal items) / P) * P` | Komponen template aktif | `estimationEngine.ts:459–460` | Pembulatan `P = template.kelipatanPembulatan \|\| 1000`. |
| **`EST-PUB-TOT`** | `rawBiayaSamsat = pkb + dendaPkb + swdTotal + dendaSwd + adminProses + extraSamsatComponents`<br>`rawTotal = biayaJasa + antarJemput + biayaLainnya + rawBiayaSamsat`<br>`roundedTotal = ceil(rawTotal / P) * P`<br>`roundingDelta = max(0, roundedTotal - rawTotal)`<br>`totalBiayaSamsat = rawBiayaSamsat + roundingDelta` | Semua komponen publik | `publicPricingEstimator.ts:588–605` | **Otoritatif untuk Public API:** `roundingDelta` dimasukkan ke `totalBiayaSamsat`; `biayaJasa + antarJemput + biayaLainnya + totalBiayaSamsat === roundedTotal`. |
| **`EST-ADM-TOT`** | **Template (`BuatOrder.tsx`):** `grandTotal = estimationResult.totalEstimasi + courierFee + totalKustomFees + totalSamsatComponents`.<br>**Non-template (`pricingStore.calculateOrderCost`):** `sum(breakdown.amount)` *(tanpa pembulatan 1000)*. | Hasil template + kurir + biaya lainnya + komponen Samsat | `BuatOrder.tsx:654–655, 770–771, 895–900`, `pricingStore.ts:3576–3830` | Tahunan R4/R2 di `BuatOrder` hanya memasukkan `cetak-skp` ke `biayaSamsat` (mengabaikan `jr`/`stnk-hilang`); tidak mengirim root `biayaLainnya` (`BL-DISC-07`, `BL-DISC-08`). |
| **`EST-SAN-01`** | **Validasi Order (`validateOrderPricingSanity`):** Wajib `totalBiaya > 0`, `biayaJasa >= 0`, `biayaSamsat >= 0`, `biayaAntarJemput >= 0`.<br>Batas PKB (`totalBiaya < pkb * 0.9`) & `MIN_OFFICE_FEE = 20_000` (`pkb <= 0 && totalBiaya < 20_000`) mengembalikan `isValid: true` + `warningMessage`. | Payload order admin `POST /api/orders` | `pricingSanityCheck.ts:41–212`, `orderService.ts:601–609` | **Tidak memblokir (`non-blocking warning only`)** meski docblock komentar menyebut `PRICING_MANIPULATION_DETECTED` (`BL-DISC-13`). |
| **`EST-PRM-01`** | **Promo / Diskon (`kodePromo`):** Tidak ada pengurang nominal. | `kodePromo: string` | `orderService.ts:903`, `orderStore.ts:489` | Hanya disimpan sebagai string metadata (`BL-DISC-14`). |

---

## 3. Ringkasan Diskrepansi Utama Kalkulasi Harga (`BL-DISC-07` s.d. `BL-DISC-14`)

1. **Perbedaan Atribusi `roundingDelta` & Pembulatan (`BL-DISC-07`):** `publicPricingEstimator.ts` membulatkan total gabungan dan menampung selisih pembulatan di `totalBiayaSamsat`, sedangkan `BuatOrder.tsx` membulatkan `estimationResult.totalEstimasi` terlebih dahulu sebelum menjumlahkan kurir & komponen daerah, dan `pricingStore.calculateOrderCost` tidak membulatkan sama sekali.
2. **Item `ADMIN` Tahunan & Field `biayaLainnya` (`BL-DISC-08`):** `BuatOrder.tsx` mengecualikan `jr` & `stnk-hilang` dari `biayaSamsat` tahunan serta tidak meneruskan total `biayaLainnya` ke field akar order (`orders` menyimpan `biayaLainnya: 0` sementara `costBreakdown` memuat item kustom).
3. **Konfigurasi, Template & Sanitasi (`BL-DISC-09` – `BL-DISC-14`):** `allowServiceWideFallback`, `allowExplicitZero`, deduplikasi `rincianResmi`, `includesInTotal`, `isCustomOffice` di `batchReplicate`, absennya `opsen-pkb` di `DEFAULT_R2_MUTASI_AS_TEMPLATE`, `MIN_OFFICE_FEE` non-blocking, serta `kodePromo` tanpa potongan harga menciptakan variasi angka antara UI estimator, `BuatOrder`, dan API publik.

# Chapter 11: Samsat Operations, COGS Isolation & Cost Reconciliation (COGS-*) {#ch-49}

<div class="source-trace">Primary Source: docs/technical-documentation/49-SAMSAT-COGS-COST-RECONCILIATION.md</div>


## 1. Alur Perubahan & Rekonsiliasi Biaya Lintas Tahap (*Cost Reconciliation Diagram*)

<!-- DIAGRAM: D-49-01 | Alur Perubahan & Rekonsiliasi Biaya Lintas Tahap (*Cost Reconciliation Diagram*) (Source: 49-SAMSAT-COGS-COST-RECONCILIATION.md) -->


---

## 2. Isolasi Komponen & Resolusi COGS Samsat (`samsatCogs.ts`)

Fungsi kanonis `resolveCanonicalSamsatCogs` (`src/domain/finance/samsatCogs.ts:102–256`) dipakai bersama oleh `pricingSanityCheck.ts`, `dbFinanceRepository.ts`, `canonicalInvoiceCalculator.ts`, dan `labaRugiCanonical.ts` untuk memisahkan beban pajak/Samsat murni (COGS) dari fee biro jasa:

| Langkah / Formula ID | Aturan / Formula Aktual | Source | Kondisi & Efek |
|---|---|---|---|
| **`COGS-EXC-01`** | `isNonSamsatFeeItem`: Mengecualikan item dengan token `biaya-jasa`, `biaya-antar-jemput`, `jasa`, `antar jemput`, `operasional biro`, `fee biro`, `margin`, `cashback`, `komisi`, `diskon` | `samsatCogs.ts:72–95, 133–140` | Mencegah biaya jasa / kurir / margin terhitung ganda sebagai COGS Samsat. |
| **`COGS-TAX-01`** | Memisahkan item Samsat ke `breakdownTaxSum` (`pajak`, `pkb`, `swdkllj`, `opsen`, `denda`) vs `breakdownAdminSum` (komponen administrasi Samsat lainnya).<br>`isLegacyStuffedAdminInDenda = breakdownTaxSum > 0 && breakdownAdminSum > 0 && explicitTaxSum === (breakdownTaxSum + breakdownAdminSum)`.<br>`taxComponentTotal = isLegacyStuffedAdminInDenda ? breakdownTaxSum : max(breakdownTaxSum, explicitTaxSum)`.<br>`itemizedSamsatTotal = taxComponentTotal + breakdownAdminSum`. | `samsatCogs.ts:97–100, 142–167` | Guard anti *double-counting* bila order lama menggabungkan admin Samsat ke dalam field `denda` eksplisit. |
| **`COGS-RES-01`** | Jika `isVerifiedFinalCost && inputBiayaSamsat !== null`: gunakan `inputBiayaSamsat` *(kecuali `inputBiayaSamsat === 0 && taxComponentTotal > 0`)* -> `source: "VERIFIED_ACTUAL"`.<br>Selain itu: `max(inputBiayaSamsat ?? 0, snapBiayaSamsat ?? 0, itemizedSamsatTotal)`. | `samsatCogs.ts:203–213` | Menghormati angka aktual Stage 5 walau lebih rendah dari estimasi awal, kecuali jika nol padahal ada komponen pajak. |
| **`COGS-CLS-01`** | `costClassification`: `"UNCONFIGURED"` / `"PARTIAL_ESTIMATE"` (`isCostPending = true`) jika `isDraftEstimate`, `hasUnconfiguredTariff`, atau (`resolvedBiayaSamsat === 0 && !isExplicitZero && !isVerifiedFinalCost`); `"EXPLICIT_ZERO"` jika nol dengan flag eksplisit; selain itu `"DEFINITIVE"`. | `samsatCogs.ts:225–245` | Menentukan apakah profit pada invoice & laba rugi ditahan sebagai `HOLD_COST_PENDING`. |

---

## 3. Siklus Biaya Stage 4–6: *Snapshot*, *Revisions*, & Verifikasi

### 3.1 Sinkronisasi Komponen Stage 4 (`samsatComponentSync.ts`) vs `updateSamsatSubprogress`
- **`buildInitialSamsatProcessesForOrder` & `syncOrderActiveSamsatComponents` (`L171–446`):**
  - Membeku (*freeze*) dan mengabaikan sinkronisasi apabila `samsatStatus === "Selesai"`, `currentStep > 4`, `isVerified`, `approvedBySpv`, `isArchived`, atau `isCancelled`.
  - Ketika order belum masuk Stage 4 (`allowAddNewComponents`), hanya menambah komponen master aktif yang hilang sambil menjaga item berjalan, item kustom (`isCustom`), dan *tombstone* (`deletedMasterComponentIds`).
- **Kesenjangan `updateSamsatSubprogress` (`orderService.ts:5123–5171`, `BL-DISC-16`):**
  - Saat memperbarui progres sub-item yang sudah ada di `messengerComponentProgress[componentId]`, handler hanya memperbarui `status`, `startedAt`, `completedAt`, `estimatedCompletedAt`, dan `waitingReason` — **tidak menyalin `componentUpdate.actualOrderPrice` atau `nominal`**. Perubahan harga komponen lapangan hanya tersimpan dan tercatat ke `order_cost_revisions` melalui `PUT /api/orders/:orderNo` (`orderService.updateOrder:1790`).

### 3.2 Imutabilitas `costSnapshot`, Verifikasi Stage 5 (`verifyOrderCost`), & Anomali `S > T`
- **`costSnapshot` sebagai Nilai Historis:** Dibentuk satu kali saat pembuatan order (`orderService.ts:1008`). `verifyOrderCost` (`L4790–5005`) **tidak pernah menimpa `costSnapshot`** — nilai verifikasi akhir ditulis ke field akar order (`finalCost`, `totalEstimasi`, `biayaSamsat`, `finalBiayaJasa`, `finalPkb`, `finalSwdkllj`, `finalDendaSwdkllj`, `finalMutasiKeluar`, `finalMutasiMasuk`, `finalBiayaLainnya`, `costBreakdown`, `customCostItems`, `messengerComponentProgress`).
- **Validasi Aritmetika & Anomali Stage 5 (`orderService.ts:4848–4989`):**
  - `expectedTotal = resolvedBiayaJasa + resolvedBiayaAntarJemput + resolvedBiayaLainnya + payload.finalBiayaSamsat`. Bila `payload.finalTotalBiaya !== undefined && payload.finalTotalBiaya !== expectedTotal` -> ditolak `400 INCONSISTENT_COST_PAYLOAD`.
  - Menyetel `isVerified: true`, `isCostVerified: true`, `stage5CostVerified: true`, `costCompletenessStatus: "VERIFIED"`.
  - Memperbarui `finance_invoices` (`totalTagihan`, `biayaSamsat`, `biayaJasa`, `pendapatanJasa = resolvedBiayaJasa`, `costVerificationStatus = "VERIFIED"`, `isDraftEstimate = false`).
  - **Deteksi Anomali `S > T`:** Bila `updatedTotalBiaya > 0 && payload.finalBiayaSamsat > updatedTotalBiaya`, menandai `isFinancialAnomaly = true` (`"BIAYA_SAMSAT_MELEBIHI_TAGIHAN"`).

### 3.3 Pelacakan Histori Revisi Biaya (`costRevisionTracker.ts` & `dbOrderCostRevisionRepository.ts`)
- **Penyimpanan:** Disimpan di tabel relasional `order_cost_revisions`, **dihapus dari `orders.data_json`** saat `saveOrder`/`updateOrder` (`dbOrderRepository.ts:449, 685`), lalu dihidrasi ulang ke `order.costChangeRevisions` saat dibaca (`L214`).
- **Dua Pemicu Pencatatan:**
  1. `recordUpdateOrderCostRevisions` (`costRevisionTracker.ts:75–201`, lewat `PUT /orders/:orderNo`): melacak perubahan `messengerComponentProgress` & `customCostItems`, menyetel `sourceLayer = "MESSENGER" | "ADMIN"` dan `approvalStatus = "MENUNGGU_PERSETUJUAN"`. Melewati `newPrice === 0` bila `oldPrice <= 0` serta melewati usulan berurutan bernilai sama dari `sourceLayer` sama.
  2. `recordStage5VerificationRevisions` (`L203–407`, lewat `POST /verify-cost`): mencatat revisi `ADMIN` (`stage = 5`) untuk `pkb-pokok`, `swdkllj`, `denda-swdkllj`, `biaya-jasa`, `biaya-antar-jemput`, `biaya-lainnya`, dan `itemReconciliations` bila nilai berbeda dari referensi sebelumnya (mengabaikan Rp 0).
- **Persetujuan Stage 6:** `approvePendingRevisions` mengubah semua baris `MENUNGGU_PERSETUJUAN` menjadi `DISETUJUI` saat Stage 6 menyetujui dokumen (`approveOrderDocuments` stage 6) atau meloloskan order ke Stage 7 (`advanceOrder`).

---

## 4. Matriks Rekonsiliasi Biaya & Kesenjangan Lapisan (*Cost Reconciliation Matrix*)

| Lapisan / Sumber Data | Definisi Biaya Samsat (`COGS`) & Profit | Perilaku Saat `PARTIAL_ESTIMATE` | Perilaku Saat Anomali `S > T` | Perbedaan / Dampak (`BL-DISC-*`) |
|---|---|---|---|---|
| **Server: `canonicalInvoiceCalculator.ts`** | Proporsional: `alpha = S / T`, `matchedCOGS = min(S, round(alpha * eligiblePayment))` | Jika *unconfigured*, dikendalikan di layer pemanggil (`getProfitList`) | `isCostAnomaly = T > 0 && S > T` -> `grossProfit = 0`, `profitStatus = "HOLD_ANOMALY"` | Basis SSoT perhitungan invoice (`50-FINANCE-BUSINESS-LOGIC.md`). |
| **Server: `dbFinanceRepository.getProfitList`** | Sama seperti `canonicalInvoiceCalculator`, plus pembagian proporsional per `paymentMethodId` | `holdStatus = "HOLD_COST_PENDING"`, `profit = 0`, `matchedCOGS = 0` | `holdStatus = "HOLD_ANOMALY"`, `profit = 0`, `matchedCOGS = 0` | Mengecualikan invoice karantina (`INV-1026-080`, `>= 5M`) & order batal. |
| **Shared/Server/Client: `labaRugiCanonical.ts`** | Memakai `eligiblePayment - matchedCOGS` hanya pada invoice lolos Guard 5 (`S <= T`) & Guard 6 (`!pending`) | Masuk ke `pendingProfit = max(0, T - S)`, bukan `grossProfit` | Masuk ke `anomalyInvoices` & ditahan (`recognizedRevenue = 0`) | Mengecek `inv.payoutHistory` untuk `statusVerifikasi` padahal histori bayar ada di `riwayatPembayaran` (`BL-DISC-17`). |
| **Client: `ApiFinanceProvider.deriveProfitFromInvoices`** *(fallback offline)* | Proporsional dasar pada invoice lokal | Menandai `S === 0 && !isExplicitZero` sebagai `HOLD_COST_PENDING` | **TIDAK mendeteksi `S > T` (`HOLD_ANOMALY`)** | Profit fallback dapat menyimpang dari `/finance/profit` (`BL-DISC-18`). |
| **Client: `financeStore.getProfitList()`** | Memanggil `calculateInvoiceProfitMetrics` (`recognizedRevenue - full S`, bukan proporsional!) | Mengikuti status item | Jika `grossServiceMargin < 0` dan `item.profit === 0`, **menimpa `item.profit` menjadi angka negatif** | Berlawanan langsung dengan `HOLD_ANOMALY = 0` di server (`BL-DISC-18`). |
| **Client: `ProfitReconciliationView.tsx` & `penjualanContractData.ts`** | Jatuh ke `salesUangMasuk - salesBiayaSamsat - salesBiayaLainnya` | Jika `matchedProfit` berstatus `HOLD_COST_PENDING` atau belum diverifikasi, tampilkan `salesProfitRaw` tanpa ditahan | Tidak menahan `S > T` pada fallback | Menampilkan angka laba mentah sebelum verifikasi biaya & memotong `biayaLainnya` terpisah (`BL-DISC-18`). |
| **Proyeksi `orders.data_json` vs `finance_invoices`** | `orders` menyimpan `costSnapshot` + `final*` + `cost_completeness_status` SQL | `verifyInvoicePaymentAtomic` (`financeRoutes` `/verify`) **tidak** menyinkronkan `orders.data_json.payment` maupun kolom SQL `finance_invoices` | — | `DataPenjualan` yang membaca `orders.data_json` tetap basi setelah verifikasi via `/finance/invoices/:id/.../verify` (`BL-DISC-15`). |

<!-- PART_OPENER: Part III: Finance, Transaction Integrity & Master Data Rules (Phase G) -->

# Chapter 12: Finance Business Logic & 7 Formula Groups (FIN-*) {#ch-50}

<div class="source-trace">Primary Source: docs/technical-documentation/50-FINANCE-BUSINESS-LOGIC.md</div>


## 1. Peta Dependensi Keuangan (*Finance Dependency Diagram*)

<!-- DIAGRAM: D-50-01 | Peta Dependensi Keuangan (*Finance Dependency Diagram*) (Source: 50-FINANCE-BUSINESS-LOGIC.md) -->


---

## 2. Katalog Lengkap Formula Keuangan (*Finance Formula Catalog*)

| Formula ID | Rumus / Ekspresi Aktual | Input | Source Evidence | Kondisi & Aturan |
|---|---|---|---|---|
| **`FIN-INV-01`** | Pembulatan rupiah per input: `T = max(0, round(totalTagihan))`, `S = max(0, round(biayaSamsat))`, `basePaid = max(0, round(basePaid))`. Hanya baris `verified` (`status_verifikasi === "TERVERIFIKASI"`, tidak `is_void`, lolos isolasi `order_no`/`invoice_no` & dedup `kas_kantor_id` + `idempotency_key`) yang dijumlah: `verifiedPaid = verified.length > 0 ? sum(round(p.nominal)) : basePaid`. | `totalTagihan`, `biayaSamsat`, `basePaid`, `invoice_payments[]` | `canonicalInvoiceCalculator.ts:73–204` | Baris duplikat `kas_kantor_id` / `idempotency_key` atau beda `order_no`/`invoice_no` dikarantina (`CROSS_ORDER_MISMATCH`, `DUPLICATE_KAS_LEDGER_EVENT`, dll.). |
| **`FIN-INV-02`** | `sisaTagihan = max(0, T - verifiedPaid)`<br>`overpayment = max(0, verifiedPaid - T)`<br>Status: `overpayment > 0` -> `"OVERPAID"`; `sisaTagihan === 0 && (T > 0 \|\| isExplicitZero)` -> `"PAID"`; `verifiedPaid > 0` -> `"PARTIAL"`; else `"UNPAID"`. | `T`, `verifiedPaid`, `isExplicitZero` | `canonicalInvoiceCalculator.ts:207–226` | Invoice `CANCELLED` dilewati oleh `applyCanonicalCalculation` agar nilai `overpayment` pembatalan tetap utuh. |
| **`FIN-INV-03`** | `recognizedRevenue = min(verifiedPaid, T)`<br>`isCostAnomaly = T > 0 && S > T`<br>`alpha = T > 0 ? S / T : 0`<br>`matchedCOGS = min(S, round(alpha * recognizedRevenue))`<br>`grossProfit = isCostAnomaly ? 0 : max(0, recognizedRevenue - matchedCOGS)` | `T`, `S`, `verifiedPaid` | `canonicalInvoiceCalculator.ts:232–245` | `overpayment` dikecualikan dari `recognizedRevenue` karena bersifat kewajiban pengembalian (*custodial liability*). |
| **`FIN-CBK-01`** | **Pencairan `KELEBIHAN`:** `remainingRefund = max(0, totalLiability - effectivePriorRefunded)`; setelah bayar `nominalToPay <= remainingRefund`: `uangMasuk = max(0, grossPaid - newRefundedAmount)`, `refundStatus = newRemainingRefund === 0 ? "PROCESSED" : "PARTIALLY_REFUNDED"`.<br>**Pencairan `KOMISI`:** `remainingCashback = max(0, totalCashback - effectivePriorCashback)`, set `cashbackStatus = "REALIZED"`. | `overpayment`, `cashback`, `payoutHistory[]`, `nominalToPay` | `financeService.ts:1512–1649` | Mewajibkan OCC `expectedVersion === payoutVersion` & `idempotencyKey`. `completeCashback` menuntut `cashbackStatus === "REALIZED"` & `refundStatus === "PROCESSED"` + `remainingRefund <= 0`. |
| **`FIN-KAS-01`** | **Kas Kantor:** Urut `substr(tanggal,1,10) ASC, created_at ASC, id ASC`; `runningSaldo += debit - kredit`.<br>**Kas Messenger:** Dipartisi per `messenger_id`, urut kronologis sama; `runningTotal += debit - kredit`. | Baris `kas_kantor` / `kas_messenger` | `cashLedgerCalculationService.ts:10–48` | Penambahan `kredit > 0` wajib cukup saldo (`INSUFFICIENT_OFFICE_BALANCE` / `INSUFFICIENT_MESSENGER_BALANCE`); `update`/`delete` melempar `409 NEGATIVE_BALANCE_VIOLATION` bila ada baris berikutnya jatuh `< -0.001` (`< 0`). |
| **`FIN-PRF-01`** | Pada filter `paymentMethodId`, invoice dengan multiple metode pembayaran diskalakan proporsional:<br>`ratio = matchedNominal / totalBreakdownNominal`<br>Skala diterapkan ke `uangMasuk`, `eligiblePayment`, `matchedCOGS`, dan `profit`. | `paymentBreakdown[]`, `filterMethodId` | `dbFinanceRepository.ts:571–592` | Invoice karantina (`INV-1026-080`, `ORD-1026-080`, `totalTagihan >= 5_000_000_000`) & batal dikeluarkan. |
| **`FIN-PNL-01`** | **Laba Rugi Kanonis (`computeCanonicalLabaRugi`):**<br>`grossRevenue = sum(recognizedRevenue lolos Guard 5 & 6)`<br>`totalBiayaSamsat = sum(matchedCOGS)`<br>`totalPendapatanJasa (grossProfit) = max(0, totalPemasukan - totalBiayaSamsat)`<br>`totalBebanOperasional = pengeluaranKantor + pengeluaranMessenger + realizedCashback`<br>`totalPengeluaran = totalBebanOperasional + totalBiayaSamsat`<br>`labaRugiBersih (netProfit) = totalPendapatanJasa - totalBebanOperasional` | Invoice valid, `kas_kantor`, `kas_messenger`, `pengeluaran`, rentang periode WIB | `labaRugiCanonical.ts:250–992`, `datePeriod.ts:242–422` | Periode disaring setengah terbuka `[startMs, endMs)` pada zona waktu **Asia/Jakarta (UTC+7)**. Timestamp SQLite `YYYY-MM-DD HH:MM:SS` digeser `+7h`; tanggal kalender dianggap `00:00:00 WIB`. |

---

## 3. Aturan Pembayaran, Verifikasi, Cashback, Kas, Void & Permanent Delete

### 3.1 Pembayaran & Dua Jalur Verifikasi (`BL-DISC-15`)
- **Syarat Kelayakan (`assertOrderPaymentEligible`, `financeService.ts:102–166`):** Dilewati hanya bila order berstatus selesai/arsip (`currentStep >= 8`, dll.). Selain itu, pembayaran menolak `PARTIAL_ESTIMATE` tanpa `isCostVerified` (`400 COST_VERIFICATION_REQUIRED`), serta baik pembayaran maupun cashback mewajibkan `hasFinalCost` (`400 FINAL_COST_NOT_SET`) dan persetujuan Stage 6 SVP (`400 SUPERVISI_NOT_APPROVED`).
- **Pencatatan (`recordPayment`, `financeService.ts:168–504`):**
  - Membekukan `payment_method_snapshot` dari tabel aktif `payment_methods`.
  - Jika invoice warisan memiliki `lockedPaid > 0` namun nol baris `TERVERIFIKASI` di `invoice_payments`, menyisipkan baris sintetis `legacy-base-${invoiceNum}` terlebih dahulu agar `calculateCanonicalInvoiceTotals` tidak kehilangan angka terbayar lama.
  - Mode `autoVerify: true` (yang dikirim oleh UI `FinanceContent.tsx:1053`) langsung berstatus `TERVERIFIKASI` dan membukukan `kas_kantor` Debit (`PEMBAYARAN_INVOICE`). Jika false, berstatus `MENUNGGU_VERIFIKASI` / `MENUNGGU_BUKTI` tanpa memengaruhi kas maupun `sisa`.
- **Dua Implementasi Verifikasi Pembayaran (`BL-DISC-15`):**
  1. `verifyInvoicePaymentAtomic` (`invoicePaymentVerificationService.ts:117–441`, rute `/api/finance/invoices/:id/payments/:paymentId/verify` & `/verify-payment`): memposting `kas_kantor` (`kategori: 'Invoice Payment'`), mengupdate `invoice_payments`, **tetapi TIDAK mengupdate kolom SQL `finance_invoices` maupun `orders.data_json.payment`**. Akibatnya bacaan dari `orders.data_json` tetap tertinggal sampai pembacaan ulang invoice via `applyCanonicalCalculation`.
  2. `financeService.verifyPayment` (`financeService.ts:512–976`, rute `/api/orders/:orderNo/verify-payment` yang dipakai UI): memposting `kas_kantor` (`kategori: 'PEMBAYARAN_INVOICE'`), mengupdate `invoice_payments`, **sekaligus memperbarui `finance_invoices` dan `orders.data_json.payment`**.

### 3.2 Cashback, Refund, `completeInvoice`, & *Void Reversal*
- **Cashback / Refund:** `payoutCashback` mewajibkan `expectedVersion` (OCC) dan memposting `kas_kantor` Kredit (`Pengembalian Kelebihan Bayar` / `Cashback`), mengurangi `uangMasuk` untuk `KELEBIHAN`, dan menginkremen `payoutVersion`. `completeInvoice` (`financeService.ts:1907–2046`) memeriksa kecocokan antara `payoutHistory` bertipe `KELEBIHAN` dengan baris fisik `kas_kantor` Kredit yang tidak dibatalkan/`[VOID]` sebelum mengarsipkan tagihan `OVERPAID` menjadi `billingStatus = "COMPLETED"`.
- **Aturan *Void* (SVP `administrator` only, `reason >= 10` char):**
  - `voidInvoicePayment` (`financeService.ts:2055–2238`): memposting baris **Kredit** pembalik `[BATAL/VOID]` di `kas_kantor`, menandai `invoice_payments.is_void = 1, status_verifikasi = "VOID"`, lalu menghitung ulang `finance_invoices` dan `orders.data_json.payment`. *(Catatan `BL-DISC-20`: sinkronisasi `orders.data_json.payment.paymentRecords` memakai fallback pencocokan nominal saat `r.id` tidak sama dengan `idempotency_key`, sehingga berisiko menandai record salah bila ada dua pembayaran bernominal kembar.)*
  - `voidCashbackPayout` (`financeService.ts:2246–2445`): terblokir jika `cashbackCompletionStatus === "COMPLETED"` (`409 CASHBACK_ALREADY_COMPLETED`); memposting **Debit** pembalik di `kas_kantor`, menandai record payout `"VOIDED"`, dan menghitung ulang saldo sisa cashback/refund tanpa menyentuh `payoutVersion`.

### 3.3 Proteksi Buku Kas (`MODAL_AWAL`, `SYSTEM_ENTRY_PROTECTED`) & *Permanent Delete*
- **`MODAL_AWAL` (`financeService.ts:1029–1058, 1208–1257`):** Pembuatan entri `MODAL_AWAL` dibatasi ke `administrator`/`admin` (di route hanya `administrator`/`finance`, efektif khusus SVP) dan bebas kewajiban `payment_method_id`. Namun `updateKasKantor` **belum mencegah `finance` menyunting baris `MODAL_AWAL` (`id === 1`) atau mengubah `kategori` entri menjadi `MODAL_AWAL`**.
- **Proteksi Jurnal Sistem (`SYSTEM_ENTRY_PROTECTED`):** `updateKasKantor`, `deleteKasKantor`, `deletePengeluaran`, `updateKasMessenger`, dan `deleteKasMessenger` menolak sunting/hapus pada baris yang direferensikan `invoice_payments.kas_kantor_id` atau `messenger_reimbursements.(kas_messenger_id|pengeluaran_id)`, atau berawalan keterangan sistem (`"Pembayaran: INV-"`, `"[VOID"`, `"[BATAL"`, dll.).
- **Permanent Delete (`permanentDeleteService.ts:42–270`, `BL-DISC-21`):**
  - Tidak menggunakan tabel `deletion_ledger` (tabel tersebut **tidak ada di skema**). Snapshot `SELECT *` penuh sebelum dihapus disimpan di **`audit_logs`** (`action = 'PERMANENT_DELETE'`), dan kunci UUID disimpan di **`idempotency_keys`** (`PERMANENT_DELETE::<TABLE>::<uuid>`).
  - Menolak hapus `MODAL_AWAL`/`id == 1` (`400 CANNOT_DELETE_INITIAL_CAPITAL`), menolak pembayaran terverifikasi (`409 CANNOT_DELETE_VERIFIED_PAYMENT`), menolak reimbursement aktif selain `draft`/`rejected`/`Ditolak` atau tertaut kas/pengeluaran (`409`), serta memverifikasi `assertNoSubsequentNegativeBalance` (`409 NEGATIVE_BALANCE_VIOLATION`).

---

## 4. Matriks Rekonsiliasi & Pengecualian Keuangan

| Mekanisme / Area | Kondisi Pemicu / Pengecualian | Perilaku Aktual Server vs Klien (`BL-DISC-*`) |
|---|---|---|
| **Quarantine & Anomali Laba Rugi** | `INV-1026-080`, `ORD-1026-080`, `totalTagihan >= 5_000_000_000`, atau `biayaSamsat > totalTagihan` (`S > T`), atau `PARTIAL_ESTIMATE` | Server & `computeCanonicalLabaRugi` mengeluarkan dari `grossProfit`/`normalizedInflows` (`profit = 0`). Namun `financeStore.recomputeLabaRugi` memanggil `computeCanonicalLabaRugi` tanpa `kasKantor` (`BL-DISC-17`), `financeStore.getProfitList` mengubah `S > T` `0` menjadi minus, dan `LabaRugiStatementView` memakai `Math.max` terhadap invoice mentah di tabel Penjualan (`BL-DISC-18`, `BL-DISC-19`). |
| **Deteksi Receipt vs Payout pada `computeCanonicalLabaRugi`** | Ada entri di `inv.payoutHistory` vs tidak ada | Baris `labaRugiCanonical.ts:328–335` memfilter `inv.payoutHistory` berdasarkan `statusVerifikasi === "TERVERIFIKASI"`, padahal `payoutHistory` menyimpan pencairan cashback (`PROCESSED`/`VOIDED`) sedangkan bukti bayar pelanggan ada di `riwayatPembayaran` (`BL-DISC-17`). |
| **Transfer Antar Kas Langsung** | `POST /api/finance/transfer/messenger-to-office` atau `/office-to-messenger` | Permanen dimatikan dengan HTTP `410 TRANSFERS_DISABLED` (`financeService.ts:3117–3128`). |
| **Soft-Reversal Repository Delete vs Permanent Delete** | `dbFinanceRepository.deleteKasKantor` vs HTTP `DELETE /finance/kas-kantor/:id` | HTTP controller memanggil `permanentDeleteService` (hapus fisik + `audit_logs` + recalculate kronologis). Jalur repository lama `deleteKasKantor` menyisipkan baris `[VOID] Reversal` tanpa `recalculateKasKantorRunningBalances` (`BL-DISC-20`). |

# Chapter 13: Transaction Integrity, Idempotency, OCC & Mutation Protection {#ch-51}

<div class="source-trace">Primary Source: docs/technical-documentation/51-TRANSACTION-INTEGRITY-MUTATION-PROTECTION.md</div>


## 1. Diagram Siklus Hidup Mutasi & Perlindungan Konkurensi (*Mutation Protection Lifecycle*)

<!-- DIAGRAM: D-51-01 | Diagram Siklus Hidup Mutasi & Perlindungan Konkurensi (*Mutation Protection Lifecycle*) (Source: 51-TRANSACTION-INTEGRITY-MUTATION-PROTECTION.md) -->


---

## 2. Batas Transaksi SQLite (`server/src/database/db.ts`) & Pengecualian (*Outliers*)

1. **Konfigurasi Koneksi (`L186–192`):** Menetapkan `PRAGMA journal_mode = WAL;`, `PRAGMA foreign_keys = ON;`, dan `PRAGMA busy_timeout = 5000;`. `PRAGMA synchronous` tidak disetel eksplisit (memakai bawaan WAL SQLite).
2. **`runInTransaction(fn, customDb)` (`L236–370`):**
   - **Isolasi Depth & Karantina Koneksi:** Melacak kedalaman per instance dengan `_txDepthMap` (`WeakMap`) dan menandai koneksi gagal rollback dengan `_corruptedConnections` (`WeakSet`, menolak penggunaan ulang dengan `[FATAL_TRANSACTION_CORRUPTION]`).
   - **Larangan Async Ketat:** Menolak `AsyncFunction` sebelum eksekusi (`[TRANSACTION_ASYNC_NOT_SUPPORTED]`) dan me-*rollback* bila nilai balik berupa *Promise/thenable*.
   - **Top-Level (`depth === 0`):** Membuka **`BEGIN IMMEDIATE;`** (mengambil *WAL write lock* sebelum bacaan/tulisan), baru menaikkan depth (`anti-poisoning`). Jika `ROLLBACK;` gagal, koneksi dikarantina, ditutup, dan `_db` dinolkan.
   - **Nested (`depth > 0`):** Memakai `SAVEPOINT sp_<depth>_<rand>` dan `RELEASE SAVEPOINT` / `ROLLBACK TO SAVEPOINT`.
3. **Penanganan `SQLITE_BUSY`:** Hanya `orderService.createOrderWithIdempotency` (`L1318–1320`) menangkap `SQLITE_BUSY` / kode `5` / `"database is locked"` menjadi **HTTP `503 SERVICE_UNAVAILABLE`**. Seluruh endpoint lain melemparkan error ke `errorHandler.ts` sehingga berujung **HTTP `500`** (`INTERNAL_SERVER_ERROR` di produksi).
4. **Pengecualian Transaksi (`Outliers`, `BL-DISC-24`):**
   - `permanentErasureService.ts:578, 866` mengeksekusi `BEGIN IMMEDIATE;` & `ROLLBACK;` mentah, melewati `_corruptedConnections` & `_txDepthMap`.
   - `transactionResetService.ts:535, 629` memakai `BEGIN TRANSACTION;` (deferred lock, bukan `BEGIN IMMEDIATE`).
   - `estimationService.ts:76–178`, `financeService.deleteKasMessenger` (`3096–3110`), dan `orderService.clearArchivedOrders` (`2866–2882`) melakukan tulisan repositori + audit log **di luar `runInTransaction`**.

---

## 3. Arsitektur Idempotensi & Occ (*Optimistic Concurrency Control*)

### 3.1 Perbandingan Idempotensi Lintas Endpoint (`idempotency_keys`)
Tabel `idempotency_keys` (`schema.ts:865–875`) menyimpan `(key PK, scope, user_id, request_hash, resource_id, response_json, created_at)` **tanpa kolom `expires_at`, tanpa TTL, dan tanpa job pembersihan berkala (`BL-DISC-23`)**.

| Endpoint | Wajib? | Format Key & Lookup | Hashing | Cek `user_id` | Kode Konflik | Catatan & Asimetri |
|---|---|---|---|---|---|---|
| `POST /api/orders` (`orderService.ts:473`) | Opsional (`X-Idempotency-Key` / `clientRequestId`) | Cek `CREATE_ORDER::${key}` lalu `key` tanpa prefiks. Pra-tx sisip `IN_PROGRESS` **tanpa prefiks**! | `buildCanonicalOrderPayload` SHA-256 *(beda dari `canonicalHasher.ts:162`)* | Ya (`403`), **tetapi dilewati pada cabang race polling `Atomics.wait`**! | **`422`** (`IDEMPOTENCY_CONFLICT`) | Asimetri kunci (`BL-DISC-22`): polling race `getStmt` tidak cocok jika baris awal berprefiks `CREATE_ORDER::`; transaksi menulis 2 baris sekaligus! |
| `POST /finance/invoices/:id/pay` | Opsional (`Idempotency-Key` / `X-` / body) | `PAYMENT_SUBMISSION::${key}` (+ fallback unprefixed) | `hashPaymentSubmissionPayload` SHA-256 | Ya (`403`, termasuk NULL untuk non-admin) | **`409`** | Replay nol-DML mengembalikan `getInvoiceById(id)`. |
| `POST /finance/.../verify` & `/verify-payment` | **Wajib UUID** (`400 MISSING_IDEMPOTENCY_KEY`) | Ketat `PAYMENT_VERIFICATION::${key}` di dalam transaksi | SHA-256 JSON 7 field termasuk `actorId` | Ya (`403`) + cek `resource_id === payment.id` | **`409`** | Mengembalikan `JSON.parse(response_json)` tersimpan. |
| `POST /orders/:orderNo/verify-payment` | Opsional (`idempotency-key` / body / `clientRequestId`) | `PAYMENT_VERIFICATION::${key}` | `hashPaymentVerificationPayload` SHA-256 | Cek `!==` bila terisi *(tidak tolak NULL `user_id`)* | **`409`** | Mengembalikan state live `{ order, invoice, payment, kasItem, isReplay: true }`. |
| `POST /finance/.../cashback-payout` | **Wajib** (`X-Idempotency-Key` / body) | Disimpan **tanpa prefiks** (`scope: "cashback_payout"`) | String mentah `${id}:${nom}:${pType}:...` *(bukan SHA-256)* | **Tidak dicek** (`BL-DISC-23`) | **`409`** | Re-query `getInvoiceById(id)`. |
| `POST /finance/.../cashback-complete` | Opsional | Disimpan **tanpa prefiks** (`scope: "cashback_complete"`) | String mentah `${id}:complete-cashback:${notes}` | **Tidak dicek** | **`409`** | Re-query `getInvoiceById(id)`. |
| `DELETE /finance/(kas-*\|pengeluaran)/:id` | **Wajib UUID** | `PERMANENT_DELETE::${TABLE}::${key}` | SHA-256 `{ table, id, reason, actorId }` | **`409 IDEMPOTENCY_KEY_ACTOR_MISMATCH`** | **`409`** | Replay nol-DML tanpa menulis audit log baru. |

### 3.2 Aturan Optimistic Concurrency Control (OCC)
- **`payoutCashback` (`financeService.ts:1479–1504`):** Wajib `expectedVersion` (body prioritas di atas header `X-Expected-Version`) dibandingkan terhadap `inv.payoutVersion ?? payoutHistory.length` -> `409 CONCURRENT_MODIFICATION`, lalu menaikkan `payoutVersion + 1`. *(Catatan: `voidCashbackPayout` tidak mengecek maupun menaikkan `payoutVersion`, `BL-DISC-23`.)*
- **`completeCashback` (`financeService.ts:1776–1789`):** OCC opsional (hanya jika `body.expectedVersion` dikirim; header `X-Expected-Version` tidak dibaca controller), menaikkan `payoutVersion + 1`.
- **`role_permissions` (`dbPermissionRepository.ts:310–381`):** OCC dual opsional (`expectedVersion !== currentVersion` dan fallback `lastUpdatedAt !== row.updated_at`) -> `409 CONCURRENCY_CONFLICT`.
- **Modul Tanpa OCC (`last-write-wins`):** `PUT /api/orders/:orderNo`, `estimation_templates`, dan `pricing` tidak memakai version lock.

---

## 4. Matriks Mekanisme Perlindungan Mutasi (*Protection Mechanism Matrix*)

| Lapisan | Mekanisme | Cakupan | Garansi Nyata vs Batasan (Static Verification) |
|---|---|---|---|
| **Backend SQLite** | `runInTransaction` (`BEGIN IMMEDIATE` / `SAVEPOINT`) + Karantina | Mutasi Order, Finance, RBAC, Permanent Delete | **Terbukti atomik & serialisasi penulisan SQLite** pada koneksi tunggal (`busy_timeout=5000`); *outlier* raw SQL / non-tx tetap ada (`BL-DISC-24`). |
| **Backend API** | `idempotency_keys` + OCC (`payoutVersion` & `role_permissions`) | Pembuatan Order, Bayar/Verifikasi, Payout/Complete Cashback, Delete Permanen, RBAC | **Terbukti anti-duplikasi & anti-lost-update** pada jalur terkait; kunci tanpa TTL, `CREATE_ORDER::` punya celah race `IN_PROGRESS`, cashback tanpa cek `user_id` (`BL-DISC-22`, `BL-DISC-23`). |
| **Frontend Cross-Tab Payout** | `PayoutIntentManager` (`navigator.locks` + `localStorage` + `UNKNOWN_OUTCOME` + 7-attribute `reconcileWithInvoice`) | Cashback Payout (`FinanceContent.tsx:534–888`) | **Koordinasi UX + Proteksi Retry Lintas Tab:** Mencegah rotasi UUID pada timeout/5xx/429/408; jatuh ke `sessionStorage`/`memoryStore` (tanpa proteksi lintas tab) bila `localStorage`/Web Locks tak tersedia. |
| **Frontend Single-Tab Serialization** | `estimationStore.writeQueues` + `writeSeq`; `apiOrderProvider` `inFlightMutationCount` / `latestAppliedGetId`; `apiFinanceProvider` `mergeLedgerSnapshot`; `apiPricingProvider` `servicePricingMutationSeq` | Store & Provider | **Mencegah race lokal dalam 1 tab** dan mencegah stale GET menimpa mutasi terbaru; **tidak** mengunci antar-tab browser. |
| **Frontend Sync & Wrapper Legacy** | `useLiveSync` (`BroadcastChannel` + `45000ms` heartbeat); Wrapper *fire-and-forget* & optimis tanpa rollback | Refresh UI & aksi legacy (`deleteArchivedOrder`, `clearArchivedOrders`, `financeStore.resolveInvoice`, `pricingStore` mutation wrappers) | `sun89_order_mutated` tidak pernah dikirim (`dead listener`); `deleteArchivedOrder`, `clearArchivedOrders`, `financeStore.resolveInvoice` (tidak di-`await` oleh `completeInvoice`), `updatePengeluaran` (memori lokal saja), dan `updateSamsatPrice` dapat menyimpang diam-diam dari server (`BL-DISC-25`). |

# Chapter 14: Master Data & Messenger Operational Business Rules (BD-WF-01) {#ch-52}

<div class="source-trace">Primary Source: docs/technical-documentation/52-MASTER-DATA-MESSENGER-BUSINESS-RULES.md</div>


## 1. Aturan Bisnis & Ketergantungan Master Data (*Master Data Rules & Dependency Matrix*)

### 1.1 Layanan (`Services`), *Versioning* Persyaratan, & Imutabilitas Snapshot
- **8 ID Layanan Kanonik (`CANONICAL_SERVICE_IDS`, `serviceService.ts:11–20`):** `svc-perp-1th`, `svc-perp-5th`, `svc-mut-asal`, `svc-mut-antar`, `svc-balik-nama`, `svc-tarik-berkas`, `svc-duplikat-stnk`, `svc-lainnya`.
- **Aturan Mutasi & Proteksi Hapus:**
  - `nama_layanan` dikunci *read-only* pada `PUT /api/services/:id` (`serviceService.ts:54, 77`).
  - `requirements_version` bertambah `+1` **hanya** jika jumlah elemen atau isi string `requirements` berubah (`dbServiceRepository.ts:124–129`).
  - Ke-8 ID kanonik dilindungi mutlak dari penghapusan (`400 CANONICAL_SERVICE_PROTECTED`); ID non-kanonik melakukan *soft-deactivate* (`status_aktif = 0`) apabila dipakai di `orders`, `finance_invoices`, atau `service_pricing_configs` (`dbServiceRepository.ts:208–227`).
- **Dampak Hilir pada Order:** `buildServiceRequirementsSnapshot` (`serviceSnapshot.ts:17–54`) membekukan daftar persyaratan saat order dibuat (`serviceRequirementsSnapshot`), mengisolasi order aktif dari suntingan master berikutnya. Pengubahan layanan master **tidak** membatalkan `documentApproval` order yang sudah ada.
- **Diskrepansi UI (`BL-DISC-30`):** `serviceStore.ts` masih menyimpan alias mati `svc-blokir-stnk`, mengkhususkan `"CUSTOM_SERVICE"` untuk `svc-lainnya`, dan tidak membawa `requirements_version` pada interface `ServiceItem`.

### 1.2 Metode Pembayaran, Wilayah/Samsat, Karyawan & Pengguna
| Entitas | Aturan Validasi & Integritas Bisnis | Ketergantungan Hilir / Proteksi Hapus | Perbedaan / Fallback |
|---|---|---|---|
| **Metode Pembayaran** (`paymentMethodService.ts`) | Normalisasi ke `"Tunai"` atau `"Transfer Bank"`. **Singleton `Tunai`:** hanya 1 baris `Tunai` boleh `"Aktif"` (`409 DUPLICATE_TUNAI`; `bank="Tunai"`, rekening dikosongkan). **Transfer Unik:** wajib `bank`, `nama_rekening`, `nomor_rekening` (`409 DUPLICATE_ACCOUNT`). | `DELETE` mengecek 4 tabel (`kas_kantor`, `kas_messenger`, `pengeluaran`, `invoice_payments`) -> tolak keras `409 CANNOT_DELETE_REFERENCED_PAYMENT_METHOD` (tanpa auto-nonaktif). | `paymentMethodStore.ts` tidak melakukan validasi di klien dan tetap menuntut parameter `bank` di signature TS untuk `"Tunai"`, serta tidak membaca `sun89_auth_token` (`BL-DISC-30`). |
| **Wilayah & Kantor Samsat** (`samsatNaming.ts`, `mapsUrl.ts`, `wilayahController.ts`) | **`samsatNaming`:** Hilangkan duplikat awalan `"Samsat"`/`Kota`/`Kab.`; **pengecualian DKI Jakarta** memakai `Samsat <nama>` tanpa `"Kota"`; non-DKI memakai `Samsat Kota ...` / `Samsat Kab. ...`.<br>**`sanitizeGoogleMapsUrl`:** Wajib `http:`/`https:`, memblokir `javascript:`/`data:`.<br>**FK Wajib:** `kode_kabupaten_kota` wajib ada di `wilayah_administratif`. | `DELETE /samsat/offices/:id` diblokir (`409`) oleh 3 rujukan: `service_pricing_configs`, `samsat_operational_tariffs`, atau `orders` (`samsat_asal_id`, `samsat_tujuan_id`, `samsat_asal`). | UI tidak memanggil `/api/wilayah*` (memakai konstanta statis `wilayahIndonesiaData.ts`). |
| **Karyawan (`Employees`)** (`employeeService.ts`, `dbEmployeeRepository.ts`) | Auto-ID `EMP-${padStart(maxNum+1, 4)}`. Wajib `nik_ktp` 16 digit unik (`409 NIK_ALREADY_EXISTS`), `gaji_pokok >= 0`. Jika `createAccount`, sandi awal diambil dari DOB `DDMMYYYY` (fallback `"admin123"`). Non-SVP dilarang membuat/edit/hapus `SVP`. | `DELETE` memeriksa 3 tabel blocker (`messenger_reimbursements`, `payroll_history`, `messengers`) -> `400 ACTIVE_OPERATIONAL_BLOCKER` (arahkan ke Permanent Erasure). | `dbEmployeeRepository.update` tidak menyinkronkan `users.role` saat `jabatan` diubah (`SEC-11`). |
| **Pengguna (`Users`)** (`userService.ts`, `dbUserRepository.ts`) | Non-SVP dilarang kelola/reset SVP; dilarang hapus diri sendiri (`deleteUser`). `resetUserPassword` mengubah sandi ke DOB `DDMMYYYY` atau fallback **`"01011990"`** (berbeda dari fallback `"admin123"` di `createUser`/`employeeService`!). | `DELETE` memeriksa riwayat di 4 tabel (`messenger_reimbursements`, `kas_messenger`, `audit_logs`, `orders.data_json LIKE`). Jika ada riwayat -> *soft-deactivate* `"Nonaktif"` (`DEACTIVATE_USER`), selain itu *hard-delete*. | `validation.ts:690` menyimpan typo `"CLILEN"` pada daftar jabatan (`SEC-11`). |

---

## 2. Logika Operasional & Biaya Kurir (*Messenger Operational & Cost Rules*)

### 2.1 Penurunan Tugas & *Open Pool* dari `orders.data_json` (`messengerService.ts`)
- **Penurunan Tugas Selesai (`getAllCompletedTasksInternal`, `L897–1091`):** Menggabungkan order aktif + arsip (dedup by `orderNo`) untuk menurunkan hingga **4 tipe riwayat tugas**:
  1. `Jemput Dokumen` (`HIST-${orderNo}-PICKUP`): non-`Datang Langsung`, memiliki nama kurir, dan `pickupCompleted` / `Dokumen Sudah Tersedia` / `currentStep >= 3` / foto bukti.
  2. `Proses Samsat` (`HIST-${orderNo}-SAMSAT`): memiliki kurir Samsat, dan `samsatStatus === "Selesai"` / `currentStep >= 5` / foto / `samsatPickupCompletedAt`.
  3. `Pengantaran Dokumen` (`HIST-${orderNo}-DELIVERY`): bukan `"Ambil di Kantor"`, memiliki pengantar, dan `deliveryStatus === "Dokumen Diserahkan"` / `isReceived` / `currentStep >= 8`.
  4. `Jemput Hasil Samsat` (`HIST-${orderNo}-JEMPUT_HASIL-C${cycle}`): `samsatPickupStatus === "Dokumen Samsat Diterima di Kantor"` / `COMPLETED` / `samsatPickupCompletedAt`.
- **Aturan Kelayakan *Open Pool* (`isOrderEligibleForMessengerOpenPool`, `L1094–1173`):** Hanya muncul pada **Step 2**, **Step 4** (Samsat berjalan atau setelah Samsat selesai menunggu `Jemput Hasil Samsat`), dan **Step 7**, jika order tidak batal/arsip, slot belum diisi kurir asli (`hasRealCourierIdentity` mengabaikan `"-"`, `"emp-msg"`, `"emp-samsat"`, `"belum ditugaskan"`, `"datang langsung (loket)"`), dan `taskAcceptance` bukan `ACCEPTED`/`SUPERSEDED`/`PENDING` kurir nyata.
- **Pemangkasan Margin (`getMyTasks`, `L1241–1247`):** Backend secara eksplisit menolkan **`biayaJasa = 0` dan `finalBiayaJasa = 0`** pada seluruh objek order untuk peran kurir (mempertahankan `totalBiaya` dan `biayaSamsat`).

### 2.2 Mesin Status `taskAcceptance`, *Takeover*, *Auto-Spawn*, Mutasi, & *Zero Free-Text Notes* (`orderService.ts`)
| Aturan Operasional Kurir | Logika Aktual (`orderService.ts` / `samsatComponentSync.ts`) | Kode Error / Hasil |
|---|---|---|
| **Direct Assignment Exclusivity ("Right of First Refusal")** | Slot tugas yg sudah ditugaskan langsung ke `assignedOwnerId` menolak `/accept` oleh kurir lain (`403 FORBIDDEN`). Jika sudah `isLocked` oleh kurir lain -> `409 TASK_ALREADY_ACCEPTED`. Hanya pemilik atau admin dapat `/decline` (mengosongkan kurir & kembali ke pool). `reassign` (Admin/SVP) mereset `taskAcceptance[taskType]` ke `PENDING`. | `409 TASK_ALREADY_ACCEPTED`, `403 FORBIDDEN`, `400 TASK_SUPERSEDED` |
| **Takeover Admin (`completeSamsatProcess`)** | Jika `takeover: true && isAdminActor` (`admin`/`administrator`), melompati `validateSamsatCompletion`, menandai seluruh `samsatProcesses` -> `"Selesai"` & `messengerComponentProgress` -> `"COMPLETED"`, serta mencatat `takenOverBy`. *(Catatan `BL-DISC-29`: Backend tetap menulis `Proses Samsat` `COMPLETED` + `samsatMessenger` untuk `isAdminActor` walau `takeover === false`.)* | `200 OK` |
| **Auto-Spawn `Jemput Hasil Samsat`** | Selesainya Proses Samsat (`completeSamsatProcess` atau `updateOrder` `samsatStatus = "Selesai"`) otomatis menyisipkan `taskAcceptance["Jemput Hasil Samsat"] = { status: "PENDING", cycle: currentCycle }` & `samsatPickupStatus = "Belum Dijadwal"`. | Wajib selesai (`Dokumen Samsat Diterima di Kantor`) sebelum maju ke Stage 5. |
| **Mutasi Keluar & Masuk** | Layanan mutasi (`memerlukan_samsat_tujuan === 1` / `"mutasi"` / `"balik-nama"`) memfilter komponen ke `"Mutasi Keluar"` (`samsatAsalId`) vs `"Mutasi Masuk"` (`samsatTujuanId`). Key `mutasiKeluar*` & `mutasiMasuk*` diizinkan bagi kurir di `PUT` hanya jika kepemilikan `"SAMSAT"` & proses sudah mulai. | `400 SAMSAT_NOT_STARTED`, `403 FORBIDDEN` |
| **Zero Free-Text Notes (`BD-WF-01`)** | Seluruh endpoint tugas dan `PUT` menolak `note`/`notes`/`reason`/`catatanKendala` dari `role === "messenger"`. **Pengecualian tunggal:** `waitingReason` terstruktur saat mengubah status ke `"Pending"`/`"WAITING"` pada `updateMessengerTaskStatus`. | `400 MESSENGER_NOTES_NOT_ALLOWED` atau `403 FORBIDDEN` |

### 2.3 Aturan Bisnis & Formula *Reimbursement* Kurir (`messengerService.ts`)
| Aturan / Formula | Detail Implementasi & Kondisi | Source Evidence |
|---|---|---|
| **Larangan Kategori Pajak / Samsat** (`isSamsatOrTaxCategory`) | Menolak pengajuan maupun persetujuan reimbursement (`400 FORBIDDEN_REIMBURSEMENT_CATEGORY`) bila kategori ternormalisasi mengandung salah satu dari **15 pola**: `samsat`, `pajak`, `pkb`, `swdkllj`, `pnbp`, `stnk`, `bpkb`, `tnkb`, `plat`, `mutasi`, `baliknama`, `bbn`, `bbnkb`, `dendapajak`, `administrasisamsat`. | `messengerService.ts:112–133, 433–440, 552–558, 790–796` |
| **Mesin Status & Matematika Review Parsial** | Status awal `"Diajukan"`. Transisi ke `"Disetujui"` / `"Ditolak"` / `"Sedang Ditinjau"` (terminal bila `"Dibayar"` atau `"Ditolak"`). Pada `"Disetujui"`: `0 < finalApproved <= requestedAmt`, `finalRejected = rejectedAmount ?? max(0, requestedAmt - finalApproved)`, wajib `finalApproved + finalRejected <= requestedAmt`. | `messengerService.ts:524–631` |
| **Pencairan Terisolasi ke `kas_messenger`** | Hanya dari `"Disetujui"`; `amountToPay <= approvedCeiling` (`PAYOUT_EXCEEDS_APPROVED_AMOUNT` bila melebihi); cek `SUM(kredit) - SUM(debit) <= 0` di `kas_messenger` (`ALREADY_DISBURSED`). Membukukan `kas_messenger` Kredit (`out = amountToPay`, `payment_method_id = null`), **zero mutasi ke `kas_kantor`**. Sisa `approvedCeiling - amountToPay` tercatat sebagai `forfeitedRemainder`. | `messengerService.ts:752–891` |
| **Void Reimbursement (`administrator` only)** | Wajib `status === "Dibayar"` & `netDisbursed > 0`. Membukukan baris Debit pembalik (`kategori: "Reimbursement Reversal"`) ke **`kas_messenger`** saja dan mengembalikan status reimbursement ke `"Disetujui"`. | `messengerService.ts:638–747` |
| **Agregasi Statistik Kurir (`getMessengersWithStats`)** | Mengelompokkan transaksi terverifikasi per kurir dalam 3 *bucket* non-tumpang tindih: `"Dibayar"` (`totalDibayar += approved`), `"Disetujui"` (`totalDisetujuiBelumDibayar += approved`), dan `"Diajukan"`/`"Sedang Ditinjau"` (`totalMenunggu += amount`). | `messengerService.ts:230–264` |

---

## 3. Diskrepansi Logika Adapter Frontend vs Backend (`BL-DISC-26` – `BL-DISC-30`)

1. **Peta Kurir *Hardcoded* (`BL-DISC-26`):** `messengerTaskAdapter.ts:791–815, 2275` meng-*hardcode* 6 kurir (`"budi" -> "EMP-0004"`, `"andi" -> "EMP-0005"`, dll.), berbeda dari kueri dinamis tabel `employees` di Backend (kurir baru bernama depan mirip terblokir di UI reassign).
2. **Bug Tagihan & Terbayar di Riwayat Adapter (`BL-DISC-27`):** Backend memakai fallback tagihan `1.500.000` (`messengerService.ts:911`), sedangkan Frontend `messengerTaskAdapter.ts:581` membaca `order.payment?.totalBayar || tagihan` (properti aslinya adalah `dibayar`, dan `|| tagihan` membuat order belum bayar terbaca seolah sudah `Lunas` penuh di perhitungan adapter).
3. **Cakupan Riwayat, Pool, Reassign, & Mutasi Lokal (`BL-DISC-28`, `BL-DISC-29`):** `getMessengerTaskHistoryForEmployee` memindai Stage 8/arsip + `Jemput Hasil` saja (melewatkan `Jemput Dokumen`/`Proses Samsat` selesai pada order aktif Step 3–7); `deriveSingleTaskFromOrder` menampilkan slot di Step 1–7 padahal open-pool Backend hanya Step 2, 4, 7; `reassignMessengerTask` UI menimpa semua slot kurir tanpa mereset `taskAcceptance`; dan 7 mutasi (seperti `addAdditionalProcess` & `updateMessengerComponentPrice`) hanya berjalan lokal lewat `orderStore.updateOrder` tanpa API tersendiri serta menerima `note` kurir yang ditolak Backend.

# Chapter 15: Business Logic Discrepancies & Canonical Rules (BL-DISC-01–BL-DISC-30) {#ch-53}

<div class="source-trace">Primary Source: docs/technical-documentation/53-BUSINESS-LOGIC-DISCREPANCIES-CANONICAL-RULES.md</div>


## 1. Katalog Lengkap Diskrepansi Logika Bisnis (`BL-DISC-01` s.d. `BL-DISC-30`)

| ID | Area | Source Evidence | Actual Behavior | Layer | Alternative Behavior | Business Implication | Risk / Impact | Confidence | Status |
|---|---|---|---|---|---|---|---|---|---|
| **BL-DISC-01** | Order Approval Dokumen | `orderStore.ts:1459–1489`, `orderController.ts:220–231`, `orderService.ts:2612–2618` | Backend hanya mengekstrak `{ stage, snapshotDocs }` dan menyimpan `approvedDocsSnapshot` | Backend vs Frontend | Frontend mengirim `notes`, `approvedBy`, `approvedByRole` dan menyimpan lokal `snapshotDocs` + `stage5Notes`/`stage6Notes` | Catatan approval Stage 5/6 tidak pernah tersimpan di database | **Low** *(kehilangan metadata catatan)* | **Confirmed** | Confirmed from static inspection |
| **BL-DISC-02** | Order Stage 8 -> Finance | `orderStore.ts:868–877, 948–957`, `orderService.ts:2060–2356` | `orderService.advanceOrder` Stage 8 tidak menyentuh `finance_invoices` | Backend vs Frontend | `orderStore` menyetel `financeStore` `collectionStatus` menjadi `JATUH_TEMPO`/`LUNAS` secara lokal | Status penagihan (`collectionStatus`) dapat berbeda antara sesi lokal vs hasil muat ulang DB | **Low** *(drift tampilan penagihan)* | **Confirmed** | Confirmed from static inspection |
| **BL-DISC-03** | Order Stage 5 `syncFinalCostToFinance` | `OrderTracking.tsx:2154, 2204`, `apiOrderProvider.ts:745–794` | `POST /verify-cost` memperbarui biaya order & invoice secara atomik | Frontend redundant path | `OrderTracking` memanggil `syncFinalCostToFinance` -> `PUT` yg seluruh field sensitifnya dihapus `sanitizeUpdatesForPut` | Panggilan `PUT` lanjutan menjadi no-op/kosong meski tetap berjalan | **Low** *(redundansi jaringan)* | **Confirmed** | Confirmed from static inspection |
| **BL-DISC-04** | Buat Order, `Datang Langsung`, & Optimistic Order | `BuatOrder.tsx:1332–1360`, `orderStore.ts:381–630`, `orderService.ts:646–907`, `OrderTracking.tsx:1121` | Backend mengabaikan `noInvoice`/snapshot klien, meminta `totalBiaya > 0`, dan `BuatOrder` tidak mengirim `biayaLainnya` di akar | Backend vs Frontend | `orderStore` membuat `ORD-`/`INV-`/snapshot/`totalEstimasi=0`/`swdkllj=143000` optimis; `OrderTracking` punya handler Stage 1 `Datang Langsung` meski creation sudah di Stage 3 | `orders.biaya_lainnya` tersimpan `0` padahal `costBreakdown` memiliki nominal custom; perbedaan label sementara sebelum sync | **Medium** *(data akar biaya lainnya hilang)* | **Confirmed** | Confirmed from static inspection |
| **BL-DISC-05** | Order Archive, Cancel, Correction & `NOT_REQUIRED` | `dbOrderRepository.ts:148, 870`, `apiOrderProvider.ts:1183, 1277`, `orderService.ts:165–209, 2790` | Backend memakai `"Selesai (Arsip)"`, menolak `reason` batal kosong, menormalisasi `"NOT_REQUIRED"` ke `"NOT_STARTED"` (blok Stage 4), & koreksi belum terhubung UI | Backend vs Frontend + Unused logic | `apiOrderProvider` memakai `"Dokumen Telah Diterima"` & default reason; `rollbackOrder`, `cancelOrder`, & `/order-corrections` belum dipakai UI | Komponen Samsat bertanda `"Tidak Diperlukan"` tetap memblokir keluar Stage 4; fitur koreksi/cancel belum tersedia di UI | **Medium** *(hambatan transisi Stage 4 & fitur mati)* | **Confirmed** | Confirmed from static inspection |
| **BL-DISC-06** | Authority Review Koreksi Order | `orderCorrectionService.ts:133–135, 217`, `financeService.ts:2063` | `reviewCorrection` mengizinkan `admin` dan `administrator` | Backend Service vs Service | Saat order memiliki pembayaran aktif, `reviewCorrection` memanggil `voidInvoicePayment` yg hanya mengizinkan `administrator` | `admin` selalu gagal `403 FORBIDDEN` ketika menyetujui koreksi order yang sudah dibayar | **Medium** *(kegagalan alur koreksi order berbayar)* | **Confirmed** | Confirmed from static inspection |
| **BL-DISC-07** | Pembulatan & Atribusi `roundingDelta` | `publicPricingEstimator.ts:588–605`, `BuatOrder.tsx:654–900`, `pricingStore.ts:3805` | `publicPricingEstimator` menjumlahkan seluruh komponen lalu membulatkan ke atas ke `kelipatanPembulatan` dan menambah `roundingDelta` ke `totalBiayaSamsat` | Server Public vs BuatOrder vs Store | `BuatOrder` membulatkan hanya `totalEstimasi` template lalu menambah kurir/lainnya/Samsat mentah; `pricingStore.calculateOrderCost` tidak membulatkan sama sekali | Total akhir & nilai `biayaSamsat` berbeda beberapa ratus rupiah antara estimator publik, `BuatOrder`, dan layanan non-template | **Medium** *(selisih penagihan vs simulasi)* | **Confirmed** | Confirmed from static inspection |
| **BL-DISC-08** | Item `ADMIN` Tahunan & Manual SWDKLLJ | `BuatOrder.tsx:601–852`, `defaultTemplates.ts:168, 422`, `publicPricingEstimator.ts:494–537` | `publicPricingEstimator` memasukkan semua item `ADMIN` (`jr`, `stnk-hilang`, `cetak-skp`) & menerima `nominalSwdkllj` manual | Server Public vs Frontend `BuatOrder` | `BuatOrder` tahunan hanya memasukkan `cetak-skp` ke `biayaSamsat` dan tidak mengirim `nominalSwdkllj` ke `manualValues` template | Perhitungan pajak/admin awal di admin UI berbeda dari API publik pada kasus manual SWDKLLJ / item admin tambahan | **Medium** *(ketidaksinkronan kalkulasi komponen)* | **Confirmed** | Confirmed from static inspection |
| **BL-DISC-09** | Fallback Config, `allowExplicitZero`, & Deduplikasi | `publicPricingEstimator.ts:332, 418, 576`, `pricingStore.ts:2216–2235, 2498`, `BuatOrder.tsx:492–513` | `publicPricingEstimator` mematikan fallback lintas Samsat, membuang tarif Rp 0 (`allowExplicitZero: false`), & melakukan deduplikasi nama di `rincianResmi` | Server Public vs Frontend `BuatOrder`/`pricingStore` | Frontend memakai fallback config Samsat pertama, mempertahankan item Rp 0 eksplisit, & tidak mendeduplikasi nama komponen | Kemungkinan perbedaan komponen Samsat aktif & biaya antara order web publik dan order admin untuk layanan/kantor sama | **Low** *(variasi komponen estimasi)* | **Confirmed** | Confirmed from static inspection |
| **BL-DISC-10** | `includesInTotal` & `batchReplicateServicePricing` | `pricingStore.ts:3007–3025, 3791`, `dbPricingRepository.ts:529–652` | `dbPricingRepository` `isCustomOffice` mengabaikan `biayaJasaR2`/`khususR4Enabled`/`khususR2Enabled`, melewati `biayaLainnya` saat `PRESERVE_EXISTING_CUSTOM`, & menulis `biayaPengurusanKhusus` sebagai angka | Repository vs Frontend Store | `pricingStore.calculateOrderCost` mengabaikan `includesInTotal === false`, sedangkan `isCustomRow` lokal memeriksa field R2/khusus dan tetap menggabungkan `biayaLainnya` | Replikasi massal biaya layanan menghasilkan status custom/isi `data_json` yang sedikit berbeda antara DB dan state UI sementara | **Low** *(drift replikasi konfigurasi)* | **Confirmed** | Confirmed from static inspection |
| **BL-DISC-11** | Template `R2 Mutasi AS` & Biaya Jasa Simulator | `defaultTemplates.ts:1773–1985`, `Estimator*.tsx`, `pricingResolver.ts:266–278` | `DEFAULT_R2_MUTASI_AS_TEMPLATE` tidak memiliki item `opsen-pkb` yg ada di 5 template BBN/Mutasi lainnya | Domain Template vs Simulator vs Resolver | Simulator berdiri sendiri memakai `template.biayaJasa`, sedangkan `BuatOrder` & `publicPricingEstimator` menimpa via `SERVICE_STANDARD_BASELINES` | Nilai simulasi `Estimator*` (mis. 5Th/BBN/Mutasi) tidak sama dengan total estimasi aktual saat membuat order | **Medium** *(ekspektasi harga simulator vs order)* | **Confirmed** | Confirmed from static inspection |
| **BL-DISC-12** | Tabel Baseline Harga Ganda & Warisan `biaya_layanan` | `seed.ts:584–592`, `dbPricingRepository.ts:9–33`, `pricingResolver.ts:266–278` | `SERVICE_STANDARD_BASELINES` menyimpan baseline R4+R2, sedangkan `SERVICE_CANONICAL_BASELINES` hanya menyimpan R4 | Legacy Schema/Seed vs Active Domain | `seed.ts` masih mengisi tabel `biaya_layanan` dengan tarif lama & konstanta `opsen_pkb_daerah: 0.66` yang tidak dibaca runtime | Kebingungan bagi pengembang yang membaca skema `biaya_layanan` tanpa menelusuri `service_pricing_configs` | **Low** *(kode/tabel mati)* | **Confirmed** | Confirmed from static inspection |
| **BL-DISC-13** | `MIN_OFFICE_FEE` & Tax Floor Hanya Peringatan | `pricingSanityCheck.ts:41–212`, `orderService.ts:601–609` | Komentar docblock menyebut penolakan `PRICING_MANIPULATION_DETECTED`, tetapi kode mengembalikan `isValid: true` + `warningMessage` (dan `orderService` mengabaikan warning) | Backend Validator vs Docblock | Server hanya memblokir `totalBiaya <= 0` atau angka negatif, dan tidak menghitung ulang harga order admin | Order admin dengan total di bawah pajak PKB atau di bawah `Rp 20.000` tetap lolos disimpan ke database | **Medium** *(potensi under-billing order admin)* | **Confirmed** | Confirmed from static inspection |
| **BL-DISC-14** | `kodePromo` & `antarJemputMode` Non-Kalkulatif | `orderService.ts:903`, `BuatOrder.tsx:641`, `BiayaLayanan.tsx:888` | Baik Frontend maupun Backend tidak mengurangi harga dari `kodePromo` maupun membagi tarif `antarJemputMode` (`Antar Saja`/`Jemput Saja`) | Frontend & Backend | Keduanya hanya disimpan sebagai teks label/metadata | Pengguna/operator bisa salah mengira mode satu arah atau kode promo memengaruhi angka tagihan | **Low** *(risiko salah interpretasi operasional)* | **Confirmed** | Confirmed from static inspection |
| **BL-DISC-15** | Dua Jalur Verifikasi Pembayaran Tidak Sinkron | `invoicePaymentVerificationService.ts:117–441`, `financeService.ts:512–976` | `/orders/:orderNo/verify-payment` (`financeService.verifyPayment`) memperbarui `invoice_payments`, `kas_kantor` (`PEMBAYARAN_INVOICE`), `finance_invoices`, dan `orders.data_json.payment` | Finance Service vs Atomic Verification Service | `/finance/invoices/:id/payments/:paymentId/verify` (`verifyInvoicePaymentAtomic`) hanya mengisi `kas_kantor` (`Invoice Payment`) & `invoice_payments`, membiarkan kolom `finance_invoices` & `orders.data_json.payment` basi | Pemanggilan endpoint Finance meninggalkan `DataPenjualan` (`orders.data_json`) dan kolom SQL `finance_invoices` dalam status belum lunas | **High** *(inkonsistensi ledger & proyeksi order)* | **Confirmed** | Confirmed from static inspection |
| **BL-DISC-16** | `updateSamsatSubprogress` Mengabaikan Harga | `orderService.ts:5123–5171, 1790–1796` | `updateSamsatSubprogress` hanya memperbarui status/waktu progres dan tidak menyalin `actualOrderPrice`/`nominal` ke item eksisting maupun mencatat revisi | Order Service (`subprogress` vs `PUT`) | Perubahan harga komponen Stage 4 hanya tersimpan & tercatat di `order_cost_revisions` lewat `PUT /api/orders/:orderNo` | Pemanggil `/samsat/subprogress` yang menyertakan `actualOrderPrice` pada komponen eksisting kehilangan pembaruan harga diam-diam | **Medium** *(pembaruan harga komponen hilang)* | **Confirmed** | Confirmed from static inspection |
| **BL-DISC-17** | `computeCanonicalLabaRugi` Cek `payoutHistory` & `recomputeLabaRugi` | `labaRugiCanonical.ts:327–346`, `financeStore.ts:261–270, 1031–1046` | `labaRugiCanonical.ts` mengecek `inv.payoutHistory` untuk `statusVerifikasi === "TERVERIFIKASI"` (padahal histori bayar ada di `riwayatPembayaran`) | Shared Domain vs `financeStore` | `financeStore.recomputeLabaRugi` memanggil `computeCanonicalLabaRugi` tanpa `this.kasKantor` (`getCanonicalLabaRugi` menyertakannya) | Cabang filter `payoutHistory` pada Laba Rugi tidak pernah terpakai dan chart `this.labaRugiData` terhitung tanpa beban kas kantor | **Medium** *(ketidaktepatan agregasi chart P&L)* | **Confirmed** | Confirmed from static inspection |
| **BL-DISC-18** | Divergensi Perhitungan Profit (`S > T` & `HOLD_COST_PENDING`) | `dbFinanceRepository.ts:398–423`, `apiFinanceProvider.ts:704–765`, `financeStore.ts:435–446`, `ProfitReconciliationView.tsx:643–670`, `penjualanContractData.ts:1038–1043` | Server `getProfitList` menahan `HOLD_ANOMALY` (`S > T`) dan `HOLD_COST_PENDING` di `profit = 0` dengan proporsi `alpha * eligiblePayment` | Backend Repo vs Provider Fallback vs Store vs View | `deriveProfitFromInvoices` gagal deteksi `S > T`; `financeStore.getProfitList` mengubah `0` menjadi minus; `ProfitReconciliationView` & `DataPenjualan` jatuh ke pengurangan mentah tanpa *hold* | Angka profit & status margin di layar Finance Profit/Rekonsiliasi dapat bertentangan antara server vs cache/view | **High** *(selisih pelaporan profit operasional)* | **Confirmed** | Confirmed from static inspection |
| **BL-DISC-19** | `LabaRugiStatementView` & Daftar Belum Bayar/Cashback Lokal | `LabaRugiStatementView.tsx:349–364`, `financeStore.ts:695–707, 872–890` | `computeCanonicalLabaRugi` memfilter hanya penerimaan lolos verifikasi & biaya definitif | View & Store vs Backend Calculator | `LabaRugiStatementView` mengambil `Math.max` terhadap invoice periodik mentah untuk baris Data Penjualan; `getBelumBayarList` memakai fallback penjumlahan manual | Baris Data Penjualan pada ringkasan Laba Rugi dapat menampilkan omzet sebelum verifikasi biaya/bayar sementara Laba Bersih memakai angka kanonis | **Medium** *(selisih baris ringkasan vs laba bersih)* | **Confirmed** | Confirmed from static inspection |
| **BL-DISC-20** | Pencocokan Nominal Void di `orders.data_json` & `deleteKasKantor` Repo | `financeService.ts:2188–2197`, `dbFinanceRepository.ts:1705–1738` | `voidInvoicePayment` mencocokkan record di `orders.data_json` dengan `r.id === idempotency_key` atau **fallback nominal**; HTTP delete memakai `permanentDeleteService` | Finance Service vs Order JSON / Repo Delete | Jika dua pembayaran punya nominal sama tanpa ID cocok, record `orders.data_json` pertama yang tidak void tertandai batal; `dbFinanceRepository.deleteKasKantor` tidak memanggil `recalculateKasKantorRunningBalances` | Potensi ketidaksinkronan riwayat pembayaran di objek order JSON setelah void pada kasus multi-pembayaran bernominal sama | **Medium** *(korupsi tampilan histori bayar order)* | **Confirmed** | Confirmed from static inspection |
| **BL-DISC-21** | Tidak Ada Tabel `deletion_ledger` & Proteksi `MODAL_AWAL` Edit | `permanentDeleteService.ts:42–270`, `financeService.ts:1113–1208` | Tidak ada tabel `deletion_ledger` di skema; `permanentDeleteService` menyimpan snapshot di `audit_logs` & kunci di `idempotency_keys` | Backend Architecture vs Konsep Ledger | `updateKasKantor` memungkinkan `finance` mengedit baris `MODAL_AWAL`/`id === 1` tanpa larangan seperti di `addKasKantor` | Saldo modal awal berisiko tersunting oleh peran `finance` lewat endpoint update | **Medium** *(risiko integritas modal awal kas)* | **Confirmed** | Confirmed from static inspection |
| **BL-DISC-22** | Asimetri Kunci & Hash Idempotensi `CREATE_ORDER::` | `orderService.ts:401–410, 496–575, 1268–1317`, `canonicalHasher.ts:162–184` | Pre-tx menulis kunci **tanpa prefiks**, transaksi menulis kedua format, konflik melempar HTTP **`422`**, dan hash tidak memakai `hashCreateOrderPayload` | `orderService.ts` vs `canonicalHasher.ts` & Modul Lain | Modul finance/delete memakai `SCOPE::key`, menolak konflik dengan HTTP **`409`**, dan mengecek `user_id` di semua cabang; polling `Atomics.wait` gagal cocok bila `IN_PROGRESS` berprefiks dan melewati cek `user_id` | Kondisi balap pada pembuatan order ganda berpotensi memicu kesalahan poling atau melewati pengecekan aktor idempotensi | **Medium** *(celah race condition `CREATE_ORDER`)* | **Confirmed** | Confirmed from static inspection |
| **BL-DISC-23** | Tanpa TTL `idempotency_keys`, Cashback Replay & Void Tanpa OCC | `schema.ts:865–875`, `financeService.ts:1462–1477, 1751–1765, 2246–2445` | `idempotency_keys` tidak memiliki `expires_at` dan tidak pernah kedaluwarsa | Finance & Schema | `payoutCashback` & `completeCashback` tidak mengecek `user_id` pada replay serta memakai hash string titik dua mentah; `voidCashbackPayout` tidak mengecek/meningkatkan `payoutVersion` | Pertumbuhan tabel kunci tak terbatas, dan *void* cashback dapat bertabrakan tanpa deteksi OCC terhadap pencairan paralel | **Medium** *(anomali OCC pada void vs payout)* | **Confirmed** | Confirmed from static inspection |
| **BL-DISC-24** | Outlier Transaksi Mentah & Pemetaan `SQLITE_BUSY` | `db.ts:186–370`, `permanentErasureService.ts:578`, `transactionResetService.ts:535`, `estimationService.ts:76`, `orderService.ts:1318` | `runInTransaction` memberi `BEGIN IMMEDIATE`, `SAVEPOINT`, & karantina koneksi; hanya `createOrderWithIdempotency` memetakan `SQLITE_BUSY` ke `503` | `db.ts` vs Outliers | `permanentErasureService` & `transactionResetService` (`BEGIN TRANSACTION;`) mem-bypass `runInTransaction`; `estimationService`, `deleteKasMessenger`, `clearArchivedOrders` menulis tanpa tx; modul lain mengembalikan `500` saat `SQLITE_BUSY` | Penulisan *estimation* + audit log tidak atomik bila terjadi kegagalan di tengah; koneksi rusak di *erasure* tidak terkarantina | **Medium** *(atomisitas parsial pada modul outlier)* | **Confirmed** | Confirmed from static inspection |
| **BL-DISC-25** | Dead Listener `sun89_order_mutated` & Wrapper *Fire-and-Forget* | `useLiveSync.tsx:6, 40, 266`, `apiOrderProvider.ts:1204–1273`, `financeStore.ts:1310, 2040`, `apiFinanceProvider.ts:940`, `pricingStore.ts:1890–1945` | `useLiveSync` menyimak `"sun89_order_mutated"` & JSDoc menyebut 8s, namun `HEARTBEAT_INTERVAL_MS = 45000` dan tak ada modul yang mengirim event tsb | Frontend Sync & Store Wrappers | `deleteArchivedOrder`/`clearArchivedOrders` menelan error; `completeInvoice` tidak menunggu `resolveInvoice`; `updatePengeluaran` hanya di memori; `pricingStore` tidak *rollback* | UI lintas-tab tidak mendapat sinyal mutasi instan; error HTTP dari aksi sync/delete diabaikan dan state lokal menyimpang dari database | **Medium** *(desinkronisasi UI vs DB)* | **Confirmed** | Confirmed from static inspection |
| **BL-DISC-26** | Hardcode ID Kurir vs Kueri Dinamis `employees` | `messengerTaskAdapter.ts:791–846, 2275`, `messengerService.ts:1256`, `orderService.ts:3340` | Backend mencari kurir aktif secara dinamis di tabel `employees` dan memakai kecocokan eksak `employeeId` | Frontend Adapter vs Backend Service | `resolveMessengerEmployeeId` meng-hardcode 6 nama (`"budi"->"EMP-0004"`, dst.) + alias `emp-msg-001` dan memblokir `reassign` di klien bila tidak cocok | Kurir baru dengan nama serupa (mis. "Budi Santoso") gagal dialihkan lewat UI `MessengerTask` | **Medium** *(pemblokiran reassign kurir baru)* | **Confirmed** | Confirmed from static inspection |
| **BL-DISC-27** | Bug `totalBayar \|\| tagihan` & Fallback Tagihan `1.500.000` | `messengerService.ts:911–913`, `messengerTaskAdapter.ts:524–582` | Backend menghitung `terbayar` default `0` kecuali `Lunas`, dan memakai fallback tagihan `1500000` | Backend Messenger vs Frontend Adapter | Adapter klien membaca `order.payment?.totalBayar \|\| tagihan` (nama field salah + `\|\| tagihan`) sehingga order belum bayar terbaca `Lunas` penuh | Status & nominal pembayaran pada kalkulasi riwayat lokal kurir berpotensi menampilkan semua order belum lunas sebagai lunas | **High** *(salah status bayar di adapter kurir)* | **Confirmed** | Confirmed from static inspection |
| **BL-DISC-28** | Cakupan Riwayat Tugas, *Open Pool*, & `reassign` UI | `messengerService.ts:897–1173`, `messengerTaskAdapter.ts:154–305, 887–1139, 3666` | Backend menghasilkan 4 tipe histori across Steps 3–8 & arsip, membatasi pool hanya Step 2/4/7, dan mengisolasi `taskAcceptance` per `taskType` | Backend Service vs Frontend Adapter | Adapter memindai Stage 8/arsip + `Jemput Hasil` saja, menampilkan task di Step 1–7, & `reassignMessengerTask` lokal menimpa seluruh slot kurir tanpa reset `taskAcceptance` | Tampilan slot tugas & histori lokal (mode fallback) berbeda dari respons otoritatif `/api/messenger/*` | **Medium** *(ketidakkonsistenan tugas offline/fallback)* | **Confirmed** | Confirmed from static inspection |
| **BL-DISC-29** | Mutasi Lokal Tanpa API di `messengerTaskAdapter` & `takeover` | `messengerTaskAdapter.ts:1402–4550`, `orderService.ts:3769–3808` | Backend melarang catatan teks bebas (`400`/`403`) & punya endpoint terdedikasi untuk pickup/samsat/delivery | Frontend Adapter vs Backend Order Service | 7 aksi (`addAdditionalProcess`, `updateMessengerComponentPrice`, dll.) hanya memanggil `orderStore.updateOrder` dan mengirim `note`; `completeSamsatProcess` menimpa `samsatMessenger` walau `takeover: false` untuk aktor admin | Kurir mengirim catatan pada aksi lokal yang memicu `403 FORBIDDEN` dari `PUT /orders/:orderNo`; admin tak sengaja mengambil alih nama kurir Samsat | **Medium** *(penolakan mutasi komponen kurir)* | **Confirmed** | Confirmed from static inspection |
| **BL-DISC-30** | Drift `serviceStore`, `paymentMethodStore`, & Default Sandi Reset | `serviceStore.ts:11–23, 352, 479`, `paymentMethodStore.ts:47, 171`, `userService.ts:204–258`, `employeeService.ts:98` | Backend hanya mengenal 8 layanan kanonik (`requirements_version`), mewajibkan `"Tunai"` tanpa rekening, dan mereset sandi tanpa DOB ke `"01011990"` | Master Services/Users vs Stores | `serviceStore` menyimpan alias mati `svc-blokir-stnk`, status custom `svc-lainnya`, tanpa `requirements_version`; `paymentMethodStore` tanpa fallback `sun89_auth_token`; `createUser`/`employeeService` pakai `"admin123"` | Inkonsistensi perilaku sandi bawaan dan kegagalan permintaan `paymentMethodStore` bila sesi hanya memiliki kunci token lama | **Low** *(inkonsistensi minor konfigurasi master)* | **Confirmed** | Confirmed from static inspection |

---

## 2. Ringkasan Aturan Kanonis yang Ditetapkan Kode Sumber

Di luar diskrepansi di atas, bagian inti bisnis berikut terbukti memiliki satu alur otoritatif yang tegas di Backend:
1. **Siklus Stage 1–8 & Stage 6 SVP Gate:** Penomoran order/invoice (`ORD-MMYY-NNN`, `INV-MMYY-NNN`), jalur *shortcut* `Datang Langsung` (creation langsung ke Step 3), isolasi siklus revisi melalui `samsatCycle`, pelacakan `order_cost_revisions` pada Stage 4/5 -> persetujuan Stage 6, serta pembekuan `serviceRequirementsSnapshot`.
2. **Isolasi Keuangan & Ledger:** Perhitungan tagihan kanonis berbasis baris `invoice_payments` (`canonicalInvoiceCalculator.ts`), isolasi kas kurir (`kas_messenger`) terpisah total dari `kas_kantor` (`410 TRANSFERS_DISABLED`), *running balance* kronologis WIB beserta anti-saldo negatif, serta *Permanent Delete* yang mengunci snapshot ke `audit_logs`.
3. **Proteksi Transaksional SQLite:** Serialisasi penulisan tunggal via `runInTransaction` (`BEGIN IMMEDIATE` + `SAVEPOINT` + karantina koneksi rusak) beserta kontrol OCC `payoutVersion` & `role_permissions.version`.

---

## 3. Hal yang Belum Dapat Dipastikan (*Unknowns* Phase G)

1. **Perilaku Konkurensi Beban Nyata (*Runtime SQLite Contention*):** Sejauh mana *busy timeout* `5000ms` dan antrean serial `runInTransaction` menahan lonjakan permintaan serentak maupun *atomics poll* `CREATE_ORDER` (`3000ms`) tidak dapat diukur tanpa uji runtime/beban.
2. **Isi Data Historis & Migrasi Lama di DB Operasional:** Jumlah order lama tanpa `serviceRequirementsSnapshot`, baris `invoice_payments` warisan dengan `payment_method_id` NULL (`id <= 7`), atau invoice berstatus `HOLD_ANOMALY`/`PARTIAL_ESTIMATE` pada data produksi/staging tidak diketahui karena database operasional tidak diakses.
3. **Pengaturan Lingkungan Aktual:** Pengaruh nilai `SUN89_STAGING_MODE` atau migrasi terpasang pada instance aktif terhadap tabel non-aktif seperti `biaya_layanan` tidak diverifikasi secara runtime.

# Chapter 16: Phase G Business Logic Summary {#ch-54}

<div class="source-trace">Primary Source: docs/technical-documentation/54-PHASE-G-BUSINESS-LOGIC-REPORT.md</div>


## 1. Ruang Lingkup & Inventaris Dokumen yang Dihasilkan

Phase G mendokumentasikan aturan bisnis aktual, formula perhitungan, rekonsiliasi biaya, mekanisme transaksi/idempotensi/konkurensi, serta diskrepansi antar-lapisan pada **9 dokumen baru (`46`–`54`)** dan pembaruan indeks `README.md` *(Master Index)*:

| Dokumen | Fokus & Cakupan Utama |
|---|---|
| [46-BUSINESS-LOGIC-OVERVIEW.md (Ch. 8)](#ch-46) | Arsitektur logika bisnis 3 lapis (*Shared Domain*, *Backend Services*, *Frontend Stores/Adapters*), diagram ketergantungan domain, & peta kanonis vs alternatif. |
| [47-ORDER-LIFECYCLE-BUSINESS-RULES.md (Ch. 9)](#ch-47) | Aturan Stage 1–8, penomoran `ORD`/`INV`, `rejectDuplicateOrder`, jalur khusus `Datang Langsung`, `samsatCycle`, *rollback*, koreksi order, arsip (`is_archived=0\|1\|2`) & hapus, serta matriks transisi & pengecualian (`BL-DISC-01`–`06`). |
| [48-PRICING-ESTIMATION-COST-CALCULATION.md (Ch. 10)](#ch-48) | Resolusi tarif 4-gerbang (`resolveTariff`), `resolveServiceFee`, `batchReplicateServicePricing`, **katalog 13 entri formula estimasi (`EST-DUR-01` s.d. `EST-PRM-01`)**, `MIN_OFFICE_FEE` *non-blocking warning*, serta 8 diskrepansi rumus klien vs server (`BL-DISC-07`–`14`). |
| [49-SAMSAT-COGS-COST-RECONCILIATION.md (Ch. 11)](#ch-49) | Isolasi komponen COGS (`COGS-EXC-01` s.d. `COGS-CLS-01`), sinkronisasi Stage 4 vs `updateSamsatSubprogress`, verifikasi Stage 5 `verifyOrderCost`, imutabilitas `costSnapshot`, `order_cost_revisions` -> approval Stage 6, & matriks rekonsiliasi proyeksi (`BL-DISC-16`, `BL-DISC-18`). |
| [50-FINANCE-BUSINESS-LOGIC.md (Ch. 12)](#ch-50) | **Katalog 7 kelompok formula keuangan (`FIN-INV-01`–`03`, `FIN-CBK-01`, `FIN-KAS-01`, `FIN-PRF-01`, `FIN-PNL-01`)**, 2 jalur verifikasi bayar, Cashback/Refund OCC, saldo berjalan WIB, *Void*, *Permanent Delete* via `audit_logs` (tanpa tabel `deletion_ledger`), & Laba Rugi (`BL-DISC-15`, `BL-DISC-17`–`21`). |
| [51-TRANSACTION-INTEGRITY-MUTATION-PROTECTION.md (Ch. 13)](#ch-51) | `runInTransaction` (`BEGIN IMMEDIATE` / `SAVEPOINT` / karantina koneksi), `SQLITE_BUSY`, *outliers* transaksi mentah, tabel perbandingan lengkap idempotensi (`CREATE_ORDER::` vs modul lain), OCC, `payoutIntentManager` Web Locks + 7-atribut rekonsiliasi, & *fire-and-forget* (`BL-DISC-22`–`25`). |
| [52-MASTER-DATA-MESSENGER-BUSINESS-RULES.md (Ch. 14)](#ch-52) | Aturan bisnis Master Layanan, Metode Pembayaran (*Tunai singleton*, 4-table delete check), Wilayah/Samsat (`samsatNaming`, DKI exception, `mapsUrl`), Karyawan/Pengguna, serta penurunan tugas kurir, `biayaJasa=0`, `taskAcceptance`, `takeover`, `Mutasi`, `BD-WF-01`, 15 kata kunci terlarang reimbursement, & `kas_messenger` (`BL-DISC-26`–`30`). |
| [53-BUSINESS-LOGIC-DISCREPANCIES-CANONICAL-RULES.md (Ch. 15)](#ch-53) | Katalog terstruktur **30 diskrepansi (`BL-DISC-01` s.d. `BL-DISC-30`)**, klasifikasi dampak & keyakinan, aturan kanonis, & daftar *Unknowns*. |
| [54-PHASE-G-BUSINESS-LOGIC-REPORT.md (Ch. 16)](#ch-54) | Laporan penyelesaian Phase G *(dokumen ini)*. |

---

## 2. Ringkasan Cakupan Domain, Formula & Diskrepansi Teridentifikasi

- **Domain Sumber yang Diinspeksi:** Order Lifecycle & Corrections (`orderService`, `orderCorrectionService`, `dbOrderRepository`, `orderStore`, `penjualanContractData`), Pricing & Estimation (`pricingResolver`, `estimationEngine`, `excelDateUtils`, `defaultTemplates`, `publicPricingEstimator`, `pricingSanityCheck`, `dbPricingRepository`, `BuatOrder`, `pricingStore`), Finance & Cost Reconciliation (`samsatCogs`, `samsatComponentSync`, `costRevisionTracker`, `canonicalInvoiceCalculator`, `financeService`, `invoicePaymentVerificationService`, `cashLedgerCalculationService`, `permanentDeleteService`, `labaRugiCanonical`, `datePeriod`, `financeStore`, `ProfitReconciliationView`, `LabaRugiStatementView`), Transaction & Concurrency (`db.ts`, `canonicalHasher`, `payoutIntentManager`, `estimationStore`, `apiOrderProvider`, `apiFinanceProvider`, `useLiveSync`), dan Master Data & Messenger (`serviceService`, `serviceSnapshot`, `paymentMethodService`, `dbWilayahRepository`, `samsatNaming`, `mapsUrl`, `employeeService`, `userService`, `messengerService`, `messengerTaskAdapter`, `serviceStore`, `paymentMethodStore`).
- **Katalog Formula Terdokumentasi:** **24 entri formula eksplisit** (`13` di `48` Estimation/Pricing, `4` di `49` COGS Samsat, dan `7` kelompok di `50` Finance Invoice/Cashback/Ledger/Profit/P&L).
- **Katalog Diskrepansi Terverifikasi:** **30 temuan (`BL-DISC-01` s.d. `BL-DISC-30`)** — seluruhnya berstatus `Confirmed from static inspection` (sebaran dampak statis: **3 *High*** [`BL-DISC-15`, `BL-DISC-18`, `BL-DISC-27`], **19 *Medium***, dan **8 *Low***).

### Sorotan Temuan Logika Bisnis Utama
1. **Perhitungan Laba/Profit & Verifikasi Pembayaran Tidak Tunggal (`BL-DISC-15`, `BL-DISC-18`, `BL-DISC-17`):** Jalur `verifyInvoicePaymentAtomic` tidak memperbarui `finance_invoices` & `orders.data_json.payment`, sedangkan `financeStore.getProfitList` mengubah `profit = 0` (`HOLD_ANOMALY`) dari server menjadi angka negatif dan `ProfitReconciliationView` melakukan fallback pengurangan mentah tanpa *hold*.
2. **Ketidakseragaman Harga Admin vs Publik (`BL-DISC-07`, `BL-DISC-08`, `BL-DISC-13`):** `publicPricingEstimator.ts` membulatkan total akhir ke 1000 dan menyertakan selisih ke `totalBiayaSamsat`, sedangkan `BuatOrder.tsx` mengecualikan item `ADMIN` tertentu (`jr`/`stnk-hilang`) pada pajak tahunan dan tidak meneruskan root `biayaLainnya`. Di sisi backend, `MIN_OFFICE_FEE` dan batas pajak PKB pada `pricingSanityCheck.ts` hanya mengeluarkan peringatan (*non-blocking*).
3. **Asimetri Idempotensi & Transaksi (`BL-DISC-22`–`BL-DISC-25`):** `CREATE_ORDER::` memakai kunci tanpa prefiks di pra-transaksi, melempar `422` (alih-alih `409`), dan memiliki jalur polling balap yang tidak memeriksa `user_id`. Di Frontend, event `"sun89_order_mutated"` di `useLiveSync` tidak pernah dipicu dan sejumlah *wrapper* lama berjalan *fire-and-forget*.
4. **Adapter Kurir (`BL-DISC-26`–`BL-DISC-29`):** Bug `order.payment?.totalBayar || tagihan` membuat tagihan belum bayar di riwayat adapter terbaca lunas, peta kurir `EMP-0004` di-*hardcode*, dan 7 aksi mutasi komponen menulis langsung ke `orderStore.updateOrder` secara lokal.

---

## 3. Daftar *Unknowns* & Kepatuhan Batasan

- **Unknowns (Tidak dapat dibuktikan secara statis):** Perilaku konkurensi nyata di bawah beban tinggi (`SQLITE_BUSY` vs `busy_timeout=5000ms` dan `Atomics.wait`), komposisi baris warisan di database operasional/staging (order tanpa `serviceRequirementsSnapshot`, baris `invoice_payments` lama, atau tabel `biaya_layanan`), serta perilaku klien portal pelanggan eksternal.
- **Pemeriksaan Dokumentasi Statis (`Section 6`):** Terverifikasi 55 berkas Markdown (`README.md` + `01`–`54`), penomoran `BL-DISC-01` s.d. `BL-DISC-30` utuh dan konsisten, nol tautan rusak (`BROKEN_LINKS: []`), seluruh blok Mermaid tertutup (`UNCLOSED_MERMAID: []`), nol tag HTML di blok Mermaid Phase G (`46`–`54`), dan nol perubahan pada kode aplikasi.
- **Konfirmasi Eksplisit Kebersihan Kode:** **Tidak ada satu pun berkas kode aplikasi (`src/`, `server/`, skema, migrasi, konfigurasi, maupun `documentation/` / `docs/user-manual/`) yang diubah.** Tidak ada *test*, *build*, *lint*, *typecheck*, *runtime server*, maupun kueri DB operasional yang dijalankan.

---

## 4. Rekomendasi Fase Berikutnya (**Phase H — Deployment & Environment Architecture**)

1. Melanjutkan ke **Phase H — Deployment & Environment Architecture** untuk mendokumentasikan topologi produksi (`deploy/`, skrip rilis, konfigurasi `nginx`/reverse proxy dalam kode/deploy files bila ada), mekanisme backup & disaster recovery (`backup.ts`, `backup-offsite.sh`, `verify-dr.ts`), isolasi mode *staging* (`SUN89_STAGING_MODE`), serta kontrak variabel lingkungan tanpa membaca `.env` maupun mengekspos nilai rahasia.
2. Memanfaatkan katalog `BL-DISC-01` s.d. `BL-DISC-30` pada [53-BUSINESS-LOGIC-DISCREPANCIES-CANONICAL-RULES.md (Ch. 15)](#ch-53) sebagai rujukan ketika tim pengembangan kelak melakukan penyelarasan logika Frontend–Backend.
