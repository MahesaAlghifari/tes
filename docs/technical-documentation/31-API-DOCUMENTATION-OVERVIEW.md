# 31 — Gambaran Umum Dokumentasi API (*API Documentation Overview*)

> **Basis Bukti:** Inspeksi statis kode sumber aktual pada [`server/src/app.ts`](file:///d:/Project%20Sun89Biro%20Jasa/Be/sun89-birojasa-be/server/src/app.ts), seluruh 17 berkas di `server/src/routes/*.ts` (18 objek *router*), middleware (`auth.ts`, `validation.ts`, `rateLimiter.ts`, `securityHeaders.ts`, `logger.ts`, `errorHandler.ts`), seluruh *controller* dan *service*, pemanggil Frontend (`src/data/api/*`, `src/app/data/*`, `src/app/components/*`, `src/app/utils/actionErrorClassifier.ts`), serta spesifikasi historis `documentation/openapi.yaml` *(arsip terdahulu)*.
>
> **Label Epistemik:** Seluruh fakta di dokumen ini berstatus **Confirmed** berdasarkan kode sumber aktual kecuali secara eksplisit ditandai **Partially confirmed** atau **Unknown**.

---

## 1. Ruang Lingkup & Posisi Phase E

Dokumen ini menjadi pintu masuk **Phase E — API Documentation** pada peta jalan [`README.md`](./README.md), melengkapi arsitektur ([`01-SYSTEM-ARCHITECTURE.md`](./01-SYSTEM-ARCHITECTURE.md), [`04-BACKEND-ARCHITECTURE.md`](./04-BACKEND-ARCHITECTURE.md)), struktur DB ([`06-DATABASE-OVERVIEW.md`](./06-DATABASE-OVERVIEW.md)), alur bisnis ([`12-USER-FLOW-OVERVIEW.md`](./12-USER-FLOW-OVERVIEW.md)), serta aliran data ([`21-APPLICATION-DATA-FLOW-OVERVIEW.md`](./21-APPLICATION-DATA-FLOW-OVERVIEW.md), [`23-API-REQUEST-LIFECYCLE.md`](./23-API-REQUEST-LIFECYCLE.md)).

Fokus Phase E adalah kontrak HTTP aktual: metode, *path*, *header*, *middleware*, parameter, *request body*, struktur respons, kode status HTTP, kode error, serta pemetaan pemanggil Frontend vs. *endpoint* yang hanya ada di Backend (*Backend-only*), *disabled* (`410`), atau *immutable* (`405`).

---

## 2. Inventaris Ringkas & Namespace API

Hasil inspeksi statis [`server/src/app.ts`](file:///d:/Project%20Sun89Biro%20Jasa/Be/sun89-birojasa-be/server/src/app.ts) dan `server/src/routes/*.ts` membuktikan komposisi *endpoint* berikut:

| Kategori / Namespace | Sumber Mount (`app.ts`) | Jumlah Route Kanonik | Mount Alias | Catatan Status Khusus |
|---|---|---:|---:|---|
| **Health Probes** (`/api/health*`) | `app.get(...)` langsung (`L85–139`) | 3 | — | Dipasang **sebelum** `apiRateLimiter` (bebas autentikasi & *rate limit*); hanya `/api/health/live` yang dipanggil Frontend (`useLiveSync.tsx`). |
| **Auth** (`/api/auth/*`) | `authRouter` (`L145`) | 3 | — | `loginRateLimiter` pada `POST /login`; `requireAuth` pada `GET /me` & `POST /change-password`. |
| **Orders** (`/api/orders/*`) | `orderRouter` (`L146`) | 39 | *(2 path alias internal)* | Mencakup Stage 1–8, aksi kurir *pickup/samsat/delivery*, verifikasi biaya/pembayaran, & arsip. 2 *path alias* internal: `GET /archive` (`archived`) & `DELETE /archived/clear-all` (`archive/clear-all`). |
| **Pricing** (`/api/pricing/*`) | `pricingRouter` (`L147`) | 15 | *(2 alias method/path)* | Tarif dasar Samsat, konfigurasi biaya layanan (`batch-replicate`), & tarif operasional per Samsat (`PUT`/`POST`, `DELETE` query vs `:id`). |
| **Finance** (`/api/finance/*`) | `financeRouter` (`L148`) | 32 | *(3 alias internal)* | Tagihan, pembayaran, verifikasi pembayaran, profit, laba-rugi/PnL, cashback/refund, void, kas kantor, pengeluaran, kas messenger, rekonsiliasi, & 2 *route* transfer `410 TRANSFERS_DISABLED`. |
| **Users & Customer Accounts** (`/api/users/*`) | `userRouter` (`L149`) | 11 | — | Akun staf internal CRUD + reset password + *Permanent Erasure* (`preflight`, eksekusi, `file-deletion-jobs/:jobId/retry`) + daftar/status akun web pelanggan (`customers`). |
| **Employees** (`/api/employees/*`) | `employeeRouter` (`L150`) | 7 | — | Termasuk `GET /operational-lookup` (lookup minimal untuk Finance) & `GET /next-id`. |
| **Audit Logs** (`/api/audit-logs*` & `/api/audit*`) | `auditRouter` (`L151–152`) | 5 | +5 (`/api/audit/*`) | `GET` & `POST` aktif; 3 *route* mutasi/hapus (`DELETE /`, `POST /clear`, `DELETE /clear`) mengembalikan **405 `AUDIT_LOG_IMMUTABLE`**. |
| **Documents** (`/api/documents/*`) | `documentRouter` (`L153`) | 9 | — | Upload *multipart* (`multer` memory, maks. `5 MB` default), *in-memory single/multi-use ticket*, & *streaming* biner dengan `CSP` & `Content-Disposition`. |
| **Estimation** (`/api/estimation/*`) | `estimationRouter` (`L154`) | 5 | — | **Pengecualian Auth**: `GET /templates` & `GET /templates/:id` memakai `authenticateToken` (*optional auth*, mengizinkan anonim). |
| **Wilayah Administratif** (`/api/wilayah/*`) | `wilayahRouter` (`L155`) | 3 | — | *Non-standard envelope* (memakai `meta`, tanpa `timestamp`, error lokal `{ success: false, message }`). Seluruhnya *Backend-only*. |
| **Kantor Samsat** (`/api/samsat/offices/*`) | `samsatOfficeRouter` (`L156`) | 4 | — | Satu berkas `wilayahRoutes.ts`; *non-standard envelope*; UI memanggil `POST`/`PUT`/`DELETE` langsung dari `pricingStore` (bypass `ApiPricingProvider`). |
| **Notifications** (`/api/notifications/*`) | `notificationRouter` (`L157`) | 4 | — | Pengaturan SMTP & uji kirim email (`POST /test-email` memiliki penyimpangan *error envelope* pada status `400`). |
| **Permissions (RBAC)** (`/api/permissions/*`) | `permissionRouter` (`L158`) | 3 | — | `GET` terbuka untuk semua staf terautentikasi; `PUT /:role` (hanya `"admin"` / `"finance"`) & `POST /reset` khusus `administrator`. |
| **Payment Methods** (`/api/payment-methods/*`) | `paymentMethodRouter` (`L159`) | 6 | — | Master metode pembayaran; `GET /:id` `404` mengembalikan *envelope* tanpa objek `error`. |
| **Messenger** (`/api/messenger/*`) | `messengerRouter` (`L160`) | 10 | — | Tugas kurir, riwayat kurir, statistik kurir, & siklus penuh *reimbursement* (termasuk *void* & *permanent delete* UUID). |
| **Services** (`/api/services/*`) | `serviceRouter` (`L161`) | 4 | — | Layanan kanonik (8 layanan dilindungi dari `DELETE`). `POST /api/services` tidak ada. |
| **Order Corrections** (`/api/order-corrections/*`) | `orderCorrectionRouter` (`L162`) | 3 | — | Hanya memakai `requireAuth` (dan `requireRoles` di `/review`), tanpa `requirePermission`. Seluruhnya *Backend-only*. |
| **Public API** (`/api/v1/public/*` & `/api/public/*`) | `publicRouter` (`L165–166`) | 17 | +17 (`/api/public/*`) | Katalog publik, estimator biaya publik, pengajuan order publik + upload maks. 12 berkas, *tracking* ter-masking, serta auth/profil/kendaraan/pesanan pelanggan (`role: "customer"`). **Tidak ada pemanggil di SPA internal `src/`**. |
| **TOTAL** | **3 App Probes + 18 Routers (20 `app.use`)** | **183** | **+22** *(Total mounted: 205)* | Bandingkan dengan `documentation/openapi.yaml` *(arsip historis)* yang berisi **155** operasi (mengklaim 148) dan menyimpan **29 *endpoint* hantu** (*stale*). |

---

## 3. Arsitektur Request Pipeline & Middleware Global

Seluruh permintaan HTTP yang masuk ke Express 5 (`server/src/app.ts`) melewati urutan eksekusi tetap sebelum menyentuh *router* modul:

```mermaid
flowchart LR
    REQ["HTTP Request Masuk"] --> TP["trust proxy (CONFIG.TRUST_PROXY)"]
    TP --> SH["securityHeaders (nosniff, SAMEORIGIN, CSP/HSTS prod)"]
    SH --> CORS["cors (Whitelist Origin, credentials: true, allowedHeaders)"]
    CORS --> PARSER["express.json (limit: 10mb)"]
    PARSER --> LOG["requestLogger (X-Request-Id, redacted telemetry)"]
    LOG --> HEALTH{"Path = /api/health*?"}
    HEALTH -- Ya --> HC["Health Probe Handler (200 / 503)"]
    HEALTH -- Tidak --> RL["apiRateLimiter pada /api/* (15m sliding window)"]
    RL -- Terlampaui --> R429["429 TOO_MANY_REQUESTS + Retry-After"]
    RL -- Lolos --> ROUTER["Feature Router (/api/* atau /api/v1/public/*)"]
    ROUTER --> ROUTE_RL["Endpoint Rate Limiter (login/upload/public*)"]
    ROUTE_RL --> AUTH["Auth & RBAC (requireAuth / authenticateToken / requireRoles / requirePermission / requireStageAuthority)"]
    AUTH --> VAL["Request Validator (validation.ts / custom validator)"]
    VAL --> CTRL["Controller (normalisasi & panggil Service/Repo)"]
    CTRL --> DB["SQLite WAL / Disk Storage / In-Memory Ticket"]
    ROUTER -- Tidak cocok --> SPA["Production Static SPA atau 404 NOT_FOUND"]
    CTRL -. Error .-> ERR["errorHandler (Sanitasi Prod + Standard Error Envelope)"]
```

---

## 4. Konvensi Header, Autentikasi, & Skema Respons Standar

### 4.1 Mekanisme Autentikasi Aktual (Dua Domain JWT Terpisah)
Kedua domain menggunakan JWT HS256 yang ditandatangani oleh `JWT_SECRET` yang sama (`server/src/utils/crypto.ts`), dibedakan oleh nilai klaim `role`:
1. **API Internal (`/api/*` kecuali `/api/health*`, `/api/auth/login`, `/api/estimation/templates*`, serta `?ticket=` pada dokumen):**
   - Header wajib: `Authorization: Bearer <token>` (atau token mentah tanpa prefiks `Bearer ` yang tetap diterima oleh `requireAuth` di `server/src/middleware/auth.ts:105–108`).
   - `requireAuth` memverifikasi tanda tangan + masa berlaku JWT (24 jam / `86400s`) **dan** menanyakan tabel `users` di SQLite pada setiap *request* untuk memastikan akun masih ada (`401 REVOKED_IDENTITY`) dan `status === "Aktif"` (`401 ACCOUNT_INACTIVE`), serta menyinkronkan `role`, `jabatan`, dan `employeeId` terbaru dari database.
   - **Pengecualian:** `GET /api/estimation/templates` dan `GET /api/estimation/templates/:id` memakai `authenticateToken` (opsional; request anonim lolos dengan `req.user = null`). `GET /api/documents/:id/preview` dan `download` mengizinkan substitusi header JWT dengan *query string* `?ticket=tkt_<64-hex>`.
2. **Public API (`/api/v1/public/*` & `/api/public/*`):**
   - Endpoint katalog, estimasi, pembuatan order (`POST /orders`), serta *tracking* (`GET /orders/tracking`, `GET /orders/:orderNo/tracking`) **tidak memerlukan token**. (`POST /orders` dapat menerima JWT pelanggan secara opsional untuk mengaitkan `customer_id`).
   - Endpoint portal akun pelanggan (`/customer/me`, `/customer/password`, `/customer/orders`, `/customer/vehicles*`) menggunakan `extractCustomerAuth` yang mewajibkan `Authorization: Bearer <customer_jwt>` dengan `payload.role === "customer"`. Berbeda dengan staf internal, `extractCustomerAuth` **tidak** melakukan *re-query* ke tabel `customer_accounts.status_akun` pada setiap permintaan.
   - **Catatan Penting:** Header `X-Public-Api-Key` yang tercatat di `documentation/openapi.yaml` **tidak ada** di kode sumber mana pun dan **tidak diizinkan** oleh konfigurasi CORS `app.ts`.

### 4.2 Konvensi Header Permintaan & CORS *Whitelist*
Konfigurasi `cors` di [`server/src/app.ts:75`](file:///d:/Project%20Sun89Biro%20Jasa/Be/sun89-birojasa-be/server/src/app.ts#L75) hanya mengizinkan `allowedHeaders`:
`Content-Type`, `Authorization`, `X-Requested-With`, `X-Idempotency-Key`, `x-idempotency-key`, `Accept`, `Cache-Control`, `cache-control`.

Implikasi penting yang terdeteksi dari inspeksi silang *Frontend-Backend*:
- Header `Idempotency-Key` (tanpa prefiks `X-`, digunakan oleh `ApiFinanceProvider.recordPayment` dan dibaca oleh `orderController.verifyPayment`) **tidak tercantum** di `cors.allowedHeaders` dan berpotensi memblokir *preflight* `OPTIONS` pada deployment lintas-origin (*cross-origin*).
- Header `X-Expected-Version` (dikirim oleh `ApiFinanceProvider.payoutCashback` dan `completeCashback`) juga **tidak tercantum** di `cors.allowedHeaders` (nilai tetap terbaca jika dikirim melalui *body* `expectedVersion` dan tidak terblokir *preflight* pada *same-origin*).

### 4.3 Struktur Envelope Sukses & Error Standar
Sebagian besar *controller* mengikuti bentuk *envelope* berikut:

- **Sukses Standar:**
  ```json
  {
    "success": true,
    "message": "OK",
    "data": {},
    "timestamp": "2026-11-20T00:00:00.000Z"
  }
  ```
  *(Variasi terverifikasi: endpoint paginasi `/api/orders` menambahkan `pagination`; `/api/messenger/*` & `/api/finance/kas-messenger` menambahkan `total` atau `summary` dan kadang menghilangkan `message`; `/api/permissions` menambahkan `metadata`; beberapa `DELETE` menghilangkan `data` atau `timestamp`.)*

- **Error Standar (`errorHandler.ts` & `validation.ts`):**
  ```json
  {
    "success": false,
    "error": {
      "code": "VALIDATION_ERROR",
      "message": "Pesan kesalahan berbahasa Indonesia yang aman untuk pengguna.",
      "field": "opsionalNamaField",
      "retryAfterSeconds": 60
    },
    "timestamp": "2026-11-20T00:00:00.000Z"
  }
  ```
  *(Penyimpangan besar terdapat pada [`wilayahController.ts`](file:///d:/Project%20Sun89Biro%20Jasa/Be/sun89-birojasa-be/server/src/controllers/wilayahController.ts), [`paymentMethodController.ts:26`](file:///d:/Project%20Sun89Biro%20Jasa/Be/sun89-birojasa-be/server/src/controllers/paymentMethodController.ts#L26), dan [`notificationController.ts:87-91`](file:///d:/Project%20Sun89Biro%20Jasa/Be/sun89-birojasa-be/server/src/controllers/notificationController.ts#L87-L91) yang mengembalikan `{ success: false, message }` tanpa objek `error` — dibahas tuntas di [`37-API-ERRORS-CONTRACTS-DISCREPANCIES.md`](./37-API-ERRORS-CONTRACTS-DISCREPANCIES.md).)*

---

## 5. Peta Rujukan Dokumen Phase E

| Berkas | Fokus Pembahasan |
|---|---|
| **[`31-API-DOCUMENTATION-OVERVIEW.md`](./31-API-DOCUMENTATION-OVERVIEW.md)** *(dokumen ini)* | Arsitektur global API, *namespace*, *pipeline* middleware, model autentikasi ganda, header, & konvensi *envelope*. |
| **[`32-API-ENDPOINT-INVENTORY.md`](./32-API-ENDPOINT-INVENTORY.md)** | Katalog induk **seluruh 183 *endpoint* kanonik + 22 mount alias** beserta hak akses, pemanggil Frontend, handler, & status aktualitas. |
| **[`33-AUTH-AUTHORIZATION-MIDDLEWARE-API.md`](./33-AUTH-AUTHORIZATION-MIDDLEWARE-API.md)** | Kontrak lengkap middleware keamanan, `validation.ts`, `/api/health*`, `/api/auth/*`, `/api/users/*`, `/api/employees/*`, `/api/permissions/*`, `/api/audit-logs`, & `/api/notifications/*` + *Trace Table*. |
| **[`34-ORDER-MESSENGER-API.md`](./34-ORDER-MESSENGER-API.md)** | Kontrak rinci 39 *endpoint* `/api/orders/*`, 3 `/api/order-corrections/*`, & 10 `/api/messenger/*` + aturan *free-text notes*, Stage 6 SVP, *workflow tasks*, & *Trace Table*. |
| **[`35-FINANCE-API.md`](./35-FINANCE-API.md)** | Kontrak rinci 32 *endpoint* `/api/finance/*` (termasuk OCC `payoutCashback`, *idempotency* UUID `delete`/`verify`, *void*, serta `410 TRANSFERS_DISABLED`) + *Trace Table*. |
| **[`36-MASTER-DATA-DOCUMENT-PUBLIC-API.md`](./36-MASTER-DATA-DOCUMENT-PUBLIC-API.md)** | Kontrak 46 *endpoint* Master Data & Dokumen (*multipart* + *ticket streaming*) serta 17 *endpoint* Public API (`/api/v1/public/*`) + *Trace Table* & diagram alur publik. |
| **[`37-API-ERRORS-CONTRACTS-DISCREPANCIES.md`](./37-API-ERRORS-CONTRACTS-DISCREPANCIES.md)** | Katalog lengkap status & kode error HTTP (`400`–`503`), mekanisme sanitasi produksi & `actionErrorClassifier`, penyimpangan kontrak kode vs Frontend vs `openapi.yaml` *(historis)*. |
| **[`38-PHASE-E-API-DOCUMENTATION-REPORT.md`](./38-PHASE-E-API-DOCUMENTATION-REPORT.md)** | Laporan penyelesaian Phase E: statistik terverifikasi, daftar *confirmed/unknown*, kepatuhan batasan, & rekomendasi menuju Phase F. |
