# QA Open Questions, Refinement Report & Pre-Phase 3 Approval Gate v1.1 — Sun89 Biro Jasa

- **Document Version**: `1.1` (Finalized for QA Approval Review — 2026-11-25)
- **Status Phase 2D**: **`READY WITH CONDITIONS`**
- **Pernyataan Kepatuhan**: Dokumen ini disusun secara **READ-ONLY** terhadap source code, konfigurasi, seed, dan database. Belum ada eksekusi Phase 3 (`0 / 49` Test Case masih **`NOT RUN`**), tidak ada staging reset/start yang dijalankan, dan tidak ada operasi mutasi Git.

---

## 1. Change Log & Empat Koreksi Review Final (v1.0 → v1.1)

1. **Prosedur Interrupted Execution & Recovery (`QA_Test_Dependency_and_Execution_Sequence_v1.1.md`)**: Mendefinisikan *hard stop triggers* (khususnya pada Wave 5 dan kegagalan reset permission), pelacakan TC terdampak, pencatatan status `BLOCKED`, penyimpanan evidence wajib **di luar** direktori sementara `%TEMP%\sun89_manual_staging` (`docs/qa/evidence/<run-id>/`), syarat re-run vs `staging:reset`, serta **larangan keras auto-reset tanpa persetujuan**.
2. **Permission Baseline Restoration (`TC-USER-001` di `QA_Functional_Test_Cases_v1.1.md`)**: Menambahkan assertion snapshot baseline `GET /api/permissions` pra-tes, pembuktian mutasi sementara, eksekusi `POST /api/permissions/reset`, dan *deep-diff* seluruh role/module/stage pasca-reset (`0` perbedaan wajib; HTTP `200` saja tidak cukup; jika gagal → `FAIL` & `STOP` wave berikutnya).
3. **Konsistensi Terminologi Stage 6 Authority**: Menyeragamkan seluruh dokumen agar tegas menyatakan **Stage 6 (`Supervisi`) hanya boleh disetujui oleh role `administrator` (SVP)** sesuai `auth.ts:372-412` & `defaultPermissions.ts:170`. Menghilangkan frasa rancu terhadap `admin` (Admin Operasional).
4. **Konsistensi RBAC, Validasi & Acceptance Criteria Terukur**: Menyelaraskan konflik `PATCH /api/users/customers/:customerId/status` (`admin` default `403`), konflik RBAC verifikasi pembayaran (`OQ-08`), HTTP status/error code eksak (`409 VEHICLE_EXISTS`, `403 FORBIDDEN`, `404 ORDER_NOT_FOUND`, `400 TASK_ALREADY_COMPLETED`, `409`/`422 IDEMPOTENCY_CONFLICT`, `400 INVALID_FILE_SIGNATURE` untuk `.zip`/`.svg`), serta menetapkan kriteria `PASS/FAIL` multi-aspek untuk integrasi Finance, Document, dan Order Workflow.

---

## 2. Daftar Open Questions (`OQ-01` s.d. `OQ-09`)

| OQ ID | Deskripsi Open Question | Klasifikasi Resmi | TC Terdampak (Belum Dapat Final PASS/FAIL Penuh) | Catatan Teknis / Bukti Sumber |
|---|---|---|---|---|
| `OQ-01` | Endpoint Payment Gateway callback/webhook belum diimplementasikan di backend routes (`publicController.ts:669` hanya komentar desain). Perlu persetujuan bahwa siklus rilis ini hanya menguji jalur konfirmasi Finance manual. | `DEFERRED / OUT OF SCOPE` | Jalur gateway callback (Out of Scope); `TC-WEB-004` fokus ke Finance | [publicController.ts:669](../../server/src/controllers/publicController.ts#L669), `server/src/routes/*.ts` |
| `OQ-02` | Aturan bisnis atas pembayaran `TERVERIFIKASI` & Kas Kantor ketika order di-rollback dari Stage 7 ke tahap awal (`orderService.ts:2971-2985` secara teknis mempertahankan pembayaran riil & mereset `COMPLETED` → `ACTIVE`). | `BUSINESS DECISION REQUIRED` | **`TC-STG-003`** *(Aspek dampak pembayaran ditandai `PENDING BUSINESS CONFIRMATION`)* | [orderService.ts:2971-2985](../../server/src/services/orderService.ts#L2971-L2985) |
| `OQ-03` | Kebijakan bisnis atas *partial approval* reimbursement (`0 < approvedAmount < amount` + `rejectedAmount`) pada `reviewReimbursement`. | `BUSINESS DECISION REQUIRED` | **`TC-REIMB-003`** *(Aspek penerimaan parsial ditandai `PENDING BUSINESS CONFIRMATION`)* | [messengerService.ts:580-597](../../server/src/services/messengerService.ts#L580-L597) |
| `OQ-04` | Keberadaan data `Datang Langsung` setelah `staging:reset`: `ORD-1126-017/018` adalah artefak repro lama di `staging.sqlite` (`2026-11-22`); apakah masuk seed resmi developer atau dibuat QA via API saat Prep Gate. | `EXECUTION PREREQUISITE` | **`TC-ORD-002`** *(Memerlukan setup/verifikasi data `Datang Langsung` pasca-reset)* | [stagingSyntheticDataset.ts](../../server/src/database/stagingSyntheticDataset.ts) vs `staging.sqlite` |
| `OQ-05` | Kompatibilitas Playwright E2E (`19` spec masih hardcoded ke `:3000/:3001` dan akun `@birojasa.com`) terhadap Staging (`:3100/:3101`, `*.demo@contoh.local`). | `TECHNICAL CLARIFICATION REQUIRED` | Suite `e2e/*.spec.ts` (ditahan Out of Scope sementara) | [playwright.config.ts](../../playwright.config.ts), [authHelper.ts](../../e2e/helpers/authHelper.ts) |
| `OQ-06` | `18` frontend TypeScript errors pada `npm run typecheck` (`BuatOrder.tsx`, `DetailOrderPrintDialog.tsx`, `messengerTaskAdapter.ts`) yang menghentikan `&&` sebelum mengecek backend. | `TECHNICAL CLARIFICATION REQUIRED` | Entry Gate (`npm run typecheck` gabungan); workaround memakai `npm run typecheck:server` | Hasil `npm run typecheck` Phase 2A |
| `OQ-07` | Status & jadwal commit `4` file uncommitted lokal (`publicController.ts`, `orderService.ts`, dan 2 file tes FIN-E/Customer Web). | `EXECUTION PREREQUISITE` | Seluruh baseline Phase 3 (`git status -sb`) | `git status -sb` Phase 1–2D |
| `OQ-08` | **Otoritas Verifikasi Pembayaran Customer Web**: Kode `financeRoutes.ts:109`, `orderRoutes.ts:189`, & `invoicePaymentVerificationService.ts:163` mengizinkan `administrator` (SVP) dan mencantumkan `"admin"` (meski default `finance-tagihan.manage=false`), sedangkan Customer Web Rule #4 menyebut verifikasi oleh **Finance** (atau gateway). Apakah `administrator` (SVP) & `admin` dinamis memang diizinkan atau harus dibatasi strict `finance`-only? | `BUSINESS DECISION REQUIRED` | **`TC-WEB-004`** *(Aspek SVP / dynamic `admin` ditandai `PENDING BUSINESS CONFIRMATION`)* | [financeRoutes.ts:109](../../server/src/routes/financeRoutes.ts#L109), [defaultPermissions.ts:135](../../server/src/config/defaultPermissions.ts#L135), [invoicePaymentVerificationService.ts:163](../../server/src/services/invoicePaymentVerificationService.ts#L163) |
| `OQ-09` | **Perbedaan Validasi Format Nopol & Handling Ukuran File Publik**: (1) `POST /api/orders` internal tidak memvalidasi regex `nopol` seperti Public API (`publicController.ts:364`), (2) `POST /api/v1/public/orders` tidak membungkus `MulterError` (`LIMIT_FILE_SIZE`) seperti `documentRoutes.ts:53` sehingga file over-limit berisiko jatuh ke HTTP `500` di `errorHandler.ts:45`. | `TECHNICAL CLARIFICATION REQUIRED` | **`TC-CUST-002`** (loket internal) & **`TC-DOC-001`** (upload size pada public endpoint) | [validation.ts:88](../../server/src/middleware/validation.ts#L88), [publicRoutes.ts:46,80](../../server/src/routes/publicRoutes.ts#L46), [errorHandler.ts:45](../../server/src/middleware/errorHandler.ts#L45) |

---

## 3. Pre-Phase 3 Approval Gate Checklist

Phase 3 (**Test Execution**) tidak boleh dimulai sebelum seluruh item berikut dicentang dan disetujui:

- [ ] **1. Approval QA terhadap Desain `49` Test Case (`v1.1`)**: QA Lead menyetujui [QA_Test_Scenario_Catalogue_v1.1.md](./QA_Test_Scenario_Catalogue_v1.1.md), [QA_Functional_Test_Cases_v1.1.md](./QA_Functional_Test_Cases_v1.1.md), [QA_Test_Coverage_Matrix_v1.1.md](./QA_Test_Coverage_Matrix_v1.1.md), [QA_Test_Dependency_and_Execution_Sequence_v1.1.md](./QA_Test_Dependency_and_Execution_Sequence_v1.1.md), dan [QA_Test_Data_Setup_and_Cleanup_v1.1.md](./QA_Test_Data_Setup_and_Cleanup_v1.1.md).
- [ ] **2. Keputusan Business atas `OQ-02`, `OQ-03`, `OQ-08` (dan `OQ-01`)**: Stakeholder memberikan keputusan tertulis atas dampak rollback ke payment terverifikasi (`OQ-02`), partial approval reimbursement (`OQ-03`), otoritas verifikasi `administrator`/dynamic `admin` vs `finance`-only (`OQ-08`), serta konfirmasi Out of Scope Payment Gateway (`OQ-01`).
- [ ] **3. Klarifikasi Teknis Developer (`OQ-05`, `OQ-06`, `OQ-09`)**: Penetapan sikap terhadap `18` TS error frontend (wajib lulus `npm run typecheck:server`), batasan Playwright E2E, dan apakah `publicRoutes` `LIMIT_FILE_SIZE` / regex nopol loket diperbaiki sebelum atau dicatat sebagai temuan saat eksekusi.
- [ ] **4. Perlindungan Empat File Uncommitted Lokal (`OQ-07`)**: Konfirmasi bahwa `server/src/controllers/publicController.ts`, `server/src/services/orderService.ts`, `tests/bug-fin-01-02-auto-verification.test.ts`, dan `tests/bug-fin-e-initial-payment-auto-verification.test.ts` utuh tanpa `checkout`/`reset`/`stash`.
- [ ] **5. Verifikasi Baseline Git & Operational DB**: `git rev-parse HEAD` = `96410d1dda08477b4080bdbb9d8ffc2affd80b67` (branch `main`) dan SHA-256 `server/data/database.sqlite` = `A67D8E55A34066CDB90736D743A2926FFB55C37BBEAD844D490746420E3455E3`.
- [ ] **6. Persetujuan Eksplisit Sebelum Staging Reset**: Izin resmi diberikan untuk menjalankan `npm run staging:reset` (membersihkan 2 artefak repro lama `2026-11-22`) dan `npm run staging:start` pada port `3100`/`3101`.
- [ ] **7. Kesiapan Staging, Fixture & Evidence Directory Eksternal**: Verifikasi staging `/api/health/ready` → HTTP `200`, cek ketersediaan data `Datang Langsung` (`OQ-04`), siapkan generator spesimen biner `TD-DOC-005..007` di memori runner, dan buat folder evidence persisten `docs/qa/evidence/<run-id>/` di luar `%TEMP%\sun89_manual_staging`.

---

## 4. Keputusan Akhir Phase 2D: **`READY WITH CONDITIONS`**

Dokumen QA v1.1 telah selesai dan tervalidasi internal konsisten (`31` skenario, `49` Test Case berstatus `NOT RUN`), **namun eksekusi Phase 3 tetap memerlukan pemenuhan kondisi pada Checklist Section 3** (persetujuan QA, keputusan bisnis `OQ-02`/`OQ-03`/`OQ-08`, serta izin eksplisit & aktivasi `staging:reset` + `staging:start` `:3100/:3101`).
