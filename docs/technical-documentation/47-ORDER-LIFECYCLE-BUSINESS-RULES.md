# 47 — Aturan Bisnis Siklus Hidup Order (*Order Lifecycle Business Rules*)

> **Basis Bukti:** Inspeksi statis [`server/src/services/orderService.ts`](file:///d:/Project%20Sun89Biro%20Jasa/Be/sun89-birojasa-be/server/src/services/orderService.ts), [`server/src/services/orderCorrectionService.ts`](file:///d:/Project%20Sun89Biro%20Jasa/Be/sun89-birojasa-be/server/src/services/orderCorrectionService.ts), [`server/src/repositories/dbOrderRepository.ts`](file:///d:/Project%20Sun89Biro%20Jasa/Be/sun89-birojasa-be/server/src/repositories/dbOrderRepository.ts), [`server/src/middleware/auth.ts`](file:///d:/Project%20Sun89Biro%20Jasa/Be/sun89-birojasa-be/server/src/middleware/auth.ts), [`server/src/middleware/validation.ts`](file:///d:/Project%20Sun89Biro%20Jasa/Be/sun89-birojasa-be/server/src/middleware/validation.ts), [`src/app/data/orderStore.ts`](file:///d:/Project%20Sun89Biro%20Jasa/Be/sun89-birojasa-be/src/app/data/orderStore.ts), [`src/app/data/penjualanContractData.ts`](file:///d:/Project%20Sun89Biro%20Jasa/Be/sun89-birojasa-be/src/app/data/penjualanContractData.ts), dan komponen Order UI.

---

## 1. Diagram Siklus Hidup Order, Jalur Khusus, & *Rollback / Correction*

### 1.1 Order Lifecycle Diagram (Stage 1–8 & `Datang Langsung`)
```mermaid
stateDiagram-v2
    [*] --> S1_Verifikasi: "POST /api/orders (Antar Jemput)"
    [*] --> S3_VerifikasiDokumen: "POST /api/orders (Datang Langsung: skip 1 & 2, pickupCompleted=true)"
    S1_Verifikasi --> S1_Verifikasi: "POST /verify (stage1Verified=true, tetap di Step 1)"
    S1_Verifikasi --> S2_Penjadwalan: "POST /advance (syarat: stage1Verified || isVerified)"
    S1_Verifikasi --> S3_VerifikasiDokumen: "POST /advance shortcut Datang Langsung (1 -> 3)"
    S2_Penjadwalan --> S3_VerifikasiDokumen: "POST /advance (syarat: pickupCompleted & kurir ditugaskan)"
    S3_VerifikasiDokumen --> S4_ProsesSamsat: "POST /advance (syarat: documentsVerified=true -> sync komponen)"
    S4_ProsesSamsat --> S5_VerifikasiUlang: "POST /advance (syarat: semua komponen COMPLETED + Dokumen Samsat Diterima di Kantor)"
    S5_VerifikasiUlang --> S6_Supervisi: "POST /advance (syarat: documentApproval.stage5Verified + biaya Stage 5 terverifikasi)"
    S6_Supervisi --> S7_Pengantaran: "POST /advance (SVP administrator only + stage6Approved -> approve pending cost revisions)"
    S7_Pengantaran --> S8_Diterima: "POST /advance (syarat: deliveryStatus=Dokumen Diserahkan || isReceived=true)"
    S8_Diterima --> Arsip: "POST /archive (syarat mutlak Step 8 -> is_archived=1, Selesai Arsip)"
    Arsip --> Purged_2: "DELETE /archive atau /clear-all (is_archived=2)"
```

### 1.2 Rollback, `samsatCycle`, & Order Correction Diagram
```mermaid
flowchart TB
    ORD["Order Aktif (Stage 1..8, samsatCycle = C)"] --> ACT{"Jenis Aksi Pengecualian?"}
    ACT -- "POST /rollback (targetStep < currentStep)" --> RB_AUTH{"Melintasi / Dari Stage 6?"}
    RB_AUTH -- "Ya (non-SVP)" --> R403["403 FORBIDDEN (kecuali celah targetStep SEC-01)"]
    RB_AUTH -- "Lolos" --> RB_RES["targetStep<=6: cabut Stage 6 & delivery; <=5: cabut Stage 5 & biaya; =1: cabut Stage 1; <=4 & samsatStatus=Selesai: samsatCycle+1 & Jemput Hasil = SUPERSEDED; Invoice dibayar TETAP UTUH"]
    ACT -- "POST /cancel" --> CXL["isCancelled=true, stage=Dibatalkan (preserve stageBeforeCancel); jika paid>0: route ke overpayment/refund PENDING"]
    ACT -- "POST /request-correction -> /order-corrections/:id/review" --> CORR{"Decision?"}
    CORR -- "reject" --> REJ["status=Ditolak (order & invoice tidak berubah)"]
    CORR -- "approve (transaksi atomik)" --> APP["cancelOrder (skipRefundPending) -> voidInvoicePayment semua pembayaran aktif (wajib SVP bila ada bayar!) -> reset dibayar/overpayment=0 -> status=Disetujui"]
```

---

## 2. Aturan Penomoran, Idempotensi, & Jalur *Creation* (`createOrderWithIdempotency`)

1. **Penomoran Otoritatif (`orderService.ts:614–685, 1122–1184`):**
   - Periode `MMYY` diturunkan dari `tanggalMasukBerkas` atau tanggal WIB saat ini.
   - `noInvoice` / `payment.invoiceNo` dari klien **selalu diabaikan** (`BD-FIN-03`); server memaksa `INV-${targetMMYY}-${seqSuffix}`.
   - **Aturan `rejectDuplicateOrder` (`L661–663, 1162–1164`):** Jika klien mengirim `orderNo` yang cocok pola `^ORD-${targetMMYY}-\d+$` namun nomor tersebut sudah ada di `orders` dan `rejectDuplicateOrder` bernilai *truthy*, server melempar `409 DUPLICATE_RECORD`. Jika `rejectDuplicateOrder` *falsy*, nomor bentrok atau format salah otomatis diganti nomor urut baru (`maxSeq + 1` memindai `orders` dan `finance_invoices`).
2. **Validasi Master & Metode Pembayaran (`L697–845`):**
   - Layanan wajib aktif (`status_aktif === 1` -> `400 SERVICE_INACTIVE`); kantor Samsat wajib aktif (`status_aktif !== 0` -> `400 SAMSAT_INACTIVE`); `requiresSamsatTujuan` aktif jika `memerlukan_samsat_tujuan === 1` atau nama layanan mengandung `"mutasi"`.
   - Metode `"Tunai"`, `"Cash"`, `"Bayar di Akhir"`, `"Konfirmasi Admin / Tunai"`, atau `"Transfer Bank"` saat `Bayar di Akhir` dengan `initialPaidAmount <= 0` melewati pemeriksaan DB `payment_methods`; selain itu wajib cocok metode aktif di DB (`400 PAYMENT_METHOD_INACTIVE`).
   - `ServiceRequirementsSnapshot` dibangun server dari master `services`, menimpa snapshot apa pun dari klien.
3. **Pembayaran Awal vs Status Tagihan (`L1014–1119, 1205–1253`):**
   - Hanya pembayaran berstatus terverifikasi (`isInitialPaymentVerified === true`) yang masuk ke `dibayar`. `Bayar di Awal` belum terverifikasi mencatat baris `invoice_payments` (`MENUNGGU_VERIFIKASI`) dengan snapshot metode beku sementara `finance_invoices.dibayar = 0, status = "UNPAID"`.
4. **Jalur Khusus `Datang Langsung` (`L687–693, 865–890, 1187–1203`):**
   - Jika bukan order arsip Step 8 dan `metodeLayanan` cocok regex `/datang\s*langsung/i`, order **langsung diciptakan pada Stage 3 (`Verifikasi Dokumen`)**, melewatkan Stage 1 & Stage 2, menandai `pickupCompleted: true`, `isScheduled: true`, `messenger: "Datang Langsung (Loket)"`, `messengerTaskStatus: "Dokumen Sudah Tersedia"`, dan menulis histori transisi `1 -> 3`. Catatan: `stage1Verified` tidak disetel pada mode ini.

---

## 3. Matriks Aturan Bisnis & Otoritas per Stage (Stage 1–8)

| Stage | Nama Kanonik | Syarat Masuk / Keluar (*Prerequisites*) | Otoritas (`requireStageAuthority` & Service) | Efek Samping Penting |
|---:|---|---|---|---|
| **1** | `Verifikasi` | **Verifikasi awal (`POST /verify`):** Tidak batal/arsip, berada di Step 1, belum terverifikasi (`409 ALREADY_VERIFIED`).<br>**Keluar ke Step 2 (atau Step 3 `Datang Langsung`):** Wajib `stage1Verified \|\| isVerified` (`400 ORDER_NOT_VERIFIED`). | `administrator`, `admin` (dengan izin `stage1_verifikasi`). `finance` & `messenger` ditolak `403`. | `POST /verify` menyetel `stage1Verified: true` **tanpa memajukan Step**, dan sengaja tidak menyetel `isVerified`. |
| **2** | `Penjadwalan` | **Keluar ke Step 3:** Wajib `pickupCompleted \|\| messengerTaskStatus === "Dokumen Sudah Tersedia"` DAN memiliki kurir ditugaskan (`400 PREREQUISITE_NOT_MET`, menggunakan state DB saja, bukan `updates`). | `administrator`, `admin` (`stage2_penjadwalan`). | Jika `Datang Langsung` masih berada di Step 1, `advanceOrder` mengizinkan *shortcut* `1 -> 3`. |
| **3** | `Verifikasi Dokumen` | **Keluar ke Step 4:** Wajib `updates.documentsVerified \|\| existing.documentsVerified` (`400 PREREQUISITE_NOT_MET`). | `administrator`, `admin` (`stage3_verifikasiDokumen`). | Memasuki Step 4 otomatis menjalankan `syncOrderActiveSamsatComponents` (menambah komponen baru, memangkas yang belum mulai). |
| **4** | `Proses Samsat` | **Keluar ke Step 5:**<br>1. `validateSamsatCompletion`: list kosong diizinkan (`allowed: true`), bila tidak kosong seluruh komponen wajib `"COMPLETED"` (`"NOT_REQUIRED"` dinormalisasi ke `"NOT_STARTED"` -> **memblokir** `400 SAMSAT_COMPONENTS_INCOMPLETE`!).<br>2. DB `samsatPickupStatus === "Dokumen Samsat Diterima di Kantor"`. | Transisi stage oleh `administrator`/`admin` (`stage4_prosesSamsat`); sub-aksi lapangan oleh kurir pemilik slot (`samsat/*`, `samsat-pickup/*`). | Menyelesaikan Samsat (`completeSamsatProcess`) otomatis menciptakan tugas `"Jemput Hasil Samsat"` untuk `currentCycle`. |
| **5** | `Verifikasi Ulang` | **Verifikasi Biaya (`POST /verify-cost`):** `finalBiayaSamsat >= 0`, `finalTotalBiaya === resolvedBiayaJasa + resolvedAntarJemput + resolvedLainnya + finalBiayaSamsat`.<br>**Approval Doc (`POST /approve-documents` stage 5).**<br>**Keluar ke Step 6:** Wajib `documentApproval.stage5Verified` (`DOCUMENTS_NOT_VERIFIED`) DAN bukti biaya Stage 5 terverifikasi (`COST_NOT_VERIFIED`). | `administrator`, `admin` (`stage5_verifikasiUlang` pada `advance`; `verify-cost` & `approve-documents` stage 5 hanya cek `order-tracking: manage`). | `verifyOrderCost` menandai `costVerificationStatus = "VERIFIED"`, `isDraftEstimate = false`, mencatat revisi Stage 5, dan mendeteksi anomali `S > T`. |
| **6** | `Supervisi` | **Approval Doc (`stage: 6`) & Keluar ke Step 7:** Wajib `documentApproval.stage6Approved \|\| approvedBySpv` (`400 DOCUMENTS_NOT_APPROVED`). | **Mutlak SVP (`administrator`) only** (`403 FORBIDDEN`). Field Stage 6 dibersihkan dari payload non-SVP. | Menyetujui revisi biaya tertunda (`approvePendingRevisions`) di `order_cost_revisions`. |
| **7** | `Pengantaran` | **Keluar ke Step 8:** Wajib DB `deliveryStatus === "Dokumen Diserahkan" \|\| isReceived` (`400 PREREQUISITE_NOT_MET`). Upload foto bukti opsional. | Transisi oleh `administrator`/`admin` (`stage7_pengantaran`); kurir melalui `delivery/complete`. | Frontend `orderStore` ikut memicu pembaruan `collectionStatus` pada `financeStore` (`BL-DISC-02`). |
| **8** | `Dokumen Telah Diterima` | **Terminal Stage:** Tidak dapat maju ke stage lain. **Arsip (`POST /archive`):** Mutlak `currentStep === 8 && currentStageName === "Dokumen Telah Diterima"` (`400 INVALID_ARCHIVE_STAGE`). | `administrator`, `admin` (`order-history: manage` untuk arsip). | `archiveOrder` mengubah `is_archived = 1` dan `currentStageName = "Selesai (Arsip)"`. |

---

## 4. Matriks Keputusan Transisi, Pembatalan & Koreksi (*Transition & Exception Matrix*)

| Aksi / Kondisi | Aturan Keputusan & Guard | Kode Error / Hasil | Catatan & Sumber |
|---|---|---|---|
| **Advance Berurutan / Sama Stage** | `targetStep === currentStep + 1` (atau `1 -> 3` untuk `Datang Langsung`). `targetStep < currentStep` ditolak (`INVALID_STAGE_TRANSITION`). | `200 OK` atau `400` (`PREREQUISITE_NOT_MET`, `COST_NOT_VERIFIED`, dll.) | `safeAdvanceUpdates` membuang flag penyelesaian tugas agar `/advance` tidak memalsukan status selesai (`orderService.ts:2240`). |
| **Invalidasi Approval via `PUT /orders/:orderNo`** | Jika `existing.approvedBySpv === true` dan nilai `customer`, `nopol`, atau `layanan` berubah -> panggil `invalidateDocumentApproval`. | Reset `stage5Verified: false`, `stage6Approved: false`, `approvedDocsSnapshot: []`, `documentsVerified: false`, `approvedBySpv: false` | Juga terjadi otomatis bila dokumen diunggah/ditautkan ulang ke order via `documentService` (`BL-DISC-01`). |
| **Rollback & `samsatCycle`** | Wajib `targetStep < currentStep`. Non-SVP diblokir bila `currentStep >= 6 \|\| stage6Approved` dan `targetStep <= 6`. `targetStep <= 4` & `samsatStatus === "Selesai"` menaikkan `samsatCycle + 1` dan menandai `Jemput Hasil Samsat` sebagai `SUPERSEDED`. | `200 OK` (pembayaran invoice **tidak pernah** dihapus saat rollback); atau `400 INVALID_ROLLBACK` / `403 FORBIDDEN` | Celah statis `targetStep` (`SEC-01`) dapat meloloskan non-SVP di middleware; slot `samsatCycle` mencegah penyelesaian tugas lama dari siklus sebelumnya. |
| **Pembatalan (`cancelOrder`)** | Wajib `reason` non-kosong & `actorEmployeeId`. Menyimpan `stageBeforeCancel`. | `isCancelled: true`, `finance_invoices.status = "CANCELLED"`; jika `paid > 0` dan bukan koreksi -> `overpayment = paid, refundStatus = "PENDING"` | Idempoten bila sudah berstatus `"Dibatalkan"` (`orderService.ts:2784–2864`). |
| **Pengajuan & Review Koreksi (`orderCorrectionService`)** | Tidak boleh pada order sudah batal (`ORDER_ALREADY_CANCELLED`) atau bila ada `Diajukan` aktif (`DUPLICATE_CORRECTION_REQUEST`). Review `approve` membatalkan order (`skipRefundPending`), mem-*void* semua `invoice_payments` aktif, menolkan saldo invoice, lalu menandai `Disetujui`. | `400`, `403`, `404`, atau `200 OK` | `reviewCorrection` mengizinkan `admin`, tetapi `voidInvoicePayment` hanya mengizinkan `administrator` — menimbulkan jebakan `403` untuk koreksi order berbayar (`BL-DISC-06`). |
| **Hapus Arsip vs *Hard Delete*** | `DELETE /archive` & `clear-all` mengubah `is_archived` `1 -> 2` (tidak tercantum di list aktif/arsip, tetap ada di DB). `DELETE /orders/:orderNo` menghapus permanen di transaksi lintas 7 tabel + `UPDATE kas_kantor SET order_no = NULL`. | `200 OK` atau `404 NOT_FOUND` | `is_archived = 2` masih terambil oleh `dbOrderRepository.getByOrderNo` jika dipanggil langsung kecuali dicek service. |

---

## 5. Derivasi Status & Ketidakcocokan Aturan Frontend vs Backend

1. **Derivasi Status Pengerjaan & Pembayaran (`dbOrderRepository` vs `penjualanContractData`):**
   - Backend (`dbOrderRepository.ts:145–158`): Active Step >= 8 non-batal -> `"Dokumen Telah Diterima"`; `is_archived = 1` non-batal -> `"Selesai (Arsip)"`; order batal di active pool dikelompokkan di bawah `stageBeforeCancel`.
   - Frontend (`penjualanContractData.ts:751–876`): Step 8 belum diarsip -> `"Menunggu Arsip"`, sudah diarsip -> `"Selesai"`, `1..7` -> `"Dalam Proses"`; pembayaran memakai label `"Belum Bayar"`, `"Kurang Bayar"`, `"Lunas"`, `"Kelebihan Bayar"` (berbeda istilah dari `"Belum Lunas"` milik `order.payment.statusPembayaran` dan `"UNPAID"/"PARTIAL"/"PAID"/"OVERPAID"` milik `finance_invoices`).
2. **Ringkasan Divergensi Frontend vs Backend (`BL-DISC-01` s.d. `BL-DISC-06`):**
   - `approveDocumentsAsync` mengirim `notes`/`approvedBy`/`snapshotDocs` yang diabaikan/diganti nama fieldnya menjadi `approvedDocsSnapshot` (`BL-DISC-01`).
   - Penyetelan `collectionStatus` Stage 8 terjadi hanya di `orderStore` -> `financeStore` klien (`BL-DISC-02`).
   - Optimistic `ORD-`/`INV-`/snapshot/`totalEstimasi = 0` di `orderStore` ditimpa saat sinkron ke Backend (`BL-DISC-04`), sementara `approveOrderDocuments`, `rollbackOrder`, `cancelOrder`, dan `order-corrections` sebagian belum tersambung atau dipotong oleh *sanitizer* klien (`BL-DISC-03`, `BL-DISC-05`).
