# 19 — Alur Lintas Peran & Penanganan Exception (*Cross-Role & Exception Workflow*)

> **Basis Bukti:** Sintesis terverifikasi dari seluruh inspeksi statis Phase C pada Frontend (`App.tsx`, `BuatOrder.tsx`, `OrderTracking.tsx`, `MessengerTask.tsx`, `MessengerWorkspace.tsx`, `FinanceContent.tsx`, `AccessManagement.tsx`, `MasterDataContent.tsx`, `src/app/utils/actionErrorClassifier.ts`, `src/domain/finance/payoutIntentManager.ts`) dan Backend (`middleware/auth.ts`, `middleware/errorHandler.ts`, `middleware/rateLimiter.ts`, `middleware/validation.ts`, `orderService.ts`, `orderCorrectionService.ts`, `messengerService.ts`, `financeService.ts`, `invoicePaymentVerificationService.ts`, `permanentDeleteService.ts`, `permanentErasureService.ts`, `publicController.ts`).

---

## 1. Peta Handoff Lintas Peran (*Cross-Role Handoffs*)

Daftar berikut hanya mencatat *handoff* yang **terbukti secara langsung pada rute, service, dan struktur state aplikasi**:

### H1 — Pelanggan Publik (`CUSTOMER_WEB`) → Admin / SVP
- **Trigger & Sumber:** `POST /api/v1/public/orders` (`publicController.ts:330–878`).
- **Tujuan & Aktor Penerima:** Masuk ke modul `Order Tracking` (`orders` Stage 1 `Verifikasi` atau Stage 3 jika `Datang Langsung`) serta `Finance` (`finance_invoices`), ditangani oleh **`admin` / `administrator`**.
- **Data Ditransfer:** Identitas pelanggan (`customer_id`), kendaraan (`vehicle_id`), `serviceRequirementsSnapshot`, kalkulasi harga sisi server (`calculatePublicOrderPricing`), serta lampiran `documents` yang ditautkan ke `order_no`.
- **Kriteria Selesai / Exception:** Order tampil di antrean Verifikasi Admin; kegagalan tulis order memicu kompensasi `softDelete` atas dokumen yang terlanjur terunggah.

### H2 — Admin / SVP → Messenger (Penugasan & Open Pool)
- **Trigger & Sumber:** Pengisian kurir di `BuatOrder.tsx`, `OrderTracking.tsx`, atau aksi *Assign* / *Reassign* di `MessengerTask.tsx` (`POST /api/orders/:orderNo/tasks/:taskType/reassign`).
- **Tujuan & Aktor Penerima:** Masuk ke `MessengerWorkspace` (`GET /api/messenger/my-tasks` pada tab `daftar-tugas`), diterima oleh **`messenger`** (baik penugasan langsung `PENDING` maupun kolam terbuka tanpa kurir).
- **Data Ditransfer:** Tugas turunan `orders.data_json` (`Jemput Dokumen`, `Proses Samsat`, `Jemput Hasil Samsat`, atau `Pengantaran Dokumen`) dengan **`biayaJasa` & `finalBiayaJasa` di-strip menjadi `0`** sebelum dikirim ke kurir (`messengerService.ts:1241–1247`).
- **Exception:** Klaim bersamaan memicu `409 TASK_ALREADY_ACCEPTED`; kurir tanpa `employeeId` kanonikal diblokir (`403`).

### H3 — Messenger → Admin / SVP (Hasil Lapangan, Release, Kendala & Revisi Biaya)
- **Trigger & Sumber:** Aksi di `MessengerWorkspace`: `pickup/complete`, `samsat/complete`, `samsat-pickup/complete`, `delivery/complete`, `*/release`, `samsat-pickup/kendala`, atau perubahan harga komponen Samsat (`PUT /api/orders/:orderNo`).
- **Tujuan & Aktor Penerima:** `OrderTracking.tsx` & `MessengerTask.tsx` dikelola **`admin` / `administrator`**.
- **Perubahan State Kunci:**
  - Penyelesaian tugas kurir **tidak otomatis** memajukan Stage 2→3, 4→5, atau 7→8; Admin wajib menekan *Lanjut* (`POST /advance`).
  - Laporan `Kendala` mengunci `samsatPickupStatus = "Terkendala"` hingga **`admin`/`administrator`** mengeksekusi `POST /samsat-pickup/recover`.
  - Perubahan harga komponen oleh kurir tercatat sebagai revisi `sourceLayer: "MESSENGER"` (`approvalStatus: "MENUNGGU_PERSETUJUAN"`) di `order_cost_revisions`.

### H4 — Admin → SVP (`administrator`) → Admin (Stage 5 ↔ Stage 6 Supervisi)
- **Trigger & Sumber:** `admin` menyelesaikan Stage 5 via `POST /:orderNo/approve-documents` (`stage: 5`) + `POST /:orderNo/verify-cost`, lalu memanggil `POST /:orderNo/advance` ke Stage 6 (`isValidStage5ToSupervisiSubmission`, `auth.ts:399–400`).
- **Aktor Penerima & Otorisasi Keras:** Masuk antrean **`administrator` (SVP)** di Stage 6 (`Supervisi`). `admin` diblokir (`403`) di dalam Stage 6 maupun saat mencoba rollback melewati Stage 6 (`auth.ts:325–412`).
- **Handoff Balik SVP:**
  - **Disetujui (`approve-documents(6)` + `advance` Stage 6→7):** Menyetujui seluruh revisi biaya `order_cost_revisions` menjadi `DISETUJUI`, membuka kelayakan pembayaran invoice (`assertOrderPaymentEligible`), dan meneruskan order ke Stage 7 (`Pengantaran`) untuk dikelola Admin/Kurir.
  - **Ditolak / Rollback (`rollbackOrder` ke Stage `<= 4`):** SVP mengembalikan order ke Stage 4/5, menaikkan `samsatCycle++`, dan mengunci tugas lama `Jemput Hasil Samsat` menjadi `SUPERSEDED`.

### H5 — Order (Admin / SVP) ↔ Finance (Invoice, Verifikasi Biaya, Pembayaran & Refund)
- **Order → Finance:**
  1. Pembuatan order (`POST /api/orders`) langsung membentuk `finance_invoices` (`UNPAID` / `PENDING_VERIFICATION` jika `PARTIAL_ESTIMATE`).
  2. Stage 5 `verifyOrderCost` mengunci biaya final (`costVerificationStatus = "VERIFIED"`, `isDraftEstimate = false`).
  3. `cancelOrder` untuk order yang sudah memiliki `paidAmount > 0` otomatis mengalihkan tagihan menjadi `OVERPAID` + `refundStatus = "PENDING"` untuk ditindaklanjuti Finance pada antrean *Cashback / Refund*.
- **Finance / Admin → Order:**
  - `POST /api/orders/:orderNo/verify-payment` (`admin`, `finance`, `administrator`), `POST /api/finance/invoices/:id/pay` (`finance`, `administrator`), `cashback-payout`, dan `voidInvoicePayment` menyinkronkan `orders.data_json.payment`. *(Catatan: jalur ketat `verifyInvoicePaymentAtomic` pada `/api/finance/invoices/:id/payments/:paymentId/verify` belum dipakai UI dan tidak memutasi `orders.data_json`).*

### H6 — Messenger → Admin / Finance → SVP (Reimbursement & Kas Messenger)
- **Trigger:** Kurir (`messenger`) mengajukan klaim non-pajak via `POST /api/messenger/reimbursements` (`"Diajukan"`).
- **Handoff Review & Pencairan:** **`admin`, `finance`, atau `administrator`** meninjau (`PATCH /review` → `"Disetujui"`/`"Ditolak"`) dan mencairkan dana (`POST /pay` → `"Dibayar"`), yang menulis Kredit secara eksklusif ke **`kas_messenger`** (`payment_method_id = NULL`, tanpa menyentuh `kas_kantor`).
- **Eskalasi Void:** Hanya **`administrator` (SVP)** yang dapat membatalkan pencairan via `POST /reimbursements/:id/void`.

### H7 — Finance / Admin → SVP (`administrator`) (Eskalasi Aksi Destruktif & Sistem)
- Tindakan berikut membutuhkan eskalasi penuh ke **`administrator` (SVP)**:
  - **Void Pembayaran & Void Cashback** (`financeRoutes.ts:155–170`),
  - **Permanent Delete** entri `kas_kantor` / `kas_messenger` / `pengeluaran` / reimbursement (`permanentDeleteService.ts`),
  - **Permanent Erasure** akun karyawan/pengguna (`permanentErasureService.ts`),
  - **Ubah Matriks RBAC** (`PUT /api/permissions/:role`), dan
  - **Ubah Pengaturan / Uji SMTP / Baca Log Email** (`notificationRoutes.ts`).

> **Clarification — Handoff yang TIDAK Ada:** Tidak terdapat handoff transfer dana langsung antar kas (`POST /api/finance/transfer/*` mengembalikan `410 TRANSFERS_DISABLED`) maupun mekanisme delegasi balik terpisah dari SVP selain rollback order.

---

## 2. Diagram Handoff Lintas Peran (Mermaid)

```mermaid
sequenceDiagram
    actor Cust as Pelanggan Web
    actor Adm as Admin
    actor Msg as Messenger
    actor Fin as Finance
    actor Svp as SVP (administrator)

    Cust->>Adm: POST /api/v1/public/orders (Stage 1 / 3 + Invoice)
    Adm->>Fin: Auto-create Invoice (UNPAID / PENDING_VERIFICATION)
    Adm->>Msg: Assign / Pool Stage 2 (Jemput Dokumen)
    Msg-->>Adm: pickup/complete -> Admin advance Stage 3 -> 4
    Adm->>Msg: Assign / Pool Stage 4 (Proses Samsat)
    Msg->>Adm: samsat/complete -> Jemput Hasil Samsat (+ Cost Revisions)
    Msg-->>Adm: samsat-pickup/complete (atau Kendala -> Admin /recover)
    Adm->>Svp: Stage 5 verify-cost + approve-documents(5) -> Advance Stage 6
    alt Disetujui SVP
        Svp->>Adm: approve-documents(6) + DISETUJUI revisions -> Advance Stage 7
        Svp->>Fin: Unlock kelayakan pembayaran penuh (assertOrderPaymentEligible)
    else Rollback SVP
        Svp-->>Adm: Rollback Stage <=4 (samsatCycle++ & SUPERSEDED tugas lama)
    end
    Adm->>Msg: Assign / Pool Stage 7 (Pengantaran Dokumen)
    Msg-->>Adm: delivery/complete -> Admin advance Stage 8 -> Archive
    Fin->>Adm: Bayar / Verifikasi Invoice -> Sync orders.data_json.payment
    Msg->>Fin: Ajukan Reimbursement -> Review & Bayar via kas_messenger
    Fin->>Svp: Eskalasi bila butuh Void Payment/Cashback/Reimb atau Permanent Delete
```

---

## 3. Peta Global Penanganan Exception & Jalur Alternatif (*Exception Flows*)

| Kategori Exception | Contoh Kondisi & Kode Error | Mekanisme Penanganan Sistem | Evidence |
|---|---|---|---|
| **Validasi Input & Integritas File** | NIK != 16 digit (`INVALID_NIK`), alias bentrok (`CONFLICTING_ALIASES`), ekstensi berbahaya (`DISALLOWED_FILE_EXTENSION`), melebihi ukuran (`FILE_TOO_LARGE`), `totalBiaya <= 0` (`INVALID_PRICING`), catatan bebas kurir (`MESSENGER_NOTES_NOT_ALLOWED`), status `WAITING` tanpa `waitingReason` (`VALIDATION_ERROR`). | Ditolak di middleware/service (`400 Bad Request`). Catatan: anomali tax-floor (`totalBiaya < pkb * 0.9`) hanya berupa *warning* non-blocking di backend (`pricingSanityCheck.ts`). | `validation.ts`, `documentRoutes.ts`, `orderController.ts`, `pricingSanityCheck.ts` |
| **Otorisasi & Proteksi Field** | Token expired/akun nonaktif (`401 ACCOUNT_INACTIVE` / `REVOKED_IDENTITY`), pelanggaran stage/SVP (`403 FORBIDDEN`), manipulasi field terlarang (`403 PROTECTED_FIELD_VIOLATION`), akses tugas/kas kurir lain (`403 FORBIDDEN_TASK_ACCESS` / `FORBIDDEN_COURIER_ACCESS`). | Request ditolak; jika HTTP `401`, API provider memicu event `'sun89_auth_unauthorized'` untuk logout otomatis. | `auth.ts`, `aliasNormalizer.ts`, `messengerController.ts`, `financeService.ts` |
| **Duplikasi, Konkurensi & Idempotensi** | Payload berbeda pada `X-Idempotency-Key` sama (`422` / `409 IDEMPOTENCY_CONFLICT`), pemilik key beda (`403`), OCC versi payout/RBAC tidak cocok (`409 CONCURRENT_MODIFICATION` / `CONCURRENCY_CONFLICT`), double-accept tugas (`409 TASK_ALREADY_ACCEPTED`), rekening/komponen/Tunai ganda (`409`). | Replay respons aman untuk request identik; tolak payload bertabrakan. `BuatOrder` melakukan rollback memori (*anti-ghost*) jika `POST /orders` gagal. `payoutIntentManager` mempertahankan UUID lintas timeout/reload via status `UNKNOWN_OUTCOME`. | `orderService.ts`, `financeService.ts`, `permissionController.ts`, `payoutIntentManager.ts`, `apiOrderProvider.ts` |
| **Pelanggaran Siklus & Saldo** | Advance tanpa prasyarat (`400 PREREQUISITE_NOT_MET`, `SAMSAT_COMPONENTS_INCOMPLETE`, `SUPERVISI_NOT_APPROVED`), tugas siklus lama (`400 TASK_SUPERSEDED`), tugas `Terkendala`, hapus yang membuat saldo kas negatif (`409 NEGATIVE_BALANCE_VIOLATION`), hapus permanen dengan tanggungan aktif (`422 ERASURE_BLOCKED`). | Transaksi dibatalkan (`ROLLBACK` atomik di `runInTransaction`), menjaga konsistensi kas, order, dan FK. | `orderService.ts`, `cashLedgerCalculationService.ts`, `permanentDeleteService.ts`, `permanentErasureService.ts` |
| **Immutability & Fitur Dinonaktifkan** | Upaya hapus audit log (`DELETE /api/audit-logs`, `POST /clear`) atau transfer antar kas (`/api/finance/transfer/*`). | Ditolak deterministik dengan **`405 AUDIT_LOG_IMMUTABLE`** dan **`410 TRANSFERS_DISABLED`**. | `auditRoutes.ts:29–56`, `financeService.ts:3113–3125` |
| **Rate Limit, Timeout, & Sanitasi Error** | Burst API/login/upload (`429 TOO_MANY_REQUESTS`), timeout fetch klien 15s (`408 TIMEOUT`), offline (`0 NETWORK_ERROR`), DB terkunci (`503 SERVICE_UNAVAILABLE`), error tak terduga (`500 INTERNAL_SERVER_ERROR`). | `errorHandler.ts` menyamarkan error 500+, pesan SQLite, & path sistem di produksi. Di klien, `actionErrorClassifier.ts` mensanitasi token Bearer, JWT, path Windows/Unix, dan SQLite error sebelum tampil ke pengguna. | `rateLimiter.ts`, `errorHandler.ts`, `actionErrorClassifier.ts` |

### 3.1 Alur Penanganan Intent & Retry Payout (Exception Recovery Klien)

```mermaid
flowchart TD
    DRAFT["payoutIntentManager: DRAFT (UUID dibuat + Web Lock)"] -->|"POST /cashback-payout (X-Idempotency-Key + expectedVersion)"| INF["IN_FLIGHT"]
    INF -->|"HTTP 200/201"| OK["DEFINITIVE_SUCCESS"]
    INF -->|"400 / 403 / 404 / 422 / 409 OCC (bukan idempotency)"| FAIL["DEFINITIVE_FAILED"]
    INF -->|"Timeout / 5xx / Network Drop"| UNK["UNKNOWN_OUTCOME (UUID tetap tersimpan di localStorage)"]
    UNK -->|"Retry oleh Operator"| RETRY["Kirim ulang X-Idempotency-Key sama -> Server Replay / Eksekusi Tunggal"]
    UNK -->|"Refresh & Rekonsiliasi 7 Atribut Server"| REC["reconcileWithInvoice() -> Sinkronkan Success/Pending"]
```

---

## 4. Ringkasan Evidence & Kepercayaan

- **Status Keseluruhan:** **Confirmed** — seluruh jalur *handoff* antarperan, pembatasan akses di setiap gerbang, dan jalur *exception* dari validasi input hingga transaksi database serta sanitasi klien ditelusuri langsung pada kode sumber.
- **Catatan Khusus UX Error Handling:** Berbeda dengan modul `Order` dan `Finance` yang mengimplementasikan pembatalan optimistis (*anti-ghost*) dan klasifikasi error penuh, beberapa aksi pada `MasterDataContent.tsx` (`addKaryawan`, `updateKaryawan`), `ManajemenPengguna.tsx` (`activate`/`deactivate`), dan `Profile.tsx` (`handleSave`) masih memakai pola *fire-and-forget* yang menampilkan `toast.success` tanpa menunggu error dari backend.
