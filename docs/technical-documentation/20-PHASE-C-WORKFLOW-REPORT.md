# 20 — Laporan Penyelesaian Phase C (*User Flow & Business Workflow Documentation*)

> **Status Fase:** **Selesai (Phase C)**  
> **Metode:** Inspeksi statis kode sumber Frontend (`src/`) dan Backend (`server/src/`) secara penuh tanpa membuka database operasional/staging, tanpa membaca `.env`/kredensial, dan tanpa menjalankan server, *test*, *build*, atau *lint*.

---

## 1. Ruang Lingkup Phase C

Phase C memetakan alur penggunaan aplikasi (*user flow*), alur bisnis (*business workflow*), penegakan otorisasi berbasis peran (*role-based workflow*), *cross-role handoffs*, matriks transisi status, serta *exception flows* pada seluruh sistem **Admin SUN89**, meliputi:

1. Panel Operasional Desktop (`administrator`, `admin`, `finance`).
2. Workspace Lapangan Khusus Kurir (`messenger`).
3. API Portal Pelanggan Publik (`/api/v1/public`, `/api/public`).

---

## 2. Berkas Sumber Utama yang Diinspeksi

- **Frontend Core, Config & Sync:** `src/app/App.tsx`, `src/app/config/{appConfig,navigationConfig,routeConfig}.ts`, `src/app/context/NavigationGuardContext.tsx`, `src/app/utils/{useLiveSync.tsx,actionErrorClassifier.ts,auditLog.ts}`.
- **Frontend Auth, Dashboard & Pages:** `src/app/components/{Auth,Dashboard,NotFoundPage,BuatOrder,OrderTracking,OrderHistory,CostItemRevisionInfo,MutasiCostFields,OrderDocumentListSection,PermanentErasureDialog,MessengerTask,MessengerHistory,Finance,FinanceContent,FinanceAddPage,FinanceDetailPage,DataPenjualan,VoucherRefundDialog,InvoiceDialog,InvoiceA5Dialog,KwitansiA5Dialog,MasterData,MasterDataContent,MasterLayanan,HargaDasarSamsat,BiayaLayanan,WilayahSamsatManager,MetodePembayaranMaster,ManajemenPengguna,AccessManagement,Settings,Profile,DocumentPreviewModal,OrderHistoryDocumentDialog,AuditLog,NotificationHistory,NotificationPopover}.tsx`, `src/app/components/messenger/*.tsx`, `src/app/components/finance/*.tsx`, `src/app/components/estimation/*.tsx`.
- **Frontend Stores, Providers & Domain Logic:** `src/app/data/{permissionStore,orderStore,financeStore,messengerTaskAdapter,dashboardAdapter,karyawanPenggunaAdapter,serviceStore,pricingStore,estimationStore,paymentMethodStore,notificationAdapter,notificationSettingsStore}.ts`, `src/data/api/api*Provider.ts`, `src/domain/{order,messenger,finance}/*`.
- **Backend Routes, Middleware & Controllers:** `server/src/app.ts`, `server/src/config/defaultPermissions.ts`, `server/src/middleware/{auth,errorHandler,rateLimiter,validation}.ts`, serta 18 berkas di `server/src/routes/*.ts` dan `server/src/controllers/*.ts`.
- **Backend Services, Storage & Repositories:** `server/src/services/*.ts` (`authService`, `orderService`, `costRevisionTracker`, `orderCorrectionService`, `messengerService`, `financeService`, `canonicalInvoiceCalculator`, `cashLedgerCalculationService`, `invoicePaymentVerificationService`, `permanentDeleteService`, `permanentErasureService`, `documentService`, `documentTicketService`, `notificationConfigService`, `auditService`, `employeeService`, `userService`, `serviceService`, `pricingService`, `estimationService`, `paymentMethodService`), `server/src/storage/localDiskDocumentStorage.ts`, dan `server/src/repositories/db*.ts`.

---

## 3. Cakupan Deliverable & Workflow Phase C (`docs/technical-documentation/`)

| Dokumen | Cakupan Workflow | Status |
|---|---|---|
| **[`12-USER-FLOW-OVERVIEW.md`](./12-USER-FLOW-OVERVIEW.md)** | Ruang lingkup, identifikasi 4 peran kanonikal + aktor portal publik, perbandingan matriks UI vs. backend, entry routing, dan peta lintas sistem. | Selesai |
| **[`13-AUTHENTICATION-AND-APPLICATION-FLOW.md`](./13-AUTHENTICATION-AND-APPLICATION-FLOW.md)** | Login PBKDF2-SHA512, validasi DB per-request, RBAC *fail-closed*, *Navigation Guard*, Dashboard, `LiveSyncManager`, & API portal publik. | Selesai |
| **[`14-ORDER-WORKFLOW.md`](./14-ORDER-WORKFLOW.md)** | Pembuatan order 2-langkah, idempotensi `CREATE_ORDER::`, Stage 1–8 (`Datang Langsung` → Stage 3), Stage 6 SVP-only, rollback & isolasi siklus `samsatCycle`, revisi biaya Stage 4–6, koreksi order, arsip & erasure. | Selesai |
| **[`15-MESSENGER-WORKFLOW.md`](./15-MESSENGER-WORKFLOW.md)** | Penurunan tugas dari `orders.data_json`, `Daftar Tugas` Pool vs. Terassign, `Jemput Dokumen`, `Proses Samsat` & *Right of First Refusal*, `Jemput Hasil Samsat` & `Kendala`, `Pengantaran Dokumen`, reimbursement via `kas_messenger`, & handoff ke Admin/SVP. | Selesai |
| **[`16-FINANCE-WORKFLOW.md`](./16-FINANCE-WORKFLOW.md)** | Kalkulasi kanonikal invoice, `pay` vs. dua jalur `verifyPayment`, Data Penjualan 3-tab, Cashback/Refund + `payoutIntentManager` OCC, Void SVP-only, Kas Kantor, Pengeluaran, Kas Messenger, Permanent Delete Ledger, & Laba Rugi. | Selesai |
| **[`17-MASTER-DATA-AND-ADMIN-WORKFLOW.md`](./17-MASTER-DATA-AND-ADMIN-WORKFLOW.md)** | CRUD Master Layanan, Harga Dasar R4/R2 & Tarif Samsat, Biaya Layanan, Wilayah & Samsat, Metode Pembayaran, Estimation Master, Karyawan, Pengguna, Akun Web Pelanggan, RBAC `AccessManagement`, & Permanent Erasure. | Selesai |
| **[`18-DOCUMENT-NOTIFICATION-AND-AUDIT-WORKFLOW.md`](./18-DOCUMENT-NOTIFICATION-AND-AUDIT-WORKFLOW.md)** | Upload & magic-bytes, penyimpanan disk + orphan cleanup, tiket streaming in-memory 60s, notifikasi UI vs. log SMTP, & audit trail imutabel (`405`). | Selesai |
| **[`19-CROSS-ROLE-AND-EXCEPTION-WORKFLOW.md`](./19-CROSS-ROLE-AND-EXCEPTION-WORKFLOW.md)** | 7 jalur handoff lintas peran terverifikasi (`H1–H7`), peta klasifikasi exception global, dan alur recovery intent klien. | Selesai |
| **[`20-PHASE-C-WORKFLOW-REPORT.md`](./20-PHASE-C-WORKFLOW-REPORT.md)** | Laporan penyelesaian Phase C, temuan, diskrepansi, *unknowns*, kepatuhan batasan, dan rekomendasi Phase D. | Selesai |
| **[`README.md`](./README.md)** | Indeks diperbarui dengan status Phase C, tautan `12`–`20`, ringkasan cakupan, dan *Roadmap* terbaru (*Next: Phase D*). | Selesai |

---

## 4. Ringkasan Temuan Terkonfirmasi, *Partially Confirmed* & *Unknown*

### 4.1 Temuan Utama (*Confirmed*)
1. **Otorisasi Berlapis & Stage 6 SVP-Only Invariant:** Backend memverifikasi keberadaan user aktif SQLite di setiap request (`validateTokenAndUser`), menjaga `stage6_supervisi` terkunci untuk non-SVP (dengan izin khusus `admin` mendorong Stage 5 → antrean Stage 6), serta melarang `finance`/`messenger` dari `/advance` & `/rollback`.
2. **Isolasi Tugas & Kebijakan Anti-Catatan Kurir (`BD-WF-01`):** Tugas kurir diturunkan langsung dari `orders.data_json`; setiap penyelesaian oleh kurir menandai status tugas namun menunggu aksi eksplisit Admin untuk memajukan stage. Rollback `<= Step 4` menaikkan `samsatCycle` dan mengunci tugas lama menjadi `SUPERSEDED`. Seluruh input teks bebas dari kurir ditolak dengan `400 MESSENGER_NOTES_NOT_ALLOWED`.
3. **Pengaman Finansial Ketat:** Pembuatan order & pembayaran dilindungi `X-Idempotency-Key`, cashback memakai kombinasi idempotensi + OCC `expectedVersion` + Web Locks di klien (`payoutIntentManager`), pencairan reimbursement kurir hanya memotong `kas_messenger`, dan penghapusan permanen ledger/PII serta seluruh operasi `Void` terkunci eksklusif untuk `administrator` (SVP).

### 4.2 Item Berstatus *Partially Confirmed* & *Unknown*

| Item | Status | Keterangan |
|---|---|---|
| Perilaku UI Portal Pelanggan Publik (*Customer Web*) | **Unknown** | Hanya API backend `/api/v1/public` (`publicRoutes.ts`, `publicController.ts`) yang berada di repositori ini; antarmuka frontend publik tidak terdapat di folder `src/` ini. |
| Status runtime tabel `internal_transfers`, `laba_rugi_snapshots`, `messenger_tasks`, `document_tickets` pada DB produksi | **Confirmed Tidak Dipakai Runtime** *(isi historis DB: **Unknown**)* | Di kode sumber, `/finance/transfer/*` melempar `410 TRANSFERS_DISABLED`, sementara 3 tabel lainnya tidak memiliki operasi baca/tulis pada workflow operasional aktif. |
| Dampak konfigurasi `role_permissions` kustom yang telah diubah SVP di server live | **Unknown** | Nilai matriks default di `defaultPermissions.ts` terverifikasi; nilai aktual di database produksi tidak diperiksa sesuai batasan tanpa akses DB. |

---

## 5. Tabel Analisis Diskrepansi (*Discrepancy Analysis*)

| Finding | Source A | Source B | Observation | Confidence |
|---|---|---|---|---|
| **Transfer Antar Kas (`internal_transfers`)** | `financeRoutes.ts:301–316` & Phase B (`06`/`08`) | `financeService.ts:3113–3125` | Route `/transfer/messenger-to-office` dan `/office-to-messenger` terpasang di router, namun service secara eksplisit melempar `410 TRANSFERS_DISABLED` (*fitur dinonaktifkan*). | **Confirmed** |
| **Sumber Tugas Kurir (`messenger_tasks` vs. `orders.data_json`)** | Skema DDL `schema.ts:776` (`messenger_tasks`) & cleanup `dbOrderRepository:936` (`order_messenger_tasks`) | `messengerService.ts`, `orderService.ts`, `messengerTaskAdapter.ts` | Seluruh operasi baca/tulis tugas kurir runtime memakai `orders.data_json`, bukan tabel `messenger_tasks`; nilai `MENUNGGU_TAHAPAN_BERIKUTNYA` di `types.ts:19` juga tidak pernah dipancarkan. | **Confirmed** |
| **Tiket Dokumen (`document_tickets` vs. In-Memory `Map`)** | Skema DDL `schema.ts:718` (`document_tickets`) | `documentTicketService.ts:30–204` | Tiket preview (max 30 kali) dan download (1 kali, TTL 60 detik) disimpan 100% di `Map` memori dan hilang saat restart; tabel SQLite `document_tickets` tidak digunakan runtime. | **Confirmed** |
| **Notifikasi SMTP & Email Logs** | `Settings.tsx`, `NotificationHistory.tsx`, `notificationRoutes.ts` | `package.json`, `notificationConfigService.ts:87–136` | Tidak ada pustaka `nodemailer`/SMTP; `sendTestEmail` hanya mengecek env var dan menulis status ke `notification_logs` tanpa mengirim email; tidak ada modul bisnis yang memicu notifikasi email otomatis. | **Confirmed** |
| **Order Corrections Backend vs. UI** | `orderCorrectionRoutes.ts` & `orderCorrectionService.ts` | Komponen UI `src/` | Endpoint pengajuan & review koreksi order lengkap di backend, tetapi belum ada komponen UI di `src/` yang memanggilnya. | **Confirmed** |
| **Endpoint Finance Tanpa Pemanggil UI** | `financeRoutes.ts:55,106,122,146,284` | `FinanceContent.tsx`, `LabaRugiStatementView.tsx`, `financeStore.ts` | Endpoint `/laba-rugi`, `/cash-reconciliation`, `/cashback-history`, `/invoices/:id/complete`, dan `/finance/invoices/:id/payments/:id/verify` ada di backend, tetapi UI memakai kalkulasi klien atau jalur `/orders/:orderNo/verify-payment`. | **Confirmed** |
| **Audit Log Clear, Security Logs & Placeholder UI** | `auditRoutes.ts:29–56` (`405 AUDIT_LOG_IMMUTABLE`) | `auditController.clearAuditLogs`, `dbAuditRepository.getSecurityLogs`, `AuditLog.tsx:524–653` | Clear audit ditolak `405` dan `clearAuditLogs` tidak di-mount; `security_audit_logs` tak punya endpoint baca; `AuditLog.tsx` masih menyimpan modal contoh statis (`"BP DEDE"` / `BJ_25-09_1915`) dan beberapa store memicu `POST /api/audit-logs` ganda. | **Confirmed** |
| **Fire-and-Forget UX & Non-Persistent Settings** | `employeeService.ts`, `userRoutes.ts`, `permissionController.ts` | `MasterDataContent.tsx`, `ManajemenPengguna.tsx`, `Profile.tsx`, `Settings.tsx`, `AccessManagement.tsx` | Mutasi karyawan/aktivasi/profil menampilkan `toast.success` tanpa menunggu error API; tombol hapus karyawan mengarah ke `PermanentErasureDialog` (`administrator`-only); switch 2FA di `Settings` & *"Aktivitas Terakhir"* di `Profile` bersifat lokal/statis; `AccessManagement` belum mengirim `expectedVersion`. | **Confirmed** |
| **Drift Matriks Default & Label LiveSync / Estimator** | `permissionStore.ts`, `useLiveSync.tsx:512`, `EstimatorR4Tahunan.tsx:642`, `pricingStore.addSamsat` | `defaultPermissions.ts`, `useLiveSync.tsx:42`, `estimationRoutes.ts`, `wilayahController.ts` | Perbedaan kecil default `admin.settings` & `messenger.master-metode-pembayaran` (ditimpa setelah `/api/permissions`); tooltip LiveSync masih menyebut `8 dtk` padahal polling `45s`; `EstimatorR4Tahunan` masih menulis `"tersimpan otomatis di browser"`; `pricingStore.addSamsat` hanya menyemai 7 layanan di memori UI. | **Confirmed** |

---

## 6. Kepatuhan Batasan Ruang Lingkup Phase C

- **Tanpa Modifikasi Kode Aplikasi:** Tidak ada perubahan pada `src/`, `server/`, konfigurasi, skema database, migrasi, maupun `docs/user-manual/`.
- **Tanpa Akses Database & Rahasia:** Tidak membaca berkas `.sqlite`, `.db`, backup, `.env`, atau kredensial pengguna nyata.
- **Tanpa Eksekusi Test / Build / Runtime:** Tidak menjalankan unit test, E2E/Playwright, build, lint, typecheck, atau startup server.

---

## 7. Rekomendasi Fase Berikutnya (**Phase D**)

Tahap berikutnya adalah **Phase D — Application Flow & Data Flow Documentation** untuk memetakan secara rinci:
1. Perjalanan request–response & aliran data internal pada setiap lapisan (`UI Component` ↔ `Store / Adapter` ↔ `Provider / Direct fetch` ↔ `Middleware` ↔ `Controller` ↔ `Service` ↔ `Repository` ↔ `SQLite / Disk`).
2. Kontrak sinkronisasi dua arah (`orderStore` ↔ `financeStore`, `LiveSyncManager` `BroadcastChannel` + `localStorage`), mekanisme konsistensi transaksi (`BEGIN IMMEDIATE`), serta penanganan optimistik vs. pesimistik di seluruh modul.
