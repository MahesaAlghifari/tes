# 23 — Siklus Hidup Permintaan API (*API Request Lifecycle*)

> **Basis Bukti:** Inspeksi statis pada Backend (`server/src/app.ts`, `server/src/middleware/{securityHeaders,logger,rateLimiter,auth,validation,errorHandler}.ts`, `server/src/utils/aliasNormalizer.ts`, `server/src/controllers/{document,permission,wilayah,order,user}Controller.ts`) dan Frontend (`src/app/hooks/useActionFeedback.ts`, `src/app/utils/actionErrorClassifier.ts`, `src/data/api/*.ts`, `src/app/config/appConfig.ts`).

---

## 1. Gambaran Langkah Eksekusi Lengkap (*End-to-End Request Lifecycle*)

Setiap permintaan dari antarmuka React ke API Express melewati **18 tahapan aktual** (dengan beberapa variasi untuk rute publik, streaming dokumen, dan *bypass* controller tertentu):

1. **Trigger UI & Penguncian Duplikat (`useActionFeedback` / `isSubmittingRef`):** Komponen memanggil fungsi aksi; `runAction()` (`useActionFeedback.ts:131–169`) memeriksa `inFlightKeysRef.current.has(key)` dan langsung menolak klik ganda lokal dengan sintetik `409 CONCURRENT_GUARD`.
2. **Penyiapan Payload & Header Klien:** Store atau `Api*Provider` memetakan data UI ke DTO, menghapus field terlarang (`sanitizeUpdatesForPut`, strip `noInvoice`), dan merakit header dari `localStorage` (`auth_token` atau `sun89_auth_token`).
3. **Pengiriman HTTP (`fetchWithTimeout` vs. Raw `fetch`):** Mutasi utama memakai `fetchWithTimeout(..., 15000)` (`25000ms` untuk upload dokumen); pembacaan latar dan *direct-fetch store* memakai raw `fetch` (sebagian dengan `AbortController`). Base URL diselesaikan oleh `resolveApiBaseUrl()` (`VITE_API_BASE_URL` → `"/api"` di browser → `http://localhost:3001/api`).
4. **`trust proxy` & Security Headers (`app.ts:52–59`, `securityHeaders.ts:9–35`):** Express mengatur IP resolusi proxy, menghapus `X-Powered-By`, dan memasang `X-Content-Type-Options: nosniff`, `X-Frame-Options: SAMEORIGIN`, `X-XSS-Protection: 0`, `Referrer-Policy`, `Permissions-Policy`, serta `Strict-Transport-Security` bila mode produksi HTTPS.
5. **CORS Gate (`app.ts:62–77`):** Mengizinkan request tanpa `origin` atau yang berada dalam `CONFIG.getAllowedOrigins()`, mengizinkan header `Authorization`, `X-Idempotency-Key`, `Content-Type`, dll. *(Catatan: origin tak diizinkan memanggil `callback(new Error(...))` tanpa `statusCode`, sehingga berujung HTTP `500` di `errorHandler`)*.
6. **Body Parsing (`app.ts:80`):** `express.json({ limit: "10mb" })` mem-parse JSON body *(kecuali rute `multipart/form-data` di `/documents/upload` dan `/public/orders` yang diproses oleh `multer.memoryStorage()`)*.
7. **Request Logging & Correlation ID (`logger.ts:36–67`):** Membaca `X-Request-Id` / `X-Correlation-Id` atau membuat `req-<timestamp>-<rand>`, memasangnya ke header respons `X-Request-Id`, lalu mencatat log saat `res.on("finish")` dengan menyensor parameter sensitif (`ticket`, `token`, `password`, `secret`, `key`, `authorization` → `[REDACTED]`).
8. **Health Probes (`app.ts:85–139`, Bebas Rate Limiter):** `GET /api/health` dan `/api/health/live` merespons langsung; `/api/health/ready` mengeksekusi `SELECT 1 AS alive` serta `fs.accessSync(CONFIG.UPLOAD_DIR, W_OK)`.
9. **Rate Limiting Global & Spesifik (`app.ts:142`, `rateLimiter.ts`):**
   - `apiRateLimiter` dipasang di `/api` (berlaku untuk rute internal maupun `/api/v1/public/*`), dengan `skipInTests: true` saat `NODE_ENV === "test"`.
   - Limiter spesifik per rute: `loginRateLimiter` (**tetap aktif** meski `NODE_ENV === "test"`), `uploadRateLimiter`, `publicGeneralRateLimiter`, `publicOrderRateLimiter`, `publicTrackingRateLimiter`.
   - Menginjeksi header `X-RateLimit-Limit`, `X-RateLimit-Remaining`, `X-RateLimit-Reset`, dan bila melampaui batas menyetel `Retry-After` + HTTP `429 TOO_MANY_REQUESTS`.
10. **Routing & Autentikasi (`auth.ts`):**
    - Rute terproteksi internal menjalankan `requireAuth` (`validateTokenAndUser`) yang memverifikasi HS256 JWT dan melakukan kueri real-time ke tabel `users` (`status === 'Aktif'`, `jabatan`/`role`/`employeeId` terbaru), menyuntikkan hasilnya ke `req.user`.
    - Pengecualian: `GET /estimation/templates` memakai `authenticateToken` (opsional); `GET /documents/:id/preview|download` mengecek JWT atau `?ticket=...` di dalam controller; `/api/v1/public/*` tanpa `requireAuth` (profil pelanggan mengecek `extractCustomerAuth()` di controller).
11. **Otorisasi RBAC (`auth.ts:153–580`):** `requireRoles(...)` memeriksa peran kanonikal (`administrator` bypass), `requirePermission(target, action)` memeriksa matriks JSON SQLite `role_permissions`, `requireStageAuthority` memeriksa Stage 1–8 (`stage6_supervisi` dikunci untuk non-SVP), dan `requireUserSelfOrAdmin` mengecek identitas diri.
12. **Normalisasi & Validasi Payload (`validation.ts` & `aliasNormalizer.ts`):** Memutasi `req.body` *in-place* untuk menyatukan alias, menolak konflik (`400 CONFLICTING_ALIASES`), mengonversi angka, menjalankan `assertNoProtectedFieldViolations` (`403 PROTECTED_FIELD_VIOLATION`), dan memeriksa aturan angka (`pricingSanityCheck`).
13. **Eksekusi Controller → Service → Repository / Direct DB:** Controller mengekstrak `req.user`, `req.params`, `req.body`, dan header `X-Idempotency-Key` / `X-Expected-Version`, lalu meneruskannya ke Service (atau langsung ke Repository/`db` pada controller tertentu).
14. **Persistensi & Transaksi (`db.ts`, `localDiskDocumentStorage.ts`, `documentTicketService.ts`):** Operasi multi-tabel dibungkus `runInTransaction()` (`BEGIN IMMEDIATE;` / `SAVEPOINT`).
15. **Pembentukan Response Envelope:** Mengembalikan JSON standar (atau binary stream pada download/preview dokumen).
16. **Penanganan Error Terpusat (`errorHandler.ts`):** Menangkap `next(err)`; di produksi menyamarkan error `>= 500` dan pesan yang mengandung pola SQLite/SQL/path OS/stack trace, sambil mempertahankan `field` & `retryAfterSeconds`.
17. **Parsing Respons & Error Klien (`parseApiErrorResponse`, `actionErrorClassifier.ts`):** Respons HTTP `401` langsung memancarkan `window` `CustomEvent("sun89_auth_unauthorized")` untuk logout otomatis; pesan error disanitasi dari token/SQL/path dan diklasifikasikan ke `ActionErrorCode`.
18. **Pembaruan State Store & UI:** Store memperbarui cache internal (optimistis dengan rollback atau pesimistis), memicu *listener* React (`notify()`), dan menandai error atau loading per tombol.

---

## 2. Spesifikasi Header Struktural & Response Envelopes

### 2.1 Header Permintaan & Respons Struktural (Tanpa Nilai Rahasia)

| Nama Header | Arah | Fungsi & Catatan Implementasi | Evidence |
|---|---|---|---|
| `Authorization` | Request | Pembawa `Bearer <JWT>` (dibaca oleh `extractToken` di `auth.ts:105`). | `auth.ts:105`, `api*Provider.ts` |
| `Content-Type` | Request | `application/json` untuk JSON; sengaja **dikosongkan** saat upload `FormData` agar browser mengisi boundary multipart. | `apiDocumentProvider.ts:88` |
| `X-Idempotency-Key` *(dan `Idempotency-Key`)* | Request | Kunci UUID mencegah eksekusi ganda pada buat order, cashback, hapus ledger, verifikasi bayar. *(Catatan: `apiFinanceProvider.recordPayment` mengirim `"Idempotency-Key"`, sementara lainnya `"X-Idempotency-Key"`).* | `apiOrderProvider.ts:628`, `apiFinanceProvider.ts:908, 1002` |
| `X-Expected-Version` | Request | Versi integer OCC pada `cashback-payout` & `cashback-complete`. | `apiFinanceProvider.ts:1005, 1053` |
| `X-Request-Id` / `X-Correlation-Id` | Req / Res | Pelacakan log request; backend menghasilkan `req-<ms>-<rand>` jika kosong dan mengembalikannya di response. | `logger.ts:38–42` |
| `X-RateLimit-Limit`, `-Remaining`, `-Reset`, `Retry-After` | Response | Metadata sliding-window rate limiter per IP. | `rateLimiter.ts:74–83` |
| `Content-Security-Policy`, `Content-Disposition`, `Accept-Ranges` | Response *(Dokumen)* | Streaming `/preview` menghapus `X-Frame-Options` & memasang CSP `frame-ancestors`; `/download` memasang `default-src 'none'; sandbox;`. | `documentController.ts:248–307` |

### 2.2 Variasi Bentuk *Response Envelope* Aktual

| Bentuk Envelope | Struktur JSON | Dipakai Oleh |
|---|---|---|
| **Standard Success** | `{ success: true, message?, data?, timestamp }` | `orderController`, `financeController`, `userController`, `documentController`, `pricingController`, `publicController` |
| **Paginated Success** | `{ success: true, message: "OK", data: [...], pagination: {...}, timestamp }` | `orderController.getOrders` & `getArchivedOrders` |
| **Permission Variants** | `GET`: `{ success: true, data, metadata, timestamp }` · `PUT`: `{ success: true, message, data, version, updatedAt, timestamp }` | `permissionController.ts` |
| **Non-Standard Success (`wilayah`)** | `{ success: true, meta?: {...}, data }` *(tanpa `timestamp`)* | `wilayahController.ts` |
| **Standard Error** | `{ success: false, error: { code, message, field?, retryAfterSeconds?, details? }, timestamp }` | `errorHandler.ts`, `auth.ts`, `rateLimiter.ts`, `app.ts` (404) *(Catatan: `details` disembunyikan bila `NODE_ENV === "production"`)* |
| **Non-Standard Error (`wilayah`)** | `{ success: false, message }` *(tanpa objek `error` maupun `timestamp`)* | `wilayahController.ts` (menangani error di controller, mem-bypass `errorHandler.ts`) |

---

## 3. Diagram Siklus Hidup Request API (Mermaid)

```mermaid
flowchart TD
    T["UI Action -> useActionFeedback (inFlightKeysRef guard)"] --> FE_PREP["Store / ApiProvider: Transform DTO + Auth / Idempotency Headers"]
    FE_PREP -->|"fetchWithTimeout(15s/25s) atau raw fetch()"| G_MW["Express Global Middleware (securityHeaders -> cors -> json 10mb -> requestLogger)"]
    G_MW --> PROBE{Health Probe?}
    PROBE -->|"Ya (/api/health*)"| H_RES["200 / 503 JSON Langsung"]
    PROBE -->|Tidak| RL["Rate Limiters (/api global + route limiters)"]
    RL -->|"Limit Terlampaui"| E429["429 TOO_MANY_REQUESTS + Retry-After"]
    RL --> AUTH_CHECK["Auth & RBAC (validateTokenAndUser -> requireRoles / Permission / StageAuthority)"]
    AUTH_CHECK -->|"401 / 403"| ERR_H["errorHandler.ts (Produksi: Mask >=500 & SQL/Path)"]
    AUTH_CHECK --> VAL["validation.ts + aliasNormalizer (In-Place req.body Mutation)"]
    VAL -->|400 / 403| ERR_H
    VAL --> CTRL["Controller Handler"]
    CTRL -->|"Standard / Bypass"| DATA["Service / DB Repository / Raw SQLite / Disk / Ticket Map"]
    DATA -->|"Throw ApiError / Error"| ERR_H
    DATA --> RES["200 / 201 JSON Envelope atau Binary Stream"]
    ERR_H --> FE_ERR["parseApiErrorResponse() -> 401 Event? -> Sanitize & classifyActionError()"]
    RES --> FE_OK["Store Cache Update (Optimistic Reconcile atau Pessimistic) -> UI Re-render"]
```

---

## 4. Ringkasan Evidence & Kepercayaan

- **Status Keseluruhan:** **Confirmed** — seluruh urutan middleware, mutasi header/`req.body`, variasi amplop respons, sanitasi `errorHandler`, dan klasifikasi error klien diverifikasi langsung dari kode sumber.
- **Diskrepansi yang Tercatat:**
  1. `wilayahController.ts` tidak menggunakan envelope standar `error: { code, message }` + `timestamp`, dan melewati `errorHandler.ts`.
  2. `cors` error pada origin ditolak memakai `new Error(...)` tanpa `statusCode`, sehingga menjadi HTTP `500` saat mencapai `errorHandler`.
  3. Header idempotensi di `ApiFinanceProvider.recordPayment` (`"Idempotency-Key"`) berbeda penulisan dengan aksi lain (`"X-Idempotency-Key"`).
  4. `apiRateLimiter` dipasang global di `/api`, sehingga ikut membungkus `/api/v1/public/*` bersama limiter publik per router/endpoint.
