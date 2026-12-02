# 40 — Arsitektur Autentikasi & Siklus Hidup JWT (*Authentication & JWT Lifecycle*)

> **Basis Bukti:** Inspeksi statis [`server/src/utils/crypto.ts`](file:///d:/Project%20Sun89Biro%20Jasa/Be/sun89-birojasa-be/server/src/utils/crypto.ts), [`server/src/config/env.ts`](file:///d:/Project%20Sun89Biro%20Jasa/Be/sun89-birojasa-be/server/src/config/env.ts), [`server/src/services/authService.ts`](file:///d:/Project%20Sun89Biro%20Jasa/Be/sun89-birojasa-be/server/src/services/authService.ts), [`server/src/controllers/authController.ts`](file:///d:/Project%20Sun89Biro%20Jasa/Be/sun89-birojasa-be/server/src/controllers/authController.ts), [`server/src/middleware/auth.ts`](file:///d:/Project%20Sun89Biro%20Jasa/Be/sun89-birojasa-be/server/src/middleware/auth.ts), [`server/src/services/userService.ts`](file:///d:/Project%20Sun89Biro%20Jasa/Be/sun89-birojasa-be/server/src/services/userService.ts), [`server/src/controllers/publicController.ts`](file:///d:/Project%20Sun89Biro%20Jasa/Be/sun89-birojasa-be/server/src/controllers/publicController.ts), [`src/app/components/Auth.tsx`](file:///d:/Project%20Sun89Biro%20Jasa/Be/sun89-birojasa-be/src/app/components/Auth.tsx), [`src/data/api/apiUserProvider.ts`](file:///d:/Project%20Sun89Biro%20Jasa/Be/sun89-birojasa-be/src/data/api/apiUserProvider.ts), [`src/app/App.tsx`](file:///d:/Project%20Sun89Biro%20Jasa/Be/sun89-birojasa-be/src/app/App.tsx), dan [`src/app/components/Settings.tsx`](file:///d:/Project%20Sun89Biro%20Jasa/Be/sun89-birojasa-be/src/app/components/Settings.tsx).

---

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

```mermaid
sequenceDiagram
    participant U as "Browser (Auth.tsx / App.tsx)"
    participant P as "ApiUserProvider / localStorage"
    participant RL as "loginRateLimiter (10 req / 1m)"
    participant BE as "authController -> authService"
    participant DB as "SQLite (users & employees)"

    U->>P: Submit email & password
    P->>RL: POST /api/auth/login
    RL-->>P: 429 TOO_MANY_REQUESTS (jika > 10/mnt/IP)
    RL->>BE: validateLoginPayload -> authService.login
    BE->>DB: getByEmailWithCredentials (lowercase trimmed email)
    BE-->>P: 403 ACCOUNT_INACTIVE (jika status != Aktif, SEBELUM cek sandi)
    BE->>BE: verifyPassword (PBKDF2-SHA512 600k) + needsRehash upgrade
    BE->>DB: resolveCanonicalRole + Cek employees aktif (khusus messenger)
    BE->>DB: Update last_login_at + Audit log LOGIN
    BE->>RL: loginRateLimiter.reset(ip)
    BE-->>P: 200 OK { token (JWT 24h), user }
    P->>P: Simpan auth_token & auth_user di localStorage
    U->>BE: Request API berikutnya (Authorization: Bearer token)
    BE->>DB: validateTokenAndUser (verifyToken HS256 + Query users aktif & sync role/empId)
```

---

## 3. Anatomi & Siklus Hidup JWT (*JWT Lifecycle*)

```mermaid
stateDiagram-v2
    [*] --> Diterbitkan: "POST /login atau /change-password (generateToken 86400s)"
    Diterbitkan --> Aktif_Staf: "Setiap request lewat requireAuth -> SQLite users check"
    Diterbitkan --> Aktif_Publik: "Request /customer/* lewat extractCustomerAuth (tanpa DB status check)"
    Aktif_Staf --> Dicabut_DB: "Baris users dihapus (401 REVOKED_IDENTITY) atau status != Aktif (401 ACCOUNT_INACTIVE)"
    Aktif_Staf --> Tetap_Valid_Lama: "User Logout di klien / Change Password / Reset Password (TIDAK ada blacklist / token_version)"
    Aktif_Publik --> Tetap_Valid_Lama: "Akun customer dinonaktifkan / ganti sandi (extractCustomerAuth tidak cek DB)"
    Aktif_Staf --> Kadaluarsa: "now > payload.exp (24 jam)"
    Aktif_Publik --> Kadaluarsa: "now > payload.exp (24 jam)"
    Dicabut_DB --> [*]
    Kadaluarsa --> [*]
```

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
