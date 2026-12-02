# 39 — Gambaran Umum Arsitektur Keamanan (*Security Architecture Overview*)

> **Basis Bukti:** Inspeksi statis kode sumber Frontend (`src/`) dan Backend Express 5 (`server/src/`) sesuai lingkup **Phase F — Security Architecture & Authentication/Authorization Audit**, merujuk konteks Phase A–E ([`01-SYSTEM-ARCHITECTURE.md`](./01-SYSTEM-ARCHITECTURE.md), [`04-BACKEND-ARCHITECTURE.md`](./04-BACKEND-ARCHITECTURE.md), [`13-AUTHENTICATION-AND-APPLICATION-FLOW.md`](./13-AUTHENTICATION-AND-APPLICATION-FLOW.md), [`23-API-REQUEST-LIFECYCLE.md`](./23-API-REQUEST-LIFECYCLE.md), [`31-API-DOCUMENTATION-OVERVIEW.md`](./31-API-DOCUMENTATION-OVERVIEW.md), [`32-API-ENDPOINT-INVENTORY.md`](./32-API-ENDPOINT-INVENTORY.md)).
>
> **Batasan Audit:** Analisis bersifat statis dan *read-only*. Tidak dilakukan *penetration test*, *runtime probing*, inspeksi `.env`/secret, maupun pembacaan database operasional.

---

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

```mermaid
flowchart TB
    subgraph UNTRUSTED["Zona Tidak Terpercaya (Klien & Browser)"]
        SPA["SPA Internal React (localStorage: auth_token, sun89_auth_token, auth_user)"]
        PUBC["Klien Publik / Portal Pelanggan (JWT role: customer)"]
        ANON["Pengunjung Anonim (Login, Tracking, Katalog, Estimasi)"]
    end

    subgraph PROXY_EDGE["Batas Tepi Jaringan & Transport (app.ts)"]
        TP["trust proxy (CONFIG.TRUST_PROXY)"]
        SH["securityHeaders (nosniff, SAMEORIGIN, HSTS prod, NO global CSP)"]
        CORS["CORS Origin Whitelist + allowedHeaders"]
        RL["Sliding Window Rate Limiters (api, login, upload, public*)"]
    end

    subgraph AUTH_BOUNDARY["Batas Autentikasi & Otorisasi Backend"]
        JWT["crypto.ts (HS256 JWT + PBKDF2-SHA512 600k)"]
        STAFF_MW["Staff Middleware (requireAuth -> SQLite users lookup -> requireRoles -> requirePermission / requireStageAuthority)"]
        PUB_AUTH["Public Auth (extractCustomerAuth: JWT verify tanpa re-query DB)"]
        DOC_TKT["Document Ticket Service (Map In-Memory tkt_64hex TTL 60s)"]
    end

    subgraph DATA_BOUNDARY["Batas Data & Penyimpanan Persisten"]
        CTRL["Controllers & Services (Ownership checks, Alias/Payload Validation, Magic-Bytes)"]
        SQLITE[("SQLite WAL (users, role_permissions, customer_accounts, orders, finance_invoices)")]
        DISK[("Local Disk Storage (CONFIG.UPLOAD_DIR, UUID filenames)")]
    end

    SPA --> TP
    PUBC --> TP
    ANON --> TP
    TP --> SH --> CORS --> RL
    RL --> STAFF_MW
    RL --> PUB_AUTH
    RL --> DOC_TKT
    STAFF_MW <--> JWT
    PUB_AUTH <--> JWT
    STAFF_MW --> CTRL
    PUB_AUTH --> CTRL
    DOC_TKT --> CTRL
    CTRL <--> SQLITE
    CTRL <--> DISK
```

### 2.2 Peta *Trust Boundaries* & Permukaan Ancaman (*Security Trust Boundary Overview*)

```mermaid
flowchart LR
    B1["TB-1: Browser Storage ke HTTP Header (auth_token / sun89_auth_token & auth_user rentan manipulasi lokal/XSS)"] --> B2["TB-2: Reverse Proxy ke Express req.ip (TRUST_PROXY menentukan validitas X-Forwarded-For)"]
    B2 --> B3["TB-3: Public Internet ke Namespace Internal (/api/v1/public/* vs /api/* berbagi JWT_SECRET & rate limiter memori)"]
    B3 --> B4["TB-4: Middleware Route ke Controller/Service (Bypass requirePermission, Stage 6 targetStep, controller bypass)"]
    B4 --> B5["TB-5: Controller/Service ke SQLite & UPLOAD_DIR (Object-level IDOR checks vs direct SQL)"]
```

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
| **[`39-SECURITY-ARCHITECTURE-OVERVIEW.md`](./39-SECURITY-ARCHITECTURE-OVERVIEW.md)** *(dokumen ini)* | Arsitektur keamanan menyeluruh, model aktor, *trust boundaries*, dan ringkasan kontrol vs keterbatasan. |
| **[`40-AUTHENTICATION-JWT-ARCHITECTURE.md`](./40-AUTHENTICATION-JWT-ARCHITECTURE.md)** | Bedah mendalam PBKDF2-SHA512, siklus JWT HS256, sesi internal vs publik, logout, *revocation*, `env.ts`, + *Trace Table A & B*. |
| **[`41-AUTHORIZATION-RBAC-PERMISSION-ENFORCEMENT.md`](./41-AUTHORIZATION-RBAC-PERMISSION-ENFORCEMENT.md)** | Normalisasi peran/jabatan, `role_permissions`, *stage authority*, perbandingan guard Frontend vs Backend, pola *fail-closed/open*, + *Trace Table C & D*. |
| **[`42-ENDPOINT-ACCESS-CONTROL-SECURITY-REVIEW.md`](./42-ENDPOINT-ACCESS-CONTROL-SECURITY-REVIEW.md)** | Audit cakupan middleware 183+22 *endpoint*, review IDOR/BOLA per entitas (`Document`, `Order`, `Task`, `Reimbursement`, `Invoice`, `KasMessenger`, `User`), + *Trace Table F & G*. |
| **[`43-PUBLIC-API-SECURITY-BOUNDARY.md`](./43-PUBLIC-API-SECURITY-BOUNDARY.md)** | Audit boundary `/api/v1/public/*` & `/api/public/*`, hijacking registrasi, IDOR nama/HP, file upload `MulterError`, rate limiter IP, & + *Trace Table E*. |
| **[`44-SECURITY-FINDINGS-DISCREPANCIES.md`](./44-SECURITY-FINDINGS-DISCREPANCIES.md)** | Katalog resmi **24 temuan keamanan (`SEC-01` s.d. `SEC-24`)** lengkap dengan bukti baris kode, klasifikasi, *confidence*, & arah investigasi. |
| **[`45-PHASE-F-SECURITY-AUDIT-REPORT.md`](./45-PHASE-F-SECURITY-AUDIT-REPORT.md)** | Ringkasan eksekutif Phase F, statistik distribusi risiko & keyakinan, *unknowns*, kepatuhan ruang lingkup, & rekomendasi Phase G. |
