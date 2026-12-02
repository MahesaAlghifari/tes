# QA Test Scenario Catalogue v1.1 — Sun89 Biro Jasa

- **Document Version**: `1.1` (Finalized for QA Approval Review — 2026-11-25)
- **Project**: Sun89 Biro Jasa Management System (`sun89-birojasa-be`)
- **Baseline**: Branch `main`, HEAD `96410d1dda08477b4080bdbb9d8ffc2affd80b67` (+ `4` protected uncommitted local files)
- **Stage 6 Terminology Standard**: Berdasarkan kontrak teknis ([auth.ts](../../server/src/middleware/auth.ts#L372-L412) dan [defaultPermissions.ts](../../server/src/config/defaultPermissions.ts#L170)), **Stage 6 (`Supervisi`) hanya boleh disetujui oleh role `administrator` (SVP)**. Role `admin` (Admin Operasional) tidak memiliki kewenangan Stage 6.
- **Execution Status Rule**: Seluruh Test Scenario dan Test Case masih berstatus **`NOT RUN`**. Belum ada eksekusi pengujian.

---

## 1. Ringkasan Modul Cakupan (`13` Modul In-Scope)

| Prefix TS ID | Module | Jumlah Scenario |
|---|---|---:|
| `TS-AUTH` | Authentication & Authorization | 2 |
| `TS-USER` | User & Role Management | 2 |
| `TS-CUST` | Customer & Vehicle | 2 |
| `TS-WEB` | Customer Web | 3 |
| `TS-ORD` | Order Management | 3 |
| `TS-STG` | Order Tracking Stage 1–8 | 3 |
| `TS-DOC` | Document Management | 3 |
| `TS-PAY` | Payment & Finance | 5 |
| `TS-MSG` | Messenger & Task Management | 3 |
| `TS-REIMB` | Reimbursement | 2 |
| `TS-MASTER` | Master Data | 1 |
| `TS-DATA` | Data Integrity | 1 |
| `TS-AUDIT` | Audit Log | 1 |
| **Total** | **13 Modul** | **31 Scenario** |

---

## 2. Catalogue of Test Scenarios (`31` Scenarios)

### Module 1: Authentication & Authorization (`TS-AUTH`)

| Test Scenario ID | Module | Scenario Title | Objective | Requirement / Business Rule Ref | Test Data ID (`TD-*`) | User Role / Actor | Preconditions | Test Type | Priority | Expected Result Summary |
|---|---|---|---|---|---|---|---|---|---|---|
| `TS-AUTH-01` | Authentication & Authorization | Valid Multi-Role Staff & Customer Login | Memverifikasi login akun staf internal dan Customer Portal mengembalikan token valid serta klaim role/employeeId kanonikal dari DB | `BR-AUTH-01` | `TD-USER-001`..`006` | `administrator` (SVP), `admin`, `finance`, `messenger`, `customer` | Staging `:3100/:3101` aktif pasca `staging:reset`; akun aktif tersedia | Positive | `P1` | Login sukses HTTP `200`; `/api/auth/me` & `/api/v1/public/customer/me` mengembalikan profil sinkron dengan DB |
| `TS-AUTH-02` | Authentication & Authorization | Unauthorized Access & Inactive Account Blocking | Memverifikasi penolakan request anonim/token korup serta pencabutan sesi real-time akun staf/customer nonaktif | `BR-AUTH-02` | `TD-USER-007`..`009` | `anonymous`, `inactive staff`, `inactive customer` | Akun nonaktif `TD-USER-008/009` disiapkan saat Wave 5 | Negative, RBAC | `P1` | Anonim/token salah ditolak `401 UNAUTHENTICATED`; staf nonaktif `401 ACCOUNT_INACTIVE`; customer nonaktif `403 ACCOUNT_INACTIVE` |

### Module 2: User & Role Management (`TS-USER`)

| Test Scenario ID | Module | Scenario Title | Objective | Requirement / Business Rule Ref | Test Data ID (`TD-*`) | User Role / Actor | Preconditions | Test Type | Priority | Expected Result Summary |
|---|---|---|---|---|---|---|---|---|---|---|
| `TS-USER-01` | User & Role Management | Dynamic Role Permission Mutation & Baseline Restoration | Memastikan hanya role `administrator` (SVP) yang dapat mengubah serta me-reset matriks `role_permissions`, dan state reset pulih 100% identik dengan baseline awal | `BR-RBAC-01` | `TD-USER-001`..`004` | `administrator` (SVP), `admin`, `finance`, `messenger` | Matriks `role_permissions` awal tercatat di staging | RBAC, Negative | `P1` | Non-`administrator` ditolak `403 FORBIDDEN`; `administrator` sukses mutasi sementara dan `POST /api/permissions/reset` memulihkan matriks 100% tanpa diff |
| `TS-USER-02` | User & Role Management | Staff & Customer Account Status Management RBAC | Memverifikasi kontrol akses `GET /api/users` dan `PATCH /api/users/customers/:customerId/status` sesuai kontrak `manajemen-pengguna` | `BR-USER-01` | `TD-USER-001`..`004`, `TD-USER-006` | `administrator` (SVP), `admin`, `finance`, `messenger` | Konfigurasi permission default aktif (`admin.manajemen-pengguna = false`) | Positive, RBAC, Negative | `P2` | `administrator` (SVP) lolos `200`; `admin` (default perm `false`), `finance`, dan `messenger` ditolak `403 FORBIDDEN` |

### Module 3: Customer & Vehicle (`TS-CUST`)

| Test Scenario ID | Module | Scenario Title | Objective | Requirement / Business Rule Ref | Test Data ID (`TD-*`) | User Role / Actor | Preconditions | Test Type | Priority | Expected Result Summary |
|---|---|---|---|---|---|---|---|---|---|---|
| `TS-CUST-01` | Customer & Vehicle | Customer Entities (`PERORANGAN`/`PT`), `R2`/`R4` & Nopol Normalization | Memastikan pengelolaan data perorangan/PT, multi-kendaraan (`R2`/`R4`), serta normalisasi spasi dan huruf kapital pencarian nopol | `BR-CUST-01` | `TD-CUST-001`..`004`, `TD-USER-006`, `007` | `customer`, `anonymous` | `CUST-0001..006` & `VEH-001..016` tersedia | Positive, Integration | `P2` | Daftar kendaraan `CUST-0001` (4 unit R2/R4) tampil tepat; lookup nopol tanpa/spasi ganda mengembalikan `ORD-1126-002` |
| `TS-CUST-02` | Customer & Vehicle | Vehicle Boundary, Public Nopol Validation, Duplication & Anti-IDOR | Memverifikasi empty-vehicle customer, validasi regex nopol Customer Web/Portal, anti-duplikasi email/nopol, serta proteksi IDOR antar-customer | `BR-CUST-02` | `TD-CUST-005`..`007`, `TD-USER-006` | `customer`, `anonymous` | `CUST-SYNTH-NOVH` dibuat saat Wave 2; `CUST-0001/0002` aktif | Negative, Boundary, Validation, RBAC | `P1` / `P2` | 0 kendaraan aman (`[]`); nopol invalid di Public API ditolak `400 VALIDATION_ERROR`; duplikat email `409 DUPLICATE_EMAIL`; duplikat nopol antar-akun `409 VEHICLE_EXISTS`; hapus kendaraan akun lain `403 FORBIDDEN` |

### Module 4: Customer Web (`TS-WEB`)

| Test Scenario ID | Module | Scenario Title | Objective | Requirement / Business Rule Ref | Test Data ID (`TD-*`) | User Role / Actor | Preconditions | Test Type | Priority | Expected Result Summary |
|---|---|---|---|---|---|---|---|---|---|---|
| `TS-WEB-01` | Customer Web | Order Submission Without Proof & With Optional Proof (Anti-Auto-Verify) | Memverifikasi Customer Web tanpa bayar, nominal tanpa bukti (`MENUNGGU_BUKTI`), dan upload bukti opsional (`MENUNGGU_VERIFIKASI`) tanpa auto-verify | `BR-WEB-01`..`06` | `TD-PAY-011`..`013`, `TD-ORDER-014`, `TD-DOC-005` | `anonymous`, `customer` | Master layanan & metode pembayaran aktif di staging | Positive, Boundary, Validation, Negative | `P1` | Order terbuat tanpa bukti wajib; flag klien `isPaymentVerified` diabaikan; tidak berstatus `Lunas`; `0` Kas Kantor & `0` profit |
| `TS-WEB-02` | Customer Web | Finance Manual Verification & Unauthorized Role Rejection | Memastikan pembayaran pending Customer Web baru berubah ke `TERVERIFIKASI` + Kas Kantor setelah verifikasi `finance`, sedangkan role tak berhak ditolak | `BR-WEB-04`, `BR-WEB-05`, `OQ-08` | `TD-PAY-014`, `TD-USER-001`..`004` | `finance`, `admin`, `messenger`, *(serta `administrator` SVP & dynamic `admin` sebagai subjek `OQ-08` — `PENDING BUSINESS CONFIRMATION`)* | Order `TC-WEB-002` & `TC-WEB-003` tersedia dengan payment pending | Integration, RBAC, Negative | `P1` | `finance` sukses verifikasi (`TERVERIFIKASI` + `1` Kas Kantor); `admin` (default `finance-tagihan=false`) & `messenger` ditolak `403`. *(Posisi `administrator` SVP dan dynamic `admin` belum diasumsikan berwenang sebelum keputusan bisnis `OQ-08` tersedia)* |
| `TS-WEB-03` | Customer Web | Public Order Idempotency, Duplicate Prevention & Anti-Enumeration Tracking | Memverifikasi retry `X-Idempotency-Key` identik tidak menduplikasi order/payment/file serta detail tracking mewajibkan `orderNo + nopol` cocok | `BR-WEB-07`, `PUB-02` | `TD-PAY-015`, `TD-ORDER-014`, `TD-DOC-005`, `TD-USER-007` | `anonymous`, `customer` | Order Customer Web awal terkirim dengan key unik | Boundary, Negative, Idempotency | `P1` / `P2` | Retry key sama mengembalikan order eksisting & membersihkan file staged redundan; nopol tidak cocok pada tracking mengembalikan `404 ORDER_NOT_FOUND` tanpa bocor data sensitif |

### Module 5: Order Management (`TS-ORD`)

| Test Scenario ID | Module | Scenario Title | Objective | Requirement / Business Rule Ref | Test Data ID (`TD-*`) | User Role / Actor | Preconditions | Test Type | Priority | Expected Result Summary |
|---|---|---|---|---|---|---|---|---|---|---|
| `TS-ORD-01` | Order Management | Internal Order Creation Authority (`buat-order.manage`) & FIN-E Auto-Verification | Memverifikasi `POST /api/orders` dibatasi untuk role berhak (`admin`/`administrator`) dan initial payment sah terverifikasi otomatis | `FIN-E`, `BR-ORD-01` | `TD-ORDER-001`, `TD-USER-001`..`004` | `administrator` (SVP), `admin`, `finance`, `messenger` | Master layanan & payment method aktif | Positive, Negative, RBAC | `P1` | `admin`/`administrator` berhasil buat order + initial payment langsung `TERVERIFIKASI` tanpa false badge pending; `finance` & `messenger` ditolak `403` |
| `TS-ORD-02` | Order Management | `Antar Jemput` vs `Datang Langsung` Workflow Differentiation | Memverifikasi pembedaan metode `Antar Jemput` dan `Datang Langsung` di backend dan Order Tracking | `BR-ORD-02`, `OQ-04` | `TD-ORDER-002`, `TD-ORDER-003` | `admin`, `administrator` (SVP) | Pasca `staging:reset`, cek seed `Datang Langsung` atau buat 1 order baru bila belum ada | Positive, Integration | `P2` | Metode tersimpan akurat; `Datang Langsung` tidak mewajibkan penugasan jemput kurir |
| `TS-ORD-03` | Order Management | Order Cancellation & Archiving Lifecycle Guards | Memverifikasi pembatalan order, pengarsipan Stage 8, serta pemblokiran seluruh aksi transisi pada order `Dibatalkan` dan `Arsip` | `BR-ORD-03` | `TD-ORDER-008`..`010`, `TD-USER-001`..`002` | `administrator` (SVP), `admin` | `ORD-1126-005` (`Dibatalkan`), `ORD-1126-001` (`Arsip`), `ORD-1126-014` (`Stage 8`) ada | Positive, Negative | `P1` / `P2` | Cancel/archive order baru sukses; aksi `/advance`, `/rollback`, `/verify` pada `005` ditolak `400 ORDER_CANCELLED` dan pada `001` ditolak `400 ORDER_ARCHIVED` |

### Module 6: Order Tracking Stage 1–8 (`TS-STG`)

| Test Scenario ID | Module | Scenario Title | Objective | Requirement / Business Rule Ref | Test Data ID (`TD-*`) | User Role / Actor | Preconditions | Test Type | Priority | Expected Result Summary |
|---|---|---|---|---|---|---|---|---|---|---|
| `TS-STG-01` | Order Tracking Stage 1–8 | Stage 1–8 Display & Exclusive Stage 6 `administrator` (SVP) Gate | Memastikan visual Stage 1–8 akurat dan otoritas approval/advance Stage 6 (`Supervisi`) eksklusif hanya bagi `administrator` (SVP) | `BR-STG-01`, `BR-RBAC-02` | `TD-ORDER-001`..`008`, `TD-USER-001`..`004` | `administrator` (SVP), `admin`, `finance`, `messenger` | `ORD-1126-009` berada di Stage 6 `Supervisi` | Positive, RBAC, UI Verification | `P1` / `P2` | Stage 1–8 tampil tepat; `admin` (Admin Operasional), `finance`, dan `messenger` ditolak `403 FORBIDDEN` di Stage 6; hanya `administrator` (SVP) yang berhasil ke Stage 7 |
| `TS-STG-02` | Order Tracking Stage 1–8 | Authorized Rollback, Approval Revocation & Payment Guard | Memverifikasi rollback mencabut approval Stage 6/5/1, `/advance` mundur ditolak `400`, serta menjaga status payment terverifikasi sesuai kontrak teknis sambil menandai konfirmasi bisnis `OQ-02` | `BR-STG-02`, `OQ-02` | `TD-ORDER-011`, `TD-USER-001`..`004` | `administrator` (SVP), `admin`, `finance`, `messenger` | Order aktif uji berada di Stage 7 (`Pengantaran`) | Positive, Negative, RBAC | `P1` | `finance`/`messenger` ditolak `403`; target rollback `>= current` ditolak `400 INVALID_ROLLBACK`; rollback valid mencabut flag approval & menjaga angka pembayaran (*kebijakan bisnis: `PENDING BUSINESS CONFIRMATION` `OQ-02`*) |
| `TS-STG-03` | Order Tracking Stage 1–8 | Document Completeness Verification & Cost Revision Workflow | Memverifikasi Stage 3/5 document approval (lengkap vs kurang), revisi biaya `MENUNGGU_PERSETUJUAN` → `DISETUJUI`, dan field **Biaya Aktual** Stage 5 | `BR-STG-03`, `BUG-02` | `TD-ORDER-005`, `TD-ORDER-012`, `TD-ORDER-013` | `administrator` (SVP), `admin` | `ORD-1126-006` + `REV-DEMO-006` ada; order baru tanpa dok wajib disiapkan | Validation, Integration, UI Verification | `P2` | Dokumen kurang tertahan; `REV-DEMO-006` berubah `DISETUJUI` (`380.000`); Biaya Aktual Stage 5 tampil valid bukan kosong/`undefined` |

### Module 7: Document Management (`TS-DOC`)

| Test Scenario ID | Module | Scenario Title | Objective | Requirement / Business Rule Ref | Test Data ID (`TD-*`) | User Role / Actor | Preconditions | Test Type | Priority | Expected Result Summary |
|---|---|---|---|---|---|---|---|---|---|---|
| `TS-DOC-01` | Document Management | Allowed Document Formats & File Size Boundary | Memastikan `.pdf`, `.jpg`, `.png`, `.webp` valid tersimpan dengan SHA-256 dan file melebihi `MAX_FILE_SIZE_BYTES` ditolak di `/api/documents/upload` | `BR-DOC-01`, `OQ-09` | `TD-DOC-001`..`005` | `admin`, `administrator` (SVP) | Spesimen 4 format valid & 1 file `> 5MB` siap di memori | Positive, Boundary | `P2` | 4 format valid HTTP `201` + fisik ada di staging uploads; file over-limit di `/documents/upload` `400 FILE_TOO_LARGE` *(endpoint public: `OQ-09`)* |
| `TS-DOC-02` | Document Management | Malicious Extension, Double Extension & Magic Bytes Spoofing Security | Memverifikasi penolakan `.exe/.php/.js`, archive `.zip`/`.svg`, double extension (`*.php.jpg`), spoofing header, PDF polyglot, dan PDF truncated | `BR-DOC-02` | `TD-DOC-006`, `TD-DOC-007` | `admin`, `anonymous` | Spesimen berbahaya/korup sintetis disiapkan di memori runner | Negative, Validation, Boundary | `P1` | Ekstensi filter ditolak `400 DISALLOWED_FILE_EXTENSION`; double-ext `400 SUSPICIOUS_DOUBLE_EXTENSION`; ZIP/SVG & magic mismatch `400 INVALID_FILE_SIGNATURE`; PDF `<script>`/`TRUNCATED`/`CORRUPTED` `400` spesifik |
| `TS-DOC-03` | Document Management | Access Ticket Authorization, Cross-Order Conflict & Reuse Invalidation | Memastikan isolasi access ticket kurir, blokir akses anonim, penolakan `INVOICE_ORDER_MISMATCH`, dan pencabutan approval saat re-link non-invoice | `BR-DOC-03` | `TD-DOC-002`, `TD-DOC-008`, `TD-DOC-009` | `administrator` (SVP), `admin`, `finance`, `messenger`, `anonymous` | `DOC-STG-BUKTI-01`, `DOC-STG-BUKTI-02`, dan dokumen uji baru siap | Negative, RBAC, Integration | `P1` | Tanpa auth/ticket `401`; kurir bukan pemilik order `403 FORBIDDEN_DOCUMENT_ACCESS`; re-link `DOC-STG-BUKTI-02` ke `ORD-1126-008` `400 INVOICE_ORDER_MISMATCH`; re-link sah mencabut approval order lama |

### Module 8: Payment & Finance (`TS-PAY`)

| Test Scenario ID | Module | Scenario Title | Objective | Requirement / Business Rule Ref | Test Data ID (`TD-*`) | User Role / Actor | Preconditions | Test Type | Priority | Expected Result Summary |
|---|---|---|---|---|---|---|---|---|---|---|
| `TS-PAY-01` | Payment & Finance | Invoice Status Parity (`UNPAID`/`PARTIAL`/`PAID`/`OVERPAID`/`CANCELLED`) & FIN-E UI Projection | Memastikan konsistensi status tagihan dan bebasnya tampilan `Data Penjualan` dari badge kontradiktif `Lunas` + `Menunggu Verifikasi` | `FIN-E`, `BR-FIN-01` | `TD-PAY-001`..`004` | `finance`, `administrator` (SVP) | Staging UI `:3100` aktif pasca-reset (`INV-1126-001..016`) | Regression, UI Verification | `P1` | Semua status tagihan tepat; `0` false badge `Menunggu Verifikasi` / `Pending: Rp` pada transaksi `Lunas` maupun initial payment terverifikasi |
| `TS-PAY-02` | Payment & Finance | Subsequent Payment, Pending Verification (`ORD-1126-007`) & `VOID` Guard | Memverifikasi verifikasi payment #12 pending, pelunasan bertahap `PARTIAL` → `PAID`, serta `VOID` eksklusif `administrator` (SVP) & `PAYMENT_VOIDED` | `BR-FIN-02` | `TD-PAY-005`..`007`, `TD-USER-001`..`003` | `administrator` (SVP), `finance`, `admin` | `INV-1126-007` (#12 pending) & order `PARTIAL` baru tersedia | Positive, Negative, RBAC, Integration | `P1` | Verifikasi & pelunasan memperbarui invoice + Kas Kantor; `finance`/`admin` ditolak `403` saat `/void`; verifikasi payment `VOID` ditolak `400 PAYMENT_VOIDED` |
| `TS-PAY-03` | Payment & Finance | Payment Idempotency & Conflict Detection (`409`) | Memastikan retry pembayaran Finance dengan `X-Idempotency-Key` sama aman sedangkan reuse key beda parameter ditolak `409 IDEMPOTENCY_CONFLICT` | `BR-FIN-03` | `TD-PAY-008` | `finance` | Order/invoice `PARTIAL` baru tersedia | Boundary, Negative, Idempotency | `P1` | Replay identik hanya menciptakan 1 payment & 1 kas; payload nominal berbeda ditolak `409 IDEMPOTENCY_CONFLICT` |
| `TS-PAY-04` | Payment & Finance | Negative Office Cash Guard, Pengeluaran & Internal Cash Transfers | Memastikan penolakan saldo negatif Kas Kantor & nominal negatif, serta keseimbangan mutasi `internal_transfers` (`KAS_KANTOR` ↔ `KAS_MESSENGER`) | `BR-FIN-04` | `TD-PAY-009`, `TD-PAY-010` | `finance`, `administrator` (SVP) | Baseline `kas_kantor`, `kas_messenger`, `TRF-DEMO-001` ada | Negative, Boundary, Integration | `P1` / `P2` | Pengeluaran berlebih ditolak `400 INSUFFICIENT_OFFICE_BALANCE`; nominal negatif `400 INVALID_TRANSACTION_AMOUNTS`; transfer antar-kas seimbang di 3 tabel |
| `TS-PAY-05` | Payment & Finance | Overpaid Cashback Disbursement Lifecycle | Memverifikasi pencairan kelebihan bayar `ORD-1126-004` (`OVERPAID` Rp 350rb) dan penolakan double payout | `BR-FIN-05` | `TD-PAY-004` | `finance`, `administrator` (SVP) | `ORD-1126-004` belum dicairkan | Integration | `P2` | Pencairan 1x mencatat Kredit `350.000` di `kas_kantor` & muncul di cashback history; payout kedua ditolak |

### Module 9: Messenger & Task Management (`TS-MSG`)

| Test Scenario ID | Module | Scenario Title | Objective | Requirement / Business Rule Ref | Test Data ID (`TD-*`) | User Role / Actor | Preconditions | Test Type | Priority | Expected Result Summary |
|---|---|---|---|---|---|---|---|---|---|---|
| `TS-MSG-01` | Messenger & Task Management | Messenger Terima Tugas UI, Pool Guard & Assignment Isolation | Memastikan klik Terima Tugas tidak auto-redirect, pool task memblokir eksekusi sebelum `accept`, klaim ulang kurir sama idempoten, dan tugas berpemilik terlindungi | `BUG-01`, `BR-MSG-01` | `TD-MSG-001`..`003`, `TD-USER-004`..`005` | `messenger` (`kurir1`, `kurir2`) | `MTASK-003` (`DITUGASKAN`) & 1 pool task baru di Stage 2 | UI Verification, Positive, Negative, Security | `P1` / `P2` | UI hanya menampilkan konfirmasi tanpa pindah halaman; eksekusi pool sebelum `accept` & curi task kurir lain ditolak `403` |
| `TS-MSG-02` | Messenger & Task Management | Dual-Courier Concurrent Pool Claim Race Condition | Memverifikasi penguncian transaksi SQLite saat dua kurir bersaing `accept` pool task yang sama bersamaan | `BR-MSG-02` | `TD-MSG-004`, `TD-USER-004`..`005` | `messenger` (`kurir1`, `kurir2`) | Pool order baru `unassigned` di Stage 2 | Concurrency, Negative | `P1` | Tepat `1` request HTTP `200` dan `1` request HTTP `409 TASK_ALREADY_ACCEPTED` |
| `TS-MSG-03` | Messenger & Task Management | Task Execution, Completed Guard, Kendala/Recover & Reassignment | Memastikan task `SELESAI` terkunci (`400 TASK_ALREADY_COMPLETED`), validasi kendala menolak catatan bebas, dan `reassign` menegakkan role & target kurir aktif | `BR-MSG-03` | `TD-MSG-005`..`008`, `TD-USER-002`, `003`, `008` | `administrator` (SVP), `admin`, `finance`, `messenger` | `MTASK-001`, `002`, `004`, order Samsat baru, & `TD-USER-008` | Positive, Negative, RBAC, Validation | `P1` / `P2` | Task `SELESAI` `400 TASK_ALREADY_COMPLETED`; free-text kendala ditolak `400`; reassign ke non-Messenger/nonaktif ditolak `400 INVALID_COURIER` |

### Module 10: Reimbursement (`TS-REIMB`)

| Test Scenario ID | Module | Scenario Title | Objective | Requirement / Business Rule Ref | Test Data ID (`TD-*`) | User Role / Actor | Preconditions | Test Type | Priority | Expected Result Summary |
|---|---|---|---|---|---|---|---|---|---|---|
| `TS-REIMB-01` | Reimbursement | Reimbursement Approval & Disbursement Lifecycle | Memverifikasi alur `Diajukan` → `Disetujui` (`REIMB-DEMO-001`) & `Disetujui` → `Dibayar` (`REIMB-DEMO-002`) mengurangi `kas_messenger` secara akurat | `BR-REIMB-01` | `TD-MSG-009`, `TD-PAY-009`, `TD-USER-003`..`004` | `finance`, `messenger` | `REIMB-DEMO-001` & `002` utuh; saldo `MSG-0001 = 440.000` | Positive, Integration | `P2` | `001` disetujui `75.000`; `002` cair `45.000` sehingga saldo `kas_messenger` `MSG-0001` menjadi `395.000` |
| `TS-REIMB-02` | Reimbursement | Policy Rejection (Tax/Samsat), Terminal Guards & Partial Boundary | Memverifikasi blokir kategori Pajak/Samsat, terminal `Ditolak`/`Dibayar`, kurir nonaktif, batas `approvedAmount`, serta marking partial approval `OQ-03` | `BR-REIMB-02`, `OQ-03` | `TD-MSG-010`, `TD-MSG-009` (`003`), `TD-USER-008` | `messenger`, `finance` | `REIMB-DEMO-003`, klaim baru, & `TD-USER-008` nonaktif siap | Negative, Validation, Boundary | `P1` / `P2` | Kurir nonaktif `403 EMPLOYEE_INACTIVE`; kategori pajak `400 FORBIDDEN_REIMBURSEMENT_CATEGORY`; terminal `400 ALREADY_REJECTED`/`INVALID_STATE`; partial `approvedAmount < amount` ditandai `PENDING BUSINESS CONFIRMATION` (`OQ-03`) |

### Module 11: Master Data (`TS-MASTER`)

| Test Scenario ID | Module | Scenario Title | Objective | Requirement / Business Rule Ref | Test Data ID (`TD-*`) | User Role / Actor | Preconditions | Test Type | Priority | Expected Result Summary |
|---|---|---|---|---|---|---|---|---|---|---|
| `TS-MASTER-01` | Master Data | Active/Inactive Master Filter & Service CRUD RBAC | Memastikan katalog aktif mengecualikan metode pembayaran `Nonaktif`, memuat `8` layanan + `515` Samsat, serta CRUD master layanan dibatasi untuk `admin`/`administrator` | `BR-MASTER-01`, `BR-RBAC-01` | `TD-CUST-003`, `TD-PAY-001`, `TD-USER-001`..`004`, `007` | `anonymous`, `admin`, `finance`, `messenger` | Master data ter-seed di `staging.sqlite` | Positive, Negative, RBAC | `P2` | Public catalog hanya muat `4` payment method `Aktif`; `finance`/`messenger` ditolak `403` pada `PUT/DELETE /api/services/:id` |

### Module 12: Data Integrity (`TS-DATA`)

| Test Scenario ID | Module | Scenario Title | Objective | Requirement / Business Rule Ref | Test Data ID (`TD-*`) | User Role / Actor | Preconditions | Test Type | Priority | Expected Result Summary |
|---|---|---|---|---|---|---|---|---|---|---|
| `TS-DATA-01` | Data Integrity | Cross-Module Relational, Ledger, Disk & OPDB Zero-Mutation Integrity | Memastikan pasca-eksekusi Wave 1–5 seluruh tabel `orders`, `finance_invoices`, `invoice_payments`, `kas_kantor`, `kas_messenger`, dan file fisik `documents` konsisten penuh, serta Operational DB (`server/data/database.sqlite`) tetap bebas mutasi 100% | `BR-DATA-01`, `SAFE-OPDB-01` | Seluruh `TD-*` pasca-eksekusi + OPDB Baseline SHA-256 | `QA (Read-Only DB & Hash Audit)` | Eksekusi Wave 1–5 selesai (dan reset akhir selesai untuk cek hash final) | Data Integrity | `P1` | `PRAGMA integrity_check='ok'`, `foreign_key_check=0`, `0` Kas Kantor dari payment belum terverifikasi, `0` orphan file/record, serta SHA-256 OPDB tetap identik (`A67D8E55...E3`) *(mengkonsolidasikan skenario verifikasi hash OPDB ke dalam TS-DATA-01 agar tepat 31 skenario kanonikal)* |

### Module 13: Audit Log (`TS-AUDIT`)

| Test Scenario ID | Module | Scenario Title | Objective | Requirement / Business Rule Ref | Test Data ID (`TD-*`) | User Role / Actor | Preconditions | Test Type | Priority | Expected Result Summary |
|---|---|---|---|---|---|---|---|---|---|---|
| `TS-AUDIT-01` | Audit Log | Audit Trail Visibility Control & Strict Immutability (`405`) | Memastikan `GET /api/audit-logs` dibatasi ke `administrator` (SVP) dan `admin`, serta seluruh endpoint delete/clear mengembalikan `405 AUDIT_LOG_IMMUTABLE` | `BD-RBAC-01` | `TD-USER-001`..`004` | `administrator` (SVP), `admin`, `finance`, `messenger` | Aktivitas Wave 1–5 tercatat di `audit_logs` | Positive, Negative, RBAC | `P2` | `administrator` & `admin` dapat membaca `200`; `finance` & `messenger` `403`; semua delete/clear mengembalikan `405 AUDIT_LOG_IMMUTABLE` |
