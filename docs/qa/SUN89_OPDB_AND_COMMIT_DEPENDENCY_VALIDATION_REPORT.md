# SUN89 — OPDB Hash Reconciliation & Sequential Commit Dependency Validation Report

**Tanggal:** 2026-11-28  
**Repository:** `D:/Project Sun89Biro Jasa/Be/sun89-birojasa-be`  
**Branch Aktif:** `chore/repository-cleanup`  
**HEAD Commit:** `747fca170e7a2412205d27520dd2efb81f68fd7e`  
**Mode:** Strict Read-Only Audit & Isolated `os.tmpdir()` Simulation

---

## 1. Snapshot Git Terbaru

| Metrik Repository | Nilai Aktual |
| --- | --- |
| **Branch Aktif** | `chore/repository-cleanup` |
| **HEAD Commit** | `747fca170e7a2412205d27520dd2efb81f68fd7e` |
| **Staged Files** | `0` |
| **Modified Files (`M`)** | `48` |
| **Untracked Files (`??`)** | `48` sebelum laporan ini (`49` setelah penambahan laporan ini) |
| **Runtime Lokal (`npm run dev:all`)** | `task-24008` aktif (`:3000` & `:3001`), terarah ke Dev Sandbox `%TEMP%\sun89_dev_sandbox\isolated_database.sqlite` |

---

## 2. Hasil Rekonsiliasi Hash OPDB

### A. Resolusi `DB_PATH` Konfigurasi & Proses Backend Berjalan
1. **Default `CONFIG.DB_PATH` (`server/src/config/env.ts` & `getOperationalDbPath()` di `server/src/database/db.ts`):** bila variabel environment `DB_PATH` tidak diset, path kanonis mengarah ke:
   `D:\Project Sun89Biro Jasa\Be\sun89-birojasa-be\server\data\database.sqlite`.
2. **Proses Backend Berjalan (`npm run dev:all` -> `scripts/dev-orchestrator.cjs`, `task-24008`, `PID 16776`):** memverifikasi OPDB secara read-only lalu meneruskan `DB_PATH` terisolasi ke:
   `C:\Users\mahes\AppData\Local\Temp\sun89_dev_sandbox\isolated_database.sqlite` (OPDB `0` mutasi).

### B. Perbandingan Snapshot OPDB Aktual vs Laporan Sebelumnya
| Artifact / Metrik | `SUN89_OPDB_LOCAL_RUNTIME_STARTUP_REPORT.md` (`2026-11-26` / `2026-11-27T00:46Z`) | `SUN89_FULL_REGRESSION_AND_FINAL_READINESS_REPORT.md` & `SUN89_FINAL_GIT_STAGING_PLAN.md` | Verifikasi Aktual (`2026-11-28`, Read-Only Copy) |
| --- | --- | --- | --- |
| **Path Absolut** | `D:\Project Sun89Biro Jasa\Be\sun89-birojasa-be\server\data\database.sqlite` | `D:\Project Sun89Biro Jasa\Be\sun89-birojasa-be\server\data\database.sqlite` | `D:\Project Sun89Biro Jasa\Be\sun89-birojasa-be\server\data\database.sqlite` |
| **`database.sqlite` Size** | `1.191.936` bytes | Tidak dicatat eksplisit | `6.033.408` bytes (`LastWriteTimeUtc: 2026-11-27 06:26:56Z`) |
| **`database.sqlite` SHA-256** | `8750DE6BD1AD889E5FA3D6A44ABBB57F64B84C791109D73CC3415BBE07219048` | `1A32BF462AE31D4B5B4795AD5DC887818378C3A2CB88CE63BB057B7051429EB2` | `1A32BF462AE31D4B5B4795AD5DC887818378C3A2CB88CE63BB057B7051429EB2` (**Identik**) |
| **`database.sqlite-wal` Size / SHA-256** | `2.546.192` bytes / `FF10572F...72725097684` | — | `7.597.312` bytes / `4A3DF4B4F42856B6E1239A9CB1EBDA8C6E57F402C8FE9E897E183009ECAB6BE3` (`LastWriteTimeUtc: 2026-11-27 06:26:57Z`) |
| **`database.sqlite-shm` Size / SHA-256** | `32.768` bytes / `DB68A5F0...6C852A` | — | `32.768` bytes / `442F8C6C8004BA2C03D026E04735DAD80B8495CC7EC14ED93F9EF53B2395C8D1` (`LastWriteTimeUtc: 2026-11-27 15:58:51Z`) |
| **Perubahan Byte Saat Audit Ini** | `0` mutasi tabel | `0` mutasi | `preHash === postHash` untuk `.sqlite`, `-wal`, dan `-shm` (`hashIdentical: true`) |

---

## 3. Penjelasan Perbedaan Hash OPDB

Perbedaan SHA-256 antara *Startup Report* (`8750de6b...`) dan kondisi OPDB aktual (`1A32BF46...`) **terbukti merupakan perubahan snapshot/isi database nyata pada masa lalu**, bukan sekadar side-effect read-only WAL/SHM attach:

1. **Path yang sama, waktu snapshot berbeda:** Kedua laporan merujuk ke path absolut yang sama (`server/data/database.sqlite`), tetapi *Startup Report* mencatat snapshot berukuran `1.191.936` bytes (`LastWriteTime: 2026-11-26T05:58:33Z`), sedangkan OPDB saat ini berukuran `6.033.408` bytes dengan `LastWriteTimeUtc: 2026-11-27 06:26:56Z` (dan `-wal` `7.597.312` bytes pada `06:26:57Z`, serta `-shm` `32.768` bytes pada `15:58:51Z`).
2. **Perbedaan data row yang terverifikasi secara read-only:**
   - `users`: `1` (Startup Report) -> `2` (OPDB aktual)
   - `employees`: `1` (Startup Report) -> `2` (OPDB aktual)
   - `orders`: `0` -> `1`
   - `finance_invoices`: `0` -> `1`
   - `order_status_history`: `0` -> `2`
   - `documents`: `2`, `audit_logs`: `13` -> `78`, `samsat_pricing`: `31` -> `32`, `samsat_operational_tariffs`: `1028`, `service_pricing_configs`: `515`, `idempotency_keys`: `2`, `notification_logs`: `2`.
3. **Batas keterkonfirmasian read-only:** Dari pemeriksaan file dan SQLite read-only saja, **penyebab persis** peristiwa pada `2026-11-27 06:26:56Z` (apakah penggantian/pemulihan file OPDB manual dari salinan yang berisi 2 akun pengguna + 1 order, atau penulisan operasional lokal + checkpoint sebelum sesi QA berikutnya) **belum dapat dikonfirmasi 100% hanya dari state disk tanpa log proses eksternal tersebut**. Namun, **terkonfirmasi penuh** bahwa sejak `2026-11-27 06:26:57Z` hingga saat ini (termasuk seluruh audit review, perbaikan Active Samsat, full regression sweep, dan penyusunan staging plan), SHA-256 OPDB `1A32BF462AE31D4B5B4795AD5DC887818378C3A2CB88CE63BB057B7051429EB2` tetap **100% identik dan tidak pernah dimutasi**.

---

## 4. Hasil Integrity & Foreign-Key Checks (Strict Read-Only Copy di `os.tmpdir()`)

Pemeriksaan dilakukan pada salinan sementara (`database.sqlite`, `-wal`, `-shm`) di `os.tmpdir()` dengan `DatabaseSync(..., { readOnly: true })` sehingga OPDB asli tidak disentuh sama sekali:

- **`PRAGMA integrity_check`:** `ok`
- **`PRAGMA foreign_key_check`:** `[]` (`0` pelanggaran relasi)
- **`PRAGMA journal_mode`:** `wal`
- **`PRAGMA user_version`:** `0`
- **Jumlah Tabel & Schema SQL SHA-256:** `44` tabel, `schemaSqlHash = 3e275ab893a04ae4f6b6b1affa98031f66e34e61bb209c5f707881dd30f768f1`
- **Ringkasan Row Count & Hash (16-hex prefix SHA-256) Seluruh 44 Tabel:**

| Tabel | Count | Row Hash | Tabel | Count | Row Hash |
| --- | ---: | --- | --- | ---: | --- |
| `aturan_estimasi` | 7 | `35ba2710c770e865` | `messengers` | 0 | `4f53cda18c2baa0c` |
| `audit_logs` | 78 | `ed7ece43276a7790` | `notification_logs` | 2 | `2ef581655d5355ad` |
| `biaya_layanan` | 7 | `a6501ea0eb1265ae` | `notification_settings` | 1 | `696dca44d98559fe` |
| `cashback_history` | 0 | `4f53cda18c2baa0c` | `order_corrections` | 0 | `4f53cda18c2baa0c` |
| `customer_accounts` | 0 | `4f53cda18c2baa0c` | `order_cost_revisions` | 0 | `4f53cda18c2baa0c` |
| `customers` | 0 | `4f53cda18c2baa0c` | `order_documents` | 0 | `4f53cda18c2baa0c` |
| `document_tickets` | 0 | `4f53cda18c2baa0c` | `order_status_history` | 2 | `e2001637ded5d08b` |
| `documents` | 2 | `7271c3d4dbdc49bc` | `order_timeline_processes` | 0 | `4f53cda18c2baa0c` |
| `employees` | 2 | `f9d01bd4ac4f7344` | `orders` | 1 | `092b0a01a8b0004e` |
| `estimation_templates` | 10 | `677f7b1cc2577040` | `payment_methods` | 1 | `cb5a981db3ffa3c6` |
| `file_deletion_jobs` | 0 | `4f53cda18c2baa0c` | `pengeluaran` | 0 | `4f53cda18c2baa0c` |
| `finance_invoices` | 1 | `66293186b3eec580` | `role_permissions` | 3 | `b640468f0dc968d9` |
| `harga_dasar_samsat` | 12 | `7048647615d44c2d` | `samsat_offices` | 515 | `1e8fe3506c9e72b3` |
| `idempotency_keys` | 2 | `019ce55b2210e250` | `samsat_operational_tariffs` | 1028 | `0a52f0a683cf599c` |
| `internal_transfers` | 0 | `4f53cda18c2baa0c` | `samsat_pricing` | 32 | `2a93ee528a9e1dff` |
| `invoice_payments` | 0 | `4f53cda18c2baa0c` | `schema_migrations` | 2 | `09395a9fe4ce5f9d` |
| `kas_kantor` | 0 | `4f53cda18c2baa0c` | `security_audit_logs` | 0 | `4f53cda18c2baa0c` |
| `kas_messenger` | 0 | `4f53cda18c2baa0c` | `service_pricing_configs` | 515 | `7f1fd29912756229` |
| `laba_rugi_snapshots` | 0 | `4f53cda18c2baa0c` | `services` | 8 | `523e9d1cd7dee673` |
| `master_proses_samsat` | 15 | `eb12b4f03a0292a2` | `users` | 2 | `ab52cdf37e7cebac` |
| `messenger_reimbursements` | 0 | `4f53cda18c2baa0c` | `vehicles` | 0 | `4f53cda18c2baa0c` |
| `messenger_tasks` | 0 | `4f53cda18c2baa0c` | `wilayah_administratif` | 514 | `35e9448dfb357005` |

---

## 5. Matriks Kelayakan Delapan Commit (Simulasi Terisolasi `os.tmpdir()` + Analisis Statis)

Simulasi dilakukan pada snapshot `git archive HEAD` di direktori sementara terisolasi (`os.tmpdir()`) dengan menerapkan file tiap commit secara berurutan dan menjalankan `npx tsc --noEmit` + `npm run typecheck:server` di tiap langkah (serta `npm run build` di Commit 8). **Catatan:** Test suite runtime per-commit tidak dijalankan ulang pada simulasi ini (hanya typecheck + final build; hasil test runtime terbaru tetap merujuk `SUN89_FULL_REGRESSION_AND_FINAL_READINESS_REPORT.md`).

Pada baseline `HEAD` (`747fca170e7a2412205d27520dd2efb81f68fd7e`) sebelum Commit 1 diterapkan, sudah terdapat **19 baseline TS error** (`14` di `BuatOrder.tsx`, `3` di `DetailOrderPrintDialog.tsx`, serta `2` error `"Terjadwal Antar"` di `messengerTaskAdapter.ts(2372,7)` dan `server/src/services/orderService.ts(3973,11)`).

| Urutan | Kelompok Commit (Sesuai Staging Plan) | Klasifikasi | Hasil Simulasi TypeScript Aktual | Dependensi & Temuan | Tes Minimum Relevan | Perlu Ubah/Pindah? |
| --- | --- | --- | --- | --- | --- | --- |
| **1** | Payment Methods (`4` file) | **`INDEPENDENT`** | **0 error baru** (hanya 19 error pra-existing `HEAD`) | Independen; `paymentMethodStore.ts` dibutuhkan oleh Commit 6 & 7. | `tests/payment-method-unification.test.ts` | Tidak |
| **2** | App Shell, React Hooks & Navigation (`7` file) | **`INDEPENDENT`** | **0 error baru** (hanya 19 error pra-existing `HEAD`) | Lazy imports di `MasterDataContent.tsx` menunjuk file yang sudah ada di `HEAD`. | `tests/app-hooks-consistency.test.ts` | Tidak |
| **3** | Harga Dasar Samsat (`20` file) | **`DEPENDENT`** *(Ringan ke Commit 2 untuk test `<Toaster`)* | **0 error baru** (hanya 19 error pra-existing `HEAD`) | Menyediakan `pricingStore`, `pricingResolver`, `hargaDasarHelpers`, `dbPricingRepository`, endpoints `/status` & `/apply-all` untuk Commit 4 & 5. | `tests/harga-dasar-samsat-{add-component,component-config,hybrid-views,master-detail}.test.ts` | Tidak |
| **4** | Biaya Layanan, General Rules, OPSEN, NJKB & Mutasi (`15` file) | **`DEPENDENT`** *(Commit 3)* | **0 error baru** (hanya 19 error pra-existing `HEAD`) | Memasukkan shared `buatOrderFormHelpers.ts` sehingga `BiayaLayanan.tsx` & `GeneralEstimationRulesDialog.tsx` langsung lolos. | `tests/biaya-layanan-ui-revision-contracts.test.ts`, `denda-pkb-*`, `general-*`, `opsen-*` | Tidak |
| **5** | Messenger Samsat (`10` file) | **`NOT SELF-CONTAINED`** *(Pada rencana awal)* | **1 ERROR BARU:** `src/app/data/messengerTaskAdapter.ts(3899,15): error TS2551: Property 'fromTemplateConfig' does not exist on type 'SamsatProcessItem'` | `messengerTaskAdapter.ts` mengisi `fromTemplateConfig` pada `SamsatProcessItem` di `src/domain/order/types.ts` yang masih berada di Commit 6! | `tests/active-samsat-component-sync.test.ts`, `biaya-layanan-messenger-component-sync.test.ts`, `messenger-samsat-estimation-component-sync.test.ts` | **YA — Pindahkan `src/domain/order/types.ts` dari Commit 6 -> Commit 5** |
| **6** | Stage4/Stage5 Finance (`9` -> `8` file jika `order/types.ts` dipindah) | **`DEPENDENT`** *(Commit 1, 2, 5)* | `server_tsc=0`; client tinggal 17 error pra-existing `BuatOrder.tsx` & `DetailOrderPrintDialog.tsx` | Error `"Terjadwal Antar"` & `fromTemplateConfig` hilang saat `src/domain/order/types.ts` diterapkan. | `tests/order-cost-verification-invoice-guard.test.ts`, `e2e-business-financial-reconciliation.test.ts`, `phase4b-a-payment-profit-integrity.test.ts` | **YA** (relokasi `src/domain/order/types.ts` ke Commit 5) |
| **7** | Buat Order & Print (`3` file) | **`DEPENDENT`** *(Commit 1, 3, 4)* | **`client_tsc=0`**, **`server_tsc=0`** | Menyelesaikan 17 error pra-existing terakhir pada `BuatOrder.tsx` & `DetailOrderPrintDialog.tsx`. | `tests/buat-order-optional-cost-and-pkb-duration.test.ts` | Tidak |
| **8** | Cross-module E2E & QA Docs (`1` test + `11` docs opsional) | **`DEPENDENT`** *(Commit 1–7)* | **`client_tsc=0`**, **`server_tsc=0`**, **`build=0`** | Membutuhkan seluruh fitur Commit 1–7 untuk `tests/e2e-order-finance-audit.test.ts`. | `tests/e2e-order-finance-audit.test.ts` | Tidak |

---

## 6. Dependensi Lintas Commit & Rekomendasi Urutan Final

1. **Perbaikan Urutan Wajib (Temuan Simulasi):**
   - Pindahkan **`src/domain/order/types.ts`** (`3+/1-`, tidak mengimpor file baru mana pun) dari **Commit 6 -> Commit 5**.
   - Dengan perpindahan ini, **Commit 5** (`11` file) bebas error baru (`TS2551` hilang) sekaligus meniadakan 2 baseline error `"Terjadwal Antar"` pada `messengerTaskAdapter.ts` dan `orderService.ts` sejak Commit 5, dan **Commit 6** menjadi `8` file dengan `server_tsc=0`.
2. **Catatan Urutan `Commit 1..4`:**
   - Penempatan `src/domain/order/buatOrderFormHelpers.ts` di **Commit 4** terbukti tepat secara empiris (`0` error baru di Commit 4).
   - Urutan `1 (Payment Methods) -> 2 (App Shell) -> 3 (Harga Dasar Samsat) -> 4 (Biaya Layanan & General Rules) -> 5 (Messenger Samsat + src/domain/order/types.ts) -> 6 (Stage4/Stage5 Finance) -> 7 (Buat Order & Print) -> 8 (E2E Audit + Curated Docs)` sudah optimal.

---

## 7. Pemeriksaan Ulang Staging Plan: File Dipindah / Ditahan

Verifikasi silang terhadap `git status --short` mengonfirmasi:
- **`COMMIT_PATHS_TOTAL = 69`, `COMMIT_PATHS_UNIQUE = 69`, `MISSING_FROM_PLAN = 0`** (kecuali file laporan baru ini yang dibuat sesudahnya): seluruh 48 file modified + 21 untracked `src/` & `tests/` terpetakan tepat 1 kali tanpa duplikasi, dan seluruh file ter-ignore/sensitif/cache/build tetap di luar daftar commit.
- **File dipindah kelompok (rekomendasi sebelum eksekusi staging):**
  - `src/domain/order/types.ts`: dari **Commit 6** ke **Commit 5**.
- **File ditahan (tetap tidak masuk Commit 1–8):**
  - `2` wajib ditahan: `docs/qa/SUN89_OPDB_LOCAL_RUNTIME_STARTUP_REPORT.md` dan `docs/qa/SUN89_HARGA_DASAR_SAMSAT_TABLE_UX_EXPLORATION.md`.
  - `14` ditahan untuk sanitasi/review meta: `10` laporan QA ber-path lokal `C:/Users/mahes/...` / catatan lokal + `4` meta-laporan review/plan (`SUN89_FINAL_REPOSITORY_REVIEW_REPORT.md`, `SUN89_ACTIVE_SAMSAT_REGRESSION_FIX_REPORT.md`, `SUN89_FULL_REGRESSION_AND_FINAL_READINESS_REPORT.md`, `SUN89_FINAL_GIT_STAGING_PLAN.md`), **ditambah** laporan validasi ini sendiri (`docs/qa/SUN89_OPDB_AND_COMMIT_DEPENDENCY_VALIDATION_REPORT.md` -> total `17` dokumen ditahan dari commit fitur/PR).

---

## 8. Daftar Risiko Tersisa

1. **73 Legacy Test Suite Failures & 3 `--operational` Suites:** Tidak dianggap selesai; tetap menjadi utang pemeliharaan test baseline pasca-commit fitur (`seed-demo.ts` vs OPDB lama, penegakan guard baru, private-field tests, kontrak UI lama).
2. **Simulasi Per-Commit Tidak Menjalankan Runtime Test per Langkah:** Simulasi `os.tmpdir()` memvalidasi kompilasi TypeScript (`tsc --noEmit` & `typecheck:server`) di tiap commit 1–8 dan `npm run build` di Commit 8. Saat eksekusi staging nyata oleh user, tetap jalankan tes minimum per commit pada Section 4 sebelum `git commit`.
3. **Baseline Error `HEAD` pada Commit 1–6:** Sebelum Commit 7 (`BuatOrder.tsx` & `DetailOrderPrintDialog.tsx`), 17 baseline TS error pra-existing tetap ada pada `HEAD` dan baru bernilai `0` error penuh setelah Commit 7 masuk.
4. **Normalisasi Line Ending (`core.autocrlf = true`):** Periksa `git diff --cached --stat` pada 6 file ber-LF (`samsatComponentSync.ts`, `DetailOrderPrintDialog.tsx`, `HargaDasarSamsat.tsx`, `stageCostProjection.ts`, `biaya-layanan-messenger-component-sync.test.ts`, `phase4b-a-payment-profit-integrity.test.ts`) saat staging.

---

## 9. Pernyataan Eksplisit Mengenai Tindakan yang Tidak Dilakukan

Selama audit ini:
- **TIDAK dilakukan** `git add`, `git commit`, `git push`, `git reset`, `git clean`, `git checkout`, `git stash`, maupun `git revert`.
- **TIDAK dilakukan** perubahan pada source code (`src/`, `server/`), test (`tests/`), konfigurasi, maupun laporan QA terdahulu (`docs/qa/SUN89_FINAL_GIT_STAGING_PLAN.md` dibiarkan utuh sesuai larangan).
- **TIDAK dilakukan** `seed`, `migration`, `initializeSchema`, WAL checkpoint, query tulis, ataupun mutasi pada OPDB, Staging, dan Dev Sandbox (`preHash === postHash` untuk `.sqlite`, `-wal`, `-shm`).
- **TIDAK dilakukan** penghentian maupun restart runtime lokal (`task-24008` tetap berjalan).

**Audit selesai. Menunggu persetujuan user sebelum tindakan Git berikutnya.**
