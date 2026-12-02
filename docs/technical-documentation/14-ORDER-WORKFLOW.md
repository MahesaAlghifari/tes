# 14 — Alur Pengelolaan Order (*Order Management Workflow*)

> **Basis Bukti:** Inspeksi statis Frontend (`src/app/components/BuatOrder.tsx`, `src/app/components/OrderTracking.tsx`, `src/app/components/OrderHistory.tsx`, `src/app/components/OrderDocumentListSection.tsx`, `src/app/components/CostItemRevisionInfo.tsx`, `src/app/components/MutasiCostFields.tsx`, `src/app/data/orderStore.ts`, `src/data/api/apiOrderProvider.ts`, `src/domain/order/types.ts`, `src/domain/order/costRevisions.ts`) dan Backend (`server/src/routes/orderRoutes.ts`, `server/src/routes/orderCorrectionRoutes.ts`, `server/src/controllers/orderController.ts`, `server/src/controllers/orderCorrectionController.ts`, `server/src/services/orderService.ts`, `server/src/services/costRevisionTracker.ts`, `server/src/services/orderCorrectionService.ts`, `server/src/middleware/auth.ts`, `server/src/middleware/validation.ts`, `server/src/utils/pricingSanityCheck.ts`, `server/src/utils/aliasNormalizer.ts`, `server/src/repositories/dbOrderRepository.ts`, `server/src/repositories/dbOrderCostRevisionRepository.ts`).

---

## 1. Gambaran Umum Siklus Hidup Order (8 Tahap Kanonikal)

Tahapan order didefinisikan pada `STAGES` (`src/domain/order/types.ts:457–468`), `trackingSteps` (`OrderTracking.tsx:142–151`), dan `STAGE_NAME_TO_KEY` (`server/src/middleware/auth.ts:195–216, 310–320`):

| Step | `StageName` Kanonikal | Tampilan UI / Alias Backend | Aktor Utama | Keterangan Transisi |
|---|---|---|---|---|
| **1** | `Verifikasi` | Verifikasi Order Baru | `admin`, `administrator` *(serta `finance` hanya untuk `verify-payment`)* | Order baru masuk via `BuatOrder` (`LOKET_ADMIN`) atau web publik (`CUSTOMER_WEB`). Jika `metodeLayanan === "Datang Langsung"`, order langsung dibuat di **Step 3**. |
| **2** | `Penjadwalan` | Penjadwalan Penjemputan | `admin`, `administrator` + `messenger` (`Jemput Dokumen`) | **Dilewati otomatis** untuk `Datang Langsung`. Menugaskan kurir untuk `Jemput Dokumen` sebelum lanjut ke Step 3. |
| **3** | `Verifikasi Dokumen` | `Verifikasi Fisik` *(alias di `auth.ts:201`)* | `admin`, `administrator` | Pemeriksaan kelengkapan berkas fisik masuk (`BEFORE`). Wajib `documentsVerified = true` untuk masuk Step 4. |
| **4** | `Proses Samsat` | Proses Samsat + Jemput Hasil Samsat | `admin`, `administrator`, `messenger` | Terdiri dari 2 sub-siklus lapangan: pengerjaan komponen Samsat lalu tugas **`Jemput Hasil Samsat`**. |
| **5** | `Verifikasi Ulang` | Verifikasi Ulang Biaya & Dokumen | `admin`, `administrator` | Pemeriksaan dokumen hasil (`AFTER`) via `approve-documents` (`stage: 5`) dan rekonsiliasi biaya riil via `verify-cost`. |
| **6** | `Supervisi` | Supervisi & Review SPV | **Eksklusif `administrator` (SVP)** | Review akhir SVP (`approve-documents` stage 6) & persetujuan otomatis pending `order_cost_revisions`. `admin` hanya boleh mendorong order dari Stage 5 masuk antrean Stage 6. |
| **7** | `Pengantaran` | Pengantaran Dokumen | `admin`, `administrator` + `messenger` (`Pengantaran Dokumen`) | Kurir mengantar dokumen hasil ke pelanggan (`deliveryStatus = "Dokumen Diserahkan"`). |
| **8** | `Dokumen Telah Diterima` | `Pengurusan Selesai` (`OrderTracking.tsx:150`) / `Selesai` | `admin`, `administrator` | Tahap operasional terminal sebelum diarsipkan menjadi `Selesai (Arsip)` (`is_archived = 1`). |

---

## 2. Alur Pembuatan Order (*Order Creation & Validation*)

### 2.1 Formulir Frontend 2 Langkah (`BuatOrder.tsx`)

1. **Langkah 1 — Data Klien, Kendaraan, Layanan, Pajak & Alamat (`BuatOrder.tsx:1082–1120`):**
   - `validateStep1Fields()` mewajibkan: `customer`, `nomorHP` (`>= 9` digit), `layanan`, `plateNumber`, `wilayahSamsatTujuan` (jika `layanan.includes("Mutasi")`), `jemputDetail` (jika `metodeLayanan === "Antar Jemput"`), dan tanggal `pkbBerlakuSd` valid (`1900 <= tahun <= 2100`).
2. **Langkah 2 — Persyaratan Dokumen & Skema Pembayaran (`BuatOrder.tsx:1149–1219`):**
   - Menampilkan checklist persyaratan layanan (*read-only* dari `serviceStore` / `serviceRequirementsSnapshot`).
   - Jika `tipePembayaran === "Bayar di Awal"`: mewajibkan `metodePembayaran` aktif dan `nominalDibayarAwal > 0`.
3. **Konfirmasi & Idempotent Submit (`BuatOrder.tsx:1222–1432`, `orderStore.ts:657–733`, `apiOrderProvider.ts:604–710`):**
   - Menekan Submit membuka modal konfirmasi, lalu mengunci pengiriman via `isSubmittingRef` dan menghasilkan `clientRequestId` berbasis *signature payload* (dipakai ulang jika retry).
   - `apiOrderProvider.ts:615–620` menghapus nilai `noInvoice` / `payment.invoiceNo` sisi klien dan mengirim `POST /api/orders` dengan header `X-Idempotency-Key`.
   - Jika API gagal, `apiOrderProvider.ts:685–709` dan `orderStore.ts:727–732` membatalkan entri order & invoice optimistis dari state (*anti-ghost cleanup*).

### 2.2 Validasi & Persistensi Backend (`orderRoutes.ts:105–112`, `orderService.ts:473–1323`)

1. **Middleware Auth & Validasi:** `requireRoles("administrator", "admin")` + `requirePermission("buat-order", "manage")` + `validateOrderCreatePayload` (`validation.ts:47–112`):
   - `normalizeOrderPayload()` menolak alias field yang bentrok (`400 CONFLICTING_ALIASES`).
   - `validateOrderPricingSanity()` (`pricingSanityCheck.ts:62–212`) mewajibkan `totalBiaya > 0` (`400 INVALID_PRICING`) serta komponen biaya `>= 0`. *(Catatan: batas bawah `totalBiaya < pkb * 0.9` maupun `MIN_OFFICE_FEE = 20.000` hanya menghasilkan `warningMessage` non-blocking).*
2. **Proteksi Idempotensi (`orderService.ts:488–594, 1268–1295, 1309–1317`):**
   - Membentuk kunci ter-scope `CREATE_ORDER::<key>` (mendukung baca balik kunci lama tanpa prefix).
   - Memverifikasi kepemilikan `user_id` (`403 IDEMPOTENCY_USER_MISMATCH` / `IDEMPOTENCY_OWNERSHIP_UNVERIFIABLE`) dan mencocokkan hash SHA-256 `buildCanonicalOrderPayload()` (`422 IDEMPOTENCY_CONFLICT` jika payload berubah pada key sama).
   - Menandai baris reservasi `IN_PROGRESS` (permintaan kembar konkuren menunggu hingga 3 detik); membersihkan baris `IN_PROGRESS` jika gagal. Error `SQLITE_BUSY` dipetakan ke `503 SERVICE_UNAVAILABLE`.
3. **Validasi Master Data & Snapshotting (`orderService.ts:696–1119`):**
   - Memastikan layanan ada & `status_aktif === 1` (`400 INVALID_SERVICE` / `SERVICE_INACTIVE`), membekukan `serviceRequirementsSnapshot`.
   - Memastikan `samsatAsalId` & `samsatTujuanId` (untuk mutasi/`memerlukan_samsat_tujuan === 1`) aktif (`400 INVALID_SAMSAT` / `SAMSAT_INACTIVE`).
   - Untuk metode non-tunai/non-deferred, memvalidasi status aktif di `payment_methods` (`400 PAYMENT_METHOD_INACTIVE` / `INVALID_PAYMENT_METHOD`).
   - Jika terdapat uang muka awal (`Bayar di Awal`), membekukan `paymentMethodSnapshot` JSON dan menerbitkan `payment_id` kanonikal.
4. **Penomoran Otoritatif & Penyimpanan Transaksional (`orderService.ts:1121–1300`):**
   - Di dalam `runInTransaction` (`BEGIN IMMEDIATE`), menghasilkan `ORD-MMYY-NNN` dan `INV-MMYY-NNN` secara monotonik, menyimpan baris `orders` + `finance_invoices` (`costVerificationStatus`: `"DEFINITIVE"` | `"PENDING_VERIFICATION"` | `"VERIFIED"`, `isDraftEstimate: isPartialEstimateOrder`).
   - Jika `metodeLayanan === "Datang Langsung"`, order langsung diset ke Step 3 (`Verifikasi Dokumen`, `pickupCompleted: true`, `isScheduled: true`) dan mencatat transisi awal `1 -> 3` di `order_status_history`.

---

## 3. Progresi Tahap, Prasyarat & Mekanisme Rollback

### 3.1 Transisi Maju (`POST /api/orders/:orderNo/advance`, `orderService.ts:2060–2356`)

- **Aturan Global (`L2077–2132`):**
  - Ditolak bila order sudah dibatalkan (`400 ORDER_CANCELLED`), sudah diarsipkan (`400 ORDER_ARCHIVED`), atau sudah pada Step 8 (`400 INVALID_STAGE_TRANSITION`).
  - Target mundur (`targetStep < currentStep`) ditolak pada `/advance` (wajib memakai `/rollback`).
  - Wajib berurutan `targetStep === currentStep + 1`, **kecuali** jalur `Datang Langsung` (`currentStep === 1 && targetStep === 3 && isDatangLangsung`).
- **Prasyarat Per Tahap (Diverifikasi di Database):**
  1. **Stage 1 → Stage 2 *(atau Stage 3 jika `Datang Langsung`)* (`L2135–2144`):** Wajib `stage1Verified || isVerified` (`400 ORDER_NOT_VERIFIED`). Aktor terlebih dahulu memanggil `POST /api/orders/:orderNo/verify` (`verifyOrder`, `L1957–2050`, melempar `409 ALREADY_VERIFIED` jika sudah diverifikasi). Di UI (`OrderTracking.tsx:1050–1099`), tombol verifikasi Stage 1 untuk skema `Bayar di Awal` yang belum terverifikasi otomatis memanggil `verifyPaymentAsync()` terlebih dahulu sebelum `verifyOrderAsync()`.
  2. **Stage 2 → Stage 3 (`L2154–2170`):** Wajib `isDatangLangsung || pickupCompleted || messengerTaskStatus === "Dokumen Sudah Tersedia"` **dan** kurir penjemputan telah ditugaskan (`400 PREREQUISITE_NOT_MET`).
  3. **Stage 3 → Stage 4 (`L2173–2184`):** Wajib `documentsVerified === true` (`400 PREREQUISITE_NOT_MET`).
  4. **Stage 4 → Stage 5 (`L2187–2203`):**
     - `validateSamsatCompletion(existing)` (`L149–228`): seluruh komponen di `samsatProcesses` + `messengerComponentProgress` wajib berstatus `COMPLETED` / `Selesai` (`400 SAMSAT_COMPONENTS_INCOMPLETE`; daftar komponen kosong diizinkan).
     - Wajib `samsatPickupStatus === "Dokumen Samsat Diterima di Kantor"` (`400 PREREQUISITE_NOT_MET`).
  5. **Stage 5 → Stage 6 (`L2207–2236`):**
     - Wajib `documentApproval?.stage5Verified` melalui `POST /:orderNo/approve-documents` (`stage: 5`, `400 DOCUMENTS_NOT_VERIFIED`).
     - Wajib `stage5CostVerified || costCompletenessStatus === "VERIFIED" || (costVerifiedAt && costVerifiedBy)` melalui `POST /:orderNo/verify-cost` (`400 COST_NOT_VERIFIED`).
     - Penjaga UI tambahan (`OrderTracking.tsx:2256–2270`): memblokir lanjut jika `stage5DirtyOrders[orderNo] === true` (*"Perlu Simpan Ulang"*).
  6. **Stage 6 → Stage 7 (`L2147–2151, 2281–2299`):**
     - Wajib peran **`administrator`** (`403 FORBIDDEN` untuk `admin`).
     - Wajib `documentApproval?.stage6Approved || approvedBySpv` (`400 DOCUMENTS_NOT_APPROVED`).
     - Menyetujui seluruh revisi biaya pending secara atomik lewat `dbOrderCostRevisionRepository.approvePendingRevisions`.
  7. **Stage 7 → Stage 8 (`L2302–2313`):**
     - Wajib `deliveryStatus === "Dokumen Diserahkan" || isReceived` (`400 PREREQUISITE_NOT_MET`). Foto serah terima bersifat opsional.

### 3.2 Perlindungan Field Terlarang (*Protected Field Guards*)

- Baik `PUT /api/orders/:orderNo` (`validateOrderUpdatePayload` → `assertNoProtectedFieldViolations`, `aliasNormalizer.ts:136–300`) maupun `POST /api/orders/:orderNo/advance` (`validateStageTransitionPayload`, `validation.ts:244–288`) menolak payload yang mencoba memanipulasi field siklus hidup, aktor verifikasi, status pembayaran/invoice, atau snapshot secara langsung dengan **`403 PROTECTED_FIELD_VIOLATION`**. `advanceOrder` (`L2240–2278`) juga men-strip field Stage 6 SVP kecuali pemanggil adalah `administrator`.

### 3.3 Transisi Mundur / Rollback (`POST /api/orders/:orderNo/rollback`, `orderService.ts:2358–2570`)

- **Otorisasi:** `messenger` & `finance` ditolak (`403`). Jika `currentStep >= 6` (atau `stage6Approved === true`) dan `targetStep <= 6`, **hanya `administrator` (SVP)** yang diizinkan (`auth.ts:325–339`).
- **Dampak Reset Berjenjang (`orderService.ts:2407–2496`):**
  - `targetStep <= 6`: mencabut `stage6Approved`, `approvedBySpv`, `spvApprovedAt`, `spvName`, serta mereset flag pengantaran Stage 7 (`isDeliveryScheduled: false`, `deliveryStartedAt: null`, `deliveryStatus: null`).
  - `targetStep <= 5`: mencabut `stage5Verified`, `documentsVerified: false`, `isVerified: false`, `stage5CostVerified: false`.
  - `targetStep === 1`: membersihkan seluruh flag `stage1Verified*` / `verified*`.
  - `targetStep <= 7`: mereset `isReceived: false`, `tanggalDiterima: null`, `receiverName: null`.
  - `targetStep <= 4`: menaikkan `samsatCycle` (`nextCycle`), mengembalikan `samsatStatus` dari `"Selesai"` ke `"Sedang Proses Samsat"`, mereset `samsatPickupStatus` ke `"Belum Dijadwal"`, membersihkan kurir penjemput hasil, serta menandai `taskAcceptance["Jemput Hasil Samsat"]` menjadi **`"SUPERSEDED"`** (`isLocked: true`) untuk isolasi siklus.
- **Pelestarian Finansial (`L2517–2540`):** Rollback operasional **tidak pernah menghapus** riwayat pembayaran tercatat pada `finance_invoices`; bila `billingStatus` sempat `"COMPLETED"`, status dipulihkan ke `"ACTIVE"`.

---

## 4. Perbedaan Alur Admin vs. SPV (`administrator`)

| Aktivitas Operasional | `admin` | `administrator` (SVP) | Evidence |
|---|---|---|---|
| Buat Order, Verifikasi Stage 1–3, Penjadwalan, Stage 4, Stage 5 (`approve-documents` 5, `verify-cost`), Stage 7–8 | Ya *(sesuai `role_permissions`)* | Ya *(permanen penuh)* | `defaultPermissions.ts`, `auth.ts` |
| Mendorong Stage 5 → masuk antrean Stage 6 | **Ya** *(pengecualian `isValidStage5ToSupervisiSubmission`)* | Ya | `auth.ts:399–400` |
| Approve dokumen Stage 6 (`stage: 6`), aksi di dalam Stage 6, & Stage 6 → Stage 7 | **Diblokir (`403`)** *(permanen)* | **Ya (Eksklusif)** | `auth.ts:372–412`, `orderController.ts:224` |
| Rollback melewati Stage 6 (`currentStep >= 6` ke `<= 6`) | **Diblokir (`403`)** | **Ya (Eksklusif)** | `auth.ts:325–339` |
| Takeover tugas kurir (`pickup`, `samsat`, `samsat-pickup`, `delivery`) & recovery `Terkendala` | Ya | Ya | `orderRoutes.ts:247,363`, `MessengerTask.tsx` |
| Arsip Stage 8, soft-delete arsip, & hard-delete order | Ya *(sesuai izin `order-history` / `order-menu`)* | Ya | `orderRoutes.ts:147–186` |
| **Permanent Erasure** akun staf / retry file deletion jobs | **Diblokir (`403`)** | **Ya (Eksklusif)** | `userRoutes.ts:97–121`, `permanentErasureService.ts` |

---

## 5. Kondisi Data Kurang, Pending & Revisi Biaya Stage 4–6

### 5.1 Estimasi Biaya Parsial (`PARTIAL_ESTIMATE` & Pending Verification)

- Ketika salah satu item tarif Samsat belum dikonfigurasi untuk kantor Samsat tujuan/asal (`dbOrderRepository.ts:18–76`, `orderService.ts:1205–1253`), order ditandai `costCompletenessStatus: "PARTIAL_ESTIMATE"`, `isCostVerified: false`, serta invoice ditandai `isDraftEstimate: true` dan `costVerificationStatus: "PENDING_VERIFICATION"`.
- Status ini diselesaikan pada Stage 5 melalui `POST /api/orders/:orderNo/verify-cost` (`verifyOrderCost`, `orderService.ts:4790–5005`) sebelum order dapat dikirim ke Stage 6.

### 5.2 Revisi Biaya Lintas Lapisan (`order_cost_revisions`)

- **Pencatatan (`server/src/services/costRevisionTracker.ts`):**
  - Saat `PUT /api/orders/:orderNo` (`recordUpdateOrderCostRevisions`, L75–201): mencatat perubahan harga pada `messengerComponentProgress` (`sourceLayer: "MESSENGER"` bila dilakukan kurir, else `"ADMIN"`) dan `customCostItems`.
  - Saat `POST /api/orders/:orderNo/verify-cost` (`recordStage5VerificationRevisions`, L203–407): mencatat perubahan komponen standar (`finalPkb`, `finalSwdkllj`, `finalDendaSwdkllj`, `finalBiayaJasa`, `finalBiayaAntarJemput`, `finalBiayaLainnya`) dan `itemReconciliations` (`sourceLayer: "ADMIN"`, `stage: 5`).
  - Mengabaikan simpan bernominal `Rp 0` jika harga sebelumnya juga `null` / `<= 0` (L116) dan men-deduplikasi revisi identik berturut-turut untuk `sourceLayer` yang sama.
  - Setiap revisi baru berstatus **`"MENUNGGU_PERSETUJUAN"`**.
- **Tampilan UI & Persetujuan (`src/domain/order/costRevisions.ts`, `CostItemRevisionInfo.tsx`):**
  - `CostItemRevisionInfo` hanya muncul ketika `buildCostItemChangeSummary()` mendeteksi perubahan (`summary.hasChange === true`) dan mengabaikan item `Rp 0` yang belum disetujui.
  - Seluruh revisi pending berstatus `"MENUNGGU_PERSETUJUAN"` otomatis berubah menjadi **`"DISETUJUI"`** saat SVP melakukan approve dokumen Stage 6 atau advance Stage 6 → Stage 7 (`dbOrderCostRevisionRepository.ts:124–171`, `orderService.ts:2293, 2631`).

---

## 6. Alur Koreksi & Pembatalan Order (`orderCorrectionService` & `cancelOrder`)

### 6.1 Pembatalan Order (`POST /api/orders/:orderNo/cancel`, `orderService.ts:2784–2864`)
- Dapat dipicu oleh `administrator`, `admin`, `finance` dengan izin `manage` pada `order-menu` atau `order-tracking`.
- Mengubah stage ke status dibatalkan, menyinkronkan invoice terkait (atau memicu penanganan refund bila tidak dijalankan dengan `{ skipRefundPending: true }`).

### 6.2 Koreksi Order / Duplikat (`orderCorrectionRoutes.ts`, `orderCorrectionService.ts`)
1. **Pengajuan (`POST /api/orders/:orderNo/request-correction` → `requestCorrection`, L40–120):**
   - Diizinkan untuk `administrator`, `admin`, `finance`. Menolak order yang tidak ada (`404`), sudah dibatalkan (`400 ORDER_ALREADY_CANCELLED`), atau sudah memiliki pengajuan berstatus `"Diajukan"` (`400 DUPLICATE_CORRECTION_REQUEST`).
   - Menyimpan entri di `order_corrections` (`status: "Diajukan"`), **tanpa** langsung mengubah order atau pembayaran.
2. **Review Keputusan (`POST /api/order-corrections/:id/review` → `reviewCorrection`, L126–281):**
   - **Khusus `administrator` dan `admin`** (`403 FORBIDDEN` bagi `finance`/`messenger`).
   - Keputusan `"reject"` mengubah status koreksi menjadi `"Ditolak"`.
   - Keputusan `"approve"` mengeksekusi transaksi atomik (`BEGIN IMMEDIATE`):
     1. Memanggil `orderService.cancelOrder(orderNo, ..., { skipRefundPending: true })`.
     2. Mem-void seluruh `invoice_payments` non-void via `financeService.voidInvoicePayment(..., { allowCancelledOrderCorrection: true })`.
     3. Memperbarui `finance_invoices` ke `status: "CANCELLED"`, `billingStatus: "CANCELLED"`, `dibayar: 0`, `sisa: 0`, `overpayment: 0`, `refundStatus: "NONE"`.
     4. Menyelaraskan field pembayaran pada `orders` dan mengubah `order_corrections.status = "Disetujui"`.

> **Catatan Diskrepansi UI vs Backend:** Seluruh endpoint koreksi (`POST /api/orders/:orderNo/request-correction`, `GET /api/order-corrections`, `POST /api/order-corrections/:id/review`) terimplementasi lengkap di backend, namun hasil inspeksi statis menunjukkan **belum ada komponen UI di `src/` yang memanggil endpoint ini**.

---

## 7. Arsip, Soft-Delete, Hard Delete & Ketiadaan Restore (`OrderHistory.tsx`)

- **Arsip (`POST /api/orders/:orderNo/archive`, `orderService.ts:2689–2742`):**
  - Hanya sah bila order berada pada **Step 8 (`Dokumen Telah Diterima`)** dan belum dibatalkan/dihapus (`400 INVALID_ARCHIVE_STAGE`). Mengubah `is_archived = 1`, `currentStageName = "Selesai (Arsip)"`. Idempoten bila sudah `is_archived = 1`.
- **Ketiadaan Fitur Unarchive / Restore (`Unknown / Not Found`):**
  - Tidak ada endpoint maupun fungsi di `orderRoutes.ts`, `orderService.ts`, `dbOrderRepository.ts`, atau `OrderHistory.tsx` untuk mengembalikan order yang sudah berstatus `is_archived = 1` menjadi order aktif kembali (`rollbackOrder` juga menolak `400 ORDER_ARCHIVED`).
- **Hapus dari Rekap (`DELETE /api/orders/:orderNo/archive` & `DELETE /api/orders/archive/clear-all`, `OrderHistory.tsx:973–1066`):**
  - Melakukan **soft-delete** `is_archived = 2` pada tabel `orders` sehingga tersembunyi dari UI *Rekap Order* namun tetap mempertahankan data invoice/pembayaran pada *Data Penjualan* (`financeStore.preserveOrderInContractDataset`).
- **Hard Delete Order (`DELETE /api/orders/:orderNo`, `dbOrderRepository.ts:893–957`):**
  - Menghapus fisik baris pada `invoice_payments`, `finance_invoices`, `order_documents`, `order_status_history`, `order_timeline_processes`, `order_messenger_tasks`, `pengeluaran`, dan `orders`, serta mengosongkan (`NULL`) kolom `kas_kantor.order_no`.
  - *(Berbeda dengan `permanentDeleteService.ts` untuk mutasi kas/reimbursement dan `permanentErasureService.ts` untuk penghapusan PII akun karyawan/staf yang khusus `administrator`).*

---

## 8. Matriks Transisi Stage & Diagram Alur Order

### 8.1 Matriks Transisi State Order

| State Awal | Trigger | Kondisi / Prasyarat Utama | State Berikutnya | Aktor | Evidence |
|---|---|---|---|---|---|
| *(Baru)* | `POST /api/orders` (`Antar Jemput`) | Payload & master data valid; idempotency aman | Step 1 (`Verifikasi`) | `admin`, `administrator` *(atau Web Publik)* | `orderService.ts:473`, `publicController.ts:330` |
| *(Baru)* | `POST /api/orders` (`Datang Langsung`) | `metodeLayanan === "Datang Langsung"` | Step 3 (`Verifikasi Dokumen`) | `admin`, `administrator` *(atau Web Publik)* | `BuatOrder.tsx`, `orderService.ts:1121` |
| Step 1 (`Verifikasi`) | `POST /:orderNo/verify` | Belum terverifikasi (`409` jika sudah) | Step 1 (`stage1Verified: true`) | `admin`, `administrator` | `orderService.ts:1957–2050` |
| Step 1 (`stage1Verified`) | `POST /:orderNo/advance` | `Antar Jemput` | Step 2 (`Penjadwalan`) | `admin`, `administrator` | `orderService.ts:2135–2144` |
| Step 1 (`stage1Verified`) | `POST /:orderNo/advance` | `Datang Langsung` (`targetStep === 3`) | Step 3 (`Verifikasi Dokumen`) | `admin`, `administrator` | `orderService.ts:2125–2127` |
| Step 2 (`Penjadwalan`) | `POST /:orderNo/advance` | `pickupCompleted` / `"Dokumen Sudah Tersedia"` + kurir valid | Step 3 (`Verifikasi Dokumen`) | `admin`, `administrator` | `orderService.ts:2154–2170` |
| Step 3 (`Verifikasi Dokumen`) | `POST /:orderNo/advance` | `documentsVerified === true` | Step 4 (`Proses Samsat`) | `admin`, `administrator` | `orderService.ts:2173–2184` |
| Step 4 (`Proses Samsat`) | `POST /:orderNo/advance` | Semua komponen `COMPLETED` + `samsatPickupStatus === "Dokumen Samsat Diterima di Kantor"` | Step 5 (`Verifikasi Ulang`) | `admin`, `administrator` | `orderService.ts:2187–2203` |
| Step 5 (`Verifikasi Ulang`) | `POST /:orderNo/advance` | `stage5Verified` (`approve-documents`) + `stage5CostVerified` (`verify-cost`) | Step 6 (`Supervisi`) | `admin`, `administrator` | `orderService.ts:2207–2236`, `auth.ts:399` |
| Step 6 (`Supervisi`) | `POST /:orderNo/advance` | `stage6Approved` (`approve-documents` stage 6) | Step 7 (`Pengantaran`) | **`administrator` (SVP) only** | `orderService.ts:2147, 2281` |
| Step 7 (`Pengantaran`) | `POST /:orderNo/advance` | `deliveryStatus === "Dokumen Diserahkan"` / `isReceived` | Step 8 (`Dokumen Telah Diterima`) | `admin`, `administrator` | `orderService.ts:2302–2313` |
| Step 8 | `POST /:orderNo/archive` | `currentStep === 8`, belum batal/hapus | `Selesai (Arsip)` (`is_archived=1`) | `admin`, `administrator` | `orderService.ts:2689–2742` |
| Step 2–8 | `POST /:orderNo/rollback` | Belum diarsipkan; jika dari `>=6` ke `<=6` wajib `administrator` | `targetStep` (`1..7`) | `admin` *(max 5→1 / 7→7)* / `administrator` *(semua)* | `orderService.ts:2358`, `auth.ts:325` |
| Step 1–8 *(aktif)* | `POST /:orderNo/cancel` atau `reviewCorrection("approve")` | Belum dibatalkan | Dibatalkan (`CANCELLED`) | `admin`, `administrator`, `finance` *(cancel)*; `admin`/`administrator` *(review koreksi)* | `orderService.ts:2784`, `orderCorrectionService.ts:126` |

### 8.2 Diagram Alur Siklus Hidup Order (Mermaid)

```mermaid
flowchart TD
    START([Buat Order / Web Publik]) --> CHECK_METHOD{Metode Layanan?}
    CHECK_METHOD -->|Antar Jemput| S1["Stage 1: Verifikasi"]
    CHECK_METHOD -->|Datang Langsung| S3["Stage 3: Verifikasi Dokumen"]

    S1 -->|"POST /verify -> stage1Verified=true"| S1_V{Lanjut Stage?}
    S1_V -->|"Antar Jemput (POST /advance)"| S2["Stage 2: Penjadwalan & Jemput"]
    S1_V -->|"Datang Langsung (POST /advance)"| S3

    S2 -->|"Kurir selesai Jemput / Takeover Admin"| S3
    S3 -->|"documentsVerified=true (POST /advance)"| S4["Stage 4: Proses Samsat & Jemput Hasil"]

    S4 -->|"Komponen Selesai + Hasil Diterima di Kantor"| S5["Stage 5: Verifikasi Ulang (Admin/SVP)"]
    S5 -->|"approve-documents(5) + verify-cost"| S6["Stage 6: Supervisi (Antrean SVP)"]
    S6 -->|"SVP Only: approve-documents(6) -> approve cost revisions -> advance"| S7["Stage 7: Pengantaran Dokumen"]
    S7 -->|"Dokumen Diserahkan / Takeover Admin"| S8["Stage 8: Dokumen Telah Diterima"]
    S8 -->|"POST /archive"| ARCH["Selesai (Arsip) [is_archived=1]"]

    S5 -.->|"Rollback (Admin/SVP)"| S4
    S6 -.->|"Rollback <=6 (SVP Only) + samsatCycle++"| S4
    S1 -.->|Cancel / Approved Correction| CANC["Dibatalkan"]
    S4 -.->|Cancel / Approved Correction| CANC
```

---

## 9. Ringkasan Evidence & Kepercayaan

- **Status Keseluruhan:** **Confirmed** — seluruh endpoint, prasyarat transisi, rollback, proteksi field, pelacakan revisi biaya, dan alur arsip/hapus terverifikasi di source code.
- **Diskrepansi Kunci yang Tercatat:**
  1. Fitur koreksi order (`order_corrections`) sudah lengkap di backend, tetapi belum memiliki komponen UI pemanggil di `src/`.
  2. Tidak terdapat fitur/endpoint *unarchive* untuk mengembalikan order yang sudah berstatus `is_archived = 1`.
  3. Di UI (`BuatOrder` & `OrderTracking`), batas bawah estimasi `totalBiaya` vs `pkb * 0.9` bersifat *warning non-blocking* di backend (`pricingSanityCheck.ts`), bukan blokir keras.
