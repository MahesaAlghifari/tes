# 43 — Boundary Keamanan API Publik & Portal Pelanggan (*Public API & Security Boundary*)

> **Basis Bukti:** Inspeksi statis [`server/src/app.ts`](file:///d:/Project%20Sun89Biro%20Jasa/Be/sun89-birojasa-be/server/src/app.ts), [`server/src/routes/publicRoutes.ts`](file:///d:/Project%20Sun89Biro%20Jasa/Be/sun89-birojasa-be/server/src/routes/publicRoutes.ts), [`server/src/controllers/publicController.ts`](file:///d:/Project%20Sun89Biro%20Jasa/Be/sun89-birojasa-be/server/src/controllers/publicController.ts), [`server/src/middleware/rateLimiter.ts`](file:///d:/Project%20Sun89Biro%20Jasa/Be/sun89-birojasa-be/server/src/middleware/rateLimiter.ts), [`server/src/middleware/logger.ts`](file:///d:/Project%20Sun89Biro%20Jasa/Be/sun89-birojasa-be/server/src/middleware/logger.ts), [`server/src/middleware/errorHandler.ts`](file:///d:/Project%20Sun89Biro%20Jasa/Be/sun89-birojasa-be/server/src/middleware/errorHandler.ts), [`server/src/middleware/securityHeaders.ts`](file:///d:/Project%20Sun89Biro%20Jasa/Be/sun89-birojasa-be/server/src/middleware/securityHeaders.ts), [`server/src/utils/fileValidation.ts`](file:///d:/Project%20Sun89Biro%20Jasa/Be/sun89-birojasa-be/server/src/utils/fileValidation.ts), [`server/src/database/schema.ts`](file:///d:/Project%20Sun89Biro%20Jasa/Be/sun89-birojasa-be/server/src/database/schema.ts), serta pencarian pemanggil di `src/`.

---

## 1. Arsitektur Namespace Publik & Perbandingan Internal vs Publik

Router publik (`publicRouter`, 17 *endpoint*) dipasang di **dua jalur** secara bersamaan pada [`server/src/app.ts:165–166`](file:///d:/Project%20Sun89Biro%20Jasa/Be/sun89-birojasa-be/server/src/app.ts#L165-L166): `/api/v1/public` (kanonik) dan `/api/public` (alias). **Tidak ada satu pun *endpoint* publik ini yang dipanggil oleh kode Frontend SPA internal `src/`.**

### Diagram Boundary Keamanan API Publik (Mermaid)
```mermaid
flowchart TB
    INET["Klien Internet / Portal Pelanggan (Di luar SPA internal)"] --> EDGE["app.ts (trust proxy -> securityHeaders -> CORS -> apiRateLimiter 3000/15m)"]
    EDGE --> PUB_G["publicGeneralRateLimiter (300 req / 15m / IP) pada /api/v1/public & /api/public"]
    PUB_G --> CAT["Katalog & Pricing (GET /services, /samsat, /wilayah, /payment-methods, /pricing)"]
    PUB_G --> TRK["Tracking + publicTrackingRateLimiter 60/1m (GET /orders/tracking & /:orderNo/tracking?nopol=)"]
    PUB_G --> ORD["Buat Order + publicOrderRateLimiter 30/15m + upload.array('files', 12) (POST /orders)"]
    PUB_G --> PAUTH["Auth Pelanggan + loginRateLimiter 10/1m (POST /auth/login & /auth/register)"]
    PUB_G --> CPORT["Portal Pelanggan + extractCustomerAuth (/customer/me, /password, /orders, /vehicles)"]
    PAUTH <--> JWT_SHARED["crypto.ts HS256 JWT_SECRET bersama Staf (userId CA-xxxx, role: customer)"]
    CPORT -. Tanpa DB status_akun recheck .-> DB[("SQLite (customer_accounts tanpa UNIQUE customer_id, customers, orders, vehicles)")]
```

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
- Di skema [`server/src/database/schema.ts:321–335`](file:///d:/Project%20Sun89Biro%20Jasa/Be/sun89-birojasa-be/server/src/database/schema.ts#L321-L335), `customer_accounts.customer_id` **tidak** memiliki `UNIQUE` *constraint* (`idx_cust_accounts_cust` hanya indeks biasa).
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
