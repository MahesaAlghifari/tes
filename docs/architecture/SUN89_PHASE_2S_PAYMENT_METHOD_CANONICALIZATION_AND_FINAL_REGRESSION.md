# SUN89 PHASE 2S — PAYMENT METHOD CANONICALIZATION & FINAL REGRESSION REPORT

**Tanggal:** 2026-12-02  
**Branch / Commit Baseline:** `main` @ `2e469d6f3c0df0cb62ae20eddd48b967367e2abf` (dengan perubahan lokal Phase 2A–2S; nol mutasi Git)  
**Database Target (OPDB):** `server/data/database.sqlite` (`6,688,768` bytes)  
**Staging DB:** Tidak ada / tidak dibuat (`STAGING_COUNT=0`)

---

## 1. Fresh Preflight

- **Git State (Preflight Phase 2S):** `main` @ `2e469d6f3c0df0cb62ae20eddd48b967367e2abf`; perubahan lokal Phase 2A–2R (`M=154`, `D=5`, `UNTRACKED=63`) dipertahankan utuh.
- **OPDB Preflight:** `server/data/database.sqlite` (`6,688,768` bytes), SHA-256 = `E96FE392003AA9197090F62B539C6D6C3E85BDA45FAD96AA959B76BEE6D0F925`, `WAL_LEN=0`.
- **Active Writer Check:** `Win32_Process` memastikan tidak ada proses writer aktif ke OPDB (`npm run dev:all` / `task-39195` berjalan terisolasi pada temp sandbox DB).
- **Acuan Dibaca:** `docs/architecture/SUN89_PHASE_2R_PAYMENT_METHOD_AND_BILLING_REGRESSION.md`, `server/src/database/seed.ts`, `server/src/database/schema.ts`, dan direktori `server/src/database/migrations/`.

---

## 2. Persetujuan Scope

Sesuai persetujuan eksplisit pemilik sistem pada Phase 2S:
- **Target tunggal di OPDB:** baris `payment_methods` dengan `id = 'pm-cash'`.
- **Perubahan:** `nama_metode`: `'Cash'` -> **`'Tunai'`**.
- **Kolom dipertahankan identik:** `id = 'pm-cash'`, `bank = 'Tunai'`, `status = 'Aktif'`, `nama_rekening = ''`, `nomor_rekening = ''`, `created_at = '2026-11-18 14:01:05'`.
- **Di luar scope (tidak diubah):** seluruh tabel transaksi historis, invoice, pembayaran, cashback, kas kantor/messenger, `company_profile`, serta `primary_invoice_payment_method_id` tetap `PENDING_APPROVAL` tanpa data fiktif.

---

## 3. Backup & Checksum Sebelum Eksekusi OPDB

Sebelum eksekusi migrasi OPDB:
- **Artefak Backup Konsisten (`VACUUM INTO`):** `server/backups/phase2s_2026-12-02/opdb_consistent_backup.sqlite` (`6,299,648` bytes)
- **SHA-256 Backup:** `672C382D7EE89EE8F42B59108209886C76FF6C2BB37A54CD68F5FFF5FE7B5336`
- **Verifikasi Read-Only Backup:** `PRAGMA integrity_check = ok`, `PRAGMA foreign_key_check = 0` violations.
- **Manifest Audit:** `server/backups/phase2s_2026-12-02/manifest.json` menyimpan digest SHA-256 dan row count seluruh 25 tabel sebelum & sesudah migrasi.

---

## 4. Migration `Cash → Tunai` (`2026-12-02-003-canonical-pm-cash-tunai`)

- **File Migrasi Baru:** `server/src/database/migrations/2026-12-02-003-canonical-pm-cash-tunai.ts`
- **Migration ID:** `2026-12-02-003-canonical-pm-cash-tunai`
- **Precondition Guards:**
  1. Memastikan tabel `payment_methods` ada dan row `id = 'pm-cash'` tersedia.
  2. Memastikan `pm-cash.status === 'Aktif'` dan `pm-cash.bank === 'Tunai'`.
  3. Memastikan `pm-cash.nama_metode` bernilai `'Cash'` atau `'Tunai'`.
  4. Memastikan `0` row aktif lain (`id != 'pm-cash'`) yang berkonflik (`Tunai` / `Cash`).
  5. Fail-closed terhadap OPDB kecuali dipanggil dengan `{ allowOperationalWrite: true }`.
- **Hasil Eksekusi OPDB:**
  - Dry-run: `safeToProceed: true`, `conflictingOtherRows: []`, `uniqueIndexPresent: true`.
  - Apply (`BEGIN IMMEDIATE`): `updatedRows: 1`, `pmCashAfter = { id: 'pm-cash', nama_metode: 'Tunai', bank: 'Tunai', nama_rekening: '', nomor_rekening: '', status: 'Aktif' }`, `activeTunaiCountAfter: 1`, `idx_payment_methods_tunai_active` aktif & zero conflict.
  - Pencatatan `schema_migrations`: `id = '2026-12-02-003-canonical-pm-cash-tunai'`, `applied_at = '2026-12-01 17:54:00'` (UTC).
  - Idempotency Check (eksekusi ke-2 di OPDB): `alreadyApplied: true`, `updatedRows: 0`, `integrityCheckOk: true`.
  - Post-Check: `PRAGMA foreign_key_check = 0` violations, `PRAGMA integrity_check = ok`, `PRAGMA wal_checkpoint(TRUNCATE)` -> `busy: 0, log: 0, checkpointed: 0`.

---

## 5. Penyelarasan Seed, Schema, Backend & Frontend

- **`server/src/database/seed.ts` (`L283` `seedMasterData`, `L447` `seedDemoData`):** diselaraskan menyisipkan `('pm-cash', 'Tunai', 'Tunai', '', '', 'Aktif')` sehingga DB baru dan DB lama sama-sama berlabel `'Tunai'`.
- **`server/src/database/schema.ts`:** partial unique index `idx_payment_methods_tunai_active` (`WHERE nama_metode = 'Tunai' AND status = 'Aktif'`) kini langsung melindungi `pm-cash` di OPDB.
- **`paymentMethodService.ts`, `dbPaymentMethodRepository.ts`, `paymentMethodCanonical.ts`, `MetodePembayaranMaster.tsx`:** transaksi baru menggunakan `'Tunai'` dan menolak duplikasi `'Cash'`/`'Tunai'` (`409 DUPLICATE_TUNAI`), sementara compatibility reader untuk snapshot historis berlabel `'Cash'` tetap aktif tanpa menulis ulang transaksi lama.

---

## 6. Historical Snapshot Parity (Verifikasi Checksum)

Perbandingan row count & SHA-256 langsung antara kondisi pra-migrasi dan pasca-migrasi pada OPDB membuktikan **24 dari 24** tabel di luar `payment_methods` tetap **100% IDENTIK**:
- `orders`: `1` row (`092B0A01A8B0004ECCA8F70E48F79A51094FED29880CD8DFEC7D5486599F91B6` — **identik**)
- `order_status_history`: `2` rows (`E2001637DED5D08BE9C790515818FF0CEE1741804D88DD57FE84309453D66678` — **identik**)
- `finance_invoices`: `1` row (`66293186B3EEC5807813FDC7FE6C057C5EE6B5465BBD14CE03131D88D4B3BE1A` — **identik**)
- `invoice_payments` (`0`), `kas_kantor` (`0`), `kas_messenger` (`0`), `pengeluaran` (`0`), `cashback_history` (`0`), `internal_transfers` (`0`), `laba_rugi_snapshots` (`0`), `documents` (`2`), `services` (`8`), `samsat_offices` (`515`), `samsat_pricing` (`29`), `service_pricing_configs` (`515`), `estimation_templates` (`10`), `users` (`2`), `employees` (`2`), dst. — seluruhnya **count dan SHA-256 100% identik**.
- Snapshot historis `'Cash'` tetap terbaca valid oleh `validatePaymentMethodSnapshot` dan diformat menjadi `'Tunai'` di UI oleh `paymentMethodCanonical.ts`.

---

## 7. Perbaikan Tiga Test Lama (§5)

1. **`tests/batch3-correction-r10-r11.test.ts` (`L738-743`):** mengganti assertion literal stale `<Select value={payoutMethodId} onValueChange={setPayoutMethodId}>` (yang gagal karena props `disabled={...}` pada `FinanceContent.tsx:2620`) ke verifikasi kontrak aktual binding `value={payoutMethodId}`, `onValueChange={setPayoutMethodId}`, `<SelectItem key={m.id} value={m.id}`, serta formatter `formatPaymentMethodDropdownLabel(m)`. -> **PASS (`3/3`)**.
2. **`tests/phase4b-batch2b-stepB-payment-identity.test.ts` (`L278-295`, `L620-645`):** menambahkan fixture parent `orders` (`ORD-1126-003`) dan `finance_invoices` (`INV-1126-001`) agar valid terhadap `PRAGMA foreign_keys = ON`, serta memastikan minimal 1 record numerik tersedia di `invoice_payments` sebelum `TEST-B2-12` menguji polymorphic numeric ID lookup. -> **PASS (`16/16`)**.
3. **`tests/fase2g-ssot-implementation-and-parity.test.ts` (`L237-272`):** menghitung `todayWibIso` dan `pkbDueIso` (`-2` bulan kalender) secara dinamis relatif terhadap tanggal pengujian agar selaras dengan endpoint live `/api/v1/public/pricing` tanpa stale across midnight. -> **PASS (`6/6`)**.

---

## 8. Regression Results Pasca-Migrasi OPDB (§9)

Seluruh verifikasi di bawah ini dijalankan **setelah migrasi OPDB (`2026-12-02-003`) dan edit kode/test terakhir selesai**:

- **`npm run typecheck`:** **PASS (`exit 0`)** (`task-39730`).
- **`npm run build`:** **PASS (`exit 0`)** (`Vite 4175 modules transformed`, `dist-server/server.mjs 2.0mb`, `task-39730`).
- **Regression Suites (`node scripts/run-test-isolated.cjs`, terisolasi OPDB):**
  - **Total File Test `tests/*.test.ts`:** `245`
  - **DIEKSEKUSI:** **`41`** suite *(Batch 1 `task-39731`: `21/21` PASS + Batch 2 `task-39738`: `20/20` PASS)*
  - **PASS:** **`41 / 41` (`100%` dari yang dijalankan)**, meliputi:
    1. `fase2s-payment-method-canonicalization.test.ts` (`4/4` PASS)
    2. `fase2r-payment-method-and-billing-regression.test.ts` (`4/4` PASS)
    3. `fase2q-fallback-cleanup-and-ssot-completion.test.ts` (`4/4` PASS)
    4. `phase4b-batch2b-payment-methods-e2e.test.ts` (`11/11` PASS)
    5. `payment-methods-api.test.ts` (`14/14` PASS)
    6. `phase4b-batch2b-kas-messenger-kantor.test.ts` (PASS)
    7. `bug-fin-c-payment-method-presentation.test.ts` (PASS)
    8. `finance-payment-method-horizontal-ui.test.ts` (PASS)
    9. `profit-payment-method-integrity.test.ts` (PASS)
    10. `batch3-bug10-11-12-remediation.test.ts` (PASS)
    11. `batch3-correction-r10-r11.test.ts` (`3/3` PASS)
    12. `data-penjualan-feedback.test.ts` (PASS)
    13. `data-penjualan-field-persistence.test.ts` (PASS)
    14. `data-penjualan-totals.test.ts` (PASS)
    15. `order-sales-projection.test.ts` (PASS)
    16. `canonical-identity-integration.test.ts` (PASS)
    17. `canonical-pnl-reconciliation.test.ts` (PASS)
    18. `phase4b-a-payment-profit-integrity.test.ts` (PASS)
    19. `phase4b-batch1-financial-integrity.test.ts` (PASS)
    20. `batch2-bug09-bug14-sync.test.ts` (PASS)
    21. `bug-fin-01-02-auto-verification.test.ts` (`10/10` PASS)
    22. `bug-fin-e-initial-payment-auto-verification.test.ts` (PASS)
    23. `phase4b-batch2b-stepB-payment-identity.test.ts` (`16/16` PASS)
    24. `phase4b-batch2b-stepC-payment-lifecycle.test.ts` (PASS)
    25. `phase4b-batch2b-stepD-startup-backfill-safety.test.ts` (PASS)
    26. `phase4b-batch2c-invoice-ssot-rbac.test.ts` (PASS)
    27. `ux-estimate-invoice-customer-communication.test.ts` (PASS)
    28. `fase2g-ssot-implementation-and-parity.test.ts` (`6/6` PASS)
    29. `fase2h-pending-review-and-ssot-completion.test.ts` (PASS)
    30. `fase2i-ssot-consumer-migration.test.ts` (PASS)
    31. `fase2k-ssot-gap-closure-and-profit-consolidation.test.ts` (PASS)
    32. `fase2m-unrelated-hardcode-removal.test.ts` (PASS)
    33. `fase2n-residual-hardcode-security-and-retirement.test.ts` (PASS)
    34. `fase2o-controlled-retirement-dryrun.test.ts` (PASS)
    35. `estimation-extended.test.ts` (PASS)
    36. `general-estimation-unified-r2-r4.test.ts` (PASS)
    37. `public-api.test.ts` (PASS)
    38. `tarif-standar-and-settings-integrity.test.ts` (PASS)
    39. `buat-order-ui-redirect-regression.test.ts` (PASS)
    40. `startup-and-admin-provisioning-hardening.test.ts` (`8/8` PASS)
    41. `pricing-samsat-architecture.test.ts` (`6/6` PASS)
  - **FAIL:** **`0`**
  - **PRE-EXISTING:** **`0`** (dari 41 suite yang dijalankan; ketiga suite pre-existing dari Phase 2R kini **PASS**)
  - **NOT EXECUTED:** **`204`** suite lain dari total `245` file `tests/*.test.ts`.

---

## 9. Daftar File yang Diubah / Ditambahkan pada Phase 2S

1. `server/src/database/migrations/2026-12-02-003-canonical-pm-cash-tunai.ts` *(Baru — migration idempotent + precondition & FK check)*
2. `server/src/database/seed.ts` *(Penyelarasan `pm-cash`: `'Cash'` -> `'Tunai'` pada `seedMasterData` & `seedDemoData`)*
3. `tests/batch3-correction-r10-r11.test.ts` *(Pembaruan kontrak assertion Select `payoutMethodId`)*
4. `tests/phase4b-batch2b-stepB-payment-identity.test.ts` *(Penambahan parent order/invoice fixture sesuai FK aktif & baseline numeric payment lookup)*
5. `tests/fase2g-ssot-implementation-and-parity.test.ts` *(Penghitungan tanggal WIB dinamis untuk parity estimasi terhadap endpoint live)*
6. `tests/fase2s-payment-method-canonicalization.test.ts` *(Baru — regression suite kanonik `pm-cash -> Tunai`, constraint, alias `Cash`, backup/rollback safety, & primary guard)*
7. `docs/architecture/SUN89_PHASE_2S_PAYMENT_METHOD_CANONICALIZATION_AND_FINAL_REGRESSION.md` *(Laporan ini)*

*(Artefak backup terabaikan Git: `server/backups/phase2s_2026-12-02/opdb_consistent_backup.sqlite` dan `manifest.json`)*

---

## 10. OPDB SHA-256 Sebelum dan Sesudah

- **Path OPDB:** `D:\Project Sun89Biro Jasa\Be\sun89-birojasa-be\server\data\database.sqlite`
- **Ukuran OPDB:** `6,688,768` bytes (`WAL_LEN=0`)
- **Preflight SHA-256 (Sebelum Migrasi):** `E96FE392003AA9197090F62B539C6D6C3E85BDA45FAD96AA959B76BEE6D0F925`
- **Final SHA-256 (Sesudah Migrasi `2026-12-02-003`):** `B489A274ABB0CDE818C9D3D23AA5B04321303909C93AE7D56A03AD534B9E281D`
- **Verifikasi Pasca-Migrasi Read-Only:** `PM_ROWS = [{"id":"pm-cash","nama_metode":"Tunai","bank":"Tunai","status":"Aktif"}]`, `PRAGMA integrity_check = ok`, `PRAGMA foreign_key_check = []`.

---

## 11. Status Staging

- `STAGING_COUNT=0` — tidak ada Staging DB yang dibuat, disentuh, ataupun dimigrasi.

---

## 12. Remaining PENDING Decisions

1. **Profil Perusahaan (`company_profile`):** Tetap `PENDING_APPROVAL` (`Belum Dikonfigurasi`) sampai pemilik sistem mengisi dan menyetujui data perusahaan resmi (`namaBiro`, `alamat`, `telepon`, `kotaCetak`).
2. **Rekening Utama Invoice (`primary_invoice_payment_method_id`):** Tetap `PENDING_APPROVAL` (`Belum Dikonfigurasi`) sampai pemilik sistem menambahkan & memilih rekening transfer bank aktif di Master Metode Pembayaran lalu menyetujuinya.
