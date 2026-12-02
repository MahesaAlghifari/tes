# 36 — Kontrak API Master Data, Dokumen & Public Portal

> **Basis Bukti:** Inspeksi statis [`pricingRoutes.ts`](file:///d:/Project%20Sun89Biro%20Jasa/Be/sun89-birojasa-be/server/src/routes/pricingRoutes.ts), [`serviceRoutes.ts`](file:///d:/Project%20Sun89Biro%20Jasa/Be/sun89-birojasa-be/server/src/routes/serviceRoutes.ts), [`estimationRoutes.ts`](file:///d:/Project%20Sun89Biro%20Jasa/Be/sun89-birojasa-be/server/src/routes/estimationRoutes.ts), [`paymentMethodRoutes.ts`](file:///d:/Project%20Sun89Biro%20Jasa/Be/sun89-birojasa-be/server/src/routes/paymentMethodRoutes.ts), [`wilayahRoutes.ts`](file:///d:/Project%20Sun89Biro%20Jasa/Be/sun89-birojasa-be/server/src/routes/wilayahRoutes.ts), [`documentRoutes.ts`](file:///d:/Project%20Sun89Biro%20Jasa/Be/sun89-birojasa-be/server/src/routes/documentRoutes.ts), [`publicRoutes.ts`](file:///d:/Project%20Sun89Biro%20Jasa/Be/sun89-birojasa-be/server/src/routes/publicRoutes.ts), seluruh *controller/service/validator* terkait (`fileValidation.ts`, `documentTicketService.ts`, `estimationValidator.ts`, `publicPricingEstimator.ts`), dan pemanggil Frontend.

---

## 1. API Master Pricing (`/api/pricing/*` — 15 Endpoints)

Semua *route* membutuhkan `requireAuth`; mutasi (`POST`, `PUT`, `DELETE`) membutuhkan `requireRoles("administrator", "admin")` tanpa `requirePermission`.

| Endpoint | Input (Query / Path / Body) | Respons & Error Codes | Pemanggil & Catatan |
|---|---|---|---|
| `GET /api/pricing/effective` | Query: `samsatId?`, `jurisdiction?` (`"ASAL"\|"TUJUAN"\|"STANDARD"`), `tipeKendaraan?` (`"Motor"`/`"Mobil"`). | `200`: `data: ResolvedTariff[]` (`effectivePrice`, `source: "OVERRIDE"\|"DEFAULT"\|"NONE"`, `status`, `isExplicitZero`, `overrideId`, `nationalDefaultPrice`, `overridePrice`). | **Backend-only** *(Store menghitung lokal)*. |
| `GET /api/pricing/samsat` | — | `200`: `data: SamsatCostItem[]`. | **Frontend-used:** `ApiPricingProvider.initFromApi`. |
| `GET /api/pricing/samsat/:id` | Path: `id` | `200`: `data: SamsatCostItem`; `404 ITEM_NOT_FOUND`. | **Backend-only**. |
| `POST /api/pricing/samsat` | Body (`normalizeSamsatPricingPayload`): wajib `namaItem\|name\|nama_item` (`2..80` char), `kategori\|category` (`"Mutasi Keluar"\|"Mutasi Masuk"`); opsional `vehicleScope\|tipeKendaraan`, `code` (`^[A-Z0-9._-]{2,20}$`), `basePrice\|biayaDasar` (`int >=0`), `basePriceR2\|biayaDasarR2` (`int >=0`), `active`, `activeR2`, `deskripsi`. | `201`: `data: SamsatCostItem`; `400` (`VALIDATION_ERROR`, `CONFLICTING_ALIASES`), `403`, `409 DUPLICATE_COMPONENT`. | **Frontend-used:** `HargaDasarSamsat.tsx` -> `pricingStore` -> `ApiPricingProvider.addSamsatItem`. |
| `PUT /api/pricing/samsat/:id` | Path: `id`; Body parsial `SamsatCostItem` + validasi harga `>=0`. | `200`: `data: SamsatCostItem`; `400`, `403`, `404 ITEM_NOT_FOUND`, `500 UPDATE_FAILED`. | **Frontend-used:** `HargaDasarSamsat.tsx` -> `ApiPricingProvider.updateSamsatItem`. |
| `GET /api/pricing/services` | — | `200`: `data: ServiceFeeConfigWithId[]`. | **Frontend-used:** `ApiPricingProvider.initFromApi`. |
| `POST /api/pricing/services/batch-replicate` | Body: `{ serviceId, serviceName?, sourceConfig, scope: { applyBiayaLayanan, applyBiayaTambahan, applyBiayaLainnya, applyKomponenSamsat? }, overridePolicy ("PRESERVE_EXISTING_CUSTOM"\|"OVERWRITE_ALL") }`. | `200`: `{ success: true, message, data: { updatedCount, preservedCount, totalCount }, timestamp }`. `400 VALIDATION_ERROR`. | **Frontend-used:** `BiayaLayanan.tsx` -> `ApiPricingProvider.batchReplicateServicePricing`. |
| `POST /api/pricing/services` | Body (`normalizeServicePricingPayload`, *sensitive aliases*): wajib `serviceName\|layanan\|service_name` & `wilayah\|namaSamsat`; opsional `serviceId`, `samsatId`, `biayaJasa`, `biayaAntarJemput`, + objek konfigurasi lengkap (`data_json`). | `201`: `data: ServiceFeeConfigWithId`; `400` (`VALIDATION_ERROR`, `CONFLICTING_ALIASES`), `404 SAMSAT_NOT_FOUND`, `409 DUPLICATE_CONFIG`. | **Frontend-used:** `BiayaLayanan.tsx:1502` -> `ApiPricingProvider.createServicePricing`. |
| `PUT /api/pricing/services/:id` | Path: `id` (`<serviceId>:<samsatId>`); Body sama (`serviceName` & `wilayah` opsional; *upsert* `ON CONFLICT(id) DO UPDATE`). | `200`: `data: ServiceFeeConfigWithId`; `400`, `500 UPDATE_FAILED`. | **Frontend-used:** `BiayaLayanan.tsx:1304` *(Provider menghapus alias lama sebelum mengirim `PUT`)*. |
| `DELETE /api/pricing/services/:id` | Path: `id` | `200`: `{ success: true, message, timestamp }` *(tanpa `data`)*; `404 NOT_FOUND`. | **Frontend-used:** `BiayaLayanan.tsx:1087`. |
| `GET /api/pricing/samsat-tariffs` | Query: `samsatId?`, `tipeKendaraan?` (`"Mobil"`/`"Motor"`). | `200`: `data: SamsatOperationalTariffRecord[]` (`is_active = 1`). | **Frontend-used:** `ApiPricingProvider.getSamsatOperationalTariffs`. |
| `PUT /api/pricing/samsat-tariffs` & alias `POST` | Body single: `{ samsatId, pricingItemId, nominal (>=0), tipeKendaraan? }`; atau batch `{ samsatId, tariffs: [...], tipeKendaraan? }`. | `200` *(pada `PUT` & `POST`)*: `data: SamsatOperationalTariffRecord \| SamsatOperationalTariffRecord[]`; `400`, `404` (`SAMSAT_NOT_FOUND`, `PRICING_ITEM_NOT_FOUND`). | **Frontend-used (`PUT`):** `HargaDasarSamsat.tsx`. `POST` **Backend-only**. |
| `DELETE /api/pricing/samsat-tariffs` & `DELETE /api/pricing/samsat-tariffs/:id` | Query: `samsatId`, `pricingItemId`, `tipeKendaraan?` (def `"Mobil"`); atau Path: `id`. | `200`: `data: { success, reverted, alreadyDefault, fallbackDefault }` *(idempoten reset ke default nasional)*. | **Frontend-used (query):** `HargaDasarSamsat.tsx` -> `pricingStore`. Path `:id` **Provider-only (UI Unused)**. |

---

## 2. API Master Services, Estimation Templates, & Payment Methods

### 2.1 Services (`/api/services/*` — 4 Endpoints)
| Endpoint | Input & Aturan | Respons & Error | Pemanggil |
|---|---|---|---|
| `GET /api/services` | Query: `activeOnly?` (`"true"` filter `status_aktif = 1`). | `200`: `data: ServiceEntity[]`. | `serviceStore.initFromApi` *(tidak kirim `activeOnly`)*. |
| `GET /api/services/:id` | Path: `id` | `200`: `data: ServiceEntity`; `404 SERVICE_NOT_FOUND`. | **Backend-only**. |
| `PUT /api/services/:id` | Path: `id` (wajib 1 dari 8 `CANONICAL_SERVICE_IDS`). Body: `{ deskripsi?, requirements?, status_aktif?, urutan?, nama_layanan? }` *(`nama_layanan` dikunci server, ubah `requirements` menaikkan `requirements_version`)*. | `200`: `data: ServiceEntity`; `400` (`INVALID_SERVICE_ID`, `INVALID_REQUIREMENTS`), `404 SERVICE_NOT_FOUND`. | `MasterLayanan.tsx:97` -> `serviceStore.updateService`. |
| `DELETE /api/services/:id` | Path: `id` | `200`: `data: { success, softDeactivated?, message? }`; **`400 CANONICAL_SERVICE_PROTECTED`** untuk 8 ID kanonik! | `serviceStore.deleteService` *(UI Unused)*. |

### 2.2 Estimation Templates (`/api/estimation/*` — 5 Endpoints)
- **Pengecualian Autentikasi:** `GET /templates` & `GET /templates/:id` menggunakan `authenticateToken` (*opsional auth* — permintaan anonim diizinkan).
- **`GET /api/estimation/templates` (`initFromBackend`) & `GET /api/estimation/templates/:id` (`Backend-only`):** Mengembalikan `EstimationTemplateConfig[]` / tunggal (fallback 10 `CANONICAL_DEFAULT_TEMPLATES`; `404 TEMPLATE_NOT_FOUND`).
- **`PUT /api/estimation/templates/:id`** (`administrator, admin`): Validasi ketat di [`estimationValidator.ts`](file:///d:/Project%20Sun89Biro%20Jasa/Be/sun89-birojasa-be/server/src/validators/estimationValidator.ts) — `serviceType`/`vehicleType` *immutable* (`400 IMMUTABLE_FIELD`), rentang angka (`koefisienDenda 0..5`, `pembagiBulan 1..60`, `kelipatanPembulatan 1..10M`, dll.), `components[]` tervalidasi terhadap `BUILTIN_RULE_HANDLERS` (`400 INVALID_RULE_REFERENCE`, `DUPLICATE_COMPONENT_ID`), & `accIdRates` (`400 INVALID_ACC_ID_RATES`). Dipanggil oleh `EstimationMasterManager`, `Estimator*`, `BiayaLayanan` -> `estimationStore.performTemplatePut`.
- **`POST /api/estimation/templates/:id/reset` (`Frontend-used`) & `POST /api/estimation/reset-all` (`Store-only / UI Unused`):** Mengembalikan konfigurasi template ke acuan *workbook* resmi (`200`).

### 2.3 Payment Methods (`/api/payment-methods/*` — 6 Endpoints)
- **`GET /api/payment-methods`** (`requireAuth`): Query `status?`, `activeOnly?`. Dipanggil `paymentMethodStore.initFromApi`.
- **`GET /api/payment-methods/:id`** (`requireAuth`, **Backend-only**): **Penyimpangan Envelope 404** (`paymentMethodController.ts:26`) mengembalikan `{ success: false, message: "Metode pembayaran tidak ditemukan" }` tanpa objek `error` dan `timestamp`.
- **`POST /api/payment-methods` (`201`), `PUT /:id` (`200`), `PATCH /:id/status` (`200`, *Backend-only*), `DELETE /:id` (`200`):** Memerlukan `administrator, admin, finance` + `requirePermission("master-metode-pembayaran", "manage")`.
  - `"Tunai"` memaksa `bank="Tunai"`, mengosongkan rekening, dan memblokir duplikat aktif (`409 DUPLICATE_TUNAI`).
  - `"Transfer Bank"` mewajibkan `bank`, `nama_rekening`, `nomor_rekening` dan menolak duplikat `(bank, nomor_rekening)` (`409 DUPLICATE_ACCOUNT`).
  - `DELETE /:id` menolak jika masih dirujuk di `kas_kantor`, `kas_messenger`, `pengeluaran`, atau `invoice_payments` (`409 CANNOT_DELETE_REFERENCED_PAYMENT_METHOD`).
  - *Discrepancy Frontend:* `paymentMethodStore.addPaymentMethod` (`L186`) & `updatePaymentMethod` (`L207`) membaca `payload.message` bukan `payload.error?.message`.

---

## 3. API Wilayah Administratif & Kantor Samsat (`/api/wilayah/*` & `/api/samsat/offices/*` — 7 Endpoints)

> **Catatan Envelope Khusus [`wilayahController.ts`](file:///d:/Project%20Sun89Biro%20Jasa/Be/sun89-birojasa-be/server/src/controllers/wilayahController.ts):** Seluruh 7 handler **tidak** memanggil `next(err)` / `errorHandler.ts` dan **tidak** menyertakan `timestamp`. Seluruh error 4xx/500 memakai format flat `{ success: false, message }` (tanpa `error.code`).

| Endpoint | Input & Middleware | Respons & Status Error | Pemanggil & Catatan |
|---|---|---|---|
| `GET /api/wilayah` | `requireAuth`. Query: `provinsi?`, `jenis?` (`"Kabupaten"\|"Kota"`), `search?`, `hasSamsat?` (`"true"\|"false"`). *(Param `kabupaten`/`kecamatan` tidak didukung.)* | `200`: `{ success: true, meta: { total, sumber: "Keputusan Menteri Dalam Negeri Nomor 300.2.2-2138 Tahun 2025", tahun: 2025 }, data: WilayahRecord[] }`. | **Backend-only** *(UI baca file statis `wilayahIndonesiaData.ts`)*. |
| `GET /api/wilayah/provinces` | `requireAuth`. | `200`: `{ success: true, meta: {...}, data: ProvinceSummary[] }`. | **Backend-only**. |
| `GET /api/wilayah/:kode` | `requireAuth`. Path: `kode`. | `200`: `{ success: true, data: WilayahRecord }` *(tanpa `meta`)*. `404`: `{ success: false, message }`. | **Backend-only**. |
| `GET /api/samsat/offices` | `requireAuth`. | `200`: `{ success: true, meta: { total }, data: SamsatOfficeRecord[] }`. | `ApiPricingProvider.initFromApi:160`. |
| `POST /api/samsat/offices` | `requireAuth`, `requireRoles("administrator", "admin")`. Body: `{ name (wajib), wilayah (wajib), kode_kabupaten_kota (wajib), alamat?, maps_url?\|mapsUrl? }`. | `201`: `{ success: true, data: SamsatOfficeRecord }`; `400` (field wajib / `maps_url` tidak valid via `sanitizeGoogleMapsUrl`); `404` (`kode_kabupaten_kota` tidak ditemukan). | `WilayahSamsatManager` -> `pricingStore.addSamsat` *(Direct `fetch` bypass `ApiPricingProvider`)*. |
| `PUT /api/samsat/offices/:id` | `requireAuth`, `requireRoles("administrator", "admin")`. Body parsial `{ name?, wilayah?, alamat?, maps_url?, kode_kabupaten_kota?, is_verified?, status_aktif? }`. | `200`: `{ success: true, data: SamsatOfficeRecord }`; `400`, `404`. *(Field `nama_provinsi` dari `linkSamsatToWilayah` diabaikan backend.)* | `pricingStore.updateSamsat` & `linkSamsatToWilayah` *(Direct `fetch`)*. |
| `DELETE /api/samsat/offices/:id` | `requireAuth`, `requireRoles("administrator", "admin")`. | `200`: `{ success: true, message: "Kantor Samsat berhasil dihapus" }`; `404`; `409` (jika dirujuk `service_pricing_configs`, `samsat_operational_tariffs`, atau `orders`). | `pricingStore.deleteSamsat` *(Direct `fetch`)*. |

---

## 4. API Manajemen Dokumen & *Streaming* Berkas (`/api/documents/*` — 9 Endpoints)

- **Aturan Upload (`POST /api/documents/upload`):** `uploadRateLimiter` (**30 req/mnt**), `multer.memoryStorage()`, field `"file"` (`files: 1`), batas ukuran `CONFIG.MAX_FILE_SIZE_BYTES` (default **5 MB** / `5,242,880` B, maksimal 50 MB). Melewati batas dikembalikan sebagai **`400 FILE_TOO_LARGE`** (bukan `413`).
- **Validasi Biner (`fileValidation.ts`):** Hanya menerima **PDF, JPEG, PNG, WEBP** dengan pemeriksaan *magic bytes*, struktur internal (`%%EOF`, `FF D9`, `IHDR/IEND`, `RIFF..WEBP`), kecocokan ekstensi, pencegahan ekstensi ganda (`SUSPICIOUS_DOUBLE_EXTENSION`), dan anti-XSS SVG/HTML/PHP di header PDF. *(Discrepancy UI: `OrderDocumentListSection.tsx:178` menyertakan `.heic` pada `<input accept>` namun ditolak backend `400 INVALID_FILE_SIGNATURE`.)*
- **Tiket Akses In-Memory (`documentTicketService.ts`):** Format `tkt_<64 hex>`, disimpan di `Map` memori server dengan TTL `CONFIG.TICKET_TTL_SECONDS` (default `60`s). Tiket `preview` mengizinkan **`maxUses = 30`** (untuk *PDF range requests*), sedangkan `download` bersifat **single-use (`maxUses = 1`)**. Tiket kadaluarsa/habis jatuh ke **`401 UNAUTHENTICATED`**.

| Endpoint | Input & Auth | Header Streaming / Respons | Pemanggil |
|---|---|---|---|
| `POST /api/documents/upload` | `requireAuth`, `uploadRateLimiter`. Multipart `FormData`: `file` (wajib), `documentType\|type\|tipe_dokumen`, `orderNo\|order_no`, `invoiceId\|invoice_id`, `metadata` (JSON string/obj). | `201`: `data: DocumentEntity`. Error: `400` (`MISSING_FILE`, `DISALLOWED_FILE_EXTENSION`, `FILE_TOO_LARGE`, `CONFLICTING_ALIASES`, `INVALID_METADATA`, `INVOICE_ORDER_MISMATCH`, error biner), `404` (`ORDER_NOT_FOUND`, `INVOICE_NOT_FOUND`), `429`, `500 STORAGE_ERROR`. | `FinanceContent`, `FinanceAddPage`, `OrderTracking` -> `ApiDocumentProvider.uploadDocument`. |
| `GET /api/documents/order/:orderNo` | `requireAuth` (`messenger` dibatasi order sendiri/kosong). | `200`: `data: DocumentEntity[]` (`is_active = 1`); `403 FORBIDDEN`. | `OrderTracking`, `FinanceDetailPage` -> `ApiDocumentProvider`. |
| `GET /api/documents/invoice/:invoiceId` | `requireAuth` (menolak `messenger` -> `403`). | `200`: `data: DocumentEntity[]`. | `ApiDocumentProvider` *(UI Unused)*. |
| `POST /api/documents/:id/ticket` | `requireAuth` + matriks kepemilikan dokumen. Body: `{ operation?: "preview" \| "download" }`. | `201`: `data: { ticket, expiresInSeconds: 60, documentId, operation }`; `403 FORBIDDEN_DOCUMENT_ACCESS`, `404 DOCUMENT_NOT_FOUND`. | `DocumentPreviewModal`, `OrderHistoryDocumentDialog`, `FinanceContent`, `FinanceAddPage`. |
| `GET /api/documents/:id/preview` | Header JWT **atau** `?ticket=` (`preview`/`any`, maks. 30 hit). | `200` stream biner. Menghapus `X-Frame-Options`, set `Content-Security-Policy` (PDF vs image + `frame-ancestors`), `Content-Disposition: inline`, `Accept-Ranges: bytes`, `Cache-Control: private, no-cache, no-store, must-revalidate`. Error: `401`, `403`, `404`. | `DocumentPreviewModal.tsx:112`, `OrderHistoryDocumentDialog.tsx:127`, `FinanceContent.tsx:390`. |
| `GET /api/documents/:id/download` | Header JWT **atau** `?ticket=` (`download`/`any`, single-use). | `200` stream biner. Set `Content-Disposition: attachment`, `Content-Security-Policy: default-src 'none'; sandbox;`, `X-Content-Type-Options: nosniff`, `Cache-Control: private, no-cache, no-store, must-revalidate`. | `FinanceAddPage.tsx:1546`. |
| `GET /api/documents/:id` | `requireAuth` + matriks dokumen. | `200`: `data: DocumentEntity`; `403`, `404`. | `ApiDocumentProvider` *(UI Unused)*. |
| `PATCH /api/documents/:id/link-order` | `requireAuth`. Body: `{ orderNo \| order_no }`. Menginvalidasi `documentApproval` order lama & baru. | `200`: `{ success: true, message, timestamp }`; `400`, `404`. *(Provider menelan error non-OK.)* | `financeStore.ts` -> `ApiDocumentProvider.linkOrder`. |
| `DELETE /api/documents/:id` | `requireAuth` (`administrator`, `admin`, atau pengunggah asli). *Soft delete* (`is_active = 0`). | `200`: `{ success: true, message, timestamp }`; `403`, `404`. | `FinanceAddPage`, `OrderTracking` -> `ApiDocumentProvider`. |

---

## 5. Kontrak Public API (`/api/v1/public/*` & Alias `/api/public/*` — 17 Endpoints)

Seluruh 17 *endpoint* berada di bawah `publicGeneralRateLimiter` (**300 req / 15 menit / IP**). **Tidak satu pun dipanggil oleh SPA Admin `src/`.** Autentikasi pelanggan memakai `extractCustomerAuth` (`Authorization: Bearer <customer_jwt>` dengan `role === "customer"`, **tanpa** *re-query* `status_akun` pada permintaan lanjutan).

### 5.1 Katalog Publik, Estimasi, Pengajuan Order, & Tracking (8 Endpoints)
| Endpoint | Limit / Auth | Input (Query / Path / Body) & Validasi | Respons & Error |
|---|---|---|---|
| `GET /api/v1/public/services` | Public | — | `200`: `Array<{ serviceId, serviceName, kodeLayanan, kategori, memerlukanSamsatTujuan, deskripsi, persyaratan, urutan }>` (`status_aktif = 1`). |
| `GET /api/v1/public/samsat` | Public | Query: `search?`, `provinsi?` | `200`: `Array<{ samsatId, namaSamsat, wilayah, alamat, mapsUrl, kabupatenKota, provinsi, jenisWilayah }>`. |
| `GET /api/v1/public/wilayah` | Public | Query: `provinsi?` *(hanya memfilter `regencies`)* | `200`: `{ provinces: [...], regencies: [...] }`. |
| `GET /api/v1/public/payment-methods` | Public | — | `200`: `Array<{ paymentMethodId, namaMetode, bank, namaRekening, nomorRekening }>` (`status = 'aktif'`). |
| `GET /api/v1/public/pricing` | Public | Query opsional: `serviceId`, `samsatId`, `samsatTujuanId\|samsatDestinationId`, `metodeLayanan`, `tipeKendaraan`, `pkbBerlakuSd\|taxDueDate`, `nominalPkbTerakhir\|pkbAmount`, `nominalSwdkllj\|swdklljAmount`. | `200`: katalog seluruh layanan (jika tanpa `serviceId`) atau rincian estimasi awal publik (tanpa `costSnapshot` / margin internal). `404 SERVICE_NOT_FOUND`, `400 VALIDATION_ERROR`. |
| `POST /api/v1/public/orders` | `publicOrderRateLimiter` (**30/15m**); JWT pelanggan opsional; `upload.array("files", 12)` | Header: `X-Idempotency-Key?`. Body (`multipart` atau JSON): wajib `customer` (3–100 char), `nomorHP\|nomor_hp` (`/^08\d{7,13}$/`), `nopol` (regex plat RI), `serviceId\|layanan`, `samsatAsalId\|wilayahSamsatAsal`, (`samsatTujuanId` jika wajib). Harga dihitung ulang penuh oleh server (`Bayar di Akhir`, `CUSTOMER_WEB`). | **`201`** *(selalu `201` termasuk replay idempoten)*: `{ orderNo, noInvoice, customer, ..., documentsAttached, createdAt }`. Error: `400` (`VALIDATION_ERROR`, validasi biner), `403 IDEMPOTENCY_*`, **`422 IDEMPOTENCY_CONFLICT`**, `500` (`DOCUMENT_STORAGE_FAILED` dengan kompensasi soft-delete, **atau `MulterError` >12 file / >MAX_FILE_SIZE karena `upload.array` tidak dibungkus handler custom di `publicRoutes.ts`!**). |
| `GET /api/v1/public/orders/tracking` | `publicTrackingRateLimiter` (**60/1m**) | Query wajib: `nopol` (spasi/dash/titik dihapus & uppercase). **PII Masked:** nama, HP, email, alamat, catatan, & berkas disembunyikan. | `200`: array ringkasan (mengembalikan `[]` bila tidak cocok — tidak pernah `404`); `400 VALIDATION_ERROR`. |
| `GET /api/v1/public/orders/:orderNo/tracking` | `publicTrackingRateLimiter` (**60/1m**) | Path: `orderNo`; Query wajib: `nopol` *(PUB-02 anti-enumeration)*. 8 Stage internal dipetakan ke 6 *milestone* publik (Stage 5 & 6 tetap non-delivery/in-progress). | `200`: ringkasan biaya + `timeline` publik + `samsatProcesses` (tanpa PII & dokumen); `400 VALIDATION_ERROR`; **`404 ORDER_NOT_FOUND`** (identik untuk order tidak ada maupun `nopol` salah). |

### 5.2 Autentikasi Pelanggan & Portal Pelanggan Terautentikasi (9 Endpoints)
| Endpoint | Limit / Auth | Input | Respons & Error |
|---|---|---|---|
| `POST /api/v1/public/auth/login` | `loginRateLimiter` (**10/1m**) | Body: `{ email, password }`. *(Tidak memanggil `loginRateLimiter.reset()` saat sukses.)* | `200`: `{ token, customer: PublicCustomerProfile }`; `400 VALIDATION_ERROR`; `401 INVALID_CREDENTIALS`; `403 ACCOUNT_INACTIVE`. |
| `POST /api/v1/public/auth/register` | `loginRateLimiter` (**10/1m**) | Body wajib: `fullName (>=3)`, `email`, `phone` (`08\d{7,13}`), `password (>=6)`. Opsional: `customerType`, alamat lengkap, `linkGoogleMaps` (`http/https`). Mengaitkan `customers` & *backfill* `orders.customer_id`. | `201`: `{ token, customer }`; `400 VALIDATION_ERROR`; `409 DUPLICATE_EMAIL`. |
| `GET /api/v1/public/customer/me` | `extractCustomerAuth` | Header `Authorization: Bearer <customer_jwt>` | `200`: `PublicCustomerProfile`; `401 UNAUTHENTICATED`, `404 CUSTOMER_NOT_FOUND`. |
| `PUT /api/v1/public/customer/me` | `extractCustomerAuth` | Body parsial `PublicCustomerProfile` (`customerType`, `fullName`, `email`, `phone`, rincian alamat, `linkGoogleMaps`). | `200`: `PublicCustomerProfile`; `400`, `401`, `404`, `409 DUPLICATE_EMAIL`. |
| `PUT /api/v1/public/customer/password` | `extractCustomerAuth` | Body: `{ currentPassword, newPassword (>=6 char) }`. | `200`: `{ success: true, message, timestamp }` *(tanpa `data`)*; `400 VALIDATION_ERROR`; `401 INVALID_CREDENTIALS`; `404`. |
| `GET /api/v1/public/customer/orders` | `extractCustomerAuth` | — *(cocokkan `customer_id`, `nomor_hp`, atau `LOWER(customer)`)*. | `200`: `Array<PublicOrderDetail & { documents }>` *(tanpa `costSnapshot` / margin internal)*; `401`, `404`. |
| `GET /api/v1/public/customer/vehicles` | `extractCustomerAuth` | — | `200`: `Array<{ id, customerId, plateNumber, vehicleType, merk, model, vehicleYear, warna, ownerName, createdAt }>`; `401`, `404`. |
| `POST /api/v1/public/customer/vehicles` | `extractCustomerAuth` | Body: wajib `plateNumber\|nopol`; opsional `vehicleType\|r4R2`, `ownerName`, `merk`, `model`, `warna`, `vehicleYear (>=1950)`. | **`201`** *(termasuk update)*: `VehicleRecord`; `400`, `401`, `404`, `409 VEHICLE_EXISTS` *(plat dimiliki pelanggan lain)*. |
| `DELETE /api/v1/public/customer/vehicles/:vehicleId` | `extractCustomerAuth` | Path: `vehicleId`. Menjadikan `orders.vehicle_id = NULL` lalu menghapus kendaraan. | `200`: `{ success: true, message, timestamp }` *(tanpa `data`)*; `401`, `403 FORBIDDEN`, `404` (`CUSTOMER_NOT_FOUND`, `VEHICLE_NOT_FOUND`). |

---

## 6. *Trace Table* & Diagram: Upload/Preview Dokumen & Alur Order Publik

```mermaid
sequenceDiagram
    participant C as "Klien Publik / Web Pelanggan"
    participant PR as "publicRoutes (publicGeneral + Order/Tracking Limiter)"
    participant PC as "publicController"
    participant DB as "SQLite + LocalDiskStorage"

    C->>PR: POST /api/v1/public/orders (multipart/form-data, files <= 12)
    PR->>PC: createPublicOrder
    PC->>DB: Hitung harga server-side (calculatePublicOrderPricing)
    PC->>DB: orderService.createOrderWithIdempotency (channel CUSTOMER_WEB)
    PC->>DB: Validasi magic-byte & simpan lampiran ke disk + tabel documents
    DB-->>C: 201 Created (orderNo + totalEstimasiAwal, tanpa margin internal)

    C->>PR: GET /api/v1/public/orders/:orderNo/tracking?nopol=...
    PR->>PC: getPublicOrderDetailTracking
    PC->>DB: Verifikasi pasangan orderNo + nopol (PUB-02)
    DB-->>C: 200 OK (6 milestone publik, PII & catatan di-masking) / 404 ORDER_NOT_FOUND
```

| Alur | Langkah | Komponen & File | Transformasi & Keamanan Kunci | Output |
|---|---|---|---|---|
| **Document Preview (`GET /documents/:id/preview`)** | 1–3 | `DocumentPreviewModal` -> `POST /api/documents/:id/ticket` -> `GET /api/documents/:id/preview?ticket=...` | Server menerbitkan `tkt_<64 hex>` in-memory (`maxUses: 30`, TTL `60s`), memverifikasi matriks akses, menghapus `X-Frame-Options`, mengirim `CSP` ketat (`frame-ancestors`), dan men-*stream* berkas dari `UPLOAD_DIR`. | `200` stream biner (`blob:` / `<img>`) atau `401 UNAUTHENTICATED` bila tiket kadaluarsa. |
| **Public Order + Tracking** | 1–3 | `POST /api/v1/public/orders` -> `GET /api/v1/public/orders/:orderNo/tracking?nopol=` | Harga klien ditimpa `calculatePublicOrderPricing()`. Lampiran diuji *magic bytes* (`validateUploadedDocument`). Pada *tracking*, pasangan `(orderNo, nopol)` wajib cocok dan Stage 5/6 di-masking dari tampilan selesai. | `201` (order) & `200` (tracking masked) atau `404 ORDER_NOT_FOUND`. |
