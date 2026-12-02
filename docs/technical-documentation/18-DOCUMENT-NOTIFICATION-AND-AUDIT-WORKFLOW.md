# 18 — Alur Dokumen, Tiket Akses, Notifikasi & Audit Log (*Document, Notification & Audit Workflow*)

> **Basis Bukti:** Inspeksi statis Frontend (`DocumentPreviewModal.tsx`, `OrderHistoryDocumentDialog.tsx`, `OrderDocumentListSection.tsx`, `NotificationPopover.tsx`, `NotificationHistory.tsx`, `AuditLog.tsx`, `src/app/utils/auditLog.ts`, `src/app/data/notificationAdapter.ts`, `src/app/data/notificationSettingsStore.ts`, `src/data/api/apiDocumentProvider.ts`, `src/data/repositories/documentRepository.ts`) dan Backend (`documentRoutes.ts`, `documentController.ts`, `documentService.ts`, `documentTicketService.ts`, `localDiskDocumentStorage.ts`, `utils/fileValidation.ts`, `notificationRoutes.ts`, `notificationController.ts`, `notificationConfigService.ts`, `auditRoutes.ts`, `auditController.ts`, `auditService.ts`, `dbDocumentRepository.ts`, `dbAuditRepository.ts`, `dbNotificationSettingsRepository.ts`).

---

## 1. Alur Unggah, Penyimpanan & Penghapusan Dokumen (`documents`)

### 1.1 Unggah Berkas (`POST /api/documents/upload`)
- **Trigger:** Operator mengunggah dokumen order/pembayaran/cashback dari UI desktop (`OrderTracking.tsx`, `FinanceAddPage.tsx`, `FinanceContent.tsx`), atau pelanggan mengunggah lampiran via `POST /api/v1/public/orders` (hingga 12 berkas).
- **Pipeline Validasi & Penyimpanan (`documentRoutes.ts:28–66`, `documentService.ts:42–160`, `localDiskDocumentStorage.ts:16–125`):**
  1. **Middleware Filter:** `requireAuth` + `uploadRateLimiter` + `multer.memoryStorage()` (batas 1 file, `CONFIG.MAX_FILE_SIZE_BYTES` → `400 FILE_TOO_LARGE`). Ekstensi berbahaya (`.exe`, `.dll`, `.bat`, `.cmd`, `.sh`, `.php`, `.js`, `.mjs`, `.vbs`, `.ps1`, `.jar`, `.msi`, `.scr`, `.com`, `.phtml`) langsung ditolak (`400 DISALLOWED_FILE_EXTENSION`).
  2. **Validasi Konten & Relasi (`documentService.ts`):** Memeriksa integritas referensi `orderNo` / `invoiceId` (`404 ORDER_NOT_FOUND`, `404 INVOICE_NOT_FOUND`, `400 INVOICE_ORDER_MISMATCH`) serta memvalidasi *magic bytes* file lewat `validateUploadedDocument()`.
  3. **Penulisan ke Disk (`LocalDiskDocumentStorage.saveFile`):** Mengizinkan ekstensi `.pdf`, `.jpg`, `.jpeg`, `.png`, `.webp`, menghasilkan nama unik `${UUID}${ext}` dengan izin file `0o640` di `CONFIG.UPLOAD_DIR` (dilindungi *path traversal guard* `getFilePath`), dan menghitung hash **SHA-256**.
  4. **Transaksi DB & Orphan Cleanup:** Di dalam `runInTransaction`, menyisipkan baris ke tabel `documents` (`is_active = 1`) dan me-reset persetujuan dokumen order (`stage5Verified: false`, `stage6Approved: false`). Apabila transaksi database gagal (`L113–133`), file yang baru ditulis di disk langsung dihapus oleh `storage.deleteFile(stored.storageName)` sebelum melempar `500 STORAGE_ERROR`.

### 1.2 Penautan & Soft-Delete Dokumen
- **Penautan Ulang (`PATCH /api/documents/:id/link-order`, `documentService.ts:409–521`):** Memvalidasi konsistensi dokumen-order-invoice secara idempoten, memperbarui `documents.order_no`, membatalkan approval Stage 5/6 pada order lama & baru, serta mencatat `DOCUMENT_LINK_UPDATED`.
- **Hapus Dokumen (`DELETE /api/documents/:id`, `documentService.ts:263–319`):** Diizinkan untuk `administrator`, `admin`, atau pengunggah awal (`doc.uploadedById === uid`). Melakukan **soft-delete (`is_active = 0`)** dengan **mempertahankan file fisik di disk** demi integritas audit, lalu membatalkan status `documentApproval` pada order terkait. *(Pengecualian penghapusan fisik disk hanya terjadi untuk file avatar pribadi pada `permanentErasureService.ts` melalui `file_deletion_jobs`).*

---

## 2. Alur Akses Dokumen & Siklus Tiket *In-Memory* (`documentTicketService.ts`)

### 2.1 Mekanisme Penerbitan & Konsumsi Tiket (`POST /api/documents/:id/ticket`)
Untuk menghindari penyisipan token JWT di URL query string (`<img>` / `<iframe>`), sistem memakai tiket sementara berumur pendek:

1. **Penerbitan (`POST /api/documents/:id/ticket`, `documentController.ts:74–143`):**
   - Wajib autentikasi (`requireAuth`) + **cek anti-IDOR ketat**:
     - `administrator` dan `finance`: akses penuh.
     - `admin`: hanya jika dokumen terkait `orderNo` atau diunggah oleh dirinya sendiri (`doc.uploadedById === uid`).
     - `messenger`: hanya jika `doc.orderNo` tertaut ke tugas kurir miliknya (`assignedMessengerId`, `deliveryMessengerId`, atau pencocokan nama bila ID kosong).
   - `documentTicketService.createTicket()` (`L49–76`) membuat token acak `tkt_<64 hex char>`, dengan **TTL bawaan 60 detik** (`CONFIG.TICKET_TTL_SECONDS`) serta batas pemakaian:
     - **`operation === "preview"` → `maxUses = 30`** (mendukung permintaan parsial / range PDF).
     - **`operation === "download"` → `maxUses = 1`** (sekali pakai).
2. **Validasi Streaming (`GET /api/documents/:id/preview` & `/download`, `documentController.ts:17–54, 237–313`):**
   - Kedua rute ini **tidak** memasang middleware `requireAuth`, melainkan memanggil `resolveDocumentUser()` yang menerima **Bearer JWT ATAU parameter `?ticket=...`**.
   - `validateTicket()` (`documentTicketService.ts:82–143`) memeriksa format `tkt_*`, belum masuk `usedTickets`, belum kedaluwarsa (`Date.now() <= expiresAt`), cocok `documentId`, serta cocok `operation`. Saat `usedCount >= maxUses`, tiket dipindahkan ke `usedTickets` (`TICKET_ALREADY_USED`).
   - Background interval tiap **30 detik** (`sweepExpired`, `.unref()`) membersihkan tiket kedaluwarsa dan membatasi ukuran `usedTickets` maksimal 5.000 entri.
   - Header keamanan: `/preview` mengirim `Content-Disposition: inline`, `Accept-Ranges: bytes`, `X-Content-Type-Options: nosniff`, dan CSP `frame-ancestors`; `/download` mengirim `Content-Disposition: attachment` dan `Content-Security-Policy: default-src 'none'; sandbox;`.
3. **Alur di Frontend (`DocumentPreviewModal.tsx` & `OrderHistoryDocumentDialog.tsx`):**
   - `DocumentPreviewModal.tsx:98–112` memanggil `getAuthenticatedPreviewUrl(docId)` (`POST /:id/ticket` → `/preview?ticket=...`), namun tetap mengirim header `Authorization: Bearer <token>` pada `fetch`, mengonversi hasil menjadi Blob Object URL (dan me-revoke URL saat modal ditutup).

### 2.2 Ketidaksesuaian Skema vs. Runtime pada Tiket Dokumen
- **In-Memory Only vs. Tabel `document_tickets`:** Seluruh siklus tiket aktif di `documentTicketService.ts` berjalan **100% di memori (`Map`)** — hilang saat server restart dan tidak dibagikan lintas proses. Sementara itu, tabel `document_tickets` yang ada di `schema.ts:718–731` **tidak pernah dibaca maupun ditulis** oleh `documentTicketService.ts` atau controller mana pun (hanya disentuh oleh erasure/reset utility).

```mermaid
sequenceDiagram
    actor User
    participant Modal as DocumentPreviewModal / Frontend
    participant Ctrl as documentController.ts
    participant Tkt as documentTicketService (In-Memory Map)
    participant Disk as LocalDiskDocumentStorage

    User->>Modal: Klik Pratinjau / Unduh Dokumen
    Modal->>Ctrl: POST /api/documents/:id/ticket (Bearer JWT)
    Ctrl->>Ctrl: Cek RBAC & anti-IDOR ownership dokumen
    Ctrl->>Tkt: createTicket(docId, op='preview'|'download', ttl=60s)
    Tkt-->>Modal: { ticket: "tkt_...", maxUses: 30 atau 1 }
    Modal->>Ctrl: GET /api/documents/:id/preview?ticket=tkt_... (+ Bearer)
    Ctrl->>Tkt: validateTicket(ticket, docId, 'preview')
    alt Valid & Belum Habis / Expired
        Ctrl->>Disk: Read stream <UUID>.<ext> (UPLOAD_DIR)
        Disk-->>Modal: Binary stream + CSP & Content-Disposition
        Modal-->>User: Render Blob URL (revoke on close)
    else TICKET_EXPIRED / TICKET_ALREADY_USED / MISMATCH
        Ctrl-->>Modal: 401 / 403 Error
    end
```

---

## 3. Alur Notifikasi (*In-App* vs. Pengaturan & Log SMTP)

Inspeksi kode membedakan secara tegas dua mekanisme notifikasi yang terpisah:

### 3.1 Notifikasi *In-App* Berbasis Klien (`NotificationPopover.tsx`, `notificationAdapter.ts`)
- Tidak berasal dari endpoint backend. `notificationAdapter.ts:96–170` menurunkan daftar notifikasi secara dinamis di browser dari:
  1. `financeStore.getTagihanList()` dengan `status !== "Lunas" && billingStatus !== "COMPLETED"` (`type: "tagihan"`, prioritas `"high"` jika `sisa >= 3.000.000` atau jatuh tempo > 3 hari).
  2. `orderStore.getOrdersByStage("Verifikasi")` dengan `tipePembayaran === "Bayar di Awal" && !isPaymentVerified` (`type: "reminder"`, prioritas `"high"`).
- **Status Dibaca / Belum Dibaca:** Disimpan lokal di `localStorage` browser (`sun89_read_notification_ids`, `notificationAdapter.ts:31–63`), tidak disinkronkan ke server atau antar-perangkat.

### 3.2 Pengaturan Notifikasi & Riwayat Pengiriman Email SMTP (`notificationRoutes.ts`, `notificationConfigService.ts`)
- **Hak Akses (`notificationRoutes.ts:18–47`):**
  - `GET /api/notifications/settings`: semua peran (`administrator`, `admin`, `finance`, `messenger`) dapat melihat status.
  - `PUT /api/notifications/settings`, `POST /api/notifications/test-email`, `GET /api/notifications/logs`: **eksklusif `administrator` (SVP)**.
- **Temuan Kritis Pengiriman Email SMTP (`notificationConfigService.ts:29–136`):**
  1. **`package.json` tidak memiliki `nodemailer` atau library SMTP apa pun.** `notificationConfigService.ts` hanya mengecek keberadaan `process.env.SMTP_HOST`, `SMTP_PORT`, `SMTP_USER`, `SMTP_PASS`, `SMTP_FROM`/`EMAIL_FROM` untuk status `"ONLINE"` / `"OFFLINE"`.
  2. **`sendTestEmail` (`L87–136`) tidak mengirimkan email nyata:** Jika variabel SMTP kosong, ia menulis log `"GAGAL"` ke `notification_logs`; jika variabel terisi, ia langsung menulis log `"BERHASIL"` ke `notification_logs` tanpa koneksi SMTP aktual.
  3. **Tidak Ada Pemicu Otomatis Event Bisnis:** `notificationConfigService` dan `dbNotificationSettingsRepository.addLog()` **tidak pernah dipanggil** oleh `orderService`, `financeService`, atau scheduler latar belakang apa pun.

---

## 4. Alur Audit Log & Immutability (`auditRoutes.ts`, `auditService.ts`, `AuditLog.tsx`)

1. **Pencatatan Server-Side (`auditService.ts:14–30`):**
   - Service bisnis (`orderService`, `financeService`, `messengerService`, `employeeService`, `userService`, `pricingService`, `serviceService`, `estimationService`, `permissionController`, `permanentDeleteService`, `permanentErasureService`) langsung menulis ke `audit_logs`.
   - Pada endpoint `POST /api/audit-logs`, `auditService.recordLog()` mengganti identitas aktor (`userId`, `userName`, `userRole`) dari token terverifikasi `req.user` (`L15–18`).
2. **Penegakan Immutability (`auditRoutes.ts:27–56`, `BD-RBAC-01`):**
   - Seluruh jalur penghapusan riwayat aktivitas (`DELETE /api/audit-logs`, `POST /api/audit-logs/clear`, `DELETE /api/audit-logs/clear`) **ditolak keras dengan HTTP `405 AUDIT_LOG_IMMUTABLE`** bagi **semua peran termasuk `administrator` (SVP)**.
   - Di Frontend, `AuditLog.tsx` menampilkan badge *"Audit Trail Imutabel"* beserta fitur ekspor CSV & cetak PDF, serta `auditLog.clearLogsOnServer()` (`auditLog.ts:214–215`) langsung melempar error penolakan sebelum mencapai kode fetch legacy.
3. **Kode Mati / Anomali yang Teridentifikasi:**
   - **Dead Code Clear & Security Logs Backend:** `auditRoutes.ts:7` masih mengimpor `clearAuditLogs` (yang menulis `ACTIVITY_HISTORY_CLEARED` ke `security_audit_logs`), namun tidak pernah me-mount handler tersebut. `dbAuditRepository.getSecurityLogs()` (`L119–127`) juga belum memiliki endpoint HTTP untuk dibaca UI.
   - **Duplikasi Log Client-Side:** Beberapa store frontend (`pricingStore.ts`, `estimationStore.ts`, `karyawanPenggunaAdapter.ts`, `AccessManagement.tsx`) masih memanggil `auditLog.log(...)` secara terpisah dengan metadata/aktor statis (seperti `"usr-admin"` di cache optimistis) padahal endpoint backend terkait sudah mencatat audit log otoritatif di server.
   - **Dialog Placeholder di `AuditLog.tsx:524–653`:** Tombol *"Lihat Dokumen PDF"* dan *"Cetak Invoice"* pada modal detail log order membuka dialog contoh statis (`"BP DEDE"` / `BJ_25-09_1915`), bukan data PDF/invoice dinamis milik log terkait.

---

## 5. Ringkasan Evidence & Kepercayaan

- **Status Keseluruhan:** **Confirmed** — perilaku upload, magic-bytes, penyimpanan lokal, tiket in-memory, notifikasi, serta immutability audit log dibuktikan langsung dari kode sumber.
- **Diskrepansi Kunci:**
  1. Tiket dokumen runtime memakai `Map` in-memory (`documentTicketService.ts`), bukan tabel SQLite `document_tickets`.
  2. Notifikasi in-app bersifat 100% client-derived dengan status baca di `localStorage`, sedangkan SMTP test email/logs belum menggunakan `nodemailer` maupun dipicu oleh event order/finance otomatis.
  3. `security_audit_logs` ada di skema dan repository tanpa route GET aktif, sementara `AuditLog.tsx` masih menyisakan tombol preview/invoice contoh statis pada modal detail.
