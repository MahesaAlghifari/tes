# QA Test Dependency, Execution Sequence & Recovery v1.1 — Sun89 Biro Jasa

- **Document Version**: `1.1` (Finalized for QA Approval Review — 2026-11-25)
- **Stage 6 Authority**: Hanya role `administrator` (SVP) yang dapat menyetujui Stage 6 (`Supervisi`). Role `admin` (Admin Operasional) ditolak `403`.
- **Execution Status**: Seluruh Test Case berstatus **`NOT RUN`**.

---

## 1. Test Dependency Matrix (`49` Functional Test Cases)

Legenda kolom dampak mutasi:
- **Ord**: Mengubah `orders` (buat baru / ubah step / batal / arsip)
- **Acc**: Mengubah status `users` / `customer_accounts` (`Aktif` ↔ `Nonaktif`)
- **Perm**: Mengubah matriks `role_permissions`
- **Fin**: Mengubah `finance_invoices` / `invoice_payments` / `kas_kantor` / `kas_messenger` / `internal_transfers`
- **Doc/Appr**: Mengunggah/re-link `documents` atau mengubah approval / `order_cost_revisions`
- **1x**: Mengonsumsi record *single-use* di seed kanonikal (`stagingSyntheticDataset.ts`)
- **New**: Memerlukan pembuatan data `Proposed` baru saat eksekusi

| TC ID | Ord | Acc | Perm | Fin | Doc/Appr | 1x | New | Depends On | Safe Repeatability & Execution Guard |
|---|---|---|---|---|---|---|---|---|---|
| `TC-AUTH-001` | - | - | - | - | - | - | - | Prep Gate | Aman diulang sebelum Wave 5 akun dinonaktifkan |
| `TC-AUTH-002` | - | - | - | - | - | - | - | Prep Gate | Aman diulang |
| `TC-AUTH-003` | - | **Ya** | - | - | - | - | **Ya** (`TD-USER-008`) | `TC-AUTH-001` | **Tidak aman diulang** (menonaktifkan `messenger.demo`; Wave 5 terakhir) |
| `TC-AUTH-004` | - | **Ya** | - | - | - | - | **Ya** (`TD-USER-009`) | `TC-CUST-001..004`, `TC-AUTH-001` | **Tidak aman diulang** (menonaktifkan `CUST-0002`; Wave 5 terakhir) |
| `TC-USER-001` | - | - | **Ya** | - | - | - | - | `TC-AUTH-001` | Wajib diff baseline 0 perbedaan setelah `POST /permissions/reset`; jika gagal **STOP** |
| `TC-USER-002` | - | - | - | - | - | - | - | `TC-AUTH-001` | Aman diulang pada default perm (`admin` mendapat `403` untuk read/toggle) |
| `TC-CUST-001` | - | - | - | - | - | - | - | Prep Gate (`CUST-0001/0002` aktif) | Aman diulang (read-only) |
| `TC-CUST-002` | **Ya** | **Ya** | - | - | - | - | **Ya** (`TD-CUST-005/006`) | Prep Gate | Aman diulang dengan email & nopol unik per run |
| `TC-CUST-003` | - | - | - | - | - | - | **Ya** (`TD-CUST-007`) | `TC-CUST-001` (`CUST-0002` aktif) | Aman diulang (semua aksi negatif ditolak) |
| `TC-CUST-004` | - | - | - | - | - | - | - | `TC-CUST-001` | Aman diulang (ditolak `403 FORBIDDEN`) |
| `TC-WEB-001` | **Ya** | - | - | **Ya** (0 kas) | - | - | **Ya** (`TD-PAY-011`) | Prep Gate | Aman diulang bila nopol & `X-Idempotency-Key` unik |
| `TC-WEB-002` | **Ya** | - | - | **Ya** (`MENUNGGU_BUKTI`) | - | - | **Ya** (`TD-PAY-012`) | `TC-MASTER-001` | Aman diulang bila nopol & `X-Idempotency-Key` unik |
| `TC-WEB-003` | **Ya** | - | - | **Ya** (`MENUNGGU_VERIFIKASI`) | **Ya** (`BUKTI_PEMBAYARAN`) | - | **Ya** (`TD-PAY-013`, `TD-DOC-005`) | `TC-MASTER-001` | Aman diulang dengan nopol & key unik |
| `TC-WEB-004` | - | - | - | **Ya** (`TERVERIFIKASI` + Kas) | - | - | - | `TC-WEB-002`, `TC-WEB-003` | **1x per payment target** dari `TC-WEB-002`/`003` (`OQ-08` untuk role selain Finance) |
| `TC-WEB-005` | **Ya** | - | - | **Ya** | **Ya** | - | **Ya** (`TD-PAY-015`, `TD-DOC-005`) | Prep Gate | Aman diulang jika prefix `X-Idempotency-Key` baru |
| `TC-WEB-006` | - | - | - | - | - | - | - | Prep Gate (`ORD-1126-001`) | Aman diulang (read-only) |
| `TC-ORD-001` | **Ya** | - | - | **Ya** (FIN-E auto-verify) | - | - | **Ya** | `TC-AUTH-001`, `TC-MASTER-001` | Aman diulang (order baru) |
| `TC-ORD-002` | **Ya** | - | - | - | - | - | **Ya** (cek `OQ-04`) | Prep Gate | Aman diulang (order `Datang Langsung` baru bila seed kosong) |
| `TC-ORD-003` | **Ya** | - | - | **Ya** (`CANCELLED`) | - | - | **Ya** (order batal baru) | `TC-AUTH-001` (`ORD-1126-005`) | Aman diulang jika cancel menargetkan order baru (jaga `005` utuh) |
| `TC-ORD-004` | **Ya** | - | - | - | - | **Ya** (`ORD-1126-014`) | - | `TC-STG-001` | **Tidak aman diulang** (konsumsi satu-satunya Stage 8 aktif `014`; Wave 5) |
| `TC-STG-001` | - | - | - | - | - | - | - | Prep Gate (`ORD-1126-001..016`) | Aman diulang di Wave 1 sebelum mutasi Wave 5 |
| `TC-STG-002` | **Ya** | - | - | - | **Ya** (`approvedBySpv`) | **Ya** (`ORD-1126-009`) | - | `TC-STG-001` | **Tidak aman diulang** (`009` pindah 6→7; Wave 5, khusus `administrator` SVP) |
| `TC-STG-003` | **Ya** | - | - | **Ya** (`billingStatus`) | **Ya** (revoke flags) | - | **Ya** (atau pasca `TC-STG-002`) | `TC-STG-002` (`OQ-02`) | Gunakan `ORD-1126-009` hasil `TC-STG-002` / order Stage 7 terpisah (`OQ-02` pending) |
| `TC-STG-004` | - | - | - | - | **Ya** (`approve-documents`) | - | **Ya** (order Stage 3 tanpa dok) | `TC-STG-001`, `TC-DOC-001` | Aman dengan order baru + `TD-DOC-005` |
| `TC-STG-005` | - | - | - | **Ya** (sync biaya revisi) | **Ya** (`REV-DEMO-006`) | **Ya** (`REV-DEMO-006`) | - | `TC-STG-001` | **Tidak aman diulang** (menghabiskan 1-satunya revisi pending `REV-DEMO-006`; Wave 5) |
| `TC-DOC-001` | - | - | - | - | **Ya** (`DOC-*`) | - | **Ya** (`TD-DOC-005`) | Prep Gate (`ORD-1126-008`) | Aman diulang |
| `TC-DOC-002` | - | - | - | - | - | - | **Ya** (`TD-DOC-006`) | Prep Gate | Aman diulang (semua ditolak) |
| `TC-DOC-003` | - | - | - | - | - | - | **Ya** (`TD-DOC-007`) | Prep Gate | Aman diulang (semua ditolak) |
| `TC-DOC-004` | - | - | - | - | - | - | - | Prep Gate (`DOC-STG-BUKTI-01`) | Aman diulang (read-only preview) |
| `TC-DOC-005` | - | - | - | - | **Ya** (re-link revoke) | - | **Ya** (`TD-DOC-009` + Order X) | `TC-DOC-001` | Aman jika pakai doc baru & order X baru |
| `TC-PAY-001` | - | - | - | - | - | - | - | `TC-STG-001` | Aman diulang sebelum Wave 5 mutasi finance |
| `TC-PAY-002` | - | - | - | **Ya** | - | **Ya** (`ORD-1126-007` #12) | **Ya** (`TD-PAY-006`) | `TC-PAY-001` | Payment #12 `ORD-1126-007` hanya **1x** (Wave 5); `TD-PAY-006` aman dengan order baru |
| `TC-PAY-003` | - | - | - | **Ya** (`VOID`) | - | - | **Ya** (`TD-PAY-007`) | `TC-ORD-001` (order uji baru) | Aman dengan payment baru tiap run |
| `TC-PAY-004` | - | - | - | **Ya** | - | - | **Ya** (`TD-PAY-008`) | Order `PARTIAL` uji baru | Aman dengan `X-Idempotency-Key` unik |
| `TC-PAY-005` | - | - | - | - | - | - | **Ya** (`TD-PAY-010`) | Prep Gate | Aman diulang (ditolak sebelum DML) |
| `TC-PAY-006` | - | - | - | **Ya** (`kas_kantor`/`kas_messenger`) | - | - | - | `TC-AUTH-001` (`MSG-0002`) | Memutasi saldo `kas_kantor` & `MSG-0002` |
| `TC-PAY-007` | - | - | - | **Ya** (cashback `004`) | - | **Ya** (`ORD-1126-004`) | - | `TC-PAY-001` | **Tidak aman diulang** (1-satunya cashback pending `004`; Wave 5) |
| `TC-MSG-001` | **Ya** | - | - | - | - | **Ya** (`MTASK-003`) | - | `TC-AUTH-001` (`kurir1`) | Gunakan `MTASK-003` (`ORD-1126-002`) di UI |
| `TC-MSG-002` | **Ya** | - | - | - | - | - | **Ya** (`TD-MSG-001`) | Order pool baru Stage 2 | Aman dengan pool order baru |
| `TC-MSG-003` | **Ya** | - | - | - | - | - | **Ya** (`TD-MSG-004`) | Order pool baru Stage 2 | **1x per pool order** |
| `TC-MSG-004` | **Ya** | - | - | - | - | - | **Ya** (`TD-MSG-007`) | Order Samsat uji baru + `MTASK-002`/`004` | Aman pada order uji baru |
| `TC-MSG-005` | **Ya** | - | - | - | - | **Ya** (`MTASK-001`) | **Ya** (`TD-USER-008`) | `TC-AUTH-003` (sediakan `TD-USER-008` nonaktif) | `MTASK-001` dipindah ke `EMP-0005`; Wave 5 |
| `TC-REIMB-001` | - | - | - | **Ya** (`kas_messenger`) | - | **Ya** (`REIMB-DEMO-001/002`) | - | Cek saldo `MSG-0001` (`440.000`) | **Tidak aman diulang** (`001`/`002` single-use; Wave 5) |
| `TC-REIMB-002` | - | - | - | - | - | - | **Ya** (`TD-MSG-010`, `TD-USER-008`) | `REIMB-DEMO-003` + `TC-AUTH-003` | Bagian kurir nonaktif di Wave 5 setelah `TD-USER-008` |
| `TC-REIMB-003` | - | - | - | - | - | - | **Ya** (klaim baru) | Konfirmasi `OQ-03` untuk parsial | Aman pada klaim baru |
| `TC-MASTER-001` | - | - | - | - | - | - | - | Prep Gate | Aman diulang |
| `TC-DATA-001` | - | - | - | - | - | - | - | **Semua Wave 1–5 selesai** | Aman diulang (read-only SQLite) |
| `TC-DATA-002` | - | - | - | - | - | - | - | **Setelah cleanup `staging:reset`** | Aman diulang (SHA-256 read-only) |
| `TC-AUDIT-001` | - | - | - | - | - | - | - | Aktivitas Wave 1–5 tercatat | Aman diulang (`405`) |

---

## 2. Test Execution Sequence per Wave

1. **Prep Gate**: Catat OPDB SHA-256 (`A67D8E55...E3`) → `npm run typecheck:server` → `npm run staging:reset` → `npm run staging:start` (`:3100/:3101`) → siapkan folder evidence eksternal di `docs/qa/evidence/<run-id>/` (di luar `%TEMP%\sun89_manual_staging`) → verifikasi keberadaan order `Datang Langsung` (`OQ-04`).
2. **Wave 1 (Baseline Read-Only, Auth & RBAC Non-Destruktif)**: `TC-AUTH-001` → `TC-AUTH-002` → `TC-MASTER-001` → `TC-CUST-001` → `TC-CUST-004` → `TC-WEB-006` → `TC-STG-001` → `TC-PAY-001` → `TC-USER-002` → **`TC-USER-001`** *(wajib catat baseline & deep-diff `0` selisih setelah `/permissions/reset` sebelum masuk Wave 2)*.
3. **Wave 2 (Customer Web, Customer/Vehicle Edge & Upload Security)**: `TC-CUST-002` → `TC-CUST-003` → `TC-DOC-002` → `TC-DOC-003` → `TC-DOC-001` → `TC-DOC-004` → `TC-DOC-005` → `TC-WEB-001` → `TC-WEB-002` → `TC-WEB-003` → `TC-WEB-004` → `TC-WEB-005`.
4. **Wave 3 (Order Management & Finance Isolated New Records)**: `TC-ORD-001` → `TC-ORD-002` → `TC-ORD-003` → `TC-STG-004` → `TC-PAY-003` → `TC-PAY-004` → `TC-PAY-005` → `TC-PAY-006`.
5. **Wave 4 (Messenger Pool, Concurrency & Kendala — Isolated Records)**: `TC-MSG-002` → `TC-MSG-003` → `TC-MSG-004` → `TC-MSG-001` (`MTASK-003`) → `TC-REIMB-003` *(batas nominal; parsial menunggu `OQ-03`)*.
6. **Wave 5 (Single-Use Seed Consumers & Account Deactivation)**:
   - *Sub-Wave 5A (Workflow Single-Use)*: `TC-STG-005` (`REV-DEMO-006`) → `TC-STG-002` (`ORD-1126-009`, `administrator` SVP only) → `TC-STG-003` (rollback) → `TC-ORD-004` (`ORD-1126-014` → arsip).
   - *Sub-Wave 5B (Finance/Reimb Single-Use)*: `TC-PAY-002` (`INV-1126-007` #12 + `TD-PAY-006`) → `TC-PAY-007` (`ORD-1126-004`) → `TC-REIMB-001` (`REIMB-DEMO-001/002`).
   - *Sub-Wave 5C (Account Deactivation & Dependent Negatives)*: `TC-AUTH-003` (nonaktifkan `messenger.demo`) → `TC-MSG-005` (`reassign` `MTASK-001` + cek tolak nonaktif) → `TC-REIMB-002` (cek blokir kurir nonaktif + pajak + ditolak) → `TC-AUTH-004` (nonaktifkan `CUST-0002`).
7. **Wave 6 (Integrity Audit, Cleanup & Closure)**: `TC-AUDIT-001` → `TC-DATA-001` → *(dengan persetujuan QA Lead)* jalankan `npm run staging:reset` → `TC-DATA-002` (verifikasi OPDB SHA-256).

---

## 3. Interrupted Execution & Recovery Procedure (Wajib saat Kegagalan Tengah Wave)

### 3.1 Kapan Eksekusi HARUS Dihentikan Segera (`Hard Stop Triggers`)
Eksekusi wave wajib **dihentikan seketika** apabila terjadi salah satu kondisi berikut:
1. **`TC-USER-001` Gagal Memulihkan Permission Baseline**: Terdapat perbedaan sekecil apa pun antara snapshot `GET /api/permissions` pra-tes vs pasca-`/reset`, atau endpoint `/reset` gagal. Seluruh wave berikutnya akan memiliki hasil RBAC bias bila diteruskan.
2. **Kegagalan di Tengah Wave 5 (Single-Use / Account Deactivation)**: Misalnya `TC-STG-002` gagal setengah jalan atau `TC-AUTH-003`/`004` meninggalkan akun aktif kritis dalam kondisi tidak semestinya, atau `REIMB-DEMO-002` terpotong saldonya tanpa perubahan status final.
3. **Pelanggaran Integritas Data / OPDB**: Terjadi error `500` berulang dengan korupsi SQLite, saldo `kas_kantor` < 0, atau indikasi perubahan Operational DB.
4. **Server Staging `:3100/:3101` Crash / Berhenti Merespons**.

### 3.2 Identifikasi Test Case Terdampak & Penandaan `BLOCKED`
- QA segera membuka **Tabel 1 (Test Dependency Matrix)** untuk menelusuri kolom `Depends On` dan status `1x`/`Acc`/`Perm`/`Fin` dari TC yang gagal:
  - Jika `TC-USER-001` gagal → seluruh TC ber-RBAC di Wave 2–5 **tidak valid** dan ditandai `BLOCKED`.
  - Jika `TC-WEB-002`/`003` gagal → `TC-WEB-004` ditandai **`BLOCKED`** dengan catatan `"Blocked by upstream creation failure in TC-WEB-002/003"`.
  - Jika Wave 5 Sub-Wave 5C (`TC-AUTH-003`) gagal/terhenti setelah menonaktifkan akun → `TC-MSG-005` / `TC-REIMB-002` ditandai **`BLOCKED`** apabila akun uji tidak dapat dipakai.
- **Format Pencatatan `BLOCKED` pada Test Execution Log**: Catat `[Status: BLOCKED] | [Blocker Ref: <ID TC gagal / Incident ID>] | [State DB Saat Berhenti] | [Evidence Path]` — **jangan** pernah menandai TC tersebut `PASS` atau `FAIL` fungsional jika prasyaratnya rusak.

### 3.3 Pengamanan Evidence & Log Sebelum Reset (Di Luar Direktori Staging!)
Karena perintah `npm run staging:reset` **menghapus seluruh isi `%TEMP%\sun89_manual_staging`** (termasuk `staging.sqlite`, `uploads/`, `backups/`), QA **WAJIB** menyimpan bukti ke lokasi persisten **di luar `%TEMP%\sun89_manual_staging`**, misalnya `docs/qa/evidence/run-<YYYYMMDD-HHmm>/`:
1. Salin **read-only** cuplikan hasil query SQLite staging (`orders`, `finance_invoices`, `invoice_payments`, `kas_kantor`, `kas_messenger`, `documents`, `audit_logs`, `role_permissions`) dan `staging.sqlite` snapshot ke folder evidence eksternal **sebelum** shutdown/reset.
2. Simpan stdout/stderr log server staging, request/response JSON (disanitasi tanpa password/JWT), dan screenshot UI.
3. Hitung dan catat SHA-256 Operational DB (`server/data/database.sqlite`) untuk memastikan kejadian error tidak merembet ke OPDB.

### 3.4 Aturan Re-Run vs Kewajiban `staging:reset` & Larangan Reset Otomatis
- **Boleh diulang tanpa reset (`Safe Re-Run`)**: Hanya TC tanpa flag `1x`/`Acc`/`Perm` yang gagal pada validasi negatif ditolak (`400`/`401`/`403`/`409`) atau menguji order/payload `New` ber-ID unik (mis. `TC-DOC-002`, `TC-DOC-003`, `TC-PAY-005`, `TC-WEB-001` dengan `X-Idempotency-Key` & nopol baru), selama error sebelumnya tidak merusak tabel lain.
- **WAJIB `npm run staging:reset`**:
  - Kegagalan terjadi pada `TC-USER-001` (matriks permission kotor).
  - Kegagalan terjadi di Wave 5 (`ORD-1126-009`, `014`, `004`, `007` #12, `REV-DEMO-006`, `REIMB-DEMO-001/002`, atau `TC-AUTH-003`/`004`).
  - Terdeteksi ketidakseimbangan saldo kas, orphan document, atau `PRAGMA foreign_key_check` non-zero.
- **LARANGAN KERAS AUTO-RESET**: Runner, skrip otomatis, maupun pelaksana QA **DILARANG melakukan `npm run staging:reset` secara otomatis tanpa persetujuan eksplisit QA Lead / peninjau** sesudah evidence kegagalan pada Subbagian 3.3 diamankan ke direktori persisten di luar staging temp.
