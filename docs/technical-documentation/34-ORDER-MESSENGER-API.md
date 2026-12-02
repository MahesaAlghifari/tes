# 34 — Kontrak API Order, Order Corrections & Messenger

> **Basis Bukti:** Inspeksi statis [`orderRoutes.ts`](file:///d:/Project%20Sun89Biro%20Jasa/Be/sun89-birojasa-be/server/src/routes/orderRoutes.ts) (39 *route*), [`orderCorrectionRoutes.ts`](file:///d:/Project%20Sun89Biro%20Jasa/Be/sun89-birojasa-be/server/src/routes/orderCorrectionRoutes.ts) (3 *route*), [`messengerRoutes.ts`](file:///d:/Project%20Sun89Biro%20Jasa/Be/sun89-birojasa-be/server/src/routes/messengerRoutes.ts) (10 *route*), beserta `orderController.ts`, `orderService.ts`, `orderCorrectionController.ts`, `orderCorrectionService.ts`, `messengerController.ts`, `messengerService.ts`, `aliasNormalizer.ts`, `validation.ts`, `ApiOrderProvider.ts`, `orderStore.ts`, `messengerTaskAdapter.ts`, dan `financeStore.ts`.

---

## 1. Gambaran Umum & Aturan Lintas Endpoint Order / Messenger

1. **Idempotency Pembuatan Order (`POST /api/orders`):** Membaca `X-Idempotency-Key` atau `body.clientRequestId` / `body.idempotencyKey`.
2. **Idempotency Verifikasi Pembayaran (`POST /api/orders/:orderNo/verify-payment`):** `orderController.ts:304` **hanya** membaca header `Idempotency-Key` (bukan `X-Idempotency-Key`) dan `body.idempotencyKey`. Padahal CORS `allowedHeaders` (`app.ts:75`) tidak mencantumkan `Idempotency-Key`.
3. **Proteksi Mutasi Bidang Terlarang (`PUT /api/orders/:orderNo`, `POST /advance`, `POST /rollback`):**
   - `assertNoProtectedFieldViolations` (`aliasNormalizer.ts:468–651`) menolak mutasi langsung *field* *workflow*, verifikasi, *approval*, identitas, biaya/refund, atau penulisan catatan bebas oleh kurir (`messenger`).
   - `validateStageTransitionPayload` menolak 43 *forbidden lifecycle/snapshot keys* di dalam `updates` dengan **`403 PROTECTED_FIELD_VIOLATION`**.
4. **Kebijakan Zero Free-Text Notes untuk `messenger` (`BD-MSG` / `validation`):** Pada *route* `PUT /api/orders/:orderNo` serta seluruh aksi `decline`, `tasks/:taskType/status`, `samsat/subprogress`, `samsat/complete`, `samsat/release`, `pickup/complete`, `pickup/release`, `delivery/complete`, `delivery/release`, `samsat-pickup/kendala`, dan `samsat-pickup/complete`, jika `req.user.role === "messenger"` mengirim catatan teks tidak kosong (`note`/`notes`/`reason`/`catatanKendala`/`keterangan`), *backend* menolak dengan **`400 MESSENGER_NOTES_NOT_ALLOWED`** (kecuali `PUT` yang mengembalikan **`403 FORBIDDEN`**).
5. **Kunci Stage 6 (`Supervisi`):** `requireStageAuthority` (`auth.ts:325–338`) mewajibkan peran `administrator` (SVP) untuk *advance/approve/rollback* Stage 6.

---

## 2. Kontrak API Orders (`/api/orders/*` — 39 Endpoints)

### 2.1 Query & Pembacaan Order (6 Endpoints)
| Endpoint | Query / Path | Respons `200` & Error | Pemanggil & Catatan |
|---|---|---|---|
| `GET /api/orders` | Query mode paginasi (jika ada `page`, `pageSize`, atau `limit`): `page` (def `1`), `pageSize`/`limit` (`1..100`, def `20`), `stage?`, `search?` (`order_no`, `customer`, `nopol`).<br>Mode flat: `flat=true`. | Paginasi: `{ success: true, message: "OK", data: OperationalOrder[], pagination: { page, pageSize, total, totalPages }, timestamp }`<br>Flat: `{ data: OperationalOrder[] }`<br>Default: `{ data: Record<StageName, OperationalOrder[]> }` (8 kunci Stage). | **Frontend-used:** `ApiOrderProvider.initFromApi` & `refresh` *(selalu mode default tanpa paginasi)*. Paginasi & `flat` bersifat *Backend-only*. |
| `GET /api/orders/archived` & alias `GET /api/orders/archive` | Query paginasi sama seperti `/api/orders` (`page`, `pageSize`, `limit`, `search`). | Paginasi: `{ data: OperationalOrder[], pagination }`; Tanpa paginasi: `{ data: OperationalOrder[] }`. | `ApiOrderProvider` memakai `/orders/archived`; `/orders/archive` tidak dipanggil UI. |
| `GET /api/orders/:orderNo` | Path: `orderNo` | `200`: `{ data: OperationalOrder }`; `404 ORDER_NOT_FOUND`. | **Backend-only** *(Frontend mencari di array cache)*. |
| `GET /api/orders/:orderNo/status-history` | Path: `orderNo` | `200`: `{ success: true, message, data: Array<{ id, order_no, step_sebelumnya, step_baru, stage_name, catatan, diubah_oleh_employee_id, waktu_transisi, actor_nama, actor_jabatan }>, timestamp }`. | **Backend-only** |
| `GET /api/orders/:orderNo/cost-revisions` | Path: `orderNo` | `200`: `{ data: OrderCostRevisionRecord[] }`; `404 ORDER_NOT_FOUND`. | **Backend-only** *(sudah tertanam di `OperationalOrder.costChangeRevisions`)*. |

### 2.2 Pembuatan & Pembaruan Order (2 Endpoints)
1. **`POST /api/orders`** (`orderRoutes.ts:105`)
   - **Headers:** `Authorization: Bearer <token>`, `Content-Type: application/json`, `X-Idempotency-Key?` (fallback `body.clientRequestId` / `body.idempotencyKey`).
   - **Body Wajib:** `customer` (`customerName`), `nomorHP` (`nomorHp`/`phone`/`noHp`), `layanan` (`serviceType`), `nopol` (`platNomor`), plus nominal positif (`payment.totalBiaya`/`totalBiaya`/`totalEstimasi`/`biayaJasa`).
   - **Body Opsional Utama:** `serviceId`, `samsatAsalId`, `samsatTujuanId`, `wilayahSamsatAsal`, `wilayahSamsatTujuan`, `metodeLayanan`, `tanggalMasukBerkas`, `namaPemilik`, `jenisKendaraan`, `tahunKendaraan`, `kepemilikanKendaraan`, `pkbBerlakuSd`, `nominalPkbTerakhir`, `nominalSwdkllj`, `kodePromo`, `biayaJasa`, `biayaAntarJemput`, `biayaLainnya`, `biayaSamsat`, `alamatPenjemputan`, `alamatPengantaran`, `clientDocuments`, `samsatProcesses`, `costSnapshot`, `costBreakdown`, `estimationResult`, `payment`, `rejectDuplicateOrder`. *(Catatan: `serviceRequirementsSnapshot` dan `noInvoice` dari klien dihapus/diabaikan server.)*
   - **Respons:** `201 Created` (atau `200 OK` saat *idempotent replay*) `{ success: true, message, data: OperationalOrder, timestamp }`.
   - **Error Codes:** `400` (`VALIDATION_ERROR`, `CONFLICTING_ALIASES`, `INVALID_PRICING`, `INVALID_SERVICE`, `SERVICE_INACTIVE`, `INVALID_SAMSAT`, `SAMSAT_INACTIVE`, `PAYMENT_METHOD_INACTIVE`, `INVALID_PAYMENT_METHOD`), `403` (`FORBIDDEN`, `IDEMPOTENCY_USER_MISMATCH`, `IDEMPOTENCY_OWNERSHIP_UNVERIFIABLE`), `409 DUPLICATE_RECORD`, **`422 IDEMPOTENCY_CONFLICT`**, `500 MALFORMED_SERVICE_REQUIREMENTS`, `503 SERVICE_UNAVAILABLE`.
   - **Pemanggil:** `BuatOrder.tsx:1327` -> `orderStore.addOrderAsync` -> `ApiOrderProvider.syncOrderToBackend`.

2. **`PUT /api/orders/:orderNo`** (`orderRoutes.ts:114`)
   - **Path Params:** `orderNo` (jika `body.orderNo` dikirim, wajib sama -> `400 CONFLICTING_ALIASES`).
   - **Body:** Field parsial `OperationalOrder`. Untuk `role === "messenger"`, dibatasi ketat hanya `allowedMessengerFields` (`orderService.ts:1376–1401`) dan `mutasiKeluar*`/`mutasiMasuk*` tanpa catatan bebas.
   - **Respons:** `200`: `{ success: true, message: "Order berhasil diperbarui.", data: OperationalOrder, timestamp }`.
   - **Error Codes:** `400` (`VALIDATION_ERROR`, `CONFLICTING_ALIASES`, `ORDER_CANCELLED`, `SAMSAT_NOT_STARTED`, `PICKUP_NOT_STARTED`, `DELIVERY_NOT_STARTED`), `403` (`PROTECTED_FIELD_VIOLATION`, `FORBIDDEN`), `404 ORDER_NOT_FOUND`, `409 DUPLICATE_RECORD`, `500 UPDATE_FAILED`.
   - **Pemanggil:** `OrderTracking.tsx`, `FinanceContent.tsx:657`, `MessengerTask.tsx`, `MessengerSamsatView.tsx`, `messengerTaskAdapter.ts` -> `ApiOrderProvider.updateOrder*`.

### 2.3 Transisi Stage, Verifikasi Biaya, Dokumen, & Pembayaran (8 Endpoints)
| Endpoint | Body & Aturan Utama | Respons `200` & Error | Pemanggil |
|---|---|---|---|
| `POST /api/orders/:orderNo/verify` | `{ notes? }` (hanya valid pada Step 1 `"Verifikasi"`). | `200`: `data: OperationalOrder`. Error: `400` (`ORDER_CANCELLED`, `ORDER_ARCHIVED`, `INVALID_STAGE`), `403 FORBIDDEN`, `404 ORDER_NOT_FOUND`, `409 ALREADY_VERIFIED`, `500 VERIFY_FAILED`. | `OrderTracking.tsx:1076` -> `ApiOrderProvider.verifyOrderAsync` |
| `POST /api/orders/:orderNo/advance` | `{ targetStage: StageName, updates?: Partial<OperationalOrder> }`. | `200`: `data: OperationalOrder`. Error: `400` (`INVALID_STAGE`, `ORDER_CANCELLED`, `ORDER_ARCHIVED`, `INVALID_STAGE_TRANSITION`, `ORDER_NOT_VERIFIED`, `PREREQUISITE_NOT_MET`, `SAMSAT_COMPONENTS_INCOMPLETE`, `DOCUMENTS_NOT_VERIFIED`, `COST_NOT_VERIFIED`, `DOCUMENTS_NOT_APPROVED`), `403` (`FORBIDDEN`, `PROTECTED_FIELD_VIOLATION`), `404 ORDER_NOT_FOUND`, `500 ADVANCE_FAILED`. | `OrderTracking.tsx`, `MessengerTask.tsx` -> `ApiOrderProvider.advanceOrderAsync` |
| `POST /api/orders/:orderNo/rollback` | `{ targetStage: StageName, updates? }`. Stage 6 lintas/dari hanya `administrator`. | `200`: `data: OperationalOrder`. Error: `400` (`INVALID_STAGE`, `ORDER_CANCELLED`, `ORDER_ARCHIVED`, `INVALID_ROLLBACK`), `403` (`FORBIDDEN`, `PROTECTED_FIELD_VIOLATION`), `404 ORDER_NOT_FOUND`, `500 ROLLBACK_FAILED`. | `OrderTracking.tsx:215` *(hanya destructure, UI tdk memanggil)* |
| `POST /api/orders/:orderNo/verify-payment` | Header opsional: `Idempotency-Key`. Body: `{ verifierName?, confirmedAmount?, notes?\|catatan?, buktiPembayaran?\|proofPayload?\|proof?, paymentId?\|payment_id?, idempotencyKey? }`. | `200`: `data: OperationalOrder`. Error: `400` (`ORDER_CANCELLED`, `PAYMENT_VOIDED`, `NO_PENDING_PAYMENT`, `PAYMENT_PROOF_REQUIRED`, `PAYMENT_ALREADY_VERIFIED`), `403` (`FORBIDDEN`, `IDEMPOTENCY_USER_MISMATCH`), `404` (`ORDER_NOT_FOUND`, `PAYMENT_NOT_FOUND`), `409 IDEMPOTENCY_CONFLICT`, **`422 AMBIGUOUS_PAYMENT_TARGET`** *(bila >1 pending tanpa `paymentId`)*. | `OrderTracking.tsx:986` -> `ApiOrderProvider.verifyPaymentAsync` |
| `POST /api/orders/:orderNo/cancel` | `{ reason \| alasan }` (wajib tidak kosong). | `200`: `data: OperationalOrder` *(idempoten bila sudah batal)*. Error: `400 VALIDATION_ERROR`, `403 FORBIDDEN`, `404 ORDER_NOT_FOUND`. | `ApiOrderProvider.cancelOrder` / `financeStore.cancelSalesOrder` *(UI Unused)* |
| `POST /api/orders/:orderNo/request-correction` | `{ category, linkedDuplicateOrderNo?, reason }`. | `201`: `{ success: true, message, data: OrderCorrectionRecord, timestamp }`. Error: `400` (`VALIDATION_ERROR`, `ORDER_ALREADY_CANCELLED`, `DUPLICATE_CORRECTION_REQUEST`), `404 NOT_FOUND`. | **Backend-only** |
| `POST /api/orders/:orderNo/verify-cost` | `{ finalBiayaSamsat (>=0), finalTotalBiaya?, finalBiayaJasa?, finalBiayaAntarJemput?, finalBiayaLainnya?, notes? (<=1000 char), ...detailRincian }`. | `200`: `data: OperationalOrder`. Error: `400` (`INVALID_COST_PAYLOAD`, `INCONSISTENT_COST_PAYLOAD`, `INVALID_NOTES`, `NOTES_TOO_LONG`, `ORDER_CANCELLED`), `403` (`FORBIDDEN`, `FORBIDDEN_PROPERTY`), `404 ORDER_NOT_FOUND`. | `OrderTracking.tsx:2194` -> `orderStore.verifyOrderCostAsync` *(Direct `fetch`)* |
| `POST /api/orders/:orderNo/approve-documents` | `{ stage: 5 \| 6, snapshotDocs?: string[] }`. (`stage: 6` strictly `administrator`/SVP). | `200`: `data: OperationalOrder`. Error: `400` (`VALIDATION_ERROR`, `ORDER_CANCELLED`), `403 FORBIDDEN`, `404 ORDER_NOT_FOUND`. | `OrderTracking.tsx:1813,1880` -> `orderStore.approveDocumentsAsync` *(Direct `fetch`)* |

### 2.4 Pengarsipan & Penghapusan Order (6 Endpoints)
| Endpoint | Respons & Status Error | Pemanggil & Catatan |
|---|---|---|
| `POST /api/orders/:orderNo/archive` | `200`: `{ success: true, message: "Order berhasil diarsipkan.", timestamp }` *(tanpa `data`, idempoten; wajib Stage 8)*. Error: `400` (`ORDER_CANCELLED`, `INVALID_ARCHIVE_STAGE`), `404 ORDER_NOT_FOUND`. | `OrderTracking.tsx:2447` -> `ApiOrderProvider.archiveOrderAsync` |
| `DELETE /api/orders/:orderNo/archive` | `200`: `{ success: true, message: "Rekap order berhasil dihapus", timestamp }` (*set `is_archived = 2`*). `404 NOT_FOUND`. | `OrderHistory.tsx:1001` -> `ApiOrderProvider.deleteArchivedOrder` *(fire-and-forget!)* |
| `DELETE /api/orders/archive/clear-all` & alias `DELETE /api/orders/archived/clear-all` | `200`: `{ success: true, message: "Rekap Order berhasil dibersihkan.", data: { clearedCount }, timestamp }`. | `OrderHistory.tsx:1047` -> `ApiOrderProvider.clearArchivedOrders` *(fire-and-forget!)* |
| `DELETE /api/orders/:orderNo` | `200`: `{ success: true, message: "Data order ... berhasil dihapus permanen", timestamp }`. `404 NOT_FOUND`. | `DataPenjualan.tsx:284` -> `financeStore.deleteContractDataAsync` -> `ApiOrderProvider.deleteOrder` |

### 2.5 Manajemen Tugas Kurir pada Order (17 Endpoints)

#### A. Task Pool & Status Umum (`/api/orders/:orderNo/tasks/:taskType/*` — 5 Routes)
- Nilai `taskType` untuk `accept` / `decline` / `reassign` mendukung kanonik maupun alias (`"Jemput Dokumen"`/`"pickup"`, `"Proses Samsat"`/`"samsat"`, `"Jemput Hasil Samsat"`/`"jemput hasil"`/`"samsat_pickup"`, `"Pengantaran Dokumen"`/`"delivery"`).
- **Pengecualian:** `POST` & `PATCH .../tasks/:taskType/status` **hanya** menerima nama kanonik (`"Jemput Dokumen"`, `"Proses Samsat"`, `"Jemput Hasil Samsat"`, `"Pengantaran Dokumen"`); alias pendek memicu `400 INVALID_TASK_TYPE`.

| Endpoint | Body & Aturan | Error Codes Khusus | Pemanggil |
|---|---|---|---|
| `POST /api/orders/:orderNo/tasks/:taskType/accept` | Kosong. Idempoten jika sudah `ACCEPTED` oleh kurir sama. | `400` (`INVALID_TASK_TYPE`, `ORDER_CANCELLED`, `ORDER_ARCHIVED`, `TASK_ALREADY_COMPLETED`, `INVALID_STAGE`, `SAMSAT_NOT_COMPLETED`, `TASK_SUPERSEDED`), `403 FORBIDDEN`, `404`, **`409 TASK_ALREADY_ACCEPTED`**. | `messengerTaskAdapter.acceptMessengerTaskAction` |
| `POST /api/orders/:orderNo/tasks/:taskType/decline` | `{ reason? }` (kurir dilarang isi -> `400 MESSENGER_NOTES_NOT_ALLOWED`). | `400` (`MESSENGER_NOTES_NOT_ALLOWED`, `INVALID_TASK_TYPE`, `ORDER_CANCELLED`, `ORDER_ARCHIVED`, `TASK_ALREADY_COMPLETED`), `403`, `404`. | `messengerTaskAdapter.declineMessengerTaskAction` |
| `POST /api/orders/:orderNo/tasks/:taskType/reassign` | `{ newCourierId, newCourierName?, reason? }` (khusus `administrator, admin`). | `400` (`INVALID_TASK_TYPE`, `INVALID_COURIER`, `COURIER_REQUIRED`, `ORDER_CANCELLED`, `ORDER_ARCHIVED`, `TASK_ALREADY_COMPLETED`, `TASK_SUPERSEDED`), `403`, `404`. | `MessengerTask.tsx:455` -> `messengerTaskAdapter.reassignMessengerTaskAction` |
| `POST .../tasks/:taskType/status` & `PATCH .../tasks/:taskType/status` | `{ status\|newStatus ("Belum Diambil"\|"Dalam Proses"\|"Pending"\|"WAITING"), waitingReason?\|reason?, note?\|notes?\|keterangan? }`. Menolak status terminal (`SELESAI`, `COMPLETED`, `DIBATALKAN`) -> `400 INVALID_STATUS_TRANSITION`. | `400` (`INVALID_TASK_TYPE`, `VALIDATION_ERROR`, `INVALID_STATUS_TRANSITION`, `MESSENGER_NOTES_NOT_ALLOWED`, `ORDER_CANCELLED`, `ORDER_ARCHIVED`), `403 FORBIDDEN`, `404`. | `MessengerMobileTaskDetail.tsx:254` -> `messengerTaskAdapter` *(only `POST`; `PATCH` unused)* |

#### B. Eksekusi Sub-Siklus Samsat, Pickup, Delivery & Jemput Hasil (12 Routes)
Seluruh *endpoint* di bawah mengembalikan `200`: `{ success: true, message, data: OperationalOrder, timestamp }` dan menolak catatan bebas kurir dengan `400 MESSENGER_NOTES_NOT_ALLOWED`:

| Kelompok & Endpoint | Body & Perilaku | Error Codes | Pemanggil (`messengerTaskAdapter.ts`) |
|---|---|---|---|
| `POST .../samsat/start` | Kosong. Wajib Stage 4. Idempoten. | `400` (`INVALID_STAGE`, `TASK_SUPERSEDED`, `SAMSAT_ALREADY_COMPLETED`), `403`, `404`. | `startSamsatProcessAction` |
| `POST .../samsat/subprogress` | `{ subprogress?, componentId?, componentUpdate?, note?\|notes? }`. Jika `componentUpdate.status === "WAITING"`, `waitingReason` wajib. | `400` (`MESSENGER_NOTES_NOT_ALLOWED`, `INVALID_STAGE`, `TASK_SUPERSEDED`, `SAMSAT_ALREADY_COMPLETED`, `SAMSAT_NOT_STARTED`, `VALIDATION_ERROR`). | `updateSamsatSubprogressAction` |
| `POST .../samsat/complete` | `{ note?, takeover? }` (`takeover: true` hanya `admin/administrator`). Memicu pembuatan tugas `Jemput Hasil Samsat`. | `400` (`MESSENGER_NOTES_NOT_ALLOWED`, `INVALID_STAGE`, `TASK_SUPERSEDED`, `SAMSAT_COMPONENTS_INCOMPLETE`). | `completeSamsatProcess` *(bug baca `errorMsg` tanpa `.message`)* |
| `POST .../samsat/release` | `{ notes? }`. | `400` (`MESSENGER_NOTES_NOT_ALLOWED`, `ORDER_CANCELLED`, `ORDER_ARCHIVED`, `TASK_ALREADY_COMPLETED`). | `releaseSamsatTaskAction` |
| `POST .../pickup/start` | Kosong. Wajib Stage 2. | `400` (`ORDER_CANCELLED`, `INVALID_STAGE`). | `startPickupTaskAction` |
| `POST .../pickup/complete` | `{ checklist?: Record<string, boolean>, photoUrl?, notes?\|note? }`. | `400` (`MESSENGER_NOTES_NOT_ALLOWED`, `ORDER_CANCELLED`, `INVALID_STAGE`). | `completePickupTaskAction` |
| `POST .../pickup/release` | `{ notes? }`. | `400` (`MESSENGER_NOTES_NOT_ALLOWED`, `ORDER_CANCELLED`). | `releasePickupTaskAction` |
| `POST .../delivery/start` | Kosong. Wajib Stage 7. | `400` (`ORDER_CANCELLED`, `INVALID_STAGE`). | `startDeliveryTaskAction` |
| `POST .../delivery/complete` | `{ receiverName?\|recipientName?, relationship?, photoUrl?, notes?\|note? }`. | `400` (`MESSENGER_NOTES_NOT_ALLOWED`, `ORDER_CANCELLED`, `INVALID_STAGE`). | `completeDeliveryTaskAction` & `OrderTracking.tsx:2415` |
| `POST .../delivery/release` | `{ notes? }`. | `400` (`MESSENGER_NOTES_NOT_ALLOWED`, `ORDER_CANCELLED`). | `releaseDeliveryTaskAction` |
| `POST .../samsat-pickup/kendala` | `{ note?\|notes?\|catatanKendala? }`. Wajib Stage 4 + Samsat selesai. | `400` (`MESSENGER_NOTES_NOT_ALLOWED`, `INVALID_STAGE`, `SAMSAT_NOT_COMPLETED`, `TASK_SUPERSEDED`, `INVALID_STATE`). | `reportSamsatPickupKendalaAction` |
| `POST .../samsat-pickup/recover` | Kosong (`administrator, admin` only). Memulihkan status `"Terkendala"`. | `400` (`ORDER_CANCELLED`, `INVALID_STAGE`, `INVALID_STATE`). | `OrderTracking.tsx:2717` -> `recoverSamsatPickupKendalaAction` |
| `POST .../samsat-pickup/complete` | `{ note?\|notes?, photoUrl? }`. Memblokir kurir (`400 TASK_TERKENDALA`) bila berstatus `"Terkendala"`. | `400` (`MESSENGER_NOTES_NOT_ALLOWED`, `INVALID_STAGE`, `SAMSAT_NOT_COMPLETED`, `TASK_SUPERSEDED`, `TASK_TERKENDALA`). | `completeSamsatPickupTaskAction` |

*(Catatan: `Samsat` + `Pickup` + `Delivery` + `Samsat-Pickup` di atas berjumlah `4 + 3 + 3 + 3 = 13` route; ditambah `5` route `tasks/:taskType/*`, total rute manajemen tugas pada `orderRoutes.ts` adalah 18 dari 39 route order.)*

---

## 3. Kontrak API Order Corrections (`/api/order-corrections/*` — 3 Endpoints)

Seluruhnya berstatus **Backend-only** (belum ada UI pemanggil) dan **tidak** memakai `requirePermission`:

| Endpoint | Middleware | Request | Respons & Error |
|---|---|---|---|
| `GET /api/order-corrections` | `requireAuth` *(semua role)* | Query: `status?` (`"Diajukan"\|"Disetujui"\|"Ditolak"`), `orderNo?` | `200`: `data: OrderCorrectionRecord[]` (`{ id, order_no, category, linked_duplicate_order_no, reason, status, requested_by, requested_at, reviewed_by, reviewed_at, review_notes, created_at, updated_at }`). |
| `GET /api/order-corrections/:id` | `requireAuth` | Path: `id` | `200`: `data: OrderCorrectionRecord`; `404 NOT_FOUND`. |
| `POST /api/order-corrections/:id/review` | `requireAuth`, `requireRoles("administrator", "admin")` | Path: `id`; Body: `{ decision: "approve"\|"reject", reviewNotes? }` | `200`: `data: OrderCorrectionRecord` (jika `approve`, membatalkan order transaksi penuh + void seluruh `invoice_payments`). Error: `400` (`VALIDATION_ERROR`, `CORRECTION_ALREADY_REVIEWED`), `403 FORBIDDEN`, `404 NOT_FOUND`. |

---

## 4. Kontrak API Messenger (`/api/messenger/*` — 10 Endpoints)

| Endpoint | Query / Body & Aturan | Respons `200`/`201` & Error Codes | Pemanggil Frontend |
|---|---|---|---|
| `GET /api/messenger/my-tasks` | — | `200`: `{ success: true, message: "OK", data: Record<string, OperationalOrder[]>, timestamp }`. **Catatan:** Menginisialisasi kunci `"Verifikasi Fisik"` dan menghilangkan `Verifikasi Ulang` sebagai kunci default, serta menyembunyikan `biayaJasa=0`/`finalBiayaJasa=0`. | `ApiOrderProvider.initFromApi` & `refresh` *(role `messenger`)* |
| `GET /api/messenger/messengers` | Query: `dateFrom?`, `dateTo?` (`YYYY-MM-DD`). | `200`: `{ success: true, data: MessengerSummaryStats[], total: number, timestamp }` *(tanpa `message`)*. | `ApiMessengerProvider.getMessengers` *(UI Unused)* |
| `GET /api/messenger/history` | Query: `messenger\|messengerName\|messenger_name`, `employeeId\|employee_id`, `taskType?`, `dateFrom?`, `dateTo?`, `search?`. *(Role `messenger` dikunci ke identitas sendiri.)* | `200`: `{ success: true, data: Array<MessengerHistoryItem & { reimbursementSummary }>, total: number, timestamp }`. Error: `403 FORBIDDEN`. | `MessengerHistory.tsx:124` -> `apiMessengerProvider.getMessengerHistory` |
| `GET /api/messenger/tasks/:orderNo` | Path: `orderNo`; Query: `taskType?`. | `200`: `{ success: true, data: { task, timeline, attachments, reimbursements: { summary, items } }, timestamp }`. Error: `403` (`FORBIDDEN`, `FORBIDDEN_TASK_ACCESS`), `404 TASK_NOT_FOUND`. | **Backend-only** |
| `GET /api/messenger/reimbursements` | Query: `employeeId\|employee_id`, `orderNo\|order_no`, `status?`. *(Role `messenger` dikunci ke tugas sendiri.)* | `200`: `{ success: true, data: ReimbursementRequest[], total: number, timestamp }`. | `financeStore.refreshReimbursements` *(Direct `fetch`)* |
| `POST /api/messenger/reimbursements` | Body (`normalizeReimbursementPayload`): wajib `employeeId`, `messengerName`, `category` (kata kunci Samsat/pajak ditolak!), `amount (>0)`, `date`; opsional `orderNo`, `note`, `receiptUrl`, `receiptName`, `items`. *(Identity ditimpa server jika role `messenger`.)* | `201`: `{ success: true, data: ReimbursementRequest, message, timestamp }`. Error: `400` (`CONFLICTING_ALIASES`, `FORBIDDEN_REIMBURSEMENT_CATEGORY`, `VALIDATION_ERROR`), `403` (`EMPLOYEE_INACTIVE`, `FORBIDDEN`), `404` (`ORDER_NOT_FOUND`, `USER_NOT_FOUND`). | `MessengerReimbursementView.tsx:170` -> `financeStore.submitReimbursement` |
| `PATCH /api/messenger/reimbursements/:id/review` | Path: `id`; Body: `{ decision ("Disetujui"\|"Ditolak"\|"Sedang Ditinjau"), reviewNotes?, approvedAmount?, rejectedAmount? }`. | `200`: `{ success: true, data: ReimbursementRequest, message, timestamp }`. Error: `400` (`INVALID_DECISION`, `FORBIDDEN_REIMBURSEMENT_CATEGORY`, `INVALID_STATE`, `ALREADY_REJECTED`, `ALREADY_APPROVED`, `INVALID_REIMBURSEMENT_AMOUNT`, `INVALID_APPROVED_AMOUNT`), `404 NOT_FOUND`. | `FinanceContent.tsx:1877` -> `financeStore.reviewReimbursement` |
| `POST /api/messenger/reimbursements/:id/pay` | Path: `id`; Body: `{ amount?\|nominal?, paymentMethod?, transactionRef?, channel? }`. Mencairkan dari `kas_messenger` Kredit (tidak pernah menyentuh `kas_kantor`). | `200`: `{ success: true, data: ReimbursementRequest, message, timestamp }`. Error: `400` (`INVALID_PAYOUT_AMOUNT`, `ALREADY_PAID`, `INVALID_STATUS`, `FORBIDDEN_REIMBURSEMENT_CATEGORY`, `INVALID_APPROVED_AMOUNT`, `PAYOUT_EXCEEDS_APPROVED_AMOUNT`, `ALREADY_DISBURSED`), `404 NOT_FOUND`. | `FinanceContent.tsx:1914` -> `financeStore.payReimbursement` |
| `POST /api/messenger/reimbursements/:id/void` | Path: `id`; Body: `{ voidReason }` *(SVP `administrator` only)*. | `200`: `{ success: true, data: ReimbursementRequest, message, timestamp }`. Error: `400` (`MISSING_VOID_REASON`, `INVALID_STATUS`, `ALREADY_REVERSED`), `403`, `404`. | `financeStore.voidReimbursement` *(UI Unused)* |
| `DELETE /api/messenger/reimbursements/:id` | Header **wajib**: `X-Idempotency-Key` / `Idempotency-Key` (UUID). Body **wajib**: `{ reason (>=10 char) }`. *(SVP `administrator` only; hanya status `draft`/`rejected`/`Ditolak`.)* | `200`: `{ success: true, message, targetId, deletedAt }` *(tanpa `timestamp`)*. Error: `400` (`INVALID_DELETE_REASON`, `MISSING_IDEMPOTENCY_KEY`), `403` (`FORBIDDEN_NOT_SVP` dll.), `404`, `409` (`IDEMPOTENCY_KEY_ACTOR_MISMATCH`, `IDEMPOTENCY_KEY_PAYLOAD_MISMATCH`, `CANNOT_DELETE_ACTIVE_REIMBURSEMENT`, `CANNOT_DELETE_LINKED_REIMBURSEMENT`). | **Backend-only** |

---

## 5. *Trace Table*: Alur API Penciptaan Order, Perubahan Stage, & Aksi Kurir

```mermaid
sequenceDiagram
    participant UI as "UI (BuatOrder / OrderTracking / Messenger)"
    participant Prov as "ApiOrderProvider / messengerTaskAdapter"
    participant Val as "Auth + validation.ts / requireStageAuthority"
    participant CtrlSvc as "orderController -> orderService"
    participant DB as "SQLite (orders, idempotency_keys, audit_logs)"

    UI->>Prov: Buat Order (X-Idempotency-Key + body)
    Prov->>Val: POST /api/orders
    Val->>CtrlSvc: normalizeOrderPayload + pricingSanityCheck (strip snapshot)
    CtrlSvc->>DB: BEGIN IMMEDIATE -> idempotency_keys + INSERT orders + finance_invoices
    DB-->>UI: 201 Created (OperationalOrder) / 200 Replay

    UI->>Prov: Naikkan Stage (mis. ke Stage 6 Supervisi)
    Prov->>Val: POST /api/orders/:orderNo/advance { targetStage, updates }
    Val-->>UI: 403 FORBIDDEN (jika non-SVP sentuh Stage 6) / 403 PROTECTED_FIELD_VIOLATION
    Val->>CtrlSvc: Lolos validasi 43 kunci terlarang
    CtrlSvc->>DB: Cek prasyarat (biaya/dokumen/Samsat) -> UPDATE orders + order_status_history
    DB-->>UI: 200 OK (OperationalOrder terbaru)
```

| Alur API | Langkah | Lapisan & Berkas | Mutasi / Validasi Kunci | Hasil & Fallback Klien |
|---|---|---|---|---|
| **Order Creation** | 1–4 | `BuatOrder.tsx` -> `orderStore` -> `ApiOrderProvider` -> `POST /api/orders` | Menyisipkan `X-Idempotency-Key` & `clientRequestId`. `aliasNormalizer` menghapus `serviceRequirementsSnapshot` dan meregenerasi dari tabel `services`. | `201 Created` (`200` pada replay), atau `422 IDEMPOTENCY_CONFLICT` bila payload berbeda. |
| **Stage Advance** | 1–4 | `OrderTracking.tsx` -> `ApiOrderProvider` -> `POST /api/orders/:orderNo/advance` | `requireStageAuthority` menjaga Stage 6; `validateStageTransitionPayload` memblokir 43 properti sensitif; `orderService` mengecek syarat tahapan. | `200 OK` memperbarui store, atau `400` (`PREREQUISITE_NOT_MET` / `COST_NOT_VERIFIED` / `DOCUMENTS_NOT_APPROVED`). |
| **Messenger Task** | 1–4 | `MessengerMobileTaskDetail` / `MessengerSamsatView` -> `messengerTaskAdapter` -> `POST /api/orders/:orderNo/(pickup\|samsat\|delivery)/*` | Backend memverifikasi kepemilikan kurir via `actorEmployeeId`, status tahap order, dan larangan catatan bebas kurir (`400 MESSENGER_NOTES_NOT_ALLOWED`). | `200 OK` mengembalikan `OperationalOrder` lengkap; **perhatian:** 10 fungsi adapter mengirim objek `ActionApiError` mentah bukan `.message` saat gagal. |
