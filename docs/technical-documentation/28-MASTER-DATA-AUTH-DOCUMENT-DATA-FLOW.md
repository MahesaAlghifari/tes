# 28 — Aliran Data Master Data, Auth/RBAC, Dokumen, Notifikasi & Audit (*Master Data, Auth & Document Data Flow*)

> **Basis Bukti:** Inspeksi statis pada Backend (`localDiskDocumentStorage.ts`, `fileValidation.ts`, `documentService.ts`, `documentTicketService.ts`, `documentController.ts`, `permanentErasureService.ts`, `notificationConfigService.ts`, `auditService.ts`, `pricingService.ts`, `pricingResolver.ts`, `permissionController.ts`, `db*Repository.ts`) dan Frontend (`DocumentPreviewModal.tsx`, `permissionStore.ts`, `karyawanPenggunaAdapter.ts`, `pricingStore.ts`, `estimationStore.ts`, `serviceStore.ts`, `notificationAdapter.ts`, `notificationSettingsStore.ts`, `auditLog.ts`, `fileCompressor.ts`).

---

## 1. Aliran Master Data & Resolusi Tarif Efektif 2-Tahap

1. **Aliran CRUD & Propagasi Master Data:**
   - **Services (`dbServiceRepository.ts`, `serviceStore.ts`):** Direct `fetch` di klien; saat `nama_layanan` diubah, repository mempropagandakan (*cascade*) pembaruan ke `service_pricing_configs`, `orders` non-arsip, dan `finance_invoices` belum lunas; perubahan syarat menaikkan `requirements_version`. Hapus layanan non-kanonikal mem-soft-deactivate jika masih dipakai.
   - **Wilayah & Kantor Samsat (`dbWilayahRepository.ts`, `pricingStore.ts`):** `wilayahController` mengakses `db` & `dbWilayahRepository` tanpa Service; `pricingStore` juga melakukan direct `fetch` ke `/api/samsat/offices` sambil menyemai `biayaLayananRows` lokal saja.
   - **Estimation Templates (`estimationStore.ts`, `dbEstimationRepository.ts`):** Mutasi diurutkan oleh `writeQueues` per `templateId` + `writeSeq` guna mencegah rollback out-of-order.
   - **Pricing & Tarif Samsat (`pricingStore.ts`, `dbPricingRepository.ts`, `dbSamsatTariffRepository.ts`):** `samsat_pricing` menggabungkan kolom SQL sebagai SSoT dengan `data_json`; `samsat_operational_tariffs` menyimpan *sparse override* per `(samsat_id, pricing_item_id, tipe_kendaraan)` (`'Mobil' | 'Motor'`). `pricingStore` menjaga konsistensi fetch asinkron dengan pencacah `operationalTariffFetchSeq`.
2. **Pipeline Resolusi Tarif Efektif (`src/domain/pricing/pricingResolver.ts::resolveTariff`):**
   Digunakan identik di Backend (`pricingService.getEffectivePricing`) dan Frontend (`pricingStore.calculateOrderCost`):
   - **Gate 1 (Tujuan Mutasi):** Jika `jurisdiction === "TUJUAN"` dan `samsatId` kosong/`"-"` → `effectivePrice: null` (`PENDING_DESTINATION`).
   - **Gate 2 (Master Catalog Gate):** Jika item tidak ada → `NOT_CONFIGURED`; jika `isMasterActive === false` (`is_active` / `is_active_r2`) → **`DISABLED_ITEM`** *(mematikan override per-Samsat di bawahnya)*.
   - **Gate 3 (Per-Samsat Override Gate):** Jika nominal tidak valid/negatif → *fail-closed* `CORRUPTED_OVERRIDE`; jika `is_active === 1` → `CONFIGURED_OVERRIDE` (`isExplicitZero` bila 0); jika non-aktif → lanjut ke Gate 4.
   - **Gate 4 (National Default Gate):** Jika `isConfigured !== false` dan default valid → `CONFIGURED_DEFAULT` (untuk `"Motor"`, memilih `biaya_dasar_r2` jika non-null, fallback ke R4); selain itu → `NOT_CONFIGURED`.
   - Pencarian ID Samsat di `pricingStore` menggunakan indeks berjenjang (`byId` → `byKode` → `byName` → `Kota/Kab` → `byWilayah` → Jabodetabek → parsial) dengan cache memori hingga **4.000 entri**.

---

## 2. Aliran Autentikasi, Matriks RBAC, Karyawan/Pengguna & Permanent Erasure

### 2.1 Autentikasi Per-Request & Matriks RBAC Dinamis
- **Backend (`validateTokenAndUser`, `auth.ts`):** Setiap request terproteksi memverifikasi tanda tangan HS256 JWT, lalu melakukan kueri langsung ke `users` (`dbUserRepository.getByIdWithCredentials`) guna memperbarui `nama`, `jabatan`, `role`, dan `employeeId` dari SQLite serta menolak akun yang dihapus/nonaktif.
- **Matriks `role_permissions` (`dbPermissionRepository.ts`, `permissionController.ts`):**
  - `administrator` selalu dikembalikan dari konstanta `CANONICAL_PERMISSIONS.administrator` yang tidak dapat diubah.
  - Peran lain (`admin`, `finance`, `messenger`) disaring oleh `validateAndNormalizeRolePermissions()` (*fail-closed* ke `false` untuk nilai rusak, mengunci `stage6_supervisi: false`).
  - `updateRoleTransactional()` menjalankan OCC berbasis `expectedVersion` dan `lastUpdatedAt` (`409 CONCURRENCY_CONFLICT`), menaikkan `version`, menyimpan ke `role_permissions`, dan menulis diff sebelum/sesudah ke `audit_logs`. *(Catatan: UI `AccessManagement.tsx` & `permissionStore.saveRolePermissions` membatasi edit hanya `admin` & `finance` dan tidak mengirim `expectedVersion`, walau backend juga mendukung `"messenger"` dan OCC).*
- **Pemisahan & Cermin `employees` ↔ `users` (`karyawanPenggunaAdapter.ts`):**
  - `dbEmployeeRepository` menyinkronkan pembaruan `nama`, `jabatan`, `avatar_url` ke `users`; `dbUserRepository` menyinkronkan data demografis (`no_hp`, `wilayah`, `tgl_lahir`, `gaji_pokok`, dll.) ke `employees`.
  - Di klien, `karyawanPenggunaAdapter` memisahkan `karyawanList` (dari `apiEmployeeProvider`) dan `penggunaList` (dari `userRepository`) agar respons `403` pada `/api/users` untuk peran `admin` tidak mengosongkan tabel karyawan.

### 2.2 Aliran Data Permanent Erasure & Antrean `file_deletion_jobs` (`permanentErasureService.ts`)
1. **Preflight & Re-check Terkunci:** Mengevaluasi 6 pemblokir (`SELF_DELETION_PROHIBITED`, `LAST_ADMINISTRATOR_PROTECTION`, `ACTIVE_MESSENGER_TASKS`, `OUTSTANDING_PETTY_CASH`, `UNFINISHED_REIMBURSEMENTS`, `ACTIVE_ORDERS_ASSIGNED` dari parse `orders.data_json`).
2. **Antrean Berkas Pribadi (`identifyPersonalFiles`):** Hanya memilih file avatar milik target di `CONFIG.UPLOAD_DIR` (dilindungi anti *path traversal*; dokumen transaksi/pelanggan tidak pernah disentuh), memasukkannya ke `file_deletion_jobs` (`status = 'PENDING'`).
3. **Transaksi Atomik SQLite (`BEGIN IMMEDIATE`):**
   - Menetralkan referensi FK/nama (`[Petugas Dihapus]` / `[Kurir Dihapus]` / `NULL`) pada 13 tabel serta menjalankan `cleanseEmbeddedOrdersJson()` pada `orders.data_json` (`assignedMessenger*`, `verifiedBy`, `messengerTimeline`, `messengerComponentProgress`).
   - Menghapus `audit_logs` buatan target dan menganonimkan penyebutan nama/email target di log lain menjadi `'[Identitas Dihapus]'`, menghapus baris `users`/`employees` (dan menghapus atau memensiunkan `messengers`), menjalankan `PRAGMA foreign_key_check`, serta menulis tepat 1 log keamanan bebas-PII (`PERMANENT_ERASURE_EXECUTED`).
4. **Pasca-Commit Disk Unlink:** Mengeksekusi `fs.unlinkSync()` per baris `file_deletion_jobs`; jika gagal menaikkan `retry_count` & menandai `'FAILED'` (`status: "DATABASE_COMPLETED"`, `fileCleanupPending: true`) yang dapat diulang via `POST /api/users/file-deletion-jobs/:jobId/retry`.

---

## 3. Aliran Data Biner Dokumen, Validasi *Magic Bytes* & Tiket Streaming

1. **Kompresi Klien (`fileCompressor.ts`):** Foto HEIC/HEIF dikonversi ke JPEG via `heic2any` (`quality 0.85`), gambar diperkecil maksimal `1920px` lewat HTML5 `<canvas>`, dan dibatasi `<= 5MB` (`processDocumentUpload`) sebelum dikirim lewat `FormData` (`ApiDocumentProvider.uploadDocument`, timeout `25.000ms`).
2. **Ingesti & Validasi Biner Server (`documentRoutes.ts`, `fileValidation.ts`):**
   - `multer.memoryStorage()` menampung biner di RAM (batas `CONFIG.MAX_FILE_SIZE_BYTES`, `files: 1`) setelah menolak ekstensi skrip/eksekusi.
   - `validateUploadedDocument(buffer, originalName, reportedMime)` memeriksa:
     - Ukuran `> 0` & blokir tanda tangan biner berbahaya (`PE`, `ELF`, `Mach-O`, `Java class`, `ZIP`, `RAR`, `7z`, `#!` shebang).
     - Identifikasi *magic bytes* (`%PDF`, PNG `89 50 4E 47`, JPEG `FF D8 FF`, WEBP `RIFF+WEBP`).
     - Validasi struktural (PDF `%%EOF` & bebas `<script`/`<?php`/`<svg>`, PNG `IHDR`+`IEND`, JPEG marker + `FF D9`, WEBP `VP8*` size bounds), kecocokan MIME & ekstensi ganda mencurigakan (`SUSPICIOUS_DOUBLE_EXTENSION`).
3. **Penulisan Disk & Kompensasi Yatiman (`localDiskDocumentStorage.ts`, `documentService.ts`):**
   - `saveFile()` membangkitkan `${UUID}${ext}` (`0o640`), menghitung SHA-256 hex, dan menulis ke `CONFIG.UPLOAD_DIR` (divalidasi terhadap *path traversal*).
   - Di dalam `runInTransaction`: menyisipkan baris `documents` dan mereset `order.documentApproval` (`stage5Verified: false, stage6Approved: false`). Bila transaksi DB gagal, `storage.deleteFile()` langsung menghapus file biner dari disk (*orphan cleanup*).
4. **Siklus Tiket *In-Memory* & Blob Streaming (`documentTicketService.ts`, `documentController.ts`, `DocumentPreviewModal.tsx`):**
   - `POST /api/documents/:id/ticket` (anti-IDOR per peran) menyimpan `tkt_<64 hex>` di `Map<string, DocumentAccessTicket>` **memori Node.js** (TTL `60s`, `maxUses = 30` untuk `"preview"`, `maxUses = 1` untuk `"download"`, sweep setiap `30s`, `usedTickets` dibatasi 5.000 entri). *(Tabel SQLite `document_tickets` tidak dipakai runtime).*
   - `GET /api/documents/:id/preview` | `/download` memvalidasi Bearer JWT atau `?ticket=`, memanggil `fs.createReadStream()`, dan menyetel header CSP (`frame-ancestors` vs `sandbox`).
   - `DocumentPreviewModal.tsx` menukar ID dokumen ke URL `?ticket=...`, men-`fetch` biner (sambil tetap menyertakan Bearer token), membentuk `URL.createObjectURL(blob)`, merendernya ke `<img>`/`<iframe>`, dan memanggil `URL.revokeObjectURL()` saat ditutup.

---

## 4. Aliran Data Notifikasi & Audit Trail

- **Notifikasi Konfigurasi & Log SMTP (`notificationConfigService.ts`, `notificationSettingsStore.ts`):**
  - `notificationSettingsStore` langsung memanggil `GET /api/notifications/settings` (dan `/logs?limit=50` khusus `administrator`) saat konstruktor jika `auth_token` ada.
  - Backend membaca `notification_settings` (`id = 'global'`), menghitung status `ONLINE`/`OFFLINE` dari `process.env.SMTP_*`, dan pada `sendTestEmail` menulis baris `"GAGAL"`/`"BERHASIL"` langsung ke `notification_logs` tanpa mengirim email melalui pustaka SMTP.
- **Notifikasi Header In-App (`notificationAdapter.ts`):** Dihitung reaktif di memori browser dari `financeStore.getTagihanList()` & `orderStore.getOrdersByStage("Verifikasi")`; ID terbaca disimpan lokal di `localStorage["sun89_read_notification_ids"]`.
- **Audit Log (`auditRoutes.ts`, `auditService.ts`, `auditLog.ts`):**
  - Service backend menulis langsung ke `audit_logs` dalam transaksi masing-masing; `POST /api/audit-logs` mengganti aktor dengan `req.user` terverifikasi (mengabaikan identitas palsu dari klien).
  - Rute `DELETE /`, `POST /clear`, dan `DELETE /clear` diblokir oleh `rejectAuditMutation` (`405 AUDIT_LOG_IMMUTABLE`), menyisakan `clearAuditLogs` & `security_audit_logs` tanpa rute baca aktif.

---

## 5. Trace Tables Aliran Data Dokumen & RBAC

### 5.1 Trace: Unggah & Pratinjau Dokumen (`Upload → Disk → Ticket Map → Blob URL`)

| Step | Layer | Source | Action | Data | Destination | Persistence | Evidence |
|---|---|---|---|---|---|---|---|
| 1 | UI Utility | `fileCompressor.ts` | Konversi HEIC→JPEG & kompresi Canvas (<=1920px, <=5MB) | `File` → compressed `File` | `ApiDocumentProvider.uploadDocument()` | Browser RAM | `fileCompressor.ts:77–282` |
| 2 | API Provider | `apiDocumentProvider.ts` | Bungkus `FormData` (tanpa manual `Content-Type`) | `file`, `documentType`, `orderNo`, `invoiceId`, `metadata` | `POST /api/documents/upload` (25s) | HTTP Multipart | `apiDocumentProvider.ts:80–106` |
| 3 | Middleware & Validation | `documentRoutes.ts`, `fileValidation.ts` | `multer.memoryStorage()` + tolak signature berbahaya + cek *magic bytes* & struktur | `Buffer` tervalidasi + ekstensi kanonikal | `documentService.uploadDocument()` | RAM Server | `documentRoutes.ts:28–66`, `fileValidation.ts` |
| 4 | Storage & DB TX | `localDiskDocumentStorage.ts`, `dbDocumentRepository.ts` | Tulis `${UUID}${ext}` + SHA-256; `BEGIN IMMEDIATE` insert `documents` & reset approval order *(atau hapus file bila gagal)* | File biner + baris `documents` + `orders.data_json` + `audit_logs` | Disk `UPLOAD_DIR` & SQLite WAL | Disk + SQLite | `localDiskDocumentStorage.ts:58–88`, `documentService.ts:42–160` |
| 5 | Ticket & Stream | `documentController.ts`, `documentTicketService.ts` | `POST /:id/ticket` (anti-IDOR) → simpan `tkt_...` di `Map`; `GET /:id/preview` stream file | `DocumentAccessTicket` (`ttl=60s`, `maxUses=30`) + binary stream + CSP | `DocumentPreviewModal.tsx` | **In-Memory `Map`** Server | `documentTicketService.ts:30–143`, `documentController.ts:74–313` |
| 6 | Client Render | `DocumentPreviewModal.tsx` | `fetch` stream → `blob` → `URL.createObjectURL(blob)` (revoke saat tutup) | `Blob` Object URL | `<img>` / `<iframe>` | Memori Browser *(sementara)* | `DocumentPreviewModal.tsx:91–150` |

### 5.2 Trace: Pembaruan Matriks RBAC (`AccessManagement` → `PUT /api/permissions/:role` → `permissionStore`)

| Step | Layer | Source | Action | Data | Destination | Persistence | Evidence |
|---|---|---|---|---|---|---|---|
| 1 | UI | `AccessManagement.tsx` | Ubah checkbox modul/stage (`admin` atau `finance`), klik Simpan | `draftPermissions` *(tanpa `expectedVersion`/`lastUpdatedAt`)* | `permissionStore.saveRolePermissions()` | React State | `AccessManagement.tsx:246–273` |
| 2 | Store | `permissionStore.ts` | Validasi non-SVP klien & kirim `PUT` langsung *(bypass Repository)* | `{ modules, stages }` | `PUT /api/permissions/:role` | HTTP PUT | `permissionStore.ts:882–939` |
| 3 | Route & Validator | `permissionRoutes.ts`, `permissionController.ts`, `permissionValidator.ts` | `requireRoles("administrator")` + tolak `stage6_supervisi` & `access-management.manage` | Normalized `RolePermissions` | `dbPermissionRepository.updateRoleTransactional()` | — | `permissionRoutes.ts:20`, `permissionController.ts:57–179` |
| 4 | DB Repository TX | `dbPermissionRepository.ts` | `BEGIN IMMEDIATE`, cek OCC (jika dikirim), naikkan `version`, simpan JSON + `audit_logs` | `role_permissions.permissions_json`, `updated_at`, diff audit | SQLite WAL | Persisten SQLite | `dbPermissionRepository.ts` |
| 5 | Client Refresh | `permissionStore.ts` | Panggil `initFromApi()` ulang (`GET /api/permissions`), perbarui matriks & notify sidebar/UI | Authoritative `PermissionMatrix` | `permissionStore` listeners | Memori Klien | `permissionStore.ts:554–609, 930` |

---

## 6. Diagram Aliran Data Dokumen & Resolusi Tarif (Mermaid)

```mermaid
flowchart LR
    UP["DocumentPreview / Form -> fileCompressor (HEIC->JPG, <=5MB)"] -->|"POST /documents/upload (FormData 25s)"| MUL["Multer RAM -> fileValidation (Magic Bytes + PDF/IMG Struct)"]
    MUL -->|"Save UUID + SHA-256"| DSK[("Disk: CONFIG.UPLOAD_DIR")]
    MUL -->|"BEGIN IMMEDIATE (Rollback Disk if Fail)"| DOC_DB[("SQLite: documents + orders.documentApproval reset")]

    MODAL["DocumentPreviewModal"] -->|"POST /documents/:id/ticket"| TKT["documentTicketService (In-Memory Map, 60s, max 30/1)"]
    MODAL -->|"GET /preview?ticket=..."| STRM["fs.createReadStream -> Binary + CSP"] -->|"Blob Object URL"| MODAL
```

```mermaid
flowchart TD
    CAT["samsat_pricing (National R4/R2)"] --> G2{"Gate 2: Master Active?"}
    OVR["samsat_operational_tariffs (Per-Samsat Mobil/Motor)"] --> G3{"Gate 3: Override Active & Valid?"}
    G2 -->|No| DIS["DISABLED_ITEM (null)"]
    G2 -->|Yes| G3
    G3 -->|Yes| O_VAL["CONFIGURED_OVERRIDE"]
    G3 -->|Corrupt| FAIL["CORRUPTED_OVERRIDE (null)"]
    G3 -->|"None / Inactive"| G4{"Gate 4: National Configured?"}
    G4 -->|Yes| DEF["CONFIGURED_DEFAULT"]
    G4 -->|No| UNCONF["NOT_CONFIGURED (PARTIAL_ESTIMATE)"]
```
