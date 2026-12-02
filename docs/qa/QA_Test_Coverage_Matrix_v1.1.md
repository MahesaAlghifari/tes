# QA Test Coverage, RBAC & Acceptance Matrix v1.1 — Sun89 Biro Jasa

- **Document Version**: `1.1` (Finalized for QA Approval Review — 2026-11-25)
- **Stage 6 Terminology Standard**: Berdasarkan kontrak kode aktual ([auth.ts](../../server/src/middleware/auth.ts#L372-L412) & [defaultPermissions.ts](../../server/src/config/defaultPermissions.ts#L170)), **hanya role `administrator` (SVP) yang memiliki otoritas menyetujui Stage 6 (`Supervisi`)**. Role `admin` (Admin Operasional) ditolak dengan HTTP `403 FORBIDDEN`.
- **Execution Status Rule**: Seluruh item berstatus **`NOT RUN`**.

---

## 1. Test Coverage Matrix (`Requirement → TS ID → TC ID → TD ID`)

| Requirement / Business Area | Test Scenario ID | Test Case ID(s) | Test Data ID(s) (`TD-*`) | Status Awal |
|---|---|---|---|---|
| `BR-AUTH-01/02` Autentikasi & Pencabutan Akun Nonaktif | `TS-AUTH-01`, `TS-AUTH-02` | `TC-AUTH-001`..`004` | `TD-USER-001`..`009` | `NOT RUN` |
| `BR-RBAC-01` & `BR-USER-01` Manajemen Role & Akun | `TS-USER-01`, `TS-USER-02` | `TC-USER-001`, `TC-USER-002` | `TD-USER-001`..`006` | `NOT RUN` |
| `BR-CUST-01/02` Pelanggan, Kendaraan, Nopol & Anti-IDOR | `TS-CUST-01`, `TS-CUST-02` | `TC-CUST-001`..`004` | `TD-CUST-001`..`007`, `TD-USER-006`..`007` | `NOT RUN` |
| `BR-WEB-01..07`, `PUB-02`, `OQ-08` Customer Web Optional Proof, Finance Verify & Idempotency | `TS-WEB-01`..`03` | `TC-WEB-001`..`006` | `TD-PAY-011`..`015`, `TD-ORDER-014`, `TD-DOC-005`, `TD-USER-001`..`004`, `006`, `007` | `NOT RUN` |
| `BR-ORD-01..03`, `FIN-E`, `OQ-04` Buat Order, Delivery Methods, Cancel & Archive | `TS-ORD-01`..`03` | `TC-ORD-001`..`004` | `TD-ORDER-001`..`003`, `008`..`010`, `TD-DOC-004`, `TD-USER-001`..`004` | `NOT RUN` |
| `BR-STG-01..03`, `BR-RBAC-02`, `BUG-02`, `OQ-02` Stage 1–8, Stage 6 SVP, Rollback, Dok & Revisi | `TS-STG-01`..`03` | `TC-STG-001`..`005` | `TD-ORDER-001`..`013`, `TD-USER-001`..`004` | `NOT RUN` |
| `BR-DOC-01..03`, `OQ-09` Validasi Biner, Security Upload, Ticket & Cross-Order | `TS-DOC-01`..`03` | `TC-DOC-001`..`005` | `TD-DOC-001`..`009`, `TD-USER-001`..`005`, `007` | `NOT RUN` |
| `BR-FIN-01..05` & `FIN-E` Status Tagihan, Verifikasi, VOID, Ledger, Saldo & Cashback | `TS-PAY-01`..`05` | `TC-PAY-001`..`007` | `TD-PAY-001`..`010`, `TD-DOC-003`, `TD-USER-001`..`003` | `NOT RUN` |
| `BR-MSG-01..03` & `BUG-01` Tugas Kurir, Pool Guard, Concurrency Race, Kendala & Reassign | `TS-MSG-01`..`03` | `TC-MSG-001`..`005` | `TD-MSG-001`..`008`, `TD-USER-001`..`005`, `008` | `NOT RUN` |
| `BR-REIMB-01/02` & `OQ-03` Siklus Reimbursement, Guard Pajak/Terminal & Partial Bound | `TS-REIMB-01`, `TS-REIMB-02` | `TC-REIMB-001`..`003` | `TD-MSG-009`..`010`, `TD-DOC-003`, `TD-PAY-009`, `TD-USER-003`..`004`, `008` | `NOT RUN` |
| `BR-MASTER-01` Layanan, Samsat & Metode Pembayaran Aktif/Nonaktif | `TS-MASTER-01` | `TC-MASTER-001` | `TD-CUST-003`, `TD-PAY-001`, `TD-USER-002`..`004`, `007` | `NOT RUN` |
| `BR-DATA-01` & `SAFE-OPDB-01` Integritas SQLite Lintas Tabel & OPDB Hash | `TS-DATA-01` | `TC-DATA-001`, `TC-DATA-002` | Seluruh `TD-*` + OPDB Baseline Hash | `NOT RUN` |
| `BD-RBAC-01` Audit Trail Immutability | `TS-AUDIT-01` | `TC-AUDIT-001` | `TD-USER-001`..`004` | `NOT RUN` |

---

## 2. Updated RBAC Test Matrix (Diselaraskan Kontrak Middleware & Default Permissions)

| Aksi / Endpoint | `administrator` (SVP) | `admin` (Admin Operasional — Default Perm) | `finance` | `messenger` | `customer` | `anonymous` | Sumber Kontrak & Catatan |
|---|---|---|---|---|---|---|---|
| `POST /api/orders` (`buat-order.manage`) | **Allow (`201 baru` / `200 replay idempoten`)** | **Allow (`201 baru` / `200 replay idempoten`)** | **Deny (`403`)** | **Deny (`403`)** | **Deny (`401`)** | **Deny (`401`)** | [orderRoutes.ts](../../server/src/routes/orderRoutes.ts#L105-L112), [orderController.ts](../../server/src/controllers/orderController.ts#L108) |
| Stage 6 `Supervisi` Approve/Advance | **Allow (`200`)** | **Deny (`403`)** | **Deny (`403`)** | **Deny (`403`)** | **Deny (`401`)** | **Deny (`401`)** | `requireStageAuthority` ([auth.ts](../../server/src/middleware/auth.ts#L372-L412)), eksklusif `administrator` (SVP) |
| `POST /api/orders/:orderNo/rollback` | **Allow (`200`)** | **Allow (`200`)** *(selain Stage 6)* | **Deny (`403`)** | **Deny (`403`)** | **Deny (`401`)** | **Deny (`401`)** | [auth.ts](../../server/src/middleware/auth.ts#L260-L277), [orderService.ts](../../server/src/services/orderService.ts#L2822-L2827) |
| Verify Payment (`POST /finance/invoices/:id/payments/:pid/verify` & `/orders/:no/verify-payment`) | **Allow (`200` teknis)** — **`OQ-08`** *(Cek BR)* | **Deny (`403` pada default `finance-tagihan.manage=false`)** — **`OQ-08`** *(Di-allow teknis bila izin dinamis ON)* | **Allow (`200`)** | **Deny (`403`)** | **Deny (`401`)** | **Deny (`401`)** | [financeRoutes.ts](../../server/src/routes/financeRoutes.ts#L109-L123), [orderRoutes.ts](../../server/src/routes/orderRoutes.ts#L189-L194), [defaultPermissions.ts](../../server/src/config/defaultPermissions.ts#L135), [invoicePaymentVerificationService.ts](../../server/src/services/invoicePaymentVerificationService.ts#L163) |
| `POST /api/finance/.../void` (Payment / Cashback / Reimb) | **Allow (`200`)** | **Deny (`403`)** | **Deny (`403`)** | **Deny (`403`)** | **Deny (`401`)** | **Deny (`401`)** | [financeRoutes.ts](../../server/src/routes/financeRoutes.ts#L158-L173), [messengerRoutes.ts](../../server/src/routes/messengerRoutes.ts#L116-L122) |
| `PUT /api/permissions/:role` & `/reset` | **Allow (`200`)** | **Deny (`403`)** | **Deny (`403`)** | **Deny (`403`)** | **Deny (`401`)** | **Deny (`401`)** | [permissionRoutes.ts](../../server/src/routes/permissionRoutes.ts#L20-L23) |
| `GET /api/users` & `PATCH /users/customers/:id/status` | **Allow (`200`)** | **Deny (`403` pada default `manajemen-pengguna=false`)** | **Deny (`403`)** | **Deny (`403`)** | **Deny (`401`)** | **Deny (`401`)** | [userRoutes.ts](../../server/src/routes/userRoutes.ts#L26-L50), [defaultPermissions.ts](../../server/src/config/defaultPermissions.ts#L150) |
| `POST /api/orders/:no/tasks/:type/reassign` | **Allow (`200`)** | **Allow (`200`)** | **Deny (`403`)** | **Deny (`403`)** | **Deny (`401`)** | **Deny (`401`)** | [orderRoutes.ts](../../server/src/routes/orderRoutes.ts#L247-L252) |
| `PATCH /api/messenger/reimbursements/:id/review` | **Allow (`200`)** | **Allow (`200`)** | **Allow (`200`)** | **Deny (`403`)** | **Deny (`401`)** | **Deny (`401`)** | [messengerRoutes.ts](../../server/src/routes/messengerRoutes.ts#L98-L104) |
| `PUT /api/services/:id` (Master Layanan) | **Allow (`200`)** | **Allow (`200`)** | **Deny (`403`)** | **Deny (`403`)** | **Deny (`401`)** | **Deny (`401`)** | [serviceRoutes.ts](../../server/src/routes/serviceRoutes.ts#L17-L22) |
| `POST /api/documents/:id/ticket` (Order bukan tugasnya) | **Allow (`201`)** | **Allow (order `201`)** | **Allow (`201`)** | **Deny (`403`)** | **Deny (`401`)** | **Deny (`401`)** | [documentController.ts](../../server/src/controllers/documentController.ts#L75-L146) |
| `DELETE /api/v1/public/customer/vehicles/:id` | N/A | N/A | N/A | N/A | **Own `200` / Other `403`** | **Deny (`401`)** | [publicController.ts](../../server/src/controllers/publicController.ts#L2746-L2766) |
| `GET /api/audit-logs` & `DELETE /clear` | **View `200` / Del `405`** | **View `200` / Del `405`** | **View `403`** | **View `403`** | **Deny (`401`)** | **Deny (`401`)** | [auditRoutes.ts](../../server/src/routes/auditRoutes.ts#L13-L56) |

---

## 3. Negative & Boundary Test Matrix

| Kategori Uji Negatif / Batas | Test Case ID | Input / Kondisi Uji | Kontrak Error / HTTP Eksak | Klasifikasi |
|---|---|---|---|---|
| Anonymous & Token Korup | `TC-AUTH-002`, `TC-DOC-004` | Tanpa Bearer token / token korup / preview tanpa ticket | `401 UNAUTHENTICATED` | Verified Technical Contract |
| Akun Nonaktif (Staf & Customer) | `TC-AUTH-003`, `TC-AUTH-004`, `TC-REIMB-002` | Staf `Nonaktif`, customer `NONAKTIF` | `401 ACCOUNT_INACTIVE` / `403 ACCOUNT_INACTIVE` / `403 EMPLOYEE_INACTIVE` | Verified Technical Contract |
| Empty Vehicle & Invalid Nopol (Public API) | `TC-CUST-002` | 0 kendaraan; nopol `""`, `"1234 ABC"`, `"B ABC DEF"`, `>4 digit` | Empty `[]`; Public API `400 VALIDATION_ERROR` *(Internal: `OQ-09`)* | Verified Technical Contract |
| Duplikasi Email & Nopol Antar-Customer | `TC-CUST-003` | Email terpakai; klaim nopol milik `CUST-0001` | `409 DUPLICATE_EMAIL`; `409 VEHICLE_EXISTS` | Verified Technical Contract |
| Cross-Customer IDOR Kendaraan | `TC-CUST-004` | `CUST-0002` delete `VEH-001` milik `CUST-0001` | `403 FORBIDDEN` | Verified Technical Contract |
| Customer Web Nominal Tanpa Bukti & Flag Tampering | `TC-WEB-002`, `TC-WEB-003` | Nominal tanpa bukti; client kirim `isPaymentVerified: true` | Order sukses (`MENUNGGU_BUKTI` / `MENUNGGU_VERIFIKASI`); `0` Kas Kantor | Confirmed Business Rule |
| Idempotency Reuse Beda Parameter | `TC-WEB-005`, `TC-PAY-004` | Replay key sama dengan payload berbeda | Order/Web: `422 IDEMPOTENCY_CONFLICT`; Finance Pay: `409 IDEMPOTENCY_CONFLICT` | Verified Technical Contract |
| Public Tracking Anti-Enumeration | `TC-WEB-006` | `orderNo` tanpa `nopol` vs `nopol` salah | Tanpa `nopol`: `400 VALIDATION_ERROR`; Salah `nopol`: `404 ORDER_NOT_FOUND` | Verified Technical Contract |
| Order Batal/Arsip, Backward Advance, Non-SVP Stage 6 | `TC-ORD-003`, `TC-ORD-004`, `TC-STG-002`, `TC-STG-003` | Mutasi order batal/arsip; mundur lewat `/advance`; `admin` di Stage 6 | `400 ORDER_CANCELLED` / `ORDER_ARCHIVED` / `INVALID_ROLLBACK`; Stage 6 `admin`: `403 FORBIDDEN` | Verified Technical Contract |
| Batas File & Keamanan Biner Upload | `TC-DOC-001`..`003` | `>5MB` (`/documents/upload`), `.exe/.php/.js`, `*.php.jpg`, `.zip`/`.svg`, `MZ` di `.pdf`, polyglot, truncated | `400 FILE_TOO_LARGE`, `DISALLOWED_FILE_EXTENSION`, `SUSPICIOUS_DOUBLE_EXTENSION`, `INVALID_FILE_SIGNATURE`, `MALICIOUS_PDF_CONTENT`, `TRUNCATED_PDF`, `CORRUPTED_PDF` *(Public size wrapper: `OQ-09`)* | Verified Technical Contract |
| Cross-Order Invoice Link | `TC-DOC-005` | Link `DOC-STG-BUKTI-02` (`INV-1126-002`) ke `ORD-1126-008` | `400 INVOICE_ORDER_MISMATCH` | Verified Technical Contract |
| Verify VOID & Saldo Negatif Kas | `TC-PAY-003`, `TC-PAY-005` | Verify `VOID`; kredit/pengeluaran melebihi saldo / negatif | `400 PAYMENT_VOIDED` / `INSUFFICIENT_OFFICE_BALANCE` / `INVALID_TRANSACTION_AMOUNTS` | Verified Technical Contract |
| Pool Guard, Completed Task & Dual-Courier Race | `TC-MSG-002`..`004` | Eksekusi pool tanpa `accept`; 2 kurir race; `accept` `SELESAI` | Pool: `403 FORBIDDEN`; Race kalah: `409 TASK_ALREADY_ACCEPTED`; Selesai: `400 TASK_ALREADY_COMPLETED` | Verified Technical Contract |
| Kendala Free-Text & Reassign Invalid Target | `TC-MSG-004`, `TC-MSG-005` | `catatanKendala` isi bebas; reassign ke `EMP-0003` / nonaktif | `400` / `400 INVALID_COURIER` | Verified Technical Contract |
| Reimbursement Pajak, Terminal & Nominal Bound | `TC-REIMB-002`, `TC-REIMB-003` | Approve kategori pajak, ubah `Dibayar`/`Ditolak`, `approvedAmount > amount` / `<= 0` | `400 FORBIDDEN_REIMBURSEMENT_CATEGORY`, `INVALID_STATE`, `ALREADY_REJECTED`, `INVALID_APPROVED_AMOUNT` *(Parsial: `OQ-03`)* | Verified Technical Contract + `OQ-03` |
| Clear / Delete Audit Log | `TC-AUDIT-001` | `DELETE /api/audit-logs`, `POST/DELETE /clear` oleh `administrator` (SVP) | `405 AUDIT_LOG_IMMUTABLE` | Verified Technical Contract |

---

## 4. Integration Test Matrix

| Alur Integrasi Lintas Modul | Modul Terlibat | Test Case ID | Titik Verifikasi Sinkronisasi |
|---|---|---|---|
| Customer Web → Document → Invoice → Finance Verify → Kas Kantor | Public API ↔ Document Storage ↔ Order ↔ Finance Ledger | `TC-WEB-001`..`005`, `TC-DATA-001` | File bukti tertaut ke `documents`; status pending = `0` Kas Kantor; verifikasi Finance menghasilkan `TERVERIFIKASI` + tepat `1` Debit `kas_kantor` |
| Buat Order Internal → Initial Payment → Data Penjualan UI | Buat Order ↔ Finance Invoice ↔ Kas Kantor ↔ Data Penjualan | `TC-ORD-001`, `TC-PAY-001` | Auto-verification initial payment sah tanpa badge kontradiktif `Lunas` + `Menunggu Verifikasi` |
| Permission Mutation → `/permissions/reset` → Baseline Diff | Access Management ↔ Role Permissions SQLite | `TC-USER-001` | Snapshot DB/JSON sebelum tes harus **100% identik** setelah reset sebelum Wave berikutnya jalan |
| Stage 6 (`administrator` SVP) / Rollback → Approval Flags & Histori | Order Tracking ↔ Document Approval ↔ Status History | `TC-STG-002`, `TC-STG-003` | Stage 6 hanya lolos via `administrator` (SVP); rollback mencabut flag approval & mencatat `order_status_history` |
| Document Re-Link → Order Approval Invalidation | Document Management ↔ Order Tracking | `TC-DOC-005` | Re-link dokumen non-invoice mencabut `stage5Verified`/`stage6Approved` di order asal |
| Cost Revision Approval → Biaya Aktual & Invoice | Cost Revisions ↔ Order Stage 5 ↔ Finance Invoice | `TC-STG-005` | Approval `REV-DEMO-006` sinkron ke `approved_price`, Biaya Aktual UI, dan tagihan |
| Internal Transfer ↔ Kas Kantor ↔ Kas Messenger ↔ Reimbursement | Finance Ledger ↔ Internal Transfers ↔ Messenger | `TC-PAY-006`, `TC-REIMB-001` | Transfer memutasi kedua buku kas seimbang; pencairan reimbursement memotong `kas_messenger` |
| Overpaid Invoice → Cashback Payout → Kas Kantor Credit | Finance Tagihan ↔ Cashback Pending ↔ Kas Kantor | `TC-PAY-007` | Pencairan 1x mencatat Kredit di `kas_kantor` & histori cashback, menolak payout kedua |

---

## 5. PASS/FAIL Acceptance Criteria

**Aturan Wajib**: Test Case berstatus **`PASS` HANYA JIKA 100% seluruh assertion berlaku terpenuhi**. Tidak diizinkan memberi `PASS` jika HTTP `200` berhasil tetapi assertion DB/file/UI gagal atau hanya sebagian assertion yang dicek. Jika blocker konfirmasi bisnis berlaku (`OQ-02`, `OQ-03`, `OQ-08`), aspek tersebut ditandai `BLOCKED / PENDING BUSINESS CONFIRMATION`.

| Kategori TC | Assertion Wajib `PASS` | Kondisi Wajib `FAIL` / `STOP` |
|---|---|---|
| **Global / Security / RBAC** | 1) HTTP status & `error.code` tepat.<br>2) Aksi negatif menghasilkan **0 DML** pada tabel terkait.<br>3) Tidak ada kebocoran password/hash/secret/stack trace. | Salah HTTP/error code, terjadi kebocoran data/mutasi saat ditolak, atau `admin` berhasil melewati Stage 6 (`Supervisi`). |
| **Permission Baseline (`TC-USER-001`)** | 1) Snapshot baseline `GET /api/permissions` dicatat sebelum mutasi.<br>2) Perubahan sementara terbukti aktif.<br>3) `POST /api/permissions/reset` dipanggil.<br>4) **Deep-diff seluruh key module & stage semua role** pasca-reset = **0 perbedaan**. | HTTP `200` saja **tidak cukup**. Jika ada selisih sekecil apa pun pasca-reset → **`TC-USER-001` FAIL dan eksekusi Wave selanjutnya WAJIB DIHENTIKAN** hingga baseline dipulihkan. |
| **Finance / Payment** | Ke-6 assertion harus serentak cocok:<br>1) `invoice_payments.status_verifikasi` + `is_void`.<br>2) `finance_invoices.status`, `total_tagihan`, terbayar, sisa.<br>3) `kas_kantor` / `kas_messenger` (0 baris sebelum verify; 1 baris sesudah verify/cair; saldo `>= 0`).<br>4) `0` duplikasi di retry idempoten.<br>5) Proyeksi `orders.data_json.payment` sinkron.<br>6) UI `Data Penjualan`/`Tagihan` konsisten tanpa kontradiksi badge. | Terdapat false `Lunas`, ada Debit Kas Kantor sebelum verifikasi Finance, ada duplikat transaksi, atau badge `Menunggu Verifikasi` muncul pada payment terverifikasi. |
| **Document Management** | Ke-5 assertion harus terpenuhi:<br>1) Metadata `documents` (`sha256`, `mime_type`, `is_active`).<br>2) Relasi `order_no` & `invoice_id` valid tanpa konflik.<br>3) File fisik di `%TEMP%\sun89_manual_staging\uploads` ada untuk upload valid & **0 sisa file** untuk upload ditolak/retry.<br>4) File validasi biner menolak semua spesimen terlarang.<br>5) Otorisasi access ticket & preview menegakkan isolation per-kurir/role. | File korup/executable tersimpan, file yatim tertinggal di disk pasca-reject/retry, atau kurir non-pemilik tugas bisa preview dokumen. |
| **Order Workflow** | Ke-4 assertion harus terpenuhi:<br>1) `current_step` & `current_stage_name` tepat.<br>2) Flags `stage1Verified`, `stage5Verified`, `stage6Approved`, `approvedBySpv`, `documentsVerified` tepat (aktif saat approve; `false` saat rollback melewati batas).<br>3) Baris baru tercatat di `order_status_history` dengan actor employee kanonikal.<br>4) Role & state authority (`administrator` (SVP) Stage 6; guard batal/arsip) ditegakkan penuh. | Flag approval tidak tercabut saat rollback, role non-`administrator` lolos Stage 6, atau `order_status_history` kosong. |
